// entitySchemas — the FIXED base-schema of each course-like entity type, mirror
// of pageSchemas.ts (same FieldDef/PageSection shape, reused by FieldRenderer).
//
// These are the dev-defined "spine" of a Corso / Programma / Servizio Impresa.
// The field KEYS are the bundle-contract: they map 1:1 to the nominal data-pf-*
// hooks build.py emits on the public page (data-pf-prose="intro_text",
// data-pf-img="hero_image", data-pf-list="qualifications", …). Renaming a key
// here without updating the markup = PHANTOM-FIELD (gate red).
//
// On TOP of these, each course also gets the CLIENT-DEFINED custom fields of its
// chosen area (categories.field_schema), rendered as an extra section by
// CourseForm and stored under products.data_json.custom_fields (one generic
// hook, see backend-prep §11 / the public "custom_fields" block).
//
// Values for these base sections live in products.data_json[<key>] (scalars and
// base lists). Anagrafica (title/slug/code/area/status/published/featured) is on
// products COLUMNS and rendered by CourseForm directly, not here. FAQ live in the
// native `faqs` table (page_key=<slug>), the referente in `people` (PersonPicker),
// the program's child courses via parent_product_id (ProgramCoursesPanel) — all
// handled by bespoke CourseForm widgets, not by these declarative sections.

import type { PageSection } from "./pageSchemas";

export type EntityType = "course" | "program" | "business_service";

export interface EntitySchema {
  type: EntityType;
  label: string;        // singular, for the form header
  plural: string;       // for lists / "+ Nuovo …"
  emoji: string;
  sections: PageSection[];
}

// ── CORSO (Scuola professionale) — mockup-corso-edit ─────────────────────────
export const COURSE_SCHEMA: EntitySchema = {
  type: "course",
  label: "Corso",
  plural: "Corsi",
  emoji: "🎓",
  sections: [
    // Banda sotto l'H1 (= titolo del corso, colonna products.title): nessun
    // heading proprio → "headless / role" (LL-79). Niente immagine hero.
    { title: "Introduzione", fields: [
      { key: "intro_text", label: "Paragrafo introduttivo", kind: "textarea", rows: 4,
        hint: "Lead mostrato sotto al titolo della pagina (H1)." },
    ]},
    // Bande di contenuto: l'H2 è EDITABILE (campo *_h2) e il livello è DICHIARATO
    // in `headings` (LL-79). Vuoto = ripiega sul ruolo (section.title).
    { title: "Qualifiche rilasciate", headings: [{ key: "qualifiche_h2", level: 2 }], fields: [
      { key: "qualifiche_h2", label: "Titolo sezione (H2)", kind: "text", hint: "Vuoto = «Qualifiche rilasciate»." },
      { key: "qualifications", label: "Qualifiche", kind: "list",
        hint: "Aggiungi, riordina o elimina le qualifiche rilasciate (es. livelli EQF).",
        itemFields: [
          { key: "title", label: "Titolo qualifica", kind: "text",
            hint: "Es. «Qualifica professionale EQF3»." },
          { key: "description", label: "Descrizione qualifica", kind: "textarea", rows: 2 },
        ]},
    ]},
    { title: "Cosa imparerai", headings: [{ key: "learn_h2", level: 2 }], fields: [
      { key: "learn_h2", label: "Titolo sezione (H2)", kind: "text", hint: "Vuoto = «Cosa imparerai»." },
      { key: "learn_text", label: "Contenuto", kind: "wysiwyg" },
    ]},
    { title: "Opportunità lavorative", headings: [{ key: "opportunities_h2", level: 2 }], fields: [
      { key: "opportunities_h2", label: "Titolo sezione (H2)", kind: "text", hint: "Vuoto = «Opportunità lavorative»." },
      { key: "opportunities_text", label: "Contenuto", kind: "wysiwyg" },
    ]},
    { title: "Piano di studi", headings: [{ key: "piano_h2", level: 2 }], fields: [
      { key: "piano_h2", label: "Titolo sezione (H2)", kind: "text", hint: "Vuoto = «Piano di studi»." },
      { key: "piano_image", label: "Immagine fascia «Piano di studi»", kind: "image" },
      { key: "piano_intro", label: "Introduzione al piano di studi", kind: "textarea", rows: 3 },
      { key: "spec_durata", label: "🕐 Durata", kind: "text",
        hint: "Es. «3 anni + 1 anno Diploma»." },
      { key: "spec_target", label: "👥 Riservato a", kind: "text",
        hint: "Es. «Ragazzi/e 14-18 anni»." },
      { key: "spec_frequenza", label: "📅 Frequenza", kind: "text",
        hint: "Es. «Da settembre a giugno, lunedì-venerdì»." },
      { key: "spec_stage", label: "🏭 Stage", kind: "textarea", rows: 2 },
      { key: "spec_certificazione", label: "🎖 Certificazione", kind: "textarea", rows: 2 },
    ]},
    { title: "Brochure PDF", fields: [
      { key: "brochure_pdf", label: "File brochure (PDF)", kind: "file",
        hint: "Se presente, sulla pagina appare un pulsante di download." },
      { key: "brochure_label", label: "Etichetta bottone", kind: "text",
        hint: "Vuoto = «Scarica la brochure»." },
    ]},
    // FAQ del corso → modulo nativo ❓ FAQ (page_key = slug del corso), reso via
    // data-faqs="<slug>". Gestite da CourseForm con un deep-link, non qui.
  ],
};

