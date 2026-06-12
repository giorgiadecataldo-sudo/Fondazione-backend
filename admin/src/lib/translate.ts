import { sb } from "./supabase";

// i18n Fase 2 — client for the `translate` edge function (AI translation proxy).
// Returns the machine translation; the caller fills the field and the human
// reviews + saves (set_translation) so nothing is persisted without review.
export async function aiTranslate(
  text: string,
  target: string,
  opts?: { source?: string; format?: "text" | "html" },
): Promise<string> {
  if (!text || !text.trim()) return "";
  const { data, error } = await sb.functions.invoke("translate", {
    body: { text, target, source: opts?.source || "it", format: opts?.format || "text" },
  });
  if (error) {
    // The most common cause of a non-2xx here is a missing Anthropic key — the
    // generic supabase-js message ("Edge Function returned a non-2xx status
    // code") is opaque to the operator, so point them to where to fix it.
    throw new Error("Traduzione AI non disponibile. Controlla che la chiave Anthropic sia impostata in Impostazioni → Integrazioni AI. (" + (error.message || "errore") + ")");
  }
  const d = data as { value?: string; error?: string; message?: string };
  if (d?.error) throw new Error(d.message || d.error);
  return d?.value || "";
}
