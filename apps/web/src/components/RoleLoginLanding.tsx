import React, { useState } from "react";
import { StatusPill } from "./ui/PortalPrimitives";

export type PortalRole = "STUDENT" | "PARENT" | "ADMIN" | "OWNER";

export interface RoleCredentialPreset {
  role: PortalRole;
  label: string;
  subtitle: string;
  portalTarget: string;
  email: string;
  passwordHint: string;
  badgeTone: "indigo" | "emerald" | "slate";
  perks: string[];
}

export const ROLE_PRESETS: RoleCredentialPreset[] = [
  {
    role: "STUDENT",
    label: "Student",
    subtitle: "CBSE/ICSE + JEE/NEET/Olympiad",
    portalTarget: "StudentPortal",
    email: "student.demo@coaching360.local",
    passwordHint: "Seeded student pass (or offline demo)",
    badgeTone: "indigo",
    perks: ["Syllabus Readiness", "Mistake Retry Drawer", "Offline Packs"],
  },
  {
    role: "PARENT",
    label: "Parents",
    subtitle: "Live ward progress & fee receipts",
    portalTarget: "ParentsPortal",
    email: "parent.demo@coaching360.local",
    passwordHint: "Seeded parent pass",
    badgeTone: "emerald",
    perks: ["Attendance Alerts", "Readiness Digest", "Fee Ledger"],
  },
  {
    role: "ADMIN",
    label: "Admin / Teachers",
    subtitle: "Batches, tests, doubts & chapters",
    portalTarget: "AdminPortal",
    email: "teacher.demo@coaching360.local",
    passwordHint: "Seeded faculty/admin pass",
    badgeTone: "slate",
    perks: ["Chapter Publishing", "Error Analytics", "Batch Roster"],
  },
  {
    role: "OWNER",
    label: "Owner",
    subtitle: "Multi-center P&L, staff & ROI",
    portalTarget: "OwnerCommand",
    email: "owner.demo@coaching360.local",
    passwordHint: "Seeded owner pass",
    badgeTone: "slate",
    perks: ["Center Revenue", "Faculty Load", "Renewal Funnel"],
  },
];

const USPS = [
  { title: "Board + Competitive Sync", desc: "Tracks CBSE/ICSE weightage alongside JEE, NEET, and Olympiad readiness." },
  { title: "Spaced Mistake Recovery", desc: "Turns every test slip into a retry drill that boosts topic mastery live." },
  { title: "Offline-First Resilience", desc: "Local persistence keeps study queues and readiness checks usable on low bandwidth." },
  { title: "4-Role Accountability", desc: "Dedicated views for students, parents, teachers, and center owners." },
];

const RESULTS = [
  { metric: "94.2%", label: "Board Pass Rate" },
  { metric: "+18 pts", label: "Avg Mock Lift" },
  { metric: "68%", label: "Repeat Errors Cut" },
  { metric: "100%", label: "Fee & Attendance Trace" },
];

const REVIEWS = [
  { name: "Ananya Sen (Class X Parent)", quote: "I can see weak chapters and attendance in one tap without chasing messages." },
  { name: "Rohan Chatterjee (JEE Foundation)", quote: "The mistake retry queue fixed my sign-convention slips before unit tests." },
  { name: "S. Mukherjee (Physics Faculty)", quote: "Publishing chapters and spotting error patterns takes minutes instead of spreadsheets." },
];

