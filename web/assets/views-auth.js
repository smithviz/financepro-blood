// GMC FinancePro — sign in and server setup views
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
  openModal,
  getServerUrl,
  setServerUrl,
  normalizeServerUrl,
  storage,
  applyTheme,
  toggleTheme,
  markOffline,
} from "./core.js";

const DEMO_ACCOUNTS = [
  {
    label: "Admin",
    username: "admin",
    password: "admin123",
    code: "100001",
    hint: "Full admin console",
  },
  {
    label: "Amina",
    username: "amina",
    password: "amina123",
    code: "482913",
    hint: "Standard workspace",
  },
  {
    label: "Staff",
    username: "staff",
    password: "staff123",
    code: "775210",
    hint: "Standard workspace",
  },
];

export function renderAuth(container, { mode = "login" } = {}) {
  const state = {
    tab: mode === "code" ? "code" : "password",
    busy: false,
    error: "",
  };
  const serverLabel = getServerUrl() || window.location.origin;

  container.innerHTML = "";
  const wrap = h(`<div class="auth-wrap">
    <section class="auth-hero">
      <div class="hero-badge">${icon("sparkles", "sm")} Aurora Ledger · reimagined in Blood</div>
      <h1 class="hero-title">Your money,<br><span class="grad">in full colour.</span></h1>
      <p class="hero-lead">GMC FinancePro brings inventory, people and capital into one living workspace — with a real-time ledger, instant snapshots and an offline-ready cache that follows you everywhere.</p>
      <div class="hero-features">
        <div class="feature-pill"><div class="ico-bubble">${icon("grid")}</div><div><strong>Living dashboard</strong><span>Inventory · People · Capital</span></div></div>
        <div class="feature-pill"><div class="ico-bubble">${icon("layers")}</div><div><strong>Entity ledgers</strong><span>Transactions with running totals</span></div></div>
        <div class="feature-pill"><div class="ico-bubble">${icon("history")}</div><div><strong>Time machine</strong><span>Snapshots, archive &amp; history</span></div></div>
        <div class="feature-pill"><div class="ico-bubble">${icon("wifiOff")}</div><div><strong>Offline first</strong><span>Keep working, sync when back</span></div></div>
      </div>
      <div class="row wrap gap-sm" style="margin-top:4px">
        <button class="chip accent" data-go-setup title="Server address">${icon("server", "sm")} ${esc(serverLabel)}</button>
        <button class="icon-btn sm" data-theme-toggle title="Toggle light / dark">${icon(S.theme === "dark" ? "sun" : "moon", "sm")}</button>
      </div>
    </section>
    <section class="auth-card" aria-label="Sign in">
      <div class="row between">
        <div class="row" style="gap:11px">
          <div class="brand-orb" style="width:42px;height:42px;border-radius:14px"><span>F</span></div>
          <div><h2>Welcome back</h2><div class="sub">Sign in to your FinancePro workspace</div></div>
        </div>
      </div>
      <div class="auth-tabs" role="tablist">
        <button class="auth-tab ${state.tab === "password" ? "active" : ""}" data-tab="password" role="tab">${icon("lock", "sm")} Password</button>
        <button class="auth-tab ${state.tab === "code" ? "active" : ""}" data-tab="code" role="tab">${icon("key", "sm")} Access code</button>
      </div>
      <form class="auth-form" novalidate>
        <div class="auth-error hidden" role="alert"></div>
        <div class="pw-fields ${state.tab === "code" ? "hidden" : ""}">
          <div class="field">
            <label for="login-username">Username</label>
            <input class="input" id="login-username" name="username" autocomplete="username" placeholder="e.g. admin" spellcheck="false" />
          </div>
          <div class="field" style="margin-top:13px">
            <label for="login-password">Password</label>
            <div style="position:relative">
              <input class="input" id="login-password" name="password" type="password" autocomplete="current-password" placeholder="Your password" style="padding-right:46px" />
              <button type="button" class="btn-ghost" data-toggle-pw aria-label="Show password" style="position:absolute;right:6px;top:50%;transform:translateY(-50%);padding:6px;border-radius:9px">${icon("eye", "sm")}</button>
            </div>
          </div>
        </div>
        <div class="code-fields ${state.tab === "code" ? "" : "hidden"}">
          <div class="field">
            <label for="login-code">6-digit access code</label>
            <input class="input mono" id="login-code" name="accessCode" inputmode="numeric" autocomplete="one-time-code" maxlength="12" placeholder="••••••" style="letter-spacing:0.35em;font-size:18px;text-align:center" />
            <span class="tiny faint">Ask your administrator for your access code, or use a demo account below.</span>
          </div>
        </div>
        <button class="btn btn-primary btn-lg btn-block submit-btn" type="submit">${icon("sparkles", "sm")} <span>Sign in</span></button>
      </form>
      <div class="demo-box">
        <div class="row between">
          <span class="tiny strong" style="letter-spacing:0.08em;text-transform:uppercase;color:var(--faint)">Demo accounts — tap to fill</span>
          <span class="tiny faint">or sign in normally</span>
        </div>
        <div class="demo-chips">
          ${DEMO_ACCOUNTS.map((a) => `<button type="button" class="demo-chip" data-demo="${a.username}" title="${esc(a.hint)}">${icon("user", "sm")} ${esc(a.label)} <span class="faint">· ${esc(a.username)}</span></button>`).join("")}
        </div>
      </div>
      <div class="auth-foot">
        <button type="button" class="link-btn" data-forgot>Forgot password?</button>
        <button type="button" class="link-btn" data-go-setup>${icon("server", "sm")} Server setup</button>
      </div>
    </section>
  </div>`);
  container.appendChild(wrap);

  const form = $("form", wrap);
  const errBox = $(".auth-error", wrap);
  const userInput = $("#login-username", wrap);
  const pwInput = $("#login-password", wrap);
  const codeInput = $("#login-code", wrap);
  const submitBtn = $(".submit-btn", wrap);
  const pwFields = $(".pw-fields", wrap);
  const codeFields = $(".code-fields", wrap);
  const tabs = Array.from(wrap.querySelectorAll("[data-tab]"));

  function setTab(tab) {
    state.tab = tab;
    tabs.forEach((t) => t.classList.toggle("active", t.dataset.tab === tab));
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
      20,
    );
  }
  function setError(msg) {
    state.error = msg || "";
    if (msg) {
      errBox.textContent = msg;
      errBox.classList.remove("hidden");
    } else {
      errBox.textContent = "";
      errBox.classList.add("hidden");
    }
  }
  function setBusy(busy) {
    state.busy = busy;
    submitBtn.disabled = busy;
    $("span", submitBtn).textContent = busy ? "Signing in…" : "Sign in";
  }
  function applyDemo(acc) {
    userInput.value = acc.username;
    pwInput.value = acc.password;
    codeInput.value = acc.code;
    setError("");
    setTab("password");
    setBusy(true);
    submit();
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
        setError("Enter both your username and password.");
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
  wrap.querySelectorAll("[data-demo]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const acc = DEMO_ACCOUNTS.find((a) => a.username === btn.dataset.demo);
      if (acc) applyDemo(acc);
    }),
  );
  wrap
    .querySelectorAll("[data-go-setup]")
    .forEach((btn) =>
      btn.addEventListener("click", () => bus.emit("navigate", "/setup")),
    );
  wrap.querySelector("[data-toggle-pw]").addEventListener("click", () => {
    pwInput.type = pwInput.type === "password" ? "text" : "password";
  });
  wrap.querySelector("[data-forgot]").addEventListener("click", () => {
    openModal({
      title: "Password recovery",
      size: "sm",
      iconName: "key",
      body: `<p style="color:var(--muted);font-size:13.5px;line-height:1.6">Ask a workspace administrator to reset your password from the <strong>Admin console → Users</strong> tab. You can still sign in instantly with your personal access code.</p>`,
      footer: `<button class="btn btn-primary" data-close>Got it</button>`,
    });
  });
  wrap.querySelector("[data-theme-toggle]").addEventListener("click", (e) => {
    toggleTheme();
    e.currentTarget.innerHTML = icon(S.theme === "dark" ? "sun" : "moon", "sm");
  });
  pwInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      submit();
    }
  });
  codeInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      submit();
    }
  });
  codeInput.addEventListener("input", () => {
    codeInput.value = codeInput.value.replace(/[^\d]/g, "").slice(0, 12);
  });
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    submit();
  });
  setTimeout(() => (state.tab === "code" ? codeInput : userInput).focus(), 80);
}

