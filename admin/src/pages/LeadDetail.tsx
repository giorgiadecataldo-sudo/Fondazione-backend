import { useEffect, useState } from "react";
import { Link, useParams, useLocation } from "react-router-dom";
import { sb } from "../lib/supabase";

interface Lead {
  id: string; kind: string; name: string; email: string; phone: string | null;
  subject: string | null; message: string; status: string; notes: string | null;
  attachments: any; created_at: string; product_id: string | null;
  gdpr_consent: boolean; gdpr_consent_at: string;
  // Consent register (0009 + 0023)
  marketing_consent: boolean; marketing_consent_at: string | null;
  gdpr_consent_version: number | null; source: string | null;
  ip_hash: string | null; user_agent_hash: string | null;
  // DB-driven contact forms (0013)
  category: string | null; vat_id: string | null; company: string | null;
  contacted: boolean; contacted_at: string | null; contact_form_id: string | null;
  products: { slug: string; title: string } | null;
  contact_forms: { name: string } | null;
}

const STATUSES = ["new", "in_progress", "closed", "spam"] as const;
const STATUS_LABEL: Record<string, string> = {
  new: "Nuovo", in_progress: "In lavorazione", closed: "Chiuso", spam: "Spam",
};

export default function LeadDetail() {
  const { id } = useParams();
  // Stesso componente per /leads/:id e /candidatures/:id → back-link/titolo dal path.
  const isCand = useLocation().pathname.startsWith("/candidatures");
  const [lead, setLead] = useState<Lead | null>(null);
  const [notes, setNotes] = useState("");
  const [status, setStatus] = useState<string>("new");
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    const { data, error } = await sb.from("leads")
      .select("*, products(slug, title), contact_forms(name)").eq("id", id!).single();
    if (error) { setError(error.message); return; }
    setLead(data as unknown as Lead);
    setNotes(data.notes || "");
    setStatus(data.status);
  }
  useEffect(() => { load(); /* eslint-disable-next-line */ }, [id]);

  // "Contattato" (COMUNICAZIONE) — set via the lead_set_contacted RPC so
  // contacted_at + contacted_by (auth.uid()) are stamped authoritatively
  // server-side, never spoofable from a raw client PATCH.
  async function setContacted(value: boolean) {
    const { error } = await sb.rpc("lead_set_contacted", { p_lead_id: id!, p_contacted: value });
    if (error) { setError(error.message); return; }
    load();
  }

  // CV (candidature): il bucket `candidature-cv` è privato → signed URL temporaneo
  // (la policy storage SELECT ammette solo admin autenticati). submit-lead carica
  // il CV qui (upload server-mediato via service_role, 0042) — bucket allineato al
  // contratto recruitment del template (1.71.0). Scarichiamo dallo stesso bucket.
  async function downloadCv(path: string) {
    const { data, error } = await sb.storage.from("candidature-cv").createSignedUrl(path, 60);
    if (error || !data?.signedUrl) { setError(error?.message || "Impossibile generare il link al CV."); return; }
    window.open(data.signedUrl, "_blank", "noopener");
  }

  async function save() {
    setSaving(true); setError(null);
    const { error } = await sb.from("leads").update({ status, notes: notes || null }).eq("id", id!);
    setSaving(false);
    if (error) setError(error.message);
    else { setSavedAt(new Date()); load(); }
  }

  if (!lead && !error) return <div className="muted">Caricamento…</div>;
  if (error) return <div className="notice notice--err">{error}</div>;
  if (!lead) return null;

  return (
    <>
      <div className="page-head">
        <div>
          <Link to={isCand ? "/candidatures" : "/leads"} className="muted" style={{ fontSize: 13 }}>← {isCand ? "Tutte le candidature" : "Tutti i lead"}</Link>
          <h1 style={{ marginTop: 4 }}>{lead.name}</h1>
          <p className="sub"><a href={`mailto:${lead.email}`}>{lead.email}</a>{lead.phone && <> · {lead.phone}</>}</p>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 320px", gap: 20 }}>
        <div>
          <div className="card">
            <h3 style={{ margin: "0 0 12px" }}>Messaggio</h3>
            <div style={{ whiteSpace: "pre-wrap", fontSize: 15, lineHeight: 1.55 }}>{lead.message}</div>
          </div>

          {Array.isArray(lead.attachments) && lead.attachments.length > 0 && (
            <div className="card">
              <h3 style={{ margin: "0 0 12px" }}>Dettagli aggiuntivi</h3>
              {lead.attachments.map((a: any, i: number) => (
                <div key={i} style={{ fontSize: 14, marginBottom: 6 }}>
                  {a.kind === "cv" ? (
                    <button type="button" className="ghost" onClick={() => downloadCv(a.path)}>
                      📎 Scarica CV{a.name ? ` — ${a.name}` : ""}
                    </button>
                  ) : a.kind === "meta" ? (
                    <div className="muted">
                      Marca: <b style={{ color: "var(--ink)" }}>{a.marca || "—"}</b> · Modello: <b style={{ color: "var(--ink)" }}>{a.modello || "—"}</b> · Anno: <b style={{ color: "var(--ink)" }}>{a.anno || "—"}</b> · Codice: <b style={{ color: "var(--ink)" }}>{a.codice || "—"}</b>
                    </div>
                  ) : (
                    <pre style={{ fontSize: 12, background: "var(--surface)", padding: 8, borderRadius: 6, overflow: "auto" }}>{JSON.stringify(a, null, 2)}</pre>
                  )}
                </div>
              ))}
            </div>
          )}

          <div className="card">
            <h3 style={{ margin: "0 0 12px" }}>Note interne</h3>
            <textarea rows={5} value={notes} onChange={e => setNotes(e.target.value)} placeholder="Annotazioni interne — visibili solo agli admin." />
          </div>
        </div>

        <aside>
          <div className="card">
            <h3 style={{ margin: "0 0 12px" }}>Workflow</h3>
            <label>Stato</label>
            <select value={status} onChange={e => setStatus(e.target.value)}>
              {STATUSES.map(s => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
            </select>
            <button className="primary" style={{ width: "100%", marginTop: 16 }} onClick={save} disabled={saving}>
              {saving ? "Salvataggio…" : "Salva"}
            </button>
            {savedAt && <div className="muted" style={{ fontSize: 12, marginTop: 8 }}>Salvato {savedAt.toLocaleTimeString("it-IT")}</div>}

            <div style={{ marginTop: 16, paddingTop: 16, borderTop: "1px solid var(--border, #eee)" }}>
              <label style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 0, textTransform: "none", letterSpacing: 0, color: "var(--ink)", fontSize: 14, fontWeight: 400 }}>
                <input type="checkbox" checked={lead.contacted} onChange={e => setContacted(e.target.checked)} style={{ width: "auto" }} />
                Contattato
              </label>
              {lead.contacted && lead.contacted_at &&
                <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>Contattato il {new Date(lead.contacted_at).toLocaleString("it-IT")}</div>}
            </div>
          </div>

          <div className="card">
            <h3 style={{ margin: "0 0 12px" }}>Metadati</h3>
            <div style={{ fontSize: 13, lineHeight: 1.7 }}>
              <div><span className="muted">Tipo:</span> {lead.kind}</div>
              {lead.contact_forms && <div><span className="muted">Form:</span> {lead.contact_forms.name}</div>}
              {lead.category && <div><span className="muted">Tipologia:</span> <b>{lead.category}</b></div>}
              {lead.subject && <div><span className="muted">Oggetto:</span> {lead.subject}</div>}
              {lead.company && <div><span className="muted">Azienda:</span> {lead.company}</div>}
              {lead.vat_id && <div><span className="muted">P.IVA:</span> {lead.vat_id}</div>}
              {lead.products && <div><span className="muted">Prodotto:</span> <b>{lead.products.title}</b></div>}
              <div><span className="muted">Ricevuto:</span> {new Date(lead.created_at).toLocaleString("it-IT")}</div>
              <div><span className="muted">GDPR consenso:</span> {lead.gdpr_consent ? "✓" : "✗"} {lead.gdpr_consent_at && <span className="muted">({new Date(lead.gdpr_consent_at).toLocaleString("it-IT")})</span>}{lead.gdpr_consent_version != null && <span className="muted"> · privacy v{lead.gdpr_consent_version}</span>}</div>
              <div><span className="muted">Consenso marketing:</span> {lead.marketing_consent ? "✓" : "✗"} {lead.marketing_consent_at && <span className="muted">({new Date(lead.marketing_consent_at).toLocaleString("it-IT")})</span>}</div>
              {lead.source && <div><span className="muted">Provenienza:</span> {lead.source}</div>}
              {lead.ip_hash && <div><span className="muted">IP hash:</span> <code style={{ fontSize: 11 }}>{lead.ip_hash.slice(0, 16)}…</code></div>}
            </div>
          </div>
        </aside>
      </div>
    </>
  );
}
