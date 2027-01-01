import { Router } from 'express';
import { DayOfWeek } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { AuthRequest, requireRoles } from '../../middlewares/auth';

export const academicsRouter = Router();

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

function overlaps(startA: string, endA: string, startB: string, endB: string): boolean {
  return toMinutes(startA) < toMinutes(endB) && toMinutes(endA) > toMinutes(startB);
}

// 1. Courses
academicsRouter.post(
  '/courses',
  requireRoles('SUPER_ADMIN', 'INSTITUTE_OWNER', 'INSTITUTE_ADMIN', 'BRANCH_MANAGER'),
  async (req: AuthRequest, res) => {
    const { code, name, standard, description } = req.body;
    if (!code || !name || !standard) {
      return res.status(400).json({ error: 'code, name, and standard are required.' });
    }
    const course = await prisma.course.create({
      data: {
        instituteId: req.user!.instituteId,
        code: String(code).trim().toUpperCase(),
        name: String(name).trim(),
        standard: String(standard).trim(),
        description: description ? String(description).trim() : null,
      },
    });
    return res.status(201).json({ course });
  }
);

academicsRouter.get('/courses', async (req: AuthRequest, res) => {
  const courses = await prisma.course.findMany({
    where: { instituteId: req.user!.instituteId, isActive: true },
    include: { subjects: true, batches: { select: { id: true, name: true, maxCapacity: true } } },
    orderBy: [{ standard: 'asc' }, { name: 'asc' }],
  });
  return res.json({ courses });
});

// 2. Subjects
academicsRouter.post(
  '/subjects',
  requireRoles('SUPER_ADMIN', 'INSTITUTE_OWNER', 'INSTITUTE_ADMIN', 'BRANCH_MANAGER'),
  async (req: AuthRequest, res) => {
    const { courseId, code, name } = req.body;
    if (!courseId || !code || !name) {
      return res.status(400).json({ error: 'courseId, code, and name are required.' });
    }
    const subject = await prisma.subject.create({
      data: {
        instituteId: req.user!.instituteId,
        courseId: String(courseId),
        code: String(code).trim().toUpperCase(),
        name: String(name).trim(),
      },
    });
    return res.status(201).json({ subject });
  }
);

// 3. Classrooms
academicsRouter.post(
  '/classrooms',
  requireRoles('SUPER_ADMIN', 'INSTITUTE_OWNER', 'INSTITUTE_ADMIN', 'BRANCH_MANAGER'),
  async (req: AuthRequest, res) => {
    const { name, capacity = 40 } = req.body;
    if (!name) return res.status(400).json({ error: 'Classroom name is required.' });
    const classroom = await prisma.classroom.create({
      data: {
        instituteId: req.user!.instituteId,
        branchId: req.user!.branchId ?? null,
        name: String(name).trim(),
        capacity: Math.max(Number(capacity) || 40, 1),
      },
    });
    return res.status(201).json({ classroom });
  }
);

// 4. Batches
academicsRouter.post(
  '/batches',
  requireRoles('SUPER_ADMIN', 'INSTITUTE_OWNER', 'INSTITUTE_ADMIN', 'BRANCH_MANAGER'),
  async (req: AuthRequest, res) => {
    const { courseId, name, maxCapacity = 40 } = req.body;
    if (!courseId || !name) {
      return res.status(400).json({ error: 'courseId and name are required.' });
    }
    const batch = await prisma.batch.create({
      data: {
        instituteId: req.user!.instituteId,
        branchId: req.user!.branchId ?? null,
        courseId: String(courseId),
        name: String(name).trim(),
        maxCapacity: Math.max(Number(maxCapacity) || 40, 1),
      },
    });
    return res.status(201).json({ batch });
  }
);

academicsRouter.get('/batches', async (req: AuthRequest, res) => {
  const batches = await prisma.batch.findMany({
    where: { instituteId: req.user!.instituteId, isActive: true },
    include: {
      course: { select: { name: true, standard: true } },
      _count: { select: { enrollments: { where: { isActive: true } } } },
    },
    orderBy: { name: 'asc' },
  });
  return res.json({ batches });
});

