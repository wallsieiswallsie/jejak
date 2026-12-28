import { test, expect } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import { readFile } from 'node:fs/promises';
test.use({ viewport: { width: 1440, height: 900 } });
test('Kolase editorial, undo, reload, perubahan huruf, duplikasi, pembaca dan ekspor', async ({
  page,
}) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(pathToFileURL('preview.html').href);
  const saved = () => expect(page.locator('#saveStatus')).toHaveAttribute('data-state', 'saved');
  await saved();
  await page.click('#open-collage');
  await page.selectOption('#art-design', '4');
  await page.click('#apply-art');
  const bands = page.locator('#book .item-photo');
  await expect(bands).toHaveCount(6);
  await page.keyboard.press('Control+z');
  await expect(bands).not.toHaveCount(6);
  await page.keyboard.press('Control+Shift+z');
  await expect(bands).toHaveCount(6);
  await saved();
  await page.reload();
  await saved();
  await bands.first().click();
  await page.getByText('Bingkai & kontur', { exact: true }).click();
  await page.getByLabel('Huruf atau angka').fill('Z');
  await page.getByLabel('Huruf atau angka').press('Tab');
  await saved();
  // Tab leaves focus on the type selector, where editor shortcuts are disabled.
  await bands.first().focus();
  await page.keyboard.press('Control+d');
  await expect(bands).toHaveCount(7);
  await saved();
  await page.reload();
  await saved();
  await page.click('#reader');
  await expect(page.locator('#readerStage .item-photo')).toHaveCount(7);
  await page.click('#leaveReader');
  const pending = page.waitForEvent('download');
  await page.evaluate(() => document.getElementById('backupDownload').click());
  const archive = JSON.parse(await readFile(await (await pending).path(), 'utf8'));
  expect(archive.version).toBe(5);
  expect(
    archive.state.journals[0].spreads.at(-1).items.filter((i) => i.art?.glyph === 'Z'),
  ).toHaveLength(2);
  await page.setInputFiles('#restore', {
    name: 'studio.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(archive)),
  });
  await page.click('#restoreConfirm');
  await saved();
  await page.reload();
  await saved();
  await expect(bands).toHaveCount(7);
  expect(errors).toEqual([]);
});

test('Petualangan dari kamera menyimpan pegangan kurva, perspektif dan crop terpisah', async ({
  page,
}) => {
  const saved = () => expect(page.locator('#saveStatus')).toHaveAttribute('data-state', 'saved');
  const drag = async (target, dx, dy) => {
    await target.scrollIntoViewIfNeeded();
    const box = await target.boundingBox();
    const x = box.x + box.width / 2,
      y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 8 });
    await page.mouse.up();
    await saved();
  };
  await page.goto(pathToFileURL('preview.html').href);
  await saved();
  await page.click('#open-collage');
  await page.selectOption('#art-design', '3');
  await page.click('#apply-art');
  const frames = page.locator('#book .item-photo');
  await expect(frames).toHaveCount(5);
  await frames.first().press('Enter');
  await page.locator('summary').filter({ hasText: 'Gambar & simpul' }).click();
  await page.locator('summary').filter({ hasText: 'Pegangan' }).click();
  await page.getByRole('button', { name: 'Tampilkan pegangan' }).click();
  await drag(page.locator('.node-pad [data-grip="1"]'), 20, 10);
  await page
    .locator('#panel select')
    .filter({ has: page.locator('option[value=quad]') })
    .selectOption('quad');
  await drag(page.locator('.node-pad [data-k="0"]'), 24, 18);
  await page.getByText('Atur foto', { exact: true }).click();
  await drag(page.locator('.crop-preview:visible').first(), -23, 10);
  await page.reload();
  await saved();
  const pending = page.waitForEvent('download');
  await page.evaluate(() => document.getElementById('backupDownload').click());
  const result = JSON.parse(await readFile(await (await pending).path(), 'utf8'));
  const [first, ...rest] = result.state.journals[0].spreads
    .at(-1)
    .items.filter((i) => i.type === 'photo');
  expect(first.art.handles[0][1][0]).toBeGreaterThan(0);
  expect(first.art.quad[0][0]).toBeGreaterThan(0);
  expect(first.cropX).toBeGreaterThan(50);
  expect(rest).toHaveLength(4);
  for (const item of rest) {
    expect(item.art.quad).toBeUndefined();
    expect(item.art.handles).toBeUndefined();
  }
});
