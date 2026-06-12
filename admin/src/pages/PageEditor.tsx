import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { sb } from "../lib/supabase";
import { useLocale, sourceHash } from "../lib/locale";
import { getSchema } from "./pageSchemas";
import { sectionHeadingLabel } from "../lib/sectionLabel";
import { CUSTOM_PAGE_SCHEMA } from "./customPageSchema";
import { SERVICE_2A_SCHEMA } from "./menuPageSchemas";
import ImagePicker from "../components/ImagePicker";
import LocationsSectionHint from "../components/LocationsSectionHint";
import { FieldRenderer, normalizeHrefsDeep, isHrefKey, type Body } from "../components/FieldRenderer";
import { ensureItemIds } from "../lib/ids";
import { notifyPublish } from "../lib/createEntity";
import { useSiteUrl, ViewOnSite } from "../lib/siteUrl";
import { useUnsavedGuard } from "../hooks/useUnsavedGuard";

interface SeoState {
  meta_title: string;
  meta_description: string;
  og_image: string | null;
  robots: string;
  canonical_path: string;
}

const EMPTY_SEO: SeoState = { meta_title: "", meta_description: "", og_image: null, robots: "index,follow", canonical_path: "" };

// In translation mode a list sub-field is stored under the flat key
// `<listkey>.<_id>.<subkey>`. The IT source for source_hash isn't `source[k]`
// (that's the array) — resolve the item by _id and read its sub-field.
function sourceForKey(source: Body, k: string): any {
  if (k in source) return source[k];
  const m = /^(.+?)\.([^.]+)\.(.+)$/.exec(k);
  if (m) {
    const arr = source[m[1]];
    if (Array.isArray(arr)) {
      const item = arr.find((it: any) => it && it._id === m[2]);
      if (item) return item[m[3]];
    }
  }
  return undefined;
}

// Pages whose markup ends with a contact form, mapped to the form "slot" the
// site binds (build.py contact_form(d, "<slot>")). The form CONTENT (fields,
// recipients, auto-reply) is NOT edited here — it lives in Moduli (/forms),
// where a form is assigned to one or more slots via its "placements". This map
// only powers the read-only "Modulo collegato" hint below.
const PAGE_FORM_SLOT: Record<string, string> = {
  "contatti": "contatti",
  "servizi": "servizi",
  "servizi/assistenza": "assistenza",
  "servizi/finanziamenti": "finanziamenti",
  "agricoltura-di-precisione": "agricoltura-di-precisione",
  "ricambi": "ricambi",
  "ricambi/agri-ravagnolo": "ricambi-agri-ravagnolo",
};

