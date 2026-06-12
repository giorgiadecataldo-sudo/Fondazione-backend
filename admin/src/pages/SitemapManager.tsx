import { useEffect, useState } from "react";
import { sb } from "../lib/supabase";

// Editable sitemap (free URL list). Served LIVE by the `sitemap` edge function
// (.xml + .html) — edits are visible immediately, no rebuild/redeploy. Mirrors
// the simple add/remove/reorder pattern of FooterEditor (no drag-drop dep).

const CHANGEFREQ = ["always", "hourly", "daily", "weekly", "monthly", "yearly", "never"];
const FN_BASE = (import.meta.env.VITE_SUPABASE_URL as string).replace(/\/$/, "") + "/functions/v1/sitemap";

interface Row {
  id?: string;
  loc: string;
  priority: number;
  changefreq: string;
  active: boolean;
}

function moveItem<T>(arr: T[], i: number, dir: -1 | 1): T[] {
  const j = i + dir;
  if (j < 0 || j >= arr.length) return arr;
  const next = arr.slice();
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

export default function SitemapManager() {
  const [rows, setRows] = useState<Row[]>([]);
  const [originalIds, setOriginalIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<Date | null>(null);

  function load() {
    setLoading(true);
    sb.from("sitemap_urls").select("id, loc, priority, changefreq, active").order("sort_order", { ascending: true })
      .then(({ data, error }) => {
        if (error) setError(error.message);
        else {
          const rs = (data || []).map((r: any) => ({
            id: r.id, loc: r.loc, priority: Number(r.priority), changefreq: r.changefreq, active: r.active,
          }));
          setRows(rs);
          setOriginalIds(rs.filter(r => r.id).map(r => r.id as string));
        }
        setLoading(false);
      });
  }
  useEffect(load, []);

  function update(i: number, patch: Partial<Row>) {
    setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  }

  // Download the LIVE sitemap (as served by the edge function) to a local file.
  // The links above just open it in the browser; this forces a real download.
  async function download(url: string, filename: string, mime: string) {
    try {
      const res = await fetch(url);
      const text = await res.text();
      const blob = new Blob([text], { type: mime });
      const href = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = href; a.download = filename; a.click();
      URL.revokeObjectURL(href);
    } catch (e: any) {
      setError("Download fallito: " + (e?.message || e));
    }
  }

  async function save() {
    setSaving(true); setError(null);
    const clean = rows.filter(r => (r.loc || "").trim());
    // dedupe by loc (the DB has a UNIQUE constraint; surface it nicely instead of a 409)
    const seen = new Set<string>();
    for (const r of clean) {
      const k = r.loc.trim();
      if (seen.has(k)) { setError(`URL duplicato: ${k}`); setSaving(false); return; }
      seen.add(k);
    }
    const currentIds = clean.filter(r => r.id).map(r => r.id as string);
    const toDelete = originalIds.filter(id => !currentIds.includes(id));
    if (toDelete.length) {
      const { error: delErr } = await sb.from("sitemap_urls").delete().in("id", toDelete);
      if (delErr) { setError(delErr.message); setSaving(false); return; }
    }
    // sort_order reflects the overall order; split insert (new, id auto) from
    // update (existing) — a single mixed upsert sends id=null for new rows → 400.
    const base = (r: Row, i: number) => ({
      loc: r.loc.trim(), priority: r.priority, changefreq: r.changefreq, active: r.active, sort_order: (i + 1) * 10,
    });
    const inserts = clean.map((r, i) => ({ r, i })).filter(x => !x.r.id).map(x => base(x.r, x.i));
    const updates = clean.map((r, i) => ({ r, i })).filter(x => x.r.id).map(x => ({ id: x.r.id as string, ...base(x.r, x.i) }));
    if (inserts.length) {
      const { error: insErr } = await sb.from("sitemap_urls").insert(inserts);
      if (insErr) { setError(insErr.message); setSaving(false); return; }
    }
    if (updates.length) {
      const { error: upErr } = await sb.from("sitemap_urls").upsert(updates, { onConflict: "id" });
      if (upErr) { setError(upErr.message); setSaving(false); return; }
    }
    setSaving(false);
    setSavedAt(new Date());
    load();
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>🗺️ Sitemap</h1>
          <p className="sub">Lista URL della sitemap. Servita in tempo reale (le modifiche sono subito online).</p>
        </div>
        <div>
          {savedAt && <span className="muted" style={{ fontSize: 12, marginRight: 12 }}>Salvato {savedAt.toLocaleTimeString("it-IT")}</span>}
          <button className="primary" onClick={save} disabled={saving}>{saving ? "Salvataggio…" : "Salva sitemap"}</button>
        </div>
      </div>

      {error && <div className="notice notice--err">{error}</div>}

      <div className="card">
        <p className="muted" style={{ fontSize: 13, margin: "0 0 8px" }}>
          Vedi la sitemap generata:{" "}
          <a href={FN_BASE} target="_blank" rel="noreferrer">.xml ↗</a>{" · "}
          <a href={FN_BASE + "?format=html"} target="_blank" rel="noreferrer">.html ↗</a>.
          {" "}Gli URL che iniziano con <code>/</code> usano automaticamente il dominio del sito.
          {" "}La sitemap include anche, in automatico, news/prodotti/marchi/pagine pubblicati.
        </p>
        <div style={{ display: "flex", gap: 8, margin: "0 0 12px" }}>
          <button className="ghost" type="button"
            onClick={() => download(FN_BASE, "sitemap.xml", "application/xml")}>
            ⬇ Scarica .xml
          </button>
          <button className="ghost" type="button"
            onClick={() => download(FN_BASE + "?format=html", "sitemap.html", "text/html")}>
            ⬇ Scarica .html
          </button>
        </div>

        {loading ? <div className="muted">Caricamento…</div> : (
          <table className="table">
            <thead>
              <tr>
                <th style={{ width: "52%" }}>URL (assoluto o /path)</th>
                <th>Priorità</th>
                <th>Frequenza</th>
                <th>Attivo</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && <tr><td colSpan={5} className="muted">Nessun URL. Aggiungine uno qui sotto.</td></tr>}
              {rows.map((r, i) => (
                <tr key={r.id ?? "new-" + i}>
                  <td><input type="text" value={r.loc} placeholder="/nuova-pagina/ oppure https://…" onChange={e => update(i, { loc: e.target.value })} style={{ width: "100%" }} /></td>
                  <td>
                    <input type="number" min={0} max={1} step={0.1} value={r.priority} onChange={e => update(i, { priority: Math.max(0, Math.min(1, Number(e.target.value))) })} style={{ width: 70 }} />
                  </td>
                  <td>
                    <select value={r.changefreq} onChange={e => update(i, { changefreq: e.target.value })}>
                      {CHANGEFREQ.map(c => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </td>
                  <td style={{ textAlign: "center" }}>
                    <input type="checkbox" checked={r.active} onChange={e => update(i, { active: e.target.checked })} style={{ width: "auto" }} />
                  </td>
                  <td className="actions" style={{ whiteSpace: "nowrap" }}>
                    <button type="button" className="linklike" onClick={() => setRows(moveItem(rows, i, -1))} style={{ cursor: "pointer" }}>↑</button>{" · "}
                    <button type="button" className="linklike" onClick={() => setRows(moveItem(rows, i, 1))} style={{ cursor: "pointer" }}>↓</button>{" · "}
                    <button type="button" className="linklike danger" style={{ color: "var(--danger)", cursor: "pointer" }} onClick={() => setRows(rows.filter((_, j) => j !== i))}>×</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        <div style={{ marginTop: 12 }}>
          <button className="ghost" onClick={() => setRows([...rows, { loc: "", priority: 0.5, changefreq: "weekly", active: true }])}>+ Aggiungi URL</button>
        </div>
      </div>
    </>
  );
}
