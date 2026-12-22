import { readFileSync } from 'node:fs';
import { compile, output, writePreview } from './compile.js';

if (process.argv.includes('--check')) {
  if (readFileSync(output, 'utf8') !== compile()) {
    throw new Error('Preview berbeda dari source. Jalankan npm run build.');
  }
  console.log('Preview sesuai dengan source.');
} else {
  writePreview();
}
