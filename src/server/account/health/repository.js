export async function checkDatabase(db) {
  // Verify access to the account schema without reading any user records.
  await db
    .raw(
      `SELECT u.public_id, u.display_name, u.email, u.password_hash, s.token_hash, l.key_hash,
    m.storage_key, m.mime_type, m.byte_size, m.width, m.height,
    a.public_id, a.parent_id, a.position, a.cover_photo_id, a.cover_asset_id,
    p.public_id, p.album_id, p.media_asset_id, p.thumbnail_asset_id, p.photo_date, p.sample,
    j.public_id, j.revision, j.page_color, sp.public_id, sp.journal_id, sp.page_overrides,
    i.public_id, i.spread_id, i.layer, i.style, i.photo_id, i.sticker_id,
    st.public_id, st.revision, st.media_asset_id, st.archived, imp.pending_keys, imp.digest, imp.bookmark
    FROM life_archive.users u, life_archive.sessions s, life_archive.auth_limits l,
    life_archive.media_assets m, life_archive.albums a, life_archive.photos p,
    life_archive.journals j, life_archive.journal_spreads sp, life_archive.journal_items i,
    life_archive.stickers st, life_archive.archive_imports imp LIMIT 0`,
    )
    .timeout(3000);
}
