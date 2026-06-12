import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { sb, publicAssetUrl } from "../lib/supabase";
import { useToast } from "../lib/toast";

interface Row {
  id: string; slug: string; title: string; code: string | null;
  condition: string; status: string;
  price_cents: number | null; price_label: string | null;
  power_cv: number | null; year: number | null; published: boolean; featured: boolean;
  categories: { name: string } | null;
  brands: { name: string } | null;
  product_images: { storage_path: string; is_main: boolean }[];
}

// Normalizzazione per la ricerca: minuscole + rimozione accenti (NFD →
// rimuovo i segni diacritici). Così "perù" combacia con "peru", e la ricerca
// nel catalogo (titolo/marca/categoria/codice/slug) è accent-insensitive.
const norm = (s: string | null | undefined) =>
  (s ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

export default function ProductsList() {
  const toast = useToast();
  const [rows, setRows]   = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filterCondition, setFilterCondition] = useState<string>("");
  const [filterStatus, setFilterStatus]       = useState<string>("");
  const [showUnpublished, setShowUnpublished] = useState(true);
  // Ricerca testuale: filtro CLIENT-SIDE istantaneo sull'insieme già caricato
  // (la lista carica tutto il catalogo). Cerca su titolo/marca/categoria/codice/
  // slug, accent-insensitive (norm). Si combina con i filtri condizione/stato.
  const [query, setQuery] = useState("");

  async function load() {
    let q = sb.from("products")
      // products has TWO FKs to categories (category_id + subcategory_id from
      // 0011) → the embed MUST name the FK or PostgREST 400s "more than one
      // relationship". This shows the primary (macro) category.
      .select("id, slug, title, code, condition, status, price_cents, price_label, power_cv, year, published, featured, categories!products_category_id_fkey(name), brands(name), product_images(storage_path,is_main)")
      // Ordine STABILE per created_at (immutabile): così il toggle "Pubblicato"
      // — che fa UPDATE e bumpa updated_at — non fa saltare il prodotto in cima
      // alla lista (feedback colleghi). products non ha sort_order.
      .order("created_at", { ascending: false });
    if (filterCondition) q = q.eq("condition", filterCondition);
    if (filterStatus)    q = q.eq("status", filterStatus);
    if (!showUnpublished) q = q.eq("published", true);
    const { data, error } = await q;
    if (error) setError(error.message);
    else setRows((data ?? []) as unknown as Row[]);
  }
  useEffect(() => { load(); /* eslint-disable-next-line */ }, [filterCondition, filterStatus, showUnpublished]);

  async function togglePublished(id: string, published: boolean) {
    const { error } = await sb.from("products").update({ published }).eq("id", id);
    if (error) toast.error(error.message); else load();
  }
  async function remove(id: string, title: string) {
    if (!confirm(`Eliminare "${title}"? L'azione non può essere annullata.`)) return;
    const { error } = await sb.from("products").delete().eq("id", id);
    if (error) toast.error(error.message); else load();
  }

  function priceLabel(r: Row): string {
    if (r.price_label) return r.price_label;
    if (r.price_cents == null) return "Su richiesta";
    return new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(r.price_cents / 100);
  }

  // Applica la ricerca testuale all'insieme già filtrato lato server
  // (condizione/stato/bozze). null = ancora in caricamento.
  const q = norm(query.trim());
  const filtered: Row[] | null = rows == null
    ? null
    : (q
        ? rows.filter(r => norm([r.title, r.slug, r.code, r.brands?.name, r.categories?.name].filter(Boolean).join(" ")).includes(q))
        : rows);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Catalogo prodotti</h1>
          <p className="sub">Macchine nuove e usate.</p>
        </div>
        <Link to="/products/new"><button className="primary">+ Nuovo prodotto</button></Link>
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <div className="row" style={{ gap: 16, flexWrap: "wrap" }}>
          <div style={{ flex: "1 1 260px", minWidth: 200 }}>
            <label>Cerca</label>
            <input
              type="text"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Titolo, marca, categoria, codice…"
              autoComplete="off"
            />
          </div>
          <div>
            <label>Condizione</label>
            <select value={filterCondition} onChange={e => setFilterCondition(e.target.value)}>
              <option value="">Tutte</option>
              <option value="usato">Usato</option>
              <option value="nuovo">Nuovo</option>
              <option value="noleggio">Noleggio</option>
            </select>
          </div>
          <div>
            <label>Stato</label>
            <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)}>
              <option value="">Tutti</option>
              <option value="disponibile">Disponibile</option>
              <option value="riservato">Riservato</option>
              <option value="venduto">Venduto</option>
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
          {filtered.length} {filtered.length === 1 ? "prodotto" : "prodotti"}
          {query.trim() ? ` per “${query.trim()}”` : ""}
        </div>
      )}

      <div className="card" style={{ padding: 0 }}>
        <table className="table">
          <thead>
            <tr>
              <th></th>
              <th>Titolo</th>
              <th>Condizione</th>
              <th>Categoria</th>
              <th>Anno</th>
              <th>CV</th>
              <th>Prezzo</th>
              <th>Stato</th>
              <th>Pubblicato</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {filtered === null && <tr><td colSpan={10} style={{ textAlign: "center", padding: 32 }} className="muted">Caricamento…</td></tr>}
            {filtered?.length === 0 && <tr><td colSpan={10} style={{ textAlign: "center", padding: 32 }} className="muted">{query.trim() ? `Nessun prodotto trovato per “${query.trim()}”.` : "Nessun prodotto."}</td></tr>}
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
                    {r.featured && <span className="badge badge--green" style={{ marginLeft: 8 }}>FEATURED</span>}
                    <div className="muted" style={{ fontSize: 12 }}>/{r.slug}</div>
                  </td>
                  <td>{r.condition === "nuovo"
                    ? <span className="badge badge--green">Nuovo</span>
                    : r.condition === "noleggio"
                      ? <span className="badge badge--yellow">Noleggio</span>
                      : <span className="badge badge--gray">Usato</span>}</td>
                  <td>{r.categories?.name ?? "—"}</td>
                  <td>{r.year ?? "—"}</td>
                  <td>{r.power_cv ?? "—"}</td>
                  <td>{priceLabel(r)}</td>
                  <td>
                    {r.status === "disponibile" && <span className="badge badge--green">Disponibile</span>}
                    {r.status === "riservato"   && <span className="badge badge--yellow">Riservato</span>}
                    {r.status === "venduto"     && <span className="badge badge--red">Venduto</span>}
                  </td>
                  <td>
                    <label style={{ display: "inline-flex", margin: 0, gap: 6 }}>
                      <input type="checkbox" checked={r.published} onChange={e => togglePublished(r.id, e.target.checked)} style={{ width: "auto" }} />
                    </label>
                  </td>
                  <td className="actions">
                    <Link to={`/products/${r.id}`}>Modifica</Link>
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
