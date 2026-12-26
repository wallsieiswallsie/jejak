# PostgreSQL dan Knex di JEJAK

Skema `life_archive` memisahkan identitas, media, album dan isi jurnal untuk backend multi-pengguna. API lokal menggunakan dokumen JSONB di `jejak`. Kedua skema dikelola Knex tanpa sinkronisasi atau konversi data.

| Jalur                           | Penyimpanan                                                                                                                    | Perintah                                            |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------- |
| HTML mandiri dan pratinjau      | IndexedDB `jejak-life-archive-v1`, store `archive`, key `current`                                                              | Buka `preview.html` atau jalankan `npm run preview` |
| API arsip lokal saat ini        | Skema `jejak`, satu arsip dengan revisi dan dokumen JSONB                                                                      | `npm run migrate` lalu `npm run dev`                |
| [Backend akun Hapi](backend.md) | Skema `life_archive`, sebelas tabel. Riwayat dan penguncian Knex di `public.knex_migrations` dan `public.knex_migrations_lock` | `npm run migrate` lalu `npm run api`                |

Pilih database khusus JEJAK. Satu perintah migrasi menyiapkan kedua skema dengan riwayat Knex yang sama. Sisihkan kedua nama tabel internal Knex di `public` untuk proyek ini. Jangan arahkan perintah uji manual ke database arsip aktif.

## Adopsi arsip lokal

Cadangkan database, hentikan server dan pastikan targetnya benar. Periksa `npm run migrate:list`. Jika basis data lama hanya memiliki `jejak`, Knex juga membuat `life_archive`. Jika sembilan migrasi relasional sudah tercatat, Knex menerapkan migrasi arsip dan autentikasi yang masih tertunda. Jangan mengedit riwayat secara manual.

