import * as fs from 'fs';
import * as path from 'path';

const envTestPath = path.resolve(__dirname, '../../../.env.test');
if (fs.existsSync(envTestPath)) {
  const lines = fs.readFileSync(envTestPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim().replace(/^['"]|['"]$/g, '');
    process.env[key] = val;
  }
}

process.env.NODE_ENV = 'test';
process.env.TENANT_CONNECTION_LIMIT = process.env.TENANT_CONNECTION_LIMIT || '2';
process.env.TENANT_CLIENT_CACHE_MAX = process.env.TENANT_CLIENT_CACHE_MAX || '10';

if (!process.env.DATABASE_URL || /\/nirvagam_db(\?|$)/.test(process.env.DATABASE_URL)) {
  throw new Error(
    `TEST ISOLATION GUARD: Jest refused to run against real database (${process.env.DATABASE_URL}). Configure backend/.env.test with a dedicated test database.`,
  );
}
