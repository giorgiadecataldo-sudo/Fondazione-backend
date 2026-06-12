import { useEffect, useState } from "react";
import { useSearchParams, Link } from "react-router-dom";
import { sb } from "../lib/supabase";
import { notifyPublish } from "../lib/createEntity";
import { useLocale } from "../lib/locale";
import ImagePicker from "../components/ImagePicker";
import { LocationsPanel, PeoplePanel } from "./LocationsPeople";

type Tab = "generali" | "sedi";

interface Settings {
  site_name: string;
  site_url: string;
  locale: string;
  site_description: string;
  default_og_image: string | null;
  twitter_handle: string;
  facebook_url: string;
  instagram_url: string;
  linkedin_url: string;
  youtube_url: string;
  pinterest_url: string;
  tiktok_url: string;
  google_site_verification: string;
  google_analytics_id: string;
  robots_txt: string;
  organization_schema: any;
  breadcrumb_config: { enabled: boolean; home_label: string; separator: string };
  autoreply_default: { subject: string; body: string };
}

const empty: Settings = {
  site_name: "", site_url: "", locale: "it", site_description: "", default_og_image: null,
  twitter_handle: "", facebook_url: "", instagram_url: "",
  linkedin_url: "", youtube_url: "", pinterest_url: "", tiktok_url: "",
  google_site_verification: "", google_analytics_id: "",
  robots_txt: "", organization_schema: {},
  breadcrumb_config: { enabled: true, home_label: "Home", separator: "/" },
  autoreply_default: { subject: "", body: "" },
};

