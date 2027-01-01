// GMC FinancePro — Aurora Ledger SPA boot, router and shell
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
  fmtSigned,
  fmtDate,
  timeAgo,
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
  normalizeAudit,
  isPinned,
  pinnedList,
  togglePinned,
  findItem,
  cacheSnapshotState,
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
let paletteApi = null;
let freshOnce = false;
let pendingSoftRefresh = false;
let offlineRetryBusy = false;
let globalEventsBound = false;

const TAB_LABELS = {
  mainshop: {
    label: "Inventory",
    icon: "wallet",
    sub: "Stock, showroom inventory and stock value",
  },
  people: {
    label: "People",
    icon: "users",
    sub: "Payables, suppliers and people balances",
  },
  bashi: {
    label: "Capital",
    icon: "trending",
    sub: "Operating capital, cash and investments",
  },
  history: {
    label: "History",
    icon: "history",
    sub: "Archive snapshots and saved history entries",
  },
};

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
  closePalette();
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

function closePalette() {
  if (paletteApi) paletteApi.close();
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
  if (document.querySelector(".modal-backdrop, .cmd-backdrop")) {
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

// ── shell painting ────────────────────────────────────────────────────────
function ensureShell() {
  if (shell) return shell;
  appEl.innerHTML = `<div class="shell">
    <aside class="sidebar" aria-label="Primary navigation"></aside>
    <div class="main">
      <header class="topbar"></header>
      <div id="offline-slot"></div>
      <main id="view"></main>
    </div>
    <nav class="mobile-dock" aria-label="Mobile navigation"></nav>
  </div>`;
  shell = {
    root: $(".shell", appEl),
    sidebar: $(".sidebar", appEl),
    topbar: $(".topbar", appEl),
    offlineSlot: $("#offline-slot", appEl),
    main: $("#view", appEl),
    dock: $(".mobile-dock", appEl),
  };
  paintSidebar();
  paintTopbar(currentRoute);
  paintDock();
  paintOffline();
  return shell;
}

function paintChrome() {
  if (!shell) return;
  paintSidebar();
  paintTopbar(currentRoute);
  paintDock();
  paintOffline();
}

function paintSidebar() {
  if (!shell) return;
  const user = S.user || {};
  const isAdmin = user.user_type === "admin";
  const route = currentRoute;
  const tab = normalizeTab(route.query);
  const dashActive = route.name === "dashboard" && tab !== "history";
  const historyActive = route.name === "dashboard" && tab === "history";
  const adminActive = route.name === "admin";
  const adminTab = (route.query && route.query.get("tab")) || "overview";

  const profileFooter = `<div class="sidebar-foot">
      <button class="profile-card" data-profile title="Open account menu" style="width:100%;text-align:left">
        <div class="avatar">${esc(initials(user.username || "G"))}</div>
        <div style="min-width:0;flex:1">
          <div class="profile-name" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(user.username || "Guest")}</div>
          <div class="profile-role">${esc(user.user_type || "user")}${isAdmin ? " · management only" : ""}${S.online ? "" : " · offline"}</div>
        </div>
        ${icon("chevronRight", "sm")}
      </button>
      <div class="side-actions">
        <button class="icon-btn" data-theme-toggle title="Toggle ${S.theme === "dark" ? "light" : "dark"} theme" aria-label="Toggle theme">${icon(S.theme === "dark" ? "sun" : "moon", "sm")}</button>
        <button class="icon-btn" data-setup-link title="Server setup" aria-label="Server setup">${icon("server", "sm")}</button>
        <button class="icon-btn" data-logout title="Sign out" aria-label="Sign out">${icon("logout", "sm")}</button>
      </div>
    </div>`;

  if (isAdmin) {
    const adminLinks = [
      ["overview", "Overview", "grid"],
      ["users", "Users", "users"],
      ["snapshots", "Snapshots", "archive"],
      ["data", "Import / Export", "database"],
      ["backups", "Backups", "save"],
      ["config", "Config", "settings"],
      ["activity", "Activity", "activity"],
    ];
    shell.sidebar.innerHTML = `
      <div class="brand" role="button" tabindex="0" data-nav="/admin" title="Go to admin console" aria-label="GMC FinancePro admin home">
        <div class="brand-orb"><span>G</span></div>
        <div style="min-width:0">
          <div class="brand-name">GMC FinancePro</div>
          <div class="brand-tag">Admin · Aurora Ledger</div>
        </div>
      </div>
      <div>
        <div class="nav-label">Administration</div>
        <div class="nav-list" style="margin-top:8px">
          <button class="nav-item ${adminActive && adminTab === "overview" ? "active" : ""}" data-nav="/admin">${icon("shield", "sm")} Admin console</button>
          <button class="nav-item ${adminActive && adminTab === "users" ? "active" : ""}" data-nav="/admin?tab=users">${icon("users", "sm")} Users</button>
          <button class="nav-item ${adminActive && adminTab === "snapshots" ? "active" : ""}" data-nav="/admin?tab=snapshots">${icon("archive", "sm")} Snapshots</button>
        </div>
      </div>
      <div class="sidebar-mini" style="overflow-y:auto;max-height:40vh">
        <div class="nav-label" style="padding:0 12px 6px">Console sections</div>
        <div class="nav-list" style="gap:2px">
          ${adminLinks
            .slice(3)
            .map(
              ([key, label, ico]) =>
                `<button class="nav-item ${adminActive && adminTab === key ? "active" : ""}" data-nav="/admin?tab=${key}" style="padding:9px 12px">${icon(ico, "sm")} ${esc(label)}</button>`,
            )
            .join("")}
          <div class="divider" style="margin:8px 8px"></div>
          <p class="tiny faint" style="padding:2px 12px 4px;margin:0;line-height:1.5">Admin accounts manage users and have no personal dashboard, snapshots or ledger workspace.</p>
        </div>
      </div>
      ${profileFooter}`;
  } else {
    const m = computeMetrics(S.audit);
    const snapCount = (S.snapshots || []).length + (S.history || []).length;
    const moduleRows = MODULE_KEYS.map((mod) => {
      const meta = MODULES[mod];
      const items = (S.audit && S.audit[mod]) || [];
      return `<button class="mini-item" data-nav="/dashboard?tab=${mod}" title="${esc(meta.label)} — ${items.length} items">
      <span class="mini-ico ${mod}">${icon(meta.icon, "sm")}</span>
      <span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(meta.label)} <span class="faint tiny">· ${items.length}</span></span>
      <span class="mini-val">${fmtMoney(m[mod], { compact: true })}</span>
    </button>`;
    }).join("");
    const allItems = [];
    for (const mod of MODULE_KEYS) {
      for (const it of (S.audit && S.audit[mod]) || []) {
        allItems.push({ mod, it, pinned: isPinned(mod, it.id) || !!it.pinned });
      }
    }
    allItems.sort(
      (a, b) =>
        Number(b.pinned) - Number(a.pinned) ||
        Math.abs(Number(b.it.amount) || 0) - Math.abs(Number(a.it.amount) || 0),
    );
    const quick = allItems.slice(0, 4);
    const itemRows = quick
      .map(
        ({
          mod,
          it,
          pinned,
        }) => `<button class="mini-item" data-nav="/${mod}/${encodeURIComponent(it.id)}" title="${esc(it.name)} — ${fmtMoney(it.amount)}">
      <span class="mini-ico ${mod}">${esc(
        String(it.name || "?")
          .slice(0, 1)
          .toUpperCase(),
      )}</span>
      <span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${pinned ? icon("pin", "sm") : ""} ${esc(it.name)}</span>
      <span class="mini-val">${fmtMoney(it.amount, { compact: true })}</span>
    </button>`,
      )
      .join("");
    shell.sidebar.innerHTML = `
    <div class="brand" role="button" tabindex="0" data-nav="/dashboard" title="Go to dashboard" aria-label="GMC FinancePro home">
      <div class="brand-orb"><span>G</span></div>
      <div style="min-width:0">
        <div class="brand-name">GMC FinancePro</div>
        <div class="brand-tag">Aurora Ledger</div>
      </div>
    </div>
    <div>
      <div class="nav-label">Workspace</div>
      <div class="nav-list" style="margin-top:8px">
        <button class="nav-item ${dashActive ? "active" : ""}" data-nav="/dashboard">${icon("grid", "sm")} Dashboard</button>
        <button class="nav-item ${historyActive ? "active" : ""}" data-nav="/dashboard?tab=history">${icon("history", "sm")} History <span class="nav-badge">${snapCount}</span></button>
      </div>
    </div>
    <div class="sidebar-mini" style="overflow-y:auto;max-height:32vh">
      <div class="nav-label" style="padding:0 12px 6px">Bases &amp; quick ledgers</div>
      <div class="nav-list" style="gap:2px">
        ${moduleRows}
        ${itemRows ? `<div class="divider" style="margin:6px 8px"></div>${itemRows}` : ""}
      </div>
    </div>
    ${profileFooter}`;
  }

  $$("[data-nav]", shell.sidebar).forEach((el) => {
    el.addEventListener("click", (e) => {
      e.preventDefault();
      navigate(el.dataset.nav);
    });
  });
  const homePath = isAdmin ? "/admin" : "/dashboard";
  const brand = $(".brand", shell.sidebar);
  brand?.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      navigate(homePath);
    }
  });
  $$("[data-theme-toggle]", shell.sidebar).forEach((b) =>
    b.addEventListener("click", () => toggleTheme()),
  );
  $$("[data-setup-link]", shell.sidebar).forEach((b) =>
    b.addEventListener("click", () => navigate("/setup")),
  );
  $$("[data-logout]", shell.sidebar).forEach((b) =>
    b.addEventListener("click", logout),
  );
  $$("[data-profile]", shell.sidebar).forEach((b) =>
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      const r = b.getBoundingClientRect();
      openProfileMenu(r.left, r.top - 6);
    }),
  );
}

