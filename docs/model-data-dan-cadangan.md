# Model data, penyimpanan, dan cadangan

Dokumen ini mendeskripsikan bentuk data yang digunakan saat ini. Ini bukan kontrak skema formal untuk pihak ketiga; perubahan tetap harus menjaga cadangan lama yang didukung.

## Penyimpanan aktif

| Komponen                   | Nilai saat ini                                                          |
| -------------------------- | ----------------------------------------------------------------------- |
| Server lokal (`dev`)       | PostgreSQL dengan skema `jejak`, satu arsip per database.               |
| HTML mandiri dan `preview` | IndexedDB `jejak-life-archive-v1`, versi `1`.                           |
| Object store dan key       | `archive` dengan key `current`.                                         |
| Isi key                    | Objek `session.state` secara utuh.                                      |
| Cadangan unduhan           | JSON `{ "version": 4, "state": ... }`.                                  |
| Pemulihan yang diterima    | Versi cadangan `2`, `3` dan `4`, jika `state` lolos `validateBackup()`. |

Mode akun membaca data relasional melalui Hapi. Selama berjalan, state memuat referensi `jejak-media:<uuid>`, bukan gambar. Ekspor portabel versi 4 mengambil setiap gambar asli dari tempatnya dan menulisnya sebagai data URL, sehingga berkas cadangan tetap berdiri sendiri. Bila ada gambar yang tidak dapat dibaca, berkas ditandai tidak lengkap beserta daftarnya. ID sesi, revisi dan peta aset berada di luar state. Penggantian arsip melalui JSON tersedia pada dua mode lokal. [Migrasi akun](migrasi-akun.md) menerima salinan dari IndexedDB atau JSON versi 2, 3 dan 4 dengan konfirmasi pada akun kosong.

## Skema PostgreSQL

`jejak.archive` menyimpan metadata state, waktu simpan dan revisi. Revisi 0 berarti database belum diisi. Setiap jurnal, album, foto dan stiker disimpan sebagai dokumen JSONB dengan posisi dalam tabel `journals`, `albums`, `photos` dan `stickers`. Spread dan objek halaman tetap berada dalam jurnal. Foreign key tertunda sampai commit agar induk album, pemilik foto dan foto sampul bisa diganti sekaligus. Stiker yang absen pada cadangan lama dibaca sebagai daftar kosong.

GET mengambil satu snapshot. PUT memvalidasi arsip, menaikkan revisi jika cocok, lalu memperbarui koleksi dalam satu transaksi. Kesalahan membatalkan seluruh transaksi. Batas permintaan 64 MiB. PUT dapat menyebut koleksi gambar yang tidak berubah dalam `reuse`. Server mengambil koleksi itu dari revisi yang sama lalu memvalidasi seluruh arsip sebelum commit. Versi cadangan, skema IndexedDB, migrasi Knex dan nomor revisi arsip berdiri sendiri.

