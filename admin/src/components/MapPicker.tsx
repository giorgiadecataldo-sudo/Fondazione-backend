// MapPicker — interactive coordinate picker for a single location pin.
//
// Used inside LocationsPeople (the "Sedi" editor). The client clicks on the
// map (or drags the existing marker) to set lat/lng for that sede. Those
// coordinates feed public.locations.lat/lng, which the public site reads to
// render the DB-driven Leaflet map on /contatti and /servizi/assistenza
// (see scripts/build.py initLocationsMap — single source of truth).
//
// Leaflet is loaded from the same CDN + SRI hash the public site pins, so:
//   - no extra npm dependency / bundle bloat,
//   - admin + public never drift on the Leaflet version.
//
// Stateless contract: this component never writes to the DB. It just calls
// onChange(lat,lng) (or onChange(null,null) when the pin is removed); the
// parent owns persistence. Remount it per sede with a React `key` so the
// map re-initialises from the right coordinates.

import { useEffect, useRef, useState } from "react";

interface Props {
  lat: number | null;
  lng: number | null;
  onChange: (lat: number | null, lng: number | null) => void;
}

// Default view when a sede has no pin yet: the area Agri Ravagnolo serves
// (Friuli–Veneto), so the client can immediately find their town and click.
const DEFAULT_CENTER: [number, number] = [45.9, 12.8];
const DEFAULT_ZOOM = 8;

// Single shared Leaflet loader (mirrors catalog.js ensureLeaflet).
let leafletPromise: Promise<any> | null = null;
function loadLeaflet(): Promise<any> {
  const w = window as any;
  if (w.L) return Promise.resolve(w.L);
  if (leafletPromise) return leafletPromise;
  leafletPromise = new Promise((resolve, reject) => {
    if (!document.querySelector("link[data-leaflet]")) {
      const lk = document.createElement("link");
      lk.rel = "stylesheet";
      lk.setAttribute("data-leaflet", "");
      lk.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
      lk.integrity = "sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=";
      lk.crossOrigin = "";
      document.head.appendChild(lk);
    }
    const sc = document.createElement("script");
    sc.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
    sc.integrity = "sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=";
    sc.crossOrigin = "";
    sc.setAttribute("data-leaflet", "");
    sc.onload = () => resolve((window as any).L);
    sc.onerror = () => reject(new Error("leaflet load failed"));
    document.head.appendChild(sc);
  });
  return leafletPromise;
}

function pinIcon(L: any) {
  return L.icon({
    iconUrl:
      "data:image/svg+xml;utf8," +
      encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 44"><path fill="#205C16" d="M16 0a14 14 0 0 0-14 14c0 10.5 14 30 14 30s14-19.5 14-30A14 14 0 0 0 16 0z"/><circle cx="16" cy="14" r="5.5" fill="#fff"/></svg>'
      ),
    iconSize: [32, 44],
    iconAnchor: [16, 44],
  });
}

export default function MapPicker({ lat, lng, onChange }: Props) {
  const boxRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<any>(null);
  const markerRef = useRef<any>(null);
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(
    typeof lat === "number" && typeof lng === "number" ? { lat, lng } : null
  );
  const [err, setErr] = useState(false);

  useEffect(() => {
    let cancelled = false;
    loadLeaflet()
      .then((L) => {
        if (cancelled || !boxRef.current || mapRef.current) return;
        const start =
          coords ? ([coords.lat, coords.lng] as [number, number]) : DEFAULT_CENTER;
        const map = L.map(boxRef.current, { scrollWheelZoom: false }).setView(
          start,
          coords ? 14 : DEFAULT_ZOOM
        );
        L.tileLayer(
          "https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png",
          {
            maxZoom: 19,
            subdomains: "abcd",
            attribution:
              '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>',
          }
        ).addTo(map);
        mapRef.current = map;

        const place = (la: number, ln: number) => {
          la = Math.round(la * 1e6) / 1e6;
          ln = Math.round(ln * 1e6) / 1e6;
          if (!markerRef.current) {
            markerRef.current = L.marker([la, ln], {
              icon: pinIcon(L),
              draggable: true,
            }).addTo(map);
            markerRef.current.on("dragend", () => {
              const p = markerRef.current.getLatLng();
              place(p.lat, p.lng);
            });
          } else {
            markerRef.current.setLatLng([la, ln]);
          }
          setCoords({ lat: la, lng: ln });
          onChange(la, ln);
        };

        if (coords) place(coords.lat, coords.lng);
        map.on("click", (e: any) => place(e.latlng.lat, e.latlng.lng));
        setTimeout(() => map.invalidateSize(), 60);
      })
      .catch(() => !cancelled && setErr(true));

    return () => {
      cancelled = true;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        markerRef.current = null;
      }
    };
    // Mount-only: parent remounts via `key` per sede, so props are read once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function clearPin() {
    if (markerRef.current && mapRef.current) {
      mapRef.current.removeLayer(markerRef.current);
      markerRef.current = null;
    }
    setCoords(null);
    onChange(null, null);
  }

  if (err) {
    return (
      <div className="notice notice--warn">
        Mappa non disponibile (Leaflet non caricato). Le coordinate restano
        modificabili salvando la sede senza pin.
      </div>
    );
  }

  return (
    <div>
      <div
        ref={boxRef}
        className="map-picker"
        aria-label="Mappa per posizionare la sede"
      />
      <div
        className="row"
        style={{ justifyContent: "space-between", marginTop: 8, gap: 8 }}
      >
        <span className="muted" style={{ fontSize: 13 }}>
          {coords
            ? `📍 ${coords.lat}, ${coords.lng}`
            : "Clicca sulla mappa per posizionare il pin della sede."}
        </span>
        {coords && (
          <a
            onClick={clearPin}
            style={{ cursor: "pointer", color: "var(--danger, #a00)" }}
          >
            Rimuovi pin
          </a>
        )}
      </div>
    </div>
  );
}
