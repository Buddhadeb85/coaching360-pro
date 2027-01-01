export type UserRole =
  | 'SUPER_ADMIN'
  | 'INSTITUTE_OWNER'
  | 'INSTITUTE_ADMIN'
  | 'BRANCH_MANAGER'
  | 'ACCOUNTANT'
  | 'RECEPTIONIST'
  | 'TEACHER'
  | 'STUDENT'
  | 'PARENT';

export interface AuthTokenPayload {
  userId: string;
  instituteId: string;
  branchId?: string | null;
  role: UserRole;
}

export interface LoginResponse {
  token: string;
  user: {
    id: string;
    fullName: string;
    email: string;
    role: UserRole;
    instituteId: string;
    branchId?: string | null;
  };
}