import { sb, publicAssetUrl } from "./supabase";

export interface MediaRow {
  id: string;
  storage_path: string;
  filename: string | null;
  alt: string | null;
  caption: string | null;
  title: string | null;
  tags: string[];
  width: number | null;
  height: number | null;
  file_size_bytes: number | null;
  mime_type: string | null;
  created_at: string;
  updated_at: string;
}

export function mediaUrl(path: string | null | undefined): string | null {
  return publicAssetUrl("media", path);
}

// Upload guard — client-side validation (UX + defense-in-depth). The REAL
// enforcement must also be set on the Storage bucket (allowed_mime_types +
// file_size_limit), since a determined caller can bypass this JS. svg is
// allowed because logos need it (safe via <img>; do not serve inline as a
// document from the public bucket).
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB
export const ALLOWED_IMAGE_MIME = [
  "image/jpeg", "image/png", "image/webp", "image/gif", "image/avif", "image/svg+xml",
];
// Documents allowed ONLY in the media library (not in image slots). The media
// bucket must also allow these (migration 0018) or the Storage upload fails.
export const ALLOWED_DOC_MIME = ["application/pdf"];

function assertSize(file: File): void {
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error(
      `File troppo grande (${(file.size / 1048576).toFixed(1)} MB). Massimo ${MAX_UPLOAD_BYTES / 1048576} MB.`,
    );
  }
}

// Images-only guard. Used by the image slots (ImagePicker), ProductForm
// galleries and NewsForm covers — a PDF must NEVER reach those (they render
// the path inside an <img>). Do not loosen this.
export function assertValidImageUpload(file: File): void {
  if (!file.type || !ALLOWED_IMAGE_MIME.includes(file.type)) {
    throw new Error(
      `Tipo file non consentito${file.type ? `: ${file.type}` : ""}. Carica un'immagine (JPG, PNG, WebP, GIF, AVIF, SVG).`,
    );
  }
  assertSize(file);
}

// Images + documents (PDF). Used only by the media library and the FilePicker.
export function assertValidMediaUpload(file: File): void {
  if (!file.type || !(ALLOWED_IMAGE_MIME.includes(file.type) || ALLOWED_DOC_MIME.includes(file.type))) {
    throw new Error(
      `Tipo file non consentito${file.type ? `: ${file.type}` : ""}. Carica un'immagine (JPG, PNG, WebP, GIF, AVIF, SVG) o un PDF.`,
    );
  }
  assertSize(file);
}

// Build a sensible default alt text from the original filename:
//   "trattore-fendt_2024.JPG" -> "Trattore fendt 2024"
// Used to pre-fill alt on image upload (still fully editable afterwards).
export function humanizeFilename(name: string): string {
  const base = name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();
  if (!base) return "";
  return base.charAt(0).toUpperCase() + base.slice(1);
}

// Read width/height from a File before upload (best-effort, browser-only).
async function readImageDimensions(file: File): Promise<{ width: number; height: number } | null> {
  if (!file.type.startsWith("image/")) return null;   // PDFs etc. have no raster dimensions
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve({ width: img.naturalWidth, height: img.naturalHeight }); };
    img.onerror = () => { URL.revokeObjectURL(url); resolve(null); };
    img.src = url;
  });
}

