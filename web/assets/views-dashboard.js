// GMC FinancePro — dashboard, items, archive, history, offline sync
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
  MODULES,
  MODULE_KEYS,
  fmtMoney,
  fmtSigned,
  fmtDate,
  timeAgo,
  todayISO,
  uid,
  safeParse,
  normalizeAudit,
  normalizeItem,
  recalcAudit,
  sumItems,
  setAuditLocal,
  findItem,
  isPinned,
  togglePinned,
  loadSnapshots,
  loadHistory,
  fetchAudit,
  saveAuditNow,
  queuePendingHistory,
  removePendingAt,
  syncPendingHistory,
  loadEntities,
  downloadJson,
  pickFile,
  bus,
  cacheSnapshotState,
  pinnedList,
} from "./core.js";

const TAB_META = {
  mainshop: {
    key: "mainshop",
    label: "Inventory",
    icon: "wallet",
    prefix: "inv",
  },
  people: { key: "people", label: "People", icon: "users", prefix: "ppl" },
  bashi: { key: "bashi", label: "Capital", icon: "trending", prefix: "cap" },
  history: { key: "history", label: "History", icon: "history", prefix: "his" },
};

let configCache = null;
async function ensureConfig() {
  if (configCache) return configCache;
  const cached = storage.get("cached_config", null);
  if (cached) configCache = cached;
  const res = await api("/api/config/", { silent: true });
  if (res.ok && Array.isArray(res.data)) {
    configCache = res.data;
    storage.set("cached_config", res.data);
  }
  return configCache || [];
}

function currentTabFromQuery(query) {
  const raw = (query && query.get("tab")) || "mainshop";
  const norm =
    raw === "inventory" ? "mainshop" : raw === "capital" ? "bashi" : raw;
  return TAB_META[norm] ? norm : "mainshop";
}

export function computeMetrics(audit) {
  const a = audit || { mainshop: [], people: [], bashi: [] };
  const ms = sumItems(a.mainshop),
    pp = sumItems(a.people),
    bs = sumItems(a.bashi);
  const current = ms + bs - pp;
  const prevSum =
    sumItemsOf(a.mainshop, "previous_amount") +
    sumItemsOf(a.bashi, "previous_amount") -
    sumItemsOf(a.people, "previous_amount");
  const startSum =
    sumItemsOf(a.mainshop, "starting_balance") +
    sumItemsOf(a.bashi, "starting_balance") -
    sumItemsOf(a.people, "starting_balance");
  const prev = a.previous_override
    ? Number(a.previous_amount) || 0
    : prevSum;
  const start = a.starting_override
    ? Number(a.starting_balance) || 0
    : startSum;
  const daily = current - prev;
  const growth = start === 0 ? 0 : ((current - start) / Math.abs(start)) * 100;
  const dayPct = prev === 0 ? 0 : (daily / Math.abs(prev)) * 100;
  return {
    ms,
    pp,
    bs,
    mainshop: ms,
    people: pp,
    bashi: bs,
    current,
    prev,
    start,
    daily,
    growth,
    dayPct,
    gross: Math.abs(ms) + Math.abs(bs) + Math.abs(pp),
  };
}
function sumItemsOf(items, field) {
  return (items || []).reduce(
    (acc, it) =>
      acc + (Number(it[field] !== undefined ? it[field] : it.amount) || 0),
    0,
  );
}

function openVerifyPasswordModal() {
  return new Promise((resolve) => {
    let settled = false;
    let ctrl = null;
    const finish = (val) => {
      if (settled) return;
      settled = true;
      try {
        ctrl?.close();
      } catch {}
      resolve(val);
    };
    const body = h(`<form class="stack" id="override-verify-form" novalidate>
      <p class="small muted" style="line-height:1.55;margin:0">Changing the locked Starting Balance requires your account password. Enter it to unlock the override.</p>
      <div class="field"><label for="override-pw">Account password</label><input class="input" id="override-pw" type="password" autocomplete="current-password" placeholder="Your password" /></div>
      <div class="setup-result" data-verify-msg></div>
    </form>`);
    ctrl = openModal({
      title: "Security key",
      iconName: "lock",
      size: "sm",
      body,
      footer: `<button class="btn" data-cancel-verify>Abort</button><button class="btn btn-primary" id="override-verify-btn">${icon("check", "sm")} Verify</button>`,
      onClose: () => finish(false),
    });
    const input = $("#override-pw", body);
    const msg = $("[data-verify-msg]", body);
    const btn = $("#override-verify-btn", ctrl.footer);
    const verify = async () => {
      const password = input.value;
      if (!password) {
        msg.textContent = "Enter your password to continue.";
        msg.className = "setup-result err";
        input.focus();
        return;
      }
      btn.disabled = true;
      msg.textContent = "Verifying…";
      msg.className = "setup-result";
      const res = await api("/api/auth/verify-password/", {
        method: "POST",
        body: { password },
        silent: true,
      });
      btn.disabled = false;
      if (res.ok && res.data && res.data.valid) {
        finish(true);
        return;
      }
      msg.textContent = res.networkError
        ? "Cannot verify while offline — connect to the server first."
        : res.error || "Invalid password";
      msg.className = "setup-result err";
      input.select();
    };
    btn.addEventListener("click", verify);
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        verify();
      }
    });
    $("[data-cancel-verify]", ctrl.footer).addEventListener("click", () =>
      finish(false),
    );
    setTimeout(() => input.focus(), 60);
  });
}

function openOverrideValueModal({ title, label, initial, hint }) {
  return new Promise((resolve) => {
    let settled = false;
    let ctrl = null;
    const finish = (val) => {
      if (settled) return;
      settled = true;
      resolve(val);
    };
    const body = h(`<form class="stack" id="override-value-form" novalidate>
      <p class="small muted" style="line-height:1.55;margin:0">${esc(hint || "")}</p>
      <div class="field"><label for="override-value">${esc(label)}</label><input class="input mono" id="override-value" type="number" step="0.01" inputmode="decimal" value="${Number(initial) || 0}" /></div>
    </form>`);
    ctrl = openModal({
      title,
      iconName: "edit",
      size: "sm",
      body,
      footer: `<button class="btn" data-cancel-override>Cancel</button><button class="btn btn-primary" id="override-save-btn">${icon("check", "sm")} Apply override</button>`,
      onClose: () => finish(null),
    });
    const input = $("#override-value", body);
    const apply = () => {
      const raw = input.value;
      if (raw === "" || Number.isNaN(Number(raw))) {
        input.focus();
        return;
      }
      finish(Number(raw));
      ctrl.close();
    };
    $("#override-save-btn", ctrl.footer).addEventListener("click", apply);
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        apply();
      }
    });
    $("[data-cancel-override]", ctrl.footer).addEventListener("click", () => {
      finish(null);
      ctrl.close();
    });
    setTimeout(() => {
      input.focus();
      input.select();
    }, 60);
  });
}

function sparklineSvg(values, width = 260, height = 44) {
  if (!values.length) values = [0, 0];
  if (values.length === 1) values = [values[0], values[0]];
  const min = Math.min(...values),
    max = Math.max(...values);
  const span = max - min || Math.max(1, Math.abs(max));
  const pts = values.map((v, i) => {
    const x = (i / (values.length - 1)) * width;
    const y = height - 5 - ((v - min) / span) * (height - 12);
    return [Number(x.toFixed(2)), Number(y.toFixed(2))];
  });
  // smooth curve via simple catmull-like midpoints
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 1; i < pts.length; i++) {
    const [px, py] = pts[i - 1],
      [cx, cy] = pts[i];
    const mx = (px + cx) / 2;
    d += ` C${mx},${py} ${mx},${cy} ${cx},${cy}`;
  }
  const area = `${d} L${pts[pts.length - 1][0]},${height} L${pts[0][0]},${height} Z`;
  return `<svg class="spark" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" aria-hidden="true">
    <path class="area" d="${area}"></path><path class="line" d="${d}"></path></svg>`;
}

function trendSeries() {
  const snaps = (S.snapshots || [])
    .slice()
    .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
  const values = [];
  for (const s of snaps) values.push(Number(s.current_total) || 0);
  const m = computeMetrics(S.audit);
  values.push(m.current);
  if (values.length < 2) values.unshift(m.prev);
  if (values.length < 2) values.unshift(m.start);
  if (values.length > 10) return values.slice(-10);
  return values;
}

