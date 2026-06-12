import { useLocale } from "../lib/locale";
import EntityTranslationPanel from "../components/EntityTranslationPanel";
import { UI_STRINGS } from "../uiStringsRegistry";

// i18n: translate the site's fixed micro-copy (catalog.js runtime strings —
// card/news CTAs, spec labels, catalog states). The IT source lives in code
// (build.py UI_STRINGS, mirrored into uiStringsRegistry.ts). Translations go to
// content_translations(entity='ui', entity_id='site'); catalog.js overlays them
// at runtime. Only meaningful in a non-default language (IT is the source).
export default function UiStrings() {
  const { isDefault, defaultCode } = useLocale();
  return (
    <>
      <div className="page-head">
        <div>
          <h1>🔤 Etichette interfaccia</h1>
          <p className="sub">Micro-testi fissi del sito (pulsanti "Scopri di più", stati del catalogo, etichette delle schede prodotto). Originale in <b>{defaultCode.toUpperCase()}</b>.</p>
        </div>
      </div>
      {isDefault
        ? <div className="card"><p className="muted" style={{ margin: 0 }}>
            Seleziona una lingua diversa dall'originale nella barra in alto 🌐 per tradurre queste etichette.
            L'originale ({defaultCode.toUpperCase()}) si modifica nel codice del sito.
          </p></div>
        : <EntityTranslationPanel entity="ui" entityId="site"
            fields={UI_STRINGS.map(s => ({ key: s.key, label: s.it, kind: "text" as const, source: s.it }))} />}
    </>
  );
}
