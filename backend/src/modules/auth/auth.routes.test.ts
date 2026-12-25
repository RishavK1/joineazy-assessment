import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  auth,
  createProfessor,
  createStudent,
  createTestContext,
  truncateAll,
  type TestContext,
} from '../../test/helpers.js';

function base64url(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

describe('auth routes', () => {
  let ctx: TestContext;

  beforeAll(() => {
    ctx = createTestContext();
  });

  beforeEach(async () => {
    await truncateAll(ctx.pool);
  });

  afterAll(async () => {
    await ctx.close();
  });

  const validRegistration = () => ({
    fullName: 'Ananya Sharma',
    email: 'ananya.sharma@college.test',
    studentCode: '2023UCS1042',
    password: 'CorrectHorse9',
  });

  describe('POST /api/v1/auth/register', () => {
    it('creates a student, returns a token and never returns the password', async () => {
      const response = await request(ctx.app)
        .post('/api/v1/auth/register')
        .send(validRegistration());

      expect(response.status).toBe(201);
      expect(typeof response.body.token).toBe('string');
      expect(response.body.user).toMatchObject({
        fullName: 'Ananya Sharma',
        email: 'ananya.sharma@college.test',
        studentCode: '2023UCS1042',
        role: 'student',
      });
      expect(typeof response.body.user.id).toBe('string');
      expect(typeof response.body.user.createdAt).toBe('string');
      expect(JSON.stringify(response.body)).not.toContain('CorrectHorse9');
      expect(JSON.stringify(response.body)).not.toContain('passwordHash');

      const stored = await ctx.pool.query<{ password_hash: string; role: string }>(
        'SELECT password_hash, role FROM users WHERE id = $1',
        [response.body.user.id],
      );
      expect(stored.rows[0]!.role).toBe('student');
      expect(stored.rows[0]!.password_hash).toMatch(/^\$2[aby]\$/);
      expect(stored.rows[0]!.password_hash).not.toContain('CorrectHorse9');

      const me = await request(ctx.app).get('/api/v1/auth/me').set(auth(response.body.token));
      expect(me.status).toBe(200);
      expect(me.body.user.email).toBe('ananya.sharma@college.test');
    });

    it('normalises name whitespace, email case and student code case', async () => {
      const response = await request(ctx.app).post('/api/v1/auth/register').send({
        fullName: '  Ananya   Sharma  ',
        email: '  Ananya.Sharma@College.TEST ',
        studentCode: ' 2023ucs1042 ',
        password: 'CorrectHorse9',
      });

      expect(response.status).toBe(201);
      expect(response.body.user.fullName).toBe('Ananya Sharma');
      expect(response.body.user.email).toBe('ananya.sharma@college.test');
      expect(response.body.user.studentCode).toBe('2023UCS1042');
    });

    it('A1: rejects a duplicate email that differs only by case or whitespace', async () => {
      await request(ctx.app).post('/api/v1/auth/register').send(validRegistration());

      const duplicate = await request(ctx.app)
        .post('/api/v1/auth/register')
        .send({
          ...validRegistration(),
          email: '  ANANYA.SHARMA@college.test ',
          studentCode: '2023UCS1999',
        });

      expect(duplicate.status).toBe(409);
      expect(duplicate.body.error.code).toBe('EMAIL_TAKEN');
      expect(duplicate.body.error.fields).toEqual({
        email: 'An account with this email already exists.',
      });
    });

    it('A2: rejects a student code that differs only by case', async () => {
      await request(ctx.app).post('/api/v1/auth/register').send(validRegistration());

      const duplicate = await request(ctx.app)
        .post('/api/v1/auth/register')
        .send({
          ...validRegistration(),
          email: 'someone.else@college.test',
          studentCode: '2023ucs1042',
        });

      expect(duplicate.status).toBe(409);
      expect(duplicate.body.error.code).toBe('STUDENT_CODE_TAKEN');
      expect(duplicate.body.error.fields).toMatchObject({ studentCode: expect.any(String) });
    });

    it('A3: strips a forged role and any unknown fields, always creating a student', async () => {
      const response = await request(ctx.app)
        .post('/api/v1/auth/register')
        .send({ ...validRegistration(), role: 'professor', isAdmin: true, id: 'forged' });

      expect(response.status).toBe(201);
      expect(response.body.user.role).toBe('student');

      const stored = await ctx.pool.query<{ role: string }>('SELECT role FROM users');
      expect(stored.rows).toEqual([{ role: 'student' }]);
    });

    it('A4: maps a concurrent duplicate registration to 409 instead of 500', async () => {
      const payload = validRegistration();
      const responses = await Promise.all([
        request(ctx.app).post('/api/v1/auth/register').send(payload),
        request(ctx.app).post('/api/v1/auth/register').send(payload),
      ]);

      const statuses = responses.map((response) => response.status).sort();
      expect(statuses).toEqual([201, 409]);
      const conflict = responses.find((response) => response.status === 409)!;
      expect(conflict.body.error.code).toBe('EMAIL_TAKEN');

      const count = await ctx.pool.query<{ count: number }>(
        'SELECT count(*)::int AS count FROM users',
      );
      expect(count.rows[0]!.count).toBe(1);
    });

    it.each([
      ['missing full name', { fullName: undefined }, 'fullName', 'Enter your full name.'],
      [
        'one character name',
        { fullName: 'A' },
        'fullName',
        'Enter your full name using 2 to 80 characters.',
      ],
      [
        'name without letters',
        { fullName: '12345' },
        'fullName',
        'Enter your full name using 2 to 80 characters.',
      ],
      [
        'name over 80 characters',
        { fullName: 'A'.repeat(81) },
        'fullName',
        'Enter your full name using 2 to 80 characters.',
      ],
      ['invalid email', { email: 'not-an-email' }, 'email', 'Enter a valid email address.'],
      ['missing email', { email: undefined }, 'email', 'Enter your email address.'],
      [
        'student code too short',
        { studentCode: 'ab' },
        'studentCode',
        'Use 3 to 20 letters, numbers, hyphens or underscores for the student ID.',
      ],
      [
        'student code with symbols',
        { studentCode: '2023 UCS@1' },
        'studentCode',
        'Use 3 to 20 letters, numbers, hyphens or underscores for the student ID.',
      ],
      [
        'student code over 20 characters',
        { studentCode: 'A'.repeat(21) },
        'studentCode',
        'Use 3 to 20 letters, numbers, hyphens or underscores for the student ID.',
      ],
      [
        'A9: password of 7 characters',
        { password: '1234567' },
        'password',
        'Use at least 8 characters for your password.',
      ],
      [
        'A9: password over 72 UTF-8 bytes',
        { password: 'a'.repeat(73) },
        'password',
        'Use 72 bytes or fewer for your password.',
      ],
      [
        'A9: multibyte password over 72 UTF-8 bytes',
        { password: '🔐'.repeat(19) },
        'password',
        'Use 72 bytes or fewer for your password.',
      ],
      ['password of only spaces', { password: '        ' }, 'password', 'Enter a password.'],
      ['missing password', { password: undefined }, 'password', 'Enter a password.'],
    ])('rejects %s with a field error', async (_label, override, field, message) => {
      const response = await request(ctx.app)
        .post('/api/v1/auth/register')
        .send({ ...validRegistration(), ...override });

      expect(response.status).toBe(422);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
      expect(response.body.error.fields[field]).toBe(message);
    });

    it('A9: accepts a 12 character password with unicode and spaces', async () => {
      const response = await request(ctx.app)
        .post('/api/v1/auth/register')
        .send({ ...validRegistration(), password: 'namaste 2026' });

      expect(response.status).toBe(201);

      const login = await request(ctx.app)
        .post('/api/v1/auth/login')
        .send({ email: 'ananya.sharma@college.test', password: 'namaste 2026' });
      expect(login.status).toBe(200);
    });

    it('A9: accepts a password of exactly 72 UTF-8 bytes and rejects 73 bytes', async () => {
      const exact = `${'🔐'.repeat(17)}abcd`;
      expect(Buffer.byteLength(exact, 'utf8')).toBe(72);

      const accepted = await request(ctx.app)
        .post('/api/v1/auth/register')
        .send({ ...validRegistration(), password: exact });
      expect(accepted.status).toBe(201);

      const login = await request(ctx.app)
        .post('/api/v1/auth/login')
        .send({ email: 'ananya.sharma@college.test', password: exact });
      expect(login.status).toBe(200);

      const over = `${'🔐'.repeat(18)}a`;
      expect(Buffer.byteLength(over, 'utf8')).toBe(73);
      const rejected = await request(ctx.app)
        .post('/api/v1/auth/register')
        .send({
          ...validRegistration(),
          email: 'second.student@college.test',
          studentCode: '2023UCS1043',
          password: over,
        });
      expect(rejected.status).toBe(422);
      expect(rejected.body.error.fields.password).toBe('Use 72 bytes or fewer for your password.');
    });

    it('reports every invalid field at once', async () => {
      const response = await request(ctx.app)
        .post('/api/v1/auth/register')
        .send({ fullName: 'A', email: 'nope', studentCode: 'x', password: 'short' });

      expect(response.status).toBe(422);
      expect(Object.keys(response.body.error.fields).sort()).toEqual([
        'email',
        'fullName',
        'password',
        'studentCode',
      ]);
      expect(response.body.error.message).toBe('Check the highlighted fields.');
    });
  });

  describe('POST /api/v1/auth/login', () => {
    it('signs in with normalised email and returns role for professors', async () => {
      const admin = await createProfessor(ctx.pool, {
        email: 'professor@college.test',
        password: 'DemoProf!2026',
      });

      const response = await request(ctx.app)
        .post('/api/v1/auth/login')
        .send({ email: '  PROFESSOR@college.test ', password: 'DemoProf!2026' });

      expect(response.status).toBe(200);
      expect(response.body.user).toMatchObject({
        id: admin.id,
        role: 'professor',
        studentCode: null,
      });
      expect(typeof response.body.token).toBe('string');
    });

    it('A5: gives identical generic responses for a wrong password and an unknown email', async () => {
      await createStudent(ctx.pool, {
        email: 'known@college.test',
        password: 'CorrectHorse9',
      });

      const wrongPassword = await request(ctx.app)
        .post('/api/v1/auth/login')
        .send({ email: 'known@college.test', password: 'WrongHorse9' });
      const unknownEmail = await request(ctx.app)
        .post('/api/v1/auth/login')
        .send({ email: 'nobody@college.test', password: 'CorrectHorse9' });

      expect(wrongPassword.status).toBe(401);
      expect(unknownEmail.status).toBe(401);
      expect(wrongPassword.body).toEqual({
        error: { code: 'INVALID_CREDENTIALS', message: 'Email or password is incorrect.' },
      });
      expect(unknownEmail.body).toEqual(wrongPassword.body);
    });

    it('rejects malformed login input with 422', async () => {
      const response = await request(ctx.app)
        .post('/api/v1/auth/login')
        .send({ email: 'nope', password: '' });

      expect(response.status).toBe(422);
      expect(response.body.error.fields).toMatchObject({
        email: 'Enter a valid email address.',
        password: 'Enter your password.',
      });
    });
  });

  describe('GET /api/v1/auth/me and token handling', () => {
    it('A6: rejects missing, malformed, expired, wrong-secret and alg-none tokens', async () => {
      const student = await createStudent(ctx.pool);
      const now = Math.floor(Date.now() / 1000);
      const expired = jwt.sign(
        { role: 'student', exp: now - 60, sub: student.id },
        ctx.config.jwtSecret,
      );
      const wrongSecret = jwt.sign({ role: 'student', sub: student.id }, 'x'.repeat(40));
      const unsigned = `${base64url({ alg: 'none', typ: 'JWT' })}.${base64url({ role: 'student', sub: student.id })}.`;

      const responses = await Promise.all([
        request(ctx.app).get('/api/v1/auth/me'),
        request(ctx.app).get('/api/v1/auth/me').set(auth('not-a-jwt')),
        request(ctx.app).get('/api/v1/auth/me').set(auth(expired)),
        request(ctx.app).get('/api/v1/auth/me').set(auth(wrongSecret)),
        request(ctx.app).get('/api/v1/auth/me').set(auth(unsigned)),
        request(ctx.app).get('/api/v1/auth/me').set('Authorization', 'Basic abc'),
      ]);

      for (const response of responses) {
        expect(response.status).toBe(401);
        expect(response.body.error.code).toBe('UNAUTHORIZED');
      }
      expect(responses[2]!.body.error.message).toBe('Your session has expired. Sign in again.');
    });

    it('A7: rejects a valid token whose user no longer exists', async () => {
      const student = await createStudent(ctx.pool);
      await ctx.pool.query('DELETE FROM users WHERE id = $1', [student.id]);

      const response = await request(ctx.app).get('/api/v1/auth/me').set(auth(student.token));

      expect(response.status).toBe(401);
      expect(response.body.error.message).toBe('Your session has expired. Sign in again.');
    });

    it('uses the database role, not the token role claim', async () => {
      const student = await createStudent(ctx.pool);
      const spoofed = jwt.sign({ role: 'professor' }, ctx.config.jwtSecret, {
        subject: student.id,
        expiresIn: '1h',
      });

      const response = await request(ctx.app).get('/api/v1/auth/me').set(auth(spoofed));

      expect(response.status).toBe(200);
      expect(response.body.user.role).toBe('student');
    });

    it('returns the full user shape from /me', async () => {
      const student = await createStudent(ctx.pool, {
        fullName: 'Rohan Verma',
        email: 'rohan@college.test',
        studentCode: '2023UCS2001',
      });

      const response = await request(ctx.app).get('/api/v1/auth/me').set(auth(student.token));

      expect(response.status).toBe(200);
      expect(response.body.user).toEqual({
        id: student.id,
        fullName: 'Rohan Verma',
        email: 'rohan@college.test',
        studentCode: '2023UCS2001',
        role: 'student',
        createdAt: expect.any(String),
      });
    });
  });

  describe('rate limiting', () => {
    it('A8: blocks repeated login attempts with 429 and the error envelope', async () => {
      const limited = createTestContext({ rateLimitDisabled: false });
      try {
        const statuses: number[] = [];
        let lastBody: unknown;
        for (let attempt = 0; attempt < 21; attempt += 1) {
          const response = await request(limited.app)
            .post('/api/v1/auth/login')
            .send({ email: 'nobody@college.test', password: 'CorrectHorse9' });
          statuses.push(response.status);
          lastBody = response.body;
        }
        expect(statuses.slice(0, 20).every((status) => status === 401)).toBe(true);
        expect(statuses[20]).toBe(429);
        expect(lastBody).toEqual({
          error: { code: 'RATE_LIMITED', message: 'Too many attempts. Try again in a minute.' },
        });
      } finally {
        await limited.close();
      }
    });
  });
});
