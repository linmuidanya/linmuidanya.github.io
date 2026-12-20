(() => {
  "use strict";
  function parse(source) {
    const opening = /^\uFEFF?---[ \t]*(?:\r?\n|$)/.exec(source);
    if (!opening) return {body: source, hasHeader: false, error: ""};
    const rest = source.slice(opening[0].length);
    const closing = /^---[ \t]*(?:\r?\n|$)/m.exec(rest);
    if (!closing) return {body: "", hasHeader: true, error: "Finish the YAML header with a line containing three dashes (---)."};
    const body = rest.slice(closing.index + closing[0].length);
    try {
      if (!window.PostSourceFields) throw new Error("The YAML reader could not load. Reload this page to check the header.");
      const metadata = window.PostSourceFields.load(rest.slice(0, closing.index)) ?? {};
      if (Object.prototype.toString.call(metadata) !== "[object Object]") throw new Error("Write the YAML header as named fields, such as title: My note.");
      return {body, metadata, hasHeader: true, error: ""};
    } catch (error) {
      const problem = error.mark ? "YAML error on line " + (error.mark.line + 2) + ", column " + (error.mark.column + 1) + ": " + error.reason : error.message;
      return {body, hasHeader: true, error: problem};
    }
  }

  function titleProblem(metadata) {
    return typeof metadata?.title === "string" && metadata.title.trim() ? "" : "Enter the title in the YAML header.";
  }

  function postAddressProblem(metadata, original) {
    for (const field of ["permalink", "slug", "created_at"]) {
      if ((metadata[field] ?? null) !== (original[field] ?? null)) {
        return "Keep " + field + " unchanged to preserve this post’s published address.";
      }
    }
    return "";
  }

  function metadataProblem(metadata) {
    const time = window.PostTimes.metadataTime(metadata);
    if (time != null && (typeof time !== "string" ||
        (time.trim() && !window.PostTimes.parse(time)))) {
      return "Use an ISO date, a timestamp, or a date range such as 2026-07-19/2026-07-20 for time.";
    }
    if (metadata.source_url && !window.PostFields.safeLink(metadata.source_url)) return "Use a full HTTP or HTTPS source URL.";
    if (metadata.series_order != null && (typeof metadata.series_order === "object" || !/^[1-9]\d*$/.test(metadata.series_order))) {
      return "Use a positive whole number for the series part.";
    }
    for (const field of ["authors", "tags"]) {
      const value = metadata[field];
      if (value != null && typeof value !== "string" && !(Array.isArray(value) && value.every(item => typeof item === "string"))) {
        return "Write " + field + " as text or a list of names.";
      }
    }
    return "";
  }

  function header(metadata = {}, history = {}, {titleFallback = "", post = false, className = "editor-preview-meta", heading = "h1"} = {}) {
    const root = document.createElement("header");
    root.className = className;
    const add = (tag, value, style = "", parent = root) => {
      if (typeof value !== "string" || !value.trim()) return;
      const element = document.createElement(tag);
      element.className = style;
      element.textContent = value;
      parent.append(element);
    };
    add("p", metadata.type, "eyebrow");
    add(heading, metadata.title || titleFallback);
    const names = Array.isArray(metadata.authors) ? metadata.authors.filter(name => typeof name === "string").join(", ") : metadata.authors;
    add("p", names, "math-blog-meta");
    add("p", Object.hasOwn(metadata, "place") ? metadata.place : metadata.venue, "math-blog-meta");
    const event = window.PostTimes.eventLabel(metadata, history.createdDay);
    if (metadata.term !== event) add("p", metadata.term, "math-blog-meta");
    if (event) add("p", "Event time " + event, "math-blog-meta");
    if (post) {
      if (history.created) add("p", "Created time " + history.created, "math-blog-meta");
      if (history.modified) add("p", "Modified time " + history.modified, "math-blog-meta");
      add("p", metadata.reading_time, "math-blog-meta");
      if (typeof metadata.series === "string" && metadata.series) {
        add("p", metadata.series + (metadata.series_order ? " · Part " + metadata.series_order : ""), "math-blog-meta");
      }
    }
    const url = window.PostFields.safeLink(metadata.source_url);
    if (url) {
      const link = document.createElement("a");
      link.textContent = "Source";
      link.href = url;
      root.append(link);
    }
    add("p", metadata.description);
    const tags = document.createElement("div");
    tags.className = "tag-list";
    tags.setAttribute("aria-label", "Tags");
    for (const tag of Array.isArray(metadata.tags) ? metadata.tags : [metadata.tags]) add("span", tag, "tag", tags);
    if (tags.childElementCount) root.append(tags);
    root.hidden = !root.childElementCount;
    root.classList.toggle("site-tex", /[$\\]/.test(root.textContent));
    return root;
  }
  function editedSource(previous, input) {
    // Textareas expose LF even when Git stores CRLF. Preserve the original bytes
    // outside the changed text, including a mixture of line endings.
    if (!previous.includes("\r")) return input;
    const normalized = previous.replace(/\r\n?/g, "\n");
    if (normalized === input) return previous;
    let start = 0;
    const limit = Math.min(normalized.length, input.length);
    while (start < limit && normalized[start] === input[start]) start++;
    let tail = 0;
    while (tail < limit - start && normalized[normalized.length - tail - 1] === input[input.length - tail - 1]) tail++;
    function originalOffset(offset) {
      let i = 0;
      for (let n = 0; n < offset; n++, i++) if (previous.startsWith("\r\n", i)) i++;
      return i;
    }
    const ending = previous.match(/\r\n|\r|\n/)[0];
    const newText = input.slice(start, input.length - tail).replace(/\n/g, ending);
    return previous.slice(0, originalOffset(start)) + newText + previous.slice(originalOffset(normalized.length - tail));
  }

  window.MarkdownDocument = Object.freeze({parse, header, titleProblem, postAddressProblem, metadataProblem, editedSource});
})();
