import { describe, expect, it } from 'vitest';
import { loadConfig } from './env.js';

const baseEnv = {
  DATABASE_URL: 'postgresql://user:pass@localhost:5432/jass_dev',
  JWT_SECRET: 's'.repeat(32),
};

describe('loadConfig', () => {
  it('applies documented defaults for a minimal environment', () => {
    const config = loadConfig(baseEnv);

    expect(config.nodeEnv).toBe('development');
    expect(config.port).toBe(4000);
    expect(config.databaseSsl).toBe(false);
    expect(config.jwtExpiresIn).toBe('7d');
    expect(config.bcryptRounds).toBe(10);
    expect(config.corsOrigins).toEqual(['http://localhost:5173']);
    expect(config.rateLimitDisabled).toBe(false);
    expect(config.trustProxy).toBe(0);
    expect(config.logRequests).toBe(true);
    expect(config.seedAdminEmail).toBe('professor@college.test');
  });

  it('names DATABASE_URL when it is missing', () => {
    expect(() => loadConfig({ JWT_SECRET: baseEnv.JWT_SECRET })).toThrow(/DATABASE_URL/);
  });

  it('rejects a database URL that is not postgres', () => {
    expect(() =>
      loadConfig({ ...baseEnv, DATABASE_URL: 'mysql://user:pass@localhost:3306/db' }),
    ).toThrow(/DATABASE_URL/);
  });

  it('rejects a JWT_SECRET shorter than 32 characters and names the variable', () => {
    expect(() => loadConfig({ ...baseEnv, JWT_SECRET: 'too-short' })).toThrow(/JWT_SECRET/);
  });

  it('parses lists, booleans and numbers, and drops empty list entries', () => {
    const config = loadConfig({
      ...baseEnv,
      NODE_ENV: 'production',
      PORT: '8080',
      DATABASE_SSL: 'true',
      CORS_ORIGINS: 'https://app.example.com, http://localhost:8080 ,',
      RATE_LIMIT_DISABLED: 'true',
      TRUST_PROXY: '1',
      LOG_REQUESTS: 'false',
      BCRYPT_ROUNDS: '12',
      JWT_EXPIRES_IN: '12h',
    });

    expect(config.nodeEnv).toBe('production');
    expect(config.port).toBe(8080);
    expect(config.databaseSsl).toBe(true);
    expect(config.corsOrigins).toEqual(['https://app.example.com', 'http://localhost:8080']);
    expect(config.rateLimitDisabled).toBe(true);
    expect(config.trustProxy).toBe(1);
    expect(config.logRequests).toBe(false);
    expect(config.bcryptRounds).toBe(12);
    expect(config.jwtExpiresIn).toBe('12h');
  });

  it.each([
    ['PORT', { PORT: 'not-a-number' }, /PORT/],
    ['PORT range', { PORT: '70000' }, /PORT/],
    ['DATABASE_SSL', { DATABASE_SSL: 'maybe' }, /DATABASE_SSL/],
    ['BCRYPT_ROUNDS below 4', { BCRYPT_ROUNDS: '3' }, /BCRYPT_ROUNDS/],
    ['BCRYPT_ROUNDS above 15', { BCRYPT_ROUNDS: '16' }, /BCRYPT_ROUNDS/],
    ['JWT_EXPIRES_IN format', { JWT_EXPIRES_IN: 'forever' }, /JWT_EXPIRES_IN/],
    ['CORS_ORIGINS entry', { CORS_ORIGINS: 'not-a-url' }, /CORS_ORIGINS/],
    ['NODE_ENV', { NODE_ENV: 'staging' }, /NODE_ENV/],
  ])('rejects invalid %s', (_label, override, pattern) => {
    expect(() => loadConfig({ ...baseEnv, ...override })).toThrow(pattern);
  });

  it('never prints secret values in the error message', () => {
    const secret = 'super-secret-value-that-must-not-leak';
    let message = '';
    try {
      loadConfig({ ...baseEnv, JWT_SECRET: 'short', DATABASE_SSL: secret });
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).not.toContain(secret);
  });
});
