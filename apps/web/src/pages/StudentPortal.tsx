import React, { useEffect, useState } from "react";
import {
  AttendanceSummaryResponse,
  fetchAttendanceSummary,
} from "../api/attendanceApi";
import { SyllabusReadinessCard } from "../components/SyllabusReadinessCard";
import { MistakeRetryDrawer } from "../components/MistakeRetryDrawer";
import {
  AppShell,
  KpiStrip,
  ResourceRow,
  ScheduleCard,
  StatusPill,
} from "../components/ui/PortalPrimitives";

type StudentTab = "home" | "learn" | "practice" | "profile";

export function StudentPortal({
  token,
  studentId,
  studentName = "Aarav Sen",
  rollCode = "C360-2026-0142",
  batchLabel = "Standard 10 ? Science & Math Batch A",
  onLogout,
}: {
  token: string;
  studentId?: string;
  studentName?: string;
  rollCode?: string;
  batchLabel?: string;
  onLogout?: () => void;
}) {
  const [tab, setTab] = useState<StudentTab>("home");
  const [toast, setToast] = useState<string | null>(null);
  const [summary, setSummary] = useState<AttendanceSummaryResponse | null>(null);
  const [attendanceError, setAttendanceError] = useState<string | null>(null);
  const [savedOffline, setSavedOffline] = useState<Record<string, boolean>>({});
  const [flaggedDoubts, setFlaggedDoubts] = useState<string[]>([]);
  const [retryOpen, setRetryOpen] = useState(false);
  const [resetNonce, setResetNonce] = useState(0);
  const [resolvedCount, setResolvedCount] = useState<number>(() => {
    try {
      const raw = localStorage.getItem("c360_resolved_mistakes_v1");
      if (!raw) return 0;
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter((x) => typeof x === "string").length : 0;
    } catch {
      return 0;
    }
  });
  const [syllabusVersion, setSyllabusVersion] = useState(0);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2200);
  };

  const handleResetMistakes = () => {
    try {
      localStorage.removeItem("c360_resolved_mistakes_v1");
    } catch {
      // ignore storage errors
    }
    setResolvedCount(0);
    setResetNonce((n) => n + 1);
    setSyllabusVersion((v) => v + 1);
    showToast("Resolved mistakes reset (6 Qs ready)");
  };

  useEffect(() => {
    let cancelled = false;
    setAttendanceError(null);
    fetchAttendanceSummary(token, studentId ? { studentId } : {})
      .then((res) => {
        if (!cancelled) setSummary(res);
      })
      .catch((err: Error) => {
        if (!cancelled) setAttendanceError(err.message || "Unable to load attendance.");
      });
    return () => {
      cancelled = true;
    };
  }, [token, studentId]);

  const matchedStudent =
    (studentId
      ? summary?.students?.find((s) => s.studentId === studentId)
      : summary?.students?.[0]) ?? undefined;
  const pct =
    typeof matchedStudent?.attendancePct === "number"
      ? matchedStudent.attendancePct
      : typeof summary?.overall?.attendancePct === "number"
      ? summary.overall.attendancePct
      : null;

  const isLowAttendance = pct !== null && pct < 75;

  const toggleOfflinePack = (id: string, title: string) => {
    setSavedOffline((prev) => {
      const next = !prev[id];
      showToast(next ? `Saved offline: ${title}` : `Removed offline copy`);
      return { ...prev, [id]: next };
    });
  };

  const flagDoubt = (topic: string) => {
    if (!flaggedDoubts.includes(topic)) {
      setFlaggedDoubts((prev) => [...prev, topic]);
    }
    showToast(`Doubt flagged for next class: ${topic}`);
  };

  return (
    <AppShell<StudentTab>
      roleLabel="Student App"
      activeTab={tab}
      onTabChange={setTab}
      toast={toast}
      tabs={[
        { key: "home", label: "Home" },
        { key: "learn", label: "Learn" },
        { key: "practice", label: "Practice" },
        { key: "profile", label: "Profile" },
      ]}
    >
      {tab === "home" && (
        <>
          <div className="c360-hero">
            <div>
              <div style={{ fontSize: 12, opacity: 0.85 }}>Welcome back,</div>
              <div style={{ fontSize: 20, fontWeight: 800, marginTop: 2 }}>
                {studentName}
              </div>
              <div style={{ fontSize: 11, opacity: 0.9, marginTop: 4 }}>
                {batchLabel}
              </div>
            </div>
            <span
              style={{
                background: "rgba(255,255,255,0.2)",
                padding: "4px 10px",
                borderRadius: 8,
                fontSize: 10,
                fontWeight: 700,
              }}
            >
              {rollCode}
            </span>
          </div>

          {attendanceError && (
            <div className="c360-alert-banner" role="alert">
              {attendanceError}
            </div>
          )}

          {isLowAttendance && (
            <div className="c360-alert-banner" role="alert">
              Attendance is {pct}% (below 75% threshold). Attend upcoming classes to stay on track.
            </div>
          )}

          <KpiStrip
            items={[
              {
                value: pct !== null ? `${pct}%` : "--",
                label: "Attendance",
                accentColor: isLowAttendance ? "#dc2626" : "#10b981",
              },
              { value: "86%", label: "Avg. Score", accentColor: "#4f46e5" },
              { value: "Paid", label: "Fee Status", accentColor: "#f59e0b" },
            ]}
          />

          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ fontSize: 15, fontWeight: 800 }}>Today&apos;s Schedule</div>
            <ScheduleCard
              subject="Mathematics"
              statusLabel="Live Now"
              statusTone="danger"
              title="Quadratic Equations ? Word Problems"
              meta="Prof. S. Mukherjee ? 04:30 PM ? 05:45 PM ? Live Online"
              actionLabel="Join Live Class"
              actionDanger
              onAction={() => showToast("Joining Live Class: Mathematics...")}
            />
            <ScheduleCard
              subject="Physics"
              statusLabel="Upcoming"
              statusTone="indigo"
              title="Light ? Reflection & Refraction"
              meta="Dr. R. Dasgupta ? 06:00 PM ? 07:15 PM ? Classroom"
              secondaryActionLabel="Flag Doubt"
              onSecondaryAction={() => flagDoubt("Ray Diagrams")}
            />
            <ScheduleCard
              subject="English"
              statusLabel="Completed"
              statusTone="slate"
              title="Active & Passive Voice Practice"
              meta="Ms. P. Roy ? 08:00 AM ? 09:00 AM ? 3-bullet recap ready"
              secondaryActionLabel={
                flaggedDoubts.includes("Passive Voice") ? "Doubt Flagged" : "Flag Doubt"
              }
              onSecondaryAction={() => flagDoubt("Passive Voice")}
            />
          </div>
        </>
      )}

      {tab === "learn" && (
        <>
          <div style={{ fontSize: 19, fontWeight: 800 }}>Syllabus & Offline Study Packs</div>
          <SyllabusReadinessCard key={syllabusVersion} defaultStandard={10} />

          <ResourceRow
            eyebrow="Mathematics ? PDF Note"
            title="Ch 4: Quadratic Equations Formula Sheet"
            meta="1.8 MB ? Offline-ready"
            actionLabel={savedOffline["m1"] ? "Saved" : "Save"}
            onAction={() => toggleOfflinePack("m1", "Quadratic Formula Sheet")}
          />
          <ResourceRow
            eyebrow="Physics ? Video Lecture"
            title="Ray Diagrams Explained Simply"
            meta="24 mins ? Summary notes attached"
            actionLabel={savedOffline["p1"] ? "Saved" : "Save"}
            onAction={() => toggleOfflinePack("p1", "Ray Diagrams Lecture")}
          />
          <ResourceRow
            eyebrow="Chemistry ? PDF Note"
            title="Acids, Bases & Salts Revision Notes"
            meta="2.4 MB ? Offline-ready"
            actionLabel={savedOffline["c1"] ? "Saved" : "Save"}
            onAction={() => toggleOfflinePack("c1", "Acids & Bases Notes")}
          />
        </>
      )}

      {tab === "practice" && (
        <>
          <div style={{ fontSize: 19, fontWeight: 800 }}>Error Notebook & Drills</div>
          <div className="c360-card">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <strong style={{ fontSize: 14 }}>Retry Weak Concepts ({Math.max(0, 6 - resolvedCount)} Qs)</strong>
              <StatusPill label="Due in 24h" tone="danger" />
            </div>
            <p style={{ fontSize: 12, color: "var(--c360-muted)", margin: "6px 0 12px" }}>
              Re-attempt missed MCQs from Trigonometry and Sign Conventions before moving ahead.
            </p>
            <div style={{ display: "flex", gap: 8 }}>
                <button
              type="button"
              className="c360-btn-primary"
              onClick={() => setRetryOpen(true)}
            >
              Start Mistake Retry
            </button>
                <button type="button" className="c360-btn-soft" onClick={handleResetMistakes} disabled={resolvedCount === 0}>Reset Mistakes</button>
              </div>
          </div>

          <ResourceRow
            eyebrow="Mathematics ? Timed Quiz"
            title="Weekly MCQ Test ? Trigonometry"
            meta="15 Qs ? Explanations after submit"
            actionLabel="Start"
            onAction={() => showToast("Starting Trigonometry Quiz...")}
          />
          <ResourceRow
            eyebrow="Physics ? Concept Check"
            title="Mirror & Lens Numericals"
            meta="10 Qs ? Weak area focus"
            actionLabel="Start"
            onAction={() => showToast("Starting Mirror & Lens Drill...")}
          />
        </>
      )}

      {tab === "profile" && (
        <>
          <div style={{ fontSize: 19, fontWeight: 800 }}>Student Profile</div>
          <div
            className="c360-card"
            style={{ display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center" }}
          >
            <div
              style={{
                width: 64,
                height: 64,
                borderRadius: "50%",
                background: "var(--c360-primary)",
                color: "#fff",
                fontWeight: 800,
                fontSize: 20,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                marginBottom: 10,
              }}
            >
              {studentName
                .split(" ")
                .map((n) => n[0])
                .join("")
                .slice(0, 2)
                .toUpperCase()}
            </div>
            <div style={{ fontSize: 18, fontWeight: 800 }}>{studentName}</div>
            <div style={{ fontSize: 12, color: "var(--c360-muted)" }}>{rollCode}</div>
            <div style={{ fontSize: 12, color: "var(--c360-muted)", marginTop: 4 }}>{batchLabel}</div>
          </div>

          <div className="c360-card" style={{ padding: 0, overflow: "hidden" }}>
            <button type="button" className="c360-list-btn" onClick={() => setTab("home")}>
              <span>My Attendance Report</span>
              <span>?</span>
            </button>
            <button
              type="button"
              className="c360-list-btn"
              onClick={() => showToast("Fee Receipts module linked")}
            >
              <span>Fee Receipts &amp; History</span>
              <span>?</span>
            </button>
            <button
              type="button"
              className="c360-list-btn"
              onClick={() => showToast("DPDP Parent/Guardian link active")}
            >
              <span>Parent / Guardian Link</span>
              <span>?</span>
            </button>
            {onLogout && (
              <button
                type="button"
                className="c360-list-btn"
                style={{ color: "var(--c360-danger)" }}
                onClick={onLogout}
              >
                <span>Sign Out</span>
                <span>?</span>
              </button>
            )}
          </div>
        </>
      )}
      <MistakeRetryDrawer
        key={`retry-${resetNonce}`}
        open={retryOpen}
        onClose={() => {
          setRetryOpen(false);
          setSyllabusVersion((v) => v + 1);
        }}
        onResolvedChange={(count) => setResolvedCount(count)}
      />
    </AppShell>
  );
}
