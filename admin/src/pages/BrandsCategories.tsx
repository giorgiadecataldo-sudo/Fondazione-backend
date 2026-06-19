import { useEffect, useState } from "react";
import { sb } from "../lib/supabase";
import { useToast } from "../lib/toast";
import { notifyPublish } from "../lib/createEntity";
import { useLocale } from "../lib/locale";
import ListTranslationEditor from "../components/ListTranslationEditor";
import ImagePicker from "../components/ImagePicker";
import FieldSchemaBuilder from "../components/FieldSchemaBuilder";
import type { FieldDef } from "./pageSchemas";
import { FIELD_SCHEMA_PRESETS } from "../data/imprese-field-schemas";

interface Brand {
  id: string; slug: string; name: string; group_name: string;
  is_official_dealer: boolean; sort_order: number;
  logo_path?: string | null; description?: string | null;
}
interface Category {
  id: string; slug: string; name: string; kind: "nuovo" | "usato" | "noleggio" | "entrambi"; sort_order: number;
  intro?: string | null; intro_h2?: string | null; parent_id?: string | null; hero_image?: string | null; intro_image?: string | null;
  // OSF: schema custom dei campi corso dell'area (L2) + colore-tema di categoria.
  field_schema?: FieldDef[] | null; accent?: string | null;
}
interface Label {
  id: string; slug: string; name: string; sort_order: number;
}

export default function BrandsCategories() {
  // Tab in alto, UN pannello alla volta a tutta larghezza: le 4 liste hanno
  // lunghezze molto diverse e non stanno affiancate a larghezza leggibile →
  // tabbed UI (stesso pattern di SiteSettings). Tutti i tab restano visibili
  // nella barra; il pannello attivo è full-width e leggibile.
  const [tab, setTab] = useState<"marchi" | "macro" | "sub" | "etichette">("marchi");
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Filtri</h1>
          <p className="sub">
            Tassonomia che alimenta i <b>filtri del catalogo</b> (marchi-filtro, categorie, etichette).
            Le <b>pagine vetrina</b> dei marchi si gestiscono nella voce <b>Marchi</b> — sono indipendenti da questi filtri.
          </p>
        </div>
      </div>
      <div className="tabs" style={{ display: "flex", gap: 4, borderBottom: "1px solid var(--line)", marginBottom: 20, flexWrap: "wrap" }}>
        <button className={tab === "marchi" ? "primary" : "ghost"} style={{ borderRadius: "6px 6px 0 0" }} onClick={() => setTab("marchi")}>Marchi</button>
        <button className={tab === "macro" ? "primary" : "ghost"} style={{ borderRadius: "6px 6px 0 0" }} onClick={() => setTab("macro")}>Macro-categorie</button>
        <button className={tab === "sub" ? "primary" : "ghost"} style={{ borderRadius: "6px 6px 0 0" }} onClick={() => setTab("sub")}>Sotto-categorie</button>
        <button className={tab === "etichette" ? "primary" : "ghost"} style={{ borderRadius: "6px 6px 0 0" }} onClick={() => setTab("etichette")}>Etichette</button>
      </div>
      {tab === "marchi" && <BrandsPanel />}
      {tab === "macro" && <CategoriesPanel scope="macro" />}
      {tab === "sub" && <CategoriesPanel scope="sub" />}
      {tab === "etichette" && <LabelsPanel />}
    </>
  );
}

