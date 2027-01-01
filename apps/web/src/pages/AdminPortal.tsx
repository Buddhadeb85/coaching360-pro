import React, { useState } from "react";
import { API_BASE_URL } from "../api/feesApi";
import {
  AppShell,
  KpiStrip,
  StatusPill,
} from "../components/ui/PortalPrimitives";
import { FeesConsole } from "./FeesConsole";
import { BatchesConsole } from "./BatchesConsole";
import { AttendanceConsole } from "./AttendanceConsole";

type AdminTab = "overview" | "fees" | "batches" | "attendance";

export function AdminPortal({
  token,
  adminName = "Institute Owner",
  roleLabel = "Admin",
  onLogout,
}: {
  token: string;
  adminName?: string;
  roleLabel?: string;
  onLogout?: () => void;
}) {
  const [tab, setTab] = useState<AdminTab>("overview");
  const [toast, setToast] = useState<string | null>(null);
  const [draining, setDraining] = useState(false);
  const [drainResult, setDrainResult] = useState<string | null>(null);
  const [drainError, setDrainError] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2400);
  };

  const handleDrainAlerts = async () => {
    setDraining(true);
    setDrainError(null);
    try {
      const res = await fetch(`${API_BASE_URL}/attendance/alerts/drain`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `Drain failed (HTTP ${res.status})`);
      }
      setDrainResult(JSON.stringify(data, null, 2));
      showToast("Alerts queue drained");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to drain alerts";
      setDrainError(msg);
      showToast(msg);
    } finally {
      setDraining(false);
    }
  };

  return (
    <AppShell<AdminTab>
      roleLabel={roleLabel}
      activeTab={tab}
      onTabChange={setTab}
      toast={toast}
      tabs={[
        { key: "overview", label: "Overview" },
        { key: "fees", label: "Fees" },
        { key: "batches", label: "Batches" },
        { key: "attendance", label: "Attendance" },
      ]}
    >
      {tab === "overview" && (
        <>
          <div className="c360-hero">
            <div>
              <div style={{ fontSize: 12, opacity: 0.85 }}>Institute Operations</div>
              <div style={{ fontSize: 20, fontWeight: 800, marginTop: 2 }}>
                {adminName}
              </div>
              <div style={{ fontSize: 11, opacity: 0.9, marginTop: 4 }}>
                RBAC-protected console ? Fees, Batches, Attendance &amp; Alerts
              </div>
            </div>
            <StatusPill label="Live API" tone="emerald" />
          </div>

          <KpiStrip
            items={[
              { value: "75%", label: "Alert Floor", accentColor: "#dc2626" },
              { value: "24h", label: "Dedupe TTL", accentColor: "#4f46e5" },
              { value: "409", label: "Dup Guard", accentColor: "#10b981" },
            ]}
          />

          <div className="c360-card">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <strong style={{ fontSize: 14 }}>Low-Attendance Alert Queue</strong>
              <StatusPill label="Worker" tone="indigo" />
            </div>
            <p style={{ fontSize: 12, color: "var(--c360-muted)", margin: "6px 0 12px" }}>
              Trigger <code>POST /api/v1/attendance/alerts/drain</code> to process pending retries and dead-letter checks.
            </p>
            <button
              type="button"
              className="c360-btn-primary"
              disabled={draining}
              onClick={handleDrainAlerts}
            >
              {draining ? "Draining Queue..." : "Drain Alerts Queue"}
            </button>

            {drainError && (
              <div className="c360-alert-banner" role="alert" style={{ marginTop: 10 }}>
                {drainError}
              </div>
            )}

            {drainResult && (
              <pre
                style={{
                  marginTop: 10,
                  background: "#0f172a",
                  color: "#e2e8f0",
                  padding: 12,
                  borderRadius: 10,
                  fontSize: 11,
                  overflowX: "auto",
                }}
              >
                {drainResult}
              </pre>
            )}
          </div>

          <div className="c360-card" style={{ padding: 0, overflow: "hidden" }}>
            <button type="button" className="c360-list-btn" onClick={() => setTab("fees")}>
              <span>Open Fees &amp; Trial Balance</span>
              <span>?</span>
            </button>
            <button type="button" className="c360-list-btn" onClick={() => setTab("batches")}>
              <span>Open Batches &amp; Conflict Check</span>
              <span>?</span>
            </button>
            <button type="button" className="c360-list-btn" onClick={() => setTab("attendance")}>
              <span>Open Bulk Attendance &amp; CSV</span>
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

      {tab === "fees" && (
        <div className="c360-card">
          <FeesConsole token={token} />
        </div>
      )}

      {tab === "batches" && (
        <div className="c360-card">
          <BatchesConsole token={token} />
        </div>
      )}

      {tab === "attendance" && (
        <div className="c360-card">
          <AttendanceConsole token={token} />
        </div>
      )}
    </AppShell>
  );
}
