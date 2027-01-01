// GMC FinancePro — sign in, quick access and server setup
import {
  $,
  h,
  esc,
  icon,
  api,
  S,
  setSession,
  toast,
  bus,
  getServerUrl,
  setServerUrl,
  normalizeServerUrl,
  storage,
  toggleTheme,
  downloadJson,
  normalizeAudit,
  safeParse,
  todayISO,
} from "./core.js";
import { exportUserData, importUserData } from "./views-dashboard.js";

function brandHead(iconName, subtitle) {
  return `<div class="auth-logo">${icon(iconName, "xl")}</div>
    <h1 class="auth-brand">GMC <span>FinancePro</span></h1>
    <p class="auth-sub">${esc(subtitle)}</p>`;
}

export function renderAuth(container, { mode = "login" } = {}) {
  const state = {
    tab: mode === "code" ? "code" : "password",
    busy: false,
    error: "",
  };

  container.innerHTML = "";
  const wrap = h(`<div class="auth-screen">
    <div class="auth-top-actions">
      <button class="fp-hbtn" data-go-setup title="Server connection setup" aria-label="Server setup">${icon("settings", "sm")}</button>
      <button class="fp-hbtn" data-theme-toggle title="Toggle light / dark" aria-label="Toggle theme">${icon(S.theme === "dark" ? "sun" : "moon", "sm")}</button>
    </div>
    <section class="auth-card" aria-label="Sign in">
      ${brandHead("shield", "Global Management Consultants")}
      <div class="auth-badge"><span class="auth-badge-sq"></span> SECURE GATEWAY ONLINE</div>
      <div class="auth-tabs ${state.tab === "code" ? "code" : ""}" role="tablist">
        <span class="auth-tab-slider" aria-hidden="true"></span>
        <button type="button" class="auth-tab ${state.tab === "password" ? "active" : ""}" data-tab="password" role="tab" aria-selected="${state.tab === "password"}">LOGIN</button>
        <button type="button" class="auth-tab ${state.tab === "code" ? "active" : ""}" data-tab="code" role="tab" aria-selected="${state.tab === "code"}">QUICK ACCESS</button>
      </div>
      <form class="auth-form" novalidate>
        <div class="auth-error hidden" role="alert"></div>
        <div class="pw-fields ${state.tab === "code" ? "hidden" : ""}">
          <div class="field auth-field">
            <label for="login-username">USERNAME</label>
            <input class="input auth-input" id="login-username" name="username" autocomplete="username" placeholder="Enter username" spellcheck="false" />
          </div>
          <div class="field auth-field">
            <label for="login-password">SECURITY KEY</label>
            <div class="pw-wrap">
              <input class="input auth-input" id="login-password" name="password" type="password" autocomplete="current-password" placeholder="Enter password" />
              <button type="button" class="pw-eye" data-toggle-pw aria-label="Show password" title="Show password">${icon("eye", "sm")}</button>
            </div>
          </div>
          <button class="auth-submit" type="submit"><span>ESTABLISH CONNECTION</span></button>
        </div>
        <div class="code-fields ${state.tab === "code" ? "" : "hidden"}">
          <div class="field auth-field">
            <label for="login-code">QUICK ACCESS CODE</label>
            <div class="pw-wrap">
              <input class="input auth-input mono" id="login-code" name="accessCode" inputmode="numeric" autocomplete="one-time-code" maxlength="12" placeholder="••••••" style="letter-spacing:0.35em;text-align:center" />
              <button type="button" class="pw-eye" data-toggle-code aria-label="Show access code" title="Show access code">${icon("eye", "sm")}</button>
            </div>
          </div>
          <button class="auth-submit" type="submit"><span>AUTHORIZE SESSION</span></button>
        </div>
      </form>
    </section>
  </div>`);
  container.appendChild(wrap);

  const form = $("form", wrap);
  const errBox = $(".auth-error", wrap);
  const userInput = $("#login-username", wrap);
  const pwInput = $("#login-password", wrap);
  const codeInput = $("#login-code", wrap);
  const tabsEl = $(".auth-tabs", wrap);
  const submitBtns = Array.from(wrap.querySelectorAll(".auth-submit"));
  const pwFields = $(".pw-fields", wrap);
  const codeFields = $(".code-fields", wrap);
  const tabs = Array.from(wrap.querySelectorAll("[data-tab]"));

  function setTab(tab) {
    state.tab = tab;
    tabsEl.classList.toggle("code", tab === "code");
    tabs.forEach((t) => {
      const active = t.dataset.tab === tab;
      t.classList.toggle("active", active);
      t.setAttribute("aria-selected", String(active));
    });
    pwFields.classList.toggle("hidden", tab === "code");
    codeFields.classList.toggle("hidden", tab === "password");
    setError("");
    setTimeout(
      () =>
        (tab === "code"
          ? codeInput
          : userInput.value
            ? pwInput
            : userInput
        ).focus(),
      40,
    );
  }
  function setError(msg) {
    state.error = msg || "";
    if (msg) {
      errBox.textContent = msg;
      errBox.classList.remove("hidden");
      errBox.classList.remove("shake");
      void errBox.offsetWidth;
      errBox.classList.add("shake");
    } else {
      errBox.textContent = "";
      errBox.classList.add("hidden");
    }
  }
  function setBusy(busy) {
    state.busy = busy;
    submitBtns.forEach((b) => {
      b.disabled = busy;
      b.classList.toggle("busy", busy);
    });
    const active = state.tab === "code" ? submitBtns[1] : submitBtns[0];
    const label = $("span", active);
    if (state.tab === "code")
      label.textContent = busy ? "AUTHORIZING…" : "AUTHORIZE SESSION";
    else label.textContent = busy ? "CONNECTING…" : "ESTABLISH CONNECTION";
  }

  async function submit() {
    if (state.busy) return;
    setError("");
    let path, body;
    if (state.tab === "code") {
      const code = codeInput.value.trim();
      if (!code) {
        setError("Enter your access code to continue.");
        codeInput.focus();
        return;
      }
      path = "/api/auth/access-code/";
      body = { accessCode: code };
    } else {
      const username = userInput.value.trim();
      const password = pwInput.value;
      if (!username || !password) {
        setError("Enter both your username and security key.");
        (username ? pwInput : userInput).focus();
        return;
      }
      path = "/api/auth/login/";
      body = { username, password };
    }
    setBusy(true);
    const res = await api(path, { method: "POST", body, auth: false });
    if (!res.ok) {
      setBusy(false);
      if (res.networkError)
        setError(
          "Server unreachable. Check your connection or configure the server address.",
        );
      else setError(res.error || "Sign-in failed.");
      return;
    }
    const data = res.data || {};
    if (!data.token || !data.user) {
      setBusy(false);
      setError("Unexpected response from server.");
      return;
    }
    setSession(data.token, data.user);
    setBusy(false);
    toast.success(
      `Welcome back, ${data.user.username}`,
      data.user.user_type === "admin"
        ? "Admin access unlocked."
        : "Your workspace is ready.",
    );
    bus.emit("authed");
  }

  tabs.forEach((t) => t.addEventListener("click", () => setTab(t.dataset.tab)));
  $$("[data-go-setup]", wrap).forEach((btn) =>
    btn.addEventListener("click", () => bus.emit("navigate", "/setup")),
  );
  const pwBtn = $("[data-toggle-pw]", wrap);
  pwBtn?.addEventListener("click", () => {
    const show = pwInput.type === "password";
    pwInput.type = show ? "text" : "password";
    pwBtn.innerHTML = icon(show ? "eyeOff" : "eye", "sm");
  });
  const codeBtn = $("[data-toggle-code]", wrap);
  codeBtn?.addEventListener("click", () => {
    const show = codeInput.type === "password";
    codeInput.type = show ? "text" : "password";
    codeBtn.innerHTML = icon(show ? "eyeOff" : "eye", "sm");
  });
  wrap.querySelector("[data-theme-toggle]").addEventListener("click", (e) => {
    toggleTheme();
    e.currentTarget.innerHTML = icon(S.theme === "dark" ? "sun" : "moon", "sm");
  });
  [userInput, pwInput, codeInput].forEach((el) =>
    el.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        submit();
      }
    }),
  );
  codeInput.addEventListener("input", () => {
    codeInput.value = codeInput.value.replace(/[^\d]/g, "").slice(0, 12);
  });
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    submit();
  });
  setTimeout(() => (state.tab === "code" ? codeInput : userInput).focus(), 100);
}

