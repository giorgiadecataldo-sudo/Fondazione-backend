// Impostazione campi per "Formazione per le imprese" — DERIVATA DAI DATI REALI
// delle pagine del sito (formazione-adulti/formazione-per-le-imprese/**).
//
// Modello: ogni PAGINA-area (Sicurezza, Antincendio, Competenze digitali, …) è
// UN record con una LISTA di corsi — le "tendine" rese in accordion sul sito. Il
// `field_schema` dell'area ha un campo `corsi` (kind:list) i cui itemFields sono
// i dati del singolo corso, più eventuali campi a livello di pagina (normativa,
// programma di finanziamento). Valori in `products.data_json`; lista resa via
// `data-pf-list="corsi"`.
//
// Le aree della Formazione OBBLIGATORIA condividono il nucleo (titolo, descrizione,
// validità, durata, quota, date), ma OGNI area aggiunge i SUOI campi specifici
// (livello per Antincendio, gruppo per Primo soccorso, prerequisito/DPI/teoria-
// pratica per Attrezzature, ruolo per HACCP). 5 schemi distinti, non uno generico.
//
// USO: seed di `categories.field_schema` per ogni area.

import type { FieldDef } from "../pages/pageSchemas";

const SI_NO: { value: string; label: string }[] = [
  { value: "si", label: "Sì" },
  { value: "no", label: "No" },
];

const VALIDITA_OPTS = [
  { value: "a-vita", label: "A vita" },
  { value: "2-anni", label: "2 anni" },
  { value: "3-anni", label: "3 anni" },
  { value: "5-anni", label: "5 anni" },
];

// ── Formazione obbligatoria — nucleo comune + campi specifici per area ────────
// Helper: costruisce lo schema di un'area obbligatoria = normativa (pagina) +
// lista `corsi` con [titolo, descrizione, <specifici>, validità, durata, quota,
// date di avvio].
// Nota: la normativa/intro NON è un campo a sé — vive nell'intro della pagina
// (base `intro_text`, prosa identica al sito), non duplicata qui.
function obbligatoriaSchema(courseExtra: FieldDef[]): FieldDef[] {
  return [
    { key: "corsi", label: "Corsi (tendine)", kind: "list",
      hint: "Una voce per corso → sul sito diventano l'accordion. Aggiungi, riordina, elimina.",
      itemFields: [
        { key: "titolo", label: "Titolo", kind: "text" },
        { key: "descrizione", label: "Descrizione", kind: "textarea", rows: 2 },
        ...courseExtra,
        { key: "validita", label: "Validità attestato", kind: "select", options: VALIDITA_OPTS },
        { key: "durata", label: "Durata", kind: "text", hint: "Es. «4 ore»." },
        { key: "quota", label: "Quota", kind: "text", hint: "Es. «€ 70 (esente IVA)». Vuoto se finanziato." },
        { key: "date_avvio", label: "Date di avvio", kind: "textarea", rows: 3,
          hint: "Una per riga. Es. «26 marzo · 08.30–12.30»." },
      ]},
  ];
}

export const SICUREZZA_FIELDS: FieldDef[] = obbligatoriaSchema([
  { key: "is_update", label: "È un corso di aggiornamento", kind: "select", options: SI_NO },
  { key: "solo_presenza", label: "Solo in presenza (no e-learning)", kind: "select", options: SI_NO },
]);

export const ANTINCENDIO_FIELDS: FieldDef[] = obbligatoriaSchema([
  { key: "livello", label: "Livello di rischio", kind: "select", options: [
    { value: "1", label: "Livello 1 (rischio basso)" },
    { value: "2", label: "Livello 2 (rischio medio)" },
    { value: "3", label: "Livello 3 (rischio alto)" },
  ]},
  { key: "is_update", label: "È un corso di aggiornamento", kind: "select", options: SI_NO },
]);

export const PRIMO_SOCCORSO_FIELDS: FieldDef[] = obbligatoriaSchema([
  { key: "gruppo", label: "Gruppo aziendale", kind: "select", options: [
    { value: "a", label: "Gruppo A (rischio alto)" },
    { value: "bc", label: "Gruppi B-C (rischio medio/basso)" },
  ]},
  { key: "is_update", label: "È un corso di aggiornamento", kind: "select", options: SI_NO },
]);

