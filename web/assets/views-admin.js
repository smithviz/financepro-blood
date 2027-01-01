// GMC FinancePro — admin console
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
  MODULE_KEYS,
  fmtMoney,
  fmtSigned,
  fmtDate,
  timeAgo,
  safeParse,
  normalizeAudit,
  downloadJson,
  pickFile,
  bus,
  initScrollReveal,
} from "./core.js";
import { openSnapshotModal, computeMetrics } from "./views-dashboard.js";

const ADMIN_TABS = [
  { key: "overview", label: "Overview", icon: "grid" },
  { key: "users", label: "Users", icon: "users" },
  { key: "snapshots", label: "Snapshots", icon: "archive" },
  { key: "data", label: "Import / Export", icon: "database" },
  { key: "backups", label: "Backups", icon: "save" },
  { key: "config", label: "Config", icon: "settings" },
  { key: "activity", label: "Activity", icon: "activity" },
];

function adminTabFromQuery(query) {
  const t = (query && query.get("tab")) || "overview";
  return ADMIN_TABS.some((x) => x.key === t) ? t : "overview";
}

const ACTION_ICONS = {
  login: "user",
  access_login: "key",
  data_save: "save",
  ledger_add: "plus",
  ledger_edit: "edit",
  ledger_delete: "trash",
  ledger_clear: "trash",
  snapshot_save: "archive",
  snapshot_restore: "refresh",
  snapshot_delete: "trash",
  history_save: "history",
  history_restore: "refresh",
  password_change: "lock",
  password_reset: "lock",
  user_add: "user",
  user_delete: "trash",
  user_enable: "check",
  user_disable: "close",
  user_import: "upload",
  config_update: "settings",
  backup_create: "database",
  backup_delete: "trash",
  seed: "sparkles",
};

