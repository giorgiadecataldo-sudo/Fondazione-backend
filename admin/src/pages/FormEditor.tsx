import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { sb } from "../lib/supabase";

// Field palette — keys MUST match build.py CONTACT_FIELD_PALETTE + leads.js
// PALETTE + contact_forms.fields jsonb (migration 0013). Do not rename.
const PALETTE: { key: string; label: string }[] = [
  { key: "nome",      label: "Nome" },
  { key: "cognome",   label: "Cognome" },
  { key: "email",     label: "Mail" },
  { key: "telefono",  label: "Telefono" },
  { key: "piva",      label: "Partita IVA" },
  { key: "azienda",   label: "Azienda" },
  { key: "oggetto",   label: "Oggetto" },
  { key: "tipologia", label: "Tipologia (tendina)" },
  { key: "messaggio", label: "Messaggio" },
];

// Mount slots build.py emits (data-contact-form-slot). A form renders in a slot
// listed in its placements; if several forms claim a slot the highest
// sort_order (enabled) wins.
const SLOTS: { key: string; label: string }[] = [
  { key: "contatti",                  label: "Pagina Contatti" },
  { key: "servizi",                   label: "Servizi" },
  { key: "assistenza",                label: "Assistenza" },
  { key: "finanziamenti",             label: "Finanziamenti" },
  { key: "agricoltura-di-precisione", label: "Agricoltura di precisione" },
  { key: "ricambi",                   label: "Ricambi" },
  { key: "ricambi-agri-ravagnolo",    label: "Ricambi Agri Ravagnolo" },
  { key: "prodotto",                  label: "Scheda prodotto (PDP)" },
  { key: "marchio",                   label: "Pagine marchio" },
];

const DEFAULT_TIPOLOGIA = ["Usato", "Nuovo", "Noleggio", "Ricambi", "Assistenza", "Officina", "Finanziamenti", "Altro"];

type FieldCfg = { enabled: boolean; required: boolean };

function defaultFields(): Record<string, FieldCfg> {
  const f: Record<string, FieldCfg> = {};
  for (const { key } of PALETTE) f[key] = { enabled: false, required: false };
  for (const key of ["nome", "cognome", "email", "messaggio"]) f[key] = { enabled: true, required: true };
  return f;
}