export const ATTREZZATURE_FIELDS: FieldDef[] = obbligatoriaSchema([
  { key: "tipo", label: "Tipo corso", kind: "select", options: [
    { value: "completo", label: "Corso completo" },
    { value: "aggiornamento", label: "Aggiornamento" },
  ]},
  { key: "prerequisito", label: "Prerequisito", kind: "text", hint: "Es. «patente di guida B»." },
  { key: "dpi", label: "DPI richiesti", kind: "text", hint: "Es. «calzature di sicurezza antinfortunistiche»." },
  { key: "teoria", label: "Teoria (calendario)", kind: "text", hint: "Es. «1° giorno 08.30–12.30 / 13.30–17.30»." },
  { key: "pratica", label: "Pratica (calendario)", kind: "text", hint: "Es. «2°/3° giorno (da concordare)»." },
]);

// HACCP: niente validità legale fissa → ruolo + aggiornamento consigliato.
export const HACCP_FIELDS: FieldDef[] = [
  { key: "normativa", label: "Normativa di riferimento (pagina)", kind: "text",
    hint: "Es. «Reg. CE 852/2004»." },
  { key: "corsi", label: "Corsi (tendine)", kind: "list",
    hint: "Una voce per corso → accordion sul sito.",
    itemFields: [
      { key: "titolo", label: "Titolo", kind: "text" },
      { key: "descrizione", label: "Descrizione", kind: "textarea", rows: 2 },
      { key: "ruolo", label: "Ruolo", kind: "select", options: [
        { value: "responsabile", label: "Responsabile dell'autocontrollo" },
        { value: "addetto", label: "Addetto alla manipolazione alimenti" },
      ]},
      { key: "durata", label: "Durata", kind: "text", hint: "Es. «6 ore»." },
      { key: "quota", label: "Quota", kind: "text", hint: "Es. «€ 130 (esente IVA)»." },
      { key: "aggiornamento", label: "Aggiornamento consigliato", kind: "text", hint: "Es. «ogni 5 anni» / «ogni 2 anni»." },
      { key: "avvio", label: "Avvio", kind: "text", hint: "Es. «Su richiesta»." },
    ]},
];

// ── Formazione finanziata · CONIMPRESA (competenze digitali / sostegno) ───────
export const CONIMPRESA_FIELDS: FieldDef[] = [
  { key: "corsi", label: "Corsi del catalogo", kind: "list",
    hint: "Una voce per corso del catalogo. Aggiungi, riordina, elimina.",
    itemFields: [
      { key: "titolo", label: "Titolo", kind: "text" },
      { key: "descrizione", label: "Descrizione", kind: "textarea", rows: 2 },
      { key: "ore_collettivo", label: "Ore — corso collettivo", kind: "text", hint: "Es. «40 ore»." },
      { key: "ore_individuale", label: "Ore — formazione individuale", kind: "text", hint: "Es. «32 ore»." },
    ]},
];

// ── Formazione finanziata · S4 (transizione industriale) ──────────────────────
export const S4_FIELDS: FieldDef[] = [
  { key: "corsi", label: "Corsi del catalogo", kind: "list",
    hint: "Una voce per corso, con il settore di appartenenza.",
    itemFields: [
      { key: "titolo", label: "Titolo", kind: "text" },
      { key: "descrizione", label: "Descrizione", kind: "textarea", rows: 2 },
      { key: "settore", label: "Settore / ambito", kind: "select", options: [
        { value: "agroalimentare", label: "Agroalimentare" },
        { value: "comunita-energetica", label: "Comunità energetica" },
        { value: "digitalizzazione", label: "Digitalizzazione dei processi produttivi" },
        { value: "economia-circolare", label: "Economia circolare" },
        { value: "efficienza-energetica-casa", label: "Efficienza energetica — casa" },
        { value: "efficienza-energetica-industria", label: "Efficienza energetica — industria" },
        { value: "fabbrica-intelligente", label: "Fabbrica intelligente" },
        { value: "industria-40-logistica", label: "Industria 4.0 e logistica" },
        { value: "tecnologie-marittime", label: "Tecnologie marittime" },
        { value: "turismo-cultura", label: "Turismo e cultura" },
      ]},
      { key: "ore_collettivo", label: "Ore — corso collettivo", kind: "text" },
      { key: "ore_individuale", label: "Ore — formazione individuale", kind: "text" },
    ]},
];

// ── Formazione finanziata · PercoRSIC (Sicurezza, RSI & Welfare) ──────────────
export const PERCORSIC_FIELDS: FieldDef[] = [
  { key: "corsi", label: "Catalogo corsi", kind: "list",
    hint: "Una voce per corso del catalogo.",
    itemFields: [
      { key: "titolo", label: "Titolo", kind: "text" },
      { key: "descrizione", label: "Descrizione", kind: "textarea", rows: 2 },
      { key: "ore", label: "Ore", kind: "text", hint: "Es. «8 ore»." },
      { key: "modalita", label: "Modalità", kind: "select", options: [
        { value: "seminario", label: "Seminario (2–4 ore)" },
        { value: "individuale", label: "Formazione individuale (1–3 persone)" },
      ]},
    ]},
];

