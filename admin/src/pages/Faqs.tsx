// Faqs — per-page FAQ manager (public.faqs, migration 0010).
//
// Rows are keyed by `page_key`: a page slug (home, azienda,
// servizi/finanziamenti, …) OR a catalog-category key 'cat:<category>' (the 8
// catalog subcat pages share one build.py template and cannot carry a
// per-slug data-page-content marker, so they bind by category). The public
// site renders them via scripts/build.py initFaqs ([data-faqs="<page_key>"]),
// replacing only the inner list and keeping the static FAQ as SEO fallback.
//
// List-of-rows pattern (LocationsPeople.tsx idiom) + grouping by page_key.

import { useEffect, useState, type CSSProperties } from "react";
import { sb } from "../lib/supabase";
import { useToast } from "../lib/toast";
import { useLocale } from "../lib/locale";
import { notifyPublish } from "../lib/createEntity";
import ListTranslationEditor from "../components/ListTranslationEditor";

interface Faq {
  id: string;
  page_key: string;
  question: string;
  answer: string;
  sort_order: number;
  published: boolean;
}

// Discoverability list — ONLY pages that actually render a `data-faqs="<key>"`
// container in scripts/build.py (otherwise the FAQ is saved but never shows on
// the public site — the bug a colleague hit moving a FAQ to "marchi").
// Le chiavi NON-catalogo (servizi + marchi) sono fisse e corrispondono ai
// faq_section(..., key=...) hardcoded in build.py. "Altro (digita)" resta per
// un eventuale key custom.
const FIXED_PAGE_KEYS = [
  "marchi",
  "servizi/assistenza", "servizi/finanziamenti", "servizi/noleggio",
  "agricoltura-di-precisione",
];

// Le chiavi CATALOGO (cat:<cond>-<macro>[-<sub>]) sono DERIVATE dalla tassonomia
// LIVE (public.categories, mig 0034 mirror), non hardcoded: così l'elenco non
// drifta più quando le categorie vengono rinominate/rimappate (il bug delle
// vecchie chiavi cat:usato-macchine-operatrici ecc. orfane). Stesse chiavi che
// build.py _catalog_pages costruisce con faq_key=f"cat:{path.replace('/','-')}".
type CatRow = { id: string; kind: string | null; url_segment: string | null; parent_id: string | null };
function catalogFaqKeys(cats: CatRow[]): string[] {
  const byId: Record<string, CatRow> = {};
  cats.forEach(c => { byId[c.id] = c; });
  const keys: string[] = [];
  cats.forEach(c => {
    const seg = (c.url_segment ?? "").trim();
    if (!seg) return;
    if (!c.parent_id) {
      if (c.kind === "usato" || c.kind === "nuovo") keys.push(`cat:${c.kind}-${seg}`);
    } else {
      const p = byId[c.parent_id];
      const pseg = (p?.url_segment ?? "").trim();
      const cond = p?.kind;  // il path catalogo usa la condition della MACRO
      if (pseg && (cond === "usato" || cond === "nuovo")) keys.push(`cat:${cond}-${pseg}-${seg}`);
    }
  });
  // sort: il prefisso macro precede i suoi sub (cat:nuovo-trattori < cat:nuovo-trattori-fendt)
  return Array.from(new Set(keys)).sort();
}

const checkLabel: CSSProperties = {
  display: "flex", alignItems: "center", gap: 6, marginBottom: 0,
  textTransform: "none", letterSpacing: 0, color: "var(--ink)", fontSize: 14, fontWeight: 400,
};

