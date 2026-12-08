(() => {
  "use strict";

  // Marked lexes all block definitions before inline text. Keep the same lexer
  // so links and equations inside footnotes share the document's definitions.
  function install(markdown) {
    let notes, order, prefix;
    const marker = /^\[\^(\w[\w-]*)\]/;
    const opening = /^ {0,3}\[\^(\w[\w-]*)\]:[ \t]*([^\n]*)(?:\n|$)/;
    const continuation = /^((?:[ \t]*\n)*)(?: {4}| {0,3}\t)([^\n]*)(?:\n|$)/;
    markdown.use({extensions: [{
      name: "footnoteDefinition", level: "block",
      start(source) {
        const match = /\n(?= {0,3}\[\^\w[\w-]*\]:)/.exec(source);
        return match ? match.index + 1 : undefined;
      },
      tokenizer(source) {
        const found = opening.exec(source);
        if (!found) return;
        let end = found[0].length, body = found[2];
        for (let match; (match = continuation.exec(source.slice(end)));) {
          body += "\n" + match[1] + match[2];
          end += match[0].length;
        }
        const tokens = this.lexer.blockTokens(body, []);
        notes.set(found[1], {name: found[1], tokens, count: 0});
        return {type: "footnoteDefinition", raw: source.slice(0, end), tokens};
      },
      renderer() { return ""; }
    }, {
      name: "footnoteReference", level: "inline",
      start(source) { return source.indexOf("[^"); },
      tokenizer(source) {
        if (this.lexer.state.inLink || this.lexer.state.inRawBlock) return;
        const found = marker.exec(source);
        if (found && notes.has(found[1])) return {type: "footnoteReference", raw: found[0], name: found[1]};
      },
      renderer(token) {
        const note = notes.get(token.name);
        if (!note.count) note.number = order.push(note);
        const suffix = note.count ? ":" + note.count : "";
        note.count++;
        return `<sup id="${prefix}fnref:${note.name}${suffix}" role="doc-noteref"><a href="#${prefix}fn:${note.name}" class="footnote" rel="footnote">${note.number}</a></sup>`;
      }
    }]});

    return (source, idPrefix = "") => {
      notes = new Map();
      order = [];
      prefix = idPrefix;
      try {
        const html = markdown.parse(source);
        if (!order.length) return html;
        // A nested reference can introduce another note or a backlink to an earlier note.
        for (const note of order) note.html = markdown.parser(note.tokens).trimEnd();
        const items = order.map(note => {
          const backlinks = Array.from({length: note.count}, (_, i) =>
            `<a href="#${prefix}fnref:${note.name}${i ? ":" + i : ""}" class="reversefootnote" role="doc-backlink">&#8617;${i ? "<sup>" + (i + 1) + "</sup>" : ""}</a>`).join("&nbsp;");
          const body = note.html.endsWith("</p>") ? note.html.slice(0, -4) + "&nbsp;" + backlinks + "</p>" : note.html + "<p>" + backlinks + "</p>";
          return `<li id="${prefix}fn:${note.name}" role="doc-endnote">${body}</li>`;
        });
        return html + '<div class="footnotes" role="doc-endnotes"><ol>' + items.join("\n") + "</ol></div>";
      } finally {
        notes = order = null;
      }
    };
  }

  window.MarkdownFootnotes = Object.freeze({install});
})();
