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