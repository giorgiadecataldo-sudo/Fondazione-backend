# Handoff — Gestione corsi a catalogo (Fondazione OSF)

Artefatti che la pipeline `backend_sites` (migrazioni Supabase + `build.py`) deve recepire perché
l'admin appena esteso funzioni. L'admin (cartella `admin/`) è già scritto verso lo schema qui sotto;
finché queste migrazioni non sono applicate, il form corso non salva (colonne/RPC mancanti).

Modello: **single-table + discriminatore** — `products` riusato per Corso / Programma / Servizio Impresa
(`entity_type`), campi-pagina e campi custom in `data_json JSONB`. Tassonomia condivisa su `categories`,
con lo **schema custom per area** in `categories.field_schema`.

---

## Migrazione A — `products`: discriminatore, payload, relazioni

```sql
alter table products
  add column if not exists entity_type text not null default 'course'
    check (entity_type in ('course','program','business_service')),
  add column if not exists data_json jsonb not null default '{}'::jsonb,
  add column if not exists parent_product_id uuid references products(id) on delete set null,
  add column if not exists contact_person_id uuid references people(id) on delete set null;

create index if not exists products_entity_type_idx       on products (entity_type);
create index if not exists products_parent_product_id_idx on products (parent_product_id);
```

- `entity_type` — discrimina i 3 tipi; default `course` (i corsi esistenti restano corsi).
- `data_json` — campi-pagina (chiavi nominali = contratto hook) + base-list + `custom_fields[]`
  (+ per Programma/Impresa: `program_courses[]`, `sectors[]`, `company_sizes[]`, `contact_manual{}`).
- `contact_person_id` — referente (FK `people`), per Programma/Servizio Impresa.
- `parent_product_id` — **predisposto ma non usato** dall'admin attuale: i «corsi in programma» sono una
  lista inline in `data_json.program_courses` (più semplice, niente edit ricorsivo). Tenuto per usi futuri
  (collegare corsi reali come figli); si può omettere se non serve.

## Migrazione B — `categories`: schema custom d'area + colore-tema

```sql
alter table categories
  add column if not exists field_schema jsonb not null default '[]'::jsonb,
  add column if not exists accent text;
```

- `field_schema` = `FieldDef[]` (stessa shape di `admin/src/pages/pageSchemas.ts`). Definito dal cliente
  nel tab **Sotto-categorie** (= Aree tematiche) via `FieldSchemaBuilder`. Esempio area «Sicurezza»:
  ```json
  [{"key":"durata_ore","label":"Durata ore","kind":"text"},
   {"key":"validita_attestato","label":"Validità attestato","kind":"text"},
   {"key":"normativa","label":"Normativa","kind":"textarea","rows":2}]
  ```
- `accent` — colore-tema dell'area (es. `#6A1DBE`), iniettato come `--accent` nelle pagine corso
  (backend-prep §11.5).

## Migrazione C — RPC anti-clobber `products_set_data_key`

Clone di `pages_set_body_key` (mig 0009): salva **una sola chiave** di `data_json` senza riscrivere
l'intero JSONB (altrimenti un salvataggio cancellerebbe le chiavi non caricate dal form — media-seed,
blocchi di un altro schema, editor concorrente). **Allineare grant/RLS esattamente a `pages_set_body_key`.**

```sql
create or replace function products_set_data_key(p_id uuid, p_key text, p_value jsonb)
returns void
language sql
security definer
set search_path = public
as $$
  update products
     set data_json = case
           when p_value is null then coalesce(data_json,'{}'::jsonb) - p_key
           else jsonb_set(coalesce(data_json,'{}'::jsonb), array[p_key], p_value, true)
         end
   where id = p_id;
$$;
-- grant execute to authenticated; -- (come pages_set_body_key)
```

## Migrazione D — feature flag sidebar (opzionale)

```sql
-- in site_settings.enabled_features (JSONB): default attivi
-- { "courses_programmi": true, "courses_imprese": true }
```
Le voci sidebar di Programmi/Imprese (Fase 3/4) si nascondono se `false`, senza redeploy.

---

## Contratto hook pubblico (build.py — repo backend_sites)

`build.py` legge `products` per `entity_type`/macro/area ed emette il markup. Due regole:

### 1. Campi BASE → hook NOMINALI (chiavi = `entitySchemas.ts`)
Stesso vocabolario delle pagine esistenti (vedi `backend-prep.md` §4): es. per il Corso
`data-pf-img="hero_image"`, `data-pf-prose="intro_text"`, `data-pf-prose="learn_text"` (HTML del
WYSIWYG, sanitizzato render-side come `news.body`), `data-pf-list="qualifications"` +
`<template data-pf-list-tpl>`, `data-pf-file="brochure_pdf"` + `data-pf-page="brochure_label"`,
`data-faqs="<slug-corso>"`. Una chiave schema senza markup = **phantom-field** (gate rosso).

