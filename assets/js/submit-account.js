(() => {
  "use strict";
  window.SiteSubmitAccount = (form, tokenLogin) => {
    const find = id => form.querySelector("#" + id);
    const manager = find("account-manager");
    const username = find("account-name");
    const token = find("token");
    const submit = form.querySelector('button[type="submit"]');
    const save = find("save-token");
    const fill = find("fill-token");
    const forget = find("forget-account");
    const feedback = find("account-feedback");
    const key = "mathematical-notes:password-manager-login";
    const isLogin = value => typeof value === "string" && /^[a-z\d][a-z\d-]{0,38}$/i.test(value);
    const isToken = value => typeof value === "string" && /^github_pat_[a-z\d_]+$/i.test(value);
    const manualHelp = "In Safari, use Passwords to add or fill an entry for linmuidanya.github.io with your GitHub username and the token as its password.";
    let vault;
    try {
      if (typeof window.PasswordCredential === "function") vault = navigator.credentials;
    } catch { /* Native credential APIs can be blocked by the browser. */ }
    let preferred = "";
    let current = null;
    let timer;

    try {
      const saved = localStorage.getItem(key);
      if (isLogin(saved)) preferred = saved;
    } catch { /* Password managers also work when site storage is unavailable. */ }

    function renderMode() {
      const enabled = manager.open;
      find("account-fields").hidden = !enabled;
      form.autocomplete = enabled ? "on" : "off";
      username.autocomplete = enabled ? "username" : "off";
      token.autocomplete = enabled ? "current-password" : "off";
      if (enabled) token.name = "password";
      else token.removeAttribute("name");
      forget.hidden = !preferred;
    }

    function finish() {
      if (!current) return;
      window.clearTimeout(timer);
      current.abort();
      current = null;
      submit.disabled = false;
      username.readOnly = token.readOnly = false;
      save.disabled = fill.disabled = forget.disabled = false;
    }

    function limit(milliseconds) {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        finish();
        token.value = "";
        feedback.textContent = "The request timed out. You can try again or enter a token for this submission.";
      }, milliseconds);
    }

    function begin() {
      if (current || !manager.open || submit.disabled || token.disabled) return null;
      current = new AbortController();
      submit.disabled = save.disabled = fill.disabled = forget.disabled = true;
      username.readOnly = token.readOnly = true;
      return current.signal;
    }

    manager.hidden = false;
    manager.open = Boolean(preferred);
    username.value = preferred || "linmuidanya";
    if (preferred) feedback.textContent = `Remembered username: @${preferred}. Fill the token when you are ready.`;
    renderMode();
    manager.addEventListener("toggle", () => {
      if (!manager.open) {
        finish();
        token.value = "";
      }
      renderMode();
    });
    window.addEventListener("pagehide", () => { finish(); token.value = ""; });
    form.addEventListener("keydown", event => {
      if (manager.open && event.key === "Enter" && [username, token].includes(event.target)) event.preventDefault();
    });

    save.addEventListener("click", async () => {
      let entered = token.value.trim();
      if (!isToken(entered)) {
        feedback.textContent = "Enter your fine-grained GitHub token above, then choose Verify & save token.";
        token.focus();
        return;
      }
      const signal = begin();
      if (!signal) return;
      feedback.textContent = "Checking the token with GitHub…";
      limit(8000);
      try {
        const login = await tokenLogin({Authorization: `Bearer ${entered}`}, signal);
        if (signal.aborted) return;
        if (!login) {
          token.value = "";
          feedback.textContent = "GitHub could not verify the token. Check the token and try again.";
          return;
        }
        username.value = login;
        let result = manualHelp;
        if (vault?.store) {
          limit(60000);
          try {
            const saveRequest = vault.store(new PasswordCredential({id: login, password: entered}));
            entered = "";
            await saveRequest;
            if (signal.aborted) return;
            result = "The browser received the save request. Use Fill saved token or your password manager on future visits.";
          } catch {
            if (!signal.aborted) feedback.textContent = `GitHub verified @${login}. Your browser did not confirm a password-manager save. You can still submit this draft.`;
            return;
          }
        }
        let preference = "";
        try {
          localStorage.setItem(key, login);
          preferred = login;
        } catch { preference = " This browser could not remember the username for later."; }
        renderMode();
        feedback.textContent = `GitHub verified @${login}. ${result}${preference}`;
      } catch {
        if (!signal.aborted) {
          token.value = "";
          feedback.textContent = "The account check could not reach GitHub. You can enter a token and try again.";
        }
      } finally {
        entered = "";
        if (!signal.aborted) finish();
      }
    });

    fill.addEventListener("click", async () => {
      if (submit.disabled || token.disabled) return;
      if (!vault?.get) {
        feedback.textContent = manualHelp;
        token.focus();
        return;
      }
      const signal = begin();
      if (!signal) return;
      limit(60000);
      token.value = "";
      try {
        const choice = await vault.get({password: true, mediation: "required", signal});
        if (signal.aborted) return;
        if (choice?.type === "password" && isToken(choice.password) && isLogin(choice.id)) {
          username.value = choice.id;
          token.value = choice.password;
          feedback.textContent = `Filled the entry for @${choice.id}. Review the draft and choose Submit to GitHub.`;
        } else feedback.textContent = "No saved GitHub token was selected. Enter a token or choose one from your password manager.";
      } catch {
        if (!signal.aborted) feedback.textContent = "The browser did not fill a token. Choose one from your password manager or enter it above.";
      } finally { if (!signal.aborted) finish(); }
    });

    forget.addEventListener("click", () => {
      if (submit.disabled || token.disabled) return;
      token.value = "";
      try { localStorage.removeItem(key); }
      catch {
        feedback.textContent = "The browser could not clear this site’s username preference. You can clear it in the browser’s site data.";
        return;
      }
      preferred = "";
      username.value = "";
      renderMode();
      feedback.textContent = "This site forgot the username. To delete the saved token, remove its entry from your password manager.";
    });
  };
})();
