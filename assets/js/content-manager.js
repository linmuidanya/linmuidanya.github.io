(() => {
  const manager = document.querySelector("[data-content-manager]");
  if (!manager) return;
  const items = Array.from(manager.querySelectorAll("[data-select-item]"));
  if (!items.length) return;

  const toolbar = manager.querySelector("[data-selection-toolbar]");
  const count = manager.querySelector("[data-selection-count]");
  const all = manager.querySelector("[data-select-all]");
  const review = manager.querySelector("[data-review]");
  const dialog = manager.querySelector("[data-deletion-dialog]");
  const copy = dialog.querySelector("[data-copy]");
  const handoff = dialog.querySelector("[data-continue]");
  const manual = dialog.querySelector("[data-manual-copy]");
  const field = manual.querySelector("textarea");
  const status = dialog.querySelector("[data-copy-status]");
  const revision = manager.dataset.revision;
  const canDelete = /^[0-9a-f]{40}$/.test(revision);
  const filter = manager.querySelector("[data-filter]");
  const results = manager.querySelector("[data-results]");
  const normalize = text => text.normalize("NFKC").toLowerCase();
  const index = items.map(item => {
    const row = item.closest(".manager-item");
    const details = row.querySelector(".manager-item-details").textContent;
    return { item, row, text: normalize([details, item.dataset.file, item.dataset.source].join(" ")) };
  });
  let visibleItems = items;

  function selectedItems() {
    return items.filter(item => item.checked);
  }

  function updateSelection() {
    if (!canDelete) return;
    const total = selectedItems().length;
    const shown = visibleItems.filter(item => item.checked).length;
    const hidden = total - shown;
    count.textContent = total + " selected" + (hidden ? " (" + hidden + " outside results)" : "");
    review.disabled = total === 0;
    all.disabled = visibleItems.length === 0;
    all.checked = shown > 0 && shown === visibleItems.length;
    all.indeterminate = shown > 0 && shown < visibleItems.length;
  }

  function filterItems() {
    const terms = normalize(filter.value).match(/\S+/g) || [];
    visibleItems = [];
    index.forEach(({ item, row, text }) => {
      row.hidden = !terms.every(term => text.includes(term));
      if (!row.hidden) visibleItems.push(item);
    });
    results.textContent = visibleItems.length
      ? visibleItems.length + " of " + items.length + " shown"
      : "No matching items.";
    updateSelection();
  }

  manager.querySelector("[data-filter-controls]").hidden = false;
  filter.addEventListener("input", filterItems);
  window.addEventListener("pageshow", filterItems);
  filterItems();
  toolbar.hidden = false;
  if (!canDelete) {
    all.disabled = true;
    count.textContent = "Refresh after the next site build to select files.";
    return;
  }
  items.forEach(item => { item.hidden = false; });

  manager.addEventListener("change", event => {
    if (event.target === all) {
      visibleItems.forEach(item => { item.checked = all.checked; });
    }
    updateSelection();
  });

  review.addEventListener("click", () => {
    const selected = selectedItems();
    if (!selected.length) return;
    const paths = new Set();
    const list = dialog.querySelector("[data-review-list]");
    list.replaceChildren();
    selected.forEach(item => {
      const row = document.createElement("li");
      const title = item.closest(".manager-item").querySelector(".manager-item-title");
      const name = document.createElement("strong");
      name.textContent = title.textContent;
      row.append(name);
      for (const path of new Set([item.dataset.file, item.dataset.source])) {
        paths.add(path);
        const file = document.createElement("code");
        file.textContent = path;
        row.append(file);
      }
      list.append(row);
    });
    dialog.querySelector("[data-review-count]").textContent =
      selected.length + (selected.length === 1 ? " item" : " items") + " · " +
      paths.size + (paths.size === 1 ? " source file" : " source files");
    field.value = JSON.stringify({ revision, paths: Array.from(paths) });
    if (new TextEncoder().encode(field.value).length > 65535) {
      count.textContent = "Selection exceeds GitHub’s size limit. Choose fewer items.";
      return;
    }
    manual.hidden = true;
    handoff.hidden = true;
    copy.hidden = false;
    status.textContent = "";
    dialog.showModal();
    dialog.querySelector("h2").focus();
  });

  dialog.querySelector("[data-cancel]").addEventListener("click", () => dialog.close());
  copy.addEventListener("click", async () => {
    copy.disabled = true;
    try {
      await navigator.clipboard.writeText(field.value);
      if (dialog.open) window.location.assign(handoff.href);
    } catch {
      manual.hidden = false;
      copy.hidden = true;
      handoff.hidden = false;
      field.focus();
      field.select();
      status.textContent = "Copy the selected text, then continue to GitHub.";
    } finally {
      copy.disabled = false;
    }
  });
})();
