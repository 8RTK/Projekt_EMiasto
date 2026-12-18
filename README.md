# Projekt EMiasto

Robimy aplikację o jakości powietrza w Krakowie. Na mapie widać granice 18 dzielnic i punkty stacji GIOŚ. Panel mapy wyjaśnia dane i kategorie GIOŚ. Po kliknięciu dzielnicy albo ustaleniu lokalizacji w Krakowie pokazuje nazwę i numer dzielnicy oraz zalecenie dla okolicy. Kliknięcie stacji pokazuje nazwę, kod i ulicę, jeśli GIOŚ podał ją w odpowiedzi.

## Zespół projektowy

| Imię i nazwisko | Identyfikator | Nr albumu |
| --- | --- | --- |
| Bartosz Kurbiel | `8RTK` | 177909 |
| Filip Leśnik | `Chlebakk` | 178701 |

## Zrobione

- Podsumowanie nad mapą pokazuje typową jakość powietrza w Krakowie i najgorszą lokalną ocenę, jeśli jest gorsza. Sortujemy aktualne indeksy GIOŚ od najlepszego do najgorszego i wybieramy środkową kategorię (przy parzystej liczbie gorszą z dwóch środkowych). To szacunek aplikacji. Osobno pokazujemy średnią arytmetyczną PM10. Każde zestawienie wymaga co najmniej dwóch stacji z danymi z ostatnich trzech godzin. Filtry mapy nie zmieniają podsumowania.

- Mapa Leaflet na jasnym podkładzie Esri World Light Gray. Przesuwanie i oddalanie są ograniczone do Krakowa, a podkład poza obrysami dzielnic jest zasłonięty. Przy powiększeniu 17 i 18 Leaflet skaluje kafelki z poziomu 16, ponieważ wyższe poziomy Esri zwracają obraz zastępczy nad Krakowem.
- Kolor obszarów i punktów odpowiada PM10 w µg/m³. Skala przechodzi od zieleni przez żółty (50) do czerwieni (100 i więcej). Filtr ukrywa obszary poniżej wybranego progu. Szare punkty nie mają aktualnego pomiaru. Przełącznik „Kolory PM10” ukrywa warstwę barwną i zachowuje wybrany próg. Widoczność stacji można zmieniać niezależnie.
- Kliknięcie dzielnicy pokazuje szacunek w wybranym miejscu. Używamy średniej ważonej odwrotnością kwadratu odległości na mapie. Uwzględniamy co najmniej dwie stacje z pomiarami do 3 godzin. Na obrzeżach i daleko od stacji wynik jest mniej pewny. Skala jest poglądowa. Oficjalny indeks GIOŚ można sprawdzić w szczegółach stacji.
- Panel pokazuje szacowane PM10 dla wybranego miejsca oraz zalecenie z najbliższej stacji, która ma aktualny indeks GIOŚ. PM10 i indeks stacji są wyświetlane osobno. Na telefonie panel wysuwa się z prawej po kliknięciu dzielnicy lub przycisku „Legenda”. Można przełączyć się między widokami „Legenda” i „Okolica”, a panel zamknąć krzyżykiem lub dotknięciem poza nim. Na szerokim ekranie panel jest widoczny obok mapy.
- Mapa pokazuje komunikaty, jeśli GIOŚ nie odpowiada w ciągu 15 sekund, zwraca błąd lub dane w innym formacie.
- Po utracie internetu aplikacja po około sekundzie pokazuje komunikat. Pomiary trzymamy w pamięci otwartej mapy. Jeśli zdążyły się wczytać, podajemy osobno datę i godzinę najnowszego dostępnego odczytu PM10 i indeksu GIOŚ. Po ponownym uruchomieniu aplikacji bez internetu wcześniejsze pomiary są niedostępne. Do szacowania na mapie nadal używamy pomiarów z ostatnich trzech godzin. Po powrocie połączenia komunikat znika i można ponownie wybrać „Odśwież”.

