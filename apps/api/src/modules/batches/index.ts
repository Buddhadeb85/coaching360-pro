import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { AuthRequest, requireRoles } from '../../middlewares/auth';

export const batchesRouter = Router();

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return -1;
  return h * 60 + m;
}

function overlaps(startA: string, endA: string, startB: string, endB: string): boolean {
  const sA = toMinutes(startA);
  const eA = toMinutes(endA);
  const sB = toMinutes(startB);
  const eB = toMinutes(endB);
  if (sA < 0 || eA < 0 || sB < 0 || eB < 0 || eA <= sA || eB <= sB) return false;
  return sA < eB && sB < eA;
}

async function detectTimetableConflicts(params: {
  instituteId: string;
  dayOfWeek?: string;
  startTime: string;
  endTime: string;
  classroomId?: string | null;
  teacherId?: string | null;
  excludeBatchId?: string;
}) {
  const slots = await prisma.timetableSlot.findMany({
    where: {
      instituteId: params.instituteId,
      batch: params.excludeBatchId ? { id: { not: params.excludeBatchId } } : undefined,
      ...(params.dayOfWeek ? { dayOfWeek: params.dayOfWeek as never } : {}),
    },
    include: {
      batch: { select: { id: true, name: true } },
    },
  });

  const conflicts: Array<{
    batchId: string;
    batchName: string;
    reason: 'ROOM_CONFLICT' | 'FACULTY_CONFLICT';
    detail: string;
  }> = [];

  for (const slot of slots) {
    if (!overlaps(params.startTime, params.endTime, slot.startTime, slot.endTime)) continue;

    if (params.classroomId && slot.classroomId === params.classroomId) {
      conflicts.push({
        batchId: slot.batch.id,
        batchName: slot.batch.name,
        reason: 'ROOM_CONFLICT',
        detail: `Classroom ${slot.classroomId} is booked by ${slot.batch.name} (${slot.startTime}-${slot.endTime})`,
      });
    }

    if (params.teacherId && slot.teacherId === params.teacherId) {
      conflicts.push({
        batchId: slot.batch.id,
        batchName: slot.batch.name,
        reason: 'FACULTY_CONFLICT',
        detail: `Faculty ${slot.teacherId} is assigned to ${slot.batch.name} (${slot.startTime}-${slot.endTime})`,
      });
    }
  }

  return conflicts;
}

batchesRouter.get('/', async (req: AuthRequest, res) => {
  const batches = await prisma.batch.findMany({
    where: { instituteId: req.user!.instituteId },
    include: {
      course: { select: { id: true, code: true, name: true } },
      timetableSlots: true,
      _count: { select: { enrollments: true } },
    },
    orderBy: { createdAt: 'desc' },
  });

  return res.json({
    batches: batches.map((b) => ({
      ...b,
      enrolledCount: b._count.enrollments,
      seatsRemaining: Math.max(0, b.maxCapacity - b._count.enrollments),
    })),
  });
});

batchesRouter.post(
  '/check-conflict',
  requireRoles('SUPER_ADMIN', 'INSTITUTE_OWNER', 'INSTITUTE_ADMIN', 'TEACHER'),
  async (req: AuthRequest, res) => {
    const dayOfWeek = typeof req.body?.dayOfWeek === 'string' ? req.body.dayOfWeek.trim() : undefined;
    const startTime = String(req.body?.startTime ?? '');
    const endTime = String(req.body?.endTime ?? '');
    const classroomId =
      typeof req.body?.classroomId === 'string'
        ? req.body.classroomId.trim()
        : typeof req.body?.room === 'string'
          ? req.body.room.trim()
          : null;
    const teacherId = typeof req.body?.teacherId === 'string' ? req.body.teacherId.trim() : null;

    if (toMinutes(endTime) <= toMinutes(startTime)) {
      return res.status(400).json({ error: 'End time must be after start time.' });
    }

    const conflicts = await detectTimetableConflicts({
      instituteId: req.user!.instituteId,
      dayOfWeek,
      startTime,
      endTime,
      classroomId,
      teacherId,
    });

    return res.json({ hasConflict: conflicts.length > 0, conflicts });
  }
);

batchesRouter.post(
  '/',
  requireRoles('SUPER_ADMIN', 'INSTITUTE_OWNER', 'INSTITUTE_ADMIN'),
  async (req: AuthRequest, res) => {
    const name = String(req.body?.name ?? '').trim();
    const maxCapacity = Number(req.body?.maxCapacity ?? req.body?.capacity ?? 40);
    const branchId =
      typeof req.body?.branchId === 'string' && req.body.branchId.trim()
        ? req.body.branchId.trim()
        : null;

    if (!name) {
      return res.status(400).json({ error: 'name is required.' });
    }
    if (!Number.isInteger(maxCapacity) || maxCapacity <= 0) {
      return res.status(400).json({ error: 'maxCapacity must be a positive integer.' });
    }

    const courseId =
      String(req.body?.courseId ?? '').trim() ||
      (
        await prisma.course.findFirst({
          where: { instituteId: req.user!.instituteId },
          select: { id: true },
        })
      )?.id;

    if (!courseId) {
      return res.status(400).json({ error: 'courseId is required to create a batch.' });
    }

    const batch = await prisma.batch.create({
      data: {
        instituteId: req.user!.instituteId,
        branchId,
        courseId,
        name,
        maxCapacity,
        isActive: true,
      },
      include: {
        course: { select: { id: true, code: true, name: true } },
        timetableSlots: true,
        _count: { select: { enrollments: true } },
      },
    });

    return res.status(201).json({
      batch: {
        ...batch,
        enrolledCount: batch._count.enrollments,
        seatsRemaining: Math.max(0, batch.maxCapacity - batch._count.enrollments),
      },
    });
  }
);

