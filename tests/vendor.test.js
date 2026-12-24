import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import test from 'node:test';
import { root, validateBrowserInputs } from '../scripts/compile.js';
import { checkVendors, validateVendorInputs, vendors } from '../scripts/vendor.js';

test('Pustaka vendor sama dengan hasil versi terkunci dan lisensinya ikut', () => {
  assert.doesNotThrow(checkVendors);
});

test('Vendor hanya membaca berkas yang disebut, tanpa .env, traversal atau symlink', () => {
  const [three] = vendors;
  const good = ['scripts/vendor/three.js', 'node_modules/three/build/three.core.js'];
  const same = { real: (path) => path };
  assert.doesNotThrow(() => validateVendorInputs(good, three, same));
  for (const bad of [
    '.env',
    '../rahasia.js',
    'node_modules/three/build/three.webgpu.js',
    'node_modules/three/build/../../pg/lib/index.js',
    'node_modules/exifr/dist/lite.esm.mjs',
    'src/database/index.js',
  ])
    assert.throws(() => validateVendorInputs([bad], three, same), /tidak diizinkan/);
  const linked = { real: () => resolve(root, 'di-tempat-lain.js') };
  assert.throws(() => validateVendorInputs(good, three, linked), /tidak diizinkan/);
});

test('Entry browser tetap tidak dapat mengimpor paket npm secara langsung', () => {
  assert.doesNotThrow(() => validateBrowserInputs({ 'src/vendor/three.js': {} }));
  assert.throws(() => validateBrowserInputs({ 'node_modules/three/build/three.module.js': {} }));
});
