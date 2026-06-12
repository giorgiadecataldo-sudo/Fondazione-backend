import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { sb } from "../lib/supabase";
import { pubState, fmtDateTime } from "../lib/news";
import { notifyPublish } from "../lib/createEntity";
import RichTextEditor from "../components/RichTextEditor";

interface PosState {
  slug: string; title: string; description: string;
  location: string; contract_type: string; apply_by: string;
  featured: boolean; published_at: string | null; sort_order: number;
}
const empty: PosState = {
  slug: "", title: "", description: "", location: "", contract_type: "",
  apply_by: "", featured: false, published_at: null, sort_order: 0,
};
const CONTRACTS = ["Full-time", "Part-time", "Stage", "Stagionale", "A chiamata", "Apprendistato"];

// "Bozza" / "Pubblica ora" / "Programma per…" — mappa a un solo published_at (resolvePublishedAt).
type PubMode = "draft" | "now" | "schedule";
const MODE_LABELS: Record<PubMode, string> = {
  draft: "Bozza", now: "Pubblica ora", schedule: "Programma per…",
};

// datetime-local vuole wall-clock LOCALE; costruito dai componenti locali (no UTC slice).
function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  const p = (x: number) => String(x).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

// slug stabile da titolo: minuscolo, senza accenti, separatori → "-".
function slugify(s: string): string {
  return s.toLowerCase().trim()
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);
}

