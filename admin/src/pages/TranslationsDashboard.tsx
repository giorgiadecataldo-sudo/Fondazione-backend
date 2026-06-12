import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { sb } from "../lib/supabase";
import { useLocale, sourceHash, type Locale } from "../lib/locale";
import { aiTranslate } from "../lib/translate";
import { PER_RECORD, ENTITY_TABLE, BULK_ENTITIES, fieldsPerRecord, KEYED_DENOM, ENTITY_ROUTE } from "../lib/translationDenominator";
import { PAGE_SCHEMAS, getSchema, type PageSchema } from "./pageSchemas";
import { CUSTOM_PAGE_SCHEMA } from "./customPageSchema";
import { SERVICE_2A_SCHEMA } from "./menuPageSchemas";
import { UI_STRINGS } from "../uiStringsRegistry";

// Scalar (translatable) body keys of a page schema: text/textarea/richtext, minus
// link fields (href is language-agnostic). Drives the per-page coverage denominator.
// SEAM: list sub-fields (Part A) can be added here once the public overlay renders them.
function pageScalarKeys(schema: PageSchema): string[] {
  const out: string[] = [];
  for (const s of schema.sections) for (const f of s.fields) {
    if ((f.kind === "text" || f.kind === "textarea" || f.kind === "richtext") && !/(^|_)href$/.test(f.key)) out.push(f.key);
  }
  return out;
}

// i18n (migration 0028 + Phase 2). "Where do we stand" per language, now with a
// REAL coverage % (translated / records×fields), a "what's missing" list, and a
// one-click "translate the whole language with AI" (drafts → reviewed in the
// editors). Coverage for per-record entities (products/news/policies) uses the
// registry denominator; chrome/taxonomy/pages keep a raw translated count.

interface StatRow {
  entity: string; locale: string;
  rows_total: number; translated: number; reviewed: number; draft: number;
}

const ENTITY_LABEL: Record<string, string> = {
  pages: "Pagine", products: "Prodotti", news: "Blog",
  categories: "Categorie", brands: "Marchi", policies: "Policy",
  faqs: "FAQ", banners: "Banner", footer: "Footer", nav_items: "Menù",
  brand_pages: "Pagine marchio",
  ui: "Etichette interfaccia", site_settings: "Impostazioni", page_sections: "Sezioni pagina",
};

// Drill-down link to the right editor for an entity row. Sets the LangBar to the
// card's target locale BEFORE navigating, so the editor opens in translation mode
// (otherwise it'd inherit the lingering `current` — often the original language —
// and show the source/empty view, the same trap as /ui-strings opened on IT).
function DrillLink({ entity, locale }: { entity: string; locale: string }) {
  const { setCurrent } = useLocale();
  const route = ENTITY_ROUTE[entity];
  if (!route) return null;
  return <Link to={route} style={{ fontSize: 12 }} onClick={() => setCurrent(locale)}>apri →</Link>;
}

// Link to the editor of a per-record entity (for the "what's missing" list).
const EDIT_PATH: Record<string, (id: string) => string> = {
  products: id => `/products/${id}`,
  news: id => `/news/${id}`,
  policies: slug => `/policies/${slug}`,
};

