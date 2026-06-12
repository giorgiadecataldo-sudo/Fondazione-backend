// Recruitment helper — identifica i form "candidature" (contact_forms.is_recruitment).
// I loro lead sono CANDIDATURE: esclusi da /leads (LeadsList) e mostrati in
// /candidatures (CandidaturesList). PositionsList usa il primo id per linkare il
// FormEditor del modulo di candidatura. Single source: la colonna is_recruitment
// (vedi _handoff/recruitment.sql) — niente slug hardcoded qui.
import { sb } from "./supabase";

/** Ids dei contact_forms marcati is_recruitment (di norma solo "lavora-con-noi"). */
export async function getRecruitmentFormIds(): Promise<string[]> {
  const { data, error } = await sb
    .from("contact_forms")
    .select("id")
    .eq("is_recruitment", true);
  if (error || !data) return [];
  return data.map((r: any) => r.id as string);
}
