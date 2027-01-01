import { Router } from 'express';
import { prisma } from '../../config/prisma';
import { AuthRequest } from '../../middlewares/auth';
import { aiRateLimiter } from '../../middlewares/rateLimit';
import { generateGeminiText } from '../../utils/gemini';
import { sha256Key } from '../../utils/hash';

export const aiRouter = Router();

aiRouter.post('/explain', aiRateLimiter, async (req: AuthRequest, res) => {
  const { standard = '10', subject = 'Science', topic, language = 'English', style = 'Simple (Story/Analogy)' } = req.body;
  if (!topic || !String(topic).trim()) {
    return res.status(400).json({ error: 'Topic is required.' });
  }

  const cacheKey = sha256Key([req.user!.instituteId, standard, subject, topic, language, style]);
  const cached = await prisma.aiTutorCache.findUnique({ where: { cacheKey } });
  if (cached) {
    return res.json({ explanation: cached.response, cached: true });
  }

  const prompt = `Explain "${topic}" for Standard ${standard} ${subject} in ${language} using style "${style}". Keep it clear, accurate, and easy to revise.`;
  const aiText = await generateGeminiText(prompt);
  const explanation =
    aiText ||
    `[Fallback Guide] ${topic} (Std ${standard} ${subject}, ${language}): Configure GEMINI_API_KEY in apps/api/.env for live AI explanations.`;

  await prisma.aiTutorCache.create({
    data: {
      instituteId: req.user!.instituteId,
      cacheKey,
      standard: String(standard),
      subject: String(subject),
      topic: String(topic).trim(),
      language: String(language),
      style: String(style),
      response: explanation,
    },
  });

  return res.json({ explanation, cached: false });
});

aiRouter.post('/quiz', aiRateLimiter, async (req: AuthRequest, res) => {
  const { standard = '10', subject = 'Science', topic, language = 'English' } = req.body;
  if (!topic || !String(topic).trim()) {
    return res.status(400).json({ error: 'Topic is required.' });
  }

  const prompt = `Create a 5-question multiple choice quiz for Class ${standard} ${subject} on "${topic}" in ${language}. Return ONLY valid JSON array: [{"question":"...","options":["...","...","...","..."],"answerIndex":0,"explanation":"..."}]`;
  const raw = await generateGeminiText(prompt, { jsonMode: true });

  let questions = [];
  if (raw) {
    try {
      questions = JSON.parse(raw);
    } catch {
      questions = [];
    }
  }
  return res.json({ topic, standard, subject, language, questions });
});

aiRouter.post('/quiz/attempts', async (req: AuthRequest, res) => {
  const authUser = req.user!;
  const { studentId: requestedStudentId, branchId, standard, subject, topic, language = 'English', questions, answers } = req.body;

  if (!standard || !subject || !topic || !Array.isArray(questions) || questions.length === 0) {
    return res.status(400).json({ error: 'standard, subject, topic, and questions are required.' });
  }

  const student = await prisma.student.findFirst({
    where: {
      instituteId: authUser.instituteId,
      deletedAt: null,
      ...(authUser.role === 'STUDENT' ? { userId: authUser.userId } : { id: requestedStudentId }),
    },
    select: { id: true, branchId: true },
  });
  if (!student) return res.status(404).json({ error: 'Student not found.' });

  const totalQuestions = questions.length;
  let score = 0;
  const normalizedAnswers = questions.map((q: { answerIndex?: number }, idx: number) => {
    const selectedIndex = typeof answers?.[idx] === 'number' ? answers[idx] : null;
    const isCorrect = typeof q.answerIndex === 'number' && selectedIndex === q.answerIndex;
    if (isCorrect) score += 1;
    return { questionIndex: idx, selectedIndex, isCorrect };
  });
  const percentage = Number(((score / totalQuestions) * 100).toFixed(2));

  const attempt = await prisma.$transaction(async (tx) => {
    const created = await tx.studentQuizAttempt.create({
      data: {
        instituteId: authUser.instituteId,
        branchId: branchId ?? student.branchId ?? null,
        studentId: student.id,
        standard: String(standard),
        subject: String(subject).trim(),
        topic: String(topic).trim(),
        language: String(language),
        score,
        totalQuestions,
        percentage,
        answersJson: normalizedAnswers,
        questionsJson: questions,
      },
    });
    await tx.auditLog.create({
      data: {
        instituteId: authUser.instituteId,
        actorUserId: authUser.userId,
        action: 'QUIZ_ATTEMPT_SUBMITTED',
        entityType: 'StudentQuizAttempt',
        entityId: created.id,
      },
    });
    return created;
  });

  return res.status(201).json({ attempt });
});

aiRouter.get('/quiz/attempts', async (req: AuthRequest, res) => {
  const authUser = req.user!;
  const limit = Math.min(Number(req.query.limit) || 20, 100);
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

  const where = {
    instituteId: authUser.instituteId,
    ...(targetStudentId ? { studentId: targetStudentId } : {}),
  };

  const attempts = await prisma.studentQuizAttempt.findMany({
    where,
    orderBy: { submittedAt: 'desc' },
    take: limit,
    select: {
      id: true,
      studentId: true,
      standard: true,
      subject: true,
      topic: true,
      language: true,
      score: true,
      totalQuestions: true,
      percentage: true,
      submittedAt: true,
    },
  });

  return res.json({ attempts });
});