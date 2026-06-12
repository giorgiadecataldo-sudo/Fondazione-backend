import { useEffect, useState, type FormEvent } from "react";
import { useNavigate, useParams, useLocation } from "react-router-dom";
import { sb } from "../lib/supabase";
import { useToast } from "../lib/toast";

// Fork Fondazione del template ProductForm.tsx, ridotto al minimo che mostra
// il pattern "macro bloccata, area scelta dentro la macro".
//
// IMPORTANTE: questa bozza implementa SOLO i campi-base che dimostrano lo
// split per macro (titolo, slug, codice, area tematica, status, published).
// Tutti gli altri campi del template (galleria immagini, descrizione, FAQ,
// brochure PDF, features, related, SEO override, traduzioni) NON sono qui:
// vanno presi da ProductForm.tsx del template quando il backend reale partirà.
// L'obiettivo di questo file è far vedere a Nico e al cliente l'UX
// dell'admin per il modulo corsi, non avere un form completo.
//
// Differenze rispetto a ProductForm.tsx:
//   1. Prop opzionale `macroSlug`: in /new arriva (vedi App.tsx), in /:id
//      no — si recupera dal corso caricato. Pre-imposta `category_id` e
//      blocca il select macro (input hidden + helper "Macro: …").
//   2. Il select "Area tematica" (subcategory_id) mostra SOLO le aree figlie
//      della macro corrente — niente cross-macro misclick.
//   3. `status` 3-stati nativo del template 1.70.0 (draft/scheduled/published).
//   4. Tutti i campi "condition", "power_cv", "year", "hours", "weight_kg",
//      "fuel_type", "price_cents", "price_label", "vat_excluded" del template
//      (che valgono per macchinari Agri) NON valgono per i corsi → rimossi.

interface AreaOpt { id: string; name: string; url_segment: string | null; parent_id: string | null; }
interface MacroOpt { id: string; name: string; url_segment: string | null; }

interface CourseState {
  slug: string;
  title: string;
  code: string | null;
  category_id: string | null;       // macro (L1) — bloccato dal prop macroSlug
  subcategory_id: string | null;    // area tematica (L2) — scelto dal cliente
  status: "draft" | "scheduled" | "published";
  published: boolean;
  featured: boolean;
  // (in produzione qui vanno tutti gli altri campi pageSchemas: hero_image,
  //  intro_text, learn_text, opportunities_text, piano_intro, piano_image,
  //  spec_durata, spec_target, spec_frequenza, spec_stage, spec_certificazione,
  //  brochure_pdf, qualifications[], FAQ, ecc. — vedi `pageSchemas.ts` e il
  //  diff frontend nelle specs Nico.)
}

const empty: CourseState = {
  slug: "",
  title: "",
  code: null,
  category_id: null,
  subcategory_id: null,
  status: "draft",
  published: false,
  featured: false,
};

interface Props { macroSlug?: string; }

