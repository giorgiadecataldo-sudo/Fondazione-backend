import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";

// Toast app-wide (audit 2026-05-29, finding U2). Prima il feedback post-azione
// era incoerente: alcune schermate mostravano un timestamp, altre un redirect
// silenzioso, gli errori comparivano come alert() nativo jarring. Un unico
// contesto toast (successo/errore/info) uniforma il riscontro e rende
// accessibile l'annuncio (role=status/alert + aria-live).
type ToastKind = "success" | "error" | "info";
interface ToastItem { id: number; kind: ToastKind; text: string; }
interface ToastApi {
  push: (text: string, kind?: ToastKind) => void;
  success: (text: string) => void;
  error: (text: string) => void;
}

const Ctx = createContext<ToastApi>({ push() {}, success() {}, error() {} });

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const idRef = useRef(1);
  const remove = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const push = useCallback((text: string, kind: ToastKind = "info") => {
    if (!text) return;
    const id = idRef.current++;
    setToasts((t) => [...t, { id, kind, text }]);
    setTimeout(() => remove(id), kind === "error" ? 6000 : 3500);
  }, [remove]);
  const api: ToastApi = {
    push,
    success: (t) => push(t, "success"),
    error: (t) => push(t, "error"),
  };
  return (
    <Ctx.Provider value={api}>
      {children}
      <div className="toast-stack" aria-live="polite" aria-atomic="false">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={"toast toast--" + t.kind}
            role={t.kind === "error" ? "alert" : "status"}
            onClick={() => remove(t.id)}
          >
            {t.text}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

export function useToast() { return useContext(Ctx); }
