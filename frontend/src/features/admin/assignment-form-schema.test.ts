import { describe, expect, it } from 'vitest';
import { buildSchema } from './AssignmentFormPage';

const schema = buildSchema({ editing: false, originalDueMs: null });
const validValues = {
  title: 'Index analysis report',
  description: 'Explain the query plan.',
  dueDate: '2099-12-22T22:00',
  onedriveLink: 'https://1drv.ms/example',
  targetType: 'all' as const,
  groupIds: [],
};

function errorFor(result: ReturnType<typeof schema.safeParse>, field: string) {
  if (result.success) return null;
  return result.error.issues.find((issue) => issue.path[0] === field)?.message ?? null;
}

describe('Assignment form schema', () => {
  it('measures the description limit after trimming', () => {
    const padded = `  ${'D'.repeat(2000)}  `;
    expect(schema.safeParse({ ...validValues, description: padded }).success).toBe(true);

    const tooLong = schema.safeParse({ ...validValues, description: 'D'.repeat(2001) });
    expect(errorFor(tooLong, 'description')).toBe(
      'Keep the description to 2000 characters or fewer.',
    );
  });

  it('folds control characters like the server when checking the title', () => {
    const tooShort = schema.safeParse({ ...validValues, title: 'A\u0000' });
    expect(errorFor(tooShort, 'title')).toBe('Use 3 to 120 characters for the title.');
  });
});
