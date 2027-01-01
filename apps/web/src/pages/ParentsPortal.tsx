import React, { useEffect, useState } from "react";

interface ParentsPortalProps {
  token: string;
  parentName: string;
  onLogout: () => void;
}

interface AttendanceStudentItem {
  studentId: string;
  studentCode?: string;
  fullName?: string;
  standard?: string;
  attendancePct?: number;
}

const API_BASE = (import.meta as { env?: Record<string, string> }).env?.VITE_API_URL || "http://localhost:4000";

export function ParentsPortal({ token, parentName, onLogout }: ParentsPortalProps) {
  const [students, setStudents] = useState<AttendanceStudentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`${API_BASE}/api/v1/attendance/summary`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) throw new Error(`Attendance fetch failed (${res.status})`);
        const data = await res.json();
        if (!cancelled) {
          setStudents(Array.isArray(data?.students) ? data.students : []);
        }
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Unable to load ward summary.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [token]);

  return (
    <div style={{ maxWidth: 960, margin: "24px auto", padding: "0 16px", fontFamily: "system-ui, sans-serif" }}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
        <div>
          <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: 0.6, color: "#475569" }}>COACHING360 PRO</div>
          <h1 style={{ margin: "2px 0 0", fontSize: 22 }}>Parent Portal — {parentName}</h1>
        </div>
        <button type="button" onClick={onLogout} style={{ padding: "8px 14px", cursor: "pointer" }}>
          Sign Out
        </button>
      </header>

      <section style={{ border: "1px solid #cbd5e1", borderRadius: 10, padding: 16, background: "#fff" }}>
        <h2 style={{ margin: "0 0 12px", fontSize: 16 }}>Linked Ward Attendance & Readiness</h2>
        {loading && <p style={{ color: "#64748b" }}>Loading ward attendance...</p>}
        {error && <p style={{ color: "#b91c1c" }}>{error}</p>}
        {!loading && !error && students.length === 0 && (
          <p style={{ color: "#64748b" }}>No linked student records returned yet.</p>
        )}
        {students.map((s) => (
          <div
            key={s.studentId}
            style={{
              display: "flex",
              justifyContent: "space-between",
              padding: "10px 12px",
              borderTop: "1px solid #e2e8f0",
            }}
          >
            <div>
              <strong>{s.fullName || s.studentCode || s.studentId}</strong>
              {s.standard ? <span style={{ marginLeft: 8, color: "#64748b" }}>Std {s.standard}</span> : null}
            </div>
            <strong>{typeof s.attendancePct === "number" ? `${s.attendancePct}%` : "--"}</strong>
          </div>
        ))}
      </section>
    </div>
  );
}
