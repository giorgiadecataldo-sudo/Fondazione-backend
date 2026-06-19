// Per-page form schema. Each page has a list of "fields" which the editor renders
// as labeled inputs. Field kinds:
//   text       — single-line input
//   textarea   — multiline (newlines preserved on the site)
//   richtext   — multiline with HTML (e.g. <br/> in titles); rendered raw on the site
//   list       — array of objects, each item has its own sub-fields
//   image      — pick/upload an image from the media library
//   file       — pick/upload a PDF from the media library (rendered as a
//                 "Scarica PDF" link on the site via data-pf-file)
//
// Adding a new editable copy requires:
//   1. Add the field here.
//   2. Read it on the site via `pageCopy(usePage('slug')).field_name`.
//
// Sections only group fields visually in the admin; they don't affect storage.
// A section (fascia) is identified by its REFERENCE HEADING (the H{level} that
// anchors that band in the page outline), not by a content nickname: the text
// is volatile, the heading skeleton is stable. Declare `headings` and the admin
// labels the band as `H{level} · «live heading text»` (see lib/sectionLabel.ts).

export interface FieldDef {
  key: string;
  label: string;
  // "richtext" = single-line-ish HTML with the <br/> affordance (rendered as a
  // textarea, used for titles). "wysiwyg" = full TipTap rich body (bold/lists/
  // links/images), rendered via RichTextEditor — used for long prose like a
  // course's "Cosa imparerai".
  kind: "text" | "textarea" | "richtext" | "wysiwyg" | "select" | "list" | "image" | "file";
  hint?: string;
  itemFields?: FieldDef[];   // for kind=list
  options?: { value: string; label: string }[];   // for kind=select
  rows?: number;             // for textarea
  fallbackSrc?: string;      // for kind=image — URL shown when no media is selected
}

export interface SectionHeadingRef {
  key: string;           // field key holding this band's reference heading (e.g. "brands_h2")
  level: 1 | 2 | 3 | 4;  // AUTHORITATIVE html heading level. Key names lie
                         // (split_*_h2 / card*_title render as <h3>), so the level
                         // is declared here, not parsed from the key.
}

export interface PageSection {
  // Structural ROLE / fallback label (no longer a content nickname). Shown only
  // for headless or multi-heading bands; for single-heading bands the live H wins.
  title: string;
  fields: FieldDef[];
  // Reference heading(s) of this band, in document order. The admin labels the
  // band by these, not by `title`. Omit / [] = headless band (logo strip,
  // breadcrumb, PDF attachment, free Markdown body) → falls back to `title`.
  headings?: SectionHeadingRef[];
  // Optional: this band is backed by a dedicated external manager, not by
  // page-copy. The editable fields here cover only the band's TEXT; the visual
  // component (e.g. the DB-driven sedi map) lives elsewhere. When set, the editor
  // renders an info hint + deep-link to that manager under the band header.
  //   "locations" → mappa sedi (Impostazioni → Sedi & Persone, public.locations).
  manages?: "locations";
}

export interface PageSchema {
  slug: string;
  label: string;
  emoji: string;
  sections: PageSection[];
}

