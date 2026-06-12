import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useLocale } from "../lib/locale";
import EntityTranslationPanel, { type TransContextItem } from "../components/EntityTranslationPanel";
import { NEWS_TRANSLATABLE, NEWS_LOCALIZABLE_IMAGES, bindFields, bindImageFields } from "../lib/translatableFields";
import { sb, publicAssetUrl } from "../lib/supabase";
import { pubState, fmtDateTime } from "../lib/news";
import { notifyPublish } from "../lib/createEntity";
import ImagePicker from "../components/ImagePicker";
import RichTextEditor from "../components/RichTextEditor";
import { useSiteUrl, ViewOnSite } from "../lib/siteUrl";

interface NewsState {
  slug: string; title: string; excerpt: string; body: string;
  category: string; cover_path: string | null; cover_alt: string | null;
  published_at: string | null; featured: boolean;
  meta_title: string | null; meta_description: string | null; og_image: string | null;
}
const empty: NewsState = {
  slug: "", title: "", excerpt: "", body: "", category: "Azienda",
  cover_path: null, cover_alt: null, published_at: null, featured: false,
  meta_title: null, meta_description: null, og_image: null,
};
const CATEGORIES = ["Eventi", "Azienda", "Catalogo"];

// "Bozza" / "Pubblica ora" / "Programma per…" — the editor-facing intent.
// It maps to a single `published_at` value at submit time (see resolvePublishedAt).
type PubMode = "draft" | "now" | "schedule";
const MODE_LABELS: Record<PubMode, string> = {
  draft: "Bozza", now: "Pubblica ora", schedule: "Programma per…",
};

// `datetime-local` wants LOCAL wall-clock "YYYY-MM-DDTHH:MM". Slicing an
// .toISOString() (UTC) would shift the displayed time by the tz offset — that
// was a latent bug in the old single-field UI. Build it from local components.
function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  const p = (x: number) => String(x).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

