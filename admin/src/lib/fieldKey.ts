// fieldKey — derive and validate the STORAGE KEY of a client-defined custom
// field (the no-code per-area schema builder, FieldSchemaBuilder).
//
// The key is what build.py reads from products.data_json.custom_fields[].key and
// what the public template iterates in the generic `data-pf-list="custom_fields"`
// block. It must be a safe identifier and, once a field has been saved, IMMUTABLE
// — renaming the human label must NOT change the key, or every course already
// carrying a value under the old key would silently orphan it.

// Human label → snake_case identifier. Accent-stripped, lowercased, runs of
// non-alphanumerics collapsed to "_", trimmed, and prefixed if it would start
// with a digit (keys must begin with a letter).
export function slugifyKey(label: string): string {
  const base = (label || "")
    .toLowerCase()
    .normalize("NFD").replace(/[̀-ͯ]/g, "")   // strip accents
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return /^[0-9]/.test(base) ? "f_" + base : base;
}

// Keys reserved by the entity itself: the `products` columns and the structural
// data_json keys a custom field must never shadow (shadowing one would collide
// with a nominal `data-pf-*` hook on the public page). The per-type base-schema
// field keys are added by the caller via `baseKeys` (see entitySchemas.baseFieldKeys).
export const RESERVED_COLUMN_KEYS = [
  "id", "slug", "title", "code", "status", "published", "featured",
  "category_id", "subcategory_id", "entity_type", "data_json",
  "parent_product_id", "contact_person_id", "custom_fields",
];

export function isReservedKey(key: string, baseKeys: string[]): boolean {
  return RESERVED_COLUMN_KEYS.includes(key) || baseKeys.includes(key);
}

export type KeyError = null | "empty" | "invalid" | "reserved" | "duplicate";

// Validate a key against (a) the identifier grammar, (b) the reserved/base keys
// of the entity type, (c) the other custom keys already defined for this area.
export function validateKey(
  key: string,
  baseKeys: string[],
  siblingKeys: string[],
): KeyError {
  if (!key) return "empty";
  if (!/^[a-z][a-z0-9_]*$/.test(key)) return "invalid";
  if (isReservedKey(key, baseKeys)) return "reserved";
  if (siblingKeys.includes(key)) return "duplicate";
  return null;
}

export const KEY_ERROR_MESSAGE: Record<Exclude<KeyError, null>, string> = {
  empty: "Inserisci un'etichetta per generare la chiave.",
  invalid: "Chiave non valida (solo lettere minuscole, numeri e _, deve iniziare con una lettera).",
  reserved: "Questa chiave è riservata dal tipo di scheda: cambia l'etichetta.",
  duplicate: "Esiste già un campo con questa chiave in questa area.",
};
