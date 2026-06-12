import { useEffect, useState } from "react";
import {
  DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext, useSortable, verticalListSortingStrategy, sortableKeyboardCoordinates, arrayMove,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { restrictToVerticalAxis, restrictToWindowEdges } from "@dnd-kit/modifiers";
import { sb } from "../lib/supabase";
import { useLocale, sourceHash } from "../lib/locale";
import { FieldRenderer, normalizeHrefsDeep, type Body } from "./FieldRenderer";
import type { FieldDef } from "../pages/pageSchemas";
import {
  BLOCK_SCHEMAS, BLOCK_TYPE_ORDER, TRANSLATABLE_BLOCK_FIELDS, TRANSLATABLE_CARD_FIELDS,
  type BlockType,
} from "../pages/sectionSchemas";
import { SECTION_ANCHORS } from "../sectionAnchorsRegistry";

// Self-service page-builder editor (migrations 0030 + 0031). A single drag-and-
// drop list mixing the page's FIXED sections (read-only anchors, reorderable but
// edited in the «Contenuti» tab) and the new BLOCKS (add/edit/delete). Dragging
// persists pages.section_order (tokens 'fixed:<key>' | 'block:<uuid>') so
// catalog.js reorders the live page (no redeploy). Translation mode: no reorder,
// just translate each block's texts.

interface SectionRow {
  id: string;
  block_type: string;
  status: string;
  sort_order: number;
  data: Body;
}

type Item =
  | { kind: "fixed"; token: string; label: string }
  | { kind: "block"; token: string; block: SectionRow };

function cryptoId(): string {
  try { return crypto.randomUUID(); }
  catch { return "c" + Math.random().toString(36).slice(2) + Date.now().toString(36); }
}

// Order [fixed anchors (registry order), blocks (sort_order)] then apply the
// saved token order (items not listed keep their relative position at the end).
function orderItems(base: Item[], order: string[] | null): Item[] {
  if (!order || !order.length) return base;
  const byTok = new Map(base.map(it => [it.token, it]));
  const out: Item[] = [];
  for (const tok of order) { const it = byTok.get(tok); if (it) { out.push(it); byTok.delete(tok); } }
  for (const it of base) if (byTok.has(it.token)) out.push(it);
  return out;
}

export default function SectionsEditor({ slug }: { slug: string }) {
  const { current, isDefault } = useLocale();
  const [items, setItems] = useState<Item[]>([]);
  const [tmap, setTmap] = useState<Record<string, Record<string, string>>>({});
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [orderMsg, setOrderMsg] = useState<string | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  // `guard` (passato solo dall'effetto di load) annulla l'applicazione dello
  // stato se slug/locale cambiano mentre il fetch è in volo (race last-writer).
  async function load(guard?: { v: boolean }) {
    setLoading(true); setErr(null);
    const [{ data: blocks, error }, { data: pageRow }] = await Promise.all([
      sb.from("page_sections").select("id,block_type,status,sort_order,data").eq("page_slug", slug).order("sort_order", { ascending: true }),
      sb.from("pages").select("section_order").eq("slug", slug).maybeSingle(),
    ]);
    if (guard && !guard.v) return;
    if (error) { setErr(error.message); setLoading(false); return; }
    const rows = (blocks as SectionRow[]) || [];
    const anchors = SECTION_ANCHORS[slug] || [];
    const base: Item[] = [
      ...anchors.map(a => ({ kind: "fixed" as const, token: `fixed:${a.key}`, label: a.label })),
      ...rows.map(b => ({ kind: "block" as const, token: `block:${b.id}`, block: b })),
    ];
    setItems(orderItems(base, (pageRow?.section_order as string[]) || null));
    if (!isDefault && rows.length) {
      const { data: trows } = await sb.from("content_translations")
        .select("entity_id,field,value").eq("entity", "page_sections").eq("locale", current)
        .in("entity_id", rows.map(r => r.id));
      const m: Record<string, Record<string, string>> = {};
      (trows || []).forEach((t: any) => { if (t.value == null) return; (m[t.entity_id] = m[t.entity_id] || {})[t.field] = t.value; });
      setTmap(m);
    } else setTmap({});
    setLoading(false);
  }
  useEffect(() => { const g = { v: true }; load(g); return () => { g.v = false; }; /* eslint-disable-next-line */ }, [slug, current, isDefault]);

  async function persistOrder(next: Item[]) {
    setErr(null);
    const tokens = next.map(it => it.token);
    const { error } = await sb.rpc("page_set_section_order", { p_slug: slug, p_order: tokens });
    if (error) { setErr(error.message); return; }
    const blockIds = next.filter(it => it.kind === "block").map(it => (it as Extract<Item, { kind: "block" }>).block.id);
    if (blockIds.length) await sb.rpc("page_sections_reorder", { p_page_slug: slug, p_ids: blockIds });
    setOrderMsg("Ordine salvato ✓ (live al ricaricamento del sito)"); setTimeout(() => setOrderMsg(null), 2500);
  }
  function onDragEnd(e: DragEndEvent) {
    const a = String(e.active.id), o = e.over ? String(e.over.id) : a;
    if (a === o) return;
    const from = items.findIndex(it => it.token === a), to = items.findIndex(it => it.token === o);
    if (from < 0 || to < 0) return;
    const next = arrayMove(items, from, to);
    setItems(next);            // optimistic
    persistOrder(next);
  }

  async function addBlock(type: BlockType) {
    setAdding(false); setErr(null);
    const { error } = await sb.rpc("page_section_upsert", {
      p_id: null, p_page_slug: slug, p_block_type: type, p_data: {}, p_status: "published", p_sort_order: null,
    });
    if (error) { setErr(error.message); return; }
    await load();
  }
  async function remove(id: string) {
    if (!confirm("Eliminare questa sezione? L'azione è definitiva.")) return;
    const { error } = await sb.rpc("page_section_delete", { p_id: id });
    if (error) { setErr(error.message); return; }
    await load();
  }

  if (loading) return <div className="muted">Caricamento sezioni…</div>;

  // Translation mode: no reorder/anchors — just translate the blocks' texts.
  if (!isDefault) {
    const blocks = items.filter(it => it.kind === "block") as Extract<Item, { kind: "block" }>[];
    return (
      <>
        {err && <div className="notice notice--err">{err}</div>}
        <div className="card" style={{ borderLeft: "3px solid var(--accent, #205C16)" }}>
          <p className="muted" style={{ fontSize: 13, margin: 0 }}>
            Stai traducendo le sezioni in <b>{current.toUpperCase()}</b>. Ordine, aggiunta e sezioni fisse
            si gestiscono sull'originale; qui traduci solo i <b>testi dei blocchi</b>.
          </p>
        </div>
        {blocks.length === 0 && <div className="card"><p className="muted" style={{ margin: 0 }}>Nessun blocco da tradurre.</p></div>}
        {blocks.map(it => (
          <BlockCard key={it.block.id} block={it.block} slug={slug} translating locale={current}
            tvals={tmap[it.block.id] || {}} onDelete={() => {}} onSaved={load} />
        ))}
      </>
    );
  }

  return (
    <>
      <div className="card" style={{ background: "var(--bg)" }}>
        <p className="muted" style={{ fontSize: 13, margin: 0 }}>
          🧱 Trascina (⠿) per riordinare <b>tutte</b> le sezioni della pagina — sia le <b>fisse</b> (🔒, i cui
          testi si modificano nel tab «Contenuti») sia i <b>blocchi</b> che aggiungi qui. L'ordine va <b>online
          subito</b> al ricaricamento della pagina.
        </p>
        {orderMsg && <p className="muted" style={{ fontSize: 12, margin: "6px 0 0", color: "var(--accent,#205C16)" }}>{orderMsg}</p>}
      </div>

      {err && <div className="notice notice--err">{err}</div>}

      {items.length === 0 && (
        <div className="card"><p className="muted" style={{ margin: 0 }}>Nessuna sezione. Aggiungi un blocco qui sotto.</p></div>
      )}

      <DndContext sensors={sensors} collisionDetection={closestCenter}
        modifiers={[restrictToVerticalAxis, restrictToWindowEdges]} onDragEnd={onDragEnd}>
        <SortableContext items={items.map(it => it.token)} strategy={verticalListSortingStrategy}>
          {items.map(it => (
            <Sortable key={it.token} id={it.token}>
              {it.kind === "fixed"
                ? <FixedAnchorRow label={it.label} />
                : <BlockCard block={it.block} slug={slug} translating={false} locale={current}
                    tvals={{}} onDelete={() => remove(it.block.id)} onSaved={load} />}
            </Sortable>
          ))}
        </SortableContext>
      </DndContext>

      <div className="card">
        {!adding ? (
          <button onClick={() => setAdding(true)}>+ Aggiungi sezione</button>
        ) : (
          <>
            <label>Scegli il tipo di sezione</label>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
              {BLOCK_TYPE_ORDER.map(t => (
                <button key={t} className="ghost" onClick={() => addBlock(t)} title={BLOCK_SCHEMAS[t].hint}>
                  {BLOCK_SCHEMAS[t].emoji} {BLOCK_SCHEMAS[t].label}
                </button>
              ))}
              <button className="ghost" style={{ color: "var(--muted)" }} onClick={() => setAdding(false)}>Annulla</button>
            </div>
          </>
        )}
      </div>
    </>
  );
}

function Sortable({ id, children }: { id: string; children: React.ReactNode }) {
  const s = useSortable({ id });
  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(s.transform), transition: s.transition,
    opacity: s.isDragging ? 0.5 : 1, display: "flex", alignItems: "stretch", gap: 8,
  };
  return (
    <div ref={s.setNodeRef} style={style}>
      <span {...s.attributes} {...s.listeners} title="Trascina per riordinare"
        style={{ cursor: "grab", padding: "0 6px", display: "flex", alignItems: "center", color: "var(--muted)", fontSize: 18, touchAction: "none" }}>⠿</span>
      <div style={{ flex: 1, minWidth: 0 }}>{children}</div>
    </div>
  );
}