function topbarMeta(route) {
  const user = S.user || {};
  if (route.name === "dashboard") {
    const tab = normalizeTab(route.query);
    if (tab === "mainshop") {
      const m = computeMetrics(S.audit);
      return {
        title: "Dashboard",
        icon: "grid",
        sub: `Welcome back, ${user.username || "there"} · Net worth ${fmtMoney(m.current)}`,
      };
    }
    const meta = TAB_LABELS[tab];
    return { title: meta.label, icon: meta.icon, sub: meta.sub };
  }
  if (route.name === "admin") {
    return {
      title: "Admin console",
      icon: "shield",
      sub: "Users, archives, portability, backups and system config",
    };
  }
  if (route.name === "ledger") {
    const meta = MODULES[route.module] || { label: "Ledger", icon: "layers" };
    const item = findItem(route.module, route.entityKey);
    return {
      title: item ? item.name : route.entityKey,
      icon: meta.icon || "layers",
      sub: `${meta.label} ledger · ${route.entityKey}`,
    };
  }
  if (route.name === "notfound")
    return {
      title: "Page not found",
      icon: "alert",
      sub: "That route does not exist in this workspace",
    };
  return { title: "GMC FinancePro", icon: "sparkles", sub: "Aurora Ledger" };
}

function paintTopbar(route = currentRoute) {
  if (!shell) return;
  const user = S.user || {};
  const isAdmin = user.user_type === "admin";
  const meta = topbarMeta(route);
  shell.topbar.innerHTML = `
    <div style="min-width:0;flex:1">
      <div class="topbar-title">${icon(meta.icon, "sm")} <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(meta.title)}</span></div>
      <div class="topbar-sub">${esc(meta.sub)}</div>
    </div>
    <div class="topbar-actions">
      <button class="search-btn" data-open-palette aria-label="Open command palette" title="Search or jump (Ctrl/⌘ K)">${icon("search", "sm")}<span>${isAdmin ? "Search admin…" : "Search or jump…"}</span><span class="kbd">⌘K</span></button>
      <span class="status-pill ${S.online ? "live" : "offline"}" title="${S.online ? "Connected to server" : "Offline — showing cached data"}"><span class="dot ${S.online ? "pulse" : ""}"></span>${S.online ? "Online" : "Offline"}</span>
      <button class="icon-btn" data-theme-toggle title="Toggle ${S.theme === "dark" ? "light" : "dark"} theme" aria-label="Toggle theme">${icon(S.theme === "dark" ? "sun" : "moon", "sm")}</button>
      ${isAdmin ? `<button class="icon-btn" data-admin-link title="Admin console" aria-label="Admin console" style="${route.name === "admin" ? "color:var(--accent)" : ""}">${icon("shield", "sm")}</button>` : ""}
      <button class="avatar" data-profile title="Account menu" aria-label="Account menu" style="border:0;cursor:pointer;padding:0">${esc(initials(user.username || "G"))}</button>
    </div>`;
  $("[data-open-palette]", shell.topbar)?.addEventListener(
    "click",
    openPalette,
  );
  $$("[data-theme-toggle]", shell.topbar).forEach((b) =>
    b.addEventListener("click", () => toggleTheme()),
  );
  $("[data-admin-link]", shell.topbar)?.addEventListener("click", () =>
    navigate("/admin"),
  );
  $("[data-profile]", shell.topbar)?.addEventListener("click", (e) => {
    e.stopPropagation();
    const r = e.currentTarget.getBoundingClientRect();
    openProfileMenu(r.right - 240, r.bottom + 8);
  });
}