export function renderSetup(container) {
  container.innerHTML = "";
  const saved = getServerUrl();
  const wrap = h(`<div class="setup-wrap">
    <div class="setup-card">
      <div class="row between" style="margin-bottom:2px">
        <div class="setup-icon">${icon("server", "lg")}</div>
        <button class="icon-btn" data-theme-toggle title="Toggle theme">${icon(S.theme === "dark" ? "sun" : "moon")}</button>
      </div>
      <h1>Server setup</h1>
      <p>Choose which FinancePro API this device should talk to. Leave it empty to use the same origin this page was served from — recommended.</p>
      <form class="stack" style="margin-top:20px" novalidate>
        <div class="field">
          <label for="server-url">Server address</label>
          <input class="input mono" id="server-url" inputmode="url" spellcheck="false" placeholder="${esc(window.location.origin)}" value="${esc(saved)}" />
          <span class="tiny faint">Examples: <code>https://financepro.example.com</code> · empty = same origin (<code>${esc(window.location.origin)}</code>)</span>
        </div>
        <div class="setup-result" data-result>Not tested yet.</div>
        <div class="row wrap">
          <button type="button" class="btn" data-test>${icon("activity", "sm")} Test connection</button>
          <button type="button" class="btn" data-reset>${icon("refresh", "sm")} Use same origin</button>
          <span class="spacer"></span>
          <button type="submit" class="btn btn-primary">${icon("check", "sm")} Save &amp; continue</button>
        </div>
      </form>
      <hr class="divider" />
      <div class="row between wrap">
        <span class="tiny faint">Current server: <span class="mono" data-current>${esc(saved || window.location.origin)}</span></span>
        <button type="button" class="link-btn" data-back>${icon("chevronLeft", "sm")} Back to sign in</button>
      </div>
    </div>
  </div>`);
  container.appendChild(wrap);
  const input = $("#server-url", wrap);
  const result = $("[data-result]", wrap);
  const current = $("[data-current]", wrap);

  function setResult(text, cls = "") {
    result.textContent = text;
    result.className = `setup-result ${cls}`;
  }
  async function test(url) {
    const base = normalizeServerUrl(url || window.location.origin);
    setResult("Testing…");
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
        // 401 means the API is alive and asking for credentials; 200 means already authenticated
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
  wrap
    .querySelector("[data-test]")
    .addEventListener("click", () => test(input.value.trim()));
  wrap.querySelector("[data-reset]").addEventListener("click", () => {
    input.value = "";
    current.textContent = window.location.origin;
    setResult("Using the same origin as this page.", "ok");
  });
  wrap
    .querySelector("[data-back]")
    .addEventListener("click", () =>
      bus.emit("navigate", S.token ? "/dashboard" : "/"),
    );
  wrap.querySelector("[data-theme-toggle]").addEventListener("click", (e) => {
    toggleTheme();
    e.currentTarget.innerHTML = icon(S.theme === "dark" ? "sun" : "moon");
  });
  $("form", wrap).addEventListener("submit", async (e) => {
    e.preventDefault();
    const raw = input.value.trim();
    if (raw && !/^https?:\/\//i.test(raw)) {
      setResult("Server address must start with http:// or https://", "err");
      input.focus();
      return;
    }
    const savedUrl = setServerUrl(raw);
    current.textContent = savedUrl || window.location.origin;
    setResult("Address saved. Checking connection…");
    const ok = await test(savedUrl);
    if (ok || !raw) {
      toast.success(
        "Server configured",
        savedUrl
          ? `Now using ${savedUrl}`
          : "Using the same origin as this page.",
      );
      bus.emit("server-changed");
      bus.emit("navigate", S.token ? "/dashboard" : "/");
    }
  });
  setTimeout(() => input.focus(), 60);
}
