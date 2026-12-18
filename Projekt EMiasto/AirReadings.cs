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
        if (json.RootElement.ValueKind != JsonValueKind.Object ||
            !json.RootElement.TryGetProperty(field, out var value))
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
            category = ReadText(value, "Nazwa kategorii indeksu"),
            time = ReadText(value, "Data danych źródłowych, z których policzono wartość indeksu dla wskaźnika st")
        };
    }

    public static async Task<object> Pm10Async(int id)
    {
        var sensors = await FetchAsync($"station/sensors/{id}", "Lista stanowisk pomiarowych dla podanej stacji");
        foreach (var sensor in sensors.EnumerateArray())
        {
            // Jedna stacja może mieć osobne stanowiska dla różnych zanieczyszczeń.
            if (ReadText(sensor, "Wskaźnik - kod") != "PM10" ||
                !sensor.TryGetProperty("Identyfikator stanowiska", out var sensorIdField) ||
                sensorIdField.ValueKind != JsonValueKind.Number ||
                !sensorIdField.TryGetInt32(out var sensorId))
                continue;

            var data = await FetchAsync($"data/getData/{sensorId}", "Lista danych pomiarowych");

            if (FindLatestPm10(data) is { } reading)
                return new { id, value = reading.Value, time = reading.Time };
        }
        return new { id };
    }

    private static (double Value, string Time)? FindLatestPm10(JsonElement data)
    {
        (double Value, string Time)? latest = null;
        foreach (var row in data.EnumerateArray())
        {
            var time = ReadText(row, "Data");
            if (string.IsNullOrWhiteSpace(time) ||
                !row.TryGetProperty("Wartość", out var field) ||
                field.ValueKind != JsonValueKind.Number ||
                !field.TryGetDouble(out var value) ||
                !double.IsFinite(value) || value < 0)
                continue;

            if (latest is null || string.CompareOrdinal(time, latest.Value.Time) > 0)
                latest = (value, time);
        }

        return latest;
    }

    private static string? ReadText(JsonElement element, string propertyName)
    {
        if (element.ValueKind == JsonValueKind.Object &&
            element.TryGetProperty(propertyName, out var value) &&
            value.ValueKind == JsonValueKind.String)
            return value.GetString();

        return null;
    }
}
