(() => {
  "use strict";
  const shanghai = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit",
    hourCycle: "h23", hour: "2-digit", minute: "2-digit", second: "2-digit",
    timeZoneName: "longOffset",
  });
  const longDate = new Intl.DateTimeFormat("en-GB", {timeZone: "UTC", day: "2-digit", month: "long", year: "numeric"});
  const timestamp = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?\s*(Z|[+-]\d{2}:?\d{2})?)?$/i;

  function localParts(ms) {
    const parts = Object.fromEntries(shanghai.formatToParts(ms).map(part => [part.type, part.value]));
    return {
      date: [parts.year.padStart(4, "0"), parts.month, parts.day].join("-"),
      hms: [parts.hour, parts.minute, parts.second].join(":"),
      offset: parts.timeZoneName.replace("GMT", "") || "+00:00",
    };
  }

  // Convert a civil time independently of the browser timezone, including Shanghai's historic daylight-saving changes.
  function resolveLocal(date, hms) {
    const wall = Date.parse(date + "T" + hms + "Z");
    let epoch = wall - 8 * 3600000;
    for (let i = 0; i < 3; i++) {
      const local = localParts(epoch);
      if (local.date === date && local.hms === hms) return local;
      epoch += wall - Date.parse(local.date + "T" + local.hms + "Z");
    }
    return null;
  }

  function parse(value) {
    const match = typeof value === "string" && timestamp.exec(value.trim());
    if (!match) return null;
    const [, date, hour, minute, second = "00", fraction = "", zone] = match;
    const midnight = Date.parse(date + "T00:00:00Z");
    if (!Number.isFinite(midnight) || new Date(midnight).toISOString().slice(0, 10) !== date || date.startsWith("0000-")) return null;
    if (!hour) return {date, clock: "", label: longDate.format(midnight)};
    if (+hour > 23 || +minute > 59 || +second > 59) return null;
    const hms = [hour, minute, second].join(":");
    let local;
    if (zone) {
      const offset = zone.replace(":", "");
      if (offset !== "Z" && offset !== "z" && (+offset.slice(1, 3) > 23 || +offset.slice(3) > 59)) return null;
      const epoch = Date.parse(date + "T" + hms + offset.toUpperCase());
      if (!Number.isFinite(epoch)) return null;
      local = localParts(epoch);
    } else {
      local = resolveLocal(date, hms);
      if (!local) return null;
    }
    const clock = local.hms + (fraction ? "." + fraction : "");
    const displayClock = clock.replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "").replace(/:00$/, "");
    const label = longDate.format(Date.parse(local.date + "T00:00:00Z")) + ", " + displayClock + " " + local.offset;
    return {...local, clock, label};
  }

  const format = value => parse(value)?.label || "";
  const nativeClock = clock => clock.replace(/(\.\d{3})\d+$/, "$1");
  const canonicalClock = value => value.length === 5 ? value + ":00" : value;

  function bind(group, onEdit) {
    const keys = ["event_time", "modified_time"];
    const controls = {};
    for (const key of keys) {
      const field = name => group.querySelector(`[data-${name}="${key}"]`);
      controls[key] = {date: field("date-for"), clock: field("clock-for"), note: field("time-note"), hint: field("time-hint"), clear: field("clear-time")};
    }
    const label = group.querySelector("[data-date-label]");
    const raw = {};
    let legacy = {};
    function validateKey(key) {
      const {date, clock, hint, note, clear} = controls[key];
      const badSource = raw[key] && !parse(raw[key]);
      let error = "";
      if (date.validity.badInput || clock.validity.badInput) error = "Enter a complete date and time.";
      else if (clock.value && !date.value) error = "Choose a date for this time.";
      else if (badSource) error = "Replace or clear the invalid date in the Markdown.";
      else if (clock.value && !parse(date.value + "T" + clock.value)) error = "This local time does not exist in Shanghai.";
      date.setCustomValidity(error);
      const fallback = key === "event_time" && !raw[key] && (format(legacy.event_date) || legacy.term);
      hint.textContent = error || (fallback ? "Inherited event date: " + fallback : "");
      clear.hidden = !raw[key] && !clock.value && !date.value;
      note.hidden = !hint.textContent && clear.hidden;
      return !error;
    }
    function set(values = {}, force = false) {
      legacy = values;
      for (const key of keys) {
        const value = values[key] == null ? "" : String(values[key]);
        if (force || raw[key] !== value) {
          raw[key] = value;
          const parsed = parse(value);
          controls[key].date.value = parsed?.date || "";
          controls[key].clock.value = nativeClock(parsed?.clock || "");
        }
        validateKey(key);
      }
      label.value = values.date_label == null ? "" : String(values.date_label);
    }
    for (const key of keys) {
      const {date, clock, clear} = controls[key];
      const update = () => {
        if (clock.value && !date.value || date.validity.badInput || clock.validity.badInput) { validateKey(key); return; }
        let value = date.value;
        if (value && clock.value) {
          const previous = parse(raw[key]);
          let hms = canonicalClock(clock.value);
          if (previous?.clock && canonicalClock(nativeClock(previous.clock)) === hms) hms = previous.clock;
          const normalized = parse(value + "T" + hms);
          if (!normalized) { validateKey(key); return; }
          value += "T" + hms + (normalized.offset.length === 6 ? normalized.offset : "");
        }
        if (value !== raw[key]) { raw[key] = value; onEdit(key, value); }
        validateKey(key);
      };
      for (const input of [date, clock]) {
        input.addEventListener("input", update);
        input.addEventListener("change", update);
      }
      clear.addEventListener("click", () => { date.value = clock.value = ""; update(); });
    }
    label.addEventListener("input", () => onEdit("date_label", label.value));
    // Save unfinished picker input in a writer draft without putting an invalid time in its Markdown.
    function pending() {
      const unfinished = {};
      for (const key of keys) {
        const {date, clock} = controls[key];
        if (!validateKey(key) && (date.value || clock.value)) unfinished[key] = [date.value, clock.value];
      }
      return unfinished;
    }
    function restorePending(stored = {}) {
      for (const key of keys) {
        if (!Array.isArray(stored?.[key]) || !stored[key].every(value => typeof value === "string")) continue;
        [controls[key].date.value, controls[key].clock.value] = stored[key];
        validateKey(key);
      }
    }
    return {set, pending, restorePending, validate() {
      for (const key of keys) if (!validateKey(key)) {
        for (let node = group; node; node = node.parentElement) if (node.tagName === "DETAILS") node.open = true;
        controls[key].date.reportValidity();
        return false;
      }
      return true;
    }};
  }

  function safeLink(value) {
    if (typeof value !== "string" || !/^https?:\/\//i.test(value.trim()) || /[\\\u0000-\u0020\u007f]/.test(value.trim())) return "";
    try {
      const url = new URL(value.trim());
      return url.hostname && !url.username && !url.password ? url.href : "";
    } catch { return ""; }
  }

  function unquoteTag(value) {
    const tag = value.trim();
    if (tag.startsWith('"') && tag.endsWith('"')) {
      try { return JSON.parse(tag); } catch { return tag.slice(1, -1); }
    }
    return tag.startsWith("'") && tag.endsWith("'") ? tag.slice(1, -1).replace(/''/g, "'") : tag;
  }
  const splitTags = value => (value.match(/(?:^|,)\s*("(?:\\.|[^"\\])*"|'(?:''|[^'])*'(?=\s*(?:,|$))|[^,]*)/gu) || [])
    .map(tag => unquoteTag(tag.replace(/^,/, ""))).filter(Boolean);
  const displayTags = tags => tags.map(tag => /[,"']/.test(tag) ? JSON.stringify(tag) : tag).join(", ");
  const normalizeTag = tag => tag.trim().toLowerCase().normalize("NFC");
  const tagValues = value => [...new Set(splitTags(value).map(normalizeTag).filter(Boolean))];
  window.PostFields = Object.freeze({safeLink, splitTags, displayTags, normalizeTag, tagValues});
  window.PostTimes = Object.freeze({parse, format, bind, safeLink});
})();
