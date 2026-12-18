using System.Diagnostics;
using System.Globalization;
using System.Net.Http;
using System.Text.Json;

namespace Projekt_EMiasto;

public partial class MainPage : ContentPage
{
    private const string MapUserAgent = "ProjektEMiasto/1.0";
    private const string StationsApiUrl = "https://api.gios.gov.pl/pjp-api/v1/rest/station/findAll?page=0&size=500";
    private static readonly HttpClient HttpClient = new();
    private static readonly TimeSpan StationsRequestTimeout = TimeSpan.FromSeconds(15);
    private bool _stationsLoadStarted;
    private bool _locating;

    public MainPage() => InitializeComponent();

    protected override void OnAppearing()
    {
        base.OnAppearing();
        Connectivity.Current.ConnectivityChanged += OnConnectivityChanged;
    }

    protected override void OnDisappearing()
    {
        Connectivity.Current.ConnectivityChanged -= OnConnectivityChanged;
        base.OnDisappearing();
    }

    private async void OnConnectivityChanged(object? sender, ConnectivityChangedEventArgs e)
    {
        try
        {
            // Zdarzenie systemowe może nadejść poza wątkiem interfejsu.
            await MainThread.InvokeOnMainThreadAsync(SendConnectivityAsync);
        }
        catch (Exception ex)
        {
            Debug.WriteLine($"Nie udało się przekazać stanu połączenia: {ex}");
        }
    }

    private Task SendConnectivityAsync()
    {
        var online = Connectivity.Current.NetworkAccess == NetworkAccess.Internet;
        return DistrictMap.EvaluateJavaScriptAsync($"window.setInternetStatus?.({JsonSerializer.Serialize(online)})");
    }

    private async Task LocateAsync()
    {
        if (_locating) return;
        _locating = true;
        object result;
        try
        {
            var permission = await Permissions.RequestAsync<Permissions.LocationWhenInUse>();
            if (permission is not (PermissionStatus.Granted or PermissionStatus.Limited))
                result = new { error = "Brak uprawnień do lokalizacji. Możesz je włączyć w ustawieniach aplikacji." };
            else
            {
                var request = new GeolocationRequest(GeolocationAccuracy.High, TimeSpan.FromSeconds(15));
                // Pobieramy aktualną pozycję. Przy błędzie nie korzystamy z ostatniej znanej.
                var point = await Geolocation.Default.GetLocationAsync(request);
                result = point is null
                    ? new { error = "Nie udało się ustalić pozycji. Spróbuj ponownie." }
                    : new { lat = point.Latitude, lng = point.Longitude };
            }
        }
        catch (FeatureNotEnabledException)
        {
            result = new { error = "Lokalizacja jest wyłączona. Włącz ją w ustawieniach urządzenia." };
        }
        catch (FeatureNotSupportedException)
        {
            result = new { error = "To urządzenie nie obsługuje lokalizacji." };
        }
        catch (PermissionException)
        {
            result = new { error = "Brak uprawnień do lokalizacji. Możesz je włączyć w ustawieniach aplikacji." };
        }
        catch (OperationCanceledException)
        {
            result = new { error = "Ustalanie pozycji trwało zbyt długo. Spróbuj ponownie." };
        }
        catch (Exception ex)
        {
            Debug.WriteLine(ex.Message);
            result = new { error = "Lokalizacja niedostępna. Sprawdź ustawienia urządzenia." };
        }
        finally { _locating = false; }

        await DistrictMap.EvaluateJavaScriptAsync($"window.showLocation({JsonSerializer.Serialize(result)})");
    }

    private async Task SendReadingAsync(int id, bool pm10)
    {
        object reading;
        try { reading = pm10 ? await AirReadings.Pm10Async(id) : await AirReadings.IndexAsync(id); }
        catch (Exception ex) when (ex is HttpRequestException or OperationCanceledException or JsonException or KeyNotFoundException or InvalidOperationException or IOException or FormatException)
        {
            Debug.WriteLine(ex.Message);
            reading = new { id, error = true };
        }
        var callback = pm10 ? "updatePm" : "updateIndex";
        await DistrictMap.EvaluateJavaScriptAsync($"window.{callback}({JsonSerializer.Serialize(reading)})");
    }

    // JavaScript zgłasza gotowość mapy lub prośbę o jednorazową lokalizację.
    private async void OnMapRawMessageReceived(object? sender, HybridWebViewRawMessageReceivedEventArgs e)
    {
        try
        {
            // Android może dostarczyć wiadomość z WebView na wątku roboczym.
            await MainThread.InvokeOnMainThreadAsync(() => HandleMapMessageAsync(e.Message));
        }
        catch (Exception exception)
        {
            // WebView może zostać zamknięty w trakcie pobierania danych.
            Debug.WriteLine($"Nie udało się obsłużyć komunikatu mapy: {exception}");
        }
    }

