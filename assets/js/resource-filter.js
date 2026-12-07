(() => {
  const root = document.querySelector("[data-resource-filter-root]");
  if (!root) return;

  const cards = [...root.querySelectorAll("[data-resource-card]")];
  const typeButtons = [...root.querySelectorAll("[data-resource-filter-value]")];
  const tagButtons = [...root.querySelectorAll("[data-resource-tag-value]")];
  const empty = root.querySelector("[data-resource-filter-empty]");
  const count = root.querySelector("[data-resource-count]");
  const tagControl = root.querySelector("[data-resource-tag-control]");
  const tagSelect = root.querySelector("[data-resource-tag-filter]");
  const populatedTypes = new Set(cards.map((card) => card.dataset.resourceKind));

  const knownTypes = new Set(typeButtons.map((button) => button.dataset.resourceFilterValue));
  const knownTags = new Map(tagButtons.map((button) => [button.dataset.resourceTagValue, button.textContent.trim()]));
  if (tagSelect && knownTags.size) {
    for (const [value, label] of [...knownTags].sort((a, b) => a[1].localeCompare(b[1]))) {
      tagSelect.add(new Option(label, value));
    }
    tagControl.hidden = false;
  }

  const apply = (type, tag) => {
    let visible = 0;
    cards.forEach((card) => {
      const tags = card.dataset.resourceTags.trim().split(/\s+/).filter(Boolean);
      const matchesType = type === "all" || card.dataset.resourceKind === type;
      const matchesTag = !tag || tags.includes(tag);
      const matches = matchesType && matchesTag;
      card.hidden = !matches;
      if (matches) visible += 1;
    });
    typeButtons.forEach((button) => {
      const value = button.dataset.resourceFilterValue;
      const active = value === type;
      button.hidden = !active && value !== "all" && !populatedTypes.has(value);
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });
    tagButtons.forEach((button) => {
      const active = button.dataset.resourceTagValue === tag;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });
    if (tagSelect) tagSelect.value = tag;
    if (count) {
      const total = cards.length;
      const quantity = type === "all" && !tag ? total : `${visible} of ${total}`;
      count.textContent = `${quantity} ${total === 1 ? "item" : "items"}`;
    }
    if (empty) empty.hidden = visible !== 0;
  };

  const select = (requestedType, requestedTag, updateUrl) => {
    const type = knownTypes.has(requestedType) ? requestedType : "all";
    const tag = knownTags.has(requestedTag) ? requestedTag : "";
    apply(type, tag);
    if (updateUrl) {
      const url = new URL(window.location.href);
      if (type === "all") url.searchParams.delete("type");
      else url.searchParams.set("type", type);
      if (tag) url.searchParams.set("tag", tag);
      else url.searchParams.delete("tag");
      window.history.pushState({ type, tag }, "", url);
    }
  };

  const stateFromUrl = () => {
    const parameters = new URLSearchParams(window.location.search);
    return { type: parameters.get("type") || "all", tag: parameters.get("tag") || "" };
  };

  typeButtons.forEach((button) =>
    button.addEventListener("click", () => {
      const state = stateFromUrl();
      select(button.dataset.resourceFilterValue, state.tag, true);
    })
  );
  tagButtons.forEach((button) =>
    button.addEventListener("click", () => {
      const state = stateFromUrl();
      const tag = state.tag === button.dataset.resourceTagValue ? "" : button.dataset.resourceTagValue;
      select(state.type, tag, true);
    })
  );
  tagSelect?.addEventListener("change", () => select(stateFromUrl().type, tagSelect.value, true));
  window.addEventListener("popstate", () => {
    const state = stateFromUrl();
    select(state.type, state.tag, false);
  });
  const initial = stateFromUrl();
  select(initial.type, initial.tag, false);
})();
