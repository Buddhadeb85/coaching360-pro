import { prisma } from "../../config/prisma";

export const LOW_ATTENDANCE_THRESHOLD = 75;

export interface AttendanceStatusRow {
  studentId: string;
  status: string;
}

export interface LowAttendanceAlertResult {
  studentId: string;
  percentage: number;
  total: number;
  queued: boolean;
  reason?: "ABOVE_THRESHOLD" | "NO_RECORDS" | "ALREADY_QUEUED";
}

export function computeAttendancePercentage(rows: Array<{ status: string }>): {
  total: number;
  attended: number;
  percentage: number;
} {
  const total = rows.length;
  if (total === 0) return { total: 0, attended: 0, percentage: 100 };

  const attended = rows.filter((r) => {
    const s = String(r.status || "").toUpperCase();
    return s === "PRESENT" || s === "LATE";
  }).length;

  const percentage = Math.round((attended / total) * 1000) / 10;
  return { total, attended, percentage };
}

export async function enqueueLowAttendanceAlerts(params: {
  instituteId: string;
  actorUserId: string;
  studentIds: string[];
  threshold?: number;
  dedupeWindowHours?: number;
}): Promise<LowAttendanceAlertResult[]> {
  const threshold = params.threshold ?? LOW_ATTENDANCE_THRESHOLD;
  const dedupeHours = params.dedupeWindowHours ?? 24;
  const cutoff = new Date(Date.now() - dedupeHours * 60 * 60 * 1000);

  const uniqueIds = Array.from(new Set(params.studentIds.filter(Boolean)));
  const results: LowAttendanceAlertResult[] = [];

  const anyPrisma = prisma as unknown as Record<string, any>;
  const queueDelegate =
    anyPrisma.notificationQueue ||
    anyPrisma.notificationJob ||
    anyPrisma.notification ||
    null;

  for (const studentId of uniqueIds) {
    const records = await prisma.attendanceRecord.findMany({
      where: { instituteId: params.instituteId, studentId },
      select: { status: true },
    });

    const { total, percentage } = computeAttendancePercentage(records);
    if (total === 0) {
      results.push({ studentId, percentage, total, queued: false, reason: "NO_RECORDS" });
      continue;
    }

    if (percentage >= threshold) {
      results.push({ studentId, percentage, total, queued: false, reason: "ABOVE_THRESHOLD" });
      continue;
    }

    const recentAudit = await prisma.auditLog.findFirst({
      where: {
        instituteId: params.instituteId,
        entityType: "Student",
        entityId: studentId,
        action: "LOW_ATTENDANCE_ALERT_QUEUED",
        createdAt: { gte: cutoff },
      },
      select: { id: true },
    });

    if (recentAudit) {
      results.push({ studentId, percentage, total, queued: false, reason: "ALREADY_QUEUED" });
      continue;
    }

    const payload = {
      type: "LOW_ATTENDANCE_ALERT",
      instituteId: params.instituteId,
      studentId,
      percentage,
      threshold,
      totalRecords: total,
    };

    if (queueDelegate && typeof queueDelegate.create === "function") {
      await queueDelegate.create({
        data: {
          instituteId: params.instituteId,
          channel: "MULTI",
          eventType: "LOW_ATTENDANCE_ALERT",
          status: "PENDING",
          payloadJson: JSON.stringify(payload),
        },
      });
    }

    await prisma.auditLog.create({
      data: {
        instituteId: params.instituteId,
        actorUserId: params.actorUserId,
        action: "LOW_ATTENDANCE_ALERT_QUEUED",
        entityType: "Student",
        entityId: studentId,
        metadataJson: JSON.stringify(payload),
      },
    });

    results.push({ studentId, percentage, total, queued: true });
  }

  return results;
}
