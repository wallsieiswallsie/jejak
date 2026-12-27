# Rencana pengujian dan penerimaan

Rencana ini memisahkan tes yang **sudah ada** dari uji manual dan penambahan tes yang **diusulkan**. Semua pengujian data memakai arsip sintetis, bukan cadangan pribadi.

## Gerbang otomatis yang tersedia

Jalankan berurutan dari akar proyek:

```sh
npm run format
npm run build
npm run check
```

`npm run check` memeriksa format, menjalankan tes Node, dan membandingkan `preview.html` dengan hasil kompilasi baru. Tes saat ini meliputi:

| Berkas                      | Cakupan yang ada                                                                                                              |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `tests/journal.test.js`     | Salinan state dan validitas jurnal contoh, penempatan foto dan stiker pribadi, ukuran halaman, dan escape nama foto.          |
| `tests/albums.test.js`      | Hubungan album/sampul, penolakan siklus dan nilai invalid, serta lintasan album yang sangat dalam.                            |
| `tests/street-map.test.js`  | Proyeksi dan titik kontrol, skala, data jalan luring, zoom pemberhentian dan perkiraan rute.                                  |
| `tests/maps-server.test.js` | Konfigurasi kunci, CSP bernonce, validasi dan batas layanan rute.                                                             |
| `tests/preview.test.js`     | Aset dalam HTML mandiri, kebocoran variabel Node, sintaks bundle, dan impor modul tanpa siklus.                               |
| `tests/storage.test.js`     | Validasi cadangan, antrean tulis, kegagalan baca dan percobaan ulang.                                                         |
| `tests/api.test.js`         | Kontrak Hapi, strategi sesi bawaan, validasi kredensial, CSRF, isolasi arsip, batas JSON, konfigurasi dan penghentian server. |
| `tests/media.test.js`       | Sesi, MIME, gambar rusak, batas ukuran dan dimensi, orientasi, transparansi, adapter lokal dan SDK S3 ke loopback.            |
| `tests/gallery-api.test.js` | Sesi, header tulis dan validasi ID, parameter, bidang, tanggal serta sampul pada rute koleksi.                                |

`tests/journal-api.test.js` memeriksa kontrak Hapi, katalog font, model Bandung, gaya dan field yang ditolak. `scripts/journals.integration.js` dalam `test:db` memeriksa tujuh tipe item, urutan layer dan spread, duplikasi grup, tema, pengarsipan stiker, isolasi dua akun, konflik dua tab dan rollback setelah kegagalan INSERT.

Untuk uji opsional `npm run test:browser`, sediakan Chrome, PostgreSQL di PATH dan Playwright dari lockfile proyek. Tes memakai profil Chrome sementara, klaster PostgreSQL terisolasi, media sintetis di memori dan akun sementara. Pengujian migrasi membandingkan JSON v2 dan IndexedDB setelah pemuatan ulang dan ekspor v3, termasuk respons yang hilang setelah commit. Tes memeriksa sesi, profil, editor, histori, gangguan jaringan, konflik antartab, pergantian akun, payload tanpa unggahan ulang, dan pemulihan cadangan akun di ketiga jalur lokal. Server pengembangan membangun ulang `preview.html`.

`npm run test:postgres` menjalankan `scripts/migration.integration.js` pada klaster sekali pakai. Tes memutus koneksi unggahan, menguji kegagalan penyimpanan dan transaksi, pemulihan kunci tertunda, dua permintaan serentak, sumber rusak, benturan akun serta isolasi media.

`npm run test:api` menjalankan tes Hapi saja. Tes siklus hidup menggunakan port loopback dinamis. Dalam `npm run test:db`, readiness harus mengembalikan 503 sebelum skema akun tersedia dan 200 setelah migrasi pada klaster sementara. Health tetap 200 saat skema belum tersedia.

Jalankan juga `npm run test:db` dan `npm run test:postgres` dengan `initdb` dan `pg_ctl` dalam PATH. Keduanya membuat klaster sementara di loopback. Tes pertama memeriksa katalog, integritas, migrasi berulang, rollback dan migrasi ulang. Tes kedua memeriksa adopsi, penolakan riwayat yang salah, pemulihan JSON v2/v3 lewat API, konflik dan rollback transaksi. Tes tidak memakai database aplikasi. Interaksi browser, transaksi IndexedDB dan dialog berkas tetap perlu diuji tersendiri.

`scripts/auth.integration.js` berjalan di dalam `test:db` menggunakan pool dan klaster yang sama. Dua akun sintetis menguji email duplikat serentak, Argon2id, cookie HTTPS, sesi kedaluwarsa, rotasi, pencabutan, login gagal serentak dan batas per alamat koneksi. Tes menolak akses lintas akun pada sesi dan jurnal, termasuk saat ID publik jurnal sama dan permintaan membawa `user_id` palsu. Saat migrasi diterapkan ulang, identitas lama harus utuh tanpa kredensial baru.

