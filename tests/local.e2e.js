import { test, expect } from '@playwright/test';
import { readFile, copyFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';
const url = pathToFileURL('preview.html').href;
const saved = (page) => expect(page.locator('#saveStatus')).toHaveAttribute('data-state', 'saved');
const click = (page, id) => page.locator('#' + id).click();
async function rename(page, name) {
  await click(page, 'renameJournal');
  await expect(page.locator('#entryName')).toBeFocused();
  await page.fill('#entryName', name);
  await page.press('#entryName', 'Enter');
  await expect(page.locator('#journalTitle')).toHaveText(name);
  await saved(page);
}
async function download(page) {
  const result = page.waitForEvent('download');
  await page.evaluate(() => document.getElementById('backupDownload').click());
  return readFile(await (await result).path());
}
function capture(page) {
  const problems = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (m) => {
    if (['warning', 'error'].includes(m.type())) problems.push(m.text().slice(0, 200));
  });
  page.on('request', (r) => {
    if (/^https?:/.test(r.url())) problems.push('unexpected request');
  });
  return problems;
}
for (const [width, height] of [
  [1440, 900],
  [768, 1024],
  [360, 800],
]) {
  test.describe(String(width), () => {
    test.use({ viewport: { width, height }, hasTouch: width !== 1440 });
    test('arsip luring, fokus, riwayat dan pemulihan', async ({ page }, info) => {
      const problems = capture(page);
      const file = info.outputPath('archive.html');
      await copyFile(process.env.JEJAK_BASELINE || 'preview.html', file);
      await page.goto(pathToFileURL(file).href);
      await saved(page);
      await rename(page, 'Buku pertama');
      const original = JSON.parse(await download(page));
      await copyFile('preview.html', file);
      await page.reload();
      await saved(page);
      await expect(page.locator('#journalTitle')).toHaveText('Buku pertama');
      expect(
        await page.evaluate(async () =>
          (await indexedDB.databases()).map((x) => [x.name, x.version]),
        ),
      ).toContainEqual(['jejak-life-archive-v1', 1]);
      await page.evaluate(() => document.fonts.ready);
      for (const name of ['Library', 'Inspector']) {
        const toggle = page.locator('#toggle' + name);
        // Ponsel menyembunyikan tombol Inspector di bilah judul. Panelnya dibuka lewat bilah konteks.
        if (width === 360 && name === 'Inspector') {
          await expect(toggle).toBeHidden();
          await page.locator('#contextToolbar [data-action=openStudio]').tap();
          const panel = page.locator('.inspector');
          await expect(panel).toBeInViewport();
          await expect(toggle).toHaveAttribute('aria-expanded', 'true');
          const expand = page.locator('#expandInspector');
          await expand.tap();
          await expect(expand).toHaveAttribute('aria-expanded', 'true');
          await page.locator('#closeInspector').tap();
          await expect(toggle).toHaveAttribute('aria-expanded', 'false');
          await expect(panel).not.toBeInViewport();
          continue;
        }
        const close = page.locator('#close' + name);
        if (width >= 1200) {
          await expect(toggle).toHaveAttribute('aria-expanded', 'true');
          await close.click();
        }
        await expect(toggle).toHaveAttribute('aria-expanded', 'false');
        await toggle.click();
        await expect(toggle).toHaveAttribute('aria-expanded', 'true');
        await expect(close).toBeFocused();
        if (width < 1200) {
          await expect(page.locator('#drawerBackdrop')).toBeVisible();
          await close.tap();
          await expect(toggle).toBeFocused();
          await expect(page.locator('#drawerBackdrop')).toBeHidden();
        }
      }

      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width,
      );
      await click(page, 'renameJournal');
      await page.keyboard.press('Escape');
      await expect(page.locator('#renameJournal')).toBeFocused();
      await rename(page, 'Perubahan');
      await page.keyboard.press('Control+z');
      await expect(page.locator('#journalTitle')).toHaveText('Buku pertama');
      await page.keyboard.press('Control+Shift+z');
      await expect(page.locator('#journalTitle')).toHaveText('Perubahan');
      if (await page.locator('#navMenu').isVisible()) {
        await page.locator('#navMenu').tap();
        await page.locator('#navigationDialog [data-view=inbox]').tap();
      } else await page.locator('.topnav [data-view=inbox]').click();
      await expect(page.locator('#archiveTitle')).toHaveText('Ruang Tunggu');
      await expect(page).toHaveURL(/#\/inbox$/);
      await page.goBack();
      await expect(page.locator('#journalView')).toBeVisible();
      await saved(page);
      await page.reload();
      await saved(page);
      const bytes = await download(page);
      const exported = JSON.parse(bytes);
      expect(exported.version).toBe(4);
      expect(exported.state.journals[0].name).toBe('Perubahan');
      exported.state.journals[0].name = 'Buku pertama';
      // An older archive can omit the empty sticker collection.
      expect(exported.state).toEqual({ stickers: [], ...original.state });
      await page.setInputFiles('#restore', {
        name: 'uji.json',
        mimeType: 'application/json',
        buffer: Buffer.from('{'),
      });
      await expect(page.locator('#toast')).toContainText('tidak valid');
      await expect(page.locator('#journalTitle')).toHaveText('Perubahan');
      await page.setInputFiles('#restore', {
        name: 'uji.json',
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify(original)),
      });
      await click(page, 'restoreConfirm');
      await saved(page);
      await page.reload();
      await saved(page);
      await expect(page.locator('#journalTitle')).toHaveText('Buku pertama');
      expect(problems).toEqual([]);
    });
  });
}
test('foto sintetis, subalbum, sampul, halaman kanan, editor dan baca', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const problems = capture(page);
  await page.goto(url);
  await saved(page);
  await click(page, 'newJournal');
  await page.fill('#entryName', 'Perjalanan uji');
  await page.press('#entryName', 'Enter');
  await page.locator('.topnav [data-view=inbox]').click();
  await click(page, 'uploadAlbum');
  const chooser = page.waitForEvent('filechooser');
  await click(page, 'uploadTargetConfirm');
  const buffer = await sharp({
    create: { width: 400, height: 300, channels: 3, background: '#335533' },
  })
    .png()
    .toBuffer();
  await (await chooser).setFiles({ name: 'uji.png', mimeType: 'image/png', buffer });
  await page.locator('.photo-card-preview').click();
  await click(page, 'photoPreviewMove');
  await page.selectOption('#moveAlbumSelect', '__new');
  await page.selectOption('#moveParent', 'travel');
  await page.fill('#moveAlbumNewName', 'Tujuan');
  await click(page, 'moveAlbumConfirm');
  await page.locator('.topnav [data-view=albums]').click();
  await page.locator('[data-open-album=travel]').first().click();
  await page.locator('.folder-open').filter({ hasText: 'Tujuan' }).click();
  await page.locator('.photo-card-preview').click();
  await click(page, 'previewCover');
  await click(page, 'coverApply');
  await page.locator('.photo-card-preview').click();
  await click(page, 'photoPreviewPaste');
  await page.locator('[data-destination-leaf="1"]').click();
  await click(page, 'confirmPlacement');
  await saved(page);
  const photo = page.locator('#book .item-photo');
  await expect(page.locator('#book .right .item-photo')).toHaveCount(1);
  await photo.dragTo(page.locator('#book .page.left'));
  await expect(page.locator('#book .left .item-photo')).toHaveCount(1);
  const initialWidth = await photo.evaluate((el) => el.style.getPropertyValue('--w'));
  for (const handle of ['rotate', 'se']) {
    const r = await photo.locator('.handle.' + handle).boundingBox();
    await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
    await page.mouse.down();
    await page.mouse.move(r.x + 40, r.y + 30, { steps: 6 });
    await page.mouse.up();
  }
  await expect
    .poll(() => photo.evaluate((el) => el.style.getPropertyValue('--w')))
    .not.toBe(initialWidth);
  await page.locator('#contextToolbar [data-action=openEdit]').click();
  await page.locator('#book .right').click({ position: { x: 20, y: 20 } });
  const texts = page.locator('#book .item-text');
  await expect(texts).toHaveCount(2);
  await page.locator('#contextToolbar [data-add=text]').click();
  await expect(texts).toHaveCount(3);
  const added = page.locator('#book .right .item-text');
  await expect(added).toHaveCount(1);
  await added.dblclick();
  await added.locator('.element-content').fill('Catatan uji');
  await page.keyboard.press('Control+Enter');
  await page.locator('[data-panel=layers]').first().click();
  await page.locator('#panel [data-action=back]').click();
  await expect(added).toHaveCSS('z-index', '10');
  await page.locator('#book .right').click({ position: { x: 20, y: 20 } });
  await page.locator('[data-action=stickerStudio]').first().click();
  await page.locator('[data-sticker-mode=text]').click();
  await page.fill('#stickerText', 'Uji');
  await click(page, 'saveSticker');
  await expect(page.locator('#book .item-customSticker')).toHaveCount(1);
  await page.keyboard.press('Control+z');
  await expect(page.locator('#book .item-customSticker')).toHaveCount(0);
  await page.keyboard.press('Control+Shift+z');
  await click(page, 'addSpread');
  await click(page, 'reader');
  await click(page, 'readerPrev');
  await expect(page.locator('#readerStage .item-photo')).toBeVisible();
  await click(page, 'leaveReader');
  await saved(page);
  await page.reload();
  await saved(page);
  const backup = await download(page);
  const { state } = JSON.parse(backup);
  const album = state.albums.find((x) => x.name === 'Tujuan');
  const p = state.photos.find((x) => x.album === album.id);
  expect(album.parentId).toBe('travel');
  expect(album.coverPhoto).toBe(p.id);
  const items = state.journals.find((x) => x.name === 'Perjalanan uji').spreads[0].items;
  const item = items.find((x) => x.photo === p.id);
  expect(items[0].text).toBe('Catatan uji');
  expect(item.page).toBe(0);
  expect(item.rot).not.toBe(0);
  expect(items.some((x) => x.type === 'customSticker')).toBe(true);
  await rename(page, 'Nama sementara');
  await page.setInputFiles('#restore', {
    name: 'foto.json',
    mimeType: 'application/json',
    buffer: backup,
  });
  await click(page, 'restoreConfirm');
  await saved(page);
  await page.reload();
  await saved(page);
  expect(JSON.parse(await download(page)).state).toEqual(state);
  expect(problems).toEqual([]);
});
