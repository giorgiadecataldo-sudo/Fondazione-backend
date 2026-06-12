// navTree — pure, framework-free tree algorithms for the menu manager.
// The dnd-kit "sortable tree" recipe: keep the tree in state, flatten() to an
// ordered list with a computed depth per row, render ONE vertical
// SortableContext, and on drag compute a getProjection() {depth,parentId}
// from the pointer X-offset. No React, no Supabase here → unit-reviewable.

import type { NavNode, LinkType } from "./navItems";

export interface FlatRow {
  id: string;
  node: NavNode;
  depth: number;
  index: number;
  parentId: string | null;
  collapsed: boolean;
  hasChildren: boolean;
}

/** Children of each parent, each list ordered by sortOrder then label. */
function childMap(nodes: NavNode[]): Map<string | null, NavNode[]> {
  const m = new Map<string | null, NavNode[]>();
  nodes.forEach((n) => {
    const k = n.parentId;
    if (!m.has(k)) m.set(k, []);
    m.get(k)!.push(n);
  });
  for (const list of m.values()) {
    list.sort((a, b) =>
      a.sortOrder !== b.sortOrder
        ? a.sortOrder - b.sortOrder
        : a.label.localeCompare(b.label));
  }
  return m;
}

/** DFS flatten. `collapsed` = set of node ids whose subtree is hidden. */
export function flattenTree(
  nodes: NavNode[],
  collapsed: Set<string> = new Set(),
): FlatRow[] {
  const m = childMap(nodes);
  const out: FlatRow[] = [];
  let index = 0;
  const walk = (parentId: string | null, depth: number) => {
    for (const n of m.get(parentId) || []) {
      const hasChildren = (m.get(n.id) || []).length > 0;
      const isCollapsed = collapsed.has(n.id);
      out.push({
        id: n.id, node: n, depth, index: index++,
        parentId, collapsed: isCollapsed, hasChildren,
      });
      if (!isCollapsed) walk(n.id, depth + 1);
    }
  };
  walk(null, 0);
  return out;
}

export function getDescendantIds(nodes: NavNode[], rootId: string): Set<string> {
  const m = childMap(nodes);
  const acc = new Set<string>();
  const walk = (id: string) => {
    for (const c of m.get(id) || []) { acc.add(c.id); walk(c.id); }
  };
  walk(rootId);
  return acc;
}

// ─────────────────────────────────────────────────────────────────────────
// PARENT-VALIDITY POLICY — the product rule governing which drag moves are
// *semantically* allowed (the structural depth clamp below always keeps the
// tree *shaped* correctly; this decides legality). House rules chosen by the
// operator (session fluffy-finding-panda):
//
//   1. Max nesting depth = 3 (top → 2B/cards → 3A → one extra level).
//   2. Level 0 (the menu bar) accepts ANY link_type — no top-level
//      restriction (a macro/sub/brand MAY be a top voce).
//   3. Catalog condition consistency: a node carrying a catalog_condition
//      may not sit directly under a parent carrying the OTHER condition —
//      blocks a 3A 'nuovo' under a 2B 'usato', and a 2B 'usato' moved into a
//      'nuovo' branch (the seeded USATO/NUOVO tops + every 2B/3A carry
//      catalog_condition, so the immediate-parent comparison covers the real
//      tree; an intermediate condition-less `group` is the only gap — by
//      design, documented). A non-catalog child (null condition) is never
//      constrained. brand_index stays a leaf (the binder auto-fans
//      public.brands, so manual children would silently never render).
export function isValidChild(
  child: NavNode,
  parent: NavNode | null,
  depth: number,
): boolean {
  if (depth > 3) return false;                                  // (1) max depth
  if (parent && parent.linkType === "brand_index") return false; // auto-fanned leaf
  if (parent && child.catalogCondition && parent.catalogCondition
      && child.catalogCondition !== parent.catalogCondition)     // (3) cond. consistency
    return false;
  return true;                                                   // (2) else permissive
}
// ─────────────────────────────────────────────────────────────────────────

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

export interface Projection { depth: number; parentId: string | null }

