import { createPool } from '../db/pool.js';
import { runMigrations } from '../db/migrate.js';
import { loadTestEnv, testDatabaseSsl, testDatabaseUrl } from './env.js';

export default async function globalSetup(): Promise<void> {
  loadTestEnv();
  const pool = createPool({ databaseUrl: testDatabaseUrl(), databaseSsl: testDatabaseSsl() });
  try {
    await runMigrations(pool, { log: () => undefined });
  } finally {
    await pool.end();
  }
}