- Jalankan `npm run migrate`. Pada instalasi baru, migrasi arsip membuat lima tabel dan satu baris revisi nol. Pada instalasi lama, migrasi memeriksa satu entri `001_archive.sql` dengan checksum yang dikenal, baris arsip dan kolom yang dibutuhkan. Tabel lama beserta `jejak.migrations` tetap di tempatnya. Jika pemeriksaan gagal, hentikan pembaruan dan periksa skema serta salinan cadangan.
- Jalankan kembali `npm run migrate:list`, mulai `npm run dev` dan periksa isi arsip. Server memeriksa koneksi tanpa menjalankan migrasi otomatis. Lihat [model arsip](model-data-dan-cadangan.md#skema-postgresql) untuk urutan koleksi, relasi dan revisi.
- `down` mempertahankan skema yang diadopsi. Untuk skema arsip baru, `down` menolak arsip yang sudah terisi dan melepas relasi sampul sebelum menghapus tabel kosong dalam urutan terbalik. Migrasi relasional tetap dapat menghapus data saat rollback. Batasi pengujian rollback pada klaster sekali pakai.

## Persiapan

Gunakan Node.js 22+ dengan npm dan PostgreSQL. Versi yang diuji adalah Node.js 22.14.0, npm 10.9.2 dan PostgreSQL 17.5. Dependensi runtime di root meliputi Knex 3.3.0 untuk query dan migrasi, pg 8.23.1 untuk driver, serta dotenv 18.0.10 untuk konfigurasi Node. Gunakan `npm ci` dari root.

1. Siapkan database kosong dan akun migrasi yang dapat terhubung, membuat skema dan membuat tabel di `public`. Pisahkan akun aplikasi dengan hak lebih terbatas saat backend siap.
2. Salin `.env.example` ke `.env` hanya jika belum ada. Isi melalui editor lokal. Jangan masukkan rahasia ke command line atau repositori.
3. Atur variabel di bawah dan jalankan `npm run migrate:list`, `npm run migrate`, lalu `npm run migrate:list`. Periksa nama database dan lingkungan sebelum menulis. Perintah daftar dapat membuat tabel pelacakan Knex.

| Variabel                                  | Nilai bawaan  | Peran                                                                                                        |
| ----------------------------------------- | ------------- | ------------------------------------------------------------------------------------------------------------ |
| `NODE_ENV`                                | `development` | Knex juga mengenali `production`, `docker` dan `test`. CLI dapat memilih lewat `--env`.                      |
| `DATABASE_URL`                            | kosong        | URI PostgreSQL untuk tiga lingkungan non-uji. Server dan CLI memakai konfigurasi yang sama.                  |
| `TEST_DATABASE_URL`                       | kosong        | Wajib untuk operasi CLI `--env test` yang terhubung. Gunakan database khusus pengujian.                      |
| `DATABASE_SSL`                            | `false`       | Untuk Knex lokal. Gunakan `true` pada jaringan yang membutuhkan TLS. Sertifikat dan nama server harus valid. |
| `DATABASE_POOL_MIN` / `DATABASE_POOL_MAX` | `0` / `10`    | Bilangan bulat dengan minimum nonnegatif, maksimum positif, minimum tidak melebihi maksimum.                 |
| `JEJAK_PORT`                              | `4173`        | Port server web lokal, terpisah dari port PostgreSQL.                                                        |
| `JEJAK_API_PORT`                          | `4174`        | Port Hapi pada loopback.                                                                                     |
| `JEJAK_API_ORIGIN`                        | kosong        | Origin HTTPS opsional, lihat [konfigurasi cookie](backend.md#pengamanan).                                    |

Gunakan URI dengan skema `postgres` atau `postgresql`, nama pengguna, host, port opsional (5432), serta nama database. Enkode karakter khusus pada kredensial. Konfigurasi Knex menolak fragmen dan parameter URI termasuk `sslmode` agar pg tidak menimpa opsi TLS. Atur CA privat yang dipercaya oleh Node bila diperlukan. Pengaturan pool dan TLS juga berlaku pada server lokal. Konfigurasi pengujian menolak kombinasi host, port dan database yang sama dengan target utama. Alias jaringan tetap perlu diperiksa oleh operator.

### Struktur dan koneksi

- `src/database/package.json` membatasi CommonJS pada folder database. Root dan frontend tetap ESM. Instalasi dan lockfile hanya di root.
- `knexfile.js` dan server memakai `scripts/config.cjs` untuk membaca `.env` dari root. Fungsi koneksi baru memvalidasi tujuan ketika Knex meminta koneksi. Generator dapat dijalankan tanpa server.
- `index.js` mengekspor satu instance Knex per proses melalui cache CommonJS. Impor dari Node, gunakan nama skema eksplisit dan tutup dengan `await db.destroy()` saat proses berakhir. Jangan buat pool baru per permintaan.
- `schema-v1.js` memuat definisi bersama untuk migrasi awal. Pertahankan perilakunya ketika menambah migrasi baru.
- `migrations/` memuat file JavaScript hasil CLI. `seeds/storage_plans.js` mengisi paket awal secara idempoten. Knex CLI berpindah ke direktori knexfile sehingga `./seeds` berlaku dari root lewat skrip npm.
- `scripts/database.integration.js` dan `scripts/postgres.integration.js` berbagi pembuat klaster sementara `scripts/temporary-postgres.js`. Build browser menolak seluruh `src/database/` serta `src/server/`.

Contoh akses dari modul Node ESM di root setelah migrasi, dengan `userId` berasal dari konteks tepercaya.

```js
import db from './src/database/index.js';

async function journalsFor(userId) {
  return db
    .withSchema('life_archive')
    .from('journals')
    .select('public_id', 'name')
    .where({ user_id: userId })
    .orderBy('position');
}
```

## Relasi dan kepemilikan

```mermaid
erDiagram
    USERS ||--o{ SESSIONS : memiliki
    USERS ||--o{ MEDIA_ASSETS : memiliki
    USERS ||--o{ ALBUMS : memiliki
    USERS ||--o{ PHOTOS : memiliki
    USERS ||--o{ STICKERS : memiliki
    USERS ||--o{ JOURNALS : memiliki
    ALBUMS o|--o{ ALBUMS : induk
    ALBUMS o|--o{ PHOTOS : memuat
    PHOTOS o|--o| ALBUMS : sampul
    MEDIA_ASSETS o|--o{ ALBUMS : jpeg
    MEDIA_ASSETS o|--o{ PHOTOS : asli
    MEDIA_ASSETS o|--o{ PHOTOS : miniatur
    MEDIA_ASSETS ||--o{ STICKERS : gambar
    JOURNALS ||--o{ JOURNAL_SPREADS : berisi
    JOURNAL_SPREADS ||--o{ JOURNAL_ITEMS : memuat
    PHOTOS o|--o{ JOURNAL_ITEMS : ditempatkan
    STICKERS o|--o{ JOURNAL_ITEMS : ditempatkan
```

Model memisahkan fakta sesuai entitas untuk mendekati 3NF. Satu foto menempati paling banyak satu album, sedangkan banyak objek jurnal dapat memakai foto tersebut. Nama, tanggal dan metadata media tidak disalin ke item. Keanggotaan tidak membutuhkan tabel penghubung. Dua halaman tetap per spread cukup diwakili oleh `page` dan pengaturan tampilan. Linimasa dihitung dari foto.

Semua tabel `life_archive` memakai PK integer `id` dari sequence. `public_id` wajib berupa teks tidak kosong jika kolom itu tersedia. Pertahankan ID lama termasuk ID contoh dan hasil `uid()` tanpa konversi UUID. Untuk impor mendatang, petakan ID teks ke PK dengan cakupan koleksi dan pemilik, lalu terjemahkan referensi setelah induk tersedia.

- Identitas pengguna unik global. Album, foto, stiker dan jurnal unik pada `(user_id, public_id)`. Spread unik pada `(journal_id, public_id)`, item pada `(spread_id, public_id)`.
- Media, album, foto, stiker dan jurnal memiliki FK langsung ke `users.id`. Spread dan item membawa `user_id` untuk menjamin kepemilikan secara transitif. FK gabungan `(user_id, kolom_referensi)` mengarah ke `(user_id, id)` yang unik pada tabel tujuan, dengan pengecualian sampul di bawah. Pengulangan ID pemilik ini disengaja untuk mencegah relasi lintas arsip.
- FK menjamin konsistensi data. [Otorisasi Hapi](backend.md#otorisasi) menggunakan pemilik dari sesi untuk memfilter baca, ubah dan hapus. RLS belum diaktifkan.
- Semua posisi dan layer bernilai minimal nol, unik dalam lingkupnya dan diperiksa pada commit (`DEFERRABLE INITIALLY DEFERRED`). Gunakan satu transaksi untuk menukar posisi. Urutan tidak harus berurutan tanpa celah. Gunakan indeks array awal saat impor.
- `created_at` dan `updated_at` memakai waktu transaksi saat insert. Trigger `touch_updated_at` pada setiap tabel menetapkan `updated_at` dengan `clock_timestamp()` pada setiap update. Waktu kejadian disimpan dengan zona waktu. Kolom kalender `date` dikembalikan sebagai teks oleh parser pg khusus koneksi Knex untuk menghindari pergeseran hari. Gunakan DateStyle ISO di server.

## Kamus data

Tanda — berarti nilai wajib disediakan. Kolom berisi `NULL` dapat dikosongkan. Definisi berikut mengikuti skema setelah migrasi ke-13.

### `users`

| Kolom           | Tipe        | Boleh NULL | Default atau ekspresi |
| --------------- | ----------- | ---------- | --------------------- |
| `id`            | integer     | Tidak      | Sequence tabel        |
| `public_id`     | text        | Tidak      | —                     |
| `display_name`  | text        | Ya         | `NULL`                |
| `created_at`    | timestamptz | Tidak      | `CURRENT_TIMESTAMP`   |
| `updated_at`    | timestamptz | Tidak      | `CURRENT_TIMESTAMP`   |
| `email`         | text        | Ya         | `NULL`                |
| `password_hash` | text        | Ya         | `NULL`                |

[Profil pengguna aktif](backend.md#profil-pengguna-aktif) memakai `public_id` yang stabil dan `display_name` yang awalnya NULL. API memvalidasi nama saat PATCH dan hanya menulis kolom `display_name`. Trigger `touch_updated_at` mencatat waktu perubahan. Tahap 4 memakai tabel yang sudah ada tanpa migrasi tambahan.

Email unik dalam bentuk huruf kecil tanpa spasi tepi. CHECK mewajibkan email dan hash terisi bersama atau keduanya NULL. Migrasi mempertahankan pengguna lama beserta seluruh data mereka tanpa membuat password atau menautkannya ke pendaftar baru. Pengguna lama tanpa kredensial belum dapat login. Registrasi selalu membuat identitas baru dengan ID publik acak. Jangan mengekspor kolom autentikasi ke cadangan JSON.

### `sessions` dan `auth_limits`

Kedua tabel memakai `id`, `created_at` dan `updated_at` sesuai konvensi skema. Semua kolom di bawah wajib diisi.

| Tabel         | Kolom        | Tipe dan fungsi                                                        |
| ------------- | ------------ | ---------------------------------------------------------------------- |
| `sessions`    | `public_id`  | UUID unik untuk memilih sesi saat pencabutan.                          |
| `sessions`    | `user_id`    | integer FK ke `users.id`, ON DELETE CASCADE.                           |
| `sessions`    | `token_hash` | text unik berisi digest SHA-256 token acak.                            |
| `auth_limits` | `key_hash`   | text unik berisi digest jenis batas beserta email atau alamat koneksi. |
| `auth_limits` | `attempts`   | integer penghitung percobaan pada jendela aktif.                       |
| Keduanya      | `expires_at` | timestamptz terindeks untuk batas waktu dan pembersihan.               |

Indeks tambahan `sessions(user_id, expires_at)` mendukung daftar sesi aktif. Pencabutan menghapus baris. Penghitung dapat berlaku untuk email yang belum terdaftar sehingga tidak memiliki FK pengguna. Lihat [kebijakan sesi dan login](backend.md#pengamanan).

### `media_assets`

| Kolom           | Tipe        | Boleh NULL | Default atau ekspresi                                        |
| --------------- | ----------- | ---------- | ------------------------------------------------------------ |
| `id`            | integer     | Tidak      | Sequence tabel                                               |
| `user_id`       | integer     | Tidak      | —                                                            |
| `storage_key`   | text        | Tidak      | —                                                            |
| `original_name` | text        | Ya         | `NULL`                                                       |
| `mime_type`     | text        | Tidak      | —                                                            |
| `byte_size`     | bigint      | Ya         | `NULL`                                                       |
| `width`         | integer     | Ya         | `NULL`                                                       |
| `height`        | integer     | Ya         | `NULL`                                                       |
| `created_at`    | timestamptz | Tidak      | `CURRENT_TIMESTAMP`                                          |
| `updated_at`    | timestamptz | Tidak      | `CURRENT_TIMESTAMP`                                          |
| `jpeg_id`       | integer     | Ya         | Dihitung dari `id` jika MIME `image/jpeg`, selain itu `NULL` |

Satu baris per objek. `storage_key` unik global, tidak kosong dan tidak diawali URL HTTP(S) atau data URL. Simpan path stabil, jangan simpan URL bertanda tangan, Base64 atau kredensial. MIME harus berupa gambar, ukuran byte nonnegatif dan dimensi positif bila diisi. `created_at` mewakili waktu registrasi unggahan. `jpeg_id` merupakan kolom terhitung PostgreSQL dengan UNIQUE `(user_id, jpeg_id)` sebagai tujuan FK sampul. Hanya JPEG menghasilkan ID yang dapat dirujuk. Layanan media memvalidasi byte dan memakai UUID v4 dengan prefiks `jejak-media/v1/` untuk objek baru. Kunci lama dipertahankan.

### `albums`

| Kolom            | Tipe             | Boleh NULL | Default atau ekspresi |
| ---------------- | ---------------- | ---------- | --------------------- |
| `id`             | integer          | Tidak      | Sequence tabel        |
| `public_id`      | text             | Tidak      | —                     |
| `user_id`        | integer          | Tidak      | —                     |
| `parent_id`      | integer          | Ya         | `NULL`                |
| `name`           | text             | Tidak      | —                     |
| `position`       | integer          | Tidak      | —                     |
| `cover_zoom`     | double precision | Tidak      | `'1'`                 |
| `cover_x`        | double precision | Tidak      | `'50'`                |
| `cover_y`        | double precision | Tidak      | `'50'`                |
| `tone`           | smallint         | Ya         | `NULL`                |
| `created_at`     | timestamptz      | Tidak      | `CURRENT_TIMESTAMP`   |
| `updated_at`     | timestamptz      | Tidak      | `CURRENT_TIMESTAMP`   |
| `cover_photo_id` | integer          | Ya         | `NULL`                |
| `cover_asset_id` | integer          | Ya         | `NULL`                |

Urutan mengikuti daftar album per pengguna. Induk boleh kosong. FK ke album pemilik yang sama, CHECK terhadap diri sendiri dan trigger `check_album_path` mencegah siklus. Trigger AFTER menelusuri dan mengunci baris leluhur dengan FOR SHARE agar dua transaksi tidak membentuk siklus. Transaksi yang menemui deadlock atau konflik serialisasi perlu diulang secara utuh.

Zoom 1–2,5, X dan Y 0–100, tone 0–5 atau kosong untuk warna bawaan berdasarkan ID lama. Kedua kolom sumber sampul dapat kosong untuk mode otomatis. Maksimal satu terisi. Pasangan `(id, cover_photo_id)` mengacu ke UNIQUE `photos(album_id, id)` sehingga foto harus anggota langsung. Pasangan `(user_id, cover_asset_id)` mengacu ke `media_assets(user_id, jpeg_id)`.

### `photos`

| Kolom                | Tipe        | Boleh NULL | Default atau ekspresi |
| -------------------- | ----------- | ---------- | --------------------- |
| `id`                 | integer     | Tidak      | Sequence tabel        |
| `public_id`          | text        | Tidak      | —                     |
| `user_id`            | integer     | Tidak      | —                     |
| `album_id`           | integer     | Ya         | `NULL`                |
| `media_asset_id`     | integer     | Ya         | `NULL`                |
| `thumbnail_asset_id` | integer     | Ya         | `NULL`                |
| `sample`             | smallint    | Ya         | `NULL`                |
| `name`               | text        | Tidak      | —                     |
| `photo_date`         | date        | Tidak      | —                     |
| `file_date`          | date        | Ya         | `NULL`                |
| `date_source`        | text        | Ya         | `NULL`                |
| `position`           | integer     | Tidak      | —                     |
| `created_at`         | timestamptz | Tidak      | `CURRENT_TIMESTAMP`   |
| `updated_at`         | timestamptz | Tidak      | `CURRENT_TIMESTAMP`   |

Urutan global per pengguna. Album opsional, FK media asli dan miniatur mengarah ke `media_assets`. Harus ada tepat satu dari aset asli dan nomor sampel nonnegatif. `sample` terisi menandakan foto contoh statis. `photo_date` adalah tanggal linimasa, `file_date` menyimpan tanggal berkas sebelum dikoreksi. `date_source` menerima `file`, `capture` atau NULL. `created_at` mencatat waktu masuk koleksi. Memindahkan foto cukup memperbarui `album_id`.

### `stickers`

| Kolom            | Tipe        | Boleh NULL | Default atau ekspresi |
| ---------------- | ----------- | ---------- | --------------------- |
| `id`             | integer     | Tidak      | Sequence tabel        |
| `public_id`      | text        | Tidak      | —                     |
| `user_id`        | integer     | Tidak      | —                     |
| `media_asset_id` | integer     | Tidak      | —                     |
| `name`           | text        | Tidak      | —                     |
| `sticker_date`   | date        | Ya         | `NULL`                |
| `archived`       | boolean     | Tidak      | `false`               |
| `revision`       | integer     | Tidak      | `1`                   |
| `position`       | integer     | Tidak      | —                     |
| `created_at`     | timestamptz | Tidak      | `CURRENT_TIMESTAMP`   |
| `updated_at`     | timestamptz | Tidak      | `CURRENT_TIMESTAMP`   |

Urutan per pemilik. FK ke media wajib. Tanggal stiker lama boleh kosong. Aksi arsip mengubah `archived` menjadi true tanpa memutus referensi. Stiker simbol bawaan tersimpan sebagai isi item.

### `journals`

| Kolom        | Tipe        | Boleh NULL | Default atau ekspresi |
| ------------ | ----------- | ---------- | --------------------- |
| `id`         | integer     | Tidak      | Sequence tabel        |
| `public_id`  | text        | Tidak      | —                     |
| `user_id`    | integer     | Tidak      | —                     |
| `name`       | text        | Tidak      | —                     |
| `cover`      | text        | Tidak      | `'#465d48'`           |
| `paper`      | text        | Tidak      | `'plain'`             |
| `page_color` | text        | Tidak      | `'#fff9e9'`           |
| `is_demo`    | boolean     | Tidak      | `false`               |
| `revision`   | integer     | Tidak      | `1`                   |
| `position`   | integer     | Tidak      | —                     |
| `created_at` | timestamptz | Tidak      | `CURRENT_TIMESTAMP`   |
| `updated_at` | timestamptz | Tidak      | `CURRENT_TIMESTAMP`   |

Urutan per pengguna. Warna sampul, kertas, warna halaman dan penanda contoh mengikuti model jurnal. Backend perlu memastikan setidaknya satu jurnal dan satu spread per jurnal sebelum menyimpan arsip lengkap.

### `journal_spreads`

| Kolom            | Tipe        | Boleh NULL | Default atau ekspresi |
| ---------------- | ----------- | ---------- | --------------------- |
| `id`             | integer     | Tidak      | Sequence tabel        |
| `public_id`      | text        | Tidak      | —                     |
| `user_id`        | integer     | Tidak      | —                     |
| `journal_id`     | integer     | Tidak      | —                     |
| `title`          | text        | Ya         | `NULL`                |
| `position`       | integer     | Tidak      | —                     |
| `page_overrides` | jsonb       | Tidak      | `'{}'`                |
| `created_at`     | timestamptz | Tidak      | `CURRENT_TIMESTAMP`   |
| `updated_at`     | timestamptz | Tidak      | `CURRENT_TIMESTAMP`   |

FK ke jurnal dan urutan per jurnal. `page_overrides` berupa objek JSONB dengan kunci opsional `0` dan `1`. Nilainya objek, misalnya `{"0":{"paper":"plain","color":"#fff9e9"}}`. Halaman tanpa pengaturan mewarisi tampilan jurnal.

### `journal_items`

| Kolom        | Tipe             | Boleh NULL | Default atau ekspresi |
| ------------ | ---------------- | ---------- | --------------------- |
| `id`         | integer          | Tidak      | Sequence tabel        |
| `public_id`  | text             | Tidak      | —                     |
| `user_id`    | integer          | Tidak      | —                     |
| `spread_id`  | integer          | Tidak      | —                     |
| `photo_id`   | integer          | Ya         | `NULL`                |
| `sticker_id` | integer          | Ya         | `NULL`                |
| `item_type`  | text             | Tidak      | —                     |
| `page`       | smallint         | Tidak      | —                     |
| `layer`      | integer          | Tidak      | —                     |
| `x`          | double precision | Tidak      | —                     |
| `y`          | double precision | Tidak      | —                     |
| `width`      | double precision | Tidak      | —                     |
| `height`     | double precision | Ya         | `NULL`                |
| `rotation`   | double precision | Tidak      | `'0'`                 |
| `content`    | text             | Ya         | `NULL`                |
| `caption`    | text             | Ya         | `NULL`                |
| `hidden`     | boolean          | Tidak      | `false`               |
| `locked`     | boolean          | Tidak      | `false`               |
| `style`      | jsonb            | Tidak      | `'{}'`                |
| `created_at` | timestamptz      | Tidak      | `CURRENT_TIMESTAMP`   |
| `updated_at` | timestamptz      | Tidak      | `CURRENT_TIMESTAMP`   |

FK ke spread. Tipe yang diterima ialah `text`, `photo`, `label`, `tape`, `sticker`, `customSticker` dan `shape`. Hanya tipe photo yang wajib dan boleh memiliki `photo_id`. Aturan setara berlaku bagi customSticker dan `sticker_id`. Halaman kiri 0, kanan 1. Layer unik dalam satu spread, termasuk saat objek berpindah halaman. Koordinat dan ukuran relatif serta rotasi menggunakan double precision seperti Number JavaScript. Nilai tak hingga dan NaN ditolak. Tinggi boleh dihitung dari isi atau rasio.

`style` berupa objek JSONB, misalnya `{"font":"hand","size":7.5,"color":"#514739","bold":true}`. Pertahankan properti dinamis sesuai tipe, termasuk warna latar, `frame`, `photoRatio`, `cropX`, `cropY`, `fit`, `photoZoom`, `flipX`, `flipY`, `opacity`, `align`, `spacing`, `italic`, `underline`, `lineHeight`, `shape`, `ratio`, `stroke`, `strokeColor` dan `group` lokal. Backend harus menyaring kunci dan nilai gaya sebelum rendering. Simpan referensi entitas di kolom FK.

## Pemetaan arsip dan siklus hidup

| IndexedDB atau cadangan v2/v3                        | Tujuan relasional                                                                                                                                                            |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `state.journals[]` → `spreads[]` → `items[]`         | `journals` → `journal_spreads` → `journal_items`. Petakan `pageColor`, `isDemo`, `pageOverrides` ke snake_case.                                                              |
| `item.type, text, photo, stickerId, w, h, rot`       | `item_type, content, photo_id, sticker_id, width, height, rotation`. Pertahankan x, y, page, caption, hidden dan locked. Indeks array menjadi layer.                         |
| `albums[].parentId, coverPhoto, coverImage`          | `parent_id, cover_photo_id, cover_asset_id`. Muat induk dahulu, lalu foto dan terakhir tautan sampul. Peta zoom dan posisi memakai snake_case.                               |
| `photos[].album, date, fileDate, dateSource, sample` | Album kosong menjadi NULL, tanggal menjadi `photo_date` dan `file_date`, sumber menjadi `date_source`. Konversi `isDemo` berdasarkan sampel.                                 |
| `photos[].data, thumb` dan gambar sampul atau stiker | Gunakan [API media privat](media.md) untuk membuat aset asli dan turunannya. Impor arsip lokal tetap terpisah.                                                               |
| `stickers[].date, archived`                          | `sticker_date, archived`. Koleksi yang absen di v2 setara daftar kosong.                                                                                                     |
| `active, spread, leafSide`                           | Posisi baca tersimpan dalam cadangan lama. Tetap di klien pada tahap ini. Impor mendatang perlu menyimpannya terpisah jika posisi harus mengikuti pengguna lintas perangkat. |

Modal, drawer, hover, pilihan, toolbar, status loading, pratinjau, posisi drag sementara, clipboard, undo dan redo tetap lokal. Pertahankan validasi `src/model/core.js` saat menyiapkan impor. Periksa juga nama saudara setelah trim dan pelipatan huruf lokal Indonesia, aturan khusus demo, kelengkapan arsip, rentang gaya dan tanggal kalender. PostgreSQL akan menolak tanggal semu yang cocok pola teks tetapi tidak ada di kalender.

| Operasi                                                                | Perilaku                                                                                                                                                                                                           |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Hapus pengguna, media yang dirujuk, foto atau stiker yang dipakai item | RESTRICT. Lepas referensi secara sengaja dahulu.                                                                                                                                                                   |
| Hapus album yang mempunyai anak atau foto                              | RESTRICT. Pindahkan isi dahulu. Menghapus album kosong mempertahankan aset sampul.                                                                                                                                 |
| Hapus jurnal atau spread                                               | CASCADE dari jurnal ke spread lalu item. Menghapus item tidak menyentuh media, foto maupun stiker.                                                                                                                 |
| Hapus atau pindahkan foto sampul                                       | Trigger BEFORE `reset_photo_cover` melepas referensi asal dan mengembalikan zoom ke 1 serta posisi ke 50/50. FK sampul memakai NO ACTION untuk update dan delete. Bila operasi gagal seluruh perubahan dibatalkan. |

FK lain memakai ON UPDATE RESTRICT. SET NULL pada semua kolom FK gabungan dapat mengosongkan ID wajib dan tidak memulihkan posisi sampul. Tidak ada penghapusan file fisik otomatis atau soft delete umum.

### Indeks

PK dan UNIQUE sudah menyediakan indeks B-tree untuk pencarian ID, urutan koleksi, urutan spread, layer dan storage key. Pasangan `(album_id, id)` pada foto juga melayani daftar anggota album. Filter dua sisi halaman setelah pemilihan spread menggunakan `(spread_id, layer)`. Indeks tambahan mendukung kueri berikut.

- `albums(user_id, parent_id, position)` untuk navigasi anak dan `photos(user_id, photo_date, id)` untuk linimasa dengan pemecah seri stabil.
- `(user_id, cover_asset_id)` pada album, `(user_id, media_asset_id)` pada foto dan stiker, serta `(user_id, thumbnail_asset_id)` pada foto untuk pencarian referensi media.
- `(user_id, photo_id)` dan `(user_id, sticker_id)` pada item untuk pemeriksaan pemakaian. Tidak ada pencarian dalam JSONB yang memerlukan GIN.

## Urutan migrasi

Knexfile pertama dihasilkan dengan `npm exec -- knex init --cwd ./src/database`. Tabel berikut mencatat generator aktual dalam urutan nama file di `src/database/migrations/`. Jangan jalankan kembali generator untuk berkas yang sudah ada.

| No. | Perintah generator                                      | File                                                                                                                          | Tanggung jawab                      | Bergantung pada |
| --- | ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- | --------------- |
| 1   | `npm run migrate:make -- create_users`                  | [20261220064210_create_users.js](../src/database/migrations/20261220064210_create_users.js)                                   | Identitas pemilik                   | —               |
| 2   | `npm run migrate:make -- create_media_assets`           | [20261220064250_create_media_assets.js](../src/database/migrations/20261220064250_create_media_assets.js)                     | Metadata objek gambar               | 1               |
| 3   | `npm run migrate:make -- create_albums`                 | [20261220064324_create_albums.js](../src/database/migrations/20261220064324_create_albums.js)                                 | Hierarki dan tata letak sampul      | 1               |
| 4   | `npm run migrate:make -- create_photos`                 | [20261220064353_create_photos.js](../src/database/migrations/20261220064353_create_photos.js)                                 | Foto, tanggal dan keanggotaan album | 1–3             |
| 5   | `npm run migrate:make -- add_album_covers`              | [20261220064420_add_album_covers.js](../src/database/migrations/20261220064420_add_album_covers.js)                           | Sumber sampul dan reset saat pindah | 2–4             |
| 6   | `npm run migrate:make -- create_stickers`               | [20261220064452_create_stickers.js](../src/database/migrations/20261220064452_create_stickers.js)                             | Stiker pribadi                      | 1–2             |
| 7   | `npm run migrate:make -- create_journals`               | [20261220064515_create_journals.js](../src/database/migrations/20261220064515_create_journals.js)                             | Jurnal dan tema                     | 1               |
| 8   | `npm run migrate:make -- create_journal_spreads`        | [20261220064540_create_journal_spreads.js](../src/database/migrations/20261220064540_create_journal_spreads.js)               | Pasangan halaman                    | 7               |
| 9   | `npm run migrate:make -- create_journal_items`          | [20261220064604_create_journal_items.js](../src/database/migrations/20261220064604_create_journal_items.js)                   | Objek editor dan urutan layer       | 4, 6, 8         |
| 10  | `npm run migrate:make -- create_local_archive`          | [20261220134529_create_local_archive.js](../src/database/migrations/20261220134529_create_local_archive.js)                   | Pembuatan atau adopsi arsip JSONB   | —               |
| 11  | `npm run migrate:make -- add_account_auth`              | [20261220160443_add_account_auth.js](../src/database/migrations/20261220160443_add_account_auth.js)                           | Kredensial, sesi dan pembatasan     | 1               |
| 12  | `npm run migrate:make -- add_journal_sticker_revisions` | [20261220170654_add_journal_sticker_revisions.js](../src/database/migrations/20261220170654_add_journal_sticker_revisions.js) | Revisi jurnal dan stiker            | 6–7             |
| 13  | `npm run migrate:make -- add_archive_imports`           | [20261220214017_add_archive_imports.js](../src/database/migrations/20261220214017_add_archive_imports.js)                     | Pemulihan dan bukti migrasi akun    | 1               |

Migrasi 13 menambah `archive_imports` dengan ID, pemilik, daftar kunci sementara, digest, penanda halaman dan stempel waktu. Indeks unik parsial membatasi satu hasil per akun. Rollback menghapus bukti dan penanda halaman setelah semua unggahan tertunda dibersihkan. Arsip relasional dan media tetap ada. Lihat [migrasi akun](migrasi-akun.md).

Migrasi 12 memberi baris baru dan lama revisi awal 1. [API jurnal](jurnal-dan-editor.md) memeriksa revisi setelah mengunci pemilik lalu menaikkannya dalam transaksi penulisan. Rollback 12 melepas dua kolom revisi tanpa menghapus jurnal atau stiker. Setelah penerapan ulang, muat ulang data semua klien karena nomor revisi dimulai kembali.

Rollback migrasi 11 menghapus kredensial, sesi dan penghitung, tetapi mempertahankan baris `users` dan data arsip. Uji hanya pada klaster terisolasi. Untuk pemulihan akun diperlukan cadangan PostgreSQL yang diamankan terpisah dari cadangan arsip JSON. Cabut sesi hasil pemulihan sebelum membuka kembali akses.

Knex memakai transaksi bawaan. `up` membangun objek, `down` membongkarnya dalam urutan terbalik. Schema Builder menangani tabel, skema, FK, CHECK dan indeks. Migrasi menggunakan SQL PostgreSQL untuk fungsi, trigger, ekspresi kolom terhitung, nilai bawaan waktu dan penguncian tabel. Ketika tabel dihapus, PostgreSQL menghapus trigger tabel sebelum fungsi dilepas. Trigger reset dihapus secara eksplisit karena tabel foto masih ada saat rollback sampul. Penghapusan skema tidak memakai CASCADE.

### Perintah operasional

Jalankan dari root melalui Command Prompt atau terminal kompatibel. Tambahkan `-- --env test` untuk CLI yang menargetkan database pengujian tersendiri.

| Perintah                                          | Tujuan                                                                                                                  |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `npm run knex -- --version`                       | Periksa versi lokal.                                                                                                    |
| `npm run migrate:make -- nama_perubahan`          | Ganti nama deskriptif tanpa ekstensi dan timestamp. Baca hasil generator, isi kedua fungsi, uji di database terisolasi. |
| `npm run migrate:list`                            | Lihat status file.                                                                                                      |
| `npm run migrate`                                 | Terapkan yang tertunda.                                                                                                 |
| `npm run migrate:down` / `npm run migrate:up`     | Batalkan satu migrasi terakhir atau jalankan migrasi berikutnya.                                                        |
| `npm run migrate:rollback`                        | Batalkan batch terakhir.                                                                                                |
| `npm run migrate:rollback:all -- --env test`      | Batalkan semua migrasi hanya di database uji yang aman dikosongkan.                                                     |
| `npm run seed:make -- nama_seed` / `npm run seed` | Buat seed hanya bila perlu, atau jalankan semua seed. Seed paket penyimpanan aman diulang.                              |

Rollback bisa menghapus data. Cadangkan database dan verifikasi target lebih dahulu. Jangan mengubah berkas yang telah diterapkan bersama, menyunting riwayat Knex secara manual atau menjalankan unlock tanpa investigasi.

## Pengujian dan pemeriksaan

- `npm run test:db` memerlukan `initdb` dan `pg_ctl` di PATH serta akun OS yang dapat membuat klaster. Tes mengesampingkan URL dari lingkungan dengan klaster SCRAM sementara di loopback pada port dinamis. Tes memeriksa server, database kosong, riwayat, katalog, constraint, pemindahan serentak, rollback satu langkah, batch, rollback penuh dan migrasi ulang. Pool ditutup dan klaster dibersihkan. Tidak diperlukan kredensial pengguna.
- `npm run test:postgres` menguji adopsi arsip, integritas JSONB, pemulihan cadangan dan konflik API di klaster lain. `npm test` dan `npm run check` berjalan tanpa PostgreSQL.
- Di DBeaver buat koneksi PostgreSQL ke database pengembangan menggunakan host, port, database, pengguna dan TLS yang sesuai konfigurasi lokal. Uji koneksi lalu segarkan **Schemas → life_archive → Tables**. Periksa kolom, constraints, foreign keys, indexes dan triggers pada tabel. Periksa **Functions** pada skema dan riwayat di **public → Tables → knex_migrations**. Klaster otomatis sudah berhenti setelah tes.

### Pemecahan masalah

| Gejala                              | Pemeriksaan                                                                                                   |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| URL kosong atau tidak valid         | Periksa file root, lingkungan, encoding, port dan ketiadaan parameter URI. Hindari menyalin nilai URL ke log. |
| TLS gagal                           | Pastikan CA dipercaya dan hostname sesuai sertifikat. Pertahankan verifikasi sertifikat.                      |
| Tidak ada izin atau skema sudah ada | Pastikan hak CREATE dan target sudah benar. Bandingkan riwayat dengan file, jangan menimpa skema lain.        |
| FK ditolak atau posisi bentrok      | Periksa pemilik, induk, sumber sampul, keunikan ID dan posisi akhir transaksi.                                |
| Server dev meminta migrasi          | Jalankan `npm run migrate` untuk kedua skema.                                                                 |
| Program PostgreSQL tidak ditemukan  | Pasang server PostgreSQL lokal dan sertakan direktori bin di PATH. Paket npm pg hanya driver.                 |

## Referensi resmi

Lihat [instalasi Knex](https://knexjs.org/guide/), [migrasi dan seed](https://knexjs.org/guide/migrations.html), [Schema Builder](https://knexjs.org/guide/schema-builder.html), [Query Builder](https://knexjs.org/guide/query-builder.html) dan [transaksi](https://knexjs.org/guide/transactions.html). Untuk koneksi dan tipe data gunakan [TLS pg](https://node-postgres.com/features/ssl), [tipe pg](https://node-postgres.com/features/types), [constraint PostgreSQL 17](https://www.postgresql.org/docs/17/ddl-constraints.html) dan [visibilitas trigger](https://www.postgresql.org/docs/17/trigger-datachanges.html). Konfigurasi paket mengikuti [Node.js](https://nodejs.org/api/packages.html) dan [npm install](https://docs.npmjs.com/cli/v10/commands/npm-install/).

## Tabel perjalanan

| Urutan | Perintah pembuatan                               | Berkas                                                                                                          | Isi                                           |
| ------ | ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| 14     | `npm run migrate:make -- create_local_journey`   | [20261223124808_create_local_journey.js](../src/database/migrations/20261223124808_create_local_journey.js)     | `places`, `visits`, `tracks` JSONB di `jejak` |
| 15     | `npm run migrate:make -- create_account_journey` | [20261223124809_create_account_journey.js](../src/database/migrations/20261223124809_create_account_journey.js) | Tabel relasional perjalanan di `life_archive` |

Pada `life_archive`, kunci gabungan `(user_id, id)` mencegah kunjungan menunjuk tempat, foto atau jurnal akun lain. `visit_photos` dan `visit_journals` ikut terhapus bersama salah satu sisinya, sedangkan foto dan jurnal tidak ikut terhapus bersama kunjungan. `visits` menyimpan instan UTC dan zona, atau tanggal saja tanpa jam. `journey_revisions` menyimpan revisi per pemilik. Rollback kedua migrasi ditolak selama tabelnya berisi data.

## Tabel penyimpanan dan langganan

Migrasi 16 sampai 18 menambah lokasi media, langganan dan pekerjaan. Isi serta aturan rollback ada di [penyimpanan](penyimpanan.md#skema). Ketiganya hanya mengubah `life_archive`. Baris `media_assets` lama mendapat peran bila hubungannya jelas dan tetap tanpa lokasi sampai operator menjalankan `npm run storage -- identify`.
