# Arsitektur aplikasi

## Gambaran umum

[Refaktor React](refactor-react.md) memetakan sepuluh tampilan TSX, pengendali fitur, state dan jalur build. App.tsx memasang satu root. HashRouter mengelola riwayat tampilan utama. scripts/web.js membangun dokumen HTTP di memori tanpa Vite dev server. Adapter peta daring hanya didaftarkan pada entry HTTP.

JEJAK menyimpan arsip melalui server Node dan PostgreSQL saat dijalankan dengan `npm run dev`. HTML mandiri dan `npm run preview` menggunakan IndexedDB. Kode aplikasi berada di `src/`. `preview.html` dihasilkan dari proses build.

```mermaid
flowchart TD
  T[Komponen React dan aset] --> B[esbuild]
  T --> V[Vite]
  V --> W[Server HTTP]
  W --> U
  B --> H[preview.html mandiri]
  H --> U[Antarmuka browser]
  U --> S[session.state]
  S -->|Mandiri| I[(IndexedDB lokal)]
  S -->|Server| A[API arsip Node]
  A --> P[(PostgreSQL)]
  S -->|Akun| HAPI[API Hapi]
  HAPI --> L[(life_archive dan media privat)]
  S --> J[Cadangan JSON]
  J --> S
```

Server menandai mode PostgreSQL pada HTML respons. Klien memakai GET dan PUT ke `/api/archive` pada asal yang sama. API memeriksa Host, Origin bila ada, dan header khusus. Server dibatasi pada loopback dan tidak menyediakan akun atau isolasi pengguna. Jika database gagal dibaca, aplikasi menampilkan peringatan dan menahan penulisan untuk melindungi arsip lama.

[Backend akun Hapi](backend.md) berjalan sebagai proses terpisah melalui `npm run api`. Modul `auth/` memakai identitas `life_archive.users`, sesi PostgreSQL dan strategi autentikasi bawaan server. `ownership.js` mengambil ID internal dari kredensial yang divalidasi Hapi. Modul `profile/` memakai ID tersebut untuk membatasi pembacaan dan perubahan nama pada baris `users` milik pemegang sesi. Browser memilih jalur penyimpanan dari halaman yang disajikan server. Kedua proses Node memakai modul Knex yang sama, masing-masing dengan satu pool sendiri.

## Mode akun dan batas sesi

`scripts/api.js` membangun HTML akun di memori. `src/account/main.ts` memeriksa sesi, memuat profil dan membaca data sebelum memanggil `mount` di `src/main.js`. HTML mandiri memakai entry point lokal dan tidak memuat klien Hapi. Kedua jalur memakai editor, histori, antrean simpan, serta ekspor yang sama.

- `src/storage/account/client.js` menangani JSON, byte gambar, cookie same-origin, header sesi, batas waktu dan kesalahan. Cookie tetap HttpOnly. Pergantian sesi mengunci editor. Hanya masuk kembali sebagai pemilik yang sama dapat melanjutkan pekerjaan lama. Keluar memuat ulang dokumen untuk membersihkan histori, clipboard dan gambar.
- `src/storage/account/store.js` menyalin state untuk setiap giliran simpan. Adapter membuat album dan referensi media, menyimpan perubahan jurnal, lalu menghapus referensi yang tidak dipakai setelah undo. Setiap respons memperbarui peta ID dan revisi secara terpisah. Foto dibaca per halaman dan penghapusan hanya berasal dari mutasi eksplisit di `src/model/removals.js`. Perubahan saat operasi berlangsung mendapat giliran berikutnya. Konflik tidak diselesaikan dengan menimpa revisi server.
- Setiap permintaan tulis akun merupakan transaksi tersendiri. Ketika koneksi gagal, sebagian operasi mungkin sudah berhasil. Jika hasil mutasi koleksi tidak diketahui, adapter memeriksa ulang daftar beserta revisi atau metadata sebelum mencoba lagi. Perbedaan menghentikan penulisan untuk mencegah kiriman ganda. Cadangan versi 4 membaca seluruh halaman dan mengambil media satu per satu. Media yang gagal dilaporkan dan cadangan ditandai tidak lengkap. Muat ulang membuka posisi awal migrasi jika masih tersedia, atau jurnal pertama. Posisi baca, zoom, pilihan dan histori hanya berlaku selama sesi editor.

