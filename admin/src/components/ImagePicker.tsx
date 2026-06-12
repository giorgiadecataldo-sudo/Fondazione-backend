// ImagePicker — used inside PageEditor and anywhere else we need to pick or
// upload an image stored in the central media library.
//
// Workflow:
//   - If the field has a value (storage_path), show preview + buttons "Cambia" / "Rimuovi".
//   - "Cambia" opens a modal with two tabs:
//       Carica nuova → drag&drop, uploads to media library, returns its path.
//       Scegli da libreria → grid of existing media (filterable), click to pick.
//
// Stores: just the storage_path string (no join needed by the public site).

import { useEffect, useState, type ChangeEvent, type DragEvent } from "react";
import { listMedia, listMediaTags, uploadMedia, mediaUrl, type MediaRow } from "../lib/media";
import Modal from "./Modal";

interface Props {
  value: string | null | undefined;       // storage_path
  onChange: (path: string | null) => void;
  defaultTag?: string;                     // tag to apply on upload (e.g. page slug)
  fallbackSrc?: string;                    // visual fallback when no value
  altPlaceholder?: string;
}

export default function ImagePicker({ value, onChange, defaultTag, fallbackSrc, altPlaceholder }: Props) {
  const [open, setOpen] = useState(false);
  const url = value ? mediaUrl(value) : (fallbackSrc || null);

  return (
    <>
      <div style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
        <div style={{ width: 140, height: 100, background: "var(--surface)", border: "1px solid var(--line)", borderRadius: "var(--radius-sm)", overflow: "hidden", display: "grid", placeItems: "center" }}>
          {url
            ? <img src={url} alt={altPlaceholder || ""} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
            : <span className="muted" style={{ fontSize: 12, textAlign: "center", padding: 8 }}>Nessuna foto</span>}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <button type="button" className="primary" onClick={() => setOpen(true)}>{value ? "Cambia foto" : "Aggiungi foto"}</button>
          {value && <button type="button" className="ghost" onClick={() => onChange(null)}>Rimuovi</button>}
          {value && <span className="muted" style={{ fontSize: 11, fontFamily: "monospace" }}>{value}</span>}
        </div>
      </div>
      {open && <PickerDialog defaultTag={defaultTag} onClose={() => setOpen(false)} onPick={p => { onChange(p); setOpen(false); }} />}
    </>
  );
}

