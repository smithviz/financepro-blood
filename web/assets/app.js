// GMC FinancePro — SPA boot, router and original-aligned shell
import {
  $,
  $$,
  h,
  esc,
  icon,
  api,
  S,
  storage,
  toast,
  openModal,
  confirmDialog,
  openContextMenu,
  closeContextMenu,
  closeAllModals,
  MODULES,
  MODULE_KEYS,
  fmtMoney,
  fmtDate,
  todayISO,
  safeParse,
  initials,
  loadSessionFromStorage,
  clearSession,
  setOnline,
  applyTheme,
  toggleTheme,
  bootstrapData,
  syncPendingHistory,
  bus,
  downloadJson,
  getServerUrl,
  cacheSnapshotState,
  releaseScrollReveal,
} from "./core.js";
import { renderAuth, renderSetup } from "./views-auth.js";
import {
  renderDashboard,
  openSaveSnapshotModal,
  openSaveHistoryModal,
  openSnapshotModal,
  openHistoryModal,
  computeMetrics,
} from "./views-dashboard.js";
import { renderLedger } from "./views-ledger.js";
import { renderAdmin } from "./views-admin.js";

const appEl = $("#app");
let cleanupView = null;
let currentRoute = { name: "auth", path: "/", query: new URLSearchParams() };
let shell = null;
let freshOnce = false;
let pendingSoftRefresh = false;
let offlineRetryBusy = false;
let globalEventsBound = false;
let clockTimer = null;

const TAB_LABELS = {
  mainshop: {
    label: "POS & CASH",
    navLabel: "POS",
    icon: "grid",
    sub: "Point of sale and cash accounts",
  },
  people: {
    label: "PEOPLE MONEY",
    navLabel: "PEOPLE",
    icon: "users",
    sub: "People, creditors and payables",
  },
  bashi: {
    label: "BASHI",
    navLabel: "BASHI",
    icon: "trending",
    sub: "Capital, cash and operating float",
  },
  history: {
    label: "ARCHIVE",
    navLabel: "HISTORY",
    icon: "history",
    sub: "Saved snapshots and history entries",
  },
};

const NAV_TABS = ["mainshop", "people", "bashi", "history"];

function normalizeTab(query) {
  const raw = (query && query.get("tab")) || "mainshop";
  const norm =
    raw === "inventory" ? "mainshop" : raw === "capital" ? "bashi" : raw;
  return TAB_LABELS[norm] ? norm : "mainshop";
}

function parseRoute() {
  const path = window.location.pathname.replace(/\/+$/, "") || "/";
  const query = new URLSearchParams(window.location.search);
  if (path === "/setup") return { name: "setup", path, query };
  if (!S.token) return { name: "auth", path, query };
  if (path === "/" || path === "/dashboard")
    return { name: "dashboard", path, query };
  if (path === "/admin") return { name: "admin", path, query };
  const parts = path
    .split("/")
    .filter(Boolean)
    .map((p) => {
      try {
        return decodeURIComponent(p);
      } catch {
        return p;
      }
    });
  if (parts.length === 2 && MODULES[parts[0]]) {
    return {
      name: "ledger",
      path,
      query,
      module: parts[0],
      entityKey: parts[1],
    };
  }
  return { name: "notfound", path, query };
}

function navigate(path, { replace = false } = {}) {
  if (!path) return;
  closeContextMenu();
  const url = new URL(path, window.location.origin);
  const next = url.pathname + url.search;
  const cur = window.location.pathname + window.location.search;
  if (replace) {
    try {
      history.replaceState({}, "", next);
    } catch {}
  } else if (cur !== next) {
    history.pushState({}, "", next);
  }
  renderRoute();
}

// ── data stamp / refresh helpers ──────────────────────────────────────────
function dataStamp() {
  const a = S.audit || {};
  const brief = (list) =>
    (list || []).map((x) => `${x.id}:${x.amount}:${x.name}`).join("|");
  return [
    a.updated_at,
    a.current_total,
    brief(a.mainshop),
    brief(a.people),
    brief(a.bashi),
    (S.snapshots || []).length,
    (S.history || []).length,
    (S.entities || []).length,
  ].join("~");
}

