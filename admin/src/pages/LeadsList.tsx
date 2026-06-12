import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { sb } from "../lib/supabase";
import { getRecruitmentFormIds } from "../lib/recruitment";

interface Lead {
  id: string; kind: string; name: string; email: string; phone: string | null;
  subject: string | null; status: string; created_at: string;
  product_id: string | null;
  category: string | null; contacted: boolean;
  products: { slug: string; title: string } | null;
}

const STATUSES = ["new", "in_progress", "closed", "spam"] as const;
const KINDS    = ["contatto", "ricambio", "prodotto_info", "prodotto_prova"] as const;

const KIND_LABEL: Record<string, string> = {
  contatto: "Contatto", ricambio: "Ricambio",
  prodotto_info: "Info prodotto", prodotto_prova: "Prova prodotto",
};
const STATUS_LABEL: Record<string, string> = {
  new: "Nuovo", in_progress: "In lavorazione", closed: "Chiuso", spam: "Spam",
};

export default function LeadsList() {
  const [leads, setLeads] = useState<Lead[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [kindFilter, setKindFilter]     = useState<string>("");

  useEffect(() => {
    let cancelled = false;
    // Le candidature (lead dei form is_recruitment) vivono in /candidatures →
    // qui le escludiamo. I lead senza contact_form_id (NULL) restano in Lead.
    getRecruitmentFormIds().then(recruitIds => {
      if (cancelled) return;
      let q = sb.from("leads")
        .select("id, kind, name, email, phone, subject, status, created_at, product_id, category, contacted, products(slug, title)")
        .order("created_at", { ascending: false })
        .limit(200);
      if (statusFilter) q = q.eq("status", statusFilter);
      if (kindFilter)   q = q.eq("kind", kindFilter);
      if (recruitIds.length) q = q.or(`contact_form_id.is.null,contact_form_id.not.in.(${recruitIds.join(",")})`);
      q.then(({ data, error }) => {
        if (cancelled) return;
        if (error) setError(error.message);
        else setLeads((data ?? []) as unknown as Lead[]);
      });
    });
    return () => { cancelled = true; };
  }, [statusFilter, kindFilter]);

  const counts = useMemo(() => {
    if (!leads) return null;
    const c = { total: leads.length, ...Object.fromEntries(STATUSES.map(s => [s, 0])) } as Record<string, number>;
    leads.forEach(l => { c[l.status] = (c[l.status] || 0) + 1; });
    return c;
  }, [leads]);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Lead</h1>
          <p className="sub">Richieste arrivate dai form del sito.</p>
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
          <div>
            <label>Tipo</label>
            <select value={kindFilter} onChange={e => setKindFilter(e.target.value)}>
              <option value="">Tutti</option>
              {KINDS.map(k => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
            </select>
          </div>
          {counts && (
            <div className="spacer" style={{ textAlign: "right", fontSize: 13, color: "var(--muted)" }}>
              {counts.total} totali · <span style={{ color: "var(--green)" }}>{counts.new || 0} nuovi</span>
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
              <th>Tipo</th>
              <th>Nome</th>
              <th>Email</th>
              <th>Argomento / Prodotto</th>
              <th>Stato</th>
              <th>Contattato</th>
              <th>Data</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {leads === null && <tr><td colSpan={9} style={{ textAlign: "center", padding: 32 }} className="muted">Caricamento…</td></tr>}
            {leads?.length === 0 && <tr><td colSpan={9} style={{ textAlign: "center", padding: 32 }} className="muted">Nessun lead con questi filtri.</td></tr>}
            {leads?.map(l => (
              <tr key={l.id}>
                <td><span className={`dot dot--${l.status}`} /></td>
                <td>{KIND_LABEL[l.kind] ?? l.kind}</td>
                <td><b>{l.name}</b></td>
                <td><a href={`mailto:${l.email}`}>{l.email}</a></td>
                <td>{l.category ?? l.products?.title ?? l.subject ?? "—"}</td>
                <td>{STATUS_LABEL[l.status]}</td>
                <td>{l.contacted ? "✓" : <span className="muted">—</span>}</td>
                <td className="muted">{new Date(l.created_at).toLocaleString("it-IT", { dateStyle: "short", timeStyle: "short" })}</td>
                <td className="actions"><Link to={`/leads/${l.id}`}>Dettaglio →</Link></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
