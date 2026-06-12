import { useEffect, useState } from "react";
import { sb } from "../lib/supabase";

// i18n Phase 5 — load/save per-locale product market settings (visibility +
// price overrides) from public.product_locale_settings (migration 0039). These
// are STRUCTURED settings, NOT translations, so they go through a plain upsert
// (admin-gated by RLS), not the set_translation RPC.

export interface LocaleSetting {
  locale: string;
  hidden: boolean;
  price_cents: number | null;
  price_label: string | null;
}

export function useProductLocaleSettings(productId: string | undefined) {
  const [rows, setRows] = useState<Record<string, LocaleSetting>>({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!productId) { setLoading(false); return; }
    setLoading(true);
    sb.from("product_locale_settings")
      .select("locale,hidden,price_cents,price_label")
      .eq("product_id", productId)
      .then(({ data }) => {
        const m: Record<string, LocaleSetting> = {};
        (data || []).forEach((r: any) => { m[r.locale] = r as LocaleSetting; });
        setRows(m);
        setLoading(false);
      });
  }, [productId]);

  async function save(locale: string, patch: Partial<LocaleSetting>) {
    const cur = rows[locale] || { locale, hidden: false, price_cents: null, price_label: null };
    const next: LocaleSetting = { ...cur, ...patch, locale };
    const { error } = await sb.from("product_locale_settings").upsert({
      product_id: productId,
      locale,
      hidden: next.hidden,
      price_cents: next.price_cents,
      price_label: next.price_label,
    }, { onConflict: "product_id,locale" });
    if (error) throw error;
    setRows(prev => ({ ...prev, [locale]: next }));
  }

  return { rows, loading, save };
}
