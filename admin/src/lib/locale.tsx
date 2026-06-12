import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { sb } from "./supabase";

// i18n (migration 0028). Global "which language am I editing?" context.
// The DEFAULT locale (IT) is the canonical source — editors write the base
// tables as today. Any OTHER locale puts the editors in TRANSLATION MODE:
// they read the IT source read-only and write public.content_translations via
// the set_translation RPC. `current` persists in sessionStorage so the choice
// survives navigation/refresh WITHIN the tab, but a brand-new browser session
// starts back on the default locale — avoids the footgun of silently editing in
// translation mode days later because a stale choice lingered in localStorage.
// Mono-lingual sites (one enabled locale) never show the switcher and stay in
// default-locale behaviour.

export interface Locale {
  code: string;
  label: string;
  is_default: boolean;
  enabled: boolean;
  sort_order: number;
}

interface LocaleState {
  locales: Locale[];          // enabled locales, default first
  defaultCode: string;        // canonical locale (IT)
  current: string;            // locale being edited
  isDefault: boolean;         // current === defaultCode (normal editing)
  setCurrent: (code: string) => void;
  loading: boolean;
  reload: () => void;
}

const LS_KEY = "arav.admin.locale";

const Ctx = createContext<LocaleState>({
  locales: [], defaultCode: "it", current: "it", isDefault: true,
  setCurrent: () => {}, loading: true, reload: () => {},
});

export function LocaleProvider({ children }: { children: ReactNode }) {
  const [locales, setLocales] = useState<Locale[]>([]);
  const [current, setCurrentState] = useState<string>(() => {
    try { return sessionStorage.getItem(LS_KEY) || "it"; } catch { return "it"; }
  });
  const [loading, setLoading] = useState(true);

  function reload() {
    sb.from("locales")
      .select("code,label,is_default,enabled,sort_order")
      .eq("enabled", true)
      .order("is_default", { ascending: false })
      .order("sort_order", { ascending: true })
      .then(({ data }) => {
        const rows = (data as Locale[]) || [];
        setLocales(rows);
        setLoading(false);
        // If the persisted current is no longer enabled, fall back to default.
        if (rows.length && !rows.some(l => l.code === current)) {
          const def = rows.find(l => l.is_default)?.code || rows[0].code;
          setCurrentState(def);
          try { sessionStorage.setItem(LS_KEY, def); } catch { /* ignore */ }
        }
      });
  }
  useEffect(reload, []); // eslint-disable-line react-hooks/exhaustive-deps

  function setCurrent(code: string) {
    setCurrentState(code);
    try { sessionStorage.setItem(LS_KEY, code); } catch { /* ignore */ }
  }

  const defaultCode = locales.find(l => l.is_default)?.code || "it";
  const isDefault = current === defaultCode;

  return (
    <Ctx.Provider value={{ locales, defaultCode, current, isDefault, setCurrent, loading, reload }}>
      {children}
    </Ctx.Provider>
  );
}

export function useLocale() { return useContext(Ctx); }

// Stable, dependency-free string hash (FNV-1a → 8-hex) used as content_translations.
// source_hash: the hash of the IT source AT translation time. Staleness = the
// stored source_hash differs from the hash of the CURRENT IT source. Must be the
// same function wherever translations are written (admin + future AI edge fn).
export function sourceHash(s: string | null | undefined): string {
  let h = 0x811c9dc5;
  const str = String(s == null ? "" : s);
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
  }
  return ("0000000" + h.toString(16)).slice(-8);
}