export default function Faqs() {
  const toast = useToast();
  const { isDefault } = useLocale();
  const [rows, setRows] = useState<Faq[] | null>(null);
  const [editing, setEditing] = useState<Partial<Faq> | null>(null);
  const [keyMode, setKeyMode] = useState<"select" | "other">("select");
  const [filter, setFilter] = useState<string>("__all__");
  const [error, setError] = useState<string | null>(null);
  // page_key disponibili nel menù = fisse (servizi/marchi) + catalogo derivato dal DB.
  const [pageKeys, setPageKeys] = useState<string[]>(FIXED_PAGE_KEYS);

  async function load() {
    const { data, error } = await sb.from("faqs").select("*").order("page_key").order("sort_order");
    if (error) setError(error.message); else setRows((data ?? []) as Faq[]);
  }
  useEffect(() => { load(); }, []);
  useEffect(() => {
    sb.from("categories").select("id,kind,url_segment,parent_id").then(({ data }) => {
      if (data) setPageKeys([...FIXED_PAGE_KEYS, ...catalogFaqKeys(data as CatRow[])]);
    });
  }, []);

  function startEdit(f: Partial<Faq>) {
    setEditing(f);
    setKeyMode(f.page_key && !pageKeys.includes(f.page_key) ? "other" : "select");
  }

  async function save() {
    if (!editing || !editing.page_key || !editing.question) {
      toast.error("Pagina e domanda sono obbligatorie."); return;
    }
    const payload = {
      page_key: editing.page_key.trim(),
      question: editing.question.trim(),
      answer: editing.answer ?? "",
      sort_order: editing.sort_order ?? 100,
      published: editing.published ?? true,
    };
    const { error } = editing.id
      ? await sb.from("faqs").update(payload).eq("id", editing.id)
      : await sb.from("faqs").insert(payload);
    if (error) { toast.error(error.message); return; }
    notifyPublish();   // le FAQ ora sono bakate anche nello statico (build.py _load_faqs) → rebuild per SEO/no-JS
    setEditing(null); load();
  }
  async function remove(id: string) {
    if (!confirm("Eliminare questa FAQ?")) return;
    const { error } = await sb.from("faqs").delete().eq("id", id);
    if (error) { toast.error(error.message); return; }
    notifyPublish();
    load();
  }

  const groups: Record<string, Faq[]> = {};
  (rows ?? []).forEach(r => { (groups[r.page_key] ??= []).push(r); });
  const groupKeys = Object.keys(groups).sort();
  const presentKeys = ["__all__", ...groupKeys];

  // i18n: translation mode — translate question/answer of every FAQ. Adding /
  // reordering / page_key is done on the original.
  if (!isDefault) {
    return (
      <>
        <div className="page-head"><div><h1>🈯 FAQ — traduzione</h1></div></div>
        <ListTranslationEditor entity="faqs" emptyHint="Nessuna FAQ da tradurre." items={(rows || []).map(f => ({
          id: f.id!, title: f.question,
          fields: [
            { key: "question", label: "Domanda", kind: "text", source: f.question },
            { key: "answer",   label: "Risposta", kind: "textarea", source: f.answer, rows: 4 },
          ],
        }))} />
      </>
    );
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>❓ FAQ</h1>
          <p className="sub">Domande frequenti per pagina. Le pagine catalogo usano chiavi <code>cat:&lt;categoria&gt;</code>.</p>
        </div>
        <div><button className="primary" onClick={() => { startEdit({ sort_order: 100, published: true, page_key: "" }); }}>+ Nuova FAQ</button></div>
      </div>

      {error && <div className="notice notice--err">{error}</div>}

      {editing && (
        <div className="card" style={{ background: "var(--bg)", margin: "0 0 20px" }}>
          <div className="form-grid">
            <div className="full">
              <label>Pagina (page_key)</label>
              {keyMode === "select" ? (
                <select
                  value={pageKeys.includes(editing.page_key ?? "") ? editing.page_key : ""}
                  onChange={e => {
                    if (e.target.value === "__other__") { setKeyMode("other"); setEditing({ ...editing, page_key: "" }); }
                    else setEditing({ ...editing, page_key: e.target.value });
                  }}
                >
                  <option value="">— seleziona —</option>
                  {pageKeys.map(k => <option key={k} value={k}>{k}</option>)}
                  <option value="__other__">— Altro (digita) —</option>
                </select>
              ) : (
                <div className="row" style={{ gap: 8 }}>
                  <input type="text" value={editing.page_key ?? ""} placeholder="es. cat:usato-trattori" onChange={e => setEditing({ ...editing, page_key: e.target.value })} />
                  <button className="ghost" type="button" onClick={() => { setKeyMode("select"); setEditing({ ...editing, page_key: "" }); }}>Lista</button>
                </div>
              )}
            </div>
            <div className="full"><label>Domanda</label><input type="text" value={editing.question ?? ""} onChange={e => setEditing({ ...editing, question: e.target.value })} /></div>
            <div className="full">
              <label>Risposta (una riga vuota separa i paragrafi)</label>
              <textarea rows={5} value={editing.answer ?? ""} onChange={e => setEditing({ ...editing, answer: e.target.value })} />
            </div>
            <div>
              <label>Ordine</label>
              <input type="number" value={editing.sort_order ?? 100} onChange={e => setEditing({ ...editing, sort_order: parseInt(e.target.value || "0", 10) })} />
              <div className="muted" style={{ fontSize: 11, marginTop: 2 }}>Numero più basso = più in alto. La numerazione nella lista (1, 2, 3…) è solo la posizione.</div>
            </div>
            <div>
              <label style={checkLabel}>
                <input type="checkbox" checked={editing.published ?? true} onChange={e => setEditing({ ...editing, published: e.target.checked })} style={{ width: "auto" }} />
                Pubblicata
              </label>
            </div>
          </div>
          <div className="form-actions">
            <button className="ghost" onClick={() => setEditing(null)}>Annulla</button>
            <button className="primary" onClick={save}>Salva</button>
          </div>
        </div>
      )}

      <div className="card">
        <div className="row" style={{ justifyContent: "space-between", marginBottom: 12 }}>
          <h3 style={{ margin: 0 }}>FAQ ({rows?.length ?? 0})</h3>
          <div className="row" style={{ gap: 8, alignItems: "center" }}>
            <label style={{ ...checkLabel, marginRight: 4 }}>Filtra per pagina</label>
            <select value={filter} onChange={e => setFilter(e.target.value)}>
              {presentKeys.map(k => <option key={k} value={k}>{k === "__all__" ? "Tutte" : k}</option>)}
            </select>
          </div>
        </div>

        {groupKeys.length === 0 && <p className="muted">Nessuna FAQ.</p>}

        {groupKeys.filter(g => filter === "__all__" || filter === g).map(g => (
          <div key={g} style={{ marginBottom: 24 }}>
            <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
              <h4 style={{ margin: "8px 0" }}><code>{g}</code> <span className="muted">({groups[g].length})</span></h4>
              <button className="ghost" onClick={() => startEdit({ page_key: g, sort_order: (groups[g].length + 1) * 10, published: true })}>+ Aggiungi FAQ a questa pagina</button>
            </div>
            <table className="table">
              <thead><tr><th style={{ width: 50 }}>#</th><th>Domanda</th><th style={{ width: 90 }}>Pubbl.</th><th></th></tr></thead>
              <tbody>
                {groups[g].map((r, i) => (
                  <tr key={r.id}>
                    <td className="muted">{i + 1}</td>
                    <td><b>{r.question}</b></td>
                    <td>{r.published ? "✓" : "—"}</td>
                    <td className="actions">
                      <button type="button" className="linklike" onClick={() => startEdit(r)}>Modifica</button>
                      {" · "}
                      <button type="button" className="linklike danger" onClick={() => remove(r.id)} style={{ color: "var(--danger)" }}>Elimina</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      </div>
    </>
  );
}
