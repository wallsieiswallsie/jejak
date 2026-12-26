# Album dan foto akun JEJAK

Jalankan `npm run api` setelah [menyiapkan PostgreSQL](database.md). Tahap 6 memakai skema `life_archive` yang ada. [Login](backend.md#akun-dan-sesi) terlebih dahulu. Semua path di bawah memakai prefiks `/api/v1`. Kirim cookie sesi pada setiap permintaan dan header `X-Jejak: account` ketika menulis. Gunakan `application/json` untuk permintaan berisi data.

Respons berhasil memakai `{ "success": true, "data": ... }`. Objek album dan foto memiliki `public_id` yang tetap. Gunakan string tersebut pada path, `parent_id`, `album_id`, `cover_photo_id` dan daftar ID foto. ID media adalah UUID dari [hasil unggahan](media.md). Server menentukan pemilik dari sesi. Klien tidak boleh mengirim ID internal, kunci penyimpanan, `public_id`, `user_id`, atau field di luar kontrak.

## Album

| Metode dan path       | Fungsi                                                                                                                                                                                                |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| POST `/albums`        | Buat album dengan `name`, opsional `parent_id` dan `tone`. Mengembalikan album dengan status 201.                                                                                                     |
| GET `/albums`         | Daftar lengkap menurut posisi. Gunakan `?parent_id=` untuk akar atau `?parent_id=travel` untuk anak langsung. Pencarian `q` mencocokkan sebagian nama. Urutan `sort` menerima `position` atau `name`. |
| GET `/albums/{id}`    | Detail termasuk jumlah foto langsung, jumlah anak dan sumber sampul.                                                                                                                                  |
| PATCH `/albums/{id}`  | Ubah setidaknya satu dari `name`, `parent_id`, `tone`, `position` dan field sampul. Respons berisi hasil akhir.                                                                                       |
| DELETE `/albums/{id}` | Hapus album tanpa anak dan tanpa foto. Mengembalikan `{ "deleted": true }`. Aset sampul tetap ada.                                                                                                    |

Contoh pembuatan subalbum dengan ID induk ilustratif

```json
{ "name": "Liburan", "parent_id": "travel", "tone": 2 }
```

- Nama wajib terisi, maksimal 90 unit UTF-16 setelah pemangkasan spasi tepi. Perbandingan nama saudara memakai huruf kecil lokal Indonesia, termasuk untuk album akar. Nama yang sama di induk lain diperbolehkan.
- `parent_id: null` memindahkan album ke akar. Foto serta anak tetap terkait dengan album. `tone` adalah bilangan bulat 0–5 sesuai urutan warna editor. Warna baru secara bawaan mengikuti jumlah album modulo enam.
- `position` dihitung dari nol dalam daftar global akun. Album baru ditambahkan di akhir. Mengubah posisi akan menggeser rentang terkait dan penghapusan menutup celah. Mengubah induk saja mempertahankan posisi.
- `child_count` dan `photo_count` menghitung isi langsung. `first_photo_id` mengikuti urutan koleksi asli, terlepas dari pencarian dan urutan tampilan. Pada mode otomatis, gunakan foto tersebut atau ilustrasi warna bila kosong.

### Sampul

Pilih `cover_photo_id` dari foto langsung di album, atau gunakan `cover_asset_id` dari `cover.id` hasil POST `/media/cover`. Aset khusus wajib JPEG dan tidak dihitung sebagai foto. Kedua sumber tidak boleh terisi sekaligus. Mengirim salah satu field sumber mengganti pilihan sebelumnya dan mereset posisi serta zoom sebelum menerapkan nilai baru. Kirim `{ "cover_photo_id": null }` untuk kembali otomatis. Untuk menggeser saja, kirim hanya koordinat atau zoom.

```json
{ "cover_photo_id": "demo2", "cover_x": 45, "cover_y": 60, "cover_zoom": 1.5 }
```

Rentang X dan Y 0–100, zoom 1–2,5. Jika foto pilihan keluar dari album, trigger `reset_photo_cover` mengembalikan sumber otomatis, posisi 50/50 dan zoom 1. Memindahkan foto lain atau menetapkan kembali album yang sama mempertahankan pilihan.

## Foto dan Linimasa

| Metode dan path      | Fungsi                                                                                                                                          |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| POST `/photos`       | Daftarkan foto dari media milik sendiri. Mengembalikan foto dengan status 201.                                                                  |
| GET `/photos`        | Foto pribadi. Pilih `?inbox=true` untuk Ruang Tunggu atau `?album_id=travel` untuk anggota langsung, termasuk contoh bila memilih album contoh. |
| GET `/photos/{id}`   | Detail foto, termasuk `album_id`, posisi, tanggal, sumber dan ID media.                                                                         |
| PATCH `/photos/{id}` | Kirim `photo_date` untuk koreksi tanggal pengambilan dan/atau `album_id` untuk pindah.                                                          |
| PATCH `/photos`      | Pindahkan 1–500 foto unik dalam satu transaksi. Respons memuat foto yang berubah menurut posisi koleksi.                                        |
| GET `/timeline`      | Daftar kelompok `{ "month": "2026-11", "photos": [...] }` menurut bulan tanggal foto pribadi, termasuk Ruang Tunggu.                            |
| POST `/photos/demo`  | Tanpa isi. Pasang album Bandung beserta empat foto bawaan dan kembalikan album. Aman diulang.                                                   |

Kedua daftar foto dan Linimasa menerima `q` untuk mencari potongan nama secara literal tanpa membedakan kapital. Gunakan `sort=new` (terbaru, bawaan), `sort=old` (terlama) atau `sort=name` (nama, lokal Indonesia). Posisi koleksi memecah seri. Linimasa mengelompokkan setelah pengurutan, sesuai tampilan browser. Tanpa `limit`, daftar dikembalikan utuh seperti sebelumnya.

Untuk membaca bertahap kirim `limit` 1 sampai 100, lalu isi `cursor` dengan `next_cursor` dari respons sebelumnya sampai nilainya `null`. Cursor berlaku untuk urutan `new` dan `old`, dan tetap benar ketika foto ditambah atau dihapus di antara dua halaman. Halaman yang belum dimuat tidak pernah dianggap terhapus. Aplikasi hanya mengirim DELETE untuk foto yang secara eksplisit dilepas pengguna.

### Menambahkan dan mengoreksi tanggal

Unggah byte ke POST `/media/photo`. Gunakan `original.id` sebagai `media_asset_id` dan bila tersedia `thumbnail.id` sebagai `thumbnail_asset_id` JPEG yang berbeda. Ambil byte lewat GET `/media/{id}`. Contoh isi POST `/photos` dengan UUID ilustratif

```json
{
  "name": "Pagi.png",
  "media_asset_id": "2c57f60e-7743-493e-8bf0-6ae7dd161a46",
  "thumbnail_asset_id": "dbd0443e-2820-4780-a1cb-1b57d950bdaf",
  "photo_date": "2024-02-29",
  "album_id": null
}
```

Nama foto wajib terisi dan maksimal 255 unit UTF-16. Semua tanggal berupa tanggal kalender `YYYY-MM-DD` tahun 0001–9999, tanpa waktu atau konversi zona waktu. Secara bawaan `date_source` bernilai `file` dan `file_date` sama dengan `photo_date`. Untuk tanggal pengambilan yang sudah diketahui, kirim `date_source: "capture"` dan opsional `file_date` asli. PATCH tanggal menetapkan `capture` dan mempertahankan tanggal berkas, termasuk pada koreksi berulang.

Untuk mengurungkan koreksi dan kembali ke tanggal berkas, PATCH menerima `date_source: "file"` bersama `photo_date` yang harus sama dengan `file_date` tersimpan. Untuk undo impor, DELETE `/photos/{id}` menghapus foto pribadi yang tidak lagi dipakai jurnal, merapikan posisi, dan mempertahankan aset. Pemilik lain dan foto contoh menghasilkan 404.

### Memindahkan foto

`album_id` kosong saat pembuatan atau bernilai `null` menempatkan foto di Ruang Tunggu. Untuk mengembalikan foto, kirim `{ "album_id": null }`. Pemindahan menjaga posisi, ID foto, media dan referensi jurnal. Untuk memindahkan banyak foto, sertakan `photo_ids` serta tepat satu tujuan berupa `album_id` atau `new_album` dengan format POST album.

```json
{
  "photo_ids": ["foto-a", "foto-b"],
  "from_album_id": null,
  "new_album": { "name": "Pagi di Bali" }
}
```

`from_album_id` opsional untuk pemindahan tunggal maupun banyak. Jika disertakan, semua foto harus masih berada di lokasi tersebut. Nilai `null` berarti masih di Ruang Tunggu. Bila ada konflik atau satu foto tidak ditemukan, seluruh operasi dibatalkan termasuk pembuatan album.

### Contoh bawaan

Setelah POST `/photos/demo`, ambil GET `/photos?album_id=demoTravel`. Foto `demo1` sampai `demo4` memiliki `is_demo: true` dan `sample` 0–3 untuk gambar bawaan, tanpa unggahan media. Foto ini dapat dijadikan sampul album contoh. Perubahan tanggal, pemindahan foto contoh dan penempatan foto pribadi ke `demoTravel` ditolak. ID contoh yang sama di dua akun merujuk ke baris berbeda. Instalasi tidak menimpa perubahan nama atau sampul.

## Konsistensi dan kegagalan

Setiap penulisan mengunci baris pemilik dengan `FOR NO KEY UPDATE` di transaksi Knex sebelum memeriksa nama, posisi dan referensi. FK gabungan membatasi relasi ke pemilik. Trigger `check_album_path` memeriksa siklus. Keunikan posisi diperiksa saat commit. Lihat [skema dan aturan referensi](database.md#albums).

- 400 `BAD_REQUEST` untuk field, tipe, tanggal, posisi, MIME aset atau kombinasi sumber yang tidak sah.
- 401 atau 403 mengikuti [aturan sesi dan header](backend.md#pengamanan).
- 404 `NOT_FOUND` untuk detail atau referensi tujuan yang tidak ada atau bukan milik sesi. Filter daftar tanpa kecocokan menghasilkan daftar kosong.
- 409 `CONFLICT` untuk nama ganda, siklus, album berisi, sampul bukan anggota langsung, pembatasan contoh atau konflik pemindahan. Baca ulang data sebelum mencoba lagi.

Server akun dan penyimpanan lokal tetap terpisah. Mode akun hanya mengunggah gambar yang ditambahkan di akun itu.
