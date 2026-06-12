// SERVICE_2A_SCHEMA — the form schema for an admin-created "Pagina servizio"
// (template='service_2a'). Reuses the PageSchema/FieldDef *shape* from
// pageSchemas.ts but is DELIBERATELY NOT pushed into PAGE_SCHEMAS:
//
//   The PAGE_CONTENT_SLUGS (build.py) <-> BREADCRUMB_SLUGS (pageSchemas.ts)
//   bundle-contract gate is bidirectional — a schema entry with no matching
//   data-page-content markup is a PHANTOM-FIELD failure. An admin-created 2A
//   page has NO build.py-emitted markup (it is rendered from body_json by
//   menu_page_static_body / initMenuPage), so it MUST live outside that gate.
//
// The keys below ARE the contract: build.py menu_page_static_body() and the
// catalog.js initMenuPage() client fallback read EXACTLY these body_json keys.
// Keep them in sync across the three sites if you add a field.

import type { PageSchema } from "./pageSchemas";

export const SERVICE_2A_SCHEMA: PageSchema = {
  slug: "__service_2a__",
  label: "Pagina servizio",
  emoji: "🧰",
  sections: [
    {
      title: "Intestazione",
      headings: [{ key: "hero_title", level: 1 }],
      fields: [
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
