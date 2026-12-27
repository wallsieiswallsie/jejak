# Dokumentasi proyek JEJAK

Dokumen di folder ini adalah rancangan kerja untuk JEJAK — Life Archive. Bagian **Saat ini** menjelaskan perilaku yang ditemukan di source; bagian **Usulan** adalah bahan keputusan produk dan belum menjadi janji fitur. `src/` dan tes tetap menjadi acuan perilaku aplikasi yang berjalan.

| Dokumen                                               | Kegunaan                                                                               |
| ----------------------------------------------------- | -------------------------------------------------------------------------------------- |
| [Refaktor React](refactor-react.md)                   | Peta migrasi, pengukuran galeri dan prosedur pemulihan.                                |
| [PRD](PRD.md)                                         | Masalah, tujuan, ruang lingkup, kebutuhan, kriteria penerimaan, dan keputusan terbuka. |
| [Alur pengguna](alur-pengguna.md)                     | Langkah utama serta kondisi gagal yang harus terlihat oleh pengguna.                   |
| [Arsitektur](arsitektur.md)                           | Batas modul, aliran data, dan proses pembuatan HTML mandiri.                           |
| [Tema Mode Baca](tema-mode-baca.md)                   | Enam suasana baca desktop, modul adegan dan perilaku cadangannya.                      |
| [Linimasa bumi](linimasa-bumi.md)                     | Bumi interaktif, tur kunjungan, sumber data geografi, privasi lokasi dan impor.        |
| [Peta jalan](peta-daring.md)                          | Peta OpenStreetMap luring, Google Maps, kunci, CSP, perkiraan rute dan privasi.        |
| [Migrasi ke akun](migrasi-akun.md)                    | Pemindahan sukarela dari IndexedDB atau JSON, konflik, pemeriksaan dan pemulihan.      |
| [Backend akun](backend.md)                            | Kontrak Hapi, autentikasi, sesi, profil, kepemilikan dan penghentian proses.           |
| [Media privat](media.md)                              | Unggah dan baca gambar, konfigurasi lokal dan S3 serta pembersihan file yatim.         |
| [Penyimpanan](penyimpanan.md)                         | Google Drive, JEJAK Cloud, langganan, konfigurasi, worker, rilis dan pemulihan.        |
| [Album dan foto](album-dan-foto.md)                   | API hierarki, sampul, Ruang Tunggu, pemindahan, tanggal, Linimasa dan contoh Bandung.  |
| [Jurnal dan editor](jurnal-dan-editor.md)             | API jurnal, spread, item, layer, tampilan halaman, stiker dan konflik revisi.          |
| [Database](database.md)                               | Konfigurasi PostgreSQL, migrasi Knex, adopsi arsip dan pengujian terisolasi.           |
| [Model data dan cadangan](model-data-dan-cadangan.md) | Bentuk arsip, penyimpanan, kompatibilitas, dan prosedur perubahan skema.               |
| [Rencana pengujian](rencana-pengujian.md)             | Cakupan tes otomatis, pemeriksaan manual, dan syarat penerimaan rilis.                 |
| [Operasional dan rilis](operasional-dan-rilis.md)     | Menjalankan proyek, menyiapkan paket, dan memulihkan arsip.                            |
| [Roadmap dan risiko](roadmap-dan-risiko.md)           | Urutan pekerjaan yang diusulkan, dependensi, dan risiko yang perlu dipantau.           |

## Cara memakai dokumen

1. Sepakati keputusan terbuka di [PRD](PRD.md) sebelum menjadikan usulan sebagai komitmen rilis.
2. Jika perilaku aplikasi berubah, perbarui PRD dan dokumen teknis yang terdampak pada perubahan yang sama.
3. Untuk perubahan antarmuka, logika, atau aset, perbarui `src/` dan bangun ulang `preview.html`; jangan sunting hasil build secara manual.
4. Jalankan `npm run format`, `npm run build`, lalu `npm run check` sebelum membagikan revisi.

Dokumen ini tidak berisi data pengguna, isi `.env`, token, atau contoh cadangan pribadi.