// ── item editor ───────────────────────────────────────────────────────────
export function openItemEditor(module, item = null, onDone) {
  const meta = MODULES[module];
  const isNew = !item;
  const draft = item
    ? { ...item }
    : {
        id: `${TAB_META[module].prefix}-${uid().slice(-6)}`,
        name: "",
        amount: 0,
        previous_amount: 0,
        starting_balance: 0,
        note: "",
        pinned: false,
      };
  const body = h(`<form class="stack" id="item-form" novalidate>
    <div class="field">
      <label for="item-name">Name</label>
      <input class="input" id="item-name" required maxlength="80" placeholder="${module === "mainshop" ? "e.g. Showroom stock" : module === "people" ? "e.g. Supplier payables" : "e.g. Operating capital"}" value="${esc(draft.name)}" />
    </div>
    <div class="field">
      <label for="item-amount">Current amount (₦)</label>
      <input class="input mono" id="item-amount" type="number" step="0.01" inputmode="decimal" value="${Number(draft.amount) || 0}" />
    </div>
    <div class="field-row">
      <div class="field">
        <label for="item-prev">Previous amount (₦)</label>
        <input class="input mono" id="item-prev" type="number" step="0.01" inputmode="decimal" value="${Number(draft.previous_amount) || 0}" />
      </div>
      <div class="field">
        <label for="item-start">Starting balance (₦)</label>
        <input class="input mono" id="item-start" type="number" step="0.01" inputmode="decimal" value="${Number(draft.starting_balance) || 0}" />
      </div>
    </div>
    <div class="field">
      <label for="item-note">Note <span class="faint">(optional)</span></label>
      <textarea class="textarea" id="item-note" maxlength="200" placeholder="Short context shown on the card">${esc(draft.note || "")}</textarea>
    </div>
    <label class="checkline"><input type="checkbox" id="item-pinned" ${draft.pinned || isPinned(module, draft.id) ? "checked" : ""} /> Pin this item to the top of ${esc(meta.label)}</label>
    <div class="field-row" style="grid-template-columns:1fr 1fr">
      <div class="field"><label>Current total impact</label><div class="mono" style="font-size:18px;font-weight:700">${fmtSigned((meta.sign || 1) * (Number(draft.amount) || 0))}</div></div>
      <div class="field"><label>Change vs previous</label><div class="mono" id="item-delta" style="font-size:18px;font-weight:700;color:${Number(draft.amount) - Number(draft.previous_amount) >= 0 ? "var(--ok)" : "#ff8fa1"}">${fmtSigned((Number(draft.amount) || 0) - (Number(draft.previous_amount) || 0))}</div></div>
    </div>
  </form>`);
  const ctrl = openModal({
    title: isNew ? `Add ${meta.label} item` : `Edit ${meta.label} item`,
    iconName: meta.icon,
    body,
    footer: `<button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="item-save">${icon("check", "sm")} ${isNew ? "Add item" : "Save changes"}</button>`,
  });
  const nameInput = $("#item-name", body);
  const amountInput = $("#item-amount", body);
  const prevInput = $("#item-prev", body);
  const startInput = $("#item-start", body);
  const noteInput = $("#item-note", body);
  const pinInput = $("#item-pinned", body);
  const deltaEl = $("#item-delta", body);
  function refreshDelta() {
    const d = (Number(amountInput.value) || 0) - (Number(prevInput.value) || 0);
    deltaEl.textContent = fmtSigned(d);
    deltaEl.style.color = d >= 0 ? "var(--ok)" : "#ff8fa1";
  }
  [amountInput, prevInput].forEach((i) =>
    i.addEventListener("input", refreshDelta),
  );
  async function save() {
    const name = nameInput.value.trim();
    if (!name) {
      toast.warning("Name required", "Give this item a name before saving.");
      nameInput.focus();
      return;
    }
    const amount = Number(amountInput.value);
    if (Number.isNaN(amount)) {
      toast.warning("Invalid amount", "Amount must be a number.");
      amountInput.focus();
      return;
    }
    const previous_amount = Number(prevInput.value) || 0;
    const starting_balance = Number(startInput.value) || 0;
    const updated = normalizeItem({
      ...draft,
      name,
      amount,
      previous_amount,
      starting_balance,
      note: noteInput.value.trim(),
      pinned: pinInput.checked,
    });
    const list = S.audit[module] || (S.audit[module] = []);
    const idx = list.findIndex((it) => String(it.id) === String(draft.id));
    if (idx >= 0) list[idx] = updated;
    else list.push(updated);
    // keep localStorage pinned_items in sync with the checkbox
    const pl = pinnedList();
    const pid = `${module}/${updated.id}`;
    const has = pl.includes(pid);
    if (pinInput.checked && !has) pl.push(pid);
    if (!pinInput.checked && has) pl.splice(pl.indexOf(pid), 1);
    if (!pinInput.checked) updated.pinned = false;
    storage.set("pinned_items", pl);
    recalcAudit(S.audit);
    setAuditLocal(S.audit);
    ctrl.close();
    toast.success(
      isNew ? "Item added" : "Item updated",
      `${updated.name} · ${fmtMoney(updated.amount)}`,
    );
    if (onDone) onDone(updated);
    bus.emit("audit-dirty");
    const res = await saveAuditNow();
    if (res.ok) {
      // refresh sidebar and totals; current view re-renders via audit event handled locally
      bus.emit("data-changed");
    } else if (res.networkError) {
      toast.warning(
        "Saved locally",
        "Server unreachable. Your change is cached and will sync on next save.",
      );
    }
  }
  $("#item-save", ctrl.footer).addEventListener("click", save);
  body.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && e.target.tagName === "INPUT") {
      e.preventDefault();
      save();
    }
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
      e.preventDefault();
      save();
    }
  });
  setTimeout(() => {
    nameInput.focus();
    nameInput.select();
  }, 40);
}

export async function deleteItem(module, item, onDone) {
  const meta = MODULES[module];
  const ok = await confirmDialog({
    title: `Delete ${meta.label} item?`,
    message: `“${item.name}” (${fmtMoney(item.amount)}) will be removed from your dashboard. Ledger transactions already recorded for this entity remain in the ledger unless you clear them.`,
    confirmText: "Delete item",
    danger: true,
    iconName: "trash",
  });
  if (!ok) return;
  const list = S.audit[module] || [];
  const idx = list.findIndex((it) => String(it.id) === String(item.id));
  if (idx >= 0) list.splice(idx, 1);
  const pl = pinnedList().filter((x) => x !== `${module}/${item.id}`);
  storage.set("pinned_items", pl);
  recalcAudit(S.audit);
  setAuditLocal(S.audit);
  toast.success("Item deleted", `${item.name} removed.`);
  if (onDone) onDone();
  bus.emit("audit-dirty");
  await saveAuditNow(false);
  bus.emit("data-changed");
}

async function togglePinItem(module, item) {
  const pinned = togglePinned(module, item.id);
  item.pinned = pinned;
  setAuditLocal(S.audit);
  toast.info(
    pinned ? "Pinned" : "Unpinned",
    pinned ? `${item.name} moves to the top.` : `${item.name} unpinned.`,
  );
  bus.emit("audit-dirty");
  saveAuditNow(false).catch(() => {});
  bus.emit("data-changed");
}

