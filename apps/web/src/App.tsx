import React, { useEffect, useState } from "react";
import { RoleLoginLanding, PortalRole } from "./components/RoleLoginLanding";
import { StudentPortal } from "./pages/StudentPortal";
import { ParentsPortal } from "./pages/ParentsPortal";
import { AdminPortal } from "./pages/AdminPortal";
import { OwnerCommand } from "./pages/OwnerCommand";

const SESSION_KEY = "c360_auth_session_v1";
const API_BASE = (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_API_URL || "http://127.0.0.1:4000";

interface AuthSession {
  token?: string;
  role: PortalRole;
  email: string;
  name?: string;
  studentId?: string | null;
  studentCode?: string | null;
  standard?: string | null;
}

function normalizeRole(raw: unknown, fallback: PortalRole): PortalRole {
  const val = String(raw || "").toUpperCase();
  if (val === "STUDENT" || val === "PARENT" || val === "ADMIN" || val === "OWNER") {
    return val;
  }
  if (val === "INSTITUTE_ADMIN" || val === "SUPER_ADMIN" || val === "TEACHER" || val === "FACULTY") {
    return "ADMIN";
  }
  if (val === "INSTITUTE_OWNER") {
    return "OWNER";
  }
  return fallback;
}

function readSession(): AuthSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AuthSession;
    if (!parsed || !parsed.email) return null;
    return { ...parsed, role: normalizeRole(parsed.role, "STUDENT") };
  } catch {
    return null;
  }
}

export function App() {
  const [session, setSession] = useState<AuthSession | null>(() => readSession());
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    try {
      if (session) {
        localStorage.setItem(SESSION_KEY, JSON.stringify(session));
      } else {
        localStorage.removeItem(SESSION_KEY);
      }
    } catch {
      // ignore storage failures in restricted contexts
    }
  }, [session]);

  const handleLogin = async ({
    role,
    email,
    password,
  }: {
    role: PortalRole;
    email: string;
    password: string;
  }) => {
    setLoading(true);
    setErrorMessage("");
    try {
      const res = await fetch(`${API_BASE}/api/v1/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, requestedRole: role }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMessage(data?.message || "Invalid credentials.");
        return;
      }

      const verifiedRole = normalizeRole(
        data?.user?.role ?? data?.role ?? role,
        role
      );

      setSession({
        token: data?.token ?? data?.accessToken,
        role: verifiedRole,
        email: data?.user?.email ?? email,
        name: data?.user?.fullName ?? data?.user?.name,
        studentId: data?.user?.studentId ?? null,
        studentCode: data?.user?.studentCode ?? null,
        standard: data?.user?.standard ?? null,
      });
    } catch {
      setErrorMessage("Unable to reach the auth service. Check API (:4000) or try offline mode.");
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = () => {
    setErrorMessage("");
    setSession(null);
  };

  if (!session) {
    return (
      <RoleLoginLanding
        onSubmitLogin={handleLogin}
        loading={loading}
        errorMessage={errorMessage}
      />
    );
  }

  const role = String(session.role || "").toUpperCase();
  if (role === "PARENT") {
    return (
      <ParentsPortal
        token={session.token || "offline-demo-token"}
        parentName={session.name || session.email}
        onLogout={handleLogout}
      />
    );
  }

  if ((role === "INSTITUTE_ADMIN" || role === "ADMIN")) {
    return (
      <AdminPortal
        token={session.token || "offline-demo-token"}
        adminName={session.name || session.email}
        onLogout={handleLogout}
      />
    );
  }

  if ((role === "INSTITUTE_OWNER" || role === "OWNER")) {
    return (
      <OwnerCommand
        token={session.token || "offline-demo-token"}
        ownerName={session.name || session.email}
        onLogout={handleLogout}
      />
    );
  }

  if (session.role === "STUDENT") {
    return (
      <div>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            padding: "8px 14px",
            borderBottom: "1px solid var(--c360-border)",
            background: "var(--c360-surface)",
            fontSize: 12,
          }}
        >
          <span>
            Signed in as <strong>{session.email}</strong> (Student)
          </span>
          <button type="button" className="c360-btn-soft" onClick={handleLogout}>
            Sign Out
          </button>
        </div>
        <StudentPortal
          token={session.token || "offline-demo-token"}
          studentId={session.studentId ?? undefined}
          studentName={session.name || session.email}
          rollCode={session.studentCode ?? undefined}
          batchLabel={session.standard ? `Standard ${session.standard}` : undefined}
          onLogout={handleLogout}
        />
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 720, margin: "32px auto", padding: 16 }}>
      <div className="c360-card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <h2 style={{ margin: 0, fontSize: 18 }}>{session.role} Portal</h2>
          <button type="button" className="c360-btn-soft" onClick={handleLogout}>
            Switch Role / Sign Out
          </button>
        </div>
        <p style={{ margin: 0, fontSize: 13, color: "var(--c360-muted)" }}>
          Authenticated as <strong>{session.email}</strong>. Connect your <code>{session.role}</code> view component
          here once ready.
        </p>
      </div>
    </div>
  );
}

export default App;
