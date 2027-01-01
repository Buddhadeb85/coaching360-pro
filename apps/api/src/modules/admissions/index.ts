import { Router } from 'express';
import { prisma } from '../../config/prisma';
import { AuthRequest, requireRoles } from '../../middlewares/auth';
import { assertNoDuplicateStudent } from '../students/studentGuards';

export const admissionsRouter = Router();

admissionsRouter.get(
  '/enquiries',
  requireRoles('SUPER_ADMIN', 'INSTITUTE_OWNER', 'INSTITUTE_ADMIN', 'BRANCH_MANAGER', 'RECEPTIONIST'),
  async (req: AuthRequest, res) => {
    const items = await prisma.enquiry.findMany({
      where: { instituteId: req.user!.instituteId },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    res.json({ enquiries: items });
  }
);

admissionsRouter.post(
  '/enquiries',
  requireRoles('SUPER_ADMIN', 'INSTITUTE_OWNER', 'INSTITUTE_ADMIN', 'BRANCH_MANAGER', 'RECEPTIONIST'),
  async (req: AuthRequest, res) => {
    const { studentName, parentName, phone, email, courseInterest, standard, source, notes, nextFollowUpAt } = req.body;
    if (!studentName || !parentName || !phone || !courseInterest || !standard) {
      return res.status(400).json({ error: 'Missing required enquiry fields.' });
    }

    const enquiry = await prisma.enquiry.create({
      data: {
        instituteId: req.user!.instituteId,
        branchId: req.user!.branchId ?? null,
        studentName: String(studentName).trim(),
        parentName: String(parentName).trim(),
        phone: String(phone).trim(),
        email: email ? String(email).trim() : null,
        courseInterest: String(courseInterest).trim(),
        standard: String(standard).trim(),
        source: source ? String(source).trim() : 'Walk-in',
        notes: notes ? String(notes).trim() : null,
        nextFollowUpAt: nextFollowUpAt ? new Date(nextFollowUpAt) : null,
      },
    });
    return res.status(201).json({ enquiry });
  }
);

admissionsRouter.post(
  '/enquiries/:id/convert',
  requireRoles('SUPER_ADMIN', 'INSTITUTE_OWNER', 'INSTITUTE_ADMIN', 'BRANCH_MANAGER', 'RECEPTIONIST'),
  async (req: AuthRequest, res) => {
    const id = String(req.params.id);
    const feeAmount = Number(req.body?.feeAmount || 0);

    const enquiry = await prisma.enquiry.findFirst({
      where: { id, instituteId: req.user!.instituteId },
    });
    if (!enquiry) return res.status(404).json({ error: 'Enquiry not found.' });
    if (enquiry.status === 'CONVERTED') {
      return res.status(409).json({ error: 'Enquiry already converted.' });
    }

    const result = await prisma.$transaction(async (tx) => {
      const parent = await tx.parent.create({
        data: {
          instituteId: req.user!.instituteId,
          fullName: enquiry.parentName,
          phone: enquiry.phone,
          relation: 'Guardian',
        },
      });

      const code = `STU-${new Date().getFullYear()}-${Date.now().toString().slice(-5)}`;
      await assertNoDuplicateStudent(tx, {
        instituteId: req.user!.instituteId,
        fullName: enquiry.studentName,
        phone: enquiry.phone,
        dob: (req.body && req.body.dob) || new Date(0),
      });
      const student = await tx.student.create({
        data: {
          instituteId: req.user!.instituteId,
          branchId: enquiry.branchId,
          parentId: parent.id,
          studentCode: code,
          fullName: enquiry.studentName,
          standard: enquiry.standard,
          status: 'ACTIVE',
          dpdpConsent: true,
        },
      });

      const receipt = `RCP-${Date.now().toString().slice(-7)}`;
      const admission = await tx.admission.create({
        data: {
          instituteId: req.user!.instituteId,
          branchId: enquiry.branchId,
          enquiryId: enquiry.id,
          studentId: student.id,
          receiptNumber: receipt,
          feeAmount,
        },
      });

      await tx.enquiry.update({
        where: { id: enquiry.id },
        data: { status: 'CONVERTED' },
      });

      await tx.auditLog.create({
        data: {
          instituteId: req.user!.instituteId,
          actorUserId: req.user!.userId,
          action: 'ENQUIRY_CONVERTED',
          entityType: 'Admission',
          entityId: admission.id,
        },
      });

      return { student, admission };
    });

    return res.status(201).json(result);
  }
);