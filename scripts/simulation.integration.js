import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import test from 'node:test';
import { output } from './compile.js';

const { chromium } = createRequire(import.meta.url)(
  process.env.JEJAK_TEST_PLAYWRIGHT || 'playwright',
);
const scenarios = ['baru', 'drive', 'campuran', 'terputus', 'penuh', 'berakhir'];

test('Simulasi penyimpanan di preview.html tanpa internet', { timeout: 120000 }, async (t) => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  t.after(() => browser.close());
  const shots = process.env.JEJAK_TEST_SHOTS;

  for (const [width, height] of [
    [1440, 900],
    [360, 800],
  ])
    await t.test(width + '×' + height, async () => {
      const context = await browser.newContext({
        viewport: { width, height },
        acceptDownloads: true,
      });
      context.setDefaultTimeout(8000);
      await context.setOffline(true);
      const page = await context.newPage();
      const requests = [];
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      const address = pathToFileURL(output).href;
      await page.goto(address);
      await page.waitForSelector('#saveStatus[data-state=saved]');
      context.on('request', (request) => {
        if (!/^(data|blob):/.test(request.url())) requests.push(request.url());
      });
      context.on('page', () => requests.push('jendela baru'));

      const backup = async () => {
        await page.evaluate(() => document.querySelector('#backup').click());
        const pending = page.waitForEvent('download');
        await page.click('#backupDownload');
        const { state } = JSON.parse(await readFile(await (await pending).path(), 'utf8'));
        if (await page.isVisible('#backupDialog')) await page.keyboard.press('Escape');
        return state;
      };
      const act = async (name, value) => {
        await page.click(
          '#storageDialog [data-act="' + name + '"]' + (value ? `[data-value="${value}"]` : ''),
        );
        await page.waitForSelector('#storageDialog:not([aria-busy])');
      };
      const shot = (name) =>
        shots && page.screenshot({ path: shots + '/simulasi-' + width + '-' + name + '.png' });

      const before = await backup();
      if (width < 700) {
        await page.click('#navMenu');
        await page.click('#menuStorage');
      } else {
        await page.click('#backup');
        await page.click('#storageButton');
      }
      await page.getByText(/Tidak ada koneksi Google/).waitFor();
      for (const name of scenarios) {
        await page.selectOption('#storageScenario', name);
        for (const view of ['overview', 'plan', 'move', 'files']) {
          await act('view', view);
          await page.waitForSelector('#storageBody > *');
          const wide = await page.evaluate(() => {
            const dialog = document.querySelector('#storageDialog');
            return dialog.scrollWidth - dialog.clientWidth;
          });
          assert.ok(wide <= 0, name + ' ' + view + ' melebar');
          await shot(name + '-' + view);
        }
      }

      // Drive, Plus, tujuan Cloud, lalu pemindahan. Seluruhnya di memori.
      await page.selectOption('#storageScenario', 'drive');
      await act('view', 'plan');
      await act('quote', 'plus');
      await shot('ringkasan');
      await act('pay', 'plus');
      await page.locator('#storageBody', { hasText: 'Menunggu pembayaran' }).waitFor();
      await shot('menunggu');
      await act('refresh');
      await page.locator('#storageMessage', { hasText: 'Paket Plus aktif' }).waitFor();
      await act('view', 'overview');
      await act('choose', 'gcs');
      await act('view', 'move');
      await act('preview-job');
      await shot('hitung');
      await act('start-job');
      await page.waitForSelector('[data-act=trash-sources]', { timeout: 20000 });
      await shot('pindah');
      await page.keyboard.press('Escape');

      assert.deepEqual(await backup(), before, 'arsip tidak berubah');
      assert.deepEqual(requests, []);
      assert.deepEqual(errors, []);
      await context.close();
    });
});