// PickerDialog is single-pick by default (onPick(path) fires immediately on
// click). Passing `multiple` + `onPickMany` switches it to multi-select:
// library tiles toggle a selection (checkbox), the upload tab accepts several
// files at once, and a footer confirms the whole batch in one go. Existing
// single-pick call-sites (ImagePicker/FilePicker/RichTextEditor) are untouched.
export function PickerDialog({ onClose, onPick, onPickMany, defaultTag, multiple }: {
  onClose: () => void;
  onPick?: (path: string) => void;
  onPickMany?: (rows: MediaRow[]) => void;
  defaultTag?: string;
  multiple?: boolean;
}) {
  const [tab, setTab] = useState<"upload" | "library">("library");
  const [items, setItems] = useState<MediaRow[]>([]);
  const [loading, setLoading] = useState(true);
  // The library opens showing EVERYTHING. `defaultTag` is for tagging new
  // uploads only (see Props) — using it to pre-filter the library hid the whole
  // media library whenever the section's tag had no images yet (e.g. "banner"),
  // which read as "the picker is broken" (LL-119). The user can still narrow via
  // the tag dropdown below.
  const [tagFilter, setTagFilter] = useState<string>("");
  const [tagOptions, setTagOptions] = useState<string[]>([]);
  const [query, setQuery]         = useState<string>("");
  const [dragHover, setDragHover] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Multi-select working set, keyed by storage_path so library picks and
  // freshly uploaded files coexist without duplicates.
  const [selected, setSelected] = useState<Record<string, MediaRow>>({});
  const selectedRows = Object.values(selected);

  function toggle(row: MediaRow) {
    setSelected(prev => {
      const next = { ...prev };
      if (next[row.storage_path]) delete next[row.storage_path];
      else next[row.storage_path] = row;
      return next;
    });
  }

  async function load() {
    setLoading(true);
    try {
      // Image slots must never offer a PDF (it would render inside an <img>).
      const rows = await listMedia({ tag: tagFilter || undefined, query: query || undefined });
      setItems(rows.filter(r => (r.mime_type || "").startsWith("image/") || !r.mime_type));
    }
    catch (e: any) { setError(e.message); }
    finally { setLoading(false); }
  }
  useEffect(() => { load(); /* eslint-disable-next-line */ }, [tagFilter, query]);
  // Filter dropdown reflects the tags that ACTUALLY exist in this site's
  // library (not a hardcoded taxonomy). Loaded once when the dialog opens.
  useEffect(() => { listMediaTags().then(setTagOptions).catch(() => {}); }, []);

  async function handleFiles(files: FileList) {
    if (!files.length) return;
    setUploading(true); setError(null);
    try {
      const tags = defaultTag ? [defaultTag] : ["generale"];
      if (multiple) {
        // Upload every chosen file, add each to the selection, then surface
        // them in the library tab so the user can confirm the whole batch.
        const fresh: Record<string, MediaRow> = {};
        for (const file of Array.from(files)) {
          const row = await uploadMedia(file, { tags });
          fresh[row.storage_path] = row;
        }
        setSelected(prev => ({ ...prev, ...fresh }));
        setTab("library");
        await load();
      } else {
        const row = await uploadMedia(files[0], { tags });
        onPick?.(row.storage_path);
      }
    } catch (e: any) {
      setError(e.message || String(e));
    } finally {
      setUploading(false);
    }
  }

  function onDrop(e: DragEvent) {
    e.preventDefault(); setDragHover(false);
    if (e.dataTransfer.files?.length) handleFiles(e.dataTransfer.files);
  }

  return (
    <Modal onClose={onClose} ariaLabel="Libreria media" maxWidth={900}>
        <div style={{ display: "flex", gap: 4, borderBottom: "1px solid var(--line)", marginBottom: 16 }}>
          <button className={tab === "library" ? "primary" : "ghost"} onClick={() => setTab("library")} style={{ borderBottom: "0", borderRadius: "6px 6px 0 0" }}>📚 Scegli da libreria</button>
          <button className={tab === "upload" ? "primary" : "ghost"} onClick={() => setTab("upload")} style={{ borderBottom: "0", borderRadius: "6px 6px 0 0" }}>⬆️ Carica nuova</button>
          <div className="spacer" />
          <button className="ghost" onClick={onClose}>Chiudi</button>
        </div>

        {error && <div className="notice notice--err">{error}</div>}

        {tab === "upload" && (
          <label htmlFor="picker-upload" className={"dropzone" + (dragHover ? " dropzone--hover" : "")}
            onDragOver={e => { e.preventDefault(); setDragHover(true); }}
            onDragLeave={() => setDragHover(false)}
            onDrop={onDrop}>
            {uploading
              ? <>Upload in corso…</>
              : <>Trascina {multiple ? "le foto" : "una foto"} qui, oppure <u>clicca per scegliere</u>.<br/><span className="muted" style={{ fontSize: 13 }}>{multiple ? "Verranno salvate" : "Verrà salvata"} in libreria{defaultTag && <> col tag <b>{defaultTag}</b></>}{multiple ? " e aggiunte alla selezione." : " e assegnata al campo."}</span></>}
            <input id="picker-upload" type="file" accept="image/*" multiple={multiple} style={{ display: "none" }}
              onChange={(e: ChangeEvent<HTMLInputElement>) => e.target.files && handleFiles(e.target.files)} />
          </label>
        )}

        {tab === "library" && (
          <>
            <div className="row" style={{ marginBottom: 12, gap: 8 }}>
              <input type="text" placeholder="Cerca…" value={query} onChange={e => setQuery(e.target.value)} style={{ flex: 1 }} />
              <select value={tagFilter} onChange={e => setTagFilter(e.target.value)} style={{ width: 200 }}>
                <option value="">Tutti i tag</option>
                {tagOptions.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
            {loading ? <div className="muted">Caricamento…</div> : (
              items.length === 0 ? (
                <div style={{ padding: 40, textAlign: "center", color: "var(--muted)" }}>
                  Nessuna immagine in libreria{tagFilter && <> con tag <b>{tagFilter}</b></>}.
                  <br/><br/>
                  Passa al tab <b>Carica nuova</b> per aggiungerne una.
                </div>
              ) : (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))", gap: 10 }}>
                  {items.map(it => {
                    const isSel = multiple && !!selected[it.storage_path];
                    return (
                    <div key={it.id} onClick={() => multiple ? toggle(it) : onPick?.(it.storage_path)} style={{ cursor: "pointer", border: `2px solid ${isSel ? "var(--green)" : "transparent"}`, borderRadius: "var(--radius-sm)", overflow: "hidden", background: "white", position: "relative" }}
                      onMouseEnter={(e: any) => { if (!isSel) e.currentTarget.style.borderColor = "var(--green)"; }}
                      onMouseLeave={(e: any) => { if (!isSel) e.currentTarget.style.borderColor = "transparent"; }}>
                      {multiple && (
                        <span style={{ position: "absolute", top: 6, left: 6, width: 22, height: 22, borderRadius: "50%", background: isSel ? "var(--green)" : "rgba(255,255,255,.85)", border: "1px solid var(--line)", color: "white", display: "grid", placeItems: "center", fontSize: 13, fontWeight: 700, zIndex: 1 }}>{isSel ? "✓" : ""}</span>
                      )}
                      <div style={{ aspectRatio: "1", background: "var(--surface)" }}>
                        <img src={mediaUrl(it.storage_path) ?? ""} alt={it.alt || ""} style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
                      </div>
                      <div style={{ padding: "6px 8px", fontSize: 11, lineHeight: 1.3 }}>
                        <div style={{ fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{it.title || it.filename}</div>
                      </div>
                    </div>
                    );
                  })}
                </div>
              )
            )}
          </>
        )}

        {multiple && (
          <div style={{ display: "flex", alignItems: "center", gap: 12, borderTop: "1px solid var(--line)", marginTop: 16, paddingTop: 16 }}>
            <span className="muted" style={{ fontSize: 13 }}>{selectedRows.length} selezionat{selectedRows.length === 1 ? "o" : "i"}</span>
            <div className="spacer" />
            <button type="button" className="ghost" onClick={onClose}>Annulla</button>
            <button type="button" className="primary" disabled={selectedRows.length === 0}
              onClick={() => { onPickMany?.(selectedRows); onClose(); }}>
              Aggiungi selezionati{selectedRows.length ? ` (${selectedRows.length})` : ""}
            </button>
          </div>
        )}
    </Modal>
  );
}