export default function TranslationsDashboard() {
  const { locales, defaultCode } = useLocale();
  const [stats, setStats] = useState<StatRow[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    setLoading(true);
    // Live record counts for every entity that shows a coverage bar: per-record
    // (products/news/policies) + keyed chrome/taxonomy (faqs/banners/nav_items/
    // brands/categories/brand_pages). id column varies (policies use `slug`).
    const countSpecs: { entity: string; table: string; idCol: string }[] = [
      ...Object.keys(PER_RECORD).map(e => ({ entity: e, table: ENTITY_TABLE[e], idCol: e === "policies" ? "slug" : "id" })),
      ...Object.entries(KEYED_DENOM).map(([e, d]) => ({ entity: e, table: d.table, idCol: d.idCol || "id" })),
    ];
    Promise.all([
      sb.from("translation_stats").select("*"),
      ...countSpecs.map(s => sb.from(s.table).select(s.idCol, { count: "exact", head: true })),
    ]).then(([statsRes, ...countRes]) => {
      if (statsRes.error) setError(statsRes.error.message);
      else setStats((statsRes.data as StatRow[]) || []);
      const c: Record<string, number> = {};
      countSpecs.forEach((s, i) => { c[s.entity] = (countRes[i] as any).count ?? 0; });
      setCounts(c);
      setLoading(false);
    });
  }, [reloadKey]);

  const targets = locales.filter(l => l.code !== defaultCode);

  if (loading) return <div className="muted">Caricamento…</div>;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>🈯 Traduzioni</h1>
          <p className="sub">Stato delle traduzioni per lingua. Per tradurre, scegli la lingua nella barra in alto e apri la pagina/prodotto; oppure usa “Traduci con AI” qui sotto per partire da bozze.</p>
        </div>
      </div>

      {error && <div className="notice notice--err">{error}</div>}

      {targets.length === 0 && (
        <div className="card">
          <p className="muted" style={{ margin: 0 }}>
            Nessuna lingua di traduzione abilitata. Attiva una lingua in <Link to="/settings">Impostazioni → Lingue del sito</Link> per iniziare.
          </p>
        </div>
      )}

      {targets.map(loc => (
        <LocaleCard key={loc.code} loc={loc} stats={stats.filter(s => s.locale === loc.code)}
          counts={counts} defaultCode={defaultCode} onChanged={() => setReloadKey(k => k + 1)} />
      ))}
    </>
  );
}

function pct(translated: number, total: number): number {
  if (total <= 0) return 0;
  return Math.min(100, Math.round((translated / total) * 100));
}

