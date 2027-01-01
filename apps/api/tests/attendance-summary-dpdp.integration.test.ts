import crypto from "crypto";
import http from "http";
import express from "express";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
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

describe("COACHING360 PRO - Live GET /api/v1/attendance/summary DPDP 403 Isolation", () => {
  let server: http.Server;
  let baseUrl = "";
  const secret = process.env.JWT_SECRET || "coaching360-test-secret";

  beforeAll(async () => {
    process.env.JWT_SECRET = secret;

    const app = express();
    app.use(express.json());
    app.use("/api/v1/attendance", attendanceRouter);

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
    await new Promise<void>((resolve, reject) => {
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
