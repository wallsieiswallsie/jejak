export const albumColors = [
  ['Sage', '#8b9e79', '#e3eadb', '#496249'],
  ['Terakota', '#bd8066', '#f3ded0', '#97563f'],
  ['Biru', '#7898a6', '#dee9ed', '#416677'],
  ['Madu', '#c39b53', '#f5e8c9', '#906826'],
  ['Mawar', '#b47c83', '#f2dfe1', '#89535e'],
  ['Ungu', '#948aa7', '#eae4f0', '#615974'],
];

export const albumNameKey = (name) => name.trim().toLocaleLowerCase('id');

const dateOf = (photo) => photo.date ?? photo.photo_date;

export function orderedPhotos(photos, query = '', sort = 'new') {
  const q = query.trim().toLocaleLowerCase('id');
  return photos
    .filter((p) => !q || p.name.toLocaleLowerCase('id').includes(q))
    .sort((a, b) =>
      sort === 'name'
        ? a.name.localeCompare(b.name, 'id')
        : sort === 'old'
          ? dateOf(a).localeCompare(dateOf(b))
          : dateOf(b).localeCompare(dateOf(a)),
    );
}

export function photoMonths(photos) {
  const groups = new Map();
  for (const photo of photos) {
    const month = dateOf(photo).slice(0, 7);
    if (!groups.has(month)) groups.set(month, []);
    groups.get(month).push(photo);
  }
  return Array.from(groups, ([month, photos]) => ({ month, photos }));
}
