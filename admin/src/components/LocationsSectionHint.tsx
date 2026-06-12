// LocationsSectionHint — info banner shown inside a PageEditor band whose
// schema declares `manages: "locations"` (the "Sezione mappa" of contatti /
// servizi/assistenza).
//
// WHY this exists: that band's editable fields (map_h2 / map_sub) cover only the
// TEXT around the map. The map itself is a DB-driven Leaflet component — a bare
// <div data-locations-map> in build.py, hydrated at runtime from public.locations
// — so it carries no data-pf-* binding and is NOT a page-copy field. The pins are
// managed centrally in Impostazioni → "Sedi & Persone" (shared by all three
// pages), not per-page. Without this hint the editor only sees two text inputs
// and reasonably wonders "where's the map?". We surface a live sedi count + a
// deep-link to the right manager.
//
// Read-only: this component never writes. SELECT on public.locations is already
// public (the site map fetches it with the anon key), so an authenticated admin
// always can. Degrades gracefully: while loading / on error it still shows the
// note + link, just without the count.

import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { sb } from "../lib/supabase";

interface Sede { name: string | null; city: string | null; }

export default function LocationsSectionHint() {
  const [sedi, setSedi] = useState<Sede[] | null>(null);

  useEffect(() => {
    let alive = true;
    sb.from("locations")
      .select("name,city")
      .order("sort_order")
      .then(({ data, error }) => { if (alive && !error) setSedi(data ?? []); });
      // on error: leave `sedi` null → renders the generic "le sedi" phrasing,
      // never a misleading "0 sedi".
    return () => { alive = false; };
  }, []);

  // Prefer the city label (cleaner than the full "Sede di …" name), fall back to name.
  const labels = (sedi ?? [])
    .map(s => (s.city || s.name || "").trim())
    .filter(Boolean);
  const count = sedi?.length ?? 0;
  const names = labels.length ? ` (${labels.join(", ")})` : "";
  const sediPhrase = sedi === null
    ? "le sedi"
    : `${count} ${count === 1 ? "sede" : "sedi"}${names}`;

  return (
    <p className="muted" style={{ fontSize: 13, margin: "0 0 16px", lineHeight: 1.5 }}>
      🗺️ La mappa mostra <b>{sediPhrase}</b> gestite in «Sedi &amp; Persone»:
      qui modifichi solo il titolo e il sottotitolo della fascia, non i pin.{" "}
      <Link to="/settings?tab=sedi">Gestisci le sedi →</Link>
    </p>
  );
}