// ── PROGRAMMA (Formazione per il lavoro, es. PiAzZA-GOL) — mockup-piazza-gol ──
// Le sezioni "Referente" (PersonPicker → people) e "Corsi in programma"
// (ProgramCoursesPanel → parent_product_id) sono widget bespoke aggiunti da
// CourseForm in Fase 3, non campi dichiarativi.
export const PROGRAM_SCHEMA: EntitySchema = {
  type: "program",
  label: "Programma",
  plural: "Programmi",
  emoji: "📋",
  sections: [
    { title: "Intestazione", fields: [
      { key: "eyebrow", label: "Pre-titolo (eyebrow)", kind: "text",
        hint: "Piccola etichetta sopra al titolo (opzionale)." },
      { key: "hero_intro", label: "Paragrafo di apertura", kind: "textarea", rows: 3 },
    ]},
    { title: "A chi è rivolto il programma", headings: [{ key: "target_title", level: 2 }], fields: [
      { key: "target_icon", label: "Icona (nome)", kind: "text",
        hint: "Nome icona (es. «persone»). La scelta visuale arriva in una fase successiva." },
      { key: "target_title", label: "Titolo (H2)", kind: "text" },
      { key: "target_text", label: "Testo", kind: "textarea", rows: 3 },
    ]},
    { title: "Come iscriversi", headings: [{ key: "howto_title", level: 2 }], fields: [
      { key: "howto_icon", label: "Icona (nome)", kind: "text" },
      { key: "howto_title", label: "Titolo (H2)", kind: "text" },
      { key: "howto_text", label: "Testo", kind: "textarea", rows: 3 },
      // Referente → PersonPicker (sezione bespoke di CourseForm).
    ]},
    { title: "Corsi in programma", headings: [{ key: "corsi_h2", level: 2 }], fields: [
      { key: "corsi_h2", label: "Titolo sezione (H2)", kind: "text", hint: "Vuoto = «Corsi in programma»." },
      { key: "program_courses", label: "Corsi del programma", kind: "list",
        hint: "I corsi mostrati in accordion sulla pagina del programma. Aggiungi, riordina o elimina.",
        itemFields: [
          { key: "title", label: "Titolo corso", kind: "text" },
          { key: "excerpt", label: "Descrizione breve", kind: "textarea", rows: 2 },
          { key: "avvio", label: "Avvio", kind: "text" },
          { key: "durata", label: "Durata", kind: "text" },
          { key: "frequenza", label: "Frequenza", kind: "text" },
          { key: "orari", label: "Orari", kind: "text" },
          { key: "href", label: "Link iscrizione (URL)", kind: "text" },
          { key: "cta_label", label: "Etichetta bottone", kind: "text", hint: "Es. «Iscriviti»." },
        ]},
    ]},
    { title: "Finanziamento", headings: [{ key: "funding_h2", level: 2 }], fields: [
      { key: "funding_h2", label: "Titolo sezione (H2)", kind: "text", hint: "Vuoto = «Finanziamento»." },
      { key: "funding_text", label: "Paragrafo finanziamento", kind: "textarea", rows: 3 },
      { key: "funding_logos", label: "Loghi enti finanziatori", kind: "list",
        hint: "Obbligatori per legge (PNRR/cofinanziamenti). Aggiungi, riordina o elimina i loghi.",
        itemFields: [
          { key: "logo", label: "Logo", kind: "image" },
          { key: "alt", label: "Nome ente (per accessibilità)", kind: "text" },
        ]},
    ]},
    { title: "Operazione cofinanziata", headings: [{ key: "cofin_h2", level: 2 }], fields: [
      { key: "cofin_h2", label: "Titolo sezione (H2)", kind: "text", hint: "Vuoto = «Operazione cofinanziata»." },
      { key: "cofin_acronimi", label: "Acronimi", kind: "textarea", rows: 2 },
      { key: "cofin_legal", label: "Testo legale obbligatorio", kind: "wysiwyg" },
    ]},
  ],
};

