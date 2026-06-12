import { createClient } from "@supabase/supabase-js";

const url     = import.meta.env.VITE_SUPABASE_URL as string;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

if (!url || !anonKey) {
  throw new Error("Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY (.env.local)");
}

export const sb = createClient(url, anonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    // Dedicated storage key so the admin session never collides with the public
    // site's anon supabase-js client on the SAME origin (path-based staging:
    // /agriravagnolo/ vs /agriravagnolo/admin/ share localStorage). Without this,
    // the two clients fought over the default "sb-<ref>-auth-token" key, leaking
    // auth events cross-tab. Changing this key logs current sessions out once.
    storageKey: "arav-admin-auth",
  },
});

export const SUPABASE_URL = url;

export function publicAssetUrl(bucket: string, path: string | null | undefined): string | null {
  if (!path) return null;
  return `${url}/storage/v1/object/public/${bucket}/${path}`;
}
