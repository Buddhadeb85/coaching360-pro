import { Router } from 'express';
import { prisma } from '../../config/prisma';
import { AuthRequest } from '../../middlewares/auth';

export const studentsRouter = Router();

studentsRouter.get('/', async (req: AuthRequest, res) => {
  const authUser = req.user!;
  const where = {
    instituteId: authUser.instituteId,
    deletedAt: null,
    ...(authUser.role === 'STUDENT' ? { userId: authUser.userId } : {}),
    ...(authUser.role === 'PARENT' ? { parent: { userId: authUser.userId } } : {}),
  };

  const students = await prisma.student.findMany({
    where,
    include: { parent: { select: { fullName: true, phone: true } } },
    orderBy: { createdAt: 'desc' },
    take: 100,
  });
  return res.json({ students });
});

studentsRouter.get('/mobile/dashboard', async (req: AuthRequest, res) => {
  const authUser = req.user!;
  const student = await prisma.student.findFirst({
    where: {
      instituteId: authUser.instituteId,
      deletedAt: null,
      ...(authUser.role === 'STUDENT' ? { userId: authUser.userId } : {}),
      ...(authUser.role === 'PARENT' ? { parent: { userId: authUser.userId } } : {}),
    },
    include: { parent: { select: { fullName: true, phone: true } } },
  });

  if (!student) {
    return res.status(404).json({ error: 'Student profile not linked.' });
  }

  const [materials, recentQuizzes] = await Promise.all([
    prisma.studyMaterial.findMany({
      where: { instituteId: authUser.instituteId, standard: student.standard },
      orderBy: { createdAt: 'desc' },
      take: 15,
    }),
    prisma.studentQuizAttempt.findMany({
      where: { instituteId: authUser.instituteId, studentId: student.id },
      orderBy: { submittedAt: 'desc' },
      take: 10,
    }),
  ]);

  return res.json({
    student: {
      id: student.id,
      studentCode: student.studentCode,
      fullName: student.fullName,
      standard: student.standard,
      parentName: student.parent?.fullName ?? null,
      parentPhone: student.parent?.phone ?? null,
    },
    materials,
    recentQuizzes,
  });
});

studentsRouter.delete('/:id', async (req: AuthRequest, res) => {
  const authUser = req.user!;
  const allowedRoles = new Set(['ADMIN', 'SUPER_ADMIN', 'INSTITUTE_ADMIN', 'MANAGER', 'STAFF']);
  if (!allowedRoles.has(String(authUser.role || '').toUpperCase())) {
    return res.status(403).json({ error: 'Forbidden: insufficient permissions to archive students.' });
  }

  const studentId = String(req.params.id || '').trim();
  if (!studentId) {
    return res.status(400).json({ error: 'Student id is required.' });
  }

  try {
    const result = await prisma.$transaction(async (tx) => {
      const existing = await tx.student.findFirst({
        where: { id: studentId, instituteId: authUser.instituteId },
        select: { id: true, fullName: true, deletedAt: true },
      });

      if (!existing) {
        return { status: 404 as const, body: { error: 'Student not found.' } };
      }

      if (existing.deletedAt) {
        return { status: 409 as const, body: { error: 'Student is already archived.', code: 'STUDENT_ALREADY_DELETED' } };
      }

      const deletedAt = new Date();
      await tx.student.update({
        where: { id: existing.id },
        data: { deletedAt },
      });

      await tx.auditLog.create({
        data: {
          instituteId: authUser.instituteId,
          actorUserId: authUser.userId,
          action: 'STUDENT_SOFT_DELETED',
          entityType: 'Student',
          entityId: existing.id,
          metadataJson: JSON.stringify({ fullName: existing.fullName, deletedAt: deletedAt.toISOString() }),
        },
      });

      return { status: 200 as const, body: { id: existing.id, deletedAt } };
    });

    return res.status(result.status).json(result.body);
  } catch (err) {
    console.error('Failed to soft-delete student:', err);
    return res.status(500).json({ error: 'Failed to archive student.' });
  }
});
