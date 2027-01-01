import React, { useEffect, useMemo, useState } from "react";
import {
  AttendanceStatus,
  AttendanceSummaryStudent,
  BatchSummary,
  RosterRow,
  fetchAttendanceRoster,
  fetchAttendanceSummary,
  fetchBatchesForAttendance,
  saveBulkAttendance,
} from "../api/attendanceApi";

const STATUSES: AttendanceStatus[] = ["PRESENT", "ABSENT", "LATE", "EXCUSED"];
const LOW_ATTENDANCE_THRESHOLD = 75;

const STATUS_STYLE: Record<AttendanceStatus, { bg: string; fg: string; border: string }> = {
  PRESENT: { bg: "#dcfce7", fg: "#166534", border: "#86efac" },
  ABSENT: { bg: "#fee2e2", fg: "#991b1b", border: "#fca5a5" },
  LATE: { bg: "#fef3c7", fg: "#92400e", border: "#fcd34d" },
  EXCUSED: { bg: "#e0e7ff", fg: "#3730a3", border: "#a5b4fc" },
};

const escapeCsv = (v: unknown) => {
  const s = String(v ?? "");
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

function downloadCsv(filename: string, headers: string[], rows: unknown[][]) {
  const csv = [headers, ...rows].map((r) => r.map(escapeCsv).join(",")).join("\r\n");
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function AttendanceConsole({ token }: { token: string }) {
  const [batches, setBatches] = useState<BatchSummary[]>([]);
  const [batchId, setBatchId] = useState("");
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [fromDate, setFromDate] = useState(() => {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() - 30);
    return d.toISOString().slice(0, 10);
  });
  const [toDate, setToDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [roster, setRoster] = useState<RosterRow[]>([]);
  const [summaryStudents, setSummaryStudents] = useState<AttendanceSummaryStudent[]>([]);
  const [overallPct, setOverallPct] = useState<number>(0);
  const [lowOnly, setLowOnly] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchBatchesForAttendance(token)
      .then((list) => {
        if (!active) return;
        setBatches(list);
        if (list.length > 0) setBatchId((prev) => prev || list[0].id);
      })
      .catch((err) => active && setError(err instanceof Error ? err.message : "Failed to load batches."));
    return () => {
      active = false;
    };
  }, [token]);

  const loadSummary = async (targetBatchId: string, fromVal: string, toVal: string) => {
    if (!targetBatchId) return;
    const res = await fetchAttendanceSummary(token, {
      batchId: targetBatchId,
      from: fromVal || undefined,
      to: toVal || undefined,
    });
    setSummaryStudents(res.students ?? []);
    setOverallPct(res.overall?.attendancePct ?? 0);
  };

  useEffect(() => {
    if (!batchId || !date) return;
    let active = true;
    setLoading(true);
    setError(null);
    Promise.all([
      fetchAttendanceRoster(token, batchId, date),
      fetchAttendanceSummary(token, {
        batchId,
        from: fromDate || undefined,
        to: toDate || undefined,
      }),
    ])
      .then(([rows, summary]) => {
        if (!active) return;
        setRoster(rows);
        setSummaryStudents(summary.students ?? []);
        setOverallPct(summary.overall?.attendancePct ?? 0);
      })
      .catch((err) => active && setError(err instanceof Error ? err.message : "Failed to load attendance."))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [token, batchId, date, fromDate, toDate]);

  const studentNameMap = useMemo(() => {
    const map = new Map<string, { fullName: string; admissionNo: string | null }>();
    for (const r of roster) {
      map.set(r.studentId, { fullName: r.fullName, admissionNo: r.admissionNo });
    }
    return map;
  }, [roster]);

  const lowAttendanceStudents = useMemo(
    () => summaryStudents.filter((s) => s.attendancePct < LOW_ATTENDANCE_THRESHOLD),
    [summaryStudents]
  );

  const visibleSummaryStudents = lowOnly ? lowAttendanceStudents : summaryStudents;

  const counts = useMemo(() => {
    const out = { PRESENT: 0, ABSENT: 0, LATE: 0, EXCUSED: 0 };
    for (const r of roster) out[r.status] += 1;
    return out;
  }, [roster]);

  const setAllStatus = (status: AttendanceStatus) => {
    setRoster((prev) => prev.map((r) => ({ ...r, status })));
  };

  const updateRow = (studentId: string, patch: Partial<RosterRow>) => {
    setRoster((prev) => prev.map((r) => (r.studentId === studentId ? { ...r, ...patch } : r)));
  };

  const handleSave = async () => {
    if (!batchId || roster.length === 0) return;
    setSaving(true);
    setMessage(null);
    setError(null);
    try {
      const res = await saveBulkAttendance(token, {
        batchId,
        date,
        entries: roster.map((r) => ({
          studentId: r.studentId,
          status: r.status,
          remarks: r.remarks,
        })),
      });
      await loadSummary(batchId, fromDate, toDate);
      setMessage(`Saved ${res.savedCount} attendance record(s) for ${date}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save attendance.");
    } finally {
      setSaving(false);
    }
  };

  const exportRosterCsv = () => {
    const batchName = batches.find((b) => b.id === batchId)?.name ?? batchId;
    downloadCsv(
      `coaching360-attendance-${date}.csv`,
      ["Date", "Batch", "Admission No", "Student", "Status", "Remarks"],
      roster.map((r) => [date, batchName, r.admissionNo ?? "", r.fullName, r.status, r.remarks])
    );
  };

  const exportLowAttendanceCsv = () => {
    const batchName = batches.find((b) => b.id === batchId)?.name ?? batchId;
    downloadCsv(
      `coaching360-low-attendance-under-75-${fromDate || "start"}-to-${toDate || "end"}.csv`,
      ["From", "To", "Batch", "Student ID", "Student Name", "Present", "Late", "Excused", "Absent", "Total", "Attendance %"],
      lowAttendanceStudents.map((s) => {
        const meta = studentNameMap.get(s.studentId);
        return [
          fromDate,
          toDate,
          batchName,
          s.studentId,
          meta?.fullName ?? s.studentId,
          s.PRESENT,
          s.LATE,
          s.EXCUSED,
          s.ABSENT,
          s.total,
          s.attendancePct,
        ];
      })
    );
  };

  return (
    <div style={{ maxWidth: 1120, margin: "0 auto", padding: 24, display: "grid", gap: 18 }}>
      <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 10, padding: 20 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <div>
            <h2 style={{ margin: 0, color: "#0f172a" }}>Attendance Roll Call</h2>
            <div style={{ fontSize: 13, color: "#64748b", marginTop: 2 }}>
              Tenant-isolated daily roll calls with atomic bulk upsert.
            </div>
          </div>

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <select
              value={batchId}
              onChange={(e) => setBatchId(e.target.value)}
              style={{ padding: "8px 10px", borderRadius: 6, border: "1px solid #cbd5e1" }}
            >
              {batches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({b.enrolledCount}/{b.maxCapacity})
                </option>
              ))}
            </select>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              style={{ padding: "8px 10px", borderRadius: 6, border: "1px solid #cbd5e1" }}
            />
            <button
              type="button"
              onClick={exportRosterCsv}
              disabled={roster.length === 0}
              style={{ padding: "8px 12px", borderRadius: 6, border: "1px solid #0f172a", background: "#0f172a", color: "#fff", fontWeight: 600, cursor: "pointer" }}
            >
              Export Roster CSV
            </button>
          </div>
        </div>

        <div style={{ display: "flex", gap: 10, marginTop: 14, flexWrap: "wrap", alignItems: "center" }}>
          <span style={{ fontSize: 13, fontWeight: 600, color: "#166534" }}>Present: {counts.PRESENT}</span>
          <span style={{ fontSize: 13, fontWeight: 600, color: "#991b1b" }}>Absent: {counts.ABSENT}</span>
          <span style={{ fontSize: 13, fontWeight: 600, color: "#92400e" }}>Late: {counts.LATE}</span>
          <span style={{ fontSize: 13, fontWeight: 600, color: "#3730a3" }}>Excused: {counts.EXCUSED}</span>
          <div style={{ marginLeft: "auto", display: "flex", gap: 6 }}>
            <button type="button" onClick={() => setAllStatus("PRESENT")} style={{ padding: "5px 10px", borderRadius: 6, border: "1px solid #cbd5e1", background: "#f8fafc", cursor: "pointer" }}>
              Mark All Present
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving || roster.length === 0}
              style={{ padding: "6px 14px", borderRadius: 6, border: "none", background: "#2563eb", color: "#fff", fontWeight: 600, cursor: "pointer" }}
            >
              {saving ? "Saving..." : "Save Attendance"}
            </button>
          </div>
        </div>

        {message && <div style={{ marginTop: 12, padding: 10, borderRadius: 6, background: "#dcfce7", color: "#166534", fontSize: 13 }}>{message}</div>}
        {error && <div style={{ marginTop: 12, padding: 10, borderRadius: 6, background: "#fef2f2", color: "#dc2626", fontSize: 13 }}>{error}</div>}

        {loading ? (
          <div style={{ padding: 20, color: "#64748b", fontSize: 14 }}>Loading student roster...</div>
        ) : roster.length === 0 ? (
          <div style={{ padding: 20, color: "#64748b", fontSize: 14 }}>No enrolled students in this batch.</div>
        ) : (
          <table style={{ width: "100%", borderCollapse: "collapse", marginTop: 14, fontSize: 14 }}>
            <thead>
              <tr style={{ borderBottom: "1px solid #e2e8f0", color: "#64748b", textAlign: "left" }}>
                <th style={{ padding: 8 }}>Student</th>
                <th style={{ padding: 8 }}>Status</th>
                <th style={{ padding: 8 }}>Remarks</th>
              </tr>
            </thead>
            <tbody>
              {roster.map((row) => (
                <tr key={row.studentId} style={{ borderBottom: "1px solid #f1f5f9" }}>
                  <td style={{ padding: 8 }}>
                    <div style={{ fontWeight: 600 }}>{row.fullName}</div>
                    <div style={{ fontSize: 12, color: "#64748b" }}>{row.admissionNo || row.studentId}</div>
                  </td>
                  <td style={{ padding: 8 }}>
                    <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                      {STATUSES.map((st) => {
                        const active = row.status === st;
                        const s = STATUS_STYLE[st];
                        return (
                          <button
                            key={st}
                            type="button"
                            onClick={() => updateRow(row.studentId, { status: st })}
                            style={{
                              padding: "4px 8px",
                              borderRadius: 6,
                              fontSize: 12,
                              fontWeight: active ? 700 : 500,
                              cursor: "pointer",
                              background: active ? s.bg : "#fff",
                              color: active ? s.fg : "#475569",
                              border: `1px solid ${active ? s.border : "#cbd5e1"}`,
                            }}
                          >
                            {st}
                          </button>
                        );
                      })}
                    </div>
                  </td>
                  <td style={{ padding: 8 }}>
                    <input
                      type="text"
                      value={row.remarks}
                      onChange={(e) => updateRow(row.studentId, { remarks: e.target.value })}
                      placeholder="Optional note"
                      style={{ width: "100%", padding: "6px 8px", borderRadius: 6, border: "1px solid #cbd5e1" }}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 10, padding: 20 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <div>
            <h3 style={{ margin: 0, color: "#0f172a" }}>Attendance Summary &amp; Low-Attendance Alerts</h3>
            <div style={{ fontSize: 13, color: "#64748b", marginTop: 2 }}>
              Overall: <strong>{overallPct}%</strong> ? Below {LOW_ATTENDANCE_THRESHOLD}%: <strong>{lowAttendanceStudents.length}</strong>
            </div>
          </div>

          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} style={{ padding: "6px 8px", borderRadius: 6, border: "1px solid #cbd5e1" }} />
            <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} style={{ padding: "6px 8px", borderRadius: 6, border: "1px solid #cbd5e1" }} />
            <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13, fontWeight: 600, color: "#991b1b", cursor: "pointer" }}>
              <input type="checkbox" checked={lowOnly} onChange={(e) => setLowOnly(e.target.checked)} />
              Low Attendance (&lt;75%)
            </label>
            <button
              type="button"
              onClick={exportLowAttendanceCsv}
              disabled={lowAttendanceStudents.length === 0}
              style={{
                padding: "7px 12px",
                borderRadius: 6,
                border: "1px solid #dc2626",
                background: lowAttendanceStudents.length === 0 ? "#fee2e2" : "#dc2626",
                color: lowAttendanceStudents.length === 0 ? "#991b1b" : "#fff",
                fontWeight: 600,
                cursor: lowAttendanceStudents.length === 0 ? "not-allowed" : "pointer",
              }}
            >
              Export Low Attendance CSV ({lowAttendanceStudents.length})
            </button>
          </div>
        </div>

        {visibleSummaryStudents.length === 0 ? (
          <div style={{ padding: 16, color: "#64748b", fontSize: 13 }}>
            {lowOnly ? "No students below 75% attendance in this range." : "No summary records in this range."}
          </div>
        ) : (
          <table style={{ width: "100%", borderCollapse: "collapse", marginTop: 12, fontSize: 13 }}>
            <thead>
              <tr style={{ borderBottom: "1px solid #e2e8f0", color: "#64748b", textAlign: "left" }}>
                <th style={{ padding: 8 }}>Student</th>
                <th style={{ padding: 8 }}>Present</th>
                <th style={{ padding: 8 }}>Late</th>
                <th style={{ padding: 8 }}>Excused</th>
                <th style={{ padding: 8 }}>Absent</th>
                <th style={{ padding: 8 }}>Total</th>
                <th style={{ padding: 8 }}>Attendance %</th>
              </tr>
            </thead>
            <tbody>
              {visibleSummaryStudents.map((s) => {
                const isLow = s.attendancePct < LOW_ATTENDANCE_THRESHOLD;
                const meta = studentNameMap.get(s.studentId);
                return (
                  <tr key={s.studentId} style={{ borderBottom: "1px solid #f1f5f9", background: isLow ? "#fef2f2" : undefined }}>
                    <td style={{ padding: 8, fontWeight: 600 }}>{meta?.fullName ?? s.studentId}</td>
                    <td style={{ padding: 8 }}>{s.PRESENT}</td>
                    <td style={{ padding: 8 }}>{s.LATE}</td>
                    <td style={{ padding: 8 }}>{s.EXCUSED}</td>
                    <td style={{ padding: 8 }}>{s.ABSENT}</td>
                    <td style={{ padding: 8 }}>{s.total}</td>
                    <td style={{ padding: 8, fontWeight: 700, color: isLow ? "#dc2626" : "#166534" }}>
                      {s.attendancePct}%
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
