import { useEffect, useMemo, useState, type ChangeEvent, type DragEvent } from "react";
import {
  listMedia, uploadMedia, deleteMedia, mediaUrl, type MediaRow,
  listFolders, createFolder, renameFolder, deleteFolder, type MediaFolder,
} from "../lib/media";
import { sb } from "../lib/supabase";
import { useToast } from "../lib/toast";

// Fallback folder list used only until the media_folders table exists / is
// seeded (migration 0040). Once the table has rows it is the source of truth.
const PAGE_TAGS = ["home", "azienda", "servizi", "marchi", "nuovo", "usato", "ricambi", "news", "contatti", "generale"];

const isPdf = (m: MediaRow) => (m.mime_type || "") === "application/pdf";

// Card/thumbnail preview: real <img> for images, a document badge for PDFs
// (a PDF in an <img> would just show a broken-image icon).
function MediaThumb({ it }: { it: MediaRow }) {
  if (isPdf(it)) {
    return (
      <div style={{ display: "grid", placeItems: "center", gap: 4, width: "100%", height: "100%", color: "var(--muted)" }}>
        <span style={{ fontSize: 40, lineHeight: 1 }} aria-hidden>📄</span>
        <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: ".05em" }}>PDF</span>
      </div>
    );
  }
  return <img src={mediaUrl(it.storage_path) ?? ""} alt={it.alt || ""} style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />;
}

type TypeFilter = "all" | "image" | "pdf";