// ── SERVIZIO IMPRESA — mockup-impresa-edit ───────────────────────────────────
// Il referente (PersonPicker → people) è una sezione bespoke di CourseForm; tutto
// il resto è dichiarativo (select per gli enum, list per settori/dimensioni).
export const BUSINESS_SERVICE_SCHEMA: EntitySchema = {
  type: "business_service",
  label: "Servizio impresa",
  plural: "Servizi imprese",
  emoji: "🏭",
  sections: [
    { title: "Classificazione", fields: [
      { key: "service_type", label: "Tipologia servizio", kind: "select", options: [
        { value: "corso_catalogo", label: "Corso a catalogo" },
        { value: "corso_su_misura", label: "Corso su misura" },
        { value: "apprendistato", label: "Apprendistato II livello" },
        { value: "tirocinio", label: "Tirocinio" },
        { value: "consulenza", label: "Consulenza" },
      ]},
    ]},
    { title: "Destinatari", fields: [
      { key: "sectors", label: "Settori di destinazione", kind: "list",
        hint: "Es. Metalmeccanico, Alimentare, Servizi, Edilizia…",
        itemFields: [{ key: "value", label: "Settore", kind: "text" }] },
      { key: "company_sizes", label: "Dimensione azienda", kind: "list",
        hint: "Es. Micro (1-9), Piccola (10-49), Media (50-249), Grande (250+).",
        itemFields: [{ key: "value", label: "Fascia", kind: "text" }] },
      { key: "min_participants", label: "N° minimo partecipanti", kind: "text" },
    ]},
    { title: "Finanziamento", fields: [
      { key: "interprofessional_fund", label: "Fondo interprofessionale", kind: "select", options: [
        { value: "nessuno", label: "Nessuno" },
        { value: "fondimpresa", label: "Fondimpresa" },
        { value: "fondoprofessioni", label: "Fondoprofessioni" },
        { value: "forte", label: "For.te." },
        { value: "fondartigianato", label: "Fondartigianato" },
        { value: "fondirigenti", label: "Fondirigenti" },
        { value: "altro", label: "Altro" },
      ]},
      { key: "financing_type", label: "Tipologia finanziamento", kind: "select", options: [
        { value: "finanziato_100", label: "100% finanziato" },
        { value: "cofinanziato", label: "Co-finanziato" },
        { value: "voucher", label: "Voucher regionale" },
        { value: "a_pagamento", label: "A pagamento" },
        { value: "a_preventivo", label: "A preventivo" },
      ]},
      { key: "company_share", label: "Quota azienda (€ a partecipante)", kind: "text" },
      { key: "call_reference", label: "Riferimento bando / avviso", kind: "text" },
      { key: "deadline", label: "Scadenza adesione", kind: "text", hint: "Es. 31/12/2026." },
    ]},
    { title: "Descrizione del servizio", headings: [{ key: "descr_h2", level: 2 }], fields: [
      { key: "descr_h2", label: "Titolo sezione (H2)", kind: "text", hint: "Vuoto = «Descrizione del servizio»." },
      { key: "summary", label: "Sommario", kind: "textarea", rows: 3 },
      { key: "long_description", label: "Descrizione estesa", kind: "wysiwyg" },
    ]},
    { title: "Erogazione", fields: [
      { key: "duration", label: "Durata totale", kind: "text", hint: "Es. «120 ore»." },
      { key: "mode", label: "Modalità", kind: "select", options: [
        { value: "aula", label: "In aula" },
        { value: "azienda", label: "In azienda" },
        { value: "online", label: "Online FAD" },
        { value: "misto", label: "Misto" },
        { value: "affiancamento", label: "Affiancamento 1-1" },
      ]},
      { key: "venue", label: "Sede di erogazione", kind: "text" },
      { key: "languages", label: "Lingue", kind: "text" },
      { key: "certification", label: "Certificazione finale", kind: "text" },
    ]},
    { title: "Form di contatto", fields: [
      { key: "form_slot", label: "Slot form di contatto", kind: "select", options: [
        { value: "richiesta-info-impresa", label: "Richiesta info impresa" },
        { value: "richiesta-preventivo", label: "Richiesta preventivo" },
        { value: "adesione-bando", label: "Adesione bando" },
      ]},
      { key: "cta_label", label: "Etichetta bottone CTA", kind: "text" },
      { key: "require_piva", label: "Richiedi P.IVA dell'azienda nel form", kind: "select", options: [
        { value: "si", label: "Sì" },
        { value: "no", label: "No" },
      ]},
    ]},
    // Referente per l'azienda → PersonPicker (sezione bespoke di CourseForm).
  ],
};

const SCHEMAS: Record<EntityType, EntitySchema> = {
  course: COURSE_SCHEMA,
  program: PROGRAM_SCHEMA,
  business_service: BUSINESS_SERVICE_SCHEMA,
};

export function getEntitySchema(type: EntityType): EntitySchema {
  return SCHEMAS[type] ?? COURSE_SCHEMA;
}

// All top-level base-field keys of a type — fed to fieldKey.validateKey so a
// client-defined custom field cannot shadow a base key (which would collide with
// a nominal data-pf-* hook on the public page).
export function baseFieldKeys(type: EntityType): string[] {
  return getEntitySchema(type).sections.flatMap(s => s.fields.map(f => f.key));
}

// Union of every type's base keys. An area is generic (it doesn't know which
// entity type will consume it), so the per-area schema builder guards custom
// keys against ALL base keys — conservative but always safe.
export const ALL_BASE_KEYS: string[] = Array.from(new Set(
  (Object.keys(SCHEMAS) as EntityType[]).flatMap(baseFieldKeys),
));
