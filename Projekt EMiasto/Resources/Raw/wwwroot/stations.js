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
let selectedRegion;
const connectionStatus = document.getElementById("connection-status");
let offline = false;
let connectionTimer;

function updateConnectionStatus() {
    connectionStatus.hidden = !offline;
    if (!offline) return;

    // Pokazujemy godzinę pomiaru GIOŚ, a nie godzinę pobrania danych.
    const readings = [...stationsById.values()];
    const newest = field => readings.map(station => station[field]?.time).filter(Boolean).sort().at(-1);
    const timestamps = [["PM10", newest("reading")], ["Indeks GIOŚ", newest("index")]]
        .filter(([, time]) => time)
        .map(([label, time]) => label + " · " + time.replace("T", " ").slice(0, 16));
    connectionStatus.textContent = "Brak połączenia z internetem. " +
        (timestamps.length ? "Ostatnie dostępne dane: " + timestamps.join("  |  ") : "Brak wcześniej pobranych pomiarów.");
}

// Krótka zwłoka zapobiega miganiu komunikatu przy przełączaniu Wi-Fi i danych mobilnych.
window.setInternetStatus = online => {
    clearTimeout(connectionTimer);
    if (online) {
        offline = false;
        updateConnectionStatus();
        return;
    }

    connectionTimer = setTimeout(() => {
        offline = true;
        updateConnectionStatus();
    }, 1200);
};

if (window.HybridWebView?.SendRawMessage) {
    window.HybridWebView.SendRawMessage("network-status");
} else {
    const checkInternet = () => window.setInternetStatus(navigator.onLine);
    window.addEventListener("online", checkInternet);
    window.addEventListener("offline", checkInternet);
    checkInternet();
}

function renderGiosLegend() {
    const list = document.getElementById("gios-levels");
    for (const [category, [color, advice]] of Object.entries(levels)) {
        const item = document.createElement("li");
        const swatch = document.createElement("span");
        const text = document.createElement("div");
        swatch.className = "level-swatch";
        swatch.style.backgroundColor = color;
        line(text, "span", category).className = "level-name";
        line(text, "span", advice);
        item.append(swatch, text);
        list.append(item);
    }
}
renderGiosLegend();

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
    // Odświeżenie listy stacji nie kasuje pomiarów, jeśli sieć zniknie w trakcie.
    const previousStations = new Map(stationsById);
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
        stationsById.set(station.id, {marker, status, date, advice, pm, name: station.name, code: station.code});
    }
    for (const id of stationsById.keys()) {
        const previous = previousStations.get(id);
        if (previous?.index) window.updateIndex(previous.index);
        if (previous?.reading) window.updatePm(previous.reading);
    }
    stationStatus.hidden = true;
    window.redrawAir();
};

window.updateIndex = reading => {
    const station = stationsById.get(reading.id);
    if (!station) return;
    // Nie zastępuj ostatniej poprawnej wartości błędem ani pustą odpowiedzią.
    if (reading.time && categories.includes(reading.category)) {
        if (!station.index || reading.time >= station.index.time) station.index = reading;
    }
    reading = station.index ?? reading;
    const level = levels[reading.category];
    const current = level && isRecent(reading.time);
    station.status.textContent = reading.error ? "Indeks niedostępny" :
        current ? "Indeks · " + reading.category : "Brak aktualnego indeksu";
    station.date.textContent = reading.time ? "Dane GIOŚ · " + reading.time : "";
    summarizeCity();
    station.advice.textContent = current ? level[1] : "Sprawdź dane ponownie później.";
    window.refreshRegionalRecommendation();
    updateConnectionStatus();
};
window.updatePm = reading => {
    const station = stationsById.get(reading.id);
    if (!station) return;
    if (reading.time && Number.isFinite(reading.value) && reading.value >= 0) {
        if (!station.reading || reading.time >= station.reading.time) station.reading = reading;
    }
    reading = station.reading ?? reading;
    window.redrawAir();
    station.pm.textContent = typeof reading.value === "number"
        ? "PM10 · " + reading.value.toLocaleString("pl-PL") + " µg/m³ · " + reading.time + (isRecent(reading.time) ? "" : " (archiwalny)")
        : reading.error ? "Nie udało się pobrać PM10." : "Brak pomiaru PM10.";
    updateConnectionStatus();
};
const panel = document.getElementById("recommendations");
const legendView = document.getElementById("legend-view");
const regionView = document.getElementById("region-view");
const narrowScreen = window.matchMedia("(max-width: 760px)");

