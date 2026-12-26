# Migrasi sukarela ke akun JEJAK

## Menyalin arsip

1. Siapkan PostgreSQL dan penyimpanan privat akun, jalankan `npm run migrate` dan mulai ulang `npm run api`. Masuk ke akun kosong. Pilih **Salin arsip lama ke akun** pada layar **Jurnal pertama**. Membuka akun saja tidak mengunggah arsip.
2. JEJAK membaca `current` dalam store `archive` pada IndexedDB `jejak-life-archive-v1` versi 1 dengan transaksi baca saja. Database yang belum ada tidak dibuat. Bila browser, profil atau origin berbeda, unduh JSON di aplikasi asal dengan **Cadangan → Unduh cadangan**. Pilih berkas versi 2, 3 atau 4 di akun tujuan. Port 4173 dan 4174 adalah origin berbeda.
3. Periksa akun tujuan dan jumlah jurnal, spread, objek, album, subalbum, sampul, foto, stiker dan riwayat perjalanan bila ada. **Unduh cadangan sumber** menyimpan salinan versi 4. **Kembali** membatalkan sebelum pengiriman.
4. Pilih **Konfirmasi dan salin ke akun**. Foto asli termasuk metadata dikirim ke tujuan penyimpanan server. Biarkan tab terbuka sampai aplikasi selesai membaca ulang. Setelah membuka akun, muat ulang dan unduh cadangan versi 4 untuk memeriksa hasil. Simpan sumber sampai yakin data lengkap.

## Kontrak dan integritas

- `GET /api/v1/migration` memakai sesi akun dan mengembalikan `available` serta `bookmark`. Penanda ini menunjuk ID jurnal, ID spread dan sisi halaman saat migrasi. Setelah penghapusan halaman, aplikasi kembali ke jurnal pertama. Posisi sesi berikutnya tidak disinkronkan.
- `POST /api/v1/migration` memakai cookie login, `X-Jejak: account`, `X-Jejak-Session` sesuai sesi aktif, dan JSON `{ "confirmed": true, "backup": { "version": 3, "state": … } }`. ID pemilik berasal dari sesi. Hasil memuat `summary` dan `repeated`. Batas permintaan 64 MiB termasuk Base64, desain spread 1 MiB dan gambar 10 MiB. Ikuti [format media](media.md). Sampul dan miniatur tersimpan harus JPEG. Miniatur foto yang absen dibuat saat migrasi. Foto contoh tetap memakai aset bawaan.
- Browser memeriksa struktur, referensi, tanggal dan format data URL secara lokal. Server memeriksa ulang, menerapkan validator desain editor dan mendekode gambar dengan Sharp. ID publik dipertahankan. Album dibuat menurut urutan sumber, baru ditautkan ke induk dan foto sampul. Referensi item menggunakan FK milik akun yang sama. Posisi dan layer mengikuti indeks larik. Kolom opsional lama menerima nilai bawaan editor, termasuk larik stiker kosong.
- Penulisan menggunakan kunci baris pemilik seperti mutasi koleksi lain. Akun yang memiliki jurnal, album, foto, stiker, media atau bukti migrasi berbeda ditolak dengan 409. Tidak ada mode timpa atau gabung. ID internal, metadata media, koleksi, referensi dan bukti keberhasilan disimpan dalam satu transaksi. Server membandingkan byte media, spread beserta item dan jumlah baris sebelum commit. Browser membaca ulang lewat API akun dan memeriksa hasil terhadap sumber dengan memperhitungkan nilai bawaan dan miniatur baru.

## Pemulihan

Jika respons terputus, coba lagi dengan sumber yang sama atau muat ulang akun. Hasil yang sudah tercatat dikenali dari digest SHA-256 state yang dinormalisasi per pemilik. Retry tidak menulis ulang arsip atau membatalkan suntingan setelah migrasi. Bila sesi berubah, masuk lagi dan periksa akun tujuan. Bila validasi gagal, periksa sumber. Tidak ada langkah yang menghapus IndexedDB.

Sebelum mengunggah, server mencatat kunci objek acak di `life_archive.archive_imports.pending_keys`. Transaksi utama mengunci baris itu dan mengganti daftar dengan digest dan penanda halaman saat commit. Bila gagal, server memeriksa kunci dan pendaftaran setiap objek sebelum menghapusnya. Jika database atau penyimpanan belum tersedia, daftar tetap tersimpan. Saat API mulai dan setiap menit, server memeriksa ulang daftar berumur lebih dari satu menit yang tidak sedang dikunci. Pembersihan fisik dapat tertunda sampai layanan pulih. Periksa jumlah baris dengan `pending_keys IS NOT NULL` sebelum rollback atau pemindahan penyimpanan. Pastikan pasangan database dan penyimpanan benar sebelum menyalakan API. [Pembersihan media umum](media.md#membersihkan-objek-yatim) tetap tersedia untuk objek lama.
