(() => {
  "use strict";

  // The form writer stored individual control values and YAML lines, never a complete source file.
  const keys = ["title", "description", "type", "tags", "authors", "place", "reading_time", "source_url",
    "permalink", "category", "term", "series", "series_order", "comments", "time"];
  const retired = ["event_date", "date_label", "modified_time", "created_time"];
  const aliases = {time: "event_time", place: "venue"};
  const known = new Set([...keys, ...retired, ...Object.values(aliases)]);
  const keyLine = /^(["']?)([a-zA-Z_][\w-]*)\1[ \t]*:[ \t]*(.*)$/;
  const header = /^\uFEFF?---[ \t]*\r?\n([\s\S]*?)^---[ \t]*(?:\r?\n|$)(?:[ \t]*\r?\n)*/m;
  const normalized = text => text.replace(/\r\n/g, "\n");

  function groupLines(lines) {
    const fields = new Map(), extra = [];
    let group = extra;
    for (const line of lines) {
      if (typeof line !== "string") throw new Error("The old draft contains an unreadable YAML line.");
      const key = keyLine.exec(line)?.[2];
      if (key && known.has(key)) {
        group = [];
        fields.set(key, group);
      } else if (key || (/^\S/.test(line) && !/^(?:-|#)(?:\s|$)/.test(line))) {
        group = extra;
      }
      group.push(line);
    }
    return {fields, extra};
  }

  function unquote(text) {
    const s = text.trim();
    if (s.startsWith('"') && s.endsWith('"')) {
      try { return JSON.parse(s); } catch { return s.slice(1, -1); }
    }
    return s.startsWith("'") && s.endsWith("'") ? s.slice(1, -1).replace(/''/g, "'") : s;
  }

  function controlText(key, lines, parsed) {
    const value = parsed?.[key];
    if (key === "tags" && Array.isArray(value)) return window.PostFields.displayTags(value.map(String));
    if (key === "authors" && Array.isArray(value)) return value.filter(s => typeof s === "string")
      .map(s => s.replace(/\s*\n\s*/g, " ").trim()).join("; ");
    if (value === null) return "";
    if (value !== undefined && typeof value !== "object" && key !== "tags") return String(value).replace(/\s*\n\s*/g, " ").trim();
    const raw = unquote(keyLine.exec(lines[0])?.[3] || "");
    if (key !== "tags") return raw;
    const block = lines.slice(1).map(line => /^\s*-\s+(.+)/.exec(line)?.[1]).filter(Boolean);
    return window.PostFields.displayTags(block.length ? block.map(unquote) : window.PostFields.splitTags(raw.replace(/^\[|\]$/g, "")));
  }

  function readYaml(text) {
    try { return window.PostSourceFields.load(text); }
    catch { return null; } // Unchanged raw fields in an unfinished document are still recoverable.
  }

  function fieldValue(key, input) {
    const text = input.trim();
    if (key === "tags") return window.PostFields.tagValues(input);
    if (!text) return null;
    if (key === "authors") return text.split(";").map(s => s.trim()).filter(Boolean);
    if (key === "comments") return text === "true";
    if (key === "series_order") return Number(text);
    return text;
  }

  function originalEdit(draft, path, folder, original) {
    const part = header.exec(original);
    const head = part?.index === 0 ? part : null;
    const yaml = head?.[1] || "";
    const lines = groupLines(normalized(yaml).replace(/\n$/, "").split("\n")).fields;
    const data = readYaml(yaml);
    const eol = original.includes("\r\n") ? "\r\n" : "\n";
    const fallback = {title: path.split("/").pop().replace(/\.md$/i, ""), type: folder === "resources/posts" ? "Note" : "Markdown"};
    let result = original;
    for (const key of keys) {
      const alias = aliases[key];
      const input = draft[key] ?? (alias ? draft[alias] : undefined);
      if (key === "permalink" || typeof input !== "string") continue;
      const priorKey = lines.has(key) || !alias ? key : alias;
      const prior = lines.get(priorKey);
      const baseline = prior ? controlText(priorKey, prior, data) : fallback[key] || "";
      if (input === baseline) continue;
      const saved = draft.sourceFields?.[key] ?? draft.sourceFields?.[priorKey];
      if (prior && saved?.value === input && Array.isArray(saved.lines) && saved.lines.join("\n") === prior.join("\n")) continue;
      if (result === original && !head) result = "---" + eol + "---" + eol + eol + result;
      const value = fieldValue(key, input);
      // Keep existing aliases readable, but make the canonical field override
      // them even when the pending edit explicitly clears a value.
      result = window.PostSourceFields.update(result, key, value === null && alias && lines.has(alias) ? "" : value);
    }
    const oldBody = normalized(original.slice(head?.[0].length || 0));
    if (typeof draft.body === "string" && normalized(draft.body) !== oldBody) {
      const current = header.exec(result);
      const prefix = current?.index === 0 ? current[0] : "";
      result = prefix + (prefix && !prefix.endsWith("\n") ? eol : "") + normalized(draft.body).replace(/\n/g, eol);
    }
    return result;
  }

  function source(draft, {path = draft?.path || "", folder, template, originalSource} = {}) {
    if (!draft || typeof draft !== "object" || Array.isArray(draft)) throw new Error("The old draft cannot be read.");
    folder ||= path.split("/").slice(0, -1).join("/") || draft.destination || template?.destination || "resources/posts";
    if (path && typeof originalSource === "string") return originalEdit(draft, path, folder, originalSource);

    const saved = draft.sourceFields || {};
    const lines = Object.values(saved).flatMap(field => field.lines || []).concat(draft.extraFrontMatter || []);
    const {fields, extra} = groupLines(lines);
    const parsed = readYaml(lines.join("\n"));
    const text = key => {
      if (typeof draft[key] === "string") return draft[key];
      if (fields.has(key)) return controlText(key, fields.get(key), parsed);
      const alias = aliases[key];
      if (alias && typeof draft[alias] === "string") return draft[alias];
      if (alias && fields.has(alias)) return controlText(alias, fields.get(alias), parsed);
      if (key === "tags" && Array.isArray(template?.tags)) return window.PostFields.displayTags(template.tags);
      return typeof template?.[key] === "string" ? template[key] : key === "type" ? (folder === "resources/posts" ? "Note" : "Markdown") : "";
    };
    const output = ["---"];
    for (const key of [...keys, ...retired]) {
      let input = text(key);
      const raw = fields.get(key);
      if ((key === "permalink" && path) || retired.includes(key)) {
        if (path && raw) output.push(...raw);
        continue;
      }
      if (key === "time" && !path && !input && window.PostTimes.parse(text("event_date"))) input = text("event_date");
      if (raw && (input === saved[key]?.value || input === controlText(key, raw, parsed))) {
        output.push(...raw);
        continue;
      }
      if (key === "comments" && !["true", "false"].includes(input)) continue;
      if (key === "series_order" && (!text("series") || !/^[1-9][0-9]*$/.test(input))) continue;
      let value = fieldValue(key, input);
      if (value === null && ["title", "description", "type"].includes(key)) value = "";
      if (value === null || (key === "authors" && !value.length)) continue;
      const encoded = key === "tags" ? "[" + value.map(s => JSON.stringify(s)).join(", ") + "]" : JSON.stringify(value);
      output.push(key + ": " + encoded);
    }
    const body = typeof draft.body === "string" ? draft.body : template?.body || "";
    return [...output, ...extra, "---", "", normalized(body).trimEnd(), ""].join("\n").replace(/\n/g, draft.lineEnding === "\r\n" ? "\r\n" : "\n");
  }

  function previousDates(draft) {
    const notes = [];
    for (const [key, label] of [["date_label", "Earlier event label"], ["modified_time", "Earlier modified time"], ["created_time", "Earlier creation time"]]) {
      if (typeof draft?.[key] === "string" && draft[key] && (!draft.path || draft[key] !== draft.sourceFields?.[key]?.value)) {
        notes.push(label + ": " + draft[key]);
      }
    }
    if (!draft?.path && typeof draft?.event_date === "string" && draft.event_date &&
        (!window.PostTimes.parse(draft.event_date) || ((draft.time ?? draft.event_time) && (draft.time ?? draft.event_time) !== draft.event_date))) {
      notes.push("Earlier event date: " + draft.event_date);
    }
    const pending = draft?.pendingTimes || {};
    for (const [parts, label] of [[pending.time ?? pending.event_time, "Unfinished event date and time"], [pending.modified_time || draft?.previousModifiedInput, "Unfinished modified date and time"]]) {
      if (Array.isArray(parts) && parts.some(Boolean) && parts.every(v => typeof v === "string")) notes.push(label + ": " + parts.join(" ").trim());
    }
    return notes.join("\n");
  }

  window.WriterLegacy = Object.freeze({source, previousDates});
})();
