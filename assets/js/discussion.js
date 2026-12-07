(() => {
  const panel = document.querySelector("[data-comments-widget]");
  if (!panel) return;
  const widget = panel.querySelector(".giscus");
  const status = panel.querySelector("[data-comments-status]");
  const retry = panel.querySelector("[data-comments-retry]");
  let client = panel.querySelector('script[src="https://giscus.app/client.js"]');
  let timer;
  let serviceError = false;
  let nearWidget = !("IntersectionObserver" in window);

  // Browsers can postpone cross-origin iframe work below a long article.
  function scheduleTimeout() {
    clearTimeout(timer);
    if (nearWidget && widget.getAttribute("aria-busy") === "true") {
      timer = setTimeout(unavailable, 20000);
    }
  }

  if (!nearWidget) {
    const observer = new IntersectionObserver(([entry]) => {
      nearWidget = entry.isIntersecting;
      scheduleTimeout();
    }, { rootMargin: "250px" });
    observer.observe(panel);
  }

  function unavailable() {
    clearTimeout(timer);
    widget.setAttribute("aria-busy", "false");
    status.textContent = "Comments couldn’t load. Check your connection and try again.";
    retry.hidden = false;
  }

  function waiting() {
    clearTimeout(timer);
    serviceError = false;
    widget.setAttribute("aria-busy", "true");
    status.textContent = "Loading comments…";
    retry.hidden = true;
    scheduleTimeout();
  }

  window.addEventListener("message", (event) => {
    const frame = widget.querySelector("iframe");
    if (event.origin !== "https://giscus.app" || !frame || event.source !== frame.contentWindow) return;
    const message = event.data?.giscus;
    if (!message) return;
    // Giscus creates the thread on the first comment and refreshes expired sessions itself.
    if (typeof message.error === "string" &&
        !/Discussion not found|Bad credentials|Invalid state value|State has expired/i.test(message.error)) {
      serviceError = true;
      unavailable();
    } else if (!serviceError && (Number(message.resizeHeight) > 0 || message.error === "Discussion not found")) {
      clearTimeout(timer);
      widget.setAttribute("aria-busy", "false");
      status.textContent = "";
      retry.hidden = true;
    }
  });

  retry.addEventListener("click", () => {
    waiting();
    const frame = widget.querySelector("iframe");
    if (frame) {
      frame.src = frame.src;
    } else {
      const replacement = document.createElement("script");
      for (const attribute of client.attributes) replacement.setAttribute(attribute.name, attribute.value);
      replacement.addEventListener("error", unavailable);
      client.replaceWith(replacement);
      client = replacement;
    }
  });

  client.addEventListener("error", unavailable);
  waiting();
})();
