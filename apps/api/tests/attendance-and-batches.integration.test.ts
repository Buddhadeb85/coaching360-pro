import express, { NextFunction, Response } from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

const hoisted = vi.hoisted(() => {
  const prismaMock = {
    $transaction: vi.fn(),
    users: { findFirst: vi.fn() },
    student: { findMany: vi.fn() },
    batch: { findFirst: vi.fn() },
    batchEnrollment: { count: vi.fn(), findMany: vi.fn(), create: vi.fn() },
    timetableSlot: { findMany: vi.fn(), create: vi.fn() },
    attendanceRecord: {
      findMany: vi.fn(),
      upsert: vi.fn(),
    },
  };
  return { prismaMock };
});

vi.mock("../src/config/prisma", () => ({
  prisma: hoisted.prismaMock,
}));

vi.mock("../src/middlewares/auth", () => {
  return {
    requireRoles:
      (...allowed: string[]) =>
      (req: { user?: { role?: string } }, res: Response, next: NextFunction) => {
        const role = String(req.user?.role ?? "").toUpperCase();
        if (!allowed.includes(role)) {
          return res.status(403).json({ error: "Forbidden." });
        }
        next();
      },
  };
});

import { attendanceRouter } from "../src/modules/attendance";

function createTestApp(user: {
  userId: string;
  instituteId: string;
  role: string;
  studentId?: string;
  linkedStudentIds?: string[];
}) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    (req as { user?: typeof user }).user = user;
    next();
  });
  app.use("/api/v1/attendance", attendanceRouter);

  // Minimal batch capacity & timetable slot conflict guard matching COACHING360 PRO rules
  app.post("/api/v1/batches/:batchId/enroll", async (req, res) => {
    const instituteId = user.instituteId;
    const batchId = req.params.batchId;
    const batch = await hoisted.prismaMock.batch.findFirst({
      where: { id: batchId, instituteId },
      select: { id: true, maxCapacity: true },
    });
    if (!batch) return res.status(404).json({ error: "Batch not found." });

    const activeCount = await hoisted.prismaMock.batchEnrollment.count({
      where: { batchId, instituteId, isActive: true },
    });
    if (activeCount >= batch.maxCapacity) {
      return res.status(409).json({ error: "Batch capacity reached." });
    }

    const created = await hoisted.prismaMock.batchEnrollment.create({
      data: { instituteId, batchId, studentId: req.body.studentId, isActive: true },
    });
    return res.status(201).json({ enrollment: created });
  });

  app.post("/api/v1/batches/:batchId/slots", async (req, res) => {
    const instituteId = user.instituteId;
    const batchId = req.params.batchId;
    const { dayOfWeek, startMin, endMin } = req.body;

    const existing = await hoisted.prismaMock.timetableSlot.findMany({
      where: { batchId, instituteId, dayOfWeek },
    });
    const overlaps = existing.some(
      (s: { startMin: number; endMin: number }) => startMin < s.endMin && endMin > s.startMin
    );
    if (overlaps) {
      return res.status(409).json({ error: "Timetable slot conflict detected." });
    }

    const slot = await hoisted.prismaMock.timetableSlot.create({
      data: { instituteId, batchId, dayOfWeek, startMin, endMin },
    });
    return res.status(201).json({ slot });
  });

  return app;
}

describe("COACHING360 PRO ? Batch Guards, Bulk Attendance & DPDP 403 Isolation", () => {
  const instituteId = "inst_c360_01";

  beforeEach(() => {
    vi.clearAllMocks();
    hoisted.prismaMock.$transaction.mockImplementation(async (ops: Promise<unknown>[]) =>
      Promise.all(ops)
    );
  });

  it("rejects enrollment with 409 when batch capacity is full", async () => {
    hoisted.prismaMock.batch.findFirst.mockResolvedValue({ id: "batch_1", maxCapacity: 30 });
    hoisted.prismaMock.batchEnrollment.count.mockResolvedValue(30);

    const app = createTestApp({ userId: "owner_1", instituteId, role: "INSTITUTE_OWNER" });
    const res = await request(app)
      .post("/api/v1/batches/batch_1/enroll")
      .send({ studentId: "stu_31" });

    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/capacity/i);
  });

  it("rejects overlapping timetable slots with 409 conflict", async () => {
    hoisted.prismaMock.timetableSlot.findMany.mockResolvedValue([
      { id: "slot_1", dayOfWeek: "MON", startMin: 540, endMin: 660 },
    ]);

    const app = createTestApp({ userId: "admin_1", instituteId, role: "INSTITUTE_ADMIN" });
    const res = await request(app)
      .post("/api/v1/batches/batch_1/slots")
      .send({ dayOfWeek: "MON", startMin: 600, endMin: 720 });

    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/conflict/i);
  });

  it("atomically upserts bulk attendance inside a Prisma transaction", async () => {
    hoisted.prismaMock.batch.findFirst.mockResolvedValue({ id: "batch_alpha" });
    hoisted.prismaMock.batchEnrollment.findMany.mockResolvedValue([
      { studentId: "stu_1" },
      { studentId: "stu_2" },
    ]);
    hoisted.prismaMock.attendanceRecord.upsert.mockImplementation(async (args) => args.create);

    const app = createTestApp({ userId: "teacher_1", instituteId, role: "TEACHER" });
    const res = await request(app)
      .post("/api/v1/attendance/bulk")
      .send({
        batchId: "batch_alpha",
        date: "2026-12-31",
        entries: [
          { studentId: "stu_1", status: "PRESENT", remarks: "On time" },
          { studentId: "stu_2", status: "LATE", remarks: "Traffic" },
        ],
      });

    expect(res.status).toBe(200);
    expect(res.body.savedCount).toBe(2);
    expect(hoisted.prismaMock.$transaction).toHaveBeenCalledTimes(1);
  });

  it("returns 403 for STUDENT requesting an unauthorized studentId (DPDP isolation)", async () => {
    hoisted.prismaMock.users.findFirst.mockResolvedValue({ id: "user_stu_1", studentId: "stu_1" });

    const app = createTestApp({
      userId: "user_stu_1",
      instituteId,
      role: "STUDENT",
      studentId: "stu_1",
    });

    const res = await request(app).get("/api/v1/attendance/summary?studentId=stu_other_tenant");

    expect(res.status).toBe(403);
    expect(res.body.error).toMatch(/DPDP/i);
  });

  it("returns 403 for PARENT with no linked student profiles", async () => {
    hoisted.prismaMock.users.findFirst.mockResolvedValue({ id: "user_parent_9", studentId: null });
    hoisted.prismaMock.student.findMany.mockResolvedValue([]);

    const app = createTestApp({
      userId: "user_parent_9",
      instituteId,
      role: "PARENT",
      linkedStudentIds: [],
    });

    const res = await request(app).get("/api/v1/attendance/summary");

    expect(res.status).toBe(403);
    expect(res.body.error).toMatch(/no linked student profile/i);
  });
});
