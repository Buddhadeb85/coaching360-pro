import React from "react";
import "./portal.css";

export type PillTone = "indigo" | "danger" | "emerald" | "slate";

export function StatusPill({
  label,
  tone = "indigo",
}: {
  label: string;
  tone?: PillTone;
}) {
  return <span className={`c360-pill c360-pill-${tone}`}>{label}</span>;
}

export interface KpiItem {
  value: string;
  label: string;
  accentColor: string;
}

export function KpiStrip({ items }: { items: KpiItem[] }) {
  return (
    <div className="c360-kpi-grid">
      {items.map((item) => (
        <div
          key={item.label}
          className="c360-kpi"
          style={{ borderLeftColor: item.accentColor }}
        >
          <div className="c360-kpi-val">{item.value}</div>
          <div className="c360-kpi-label">{item.label}</div>
        </div>
      ))}
    </div>
  );
}

export function ScheduleCard({
  subject,
  statusLabel,
  statusTone,
  title,
  meta,
  actionLabel,
  actionDanger,
  onAction,
  secondaryActionLabel,
  onSecondaryAction,
}: {
  subject: string;
  statusLabel: string;
  statusTone: PillTone;
  title: string;
  meta: string;
  actionLabel?: string;
  actionDanger?: boolean;
  onAction?: () => void;
  secondaryActionLabel?: string;
  onSecondaryAction?: () => void;
}) {
  return (
    <div className="c360-card">
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 6,
        }}
      >
        <span
          style={{
            fontSize: 11,
            fontWeight: 700,
            color: "var(--c360-primary)",
            textTransform: "uppercase",
          }}
        >
          {subject}
        </span>
        <StatusPill label={statusLabel} tone={statusTone} />
      </div>
      <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 4 }}>{title}</div>
      <div style={{ fontSize: 12, color: "var(--c360-muted)" }}>{meta}</div>
      {(actionLabel || secondaryActionLabel) && (
        <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
          {actionLabel && onAction && (
            <button
              type="button"
              className={actionDanger ? "c360-btn-danger" : "c360-btn-primary"}
              onClick={onAction}
            >
              {actionLabel}
            </button>
          )}
          {secondaryActionLabel && onSecondaryAction && (
            <button
              type="button"
              className="c360-btn-soft"
              onClick={onSecondaryAction}
            >
              {secondaryActionLabel}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function ResourceRow({
  eyebrow,
  title,
  meta,
  actionLabel,
  onAction,
}: {
  eyebrow: string;
  title: string;
  meta: string;
  actionLabel: string;
  onAction: () => void;
}) {
  return (
    <div
      className="c360-card"
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 12,
        padding: 14,
      }}
    >
      <div>
        <div
          style={{
            fontSize: 11,
            fontWeight: 700,
            color: "var(--c360-primary)",
            textTransform: "uppercase",
          }}
        >
          {eyebrow}
        </div>
        <div style={{ fontSize: 14, fontWeight: 700, margin: "2px 0" }}>{title}</div>
        <div style={{ fontSize: 12, color: "var(--c360-muted)" }}>{meta}</div>
      </div>
      <button type="button" className="c360-btn-soft" onClick={onAction}>
        {actionLabel}
      </button>
    </div>
  );
}

export interface NavTab<T extends string> {
  key: T;
  label: string;
}

export function AppShell<T extends string>({
  roleLabel,
  tabs,
  activeTab,
  onTabChange,
  toast,
  children,
}: {
  roleLabel: string;
  tabs: NavTab<T>[];
  activeTab: T;
  onTabChange: (tab: T) => void;
  toast?: string | null;
  children: React.ReactNode;
}) {
  return (
    <div className="c360-app-bg">
      <div className="c360-shell">
        <header className="c360-topbar">
          <div className="c360-brand">
            COACHING360 <span>PRO</span>
          </div>
          <span className="c360-role-chip">{roleLabel}</span>
        </header>

        <main className="c360-scroll">{children}</main>

        {toast && (
          <div
            role="status"
            style={{
              position: "absolute",
              bottom: 68,
              left: "50%",
              transform: "translateX(-50%)",
              background: "#0f172a",
              color: "#fff",
              fontSize: 12,
              fontWeight: 600,
              padding: "8px 16px",
              borderRadius: 999,
              whiteSpace: "nowrap",
              boxShadow: "0 10px 25px rgba(15,23,42,0.35)",
            }}
          >
            {toast}
          </div>
        )}

        <nav className="c360-bottom-nav" aria-label="Primary navigation">
          {tabs.map((tab) => {
            const active = tab.key === activeTab;
            return (
              <button
                key={tab.key}
                type="button"
                className="c360-nav-btn"
                onClick={() => onTabChange(tab.key)}
              >
                <span className={`c360-nav-dot${active ? " active" : ""}`} />
                <span className={`c360-nav-label${active ? " active" : ""}`}>
                  {tab.label}
                </span>
              </button>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