export default function PositionForm() {
  const { id } = useParams();
  const isNew = !id;
  const nav = useNavigate();

  const [p, setP] = useState<PosState>(empty);
  const [mode, setMode] = useState<PubMode>("draft");
  const [schedAt, setSchedAt] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [loading, setLoading] = useState(!isNew);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isNew) return;
    let alive = true;
    sb.from("job_positions").select("*").eq("id", id!).single().then(({ data, error }) => {
      if (!alive) return;
      if (error) { setError(error.message); setLoading(false); return; }
      setP({
        slug: data.slug, title: data.title, description: data.description ?? "",
        location: data.location ?? "", contract_type: data.contract_type ?? "",
        apply_by: data.apply_by ?? "", featured: data.featured,
        published_at: data.published_at, sort_order: data.sort_order ?? 0,
      });
      const st = pubState(data.published_at);
      setMode(st === "draft" ? "draft" : st === "scheduled" ? "schedule" : "now");
      setSchedAt(st === "scheduled" ? toLocalInput(data.published_at) : "");
      setSlugTouched(true);
      setLoading(false);
    });
    return () => { alive = false; };
  }, [id, isNew]);

  function resolvePublishedAt(): { value: string | null } | { err: string } {
    if (mode === "draft") return { value: null };
    if (mode === "now")   return { value: new Date().toISOString() };
    if (!schedAt) return { err: "Scegli data e ora di pubblicazione programmata." };
    const dt = new Date(schedAt);
    if (isNaN(dt.getTime())) return { err: "Data programmata non valida." };
    if (dt.getTime() <= Date.now())
      return { err: "La data programmata deve essere nel futuro. Per pubblicare subito scegli «Pubblica ora»." };
    return { value: dt.toISOString() };
  }

  async function persist(publishedAt: string | null) {
    setSaving(true); setError(null);
    if (!p.title.trim()) { setSaving(false); setError("Inserisci un titolo."); return; }
    const slug = (slugTouched && p.slug ? slugify(p.slug) : slugify(p.title)) || slugify(p.title);
    if (!slug) { setSaving(false); setError("Titolo non valido per generare lo slug."); return; }
    const payload = {
      slug, title: p.title.trim(), description: p.description || null,
      location: p.location || null, contract_type: p.contract_type || null,
      apply_by: p.apply_by || null, featured: p.featured,
      published_at: publishedAt, sort_order: p.sort_order || 0,
    };
    const { error } = isNew
      ? await sb.from("job_positions").insert(payload)
      : await sb.from("job_positions").update(payload).eq("id", id!);
    setSaving(false);
    if (error) setError(error.message);
    else { notifyPublish(); nav("/positions"); }   // auto-rebuild: la posizione va online da sola
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const r = resolvePublishedAt();
    if ("err" in r) { setError(r.err); return; }
    await persist(r.value);
  }
  async function quickPublishNow() { setMode("now"); await persist(new Date().toISOString()); }

  if (loading) return <div className="muted">Caricamento…</div>;

  const persistedState = isNew ? "draft" : pubState(p.published_at);
  let confirmMsg = "";
  if (mode === "draft") confirmMsg = "Resterà come bozza — non sarà visibile sul sito.";
  else if (mode === "now") confirmMsg = "Sarà pubblicata e online immediatamente.";
  else if (schedAt) {
    const dt = new Date(schedAt);
    confirmMsg = !isNaN(dt.getTime()) && dt.getTime() > Date.now()
      ? `Sarà online automaticamente il ${fmtDateTime(dt.toISOString())}.`
      : "La data deve essere nel futuro.";
  } else confirmMsg = "Scegli quando pubblicarla.";

  return (
    <>
      <div className="page-head">
        <div>
          <Link to="/positions" className="muted" style={{ fontSize: 13 }}>← Lavora con noi</Link>
          <h1 style={{ marginTop: 4 }}>{isNew ? "Nuova posizione" : p.title}</h1>
        </div>
      </div>

      {error && <div className="notice notice--err">{error}</div>}

      <form onSubmit={submit}>
        <div className="card">
          <div className="form-grid">
            <div className="full">
              <label>Titolo</label>
              <input type="text" required value={p.title} onChange={e => setP({ ...p, title: e.target.value })} placeholder="Es. Addetto/a alle pulizie civili" />
            </div>
            <div>
              <label>Slug</label>
              <input type="text" value={p.slug} onChange={e => { setSlugTouched(true); setP({ ...p, slug: e.target.value }); }} placeholder="autogenerato dal titolo" />
            </div>
            <div>
              <label>Sede</label>
              <input type="text" value={p.location} onChange={e => setP({ ...p, location: e.target.value })} placeholder="Es. Conegliano (TV)" />
            </div>
            <div>
              <label>Tipo contratto</label>
              <select value={p.contract_type} onChange={e => setP({ ...p, contract_type: e.target.value })}>
                <option value="">— non specificato —</option>
                {CONTRACTS.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label>Scadenza candidatura (opzionale)</label>
              <input type="date" value={p.apply_by} onChange={e => setP({ ...p, apply_by: e.target.value })} />
            </div>
            <div className="full">
              <label>Descrizione</label>
              <RichTextEditor value={p.description} onChange={html => setP({ ...p, description: html })} />
            </div>
          </div>
        </div>

        <div className="card">
          <h3 style={{ margin: "0 0 16px" }}>Pubblicazione</h3>

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
            {(Object.keys(MODE_LABELS) as PubMode[]).map(m => (
              <button key={m} type="button" className={mode === m ? "primary" : "ghost"} aria-pressed={mode === m} onClick={() => setMode(m)}>
                {MODE_LABELS[m]}
              </button>
            ))}
          </div>

          {mode === "schedule" && (
            <div style={{ marginBottom: 12 }}>
              <label>Data e ora di pubblicazione</label>
              <input type="datetime-local" value={schedAt} onChange={e => setSchedAt(e.target.value)} />
            </div>
          )}

          <div className="muted" style={{ fontSize: 13, marginBottom: 16 }}>{confirmMsg}</div>

          {!isNew && persistedState !== "published" && (
            <button type="button" className="ghost" onClick={quickPublishNow} disabled={saving} style={{ marginBottom: 16 }}>
              ⚡ Pubblica ora
            </button>
          )}

          <label style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 0, textTransform: "none", letterSpacing: 0, color: "var(--ink)", fontSize: 14, fontWeight: 400 }}>
            <input type="checkbox" checked={p.featured} onChange={e => setP({ ...p, featured: e.target.checked })} style={{ width: "auto" }} />
            In evidenza (mostrata per prima)
          </label>
        </div>

        <div className="form-actions">
          <Link to="/positions"><button type="button" className="ghost">Annulla</button></Link>
          <button type="submit" className="primary" disabled={saving}>{saving ? "Salvataggio…" : (isNew ? "Crea posizione" : "Salva modifiche")}</button>
        </div>
      </form>
    </>
  );
}
