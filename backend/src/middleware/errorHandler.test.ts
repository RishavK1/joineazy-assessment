import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { AppError } from '../lib/errors.js';
import { errorHandler } from './errorHandler.js';

function appWith(error: unknown): express.Express {
  const app = express();
  app.get('/fail', () => {
    throw error;
  });
  app.use(errorHandler({ logErrors: false }));
  return app;
}

describe('errorHandler', () => {
  it('serialises AppError with fields and details', async () => {
    const app = appWith(
      new AppError(409, 'ALREADY_CONFIRMED', 'This assignment is already confirmed.', undefined, {
        confirmedAt: '2026-12-21T10:00:00.000Z',
      }),
    );

    const response = await request(app).get('/fail');

    expect(response.status).toBe(409);
    expect(response.body).toEqual({
      error: {
        code: 'ALREADY_CONFIRMED',
        message: 'This assignment is already confirmed.',
        details: { confirmedAt: '2026-12-21T10:00:00.000Z' },
      },
    });
  });

  it('serialises validation errors with field messages', async () => {
    const app = appWith(AppError.validation({ email: 'Enter a valid email address.' }));
    const response = await request(app).get('/fail');

    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.fields).toEqual({ email: 'Enter a valid email address.' });
  });

  it('hides internal error details behind a generic 500', async () => {
    const app = appWith(new Error('sensitive database detail: password=abc'));
    const response = await request(app).get('/fail');

    expect(response.status).toBe(500);
    expect(response.body).toEqual({
      error: { code: 'INTERNAL', message: 'Something went wrong on our side. Try again.' },
    });
    expect(JSON.stringify(response.body)).not.toContain('sensitive');
  });
});
