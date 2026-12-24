// Foto sebuah kunjungan hanya berasal dari tautannya sendiri. Tidak ada tebakan dari album,
// tanggal, nama atau jarak.
export function visitPhotos(visit, photos) {
  const list = visit.photos.map((id) => photos.get(id)).filter(Boolean);
  // Sumber dianggap sah hanya bila fotonya masih ada dan masih tertaut pada kunjungan ini.
  const source =
    visit.source === 'photo' ? list.find((photo) => photo.id === visit.sourceId) : undefined;
  if (source) list.unshift(...list.splice(list.indexOf(source), 1));
  return { list, source: source?.id ?? null };
}

export const photoLabel = (photo, source) =>
  photo.isDemo ? 'Foto ilustrasi' : photo.id === source ? 'Foto sumber' : 'Foto kunjungan';
