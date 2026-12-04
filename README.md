# Projekt EMiasto

Robimy aplikację o jakości powietrza w Krakowie. Na tym etapie jest gotowy ekran mapy z granicami 18 dzielnic. Po kliknięciu dzielnicy wyświetla się jej nazwa i numer. Na ekranie jest przycisk filtrów, który włączymy w kolejnym etapie. Pobieranie i wyświetlanie danych ze stacji GIOŚ to osobna część projektu.

## Gdzie co jest

| Plik | Co zawiera |
| --- | --- |
| `Projekt EMiasto/MainPage.xaml` | Ekran startowy z mapą i przyciskiem filtrów. |
| `Projekt EMiasto/MainPage.xaml.cs` | Ustawienia widoku mapy dla systemu, na którym działa aplikacja. |
| `Projekt EMiasto/Resources/Raw/wwwroot/index.html` | Mapa w Leaflet, ograniczenie przesuwania i oddalania oraz wyświetlanie granic i nazw dzielnic. |
| `Projekt EMiasto/Resources/Raw/wwwroot/dzielnice.json` | Lokalne granice dzielnic w GeJSON. Współrzędne przeliczyliśmy z EPSG:2178 na WGS84. |
| `Projekt EMiasto/AppShell.xaml` | Ustawienie mapy jako strony startowej. |

## Uruchomienie

Otwórz `Projekt EMiasto.sln` w Riderze i uruchom projekt .NET MAUI na Windows albo Androidzie. Do wczytania biblioteki Leaflet i podkładu mapy potrzebne jest połączenie z internetem.

Granice pochodzą z miejskiego katalogu danych, a podkład z OpenStreetMap. [Dzielnice w katalogu MSIP Kraków](https://msip.krakow.pl/dataset/1483) · [OpenStreetMap](https://www.openstreetmap.org/copyright)
