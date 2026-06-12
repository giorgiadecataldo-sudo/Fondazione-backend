// Stable per-item id for translatable list items (i18n). A list item (page
// body_json lists, footer nav columns/links, brand_pages arrays) carries an
// `_id` so its translation in content_translations follows it across
// reorder/insert/edit — the field key is `<listkey>.<_id>.<subkey>`. Mirrors the
// page_sections `cid` engine (SectionsEditor.cryptoId) — one shared impl now.
export function cryptoId(): string {
  try { return crypto.randomUUID().slice(0, 8); }
  catch { return "i" + Math.random().toString(36).slice(2, 9); }
}

// Assign `_id` to any item in an array of objects that lacks one (idempotent,
// returns a NEW array only when something changed → safe for React state). Used
// on default-locale save so legacy items become translatable on first re-save.
export function ensureItemIds<T extends Record<string, any>>(arr: T[]): T[] {
  let changed = false;
  const out = arr.map(it => {
    if (it && typeof it === "object" && !Array.isArray(it) && !it._id) {
      changed = true;
      return { ...it, _id: cryptoId() };
    }
    return it;
  });
  return changed ? out : arr;
}
