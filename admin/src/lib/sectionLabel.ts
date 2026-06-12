// Heading-derived label for a page "fascia" (band) in the admin.
//
// A band is identified by its REFERENCE HEADING (the H{level} that anchors it in
// the page outline), not by a content nickname: the heading text is volatile, the
// heading skeleton (levels + order) is stable. So the admin labels each band as
// `H{level} · «live heading text»`, read live from body_json — change the H and
// the band label updates by itself. Headless bands (logo strips, breadcrumb, PDF
// attachment, free Markdown body) carry no `headings` and fall back to `title`.
//
// Template-class: belongs in backend-sites-template's admin.

import type { PageSection } from "../pages/pageSchemas";

/** Strip HTML/<br> from a richtext heading value down to one trimmed line. */
function plainText(v: unknown): string {
  if (typeof v !== "string") return "";
  return v
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

const cut = (s: string, n = 44): string => (s.length > n ? s.slice(0, n - 1) + "…" : s);

/**
 * Label shown on a section card in the page editor.
 *  - 1 heading  → `H2 · «I nostri marchi»`        (the heading IS the identity)
 *  - N headings → `Blocco 2 colonne · H3 «Usato» + H3 «Nuovo»`
 *  - 0 headings → the structural role `title`      (headless band)
 *  - empty value in DB (site shows the static fallback) → `H2 · {title}`
 */
export function sectionHeadingLabel(
  section: PageSection,
  body: Record<string, unknown>,
): string {
  const hs = section.headings ?? [];
  if (hs.length === 0) return section.title;
  if (hs.length === 1) {
    const t = cut(plainText(body[hs[0].key]));
    return t ? `H${hs[0].level} · «${t}»` : `H${hs[0].level} · ${section.title}`;
  }
  const parts = hs.map(h => {
    const t = cut(plainText(body[h.key]), 24);
    return t ? `H${h.level} «${t}»` : `H${h.level}`;
  });
  return `${section.title} · ${parts.join(" + ")}`;
}
