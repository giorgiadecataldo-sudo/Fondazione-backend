import { sb } from "./supabase";

// Client for the `admin-users` edge function (service_role server-side, gated on
// is_super). Both calls return a freshly generated password in PLAINTEXT exactly
// once — the caller must display it for copy and never re-fetches it.

const ERR_IT: Record<string, string> = {
  not_super:       "Solo gli amministratori possono gestire le password.",
  unauthenticated: "Sessione scaduta, rientra.",
  invalid_email:   "Email non valida.",
  email_exists:    "Esiste già un utente con questa email.",
  user_not_found:  "Utente non trovato (deve aver già effettuato almeno un accesso).",
  create_failed:   "Creazione utente fallita.",
  update_failed:   "Reset password fallito.",
  allowlist_failed:"Errore nell'allowlist.",
  lookup_failed:   "Errore nella ricerca utente.",
  invalid_body:    "Richiesta non valida.",
  unknown_action:  "Azione non riconosciuta.",
};

async function call(body: Record<string, unknown>): Promise<{ password: string }> {
  const { data, error } = await sb.functions.invoke("admin-users", { body });
  // functions.invoke surfaces non-2xx as `error`, but the JSON {error} body is
  // still in data — prefer our coded message when present.
  const code = (data as { error?: string })?.error;
  if (code) throw new Error(ERR_IT[code] ?? code);
  if (error) throw new Error(error.message || "Errore");
  const pw = (data as { password?: string })?.password;
  if (!pw) throw new Error("Risposta inattesa dal server.");
  return { password: pw };
}

/** Create a new admin/editor with a generated password. Returns it (show once). */
export function createAdminUser(email: string, role: "admin" | "editor") {
  return call({ action: "create", email: email.trim().toLowerCase(), role });
}

/** Reset an existing user's password to a fresh generated one. Returns it (show once). */
export function resetAdminPassword(email: string) {
  return call({ action: "set_password", email: email.trim().toLowerCase() });
}
