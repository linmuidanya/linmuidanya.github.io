/* Keeps al-folio's collapsible nav and three-state theme without requiring Bootstrap JS. */
(() => {
  const root = document.documentElement;
  const media = matchMedia("(prefers-color-scheme: dark)");
  const toggle = document.getElementById("light-toggle");
  const status = toggle?.querySelector("[data-folio-theme-status]");
  const choices = ["system", "light", "dark"];
  const setTheme = (value, remember = false) => {
    root.dataset.folioThemeChoice = value;
    root.dataset.theme = value === "system" ? (media.matches ? "dark" : "light") : value;
    if (remember) { try { localStorage.setItem("academic-site-theme", value); } catch {} }
    if (status) status.textContent = "Current theme: " + value;
    if (toggle) toggle.title = "Theme: " + value + " (click to change)";
    const theme = root.dataset.theme;
    const comments = document.querySelectorAll('script[data-repo][data-theme][src^="https://giscus.app/"]');
    comments.forEach(script => { script.dataset.theme = theme; });
    document.querySelectorAll('iframe.giscus-frame').forEach(frame => {
      let origin;
      try { origin = new URL(frame.src).origin; } catch { return; }
      if (origin === "https://giscus.app") frame.contentWindow?.postMessage({giscus: {setConfig: {theme}}}, origin);
    });
  };
  setTheme(root.dataset.folioThemeChoice || "system");
  if (toggle) {
    toggle.hidden = false;
    toggle.addEventListener("click", () => {
      const current = choices.indexOf(root.dataset.folioThemeChoice);
      setTheme(choices[(current + 1) % choices.length], true);
    });
  }
  media.addEventListener("change", () => {
    if (root.dataset.folioThemeChoice === "system") setTheme("system");
  });
  const menu = document.getElementById("navbarNav");
  const button = document.querySelector(".folio-header .navbar-toggler");
  if (menu && button) {
    button.hidden = false;
    menu.classList.add("collapse");
    const setMenu = (open) => {
      button.setAttribute("aria-expanded", String(open));
      button.classList.toggle("collapsed", !open);
      menu.classList.toggle("show", open);
    };
    button.addEventListener("click", () => setMenu(button.getAttribute("aria-expanded") !== "true"));
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && menu.classList.contains("show")) {
        const inNav = menu.contains(document.activeElement) || document.activeElement === button;
        setMenu(false);
        if (inNav) button.focus();
      }
    });
  }
})();
