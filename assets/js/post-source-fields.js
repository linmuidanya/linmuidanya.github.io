(() => {
  "use strict";

  let schema;
  function parse(source, listener) {
    const yaml = window.jsyaml;
    if (!yaml) throw new Error("The YAML reader is unavailable. Reload the page to edit these fields.");
    if (!schema) {
      // Date objects lose the original offset, fractional precision and date-only spelling.
      const original = yaml.types.timestamp;
      const lexical = new yaml.Type(original.tag, {
        kind: "scalar",
        resolve: (s) => original.resolve(s) || /^\d{4}-\d\d?-\d\d?[ Tt].+\s[A-Za-z][\w+./-]*$/.test(s),
        construct: (s) => s
      });
      schema = yaml.DEFAULT_SCHEMA.extend({ implicit: [lexical] });
    }
    return yaml.load(source, { schema, listener });
  }

  function manual(reason) {
    throw new Error(reason + " Edit the YAML directly in Markdown.");
  }

  // js-yaml's listener reports offsets in the original string, including CRLFs.
  function documentMap(source) {
    const stack = [];
    let root;
    const data = parse(source, (event, state) => {
      if (event === "open") {
        const node = { start: state.position, children: [] };
        if (stack.length) stack[stack.length - 1].children.push(node);
        else root = node;
        stack.push(node);
      } else {
        const node = stack.pop();
        Object.assign(node, { end: Math.min(state.position, source.length), kind: state.kind, value: state.result });
      }
    });
    // A YAML end marker and any comments after it belong to the document, not its last field.
    const end = root && /^\.\.\.(?=\s|$)/.test(source.slice(root.end)) ? root.end : source.length;
    if (data === undefined || (root?.kind == null && data === null)) {
      return { data: {}, pairs: [], flow: false, end };
    }
    if (root?.kind !== "mapping") manual("The header must contain a mapping of named fields.");
    // A flow map at the root may have a redundant block-composition wrapper.
    while (root.children.length === 1 && root.children[0].kind === "mapping") root = root.children[0];
    const flow = source[root.start] === "{";
    const pairs = [];
    for (let i = 0; i < root.children.length; i += 2) {
      const key = root.children[i], value = root.children[i + 1];
      if (!value && key.kind == null && key.start === end && key.end === end) break;
      let colon = key.end;
      while (source[colon] === " " || source[colon] === "\t") colon++;
      if (!value || source[colon] !== ":") manual("This mapping uses an explicit or abbreviated key.");
      const line = source.lastIndexOf("\n", key.start - 1) + 1;
      if (!flow && !/^ *$/.test(source.slice(line, key.start))) manual("This mapping uses a complex key.");
      pairs.push({ key, value, colon, line });
    }
    return { data, pairs, flow, root, end };
  }

  function same(a, b, visited = new Map()) {
    if (Object.is(a, b)) return true;
    if (!a || !b || typeof a !== "object" || typeof b !== "object" ||
        Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)) return false;
    if (visited.get(a)?.has(b)) return true;
    if (!visited.has(a)) visited.set(a, new Set());
    visited.get(a).add(b);
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every(k =>
      Object.hasOwn(b, k) && same(a[k], b[k], visited));
  }

  function encoded(value) {
    if (Array.isArray(value) && value.every(s => typeof s === "string")) {
      return "[" + value.map(s => JSON.stringify(s)).join(", ") + "]";
    }
    if (typeof value === "string" || typeof value === "boolean" || Number.isFinite(value)) return JSON.stringify(value);
    manual("Use a string, list of strings, finite number or boolean for this field.");
  }

  // Ignore # inside quoted/plain scalar content and literal or folded block bodies.
  // A # after a block scalar's | or > header is a real comment and survives an edit.
  function scalarRanges(source, node, out = []) {
    if (node.children.length) {
      for (const child of node.children) scalarRanges(source, child, out);
    } else if (node.kind === "scalar") {
      const raw = source.slice(node.start, node.end);
      const trivia = /^(?:(?:\s+|#[^\r\n]*(?:\r?\n|$))|(?:!<[^>]+>|[!&][^\s,[\]{}]+)(?=\s))*/.exec(raw)[0];
      let start = node.start + trivia.length;
      if (/[|>]/.test(source.charAt(start))) {
        const newline = source.indexOf("\n", start);
        start = newline < 0 ? node.end : newline + 1;
      }
      if (start < node.end) out.push([start, node.end]);
    }
    return out;
  }

  function commentAt(line, offset, ranges) {
    for (const match of line.matchAll(/(^|[ \t])#/g)) {
      const i = match.index + match[1].length;
      if (!ranges.some(([a, b]) => a <= offset + i && offset + i < b)) return i;
    }
    return -1;
  }

  function fieldLines(source, pair, end, value) {
    const ranges = scalarRanges(source, pair.value);
    const segment = source.slice(pair.line, end);
    let output = "", offset = pair.line;
    for (const match of segment.matchAll(/([^\r\n]*)(\r?\n|$)/g)) {
      if (!match[0]) break;
      const [, line, eol] = match;
      const first = offset === pair.line;
      const from = first ? pair.colon + 1 - offset : 0;
      const text = line.slice(from);
      const hash = commentAt(text, offset + from, ranges);
      const content = hash < 0 ? text : text.slice(0, hash);
      const comment = hash < 0 ? "" : text.slice(hash);
      if (first && value !== null) {
        const leading = content.match(/^[ \t]*/)[0];
        const trailing = content.trim() ? content.match(/[ \t]*$/)[0] : "";
        output += line.slice(0, from) + (leading || " ") + encoded(value) +
          (comment ? trailing || " " : trailing) + comment + eol;
      } else if (!first && !content.trim()) {
        output += line + eol;
      } else if (comment) {
        output += line.match(/^[ \t]*/)[0] + comment + eol;
      }
      offset += match[0].length;
    }
    return output;
  }

  function patchFlow(source, map, index, key, value) {
    const { pairs, root } = map;
    if (index < 0) {
      const close = root.end - 1;
      if (source[close] !== "}") manual("Could not locate the end of the flow mapping.");
      const prefix = pairs.length && !/,\s*$/.test(source.slice(root.start, close)) ? ", " : "";
      return source.slice(0, close) + prefix + key + ": " + encoded(value) + source.slice(close);
    }
    const pair = pairs[index];
    const region = source.slice(pair.colon + 1, pair.value.end);
    const ranges = scalarRanges(source, pair.value);
    let pos = pair.colon + 1;
    for (const line of region.split("\n")) {
      if (commentAt(line, pos, ranges) >= 0) manual("This flow value contains a comment.");
      pos += line.length + 1;
    }
    const leading = region.match(/^\s*/)[0];
    const end = pair.colon + 1 + region.trimEnd().length;
    if (value !== null) {
      const start = Math.min(pair.colon + 1 + leading.length, end);
      return source.slice(0, start) + (start === pair.colon + 1 ? " " : "") + encoded(value) + source.slice(end);
    }
    let from = pair.key.start, to = Math.max(pair.colon + 1, end);
    const after = /^\s*,[ \t]*/.exec(source.slice(to, root.end));
    if (after) to += after[0].length;
    else if (index) {
      const before = /,\s*$/.exec(source.slice(root.start, from));
      if (!before) manual("A comment separates this flow key from its comma.");
      from = root.start + before.index;
    }
    return source.slice(0, from) + source.slice(to);
  }

  function update(source, key, value) {
    if (!/^[A-Za-z_][\w-]*$/.test(key) || key === "__proto__") manual("Unsupported field name.");
    const opening = /^\uFEFF?---[ \t]*(\r?\n)/.exec(source);
    if (!opening) manual("The post must start with a YAML header between lines of three dashes.");
    const rest = source.slice(opening[0].length);
    const closing = /^---[ \t]*(?:\r?\n|$)/m.exec(rest);
    if (!closing) manual("The YAML header is missing its closing line of three dashes.");
    const yaml = rest.slice(0, closing.index);
    const map = documentMap(yaml);
    const { pairs, data } = map;
    const exists = Object.hasOwn(data, key);
    if (value === null ? !exists : exists && same(data[key], value)) return source;
    const index = pairs.findIndex(pair => pair.key.value === key);
    if (index < 0 && value === null) manual("A YAML merge supplies this field.");
    let changed;
    if (map.flow) {
      changed = patchFlow(yaml, map, index, key, value);
    } else if (index < 0) {
      const indent = pairs.length ? yaml.slice(pairs[0].line, pairs[0].key.start) : "";
      changed = yaml.slice(0, map.end) + indent + key + ": " + encoded(value) + opening[1] + yaml.slice(map.end);
    } else {
      const pair = pairs[index], end = pairs[index + 1]?.line ?? map.end;
      changed = yaml.slice(0, pair.line) + fieldLines(yaml, pair, end, value) + yaml.slice(end);
    }

    let checked;
    try { checked = parse(changed) ?? {}; }
    catch { manual("This edit would break the YAML structure or an alias."); }
    // Anchors and merges can affect a second field even when the edited text is valid.
    const expected = { ...data };
    if (value === null) delete expected[key];
    else expected[key] = value;
    if (!same(checked, expected)) manual("This edit would also change another field or an alias.");
    return opening[0] + changed + rest.slice(closing.index);
  }

  window.PostSourceFields = { load: (yaml) => parse(yaml), update };
})();