`src/account/migration.ts` menangani pilihan sumber dan pemeriksaan hasil. `src/server/account/migration/` menyimpan seluruh [migrasi akun](migrasi-akun.md) dalam satu transaksi arsip dengan pencatatan khusus untuk pemulihan media.

## Peta modul

| Lokasi                                                          | Peran                                                                                         |
| --------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `src/main.js`                                                   | Memasang UI React lalu memulai pemuatan arsip.                                                |
| `src/model/core.js`, `defaults.js`, `items.js`                  | Operasi model yang dapat diuji tanpa DOM, data awal, dan pembuat objek halaman.               |
| `src/model/session.ts`, `history.ts`, `queries.ts`              | State aktif, histori perubahan, dan akses data lintas fitur.                                  |
| `src/journal/`, `src/editor/`, `src/reader/`                    | Navigasi jurnal, editor halaman, dan mode baca dengan [tema desktop](tema-mode-baca.md).      |
| `src/albums/`, `src/photos/`                                    | Hierarki album, impor, arsip foto, tanggal, dan penempatan ke jurnal.                         |
| `src/stickers/`, `src/fonts/`                                   | Pembuatan stiker dan pilihan font.                                                            |
| `src/storage/`                                                  | Antrean simpan, klien HTTP, IndexedDB, ekspor dan pemulihan JSON.                             |
| `src/server/api.js`, `src/server/archive.js`                    | API lokal dan akses transaksional ke arsip JSONB.                                             |
| `src/server/account/`                                           | Factory Hapi, siklus hidup, respons dan modul fitur backend akun.                             |
| `src/server/account/media/`                                     | [Media privat](media.md), validasi gambar, metadata, adapter lokal dan S3, serta pembersihan. |
| `src/server/account/storage/`, `billing/`                       | [Koneksi Drive, Cloud, kuota, pemindahan, worker dan langganan](penyimpanan.md).              |
| `src/cloud/`                                                    | Panel penyimpanan bersama untuk akun dan simulasi luring.                                     |
| `src/database/`                                                 | Koneksi Knex bersama dan migrasi kedua skema PostgreSQL.                                      |
| `src/ui/`, `src/shared/`                                        | Render, dialog, menu, notifikasi, serta utilitas bersama.                                     |
| `src/shell.html.in`, `src/views/`, `src/styles/`, `src/assets/` | Shell HTML, komponen React, CSS, font, lisensi, dan gambar contoh.                            |
| `scripts/`, `tests/`                                            | Build, server lokal, konfigurasi Node, dan tes otomatis.                                      |

## Komponen, pengendali dan mesin

- Komponen `.tsx` memiliki markup, teks, nilai isian dan event. Komponen boleh mengimpor pengendali.
- Pengendali `.ts` memiliki aturan bisnis dan menerbitkan snapshot lewat `signal()` di `src/app/signal.ts`, yaitu satu store Zustand per tampilan. Pengendali tidak mengimpor `.tsx`.
- Mesin memiliki satu bagian DOM atau piksel yang jelas: seret objek, pembalikan halaman, suasana baca, kanvas stiker, bumi dan denah. Mesin dipasang lewat `useEffect` dan mengembalikan fungsi pelepas.
- Dokumen arsip hanya ada di `session.state`. TanStack Query hanya menyimpan jawaban server yang bukan bagian arsip.

Rinciannya ada di [matriks migrasi React](refactor-react.md).

## Aliran perubahan data

1. Interaksi pengguna masuk melalui pengendali fitur di `src/`.
2. Perubahan yang dapat diurungkan umumnya melalui `change()` di `src/model/history.ts`: state disalin ke histori, mutasi diterapkan, `save()` dipanggil, lalu tampilan dirender ulang.
3. `src/storage/archive.js` mengantrekan penyimpanan `session.state` dan memperbarui status setelah transaksi selesai. PUT membawa state dan nomor revisi hasil pembacaan atau penyimpanan terakhir. Konflik menghasilkan HTTP 409. State UI sementara, revisi, koneksi database, pilihan objek, dan histori tidak masuk cadangan.
4. `src/storage/backup.ts` mengunduh `session.state` sebagai JSON atau memvalidasi JSON masuk sebelum mengganti state aktif.

