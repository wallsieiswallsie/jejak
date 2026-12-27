import { relative, resolve } from 'node:path';
import { build } from 'vite';
import react from '@vitejs/plugin-react';
import { buildSync } from 'esbuild';
import { root, composeHtml, validateBrowserInputs } from './compile.js';

// The HTTP servers keep their single inline response and nonce policy. CSS uses
// exactly the offline data-URL pipeline, including the order of @imports.
export async function compileWeb({ account = false } = {}) {
  const entry = resolve(root, account ? 'src/account/main.ts' : 'src/main-online.js');
  const result = await build({
    root,
    oxc: { jsx: { development: false } },
    define: { 'process.env.NODE_ENV': '"production"' },
    configFile: false,
    envDir: false,
    publicDir: false,
    logLevel: 'error',
    plugins: [
      react(),
      {
        name: 'jejak-browser-graph',
        generateBundle() {
          const files = {};
          for (const id of this.getModuleIds()) {
            if (
              id === '\0rolldown/runtime.js' ||
              id === '\0vite/modulepreload-polyfill.js' ||
              id === '\0vite/preload-helper.js'
            )
              continue;
            if (
              id.replace(/^\0/, '') ===
              '__vite-optional-peer-dep:@emotion/is-prop-valid:framer-motion'
            )
              continue;
            const path = relative(root, id.replace(/^\0/, '').split('?')[0]);
            files[path] = {};
          }
          validateBrowserInputs(files);
        },
      },
    ],
    build: {
      write: false,
      lib: { entry, name: 'Jejak', formats: ['iife'] },
      target: 'es2022',
      minify: true,
      sourcemap: false,
      rolldownOptions: { output: { codeSplitting: false } },
    },
  });
  const output = Array.isArray(result) ? result.flatMap((x) => x.output) : result.output;
  if (
    output.length !== 1 ||
    output[0].type !== 'chunk' ||
    output[0].imports.length ||
    output[0].dynamicImports.length
  )
    throw new Error('Build web harus mandiri.');
  const css = buildSync({
    absWorkingDir: root,
    entryPoints: ['src/styles/main.css'],
    bundle: true,
    write: false,
    minify: true,
    charset: 'utf8',
    target: 'es2022',
    metafile: true,
    loader: { '.ttf': 'dataurl', '.woff2': 'dataurl', '.webp': 'dataurl', '.png': 'dataurl' },
  });
  validateBrowserInputs(css.metafile.inputs);
  return composeHtml(account, output[0].code, css.outputFiles[0].text);
}