    private async Task HandleMapMessageAsync(string? message)
    {
        if (message == "network-status")
        {
            await SendConnectivityAsync();
            return;
        }

        if (message == "locate")
        {
            await LocateAsync();
            return;
        }
        if (message != "map-ready" || _stationsLoadStarted)
            return;

        _stationsLoadStarted = true;

        try
        {
            if (Connectivity.Current.NetworkAccess != NetworkAccess.Internet)
            {
                await SendConnectivityAsync();
                await ShowStationErrorAsync("Odśwież pomiary po odzyskaniu połączenia.");
                return;
            }

            using var cancellationTokenSource = new CancellationTokenSource(StationsRequestTimeout);
            using var response = await HttpClient.GetAsync(StationsApiUrl, cancellationTokenSource.Token);
            response.EnsureSuccessStatusCode();

            await using var stream = await response.Content.ReadAsStreamAsync(cancellationTokenSource.Token);
            using var document = await JsonDocument.ParseAsync(stream, cancellationToken: cancellationTokenSource.Token);

            if (!document.RootElement.TryGetProperty("Lista stacji pomiarowych", out var stationList) ||
                stationList.ValueKind != JsonValueKind.Array)
                throw new JsonException("Odpowiedź API nie zawiera listy stacji.");

            // Prefiks kodu pozwala wybrać stacje krakowskie z ogólnopolskiego katalogu.
            var stationIds = new HashSet<int>();
            var stations = new List<object>();
            foreach (var station in stationList.EnumerateArray())
            {
                if (!TryReadString(station, "Kod stacji", out var code) ||
                    !code.StartsWith("MPKRAK", StringComparison.OrdinalIgnoreCase) ||
                    !TryReadString(station, "Nazwa stacji", out var name))
                    continue;

                if (!TryReadCoordinate(station, "WGS84 φ N", out var latitude) ||
                    !TryReadCoordinate(station, "WGS84 λ E", out var longitude))
                    continue;

                var address = TryReadString(station, "Ulica", out var street) ? street : null;
                if (!station.TryGetProperty("Identyfikator stacji", out var identifier) || !identifier.TryGetInt32(out var id))
                    continue;
                if (!stationIds.Add(id))
                    continue;

                stations.Add(new
                {
                    id,
                    code,
                    name,
                    address,
                    latitude,
                    longitude
                });
            }

            if (stations.Count == 0)
            {
                await ShowStationErrorAsync("API GIOŚ nie zwróciło krakowskich stacji.");
                return;
            }

            var stationsJson = JsonSerializer.Serialize(stations);
            await DistrictMap.EvaluateJavaScriptAsync($"window.addStations({stationsJson})");
            await LoadReadingsAsync(stationIds);
        }
        catch (OperationCanceledException exception)
        {
            Debug.WriteLine($"Przekroczono limit czasu pobierania stacji GIOŚ: {exception.Message}");
            await ShowStationErrorAsync("Przekroczono limit czasu pobierania danych z API GIOŚ.");
        }
        catch (HttpRequestException exception)
        {
            Debug.WriteLine($"Błąd HTTP podczas pobierania stacji GIOŚ: {exception}");
            var statusCode = exception.StatusCode is { } status
                ? $"HTTP {(int)status} ({status})"
                : "brak połączenia";
            await ShowStationErrorAsync($"Nie udało się pobrać stacji GIOŚ: {statusCode}.");
        }
        catch (JsonException exception)
        {
            Debug.WriteLine($"Nieprawidłowa odpowiedź API GIOŚ: {exception}");
            await ShowStationErrorAsync("API GIOŚ zwróciło dane w nieoczekiwanym formacie.");
        }
        finally
        {
            _stationsLoadStarted = false;
            await DistrictMap.EvaluateJavaScriptAsync("window.finishRefresh()");
        }
    }

    private async Task LoadReadingsAsync(HashSet<int> stationIds)
    {
        // Pobieramy dane dla maksymalnie trzech stacji jednocześnie.
        using var slots = new SemaphoreSlim(3);
        await Task.WhenAll(stationIds.Select(async id =>
        {
            await slots.WaitAsync();
            try
            {
                await SendReadingAsync(id, pm10: true);
                await SendReadingAsync(id, pm10: false);
            }
            finally
            {
                slots.Release();
            }
        }));
    }

    private async Task ShowStationErrorAsync(string message)
    {
        var messageJson = JsonSerializer.Serialize(message);
        await DistrictMap.EvaluateJavaScriptAsync($"window.showStationError({messageJson})");
    }

    private static bool TryReadCoordinate(JsonElement station, string propertyName, out double coordinate)
    {
        coordinate = default;
        if (!station.TryGetProperty(propertyName, out var value))
            return false;

        var text = value.ValueKind switch
        {
            JsonValueKind.String => value.GetString(),
            JsonValueKind.Number => value.GetRawText(),
            _ => null
        };
        return double.TryParse(text, NumberStyles.Float, CultureInfo.InvariantCulture, out coordinate);
    }

    private static bool TryReadString(JsonElement element, string propertyName, out string value)
    {
        value = string.Empty;
        if (!element.TryGetProperty(propertyName, out var property) ||
            property.ValueKind != JsonValueKind.String)
            return false;

        value = property.GetString() ?? string.Empty;
        return value.Length > 0;
    }

    private void OnMapHandlerChanged(object? sender, EventArgs e)
    {
#if WINDOWS
        if (DistrictMap.Handler?.PlatformView is Microsoft.UI.Xaml.Controls.WebView2 webView)
        {
            if (webView.CoreWebView2 is { } core)
                core.Settings.UserAgent = MapUserAgent;
            else
                webView.CoreWebView2Initialized += (_, _) =>
                {
                    if (webView.CoreWebView2 is { } initializedCore)
                        initializedCore.Settings.UserAgent = MapUserAgent;
                };
        }
#elif ANDROID
        if (DistrictMap.Handler?.PlatformView is Android.Webkit.WebView { Settings: { } settings })
            settings.UserAgentString = $"{settings.UserAgentString} {MapUserAgent}";
#elif IOS || MACCATALYST
        if (DistrictMap.Handler?.PlatformView is WebKit.WKWebView webView)
            webView.CustomUserAgent = MapUserAgent;
#endif
    }
}
