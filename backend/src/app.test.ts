import type { Pool } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { createTestContext, testConfig, type TestContext } from './test/helpers.js';

describe('application shell', () => {
  let ctx: TestContext;

  beforeAll(() => {
    ctx = createTestContext();
  });

  afterAll(async () => {
    await ctx.close();
  });

  it('reports healthy when the database answers', async () => {
    const response = await request(ctx.app).get('/api/v1/health');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ok', db: 'up' });
    expect(response.headers['content-type']).toMatch(/application\/json/);
    expect(response.headers['x-request-id']).toMatch(/[0-9a-f-]{36}/);
    expect(response.headers['x-powered-by']).toBeUndefined();
  });

  it('echoes a safe client request id and replaces unsafe ones', async () => {
    const supplied = await request(ctx.app)
      .get('/api/v1/health')
      .set('X-Request-Id', 'client-req-12345678');
    expect(supplied.headers['x-request-id']).toBe('client-req-12345678');

    const unsafe = await request(ctx.app)
      .get('/api/v1/health')
      .set('X-Request-Id', '<script>alert(1)</script>');
    expect(unsafe.headers['x-request-id']).not.toBe('<script>alert(1)</script>');
    expect(unsafe.headers['x-request-id']).toMatch(/[0-9a-f-]{36}/);
  });

  it('returns the JSON error envelope for unknown API routes', async () => {
    const response = await request(ctx.app).get('/api/v1/does-not-exist');

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      error: { code: 'NOT_FOUND', message: 'This API route does not exist.' },
    });
  });

  it('returns 400 for malformed JSON bodies', async () => {
    const response = await request(ctx.app)
      .post('/api/v1/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email": ');

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('BAD_REQUEST');
  });

  it('returns 413 for bodies over the 100kb limit', async () => {
    const response = await request(ctx.app)
      .post('/api/v1/auth/login')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ email: 'a@b.test', password: 'x'.repeat(110 * 1024) }));

    expect(response.status).toBe(413);
    expect(response.body.error.code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('reports degraded when the database does not answer', async () => {
    const brokenPool = {
      query: async () => {
        throw new Error('connection refused');
      },
    } as unknown as Pool;
    const app = createApp({ pool: brokenPool, config: testConfig() });

    const response = await request(app).get('/api/v1/health');

    expect(response.status).toBe(503);
    expect(response.body).toEqual({ status: 'degraded', db: 'down' });
  });

  it('allows configured CORS origins and withholds the header for others', async () => {
    const allowed = await request(ctx.app)
      .get('/api/v1/health')
      .set('Origin', 'http://localhost:5173');
    expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:5173');

    const blocked = await request(ctx.app)
      .get('/api/v1/health')
      .set('Origin', 'https://evil.example');
    expect(blocked.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('sets baseline security headers', async () => {
    const response = await request(ctx.app).get('/api/v1/health');
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['x-frame-options']).toBe('SAMEORIGIN');
  });
});
