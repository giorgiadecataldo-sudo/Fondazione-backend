import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { signOut, useAuth } from "../lib/auth";
import { useLocale } from "../lib/locale";
import { sb } from "../lib/supabase";

// 1.52.0 (P2.6/P2.7a) — config sidebar: brand + enabled_features. Fetch one-shot
// self-contained (no new context). RETRO-COMPATIBILE: una feature è nascosta SOLO
// se esplicitamente false ({} = mostra tutto = comportamento pre-1.52). Il brand
// cade su "Admin" → via l'hardcode "Agri Ravagnolo". Richiede la colonna
// site_settings.enabled_features (migration site-local 0043).
function useSiteConfig() {
  const [cfg, setCfg] = useState<{ name: string; feat: Record<string, boolean> }>(
    { name: "", feat: {} }
  );
  useEffect(() => {
    let alive = true;
    sb.from("site_settings")
      .select("site_name, enabled_features")
      .limit(1)
      .maybeSingle()
      .then(({ data }: any) => {
        if (alive && data)
          setCfg({ name: data.site_name || "", feat: data.enabled_features || {} });
      });
    return () => { alive = false; };
  }, []);
  const on = (k: string) => cfg.feat[k] !== false;
  return { brand: cfg.name || "Admin", on };
}

// Prefissi di rotta con contenuto TRADUCIBILE: solo qui ha senso la LangBar.
// Le pagine di sistema (Utenti, Lead, Media, Impostazioni, Sitemap, Form,
// Cruscotto traduzioni, Audit, Consensi) NON la mostrano (feedback
// collaudo: "eliminare la modifica della lingua da queste pagine").
// NB: /ui-strings resta incluso (il suo pannello richiede di scegliere la lingua).
const TRANSLATABLE_ROUTES = [
  "/pages", "/products", "/news", "/brands", "/taxonomy",
  "/menu", "/footer", "/banners", "/faqs", "/policies", "/ui-strings",
];

// Global language bar (i18n 0028). Hidden on a mono-lingual site. Picking a
// non-default language puts every editor into TRANSLATION MODE (read IT source,
// write content_translations). Managed languages live in Settings
// (Impostazioni → Lingue del sito).
function LangBar() {
  const { locales, current, defaultCode, setCurrent } = useLocale();
  const { pathname } = useLocation();
  if (locales.length < 2) return null;
  if (!TRANSLATABLE_ROUTES.some(r => pathname === r || pathname.startsWith(r + "/"))) return null;
  return (
    <div className="langbar">
      <span className="langbar__label">🌐 Lingua in modifica:</span>
      <div className="langbar__tabs">
        {locales.map(l => (
          <button
            key={l.code}
            className={"langbar__tab" + (l.code === current ? " active" : "")}
            onClick={() => setCurrent(l.code)}
            title={l.is_default ? "Lingua originale (sorgente)" : "Modalità traduzione"}
          >
            {l.label} <span className="langbar__code">{l.code.toUpperCase()}</span>
            {l.code === defaultCode && <span className="langbar__src">originale</span>}
          </button>
        ))}
      </div>
      {current !== defaultCode && (
        <span className="langbar__hint">Stai traducendo. L'originale è mostrato in sola lettura accanto a ogni campo.</span>
      )}
    </div>
  );
}

// Shared NavLink class resolver — was repeated inline on every link.
const linkCls = ({ isActive }: { isActive: boolean }) =>
  "sidebar__link" + (isActive ? " active" : "");