export const PAGE_SCHEMAS: PageSchema[] = [
  // home/azienda: schema allineato al markup reale di build.py. Rimossi i
  // campi fantasma storici (eyebrow/CTA hero/statistiche ricambi/CTA finale/
  // breadcrumb) che non avevano alcun elemento legato — erano editor finti.
  // Card servizi home (4 link fissi) e news teaser restano statici di template.
  // Le fasce "team" e "cta-banner" di Azienda SONO editabili (titoli, testi,
  // bottoni) — cablate ai data-pf-* in azienda_body() di build.py.
  {
    slug: "home", label: "Home", emoji: "🏠",
    sections: [
      { title: "Hero", headings: [{ key: "hero_title", level: 1 }], fields: [
        { key: "hero_image",  label: "Foto hero (sfondo)", kind: "image", hint: "Foto a tutta larghezza dietro al titolo. Lascia vuoto per il placeholder." },
        { key: "hero_title", label: "Titolo (HTML, usa <br/> per andare a capo)", kind: "richtext", rows: 2 },
        { key: "hero_sub",   label: "Sottotitolo", kind: "textarea", rows: 2 },
      ]},
      { title: "Intro 'Chi siamo'", headings: [{ key: "intro_h2", level: 2 }], fields: [
        { key: "intro_h2",      label: "Titolo H2", kind: "text" },
        { key: "intro_lede",    label: "Paragrafo intro", kind: "textarea", rows: 4 },
      ]},
      { title: "Blocco 2 colonne", headings: [{ key: "split_usato_h2", level: 3 }, { key: "split_nuovo_h2", level: 3 }], fields: [
        { key: "split_usato_image", label: "Foto 'Usato garantito'", kind: "image" },
        { key: "split_usato_h2",   label: "Titolo blocco 'Usato'", kind: "text" },
        { key: "split_usato_lede", label: "Descrizione 'Usato'", kind: "textarea", rows: 3 },
        { key: "split_usato_cta_label", label: "Pulsante 'Usato' — testo", kind: "text", hint: "Vuoto = testo predefinito del template." },
        { key: "split_usato_cta_href",  label: "Pulsante 'Usato' — link", kind: "text", hint: "Pagina interna come /usato/ (con / iniziale). Se incolli l'indirizzo completo del sito, viene convertito da solo." },
        { key: "split_nuovo_image", label: "Foto 'Macchine nuove'", kind: "image" },
        { key: "split_nuovo_h2",   label: "Titolo blocco 'Nuovo'", kind: "text" },
        { key: "split_nuovo_lede", label: "Descrizione 'Nuovo'", kind: "textarea", rows: 3 },
        { key: "split_nuovo_cta_label", label: "Pulsante 'Nuovo' — testo", kind: "text", hint: "Vuoto = testo predefinito del template." },
        { key: "split_nuovo_cta_href",  label: "Pulsante 'Nuovo' — link", kind: "text", hint: "Pagina interna come /nuovo/ (con / iniziale). Se incolli l'indirizzo completo del sito, viene convertito da solo." },
      ]},
      { title: "Banner Ricambi", headings: [{ key: "ricambi_h2", level: 2 }], fields: [
        { key: "ricambi_photo",   label: "Foto di sfondo", kind: "image", hint: "Foto dietro alla fascia: riempie tutto lo spazio (ritaglio automatico)." },
        { key: "ricambi_image",   label: "Grafica sagoma (opzionale)", kind: "image", hint: "Elemento grafico decorativo sovrapposto alla foto. Di norma lascialo invariato." },
        { key: "ricambi_h2",      label: "Titolo H2", kind: "text" },
        { key: "ricambi_lede",    label: "Descrizione", kind: "textarea", rows: 3 },
        { key: "ricambi_cta1_label", label: "Pulsante 1 — testo", kind: "text", hint: "Vuoto = testo predefinito." },
        { key: "ricambi_cta1_href",  label: "Pulsante 1 — link", kind: "text", hint: "Pagina interna come /servizi/assistenza/ (con / iniziale). Se incolli l'indirizzo completo del sito, viene convertito da solo." },
        { key: "ricambi_cta2_label", label: "Pulsante 2 — testo", kind: "text", hint: "Vuoto = testo predefinito." },
        { key: "ricambi_cta2_href",  label: "Pulsante 2 — link", kind: "text", hint: "Pagina interna come /ricambi/ (con / iniziale). Se incolli l'indirizzo completo del sito, viene convertito da solo." },
      ]},
      { title: "Sezione Marchi", headings: [{ key: "brands_h2", level: 2 }], fields: [
        { key: "brands_h2",      label: "Titolo H2", kind: "text" },
        { key: "brands_lede",    label: "Descrizione", kind: "textarea", rows: 3 },
        { key: "home_brands", label: "Loghi marchi in home", kind: "list", hint: "Scegli quali marchi mostrare in home, in che ordine. Aggiungi, sostituisci o elimina i loghi. Vuoto = i loghi predefiniti del template. La pagina con TUTTI i marchi è gestita a parte (Marchi & Categorie).", itemFields: [
          { key: "logo", label: "Logo", kind: "image" },
          { key: "alt",  label: "Testo alternativo (nome marchio)", kind: "text", hint: "Per l'accessibilità. Es. 'Massey Ferguson'." },
        ]},
        { key: "brands_cta_label", label: "Pulsante 'Scopri i marchi' — testo", kind: "text", hint: "Vuoto = testo predefinito." },
        { key: "brands_cta_href",  label: "Pulsante 'Scopri i marchi' — link", kind: "text", hint: "Pagina interna come /marchi/ (con / iniziale). Se incolli l'indirizzo completo del sito, viene convertito da solo." },
      ]},
      { title: "Sezione Servizi", headings: [{ key: "services_h2", level: 2 }], fields: [
        { key: "services_h2",   label: "Titolo H2", kind: "text" },
        { key: "services_lede", label: "Descrizione", kind: "textarea", rows: 3 },
        { key: "home_services", label: "Card servizi", kind: "list", hint: "Aggiungi, riordina o elimina le card servizio. Lascia vuoto per le 4 card predefinite del template.", itemFields: [
          { key: "title", label: "Titolo", kind: "text" },
          { key: "body",  label: "Descrizione", kind: "textarea", rows: 2 },
          { key: "icon",  label: "Icona", kind: "image", hint: "Piccola icona/SVG del servizio." },
          { key: "href",  label: "Link (URL)", kind: "text", hint: "Es. /servizi/noleggio/" },
        ]},
      ]},
      { title: "Sezione Novità", headings: [{ key: "news_h2", level: 2 }], fields: [
        { key: "news_h2", label: "Titolo H2", kind: "text", hint: "Le card mostrano automaticamente gli ultimi articoli pubblicati nel Blog (gestiti in «Blog»)." },
      ]},
    ],
  },

  {
    slug: "azienda", label: "Azienda", emoji: "🏢",
    sections: [
      { title: "Hero", headings: [{ key: "hero_title", level: 1 }], fields: [
        { key: "hero_image", label: "Foto hero (sfondo)", kind: "image", hint: "Lascia vuoto per il placeholder visivo." },
        { key: "hero_title", label: "Titolo H1", kind: "text" },
        { key: "hero_sub",   label: "Sottotitolo", kind: "textarea", rows: 2 },
      ]},
      { title: "Sezione storia", headings: [{ key: "storia_h2", level: 2 }], fields: [
        { key: "storia_h2", label: "Titolo H2", kind: "text" },
        { key: "storia_body", label: "Testo storia", kind: "textarea", rows: 10, hint: "Scrivi liberamente: lascia una riga vuota tra un paragrafo e l'altro per separarli. Vuoto = testo predefinito del template." },
      ]},
      { title: "Sezione pilastri", headings: [{ key: "valori_h2", level: 2 }], fields: [
        { key: "valori_h2",   label: "Titolo H2", kind: "text" },
        { key: "valori_lede", label: "Descrizione", kind: "textarea", rows: 3 },
        { key: "pilastri_items", label: "Pilastri operativi", kind: "list", hint: "Aggiungi, riordina o elimina i pilastri. Lascia vuoto per i 3 pilastri predefiniti del template.", itemFields: [
          { key: "label",     label: "Etichetta tab", kind: "text" },
          { key: "title",     label: "Titolo del pannello", kind: "text" },
          { key: "body",      label: "Descrizione", kind: "textarea", rows: 3 },
          { key: "image",     label: "Foto", kind: "image" },
          { key: "cta_label", label: "Testo del link", kind: "text", hint: "Es. 'Scopri di più'." },
          { key: "cta_href",  label: "Link (URL)", kind: "text", hint: "Pagina interna come /nuovo/ (con / iniziale). Per link esterni usa l'indirizzo completo https://…" },
        ]},
      ]},
      { title: "Sezione team", headings: [{ key: "team_h2", level: 2 }], fields: [
        { key: "team_h2",   label: "Titolo H2", kind: "text" },
        { key: "team_body", label: "Testo team", kind: "textarea", rows: 8, hint: "Scrivi liberamente: lascia una riga vuota tra un paragrafo e l'altro per separarli. Vuoto = testo predefinito del template." },
      ]},
      { title: "Fascia Contattaci", headings: [{ key: "cta_h2", level: 2 }], fields: [
        { key: "cta_image", label: "Foto di sfondo", kind: "image", hint: "Foto dietro alla fascia: riempie tutto lo spazio (ritaglio automatico). Lascia vuoto per la foto predefinita." },
        { key: "cta_h2",   label: "Titolo H2", kind: "text" },
        { key: "cta_lede", label: "Testo", kind: "textarea", rows: 3 },
        { key: "cta_btn1_label", label: "Bottone 1 — testo", kind: "text" },
        { key: "cta_btn1_href",  label: "Bottone 1 — link (URL)", kind: "text", hint: "Pagina interna come /contatti/ (con / iniziale). Per link esterni usa l'indirizzo completo https://…" },
        { key: "cta_btn2_label", label: "Bottone 2 — testo", kind: "text" },
        { key: "cta_btn2_href",  label: "Bottone 2 — link (URL)", kind: "text", hint: "Pagina interna come /servizi/ (con / iniziale). Per link esterni usa l'indirizzo completo https://…" },
      ]},
    ],
  },

  // servizi/ricambi/contatti: schema allineato a ciò che build.py rende
  // davvero (niente più campi fantasma hero_crumb/hero_sub/items/process/
  // features/faqs che non esistevano nel markup). Card di navigazione,
  // loghi AGCO e schede sedi restano dinamici/strutturali (le sedi sono
  // DB-driven via [data-locations]; gli articoli via la sezione News).
  {
    slug: "servizi", label: "Servizi", emoji: "🛠️",
    sections: [
      { title: "Hero", headings: [{ key: "hero_title", level: 1 }], fields: [
        { key: "hero_image", label: "Foto hero (sfondo, opzionale)", kind: "image", hint: "Lascia vuoto per lo sfondo a colore. Se imposti una foto, appare dietro al titolo." },
        { key: "hero_title", label: "Titolo H1", kind: "text" },
      ]},
      { title: "Intro", headings: [{ key: "intro_h2", level: 2 }], fields: [
        { key: "intro_h2",   label: "Titolo H2", kind: "text" },
        { key: "intro_lede", label: "Paragrafo intro", kind: "textarea", rows: 3 },
      ]},
      { title: "Blocchi servizi", fields: [
        { key: "servizi_cards", label: "Blocchi servizio", kind: "list", hint: "Aggiungi, riordina o elimina i blocchi servizio. Lascia vuoto per i 4 blocchi predefiniti del template.", itemFields: [
          { key: "title",     label: "Titolo", kind: "text" },
          { key: "body",      label: "Descrizione", kind: "textarea", rows: 2 },
          { key: "image",     label: "Foto (sfondo)", kind: "image" },
          { key: "cta_label", label: "Testo del pulsante", kind: "text", hint: "Vuoto = 'Scopri di più'." },
          { key: "href",      label: "Link del pulsante (URL)", kind: "text", hint: "Es. /servizi/assistenza/" },
        ]},
      ]},
      { title: "Form", headings: [{ key: "form_h2", level: 2 }], fields: [
        { key: "form_h2", label: "Titolo form", kind: "text", hint: "Titolo mostrato sopra il modulo di contatto." },
      ]},
    ],
  },

  {
    slug: "ricambi", label: "Ricambi", emoji: "🔧",
    sections: [
      { title: "Hero", headings: [{ key: "hero_title", level: 1 }], fields: [
        { key: "hero_title", label: "Titolo H1", kind: "text" },
        { key: "hero_body", label: "Testo hero", kind: "textarea", rows: 6, hint: "Scrivi liberamente: lascia una riga vuota tra un paragrafo e l'altro per separarli. Vuoto = testo predefinito del template." },
      ]},
      { title: "Fascia Ricambi Agri Ravagnolo", headings: [{ key: "card1_title", level: 2 }], fields: [
        { key: "card1_logo", label: "Logo", kind: "image", hint: "Vuoto = logo predefinito Agri Ravagnolo." },
        { key: "card1_title", label: "Titolo H2", kind: "text" },
        { key: "card1_body", label: "Testo", kind: "textarea", rows: 4, hint: "Scrivi liberamente: lascia una riga vuota tra un paragrafo e l'altro per separarli. Vuoto = testo predefinito." },
        { key: "card1_image", label: "Immagine di sfondo", kind: "image", hint: "Sfondo coprente della fascia. Vuoto = immagine predefinita." },
        { key: "card1_btn", label: "Testo bottone", kind: "text" },
        { key: "card1_href", label: "Link (URL)", kind: "text", hint: "Pagina di destinazione del pulsante." },
      ]},
      { title: "Fascia Ricambi AGCO Parts", headings: [{ key: "card2_title", level: 2 }], fields: [
        { key: "card2_logo", label: "Logo", kind: "image", hint: "Vuoto = logo predefinito AGCO Parts." },
        { key: "card2_title", label: "Titolo H2", kind: "text" },
        { key: "card2_body", label: "Testo", kind: "textarea", rows: 4, hint: "Scrivi liberamente: lascia una riga vuota tra un paragrafo e l'altro per separarli. Vuoto = testo predefinito." },
        { key: "card2_image", label: "Immagine di sfondo", kind: "image", hint: "Sfondo coprente della fascia. Vuoto = immagine predefinita." },
        { key: "card2_btn", label: "Testo bottone", kind: "text" },
        { key: "card2_href", label: "Link (URL)", kind: "text", hint: "Può essere un sito esterno (es. portale AGCO Parts)." },
      ]},
      { title: "Form", headings: [{ key: "form_h2", level: 2 }], fields: [
        { key: "form_h2", label: "Titolo form", kind: "text", hint: "Titolo mostrato sopra il modulo di contatto." },
      ]},
    ],
  },

  {
    slug: "contatti", label: "Contatti", emoji: "📞",
    sections: [
      { title: "Hero", headings: [{ key: "hero_title", level: 1 }], fields: [
        { key: "hero_image", label: "Foto hero (sfondo, opzionale)", kind: "image", hint: "Lascia vuoto per lo sfondo a colore. Se imposti una foto, appare dietro al titolo." },
        { key: "hero_title", label: "Titolo H1", kind: "text" },
      ]},
      { title: "Sezione mappa", manages: "locations", headings: [{ key: "map_h2", level: 2 }], fields: [
        { key: "map_h2",  label: "Titolo H2", kind: "text" },
        { key: "map_sub", label: "Sottotitolo", kind: "textarea", rows: 2, hint: "Le sedi in mappa si gestiscono in 'Sedi & Persone'." },
      ]},
      { title: "Form", headings: [{ key: "form_h2", level: 2 }], fields: [
        { key: "form_h2", label: "Titolo form", kind: "text", hint: "Le schede sedi sono dinamiche: gestiscile in 'Sedi & Persone'." },
      ]},
    ],
  },

  // nuovo / usato sono pagine INDICE CATALOGO: la griglia prodotti + filtri +
  // FAQ sono dinamici dal DB (products/brands) e NON editabili qui. Le parti
  // "fisse" editabili sono l'hero split (foto + titolo) e la FASCIA LOGHI
  // MARCHI (marquee), gestita come lista — stesso pattern di `home_brands`.
  // Lo schema rispecchia ESATTAMENTE ciò che build.py rende
  // (_catalog_index_body con page_slug) — niente campi fantasma.
  {
    slug: "nuovo", label: "Nuovo", emoji: "🚜",
    sections: [
      { title: "Hero", headings: [{ key: "hero_title", level: 1 }], fields: [
        { key: "hero_image", label: "Foto hero (riquadro a destra)", kind: "image", hint: "Lascia vuoto per il placeholder visivo." },
        { key: "hero_title", label: "Titolo H1", kind: "text" },
      ]},
      { title: "Approfondimento", headings: [{ key: "info_h2", level: 2 }], fields: [
        { key: "info_h2", label: "Titolo H2 (fascia in fondo pagina)", kind: "text", hint: "Titolo della fascia informativa sotto al catalogo. Es. 'I migliori marchi del settore agricolo'." },
        { key: "info_p",  label: "Paragrafo", kind: "textarea", rows: 5 },
      ]},
      { title: "Fascia loghi marchi", fields: [
        { key: "catalog_brands", label: "Loghi marchi (fascia scorrevole)", kind: "list", hint: "Scegli quali loghi mostrare nella fascia scorrevole sotto al titolo, e in che ordine. Aggiungi, sostituisci o elimina i loghi. Vuoto = i loghi predefiniti del template.", itemFields: [
          { key: "logo", label: "Logo", kind: "image" },
          { key: "alt",  label: "Testo alternativo (nome marchio)", kind: "text", hint: "Per l'accessibilità. Es. 'Massey Ferguson'." },
        ]},
      ]},
    ],
  },

  {
    slug: "usato", label: "Usato", emoji: "🚜",
    sections: [
      { title: "Hero", headings: [{ key: "hero_title", level: 1 }], fields: [
        { key: "hero_image", label: "Foto hero (riquadro a destra)", kind: "image", hint: "Lascia vuoto per il placeholder visivo." },
        { key: "hero_title", label: "Titolo H1 (HTML, usa <br/> per andare a capo)", kind: "richtext", rows: 2 },
      ]},
      { title: "Approfondimento", headings: [{ key: "info_h2", level: 2 }], fields: [
        { key: "info_h2", label: "Titolo H2 (fascia in fondo pagina)", kind: "text", hint: "Titolo della fascia informativa sotto al catalogo. Es. 'Vendita di trattori usati agricoli...'." },
        { key: "info_p",  label: "Paragrafo", kind: "textarea", rows: 5 },
      ]},
      { title: "Fascia loghi marchi", fields: [
        { key: "catalog_brands", label: "Loghi marchi (fascia scorrevole)", kind: "list", hint: "Scegli quali loghi mostrare nella fascia scorrevole sotto al titolo, e in che ordine. Aggiungi, sostituisci o elimina i loghi. Vuoto = i loghi predefiniti del template.", itemFields: [
          { key: "logo", label: "Logo", kind: "image" },
          { key: "alt",  label: "Testo alternativo (nome marchio)", kind: "text", hint: "Per l'accessibilità. Es. 'Massey Ferguson'." },
        ]},
      ]},
    ],
  },

  {
    // Indice catalogo NOLEGGIO (terza condizione, mig 0034) — stesso set
    // editabile di usato/nuovo (hero + fascia loghi).
    slug: "noleggio", label: "Noleggio", emoji: "🚜",
    sections: [
      { title: "Hero", headings: [{ key: "hero_title", level: 1 }], fields: [
        { key: "hero_image", label: "Foto hero (riquadro a destra)", kind: "image", hint: "Lascia vuoto per il placeholder visivo." },
        { key: "hero_title", label: "Titolo H1 (HTML, usa <br/> per andare a capo)", kind: "richtext", rows: 2 },
      ]},
      { title: "Approfondimento", headings: [{ key: "info_h2", level: 2 }], fields: [
        { key: "info_h2", label: "Titolo H2 (fascia in fondo pagina)", kind: "text", hint: "Titolo della fascia informativa sotto al catalogo. Es. 'Noleggio di trattori e macchine agricole'." },
        { key: "info_p",  label: "Paragrafo", kind: "textarea", rows: 5 },
      ]},
      { title: "Fascia loghi marchi", fields: [
        { key: "catalog_brands", label: "Loghi marchi (fascia scorrevole)", kind: "list", hint: "Scegli quali loghi mostrare nella fascia scorrevole sotto al titolo, e in che ordine. Vuoto = i loghi predefiniti del template.", itemFields: [
          { key: "logo", label: "Logo", kind: "image" },
          { key: "alt",  label: "Testo alternativo (nome marchio)", kind: "text", hint: "Per l'accessibilità. Es. 'Massey Ferguson'." },
        ]},
      ]},
    ],
  },

  // ── Pagine prima orfane (nessun CMS): hero + titoli/lede principali. Le
  // chiavi devono restare IDENTICHE ai data-pf-page/data-pf-img stampati in
  // scripts/build.py. Liste/card e immagini di dettaglio restano statiche
  // (convenzione template: il binder statico lega solo gli scalari). Gli
  // slug con "/" sono gestiti dalla route splat /pages/* (App.tsx).

  {
    slug: "marchi", label: "Marchi", emoji: "🏷️",
    sections: [
      { title: "Hero", headings: [{ key: "hero_title", level: 1 }], fields: [
        { key: "hero_image", label: "Foto hero (sfondo)", kind: "image", hint: "Lascia vuoto per il placeholder visivo." },
        { key: "hero_title", label: "Titolo H1 (HTML, usa <br/> per andare a capo)", kind: "richtext", rows: 3 },
        { key: "hero_body", label: "Testo hero", kind: "textarea", rows: 5, hint: "Scrivi liberamente: lascia una riga vuota tra un paragrafo e l'altro per separarli. Vuoto = testo predefinito del template." },
      ]},
      { title: "Griglia marchi", headings: [{ key: "grid_h2", level: 2 }], fields: [
        { key: "grid_h2", label: "Titolo H2 (HTML, usa <br/>)", kind: "richtext", rows: 2, hint: "Se lasci VUOTA la lista loghi qui sotto, la griglia si genera da sola dai marchi pubblicati nella sezione «Marchi». Compila la lista per controllarla a mano." },
        { key: "brands_grid", label: "Loghi marchi (griglia) — logo + link", kind: "list", hint: "Inserisci i marchi della griglia: ogni voce = un LOGO + il LINK alla pagina destinata. Riordina, aggiungi o elimina. Vuoto = griglia automatica dai marchi pubblicati (sezione «Marchi»).", itemFields: [
          { key: "logo", label: "Logo", kind: "image" },
          { key: "href", label: "Link (pagina destinata)", kind: "text", hint: "Pagina interna come /marchi/fendt/ (con / iniziale). Per un sito esterno usa l'indirizzo completo https://…" },
          { key: "alt",  label: "Nome marchio (per accessibilità)", kind: "text", hint: "Testo alternativo del logo. Es. «Fendt»." },
        ]},
      ]},
    ],
  },

  {
    slug: "servizi/assistenza", label: "Servizi · Assistenza", emoji: "🛠️",
    sections: [
      { title: "Hero", headings: [{ key: "hero_title", level: 1 }], fields: [
        { key: "hero_image", label: "Foto hero (sfondo)", kind: "image", hint: "Lascia vuoto per il placeholder visivo." },
        { key: "hero_title", label: "Titolo H1 (HTML, usa <br/>)", kind: "richtext", rows: 2 },
      ]},
      { title: "Intro", headings: [{ key: "intro_h2", level: 2 }], fields: [
        { key: "intro_h2",   label: "Titolo H2", kind: "text" },
        { key: "intro_lede", label: "Paragrafo intro", kind: "textarea", rows: 4 },
      ]},
      { title: "Sezione mappa", manages: "locations", headings: [{ key: "map_h2", level: 2 }], fields: [
        { key: "map_h2",  label: "Titolo H2", kind: "text" },
        { key: "map_sub", label: "Sottotitolo", kind: "textarea", rows: 2, hint: "Le sedi in mappa si gestiscono in 'Sedi & Persone'." },
      ]},
      { title: "Form", headings: [{ key: "form_h2", level: 2 }], fields: [
        { key: "form_h2", label: "Titolo form", kind: "text" },
      ]},
      { title: "Banner «Perché siamo superiori»", headings: [{ key: "why_h2", level: 2 }], fields: [
        { key: "why_photo",    label: "Foto di sfondo", kind: "image", hint: "Foto dietro alla fascia, sotto al titolo e alle schede. Lascia vuoto per mantenere lo sfondo scuro." },
        { key: "why_h2",       label: "Titolo banner", kind: "text" },
        { key: "feat_1_title", label: "Scheda 1 — titolo", kind: "text" },
        { key: "feat_1_text",  label: "Scheda 1 — testo",  kind: "textarea", rows: 2 },
        { key: "feat_2_title", label: "Scheda 2 — titolo", kind: "text" },
        { key: "feat_2_text",  label: "Scheda 2 — testo",  kind: "textarea", rows: 2 },
        { key: "feat_3_title", label: "Scheda 3 — titolo", kind: "text" },
        { key: "feat_3_text",  label: "Scheda 3 — testo",  kind: "textarea", rows: 2 },
      ]},
    ],
  },

  {
    slug: "servizi/finanziamenti", label: "Servizi · Finanziamenti", emoji: "💶",
    sections: [
      { title: "Hero", headings: [{ key: "hero_title", level: 1 }], fields: [
        { key: "hero_image", label: "Foto hero (sfondo, opzionale)", kind: "image", hint: "Lascia vuoto per lo sfondo a colore. Se imposti una foto, appare dietro al titolo." },
        { key: "hero_title", label: "Titolo H1", kind: "text" },
      ]},
      { title: "Intro", headings: [{ key: "intro_h2", level: 2 }], fields: [
        { key: "intro_h2", label: "Titolo H2", kind: "text" },
        { key: "intro_body", label: "Testo intro", kind: "textarea", rows: 5, hint: "Scrivi liberamente: lascia una riga vuota tra un paragrafo e l'altro per separarli. Vuoto = testo predefinito del template." },
        { key: "intro_cta_label", label: "Pulsante — testo", kind: "text", hint: "Vuoto = «Richiedi preventivo gratuito» (testo predefinito del template)." },
        { key: "intro_cta_href",  label: "Pulsante — link", kind: "text", hint: "Vuoto = scorre al modulo in fondo alla pagina. Per una pagina interna usa /contatti/ (con / iniziale); per un link esterno l'indirizzo completo https://…" },
      ]},
      { title: "Cosa finanziare", headings: [{ key: "finanzia_h2", level: 2 }], fields: [
        { key: "finanzia_image", label: "Foto sezione", kind: "image", hint: "Lascia vuoto per il placeholder visivo." },
        { key: "finanzia_h2",   label: "Titolo H2", kind: "text" },
        { key: "finanzia_lede", label: "Descrizione", kind: "textarea", rows: 3 },
      ]},
      { title: "Documento allegato", fields: [
        { key: "modulo_pdf", label: "Modulo / Brochure (PDF)", kind: "file", hint: "Se presente, sotto l'intro appare un pulsante 'Scarica il modulo (PDF)'." },
      ]},
      { title: "Form", headings: [{ key: "form_h2", level: 2 }], fields: [
        { key: "form_h2", label: "Titolo form", kind: "text", hint: "Le FAQ sono testo fisso del template." },
      ]},
    ],
  },

  {
    slug: "servizi/noleggio", label: "Servizi · Noleggio", emoji: "📅",
    sections: [
      { title: "Hero", headings: [{ key: "hero_title", level: 1 }], fields: [
        { key: "hero_image", label: "Foto hero (sfondo, opzionale)", kind: "image", hint: "Lascia vuoto per lo sfondo a colore. Se imposti una foto, appare dietro al titolo." },
        { key: "hero_title", label: "Titolo H1", kind: "text" },
      ]},
      { title: "Listino mezzi", headings: [{ key: "list_h2", level: 2 }], fields: [
        { key: "list_h2",  label: "Titolo H2", kind: "text", hint: "I mezzi in vetrina sono attualmente un esempio statico del template." },
        { key: "list_sub", label: "Sottotitolo", kind: "textarea", rows: 2 },
      ]},
      { title: "Flessibilità", headings: [{ key: "flex_h2", level: 2 }], fields: [
        { key: "flex_image", label: "Foto sezione", kind: "image", hint: "Lascia vuoto per il placeholder visivo." },
        { key: "flex_h2",   label: "Titolo H2", kind: "text" },
        { key: "flex_lede", label: "Descrizione", kind: "textarea", rows: 3 },
      ]},
    ],
  },

  {
    slug: "agricoltura-di-precisione", label: "Agricoltura di precisione", emoji: "🛰️",
    sections: [
      { title: "Hero", headings: [{ key: "hero_title", level: 1 }], fields: [
        { key: "hero_image", label: "Foto hero (sfondo, opzionale)", kind: "image", hint: "Lascia vuoto per lo sfondo a colore. Se imposti una foto, appare dietro al titolo." },
        { key: "hero_title", label: "Titolo H1 (HTML, usa <br/>)", kind: "richtext", rows: 2 },
      ]},
      { title: "Che cos'è", headings: [{ key: "intro_h2", level: 2 }], fields: [
        { key: "intro_h2", label: "Titolo H2", kind: "text" },
        { key: "intro_body", label: "Testo intro", kind: "textarea", rows: 8, hint: "Scrivi liberamente: lascia una riga vuota tra un paragrafo e l'altro per separarli. Vuoto = testo predefinito del template." },
      ]},
      { title: "Vantaggi", headings: [{ key: "vantaggi_h2", level: 2 }], fields: [
        { key: "vantaggi_photo", label: "Foto di sfondo", kind: "image", hint: "Foto dietro alla fascia: riempie tutto lo spazio (ritaglio automatico)." },
        { key: "vantaggi_image", label: "Grafica sagoma (opzionale)", kind: "image", hint: "Elemento grafico decorativo sovrapposto alla foto. Di norma lascialo invariato." },
        { key: "vantaggi_h2", label: "Titolo H2", kind: "text" },
        { key: "vantaggi_body", label: "Testo vantaggi", kind: "textarea", rows: 8, hint: "Scrivi liberamente: lascia una riga vuota tra un paragrafo e l'altro per separarli. Vuoto = testo predefinito del template." },
      ]},
      { title: "Soluzioni 4.0", headings: [{ key: "soluzioni_h2", level: 2 }], fields: [
        { key: "soluzioni_photo", label: "Foto di sfondo", kind: "image", hint: "Foto dietro alla fascia: riempie tutto lo spazio (ritaglio automatico)." },
        { key: "soluzioni_image", label: "Grafica sagoma (opzionale)", kind: "image", hint: "Elemento grafico decorativo sovrapposto alla foto. Di norma lascialo invariato." },
        { key: "soluzioni_h2", label: "Titolo H2", kind: "text" },
        { key: "soluzioni_body", label: "Testo soluzioni", kind: "textarea", rows: 8, hint: "Scrivi liberamente: lascia una riga vuota tra un paragrafo e l'altro per separarli. Vuoto = testo predefinito del template." },
      ]},
      { title: "Form", headings: [{ key: "form_h2", level: 2 }], fields: [
        { key: "form_h2", label: "Titolo form", kind: "text" },
      ]},
    ],
  },

  {
    slug: "ricambi/agri-ravagnolo", label: "Ricambi · Agri Ravagnolo", emoji: "⚙️",
    sections: [
      { title: "Hero", headings: [{ key: "hero_title", level: 1 }], fields: [
        { key: "hero_title", label: "Titolo H1", kind: "text" },
        { key: "hero_body", label: "Testo hero", kind: "textarea", rows: 5, hint: "Scrivi liberamente: lascia una riga vuota tra un paragrafo e l'altro per separarli. Vuoto = testo predefinito del template." },
      ]},
      { title: "Form", headings: [{ key: "form_h2", level: 2 }], fields: [
        { key: "form_h2", label: "Titolo form", kind: "text" },
      ]},
      { title: "Banner «Perché siamo superiori»", headings: [{ key: "why_h2", level: 2 }], fields: [
        { key: "why_photo",    label: "Foto di sfondo", kind: "image", hint: "Foto dietro alla fascia, sotto al titolo e alle schede. Lascia vuoto per mantenere lo sfondo scuro." },
        { key: "why_h2",       label: "Titolo banner", kind: "text" },
        { key: "feat_1_title", label: "Scheda 1 — titolo", kind: "text" },
        { key: "feat_1_text",  label: "Scheda 1 — testo",  kind: "textarea", rows: 2 },
        { key: "feat_2_title", label: "Scheda 2 — titolo", kind: "text" },
        { key: "feat_2_text",  label: "Scheda 2 — testo",  kind: "textarea", rows: 2 },
        { key: "feat_3_title", label: "Scheda 3 — titolo", kind: "text" },
        { key: "feat_3_text",  label: "Scheda 3 — testo",  kind: "textarea", rows: 2 },
      ]},
    ],
  },

  {
    slug: "lavora-con-noi", label: "Lavora con noi", emoji: "💼",
    sections: [
      { title: "Hero", headings: [{ key: "hero_title", level: 1 }], fields: [
        { key: "hero_title", label: "Titolo H1", kind: "text" },
      ]},
      { title: "Intro", headings: [{ key: "intro_h2", level: 2 }], fields: [
        { key: "intro_h2",   label: "Titolo H2", kind: "text" },
        { key: "intro_lede", label: "Paragrafo intro", kind: "textarea", rows: 3 },
      ]},
      { title: "Form", headings: [{ key: "form_h2", level: 2 }], fields: [
        { key: "form_h2", label: "Titolo form candidatura", kind: "text" },
      ]},
    ],
  },

  {
    slug: "news", label: "News", emoji: "📰",
    sections: [
      { title: "Hero", headings: [{ key: "hero_title", level: 1 }], fields: [
        { key: "hero_title", label: "Titolo H1", kind: "text" },
      ]},
      { title: "Intro", headings: [{ key: "intro_h2", level: 2 }], fields: [
        { key: "intro_h2", label: "Titolo H2", kind: "text", hint: "Gli articoli si gestiscono nella sezione 'News'." },
        { key: "intro_body", label: "Testo intro", kind: "textarea", rows: 5, hint: "Scrivi liberamente: lascia una riga vuota tra un paragrafo e l'altro per separarli. Vuoto = testo predefinito del template." },
      ]},
    ],
  },
];

