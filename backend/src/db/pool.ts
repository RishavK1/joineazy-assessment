import { Pool } from 'pg';

export interface PoolOptions {
  databaseUrl: string;
  databaseSsl: boolean;
  max?: number;
}

/**
 * Creates the single pg Pool used by the API. Pool errors on idle clients are
 * logged rather than thrown, because an idle client can drop after a network
 * blip without the process being unhealthy.
 */
export function createPool(options: PoolOptions): Pool {
  const pool = new Pool({
    connectionString: options.databaseUrl,
    ssl: options.databaseSsl ? { rejectUnauthorized: true } : undefined,
    max: options.max ?? 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    application_name: 'jass-api',
  });

  pool.on('error', (error) => {
    console.error('[db] idle client error:', error.message);
  });

  return pool;
}
