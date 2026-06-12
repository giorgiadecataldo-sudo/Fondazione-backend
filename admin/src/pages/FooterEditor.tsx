// FooterEditor — edits the global, fully-editable site footer.
//
// Source of truth: site_settings.footer (jsonb, singleton row id=1). Same
// load/save idiom as SiteSettings.tsx; writes ONLY the `footer` column so it
// never clobbers SiteSettings' columns (disjoint partial UPDATE on id=1).
//
// Canonical shape (MUST match scripts/build.py initFooter + 0010 default):
//   { brand:{logo,fsc_label},
//     nav_columns:[{title,links:[{label,href}]}],
//     cta:{label,href},
//     cert:{img,download_href,label},
//     social:[{network,url}],
//     legal:{copyright,partita_iva,cap_sociale,credit} }
//
// Addresses are NOT here (managed in Sedi → public.locations); policy links
// are NOT here (Impostazioni sito → site_settings.policy_links). One source
// of truth each — the read-only note at the bottom cross-links them.
//
// The nested nav-columns editor is replicated locally on purpose: it is the
// PageEditor list-kind array idiom, but PageEditor is template-class /
// contract-gated, so we do NOT import or refactor it (zero blast radius).

import { useEffect, useState, type CSSProperties } from "react";
import { Link } from "react-router-dom";
import { sb } from "../lib/supabase";
import ImagePicker from "../components/ImagePicker";
import { useLocale } from "../lib/locale";
import EntityTranslationPanel from "../components/EntityTranslationPanel";

interface NavLink { label: string; href: string; }
interface NavColumn { title: string; links: NavLink[]; }
interface SocialLink { network: string; url: string; }
interface FooterConfig {
  brand: { logo: string | null; fsc_label: string };
  nav_columns: NavColumn[];
  cta: { label: string; href: string };
  cert: { img: string | null; download_href: string; label: string; fsc_img: string | null };
  social: SocialLink[];
  legal: { copyright: string; partita_iva: string; cap_sociale: string; credit: string; accessibility_url: string };
}


const EMPTY: FooterConfig = {
  brand: { logo: null, fsc_label: "" },
  nav_columns: [],
  cta: { label: "", href: "" },
  cert: { img: null, download_href: "", label: "", fsc_img: null },
  social: [],
  legal: { copyright: "", partita_iva: "", cap_sociale: "", credit: "", accessibility_url: "" },
};

// Header chrome (megamenu SERVIZI thumbnails) — disjoint site_settings.header
// column (migration 0049). Same load/save idiom as the footer above; it edits
// ONLY the `header` column so it never clobbers `footer` or other settings.
// Shape MUST match scripts/build.py initHeaderMedia + the data-sf-svc keys.
interface HeaderConfig { svc: { assistenza: string; precisione: string; noleggio: string; finanziamenti: string } }
const HEADER_EMPTY: HeaderConfig = { svc: { assistenza: "", precisione: "", noleggio: "", finanziamenti: "" } };
function hydrateHeader(raw: any): HeaderConfig {
  const h = raw && typeof raw === "object" ? raw : {};
  const s = h.svc && typeof h.svc === "object" ? h.svc : {};
  return { svc: {
    assistenza: s.assistenza ?? "",
    precisione: s.precisione ?? "",
    noleggio: s.noleggio ?? "",
    finanziamenti: s.finanziamenti ?? "",
  } };
}

// Merge persisted jsonb over EMPTY so a missing/partial object never crashes.
function hydrate(raw: any): FooterConfig {
  const f = raw && typeof raw === "object" ? raw : {};
  return {
    brand: { logo: f.brand?.logo ?? null, fsc_label: f.brand?.fsc_label ?? "" },
    nav_columns: Array.isArray(f.nav_columns)
      ? f.nav_columns.map((c: any) => ({
          title: c?.title ?? "",
          links: Array.isArray(c?.links)
            ? c.links.map((l: any) => ({ label: l?.label ?? "", href: l?.href ?? "" }))
            : [],
        }))
      : [],
    cta: { label: f.cta?.label ?? "", href: f.cta?.href ?? "" },
    cert: { img: f.cert?.img ?? null, download_href: f.cert?.download_href ?? "", label: f.cert?.label ?? "", fsc_img: f.cert?.fsc_img ?? null },
    social: Array.isArray(f.social)
      ? f.social.map((s: any) => ({ network: s?.network ?? "instagram", url: s?.url ?? "" }))
      : [],
    legal: {
      copyright: f.legal?.copyright ?? "",
      partita_iva: f.legal?.partita_iva ?? "",
      cap_sociale: f.legal?.cap_sociale ?? "",
      credit: f.legal?.credit ?? "",
      accessibility_url: f.legal?.accessibility_url ?? "",
    },
  };
}

