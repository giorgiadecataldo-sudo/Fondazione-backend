import { useEffect, useState, type ChangeEvent, type FormEvent, type DragEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useLocale } from "../lib/locale";
import EntityTranslationPanel, { type TransContextItem } from "../components/EntityTranslationPanel";
import { PRODUCT_TRANSLATABLE, bindFields } from "../lib/translatableFields";
import { useProductLocaleSettings } from "../hooks/useProductLocaleSettings";
import { sb, publicAssetUrl } from "../lib/supabase";
import { useToast } from "../lib/toast";
import { assertValidImageUpload, humanizeFilename, type MediaRow } from "../lib/media";
import ImagePicker, { PickerDialog } from "../components/ImagePicker";
import FilePicker from "../components/FilePicker";
import { useSiteUrl, ViewOnSite } from "../lib/siteUrl";

// NB: la protezione contro la modifica accidentale degli <input type="number">
// (frecce ↑/↓ e rotellina) è GLOBALE — vedi NumberInputGuard in App.tsx, un
// solo listener a livello di document che copre tutti i form admin.

interface Option { id: string; name: string; }
interface ImageRow { id?: string; storage_path: string; alt: string | null; sort_order: number; is_main: boolean; _new?: boolean; }

interface ProductState {
  slug: string; condition: "nuovo" | "usato" | "noleggio"; title: string;
  category_id: string | null; brand_id: string | null; label_ids: string[];
  power_cv: number | null; year: number | null; hours: number | null;
  weight_kg: number | null; fuel_type: string | null; fuel_capacity_l: number | null;
  price_cents: number | null; price_label: string | null; vat_excluded: boolean;
  status: "disponibile" | "riservato" | "venduto";
  location_id: string | null; assigned_person_id: string | null;
  description: string | null; meta_short: string | null;
  features: string[];
  tag: string | null; tag_color: "green" | "yellow" | "red" | "gray" | null;
  // Bollini promozionali (0032 products.badges, text[]): tag visivi mostrati
  // SOPRA la foto nelle pagine usato/nuovo (es. "Novità", "Pronta Consegna").
  // Inseriti a mano, multipli. NON sono filtri (≠ etichette/product_labels).
  badges: string[];
  published: boolean; featured: boolean;
  // Optional PDF datasheet/brochure (0018), stored as a media-bucket path.
  brochure_path: string | null;
  // Related products (0012). auto = stessa categoria (default tutti i siti);
  // custom = related_product_ids manuali, il sito completa con auto fino a 3.
  related_mode: "auto" | "custom";
  related_product_ids: string[];
  // SEO overrides (defaults are computed from title/description on the site)
  meta_title: string | null;
  meta_description: string | null;
  og_image: string | null;
}

const empty: ProductState = {
  slug: "", condition: "usato", title: "",
  category_id: null, brand_id: null, label_ids: [],
  power_cv: null, year: null, hours: null,
  weight_kg: null, fuel_type: null, fuel_capacity_l: null,
  price_cents: null, price_label: null, vat_excluded: true,
  status: "disponibile", location_id: null, assigned_person_id: null,
  description: null, meta_short: null, features: [],
  tag: null, tag_color: null, badges: [], published: false, featured: false,
  brochure_path: null,
  related_mode: "auto", related_product_ids: [],
  meta_title: null, meta_description: null, og_image: null,
};

