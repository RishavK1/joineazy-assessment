import path from 'node:path';
import { config as loadDotenv } from 'dotenv';

let loaded = false;

export function loadTestEnv(): void {
  if (loaded) return;
  loadDotenv({ path: path.resolve(process.cwd(), '.env.test'), override: false, quiet: true });
  process.env.NODE_ENV = 'test';
  process.env.JWT_SECRET ??= 'test-secret-for-jass-tests-only-0123456789';
  process.env.BCRYPT_ROUNDS = '4';
  process.env.RATE_LIMIT_DISABLED = 'true';
  process.env.LOG_REQUESTS = 'false';
  loaded = true;
}

export function testDatabaseUrl(): string {
  loadTestEnv();
  const url = process.env.TEST_DATABASE_URL;
  if (!url) {
    throw new Error(
      'TEST_DATABASE_URL is not set. Copy backend/.env.test.example to backend/.env.test and point it at a disposable *_test database.',
    );
  }
  const databaseName = new URL(url).pathname.replace(/^\//, '');
  if (!databaseName.endsWith('_test')) {
    throw new Error(
      `Refusing to run tests against database "${databaseName}". The database name must end with _test.`,
    );
  }
  return url;
}

export function testDatabaseSsl(): boolean {
  return process.env.TEST_DATABASE_SSL === 'true';
}
