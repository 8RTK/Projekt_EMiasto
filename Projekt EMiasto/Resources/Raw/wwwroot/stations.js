const levels = {
    "Bardzo dobry": ["#14744b", "Warunki sprzyjają spacerom i aktywności na zewnątrz."],
    "Dobry": ["#63aa39", "Możesz zaplanować zwykłą aktywność na świeżym powietrzu."],
    "Umiarkowany": ["#e8bd28", "Osoby szczególnie wrażliwe mogą rozważyć krótszy wysiłek na zewnątrz."],
    "Dostateczny": ["#e38328", "Ogranicz długi, intensywny wysiłek, zwłaszcza jeśli należysz do grupy wrażliwej."],
    "Zły": ["#ce443e", "Ogranicz aktywność na zewnątrz. Osoby szczególnie wrażliwe powinny unikać przebywania na dworze."],
    "Bardzo zły": ["#85243b", "Przełóż aktywność na zewnątrz. Osoby szczególnie wrażliwe powinny pozostać w pomieszczeniach."]
};
const neutral = "#77857e";
const stationsById = new Map();
const refresh = document.getElementById("refresh");

const categories = Object.keys(levels);
const descriptions = ["bardzo dobre", "dobre", "umiarkowane", "dostateczne", "złe", "bardzo złe"];

function summarizeCity() {
    const quality = document.getElementById("quality");
    const coverage = document.getElementById("coverage");
    const ranks = [];
    for (const {index} of stationsById.values()) {
        if (index && levels[index.category] && isRecent(index.time))
            ranks.push(categories.indexOf(index.category));
    }
    ranks.sort((a, b) => a - b);
    const n = ranks.length;
    const source = "Indeksy GIOŚ · " + n + "/" + stationsById.size + " stacji";
    if (n < 2) {
        quality.textContent = refresh.disabled ? "Kraków · pobieranie indeksów…" :
            n ? "Kraków · za mało danych do oceny" : "Kraków · brak aktualnych indeksów";
        quality.style.setProperty("--quality-color", neutral);
        coverage.textContent = n ? source + " · " + categories[ranks[0]] : "";
        return;
    }

    // Przy parzystej liczbie stacji wybieramy gorszą z dwóch środkowych ocen.
    const typical = ranks[Math.floor(n / 2)];
    const worst = ranks[n - 1];
    quality.textContent = "Kraków · powietrze " + descriptions[typical];
    quality.style.setProperty("--quality-color", levels[categories[typical]][0]);
    coverage.textContent = source + (worst > typical ? " · lokalnie " + descriptions[worst] : "");
}

function line(parent, tag, content) {
    const element = document.createElement(tag);
    element.textContent = content;
    parent.append(element);
    return element;
}

function isRecent(time) {
    if (!time) return false;
    const warsaw = new Date().toLocaleString("sv-SE", { timeZone: "Europe/Warsaw" });
    const age = Date.parse(warsaw.replace(" ", "T") + "Z") - Date.parse(time.replace(" ", "T") + "Z");
    return age >= 0 && age <= 3 * 3600000;
}

window.addStations = stations => {
    stationLayer.clearLayers();
    stationsById.clear();
    for (const station of stations) {
        const popup = document.createElement("section");
        line(popup, "small", "STACJA GIOŚ · " + station.code);
        line(popup, "h3", station.name);
        if (station.address) line(popup, "div", station.address);
        const status = line(popup, "strong", "Pobieranie indeksu…");
        const date = line(popup, "small", "");
        const advice = line(popup, "p", "");
        const pm = line(popup, "footer", "Pobieranie PM10…");
        const marker = L.circleMarker([station.latitude, station.longitude], {
            radius: 9, color: "#fff", weight: 3, fillColor: neutral, fillOpacity: 1
        }).bindPopup(popup, {maxWidth: 280}).addTo(stationLayer);
        stationsById.set(station.id, {marker, status, date, advice, pm});
    }
    stationStatus.hidden = true;
    window.redrawAir();
};

window.updateIndex = reading => {
    const station = stationsById.get(reading.id);
    if (!station) return;
    station.index = reading;
    const level = levels[reading.category];
    const current = level && isRecent(reading.time);
    station.status.textContent = reading.error ? "Indeks niedostępny" :
        current ? "Indeks · " + reading.category : "Brak aktualnego indeksu";
    station.date.textContent = reading.time ? "Dane GIOŚ · " + reading.time : "";
    summarizeCity();
    station.advice.textContent = current ? level[1] : "Sprawdź dane ponownie później.";
};
window.updatePm = reading => {
    const station = stationsById.get(reading.id);
    if (!station) return;
    station.reading = reading;
    window.redrawAir();
    station.pm.textContent = typeof reading.value === "number"
        ? "PM10 · " + reading.value.toLocaleString("pl-PL") + " µg/m³ · " + reading.time + (isRecent(reading.time) ? "" : " (archiwalny)")
        : reading.error ? "Nie udało się pobrać PM10." : "Brak pomiaru PM10.";
};
window.finishRefresh = () => { refresh.disabled = false; window.redrawAir(); };
refresh.onclick = () => {
    refresh.disabled = true;
    stationStatus.textContent = "Odświeżanie danych GIOŚ…";
    stationStatus.hidden = false;
    window.HybridWebView.SendRawMessage("map-ready");
};
