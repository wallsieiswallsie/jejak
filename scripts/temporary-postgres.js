import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Never use DATABASE_URL or an existing PostgreSQL instance in this test.
export async function temporaryDatabase(t) {
  Object.assign(process.env, {
    NODE_ENV: 'test',
    DATABASE_URL: '',
    TEST_DATABASE_URL: await startCluster(t),
    DATABASE_SSL: 'false',
    DATABASE_POOL_MIN: '0',
    DATABASE_POOL_MAX: '4',
  });
  const { default: db } = await import('../src/database/index.js');
  return db;
}

async function startCluster(t) {
  const root = mkdtempSync(join(tmpdir(), 'jejak-pg-'));
  const data = join(root, 'data');
  const password = randomBytes(24).toString('hex');
  const pwfile = join(root, 'password');
  writeFileSync(pwfile, password, { mode: 0o600 });
  const run = (cmd, args) =>
    execFileSync(cmd, args, {
      windowsHide: true,
      timeout: cmd === 'initdb' && process.platform === 'win32' ? 120000 : 45000,
      stdio: ['ignore', 'ignore', 'inherit'],
    });
  let started = false;
  t.after(() => {
    if (started) run('pg_ctl', ['-D', data, '-m', 'fast', '-w', 'stop']);
    rmSync(root, { recursive: true, force: true });
  });
  t.diagnostic('Menyiapkan PostgreSQL sementara');
  run('initdb', [
    '-D',
    data,
    '-U',
    'jejak',
    '-A',
    'scram-sha-256',
    '--pwfile',
    pwfile,
    '--no-locale',
    '-E',
    'UTF8',
    '--no-sync',
  ]);
  const probe = createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const { port } = probe.address();
  probe.close();
  run('pg_ctl', [
    '-D',
    data,
    '-l',
    join(root, 'postgres.log'),
    '-o',
    `-h 127.0.0.1 -p ${port} -F`,
    '-w',
    'start',
  ]);
  started = true;
  return `postgresql://jejak:${password}@127.0.0.1:${port}/postgres`;
}
