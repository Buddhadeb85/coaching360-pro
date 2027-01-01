import React, { useEffect, useState } from "react";

interface AdminPortalProps {
  token: string;
  adminName: string;
  onLogout: () => void;
}

interface StudentRow {
  id: string;
  studentCode?: string;
  fullName?: string;
  standard?: string;
}

const API_BASE = (import.meta as { env?: Record<string, string> }).env?.VITE_API_URL || "http://localhost:4000";

export function AdminPortal({ token, adminName, onLogout }: AdminPortalProps) {
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [statusMsg, setStatusMsg] = useState<string>("Loading directory...");

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await fetch(`${API_BASE}/api/v1/students`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) throw new Error(`Students fetch failed (${res.status})`);
        const data = await res.json();
        const rows = Array.isArray(data) ? data : Array.isArray(data?.students) ? data.students : [];
        if (!cancelled) {
          setStudents(rows);
          setStatusMsg(`${rows.length} active student record(s)`);
        }
      } catch (err) {
        if (!cancelled) setStatusMsg(err instanceof Error ? err.message : "Failed to load students.");
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [token]);

  return (
    <div style={{ maxWidth: 1080, margin: "24px auto", padding: "0 16px", fontFamily: "system-ui, sans-serif" }}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
        <div>
          <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: 0.6, color: "#475569" }}>COACHING360 PRO</div>
          <h1 style={{ margin: "2px 0 0", fontSize: 22 }}>Institute Admin — {adminName}</h1>
        </div>
        <button type="button" onClick={onLogout} style={{ padding: "8px 14px", cursor: "pointer" }}>
          Sign Out
        </button>
      </header>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 12, marginBottom: 16 }}>
        <div style={{ border: "1px solid #cbd5e1", borderRadius: 10, padding: 14, background: "#fff" }}>
          <div style={{ fontSize: 12, color: "#64748b" }}>Directory Status</div>
          <div style={{ fontSize: 18, fontWeight: 700, marginTop: 4 }}>{statusMsg}</div>
        </div>
        <div style={{ border: "1px solid #cbd5e1", borderRadius: 10, padding: 14, background: "#fff" }}>
          <div style={{ fontSize: 12, color: "#64748b" }}>Operations</div>
          <div style={{ fontSize: 14, marginTop: 6 }}>Batches • Attendance • Admissions</div>
        </div>
        <div style={{ border: "1px solid #cbd5e1", borderRadius: 10, padding: 14, background: "#fff" }}>
          <div style={{ fontSize: 12, color: "#64748b" }}>Compliance</div>
          <div style={{ fontSize: 14, marginTop: 6 }}>DPDP & Fee Ledger Ready</div>
        </div>
      </div>

      <section style={{ border: "1px solid #cbd5e1", borderRadius: 10, padding: 16, background: "#fff" }}>
        <h2 style={{ margin: "0 0 10px", fontSize: 16 }}>Students Directory</h2>
        {students.slice(0, 15).map((st) => (
          <div
            key={st.id}
            style={{ display: "flex", justifyContent: "space-between", padding: "8px 0", borderTop: "1px solid #e2e8f0" }}
          >
            <span>{st.fullName || st.id}</span>
            <span style={{ color: "#64748b" }}>
              {st.studentCode || ""} {st.standard ? `• Std ${st.standard}` : ""}
            </span>
          </div>
        ))}
      </section>
    </div>
  );
}
