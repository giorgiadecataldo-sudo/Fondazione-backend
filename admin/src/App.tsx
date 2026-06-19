import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { useEffect } from "react";
import { useAuth } from "./lib/auth";
import Login from "./pages/Login";
import Layout from "./pages/Layout";
import LeadsList from "./pages/LeadsList";
import LeadDetail from "./pages/LeadDetail";
import ProductsList from "./pages/ProductsList";
import ProductForm from "./pages/ProductForm";
// Fork Fondazione: CoursesList/CourseForm sostituiscono ProductsList/ProductForm
// nelle rotte pubbliche (la voce unica /products del template è splittata in
// /scuola-pro, /formazione-lavoro e /imprese — una per sezione didattica).
// ProductsList/ProductForm restano importati come riferimento.
import CoursesList from "./pages/CoursesList";
import CourseForm from "./pages/CourseForm";
import NewsList from "./pages/NewsList";
import NewsForm from "./pages/NewsForm";
import BrandsCategories from "./pages/BrandsCategories";
import BrandPages from "./pages/BrandPages";
import PagesList from "./pages/PagesList";
import PageEditor from "./pages/PageEditor";
// LocationsPeople non ha più una rotta propria: i suoi pannelli vivono come tab
// dentro SiteSettings (/settings?tab=sedi). /locations resta come redirect.
import MediaLibrary from "./pages/MediaLibrary";
import SiteSettings from "./pages/SiteSettings";
import PoliciesList from "./pages/PoliciesList";
import PolicyEditor from "./pages/PolicyEditor";
import FooterEditor from "./pages/FooterEditor";
import Banners from "./pages/Banners";
import Faqs from "./pages/Faqs";
import MenuManager from "./pages/MenuManager";
import SitemapManager from "./pages/SitemapManager";
import FormsList from "./pages/FormsList";
import FormEditor from "./pages/FormEditor";
import AdminUsersArea from "./pages/AdminUsersArea";
import ConsentRegister from "./pages/ConsentRegister";
import TranslationsDashboard from "./pages/TranslationsDashboard";
import UiStrings from "./pages/UiStrings";
import PositionsList from "./pages/PositionsList";
import PositionForm from "./pages/PositionForm";
import CandidaturesList from "./pages/CandidaturesList";

// Le SPA non resettano lo scroll al cambio rotta (la navigazione è solo un
// re-render, la posizione di scroll del window persiste). Senza questo, dopo
// aver salvato un form lungo cliccando "Salva" in fondo, nav("/products") (e
// gli altri editor: NewsForm, FormEditor) lasciavano l'utente a fondo pagina.
// Riporta in cima ad ogni cambio di pathname. (Funziona perché è il window a
// scrollare: .main è volutamente NON un contenitore di scroll.)
function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  return null;
}

// Neutralizza GLOBALMENTE i due vettori ACCIDENTALI di modifica degli
// <input type="number">: le frecce ↑/↓ e la rotellina del mouse quando il campo
// ha il focus. Era un footgun di corruzione dati silenziosa: scorrere/frecciare
// un form decrementava p.es. l'Anno (2000 → 1998, −2 = due ↓), e lo stesso vale
// per ogni campo numerico dell'admin (prezzi, durate banner, ecc.). Un solo
// listener a livello di document copre TUTTI i form (anche quelli futuri); la
// digitazione e i pulsantini spinner (click volontario) restano intatti.
function NumberInputGuard() {
  useEffect(() => {
    const isNum = (el: EventTarget | null): el is HTMLInputElement =>
      el instanceof HTMLInputElement && el.type === "number";
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.key === "ArrowUp" || e.key === "ArrowDown") && isNum(e.target)) e.preventDefault();
    };
    const onWheel = (e: WheelEvent) => {
      if (isNum(e.target) && e.target === document.activeElement) (e.target as HTMLInputElement).blur();
    };
    document.addEventListener("keydown", onKeyDown, true);   // capture: precede lo step nativo
    document.addEventListener("wheel", onWheel, { passive: true });
    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
      document.removeEventListener("wheel", onWheel);
    };
  }, []);
  return null;
}

function RequireAdmin({ children }: { children: JSX.Element }) {
  const { session, isAdmin, loading } = useAuth();
  if (loading) return <div style={{ padding: 40 }} className="muted">Caricamento…</div>;
  if (!session) return <Navigate to="/login" replace />;
  if (isAdmin === false) {
    return (
      <div className="login">
        <div className="login__card">
          <div className="login__brand">Accesso negato</div>
          <p className="login__sub">L'utente <b>{session.user.email}</b> non è abilitato come admin.</p>
          <p className="muted" style={{ fontSize: 13 }}>Contatta l'amministratore per essere aggiunto alla allow-list.</p>
        </div>
      </div>
    );
  }
  return children;
}