function softRefresh() {
  if (!S.token) return;
  if (document.querySelector(".modal-backdrop")) {
    pendingSoftRefresh = true;
    return;
  }
  const active = document.activeElement;
  if (
    active &&
    /INPUT|TEXTAREA|SELECT/.test(active.tagName) &&
    shell?.main?.contains(active)
  ) {
    return;
  }
  const y = window.scrollY;
  if (currentRoute.name === "dashboard") {
    const tab = normalizeTab(currentRoute.query);
    try {
      sessionStorage.setItem(`scroll:dashboard:${tab}`, String(y));
    } catch {}
  }
  renderRoute({ scroll: false });
  if (currentRoute.name !== "dashboard")
    requestAnimationFrame(() => window.scrollTo(0, y));
}

async function ensureFreshData() {
  if (!S.token || freshOnce) return;
  freshOnce = true;
  if (S.user && S.user.user_type === "admin") {
    paintChrome();
    return;
  }
  const before = dataStamp();
  await bootstrapData({ quiet: true });
  if (S.pending && S.pending.length) {
    syncPendingHistory().catch(() => {});
  }
  paintChrome();
  if (dataStamp() !== before) softRefresh();
}

async function retryConnection() {
  if (offlineRetryBusy) return;
  if (S.user && S.user.user_type === "admin") {
    const res = await api("/api/admin/overview/", { silent: true });
    const wasOffline = !S.online;
    S.online = !res.networkError;
    paintChrome();
    if (S.online && wasOffline)
      toast.success("Back online", "Admin console connected.");
    return;
  }
  offlineRetryBusy = true;
  const before = dataStamp();
  const wasOffline = !S.online;
  await bootstrapData({ quiet: true });
  if (S.pending && S.pending.length) await syncPendingHistory().catch(() => {});
  offlineRetryBusy = false;
  paintChrome();
  if (S.online) {
    if (wasOffline)
      toast.success("Back online", "Workspace synced with the server.");
    if (dataStamp() !== before) softRefresh();
  } else if (wasOffline) {
    toast.warning(
      "Still offline",
      "The server is still unreachable. Try again shortly.",
    );
  }
}

// ── clock ────────────────────────────────────────────────────────────────
function clockText() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  const dateOnly = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  return `${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()} · ${dateOnly} ${time}`;
}
function startClock() {
  if (clockTimer) return;
  const paint = () => {
    $$("[data-clock]").forEach((el) => {
      el.textContent = clockText();
    });
  };
  paint();
  clockTimer = setInterval(paint, 1000);
}

// ── shell painting ────────────────────────────────────────────────────────
function ensureShell() {
  if (shell) return shell;
  appEl.innerHTML = `<div class="fp-shell">
    <header class="fp-header" id="fp-header"></header>
    <div class="fp-statusbar" id="fp-statusbar"></div>
    <div id="offline-slot"></div>
    <main id="view" class="fp-view"></main>
    <nav class="fp-tabbar" id="fp-tabbar" aria-label="Sections"></nav>
  </div>`;
  shell = {
    root: $(".fp-shell", appEl),
    header: $("#fp-header", appEl),
    statusbar: $("#fp-statusbar", appEl),
    offlineSlot: $("#offline-slot", appEl),
    main: $("#view", appEl),
    tabbar: $("#fp-tabbar", appEl),
  };
  startClock();
  paintChrome();
  return shell;
}

function paintChrome() {
  if (!shell) return;
  shell.root.dataset.route = currentRoute.name;
  paintHeader();
  paintStatusbar();
  paintTabbar();
  paintOffline();
}