export default function MediaLibrary() {
  const toast = useToast();
  const [items, setItems] = useState<MediaRow[]>([]);
  const [folders, setFolders] = useState<MediaFolder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState<string | null>(null);
  const [tagFilter, setTagFilter] = useState<string>("");
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("all");
  const [query, setQuery]         = useState<string>("");
  const [editing, setEditing]     = useState<MediaRow | null>(null);
  const [dragHover, setDragHover] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{ done: number; total: number } | null>(null);
  // Bulk selection (delete / move-between-folders)
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected]     = useState<Set<string>>(new Set());
  const [bulkBusy, setBulkBusy]     = useState(false);

  async function load() {
    setLoading(true); setError(null);
    try {
      setItems(await listMedia({ tag: tagFilter || undefined, query: query || undefined }));
      setSelected(new Set());  // ids may no longer be visible after a reload
      // Folders are independent of the tag/query filters; tolerate the table
      // not existing yet (pre-0040) by falling back to the legacy tag list.
      try { setFolders(await listFolders()); } catch { setFolders([]); }
    } catch (e: any) {
      setError(e.message || String(e));
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { load(); /* eslint-disable-next-line */ }, [tagFilter, query]);

  // Tags actually present in the library, with counts (used in sidebar)
  const tagCounts = useMemo(() => {
    const m = new Map<string, number>();
    items.forEach(it => it.tags?.forEach(t => m.set(t, (m.get(t) || 0) + 1)));
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [items]);

  // Image/document split (tag + query are filtered server-side in load()).
  const imgCount = useMemo(() => items.filter(it => !isPdf(it)).length, [items]);
  const pdfCount = useMemo(() => items.filter(isPdf).length, [items]);
  const visible  = useMemo(
    () => items.filter(it => typeFilter === "all" ? true : typeFilter === "pdf" ? isPdf(it) : !isPdf(it)),
    [items, typeFilter],
  );

  // Authoritative folder list: media_folders table when present (seeded by
  // 0040), else the legacy PAGE_TAGS fallback; either way UNION any tag that
  // is actually present on media but not (yet) a registered folder.
  const folderList = useMemo(() => {
    const names = folders.length ? folders.map(f => f.name) : [...PAGE_TAGS];
    const set = new Set(names);
    tagCounts.forEach(([t]) => { if (!set.has(t)) { names.push(t); set.add(t); } });
    return names;
  }, [folders, tagCounts]);

  // Move target = every folder minus the one we're currently viewing.
  const folderOptions = useMemo(() => {
    const set = new Set<string>(folderList);
    if (tagFilter) set.delete(tagFilter);
    return [...set];
  }, [folderList, tagFilter]);

  async function onNewFolder() {
    const v = prompt("Nome della nuova cartella:");
    if (v == null) return;
    const n = v.trim().toLowerCase();
    if (!n) return;
    try { await createFolder(n); await load(); }
    catch (e: any) { toast.error(e.message || String(e)); }
  }

  async function onRenameFolder(name: string) {
    const v = prompt(`Rinomina la cartella "${name}" in:`, name);
    if (v == null) return;
    const n = v.trim().toLowerCase();
    if (!n || n === name) return;
    try {
      await renameFolder(name, n);
      if (tagFilter === name) setTagFilter(n);
      await load();
    } catch (e: any) { toast.error(e.message || String(e)); }
  }

  async function onDeleteFolder(name: string) {
    const n = tagCounts.find(([t]) => t === name)?.[1] ?? 0;
    const msg = n > 0
      ? `Eliminare la cartella "${name}"? I ${n} file NON verranno cancellati: perderanno solo questo tag (restano in libreria).`
      : `Eliminare la cartella vuota "${name}"?`;
    if (!confirm(msg)) return;
    try {
      await deleteFolder(name);
      if (tagFilter === name) setTagFilter("");
      await load();
    } catch (e: any) { toast.error(e.message || String(e)); }
  }

  function toggleSel(id: string) {
    setSelected(prev => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });
  }
  function exitSelect() { setSelectMode(false); setSelected(new Set()); }

  async function bulkDelete() {
    const rows = items.filter(it => selected.has(it.id));
    if (!rows.length) return;
    if (!confirm(`Eliminare ${rows.length} file? Verranno rimossi anche dal sito ovunque siano usati.`)) return;
    setBulkBusy(true);
    try { for (const r of rows) await deleteMedia(r); await load(); }
    catch (e: any) { toast.error(e.message || String(e)); }
    finally { setBulkBusy(false); }
  }

  // Move = re-tag. Remove the source folder tag (the active filter, if any),
  // add the chosen target tag. With no active filter it just adds the tag.
  async function bulkMove(target: string) {
    const rows = items.filter(it => selected.has(it.id));
    if (!rows.length || !target) return;
    setBulkBusy(true);
    try {
      for (const r of rows) {
        const next = new Set(r.tags || []);
        if (tagFilter) next.delete(tagFilter);
        next.add(target);
        const { error } = await sb.from("media").update({ tags: [...next] }).eq("id", r.id);
        if (error) throw new Error(error.message);
      }
      await load();
    } catch (e: any) { toast.error(e.message || String(e)); }
    finally { setBulkBusy(false); }
  }

  async function handleFiles(files: FileList) {
    setUploadProgress({ done: 0, total: files.length });
    const defaultTag = tagFilter || "generale";
    for (let i = 0; i < files.length; i++) {
      try {
        await uploadMedia(files[i], { tags: [defaultTag] }, { allowDocuments: true });
      } catch (e: any) {
        toast.error(e.message || String(e));
      }
      setUploadProgress({ done: i + 1, total: files.length });
    }
    setUploadProgress(null);
    load();
  }

  function onDrop(e: DragEvent) {
    e.preventDefault(); setDragHover(false);
    if (e.dataTransfer.files?.length) handleFiles(e.dataTransfer.files);
  }

  async function handleDelete(it: MediaRow) {
    if (!confirm(`Eliminare "${it.title || it.filename}"? Il file verrà rimosso anche dal sito ovunque sia usato.`)) return;
    try { await deleteMedia(it); load(); }
    catch (e: any) { toast.error(e.message); }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>🖼️ Media library</h1>
          <p className="sub">Foto e documenti (PDF) del sito. Carica nuovi file, taggali per pagina, riusali ovunque.</p>
        </div>
      </div>

      {error && <div className="notice notice--err">{error}</div>}

      <div style={{ display: "grid", gridTemplateColumns: "220px 1fr", gap: 20, alignItems: "start" }}>
        <aside style={{ position: "sticky", top: 16, alignSelf: "start", maxHeight: "calc(100vh - 32px)", overflowY: "auto" }}>
          <div className="card">
            <div className="row" style={{ justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
              <h3 style={{ margin: 0, fontSize: 14, textTransform: "uppercase", letterSpacing: ".05em", color: "var(--muted)" }}>Cartelle</h3>
              <button className="ghost" title="Nuova cartella" style={{ padding: "2px 9px", fontSize: 16, lineHeight: 1 }} onClick={onNewFolder}>＋</button>
            </div>
            <div className="row" style={{ flexDirection: "column", alignItems: "stretch", gap: 4 }}>
              <button className={"ghost" + (tagFilter === "" ? " primary" : "")} style={{ textAlign: "left" }} onClick={() => setTagFilter("")}>Tutte ({items.length})</button>
              {folderList.map(name => {
                const n = tagCounts.find(([t]) => t === name)?.[1] ?? 0;
                const active = tagFilter === name;
                return (
                  <div key={name} style={{ display: "flex", alignItems: "stretch", gap: 2 }}>
                    <button className={"ghost" + (active ? " primary" : "")} style={{ textAlign: "left", flex: 1, minWidth: 0 }} onClick={() => setTagFilter(name)}>
                      {name} {n > 0 && <span style={{ opacity: .65, fontSize: 12 }}>({n})</span>}
                    </button>
                    <button className="ghost" title={`Rinomina "${name}"`} style={{ padding: "0 7px" }} onClick={() => onRenameFolder(name)}>✏️</button>
                    <button className="ghost" title={`Elimina cartella "${name}"`} style={{ padding: "0 7px" }} onClick={() => onDeleteFolder(name)}>🗑</button>
                  </div>
                );
              })}
            </div>
          </div>
        </aside>

        <div>
          <div className="card" style={{ marginBottom: 16 }}>
            <input type="text" placeholder="Cerca per nome, titolo, alt…" value={query} onChange={e => setQuery(e.target.value)} style={{ marginBottom: 12 }} />
            <label htmlFor="lib-upload" className={"dropzone" + (dragHover ? " dropzone--hover" : "")}
              onDragOver={e => { e.preventDefault(); setDragHover(true); }}
              onDragLeave={() => setDragHover(false)}
              onDrop={onDrop}>
              {uploadProgress
                ? <>Upload in corso… {uploadProgress.done}/{uploadProgress.total}</>
                : <>Trascina foto o PDF qui, oppure <u>clicca per scegliere</u>. {tagFilter && <>Verranno taggati automaticamente come <b>{tagFilter}</b>.</>}</>}
              <input id="lib-upload" type="file" multiple accept="image/*,application/pdf" style={{ display: "none" }}
                onChange={(e: ChangeEvent<HTMLInputElement>) => e.target.files && handleFiles(e.target.files)} />
            </label>
          </div>

          {/* Type tabs (images vs documents) + bulk-select controls */}
          <div className="row" style={{ marginBottom: 12, flexWrap: "wrap", rowGap: 8 }}>
            <div className="row" style={{ gap: 6 }}>
              {([["all", "Tutti", items.length], ["image", "🖼️ Immagini", imgCount], ["pdf", "📄 Documenti", pdfCount]] as const).map(([k, label, n]) => (
                <button key={k} className={"ghost" + (typeFilter === k ? " primary" : "")} onClick={() => setTypeFilter(k as TypeFilter)}>
                  {label} <span style={{ opacity: .7 }}>({n})</span>
                </button>
              ))}
            </div>
            <div className="spacer" />
            {!selectMode ? (
              <button className="ghost" onClick={() => setSelectMode(true)}>☑️ Seleziona</button>
            ) : (
              <>
                <button className="ghost" onClick={() => setSelected(new Set(visible.map(it => it.id)))}>Seleziona tutto</button>
                <button className="ghost" onClick={exitSelect}>Annulla</button>
              </>
            )}
          </div>

          {/* Bulk action bar — sticky so it stays in reach while scrolling */}
          {selectMode && selected.size > 0 && (
            <div className="card" style={{ marginBottom: 16, display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", position: "sticky", top: 16, zIndex: 5 }}>
              <strong>{selected.size} selezionati</strong>
              <div className="spacer" />
              <select value="" disabled={bulkBusy} onChange={e => { if (e.target.value) bulkMove(e.target.value); }} style={{ width: "auto" }}>
                <option value="">📁 Sposta in cartella…</option>
                {folderOptions.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
              <button className="danger" disabled={bulkBusy} onClick={bulkDelete}>{bulkBusy ? "Attendere…" : "🗑 Elimina"}</button>
            </div>
          )}

          {loading ? <div className="muted">Caricamento…</div> : (
            visible.length === 0 ? (
              <div className="card" style={{ textAlign: "center", padding: 40 }}>
                <div className="muted">Nessun file{tagFilter ? ` taggato "${tagFilter}"` : ""}{typeFilter !== "all" ? ` (${typeFilter === "pdf" ? "documenti" : "immagini"})` : ""}.</div>
              </div>
            ) : (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(160px, 1fr))", gap: 12 }}>
                {visible.map(it => {
                  const isSel = selected.has(it.id);
                  return (
                    <div key={it.id}
                      style={{ background: "white", border: isSel ? "2px solid var(--green)" : "1px solid var(--line)", borderRadius: "var(--radius-sm)", overflow: "hidden", cursor: "pointer", position: "relative" }}
                      onClick={() => selectMode ? toggleSel(it.id) : setEditing(it)}>
                      {selectMode && (
                        <div style={{ position: "absolute", top: 6, left: 6, zIndex: 1, width: 22, height: 22, borderRadius: 4, background: isSel ? "var(--green)" : "rgba(255,255,255,.9)", border: "1px solid var(--line)", display: "grid", placeItems: "center", color: "#fff", fontSize: 14, pointerEvents: "none" }}>
                          {isSel ? "✓" : ""}
                        </div>
                      )}
                      <div style={{ aspectRatio: "1", background: "var(--surface)", overflow: "hidden" }}>
                        <MediaThumb it={it} />
                      </div>
                      <div style={{ padding: "8px 10px", fontSize: 12 }}>
                        <div style={{ fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{it.title || it.filename}</div>
                        {it.tags?.length > 0 && <div className="muted" style={{ fontSize: 11, marginTop: 2 }}>{it.tags.join(" · ")}</div>}
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          )}
        </div>
      </div>

      {editing && <MediaDetailDialog item={editing} onClose={() => { setEditing(null); load(); }} onDelete={() => { handleDelete(editing); setEditing(null); }} />}
    </>
  );
}

function MediaDetailDialog({ item, onClose, onDelete }: { item: MediaRow; onClose: () => void; onDelete: () => void }) {
  const [title, setTitle]     = useState(item.title || "");
  const [alt, setAlt]         = useState(item.alt || "");
  const [caption, setCaption] = useState(item.caption || "");
  const [tagsStr, setTagsStr] = useState((item.tags || []).join(", "));
  const [saving, setSaving]   = useState(false);
  const [error, setError]     = useState<string | null>(null);
  const [copied, setCopied]   = useState(false);
  const pdf = isPdf(item);
  const publicUrl = mediaUrl(item.storage_path) ?? "";

  async function copyLink() {
    try { await navigator.clipboard.writeText(publicUrl); setCopied(true); setTimeout(() => setCopied(false), 1500); }
    catch { /* clipboard blocked: ignore */ }
  }

  async function save() {
    setSaving(true); setError(null);
    const tags = tagsStr.split(",").map(s => s.trim()).filter(Boolean);
    const { error } = await sb.from("media").update({ title, alt, caption, tags }).eq("id", item.id);
    setSaving(false);
    if (error) setError(error.message); else onClose();
  }

  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", display: "grid", placeItems: "center", zIndex: 100, padding: 24 }}>
      <div onClick={e => e.stopPropagation()} style={{ background: "white", borderRadius: "var(--radius-lg)", padding: 24, maxWidth: 900, width: "100%", maxHeight: "90vh", overflow: "auto" }}>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 320px", gap: 24 }}>
          <div>
            {pdf ? (
              <div style={{ display: "grid", placeItems: "center", gap: 10, aspectRatio: "4 / 3", background: "var(--surface)", borderRadius: 8, color: "var(--muted)" }}>
                <span style={{ fontSize: 64, lineHeight: 1 }} aria-hidden>📄</span>
                <a href={publicUrl} target="_blank" rel="noopener noreferrer" className="primary" style={{ textDecoration: "none", padding: "8px 14px", borderRadius: "var(--radius-sm)" }}>Apri PDF</a>
              </div>
            ) : (
              <img src={publicUrl} alt={item.alt || ""} style={{ width: "100%", borderRadius: 8, display: "block" }} />
            )}
            <div className="muted" style={{ fontSize: 12, marginTop: 8 }}>
              {item.width && item.height && <>{item.width}×{item.height}px · </>}
              {item.file_size_bytes && <>{Math.round(item.file_size_bytes / 1024)} KB · </>}
              {item.mime_type}
            </div>
            <div className="muted" style={{ fontSize: 11, marginTop: 4, fontFamily: "monospace" }}>{item.storage_path}</div>
            <button type="button" className="ghost" style={{ marginTop: 8 }} onClick={copyLink}>{copied ? "✓ Copiato" : "🔗 Copia link pubblico"}</button>
          </div>
          <div>
            <h3 style={{ marginTop: 0 }}>{pdf ? "Modifica documento" : "Modifica immagine"}</h3>
            {error && <div className="notice notice--err">{error}</div>}
            <label>Titolo (interno)</label>
            <input type="text" value={title} onChange={e => setTitle(e.target.value)} />
            {!pdf && <>
              <div style={{ marginTop: 12 }} />
              <label>Testo alternativo (alt) — per l'accessibilità</label>
              <input type="text" value={alt} onChange={e => setAlt(e.target.value)} placeholder="es. Trattore in campo all'alba" />
            </>}
            <div style={{ marginTop: 12 }} />
            <label>Caption (opzionale)</label>
            <input type="text" value={caption} onChange={e => setCaption(e.target.value)} />
            <div style={{ marginTop: 12 }} />
            <label>Tag (separati da virgola)</label>
            <input type="text" value={tagsStr} onChange={e => setTagsStr(e.target.value)} placeholder="es. home, hero" />
            <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>Suggeriti: home, azienda, servizi, marchi, nuovo, usato, ricambi, news, contatti, generale.</div>

            <div className="form-actions">
              <button className="ghost danger" style={{ color: "var(--danger)" }} onClick={onDelete}>Elimina</button>
              <div className="spacer" />
              <button className="ghost" onClick={onClose}>Chiudi</button>
              <button className="primary" onClick={save} disabled={saving}>{saving ? "Salvataggio…" : "Salva"}</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
