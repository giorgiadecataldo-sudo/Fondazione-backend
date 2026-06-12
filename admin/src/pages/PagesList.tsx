import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { sb } from "../lib/supabase";
import { useToast } from "../lib/toast";
import { PAGE_SCHEMAS } from "./pageSchemas";
import { validateCustomSlug } from "./customPageSchema";
import {
  createCustom, createService2A, createMacro2B, createSub3A, createBrand3B,
  listMacros, triggerRebuild, notifyPublish, type MacroOption,
} from "../lib/createEntity";

const slugify = (s: string) => s.trim().toLowerCase()
  .replace(/[àáâä]/g, "a").replace(/[èéêë]/g, "e").replace(/[ìíîï]/g, "i")
  .replace(/[òóôö]/g, "o").replace(/[ùúûü]/g, "u")
  .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

type WizKind = "custom" | "page2a" | "cat2b" | "cat3a" | "brand";
const WIZ: { kind: WizKind; emoji: string; label: string; desc: string }[] = [
  { kind: "custom", emoji: "📄", label: "Pagina libera", desc: "Pagina informativa/landing con URL e SEO propri (es. «La nostra storia»)." },
  { kind: "page2a", emoji: "🔧", label: "Pagina servizio", desc: "Una pagina sotto «Servizi» (es. una nuova officina)." },
  { kind: "cat2b", emoji: "🚜", label: "Macro-categoria catalogo", desc: "Una famiglia di prodotti (es. «Trattori») sotto Usato/Nuovo/Noleggio." },
  { kind: "cat3a", emoji: "🏷️", label: "Sotto-categoria catalogo", desc: "Un tipo dentro una macro (es. «Trattori Standard»). Popola megamenu e filtri." },
  { kind: "brand", emoji: "🏭", label: "Pagina marchio", desc: "Un nuovo marchio (es. «Fendt»). Compare in MARCHI." },
];

// Page state shown in the list (replaces the old cosmetic "N sezioni · M campi"
// column). Source of truth = public.pages.status. A schema page with no DB row
// yet has never been edited → it builds with the 'published' default.
type Status = "published" | "draft" | "archived";

const STATUS_META: Record<Status, { label: string; cls: string }> = {
  published: { label: "Pubblicato",     cls: "ok" },
  draft:     { label: "Non pubblicato", cls: "warn" },
  archived:  { label: "Archiviato",     cls: "muted" },
};

function StatusBadge({ status }: { status: Status }) {
  const m = STATUS_META[status] ?? STATUS_META.published;
  const color =
    m.cls === "ok"   ? { bg: "#e6f4ea", fg: "#1e7e34" } :
    m.cls === "warn" ? { bg: "#fff4e0", fg: "#a05a00" } :
                       { bg: "#eceef0", fg: "#5a6470" };
  return (
    <span style={{ background: color.bg, color: color.fg, fontSize: 12, fontWeight: 600,
                   padding: "2px 10px", borderRadius: 999, whiteSpace: "nowrap" }}>
      {m.label}
    </span>
  );
}

// Admin-created pages live in public.pages with template 'custom' (free pages,
// created here) or 'service_2a' (servizio pages, created from Menu sito). Both
// are listed here so everything is in one place; only 'custom' can be deleted
// from here (servizio pages belong to the menu lifecycle).
interface AdminPage { slug: string; title: string; status: Status; template: string; }

