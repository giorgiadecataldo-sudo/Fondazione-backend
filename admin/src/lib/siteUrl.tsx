import { useEffect, useState } from "react";
import { sb } from "./supabase";

// Base URL pubblica del sito, usata dai link "Vedi sul sito" degli editor.
//
// I link devono puntare a DOVE il sito gira davvero ADESSO. In staging il sito
// sta su un path sotto un host diverso dal dominio canonico di produzione
// salvato in `site_settings.site_url` (che resta il dominio di produzione perché
// alimenta canonical / JSON-LD / sitemap, cioè la SEO). Per questo l'override
// `VITE_SITE_URL` (bakato a build-time) ha la precedenza; al cutover in
// produzione lo si rimuove e il link torna a seguire `site_settings.site_url`.
//
// Risolta UNA volta per sessione e condivisa fra tutti gli editor (cache a
// livello di modulo): evita di rinterrogare `site_settings` ad ogni form.

let cached: string | null = null;
let inflight: Promise<string> | null = null;

function trim(u: string): string {
  return u.trim().replace(/\/+$/, "");
}

function resolveBase(): Promise<string> {
  if (cached != null) return Promise.resolve(cached);
  const env = (import.meta.env.VITE_SITE_URL as string | undefined)?.trim();
  if (env) { cached = trim(env); return Promise.resolve(cached); }
  if (inflight) return inflight;
  // supabase-js restituisce un thenable (no .catch): lo avvolgo in una Promise
  // nativa e gestisco l'errore col secondo argomento di .then.
  inflight = Promise.resolve(
    sb.from("site_settings").select("site_url").eq("id", 1).maybeSingle()
  ).then(
    ({ data }: any) => (cached = trim(data?.site_url ?? "")),
    () => (cached = ""),
  );
  return inflight;
}

/** Base URL pubblica del sito (senza slash finale), o "" finché non risolta. */
export function useSiteUrl(): string {
  const [url, setUrl] = useState<string>(cached ?? "");
  useEffect(() => {
    let on = true;
    resolveBase().then(u => { if (on) setUrl(u); });
    return () => { on = false; };
  }, []);
  return url;
}

/**
 * Link uniforme "Vedi sul sito ↗" verso la pagina pubblica dell'entità.
 * `path` è ROOT-relative (es. "/news/foo/"); `base` viene da useSiteUrl().
 * In modalità traduzione (`locale` ≠ `defaultCode`) il link punta al sottoalbero
 * della lingua (`/en/news/foo/`), così l'editor verifica la copia che sta
 * traducendo invece della home italiana.
 * Ritorna null finché manca la base o il path (es. entità non pubblicata).
 */
export function ViewOnSite(
  { base, path, locale, defaultCode }:
  { base: string; path: string | null; locale?: string; defaultCode?: string },
) {
  if (!base || !path) return null;
  const prefix = locale && defaultCode && locale !== defaultCode ? `/${locale}` : "";
  return (
    <a
      href={`${base}${prefix}${path}`}
      target="_blank"
      rel="noopener"
      className="ghost"
      style={{ alignSelf: "flex-start", whiteSpace: "nowrap" }}
    >
      Vedi sul sito ↗
    </a>
  );
}