export function renderAdmin(main, ctx = {}) {
  const { navigate } = ctx;
  if (!S.user || S.user.user_type !== "admin") {
    main.innerHTML = "";
    const page = h(
      `<div class="page page-enter"><div class="panel panel-pad"><div class="empty"><div class="empty-ico">${icon("lock", "lg")}</div><div><strong>Admins only</strong><br/><span class="small">Your account does not have admin access.</span></div><button class="btn btn-primary" data-back>${icon("chevronLeft", "sm")} Back to dashboard</button></div></div></div>`,
    );
    $("[data-back]", page).addEventListener("click", () =>
      navigate("/dashboard"),
    );
    main.appendChild(page);
    return () => {};
  }
  let tab = adminTabFromQuery(ctx.query);
  const cache = {
    overview: null,
    users: null,
    snapshots: null,
    config: null,
    activity: null,
    backups: null,
  };
  let loading = false;
  let search = { users: "", activity: "", snapshots: "" };
  const page = h(`<div class="page page-enter"></div>`);
  main.innerHTML = "";
  main.appendChild(page);
  let unsubs = [];

  function setTab(next) {
    if (!ADMIN_TABS.some((t) => t.key === next)) return;
    tab = next;
    try {
      history.replaceState({}, "", `/admin?tab=${encodeURIComponent(tab)}`);
    } catch {}
    if (ctx.onQueryChange) ctx.onQueryChange(tab);
    loadCurrent();
    paint();
  }

  async function loadCurrent(force = false) {
    if (tab === "overview") {
      loading = true;
      const [ov, us] = await Promise.all([
        api("/api/admin/overview/", { silent: true }),
        cache.users
          ? Promise.resolve({ ok: true, data: cache.users })
          : api("/api/admin/users/", { silent: true }),
      ]);
      if (ov.ok) cache.overview = ov.data;
      if (us.ok) cache.users = Array.isArray(us.data) ? us.data : [];
      loading = false;
    } else if (tab === "users") {
      if (!cache.users || force) {
        loading = true;
        const r = await api("/api/admin/users/", { silent: true });
        loading = false;
        if (r.ok) cache.users = Array.isArray(r.data) ? r.data : [];
        else toast.error("Users failed", r.error);
      }
    } else if (tab === "snapshots") {
      if (!cache.snapshots || force) {
        loading = true;
        const r = await api("/api/admin/snapshots/", { silent: true });
        loading = false;
        if (r.ok) cache.snapshots = Array.isArray(r.data) ? r.data : [];
        else toast.error("Snapshots failed", r.error);
      }
    } else if (tab === "data") {
      if (!cache.users || force) {
        const r = await api("/api/admin/users/", { silent: true });
        if (r.ok) cache.users = Array.isArray(r.data) ? r.data : [];
      }
    } else if (tab === "backups") {
      if (!cache.backups || force) {
        loading = true;
        const [b, u] = await Promise.all([
          api("/api/backup/list/", { silent: true }),
          cache.users
            ? Promise.resolve({ ok: true, data: cache.users })
            : api("/api/admin/users/", { silent: true }),
        ]);
        loading = false;
        if (b.ok) cache.backups = Array.isArray(b.data) ? b.data : [];
        if (u.ok) cache.users = Array.isArray(u.data) ? u.data : [];
      }
    } else if (tab === "config") {
      if (!cache.config || force) {
        loading = true;
        const r = await api("/api/admin/config/", { silent: true });
        loading = false;
        if (r.ok) cache.config = Array.isArray(r.data) ? r.data : [];
        else toast.error("Config failed", r.error);
      }
    } else if (tab === "activity") {
      if (!cache.activity || force) {
        loading = true;
        const r = await api("/api/admin/activity/", { silent: true });
        loading = false;
        if (r.ok) cache.activity = Array.isArray(r.data) ? r.data : [];
        else toast.error("Activity failed", r.error);
      }
    }
    if (!page.isConnected) return;
    paint();
  }

  function headerHtml() {
    return `<div class="section-head" style="margin-bottom:18px">
      <div>
        <div class="section-title" style="font-size:26px"><span class="kpi-ico" style="background:linear-gradient(135deg,rgba(124,92,255,.35),rgba(255,92,157,.25));color:#fff">${icon("shield", "lg")}</span> Admin console</div>
        <div class="section-desc">Workspace-wide control: users, archives, portability, backups, formulas and activity.</div>
      </div>
      <div class="row gap-sm wrap">
        <span class="chip accent">${icon("shield", "sm")} Signed in as ${esc(S.user.username)}</span>
        <button class="btn btn-sm" data-admin-refresh>${icon("refresh", "sm")} Refresh</button>
      </div>
    </div>
    <div class="admin-tabs" role="tablist">
      ${ADMIN_TABS.map((t) => `<button class="admin-tab ${tab === t.key ? "active" : ""}" data-admin-tab="${t.key}" role="tab" aria-selected="${tab === t.key}">${icon(t.icon, "sm")} ${esc(t.label)}</button>`).join("")}
    </div>`;
  }

  function overviewHtml() {
    if (loading && !cache.overview)
      return `<div class="empty">${icon("refresh", "lg")}<span>Loading overview…</span></div>`;
    const o = cache.overview;
    if (!o)
      return `<div class="empty"><div class="empty-ico">${icon("alert", "lg")}</div><div><strong>Could not load overview</strong><br/><span class="small">Check your connection and try refreshing.</span></div></div>`;
    const users = cache.users || [];
    const maxTotal = Math.max(
      1,
      ...users.map((u) => Math.abs(Number(u.current_total) || 0)),
    );
    return `<div class="stat-grid">
        ${[
          {
            label: "Users",
            value: o.users,
            sub: `${o.active_users} active`,
            icon: "users",
            tab: "users",
          },
          {
            label: "Snapshots",
            value: o.snapshots,
            sub: "archive rows",
            icon: "archive",
            tab: "snapshots",
          },
          {
            label: "History entries",
            value: o.history,
            sub: "saved history",
            icon: "history",
            tab: "snapshots",
          },
          {
            label: "Backups",
            value: o.backups,
            sub: "server backups",
            icon: "database",
            tab: "backups",
          },
          {
            label: "Ledger entities",
            value: o.entities,
            sub: `${o.transactions} transactions`,
            icon: "layers",
            tab: "activity",
          },
          {
            label: "Activity events",
            value: o.activity,
            sub: "audit trail",
            icon: "activity",
            tab: "activity",
          },
        ]
          .map(
            (
              s,
            ) => `<div class="stat-card" data-reveal data-jump="${s.tab}" role="button" tabindex="0" style="cursor:pointer">
          <div class="stat-ico">${icon(s.icon)}</div>
          <div class="stat-label">${esc(s.label)}</div>
          <div class="stat-value">${Number(s.value) || 0}</div>
          <div class="tiny faint" style="margin-top:3px">${esc(s.sub)}</div>
        </div>`,
          )
          .join("")}
      </div>
      <div class="dash-layout" style="margin-top:18px">
        <div class="dash-main">
          <section class="panel panel-pad" data-reveal>
            <div class="panel-head"><div><div class="panel-title">${icon("wallet", "sm")} Total liquidity across users</div><div class="panel-sub">Net worth summed over every workspace</div></div><span class="chip ok">${fmtMoney(o.total_liquidity)}</span></div>
            <div class="stack" style="gap:10px">
              ${
                users.length
                  ? users
                      .map((u) => {
                        const total = Number(u.current_total) || 0;
                        const pct = Math.max(
                          3,
                          Math.round((Math.abs(total) / maxTotal) * 100),
                        );
                        return `<div>
                  <div class="row between" style="font-size:12.5px"><span class="row gap-sm"><span class="avatar" style="width:26px;height:26px;border-radius:8px;font-size:11px">${esc((u.username || "?").slice(0, 1).toUpperCase())}</span>${esc(u.username)} <span class="chip tiny">${esc(u.user_type)}</span>${u.is_active ? "" : `<span class="chip danger tiny">inactive</span>`}</span><span class="mono strong">${fmtMoney(total)}</span></div>
                  <div class="meter"><span style="width:${pct}%"></span></div>
                </div>`;
                      })
                      .join("")
                  : `<div class="empty small">No users loaded.</div>`
              }
            </div>
          </section>
          <section class="panel panel-pad" data-reveal>
            <div class="panel-head"><div><div class="panel-title">${icon("sparkles", "sm")} Admin shortcuts</div><div class="panel-sub">Jump straight to frequent operations</div></div></div>
            <div class="row wrap gap-sm">
              <button class="btn btn-primary" data-open-add-user>${icon("plus", "sm")} Add user</button>
              <button class="btn" data-jump-tab="snapshots">${icon("archive", "sm")} Browse snapshots</button>
              <button class="btn" data-jump-tab="data">${icon("download", "sm")} Export / import data</button>
              <button class="btn" data-jump-tab="backups">${icon("database", "sm")} Backups</button>
              <button class="btn" data-jump-tab="config">${icon("settings", "sm")} Edit formulas</button>
              <button class="btn" data-jump-tab="activity">${icon("activity", "sm")} Activity log</button>
            </div>
          </section>
        </div>
        <aside class="dash-side">
          <div class="panel side-panel" data-reveal>
            <div class="panel-head" style="margin-bottom:12px"><div><div class="panel-title">${icon("server", "sm")} Server</div><div class="panel-sub">Runtime information</div></div><span class="status-pill live"><span class="dot pulse"></span>Online</span></div>
            <div class="stack" style="gap:10px">
              <div class="row between"><span class="muted small">Engine</span><span class="chip accent mono">${esc(o.engine || "blood")}</span></div>
              <div class="row between"><span class="muted small">Server time</span><span class="mono tiny">${esc(fmtDate(o.server_time, true))}</span></div>
              <div class="row between"><span class="muted small">Total liquidity</span><span class="mono strong">${fmtMoney(o.total_liquidity)}</span></div>
              <div class="row between"><span class="muted small">API base</span><span class="mono tiny">${esc(window.location.origin)}</span></div>
            </div>
          </div>
          <div class="panel side-panel" data-reveal>
            <div class="panel-head" style="margin-bottom:10px"><div><div class="panel-title">${icon("shield", "sm")} Admin notes</div></div></div>
            <p class="small muted" style="line-height:1.55">Client-side admin checks are a redirect, not authorization — every admin API call is verified on the server. Deleting a user removes their workspace and profile rows.</p>
          </div>
        </aside>
      </div>`;
  }

  function usersTabHtml() {
    if (loading && !cache.users)
      return `<div class="empty">${icon("refresh", "lg")}<span>Loading users…</span></div>`;
    const users = cache.users || [];
    return `<section class="panel panel-pad" data-reveal>
      <div class="section-head" style="margin-bottom:14px">
        <div><div class="section-title">${icon("users", "sm")} Workspace users <span class="chip">${users.length}</span></div><div class="section-desc">Add, disable, reset passwords, export or import workspace data.</div></div>
        <div class="row gap-sm wrap admin-search-row">
          <input class="input admin-search" id="admin-user-search" placeholder="Search users…" style="width:200px" value="${esc(search.users)}" aria-label="Search users" />
          <button class="btn btn-primary" data-open-add-user>${icon("plus", "sm")} Add user</button>
        </div>
      </div>
      <div id="admin-users-results">${usersResultsHtml()}</div>
    </section>`;
  }

  function usersResultsHtml() {
    const users = cache.users || [];
    const q = search.users.trim().toLowerCase();
    const filtered = users.filter(
      (u) =>
        !q ||
        `${u.username} ${u.user_type} ${u.access_code}`
          .toLowerCase()
          .includes(q),
    );
    return `<div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>User</th><th>Role</th><th>Access code</th><th>Status</th><th>Data</th><th>Current total</th><th>Last login</th><th style="text-align:right">Actions</th></tr></thead>
          <tbody>
            ${
              filtered.length
                ? filtered
                    .map((u) => {
                      const isMe = u.id === S.user.id;
                      const isAdminRow = u.user_type === "admin";
                      return `<tr data-user="${u.id}">
                <td data-label="User"><div class="cell-user"><div class="avatar">${esc((u.username || "?").slice(0, 2).toUpperCase())}</div><div><div class="strong">${esc(u.username)}${isMe ? ` <span class="chip accent tiny">you</span>` : ""}</div><div class="tiny faint">#${u.id} · joined ${esc(fmtDate(u.created_at))}</div></div></div></td>
                <td data-label="Role"><span class="chip ${u.user_type === "admin" ? "accent" : ""}">${esc(u.user_type)}</span></td>
                <td data-label="Access code"><span class="mono small">${esc(u.access_code || "—")}</span> <button class="icon-btn sm" data-copy-code title="Copy access code" aria-label="Copy access code">${icon("copy", "sm")}</button></td>
                <td data-label="Status"><button class="switch ${u.is_active ? "on" : ""}" data-toggle-active role="switch" aria-checked="${u.is_active}" aria-label="Toggle active for ${esc(u.username)}" ${isMe ? "disabled title='Cannot disable yourself'" : ""}></button></td>
                <td data-label="Data">${isAdminRow ? `<span class="chip accent tiny">management only</span>` : `<span class="tiny">${u.snapshot_count} snapshots · ${u.history_count} history</span>`}</td>
                <td data-label="Current total" class="mono strong">${isAdminRow ? `<span class="faint">—</span>` : fmtMoney(u.current_total)}</td>
                <td data-label="Last login"><span class="tiny muted">${u.last_login ? esc(timeAgo(u.last_login)) : "never"}</span></td>
                <td data-label="Actions"><div class="row gap-sm admin-row-actions" style="justify-content:flex-end">
                  ${
                    isAdminRow
                      ? ""
                      : `<button class="icon-btn sm" data-user-view title="View data" aria-label="View data">${icon("eye", "sm")}</button>
                  <button class="icon-btn sm" data-user-export title="Export data" aria-label="Export data">${icon("download", "sm")}</button>
                  <button class="icon-btn sm" data-user-import title="Import data" aria-label="Import data">${icon("upload", "sm")}</button>`
                  }
                  <button class="icon-btn sm" data-user-reset title="Reset password" aria-label="Reset password">${icon("key", "sm")}</button>
                  <button class="icon-btn sm danger" data-user-delete title="Delete user" aria-label="Delete user" ${isMe || isAdminRow ? "disabled" : ""}>${icon("trash", "sm")}</button>
                </div></td>
              </tr>`;
                    })
                    .join("")
                : `<tr class="admin-empty-row"><td colspan="8"><div class="empty">${icon("users", "lg")}<span>No users match “${esc(search.users)}”.</span></div></td></tr>`
            }
          </tbody>
        </table>
      </div>`;
  }

  function snapshotsTabHtml() {
    if (loading && !cache.snapshots)
      return `<div class="empty">${icon("refresh", "lg")}<span>Loading snapshots…</span></div>`;
    const snaps = cache.snapshots || [];
    return `<section class="panel panel-pad" data-reveal>
      <div class="section-head" style="margin-bottom:14px">
        <div><div class="section-title">${icon("archive", "sm")} All snapshots <span class="chip">${snaps.length}</span></div><div class="section-desc">Every archive snapshot across every workspace. Export the lot as one JSON document.</div></div>
        <div class="row gap-sm wrap admin-search-row">
          <input class="input admin-search" id="admin-snap-search" placeholder="Search snapshots…" style="width:200px" value="${esc(search.snapshots)}" aria-label="Search snapshots" />
          <button class="btn" data-export-all-snaps>${icon("download", "sm")} Export all snapshots</button>
        </div>
      </div>
      <div id="admin-snap-results">${snapshotsResultsHtml()}</div>
    </section>`;
  }

  function snapshotsResultsHtml() {
    const snaps = cache.snapshots || [];
    const q = search.snapshots.trim().toLowerCase();
    const filtered = snaps.filter(
      (s) => !q || `${s.username} ${s.note} ${s.id}`.toLowerCase().includes(q),
    );
    return `${
      filtered.length
        ? `<div class="history-grid">
        ${filtered
          .map((s, i) => {
            return `<article class="archive-card" data-reveal data-admin-snap="${s.id}" style="--i:${i}">
            <div class="archive-head"><div class="archive-ico">${icon("archive", "sm")}</div><div style="flex:1;min-width:0"><div class="archive-title">${esc(s.note || `Snapshot #${s.id}`)}</div><div class="archive-date">#${s.id} · ${esc(s.username || `user ${s.user_id}`)} · ${esc(fmtDate(s.created_at, true))}</div></div></div>
            <div class="row between"><div><div class="tiny faint" style="text-transform:uppercase;letter-spacing:.08em">Net worth</div><div class="archive-total">${fmtMoney(s.current_total)}</div></div><span class="chip">${esc(s.username || `user #${s.user_id}`)}</span></div>
            <div class="archive-actions">
              <button class="btn btn-sm btn-soft" data-admin-snap-view>${icon("eye", "sm")} View</button>
            </div>
          </article>`;
          })
          .join("")}
      </div>`
        : `<div class="empty"><div class="empty-ico">${icon("archive", "lg")}</div><div><strong>No snapshots found</strong><br/><span class="small">${search.snapshots ? "Try a different search." : "Snapshots saved by any user will appear here."}</span></div></div>`
    }`;
  }

  function dataTabHtml() {
    const users = (cache.users || []).filter((u) => u.user_type !== "admin");
    const options = users
      .map(
        (u) =>
          `<option value="${u.id}">${esc(u.username)} (#${u.id} · ${esc(u.user_type)})</option>`,
      )
      .join("");
    return `<div class="stack" style="gap:18px">
      <div class="admin-grid">
        <section class="panel panel-pad" data-reveal>
          <div class="panel-title">${icon("download", "sm")} Export a user's workspace</div>
          <div class="panel-sub" style="margin-bottom:14px">Downloads audit data, snapshots, history, ledger entities and transactions as one portable JSON document.</div>
          <div class="stack">
            <div class="field"><label for="admin-export-user">User</label><select class="select" id="admin-export-user">${options || `<option value="">No users</option>`}</select></div>
            <button class="btn btn-primary" data-admin-export-user>${icon("download", "sm")} Export JSON</button>
          </div>
        </section>
        <section class="panel panel-pad" data-reveal>
          <div class="panel-title">${icon("upload", "sm")} Import into a user's workspace</div>
          <div class="panel-sub" style="margin-bottom:14px">Replaces that user's audit, snapshots, history, ledger entities and transactions with the document's contents. Imported ids are remapped on the server.</div>
          <div class="stack">
            <div class="field"><label for="admin-import-user">Target user</label><select class="select" id="admin-import-user">${options || `<option value="">No users</option>`}</select></div>
            <button class="btn btn-primary" data-admin-import-user>${icon("upload", "sm")} Choose JSON &amp; import…</button>
          </div>
        </section>
      </div>
      <section class="panel panel-pad" data-reveal>
        <div class="panel-head"><div><div class="panel-title">${icon("archive", "sm")} Export all snapshots</div><div class="panel-sub">One document with every snapshot across every user.</div></div><button class="btn" data-export-all-snaps>${icon("download", "sm")} Export snapshots JSON</button></div>
        <div class="panel-head" style="margin-bottom:0"><div><div class="panel-title">${icon("refresh", "sm")} Portfolio backups</div><div class="panel-sub">Create and manage your own server-side backups in the Backups tab.</div></div><button class="btn" data-jump-tab="backups">${icon("chevronRight", "sm")} Open backups</button></div>
      </section>
      <div class="pending-panel" data-reveal style="border-color:var(--border);background:var(--surface)">
        <strong style="color:var(--muted)">${icon("alert", "sm")} Document format</strong>
        <p class="small muted">Documents use the FinancePro export schema: <code>{ exported_at, user_id, username, audit, snapshots, history, entities, transactions }</code>. Audit arrays may be JSON-encoded strings (server export) or arrays (client cache export). Exporting a user and re-importing it on another deployment is the supported migration path.</p>
      </div>
    </div>`;
  }

  function backupsTabHtml() {
    if (loading && !cache.backups)
      return `<div class="empty">${icon("refresh", "lg")}<span>Loading backups…</span></div>`;
    const list = cache.backups || [];
    const users = (cache.users || []).filter((u) => u.user_type !== "admin");
    const opts = users
      .map(
        (u, i) =>
          `<option value="${u.id}" ${i === 0 ? "selected" : ""}>${esc(u.username)} (#${u.id})</option>`,
      )
      .join("");
    return `<div class="stack" style="gap:18px">
      <section class="panel panel-pad" data-reveal>
        <div class="section-head" style="margin-bottom:12px">
          <div><div class="section-title">${icon("database", "sm")} Create a server backup</div><div class="section-desc">Snapshots a user's dashboard data into the server backup table. Admin accounts have no workspace of their own; backups target normal users.</div></div>
        </div>
        <div class="row wrap gap-sm admin-form-row" style="align-items:end">
          <div class="field admin-field admin-field-grow" style="min-width:200px;flex:1"><label for="backup-target">Target user</label><select class="select" id="backup-target">${opts || `<option value="">No users</option>`}</select></div>
          <div class="field admin-field" style="min-width:160px"><label for="backup-type">Backup type</label><select class="select" id="backup-type"><option value="manual">manual</option><option value="pre-import">pre-import</option><option value="pre-restore">pre-restore</option><option value="daily">daily</option></select></div>
          <button class="btn btn-primary" data-create-backup>${icon("plus", "sm")} Create backup</button>
        </div>
      </section>
      <section class="panel panel-pad" data-reveal>
        <div class="panel-head"><div><div class="panel-title">${icon("layers", "sm")} Backups <span class="chip">${list.length}</span></div><div class="panel-sub">Restore points stored on the server</div></div></div>
        ${
          list.length
            ? `<div class="admin-grid">${list
                .map(
                  (b) => `<div class="backup-card" data-reveal data-backup="${b.id}">
          <div class="row between"><span class="chip accent">${icon("database", "sm")} ${esc(b.backup_type || "manual")}</span><span class="chip">#${b.id}</span></div>
          <strong class="mono" style="font-size:18px">${fmtMoney(b.current_total)}</strong>
          <span class="tiny faint">${esc(fmtDate(b.created_at, true))} · ${timeAgo(b.created_at)} · ${esc(b.username || `user #${b.user_id}`)}</span>
          <div class="row gap-sm"><button class="btn btn-sm btn-soft" data-view-backup>${icon("eye", "sm")} View</button><button class="btn btn-sm btn-danger" data-del-backup>${icon("trash", "sm")} Delete</button></div>
        </div>`,
                )
                .join("")}</div>`
            : `<div class="empty"><div class="empty-ico">${icon("database", "lg")}</div><div><strong>No backups yet</strong><br/><span class="small">Create a backup above to store a restore point.</span></div></div>`
        }
      </section>
    </div>`;
  }

  function configTabHtml() {
    if (loading && !cache.config)
      return `<div class="empty">${icon("refresh", "lg")}<span>Loading config…</span></div>`;
    const rows = cache.config || [];
    return `<div class="stack" style="gap:18px">
      <section class="panel panel-pad" data-reveal>
        <div class="section-head" style="margin-bottom:14px">
          <div><div class="section-title">${icon("settings", "sm")} System config <span class="chip">${rows.length}</span></div><div class="section-desc">Key / label / formula rows exposed publicly via <code>/api/config/</code> and shown as formula chips on the dashboard.</div></div>
        </div>
        <div class="stack" id="config-rows">
          ${
            rows
              .map(
                (r, i) => `<div class="config-row" data-reveal data-config-row="${i}">
            <div class="field"><label>Key</label><input class="input mono" data-cfg-key value="${esc(r.key)}" readonly /></div>
            <div class="field"><label>Label</label><input class="input" data-cfg-label value="${esc(r.label || "")}" /></div>
            <div class="field"><label>Formula</label><input class="input mono" data-cfg-formula value="${esc(r.formula || "")}" /></div>
            <button class="btn btn-soft" data-cfg-save="${esc(r.key)}">${icon("save", "sm")} Save</button>
          </div>`,
              )
              .join("") || `<div class="empty small">No config rows yet.</div>`
          }
        </div>
      </section>
      <section class="panel panel-pad" data-reveal>
        <div class="panel-title">${icon("plus", "sm")} Add or update a config row</div>
        <div class="panel-sub" style="margin-bottom:12px">If the key already exists it will be updated; otherwise a new row is appended.</div>
        <div class="config-row">
          <div class="field"><label for="new-cfg-key">Key</label><input class="input mono" id="new-cfg-key" placeholder="e.g. daily_profit" /></div>
          <div class="field"><label for="new-cfg-label">Label</label><input class="input" id="new-cfg-label" placeholder="Display label" /></div>
          <div class="field"><label for="new-cfg-formula">Formula</label><input class="input mono" id="new-cfg-formula" placeholder="e.g. current_total - previous_amount" /></div>
          <button class="btn btn-primary" data-cfg-add>${icon("plus", "sm")} Add row</button>
        </div>
      </section>
    </div>`;
  }

  function activityTabHtml() {
    if (loading && !cache.activity)
      return `<div class="empty">${icon("refresh", "lg")}<span>Loading activity…</span></div>`;
    const list = cache.activity || [];
    return `<section class="panel panel-pad" data-reveal>
      <div class="section-head" style="margin-bottom:14px">
        <div><div class="section-title">${icon("activity", "sm")} Activity log <span class="chip">${list.length}</span></div><div class="section-desc">Server-side audit trail, newest first (up to 500 rows).</div></div>
        <input class="input admin-search" id="admin-activity-search" placeholder="Filter activity…" style="width:220px" value="${esc(search.activity)}" aria-label="Filter activity" />
      </div>
      <div id="admin-activity-results">${activityResultsHtml()}</div>
    </section>`;
  }

  function activityResultsHtml() {
    const list = cache.activity || [];
    const q = search.activity.trim().toLowerCase();
    const filtered = list.filter(
      (a) =>
        !q ||
        `${a.action} ${a.details} ${a.user_id} ${a.target_user_id} ${a.ip_address}`
          .toLowerCase()
          .includes(q),
    );
    return `${
      filtered.length
        ? `<div class="timeline-list" style="margin-top:0">
        ${filtered
          .map((a, i) => {
            const ico = ACTION_ICONS[a.action] || "activity";
            const tone = /delete|clear|disable|reset/.test(a.action)
              ? "warn"
              : /add|save|login|enable|import/.test(a.action)
                ? "ok"
                : /snapshot|history/.test(a.action)
                  ? "rose"
                  : "";
            return `<div class="activity-row" data-reveal style="--i:${Math.min(i, 20)}">
            <div class="timeline-dot ${tone}">${icon(ico, "sm")}</div>
            <div class="timeline-body">
              <div class="row between wrap gap-sm"><span class="timeline-title">${esc(String(a.action || "").replaceAll("_", " "))}</span><span class="tiny faint mono">${esc(fmtDate(a.created_at, true))} · ${esc(timeAgo(a.created_at))}</span></div>
              <div class="timeline-sub">${esc(a.details || "—")} <span class="faint">· actor #${a.user_id}${a.target_user_id ? ` → target #${a.target_user_id}` : ""} · ${esc(a.ip_address || "127.0.0.1")}</span></div>
            </div>
          </div>`;
          })
          .join("")}
      </div>`
        : `<div class="empty"><div class="empty-ico">${icon("activity", "lg")}</div><div><strong>No activity found</strong><br/><span class="small">${search.activity ? "Try a different filter." : "Actions will appear here as users work."}</span></div></div>`
    }`;
  }

  function contentHtml() {
    if (tab === "overview") return overviewHtml();
    if (tab === "users") return usersTabHtml();
    if (tab === "snapshots") return snapshotsTabHtml();
    if (tab === "data") return dataTabHtml();
    if (tab === "backups") return backupsTabHtml();
    if (tab === "config") return configTabHtml();
    return activityTabHtml();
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
    page.innerHTML = `${headerHtml()}<div id="admin-content">${contentHtml()}</div>`;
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

  // ── actions ─────────────────────────────────────────────────────────
  function openUserData(uid) {
    const u = (cache.users || []).find((x) => x.id === uid);
    const ctrl = openModal({
      title: `Workspace data · ${u ? u.username : `#${uid}`}`,
      iconName: "eye",
      size: "lg",
      body: `<div class="empty">${icon("refresh", "lg")}<span>Loading user data…</span></div>`,
      footer: `<button class="btn" data-close>Close</button><button class="btn btn-primary" data-view-export>${icon("download", "sm")} Export this user</button>`,
    });
    $("[data-view-export]", ctrl.footer).addEventListener("click", () =>
      exportUser(uid),
    );
    api(`/api/admin/user/${uid}/data/`, { silent: true }).then((res) => {
      if (!res.ok) {
        ctrl.setBody(
          `<div class="empty">${icon("alert", "lg")}<span>${esc(res.error || "Could not load user data")}</span></div>`,
        );
        return;
      }
      const audit = normalizeAudit(res.data.audit || res.data.data || {});
      const m = computeMetrics(audit);
      ctrl.setBody(`<div class="row wrap gap-sm" style="margin-bottom:10px">
          <span class="chip accent">${esc(res.data.user?.username || `user #${uid}`)}</span>
          <span class="chip">${esc(res.data.user?.user_type || "")}</span>
          <span class="chip ok">Net worth ${fmtMoney(m.current)}</span>
          <span class="chip ${res.data.user?.is_active ? "ok" : "danger"}">${res.data.user?.is_active ? "active" : "inactive"}</span>
        </div>
        ${MODULE_KEYS.map(
          (k) => `<div class="snap-section">
          <div class="row between"><div class="row gap-sm"><span class="mark ${k}"></span><strong style="font-size:13px">${esc(MODULES[k].label)}</strong><span class="chip">${(audit[k] || []).length} items</span></div><span class="mono strong">${fmtMoney(m[k])}</span></div>
          ${(audit[k] || []).map((it) => `<div class="snap-row"><span>${esc(it.name)}${it.note ? ` <span class="faint tiny">· ${esc(it.note)}</span>` : ""}</span><span class="mono">${fmtMoney(it.amount)}</span></div>`).join("") || `<div class="snap-row"><span class="faint">No items</span></div>`}
        </div>`,
        ).join("")}`);
    });
  }

  async function exportUser(uid) {
    const res = await api(`/api/admin/user/${uid}/export/`, { silent: true });
    if (!res.ok) {
      toast.error(
        "Export failed",
        res.networkError ? "Server unreachable." : res.error,
      );
      return;
    }
    const doc = res.data || {};
    downloadJson(
      `financepro-${doc.username || `user-${uid}`}-${new Date().toISOString().slice(0, 10)}.json`,
      doc,
    );
    toast.success(
      "Export ready",
      `Workspace for ${doc.username || `user #${uid}`} downloaded.`,
    );
  }

  async function openAddUser() {
    const body = h(`<form class="stack" id="add-user-form" novalidate>
      <div class="field-row">
        <div class="field"><label for="new-user-name">Username</label><input class="input" id="new-user-name" autocomplete="off" spellcheck="false" placeholder="e.g. grace" /></div>
        <div class="field"><label for="new-user-role">Role</label><select class="select" id="new-user-role"><option value="user">user</option><option value="admin">admin</option></select></div>
      </div>
      <div class="field-row">
        <div class="field"><label for="new-user-pw">Password</label><input class="input" id="new-user-pw" type="text" autocomplete="new-password" placeholder="Temporary password" /></div>
        <div class="field"><label for="new-user-code">Access code <span class="faint">(optional)</span></label><input class="input mono" id="new-user-code" inputmode="numeric" maxlength="12" placeholder="auto-generate" /></div>
      </div>
      <label class="checkline"><input type="checkbox" id="new-user-active" checked /> Account is active immediately</label>
      <p class="tiny faint">New users start with a seeded dashboard and can sign in by password or access code.</p>
    </form>`);
    const ctrl = openModal({
      title: "Add workspace user",
      iconName: "user",
      body,
      footer: `<button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="new-user-save">${icon("plus", "sm")} Create user</button>`,
    });
    $("#new-user-save", ctrl.footer).addEventListener("click", async () => {
      const username = $("#new-user-name", body).value.trim();
      const password = $("#new-user-pw", body).value;
      const access_code = $("#new-user-code", body).value.trim();
      const user_type = $("#new-user-role", body).value;
      const is_active = $("#new-user-active", body).checked;
      if (!username || !password) {
        toast.warning("Missing fields", "Username and password are required.");
        return;
      }
      if (username.length < 3) {
        toast.warning("Username too short", "Use at least 3 characters.");
        return;
      }
      if (password.length < 6) {
        toast.warning("Password too short", "Use at least 6 characters.");
        return;
      }
      const btn = $("#new-user-save", ctrl.footer);
      btn.disabled = true;
      const res = await api("/api/users/add/", {
        method: "POST",
        body: { username, password, access_code, user_type, is_active },
        silent: true,
      });
      btn.disabled = false;
      if (!res.ok) {
        toast.error("Could not add user", res.error || "Unknown error");
        return;
      }
      ctrl.close();
      toast.success(
        "User created",
        `${res.data.username} · access code ${res.data.access_code}`,
      );
      cache.users = null;
      cache.overview = null;
      loadCurrent(true);
    });
  }

  function resetPassword(user) {
    const body = h(`<form class="stack">
      <p class="small muted">Set a new password for <strong>${esc(user.username)}</strong>. Share it securely; they can change it from the dashboard.</p>
      <div class="field"><label for="reset-pw">New password</label><input class="input" id="reset-pw" type="text" autocomplete="new-password" placeholder="At least 6 characters" /></div>
      <div class="field"><label for="reset-pw2">Confirm password</label><input class="input" id="reset-pw2" type="text" autocomplete="new-password" placeholder="Repeat password" /></div>
      <div class="setup-result" data-reset-msg></div>
    </form>`);
    const ctrl = openModal({
      title: `Reset password · ${user.username}`,
      iconName: "key",
      size: "sm",
      body,
      footer: `<button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="reset-save">${icon("check", "sm")} Reset password</button>`,
    });
    $("#reset-save", ctrl.footer).addEventListener("click", async () => {
      const p1 = $("#reset-pw", body).value,
        p2 = $("#reset-pw2", body).value;
      const msg = $("[data-reset-msg]", body);
      if (!p1 || p1.length < 6) {
        msg.textContent = "Password must be at least 6 characters.";
        msg.className = "setup-result err";
        return;
      }
      if (p1 !== p2) {
        msg.textContent = "Passwords do not match.";
        msg.className = "setup-result err";
        return;
      }
      const btn = $("#reset-save", ctrl.footer);
      btn.disabled = true;
      const res = await api("/api/users/reset-password/", {
        method: "POST",
        body: { id: user.id, user_id: user.id, new_password: p1 },
        silent: true,
      });
      btn.disabled = false;
      if (!res.ok) {
        msg.textContent = res.error || "Reset failed";
        msg.className = "setup-result err";
        return;
      }
      ctrl.close();
      toast.success(
        "Password reset",
        `${user.username}'s password was updated.`,
      );
    });
  }

  async function importIntoUser(uid) {
    const user = (cache.users || []).find((u) => u.id === uid);
    const file = await pickFile();
    if (!file) return;
    const doc = safeParse(file.text, null);
    if (!doc || typeof doc !== "object") {
      toast.error("Invalid file", "That file is not valid JSON.");
      return;
    }
    if (!doc.audit && !doc.snapshots && !doc.history) {
      toast.error(
        "Unrecognised document",
        "Expected a FinancePro export containing audit, snapshots or history.",
      );
      return;
    }
    const ok = await confirmDialog({
      title: "Replace user data?",
      message: `Importing “${file.name}” into ${user ? user.username : `user #${uid}`} will REPLACE their audit, snapshots, history, ledger entities and transactions. Consider exporting a backup first.`,
      confirmText: "Import & replace",
      danger: true,
      iconName: "upload",
    });
    if (!ok) return;
    const res = await api("/api/admin/user/import/", {
      method: "POST",
      body: { user_id: uid, document: doc },
      silent: true,
      timeout: 25000,
    });
    if (!res.ok) {
      toast.error(
        "Import failed",
        res.networkError
          ? "Server unreachable."
          : res.error || "Invalid import document",
      );
      return;
    }
    toast.success(
      "Import complete",
      `${res.data.snapshots} snapshots, ${res.data.history} history entries, ${res.data.transactions} transactions loaded.`,
    );
    cache.users = null;
    cache.overview = null;
    cache.snapshots = null;
    cache.activity = null;
    loadCurrent(true);
    bus.emit("data-changed");
  }

  function viewBackup(b) {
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

  function bind() {
    $$("[data-admin-tab]", page).forEach((btn) =>
      btn.addEventListener("click", () => setTab(btn.dataset.adminTab)),
    );
    $("[data-admin-refresh]", page)?.addEventListener("click", () => {
      cache[tab === "data" ? "users" : tab] = null;
      loadCurrent(true);
    });
    $$("[data-jump]", page).forEach((el) => {
      const go = () => setTab(el.dataset.jump);
      el.addEventListener("click", go);
      el.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          go();
        }
      });
    });
    $$("[data-jump-tab]", page).forEach((el) =>
      el.addEventListener("click", () => setTab(el.dataset.jumpTab)),
    );
    $$("[data-open-add-user]", page).forEach((el) =>
      el.addEventListener("click", openAddUser),
    );

    // users table
    const userSearch = $("#admin-user-search", page);
    if (userSearch)
      userSearch.addEventListener("input", () => {
        search.users = userSearch.value;
        const holder = $("#admin-users-results", page);
        if (!holder) return;
        holder.innerHTML = usersResultsHtml();
        bindUserRows(holder);
        initScrollReveal(holder);
      });
    function bindUserRows(scope) {
      $$("tr[data-user]", scope).forEach((row) => {
        const uid = Number(row.dataset.user);
        const user = (cache.users || []).find((u) => u.id === uid);
        if (!user) return;
        $("[data-copy-code]", row)?.addEventListener("click", async () => {
          try {
            await navigator.clipboard.writeText(user.access_code || "");
            toast.success("Copied", `Access code for ${user.username} copied.`);
          } catch {
            toast.info("Access code", `${user.username}: ${user.access_code}`);
          }
        });
        $("[data-toggle-active]", row)?.addEventListener("click", async (e) => {
          if (uid === S.user.id) return;
          const btn = e.currentTarget;
          btn.disabled = true;
          const res = await api("/api/admin/user/toggle/", {
            method: "POST",
            body: { user_id: uid, id: uid },
            silent: true,
          });
          btn.disabled = false;
          if (!res.ok) {
            toast.error("Toggle failed", res.error || "Unknown error");
            return;
          }
          const updated = res.data || { ...user, is_active: !user.is_active };
          user.is_active = updated.is_active;
          btn.classList.toggle("on", !!user.is_active);
          btn.setAttribute("aria-checked", String(!!user.is_active));
          toast.success(
            user.is_active ? "User enabled" : "User disabled",
            `${user.username} is now ${user.is_active ? "active" : "inactive"}.`,
          );
          cache.overview = null;
        });
        $("[data-user-view]", row)?.addEventListener("click", () =>
          openUserData(uid),
        );
        $("[data-user-export]", row)?.addEventListener("click", () =>
          exportUser(uid),
        );
        $("[data-user-import]", row)?.addEventListener("click", () =>
          importIntoUser(uid),
        );
        $("[data-user-reset]", row)?.addEventListener("click", () =>
          resetPassword(user),
        );
        $("[data-user-delete]", row)?.addEventListener("click", async () => {
          if (uid === S.user.id) return;
          const ok = await confirmDialog({
            title: `Delete ${user.username}?`,
            message: `This permanently removes ${user.username}'s login, audit data, snapshots, history, backups and ledger records. This cannot be undone.`,
            confirmText: "Delete user",
            danger: true,
            iconName: "trash",
          });
          if (!ok) return;
          const res = await api("/api/users/delete/", {
            method: "POST",
            body: { id: uid, user_id: uid },
            silent: true,
          });
          if (!res.ok) {
            toast.error("Delete failed", res.error || "Unknown error");
            return;
          }
          toast.success("User deleted", `${user.username} was removed.`);
          cache.users = (cache.users || []).filter((u) => u.id !== uid);
          cache.overview = null;
          loadCurrent(true);
        });
      });
    }
    bindUserRows(page);

    // snapshots
    const snapSearch = $("#admin-snap-search", page);
    if (snapSearch)
      snapSearch.addEventListener("input", () => {
        search.snapshots = snapSearch.value;
        const holder = $("#admin-snap-results", page);
        if (!holder) return;
        holder.innerHTML = snapshotsResultsHtml();
        bindSnapCards(holder);
        initScrollReveal(holder);
      });
    $$("[data-export-all-snaps]", page).forEach((btn) =>
      btn.addEventListener("click", async () => {
        const res = await api("/api/admin/export/snapshots/", { silent: true });
        if (!res.ok) {
          toast.error(
            "Export failed",
            res.networkError ? "Server unreachable." : res.error,
          );
          return;
        }
        downloadJson(
          `financepro-all-snapshots-${new Date().toISOString().slice(0, 10)}.json`,
          res.data || {},
        );
        toast.success(
          "Snapshots exported",
          "All snapshots downloaded as one JSON document.",
        );
      }),
    );
    function bindSnapCards(scope) {
      $$(".archive-card[data-admin-snap]", scope).forEach((card) => {
        const snap = (cache.snapshots || []).find(
          (s) => String(s.id) === card.dataset.adminSnap,
        );
        if (!snap) return;
        const own = snap.user_id === S.user.id;
        $("[data-admin-snap-view]", card)?.addEventListener("click", () => {
          openSnapshotModal(
            snap,
            own
              ? {
                  onRestore: async (s) => {
                    const res = await api("/api/snapshot/restore/", {
                      method: "POST",
                      body: { id: s.id, snapshot_id: s.id },
                      silent: true,
                    });
                    if (res.ok) {
                      toast.success(
                        "Snapshot restored",
                        "It was restored into your own workspace (snapshot belongs to you).",
                      );
                    } else toast.error("Restore failed", res.error);
                  },
                  onDelete: async (s) => {
                    const ok = await confirmDialog({
                      title: "Delete snapshot?",
                      message: `Snapshot #${s.id} will be removed from your archive.`,
                      confirmText: "Delete snapshot",
                      danger: true,
                    });
                    if (!ok) return;
                    const res = await api("/api/snapshot/delete/", {
                      method: "POST",
                      body: { id: s.id, snapshot_id: s.id },
                      silent: true,
                    });
                    if (res.ok) {
                      toast.success("Snapshot deleted");
                      loadCurrent(true);
                    } else toast.error("Delete failed", res.error);
                  },
                }
              : {},
          );
        });
        $("[data-admin-snap-del]", card)?.addEventListener(
          "click",
          async () => {
            const ok = await confirmDialog({
              title: "Delete snapshot?",
              message: `Snapshot #${snap.id} will be removed from your archive.`,
              confirmText: "Delete snapshot",
              danger: true,
            });
            if (!ok) return;
            const res = await api("/api/snapshot/delete/", {
              method: "POST",
              body: { id: snap.id, snapshot_id: snap.id },
              silent: true,
            });
            if (res.ok) {
              toast.success("Snapshot deleted");
              loadCurrent(true);
            } else toast.error("Delete failed", res.error);
          },
        );
      });
    }
    bindSnapCards(page);

    // data tab
    $("[data-admin-export-user]", page)?.addEventListener("click", () => {
      const uid = Number($("#admin-export-user", page)?.value || 0);
      if (!uid) {
        toast.warning("Select a user first");
        return;
      }
      exportUser(uid);
    });
    $("[data-admin-import-user]", page)?.addEventListener("click", () => {
      const uid = Number($("#admin-import-user", page)?.value || 0);
      if (!uid) {
        toast.warning("Select a target user first");
        return;
      }
      importIntoUser(uid);
    });

    // backups
    $("[data-create-backup]", page)?.addEventListener("click", async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      const uid = Number($("#backup-target", page)?.value || 0);
      const btype = $("#backup-type", page)?.value || "manual";
      const res = await api("/api/backup/create/", {
        method: "POST",
        body: { user_id: uid || undefined, backup_type: btype },
        silent: true,
      });
      btn.disabled = false;
      if (!res.ok) {
        toast.error(
          "Backup failed",
          res.networkError ? "Server unreachable." : res.error,
        );
        return;
      }
      toast.success(
        "Backup created",
        `Backup #${res.data?.id ?? ""} saved · ${fmtMoney(res.data?.current_total ?? 0)}`,
      );
      cache.backups = null;
      loadCurrent(true);
    });
    $$(".backup-card[data-backup]", page).forEach((card) => {
      const b = (cache.backups || []).find(
        (x) => String(x.id) === card.dataset.backup,
      );
      if (!b) return;
      $("[data-view-backup]", card)?.addEventListener("click", () =>
        viewBackup(b),
      );
      $("[data-del-backup]", card)?.addEventListener("click", async () => {
        const ok = await confirmDialog({
          title: "Delete backup?",
          message: `Backup #${b.id} will be permanently removed.`,
          confirmText: "Delete backup",
          danger: true,
        });
        if (!ok) return;
        const res = await api("/api/backup/delete/", {
          method: "POST",
          body: { id: b.id, backup_id: b.id },
          silent: true,
        });
        if (res.ok) {
          toast.success("Backup deleted");
          cache.backups = (cache.backups || []).filter((x) => x.id !== b.id);
          loadCurrent(true);
        } else toast.error("Delete failed", res.error);
      });
    });

    // config
    $$("[data-cfg-save]", page).forEach((btn) =>
      btn.addEventListener("click", async () => {
        const row = btn.closest("[data-config-row]");
        const key = $("[data-cfg-key]", row).value.trim();
        const label = $("[data-cfg-label]", row).value.trim();
        const formula = $("[data-cfg-formula]", row).value.trim();
        btn.disabled = true;
        const res = await api("/api/admin/config/update/", {
          method: "POST",
          body: { key, label, formula },
          silent: true,
        });
        btn.disabled = false;
        if (!res.ok) {
          toast.error("Config save failed", res.error || "Unknown error");
          return;
        }
        cache.config = Array.isArray(res.data) ? res.data : cache.config;
        storage.remove("cached_config");
        toast.success(
          "Config saved",
          `${key} updated. Dashboard chips refresh next time the dashboard loads.`,
        );
        paint();
      }),
    );
    $("[data-cfg-add]", page)?.addEventListener("click", async (e) => {
      const key = $("#new-cfg-key", page).value.trim();
      const label = $("#new-cfg-label", page).value.trim();
      const formula = $("#new-cfg-formula", page).value.trim();
      if (!key) {
        toast.warning("Key required", "Enter a config key.");
        $("#new-cfg-key", page).focus();
        return;
      }
      const btn = e.currentTarget;
      btn.disabled = true;
      const res = await api("/api/admin/config/update/", {
        method: "POST",
        body: { key, label: label || key, formula },
        silent: true,
      });
      btn.disabled = false;
      if (!res.ok) {
        toast.error("Config save failed", res.error || "Unknown error");
        return;
      }
      cache.config = Array.isArray(res.data) ? res.data : cache.config;
      storage.remove("cached_config");
      toast.success("Config row saved", key);
      paint();
    });

    // activity
    const actSearch = $("#admin-activity-search", page);
    if (actSearch)
      actSearch.addEventListener("input", () => {
        search.activity = actSearch.value;
        const holder = $("#admin-activity-results", page);
        if (holder) {
          holder.innerHTML = activityResultsHtml();
          initScrollReveal(holder);
        }
      });

    // On mobile the admin tab strip scrolls horizontally; keep the active tab in view.
    requestAnimationFrame(() => {
      const strip = $(".admin-tabs", page);
      const activeTab = $(".admin-tab.active", strip || page);
      if (!strip || !activeTab) return;
      const target =
        activeTab.offsetLeft - (strip.clientWidth - activeTab.offsetWidth) / 2;
      const max = Math.max(0, strip.scrollWidth - strip.clientWidth);
      strip.scrollLeft = Math.max(0, Math.min(max, target));
    });
  }

  unsubs.push(
    bus.on("online", () => {
      /* keep view */
    }),
  );
  paint();
  loadCurrent();
  return () => {
    unsubs.forEach((fn) => {
      try {
        fn();
      } catch {}
    });
  };
}