export function RoleLoginLanding({
  onSubmitLogin,
  loading = false,
  errorMessage = "",
}: {
  onSubmitLogin: (payload: { role: PortalRole; email: string; password: string }) => void;
  loading?: boolean;
  errorMessage?: string;
}) {
  const [selectedRole, setSelectedRole] = useState<PortalRole>("STUDENT");
  const activePreset = ROLE_PRESETS.find((r) => r.role === selectedRole) ?? ROLE_PRESETS[0];

  const [email, setEmail] = useState(activePreset.email);
  const [password, setPassword] = useState("");
  const [offerClaimed, setOfferClaimed] = useState(false);

  const handleSelectRole = (preset: RoleCredentialPreset) => {
    setSelectedRole(preset.role);
    setEmail(preset.email);
    setPassword("");
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmitLogin({ role: selectedRole, email: email.trim(), password });
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18, padding: 16, maxWidth: 1120, margin: "0 auto" }}>
      {/* Hero Banner + Login Card */}
      <section
        className="c360-card"
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))",
          gap: 18,
          alignItems: "start",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <StatusPill label="COACHING360 PRO" tone="indigo" />
            <StatusPill label="Offline-First Ready" tone="emerald" />
          </div>
          <h1 style={{ margin: 0, fontSize: 26, fontWeight: 900, lineHeight: 1.2 }}>
            One Academic Command Center for Boards, Foundations &amp; Coaching Centers
          </h1>
          <p style={{ margin: 0, fontSize: 13, color: "var(--c360-muted)", lineHeight: 1.55 }}>
            Sign in with your assigned role to open your workspace?students drill mistakes, parents track readiness,
            teachers manage batches, and owners monitor center growth.
          </p>

          {/* Offers Strip */}
          <div
            style={{
              padding: 12,
              borderRadius: 14,
              border: "1px dashed var(--c360-primary)",
              background: "var(--c360-primary-soft)",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 12,
              flexWrap: "wrap",
            }}
          >
            <div>
              <div style={{ fontSize: 12, fontWeight: 800 }}>Launch Offer: Free Diagnostic + 14-Day Foundation Trial</div>
              <div style={{ fontSize: 11, color: "var(--c360-muted)" }}>
                Includes CBSE/ICSE readiness audit &amp; sibling fee-waiver eligibility check.
              </div>
            </div>
            <button
              type="button"
              className="c360-btn-soft"
              onClick={() => {
                setSelectedRole("STUDENT");
                setEmail(ROLE_PRESETS[0].email);
                setOfferClaimed(true);
              }}
            >
              {offerClaimed ? "Trial Selected" : "Claim Trial"}
            </button>
          </div>
        </div>

        {/* Multi-Role Login Panel */}
        <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ fontSize: 13, fontWeight: 800 }}>Select Login Role</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8 }}>
            {ROLE_PRESETS.map((preset) => {
              const active = preset.role === selectedRole;
              return (
                <button
                  key={preset.role}
                  type="button"
                  onClick={() => handleSelectRole(preset)}
                  style={{
                    textAlign: "left",
                    padding: 10,
                    borderRadius: 12,
                    cursor: "pointer",
                    border: active ? "2px solid var(--c360-primary)" : "1px solid var(--c360-border)",
                    background: active ? "var(--c360-primary-soft)" : "var(--c360-surface)",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                    <strong style={{ fontSize: 12 }}>{preset.label}</strong>
                    <StatusPill label={preset.portalTarget} tone={preset.badgeTone === "emerald" ? "emerald" : "indigo"} />
                  </div>
                  <div style={{ fontSize: 10, color: "var(--c360-muted)", marginTop: 4 }}>{preset.subtitle}</div>
                </button>
              );
            })}
          </div>

          <div style={{ fontSize: 11, color: "var(--c360-muted)" }}>
            Credential hint: <strong>{activePreset.passwordHint}</strong>
          </div>

          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
            Email / Login ID
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              style={{ padding: "9px 11px", borderRadius: 10, border: "1px solid var(--c360-border)" }}
            />
          </label>

          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
            Password
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter seeded or account password"
              style={{ padding: "9px 11px", borderRadius: 10, border: "1px solid var(--c360-border)" }}
            />
          </label>

          {errorMessage && (
            <div className="c360-alert-banner" role="alert">
              {errorMessage}
            </div>
          )}

          <button type="submit" className="c360-btn-primary" disabled={loading}>
            {loading ? "Signing In..." : `Sign In as ${activePreset.label}`}
          </button>
        </form>
      </section>

      {/* Results Strip */}
      <section style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 10 }}>
        {RESULTS.map((r) => (
          <div key={r.label} className="c360-card" style={{ textAlign: "center" }}>
            <div style={{ fontSize: 22, fontWeight: 900, color: "var(--c360-primary)" }}>{r.metric}</div>
            <div style={{ fontSize: 12, color: "var(--c360-muted)", marginTop: 2 }}>{r.label}</div>
          </div>
        ))}
      </section>

      {/* USP Cards */}
      <section style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 10 }}>
        {USPS.map((u) => (
          <div key={u.title} className="c360-card">
            <strong style={{ fontSize: 13 }}>{u.title}</strong>
            <p style={{ fontSize: 12, color: "var(--c360-muted)", margin: "6px 0 0", lineHeight: 1.45 }}>{u.desc}</p>
          </div>
        ))}
      </section>

      {/* Reviews */}
      <section style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 10 }}>
        {REVIEWS.map((rev) => (
          <blockquote key={rev.name} className="c360-card" style={{ margin: 0 }}>
            <p style={{ fontSize: 12, lineHeight: 1.5, margin: 0 }}>"{rev.quote}"</p>
            <footer style={{ fontSize: 11, fontWeight: 700, color: "var(--c360-muted)", marginTop: 8 }}>
              ? {rev.name}
            </footer>
          </blockquote>
        ))}
      </section>
    </div>
  );
}
