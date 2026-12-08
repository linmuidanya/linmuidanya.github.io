(() => {
  "use strict";

  const markdown = new window.marked.Marked({ gfm: true });
  const mathStart = /\$|\\(?:\(|\[|begin\{|(?:eq)?ref\{)/;
  const environment = /^\\begin\{((?:align(?:at)?|equation|gather|multline|flalign)\*?|displaymath|math)\}/;
  const reference = /^\\(?:eq)?ref\{[^{}\n]+\}/;
  const escapeText = (value) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

  function escapedAt(source, at) {
    let start = at;
    while (start && source[start - 1] === "\\") start--;
    return (at - start) % 2 === 1;
  }

  function readMath(source, blockOnly) {
    const env = source.match(environment);
    let open, close, display = true;
    if (env) {
      open = env[0];
      close = "\\end{" + env[1] + "}";
    } else if (source.startsWith("$$")) {
      open = close = "$$";
    } else if (source.startsWith("\\[")) {
      open = "\\["; close = "\\]";
    } else if (!blockOnly && source.startsWith("\\(")) {
      open = "\\("; close = "\\)"; display = false;
    } else if (!blockOnly && /^\$(?![\s$])/.test(source)) {
      open = close = "$"; display = false;
    } else if (!blockOnly) {
      const match = source.match(reference);
      return match && { raw: match[0], tex: match[0], display: false };
    } else {
      return;
    }

    let end = source.indexOf(close, open.length);
    while (end >= 0) {
      if (!escapedAt(source, end)) {
        // An opening currency amount cannot consume the next opening dollar or cross paragraphs.
        if (open === "$" && (/\s/.test(source[end - 1]) || /[0-9]/.test(source.charAt(end + 1)))) return;
        const body = source.slice(open.length, end);
        if (!display && /\n\s*\n/.test(body)) return;
        const raw = source.slice(0, end + close.length);
        const tex = env ? raw : (display ? "\\[" + body + "\\]" : "\\(" + body + "\\)");
        return { raw, tex, display };
      }
      end = source.indexOf(close, end + close.length);
    }
  }

  // Marked handles code spans/fences before looking at their contents. These extensions
  // consume an entire formula as one token so emphasis, HTML and line breaks cannot alter TeX.
  function mathExtension(level) {
    return {
      name: "siteMath" + level,
      level,
      start(source) {
        if (level === "inline") return this.lexer.state.inRawBlock ? undefined : source.search(mathStart);
        const match = /\n(?=\$\$|\\\[|\\begin\{)/.exec(source);
        return match ? match.index + 1 : undefined;
      },
      tokenizer(source) {
        if (level === "inline" && this.lexer.state.inRawBlock) return;
        const math = readMath(source, level === "block");
        if (!math) return;
        if (level === "block" && !/^ *(?:\n|$)/.test(source.slice(math.raw.length))) return;
        return { type: "siteMath" + level, ...math };
      },
      renderer(token) {
        const tag = level === "block" ? "div" : "span";
        return "<" + tag + ' class="site-tex">' + escapeText(token.tex) + "</" + tag + ">";
      }
    };
  }
  // Marked splits table cells and pairs emphasis delimiters before it parses their
  // inline children. Protect just the characters those two operations look for.
  function maskMath(source, target, rules, mask) {
    const candidates = /`+|<|\]\(|\$|\\(?:\(|\[|begin\{)/g;
    let result = "", previous = 0;
    for (let match; (match = candidates.exec(source));) {
      const index = match.index;
      if (escapedAt(source, index)) continue;
      const rest = source.slice(index);
      if (rest.startsWith("](")) {
        // Only the link label is Markdown. Skip the destination and optional title.
        const link = rules.link.exec("[x" + rest);
        if (link) candidates.lastIndex = index + link[0].length - 2;
        continue;
      }
      if (rest[0] === "`" || rest[0] === "<") {
        const skip = (rest[0] === "`" ? rules.code : rules.tag).exec(rest);
        if (skip) {
          candidates.lastIndex = index + skip[0].length;
          const literal = /^<(code|kbd|pre|script)(?:\s|>)/i.exec(skip[0]);
          if (literal) {
            const close = new RegExp("</" + literal[1] + "\\s*>", "ig");
            close.lastIndex = candidates.lastIndex;
            candidates.lastIndex = close.exec(source) ? close.lastIndex : source.length;
          }
        }
        continue;
      }
      const math = readMath(rest, false);
      if (!math) continue;
      const end = index + math.raw.length;
      result += target.slice(previous, index) + mask(target.slice(index, end));
      previous = candidates.lastIndex = end;
    }
    return result + target.slice(previous);
  }

  const native = window.marked.Tokenizer.prototype;
  markdown.use({
    extensions: [mathExtension("block"), mathExtension("inline")],
    tokenizer: {
      emStrong(source, masked, previous) {
        if (!/^[*_]/.test(source) || !mathStart.test(source)) return false;
        const offset = masked.length - source.length;
        const tail = maskMath(source, masked.slice(offset), this.rules.inline, (s) => s.replace(/[*_]/g, "a"));
        return native.emStrong.call(this, source, masked.slice(0, offset) + tail, previous);
      },
      table(source) {
        if (!this.rules.other.tableHeader.test(source)) return false;
        const candidate = this.rules.block.table.exec(source)?.[0];
        if (!candidate || !mathStart.test(candidate)) return false;
        let pipe = "\uE000";
        while (candidate.includes(pipe)) pipe += "\uE001";
        // Mask row-by-row so an unfinished expression cannot swallow the next row.
        const masked = candidate.split("\n").map((line) =>
          maskMath(line, line, this.rules.inline, (s) => s.replaceAll("|", pipe))
        ).join("\n");
        if (masked === candidate) return false;
        const restore = (text) => text.replaceAll(pipe, "|");
        const context = Object.create(this);
        context.lexer = { inline: (text) => this.lexer.inline(restore(text)) };
        const token = native.table.call(context, masked);
        if (!token) return false;
        token.raw = restore(token.raw);
        for (const row of [token.header, ...token.rows]) {
          for (const cell of row) cell.text = restore(cell.text);
        }
        return token;
      }
    }
  });

  const renderMarkdown = window.MarkdownFootnotes.install(markdown);
  function parse(source, footnotePrefix) {
    return window.DOMPurify.sanitize(renderMarkdown(source, footnotePrefix), {
      RETURN_DOM_FRAGMENT: true,
      USE_PROFILES: { html: true },
      FORBID_TAGS: ["style", "form", "input", "button", "textarea", "select"],
      FORBID_ATTR: ["style"],
      ALLOW_DATA_ATTR: false
    });
  }

  function decodedSource(base64) {
    const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  }

  function preparePublished() {
    for (const element of document.querySelectorAll("[data-resource-markdown]")) {
      const fragment = parse(element.textContent);
      element.classList.add("math-markdown");
      element.replaceChildren(fragment);
    }
    for (const element of document.querySelectorAll("[data-page-markdown64], [data-math-source64]")) {
      const source = element.hasAttribute("data-page-markdown64") ? decodedSource(element.dataset.pageMarkdown64) :
        decodedSource(element.dataset.mathSource64).replace(/^---[ \t]*\r?\n(?:---[ \t]*(?:\r?\n|$)|[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$))/, "");
      if (!mathStart.test(source)) continue;
      const fragment = parse(source);
      element.classList.add("math-markdown");
      if (!fragment.querySelector(".site-tex")) continue;
      // The server-rendered heading IDs also serve external links and the table of contents.
      const headings = Array.from(element.querySelectorAll("h1, h2, h3, h4, h5, h6"))
        .filter(heading => !heading.closest("[data-page-widget]"));
      fragment.querySelectorAll("h1, h2, h3, h4, h5, h6").forEach((heading, i) => {
        if (headings[i]?.id && headings[i].tagName === heading.tagName) heading.id = headings[i].id;
      });
      if (element.dataset.pageSlotPrefix) {
        const widgets = new Map(Array.from(element.querySelectorAll("[data-page-widget][data-page-placeholder]"),
          node => [node.dataset.pagePlaceholder, node]));
        for (const marker of fragment.querySelectorAll("div[class]")) {
          if (!marker.className.startsWith(element.dataset.pageSlotPrefix)) continue;
          const widget = widgets.get(marker.className);
          if (widget) marker.replaceWith(widget);
          else marker.remove();
        }
      }
      element.replaceChildren(fragment);
    }
  }

  // Typeset the initial document as a unit so \ref also finds labels in other blocks.
  preparePublished();
  let nextPreview = 0;
  const previews = new WeakMap();
  let pending = Promise.resolve(window.MathJax?.startup?.promise)
    .then(() => window.MathJax?.typesetPromise?.())
    .catch((error) => console.warn("Math typesetting unavailable", error));

  function previewDocument(container) {
    if (previews.has(container)) return previews.get(container);
    const { startup, config } = window.MathJax;
    const prefix = "mjx-eqn:preview-" + (++nextPreview) + ":";
    const input = new startup.constructors.tex({
      ...config.tex,
      tagformat: { ...config.tex.tagformat, id: (label) => prefix + String(label).replace(/\s/g, "_") }
    });
    // Keep preview definitions, numbering and forward-reference reprocessing separate
    // from the published article that is visible on the same page.
    const doc = startup.mathjax.document(document, {
      ...config.options, InputJax: input, OutputJax: startup.output
    });
    doc.options.elements = [container];
    const preview = { doc, input };
    previews.set(container, preview);
    return preview;
  }

  const latest = new WeakMap();
  const previewFootnotes = new WeakMap();
  let nextFootnoteScope = 0;

  function render(container, rawMarkdown, layout) {
    const revision = {};
    latest.set(container, revision);
    const operation = pending.catch(() => {}).then(async () => {
      if (latest.get(container) !== revision) return;
      if (!previewFootnotes.has(container)) previewFootnotes.set(container, "preview-" + (++nextFootnoteScope) + "-");
      const fragment = parse(String(rawMarkdown ?? ""), previewFootnotes.get(container));
      previews.get(container)?.doc.clearMathItemsWithin([container]);
      container.classList.add("math-markdown");
      container.replaceChildren(layout ? layout(fragment) : fragment);
      if (!container.querySelector(".site-tex") || !window.MathJax?.typesetPromise) return;
      // Each preview starts a fresh set of definitions and equation numbers.
      const { doc, input } = previewDocument(container);
      input.reset();
      await doc.convertPromise("\\begingroupSandbox", { format: "TeX" });
      doc.reset();
      await doc.renderPromise();
    });
    pending = operation;
    return operation;
  }

  window.SiteMarkdown = { render };

  document.addEventListener("click", async (event) => {
    const button = event.target.closest?.("[data-copy-math-example]");
    if (!button) return;
    const example = button.closest(".math-examples");
    const code = example.querySelector("pre code");
    const status = example.querySelector("[data-example-status]");
    try {
      await navigator.clipboard.writeText(code.textContent);
      status.textContent = "Copied.";
    } catch {
      const selection = window.getSelection();
      selection.selectAllChildren(code);
      status.textContent = "Example selected. Use your browser’s Copy command.";
    }
  });
})();