function BrandsPanel() {
  const toast = useToast();
  const { isDefault } = useLocale();
  const [rows, setRows] = useState<Brand[] | null>(null);
  const [editing, setEditing] = useState<Partial<Brand> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  async function load() {
    const { data, error } = await sb.from("brands").select("*").order("group_name").order("sort_order");
    if (error) setError(error.message); else setRows((data ?? []) as Brand[]);
  }
  useEffect(() => { load(); }, []);

  async function save() {
    if (!editing || !editing.name) return;
    const payload = {
      name: editing.name, slug: editing.slug || undefined,
      group_name: editing.group_name || "Altri",
      is_official_dealer: editing.is_official_dealer ?? false,
      sort_order: editing.sort_order ?? 0,
      logo_path: editing.logo_path ?? null,
      description: editing.description ?? null,
    };
    const { error } = editing.id
      ? await sb.from("brands").update(payload).eq("id", editing.id)
      : await sb.from("brands").insert(payload);
    if (error) { toast.error(error.message); return; }
    notifyPublish();   // auto-rebuild: pagina marchio statica
    setEditing(null); load();
  }
  async function remove(id: string) {
    if (!confirm("Eliminare questo marchio?")) return;
    const { error } = await sb.from("brands").delete().eq("id", id);
    if (error) toast.error(error.message); else load();
  }

  if (!isDefault) {
    return (
      <div className="card">
        <h3 style={{ margin: "0 0 12px" }}>🈯 Marchi — traduzione nome</h3>
        <ListTranslationEditor entity="brands" emptyHint="Nessun marchio." items={(rows || []).map(b => ({
          id: b.id, title: b.name,
          fields: [{ key: "name", label: "Nome marchio", kind: "text", source: b.name }],
        }))} />
      </div>
    );
  }

  return (
    <div className="card">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h3 style={{ margin: 0 }}>Marchi</h3>
        <button className="primary" onClick={() => setEditing({ group_name: "Trattori", sort_order: 100 })}>+ Nuovo</button>
      </div>
      {error && <div className="notice notice--err" style={{ marginTop: 12 }}>{error}</div>}
      <input
        type="text"
        placeholder="🔍 Cerca marchio…"
        value={search}
        onChange={e => setSearch(e.target.value)}
        style={{ marginTop: 12, width: "100%" }}
      />
      {editing && (
        <div className="card" style={{ background: "var(--bg)", margin: "16px 0" }}>
          <div className="form-grid">
            <div><label>Nome</label><input type="text" value={editing.name ?? ""} onChange={e => setEditing({ ...editing, name: e.target.value })} /></div>
            <div><label>Gruppo</label><input type="text" value={editing.group_name ?? ""} onChange={e => setEditing({ ...editing, group_name: e.target.value })} /></div>
            <div><label>Slug (autogen.)</label><input type="text" value={editing.slug ?? ""} onChange={e => setEditing({ ...editing, slug: e.target.value })} /></div>
            <div><label>Sort order</label><input type="number" value={editing.sort_order ?? 0} onChange={e => setEditing({ ...editing, sort_order: parseInt(e.target.value || "0", 10) })} /></div>
            <div className="full">
              <label style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 0, textTransform: "none", letterSpacing: 0, color: "var(--ink)", fontSize: 14, fontWeight: 400 }}>
                <input type="checkbox" checked={!!editing.is_official_dealer} onChange={e => setEditing({ ...editing, is_official_dealer: e.target.checked })} style={{ width: "auto" }} />
                Concessionario ufficiale
              </label>
            </div>
            {/* Logo + Descrizione del marchio si gestiscono nella voce “Marchi”
                (pagine vetrina, brand_pages): sono la sorgente reale usata da
                griglia, showcase e header. Qui — sezione “Filtri” — restano solo
                i campi che pilotano davvero il filtro catalogo (D12/D13: i campi
                logo_path/description di public.brands non erano resi da nessuna
                parte → rimossi per non creare un editor fantasma). */}
          </div>
          <div className="form-actions">
            <button className="ghost" onClick={() => setEditing(null)}>Annulla</button>
            <button className="primary" onClick={save}>Salva</button>
          </div>
        </div>
      )}
      <table className="table" style={{ marginTop: 12 }}>
        <thead><tr><th>Nome</th><th>Gruppo</th><th>Uff.</th><th></th></tr></thead>
        <tbody>
          {rows?.filter(r => {
            const q = search.trim().toLowerCase();
            return !q || r.name.toLowerCase().includes(q) || (r.group_name ?? "").toLowerCase().includes(q);
          }).map(r => (
            <tr key={r.id}>
              <td><b>{r.name}</b></td>
              <td className="muted">{r.group_name}</td>
              <td>{r.is_official_dealer ? "★" : ""}</td>
              <td className="actions">
                <button type="button" className="linklike" onClick={() => setEditing(r)}>Modifica</button>
                {" · "}
                <button type="button" className="linklike danger" onClick={() => remove(r.id)} style={{ color: "var(--danger)" }}>Elimina</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Una sezione del pannello categorie, parametrizzata per livello:
//  scope="macro" → 2° livello (parent_id null): ha la FOTO hero.
//  scope="sub"   → 3° livello (parent_id valorizzato): sfondo verde, niente foto;
//                  ha il selettore "Macro di appartenenza".
// Renderizzata DUE volte (due card distinte) in BrandsCategories().
function CategoriesPanel({ scope }: { scope: "macro" | "sub" }) {
  const isMacro = scope === "macro";
  const toast = useToast();
  const { isDefault } = useLocale();
  const [rows, setRows] = useState<Category[] | null>(null);
  const [editing, setEditing] = useState<Partial<Category> | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    const { data, error } = await sb.from("categories").select("*").order("sort_order");
    if (error) setError(error.message); else setRows((data ?? []) as Category[]);
  }
  useEffect(() => { load(); }, []);

  async function save() {
    if (!editing || !editing.name) return;
    if (!isMacro && !editing.parent_id) { toast.error("Scegli la macro-categoria di appartenenza."); return; }
    const payload = {
      name: editing.name, slug: editing.slug || undefined,
      kind: editing.kind || "usato", sort_order: editing.sort_order ?? 0,
      intro_h2: editing.intro_h2 ?? null,
      intro: editing.intro ?? null,
      parent_id: editing.parent_id ?? null,
      hero_image: editing.hero_image ?? null,
      intro_image: editing.intro_image ?? null,
      // OSF: solo le aree (sotto-categorie) portano lo schema custom; le macro no.
      field_schema: isMacro ? [] : (editing.field_schema ?? []),
      accent: editing.accent || null,
    };
    const { error } = editing.id
      ? await sb.from("categories").update(payload).eq("id", editing.id)
      : await sb.from("categories").insert(payload);
    if (error) { toast.error(error.message); return; }
    notifyPublish();   // auto-rebuild: pagina/indice categoria statici
    setEditing(null); load();
  }
  async function remove(id: string) {
    if (!confirm("Eliminare questa categoria?")) return;
    const { error } = await sb.from("categories").delete().eq("id", id);
    if (error) toast.error(error.message); else load();
  }

  const all = rows ?? [];
  const byId: Record<string, Category> = Object.fromEntries(all.map(c => [c.id, c] as [string, Category]));
  const macros = all.filter(c => !c.parent_id);
  const list = isMacro
    ? macros
    : all.filter(c => c.parent_id).sort((a, b) =>
        (byId[a.parent_id!]?.name ?? "").localeCompare(byId[b.parent_id!]?.name ?? "") || (a.sort_order - b.sort_order));
  const title = isMacro ? "Macro-categorie" : "Sotto-categorie";
  const subtitle = isMacro ? "hanno la foto hero" : "sfondo verde (niente foto)";

  if (!isDefault) {
    return (
      <div className="card">
        <h3 style={{ margin: "0 0 12px" }}>🈯 {title} — traduzione</h3>
        <ListTranslationEditor entity="categories" emptyHint={`Nessuna ${isMacro ? "macro-categoria" : "sotto-categoria"}.`} items={list.map(c => ({
          id: c.id, title: c.name,
          fields: [
            { key: "name", label: "Nome categoria", kind: "text", source: c.name },
            { key: "intro_h2", label: "Titolo info-band (H2)", kind: "text", source: c.intro_h2 },
            { key: "intro", label: "Testo introduttivo (info-band)", kind: "textarea", rows: 4, source: c.intro },
          ],
        }))} />
      </div>
    );
  }

  return (
    <div className="card">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <div>
          <h3 style={{ margin: 0 }}>{title}</h3>
          <p className="sub" style={{ margin: "4px 0 0" }}>{subtitle}</p>
        </div>
        <button className="primary" onClick={() => setEditing(isMacro
          ? { kind: "usato", sort_order: 100 }
          : { kind: "usato", sort_order: 100, parent_id: macros[0]?.id })}>+ Nuova</button>
      </div>
      {error && <div className="notice notice--err" style={{ marginTop: 12 }}>{error}</div>}
      {editing && (
        <div className="card" style={{ background: "var(--bg)", margin: "16px 0" }}>
          <div className="form-grid">
            <div><label>Nome</label><input type="text" value={editing.name ?? ""} onChange={e => setEditing({ ...editing, name: e.target.value })} /></div>
            <div>
              <label>Catalogo</label>
              <select value={editing.kind ?? "usato"} onChange={e => setEditing({ ...editing, kind: e.target.value as any })}>
                <option value="usato">Usato</option>
                <option value="nuovo">Nuovo</option>
                <option value="noleggio">Noleggio</option>
                {editing.kind === "entrambi" && <option value="entrambi">Entrambi (obsoleto)</option>}
              </select>
            </div>
            {!isMacro && (
              <div>
                <label>Macro di appartenenza</label>
                <select value={editing.parent_id ?? ""} onChange={e => setEditing({ ...editing, parent_id: e.target.value || null })}>
                  <option value="">— scegli macro —</option>
                  {macros.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
                </select>
              </div>
            )}
            <div><label>Slug (autogen.)</label><input type="text" value={editing.slug ?? ""} onChange={e => setEditing({ ...editing, slug: e.target.value })} /></div>
            <div><label>Sort order</label><input type="number" value={editing.sort_order ?? 0} onChange={e => setEditing({ ...editing, sort_order: parseInt(e.target.value || "0", 10) })} /></div>
          </div>
          <div style={{ marginTop: 10 }}>
            <label>Titolo della fascia informativa (H2)</label>
            <input type="text" value={editing.intro_h2 ?? ""} onChange={e => setEditing({ ...editing, intro_h2: e.target.value })}
              placeholder="Titolo H2 della fascia informativa di questa categoria. Vuoto = titolo predefinito." />
          </div>
          <div style={{ marginTop: 10 }}>
            <label>Testo introduttivo della pagina (info-band)</label>
            <textarea rows={4} value={editing.intro ?? ""} onChange={e => setEditing({ ...editing, intro: e.target.value })}
              placeholder="Testo mostrato nella fascia informativa della pagina catalogo. Vuoto = testo predefinito. Online automaticamente dopo il salvataggio (pochi minuti)." />
          </div>
          {isMacro && (
            <div style={{ marginTop: 10 }}>
              <label>Foto hero della pagina</label>
              <ImagePicker value={editing.hero_image}
                onChange={p => setEditing({ ...editing, hero_image: p })}
                defaultTag={editing.kind || "usato"} altPlaceholder={editing.name} />
              <p className="sub" style={{ margin: "4px 0 0" }}>Vuoto = banda verde. Online dopo il salvataggio (pochi minuti).</p>
            </div>
          )}
          <div style={{ marginTop: 10 }}>
            <label>Foto della fascia informativa (H2)</label>
            <ImagePicker value={editing.intro_image}
              onChange={p => setEditing({ ...editing, intro_image: p })}
              defaultTag={editing.kind || "usato"} altPlaceholder={editing.name} />
            <p className="sub" style={{ margin: "4px 0 0" }}>A destra del testo. Vuoto = nessuna foto. Online dopo il salvataggio (pochi minuti).</p>
          </div>
          {!isMacro && (
            <>
              <div style={{ marginTop: 10 }}>
                <label>Colore-tema dell'area (accento)</label>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <input type="color" value={editing.accent || "#1D4FBE"}
                    onChange={e => setEditing({ ...editing, accent: e.target.value })}
                    style={{ width: 44, height: 32, padding: 0, border: "1px solid var(--line)", borderRadius: 6 }} />
                  <input type="text" value={editing.accent ?? ""} placeholder="#1D4FBE (vuoto = blu istituzionale)"
                    onChange={e => setEditing({ ...editing, accent: e.target.value || null })} style={{ maxWidth: 220 }} />
                  {editing.accent && <button type="button" className="ghost" onClick={() => setEditing({ ...editing, accent: null })}>Reimposta</button>}
                </div>
                <p className="sub" style={{ margin: "4px 0 0" }}>Usato come <code>--accent</code> nelle pagine corso di quest'area.</p>
              </div>
              <div style={{ marginTop: 16, paddingTop: 16, borderTop: "1px solid var(--line-soft)" }}>
                <label style={{ marginBottom: 8 }}>Campi di questa area</label>
                <FieldSchemaBuilder value={editing.field_schema} presets={FIELD_SCHEMA_PRESETS}
                  onChange={fs => setEditing({ ...editing, field_schema: fs })} />
              </div>
            </>
          )}
          <div className="form-actions">
            <button className="ghost" onClick={() => setEditing(null)}>Annulla</button>
            <button className="primary" onClick={save}>Salva</button>
          </div>
        </div>
      )}
      <table className="table" style={{ marginTop: 12 }}>
        <thead><tr><th>Nome</th>{!isMacro && <th>Macro</th>}<th>Catalogo</th><th></th></tr></thead>
        <tbody>
          {list.map(r => (
            <tr key={r.id}>
              <td><b>{r.name}</b></td>
              {!isMacro && <td className="muted">{byId[r.parent_id!]?.name ?? "—"}</td>}
              <td className="muted">{r.kind}</td>
              <td className="actions">
                <button type="button" className="linklike" onClick={() => setEditing(r)}>Modifica</button>
                {" · "}
                <button type="button" className="linklike danger" onClick={() => remove(r.id)} style={{ color: "var(--danger)" }}>Elimina</button>
              </td>
            </tr>
          ))}
          {!list.length && <tr><td colSpan={isMacro ? 3 : 4} className="muted">Nessuna {isMacro ? "macro-categoria" : "sotto-categoria"}.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

function LabelsPanel() {
  const toast = useToast();
  const [rows, setRows] = useState<Label[] | null>(null);
  const [editing, setEditing] = useState<Partial<Label> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  async function load() {
    const { data, error } = await sb.from("product_labels").select("*").order("sort_order");
    if (error) setError(error.message); else setRows((data ?? []) as Label[]);
  }
  useEffect(() => { load(); }, []);

  async function save() {
    if (!editing || !editing.name) return;
    const payload = {
      name: editing.name, slug: editing.slug || undefined,
      sort_order: editing.sort_order ?? 0,
    };
    const { error } = editing.id
      ? await sb.from("product_labels").update(payload).eq("id", editing.id)
      : await sb.from("product_labels").insert(payload);
    if (error) { toast.error(error.message); return; }
    setEditing(null); load();
  }
  async function remove(id: string) {
    if (!confirm("Eliminare questa etichetta? I prodotti che la usano resteranno senza etichetta.")) return;
    const { error } = await sb.from("product_labels").delete().eq("id", id);
    if (error) toast.error(error.message); else load();
  }

  const q = search.trim().toLowerCase();
  const filtered = (rows ?? []).filter(r => !q || r.name.toLowerCase().includes(q));

  return (
    <div className="card">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <div>
          <h3 style={{ margin: 0 }}>Etichette</h3>
          <p className="sub" style={{ margin: "4px 0 0" }}>Tipo macchina (Trinciatrice, Atomizzatore…): filtro fine del catalogo e dicitura sulla scheda.</p>
        </div>
        <button className="primary" onClick={() => setEditing({ sort_order: ((rows?.length ?? 0) + 1) * 10 })}>+ Nuova</button>
      </div>
      {error && <div className="notice notice--err" style={{ marginTop: 12 }}>{error}</div>}
      <input type="text" placeholder="🔍 Cerca etichetta…" value={search} onChange={e => setSearch(e.target.value)} style={{ marginTop: 12, width: "100%" }} />
      {editing && (
        <div className="card" style={{ background: "var(--bg)", margin: "16px 0" }}>
          <div className="form-grid">
            <div><label>Nome</label><input type="text" value={editing.name ?? ""} onChange={e => setEditing({ ...editing, name: e.target.value })} /></div>
            <div><label>Slug (autogen.)</label><input type="text" value={editing.slug ?? ""} onChange={e => setEditing({ ...editing, slug: e.target.value })} placeholder="autogenerato dal nome" /></div>
            <div><label>Sort order</label><input type="number" value={editing.sort_order ?? 0} onChange={e => setEditing({ ...editing, sort_order: parseInt(e.target.value || "0", 10) })} /></div>
          </div>
          <div className="form-actions">
            <button className="ghost" onClick={() => setEditing(null)}>Annulla</button>
            <button className="primary" onClick={save}>Salva</button>
          </div>
        </div>
      )}
      <table className="table" style={{ marginTop: 12 }}>
        <thead><tr><th style={{ width: 50 }}>#</th><th>Nome</th><th></th></tr></thead>
        <tbody>
          {filtered.map((r, i) => (
            <tr key={r.id}>
              <td className="muted">{i + 1}</td>
              <td><b>{r.name}</b></td>
              <td className="actions">
                <button type="button" className="linklike" onClick={() => setEditing(r)}>Modifica</button>
                {" · "}
                <button type="button" className="linklike danger" onClick={() => remove(r.id)} style={{ color: "var(--danger)" }}>Elimina</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