function LocaleCard({ loc, stats, counts, defaultCode, onChanged }: {
  loc: Locale; stats: StatRow[]; counts: Record<string, number>; defaultCode: string; onChanged: () => void;
}) {
  const { setCurrent } = useLocale();
  const navigate = useNavigate();
  const byEntity = new Map(stats.map(s => [s.entity, s]));
  const totalTranslated = stats.reduce((n, r) => n + r.translated, 0);

  // per-record entities with records (coverage bar + AI bulk + drill-down)
  const perRecordEntities = Object.keys(PER_RECORD).filter(e => (counts[e] ?? 0) > 0);
  // keyed chrome/taxonomy entities (coverage bar from a fixed per-row field
  // count × live record count + drill-down to the single editor)
  const keyedEntities = Object.keys(KEYED_DENOM).filter(e => (counts[e] ?? 0) > 0);
  // ui strings: fixed denominator (number of registry keys), drill-down to /ui-strings
  const uiStat = byEntity.get("ui");
  // anything else present in stats we don't model explicitly → raw count fallback
  const modelled = new Set<string>([...perRecordEntities, ...keyedEntities, "pages", "ui"]);
  const otherEntities = stats.map(s => s.entity).filter(e => !modelled.has(e));

  return (
    <div className="card">
      <h3 style={{ margin: "0 0 4px" }}>{loc.label} <code>{loc.code.toUpperCase()}</code></h3>
      <p className="muted" style={{ fontSize: 13, margin: "0 0 14px" }}>{totalTranslated} campi tradotti in totale.</p>

      <table className="table">
        <thead><tr><th>Sezione</th><th style={{ width: 220 }}>Copertura</th><th style={{ width: 90 }}>Bozze</th><th></th></tr></thead>
        <tbody>
          {perRecordEntities.map(e => {
            const st = byEntity.get(e);
            const denom = (counts[e] ?? 0) * fieldsPerRecord(e);
            const translated = st?.translated ?? 0;
            const p = pct(translated, denom);
            return (
              <tr key={e}>
                <td>{ENTITY_LABEL[e] || e}</td>
                <td><CoverageBar translated={translated} total={denom} pct={p} /></td>
                <td>{(st?.draft ?? 0) > 0 ? <span className="badge">{st!.draft}</span> : "—"}</td>
                <td style={{ textAlign: "right" }}>
                  {BULK_ENTITIES.includes(e as any) && p < 100
                    ? <BulkAndMissing entity={e} locale={loc.code} defaultCode={defaultCode} onChanged={onChanged} />
                    : <DrillLink entity={e} locale={loc.code} />}
                </td>
              </tr>
            );
          })}

          {/* Pagine — gruppo collassabile con una riga per pagina (copertura reale) */}
          <PagesGroup locale={loc.code} />

          {keyedEntities.map(e => {
            const st = byEntity.get(e);
            const denom = (counts[e] ?? 0) * KEYED_DENOM[e].fieldCount;
            const translated = st?.translated ?? 0;
            return (
              <tr key={e}>
                <td>{ENTITY_LABEL[e] || e}</td>
                <td><CoverageBar translated={translated} total={denom} pct={pct(translated, denom)} /></td>
                <td>{(st?.draft ?? 0) > 0 ? <span className="badge">{st!.draft}</span> : "—"}</td>
                <td style={{ textAlign: "right" }}><DrillLink entity={e} locale={loc.code} /></td>
              </tr>
            );
          })}

          {/* UI strings — denominatore fisso = numero di chiavi del registro */}
          {(() => {
            const denom = UI_STRINGS.length;
            const translated = uiStat?.translated ?? 0;
            return (
              <tr key="ui">
                <td>{ENTITY_LABEL.ui}</td>
                <td><CoverageBar translated={translated} total={denom} pct={pct(translated, denom)} /></td>
                <td>{(uiStat?.draft ?? 0) > 0 ? <span className="badge">{uiStat!.draft}</span> : "—"}</td>
                {/* Le etichette UI hanno senso solo in modalità traduzione: il tasto
                    imposta la lingua di QUESTA card e poi apre /ui-strings, così
                    l'editor non atterra mai sulla pagina vuota (lingua = originale). */}
                <td style={{ textAlign: "right" }}>
                  <button className="ghost" style={{ padding: "2px 8px", fontSize: 12 }}
                    onClick={() => { setCurrent(loc.code); navigate("/ui-strings"); }}>
                    ✏️ Traduci →
                  </button>
                </td>
              </tr>
            );
          })()}

          {otherEntities.sort((a, b) => a.localeCompare(b)).map(e => {
            const st = byEntity.get(e)!;
            return (
              <tr key={e}>
                <td>{ENTITY_LABEL[e] || e}</td>
                <td className="muted" style={{ fontSize: 13 }}>{st.translated} tradotti</td>
                <td>{st.draft > 0 ? <span className="badge">{st.draft}</span> : "—"}</td>
                <td style={{ textAlign: "right" }}><DrillLink entity={e} locale={loc.code} /></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// Enumerate the page universe (fixed PAGE_SCHEMAS minus "news" + live custom/
// service_2a pages) and show per-page coverage for the locale, lazily on expand.
// Per-page translated = distinct scalar fields present in content_translations
// (entity='pages', entity_id=slug); denominator = scalar fields in the schema.
function PagesGroup({ locale }: { locale: string }) {
  const { setCurrent } = useLocale();
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<{ slug: string; label: string; translated: number; total: number }[] | null>(null);

  async function loadOnce() {
    if (rows) return;
    // live custom/service_2a pages (their schemas aren't in PAGE_SCHEMAS)
    const { data: live } = await sb.from("pages").select("slug,title,template").in("template", ["custom", "service_2a"]);
    const customSchemas: Record<string, PageSchema> = { custom: CUSTOM_PAGE_SCHEMA, service_2a: SERVICE_2A_SCHEMA };
    const universe: { slug: string; label: string; schema: PageSchema }[] = [];
    for (const s of PAGE_SCHEMAS) { if (s.slug !== "news") universe.push({ slug: s.slug, label: s.label, schema: s }); }
    for (const p of (live || []) as any[]) {
      const sch = customSchemas[p.template];
      if (sch && !universe.some(u => u.slug === p.slug)) universe.push({ slug: p.slug, label: p.title || p.slug, schema: sch });
    }
    // present scalar fields per slug
    const { data: tr } = await sb.from("content_translations").select("entity_id,field").eq("entity", "pages").eq("locale", locale);
    const present = new Map<string, Set<string>>();
    (tr || []).forEach((r: any) => { (present.get(r.entity_id) || present.set(r.entity_id, new Set()).get(r.entity_id)!).add(r.field); });
    setRows(universe.map(u => {
      const keys = pageScalarKeys(u.schema);
      const have = present.get(u.slug) || new Set();
      return { slug: u.slug, label: u.label, translated: keys.filter(k => have.has(k)).length, total: keys.length };
    }));
  }
  async function toggle() { const n = !open; setOpen(n); if (n) await loadOnce(); }

  const agg = rows ? rows.reduce((a, r) => ({ t: a.t + r.translated, d: a.d + r.total }), { t: 0, d: 0 }) : null;

  return (
    <>
      <tr>
        <td>{ENTITY_LABEL.pages}</td>
        <td>{agg ? <CoverageBar translated={agg.t} total={agg.d} pct={pct(agg.t, agg.d)} /> : <span className="muted" style={{ fontSize: 12 }}>—</span>}</td>
        <td>—</td>
        <td style={{ textAlign: "right" }}>
          <button className="ghost" style={{ padding: "2px 8px", fontSize: 12 }} onClick={toggle}>{open ? "Nascondi" : "Per pagina"}</button>
        </td>
      </tr>
      {open && rows && rows.map(r => (
        <tr key={r.slug}>
          <td style={{ paddingLeft: 24, fontSize: 13 }} className="muted">{r.label}</td>
          <td><CoverageBar translated={r.translated} total={r.total} pct={pct(r.translated, r.total)} /></td>
          <td>—</td>
          <td style={{ textAlign: "right" }}>
            <Link to={`/pages/${r.slug}`} style={{ fontSize: 12 }} onClick={() => setCurrent(locale)}>apri →</Link>
          </td>
        </tr>
      ))}
    </>
  );
}

function CoverageBar({ translated, total, pct }: { translated: number; total: number; pct: number }) {
  const color = pct >= 100 ? "var(--green)" : pct >= 50 ? "#caa300" : "var(--danger)";
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
      <div style={{ flex: 1, height: 8, background: "var(--line-soft)", borderRadius: 4, overflow: "hidden" }}>
        <div style={{ width: `${pct}%`, height: "100%", background: color }} />
      </div>
      <span className="muted" style={{ fontSize: 12, whiteSpace: "nowrap" }}>{translated}/{total} ({pct}%)</span>
    </div>
  );
}

// Per-entity "what's missing" expander + "translate all with AI" (drafts).
function BulkAndMissing({ entity, locale, defaultCode, onChanged }: {
  entity: string; locale: string; defaultCode: string; onChanged: () => void;
}) {
  const { setCurrent } = useLocale();
  const [open, setOpen] = useState(false);
  const [missing, setMissing] = useState<{ id: string; title: string }[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [prog, setProg] = useState<{ done: number; total: number } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const table = ENTITY_TABLE[entity];
  const specs = PER_RECORD[entity];
  // id column: products/news use uuid `id`; policies use `slug`.
  const idCol = entity === "policies" ? "slug" : "id";
  // a "title-ish" column to label rows in the missing list
  const titleCol = entity === "news" ? "title" : entity === "policies" ? "title" : "title";

  async function loadMissing() {
    setErr(null);
    const { data: recs, error: e1 } = await sb.from(table).select(`${idCol},${titleCol}`);
    if (e1) { setErr(e1.message); return; }
    const { data: tr, error: e2 } = await sb.from("content_translations")
      .select("entity_id").eq("entity", entity).eq("locale", locale).eq("field", "title");
    if (e2) { setErr(e2.message); return; }
    const have = new Set((tr || []).map((t: any) => String(t.entity_id)));
    setMissing((recs || [])
      .filter((r: any) => !have.has(String(r[idCol])))
      .map((r: any) => ({ id: String(r[idCol]), title: r[titleCol] || "(senza titolo)" })));
  }

  async function toggle() {
    const next = !open; setOpen(next);
    if (next && missing === null) await loadMissing();
  }

  async function bulkAI() {
    if (!confirm(`Tradurre con AI tutti i campi mancanti di "${ENTITY_LABEL[entity] || entity}" in ${locale.toUpperCase()}? Verranno create BOZZE da rivedere.`)) return;
    setBusy(true); setErr(null); setMsg(null); setProg(null);
    try {
      const cols = [idCol, ...specs.map(s => s.key)].join(",");
      const { data: records, error: e1 } = await sb.from(table).select(cols);
      if (e1) throw e1;
      const { data: existing, error: e2 } = await sb.from("content_translations")
        .select("entity_id,field").eq("entity", entity).eq("locale", locale);
      if (e2) throw e2;
      const have = new Set((existing || []).map((x: any) => `${x.entity_id}|${x.field}`));
      const todo: { id: string; key: string; kind: string; src: string }[] = [];
      for (const rec of (records || []) as any[]) {
        const rid = String(rec[idCol]);
        for (const sp of specs) {
          const v = rec[sp.key];
          if (v == null || String(v).trim() === "") continue;     // nothing to translate
          if (have.has(`${rid}|${sp.key}`)) continue;             // already translated
          todo.push({ id: rid, key: sp.key, kind: sp.kind, src: String(v) });
        }
      }
      if (!todo.length) { setMsg("Tutto già tradotto per questa lingua."); setBusy(false); return; }
      let done = 0;
      for (const item of todo) {
        const out = await aiTranslate(item.src, locale, { source: defaultCode, format: item.kind === "richtext" ? "html" : "text" });
        if (out) {
          const { error } = await sb.rpc("set_translation", {
            p_entity: entity, p_entity_id: item.id, p_field: item.key, p_locale: locale,
            p_value: out, p_source_hash: sourceHash(item.src), p_status: "draft",
          });
          if (error) throw error;
        }
        done++; setProg({ done, total: todo.length });
        await new Promise(r => setTimeout(r, 200));   // gentle on the AI proxy rate limit
      }
      setMsg(`Create ${done} bozze. Rivedile negli editor (icona 🈯) e conferma.`);
      setMissing(null);   // force re-fetch of "missing" next open
      onChanged();        // reload the dashboard stats
    } catch (e: any) {
      setErr(e?.message || String(e));
    } finally {
      setBusy(false); setProg(null);
    }
  }

  return (
    <div style={{ display: "inline-flex", flexDirection: "column", alignItems: "flex-end", gap: 4 }}>
      <div style={{ display: "inline-flex", gap: 6 }}>
        <button className="ghost" style={{ padding: "2px 8px", fontSize: 12 }} onClick={toggle}>{open ? "Nascondi" : "Cosa manca"}</button>
        <button className="ghost" style={{ padding: "2px 8px", fontSize: 12 }} onClick={bulkAI} disabled={busy}>
          {busy ? (prog ? `Traduco ${prog.done}/${prog.total}…` : "…") : "✨ Traduci con AI"}
        </button>
      </div>
      {msg && <span className="muted" style={{ fontSize: 11 }}>{msg}</span>}
      {err && <span style={{ fontSize: 11, color: "var(--danger)", maxWidth: 280, textAlign: "right" }}>{err}</span>}
      {open && missing && (
        <div style={{ textAlign: "left", maxWidth: 280, maxHeight: 200, overflowY: "auto", fontSize: 12, marginTop: 4 }}>
          {missing.length === 0
            ? <span className="muted">Nessun elemento senza traduzione (titolo). ✓</span>
            : <ul style={{ margin: 0, paddingLeft: 16 }}>
                {missing.slice(0, 50).map(m => (
                  <li key={m.id}><Link to={EDIT_PATH[entity](m.id)} onClick={() => setCurrent(locale)}>{m.title}</Link></li>
                ))}
                {missing.length > 50 && <li className="muted">…e altri {missing.length - 50}</li>}
              </ul>}
        </div>
      )}
    </div>
  );
}
