import React, { useMemo, useState } from "react";
import { StudentAttendanceCard } from "../components/StudentAttendanceCard";
import {
  AppShell,
  KpiStrip,
  ResourceRow,
  StatusPill,
} from "../components/ui/PortalPrimitives";

type ParentTab = "wards" | "attendance" | "fees" | "alerts";

export function ParentsPortal({
  token,
  parentId,
  parentName = "Guardian",
  linkedStudentIds = [],
  onLogout,
}: {
  token: string;
  parentId?: string;
  parentName?: string;
  linkedStudentIds?: string[];
  onLogout?: () => void;
}) {
  const [tab, setTab] = useState<ParentTab>("wards");
  const [toast, setToast] = useState<string | null>(null);
  const [selectedWardId, setSelectedWardId] = useState<string>(() => {
    const storageKey = `coaching360:selected_ward:${parentId || "parent"}`;
    const saved = localStorage.getItem(storageKey);
    if (saved) return saved;
    return linkedStudentIds[0] || "";
  });

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2200);
  };

  const handleSelectWard = (wardId: string) => {
    setSelectedWardId(wardId);
    const storageKey = `coaching360:selected_ward:${parentId || "parent"}`;
    if (wardId) {
      localStorage.setItem(storageKey, wardId);
    } else {
      localStorage.removeItem(storageKey);
    }
  };

  const wardOptions = useMemo(() => {
    if (linkedStudentIds.length > 0) return linkedStudentIds;
    return selectedWardId ? [selectedWardId] : [];
  }, [linkedStudentIds, selectedWardId]);

  return (
    <AppShell<ParentTab>
      roleLabel="Parent Portal"
      activeTab={tab}
      onTabChange={setTab}
      toast={toast}
      tabs={[
        { key: "wards", label: "Wards" },
        { key: "attendance", label: "Attendance" },
        { key: "fees", label: "Fees" },
        { key: "alerts", label: "Alerts" },
      ]}
    >
      {tab === "wards" && (
        <>
          <div className="c360-hero">
            <div>
              <div style={{ fontSize: 12, opacity: 0.85 }}>Guardian Workspace</div>
              <div style={{ fontSize: 20, fontWeight: 800, marginTop: 2 }}>
                {parentName}
              </div>
              <div style={{ fontSize: 11, opacity: 0.9, marginTop: 4 }}>
                DPDP-scoped ward monitoring ? {wardOptions.length || 1} linked
              </div>
            </div>
            <StatusPill label="Active" tone="emerald" />
          </div>

          <KpiStrip
            items={[
              { value: String(wardOptions.length || 1), label: "Linked Wards", accentColor: "#4f46e5" },
              { value: "75%", label: "Alert Floor", accentColor: "#f59e0b" },
              { value: "DPDP", label: "Scope Guard", accentColor: "#10b981" },
            ]}
          />

          <div className="c360-card">
            <label
              htmlFor="c360-ward-select"
              style={{ display: "block", fontSize: 12, fontWeight: 700, marginBottom: 6 }}
            >
              Active Ward
            </label>
            {wardOptions.length > 0 ? (
              <select
                id="c360-ward-select"
                value={selectedWardId}
                onChange={(e) => handleSelectWard(e.target.value)}
                style={{
                  width: "100%",
                  padding: "10px 12px",
                  borderRadius: 10,
                  border: "1px solid var(--c360-border)",
                  background: "var(--c360-surface)",
                  fontSize: 13,
                  fontWeight: 600,
                }}
              >
                {wardOptions.map((id) => (
                  <option key={id} value={id}>
                    Ward ID: {id}
                  </option>
                ))}
              </select>
            ) : (
              <div style={{ fontSize: 12, color: "var(--c360-muted)" }}>
                No ward IDs found in token claims; using server-scoped parent lookup.
              </div>
            )}
          </div>

          <div className="c360-card">
            <StudentAttendanceCard
              {...({
                token,
                role: "PARENT",
                studentId: selectedWardId || undefined,
                linkedStudentIds: wardOptions,
                onSelectStudent: handleSelectWard,
              } as Record<string, unknown>)}
            />
          </div>
        </>
      )}

      {tab === "attendance" && (
        <>
          <div style={{ fontSize: 19, fontWeight: 800 }}>Ward Attendance Breakdown</div>
          <div className="c360-card">
            <StudentAttendanceCard
              {...({
                token,
                role: "PARENT",
                studentId: selectedWardId || undefined,
                linkedStudentIds: wardOptions,
                onSelectStudent: handleSelectWard,
              } as Record<string, unknown>)}
            />
          </div>
        </>
      )}

      {tab === "fees" && (
        <>
          <div style={{ fontSize: 19, fontWeight: 800 }}>Fee Plans &amp; Receipts</div>
          <ResourceRow
            eyebrow="Receipt Ledger"
            title="Current Term Fee Statement"
            meta="DPDP-scoped ? Downloadable receipt history"
            actionLabel="Refresh"
            onAction={() => showToast("Syncing receipt ledger...")}
          />
          <ResourceRow
            eyebrow="Installments"
            title="Upcoming Batch Schedule"
            meta="Check with institute office for UPI/NEFT reference"
            actionLabel="Details"
            onAction={() => showToast("Opening fee schedule...")}
          />
        </>
      )}

      {tab === "alerts" && (
        <>
          <div style={{ fontSize: 19, fontWeight: 800 }}>Low-Attendance Alerts</div>
          <div className="c360-card">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <strong style={{ fontSize: 14 }}>Automated 75% Threshold</strong>
              <StatusPill label="24h Dedupe" tone="indigo" />
            </div>
            <p style={{ fontSize: 12, color: "var(--c360-muted)", margin: "6px 0 0" }}>
              Notifications are deduplicated per 24-hour window and only show wards authorized for your account.
            </p>
          </div>

          <div className="c360-card" style={{ padding: 0, overflow: "hidden" }}>
            <button type="button" className="c360-list-btn" onClick={() => setTab("wards")}>
              <span>Switch Active Ward</span>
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
    </AppShell>
  );
}
