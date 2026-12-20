/* Set al-folio's system/light/dark theme before first paint. */
(() => {
  let saved = "system";
  try { saved = localStorage.getItem("academic-site-theme") || "system"; } catch {}
  const choice = ["system", "dark", "light"].includes(saved) ? saved : "system";
  const dark = matchMedia("(prefers-color-scheme: dark)").matches;
  document.documentElement.dataset.folioThemeChoice = choice;
  document.documentElement.dataset.theme = choice === "system" ? (dark ? "dark" : "light") : choice;
})();