function slugify(s: string): string {
  return s.toLowerCase().trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

export default function FormEditor() {
  const { id } = useParams();
  const isNew = !id || id === "new";
  const nav = useNavigate();

  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [title, setTitle] = useState("");
  const [enabled, setEnabled] = useState(true);
  const [sortOrder, setSortOrder] = useState(0);
  const [fields, setFields] = useState<Record<string, FieldCfg>>(defaultFields());
  // 1.71.0 (HB-32): false = il form usa markup bespoke (niente palette data-field) →
  // i toggle campo sarebbero INERTI sul sito → nascondiamo la card per non illudere
  // (es. il form candidatura "lavora-con-noi", is_recruitment + fields_managed=false).
  const [fieldsManaged, setFieldsManaged] = useState(true);
  const [tipologiaText, setTipologiaText] = useState(DEFAULT_TIPOLOGIA.join("\n"));
  const [placements, setPlacements] = useState<string[]>([]);
  const [recipientEmail, setRecipientEmail] = useState("");
  const [recipientCcText, setRecipientCcText] = useState("");
  const [useDefaultAutoreply, setUseDefaultAutoreply] = useState(true);
  const [autoreplySubject, setAutoreplySubject] = useState("");
  const [autoreplyBody, setAutoreplyBody] = useState("");

  const [slugTouched, setSlugTouched] = useState(false);
  const [loading, setLoading] = useState(!isNew);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isNew) return;
    (async () => {
      const { data, error } = await sb
        .from("contact_forms")
        .select("*, contact_form_routing(recipient_email, recipient_cc, autoreply_subject, autoreply_body)")
        .eq("id", id!)
        .single();
      if (error) { setError(error.message); setLoading(false); return; }
      setName(data.name ?? "");
      setSlug(data.slug ?? "");
      setTitle(data.title ?? "");
      setEnabled(!!data.enabled);
      setSortOrder(data.sort_order ?? 0);
      // Merge stored fields over the palette default so a newly added palette
      // key is never missing from an older row.
      setFields({ ...defaultFields(), ...(data.fields ?? {}) });
      setFieldsManaged(data.fields_managed !== false);   // HB-32: default managed (retro-compat)
      setTipologiaText((data.tipologia_options ?? DEFAULT_TIPOLOGIA).join("\n"));
      setPlacements(data.placements ?? []);
      const r = data.contact_form_routing as any;
      setRecipientEmail(r?.recipient_email ?? "");
      setRecipientCcText((r?.recipient_cc ?? []).join(", "));
      const hasOverride = !!(r?.autoreply_subject || r?.autoreply_body);
      setUseDefaultAutoreply(!hasOverride);
      setAutoreplySubject(r?.autoreply_subject ?? "");
      setAutoreplyBody(r?.autoreply_body ?? "");
      setLoading(false);
    })();
    /* eslint-disable-next-line */
  }, [id]);

  const effectiveSlug = useMemo(
    () => (slugTouched || !isNew ? slug : slugify(name)),
    [slug, name, slugTouched, isNew],
  );

  function setField(key: string, patch: Partial<FieldCfg>) {
    setFields(prev => {
      const next = { ...prev, [key]: { ...prev[key], ...patch } };
      // Disabling a field also clears its "required".
      if (patch.enabled === false) next[key].required = false;
      return next;
    });
  }
  function togglePlacement(key: string) {
    setPlacements(prev => prev.includes(key) ? prev.filter(p => p !== key) : [...prev, key]);
  }

  async function save() {
    setError(null);
    if (!name.trim()) { setError("Il nome è obbligatorio."); return; }
    if (!effectiveSlug) { setError("Lo slug è obbligatorio."); return; }
    if (!recipientEmail.trim()) { setError("L'email di destinazione è obbligatoria."); return; }
    setSaving(true);

    const formPayload = {
      name: name.trim(),
      slug: effectiveSlug,
      title: title.trim() || null,
      enabled,
      sort_order: sortOrder,
      fields,
      tipologia_options: tipologiaText.split("\n").map(s => s.trim()).filter(Boolean),
      placements,
    };

    let formId = id;
    if (isNew) {
      const { data, error } = await sb.from("contact_forms").insert(formPayload).select("id").single();
      if (error) { setError(error.message); setSaving(false); return; }
      formId = data.id;
    } else {
      const { error } = await sb.from("contact_forms").update(formPayload).eq("id", id!);
      if (error) { setError(error.message); setSaving(false); return; }
    }

    const routingPayload = {
      contact_form_id: formId,
      recipient_email: recipientEmail.trim(),
      recipient_cc: recipientCcText.split(/[,\n]/).map(s => s.trim()).filter(Boolean),
      autoreply_subject: useDefaultAutoreply ? null : (autoreplySubject.trim() || null),
      autoreply_body: useDefaultAutoreply ? null : (autoreplyBody.trim() || null),
    };
    const { error: rErr } = await sb.from("contact_form_routing")
      .upsert(routingPayload, { onConflict: "contact_form_id" });
    setSaving(false);
    if (rErr) { setError(rErr.message); return; }
    nav("/forms");
  }

  if (loading) return <div className="muted">Caricamento…</div>;

  return (
    <>
      <div className="page-head">
        <div>
          <Link to="/forms" className="muted" style={{ fontSize: 13 }}>← Tutti i form</Link>
          <h1 style={{ marginTop: 4 }}>{isNew ? "Nuovo form" : name || "Form"}</h1>
        </div>
        <button className="primary" onClick={save} disabled={saving}>
          {saving ? "Salvataggio…" : "Salva form"}
        </button>
      </div>

      {error && <div className="notice notice--err">{error}</div>}

      <div style={{ display: "grid", gridTemplateColumns: "1fr 340px", gap: 20 }}>
        <div>
          {/* Anagrafica */}
          <div className="card">
            <h3 style={{ margin: "0 0 12px" }}>Dati del form</h3>
            <label>Nome (interno)</label>
            <input value={name} onChange={e => setName(e.target.value)} placeholder="Es. Form Finanziamenti" />
            <label style={{ marginTop: 12 }}>Slug (chiave tecnica)</label>
            <input value={effectiveSlug}
                   onChange={e => { setSlugTouched(true); setSlug(slugify(e.target.value)); }}
                   placeholder="es. finanziamenti" />
            <p className="muted" style={{ fontSize: 12, marginTop: 4 }}>Identificatore univoco usato dal sito. Modificalo con cautela su form già pubblicati.</p>
            <label style={{ marginTop: 12 }}>Titolo mostrato sul sito (H2)</label>
            <input value={title} onChange={e => setTitle(e.target.value)} placeholder="Es. Contattaci per maggiori informazioni" />
            <p className="muted" style={{ fontSize: 12, marginTop: 4 }}>Compare sopra il form. Se vuoto, viene usato il titolo impostato nell'editor di pagina.</p>
          </div>

          {/* Campi */}
          <div className="card">
            <h3 style={{ margin: "0 0 4px" }}>Campi del modulo</h3>
            {!fieldsManaged ? (
              <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>
                Questo modulo usa un <b>markup non standard</b> del sito (campi senza la palette
                <code>data-field</code>): i toggle dei campi verrebbero ignorati dal sito, quindi non
                sono mostrati qui per non illudere. I campi si modificano nel codice del sito. Restano
                gestibili qui: email di destinazione, risposta automatica, attivo/spento, titolo.
              </p>
            ) : (<>
            <p className="muted" style={{ fontSize: 13, marginTop: 0, marginBottom: 12 }}>Scegli quali campi mostrare e quali rendere obbligatori.</p>
            <table className="table" style={{ margin: 0 }}>
              <thead>
                <tr><th>Campo</th><th style={{ width: 90, textAlign: "center" }}>Mostra</th><th style={{ width: 110, textAlign: "center" }}>Obbligatorio</th></tr>
              </thead>
              <tbody>
                {PALETTE.map(({ key, label }) => (
                  <tr key={key}>
                    <td>{label}</td>
                    <td style={{ textAlign: "center" }}>
                      <input type="checkbox" style={{ width: "auto" }}
                             checked={fields[key]?.enabled ?? false}
                             onChange={e => setField(key, { enabled: e.target.checked })} />
                    </td>
                    <td style={{ textAlign: "center" }}>
                      <input type="checkbox" style={{ width: "auto" }}
                             disabled={!fields[key]?.enabled}
                             checked={fields[key]?.required ?? false}
                             onChange={e => setField(key, { required: e.target.checked })} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {fields.tipologia?.enabled && (
              <div style={{ marginTop: 16 }}>
                <label>Opzioni tendina «Tipologia» (una per riga)</label>
                <textarea rows={6} value={tipologiaText} onChange={e => setTipologiaText(e.target.value)} />
              </div>
            )}
            </>)}
          </div>

          {/* Risposta automatica */}
          <div className="card">
            <h3 style={{ margin: "0 0 12px" }}>Risposta automatica</h3>
            <label style={{ display: "flex", alignItems: "center", gap: 8, textTransform: "none", letterSpacing: 0, color: "var(--ink)", fontSize: 14, fontWeight: 400 }}>
              <input type="checkbox" checked={useDefaultAutoreply} onChange={e => setUseDefaultAutoreply(e.target.checked)} style={{ width: "auto" }} />
              Usa la risposta automatica predefinita (uguale per tutti i form)
            </label>
            <p className="muted" style={{ fontSize: 12, marginTop: 4 }}>Il testo predefinito si modifica in <Link to="/settings">Impostazioni sito</Link>.</p>
            {!useDefaultAutoreply && (
              <div style={{ marginTop: 12 }}>
                <label>Oggetto email</label>
                <input value={autoreplySubject} onChange={e => setAutoreplySubject(e.target.value)} placeholder="Abbiamo ricevuto la tua richiesta" />
                <label style={{ marginTop: 12 }}>Testo</label>
                <textarea rows={6} value={autoreplyBody} onChange={e => setAutoreplyBody(e.target.value)} placeholder="Grazie per averci contattato…" />
              </div>
            )}
          </div>
        </div>

        <aside>
          <div className="card">
            <h3 style={{ margin: "0 0 12px" }}>Pubblicazione</h3>
            <label style={{ display: "flex", alignItems: "center", gap: 8, textTransform: "none", letterSpacing: 0, color: "var(--ink)", fontSize: 14, fontWeight: 400 }}>
              <input type="checkbox" checked={enabled} onChange={e => setEnabled(e.target.checked)} style={{ width: "auto" }} />
              Form attivo
            </label>
            <label style={{ marginTop: 12 }}>Priorità (sort)</label>
            <input type="number" value={sortOrder} onChange={e => setSortOrder(parseInt(e.target.value || "0", 10))} style={{ width: "auto" }} />
            <p className="muted" style={{ fontSize: 12, marginTop: 4 }}>Se più form condividono uno slot, vince quello con priorità più alta.</p>
          </div>

          <div className="card">
            <h3 style={{ margin: "0 0 12px" }}>Email di destinazione</h3>
            <label>Indirizzo principale</label>
            <input type="email" value={recipientEmail} onChange={e => setRecipientEmail(e.target.value)} placeholder="commerciale1@agriravagnolo.it" />
            <label style={{ marginTop: 12 }}>In copia (CC) — separati da virgola</label>
            <input value={recipientCcText} onChange={e => setRecipientCcText(e.target.value)} placeholder="info@agriravagnolo.it" />
          </div>

          <div className="card">
            <h3 style={{ margin: "0 0 12px" }}>Posizionamento</h3>
            <p className="muted" style={{ fontSize: 12, marginTop: 0 }}>In quali pagine compare questo form.</p>
            {SLOTS.map(({ key, label }) => (
              <label key={key} style={{ display: "flex", alignItems: "center", gap: 8, textTransform: "none", letterSpacing: 0, color: "var(--ink)", fontSize: 14, fontWeight: 400, marginBottom: 6 }}>
                <input type="checkbox" style={{ width: "auto" }}
                       checked={placements.includes(key)}
                       onChange={() => togglePlacement(key)} />
                {label}
              </label>
            ))}
          </div>
        </aside>
      </div>
    </>
  );
}
