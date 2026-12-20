(() => {
  "use strict";
  const shanghai = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit",
    hourCycle: "h23", hour: "2-digit", minute: "2-digit", second: "2-digit",
    timeZoneName: "longOffset",
  });
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const seasons = {winter: "01", spring: "03", summer: "06", fall: "09", autumn: "09"};
  const monthDay = date => months[Number(date.slice(5, 7)) - 1] + " " + date.slice(8, 10);
  const calendarLabel = date => monthDay(date) + ", " + date.slice(0, 4);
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

  function parseSingle(value) {
    const match = typeof value === "string" && timestamp.exec(value.trim());
    if (!match) return null;
    const [, date, hour, minute, second = "00", fraction = "", zone] = match;
    const midnight = Date.parse(date + "T00:00:00Z");
    if (!Number.isFinite(midnight) || new Date(midnight).toISOString().slice(0, 10) !== date || date.startsWith("0000-")) return null;
    if (!hour) return {date, clock: "", label: calendarLabel(date)};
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
    const label = calendarLabel(local.date) + ", " + displayClock + " " + local.offset;
    return {...local, clock, label};
  }

  function parse(value) {
    if (typeof value !== "string" || !value.includes("/")) return parseSingle(value);
    const range = /^(\d{4}-\d{2}-\d{2})\/(\d{4}-\d{2}-\d{2})$/.exec(value.trim());
    if (!range) return null;
    const [, start, end] = range;
    if (end < start || !parseSingle(start) || !parseSingle(end)) return null;
    let label = calendarLabel(start);
    if (start !== end) {
      if (start.slice(0, 7) === end.slice(0, 7)) label = monthDay(start) + "–" + end.slice(8) + ", " + start.slice(0, 4);
      else if (start.slice(0, 4) === end.slice(0, 4)) label = monthDay(start) + " – " + calendarLabel(end);
      else label += " – " + calendarLabel(end);
    }
    return {date: start, end, clock: "", label};
  }

  const format = value => parse(value)?.label || "";
  function formatTerm(term) {
    if (typeof term !== "string") return "";
    const words = term.trim().toLowerCase().split(/[\s-]+/).sort();
    if (words.length !== 2 || !/^\d{4}$/.test(words[0]) || !Object.hasOwn(seasons, words[1])) return "";
    return format(words[0] + "-" + seasons[words[1]] + "-01");
  }
  const metadataTime = values => Object.hasOwn(values, "time") ? values.time : values.event_time;
  function eventLabel(values, createdLabel = "") {
    const time = metadataTime(values);
    if (String(time ?? "").trim()) return format(time);
    const legacy = parseSingle(values.event_date);
    if (legacy) return typeof values.date_label === "string" && values.date_label.trim() || legacy.label;
    return formatTerm(values.term) || createdLabel;
  }

  const nativeClock = clock => clock.replace(/(\.\d{3})\d+$/, "$1");
  const canonicalClock = value => value.length === 5 ? value + ":00" : value;

  function bind(group, onEdit) {
    const start = group.querySelector("[data-date-for]");
    const clock = group.querySelector("[data-clock-for]");
    const end = group.querySelector("[data-end-for]");
    const note = group.querySelector("[data-time-note]");
    const hint = group.querySelector("[data-time-hint]");
    const clear = group.querySelector("[data-clear-time]");
    let raw;
    let inherited = "";

    function selection() {
      if ([start, clock, end].some(input => input.validity.badInput)) return {error: "Complete the date or time."};
      if ((end.value || clock.value) && !start.value) return {error: "Choose the event start date first."};
      if (end.value && clock.value) return {error: "Choose an end date for a range or a clock for a single day."};
      if (end.value && end.value < start.value) return {error: "The end date must be on or after the start date."};
      if (end.value) return {value: start.value + "/" + end.value};
      if (!clock.value) return {value: start.value};

      let hms = canonicalClock(clock.value);
      const previous = parse(raw);
      if (previous?.clock && canonicalClock(nativeClock(previous.clock)) === hms) hms = previous.clock;
      const wall = start.value + "T" + hms;
      const local = parseSingle(wall);
      if (!local) return {error: "This local time does not exist in Shanghai."};
      return {value: wall + (local.offset.length === 6 ? local.offset : "")};
    }
    function refresh() {
      const picked = selection();
      const error = picked.error || (raw && !parse(raw) ? "Replace or clear the invalid event date in the Markdown." : "");
      start.setCustomValidity(error);
      end.min = start.value;
      hint.textContent = error || (!raw && inherited ? "Inherited event date: " + inherited : "");
      clear.hidden = !raw && !start.value && !end.value && !clock.value;
      note.hidden = !hint.textContent && clear.hidden;
      return !error;
    }
    function set(values = {}, force = false) {
      const value = String(metadataTime(values) ?? "").trim();
      if (force || value !== raw) {
        raw = value;
        const parsed = parse(raw);
        start.value = parsed?.date || "";
        end.value = parsed?.end || "";
        clock.value = nativeClock(parsed?.clock || "");
      }
      inherited = eventLabel({...values, time: ""}, values.createdDay);
      refresh();
    }
    function update() {
      const picked = selection();
      if (!picked.error && raw !== picked.value) {
        raw = picked.value;
        onEdit("time", raw);
      }
      refresh();
    }
    for (const input of [start, clock, end]) {
      input.addEventListener("input", update);
      input.addEventListener("change", update);
    }
    clear.addEventListener("click", () => { start.value = clock.value = end.value = ""; update(); });
    function pending() {
      return !refresh() && (start.value || clock.value || end.value)
        ? {time: [start.value, clock.value, end.value]} : {};
    }
    function restorePending(stored = {}) {
      const parts = stored?.time ?? stored?.event_time;
      if (!Array.isArray(parts) || ![2, 3].includes(parts.length) || !parts.every(value => typeof value === "string")) return;
      [start.value, clock.value, end.value = ""] = parts;
      refresh();
    }
    function validate() {
      if (refresh()) return true;
      for (let node = group; node; node = node.parentElement) if (node.tagName === "DETAILS") node.open = true;
      start.reportValidity();
      return false;
    }
    return {set, pending, restorePending, validate};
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
  window.PostTimes = Object.freeze({parse, format, formatTerm, metadataTime, eventLabel, bind, safeLink});
})();
