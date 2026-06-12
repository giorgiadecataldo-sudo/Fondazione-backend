import { useEffect, useState, type FormEvent } from "react";
import { Navigate } from "react-router-dom";
import { sb } from "../lib/supabase";
import { useAuth } from "../lib/auth";

// Auth flow (password-based; users are created by an admin via the "Utenti"
// area — no self-signup, no magic link):
//   1. User enters email + password → signInWithPassword creates the session
//   2. If the user has enrolled a TOTP factor, getAuthenticatorAssuranceLevel
//      returns nextLevel="aal2" → we show the 6-digit code prompt before
//      letting them through
//   3. After verifying TOTP, session is upgraded to AAL2 and they enter
//
// TOTP enrolment is done from each admin's first session ("Sicurezza" panel in
// SiteSettings — see docs/2fa-setup.md). Password resets are admin-driven from
// the "Utenti" area (no email involved).

export default function Login() {
  const { session } = useAuth();
  const [email, setEmail]       = useState("");
  const [password, setPassword] = useState("");
  const [error, setError]       = useState<string | null>(null);
  const [loading, setLoading]   = useState(false);

  // 2FA challenge state (only shown if AAL1 session exists but AAL2 required)
  const [aal, setAal]               = useState<{ current: string; next: string } | null>(null);
  const [factorId, setFactorId]     = useState<string | null>(null);
  const [code, setCode]             = useState("");
  const [verifying, setVerifying]   = useState(false);

  useEffect(() => {
    if (!session) { setAal(null); return; }
    sb.auth.mfa.getAuthenticatorAssuranceLevel().then(({ data }) => {
      if (data) setAal({ current: data.currentLevel ?? "aal1", next: data.nextLevel ?? "aal1" });
    });
    sb.auth.mfa.listFactors().then(({ data }) => {
      const totp = data?.totp?.[0];
      if (totp) setFactorId(totp.id);
    });
  }, [session]);

  // No session → enter email + password
  if (!session) {
    async function onSubmit(e: FormEvent) {
      e.preventDefault();
      setError(null); setLoading(true);
      const { error } = await sb.auth.signInWithPassword({ email, password });
      setLoading(false);
      if (error) {
        setError(/invalid login credentials/i.test(error.message)
          ? "Email o password non corretti."
          : error.message);
      }
      // On success the auth state change updates `session` and this component
      // re-renders into the MFA check / Navigate below.
    }

    return (
      <div className="login">
        <div className="login__card">
          <div className="login__brand">Admin</div>
          <p className="login__sub">Accedi con la tua email e password. Le credenziali sono fornite da un amministratore.</p>
          <form onSubmit={onSubmit}>
            <label>Email</label>
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="tuanome@example.com" autoFocus autoComplete="username" />
            <label style={{ marginTop: 12 }}>Password</label>
            <input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
            {error && <div className="notice notice--err" style={{ marginTop: 12 }}>{error}</div>}
            <button type="submit" className="primary" style={{ width: "100%", marginTop: 16 }} disabled={loading}>
              {loading ? "Accesso…" : "Accedi"}
            </button>
          </form>
          <p className="muted" style={{ fontSize: 12, marginTop: 16, textAlign: "center" }}>
            Password dimenticata? Contatta un amministratore: la reimposterà dall'area Utenti.
          </p>
        </div>
      </div>
    );
  }

  // Session present → check if MFA challenge is needed
  if (aal && aal.next === "aal2" && aal.current === "aal1" && factorId) {
    async function verify(e: FormEvent) {
      e.preventDefault();
      setVerifying(true); setError(null);
      const { data: ch, error: chErr } = await sb.auth.mfa.challenge({ factorId: factorId! });
      if (chErr) { setError(chErr.message); setVerifying(false); return; }
      const { error: vErr } = await sb.auth.mfa.verify({ factorId: factorId!, challengeId: ch.id, code });
      setVerifying(false);
      if (vErr) setError(vErr.message);
      else setAal({ current: "aal2", next: "aal2" }); // forces re-render → Navigate below
    }

    return (
      <div className="login">
        <div className="login__card">
          <div className="login__brand">Verifica 2FA</div>
          <p className="login__sub">Inserisci il codice a 6 cifre dell'app authenticator (Google Authenticator, 1Password, Authy…).</p>
          <form onSubmit={verify}>
            <label>Codice</label>
            <input type="text" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required
                   value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                   autoFocus style={{ fontSize: 24, textAlign: "center", letterSpacing: 4, fontFamily: "monospace" }} />
            {error && <div className="notice notice--err" style={{ marginTop: 12 }}>{error}</div>}
            <button type="submit" className="primary" style={{ width: "100%", marginTop: 16 }} disabled={verifying || code.length !== 6}>
              {verifying ? "Verifica…" : "Verifica"}
            </button>
          </form>
          <p className="muted" style={{ fontSize: 12, marginTop: 16, textAlign: "center" }}>
            Hai perso il dispositivo? Contatta l'amministratore (servono accessi DB).
          </p>
        </div>
      </div>
    );
  }

  // Authenticated and either AAL2 or no TOTP enrolled → enter the app
  return <Navigate to="/" replace />;
}
