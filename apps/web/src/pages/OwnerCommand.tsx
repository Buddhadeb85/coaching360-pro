import React, { useEffect, useState } from "react";

interface OwnerCommandProps {
  token: string;
  ownerName: string;
  onLogout: () => void;
}

interface KpiSummary {
  studentsCount?: number;
  attendancePct?: number;
  collectionSummary?: string;
}

const API_BASE = (import.meta as { env?: Record<string, string> }).env?.VITE_API_URL || "http://localhost:4000";

export function OwnerCommand({ token, ownerName, onLogout }: OwnerCommandProps) {
  const [kpi, setKpi] = useState<KpiSummary>({});
  const [note, setNote] = useState("Syncing institute command metrics...");

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const [studentsRes, attRes] = await Promise.all([
          fetch(`${API_BASE}/api/v1/students`, { headers: { Authorization: `Bearer ${token}` } }),
          fetch(`${API_BASE}/api/v1/attendance/summary`, { headers: { Authorization: `Bearer ${token}` } }),
        ]);
        const studentsData = studentsRes.ok ? await studentsRes.json() : null;
        const attData = attRes.ok ? await attRes.json() : null;
        const list = Array.isArray(studentsData)
          ? studentsData
          : Array.isArray(studentsData?.students)
            ? studentsData.students
            : [];
        if (!cancelled) {
          setKpi({
            studentsCount: list.length,
            attendancePct: attData?.overall?.attendancePct,
            collectionSummary: "Connected to API",
          });
          setNote("Multi-branch command feed active.");
        }
      } catch {
        if (!cancelled) setNote("Showing local command shell (API unreachable).");
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [token]);

  return (
    <div style={{ maxWidth: 1120, margin: "24px auto", padding: "0 16px", fontFamily: "system-ui, sans-serif" }}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
        <div>
          <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: 0.6, color: "#475569" }}>COACHING360 PRO</div>
          <h1 style={{ margin: "2px 0 0", fontSize: 22 }}>Owner Command — {ownerName}</h1>
        </div>
        <button type="button" onClick={onLogout} style={{ padding: "8px 14px", cursor: "pointer" }}>
          Sign Out
        </button>
      </header>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 12 }}>
        <div style={{ border: "1px solid #cbd5e1", borderRadius: 10, padding: 16, background: "#fff" }}>
          <div style={{ fontSize: 12, color: "#64748b" }}>Enrolled Students</div>
          <div style={{ fontSize: 26, fontWeight: 800, marginTop: 4 }}>{kpi.studentsCount ?? "--"}</div>
        </div>
        <div style={{ border: "1px solid #cbd5e1", borderRadius: 10, padding: 16, background: "#fff" }}>
          <div style={{ fontSize: 12, color: "#64748b" }}>Overall Attendance</div>
          <div style={{ fontSize: 26, fontWeight: 800, marginTop: 4 }}>
            {typeof kpi.attendancePct === "number" ? `${kpi.attendancePct}%` : "--"}
          </div>
        </div>
        <div style={{ border: "1px solid #cbd5e1", borderRadius: 10, padding: 16, background: "#fff" }}>
          <div style={{ fontSize: 12, color: "#64748b" }}>Telemetry</div>
          <div style={{ fontSize: 14, fontWeight: 600, marginTop: 8 }}>{kpi.collectionSummary || "Standby"}</div>
        </div>
      </div>

      <p style={{ marginTop: 14, color: "#64748b", fontSize: 13 }}>{note}</p>
    </div>
  );
}
