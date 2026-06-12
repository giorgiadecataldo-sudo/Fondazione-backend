import { useEffect } from "react";

// Guardia "modifiche non salvate" (audit 2026-05-29, finding U1). Gli editor
// lunghi (prodotto/pagina/news/impostazioni) perdevano tutto il lavoro al primo
// reload, chiusura tab o Back del browser, senza alcun avviso.
//
// NOTA architetturale: l'app usa <BrowserRouter> (non un data router), quindi
// react-router `useBlocker` NON è disponibile (lancia invariant). Per non
// destabilizzare AuthProvider/LocaleProvider con una migrazione a RouterProvider,
// qui copriamo il caso ad alto impatto via `beforeunload` nativo: reload, chiusura
// del tab e navigazione fuori dalla SPA mostrano il prompt del browser quando
// `dirty` è true. Il blocco della navigazione SPA interna (click in sidebar)
// richiede il data router ed è un follow-up separato.
export function useUnsavedGuard(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    function onBeforeUnload(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = ""; // i browser mostrano un messaggio generico
    }
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);
}
