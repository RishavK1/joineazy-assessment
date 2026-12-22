import { describe, expect, it } from 'vitest';
import { groupNameSchema } from './StudentGroup';

describe('Group name schema', () => {
  it('folds control characters like the server before checking the length', () => {
    expect(groupNameSchema.safeParse({ name: 'A\u0000' }).success).toBe(false);
    expect(groupNameSchema.safeParse({ name: 'Atlas\u0000team' }).success).toBe(true);
  });
});
