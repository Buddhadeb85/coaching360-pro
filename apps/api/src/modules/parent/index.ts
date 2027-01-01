import { Router } from 'express';
import { prisma } from '../../config/prisma';
import { AuthRequest } from '../../middlewares/auth';
import { generateGeminiText } from '../../utils/gemini';

export const parentRouter = Router();

parentRouter.get('/weekly-summary', async (req: AuthRequest, res) => {
  const authUser = req.user!;
  const days = Math.min(Math.max(Number(req.query.days) || 7, 1), 30);
  const language = ['English', 'Bengali', 'Hindi'].includes(String(req.query.language))
    ? String(req.query.language)
    : 'English';
  const requestedStudentId =
    typeof req.query.studentId === 'string' ? req.query.studentId.trim() : undefined;

  const student = await prisma.student.findFirst({
    where: {
      instituteId: authUser.instituteId,
      deletedAt: null,
      ...(requestedStudentId ? { id: requestedStudentId } : {}),
      ...(authUser.role === 'STUDENT' ? { userId: authUser.userId } : {}),
      ...(authUser.role === 'PARENT' ? { parent: { userId: authUser.userId } } : {}),
    },
    include: { parent: { select: { fullName: true, phone: true } } },
  });

  if (!student) return res.status(404).json({ error: 'Student not found or access denied.' });

  const sinceDate = new Date();
  sinceDate.setDate(sinceDate.getDate() - days);

  const [attendanceRows, quizAttempts] = await Promise.all([
    prisma.attendance.findMany({
      where: { instituteId: authUser.instituteId, studentId: student.id, date: { gte: sinceDate } },
    }),
    prisma.studentQuizAttempt.findMany({
      where: { instituteId: authUser.instituteId, studentId: student.id, submittedAt: { gte: sinceDate } },
      orderBy: { submittedAt: 'desc' },
    }),
  ]);

  const totalClasses = attendanceRows.length;
  const presentCount = attendanceRows.filter((r) => ['PRESENT', 'LATE'].includes(r.status)).length;
  const absentCount = attendanceRows.filter((r) => r.status === 'ABSENT').length;
  const attendancePct =
    totalClasses > 0 ? Number(((presentCount / totalClasses) * 100).toFixed(1)) : null;

  const avgQuizPct =
    quizAttempts.length > 0
      ? Number(
          (quizAttempts.reduce((acc, q) => acc + q.percentage, 0) / quizAttempts.length).toFixed(1)
        )
      : null;

  const topicMap = new Map<string, { subject: string; topic: string; sum: number; count: number }>();
  for (const q of quizAttempts) {
    const key = `${q.subject}::${q.topic}`;
    const cur = topicMap.get(key) ?? { subject: q.subject, topic: q.topic, sum: 0, count: 0 };
    cur.sum += q.percentage;
    cur.count += 1;
    topicMap.set(key, cur);
  }
  const weakTopics = Array.from(topicMap.values())
    .map((t) => ({
      subject: t.subject,
      topic: t.topic,
      attempts: t.count,
      avgPercentage: Number((t.sum / t.count).toFixed(1)),
    }))
    .filter((t) => t.avgPercentage < 55);

  let parentMessageDraft = `Hello ${student.parent?.fullName || 'Parent'}, ${student.fullName}'s ${days}-day summary: Attendance ${attendancePct ?? 'N/A'}% (${presentCount}/${totalClasses}), Quiz Avg ${avgQuizPct ?? 'N/A'}%. Weak topics: ${weakTopics.map((w) => w.topic).join(', ') || 'None'}.`;

  const aiDraft = await generateGeminiText(
    `Rewrite this parent update warmly in ${language} without changing any numbers:\n${parentMessageDraft}`
  );
  if (aiDraft) parentMessageDraft = aiDraft;

  return res.json({
    student: { id: student.id, fullName: student.fullName, studentCode: student.studentCode },
    periodDays: days,
    language,
    attendance: { totalClasses, presentCount, absentCount, percentage: attendancePct },
    quizStats: { attemptsCount: quizAttempts.length, avgPercentage: avgQuizPct, weakTopics },
    parentMessageDraft,
    whatsappText: `${parentMessageDraft}\n— COACHING360 PRO`,
  });
});