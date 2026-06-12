import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  DndContext, DragOverlay, KeyboardSensor, PointerSensor,
  closestCenter, useSensor, useSensors,
  type DragEndEvent, type DragMoveEvent, type DragStartEvent,
} from "@dnd-kit/core";
import {
  SortableContext, useSortable, verticalListSortingStrategy,
  sortableKeyboardCoordinates,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { restrictToWindowEdges } from "@dnd-kit/modifiers";
import { sb } from "../lib/supabase";
import { notifyPublish } from "../lib/createEntity";
import { useLocale } from "../lib/locale";
import ListTranslationEditor from "../components/ListTranslationEditor";
import ImagePicker from "../components/ImagePicker";
import type { FieldDef } from "./pageSchemas";
import { SERVICE_2A_SCHEMA } from "./menuPageSchemas";
import { sectionHeadingLabel } from "../lib/sectionLabel";
import {
  SELECT, rowToNode, nodeToRow, LINK_TYPE_META,
  type NavNode, type LinkType, type CategoryRef, type BrandRef, type PageRef,
} from "../lib/navItems";
import {
  flattenTree, getProjection, getDescendantIds, commitMove, emptyNode,
  type FlatRow, type Projection,
} from "../lib/navTree";

const INDENT = 26;

interface RefData {
  cats: Record<string, CategoryRef>;
  catList: CategoryRef[];
  brands: Record<string, BrandRef>;
  brandList: BrandRef[];
  pages: PageRef[];
}

export default function MenuManager() {
  const { isDefault } = useLocale();
  const [nodes, setNodes] = useState<NavNode[] | null>(null);
  const [ref, setRef] = useState<RefData | null>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [offsetX, setOffsetX] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [error, setError] = useState<string | null>(null);
  const snapshot = useRef<NavNode[] | null>(null);

  const load = useCallback(async () => {
    setError(null);
    const [n, c, b, p] = await Promise.all([
      sb.from("nav_items").select(SELECT).order("sort_order"),
      sb.from("categories").select("id,slug,name,kind,parent_id,url_segment,sort_order").order("sort_order"),
      sb.from("brands").select("id,slug,name").order("group_name").order("sort_order"),
      sb.from("pages").select("slug,title,template,status"),
    ]);
    if (n.error) { setError(n.error.message); setNodes([]); return; }
    setNodes((n.data ?? []).map(rowToNode));
    const cats = (c.data ?? []) as CategoryRef[];
    const brands = (b.data ?? []) as BrandRef[];
    const pages: PageRef[] = (p.data ?? []).map((r: any) => ({
      slug: r.slug, label: r.title || r.slug,
      is2a: r.template === "service_2a", status: r.status,
    }));
    setRef({
      cats: Object.fromEntries(cats.map((x) => [x.id, x])),
      catList: cats,
      brands: Object.fromEntries(brands.map((x) => [x.id, x])),
      brandList: brands,
      pages: pages.sort((a, z) => a.slug.localeCompare(z.slug)),
    });
  }, []);
  useEffect(() => { load(); }, [load]);

  const flat: FlatRow[] = useMemo(
    () => (nodes ? flattenTree(nodes, collapsed) : []),
    [nodes, collapsed],
  );
  const ids = useMemo(() => flat.map((f) => f.id), [flat]);
  const projection: Projection | null = useMemo(() => {
    if (!activeId) return null;
    const over = flat.find((f) => f.id === activeId);
    return over ? getProjection(flat, activeId, activeId, offsetX, INDENT) : null;
  }, [activeId, offsetX, flat]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const parentOf = useCallback(
    (id: string) => (nodes || []).find((n) => n.id === id) ?? null,
    [nodes],
  );

  function patchNode(id: string, patch: Partial<NavNode>) {
    setNodes((cur) => (cur || []).map((n) => (n.id === id ? { ...n, ...patch } : n)));
    setDirty(true);
  }

  function onDragStart(e: DragStartEvent) {
    if (!snapshot.current && nodes) snapshot.current = nodes.map((n) => ({ ...n }));
    setActiveId(String(e.active.id));
    setSelectedId(String(e.active.id));
  }
  function onDragMove(e: DragMoveEvent) { setOffsetX(e.delta.x); }
  function onDragEnd(e: DragEndEvent) {
    const aId = String(e.active.id);
    const overId = e.over ? String(e.over.id) : aId;
    const proj = getProjection(flat, aId, overId, offsetX, INDENT);
    setActiveId(null); setOffsetX(0);
    if (!nodes) return;
    const { nodes: next, changed } = commitMove(nodes, flat, aId, proj);
    if (changed.length) { setNodes(next); setDirty(true); }
  }

  function addRoot() {
    if (!nodes) return;
    const maxSo = Math.max(0, ...nodes.filter((n) => !n.parentId).map((n) => n.sortOrder));
    const node = emptyNode(null, maxSo + 10);
    setNodes([...nodes, node]); setSelectedId(node.id); setDirty(true);
  }
  function addChild(parentId: string) {
    if (!nodes) return;
    const sibs = nodes.filter((n) => n.parentId === parentId);
    const node = emptyNode(parentId, (Math.max(0, ...sibs.map((s) => s.sortOrder)) || 0) + 10);
    setNodes([...nodes, node]); setSelectedId(node.id);
    setCollapsed((c) => { const n = new Set(c); n.delete(parentId); return n; });
    setDirty(true);
  }
  async function removeNode(id: string) {
    if (!nodes) return;
    const subtree = getDescendantIds(nodes, id);
    subtree.add(id);
    const n = nodes.find((x) => x.id === id)!;
    if (!confirm(`Eliminare "${n.label}"${subtree.size > 1 ? ` e le ${subtree.size - 1} voci annidate` : ""}?`)) return;
    // Persisted rows go now (FK on delete cascade removes children); temp
    // rows (never saved) just drop from state.
    const persisted = [...subtree].filter((sid) => !sid.startsWith("tmp_"));
    if (persisted.length) {
      const { error } = await sb.from("nav_items").delete().in("id", persisted);
      if (error) { setError(error.message); return; }
    }
    setNodes(nodes.filter((x) => !subtree.has(x.id)));
    if (selectedId && subtree.has(selectedId)) setSelectedId(null);
  }

  async function saveTree() {
    if (!nodes || !ref) return;
    setSaving(true); setError(null);
    try {
      const byId = new Map(nodes.map((n) => [n.id, n]));
      const pOf = (id: string) => byId.get(id) ?? null;
      // 1. INSERT new rows (tmp_ ids) parent-first so FK + parent refs resolve.
      const idMap = new Map<string, string>();
      const ordered = topoSort(nodes);
      for (const n of ordered) {
        if (!n.id.startsWith("tmp_")) continue;
        const realParent = n.parentId && n.parentId.startsWith("tmp_")
          ? idMap.get(n.parentId) ?? null : n.parentId;
        const payload = nodeToRow({ ...n, parentId: realParent }, ref.cats, ref.brands, pOf);
        const { data, error } = await sb.from("nav_items").insert(payload).select("id").single();
        if (error) throw error;
        idMap.set(n.id, data.id as string);
      }
      // 2. UPDATE content of existing rows (label/link_type/target/href/active).
      for (const n of nodes) {
        if (n.id.startsWith("tmp_")) continue;
        const payload = nodeToRow(n, ref.cats, ref.brands, pOf);
        const { error } = await sb.from("nav_items")
          .update({ label: payload.label, link_type: payload.link_type,
            href: payload.href, page_slug: payload.page_slug,
            category_id: payload.category_id, brand_id: payload.brand_id,
            catalog_condition: payload.catalog_condition,
            image_path: payload.image_path, is_mega: payload.is_mega,
            active: payload.active })
          .eq("id", n.id);
        if (error) throw error;
      }
      // 3. Atomic reorder/re-parent for the WHOLE tree via the RPC (one txn,
      //    deferred uniqueness, cycle-guarded). tmp ids → real ids.
      const ops = nodes.map((n) => ({
        id: n.id.startsWith("tmp_") ? idMap.get(n.id) : n.id,
        parent_id: n.parentId
          ? (n.parentId.startsWith("tmp_") ? idMap.get(n.parentId) : n.parentId)
          : null,
        sort_order: n.sortOrder,
      })).filter((o) => o.id);
      const { error: rerr } = await sb.rpc("nav_items_reorder", { p_ops: ops });
      if (rerr) throw rerr;
      snapshot.current = null;
      setDirty(false);
      setSavedAt(new Date());
      await load();
    } catch (e: any) {
      setError(e?.message || String(e));
      if (snapshot.current) { setNodes(snapshot.current.map((n) => ({ ...n }))); }
    } finally {
      setSaving(false);
    }
  }

  if (nodes === null || ref === null) return <div className="muted">Caricamento…</div>;
  const selected = selectedId ? nodes.find((n) => n.id === selectedId) ?? null : null;

  // i18n: translation mode — translate the menu labels (nav_items.label). The
  // structure (order, nesting, links, targets) is language-agnostic (edited on
  // the original). Only persisted nodes (real uuid, not tmp_) can be translated.
  if (!isDefault) {
    return (
      <>
        <div className="page-head"><div><h1>🈯 Menu sito — traduzione</h1></div></div>
        <ListTranslationEditor entity="nav_items" emptyHint="Nessuna voce di menù da tradurre." items={(nodes || [])
          .filter(n => !n.id.startsWith("tmp_"))
          .map(n => ({ id: n.id, title: n.label || "(voce)",
            fields: [{ key: "label", label: "Etichetta voce", kind: "text", source: n.label }] }))} />
      </>
    );
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>🧭 Menu sito</h1>
          <p className="sub">Trascina per riordinare e annidare. La struttura guida il
            megamenu E i filtri laterali del catalogo (stessa sorgente).</p>
        </div>
        <div>
          {savedAt && <span className="muted" style={{ fontSize: 12, marginRight: 12 }}>
            Salvato {savedAt.toLocaleTimeString("it-IT")}</span>}
          <button className="ghost" onClick={addRoot} style={{ marginRight: 8 }}>+ Voce principale</button>
          <button className="primary" onClick={saveTree} disabled={!dirty || saving}>
            {saving ? "Salvataggio…" : "Salva ordine"}</button>
        </div>
      </div>
      {error && <div className="notice notice--err">{error}</div>}

      <div style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr", gap: 20, alignItems: "start" }}>
        <div className="card">
          {/* NB: niente restrictToVerticalAxis — azzererebbe delta.x, da cui
              dipende il calcolo del livello di annidamento (navTree.getProjection). */}
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            modifiers={[restrictToWindowEdges]}
            onDragStart={onDragStart}
            onDragMove={onDragMove}
            onDragEnd={onDragEnd}
            onDragCancel={() => { setActiveId(null); setOffsetX(0); }}
          >
            <SortableContext items={ids} strategy={verticalListSortingStrategy}>
              {flat.map((row) => (
                <Row
                  key={row.id}
                  row={row}
                  refData={ref}
                  selected={row.id === selectedId}
                  dragging={row.id === activeId}
                  depthOverride={row.id === activeId && projection ? projection.depth : row.depth}
                  onSelect={() => setSelectedId(row.id)}
                  onAddChild={() => addChild(row.id)}
                  onRemove={() => removeNode(row.id)}
                  onToggle={() => setCollapsed((c) => {
                    const n = new Set(c);
                    n.has(row.id) ? n.delete(row.id) : n.add(row.id);
                    return n;
                  })}
                />
              ))}
            </SortableContext>
            <DragOverlay>{activeId
              ? <div className="card" style={{ padding: "8px 12px", opacity: 0.9 }}>
                  {nodes.find((n) => n.id === activeId)?.label}</div>
              : null}</DragOverlay>
          </DndContext>
          {!flat.length && <p className="muted">Nessuna voce. Aggiungi la prima con "+ Voce principale".</p>}
        </div>

        <div style={{ position: "sticky", top: 16 }}>
          {selected
            ? <Inspector
                key={selected.id}
                node={selected}
                refData={ref}
                parentOf={parentOf}
                onChange={(patch) => patchNode(selected.id, patch)}
                onRefReload={load}
              />
            : <div className="card"><p className="muted">Seleziona una voce per modificarne
                etichetta, tipo di collegamento e destinazione.</p></div>}
        </div>
      </div>
    </>
  );
}

// ── Sortable tree row ──────────────────────────────────────────────────────
const Row = (function () {
  function RowInner(props: {
    row: FlatRow; refData: RefData; selected: boolean; dragging: boolean;
    depthOverride: number;
    onSelect: () => void; onAddChild: () => void; onRemove: () => void; onToggle: () => void;
  }) {
    const { row, selected, dragging, depthOverride } = props;
    const s = useSortable({ id: row.id });
    const style: React.CSSProperties = {
      transform: CSS.Transform.toString(s.transform),
      transition: s.transition,
      paddingLeft: 8 + depthOverride * INDENT,
      opacity: dragging ? 0.4 : 1,
    };
    const n = row.node;
    const meta = LINK_TYPE_META[n.linkType];
    return (
      <div
        ref={s.setNodeRef}
        style={style}
        className={"navrow" + (selected ? " navrow--sel" : "")}
        onClick={props.onSelect}
      >
        <span {...s.attributes} {...s.listeners}
          title="Trascina" style={{ cursor: "grab", padding: "0 8px", color: "var(--muted)" }}>⠿</span>
        {row.hasChildren
          ? <button className="ghost" style={{ padding: "0 6px" }}
              onClick={(e) => { e.stopPropagation(); props.onToggle(); }}>
              {row.collapsed ? "▸" : "▾"}</button>
          : <span style={{ display: "inline-block", width: 22 }} />}
        <span style={{ flex: 1 }}>
          <b>{n.label || <span className="muted">(senza etichetta)</span>}</b>
          <span className="muted" style={{ fontSize: 12, marginLeft: 8 }}>
            {meta.label}{n.isMega ? " · mega" : ""}{!n.active ? " · nascosto" : ""}</span>
        </span>
        <span className="actions" onClick={(e) => e.stopPropagation()}>
          <button type="button" className="linklike" onClick={props.onAddChild}>+ sotto</button>{" · "}
          <button type="button" className="linklike danger" onClick={props.onRemove} style={{ color: "var(--danger)" }}>elimina</button>
        </span>
      </div>
    );
  }
  // forwardRef not needed (no parent ref); name kept for readability.
  return RowInner;
})();

// ── Inspector ──────────────────────────────────────────────────────────────
function Inspector(props: {
  node: NavNode; refData: RefData;
  parentOf: (id: string) => NavNode | null;
  onChange: (patch: Partial<NavNode>) => void;
  onRefReload: () => Promise<void> | void;
}) {
  // NB: il prop NON può chiamarsi `ref` (riservato da React: su un componente
  // funzione non finisce in props → era undefined → `ref.catList` crashava in
  // schermo bianco a ogni selezione voce). Rinominato `refData`, aliasato a
  // `ref` nel corpo per minimizzare le modifiche.
  const { node, refData: ref } = props;
  const [creating, setCreating] = useState<null | "cat2b" | "cat3a" | "brand" | "page2a">(null);
  const set = (patch: Partial<NavNode>) => props.onChange(patch);

  const parent = node.parentId ? props.parentOf(node.parentId) : null;
  const parentCat = parent?.categoryId ? ref.cats[parent.categoryId] : null;
  // For a 3A pick, only sub-categories whose parent matches the 2B parent's
  // category (and same condition) make sense.
  const subOptions = ref.catList.filter(
    (c) => c.parent_id && (!parentCat || c.parent_id === parentCat.id),
  );
  const macroOptions = ref.catList.filter((c) => !c.parent_id && c.url_segment);

  return (
    <div className="card">
      <h3 style={{ marginTop: 0 }}>Voce di menu</h3>

      <label>Etichetta</label>
      <input type="text" value={node.label}
        onChange={(e) => set({ label: e.target.value })} />

      <label style={{ marginTop: 14 }}>Tipo di collegamento</label>
      <select value={node.linkType}
        onChange={(e) => set({ linkType: e.target.value as LinkType })}>
        <optgroup label="Pagina statica">
          <option value="page">Pagina del sito</option>
          <option value="page_2a">Pagina servizio</option>
        </optgroup>
        <optgroup label="Categoria del catalogo">
          <option value="category_2b">Macro-categoria</option>
          <option value="category_3a">Sotto-categoria</option>
        </optgroup>
        <optgroup label="Marchi">
          <option value="brand_3b">Pagina marchio</option>
          <option value="brand_index">Indice marchi (auto)</option>
        </optgroup>
        <optgroup label="Altro">
          <option value="url">URL libero</option>
          <option value="group">Intestazione (no link)</option>
        </optgroup>
      </select>
      <p style={{ fontSize: 12, color: "#667", margin: "6px 0 0" }}>
        <strong>Pagina statica</strong>: pagine del sito o pagine servizio.{" "}
        <strong>Categoria del catalogo</strong>: macro-categoria (es. Trattori) o
        sotto-categoria (es. Trattori Standard) — la sotto-categoria popola il mega-menù
        e i filtri laterali della pagina catalogo.
      </p>

      {/* ── conditional target ── */}
      {node.linkType === "url" && (
        <div style={{ marginTop: 12 }}>
          <label>URL</label>
          <input type="text" value={node.href ?? ""} placeholder="/contatti/ oppure https://…"
            onChange={(e) => set({ href: e.target.value })} />
        </div>
      )}

      {(node.linkType === "page" || node.linkType === "page_2a") && (
        <div style={{ marginTop: 12 }}>
          <label>Pagina</label>
          <select value={node.pageSlug ?? ""} onChange={(e) => set({ pageSlug: e.target.value })}>
            <option value="">— scegli —</option>
            {ref.pages
              .filter((p) => (node.linkType === "page_2a" ? p.is2a : !p.is2a))
              .map((p) => <option key={p.slug} value={p.slug}>{p.label} ({p.slug})</option>)}
          </select>
          {/* C: avviso se la pagina linkata non è ancora pubblicata → il link
              /<slug>/ va in 404 finché non la pubblichi e ricostruisci il sito. */}
          {(() => {
            const lp = node.pageSlug ? ref.pages.find((p) => p.slug === node.pageSlug) : null;
            if (!lp || !lp.status || lp.status === "published") return null;
            return (
              <p style={{ fontSize: 12, marginTop: 8, padding: "8px 10px", borderRadius: 6,
                background: "#fff7ed", color: "#9a3412", border: "1px solid #fed7aa" }}>
                ⚠️ La pagina «{lp.label}» è in <strong>bozza</strong>: questo collegamento
                aprirà una pagina <strong>404</strong> finché non la pubblichi (stato →
                Pubblicato). Dopo la pubblicazione va online <strong>automaticamente</strong>.
              </p>
            );
          })()}
          {node.linkType === "page_2a" && (
            <>
              <button className="ghost" style={{ marginTop: 8 }}
                onClick={() => setCreating("page2a")}>+ Crea pagina servizio</button>
              {node.pageSlug && (
                <Service2AEditor slug={node.pageSlug} onClose={() => props.onRefReload()} />
              )}
            </>
          )}
        </div>
      )}

      {(node.linkType === "category_2b" || node.linkType === "category_3a") && (
        <div style={{ marginTop: 12 }}>
          <label>Condizione catalogo</label>
          <select value={node.catalogCondition ?? ""}
            onChange={(e) => set({ catalogCondition: (e.target.value || null) as any })}>
            <option value="">— scegli —</option>
            <option value="usato">Usato</option>
            <option value="nuovo">Nuovo</option>
            <option value="noleggio">Noleggio</option>
          </select>
          <label style={{ marginTop: 10 }}>
            {node.linkType === "category_2b" ? "Macro-categoria" : "Sotto-categoria"}
          </label>
          <select value={node.categoryId ?? ""} onChange={(e) => set({ categoryId: e.target.value || null })}>
            <option value="">— scegli —</option>
            {(node.linkType === "category_2b" ? macroOptions : subOptions).map((c) => (
              <option key={c.id} value={c.id}>{c.name} ({c.slug})</option>
            ))}
          </select>
          <button className="ghost" style={{ marginTop: 8 }}
            onClick={() => setCreating(node.linkType === "category_2b" ? "cat2b" : "cat3a")}>
            + Crea categoria
          </button>
        </div>
      )}

      {node.linkType === "brand_3b" && (
        <div style={{ marginTop: 12 }}>
          <label>Marchio</label>
          <select value={node.brandId ?? ""} onChange={(e) => set({ brandId: e.target.value || null })}>
            <option value="">— scegli —</option>
            {ref.brandList.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
          <button className="ghost" style={{ marginTop: 8 }}
            onClick={() => setCreating("brand")}>+ Crea marchio</button>
        </div>
      )}

      <div className="form-grid" style={{ marginTop: 16 }}>
        <label style={{ display: "flex", gap: 6, alignItems: "center", textTransform: "none", letterSpacing: 0, fontWeight: 400 }}>
          <input type="checkbox" checked={node.isMega} style={{ width: "auto" }}
            onChange={(e) => set({ isMega: e.target.checked })} />
          Megamenu largo
        </label>
        <label style={{ display: "flex", gap: 6, alignItems: "center", textTransform: "none", letterSpacing: 0, fontWeight: 400 }}>
          <input type="checkbox" checked={node.active} style={{ width: "auto" }}
            onChange={(e) => set({ active: e.target.checked })} />
          Visibile
        </label>
      </div>

      {(node.linkType === "url" || node.linkType === "page_2a") && (
        <div style={{ marginTop: 12 }}>
          <label>Immagine (per le card SERVIZI)</label>
          <ImagePicker value={node.imagePath} onChange={(p) => set({ imagePath: p })}
            defaultTag="menu" altPlaceholder="icona card" />
        </div>
      )}

      <p className="muted" style={{ fontSize: 12, marginTop: 14 }}>
        URL generato: <code>{node.href || "—"}</code>{" "}
        {node.seedKey && <>· <span title="voce del menu originale">seed</span></>}
      </p>

      {creating && (
        <CreateTarget kind={creating} refData={ref}
          parentCategoryId={parentCat?.id ?? null}
          onCancel={() => setCreating(null)}
          onCreated={async (linkPatch) => {
            setCreating(null);
            await props.onRefReload();
            set(linkPatch);
            notifyPublish();   // auto-rebuild: nuova categoria/marchio/2A = pagina statica
          }} />
      )}
    </div>
  );
}

// ── Inline create (categories / brands / 2A page) ──────────────────────────
function CreateTarget(props: {
  kind: "cat2b" | "cat3a" | "brand" | "page2a";
  refData: RefData;
  parentCategoryId: string | null;
  onCancel: () => void;
  onCreated: (patch: Partial<NavNode>) => void;
}) {
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [seg, setSeg] = useState("");
  const [cond, setCond] = useState<"usato" | "nuovo">("usato");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function go() {
    setBusy(true); setErr(null);
    try {
      if (props.kind === "brand") {
        const { data, error } = await sb.from("brands")
          .insert({ name, slug: slug || undefined, group_name: "Generale", sort_order: 100 })
          .select("id").single();
        if (error) throw error;
        props.onCreated({ linkType: "brand_3b", brandId: data.id });
        return;
      }
      if (props.kind === "page2a") {
        const s = slug.replace(/^\/+|\/+$/g, "");
        if (!s.startsWith("servizi/")) { setErr("Lo slug deve iniziare con 'servizi/'."); setBusy(false); return; }
        const { error } = await sb.from("pages").insert({
          slug: s, title: name || s, body_json: {},
          template: "service_2a", status: "draft", nav_managed: true,
        });
        if (error) throw error;
        props.onCreated({ linkType: "page_2a", pageSlug: s, label: name || s });
        return;
      }
      // category 2B / 3A
      const is3a = props.kind === "cat3a";
      const prefix = is3a && props.parentCategoryId
        ? (props.refData.cats[props.parentCategoryId]?.slug || cond) : cond;
      const finalSlug = slug || `${prefix}-${seg}`;
      const payload: any = {
        name, slug: finalSlug, kind: cond,
        url_segment: seg, sort_order: 100,
      };
      if (is3a && props.parentCategoryId) payload.parent_id = props.parentCategoryId;
      const { data, error } = await sb.from("categories").insert(payload).select("id").single();
      if (error) throw error;
      props.onCreated({
        linkType: is3a ? "category_3a" : "category_2b",
        categoryId: data.id, catalogCondition: cond,
      });
    } catch (e: any) {
      setErr(e?.message || String(e)); setBusy(false);
    }
  }

  return (
    <div className="card" style={{ background: "var(--bg)", marginTop: 14 }}>
      <h4 style={{ margin: "0 0 10px" }}>
        {props.kind === "brand" ? "Nuovo marchio"
          : props.kind === "page2a" ? "Nuova pagina servizio"
          : props.kind === "cat2b" ? "Nuova macro-categoria" : "Nuova sotto-categoria"}
      </h4>
      {err && <div className="notice notice--err" style={{ marginBottom: 10 }}>{err}</div>}
      <label>Nome</label>
      <input type="text" value={name} onChange={(e) => setName(e.target.value)} />
      {props.kind === "page2a" ? (
        <>
          <label style={{ marginTop: 10 }}>Slug (deve iniziare con servizi/)</label>
          <input type="text" value={slug} placeholder="servizi/nuova-officina"
            onChange={(e) => setSlug(e.target.value)} />
        </>
      ) : props.kind === "brand" ? (
        <>
          <label style={{ marginTop: 10 }}>Slug (autogen.)</label>
          <input type="text" value={slug} onChange={(e) => setSlug(e.target.value)} />
        </>
      ) : (
        <>
          <label style={{ marginTop: 10 }}>Condizione</label>
          <select value={cond} onChange={(e) => setCond(e.target.value as any)}>
            <option value="usato">Usato</option><option value="nuovo">Nuovo</option><option value="noleggio">Noleggio</option>
          </select>
          <label style={{ marginTop: 10 }}>Segmento URL (es. trattori, campo-aperto)</label>
          <input type="text" value={seg} onChange={(e) => setSeg(e.target.value)} />
        </>
      )}
      <div className="form-actions">
        <button className="ghost" onClick={props.onCancel} disabled={busy}>Annulla</button>
        <button className="primary" onClick={go} disabled={busy || !name}>
          {busy ? "Creazione…" : "Crea e collega"}</button>
      </div>
    </div>
  );
}

// ── 2A page content editor (reuses the PageEditor FieldRenderer idiom, copied
//    deliberately to keep zero blast radius on the contract-gated PageEditor) ─
const PUB = { draft: { l: "Bozza", c: "badge--gray" }, published: { l: "Pubblicato", c: "badge--green" } };

function Service2AEditor({ slug, onClose }: { slug: string; onClose: () => void }) {
  const [open, setOpen] = useState(false);
  const [body, setBody] = useState<Record<string, any>>({});
  const [orig, setOrig] = useState<Record<string, any>>({});
  const [status, setStatus] = useState<"draft" | "published">("draft");
  const [title, setTitle] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function loadPage() {
    setLoading(true); setError(null);
    const { data, error } = await sb.from("pages")
      .select("title,body_json,status").eq("slug", slug).maybeSingle();
    if (error) setError(error.message);
    else if (data) {
      setTitle(data.title || "");
      setBody(data.body_json || {});
      setOrig(data.body_json || {});
      setStatus((data.status as any) || "draft");
    }
    setLoading(false);
  }
  useEffect(() => { if (open) loadPage(); }, [open, slug]);

  async function save() {
    setSaving(true); setError(null);
    try {
      // Columns (no clobber risk) in one update.
      const { error: ue } = await sb.from("pages")
        .update({ title: body.hero_title || title || slug, status })
        .eq("slug", slug);
      if (ue) throw ue;
      // body_json: per-key via the anti-clobber RPC (0009). Only changed keys;
      // a cleared field → NULL value removes the key.
      const keys = new Set([...Object.keys(orig), ...Object.keys(body)]);
      for (const k of keys) {
        const nv = body[k], ov = orig[k];
        if (JSON.stringify(nv) === JSON.stringify(ov)) continue;
        const { error } = await sb.rpc("pages_set_body_key", {
          p_slug: slug, p_key: k,
          p_value: (nv === "" || nv == null) ? null : nv,
        });
        if (error) throw error;
      }
      setOrig({ ...body });
      notifyPublish();   // auto-rebuild: pagina servizio (2A) statica
      onClose();
      setOpen(false);
    } catch (e: any) {
      setError(e?.message || String(e));
    } finally {
      setSaving(false);
    }
  }

  if (!open) {
    return (
      <div style={{ marginTop: 10 }}>
        <button className="ghost" onClick={() => setOpen(true)}>✏️ Modifica contenuto pagina</button>
        <span className={"badge " + PUB[status].c} style={{ marginLeft: 8 }}>{PUB[status].l}</span>
      </div>
    );
  }
  return (
    <div className="card" style={{ background: "var(--bg)", marginTop: 12 }}>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h4 style={{ margin: 0 }}>Contenuto — {slug}</h4>
        <span className={"badge " + PUB[status].c}>{PUB[status].l}</span>
      </div>
      {loading ? <p className="muted">Caricamento…</p> : (
        <>
          {error && <div className="notice notice--err" style={{ margin: "10px 0" }}>{error}</div>}
          {SERVICE_2A_SCHEMA.sections.map((sec, i) => {
            const soloHeadingKey = sec.headings && sec.headings.length === 1 ? sec.headings[0].key : null;
            return (
            <div key={i} style={{ marginTop: 12 }}>
              <h5 style={{ margin: "0 0 8px" }}>{sectionHeadingLabel(sec, body)}</h5>
              {sec.fields.map((f) => (
                <Field2A key={f.key} field={f} value={body[f.key]}
                  onChange={(v) => setBody((b) => ({ ...b, [f.key]: v }))} slug={slug}
                  hideLabel={f.key === soloHeadingKey} />
              ))}
            </div>
            );
          })}
          <div style={{ marginTop: 12 }}>
            <label>Stato pubblicazione</label>
            <select value={status} onChange={(e) => setStatus(e.target.value as any)}>
              <option value="draft">Bozza</option>
              <option value="published">Pubblicato</option>
            </select>
            {status === "published" && (
              <p className="muted" style={{ fontSize: 12, marginTop: 6 }}>
                In attesa del prossimo rebuild per la pagina statica — nel
                frattempo è servita dalla route client <code>servizi/pagina/?slug={slug}</code>.
              </p>
            )}
          </div>
          <div className="form-actions">
            <button className="ghost" onClick={() => setOpen(false)} disabled={saving}>Chiudi</button>
            <button className="primary" onClick={save} disabled={saving}>
              {saving ? "Salvataggio…" : "Salva contenuto"}</button>
          </div>
        </>
      )}
    </div>
  );
}

// Self-contained field renderer (text/textarea/richtext/image) — the
// PageEditor.FieldRenderer subset 2A needs, copied to avoid touching the
// bundle-contract-gated PageEditor.
function Field2A({ field, value, onChange, slug, hideLabel }:
  { field: FieldDef; value: any; onChange: (v: any) => void; slug: string; hideLabel?: boolean }) {
  if (field.kind === "image") {
    return (
      <div style={{ marginBottom: 14 }}>
        <label>{field.label}</label>
        {field.hint && <div className="muted" style={{ fontSize: 12, marginBottom: 6 }}>{field.hint}</div>}
        <ImagePicker value={value} onChange={onChange} defaultTag={slug} altPlaceholder={field.label} />
      </div>
    );
  }
  return (
    <div style={{ marginBottom: 14 }}>
      {!hideLabel && <label>{field.label}</label>}
      {field.hint && <div className="muted" style={{ fontSize: 12, marginBottom: 6 }}>{field.hint}</div>}
      {field.kind === "text"
        ? <input type="text" value={value ?? ""} onChange={(e) => onChange(e.target.value)} />
        : <textarea rows={field.rows ?? 3} value={value ?? ""} onChange={(e) => onChange(e.target.value)} />}
    </div>
  );
}

// Parent-before-child order so inserts resolve tmp parent ids.
function topoSort(nodes: NavNode[]): NavNode[] {
  const out: NavNode[] = [];
  const byParent = new Map<string | null, NavNode[]>();
  nodes.forEach((n) => {
    if (!byParent.has(n.parentId)) byParent.set(n.parentId, []);
    byParent.get(n.parentId)!.push(n);
  });
  const walk = (pid: string | null) => {
    for (const n of byParent.get(pid) || []) { out.push(n); walk(n.id); }
  };
  walk(null);
  // include any orphans (parent not in set) defensively
  nodes.forEach((n) => { if (!out.includes(n)) out.push(n); });
  return out;
}
