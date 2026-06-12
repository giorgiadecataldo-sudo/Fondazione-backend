import { Fragment, useEffect, useMemo, useState } from "react";
import { sb } from "../lib/supabase";

// Mirrors public.audit_log (migration 0015). Read-only; rows are written only by
// the audit_capture() trigger and are visible to is_super() admins.
type Json = Record<string, unknown> | null;

interface AuditRow {
  id: number;
  table_name: string;
  op: "INSERT" | "UPDATE" | "DELETE";
  row_pk: string | null;
  old_data: Json;
  new_data: Json;
  changed_by: string | null;
  changed_by_email: string | null;
  changed_at: string;
}

// The tables wired to the audit trigger, for the filter dropdown.
const TABLES = [
  "products", "product_images", "categories", "brands", "news", "pages",
  "locations", "people", "site_settings", "banners", "faqs", "nav_items",
  "media", "contact_forms", "contact_form_routing", "policies", "leads",
  "admin_allowlist", "admins",
] as const;

const OP_BADGE: Record<string, string> = {
  INSERT: "badge--green", UPDATE: "badge--yellow", DELETE: "badge--red",
};
const OP_LABEL: Record<string, string> = {
  INSERT: "Creazione", UPDATE: "Modifica", DELETE: "Eliminazione",
};

function fmt(ts: string): string {
  return new Date(ts).toLocaleString("it-IT", { dateStyle: "short", timeStyle: "medium" });
}

// diffRows: presenta cosa è cambiato in una riga di audit, distinguendo
// (decisione utente) AGGIUNTO / RIMOSSO / MODIFICATO. Il confronto è sul JSON
// completo; i valori vengono troncati solo per la visualizzazione (i blob tipo
// pages.body_json renderebbero la tabella illeggibile). Chiavi ordinate.
type ChangeKind = "added" | "removed" | "modified";

function trunc(s: string, max = 120): string {
  return s.length > max ? s.slice(0, max) + "…" : s;
}

function diffRows(oldData: Json, newData: Json): { key: string; kind: ChangeKind; from: string; to: string }[] {
  const o = (oldData ?? {}) as Record<string, unknown>;
  const n = (newData ?? {}) as Record<string, unknown>;
  const keys = Array.from(new Set([...Object.keys(o), ...Object.keys(n)])).sort();
  const out: { key: string; kind: ChangeKind; from: string; to: string }[] = [];
  for (const k of keys) {
    const hadOld = k in o && o[k] !== null;
    const hasNew = k in n && n[k] !== null;
    const fromRaw = JSON.stringify(o[k] ?? null);
    const toRaw = JSON.stringify(n[k] ?? null);
    if (fromRaw === toRaw) continue;                       // confronto sul valore pieno
    const kind: ChangeKind = !hadOld ? "added" : !hasNew ? "removed" : "modified";
    out.push({ key: k, kind, from: trunc(fromRaw), to: trunc(toRaw) });
  }
  return out;
}

const KIND_META: Record<ChangeKind, { sym: string; label: string; badge: string }> = {
  added:    { sym: "＋", label: "Aggiunto",  badge: "badge--green" },
  removed:  { sym: "－", label: "Rimosso",   badge: "badge--red" },
  modified: { sym: "～", label: "Modificato", badge: "badge--yellow" },
};