### 2. Campi CUSTOM d'area → UN hook fisso, iterato
I campi custom hanno chiavi dinamiche (decise dal cliente) → **non** possono avere hook nominali.
Si rendono con UN solo hook stabile, iterato su `data_json.custom_fields` (`[{key,label,value}]`):

```html
<section class="course-specs" data-accent>           <!-- --accent da categories.accent -->
  <dl data-pf-list="custom_fields" data-fields="label,value">
    <template data-pf-list-tpl>
      <div class="spec"><dt data-pf-item="label"></dt><dd data-pf-item="value"></dd></div>
    </template>
  </dl>
</section>
```
`custom_fields` è UNA chiave con consumer reso → non è phantom-field. Il blocco va emesso (anche vuoto)
su **ogni** pagina-entità che può avere campi d'area, altrimenti i valori restano orphan silenziosi.
Custom di tipo immagine/file: Fase 2 (servono `data-pf-item-img`/`-href` + media-key dinamiche).

### 3. `--accent`
Iniettare `main { --accent: <categories.accent> }` (override scoped) nella pagina corso quando l'area
ha un accent, come da convenzione del sito (`CLAUDE.md` §1).

### 4. Liste base e campi `select` (Programma / Impresa)
- Liste base con hook nominale + `<template>`: `program_courses` (Programma — accordion corsi),
  `funding_logos` (loghi finanziatori), `sectors` / `company_sizes` (Impresa — chip).
- I campi **`select`** (es. `service_type`, `interprofessional_fund`, `financing_type`, `mode`,
  `require_piva`) salvano in `data_json` il **VALUE** dell'opzione (es. `"fondimpresa"`, `"si"`), non la
  label. Per il rendering pubblico build.py mappa value→label (mappa lato template, dev-maintained), oppure
  si rende il value. Decidere in Fase 5.
- **Referente**: `contact_person_id` (FK `people`, scelta da rubrica) **oppure**
  `data_json.contact_manual` (`{name,role,email,phone,whatsapp}`); l'uno esclude l'altro.

---

## Stato lato admin (già implementato in questo repo)

- `src/pages/entitySchemas.ts` — `COURSE_SCHEMA` (completo) / `PROGRAM_SCHEMA` / `BUSINESS_SERVICE_SCHEMA`
  (campi esprimibili; widget speciali in Fase 3/4). Chiavi = contratto hook.
- `src/lib/fieldKey.ts` — slugify + guardia chiavi (riservate/duplicate/immutabili).
- `src/components/FieldSchemaBuilder.tsx` — editor no-code di `field_schema`, agganciato nell'editor
  Sotto-categorie di `BrandsCategories.tsx` (rotta `/taxonomy`).
- `src/components/FieldRenderer.tsx` + `pageSchemas.ts` — nuovi `kind: "wysiwyg"` (TipTap via
  `RichTextEditor`) e `kind: "select"` (con `options`).
- `src/pages/CourseForm.tsx` — form dinamico per tutti e 3 i tipi: base-schema per tipo + sezione «Campi
  dell'area» + sezione «Referente» (Programma/Impresa) + salvataggio colonne / `data_json` per-chiave
  (`products_set_data_key`) / `notifyPublish`. Il tipo si prende dal prop (rotta) o dalla riga (edit).
- `src/components/PersonPicker.tsx` — referente da rubrica `people` o manuale.
- `src/pages/CoursesList.tsx` — parametrizzato per `entityType`; path senza macro per le Imprese.
- `src/pages/entitySchemas.ts` — `COURSE_/PROGRAM_/BUSINESS_SERVICE_SCHEMA` completi (`program_courses`,
  `sectors`, finanziamento/erogazione con `select`, ecc.).
- `src/App.tsx` — `/formazione-lavoro` con `entityType="program"`; nuove rotte `/imprese`.
- `src/pages/Layout.tsx` — voce sidebar 🏭 Imprese (gated `courses_imprese`).

### Fasi 3 (Programma) e 4 (Servizio Impresa): FATTE lato admin
Realizzate in modo dichiarativo (entitySchemas + `kind: select`/`list`) + un solo widget bespoke
(`PersonPicker`). **Niente** `createProgram`/`createBusinessService`: i corsi/programmi/servizi sono righe
`products` create dal form stesso (non passano dal wizard «Nuova pagina»). Il collegamento al menù, se
serve una voce dedicata per un programma, si fa da **Menù sito**.

### Resta (fuori da questo repo)
- Applicare le migrazioni A–D + RPC.
- **Fase 5 — pubblico** (`build.py`, `backend_sites`): consumare `entity_type`/macro/area, emettere gli hook
  nominali + il blocco generico `custom_fields` + le liste base + `--accent`; mappa value→label per i `select`.
