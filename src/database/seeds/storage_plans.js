// Paket awal. 1 GB = 1.000.000.000 byte. Harga adalah usulan untuk diuji, bukan tarif Google.
// Baris yang sudah ada tidak ditimpa, jadi seed aman diulang dan perubahan operator bertahan.
const plans = [
  { code: 'personal', name: 'Personal', price_idr: 0, cloud_bytes: 0, position: 0 },
  { code: 'plus', name: 'Plus', price_idr: 29000, cloud_bytes: 25_000_000_000, position: 1 },
  { code: 'premium', name: 'Premium', price_idr: 89000, cloud_bytes: 100_000_000_000, position: 2 },
];

exports.seed = (knex) =>
  knex('life_archive.storage_plans').insert(plans).onConflict('code').ignore();
