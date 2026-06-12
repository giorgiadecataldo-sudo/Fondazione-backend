import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { sb, publicAssetUrl } from "../lib/supabase";
import { useToast } from "../lib/toast";
import { pubState, PUB_STATE_META, fmtDateTime, fmtDateLong, type PubState } from "../lib/news";

interface Row {
  id: string; slug: string; title: string; excerpt: string | null;
  category: string; cover_path: string | null; published_at: string | null; featured: boolean;
}

type Filter = "all" | PubState;

// Editorial ordering when "Tutti": what needs the editor's attention first.
// Scheduled (about to go live) → Drafts (unfinished) → Published (archive).
const STATE_RANK: Record<PubState, number> = { scheduled: 0, draft: 1, published: 2 };

const FILTERS: { key: Filter; label: string }[] = [
  { key: "all",       label: "Tutti" },
  { key: "draft",     label: "Bozze" },
  { key: "scheduled", label: "Programmati" },
  { key: "published", label: "Pubblicati" },
];

export default function NewsList() {
  const toast = useToast();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");

  async function load() {
    const { data, error } = await sb.from("news").select("*").order("published_at", { ascending: false, nullsFirst: false });
    if (error) setError(error.message); else setRows((data ?? []) as Row[]);
  }
  useEffect(() => { load(); }, []);

  async function remove(id: string, title: string) {
    if (!confirm(`Eliminare l'articolo "${title}"?`)) return;
    const { error } = await sb.from("news").delete().eq("id", id);
    if (error) toast.error(error.message); else load();
  }

  // One consistent "now" per loaded list so every row is judged against the
  // same instant (no row-by-row clock drift while the table renders).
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
      if (a.state === "scheduled") // soonest to go live first
        return new Date(a.published_at!).getTime() - new Date(b.published_at!).getTime();
      if (a.state === "published") // most recently published first
        return new Date(b.published_at!).getTime() - new Date(a.published_at!).getTime();
      return 0; // drafts: keep DB order (stable sort)
    });
  }, [decorated, filter]);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Blog</h1>
          <p className="sub">Articoli del blog: bozze, programmati e pubblicati.</p>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <Link to="/pages/news"><button className="ghost">Testi della pagina Blog</button></Link>
          <Link to="/news/new"><button className="primary">+ Nuovo articolo</button></Link>
        </div>
      </div>

      {error && <div className="notice notice--err">{error}</div>}

      <div style={{ display: "flex", gap: 8, marginBottom: 16, flexWrap: "wrap" }}>
        {FILTERS.map(f => (
          <button
            key={f.key}
            type="button"
            className={filter === f.key ? "primary" : "ghost"}
            onClick={() => setFilter(f.key)}
            aria-pressed={filter === f.key}
          >
            {f.label} <span style={{ opacity: 0.7 }}>({counts[f.key]})</span>
          </button>
        ))}
      </div>

      <div className="card" style={{ padding: 0 }}>
        <table className="table">
          <thead>
            <tr><th></th><th>Titolo</th><th>Categoria</th><th>Stato</th><th>Quando</th><th></th></tr>
          </thead>
          <tbody>
            {rows === null && <tr><td colSpan={6} style={{ textAlign: "center", padding: 32 }} className="muted">Caricamento…</td></tr>}
            {rows !== null && visible.length === 0 && (
              <tr><td colSpan={6} style={{ textAlign: "center", padding: 32 }} className="muted">
                {filter === "all" ? "Nessun articolo." : "Nessun articolo in questo stato."}
              </td></tr>
            )}
            {visible.map(r => {
              const url = publicAssetUrl("media", r.cover_path);
              const meta = PUB_STATE_META[r.state];
              return (
                <tr key={r.id}>
                  <td style={{ width: 60 }}>
                    {url ? <img src={url} alt="" style={{ width: 50, height: 50, borderRadius: 6, objectFit: "cover" }} />
                         : <div style={{ width: 50, height: 50, background: "var(--surface)", borderRadius: 6 }} />}
                  </td>
                  <td>
                    <b>{r.title}</b>
                    {r.featured && <span className="badge badge--green" style={{ marginLeft: 8 }}>FEATURED</span>}
                    <div className="muted" style={{ fontSize: 12 }}>/{r.slug}</div>
                  </td>
                  <td>{r.category}</td>
                  <td><span className={`badge ${meta.badgeClass}`}>{meta.label}</span></td>
                  <td>
                    {r.state === "draft"     && <span className="muted">—</span>}
                    {r.state === "scheduled" && <span>Online il <b>{fmtDateTime(r.published_at)}</b></span>}
                    {r.state === "published" && <span className="muted">Pubblicato il {fmtDateLong(r.published_at)}</span>}
                  </td>
                  <td className="actions">
                    <Link to={`/news/${r.id}`}>Modifica</Link>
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
