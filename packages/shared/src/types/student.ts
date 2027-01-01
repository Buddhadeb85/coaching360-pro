export interface StudentSummary {
  id: string;
  studentCode: string;
  fullName: string;
  standard: string;
  status: string;
  parentName?: string | null;
  parentPhone?: string | null;
}

export interface EnquiryPayload {
  branchId?: string;
  studentName: string;
  parentName: string;
  phone: string;
  email?: string;
  courseInterest: string;
  standard: string;
  source?: string;
  notes?: string;
  nextFollowUpAt?: string;
}