export default function ProductForm() {
  const toast = useToast();
  const { id } = useParams();
  const { isDefault, current, defaultCode } = useLocale();
  const isNew = !id;
  const nav = useNavigate();

  const [p, setP] = useState<ProductState>(empty);
  const [images, setImages] = useState<ImageRow[]>([]);
  const [libOpen, setLibOpen] = useState(false);
  const [categories, setCategories] = useState<Option[]>([]);
  const [brands, setBrands] = useState<Option[]>([]);
  const [labels, setLabels] = useState<Option[]>([]);
  const [locations, setLocations] = useState<Option[]>([]);
  const [people, setPeople] = useState<Option[]>([]);
  // Base URL pubblica del sito, per il link "Vedi sul sito" (vedi lib/siteUrl).
  const siteUrl = useSiteUrl();
  // Category chain (id -> {url_segment, kind, parent_id}) to build the clean
  // public product URL /<cond>/<macro>/<sub>/<slug>/ for the "Vedi sul sito" link.
  const [catChain, setCatChain] = useState<Record<string, { url_segment: string | null; kind: string | null; parent_id: string | null }>>({});
  const [loading, setLoading] = useState(!isNew);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragHover, setDragHover] = useState(false);

  // Load taxonomy options
  useEffect(() => {
    Promise.all([
      sb.from("categories").select("id, name, url_segment, kind, parent_id").order("sort_order"),
      sb.from("brands").select("id, name").order("group_name").order("sort_order"),
      sb.from("locations").select("id, name").order("sort_order"),
      sb.from("people").select("id, name").order("sort_order"),
      sb.from("product_labels").select("id, name").order("sort_order"),
    ]).then(([c, b, l, pp, lab]) => {
      const cats = (c.data ?? []) as Array<{ id: string; name: string; url_segment: string | null; kind: string | null; parent_id: string | null }>;
      setCategories(cats.map(x => ({ id: x.id, name: x.name })) as Option[]);
      setCatChain(Object.fromEntries(cats.map(x => [x.id, { url_segment: x.url_segment, kind: x.kind, parent_id: x.parent_id }])));
      setBrands((b.data ?? []) as Option[]);
      setLocations((l.data ?? []) as Option[]);
      setPeople((pp.data ?? []) as Option[]);
      setLabels((lab.data ?? []) as Option[]);
    });
  }, []);

  // Load product when editing
  useEffect(() => {
    if (isNew) return;
    sb.from("products").select("*, product_images(*), product_label_links(label_id)").eq("id", id!).single()
      .then(({ data, error }) => {
        if (error) { setError(error.message); setLoading(false); return; }
        // product_images + product_label_links are embeds, not product columns:
        // strip them out of the spread and map the labels to an id array (0022 M2M).
        const { product_images, product_label_links, ...rest } = data as any;
        const labelIds = (product_label_links ?? []).map((r: { label_id: string }) => r.label_id);
        setP({ ...empty, ...rest, label_ids: labelIds });
        setImages((product_images ?? []).sort((a: ImageRow, b: ImageRow) => a.sort_order - b.sort_order));
        setLoading(false);
      });
  }, [id, isNew]);

  function update<K extends keyof ProductState>(key: K, value: ProductState[K]) {
    setP(prev => ({ ...prev, [key]: value }));
  }

  function nullableInt(s: string): number | null {
    if (!s) return null;
    const n = parseInt(s, 10);
    return isNaN(n) ? null : n;
  }
  function priceCents(s: string): number | null {
    if (!s) return null;
    const n = parseFloat(s.replace(",", "."));
    return isNaN(n) ? null : Math.round(n * 100);
  }

  async function uploadFiles(files: FileList) {
    const arr = Array.from(files);
    const newImages: ImageRow[] = [];
    for (const file of arr) {
      try { assertValidImageUpload(file); } catch (e: any) { toast.error(e?.message || String(e)); continue; }
      const ext = file.name.split(".").pop()?.toLowerCase() || "jpg";
      const path = `${(crypto as any).randomUUID?.() ?? Math.random().toString(36).slice(2)}.${ext}`;
      const { error: upErr } = await sb.storage.from("products").upload(path, file, { contentType: file.type, cacheControl: "3600" });
      if (upErr) { toast.error("Upload fallito: " + upErr.message); continue; }
      // Pre-fill alt from the original filename (humanized) — same default as
      // the media library; still editable per-thumbnail below.
      newImages.push({ storage_path: path, alt: humanizeFilename(file.name) || null, sort_order: images.length + newImages.length, is_main: images.length + newImages.length === 0, _new: true });
    }
    setImages(prev => [...prev, ...newImages]);
  }

  // Attach existing media-library images to the gallery (multi-select picker).
  // Library files live in the `media` bucket, so we copy them into the
  // product's `products` bucket to keep the gallery self-contained (same
  // bucket the upload path uses); skip ones already attached.
  async function addFromLibrary(rows: MediaRow[]) {
    const have = new Set(images.map(i => i.storage_path));
    const newImages: ImageRow[] = [];
    for (const row of rows) {
      try {
        const { data, error } = await sb.storage.from("media").download(row.storage_path);
        if (error || !data) { toast.error("Copia fallita: " + (error?.message || row.storage_path)); continue; }
        const ext = row.storage_path.split(".").pop()?.toLowerCase() || "jpg";
        const path = `${(crypto as any).randomUUID?.() ?? Math.random().toString(36).slice(2)}.${ext}`;
        if (have.has(path)) continue;
        const { error: upErr } = await sb.storage.from("products").upload(path, data, { contentType: row.mime_type || data.type, cacheControl: "3600" });
        if (upErr) { toast.error("Upload fallito: " + upErr.message); continue; }
        newImages.push({ storage_path: path, alt: row.alt || humanizeFilename(row.filename || "") || null, sort_order: images.length + newImages.length, is_main: images.length + newImages.length === 0, _new: true });
      } catch (e: any) { toast.error(e?.message || String(e)); }
    }
    if (newImages.length) setImages(prev => [...prev, ...newImages]);
  }

  async function removeImage(idx: number) {
    const img = images[idx];
    if (!confirm("Rimuovere questa immagine?")) return;
    if (img.id) {
      await sb.from("product_images").delete().eq("id", img.id);
    }
    if (img._new || img.id) {
      await sb.storage.from("products").remove([img.storage_path]);
    }
    setImages(prev => prev.filter((_, i) => i !== idx));
  }

  function setMain(idx: number) {
    setImages(prev => prev.map((im, i) => ({ ...im, is_main: i === idx })));
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true); setError(null);
    try {
      // `p` may carry server-managed columns pulled in by the load `select("*")`
      // spread (setP({...empty, ...rest})): `search_text` is a GENERATED column
      // (PostgREST rejects writing it: "can only be updated to DEFAULT"), and
      // id/created_at/updated_at are DB-owned. Strip them before write.
      // label_ids is the M2M etichette (0022), synced separately below — not a
      // products column, so strip it from the row payload like search_text/id.
      const { search_text, id: _omitId, created_at, updated_at, label_ids: _omitLabels, ...payload } = p as any;
      let productId = id;
      if (isNew) {
        const { data, error } = await sb.from("products").insert({ ...payload, slug: p.slug || undefined }).select("id").single();
        if (error) throw error;
        productId = data.id;
      } else {
        const { error } = await sb.from("products").update(payload).eq("id", id!);
        if (error) throw error;
      }
      // Sync etichette (0022 M2M): replace-all strategy — delete the product's
      // links then re-insert the current selection. Order is irrelevant.
      await sb.from("product_label_links").delete().eq("product_id", productId);
      if (p.label_ids.length) {
        const { error } = await sb.from("product_label_links")
          .insert(p.label_ids.map(lid => ({ product_id: productId, label_id: lid })));
        if (error) throw error;
      }
      // Sync images
      const inserts = images
        .filter(i => i._new)
        .map(({ _new, ...rest }) => ({ ...rest, product_id: productId }));
      if (inserts.length) {
        const { error } = await sb.from("product_images").insert(inserts);
        if (error) throw error;
      }
      // Update sort_order/is_main on existing
      const updates = images.filter(i => !!i.id).map(i => ({ id: i.id, sort_order: i.sort_order, is_main: i.is_main, alt: i.alt }));
      for (const u of updates) {
        await sb.from("product_images").update({ sort_order: u.sort_order, is_main: u.is_main, alt: u.alt }).eq("id", u.id!);
      }
      nav("/products");
    } catch (err: any) {
      setError(err.message || String(err));
    } finally {
      setSaving(false);
    }
  }

  function onDrop(e: DragEvent) {
    e.preventDefault(); setDragHover(false);
    if (e.dataTransfer.files?.length) uploadFiles(e.dataTransfer.files);
  }

  if (loading) return <div className="muted">Caricamento…</div>;

  // i18n: translation mode (non-default language). Translate only the textual
  // fields (single source = PRODUCT_TRANSLATABLE registry); price/specs/images/
  // taxonomy are language-agnostic and shown as read-only CONTEXT so the screen
  // mirrors the original ("vedo le stesse cose"). A product must exist (have an
  // id) before it can be translated.
  if (!isDefault) {
    const mainImg = images.find(im => im.is_main) || images[0];
    const catName = categories.find(c => c.id === p.category_id)?.name;
    const brandName = brands.find(b => b.id === p.brand_id)?.name;
    const priceTxt = p.price_label
      || (p.price_cents != null ? `€ ${(p.price_cents / 100).toLocaleString("it-IT")}${p.vat_excluded ? " + IVA" : ""}` : null);
    const specs = [
      p.power_cv != null ? `${p.power_cv} CV` : null,
      p.year != null ? `${p.year}` : null,
      p.hours != null ? `${p.hours} h` : null,
    ].filter(Boolean).join(" · ");
    const ctx: TransContextItem[] = [
      ...(mainImg ? [{ label: "Foto", value: <img src={publicAssetUrl("products", mainImg.storage_path) ?? ""} alt="" style={{ height: 64, borderRadius: 6, objectFit: "cover" as const }} /> }] : []),
      { label: "Condizione", value: p.condition },
      ...(catName ? [{ label: "Categoria", value: catName }] : []),
      ...(brandName ? [{ label: "Marchio", value: brandName }] : []),
      ...(priceTxt ? [{ label: "Prezzo", value: priceTxt }] : []),
      ...(specs ? [{ label: "Specifiche", value: specs }] : []),
      { label: "Stato", value: p.published ? "Pubblicato" : "Bozza" },
    ];
    return (
      <>
        <div className="page-head">
          <div>
            <Link to="/products" className="muted" style={{ fontSize: 13 }}>← Catalogo</Link>
            <h1 style={{ marginTop: 4 }}>🈯 {p.title || "Prodotto"} — {current.toUpperCase()}</h1>
          </div>
        </div>
        {isNew
          ? <div className="card"><p className="muted" style={{ margin: 0 }}>Crea e salva prima il prodotto in lingua originale, poi potrai tradurlo.</p></div>
          : <EntityTranslationPanel entity="products" entityId={id!} context={ctx} fields={bindFields(PRODUCT_TRANSLATABLE, p)} />}
      </>
    );
  }

  return (
    <>
      <div className="page-head">
        <div>
          <Link to="/products" className="muted" style={{ fontSize: 13 }}>← Catalogo</Link>
          <h1 style={{ marginTop: 4 }}>{isNew ? "Nuovo prodotto" : p.title}</h1>
        </div>
        {/* Rimando alla pagina pubblica del prodotto (feedback colleghi). Solo
            in modifica, se pubblicato e con base URL del sito nota. Usa l'URL
            pulito /<cond>/<macro>/<sub>/<slug>/ se la catena categoria è nota,
            altrimenti il fallback legacy /prodotto/?slug=. */}
        {!isNew && p.published && p.slug && (() => {
          const sub = (p as any).subcategory_id ? catChain[(p as any).subcategory_id] : null;
          const macro = sub?.parent_id ? catChain[sub.parent_id] : null;
          const path = (sub?.url_segment && macro?.url_segment && macro?.kind)
            ? `/${macro.kind}/${macro.url_segment}/${sub.url_segment}/${encodeURIComponent(p.slug)}/`
            : `/prodotto/?slug=${encodeURIComponent(p.slug)}`;
          return <ViewOnSite base={siteUrl} locale={current} defaultCode={defaultCode} path={path} />;
        })()}
      </div>

      {error && <div className="notice notice--err">{error}</div>}

      <form onSubmit={submit}>
        <div className="card">
          <h3 style={{ margin: "0 0 16px" }}>Dati principali</h3>
          <div className="form-grid">
            <div className="full">
              <label>Titolo</label>
              <input type="text" required value={p.title} onChange={e => update("title", e.target.value)} placeholder="es. Trattore standard 180 CV" />
            </div>
            <div>
              <label>Slug (URL)</label>
              <input type="text" value={p.slug} onChange={e => update("slug", e.target.value)} placeholder="autogenerato dal titolo" />
            </div>
            <div>
              <label>Condizione</label>
              <select value={p.condition} onChange={e => update("condition", e.target.value as any)}>
                <option value="usato">Usato</option>
                <option value="nuovo">Nuovo</option>
                <option value="noleggio">Noleggio</option>
              </select>
            </div>
            <div>
              <label>Categoria</label>
              <select value={p.category_id ?? ""} onChange={e => update("category_id", e.target.value || null)}>
                <option value="">—</option>
                {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            {/* Etichetta spanna 2 righe (cella alta: picker + helper) così la
                colonna sinistra impila Categoria → Marchio senza buco, ed
                Etichetta resta in alto a destra affiancata a entrambe. */}
            <div style={{ gridRow: "span 2" }}>
              <label>Etichetta</label>
              <LabelsPicker options={labels} value={p.label_ids} onChange={v => update("label_ids", v)} />
              <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
                Compare come pill <strong>sopra la foto</strong> nella card del catalogo (es. «Standard», «Trinciatrice»). Non è un filtro di ricerca. Puoi assegnarne più di una.
              </div>
            </div>
            <div>
              <label>Marchio</label>
              <select value={p.brand_id ?? ""} onChange={e => update("brand_id", e.target.value || null)}>
                <option value="">—</option>
                {brands.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </div>
            {/* Campo "Riepilogo card" (meta_short) rimosso dal form su richiesta
                committente (2026-06-04): non era reso sulla card pubblica e
                conteneva il codice prodotto dall'import. La colonna meta_short
                resta in DB (preservata: submit() ri-salva il payload da `p`) e
                continua ad alimentare la ricerca interna + il fallback meta
                description SEO. Per riattivarlo: ripristina questo input. */}
            <div className="full">
              <label>Descrizione (mostrata nel PDP)</label>
              <textarea rows={5} value={p.description ?? ""} onChange={e => update("description", e.target.value || null)} />
            </div>
          </div>
        </div>

        <div className="card">
          <h3 style={{ margin: "0 0 16px" }}>Specifiche tecniche</h3>
          <div className="form-grid">
            <div><label>Potenza (CV)</label><input type="number" value={p.power_cv ?? ""} onChange={e => update("power_cv", nullableInt(e.target.value))} /></div>
            <div><label>Anno</label><input type="number" value={p.year ?? ""} onChange={e => update("year", nullableInt(e.target.value))} /></div>
            <div><label>Ore (solo usato)</label><input type="number" value={p.hours ?? ""} onChange={e => update("hours", nullableInt(e.target.value))} /></div>
            {/* Rimossi dalla scheda su richiesta committente: Peso (kg), Tipo
                carburante, Capacità serbatoio (L). Le colonne DB (weight_kg,
                fuel_type, fuel_capacity_l) restano e i valori già presenti sono
                preservati (save() ri-salva il payload da `p`), ma non sono più
                editabili né mostrati. Non erano comunque resi sulla pagina
                pubblica. Per riattivarli: ripristina gli input qui. */}
          </div>
        </div>

        <div className="card">
          <h3 style={{ margin: "0 0 16px" }}>Descrizione tecnica</h3>
          <div className="muted" style={{ fontSize: 12, margin: "-8px 0 12px" }}>
            Paragrafo descrittivo libero (testo). Compare come prosa nella scheda prodotto.
            Puoi andare a capo per separare i paragrafi.
          </div>
          {/* features (text[]) riusato come paragrafo libero: le righe del
              testo ↔ elementi dell'array (join/split su "\n"). Il frontend
              (catalog.js initDetail) le rende come <p>. Testo vuoto → []. */}
          <textarea
            rows={6}
            value={(p.features || []).join("\n")}
            onChange={e => { const v = e.target.value; update("features", v ? v.split("\n") : []); }}
            placeholder="es. Trattore in ottime condizioni generali, motore 6 cilindri turbo da 240 CV, cabina premium climatizzata, trasmissione Vario a variazione continua…"
          />
        </div>

        <div className="card">
          <h3 style={{ margin: "0 0 16px" }}>Prezzo & disponibilità</h3>
          <div className="form-grid">
            <div>
              <label>Prezzo (€)</label>
              <input type="text" inputMode="decimal" defaultValue={p.price_cents != null ? (p.price_cents / 100).toString() : ""} onBlur={e => update("price_cents", priceCents(e.target.value))} placeholder="es. 38500" />
            </div>
            <div>
              <label>Etichetta prezzo (override)</label>
              <input type="text" value={p.price_label ?? ""} onChange={e => update("price_label", e.target.value || null)} placeholder="es. Su richiesta, Da € 62.500" />
            </div>
            <div>
              <label style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 0, textTransform: "none", letterSpacing: 0, color: "var(--ink)", fontSize: 14, fontWeight: 400, marginTop: 26 }}>
                <input type="checkbox" checked={p.vat_excluded} onChange={e => update("vat_excluded", e.target.checked)} style={{ width: "auto" }} />
                IVA esclusa
              </label>
            </div>
            <div>
              <label>Stato disponibilità</label>
              <select value={p.status} onChange={e => update("status", e.target.value as any)}>
                <option value="disponibile">Disponibile</option>
                <option value="riservato">Riservato</option>
                <option value="venduto">Venduto</option>
              </select>
            </div>
            <div>
              <label>Sede</label>
              <select value={p.location_id ?? ""} onChange={e => update("location_id", e.target.value || null)}>
                <option value="">—</option>
                {locations.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
            </div>
            <div>
              <label>Commerciale assegnato</label>
              <select value={p.assigned_person_id ?? ""} onChange={e => update("assigned_person_id", e.target.value || null)}>
                <option value="">—</option>
                {people.map(pe => <option key={pe.id} value={pe.id}>{pe.name}</option>)}
              </select>
            </div>
          </div>
        </div>

        {/* Riquadro "Tag visibile" (tag + tag_color) rimosso dal form su richiesta
            committente (2026-06-05). Scriveva su products.tag, che il catalogo
            rendeva come "Modello: X" — ma il modello è già nel titolo, quindi era
            ridondante; tag_color non era reso da nessuna parte (controllo morto).
            Per i badge promozionali colorati c'è "Bollini sulla foto" (sotto).
            Le colonne tag/tag_color restano in DB (preservate: submit() ri-salva
            il payload da `p`); tag continua ad alimentare search + JSON-LD mpn.
            Per riattivare: ripristina questo riquadro. */}

        <div className="card">
          <h3 style={{ margin: "0 0 4px" }}>Bollini sulla foto</h3>
          <p style={{ margin: "0 0 16px", color: "var(--c-gray-2, #666)", fontSize: ".9rem" }}>
            Tag visivi mostrati sopra la foto nel catalogo usato/nuovo (es. "Novità", "In Promozione", "Pronta Consegna", "Vetrina"). Sono solo informativi: <strong>non</strong> sono filtri di ricerca.
          </p>
          <FeaturesEditor value={p.badges} onChange={v => update("badges", v)} placeholder='es. Novità' />
        </div>

        <div className="card">
          <h3 style={{ margin: "0 0 16px" }}>Immagini</h3>
          {images.length > 0 && (
            <div className="image-grid" style={{ marginBottom: 16 }}>
              {images.map((img, i) => (
                <div key={img.id ?? img.storage_path} className="image-thumb">
                  <img src={publicAssetUrl("products", img.storage_path) ?? ""} alt={img.alt || ""} />
                  <button type="button" className="image-thumb__remove" onClick={() => removeImage(i)}>×</button>
                  <span className={`image-thumb__main badge ${img.is_main ? "badge--green" : "badge--gray"}`} onClick={() => setMain(i)} style={{ cursor: "pointer" }}>
                    {img.is_main ? "★ Principale" : "Imposta principale"}
                  </span>
                  <input type="text" value={img.alt ?? ""} placeholder="Testo alternativo (alt)"
                    title="Testo alternativo per accessibilità e SEO"
                    onChange={e => { const v = e.target.value; setImages(prev => prev.map((im, j) => j === i ? { ...im, alt: v || null } : im)); }}
                    style={{ width: "100%", marginTop: 6, fontSize: 11, padding: "4px 6px" }} />
                </div>
              ))}
            </div>
          )}
          <div style={{ display: "flex", gap: 8, alignItems: "stretch", flexWrap: "wrap" }}>
            <label htmlFor="upload" className={"dropzone" + (dragHover ? " dropzone--hover" : "")} style={{ flex: 1, minWidth: 240 }}
              onDragOver={e => { e.preventDefault(); setDragHover(true); }}
              onDragLeave={() => setDragHover(false)}
              onDrop={onDrop}>
              Trascina qui le immagini, oppure <u>clicca per scegliere</u>.
              <input id="upload" type="file" multiple accept="image/*" style={{ display: "none" }} onChange={(e: ChangeEvent<HTMLInputElement>) => e.target.files && uploadFiles(e.target.files)} />
            </label>
            <button type="button" className="ghost" onClick={() => setLibOpen(true)} style={{ alignSelf: "center" }}>📚 Aggiungi dalla libreria</button>
          </div>
          {libOpen && (
            <PickerDialog multiple defaultTag={p.condition}
              onClose={() => setLibOpen(false)}
              onPickMany={rows => addFromLibrary(rows)} />
          )}
        </div>

        <div className="card">
          <h3 style={{ margin: "0 0 16px" }}>Scheda tecnica / Brochure (PDF)</h3>
          <FilePicker value={p.brochure_path} onChange={v => update("brochure_path", v)} defaultTag="schede" />
          <div className="muted" style={{ fontSize: 12, marginTop: 8 }}>Se presente, sul sito appare un pulsante “Scarica scheda tecnica (PDF)” nella scheda prodotto.</div>
        </div>

        <div className="card">
          <h3 style={{ margin: "0 0 16px" }}>SEO (opzionale — di default si usano titolo/descrizione del prodotto)</h3>
          <div className="form-grid">
            <div className="full">
              <label>Meta title (override)</label>
              <input type="text" value={p.meta_title ?? ""} onChange={e => update("meta_title", e.target.value || null)} placeholder={p.title || "Lascia vuoto per usare il titolo del prodotto"} />
            </div>
            <div className="full">
              <label>Meta description (override)</label>
              <textarea rows={2} value={p.meta_description ?? ""} onChange={e => update("meta_description", e.target.value || null)} placeholder={p.description?.slice(0, 160) || "Lascia vuoto per usare la descrizione"} />
            </div>
            <div className="full">
              <label>Foto Open Graph (per condivisioni social)</label>
              <ImagePicker value={p.og_image} onChange={v => update("og_image", v)} defaultTag={p.condition} fallbackSrc={undefined} altPlaceholder="OG image" />
              <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>Lascia vuoto per usare la prima immagine prodotto.</div>
            </div>
          </div>
        </div>

        <div className="card">
          <h3 style={{ margin: "0 0 16px" }}>Prodotti correlati</h3>
          <div className="form-grid">
            <div className="full">
              <label>Come scegliere i correlati mostrati a fondo scheda</label>
              <select value={p.related_mode} onChange={e => update("related_mode", e.target.value as "auto" | "custom")}>
                <option value="auto">Automatici (per categoria)</option>
                <option value="custom">Personalizzati</option>
              </select>
              <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
                {p.related_mode === "auto"
                  ? "Vengono mostrati automaticamente fino a 3 prodotti pubblicati della stessa categoria."
                  : "Scegli manualmente i prodotti. Se ne selezioni meno di 3, gli altri vengono completati automaticamente per categoria."}
              </div>
            </div>
            {p.related_mode === "custom" && (
              <div className="full">
                <RelatedPicker value={p.related_product_ids} onChange={v => update("related_product_ids", v)} excludeId={id} />
              </div>
            )}
          </div>
        </div>

        <div className="card">
          <h3 style={{ margin: "0 0 16px" }}>Pubblicazione</h3>
          <div className="row" style={{ gap: 24 }}>
            <label style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 0, textTransform: "none", letterSpacing: 0, color: "var(--ink)", fontSize: 14, fontWeight: 400 }}>
              <input type="checkbox" checked={p.published} onChange={e => update("published", e.target.checked)} style={{ width: "auto" }} />
              Pubblicato (visibile sul sito)
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 0, textTransform: "none", letterSpacing: 0, color: "var(--ink)", fontSize: 14, fontWeight: 400 }}>
              <input type="checkbox" checked={p.featured} onChange={e => update("featured", e.target.checked)} style={{ width: "auto" }} />
              In evidenza (homepage / nuovo)
            </label>
          </div>
        </div>

        {!isNew && <ProductMarketsCard productId={id!} />}

        <div className="form-actions">
          <Link to="/products"><button type="button" className="ghost">Annulla</button></Link>
          <button type="submit" className="primary" disabled={saving}>{saving ? "Salvataggio…" : (isNew ? "Crea prodotto" : "Salva modifiche")}</button>
        </div>
      </form>
    </>
  );
}

