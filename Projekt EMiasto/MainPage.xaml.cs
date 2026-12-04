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

    public MainPage()
    {
        InitializeComponent();
    }

    private async void OnMapRawMessageReceived(object? sender, HybridWebViewRawMessageReceivedEventArgs e)
    {
        if (e.Message != "map-ready" || _stationsLoadStarted)
            return;

        _stationsLoadStarted = true;

        try
        {
            using var cancellationTokenSource = new CancellationTokenSource(StationsRequestTimeout);
            using var response = await HttpClient.GetAsync(StationsApiUrl, cancellationTokenSource.Token);
            response.EnsureSuccessStatusCode();

            await using var stream = await response.Content.ReadAsStreamAsync(cancellationTokenSource.Token);
            using var document = await JsonDocument.ParseAsync(stream, cancellationToken: cancellationTokenSource.Token);

            if (!document.RootElement.TryGetProperty("Lista stacji pomiarowych", out var stationList) ||
                stationList.ValueKind != JsonValueKind.Array)
                throw new JsonException("Odpowiedź API nie zawiera listy stacji.");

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
                stations.Add(new
                {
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