function paintHeader() {
  if (!shell) return;
  const user = S.user || {};
  const isAdmin = user.user_type === "admin";
  const role = isAdmin ? "ADMIN" : "AUDITOR";
  shell.header.innerHTML = `<div class="fp-header-inner">
    <div class="fp-brand">
      <button class="fp-brand-orb" data-home aria-label="GMC FinancePro home"><span>G</span></button>
      <div class="fp-brand-text">
        <button class="fp-brand-title" data-home>GMC <em>${isAdmin ? "ADMIN" : "PRO"}</em></button>
        <button class="fp-brand-sub" data-account title="Open account menu">
          <span class="fp-brand-role">${role}</span>
          <span class="fp-brand-sep">|</span>
          <span class="fp-brand-user">${esc(String(user.username || "guest").toUpperCase())}</span>
        </button>
      </div>
    </div>
    <div class="fp-header-actions">
      <button class="fp-hbtn" data-theme-toggle title="Toggle ${S.theme === "dark" ? "light" : "dark"} theme" aria-label="Toggle theme">${icon(S.theme === "dark" ? "sun" : "moon", "sm")}</button>
      ${!isAdmin ? `<button class="fp-save-btn" data-save-btn title="Save archive snapshot">${icon("save", "sm")}<span>Save</span></button>` : ""}
      <button class="fp-hbtn" data-setup title="Settings" aria-label="Settings">${icon("settings", "sm")}</button>
      <button class="fp-hbtn danger" data-logout title="Sign out" aria-label="Sign out">${icon("logout", "sm")}</button>
    </div>
  </div>`;
  const home = isAdmin
    ? "/admin"
    : "/dashboard?tab=" + normalizeTab(currentRoute.query);
  $$("[data-home]", shell.header).forEach((b) =>
    b.addEventListener("click", () =>
      navigate(isAdmin ? "/admin" : "/dashboard"),
    ),
  );
  $("[data-account]", shell.header)?.addEventListener("click", (e) => {
    e.stopPropagation();
    const r = e.currentTarget.getBoundingClientRect();
    openProfileMenu(r.left, r.bottom + 8);
  });
  $("[data-theme-toggle]", shell.header)?.addEventListener("click", () =>
    toggleTheme(),
  );
  $("[data-save-btn]", shell.header)?.addEventListener("click", () =>
    openSaveSnapshotModal(() => {
      paintChrome();
      if (currentRoute.name === "dashboard") softRefresh();
    }),
  );
  $("[data-setup]", shell.header)?.addEventListener("click", () =>
    navigate("/setup"),
  );
  $("[data-logout]", shell.header)?.addEventListener("click", logout);
}

function paintStatusbar() {
  if (!shell) return;
  shell.statusbar.innerHTML = `<div class="fp-status-inner">
    <span class="fp-net ${S.online ? "online" : "offline"}">
      <span class="fp-net-dot ${S.online ? "pulse" : ""}"></span>
      ${S.online ? "Online" : "Offline"}
    </span>
    <span class="fp-clock" data-clock></span>
  </div>`;
  startClock();
}

function paintTabbar() {
  if (!shell) return;
  const user = S.user || {};
  const isAdmin = user.user_type === "admin";
  if (isAdmin) {
    shell.tabbar.innerHTML = "";
    shell.tabbar.classList.add("hidden");
    return;
  }
  shell.tabbar.classList.remove("hidden");
  const route = currentRoute;
  const isDash = route.name === "dashboard";
  const tab = normalizeTab(route.query);
  shell.tabbar.innerHTML = `<div class="fp-tabbar-inner">
    ${NAV_TABS.map((key) => {
      const meta = TAB_LABELS[key];
      const active =
        (isDash && tab === key) ||
        (route.name === "ledger" && key === route.module);
      return `<button class="fp-tab-item ${active ? "active" : ""}" data-nav="/dashboard?tab=${key}" aria-label="${esc(meta.label)}" aria-current="${active ? "page" : "false"}">
        <span class="fp-tab-ico">${icon(meta.icon, "sm")}</span>
        <span class="fp-tab-label">${esc(meta.navLabel)}</span>
      </button>`;
    }).join("")}
  </div>`;
  $$("[data-nav]", shell.tabbar).forEach((el) =>
    el.addEventListener("click", () => navigate(el.dataset.nav)),
  );
}

function paintOffline() {
  if (!shell) return;
  if (S.online) {
    shell.offlineSlot.innerHTML = "";
    return;
  }
  shell.offlineSlot.innerHTML = `<div class="fp-offline-bar">
    ${icon("wifiOff", "sm")}
    <span style="flex:1;min-width:0">Working offline — showing cached data. Changes sync when the connection returns.</span>
    <button class="btn btn-sm" data-retry>${icon("refresh", "sm")} Retry</button>
  </div>`;
  $("[data-retry]", shell.offlineSlot)?.addEventListener(
    "click",
    retryConnection,
  );
}