export default function SiteSettings() {
  const [s, setS]         = useState<Settings>(empty);
  const [orgJson, setOrgJson] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving]   = useState(false);
  const [error, setError]     = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [lastPublished, setLastPublished] = useState<string | null>(null);
  const [pubBusy, setPubBusy] = useState(false);
  const [pubMsg, setPubMsg]   = useState<string | null>(null);
  const [exportBusy, setExportBusy] = useState(false);
  // Tab "Sedi" integrata qui (feedback colleghi: niente voce di menu separata).
  // ?tab=sedi permette il deep-link / il redirect dalla vecchia rotta /locations.
  const [params, setParams] = useSearchParams();
  const tab: Tab = params.get("tab") === "sedi" ? "sedi" : "generali";
  function setTab(t: Tab) { setParams(t === "sedi" ? { tab: "sedi" } : {}, { replace: true }); }

  useEffect(() => {
    sb.from("site_settings").select("*").eq("id", 1).maybeSingle().then(({ data, error }) => {
      if (error) setError(error.message);
      else if (data) {
        setS({
          site_name: data.site_name || "",
          site_url: data.site_url || "",
          locale: data.locale || "it",
          site_description: data.site_description || "",
          default_og_image: data.default_og_image,
          twitter_handle: data.twitter_handle || "",
          facebook_url: data.facebook_url || "",
          instagram_url: data.instagram_url || "",
          linkedin_url: data.linkedin_url || "",
          youtube_url: data.youtube_url || "",
          pinterest_url: data.pinterest_url || "",
          tiktok_url: data.tiktok_url || "",
          google_site_verification: data.google_site_verification || "",
          google_analytics_id: data.google_analytics_id || "",
          robots_txt: data.robots_txt || "",
          organization_schema: data.organization_schema || {},
          breadcrumb_config: {
            enabled: data.breadcrumb_config?.enabled ?? true,
            home_label: data.breadcrumb_config?.home_label ?? "Home",
            separator: data.breadcrumb_config?.separator ?? "/",
          },
          autoreply_default: {
            subject: data.autoreply_default?.subject ?? "",
            body: data.autoreply_default?.body ?? "",
          },
        });
        setOrgJson(JSON.stringify(data.organization_schema || {}, null, 2));
        setLastPublished(data.last_published_at || null);
      }
      setLoading(false);
    });
  }, []);

  async function save() {
    setSaving(true); setError(null);
    let orgParsed = s.organization_schema;
    if (orgJson.trim()) {
      try { orgParsed = JSON.parse(orgJson); }
      catch (e: any) { setError("JSON-LD non valido: " + e.message); setSaving(false); return; }
    }
    const { error } = await sb.from("site_settings").update({
      site_name: s.site_name,
      site_url: s.site_url,
      // NB: `locale` (lingua principale) is owned by the LanguagesCard via the
      // set_default_locale RPC — NOT written here, so the two stay in sync.
      site_description: s.site_description || null,
      default_og_image: s.default_og_image || null,
      twitter_handle: s.twitter_handle || null,
      facebook_url: s.facebook_url || null,
      instagram_url: s.instagram_url || null,
      linkedin_url: s.linkedin_url || null,
      youtube_url: s.youtube_url || null,
      pinterest_url: s.pinterest_url || null,
      tiktok_url: s.tiktok_url || null,
      google_site_verification: s.google_site_verification || null,
      google_analytics_id: s.google_analytics_id || null,
      robots_txt: s.robots_txt || null,
      organization_schema: orgParsed,
      breadcrumb_config: s.breadcrumb_config,
      autoreply_default: s.autoreply_default,
    }).eq("id", 1);
    setSaving(false);
    if (error) setError(error.message);
    else { setSavedAt(new Date()); notifyPublish(); }   // auto-rebuild: SEO/robots/JSON-LD statici
  }

  // "Ricostruisci ora": fallback manuale. Le modifiche vanno online da sole
  // (auto-rebuild su GIORGIA: edge fn trigger-rebuild → webhook → build.py); questo
  // bottone forza subito una ricostruzione senza aspettare il debounce/cron.
  async function rebuildNow() {
    setPubBusy(true); setPubMsg(null);
    const { data, error } = await sb.functions.invoke("trigger-rebuild", { body: { auto: false } });
    setPubBusy(false);
    if (error) {
      setPubMsg("Errore nell'avvio della ricostruzione: " + error.message);
    } else if (data?.throttled) {
      setPubMsg("Ricostruzione già in coda: il sito si sta aggiornando.");
    } else {
      setPubMsg("Ricostruzione avviata: il sito si aggiorna tra pochi secondi.");
    }
  }

  // Export di convenienza: dump JSON delle tabelle di contenuto leggibili
  // dall'admin (RLS). NON è il backup del sito (DB → Supabase, codice → git):
  // serve per ispezione / archivio locale / migrazione.
  async function exportContent() {
    setExportBusy(true); setError(null);
    const tables = ["products", "news", "pages", "brands", "categories", "locations", "sitemap_urls", "site_settings", "policies"];
    try {
      const out: Record<string, any> = { _meta: { site: s.site_url || "", exported_at: new Date().toISOString() } };
      for (const t of tables) {
        const { data, error } = await sb.from(t).select("*");
        if (error) throw new Error(`${t}: ${error.message}`);
        out[t] = data || [];
      }
      const blob = new Blob([JSON.stringify(out, null, 2)], { type: "application/json" });
      const href = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const slug = (s.site_name || "sito").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "sito";
      a.href = href; a.download = `${slug}-export-${new Date().toISOString().slice(0, 10)}.json`; a.click();
      URL.revokeObjectURL(href);
    } catch (e: any) {
      setError("Export fallito: " + (e?.message || e));
    } finally {
      setExportBusy(false);
    }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>⚙️ Impostazioni sito</h1>
          <p className="sub">Configurazione globale: SEO, social, analytics, dati strutturati, sedi.</p>
        </div>
        {tab === "generali" && (
          <div>
            {savedAt && <span className="muted" style={{ fontSize: 12, marginRight: 12 }}>Salvato {savedAt.toLocaleTimeString("it-IT")}</span>}
            <button className="primary" onClick={save} disabled={saving}>{saving ? "Salvataggio…" : "Salva impostazioni"}</button>
          </div>
        )}
      </div>

      <div className="tabs" style={{ display: "flex", gap: 4, borderBottom: "1px solid var(--line)", marginBottom: 20 }}>
        <button className={tab === "generali" ? "primary" : "ghost"} style={{ borderRadius: "6px 6px 0 0" }} onClick={() => setTab("generali")}>Generali</button>
        <button className={tab === "sedi" ? "primary" : "ghost"} style={{ borderRadius: "6px 6px 0 0" }} onClick={() => setTab("sedi")}>📍 Sedi &amp; Persone</button>
      </div>

      {error && <div className="notice notice--err">{error}</div>}

      {tab === "sedi" && (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20 }}>
          <LocationsPanel />
          <PeoplePanel />
        </div>
      )}

      {tab === "generali" && (loading ? <div className="muted">Caricamento…</div> : <>
      <div className="card">
        <h3 style={{ margin: "0 0 16px" }}>Identità del sito</h3>
        <div className="form-grid">
          <div>
            <label>Nome sito</label>
            <input type="text" value={s.site_name} onChange={e => setS({ ...s, site_name: e.target.value })} />
          </div>
          <div>
            <label>URL pubblico (con https://)</label>
            <input type="url" value={s.site_url} onChange={e => setS({ ...s, site_url: e.target.value })} placeholder="https://agriravagnolo.it" />
          </div>
          <div className="full">
            <label>Descrizione di default (usata quando una pagina non ne ha una propria)</label>
            <textarea rows={2} value={s.site_description} onChange={e => setS({ ...s, site_description: e.target.value })} />
          </div>
          <div className="full">
            <label>Foto OG di default (mostrata quando una pagina non ne ha una propria)</label>
            <ImagePicker value={s.default_og_image} onChange={v => setS({ ...s, default_og_image: v })} defaultTag="generale" altPlaceholder="Immagine social predefinita" />
          </div>
        </div>
      </div>

      <LanguagesCard />

      <div className="card">
        <h3 style={{ margin: "0 0 16px" }}>Social</h3>
        <p className="muted" style={{ fontSize: 13, margin: "0 0 12px" }}>
          Unica fonte dei social del sito: questi profili compaiono come icone nel <b>footer</b> di ogni pagina e nei dati strutturati (JSON-LD <code>sameAs</code>). Lascia vuoto un campo per nasconderlo.
        </p>
        <div className="form-grid">
          <div><label>Twitter / X handle</label><input type="text" value={s.twitter_handle} onChange={e => setS({ ...s, twitter_handle: e.target.value })} placeholder="@agriravagnolo" /></div>
          <div><label>Facebook URL</label><input type="url" value={s.facebook_url} onChange={e => setS({ ...s, facebook_url: e.target.value })} placeholder="https://facebook.com/…" /></div>
          <div><label>Instagram URL</label><input type="url" value={s.instagram_url} onChange={e => setS({ ...s, instagram_url: e.target.value })} placeholder="https://instagram.com/…" /></div>
          <div><label>LinkedIn URL</label><input type="url" value={s.linkedin_url} onChange={e => setS({ ...s, linkedin_url: e.target.value })} placeholder="https://linkedin.com/company/…" /></div>
          <div><label>YouTube URL</label><input type="url" value={s.youtube_url} onChange={e => setS({ ...s, youtube_url: e.target.value })} placeholder="https://youtube.com/@…" /></div>
          <div><label>Pinterest URL</label><input type="url" value={s.pinterest_url} onChange={e => setS({ ...s, pinterest_url: e.target.value })} placeholder="https://pinterest.com/…" /></div>
          <div><label>TikTok URL</label><input type="url" value={s.tiktok_url} onChange={e => setS({ ...s, tiktok_url: e.target.value })} placeholder="https://tiktok.com/@…" /></div>
        </div>
      </div>

      <div className="card">
        <h3 style={{ margin: "0 0 16px" }}>Analytics & verifica</h3>
        <div className="form-grid">
          <div>
            <label>Google Search Console — codice verifica</label>
            <input type="text" value={s.google_site_verification} onChange={e => setS({ ...s, google_site_verification: e.target.value })} placeholder="content del meta google-site-verification" />
            <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>Inserisci solo il valore content (es. "abc123…"), non il tag completo.</div>
          </div>
          <div>
            <label>Google Analytics ID</label>
            <input type="text" value={s.google_analytics_id} onChange={e => setS({ ...s, google_analytics_id: e.target.value })} placeholder="G-XXXXXXX" />
            <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>Per attivarlo serve cookie banner GDPR — non implementato qui.</div>
          </div>
        </div>
      </div>

      <div className="card">
        <h3 style={{ margin: "0 0 8px" }}>Pubblicazione</h3>
        <p className="muted" style={{ fontSize: 13, margin: "0 0 12px" }}>
          I contenuti che modifichi in admin vanno online <b>automaticamente</b> (entro pochi
          secondi dalla pubblicazione; al massimo qualche minuto).
          {lastPublished
            ? <> Ultima pubblicazione automatica: <b>{new Date(lastPublished).toLocaleString("it-IT")}</b>.</>
            : <> Nessuna pubblicazione registrata.</>}
          {" "}Usa <b>Ricostruisci ora</b> solo se vuoi forzare subito un aggiornamento.
        </p>
        <button className="ghost" onClick={rebuildNow} disabled={pubBusy}>{pubBusy ? "Avvio…" : "Ricostruisci ora"}</button>
        {pubMsg && <p className="muted" style={{ fontSize: 13, marginTop: 10 }}>{pubMsg}</p>}
      </div>

      <div className="card">
        <h3 style={{ margin: "0 0 8px" }}>💾 Backup / Esporta contenuti</h3>
        <p className="muted" style={{ fontSize: 13, margin: "0 0 12px" }}>
          Scarica un file <code>.json</code> con tutti i contenuti gestiti (prodotti, news, pagine, marchi,
          categorie, sedi, sitemap, impostazioni, policy) — utile per archivio o ispezione.
          {" "}<b>Non è il backup del sito</b>: il database ha i backup automatici di Supabase e il codice/HTML
          è versionato su Git. Per un backup completo del server rivolgiti all'amministratore.
        </p>
        <button className="ghost" onClick={exportContent} disabled={exportBusy}>{exportBusy ? "Esportazione…" : "⬇ Esporta contenuti (.json)"}</button>
      </div>

      <div className="card">
        <h3 style={{ margin: "0 0 8px" }}>Sitemap &amp; robots.txt</h3>
        <p className="muted" style={{ fontSize: 13, margin: "0 0 12px" }}>
          La <b>sitemap</b> è gestibile (aggiungi/rimuovi/riordina URL) e si aggiorna in tempo reale in <Link to="/sitemap">🗺️ Sitemap</Link>.
        </p>
        <p className="muted" style={{ fontSize: 13, margin: "0 0 12px" }}>Il <code>robots.txt</code> qui sotto è servito su <code>{s.site_url}/robots.txt</code> (richiede rewrite nginx).</p>
        <textarea rows={6} value={s.robots_txt} onChange={e => setS({ ...s, robots_txt: e.target.value })} style={{ fontFamily: "monospace", fontSize: 13 }} />
      </div>

      <div className="card">
        <h3 style={{ margin: "0 0 8px" }}>Breadcrumb</h3>
        <p className="muted" style={{ fontSize: 13, margin: "0 0 12px" }}>
          Briciole di pane mostrate sotto l'header in ogni pagina interna (mai in home).
          L'etichetta specifica per pagina si imposta in <b>Pagine → &lt;pagina&gt;</b>.
        </p>
        <div className="form-grid">
          <div>
            <label style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 0, textTransform: "none", letterSpacing: 0, color: "var(--ink)", fontSize: 14, fontWeight: 400 }}>
              <input type="checkbox" checked={s.breadcrumb_config.enabled} onChange={e => setS({ ...s, breadcrumb_config: { ...s.breadcrumb_config, enabled: e.target.checked } })} style={{ width: "auto" }} />
              Mostra breadcrumb
            </label>
          </div>
          <div><label>Etichetta "Home"</label><input type="text" value={s.breadcrumb_config.home_label} onChange={e => setS({ ...s, breadcrumb_config: { ...s.breadcrumb_config, home_label: e.target.value } })} placeholder="Home" /></div>
          <div><label>Separatore</label><input type="text" value={s.breadcrumb_config.separator} onChange={e => setS({ ...s, breadcrumb_config: { ...s.breadcrumb_config, separator: e.target.value } })} placeholder="/" /></div>
        </div>
      </div>

      <div className="card">
        <h3 style={{ margin: "0 0 8px" }}>Risposta automatica predefinita</h3>
        <p className="muted" style={{ fontSize: 13, margin: "0 0 12px" }}>
          Email di conferma inviata a chi compila un form, quando il form non ne ha una propria.
          Il singolo form può sovrascriverla in <b>Form di contatto → &lt;form&gt;</b>.
        </p>
        <div className="form-grid">
          <div className="full">
            <label>Oggetto</label>
            <input type="text" value={s.autoreply_default.subject} onChange={e => setS({ ...s, autoreply_default: { ...s.autoreply_default, subject: e.target.value } })} placeholder="Abbiamo ricevuto la tua richiesta" />
          </div>
          <div className="full">
            <label>Testo</label>
            <textarea rows={6} value={s.autoreply_default.body} onChange={e => setS({ ...s, autoreply_default: { ...s.autoreply_default, body: e.target.value } })} placeholder="Grazie per averci contattato…" />
          </div>
        </div>
      </div>

      <div className="card">
        <h3 style={{ margin: "0 0 8px" }}>JSON-LD Organization (dati strutturati globali)</h3>
        <p className="muted" style={{ fontSize: 13, margin: "0 0 12px" }}>
          Inietto in <code>&lt;head&gt;</code> di ogni pagina. Aiuta Google a capire chi sei (ragione sociale, indirizzo, telefono, social).
          <br/>
          Modifica solo se sai cosa stai facendo: deve essere JSON valido.{" "}
          <a href="https://schema.org/LocalBusiness" target="_blank" rel="noreferrer">schema.org/LocalBusiness</a>
        </p>
        <textarea rows={12} value={orgJson} onChange={e => setOrgJson(e.target.value)} style={{ fontFamily: "monospace", fontSize: 12 }} />
      </div>

      <AiKeyCard />
      <RecaptchaCard />

      <div className="form-actions">
        <button className="primary" onClick={save} disabled={saving}>{saving ? "Salvataggio…" : "Salva impostazioni"}</button>
      </div>
      </>)}
    </>
  );
}

