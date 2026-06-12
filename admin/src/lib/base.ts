// Runtime base-path derivation for the admin SPA.
//
// WHY runtime (not Vite `base` / build-time): the SAME built dist/ is served at
// TWO different path prefixes during a site's life:
//   - staging:    https://<STAGING_DOMAIN>/<slug>/admin/...  -> basename "/<slug>/admin"
//   - production: https://<clientdomain>/admin/...           -> basename "/admin"
// Deriving the basename from window.location at load time means the cutover
// (staging -> client domain, after payment) is a pure nginx switch with ZERO
// rebuild — staging and production are byte-identical artifacts.
// Vite `base: "./"` already makes the ASSET urls relative; this module handles
// the React Router history basename + the magic-link redirect, which Vite cannot.

/**
 * Path prefix the admin SPA is mounted under, ending at "/admin" (no trailing
 * slash). The regex requires "/admin" to be a full path segment (followed by
 * "/" or end-of-path), so "/acme/administrator" does NOT false-match.
 *   "/acme/admin/leads" -> "/acme/admin"   (staging deep link)
 *   "/admin/"           -> "/admin"        (production)
 *   "/admin"            -> "/admin"
 * Fallback when no "/admin" segment is present: "/admin" (safe default — the
 * admin app is only ever served under some ".../admin" path).
 */
export const ADMIN_BASENAME: string = (() => {
  const m = window.location.pathname.match(/^(.*\/admin)(?:\/|$)/);
  return m ? m[1] : "/admin";
})();

/**
 * Absolute URL Supabase must redirect the magic link back to: the admin index
 * under the CURRENT mount. This exact URL MUST be in the Supabase Auth
 * "Redirect URLs" allowlist for the current environment — the staging URL is
 * added at staging deploy (backend_sites-master Fase 10), the production URL at
 * cutover (<slug>-master Playbook 5). If it is missing, the magic link bounces.
 *   staging:    https://<STAGING_DOMAIN>/acme/admin/
 *   production: https://clientdomain.it/admin/
 */
export const ADMIN_REDIRECT_URL: string =
  window.location.origin + ADMIN_BASENAME + "/";

/**
 * Path prefix the PUBLIC SITE is mounted under (the admin basename minus the
 * trailing "/admin" segment). Used to fold a full same-origin URL an editor may
 * paste back to a root-relative, cutover-proof path (see normalizeHref in
 * PageEditor).
 *   staging:    "/agriravagnolo/admin" -> "/agriravagnolo"
 *   production: "/admin"               -> "/"   (site is at the domain root)
 */
export const SITE_BASE: string = ADMIN_BASENAME.replace(/\/admin$/, "") || "/";
