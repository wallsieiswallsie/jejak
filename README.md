# JEJAK — Life Archive

Paket pengembangan mandiri dari JEJAK versi 6. Jurnal, album bertingkat, sampul, editor, stiker, linimasa, dan mode baca berjalan di browser. Paket berisi aset bawaan dan jurnal contoh Bandung. Data pribadi dari situs tidak disalin.

Rancangan PRD, alur pengguna, arsitektur, model data, pengujian, dan rencana rilis tersedia di [folder dokumentasi](docs/README.md).

Knex mengelola skema arsip lokal `jejak` dan fondasi relasional multi-pengguna `life_archive` dalam satu riwayat. Server lokal membaca skema `jejak`. Mode akun membaca `life_archive`. Tidak ada penyalinan data antarskema. Untuk database yang sudah terisi, cadangkan dahulu dan ikuti [panduan adopsi arsip](docs/database.md#adopsi-arsip-lokal).

## Studio editorial

Buka [petunjuk Studio dan lima desain](docs/studio-editorial.md) untuk mencoba Kolase, mask, teks dan diagram perjalanan. Cadangan editorial memakai v5 dan memerlukan aplikasi yang mendukung versi ini.

## Membuka prototipe

Buka `preview.html` di Chrome, Edge, Firefox, atau Safari terbaru. CSS, JavaScript, font, dan gambar contoh sudah tertanam dalam satu file. Tidak perlu instalasi atau internet untuk membuka prototipe. Untuk penyimpanan yang konsisten, gunakan server lokal di bawah ini dengan alamat dan port yang sama setiap kali membuka aplikasi.

## Mengembangkan aplikasi

Gunakan Node.js 22.12+ atau 24+, npm dan PostgreSQL 12+ (diuji dengan 17). Siapkan database khusus JEJAK dengan akun yang bisa membuat skema. Salin `.env.example` ke `.env` dan isi `DATABASE_URL` dengan URI koneksi PostgreSQL milik Anda. Buka terminal di folder yang memuat `package.json`.

```sh
npm ci
npm run migrate
npm run dev
```

Buka [JEJAK lokal](http://127.0.0.1:4173) atau alamat yang tercetak di terminal. Simpan perubahan di `src/` saat proses berjalan. File `preview.html` di folder proyek akan dibuat ulang dan tab di server lokal akan memuat ulang secara otomatis. Jika membuka file dengan klik ganda, segarkan tab sendiri. Perubahan yang belum tersimpan di editor bisa hilang saat tab dimuat ulang.

Setelah pembaruan skema, periksa `npm run migrate:list` lalu jalankan `npm run migrate` sebelum memulai server. Gunakan URI PostgreSQL tanpa parameter dan atur TLS dengan `DATABASE_SSL`. Mulai ulang server setelah mengubah modul Node. Untuk membuka arsip IndexedDB lama tanpa PostgreSQL, gunakan `npm run preview` di alamat dan port asal.

## Menggunakan mode akun

Jalankan `npm run api` dan buka [JEJAK akun](http://127.0.0.1:4174/). Server Hapi menyajikan aplikasi dan API pada asal yang sama. Mulai ulang proses setelah perubahan source. `npm run dev` dan `npm run preview` tidak diperlukan untuk mode ini.

1. Pilih **Buat akun baru**, daftar dengan email dan kata sandi 15–128 karakter, lalu masuk. Atur nama tampilan atau keluar lewat **Akun** (di menu navigasi pada layar kecil).
2. Saat akun kosong, pilih jurnal kosong, salinan contoh Bandung atau **Salin arsip lama ke akun**. Tunggu **Tersimpan di akun** sebelum keluar. Foto asli termasuk metadata dikirim ke akun saat diimpor.
3. Jika koneksi gagal, biarkan tab terbuka dan pilih **Coba lagi**. Bila sesi berubah, masuk kembali dengan akun yang sama. Jika terjadi konflik, unduh cadangan pekerjaan di tab itu sebelum memuat ulang.
4. Cadangan versi 4 menyertakan media dan riwayat lokasi dan dapat dipulihkan di HTML mandiri, `preview` atau `dev`. Mode akun tidak mengimpor cadangan atau arsip lokal secara otomatis.

### Tempat menyimpan foto

Tanpa pengaturan tambahan, foto akun disimpan di direktori privat server seperti sebelumnya. Bila Google Drive atau JEJAK Cloud diaktifkan, pengguna memilih tujuan di **Akun → Penyimpanan**, dapat menggantinya kapan saja, dan dapat memindahkan foto lama dari Drive ke Cloud tanpa mengubah jurnal. Jalankan `npm run migrate` lalu `npm run seed`, kemudian ikuti [panduan penyimpanan](docs/penyimpanan.md). Untuk melihat antarmukanya tanpa akun, buka `preview.html` dan pilih **Cadangan → Penyimpanan (simulasi)**.

### Migrasi sukarela ke akun kosong

Jalankan `npm run migrate` lalu `npm run api`. Di layar **Jurnal pertama**, pilih **Salin arsip lama ke akun**. JEJAK membaca IndexedDB hanya di profil browser, protokol, host dan port yang sama. Jika arsip berada di alamat lain atau file mandiri, unduh cadangan dari aplikasi asal lalu pilih JSON versi 2, 3, 4 atau 5.

Periksa akun tujuan dan ringkasan, unduh cadangan sumber bila perlu, lalu pilih **Konfirmasi dan salin ke akun**. Tunggu hasil pemeriksaan dan buka arsip. Batas kiriman 64 MiB, gambar 10 MiB dan desain spread 1 MiB. Bila respons hilang, coba lagi dengan sumber yang sama. Data asal tetap utuh. Akun yang sudah berisi arsip atau media tidak bisa digabung atau ditimpa. Lihat [prosedur dan pemulihan](docs/migrasi-akun.md).

## Menjalankan backend akun

Setelah `npm ci` dan konfigurasi PostgreSQL di atas, jalankan `npm run api` di terminal terpisah. Gunakan [health](http://127.0.0.1:4174/api/v1/health) untuk memeriksa proses dan [ready](http://127.0.0.1:4174/api/v1/ready) untuk memeriksa akses ke skema akun. Atur `JEJAK_API_PORT` bila port 4174 sudah dipakai. Hentikan dengan Ctrl+C.

Server Hapi menyediakan registrasi, login, pemeriksaan sesi, logout dan pencabutan sesi milik sendiri di `/api/v1/auth`. Dengan cookie login, gunakan `GET /api/v1/me` untuk membaca profil dan `PATCH /api/v1/me` untuk mengubah `display_name`. Setiap permintaan tulis membutuhkan header `X-Jejak: account`. Lihat [kontrak profil](docs/backend.md#profil-pengguna-aktif) dan [pengamanan sesi](docs/backend.md#pengamanan). Arsip lokal tetap terpisah dari akun.

Tahap 5 menyediakan [layanan media privat](docs/media.md) untuk foto, sampul JPEG dan stiker transparan. Gunakan `POST /api/v1/media/{kind}` dengan byte gambar dan cookie sesi. Akses hasilnya melalui `GET /api/v1/media/{id}`. Development memakai direktori privat di luar proyek. Adapter S3 opsional dikonfigurasi di Node. Mode akun mengunggah gambar baru sebagai byte.

Tahap 6 menyediakan [API album dan foto](docs/album-dan-foto.md) di `/api/v1/albums`, `/api/v1/photos` dan `/api/v1/timeline`. Gunakan ID hasil unggahan media untuk menambahkan foto atau sampul khusus. Untuk mencoba contoh Bandung pada akun aktif, kirim POST `/api/v1/photos/demo` tanpa isi. Tahap ini memakai tabel dan trigger yang sudah ada.

Tahap 7 menyediakan [API jurnal, spread, item editor dan stiker pribadi](docs/jurnal-dan-editor.md) di `/api/v1/journals` dan `/api/v1/stickers`. Jalankan `npm run migrate` sebelum memulai ulang API untuk menambahkan revisi jurnal dan stiker. Setiap penyimpanan spread memakai revisi jurnal terakhir. Tab dengan revisi lama menerima 409.

Peta jalan pusat Bandung ikut di dalam `preview.html`, © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). Google Maps untuk tempat lain hanya tersedia di versi server, sesudah kunci diisi di `.env` dan pengguna mengizinkannya. Lihat [peta jalan](docs/peta-daring.md).

Linimasa memakai `GET` dan `PATCH /api/v1/journey` untuk tempat, kunjungan dan lintasan. Jalankan `npm run migrate` untuk menambahkan tabelnya. Lihat [Linimasa bumi](docs/linimasa-bumi.md).

## Perintah proyek

| Perintah                                 | Fungsi                                                                                                        |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `npm run migrate`                        | Menerapkan semua migrasi Knex yang tertunda.                                                                  |
| `npm run migrate:make -- nama_perubahan` | Membuat berkas migrasi dengan CLI lokal. Isi `up` dan `down`.                                                 |
| `npm run test:db`                        | Menguji migrasi, rollback dan integritas relasional di klaster sementara.                                     |
| `npm run dev`                            | Membuat HTML dan menjalankan server lokal dengan API PostgreSQL.                                              |
| `npm run api`                            | Menjalankan aplikasi akun dan API Hapi pada asal yang sama.                                                   |
| `npm run test:api`                       | Menguji kontrak API dan siklus hidup server tanpa PostgreSQL.                                                 |
| `npm run media:cleanup`                  | Menghitung objek yatim tanpa menghapus. Lihat [prosedur pembersihan](docs/media.md#membersihkan-objek-yatim). |
| `npm run seed`                           | Mengisi paket penyimpanan awal tanpa menimpa yang sudah ada.                                                  |
| `npm run storage`                        | Menampilkan perintah [pemeriksaan penyimpanan](docs/penyimpanan.md#worker-dan-pemeriksaan).                   |
| `npm run storage:worker`                 | Menjalankan pemindahan dan tugas berkala di proses terpisah.                                                  |
| `npm run test:storage`                   | Menguji Drive, Cloud, langganan dan pemeliharaan dengan layanan tiruan.                                       |
| `npm run test:library`                   | Menguji keutuhan 1.000 foto di Chrome.                                                                        |
| `npm run test:acceptance`                | Menguji alur penyimpanan dan simulasi di Chrome.                                                              |
| `npm run measure:gallery`                | Mengukur pembukaan galeri 1.000 foto.                                                                         |
| `npm run preview`                        | Menjalankan server lokal dengan penyimpanan IndexedDB.                                                        |
| `npm run test:postgres`                  | Menguji migrasi dan pemulihan di PostgreSQL sementara dengan initdb dan pg_ctl.                               |
| `npm run test:timeline`                  | Menguji Linimasa bumi dan peta jalan di Chrome, dengan SDK peta tiruan.                                       |
| `npm run typecheck`                      | Memeriksa TypeScript dan TSX dalam mode strict.                                                               |
| `npm run test:production`                | Memulai API dengan konfigurasi produksi dan PostgreSQL sementara.                                             |
| `npm run test:components`                | Menjalankan Vitest dan React Testing Library.                                                                 |
| `npm run test:e2e`                       | Menjalankan alur pengguna di Chrome melalui Playwright.                                                       |
| `npm run vendor:check`                   | Membandingkan kode vendor dan lisensi dengan paket sumber terkunci.                                           |
| `npm run vendor`                         | Membuat ulang pustaka browser di `src/vendor/` dari versi terkunci.                                           |
| `npm run build`                          | Membuat ulang satu HTML mandiri dari source.                                                                  |
| `npm run format`                         | Menyeragamkan format sumber dengan Prettier.                                                                  |
| `npm test`                               | Menguji model jurnal, album, aset mandiri, dan hubungan antarmodul.                                           |
| `npm run check`                          | Memeriksa format, menjalankan tes, dan membandingkan HTML dengan build baru.                                  |

Sebelum membagikan revisi, jalankan `npm run format`, `npm run build`, lalu `npm run check`. Sertakan hasil build terbaru. Jika membagikan prototipe saja, cukup salin `preview.html`.

## Konfigurasi dan privasi

Server lokal membaca `.env` menggunakan `dotenv`. Tanpa berkas itu, port bawaannya 4173. Untuk mengganti port, salin `.env.example` menjadi `.env`, ubah `JEJAK_PORT`, lalu mulai ulang server. Menyalin file bisa dilakukan langsung di pengelola berkas.

Server arsip lokal mendengarkan di loopback untuk penggunaan pribadi. **Skema jejak menyimpan satu arsip** yang dapat dibuka oleh semua browser dan proses lokal yang memiliki akses ke server. Autentikasi Hapi hanya berlaku untuk backend akun. Jangan teruskan port ke jaringan publik. Hanya proses Node yang membaca konfigurasi database. HTML mandiri dan `npm run preview` tetap memakai IndexedDB tanpa akses ke API arsip.

Jangan bagikan `.env`, `node_modules/`, data browser, atau JSON cadangan. Batas permintaan simpan adalah 64 MiB untuk seluruh arsip JSON termasuk gambar. Tunggu status **Tersimpan di PostgreSQL** sebelum menutup tab. Jika tab lain sudah menyimpan revisi baru, unduh cadangan pekerjaan saat ini sebelum memuat ulang.

## Memindahkan arsip

Migrasi skema tidak mengunggah data browser. Untuk memindahkan IndexedDB ke PostgreSQL, buka file lama atau jalankan `npm run preview` pada browser, profil, alamat dan port asal. Setelah mengunduh cadangan, hentikan server pratinjau lalu jalankan `npm run dev` sesuai petunjuk di atas. Salinan IndexedDB tetap tersedia.

1. Di perangkat dan browser asal, buka **Cadangan → Unduh cadangan**.
2. Buka JEJAK di alamat tujuan. Cadangkan dulu arsip yang sudah ada di sana.
3. Pilih **Cadangan → Pulihkan cadangan**, lalu pilih JSON milik sendiri. Versi cadangan 2 sampai 5 didukung.
4. Periksa ringkasan sebelum memilih **Ganti dengan cadangan**. Tindakan ini mengganti arsip tujuan. Pastikan status penyimpanan berhasil dan periksa ulang setelah memuat ulang tab.

## Struktur source

Lihat [matriks migrasi React](docs/refactor-react.md) untuk batas komponen, kepemilikan data, hasil pengukuran dan cara kembali ke versi sebelumnya. Server HTTP menyusun HTML dengan Vite saat proses Node dimulai. Gunakan `npm ci --include=dev` pada mesin yang menjalankan server. HTML mandiri memakai esbuild dari komponen yang sama.

| Lokasi                                       | Tanggung jawab                                                           |
| -------------------------------------------- | ------------------------------------------------------------------------ |
| `src/main.js`                                | Memasang UI React dan memulai pemuatan arsip.                            |
| `src/model/`                                 | Data awal, state sesi, histori, validasi cadangan, dan tata letak foto.  |
| `src/journal/`, `src/editor/`, `src/reader/` | Navigasi jurnal, manipulasi objek, dan tampilan baca.                    |
| `src/albums/`, `src/photos/`                 | Hierarki album, sampul, unggahan, dan penempatan foto.                   |
| `src/stickers/`, `src/fonts/`                | Studio stiker dan pilihan huruf.                                         |
| `src/storage/`                               | Klien API, IndexedDB, ekspor, dan pemulihan arsip.                       |
| `src/server/api.js`, `src/server/archive.js` | API arsip lokal dan transaksi baca/tulis JSONB.                          |
| `src/server/account/`                        | Server Hapi, autentikasi, profil, kepemilikan dan pemeriksaan kesehatan. |
| `src/database/`                              | Konfigurasi, koneksi dan migrasi Knex untuk kedua skema.                 |
| `src/ui/`, `src/shared/`                     | Komponen antarmuka dan fungsi bersama.                                   |
| `src/shell.html.in`, `src/views/`            | Shell HTML dan komponen React untuk setiap tampilan.                     |
| `src/styles/`, `src/assets/`                 | CSS, font, pemberitahuan lisensi, dan foto contoh.                       |
| `scripts/`, `tests/`                         | Build, konfigurasi lokal, pemantauan perubahan, dan tes otomatis.        |

Ubah urutan stylesheet melalui `src/styles/main.css`. Urutan memengaruhi tampilan responsif. Edit templat dan modul sumber karena build berikutnya akan menimpa perubahan manual pada HTML hasil build.
