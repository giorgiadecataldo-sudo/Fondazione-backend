// Banners — multi pop-up banner manager with date window + page targeting.
//
// Backed by public.banners (migration 0010). List-of-rows pattern, cloned
// verbatim from LocationsPeople.tsx (card header + "+ Nuovo" → inline gray
// edit card → table). The public site renders ONE matching banner via
// scripts/build.py initBanners ([data-banners]); gating (active + date window
// + targeting + localStorage dismissal) happens in the binder, not in RLS.

import { useEffect, useState, type CSSProperties } from "react";
import { sb } from "../lib/supabase";
import { useToast } from "../lib/toast";
import ImagePicker from "../components/ImagePicker";
import { useLocale } from "../lib/locale";
import ListTranslationEditor from "../components/ListTranslationEditor";

interface Banner {
  id: string;
  slug: string;
  title: string | null;
  body: string | null;
  cta_label: string | null;
  cta_href: string | null;
  image_path: string | null;
  active: boolean;
  starts_at: string | null;
  ends_at: string | null;
  target_mode: "all" | "include" | "exclude";
  target_slugs: string[];
  dismissible: boolean;
  version: number;
  sort_order: number;
}

const checkLabel: CSSProperties = {
  display: "flex", alignItems: "center", gap: 6, marginBottom: 0,
  textTransform: "none", letterSpacing: 0, color: "var(--ink)", fontSize: 14, fontWeight: 400,
};

// timestamptz <-> <input type="datetime-local"> (local time, minute precision)
function toLocalInput(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
function fromLocalInput(v?: string): string | null {
  if (!v) return null;                       // blank datetime-local -> NULL (pg rejects "")
  const d = new Date(v);
  return isNaN(d.getTime()) ? null : d.toISOString();
}
function slugify(s: string): string {
  return s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48) || "banner";
}

function statusBadge(b: Banner): { label: string; cls: string } {
  if (!b.active) return { label: "Disattivo", cls: "badge" };
  const now = Date.now();
  if (b.starts_at && new Date(b.starts_at).getTime() > now) return { label: "Programmato", cls: "badge" };
  if (b.ends_at && new Date(b.ends_at).getTime() < now) return { label: "Scaduto", cls: "badge" };
  return { label: "Attivo", cls: "badge badge--green" };
}

