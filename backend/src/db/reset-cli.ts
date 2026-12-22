import 'dotenv/config';
import { loadConfig } from '../config/env.js';
import { runMigrations } from './migrate.js';
import { createPool } from './pool.js';

/**
 * Drops every table and re-runs migrations on an empty schema. Intended for
 * local development only; refuses to run in production unless explicitly forced.
 */
async function main(): Promise<void> {
  const config = loadConfig();
  if (config.nodeEnv === 'production' && process.env.ALLOW_PRODUCTION_RESET !== 'true') {
    throw new Error(
      'Refusing to reset the database while NODE_ENV=production. Set ALLOW_PRODUCTION_RESET=true only if you are certain.',
    );
  }

  const pool = createPool({
    databaseUrl: config.databaseUrl,
    databaseSsl: config.databaseSsl,
    max: 2,
  });
  try {
    await pool.query('DROP SCHEMA public CASCADE');
    await pool.query('CREATE SCHEMA public');
    const applied = await runMigrations(pool, { log: () => undefined });
    console.log(
      `Database reset. Applied ${applied.length} migration(s). Run npm run db:seed to add demo data.`,
    );
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
