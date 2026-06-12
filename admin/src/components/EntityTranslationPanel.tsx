import { useEffect, useState, type ReactNode } from "react";
import DOMPurify from "dompurify";
import { sb } from "../lib/supabase";
import { useLocale, sourceHash } from "../lib/locale";
import { aiTranslate } from "../lib/translate";
import RichTextEditor from "./RichTextEditor";
import ImagePicker from "./ImagePicker";

// i18n (migration 0028). Reusable translation editor for ANY entity. Given the
// translatable fields + their IT source values, it loads the existing
// translations for the currently-selected language, shows the original next to
// each input, and saves changed fields via the anti-clobber set_translation RPC
// (source_hash → staleness, status 'reviewed'). Cleared field → NULL removes the
// row → the site falls back to the IT original. Used by ProductForm, NewsForm,
// PolicyEditor, BrandsCategories — each computes the source values and renders
// this only when a non-default language is selected.

export interface TransFieldDef {
  key: string;
  label: string;
  kind: "text" | "textarea" | "richtext";
  source: any;     // the IT original value (read-only reference)
  rows?: number;
}

// Read-only "what am I translating?" context (image, price, specs, status…).
// These are language-agnostic — shown so the translation screen mirrors what the
// editor sees on the original ("vedo le stesse cose"), not edited here.
export interface TransContextItem {
  label: string;
  value: ReactNode;
}

// Localizable IMAGE fields (Phase 4): an image that may differ per language
// (e.g. a blog cover). Stored in content_translations like a text field — the
// value is a storage path — and applied by the public overlay. `source` is the
// IT path (used for the staleness source_hash).
export interface TransImageField {
  key: string;
  label: string;
  source?: string | null;
}

