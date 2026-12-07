(() => {
  const sequence = value => (Array.isArray(value) ? value : [value])
    .filter(item => item != null && typeof item !== "object").map(String);

  function fieldText(key, value) {
    if (key === "authors") return sequence(value).join("; ");
    if (key === "tags") return window.PostFields.displayTags(sequence(value));
    if (key === "permalink" && !value) return location.pathname;
    return value == null || typeof value === "object" ? "" : String(value);
  }

  function fieldValue(key, input) {
    if (!input.trim()) return null;
    if (key === "authors" || key === "tags") {
      const list = key === "tags" ? window.PostFields.tagValues(input) : input.split(";").map(name => name.trim()).filter(Boolean);
      return list.length ? list : null;
    }
    if (key === "comments") return input === "true";
    if (key === "series_order") return Number(input);
    return input;
  }

  function metadataProblem(metadata) {
    const event = metadata.event_time;
    if (event != null && (typeof event !== "string" || (event.trim() && !window.PostTimes.parse(event)))) {
      return "Use an ISO date, timestamp, or inclusive day range for event_time. Write a range as YYYY-MM-DD/YYYY-MM-DD.";
    }
    if (metadata.source_url && !window.PostFields.safeLink(metadata.source_url)) return "Use a full HTTP or HTTPS source URL.";
    const part = metadata.series_order;
    if (part != null && (typeof part === "object" || !/^[1-9]\d*$/.test(part))) return "Use a positive whole number for the series part.";
    return "";
  }

  function bind(group, apply) {
    const fields = [...group.querySelectorAll(".inline-post-fields [data-post-field]")];
    const fieldset = group.querySelector("[data-post-details-fields]");
    const feedback = group.querySelector("[data-post-details-status]");
    const timeGroup = group.querySelector("[data-post-time-fields]");
    const times = window.PostTimes.bind(timeGroup, (key, value) => apply(key, value || null, timeGroup));
    for (const input of fields) {
      if (input.readOnly) continue;
      input.addEventListener("input", () => {
        if (input.validity.badInput) {
          feedback.textContent = "Complete the field or clear it.";
          return;
        }
        apply(input.dataset.postField, fieldValue(input.dataset.postField, input.value), input);
      });
    }
    return {
      group,
      set(metadata, parseError, edited, force = false) {
        fieldset.disabled = Boolean(parseError);
        feedback.textContent = parseError ? "Fix the YAML in the Markdown editor to use these fields." : "";
        if (!metadata) return;
        for (const input of fields) {
          const key = input.dataset.postField;
          if (input !== edited) input.value = fieldText(key, metadata[key]);
        }
        if (edited !== timeGroup || force) times.set({ ...metadata, createdDay: group.dataset.defaultEventLabel }, force);
      },
      error(message) { feedback.textContent = message; },
      valid() {
        for (const input of fields) {
          if (!input.validity.valid) {
            group.open = true;
            input.reportValidity();
            return false;
          }
        }
        return times.validate();
      },
    };
  }

  window.PostDetails = { bind, metadataProblem };
})();
