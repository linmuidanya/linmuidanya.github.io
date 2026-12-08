(() => {
  "use strict";

  const paths = new Set(["_data/blog.yml", "_data/navigation.yml"]);

  function lines(text) {
    if (typeof text !== "string" || text.includes("\0") || /[\uD800-\uDFFF]/u.test(text)) {
      throw new Error("Settings must contain valid UTF-8 text.");
    }
    return text.match(/[^\n]*\n|[^\n]+$/g) || [];
  }

  function line(prefix, text) {
    return prefix + text + (text.endsWith("\n") ? "" : "\n\\ No newline at end of file\n");
  }

  function range(length) {
    return length === 0 ? "0,0" : "1," + length;
  }

  function generate(files) {
    if (!Array.isArray(files)) throw new Error("Select site settings to export.");
    const seen = new Set();
    const chunks = [];
    for (const {path, before, after} of files) {
      if (!paths.has(path) || seen.has(path)) throw new Error("Each settings file can appear only once in the patch.");
      seen.add(path);
      const from = lines(before), to = lines(after);
      if (before === after) continue;

      // Both settings files are short. Keep a single hunk covering the whole
      // original so Git also checks unchanged neighboring settings.
      let start = 0, suffix = 0;
      const shorter = Math.min(from.length, to.length);
      while (start < shorter && from[start] === to[start]) start++;
      while (suffix < shorter - start && from[from.length - 1 - suffix] === to[to.length - 1 - suffix]) suffix++;
      chunks.push(`diff --git a/${path} b/${path}\n--- a/${path}\n+++ b/${path}\n@@ -${range(from.length)} +${range(to.length)} @@\n`);
      for (let i = 0; i < start; i++) chunks.push(line(" ", from[i]));
      for (let i = start; i < from.length - suffix; i++) chunks.push(line("-", from[i]));
      for (let i = start; i < to.length - suffix; i++) chunks.push(line("+", to[i]));
      for (let i = to.length - suffix; i < to.length; i++) chunks.push(line(" ", to[i]));
    }
    return chunks.join("");
  }

  function download(files) {
    const patch = generate(files);
    if (!patch) throw new Error("Change a setting before downloading a patch.");
    const url = URL.createObjectURL(new Blob([patch], {type: "text/x-patch;charset=utf-8"}));
    const link = document.createElement("a");
    link.href = url;
    link.download = "site-settings.patch";
    document.body.append(link);
    try { link.click(); }
    finally {
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  }

  window.SiteSettingsPatch = Object.freeze({generate, download});
})();