batchesRouter.post(
  '/:id/enroll',
  requireRoles('SUPER_ADMIN', 'INSTITUTE_OWNER', 'INSTITUTE_ADMIN', 'TEACHER'),
  async (req: AuthRequest, res) => {
    const batchId = String(req.params.id ?? '').trim();
    const studentId = String(req.body?.studentId ?? '').trim();
    if (!studentId) {
      return res.status(400).json({ error: 'studentId is required.' });
    }

    try {
      const enrollment = await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
        const batch = await tx.batch.findFirst({
          where: { id: batchId, instituteId: req.user!.instituteId },
          include: { _count: { select: { enrollments: true } } },
        });
        if (!batch) throw new Error('BATCH_NOT_FOUND');

        const existing = await tx.batchEnrollment.findFirst({
          where: { batchId: batch.id, studentId },
        });
        if (existing) throw new Error('ALREADY_ENROLLED');

        if (batch._count.enrollments >= batch.maxCapacity) {
          throw new Error('CAPACITY_FULL');
        }

        return tx.batchEnrollment.create({
          data: {
            instituteId: req.user!.instituteId,
            batchId: batch.id,
            studentId,
          },
        });
      });

      return res.status(201).json({ enrollment });
    } catch (err) {
      if (err instanceof Error) {
        if (err.message === 'BATCH_NOT_FOUND') return res.status(404).json({ error: 'Batch not found.' });
        if (err.message === 'ALREADY_ENROLLED') return res.status(409).json({ error: 'Student is already enrolled.' });
        if (err.message === 'CAPACITY_FULL') return res.status(409).json({ error: 'Batch has reached maxCapacity.' });
      }
      throw err;
    }
  }
);

batchesRouter.post(
  '/:id/slots',
  requireRoles('SUPER_ADMIN', 'INSTITUTE_OWNER', 'INSTITUTE_ADMIN', 'TEACHER'),
  async (req: AuthRequest, res) => {
    const batchId = String(req.params.id ?? '').trim();
    const subjectId = String(req.body?.subjectId ?? '').trim();
    const teacherId = String(req.body?.teacherId ?? '').trim();
    const classroomId = String(req.body?.classroomId ?? req.body?.roomId ?? '').trim();
    const dayOfWeek = String(req.body?.dayOfWeek ?? '').trim().toUpperCase();
    const startTime = String(req.body?.startTime ?? '').trim();
    const endTime = String(req.body?.endTime ?? '').trim();

    if (!subjectId || !teacherId || !classroomId || !dayOfWeek || !startTime || !endTime) {
      return res.status(400).json({
        error: 'subjectId, teacherId, classroomId, dayOfWeek, startTime, and endTime are required.',
      });
    }

    if (toMinutes(endTime) <= toMinutes(startTime)) {
      return res.status(400).json({ error: 'endTime must be later than startTime.' });
    }

    const batch = await prisma.batch.findFirst({
      where: { id: batchId, instituteId: req.user!.instituteId },
      select: { id: true, name: true },
    });
    if (!batch) {
      return res.status(404).json({ error: 'Batch not found in this institute.' });
    }

    const conflicts = await detectTimetableConflicts({
      instituteId: req.user!.instituteId,
      dayOfWeek,
      startTime,
      endTime,
      classroomId,
      teacherId,
    });

    if (conflicts.length > 0) {
      return res.status(409).json({
        error: 'Timetable slot conflict detected.',
        conflicts,
      });
    }

    const slot = await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const recheck = await tx.timetableSlot.findMany({
        where: {
          instituteId: req.user!.instituteId,
          dayOfWeek: dayOfWeek as never,
          OR: [{ classroomId }, { teacherId }],
        },
        select: { id: true, startTime: true, endTime: true, classroomId: true, teacherId: true },
      });

      const raced = recheck.some((s) => overlaps(startTime, endTime, s.startTime, s.endTime));
      if (raced) {
        throw new Error('SLOT_RACE_CONFLICT');
      }

      return tx.timetableSlot.create({
        data: {
          instituteId: req.user!.instituteId,
          batchId: batch.id,
          subjectId,
          teacherId,
          classroomId,
          dayOfWeek: dayOfWeek as never,
          startTime,
          endTime,
        },
        include: {
          subject: { select: { id: true, name: true } },
          classroom: { select: { id: true, name: true } },
        },
      });
    });

    return res.status(201).json({ slot });
  }
);
