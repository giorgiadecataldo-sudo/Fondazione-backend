// navItems — the ONLY place public.nav_items column names and the public
// href grammar live. The public binder (build.py catalog.js initNav) is
// JOIN-FREE: it reads the DENORMALIZED `href` only. So this adapter's
// nodeToRow() is the single source of truth for how a typed target becomes
// the URL the site renders (must match _handoff/csv/gen_nav_seed.py and the
// 0011 contract). Change a column here → nowhere else in the admin.

export type LinkType =
  | "url" | "page" | "page_2a"
  | "category_2b" | "category_3a"
  | "brand_3b" | "brand_index" | "group";

export const LINK_TYPE_META: Record<LinkType, { label: string; needs: string }> = {
  url:          { label: "URL libero",                 needs: "href" },
  page:         { label: "Pagina del sito",            needs: "page" },
  page_2a:      { label: "Pagina servizio",            needs: "page2a" },
  category_2b:  { label: "Macro-categoria",            needs: "cat2b" },
  category_3a:  { label: "Sotto-categoria",            needs: "cat3a" },
  brand_3b:     { label: "Pagina marchio",             needs: "brand" },
  brand_index:  { label: "Indice marchi (auto)",       needs: "none" },
  group:        { label: "Intestazione (no link)",     needs: "none" },
};

export const SELECT =
  "id,parent_id,sort_order,label,link_type,href,page_slug," +
  "category_id,brand_id,catalog_condition,image_path,is_mega,active,seed_key";

// In-memory node (tree-shaped via parent_id; sort_order resolved by position).
export interface NavNode {
  id: string;
  parentId: string | null;
  sortOrder: number;
  label: string;
  linkType: LinkType;
  href: string | null;
  pageSlug: string | null;
  categoryId: string | null;
  brandId: string | null;
  catalogCondition: "nuovo" | "usato" | "noleggio" | null;
  imagePath: string | null;
  isMega: boolean;
  active: boolean;
  seedKey: string | null;          // null for admin-created rows (never seeded)
}

export interface CategoryRef {
  id: string; slug: string; name: string;
  kind: "nuovo" | "usato" | "entrambi";
  parent_id: string | null; url_segment: string | null; sort_order: number;
}
export interface BrandRef { id: string; slug: string; name: string; }
export interface PageRef  { slug: string; label: string; is2a: boolean; status?: string; }

// Defensive hydration over a strict default (the FooterEditor lesson): a
// malformed/partial row must never crash the tree.
export function rowToNode(raw: any): NavNode {
  const r = raw && typeof raw === "object" ? raw : {};
  const lt = (r.link_type as LinkType) || "url";
  return {
    id: String(r.id),
    parentId: r.parent_id ?? null,
    sortOrder: typeof r.sort_order === "number" ? r.sort_order : 0,
    label: r.label ?? "",
    linkType: (LINK_TYPE_META as any)[lt] ? lt : "url",
    href: r.href ?? null,
    pageSlug: r.page_slug ?? null,
    categoryId: r.category_id ?? null,
    brandId: r.brand_id ?? null,
    catalogCondition: r.catalog_condition ?? null,
    imagePath: r.image_path ?? null,
    isMega: !!r.is_mega,
    active: r.active !== false,
    seedKey: r.seed_key ?? null,
  };
}

const clean = (s: string | null | undefined) =>
  String(s ?? "").trim().replace(/^\/+|\/+$/g, "");

/**
 * Compute the DENORMALIZED root-relative href the public binder will render.
 * `parentOf(id)` resolves the in-tree parent (needed for category_3a, whose
 * URL is the parent 2B path + ?tipologia=<sub url_segment>).
 * Mirrors gen_nav_seed.py exactly.
 */
export function computeHref(
  n: NavNode,
  cats: Record<string, CategoryRef>,
  brands: Record<string, BrandRef>,
  parentOf: (id: string) => NavNode | null,
): string | null {
  switch (n.linkType) {
    case "url":
      return (n.href || "").trim() || null;
    case "page":
    case "page_2a": {
      const s = clean(n.pageSlug);
      return s ? `/${s}/` : null;
    }
    case "category_2b": {
      const c = n.categoryId ? cats[n.categoryId] : null;
      const cond = n.catalogCondition;
      if (!c || !cond || !c.url_segment) return null;
      return `/${cond}/${c.url_segment}/`;
    }
    case "category_3a": {
      const sub = n.categoryId ? cats[n.categoryId] : null;
      const parent = parentOf(n.id);
      const pCat = parent && parent.categoryId ? cats[parent.categoryId] : null;
      const cond = n.catalogCondition || parent?.catalogCondition || null;
      if (!sub || !sub.url_segment || !pCat || !pCat.url_segment || !cond) return null;
      // CLEAN URL (mig 0034): /cond/macro/sub/ — la 3A ha una pagina statica
      // propria. catalog.js resta retro-compatibile col vecchio ?tipologia=.
      return `/${cond}/${pCat.url_segment}/${sub.url_segment}/`;
    }
    case "brand_3b": {
      const b = n.brandId ? brands[n.brandId] : null;
      return b ? `/marchi/${b.slug}/` : null;
    }
    case "brand_index":
      return "/marchi/";
    case "group":
      return null;
  }
}

/** Node → DB row payload. Only ordering/content columns; never id. */
export function nodeToRow(
  n: NavNode,
  cats: Record<string, CategoryRef>,
  brands: Record<string, BrandRef>,
  parentOf: (id: string) => NavNode | null,
) {
  return {
    parent_id: n.parentId,
    sort_order: n.sortOrder,
    label: n.label,
    link_type: n.linkType,
    href: computeHref(n, cats, brands, parentOf),
    page_slug: (n.linkType === "page" || n.linkType === "page_2a")
      ? clean(n.pageSlug) || null : null,
    category_id: (n.linkType === "category_2b" || n.linkType === "category_3a")
      ? n.categoryId : null,
    brand_id: n.linkType === "brand_3b" ? n.brandId : null,
    catalog_condition:
      (n.linkType === "category_2b" || n.linkType === "category_3a")
        ? n.catalogCondition : null,
    image_path: n.imagePath || null,
    is_mega: n.isMega,
    active: n.active,
  };
}
