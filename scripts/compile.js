import { readFileSync, readdirSync, writeFileSync, renameSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildSync } from 'esbuild';

export const root = resolve(import.meta.dirname, '..');
export const output = resolve(root, 'preview.html');

function read(file) {
  return readFileSync(resolve(root, 'src', file), 'utf8');
}

function fontNotices() {
  const dir = 'assets/fonts';
  const notices = readdirSync(resolve(root, 'src', dir))
    .filter((name) => name.endsWith('.txt'))
    .sort()
    .map((name) => name + '\n' + read(dir + '/' + name));
  return notices.join('\n\n').replaceAll('--', '- -');
}

// Keep the client build independent of process.env, including variables set by the shell.
export function compile({ account = false } = {}) {
  const { outputFiles, metafile } = buildSync({
    absWorkingDir: root,
    entryPoints: [account ? 'src/account/main.js' : 'src/main.js', 'src/styles/main.css'],
    outdir: 'dist',
    bundle: true,
    platform: 'browser',
    format: 'iife',
    charset: 'utf8',
    target: 'es2022',
    write: false,
    metafile: true,
    loader: { '.woff2': 'dataurl', '.ttf': 'dataurl', '.png': 'dataurl' },
  });
  for (const file of Object.keys(metafile.inputs)) {
    if (
      !file.startsWith('src/') ||
      file.startsWith('src/server/') ||
      file.startsWith('src/database/') ||
      /(^|\/)\.env(?:\.|$)/.test(file)
    ) {
      throw new Error('Build browser hanya menerima modul klien dan aset dari src/.');
    }
  }
  const script = outputFiles.find((file) => file.path.endsWith('.js')).text;
  const css = outputFiles.find((file) => file.path.endsWith('.css')).text;
  const shell = read('shell.html.in').replace(
    '<body>',
    account
      ? '<body data-storage="account" class="account-locked"><!-- view:account -->'
      : '<body>',
  );
  if (!shell.includes('<!-- styles -->') || !shell.includes('<!-- script -->')) {
    throw new Error('Penanda CSS atau JavaScript tidak ditemukan.');
  }
  return shell
    .replace(/<!-- view:([a-z-]+) -->/g, (_, name) => read('views/' + name + '.html.in'))
    .replace('<!-- styles -->', () => '<style>\n' + css + '\n</style>')
    .replace(
      '<!-- script -->',
      () => '<script>\n' + script + '\n</script>\n<!--\n' + fontNotices() + '\n-->',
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