// ── logout / session expiry ───────────────────────────────────────────────
function logout() {
  closeAllModals();
  closeContextMenu();
  clearSession();
  freshOnce = false;
  toast.info("Signed out", "See you next time.");
  navigate("/", { replace: true });
}

function onAuthExpired() {
  if (!S.token) return;
  clearSession();
  freshOnce = false;
  closeAllModals();
  toast.warning("Session expired", "Please sign in again to continue.");
  navigate("/", { replace: true });
}

// ── route rendering ───────────────────────────────────────────────────────
function renderRoute({ scroll = true } = {}) {
  const prevRoute = currentRoute;
  let route = parseRoute();
  if (
    S.token &&
    S.user &&
    S.user.user_type === "admin" &&
    (route.name === "dashboard" || route.name === "ledger")
  ) {
    try {
      history.replaceState({}, "", "/admin");
    } catch {}
    route = { name: "admin", path: "/admin", query: new URLSearchParams() };
  }
  currentRoute = route;
  if (
    prevRoute.name === "auth" ||
    prevRoute.name === "setup" ||
    route.name === "auth" ||
    route.name === "setup" ||
    route.name !== "dashboard"
  ) {
    if (route.name === "dashboard") {
      try {
        sessionStorage.removeItem(
          `scroll:dashboard:${normalizeTab(route.query)}`,
        );
      } catch {}
      window.scrollTo(0, 0);
    } else {
      window.scrollTo(0, 0);
    }
  }
  closeContextMenu();
  if (typeof cleanupView === "function") {
    try {
      cleanupView();
    } catch (e) {
      console.error(e);
    }
  }
  cleanupView = null;
  if (shell && shell.main) releaseScrollReveal(shell.main);

  if (route.name === "auth" || route.name === "setup") {
    shell = null;
    if (route.name === "auth") renderAuth(appEl);
    else renderSetup(appEl);
    return;
  }

  ensureShell();
  paintChrome();

  if (route.name === "notfound") {
    shell.main.innerHTML = `<div class="fp-page page-enter"><div class="panel panel-pad"><div class="empty">
        <div class="empty-ico">${icon("alert", "lg")}</div>
        <div><strong>404 — nothing here</strong><br/><span class="small">The page “${esc(route.path)}” is not part of this workspace.</span></div>
        <button class="btn btn-primary" data-go-home>${icon("chevronLeft", "sm")} Back to dashboard</button>
      </div></div></div>`;
    $("[data-go-home]", shell.main)?.addEventListener("click", () =>
      navigate("/dashboard"),
    );
  } else if (route.name === "dashboard") {
    cleanupView = renderDashboard(shell.main, {
      query: route.query,
      navigate,
      onQueryChange: (tab) => {
        currentRoute = {
          ...currentRoute,
          query: new URLSearchParams(`tab=${tab}`),
        };
        paintTabbar();
      },
    });
  } else if (route.name === "admin") {
    cleanupView = renderAdmin(shell.main, {
      query: route.query,
      navigate,
      onQueryChange: () => {
        paintChrome();
      },
    });
  } else if (route.name === "ledger") {
    cleanupView = renderLedger(shell.main, {
      module: route.module,
      entityKey: route.entityKey,
      navigate,
    });
  }

  if (scroll && route.name !== "dashboard") window.scrollTo(0, 0);
  if (S.token) ensureFreshData();
}

// ── actions shared by shell + account menu ────────────────────────────────
async function runManualSync() {
  const res = await syncPendingHistory({ manual: true });
  const before = dataStamp();
  await bootstrapData({ quiet: true }).catch(() => {});
  paintChrome();
  if (dataStamp() !== before) softRefresh();
  if (res && res.ok && !res.synced && currentRoute.name === "dashboard") {
    toast.success("Synced", "Workspace is up to date.");
  }
}

async function createBackupQuick() {
  const res = await api("/api/backup/create/", {
    method: "POST",
    body: { backup_type: "manual" },
  });
  if (res.ok)
    toast.success(
      "Backup created",
      `Server backup #${res.data?.id ?? ""} · ${fmtMoney(res.data?.current_total ?? 0)}`,
    );
  else
    toast.error(
      "Backup failed",
      res.networkError
        ? "Server unreachable."
        : res.error || "Could not create backup",
    );
}

