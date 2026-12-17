// Współrzędne w pikselach Mercatora przy stałym powiększeniu.
function estimate(point, samples) {
    let weightedSum = 0;
    let totalWeight = 0;
    for (const sample of samples) {
        const distanceSquared = (point.x - sample.x) ** 2 + (point.y - sample.y) ** 2;

        // W miejscu stacji znamy wynik. Unikamy też dzielenia przez zero.
        if (distanceSquared < 1e-10) return sample.value;

        // Dwa razy bliższa stacja ma cztery razy większy wpływ na wynik.
        const weight = 1 / distanceSquared;
        weightedSum += sample.value * weight;
        totalWeight += weight;
    }
    return totalWeight ? weightedSum / totalWeight : null;
}

// Punkty skali odpowiadają 0, 50 i 100 µg/m³.
function color(value) {
    const stops = [[24, 165, 104], [245, 204, 57], [211, 40, 58]];
    const t = Math.min(2, Math.max(0, value / 50));
    const i = t < 1 ? 0 : 1;
    return stops[i].map((v, channel) => Math.round(v + (stops[i+1][channel] - v) * (t-i)));
}

function setupAir(map, districts, bounds) {
    const filter = document.getElementById("threshold");
    const count = document.getElementById("count");
    let samples = [];
    const project = latlng => map.project(latlng, 16);

    // Kafelki są pod maską miasta i obrysami dzielnic.
    const Surface = L.GridLayer.extend({
        createTile(coords) {
            const tile = document.createElement("canvas");
            const size = 64;
            tile.width = tile.height = size;
            if (samples.length < 2) return tile;
            const ctx = tile.getContext("2d");
            const pixels = ctx.createImageData(size, size);
            const step = 256 / size * 2 ** (16 - coords.z);
            const min = Number(filter.value);
            for (let y = 0; y < size; y++) {
                for (let x = 0; x < size; x++) {
                    const value = estimate({
                        x: (coords.x * size + x + .5) * step,
                        y: (coords.y * size + y + .5) * step
                    }, samples);
                    if (value >= min)
                        pixels.data.set([...color(value), 255], (y * size + x) * 4);
                }
            }
            ctx.putImageData(pixels, 0, 0);
            return tile;
        }
    });
    const surface = new Surface({bounds, noWrap: true, opacity: .58, zIndex: 300}).addTo(map);
    const colors = document.getElementById("colors");
    colors.onchange = () => {
        filter.disabled = !colors.checked;
        document.querySelector(".scale").hidden = !colors.checked;
        if (colors.checked) surface.addTo(map);
        else map.removeLayer(surface);
    };
    filter.onchange = () => surface.redraw();
    document.getElementById("points").onchange = event => {
        if (event.target.checked) stationLayer.addTo(map);
        else map.removeLayer(stationLayer);
    };

    let selected;
    function describe() {
        if (!selected) return;
        const {element, latlng} = selected;
        const value = samples.length >= 2 ? estimate(project(latlng), samples) : null;
        element.textContent = value === null ? "Za mało danych do oszacowania PM10" :
            "Szacowane PM10 w tym miejscu · " + value.toLocaleString("pl-PL", {maximumFractionDigits: 1}) + " µg/m³";
    }
    districts.eachLayer(layer => {
        layer.on("click", event => {
            const props = layer.feature.properties;
            const popup = document.createElement("section");
            line(popup, "h3", props.number + " · " + props.name);
            selected = {element: line(popup, "div", ""), latlng: event.latlng};
            describe();
            L.popup().setLatLng(event.latlng).setContent(popup).openOn(map);
        });
    });

    window.redrawAir = () => {
        samples = [];
        for (const {marker, reading} of stationsById.values()) {
            const valid = Number.isFinite(reading?.value) && reading.value >= 0 && isRecent(reading.time);
            marker.setStyle({fillColor: valid ? "rgb(" + color(reading.value).join(",") + ")" : neutral});
            if (valid) samples.push({...project(marker.getLatLng()), value: reading.value});
        }
        summarizeCity();
        if (samples.length < 2) {
            count.textContent = refresh.disabled ? "Pobieranie PM10…" : "Za mało danych PM10 do mapy";
        } else {
            const mean = samples.reduce((sum, sample) => sum + sample.value, 0) / samples.length;
            count.textContent = "Średnie PM10 · " + mean.toLocaleString("pl-PL", {maximumFractionDigits: 1})
                + " µg/m³ (" + samples.length + "/" + stationsById.size + " stacji)";
        }
        if (colors.checked) surface.redraw();
        describe();
    };
    // Usuwamy z obliczeń odczyty starsze niż trzy godziny, nawet bez odświeżenia.
    setInterval(window.redrawAir, 60000);
}
