// FilePicker — twin of ImagePicker, but for PDF documents (datasheets,
// brochures, modules). Used by ProductForm (scheda tecnica) and by PageEditor
// for fields of kind:"file".
//
// Workflow mirrors ImagePicker:
//   - If the field has a value (storage_path), show it + "Apri" / "Cambia" / "Rimuovi".
//   - "Cambia" opens a modal with two tabs:
//       Carica nuovo  → upload a PDF to the media library, returns its path.
//       Scegli da libreria → grid of existing PDFs (filterable), click to pick.
//
// Stores: just the storage_path string (no join needed by the public site).
// The library grid lists ONLY PDFs (images live in ImagePicker).

import { useEffect, useState, type ChangeEvent, type DragEvent } from "react";
import Modal from "./Modal";
import { listMedia, uploadMedia, mediaUrl, ALLOWED_DOC_MIME, type MediaRow } from "../lib/media";

interface Props {
  value: string | null | undefined;       // storage_path
  onChange: (path: string | null) => void;
  defaultTag?: string;                     // tag to apply on upload (e.g. page slug)
}

const isPdf = (m: MediaRow) => ALLOWED_DOC_MIME.includes(m.mime_type || "");

export default function FilePicker({ value, onChange, defaultTag }: Props) {
  const [open, setOpen] = useState(false);
  const url = value ? mediaUrl(value) : null;

  return (
    <>
      <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
          <span style={{ fontSize: 22 }} aria-hidden>{value ? "📄" : "—"}</span>
          {value
            ? <a href={url ?? "#"} target="_blank" rel="noopener noreferrer" style={{ fontSize: 13, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>Apri PDF allegato</a>
            : <span className="muted" style={{ fontSize: 13 }}>Nessun documento</span>}
        </div>
        <div style={{ display: "flex", gap: 6 }}>
          <button type="button" className="primary" onClick={() => setOpen(true)}>{value ? "Cambia" : "Aggiungi PDF"}</button>
          {value && <button type="button" className="ghost" onClick={() => onChange(null)}>Rimuovi</button>}
        </div>
      </div>
      {value && <div className="muted" style={{ fontSize: 11, fontFamily: "monospace", marginTop: 4 }}>{value}</div>}
      {open && <PickerDialog defaultTag={defaultTag} onClose={() => setOpen(false)} onPick={p => { onChange(p); setOpen(false); }} />}
    </>
  );
}

function PickerDialog({ onClose, onPick, defaultTag }: { onClose: () => void; onPick: (path: string) => void; defaultTag?: string }) {
  const [tab, setTab] = useState<"upload" | "library">("library");
  const [items, setItems] = useState<MediaRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery]         = useState<string>("");
  const [dragHover, setDragHover] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    try { setItems((await listMedia({ query: query || undefined })).filter(isPdf)); }
    catch (e: any) { setError(e.message); }
    finally { setLoading(false); }
  }
  useEffect(() => { load(); /* eslint-disable-next-line */ }, [query]);

  async function handleFiles(files: FileList) {
    if (!files.length) return;
    setUploading(true); setError(null);
    try {
      const file = files[0];
      const tags = defaultTag ? [defaultTag] : ["documenti"];
      const row  = await uploadMedia(file, { tags }, { allowDocuments: true });
      onPick(row.storage_path);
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
    <Modal onClose={onClose} ariaLabel="Libreria documenti" maxWidth={760}>
        <div style={{ display: "flex", gap: 4, borderBottom: "1px solid var(--line)", marginBottom: 16 }}>
          <button className={tab === "library" ? "primary" : "ghost"} onClick={() => setTab("library")} style={{ borderBottom: "0", borderRadius: "6px 6px 0 0" }}>📚 Scegli da libreria</button>
          <button className={tab === "upload" ? "primary" : "ghost"} onClick={() => setTab("upload")} style={{ borderBottom: "0", borderRadius: "6px 6px 0 0" }}>⬆️ Carica nuovo</button>
          <div className="spacer" />
          <button className="ghost" onClick={onClose}>Chiudi</button>
        </div>

        {error && <div className="notice notice--err">{error}</div>}

        {tab === "upload" && (
          <label htmlFor="filepicker-upload" className={"dropzone" + (dragHover ? " dropzone--hover" : "")}
            onDragOver={e => { e.preventDefault(); setDragHover(true); }}
            onDragLeave={() => setDragHover(false)}
            onDrop={onDrop}>
            {uploading
              ? <>Upload in corso…</>
              : <>Trascina un PDF qui, oppure <u>clicca per scegliere</u>.<br/><span className="muted" style={{ fontSize: 13 }}>Verrà salvato in libreria{defaultTag && <> col tag <b>{defaultTag}</b></>} e assegnato al campo.</span></>}
            <input id="filepicker-upload" type="file" accept="application/pdf" style={{ display: "none" }}
              onChange={(e: ChangeEvent<HTMLInputElement>) => e.target.files && handleFiles(e.target.files)} />
          </label>
        )}

        {tab === "library" && (
          <>
            <input type="text" placeholder="Cerca per nome…" value={query} onChange={e => setQuery(e.target.value)} style={{ marginBottom: 12 }} />
            {loading ? <div className="muted">Caricamento…</div> : (
              items.length === 0 ? (
                <div style={{ padding: 40, textAlign: "center", color: "var(--muted)" }}>
                  Nessun PDF in libreria.
                  <br/><br/>
                  Passa al tab <b>Carica nuovo</b> per aggiungerne uno.
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  {items.map(it => (
                    <div key={it.id} onClick={() => onPick(it.storage_path)}
                      style={{ cursor: "pointer", display: "flex", alignItems: "center", gap: 10, padding: "8px 10px", border: "1px solid var(--line)", borderRadius: "var(--radius-sm)", background: "white" }}
                      onMouseEnter={(e: any) => { e.currentTarget.style.borderColor = "var(--green)"; }}
                      onMouseLeave={(e: any) => { e.currentTarget.style.borderColor = "var(--line)"; }}>
                      <span style={{ fontSize: 20 }} aria-hidden>📄</span>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 600, fontSize: 13, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{it.title || it.filename}</div>
                        <div className="muted" style={{ fontSize: 11 }}>{it.file_size_bytes ? `${Math.round(it.file_size_bytes / 1024)} KB · ` : ""}{it.tags?.join(" · ")}</div>
                      </div>
                    </div>
                  ))}
                </div>
              )
            )}
          </>
        )}
    </Modal>
  );
}