// ── Per-page breadcrumb label ────────────────────────────────────────────
// CONTRACT: keep this set byte-identical with PAGE_CONTENT_SLUGS in
// scripts/build.py MINUS "home". build.py emits data-pf-page="breadcrumb_label"
// on the last crumb ONLY for those slugs (home excluded: crumbs() returns ""
// on the homepage, so the marker is never rendered there). A schema field
// without matching markup = PHANTOM-FIELD; markup without schema = orphan —
// both break the bidirectional bundle-contract gate. Injected programmatically
// so the two sides cannot drift via a hand-missed object.
const BREADCRUMB_SLUGS = new Set<string>([
  "azienda", "contatti", "ricambi", "servizi", "marchi", "news",
  "lavora-con-noi", "agricoltura-di-precisione", "ricambi/agri-ravagnolo",
  "servizi/assistenza", "servizi/finanziamenti",
  "servizi/noleggio", "nuovo", "usato", "noleggio",
]);

for (const s of PAGE_SCHEMAS) {
  if (!BREADCRUMB_SLUGS.has(s.slug)) continue;
  s.sections.push({
    title: "Breadcrumb",
    fields: [
      {
        key: "breadcrumb_label",
        label: "Etichetta breadcrumb",
        kind: "text",
        hint: "Testo mostrato nella briciola di pane per questa pagina (vuoto = titolo pagina).",
      },
    ],
  });
}

export function getSchema(slug: string): PageSchema | null {
  return PAGE_SCHEMAS.find(s => s.slug === slug) ?? null;
}
