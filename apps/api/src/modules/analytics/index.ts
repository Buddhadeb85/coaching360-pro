import { Router } from 'express';
import { prisma } from '../../config/prisma';
import { AuthRequest } from '../../middlewares/auth';

export const analyticsRouter = Router();

analyticsRouter.get('/student-performance', async (req: AuthRequest, res) => {
  const authUser = req.user!;
  const days = Math.min(Math.max(Number(req.query.days) || 90, 1), 365);
  const weakThreshold = Math.min(Math.max(Number(req.query.weakThreshold) || 55, 10), 80);

  let targetStudentId: string | undefined;
  if (authUser.role === 'STUDENT') {
    const student = await prisma.student.findFirst({
      where: { instituteId: authUser.instituteId, userId: authUser.userId, deletedAt: null },
      select: { id: true },
    });
    if (!student) return res.status(404).json({ error: 'Student profile not found.' });
    targetStudentId = student.id;
  } else if (typeof req.query.studentId === 'string' && req.query.studentId.trim()) {
    targetStudentId = req.query.studentId.trim();
  }

  const sinceDate = new Date();
  sinceDate.setDate(sinceDate.getDate() - days);

  const where = {
    instituteId: authUser.instituteId,
    submittedAt: { gte: sinceDate },
    ...(targetStudentId ? { studentId: targetStudentId } : {}),
  };

  const [overall, bySubjectRaw, byTopicRaw] = await Promise.all([
    prisma.studentQuizAttempt.aggregate({
      where,
      _count: { id: true },
      _avg: { percentage: true },
      _sum: { score: true, totalQuestions: true },
    }),
    prisma.studentQuizAttempt.groupBy({
      by: ['subject'],
      where,
      _count: { id: true },
      _avg: { percentage: true },
      _min: { percentage: true },
      _max: { percentage: true },
    }),
    prisma.studentQuizAttempt.groupBy({
      by: ['subject', 'topic', 'standard'],
      where,
      _count: { id: true },
      _avg: { percentage: true },
      _min: { percentage: true },
      _max: { percentage: true },
      orderBy: { _avg: { percentage: 'asc' } },
    }),
  ]);

  const classify = (pct: number) =>
    pct < weakThreshold ? 'WEAK' : pct < 75 ? 'NEEDS_PRACTICE' : 'STRONG';

  const subjectBreakdown = bySubjectRaw
    .map((row) => {
      const avgPercentage = Number((row._avg.percentage ?? 0).toFixed(2));
      return {
        subject: row.subject,
        attempts: row._count.id,
        avgPercentage,
        bestPercentage: Number((row._max.percentage ?? 0).toFixed(2)),
        lowestPercentage: Number((row._min.percentage ?? 0).toFixed(2)),
        status: classify(avgPercentage),
      };
    })
    .sort((a, b) => a.avgPercentage - b.avgPercentage);

  const topicBreakdown = byTopicRaw.map((row) => {
    const avgPercentage = Number((row._avg.percentage ?? 0).toFixed(2));
    return {
      subject: row.subject,
      topic: row.topic,
      standard: row.standard,
      attempts: row._count.id,
      avgPercentage,
      bestPercentage: Number((row._max.percentage ?? 0).toFixed(2)),
      lowestPercentage: Number((row._min.percentage ?? 0).toFixed(2)),
      status: classify(avgPercentage),
    };
  });

  const weakTopics = topicBreakdown.filter((t) => t.status === 'WEAK');

  return res.json({
    windowDays: days,
    weakThreshold,
    overall: {
      totalAttempts: overall._count.id,
      avgPercentage: Number((overall._avg.percentage ?? 0).toFixed(2)),
      totalScore: overall._sum.score ?? 0,
      totalQuestions: overall._sum.totalQuestions ?? 0,
    },
    subjectBreakdown,
    topicBreakdown,
    weakTopics,
  });
});