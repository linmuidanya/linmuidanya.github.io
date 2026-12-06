(() => {
  const panel = document.querySelector("[data-old-home-draft]");
  if (!panel) return;

  let draft;
  try {
    draft = JSON.parse(localStorage.getItem("homepage-editor-draft"));
  } catch {
    return;
  }
  if (!draft || typeof draft !== "object") return;

  const labels = {
    title: "Display name",
    eyebrow: "Affiliation",
    introduction: "Bio",
    resources_label: "Library navigation label",
    resources_title: "Library heading",
    recent_label: "Blog navigation label",
    recent_title: "Recent writing heading",
  };
  const list = panel.querySelector("dl");
  for (const [key, label] of Object.entries(labels)) {
    if (typeof draft[key] !== "string" || !draft[key].trim()) continue;
    const name = document.createElement("dt");
    const value = document.createElement("dd");
    name.textContent = label;
    value.textContent = draft[key];
    list.append(name, value);
  }
  panel.hidden = !list.childElementCount;
})();
