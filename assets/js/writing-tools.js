(() => {
  let catalogue;
  function catalogueFor(url) {
    if (!catalogue) {
      catalogue = fetch(url).then(response => {
        if (!response.ok) throw new Error("Library index unavailable.");
        return response.json();
      }).catch(error => {
        catalogue = null;
        throw error;
      });
    }
    return catalogue;
  }

  for (const surface of document.querySelectorAll("[data-writing-surface]")) {
    const tools = surface.querySelector("[data-writing-tools]");
    const text = surface.querySelector("[data-edit-text], [data-editor-input]");
    if (!tools || !text) continue;
    const status = tools.querySelector("[data-format-status]");
    const dialog = tools.querySelector("dialog");
    const field = name => dialog.querySelector(`[data-insert-${name}]`);
    const picker = field("picker");
    const address = field("url");
    const label = field("text");
    let pendingInsert;

    function view(mode) {
      surface.dataset.writeView = mode;
      for (const button of tools.querySelectorAll("[data-view]")) {
        button.setAttribute("aria-pressed", String(button.dataset.view === mode));
      }
    }
    tools.hidden = false;
    view("split");
    for (const button of tools.querySelectorAll("[data-view]")) {
      button.addEventListener("click", () => view(button.dataset.view));
    }
    text.addEventListener("site-editor-write", () => {
      if (surface.dataset.writeView === "preview") view("write");
    });

    function bodyStart() {
      if (!text.hasAttribute("data-edit-text") || surface.querySelector("[data-metadata-help]")?.hidden) return 0;
      const header = /^\uFEFF?---[ \t]*\n[\s\S]*?\n(?:---|\.\.\.)[ \t]*(?:\n|$)/.exec(text.value);
      if (header) return header[0].length;
      return /^\uFEFF?---[ \t]*(?:\n|$)/.test(text.value) ? null : 0;
    }

    function replace(start, end, value, selectStart, selectEnd) {
      if (start === text.value.length && start > 0 && bodyStart() === start && !text.value.endsWith("\n")) {
        value = "\n\n" + value;
        selectStart += 2;
        selectEnd += 2;
      }
      text.focus({preventScroll: true});
      text.setSelectionRange(start, end);
      // Native text insertion joins the textarea's undo history where supported.
      if (!document.execCommand?.("insertText", false, value)) {
        text.setRangeText(value, start, end, "end");
        text.dispatchEvent(new Event("input", {bubbles: true}));
      }
      text.setSelectionRange(start + selectStart, start + selectEnd);
    }

    function filterOptions(image) {
      for (const group of picker.querySelectorAll("optgroup")) {
        for (const opt of group.children) opt.disabled = image && !opt.hasAttribute("data-image");
        group.hidden = !Array.from(group.children).some(opt => !opt.disabled);
      }
    }
    async function showCatalog() {
      if (picker.dataset.ready) return;
      try {
        const data = await catalogueFor(picker.dataset.catalog);
        if (picker.dataset.ready) return;
        for (const [label, entries] of Object.entries(data)) {
          if (!entries.length) continue;
          const group = document.createElement("optgroup");
          group.label = label;
          for (const item of entries) {
            const option = new Option(item.title, item.url);
            if (item.kind === "image") option.setAttribute("data-image", "");
            group.append(option);
          }
          picker.append(group);
        }
        picker.dataset.ready = "true";
        filterOptions(pendingInsert.image);
      } catch {
        status.textContent = "The Library list could not load. You can still enter a file address.";
      }
    }

    function format(command) {
      let start = text.selectionStart;
      let end = text.selectionEnd;
      const body = bodyStart();
      status.textContent = "";
      if (body === null) {
        status.textContent = "Close the metadata with a line containing --- before formatting the article.";
        return;
      }
      if (start < body) {
        if (start !== end) {
          status.textContent = "Select text below the metadata to apply formatting.";
          return;
        }
        start = end = body;
      }
      const selection = text.value.slice(start, end);
      if (command === "link" || command === "image") {
        const image = command === "image";
        pendingInsert = {start, end, image, suggestedLabel: ""};
        field("title").textContent = image ? "Insert image" : "Insert link";
        field("label").textContent = image ? "Image description" : "Link text";
        label.value = selection;
        address.value = "";
        address.setCustomValidity("");
        address.placeholder = image ? "/resources/images/figure.png" : "/cv/";
        picker.value = "";
        filterOptions(image);
        showCatalog();
        dialog.showModal();
        (image && !picker.querySelector("[data-image]") ? label : picker).focus();
        return;
      }
      if (command === "heading" || command === "list") {
        start = Math.max(body, text.value.slice(0, start).lastIndexOf("\n") + 1);
        const last = Math.max(start, end - 1);
        const newline = text.value.indexOf("\n", last);
        end = newline === -1 ? text.value.length : newline;
        const lines = text.value.slice(start, end).split("\n");
        const prefix = command === "list" ? "- " : "## ";
        const pattern = command === "list" ? /^[-*+] / : /^#{1,6} /;
        const remove = lines.every(line => line.startsWith(prefix));
        const result = lines.map(line => (remove ? "" : prefix) + line.replace(pattern, "")).join("\n");
        replace(start, end, result, result.length, result.length);
        return;
      }
      const [mark, placeholder] = {bold: ["**", "bold text"], italic: ["*", "italic text"], math: ["$", "x^2"]}[command];
      const left = text.value.slice(body, start);
      const right = text.value.slice(end);
      const stars = Math.min(left.match(/\*+$/)?.[0].length || 0, right.match(/^\*+/)?.[0].length || 0);
      const wrapped = command === "bold" ? stars >= 2 : command === "italic" ? stars % 2 === 1 :
        left.endsWith("$") && !left.endsWith("$$") && right.startsWith("$") && !right.startsWith("$$");
      if (wrapped && selection) {
        replace(start - mark.length, end + mark.length, selection, 0, selection.length);
        return;
      }
      const content = selection || placeholder;
      replace(start, end, mark + content + mark, mark.length, mark.length + content.length);
    }

    for (const button of tools.querySelectorAll("[data-format]")) {
      button.addEventListener("click", () => format(button.dataset.format));
    }
    text.addEventListener("keydown", event => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey || event.isComposing) return;
      const command = {b: "bold", i: "italic", k: "link"}[event.key.toLowerCase()];
      if (command) {
        event.preventDefault();
        format(command);
      }
    });
    picker.addEventListener("change", () => {
      address.value = picker.value;
      address.setCustomValidity("");
      if (picker.value && (!label.value || label.value === pendingInsert.suggestedLabel)) {
        label.value = picker.selectedOptions[0].text;
        pendingInsert.suggestedLabel = label.value;
      }
    });
    field("cancel").addEventListener("click", () => dialog.close());
    dialog.addEventListener("close", () => { if (pendingInsert) text.focus({preventScroll: true}); });
    address.addEventListener("input", () => address.setCustomValidity(""));
    function insertLink() {
      const target = address.value.trim();
      const valid = pendingInsert.image ? /^(https?:\/\/|\/(?!\/))/i : /^(https?:\/\/|mailto:|\/(?!\/)|#)/i;
      address.setCustomValidity(target && valid.test(target) && !/[<>\\\u0000-\u001f]/.test(target)
        ? "" : "Use a site path beginning with / or a full web address.");
      if (!address.reportValidity()) return;
      const {start, end, image} = pendingInsert;
      const caption = (label.value.trim() || (image ? "" : target)).replace(/[\\\[\]]/g, "\\$&").replace(/\s*\n\s*/g, " ");
      const url = target.replace(/ /g, "%20").replace(/\(/g, "%28").replace(/\)/g, "%29");
      const value = (image ? "!" : "") + "[" + caption + "](" + url + ")";
      dialog.close();
      replace(start, end, value, value.length, value.length);
    }
    field("confirm").addEventListener("click", insertLink);
    dialog.addEventListener("keydown", event => {
      if (event.key === "Enter" && event.target.tagName === "INPUT" && !event.isComposing) {
        event.preventDefault();
        insertLink();
      }
    });
  }
})();
