export interface StudentIdentityCandidate {
  id: string;
  fullName: string;
  phone?: string;
  dob?: Date | string | null;
  deletedAt?: Date | string | null;
  parent?: { phone?: string | null } | null;
}

export function normalizePhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  return digits.length === 12 && digits.startsWith("91") ? digits.slice(2) : digits;
}

export function normalizeName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

export function toUtcDayKey(dob?: Date | string | null): string {
  if (!dob) return "";
  const d = dob instanceof Date ? dob : new Date(dob);
  if (Number.isNaN(d.getTime())) return "";
  return d.toISOString().slice(0, 10);
}

export function activeStudentWhere(instituteId: string) {
  return { instituteId, deletedAt: null };
}

export function findDuplicateStudent<T extends StudentIdentityCandidate>(
  candidates: T[],
  target: { fullName: string; phone: string; dob?: Date | string | null }
): T | undefined {
  const targetPhone = normalizePhone(target.phone);
  const targetName = normalizeName(target.fullName);
  const targetDay = toUtcDayKey(target.dob);

  return candidates.find((row) => {
    if (row.deletedAt) return false;
    const candidatePhone = row.phone ?? row.parent?.phone ?? "";
    const sameNameAndPhone =
      normalizePhone(candidatePhone) === targetPhone &&
      normalizeName(row.fullName) === targetName;

    if (!sameNameAndPhone) return false;

    const rowDay = toUtcDayKey(row.dob);
    return targetDay && rowDay ? rowDay === targetDay : true;
  });
}

export async function assertNoDuplicateStudent(
  tx: {
    student: {
      findMany: (args: any) => Promise<StudentIdentityCandidate[]>;
    };
  },
  input: { instituteId: string; fullName: string; phone: string; dob?: Date | string | null }
): Promise<void> {
  const day = toUtcDayKey(input.dob);
  const candidates = await tx.student.findMany({
    where: { instituteId: input.instituteId, deletedAt: null },
    select: {
      id: true,
      fullName: true,
      deletedAt: true,
      parent: { select: { phone: true } },
    },
  });

  const match = findDuplicateStudent(candidates, input);
  if (match) {
    const err = new Error("Duplicate student detected for phone and name") as Error & {
      statusCode?: number;
      code?: string;
      existingStudentId?: string;
      dobDay?: string;
    };
    err.statusCode = 409;
    err.code = "DUPLICATE_STUDENT";
    err.existingStudentId = match.id;
    if (day) err.dobDay = day;
    throw err;
  }
}
