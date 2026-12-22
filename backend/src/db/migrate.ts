import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Pool } from 'pg';

const MIGRATIONS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'migrations');

/** Constant key for pg_advisory_lock so two processes never migrate at once. */
const MIGRATION_LOCK_KEY = 4_827_119;

export interface MigrateOptions {
  log?: (message: string) => void;
  dir?: string;
}

/**
 * Applies every pending `NNNN_name.sql` file in order, each inside its own
 * transaction, and records it in `schema_migrations`. Safe to run on every boot.
 */
export async function runMigrations(pool: Pool, options: MigrateOptions = {}): Promise<string[]> {
  const dir = options.dir ?? MIGRATIONS_DIR;
  const log = options.log ?? ((message: string) => console.log(message));

  const files = (await readdir(dir)).filter((file) => /^\d{4}_[a-z0-9_]+\.sql$/.test(file)).sort();

  const client = await pool.connect();
  try {
    await client.query('SELECT pg_advisory_lock($1)', [MIGRATION_LOCK_KEY]);
    try {
      await client.query(
        `CREATE TABLE IF NOT EXISTS schema_migrations (
           version text PRIMARY KEY,
           applied_at timestamptz NOT NULL DEFAULT now()
         )`,
      );
      const appliedResult = await client.query<{ version: string }>(
        'SELECT version FROM schema_migrations',
      );
      const applied = new Set(appliedResult.rows.map((row) => row.version));
      const ran: string[] = [];

      for (const file of files) {
        const version = file.replace(/\.sql$/, '');
        if (applied.has(version)) continue;

        const sql = await readFile(path.join(dir, file), 'utf8');
        await client.query('BEGIN');
        try {
          await client.query(sql);
          await client.query('INSERT INTO schema_migrations (version) VALUES ($1)', [version]);
          await client.query('COMMIT');
        } catch (error) {
          await client.query('ROLLBACK');
          const reason = error instanceof Error ? error.message : String(error);
          throw new Error(`Migration ${file} failed: ${reason}`, { cause: error });
        }
        ran.push(version);
        log(`Applied migration ${version}`);
      }

      return ran;
    } finally {
      await client.query('SELECT pg_advisory_unlock($1)', [MIGRATION_LOCK_KEY]);
    }
  } finally {
    client.release();
  }
}
