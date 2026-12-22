export type NodeEnv = 'development' | 'test' | 'production';

export interface AppConfig {
  nodeEnv: NodeEnv;
  port: number;
  databaseUrl: string;
  databaseSsl: boolean;
  jwtSecret: string;
  jwtExpiresIn: string;
  bcryptRounds: number;
  corsOrigins: string[];
  trustProxy: number;
  logRequests: boolean;
  rateLimitDisabled: boolean;
  seedAdminName: string;
  seedAdminEmail: string;
  seedAdminPassword: string;
  seedDemoPassword: string;
}

type EnvSource = Record<string, string | undefined>;

const NODE_ENVS: readonly NodeEnv[] = ['development', 'test', 'production'];
const JWT_EXPIRES_PATTERN = /^([1-9]\d*)([smhd])$/;

function invalid(variable: string, rule: string): never {
  throw new Error(`Invalid environment configuration: ${variable} ${rule}`);
}

function readRaw(source: EnvSource, variable: string): string | undefined {
  const value = source[variable];
  if (value === undefined) return undefined;
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
}

function readString(source: EnvSource, variable: string, fallback: string): string {
  return readRaw(source, variable) ?? fallback;
}

function readInteger(
  source: EnvSource,
  variable: string,
  options: { fallback: number; min: number; max: number },
): number {
  const raw = readRaw(source, variable);
  if (raw === undefined) return options.fallback;
  if (!/^-?\d+$/.test(raw)) invalid(variable, 'must be a whole number.');
  const parsed = Number.parseInt(raw, 10);
  if (parsed < options.min) invalid(variable, `must be at least ${options.min}.`);
  if (parsed > options.max) invalid(variable, `must be at most ${options.max}.`);
  return parsed;
}

function readBoolean(source: EnvSource, variable: string, fallback: boolean): boolean {
  const raw = readRaw(source, variable);
  if (raw === undefined) return fallback;
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  return invalid(variable, 'must be either true or false.');
}

function readNodeEnv(source: EnvSource): NodeEnv {
  const raw = readString(source, 'NODE_ENV', 'development');
  if (!NODE_ENVS.includes(raw as NodeEnv)) {
    invalid('NODE_ENV', 'must be one of development, test or production.');
  }
  return raw as NodeEnv;
}

function readDatabaseUrl(source: EnvSource): string {
  const raw = readRaw(source, 'DATABASE_URL');
  if (raw === undefined) invalid('DATABASE_URL', 'is required and was not set.');
  if (!/^postgres(ql)?:\/\//.test(raw)) {
    invalid('DATABASE_URL', 'must be a postgres:// or postgresql:// connection string.');
  }
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    invalid('DATABASE_URL', 'must be a valid connection URL.');
  }
  if (!parsed.hostname) invalid('DATABASE_URL', 'must include a database host.');
  if (parsed.pathname.length <= 1) invalid('DATABASE_URL', 'must include a database name.');
  return raw;
}

function readJwtSecret(source: EnvSource): string {
  const raw = readRaw(source, 'JWT_SECRET');
  if (raw === undefined) invalid('JWT_SECRET', 'is required and was not set.');
  if (raw.length < 32) invalid('JWT_SECRET', 'must be at least 32 characters long.');
  return raw;
}

function readJwtExpiresIn(source: EnvSource): string {
  const raw = readString(source, 'JWT_EXPIRES_IN', '7d');
  if (!JWT_EXPIRES_PATTERN.test(raw)) {
    invalid('JWT_EXPIRES_IN', 'must be a number followed by s, m, h or d (for example 7d).');
  }
  return raw;
}

function readCorsOrigins(source: EnvSource): string[] {
  const raw = readRaw(source, 'CORS_ORIGINS');
  if (raw === undefined) return ['http://localhost:5173'];
  const entries = raw
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
  if (entries.length === 0) invalid('CORS_ORIGINS', 'must list at least one origin.');
  const origins: string[] = [];
  for (const entry of entries) {
    let parsed: URL;
    try {
      parsed = new URL(entry);
    } catch {
      invalid('CORS_ORIGINS', 'entries must be full origins such as https://app.example.com.');
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      invalid('CORS_ORIGINS', 'entries must use http or https.');
    }
    if (parsed.origin === 'null' || entry !== parsed.origin) {
      invalid('CORS_ORIGINS', 'entries must be origins without a path, query or trailing slash.');
    }
    origins.push(entry);
  }
  return origins;
}

/**
 * Reads and validates the process environment. Throws on the first problem and
 * always names the offending variable without echoing its value, so secrets can
 * never leak into boot logs.
 */
export function loadConfig(source: EnvSource = process.env): AppConfig {
  const nodeEnv = readNodeEnv(source);
  return {
    nodeEnv,
    port: readInteger(source, 'PORT', { fallback: 4000, min: 1, max: 65535 }),
    databaseUrl: readDatabaseUrl(source),
    databaseSsl: readBoolean(source, 'DATABASE_SSL', false),
    jwtSecret: readJwtSecret(source),
    jwtExpiresIn: readJwtExpiresIn(source),
    bcryptRounds: readInteger(source, 'BCRYPT_ROUNDS', { fallback: 10, min: 4, max: 15 }),
    corsOrigins: readCorsOrigins(source),
    trustProxy: readInteger(source, 'TRUST_PROXY', { fallback: 0, min: 0, max: 10 }),
    logRequests: readBoolean(source, 'LOG_REQUESTS', nodeEnv !== 'test'),
    rateLimitDisabled: readBoolean(source, 'RATE_LIMIT_DISABLED', false),
    seedAdminName: readString(source, 'SEED_ADMIN_NAME', 'Dr. Meera Krishnan'),
    seedAdminEmail: readString(source, 'SEED_ADMIN_EMAIL', 'professor@college.test').toLowerCase(),
    seedAdminPassword: readString(source, 'SEED_ADMIN_PASSWORD', 'DemoProf!2026'),
    seedDemoPassword: readString(source, 'SEED_DEMO_PASSWORD', 'DemoStudent!2026'),
  };
}