// ── snapshot & history modals ─────────────────────────────────────────────
function parseSnapData(raw) {
  if (!raw) return null;
  if (typeof raw === "string") return safeParse(raw, null);
  return raw;
}
export function openSnapshotModal(snap, { onRestore, onDelete } = {}) {
  const data = parseSnapData(snap.data) || {};
  const norm = normalizeAudit(data);
  const m = computeMetrics(norm);
  const rows = MODULE_KEYS.map((key) => {
    const meta = MODULES[key];
    const items = norm[key] || [];
    return `<div class="snap-section">
      <div class="row between" style="gap:8px">
        <div class="row gap-sm"><span class="mark ${key}"></span><strong style="font-size:13px">${esc(meta.label)}</strong><span class="chip">${items.length} item${items.length === 1 ? "" : "s"}</span></div>
        <span class="mono strong">${fmtMoney(m[key])}</span>
      </div>
      ${items.length ? items.map((it) => `<div class="snap-row"><span>${esc(it.name)}${it.note ? ` <span class="faint tiny">· ${esc(it.note)}</span>` : ""}</span><span class="mono">${fmtMoney(it.amount)}</span></div>`).join("") : `<div class="snap-row"><span class="faint">No items recorded</span></div>`}
    </div>`;
  }).join("");
  const ctrl = openModal({
    title: `Snapshot #${snap.id}`,
    iconName: "archive",
    size: "lg",
    body: `<div class="row wrap gap-sm" style="margin-bottom:6px">
        <span class="chip accent">${icon("archive", "sm")} Archive snapshot</span>
        <span class="chip">${icon("clock", "sm")} ${esc(fmtDate(snap.created_at, true))}</span>
        <span class="chip ok">${icon("wallet", "sm")} Net worth ${fmtMoney(snap.current_total ?? m.current)}</span>
      </div>
      ${snap.note ? `<p class="muted" style="font-size:13px">“${esc(snap.note)}”</p>` : ""}
      <div class="kpi-grid" style="grid-template-columns:repeat(3,minmax(0,1fr));margin:14px 0 4px">
        <div class="stat-card" style="padding:14px"><div class="stat-label">Net worth</div><div class="stat-value" style="font-size:20px">${fmtMoney(snap.current_total ?? m.current)}</div></div>
        <div class="stat-card" style="padding:14px"><div class="stat-label">Total in</div><div class="stat-value" style="font-size:20px">${fmtMoney(m.ms + m.bs)}</div></div>
        <div class="stat-card" style="padding:14px"><div class="stat-label">Payables</div><div class="stat-value" style="font-size:20px">${fmtMoney(m.pp)}</div></div>
      </div>
      ${rows}`,
    footer: `<button class="btn" data-close>Close</button>
      ${onDelete ? `<button class="btn btn-danger" data-del>${icon("trash", "sm")} Delete</button>` : ""}
      ${onRestore ? `<button class="btn btn-primary" data-restore>${icon("refresh", "sm")} Restore this snapshot</button>` : ""}`,
  });
  if (onRestore)
    $("[data-restore]", ctrl.footer)?.addEventListener("click", async () => {
      ctrl.close();
      await onRestore(snap);
    });
  if (onDelete)
    $("[data-del]", ctrl.footer)?.addEventListener("click", async () => {
      ctrl.close();
      await onDelete(snap);
    });
}
export function openHistoryModal(entry, { onRestore } = {}) {
  const data = parseSnapData(entry.data) || {};
  const norm = normalizeAudit(data);
  const m = computeMetrics(norm);
  const ledger = parseSnapData(entry.ledger) || {};
  const totalItems = MODULE_KEYS.reduce(
    (n, k) => n + (norm[k] || []).length,
    0,
  );
  const ctrl = openModal({
    title: `History entry #${entry.id}`,
    iconName: "history",
    size: "lg",
    body: `<div class="row wrap gap-sm" style="margin-bottom:6px">
        <span class="chip ok">${icon("history", "sm")} Saved history</span>
        <span class="chip">${icon("clock", "sm")} ${esc(fmtDate(entry.created_at, true))}</span>
        <span class="chip accent">${icon("wallet", "sm")} Grand total ${fmtMoney(entry.grand_total ?? m.current)}</span>
        <span class="chip ${Number(entry.dailyProfit ?? entry.daily_profit) >= 0 ? "ok" : "danger"}">${icon("trending", "sm")} Daily profit ${fmtSigned(entry.dailyProfit ?? entry.daily_profit ?? 0)}</span>
      </div>
      <div class="kpi-grid" style="grid-template-columns:repeat(3,minmax(0,1fr));margin:14px 0 4px">
        <div class="stat-card" style="padding:14px"><div class="stat-label">Net worth</div><div class="stat-value" style="font-size:20px">${fmtMoney(m.current)}</div></div>
        <div class="stat-card" style="padding:14px"><div class="stat-label">Items captured</div><div class="stat-value" style="font-size:20px">${totalItems}</div></div>
        <div class="stat-card" style="padding:14px"><div class="stat-label">Ledger counts</div><div class="stat-value" style="font-size:20px">${MODULE_KEYS.map((k) => Number(ledger[k] ?? 0)).reduce((a, b) => a + b, 0)}</div></div>
      </div>
      ${MODULE_KEYS.map((key) => {
        const items = norm[key] || [];
        return `<div class="snap-section">
          <div class="row between"><div class="row gap-sm"><span class="mark ${key}"></span><strong style="font-size:13px">${esc(MODULES[key].label)}</strong><span class="chip">${items.length} item${items.length === 1 ? "" : "s"} · ${Number(ledger[key] ?? 0)} ledger tx</span></div><span class="mono strong">${fmtMoney(m[key])}</span></div>
          ${items.length ? items.map((it) => `<div class="snap-row"><span>${esc(it.name)}</span><span class="mono">${fmtMoney(it.amount)}</span></div>`).join("") : `<div class="snap-row"><span class="faint">No items captured</span></div>`}
        </div>`;
      }).join("")}`,
    footer: `<button class="btn" data-close>Close</button>${onRestore ? `<button class="btn btn-primary" data-restore>${icon("refresh", "sm")} Restore history</button>` : ""}`,
  });
  if (onRestore)
    $("[data-restore]", ctrl.footer)?.addEventListener("click", async () => {
      ctrl.close();
      await onRestore(entry);
    });
}

export function openSaveSnapshotModal(onDone) {
  const m = computeMetrics(S.audit);
  const body = h(`<form class="stack" id="snap-form">
    <div class="field">
      <label for="snap-note">Note <span class="faint">(optional)</span></label>
      <input class="input" id="snap-note" maxlength="120" placeholder="e.g. End of week close" />
    </div>
    <div class="field">
      <label>Captured total</label>
      <div class="panel" style="padding:13px 15px;display:flex;align-items:center;justify-content:space-between">
        <span class="muted small">Net worth will be stored with this snapshot</span>
        <strong class="mono" style="font-size:18px">${fmtMoney(m.current)}</strong>
      </div>
    </div>
    <p class="tiny faint">Snapshots are immutable copies of your whole dashboard. They power the ARCHIVE list and can be restored at any time. Up to 50 are kept per user.</p>
  </form>`);
  const ctrl = openModal({
    title: "Save archive snapshot",
    iconName: "archive",
    body,
    footer: `<button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="snap-save">${icon("save", "sm")} Save snapshot</button>`,
  });
  $("#snap-save", ctrl.footer).addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    const note =
      $("#snap-note", body).value.trim() ||
      `Snapshot · ${fmtDate(new Date().toISOString())}`;
    const res = await api("/api/snapshot/save/", {
      method: "POST",
      body: { data: snapshotAuditPayload(), note, current_total: m.current },
    });
    btn.disabled = false;
    if (!res.ok) {
      if (res.networkError)
        toast.warning(
          "Offline",
          "Snapshots need a server connection. Try again once you are back online.",
        );
      else toast.error("Snapshot failed", res.error);
      return;
    }
    ctrl.close();
    toast.success("Snapshot saved", note);
    await loadSnapshots();
    if (onDone) onDone(res.data);
  });
}
function snapshotAuditPayload() {
  const a = S.audit;
  return {
    mainshop: a.mainshop,
    people: a.people,
    bashi: a.bashi,
    labels: a.labels || {},
    timestamps: a.timestamps || {},
    liquidity: a.liquidity,
    current_total: a.current_total,
    previous_amount: a.previous_amount,
    starting_balance: a.starting_balance,
  };
}
export async function saveSnapshotQuick(note) {
  const m = computeMetrics(S.audit);
  const res = await api("/api/snapshot/save/", {
    method: "POST",
    body: {
      data: snapshotAuditPayload(),
      note: note || `Quick snapshot · ${fmtDate(new Date().toISOString())}`,
      current_total: m.current,
    },
  });
  if (res.ok) {
    await loadSnapshots();
    toast.success("Snapshot saved", res.data?.note || "Archive updated");
    bus.emit("snapshots");
    return true;
  }
  toast.error(
    "Snapshot failed",
    res.networkError ? "Server unreachable." : res.error,
  );
  return false;
}

export function openSaveHistoryModal(onDone) {
  const m = computeMetrics(S.audit);
  const ledgerCounts = {};
  for (const k of MODULE_KEYS) {
    const ents = (S.entities || []).filter((e) => e.module === k);
    ledgerCounts[k] = ents.reduce((n, e) => n + (Number(e.tx_count) || 0), 0);
  }
  const body = h(`<form class="stack" id="hist-form">
    <div class="field-row">
      <div class="panel" style="padding:13px 15px"><div class="tiny faint" style="text-transform:uppercase;letter-spacing:.08em">Grand total</div><strong class="mono" style="font-size:20px">${fmtMoney(m.current)}</strong></div>
      <div class="panel" style="padding:13px 15px"><div class="tiny faint" style="text-transform:uppercase;letter-spacing:.08em">Daily profit</div><strong class="mono" style="font-size:20px;color:${m.daily >= 0 ? "var(--ok)" : "#ff8fa1"}">${fmtSigned(m.daily)}</strong></div>
    </div>
    <div class="field">
      <label for="hist-note">Label <span class="faint">(optional)</span></label>
      <input class="input" id="hist-note" maxlength="120" placeholder="e.g. Friday close" />
    </div>
    <p class="tiny faint">History entries capture your dashboard, ledger activity counts, grand total and daily profit. Offline saves are queued and synced later.</p>
  </form>`);
  const ctrl = openModal({
    title: "Save history entry",
    iconName: "history",
    body,
    footer: `<button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="hist-save">${icon("save", "sm")} Save history</button>`,
  });
  $("#hist-save", ctrl.footer).addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    const label = $("#hist-note", body).value.trim();
    const entry = {
      id: `local_${uid()}`,
      data: snapshotAuditPayload(),
      ledger: ledgerCounts,
      grand_total: m.current,
      dailyProfit: m.daily,
      daily_profit: m.daily,
      created_at: new Date().toISOString(),
      note: label || "History entry",
      _snapshotSynced: false,
    };
    const res = await api("/api/history/save/", {
      method: "POST",
      body: entry,
      silent: true,
    });
    if (res.ok) {
      // also snapshot so archive on other devices reflects this save
      await api("/api/snapshot/save/", {
        method: "POST",
        body: {
          data: entry.data,
          note: label || `History save · ${fmtDate(entry.created_at)}`,
          current_total: entry.grand_total,
        },
        silent: true,
      });
      ctrl.close();
      toast.success(
        "History saved",
        `${fmtMoney(entry.grand_total)} captured.`,
      );
      await Promise.all([loadHistory(), loadSnapshots()]);
      if (onDone) onDone();
    } else if (res.networkError) {
      queuePendingHistory(entry);
      ctrl.close();
      toast.warning(
        "Queued offline",
        "History entry saved locally. Use Sync Now once you are back online.",
      );
      if (onDone) onDone();
    } else {
      btn.disabled = false;
      toast.error("Save failed", res.error || "Could not save history entry.");
    }
  });
}

