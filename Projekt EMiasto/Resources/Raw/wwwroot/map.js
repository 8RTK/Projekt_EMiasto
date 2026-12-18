const mapStatus = document.getElementById("map-status");
const stationStatus = document.getElementById("station-status");
let stationLayer;

window.showStationError = message => {
    stationStatus.textContent = message || "Nie udało się pobrać stacji GIOŚ.";
    stationStatus.hidden = false;
};

function addLandmarks(map) {
    const places = [
        ["Rynek Główny", 50.0617, 19.9373, "market",
            "Rynek Główny jest jednym z największych średniowiecznych placów Europy i centralnym punktem Starego Miasta. Znajdują się tu między innymi Sukiennice i Kościół Mariacki.",
            "M3 10l2-6h14l2 6a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0ZM5 13v7h14v-7M10 20v-5h4v5"],
        ["Wawel", 50.0541, 19.9353, "castle",
            "Wawel to historyczne wzgórze nad Wisłą i dawna siedziba polskich władców. Znajdują się tu Zamek Królewski oraz Katedra Wawelska.",
            "M3 21V5h2v3h3V5h1v7h6V5h1v3h3V5h2v16h-7v-4a2 2 0 0 0-4 0v4ZM12 11V2l4 2-4 2"],
        ["Plac Centralny", 50.0722, 20.0374, "square",
            "Plac Centralny im. Ronalda Reagana jest głównym punktem urbanistycznego układu Nowej Huty. Otaczają go reprezentacyjne budynki i aleje zaprojektowane w stylu socrealistycznym.",
            "M2 9l10-6 10 6ZM5 12v6m5-6v6m4-6v6m5-6v6M3 21h18"],
        ["UKEN · ul. Podchorążych 2", 50.07389, 19.90861, "campus",
            "Uniwersytet Komisji Edukacji Narodowej w Krakowie jest publiczną uczelnią kształcącą studentów w wielu dziedzinach. Zaznaczony punkt wskazuje budynek przy ul. Podchorążych 2.",
            "M2 9l10-5 10 5-10 5ZM6 12v5q6 5 12 0v-5M22 9v8"]
    ];
    for (const [name, lat, lng, type, description, path] of places) {
        const icon = L.divIcon({
            className: "landmark " + type,
            iconSize: [30, 30],
            html: `<span><svg aria-hidden="true" viewBox="0 0 24 24"><path d="${path}"/></svg></span>`
        });
        const details = document.createElement("section");
        const title = document.createElement("h3");
        title.textContent = name;
        const summary = document.createElement("p");
        summary.textContent = description;
        details.append(title, summary);
        L.marker([lat, lng], {icon, title: name, riseOnHover: true})
            .bindTooltip(name, {className: "place", direction: "top", offset: [0, -16]})
            .bindPopup(details, {maxWidth: 300})
            .addTo(map);
    }
    function spaceIcons() {
        map.getContainer().classList.toggle("overview", map.getZoom() < 12);
    }
    map.on("zoomend", spaceIcons);
    spaceIcons();
}

// O pozycję pytamy dopiero po kliknięciu przycisku.
function pointInRing(point, ring) {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, yi] = ring[i];
        const [xj, yj] = ring[j];
        if ((yi > point.lat) !== (yj > point.lat) &&
            point.lng < (xj - xi) * (point.lat - yi) / (yj - yi) + xi)
            inside = !inside;
    }
    return inside;
}

function districtAt(point, districts) {
    return districts.features.find(feature => {
        const polygons = feature.geometry.type === "Polygon"
            ? [feature.geometry.coordinates]
            : feature.geometry.coordinates;
        return polygons.some(rings =>
            pointInRing(point, rings[0]) && !rings.slice(1).some(ring => pointInRing(point, ring)));
    });
}

