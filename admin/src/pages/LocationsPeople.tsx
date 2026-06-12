import { useEffect, useState } from "react";
import { sb } from "../lib/supabase";
import { useToast } from "../lib/toast";
import MapPicker from "../components/MapPicker";

interface Location {
  id: string; slug: string; name: string;
  address: string | null; city: string | null; cap: string | null; province: string | null;
  phone: string | null; email: string | null; hours_text: string | null;
  lat: number | null; lng: number | null;
  is_primary: boolean; sort_order: number;
}
interface Person {
  id: string; slug: string; name: string; role: string;
  email: string | null; phone: string | null; is_public: boolean; sort_order: number;
}

export default function LocationsPeople() {
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Sedi & Persone</h1>
          <p className="sub">Le <strong>Sedi</strong> sono mostrate sul sito (contatti, footer, mappa). Le <strong>Persone</strong> sono solo per uso interno (assegnazione di lead e prodotti): <strong>non</strong> vengono pubblicate sul sito.</p>
        </div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20 }}>
        <LocationsPanel />
        <PeoplePanel />
      </div>
    </>
  );
}

export function LocationsPanel() {
  const toast = useToast();
  const [rows, setRows] = useState<Location[] | null>(null);
  const [editing, setEditing] = useState<Partial<Location> | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    const { data, error } = await sb.from("locations").select("*").order("sort_order");
    if (error) setError(error.message); else setRows((data ?? []) as Location[]);
  }
  useEffect(() => { load(); }, []);

  async function save() {
    if (!editing || !editing.name) return;
    const payload = {
      name: editing.name, slug: editing.slug || undefined,
      address: editing.address || null, city: editing.city || null,
      cap: editing.cap || null, province: editing.province || null,
      phone: editing.phone || null, email: editing.email || null,
      hours_text: editing.hours_text || null,
      lat: typeof editing.lat === "number" ? editing.lat : null,
      lng: typeof editing.lng === "number" ? editing.lng : null,
      is_primary: editing.is_primary ?? false, sort_order: editing.sort_order ?? 0,
    };
    const { error } = editing.id
      ? await sb.from("locations").update(payload).eq("id", editing.id)
      : await sb.from("locations").insert(payload);
    if (error) { toast.error(error.message); return; }
    setEditing(null); load();
  }
  async function remove(id: string) {
    if (!confirm("Eliminare questa sede?")) return;
    const { error } = await sb.from("locations").delete().eq("id", id);
    if (error) toast.error(error.message); else load();
  }

  return (
    <div className="card">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h3 style={{ margin: 0 }}>Sedi</h3>
        <button className="primary" onClick={() => setEditing({ sort_order: 100 })}>+ Nuova</button>
      </div>
      {error && <div className="notice notice--err" style={{ marginTop: 12 }}>{error}</div>}
      {editing && (
        <div className="card" style={{ background: "var(--bg)", margin: "16px 0" }}>
          <div className="form-grid">
            <div className="full"><label>Nome</label><input type="text" value={editing.name ?? ""} onChange={e => setEditing({ ...editing, name: e.target.value })} /></div>
            <div className="full"><label>Indirizzo</label><input type="text" value={editing.address ?? ""} onChange={e => setEditing({ ...editing, address: e.target.value })} /></div>
            <div><label>Città</label><input type="text" value={editing.city ?? ""} onChange={e => setEditing({ ...editing, city: e.target.value })} /></div>
            <div><label>CAP</label><input type="text" value={editing.cap ?? ""} onChange={e => setEditing({ ...editing, cap: e.target.value })} /></div>
            <div><label>Provincia</label><input type="text" value={editing.province ?? ""} onChange={e => setEditing({ ...editing, province: e.target.value })} /></div>
            <div><label>Telefono</label><input type="tel" value={editing.phone ?? ""} onChange={e => setEditing({ ...editing, phone: e.target.value })} /></div>
            <div className="full"><label>Email</label><input type="email" value={editing.email ?? ""} onChange={e => setEditing({ ...editing, email: e.target.value })} /></div>
            <div className="full"><label>Orari</label><input type="text" value={editing.hours_text ?? ""} onChange={e => setEditing({ ...editing, hours_text: e.target.value })} /></div>
            <div className="full">
              <label>Posizione sulla mappa</label>
              <MapPicker
                key={editing.id ?? "new"}
                lat={typeof editing.lat === "number" ? editing.lat : null}
                lng={typeof editing.lng === "number" ? editing.lng : null}
                onChange={(lat, lng) => setEditing(prev => prev ? { ...prev, lat, lng } : prev)}
              />
            </div>
            <div>
              <label style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 0, textTransform: "none", letterSpacing: 0, color: "var(--ink)", fontSize: 14, fontWeight: 400 }}>
                <input type="checkbox" checked={!!editing.is_primary} onChange={e => setEditing({ ...editing, is_primary: e.target.checked })} style={{ width: "auto" }} />
                Sede principale
              </label>
            </div>
            <div><label>Sort</label><input type="number" value={editing.sort_order ?? 0} onChange={e => setEditing({ ...editing, sort_order: parseInt(e.target.value || "0", 10) })} /></div>
          </div>
          <div className="form-actions">
            <button className="ghost" onClick={() => setEditing(null)}>Annulla</button>
            <button className="primary" onClick={save}>Salva</button>
          </div>
        </div>
      )}
      <table className="table" style={{ marginTop: 12 }}>
        <thead><tr><th>Sede</th><th>Città</th><th></th></tr></thead>
        <tbody>
          {rows?.map(r => (
            <tr key={r.id}>
              <td><b>{r.name}</b>{r.is_primary && <span className="badge badge--green" style={{ marginLeft: 8 }}>PRINCIPALE</span>}{typeof r.lat === "number" && typeof r.lng === "number" && <span title={`${r.lat}, ${r.lng}`} style={{ marginLeft: 8 }}>📍</span>}</td>
              <td className="muted">{r.city ?? "—"}</td>
              <td className="actions">
                <button type="button" className="linklike" onClick={() => setEditing(r)}>Modifica</button>
                {" · "}
                <button type="button" className="linklike danger" onClick={() => remove(r.id)} style={{ color: "var(--danger)" }}>Elimina</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function PeoplePanel() {
  const toast = useToast();
  const [rows, setRows] = useState<Person[] | null>(null);
  const [editing, setEditing] = useState<Partial<Person> | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    const { data, error } = await sb.from("people").select("*").order("sort_order");
    if (error) setError(error.message); else setRows((data ?? []) as Person[]);
  }
  useEffect(() => { load(); }, []);

  async function save() {
    if (!editing || !editing.name || !editing.role) return;
    const payload = {
      name: editing.name, role: editing.role, slug: editing.slug || undefined,
      email: editing.email || null, phone: editing.phone || null,
      is_public: editing.is_public ?? true, sort_order: editing.sort_order ?? 0,
    };
    const { error } = editing.id
      ? await sb.from("people").update(payload).eq("id", editing.id)
      : await sb.from("people").insert(payload);
    if (error) { toast.error(error.message); return; }
    setEditing(null); load();
  }
  async function remove(id: string) {
    if (!confirm("Eliminare questa persona?")) return;
    const { error } = await sb.from("people").delete().eq("id", id);
    if (error) toast.error(error.message); else load();
  }

  return (
    <div className="card">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h3 style={{ margin: 0 }}>Persone</h3>
        <button className="primary" onClick={() => setEditing({ is_public: true, sort_order: 100 })}>+ Nuova</button>
      </div>
      {error && <div className="notice notice--err" style={{ marginTop: 12 }}>{error}</div>}
      {editing && (
        <div className="card" style={{ background: "var(--bg)", margin: "16px 0" }}>
          <div className="form-grid">
            <div><label>Nome</label><input type="text" value={editing.name ?? ""} onChange={e => setEditing({ ...editing, name: e.target.value })} /></div>
            <div><label>Ruolo</label><input type="text" value={editing.role ?? ""} onChange={e => setEditing({ ...editing, role: e.target.value })} /></div>
            <div><label>Email</label><input type="email" value={editing.email ?? ""} onChange={e => setEditing({ ...editing, email: e.target.value })} /></div>
            <div><label>Telefono</label><input type="tel" value={editing.phone ?? ""} onChange={e => setEditing({ ...editing, phone: e.target.value })} /></div>
            <div>
              <label style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 0, textTransform: "none", letterSpacing: 0, color: "var(--ink)", fontSize: 14, fontWeight: 400 }}>
                <input type="checkbox" checked={editing.is_public ?? true} onChange={e => setEditing({ ...editing, is_public: e.target.checked })} style={{ width: "auto" }} />
                Visibile sul sito
              </label>
            </div>
            <div><label>Sort</label><input type="number" value={editing.sort_order ?? 0} onChange={e => setEditing({ ...editing, sort_order: parseInt(e.target.value || "0", 10) })} /></div>
          </div>
          <div className="form-actions">
            <button className="ghost" onClick={() => setEditing(null)}>Annulla</button>
            <button className="primary" onClick={save}>Salva</button>
          </div>
        </div>
      )}
      <table className="table" style={{ marginTop: 12 }}>
        <thead><tr><th>Nome</th><th>Ruolo</th><th>Pubblica</th><th></th></tr></thead>
        <tbody>
          {rows?.map(r => (
            <tr key={r.id}>
              <td><b>{r.name}</b></td>
              <td className="muted">{r.role}</td>
              <td>{r.is_public ? "✓" : "—"}</td>
              <td className="actions">
                <button type="button" className="linklike" onClick={() => setEditing(r)}>Modifica</button>
                {" · "}
                <button type="button" className="linklike danger" onClick={() => remove(r.id)} style={{ color: "var(--danger)" }}>Elimina</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