// Na dużym ekranie panel jest częścią układu, na telefonie otwieramy go nad mapą.
function adjustPanel() {
    panel.close();
    if (!narrowScreen.matches) panel.show();
}
adjustPanel();
narrowScreen.addEventListener("change", adjustPanel);

function showPanel(region) {
    document.getElementById("data-legend").hidden = region;
    document.getElementById("regional-recommendation").hidden = !region;
    legendView.setAttribute("aria-pressed", String(!region));
    regionView.setAttribute("aria-pressed", String(region));
    if (narrowScreen.matches && !panel.open) panel.showModal();
    panel.scrollTop = 0;
}

document.getElementById("open-legend").onclick = () => showPanel(false);
document.getElementById("close-panel").onclick = () => panel.close();
legendView.onclick = () => showPanel(false);
regionView.onclick = () => showPanel(true);
panel.onclick = event => {
    if (event.target === panel && event.clientX < panel.getBoundingClientRect().left)
        panel.close();
};

window.showRegionalRecommendation = (name, latlng) => {
    selectedRegion = {name, latlng};
    regionView.hidden = false;
    window.refreshRegionalRecommendation();
    showPanel(true);
};
window.refreshRegionalRecommendation = () => {
    if (!selectedRegion) return;

    const {name, latlng} = selectedRegion;
    const pm10 = window.estimatePm10At?.(latlng);
    document.getElementById("recommendation-region").textContent = name;
    document.getElementById("recommendation-pm").textContent = typeof pm10 === "number"
        ? "Szacowane PM10 w tej okolicy · " + pm10.toLocaleString("pl-PL", {maximumFractionDigits: 1}) + " µg/m³."
        : "Za mało aktualnych pomiarów PM10, aby oszacować jakość w tej okolicy.";

    const index = document.getElementById("recommendation-index");
    const advice = document.getElementById("recommendation-advice");
    const source = document.getElementById("recommendation-source");
    const recommendation = window.getRegionalRecommendation(latlng);
    index.style.setProperty("--level", recommendation ? levels[recommendation.category][0] : neutral);
    if (!recommendation) {
        index.textContent = "Brak aktualnego indeksu GIOŚ w okolicy.";
        advice.textContent = "Zalecenie będzie dostępne po pobraniu aktualnych danych ze stacji.";
        source.textContent = "";
        return;
    }

    index.textContent = "Indeks GIOŚ · " + recommendation.category;
    advice.textContent = recommendation.advice;
    source.textContent = recommendation.source;
};
window.getRegionalRecommendation = latlng => {
    let nearest;
    let nearestDistance = Infinity;
    for (const station of stationsById.values()) {
        if (!station.index || !levels[station.index.category] || !isRecent(station.index.time)) continue;
        const distance = station.marker.getLatLng().distanceTo(latlng);
        if (distance < nearestDistance) {
            nearest = station;
            nearestDistance = distance;
        }
    }
    if (!nearest) return null;

    return {
        category: nearest.index.category,
        advice: levels[nearest.index.category][1],
        source: "Najbliższa stacja: " + nearest.name + " · dane z " + nearest.index.time + "."
    };
};
window.finishRefresh = () => { refresh.disabled = false; window.redrawAir(); };
refresh.onclick = () => {
    if (offline) return;
    refresh.disabled = true;
    stationStatus.textContent = "Odświeżanie danych GIOŚ…";
    stationStatus.hidden = false;
    window.HybridWebView.SendRawMessage("map-ready");
};