`scripts/media.integration.js` memakai dua sesi tersebut dan direktori sementara. Tes memeriksa byte asli, miniatur, alfa, FK sampul JPEG, isolasi pengguna, kegagalan storage dan INSERT, konfirmasi COMMIT terputus, simulasi dan penghapusan objek yatim dengan penguncian transaksi.

`scripts/gallery.integration.js` melanjutkan pengujian dua akun dengan media sintetis. Cakupannya meliputi konflik nama dan pemindahan serentak, siklus, urutan, penghapusan kosong, sampul dan reset oleh trigger, rollback pembuatan album saat pemindahan gagal, referensi lintas akun, tanggal, pencarian, Linimasa dan contoh Bandung.

Untuk profil, `tests/api.test.js` memeriksa sesi wajib, CSRF, batas JSON, field terlarang, normalisasi NFC dan batas nama dalam titik kode Unicode. Tes dua akun di `scripts/auth.integration.js` memeriksa nama awal, isi respons, kestabilan ID publik, hasil PATCH di PostgreSQL dan GET setelah login ulang. Percobaan memilih akun lain melalui path, kueri atau isi permintaan harus gagal tanpa mengubah kedua baris pengguna. Sesi yang sudah dicabut atau kedaluwarsa harus ditolak untuk GET dan PATCH.

## Matriks uji manual rilis inti

Gunakan profil browser uji yang terpisah dan alamat lokal yang konsisten. Catat browser, versi, sistem operasi, hasil, dan bukti kegagalan tanpa menyertakan data pribadi.

| ID   | Kebutuhan        | Langkah ringkas                                                             | Hasil yang diharapkan                                                                          |
| ---- | ---------------- | --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| M-01 | F-01, F-02       | Buat jurnal, tambah spread dan objek, edit, undo/redo, muat ulang.          | Isi tetap ada, spread dapat dinavigasi, status simpan berhasil.                                |
| M-02 | F-03             | Impor beberapa gambar sintetis dan satu berkas rusak.                       | Gambar valid masuk; berkas gagal dilaporkan dan bisa dicoba lagi.                              |
| M-03 | F-03, F-04       | Pindahkan foto ke subalbum; cari dan urutkan foto; ubah sampul.             | Foto muncul pada lokasi yang benar; sampul dan pencarian sesuai.                               |
| M-04 | F-04             | Coba nama duplikat, pindahkan album ke turunannya, hapus album berisi foto. | Operasi yang merusak struktur ditolak.                                                         |
| M-05 | F-05             | Koreksi tanggal foto lalu buka Linimasa.                                    | Foto muncul pada kelompok bulan sesuai tanggal baru.                                           |
| M-06 | F-06, N-05       | Buka mode baca, gunakan tombol panah/geser, kembali; buka cetak.            | Halaman berpindah, fokus kembali, dialog cetak browser muncul.                                 |
| M-07 | F-07, N-03       | Unduh cadangan, pulihkan di profil terpisah, muat ulang, ekspor lagi.       | Jumlah dan isi jurnal, album, foto, dan stiker tetap konsisten.                                |
| M-08 | F-07, N-06       | Pilih JSON rusak/tidak didukung; simulasikan storage gagal pada profil uji. | Berkas ditolak tanpa mengganti arsip; kegagalan simpan terlihat dan unduhan cadangan tersedia. |
| M-09 | F-08             | Buat stiker gambar, gambar tangan, dan teks; simpan dan tempel.             | Stiker tersimpan, dapat dipakai kembali, dan ikut dalam cadangan.                              |
| M-10 | F-09, N-01, N-02 | Buka `preview.html` tanpa internet; inspeksi HTML yang dibagikan.           | UI dan aset bawaan muncul; tidak ada data pribadi atau konfigurasi Node.                       |

Jalankan M-01, M-03, M-07, M-08, dan M-10 pada browser target yang disepakati. Uji layar sempit, tab keyboard, label kontrol, fokus dialog, dan pembaca layar dasar untuk alur utama. `file://` dapat memiliki aturan penyimpanan berbeda; gunakan server lokal untuk uji persistensi yang dapat diulang.

## Pengujian tambahan bila skema berubah

- Tambahkan fixture cadangan sintetis versi 2 dan 3, serta versi baru bila dibuat.
- Uji validasi, migrasi, pemulihan melalui UI, simpan ke PostgreSQL dan IndexedDB, muat ulang, dan ekspor ulang.
- Periksa referensi objek ke foto/stiker, album induk, sampul, serta jumlah semua entitas.
- Uji rollback atau penolakan aman saat fixture tidak lengkap, memiliki ID ganda, atau membentuk siklus album.
- Catat hasil dalam PR perubahan skema. Jangan menghapus dukungan cadangan lama hanya karena tes versi baru lulus.

