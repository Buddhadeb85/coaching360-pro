export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL?.replace(/\/+$/, '') || 'http://localhost:4000/api/v1';

export type PaymentMode = 'CASH' | 'UPI' | 'CARD' | 'BANK_TRANSFER' | 'CHEQUE';

export interface StudentSummary {
  id: string;
  studentCode: string;
  fullName: string;
  standard?: string | null;
  phone?: string | null;
}

export interface FeePlan {
  id: string;
  name: string;
  courseId?: string | null;
  totalAmount: string | number;
  installments: number;
  dueDate?: string | null;
  course?: { code: string; name: string; standard: string } | null;
}

export interface ReceiptRow {
  id: string;
  receiptNumber: string;
  issuedAt: string;
  notes?: string | null;
  payment: {
    id: string;
    amount: string | number;
    mode: PaymentMode;
    referenceNo?: string | null;
    paidAt: string;
    status?: 'PAID' | 'PENDING' | 'FAILED' | 'REVERSED' | 'REFUNDED' | string;
    student: { studentCode: string; fullName: string; standard: string };
  };
}

export interface TrialBalanceAccount {
  code: string;
  name: string;
  type: 'ASSET' | 'LIABILITY' | 'EQUITY' | 'REVENUE' | 'EXPENSE';
  debit: number;
  credit: number;
  netBalance: number;
}

export interface JournalLineRow {
  id: string;
  debit: string | number;
  credit: string | number;
  account: { code: string; name: string; type: string };
}

export interface JournalEntryRow {
  id: string;
  entryNo: string;
  memo: string;
  sourceType: "FEE_PAYMENT" | "FEE_PAYMENT_REVERSAL" | string;
  sourceId: string;
  createdAt: string;
  lines: JournalLineRow[];
}

export interface TrialBalanceResponse {
  balanced: boolean;
  totalDebit: number;
  totalCredit: number;
  accounts: TrialBalanceAccount[];
}

function authHeaders(token: string): HeadersInit {
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

export async function fetchStudents(token: string, search = ''): Promise<StudentSummary[]> {
  const qs = search.trim() ? `?q=${encodeURIComponent(search.trim())}` : '';
  const res = await fetch(`${API_BASE_URL}/students${qs}`, { headers: authHeaders(token) });
  if (res.status === 404) return [];
  if (!res.ok) throw new Error(`Failed to load students (HTTP ${res.status})`);
  const data = await res.json();
  const list = Array.isArray(data) ? data : data.students ?? data.items ?? [];
  return list.map((s: Record<string, unknown>) => ({
    id: String(s.id ?? ''),
    studentCode: String(s.studentCode ?? s.code ?? ''),
    fullName: String(s.fullName ?? s.name ?? 'Unnamed Student'),
    standard: (s.standard as string | null | undefined) ?? null,
    phone: (s.phone as string | null | undefined) ?? null,
  }));
}

export async function fetchFeePlans(token: string): Promise<FeePlan[]> {
  const res = await fetch(`${API_BASE_URL}/fees/plans`, { headers: authHeaders(token) });
  if (!res.ok) throw new Error(`Failed to load fee plans (HTTP ${res.status})`);
  const data = await res.json();
  return data.plans ?? [];
}

export async function createFeePlan(
  token: string,
  payload: { name: string; totalAmount: number; installments: number; courseId?: string }
): Promise<FeePlan> {
  const res = await fetch(`${API_BASE_URL}/fees/plans`, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `Failed to create fee plan (HTTP ${res.status})`);
  return data.plan;
}

export async function recordFeePayment(
  token: string,
  payload: {
    studentId: string;
    feePlanId?: string;
    amount: number;
    mode: PaymentMode;
    referenceNo?: string;
    notes?: string;
  }
) {
  const res = await fetch(`${API_BASE_URL}/fees/payments`, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `Payment failed (HTTP ${res.status})`);
  return data;
}

export async function fetchReceipts(token: string): Promise<ReceiptRow[]> {
  const res = await fetch(`${API_BASE_URL}/fees/receipts`, { headers: authHeaders(token) });
  if (!res.ok) throw new Error(`Failed to load receipts (HTTP ${res.status})`);
  const data = await res.json();
  return data.receipts ?? [];
}

export async function fetchTrialBalance(token: string): Promise<TrialBalanceResponse> {
  const res = await fetch(`${API_BASE_URL}/fees/ledger/trial-balance`, { headers: authHeaders(token) });
  if (!res.ok) throw new Error(`Failed to load trial balance (HTTP ${res.status})`);
  return res.json();
}
export async function reverseFeePayment(
  token: string,
  paymentId: string,
  reason: string
) {
  const res = await fetch(`${API_BASE_URL}/fees/payments/${encodeURIComponent(paymentId)}/reverse`, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({ reason }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `Reversal failed (HTTP ${res.status})`);
  return data;
}
export async function fetchJournalEntries(
  token: string,
  sourceType?: "FEE_PAYMENT" | "FEE_PAYMENT_REVERSAL"
): Promise<JournalEntryRow[]> {
  const qs = sourceType ? `?sourceType=${encodeURIComponent(sourceType)}` : "";
  const res = await fetch(`${API_BASE_URL}/fees/ledger/journals${qs}`, {
    headers: authHeaders(token),
  });
  if (res.status === 404) return [];
  if (!res.ok) throw new Error(`Failed to load journal entries (HTTP ${res.status})`);
  const data = await res.json();
  return data.entries ?? data.journals ?? [];
}
