import { backupState } from './backup.js';
import { demoAlbum, demos } from './defaults.js';
import { journeyKeys } from './journey.js';
import { albumNameKey } from './gallery.js';
import { validDate } from '../shared/dates.js';
import { maxImageBytes } from '../shared/image-settings.js';

export const migrationLimit = 64 * 1024 * 1024;

function requireValue(ok) {
  if (!ok) throw new Error('Arsip tidak valid.');
}

function image(value, types) {
  requireValue(typeof value === 'string');
  const prefix = /^data:image\/(jpeg|png|webp);base64,/.exec(value);
  requireValue(prefix && types.includes(prefix[1]));
  const body = value.slice(prefix[0].length);
  requireValue(body.length % 4 === 0 && /^[a-zA-Z0-9+/]+={0,2}$/.test(body));
  requireValue(
    (body.length / 4) * 3 - (body.endsWith('==') ? 2 : body.endsWith('=') ? 1 : 0) <= maxImageBytes,
  );
}

function flag(value) {
  requireValue(value === undefined || typeof value === 'boolean');
  return value ?? false;
}

// Account defaults for fields absent in older archives. Never modify the source snapshot.
export function migrationState(backup) {
  const source = backupState(backup);
  requireValue(Object.keys(backup).every((k) => ['version', 'state'].includes(k)));
  requireValue(
    Object.keys(source).every((k) =>
      [
        'active',
        'spread',
        'leafSide',
        'albums',
        'photos',
        'journals',
        'stickers',
        ...journeyKeys,
      ].includes(k),
    ),
  );
  const { active = source.journals[0].id, spread = 0, leafSide = 0 } = source;
  const journal = source.journals.find((j) => j.id === active);
  requireValue(
    journal &&
      Number.isSafeInteger(spread) &&
      spread >= 0 &&
      spread < journal.spreads.length &&
      [0, 1].includes(leafSide),
  );
  requireValue(source.stickers == null || Array.isArray(source.stickers));
  const names = new Set();
  const albums = source.albums.map((a) => {
    const key = JSON.stringify([a.parentId ?? null, albumNameKey(a.name)]);
    requireValue(!names.has(key));
    names.add(key);
    if (a.coverImage != null) image(a.coverImage, ['jpeg']);
    return {
      ...a,
      tone: a.tone ?? null,
      parentId: a.parentId ?? null,
      coverPhoto: a.coverPhoto ?? null,
      coverImage: a.coverImage ?? null,
      coverX: a.coverX ?? 50,
      coverY: a.coverY ?? 50,
      coverZoom: a.coverZoom ?? 1,
    };
  });
  const photos = source.photos.map((p) => {
    requireValue(validDate(p.date));
    if (flag(p.isDemo)) {
      requireValue(
        p.album === demoAlbum.id &&
          demos.some((d) => d.id === p.id && d.sample === p.sample) &&
          p.data == null,
      );
      return { ...p };
    }
    requireValue(
      p.album !== demoAlbum.id &&
        (p.album == null || typeof p.album === 'string') &&
        p.sample == null,
    );
    image(p.data, ['jpeg', 'png', 'webp']);
    if (p.thumb != null) image(p.thumb, ['jpeg']);
    if (p.fileDate != null) requireValue(validDate(p.fileDate));
    const dateSource = p.dateSource ?? (p.fileDate && p.fileDate !== p.date ? 'capture' : 'file');
    requireValue(
      ['file', 'capture'].includes(dateSource) &&
        (dateSource !== 'file' || !p.fileDate || p.fileDate === p.date),
    );
    return {
      ...p,
      thumb: p.thumb ?? undefined,
      isDemo: false,
      album: p.album ?? '',
      dateSource,
      fileDate: p.fileDate ?? (dateSource === 'file' ? p.date : null),
    };
  });
  const stickers = (source.stickers ?? []).map((s) => {
    if (s.date != null) requireValue(validDate(s.date));
    image(s.data, ['png', 'webp']);
    return { ...s, date: s.date ?? null, archived: flag(s.archived) };
  });
  const journals = source.journals.map((j) => ({
    cover: '#465d48',
    paper: 'plain',
    pageColor: '#fff9e9',
    ...j,
    isDemo: flag(j.isDemo),
    spreads: j.spreads.map((s) => ({
      title: 'Halaman baru',
      pageOverrides: {},
      ...s,
      items: s.items.map((item) => {
        const next = { rot: 0, hidden: false, locked: false, ...item };
        if (next.h === null) delete next.h;
        return next;
      }),
    })),
  }));
  // Koleksi kosong tidak ikut, jadi sidik jari arsip lama tetap sama.
  const journey = Object.fromEntries(
    journeyKeys.filter((key) => source[key].length).map((key) => [key, source[key]]),
  );
  return { active, spread, leafSide, albums, photos, stickers, journals, ...journey };
}

export function migrationSummary(state) {
  const spreads = state.journals.flatMap((j) => j.spreads);
  return {
    journals: state.journals.length,
    spreads: spreads.length,
    items: spreads.reduce((n, s) => n + s.items.length, 0),
    albums: state.albums.length,
    subalbums: state.albums.filter((a) => a.parentId).length,
    covers: state.albums.filter((a) => a.coverPhoto || a.coverImage).length,
    photos: state.photos.length,
    stickers: state.stickers.length,
    places: state.places?.length ?? 0,
    visits: state.visits?.length ?? 0,
    tracks: state.tracks?.length ?? 0,
  };
}

// JSONB can change key order. Array order (including layer order) must match.
export function canonicalArchive(state) {
  return JSON.stringify(state, (_, value) =>
    value && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(
          Object.keys(value)
            .sort()
            .map((k) => [k, value[k]]),
        )
      : value,
  );
}

export function matchesMigration(expected, loaded) {
  const result = migrationState({ version: 4, state: loaded });
  // A missing thumbnail is generated by the server.
  for (const [i, p] of expected.photos.entries()) {
    if (!p.isDemo && !p.thumb) {
      if (!result.photos[i]?.thumb) return false;
      delete result.photos[i].thumb;
    }
  }
  return canonicalArchive(result) === canonicalArchive(expected);
}
