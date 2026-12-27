import { readFileSync, readdirSync, writeFileSync, renameSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildSync } from 'esbuild';

export const root = resolve(import.meta.dirname, '..');
export const output = resolve(root, 'preview.html');

function read(file) {
  return readFileSync(resolve(root, 'src', file), 'utf8');
}

function notices(account) {
  const dir = 'assets/fonts';
  const fonts = readdirSync(resolve(root, 'src', dir))
    .filter((name) => name.endsWith('.txt'))
    .sort()
    .map((name) => name + '\n' + read(dir + '/' + name));
  const packages = [
    'react',
    'react-dom',
    'scheduler',
    'react-router',
    'cookie',
    'set-cookie-parser',
    'lucide-react',
    'motion',
    'motion-dom',
    'motion-utils',
    'framer-motion',
    'tslib',
    'zustand',
    '@tanstack/query-core',
    '@tanstack/react-query',
    'react-hook-form',
    ...(account ? ['zod'] : []),
  ];
  const licenses = packages.map((name) => {
    const base = resolve(root, 'node_modules', name);
    const files = readdirSync(base)
      .filter((file) => /^(license(?:\.txt|\.md)?|copyrightnotice\.txt)$/i.test(file))
      .sort();
    if (!files.length) throw Error('Lisensi tidak ditemukan untuk ' + name);
    return [name, ...files.map((file) => readFileSync(resolve(base, file), 'utf8'))].join('\n');
  });
  const vendor = ['three', 'exifr'].map(
    (name) => name + '\n' + read('vendor/' + name + '-LICENSE.txt'),
  );
  return [...fonts, ...vendor, ...licenses]
    .join('\n\n')
    .replaceAll('\r\n', '\n')
    .replaceAll('--', '- -');
}

export function validateBrowserInputs(inputs) {
  for (const name of Object.keys(inputs)) {
    const file = name.replaceAll('\\', '/');
    if (
      file.indexOf('node_modules/', 'node_modules/'.length) === -1 &&
      /^node_modules\/(?:react|react-dom|scheduler|react-router|cookie|set-cookie-parser|zod|lucide-react|motion|motion-dom|motion-utils|framer-motion|tslib|zustand|@tanstack\/query-core|@tanstack\/react-query|react-hook-form)\/(?:[\w@-]+\/)*[\w-]+(?:\.[\w-]+)*\.(?:m?js|cjs)$/.test(
        file,
      )
    )
      continue;
    if (
      !file.startsWith('src/') ||
      /^src\/(server|database)\//i.test(file) ||
      /(^|\/)(?:\.env(?:\.[^/]*)?|node_modules|\.{1,2})(?:\/|$)/i.test(file)
    ) {
      throw new Error('Build browser hanya menerima modul klien dan aset dari src/. ' + file);
    }
  }
}

// Keep the client build independent of process.env, including variables set by the shell.
// `online` menyertakan adapter peta daring. Hanya server yang memakainya, bukan preview.html.
export function compile({ account = false, online = account } = {}) {
  const entry = account ? 'src/account/main.ts' : online ? 'src/main-online.js' : 'src/main.js';
  const { outputFiles, metafile } = buildSync({
    absWorkingDir: root,
    entryPoints: [entry, 'src/styles/main.css'],
    outdir: 'dist',
    bundle: true,
    platform: 'browser',
    format: 'iife',
    jsx: 'automatic',
    define: { 'process.env.NODE_ENV': '"production"' },
    charset: 'utf8',
    target: 'es2022',
    minify: true, // menjaga preview.html di bawah batas 26 MB
    write: false,
    metafile: true,
    loader: { '.woff2': 'dataurl', '.ttf': 'dataurl', '.png': 'dataurl', '.webp': 'dataurl' },
  });
  validateBrowserInputs(metafile.inputs);
  const script = outputFiles.find((file) => file.path.endsWith('.js')).text;
  const css = outputFiles.find((file) => file.path.endsWith('.css')).text;
  return composeHtml(account, script, css);
}
export function composeHtml(account, script, css) {
  // Preserve literal React strings without creating HTML tags or nonce targets.
  script = script.replace(/<(?=\/?script\b)/gi, '\\x3c');
  const shell = read('shell.html.in').replace(
    '<body>',
    account ? '<body data-storage="account" class="account-locked">' : '<body>',
  );
  if (!shell.includes('<!-- styles -->') || !shell.includes('<!-- script -->')) {
    throw new Error('Penanda CSS atau JavaScript tidak ditemukan.');
  }
  return shell
    .replace('<!-- styles -->', () => '<style>\n' + css + '\n</style>')
    .replace(
      '<!-- script -->',
      () => '<script>\n' + script + '\n</script>\n<!--\n' + notices(account) + '\n-->',
    );
}

export function writePreview() {
  const html = compile();
  // A failed compilation leaves the previous working preview intact.
  const temp = output + '.' + process.pid + '.tmp';
  writeFileSync(temp, html);
  renameSync(temp, output);
  console.log('preview.html diperbarui.');
  return html;
}