function exportWorkspace() {
  const m = computeMetrics(S.audit);
  const a = S.audit || {};
  const doc = {
    exported_at: new Date().toISOString(),
    user_id: S.user?.id || a.user_id || 0,
    username: S.user?.username || "",
    audit: {
      user_id: a.user_id || S.user?.id || 0,
      mainshop: JSON.stringify(a.mainshop || []),
      people: JSON.stringify(a.people || []),
      bashi: JSON.stringify(a.bashi || []),
      liquidity: m.current,
      current_total: m.current,
      previous_amount: a.previous_amount,
      starting_balance: a.starting_balance,
      labels: JSON.stringify(a.labels || {}),
      timestamps: JSON.stringify(a.timestamps || {}),
      updated_at: a.updated_at || "",
    },
    snapshots: (S.snapshots || []).map((s) => ({
      ...s,
      data: typeof s.data === "string" ? safeParse(s.data, {}) : s.data,
    })),
    history: (S.history || []).map((e) => ({
      ...e,
      data: typeof e.data === "string" ? safeParse(e.data, {}) : e.data,
      ledger: typeof e.ledger === "string" ? safeParse(e.ledger, {}) : e.ledger,
    })),
    entities: S.entities || [],
    pending_history_sync: S.pending || [],
  };
  downloadJson(
    `financepro-${S.user?.username || "user"}-${todayISO()}.json`,
    doc,
  );
  toast.success("Export ready", "Workspace JSON downloaded.");
}

import { exportUserData, importUserData } from "./views-dashboard.js";

// ── account menu + modals ─────────────────────────────────────────────────
function openProfileMenu(x, y) {
  const u = S.user || {};
  const isAdmin = u.user_type === "admin";
  const snapOpts = () => {
    paintChrome();
    if (currentRoute.name === "dashboard") softRefresh();
  };
  const items = isAdmin
    ? [
        {
          label: `${u.username || "Account"} · admin`,
          icon: "user",
          onClick: openAccountModal,
        },
        {
          label: "Change password",
          icon: "lock",
          onClick: openChangePasswordModal,
        },
        { separator: true },
        {
          label: "Admin console",
          icon: "shield",
          onClick: () => navigate("/admin"),
        },
        {
          label: "Manage users",
          icon: "users",
          onClick: () => navigate("/admin?tab=users"),
        },
        {
          label: "Server setup",
          icon: "server",
          onClick: () => navigate("/setup"),
        },
        { separator: true },
        { label: "Sign out", icon: "logout", danger: true, onClick: logout },
      ]
    : [
        {
          label: `${u.username || "Account"} · ${u.user_type || "user"}`,
          icon: "user",
          onClick: openAccountModal,
        },
        {
          label: "Change password",
          icon: "lock",
          onClick: openChangePasswordModal,
        },
        { separator: true },
        {
          label: "Save snapshot",
          icon: "archive",
          onClick: () => openSaveSnapshotModal(snapOpts),
        },
        {
          label: "Save history entry",
          icon: "history",
          onClick: () => openSaveHistoryModal(snapOpts),
        },
        { label: "Sync now", icon: "refresh", onClick: runManualSync },
        {
          label: "Server backups",
          icon: "database",
          onClick: openBackupsQuick,
        },
        { label: "Export data", icon: "download", onClick: exportWorkspace },
        {
          label: "Import data",
          icon: "upload",
          onClick: () => importUserData(() => snapOpts())(),
        },
        {
          label: "Server setup",
          icon: "server",
          onClick: () => navigate("/setup"),
        },
        { separator: true },
        { label: "Sign out", icon: "logout", danger: true, onClick: logout },
      ];
  openContextMenu(x, y, items);
}

async function openBackupsQuick() {
  const mod = await import("./views-dashboard.js");
  if (mod.openBackupsPanel) mod.openBackupsPanel();
}

