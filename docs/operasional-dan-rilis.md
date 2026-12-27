# Operasional lokal dan paket rilis

Untuk server HTTP, instal dependensi pengembangan bersama dependensi runtime melalui `npm ci --include=dev`. Vite, plugin React dan esbuild dipakai saat startup untuk menyusun HTML dalam memori. Sertakan src/, scripts/, berkas paket dan aset. Jangan meletakkan .env atau direktori proyek pada rute statis. Lihat [empat mode, pengujian dan prosedur kembali](refactor-react.md).

JEJAK_NO_DOTENV=1 menonaktifkan pembacaan .env saat seluruh konfigurasi sudah dipasok oleh proses. Tanpa opsi ini, pemuatan .env tetap berlaku seperti sebelumnya.

## Menjalankan proyek

Gunakan Node.js 22.12+ atau 24+, npm dan database PostgreSQL khusus JEJAK. Untuk database lama, cadangkan dan baca [panduan adopsi](database.md#adopsi-arsip-lokal). Jika `.env` belum ada, salin `.env.example` ke `.env` lalu isi `DATABASE_URL` lokal. Jalankan perintah berikut dari akar proyek.

```sh
npm ci
npm run migrate
npm run dev
```

Buka alamat yang ditampilkan server, biasanya `http://127.0.0.1:4173`. `npm run dev` membuat ulang `preview.html`, mengawasi perubahan `src/`, dan menyajikan halaman lokal. Untuk port lain, salin `.env.example` menjadi `.env`, ubah `JEJAK_PORT`, lalu mulai ulang server. `.env` hanya dibaca oleh proses Node dan tidak boleh masuk paket atau Git.

Server PostgreSQL menggunakan satu arsip untuk semua klien lokal. Jangan publikasikan port ini. Membuka `preview.html` langsung atau memakai `npm run preview` mengakses IndexedDB pada browser dan profil asal. Lihat [langkah migrasi](../README.md#memindahkan-arsip).

Untuk mode akun terapkan seluruh migrasi dengan `npm run migrate`, isi paket dengan `npm run seed`, lalu jalankan `npm run api` dan buka alamat Hapi. HTML akun dibangun di memori saat startup. Hanya `preview.html` mandiri yang disertakan sebagai hasil build dalam paket.

## Menyiapkan revisi untuk dibagikan

1. Ubah aplikasi di `src/` dan sesuaikan dokumen terkait di `docs/`.
2. Jalankan `npm run format`, kemudian `npm run build`, kemudian `npm run check`.
3. Pastikan paket memuat **satu HTML mandiri** bernama `preview.html`. Sertakan `README.md` dan `docs/` bila membagikan proyek pengembangan.
4. Tinjau isi paket: jangan sertakan `.env`, `node_modules/`, cadangan JSON pribadi, isi browser, token, atau alamat database. Gambar dan teks contoh harus tetap data contoh.
5. Bila perubahan menyentuh penyimpanan, jalankan uji pemulihan sesuai [rencana pengujian](rencana-pengujian.md) sebelum membagikan revisi.

Kunci peta tidak pernah berada di paket. Sebelum membuka mode peta Google untuk orang lain, ikuti bagian penerbitan di [peta jalan](peta-daring.md).

`preview.html` adalah hasil build; jangan sunting langsung. Jika hanya membagikan prototipe aplikasi, berkas HTML itu sudah memuat CSS, JavaScript, font, dan aset contoh. Arsip pribadi **tidak** ikut di dalamnya.

## Memindahkan atau menyelamatkan arsip

1. Di browser asal, tunggu indikator **Tersimpan di browser ini** atau **Tersimpan di PostgreSQL**, lalu unduh cadangan melalui menu **Cadangan**.
2. Simpan JSON di tempat pribadi. Sebelum memulihkan di browser tujuan, cadangkan dulu arsip tujuan.
3. Pulihkan JSON, periksa ringkasan, dan konfirmasi penggantian arsip tujuan.
4. Tunggu status simpan berhasil, muat ulang tab, lalu periksa jurnal, foto, album, dan stiker.

Jika indikator menunjukkan **Mode sesi** atau **Belum tersimpan**, unduh cadangan sebelum menutup tab. Periksa koneksi PostgreSQL, ukuran arsip, atau ketersediaan IndexedDB. Tekan **Coba lagi** untuk gangguan sementara. Jika ada konflik revisi, simpan salinan pekerjaan sesi sebelum memuat ulang.

Arsip lokal tidak disinkronkan ke cloud. Untuk mode akun, ikuti [rilis bertahap dan pemulihan penyimpanan](penyimpanan.md#rilis-bertahap). Google Drive bukan cadangan otomatis. Berkas JSON cadangan mengandung isi pribadi termasuk data gambar, sehingga perlakukan sebagai salinan penuh arsip.

Periksa [pemulihan migrasi](migrasi-akun.md) sebelum rollback atau pergantian lokasi media. Untuk backend akun, lihat [penyimpanan media privat](media.md). Cadangkan PostgreSQL dan objek bersama. Jangan sertakan direktori media dalam paket.
