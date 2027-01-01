import { batchesRouter } from '../batches/index';
import { Router } from 'express';
import { AccountType, PaymentMode, Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { AuthRequest, requireRoles } from '../../middlewares/auth';

export const feesRouter = Router();

async function ensureDefaultAccounts(tx: Prisma.TransactionClient, instituteId: string) {
  const defaults: Array<{ code: string; name: string; type: AccountType }> = [
    { code: '1010', name: 'Cash on Hand', type: 'ASSET' },
    { code: '1020', name: 'Bank & UPI Clearing', type: 'ASSET' },
    { code: '4010', name: 'Coaching Fee Revenue', type: 'REVENUE' },
  ];

  const map = new Map<string, string>();
  for (const acc of defaults) {
    const row = await tx.ledgerAccount.upsert({
      where: { instituteId_code: { instituteId, code: acc.code } },
      update: {},
      create: {
        instituteId,
        code: acc.code,
        name: acc.name,
        type: acc.type,
        isSystem: true,
      },
    });
    map.set(acc.code, row.id);
  }
  return map;
}

feesRouter.post(
  '/plans',
  requireRoles('SUPER_ADMIN', 'INSTITUTE_OWNER', 'INSTITUTE_ADMIN', 'ACCOUNTANT'),
  async (req: AuthRequest, res) => {
    const { courseId, name, totalAmount, installments = 1, dueDate } = req.body;
    const numericAmount = Number(totalAmount);
    if (!name || !Number.isFinite(numericAmount) || numericAmount <= 0) {
      return res.status(400).json({ error: 'name and positive totalAmount are required.' });
    }

    const plan = await prisma.feePlan.create({
      data: {
        instituteId: req.user!.instituteId,
        courseId: courseId ? String(courseId) : null,
        name: String(name).trim(),
        totalAmount: new Prisma.Decimal(numericAmount.toFixed(2)),
        installments: Math.max(Number(installments) || 1, 1),
        dueDate: dueDate ? new Date(dueDate) : null,
      },
    });
    return res.status(201).json({ plan });
  }
);

feesRouter.get('/plans', async (req: AuthRequest, res) => {
  const plans = await prisma.feePlan.findMany({
    where: { instituteId: req.user!.instituteId, isActive: true },
    include: { course: { select: { code: true, name: true, standard: true } } },
    orderBy: { createdAt: 'desc' },
  });
  return res.json({ plans });
});

feesRouter.post(
  '/payments',
  requireRoles('SUPER_ADMIN', 'INSTITUTE_OWNER', 'INSTITUTE_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT', 'RECEPTIONIST'),
  async (req: AuthRequest, res) => {
    const { studentId, feePlanId, amount, mode = 'CASH', referenceNo, notes } = req.body;
    const numericAmount = Number(amount);

    if (!studentId || !Number.isFinite(numericAmount) || numericAmount <= 0) {
      return res.status(400).json({ error: 'studentId and positive amount are required.' });
    }

    const paymentMode = String(mode).toUpperCase() as PaymentMode;
    if (!Object.values(PaymentMode).includes(paymentMode)) {
      return res.status(400).json({ error: 'Invalid payment mode.' });
    }

    const student = await prisma.student.findFirst({
      where: { id: String(studentId), instituteId: req.user!.instituteId, deletedAt: null },
    });
    if (!student) return res.status(404).json({ error: 'Student not found.' });

    const decimalAmount = new Prisma.Decimal(numericAmount.toFixed(2));

    const result = await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const accounts = await ensureDefaultAccounts(tx, req.user!.instituteId);
      const debitAccountId =
        paymentMode === 'CASH' ? accounts.get('1010')! : accounts.get('1020')!;
      const creditAccountId = accounts.get('4010')!;

      const payment = await tx.feePayment.create({
        data: {
          instituteId: req.user!.instituteId,
          branchId: student.branchId ?? req.user!.branchId ?? null,
          studentId: student.id,
          feePlanId: feePlanId ? String(feePlanId) : null,
          amount: decimalAmount,
          mode: paymentMode,
          status: 'COMPLETED',
          referenceNo: referenceNo ? String(referenceNo).trim() : null,
        },
      });

      const receiptNumber = `RCP-${new Date().getFullYear()}-${Date.now().toString().slice(-6)}`;
      const receipt = await tx.receipt.create({
        data: {
          instituteId: req.user!.instituteId,
          paymentId: payment.id,
          receiptNumber,
          issuedById: req.user!.userId,
          notes: notes ? String(notes).trim() : `Fee payment for ${student.studentCode}`,
        },
      });

      const entryNo = `JRN-${Date.now().toString().slice(-8)}`;
      const journalEntry = await tx.journalEntry.create({
        data: {
          instituteId: req.user!.instituteId,
          entryNo,
          memo: `Receipt ${receiptNumber} - ${student.fullName} (${student.studentCode})`,
          sourceType: 'FEE_PAYMENT',
          sourceId: payment.id,
          postedById: req.user!.userId,
          lines: {
            create: [
              { accountId: debitAccountId, debit: decimalAmount, credit: new Prisma.Decimal('0.00') },
              { accountId: creditAccountId, debit: new Prisma.Decimal('0.00'), credit: decimalAmount },
            ],
          },
        },
        include: { lines: true },
      });

      await tx.auditLog.create({
        data: {
          instituteId: req.user!.instituteId,
          actorUserId: req.user!.userId,
          action: 'FEE_PAYMENT_POSTED',
          entityType: 'Receipt',
          entityId: receipt.id,
        },
      });

      return { payment, receipt, journalEntry };
    });

    return res.status(201).json(result);
  }
);


