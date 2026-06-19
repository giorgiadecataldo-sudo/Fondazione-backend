import { useMemo, useState } from "react";
import type { FieldDef } from "../pages/pageSchemas";
import { slugifyKey, validateKey, KEY_ERROR_MESSAGE } from "../lib/fieldKey";
import { ALL_BASE_KEYS } from "../pages/entitySchemas";

// FieldSchemaBuilder — no-code editor of an AREA's custom field schema
// (categories.field_schema = FieldDef[]). The client adds the fields that a
// course of this area should carry (es. «Durata ore», «Validità attestato»);
// CourseForm then renders them and stores the values in
// products.data_json.custom_fields, rendered publicly by the generic
// data-pf-list="custom_fields" block.
//
// KEY RULES (fieldKey.ts): the storage key is auto-derived from the label
// (slugify→snake_case). For fields ALREADY persisted (present at mount) the key
// is LOCKED — renaming the label must not orphan values saved under the old key.
// New fields get a fresh, collision-suffixed key that follows the label until
// the area is saved & reloaded.

// Client-facing field types (subset of FieldDef.kind). "list"/"richtext" are
// intentionally not exposed here yet (Fase 2+ / reserved for titles).
const KIND_OPTIONS: { value: FieldDef["kind"]; label: string }[] = [
  { value: "text",     label: "Testo breve" },
  { value: "textarea", label: "Testo lungo" },
  { value: "wysiwyg",  label: "Testo formattato" },
  { value: "image",    label: "Immagine" },
  { value: "file",     label: "File / PDF" },
];

export default function FieldSchemaBuilder({ value, onChange, presets }: {
  value: FieldDef[] | null | undefined;
  onChange: (next: FieldDef[]) => void;
  presets?: { label: string; fields: FieldDef[] }[];
}) {
  const fields: FieldDef[] = Array.isArray(value) ? value : [];

  function loadPreset(idx: number) {
    const p = presets && presets[idx];
    if (!p) return;
    if (fields.length && !confirm(`Sostituire i ${fields.length} campi attuali con l'impostazione «${p.label}»?`)) return;
    // clone profondo: i preset sono condivisi fra più aree, non vanno mutati
    onChange(JSON.parse(JSON.stringify(p.fields)) as FieldDef[]);
  }
  // Keys that existed at mount = persisted → locked (immutable).
  const [lockedKeys] = useState<Set<string>>(
    () => new Set((Array.isArray(value) ? value : []).map(f => f.key).filter(Boolean)));

  const siblingKeysFor = (idx: number) =>
    fields.filter((_, i) => i !== idx).map(f => f.key).filter(Boolean);

  // Unique, collision-suffixed key derived from a label (for unlocked fields).
  function deriveKey(label: string, idx: number): string {
    const base = slugifyKey(label);
    if (!base) return "";
    const taken = new Set([...ALL_BASE_KEYS, ...siblingKeysFor(idx)]);
    if (!taken.has(base)) return base;
    for (let n = 2; n < 99; n++) if (!taken.has(`${base}_${n}`)) return `${base}_${n}`;
    return base;
  }

  function patch(idx: number, next: Partial<FieldDef>) {
    onChange(fields.map((f, i) => i === idx ? { ...f, ...next } : f));
  }
  function setLabel(idx: number, label: string) {
    const f = fields[idx];
    const locked = f.key && lockedKeys.has(f.key);
    patch(idx, locked ? { label } : { label, key: deriveKey(label, idx) });
  }
  function move(idx: number, dir: -1 | 1) {
    const j = idx + dir;
    if (j < 0 || j >= fields.length) return;
    const next = [...fields];
    [next[idx], next[j]] = [next[j], next[idx]];
    onChange(next);
  }
  function remove(idx: number) {
    if (!confirm("Eliminare questo campo? I valori già inseriti nei corsi di quest'area verranno rimossi al loro prossimo salvataggio.")) return;
    onChange(fields.filter((_, i) => i !== idx));
  }
  function add() {
    onChange([...fields, { key: "", label: "", kind: "text" }]);
  }

  const errors = useMemo(
    () => fields.map((f, i) => validateKey(f.key, ALL_BASE_KEYS, siblingKeysFor(i))),
    [fields]);

  return (
    <div>
      <p className="muted" style={{ fontSize: 12, margin: "0 0 10px" }}>
        Campi specifici dei corsi di quest'area (oltre a quelli standard del tipo). Compaiono nella
        scheda corso e sul sito. La <b>chiave</b> è generata dall'etichetta e resta fissa dopo il salvataggio.
      </p>
      {presets && presets.length > 0 && (
        <div style={{ marginBottom: 12 }}>
          <select defaultValue="" onChange={e => { const i = e.target.value; e.target.value = ""; if (i !== "") loadPreset(Number(i)); }}
            style={{ maxWidth: 420 }}>
            <option value="">＋ Carica impostazione consigliata…</option>
            {presets.map((p, i) => <option key={i} value={i}>{p.label}</option>)}
          </select>
        </div>
      )}
      {fields.length === 0 && (
        <p className="muted" style={{ fontSize: 13 }}>Nessun campo personalizzato. Aggiungine uno qui sotto.</p>
      )}
      {fields.map((f, i) => {
        const err = errors[i];
        const locked = !!f.key && lockedKeys.has(f.key);
        return (
          <div key={i} style={{ background: "var(--bg)", border: "1px solid var(--line-soft)", borderRadius: "var(--radius-sm)", padding: 12, marginBottom: 8 }}>
            <div className="row" style={{ gap: 12, flexWrap: "wrap", alignItems: "flex-end" }}>
              <div style={{ flex: "2 1 240px" }}>
                <label>Etichetta</label>
                <input type="text" value={f.label} onChange={e => setLabel(i, e.target.value)} placeholder="Es. Durata ore" />
              </div>
              <div style={{ flex: "1 1 160px" }}>
                <label>Tipo</label>
                <select value={f.kind} onChange={e => patch(i, { kind: e.target.value as FieldDef["kind"] })}>
                  {KIND_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              </div>
              <div style={{ display: "flex", gap: 4, paddingBottom: 2 }}>
                <button type="button" className="ghost" style={{ padding: "4px 9px" }} disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
                <button type="button" className="ghost" style={{ padding: "4px 9px" }} disabled={i === fields.length - 1} onClick={() => move(i, 1)}>↓</button>
                <button type="button" className="ghost" style={{ padding: "4px 9px", color: "var(--danger)" }} onClick={() => remove(i)}>×</button>
              </div>
            </div>
            <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>
              chiave: <code>{f.key || "—"}</code>{locked && " · 🔒 fissa"}
              {err && <span style={{ color: "var(--danger)", marginLeft: 8 }}>{KEY_ERROR_MESSAGE[err]}</span>}
            </div>
          </div>
        );
      })}
      <button type="button" onClick={add} style={{ marginTop: 4 }}>+ Aggiungi campo</button>
    </div>
  );
}
