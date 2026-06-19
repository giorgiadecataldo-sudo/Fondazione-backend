import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useNavigate, useParams, useLocation } from "react-router-dom";
import { sb } from "../lib/supabase";
import { useToast } from "../lib/toast";
import { getEntitySchema, type EntityType } from "./entitySchemas";
import { sectionHeadingLabel } from "../lib/sectionLabel";
import { FieldRenderer, normalizeHrefsDeep, type Body } from "../components/FieldRenderer";
import type { FieldDef } from "./pageSchemas";
import ImagePicker from "../components/ImagePicker";
import PersonPicker, { type ContactManual } from "../components/PersonPicker";
import { ensureItemIds } from "../lib/ids";
import { notifyPublish } from "../lib/createEntity";
import { useUnsavedGuard } from "../hooks/useUnsavedGuard";

// Form sezionato data-driven per le entità "corso-like" (Corso / Programma /
// Servizio Impresa). Itera FieldRenderer sul base-schema fisso del tipo
// (entitySchemas.ts) + sulla sezione "Campi dell'area" generata dallo schema
// custom dell'area scelta (categories.field_schema). Pattern di salvataggio
// allineato a PageEditor: colonne via update/insert; data_json per-chiave via
// la RPC anti-clobber products_set_data_key; notifyPublish per il rebuild.
//
// Macro bloccata dalla rotta (prop macroSlug, vedi App.tsx); l'area (subcategory)
// la sceglie il cliente fra le sole figlie della macro.
//
// DIPENDENZE DB (migrazioni Fase 0, repo backend_sites): products.entity_type,
// products.data_json, RPC products_set_data_key, categories.field_schema.

interface AreaOpt { id: string; name: string; url_segment: string | null; parent_id: string | null; field_schema: FieldDef[] | null; }
interface MacroOpt { id: string; name: string; url_segment: string | null; }

interface MetaState {
  slug: string;
  title: string;
  code: string | null;
  category_id: string | null;       // macro (L1) — bloccato dal prop macroSlug
  subcategory_id: string | null;    // area tematica (L2) — scelta dal cliente
  status: "draft" | "scheduled" | "published";
  published: boolean;
  featured: boolean;
  contact_person_id: string | null;
  meta_title: string | null;
  meta_description: string | null;
  og_image: string | null;
}

const emptyMeta: MetaState = {
  slug: "", title: "", code: null,
  category_id: null, subcategory_id: null,
  status: "draft", published: false, featured: false,
  contact_person_id: null,
  meta_title: null, meta_description: null, og_image: null,
};

interface Props { macroSlug?: string; entityType?: EntityType; }