// Upload a file to the `media` bucket, then create the corresponding `media` row.
// Returns the inserted MediaRow.
export async function uploadMedia(
  file: File,
  meta: { tags?: string[]; alt?: string; caption?: string; title?: string } = {},
  opts: { allowDocuments?: boolean } = {}
): Promise<MediaRow> {
  // Default stays images-only so existing callers (ImagePicker, ProductForm,
  // NewsForm) are unchanged. The media library / FilePicker opt into PDFs.
  if (opts.allowDocuments) assertValidMediaUpload(file);
  else assertValidImageUpload(file);
  const ext  = file.name.split(".").pop()?.toLowerCase() || "bin";
  const path = `${(crypto as any).randomUUID?.() ?? Math.random().toString(36).slice(2)}.${ext}`;

  const { error: upErr } = await sb.storage.from("media").upload(path, file, {
    contentType: file.type, cacheControl: "3600", upsert: false,
  });
  if (upErr) throw new Error(`Upload fallito: ${upErr.message}`);

  const dims = await readImageDimensions(file);

  const { data, error } = await sb.from("media").insert({
    storage_path: path,
    filename: file.name,
    title: meta.title ?? file.name.replace(/\.[^.]+$/, ""),
    // Auto-fill alt from the filename for images (accessibility default; still
    // editable). PDFs have no meaningful alt → leave NULL.
    alt: meta.alt ?? (file.type.startsWith("image/") ? humanizeFilename(file.name) : null),
    caption: meta.caption ?? null,
    tags: meta.tags ?? [],
    width: dims?.width ?? null,
    height: dims?.height ?? null,
    file_size_bytes: file.size,
    mime_type: file.type || null,
  }).select("*").single();

  if (error) {
    // Best effort: if DB insert fails, try to remove the orphan file.
    await sb.storage.from("media").remove([path]).catch(() => {});
    throw new Error(`Inserimento DB fallito: ${error.message}`);
  }
  return data as MediaRow;
}

export async function deleteMedia(row: MediaRow): Promise<void> {
  const { error: dbErr } = await sb.from("media").delete().eq("id", row.id);
  if (dbErr) throw new Error(`Eliminazione DB fallita: ${dbErr.message}`);
  await sb.storage.from("media").remove([row.storage_path]).catch(() => {});
}

// Distinct tags actually present in the media library, for the picker's filter
// dropdown. Replaces a hardcoded per-client taxonomy (which silently breaks on
// any site whose tags diverge from the one the template was extracted from).
// Union is computed client-side over the rows; fine for the library sizes we
// handle (a dedicated DISTINCT-on-array RPC is the next step if it ever grows).
export async function listMediaTags(): Promise<string[]> {
  const { data, error } = await sb.from("media").select("tags").limit(1000);
  if (error) throw new Error(error.message);
  const set = new Set<string>();
  for (const row of (data ?? []) as { tags: string[] | null }[]) {
    (row.tags ?? []).forEach(t => { if (t) set.add(t); });
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b));
}

export async function listMedia(filters: { tag?: string; query?: string } = {}): Promise<MediaRow[]> {
  let q = sb.from("media").select("*").order("created_at", { ascending: false }).limit(500);
  if (filters.tag) q = q.contains("tags", [filters.tag]);
  if (filters.query) q = q.or(`title.ilike.%${filters.query}%,filename.ilike.%${filters.query}%,alt.ilike.%${filters.query}%`);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return (data ?? []) as MediaRow[];
}

// --- Folders (cartelle) -----------------------------------------------------
// A folder is just a row in public.media_folders; the file<->folder link stays
// in media.tags (folder name == tag). See migration 0040. Folder names are
// normalized to trimmed lowercase so they line up with the existing tags.
export interface MediaFolder { id: string; name: string; sort_order: number; }

export async function listFolders(): Promise<MediaFolder[]> {
  const { data, error } = await sb
    .from("media_folders")
    .select("id,name,sort_order")
    .order("sort_order", { ascending: true })
    .order("name", { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []) as MediaFolder[];
}

export async function createFolder(name: string): Promise<void> {
  const n = name.trim().toLowerCase();
  if (!n) throw new Error("Nome cartella vuoto.");
  // Append new folders at the end (max sort_order + 1).
  const { data } = await sb.from("media_folders").select("sort_order").order("sort_order", { ascending: false }).limit(1);
  const next = data && data[0]?.sort_order != null ? data[0].sort_order + 1 : 0;
  const { error } = await sb.from("media_folders").insert({ name: n, sort_order: next });
  if (error) {
    if ((error as any).code === "23505") throw new Error(`La cartella "${n}" esiste già.`);
    throw new Error(error.message);
  }
}

export async function renameFolder(oldName: string, newName: string): Promise<void> {
  const n = newName.trim().toLowerCase();
  if (!n) throw new Error("Nome cartella vuoto.");
  const { error } = await sb.rpc("media_folder_rename", { p_old: oldName, p_new: n });
  if (error) throw new Error(error.message);
}

export async function deleteFolder(name: string): Promise<void> {
  const { error } = await sb.rpc("media_folder_delete", { p_name: name });
  if (error) throw new Error(error.message);
}