// 🌐 Lingue del sito — unified language control (i18n Phase 0). Replaces the old
// single "Lingua del sito" dropdown AND the standalone /locales page (folded in
// here so there is ONE place for languages). Choose the primary language, toggle
// which other languages exist, and rename / reorder / delete them. public.locales
// is the single source of truth (is_default = canonical; enabled = generated +
// shown). Every mutation calls notifyPublish() so /<locale>/ pages rebuild. The top language
// bar (Layout LangBar) and the public switcher both self-appear only when ≥2
// languages are enabled, so enabling a second language here is what "turns on"
// the multilingual UI. The primary-language switch goes through the
// set_default_locale RPC (atomic: clears old default, promotes+enables new one,
// mirrors site_settings.locale). Self-contained card with its own load/save.
interface LocaleRow { code: string; label: string; is_default: boolean; enabled: boolean; sort_order: number; }

function LanguagesCard() {
  const { reload: reloadCtx } = useLocale();
  const [rows, setRows] = useState<LocaleRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [newCode, setNewCode] = useState("");
  const [newLabel, setNewLabel] = useState("");

  async function load() {
    const { data, error } = await sb.from("locales")
      .select("code,label,is_default,enabled,sort_order")
      .order("is_default", { ascending: false })
      .order("sort_order", { ascending: true });
    if (error) setErr(error.message);
    else setRows((data as LocaleRow[]) || []);
    setLoading(false);
  }
  useEffect(() => { load(); }, []);

  const primary = rows.find(r => r.is_default);
  const others = rows.filter(r => !r.is_default);
  const enabledOthers = others.filter(r => r.enabled).length;

  async function changePrimary(code: string) {
    if (!primary || code === primary.code) return;
    const lbl = rows.find(r => r.code === code)?.label || code.toUpperCase();
    if (!confirm(
      `Impostare "${lbl}" come lingua PRINCIPALE del sito?\n\n` +
      `La lingua principale è quella servita all'indirizzo radice (es. agriravagnolo.it/), ` +
      `mentre le altre vivono sotto /codice/ (es. /en/). I contenuti attuali (in ${primary.label}) ` +
      `verranno spostati sotto /${primary.code}/ automaticamente (pochi minuti).\n\n` +
      `Cambia la lingua principale solo se sai cosa stai facendo.`
    )) return;
    setBusy(true); setErr(null); setMsg(null);
    const { error } = await sb.rpc("set_default_locale", { p_code: code });
    setBusy(false);
    if (error) { setErr(error.message); return; }
    await load(); reloadCtx(); notifyPublish();
    setMsg("Lingua principale aggiornata. Effetto sul sito automaticamente (pochi minuti).");
  }

  async function toggleEnabled(code: string, enabled: boolean) {
    setBusy(true); setErr(null); setMsg(null);
    const { error } = await sb.from("locales").update({ enabled }).eq("code", code);
    setBusy(false);
    if (error) { setErr(error.message); return; }
    await load(); reloadCtx();  // refresh the top language bar
    notifyPublish();            // auto-rebuild: genera/aggiorna le pagine /<locale>/
    setMsg(enabled ? "Lingua attivata." : "Lingua disattivata.");
  }

  // Rinomina l'etichetta della lingua (onBlur, uncontrolled input). Ex
  // LocalesManager: ora la card di Impostazioni è il gestore completo.
  async function renameLocale(code: string, label: string) {
    const lbl = label.trim();
    if (!lbl || lbl === rows.find(r => r.code === code)?.label) return;
    setBusy(true); setErr(null); setMsg(null);
    const { error } = await sb.from("locales").update({ label: lbl }).eq("code", code);
    setBusy(false);
    if (error) { setErr(error.message); return; }
    await load(); reloadCtx(); notifyPublish();
    setMsg("Etichetta aggiornata.");
  }

  // Riordina (sort_order). Disabilitato per la lingua principale.
  async function reorder(code: string, sort_order: number) {
    if (!Number.isFinite(sort_order)) return;
    setBusy(true); setErr(null); setMsg(null);
    const { error } = await sb.from("locales").update({ sort_order }).eq("code", code);
    setBusy(false);
    if (error) { setErr(error.message); return; }
    await load(); reloadCtx(); notifyPublish();
    setMsg("Ordine aggiornato.");
  }

  // Elimina una lingua non-principale (cascade: ne rimuove le traduzioni).
  async function removeLocale(code: string) {
    if (!confirm(`Eliminare la lingua "${code.toUpperCase()}"? Le sue traduzioni verranno rimosse.`)) return;
    setBusy(true); setErr(null); setMsg(null);
    const { error } = await sb.from("locales").delete().eq("code", code);
    setBusy(false);
    if (error) { setErr(error.message); return; }
    await load(); reloadCtx(); notifyPublish();
    setMsg("Lingua eliminata.");
  }

  async function addLocale() {
    const code = newCode.trim().toLowerCase();
    if (!/^[a-z]{2,5}$/.test(code)) { setErr("Codice lingua non valido (2–5 lettere, es. 'de')."); return; }
    setBusy(true); setErr(null); setMsg(null);
    const maxSort = rows.reduce((m, r) => Math.max(m, r.sort_order || 0), 0);
    const { error } = await sb.from("locales").insert({
      code, label: newLabel.trim() || code.toUpperCase(),
      is_default: false, enabled: false, sort_order: maxSort + 10,
    });
    setBusy(false);
    if (error) { setErr(error.message); return; }
    setNewCode(""); setNewLabel("");
    await load(); reloadCtx(); notifyPublish();
    setMsg("Lingua aggiunta. Attivala qui sopra per mostrarla sul sito.");
  }

  return (
    <div className="card">
      <h3 style={{ margin: "0 0 8px" }}>🌐 Lingue del sito</h3>
      <p className="muted" style={{ fontSize: 13, margin: "0 0 16px" }}>
        Scegli la lingua <b>principale</b> e quali <b>altre lingue</b> attivare. Il selettore lingue
        in alto e quello sul sito compaiono <b>solo quando attivi almeno una seconda lingua</b>.
        I contenuti non vengono tradotti automaticamente: dopo aver attivato una lingua, la traduci
        dagli editor (icona 🈯) e ne segui lo stato in <Link to="/translations">Traduzioni</Link>.
      </p>

      {err && <div className="notice notice--err" style={{ marginBottom: 10 }}>{err}</div>}
      {msg && <div className="muted" style={{ fontSize: 13, marginBottom: 10 }}>{msg}</div>}

      {loading ? <div className="muted">Caricamento…</div> : <>
        <div className="form-grid">
          <div>
            <label>Lingua principale</label>
            <select value={primary?.code || ""} disabled={busy} onChange={e => changePrimary(e.target.value)}>
              {rows.map(r => <option key={r.code} value={r.code}>{r.label} ({r.code})</option>)}
            </select>
            <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
              Imposta <code>&lt;html lang&gt;</code>/<code>og:locale</code> ed è servita alla radice del sito.
            </div>
          </div>
        </div>

        <div style={{ marginTop: 16 }}>
          <label style={{ display: "block", marginBottom: 8 }}>Altre lingue</label>
          {others.length === 0
            ? <div className="muted" style={{ fontSize: 13 }}>Nessuna altra lingua. Aggiungine una qui sotto.</div>
            : <table className="table">
                <thead>
                  <tr>
                    <th>Lingua</th><th>Codice</th><th>Attiva</th>
                    <th style={{ width: 80 }}>Ordine</th><th></th>
                  </tr>
                </thead>
                <tbody>
                  {others.map(r => (
                    <tr key={r.code}>
                      {/* uncontrolled (defaultValue+onBlur): il load() di refetch non
                          combatte la digitazione per-carattere. key=r.code rimonta
                          la riga se i dati cambiano. */}
                      <td>
                        <input type="text" defaultValue={r.label} disabled={busy}
                          onBlur={e => renameLocale(r.code, e.target.value)} style={{ maxWidth: 200 }} />
                        {r.enabled && <span className="badge" style={{ marginLeft: 8 }}>attiva</span>}
                      </td>
                      <td><code>{r.code.toUpperCase()}</code></td>
                      <td>
                        <input type="checkbox" checked={r.enabled} disabled={busy}
                          onChange={e => toggleEnabled(r.code, e.target.checked)} style={{ width: "auto" }} />
                      </td>
                      <td>
                        <input type="number" defaultValue={r.sort_order} disabled={busy}
                          onBlur={e => reorder(r.code, Number(e.target.value))} style={{ width: 64 }} />
                      </td>
                      <td style={{ textAlign: "right" }}>
                        <button className="ghost" style={{ color: "var(--danger)" }} disabled={busy}
                          onClick={() => removeLocale(r.code)}>Elimina</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>}
          <div className="muted" style={{ fontSize: 12, marginTop: 8 }}>
            {enabledOthers === 0
              ? "Sito monolingua: il selettore lingue non è mostrato."
              : <>Il sito è multilingua ({enabledOthers + 1} lingue): il selettore è attivo. Le pagine <code>/codice/</code> compaiono automaticamente (pochi minuti).</>}
          </div>
        </div>

        <div style={{ marginTop: 16, paddingTop: 16, borderTop: "1px solid var(--line-soft)" }}>
          <label style={{ display: "block", marginBottom: 8 }}>Aggiungi una lingua</label>
          <div style={{ display: "flex", gap: 8, alignItems: "flex-end", flexWrap: "wrap" }}>
            <div>
              <label style={{ fontSize: 12 }}>Codice (ISO)</label>
              <input type="text" value={newCode} onChange={e => setNewCode(e.target.value)} placeholder="es. de" style={{ maxWidth: 100 }} />
            </div>
            <div>
              <label style={{ fontSize: 12 }}>Nome</label>
              <input type="text" value={newLabel} onChange={e => setNewLabel(e.target.value)} placeholder="es. Deutsch" style={{ maxWidth: 200 }} />
            </div>
            <button className="ghost" onClick={addLocale} disabled={busy}>+ Aggiungi</button>
          </div>
          <div className="muted" style={{ fontSize: 12, marginTop: 8 }}>
            Per rinominare, riordinare o eliminare una lingua, usa la tabella qui sopra.
          </div>
        </div>
      </>}
    </div>
  );
}

// Integrazioni AI — set the Anthropic API key used by the `translate` edge
// function (the "✨ Traduci con AI" button). Self-contained: writes via the
// set_app_secret RPC (admin-only, SECURITY DEFINER) into public.app_secrets
// (RLS deny-all; only the edge function reads it via service_role). The value is
// NEVER read back to the browser — only a "set / not set" indicator. Has its own
// Save (independent of the main settings form).
function AiKeyCard() {
  const [isSet, setIsSet] = useState<boolean | null>(null);
  const [val, setVal] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function refresh() {
    const { data, error } = await sb.rpc("app_secret_is_set", { p_key: "ANTHROPIC_API_KEY" });
    if (!error) setIsSet(!!data);
  }
  useEffect(() => { refresh(); }, []);

  async function save() {
    if (!val.trim()) { setErr("Inserisci la chiave."); return; }
    setBusy(true); setErr(null); setMsg(null);
    const { error } = await sb.rpc("set_app_secret", { p_key: "ANTHROPIC_API_KEY", p_value: val.trim() });
    setBusy(false);
    if (error) { setErr(error.message); return; }
    setVal(""); setMsg("Chiave salvata."); refresh();
  }
  async function clear() {
    if (!confirm("Rimuovere la chiave API Anthropic? Il pulsante \"Traduci con AI\" smetterà di funzionare.")) return;
    setBusy(true); setErr(null); setMsg(null);
    const { error } = await sb.rpc("set_app_secret", { p_key: "ANTHROPIC_API_KEY", p_value: "" });
    setBusy(false);
    if (error) { setErr(error.message); return; }
    setMsg("Chiave rimossa."); refresh();
  }

  return (
    <div className="card">
      <h3 style={{ margin: "0 0 8px" }}>🤖 Integrazioni AI</h3>
      <p className="muted" style={{ fontSize: 13, margin: "0 0 12px" }}>
        Chiave API <b>Anthropic</b> usata dal pulsante <b>"✨ Traduci con AI"</b> nelle traduzioni.
        È memorizzata in modo sicuro lato server e <b>non è mai leggibile</b> da qui: per cambiarla, reinseriscila.
        {" "}<a href="https://console.anthropic.com/settings/keys" target="_blank" rel="noreferrer">Dove trovo la chiave?</a>
      </p>
      <div style={{ marginBottom: 10, fontSize: 13 }}>
        Stato: {isSet === null ? <span className="muted">verifica…</span>
          : isSet ? <b style={{ color: "var(--green)" }}>✓ Chiave impostata</b>
          : <span className="muted">Nessuna chiave impostata</span>}
      </div>
      <div className="form-grid">
        <div className="full">
          <label>{isSet ? "Sostituisci la chiave (sk-ant-…)" : "Chiave API (sk-ant-…)"}</label>
          <input type="password" value={val} autoComplete="off" onChange={e => setVal(e.target.value)} placeholder="sk-ant-…" />
        </div>
      </div>
      <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 8 }}>
        <button className="primary" onClick={save} disabled={busy}>{busy ? "Salvataggio…" : "Salva chiave"}</button>
        {isSet && <button className="ghost" style={{ color: "var(--danger)" }} onClick={clear} disabled={busy}>Rimuovi</button>}
        {msg && <span className="muted" style={{ fontSize: 12 }}>{msg}</span>}
      </div>
      {err && <div className="notice notice--err" style={{ marginTop: 8 }}>{err}</div>}
    </div>
  );
}

// Anti-spam (Google reCAPTCHA v3) — self-contained card with its own Save.
//  * SITE key (public, domain-bound) → site_settings.recaptcha_site_key column
//    (read by js/leads.js to load the widget). Editable/readable here.
//  * SECRET key (private) → app_secrets via set_app_secret RPC (same model as
//    the Anthropic key): write-only, shown as "set / not set", never read back.
// Both empty → forms keep working with honeypot only (feature is opt-in).
function RecaptchaCard() {
  const [siteKey, setSiteKey] = useState("");
  const [secretVal, setSecretVal] = useState("");
  const [secretSet, setSecretSet] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function refresh() {
    const { data } = await sb.from("site_settings").select("recaptcha_site_key").eq("id", 1).maybeSingle();
    setSiteKey(data?.recaptcha_site_key || "");
    const { data: isSet } = await sb.rpc("app_secret_is_set", { p_key: "RECAPTCHA_SECRET_KEY" });
    setSecretSet(!!isSet);
  }
  useEffect(() => { refresh(); }, []);

  async function save() {
    setBusy(true); setErr(null); setMsg(null);
    // Site key: disjoint partial UPDATE of the single column (no clobber).
    const { error: e1 } = await sb.from("site_settings").update({ recaptcha_site_key: siteKey.trim() || null }).eq("id", 1);
    if (e1) { setBusy(false); setErr(e1.message); return; }
    // Secret key: only overwrite when a new value is typed (blank leaves it as-is).
    if (secretVal.trim()) {
      const { error: e2 } = await sb.rpc("set_app_secret", { p_key: "RECAPTCHA_SECRET_KEY", p_value: secretVal.trim() });
      if (e2) { setBusy(false); setErr(e2.message); return; }
    }
    setBusy(false); setSecretVal(""); setMsg("Configurazione salvata."); refresh();
  }
  async function clearSecret() {
    if (!confirm("Rimuovere la secret key reCAPTCHA? La verifica anti-spam si disattiva (restano honeypot + rate-limit).")) return;
    setBusy(true); setErr(null); setMsg(null);
    const { error } = await sb.rpc("set_app_secret", { p_key: "RECAPTCHA_SECRET_KEY", p_value: "" });
    setBusy(false);
    if (error) { setErr(error.message); return; }
    setMsg("Secret rimossa."); refresh();
  }

  return (
    <div className="card">
      <h3 style={{ margin: "0 0 8px" }}>🛡️ Anti-spam (Google reCAPTCHA v3)</h3>
      <p className="muted" style={{ fontSize: 13, margin: "0 0 12px" }}>
        Protegge i form di contatto dallo spam, in modo <b>invisibile</b> (nessun "clicca qui").
        Registra il dominio su <a href="https://www.google.com/recaptcha/admin" target="_blank" rel="noreferrer">google.com/recaptcha</a> (tipo <b>v3</b>),
        poi incolla qui <b>Site key</b> (pubblica) e <b>Secret key</b> (privata). Finché non le inserisci, i form
        funzionano con la sola protezione honeypot. <b>Nota:</b> reCAPTCHA usa cookie di Google → al go-live va
        attivato il cookie banner e citato nella cookie/privacy policy.
      </p>
      <div style={{ marginBottom: 10, fontSize: 13 }}>
        Stato: {secretSet === null ? <span className="muted">verifica…</span>
          : (siteKey && secretSet) ? <b style={{ color: "var(--green)" }}>✓ Attivo (site + secret key impostate)</b>
          : (siteKey || secretSet) ? <b style={{ color: "var(--danger)" }}>⚠ Incompleto (servono ENTRAMBE le chiavi)</b>
          : <span className="muted">Non configurato (solo honeypot)</span>}
      </div>
      <div className="form-grid">
        <div className="full">
          <label>Site key (pubblica)</label>
          <input type="text" value={siteKey} autoComplete="off" onChange={e => setSiteKey(e.target.value)} placeholder="6Lc…" />
        </div>
        <div className="full">
          <label>{secretSet ? "Sostituisci la Secret key" : "Secret key (privata)"}</label>
          <input type="password" value={secretVal} autoComplete="off" onChange={e => setSecretVal(e.target.value)} placeholder={secretSet ? "•••••••• (lascia vuoto per non cambiarla)" : "6Lc…"} />
        </div>
      </div>
      <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 8 }}>
        <button className="primary" onClick={save} disabled={busy}>{busy ? "Salvataggio…" : "Salva"}</button>
        {secretSet && <button className="ghost" style={{ color: "var(--danger)" }} onClick={clearSecret} disabled={busy}>Rimuovi secret</button>}
        {msg && <span className="muted" style={{ fontSize: 12 }}>{msg}</span>}
      </div>
      {err && <div className="notice notice--err" style={{ marginTop: 8 }}>{err}</div>}
    </div>
  );
}
