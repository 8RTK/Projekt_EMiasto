const themeSelect = document.getElementById("theme-select");
const systemTheme = window.matchMedia("(prefers-color-scheme: dark)");
const themeStorageKey = "projekt-emasto-theme";

function applyTheme() {
    const savedTheme = localStorage.getItem(themeStorageKey);
    const theme = ["system", "light", "dark"].includes(savedTheme) ? savedTheme : "system";
    themeSelect.value = theme;
    document.documentElement.classList.toggle(
        "dark-theme",
        theme === "dark" || (theme === "system" && systemTheme.matches)
    );
}

themeSelect.addEventListener("change", () => {
    localStorage.setItem(themeStorageKey, themeSelect.value);
    applyTheme();
});

if (systemTheme.addEventListener)
    systemTheme.addEventListener("change", applyTheme);
else
    systemTheme.addListener(applyTheme);

applyTheme();
