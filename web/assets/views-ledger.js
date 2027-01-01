// GMC FinancePro — entity ledger detail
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
  MODULES,
  fmtMoney,
  fmtSigned,
  fmtDate,
  timeAgo,
  todayISO,
  normalizeItem,
  findItem,
  downloadJson,
  bus,
  openContextMenu,
  fetchAudit,
  initScrollReveal,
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
  return list.slice().sort((a, b) => (Number(a.id) || 0) - (Number(b.id) || 0));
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
  const fab = h(
    `<button class="fp-fab" data-focus-add aria-label="Add transaction" title="Add transaction"><span class="fp-fab-ico">${icon("plus", "sm")}</span><span class="fp-fab-label">Add transaction</span></button>`,
  );
  main.appendChild(fab);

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

  async function refreshAuditItem() {
    const res = await fetchAudit();
    if (res && res.ok) {
      const fresh = findItem(module, entityKey);
      if (fresh) {
        item = fresh;
        itemNorm = normalizeItem(fresh);
      }
    }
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

  function openAddTxModal() {
    const body = h(`<form class="stack" id="tx-add-form" novalidate>
      <div class="field-row">
        <div class="field">
          <label for="tx-date">Date</label>
          <input class="input mono" id="tx-date" type="date" value="${esc(form.tx_date || todayISO())}" />
        </div>
        <div class="field">
          <label for="tx-amount">Amount (₦) <span class="faint">negative = out</span></label>
          <input class="input mono" id="tx-amount" type="number" step="0.01" inputmode="decimal" placeholder="0.00" value="${esc(form.amount || "")}" />
        </div>
      </div>
      <div class="field">
        <label for="tx-desc">Description</label>
        <input class="input" id="tx-desc" maxlength="160" placeholder="e.g. Restock from Lumina" value="${esc(form.description || "")}" />
      </div>
      <p class="tiny faint">Use a negative amount for money out. New transactions appear at the top; running totals follow the order entries were added.</p>
    </form>`);
    const ctrl = openModal({
      title: "Add Transaction",
      iconName: "plus",
      body,
      initialFocus: "#tx-desc",
      footer: `<button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="tx-add-btn">${icon("plus", "sm")} Add transaction</button>`,
    });
    let busy = false;
    async function submit() {
      if (busy) return;
      const dateEl = $("#tx-date", body);
      const descEl = $("#tx-desc", body);
      const amountEl = $("#tx-amount", body);
      const description = descEl.value.trim();
      const amountRaw = amountEl.value;
      const amount = Number(amountRaw);
      const tx_date = dateEl.value || todayISO();
      if (!description) {
        toast.warning(
          "Description required",
          "Add a short description for this transaction.",
        );
        descEl.focus();
        return;
      }
      if (!amountRaw || Number.isNaN(amount) || amount === 0) {
        toast.warning(
          "Amount required",
          "Enter a non-zero amount (negative for outflows).",
        );
        amountEl.focus();
        return;
      }
      busy = true;
      const btn = $("#tx-add-btn", ctrl.footer);
      if (btn) {
        btn.disabled = true;
        btn.innerHTML = `${icon("refresh", "sm")} Adding…`;
      }
      const res = await api(
        `/api/ledger/${encodeURIComponent(module)}/${encodeURIComponent(entityKey)}/`,
        {
          method: "POST",
          body: { amount, description, tx_date },
          silent: true,
        },
      );
      busy = false;
      if (btn) btn.disabled = false;
      if (!res.ok) {
        if (btn) btn.innerHTML = `${icon("plus", "sm")} Add transaction`;
        if (res.networkError)
          toast.warning(
            "Offline",
            "The server is unreachable. Reconnect to add transactions; existing transactions are shown from cache.",
          );
        else
          toast.error(
            "Could not add transaction",
            res.error || "Unknown error",
          );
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
      await refreshAuditItem();
      form = { tx_date: todayISO(), description: "", amount: "" };
      ctrl.close();
      toast.success(
        "Transaction added",
        `${fmtSigned(amount)} · ${description}`,
      );
      paint();
    }
    $("#tx-add-btn", ctrl.footer).addEventListener("click", submit);
    body.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && e.target.tagName === "INPUT") {
        e.preventDefault();
        submit();
      }
    });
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
    await refreshAuditItem();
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
    await refreshAuditItem();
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
      initialFocus: "#tx-edit-desc",
      selectInitial: true,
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
      await refreshAuditItem();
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

  // Running totals are computed oldest → newest (id ascending), but the list is
  // displayed newest first so a freshly added transaction appears at the top.
  function txResultsHtml() {
    if (loading)
      return `<div class="empty"><div class="empty-ico">${icon("refresh", "lg")}</div><span>Loading transactions…</span></div>`;
    const list = filteredTxs().slice().reverse();
    if (!list.length) {
      return `<div class="fp-lempty">
                  <div class="fp-lempty-ico">${icon("wallet", "xl")}</div>
                  <strong>${filter ? "No matching transactions" : "No transactions yet"}</strong>
                  <span>${filter ? "Try a different filter." : "Tap the + button below to record your first transaction for this account"}</span>
                </div>`;
    }
    return `<div class="tx-head"><span>Date</span><span>Description</span><span>Amount</span><span>Running total</span><span></span></div>
              <div class="tx-list">
                ${list
                  .map(
                    (
                      t,
                      i,
                    ) => `<div class="tx-row" data-reveal data-tx="${t.id}" style="--i:${i}">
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
              </div>`;
  }

  function paint() {
    const active = document.activeElement;
    const focusId =
      active &&
      page.contains(active) &&
      /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName) &&
      active.id
        ? active.id
        : "";
    const selStart = focusId ? active.selectionStart : null;
    const selEnd = focusId ? active.selectionEnd : null;
    const entTotal = entity
      ? Number(entity.total) || 0
      : txs.reduce((a, t) => a + (Number(t.amount) || 0), 0);
    const txCount = txs.length;
    const latest = txs.length ? txs[txs.length - 1] : null;
    const itemAmount = itemNorm ? Number(itemNorm.amount) || 0 : 0;
    const diff = entTotal - itemAmount;
    const latestDate = latest ? latest.tx_date : "";
    page.innerHTML = `
      <div class="fp-ledger">
        <header class="fp-ledger-bar">
          <button class="fp-ledge-back" data-back aria-label="Back to ${esc(meta.label)}">${icon("chevronLeft", "sm")}</button>
          <div class="fp-ledger-title">
            <div class="fp-ledger-mod">${esc(String(meta.label || "ledger").toUpperCase())}</div>
            <div class="fp-ledger-name">${esc(itemNorm.name)}</div>
          </div>
          <div class="fp-ledger-right">
            <div class="fp-ledger-bal">
              <div class="fp-ledger-bal-val">${fmtMoney(entTotal)}</div>
              <div class="fp-ledger-bal-lbl">BALANCE</div>
            </div>
            <button class="fp-ledge-menu" data-ledger-menu aria-label="Ledger actions" title="Ledger actions">${icon("more", "sm")}</button>
          </div>
        </header>

        <section class="fp-lhero">
          <div class="fp-lhero-noise" aria-hidden="true"></div>
          <div class="fp-lhero-glow" aria-hidden="true"></div>
          <div class="fp-lhero-label"><span class="fp-lhero-sym">₦</span> TRANSACTION LEDGER</div>
          <div class="fp-lhero-amount">${fmtMoney(entTotal)}</div>
          <div class="fp-lhero-sub">${txCount} TRANSACTION${txCount === 1 ? "" : "S"} RECORDED</div>
          <div class="fp-lhero-chips">
            ${offline ? `<span class="fp-lchip warn">${icon("wifiOff", "sm")} Offline cache</span>` : `<span class="fp-lchip ok"><span class="dot pulse"></span> Live ledger</span>`}
            ${itemNorm.pinned ? `<span class="fp-lchip rose">${icon("pin", "sm")} Pinned</span>` : ""}
            ${latest ? `<span class="fp-lchip">${icon("clock", "sm")} Latest ${esc(fmtDate(latest.tx_date))} · ${fmtSigned(latest.amount)}</span>` : ""}
            <span class="fp-lchip ${diff === 0 ? "ok" : "warn"}">${icon("layers", "sm")} Dashboard ${fmtMoney(itemAmount)}${diff === 0 ? "" : ` · diff ${fmtSigned(diff)}`}</span>
          </div>
        </section>

        <section class="fp-lpanel">
          <div class="fp-lpanel-head">
            <div>
              <div class="fp-lpanel-title">${icon("layers", "sm")} Transactions <span class="fp-lpanel-count">${txCount}</span></div>
              <div class="fp-lpanel-sub">Newest first · running totals follow the order entries were added${offline ? " · showing cached entries" : ""}.</div>
            </div>
            <input class="input fp-lfilter" id="tx-filter" placeholder="Filter description or date…" value="${esc(filter)}" aria-label="Filter transactions" />
          </div>

          <div id="tx-results">${txResultsHtml()}</div>
          <div class="fp-ledger-foot">
            <span class="tiny faint">${offline ? "Cached view · reconnecting automatically" : `Ledger id ${esc(module)}/${esc(entityKey)}`} · ${latestDate ? `latest entry ${esc(fmtDate(latestDate))}` : "no entries yet"}</span>
            <div class="row gap-sm">
              <span class="chip">${icon("clock", "sm")} ${entity?.updated_at ? timeAgo(entity.updated_at) : "—"}</span>
              <span class="chip ok">${icon("wallet", "sm")} Total ${fmtMoney(entTotal)}</span>
            </div>
          </div>
        </section>

        <div class="fp-ledger-tools" hidden>
          <button data-back-tab></button>
          <button data-edit-item></button>
          <button data-save-snap></button>
          <button data-export-ledger></button>
          <button data-delete-all ${txCount === 0 ? "disabled" : ""}></button>
        </div>
      </div>`;
    bind();
    initScrollReveal(page);
    if (focusId) {
      const again = page.querySelector(`#${focusId}`);
      if (again) {
        again.focus();
        if (selStart !== null) {
          try {
            again.setSelectionRange(selStart, selEnd);
          } catch {}
        }
      }
    }
  }

  function bind() {
    $$("[data-back]", page).forEach((b) =>
      b.addEventListener("click", () => navigate("/dashboard?tab=" + module)),
    );
    $$("[data-back-tab]", page).forEach((b) =>
      b.addEventListener("click", () => navigate("/dashboard?tab=" + module)),
    );
    fab.addEventListener("click", openAddTxModal);
    $("[data-ledger-menu]", page)?.addEventListener("click", (e) => {
      e.stopPropagation();
      const r = e.currentTarget.getBoundingClientRect();
      openContextMenu(r.right - 210, r.bottom + 8, [
        {
          label: "Edit item",
          icon: "edit",
          onClick: () => $("[data-edit-item]", page)?.click(),
        },
        {
          label: "Save snapshot",
          icon: "archive",
          onClick: () => $("[data-save-snap]", page)?.click(),
        },
        {
          label: "Export ledger",
          icon: "download",
          onClick: () => $("[data-export-ledger]", page)?.click(),
        },
        { separator: true },
        {
          label: "Delete all transactions",
          icon: "trash",
          danger: true,
          onClick: () => $("[data-delete-all]", page)?.click(),
        },
      ]);
    });
    $$("[data-edit-item]", page).forEach((b) =>
      b.addEventListener("click", () => {
        if (!item) item = { ...itemNorm };
        openItemEditorShared(module, item, async (updated) => {
          item = updated;
          itemNorm = normalizeItem(updated);
          await loadLedger(false);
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

    function bindTxRows(scope) {
      $$(".tx-row", scope).forEach((row) => {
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
    }
    bindTxRows(page);
    const filterEl = $("#tx-filter", page);
    if (filterEl) {
      filterEl.addEventListener("input", () => {
        filter = filterEl.value;
        const holder = $("#tx-results", page);
        if (!holder) return;
        holder.innerHTML = txResultsHtml();
        bindTxRows(holder);
        initScrollReveal(holder);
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
