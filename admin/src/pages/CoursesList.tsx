import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { sb, publicAssetUrl } from "../lib/supabase";
import { useToast } from "../lib/toast";
import { getEntitySchema, type EntityType } from "./entitySchemas";

// Fork Fondazione del template "Catalogo prodotti" (ProductsList.tsx).
// Cosa cambia rispetto al template:
//   1. Prop `macroSlug`: identifica la sezione didattica (Scuola pro /
//      Formazione per il lavoro). La query filtra solo i
//      corsi di quella macro via inner-join FK su categories.url_segment, così
//      l'operatore di una macro vede solo i suoi corsi.
//   2. Filtro "Condizione" (Usato/Nuovo/Noleggio) rimosso — non si applica ai
//      corsi. Al suo posto, filtro "Area tematica" che mostra solo le
//      sotto-categorie (L2) figlie della macro corrente.
//   3. Filtro "Stato" mappato sui 3-stati del template 1.70.0
//      (bozza/programmato/pubblicato), che il cliente legge come "Attivo/Non
//      attivo": un corso "pubblicato" appare sul sito, una "bozza" no.
//   4. Le rotte di edit puntano alle URL della macro (/<macroPath>/:id) per
//      stare coerenti con la sidebar — il React-Router useLocation() dà il
//      prefisso giusto senza dover passare un altro prop.
//   5. Testi adattati (Corso/Corsi, Nuovo corso, Titolo/Area/Codice…).

interface Row {
  id: string; slug: string; title: string; code: string | null;
  status: string;
  published: boolean; featured: boolean;
  categories: { name: string; url_segment: string | null } | null;
  subcategory: { name: string; url_segment: string | null } | null;
  product_images: { storage_path: string; is_main: boolean }[];
}

interface AreaOpt { id: string; name: string; url_segment: string | null; parent_id: string | null; }