export default function EntityTranslationPanel({
  entity, entityId, fields, note, context, imageFields,
}: {
  entity: string;
  entityId: string;
  fields: TransFieldDef[];
  note?: string;
  context?: TransContextItem[];
  imageFields?: TransImageField[];
}) {
  const { current, defaultCode } = useLocale();
  const [vals, setVals] = useState<Record<string, string>>({});
  const [orig, setOrig] = useState<Record<string, string>>({});
  // source_hash stored at translation time, per field. Compared against the hash
  // of the CURRENT IT source to flag stale translations (original edited since).
  const [origHash, setOrigHash] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [aiBusy, setAiBusy] = useState<string | null>(null); // field key being translated, or "*" for all

  async function aiOne(f: TransFieldDef) {
    const src = f.source == null ? "" : String(f.source);
    if (!src.trim()) return;
    setAiBusy(f.key); setError(null);
    try {
      const v = await aiTranslate(src, current, { format: f.kind === "richtext" ? "html" : "text" });
      if (v) setVals(prev => ({ ...prev, [f.key]: v }));
    } catch (e: any) { setError(e?.message || String(e)); }
    finally { setAiBusy(null); }
  }
  async function aiAllMissing() {
    setAiBusy("*"); setError(null);
    try {
      for (const f of fields) {
        const src = f.source == null ? "" : String(f.source);
        if (!src.trim() || (vals[f.key] && vals[f.key].trim())) continue; // skip already-filled
        const v = await aiTranslate(src, current, { format: f.kind === "richtext" ? "html" : "text" });
        if (v) setVals(prev => ({ ...prev, [f.key]: v }));
      }
    } catch (e: any) { setError(e?.message || String(e)); }
    finally { setAiBusy(null); }
  }

  useEffect(() => {
    setLoading(true);
    sb.from("content_translations")
      .select("field,value,source_hash")
      .eq("entity", entity).eq("entity_id", entityId).eq("locale", current)
      .then(({ data, error }) => {
        if (error) setError(error.message);
        const m: Record<string, string> = {};
        const h: Record<string, string> = {};
        (data || []).forEach((r: any) => {
          if (r.value != null) m[r.field] = r.value;
          if (r.source_hash) h[r.field] = r.source_hash;
        });
        setVals(m); setOrig(m); setOrigHash(h); setLoading(false);
      });
  }, [entity, entityId, current]);

  async function save() {
    setSaving(true); setError(null);
    try {
      for (const f of fields) {
        const nv = vals[f.key], ov = orig[f.key];
        if ((nv ?? "") === (ov ?? "")) continue;
        const cleared = nv == null || nv === "";
        const { error } = await sb.rpc("set_translation", {
          p_entity: entity, p_entity_id: entityId, p_field: f.key, p_locale: current,
          p_value: cleared ? null : nv,
          p_source_hash: cleared ? null : sourceHash(f.source == null ? "" : String(f.source)),
          p_status: "reviewed",
        });
        if (error) throw error;
      }
      // Localizable image fields → same content_translations mechanism (value is
      // a storage path). Cleared → NULL → falls back to the original image.
      for (const f of imageFields || []) {
        const nv = vals[f.key], ov = orig[f.key];
        if ((nv ?? "") === (ov ?? "")) continue;
        const cleared = nv == null || nv === "";
        const { error } = await sb.rpc("set_translation", {
          p_entity: entity, p_entity_id: entityId, p_field: f.key, p_locale: current,
          p_value: cleared ? null : nv,
          p_source_hash: cleared ? null : sourceHash(f.source == null ? "" : String(f.source)),
          p_status: "reviewed",
        });
        if (error) throw error;
      }
      setOrig({ ...vals });
      setSavedAt(new Date());
    } catch (e: any) {
      setError(e?.message || String(e));
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <div className="muted">Caricamento traduzioni…</div>;

  return (
    <>
      <div className="card" style={{ borderLeft: "3px solid var(--green)" }}>
        <p className="muted" style={{ fontSize: 13, margin: 0 }}>
          🈯 Stai traducendo in <b>{current.toUpperCase()}</b>. L'originale (<b>{defaultCode.toUpperCase()}</b>) è in
          sola lettura accanto a ogni campo. Lascia vuoto per usare l'originale. Le immagini, i prezzi e gli altri
          dati non testuali si modificano sull'originale.
          {note && <> {note}</>}
        </p>
      </div>

      {context && context.length > 0 && (
        <div className="card">
          <div className="muted" style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: ".04em", marginBottom: 10 }}>
            📋 Contenuto originale — uguale per tutte le lingue
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "14px 28px", alignItems: "flex-start" }}>
            {context.map((c, i) => (
              <div key={i} style={{ fontSize: 13 }}>
                <div className="muted" style={{ fontSize: 11, marginBottom: 2 }}>{c.label}</div>
                <div>{c.value ?? "—"}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {error && <div className="notice notice--err">{error}</div>}

      <div style={{ marginBottom: 12 }}>
        <button className="ghost" onClick={aiAllMissing} disabled={!!aiBusy}>
          {aiBusy === "*" ? "Traduzione in corso…" : "✨ Traduci con AI il mancante"}
        </button>
        <span className="muted" style={{ fontSize: 12, marginLeft: 8 }}>Bozza AI: rivedi e poi Salva.</span>
      </div>

      <div className="card">
        {fields.map(f => {
          const src = f.source == null ? "" : String(f.source);
          // Stale = a translation exists but the IT source changed since (its
          // current hash differs from the one stored at translation time).
          const stale = !!vals[f.key] && !!origHash[f.key] && origHash[f.key] !== sourceHash(src);
          return (
            <div key={f.key} style={{ marginBottom: 16 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8 }}>
                <label style={{ margin: 0 }}>
                  {f.label}
                  {stale && <span title="L'originale è stato modificato dopo questa traduzione — rivedila."
                    style={{ marginLeft: 8, fontSize: 11, color: "var(--danger)", fontWeight: 600 }}>⚠ originale aggiornato</span>}
                </label>
                {src.trim() && <button type="button" className="ghost" style={{ padding: "2px 8px", fontSize: 12 }}
                  onClick={() => aiOne(f)} disabled={!!aiBusy}>{aiBusy === f.key ? "…" : "✨ Traduci"}</button>}
              </div>
              <div style={{ background: "var(--bg)", border: "1px solid var(--line-soft)", borderRadius: "var(--radius-sm)", padding: "8px 10px", margin: "6px 0" }}>
                <div className="muted" style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: ".04em", marginBottom: 2 }}>Originale</div>
                {f.kind === "richtext"
                  // richtext: mostra l'originale FORMATTATO (come lo vede l'editor IT),
                  // non i tag HTML grezzi; altezza vincolata con scroll interno.
                  ? (src
                      // SANITIZZA: l'HTML può provenire da un campo scritto via
                      // API grezza (bypassando TipTap) → stored-XSS nell'origin
                      // admin se iniettato raw. DOMPurify neutralizza prima del render.
                      ? <div className="rte-preview" style={{ fontSize: 14, lineHeight: 1.6, maxHeight: 240, overflowY: "auto" }} dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(src) }} />
                      : <div style={{ fontSize: 13, color: "var(--muted)" }}>— (vuoto)</div>)
                  : <div style={{ fontSize: 13, whiteSpace: "pre-wrap", color: src ? "inherit" : "var(--muted)" }}>{src || "— (vuoto)"}</div>}
              </div>
              {f.kind === "text"
                ? <input type="text" value={vals[f.key] ?? ""} onChange={e => setVals({ ...vals, [f.key]: e.target.value })} placeholder="Traduzione…" />
                : f.kind === "richtext"
                // Stesso editor WYSIWYG dell'IT (Issue: la vista EN dev'essere la
                // medesima). RichTextEditor ora si sincronizza col value esterno,
                // così "✨ Traduci con AI" popola davvero l'editor.
                ? <RichTextEditor value={vals[f.key] ?? ""} onChange={html => setVals({ ...vals, [f.key]: html })} />
                : <textarea rows={f.rows ?? 3} value={vals[f.key] ?? ""} onChange={e => setVals({ ...vals, [f.key]: e.target.value })} placeholder="Traduzione…" />}
            </div>
          );
        })}
      </div>

      {imageFields && imageFields.length > 0 && (
        <div className="card">
          <h3 style={{ margin: "0 0 4px" }}>🖼️ Immagini per {current.toUpperCase()}</h3>
          <p className="muted" style={{ fontSize: 12, margin: "0 0 12px" }}>
            Opzionali: imposta un'immagine specifica per questa lingua. Lascia vuoto per usare quella originale.
          </p>
          {imageFields.map(f => (
            <div key={f.key} style={{ marginBottom: 14 }}>
              <label>{f.label}</label>
              <ImagePicker value={vals[f.key] || null} onChange={v => setVals({ ...vals, [f.key]: v || "" })} altPlaceholder={f.label} />
            </div>
          ))}
        </div>
      )}

      <div className="form-actions">
        {savedAt && <span className="muted" style={{ fontSize: 12, marginRight: 12 }}>Salvato {savedAt.toLocaleTimeString("it-IT")}</span>}
        <button className="primary" onClick={save} disabled={saving}>{saving ? "Salvataggio…" : "Salva traduzione"}</button>
      </div>
    </>
  );
}
