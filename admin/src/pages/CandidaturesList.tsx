import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { sb } from "../lib/supabase";
import { getRecruitmentFormIds } from "../lib/recruitment";

// Candidature = lead provenienti dai form is_recruitment (lavora-con-noi).
// Stessa shape di LeadsList ma filtrata per contact_form_id; il dettaglio riusa
// LeadDetail su /candidatures/:id.
interface Lead {
  id: string; name: string; email: string; phone: string | null;
  subject: string | null; status: string; created_at: string; contacted: boolean;
}

const STATUSES = ["new", "in_progress", "closed", "spam"] as const;
const STATUS_LABEL: Record<string, string> = {
  new: "Nuova", in_progress: "In lavorazione", closed: "Chiusa", spam: "Spam",
};

export default function CandidaturesList() {
  const [leads, setLeads] = useState<Lead[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>("");

  useEffect(() => {
    let cancelled = false;
    getRecruitmentFormIds().then(ids => {
      if (cancelled) return;
      if (!ids.length) { setLeads([]); return; }
      let q = sb.from("leads")
        .select("id, name, email, phone, subject, status, created_at, contacted")
        .in("contact_form_id", ids)
        .order("created_at", { ascending: false })
        .limit(200);
      if (statusFilter) q = q.eq("status", statusFilter);
      q.then(({ data, error }) => {
        if (cancelled) return;
        if (error) setError(error.message);
        else setLeads((data ?? []) as unknown as Lead[]);
      });
    });
    return () => { cancelled = true; };
  }, [statusFilter]);

  const counts = useMemo(() => {
    if (!leads) return null;
    const c = { total: leads.length, new: 0, in_progress: 0 } as Record<string, number>;
    leads.forEach(l => { if (l.status === "new") c.new++; if (l.status === "in_progress") c.in_progress++; });
    return c;
  }, [leads]);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Candidature</h1>
          <p className="sub">Candidature ricevute dal modulo «Lavora con noi» (con CV allegato).</p>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <div className="row" style={{ gap: 16, flexWrap: "wrap" }}>
          <div>
            <label>Stato</label>
            <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
              <option value="">Tutti</option>
              {STATUSES.map(s => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
            </select>
          </div>
          {counts && (
            <div className="spacer" style={{ textAlign: "right", fontSize: 13, color: "var(--muted)" }}>
              {counts.total} totali · <span style={{ color: "var(--green)" }}>{counts.new || 0} nuove</span>
              {(counts.in_progress || 0) > 0 && <> · {counts.in_progress} in lavorazione</>}
            </div>
          )}
        </div>
      </div>

      {error && <div className="notice notice--err">{error}</div>}

      <div className="card" style={{ padding: 0 }}>
        <table className="table">
          <thead>
            <tr>
              <th style={{ width: 30 }}></th>
              <th>Nome</th>
              <th>Email</th>
              <th>Telefono</th>
              <th>Stato</th>
              <th>Contattato</th>
              <th>Data</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {leads === null && <tr><td colSpan={8} style={{ textAlign: "center", padding: 32 }} className="muted">Caricamento…</td></tr>}
            {leads?.length === 0 && <tr><td colSpan={8} style={{ textAlign: "center", padding: 32 }} className="muted">Nessuna candidatura con questi filtri.</td></tr>}
            {leads?.map(l => (
              <tr key={l.id}>
                <td><span className={`dot dot--${l.status}`} /></td>
                <td><b>{l.name}</b></td>
                <td><a href={`mailto:${l.email}`}>{l.email}</a></td>
                <td>{l.phone || <span className="muted">—</span>}</td>
                <td>{STATUS_LABEL[l.status]}</td>
                <td>{l.contacted ? "✓" : <span className="muted">—</span>}</td>
                <td className="muted">{new Date(l.created_at).toLocaleString("it-IT", { dateStyle: "short", timeStyle: "short" })}</td>
                <td className="actions"><Link to={`/candidatures/${l.id}`}>Dettaglio →</Link></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