// URL slug from a title: strip accents, lowercase, non-alphanumerics → "-".
// The article page is served at /news/<slug>/ (build.py), so the slug IS the
// public URL. We auto-fill it from the title ONLY for new articles and only
// until the editor types one by hand — changing the slug of a published
// article would change its URL and break inbound links / SEO.
function slugify(s: string): string {
  return (s || "").normalize("NFKD").replace(/\p{Diacritic}/gu, "")
    .toLowerCase().trim()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

export default function NewsForm() {
  const { id } = useParams();
  const isNew = !id;
  const { isDefault, current, defaultCode } = useLocale();
  const nav = useNavigate();

  const [n, setN] = useState<NewsState>(empty);
  // Tracks whether the editor typed a slug by hand; once true, auto-slug from
  // the title stops (and it never runs for existing articles — isNew guard).
  const [slugTouched, setSlugTouched] = useState(false);
  const [mode, setMode] = useState<PubMode>("draft");
  const [schedAt, setSchedAt] = useState("");           // datetime-local value
  const [loading, setLoading] = useState(!isNew);
  const [saving, setSaving]   = useState(false);
  const [error, setError]     = useState<string | null>(null);
  const siteUrl = useSiteUrl();

  useEffect(() => {
    if (isNew) return;
    let alive = true;  // ignora l'esito se l'id cambia mentre il fetch è in volo
    sb.from("news").select("*").eq("id", id!).single().then(({ data, error }) => {
      if (!alive) return;
      if (error) { setError(error.message); setLoading(false); return; }
      setN({
        slug: data.slug, title: data.title, excerpt: data.excerpt ?? "",
        body: data.body ?? "", category: data.category,
        cover_path: data.cover_path, cover_alt: data.cover_alt,
        published_at: data.published_at, featured: data.featured,
        meta_title: data.meta_title, meta_description: data.meta_description, og_image: data.og_image,
      });
      // Derive the control from the SAME predicate the public site uses.
      const st = pubState(data.published_at);
      setMode(st === "draft" ? "draft" : st === "scheduled" ? "schedule" : "now");
      setSchedAt(st === "scheduled" ? toLocalInput(data.published_at) : "");
      setLoading(false);
    });
    return () => { alive = false; };
  }, [id, isNew]);

  // The whole point of the 3-state model: ONE published_at, derived from intent.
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
    const payload = {
      slug: n.slug || undefined,
      title: n.title, excerpt: n.excerpt || null, body: n.body || null,
      category: n.category, cover_path: n.cover_path, cover_alt: n.cover_alt,
      published_at: publishedAt, featured: n.featured,
      meta_title: n.meta_title || null,
      meta_description: n.meta_description || null,
      og_image: n.og_image || null,
    };
    const { error } = isNew
      ? await sb.from("news").insert(payload)
      : await sb.from("news").update(payload).eq("id", id!);
    setSaving(false);
    if (error) setError(error.message);
    else { notifyPublish(); nav("/news"); }   // auto-rebuild: l'articolo va online da solo
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const r = resolvePublishedAt();
    if ("err" in r) { setError(r.err); return; }
    await persist(r.value);
  }

  // One-click "publish this draft/scheduled article right now" from edit view.
  async function quickPublishNow() {
    setMode("now");
    await persist(new Date().toISOString());
  }

  if (loading) return <div className="muted">Caricamento…</div>;

  // i18n: translation mode. Translate title/excerpt/body (single source =
  // NEWS_TRANSLATABLE registry); cover/category/slug/publish state are
  // language-agnostic and shown as read-only CONTEXT so the screen mirrors the
  // original. The body is HTML (WYSIWYG output) — translated as HTML here.
  if (!isDefault) {
    const stLabel = { draft: "Bozza", scheduled: "Programmato", published: "Pubblicato" }[pubState(n.published_at)];
    const ctx: TransContextItem[] = [
      ...(n.cover_path ? [{ label: "Cover", value: <img src={publicAssetUrl("media", n.cover_path) ?? ""} alt="" style={{ height: 64, borderRadius: 6, objectFit: "cover" as const }} /> }] : []),
      { label: "Categoria", value: n.category },
      { label: "Stato", value: stLabel },
      { label: "Slug", value: <code style={{ fontSize: 12 }}>{n.slug}</code> },
    ];
    return (
      <>
        <div className="page-head">
          <div>
            <Link to="/news" className="muted" style={{ fontSize: 13 }}>← Blog</Link>
            <h1 style={{ marginTop: 4 }}>🈯 {n.title || "Articolo"} — {current.toUpperCase()}</h1>
          </div>
        </div>
        {isNew
          ? <div className="card"><p className="muted" style={{ margin: 0 }}>Crea e salva prima l'articolo in lingua originale, poi potrai tradurlo.</p></div>
          : <EntityTranslationPanel entity="news" entityId={id!} context={ctx} fields={bindFields(NEWS_TRANSLATABLE, n)} imageFields={bindImageFields(NEWS_LOCALIZABLE_IMAGES, n)} />}
      </>
    );
  }

  const persistedState = isNew ? "draft" : pubState(n.published_at);

  // Live human-readable confirmation of what "Salva" will do.
  let confirmMsg = "";
  if (mode === "draft") confirmMsg = "Resterà come bozza — non sarà visibile sul sito.";
  else if (mode === "now") confirmMsg = "Sarà pubblicato e online immediatamente.";
  else if (schedAt) {
    const dt = new Date(schedAt);
    confirmMsg = !isNaN(dt.getTime()) && dt.getTime() > Date.now()
      ? `Sarà online automaticamente il ${fmtDateTime(dt.toISOString())}.`
      : "La data deve essere nel futuro.";
  } else confirmMsg = "Scegli quando pubblicarlo.";

  return (
    <>
      <div className="page-head">
        <div>
          <Link to="/news" className="muted" style={{ fontSize: 13 }}>← Blog</Link>
          <h1 style={{ marginTop: 4 }}>{isNew ? "Nuovo articolo" : n.title}</h1>
        </div>
        {/* Pagina pubblica /news/<slug>/ — solo se l'articolo è effettivamente
            pubblicato (la pagina statica esiste solo dopo pubblicazione+build). */}
        {!isNew && n.slug && pubState(n.published_at) === "published" &&
          <ViewOnSite base={siteUrl} locale={current} defaultCode={defaultCode} path={`/news/${encodeURIComponent(n.slug)}/`} />}
      </div>

      {error && <div className="notice notice--err">{error}</div>}

      <form onSubmit={submit}>
        <div className="card">
          <div className="form-grid">
            <div className="full">
              <label>Titolo</label>
              <input type="text" required value={n.title} onChange={e => {
                const title = e.target.value;
                // New article + slug not hand-edited → keep the URL slug in
                // sync with the title. Never touches an existing article's slug.
                setN(prev => ({ ...prev, title, ...(isNew && !slugTouched ? { slug: slugify(title) } : {}) }));
              }} />
            </div>
            <div>
              <label>Slug</label>
              <input type="text" value={n.slug}
                onChange={e => { setSlugTouched(true); setN({ ...n, slug: e.target.value }); }}
                placeholder="autogenerato dal titolo" />
            </div>
            <div>
              <label>Categoria</label>
              <select value={n.category} onChange={e => setN({ ...n, category: e.target.value })}>
                {(CATEGORIES.includes(n.category) ? CATEGORIES : [n.category, ...CATEGORIES]).map(c => (
                  <option key={c} value={c}>{CATEGORIES.includes(c) ? c : `${c} (obsoleta)`}</option>
                ))}
              </select>
            </div>
            <div className="full">
              <label>Excerpt (riepilogo card)</label>
              <textarea rows={2} value={n.excerpt} onChange={e => setN({ ...n, excerpt: e.target.value })} />
            </div>
            <div className="full">
              <label>Corpo dell'articolo</label>
              <RichTextEditor value={n.body} onChange={html => setN({ ...n, body: html })} />
              <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>Usa i pulsanti per titoli (H2/H3/H4), grassetto, elenchi, link e immagini dalla Libreria Media.</div>
            </div>
          </div>
        </div>

        <div className="card">
          <h3 style={{ margin: "0 0 16px" }}>Cover</h3>
          <ImagePicker value={n.cover_path} onChange={v => setN({ ...n, cover_path: v })} defaultTag="news" altPlaceholder="Cover articolo" />
          <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>Carica una nuova immagine o scegline una già presente nella Libreria Media.</div>
          <div style={{ marginTop: 12 }}>
            <label>Alt text (accessibilità)</label>
            <input type="text" value={n.cover_alt ?? ""} onChange={e => setN({ ...n, cover_alt: e.target.value || null })} />
          </div>
        </div>

        <div className="card">
          <h3 style={{ margin: "0 0 16px" }}>SEO (opzionale — di default si usano titolo/excerpt)</h3>
          <div className="form-grid">
            <div className="full">
              <label>Meta title (override)</label>
              <input type="text" value={n.meta_title ?? ""} onChange={e => setN({ ...n, meta_title: e.target.value || null })} placeholder={n.title || "Lascia vuoto per usare il titolo dell'articolo"} />
            </div>
            <div className="full">
              <label>Meta description (override)</label>
              <textarea rows={2} value={n.meta_description ?? ""} onChange={e => setN({ ...n, meta_description: e.target.value || null })} placeholder={n.excerpt || "Lascia vuoto per usare l'excerpt"} />
            </div>
            <div className="full">
              <label>Foto Open Graph (override)</label>
              <ImagePicker value={n.og_image} onChange={v => setN({ ...n, og_image: v })} defaultTag="news" altPlaceholder="OG image" />
              <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>Lascia vuoto per usare la cover dell'articolo.</div>
            </div>
          </div>
        </div>

        <div className="card">
          <h3 style={{ margin: "0 0 16px" }}>Pubblicazione</h3>

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
            {(Object.keys(MODE_LABELS) as PubMode[]).map(m => (
              <button
                key={m}
                type="button"
                className={mode === m ? "primary" : "ghost"}
                aria-pressed={mode === m}
                onClick={() => setMode(m)}
              >
                {MODE_LABELS[m]}
              </button>
            ))}
          </div>

          {mode === "schedule" && (
            <div style={{ marginBottom: 12 }}>
              <label>Data e ora di pubblicazione</label>
              <input
                type="datetime-local"
                value={schedAt}
                onChange={e => setSchedAt(e.target.value)}
              />
            </div>
          )}

          <div className="muted" style={{ fontSize: 13, marginBottom: 16 }}>{confirmMsg}</div>

          {!isNew && persistedState !== "published" && (
            <button type="button" className="ghost" onClick={quickPublishNow} disabled={saving} style={{ marginBottom: 16 }}>
              ⚡ Pubblica ora
            </button>
          )}

          <label style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 0, textTransform: "none", letterSpacing: 0, color: "var(--ink)", fontSize: 14, fontWeight: 400 }}>
            <input type="checkbox" checked={n.featured} onChange={e => setN({ ...n, featured: e.target.checked })} style={{ width: "auto" }} />
            In evidenza (homepage)
          </label>
        </div>

        <div className="form-actions">
          <Link to="/news"><button type="button" className="ghost">Annulla</button></Link>
          <button type="submit" className="primary" disabled={saving}>{saving ? "Salvataggio…" : (isNew ? "Crea articolo" : "Salva modifiche")}</button>
        </div>
      </form>
    </>
  );
}
