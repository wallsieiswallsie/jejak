# Jurnal, spread dan editor akun JEJAK

Setelah mencadangkan database, jalankan `npm run migrate` dan mulai ulang `npm run api`. [Masuk ke akun](backend.md#akun-dan-sesi) dan gunakan prefiks `/api/v1`. Setiap rute memerlukan cookie sesi. Untuk POST, PATCH dan DELETE kirim JSON, `Content-Type: application/json` dan `X-Jejak: account`. Batas isi 1 MiB per permintaan. Gunakan [layanan media](media.md) untuk byte gambar.

Respons berhasil berisi `{ "success": true, "data": ... }`. Pembuatan dan duplikasi menghasilkan 201. Operasi lain menghasilkan 200. Gunakan `public_id` jurnal, spread atau stiker di path. ID spread berlaku di dalam jurnal yang dipilih.

## Jurnal

| Metode dan path         | Fungsi                                                                                                                            |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| POST `/journals`        | Kirim `name` dan opsional `cover`, `paper`, `pageColor`. Menghasilkan jurnal dengan satu spread dan dua teks awal dari editor.    |
| GET `/journals`         | Daftar menurut posisi, tanpa isi spread.                                                                                          |
| GET `/journals/{id}`    | Jurnal lengkap dengan `revision` dan `spreads` menurut posisi, termasuk item tersembunyi.                                         |
| PATCH `/journals/{id}`  | Kirim `revision` dan minimal satu properti pembuatan. Menghasilkan jurnal lengkap.                                                |
| DELETE `/journals/{id}` | Kirim `revision`. Menghapus jurnal beserta spread dan item. Menghasilkan `{ "deleted": true }`. Foto, stiker dan media tetap ada. |

Contoh pembuatan jurnal

```json
{ "name": "Di perjalanan", "cover": "#465d48", "paper": "plain", "pageColor": "#fff9e9" }
```

Nama maksimal 90 unit UTF-16. Warna memakai heksadesimal tiga atau enam digit dengan awalan `#`. Pilihan kertas ialah `plain`, `lined`, `grid` dan `dot`. Nilai tampilan pada contoh adalah nilai bawaan. Pilihan **Semua halaman** di editor berlaku juga di sini. Mengirim `paper` menghapus pengaturan kertas per sisi tetapi mempertahankan warna khusus. Mengirim `pageColor` menghapus warna khusus saja. Mengirim keduanya menerapkan tema ke seluruh jurnal.

## Spread dan layer

Tambahkan path berikut setelah `/journals/{id}`. Satu spread memuat halaman kiri (0) dan kanan (1). Respons spread memuat `{ revision, spread }`, kecuali penghapusan.

| Metode dan path                    | Fungsi                                                                                                                                      |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| POST `/spreads`                    | Kirim `revision` untuk menambah spread kosong di akhir. Opsional `title`, `pageOverrides` dan `items`.                                      |
| GET `/spreads/{spread}`            | Membaca satu spread dan revisi jurnalnya.                                                                                                   |
| PATCH `/spreads/{spread}`          | Kirim `revision` serta satu atau beberapa dari `title`, `position`, `pageOverrides` dan `items`.                                            |
| POST `/spreads/{spread}/duplicate` | Kirim `revision`. Salinan muncul tepat sesudah sumber. ID spread, objek dan grup baru. Anggota grup, desain dan referensi media tetap sama. |
| DELETE `/spreads/{spread}`         | Kirim `revision`. Menutup celah posisi dan mengembalikan `{ revision, deleted: true }`. Spread terakhir dilindungi.                         |

`position` dimulai dari nol. Memindahkan satu spread menggeser tetangganya. Judul boleh `null` atau teks hingga 255 unit UTF-16. `pageOverrides` mengganti seluruh pengaturan kedua sisi. Sisi atau atribut yang tidak diisi mewarisi nilai jurnal. Gunakan `{}` untuk mengembalikan kedua sisi ke tema jurnal.

Contoh PATCH setelah membuat jurnal

```json
{
  "revision": 1,
  "title": "Pagi pertama",
  "pageOverrides": { "0": { "paper": "lined" }, "1": { "color": "#f4e7ce" } },
  "items": [
    {
      "id": "pita",
      "type": "tape",
      "page": 0,
      "x": 8,
      "y": 10,
      "w": 45,
      "rot": -3,
      "color": "#ccb98e"
    },
    {
      "id": "judul",
      "type": "text",
      "page": 0,
      "x": 10,
      "y": 11,
      "w": 40,
      "font": "hand",
      "size": 7.5,
      "text": "Dari jendela kereta"
    }
  ]
}
```

**Kirim seluruh array `items` saat menyimpan objek.** Urutan dari belakang ke depan menentukan `layer` dalam satu spread. Sertakan kedua halaman dan objek tersembunyi atau terkunci. Susun ulang array untuk memindahkan layer. Objek yang dihilangkan dari array akan dihapus. `[]` mengosongkan spread. Jika hanya mengubah judul atau posisi, lewatkan properti `items` agar objek tetap utuh.

### Studio editorial

Lihat [kontrak cakupan, art dan relasi objek](studio-editorial.md#kontrak-data-dan-api). Atribut opsional tersebut turut dikirim pada PATCH dan dibaca melalui daftar izin style. ID media tetap berada di kolom item yang sama.

### Bentuk objek editor

Gunakan bentuk datar dari `src/model/items.js`. `id` objek adalah string publik buatan editor, unik per spread dan dipetakan ke `journal_items.public_id`. Pertahankan nilainya untuk perubahan objek yang sama. ID dibatasi 255 unit UTF-16 tanpa garis miring atau karakter kontrol. Semua objek memerlukan `type`, `page`, koordinat relatif `x`, `y` dan lebar positif `w`. Tinggi `h` opsional dan positif bila diisi. Jika kosong, editor menghitung tinggi dari isi atau rasio. Rotasi `rot` dalam derajat antara −360 dan 360, bawaan 0. `hidden` dan `locked` berupa boolean dengan bawaan false. `color`, `opacity` (0–100) dan ID `group` opsional.

| Tipe                       | Isi dan gaya khusus                                                                                                                                                                                                                    |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `text`, `label`, `sticker` | `text` termasuk baris baru atau simbol, `font` dari katalog, `size` 2–30, `bold`, `italic`, `underline`, `align` (left, center, right, justify), `spacing` −5–25 dan `lineHeight` 0,8–2,4.                                             |
| `photo`                    | Wajib `photo` dari `public_id` [foto](album-dan-foto.md). Opsional `caption`, `frame` (polaroid, bare, circle, film), `photoRatio` 0,01–100, `cropX` dan `cropY` 0–100, `photoZoom` 100–250, `fit` (cover, contain), `flipX`, `flipY`. |
| `tape`                     | Warna dan transparansi memakai properti umum.                                                                                                                                                                                          |
| `customSticker`            | Wajib `stickerId` dari `public_id` stiker pribadi.                                                                                                                                                                                     |
| `shape`                    | `shape` (rect, ellipse, rounded, line), `ratio` 0,35–8, `stroke` 0–10 dan `strokeColor`.                                                                                                                                               |

Server memetakan isi dan transformasi ke kolom, gaya ke JSONB serta referensi foto dan stiker ke FK pemilik. Ambil ID media melalui detail foto atau stiker, lalu gunakan GET `/media/{id}`. Foto contoh menggunakan `sample` dari API foto. Jangan sertakan data URL, ID internal, `style` mentah, `layer` atau identitas pengguna.

## Stiker pribadi

1. Unggah PNG atau WebP berkanal alfa ke POST `/media/sticker`. Gunakan `original.id` sebagai `media_asset_id`.
2. Kirim POST `/stickers` dengan `name` (maksimum 255 unit UTF-16), `media_asset_id` dan opsional `sticker_date` (tanggal kalender YYYY-MM-DD atau null). Pendaftaran memeriksa pemilik dan MIME PNG atau WebP. Pemeriksaan alfa dilakukan ketika mengunggah ke rute stiker.
3. GET `/stickers` mengembalikan koleksi menurut posisi. Saring `archived: true` dari galeri pemilih. GET `/stickers/{id}` juga dapat membaca stiker arsip agar halaman lama tetap tampil.
4. PATCH `/stickers/{id}` memerlukan revisi stiker serta minimal satu dari `name`, `sticker_date` atau `archived`. Gunakan `false` untuk menampilkan kembali.
5. DELETE `/stickers/{id}` dengan revisi stiker hanya berhasil jika stiker tidak dipakai. Berkas media tetap tersedia.

## Konflik dan transaksi

Revisi dimulai dari 1. Setiap mutasi jurnal, termasuk perubahan pada spread mana pun, memakai dan menaikkan satu revisi jurnal. Stiker punya revisi sendiri. Gunakan nomor yang dikembalikan server dan antrekan penulisan untuk jurnal yang sama. Pembacaan detail memakai satu snapshot PostgreSQL. Penulisan memakai satu transaksi Knex dengan kunci pemilik, pemeriksaan revisi dan FK gabungan. Kegagalan membatalkan seluruh permintaan, termasuk perubahan urutan dan revisi.

- 400 untuk properti, gaya, referensi bertipe salah atau revisi yang tidak disertakan. 413 untuk isi terlalu besar.
- 401 dan 403 mengikuti [aturan sesi dan header](backend.md#pengamanan).
- 404 untuk objek atau referensi yang tidak ditemukan dalam lingkup pemilik dan induk.
- 409 `CONFLICT` untuk revisi lama, penghapusan spread terakhir atau stiker yang masih dipakai. Pertahankan pekerjaan lokal, baca ulang jurnal atau stiker dan bandingkan perubahan sebelum menyimpan lagi. Jangan mengirim otomatis isi lama memakai revisi terbaru.

Undo/redo, seleksi, clipboard, zoom tampilan, posisi baca dan interaksi seret tetap di klien. Zoom foto adalah bagian desain yang tersimpan. HTML mandiri dan server arsip lokal mempertahankan jalur simpan serta cadangan v2/v3 masing-masing. Tidak ada unggahan otomatis atau migrasi arsip lokal ke akun.
