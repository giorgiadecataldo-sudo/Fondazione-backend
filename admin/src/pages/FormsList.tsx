import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { sb } from "../lib/supabase";
import { useToast } from "../lib/toast";

interface Row {
  id: string;
  slug: string;
  name: string;
  enabled: boolean;
  placements: string[];
  sort_order: number;
  // 1:1 embed on contact_form_routing.contact_form_id → contact_forms.id.
  // Admin-only table (RLS); anon never sees the recipient.
  contact_form_routing: { recipient_email: string } | null;
}

export default function FormsList() {
  const toast = useToast();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    const { data, error } = await sb
      .from("contact_forms")
      .select("id, slug, name, enabled, placements, sort_order, contact_form_routing(recipient_email)")
      // I form di reclutamento (is_recruitment) si gestiscono in "Lavora con noi", non qui.
      .eq("is_recruitment", false)
      .order("name", { ascending: true });
    if (error) setError(error.message);
    else setRows((data ?? []) as unknown as Row[]);
  }
  useEffect(() => { load(); /* eslint-disable-next-line */ }, []);

  async function toggleEnabled(id: string, enabled: boolean) {
    const { error } = await sb.from("contact_forms").update({ enabled }).eq("id", id);
    if (error) toast.error(error.message); else load();
  }
  async function remove(id: string, name: string) {
    if (!confirm(`Eliminare il form "${name}"? L'azione non può essere annullata. I lead già ricevuti restano (il riferimento al form si azzera).`)) return;
    // contact_form_routing cascades; leads.contact_form_id → set null.
    const { error } = await sb.from("contact_forms").delete().eq("id", id);
    if (error) toast.error(error.message); else load();
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Form di contatto</h1>
          <p className="sub">Moduli del sito: campi, email di destinazione, risposta automatica e posizionamento.</p>
        </div>
        <Link to="/forms/new"><button className="primary">+ Nuovo form</button></Link>
      </div>

      {error && <div className="notice notice--err">{error}</div>}

      <div className="card" style={{ padding: 0 }}>
        <table className="table">
          <thead>
            <tr>
              <th>Nome</th>
              <th>Email destinazione</th>
              <th>Posizionamento</th>
              <th>Attivo</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {rows === null && <tr><td colSpan={5} style={{ textAlign: "center", padding: 32 }} className="muted">Caricamento…</td></tr>}
            {rows?.length === 0 && <tr><td colSpan={5} style={{ textAlign: "center", padding: 32 }} className="muted">Nessun form. Creane uno.</td></tr>}
            {rows?.map(r => (
              <tr key={r.id}>
                <td>
                  <b>{r.name}</b>
                  <div className="muted" style={{ fontSize: 12 }}>/{r.slug}</div>
                </td>
                <td>{r.contact_form_routing?.recipient_email
                  ? <a href={`mailto:${r.contact_form_routing.recipient_email}`}>{r.contact_form_routing.recipient_email}</a>
                  : <span className="muted">— da impostare</span>}</td>
                <td>
                  {r.placements?.length
                    ? r.placements.map(p => <span key={p} className="badge badge--gray" style={{ marginRight: 4 }}>{p}</span>)
                    : <span className="muted">non posizionato</span>}
                </td>
                <td>
                  <label style={{ display: "inline-flex", margin: 0, gap: 6 }}>
                    <input type="checkbox" checked={r.enabled} onChange={e => toggleEnabled(r.id, e.target.checked)} style={{ width: "auto" }} />
                  </label>
                </td>
                <td className="actions">
                  <Link to={`/forms/${r.id}`}>Modifica</Link>
                  {" · "}
                  <button type="button" className="linklike danger" onClick={() => remove(r.id, r.name)} style={{ color: "var(--danger)" }}>Elimina</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