// tiny local $$ because not imported above
function $$(sel, root = document) {
  return Array.from(root.querySelectorAll(sel));
}

export function renderSetup(container) {
  container.innerHTML = "";
  const saved = getServerUrl();
  const wrap = h(`<div class="auth-screen setup-screen">
    <div class="auth-top-actions">
      <button class="fp-hbtn" data-theme-toggle title="Toggle light / dark" aria-label="Toggle theme">${icon(S.theme === "dark" ? "sun" : "moon", "sm")}</button>
    </div>
    <div class="auth-card setup-card">
      ${brandHead("server", "Server Connection Setup")}
      <form class="auth-form setup-form" novalidate>
        <div class="field auth-field">
          <label for="server-url">SERVER URL</label>
          <input class="input auth-input mono" id="server-url" inputmode="url" spellcheck="false" placeholder="${esc(window.location.origin)}" value="${esc(saved)}" />
          <span class="setup-hint">Enter the full URL where your GMC server is running.<br/>Tip: use your PC's local IP (e.g. <code>http://10.0.0.4:8000</code>) when your phone is on the same WiFi.</span>
        </div>
        <button type="button" class="auth-btn-outline" data-test>${icon("server", "sm")} <span>TEST CONNECTION</span></button>
        <button type="submit" class="auth-submit" data-save-server><span>${icon("check", "sm")} SAVE &amp; CONTINUE</span></button>
        <div class="setup-result" data-result>Using the same origin as this page (${esc(window.location.origin)}).</div>
      </form>
      <div class="setup-divider"></div>
      <div class="setup-data">
        <div class="setup-data-title">DATA MANAGEMENT</div>
        <p class="setup-data-sub">Export or import all app data as a backup file</p>
        <button type="button" class="auth-btn-outline cyan" data-export-backup>${icon("download", "sm")} <span>EXPORT BACKUP</span></button>
        <button type="button" class="auth-btn-outline amber" data-import-backup>${icon("upload", "sm")} <span>IMPORT BACKUP</span></button>
      </div>
      <button type="button" class="setup-back" data-back>${icon("chevronLeft", "sm")} Back to sign in</button>
    </div>
  </div>`);
  container.appendChild(wrap);
  const input = $("#server-url", wrap);
  const result = $("[data-result]", wrap);

  function setResult(text, cls = "") {
    result.textContent = text;
    result.className = `setup-result ${cls}`;
  }
  async function test(url) {
    const base = normalizeServerUrl(url || window.location.origin);
    setResult("Testing connection…");
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 8000);
      const res = await fetch(`${base}/api/data/load/`, {
        method: "GET",
        signal: ctrl.signal,
        headers: { Accept: "application/json" },
      });
      clearTimeout(timer);
      if (res.status === 401 || res.status === 200 || res.status === 404) {
        setResult(
          `Reachable — API responded (HTTP ${res.status}). Looks healthy.`,
          "ok",
        );
        return true;
      }
      setResult(
        `Server replied with HTTP ${res.status}. Check that this is a FinancePro server.`,
        "err",
      );
      return false;
    } catch (err) {
      setResult(
        `Could not reach ${base}. Check the address and your connection.`,
        "err",
      );
      return false;
    }
  }
  wrap.querySelector("[data-test]").addEventListener("click", () => {
    wrap.querySelector("[data-save-server]").disabled = false;
    setResult("Testing connection…");
    test(input.value.trim());
  });
  wrap
    .querySelector("[data-back]")
    .addEventListener("click", () =>
      bus.emit("navigate", S.token ? "/dashboard" : "/"),
    );
  wrap.querySelector("[data-theme-toggle]").addEventListener("click", (e) => {
    toggleTheme();
    e.currentTarget.innerHTML = icon(S.theme === "dark" ? "sun" : "moon", "sm");
  });
  wrap.querySelector("[data-export-backup]").addEventListener("click", () => {
    if (S.token) {
      exportUserData();
      return;
    }
    const audit = storage.get("cached_audit", null) || {};
    const doc = {
      exported_at: new Date().toISOString(),
      username: "offline-cache",
      audit: normalizeAudit(audit),
      snapshots: storage.get("cached_snapshots", []) || [],
      history: storage.get("cached_history", []) || [],
      pending_history_sync: storage.get("pending_history_sync", []) || [],
    };
    downloadJson(`financepro-backup-${todayISO()}.json`, doc);
    toast.success("Export ready", "Cached backup downloaded.");
  });
  wrap.querySelector("[data-import-backup]").addEventListener("click", () => {
    if (!S.token) {
      toast.warning(
        "Sign in required",
        "Sign in first, then import a backup from here or from the dashboard.",
      );
      return;
    }
    importUserData(() => {
      paintAfterImport();
    })();
  });
  function paintAfterImport() {
    paint();
  }
  function paint() {
    bus.emit("data-changed");
  }
  $("form", wrap).addEventListener("submit", async (e) => {
    e.preventDefault();
    const raw = input.value.trim();
    if (raw && !/^https?:\/\//i.test(raw)) {
      setResult("Server address must start with http:// or https://", "err");
      input.focus();
      return;
    }
    const savedUrl = setServerUrl(raw);
    const ok = await test(savedUrl);
    if (ok || !raw) {
      toast.success(
        "Server configured",
        savedUrl
          ? `Now using ${savedUrl}`
          : "Using the same origin as this page.",
      );
      bus.emit("server-changed");
      bus.emit(
        "navigate",
        S.token
          ? S.user?.user_type === "admin"
            ? "/admin"
            : "/dashboard"
          : "/",
      );
    } else {
      setResult(
        "Could not reach that server. Fix the address and try again.",
        "err",
      );
    }
  });
  setTimeout(() => input.focus(), 80);
}
