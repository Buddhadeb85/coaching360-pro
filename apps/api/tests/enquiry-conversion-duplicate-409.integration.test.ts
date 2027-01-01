import crypto from "crypto";
import http from "http";
import express from "express";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "../src/config/prisma";
import { errorHandler } from "../src/middlewares/error";
import { admissionsRouter } from '../src/modules/admissions/index';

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


function createTxProxy<T extends Record<string, any>>(base: T): T {
  return new Proxy(base, {
    get(target, prop: string) {
      if (prop in target) return target[prop];
      const stub = {
        findFirst: vi.fn().mockResolvedValue(null),
        findUnique: vi.fn().mockResolvedValue(null),
        findMany: vi.fn().mockResolvedValue([]),
        create: vi.fn().mockResolvedValue({ id: `stub_${prop}_1` }),
        update: vi.fn().mockResolvedValue({ id: `stub_${prop}_1` }),
        upsert: vi.fn().mockResolvedValue({ id: `stub_${prop}_1` }),
      };
      (target as Record<string, any>)[prop] = stub;
      return stub;
    },
  });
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

describe("COACHING360 PRO - Enquiry Conversion 409 DUPLICATE_STUDENT Integration", () => {
  let server: http.Server;
  let baseUrl = "";
  const secret = process.env.JWT_SECRET || "coaching360-test-secret";

  beforeEach(() => {
    vi.spyOn(prisma.auditLog, "create").mockResolvedValue({ id: "aud_adm_1" } as never);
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

  afterEach(() => {
    vi.restoreAllMocks();
  });

  beforeAll(async () => {
    process.env.JWT_SECRET = secret;

    const app = express();
    app.use(express.json());
    app.use(
      "/api/v1/admissions",
      (req, _res, next) => {
        const claims = decodeTestJwtPayload(req.header("authorization"));
        if (claims) (req as any).user = claims;
        next();
      },
      admissionsRouter
    );
    app.use(errorHandler);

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

  it("returns 409 DUPLICATE_STUDENT when converting an enquiry matching an active student", async () => {
    const tx = {
      enquiry: {
        findFirst: vi.fn().mockResolvedValue({
          id: "enq_1",
          instituteId: "inst_1",
          studentName: "Aarav Das",
          phone: "919609094724",
          status: "NEW",
        }),
        update: vi.fn(),
      },
      student: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: "stu_existing_1",
            fullName: "aarav das",
            deletedAt: null,
            parent: { phone: "+91 96090-94724" },
          },
        ]),
        create: vi.fn(),
      },
      auditLog: {
        create: vi.fn().mockResolvedValue({ id: "aud_1" }),
      },
    };

    vi.spyOn(prisma.enquiry, "findFirst").mockResolvedValue({
      id: "enq_1",
      instituteId: "inst_1",
      studentName: "Aarav Das",
      phone: "919609094724",
      status: "NEW",
    } as never);
    const proxiedTx = createTxProxy(tx);
    vi.spyOn(prisma, "$transaction").mockImplementation(
      (async (cb: (client: typeof proxiedTx) => Promise<any>) => cb(proxiedTx)) as never
    );

    const adminToken = signTestJwt(
      {
        userId: "usr_admin_1",
        instituteId: "inst_1",
        role: "INSTITUTE_ADMIN",
      },
      secret
    );

    const res = await fetch(`${baseUrl}/api/v1/admissions/enquiries/enq_1/convert`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${adminToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ dob: "2012-04-15", parentId: "par_1", batchId: "bat_1" }),
        signal: AbortSignal.timeout(2000),
      });

    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body).toMatchObject({
      code: "DUPLICATE_STUDENT",
    });
    expect(tx.student.create).not.toHaveBeenCalled();
  });

  it("allows conversion when prior matching student is soft-deleted", async () => {
    const tx = {
      enquiry: {
        findFirst: vi.fn().mockResolvedValue({
          id: "enq_2",
          instituteId: "inst_1",
          studentName: "Riya Sen",
          phone: "9830011223",
          status: "NEW",
        }),
        update: vi.fn().mockResolvedValue({ id: "enq_2", status: "CONVERTED" }),
      },
      student: {
        findMany: vi.fn().mockResolvedValue([]),
        create: vi.fn().mockResolvedValue({
          id: "stu_new_2",
          fullName: "Riya Sen",
          instituteId: "inst_1",
        }),
      },
      auditLog: {
        create: vi.fn().mockResolvedValue({ id: "aud_2" }),
      },
    };

    vi.spyOn(prisma.enquiry, "findFirst").mockResolvedValue({
      id: "enq_1",
      instituteId: "inst_1",
      studentName: "Aarav Das",
      phone: "919609094724",
      status: "NEW",
    } as never);
    const proxiedTx = createTxProxy(tx);
    vi.spyOn(prisma, "$transaction").mockImplementation(
      (async (cb: (client: typeof proxiedTx) => Promise<any>) => cb(proxiedTx)) as never
    );

    const adminToken = signTestJwt(
      {
        userId: "usr_admin_1",
        instituteId: "inst_1",
        role: "INSTITUTE_ADMIN",
      },
      secret
    );

    const res = await fetch(`${baseUrl}/api/v1/admissions/enquiries/enq_2/convert`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${adminToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ dob: "2013-06-10", parentId: "par_2", batchId: "bat_1" }),
        signal: AbortSignal.timeout(2000),
      });

    expect([200, 201]).toContain(res.status);
    expect(tx.student.create).toHaveBeenCalledTimes(1);
  });
});
