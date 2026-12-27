import { defineConfig } from '@playwright/test';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
export default defineConfig({
  testDir: 'tests',
  testMatch: '**/*.e2e.js',
  workers: 1,
  timeout: 180000,
  expect: { timeout: 15000 },
  outputDir: join(tmpdir(), 'jejak-react-results-' + process.pid),
  use: {
    channel: 'chrome',
    locale: 'id-ID',
    timezoneId: 'Asia/Jakarta',
    offline: true,
    actionTimeout: 15000,
    reducedMotion: 'reduce',
  },
});