function paintDock() {
  if (!shell) return;
  const user = S.user || {};
  const isAdmin = user.user_type === "admin";
  const route = currentRoute;
  const isDash = route.name === "dashboard";
  const tab = normalizeTab(route.query);
  const adminTab = (route.query && route.query.get("tab")) || "overview";
  const isAdminRoute = route.name === "admin";
  const adminDock = [
    ["overview", "Overview", "grid"],
    ["users", "Users", "users"],
    ["snapshots", "Snapshots", "archive"],
    ["backups", "Backups", "save"],
    ["config", "Config", "settings"],
  ];
  const items = isAdmin
    ? adminDock.map(([key, label, ico]) => ({
        label,
        icon: ico,
        path: key === "overview" ? "/admin" : `/admin?tab=${key}`,
        active: isAdminRoute && adminTab === key,
      }))
    : [
        {
          label: "Dashboard",
          icon: "grid",
          path: "/dashboard",
          active: isDash && tab === "mainshop",
        },
        {
          label: "People",
          icon: "users",
          path: "/dashboard?tab=people",
          active:
            (isDash && tab === "people") ||
            (route.name === "ledger" && route.module === "people"),
        },
        {
          label: "Capital",
          icon: "trending",
          path: "/dashboard?tab=bashi",
          active:
            (isDash && tab === "bashi") ||
            (route.name === "ledger" && route.module === "bashi"),
        },
        {
          label: "History",
          icon: "history",
          path: "/dashboard?tab=history",
          active: isDash && tab === "history",
        },
        {
          label: "Setup",
          icon: "server",
          path: "/setup",
          active: route.name === "setup",
        },
      ];
  shell.dock.innerHTML = items
    .map(
      (it) =>
        `<button class="dock-item ${it.active ? "active" : ""}" data-nav="${it.path}" aria-label="${esc(it.label)}">${icon(it.icon, "sm")}<span>${esc(it.label)}</span></button>`,
    )
    .join("");
  $$("[data-nav]", shell.dock).forEach((el) =>
    el.addEventListener("click", () => navigate(el.dataset.nav)),
  );
}

