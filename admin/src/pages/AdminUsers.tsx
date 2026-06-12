import { useEffect, useState } from "react";
import { sb } from "../lib/supabase";
import { createAdminUser, resetAdminPassword } from "../lib/adminUsers";

// Mirrors public.admin_users_list() (migration 0014): the joined
// admin_allowlist ⟕ admins ⟕ auth.users view. Role/allowlist writes go through
// the admin_invite / admin_set_role / admin_revoke RPCs; password operations
// (create user / reset) go through the admin-users edge function (service_role
// server-side, gated on is_super) — never raw table writes.
interface AdminUserRow {
  email: string;
  role: "admin" | "editor";
  status: "attivo" | "invitato";
  invited_at: string | null;
  joined_at: string | null;
  last_sign_in_at: string | null;
}

const ROLE_LABEL: Record<string, string> = { admin: "Amministratore", editor: "Editor" };

function fmt(ts: string | null): string {
  return ts ? new Date(ts).toLocaleString("it-IT", { dateStyle: "short", timeStyle: "short" }) : "—";
}

// `embedded`: when rendered inside AdminUsersArea (tab shell), the area owns the
// page-head/h1, so we suppress this component's own header to avoid a double title.
export default function AdminUsers({ embedded = false }: { embedded?: boolean }) {
  const [rows, setRows] = useState<AdminUserRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [newEmail, setNewEmail] = useState("");
  const [newRole, setNewRole] = useState<"admin" | "editor">("editor");

  // The one-time password reveal. Set after a create/reset; cleared by the user.
  const [credential, setCredential] = useState<{ email: string; password: string; verb: string } | null>(null);
  const [copied, setCopied] = useState(false);

  async function load() {
    const { data, error } = await sb.rpc("admin_users_list");
    if (error) setError(error.message);
    else { setError(null); setRows((data ?? []) as AdminUserRow[]); }
  }
  useEffect(() => { load(); }, []);

  // Wrap an RPC call: surface its error message (e.g. the anti-lockout guard) in
  // the page notice rather than a raw alert, then reload.
  async function run(fn: () => PromiseLike<{ error: { message: string } | null }>) {
    setBusy(true); setError(null);
    const { error } = await fn();
    setBusy(false);
    if (error) { setError(error.message); return false; }
    await load();
    return true;
  }

  // Wrap an edge-function call that returns a one-time password.
  async function reveal(verb: string, email: string, fn: () => Promise<{ password: string }>) {
    setBusy(true); setError(null); setCredential(null); setCopied(false);
    try {
      const { password } = await fn();
      setCredential({ email, password, verb });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  function createUser() {
    const email = newEmail.trim().toLowerCase();
    if (!email) { setError("Inserisci un'email."); return; }
    reveal("creato", email, () => createAdminUser(email, newRole)).then(() => {
      setNewEmail(""); setNewRole("editor");
    });
  }

  function resetPassword(email: string) {
    if (!confirm(`Generare una NUOVA password per ${email}? La password attuale smetterà di funzionare.`)) return;
    reveal("aggiornato", email, () => resetAdminPassword(email));
  }

  function createAccess(email: string, role: "admin" | "editor") {
    reveal("creato", email, () => createAdminUser(email, role));
  }

  function setRole(email: string, role: "admin" | "editor") {
    return run(() => sb.rpc("admin_set_role", { p_email: email, p_role: role }));
  }

  function revoke(email: string) {
    if (!confirm(`Revocare l'accesso a ${email}? L'utente perderà immediatamente l'accesso all'admin.`)) return;
    run(() => sb.rpc("admin_revoke", { p_email: email }));
  }

  async function copyPw() {
    if (!credential) return;
    try { await navigator.clipboard.writeText(credential.password); setCopied(true); }
    catch { /* clipboard blocked — user can select manually */ }
  }

  return (
    <>
      {!embedded && (
        <div className="page-head">
          <div>
            <h1>Utenti</h1>
            <p className="sub">Chi può accedere all'area amministrativa. Gli <b>editor</b> gestiscono i contenuti; solo gli <b>amministratori</b> vedono questa sezione e il registro attività.</p>
          </div>
        </div>
      )}

      {error && <div className="notice notice--err" style={{ marginBottom: 16 }}>{error}</div>}

      {/* One-time password reveal — the ONLY moment this value is visible. */}
      {credential && (
        <div className="card" style={{ marginBottom: 16, borderLeft: "4px solid var(--c-green, #205C16)" }}>
          <div className="row" style={{ justifyContent: "space-between", marginBottom: 8 }}>
            <h3 style={{ margin: 0 }}>Password {credential.verb} per {credential.email}</h3>
            <button type="button" className="linklike" onClick={() => setCredential(null)} style={{ cursor: "pointer" }}>Ho copiato, chiudi ✕</button>
          </div>
          <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>
            ⚠️ Copiala e inviala all'utente <b>ora</b>: per sicurezza non sarà più visibile. Se la perdi, rigenerala con “Resetta password”.
          </p>
          <div className="row" style={{ gap: 8, alignItems: "center" }}>
            <code style={{ fontSize: 18, background: "#f3f3f3", padding: "10px 14px", borderRadius: 6, letterSpacing: 1, userSelect: "all" }}>
              {credential.password}
            </code>
            <button className="primary" onClick={copyPw}>{copied ? "Copiata ✓" : "Copia"}</button>
          </div>
        </div>
      )}

      <div className="card" style={{ marginBottom: 16 }}>
        <div className="row" style={{ justifyContent: "space-between", marginBottom: 12 }}>
          <h3 style={{ margin: 0 }}>Crea utente</h3>
        </div>
        <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>
          Viene creato un accesso con una password generata, mostrata <b>una sola volta</b>. Comunicala all'utente: accederà subito con email e password (nessuna email automatica).
        </p>
        <div className="form-grid">
          <div>
            <label>Email</label>
            <input type="email" value={newEmail} placeholder="nome@esempio.it"
              onChange={e => setNewEmail(e.target.value)} />
          </div>
          <div>
            <label>Ruolo</label>
            <select value={newRole} onChange={e => setNewRole(e.target.value as "admin" | "editor")}>
              <option value="editor">Editor (solo contenuti)</option>
              <option value="admin">Amministratore (tutto + utenti/attività)</option>
            </select>
          </div>
        </div>
        <div className="form-actions">
          <button className="primary" onClick={createUser} disabled={busy}>Crea utente</button>
        </div>
      </div>

      <div className="card" style={{ padding: 0 }}>
        <table className="table">
          <thead>
            <tr>
              <th>Email</th>
              <th>Ruolo</th>
              <th>Stato</th>
              <th>Ultimo accesso</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {rows === null && <tr><td colSpan={5} style={{ textAlign: "center", padding: 32 }} className="muted">Caricamento…</td></tr>}
            {rows?.length === 0 && <tr><td colSpan={5} style={{ textAlign: "center", padding: 32 }} className="muted">Nessun utente.</td></tr>}
            {rows?.map(r => (
              <tr key={r.email}>
                <td><b>{r.email}</b></td>
                <td>
                  <span className={"badge " + (r.role === "admin" ? "badge--green" : "badge--gray")}>
                    {ROLE_LABEL[r.role] ?? r.role}
                  </span>
                </td>
                <td>
                  <span className={"badge " + (r.status === "attivo" ? "badge--green" : "badge--yellow")}>
                    {r.status}
                  </span>
                </td>
                <td className="muted">{fmt(r.last_sign_in_at)}</td>
                <td className="actions">
                  {r.status === "attivo"
                    ? <button type="button" className="linklike" onClick={() => !busy && resetPassword(r.email)}>Resetta password</button>
                    : <button type="button" className="linklike" onClick={() => !busy && createAccess(r.email, r.role)}>Crea accesso</button>}
                  {" · "}
                  {r.role === "admin"
                    ? <button type="button" className="linklike" onClick={() => !busy && setRole(r.email, "editor")}>Rendi editor</button>
                    : <button type="button" className="linklike" onClick={() => !busy && setRole(r.email, "admin")}>Rendi admin</button>}
                  {" · "}
                  <button type="button" className="linklike danger" onClick={() => !busy && revoke(r.email)} style={{ color: "var(--danger)" }}>Revoca</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
