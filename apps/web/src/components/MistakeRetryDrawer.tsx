import React, { useEffect, useMemo, useState } from "react";
import { MISTAKE_NOTEBOOK_SEED, MistakeItem } from "../data/mistakeNotebook";
import { StatusPill } from "./ui/PortalPrimitives";

const RESOLVED_KEY = "c360_resolved_mistakes_v1";
const SYLLABUS_KEY = "c360_combined_syllabus_v1";

function applyTopicResolutionToStorage(topicId: string) {
  try {
    const raw = localStorage.getItem(SYLLABUS_KEY);
    if (!raw) return;
    const list = JSON.parse(raw);
    if (!Array.isArray(list)) return;
    const next = list.map((item: Record<string, unknown>) => {
      if (item.id !== topicId) return item;
      const currentMistakes = typeof item.openMistakes === "number" ? item.openMistakes : 0;
      const currentScore = typeof item.conceptScore === "number" ? item.conceptScore : 60;
      return {
        ...item,
        openMistakes: Math.max(0, currentMistakes - 1),
        conceptScore: Math.min(100, currentScore + 8),
      };
    });
    localStorage.setItem(SYLLABUS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage failures
  }
}

export function MistakeRetryDrawer({
  open,
  onClose,
  onResolvedChange,
}: {
  open: boolean;
  onClose: () => void;
  onResolvedChange?: (resolvedCount: number) => void;
}) {
  const [resolvedIds, setResolvedIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(RESOLVED_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed.filter((x): x is string => typeof x === "string");
      }
    } catch {
      // ignore
    }
    return [];
  });

  const queue: MistakeItem[] = useMemo(
    () => MISTAKE_NOTEBOOK_SEED.filter((m) => !resolvedIds.includes(m.id)),
    [resolvedIds]
  );

  const [index, setIndex] = useState(0);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(RESOLVED_KEY, JSON.stringify(resolvedIds));
    } catch {
      // ignore
    }
    onResolvedChange?.(resolvedIds.length);
  }, [resolvedIds, onResolvedChange]);

  useEffect(() => {
    if (index >= queue.length) setIndex(0);
    setSelectedOption(null);
    setSubmitted(false);
  }, [queue.length, index, open]);

  if (!open) return null;

  const current = queue[index] ?? null;

  const handleSubmit = () => {
    if (!current || selectedOption === null) return;
    setSubmitted(true);
    if (selectedOption === current.correctIndex) {
      applyTopicResolutionToStorage(current.topicId);
      setResolvedIds((prev) => (prev.includes(current.id) ? prev : [...prev, current.id]));
    }
  };

  const handleNext = () => {
    setSelectedOption(null);
    setSubmitted(false);
    setIndex((prev) => (queue.length > 0 ? (prev + 1) % queue.length : 0));
  };

  const handleResetDemo = () => {
    setResolvedIds([]);
    setIndex(0);
    setSelectedOption(null);
    setSubmitted(false);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Interactive Mistake Retry Drawer"
      style={{
        position: "absolute",
        inset: 0,
        zIndex: 30,
        background: "rgba(15, 23, 42, 0.58)",
        display: "flex",
        alignItems: "flex-end",
      }}
    >
      <div
        style={{
          width: "100%",
          maxHeight: "86%",
          background: "var(--c360-canvas)",
          borderTopLeftRadius: 24,
          borderTopRightRadius: 24,
          borderTop: "1px solid var(--c360-border)",
          padding: 16,
          overflowY: "auto",
          display: "flex",
          flexDirection: "column",
          gap: 12,
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <div style={{ fontSize: 15, fontWeight: 800 }}>Mistake Retry Drawer</div>
            <div style={{ fontSize: 11, color: "var(--c360-muted)" }}>
              {queue.length} pending ? {resolvedIds.length} mastered offline
            </div>
          </div>
          <button type="button" className="c360-btn-soft" onClick={onClose}>
            Close
          </button>
        </div>

        {!current ? (
          <div className="c360-card" style={{ textAlign: "center" }}>
            <StatusPill label="All Clear" tone="emerald" />
            <div style={{ fontSize: 15, fontWeight: 800, marginTop: 8 }}>
              Every Error Notebook item resolved
            </div>
            <p style={{ fontSize: 12, color: "var(--c360-muted)", margin: "6px 0 12px" }}>
              Your Syllabus Readiness scores were updated for the mastered topics.
            </p>
            <button type="button" className="c360-btn-soft" onClick={handleResetDemo}>
              Reset Practice Queue
            </button>
          </div>
        ) : (
          <div className="c360-card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <span style={{ fontSize: 11, fontWeight: 700, color: "var(--c360-primary)", textTransform: "uppercase" }}>
                {current.subject} ? {current.chapter}
              </span>
              <StatusPill label={current.tag} tone="indigo" />
            </div>

            <div style={{ fontSize: 14, fontWeight: 700, lineHeight: 1.45 }}>
              {current.question}
            </div>

            <div style={{ fontSize: 11, color: "var(--c360-muted)" }}>
              Past slip: <strong>{current.mistakePattern}</strong>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {current.options.map((opt, idx) => {
                const picked = selectedOption === idx;
                return (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => {
                      setSelectedOption(idx);
                      setSubmitted(false);
                    }}
                    style={{
                      textAlign: "left",
                      padding: "10px 12px",
                      borderRadius: 12,
                      border: picked ? "2px solid var(--c360-primary)" : "1px solid var(--c360-border)",
                      background: picked ? "var(--c360-primary-soft)" : "var(--c360-surface)",
                      fontSize: 12,
                      fontWeight: picked ? 700 : 500,
                      cursor: "pointer",
                    }}
                  >
                    {opt}
                  </button>
                );
              })}
            </div>

            {submitted && (
              <div
                className={selectedOption === current.correctIndex ? "c360-card" : "c360-alert-banner"}
                style={{
                  background: selectedOption === current.correctIndex ? "#ecfdf5" : undefined,
                  borderColor: selectedOption === current.correctIndex ? "#a7f3d0" : undefined,
                  color: selectedOption === current.correctIndex ? "#065f46" : undefined,
                }}
              >
                <div style={{ fontWeight: 800, fontSize: 12 }}>
                  {selectedOption === current.correctIndex
                    ? "Mastered! Topic readiness +8% & -1 error."
                    : "Not quite ? review the concept below."}
                </div>
                <div style={{ fontSize: 12, marginTop: 4 }}>{current.explanation}</div>
              </div>
            )}

            <div style={{ display: "flex", gap: 8 }}>
              {!submitted ? (
                <button
                  type="button"
                  className="c360-btn-primary"
                  disabled={selectedOption === null}
                  onClick={handleSubmit}
                >
                  Check Answer
                </button>
              ) : (
                <button type="button" className="c360-btn-primary" onClick={handleNext}>
                  Next Mistake
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
