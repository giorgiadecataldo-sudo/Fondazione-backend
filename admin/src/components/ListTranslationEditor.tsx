import { useEffect, useState } from "react";
import { sb } from "../lib/supabase";
import { useLocale, sourceHash } from "../lib/locale";
import { aiTranslate } from "../lib/translate";
import type { TransFieldDef } from "./EntityTranslationPanel";

// i18n (migration 0028). Translation editor for a LIST of rows of one entity
// (FAQ, banners, brands, categories). Batch-loads every row's translations for
// the current language in ONE query, shows the original next to each input, and
// saves changed fields via set_translation. Used by the list editors when a
// non-default language is selected (they render this instead of the CRUD list).

export interface TransItem {
  id: string;            // entity_id (uuid / slug)
  title: string;         // row heading shown to the editor
  fields: TransFieldDef[];
}

export default function ListTranslationEditor({
  entity, items, emptyHint,
}: {
  entity: string;
  items: TransItem[];
  emptyHint?: string;
}) {
  const { current, defaultCode } = useLocale();
  // vals[id][field] = translation; orig = loaded snapshot for the dirty diff.
  const [vals, setVals] = useState<Record<string, Record<string, string>>>({});
  const [orig, setOrig] = useState<Record<string, Record<string, string>>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [aiBusy, setAiBusy] = useState<string | null>(null); // "id|field", or "*"

  const ids = items.map(i => i.id);
  const idsKey = ids.join(",");

  async function aiOne(itemId: string, f: TransFieldDef) {
    const src = f.source == null ? "" : String(f.source);
    if (!src.trim()) return;
    setAiBusy(itemId + "|" + f.key); setError(null);
    try {
      const v = await aiTranslate(src, current, { format: f.kind === "richtext" ? "html" : "text" });
      if (v) setVal(itemId, f.key, v);
    } catch (e: any) { setError(e?.message || String(e)); }
    finally { setAiBusy(null); }
  }
  async function aiAllMissing() {
    setAiBusy("*"); setError(null);
    try {
      for (const it of items) for (const f of it.fields) {
        const src = f.source == null ? "" : String(f.source);
        if (!src.trim() || (vals[it.id]?.[f.key] || "").trim()) continue;
        const v = await aiTranslate(src, current, { format: f.kind === "richtext" ? "html" : "text" });
        if (v) setVal(it.id, f.key, v);
      }
    } catch (e: any) { setError(e?.message || String(e)); }
    finally { setAiBusy(null); }
  }

  useEffect(() => {
    if (!ids.length) { setVals({}); setOrig({}); setLoading(false); return; }
    setLoading(true);
    sb.from("content_translations")
      .select("entity_id,field,value")
      .eq("entity", entity).eq("locale", current)
      .in("entity_id", ids)
      .then(({ data, error }) => {
        if (error) setError(error.message);
        const m: Record<string, Record<string, string>> = {};
        (data || []).forEach((r: any) => {
          if (r.value == null) return;
          (m[r.entity_id] = m[r.entity_id] || {})[r.field] = r.value;
        });
        setVals(m); setOrig(JSON.parse(JSON.stringify(m))); setLoading(false);
      });
  }, [entity, current, idsKey]); // eslint-disable-line react-hooks/exhaustive-deps

  function setVal(id: string, field: string, v: string) {
    setVals(prev => ({ ...prev, [id]: { ...(prev[id] || {}), [field]: v } }));
  }

  async function save() {
    setSaving(true); setError(null);
    try {
      for (const it of items) {
        for (const f of it.fields) {
          const nv = vals[it.id]?.[f.key];
          const ov = orig[it.id]?.[f.key];
          if ((nv ?? "") === (ov ?? "")) continue;
          const cleared = nv == null || nv === "";
          const { error } = await sb.rpc("set_translation", {
            p_entity: entity, p_entity_id: it.id, p_field: f.key, p_locale: current,
            p_value: cleared ? null : nv,
            p_source_hash: cleared ? null : sourceHash(f.source == null ? "" : String(f.source)),
            p_status: "reviewed",
          });
          if (error) throw error;
        }
      }
      setOrig(JSON.parse(JSON.stringify(vals)));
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
          🈯 Stai traducendo in <b>{current.toUpperCase()}</b>. L'originale (<b>{defaultCode.toUpperCase()}</b>) è
          in sola lettura. Lascia vuoto per usare l'originale.
        </p>
      </div>

      {error && <div className="notice notice--err">{error}</div>}

      {items.length === 0 && (
        <div className="card"><p className="muted" style={{ margin: 0 }}>{emptyHint || "Niente da tradurre."}</p></div>
      )}

      {items.length > 0 && (
        <div style={{ marginBottom: 12 }}>
          <button className="ghost" onClick={aiAllMissing} disabled={!!aiBusy}>
            {aiBusy === "*" ? "Traduzione in corso…" : "✨ Traduci con AI tutto il mancante"}
          </button>
          <span className="muted" style={{ fontSize: 12, marginLeft: 8 }}>Bozza AI: rivedi e poi Salva.</span>
        </div>
      )}

      {items.map(it => (
        <div className="card" key={it.id}>
          <h3 style={{ margin: "0 0 12px" }}>{it.title || <span className="muted">(senza titolo)</span>}</h3>
          {it.fields.map(f => {
            const src = f.source == null ? "" : String(f.source);
            return (
              <div key={f.key} style={{ marginBottom: 14 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8 }}>
                  <label style={{ margin: 0 }}>{f.label}</label>
                  {src.trim() && <button type="button" className="ghost" style={{ padding: "2px 8px", fontSize: 12 }}
                    onClick={() => aiOne(it.id, f)} disabled={!!aiBusy}>{aiBusy === (it.id + "|" + f.key) ? "…" : "✨ Traduci"}</button>}
                </div>
                <div style={{ background: "var(--bg)", border: "1px solid var(--line-soft)", borderRadius: "var(--radius-sm)", padding: "6px 10px", marginBottom: 6 }}>
                  <div className="muted" style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: ".04em", marginBottom: 2 }}>Originale</div>
                  <div style={{ fontSize: 13, whiteSpace: "pre-wrap", color: src ? "inherit" : "var(--muted)" }}>{src || "— (vuoto)"}</div>
                </div>
                {f.kind === "text"
                  ? <input type="text" value={vals[it.id]?.[f.key] ?? ""} onChange={e => setVal(it.id, f.key, e.target.value)} placeholder="Traduzione…" />
                  : <textarea rows={f.rows ?? 3} value={vals[it.id]?.[f.key] ?? ""} onChange={e => setVal(it.id, f.key, e.target.value)} placeholder="Traduzione…" />}
              </div>
            );
          })}
        </div>
      ))}

      {items.length > 0 && (
        <div className="form-actions">
          {savedAt && <span className="muted" style={{ fontSize: 12, marginRight: 12 }}>Salvato {savedAt.toLocaleTimeString("it-IT")}</span>}
          <button className="primary" onClick={save} disabled={saving}>{saving ? "Salvataggio…" : "Salva traduzioni"}</button>
        </div>
      )}
    </>
  );
}