function paintOffline() {
  if (!shell) return;
  if (S.online) {
    shell.offlineSlot.innerHTML = "";
    return;
  }
  shell.offlineSlot.innerHTML = `<div class="offline-bar">
    ${icon("wifiOff", "sm")}
    <span style="flex:1;min-width:0">Working offline — showing cached data. Changes are stored locally and sync when the connection returns.</span>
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
  closePalette();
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
  closePalette();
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
    } else if (prevRoute.name !== "dashboard" || route.name !== "dashboard") {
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

  if (route.name === "auth" || route.name === "setup") {
    shell = null;
    if (route.name === "auth") renderAuth(appEl);
    else renderSetup(appEl);
    return;
  }

  ensureShell();
  paintChrome();

  if (route.name === "notfound") {
    shell.main.innerHTML = `<div class="page page-enter"><div class="panel panel-pad">
      <div class="empty">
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
        paintSidebar();
        paintTopbar(currentRoute);
        paintDock();
      },
    });
  } else if (route.name === "admin") {
    cleanupView = renderAdmin(shell.main, {
      query: route.query,
      navigate,
      onQueryChange: (tab) => {
        currentRoute = {
          ...currentRoute,
          query: new URLSearchParams(`tab=${tab}`),
        };
        paintTopbar(currentRoute);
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

// ── command palette ───────────────────────────────────────────────────────
function paletteCommands() {
  const user = S.user || {};
  const isAdmin = user.user_type === "admin";
  const cmds = [];
  const page = (label, iconName, path, keywords = "") => ({
    group: "Navigate",
    label,
    icon: iconName,
    hint: path,
    keywords,
    run: () => navigate(path),
  });
  if (isAdmin) {
    cmds.push(
      page("Admin console", "shield", "/admin", "overview home management"),
      page(
        "Users",
        "users",
        "/admin?tab=users",
        "personnel accounts provision password",
      ),
      page("Snapshots", "archive", "/admin?tab=snapshots", "archive workspace"),
      page(
        "Import / Export",
        "database",
        "/admin?tab=data",
        "backup document json",
      ),
      page("Backups", "save", "/admin?tab=backups", "server restore points"),
      page("Config", "settings", "/admin?tab=config", "labels formulas system"),
      page("Activity", "activity", "/admin?tab=activity", "audit trail log"),
      page("Server setup", "server", "/setup", "connection address api url"),
    );
    cmds.push(
      {
        group: "Actions",
        label: "Toggle theme",
        icon: S.theme === "dark" ? "sun" : "moon",
        hint: S.theme === "dark" ? "switch to light" : "switch to dark",
        run: () => toggleTheme(),
      },
      { group: "Actions", label: "Sign out", icon: "logout", run: logout },
    );
    return cmds;
  }
  cmds.push(page("Dashboard", "grid", "/dashboard", "inventory overview home"));
  cmds.push(
    page("Inventory", "wallet", "/dashboard?tab=mainshop", "stock showroom"),
  );
  cmds.push(
    page("People", "users", "/dashboard?tab=people", "payables suppliers"),
  );
  cmds.push(
    page("Capital", "trending", "/dashboard?tab=bashi", "cash operating"),
  );
  cmds.push(
    page(
      "History & archive",
      "history",
      "/dashboard?tab=history",
      "snapshots saved",
    ),
  );
  cmds.push(
    page("Server setup", "server", "/setup", "connection address api url"),
  );

  const snapOpts = () => {
    paintChrome();
    if (currentRoute.name === "dashboard") softRefresh();
  };
  const actions = [
    {
      label: "Save archive snapshot",
      icon: "archive",
      hint: "capture current totals",
      run: () => openSaveSnapshotModal(snapOpts),
    },
    {
      label: "Save history entry",
      icon: "history",
      hint: "grand total + daily profit",
      run: () => openSaveHistoryModal(snapOpts),
    },
    {
      label: "Sync now",
      icon: "refresh",
      hint: "push pending history",
      run: runManualSync,
    },
    { label: "Create server backup", icon: "database", run: createBackupQuick },
    {
      label: "Export my workspace",
      icon: "download",
      hint: "JSON download",
      run: exportWorkspace,
    },
    {
      label: "Toggle theme",
      icon: S.theme === "dark" ? "sun" : "moon",
      hint: S.theme === "dark" ? "switch to light" : "switch to dark",
      run: () => toggleTheme(),
    },
  ];
  if (isAdmin)
    actions.splice(4, 0, {
      label: "Manage users",
      icon: "users",
      hint: "admin console",
      run: () => navigate("/admin?tab=users"),
    });
  actions.push({ label: "Sign out", icon: "logout", run: logout });
  for (const a of actions) cmds.push({ ...a, group: "Actions" });

  for (const mod of MODULE_KEYS) {
    const meta = MODULES[mod];
    for (const it of (S.audit && S.audit[mod]) || []) {
      cmds.push({
        group: `Ledger · ${meta.label}`,
        label: it.name,
        icon: meta.icon,
        hint: fmtMoney(it.amount),
        keywords: `${mod} ${it.id} ${it.note || ""}`,
        run: () => navigate(`/${mod}/${encodeURIComponent(it.id)}`),
      });
    }
  }
  for (const snap of S.snapshots || []) {
    cmds.push({
      group: "Archive snapshots",
      label: snap.note || `Snapshot #${snap.id}`,
      icon: "archive",
      hint: fmtMoney(snap.current_total),
      keywords: `${snap.id} ${snap.created_at || ""}`,
      run: () => openSnapshotModal(snap),
    });
  }
  for (const entry of S.history || []) {
    cmds.push({
      group: "Saved history",
      label: entry.note || `History entry #${entry.id}`,
      icon: "history",
      hint: fmtMoney(entry.grand_total),
      keywords: `${entry.id} ${entry.created_at || ""}`,
      run: () => openHistoryModal(entry),
    });
  }
  return cmds;
}

function openPalette() {
  if (paletteApi) {
    paletteApi.input?.focus();
    return;
  }
  const backdrop = h(`<div class="cmd-backdrop">
    <div class="cmd" role="dialog" aria-modal="true" aria-label="Command palette">
      <div class="cmd-input-row">${icon("search", "sm")}<input class="cmd-input" placeholder="Search pages, ledgers, snapshots or actions…" autocomplete="off" spellcheck="false" aria-label="Search commands" /><span class="kbd">esc</span></div>
      <div class="cmd-list" role="listbox"></div>
    </div>
  </div>`);
  document.body.appendChild(backdrop);
  const input = $(".cmd-input", backdrop);
  const list = $(".cmd-list", backdrop);
  let all = [];
  let filtered = [];
  let sel = 0;
  function render() {
    const q = input.value.trim().toLowerCase();
    filtered = !q
      ? all
      : all.filter((it) =>
          `${it.label} ${it.hint || ""} ${it.keywords || ""} ${it.group}`
            .toLowerCase()
            .includes(q),
        );
    if (sel >= filtered.length) sel = Math.max(0, filtered.length - 1);
    if (!filtered.length) {
      list.innerHTML = `<div class="empty" style="padding:28px 18px"><span class="small">No matches for “${esc(input.value.trim())}”.</span></div>`;
      return;
    }
    let html = "";
    let last = "";
    filtered.forEach((it, i) => {
      if (it.group !== last) {
        html += `<div class="cmd-group">${esc(it.group)}</div>`;
        last = it.group;
      }
      html += `<button class="cmd-item ${i === sel ? "sel" : ""}" data-ci="${i}" role="option" aria-selected="${i === sel}">
        <span class="cmd-ico">${icon(it.icon || "sparkles", "sm")}</span>
        <span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(it.label)}</span>
        ${it.hint ? `<span class="cmd-hint">${esc(it.hint)}</span>` : ""}
      </button>`;
    });
    list.innerHTML = html;
    $(`.cmd-item[data-ci="${sel}"]`, list)?.scrollIntoView({
      block: "nearest",
    });
  }
  function close() {
    if (!paletteApi) return;
    document.removeEventListener("keydown", onDocKey, true);
    backdrop.remove();
    paletteApi = null;
  }
  function run(it) {
    if (!it) return;
    close();
    try {
      it.run();
    } catch (e) {
      console.error(e);
    }
  }
  function onDocKey(e) {
    if (e.key === "Escape") {
      e.preventDefault();
      close();
    }
  }
  backdrop.addEventListener("mousedown", (e) => {
    if (e.target === backdrop) close();
  });
  list.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-ci]");
    if (btn) run(filtered[Number(btn.dataset.ci)]);
  });
  input.addEventListener("input", () => {
    sel = 0;
    render();
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (filtered.length) {
        sel = Math.min(filtered.length - 1, sel + 1);
        render();
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (filtered.length) {
        sel = Math.max(0, sel - 1);
        render();
      }
    } else if (e.key === "Enter") {
      e.preventDefault();
      run(filtered[sel]);
    } else if (e.key === "Escape") {
      e.preventDefault();
      close();
    }
  });
  document.addEventListener("keydown", onDocKey, true);
  all = paletteCommands();
  render();
  setTimeout(() => input.focus(), 30);
  paletteApi = { close, input };
}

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
          label: "Server setup",
          icon: "server",
          onClick: () => navigate("/setup"),
        },
        { separator: true },
        { label: "Sign out", icon: "logout", danger: true, onClick: logout },
      ];
  openContextMenu(x, y, items);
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
  setTimeout(() => $("#pw-old", body)?.focus(), 40);
}

