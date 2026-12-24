import { readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSync } from 'esbuild';

const root = resolve(import.meta.dirname, '..');

// Paket, versi, berkas masukan dan lisensi disebut satu per satu. Berkas lain ditolak.
export const vendors = [
  {
    name: 'three',
    version: '0.188.0',
    entry: 'scripts/vendor/three.js',
    output: 'src/vendor/three.js',
    license: 'src/vendor/three-LICENSE.txt',
    files: ['build/three.module.js', 'build/three.core.js'],
  },
  {
    name: 'exifr',
    version: '7.1.3',
    entry: 'scripts/vendor/exif.js',
    output: 'src/vendor/exifr.js',
    license: 'src/vendor/exifr-LICENSE.txt',
    files: ['dist/lite.esm.mjs'],
  },
];

// `base` and `real` are injectable so tests can cover symlinks without touching the disk.
export function validateVendorInputs(inputs, vendor, { base = root, real = realpathSync } = {}) {
  const allowed = new Set([
    resolve(base, vendor.entry),
    ...vendor.files.map((file) => resolve(base, 'node_modules', vendor.name, file)),
  ]);
  for (const name of inputs) {
    const path = resolve(base, name);
    if (!allowed.has(path) || real(path) !== path)
      throw new Error('Masukan vendor tidak diizinkan: ' + relative(base, path));
  }
}

function checkVersion({ name, version }) {
  const read = (path) => JSON.parse(readFileSync(resolve(root, path), 'utf8'));
  const locked = read('package-lock.json').packages['node_modules/' + name];
  const installed = read('node_modules/' + name + '/package.json').version;
  if (
    read('package.json').devDependencies[name] !== version ||
    locked?.version !== version ||
    !locked.integrity ||
    installed !== version
  )
    throw new Error(`Versi ${name} harus ${version} di package.json, lockfile dan node_modules.`);
}

export function bundleVendor(vendor) {
  checkVersion(vendor);
  const { outputFiles, metafile } = buildSync({
    absWorkingDir: root,
    entryPoints: [vendor.entry],
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    charset: 'utf8',
    minify: true,
    legalComments: 'none',
    write: false,
    metafile: true,
    outdir: 'dist',
  });
  validateVendorInputs(Object.keys(metafile.inputs), vendor, { real: realPath });
  return (
    `// ${vendor.name} ${vendor.version}, lisensi MIT. Dibuat oleh npm run vendor. Jangan disunting.\n` +
    outputFiles[0].text
  );
}

// Tolerate a project folder that is itself reached through a link, never one inside it.
function realPath(path) {
  return resolve(root, relative(realpathSync(root), realpathSync(path)));
}

const text = (path) => readFileSync(path, 'utf8').replaceAll('\r\n', '\n');

export function vendorFiles(vendor) {
  const license = realPath(resolve(root, 'node_modules', vendor.name, 'LICENSE'));
  return { [vendor.output]: bundleVendor(vendor), [vendor.license]: text(license) };
}

export function checkVendors() {
  for (const vendor of vendors)
    for (const [file, expected] of Object.entries(vendorFiles(vendor)))
      if (text(resolve(root, file)) !== expected)
        throw new Error(file + ' berbeda dari paket yang dikunci. Jalankan npm run vendor.');
}

if (
  process.argv[1] &&
  realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))
) {
  if (process.argv.includes('--check')) {
    checkVendors();
    console.log('Vendor sesuai dengan paket yang dikunci.');
  } else {
    for (const vendor of vendors)
      for (const [file, body] of Object.entries(vendorFiles(vendor))) {
        const path = resolve(root, file);
        writeFileSync(path + '.tmp', body);
        renameSync(path + '.tmp', path);
        console.log(file + ' ' + Buffer.byteLength(body) + ' byte');
      }
  }
}
