import { useEffect, useState } from "react";
import { sb } from "../lib/supabase";
import { useToast } from "../lib/toast";
import { useLocale } from "../lib/locale";
import ImagePicker from "../components/ImagePicker";
import EntityTranslationPanel from "../components/EntityTranslationPanel";
import { useSiteUrl, ViewOnSite } from "../lib/siteUrl";

// "Marchi" — pagine VETRINA dei marchi (public.brand_pages, migration 0041).
// DISACCOPPIATE dai filtri del catalogo (quelli vivono in "Filtri" /taxonomy su
// public.brands): si possono avere più pagine marchio che filtri, o viceversa.
// Ogni riga genera /marchi/<slug>/ (build.py) ed è idratata a runtime da
// catalog.js initBrandDetail sugli hook data-brand-*. body_json usa le stesse
// chiavi piatte che build.py bake-a e catalog.js applica.

interface BrandPage {
  id: string;
  slug: string;
  name: string;
  logo_path?: string | null;
  sort_order: number;
  is_published: boolean;
  body_json: Record<string, any>;
}

// Le liste (gamma_items/outro/why) sono array di item {_id,text} (i18n: ogni item
// porta un id stabile così la traduzione lo segue a reorder/insert). RETRO-COMPAT:
// le righe legacy sono stringhe → le leggiamo come {text}. In editor le mostriamo
// come textarea "una riga = un elemento". `_id` viene assegnato al salvataggio.
import { cryptoId } from "../lib/ids";
const itemText = (x: any): string => (x && typeof x === "object") ? (x.text ?? "") : String(x ?? "");
const arrToLines = (v: any): string => (Array.isArray(v) ? v.map(itemText).join("\n") : "");
// Mantiene gli _id esistenti per riga (match per testo) così editare una riga non
// orfanizza le altre traduzioni. Nuove righe → nessun _id (assegnato a save()).
function linesToItems(s: string, prev: any): { _id?: string; text: string }[] {
  const prevArr: any[] = Array.isArray(prev) ? prev : [];
  const used = new Set<number>();
  return (s || "").split("\n").map(x => x.trim()).filter(Boolean).map(text => {
    const i = prevArr.findIndex((p, idx) => !used.has(idx) && itemText(p) === text);
    if (i >= 0) { used.add(i); const p = prevArr[i]; return (p && typeof p === "object" && p._id) ? { _id: p._id, text } : { text }; }
    return { text };
  });
}

