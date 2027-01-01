import { afterEach, describe, expect, it, vi } from "vitest";
import { prisma } from "../src/config/prisma";
import {
  computeBackoffMs,
  drainLowAttendanceAlerts,
  MAX_ALERT_ATTEMPTS,
} from "../src/modules/attendance/lowAttendanceWorker";

describe("COACHING360 PRO - lowAttendanceWorker Unit Tests", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("computes exponential backoff and clamps to maxMs", () => {
    expect(computeBackoffMs(0, 60_000, 3_600_000)).toBe(60_000);
    expect(computeBackoffMs(1, 60_000, 3_600_000)).toBe(60_000);
    expect(computeBackoffMs(2, 60_000, 3_600_000)).toBe(120_000);
    expect(computeBackoffMs(3, 60_000, 3_600_000)).toBe(240_000);
    expect(computeBackoffMs(10, 60_000, 3_600_000)).toBe(3_600_000);
  });

  it("delivers queued alerts and records LOW_ATTENDANCE_ALERT_DELIVERED", async () => {
    const now = new Date("2027-01-01T02:00:00.000Z");
    const queuedRow = {
      id: "aud_q_1",
      instituteId: "inst_1",
      actorUserId: "usr_sys",
      action: "LOW_ATTENDANCE_ALERT_QUEUED",
      entityType: "Student",
      entityId: "stu_1",
      createdAt: new Date("2027-01-01T01:00:00.000Z"),
      metadataJson: JSON.stringify({
        type: "LOW_ATTENDANCE_ALERT",
        instituteId: "inst_1",
        studentId: "stu_1",
        percentage: 62.5,
        threshold: 75,
        totalRecords: 8,
      }),
    };

    const findManySpy = vi
      .spyOn(prisma.auditLog, "findMany")
      .mockResolvedValueOnce([queuedRow] as never)
      .mockResolvedValueOnce([] as never);
    const createSpy = vi.spyOn(prisma.auditLog, "create").mockResolvedValue({ id: "aud_d_1" } as never);

    const dispatcher = {
      dispatch: vi.fn().mockResolvedValue([{ channel: "WHATSAPP", delivered: true }]),
    };

    const summary = await drainLowAttendanceAlerts({
      instituteId: "inst_1",
      actorUserId: "usr_admin",
      now,
      dispatcher,
    });

    expect(summary).toEqual({ claimed: 1, delivered: 1, retried: 0, deadLettered: 0 });
    expect(findManySpy).toHaveBeenCalledTimes(2);
    expect(dispatcher.dispatch).toHaveBeenCalledTimes(1);
    expect(createSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          instituteId: "inst_1",
          actorUserId: "usr_admin",
          action: "LOW_ATTENDANCE_ALERT_DELIVERED",
          entityType: "Student",
          entityId: "stu_1",
        }),
      })
    );
  });

  it("schedules a retry when dispatch fails before MAX_ALERT_ATTEMPTS", async () => {
    const now = new Date("2027-01-01T02:00:00.000Z");
    const queuedRow = {
      id: "aud_q_2",
      instituteId: "inst_1",
      actorUserId: "usr_sys",
      action: "LOW_ATTENDANCE_ALERT_QUEUED",
      entityType: "Student",
      entityId: "stu_2",
      createdAt: new Date("2027-01-01T01:00:00.000Z"),
      metadataJson: JSON.stringify({
        type: "LOW_ATTENDANCE_ALERT",
        instituteId: "inst_1",
        studentId: "stu_2",
        percentage: 50,
        threshold: 75,
        totalRecords: 10,
      }),
    };

    vi.spyOn(prisma.auditLog, "findMany")
      .mockResolvedValueOnce([queuedRow] as never)
      .mockResolvedValueOnce([] as never);
    const createSpy = vi.spyOn(prisma.auditLog, "create").mockResolvedValue({ id: "aud_r_1" } as never);

    const summary = await drainLowAttendanceAlerts({
      instituteId: "inst_1",
      actorUserId: "usr_admin",
      now,
      dispatcher: {
        dispatch: vi.fn().mockRejectedValue(new Error("SMS gateway timeout")),
      },
    });

    expect(summary).toEqual({ claimed: 1, delivered: 0, retried: 1, deadLettered: 0 });
    expect(createSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: "LOW_ATTENDANCE_ALERT_RETRY",
          entityId: "stu_2",
        }),
      })
    );
  });

  it("transitions to LOW_ATTENDANCE_ALERT_DEAD_LETTER on the final attempt", async () => {
    const now = new Date("2027-01-01T05:00:00.000Z");
    const queuedRow = {
      id: "aud_q_3",
      instituteId: "inst_1",
      actorUserId: "usr_sys",
      action: "LOW_ATTENDANCE_ALERT_QUEUED",
      entityType: "Student",
      entityId: "stu_3",
      createdAt: new Date("2027-01-01T01:00:00.000Z"),
      metadataJson: JSON.stringify({
        type: "LOW_ATTENDANCE_ALERT",
        instituteId: "inst_1",
        studentId: "stu_3",
        percentage: 40,
        threshold: 75,
        totalRecords: 10,
      }),
    };

    const priorRetry = {
      id: "aud_r_prev",
      instituteId: "inst_1",
      actorUserId: "usr_admin",
      action: "LOW_ATTENDANCE_ALERT_RETRY",
      entityType: "Student",
      entityId: "stu_3",
      createdAt: new Date("2027-01-01T04:00:00.000Z"),
      metadataJson: JSON.stringify({
        sourceAuditId: "aud_q_3",
        attempts: MAX_ALERT_ATTEMPTS - 1,
        nextAttemptAt: new Date("2027-01-01T04:30:00.000Z").toISOString(),
      }),
    };

    vi.spyOn(prisma.auditLog, "findMany")
      .mockResolvedValueOnce([queuedRow] as never)
      .mockResolvedValueOnce([priorRetry] as never);
    const createSpy = vi.spyOn(prisma.auditLog, "create").mockResolvedValue({ id: "aud_dl_1" } as never);

    const summary = await drainLowAttendanceAlerts({
      instituteId: "inst_1",
      actorUserId: "usr_admin",
      now,
      dispatcher: {
        dispatch: vi.fn().mockResolvedValue([{ channel: "EMAIL", delivered: false }]),
      },
    });

    expect(summary).toEqual({ claimed: 1, delivered: 0, retried: 0, deadLettered: 1 });
    expect(createSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: "LOW_ATTENDANCE_ALERT_DEAD_LETTER",
          entityId: "stu_3",
        }),
      })
    );
  });

  it("skips jobs whose retry backoff window has not elapsed yet", async () => {
    const now = new Date("2027-01-01T02:00:30.000Z");
    const queuedRow = {
      id: "aud_q_4",
      instituteId: "inst_1",
      actorUserId: "usr_sys",
      action: "LOW_ATTENDANCE_ALERT_QUEUED",
      entityType: "Student",
      entityId: "stu_4",
      createdAt: new Date("2027-01-01T01:00:00.000Z"),
      metadataJson: JSON.stringify({
        type: "LOW_ATTENDANCE_ALERT",
        instituteId: "inst_1",
        studentId: "stu_4",
        percentage: 70,
        threshold: 75,
        totalRecords: 10,
      }),
    };

    const futureRetry = {
      id: "aud_r_future",
      instituteId: "inst_1",
      actorUserId: "usr_admin",
      action: "LOW_ATTENDANCE_ALERT_RETRY",
      entityType: "Student",
      entityId: "stu_4",
      createdAt: new Date("2027-01-01T02:00:00.000Z"),
      metadataJson: JSON.stringify({
        sourceAuditId: "aud_q_4",
        attempts: 1,
        nextAttemptAt: new Date("2027-01-01T02:05:00.000Z").toISOString(),
      }),
    };

    vi.spyOn(prisma.auditLog, "findMany")
      .mockResolvedValueOnce([queuedRow] as never)
      .mockResolvedValueOnce([futureRetry] as never);
    const createSpy = vi.spyOn(prisma.auditLog, "create");

    const summary = await drainLowAttendanceAlerts({
      instituteId: "inst_1",
      actorUserId: "usr_admin",
      now,
      dispatcher: { dispatch: vi.fn() },
    });

    expect(summary).toEqual({ claimed: 0, delivered: 0, retried: 0, deadLettered: 0 });
    expect(createSpy).not.toHaveBeenCalled();
  });
});
