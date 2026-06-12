import { PRODUCT_TRANSLATABLE, NEWS_TRANSLATABLE, POLICY_TRANSLATABLE, type TransFieldSpec } from "./translatableFields";

// ── i18n Phase 2: coverage denominators ──────────────────────────────────────
// The translation_stats view only counts rows PRESENT in content_translations —
// it has no idea how many cells SHOULD exist. The denominator lives here in TS:
// the per-record translatable field count comes from the registry, and the
// record count is fetched live by the dashboard. Coverage % = translated /
// (records × fields). Entities without a fixed per-record field set (pages,
// chrome, taxonomy) are shown without a %, because their denominator is either
// schema-driven (pages) or a flat list (faqs/banners/footer) — out of scope for
// a precise %, and a fake denominator would be worse than none.

export const PER_RECORD: Record<string, TransFieldSpec[]> = {
  products: PRODUCT_TRANSLATABLE,
  news: NEWS_TRANSLATABLE,
  policies: POLICY_TRANSLATABLE,
};

// DB table backing each per-record entity (record count + bulk AI source).
export const ENTITY_TABLE: Record<string, string> = {
  products: "products",
  news: "news",
  policies: "policies",
};

// Entities whose bulk "translate everything with AI" is offered. Policies are
// excluded on purpose: a machine-translated legal text must be drafted/reviewed
// by a human (web-policy-expert), not bulk-generated.
export const BULK_ENTITIES = ["products", "news"] as const;

export function fieldsPerRecord(entity: string): number {
  return PER_RECORD[entity]?.length ?? 0;
}

// ── Dashboard coverage for the CHROME / TAXONOMY entities ────────────────────
// translation_stats only counts rows PRESENT; to show a real % these need a
// denominator = liveRecordCount × translatable-fields-per-row. Unlike per-record
// products/news/policies (which have an AI-bulk source spec), these just need a
// field count + the table to count + the editor route for drill-down.
//
// NOTE: footer is intentionally absent — site_settings.footer is empty/static
// (rendered from build.py), and its visible labels duplicate the Menu (nav_items),
// which IS translatable. category `intro` is not yet translatable (count=1=name)
// — bump to 2 when it ships. SEAM: page-list sub-fields are added to the `pages`
// denominator in TranslationsDashboard once the public overlay renders them.
export interface KeyedDenom { fieldCount: number; table: string; idCol?: string; }
export const KEYED_DENOM: Record<string, KeyedDenom> = {
  faqs:        { fieldCount: 2, table: "faqs" },                 // question, answer
  banners:     { fieldCount: 3, table: "banners" },             // title, body, cta_label
  nav_items:   { fieldCount: 1, table: "nav_items" },           // label
  brands:      { fieldCount: 1, table: "brands" },              // name
  categories:  { fieldCount: 1, table: "categories" },          // name (intro deferred)
  brand_pages: { fieldCount: 5, table: "brand_pages" },         // name + 4 body scalars
};

// Editor route per entity, for the dashboard drill-down "apri →" link. The admin
// switches the LangBar to the target locale on arrival (it persists per tab).
export const ENTITY_ROUTE: Record<string, string> = {
  products: "/products", news: "/news", policies: "/policies", pages: "/pages",
  faqs: "/faqs", banners: "/banners", nav_items: "/menu",
  brands: "/taxonomy", categories: "/taxonomy", brand_pages: "/brands",
  ui: "/ui-strings",
};
