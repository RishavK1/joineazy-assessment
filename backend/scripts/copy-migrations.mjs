import { cpSync, existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = path.join(root, 'src', 'db', 'migrations');
const target = path.join(root, 'dist', 'db', 'migrations');

if (!existsSync(source)) {
  console.error('Migration source directory is missing:', source);
  process.exit(1);
}

mkdirSync(target, { recursive: true });
cpSync(source, target, { recursive: true });
console.log('Copied migrations to dist/db/migrations');