feesRouter.post(
  '/payments/:id/reverse',
  requireRoles('SUPER_ADMIN', 'INSTITUTE_OWNER', 'INSTITUTE_ADMIN', 'ACCOUNTANT'),
  async (req: AuthRequest, res) => {
    const paymentId = String(req.params.id ?? '').trim();
    const reason = typeof req.body?.reason === 'string' && req.body.reason.trim()
      ? req.body.reason.trim()
      : 'Accounting reversal';

    if (!paymentId) {
      return res.status(400).json({ error: 'Payment id is required.' });
    }

    const existingPayment = await prisma.feePayment.findFirst({
      where: {
        id: paymentId,
        instituteId: req.user!.instituteId,
      },
      include: {
        receipt: true,
        student: { select: { id: true, studentCode: true, fullName: true } },
      },
    });

    if (!existingPayment) {
      return res.status(404).json({ error: 'Fee payment not found in this institute.' });
    }

    if (existingPayment.status === 'REVERSED' || existingPayment.status === 'REFUNDED') {
      return res.status(409).json({
        error: `Payment ${existingPayment.id} is already ${existingPayment.status.toLowerCase()}.`,
      });
    }

    const existingReversal = await prisma.journalEntry.findFirst({
      where: {
        instituteId: req.user!.instituteId,
        sourceType: 'FEE_PAYMENT_REVERSAL',
        sourceId: existingPayment.id,
      },
    });

    if (existingReversal) {
      return res.status(409).json({
        error: 'A reversal journal entry already exists for this payment.',
      });
    }

    try {
      const result = await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
        const originalEntry = await tx.journalEntry.findFirst({
          where: {
            instituteId: req.user!.instituteId,
            sourceType: 'FEE_PAYMENT',
            sourceId: existingPayment.id,
          },
          include: { lines: true },
        });

        if (!originalEntry || originalEntry.lines.length === 0) {
          throw new Error('ORIGINAL_JOURNAL_MISSING');
        }

        const nextStatus = /refund/i.test(reason) ? 'REFUNDED' : 'REVERSED';

        const updatedPayment = await tx.feePayment.update({
          where: { id: existingPayment.id },
          data: { status: nextStatus },
        });

        const reversalEntryNo = `REV-${Date.now().toString().slice(-8)}`;
        const receiptRef = existingPayment.receipt?.receiptNumber ?? existingPayment.id;

        const reversalJournalEntry = await tx.journalEntry.create({
          data: {
            instituteId: req.user!.instituteId,
            entryNo: reversalEntryNo,
            memo: `Reversal of ${receiptRef} (${existingPayment.student.studentCode}) — ${reason}`,
            sourceType: 'FEE_PAYMENT_REVERSAL',
            sourceId: existingPayment.id,
            postedById: req.user!.userId,
            lines: {
              create: originalEntry.lines.map((line) => ({
                accountId: line.accountId,
                debit: line.credit,
                credit: line.debit,
              })),
            },
          },
          include: { lines: true },
        });

        await tx.auditLog.create({
          data: {
            instituteId: req.user!.instituteId,
            actorUserId: req.user!.userId,
            action: 'FEE_PAYMENT_REVERSED',
            entityType: 'FeePayment',
            entityId: existingPayment.id,
          },
        });

        return {
          payment: updatedPayment,
          receipt: existingPayment.receipt,
          reversalJournalEntry,
        };
      });

      return res.status(201).json(result);
    } catch (err) {
      if (err instanceof Error && err.message === 'ORIGINAL_JOURNAL_MISSING') {
        return res.status(422).json({
          error: 'Cannot reverse payment: original balanced journal entry was not found.',
        });
      }
      throw err;
    }
  }
);
feesRouter.get('/receipts', async (req: AuthRequest, res) => {
  const receipts = await prisma.receipt.findMany({
    where: { instituteId: req.user!.instituteId },
    include: {
      payment: {
        include: { student: { select: { studentCode: true, fullName: true, standard: true } } },
      },
    },
    orderBy: { issuedAt: 'desc' },
    take: 100,
  });
  return res.json({ receipts });
});

feesRouter.get('/ledger/trial-balance', async (req: AuthRequest, res) => {
  const accounts = await prisma.ledgerAccount.findMany({
    where: { instituteId: req.user!.instituteId },
    include: { journalLines: { select: { debit: true, credit: true } } },
    orderBy: { code: 'asc' },
  });

  let totalDebit = 0;
  let totalCredit = 0;

  const rows = accounts.map((acc) => {
    const debit = acc.journalLines.reduce((sum, l) => sum + Number(l.debit), 0);
    const credit = acc.journalLines.reduce((sum, l) => sum + Number(l.credit), 0);
    totalDebit += debit;
    totalCredit += credit;
    return {
      code: acc.code,
      name: acc.name,
      type: acc.type,
      debit: Number(debit.toFixed(2)),
      credit: Number(credit.toFixed(2)),
      netBalance: Number((debit - credit).toFixed(2)),
    };
  });

  return res.json({
    balanced: Math.abs(totalDebit - totalCredit) < 0.01,
    totalDebit: Number(totalDebit.toFixed(2)),
    totalCredit: Number(totalCredit.toFixed(2)),
    accounts: rows,
  });
});