using System.Text.Json;

namespace Projekt_EMiasto;

internal static class AirReadings
{
    private static readonly HttpClient Client = new()
    {
        BaseAddress = new Uri("https://api.gios.gov.pl/pjp-api/v1/rest/"),
        Timeout = TimeSpan.FromSeconds(12)
    };

    private static async Task<JsonElement> FetchAsync(string path, string field)
    {
        using var response = await Client.GetAsync(path);
        response.EnsureSuccessStatusCode();
        using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        if (!json.RootElement.TryGetProperty(field, out var value))
            throw new JsonException("Brak pola w odpowiedzi GIOŚ.");
        // Kopia pozostaje dostępna po zamknięciu dokumentu JSON.
        return value.Clone();
    }

    public static async Task<object> IndexAsync(int id)
    {
        var value = await FetchAsync($"aqindex/getIndex/{id}", "AqIndex");
        return new
        {
            id,
            category = value.GetProperty("Nazwa kategorii indeksu").GetString(),
            time = value.GetProperty("Data danych źródłowych, z których policzono wartość indeksu dla wskaźnika st").GetString()
        };
    }

    public static async Task<object> Pm10Async(int id)
    {
        var sensors = await FetchAsync($"station/sensors/{id}", "Lista stanowisk pomiarowych dla podanej stacji");
        foreach (var sensor in sensors.EnumerateArray())
        {
            // Jedna stacja może mieć osobne stanowiska dla różnych zanieczyszczeń.
            if (sensor.GetProperty("Wskaźnik - kod").GetString() != "PM10")
                continue;

            var sensorId = sensor.GetProperty("Identyfikator stanowiska").GetInt32();
            var data = await FetchAsync($"data/getData/{sensorId}", "Lista danych pomiarowych");

            // Najnowszy wpis bywa pusty, dlatego szukamy pierwszej liczby.
            var rows = data.EnumerateArray()
                .OrderByDescending(row => row.GetProperty("Data").GetString(), StringComparer.Ordinal);
            foreach (var row in rows)
            {
                var value = row.GetProperty("Wartość");
                if (value.ValueKind == JsonValueKind.Number)
                    return new { id, value = value.GetDouble(), time = row.GetProperty("Data").GetString() };
            }
        }
        return new { id };
    }
}