/**
 * Where the dragged row WOULD land. `offsetX` is the pointer's horizontal
 * delta since drag start; `indent` is px per depth level. The canonical
 * dnd-kit recipe: clamp the projected depth between the row above's (depth+1)
 * and the row below's depth, then resolve parentId from the row above.
 */
export function getProjection(
  rows: FlatRow[],
  activeId: string,
  overId: string,
  offsetX: number,
  indent: number,
): Projection {
  const overIndex = rows.findIndex((r) => r.id === overId);
  const activeIndex = rows.findIndex((r) => r.id === activeId);
  if (overIndex < 0 || activeIndex < 0) return { depth: 0, parentId: null };

  const moved = arrayMove(rows, activeIndex, overIndex);
  const prev = moved[overIndex - 1];
  const next = moved[overIndex + 1];
  const dragDepth = Math.round(offsetX / indent);
  const projected = (rows[activeIndex].depth) + dragDepth;
  const maxDepth = prev ? prev.depth + 1 : 0;
  const minDepth = next ? next.depth : 0;
  let depth = clamp(projected, minDepth, maxDepth);

  function parentAtDepth(d: number): string | null {
    if (d === 0 || !prev) return null;
    if (d === prev.depth) return prev.parentId;
    if (d > prev.depth) return prev.id;
    // walk back up to the nearest row shallower than d
    const cand = moved
      .slice(0, overIndex)
      .reverse()
      .find((r) => r.depth === d);
    return cand ? cand.parentId : null;
  }

  let parentId = parentAtDepth(depth);
  // Enforce the semantic policy; if invalid, shrink toward a legal depth.
  const active = rows[activeIndex].node;
  const findNode = (id: string | null) =>
    id ? rows.find((r) => r.id === id)?.node ?? null : null;
  while (depth >= 0 && !isValidChild(active, findNode(parentId), depth)) {
    depth -= 1;
    parentId = parentAtDepth(depth);
    if (depth < minDepth) { depth = minDepth; parentId = parentAtDepth(depth); break; }
  }
  return { depth, parentId };
}

export function arrayMove<T>(arr: T[], from: number, to: number): T[] {
  const a = arr.slice();
  a.splice(to < 0 ? a.length + to : to, 0, a.splice(from, 1)[0]);
  return a;
}

/**
 * Rebuild the node list after a drop: set the active node's parentId, reorder
 * siblings to match the flat order, renumber sort_order in gaps of 10 (matches
 * the BrandsCategories/seed convention). Returns {nodes, changed} where
 * `changed` is the minimal set of ids whose parent_id|sort_order moved — only
 * those are sent to nav_items_reorder().
 */
export function commitMove(
  nodes: NavNode[],
  flat: FlatRow[],
  activeId: string,
  proj: Projection,
): { nodes: NavNode[]; changed: NavNode[] } {
  const byId = new Map(nodes.map((n) => [n.id, { ...n }]));
  const active = byId.get(activeId);
  if (!active) return { nodes, changed: [] };
  active.parentId = proj.parentId;

  // New ordered flat list with the active row repositioned, then renumber
  // each sibling group by appearance order.
  const order = flat.map((r) => r.id);
  const groups = new Map<string | null, string[]>();
  for (const id of order) {
    const n = byId.get(id);
    if (!n) continue;
    const p = id === activeId ? proj.parentId : n.parentId;
    if (!groups.has(p)) groups.set(p, []);
    groups.get(p)!.push(id);
  }
  const changed: NavNode[] = [];
  for (const [, ids] of groups) {
    ids.forEach((id, i) => {
      const n = byId.get(id)!;
      const so = (i + 1) * 10;
      if (n.sortOrder !== so || (id === activeId && n.parentId !== proj.parentId)) {
        n.sortOrder = so;
        if (id === activeId) n.parentId = proj.parentId;
        changed.push(n);
      }
    });
  }
  return { nodes: Array.from(byId.values()), changed };
}

export function emptyNode(parentId: string | null, sortOrder: number): NavNode {
  return {
    id: `tmp_${Math.random().toString(36).slice(2)}`,
    parentId, sortOrder,
    label: "Nuova voce",
    linkType: "url" as LinkType,
    href: "/", pageSlug: null, categoryId: null, brandId: null,
    catalogCondition: null, imagePath: null,
    isMega: false, active: true, seedKey: null,
  };
}