export default function CourseForm({ macroSlug: propMacroSlug }: Props) {
  const toast = useToast();
  const { id } = useParams();
  const { pathname } = useLocation();
  const isNew = !id;
  const nav = useNavigate();

  const [c, setC] = useState<CourseState>(empty);
  const [macro, setMacro] = useState<MacroOpt | null>(null);
  const [areas, setAreas] = useState<AreaOpt[]>([]);
  const [loading, setLoading] = useState(!isNew);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 1. Risolvi la macro: in /new arriva dal prop, in /:id viene dal corso
  //    caricato (vedi step 2). In entrambi i casi serve l'ID della macro per
  //    settare category_id e per filtrare le aree.
  useEffect(() => {
    if (!propMacroSlug) return;
    sb.from("categories")
      .select("id, name, url_segment")
      .eq("url_segment", propMacroSlug)
      .maybeSingle()
      .then(({ data }: any) => {
        if (data) {
          setMacro(data as MacroOpt);
          setC(prev => ({ ...prev, category_id: data.id }));
        }
      });
  }, [propMacroSlug]);

  // 2. Carica le aree (L2) figlie della macro: il select "Area tematica" mostra
  //    solo queste.
  useEffect(() => {
    if (!macro) return;
    sb.from("categories")
      .select("id, name, url_segment, parent_id")
      .eq("parent_id", macro.id)
      .order("sort_order")
      .then(({ data }: any) => setAreas((data ?? []) as AreaOpt[]));
  }, [macro]);

  // 3. /:id → carica il corso esistente.
  useEffect(() => {
    if (isNew) return;
    sb.from("products")
      .select(`
        id, slug, title, code, status, published, featured,
        category_id, subcategory_id,
        macro:categories!products_category_id_fkey(id, name, url_segment)
      `)
      .eq("id", id!)
      .single()
      .then(({ data, error }: any) => {
        if (error) { setError(error.message); setLoading(false); return; }
        const { macro: m, ...rest } = data;
        setC({ ...empty, ...rest });
        if (m) setMacro(m);
        setLoading(false);
      });
  }, [id, isNew]);

  function update<K extends keyof CourseState>(key: K, value: CourseState[K]) {
    setC(prev => ({ ...prev, [key]: value }));
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true); setError(null);
    try {
      if (!c.category_id) throw new Error("Macro non risolta — riapri il form da una voce della sidebar.");
      const payload = {
        slug: c.slug.trim(),
        title: c.title.trim(),
        code: c.code,
        category_id: c.category_id,
        subcategory_id: c.subcategory_id,
        status: c.status,
        published: c.published,
        featured: c.featured,
      };
      if (isNew) {
        const { data, error } = await sb.from("products").insert(payload).select("id").single();
        if (error) throw error;
        toast.success("Corso creato.");
        // Torna alla lista della macro corrente (prefisso da App.tsx route).
        const listBase = pathname.replace(/\/new\/?$/, "");
        nav(`${listBase}/${data.id}`);
      } else {
        const { error } = await sb.from("products").update(payload).eq("id", id!).select("id").single();
        if (error) throw error;
        toast.success("Corso aggiornato.");
      }
    } catch (e: any) {
      setError(e?.message || String(e));
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <div className="muted" style={{ padding: 32 }}>Caricamento…</div>;

  return (
    <form onSubmit={submit}>
      <div className="page-head">
        <div>
          <h1>{isNew ? "Nuovo corso" : c.title || "Corso"}</h1>
          {macro && (
            <p className="sub">
              Macro: <b>{macro.name}</b>
              <span className="muted"> · /{macro.url_segment}/</span>
            </p>
          )}
        </div>
        <div>
          <button type="submit" className="primary" disabled={saving}>
            {saving ? "Salvataggio…" : (isNew ? "Crea corso" : "Salva")}
          </button>
        </div>
      </div>

      {error && <div className="notice notice--err" style={{ marginBottom: 16 }}>{error}</div>}

      {/* category_id (macro) hidden — la macro è decisa dalla rotta della
          sidebar, non scegliile l'utente dentro il form. */}
      <input type="hidden" value={c.category_id ?? ""} />

      <div className="card" style={{ marginBottom: 16 }}>
        <div className="row" style={{ gap: 16, flexWrap: "wrap" }}>
          <div style={{ flex: "2 1 360px" }}>
            <label>Titolo del corso *</label>
            <input
              type="text"
              required
              value={c.title}
              onChange={e => update("title", e.target.value)}
              placeholder="Es. Panettiere, Pasticcere, Gelatiere"
            />
          </div>
          <div style={{ flex: "1 1 220px" }}>
            <label>Slug URL *</label>
            <input
              type="text"
              required
              value={c.slug}
              onChange={e => update("slug", e.target.value)}
              placeholder="panettiere-pasticcere-gelatiere"
            />
            <small className="muted">URL pubblico: /{macro?.url_segment}/&lt;area&gt;/{c.slug || "&lt;slug&gt;"}/</small>
          </div>
          <div style={{ flex: "1 1 160px" }}>
            <label>Codice corso</label>
            <input
              type="text"
              value={c.code ?? ""}
              onChange={e => update("code", e.target.value || null)}
              placeholder="PPG01"
            />
          </div>
        </div>

        <div className="row" style={{ gap: 16, flexWrap: "wrap", marginTop: 16 }}>
          <div style={{ flex: "1 1 240px" }}>
            <label>Area tematica *</label>
            <select
              required
              value={c.subcategory_id ?? ""}
              onChange={e => update("subcategory_id", e.target.value || null)}
            >
              <option value="">— scegli l'area —</option>
              {areas.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
            <small className="muted">Solo aree dentro {macro?.name ?? "questa macro"}.</small>
          </div>
          <div style={{ flex: "1 1 160px" }}>
            <label>Stato</label>
            <select
              value={c.status}
              onChange={e => update("status", e.target.value as CourseState["status"])}
            >
              <option value="draft">Bozza</option>
              <option value="scheduled">Programmato</option>
              <option value="published">Pubblicato</option>
            </select>
          </div>
          <div style={{ alignSelf: "flex-end", paddingBottom: 4 }}>
            <label style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 0, textTransform: "none", letterSpacing: 0, color: "var(--ink)", fontSize: 14, fontWeight: 400 }}>
              <input type="checkbox" checked={c.published} onChange={e => update("published", e.target.checked)} style={{ width: "auto" }} />
              Visibile sul sito (published)
            </label>
          </div>
          <div style={{ alignSelf: "flex-end", paddingBottom: 4 }}>
            <label style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 0, textTransform: "none", letterSpacing: 0, color: "var(--ink)", fontSize: 14, fontWeight: 400 }}>
              <input type="checkbox" checked={c.featured} onChange={e => update("featured", e.target.checked)} style={{ width: "auto" }} />
              In evidenza
            </label>
          </div>
        </div>
      </div>

      {/*
        I campi sotto sono placeholder strutturali — quando il backend reale
        partirà andranno presi da ProductForm.tsx del template (galleria
        immagini, ImagePicker bucket "products", FilePicker per la brochure
        PDF) + dai pageSchemas specifici del corso (intro_text, learn_text,
        opportunities_text, piano_intro, spec_durata, ecc., con i nodi
        data-pf-prose corrispondenti nel frontend Nico).
      */}
      <div className="card" style={{ marginBottom: 16, borderStyle: "dashed", opacity: 0.7 }}>
        <h2 style={{ marginTop: 0 }}>Contenuto pagina corso</h2>
        <p className="muted" style={{ marginBottom: 16 }}>
          In bozza. I campi (introduzione, "cosa imparerai", "opportunità lavorative", piano di
          studi, durata/riservato/frequenza/stage/certificazione, brochure PDF, FAQ, immagini hero
          e piano) verranno generati automaticamente dal template quando partirà il backend reale,
          sulla base degli attributi <code>data-pf-*</code> messi da Nico nel frontend HTML.
        </p>
      </div>
    </form>
  );
}