// ── Apprendistato ─────────────────────────────────────────────────────────────
export const APPRENDISTATO_FIELDS: FieldDef[] = [
  { key: "corsi", label: "Corsi del programma", kind: "list",
    hint: "Una voce per corso. La sezione raggruppa i corsi sul sito.",
    itemFields: [
      { key: "titolo", label: "Titolo", kind: "text" },
      { key: "sezione", label: "Sezione", kind: "select", options: [
        { value: "trasversali", label: "Trasversali" },
        { value: "lingue", label: "Lingue" },
        { value: "imprenditorialita", label: "Imprenditorialità" },
        { value: "ict", label: "ICT" },
      ]},
      { key: "ore", label: "Ore", kind: "text", hint: "Es. «40 ore»." },
      { key: "calendario", label: "Calendario lezioni", kind: "textarea", rows: 2,
        hint: "Es. «5 lezioni: 17, 24, 31 marzo e 7, 17 aprile 2026»." },
    ]},
];

// Preset selezionabili dall'editor area ("Carica impostazione consigliata").
export interface FieldSchemaPreset { label: string; fields: FieldDef[]; }
export const FIELD_SCHEMA_PRESETS: FieldSchemaPreset[] = [
  { label: "Obbligatoria · Sicurezza", fields: SICUREZZA_FIELDS },
  { label: "Obbligatoria · Antincendio", fields: ANTINCENDIO_FIELDS },
  { label: "Obbligatoria · Primo soccorso", fields: PRIMO_SOCCORSO_FIELDS },
  { label: "Obbligatoria · Attrezzature", fields: ATTREZZATURE_FIELDS },
  { label: "Obbligatoria · HACCP", fields: HACCP_FIELDS },
  { label: "Finanziata · PercoRSIC (Sicurezza, RSI & Welfare)", fields: PERCORSIC_FIELDS },
  { label: "Finanziata · CONIMPRESA (competenze digitali / sostegno)", fields: CONIMPRESA_FIELDS },
  { label: "Finanziata · S4 (transizione industriale)", fields: S4_FIELDS },
  { label: "Apprendistato", fields: APPRENDISTATO_FIELDS },
];

export const FORMAZIONE_IMPRESE_MACRO = "formazione-per-le-imprese";

// ── Mappa AREA → schema (seed di categories.field_schema) ─────────────────────
export interface AreaSeed {
  slug: string;          // categories.url_segment
  name: string;          // categories.name
  group: "Formazione obbligatoria" | "Formazione finanziata" | "Apprendistato";
  field_schema: FieldDef[];
}

export const FORMAZIONE_IMPRESE_AREE: AreaSeed[] = [
  // Formazione obbligatoria — ogni area ha il SUO schema specifico
  { slug: "sicurezza",       name: "Sicurezza",       group: "Formazione obbligatoria", field_schema: SICUREZZA_FIELDS },
  { slug: "antincendio",     name: "Antincendio",     group: "Formazione obbligatoria", field_schema: ANTINCENDIO_FIELDS },
  { slug: "primo-soccorso",  name: "Primo soccorso",  group: "Formazione obbligatoria", field_schema: PRIMO_SOCCORSO_FIELDS },
  { slug: "attrezzature",    name: "Attrezzature",    group: "Formazione obbligatoria", field_schema: ATTREZZATURE_FIELDS },
  { slug: "haccp",           name: "HACCP",           group: "Formazione obbligatoria", field_schema: HACCP_FIELDS },
  // Formazione finanziata
  { slug: "sicurezza-rsi-welfare", name: "Sicurezza, RSI e Welfare", group: "Formazione finanziata", field_schema: PERCORSIC_FIELDS },
  { slug: "competenze-digitali",            name: "Competenze digitali",                 group: "Formazione finanziata", field_schema: CONIMPRESA_FIELDS },
  { slug: "competenze-sostegno-cambiamento", name: "Competenze di sostegno al cambiamento", group: "Formazione finanziata", field_schema: CONIMPRESA_FIELDS },
  { slug: "competenze-transizione-industriale", name: "Competenze per la transizione industriale", group: "Formazione finanziata", field_schema: S4_FIELDS },
  // Apprendistato
  { slug: "apprendistato",   name: "Apprendistato",   group: "Apprendistato", field_schema: APPRENDISTATO_FIELDS },
];
