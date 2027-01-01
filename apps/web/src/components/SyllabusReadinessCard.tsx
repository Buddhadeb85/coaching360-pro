import React, { useEffect, useMemo, useState } from "react";
import {
  BoardCode,
  COMBINED_SYLLABUS_SEED,
  computeReadiness,
  MasteryStatus,
  SyllabusTopic,
} from "../data/combinedSyllabus";
import { StatusPill } from "./ui/PortalPrimitives";

const STORAGE_KEY = "c360_combined_syllabus_v1";

const NEXT_STATUS: Record<MasteryStatus, MasteryStatus> = {
  NOT_STARTED: "IN_PROGRESS",
  IN_PROGRESS: "BOARD_READY",
  BOARD_READY: "COMPETITIVE_READY",
  COMPETITIVE_READY: "NOT_STARTED",
};

export function SyllabusReadinessCard({
  defaultStandard = 10,
}: {
  defaultStandard?: 8 | 10 | 12;
}) {
  const [topics, setTopics] = useState<SyllabusTopic[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // fall back to seed
    }
    return COMBINED_SYLLABUS_SEED;
  });

  const [standard, setStandard] = useState<8 | 10 | 12>(defaultStandard);
  const [boardFilter, setBoardFilter] = useState<"ALL" | BoardCode>("ALL");

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(topics));
    } catch {
      // ignore storage quota errors
    }
  }, [topics]);

  const filtered = useMemo(
    () =>
      topics.filter(
        (t) =>
          t.standard === standard &&
          (boardFilter === "ALL" || t.boards.includes(boardFilter))
      ),
    [topics, standard, boardFilter]
  );

  const metrics = useMemo(() => computeReadiness(filtered), [filtered]);

  const cycleStatus = (id: string) => {
    setTopics((prev) =>
      prev.map((t) =>
        t.id === id ? { ...t, status: NEXT_STATUS[t.status] } : t
      )
    );
  };

  const bumpConceptScore = (id: string) => {
    setTopics((prev) =>
      prev.map((t) => {
        if (t.id !== id) return t;
        const nextScore = t.conceptScore >= 100 ? 50 : Math.min(100, t.conceptScore + 10);
        const nextMistakes = nextScore >= 90 ? 0 : Math.max(0, t.openMistakes - 1);
        return { ...t, conceptScore: nextScore, openMistakes: nextMistakes };
      })
    );
  };

  const handleResetSyllabus = () => {
    const fresh = COMBINED_SYLLABUS_SEED.map((item) => ({ ...item, boards: [...item.boards], examTags: [...item.examTags] }));
    setTopics(fresh);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(fresh));
    } catch {
      // ignore storage quota errors
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div className="c360-card">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <div>
            <div style={{ fontSize: 14, fontWeight: 800 }}>Combined Syllabus Readiness</div>
            <div style={{ fontSize: 11, color: "var(--c360-muted)" }}>
              Board-aligned (CBSE/ICSE/State) + Competitive Foundation
            </div>
          </div>
          <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
            <StatusPill label={`${metrics.combinedReadiness}% Index`} tone="indigo" />
            <button type="button" className="c360-btn-soft" onClick={handleResetSyllabus}>Reset Syllabus</button>
          </div>
        </div>

        <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
          <select
            aria-label="Standard"
            value={standard}
            onChange={(e) => setStandard(Number(e.target.value) as 8 | 10 | 12)}
            style={{ flex: 1, padding: "8px 10px", borderRadius: 10, border: "1px solid var(--c360-border)", fontSize: 12, fontWeight: 700 }}
          >
            <option value={8}>Class 8 Foundation</option>
            <option value={10}>Class 10 Board + Olympiad</option>
            <option value={12}>Class 12 + JEE/NEET/CUET</option>
          </select>
          <select
            aria-label="Board"
            value={boardFilter}
            onChange={(e) => setBoardFilter(e.target.value as "ALL" | BoardCode)}
            style={{ flex: 1, padding: "8px 10px", borderRadius: 10, border: "1px solid var(--c360-border)", fontSize: 12, fontWeight: 700 }}
          >
            <option value="ALL">All Boards</option>
            <option value="CBSE">CBSE</option>
            <option value="ICSE">ICSE</option>
            <option value="STATE">State Board</option>
          </select>
        </div>

        <div style={{ marginTop: 12, display: "grid", gap: 8 }}>
          <div>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, fontWeight: 700 }}>
              <span>Board Readiness</span>
              <span>{metrics.boardReadiness}%</span>
            </div>
            <div className="c360-progress-track">
              <div className="c360-progress-fill" style={{ width: `${metrics.boardReadiness}%` }} />
            </div>
          </div>

          <div>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, fontWeight: 700 }}>
              <span>Competitive / Conceptual Readiness</span>
              <span>{metrics.competitiveReadiness}%</span>
            </div>
            <div className="c360-progress-track">
              <div
                className="c360-progress-fill"
                style={{ width: `${metrics.competitiveReadiness}%`, background: "#10b981" }}
              />
            </div>
          </div>
        </div>

        {metrics.priorityTopic && (
          <div className="c360-alert-banner" style={{ marginTop: 12 }}>
            Focus Next: {metrics.priorityTopic.subject} ? {metrics.priorityTopic.topic} ({metrics.priorityTopic.openMistakes} open mistakes)
          </div>
        )}
      </div>

      {filtered.map((item) => (
        <div key={item.id} className="c360-card">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <span style={{ fontSize: 11, fontWeight: 700, color: "var(--c360-primary)", textTransform: "uppercase" }}>
              {item.subject} ? {item.boards.join("/")}
            </span>
            <StatusPill
              label={item.status.replace(/_/g, " ")}
              tone={item.status === "COMPETITIVE_READY" ? "emerald" : item.status === "NOT_STARTED" ? "danger" : "indigo"}
            />
          </div>
          <div style={{ fontSize: 14, fontWeight: 800, marginTop: 4 }}>{item.topic}</div>
          <div style={{ fontSize: 11, color: "var(--c360-muted)", marginTop: 2 }}>
            {item.bloomTarget} ? {item.examTags.join(", ")} ? Concept {item.conceptScore}% ? Errors {item.openMistakes}
          </div>
          <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
            <button type="button" className="c360-btn-soft" onClick={() => cycleStatus(item.id)}>
              Cycle Stage
            </button>
            <button type="button" className="c360-btn-soft" onClick={() => bumpConceptScore(item.id)}>
              +10% Concept Drill
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