Jalur impor foto membaca berkas menjadi data URL di browser dan membuat thumbnail. Karena data gambar ikut dalam state, ukuran arsip dapat meningkat seiring jumlah foto; pengukuran batas praktis masih menjadi pekerjaan produk.

Mode akun tidak memuat gambar ke state. State memakai `jejak-media:<uuid>`. `src/storage/account/loader.js` mengambil varian sesuai kebutuhan, membatasi paralelisme dan cache, serta melepas Blob URL ketika keluar. Validasi cadangan portabel tetap menolak referensi ini.

Jalur media akun memakai autentikasi Hapi dan `media_assets` di `life_archive`. Modul `src/shared/image-settings.js` menyamakan ukuran dan kualitas JPEG untuk impor lokal dan server. Konfigurasi adapter serta pemrosesan Sharp hanya ada pada proses Node.

Modul `src/server/account/albums/` dan `photos/` memakai transaksi bersama di `collection.js` untuk mengurutkan penulisan per akun. Keduanya memakai ID dari strategi sesi. Modul murni `src/model/gallery.js` berbagi palet, aturan perbandingan nama, pengurutan foto dan kelompok Linimasa dengan browser. Data contoh berasal dari `src/model/defaults.js`. Lihat [kontrak album dan foto](album-dan-foto.md).

Modul `src/server/account/journals/` dan `stickers/` menggunakan transaksi pemilik yang sama. Revisi jurnal meliputi semua spread dan item. Revisi stiker berdiri sendiri. `src/model/items.js` menyediakan template awal dan penyalinan grup bagi browser dan server. [Kontrak jurnal dan editor](jurnal-dan-editor.md) menjelaskan pemetaan ID publik, layer dan gaya. Histori serta pilihan editor tetap lokal.

## Build dan batas kepercayaan

- `scripts/compile.js` membundel `src/main.js` dan `src/styles/main.css` dengan esbuild, menyisipkannya ke templat HTML, lalu menanam font serta gambar contoh sebagai data URL.
- Build memvalidasi modul klien di src/ dan dependensi browser yang diizinkan. Modul server, database dan berkas .env ditolak. Tes memastikan HTML tidak memuat variabel proses Node atau tautan CSS/JavaScript eksternal.
- `scripts/config.cjs` memuat `.env` sekali per proses Node. Server membaca `JEJAK_PORT`. `src/database/knexfile.js` memvalidasi konfigurasi PostgreSQL. Mode pratinjau tidak membuka koneksi database. Modul server tidak boleh masuk bundle browser.
- `preview.html` ditulis atomik oleh build. Jalankan `npm run build` setelah mengubah `src/`; perubahan manual pada hasil build akan tertimpa.

## Aturan saat menambah fitur

Tempatkan perilaku pada modul fitur yang relevan, gunakan `src/shared/` hanya untuk utilitas yang dipakai lintas fitur, dan pertahankan impor tanpa siklus. Tambah atau ubah templat di `src/views/`, CSS di `src/styles/`, dan aset di `src/assets/`. Setiap perubahan antarmuka, logika, atau aset harus diikuti pembaruan `preview.html` melalui build dan pemeriksaan di [rencana pengujian](rencana-pengujian.md).

## Linimasa bumi

Ada dua entry browser untuk penyimpanan lokal. `src/main.js` menjadi `preview.html`. `src/main-online.js` menambahkan `src/timeline/online/` dan hanya dilayani `scripts/dev.js`. Entry akun juga mendaftarkannya. Konfigurasi dan layanan rute berada di `src/server/maps/`. Lihat [peta jalan](peta-daring.md).

`render.ts` memanggil `src/timeline/stage.js`, yang memasang satu loop render saat Linimasa terlihat dan melepas semua sumber daya saat ditinggalkan. Wadahnya terpisah dari `archiveContent`. Pustaka 3D dan pembaca metadata foto masuk lewat `src/vendor/`, bukan dari `node_modules`. Pembagian modul dan langkah vendor ada di [Linimasa bumi](linimasa-bumi.md).
