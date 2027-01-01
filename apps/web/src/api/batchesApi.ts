import { API_BASE_URL } from './feesApi';

export interface BatchConflict {
  batchId: string;
  batchCode: string;
  batchName: string;
  reason: 'ROOM_CONFLICT' | 'FACULTY_CONFLICT';
  detail: string;
}

export interface BatchRow {
  id: string;
  code: string;
  name: string;
  standard: string;
  days: string[];
  startTime: string;
  endTime: string;
  room?: string | null;
  facultyName?: string | null;
  capacity: number;
  enrolledCount: number;
  seatsRemaining: number;
}

function authHeaders(token: string): HeadersInit {
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

export async function fetchBatches(token: string): Promise<BatchRow[]> {
  const res = await fetch(`${API_BASE_URL}/batches`, { headers: authHeaders(token) });
  if (res.status === 404) return [];
  if (!res.ok) throw new Error(`Failed to load batches (HTTP ${res.status})`);
  const data = await res.json();
  return data.batches ?? [];
}

export async function checkBatchConflict(
  token: string,
  payload: {
    days: string[];
    startTime: string;
    endTime: string;
    room?: string;
    facultyName?: string;
  }
): Promise<{ hasConflict: boolean; conflicts: BatchConflict[] }> {
  const res = await fetch(`${API_BASE_URL}/batches/check-conflict`, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `Conflict check failed (HTTP ${res.status})`);
  return data;
}

export async function createBatch(
  token: string,
  payload: {
    code: string;
    name: string;
    standard: string;
    days: string[];
    startTime: string;
    endTime: string;
    room?: string;
    facultyName?: string;
    capacity: number;
  }
): Promise<BatchRow> {
  const res = await fetch(`${API_BASE_URL}/batches`, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    const details = Array.isArray(data.conflicts)
      ? ` — ${data.conflicts.map((c: BatchConflict) => c.detail).join('; ')}`
      : '';
    throw new Error((data.error || `Failed to create batch (HTTP ${res.status})`) + details);
  }
  return data.batch;
}

export async function enrollStudentInBatch(token: string, batchId: string, studentId: string) {
  const res = await fetch(`${API_BASE_URL}/batches/${encodeURIComponent(batchId)}/enroll`, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({ studentId }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `Enrollment failed (HTTP ${res.status})`);
  return data.enrollment;
}