import { describe, expect, it } from 'vitest';
import { studentAssignmentStatus } from './progress.js';

const DUE = new Date('2026-12-22T10:00:00.000Z');

describe('studentAssignmentStatus', () => {
  it('returns pending or overdue from the closed flag, not a separate clock', () => {
    expect(studentAssignmentStatus(null, DUE, false)).toBe('pending');
    expect(studentAssignmentStatus(null, DUE, true)).toBe('overdue');
  });

  it('derives confirmation timeliness from the stored confirmation and due date', () => {
    const before = new Date('2026-12-22T09:59:59.000Z');
    const after = new Date('2026-12-22T10:00:01.000Z');
    expect(studentAssignmentStatus(before, DUE, false)).toBe('confirmed');
    expect(studentAssignmentStatus(before, DUE, true)).toBe('confirmed');
    expect(studentAssignmentStatus(after, DUE, false)).toBe('confirmed_late');
    expect(studentAssignmentStatus(after, DUE, true)).toBe('confirmed_late');
  });
});
