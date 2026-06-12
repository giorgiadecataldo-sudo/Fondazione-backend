// Shared creation helpers for the "Nuova pagina" wizard (PagesList) AND the
// Menù sito inline-create. Each helper creates the ENTITY (categories / pages /
// brands) AND, where needed, its nav_items voice — so a catalog 2B/3A or a 2A
// page is never created "orphan" (invisible in megamenu / lateral filters).
//
// BIDIRECTIONALITY (single source = the database):
//   • categories / brands / pages written here are read by build.py at build
//     time (CATALOG is derived from public.categories via _load_catalog) → the
//     static page /cond/macro/sub/ (2B/3A), /marchi/<slug>/ (3B) or /<slug>/
//     (2A/custom) materializes at the next AUTOMATIC rebuild (auto on publish:
//     the GIORGIA engine re-runs build.py; see notifyPublish/triggerRebuild).
//   • nav_items voices show INSTANTLY in the editable Menù sito and (for 2B/3A)
//     in the catalog megamenu + lateral filters at runtime.
//   • Catalog voices use the SAME seed_key convention as gen_nav_seed.py
//     (`col:<slug>` for 2B, `sub:<slug>` for 3A) so a later menu reseed
//     RECONCILES them (ON CONFLICT) instead of creating duplicates.
import { sb } from "./supabase";

async function navIdBySeedKey(seedKey: string): Promise<string | null> {
  const { data } = await sb.from("nav_items").select("id").eq("seed_key", seedKey).limit(1);
  return data && data.length ? (data[0] as any).id : null;
}

// Next sort_order among the siblings of `parentId` (null = top level).
async function nextSort(parentId: string | null): Promise<number> {
  let q = sb.from("nav_items").select("sort_order");
  q = parentId == null ? q.is("parent_id", null) : q.eq("parent_id", parentId);
  const { data } = await q;
  const max = (data || []).reduce((m: number, r: any) => Math.max(m, r.sort_order || 0), 0);
  return max + 10;
}

export interface MacroOption { id: string; name: string; url_segment: string; cond: string; }

/** Macro-categorie esistenti (2B) di una condizione — per il picker del parent 3A. */
export async function listMacros(cond: string): Promise<MacroOption[]> {
  const { data, error } = await sb.from("categories")
    .select("id,name,url_segment,kind,parent_id")
    .is("parent_id", null).eq("kind", cond).order("sort_order");
  if (error) throw error;
  return (data || [])
    .filter((c: any) => (c.url_segment || "").trim())
    .map((c: any) => ({ id: c.id, name: c.name, url_segment: c.url_segment, cond }));
}

async function assertNoCategorySlug(slug: string) {
  const { data } = await sb.from("categories").select("slug").eq("slug", slug).limit(1);
  if (data && data.length) throw new Error(`Esiste già una categoria con slug «${slug}».`);
}

/** Macro-categoria 2B: categories(parent NULL) + voce menù sotto USATO/NUOVO/NOLEGGIO. */
export async function createMacro2B(args: { name: string; cond: string; seg: string }) {
  const seg = args.seg.trim();
  const slug = `${args.cond}-${seg}`;
  await assertNoCategorySlug(slug);
  const { data: cat, error } = await sb.from("categories")
    .insert({ slug, name: args.name.trim(), kind: args.cond, url_segment: seg, sort_order: 100 })
    .select("id").single();
  if (error) throw error;
  const parentId = await navIdBySeedKey(`top:${args.cond}`);
  const { error: ne } = await sb.from("nav_items").insert({
    seed_key: `col:${slug}`, parent_id: parentId, sort_order: await nextSort(parentId),
    label: args.name.trim(), link_type: "category_2b", href: `/${args.cond}/${seg}/`,
    category_id: (cat as any).id, catalog_condition: args.cond, is_mega: false, active: true,
  });
  if (ne) throw ne;
  return { categoryId: (cat as any).id, href: `/${args.cond}/${seg}/` };
}

/** Sotto-categoria 3A: categories(parent = 2B scelta) + voce menù sotto la 2B → popola megamenu + filtri. */
export async function createSub3A(args: { name: string; cond: string; parentMacro: MacroOption; seg: string }) {
  const seg = args.seg.trim();
  const p = args.parentMacro;
  const slug = `${args.cond}-${p.url_segment}-${seg}`;
  await assertNoCategorySlug(slug);
  const { data: cat, error } = await sb.from("categories")
    .insert({ slug, name: args.name.trim(), kind: args.cond, url_segment: seg, parent_id: p.id, sort_order: 100 })
    .select("id").single();
  if (error) throw error;
  const parentNav = await navIdBySeedKey(`col:${args.cond}-${p.url_segment}`);
  const href = `/${args.cond}/${p.url_segment}/${seg}/`;
  const { error: ne } = await sb.from("nav_items").insert({
    seed_key: `sub:${slug}`, parent_id: parentNav, sort_order: await nextSort(parentNav),
    label: args.name.trim(), link_type: "category_3a", href,
    category_id: (cat as any).id, catalog_condition: args.cond, is_mega: false, active: true,
  });
  if (ne) throw ne;
  return { categoryId: (cat as any).id, href };
}

