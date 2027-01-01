import crypto from "crypto";
import http from "http";
import express from "express";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "../src/config/prisma";
import { attendanceRouter } from '../src/modules/attendance/index';

function base64Url(input: Buffer | string): string {
  return Buffer.from(input)
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

function signTestJwt(payload: Record<string, unknown>, secret: string): string {
  const header = base64Url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = base64Url(JSON.stringify(payload));
  const sig = base64Url(
    crypto.createHmac("sha256", secret).update(`${header}.${body}`).digest()
  );
  return `${header}.${body}.${sig}`;
}

function decodeTestJwtPayload(authHeader?: string): Record<string, unknown> | null {
  if (!authHeader || !authHeader.startsWith("Bearer ")) return null;
  const parts = authHeader.slice(7).split(".");
  if (parts.length !== 3) return null;
  try {
    return JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
  } catch {
    return null;
  }
}

describe("COACHING360 PRO - POST /api/v1/attendance/alerts/drain RBAC & Summary", () => {
  let server: http.Server;
  let baseUrl = "";
  const secret = process.env.JWT_SECRET || "coaching360-test-secret";

  beforeEach(() => {
    vi.spyOn(prisma.auditLog, "findMany").mockResolvedValue([] as never);
    vi.spyOn(prisma.auditLog, "create").mockResolvedValue({ id: "aud_test_1" } as never);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  beforeAll(async () => {
    process.env.JWT_SECRET = secret;

    const app = express();
    app.use(express.json());
    app.use(
      "/api/v1/attendance",
      (req, _res, next) => {
        const claims = decodeTestJwtPayload(req.header("authorization"));
        if (claims) (req as any).user = claims;
        next();
      },
      attendanceRouter
    );

    server = http.createServer(app);
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => {
        const addr = server.address();
        if (addr && typeof addr === "object") {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  });

  afterAll(async () => {
    const anyServer = server as any;
    if (typeof anyServer.closeAllConnections === "function") {
      anyServer.closeAllConnections();
    }
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it.each(["STUDENT", "PARENT", "TEACHER"])(
    "returns 403 for non-admin role %s",
    async (role) => {
      const token = signTestJwt(
        {
          userId: `usr_${role.toLowerCase()}`,
          instituteId: "inst_1",
          role,
        },
        secret
      );

      const res = await fetch(`${baseUrl}/api/v1/attendance/alerts/drain`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ batchSize: 10 }),
      });

      expect(res.status).toBe(403);
    }
  );

  it("returns 200 with drain summary for INSTITUTE_ADMIN", async () => {
    const queuedRow = {
      id: "aud_q_100",
      instituteId: "inst_1",
      actorUserId: "usr_sys",
      action: "LOW_ATTENDANCE_ALERT_QUEUED",
      entityType: "Student",
      entityId: "stu_100",
      createdAt: new Date("2027-01-01T01:00:00.000Z"),
      metadataJson: JSON.stringify({
        type: "LOW_ATTENDANCE_ALERT",
        instituteId: "inst_1",
        studentId: "stu_100",
        percentage: 60,
        threshold: 75,
        totalRecords: 10,
      }),
    };

    vi.spyOn(prisma.auditLog, "findMany")
      .mockResolvedValueOnce([queuedRow] as never)
      .mockResolvedValueOnce([] as never);

    const adminToken = signTestJwt(
      {
        userId: "usr_admin_1",
        instituteId: "inst_1",
        role: "INSTITUTE_ADMIN",
      },
      secret
    );

    const res = await fetch(`${baseUrl}/api/v1/attendance/alerts/drain`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${adminToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ batchSize: 10 }),
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({
      status: "ok",
      summary: {
        claimed: 1,
        delivered: 1,
        retried: 0,
        deadLettered: 0,
      },
    });
  });
});
