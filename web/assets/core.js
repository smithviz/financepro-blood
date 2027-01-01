// GMC FinancePro — core utilities, API client, state and offline cache
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) =>
  Array.from(root.querySelectorAll(sel));

export function esc(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function h(html) {
  const t = document.createElement("template");
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

// ── icons ────────────────────────────────────────────────────────────────
const ICONS = {
  grid: '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
  archive:
    '<rect x="3" y="4" width="18" height="5" rx="2"/><path d="M5 9v9a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9"/><path d="M10 13h4"/>',
  shield:
    '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8z"/>',
  logout:
    '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5M21 12H9"/>',
  wallet:
    '<path d="M3 7a2 2 0 0 1 2-2h12v4"/><path d="M3 7v10a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7a2 2 0 0 0-2-2H5a2 2 0 0 1-2-2z"/><circle cx="16" cy="14" r="1.2"/>',
  users:
    '<circle cx="9" cy="8" r="3.2"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 5.5a3 3 0 0 1 0 5.8M17.5 14.5a5.5 5.5 0 0 1 4 5.5"/>',
  trending: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
  pin: '<path d="M12 17l-4 4M14.5 3.5l6 6-4 1.5-3.5 3.5-.5-2.5L8 8.5l3.5-3.5 1.5-4z"/><path d="M9 9l-5 5"/>',
  more: '<circle cx="12" cy="5" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="12" cy="19" r="1.4"/>',
  chevronRight: '<path d="M9 5l7 7-7 7"/>',
  chevronLeft: '<path d="M15 5l-7 7 7 7"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  trash:
    '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/>',
  refresh:
    '<path d="M21 12a9 9 0 0 1-15.5 6.3L3 16"/><path d="M3 12a9 9 0 0 1 15.5-6.3L21 8"/><path d="M3 4v4h4M21 20v-4h-4"/>',
  download: '<path d="M12 3v12M7 11l5 5 5-5"/><path d="M4 20h16"/>',
  upload: '<path d="M12 16V4M7 8l5-5 5 5"/><path d="M4 20h16"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  check: '<path d="M4 12l5 5L20 6"/>',
  alert: '<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18v.5"/>',
  wifi: '<path d="M2 8.5a16 16 0 0 1 20 0M5 12a11 11 0 0 1 14 0M8.5 15.5a6 6 0 0 1 7 0"/><circle cx="12" cy="19" r="1"/>',
  wifiOff:
    '<path d="M2 2l20 20"/><path d="M8.5 15.5a6 6 0 0 1 7 0"/><circle cx="12" cy="19" r="1"/><path d="M5 12a11 11 0 0 1 3-2M16 10a11 11 0 0 1 3 2M2 8.5a16 16 0 0 1 4-3M12 5c3 0 6 1.3 8 3.5"/>',
  lock: '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  unlock:
    '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 7-2"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M17 6l3 3M14 9l2 2"/>',
  server:
    '<rect x="3" y="4" width="18" height="7" rx="2"/><rect x="3" y="13" width="18" height="7" rx="2"/><circle cx="7" cy="7.5" r="1"/><circle cx="7" cy="16.5" r="1"/>',
  settings:
    '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>',
  database:
    '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v6c0 1.7 3.6 3 8 3s8-1.3 8-3V5"/><path d="M4 11v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"/>',
  activity: '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
  layers:
    '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 12l9 5 9-5M3 16l9 5 9-5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  save: '<path d="M5 3h11l3 3v15H5z"/><path d="M8 3v6h8V3M8 21v-7h8v7"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  eyeOff:
    '<path d="M17.94 17.94A10.9 10.9 0 0 1 12 19c-6 0-10-7-10-7a21 21 0 0 1 5.06-5.94M9.9 4.24A10.9 10.9 0 0 1 12 5c6 0 10 7 10 7a21 21 0 0 1-3.16 4.19"/><path d="M14.12 14.12a3 3 0 1 1-4.24-4.24"/><path d="M2 2l20 20"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  sparkles:
    '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>',
  arrowUp: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  arrowDown: '<path d="M12 5v14M6 13l6 6 6-6"/>',
  history:
    '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/>',
  play: '<path d="M7 4l12 8-12 8z"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  filter: '<path d="M3 5h18l-7 8v6l-4 2v-8z"/>',
  flame:
    '<path d="M12 22c4 0 7-2.7 7-6.5 0-5-4.5-6.5-4-11.5-3 1.5-5 4-5 6.5-1-.5-2-1.5-2-3-1.7 2-3 4.6-3 8C5 19.3 8 22 12 22z"/>',
};
export function icon(name, cls = "") {
  const body = ICONS[name] || ICONS.sparkles;
  return `<svg class="icon ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

// ── formatting ───────────────────────────────────────────────────────────
const nf0 = new Intl.NumberFormat("en-NG", { maximumFractionDigits: 0 });
const nf2 = new Intl.NumberFormat("en-NG", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
export function num(v) {
  return Number(v) || 0;
}
export function fmtMoney(v, opts = {}) {
  const n = Number(v) || 0;
  const abs = Math.abs(n);
  if (opts.compact && abs >= 1000000)
    return `₦${(n / 1000000).toFixed(abs >= 10000000 ? 1 : 2)}M`;
  if (opts.compact && abs >= 1000) return `₦${(n / 1000).toFixed(0)}k`;
  const sign = n < 0 ? "-" : "";
  const body = abs % 1 === 0 ? nf0.format(abs) : nf2.format(abs);
  return `${sign}₦${body}`;
}
export function fmtNum(v, digits = 0) {
  const n = Number(v) || 0;
  return digits ? nf2.format(n) : nf0.format(n);
}
export function fmtSigned(v, opts = {}) {
  const n = Number(v) || 0;
  return `${n > 0 ? "+" : ""}${fmtMoney(n, opts)}`;
}
export function parseDateSafe(iso) {
  if (!iso) return null;
  let s = String(iso);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) s += "T00:00:00";
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}
export function fmtDate(iso, withTime = false) {
  const d = parseDateSafe(iso);
  if (!d) return iso ? String(iso).slice(0, 10) : "—";
  const opts = withTime
    ? {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }
    : { day: "2-digit", month: "short", year: "numeric" };
  return d.toLocaleDateString("en-GB", opts);
}
export function timeAgo(iso) {
  const d = parseDateSafe(iso);
  if (!d) return "—";
  const secs = Math.round((Date.now() - d.getTime()) / 1000);
  const future = secs < 0;
  const a = Math.abs(secs);
  let out;
  if (a < 60) out = `${a}s`;
  else if (a < 3600) out = `${Math.floor(a / 60)}m`;
  else if (a < 86400) out = `${Math.floor(a / 3600)}h`;
  else if (a < 86400 * 30) out = `${Math.floor(a / 86400)}d`;
  else out = fmtDate(iso);
  return future ? `in ${out}` : `${out} ago`;
}
export function todayISO() {
  const d = new Date();
  const p = (x) => String(x).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
export function uid(prefix = "id") {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}
export function initials(name) {
  return (
    String(name || "?")
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0])
      .join("")
      .toUpperCase() || "?"
  );
}
export function safeParse(text, fallback) {
  try {
    return JSON.parse(text);
  } catch {
    return fallback;
  }
}
export function downloadJson(filename, obj) {
  const blob = new Blob([JSON.stringify(obj, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    a.remove();
    URL.revokeObjectURL(url);
  }, 400);
}
export function pickFile(accept = ".json,application/json") {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = accept;
    input.onchange = () => {
      const file = input.files && input.files[0];
      if (!file) return resolve(null);
      const reader = new FileReader();
      reader.onload = () =>
        resolve({ name: file.name, text: String(reader.result || "") });
      reader.onerror = () => resolve(null);
      reader.readAsText(file);
    };
    input.click();
  });
}

// ── storage ──────────────────────────────────────────────────────────────
export const storage = {
  get(key, fallback = null) {
    try {
      const raw = localStorage.getItem(key);
      if (raw === null) return fallback;
      return JSON.parse(raw);
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  },
  remove(key) {
    try {
      localStorage.removeItem(key);
    } catch {}
  },
  raw(key) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  setRaw(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch {}
  },
};

// ── event bus ────────────────────────────────────────────────────────────
const listeners = new Map();
export const bus = {
  on(evt, fn) {
    if (!listeners.has(evt)) listeners.set(evt, new Set());
    listeners.get(evt).add(fn);
    return () => listeners.get(evt).delete(fn);
  },
  emit(evt, detail) {
    const set = listeners.get(evt);
    if (set)
      for (const fn of [...set]) {
        try {
          fn(detail);
        } catch (e) {
          console.error(e);
        }
      }
  },
};

// ── application state ────────────────────────────────────────────────────
export const S = {
  token: null,
  user: null,
  serverUrl: "",
  audit: null,
  entities: [],
  snapshots: [],
  history: [],
  pending: [],
  online: true,
  lastSync: null,
  loaded: false,
  theme: "dark",
  entitiesLoaded: false,
};

export function loadSessionFromStorage() {
  S.token = storage.raw("authToken") || null;
  S.user = storage.get("cached_user", null);
  S.serverUrl = normalizeServerUrl(storage.raw("serverUrl") || "");
  S.theme = storage.raw("darkMode") === "false" ? "light" : "dark";
  S.audit = normalizeAudit(storage.get("cached_audit", null));
  S.entities = storage.get("cached_entities", []) || [];
  S.snapshots = storage.get("cached_snapshots", []) || [];
  S.history = storage.get("cached_history", []) || [];
  S.pending = storage.get("pending_history_sync", []) || [];
  S.lastSync = storage.raw("last_sync") || null;
  if (S.user && S.user.user_type === "admin") clearWorkspaceCache();
}
export function setSession(token, user) {
  S.token = token;
  S.user = user;
  storage.setRaw("authToken", token);
  storage.set("cached_user", user);
  if (user && user.user_type === "admin") clearWorkspaceCache();
}
export function clearSession() {
  S.token = null;
  S.user = null;
  storage.remove("authToken");
  storage.remove("cached_user");
  clearWorkspaceCache();
}
export function clearWorkspaceCache() {
  S.audit = null;
  S.entities = [];
  S.snapshots = [];
  S.history = [];
  S.entitiesLoaded = false;
  S.loaded = false;
  S.lastSync = null;
  for (const key of [
    "cached_audit",
    "cached_entities",
    "cached_snapshots",
    "cached_history",
    "last_sync",
  ])
    storage.remove(key);
}
export function applyTheme(theme = S.theme) {
  S.theme = theme === "light" ? "light" : "dark";
  document.documentElement.setAttribute("data-theme", S.theme);
  storage.setRaw("darkMode", S.theme === "light" ? "false" : "true");
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta)
    meta.setAttribute("content", S.theme === "light" ? "#f4f2ff" : "#07070f");
}
export function toggleTheme() {
  applyTheme(S.theme === "dark" ? "light" : "dark");
  bus.emit("theme");
}

// ── server URL + api ─────────────────────────────────────────────────────
export function normalizeServerUrl(url) {
  return String(url || "")
    .trim()
    .replace(/\/+$/, "");
}
export function getServerUrl() {
  return normalizeServerUrl(S.serverUrl || storage.raw("serverUrl") || "");
}
export function setServerUrl(url) {
  const v = normalizeServerUrl(url);
  S.serverUrl = v;
  if (v) storage.setRaw("serverUrl", v);
  else storage.remove("serverUrl");
  return v;
}
export function apiUrl(path) {
  const base = getServerUrl();
  const p = path.startsWith("/") ? path : `/${path}`;
  return base ? `${base}${p}` : p;
}
export function isNetworkError(err) {
  if (!err) return false;
  if (err.name === "AbortError") return true;
  if (err instanceof TypeError) return true;
  return /failed to fetch|network|load failed|fetch failed|connection|offline/i.test(
    String(err.message || err),
  );
}

export async function api(
  path,
  { method = "GET", body, auth = true, timeout = 15000, silent = false } = {},
) {
  const headers = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (auth && S.token) {
    headers["Authorization"] = `Bearer ${S.token}`;
    headers["X-Access-Token"] = S.token;
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  let res;
  try {
    res = await fetch(apiUrl(path), {
      method,
      headers,
      signal: ctrl.signal,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      cache: "no-store",
    });
  } catch (err) {
    clearTimeout(timer);
    setOnline(false);
    if (!silent) console.warn(`[api] network failure ${method} ${path}`, err);
    return {
      ok: false,
      status: 0,
      data: null,
      error: "Unable to reach the server. Working from offline cache.",
      networkError: true,
    };
  }
  clearTimeout(timer);
  setOnline(true);
  if (res.status === 401) {
    if (auth) {
      bus.emit("auth-expired");
    }
    return {
      ok: false,
      status: 401,
      data: null,
      error: "Session expired. Please sign in again.",
      unauthorized: true,
    };
  }
  let payload = null;
  const text = await res.text().catch(() => "");
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  }
  if (!payload || typeof payload !== "object") {
    return {
      ok: false,
      status: res.status,
      data: null,
      error: `Unexpected response (HTTP ${res.status})`,
    };
  }
  if (payload.success === false) {
    return {
      ok: false,
      status: res.status,
      data: null,
      error: payload.error || payload.message || "Request failed",
    };
  }
  if (!res.ok) {
    return {
      ok: false,
      status: res.status,
      data: null,
      error: payload.error || `HTTP ${res.status}`,
    };
  }
  return {
    ok: true,
    status: res.status,
    data: payload.data,
    message: payload.message || "",
  };
}

export function setOnline(flag) {
  if (S.online === flag) return;
  S.online = flag;
  bus.emit("online", flag);
}
export function markOffline() {
  setOnline(false);
}

// ── audit normalization / totals ─────────────────────────────────────────
export const MODULES = {
  mainshop: {
    key: "mainshop",
    label: "Inventory",
    plural: "Inventory items",
    icon: "wallet",
    color: "var(--accent)",
    sign: 1,
    desc: "Stock, showroom and warehouse holdings",
  },
  people: {
    key: "people",
    label: "People",
    plural: "People & payables",
    icon: "users",
    color: "var(--accent-3)",
    sign: -1,
    desc: "Creditors, suppliers and people you owe",
  },
  bashi: {
    key: "bashi",
    label: "Capital",
    plural: "Capital & cash",
    icon: "trending",
    color: "var(--accent-2)",
    sign: 1,
    desc: "Operating float, cash and capital",
  },
};
export const MODULE_KEYS = ["mainshop", "people", "bashi"];

function parseMaybeArray(v) {
  if (Array.isArray(v)) return v;
  if (typeof v === "string") {
    const parsed = safeParse(v, []);
    return Array.isArray(parsed) ? parsed : [];
  }
  return [];
}
export function normalizeAudit(raw) {
  if (!raw || typeof raw !== "object") {
    return {
      user_id: 0,
      mainshop: [],
      people: [],
      bashi: [],
      liquidity: 0,
      current_total: 0,
      previous_amount: 0,
      starting_balance: 0,
      previous_override: false,
      starting_override: false,
      labels: {},
      timestamps: {},
      updated_at: "",
    };
  }
  const labels =
    typeof raw.labels === "string"
      ? safeParse(raw.labels, {})
      : raw.labels || {};
  const timestamps =
    typeof raw.timestamps === "string"
      ? safeParse(raw.timestamps, {})
      : raw.timestamps || {};
  const out = {
    user_id: raw.user_id || 0,
    mainshop: parseMaybeArray(raw.mainshop).map(normalizeItem),
    people: parseMaybeArray(raw.people).map(normalizeItem),
    bashi: parseMaybeArray(raw.bashi).map(normalizeItem),
    labels,
    timestamps,
    updated_at: raw.updated_at || "",
    liquidity: num(raw.liquidity),
    current_total: num(raw.current_total),
    previous_amount: num(raw.previous_amount),
    starting_balance: num(raw.starting_balance),
    previous_override: Boolean(raw.previous_override),
    starting_override: Boolean(raw.starting_override),
  };
  if (
    raw.current_total === undefined ||
    raw.previous_amount === undefined ||
    raw.starting_balance === undefined
  ) {
    recalcAudit(out);
  }
  return out;
}
export function normalizeItem(it) {
  const item = { ...(it || {}) };
  item.id = String(item.id ?? uid("item"));
  item.name = String(item.name ?? "Untitled");
  item.amount = num(item.amount ?? item.value ?? item.total ?? 0);
  item.previous_amount = num(
    item.previous_amount ?? item.previousAmount ?? item.amount,
  );
  item.starting_balance = num(
    item.starting_balance ??
      item.startingBalance ??
      item.previous_amount ??
      item.amount,
  );
  item.note = String(item.note ?? "");
  item.pinned = Boolean(item.pinned);
  return item;
}
export function sumItems(items) {
  return (items || []).reduce((acc, it) => acc + num(it.amount), 0);
}
export function recalcAudit(audit) {
  const ms = sumItems(audit.mainshop);
  const pp = sumItems(audit.people);
  const bs = sumItems(audit.bashi);
  audit.liquidity = ms + bs - pp;
  audit.current_total = audit.liquidity;
  const prev =
    sumItemsOf(audit.mainshop, "previous_amount") +
    sumItemsOf(audit.bashi, "previous_amount") -
    sumItemsOf(audit.people, "previous_amount");
  if (!audit.previous_override) audit.previous_amount = prev;
  const start =
    sumItemsOf(audit.mainshop, "starting_balance") +
    sumItemsOf(audit.bashi, "starting_balance") -
    sumItemsOf(audit.people, "starting_balance");
  if (!audit.starting_override) audit.starting_balance = start;
  return audit;
}
function sumItemsOf(items, field) {
  return (items || []).reduce(
    (acc, it) => acc + num(it[field] ?? it.amount),
    0,
  );
}
export function setAuditLocal(audit, { cache = true } = {}) {
  S.audit = normalizeAudit(audit);
  recalcAudit(S.audit);
  if (cache) storage.set("cached_audit", S.audit);
  bus.emit("audit");
  return S.audit;
}
export function findItem(module, key) {
  const list = (S.audit && S.audit[module]) || [];
  return list.find((it) => String(it.id) === String(key)) || null;
}
export function findItemWithModule(key) {
  for (const m of MODULE_KEYS) {
    const it = findItem(m, key);
    if (it) return { module: m, item: it };
  }
  return null;
}

// ── pins ─────────────────────────────────────────────────────────────────
export function pinnedList() {
  const raw = storage.get("pinned_items", []);
  if (Array.isArray(raw)) return raw.map(String);
  if (typeof raw === "string") return raw ? raw.split(",").filter(Boolean) : [];
  return [];
}
export function isPinned(module, key) {
  return pinnedList().includes(`${module}/${key}`);
}
export function togglePinned(module, key) {
  const list = pinnedList();
  const id = `${module}/${key}`;
  const idx = list.indexOf(id);
  if (idx >= 0) list.splice(idx, 1);
  else list.push(id);
  storage.set("pinned_items", list);
  return idx < 0;
}

// ── cache/bootstrap ──────────────────────────────────────────────────────
export function cacheSnapshotState() {
  if (S.audit) storage.set("cached_audit", S.audit);
  storage.set("cached_entities", S.entities);
  storage.set("cached_snapshots", S.snapshots);
  storage.set("cached_history", S.history);
  storage.set("pending_history_sync", S.pending);
  if (S.lastSync) storage.setRaw("last_sync", S.lastSync);
}

export async function fetchAudit() {
  const res = await api("/api/data/load/", { silent: true });
  if (res.ok && res.data) {
    const audit = normalizeAudit(res.data);
    recalcAudit(audit);
    S.audit = audit;
    storage.set("cached_audit", audit);
    S.lastSync = new Date().toISOString();
    bus.emit("audit");
    return { ok: true, audit, fromCache: false };
  }
  if (res.networkError) {
    if (S.audit)
      return { ok: true, audit: S.audit, fromCache: true, offline: true };
    const cached = storage.get("cached_audit", null);
    if (cached) {
      S.audit = normalizeAudit(cached);
      bus.emit("audit");
      return { ok: true, audit: S.audit, fromCache: true, offline: true };
    }
  }
  return { ok: false, error: res.error || "Unable to load dashboard data" };
}

export async function loadSnapshots() {
  const res = await api("/api/snapshot/list/", { silent: true });
  if (res.ok) {
    S.snapshots = Array.isArray(res.data) ? res.data : [];
    storage.set("cached_snapshots", S.snapshots);
    bus.emit("snapshots");
    return { ok: true, data: S.snapshots };
  }
  return { ok: false, error: res.error };
}
export async function loadHistory() {
  const res = await api("/api/history/list/", { silent: true });
  if (res.ok) {
    S.history = Array.isArray(res.data) ? res.data : [];
    storage.set("cached_history", S.history);
    bus.emit("history");
    return { ok: true, data: S.history };
  }
  return { ok: false, error: res.error };
}
export async function loadEntities() {
  const res = await api("/api/ledger/entities/", { silent: true });
  if (res.ok) {
    S.entities = Array.isArray(res.data) ? res.data : [];
    S.entitiesLoaded = true;
    storage.set("cached_entities", S.entities);
    bus.emit("entities");
    return { ok: true, data: S.entities };
  }
  return { ok: false, error: res.error };
}

export async function bootstrapData({ quiet = false } = {}) {
  if (!navigator.onLine) markOffline();
  const [auditRes, snapsRes, histRes, entRes] = await Promise.all([
    fetchAudit(),
    loadSnapshots(),
    loadHistory(),
    loadEntities(),
  ]);
  S.loaded = true;
  cacheSnapshotState();
  if (auditRes.ok) {
    if (auditRes.offline) {
      toast.warning(
        "Offline mode",
        "Showing your cached workspace. Changes will sync when the server is reachable.",
      );
    } else if (!quiet) {
      // silent fast loads
    }
  } else if (!quiet && auditRes.error) {
    toast.error("Could not load data", auditRes.error);
  }
  return auditRes;
}

export async function saveAuditNow(showToast = true) {
  if (!S.audit) return { ok: false, error: "No data to save" };
  recalcAudit(S.audit);
  const payload = {
    data: {
      mainshop: S.audit.mainshop,
      people: S.audit.people,
      bashi: S.audit.bashi,
      labels: S.audit.labels || {},
      timestamps: S.audit.timestamps || {},
      previous_amount: S.audit.previous_amount,
      starting_balance: S.audit.starting_balance,
      previous_override: !!S.audit.previous_override,
      starting_override: !!S.audit.starting_override,
    },
  };
  storage.set("cached_audit", S.audit);
  const res = await api("/api/data/save/", { method: "POST", body: payload });
  if (res.ok && res.data) {
    S.audit = normalizeAudit(res.data);
    recalcAudit(S.audit);
    S.lastSync = new Date().toISOString();
    storage.set("cached_audit", S.audit);
    storage.setRaw("last_sync", S.lastSync);
    bus.emit("audit");
    if (showToast)
      toast.success("Saved", "Dashboard data synced to the server.");
    return { ok: true, data: S.audit };
  }
  if (res.networkError) {
    if (showToast)
      toast.warning(
        "Saved locally",
        "Server unreachable — data is cached on this device.",
      );
    return { ok: false, networkError: true, error: res.error };
  }
  if (showToast)
    toast.error("Save failed", res.error || "Could not save dashboard data");
  return { ok: false, error: res.error };
}

// ── pending history sync ─────────────────────────────────────────────────
export function queuePendingHistory(entry) {
  S.pending = S.pending || [];
  S.pending.push(entry);
  storage.set("pending_history_sync", S.pending);
  bus.emit("pending");
}
export function removePendingAt(index) {
  if (!S.pending) return;
  S.pending.splice(index, 1);
  storage.set("pending_history_sync", S.pending);
  bus.emit("pending");
}
let syncingPending = false;
export async function syncPendingHistory({ manual = false } = {}) {
  if (syncingPending) return { ok: false, error: "Sync already running" };
  if (!S.pending || S.pending.length === 0) {
    if (manual) {
      // Even with no pending history, push a fresh snapshot of current data
      const r = await saveAuditNow(false);
      if (r.ok) {
        toast.success("Synced", "Workspace is up to date.");
        return { ok: true };
      }
    }
    return { ok: true, synced: 0 };
  }
  syncingPending = true;
  let synced = 0,
    failed = 0;
  const queue = [...S.pending];
  for (const entry of queue) {
    const res = await api("/api/history/save/", {
      method: "POST",
      body: entry,
      silent: true,
    });
    if (res.ok) {
      // Also save an archive snapshot so the ARCHIVE tab is populated on other devices
      const snapBody = {
        data: entry.data || S.audit,
        note: entry.note || "Offline history sync",
        current_total: entry.grand_total,
        ...(entry.snapshot_data ? { data: entry.snapshot_data } : {}),
      };
      if (!entry._snapshotSynced) {
        const snap = await api("/api/snapshot/save/", {
          method: "POST",
          body: snapBody,
          silent: true,
        });
        entry._snapshotSynced = snap.ok;
      }
      const idx = S.pending.indexOf(entry);
      if (idx >= 0) S.pending.splice(idx, 1);
      synced++;
    } else if (res.networkError) {
      failed++;
      break; // still offline — keep the rest for later
    } else {
      // server rejected the entry permanently; drop it but count it
      const idx = S.pending.indexOf(entry);
      if (idx >= 0) S.pending.splice(idx, 1);
      failed++;
    }
  }
  syncingPending = false;
  storage.set("pending_history_sync", S.pending);
  bus.emit("pending");
  if (synced > 0) {
    await Promise.all([loadSnapshots(), loadHistory()]);
    if (manual)
      toast.success(
        "Sync complete",
        `${synced} pending entr${synced === 1 ? "y" : "ies"} synced.`,
      );
    return { ok: true, synced, failed };
  }
  if (manual)
    toast.warning(
      "Still offline",
      "Could not reach the server. Entries remain queued.",
    );
  return { ok: false, synced, failed };
}

// ── toasts ───────────────────────────────────────────────────────────────
function toastIcon(type) {
  return type === "success"
    ? "check"
    : type === "error"
      ? "alert"
      : type === "warning"
        ? "alert"
        : "sparkles";
}
export const toast = {
  show(title, message = "", type = "info", timeout = 4200) {
    const root = $("#toast-root");
    if (!root) return;
    const el = h(`<div class="toast ${esc(type)}" role="status">
      <div class="t-ico">${icon(toastIcon(type), "sm")}</div>
      <div style="flex:1;min-width:0"><strong>${esc(title)}</strong>${message ? `<p>${esc(message)}</p>` : ""}</div>
    </div>`);
    root.appendChild(el);
    while (root.children.length > 4) root.firstElementChild.remove();
    const kill = () => {
      el.classList.add("out");
      setTimeout(() => el.remove(), 260);
    };
    if (timeout > 0) setTimeout(kill, timeout);
    el.addEventListener("click", kill);
  },
  success(t, m) {
    this.show(t, m, "success");
  },
  error(t, m) {
    this.show(t, m, "error", 5200);
  },
  warning(t, m) {
    this.show(t, m, "warning", 5200);
  },
  info(t, m) {
    this.show(t, m, "info");
  },
};

// ── scroll-reveal system ─────────────────────────────────────────────────
// Markup opts in with `data-reveal`. Elements that start below the fold are
// hidden and revealed (compositor-only opacity + translate/scale) as they
// scroll into view. Above-the-fold elements are left untouched so existing
// entry motion and tests see them immediately. If JS/IntersectionObserver is
// unavailable, or the user prefers reduced motion, nothing is ever hidden
// (progressive enhancement).
const revealActive = new Set();
let revealIO = null;
let revealReady = false;
let revealMotionListenerBound = false;

function reducedMotionPreferred() {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function finishReveal(el) {
  if (!el) return;
  el.classList.remove("fp-reveal", "fp-revealed");
  if (el.style) el.style.removeProperty("--fp-reveal-delay");
}

function revealElement(el, delay = 0) {
  if (!el || !el.classList || !el.classList.contains("fp-reveal")) return;
  const capped = Math.max(0, Math.min(Number(delay) || 0, 260));
  if (capped) el.style.setProperty("--fp-reveal-delay", `${capped}ms`);
  el.classList.add("fp-revealed");
  el.dataset.fpReveal = "done";
  if (revealIO) {
    try {
      revealIO.unobserve(el);
    } catch {}
  }
  revealActive.delete(el);
  // Clean the reveal classes after the transition so the element's original
  // hover/animation transitions are restored untouched.
  setTimeout(() => finishReveal(el), capped + 600);
}

function ensureRevealInfra() {
  if (revealIO) return;
  revealIO = new IntersectionObserver(
    (entries) => {
      let n = 0;
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const el = entry.target;
        if (!el || !el.isConnected) continue;
        revealElement(el, Math.min(n, 5) * 45);
        n++;
      }
    },
    { rootMargin: "0px 0px -5% 0px", threshold: 0.06 },
  );
  document.addEventListener(
    "focusin",
    (e) => {
      if (!revealActive.size) return;
      const target = e.target;
      const el =
        target && typeof target.closest === "function"
          ? target.closest(".fp-reveal:not(.fp-revealed)")
          : null;
      if (el && revealActive.has(el)) revealElement(el, 0);
    },
    true,
  );
  if (!revealMotionListenerBound && typeof window.matchMedia === "function") {
    revealMotionListenerBound = true;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = () => {
      if (!mq.matches) return;
      for (const el of [...revealActive]) revealElement(el, 0);
      document.documentElement.classList.remove("fp-reveal-ready");
      revealReady = false;
    };
    if (typeof mq.addEventListener === "function")
      mq.addEventListener("change", onChange);
    else if (typeof mq.addListener === "function") mq.addListener(onChange);
  }
}

export function initScrollReveal(root = document, selector = "[data-reveal]") {
  if (
    !root ||
    typeof window === "undefined" ||
    typeof window.IntersectionObserver !== "function" ||
    reducedMotionPreferred()
  )
    return 0;
  const nodes = $$(selector, root);
  if (!nodes.length) return 0;
  try {
    ensureRevealInfra();
    if (!revealReady) {
      document.documentElement.classList.add("fp-reveal-ready");
      revealReady = true;
    }
    // Drop stale nodes from replaced views before observing the new ones.
    for (const old of [...revealActive]) {
      if (!old.isConnected) {
        try {
          revealIO.unobserve(old);
        } catch {}
        revealActive.delete(old);
      }
    }
    const vh = window.innerHeight || document.documentElement.clientHeight || 0;
    let pending = 0;
    for (const el of nodes) {
      if (!el || el.dataset.fpReveal) continue;
      if (el.closest(".modal")) continue;
      el.dataset.fpReveal = "pending";
      const r = el.getBoundingClientRect();
      // Only start below-fold elements hidden. Anything already in view,
      // above the viewport (e.g. after a repaint scrolled down), or laid out
      // at zero size stays visible immediately — fail open.
      const belowFold =
        r.width > 0 && r.height > 0 && r.top >= vh * 0.94;
      if (!belowFold) {
        el.dataset.fpReveal = "done";
        continue;
      }
      el.classList.add("fp-reveal");
      revealIO.observe(el);
      revealActive.add(el);
      pending++;
    }
    return pending;
  } catch (err) {
    // Fail open: never leave content hidden if setup fails.
    for (const el of nodes) {
      if (el && el.classList) el.classList.remove("fp-reveal", "fp-revealed");
      if (el && el.dataset) el.dataset.fpReveal = "done";
    }
    document.documentElement.classList.remove("fp-reveal-ready");
    revealReady = false;
    return 0;
  }
}

export function releaseScrollReveal(root = null) {
  if (!revealIO) return;
  for (const el of [...revealActive]) {
    const stale = !root || !el.isConnected || root === el || root.contains(el);
    if (!stale) continue;
    try {
      revealIO.unobserve(el);
    } catch {}
    revealActive.delete(el);
    finishReveal(el);
  }
}

// ── modal system ─────────────────────────────────────────────────────────
const modalStack = [];
let scrollLock = null;

function lockDocumentScroll() {
  if (scrollLock || typeof document === "undefined") return;
  const body = document.body;
  const html = document.documentElement;
  const y = window.scrollY || window.pageYOffset || 0;
  const scrollbar = Math.max(0, window.innerWidth - html.clientWidth);
  const padRight = parseFloat(getComputedStyle(body).paddingRight) || 0;
  scrollLock = {
    y,
    htmlOverflow: html.style.overflow,
    bodyOverflow: body.style.overflow,
    bodyPosition: body.style.position,
    bodyTop: body.style.top,
    bodyLeft: body.style.left,
    bodyRight: body.style.right,
    bodyWidth: body.style.width,
    bodyPadRight: body.style.paddingRight,
  };
  html.classList.add("modal-open");
  body.classList.add("modal-open");
  html.style.overflow = "hidden";
  body.style.overflow = "hidden";
  body.style.position = "fixed";
  body.style.top = y ? `-${y}px` : "0px";
  body.style.left = "0";
  body.style.right = "0";
  body.style.width = "100%";
  if (scrollbar > 0) body.style.paddingRight = `${padRight + scrollbar}px`;
}

function unlockDocumentScroll() {
  if (!scrollLock) return;
  const s = scrollLock;
  scrollLock = null;
  const body = document.body;
  const html = document.documentElement;
  html.classList.remove("modal-open");
  body.classList.remove("modal-open");
  html.style.overflow = s.htmlOverflow;
  body.style.overflow = s.bodyOverflow;
  body.style.position = s.bodyPosition;
  body.style.top = s.bodyTop;
  body.style.left = s.bodyLeft;
  body.style.right = s.bodyRight;
  body.style.width = s.bodyWidth;
  body.style.paddingRight = s.bodyPadRight;
  const prevBehavior = html.style.scrollBehavior;
  html.style.scrollBehavior = "auto";
  try {
    window.scrollTo(0, s.y);
  } catch {}
  html.style.scrollBehavior = prevBehavior;
}

export function openModal({
  title = "",
  body = "",
  footer = "",
  size = "",
  onClose,
  dismissible = true,
  iconName = "",
  initialFocus = null,
  selectInitial = false,
  autoFocus = true,
}) {
  const root = $("#modal-root");
  const backdrop =
    h(`<div class="modal-backdrop" role="dialog" aria-modal="true">
    <div class="modal ${size ? `modal-${size}` : ""}" tabindex="-1">
      <div class="modal-head">
        ${iconName ? `<div class="kpi-ico">${icon(iconName)}</div>` : ""}
        <div class="modal-title">${esc(title)}</div>
        ${dismissible ? `<button class="close-btn" data-close aria-label="Close">${icon("close", "sm")}</button>` : ""}
      </div>
      <div class="modal-body"></div>
      <div class="modal-foot"></div>
    </div>
  </div>`);
  const modal = $(".modal", backdrop);
  const bodyEl = $(".modal-body", backdrop);
  const footEl = $(".modal-foot", backdrop);
  const titleEl = $(".modal-title", backdrop);
  if (typeof body === "string") bodyEl.innerHTML = body;
  else if (body) bodyEl.appendChild(body);
  if (typeof footer === "string") footEl.innerHTML = footer;
  else if (footer) footEl.appendChild(footer);
  if (!footer) footEl.style.display = "none";
  const prevFocus = document.activeElement;
  let closed = false;
  const ctrl = {
    root: backdrop,
    body: bodyEl,
    footer: footEl,
    modal,
    setTitle(t) {
      titleEl.textContent = t;
    },
    setBody(v) {
      bodyEl.innerHTML = "";
      if (typeof v === "string") bodyEl.innerHTML = v;
      else if (v) bodyEl.appendChild(v);
    },
    setFooter(v) {
      footEl.innerHTML = "";
      footEl.style.display = v ? "" : "none";
      if (typeof v === "string") footEl.innerHTML = v;
      else if (v) footEl.appendChild(v);
    },
    close(result) {
      if (closed) return;
      closed = true;
      backdrop.remove();
      const i = modalStack.indexOf(ctrl);
      if (i >= 0) modalStack.splice(i, 1);
      if (!modalStack.length) unlockDocumentScroll();
      document.removeEventListener("keydown", onKey, true);
      if (onClose) onClose(result);
      if (prevFocus && typeof prevFocus.focus === "function")
        setTimeout(() => prevFocus.focus(), 0);
      bus.emit("modal-closed");
    },
  };
  function onKey(e) {
    if (
      e.key === "Escape" &&
      dismissible &&
      modalStack[modalStack.length - 1] === ctrl
    ) {
      e.preventDefault();
      e.stopPropagation();
      ctrl.close();
    }
  }
  backdrop.addEventListener("mousedown", (e) => {
    if (e.target === backdrop && dismissible) ctrl.close();
  });
  backdrop.addEventListener("click", (e) => {
    if (e.target.closest("[data-close]")) ctrl.close();
  });
  backdrop.addEventListener(
    "touchmove",
    (e) => {
      const t = e.target;
      if (t && typeof t.closest === "function" && t.closest(".modal")) return;
      e.preventDefault();
    },
    { passive: false },
  );
  document.addEventListener("keydown", onKey, true);
  if (!modalStack.length) lockDocumentScroll();
  root.appendChild(backdrop);
  modalStack.push(ctrl);
  requestAnimationFrame(() => {
    // Never steal focus if the user already tapped into the modal.
    const current = document.activeElement;
    if (current && current !== modal && modal.contains(current)) return;
    let focusable = null;
    if (initialFocus) {
      focusable =
        typeof initialFocus === "string"
          ? modal.querySelector(initialFocus)
          : initialFocus;
      if (focusable && typeof focusable.focus !== "function") focusable = null;
    }
    if (!focusable && autoFocus)
      focusable = modal.querySelector(
        "input:not([type=hidden]), select, textarea, button.btn-primary",
      );
    if (focusable) {
      focusable.focus();
      if (selectInitial && typeof focusable.select === "function") {
        try {
          focusable.select();
        } catch {}
      }
    } else {
      modal.focus();
    }
  });
  return ctrl;
}
export function closeAllModals() {
  [...modalStack].reverse().forEach((m) => m.close());
}

export function confirmDialog({
  title = "Are you sure?",
  message = "",
  confirmText = "Confirm",
  cancelText = "Cancel",
  danger = false,
  iconName = "alert",
} = {}) {
  return new Promise((resolve) => {
    let settled = false;
    const ctrl = openModal({
      title,
      size: "sm",
      iconName,
      body: `<p style="color:var(--muted);font-size:13.5px;line-height:1.6">${esc(message)}</p>`,
      footer: `<button class="btn" data-cancel>${esc(cancelText)}</button><button class="btn ${danger ? "btn-danger" : "btn-primary"}" data-confirm>${esc(confirmText)}</button>`,
      initialFocus: "[data-confirm]",
      onClose: () => {
        if (!settled) resolve(false);
      },
    });
    $("[data-cancel]", ctrl.footer).addEventListener("click", () => {
      settled = true;
      ctrl.close();
      resolve(false);
    });
    $("[data-confirm]", ctrl.footer).addEventListener("click", () => {
      settled = true;
      ctrl.close();
      resolve(true);
    });
  });
}

// ── context menu ─────────────────────────────────────────────────────────
let activeCtx = null;
export function closeContextMenu() {
  if (activeCtx) {
    activeCtx.remove();
    activeCtx = null;
  }
}
export function openContextMenu(x, y, items) {
  closeContextMenu();
  const menu = h(`<div class="ctx-menu" role="menu"></div>`);
  for (const item of items) {
    if (!item) continue;
    if (item.separator) {
      menu.appendChild(
        h(
          '<div style="height:1px;background:var(--border);margin:5px 4px"></div>',
        ),
      );
      continue;
    }
    const btn = h(
      `<button class="ctx-item ${item.danger ? "danger" : ""}" role="menuitem">${icon(item.icon || "sparkles", "sm")}<span>${esc(item.label)}</span></button>`,
    );
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      closeContextMenu();
      if (item.onClick) item.onClick();
    });
    menu.appendChild(btn);
  }
  document.body.appendChild(menu);
  const rect = menu.getBoundingClientRect();
  const vw = window.innerWidth,
    vh = window.innerHeight;
  const px = Math.min(x, vw - rect.width - 10);
  const py = Math.min(y, vh - rect.height - 10);
  menu.style.left = `${Math.max(8, px)}px`;
  menu.style.top = `${Math.max(8, py)}px`;
  activeCtx = menu;
}
document.addEventListener("click", () => closeContextMenu());
document.addEventListener("scroll", () => closeContextMenu(), true);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeContextMenu();
});
