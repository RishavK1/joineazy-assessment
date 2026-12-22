import 'dotenv/config';
import { createServer } from 'node:http';
import { createApp } from './app.js';
import { loadConfig } from './config/env.js';
import { runMigrations } from './db/migrate.js';
import { createPool } from './db/pool.js';

async function main(): Promise<void> {
  const config = loadConfig();
  const pool = createPool({
    databaseUrl: config.databaseUrl,
    databaseSsl: config.databaseSsl,
  });

  try {
    await pool.query('SELECT 1');
  } catch (error) {
    await pool.end();
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`Could not connect to PostgreSQL: ${reason}`, { cause: error });
  }

  // Pending migrations are applied before the first request, inside an advisory lock.
  await runMigrations(pool, { log: (message) => console.log(message) });

  const app = createApp({ pool, config });
  const server = createServer(app);
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(config.port, () => {
      server.off('error', reject);
      resolve();
    });
  });
  console.log(`JASS API listening on http://localhost:${config.port} (${config.nodeEnv})`);

  let shuttingDown = false;
  const shutdown = (signal: NodeJS.Signals): void => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`${signal} received. Closing the server.`);

    const force = setTimeout(() => {
      console.error('Shutdown took too long. Exiting.');
      process.exit(1);
    }, 10_000);
    force.unref();

    server.close((error) => {
      void (async () => {
        try {
          await pool.end();
        } catch {
          // The pool is already unusable; nothing left to release.
        }
        if (error) {
          console.error('Server close error:', error.message);
          process.exitCode = 1;
        }
        process.exit(process.exitCode ?? 0);
      })();
    });
  };

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