/** Pagina servizio 2A: pages(service_2a, bozza) + voce menù sotto Servizi. */
export async function createService2A(args: { name: string; slug: string }) {
  const s = args.slug.replace(/^\/+|\/+$/g, "");
  if (!s.startsWith("servizi/")) throw new Error("Lo slug deve iniziare con 'servizi/'.");
  const { data: dup } = await sb.from("pages").select("slug").eq("slug", s).limit(1);
  if (dup && dup.length) throw new Error(`Esiste già una pagina con slug «${s}».`);
  const { error } = await sb.from("pages").insert({
    slug: s, title: args.name.trim() || s, body_json: {},
    template: "service_2a", status: "draft", nav_managed: true,
  });
  if (error) throw error;
  const parentId = await navIdBySeedKey("top:servizi");
  // seed_key null: i nodi servizio non sono rigenerati da gen_nav_seed (le card
  // SERVIZI statiche sono link 'url') → nodo admin, preservato dal reseed.
  // L'errore va propagato come nei sibling 2B/3A: senza questo, un insert nav
  // fallito (RLS/parent mancante) lasciava la pagina creata ma orfana dal menù
  // senza alcun segnale all'editor.
  const { error: ne } = await sb.from("nav_items").insert({
    parent_id: parentId, sort_order: await nextSort(parentId),
    label: args.name.trim() || s, link_type: "page_2a", href: `/${s}/`,
    page_slug: s, is_mega: false, active: true,
  });
  if (ne) throw ne;
  return { slug: s };
}

/** Pagina marchio 3B: brands. La pagina /marchi/<slug>/ si genera al build e il
 *  marchio compare automaticamente nel megamenu MARCHI (brand_index auto-fan) →
 *  nessun nodo nav dedicato necessario. */
export async function createBrand3B(args: { name: string; slug?: string }) {
  const { data, error } = await sb.from("brands")
    .insert({ name: args.name.trim(), slug: args.slug?.trim() || undefined, group_name: "Generale", sort_order: 100 })
    .select("id,slug").single();
  if (error) throw error;
  return { brandId: (data as any).id, slug: (data as any).slug };
}

/** Pagina libera (custom): pages(custom, bozza) + voce menù opzionale (root 'page'). */
export async function createCustom(args: { title: string; slug: string; addToMenu: boolean }) {
  const clean = args.slug.replace(/^\/+|\/+$/g, "");
  const { data: dup } = await sb.from("pages").select("slug").eq("slug", clean).limit(1);
  if (dup && dup.length) throw new Error(`Esiste già una pagina con slug «${clean}».`);
  const { error } = await sb.from("pages").insert({
    slug: clean, title: args.title.trim() || clean, body_json: {},
    template: "custom", status: "draft", nav_managed: args.addToMenu,
  });
  if (error) throw error;
  if (args.addToMenu) {
    try {
      await sb.from("nav_items").insert({
        parent_id: null, sort_order: await nextSort(null),
        label: args.title.trim() || clean, link_type: "page",
        page_slug: clean, href: `/${clean}/`, is_mega: false, active: true,
      });
    } catch { /* non-blocking */ }
  }
  return { slug: clean };
}

/** "Ricostruisci ora": triggera il rebuild automatico del sito su GIORGIA (edge
 *  fn `trigger-rebuild`, admin-gated → webhook server → build.py → swap). Il sito
 *  statico si rigenera da solo dal DB: niente più deploy umano. Per il bottone
 *  manuale di fallback. `auto=false` non è throttlato lato server. */
export async function triggerRebuild(auto = false): Promise<{ ok: boolean; message: string }> {
  try {
    const { data, error } = await sb.functions.invoke("trigger-rebuild", { body: { auto } });
    if (error) return { ok: false, message: error.message };
    if ((data as any)?.throttled) return { ok: true, message: "Ricostruzione già in coda." };
    return { ok: true, message: "Ricostruzione avviata: il sito si aggiorna tra pochi secondi." };
  } catch (e: any) {
    return { ok: false, message: e?.message || String(e) };
  }
}

/** Auto-trigger fire-and-forget dopo una pubblicazione/salvataggio: il sito si
 *  rigenera da solo. Non lancia mai eccezioni (il cron di GIORGIA è comunque la
 *  rete di sicurezza). `auto:true` → throttlato lato server per non martellare. */
export function notifyPublish(): void {
  try { void sb.functions.invoke("trigger-rebuild", { body: { auto: true } }); } catch { /* noop */ }
}
