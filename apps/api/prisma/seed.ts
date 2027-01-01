import crypto from 'crypto';

import { prisma } from '../src/config/prisma';

function hashPassword(plain: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plain, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

async function main() {
  const institute = await prisma.institute.upsert({
    where: { code: 'C360-DEMO' },
    update: {},
    create: { code: 'C360-DEMO', name: 'Coaching360 Demo Academy', city: 'Howrah', state: 'West Bengal' },
  });

  const branch = await prisma.branch.upsert({
    where: { code: 'BR-MAIN' },
    update: {},
    create: { instituteId: institute.id, code: 'BR-MAIN', name: 'Main Campus', address: 'Bagnan, Howrah 711303' },
  });

  await prisma.users.upsert({
    where: { email: 'admin.demo@coaching360.local' },
    update: {},
    create: {
      instituteId: institute.id,
      branchId: branch.id,
      fullName: 'Academic Admin',
      email: 'admin.demo@coaching360.local',
      passwordHash: hashPassword('Admin@1234'),
      role: 'INSTITUTE_ADMIN',
    },
  });

  await prisma.users.upsert({
    where: { email: 'owner@coaching360.local' },
    update: {},
    create: {
      instituteId: institute.id,
      branchId: branch.id,
      fullName: 'Institute Owner',
      email: 'owner@coaching360.local',
      passwordHash: hashPassword('Owner@1234'),
      role: 'INSTITUTE_OWNER',
    },
  });

  const parentUser = await prisma.users.upsert({
    where: { email: 'parent.demo@coaching360.local' },
    update: {},
    create: {
      instituteId: institute.id,
      branchId: branch.id,
      fullName: 'Ramesh Das',
      email: 'parent.demo@coaching360.local',
      passwordHash: hashPassword('Parent@1234'),
      role: 'PARENT',
    },
  });

  const studentUser = await prisma.users.upsert({
    where: { email: 'student.demo@coaching360.local' },
    update: {},
    create: {
      instituteId: institute.id,
      branchId: branch.id,
      fullName: 'Aarav Das',
      email: 'student.demo@coaching360.local',
      passwordHash: hashPassword('Student@1234'),
      role: 'STUDENT',
    },
  });

  const parent = await prisma.parent.upsert({
    where: { userId: parentUser.id },
    update: {},
    create: { instituteId: institute.id, userId: parentUser.id, fullName: 'Ramesh Das', phone: '9876543210' },
  });

  const student = await prisma.student.upsert({
    where: { studentCode: 'STU-2026-0001' },
    update: {},
    create: {
      instituteId: institute.id,
      branchId: branch.id,
      userId: studentUser.id,
      parentId: parent.id,
      studentCode: 'STU-2026-0001',
      fullName: 'Aarav Das',
      standard: '10',
      status: 'ACTIVE',
      dpdpConsent: true,
    },
  });

  const existingAttempt = await prisma.studentQuizAttempt.findFirst({
    where: {
      instituteId: institute.id,
      studentId: student.id,
      subject: 'Physics',
      topic: "Ohm's Law",
    },
    select: { id: true },
  });

  if (!existingAttempt) {
    await prisma.studentQuizAttempt.createMany({
      skipDuplicates: true,
      data: [
        {
          instituteId: institute.id,
          branchId: branch.id,
          studentId: student.id,
          standard: '10',
          subject: 'Physics',
          topic: "Ohm's Law",
          language: 'English',
          score: 2,
          totalQuestions: 5,
          percentage: 40,
          answersJson: [],
        },
      ],
    });
  }

  console.log('Seed completed for student:', student.studentCode);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());