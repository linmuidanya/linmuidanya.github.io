(() => {
  "use strict";
  const blogPath = "_data/blog.yml";
  const menuPath = "_data/navigation.yml";
  const keys = ["title", "description", "homepage", "manage_label", "github_label", "hide_menu_label", "show_menu_label"];
  const map = value => value !== null && typeof value === "object" && !Array.isArray(value);

  function requireValue(condition, reason) {
    if (!condition) throw new Error(reason);
  }
  function supported(condition) {
    requireValue(condition, "This YAML uses a structure the settings form cannot edit safely. Edit this file in your checkout.");
  }
  function same(a, b, seen = new Map()) {
    if (a === b) return true;
    if (!a || !b || typeof a !== "object" || typeof b !== "object" || Array.isArray(a) !== Array.isArray(b)) return false;
    if (seen.get(a)?.has(b)) return true;
    if (!seen.has(a)) seen.set(a, new Set());
    seen.get(a).add(b);
    return Object.keys(a).length === Object.keys(b).length &&
      Object.keys(a).every(key => Object.hasOwn(b, key) && same(a[key], b[key], seen));
  }
  function document(source) {
    const stack = [];
    let root;
    const data = window.jsyaml.load(source, {schema: window.jsyaml.JSON_SCHEMA, listener(event, state) {
      if (event === "open") {
        const node = {start: state.position, children: []};
        if (stack.length) stack[stack.length - 1].children.push(node);
        else root = node;
        stack.push(node);
      } else {
        Object.assign(stack.pop(), {end: Math.min(source.length, state.position), kind: state.kind, value: state.result});
      }
    }});
    // js-yaml represents a root flow collection with a second composition node.
    while (root?.children.length === 1 && root.kind === root.children[0].kind && root.start === root.children[0].start) {
      root = root.children[0];
    }
    return {root, data};
  }
  function replace(source, edits) {
    for (const {start, end, text} of edits.sort((a, b) => b.start - a.start)) {
      source = source.slice(0, start) + text + source.slice(end);
    }
    return source;
  }

  // Change scalar tokens in place. All other YAML (including inline comments)
  // stays byte-for-byte intact; unfamiliar anchor/alias/block syntax fails closed.
  function changeMap(source, node, changes, eol) {
    if (!Object.keys(changes).length) return [];
    supported(node?.kind === "mapping");
    while (node.children.length === 1 && node.children[0].kind === "mapping") node = node.children[0];
    const flow = source[node.start] === "{";
    const edits = [], additions = [];
    for (const [key, value] of Object.entries(changes)) {
      const index = node.children.findIndex((n, i) => i % 2 === 0 && n.kind === "scalar" && n.value === key);
      const encoded = JSON.stringify(value);
      if (index < 0) {
        supported(!Object.hasOwn(node.value, key));
        additions.push(key + ": " + encoded);
        continue;
      }
      const part = node.children[index + 1];
      supported(part?.kind === "scalar" && !part.children.length);
      const raw = source.slice(part.start, part.end);
      const leading = raw.match(/^[ \t]*/)[0].length;
      const token = raw.trim();
      supported(token.length && !/[\r\n]/.test(raw) && !/^[&*!|>]/.test(token));
      edits.push({start: part.start + leading, end: part.start + raw.trimEnd().length, text: encoded});
    }
    if (additions.length) {
      if (flow) {
        edits.push({start: node.start + 1, end: node.start + 1, text: additions.join(", ") + (Object.keys(node.value).length ? ", " : "")});
      } else {
        const offset = node.start - source.lastIndexOf("\n", node.start - 1) - 1;
        const indent = " ".repeat(offset);
        edits.push({start: node.start, end: node.start, text: additions.join(eol + indent) + eol + indent});
      }
    }
    return edits;
  }
  const ending = text => text.match(/\r?\n/)?.[0] || "\n";
  function caption(row, labels) {
    return (typeof row.label === "string" && row.label.trim()) ? row.label : labels[row.label_key];
  }
  function newRow(row, indent, eol) {
    return indent + "- label: " + JSON.stringify(row.label) + eol + indent + "  url: " + JSON.stringify(row.url) + eol;
  }
  function simpleUrl(value) {
    if (typeof value !== "string" || /[\s\\\p{Cc}\p{Bidi_Control}]/u.test(value)) return false;
    if (/^\/(?!\/)/.test(value)) return true;
    const authority = /^https:\/\/([^/?#]+)/i.exec(value)?.[1];
    if (!authority || authority.includes("@")) return false;
    try { const url = new URL(value); return !!url.hostname && !url.username && !url.password; }
    catch { return false; }
  }

  function writeMenu(source, doc, proposed, labels) {
    const {root, data} = doc, eol = ending(source);
    supported(root?.kind === "sequence");
    // Empty [] can be expanded; other flow sequences stay available via YAML.
    if (!data.length) {
      supported(source.slice(root.start, root.end) === "[]" && (!root.start || source[root.start - 1] === "\n"));
      const suffix = source.slice(root.end);
      supported(!suffix || /^\r?\n/.test(suffix));
      return source.slice(0, root.start) + proposed.map(row => newRow(row, "", eol)).join("").slice(0, -eol.length) + suffix;
    }
    supported(root.children.length === data.length && source[root.start] === "-");
    const starts = root.children.map(node => {
      const start = source.lastIndexOf("\n", node.start - 1) + 1;
      supported(/^ *- +$/.test(source.slice(start, node.start)));
      return start;
    });
    const indent = source.slice(starts[0], root.start);
    let prefix = "";
    const rows = root.children.map((node, i) => {
      const start = starts[i], end = starts[i + 1] ?? root.end;
      const text = source.slice(start, end);
      // Carry column-zero comments before a row with that row. Indented comments
      // can belong to nested YAML and remain attached to their original block.
      const tail = /(?:^|\n)((?:(?:#[^\r\n]*(?:\r?\n|$))|(?:[ \t]*\r?\n))*)$/.exec(text)?.[1] || "";
      const row = {node, start, text: text.slice(0, text.length - tail.length), prefix};
      prefix = tail;
      return row;
    });
    const suffix = prefix + source.slice(root.end);
    const rendered = proposed.map(row => {
      if (row.origin === null) return newRow(row, indent, eol);
      const entry = rows[row.origin], original = data[row.origin], changes = {};
      if (row.label !== caption(original, labels)) changes.label = row.label;
      if (row.url !== original.url) changes.url = row.url;
      const edits = changeMap(source, entry.node, changes, eol).map(edit =>
        ({...edit, start: edit.start - entry.start, end: edit.end - entry.start}));
      supported(edits.every(edit => edit.start >= 0 && edit.end <= entry.text.length));
      return entry.prefix + replace(entry.text, edits);
    });
    if (!rendered.length) rendered.push(indent + "[]" + eol);
    let result = source.slice(0, starts[0]);
    for (const row of rendered) result += row.endsWith("\n") ? row : row + eol;
    result += suffix;
    if (!source.endsWith("\n")) result = result.replace(/\r?\n$/, "");
    return result;
  }

  function changes(base, fields, menu) {
    requireValue(window.jsyaml && map(base?.blog) && Array.isArray(base.navigation) && map(base.labels) && map(fields) && Array.isArray(menu), "Reload the settings and try again.");
    const updates = {}, files = [], origins = new Set();
    for (const key of keys) {
      const original = key === "homepage" ? base.blog.homepage ?? "about" : base.blog[key];
      const value = key === "homepage" && !Object.hasOwn(fields, key) ? original : fields[key];
      requireValue(typeof value === "string" && typeof original === "string", "A settings field is missing.");
      if (key === "homepage") requireValue(["about", "cv"].includes(value), "Choose About or Curriculum vitae as the homepage.");
      if (value !== original) updates[key] = value;
    }
    requireValue(Object.keys(fields).every(key => keys.includes(key)), "The settings form contains an unknown field.");
    const planned = menu.map(row => {
      requireValue(map(row) && typeof row.label === "string" && row.label.trim() && simpleUrl(row.url), "Enter a label and valid destination for each menu link.");
      const id = row.origin;
      if (id === null) return {label: row.label, url: row.url};
      requireValue(Number.isInteger(id) && id >= 0 && id < base.navigation.length && !origins.has(id), "Reload the menu and select each original item once.");
      origins.add(id);
      const old = base.navigation[id];
      requireValue(map(old), "The original menu item is invalid.");
      const result = {...old};
      if (row.label !== caption(old, base.labels)) result.label = row.label;
      if (row.url !== old.url) result.url = row.url;
      return result;
    });
    function write(path, build) {
      const before = base.sources?.[path]?.text;
      requireValue(typeof before === "string", "The original settings source is unavailable.");
      const bom = before.startsWith("\uFEFF") ? "\uFEFF" : "";
      const source = before.slice(bom.length);
      const {after, expected} = build(source, document(source));
      supported(same(document(after).data, expected));
      if (before !== bom + after) files.push({path, before, after: bom + after});
    }
    if (Object.keys(updates).length) {
      write(blogPath, (source, doc) => {
        supported(map(doc.data));
        for (const key of keys) if (Object.hasOwn(doc.data, key)) supported(doc.data[key] === base.blog[key]);
        return {after: replace(source, changeMap(source, doc.root, updates, ending(source))), expected: {...doc.data, ...updates}};
      });
    }
    if (!same(planned, base.navigation)) write(menuPath, (source, doc) => {
      supported(same(doc.data, base.navigation));
      return {after: writeMenu(source, doc, menu, base.labels), expected: planned};
    });
    return files;
  }

  window.SiteSettingsYaml = Object.freeze({changes});
})();
