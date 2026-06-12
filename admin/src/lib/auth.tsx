import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { sb } from "./supabase";

interface AuthState {
  session: Session | null;
  user: User | null;
  isAdmin: boolean | null;     // null = unknown, false = signed in but not admin
  isSuper: boolean | null;     // null = unknown; true only for role='admin' (gates Utenti/Audit)
  loading: boolean;
}

const AuthCtx = createContext<AuthState>({ session: null, user: null, isAdmin: null, isSuper: null, loading: true });

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [isSuper, setIsSuper] = useState<boolean | null>(null);
  const [initialized, setInitialized] = useState(false);

  useEffect(() => {
    let cancelled = false;
    // getSession() awaits supabase-js initializePromise internally, so by the
    // time this resolves the magic-link #access_token in the URL has already
    // been consumed by auth-js (and the hash cleared by it). Gating routing on
    // `initialized` prevents RequireAdmin from navigating to /login and
    // stripping the fragment before auth-js reads it.
    sb.auth.getSession().then(({ data }) => {
      if (cancelled) return;
      setSession(data.session);
      setInitialized(true);
    });
    const { data: sub } = sb.auth.onAuthStateChange((_evt, s) => {
      setSession(s);
      setInitialized(true);
    });
    return () => { cancelled = true; sub.subscription.unsubscribe(); };
  }, []);

  // Proactive session guard. An expired/invalid admin session degrades
  // supabase-js to ANONYMOUS requests, which can still READ (public SELECT
  // policies) but silently NO-OP writes (RLS → 0 rows → PostgREST 204, no
  // error) → the admin looks alive while saves vanish (LL-120). Re-validate the
  // session whenever the tab regains focus (the classic "came back hours later,
  // token died" case) and on a low-frequency safety interval; if it is gone,
  // drop it so RequireAdmin bounces to /login instead of letting writes run as
  // anon. getSession() refreshes the token when it still can, so a genuinely
  // live session is never logged out by this check.
  useEffect(() => {
    let cancelled = false;
    async function revalidate() {
      const { data } = await sb.auth.getSession();
      if (!cancelled && !data.session) setSession(null);
    }
    const onVisible = () => { if (document.visibilityState === "visible") revalidate(); };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", revalidate);
    const id = window.setInterval(revalidate, 5 * 60 * 1000);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", revalidate);
      window.clearInterval(id);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (!session) { setIsAdmin(null); setIsSuper(null); return; }
    setIsAdmin(null);
    setIsSuper(null);
    sb.rpc("is_admin").then(({ data, error }) => {
      if (cancelled) return;
      if (error) { console.error("[auth] is_admin failed", error); setIsAdmin(false); }
      else setIsAdmin(Boolean(data));
    });
    // is_super gates the Utenti/Audit areas. Additive: it does NOT block routing
    // (loading stays keyed on isAdmin), so editors render content immediately.
    sb.rpc("is_super").then(({ data, error }) => {
      if (cancelled) return;
      if (error) { console.error("[auth] is_super failed", error); setIsSuper(false); }
      else setIsSuper(Boolean(data));
    });
    return () => { cancelled = true; };
  }, [session]);

  // Auth not yet bootstrapped, OR signed-in but admin check still pending.
  const loading = !initialized || (session != null && isAdmin === null);

  return (
    <AuthCtx.Provider value={{ session, user: session?.user ?? null, isAdmin, isSuper, loading }}>
      {children}
    </AuthCtx.Provider>
  );
}

export function useAuth() {
  return useContext(AuthCtx);
}

export async function signOut() {
  await sb.auth.signOut();
}