// 5. Batch Enrollment with Capacity Check
academicsRouter.post(
  '/batches/:batchId/enroll',
  requireRoles('SUPER_ADMIN', 'INSTITUTE_OWNER', 'INSTITUTE_ADMIN', 'BRANCH_MANAGER', 'RECEPTIONIST'),
  async (req: AuthRequest, res) => {
    const batchId = String(req.params.batchId);
    const { studentId } = req.body as { studentId?: string };
    if (!studentId) return res.status(400).json({ error: 'studentId is required.' });

    const batch = await prisma.batch.findFirst({
      where: { id: batchId, instituteId: req.user!.instituteId, isActive: true },
      include: { _count: { select: { enrollments: { where: { isActive: true } } } } },
    });
    if (!batch) return res.status(404).json({ error: 'Batch not found.' });

    if (batch._count.enrollments >= batch.maxCapacity) {
      return res.status(409).json({
        error: `Batch "${batch.name}" is full (${batch._count.enrollments}/${batch.maxCapacity}).`,
      });
    }

    const student = await prisma.student.findFirst({
      where: { id: studentId, instituteId: req.user!.instituteId, deletedAt: null },
    });
    if (!student) return res.status(404).json({ error: 'Student not found.' });

    const enrollment = await prisma.batchEnrollment.upsert({
      where: { batchId_studentId: { batchId, studentId } },
      update: { isActive: true },
      create: {
        instituteId: req.user!.instituteId,
        batchId,
        studentId,
      },
    });

    return res.status(201).json({
      enrollment,
      seatsUsed: batch._count.enrollments + 1,
      maxCapacity: batch.maxCapacity,
    });
  }
);

// 6. Timetable Slot Creation with Teacher, Room & Batch Conflict Checks
academicsRouter.post(
  '/timetable',
  requireRoles('SUPER_ADMIN', 'INSTITUTE_OWNER', 'INSTITUTE_ADMIN', 'BRANCH_MANAGER'),
  async (req: AuthRequest, res) => {
    const { batchId, subjectId, teacherId, classroomId, dayOfWeek, startTime, endTime } = req.body;

    if (!batchId || !subjectId || !teacherId || !classroomId || !dayOfWeek || !startTime || !endTime) {
      return res.status(400).json({ error: 'All timetable fields are required.' });
    }
    if (!TIME_RE.test(startTime) || !TIME_RE.test(endTime) || toMinutes(startTime) >= toMinutes(endTime)) {
      return res.status(400).json({ error: 'Use valid 24-hour HH:MM times with startTime before endTime.' });
    }

    const day = String(dayOfWeek).toUpperCase() as DayOfWeek;
    if (!Object.values(DayOfWeek).includes(day)) {
      return res.status(400).json({ error: 'Invalid dayOfWeek. Use MON..SUN.' });
    }

    const existingSameDay = await prisma.timetableSlot.findMany({
      where: {
        instituteId: req.user!.instituteId,
        dayOfWeek: day,
        OR: [{ teacherId }, { classroomId }, { batchId }],
      },
      include: {
        batch: { select: { name: true } },
        classroom: { select: { name: true } },
        teacher: { select: { fullName: true } },
      },
    });

    for (const slot of existingSameDay) {
      if (!overlaps(startTime, endTime, slot.startTime, slot.endTime)) continue;

      if (slot.teacherId === teacherId) {
        return res.status(409).json({
          error: `Teacher conflict: ${slot.teacher.fullName} is already teaching ${slot.batch.name} from ${slot.startTime} to ${slot.endTime}.`,
        });
      }
      if (slot.classroomId === classroomId) {
        return res.status(409).json({
          error: `Room conflict: ${slot.classroom.name} is already booked for ${slot.batch.name} from ${slot.startTime} to ${slot.endTime}.`,
        });
      }
      if (slot.batchId === batchId) {
        return res.status(409).json({
          error: `Batch conflict: ${slot.batch.name} already has a class from ${slot.startTime} to ${slot.endTime}.`,
        });
      }
    }

    const slot = await prisma.timetableSlot.create({
      data: {
        instituteId: req.user!.instituteId,
        batchId,
        subjectId,
        teacherId,
        classroomId,
        dayOfWeek: day,
        startTime,
        endTime,
      },
    });

    return res.status(201).json({ slot });
  }
);

academicsRouter.get('/timetable', async (req: AuthRequest, res) => {
  const batchId = typeof req.query.batchId === 'string' ? req.query.batchId : undefined;
  const slots = await prisma.timetableSlot.findMany({
    where: {
      instituteId: req.user!.instituteId,
      ...(batchId ? { batchId } : {}),
    },
    include: {
      batch: { select: { name: true } },
      subject: { select: { name: true, code: true } },
      teacher: { select: { fullName: true } },
      classroom: { select: { name: true } },
    },
    orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }],
  });
  return res.json({ slots });
});
