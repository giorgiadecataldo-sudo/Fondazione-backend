import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { sb } from "../lib/supabase";
import { notifyPublish } from "../lib/createEntity";
import { useLocale } from "../lib/locale";
import EntityTranslationPanel, { type TransContextItem } from "../components/EntityTranslationPanel";
import { POLICY_TRANSLATABLE, bindFields } from "../lib/translatableFields";
import { useSiteUrl, ViewOnSite } from "../lib/siteUrl";

interface PolicyState {
  slug: string;
  title: string;
  body: string;
  version: number;
  effective_at: string | null;
  meta: Record<string, any>;
}

const TEMPLATE_LABEL: Record<string, string> = {
  privacy: "Informativa sulla Privacy",
  cookie:  "Cookie Policy",
  terms:   "Note legali",
};

// Slug policy → segmento URL pubblico (build.py _POLICY_PAGES): attenzione,
// `terms` è servita su /note-legali/, NON /terms/.
const POLICY_SEGMENT: Record<string, string> = {
  privacy: "privacy",
  cookie:  "cookie",
  terms:   "note-legali",
};

export default function PolicyEditor() {
  const { slug } = useParams();
  const { isDefault, current, defaultCode } = useLocale();
  const [p, setP] = useState<PolicyState | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [error, setError] = useState<string | null>(null);
  const siteUrl = useSiteUrl();

  useEffect(() => {
    if (!slug) return;
    sb.from("policies").select("*").eq("slug", slug).maybeSingle().then(({ data, error }) => {
      if (error) setError(error.message);
      else if (data) setP(data as PolicyState);
      else setP({ slug: slug!, title: TEMPLATE_LABEL[slug!] || slug!, body: "", version: 1, effective_at: null, meta: {} });
    });
  }, [slug]);

  async function save(bumpVersion = false) {
    if (!p) return;
    setSaving(true); setError(null);
    const payload: any = {
      title: p.title, body: p.body, effective_at: p.effective_at, meta: p.meta,
    };
    if (bumpVersion) payload.version = (p.version || 1) + 1;
    const { error } = await sb.from("policies").update(payload).eq("slug", p.slug);
    setSaving(false);
    if (error) { setError(error.message); return; }
    setSavedAt(new Date());
    notifyPublish();   // auto-rebuild: pagine policy statiche
    if (bumpVersion) setP({ ...p, version: payload.version });
  }

  if (!p && !error) return <div className="muted">Caricamento…</div>;
  if (error) return <div className="notice notice--err">{error}</div>;
  if (!p) return null;

  // i18n: translation mode. Translate title + body (Markdown). Version/effective
  // date/legal meta are language-agnostic (edited on the original). NOTE: a
  // translated legal text is NOT automatically valid — it must be reviewed by
  // whoever drafted it (web-policy-expert), not only machine-translated.
  if (!isDefault) {
    const ctx: TransContextItem[] = [
      { label: "Versione", value: `v${p.version}` },
      ...(p.effective_at ? [{ label: "Aggiornata il", value: p.effective_at }] : []),
    ];
    return (
      <>
        <div className="page-head">
          <div>
            <Link to="/policies" className="muted" style={{ fontSize: 13 }}>← Tutte le policy</Link>
            <h1 style={{ marginTop: 4 }}>🈯 {TEMPLATE_LABEL[p.slug] || p.slug} — {current.toUpperCase()}</h1>
          </div>
        </div>
        <EntityTranslationPanel entity="policies" entityId={p.slug} context={ctx} note="⚠️ Una policy tradotta va revisionata da chi l'ha redatta prima di considerarla valida." fields={bindFields(POLICY_TRANSLATABLE, p)} />
      </>
    );
  }

  const charCount = (p.body || "").length;
  const wordCount = (p.body || "").trim().split(/\s+/).filter(Boolean).length;

  return (
    <>
      <div className="page-head">
        <div>
          <Link to="/policies" className="muted" style={{ fontSize: 13 }}>← Tutte le policy</Link>
          <h1 style={{ marginTop: 4 }}>{TEMPLATE_LABEL[p.slug] || p.slug}</h1>
          <p className="sub">v{p.version} · {charCount} char / {wordCount} parole</p>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <ViewOnSite base={siteUrl} locale={current} defaultCode={defaultCode} path={POLICY_SEGMENT[p.slug] ? `/${POLICY_SEGMENT[p.slug]}/` : null} />
          {savedAt && <span className="muted" style={{ fontSize: 12 }}>Salvato {savedAt.toLocaleTimeString("it-IT")}</span>}
          <button className="primary" onClick={() => save(false)} disabled={saving}>{saving ? "Salvataggio…" : "Salva"}</button>
        </div>
      </div>

      <div className="card">
        <div className="form-grid">
          <div className="full">
            <label>Titolo</label>
            <input type="text" value={p.title} onChange={e => setP({ ...p, title: e.target.value })} />
          </div>
          <div>
            <label>Data ultimo aggiornamento (mostrata in cima alla pagina)</label>
            <input type="date" value={p.effective_at || ""} onChange={e => setP({ ...p, effective_at: e.target.value || null })} />
          </div>
          <div>
            <label>Versione (per il consenso cookie versionato)</label>
            <div className="row">
              <input type="number" value={p.version} disabled style={{ width: 80 }} />
              <button type="button" className="ghost" onClick={() => save(true)} disabled={saving}>Bump v{p.version + 1}</button>
            </div>
            <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
              Bumppa solo per <b>modifiche sostanziali</b> (nuovo tracker, nuovo titolare, nuove categorie). Refusi non richiedono bump.
            </div>
          </div>
        </div>
      </div>

      <div className="card">
        <h3 style={{ margin: "0 0 8px" }}>Corpo (Markdown)</h3>
        <p className="muted" style={{ fontSize: 13, margin: "0 0 12px" }}>
          Sintassi supportata: <code># titolo</code>, <code>## sezione</code>, <code>**grassetto**</code>, <code>*corsivo*</code>, <code>[link](url)</code>, liste <code>- item</code>, blockquote <code>&gt; testo</code>, divider <code>---</code>.
        </p>
        <textarea rows={32} value={p.body} onChange={e => setP({ ...p, body: e.target.value })}
          style={{ fontFamily: "ui-monospace, SF Mono, Menlo, monospace", fontSize: 13, lineHeight: 1.55 }}
          placeholder="# Informativa sulla Privacy\n\nLa presente informativa descrive…\n\n## 1. Titolare del trattamento\n…" />
      </div>

      <div className="card">
        <h3 style={{ margin: "0 0 8px" }}>Metadati legali (jsonb editabile)</h3>
        <p className="muted" style={{ fontSize: 13, margin: "0 0 12px" }}>
          Campi strutturati che `web-policy-expert` o il consulente legale possono usare per consistenza tra policy
          (titolare, P.IVA, sede legale, DPO, mailbox privacy…).
        </p>
        <textarea rows={8} value={JSON.stringify(p.meta, null, 2)}
          onChange={e => { try { setP({ ...p, meta: JSON.parse(e.target.value) }); setError(null); } catch { setError("JSON non valido"); } }}
          style={{ fontFamily: "ui-monospace, SF Mono, Menlo, monospace", fontSize: 12 }} />
      </div>

      <div className="form-actions">
        <button className="primary" onClick={() => save(false)} disabled={saving}>{saving ? "Salvataggio…" : "Salva modifiche"}</button>
      </div>
    </>
  );
}
