import type { TransFieldDef } from "../components/EntityTranslationPanel";

// ── i18n: single source of truth for translatable TEXT fields (Phase 1) ───────
// ONE place that lists which fields of each entity are translatable. Both the
// translation editors (ProductForm / NewsForm / PolicyEditor) AND the pre-deploy
// gate (scripts/check_translation_registry.py) read this list, so a field can
// never silently become non-translatable — the drift this replaces. Previously
// each editor carried its own hand-written `fields={[…]}` array with no
// structural link to the form, so a new text field was easy to forget.
//
// `source` (the read-only IT value shown next to each input) is bound per-record
// at render time via bindFields() — it is NOT part of the static spec.
//
// What is NOT here is intentional: images/files/lists, prices, taxonomy and
// technical specs are language-agnostic (shown as read-only context in the
// translation panel, edited on the original). SEO meta of products/news is also
// left out for now because it does not surface per-locale on the public site —
// adding it here without the frontend wiring would create exactly the
// "translatable in admin but no effect on the site" disconnect we want to avoid.

export interface TransFieldSpec {
  key: string;
  label: string;
  kind: "text" | "textarea" | "richtext";
  rows?: number;
}

export const PRODUCT_TRANSLATABLE: TransFieldSpec[] = [
  { key: "title",       label: "Titolo", kind: "text" },
  { key: "meta_short",  label: "Riepilogo card", kind: "text" },
  { key: "description", label: "Descrizione", kind: "textarea", rows: 8 },
  { key: "price_label", label: "Etichetta prezzo", kind: "text" },
  { key: "tag",         label: "Etichetta badge", kind: "text" },
];

export const NEWS_TRANSLATABLE: TransFieldSpec[] = [
  { key: "title",   label: "Titolo", kind: "text" },
  { key: "excerpt", label: "Estratto", kind: "textarea", rows: 3 },
  { key: "body",    label: "Corpo articolo", kind: "richtext", rows: 14 },
];

export const POLICY_TRANSLATABLE: TransFieldSpec[] = [
  { key: "title", label: "Titolo", kind: "text" },
  { key: "body",  label: "Corpo (Markdown)", kind: "textarea", rows: 28 },
];

// Localizable IMAGE fields (Phase 4) — an image that may legitimately differ per
// language/market. Stored in content_translations (value = storage path) and
// applied by the public overlay. Only entities whose render actually honors a
// per-locale image are listed: news cover (initNews overlay) and page hero
// (overlayPageTranslations). Product catalog images live in product_images
// (1:N) and are NOT localized here (deferred).
export interface TransImageSpec { key: string; label: string; }

export const NEWS_LOCALIZABLE_IMAGES: TransImageSpec[] = [
  { key: "cover_path", label: "Cover articolo" },
];

// Bind a static spec list to a record → the TransFieldDef[] the panel consumes
// (fills `source` with the current IT value of each field).
export function bindFields(specs: TransFieldSpec[], src: Record<string, any>): TransFieldDef[] {
  return specs.map(s => ({ ...s, source: src[s.key] ?? null }));
}

// Bind image specs → TransImageField[] (fills `source` with the IT path).
export function bindImageFields(specs: TransImageSpec[], src: Record<string, any>) {
  return specs.map(s => ({ ...s, source: src[s.key] ?? null }));
}
