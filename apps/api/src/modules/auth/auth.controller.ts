import { Response } from 'express';
import jwt from 'jsonwebtoken';
import { prisma } from '../../config/prisma';
import { env } from '../../config/env';
import { verifyPassword } from '../../utils/hash';
import { AuthRequest } from '../../middlewares/auth';

export async function login(req: AuthRequest, res: Response) {
  const { email, password } = req.body as { email?: string; password?: string };
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required.' });
  }

  const user = await prisma.users.findFirst({
    where: { email: email.trim().toLowerCase(), isActive: true, deletedAt: null },
  });

  if (!user || !verifyPassword(password, user.passwordHash)) {
    return res.status(401).json({ error: 'Invalid credentials.' });
  }

  const token = jwt.sign(
    {
      userId: user.id,
      instituteId: user.instituteId,
      branchId: user.branchId,
      role: user.role,
    },
    env.jwtSecret,
    { expiresIn: '7d' }
  );

  const studentProfile =
    user.role === 'STUDENT'
      ? await prisma.student.findFirst({
          where: { userId: user.id, instituteId: user.instituteId, deletedAt: null },
          select: { id: true, studentCode: true, standard: true },
        })
      : null;

  return res.json({
    token,
    user: {
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      role: user.role,
      instituteId: user.instituteId,
      branchId: user.branchId,
          studentId: studentProfile?.id ?? null,
      studentCode: studentProfile?.studentCode ?? null,
      standard: studentProfile?.standard ?? null,
    },
  });
}

export async function me(req: AuthRequest, res: Response) {
  if (!req.user) return res.status(401).json({ error: 'Unauthorized.' });
  const user = await prisma.users.findUnique({
    where: { id: req.user.userId },
    select: {
      id: true,
      fullName: true,
      email: true,
      role: true,
      instituteId: true,
      branchId: true,
    },
  });
  if (!user) return res.status(404).json({ error: 'User not found.' });
  const studentProfile =
    user.role === 'STUDENT'
      ? await prisma.student.findFirst({
          where: { userId: user.id, instituteId: user.instituteId, deletedAt: null },
          select: { id: true, studentCode: true, standard: true },
        })
      : null;

  return res.json({
    user: {
      ...user,
      studentId: studentProfile?.id ?? null,
      studentCode: studentProfile?.studentCode ?? null,
      standard: studentProfile?.standard ?? null,
    },
  });
}