export default function PageEditor() {
  // Splat param ("*"), non ":slug": gli slug pagina possono contenere "/"
  // (servizi/assistenza, ricambi/agri-ravagnolo). Vedi route in App.tsx.
  const slug = useParams()["*"] || "";
  // A "fixed" page is one defined in PAGE_SCHEMAS (the bundle-contract-gated set
  // with build.py data-page-content markup). Admin-created pages (template
  // 'custom' / 'service_2a') have NO PAGE_SCHEMAS entry — they fall back to
  // CUSTOM_PAGE_SCHEMA / SERVICE_2A_SCHEMA based on the loaded row's template.
  const fixed = useMemo(() => slug ? getSchema(slug) : null, [slug]);
  const [template, setTemplate] = useState<string | null>(null);
  const schema = useMemo(
    () => fixed
      ?? (template === "custom" ? CUSTOM_PAGE_SCHEMA
        : template === "service_2a" ? SERVICE_2A_SCHEMA
        : null),
    [fixed, template]);
  const isFreeForm = !fixed && (template === "custom" || template === "service_2a");
  // i18n: when a non-default language is selected the editor is in TRANSLATION
  // MODE — `body` holds the translations (content_translations), `source` holds
  // the read-only IT original shown next to each field. On the default locale,
  // `source` is unused and `body` is the canonical body_json (as before).
  const { current, defaultCode, isDefault } = useLocale();
  const [body, setBody]     = useState<Body>({});
  const [orig, setOrig]     = useState<Body>({});  // snapshot for the anti-clobber diff
  const [origMeta, setOrigMeta] = useState<string>("");  // snapshot of status+seo for the dirty-check
  const [source, setSource] = useState<Body>({});  // IT original (translation-mode reference)
  const [loadedTitle, setLoadedTitle] = useState<string>("");
  const [seo, setSeo]       = useState<SeoState>(EMPTY_SEO);
  const [status, setStatus] = useState<string>("published");
  const [inMenu, setInMenu] = useState<boolean | null>(null);
  const [pageId, setPageId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving]   = useState(false);
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [error, setError]     = useState<string | null>(null);
  const [tab, setTab]         = useState<"content" | "seo">("content");
  const siteUrl = useSiteUrl();

  // Guardia modifiche-non-salvate: dirty se i contenuti (body vs orig) o i
  // metadati lingua-agnostici (status/seo vs snapshot) differiscono.
  const dirty = useMemo(() => {
    if (loading) return false;
    if (JSON.stringify(body) !== JSON.stringify(orig)) return true;
    if (isDefault && JSON.stringify({ status, seo }) !== origMeta) return true;
    return false;
  }, [loading, body, orig, isDefault, status, seo, origMeta]);
  useUnsavedGuard(dirty);

  useEffect(() => {
    if (!slug) return;
    // alive guard: se slug/locale cambiano mentre il fetch è in volo, l'esito
    // stantio non deve sovrascrivere lo stato del nuovo caricamento (race +
    // rischio di salvare uno snapshot `orig` della locale precedente).
    let alive = true;
    setLoading(true);
    sb.from("pages").select("*").eq("slug", slug).maybeSingle().then(async ({ data, error }) => {
      if (!alive) return;
      if (error) { setError(error.message); setLoading(false); return; }
      const bj: Body = (data && data.body_json) || {};
      const loadedStatus = (data && data.status) || "published";
      const loadedSeo: SeoState = data ? {
        meta_title: data.meta_title || "",
        meta_description: data.meta_description || "",
        og_image: data.og_image,
        robots: data.robots || "index,follow",
        canonical_path: data.canonical_path || "",
      } : EMPTY_SEO;
      if (data) {
        setPageId(data.id);
        setStatus(loadedStatus);
        setTemplate(data.template || "editorial");
        setLoadedTitle(data.title || "");
        setSeo(loadedSeo);
      } else {
        setPageId(null); setSeo(EMPTY_SEO); setStatus("published");
        setTemplate(null); setLoadedTitle("");
      }
      // Snapshot of the language-agnostic metadata (status + seo) for the
      // dirty-check: a no-op "Salva" must not PATCH the row nor trigger a rebuild.
      setOrigMeta(JSON.stringify({ status: loadedStatus, seo: loadedSeo }));
      setSource(bj);  // IT original (canonical) — the translation reference
      if (isDefault) {
        // Default locale: edit the canonical body_json as before.
        setBody(bj); setOrig(bj);
      } else {
        // Translation mode: load existing translations for this locale into a
        // flat {field: value} map. Missing fields → empty (fall back to IT).
        const { data: trows } = await sb.from("content_translations")
          .select("field,value")
          .eq("entity", "pages").eq("entity_id", slug).eq("locale", current);
        if (!alive) return;
        const tmap: Body = {};
        (trows || []).forEach((r: any) => { if (r.value != null) tmap[r.field] = r.value; });
        setBody(tmap); setOrig(tmap);
      }
      setLoading(false);
    });
    return () => { alive = false; };
  }, [slug, current, isDefault]);

  // Is this page linked from a menu voice? Pages and the menu are INDEPENDENT
  // here — creating/editing a page never touches the menu. Una voce può puntare
  // alla pagina in due modi: via `page_slug` (pagine editoriali) OPPURE via
  // `href` ROOT-relative pari al path della pagina (`/<slug>/`) — è il caso delle
  // pagine catalogo usato/nuovo, linkate con link_type 'url'/'category_*' e
  // catalog_condition, NON con page_slug. Controllare solo page_slug dava un
  // falso negativo ("non è in nessun menù") su tutte le pagine catalogo.
  useEffect(() => {
    if (!slug) return;
    setInMenu(null);
    const bare = slug.replace(/^\/+|\/+$/g, "");
    const hrefs = [`/${bare}/`, `/${bare}`];
    if (bare === "home" || bare === "") hrefs.push("/");
    const orFilter = [`page_slug.eq.${bare}`, ...hrefs.map(h => `href.eq.${h}`)].join(",");
    sb.from("nav_items").select("id").or(orFilter).limit(1)
      .then(({ data }) => setInMenu(!!(data && data.length)));
  }, [slug]);

  function setField(key: string, value: any) {
    setBody(prev => ({ ...prev, [key]: value }));
  }

  async function save() {
    if (!schema || !slug) return;
    setSaving(true); setError(null);

    // ---- Translation mode: write only changed translatable fields to
    // content_translations via the anti-clobber set_translation RPC. The IT
    // page row (status/seo/title/menu) is NOT touched here — those are
    // language-agnostic and edited on the original. source_hash records the IT
    // value at translation time (staleness detection). Cleared field → NULL
    // removes the row → the site falls back to the IT original.
    if (!isDefault) {
      try {
        const keys = new Set([...Object.keys(orig), ...Object.keys(body)]);
        for (const k of keys) {
          // Links are language-agnostic (the /used/ bug) — never translate href keys
          // (top-level `…_href` or list sub-field `<listkey>.<id>.<…_href>`).
          if (isHrefKey(k.split(".").pop() || k)) continue;
          const nv = body[k], ov = orig[k];
          if (JSON.stringify(nv) === JSON.stringify(ov)) continue;
          const cleared = nv === "" || nv == null;
          const { error } = await sb.rpc("set_translation", {
            p_entity: "pages", p_entity_id: slug, p_field: k, p_locale: current,
            p_value: cleared ? null : String(nv),
            p_source_hash: cleared ? null : sourceHash(sourceForKey(source, k)),
            p_status: "reviewed",
          });
          if (error) throw error;
        }
        setOrig({ ...body });
        setSavedAt(new Date());
        notifyPublish();   // auto-rebuild: la /en/ statica si rigenera con la traduzione
      } catch (e: any) {
        setError(e?.message || String(e));
      } finally {
        setSaving(false);
      }
      return;
    }

    const seoPayload = {
      meta_title:       seo.meta_title || null,
      meta_description: seo.meta_description || null,
      og_image:         seo.og_image || null,
      robots:           seo.robots || "index,follow",
      canonical_path:   seo.canonical_path || null,
    };
    // Fixed pages carry the schema label; admin-created pages derive their
    // title from the H1 (hero_title), like Service2AEditor — otherwise every
    // custom page would be titled "Pagina" in the list.
    const pageTitle = isFreeForm
      ? (body.hero_title || loadedTitle || slug)
      : schema.label;
    try {
      // Fold link fields (top-level …_href AND list sub-field href/cta_href) to
      // cutover-proof root-relative paths before persisting. Done on the whole
      // body (not just user-changed keys) so a pre-existing absolute same-origin
      // link self-heals on the next save. The diff below then naturally pushes
      // any key the normalization changed.
      const outBody: Body = normalizeHrefsDeep(body);
      // Backfill a stable `_id` on every list item so its translations
      // (content_translations key `<listkey>.<_id>.<subkey>`) follow the item
      // across reorder/insert. Idempotent: only legacy items without one change.
      for (const sec of schema.sections) for (const f of sec.fields) {
        if (f.kind === "list" && Array.isArray(outBody[f.key])) outBody[f.key] = ensureItemIds(outBody[f.key]);
      }
      // Dirty-check: status/seo/title-agnostici + body per-key. Un "Salva" senza
      // modifiche non deve PATCHare la riga né scatenare un rebuild server.
      const metaChanged = JSON.stringify({ status, seo }) !== origMeta || pageTitle !== loadedTitle;
      let bodyChanged = false;
      if (pageId) {
        // Columns carry no clobber risk → one update (solo se metadati cambiati).
        if (metaChanged) {
          const { error: ue } = await sb.from("pages")
            .update({ title: pageTitle, status, ...seoPayload })
            .eq("id", pageId);
          if (ue) throw ue;
        }
        // body_json: per-key via the anti-clobber RPC (0009). A raw PATCH of the
        // whole jsonb would destroy keys this editor never loaded (media-seed,
        // list/prose blocks, a newer schema's fields, a concurrent editor).
        // Push only changed keys; a cleared field → NULL removes the key.
        const keys = new Set([...Object.keys(orig), ...Object.keys(outBody)]);
        for (const k of keys) {
          const nv = outBody[k], ov = orig[k];
          if (JSON.stringify(nv) === JSON.stringify(ov)) continue;
          bodyChanged = true;
          const { error } = await sb.rpc("pages_set_body_key", {
            p_slug: slug, p_key: k,
            p_value: (nv === "" || nv == null) ? null : nv,
          });
          if (error) throw error;
        }
      } else {
        // New page row: no existing keys to clobber, insert the body wholesale.
        const { data, error: ie } = await sb.from("pages")
          .insert({ slug, title: pageTitle, body_json: outBody, status, ...seoPayload })
          .select("id").single();
        if (ie) throw ie;
        if (data) setPageId(data.id);
        bodyChanged = true;
      }
      setBody(outBody);            // reflect the cleaned links in the form
      setOrig({ ...outBody });
      setOrigMeta(JSON.stringify({ status, seo }));
      setSavedAt(new Date());
      // auto-rebuild solo se qualcosa è davvero cambiato (evita rebuild a vuoto)
      if (metaChanged || bodyChanged) notifyPublish();
    } catch (e: any) {
      setError(e?.message || String(e));
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <div className="muted">Caricamento…</div>;
  if (!schema) return <div className="notice notice--err">Schema pagina non trovato per slug: {slug}</div>;

  return (
    <>
      <div className="page-head">
        <div>
          <Link to="/pages" className="muted" style={{ fontSize: 13 }}>← Tutte le pagine</Link>
          <h1 style={{ marginTop: 4 }}>{schema.emoji} {isFreeForm ? (loadedTitle || schema.label) : schema.label}</h1>
          {!isDefault
            ? <p className="sub">🈯 Stai traducendo in <b>{current.toUpperCase()}</b>. L'originale è in sola lettura accanto a ogni campo; lascia vuoto per usare l'originale.</p>
            : isFreeForm
            ? <p className="sub">Pagina <code>/{slug}/</code> — le modifiche vanno online <b>automaticamente</b> (pochi minuti).</p>
            : <p className="sub">Modifiche salvate vanno live sul sito immediatamente.</p>}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          {/* Pagina pubblica /<slug>/ (home → /). Nascosta se archiviata. */}
          {status !== "archived" &&
            <ViewOnSite base={siteUrl} locale={current} defaultCode={defaultCode} path={slug === "home" ? "/" : `/${slug.replace(/^\/+|\/+$/g, "")}/`} />}
          {savedAt && <span className="muted" style={{ fontSize: 12 }}>Salvato {savedAt.toLocaleTimeString("it-IT")}</span>}
          <button className="primary" onClick={save} disabled={saving}>{saving ? "Salvataggio…" : "Salva modifiche"}</button>
        </div>
      </div>

      {error && <div className="notice notice--err">{error}</div>}

      {!isDefault && (
        <div className="card" style={{ borderLeft: "3px solid var(--accent, #205C16)" }}>
          <p className="muted" style={{ fontSize: 13, margin: 0 }}>
            Stato pagina, modulo collegato e menù sono <b>uguali per tutte le lingue</b>: si modificano
            sull'originale (<b>{defaultCode.toUpperCase()}</b>). Qui traduci testi, liste, immagini (per-lingua,
            opzionali) e SEO. I <b>link</b> restano uguali in tutte le lingue (si gestiscono sull'originale).
          </p>
        </div>
      )}

      {isDefault && (
      <>
      <div style={{ display: "flex", gap: 4, borderBottom: "1px solid var(--line)", marginBottom: 16 }}>
        <button className={tab === "content" ? "primary" : "ghost"} onClick={() => setTab("content")} style={{ borderRadius: "6px 6px 0 0" }}>📝 Contenuti</button>
        <button className={tab === "seo" ? "primary" : "ghost"} onClick={() => setTab("seo")} style={{ borderRadius: "6px 6px 0 0" }}>🔍 SEO</button>
      </div>

      <div className="card">
        <label>Stato pagina</label>
        <select value={status} onChange={e => setStatus(e.target.value)} style={{ maxWidth: 280 }}>
          <option value="published">Pubblicato</option>
          <option value="draft">Non pubblicato</option>
          <option value="archived">Archiviato</option>
        </select>
        <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>
          «Pubblicato» = visibile sul sito. «Non pubblicato»/«Archiviato» escludono la pagina
          dal sito <b>automaticamente</b> (l'aggiornamento richiede qualche minuto).
          {status !== "published" &&
            <> <b className="danger">Attenzione:</b> se questa pagina è collegata nel menù, il link
            resterà finché non la rimuovi anche da <Link to="/menu">Menu sito</Link>.</>}
        </div>
      </div>

      {PAGE_FORM_SLOT[slug] && (
        <div className="card">
          <h3 style={{ margin: "0 0 8px" }}>📨 Modulo collegato</h3>
          <p className="muted" style={{ fontSize: 13, margin: "0 0 4px" }}>
            In fondo a questa pagina è mostrato un <b>modulo di contatto</b>. Scegli qui <b>quale</b> modulo
            mostrare; i suoi campi, destinatari e risposta automatica si modificano in <Link to="/forms">Moduli</Link>.
          </p>
          <FormSlotPicker slot={PAGE_FORM_SLOT[slug]} />
          {/* Form title (form_h2) lives next to the picker so the two "form"
              bands are merged into one. It is removed from the schema loop below
              while editing the default locale (see filter on schema.sections). */}
          {(() => {
            const ff = schema.sections.flatMap(s => s.fields).find(f => f.key === "form_h2");
            return ff ? (
              <div style={{ marginTop: 16, paddingTop: 16, borderTop: "1px solid var(--line-soft)" }}>
                <FieldRenderer field={ff} value={body[ff.key]} onChange={v => setField(ff.key, v)} pageSlug={slug}
                  translating={false} sourceValue={source[ff.key]} />
              </div>
            ) : null;
          })()}
        </div>
      )}

      <div className="card">
        <h3 style={{ margin: "0 0 8px" }}>🧭 Menù del sito</h3>
        <p className="muted" style={{ fontSize: 13, margin: 0 }}>
          {inMenu === null ? "Controllo…" :
           inMenu ? <>Questa pagina è collegata a una voce del <Link to="/menu">menù del sito</Link>.</> :
                    <>Questa pagina <b>non</b> è in nessuna voce di menù. Pagine e menù sono indipendenti:
                      per mostrarla nel menù aggiungila da <Link to="/menu">Menu sito</Link>.</>}
        </p>
      </div>
      </>
      )}

      {(isDefault ? tab === "content" : true) && schema.sections.map((section, si) => {
        // When editing the default locale of a page that has a linked form, the
        // form title is rendered up in the "Modulo collegato" card — drop it here
        // to avoid a duplicate, and skip a section that becomes empty as a result.
        // In translation mode the Modulo card is hidden, so form_h2 stays here
        // (still translatable in its section).
        const hideFormTitle = isDefault && !!PAGE_FORM_SLOT[slug];
        const fields = hideFormTitle ? section.fields.filter(f => f.key !== "form_h2") : section.fields;
        if (fields.length === 0) return null;
        // Single-heading band → the card header already shows "H{level} · «…»",
        // so that field's own label ("Titolo H2") is redundant and is hidden.
        // Multi-heading bands keep labels (they disambiguate which H is which).
        const soloHeadingKey = section.headings && section.headings.length === 1 ? section.headings[0].key : null;
        return (
          <div className="card" key={si}>
            <h3 style={{ margin: "0 0 16px" }}>{sectionHeadingLabel(section, body)}</h3>
            {section.manages === "locations" && <LocationsSectionHint />}
            {fields.map(field => {
              // Translation mode + list field: bridge FieldRenderer's per-list
              // sub-map ({ "<_id>.<subkey>": value }) with the flat `body` whose
              // keys are the full "<listkey>.<_id>.<subkey>". Default mode and
              // scalar fields keep the direct body[field.key] binding.
              if (!isDefault && field.kind === "list") {
                const prefix = field.key + ".";
                const subMap: Body = {};
                Object.keys(body).forEach(k => { if (k.startsWith(prefix)) subMap[k.slice(prefix.length)] = body[k]; });
                return (
                  <FieldRenderer key={field.key} field={field} translating value={subMap} sourceValue={source[field.key]} pageSlug={slug}
                    onChange={(v: Body) => setBody(prev => {
                      const next = { ...prev };
                      Object.keys(next).forEach(k => { if (k.startsWith(prefix)) delete next[k]; });
                      Object.keys(v || {}).forEach(sk => { next[prefix + sk] = v[sk]; });
                      return next;
                    })} />
                );
              }
              return (
                <FieldRenderer key={field.key} field={field} value={body[field.key]} onChange={v => setField(field.key, v)} pageSlug={slug}
                  translating={!isDefault} sourceValue={source[field.key]} hideLabel={field.key === soloHeadingKey} />
              );
            })}
          </div>
        );
      })}

      {/* i18n: in translation mode, also translate the SEO title/description.
          Bound to body[meta_title]/[meta_description] which the load fills from
          content_translations and the save pushes via set_translation — so the
          /<locale>/ page gets its own <title>/meta (baked at build, Phase 1b). */}
      {!isDefault && (
        <div className="card">
          <h3 style={{ margin: "0 0 4px" }}>🔍 SEO (traduzione)</h3>
          <p className="muted" style={{ fontSize: 12, margin: "0 0 12px" }}>Titolo e descrizione per i motori di ricerca, nella lingua corrente.</p>
          <FieldRenderer field={{ key: "meta_title", label: "Meta title", kind: "text" }} value={body.meta_title} onChange={v => setField("meta_title", v)}
            translating sourceValue={seo.meta_title} />
          <FieldRenderer field={{ key: "meta_description", label: "Meta description", kind: "textarea", rows: 3 }} value={body.meta_description} onChange={v => setField("meta_description", v)}
            translating sourceValue={seo.meta_description} />
        </div>
      )}

      {isDefault && tab === "seo" && <SeoTab slug={slug!} seo={seo} setSeo={setSeo} />}

      <div className="form-actions">
        <button className="primary" onClick={save} disabled={saving}>{saving ? "Salvataggio…" : "Salva modifiche"}</button>
      </div>
    </>
  );
}

function SeoTab({ slug, seo, setSeo }: { slug: string; seo: SeoState; setSeo: (s: SeoState) => void }) {
  const titleLen = seo.meta_title.length;
  const descLen  = seo.meta_description.length;
  return (
    <>
      <div className="card">
        <h3 style={{ margin: "0 0 4px" }}>Risultato in Google (anteprima)</h3>
        <p className="muted" style={{ fontSize: 13, margin: "0 0 16px" }}>Come apparirà la pagina nei risultati di ricerca.</p>
        <div style={{ background: "white", border: "1px solid var(--line-soft)", borderRadius: 6, padding: 16 }}>
          <div style={{ color: "#202124", fontSize: 13 }}>agriravagnolo.it › {slug === "home" ? "" : slug}</div>
          <div style={{ color: "#1a0dab", fontSize: 20, fontFamily: "arial, sans-serif", margin: "4px 0", textDecoration: "underline" }}>
            {seo.meta_title || <span className="muted">[manca meta title]</span>}
          </div>
          <div style={{ color: "#4d5156", fontSize: 14, lineHeight: 1.4 }}>
            {seo.meta_description || <span className="muted">[manca meta description]</span>}
          </div>
        </div>
      </div>

      <div className="card">
        <h3 style={{ margin: "0 0 16px" }}>Meta tag</h3>
        <label>Meta title <span className={titleLen > 60 ? "danger" : "muted"} style={{ fontSize: 12, fontWeight: 400, marginLeft: 8 }}>{titleLen}/60</span></label>
        <input type="text" value={seo.meta_title} onChange={e => setSeo({ ...seo, meta_title: e.target.value })} placeholder="es. Trattori usati garantiti · Agri Ravagnolo" />
        <div className="muted" style={{ fontSize: 12, marginTop: 4, marginBottom: 14 }}>50-60 caratteri ideali. Google taglia oltre.</div>

        <label>Meta description <span className={descLen > 160 ? "danger" : "muted"} style={{ fontSize: 12, fontWeight: 400, marginLeft: 8 }}>{descLen}/160</span></label>
        <textarea rows={3} value={seo.meta_description} onChange={e => setSeo({ ...seo, meta_description: e.target.value })} placeholder="2-3 frasi che descrivono il contenuto della pagina." />
        <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>150-160 caratteri ideali. Google taglia oltre. Includi parole chiave e una "promessa" all'utente.</div>
      </div>

      <div className="card">
        <h3 style={{ margin: "0 0 16px" }}>Anteprima social (Open Graph / Twitter)</h3>
        <label>Foto OG (mostrata quando la pagina è condivisa su Facebook, LinkedIn, WhatsApp…)</label>
        <ImagePicker value={seo.og_image} onChange={p => setSeo({ ...seo, og_image: p })} defaultTag={slug} altPlaceholder="OG image" />
        <div className="muted" style={{ fontSize: 12, marginTop: 8 }}>Misura ideale 1200×630px. Lascia vuoto per usare l'OG image globale del sito.</div>
      </div>

      <div className="card">
        <h3 style={{ margin: "0 0 16px" }}>Avanzate</h3>
        <div className="form-grid">
          <div>
            <label>Indicizzazione (robots meta)</label>
            <select value={seo.robots} onChange={e => setSeo({ ...seo, robots: e.target.value })}>
              <option value="index,follow">Indicizza e segui i link (default)</option>
              <option value="noindex,follow">NON indicizzare ma segui i link</option>
              <option value="index,nofollow">Indicizza ma NON seguire i link</option>
              <option value="noindex,nofollow">NON indicizzare e NON seguire</option>
            </select>
            <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>Usa "noindex" solo per pagine interne (ringraziamento, errore, ecc.).</div>
          </div>
          <div>
            <label>Canonical URL (override)</label>
            <input type="text" value={seo.canonical_path} onChange={e => setSeo({ ...seo, canonical_path: e.target.value })} placeholder="es. /azienda  (lascia vuoto per il default)" />
            <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>Solo se questa pagina è una "copia" di un'altra e vuoi che Google indicizzi quella.</div>
          </div>
        </div>
      </div>
    </>
  );
}

// Lets the editor pick WHICH contact form is shown on this page's slot, from
// the page itself. A form claims a slot via its `placements` text[] (the site
// binds the enabled form with that slot — see leads.js initContactServerForms).
// Assigning here adds the slot to the chosen form's placements and removes it
// from every other form, so exactly one form owns the slot. The form's content
// (fields/recipients/auto-reply) is still edited in Moduli (/forms).
interface FormRow { id: string; name: string; placements: string[] | null; enabled: boolean; sort_order: number | null; }

function FormSlotPicker({ slot }: { slot: string }) {
  const [forms, setForms] = useState<FormRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    const { data, error } = await sb.from("contact_forms").select("id,name,placements,enabled,sort_order").order("name", { ascending: true });
    if (error) setErr(error.message); else setForms((data as FormRow[]) || []);
    setLoading(false);
  }
  useEffect(() => { load(); }, []);

  // Which form currently owns the slot? Mirror the site: prefer enabled, then
  // highest sort_order. Shown even if disabled (so the choice stays visible).
  const current = useMemo(() => {
    const cands = forms.filter(f => Array.isArray(f.placements) && f.placements.includes(slot));
    cands.sort((a, b) => (Number(b.enabled) - Number(a.enabled)) || ((b.sort_order || 0) - (a.sort_order || 0)));
    return cands[0]?.id || "";
  }, [forms, slot]);

  async function assign(formId: string) {
    setSaving(true); setErr(null); setMsg(null);
    try {
      for (const f of forms) {
        const has = Array.isArray(f.placements) && f.placements.includes(slot);
        const want = f.id === formId;
        if (has === want) continue;
        const next = want ? [...(f.placements || []), slot] : (f.placements || []).filter(s => s !== slot);
        const { error } = await sb.from("contact_forms").update({ placements: next }).eq("id", f.id);
        if (error) throw error;
      }
      await load();
      setMsg("Modulo aggiornato. (Live sul sito al ricaricamento della pagina.)");
    } catch (e: any) { setErr(e?.message || String(e)); }
    finally { setSaving(false); }
  }

  if (loading) return <div className="muted" style={{ fontSize: 13 }}>Caricamento moduli…</div>;
  const chosen = forms.find(f => f.id === current);
  return (
    <div style={{ marginTop: 10 }}>
      <label>Modulo mostrato su questa pagina</label>
      <select value={current} disabled={saving} onChange={e => assign(e.target.value)} style={{ maxWidth: 380 }}>
        <option value="">— Nessun modulo —</option>
        {forms.map(f => <option key={f.id} value={f.id}>{f.name}{f.enabled ? "" : " (disattivato)"}</option>)}
      </select>
      {chosen && !chosen.enabled && <div className="muted" style={{ fontSize: 12, marginTop: 6, color: "var(--danger)" }}>Questo modulo è disattivato: non apparirà sul sito finché non lo riattivi in Moduli.</div>}
      {err && <div className="notice notice--err" style={{ marginTop: 8 }}>{err}</div>}
      {msg && <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>{msg}</div>}
    </div>
  );
}