export default function Banners() {
  const toast = useToast();
  const { isDefault } = useLocale();
  const [rows, setRows] = useState<Banner[] | null>(null);
  const [editing, setEditing] = useState<Partial<Banner> | null>(null);
  const [slugsText, setSlugsText] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function load() {
    const { data, error } = await sb.from("banners").select("*").order("sort_order");
    if (error) setError(error.message); else setRows((data ?? []) as Banner[]);
  }
  useEffect(() => { load(); }, []);

  function startEdit(b: Partial<Banner> | null) {
    setEditing(b ?? { active: false, dismissible: true, version: 1, sort_order: 100, target_mode: "all" });
    setSlugsText((b?.target_slugs ?? []).join("\n"));
  }

  async function save() {
    if (!editing) return;
    const title = (editing.title ?? "").trim();
    const slug = (editing.slug ?? "").trim() || (slugify(title || "banner") + "-" + Date.now().toString(36));
    const payload = {
      slug,
      title: title || null,
      body: editing.body || null,
      cta_label: editing.cta_label || null,
      cta_href: editing.cta_href || null,
      image_path: editing.image_path || null,
      active: editing.active ?? false,
      starts_at: fromLocalInput(editing.starts_at ?? undefined),
      ends_at: fromLocalInput(editing.ends_at ?? undefined),
      target_mode: editing.target_mode || "all",
      target_slugs: slugsText.split(/[\n,]/).map(s => s.trim()).filter(Boolean),
      dismissible: editing.dismissible ?? true,
      version: editing.version ?? 1,
      sort_order: editing.sort_order ?? 100,
    };
    const { data, error } = editing.id
      ? await sb.from("banners").update(payload).eq("id", editing.id).select("id")
      : await sb.from("banners").insert(payload).select("id");
    if (error) { toast.error(error.message); return; }
    // A write that matches 0 rows under RLS returns 204/empty WITHOUT an error
    // (classic case: the admin session silently expired → the request ran as
    // anon, which can read but not write). Without this guard save() would close
    // the form as if it succeeded and the change (e.g. activating the banner)
    // would silently vanish. The root guard lives in lib/auth.tsx; this is the
    // per-write safety net (LL-120).
    if (!data || data.length === 0) {
      toast.error("Salvataggio non riuscito: sessione scaduta o permessi insufficienti. Ricarica la pagina e riaccedi.");
      return;
    }
    setEditing(null); load();
  }
  async function remove(id: string) {
    if (!confirm("Eliminare questo banner?")) return;
    const { error } = await sb.from("banners").delete().eq("id", id);
    if (error) toast.error(error.message); else load();
  }

  // i18n: translation mode — translate banner texts (title/body/CTA label).
  // Activation, dates, targeting, image are language-agnostic (original).
  if (!isDefault) {
    return (
      <>
        <div className="page-head"><div><h1>🈯 Banner — traduzione</h1></div></div>
        <ListTranslationEditor entity="banners" emptyHint="Nessun banner da tradurre." items={(rows || []).map(b => ({
          id: b.id!, title: b.title || b.slug || "(banner)",
          fields: [
            { key: "title",     label: "Titolo", kind: "text", source: b.title },
            { key: "body",      label: "Testo", kind: "textarea", source: b.body, rows: 3 },
            { key: "cta_label", label: "Etichetta pulsante", kind: "text", source: b.cta_label },
          ],
        }))} />
      </>
    );
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>📢 Banner</h1>
          <p className="sub">Banner pop-up del sito: attivazione, finestra date, targeting per pagina, chiusura ricordata.</p>
        </div>
        <div><button className="primary" onClick={() => startEdit(null)}>+ Nuovo banner</button></div>
      </div>

      {error && <div className="notice notice--err">{error}</div>}

      {editing && (
        <div className="card" style={{ background: "var(--bg)", margin: "0 0 20px" }}>
          <div className="form-grid">
            <div>
              <label style={checkLabel}>
                <input type="checkbox" checked={!!editing.active} onChange={e => setEditing({ ...editing, active: e.target.checked })} style={{ width: "auto" }} />
                Attivo
              </label>
            </div>
            <div>
              <label style={checkLabel}>
                <input type="checkbox" checked={editing.dismissible ?? true} onChange={e => setEditing({ ...editing, dismissible: e.target.checked })} style={{ width: "auto" }} />
                Chiudibile (ricorda la chiusura)
              </label>
            </div>
            <div className="full"><label>Titolo</label><input type="text" value={editing.title ?? ""} onChange={e => setEditing({ ...editing, title: e.target.value })} /></div>
            <div className="full"><label>Testo</label><textarea rows={3} value={editing.body ?? ""} onChange={e => setEditing({ ...editing, body: e.target.value })} /></div>
            <div><label>Etichetta CTA</label><input type="text" value={editing.cta_label ?? ""} onChange={e => setEditing({ ...editing, cta_label: e.target.value })} placeholder="Scopri di più" /></div>
            <div><label>URL CTA</label><input type="text" value={editing.cta_href ?? ""} onChange={e => setEditing({ ...editing, cta_href: e.target.value })} placeholder="/contatti/" /></div>
            <div className="full">
              <label>Immagine (facoltativa)</label>
              <ImagePicker value={editing.image_path ?? null} onChange={v => setEditing({ ...editing, image_path: v })} defaultTag="banner" altPlaceholder="Immagine banner" />
            </div>
            <div><label>Da (vuoto = nessun limite)</label><input type="datetime-local" value={toLocalInput(editing.starts_at)} onChange={e => setEditing({ ...editing, starts_at: e.target.value })} /></div>
            <div><label>A (vuoto = nessun limite)</label><input type="datetime-local" value={toLocalInput(editing.ends_at)} onChange={e => setEditing({ ...editing, ends_at: e.target.value })} /></div>
            <div>
              <label>Targeting pagine</label>
              <select value={editing.target_mode || "all"} onChange={e => setEditing({ ...editing, target_mode: e.target.value as Banner["target_mode"] })}>
                <option value="all">Tutte le pagine</option>
                <option value="include">Solo queste pagine</option>
                <option value="exclude">Tutte tranne queste</option>
              </select>
            </div>
            <div><label>Ordine</label><input type="number" value={editing.sort_order ?? 100} onChange={e => setEditing({ ...editing, sort_order: parseInt(e.target.value || "0", 10) })} /></div>
            <div className="full">
              <label>Slug pagine target (uno per riga, slug normalizzato es. <code>home</code>, <code>azienda</code>, <code>usato/trattori</code>)</label>
              <textarea rows={3} value={slugsText} disabled={(editing.target_mode || "all") === "all"} onChange={e => setSlugsText(e.target.value)} placeholder={"home\nazienda"} />
            </div>
            <div>
              <label>Versione (incrementa per ri-mostrare a chi l'ha chiuso)</label>
              <input type="number" value={editing.version ?? 1} onChange={e => setEditing({ ...editing, version: parseInt(e.target.value || "1", 10) })} />
            </div>
            <div className="full">
              <label>Slug (chiave stabile per la chiusura)</label>
              <input type="text" value={editing.slug ?? ""} onChange={e => setEditing({ ...editing, slug: e.target.value })} placeholder="auto dal titolo se vuoto" />
            </div>
          </div>
          <div className="form-actions">
            <button className="ghost" onClick={() => setEditing(null)}>Annulla</button>
            <button className="primary" onClick={save}>Salva</button>
          </div>
        </div>
      )}

      <div className="card">
        <table className="table">
          <thead><tr><th>Titolo</th><th>Stato</th><th>Periodo</th><th>Target</th><th></th></tr></thead>
          <tbody>
            {rows?.length === 0 && <tr><td colSpan={5} className="muted">Nessun banner.</td></tr>}
            {rows?.map(r => {
              const st = statusBadge(r);
              const period = [r.starts_at && new Date(r.starts_at).toLocaleDateString("it-IT"), r.ends_at && new Date(r.ends_at).toLocaleDateString("it-IT")].filter(Boolean).join(" → ") || "sempre";
              return (
                <tr key={r.id}>
                  <td><b>{r.title || r.slug}</b></td>
                  <td><span className={st.cls}>{st.label}</span></td>
                  <td className="muted">{period}</td>
                  <td className="muted">{r.target_mode === "all" ? "tutte" : `${r.target_mode} (${r.target_slugs.length})`}</td>
                  <td className="actions">
                    <button type="button" className="linklike" onClick={() => startEdit(r)}>Modifica</button>
                    {" · "}
                    <button type="button" className="linklike danger" onClick={() => remove(r.id)} style={{ color: "var(--danger)" }}>Elimina</button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
