import { useEffect, useRef, type ReactNode } from "react";

// Modale accessibile condivisa (audit 2026-05-29, finding A1). I picker e i
// wizard erano <div onClick> nudi: nessun role=dialog, niente Escape, niente
// focus-trap, niente ripristino del focus. Qui centralizziamo:
//   • role="dialog" + aria-modal + aria-label/labelledby
//   • chiusura con Escape (capture, così vince sugli handler sotto)
//   • focus-trap (Tab ciclico) entro il pannello
//   • autofocus sul primo elemento focusabile all'apertura
//   • ripristino del focus all'elemento che ha aperto la modale alla chiusura
//   • click sul backdrop chiude (come prima)
export default function Modal({
  onClose,
  ariaLabel,
  labelledBy,
  maxWidth = 900,
  children,
}: {
  onClose: () => void;
  ariaLabel?: string;
  labelledBy?: string;
  maxWidth?: number;
  children: ReactNode;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const restoreRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    restoreRef.current = (document.activeElement as HTMLElement | null) ?? null;
    const panel = panelRef.current;
    const focusable = () =>
      Array.from(
        panel?.querySelectorAll<HTMLElement>(
          'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])',
        ) ?? [],
      ).filter((el) => el.offsetParent !== null);
    (focusable()[0] ?? panel)?.focus();

    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") { e.stopPropagation(); onClose(); return; }
      if (e.key !== "Tab") return;
      const items = focusable();
      if (!items.length) { e.preventDefault(); return; }
      const idx = items.indexOf(document.activeElement as HTMLElement);
      if (e.shiftKey && idx <= 0) { e.preventDefault(); items[items.length - 1].focus(); }
      else if (!e.shiftKey && idx === items.length - 1) { e.preventDefault(); items[0].focus(); }
    }
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      try { restoreRef.current?.focus(); } catch { /* ignore */ }
    };
  }, [onClose]);

  return (
    <div
      onClick={onClose}
      style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", display: "grid", placeItems: "center", zIndex: 110, padding: 24 }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel}
        aria-labelledby={labelledBy}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        style={{ background: "white", borderRadius: "var(--radius-lg)", padding: 24, width: "100%", maxWidth, maxHeight: "90vh", overflow: "auto", outline: "none" }}
      >
        {children}
      </div>
    </div>
  );
}
