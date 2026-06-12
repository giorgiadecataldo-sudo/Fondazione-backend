import { useSearchParams } from "react-router-dom";
import AdminUsers from "./AdminUsers";
import AuditLog from "./AuditLog";

// Tab shell that folds the former standalone "Attività" (/audit) page INTO the
// "Utenti" area as a second tab — both are super-only admin surfaces. The area
// owns the single page-head/h1; the children render `embedded` (no own header).
// The active tab lives in the URL (?tab=audit) so it's deep-linkable and the old
// /audit route can redirect to /users?tab=audit (App.tsx) without losing links.
// Tab markup mirrors the existing convention in SiteSettings/PageEditor.
type Tab = "users" | "audit";

export default function AdminUsersArea() {
  const [params, setParams] = useSearchParams();
  const tab: Tab = params.get("tab") === "audit" ? "audit" : "users";
  function setTab(t: Tab) {
    setParams(t === "audit" ? { tab: "audit" } : {}, { replace: true });
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>👥 Utenti</h1>
          <p className="sub">Chi può accedere all'area amministrativa e il <b>registro attività</b> (modifiche al contenuto). Solo gli <b>amministratori</b> vedono questa sezione.</p>
        </div>
      </div>

      <div className="tabs" style={{ display: "flex", gap: 4, borderBottom: "1px solid var(--line)", marginBottom: 20 }}>
        <button className={tab === "users" ? "primary" : "ghost"} style={{ borderRadius: "6px 6px 0 0" }} onClick={() => setTab("users")}>👥 Utenti</button>
        <button className={tab === "audit" ? "primary" : "ghost"} style={{ borderRadius: "6px 6px 0 0" }} onClick={() => setTab("audit")}>🕓 Attività</button>
      </div>

      {tab === "users" ? <AdminUsers embedded /> : <AuditLog embedded />}
    </>
  );
}