Aplikacja otwiera mapę od razu. „Moja lokalizacja” prosi o dostęp do położenia i pokazuje jednorazową pozycję w zasięgu mapy. Przy ponownej próbie usuwamy poprzedni znacznik. Jeśli brakuje uprawnień, lokalizacja jest wyłączona lub pozycja jest niedostępna, aplikacja pokazuje komunikat. Ikony oznaczają Rynek Główny, Wawel, Plac Centralny i [UKEN przy ul. Podchorążych 2](https://www.uken.krakow.pl/infrastruktura-1/nowy-budynek-up-ul-podchorazych-2). Kliknięcie ikony otwiera dwuzdaniowy opis miejsca, a najechanie kursorem pokazuje jego nazwę. Motyw domyślnie podąża za ustawieniem urządzenia; można go też zmienić w selektorze „Motyw”. Warstwa szacowanego PM10 zachowuje swoje kolory niezależnie od motywu.

## Jak pobieramy stacje

1. Po przygotowaniu mapy Leaflet wysyła do aplikacji MAUI komunikat `map-ready`.
2. Kod C# pobiera pierwszą stronę katalogu stacji GIOŚ z parametrami `page=0&size=500`. `size=500` ustala maksymalną liczbę rekordów na stronie. Filtrowanie odbywa się w aplikacji, która na razie odczytuje tylko pierwszą stronę. [Endpoint katalogu stacji](https://api.gios.gov.pl/pjp-api/v1/rest/station/findAll?page=0&size=500)
3. Z pola `Lista stacji pomiarowych` wybieramy rekordy, których `Kod stacji` zaczyna się od `MPKRAK`. Wielkość liter nie ma znaczenia. Pomijamy rekordy bez nazwy lub współrzędnych, których nie da się odczytać.
4. Kod, nazwa, opcjonalna ulica i współrzędne trafiają jako JSON do funkcji `addStations` w JavaScripcie. Leaflet rysuje z nich punkty. Podczas sprawdzenia API pierwsza strona zawierała 288 stacji, z czego 9 miało kod zaczynający się od `MPKRAK`.

Dla każdej stacji pobieramy indeks z aqindex/getIndex. Przy starcie i po odświeżeniu aplikacja wyszukuje stanowisko PM10 w station/sensors i pobiera jego dane przez data/getData. Zalecenia są przypisane do kategorii polskiego indeksu. [Skala i zalecenia GIOŚ](https://powietrze.gios.gov.pl/pjp/content/health_informations?lang=pl)

## Jak działa kolorowanie mapy

Funkcja `estimate` w `air.js` przypisuje każdej stacji wagę równą 1/d², gdzie d oznacza odległość od wybranego punktu. Mnożymy pomiary przez ich wagi, sumujemy wyniki i dzielimy przez sumę wag. W miejscu stacji od razu zwracamy jej pomiar.

Dla dwóch stacji z wynikami 100 i 50 µg/m³ w połowie drogi otrzymamy 75 µg/m³. Gdy pierwsza stacja jest dwa razy bliżej niż druga, jej waga jest cztery razy większa. Wynik wynosi wtedy (4 × 100 + 50) / 5 = 90 µg/m³.

## Gdzie co jest

Frontend mapy działa w widoku HybridWebView aplikacji .NET MAUI. HTML określa układ, CSS wygląd, a JavaScript obsługuje mapę Leaflet, filtry, panel zaleceń i wyświetlanie pomiarów. Kod C# pobiera dane z GIOŚ i obsługuje funkcje urządzenia, takie jak lokalizacja i sprawdzanie połączenia.

| Plik | Co zawiera |
| --- | --- |
| `Projekt EMiasto/MainPage.xaml` | Widok mapy. |
| `Projekt EMiasto/MainPage.xaml.cs` | Zapytania do GIOŚ, filtrowanie kodów `MPKRAK`, stan połączenia i pobranie lokalizacji. |
| `Projekt EMiasto/Resources/Raw/wwwroot/index.html` | Układ strony, przyciski i panel zaleceń dla wybranej okolicy. |
| `Projekt EMiasto/Resources/Raw/wwwroot/map.js` | Uruchomienie Leaflet, granice dzielnic, ikony miejsc i lokalizacja. |
| `Projekt EMiasto/Resources/Raw/wwwroot/map.css` | Wygląd mapy i panelu. |
| `Projekt EMiasto/Resources/Raw/wwwroot/dzielnice.json` | Lokalne granice dzielnic w GeoJSON. Współrzędne przeliczyliśmy z EPSG:2178 na WGS84. |
| `Projekt EMiasto/Resources/Raw/wwwroot/air.js` | Interpolacja PM10, filtry i średnia z pomiarów. |
| `Projekt EMiasto/AirReadings.cs` | Indeks jakości powietrza i pomiary PM10. |
| `Projekt EMiasto/Resources/Raw/wwwroot/stations.js` | Punkty stacji, ocena powietrza, panel zaleceń i komunikat o braku internetu z godzinami pomiarów. |
| `Projekt EMiasto/AppShell.xaml` | Ustawienie mapy jako strony startowej. |

## Uruchomienie

Otwórz `Projekt EMiasto.sln` w Riderze i uruchom projekt .NET 10 MAUI na Windows albo Androidzie. Połączenie z internetem jest potrzebne do pobrania biblioteki Leaflet, kafelków Esri i listy stacji z GIOŚ. Aplikacja korzysta z publicznych adresów skonfigurowanych w kodzie i nie wymaga wpisywania klucza API.

Granice dzielnic są z miejskiego katalogu MSIP, katalog stacji z GIOŚ, a podkład mapy z Esri World Light Gray. [Dzielnice w katalogu MSIP Kraków](https://msip.krakow.pl/dataset/1483) · [Dokumentacja API GIOŚ](https://powietrze.gios.gov.pl/pjp/content/api?theme=default) · [Esri World Light Gray](https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer)