## Kriteria siap dibagikan

1. `npm run format`, `npm run build`, dan `npm run check` berhasil.
2. `preview.html` yang terbaru ikut dalam paket; tidak ada perubahan manual pada file hasil build.
3. Skenario manual yang terkait perubahan lulus. Untuk rilis inti, seluruh M-01 sampai M-10 diperiksa.
4. Cadangan sintetis dapat dipulihkan dan tetap ada setelah muat ulang; status simpan tidak menunjukkan kegagalan.
5. Perubahan skema, bila ada, memenuhi prosedur di [model data dan cadangan](model-data-dan-cadangan.md).

## Linimasa bumi

`npm run test:timeline` memeriksa `preview.html` secara luring: keadaan awal, perjalanan contoh 12 Mei dan 15 Agustus 2026, filter, tur, seek, jeda, tab tersembunyi, tambah dan koreksi kunjungan, impor ulang, metadata foto, izin lokasi, rekaman, cadangan lama dan baru, titik kembar, garis tanggal, kembali dari jurnal, konteks WebGL yang hilang dan sepuluh kali keluar masuk. Pemeriksaan manual yang tetap diperlukan: kelancaran 3D pada GPU nyata, gestur cubit pada ponsel dan rekaman lokasi saat bergerak.

Tur juga diperiksa lewat piksel kanvas: garis yang baru sebagian tergambar, garis penunjuk, seek mundur pada 0,5× dan 4×, perubahan ukuran, serta pembersihan saat keluar. Arsip sintetis `tests/fixtures/tour-photos.json` memuat foto sumber di urutan kedua, beberapa foto, kunjungan tanpa foto dan kunjungan ulang.

`scripts/street-map.integration.js` ikut dalam perintah yang sama. Tes itu membaca piksel jalan di akhir tur, memilih titik lalu memuat ulang, memeriksa atribusi pada tiga ukuran layar, dan menjalankan versi server dengan SDK tiruan: izin, satu Map, selisih pin di bawah 2 px, kunci ditolak dan jaringan putus. Kelulusannya bukan bukti bahwa kunci Google milikmu sudah benar. Periksa itu sendiri dengan kunci asli: `Peta` dan `Satelit`, atribusi, serta perkiraan rute.

## Penyimpanan dan langganan

Semua tes memakai klaster PostgreSQL sementara, foto sintetis, serta Google, Cloud Storage dan Midtrans tiruan di loopback. SDK asli berbicara ke tiruan itu. Kelulusannya **bukan** bukti bahwa kredensial atau layanan sungguhan bekerja.

| Perintah                  | Cakupan                                                                                                                                       |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run test:storage`    | OAuth, isolasi akun, kuota atomik, unggahan ambigu, Drive berubah atau hilang, pemindahan, langganan, webhook, identifikasi dan rekonsiliasi. |
| `npm run test:library`    | 1.000 foto: edit saat pemuatan, filter, halaman gagal, media luring dan virtualisasi.                                                         |
| `npm run test:acceptance` | Alur pengguna di Chrome dari Drive ke Plus dan Cloud, Picker, cadangan, putus koneksi, layar 360 px, serta simulasi `preview.html` luring.    |
| `npm run measure:gallery` | Jumlah permintaan, byte dan waktu membuka galeri 1.000 foto.                                                                                  |

Uji manual dengan kredensial sungguhan ada di [pemeriksaan sebelum peluncuran](penyimpanan.md#pemeriksaan-sebelum-peluncuran).

## React dan startup produksi

Jalankan npm run typecheck, npm run test:components, lalu npm run test:e2e setelah build. Untuk memeriksa IndexedDB lama, isi JEJAK_BASELINE dengan lokasi HTML versi sebelumnya. Playwright menyalinnya ke berkas uji sementara sebelum mengganti isinya dengan build baru pada URL yang sama. Data seluruh skenario bersifat sintetis.

Tes komponen memasang seluruh aplikasi di StrictMode. Cakupannya: satu perintah menjadi satu langkah riwayat, peringatan sebelum menutup halaman, formulir kunjungan, pemilih font, pemindahan foto, serta penghapusan nama akun saat keluar.

Jalankan npm run test:production untuk memulai entry API dengan NODE_ENV production di loopback, klaster sementara dan direktori media sementara. Proses anak mengabaikan .env lewat JEJAK_NO_DOTENV=1. Pengujian memeriksa HTML, kebijakan CSP, kesiapan database dan penolakan akses ke kode sumber. Pemeriksaan ini tidak menguji TLS, proksi, atau layanan cloud eksternal.