function openAccountModal() {
  const u = S.user || {};
  const isAdmin = u.user_type === "admin";
  const m = isAdmin ? null : computeMetrics(S.audit);
  const ctrl = openModal({
    title: "Account",
    iconName: "user",
    size: "sm",
    body: `<div class="row gap-sm" style="margin-bottom:14px">
        <div class="avatar" style="width:48px;height:48px;border-radius:15px;font-size:18px">${esc(initials(u.username || "G"))}</div>
        <div style="min-width:0">
          <div class="strong">${esc(u.username || "")} <span class="chip accent tiny">${esc(u.user_type || "user")}</span></div>
          <div class="tiny faint">User #${esc(String(u.id ?? "—"))} · ${esc(getServerUrl() || window.location.origin)}</div>
        </div>
      </div>
      <div class="snap-section">
        <div class="row between"><span class="muted small">Access code</span><span class="row gap-sm"><code class="mono">${esc(u.access_code || "—")}</code></span></div>
        <div class="row between"><span class="muted small">Joined</span><span class="small">${esc(u.created_at ? fmtDate(u.created_at, true) : "—")}</span></div>
        <div class="row between"><span class="muted small">Last login</span><span class="small">${esc(u.last_login ? fmtDate(u.last_login, true) : "—")}</span></div>
        ${
          isAdmin
            ? `<div class="row between"><span class="muted small">Workspace</span><span class="chip accent tiny">Management only</span></div>
               <div class="row between"><span class="muted small">Scope</span><span class="small">User administration — no personal data</span></div>`
            : `<div class="row between"><span class="muted small">Net worth</span><span class="mono strong">${fmtMoney(m.current)}</span></div>`
        }
        <div class="row between"><span class="muted small">Server</span><span class="mono tiny">${esc(getServerUrl() || window.location.origin)}</span></div>
      </div>`,
    footer: `<button class="btn" data-copy-code>${icon("copy", "sm")} Copy code</button>
      <button class="btn" data-change-pw>${icon("lock", "sm")} Change password</button>
      <button class="btn btn-primary" data-close>Done</button>`,
  });
  $("[data-copy-code]", ctrl.footer).addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(u.access_code || "");
      toast.success("Copied", "Access code copied to clipboard.");
    } catch {
      toast.info(
        "Access code",
        `${u.username || "user"}: ${u.access_code || "—"}`,
      );
    }
  });
  $("[data-change-pw]", ctrl.footer).addEventListener("click", () => {
    ctrl.close();
    openChangePasswordModal();
  });
}

function openChangePasswordModal() {
  const body = h(`<form class="stack" id="pw-form" novalidate>
    <div class="field"><label for="pw-old">Current password</label><input class="input" id="pw-old" type="password" autocomplete="current-password" /></div>
    <div class="field"><label for="pw-new">New password</label><input class="input" id="pw-new" type="password" autocomplete="new-password" placeholder="At least 6 characters" /></div>
    <div class="field"><label for="pw-new2">Confirm new password</label><input class="input" id="pw-new2" type="password" autocomplete="new-password" /></div>
    <div class="setup-result" data-pw-msg></div>
  </form>`);
  const ctrl = openModal({
    title: "Change password",
    iconName: "lock",
    size: "sm",
    body,
    initialFocus: "#pw-old",
    footer: `<button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="pw-save">${icon("check", "sm")} Update password</button>`,
  });
  const msg = $("[data-pw-msg]", body);
  function fail(t) {
    msg.textContent = t;
    msg.className = "setup-result err";
  }
  async function save() {
    const oldPw = $("#pw-old", body).value;
    const p1 = $("#pw-new", body).value;
    const p2 = $("#pw-new2", body).value;
    if (!oldPw) {
      fail("Enter your current password.");
      return;
    }
    if (p1.length < 6) {
      fail("New password must be at least 6 characters.");
      return;
    }
    if (p1 !== p2) {
      fail("New passwords do not match.");
      return;
    }
    if (p1 === oldPw) {
      fail("Choose a new password different from the current one.");
      return;
    }
    const btn = $("#pw-save", ctrl.footer);
    btn.disabled = true;
    const res = await api("/api/password/change/", {
      method: "POST",
      body: { old_password: oldPw, current_password: oldPw, new_password: p1 },
      silent: true,
    });
    btn.disabled = false;
    if (!res.ok) {
      fail(
        res.networkError
          ? "Server unreachable."
          : res.error || "Could not change password.",
      );
      return;
    }
    ctrl.close();
    toast.success(
      "Password updated",
      "Use your new password next time you sign in.",
    );
  }
  $("#pw-save", ctrl.footer).addEventListener("click", save);
  body.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      save();
    }
  });
}