export default function Layout() {
  const { user, isSuper } = useAuth();
  const { brand, on } = useSiteConfig();

  return (
    <div className="shell" style={{ position: "relative" }}>
      <aside className="sidebar">
        <div className="sidebar__brand">
          <div className="sidebar__brand__name">{brand}</div>
          <div className="sidebar__brand__sub">Admin</div>
        </div>
        <nav className="sidebar__nav">
          {/* 1 — Contenuto: Media / Pagine / Blog. Marchi rimossa (non si applica
              alla Fondazione: nessuna vetrina marchi). Il "Catalogo" del template
              è splittato per macro-area didattica nella sezione "Corsi" qui sotto. */}
          <div className="sidebar__section">Contenuto</div>
          <NavLink to="/media"     className={linkCls}>🖼️ Media</NavLink>
          <NavLink to="/pages"     className={linkCls}>📄 Pagine</NavLink>
          {on("blog")    && <NavLink to="/news"      className={linkCls}>📰 Blog</NavLink>}

          <hr className="sidebar__sep" />

          {/* 1b — Corsi: una voce per macro-area didattica al posto della voce
              unica "Catalogo" del template. Ogni voce apre <CoursesList> con
              prop macroSlug — la lista è pre-filtrata per quella macro (query
              .eq("categories.url_segment", macroSlug)). Gating per macro via
              enabled_features.courses_*: se un domani la fondazione disattiva
              una macro, la voce sparisce dal menu senza redeploy. "Aree
              tematiche" è la ex-voce "Filtri" del template, riusata per
              gestire la tassonomia L2 (Alimentare, Meccanica, Comunicazione,
              ...) condivisa fra le macro. */}
          <div className="sidebar__section">Corsi</div>
          {on("courses_scuola_pro")        && <NavLink to="/scuola-pro"        className={linkCls}>🎓 Scuola professionale</NavLink>}
          {on("courses_formazione_adulti") && <NavLink to="/formazione-adulti" className={linkCls}>👤 Formazione adulti</NavLink>}
          {on("courses_formazione_lavoro") && <NavLink to="/formazione-lavoro" className={linkCls}>💼 Formazione per il lavoro</NavLink>}
          {on("catalog") && <NavLink to="/taxonomy"  className={linkCls}>🏷️ Aree tematiche</NavLink>}

          <hr className="sidebar__sep" />

          {/* 2 — Moduli sito (chrome): include il modulo "Form di contatto" e il
              cruscotto "Traduzioni" (governance delle lingue, vive accanto agli altri
              moduli del sito). */}
          <div className="sidebar__section">Moduli sito</div>
          <NavLink to="/menu"      className={linkCls}>🧭 Menù sito</NavLink>
          <NavLink to="/footer"    className={linkCls}>🦶 Footer</NavLink>
          <NavLink to="/faqs"      className={linkCls}>❓ FAQ</NavLink>
          <NavLink to="/banners"   className={linkCls}>📢 Banner</NavLink>
          <NavLink to="/forms"     className={linkCls}>📝 Form di contatto</NavLink>
          {/* Recruitment (1.71.0): "Lavora con noi" gestisce le posizioni aperte
              mostrate sulla pagina lavora-con-noi (le candidature stanno in
              "Richieste"). Gating opt-out come catalog/blog: nascosto SOLO se
              enabled_features.recruitment === false (per agri = mostrato). */}
          {on("recruitment") && <NavLink to="/positions" className={linkCls}>💼 Lavora con noi</NavLink>}
          {on("i18n") && <NavLink to="/translations" className={linkCls}>🈯 Traduzioni</NavLink>}

          <hr className="sidebar__sep" />

          {/* 3 — Legale: Policy + Registro consensi (la Sitemap, che è SEO/infra,
              è stata spostata in "Sistema"). */}
          <div className="sidebar__section">Legale</div>
          <NavLink to="/policies"  className={linkCls}>📜 Policy</NavLink>
          <NavLink to="/consents"  className={linkCls}>🛡️ Registro consensi</NavLink>

          <hr className="sidebar__sep" />

          {/* 4 — Richieste: il lead-inbox (daily-driver + home route). "Form di
              contatto" sta in "Moduli sito" (è chrome del sito, non una richiesta). */}
          <div className="sidebar__section">Richieste</div>
          <NavLink to="/leads"     className={linkCls}>📥 Lead</NavLink>
          {/* Candidature = lead dei form is_recruitment (lavora-con-noi), separate
              da Lead. Stesso gating recruitment delle posizioni. */}
          {on("recruitment") && <NavLink to="/candidatures" className={linkCls}>📋 Candidature</NavLink>}

          <hr className="sidebar__sep" />

          {/* 5 — Sistema: assorbe anche "Impostazioni sito" (Sedi & Persone è un tab
              al suo interno) — la sezione "Impostazioni" a sé è stata eliminata.
              "Lingue" non è una voce a sé: gestione lingue dentro Impostazioni →
              Lingue del sito (/locales redirige lì). "Etichette UI" (/ui-strings) non
              è più una voce di menù: ha senso solo in modalità traduzione, quindi si
              raggiunge dal tasto nella riga "Etichette interfaccia" di Traduzioni. */}
          <div className="sidebar__section">Sistema</div>
          <NavLink to="/sitemap"   className={linkCls}>🗺️ Sitemap</NavLink>
          <NavLink to="/settings"  className={linkCls}>⚙️ Impostazioni sito</NavLink>
          {/* "Attività" (/audit) è ora un tab dentro l'area Utenti, non più una
              voce a sé: /audit redirige a /users?tab=audit (vedi App.tsx). */}
          {isSuper && (
            <NavLink to="/users" className={linkCls}>👥 Utenti</NavLink>
          )}
        </nav>
        <div className="sidebar__footer">
          <div className="sidebar__user">{user?.email}</div>
          <button className="ghost" onClick={() => signOut()}>Esci</button>
        </div>
      </aside>
      <main className="main">
        <LangBar />
        <Outlet />
      </main>
    </div>
  );
}
