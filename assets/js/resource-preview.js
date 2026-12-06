(() => {
  document.querySelectorAll("[data-editor-content]").forEach((link) => {
    link.addEventListener("click", () => {
      try {
        const path = new URL(link.href).searchParams.get("path");
        localStorage.setItem(`site-editor-import:${path}`, link.dataset.editorContent);
      } catch (_) {
        // The GitHub link in the footer remains available when local storage is blocked.
      }
    });
  });

  const preview = document.querySelector("[data-source-preview]");
  if (!preview) return;

  fetch(preview.dataset.src)
    .then((response) => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.text();
    })
    .then((source) => {
      preview.textContent = source;
    })
    .catch(() => {
      preview.textContent = "The source preview could not be loaded. Open the original file instead.";
    });
})();