export default function CourseForm({ macroSlug: propMacroSlug, entityType: entityTypeProp = "course" }: Props) {
  const toast = useToast();
  const { id } = useParams();
  const { pathname } = useLocation();
  const isNew = !id;
  const nav = useNavigate();

  // In /new il tipo arriva dal prop (rotta); in /:id si sovrascrive con quello
  // della riga caricata (una rotta di edit non sa a priori il tipo).
  const [entityType, setEntityType] = useState<EntityType>(entityTypeProp);
  const schema = useMemo(() => getEntitySchema(entityType), [entityType]);
  const needsMacro = entityType === "course" || entityType === "program";

  const [m, setM] = useState<MetaState>(emptyMeta);
  const [body, setBody] = useState<Body>({});       // products.data_json
  const [orig, setOrig] = useState<Body>({});       // snapshot per il diff anti-clobber
  const [origMeta, setOrigMeta] = useState<string>("");
  const [macro, setMacro] = useState<MacroOpt | null>(null);
  const [areas, setAreas] = useState<AreaOpt[]>([]);
  const [productId, setProductId] = useState<string | null>(null);
  const [loading, setLoading] = useState(!isNew);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 1. Risolvi la macro dal prop (/new) — serve l'id per category_id + filtro aree.
  useEffect(() => {
    if (!propMacroSlug) return;
    sb.from("categories").select("id, name, url_segment").eq("url_segment", propMacroSlug).maybeSingle()
      .then(({ data }: any) => {
        if (data) { setMacro(data as MacroOpt); setM(prev => ({ ...prev, category_id: data.id })); }
      });
  }, [propMacroSlug]);

  // 2. Aree (L2) figlie della macro — col loro schema custom (field_schema).
  useEffect(() => {
    if (!macro) return;
    sb.from("categories").select("id, name, url_segment, parent_id, field_schema").eq("parent_id", macro.id).order("sort_order")
      .then(({ data }: any) => setAreas((data ?? []) as AreaOpt[]));
  }, [macro]);

  // 3. /:id → carica l'entità esistente (colonne + data_json).
  useEffect(() => {
    if (isNew) return;
    sb.from("products")
      .select(`
        id, slug, title, code, status, published, featured,
        category_id, subcategory_id, entity_type, data_json, contact_person_id,
        meta_title, meta_description, og_image,
        macro:categories!products_category_id_fkey(id, name, url_segment)
      `)
      .eq("id", id!).single()
      .then(({ data, error }: any) => {
        if (error) { setError(error.message); setLoading(false); return; }
        const { macro: mc, data_json, entity_type, ...rest } = data;
        setEntityType((entity_type as EntityType) || entityTypeProp);
        setM({ ...emptyMeta, ...rest });
        const bj: Body = data_json || {};
        setBody(bj); setOrig(bj);
        setOrigMeta(JSON.stringify(metaSnapshot({ ...emptyMeta, ...rest })));
        if (mc) setMacro(mc);
        setLoading(false);
      });
  }, [id, isNew]);

  function metaSnapshot(x: MetaState) {
    return { slug: x.slug, title: x.title, code: x.code, subcategory_id: x.subcategory_id,
      status: x.status, published: x.published, featured: x.featured, contact_person_id: x.contact_person_id,
      meta_title: x.meta_title, meta_description: x.meta_description, og_image: x.og_image };
  }

  function update<K extends keyof MetaState>(key: K, value: MetaState[K]) {
    setM(prev => ({ ...prev, [key]: value }));
  }
  function setField(key: string, value: any) {
    setBody(prev => ({ ...prev, [key]: value }));
  }

  // ── Campi custom dell'area scelta ──────────────────────────────────────────
  const customSchema: FieldDef[] = useMemo(() => {
    const a = areas.find(a => a.id === m.subcategory_id);
    return Array.isArray(a?.field_schema) ? a!.field_schema! : [];
  }, [areas, m.subcategory_id]);

  // Valori custom dell'entità: data_json.custom_fields = [{key,label,value}].
  const customValues: Record<string, any> = useMemo(() => {
    const arr = Array.isArray(body.custom_fields) ? body.custom_fields : [];
    const out: Record<string, any> = {};
    arr.forEach((it: any) => { if (it && it.key != null) out[it.key] = it.value; });
    return out;
  }, [body.custom_fields]);

  function setCustom(key: string, label: string, value: any) {
    setBody(prev => {
      const arr = Array.isArray(prev.custom_fields) ? [...prev.custom_fields] : [];
      const i = arr.findIndex((it: any) => it && it.key === key);
      if (i >= 0) arr[i] = { ...arr[i], label, value };
      else arr.push({ key, label, value });
      return { ...prev, custom_fields: arr };
    });
  }

  // Referenti — uno o più, mostrati in fondo alla pagina pubblica («Per
  // informazioni»). Da rubrica (people) o manuali. In data_json.referenti.
  const referenti: Array<{ person_id?: string | null; manual?: ContactManual | null }> =
    Array.isArray(body.referenti) ? body.referenti : [];
  function setRef(i: number, patch: Partial<{ person_id: string | null; manual: ContactManual | null }>) {
    setBody(prev => {
      const arr = Array.isArray(prev.referenti) ? [...prev.referenti] : [];
      arr[i] = { ...arr[i], ...patch };
      return { ...prev, referenti: arr };
    });
  }
  function addRef() {
    setBody(prev => ({ ...prev, referenti: [...(Array.isArray(prev.referenti) ? prev.referenti : []), { person_id: null, manual: null }] }));
  }
  function removeRef(i: number) {
    setBody(prev => ({ ...prev, referenti: (Array.isArray(prev.referenti) ? prev.referenti : []).filter((_, j) => j !== i) }));
  }

  // Valori legati a chiavi non più presenti nello schema dell'area corrente
  // (es. dopo un cambio area): restano in data_json ma non si rendono, e al
  // salvataggio vengono potati (con conferma).
  const orphanCustom: any[] = useMemo(() => {
    const arr = Array.isArray(body.custom_fields) ? body.custom_fields : [];
    const keep = new Set(customSchema.map(f => f.key));
    return arr.filter((it: any) => it && it.key != null && !keep.has(it.key)
      && it.value != null && it.value !== "");
  }, [body.custom_fields, customSchema]);

  const dirty = useMemo(() => {
    if (loading) return false;
    if (JSON.stringify(body) !== JSON.stringify(orig)) return true;
    if (JSON.stringify(metaSnapshot(m)) !== origMeta) return true;
    return false;
  }, [loading, body, orig, m, origMeta]);
  useUnsavedGuard(dirty);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (needsMacro && !m.category_id) { setError("Macro non risolta — riapri il form da una voce della sidebar."); return; }
    if (orphanCustom.length && !confirm(
      `${orphanCustom.length} campo/i compilati non appartengono più all'area scelta e verranno rimossi al salvataggio. Continuare?`)) return;
    setSaving(true); setError(null);
    try {
      // data_json: link-hygiene + _id stabili sulle liste; poi pota i custom_fields
      // alle sole chiavi dello schema dell'area corrente (preservando i valori).
      const outBody: Body = normalizeHrefsDeep(body);
      for (const sec of schema.sections) for (const f of sec.fields) {
        if (f.kind === "list" && Array.isArray(outBody[f.key])) outBody[f.key] = ensureItemIds(outBody[f.key]);
      }
      outBody.custom_fields = customSchema.map(f => ({
        key: f.key, label: f.label, value: customValues[f.key] ?? "",
      }));

      const colPayload = {
        entity_type: entityType,
        slug: m.slug.trim(),
        title: m.title.trim(),
        code: m.code,
        category_id: m.category_id,
        subcategory_id: m.subcategory_id,
        status: m.status,
        published: m.published,
        featured: m.featured,
        contact_person_id: m.contact_person_id,
        meta_title: m.meta_title || null,
        meta_description: m.meta_description || null,
        og_image: m.og_image || null,
      };

      if (isNew || !productId) {
        const { data, error } = await sb.from("products")
          .insert({ ...colPayload, data_json: outBody }).select("id").single();
        if (error) throw error;
        setProductId(data.id);
        setBody(outBody); setOrig({ ...outBody });
        setOrigMeta(JSON.stringify(metaSnapshot(m)));
        notifyPublish();
        toast.success(`${schema.label} creato.`);
        const listBase = pathname.replace(/\/new\/?$/, "");
        nav(`${listBase}/${data.id}`);
      } else {
        const { error: ue } = await sb.from("products").update(colPayload).eq("id", productId);
        if (ue) throw ue;
        // data_json per-chiave via RPC anti-clobber (non distrugge chiavi non
        // caricate dal form: media-seed, blocchi di un altro schema, editor concorrente).
        const keys = new Set([...Object.keys(orig), ...Object.keys(outBody)]);
        for (const k of keys) {
          const nv = outBody[k], ov = orig[k];
          if (JSON.stringify(nv) === JSON.stringify(ov)) continue;
          const { error } = await sb.rpc("products_set_data_key", {
            p_id: productId, p_key: k,
            p_value: (nv === "" || nv == null) ? null : nv,
          });
          if (error) throw error;
        }
        setBody(outBody); setOrig({ ...outBody });
        setOrigMeta(JSON.stringify(metaSnapshot(m)));
        notifyPublish();
        toast.success(`${schema.label} aggiornato.`);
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
          <h1>{isNew ? `Nuovo ${schema.label.toLowerCase()}` : (m.title || schema.label)}</h1>
          {macro && (
            <p className="sub">{schema.emoji} {schema.label} · Macro: <b>{macro.name}</b>
              <span className="muted"> · /{macro.url_segment}/</span></p>
          )}
        </div>
        <div>
          <button type="submit" className="primary" disabled={saving}>
            {saving ? "Salvataggio…" : (isNew ? `Crea ${schema.label.toLowerCase()}` : "Salva")}
          </button>
        </div>
      </div>

      {error && <div className="notice notice--err" style={{ marginBottom: 16 }}>{error}</div>}

      <input type="hidden" value={m.category_id ?? ""} />

      {/* ── Anagrafica (colonne products) ── */}
      <div className="card" style={{ marginBottom: 16 }}>
        <div className="row" style={{ gap: 16, flexWrap: "wrap" }}>
          <div style={{ flex: "2 1 360px" }}>
            <label>Titolo *</label>
            <input type="text" required value={m.title} onChange={e => update("title", e.target.value)}
              placeholder="Es. Panettiere, Pasticcere, Gelatiere" />
          </div>
          <div style={{ flex: "1 1 220px" }}>
            <label>Slug URL *</label>
            <input type="text" required value={m.slug} onChange={e => update("slug", e.target.value)}
              placeholder="panettiere-pasticcere-gelatiere" />
            <small className="muted">URL: /{macro?.url_segment}/&lt;area&gt;/{m.slug || "<slug>"}/</small>
          </div>
          <div style={{ flex: "1 1 160px" }}>
            <label>Codice</label>
            <input type="text" value={m.code ?? ""} onChange={e => update("code", e.target.value || null)} placeholder="PPG01" />
          </div>
        </div>

        <div className="row" style={{ gap: 16, flexWrap: "wrap", marginTop: 16 }}>
          <div style={{ flex: "1 1 240px" }}>
            <label>Area tematica{entityType === "course" ? " *" : ""}</label>
            <select required={entityType === "course"} value={m.subcategory_id ?? ""} onChange={e => update("subcategory_id", e.target.value || null)}>
              <option value="">{entityType === "course" ? "— scegli l'area —" : "— nessuna —"}</option>
              {areas.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
            <small className="muted">{areas.length ? `Solo aree dentro ${macro?.name ?? "questa macro"}.` : "Nessuna area definita per questa sezione."}</small>
          </div>
          <div style={{ flex: "1 1 160px" }}>
            <label>Stato</label>
            <select value={m.status} onChange={e => update("status", e.target.value as MetaState["status"])}>
              <option value="draft">Bozza</option>
              <option value="scheduled">Programmato</option>
              <option value="published">Pubblicato</option>
            </select>
          </div>
          <div style={{ alignSelf: "flex-end", paddingBottom: 4 }}>
            <label style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 0, textTransform: "none", letterSpacing: 0, color: "var(--ink)", fontSize: 14, fontWeight: 400 }}>
              <input type="checkbox" checked={m.published} onChange={e => update("published", e.target.checked)} style={{ width: "auto" }} />
              Visibile sul sito (published)
            </label>
          </div>
          <div style={{ alignSelf: "flex-end", paddingBottom: 4 }}>
            <label style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 0, textTransform: "none", letterSpacing: 0, color: "var(--ink)", fontSize: 14, fontWeight: 400 }}>
              <input type="checkbox" checked={m.featured} onChange={e => update("featured", e.target.checked)} style={{ width: "auto" }} />
              In evidenza
            </label>
          </div>
        </div>
      </div>

      {/* ── Sezioni base del tipo (data_json) ── */}
      {schema.sections.map((section, si) => {
        // Banda a heading singolo → la testata mostra «H{liv} · testo»; la label
        // del campo-heading è ridondante e viene nascosta (LL-79 / hideLabel).
        const soloHeadingKey = section.headings && section.headings.length === 1 ? section.headings[0].key : null;
        return (
          <div className="card" key={si}>
            <h3 style={{ margin: "0 0 16px" }}>{sectionHeadingLabel(section, body)}</h3>
            {section.fields.map(field => (
              <FieldRenderer key={field.key} field={field} value={body[field.key]}
                onChange={v => setField(field.key, v)} pageSlug={m.slug || undefined}
                hideLabel={field.key === soloHeadingKey} />
            ))}
          </div>
        );
      })}

      {/* ── Campi dell'area (schema custom configurato dal cliente) ── */}
      {m.subcategory_id && (
        <div className="card" style={{ borderLeft: "3px solid var(--accent, #1D4FBE)" }}>
          <h3 style={{ margin: "0 0 4px" }}>
            Informazioni specifiche · {areas.find(a => a.id === m.subcategory_id)?.name ?? "Area"}
          </h3>
          {customSchema.length === 0 ? (
            <p className="muted" style={{ fontSize: 13, margin: "4px 0 0" }}>
              Quest'area non ha ancora campi personalizzati. Aggiungili in
              <b> Aree tematiche</b> → questa area → «Campi di questa area».
            </p>
          ) : (
            <>
              <p className="muted" style={{ fontSize: 12, margin: "4px 0 16px" }}>
                Campi definiti per l'area. Si configurano in «Aree tematiche».
              </p>
              {customSchema.map(field => (
                <FieldRenderer key={field.key} field={field} value={customValues[field.key]}
                  onChange={v => setCustom(field.key, field.label, v)} pageSlug={m.slug || undefined} />
              ))}
            </>
          )}
          {orphanCustom.length > 0 && (
            <div className="notice notice--warn" style={{ marginTop: 12, fontSize: 13 }}>
              ⚠ {orphanCustom.length} campo/i compilati (<i>{orphanCustom.map((o: any) => o.label || o.key).join(", ")}</i>)
              non appartengono più a quest'area: verranno <b>rimossi al salvataggio</b>.
            </div>
          )}
        </div>
      )}

      {/* ── Referenti «Per informazioni» — uno o più, su TUTTE le pagine corso ── */}
      <div className="card">
        <h3 style={{ margin: "0 0 4px" }}>Referenti — Per informazioni</h3>
        <p className="muted" style={{ fontSize: 12, margin: "0 0 12px" }}>
          Mostrati in fondo alla pagina pubblica. Aggiungine uno o più, dalla rubrica
          (Impostazioni → Sedi &amp; Persone) o a mano.
        </p>
        {referenti.length === 0 && (
          <p className="muted" style={{ fontSize: 13 }}>Nessun referente. Aggiungine uno qui sotto.</p>
        )}
        {referenti.map((r, i) => (
          <div key={i} style={{ borderTop: i ? "1px solid var(--line-soft)" : undefined, paddingTop: i ? 14 : 0, marginTop: i ? 14 : 0 }}>
            <div className="muted" style={{ fontSize: 12, marginBottom: 6 }}>Referente #{i + 1}</div>
            <PersonPicker
              personId={r.person_id ?? null}
              manual={r.manual ?? null}
              onChangePerson={pid => setRef(i, { person_id: pid })}
              onChangeManual={mm => setRef(i, { manual: mm })}
            />
            <button type="button" className="ghost" style={{ marginTop: 6, color: "var(--danger)" }} onClick={() => removeRef(i)}>Rimuovi referente</button>
          </div>
        ))}
        <button type="button" onClick={addRef} style={{ marginTop: 12 }}>+ Aggiungi referente</button>
      </div>

      {/* ── SEO (override opzionali) ── */}
      <div className="card">
        <h3 style={{ margin: "0 0 4px" }}>🔍 SEO (avanzato)</h3>
        <p className="muted" style={{ fontSize: 12, margin: "0 0 12px" }}>Override opzionali; vuoto = derivati da titolo/intro.</p>
        <label>Meta title</label>
        <input type="text" value={m.meta_title ?? ""} onChange={e => update("meta_title", e.target.value || null)} />
        <label style={{ marginTop: 12 }}>Meta description</label>
        <textarea rows={3} value={m.meta_description ?? ""} onChange={e => update("meta_description", e.target.value || null)} />
        <label style={{ marginTop: 12 }}>OG image (override)</label>
        <ImagePicker value={m.og_image} onChange={p => update("og_image", p)} defaultTag={m.slug || undefined} altPlaceholder="OG image" />
      </div>

      <div className="form-actions">
        <button type="submit" className="primary" disabled={saving}>{saving ? "Salvataggio…" : (isNew ? `Crea ${schema.label.toLowerCase()}` : "Salva")}</button>
      </div>
    </form>
  );
}