export default function PagesList() {
  const toast = useToast();
  const navigate = useNavigate();
  const [statuses, setStatuses] = useState<Record<string, Status>>({});
  const [adminPages, setAdminPages] = useState<AdminPage[]>([]);
  const [creating, setCreating] = useState(false);

  function reload() {
    sb.from("pages").select("slug,title,status,template").then(({ data }) => {
      if (!data) return;
      const map: Record<string, Status> = {};
      const created: AdminPage[] = [];
      for (const r of data as AdminPage[]) {
        if (!r.slug) continue;
        map[r.slug] = (r.status as Status) || "published";
        if (r.template === "custom" || r.template === "service_2a")
          created.push({ ...r, status: (r.status as Status) || "published" });
      }
      created.sort((a, b) => a.slug.localeCompare(b.slug));
      setStatuses(map);
      setAdminPages(created);
    });
  }

  useEffect(reload, []);

  async function del(p: AdminPage) {
    // Warn if the page is still wired into the site menu (deleting the page
    // does NOT remove the nav voice — that would leave a dangling link).
    const { data: nav } = await sb.from("nav_items").select("id").eq("page_slug", p.slug).limit(1);
    const linked = !!(nav && nav.length);
    const msg = linked
      ? `«${p.title || p.slug}» è collegata nel menù del sito. Eliminala comunque?\n\nRicordati di rimuovere la voce da «Menu sito», altrimenti resterà un link rotto.`
      : `Eliminare definitivamente la pagina «${p.title || p.slug}»?`;
    if (!confirm(msg)) return;
    const { error } = await sb.from("pages").delete().eq("slug", p.slug);
    if (error) { toast.error("Errore: " + error.message); return; }
    reload();
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Pagine</h1>
          <p className="sub">Modifica testi, hero e contenuti di ciascuna pagina del sito.</p>
        </div>
        <div>
          <button className="primary" onClick={() => setCreating(true)}>+ Nuova pagina</button>
        </div>
      </div>

      {creating && <NewPageWizard
        onClose={() => { setCreating(false); reload(); }}
        onCreatedPage={slug => navigate(`/pages/${slug}`)} />}

      <h3 style={{ margin: "8px 0 8px" }}>Pagine del sito</h3>
      <div className="card" style={{ padding: 0 }}>
        <table className="table">
          <thead>
            <tr><th></th><th>Pagina</th><th>Slug</th><th>Stato</th><th></th></tr>
          </thead>
          <tbody>
            {PAGE_SCHEMAS.filter(p => p.slug !== "news").map(p => (
              <tr key={p.slug}>
                <td style={{ width: 40, fontSize: 22 }}>{p.emoji}</td>
                <td><b>{p.label}</b></td>
                <td className="muted"><code>/{p.slug}</code></td>
                <td><StatusBadge status={statuses[p.slug] ?? "published"} /></td>
                <td className="actions"><Link to={`/pages/${p.slug}`}>Modifica →</Link></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h3 style={{ margin: "28px 0 8px" }}>Pagine create da te</h3>
      <div className="card" style={{ padding: 0 }}>
        {adminPages.length === 0 ? (
          <p className="muted" style={{ padding: 16, margin: 0, fontSize: 14 }}>
            Nessuna pagina creata. Usa <b>+ Nuova pagina</b> per crearne una (es. una pagina
            informativa, una promozione, una landing). Le pagine «servizio» si creano da <Link to="/menu">Menu sito</Link>.
          </p>
        ) : (
          <table className="table">
            <thead>
              <tr><th></th><th>Pagina</th><th>Slug</th><th>Tipo</th><th>Stato</th><th></th></tr>
            </thead>
            <tbody>
              {adminPages.map(p => (
                <tr key={p.slug}>
                  <td style={{ width: 40, fontSize: 22 }}>{p.template === "service_2a" ? "🧰" : "📄"}</td>
                  <td><b>{p.title || p.slug}</b></td>
                  <td className="muted"><code>/{p.slug}</code></td>
                  <td className="muted" style={{ fontSize: 13 }}>{p.template === "service_2a" ? "Servizio" : "Libera"}</td>
                  <td><StatusBadge status={p.status} /></td>
                  <td className="actions">
                    <Link to={`/pages/${p.slug}`}>Modifica →</Link>
                    {p.template === "custom" && (
                      <button className="ghost" style={{ marginLeft: 12, color: "var(--danger)" }}
                        onClick={() => del(p)}>Elimina</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <p className="muted" style={{ fontSize: 13, marginTop: 16, maxWidth: 760 }}>
        I contenuti dinamici (catalogo prodotti, marchi, sedi, persone) si modificano nelle rispettive sezioni della sidebar.
        I testi della pagina <b>Blog</b> (titolo, intro) si gestiscono dalla sezione <b>Blog</b> → «Testi della pagina Blog».
        Lo <b>stato</b> di una pagina («Non pubblicato»/«Archiviato») la esclude dal sito (l'aggiornamento è automatico).
        Le <b>pagine create da te</b> diventano pagine vere del sito (con URL e SEO propri) e vanno online automaticamente alla pubblicazione.
      </p>
    </>
  );
}

function NewPageWizard({ onClose, onCreatedPage }:
  { onClose: () => void; onCreatedPage: (slug: string) => void }) {
  const [kind, setKind] = useState<WizKind>("custom");
  const [name, setName] = useState("");          // titolo / nome
  const [slug, setSlug] = useState("");
  const [touchedSlug, setTouchedSlug] = useState(false);
  const [seg, setSeg] = useState("");
  const [touchedSeg, setTouchedSeg] = useState(false);
  const [cond, setCond] = useState<"usato" | "nuovo" | "noleggio">("usato");
  const [addToMenu, setAddToMenu] = useState(false);
  const [macros, setMacros] = useState<MacroOption[]>([]);
  const [parentMacroId, setParentMacroId] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<{ catalog: boolean; href?: string } | null>(null);
  const [republish, setRepublish] = useState<string | null>(null);

  const autoSlug = slugify(name);
  const slugValue = touchedSlug ? slug : (kind === "page2a" ? `servizi/${autoSlug}` : autoSlug);
  const segValue = touchedSeg ? seg : autoSlug;

  // Carica le macro 2B quando serve scegliere il parent (3A) o cambia condizione.
  useEffect(() => {
    if (kind !== "cat3a") return;
    listMacros(cond).then(ms => { setMacros(ms); setParentMacroId(ms[0]?.id || ""); })
      .catch(e => setErr(e?.message || String(e)));
  }, [kind, cond]);

  async function create() {
    setBusy(true); setErr(null);
    try {
      if (kind === "custom") {
        const { slug: clean, error } = validateCustomSlug(slugValue);
        if (error || !clean) throw new Error(error || "Slug non valido.");
        await createCustom({ title: name, slug: clean, addToMenu });
        onCreatedPage(clean); return;
      }
      if (kind === "page2a") {
        if (!name.trim()) throw new Error("Inserisci il nome.");
        const { slug: s } = await createService2A({ name, slug: slugValue });
        onCreatedPage(s); return;
      }
      if (kind === "brand") {
        if (!name.trim()) throw new Error("Inserisci il nome del marchio.");
        await createBrand3B({ name, slug: slug.trim() || undefined });
        notifyPublish(); setDone({ catalog: true }); return;
      }
      // catalogo 2B / 3A
      if (!name.trim()) throw new Error("Inserisci il nome.");
      if (!segValue) throw new Error("Inserisci il segmento URL.");
      if (kind === "cat2b") {
        const { href } = await createMacro2B({ name, cond, seg: segValue });
        notifyPublish(); setDone({ catalog: true, href }); return;
      }
      const pm = macros.find(m => m.id === parentMacroId);
      if (!pm) throw new Error("Scegli la macro-categoria di appartenenza.");
      const { href } = await createSub3A({ name, cond, parentMacro: pm, seg: segValue });
      notifyPublish(); setDone({ catalog: true, href });
    } catch (e: any) {
      setErr(e?.message || String(e));
    } finally {
      setBusy(false);
    }
  }

  async function rebuildNow() {
    setBusy(true);
    const r = await triggerRebuild(false);
    setRepublish(r.ok ? "✓ " + r.message : "⚠️ " + r.message);
    setBusy(false);
  }

  const wrap = (children: any) => (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.4)", display: "flex",
                  alignItems: "center", justifyContent: "center", zIndex: 1000 }} onClick={onClose}>
      <div className="card" style={{ maxWidth: 560, width: "92%", maxHeight: "88vh", overflow: "auto" }}
           onClick={e => e.stopPropagation()}>{children}</div>
    </div>
  );

  // ── Schermata di esito per catalogo/marchio (pagina statica → online automatico) ──
  if (done?.catalog) {
    return wrap(<>
      <h3 style={{ margin: "0 0 8px" }}>✓ Creato</h3>
      <p style={{ fontSize: 14, marginTop: 0 }}>
        L'elemento è stato creato e <b>compare subito nel menù del sito e nei filtri del catalogo</b>.
        {done.href && <> La sua pagina dedicata (<code>{done.href}</code>) va online <b>automaticamente tra pochi minuti</b>.</>}
        {kind === "brand" && <> La pagina del marchio va online automaticamente tra pochi minuti.</>}
      </p>
      <p className="muted" style={{ fontSize: 13 }}>
        L'aggiornamento del sito è automatico: puoi chiudere. Se vuoi forzarlo subito, usa «Ricostruisci ora».
      </p>
      {republish && <div className="notice" style={{ marginBottom: 10 }}>{republish}</div>}
      <div className="form-actions" style={{ marginTop: 12, display: "flex", gap: 8, justifyContent: "flex-end" }}>
        <button className="ghost" onClick={onClose} disabled={busy}>Chiudi</button>
        <button className="primary" onClick={rebuildNow} disabled={busy || !!republish}>
          {busy ? "Avvio…" : "Ricostruisci ora"}</button>
      </div>
    </>);
  }

  const isCatalog = kind === "cat2b" || kind === "cat3a";
  return wrap(<>
    <h3 style={{ margin: "0 0 4px" }}>Nuova pagina</h3>
    <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>Scegli cosa creare:</p>
    {err && <div className="notice notice--err">{err}</div>}

    {/* Step 1 — scelta template */}
    <div style={{ display: "grid", gap: 6, margin: "8px 0 14px" }}>
      {WIZ.map(w => (
        <label key={w.kind} style={{
          display: "flex", gap: 10, alignItems: "flex-start", padding: "8px 10px",
          border: "1px solid var(--line,#dde)", borderRadius: 8, cursor: "pointer",
          background: kind === w.kind ? "var(--accent-soft,#eef6ff)" : "transparent", fontWeight: "normal",
        }}>
          <input type="radio" name="wizkind" checked={kind === w.kind}
            onChange={() => { setKind(w.kind); setErr(null); }} style={{ width: "auto", marginTop: 3 }} />
          <span style={{ fontSize: 20 }}>{w.emoji}</span>
          <span><b>{w.label}</b><br /><span className="muted" style={{ fontSize: 12 }}>{w.desc}</span></span>
        </label>
      ))}
    </div>

    {/* Step 2 — campi per tipo */}
    <label>{kind === "brand" ? "Nome marchio" : "Titolo / Nome"}</label>
    <input type="text" value={name} autoFocus
      placeholder={kind === "brand" ? "es. Fendt" : kind === "cat2b" ? "es. Trattori" : kind === "cat3a" ? "es. Trattori Standard" : "es. La nostra storia"}
      onChange={e => setName(e.target.value)} />

    {kind === "custom" && <>
      <label style={{ marginTop: 12 }}>Indirizzo (slug)</label>
      <input type="text" value={slugValue} placeholder="es. la-nostra-storia"
        onChange={e => { setTouchedSlug(true); setSlug(e.target.value); }} />
      <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
        Raggiungibile a <code>/{slugValue || "…"}/</code>. Solo minuscole, numeri e trattini.
      </div>
      <label style={{ marginTop: 14, display: "flex", alignItems: "center", gap: 8, fontWeight: "normal" }}>
        <input type="checkbox" checked={addToMenu} onChange={e => setAddToMenu(e.target.checked)} style={{ width: "auto" }} />
        Aggiungi anche al menù del sito
      </label>
      {addToMenu && (
        <div style={{ fontSize: 12, marginTop: 6, padding: "8px 10px", borderRadius: 6,
          background: "#fff7ed", color: "#9a3412", border: "1px solid #fed7aa" }}>
          ⚠️ Il link nel menù aprirà una pagina <b>404</b> finché non <b>pubblichi</b> questa pagina
          (stato → Pubblicato). Dopo la pubblicazione va online <b>automaticamente</b> (pochi minuti).
        </div>
      )}
    </>}

    {kind === "page2a" && <>
      <label style={{ marginTop: 12 }}>Indirizzo (slug, deve iniziare con <code>servizi/</code>)</label>
      <input type="text" value={slugValue} placeholder="servizi/nuova-officina"
        onChange={e => { setTouchedSlug(true); setSlug(e.target.value); }} />
      <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
        Verrà aggiunta al menù sotto «Servizi» e si aprirà l'editor.
      </div>
    </>}

    {kind === "brand" && <>
      <label style={{ marginTop: 12 }}>Slug (opzionale, autogenerato dal nome)</label>
      <input type="text" value={slug} placeholder={autoSlug || "es. fendt"}
        onChange={e => setSlug(e.target.value)} />
    </>}

    {isCatalog && <>
      <label style={{ marginTop: 12 }}>Condizione</label>
      <select value={cond} onChange={e => setCond(e.target.value as any)}>
        <option value="usato">Usato</option>
        <option value="nuovo">Nuovo</option>
        <option value="noleggio">Noleggio</option>
      </select>
      {kind === "cat3a" && <>
        <label style={{ marginTop: 12 }}>Macro-categoria di appartenenza</label>
        <select value={parentMacroId} onChange={e => setParentMacroId(e.target.value)}>
          {macros.length === 0 && <option value="">— nessuna macro per «{cond}» —</option>}
          {macros.map(m => <option key={m.id} value={m.id}>{m.name} (/{m.cond}/{m.url_segment}/)</option>)}
        </select>
        {macros.length === 0 && <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
          Crea prima una Macro-categoria (2B) per «{cond}».
        </div>}
      </>}
      <label style={{ marginTop: 12 }}>Segmento URL</label>
      <input type="text" value={segValue} placeholder="es. trattori, standard, cingolati"
        onChange={e => { setTouchedSeg(true); setSeg(e.target.value); }} />
      <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
        URL: <code>/{cond}/{kind === "cat3a" ? `${macros.find(m => m.id === parentMacroId)?.url_segment || "…"}/${segValue || "…"}` : (segValue || "…")}/</code>.
        Comparirà in menù e filtri subito; la pagina va online automaticamente (pochi minuti).
      </div>
    </>}

    <div className="form-actions" style={{ marginTop: 16, display: "flex", gap: 8, justifyContent: "flex-end" }}>
      <button className="ghost" onClick={onClose} disabled={busy}>Annulla</button>
      <button className="primary" onClick={create}
        disabled={busy || !name.trim() || (kind === "cat3a" && !parentMacroId)}>
        {busy ? "Creazione…" : (kind === "cat2b" || kind === "cat3a" || kind === "brand") ? "Crea" : "Crea e modifica"}</button>
    </div>
  </>);
}
