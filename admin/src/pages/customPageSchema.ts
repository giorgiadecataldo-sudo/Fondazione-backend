// CUSTOM_PAGE_SCHEMA — the form schema for an admin-created FREE page
// (template='custom', migration 0027). Created from the "Pagine" area at any
// non-reserved top-level (or nested) slug, materialized at build time exactly
// like a 2A "Pagina servizio".
//
// DELIBERATELY NOT pushed into PAGE_SCHEMAS (same reason as SERVICE_2A_SCHEMA):
//   The PAGE_CONTENT_SLUGS (build.py) <-> BREADCRUMB_SLUGS (pageSchemas.ts)
//   bundle-contract gate is bidirectional — a schema entry with no matching
//   data-page-content markup is a PHANTOM-FIELD failure. A custom page has NO
//   build.py-emitted CMS markup (it is rendered from body_json by
//   menu_page_static_body / initMenuPage), so it MUST live outside that gate.
//   hero_image renders as a CSS background (not data-pf-img) → no orphan markup.
//
// The keys below ARE the contract: build.py menu_page_static_body() and the
// catalog.js initMenuPage() client fallback read EXACTLY these body_json keys.
// Superset of SERVICE_2A_SCHEMA (adds hero_image). Keep in sync if you add a
// field, and mirror RESERVED_SLUGS with build.py's _STATIC_PAGE_SLUGS.

import type { PageSchema } from "./pageSchemas";

export const CUSTOM_PAGE_SCHEMA: PageSchema = {
  slug: "__custom__",
  label: "Pagina",
  emoji: "📄",
  sections: [
    {
      title: "Intestazione",
      headings: [{ key: "hero_title", level: 1 }],
      fields: [
        { key: "hero_image", label: "Foto hero (sfondo)", kind: "image",
          hint: "Immagine grande dietro al titolo. Lascia vuoto per nessuna foto." },
        { key: "hero_title", label: "Titolo (H1)", kind: "text",
          hint: "Mostrato grande in cima alla pagina." },
        { key: "hero_sub", label: "Sottotitolo", kind: "textarea", rows: 2,
          hint: "Frase introduttiva opzionale sotto il titolo." },
      ],
    },
    {
      title: "Contenuto",
      fields: [
        { key: "body", label: "Corpo (Markdown)", kind: "richtext", rows: 14,
          hint: "Titoli con #, ##; elenchi con - o *. Riga vuota = nuovo paragrafo." },
      ],
    },
    {
      title: "Call to action (opzionale)",
      fields: [
        { key: "cta_label", label: "Etichetta bottone", kind: "text" },
        { key: "cta_href", label: "Link bottone", kind: "text",
          hint: "Root-relative (es. /contatti/) o URL assoluto." },
      ],
    },
  ],
};

// Slugs that are hand-built pages (or client-fallback dirs) and must NOT be
// reused as a custom-page slug. UX guard only — the authoritative backstop is
// build.py _finalize_menu_pages (WARN-skips a colliding slug). Keep roughly in
// sync with build.py _STATIC_PAGE_SLUGS (derived there from PAGES).
export const RESERVED_SLUGS = new Set<string>([
  "", "home", "azienda", "contatti", "marchi", "ricambi", "servizi", "news",
  "nuovo", "usato", "lavora-con-noi", "agricoltura-di-precisione",
  "ricambi/agri-ravagnolo", "prodotto", "privacy", "cookie", "note-legali",
  // client-fallback template dirs
  "servizi/pagina", "pagina", "news/articolo",
]);

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)*$/;

/** Normalize + validate a free-page slug. Returns the clean slug or an error. */
export function validateCustomSlug(raw: string): { slug?: string; error?: string } {
  const slug = (raw || "").trim().replace(/^\/+|\/+$/g, "").toLowerCase();
  if (!slug) return { error: "Inserisci uno slug (es. chi-siamo)." };
  if (slug.startsWith("servizi/"))
    return { error: "Le pagine sotto «servizi/» si creano da «Menu sito» (Pagina servizio)." };
  if (!SLUG_RE.test(slug))
    return { error: "Solo minuscole, numeri e trattini (es. la-nostra-storia)." };
  if (RESERVED_SLUGS.has(slug))
    return { error: `Lo slug «${slug}» è riservato a una pagina esistente.` };
  return { slug };
}