// ── dashboard page ────────────────────────────────────────────────────────
export function renderDashboard(main, ctx = {}) {
  const { navigate, query } = ctx;
  let tab = currentTabFromQuery(query);
  const page = h(`<div class="page page-enter"></div>`);
  main.innerHTML = "";
  main.appendChild(page);
  let unsubs = [];
  let configRows = null;
  let overrideUnlocked = false;
  let overrideBusy = false;

  function cleanup() {
    unsubs.forEach((fn) => {
      try {
        fn();
      } catch {}
    });
    unsubs = [];
  }

  function goTab(next) {
    if (!TAB_META[next]) return;
    const prevKey = `scroll:dashboard:${tab}`;
    sessionStorage.setItem(prevKey, String(window.scrollY || 0));
    tab = next;
    const url = `/dashboard?tab=${encodeURIComponent(tab)}`;
    try {
      history.replaceState({}, "", url);
    } catch {}
    if (ctx.onQueryChange) ctx.onQueryChange(tab);
    paint();
    requestAnimationFrame(() => {
      const y = Number(sessionStorage.getItem(`scroll:dashboard:${tab}`) || 0);
      window.scrollTo(0, y);
    });
    maybeLoadConfig();
  }

  function maybeLoadConfig() {
    ensureConfig().then((rows) => {
      configRows = rows || [];
      const el = $("#formula-chips", page);
      if (el) {
        el.innerHTML = (
          configRows.length
            ? configRows
            : [
                {
                  key: "total",
                  label: "Net Worth",
                  formula: "mainshop + bashi - people",
                },
              ]
        )
          .map(
            (r) =>
              `<span class="formula-chip" title="${esc(r.label)}"><span class="faint">${esc(r.label)}</span> = ${esc(r.formula || "—")}</span>`,
          )
          .join("");
      }
    });
  }

  function kpiAndSide() {
    const m = computeMetrics(S.audit);
    const deltaClass = m.daily > 0 ? "up" : m.daily < 0 ? "down" : "flat";
    const growthClass = m.growth > 0 ? "up" : m.growth < 0 ? "down" : "flat";
    const series = trendSeries();
    const a_override_prev = Boolean(S.audit && S.audit.previous_override);
    const denom = Math.max(1, Math.abs(m.ms) + Math.abs(m.bs) + Math.abs(m.pp));
    const p1 = (Math.abs(m.ms) / denom) * 100,
      p2 = p1 + (Math.abs(m.bs) / denom) * 100;
    const donut = `conic-gradient(#7c5cff 0 ${p1.toFixed(1)}%, #00d4a6 ${p1.toFixed(1)}% ${p2.toFixed(1)}%, #ff5c9d ${p2.toFixed(1)}% 100%)`;
    const startLocked = !overrideUnlocked;
    const overrideRow = `
      <div class="kpi-grid" style="grid-template-columns:repeat(2,minmax(0,1fr));margin-top:-6px">
        <div class="kpi-card" data-kpi-override="starting" role="button" tabindex="0" title="Double-click to edit Starting Balance" style="cursor:pointer">
          <div class="kpi-top"><div class="kpi-label">Starting balance</div><div class="kpi-ico">${icon(startLocked ? "lock" : "unlock")}</div></div>
          <div class="kpi-value">${fmtMoney(m.start)}</div>
          <div class="kpi-foot">
            <span class="kpi-delta ${startLocked ? "flat" : "up"}">${startLocked ? "Locked" : "Unlocked"}</span>
            <span>2x to Edit</span>
          </div>
        </div>
        <div class="kpi-card" data-kpi-override="previous" role="button" tabindex="0" title="Double-click to edit Previous Total" style="cursor:pointer">
          <div class="kpi-top"><div class="kpi-label">Previous total</div><div class="kpi-ico">${icon("history")}</div></div>
          <div class="kpi-value">${fmtMoney(m.prev)}</div>
          <div class="kpi-foot">
            <span class="kpi-delta flat">${a_override_prev ? "Manual override" : "Last finalized"}</span>
            <span>2x to Edit</span>
          </div>
        </div>
      </div>`;
    return `
      <div id="kpi-wrap">
      <div class="kpi-grid">
        <div class="kpi-card hero">
          <div class="kpi-top"><div class="kpi-label">Net worth</div><div class="kpi-ico">${icon("sparkles")}</div></div>
          <div class="kpi-value">${fmtMoney(m.current)}</div>
          ${sparklineSvg(series)}
          <div class="kpi-foot">
            <span class="kpi-delta ${deltaClass}">${icon(m.daily >= 0 ? "arrowUp" : "arrowDown", "sm")} ${fmtSigned(m.daily)}</span>
            <span>vs previous ${fmtMoney(m.prev)}</span>
          </div>
        </div>
        <div class="kpi-card">
          <div class="kpi-top"><div class="kpi-label">Liquidity</div><div class="kpi-ico">${icon("wallet")}</div></div>
          <div class="kpi-value">${fmtMoney(m.current)}</div>
          <div class="kpi-foot"><span class="chip ok">${icon("layers", "sm")} live</span><span>Inventory + Capital − People</span></div>
        </div>
        <div class="kpi-card">
          <div class="kpi-top"><div class="kpi-label">Daily profit</div><div class="kpi-ico">${icon("trending")}</div></div>
          <div class="kpi-value" style="color:${m.daily >= 0 ? "var(--ok)" : "#ff8fa1"}">${fmtSigned(m.daily)}</div>
          <div class="kpi-foot"><span class="kpi-delta ${deltaClass}">${m.dayPct >= 0 ? "+" : ""}${m.dayPct.toFixed(1)}%</span><span>day over day</span></div>
        </div>
        <div class="kpi-card">
          <div class="kpi-top"><div class="kpi-label">Growth vs start</div><div class="kpi-ico">${icon("flame")}</div></div>
          <div class="kpi-value">${m.growth >= 0 ? "+" : ""}${m.growth.toFixed(1)}%</div>
          <div class="kpi-foot"><span class="kpi-delta ${growthClass}">${icon(m.growth >= 0 ? "arrowUp" : "arrowDown", "sm")} ${fmtMoney(m.current - m.start)}</span><span>from ${fmtMoney(m.start)}</span></div>
        </div>
      </div>
      ${overrideRow}
      </div>`;
  }

  function sidePanel() {
    const m = computeMetrics(S.audit);
    const denom = Math.max(1, Math.abs(m.ms) + Math.abs(m.bs) + Math.abs(m.pp));
    const p1 = (Math.abs(m.ms) / denom) * 100,
      p2 = p1 + (Math.abs(m.bs) / denom) * 100;
    const donut = `conic-gradient(#7c5cff 0 ${p1.toFixed(1)}%, #00d4a6 ${p1.toFixed(1)}% ${p2.toFixed(1)}%, #ff5c9d ${p2.toFixed(1)}% 100%)`;
    const pendingCount = (S.pending || []).length;
    return `
      <div class="panel side-panel">
        <div class="panel-head" style="margin-bottom:14px">
          <div><div class="panel-title">${icon("layers", "sm")} Composition</div><div class="panel-sub">How your balance is built</div></div>
        </div>
        <div class="donut-wrap">
          <div class="donut" style="background:${donut}"><div class="donut-center"><div>${fmtMoney(m.current, { compact: true })}<small>net worth</small></div></div></div>
          <div class="legend">
            <div class="legend-row"><span class="swatch" style="background:#7c5cff"></span><span class="lname">Inventory</span><span class="lval">${fmtMoney(m.ms, { compact: true })}</span></div>
            <div class="legend-row"><span class="swatch" style="background:#00d4a6"></span><span class="lname">Capital</span><span class="lval">${fmtMoney(m.bs, { compact: true })}</span></div>
            <div class="legend-row"><span class="swatch" style="background:#ff5c9d"></span><span class="lname">People</span><span class="lval">${fmtMoney(m.pp, { compact: true })}</span></div>
            <div class="divider" style="margin:4px 0"></div>
            <div class="legend-row"><span class="lname">Items tracked</span><span class="lval">${MODULE_KEYS.reduce((n, k) => n + (S.audit[k] || []).length, 0)}</span></div>
          </div>
        </div>
        <div id="formula-chips" class="row wrap gap-sm" style="margin-top:14px">
          ${(configRows || [{ key: "total", label: "Net Worth", formula: "mainshop + bashi - people" }]).map((r) => `<span class="formula-chip"><span class="faint">${esc(r.label)}</span> = ${esc(r.formula || "—")}</span>`).join("")}
        </div>
      </div>
      <div class="panel side-panel">
        <div class="panel-head" style="margin-bottom:12px">
          <div><div class="panel-title">${icon(S.online ? "wifi" : "wifiOff", "sm")} Sync &amp; offline</div><div class="panel-sub">${S.online ? "Connected to server" : "Working from local cache"}</div></div>
          <span class="status-pill ${S.online ? "live" : "offline"}"><span class="dot ${S.online ? "pulse" : ""}"></span>${S.online ? "Online" : "Offline"}</span>
        </div>
        <div class="sync-card">
          <strong>${pendingCount ? `${pendingCount} pending histor${pendingCount === 1 ? "y" : "ies"}` : "Everything is synced"}</strong>
          <p>Last sync: ${S.lastSync ? timeAgo(S.lastSync) : "not yet"} · ${S.snapshots.length} snapshots · ${S.history.length} history entries cached.</p>
          <div class="progress"><span style="width:${pendingCount ? Math.max(12, 100 - pendingCount * 15) : 100}%"></span></div>
          <div class="row gap-sm wrap" style="margin-top:2px">
            <button class="btn btn-soft btn-sm" data-sync-now ${pendingCount === 0 && !S.online ? "disabled" : ""}>${icon("refresh", "sm")} Sync Now</button>
            <button class="btn btn-sm" data-save-snap>${icon("save", "sm")} Snapshot</button>
          </div>
        </div>
      </div>
      <div class="panel side-panel">
        <div class="panel-head" style="margin-bottom:12px">
          <div><div class="panel-title">${icon("sparkles", "sm")} Quick actions</div><div class="panel-sub">Tools &amp; data portability</div></div>
        </div>
        <div class="stack" style="gap:8px">
          <button class="btn btn-soft" data-save-hist style="justify-content:flex-start">${icon("history", "sm")} Save history entry</button>
          <button class="btn" data-export style="justify-content:flex-start">${icon("download", "sm")} Export my data (JSON)</button>
          <button class="btn" data-import style="justify-content:flex-start">${icon("upload", "sm")} Import from JSON</button>
          <button class="btn" data-open-backups style="justify-content:flex-start">${icon("database", "sm")} Server backups</button>
        </div>
      </div>`;
  }

  function itemCard(module, it, index) {
    const meta = MODULES[module];
    const pinned = isPinned(module, it.id) || it.pinned;
    const delta = (Number(it.amount) || 0) - (Number(it.previous_amount) || 0);
    const deltaCls = delta > 0 ? "up" : delta < 0 ? "down" : "";
    const ent = (S.entities || []).find(
      (e) => e.module === module && String(e.entity_key) === String(it.id),
    );
    return `<article class="item-card ${module} ${pinned ? "pinned" : ""}" data-item="${esc(it.id)}" data-module="${module}" style="--i:${index}" tabindex="0" role="button" aria-label="${esc(it.name)} ledger">
      <span class="item-stripe"></span>
      <div class="item-top">
        <div class="item-name">${esc(it.name)} ${pinned ? `<span class="pin-icon" title="Pinned">${icon("pin", "sm")}</span>` : ""}</div>
        <button class="icon-btn sm" data-menu title="More actions" aria-label="More actions">${icon("more", "sm")}</button>
      </div>
      <div class="item-note">${it.note ? esc(it.note) : '<span class="faint">No note</span>'}</div>
      <div class="item-amount">${fmtMoney(it.amount)}</div>
      <div class="item-meta">
        <span class="delta ${deltaCls}">${delta === 0 ? "—" : `${delta > 0 ? "▲" : "▼"} ${fmtSigned(delta)}`} <span class="faint">vs prev</span></span>
        <span>Start ${fmtMoney(it.starting_balance)}</span>
      </div>
      <div class="item-meta" style="margin-top:4px">
        <span>Ledger ${ent ? `<strong class="mono">${fmtMoney(ent.total)}</strong> · ${ent.tx_count} tx` : '<span class="faint">no entries yet</span>'}</span>
      </div>
      <div class="item-actions">
        <button class="btn btn-soft btn-sm" data-open-ledger>${icon("layers", "sm")} Open ledger ${icon("chevronRight", "sm")}</button>
        <span class="spacer"></span>
        <button class="icon-btn sm ${pinned ? "accent" : ""}" data-pin title="${pinned ? "Unpin" : "Pin"}" aria-label="Pin or unpin">${icon("pin", "sm")}</button>
        <button class="icon-btn sm" data-edit title="Edit" aria-label="Edit item">${icon("edit", "sm")}</button>
        <button class="icon-btn sm danger" data-del title="Delete" aria-label="Delete item">${icon("trash", "sm")}</button>
      </div>
    </article>`;
  }

  function moduleTabHtml(module) {
    const meta = MODULES[module];
    const list = (S.audit[module] || []).slice();
    const pins = pinnedList();
    list.sort((a, b) => {
      const pa = isPinned(module, a.id) || a.pinned ? 1 : 0;
      const pb = isPinned(module, b.id) || b.pinned ? 1 : 0;
      if (pa !== pb) return pb - pa;
      return String(a.name).localeCompare(String(b.name));
    });
    const total = sumItems(list);
    return `<section class="panel panel-pad" style="margin-top:18px">
      <div class="section-head">
        <div>
          <div class="section-title"><span class="mark ${module}"></span> ${esc(meta.plural)} <span class="chip">${list.length}</span></div>
          <div class="section-desc">${esc(meta.desc)} · ${esc(meta.label)} total <strong class="mono" style="color:${meta.color}">${fmtMoney(total)}</strong></div>
        </div>
        <div class="row gap-sm wrap">
          <button class="btn" data-save-snap>${icon("archive", "sm")} Snapshot</button>
          <button class="btn btn-primary" data-add-item="${module}">${icon("plus", "sm")} Add ${esc(meta.label)} item</button>
        </div>
      </div>
      <div class="item-grid">
        ${list.map((it, i) => itemCard(module, it, i)).join("")}
        <button class="add-card" data-add-item="${module}" style="--i:${list.length}" aria-label="Add ${esc(meta.label)} item">
          <span class="plus">${icon("plus")}</span><span>Add ${esc(meta.label)} item</span><span class="tiny faint">Swipe a card right to open its ledger</span>
        </button>
      </div>
      ${list.length === 0 ? `<div class="empty"><div class="empty-ico">${icon(meta.icon, "lg")}</div><div><strong>Nothing here yet</strong><br/><span class="small">Add your first ${esc(meta.label.toLowerCase())} item to start tracking.</span></div></div>` : ""}
    </section>`;
  }

  function archiveCard(snap, index) {
    const norm = normalizeAudit(parseSnapData(snap.data) || {});
    const m = computeMetrics(norm);
    const count = MODULE_KEYS.reduce((n, k) => n + (norm[k] || []).length, 0);
    return `<article class="archive-card" data-snap="${snap.id}" style="--i:${index}">
      <div class="archive-head">
        <div class="archive-ico">${icon("archive", "sm")}</div>
        <div style="flex:1;min-width:0">
          <div class="archive-title">${esc(snap.note || `Snapshot #${snap.id}`)}</div>
          <div class="archive-date">#${snap.id} · ${esc(fmtDate(snap.created_at, true))} · ${timeAgo(snap.created_at)}</div>
        </div>
      </div>
      <div class="row between">
        <div><div class="tiny faint" style="text-transform:uppercase;letter-spacing:.08em">Net worth</div><div class="archive-total">${fmtMoney(snap.current_total ?? m.current)}</div></div>
        <div style="text-align:right"><div class="tiny faint">${count} items</div><div class="tiny muted" style="margin-top:3px">In ${fmtMoney(m.ms + m.bs)} · Out ${fmtMoney(m.pp)}</div></div>
      </div>
      <div class="archive-actions">
        <button class="btn btn-sm btn-soft" data-snap-view>${icon("eye", "sm")} View</button>
        <button class="btn btn-sm" data-snap-restore>${icon("refresh", "sm")} Restore</button>
        <button class="btn btn-sm btn-danger" data-snap-del>${icon("trash", "sm")}</button>
      </div>
    </article>`;
  }

  function historyCard(entry, index) {
    const norm = normalizeAudit(parseSnapData(entry.data) || {});
    const m = computeMetrics(norm);
    const profit = Number(entry.dailyProfit ?? entry.daily_profit ?? m.daily);
    return `<article class="archive-card" data-hist="${entry.id}" style="--i:${index}">
      <div class="archive-head">
        <div class="archive-ico history">${icon("history", "sm")}</div>
        <div style="flex:1;min-width:0">
          <div class="archive-title">${esc(entry.note || `History entry #${entry.id}`)}</div>
          <div class="archive-date">#${entry.id} · ${esc(fmtDate(entry.created_at, true))} · ${timeAgo(entry.created_at)}</div>
        </div>
      </div>
      <div class="row between">
        <div><div class="tiny faint" style="text-transform:uppercase;letter-spacing:.08em">Grand total</div><div class="archive-total">${fmtMoney(entry.grand_total ?? m.current)}</div></div>
        <div style="text-align:right"><div class="tiny faint">Daily profit</div><div class="mono strong" style="color:${profit >= 0 ? "var(--ok)" : "#ff8fa1"};margin-top:3px">${fmtSigned(profit)}</div></div>
      </div>
      <div class="archive-actions">
        <button class="btn btn-sm btn-soft" data-hist-view>${icon("eye", "sm")} View</button>
        <button class="btn btn-sm" data-hist-restore>${icon("refresh", "sm")} Restore</button>
      </div>
    </article>`;
  }

  function historyTabHtml() {
    const snaps = (S.snapshots || []).slice();
    const hist = (S.history || []).slice();
    const pending = S.pending || [];
    const pendingHtml = pending.length
      ? `<div class="pending-panel">
      <div class="row between wrap gap-sm">
        <strong>${icon("alert", "sm")} ${pending.length} offline histor${pending.length === 1 ? "y" : "ies"} waiting to sync</strong>
        <button class="btn btn-sm btn-primary" data-sync-now>${icon("refresh", "sm")} Sync Now</button>
      </div>
      ${pending
        .map(
          (p, i) => `<div class="pending-item">
        <span class="chip warn">${icon("clock", "sm")} queued</span>
        <span style="flex:1;min-width:0">${esc(p.note || "Offline entry")} · <span class="mono">${fmtMoney(p.grand_total)}</span></span>
        <button class="icon-btn sm danger" data-pending-drop="${i}" title="Discard queued entry">${icon("close", "sm")}</button>
      </div>`,
        )
        .join("")}
    </div>`
      : "";

    return `<div class="stack" style="gap:18px;margin-top:18px">
      ${pendingHtml}
      <section class="panel panel-pad">
        <div class="section-head">
          <div>
            <div class="section-title"><span class="mark mainshop"></span> Archive · Snapshots <span class="chip">${snaps.length}</span></div>
            <div class="section-desc">Immutable copies of your whole dashboard. Restore any snapshot to roll back instantly.</div>
          </div>
          <div class="row gap-sm wrap">
            <button class="btn btn-primary" data-save-snap>${icon("save", "sm")} Save snapshot</button>
          </div>
        </div>
        ${
          snaps.length
            ? `<div class="history-grid">${snaps.map((s, i) => archiveCard(s, i)).join("")}</div>`
            : `<div class="empty"><div class="empty-ico">${icon("archive", "lg")}</div><div><strong>No snapshots yet</strong><br/><span class="small">Save your first archive snapshot to capture this moment.</span></div></div>`
        }
      </section>
      <section class="panel panel-pad">
        <div class="section-head">
          <div>
            <div class="section-title"><span class="mark bashi"></span> Saved history <span class="chip">${hist.length}</span></div>
            <div class="section-desc">User-triggered history entries with grand total, daily profit and ledger counts. Restoring rewrites live data.</div>
          </div>
          <div class="row gap-sm wrap">
            <button class="btn btn-soft" data-save-hist>${icon("history", "sm")} Save history</button>
          </div>
        </div>
        ${
          hist.length
            ? `<div class="history-grid">${hist.map((e, i) => historyCard(e, i)).join("")}</div>`
            : `<div class="empty"><div class="empty-ico">${icon("history", "lg")}</div><div><strong>No history entries</strong><br/><span class="small">Save a history entry to snapshot totals and ledger activity.</span></div></div>`
        }
      </section>
    </div>`;
  }

  function paint() {
    const tabList = ["mainshop", "people", "bashi", "history"];
    const counts = {
      mainshop: S.audit.mainshop.length,
      people: S.audit.people.length,
      bashi: S.audit.bashi.length,
      history: (S.snapshots || []).length + (S.history || []).length,
    };
    page.innerHTML = `${kpiOnlyHtml()}
      <div class="dash-layout">
        <div class="dash-main">
          <div class="tabs" role="tablist" aria-label="Dashboard sections">
            ${tabList.map((t) => `<button class="tab ${tab === t ? "active" : ""}" data-tab="${t}" role="tab" aria-selected="${tab === t}">${icon(TAB_META[t].icon, "sm")} ${esc(TAB_META[t].label)} <span class="count">${counts[t]}</span></button>`).join("")}
            <span class="spacer"></span>
            <button class="btn btn-sm btn-ghost" data-save-snap title="Save archive snapshot">${icon("archive", "sm")}</button>
          </div>
          <div id="dash-content">${tab === "history" ? historyTabHtml() : moduleTabHtml(tab)}</div>
        </div>
        <aside class="dash-side">${sidePanel()}</aside>
      </div>`;
    bind();
    maybeLoadConfig();
    bus.emit("dashboard-painted", { tab });
  }

  function kpiOnlyHtml() {
    const html = kpiAndSide();
    // kpiAndSide currently includes only KPI grid in its return value before the side panel section
    return html;
  }

  function rerenderContent() {
    const holder = $("#dash-content", page);
    if (!holder) {
      paint();
      return;
    }
    holder.innerHTML =
      tab === "history" ? historyTabHtml() : moduleTabHtml(tab);
    // also update counts + side + kpis lazily by repainting tabs and KPI area
    const tabsEl = $(".tabs", page);
    if (tabsEl) {
      const counts = {
        mainshop: S.audit.mainshop.length,
        people: S.audit.people.length,
        bashi: S.audit.bashi.length,
        history: (S.snapshots || []).length + (S.history || []).length,
      };
      $$("[data-tab]", tabsEl).forEach((btn) => {
        const t = btn.dataset.tab;
        btn.classList.toggle("active", t === tab);
        const c = $(".count", btn);
        if (c) c.textContent = String(counts[t]);
      });
    }
    const kpiHost = $("#kpi-wrap", page);
    if (kpiHost) {
      const tmp = document.createElement("div");
      tmp.innerHTML = kpiOnlyHtml();
      const fresh = tmp.firstElementChild;
      if (fresh && kpiHost.parentNode) kpiHost.parentNode.replaceChild(fresh, kpiHost);
    }
    bindOverrides();
    const side = $(".dash-side", page);
    if (side) side.innerHTML = sidePanel();
    bind();
  }

  async function handleOverride(kind) {
    if (overrideBusy) return;
    overrideBusy = true;
    try {
      if (kind === "starting" && !overrideUnlocked) {
        const ok = await openVerifyPasswordModal();
        if (!ok) return;
        overrideUnlocked = true;
        toast.success("Authorized", "Override confirmed — Starting Balance unlocked.");
        rerenderContent();
        return;
      }
      if (kind === "starting") {
        const value = await openOverrideValueModal({
          title: "Override Starting Balance",
          label: "Starting Balance (₦)",
          initial: S.audit.starting_balance,
          hint: "This override replaces the sum of per-item starting balances until you import or restore fresh data.",
        });
        if (value === null) return;
        S.audit.starting_balance = value;
        S.audit.starting_override = true;
        recalcAudit(S.audit);
        await saveAuditNow(true);
        rerenderContent();
        toast.success("Updated", "Starting balance override applied.");
        return;
      }
      const value = await openOverrideValueModal({
        title: "Override Previous Total",
        label: "Previous Total (₦)",
        initial: S.audit.previous_amount,
        hint: "This override replaces the sum of per-item previous amounts and drives Daily Profit.",
      });
      if (value === null) return;
      S.audit.previous_amount = value;
      S.audit.previous_override = true;
      recalcAudit(S.audit);
      await saveAuditNow(true);
      rerenderContent();
      toast.success("Updated", "Previous total manually adjusted.");
    } finally {
      overrideBusy = false;
    }
  }

  function bindOverrides() {
    $$("[data-kpi-override]", page).forEach((card) => {
      card.addEventListener("dblclick", (e) => {
        e.preventDefault();
        e.stopPropagation();
        handleOverride(card.dataset.kpiOverride);
      });
      card.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          e.stopPropagation();
          handleOverride(card.dataset.kpiOverride);
        }
      });
    });
  }

  function bind() {
    bindOverrides();
    $$("[data-tab]", page).forEach((btn) =>
      btn.addEventListener("click", (e) => {
        e.preventDefault();
        goTab(btn.dataset.tab);
      }),
    );
    $$("[data-add-item]", page).forEach((btn) =>
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        openItemEditor(btn.dataset.addItem, null, () => rerenderContent());
      }),
    );
    $$(".item-card", page).forEach((card) => {
      const module = card.dataset.module;
      const key = card.dataset.item;
      const item = findItem(module, key);
      if (!item) return;
      const openLedger = () =>
        navigate(`/${module}/${encodeURIComponent(key)}`);
      $("[data-open-ledger]", card).addEventListener("click", (e) => {
        e.stopPropagation();
        openLedger();
      });
      $("[data-edit]", card).addEventListener("click", (e) => {
        e.stopPropagation();
        openItemEditor(module, item, () => rerenderContent());
      });
      $("[data-del]", card).addEventListener("click", (e) => {
        e.stopPropagation();
        deleteItem(module, item, () => rerenderContent());
      });
      $("[data-pin]", card).addEventListener("click", async (e) => {
        e.stopPropagation();
        await togglePinItem(module, item);
        rerenderContent();
      });
      $("[data-menu]", card).addEventListener("click", (e) => {
        e.stopPropagation();
        const r = e.currentTarget.getBoundingClientRect();
        const pinned = isPinned(module, key) || item.pinned;
        openContextMenu(r.left, r.bottom + 4, [
          { label: "Open ledger", icon: "layers", onClick: openLedger },
          {
            label: "Edit item",
            icon: "edit",
            onClick: () =>
              openItemEditor(module, item, () => rerenderContent()),
          },
          {
            label: pinned ? "Unpin item" : "Pin item",
            icon: "pin",
            onClick: async () => {
              await togglePinItem(module, item);
              rerenderContent();
            },
          },
          { separator: true },
          {
            label: "Delete item",
            icon: "trash",
            danger: true,
            onClick: () => deleteItem(module, item, () => rerenderContent()),
          },
        ]);
      });
      // swipe right → open ledger
      let startX = 0,
        startY = 0,
        swiping = false,
        longTimer = null,
        longFired = false;
      card.addEventListener("pointerdown", (e) => {
        if (e.target.closest("button")) return;
        startX = e.clientX;
        startY = e.clientY;
        swiping = true;
        longFired = false;
        longTimer = setTimeout(() => {
          if (!swiping) return;
          longFired = true;
          const r = card.getBoundingClientRect();
          const pinned = isPinned(module, key) || item.pinned;
          openContextMenu(r.left + 20, r.top + 20, [
            { label: "Open ledger", icon: "layers", onClick: openLedger },
            {
              label: "Edit item",
              icon: "edit",
              onClick: () =>
                openItemEditor(module, item, () => rerenderContent()),
            },
            {
              label: pinned ? "Unpin item" : "Pin item",
              icon: "pin",
              onClick: async () => {
                await togglePinItem(module, item);
                rerenderContent();
              },
            },
            { separator: true },
            {
              label: "Delete item",
              icon: "trash",
              danger: true,
              onClick: () => deleteItem(module, item, () => rerenderContent()),
            },
          ]);
        }, 550);
      });
      card.addEventListener("pointermove", (e) => {
        if (!swiping) return;
        const dx = e.clientX - startX,
          dy = e.clientY - startY;
        if (Math.abs(dy) > Math.abs(dx) + 12) {
          clearTimeout(longTimer);
          return;
        }
        if (dx > 8) {
          clearTimeout(longTimer);
          card.classList.add("swiping");
          card.style.transform = `translateX(${Math.min(dx, 120)}px)`;
        }
      });
      const endSwipe = (e) => {
        if (!swiping) return;
        swiping = false;
        clearTimeout(longTimer);
        card.classList.remove("swiping");
        const dx = (e.clientX || 0) - startX;
        card.style.transform = "";
        if (longFired) return;
        if (dx > 64) openLedger();
      };
      card.addEventListener("pointerup", endSwipe);
      card.addEventListener("pointercancel", () => {
        swiping = false;
        clearTimeout(longTimer);
        card.classList.remove("swiping");
        card.style.transform = "";
      });
      card.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          openLedger();
        }
      });
    });

    // archive + history actions
    $$(".archive-card[data-snap]", page).forEach((card) => {
      const snap = (S.snapshots || []).find(
        (s) => String(s.id) === card.dataset.snap,
      );
      if (!snap) return;
      $("[data-snap-view]", card).addEventListener("click", () =>
        openSnapshotModal(snap),
      );
      $("[data-snap-restore]", card).addEventListener("click", () =>
        restoreSnapshot(snap),
      );
      $("[data-snap-del]", card).addEventListener("click", () =>
        deleteSnapshot(snap),
      );
    });
    $$(".archive-card[data-hist]", page).forEach((card) => {
      const entry = (S.history || []).find(
        (e) => String(e.id) === card.dataset.hist,
      );
      if (!entry) return;
      $("[data-hist-view]", card).addEventListener("click", () =>
        openHistoryModal(entry, { onRestore: restoreHistoryEntry }),
      );
      $("[data-hist-restore]", card).addEventListener("click", () =>
        restoreHistoryEntry(entry),
      );
    });
    $$("[data-pending-drop]", page).forEach((btn) =>
      btn.addEventListener("click", () => {
        removePendingAt(Number(btn.dataset.pendingDrop));
        toast.info("Queued entry discarded");
        rerenderContent();
      }),
    );
    $$("[data-save-snap]", page).forEach((btn) =>
      btn.addEventListener("click", () =>
        openSaveSnapshotModal(() => {
          if (tab === "history") rerenderContent();
        }),
      ),
    );
    $$("[data-save-hist]", page).forEach((btn) =>
      btn.addEventListener("click", () =>
        openSaveHistoryModal(() => {
          if (tab === "history") rerenderContent();
        }),
      ),
    );
    $$("[data-sync-now]", page).forEach((btn) =>
      btn.addEventListener("click", async () => {
        const old = btn.innerHTML;
        btn.disabled = true;
        btn.innerHTML = `${icon("refresh", "sm")} Syncing…`;
        await syncPendingHistory({ manual: true });
        await Promise.all([
          fetchAudit(),
          loadSnapshots(),
          loadHistory(),
          loadEntities(),
        ]);
        btn.disabled = false;
        btn.innerHTML = old;
        rerenderContent();
        bus.emit("data-changed");
      }),
    );
    $$("[data-export]", page).forEach((btn) =>
      btn.addEventListener("click", exportUserData),
    );
    $$("[data-import]", page).forEach((btn) =>
      btn.addEventListener(
        "click",
        importUserData(() => rerenderContent()),
      ),
    );
    $$("[data-open-backups]", page).forEach((btn) =>
      btn.addEventListener("click", openBackupsPanel),
    );
  }

  async function restoreSnapshot(snap) {
    const m = computeMetrics(normalizeAudit(parseSnapData(snap.data) || {}));
    const ok = await confirmDialog({
      title: "Restore snapshot?",
      message: `Your live dashboard will be replaced with snapshot #${snap.id} (“${snap.note || "snapshot"}”, net worth ${fmtMoney(snap.current_total ?? m.current)}). Current unsaved layout will be overwritten.`,
      confirmText: "Restore snapshot",
      iconName: "refresh",
    });
    if (!ok) return;
    const res = await api("/api/snapshot/restore/", {
      method: "POST",
      body: { id: snap.id, snapshot_id: snap.id },
    });
    if (!res.ok) {
      if (res.networkError) {
        // offline restore from cached snapshot
        const norm = normalizeAudit(parseSnapData(snap.data) || {});
        setAuditLocal(norm);
        recalcAudit(S.audit);
        toast.warning(
          "Restored locally",
          "Server unreachable — snapshot restored in local cache.",
        );
        rerenderContent();
        bus.emit("data-changed");
      } else toast.error("Restore failed", res.error);
      return;
    }
    await fetchAudit();
    await loadEntities();
    toast.success(
      "Snapshot restored",
      `Dashboard is back to snapshot #${snap.id}.`,
    );
    rerenderContent();
    bus.emit("data-changed");
  }
  async function deleteSnapshot(snap) {
    const ok = await confirmDialog({
      title: "Delete snapshot?",
      message: `Snapshot #${snap.id} (“${snap.note || "untitled"}”) will be permanently removed from your archive.`,
      confirmText: "Delete snapshot",
      danger: true,
      iconName: "trash",
    });
    if (!ok) return;
    const res = await api("/api/snapshot/delete/", {
      method: "POST",
      body: { id: snap.id, snapshot_id: snap.id },
    });
    if (!res.ok) {
      toast.error(
        "Delete failed",
        res.networkError ? "Server unreachable." : res.error,
      );
      return;
    }
    S.snapshots = (S.snapshots || []).filter(
      (s) => String(s.id) !== String(snap.id),
    );
    storage.set("cached_snapshots", S.snapshots);
    toast.success("Snapshot deleted");
    rerenderContent();
    bus.emit("data-changed");
  }
  async function restoreHistoryEntry(entry) {
    const ok = await confirmDialog({
      title: "Restore history entry?",
      message: `Restoring history #${entry.id} rewrites your live dashboard data from the captured state (grand total ${fmtMoney(entry.grand_total)}). On this device the local workspace cache is refreshed too, keeping your session and settings intact.`,
      confirmText: "Restore history",
      iconName: "refresh",
    });
    if (!ok) return;
    const res = await api("/api/history/restore/", {
      method: "POST",
      body: { id: entry.id, history_id: entry.id },
    });
    if (!res.ok) {
      if (res.networkError) {
        // preserve session/settings while restoring cached dashboard (mirrors localStorage.clear() + put-back contract)
        const keep = {
          authToken: storage.raw("authToken"),
          serverUrl: storage.raw("serverUrl"),
          darkMode: storage.raw("darkMode"),
          cached_user: storage.raw("cached_user"),
          pending_history_sync: storage.raw("pending_history_sync"),
        };
        const norm = normalizeAudit(parseSnapData(entry.data) || {});
        setAuditLocal(norm);
        Object.entries(keep).forEach(([k, v]) => {
          if (v !== null) {
            try {
              localStorage.setItem(k, v);
            } catch {}
          }
        });
        toast.warning(
          "Restored locally",
          "Server unreachable — history restored from cache.",
        );
        rerenderContent();
        bus.emit("data-changed");
      } else toast.error("Restore failed", res.error);
      return;
    }
    await fetchAudit();
    await loadEntities();
    toast.success(
      "History restored",
      `Live dashboard matches history #${entry.id}.`,
    );
    rerenderContent();
    bus.emit("data-changed");
  }

  function exportUserData() {
    const doc = {
      exported_at: new Date().toISOString(),
      user_id: S.user?.id || S.audit?.user_id || 0,
      username: S.user?.username || "",
      audit: {
        user_id: S.audit.user_id || S.user?.id || 0,
        mainshop: JSON.stringify(S.audit.mainshop),
        people: JSON.stringify(S.audit.people),
        bashi: JSON.stringify(S.audit.bashi),
        liquidity: computeMetrics(S.audit).current,
        current_total: computeMetrics(S.audit).current,
        previous_amount: S.audit.previous_amount,
        starting_balance: S.audit.starting_balance,
        labels: JSON.stringify(S.audit.labels || {}),
        timestamps: JSON.stringify(S.audit.timestamps || {}),
        updated_at: S.audit.updated_at || "",
      },
      snapshots: (S.snapshots || []).map((s) => ({
        ...s,
        data: typeof s.data === "string" ? safeParse(s.data, {}) : s.data,
      })),
      history: (S.history || []).map((e) => ({
        ...e,
        data: typeof e.data === "string" ? safeParse(e.data, {}) : e.data,
        ledger:
          typeof e.ledger === "string" ? safeParse(e.ledger, {}) : e.ledger,
      })),
      entities: S.entities || [],
      pending_history_sync: S.pending || [],
    };
    downloadJson(
      `financepro-${S.user?.username || "user"}-${todayISO()}.json`,
      doc,
    );
    toast.success("Export ready", "JSON download started.");
  }
  function importUserData(onDone) {
    return async () => {
      const file = await pickFile();
      if (!file) return;
      const doc = safeParse(file.text, null);
      if (!doc || typeof doc !== "object") {
        toast.error("Import failed", "That file is not valid JSON.");
        return;
      }
      const auditRaw = doc.audit || doc.data || (doc.mainshop ? doc : null);
      if (!auditRaw) {
        toast.error(
          "Import failed",
          "No dashboard audit data found in the document.",
        );
        return;
      }
      const ok = await confirmDialog({
        title: "Import data?",
        message: `Importing “${file.name}” will replace your live dashboard data${Array.isArray(doc.snapshots) ? `, and push ${doc.snapshots.length} snapshot(s)` : ""}${Array.isArray(doc.history) ? ` and ${doc.history.length} history entr${doc.history.length === 1 ? "y" : "ies"}` : ""} to your account.`,
        confirmText: "Import now",
        danger: true,
        iconName: "upload",
      });
      if (!ok) return;
      const norm = normalizeAudit(auditRaw);
      S.audit = norm;
      recalcAudit(S.audit);
      setAuditLocal(S.audit);
      // push snapshots and history where possible
      let pushed = 0;
      for (const s of Array.isArray(doc.snapshots) ? doc.snapshots : []) {
        const res = await api("/api/snapshot/save/", {
          method: "POST",
          body: {
            data: typeof s.data === "string" ? safeParse(s.data, {}) : s.data,
            note: s.note || "Imported snapshot",
            current_total: s.current_total,
          },
          silent: true,
        });
        if (res.ok) pushed++;
      }
      for (const e of Array.isArray(doc.history) ? doc.history : []) {
        const body = {
          data: typeof e.data === "string" ? safeParse(e.data, {}) : e.data,
          ledger:
            typeof e.ledger === "string" ? safeParse(e.ledger, {}) : e.ledger,
          grand_total: e.grand_total,
          dailyProfit: e.dailyProfit ?? e.daily_profit,
          note: e.note || "Imported history",
        };
        const res = await api("/api/history/save/", {
          method: "POST",
          body,
          silent: true,
        });
        if (res.ok) pushed++;
        else if (res.networkError) {
          queuePendingHistory({
            ...body,
            id: `local_${uid()}`,
            created_at: new Date().toISOString(),
          });
        }
      }
      const saved = await saveAuditNow(false);
      await Promise.all([loadSnapshots(), loadHistory()]);
      toast.success(
        "Import complete",
        saved.ok
          ? `Dashboard replaced${pushed ? ` · ${pushed} archive entries pushed` : ""}.`
          : "Applied locally; server unreachable.",
      );
      if (onDone) onDone();
      bus.emit("data-changed");
    };
  }

  unsubs.push(
    bus.on("online", () => {
      rerenderContent();
    }),
  );
  unsubs.push(
    bus.on("snapshots", () => {
      if (tab === "history") rerenderContent();
    }),
  );
  unsubs.push(bus.on("offline-sync", () => rerenderContent()));

  paint();
  // restore scroll for initial tab
  requestAnimationFrame(() => {
    const y = Number(sessionStorage.getItem(`scroll:dashboard:${tab}`) || 0);
    window.scrollTo(0, y > 0 ? y : 0);
  });
  return cleanup;
}

