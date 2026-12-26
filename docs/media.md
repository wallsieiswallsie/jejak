# Media privat JEJAK tahap 5

`npm run api` menyediakan penyimpanan gambar untuk akun melalui Hapi di `/api/v1/media`. Jalankan `npm ci` dan gunakan [database yang telah dimigrasikan](database.md). Tahap ini memakai skema yang sudah ada. Pengaturan bawaan development cukup untuk bekerja tanpa cloud. Tujuan Google Drive dan JEJAK Cloud, kuota, serta migrasi dijelaskan di [penyimpanan](penyimpanan.md).

## Mengunggah dan membaca

Login mengikuti [kontrak akun](backend.md#akun-dan-sesi). Kirim cookie sesi dan `X-Jejak: account` saat menulis. Setel `Content-Type` sesuai file dan gunakan byte gambar langsung sebagai isi POST. Satu permintaan memuat satu gambar. Klien dapat mengirim `File` atau `Blob` sebagai body. JSON, Base64, multipart, parameter kueri dan path milik pengguna tidak diterima.

| Rute                         | Masukan                                       | Hasil                                                                                               |
| ---------------------------- | --------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| POST `/api/v1/media/photo`   | JPEG, PNG, WebP                               | `original`, `thumbnail` dan `preview` JPEG                                                          |
| POST `/api/v1/media/cover`   | JPEG, PNG, WebP                               | `original`, `thumbnail` JPEG dan `cover` JPEG                                                       |
| POST `/api/v1/media/sticker` | PNG atau WebP dengan kanal alfa               | `original` dan `thumbnail` PNG dengan transparansi                                                  |
| GET `/api/v1/media/{id}`     | UUID objek dari hasil POST dan cookie pemilik | 200 dengan byte gambar, tipe tersimpan, `no-store`, `nosniff` dan kebijakan sumber daya same-origin |

POST berhasil menghasilkan 201. Contoh struktur respons foto dengan angka ilustratif

```json
{
  "success": true,
  "data": {
    "original": {
      "id": "2c57f60e-7743-493e-8bf0-6ae7dd161a46",
      "mime": "image/png",
      "width": 1200,
      "height": 800,
      "byteSize": 51246
    },
    "thumbnail": {
      "id": "dbd0443e-2820-4780-a1cb-1b57d950bdaf",
      "mime": "image/jpeg",
      "width": 360,
      "height": 240,
      "byteSize": 9634
    }
  }
}
```

- Kirim `X-Jejak-Upload-Key` berisi UUID agar pengulangan tidak menggandakan unggahan, dan `X-Jejak-Destination` untuk tujuan khusus satu unggahan. Keduanya opsional.
- Simpan ID setiap varian dari respons. Masing-masing merupakan objek tersendiri. Gunakan [API album dan foto](album-dan-foto.md) untuk mendaftarkan foto atau memilih sampul setelah unggah. Server tidak menyalin gambar dari arsip lokal secara otomatis.
- Batas satu gambar statis adalah 10 MiB, 8.192 piksel per sisi dan 25.000.000 piksel total. MIME yang diterima ialah `image/jpeg`, `image/png` dan `image/webp`. Server memeriksa struktur berkas, format hasil deteksi Sharp dan dekode penuh. Tiap instance layanan memproses paling banyak dua unggahan sekaligus.
- Server mempertahankan byte dan dimensi piksel asli, termasuk metadata yang mungkin sensitif seperti lokasi EXIF. Gambar turunan mengikuti orientasi EXIF dan rasio gambar tanpa memperbesar. Sisi terpanjang miniatur maksimal 360 piksel, pratinjau maksimal 1.600 piksel dan sampul maksimal 1.440 piksel. JPEG memakai latar `#fffaf0` untuk area transparan.
- Status 400 menandakan ID, isi, format aktual, dimensi atau kanal alfa tidak sesuai. Status 413 untuk ukuran berlebih dan 415 untuk MIME yang tidak didukung. Sesi tidak sah menghasilkan 401, pelanggaran origin atau header aplikasi 403. ID milik orang lain dan ID yang tidak ada sama-sama menghasilkan 404. Gangguan penyimpanan, transaksi unggah atau kapasitas penuh menghasilkan 503. Kegagalan tak terduga mengikuti [kontrak error Hapi](backend.md#kontrak-http).

## Konfigurasi Node

Simpan nilai pribadi hanya pada lingkungan proses Node atau `.env` lokal. Mulai ulang API setelah perubahan. Pakai satu direktori atau bucket khusus untuk satu database. Gunakan lokasi baru untuk setiap lingkungan, termasuk pengujian. Mengubah driver tidak memindahkan objek lama. Variabel kedua driver boleh terisi bersamaan. Driver yang tidak dipilih hanya dipakai membaca media lama.

| Variabel                                                                         | Pemakaian                                                                                                                                                                                                     |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `JEJAK_MEDIA_DRIVER`                                                             | `local` atau `s3`. Development dan test memakai `local` bila kosong. Mode lain memerlukan pilihan eksplisit.                                                                                                  |
| `JEJAK_MEDIA_DIR`                                                                | Path absolut privat di luar proyek. Default di direktori home pengguna proses, `.jejak/media/development` atau `.jejak/media/test`. Mode production dan docker dengan driver lokal memerlukan path eksplisit. |
| `JEJAK_S3_ENDPOINT`                                                              | Origin HTTPS tanpa path atau garis miring akhir. HTTP hanya diizinkan pada IP loopback 127.0.0.1 atau [::1] dalam development dan test.                                                                       |
| `JEJAK_S3_REGION`, `JEJAK_S3_BUCKET`                                             | Region dan nama bucket privat yang sudah disediakan operator. Adapter memakai path-style.                                                                                                                     |
| `JEJAK_S3_ACCESS_KEY_ID`, `JEJAK_S3_SECRET_ACCESS_KEY`, `JEJAK_S3_SESSION_TOKEN` | Kredensial khusus layanan. Token sesi opsional.                                                                                                                                                               |

Pada POSIX, direktori baru memakai mode 0700 dan berkas 0600. Pada Windows batasi ACL direktori ke akun proses. Jangan sajikan direktori melalui web server. Untuk S3, blokir akses publik dan gunakan bucket yang mendukung PUT bersyarat `If-None-Match: *`. Berikan akses baca, buat dan hapus objek pada prefiks `jejak-media/v1/`, serta izin daftar prefiks untuk pembersihan. Tidak ada pembuatan bucket atau URL bertanda tangan pada adapter S3. Readiness memeriksa skema PostgreSQL saja.

## Integrasi fitur dan pemulihan

Modul `src/server/account/media/service.js` menerima instance Knex bersama dan adapter. Panggil `upload(credentials, kind, bytes, mime)` atau `read(credentials, id)` dengan identitas hasil strategi sesi. Untuk mendapatkan ID internal bagi FK, gunakan `findAsset(db, credentials, id)` di repository media. Lakukan pengecekan pemilik dalam transaksi fitur. Gunakan `original` dan `thumbnail` untuk foto, `cover` untuk sampul, dan `original` untuk stiker. Jangan menerima kunci objek dari klien.

Tiap objek menghasilkan satu baris `life_archive.media_assets` dengan pemilik, kunci `jejak-media/v1/<UUID-v4>`, MIME, ukuran byte dan dimensi. Nama berkas dari perangkat tidak dikumpulkan. Adapter lokal memetakan kunci ke berkas `jejak-media-v1-<UUID-v4>`. Semua varian ditulis eksklusif lalu didaftarkan dalam satu transaksi. Jika transaksi gagal, server memeriksa lagi setiap penulisan yang terkonfirmasi sebelum menghapus objek. Jika hasil COMMIT tidak diketahui, berkas yang sudah terdaftar tetap terlindungi. Pengulangan POST tanpa `X-Jejak-Upload-Key` membuat ID baru. `storage_key` adalah identitas tetap, sedangkan letak fisik berada di `media_locations`.

### Membersihkan objek yatim

Periksa pasangan database dan penyimpanan serta cadangannya sebelum menghapus apa pun. Mengarahkan pembersihan ke database yang salah dapat menghapus objek valid. Hentikan pembersihan selama perpindahan atau pemulihan data.

1. Jalankan `npm run media:cleanup` untuk menghitung kandidat tanpa menghapus.
2. Setelah mencocokkan target dan jumlah kandidat, jalankan `npm run media:cleanup -- --apply` untuk memeriksa ulang dan menghapus.
3. Ulangi simulasi setelah kegagalan. Objek tanpa konfirmasi tulis, termasuk akibat proses terputus, baru dapat dibersihkan setelah lewat 24 jam.

Pemindaian hanya menangani kunci JEJAK yang valid. Setiap kandidat harus lebih tua dari 24 jam, bebas dari kunci transaksi unggahan dan tidak terdaftar pada pemilik mana pun. Baris media yang belum ditautkan ke album, foto atau stiker tetap dipertahankan. Tugas ini tidak menghapus metadata dan hanya memeriksa driver server yang aktif. Bucket Cloud diperiksa lewat `npm run storage -- usage`. Google Drive tidak pernah dipindai. Isi sampah JEJAK dihapus worker setelah masa tunggunya.

Cadangkan database akun dan direktori atau bucket bersama pada titik konsisten. Saat pemulihan, kembalikan keduanya sebelum membuka API dan periksa beberapa unduhan sebagai pemilik. Ekspor akun versi 4 memuat gambar dalam data URL untuk pemulihan lokal. Ekspor tidak memuat sesi atau metadata internal server.
