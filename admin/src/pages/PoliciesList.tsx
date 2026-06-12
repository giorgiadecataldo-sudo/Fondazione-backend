import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { sb } from "../lib/supabase";
import { notifyPublish } from "../lib/createEntity";

interface Row {
  slug: string; title: string; body: string; version: number;
  effective_at: string | null; updated_at: string;
}

const LABELS: Record<string, { emoji: string; description: string }> = {
  privacy: { emoji: "🔒", description: "Informativa privacy ex art. 13 GDPR." },
  cookie:  { emoji: "🍪", description: "Cookie policy + lista cookie tecnici/profilazione." },
  terms:   { emoji: "⚖️",  description: "Note legali, condizioni d'uso, dati editore." },
};

export default function PoliciesList() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  // ♿ Accessibility declaration (AGID/WCAG) — SAME source as FooterEditor:
  // site_settings.footer.legal.accessibility_url. We keep the full footer jsonb
  // (footerRaw) so saving re-writes the whole object and never clobbers the
  // other footer keys (read-modify-write, like FooterEditor).
  const [footerRaw, setFooterRaw] = useState<any | null>(null);
  const [accUrl, setAccUrl] = useState("");
  // Widget di accessibilità on/off (gate build-time in build.py): default ON,
  // solo un `false` esplicito lo spegne. Stesso jsonb footer.legal della URL.
  const [accWidget, setAccWidget] = useState(true);
  const [accSaving, setAccSaving] = useState(false);
  const [accSavedAt, setAccSavedAt] = useState<Date | null>(null);
  const [accError, setAccError] = useState<string | null>(null);

  async function load() {
    const { data, error } = await sb.from("policies").select("*").order("slug");
    if (error) setError(error.message); else setRows((data ?? []) as Row[]);
  }
  async function loadFooter() {
    const { data, error } = await sb.from("site_settings").select("footer").eq("id", 1).maybeSingle();
    if (error) { setAccError(error.message); return; }
    const f = (data?.footer && typeof data.footer === "object") ? data.footer : {};
    setFooterRaw(f);
    setAccUrl(f?.legal?.accessibility_url ?? "");
    setAccWidget(f?.legal?.accessibility_widget_enabled !== false);
  }
  useEffect(() => { load(); loadFooter(); }, []);

  async function saveAccessibility() {
    setAccSaving(true); setAccError(null);
    const base = (footerRaw && typeof footerRaw === "object") ? footerRaw : {};
    const next = {
      ...base,
      legal: {
        ...(base.legal || {}),
        accessibility_url: accUrl.trim(),
        accessibility_widget_enabled: accWidget,
      },
    };
    const { error } = await sb.from("site_settings").update({ footer: next }).eq("id", 1);
    setAccSaving(false);
    if (error) { setAccError(error.message); return; }
    setFooterRaw(next);
    setAccSavedAt(new Date());
    // Il widget è statico nell'HTML (gate build-time): per applicare l'on/off
    // serve un rebuild → lo innesco. La sola URL andrebbe live a runtime, ma
    // notificare sempre è innocuo (debounce server-side).
    notifyPublish();
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>📜 Policy</h1>
          <p className="sub">Privacy, Cookie e Note legali. Modifiche da qui vanno live al prossimo refresh del sito.</p>
        </div>
      </div>

      {error && <div className="notice notice--err">{error}</div>}

      <div className="card" style={{ padding: 0 }}>
        <table className="table">
          <thead><tr><th></th><th>Policy</th><th>Versione</th><th>Ultimo aggiornamento</th><th>Lunghezza</th><th></th></tr></thead>
          <tbody>
            {rows === null && <tr><td colSpan={6} style={{ padding: 32, textAlign: "center" }} className="muted">Caricamento…</td></tr>}
            {rows?.map(r => {
              const meta = LABELS[r.slug] ?? { emoji: "📄", description: "" };
              const empty = (r.body ?? "").trim().length === 0;
              return (
                <tr key={r.slug}>
                  <td style={{ width: 40, fontSize: 22 }}>{meta.emoji}</td>
                  <td>
                    <b>{r.title || r.slug}</b>
                    <div className="muted" style={{ fontSize: 12, marginTop: 2 }}>{meta.description}</div>
                  </td>
                  <td>v{r.version}</td>
                  <td>{r.effective_at ? new Date(r.effective_at).toLocaleDateString("it-IT") : <span className="muted">—</span>}</td>
                  <td>{empty ? <span className="badge badge--yellow">Vuota</span> : <>{(r.body || "").length} char</>}</td>
                  <td className="actions"><Link to={`/policies/${r.slug}`}>Modifica →</Link></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="card" style={{ marginTop: 24 }}>
        <h3 style={{ margin: "0 0 4px" }}>♿ Dichiarazione di Accessibilità (AGID/WCAG)</h3>
        <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>
          Link al documento di conformità all'accessibilità. Se valorizzato, nel <b>footer</b> di tutto il sito
          compare il link "Dichiarazione di Accessibilità"; se vuoto, il link non viene mostrato.
          Stesso campo gestibile da <Link to="/footer">Footer → Dati legali</Link> (sorgente unica).
        </p>
        {accError && <div className="notice notice--err">{accError}</div>}

        <label style={{ display: "flex", gap: 10, alignItems: "flex-start", marginTop: 8, cursor: "pointer", maxWidth: 720 }}>
          <input type="checkbox" checked={accWidget}
            onChange={e => { setAccWidget(e.target.checked); setAccSavedAt(null); }}
            disabled={footerRaw === null}
            style={{ width: "auto", marginTop: 3 }} />
          <span>
            <b>Strumenti di accessibilità sul sito</b> (alto contrasto, dimensione testo, font dislessia,
            evidenzia link, guida di lettura, lettore vocale).
            <span className="muted" style={{ display: "block", fontSize: 12, marginTop: 2 }}>
              Mostra il pulsante ♿ flottante in ogni pagina. Disattivandolo, il widget sparisce dal sito
              al prossimo aggiornamento (qualche minuto). Diverso dalla <i>dichiarazione</i> qui sotto, che è solo un link.
            </span>
          </span>
        </label>

        <p className="muted" style={{ fontSize: 13, margin: "16px 0 0" }}>
          <b>Dichiarazione di Accessibilità</b> — link al documento di conformità:
        </p>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginTop: 8 }}>
          <input type="url" value={accUrl} onChange={e => { setAccUrl(e.target.value); setAccSavedAt(null); }}
            placeholder="https://… (lascia vuoto per non mostrare il link)"
            disabled={footerRaw === null}
            style={{ flex: 1, minWidth: 280 }} />
          <button type="button" className="primary" onClick={saveAccessibility} disabled={accSaving || footerRaw === null}>
            {accSaving ? "Salvataggio…" : "Salva"}
          </button>
          {accSavedAt && <span className="muted" style={{ fontSize: 12 }}>✓ Salvato</span>}
        </div>
      </div>

      <p className="muted" style={{ fontSize: 13, marginTop: 16, maxWidth: 720 }}>
        Tip: il <b>cookie banner</b> si abilita/disabilita dalle <Link to="/settings">Impostazioni sito</Link> (campo <code>cookie_banner_config.enabled</code>).
        Quando aggiungi una nuova categoria di tracker (es. attivi Google Analytics), <b>bumppa la versione del banner</b> per ri-richiedere il consenso a tutti.
      </p>
      <p className="muted" style={{ fontSize: 13, marginTop: 8, maxWidth: 720 }}>
        I consensi raccolti dai form (privacy + marketing, con la versione di policy attiva al momento) sono consultabili ed esportabili nel <Link to="/consents">Registro consensi</Link>.
      </p>
    </>
  );
}