// ── ripple motion ─────────────────────────────────────────────────────────
function bindRipple() {
  const selector =
    ".btn, .fp-save-btn, .fp-hbtn, .fp-tab-item, .fp-card, .fp-kpi, .fp-add, .auth-submit, .fp-brand-orb";
  document.addEventListener("pointerdown", (e) => {
    const el = e.target.closest?.(selector);
    if (!el) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const ripple = document.createElement("span");
    ripple.className = "fp-ripple";
    const size = Math.max(r.width, r.height) * 1.1;
    ripple.style.width = ripple.style.height = `${size}px`;
    ripple.style.left = `${e.clientX - r.left - size / 2}px`;
    ripple.style.top = `${e.clientY - r.top - size / 2}px`;
    if (getComputedStyle(el).position === "static")
      el.style.position = "relative";
    el.appendChild(ripple);
    setTimeout(() => ripple.remove(), 620);
  });
}

// ── global events + boot ──────────────────────────────────────────────────
function bindGlobalEvents() {
  if (globalEventsBound) return;
  globalEventsBound = true;
  bindRipple();
  window.addEventListener("popstate", () => renderRoute());
  window.addEventListener("online", () => {
    setOnline(true);
    if (S.token) retryConnection();
    else paintChrome();
  });
  window.addEventListener("offline", () => {
    setOnline(false);
    paintChrome();
  });
  document.addEventListener("keydown", (e) => {
    const target = e.target || {};
    const typing =
      /INPUT|TEXTAREA|SELECT/.test(target.tagName || "") ||
      target.isContentEditable;
    // Ctrl/Cmd+S saves an archive snapshot on the dashboard
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
      if (!S.token || typing) return;
      if (S.user && S.user.user_type === "admin") return;
      e.preventDefault();
      openSaveSnapshotModal(() => {
        paintChrome();
        if (currentRoute.name === "dashboard") softRefresh();
      });
    }
  });

  bus.on("navigate", (path) => navigate(path));
  bus.on("authed", () => {
    freshOnce = false;
    const isAdmin = S.user && S.user.user_type === "admin";
    navigate(isAdmin ? "/admin" : "/dashboard", { replace: true });
    ensureFreshData();
    if (!isAdmin && S.pending && S.pending.length)
      syncPendingHistory().catch(() => {});
  });
  bus.on("auth-expired", onAuthExpired);
  bus.on("server-changed", () => {
    freshOnce = false;
    if (S.token) ensureFreshData();
  });
  bus.on("online", () => {
    if (shell) paintChrome();
  });
  bus.on("theme", () => {
    if (shell) paintHeader();
  });
  bus.on("audit", () => {
    if (shell) paintHeader();
  });
  bus.on("entities", () => {});
  bus.on("snapshots", () => {
    if (shell) paintTabbar();
  });
  bus.on("history", () => {
    if (shell) paintTabbar();
  });
  bus.on("pending", () => {});
  bus.on("data-changed", () => {
    if (shell) paintChrome();
  });
  bus.on("modal-closed", () => {
    if (pendingSoftRefresh) {
      pendingSoftRefresh = false;
      softRefresh();
    }
  });
  setInterval(() => {
    if (!S.token || S.online || offlineRetryBusy || document.hidden) return;
    retryConnection();
  }, 20000);
}

function boot() {
  loadSessionFromStorage();
  applyTheme(S.theme);
  if (typeof navigator !== "undefined" && navigator.onLine === false)
    S.online = false;
  bindGlobalEvents();
  if (S.token && window.location.pathname === "/") {
    const home =
      S.user && S.user.user_type === "admin" ? "/admin" : "/dashboard";
    try {
      history.replaceState({}, "", home + (window.location.search || ""));
    } catch {}
  }
  renderRoute();
}

boot();
