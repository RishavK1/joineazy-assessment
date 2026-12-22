import 'dotenv/config';
import { loadConfig } from '../config/env.js';
import { runMigrations } from './migrate.js';
import { createPool } from './pool.js';

async function main(): Promise<void> {
  const config = loadConfig();
  const pool = createPool({
    databaseUrl: config.databaseUrl,
    databaseSsl: config.databaseSsl,
    max: 2,
  });
  try {
    const applied = await runMigrations(pool);
    console.log(
      applied.length === 0
        ? 'Database is already up to date.'
        : `Applied ${applied.length} migration(s).`,
    );
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