// ── global events + boot ──────────────────────────────────────────────────
function bindGlobalEvents() {
  if (globalEventsBound) return;
  globalEventsBound = true;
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
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
      if (!S.token) return;
      e.preventDefault();
      if (paletteApi) closePalette();
      else openPalette();
      return;
    }
    if (
      e.key === "/" &&
      !typing &&
      S.token &&
      !document.querySelector(".modal-backdrop, .cmd-backdrop")
    ) {
      e.preventDefault();
      openPalette();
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
    if (shell) {
      paintOffline();
      paintTopbar(currentRoute);
      paintSidebar();
    }
  });
  bus.on("theme", () => {
    if (shell) {
      paintSidebar();
      paintTopbar(currentRoute);
    }
  });
  bus.on("audit", () => {
    if (shell) {
      paintSidebar();
      paintTopbar(currentRoute);
    }
  });
  bus.on("entities", () => {
    if (shell) paintSidebar();
  });
  bus.on("snapshots", () => {
    if (shell) {
      paintSidebar();
      paintDock();
      paintTopbar(currentRoute);
    }
  });
  bus.on("history", () => {
    if (shell) {
      paintSidebar();
      paintDock();
    }
  });
  bus.on("pending", () => {
    if (shell) paintSidebar();
  });
  bus.on("data-changed", () => {
    if (shell) {
      paintSidebar();
      paintTopbar(currentRoute);
      paintDock();
    }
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