// Gates the user-management + audit areas to role='admin' (is_super). Always
// rendered INSIDE RequireAdmin/Layout, so session+isAdmin are already settled;
// only isSuper needs checking here.
function RequireSuper({ children }: { children: JSX.Element }) {
  const { isSuper } = useAuth();
  if (isSuper === null) return <div style={{ padding: 40 }} className="muted">Caricamento…</div>;
  if (!isSuper) {
    return (
      <div className="card">
        <div className="page-head"><h1>Accesso riservato</h1></div>
        <p className="muted">Questa sezione è riservata agli amministratori. Il tuo ruolo non è abilitato a gestire utenti o consultare il registro attività.</p>
      </div>
    );
  }
  return children;
}

export default function App() {
  return (
    <>
      <ScrollToTop />
      <NumberInputGuard />
      <Routes>
      <Route path="/login" element={<Login />} />
      <Route element={<RequireAdmin><Layout /></RequireAdmin>}>
        <Route index element={<Navigate to="/leads" replace />} />
        <Route path="/pages"          element={<PagesList />} />
        {/* splat (non :slug) perché alcuni slug pagina contengono "/" — es.
            servizi/assistenza, ricambi/agri-ravagnolo. :slug matcherebbe un
            solo segmento e PageEditor riceverebbe uno slug troncato. */}
        <Route path="/pages/*"        element={<PageEditor />} />
        <Route path="/media"          element={<MediaLibrary />} />
        <Route path="/policies"       element={<PoliciesList />} />
        <Route path="/policies/:slug" element={<PolicyEditor />} />
        <Route path="/consents"       element={<ConsentRegister />} />
        <Route path="/settings"       element={<SiteSettings />} />
        {/* Gestione lingue assorbita in Impostazioni: vecchi bookmark → redirect. */}
        <Route path="/locales"        element={<Navigate to="/settings" replace />} />
        <Route path="/translations"   element={<TranslationsDashboard />} />
        <Route path="/ui-strings"      element={<UiStrings />} />
        <Route path="/footer"         element={<FooterEditor />} />
        <Route path="/banners"        element={<Banners />} />
        <Route path="/faqs"           element={<Faqs />} />
        <Route path="/leads"          element={<LeadsList />} />
        <Route path="/leads/:id"      element={<LeadDetail />} />
        <Route path="/candidatures"     element={<CandidaturesList />} />
        <Route path="/candidatures/:id" element={<LeadDetail />} />
        <Route path="/positions"      element={<PositionsList />} />
        <Route path="/positions/new"  element={<PositionForm />} />
        <Route path="/positions/:id"  element={<PositionForm />} />
        <Route path="/forms"          element={<FormsList />} />
        <Route path="/forms/new"      element={<FormEditor />} />
        <Route path="/forms/:id"      element={<FormEditor />} />
        {/* Fork Fondazione: split del catalogo per macro-area didattica.
            Stessa tabella products dietro le quinte; il filtro lato query è
            categories.url_segment = macroSlug e il form blocca category_id
            sulla macro corrente (no cross-macro misclick).
            Le vecchie rotte /products/* restano dietro per backwards-compat
            (bookmark/admin di sviluppo) ma non sono linkate dalla sidebar. */}
        <Route path="/scuola-pro"            element={<CoursesList macroSlug="scuola-professionale" />} />
        <Route path="/scuola-pro/new"        element={<CourseForm  macroSlug="scuola-professionale" />} />
        <Route path="/scuola-pro/:id"        element={<CourseForm />} />
        <Route path="/formazione-lavoro"     element={<CoursesList macroSlug="formazione-per-il-lavoro" entityType="program" />} />
        <Route path="/formazione-lavoro/new" element={<CourseForm  macroSlug="formazione-per-il-lavoro" entityType="program" />} />
        <Route path="/formazione-lavoro/:id" element={<CourseForm />} />
        {/* Formazione per le imprese: entità a sé (entity_type='business_service'),
            senza macro/area — lista filtrata per entity_type. */}
        <Route path="/imprese"       element={<CoursesList entityType="business_service" title="Formazione per le imprese" />} />
        <Route path="/imprese/new"   element={<CourseForm  entityType="business_service" />} />
        <Route path="/imprese/:id"   element={<CourseForm />} />
        <Route path="/products"       element={<ProductsList />} />
        <Route path="/products/new"   element={<ProductForm />} />
        <Route path="/products/:id"   element={<ProductForm />} />
        <Route path="/news"           element={<NewsList />} />
        <Route path="/news/new"       element={<NewsForm />} />
        <Route path="/news/:id"       element={<NewsForm />} />
        <Route path="/taxonomy"       element={<BrandsCategories />} />
        <Route path="/brands"         element={<BrandPages />} />
        <Route path="/menu"           element={<MenuManager />} />
        <Route path="/sitemap"        element={<SitemapManager />} />
        <Route path="/locations"      element={<Navigate to="/settings?tab=sedi" replace />} />
        <Route path="/users"          element={<RequireSuper><AdminUsersArea /></RequireSuper>} />
        {/* "Attività" è ora un tab dentro l'area Utenti: vecchio link → tab audit */}
        <Route path="/audit"          element={<Navigate to="/users?tab=audit" replace />} />
      </Route>
      <Route path="*" element={<Navigate to="/leads" replace />} />
      </Routes>
    </>
  );
}