// `embedded`: rendered inside AdminUsersArea (tab shell) → the area owns the
// page-head, so suppress this component's own header. See AdminUsers.
export default function AuditLog({ embedded = false }: { embedded?: boolean }) {
  const [rows, setRows] = useState<AuditRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tableFilter, setTableFilter] = useState("");
  const [emailFilter, setEmailFilter] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [limit, setLimit] = useState(100);
  const [expanded, setExpanded] = useState<number | null>(null);

  useEffect(() => {
    let q = sb.from("audit_log")
      .select("id, table_name, op, row_pk, old_data, new_data, changed_by, changed_by_email, changed_at")
      .order("changed_at", { ascending: false })
      .limit(limit);
    if (tableFilter) q = q.eq("table_name", tableFilter);
    if (emailFilter.trim()) q = q.ilike("changed_by_email", `%${emailFilter.trim()}%`);
    if (fromDate) q = q.gte("changed_at", new Date(fromDate).toISOString());
    if (toDate)   q = q.lte("changed_at", new Date(toDate + "T23:59:59").toISOString());
    q.then(({ data, error }) => {
      if (error) setError(error.message);
      else { setError(null); setRows((data ?? []) as unknown as AuditRow[]); }
    });
  }, [tableFilter, emailFilter, fromDate, toDate, limit]);

  const atLimit = useMemo(() => rows != null && rows.length >= limit, [rows, limit]);

  return (
    <>
      {!embedded && (
        <div className="page-head">
          <div>
            <h1>Attività</h1>
            <p className="sub">Registro delle modifiche al contenuto, con autore, data e ora.</p>
          </div>
        </div>
      )}

      <div className="card" style={{ marginBottom: 16 }}>
        <div className="row" style={{ gap: 16, flexWrap: "wrap" }}>
          <div>
            <label>Tabella</label>
            <select value={tableFilter} onChange={e => setTableFilter(e.target.value)}>
              <option value="">Tutte</option>
              {TABLES.map(t => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>
          <div>
            <label>Utente (email)</label>
            <input type="text" value={emailFilter} placeholder="contiene…" onChange={e => setEmailFilter(e.target.value)} />
          </div>
          <div>
            <label>Dal</label>
            <input type="date" value={fromDate} onChange={e => setFromDate(e.target.value)} />
          </div>
          <div>
            <label>Al</label>
            <input type="date" value={toDate} onChange={e => setToDate(e.target.value)} />
          </div>
        </div>
      </div>

      {error && <div className="notice notice--err">{error}</div>}

      <div className="card" style={{ padding: 0 }}>
        <table className="table">
          <thead>
            <tr>
              <th>Data e ora</th>
              <th>Utente</th>
              <th>Azione</th>
              <th>Tabella</th>
              <th>Record</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {rows === null && <tr><td colSpan={6} style={{ textAlign: "center", padding: 32 }} className="muted">Caricamento…</td></tr>}
            {rows?.length === 0 && <tr><td colSpan={6} style={{ textAlign: "center", padding: 32 }} className="muted">Nessuna attività con questi filtri.</td></tr>}
            {rows?.map(r => {
              const isOpen = expanded === r.id;
              const changes = isOpen ? diffRows(r.old_data, r.new_data) : [];
              return (
                <Fragment key={r.id}>
                  <tr>
                    <td className="muted" style={{ whiteSpace: "nowrap" }}>{fmt(r.changed_at)}</td>
                    <td>{r.changed_by_email ?? <span className="muted">sistema</span>}</td>
                    <td><span className={"badge " + (OP_BADGE[r.op] ?? "badge--gray")}>{OP_LABEL[r.op] ?? r.op}</span></td>
                    <td className="muted">{r.table_name}</td>
                    <td className="muted" style={{ maxWidth: 180, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.row_pk ?? "—"}</td>
                    <td className="actions">
                      <button type="button" className="linklike" onClick={() => setExpanded(isOpen ? null : r.id)}>{isOpen ? "Chiudi" : "Dettaglio"}</button>
                    </td>
                  </tr>
                  {isOpen && (
                    <tr>
                      <td colSpan={6} style={{ background: "var(--bg)" }}>
                        {r.op === "INSERT" && <p className="muted" style={{ margin: "4px 0 8px" }}>Record creato.</p>}
                        {r.op === "DELETE" && <p className="muted" style={{ margin: "4px 0 8px" }}>Record eliminato.</p>}
                        {changes.length === 0
                          ? <p className="muted" style={{ margin: "4px 0" }}>Nessuna differenza nei valori.</p>
                          : (
                            <table className="table" style={{ margin: 0 }}>
                              <thead><tr><th style={{ width: 110 }}></th><th>Campo</th><th>Prima</th><th>Dopo</th></tr></thead>
                              <tbody>
                                {changes.map(c => (
                                  <tr key={c.key}>
                                    <td><span className={"badge " + KIND_META[c.kind].badge}>{KIND_META[c.kind].sym} {KIND_META[c.kind].label}</span></td>
                                    <td><b>{c.key}</b></td>
                                    <td className="muted" style={{ wordBreak: "break-word" }}>{c.kind === "added" ? "—" : c.from}</td>
                                    <td style={{ wordBreak: "break-word" }}>{c.kind === "removed" ? "—" : c.to}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          )}
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>

      {atLimit && (
        <div className="row" style={{ justifyContent: "center", marginTop: 16 }}>
          <button className="ghost" onClick={() => setLimit(l => l + 100)}>Mostra di più</button>
        </div>
      )}
    </>
  );
}
