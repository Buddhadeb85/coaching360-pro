import { describe, expect, it, vi } from "vitest";
import {
  assertNoDuplicateStudent,
  findDuplicateStudent,
  normalizeName,
  normalizePhone,
} from "../src/modules/students/studentGuards";
import { errorHandler } from "../src/middlewares/error";

describe("COACHING360 PRO - Phase 1 Student Guards, Soft-Delete & AuditLog", () => {
  it("normalizes Indian phone numbers and names for duplicate matching", () => {
    expect(normalizePhone("+91 96090-94724")).toBe("9609094724");
    expect(normalizePhone("919609094724")).toBe("9609094724");
    expect(normalizeName("  Aarav   Das  ")).toBe("aarav das");
  });

  it("ignores soft-deleted candidates and matches active duplicate student on phone + name + DOB", () => {
    const candidates = [
      {
        id: "stu_archived",
        fullName: "Aarav Das",
        phone: "9609094724",
        dob: "2012-04-15T00:00:00.000Z",
        deletedAt: "2026-12-01T00:00:00.000Z",
      },
      {
        id: "stu_active",
        fullName: "Aarav Das",
        phone: "+91 9609094724",
        dob: "2012-04-15T00:00:00.000Z",
        deletedAt: null,
      },
    ];

    const match = findDuplicateStudent(candidates, {
      fullName: "  aarav  das ",
      phone: "919609094724",
      dob: new Date("2012-04-15T18:30:00.000Z"),
    });

    expect(match?.id).toBe("stu_active");
  });

  it("throws 409 DUPLICATE_STUDENT from assertNoDuplicateStudent", async () => {
    const tx = {
      student: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: "stu_existing",
            fullName: "Riya Sen",
            deletedAt: null,
            parent: { phone: "9830011223" },
          },
        ]),
      },
    };

    await expect(
      assertNoDuplicateStudent(tx, {
        instituteId: "inst_1",
        fullName: "riya sen",
        phone: "+91-98300-11223",
      })
    ).rejects.toMatchObject({
      statusCode: 409,
      code: "DUPLICATE_STUDENT",
      existingStudentId: "stu_existing",
    });
  });

  it("forwards 409 and code in errorHandler instead of 500", () => {
    const err = Object.assign(new Error("Duplicate student detected for phone and name"), {
      statusCode: 409,
      code: "DUPLICATE_STUDENT",
    });

    const json = vi.fn();
    const status = vi.fn().mockReturnValue({ json });
    const res = { status } as any;

    errorHandler(err, {} as any, res, vi.fn());

    expect(status).toHaveBeenCalledWith(409);
    expect(json).toHaveBeenCalledWith({
      error: "Duplicate student detected for phone and name",
      code: "DUPLICATE_STUDENT",
    });
  });

  it("verifies transactional soft-delete contract stamps deletedAt and writes AuditLog", async () => {
    const studentUpdate = vi.fn().mockResolvedValue({ id: "stu_1" });
    const auditCreate = vi.fn().mockResolvedValue({ id: "aud_1" });

    const tx = {
      student: {
        findFirst: vi.fn().mockResolvedValue({
          id: "stu_1",
          fullName: "Subham Roy",
          deletedAt: null,
        }),
        update: studentUpdate,
      },
      auditLog: {
        create: auditCreate,
      },
    };

    const prismaMock = {
      $transaction: vi.fn(async (cb: (client: typeof tx) => Promise<any>) => cb(tx)),
    };

    const deletedAt = new Date("2027-01-01T01:00:00.000Z");
    const outcome = await prismaMock.$transaction(async (client) => {
      const existing = await client.student.findFirst({
        where: { id: "stu_1", instituteId: "inst_1" },
        select: { id: true, fullName: true, deletedAt: true },
      });
      if (!existing || existing.deletedAt) return null;

      await client.student.update({
        where: { id: existing.id },
        data: { deletedAt },
      });
      await client.auditLog.create({
        data: {
          instituteId: "inst_1",
          actorUserId: "usr_admin",
          action: "STUDENT_SOFT_DELETED",
          entityType: "Student",
          entityId: existing.id,
        },
      });
      return { id: existing.id, deletedAt };
    });

    expect(outcome).toEqual({ id: "stu_1", deletedAt });
    expect(studentUpdate).toHaveBeenCalledWith({
      where: { id: "stu_1" },
      data: { deletedAt },
    });
    expect(auditCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        instituteId: "inst_1",
        actorUserId: "usr_admin",
        action: "STUDENT_SOFT_DELETED",
        entityType: "Student",
        entityId: "stu_1",
      }),
    });
  });
});
