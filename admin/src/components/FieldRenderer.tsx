import { useState } from "react";
import { useLocale } from "../lib/locale";
import { aiTranslate } from "../lib/translate";
import type { FieldDef } from "../pages/pageSchemas";
import ImagePicker from "./ImagePicker";
import FilePicker from "./FilePicker";
import RichTextEditor from "./RichTextEditor";
import { SITE_BASE } from "../lib/base";
import { cryptoId } from "../lib/ids";

// Shared field-rendering primitives for the CMS editors. Extracted from
// PageEditor so both PageEditor (pages.body_json) and SectionsEditor
// (page_sections.data) reuse the SAME field UI + link-hygiene rules. Keeping
// them here avoids a circular import (PageEditor → SectionsEditor → here).

export type Body = Record<string, any>;

// Link fields use the "href" / "<…>_href" key convention — top-level AND list
// sub-fields. Internal links must be stored page-relative so they survive the
// staging→production cutover.
export function isHrefKey(key: string): boolean {
  return /(^|_)href$/.test(key);
}

// Fold a full same-origin URL an editor may have pasted (e.g. the staging
// address) back to a root-relative path, stripping the deploy base. External
// absolute URLs, mailto/tel, anchors and already-relative values pass through
// unchanged. Mirrors the site-side rewriteHref() self-heal.
export function normalizeHref(value: any): any {
  if (value == null || value === "") return value;
  const s = String(value).trim();
  if (/^(#|mailto:|tel:)/i.test(s)) return s;
  if (/^(javascript|data|vbscript):/i.test(s.replace(/[\x00-\x20\x7f]/g, ""))) return s;
  let u: URL;
  try { u = new URL(s, window.location.origin); } catch { return s; }
  if (u.origin !== window.location.origin) return s;            // external → keep
  let p = u.pathname + u.search + u.hash;
  if (SITE_BASE && SITE_BASE !== "/" && (p === SITE_BASE || p.startsWith(SITE_BASE + "/"))) {
    p = p.slice(SITE_BASE.length) || "/";                       // strip "/agriravagnolo"
  }
  return p;
}

// Apply normalizeHref to every link field in a body, including those nested one
// level deep inside list fields (arrays of item objects). Storage hygiene only —
// the site-side rewriteHref() remains the XSS boundary. Returns a fresh
// object/arrays (safe for React state).
export function normalizeHrefsDeep(src: Body): Body {
  const out: Body = { ...src };
  for (const k of Object.keys(out)) {
    const v = out[k];
    if (Array.isArray(v)) {
      out[k] = v.map(item => {
        if (!item || typeof item !== "object" || Array.isArray(item)) return item;
        const next: Record<string, any> = { ...item };
        for (const sk of Object.keys(next)) {
          if (isHrefKey(sk) && typeof next[sk] === "string") next[sk] = normalizeHref(next[sk]);
        }
        return next;
      });
    } else if (isHrefKey(k) && typeof v === "string") {
      out[k] = normalizeHref(v);
    }
  }
  return out;
}

export function FieldRenderer({ field, value, onChange, pageSlug, translating, sourceValue, hideLabel }: { field: FieldDef; value: any; onChange: (v: any) => void; pageSlug?: string; translating?: boolean; sourceValue?: any; hideLabel?: boolean }) {
  const { current } = useLocale();
  // When this field IS the band's reference heading, the section card already
  // shows "H{level} · «…»" — so its own label ("Titolo H2") is redundant and is
  // hidden. For richtext headings the <br/> affordance would be lost with the
  // label, so a minimal hint takes its place (unless the field has its own hint).
  const shownHint = field.hint || (hideLabel && field.kind === "richtext"
    ? "Usa <br/> per andare a capo." : "");
  const [aiBusy, setAiBusy] = useState(false);
  const [aiErr, setAiErr] = useState<string | null>(null);
  // i18n translation mode: scalar text fields are translatable; IMAGES may also
  // differ per language (Phase 4 — saved into content_translations like text,
  // value = storage path, applied by the public overlay). Files/lists stay
  // language-agnostic (edited on the original).
  if (translating) {
    // Links are language-agnostic routes — the /<locale>/ subtree is applied at
    // runtime by rewriteHref. Translating a URL segment 404s (the /used/ bug), so
    // href fields are never translatable, top-level or list sub-field.
    if (isHrefKey(field.key)) {
      return (
        <div style={{ marginBottom: 12 }}>
          <label>{field.label}</label>
          <div className="muted" style={{ fontSize: 12 }}>I link non si traducono (uguali in tutte le lingue).</div>
        </div>
      );
    }
    if (field.kind === "file" || field.kind === "select") {
      return (
        <div style={{ marginBottom: 12 }}>
          <label>{field.label}</label>
          <div className="muted" style={{ fontSize: 12 }}>Si gestisce sull'originale (non traducibile qui).</div>
        </div>
      );
    }
    if (field.kind === "list") {
      // Per-item translation. `sourceValue` = the IT array (items carry a stable
      // `_id`); `value` = a flat map { "<_id>.<subkey>": translation }; onChange
      // emits the updated map. Only text/textarea/richtext sub-fields (no images,
      // no href) are translatable, mirroring SectionsEditor's card path.
      const items: any[] = Array.isArray(sourceValue) ? sourceValue : [];
      const tmap: Record<string, any> = (value && typeof value === "object" && !Array.isArray(value)) ? value : {};
      const subs = (field.itemFields || []).filter(
        s => (s.kind === "text" || s.kind === "textarea" || s.kind === "richtext") && !isHrefKey(s.key),
      );
      return (
        <div style={{ marginBottom: 16 }}>
          <label>{field.label}</label>
          {field.hint && <div className="muted" style={{ fontSize: 12, marginTop: -2, marginBottom: 8 }}>{field.hint}</div>}
          {items.length === 0 && <div className="muted" style={{ fontSize: 12 }}>Nessun elemento (gli elementi si aggiungono sull'originale).</div>}
          {items.map((item, i) => {
            const id = item?._id;
            return (
              <div key={id || i} style={{ background: "var(--bg)", border: "1px solid var(--line-soft)", borderRadius: "var(--radius-sm)", padding: 12, marginBottom: 8 }}>
                <div className="muted" style={{ fontSize: 12, marginBottom: 6 }}>Elemento #{i + 1}</div>
                {!id
                  ? <div className="muted" style={{ fontSize: 12 }}>Salva prima questo elemento sull'originale per poterlo tradurre.</div>
                  : subs.map(sub => {
                      const k = `${id}.${sub.key}`;
                      return (
                        <FieldRenderer key={k} field={sub} translating value={tmap[k]} sourceValue={item?.[sub.key]}
                          onChange={v => onChange({ ...tmap, [k]: v })} />
                      );
                    })}
              </div>
            );
          })}
        </div>
      );
    }
    if (field.kind === "image") {
      return (
        <div style={{ marginBottom: 14 }}>
          <label>{field.label} <span className="muted" style={{ fontWeight: 400, fontSize: 12 }}>(immagine per questa lingua, opzionale)</span></label>
          {field.hint && <div className="muted" style={{ fontSize: 12, marginTop: -2, marginBottom: 6 }}>{field.hint}</div>}
          <ImagePicker value={value || null} onChange={onChange} defaultTag={pageSlug} fallbackSrc={field.fallbackSrc} altPlaceholder={field.label} />
          <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>Vuoto = usa l'immagine originale.</div>
        </div>
      );
    }
    const src = sourceValue == null ? "" : String(sourceValue);
    async function aiFill() {
      if (!src.trim()) return;
      setAiBusy(true); setAiErr(null);
      try {
        const v = await aiTranslate(src, current, { format: (field.kind === "richtext" || field.kind === "wysiwyg") ? "html" : "text" });
        if (v) onChange(v);
      } catch (e: any) { setAiErr(e?.message || String(e)); }
      finally { setAiBusy(false); }
    }
    return (
      <div style={{ marginBottom: 16 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8 }}>
          {hideLabel ? <span /> : <label style={{ margin: 0 }}>{field.label}</label>}
          {src.trim() && <button type="button" className="ghost" style={{ padding: "2px 8px", fontSize: 12 }}
            onClick={aiFill} disabled={aiBusy}>{aiBusy ? "…" : "✨ Traduci"}</button>}
        </div>
        {shownHint && <div className="muted" style={{ fontSize: 12, marginTop: 2, marginBottom: 6 }}>{shownHint}</div>}
        <div style={{ background: "var(--bg)", border: "1px solid var(--line-soft)", borderRadius: "var(--radius-sm)", padding: "8px 10px", margin: "6px 0" }}>
          <div className="muted" style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: ".04em", marginBottom: 2 }}>Originale</div>
          <div style={{ fontSize: 13, whiteSpace: "pre-wrap", color: src ? "inherit" : "var(--muted)" }}>{src || "— (vuoto)"}</div>
        </div>
        {field.kind === "text"
          ? <input type="text" value={value ?? ""} onChange={e => onChange(e.target.value)} placeholder="Traduzione…" />
          : <textarea rows={field.rows ?? 3} value={value ?? ""} onChange={e => onChange(e.target.value)} placeholder="Traduzione…" />}
        {aiErr && <div className="muted" style={{ fontSize: 12, color: "var(--danger)", marginTop: 4 }}>{aiErr}</div>}
      </div>
    );
  }
  if (field.kind === "image") {
    return (
      <div style={{ marginBottom: 14 }}>
        <label>{field.label}</label>
        {field.hint && <div className="muted" style={{ fontSize: 12, marginTop: -2, marginBottom: 6 }}>{field.hint}</div>}
        <ImagePicker
          value={value}
          onChange={onChange}
          defaultTag={pageSlug}
          fallbackSrc={field.fallbackSrc}
          altPlaceholder={field.label}
        />
      </div>
    );
  }
  if (field.kind === "file") {
    return (
      <div style={{ marginBottom: 14 }}>
        <label>{field.label}</label>
        {field.hint && <div className="muted" style={{ fontSize: 12, marginTop: -2, marginBottom: 6 }}>{field.hint}</div>}
        <FilePicker value={value} onChange={onChange} defaultTag={pageSlug} />
      </div>
    );
  }
  if (field.kind === "wysiwyg") {
    return (
      <div style={{ marginBottom: 14 }}>
        {!hideLabel && <label>{field.label}</label>}
        {field.hint && <div className="muted" style={{ fontSize: 12, marginTop: -2, marginBottom: 6 }}>{field.hint}</div>}
        <RichTextEditor value={value ?? ""} onChange={onChange} />
      </div>
    );
  }
  if (field.kind === "select") {
    return (
      <div style={{ marginBottom: 14 }}>
        {!hideLabel && <label>{field.label}</label>}
        {field.hint && <div className="muted" style={{ fontSize: 12, marginTop: -2, marginBottom: 6 }}>{field.hint}</div>}
        <select value={value ?? ""} onChange={e => onChange(e.target.value || null)}>
          <option value="">— scegli —</option>
          {(field.options || []).map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </div>
    );
  }
  if (field.kind === "list") {
    const arr: any[] = Array.isArray(value) ? value : [];
    return (
      <div style={{ marginBottom: 16 }}>
        <label>{field.label}</label>
        {field.hint && <div className="muted" style={{ fontSize: 12, marginTop: -2, marginBottom: 8 }}>{field.hint}</div>}
        {arr.map((item, i) => (
          <div key={i} style={{ background: "var(--bg)", border: "1px solid var(--line-soft)", borderRadius: "var(--radius-sm)", padding: 12, marginBottom: 8 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
              <span className="muted" style={{ fontSize: 12 }}>Elemento #{i + 1}</span>
              <div style={{ display: "flex", gap: 4 }}>
                {i > 0 && <button type="button" className="ghost" style={{ padding: "2px 8px" }} onClick={() => {
                  const next = [...arr]; [next[i - 1], next[i]] = [next[i], next[i - 1]]; onChange(next);
                }}>↑</button>}
                {i < arr.length - 1 && <button type="button" className="ghost" style={{ padding: "2px 8px" }} onClick={() => {
                  const next = [...arr]; [next[i + 1], next[i]] = [next[i], next[i + 1]]; onChange(next);
                }}>↓</button>}
                <button type="button" className="ghost" style={{ padding: "2px 8px", color: "var(--danger)" }} onClick={() => {
                  if (!confirm("Eliminare questo elemento?")) return;
                  onChange(arr.filter((_, j) => j !== i));
                }}>×</button>
              </div>
            </div>
            {(field.itemFields || []).map(sub => (
              <FieldRenderer
                key={sub.key}
                field={sub}
                value={item?.[sub.key]}
                onChange={v => {
                  const next = [...arr];
                  next[i] = { ...(next[i] || {}), [sub.key]: v };
                  onChange(next);
                }}
                pageSlug={pageSlug}
              />
            ))}
          </div>
        ))}
        <button type="button" onClick={() => {
          const blank: any = { _id: cryptoId() };
          (field.itemFields || []).forEach(f => { blank[f.key] = ""; });
          onChange([...arr, blank]);
        }}>+ Aggiungi elemento</button>
      </div>
    );
  }

  return (
    <div style={{ marginBottom: 14 }}>
      {!hideLabel && <label>{field.label}</label>}
      {shownHint && <div className="muted" style={{ fontSize: 12, marginTop: -2, marginBottom: 6 }}>{shownHint}</div>}
      {field.kind === "text" && (
        <input type="text" value={value ?? ""} onChange={e => onChange(e.target.value)} />
      )}
      {(field.kind === "textarea" || field.kind === "richtext") && (
        <textarea rows={field.rows ?? 3} value={value ?? ""} onChange={e => onChange(e.target.value)} />
      )}
    </div>
  );
}
