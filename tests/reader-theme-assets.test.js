import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { buildSync } from 'esbuild';
import { inPolygon } from '../src/reader/theme-geometry.js';
import sharp from 'sharp';
import { compile, root } from '../scripts/compile.js';

test('Kelima tema baca menyertakan semua WebP satu kali dalam HTML mandiri', async () => {
  const html = compile();
  const folder = resolve(root, 'src/assets/reader-themes');
  const layers = {
    'rain-cafe': ['droplet', 'steam'],
    'morning-coast': ['foam', 'palm-shadow', 'sea', 'wet-sand'],
    'sunset-train': ['far-landscape', 'foreground-grass', 'near-fields'],
    'firefly-camp': ['fern'],
    'analog-archive': ['blind-shadow', 'dust'],
  };

  const limits = {
    'base.webp': [2560, 1440, 650000],
    'far-landscape.webp': [2400, 1029, 260000],
    'near-fields.webp': [2400, 1029, 420000],
    'foreground-grass.webp': [2400, 400, 160000],
    'sea.webp': [1024, 2048, 260000],
    'foam.webp': [1024, 2048, 260000],
    'wet-sand.webp': [1024, 2048, 120000],
    'blind-shadow.webp': [1600, 900, 90000],
  };
  assert.ok(Buffer.byteLength(html) <= 26000000);
  const thumbs = resolve(root, 'src/assets/reader-theme-thumbs');
  const expected = ['garden', ...Object.keys(layers)].map((id) => id + '.webp').sort();
  assert.deepEqual(readdirSync(thumbs).sort(), expected);
  for (const file of expected) {
    const data = readFileSync(resolve(thumbs, file));
    const { format, width, height } = await sharp(data).metadata();
    assert.deepEqual([format, width, height], ['webp', 320, 180]);
    assert.ok(data.length <= 14000, file);
    const url = 'data:image/webp;base64,' + data.toString('base64');
    assert.ok(html.includes(url), file);
    assert.equal(html.indexOf(url), html.lastIndexOf(url), file);
  }
  let total = 0;
  for (const [theme, names] of Object.entries(layers)) {
    const files = ['base', ...names].map((name) => name + '.webp');
    assert.deepEqual(readdirSync(resolve(folder, theme)).sort(), files, theme);
    for (const file of files) {
      const path = resolve(folder, theme, file);
      const data = readFileSync(path);
      total += data.length;
      const { format, hasAlpha, width, height } = await sharp(data).metadata();
      if (limits[file]) {
        const [w, h, bytes] = limits[file];
        assert.deepEqual([width, height], [w, h], path);
        assert.ok(data.length <= bytes, path);
      }
      assert.equal(format, 'webp', path);
      assert.equal(hasAlpha, file !== 'base.webp' && file !== 'far-landscape.webp', path);
      const url = 'data:image/webp;base64,' + data.toString('base64');
      const start = html.indexOf(url);
      assert.ok(start >= 0, path);
      assert.equal(html.indexOf(url, start + url.length), -1, path);
    }
  }

  assert.ok(total <= 4800000);
});
test('Kelima lampu berada di dalam kaca foto kafe', async () => {
  const { outputFiles } = buildSync({
    entryPoints: [resolve(root, 'src/reader/theme-assets.js')],
    bundle: true,
    format: 'esm',
    write: false,
    loader: { '.webp': 'empty' },
  });
  const { readerThemes } = await import(
    'data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64')
  );
  const { base, droplet } = readerThemes['rain-cafe'].assets;
  assert.equal(base.lights.length, 5);
  for (const light of base.lights) assert.ok(inPolygon(droplet.polygon, light));
});
