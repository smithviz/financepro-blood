// GMC FinancePro — entity ledger detail
import {
  $, $$, h, esc, icon, api, S, storage, toast, openModal, confirmDialog,
  MODULES, fmtMoney, fmtSigned, fmtDate, timeAgo, todayISO, normalizeItem, findItem,
  downloadJson, bus,
} from "./core.js";
import {
  openItemEditor as openItemEditorShared,
  openSaveSnapshotModal as openSnapModal,
} from "./views-dashboard.js";

const txCacheKey = (module, key) => `cached_ledger_${module}_${key}`;

function parseTxs(raw) {
  const list = Array.isArray(raw) ? raw : [];
  return list.map((t) => ({
    id: Number(t.id) || 0,
    user_id: Number(t.user_id) || 0,
    module: String(t.module || ""),
    entity_key: String(t.entity_key || ""),
    tx_date: String(t.tx_date || t.date || "").slice(0, 10),
    description: String(t.description || ""),
    amount: Number(t.amount) || 0,
    running_total: Number(t.running_total) || 0,
    created_at: String(t.created_at || ""),
  }));
}
function sortTxs(list) {
  return list.slice().sort((a, b) => {
    if (a.tx_date !== b.tx_date)
      return String(a.tx_date).localeCompare(String(b.tx_date));
    return (Number(a.id) || 0) - (Number(b.id) || 0);
  });
}
export function recalculateRunningTotals(list) {
  let running = 0;
  const out = sortTxs(list).map((t) => {
    running += Number(t.amount) || 0;
    return { ...t, running_total: running };
  });
  return { list: out, total: running };
}

