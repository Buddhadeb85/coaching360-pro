import { API_BASE_URL } from "./feesApi";

export type AttendanceStatus = "PRESENT" | "ABSENT" | "LATE" | "EXCUSED";

export interface BatchSummary {
  id: string;
  name: string;
  maxCapacity: number;
  enrolledCount: number;
  course?: { code: string; name: string };
}

export interface RosterRow {
  studentId: string;
  fullName: string;
  admissionNo: string | null;
  status: AttendanceStatus;
  remarks: string;
  recordId: string | null;
}

function authHeaders(token: string) {
  return {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  };
}

export async function fetchBatchesForAttendance(token: string): Promise<BatchSummary[]> {
  const res = await fetch(`${API_BASE_URL}/batches`, { headers: authHeaders(token) });
  if (!res.ok) throw new Error(`Failed to load batches (HTTP ${res.status})`);
  const data = await res.json();
  return data.batches ?? [];
}

export async function fetchAttendanceRoster(
  token: string,
  batchId: string,
  date: string
): Promise<RosterRow[]> {
  const qs = `?batchId=${encodeURIComponent(batchId)}&date=${encodeURIComponent(date)}`;
  const res = await fetch(`${API_BASE_URL}/attendance/roster${qs}`, { headers: authHeaders(token) });
  if (!res.ok) throw new Error(`Failed to load attendance roster (HTTP ${res.status})`);
  const data = await res.json();
  return data.roster ?? [];
}

export async function saveBulkAttendance(
  token: string,
  payload: {
    batchId: string;
    date: string;
    entries: Array<{ studentId: string; status: AttendanceStatus; remarks: string }>;
  }
): Promise<{ savedCount: number }> {
  const res = await fetch(`${API_BASE_URL}/attendance/bulk`, {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `Failed to save attendance (HTTP ${res.status})`);
  return data;
}

export interface AttendanceSummaryStudent {
  studentId: string;
  PRESENT: number;
  ABSENT: number;
  LATE: number;
  EXCUSED: number;
  total: number;
  attendancePct: number;
}

export interface AttendanceSummaryResponse {
  scope: {
    instituteId: string;
    role: string;
    restricted: boolean;
    batchId: string | null;
    studentId: string | null;
    from: string | null;
    to: string | null;
  };
  overall: {
    PRESENT: number;
    ABSENT: number;
    LATE: number;
    EXCUSED: number;
    total: number;
    attendancePct: number;
  };
  students: AttendanceSummaryStudent[];
}

export async function fetchAttendanceSummary(
  token: string,
  params: { batchId?: string; studentId?: string; from?: string; to?: string }
): Promise<AttendanceSummaryResponse> {
  const qs = new URLSearchParams();
  if (params.batchId) qs.set("batchId", params.batchId);
  if (params.studentId) qs.set("studentId", params.studentId);
  if (params.from) qs.set("from", params.from);
  if (params.to) qs.set("to", params.to);
  const query = qs.toString() ? `?${qs.toString()}` : "";
  const res = await fetch(`${API_BASE_URL}/attendance/summary${query}`, {
    headers: authHeaders(token),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `Failed to load attendance summary (HTTP ${res.status})`);
  return data;
}
