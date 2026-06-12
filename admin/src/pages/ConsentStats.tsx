// ConsentStats — dashboard statistiche del registro consensi GDPR.
//
// Lazy-loaded da ConsentRegister (React.lazy + Suspense) perché importa
// recharts (pesante): il bundle del grafico si carica SOLO quando si apre la
// tab Statistiche. Riusa il dataset GIÀ fetchato da ConsentRegister (passato
// come prop `rows`) — nessuna query aggiuntiva, nessuna RPC.

import { useMemo } from "react";
import {
  ResponsiveContainer, PieChart, Pie, Cell, Legend, Tooltip,
  LineChart, Line, XAxis, YAxis, CartesianGrid,
  BarChart, Bar,
} from "recharts";

// Forma minima dei lead di cui le stats hanno bisogno (sottoinsieme di Row di
// ConsentRegister). `any[]` in firma per non accoppiare i due file.
interface LeadLike {
  created_at: string;
  gdpr_consent: boolean;
  gdpr_consent_version: number | null;
  marketing_consent: boolean;
  source: string | null;
  contact_forms: { name: string } | null;
}

const GREEN = "#205C16";
const RED = "#910810";
const GRAY = "#9aa0a6";

const MONTHS_IT = ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"];

function Kpi({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="card" style={{ flex: 1, minWidth: 160 }}>
      <div className="muted" style={{ fontSize: 12, textTransform: "uppercase", letterSpacing: .4 }}>{label}</div>
      <div style={{ fontSize: 30, fontWeight: 700, lineHeight: 1.1, marginTop: 4 }}>{value}</div>
      {sub && <div className="muted" style={{ fontSize: 12, marginTop: 2 }}>{sub}</div>}
    </div>
  );
}

export default function ConsentStats({ rows }: { rows: LeadLike[] }) {
  const stats = useMemo(() => {
    const total = rows.length;
    const withMkt = rows.filter(r => r.marketing_consent).length;
    const withPrivacy = rows.filter(r => r.gdpr_consent).length;
    const pct = (n: number) => total ? Math.round((n / total) * 100) : 0;

    // Trend per mese (ordine cronologico crescente)
    const byMonth = new Map<string, number>();
    for (const r of rows) {
      const d = new Date(r.created_at);
      if (isNaN(d.getTime())) continue;
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      byMonth.set(key, (byMonth.get(key) || 0) + 1);
    }
    const trend = Array.from(byMonth.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([k, v]) => {
        const [y, m] = k.split("-");
        return { mese: `${MONTHS_IT[Number(m) - 1]} ${y.slice(2)}`, consensi: v };
      });

    // Per provenienza (top 8)
    const bySource = new Map<string, number>();
    for (const r of rows) {
      const s = (r.source || r.contact_forms?.name || "—").trim() || "—";
      bySource.set(s, (bySource.get(s) || 0) + 1);
    }
    const sources = Array.from(bySource.entries())
      .sort((a, b) => b[1] - a[1]).slice(0, 8)
      .map(([fonte, n]) => ({ fonte, lead: n }));

    // Per versione privacy
    const byVer = new Map<string, number>();
    for (const r of rows) {
      const v = r.gdpr_consent_version != null ? `v${r.gdpr_consent_version}` : "n/d";
      byVer.set(v, (byVer.get(v) || 0) + 1);
    }
    const versions = Array.from(byVer.entries()).sort((a, b) => a[0].localeCompare(b[0]));

    const marketingPie = [
      { name: "Con marketing", value: withMkt },
      { name: "Senza marketing", value: total - withMkt },
    ];

    return { total, withMkt, withPrivacy, pct, trend, sources, versions, marketingPie };
  }, [rows]);

  if (stats.total === 0) {
    return <div className="card"><p className="muted" style={{ margin: 0 }}>Nessun consenso ancora raccolto: le statistiche compariranno appena i form generano i primi lead.</p></div>;
  }

  return (
    <>
      <div className="row" style={{ gap: 16, flexWrap: "wrap", marginBottom: 16 }}>
        <Kpi label="Lead totali" value={String(stats.total)} sub="consensi registrati" />
        <Kpi label="Consenso privacy" value={`${stats.pct(stats.withPrivacy)}%`} sub={`${stats.withPrivacy} su ${stats.total}`} />
        <Kpi label="Consenso marketing" value={`${stats.pct(stats.withMkt)}%`} sub={`${stats.withMkt} opt-in`} />
        <Kpi label="Versioni privacy" value={String(stats.versions.length)} sub={stats.versions.map(([v, n]) => `${v}: ${n}`).join(" · ")} />
      </div>

      <div className="row" style={{ gap: 16, flexWrap: "wrap" }}>
        <div className="card" style={{ flex: 1, minWidth: 300 }}>
          <h3 style={{ marginTop: 0 }}>Consenso marketing</h3>
          <ResponsiveContainer width="100%" height={260}>
            <PieChart>
              <Pie data={stats.marketingPie} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={90} label>
                <Cell fill={GREEN} />
                <Cell fill={GRAY} />
              </Pie>
              <Tooltip />
              <Legend />
            </PieChart>
          </ResponsiveContainer>
        </div>

        <div className="card" style={{ flex: 2, minWidth: 360 }}>
          <h3 style={{ marginTop: 0 }}>Andamento mensile</h3>
          <ResponsiveContainer width="100%" height={260}>
            <LineChart data={stats.trend} margin={{ top: 8, right: 16, bottom: 8, left: -16 }}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="mese" fontSize={12} />
              <YAxis allowDecimals={false} fontSize={12} />
              <Tooltip />
              <Line type="monotone" dataKey="consensi" stroke={GREEN} strokeWidth={2} dot={{ r: 3 }} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <h3 style={{ marginTop: 0 }}>Consensi per provenienza (top 8)</h3>
        <ResponsiveContainer width="100%" height={Math.max(160, stats.sources.length * 38)}>
          <BarChart data={stats.sources} layout="vertical" margin={{ top: 4, right: 24, bottom: 4, left: 24 }}>
            <CartesianGrid strokeDasharray="3 3" horizontal={false} />
            <XAxis type="number" allowDecimals={false} fontSize={12} />
            <YAxis type="category" dataKey="fonte" width={160} fontSize={12} />
            <Tooltip />
            <Bar dataKey="lead" fill={RED} radius={[0, 4, 4, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </>
  );
}