// Normalizzazione per la ricerca: minuscole + rimozione accenti (NFD →
// rimuovo i segni diacritici). Stesso pattern del template (accent-insensitive).
const norm = (s: string | null | undefined) =>
  (s ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

// Titoli umani per macro: il prop ci passa lo slug, qui lo trasformiamo per
// l'H1 della lista. Tenuto come oggetto piatto (non un fetch) perché sono 3
// stringhe per macro e non vogliamo dipendenze runtime per cambiarli.
const MACRO_LABELS: Record<string, { title: string; sub: string }> = {
  "scuola-professionale":  { title: "Scuola professionale",        sub: "Corsi triennali e quarto anno (qualifica EQF3 / diploma EQF4)." },
  "formazione-per-il-lavoro": { title: "Formazione per il lavoro", sub: "Percorsi brevi per occupazione / riqualifica professionale." },
};

interface Props { macroSlug?: string; entityType?: EntityType; title?: string; }

export default function CoursesList({ macroSlug, entityType = "course", title }: Props) {
  const toast = useToast();
  const ent = getEntitySchema(entityType);
  const noun = ent.label.toLowerCase();         // "corso" / "programma" / "servizio impresa"
  const { pathname } = useLocation(); // "/scuola-pro" → usata per i link Modifica/Nuovo
  const [rows, setRows]   = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [areas, setAreas] = useState<AreaOpt[]>([]);
  const [filterArea, setFilterArea]     = useState<string>(""); // subcategory_id
  const [filterStatus, setFilterStatus] = useState<string>("");
  const [showUnpublished, setShowUnpublished] = useState(true);
  const [query, setQuery] = useState("");

  // Carica le aree (L2) figlie della macro corrente: i select "Area tematica"
  // mostra solo queste, così uno della Scuola pro non vede aree di Adulti.
  useEffect(() => {
    if (!macroSlug) { setAreas([]); return; }
    sb.from("categories")
      .select("id, name, url_segment, parent_id, parent:parent_id(url_segment)")
      .order("sort_order")
      .then(({ data }: any) => {
        const all = (data ?? []) as Array<AreaOpt & { parent: { url_segment: string | null } | null }>;
        const inMacro = all.filter(c => c.parent?.url_segment === macroSlug);
        setAreas(inMacro.map(c => ({ id: c.id, name: c.name, url_segment: c.url_segment, parent_id: c.parent_id })));
      });
  }, [macroSlug]);

  async function load() {
    // Imprese (e in generale entità senza macro): filtro per entity_type, niente
    // join categorie/area.
    if (!macroSlug) {
      let qb = sb.from("products")
        .select("id, slug, title, code, status, published, featured, product_images(storage_path, is_main)")
        .eq("entity_type", entityType)
        .order("created_at", { ascending: false });
      if (filterStatus) qb = qb.eq("status", filterStatus);
      if (!showUnpublished) qb = qb.eq("published", true);
      const { data, error } = await qb;
      if (error) setError(error.message);
      else setRows((data ?? []).map((r: any) => ({ ...r, categories: null, subcategory: null })) as Row[]);
      return;
    }
    // products → categories via FK esplicita products_category_id_fkey (0011:
    // due FK a categories → embed PostgREST altrimenti ambiguo).
    // categories!inner per il filtro url_segment lato server: senza !inner la
    // riga viene comunque tornata anche se la join non matcha, e .eq() sulla
    // colonna join non è un vero WHERE. Con !inner diventa INNER JOIN.
    let q = sb.from("products")
      .select(`
        id, slug, title, code, status, published, featured,
        categories!products_category_id_fkey!inner(name, url_segment),
        subcategory:categories!products_subcategory_id_fkey(name, url_segment),
        product_images(storage_path, is_main)
      `)
      .eq("categories.url_segment", macroSlug)
      .eq("entity_type", entityType)
      .order("created_at", { ascending: false });
    if (filterArea)      q = q.eq("subcategory_id", filterArea);
    if (filterStatus)    q = q.eq("status", filterStatus);
    if (!showUnpublished) q = q.eq("published", true);
    const { data, error } = await q;
    if (error) setError(error.message);
    else setRows((data ?? []) as unknown as Row[]);
  }
  useEffect(() => { load(); /* eslint-disable-next-line */ }, [macroSlug, entityType, filterArea, filterStatus, showUnpublished]);

  async function togglePublished(id: string, published: boolean) {
    const { error } = await sb.from("products").update({ published }).eq("id", id);
    if (error) toast.error(error.message); else load();
  }
  async function remove(id: string, title: string) {
    if (!confirm(`Eliminare il corso "${title}"? L'azione non può essere annullata.`)) return;
    const { error } = await sb.from("products").delete().eq("id", id);
    if (error) toast.error(error.message); else load();
  }

  const q = norm(query.trim());
  const filtered: Row[] | null = rows == null
    ? null
    : (q
        ? rows.filter(r => norm([r.title, r.slug, r.code, r.subcategory?.name].filter(Boolean).join(" ")).includes(q))
        : rows);

  const macro = (macroSlug && MACRO_LABELS[macroSlug]) || { title: ent.plural, sub: "" };
  // pathname = "/scuola-pro" → base per i link Modifica/Nuovo
  const base = pathname.replace(/\/+$/, "");

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{title ?? (macroSlug ? `${ent.plural} · ${macro.title}` : ent.plural)}</h1>
          <p className="sub">{macro.sub}</p>
        </div>
        <Link to={`${base}/new`}><button className="primary">+ Nuovo {noun}</button></Link>
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <div className="row" style={{ gap: 16, flexWrap: "wrap" }}>
          <div style={{ flex: "1 1 260px", minWidth: 200 }}>
            <label>Cerca</label>
            <input
              type="text"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Titolo, codice, area…"
              autoComplete="off"
            />
          </div>
          {macroSlug && (
            <div>
              <label>Area tematica</label>
              <select value={filterArea} onChange={e => setFilterArea(e.target.value)}>
                <option value="">Tutte le aree</option>
                {areas.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </div>
          )}
          <div>
            <label>Stato</label>
            <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)}>
              <option value="">Tutti</option>
              <option value="draft">Bozza</option>
              <option value="scheduled">Programmato</option>
              <option value="published">Pubblicato</option>
            </select>
          </div>
          <div style={{ alignSelf: "flex-end", paddingBottom: 4 }}>
            <label style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 0, textTransform: "none", letterSpacing: 0, color: "var(--ink)", fontSize: 14, fontWeight: 400 }}>
              <input type="checkbox" checked={showUnpublished} onChange={e => setShowUnpublished(e.target.checked)} style={{ width: "auto" }} />
              Mostra anche bozze (non pubblicati)
            </label>
          </div>
        </div>
      </div>

      {error && <div className="notice notice--err">{error}</div>}

      {filtered && (
        <div className="muted" style={{ margin: "0 0 12px", fontSize: 13 }}>
          {filtered.length} {filtered.length === 1 ? noun : ent.plural.toLowerCase()}
          {query.trim() ? ` per “${query.trim()}”` : ""}
        </div>
      )}

      <div className="card" style={{ padding: 0 }}>
        <table className="table">
          <thead>
            <tr>
              <th></th>
              <th>Titolo</th>
              <th>Codice</th>
              <th>Area</th>
              <th>Stato</th>
              <th>Pubblicato</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {filtered === null && <tr><td colSpan={7} style={{ textAlign: "center", padding: 32 }} className="muted">Caricamento…</td></tr>}
            {filtered?.length === 0 && <tr><td colSpan={7} style={{ textAlign: "center", padding: 32 }} className="muted">{query.trim() ? `Nessun risultato per “${query.trim()}”.` : `Nessun ${noun}. Aggiungine uno con "+ Nuovo ${noun}".`}</td></tr>}
            {filtered?.map(r => {
              const main = r.product_images.find(i => i.is_main) || r.product_images[0];
              const imgUrl = main ? publicAssetUrl("products", main.storage_path) : null;
              return (
                <tr key={r.id}>
                  <td style={{ width: 60 }}>
                    {imgUrl
                      ? <img src={imgUrl} alt="" style={{ width: 50, height: 50, borderRadius: 6, objectFit: "cover" }} />
                      : <div style={{ width: 50, height: 50, background: "var(--surface)", borderRadius: 6 }} />}
                  </td>
                  <td>
                    <b>{r.title}</b>
                    {r.featured && <span className="badge badge--green" style={{ marginLeft: 8 }}>EVIDENZA</span>}
                    <div className="muted" style={{ fontSize: 12 }}>/{r.slug}</div>
                  </td>
                  <td>{r.code ?? "—"}</td>
                  <td>{r.subcategory?.name ?? "—"}</td>
                  <td>
                    {r.status === "published" && <span className="badge badge--green">Pubblicato</span>}
                    {r.status === "scheduled" && <span className="badge badge--yellow">Programmato</span>}
                    {r.status === "draft"     && <span className="badge badge--gray">Bozza</span>}
                  </td>
                  <td>
                    <label style={{ display: "inline-flex", margin: 0, gap: 6 }}>
                      <input type="checkbox" checked={r.published} onChange={e => togglePublished(r.id, e.target.checked)} style={{ width: "auto" }} />
                    </label>
                  </td>
                  <td className="actions">
                    <Link to={`${base}/${r.id}`}>Modifica</Link>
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
