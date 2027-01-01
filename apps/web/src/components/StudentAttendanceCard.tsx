import React, { useEffect, useState } from "react";
import { AttendanceSummaryResponse, fetchAttendanceSummary } from "../api/attendanceApi";

interface StudentAttendanceCardProps {
  token: string;
  studentId?: string;
  studentName?: string;
  batchId?: string;
  defaultDays?: number;
}

const LOW_ATTENDANCE_THRESHOLD = 75;

export function StudentAttendanceCard({
  token,
  studentId,
  studentName,
  batchId,
  defaultDays = 30,
}: StudentAttendanceCardProps) {
  const [fromDate, setFromDate] = useState(() => {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() - defaultDays);
    return d.toISOString().slice(0, 10);
  });
  const [toDate, setToDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [summary, setSummary] = useState<AttendanceSummaryResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    fetchAttendanceSummary(token, {
      batchId: batchId || undefined,
      studentId: studentId || undefined,
      from: fromDate || undefined,
      to: toDate || undefined,
    })
      .then((data) => {
        if (active) setSummary(data);
      })
      .catch((err) => {
        if (active) {
          setSummary(null);
          setError(err instanceof Error ? err.message : "Unable to load attendance summary.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [token, studentId, batchId, fromDate, toDate]);

  const pct = summary?.overall.attendancePct ?? 0;
  const total = summary?.overall.total ?? 0;
  const isLow = total > 0 && pct < LOW_ATTENDANCE_THRESHOLD;
  const accentColor = total === 0 ? "#475569" : isLow ? "#dc2626" : "#16a34a";
  const accentBg = total === 0 ? "#f1f5f9" : isLow ? "#fef2f2" : "#f0fdf4";

  return (
    <div
      style={{
        background: "#fff",
        border: "1px solid #e2e8f0",
        borderRadius: 10,
        padding: 18,
        maxWidth: 480,
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          gap: 12,
          flexWrap: "wrap",
        }}
      >
        <div>
          <div style={{ fontSize: 15, fontWeight: 700, color: "#0f172a" }}>
            {studentName ? `${studentName} ? Attendance` : "Attendance Summary"}
          </div>
          <div style={{ fontSize: 12, color: "#64748b", marginTop: 2 }}>
            {summary?.scope.restricted ? "DPDP-scoped personal/ward view" : "Institute-scoped view"}
          </div>
        </div>

        <div
          style={{
            padding: "6px 12px",
            borderRadius: 999,
            background: accentBg,
            color: accentColor,
            fontWeight: 700,
            fontSize: 16,
          }}
        >
          {loading ? "?" : `${pct}%`}
        </div>
      </div>

      <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
        <input
          type="date"
          value={fromDate}
          onChange={(e) => setFromDate(e.target.value)}
          aria-label="From date"
          style={{ padding: "5px 8px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 12 }}
        />
        <input
          type="date"
          value={toDate}
          onChange={(e) => setToDate(e.target.value)}
          aria-label="To date"
          style={{ padding: "5px 8px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 12 }}
        />
      </div>

      {error && (
        <div
          style={{
            marginTop: 12,
            padding: 10,
            borderRadius: 6,
            background: "#fef2f2",
            color: "#b91c1c",
            fontSize: 13,
          }}
        >
          {error}
        </div>
      )}

      {!error && !loading && summary && (
        <>
          <div
            style={{
              height: 8,
              borderRadius: 999,
              background: "#e2e8f0",
              marginTop: 14,
              overflow: "hidden",
            }}
          >
            <div
              style={{
                width: `${Math.min(100, Math.max(0, pct))}%`,
                height: "100%",
                background: accentColor,
                transition: "width 0.25s ease",
              }}
            />
          </div>

          {isLow && (
            <div
              style={{
                marginTop: 10,
                padding: "7px 10px",
                borderRadius: 6,
                background: "#fef2f2",
                color: "#991b1b",
                fontSize: 12,
                fontWeight: 600,
              }}
            >
              Below {LOW_ATTENDANCE_THRESHOLD}% attendance threshold ({summary.overall.ABSENT} absent).
            </div>
          )}

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
              gap: 8,
              marginTop: 14,
              textAlign: "center",
            }}
          >
            <div style={{ padding: 8, borderRadius: 6, background: "#f0fdf4" }}>
              <div style={{ fontSize: 11, color: "#166534" }}>Present</div>
              <div style={{ fontSize: 15, fontWeight: 700, color: "#166534" }}>
                {summary.overall.PRESENT}
              </div>
            </div>
            <div style={{ padding: 8, borderRadius: 6, background: "#fefce8" }}>
              <div style={{ fontSize: 11, color: "#854d0e" }}>Late</div>
              <div style={{ fontSize: 15, fontWeight: 700, color: "#854d0e" }}>
                {summary.overall.LATE}
              </div>
            </div>
            <div style={{ padding: 8, borderRadius: 6, background: "#eef2ff" }}>
              <div style={{ fontSize: 11, color: "#3730a3" }}>Excused</div>
              <div style={{ fontSize: 15, fontWeight: 700, color: "#3730a3" }}>
                {summary.overall.EXCUSED}
              </div>
            </div>
            <div style={{ padding: 8, borderRadius: 6, background: "#fef2f2" }}>
              <div style={{ fontSize: 11, color: "#991b1b" }}>Absent</div>
              <div style={{ fontSize: 15, fontWeight: 700, color: "#991b1b" }}>
                {summary.overall.ABSENT}
              </div>
            </div>
          </div>

          <div style={{ marginTop: 10, fontSize: 12, color: "#64748b" }}>
            Total sessions recorded: <strong>{summary.overall.total}</strong>
          </div>
        </>
      )}
    </div>
  );
}
