import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import test from 'node:test';
import { Script } from 'node:vm';
import { compile, root, validateBrowserInputs } from '../scripts/compile.js';

test('Shader lokal boleh masuk, modul Node dan konfigurasi tetap di luar HTML', () => {
  const client = { 'src/reader/coast-shaders.js': {}, 'src/main.js': {} };
  assert.doesNotThrow(() =>
    validateBrowserInputs({
      ...client,
      'node_modules/react/cjs/react.production.js': {},
      'node_modules/react-dom/client.js': {},
      'node_modules/zustand/esm/vanilla.mjs': {},
      'node_modules/@tanstack/query-core/build/modern/query.js': {},
      'node_modules/@tanstack/react-query/build/modern/useQuery.js': {},
      'node_modules/react-hook-form/dist/index.esm.mjs': {},
    }),
  );
  for (const path of [
    'src/server/api.js',
    'src/database/knexfile.js',
    'src\\server\\archive.js',
    'src/reader/../database/index.js',
    'src/.env',
    'src/reader/.env.local',
    '.env',
    'node_modules/three/build/three.module.js',
    'src/node_modules/dotenv/index.js',
    'scripts/dev.js',
    'node_modules/react/../dotenv/index.js',
    'node_modules/react/.env.js',
    'node_modules/react/node_modules/dotenv/index.js',
    'node_modules/dotenv/index.js',
    'node_modules/@tanstack/dotenv/index.js',
    'node_modules/@evil/react/index.js',
    'node_modules/@tanstack/query-core/../../dotenv/index.js',
    'node_modules/react-hook-form/node_modules/pg/index.js',
  ]) {
    assert.throws(() => validateBrowserInputs({ ...client, [path]: {} }), /modul klien/, path);
  }
});

test('HTML mandiri memuat semua aset tanpa menyertakan konfigurasi Node', (t) => {
  const marker = randomUUID();
  const name = 'JEJAK_TEST_' + marker.replaceAll('-', '');
  process.env[name] = marker;
  t.after(() => {
    delete process.env[name];
  });
  const html = compile();
  assert.ok(!html.includes(marker));
  for (const dependency of [
    'react',
    'react-dom',
    'react-router',
    'motion',
    'lucide-react',
    'zustand',
    '@tanstack/query-core',
    '@tanstack/react-query',
    'react-hook-form',
  ]) {
    const dir = resolve(root, 'node_modules', dependency);
    const license = readdirSync(dir).find((name) => /^license(\.md)?$/i.test(name));
    assert.ok(license);
    assert.ok(
      html.includes(
        readFileSync(resolve(dir, license), 'utf8')
          .replaceAll('\r\n', '\n')
          .replaceAll('--', '- -'),
      ),
      dependency,
    );
  }
  assert.ok(!html.includes('process.env'));
  assert.ok(!html.includes('import.meta.env'));
  assert.ok(!html.includes('DATABASE_URL'));
  assert.ok(!html.includes('JEJAK_API_PORT'));
  assert.ok(!html.includes('JEJAK_API_ORIGIN'));
  assert.ok(!html.includes('JEJAK_MEDIA_'));
  assert.ok(!html.includes('JEJAK_S3_'));
  assert.ok(!html.includes('@aws-sdk'));
  assert.ok(!html.includes('jejak_session'));
  assert.ok(!html.includes('/api/v1/'));
  assert.ok(!html.includes('data-storage="postgres"'));
  assert.ok(!html.includes('<!-- view:'));
  assert.ok(!/<script\b[^>]*\bsrc=|<link\b[^>]*stylesheet/i.test(html));
  const styles = html.split('<style>')[1].split('</style>')[0];
  assert.ok(!styles.includes('@import'));
  const assets = [...styles.matchAll(/url\(\s*["']?([^"')]+)/g)].map((match) => match[1]);
  assert.ok(assets.every((url) => url.startsWith('data:')));
  const sample = readFileSync(resolve(root, 'src/assets/travel-samples.webp')).toString('base64');
  assert.equal(assets.filter((url) => url === 'data:image/webp;base64,' + sample).length, 1);
  const fonts = readdirSync(resolve(root, 'src/assets/fonts')).filter((file) =>
    file.endsWith('.woff2'),
  );
  assert.equal(assets.filter((url) => url.includes('woff2')).length, fonts.length);
  const code = html.split('<script>')[1].split('</script>')[0];
  assert.doesNotThrow(() => new Script(code));
});

test('Modul aplikasi dapat diimpor tanpa siklus ketergantungan', () => {
  const visited = new Set();
  const pending = new Set();
  function visit(path) {
    assert.ok(!pending.has(path), 'Siklus impor pada ' + path);
    if (visited.has(path)) return;
    pending.add(path);
    const code = readFileSync(path, 'utf8');
    const local = createRequire(path);
    const imports = /\b(?:from\s+|import\s+|(?:import|require)\s*\(\s*)['"](\.[^'"]+)['"]/g;
    for (const [, dependency] of code.matchAll(imports)) {
      visit(local.resolve(dependency));
    }
    pending.delete(path);
    visited.add(path);
  }
  visit(resolve(root, 'src/main.js'));
  assert.ok(visited.size > 1);
  for (const folder of ['src', 'scripts', 'tests']) {
    const directory = resolve(root, folder);
    for (const file of readdirSync(directory, { recursive: true })) {
      if (/\.(?:[cm]?js|tsx?)$/.test(file)) visit(resolve(directory, file));
    }
  }
});