function FixedAnchorRow({ label }: { label: string }) {
  return (
    <div className="card" style={{ display: "flex", alignItems: "center", gap: 10 }}>
      <span style={{ fontSize: 18 }}>🔒</span>
      <div>
        <div style={{ fontWeight: 600 }}>{label}</div>
        <div className="muted" style={{ fontSize: 12 }}>Sezione fissa — i contenuti si modificano nel tab «Contenuti». Qui puoi solo riordinarla.</div>
      </div>
    </div>
  );
}

function BlockCard({ block, slug, translating, locale, tvals, onDelete, onSaved }: {
  block: SectionRow; slug: string; translating: boolean; locale: string;
  tvals: Record<string, string>; onDelete: () => void; onSaved: () => void;
}) {
  const schema = BLOCK_SCHEMAS[block.block_type as BlockType];
  const [data, setData] = useState<Body>(block.data || {});
  const [status, setStatus] = useState<string>(block.status || "published");
  const [tdraft, setTdraft] = useState<Record<string, string>>(tvals);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => { setData(block.data || {}); setStatus(block.status || "published"); }, [block]);
  useEffect(() => { setTdraft(tvals); }, [tvals]);

  if (!schema) {
    return <div className="card"><div className="notice notice--err">Tipo di sezione sconosciuto: {block.block_type}</div></div>;
  }

  async function saveDefault() {
    setSaving(true); setErr(null);
    const out = normalizeHrefsDeep(data);
    if (Array.isArray(out.cards)) {
      out.cards = out.cards.map((c: any) => (c && typeof c === "object" && !c.cid) ? { ...c, cid: cryptoId() } : c);
    }
    const { error } = await sb.rpc("page_section_upsert", {
      p_id: block.id, p_page_slug: slug, p_block_type: block.block_type, p_data: out, p_status: status, p_sort_order: null,
    });
    setSaving(false);
    if (error) { setErr(error.message); return; }
    setData(out); setSaved(true); setTimeout(() => setSaved(false), 2000);
    onSaved();
  }

  async function pushTr(field: string, source: any, value: any) {
    const src = source == null ? "" : String(source);
    const cleared = value == null || value === "";
    if (!src && cleared) return;
    const { error } = await sb.rpc("set_translation", {
      p_entity: "page_sections", p_entity_id: block.id, p_field: field, p_locale: locale,
      p_value: cleared ? null : String(value), p_source_hash: cleared ? null : sourceHash(src), p_status: "reviewed",
    });
    if (error) throw error;
  }

  async function saveTranslation() {
    setSaving(true); setErr(null);
    try {
      for (const f of (TRANSLATABLE_BLOCK_FIELDS[block.block_type as BlockType] || [])) await pushTr(f, data[f], tdraft[f]);
      if (Array.isArray(data.cards)) {
        for (const c of data.cards) {
          if (!c || !c.cid) continue;
          for (const cf of TRANSLATABLE_CARD_FIELDS) await pushTr(`card.${c.cid}.${cf}`, c[cf], tdraft[`card.${c.cid}.${cf}`]);
        }
      }
      setSaved(true); setTimeout(() => setSaved(false), 2000); onSaved();
    } catch (e: any) { setErr(e?.message || String(e)); }
    finally { setSaving(false); }
  }

  const cardsField = schema.fields.find(f => f.key === "cards");
  const cardItemDefs: FieldDef[] = (cardsField?.itemFields || []);

  return (
    <div className="card">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12, gap: 8 }}>
        <h3 style={{ margin: 0 }}>{schema.emoji} {schema.label}</h3>
        {!translating && (
          <div style={{ display: "flex", gap: 4, alignItems: "center" }}>
            <select value={status} onChange={e => setStatus(e.target.value)} style={{ maxWidth: 160, fontSize: 13 }}>
              <option value="published">Pubblicata</option>
              <option value="draft">Bozza</option>
            </select>
            <button type="button" className="ghost" style={{ padding: "2px 8px", color: "var(--danger)" }} onClick={onDelete}>×</button>
          </div>
        )}
      </div>

      {translating ? (
        <>
          {(TRANSLATABLE_BLOCK_FIELDS[block.block_type as BlockType] || []).map(fk => {
            const fd = schema.fields.find(f => f.key === fk);
            if (!fd) return null;
            return (
              <FieldRenderer key={fk} field={fd} translating value={tdraft[fk]} sourceValue={data[fk]}
                onChange={v => setTdraft(prev => ({ ...prev, [fk]: v }))} />
            );
          })}
          {Array.isArray(data.cards) && data.cards.length > 0 && (
            <div style={{ marginTop: 8 }}>
              <label>Schede</label>
              {data.cards.map((c: any, ci: number) => (
                <div key={c?.cid || ci} style={{ border: "1px solid var(--line-soft)", borderRadius: "var(--radius-sm)", padding: 12, marginBottom: 8 }}>
                  <div className="muted" style={{ fontSize: 12, marginBottom: 6 }}>Scheda #{ci + 1}</div>
                  {!c?.cid
                    ? <div className="muted" style={{ fontSize: 12 }}>Salva prima questa scheda sull'originale per poterla tradurre.</div>
                    : cardItemDefs.filter(f => TRANSLATABLE_CARD_FIELDS.includes(f.key)).map(f => {
                        const key = `card.${c.cid}.${f.key}`;
                        return (
                          <FieldRenderer key={key} field={f} translating value={tdraft[key]} sourceValue={c[f.key]}
                            onChange={v => setTdraft(prev => ({ ...prev, [key]: v }))} />
                        );
                      })}
                </div>
              ))}
            </div>
          )}
        </>
      ) : (
        schema.fields.map(f => (
          <FieldRenderer key={f.key} field={f} value={data[f.key]} pageSlug={slug}
            onChange={v => setData(prev => ({ ...prev, [f.key]: v }))} />
        ))
      )}

      {err && <div className="notice notice--err" style={{ marginTop: 8 }}>{err}</div>}
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 8 }}>
        <button className="primary" disabled={saving} onClick={translating ? saveTranslation : saveDefault}>
          {saving ? "Salvataggio…" : "Salva sezione"}
        </button>
        {saved && <span className="muted" style={{ fontSize: 12 }}>Salvato ✓ (live al ricaricamento del sito)</span>}
      </div>
    </div>
  );
}
