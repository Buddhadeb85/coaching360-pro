import { NextFunction, Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import { prisma } from '../config/prisma';
import { AuthRequest } from './auth';

/**
 * Per-student/user rate limiter for /api/v1/ai endpoints.
 * Keys by authenticated userId (fallback to req.ip) so one student cannot drain Gemini quota.
 */
export const aiPerStudentRateLimit = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  limit: 10,           // max 10 AI requests per minute per user
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => {
    const authReq = req as AuthRequest;
    return authReq.user?.userId ? `ai:${authReq.user.userId}` : `ai-ip:${req.ip ?? 'unknown'}`;
  },
  message: {
    error: 'AI rate limit reached. Please wait a minute before sending another request.',
  },
});

/**
 * Enforces DPDP consent for STUDENT role before calling AI tutor / quiz generation routes.
 * Staff roles (OWNER, ADMIN, TEACHER, etc.) pass through.
 */
export const requireDpdpConsent = async (req: AuthRequest, res: Response, next: NextFunction) => {
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required.' });
  }

  if (req.user.role !== 'STUDENT') {
    return next();
  }

  const student = await prisma.student.findFirst({
    where: {
      userId: req.user.userId,
      instituteId: req.user.instituteId,
      deletedAt: null,
    },
    select: { id: true, dpdpConsent: true },
  });

  if (!student) {
    return res.status(404).json({ error: 'Student profile not found.' });
  }

  if (!student.dpdpConsent) {
    return res.status(403).json({
      error: 'DPDP consent is required before using AI tutor features. Please ask your institute or guardian to enable consent.',
    });
  }

  return next();
};

/**
 * Enforces tenant + parent/student data isolation on routes accepting :studentId (params/query/body).
 * - STUDENT can only access their own student record.
 * - PARENT can only access students linked to their Parent profile.
 * - Staff roles can access students within their instituteId.
 */
export const ensureStudentAccess = async (req: AuthRequest, res: Response, next: NextFunction) => {
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required.' });
  }

  const targetStudentId =
    (typeof req.params.studentId === 'string' && req.params.studentId) ||
    (typeof req.query.studentId === 'string' && req.query.studentId) ||
    (req.body && typeof req.body.studentId === 'string' && req.body.studentId) ||
    null;

  if (!targetStudentId) {
    return next();
  }

  const student = await prisma.student.findFirst({
    where: {
      id: targetStudentId,
      instituteId: req.user.instituteId,
      deletedAt: null,
    },
    select: { id: true, userId: true, parentId: true },
  });

  if (!student) {
    return res.status(404).json({ error: 'Student not found in this institute.' });
  }

  if (req.user.role === 'STUDENT' && student.userId !== req.user.userId) {
    return res.status(403).json({ error: 'Access denied: you can only view your own records.' });
  }

  if (req.user.role === 'PARENT') {
    const parent = await prisma.parent.findFirst({
      where: { userId: req.user.userId, instituteId: req.user.instituteId },
      select: { id: true },
    });
    if (!parent || student.parentId !== parent.id) {
      return res.status(403).json({ error: 'Access denied: student is not linked to this parent account.' });
    }
  }

  return next();
};