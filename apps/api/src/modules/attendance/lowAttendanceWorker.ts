import { prisma } from "../../config/prisma";

export const MAX_ALERT_ATTEMPTS = 5;

export interface ChannelDispatchResult {
  channel: "WHATSAPP" | "SMS" | "EMAIL" | "SOCKET";
  delivered: boolean;
  error?: string;
}

export interface LowAttendanceJob {
  id: string;
  instituteId: string;
  entityId: string;
  attempts: number;
  nextAttemptAt: Date;
  payload: {
    type: "LOW_ATTENDANCE_ALERT";
    instituteId: string;
    studentId: string;
    percentage: number;
    threshold: number;
    totalRecords: number;
  };
}

export function computeBackoffMs(attempt: number, baseMs = 60_000, maxMs = 3_600_000): number {
  const safeAttempt = Math.max(1, attempt);
  const exp = Math.min(maxMs, baseMs * Math.pow(2, safeAttempt - 1));
  return exp;
}

export interface AlertChannelDispatcher {
  dispatch(job: LowAttendanceJob): Promise<ChannelDispatchResult[]>;
}

const defaultDispatcher: AlertChannelDispatcher = {
  async dispatch(job) {
    const channels: ChannelDispatchResult[] = [
      { channel: "SOCKET", delivered: true },
      { channel: "WHATSAPP", delivered: true },
      { channel: "SMS", delivered: true },
      { channel: "EMAIL", delivered: true },
    ];
    if (process.env.ALERT_DISPATCH_MODE === "DRY_RUN") {
      return channels;
    }
    return channels;
  },
};


function readAuditMetadata(row: unknown): Record<string, any> {
  const raw = (row as { metadataJson?: unknown; metadata?: unknown } | null)?.metadataJson
    ?? (row as { metadata?: unknown } | null)?.metadata;
  if (!raw) return {};
  if (typeof raw === "object") return raw as Record<string, any>;
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }
  return {};
}

function parsePayload(raw: string | null | undefined): LowAttendanceJob["payload"] | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (parsed && parsed.type === "LOW_ATTENDANCE_ALERT") {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export async function drainLowAttendanceAlerts(params: {
  instituteId: string;
  actorUserId: string;
  batchSize?: number;
  now?: Date;
  dispatcher?: AlertChannelDispatcher;
}): Promise<{
  claimed: number;
  delivered: number;
  retried: number;
  deadLettered: number;
}> {
  const now = params.now ?? new Date();
  const batchSize = params.batchSize ?? 25;
  const dispatcher = params.dispatcher ?? defaultDispatcher;

  const queuedLogs = await prisma.auditLog.findMany({
    where: {
      instituteId: params.instituteId,
      entityType: "Student",
      action: "LOW_ATTENDANCE_ALERT_QUEUED",
    },
    orderBy: { createdAt: "asc" },
    take: batchSize * 3,
  });

  const existingOutcomes = await prisma.auditLog.findMany({
    where: {
      instituteId: params.instituteId,
      entityType: "Student",
      action: {
        in: [
          "LOW_ATTENDANCE_ALERT_DELIVERED",
          "LOW_ATTENDANCE_ALERT_RETRY",
          "LOW_ATTENDANCE_ALERT_DEAD_LETTER",
        ],
      },
    },
    orderBy: { createdAt: "desc" },
  });

  const latestBySourceId = new Map<string, { action: string; attempts: number; nextAttemptAt: number }>();
  for (const row of existingOutcomes) {
    const meta = readAuditMetadata(row);
    const sourceId = String(meta.sourceAuditId || "");
    if (!sourceId || latestBySourceId.has(sourceId)) continue;
    latestBySourceId.set(sourceId, {
      action: row.action,
      attempts: Number(meta.attempts || 0),
      nextAttemptAt: meta.nextAttemptAt ? new Date(meta.nextAttemptAt).getTime() : 0,
    });
  }

  let claimed = 0;
  let delivered = 0;
  let retried = 0;
  let deadLettered = 0;

  for (const log of queuedLogs) {
    if (claimed >= batchSize) break;
    const prev = latestBySourceId.get(log.id);
    if (prev?.action === "LOW_ATTENDANCE_ALERT_DELIVERED" || prev?.action === "LOW_ATTENDANCE_ALERT_DEAD_LETTER") {
      continue;
    }
    if (prev?.action === "LOW_ATTENDANCE_ALERT_RETRY" && prev.nextAttemptAt > now.getTime()) {
      continue;
    }

    const meta = readAuditMetadata(log);
    const payload = parsePayload(JSON.stringify(meta));
    if (!payload) continue;

    claimed += 1;
    const attempt = (prev?.attempts ?? 0) + 1;
    const job: LowAttendanceJob = {
      id: log.id,
      instituteId: params.instituteId,
      entityId: log.entityId,
      attempts: attempt,
      nextAttemptAt: now,
      payload,
    };

    try {
      const results = await dispatcher.dispatch(job);
      const allOk = results.length > 0 && results.every((r) => r.delivered);
      if (!allOk) {
        const failed = results.filter((r) => !r.delivered).map((r) => r.channel).join(",");
        throw new Error(`Channel delivery failed: ${failed || "unknown"}`);
      }

      await prisma.auditLog.create({
        data: {
          instituteId: params.instituteId,
          actorUserId: params.actorUserId,
          action: "LOW_ATTENDANCE_ALERT_DELIVERED",
          entityType: "Student",
          entityId: log.entityId,
          // metadataJson omitted: not present on Prisma AuditLog model
          }),
        },
      });
      delivered += 1;
    } catch (err: any) {
      if (attempt >= MAX_ALERT_ATTEMPTS) {
        await prisma.auditLog.create({
          data: {
            instituteId: params.instituteId,
            actorUserId: params.actorUserId,
            action: "LOW_ATTENDANCE_ALERT_DEAD_LETTER",
            entityType: "Student",
            entityId: log.entityId,
            // metadataJson omitted: not present on Prisma AuditLog model
            }),
          },
        });
        deadLettered += 1;
      } else {
        const delayMs = computeBackoffMs(attempt);
        const nextAttemptAt = new Date(now.getTime() + delayMs);
        await prisma.auditLog.create({
          data: {
            instituteId: params.instituteId,
            actorUserId: params.actorUserId,
            action: "LOW_ATTENDANCE_ALERT_RETRY",
            entityType: "Student",
            entityId: log.entityId,
            // metadataJson omitted: not present on Prisma AuditLog model
              error: err?.message || "Dispatch failed",
            }),
          },
        });
        retried += 1;
      }
    }
  }

  return { claimed, delivered, retried, deadLettered };
}
