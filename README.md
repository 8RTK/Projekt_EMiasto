# Projekt EMiasto

Robimy aplikację o jakości powietrza w Krakowie. Ekran mapy pokazuje granice 18 dzielnic oraz punkty stacji GIOŚ z Krakowa, wybierane po kodzie zaczynającym się od `MPKRAK`. Po kliknięciu dzielnicy wyświetla się jej nazwa i numer; kliknięcie punktu stacji pokazuje jej nazwę i kod. Jasny podkład mapy pochodzi z Esri World Light Gray. Na ekranie jest przycisk filtrów, który włączymy w kolejnym etapie.

## Zrobione

- Mapa Leaflet z granicami 18 dzielnic Krakowa i możliwością sprawdzenia ich nazw.
- Jasny podkład Esri World Light Gray.
- Pobieranie stacji z API GIOŚ, filtrowanie krakowskich kodów `MPKRAK` i pokazywanie stacji na mapie.
- Obsługa komunikacji między mapą a aplikacją MAUI oraz komunikaty o błędach ładowania stacji.

## Gdzie co jest

| Plik | Co zawiera |
| --- | --- |
| `Projekt EMiasto/MainPage.xaml` | Ekran startowy z mapą i przyciskiem filtrów. |
| `Projekt EMiasto/MainPage.xaml.cs` | Pobieranie stacji z API GIOŚ, filtrowanie kodów `MPKRAK` i przekazanie ich do mapy; ustawienia widoku mapy dla platform. |
| `Projekt EMiasto/Resources/Raw/wwwroot/index.html` | Mapa w Leaflet, ograniczenie przesuwania i oddalania oraz wyświetlanie granic dzielnic i punktów stacji. |
| `Projekt EMiasto/Resources/Raw/wwwroot/dzielnice.json` | Lokalne granice dzielnic w GeJSON. Współrzędne przeliczyliśmy z EPSG:2178 na WGS84. |
| `Projekt EMiasto/AppShell.xaml` | Ustawienie mapy jako strony startowej. |

## Uruchomienie

Otwórz `Projekt EMiasto.sln` w Riderze i uruchom projekt .NET MAUI na Windows albo Androidzie. Połączenie z internetem jest potrzebne do wczytania biblioteki Leaflet, podkładu mapy Esri i listy stacji z API GIOŚ.

Granice pochodzą z miejskiego katalogu danych, a dane stacji z API GIOŚ. [Dzielnice w katalogu MSIP Kraków](https://msip.krakow.pl/dataset/1483) · [API GIOŚ](https://powietrze.gios.gov.pl/pjp) · [Esri World Light Gray](https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer) · [OpenStreetMap](https://www.openstreetmap.org/copyright)