function setupLocation(map, bounds, districts) {
    const locate = document.getElementById("locate");
    let position;
    const message = document.getElementById("location-status");
    locate.disabled = !window.HybridWebView?.SendRawMessage;
    locate.onclick = () => {
        locate.disabled = true;
        message.textContent = "Ustalanie pozycji…";
        // Po nieudanej próbie poprzedni znacznik nie powinien wyglądać jak aktualna pozycja.
        if (position) map.removeLayer(position);
        position = undefined;
        window.HybridWebView.SendRawMessage("locate");
    };
    window.showLocation = result => {
        locate.disabled = false;
        message.textContent = result.error || "";
        if (result.error) return;
        const point = L.latLng(result.lat, result.lng);
        if (!bounds.contains(point)) {
            message.textContent = "Jesteś poza zasięgiem mapy Krakowa.";
            return;
        }
        map.setView(point, Math.max(15, map.getZoom()));
        position = L.circleMarker(point, {
            pane: "markerPane", radius: 8, color: "white", weight: 3, fillColor: "#1761ef", fillOpacity: 1
        }).addTo(map).bindTooltip("Tu jesteś").openTooltip();
        const district = districtAt(point, districts);
        if (district)
            window.showRegionalRecommendation(
                district.properties.number + " · " + district.properties.name, point);
    };
}

async function showMap() {
    if (!window.L) {
        mapStatus.textContent = "Mapa jest niedostępna. Sprawdź połączenie i wybierz „Odśwież”.";
        refresh.disabled = false;
        refresh.onclick = () => {
            if (!offline) window.location.reload();
        };
        stationStatus.hidden = true;
        return;
    }

    const response = await fetch("dzielnice.json");
    if (!response.ok) {
        throw new Error("Nie udało się wczytać granic dzielnic.");
    }
    const districts = await response.json();

    const map = L.map("map", {
        maxZoom: 18,
        maxBoundsViscosity: 1
    });
    stationLayer = L.layerGroup().addTo(map);

    const districtLayer = L.geoJSON(districts, {
        className: "district-boundary",
        style: { color: "#254f45", weight: 1.4, fillOpacity: 0 }
    });
    const cityBounds = districtLayer.getBounds();
    const viewBounds = cityBounds.pad(0.1);
    map.setMaxBounds(viewBounds);
    map.fitBounds(viewBounds);
    map.setMinZoom(map.getZoom());

    map.on("resize", event => {
        map.setMinZoom(0);
        const cityZoom = map.getBoundsZoom(viewBounds);
        map.setMinZoom(cityZoom);
        if (!event.oldSize.x || !event.oldSize.y) map.fitBounds(viewBounds);
    });

    // Wycięcia w masce odsłaniają dzielnice, a resztę podkładu zakrywają.
    const outerRing = [[-85, -180], [-85, 180], [85, 180], [85, -180]];
    const districtRings = districts.features.flatMap(district =>
        district.geometry.coordinates.map(ring => ring.map(([lon, lat]) => [lat, lon])));
    L.polygon([outerRing, ...districtRings], {
        stroke: false,
        fillColor: "#e8eee8",
        fillOpacity: 1,
        interactive: false,
        className: "map-mask"
    }).addTo(map);
    districtLayer.addTo(map);
    setupAir(map, districtLayer, cityBounds);
    addLandmarks(map);
    setupLocation(map, cityBounds, districts);
    new ResizeObserver(() => map.invalidateSize()).observe(document.getElementById("map"));

    const tiles = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}", {
        attribution: 'Tiles &copy; Esri, HERE, Garmin, <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors and the GIS user community · <a href="https://msip.krakow.pl/dataset/1483">MSIP Kraków</a> · <a href="https://powietrze.gios.gov.pl/pjp">GIOŚ</a>',
        className: "basemap-tiles",
        bounds: viewBounds,
        noWrap: true,
        // Nad Krakowem Esri zwraca ten sam obraz zastępczy na poziomach 17 i 18.
        maxNativeZoom: 16,
        maxZoom: 18
    });
    tiles.on("tileload", () => {
        mapStatus.hidden = true;
    });
    tiles.on("tileerror", () => {
        mapStatus.hidden = false;
        mapStatus.textContent = "Podkład mapy jest częściowo niedostępny.";
    });
    tiles.addTo(map);
    if (window.HybridWebView?.SendRawMessage) {
        window.HybridWebView.SendRawMessage("map-ready");
    } else {
        stationStatus.textContent = "Nie udało się połączyć mapy z aplikacją.";
    }
    window.setTimeout(() => {
        if (!stationStatus.hidden && stationStatus.textContent === "Ładowanie stacji GIOŚ…")
            stationStatus.textContent = "Brak odpowiedzi z aplikacji lub API GIOŚ.";
    }, 15000);
}

showMap().catch(() => {
    mapStatus.textContent = "Nie udało się wczytać mapy dzielnic.";
});
