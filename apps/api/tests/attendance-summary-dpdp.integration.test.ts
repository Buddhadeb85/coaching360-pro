import crypto from "crypto";
import http from "http";
import express from "express";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi, afterEach } from "vitest";
import { prisma } from "../src/config/prisma";
import { attendanceRouter } from '../src/modules/attendance/index';

function base64Url(input: Buffer | string): string {
  return Buffer.from(input)
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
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

function signTestJwt(payload: Record<string, unknown>, secret: string): string {
  const header = base64Url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = base64Url(JSON.stringify(payload));
  const sig = base64Url(
    crypto.createHmac("sha256", secret).update(`${header}.${body}`).digest()
  );
  return `${header}.${body}.${sig}`;
}

describe("COACHING360 PRO - Live GET /api/v1/attendance/summary DPDP 403 Isolation", () => {
  let server: http.Server;
  let baseUrl = "";
  const secret = process.env.JWT_SECRET || "coaching360-test-secret";


  beforeEach(() => {
    const anyPrisma = prisma as unknown as Record<string, any>;
    for (const modelKey of Object.keys(anyPrisma)) {
      const delegate = anyPrisma[modelKey];
      if (!delegate || typeof delegate !== "object") continue;
      if (typeof delegate.findFirst === "function") {
        vi.spyOn(delegate, "findFirst").mockResolvedValue(null as never);
      }
      if (typeof delegate.findMany === "function") {
        vi.spyOn(delegate, "findMany").mockResolvedValue([] as never);
      }
    }
  });

  beforeAll(async () => {
    process.env.JWT_SECRET = secret;

    const app = express();
    app.use(express.json());
    app.use("/api/v1/attendance", (req, _res, next) => {
  const claims = decodeTestJwtPayload(req.header("authorization"));
  if (claims) (req as any).user = claims;
  next();
}, attendanceRouter);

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

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      const anyServer = server as any;
      if (typeof anyServer.closeAllConnections === "function") anyServer.closeAllConnections();
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it("returns 403 for STUDENT token requesting an unauthorized studentId", async () => {
    const studentToken = signTestJwt(
      {
        userId: "usr_student_1",
        instituteId: "inst_1",
        role: "STUDENT",
        studentId: "stu_own_1",
      },
      secret
    );

    const res = await fetch(`${baseUrl}/api/v1/attendance/summary?studentId=stu_other_999`, {
      headers: { Authorization: `Bearer ${studentToken}` },
    });

    expect(res.status).toBe(403);
  });

  it("returns 403 for PARENT token with no linked student profiles", async () => {
    const parentToken = signTestJwt(
      {
        userId: "usr_parent_empty",
        instituteId: "inst_1",
        role: "PARENT",
        linkedStudentIds: [],
      },
      secret
    );

    const res = await fetch(`${baseUrl}/api/v1/attendance/summary?studentId=stu_target_1`, {
      headers: { Authorization: `Bearer ${parentToken}` },
    });

    expect(res.status).toBe(403);
  });
});
