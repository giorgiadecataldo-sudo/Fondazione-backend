// Single source of truth for the Blog (public.news) publication-state model.
//
// WHY this exists: the `news` table has NO `status`/`published` column. The
// editorial state is *derived* purely from `published_at` (timestamptz, nullable),
// exactly the same predicate Postgres RLS uses to gate public visibility:
//
//   RLS public SELECT  :  (published_at is not null and published_at <= now()) or is_admin()
//
// So the admin must compute the SAME 3 states from `published_at` alone — no DB
// change, no extra column. Every badge / filter / form mode imports from here so
// the admin can never disagree with itself about what "scheduled" means.
//
//   published_at == null   -> draft      (RLS hides it: fails "is not null")
//   published_at  > now()  -> scheduled  (RLS hides it until the moment passes)
//   published_at <= now()  -> published  (RLS shows it)
//
// CLOCK CAVEAT (this is the design decision below): RLS evaluates `now()` on the
// Postgres server (UTC). This admin code runs in the editor's browser. The two
// clocks are not perfectly in sync. Near the boundary (published_at within a few
// seconds of "now") the admin badge and the live site can momentarily disagree.
// How `pubState` resolves that boundary is a real product call — see the TODO.

export type PubState = "draft" | "scheduled" | "published";

export const PUB_STATE_META: Record<
  PubState,
  { label: string; badgeClass: string }
> = {
  draft:     { label: "Bozza",      badgeClass: "badge--gray" },
  scheduled: { label: "Programmato", badgeClass: "badge--yellow" },
  published: { label: "Pubblicato",  badgeClass: "badge--green" },
};

/** "19 mag 2026, 09:00" — local wall-clock the editor typed (it-IT). */
export function fmtDateTime(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  return d.toLocaleString("it-IT", {
    day: "numeric", month: "short", year: "numeric",
    hour: "2-digit", minute: "2-digit",
  });
}

/** "19 maggio 2026" — long form, matches the public site's fmtDate. */
export function fmtDateLong(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  return d.toLocaleDateString("it-IT", {
    day: "numeric", month: "long", year: "numeric",
  });
}

/**
 * Derive the editorial state of a news row from its `published_at`.
 *
 * @param publishedAt  the row's `published_at` (ISO string) or null
 * @param now          injectable "current time" (defaults to new Date()) — kept
 *                      as a param so callers/tests can pass a fixed clock and so
 *                      a whole list sorts against ONE consistent instant.
 * @returns "draft" | "scheduled" | "published"
 *
 * IMPLEMENTATO (3-way): (1) null/data invalida -> "draft"; (2) boundary
 * INCLUSIVO `published_at <= now()` -> "published" (stesso predicato della RLS,
 * così l'admin non dice mai "scheduled" per un articolo che il sito pubblico sta
 * già servendo); (3) altrimenti -> "scheduled".
 */
export function pubState(
  publishedAt: string | null,
  now: Date = new Date(),
): PubState {
  if (!publishedAt) return "draft";
  const t = new Date(publishedAt).getTime();
  if (isNaN(t)) return "draft";          // invalid timestamp: treat as draft
  // Inclusive boundary to mirror RLS `published_at <= now()`: an article the
  // public site is already serving must read "published" here, never "scheduled".
  return t > now.getTime() ? "scheduled" : "published";
}