// i18n Phase 5: per-market (per-locale) visibility + price overrides. Shown only
// on the DEFAULT locale (it's global config, not a translation) and only for an
// existing product. Each non-default enabled language gets: a "visible" toggle
// (hidden=!visible), an optional price label, and an optional price — both
// override the global product price for that market only. Saved immediately
// (upsert) — independent of the main product form's submit.
function ProductMarketsCard({ productId }: { productId: string }) {
  const { locales, defaultCode } = useLocale();
  const others = locales.filter(l => l.code !== defaultCode);
  const { rows, loading, save } = useProductLocaleSettings(productId);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  if (others.length === 0) return null;   // mono-lingual site → nothing to localize

  async function apply(locale: string, patch: any) {
    setBusy(locale); setErr(null);
    try { await save(locale, patch); }
    catch (e: any) { setErr(e?.message || String(e)); }
    finally { setBusy(null); }
  }

  return (
    <div className="card">
      <h3 style={{ margin: "0 0 4px" }}>🌍 Mercati e prezzi per lingua</h3>
      <p className="muted" style={{ fontSize: 13, margin: "0 0 12px" }}>
        Controlla in quali lingue/mercati questo prodotto è <b>visibile</b> e, se serve, un <b>prezzo diverso</b> per mercato.
        Vuoto = usa il prezzo globale del prodotto. È una <b>configurazione</b>, non una traduzione: vale per quel mercato a prescindere dal testo tradotto.
      </p>
      {err && <div className="notice notice--err" style={{ marginBottom: 8 }}>{err}</div>}
      {loading ? <div className="muted">Caricamento…</div> : (
        <table className="table">
          <thead><tr><th>Lingua</th><th style={{ width: 110 }}>Visibile</th><th>Etichetta prezzo</th><th style={{ width: 140 }}>Prezzo (€)</th></tr></thead>
          <tbody>
            {others.map(l => {
              const s = rows[l.code];
              const hidden = s?.hidden ?? false;
              return (
                <tr key={l.code}>
                  <td>{l.label} <code style={{ fontSize: 12 }}>{l.code.toUpperCase()}</code></td>
                  <td>
                    <label style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                      <input type="checkbox" checked={!hidden} disabled={busy === l.code}
                        onChange={e => apply(l.code, { hidden: !e.target.checked })} style={{ width: "auto" }} />
                      {hidden ? "Nascosto" : "Sì"}
                    </label>
                  </td>
                  <td>
                    <input type="text" defaultValue={s?.price_label ?? ""} placeholder="vuoto = prezzo globale"
                      disabled={busy === l.code}
                      onBlur={e => { const v = e.target.value.trim() || null; if (v !== (s?.price_label ?? null)) apply(l.code, { price_label: v }); }} />
                  </td>
                  <td>
                    <input type="text" inputMode="decimal" defaultValue={s?.price_cents != null ? (s.price_cents / 100).toString() : ""}
                      placeholder="—" disabled={busy === l.code}
                      onBlur={e => {
                        const raw = e.target.value.trim();
                        const cents = raw ? Math.round(parseFloat(raw.replace(",", ".")) * 100) : null;
                        const norm = cents != null && isNaN(cents) ? null : cents;
                        if (norm !== (s?.price_cents ?? null)) apply(l.code, { price_cents: norm });
                      }} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
}

// Multi-select etichette (0022 M2M). Chip list dei selezionati + tendina per
// aggiungere quelli non ancora scelti. L'anagrafica si gestisce in
// "Marchi & Categorie"; qui si associano solo al prodotto.
function LabelsPicker({ options, value, onChange }: { options: Option[]; value: string[]; onChange: (v: string[]) => void }) {
  const byId = new Map(options.map(o => [o.id, o.name]));
  const available = options.filter(o => !value.includes(o.id));
  return (
    <>
      {value.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
          {value.map(idv => (
            <span key={idv} style={{ background: "var(--surface)", padding: "6px 10px", borderRadius: 6, display: "inline-flex", alignItems: "center", gap: 8 }}>
              {byId.get(idv) ?? "(etichetta rimossa)"}
              <button type="button" className="ghost" style={{ padding: "0 4px", border: 0 }} onClick={() => onChange(value.filter(v => v !== idv))}>×</button>
            </span>
          ))}
        </div>
      )}
      {available.length > 0 ? (
        <select value="" onChange={e => { if (e.target.value) onChange([...value, e.target.value]); }}>
          <option value="">+ Aggiungi etichetta…</option>
          {available.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
        </select>
      ) : (
        <div className="muted" style={{ fontSize: 13 }}>Tutte le etichette disponibili sono già assegnate.</div>
      )}
    </>
  );
}

function FeaturesEditor({ value, onChange, placeholder }: { value: string[]; onChange: (v: string[]) => void; placeholder?: string }) {
  const [text, setText] = useState("");
  function add() {
    if (!text.trim()) return;
    onChange([...value, text.trim()]); setText("");
  }
  return (
    <>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
        {value.map((f, i) => (
          <span key={i} style={{ background: "var(--surface)", padding: "6px 10px", borderRadius: 6, display: "inline-flex", alignItems: "center", gap: 8 }}>
            {f}
            <button type="button" className="ghost" style={{ padding: "0 4px", border: 0 }} onClick={() => onChange(value.filter((_, j) => j !== i))}>×</button>
          </span>
        ))}
      </div>
      <div className="row">
        <input type="text" value={text} onChange={e => setText(e.target.value)} placeholder={placeholder ?? "es. Cabina premium con climatizzatore"} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); add(); } }} />
        <button type="button" onClick={add}>Aggiungi</button>
      </div>
    </>
  );
}

// Typeahead per la modalità "Personalizzati". L'ORDINE dell'array = l'ordine
// mostrato sul sito (catalog.js initDetail rispetta related_product_ids), da cui
// le frecce ↑/↓. Nessuna FK lato DB: i correlati cancellati/depubblicati
// vengono filtrati dal sito (published=true) — qui restano visibili finché
// l'admin non li toglie, ma il titolo non risolto degrada a "(non trovato)".
function RelatedPicker({ value, onChange, excludeId }: { value: string[]; onChange: (v: string[]) => void; excludeId?: string }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<{ id: string; title: string }[]>([]);
  const [titles, setTitles] = useState<Record<string, string>>({});
  const [open, setOpen] = useState(false);

  // Risolve id selezionati → titoli per le chip (ordine preservato da `value`).
  // `titles` volutamente fuori dalle deps: si aggiorna solo per i mancanti.
  useEffect(() => {
    const missing = value.filter(v => !(v in titles));
    if (!missing.length) return;
    sb.from("products").select("id,title").in("id", missing).then(({ data }) => {
      if (!data) return;
      setTitles(prev => {
        const n = { ...prev };
        (data as { id: string; title: string }[]).forEach(r => { n[r.id] = r.title; });
        return n;
      });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  // Ricerca debounced (≥2 caratteri), esclude se stesso e i già selezionati.
  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) { setResults([]); setOpen(false); return; }
    const t = setTimeout(() => {
      let query = sb.from("products").select("id,title").ilike("title", `%${term}%`).limit(10);
      if (excludeId) query = query.neq("id", excludeId);
      query.then(({ data }) => {
        const sel = new Set(value);
        setResults(((data ?? []) as { id: string; title: string }[]).filter(r => !sel.has(r.id)));
        setOpen(true);
      });
    }, 250);
    return () => clearTimeout(t);
  }, [q, value, excludeId]);

  function add(r: { id: string; title: string }) {
    if (value.includes(r.id)) return;
    setTitles(prev => ({ ...prev, [r.id]: r.title }));
    onChange([...value, r.id]);
    setQ(""); setResults([]); setOpen(false);
  }
  function move(idx: number, dir: -1 | 1) {
    const j = idx + dir;
    if (j < 0 || j >= value.length) return;
    const next = value.slice();
    [next[idx], next[j]] = [next[j], next[idx]];
    onChange(next);
  }

  return (
    <>
      <label>Prodotti correlati selezionati</label>
      <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 12 }}>
        {value.length === 0 && (
          <span className="muted" style={{ fontSize: 13 }}>
            Nessun prodotto selezionato — verranno usati automatici per categoria.
          </span>
        )}
        {value.map((vid, i) => (
          <span key={vid} style={{ background: "var(--surface)", padding: "6px 10px", borderRadius: 6, display: "flex", alignItems: "center", gap: 8, justifyContent: "space-between" }}>
            <span>{i + 1}. {titles[vid] ?? "…"}</span>
            <span style={{ display: "inline-flex", gap: 4 }}>
              <button type="button" className="ghost" style={{ padding: "0 6px", border: 0 }} disabled={i === 0} onClick={() => move(i, -1)} title="Sposta su">↑</button>
              <button type="button" className="ghost" style={{ padding: "0 6px", border: 0 }} disabled={i === value.length - 1} onClick={() => move(i, 1)} title="Sposta giù">↓</button>
              <button type="button" className="ghost" style={{ padding: "0 6px", border: 0 }} onClick={() => onChange(value.filter(x => x !== vid))} title="Rimuovi">×</button>
            </span>
          </span>
        ))}
      </div>
      <div style={{ position: "relative" }}>
        <input
          type="text" value={q}
          onChange={e => setQ(e.target.value)}
          onFocus={() => { if (results.length) setOpen(true); }}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          placeholder="Cerca e aggiungi prodotti correlati…"
        />
        {open && results.length > 0 && (
          <div style={{ position: "absolute", zIndex: 10, top: "100%", left: 0, right: 0, background: "#fff", border: "1px solid var(--border, #ddd)", borderRadius: 6, marginTop: 4, maxHeight: 240, overflowY: "auto", boxShadow: "0 4px 12px rgba(0,0,0,.08)" }}>
            {results.map(r => (
              <button
                type="button" key={r.id}
                onMouseDown={e => { e.preventDefault(); add(r); }}
                style={{ display: "block", width: "100%", textAlign: "left", padding: "8px 10px", border: 0, background: "transparent", cursor: "pointer" }}
              >
                {r.title}
              </button>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