export function renderLedger(main, ctx = {}) {
  const { navigate } = ctx;
  const module = ctx.module || "";
  const entityKey = ctx.entityKey || "";
  const meta = MODULES[module];
  const page = h(`<div class="page page-enter"></div>`);
  main.innerHTML = "";
  main.appendChild(page);

  if (!meta) {
    page.innerHTML = `<div class="panel panel-pad"><div class="empty"><div class="empty-ico">${icon("alert", "lg")}</div><div><strong>Unknown module “${esc(module)}”</strong><br/><span class="small">Ledgers live under Inventory, People or Capital.</span></div><button class="btn btn-primary" data-back>${icon("chevronLeft", "sm")} Back to dashboard</button></div></div>`;
    $("[data-back]", page).addEventListener("click", () =>
      navigate("/dashboard"),
    );
    return () => {};
  }

  let item = findItem(module, entityKey);
  let itemNorm = item
    ? normalizeItem(item)
    : {
        id: entityKey,
        name: entityKey,
        note: "",
        amount: 0,
        previous_amount: 0,
        starting_balance: 0,
        pinned: false,
      };
  let txs = [];
  let entity =
    (S.entities || []).find(
      (e) => e.module === module && String(e.entity_key) === String(entityKey),
    ) || null;
  let loading = true;
  let offline = false;
  let editorOpen = false;
  let editingTx = null;
  let form = { tx_date: todayISO(), description: "", amount: "" };
  let filter = "";

  function recalcAndCache() {
    const rec = recalculateRunningTotals(txs);
    txs = rec.list;
    entity = {
      module,
      entity_key: entityKey,
      total: rec.total,
      tx_count: txs.length,
      updated_at: (entity && entity.updated_at) || new Date().toISOString(),
      user_id: entity?.user_id || S.user?.id || 0,
    };
    // keep global entity list in sync
    const list = S.entities || [];
    const idx = list.findIndex(
      (e) => e.module === module && String(e.entity_key) === String(entityKey),
    );
    if (idx >= 0) list[idx] = entity;
    else list.push(entity);
    S.entities = list;
    storage.set("cached_entities", list);
    storage.set(txCacheKey(module, entityKey), txs);
    bus.emit("entities");
  }

  async function loadLedger(showLoading = false) {
    if (showLoading) {
      loading = true;
      paint();
    }
    // local cache first for instant paint
    const cached = storage.get(txCacheKey(module, entityKey), null);
    if (cached && txs.length === 0) {
      const parsed = parseTxs(cached);
      const rec = recalculateRunningTotals(parsed);
      txs = rec.list;
    }
    const [txRes, totalRes, entRes] = await Promise.all([
      api(
        `/api/ledger/${encodeURIComponent(module)}/${encodeURIComponent(entityKey)}/`,
        { silent: true },
      ),
      api(
        `/api/ledger/${encodeURIComponent(module)}/${encodeURIComponent(entityKey)}/total/`,
        { silent: true },
      ),
      api("/api/ledger/entities/", { silent: true }),
    ]);
    loading = false;
    if (txRes.ok && Array.isArray(txRes.data)) {
      offline = false;
      txs = parseTxs(txRes.data);
      if (totalRes.ok && totalRes.data) {
        entity = {
          module,
          entity_key: entityKey,
          total: Number(totalRes.data.total) || 0,
          tx_count: Number(totalRes.data.tx_count) || txs.length,
          updated_at: (entity && entity.updated_at) || new Date().toISOString(),
        };
      }
      // Always recalculate running totals before caching/displaying (never trust stale server running totals)
      const rec = recalculateRunningTotals(txs);
      txs = rec.list;
      if (!totalRes.ok)
        entity = {
          ...(entity || {}),
          module,
          entity_key: entityKey,
          total: rec.total,
          tx_count: txs.length,
        };
      if (entRes.ok && Array.isArray(entRes.data)) {
        S.entities = entRes.data;
        const found = S.entities.find(
          (e) =>
            e.module === module && String(e.entity_key) === String(entityKey),
        );
        if (found) entity = { ...found };
      }
      recalcAndCache();
      // refresh audit item if server data changed (amount)
      if (item) {
        const fresh = findItem(module, entityKey);
        if (fresh) {
          item = fresh;
          itemNorm = normalizeItem(fresh);
        }
      }
    } else if (txRes.networkError) {
      offline = true;
      const rec = recalculateRunningTotals(txs);
      txs = rec.list;
      if (!entity)
        entity = {
          module,
          entity_key: entityKey,
          total: rec.total,
          tx_count: txs.length,
          updated_at: "",
        };
      recalcAndCache();
      // try cached audit for item
      if (!item) {
        const cachedAudit = storage.get("cached_audit", null);
        if (cachedAudit && cachedAudit[module]) {
          const found = (cachedAudit[module] || []).find(
            (it) => String(it.id) === String(entityKey),
          );
          if (found) {
            item = found;
            itemNorm = normalizeItem(found);
          }
        }
      }
    } else {
      // server error (not network)
      toast.error(
        "Ledger load failed",
        txRes.error || "Could not load transactions",
      );
    }
    paint();
  }

  async function addTransaction() {
    const amount = Number(form.amount);
    if (!form.description.trim()) {
      toast.warning(
        "Description required",
        "Add a short description for this transaction.",
      );
      const el = $("#tx-desc", page);
      if (el) el.focus();
      return;
    }
    if (!form.amount || Number.isNaN(amount) || amount === 0) {
      toast.warning(
        "Amount required",
        "Enter a non-zero amount (negative for outflows).",
      );
      const el = $("#tx-amount", page);
      if (el) el.focus();
      return;
    }
    let tx_date = form.tx_date || todayISO();
    const body = { amount, description: form.description.trim(), tx_date };
    const btn = $("#tx-add-btn", page);
    if (btn) {
      btn.disabled = true;
      btn.innerHTML = `${icon("refresh", "sm")} Adding…`;
    }
    const res = await api(
      `/api/ledger/${encodeURIComponent(module)}/${encodeURIComponent(entityKey)}/`,
      { method: "POST", body, silent: true },
    );
    if (btn) btn.disabled = false;
    if (!res.ok) {
      if (res.networkError)
        toast.warning(
          "Offline",
          "The server is unreachable. Reconnect to add transactions; existing transactions are shown from cache.",
        );
      else
        toast.error("Could not add transaction", res.error || "Unknown error");
      paint();
      return;
    }
    const saved = parseTxs([res.data])[0];
    if (saved) txs.push(saved);
    // Refresh total from server to keep the hero number authoritative
    const totalRes = await api(
      `/api/ledger/${encodeURIComponent(module)}/${encodeURIComponent(entityKey)}/total/`,
      { silent: true },
    );
    if (totalRes.ok && totalRes.data) {
      entity = {
        ...(entity || {}),
        module,
        entity_key: entityKey,
        total: Number(totalRes.data.total) || 0,
        tx_count: Number(totalRes.data.tx_count) || txs.length,
      };
    }
    recalcAndCache();
    form = { tx_date: todayISO(), description: "", amount: "" };
    toast.success(
      "Transaction added",
      `${fmtSigned(amount)} · ${body.description}`,
    );
    paint();
  }

  async function deleteTransaction(tx) {
    const ok = await confirmDialog({
      title: "Delete transaction?",
      message: `“${tx.description}” (${fmtSigned(tx.amount)}, ${fmtDate(tx.tx_date)}) will be removed and the entity total recalculated.`,
      confirmText: "Delete transaction",
      danger: true,
      iconName: "trash",
    });
    if (!ok) return;
    const res = await api(`/api/ledger/transactions/${tx.id}/`, {
      method: "DELETE",
      silent: true,
    });
    if (!res.ok) {
      if (res.networkError)
        toast.warning(
          "Offline",
          "Server unreachable — transaction was not deleted.",
        );
      else
        toast.error(
          "Delete failed",
          res.error || "Could not delete transaction",
        );
      return;
    }
    txs = txs.filter((t) => t.id !== tx.id);
    recalcAndCache();
    toast.success("Transaction deleted", "Totals recalculated.");
    paint();
  }

  async function deleteAll() {
    const ok = await confirmDialog({
      title: "Delete all transactions?",
      message: `All ${txs.length} transaction(s) for this entity will be permanently deleted and the ledger total reset to ₦0. This cannot be undone.`,
      confirmText: "Delete all",
      danger: true,
      iconName: "trash",
    });
    if (!ok) return;
    const res = await api(
      `/api/ledger/${encodeURIComponent(module)}/${encodeURIComponent(entityKey)}/delete-all/`,
      { method: "POST", body: {}, silent: true },
    );
    if (!res.ok) {
      if (res.networkError)
        toast.warning("Offline", "Server unreachable — nothing was deleted.");
      else toast.error("Delete failed", res.error || "Could not clear ledger");
      return;
    }
    txs = [];
    recalcAndCache();
    toast.success("Ledger cleared", "All transactions removed.");
    paint();
  }

  function openTxEditor(tx) {
    const d = { ...tx };
    const body = h(`<form class="stack" id="tx-edit-form" novalidate>
      <div class="field-row">
        <div class="field">
          <label for="tx-edit-date">Date</label>
          <input class="input mono" id="tx-edit-date" type="date" value="${esc(d.tx_date || todayISO())}" />
        </div>
        <div class="field">
          <label for="tx-edit-amount">Amount (₦)</label>
          <input class="input mono" id="tx-edit-amount" type="number" step="0.01" inputmode="decimal" value="${Number(d.amount) || 0}" />
        </div>
      </div>
      <div class="field">
        <label for="tx-edit-desc">Description</label>
        <input class="input" id="tx-edit-desc" maxlength="160" value="${esc(d.description || "")}" />
      </div>
      <p class="tiny faint">Updating a transaction recalculates every running total below it automatically.</p>
    </form>`);
    const ctrl = openModal({
      title: `Edit transaction #${d.id}`,
      iconName: "edit",
      body,
      footer: `<button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="tx-edit-save">${icon("check", "sm")} Save changes</button>`,
    });
    async function save() {
      const description = $("#tx-edit-desc", body).value.trim();
      const amount = Number($("#tx-edit-amount", body).value);
      const tx_date = $("#tx-edit-date", body).value || d.tx_date;
      if (!description) {
        toast.warning("Description required");
        $("#tx-edit-desc", body).focus();
        return;
      }
      if (!amount || Number.isNaN(amount)) {
        toast.warning("Amount required", "Enter a non-zero number.");
        $("#tx-edit-amount", body).focus();
        return;
      }
      const res = await api(`/api/ledger/transactions/${d.id}/`, {
        method: "PUT",
        body: { description, amount, tx_date },
        silent: true,
      });
      if (!res.ok) {
        if (res.networkError)
          toast.warning(
            "Offline",
            "Server unreachable — changes were not saved.",
          );
        else
          toast.error(
            "Update failed",
            res.error || "Could not update transaction",
          );
        return;
      }
      const updated = parseTxs([res.data])[0] || {
        ...d,
        description,
        amount,
        tx_date,
      };
      txs = txs.map((t) => (t.id === d.id ? updated : t));
      const totalRes = await api(
        `/api/ledger/${encodeURIComponent(module)}/${encodeURIComponent(entityKey)}/total/`,
        { silent: true },
      );
      if (totalRes.ok && totalRes.data) {
        entity = {
          ...(entity || {}),
          module,
          entity_key: entityKey,
          total: Number(totalRes.data.total) || 0,
          tx_count: Number(totalRes.data.tx_count) || txs.length,
        };
      }
      recalcAndCache();
      ctrl.close();
      toast.success("Transaction updated", "Running totals recalculated.");
      paint();
    }
    $("#tx-edit-save", ctrl.footer).addEventListener("click", save);
    body.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && e.target.tagName === "INPUT") {
        e.preventDefault();
        save();
      }
    });
    setTimeout(() => $("#tx-edit-desc", body)?.select(), 50);
  }

  function exportLedger() {
    downloadJson(`ledger-${module}-${entityKey}.json`, {
      exported_at: new Date().toISOString(),
      module,
      entity_key: entityKey,
      item: itemNorm,
      total: entity ? entity.total : 0,
      tx_count: txs.length,
      transactions: txs,
    });
    toast.success("Ledger exported", "JSON download started.");
  }

  const filteredTxs = () => {
    const q = filter.trim().toLowerCase();
    if (!q) return txs;
    return txs.filter((t) =>
      `${t.description} ${t.tx_date} ${t.amount}`.toLowerCase().includes(q),
    );
  };

  function paint() {
    const entTotal = entity
      ? Number(entity.total) || 0
      : txs.reduce((a, t) => a + (Number(t.amount) || 0), 0);
    const txCount = txs.length;
    const latest = txs.length ? txs[txs.length - 1] : null;
    const list = filteredTxs();
    const itemAmount = itemNorm ? Number(itemNorm.amount) || 0 : 0;
    const diff = entTotal - itemAmount;
    const latestDate = latest ? latest.tx_date : "";
    page.innerHTML = `
      <div class="row between wrap gap-sm" style="margin-bottom:14px">
        <div class="row gap-sm wrap">
          <button class="btn btn-ghost btn-sm" data-back>${icon("chevronLeft", "sm")} Dashboard</button>
          <span class="faint">/</span>
          <button class="btn btn-ghost btn-sm" data-back-tab>${icon(meta.icon, "sm")} ${esc(meta.label)}</button>
          <span class="faint">/</span>
          <span class="chip accent">${icon("layers", "sm")} ${esc(itemNorm.name)}</span>
        </div>
        <div class="row gap-sm wrap">
          <button class="btn btn-sm" data-edit-item>${icon("edit", "sm")} Edit item</button>
          <button class="btn btn-sm" data-export-ledger>${icon("download", "sm")} Export ledger</button>
        </div>
      </div>
      <section class="ledger-hero">
        <div class="ledger-top">
          <div>
            <div class="row gap-sm wrap" style="margin-bottom:8px">
              <span class="chip accent">${icon(meta.icon, "sm")} ${esc(meta.label)}</span>
              <span class="chip">${icon("key", "sm")} ${esc(entityKey)}</span>
              ${offline ? `<span class="chip warn">${icon("wifiOff", "sm")} Offline cache</span>` : `<span class="chip ok"><span class="dot pulse"></span> Live ledger</span>`}
              ${itemNorm.pinned ? `<span class="chip rose">${icon("pin", "sm")} Pinned</span>` : ""}
            </div>
            <h1 class="ledger-title">${esc(itemNorm.name)}</h1>
            <p class="muted" style="font-size:13px;margin-top:6px;max-width:620px">${itemNorm.note ? esc(itemNorm.note) : "No note on this item."} <span class="faint">· Dashboard item ${fmtMoney(itemAmount)} ${diff === 0 ? "(matches ledger)" : `· ledger difference ${fmtSigned(diff)}`}</span></p>
          </div>
        </div>
        <div class="ledger-stats">
          <div class="ledger-stat"><div class="lbl">Ledger total</div><div class="val" style="color:${entTotal < 0 ? "#ff8fa1" : "inherit"}">${fmtMoney(entTotal)}</div></div>
          <div class="ledger-stat"><div class="lbl">Transactions</div><div class="val">${txCount}</div></div>
          <div class="ledger-stat"><div class="lbl">Latest movement</div><div class="val" style="font-size:16px">${latest ? `${esc(fmtDate(latest.tx_date))} · ${fmtSigned(latest.amount)}` : "—"}</div></div>
        </div>
        <div class="ledger-actions">
          <button class="btn btn-primary" data-focus-add>${icon("plus", "sm")} Add transaction</button>
          <button class="btn" data-save-snap>${icon("archive", "sm")} Save snapshot</button>
          <button class="btn" data-edit-item>${icon("edit", "sm")} Edit item</button>
          <span class="spacer"></span>
          <button class="btn btn-danger" data-delete-all ${txCount === 0 ? "disabled" : ""}>${icon("trash", "sm")} Delete all</button>
        </div>
      </section>
      <section class="panel tx-panel">
        <div class="section-head" style="margin-bottom:14px">
          <div>
            <div class="section-title">${icon("layers", "sm")} Transactions</div>
            <div class="section-desc">Running totals are recalculated in date order every time the ledger loads or changes.${offline ? " <strong>Showing cached entries.</strong>" : ""}</div>
          </div>
          <div class="row gap-sm wrap">
            <input class="input" id="tx-filter" placeholder="Filter description or date…" style="width:210px" value="${esc(filter)}" aria-label="Filter transactions" />
          </div>
        </div>
        <form class="tx-form-inline" id="tx-form" novalidate>
          <div class="field"><label for="tx-date">Date</label><input class="input mono" id="tx-date" type="date" value="${esc(form.tx_date)}" /></div>
          <div class="field"><label for="tx-desc">Description</label><input class="input" id="tx-desc" maxlength="160" placeholder="e.g. Restock from Lumina" value="${esc(form.description)}" /></div>
          <div class="field"><label for="tx-amount">Amount (₦) <span class="faint">negative = out</span></label><input class="input mono" id="tx-amount" type="number" step="0.01" inputmode="decimal" placeholder="0.00" value="${esc(form.amount)}" /></div>
          <button class="btn btn-primary" id="tx-add-btn" type="submit">${icon("plus", "sm")} Add</button>
        </form>
        ${
          loading
            ? `<div class="empty"><div class="empty-ico">${icon("refresh", "lg")}</div><span>Loading transactions…</span></div>`
            : list.length
              ? `<div class="tx-head"><span>Date</span><span>Description</span><span>Amount</span><span>Running total</span><span></span></div>
            <div class="tx-list">
              ${list
                .map(
                  (
                    t,
                    i,
                  ) => `<div class="tx-row" data-tx="${t.id}" style="--i:${i}">
                <div class="tx-date">${esc(t.tx_date || "—")}</div>
                <div class="tx-desc">${esc(t.description || "—")}${t._local ? ` <span class="chip warn tiny">local</span>` : ""}</div>
                <div class="tx-amount ${t.amount < 0 ? "neg" : "pos"}">${fmtSigned(t.amount)}</div>
                <div class="tx-running">${fmtMoney(t.running_total)}</div>
                <div class="tx-actions">
                  <button class="icon-btn sm" data-tx-edit title="Edit transaction" aria-label="Edit transaction">${icon("edit", "sm")}</button>
                  <button class="icon-btn sm danger" data-tx-del title="Delete transaction" aria-label="Delete transaction">${icon("trash", "sm")}</button>
                </div>
              </div>`,
                )
                .join("")}
            </div>`
              : `<div class="empty"><div class="empty-ico">${icon("layers", "lg")}</div><div><strong>${filter ? "No matching transactions" : "No transactions yet"}</strong><br/><span class="small">${filter ? "Try a different filter." : "Add the first transaction above — the running total starts from zero."}</span></div></div>`
        }
        <div class="row between wrap" style="margin-top:16px;padding-top:14px;border-top:1px solid var(--border)">
          <span class="tiny faint">${offline ? "Cached view · reconnecting automatically" : `Ledger id ${esc(module)}/${esc(entityKey)}`} · ${latestDate ? `latest entry ${esc(fmtDate(latestDate))}` : "no entries yet"}</span>
          <div class="row gap-sm">
            <span class="chip">${icon("clock", "sm")} ${entity?.updated_at ? timeAgo(entity.updated_at) : "—"}</span>
            <span class="chip ok">${icon("wallet", "sm")} Total ${fmtMoney(entTotal)}</span>
          </div>
        </div>
      </section>`;
    bind();
  }

  function bind() {
    $$("[data-back]", page).forEach((b) =>
      b.addEventListener("click", () => navigate("/dashboard?tab=" + module)),
    );
    $$("[data-back-tab]", page).forEach((b) =>
      b.addEventListener("click", () => navigate("/dashboard?tab=" + module)),
    );
    $$("[data-focus-add]", page).forEach((b) =>
      b.addEventListener("click", () => {
        const el = $("#tx-desc", page);
        if (el) {
          el.focus();
          el.scrollIntoView({ block: "center", behavior: "smooth" });
        }
      }),
    );
    $$("[data-edit-item]", page).forEach((b) =>
      b.addEventListener("click", () => {
        if (!item) item = { ...itemNorm };
        openItemEditorShared(module, item, async (updated) => {
          item = updated;
          itemNorm = normalizeItem(updated);
          paint();
          bus.emit("data-changed");
        });
      }),
    );
    $$("[data-save-snap]", page).forEach((b) =>
      b.addEventListener("click", () =>
        openSnapModal(() => toast.info("Snapshot saved", "Archive updated.")),
      ),
    );
    $("[data-delete-all]", page)?.addEventListener("click", deleteAll);
    $("[data-export-ledger]", page)?.addEventListener("click", exportLedger);

    const formEl = $("#tx-form", page);
    if (formEl) {
      const dateEl = $("#tx-date", formEl),
        descEl = $("#tx-desc", formEl),
        amountEl = $("#tx-amount", formEl);
      dateEl.addEventListener("change", () => {
        form.tx_date = dateEl.value;
      });
      descEl.addEventListener("input", () => {
        form.description = descEl.value;
      });
      amountEl.addEventListener("input", () => {
        form.amount = amountEl.value;
      });
      formEl.addEventListener("submit", (e) => {
        e.preventDefault();
        form.tx_date = dateEl.value || todayISO();
        form.description = descEl.value;
        form.amount = amountEl.value;
        addTransaction();
      });
    }
    $$(".tx-row", page).forEach((row) => {
      const id = Number(row.dataset.tx);
      const tx = txs.find((t) => t.id === id);
      if (!tx) return;
      $("[data-tx-edit]", row).addEventListener("click", () =>
        openTxEditor(tx),
      );
      $("[data-tx-del]", row).addEventListener("click", () =>
        deleteTransaction(tx),
      );
    });
    const filterEl = $("#tx-filter", page);
    if (filterEl) {
      filterEl.addEventListener("input", () => {
        const pos = filterEl.selectionStart;
        filter = filterEl.value;
        const active = document.activeElement === filterEl;
        paint();
        const again = $("#tx-filter", page);
        if (again && active) {
          again.focus();
          try {
            again.setSelectionRange(pos, pos);
          } catch {}
        }
      });
    }
  }

  paint();
  loadLedger(true);
  const unsub = bus.on("online", (online) => {
    if (online && offline) loadLedger(true);
  });
  // keyboard shortcut: "n" focuses add once not typing
  const keyHandler = (e) => {
    if (
      e.key === "n" &&
      !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || "") &&
      !document.querySelector(".modal-backdrop")
    ) {
      const el = $("#tx-desc", page);
      if (el) {
        e.preventDefault();
        el.focus();
      }
    }
  };
  document.addEventListener("keydown", keyHandler);
  return () => {
    unsub();
    document.removeEventListener("keydown", keyHandler);
  };
}
