import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import test from 'node:test';
import { root } from './compile.js';
import { temporaryDatabase } from './temporary-postgres.js';

// Run the actual API entry against an isolated cluster, without the user's .env,
// inherited credentials or pre-built preview.
test('Startup mode produksi dan penyajian HTML akun melalui Hapi', async (t) => {
  const db = await temporaryDatabase(t);
  const media = mkdtempSync(join(tmpdir(), 'jejak-smoke-media-'));
  let child;
  try {
    await db.migrate.latest();
    const probe = createServer().listen(0, '127.0.0.1');
    await once(probe, 'listening');
    const { port } = probe.address();
    await new Promise((resolve) => probe.close(resolve));
    const env = Object.fromEntries(
      Object.entries(process.env).filter(([key]) =>
        /^(path|systemroot|windir|temp|tmp|userprofile|home|pathext|comspec)$/i.test(key),
      ),
    );
    const url = 'http://127.0.0.1:' + port;
    child = spawn(process.execPath, ['scripts/api.js'], {
      cwd: root,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        ...env,
        NODE_ENV: 'production',
        JEJAK_NO_DOTENV: '1',
        JEJAK_API_PORT: String(port),
        DATABASE_URL: process.env.TEST_DATABASE_URL,
        DATABASE_SSL: 'false',
        JEJAK_MEDIA_DRIVER: 'local',
        JEJAK_MEDIA_DIR: media,
      },
    });
    child.stderr.resume();
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error('Startup API melewati batas waktu.')), 120000);
      child.once('error', (err) => {
        clearTimeout(timer);
        reject(err);
      });
      child.once('exit', () => {
        clearTimeout(timer);
        reject(Error('API berhenti sebelum siap.'));
      });
      let output = '';
      child.stdout.on('data', (chunk) => {
        output += chunk;
        if (output.includes(url)) {
          clearTimeout(timer);
          resolve();
        }
      });
    });
    const response = await fetch(url);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-security-policy'), /frame-ancestors 'none'/);
    assert.match(response.headers.get('content-type'), /text\/html/);
    const body = await response.text();
    assert.match(body, /data-storage="account"/);
    assert.doesNotMatch(body, /DATABASE_URL|TEST_DATABASE_URL|JEJAK_MEDIA_DIR|@vite\/client/);
    assert.equal(body.includes(process.env.TEST_DATABASE_URL), false);
    assert.equal((await fetch(url + '/api/v1/ready')).status, 200);
    assert.equal((await fetch(url + '/src/main.js')).status, 404);
  } finally {
    if (child && child.exitCode === null && child.signalCode === null) {
      const closed = once(child, 'exit');
      child.kill();
      await closed;
    }
    await db.destroy();
    assert.equal(dirname(media), tmpdir());
    assert.ok(basename(media).startsWith('jejak-smoke-media-'));
    rmSync(media, { recursive: true, force: true, maxRetries: 3 });
  }
});