// backups panel for non-admin users (own backups)
export async function openBackupsPanel() {
  const body = h(
    `<div class="stack"><div class="empty">${icon("refresh", "sm")} Loading backups…</div></div>`,
  );
  const ctrl = openModal({
    title: "Server backups",
    iconName: "database",
    size: "lg",
    body,
    footer: `<button class="btn" data-close>Close</button><button class="btn btn-primary" data-new-backup>${icon("plus", "sm")} Create backup now</button>`,
  });
  async function load() {
    const res = await api("/api/backup/list/", { silent: true });
    if (!res.ok) {
      body.innerHTML = `<div class="empty"><div class="empty-ico">${icon("wifiOff", "lg")}</div><div><strong>Could not load backups</strong><br/><span class="small">${esc(res.error || "")}</span></div></div>`;
      return;
    }
    const list = Array.isArray(res.data) ? res.data : [];
    body.innerHTML = `
      <p class="muted small" style="margin-bottom:12px">Server-side backups store a copy of your dashboard data in the backup table. The latest 10 are shown.</p>
      ${
        list.length
          ? `<div class="admin-grid">${list
              .map(
                (b) => `<div class="backup-card">
        <div class="row between"><span class="chip accent">${icon("database", "sm")} ${esc(b.backup_type || "manual")}</span><span class="chip">#${b.id}</span></div>
        <strong>${fmtMoney(b.current_total)}</strong>
        <span class="tiny faint">${esc(fmtDate(b.created_at, true))} · ${timeAgo(b.created_at)}</span>
        <div class="row gap-sm"><button class="btn btn-sm btn-soft" data-view-backup="${b.id}">${icon("eye", "sm")} View</button><button class="btn btn-sm btn-danger" data-del-backup="${b.id}">${icon("trash", "sm")} Delete</button></div>
      </div>`,
              )
              .join("")}</div>`
          : `<div class="empty"><div class="empty-ico">${icon("database", "lg")}</div><div><strong>No backups yet</strong><br/><span class="small">Create a backup to store a restore point on the server.</span></div></div>`
      }
      <div class="pending-panel" style="margin-top:14px;border-color:var(--border);background:var(--surface)">
        <strong style="color:var(--muted)">${icon("alert", "sm")} Offline-ready note</strong>
        <p class="small muted">Backups require a server connection. Your dashboard also keeps a local cache automatically, so you can keep working offline even without a server backup.</p>
      </div>`;
    body.querySelectorAll("[data-view-backup]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const b = list.find((x) => String(x.id) === btn.dataset.viewBackup);
        if (b) openBackupModal(b);
      }),
    );
    body.querySelectorAll("[data-del-backup]").forEach((btn) =>
      btn.addEventListener("click", async () => {
        const ok = await confirmDialog({
          title: "Delete backup?",
          message: `Backup #${btn.dataset.delBackup} will be removed from the server.`,
          confirmText: "Delete backup",
          danger: true,
        });
        if (!ok) return;
        const r = await api("/api/backup/delete/", {
          method: "POST",
          body: { id: Number(btn.dataset.delBackup) },
        });
        if (r.ok) {
          toast.success("Backup deleted");
          load();
        } else toast.error("Delete failed", r.error);
      }),
    );
  }
  function openBackupModal(b) {
    const norm = normalizeAudit(
      typeof b.data === "string" ? safeParse(b.data, {}) : b.data,
    );
    const m = computeMetrics(norm);
    openModal({
      title: `Backup #${b.id}`,
      iconName: "database",
      size: "lg",
      body: `<div class="row wrap gap-sm" style="margin-bottom:10px"><span class="chip accent">${esc(b.backup_type || "manual")}</span><span class="chip">${esc(fmtDate(b.created_at, true))}</span><span class="chip ok">Net worth ${fmtMoney(b.current_total)}</span></div>
        ${MODULE_KEYS.map((k) => `<div class="snap-section"><div class="row between"><strong class="small"><span class="mark ${k}"></span> ${esc(MODULES[k].label)}</strong><span class="mono">${fmtMoney(m[k])}</span></div>${(norm[k] || []).map((it) => `<div class="snap-row"><span>${esc(it.name)}</span><span class="mono">${fmtMoney(it.amount)}</span></div>`).join("") || `<div class="snap-row"><span class="faint">No items</span></div>`}</div>`).join("")}`,
      footer: `<button class="btn btn-primary" data-close>Close</button>`,
    });
  }
  $("[data-new-backup]", ctrl.footer).addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    const r = await api("/api/backup/create/", {
      method: "POST",
      body: { backup_type: "manual" },
    });
    btn.disabled = false;
    if (r.ok) {
      toast.success(
        "Backup created",
        `Server backup #${r.data?.id ?? ""} saved.`,
      );
      load();
    } else
      toast.error(
        "Backup failed",
        r.networkError ? "Server unreachable." : r.error,
      );
  });
  load();
}
