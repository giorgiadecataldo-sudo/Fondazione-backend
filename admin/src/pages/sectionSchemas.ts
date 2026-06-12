import type { FieldDef } from "./pageSchemas";

// Block-type registry for the self-service page-builder (migration 0030).
// Mirrors the pageSchemas.ts pattern: each block type declares the fields the
// admin renders (reusing the shared FieldRenderer). The keys MUST match the
// data-bs-* binders emitted by build.py page_sections_zone(). The block's values
// live in public.page_sections.data (jsonb); cards are a kind:"list" sub-array.

export type BlockType = "testo" | "foto_testo" | "banner" | "griglia_card";

export interface BlockSchema {
  label: string;
  emoji: string;
  hint?: string;
  fields: FieldDef[];
}

export const BLOCK_SCHEMAS: Record<BlockType, BlockSchema> = {
  testo: {
    label: "Testo",
    emoji: "📝",
    hint: "Un titolo e del testo a tutta larghezza.",
    fields: [
      { key: "h2", label: "Titolo (H2)", kind: "text" },
      { key: "body", label: "Testo", kind: "textarea", rows: 6, hint: "Lascia una riga vuota tra un paragrafo e l'altro per separarli." },
    ],
  },
  foto_testo: {
    label: "Foto + testo",
    emoji: "🖼️",
    hint: "Immagine affiancata a un titolo e del testo.",
    fields: [
      { key: "image", label: "Foto", kind: "image" },
      { key: "h2", label: "Titolo (H2)", kind: "text" },
      { key: "body", label: "Testo", kind: "textarea", rows: 6, hint: "Lascia una riga vuota tra un paragrafo e l'altro." },
    ],
  },
  banner: {
    label: "Banner CTA",
    emoji: "🟩",
    hint: "Fascia colorata (verde) con titolo, testo e fino a 2 bottoni.",
    fields: [
      { key: "h2", label: "Titolo (H2)", kind: "text" },
      { key: "text", label: "Testo", kind: "textarea", rows: 3 },
      { key: "cta1_label", label: "Bottone 1 — testo", kind: "text" },
      { key: "cta1_href", label: "Bottone 1 — link (URL)", kind: "text", hint: "Pagina interna come /contatti/ (con / iniziale) o URL completo https://…" },
      { key: "cta2_label", label: "Bottone 2 — testo", kind: "text", hint: "Lascia vuoto se vuoi un solo bottone." },
      { key: "cta2_href", label: "Bottone 2 — link (URL)", kind: "text" },
    ],
  },
  griglia_card: {
    label: "Griglia di card",
    emoji: "🗂️",
    hint: "Più schede in griglia (titolo, testo, foto, link).",
    fields: [
      { key: "h2", label: "Titolo (H2) — opzionale", kind: "text", hint: "Lascia vuoto per nessun titolo sopra la griglia." },
      { key: "cards", label: "Schede", kind: "list", hint: "Aggiungi, riordina o elimina le schede.", itemFields: [
        { key: "title", label: "Titolo", kind: "text" },
        { key: "body", label: "Testo", kind: "textarea", rows: 2 },
        { key: "image", label: "Foto", kind: "image" },
        { key: "cta_label", label: "Testo del link", kind: "text", hint: "Es. 'Scopri di più'. Lascia vuoto per nessun link." },
        { key: "cta_href", label: "Link (URL)", kind: "text", hint: "Pagina interna come /servizi/ o URL https://…" },
      ]},
    ],
  },
};

export const BLOCK_TYPE_ORDER: BlockType[] = ["testo", "foto_testo", "banner", "griglia_card"];

// Scalar fields translatable per block type (translation mode). Card scalars are
// translated separately, keyed by the reorder-stable key card.<cid>.<field>.
export const TRANSLATABLE_BLOCK_FIELDS: Record<BlockType, string[]> = {
  testo: ["h2", "body"],
  foto_testo: ["h2", "body"],
  banner: ["h2", "text", "cta1_label", "cta2_label"],
  griglia_card: ["h2"],
};

export const TRANSLATABLE_CARD_FIELDS = ["title", "body", "cta_label"];
