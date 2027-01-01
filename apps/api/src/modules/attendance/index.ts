import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { AuthRequest, requireRoles } from '../../middlewares/auth';
import { enqueueLowAttendanceAlerts } from "./lowAttendanceAlertService";
import { drainLowAttendanceAlerts } from "./lowAttendanceWorker";

export const attendanceRouter = Router();

const VALID_STATUSES = new Set(['PRESENT', 'ABSENT', 'LATE', 'EXCUSED']);

function parseDayUtc(dateStr?: string): Date | null {
  const raw = (dateStr || new Date().toISOString().slice(0, 10)).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
  const d = new Date(`${raw}T00:00:00.000Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

async function resolveAllowedStudentIds(req: AuthRequest): Promise<string[] | null> {
  const role = String(req.user?.role ?? '').toUpperCase();
  const actorId = (req.user as { userId?: string; sub?: string }).userId ?? (req.user as { sub?: string }).sub ?? '';
  if (['SUPER_ADMIN', 'INSTITUTE_OWNER', 'INSTITUTE_ADMIN', 'TEACHER'].includes(role)) {
    return null;
  }

  const userRecord = await prisma.student.findFirst({
    where: { userId: actorId, instituteId: req.user!.instituteId, deletedAt: null },
    select: { id: true },
  });

  if (role === 'STUDENT') {
    const ownId =
      (req.user as { studentId?: string } | undefined)?.studentId ||
      userRecord?.id ||
      actorId;
    return [ownId];
  }

  if (role === 'PARENT') {
    const parentProfile = await prisma.parent
      .findFirst({
        where: { userId: actorId, instituteId: req.user!.instituteId },
        select: { id: true },
      })
      .catch(() => null);
    const parentFilterId = parentProfile?.id ?? actorId;
    const links = await prisma.student
      .findMany({
        where: {
          instituteId: req.user!.instituteId,
          parentId: parentFilterId,
        },
        select: { id: true },
      })
      .catch(() => []);
    const linked = links.map((s: { id: string }) => s.id);
    const fromToken = Array.isArray((req.user as unknown as { linkedStudentIds?: string[] } | undefined)?.linkedStudentIds)
      ? (req.user as unknown as { linkedStudentIds: string[] }).linkedStudentIds
      : [];
    return Array.from(new Set([...linked, ...fromToken]));
  }

  return [];
}

attendanceRouter.get('/roster', async (req: AuthRequest, res) => {
  try {
  const batchId = String(req.query.batchId ?? '').trim();
  const date = parseDayUtc(String(req.query.date ?? ''));
  if (!batchId) return res.status(400).json({ error: 'batchId is required.' });
  if (!date) return res.status(400).json({ error: 'date must be YYYY-MM-DD.' });

  const batch = await prisma.batch.findFirst({
    where: { id: batchId, instituteId: req.user!.instituteId },
    select: { id: true, name: true, maxCapacity: true },
  });
  if (!batch) return res.status(404).json({ error: 'Batch not found in this institute.' });

  const enrollments = await prisma.batchEnrollment.findMany({
    where: { batchId: batch.id, instituteId: req.user!.instituteId, isActive: true },
    orderBy: { enrolledAt: 'asc' },
  });

  const studentIds = enrollments.map((e) => e.studentId);
  const students = studentIds.length
    ? await prisma.student.findMany({
        where: { id: { in: studentIds }, instituteId: req.user!.instituteId },
        select: { id: true, fullName: true, studentCode: true },
      })
    : [];
  const studentMap = new Map(students.map((s) => [s.id, s]));

  const records = await prisma.attendanceRecord.findMany({
    where: {
      instituteId: req.user!.instituteId,
      batchId: batch.id,
      date,
    },
  });

  const byStudent = new Map(records.map((r) => [r.studentId, r]));

  return res.json({
    batch,
    date: date.toISOString().slice(0, 10),
    roster: enrollments.map((e) => {
      const existing = byStudent.get(e.studentId);
      const st = studentMap.get(e.studentId);
      return {
        studentId: e.studentId,
        fullName: st?.fullName ?? e.studentId,
        admissionNo: st?.studentCode ?? null,
        status: existing?.status ?? 'PRESENT',
        remarks: existing?.remarks ?? '',
        recordId: existing?.id ?? null,
      };
    }),
  });
  } catch (err: any) {
    console.error('[ROSTER_ERROR]', err);
    return res.status(500).json({ error: 'Internal server error.' });
  }
});

attendanceRouter.get('/summary', async (req: AuthRequest, res) => {
  const batchId = typeof req.query.batchId === 'string' ? req.query.batchId.trim() : '';
  const requestedStudentId = typeof req.query.studentId === 'string' ? req.query.studentId.trim() : '';
  const fromParam = typeof req.query.from === 'string' ? req.query.from.trim() : '';
  const toParam = typeof req.query.to === 'string' ? req.query.to.trim() : '';

  const allowedStudentIds = await resolveAllowedStudentIds(req);

  if (allowedStudentIds !== null) {
    if (allowedStudentIds.length === 0) {
      return res.status(403).json({ error: 'DPDP scope error: no linked student profile found.' });
    }
    if (requestedStudentId && !allowedStudentIds.includes(requestedStudentId)) {
      return res.status(403).json({ error: 'DPDP access denied for requested studentId.' });
    }
  }

  const where: Prisma.AttendanceRecordWhereInput = {
    instituteId: req.user!.instituteId,
    ...(batchId ? { batchId } : {}),
  };

  if (allowedStudentIds !== null) {
    where.studentId = requestedStudentId ? requestedStudentId : { in: allowedStudentIds };
  } else if (requestedStudentId) {
    where.studentId = requestedStudentId;
  }

  if (fromParam || toParam) {
    const dateFilter: Prisma.DateTimeFilter = {};
    if (fromParam) {
      const fromDate = parseDayUtc(fromParam);
      if (!fromDate) return res.status(400).json({ error: 'from must be YYYY-MM-DD.' });
      dateFilter.gte = fromDate;
    }
    if (toParam) {
      const toDate = parseDayUtc(toParam);
      if (!toDate) return res.status(400).json({ error: 'to must be YYYY-MM-DD.' });
      dateFilter.lte = toDate;
    }
    where.date = dateFilter;
  }

  const records = await prisma.attendanceRecord.findMany({
    where,
    select: {
      studentId: true,
      batchId: true,
      status: true,
      date: true,
    },
  });

  const bucket = new Map<
    string,
    { studentId: string; PRESENT: number; ABSENT: number; LATE: number; EXCUSED: number; total: number }
  >();

  const totals = { PRESENT: 0, ABSENT: 0, LATE: 0, EXCUSED: 0, total: records.length };

  for (const r of records) {
    const st = String(r.status).toUpperCase();
    if (st in totals) totals[st as keyof typeof totals] += 1;

    let row = bucket.get(r.studentId);
    if (!row) {
      row = { studentId: r.studentId, PRESENT: 0, ABSENT: 0, LATE: 0, EXCUSED: 0, total: 0 };
      bucket.set(r.studentId, row);
    }
    if (st in row) row[st as 'PRESENT' | 'ABSENT' | 'LATE' | 'EXCUSED'] += 1;
    row.total += 1;
  }

  const calcPct = (present: number, late: number, excused: number, total: number) =>
    total === 0 ? 0 : Number((((present + excused + late * 0.5) / total) * 100).toFixed(2));

  const students = Array.from(bucket.values()).map((row) => ({
    ...row,
    attendancePct: calcPct(row.PRESENT, row.LATE, row.EXCUSED, row.total),
  }));

  return res.json({
    scope: {
      instituteId: req.user!.instituteId,
      role: req.user!.role,
      restricted: allowedStudentIds !== null,
      batchId: batchId || null,
      studentId: requestedStudentId || null,
      from: fromParam || null,
      to: toParam || null,
    },
    overall: {
      ...totals,
      attendancePct: calcPct(totals.PRESENT, totals.LATE, totals.EXCUSED, totals.total),
    },
    students,
  });
});

attendanceRouter.get('/', async (req: AuthRequest, res) => {
  const batchId = typeof req.query.batchId === 'string' ? req.query.batchId.trim() : '';
  const studentId = typeof req.query.studentId === 'string' ? req.query.studentId.trim() : '';
  const dateParam = typeof req.query.date === 'string' ? req.query.date.trim() : '';

  const where: Prisma.AttendanceRecordWhereInput = {
    instituteId: req.user!.instituteId,
    ...(batchId ? { batchId } : {}),
    ...(studentId ? { studentId } : {}),
  };

  if (dateParam) {
    const parsed = parseDayUtc(dateParam);
    if (!parsed) return res.status(400).json({ error: 'date must be YYYY-MM-DD.' });
    where.date = parsed;
  }

  const records = await prisma.attendanceRecord.findMany({
    where,
    orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
    take: 500,
  });

  const summary = { PRESENT: 0, ABSENT: 0, LATE: 0, EXCUSED: 0, total: records.length };
  for (const r of records) {
    if (r.status in summary) summary[r.status as keyof typeof summary] += 1;
  }

  return res.json({ records, summary });
});

attendanceRouter.post(
  '/bulk',
  requireRoles('SUPER_ADMIN', 'INSTITUTE_OWNER', 'INSTITUTE_ADMIN', 'TEACHER'),
  async (req: AuthRequest, res) => {
    const batchId = String(req.body?.batchId ?? '').trim();
    const date = parseDayUtc(String(req.body?.date ?? ''));
    const entries = Array.isArray(req.body?.entries) ? req.body.entries : [];

    if (!batchId) return res.status(400).json({ error: 'batchId is required.' });
    if (!date) return res.status(400).json({ error: 'date must be YYYY-MM-DD.' });
    if (entries.length === 0) return res.status(400).json({ error: 'entries must be a non-empty array.' });

    const batch = await prisma.batch.findFirst({
      where: { id: batchId, instituteId: req.user!.instituteId },
      select: { id: true },
    });
    if (!batch) return res.status(404).json({ error: 'Batch not found in this institute.' });

    const enrollments = await prisma.batchEnrollment.findMany({
      where: { batchId: batch.id, instituteId: req.user!.instituteId },
      select: { studentId: true },
    });
    const enrolledSet = new Set(enrollments.map((e) => e.studentId));

    const normalized: Array<{ studentId: string; status: string; remarks: string | null }> = [];
    for (const item of entries) {
      const studentId = String(item?.studentId ?? '').trim();
      const status = String(item?.status ?? 'PRESENT').trim().toUpperCase();
      const remarks =
        typeof item?.remarks === 'string' && item.remarks.trim()
          ? item.remarks.trim().slice(0, 255)
          : null;
      if (!studentId || !enrolledSet.has(studentId)) {
        return res
          .status(400)
          .json({ error: `Student ${studentId || '(empty)'} is not enrolled in this batch.` });
      }
      if (!VALID_STATUSES.has(status)) {
        return res.status(400).json({ error: `Invalid attendance status: ${status}` });
      }
      normalized.push({ studentId, status, remarks });
    }

    const saved = await prisma.$transaction(
      normalized.map((entry) =>
        prisma.attendanceRecord.upsert({
          where: {
            instituteId_batchId_studentId_date: {
              instituteId: req.user!.instituteId,
              batchId: batch.id,
              studentId: entry.studentId,
              date,
            },
          },
          create: {
            instituteId: req.user!.instituteId,
            batchId: batch.id,
            studentId: entry.studentId,
            markedById: ((req.user as { userId?: string; sub?: string }).userId ?? (req.user as { sub?: string }).sub) || null,
            date,
            status: entry.status as never,
            remarks: entry.remarks,
          },
          update: {
            markedById: ((req.user as { userId?: string; sub?: string }).userId ?? (req.user as { sub?: string }).sub) || null,
            status: entry.status as never,
            remarks: entry.remarks,
          },
        })
      )
    );

    return res.status(200).json({ savedCount: saved.length, records: saved });
  }
);

attendanceRouter.post('/alerts/drain', requireRoles('SUPER_ADMIN', 'INSTITUTE_OWNER', 'INSTITUTE_ADMIN'), async (req: AuthRequest, res) => {
  try {
    const actorUserId = ((req.user as { userId?: string; sub?: string }).userId ?? (req.user as { sub?: string }).sub) || 'system';
    const batchSize = Math.min(100, Math.max(1, Number(req.body?.batchSize) || 25));
    const summary = await drainLowAttendanceAlerts({
      instituteId: req.user!.instituteId,
      actorUserId,
      batchSize,
    });
    return res.json({ status: 'ok', summary });
  } catch (err) {
    console.error('Failed to drain low attendance alerts:', err);
    return res.status(500).json({ error: 'Failed to drain attendance alerts.' });
  }
});
