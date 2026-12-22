# JEJAK

- Sebelum mengubah proyek, baca `AGENTS.md`, `README.md` dan dokumentasi terkait. Periksa struktur aktual, entry point, refactoring terakhir, status Git dan perubahan lokal. Pertahankan pekerjaan yang sudah ada.
- Ubah aplikasi di `src/`. Pertahankan pemisahan modul per fitur dan jalur impor tanpa siklus.
- Ikuti arsitektur dan konvensi kode yang ada. Gunakan kembali implementasi aktif dan bersihkan sisa perubahan bila sudah terbukti aman, termasuk referensi dinamis.
- Gunakan satu koneksi Knex bersama per proses. Buat migrasi lewat CLI lokal `npm run migrate:make -- nama_perubahan`. Pertahankan riwayat dan data lama. Uji migrasi dan rollback hanya pada klaster terisolasi.
- Setiap perubahan antarmuka, logika, dan aset harus disertai pembaruan `preview.html`. Jalankan `npm run format`, `npm run build`, lalu `npm run check` sebelum menyerahkan versi baru.
- Sertakan satu HTML mandiri dalam paket. Jangan menyunting hasil build secara manual.
- Gunakan `dotenv` hanya di proses Node. Jangan kirim isi `.env`, data pengguna, token, atau alamat database ke browser, Git, maupun paket distribusi.
- Pertahankan kompatibilitas cadangan dan uji pemulihan jika skema penyimpanan berubah.
- Sebelum menyatakan selesai, validasi perubahan dan tinjau diff. Untuk perubahan database atau API, jalankan juga `npm run test:db` dan `npm run test:postgres`.
