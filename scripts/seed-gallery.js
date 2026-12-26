import { randomBytes, randomUUID } from 'node:crypto';
import sharp from 'sharp';

// Akun sintetis dengan banyak foto lama di penyimpanan server. Byte dibagi beberapa gambar supaya
// penyiapan cepat, sedangkan setiap foto tetap memiliki aset dan alamat sendiri.
export async function seedGallery(db, storage, userId, count) {
  const pictures = await Promise.all(
    Array.from({ length: 8 }, async (_, i) => {
      const noise = await sharp(randomBytes(120 * 80 * 3), {
        raw: { width: 120, height: 80, channels: 3 },
      })
        .resize(1600, 1067, { kernel: 'cubic' })
        .tint({ r: 40 + i * 25, g: 120, b: 200 - i * 20 })
        .jpeg({ quality: 82 })
        .toBuffer();
      return {
        original: noise,
        thumbnail: await sharp(noise).resize(360).jpeg({ quality: 82 }).toBuffer(),
      };
    }),
  );
  const assets = [];
  const photos = [];
  for (let i = 0; i < count; i++) {
    const picture = pictures[i % pictures.length];
    for (const role of ['original', 'thumbnail']) {
      const storage_key = 'jejak-media/v1/' + randomUUID();
      storage.files.set(storage_key, picture[role]);
      assets.push({
        user_id: userId,
        storage_key,
        mime_type: 'image/jpeg',
        byte_size: picture[role].length,
        width: role === 'original' ? 1600 : 360,
        height: role === 'original' ? 1067 : 240,
      });
    }
    const date = new Date(Date.UTC(2020, 0, 1 + i)).toISOString().slice(0, 10);
    photos.push({
      user_id: userId,
      public_id: randomUUID(),
      name: 'Foto ' + String(i + 1).padStart(4, '0') + '.jpg',
      photo_date: date,
      file_date: date,
      date_source: 'file',
      position: i,
    });
  }
  const ids = await db.batchInsert('life_archive.media_assets', assets, 500).returning('id');
  photos.forEach((photo, i) => {
    photo.media_asset_id = ids[i * 2].id;
    photo.thumbnail_asset_id = ids[i * 2 + 1].id;
  });
  await db.batchInsert('life_archive.photos', photos, 500);
  return { photos, bytes: assets.reduce((sum, asset) => sum + asset.byte_size, 0) };
}
