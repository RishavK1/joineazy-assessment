export type GroupRollStatus = 'complete' | 'in_progress' | 'not_started' | 'none';
export type StudentAssignmentStatus = 'confirmed' | 'confirmed_late' | 'pending' | 'overdue';
export type Timeliness = 'on_time' | 'late';
export type AssignmentState = 'active' | 'closed';

/** Whole-number completion percentage, 0 when nobody is eligible. */
export function completionPct(confirmed: number, expected: number): number {
  if (expected <= 0) return 0;
  return Math.round((confirmed / expected) * 100);
}

export function groupRollStatus(confirmed: number, expected: number): GroupRollStatus {
  if (expected <= 0) return 'none';
  if (confirmed >= expected) return 'complete';
  if (confirmed > 0) return 'in_progress';
  return 'not_started';
}

export function timelinessOf(
  confirmedAt: Date | null | undefined,
  dueDate: Date,
): Timeliness | null {
  if (!confirmedAt) return null;
  return confirmedAt.getTime() > dueDate.getTime() ? 'late' : 'on_time';
}

export function studentAssignmentStatus(
  confirmedAt: Date | null | undefined,
  dueDate: Date,
  isClosed: boolean,
): StudentAssignmentStatus {
  if (confirmedAt) {
    return confirmedAt.getTime() > dueDate.getTime() ? 'confirmed_late' : 'confirmed';
  }
  return isClosed ? 'overdue' : 'pending';
}

/** Maps a Date to an ISO string; null and undefined stay null. */
export function isoOrNull(value: Date | null | undefined): string | null {
  return value ? value.toISOString() : null;
}