export default function BrandPages() {
  const toast = useToast();
  const { isDefault } = useLocale();
  const [rows, setRows] = useState<BrandPage[] | null>(null);
  const [editing, setEditing] = useState<BrandPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  async function load() {
    const { data, error } = await sb
      .from("brand_pages")
      .select("id,slug,name,logo_path,sort_order,is_published,body_json")
      .order("sort_order").order("name");
    if (error) setError(error.message);
    else setRows((data ?? []).map(r => ({ ...r, body_json: r.body_json || {} })) as BrandPage[]);
  }
  useEffect(() => { load(); }, []);

  function blank(): BrandPage {
    return {
      id: "", slug: "", name: "", logo_path: null,
      sort_order: ((rows?.length ?? 0) + 1) * 10, is_published: true, body_json: {},
    };
  }

  async function save() {
    if (!editing || !editing.name.trim()) { toast.error("Il nome è obbligatorio."); return; }
    // i18n: normalizza le liste a item {_id,text} e assegna _id mancanti (incl.
    // migrazione delle righe legacy stringa) così le traduzioni hanno una chiave
    // stabile <listkey>.<_id>.text. Idempotente.
    const bj: Record<string, any> = { ...(editing.body_json || {}) };
    for (const k of ["gamma_items", "outro", "why"]) {
      if (Array.isArray(bj[k])) bj[k] = bj[k].map((x: any) => {
        const text = itemText(x);
        const id = (x && typeof x === "object" && x._id) ? x._id : cryptoId();
        return { _id: id, text };
      });
    }
    const payload: any = {
      name: editing.name.trim(),
      slug: editing.slug.trim() || undefined,   // trigger fill_slug_from_name se vuoto
      logo_path: editing.logo_path || null,
      sort_order: editing.sort_order ?? 0,
      is_published: editing.is_published,
      body_json: bj,
    };
    const { error } = editing.id
      ? await sb.from("brand_pages").update(payload).eq("id", editing.id)
      : await sb.from("brand_pages").insert(payload);
    if (error) { toast.error(error.message); return; }
    setEditing(null); load();
  }
  async function remove(id: string) {
    if (!confirm("Eliminare questa pagina marchio? (il filtro catalogo NON è interessato)")) return;
    const { error } = await sb.from("brand_pages").delete().eq("id", id);
    if (error) toast.error(error.message); else load();
  }

  // Setter helper per una chiave di body_json.
  function setBody(key: string, value: any) {
    if (!editing) return;
    setEditing({ ...editing, body_json: { ...editing.body_json, [key]: value } });
  }

  const q = search.trim().toLowerCase();
  const filtered = (rows ?? []).filter(r => !q || r.name.toLowerCase().includes(q) || r.slug.includes(q));

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Marchi</h1>
          <p className="sub">
            Pagine vetrina dei marchi (una pagina <code>/marchi/&lt;slug&gt;/</code> per riga).
            Indipendenti dai filtri del catalogo, che si gestiscono in <b>Filtri</b>.
          </p>
        </div>
        {isDefault && (
          <button className="primary" onClick={() => setEditing(blank())}>+ Nuova pagina marchio</button>
        )}
      </div>

      {error && <div className="notice notice--err">{error}</div>}

      {editing && isDefault && (
        <BrandPageEditor editing={editing} setEditing={setEditing} setBody={setBody} onSave={save} onCancel={() => setEditing(null)} />
      )}

      {editing && !isDefault && (
        <div className="card" style={{ marginBottom: 20 }}>
          <div className="row" style={{ justifyContent: "space-between", marginBottom: 12 }}>
            <h3 style={{ margin: 0 }}>🈯 {editing.name} — traduzione</h3>
            <button className="ghost" onClick={() => setEditing(null)}>Chiudi</button>
          </div>
          <EntityTranslationPanel
            entity="brand_pages"
            /* entity_id = SLUG: il sito legge le traduzioni per slug
               (catalog.js overlayBrandTranslations: entity_id=eq.<slug>), quindi
               l'admin DEVE scrivere per slug. Scrivere per uuid (vecchio bug)
               significava che le traduzioni marchio non comparivano mai sul sito. */
            entityId={editing.slug}
            fields={[
              { key: "name", label: "Nome marchio", kind: "text", source: editing.name },
              { key: "intro", label: "Introduzione", kind: "textarea", rows: 4, source: editing.body_json.intro },
              { key: "gamma_intro", label: "Frase prima dell'elenco gamma", kind: "text", source: editing.body_json.gamma_intro },
              // Liste con id stabile: chiave "<listkey>.<_id>.text" (le righe senza
              // _id sono legacy → vanno prima ri-salvate sull'originale per tradurle).
              ...["gamma_items", "outro", "why"].flatMap(listKey => {
                const arr = Array.isArray(editing.body_json[listKey]) ? editing.body_json[listKey] : [];
                const labels: Record<string, string> = { gamma_items: "Gamma", outro: "Paragrafo gamma", why: "Motivo" };
                return arr
                  .filter((it: any) => it && typeof it === "object" && it._id)
                  .map((it: any, i: number) => ({
                    key: `${listKey}.${it._id}.text`,
                    label: `${labels[listKey]} #${i + 1}`,
                    kind: (listKey === "gamma_items" ? "text" : "textarea") as "text" | "textarea",
                    rows: 2, source: it.text,
                  }));
              }),
              { key: "why_closing", label: "Frase di chiusura (in grassetto)", kind: "text", source: editing.body_json.why_closing },
              { key: "contact_title", label: "Titolo del form di contatto", kind: "text", source: editing.body_json.contact_title },
            ]}
          />
        </div>
      )}

      <div className="card">
        <input
          type="text"
          placeholder="🔍 Cerca marchio…"
          value={search}
          onChange={e => setSearch(e.target.value)}
          style={{ width: "100%", marginBottom: 12 }}
        />
        <table className="table">
          <thead><tr><th style={{ width: 56 }}>Logo</th><th>Nome</th><th>Slug</th><th>Stato</th><th></th></tr></thead>
          <tbody>
            {filtered.map(r => (
              <tr key={r.id}>
                <td>{r.logo_path ? <span title={r.logo_path}>🖼️</span> : <span className="muted">—</span>}</td>
                <td><b>{r.name}</b>{r.body_json && r.body_json.why ? <span className="muted" style={{ marginLeft: 6, fontSize: 11 }}>✦ testo completo</span> : null}</td>
                <td className="muted">{r.slug}</td>
                <td>{r.is_published ? "Pubblicata" : <span className="muted">Bozza</span>}</td>
                <td className="actions">
                  <button type="button" className="linklike" onClick={() => setEditing(r)}>{isDefault ? "Modifica" : "Traduci"}</button>
                  {isDefault && <>{" · "}<button type="button" className="linklike danger" onClick={() => remove(r.id)} style={{ color: "var(--danger)" }}>Elimina</button></>}
                </td>
              </tr>
            ))}
            {filtered.length === 0 && <tr><td colSpan={5} className="muted">Nessuna pagina marchio.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}

function BrandPageEditor({
  editing, setEditing, setBody, onSave, onCancel,
}: {
  editing: BrandPage;
  setEditing: (b: BrandPage) => void;
  setBody: (key: string, value: any) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  const bj = editing.body_json || {};
  const siteUrl = useSiteUrl();
  const { current, defaultCode } = useLocale();
  return (
    <div className="card" style={{ marginBottom: 20 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 16, flexWrap: "wrap" }}>
        <h3 style={{ marginTop: 0 }}>{editing.id ? `Modifica ${editing.name}` : "Nuova pagina marchio"}</h3>
        {/* Pagina pubblica /marchi/<slug>/ — solo se salvata e pubblicata. */}
        {editing.id && editing.slug && editing.is_published &&
          <ViewOnSite base={siteUrl} locale={current} defaultCode={defaultCode} path={`/marchi/${encodeURIComponent(editing.slug)}/`} />}
      </div>

      <div className="form-grid">
        <div><label>Nome marchio</label><input type="text" value={editing.name} onChange={e => setEditing({ ...editing, name: e.target.value })} /></div>
        <div><label>Slug (autogen. dal nome se vuoto)</label><input type="text" value={editing.slug} onChange={e => setEditing({ ...editing, slug: e.target.value })} placeholder="es. massey-ferguson" /></div>
        <div><label>Ordine</label><input type="number" value={editing.sort_order} onChange={e => setEditing({ ...editing, sort_order: parseInt(e.target.value || "0", 10) })} /></div>
        <div className="full">
          <label style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 0, textTransform: "none", letterSpacing: 0, color: "var(--ink)", fontSize: 14, fontWeight: 400 }}>
            <input type="checkbox" checked={editing.is_published} onChange={e => setEditing({ ...editing, is_published: e.target.checked })} style={{ width: "auto" }} />
            Pubblicata (visibile sul sito)
          </label>
        </div>
      </div>

      <div className="form-grid" style={{ marginTop: 4 }}>
        <div className="full">
          <label>Logo (griglia marchi + cima pagina)</label>
          <ImagePicker value={editing.logo_path} defaultTag="marchi" altPlaceholder={editing.name || "logo marchio"}
            onChange={p => setEditing({ ...editing, logo_path: p })} />
        </div>
        <div className="full">
          <label>Foto hero (sfondo in cima alla pagina)</label>
          <ImagePicker value={bj.hero_image || null} defaultTag="marchi" altPlaceholder={editing.name || "foto marchio"}
            onChange={p => setBody("hero_image", p || "")} />
          <p className="sub" style={{ margin: "4px 0 0" }}>Lascia vuoto per la foto generica.</p>
        </div>
      </div>

      <hr style={{ margin: "18px 0", border: 0, borderTop: "1px solid var(--line-soft)" }} />
      <div className="muted" style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: ".04em", marginBottom: 10 }}>
        Cosa propone per il settore agricolo
      </div>
      <div style={{ marginBottom: 14 }}>
        <label>Introduzione</label>
        <textarea rows={4} value={bj.intro ?? ""} onChange={e => setBody("intro", e.target.value)}
          placeholder="Paragrafo introduttivo sul marchio." />
      </div>
      <div style={{ marginBottom: 14 }}>
        <label>Frase prima dell'elenco gamma</label>
        <input type="text" value={bj.gamma_intro ?? ""} onChange={e => setBody("gamma_intro", e.target.value)}
          placeholder="La gamma copre ogni contesto operativo:" />
      </div>
      <div style={{ marginBottom: 14 }}>
        <label>Elenco gamma — una voce per riga</label>
        <textarea rows={4} value={arrToLines(bj.gamma_items)} onChange={e => setBody("gamma_items", linesToItems(e.target.value, bj.gamma_items))}
          placeholder={"trattori da campo aperto\nattrezzature di precisione\nguida assistita"} />
      </div>
      <div style={{ marginBottom: 14 }}>
        <label>Paragrafi dopo l'elenco — uno per riga</label>
        <textarea rows={3} value={arrToLines(bj.outro)} onChange={e => setBody("outro", linesToItems(e.target.value, bj.outro))}
          placeholder="Paragrafo di chiusura della sezione gamma (facoltativo)." />
      </div>

      <hr style={{ margin: "18px 0", border: 0, borderTop: "1px solid var(--line-soft)" }} />
      <div className="muted" style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: ".04em", marginBottom: 10 }}>
        Perché Agri Ravagnolo ha selezionato questo marchio
      </div>
      <div style={{ marginBottom: 14 }}>
        <label>Motivi — un paragrafo per riga</label>
        <textarea rows={5} value={arrToLines(bj.why)} onChange={e => setBody("why", linesToItems(e.target.value, bj.why))}
          placeholder={"Conosciamo il territorio…\nCome concessionario autorizzato…\nDopo la consegna, l'officina…"} />
      </div>
      <div style={{ marginBottom: 14 }}>
        <label>Frase di chiusura (in grassetto)</label>
        <input type="text" value={bj.why_closing ?? ""} onChange={e => setBody("why_closing", e.target.value)}
          placeholder="Contattaci per una consulenza o vieni a trovarci…" />
      </div>

      <hr style={{ margin: "18px 0", border: 0, borderTop: "1px solid var(--line-soft)" }} />
      <div style={{ marginBottom: 14 }}>
        <label>Titolo del form di contatto</label>
        <input type="text" value={bj.contact_title ?? ""} onChange={e => setBody("contact_title", e.target.value)}
          placeholder="Stai cercando un prodotto o macchinario in particolare? Contattaci!" />
      </div>

      <div className="form-actions">
        <button className="ghost" onClick={onCancel}>Annulla</button>
        <button className="primary" onClick={onSave}>Salva</button>
      </div>
    </div>
  );
}
