import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { sb } from "../lib/supabase";
import { useToast } from "../lib/toast";
import { pubState, PUB_STATE_META, fmtDateTime, fmtDateLong, type PubState } from "../lib/news";
import { getRecruitmentFormIds } from "../lib/recruitment";

interface Row {
  id: string; slug: string; title: string;
  location: string | null; contract_type: string | null;
  published_at: string | null; featured: boolean;
}

type Filter = "all" | PubState;

// Stesso ordine editoriale del Blog: ciò che richiede attenzione prima.
const STATE_RANK: Record<PubState, number> = { scheduled: 0, draft: 1, published: 2 };

const FILTERS: { key: Filter; label: string }[] = [
  { key: "all",       label: "Tutte" },
  { key: "draft",     label: "Bozze" },
  { key: "scheduled", label: "Programmate" },
  { key: "published", label: "Pubblicate" },
];

export default function PositionsList() {
  const toast = useToast();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [formId, setFormId] = useState<string | null>(null);

  async function load() {
    const { data, error } = await sb.from("job_positions").select("*")
      .order("published_at", { ascending: false, nullsFirst: false });
    if (error) setError(error.message); else setRows((data ?? []) as Row[]);
  }
  useEffect(() => {
    load();
    getRecruitmentFormIds().then(ids => setFormId(ids[0] ?? null));
  }, []);

  async function remove(id: string, title: string) {
    if (!confirm(`Eliminare la posizione "${title}"? L'azione non può essere annullata.`)) return;
    const { error } = await sb.from("job_positions").delete().eq("id", id);
    if (error) toast.error(error.message); else load();
  }

  const now = useMemo(() => new Date(), [rows]);
  const decorated = useMemo(
    () => (rows ?? []).map(r => ({ ...r, state: pubState(r.published_at, now) })),
    [rows, now],
  );
  const counts = useMemo(() => {
    const c: Record<Filter, number> = { all: decorated.length, draft: 0, scheduled: 0, published: 0 };
    for (const r of decorated) c[r.state]++;
    return c;
  }, [decorated]);
  const visible = useMemo(() => {
    const list = filter === "all" ? decorated : decorated.filter(r => r.state === filter);
    return [...list].sort((a, b) => {
      const byState = STATE_RANK[a.state] - STATE_RANK[b.state];
      if (byState !== 0) return byState;
      if (a.state === "scheduled") return new Date(a.published_at!).getTime() - new Date(b.published_at!).getTime();
      if (a.state === "published") return new Date(b.published_at!).getTime() - new Date(a.published_at!).getTime();
      return 0;
    });
  }, [decorated, filter]);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Lavora con noi</h1>
          <p className="sub">Posizioni aperte mostrate sulla pagina «Lavora con noi», prima del modulo di candidatura.</p>
        </div>
        <Link to="/positions/new"><button className="primary">+ Nuova posizione</button></Link>
      </div>

      {/* Modulo candidature — riusa il FormEditor del form lavora-con-noi */}
      <div className="card" style={{ marginBottom: 16, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <div>
          <b>Modulo candidature</b>
          <div className="muted" style={{ fontSize: 13 }}>Email di destinazione, risposta automatica e campi del form di candidatura.</div>
        </div>
        {formId
          ? <Link to={`/forms/${formId}`}><button className="ghost">Configura modulo →</button></Link>
          : <span className="muted" style={{ fontSize: 13 }}>Modulo non trovato</span>}
      </div>

      {error && <div className="notice notice--err">{error}</div>}

      <div style={{ display: "flex", gap: 8, marginBottom: 16, flexWrap: "wrap" }}>
        {FILTERS.map(f => (
          <button key={f.key} type="button" className={filter === f.key ? "primary" : "ghost"}
            onClick={() => setFilter(f.key)} aria-pressed={filter === f.key}>
            {f.label} <span style={{ opacity: 0.7 }}>({counts[f.key]})</span>
          </button>
        ))}
      </div>

      <div className="card" style={{ padding: 0 }}>
        <table className="table">
          <thead>
            <tr><th>Titolo</th><th>Sede</th><th>Contratto</th><th>Stato</th><th>Quando</th><th></th></tr>
          </thead>
          <tbody>
            {rows === null && <tr><td colSpan={6} style={{ textAlign: "center", padding: 32 }} className="muted">Caricamento…</td></tr>}
            {rows !== null && visible.length === 0 && (
              <tr><td colSpan={6} style={{ textAlign: "center", padding: 32 }} className="muted">
                {filter === "all" ? "Nessuna posizione. Creane una." : "Nessuna posizione in questo stato."}
              </td></tr>
            )}
            {visible.map(r => {
              const meta = PUB_STATE_META[r.state];
              return (
                <tr key={r.id}>
                  <td>
                    <b>{r.title}</b>
                    {r.featured && <span className="badge badge--green" style={{ marginLeft: 8 }}>IN EVIDENZA</span>}
                    <div className="muted" style={{ fontSize: 12 }}>/{r.slug}</div>
                  </td>
                  <td>{r.location || <span className="muted">—</span>}</td>
                  <td>{r.contract_type || <span className="muted">—</span>}</td>
                  <td><span className={`badge ${meta.badgeClass}`}>{meta.label}</span></td>
                  <td>
                    {r.state === "draft"     && <span className="muted">—</span>}
                    {r.state === "scheduled" && <span>Online il <b>{fmtDateTime(r.published_at)}</b></span>}
                    {r.state === "published" && <span className="muted">Pubblicata il {fmtDateLong(r.published_at)}</span>}
                  </td>
                  <td className="actions">
                    <Link to={`/positions/${r.id}`}>Modifica</Link>
                    {" · "}
                    <button type="button" className="linklike danger" onClick={() => remove(r.id, r.title)} style={{ color: "var(--danger)" }}>Elimina</button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
