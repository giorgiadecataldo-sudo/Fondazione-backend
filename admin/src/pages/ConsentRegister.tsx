// ConsentRegister — registro dei consensi GDPR esportabile (feedback colleghi).
//
// Legge dalla tabella leads i campi di consenso (gdpr_consent + _at + _version,
// marketing_consent + _at, source). Filtri lato client su un fetch unico
// (i lead di una vetrina sono nell'ordine delle migliaia, gestibili in memoria).
// Export CSV generato client-side (Blob), niente edge function dedicata.

import { useEffect, useMemo, useState, lazy, Suspense } from "react";
import { sb } from "../lib/supabase";

// recharts è pesante → la dashboard si carica solo aprendo la tab Statistiche.
const ConsentStats = lazy(() => import("./ConsentStats"));

interface Row {
  id: string;
  name: string;
  email: string;
  created_at: string;
  gdpr_consent: boolean;
  gdpr_consent_at: string | null;
  gdpr_consent_version: number | null;
  marketing_consent: boolean;
  marketing_consent_at: string | null;
  source: string | null;
  contact_forms: { name: string } | null;
}

type ConsentFilter = "tutti" | "marketing" | "no_marketing";

const SELECT =
  "id, name, email, created_at, gdpr_consent, gdpr_consent_at, gdpr_consent_version, " +
  "marketing_consent, marketing_consent_at, source, contact_forms(name)";

function fmt(ts: string | null): string {
  return ts ? new Date(ts).toLocaleString("it-IT") : "";
}

// CSV robusto: ogni campo quotato, apici raddoppiati. Sep ";" (Excel IT) + BOM
// così Excel apre con encoding UTF-8 corretto e separa le colonne.
function toCsv(rows: Row[]): string {
  const headers = [
    "Nome", "Email", "Data richiesta", "Consenso privacy", "Data consenso privacy",
    "Versione privacy", "Consenso marketing", "Data consenso marketing", "Provenienza", "Form",
  ];
  const cell = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const lines = [headers.map(cell).join(";")];
  for (const r of rows) {
    lines.push([
      r.name, r.email, fmt(r.created_at),
      r.gdpr_consent ? "Sì" : "No", fmt(r.gdpr_consent_at),
      r.gdpr_consent_version != null ? `v${r.gdpr_consent_version}` : "",
      r.marketing_consent ? "Sì" : "No", fmt(r.marketing_consent_at),
      r.source ?? "", r.contact_forms?.name ?? "",
    ].map(cell).join(";"));
  }
  return "﻿" + lines.join("\r\n");
}

export default function ConsentRegister() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [consent, setConsent] = useState<ConsentFilter>("tutti");
  const [q, setQ] = useState("");
  const [from, setFrom] = useState("");
  const [tab, setTab] = useState<"registro" | "stats">("registro");

  useEffect(() => {
    sb.from("leads").select(SELECT).order("created_at", { ascending: false }).limit(5000)
      .then(({ data, error }) => {
        if (error) setError(error.message);
        else setRows((data ?? []) as unknown as Row[]);
      });
  }, []);

  const filtered = useMemo(() => {
    if (!rows) return [];
    const needle = q.trim().toLowerCase();
    const fromTs = from ? new Date(from).getTime() : null;
    return rows.filter(r => {
      if (consent === "marketing" && !r.marketing_consent) return false;
      if (consent === "no_marketing" && r.marketing_consent) return false;
      if (fromTs && new Date(r.created_at).getTime() < fromTs) return false;
      if (needle && !((r.email || "") + " " + (r.name || "")).toLowerCase().includes(needle)) return false;
      return true;
    });
  }, [rows, consent, q, from]);

  function exportCsv() {
    const blob = new Blob([toCsv(filtered)], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `registro-consensi-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>🛡️ Registro consensi (GDPR)</h1>
          <p className="sub">Consensi privacy e marketing raccolti dai form del sito. Esportabile in CSV per il Garante.</p>
        </div>
        {tab === "registro" && (
          <button className="primary" onClick={exportCsv} disabled={!filtered.length}>⬇ Esporta CSV{filtered.length ? ` (${filtered.length})` : ""}</button>
        )}
      </div>

      {error && <div className="notice notice--err">{error}</div>}

      <div className="tabs" style={{ display: "flex", gap: 4, borderBottom: "1px solid var(--line)", marginBottom: 16 }}>
        <button className={tab === "registro" ? "primary" : "ghost"} onClick={() => setTab("registro")} style={{ borderRadius: "6px 6px 0 0" }}>📋 Registro</button>
        <button className={tab === "stats" ? "primary" : "ghost"} onClick={() => setTab("stats")} style={{ borderRadius: "6px 6px 0 0" }}>📊 Statistiche</button>
      </div>

      {tab === "registro" && (<>
        <div className="card" style={{ marginBottom: 16 }}>
          <div className="row" style={{ gap: 16, flexWrap: "wrap" }}>
            <div>
              <label>Consenso</label>
              <select value={consent} onChange={e => setConsent(e.target.value as ConsentFilter)}>
                <option value="tutti">Tutti</option>
                <option value="marketing">Solo con consenso marketing</option>
                <option value="no_marketing">Solo senza marketing</option>
              </select>
            </div>
            <div>
              <label>Dal</label>
              <input type="date" value={from} onChange={e => setFrom(e.target.value)} />
            </div>
            <div style={{ flex: 1, minWidth: 200 }}>
              <label>Cerca (nome / email)</label>
              <input type="text" value={q} onChange={e => setQ(e.target.value)} placeholder="es. mario@…" />
            </div>
          </div>
        </div>

        <div className="card" style={{ padding: 0 }}>
          <table className="table">
            <thead>
              <tr>
                <th>Nome</th><th>Email</th><th>Data</th>
                <th>Privacy</th><th>Marketing</th><th>Provenienza</th>
              </tr>
            </thead>
            <tbody>
              {rows === null && <tr><td colSpan={6} style={{ textAlign: "center", padding: 32 }} className="muted">Caricamento…</td></tr>}
              {rows !== null && filtered.length === 0 && <tr><td colSpan={6} style={{ textAlign: "center", padding: 32 }} className="muted">Nessun consenso corrisponde ai filtri.</td></tr>}
              {filtered.map(r => (
                <tr key={r.id}>
                  <td><b>{r.name}</b></td>
                  <td>{r.email}</td>
                  <td className="muted" style={{ whiteSpace: "nowrap", fontSize: 13 }}>{fmt(r.created_at)}</td>
                  <td>{r.gdpr_consent ? "✓" : "✗"}{r.gdpr_consent_version != null && <span className="muted" style={{ fontSize: 12 }}> v{r.gdpr_consent_version}</span>}</td>
                  <td>{r.marketing_consent ? <span className="badge badge--green">✓ Sì</span> : <span className="badge badge--gray">No</span>}</td>
                  <td className="muted" style={{ fontSize: 13 }}>{r.source ?? r.contact_forms?.name ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </>)}

      {tab === "stats" && (
        rows === null
          ? <div className="card"><p className="muted" style={{ margin: 0 }}>Caricamento…</p></div>
          : <Suspense fallback={<div className="card"><p className="muted" style={{ margin: 0 }}>Caricamento grafici…</p></div>}>
              <ConsentStats rows={rows} />
            </Suspense>
      )}
    </>
  );
}