`npm run migrate` menerapkan migrasi dari `src/database/migrations/`. Knex memeriksa riwayat `jejak.migrations` saat [mengadopsi arsip lama](database.md#adopsi-arsip-lokal). Buat berkas dengan `npm run migrate:make -- nama_perubahan`. Pertahankan berkas yang sudah diterapkan. Gunakan migrasi baru untuk koreksi dan cadangkan database sebelum pembaruan.

## Entitas utama

| Entitas        | Atribut pokok                                                                                                 | Hubungan                                                                   |
| -------------- | ------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| State          | `journals`, `photos`, `albums`, `active`, `spread`; opsional `stickers`, `leafSide`                           | `active` menunjuk jurnal aktif; `spread` menunjuk indeks spread.           |
| Jurnal         | `id`, `name`, `cover`, `paper`, `pageColor`, `spreads[]`                                                      | Satu jurnal memiliki minimal satu spread.                                  |
| Spread         | `id`, `title`, `items[]`; dapat memiliki `pageOverrides`                                                      | Setiap spread memuat dua halaman, bernomor `0` dan `1` di objeknya.        |
| Objek halaman  | `id`, `type`, `page`, `x`, `y`, `w`, serta atribut khusus jenis                                               | Foto menunjuk `photos[].id`; stiker pribadi menunjuk `stickers[].id`.      |
| Foto           | `id`, `name`, `date`, `album`; foto pribadi memiliki `data`, dapat memiliki `thumb`, `fileDate`, `dateSource` | `album` menunjuk tepat satu album langsung atau kosong untuk Ruang Tunggu. |
| Album          | `id`, `name`, opsional `parentId`, `tone`, `coverPhoto`/`coverImage`, posisi/zoom sampul                      | `parentId` menunjuk album induk; graf album tidak boleh bersiklus.         |
| Stiker pribadi | `id`, `name`, `data`                                                                                          | `data` berupa data URL gambar; koleksi dapat belum ada pada arsip lama.    |

Jenis objek halaman yang dikenali validator saat ini: `text`, `photo`, `label`, `tape`, `sticker`, `customSticker`, dan `shape`. Posisi/ukuran inti disimpan sebagai angka relatif terhadap halaman. Foto contoh memakai `isDemo`/`sample` dan aset bawaan; foto pribadi menyimpan gambar sebagai data URL di state. Nilai `date` memakai bentuk `YYYY-MM-DD`.

## Validasi dan batasnya

Pemulihan berkas memakai `validateBackup()` di `src/model/core.js`: memeriksa susunan dasar, ID unik, referensi foto/stiker, tanggal foto, serta hubungan album dan sampul. Antarmuka hanya menerima wrapper versi 2 atau 3. Saat membuka IndexedDB, aplikasi memakai `basicState()`, yaitu pemeriksaan struktur yang lebih ringan; ini tidak sama dengan validasi cadangan penuh.

Cadangan hanya memuat `session.state`. Pilihan objek, mode baca, posisi dialog, undo/redo, dan koneksi IndexedDB adalah state sesi dan tidak dipulihkan. Pemulihan **mengganti** arsip aktif, bukan menggabungkan dua arsip. Jika penyimpanan lokal gagal, perubahan mungkin hanya ada selama tab terbuka; unduh cadangan dan periksa status sebelum menutup tab.

## Prosedur perubahan skema yang diusulkan

1. Jelaskan field baru, nilai bawaan untuk data lama, dan dampak pada semua referensi di dokumen ini sebelum mengubah kode.
2. Pertahankan pembacaan cadangan versi 2, 3 dan 4, atau catat keputusan penghentian dukungan secara eksplisit. Bila format ekspor berubah, naikkan versi berkas dan sediakan migrasi saat pemulihan.
3. Bila struktur IndexedDB berubah, naikkan versi database dan migrasikan data di `onupgradeneeded`; jangan menimpa key `current` sebelum data lama dapat dibaca serta diuji.
4. Tambahkan fixture sintetis untuk versi lama dan versi baru. Uji impor, pemulihan, simpan, muat ulang, lalu ekspor kembali. Periksa jumlah entitas, referensi, sampul, foto, dan stiker.
5. Uji juga berkas rusak, referensi hilang, album bersiklus, dan keadaan storage penuh/gagal. Arsip aktif harus tetap utuh ketika berkas pemulihan ditolak.
6. Perbarui PRD, alur pengguna, rencana pengujian, dan petunjuk rilis pada perubahan yang sama.

Fixture pengujian harus berupa data buatan; jangan simpan cadangan pribadi di repositori atau paket distribusi.

## Studio editorial (versi 5)

Lihat [kontrak editor](studio-editorial.md#kontrak-data-dan-api). Pembaca menerima versi 2–5. Bila objek menyertakan scope atau art, ekspor memakai v5. Arsip tanpa keduanya tetap diekspor sebagai v4.

## Tempat, kunjungan dan lintasan (versi 4)

Arsip menambah tiga koleksi yang divalidasi oleh `src/model/journey.js`. Cadangan versi 2, 3 dan 4 tetap dapat dipulihkan dan menghasilkan koleksi kosong. Versi 4 ditolak oleh aplikasi lama.

| Koleksi  | Isi                                                                                                                         |
| -------- | --------------------------------------------------------------------------------------------------------------------------- |
| `places` | `id`, `name`, `region`, `lat`, `lon` (WGS84), `provider` dan `providerId`                                                   |
| `visits` | `id`, `place`, `start`, `end`, `precision` (`time` atau `date`), `zone`, `source`, `sourceId`, `note`, `photos`, `journals` |
| `tracks` | `id`, `source`, `sourceId` dan `points` berisi `[milidetik UTC, lintang, bujur, akurasi]`                                   |

Baris tidak diubah di tempat. Setiap koreksi mengganti objeknya, sehingga undo dan penghitungan perubahan cukup membandingkan referensi. Menghapus foto atau jurnal hanya memutus tautannya. Berkas cadangan dapat memuat riwayat lokasi pribadi.
