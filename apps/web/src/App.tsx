import React, { useState } from "react";
import { FeesConsole } from "./pages/FeesConsole";
import { AttendanceConsole } from "./pages/AttendanceConsole";
import { BatchesConsole } from "./pages/BatchesConsole";
import { API_BASE_URL } from "./api/feesApi";
import { StudentAttendanceCard } from "./components/StudentAttendanceCard";
import { StudentPortal } from "./pages/StudentPortal";
import { ParentsPortal } from "./pages/ParentsPortal";
import { AdminPortal } from "./pages/AdminPortal";

type NavSection = "fees" | "batches" | "attendance";

const NAV_ITEMS: Array<{ id: NavSection; label: string; badge?: string }> = [
  { id: "fees", label: "Fees & Ledger" },
  { id: "batches", label: "Batches / Timetable" },
  { id: "attendance", label: "Attendance" },
];


function parseJwtClaims(token: string): Record<string, unknown> | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
    return JSON.parse(atob(padded));
  } catch {
    return null;
  }
}

export function App() {
  const [token, setToken] = useState<string>(() => localStorage.getItem("c360_token") || "");
  const claims = token ? parseJwtClaims(token) : null;
  const role = typeof claims?.role === "string" ? claims.role.toUpperCase() : "";
  const studentId =
    typeof claims?.studentId === "string"
      ? claims.studentId
      : typeof claims?.sub === "string"
      ? claims.sub
      : undefined;
  const linkedStudentIds = Array.isArray(claims?.linkedStudentIds)
    ? (claims.linkedStudentIds.filter((x): x is string => typeof x === "string"))
    : Array.isArray(claims?.studentIds)
    ? (claims.studentIds.filter((x): x is string => typeof x === "string"))
    : [];
  const studentName =
    typeof claims?.name === "string"
      ? claims.name
      : typeof claims?.email === "string"
      ? claims.email
      : undefined;
  const [activeNav, setActiveNav] = useState<NavSection>("fees");
  const [email, setEmail] = useState("owner@coaching360.local");
  const [password, setPassword] = useState("Owner@1234");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE_URL}/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `Login failed (HTTP ${res.status})`);
      localStorage.setItem("c360_token", data.token);
      setToken(data.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to login.");
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem("c360_token");
    setToken("");
    setActiveNav("fees");
  };

  if (token && role === "STUDENT") {
    return (
      <StudentPortal
        token={token}
        studentId={studentId}
        studentName={studentName}
        onLogout={handleLogout}
      />
    );
  }

  if (token && role === "PARENT") {
    return (
      <ParentsPortal
        token={token}
        parentId={typeof claims?.sub === "string" ? claims.sub : undefined}
        parentName={studentName}
        linkedStudentIds={linkedStudentIds}
        onLogout={handleLogout}
      />
    );
  }

  if (token && role !== "STUDENT" && role !== "PARENT") {
    return (
      <AdminPortal
        token={token}
        adminName={studentName}
        roleLabel={role || "Admin"}
        onLogout={handleLogout}
      />
    );
  }

  if (!token) {
    return (
      <div
        style={{
          maxWidth: 400,
          margin: "80px auto",
          padding: 24,
          border: "1px solid #e2e8f0",
          borderRadius: 10,
          fontFamily: "system-ui, sans-serif",
          background: "#fff",
        }}
      >
        <div style={{ fontSize: 12, fontWeight: 700, color: "#2563eb", letterSpacing: "0.06em" }}>
          COACHING360 PRO
        </div>
        <h2 style={{ margin: "4px 0 14px" }}>Admin Sign In</h2>
        {error && (
          <div
            style={{
              color: "#dc2626",
              background: "#fef2f2",
              border: "1px solid #fecaca",
              padding: 10,
              borderRadius: 6,
              marginBottom: 12,
              fontSize: 14,
            }}
          >
            {error}
          </div>
        )}
        <form onSubmit={handleLogin} style={{ display: "grid", gap: 12 }}>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Email"
            required
            style={{ padding: "8px 12px", borderRadius: 6, border: "1px solid #cbd5e1" }}
          />
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password"
            required
            style={{ padding: "8px 12px", borderRadius: 6, border: "1px solid #cbd5e1" }}
          />
          <button
            type="submit"
            disabled={loading}
            style={{
              padding: "10px 14px",
              borderRadius: 6,
              border: "none",
              background: "#2563eb",
              color: "#fff",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            {loading ? "Signing in..." : "Sign In"}
          </button>
        </form>
      </div>
    );
  }

  return (
    <div style={{ minHeight: "100vh", background: "#f8fafc", fontFamily: "system-ui, sans-serif" }}>
      <style>{`@media print { .c360-shell-nav { display: none !important; } }`}</style>

      <header
        className="c360-shell-nav"
        style={{
          position: "sticky",
          top: 0,
          zIndex: 50,
          background: "#0f172a",
          color: "#f8fafc",
          borderBottom: "1px solid #1e293b",
        }}
      >
        <div
          style={{
            maxWidth: 1148,
            margin: "0 auto",
            padding: "12px 24px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 16,
            flexWrap: "wrap",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 20, flexWrap: "wrap" }}>
            <div style={{ fontWeight: 700, fontSize: 16, letterSpacing: "0.03em" }}>
              COACHING360 <span style={{ color: "#60a5fa" }}>PRO</span>
            </div>

            <nav aria-label="Primary modules" style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {NAV_ITEMS.map((item) => {
                const isActive = activeNav === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveNav(item.id)}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                      padding: "7px 12px",
                      borderRadius: 6,
                      border: "1px solid",
                      borderColor: isActive ? "#3b82f6" : "#334155",
                      background: isActive ? "#2563eb" : "transparent",
                      color: "#fff",
                      fontSize: 13,
                      fontWeight: isActive ? 600 : 500,
                      cursor: "pointer",
                    }}
                  >
                    <span>{item.label}</span>
                    {item.badge && (
                      <span
                        style={{
                          fontSize: 10,
                          padding: "1px 6px",
                          borderRadius: 999,
                          background: "rgba(148, 163, 184, 0.22)",
                          color: "#cbd5e1",
                        }}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            style={{
              padding: "6px 12px",
              borderRadius: 6,
              border: "1px solid #475569",
              background: "#1e293b",
              color: "#e2e8f0",
              fontSize: 13,
              cursor: "pointer",
            }}
          >
            Sign Out
          </button>
        </div>
      </header>

      <main>
        {activeNav === "fees" && <FeesConsole token={token} />}

        {activeNav === "batches" && <BatchesConsole token={token} />}`n`n        

        {activeNav === "attendance" && <AttendanceConsole token={token} />}
      </main>
    </div>
  );
}

export default App;