const checkLabel: CSSProperties = {
  display: "flex", alignItems: "center", gap: 6, marginBottom: 0,
  textTransform: "none", letterSpacing: 0, color: "var(--ink)", fontSize: 14, fontWeight: 400,
};

export default function FooterEditor() {
  const { isDefault } = useLocale();
  const [cfg, setCfg] = useState<FooterConfig>(EMPTY);
  const [hdr, setHdr] = useState<HeaderConfig>(HEADER_EMPTY);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<Date | null>(null);

  useEffect(() => {
    sb.from("site_settings").select("footer,header").eq("id", 1).maybeSingle().then(({ data, error }) => {
      if (error) setError(error.message);
      else if (data) { setCfg(hydrate(data.footer)); setHdr(hydrateHeader((data as any).header)); }
      setLoading(false);
    });
  }, []);

  async function save() {
    setSaving(true); setError(null);
    // Two disjoint partial UPDATEs on the singleton row: footer + header. Keeping
    // them separate columns means neither clobbers the other (nor SiteSettings).
    const { error } = await sb.from("site_settings").update({ footer: cfg, header: hdr }).eq("id", 1);
    setSaving(false);
    if (error) setError(error.message);
    else setSavedAt(new Date());
  }

  // ---- immutable nested mutators ----
  function setNav(nav_columns: NavColumn[]) { setCfg({ ...cfg, nav_columns }); }
  function moveItem<T>(arr: T[], i: number, dir: -1 | 1): T[] {
    const j = i + dir;
    if (j < 0 || j >= arr.length) return arr;
    const next = arr.slice();
    [next[i], next[j]] = [next[j], next[i]];
    return next;
  }

  if (loading) return <div className="muted">Caricamento…</div>;

  // i18n: translation mode — translate the footer text fields. Logo, links,
  // social, VAT number, certificate image are language-agnostic. The field keys
  // MUST match the data-sf keys the site binder overlays (fsc_label/cta_label/…).
  if (!isDefault) {
    return (
      <>
        <div className="page-head"><div><h1>🈯 Footer — traduzione</h1></div></div>
        <EntityTranslationPanel entity="footer" entityId="site" fields={[
          { key: "fsc_label",  label: "Etichetta partnership (FSC)", kind: "text", source: cfg.brand.fsc_label },
          { key: "cta_label",  label: "Pulsante CTA", kind: "text", source: cfg.cta.label },
          { key: "cert_label", label: "Etichetta certificazione", kind: "text", source: cfg.cert.label },
          { key: "copyright",  label: "Copyright", kind: "text", source: cfg.legal.copyright },
          { key: "credit",     label: "Credit", kind: "text", source: cfg.legal.credit },
        ]} />
      </>
    );
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>🦶 Footer</h1>
          <p className="sub">Footer unico di tutto il sito: logo, colonne di link, CTA, certificazione, social, dati legali.</p>
        </div>
        <div>
          {savedAt && <span className="muted" style={{ fontSize: 12, marginRight: 12 }}>Salvato {savedAt.toLocaleTimeString("it-IT")}</span>}
          <button className="primary" onClick={save} disabled={saving}>{saving ? "Salvataggio…" : "Salva footer"}</button>
        </div>
      </div>

      {error && <div className="notice notice--err">{error}</div>}

      <div className="card">
        <h3 style={{ margin: "0 0 16px" }}>Brand</h3>
        <div className="form-grid">
          <div className="full">
            <label>Logo footer</label>
            <ImagePicker
              value={cfg.brand.logo}
              onChange={v => setCfg({ ...cfg, brand: { ...cfg.brand, logo: v } })}
              defaultTag="generale"
              altPlaceholder="Logo Agri Ravagnolo"
            />
            <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>Vuoto = usa il logo statico del sito (fallback).</div>
          </div>
          <div className="full">
            <label>Etichetta partnership (FSC)</label>
            <input type="text" value={cfg.brand.fsc_label} onChange={e => setCfg({ ...cfg, brand: { ...cfg.brand, fsc_label: e.target.value } })} placeholder="Partnership" />
          </div>
          <div className="full">
            <label>Logo partner / FSC</label>
            <ImagePicker
              value={cfg.cert.fsc_img}
              onChange={v => setCfg({ ...cfg, cert: { ...cfg.cert, fsc_img: v } })}
              defaultTag="generale"
              altPlaceholder="Logo partner / FSC"
            />
            <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>Vuoto = usa il logo statico del sito (fallback).</div>
          </div>
        </div>
      </div>

      <div className="card">
        <h3 style={{ margin: "0 0 6px" }}>Megamenu Servizi (header)</h3>
        <p className="muted" style={{ fontSize: 12, margin: "0 0 16px" }}>
          Le 4 miniature del menu a tendina <b>SERVIZI</b> (in alto, su ogni pagina).
          Vuoto = usa l’immagine di default del sito.
        </p>
        <div className="form-grid">
          <div className="full">
            <label>Assistenza</label>
            <ImagePicker value={hdr.svc.assistenza || null} onChange={v => setHdr({ ...hdr, svc: { ...hdr.svc, assistenza: v || "" } })} defaultTag="generale" altPlaceholder="Assistenza" />
          </div>
          <div className="full">
            <label>Agricoltura di Precisione</label>
            <ImagePicker value={hdr.svc.precisione || null} onChange={v => setHdr({ ...hdr, svc: { ...hdr.svc, precisione: v || "" } })} defaultTag="generale" altPlaceholder="Agricoltura di Precisione" />
          </div>
          <div className="full">
            <label>Noleggio</label>
            <ImagePicker value={hdr.svc.noleggio || null} onChange={v => setHdr({ ...hdr, svc: { ...hdr.svc, noleggio: v || "" } })} defaultTag="generale" altPlaceholder="Noleggio" />
          </div>
          <div className="full">
            <label>Finanziamenti</label>
            <ImagePicker value={hdr.svc.finanziamenti || null} onChange={v => setHdr({ ...hdr, svc: { ...hdr.svc, finanziamenti: v || "" } })} defaultTag="generale" altPlaceholder="Finanziamenti" />
          </div>
        </div>
      </div>

      <div className="card">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <h3 style={{ margin: 0 }}>Colonne di navigazione</h3>
          <button className="primary" onClick={() => setNav([...cfg.nav_columns, { title: "", links: [] }])}>+ Colonna</button>
        </div>
        <p className="muted" style={{ fontSize: 12, margin: "8px 0 0" }}>
          Gli URL interni vanno scritti relativi alla root, es. <code>/azienda/</code>. Link esterni: URL completo (https://…).
        </p>
        {cfg.nav_columns.length === 0 && <p className="muted" style={{ marginTop: 12 }}>Nessuna colonna — il footer userà i link statici di fallback.</p>}
        {cfg.nav_columns.map((col, ci) => (
          <div key={ci} className="card" style={{ background: "var(--bg)", margin: "16px 0" }}>
            <div className="row" style={{ justifyContent: "space-between", marginBottom: 8 }}>
              <strong>Colonna #{ci + 1}</strong>
              <div className="actions">
                <button type="button" className="linklike" onClick={() => setNav(moveItem(cfg.nav_columns, ci, -1))}>↑</button>{" · "}
                <button type="button" className="linklike" onClick={() => setNav(moveItem(cfg.nav_columns, ci, 1))}>↓</button>{" · "}
                <button type="button" className="linklike danger" style={{ color: "var(--danger)" }} onClick={() => setNav(cfg.nav_columns.filter((_, j) => j !== ci))}>× Rimuovi colonna</button>
              </div>
            </div>
            <div className="form-grid">
              <div className="full">
                <label>Titolo colonna (facoltativo)</label>
                <input type="text" value={col.title} onChange={e => {
                  const nav = cfg.nav_columns.slice(); nav[ci] = { ...col, title: e.target.value }; setNav(nav);
                }} />
              </div>
            </div>
            <table className="table" style={{ marginTop: 8 }}>
              <thead><tr><th>Etichetta</th><th>URL</th><th></th></tr></thead>
              <tbody>
                {col.links.map((lnk, li) => (
                  <tr key={li}>
                    <td><input type="text" value={lnk.label} placeholder="AZIENDA" onChange={e => {
                      const nav = cfg.nav_columns.slice(); const links = col.links.slice();
                      links[li] = { ...lnk, label: e.target.value }; nav[ci] = { ...col, links }; setNav(nav);
                    }} /></td>
                    <td><input type="text" value={lnk.href} placeholder="/azienda/" onChange={e => {
                      const nav = cfg.nav_columns.slice(); const links = col.links.slice();
                      links[li] = { ...lnk, href: e.target.value }; nav[ci] = { ...col, links }; setNav(nav);
                    }} /></td>
                    <td className="actions" style={{ whiteSpace: "nowrap" }}>
                      <button type="button" className="linklike" onClick={() => { const nav = cfg.nav_columns.slice(); nav[ci] = { ...col, links: moveItem(col.links, li, -1) }; setNav(nav); }}>↑</button>{" · "}
                      <button type="button" className="linklike" onClick={() => { const nav = cfg.nav_columns.slice(); nav[ci] = { ...col, links: moveItem(col.links, li, 1) }; setNav(nav); }}>↓</button>{" · "}
                      <button type="button" className="linklike danger" style={{ color: "var(--danger)" }} onClick={() => { const nav = cfg.nav_columns.slice(); nav[ci] = { ...col, links: col.links.filter((_, j) => j !== li) }; setNav(nav); }}>×</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="form-actions">
              <button className="ghost" onClick={() => { const nav = cfg.nav_columns.slice(); nav[ci] = { ...col, links: [...col.links, { label: "", href: "" }] }; setNav(nav); }}>+ Link</button>
            </div>
          </div>
        ))}
      </div>

      <div className="card">
        <h3 style={{ margin: "0 0 16px" }}>Bottone CTA</h3>
        <div className="form-grid">
          <div><label>Etichetta</label><input type="text" value={cfg.cta.label} onChange={e => setCfg({ ...cfg, cta: { ...cfg.cta, label: e.target.value } })} placeholder="CONTATTACI" /></div>
          <div><label>URL</label><input type="text" value={cfg.cta.href} onChange={e => setCfg({ ...cfg, cta: { ...cfg.cta, href: e.target.value } })} placeholder="/contatti/" /></div>
        </div>
      </div>

      <div className="card">
        <h3 style={{ margin: "0 0 16px" }}>Certificazione ISO</h3>
        <div className="form-grid">
          <div className="full">
            <label>Sigillo / immagine certificazione</label>
            <ImagePicker
              value={cfg.cert.img}
              onChange={v => setCfg({ ...cfg, cert: { ...cfg.cert, img: v } })}
              defaultTag="generale"
              altPlaceholder="Certificazione ISO 9001"
            />
          </div>
          <div><label>Etichetta</label><input type="text" value={cfg.cert.label} onChange={e => setCfg({ ...cfg, cert: { ...cfg.cert, label: e.target.value } })} placeholder="Certificazione ISO 9001" /></div>
          <div><label>URL download certificato</label><input type="text" value={cfg.cert.download_href} onChange={e => setCfg({ ...cfg, cert: { ...cfg.cert, download_href: e.target.value } })} placeholder="# oppure /docs/iso9001.pdf" /></div>
        </div>
      </div>

      <div className="card">
        <h3 style={{ margin: "0 0 8px" }}>Social</h3>
        <p className="muted" style={{ margin: 0, fontSize: 13 }}>
          I social del footer si gestiscono ora in un unico posto: <Link to="/settings">Impostazioni sito → Social</Link>.
          {" "}Gli stessi profili alimentano le icone del footer e i dati strutturati (JSON-LD <code>sameAs</code>).
        </p>
      </div>

      <div className="card">
        <h3 style={{ margin: "0 0 16px" }}>Dati legali</h3>
        <div className="form-grid">
          <div className="full"><label>Copyright</label><input type="text" value={cfg.legal.copyright} onChange={e => setCfg({ ...cfg, legal: { ...cfg.legal, copyright: e.target.value } })} placeholder="©2026 Agri Ravagnolo Srl. Tutti i diritti Riservati" /></div>
          <div><label>Partita IVA</label><input type="text" value={cfg.legal.partita_iva} onChange={e => setCfg({ ...cfg, legal: { ...cfg.legal, partita_iva: e.target.value } })} placeholder="Partita Iva: 00529740938" /></div>
          <div><label>Capitale sociale</label><input type="text" value={cfg.legal.cap_sociale} onChange={e => setCfg({ ...cfg, legal: { ...cfg.legal, cap_sociale: e.target.value } })} placeholder="Cap. Soc. 500.000,00 Euro i.v." /></div>
          <div className="full"><label>Credit</label><input type="text" value={cfg.legal.credit} onChange={e => setCfg({ ...cfg, legal: { ...cfg.legal, credit: e.target.value } })} placeholder="Designed by Vaultinn" /></div>
          <div className="full">
            <label>Dichiarazione di Accessibilità (AGID/WCAG) — link al documento</label>
            <input type="url" value={cfg.legal.accessibility_url} onChange={e => setCfg({ ...cfg, legal: { ...cfg.legal, accessibility_url: e.target.value } })} placeholder="https://… (lascia vuoto per non mostrare il link nel footer)" />
            <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>Se valorizzato, nel footer compare il link “Dichiarazione di Accessibilità”. Se vuoto, il link non viene mostrato.</div>
          </div>
        </div>
      </div>

      <div className="card">
        <p className="muted" style={{ margin: 0, fontSize: 13 }}>
          Nel footer è mostrata <b>solo la sede principale</b>; la gestisci in <Link to="/settings?tab=sedi">Impostazioni sito → Sedi</Link> (flag “Sede principale”).
          {" "}I link a Privacy / Cookie / Note legali sono gestiti in <Link to="/policies">Policy</Link> (Impostazioni sito).
          {" "}I <b>social</b> si gestiscono in <Link to="/settings">Impostazioni sito → Social</Link> (unica fonte: footer + SEO).
        </p>
      </div>

      <div className="form-actions">
        <button className="primary" onClick={save} disabled={saving}>{saving ? "Salvataggio…" : "Salva footer"}</button>
      </div>
    </>
  );
}
