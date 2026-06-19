import { useEffect, useState } from "react";
import { sb } from "../lib/supabase";

// PersonPicker — scelta del REFERENTE di un programma / servizio impresa.
// Due modi (tab): dalla rubrica condivisa (public.people, gestita in
// Impostazioni → Sedi & Persone) oppure inserito a mano. La scelta rubrica si
// salva su products.contact_person_id (FK); quella manuale in
// products.data_json.contact_manual ({name,role,email,phone,whatsapp}).

export interface ContactManual {
  name?: string; role?: string; email?: string; phone?: string; whatsapp?: string;
}
interface Person { id: string; name: string; role?: string | null; email?: string | null; phone?: string | null; }

export default function PersonPicker({ personId, manual, onChangePerson, onChangeManual }: {
  personId: string | null;
  manual: ContactManual | null | undefined;
  onChangePerson: (id: string | null) => void;
  onChangeManual: (m: ContactManual | null) => void;
}) {
  const [people, setPeople] = useState<Person[]>([]);
  const hasManual = !!(manual && Object.values(manual).some(v => v && String(v).trim()));
  const [mode, setMode] = useState<"rubrica" | "manuale">(hasManual && !personId ? "manuale" : "rubrica");

  useEffect(() => {
    sb.from("people").select("*").order("name").then(({ data }: any) => {
      setPeople(((data ?? []) as any[]).map(p => ({
        id: String(p.id), name: p.name ?? p.full_name ?? "(senza nome)",
        role: p.role ?? p.title ?? null, email: p.email ?? null, phone: p.phone ?? p.tel ?? null,
      })));
    });
  }, []);

  const m = manual || {};
  function setManualField(k: keyof ContactManual, v: string) {
    onChangeManual({ ...m, [k]: v });
  }
  function switchMode(next: "rubrica" | "manuale") {
    setMode(next);
    if (next === "rubrica") onChangeManual(null);        // l'uno esclude l'altro
    else onChangePerson(null);
  }

  const chosen = people.find(p => p.id === personId);

  return (
    <div>
      <div style={{ display: "flex", gap: 4, marginBottom: 12 }}>
        <button type="button" className={mode === "rubrica" ? "primary" : "ghost"} onClick={() => switchMode("rubrica")}>Dalla rubrica</button>
        <button type="button" className={mode === "manuale" ? "primary" : "ghost"} onClick={() => switchMode("manuale")}>Inserisci a mano</button>
      </div>

      {mode === "rubrica" ? (
        <>
          <select value={personId ?? ""} onChange={e => onChangePerson(e.target.value || null)} style={{ maxWidth: 380 }}>
            <option value="">— nessun referente —</option>
            {people.map(p => <option key={p.id} value={p.id}>{p.name}{p.role ? ` — ${p.role}` : ""}</option>)}
          </select>
          {chosen && (
            <div className="muted" style={{ fontSize: 13, marginTop: 8 }}>
              {chosen.role && <div>{chosen.role}</div>}
              {chosen.email && <div>{chosen.email}</div>}
              {chosen.phone && <div>{chosen.phone}</div>}
            </div>
          )}
          <p className="sub" style={{ margin: "8px 0 0" }}>La rubrica si gestisce in <b>Impostazioni → Sedi & Persone</b>.</p>
        </>
      ) : (
        <div className="row" style={{ gap: 12, flexWrap: "wrap" }}>
          <div style={{ flex: "1 1 220px" }}><label>Nome</label><input type="text" value={m.name ?? ""} onChange={e => setManualField("name", e.target.value)} /></div>
          <div style={{ flex: "1 1 220px" }}><label>Ruolo</label><input type="text" value={m.role ?? ""} onChange={e => setManualField("role", e.target.value)} /></div>
          <div style={{ flex: "1 1 220px" }}><label>Email</label><input type="email" value={m.email ?? ""} onChange={e => setManualField("email", e.target.value)} /></div>
          <div style={{ flex: "1 1 220px" }}><label>Telefono</label><input type="text" value={m.phone ?? ""} onChange={e => setManualField("phone", e.target.value)} /></div>
          <div style={{ flex: "1 1 220px" }}><label>WhatsApp</label><input type="text" value={m.whatsapp ?? ""} onChange={e => setManualField("whatsapp", e.target.value)} /></div>
        </div>
      )}
    </div>
  );
}
