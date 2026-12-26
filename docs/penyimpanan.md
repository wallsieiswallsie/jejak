# Penyimpanan: Google Drive, JEJAK Cloud dan langganan

Mode akun dapat menyimpan foto di Google Drive milik pengguna atau di JEJAK Cloud (bucket privat Google Cloud Storage). Satu arsip boleh memakai keduanya. HTML mandiri dan server arsip lokal tidak berubah: keduanya tetap memakai IndexedDB atau skema `jejak`, tanpa jaringan ke layanan ini.

**Status verifikasi.** Seluruh jalur di bawah diuji dengan layanan tiruan di loopback. Belum ada pengujian terhadap Google, Google Cloud, atau Midtrans sungguhan. Selesaikan [pemeriksaan sebelum peluncuran](#pemeriksaan-sebelum-peluncuran) dahulu.

## Paket

| Kode       | Harga per bulan | JEJAK Cloud          | Google Drive |
| ---------- | --------------- | -------------------- | ------------ |
| `personal` | Gratis          | Tidak ada            | Ya           |
| `plus`     | Rp29.000        | 25.000.000.000 byte  | Opsional     |
| `premium`  | Rp89.000        | 100.000.000.000 byte | Opsional     |

1 GB selalu berarti 1.000.000.000 byte. Harga ini usulan untuk diuji, bukan tarif Google. `npm run seed` mengisi `life_archive.storage_plans` tanpa menimpa baris yang sudah ada, jadi harga dan kapasitas dapat diubah di tabel itu. Pesanan menyimpan salinan harga dan kapasitas saat dibuat, sehingga perubahan hanya berlaku untuk pembelian berikutnya. Fitur jurnal, album, stiker, Linimasa dan mode baca sama di semua paket.

## Cara kerja

```mermaid
flowchart LR
  B[Browser] -->|byte gambar, sesi| H[Hapi]
  H --> V[Sharp: periksa dan buat turunan]
  V --> Q[Reservasi kuota, transaksi pendek]
  Q --> W{Tujuan akun}
  W -->|google_drive| D[Folder JEJAK di Drive pengguna]
  W -->|gcs| G[Bucket privat]
  W -->|server| S[Direktori lokal atau S3]
  D --> F[Verifikasi ukuran dan checksum]
  G --> F
  S --> F
  F --> P[(Aset, lokasi dan kuota dalam satu transaksi)]
```

- `media_assets.storage_key` adalah identitas tetap. Editor, jurnal, album dan tautan hanya mengenal UUID ini. Letak fisik berada di `media_locations`, sehingga pemindahan tidak mengubah arsip.
- Aset tanpa baris lokasi dibaca lewat driver server lama. Media lama tetap terbuka tanpa migrasi data.
- Tujuan dipilih per akun dan dapat diganti per batch. Pilihan hanya berlaku untuk unggahan baru. Bila tujuan gagal, unggahan gagal. JEJAK tidak pernah memilih tempat lain sendiri.
- Tiap unggahan membawa `X-Jejak-Upload-Key`. Pengulangan dengan kunci yang sama mengembalikan hasil yang sama. Reservasi berlaku 15 menit. Hasil yang tidak pasti diperiksa ulang ke provider sebelum dibersihkan.
- Kuota menghitung byte objek Cloud unik, termasuk miniatur, pratinjau, sampul dan isi sampah JEJAK yang belum dihapus permanen, ditambah reservasi yang masih berlaku. Foto yang dipakai di banyak halaman dihitung sekali.
- Foto memiliki miniatur sampai 360 px, pratinjau sampai 1.600 px dan berkas asli. Gambar kecil tidak diperbesar. Turunan tidak membawa metadata. Berkas asli dipertahankan utuh, termasuk lokasi EXIF bila ada.

### Google Drive

Folder dibuat dengan ID yang dipesan lebih dahulu dan penanda aplikasi, jadi folder lain bernama sama tidak pernah dipakai.

```text
JEJAK/
  Photos/2026/12/    Thumbnails/    Previews/    Covers/    Stickers/
```

Album hanya ada di PostgreSQL. Memindahkan foto antaralbum tidak menyentuh Drive. Berkas yang dipilih lewat Google Picker ditautkan di tempatnya. JEJAK hanya menulis miniatur dan pratinjaunya, dan tidak pernah membuang berkas aslinya.

| Keadaan di Drive                         | Perilaku                                                                                         |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Berkas dipindah folder atau diganti nama | Tetap terbuka karena dirujuk lewat ID.                                                           |
| Isi berubah                              | Ditandai `MEDIA_CHANGED`. Pengguna memilih **Pakai versi baru**, jurnal tidak diam-diam berubah. |
| Di sampah, terhapus, atau izin hilang    | Penanda berbeda. **Tautkan ulang** mempertahankan ID media dan letaknya di jurnal.               |
| Token dicabut                            | Koneksi menjadi `needs_reauth`. Hanya akun Google yang sama yang dapat dihubungkan lagi.         |
| Kapasitas penuh                          | Unggahan berhenti dengan `DRIVE_FULL`. Foto yang sudah masuk tetap ada.                          |

Pembacaan selalu melalui server. Optimasi baca langsung dari browser sengaja tidak dibuat: `drive.file` tidak memiliki padanan hanya-baca, sehingga token di browser juga dapat mengubah dan menghapus berkas aplikasi. Token Picker adalah satu-satunya pengecualian. Token itu berumur pendek, hanya berada di memori jendela pemilih, dan jendela tersebut memiliki CSP sendiri.

### JEJAK Cloud

Kunci objek acak dengan prefiks buram per akun, ditulis memakai precondition `ifGenerationMatch=0`. Bila `JEJAK_GCS_SIGNED_READS=true`, browser dapat meminta tautan baca 5 menit setelah pemilik diperiksa. Tautan tidak dicatat dan tidak disimpan. Bila CORS atau jaringan gagal, browser kembali memakai proxy.

### Memindahkan Drive ke Cloud

Pengguna memilih seluruh foto, satu album, atau foto tertentu, lalu melihat jumlah dan ukuran sebelum mulai. Worker menyalin seluruh varian, memeriksa ukuran dan checksum, membaca kembali hasilnya, lalu mengganti lokasi dalam satu transaksi dengan pemeriksaan versi. Bila sesuatu gagal, lokasi lama tetap berlaku. Pekerjaan dapat dijeda, dilanjutkan, dihentikan dan diulang untuk yang gagal. Salinan di Drive tidak dihapus otomatis. **Kembalikan ke Drive** memakai lagi salinan yang isinya masih sama. **Buang salinan lama** memindahkan salinan buatan JEJAK ke sampah Drive.

### Melepas dan menghapus

| Tindakan             | Akibat                                                                                                      |
| -------------------- | ----------------------------------------------------------------------------------------------------------- |
| Keluarkan dari album | Foto kembali ke Ruang Tunggu. Jurnal dan berkas tidak berubah.                                              |
| Lepas dari arsip     | Foto hilang dari arsip dan jurnal yang memakainya. Berkas tetap ada dan muncul di **Penyimpanan → Berkas**. |
| Pindahkan ke sampah  | Hanya untuk media yang tidak dipakai. Drive memakai sampah Google. Cloud dan server memakai sampah JEJAK.   |

Media Cloud dan server dihapus permanen setelah `JEJAK_TRASH_DAYS`. Sampah Drive mengikuti jadwal Google. Bucket dengan soft delete tetap menagih objek terhapus sampai masa retensinya selesai.

## Langganan

- Pembayaran memakai halaman Midtrans Snap dan berlaku satu bulan kalender. Tidak ada tagihan otomatis.
- Waktu disimpan sebagai UTC dan tanggal dihitung menurut WIB. Tanggal acuan dipertahankan: mulai 31 Januari berakhir 28 Februari, lalu 31 Maret.
- Perpanjangan lebih awal ditambahkan setelah akhir periode berjalan.
- Upgrade berlaku segera. Nilai sisa paket lama dibagi harga paket baru dan menjadi tambahan waktu. Contoh: sisa 15 hari Plus menjadi sekitar 4,9 hari Premium.
- Paket yang lebih murah mulai setelah periode berjalan habis.
- Refund penuh dan chargeback mencabut periode terkait. Refund sebagian hanya dicatat.
- Setelah berakhir, foto Cloud masih dapat dibuka dan diekspor selama `JEJAK_CLOUD_GRACE_DAYS`. Sesudahnya akses Cloud ditangguhkan sampai diperpanjang. Tidak ada arsip yang dihapus otomatis. Foto Drive tetap berfungsi.

Paket aktif hanya setelah server menanyakan status ke Midtrans dan mencocokkan pesanan, merchant, jumlah, mata uang serta pemeriksaan fraud. Halaman kembali dari browser tidak memberi hak apa pun. Notifikasi yang hilang diperiksa ulang oleh worker setiap lima menit.

## Variabel lingkungan

Salin `.env.example` ke `.env`, atau isi di pengelola rahasia server. Variabel sebuah fitur yang hanya terisi sebagian menghentikan server saat mulai. Fitur yang dibiarkan kosong tampil sebagai **Belum aktif**.

| Variabel                        | Wajib untuk     | Isi dan sumber                                                                                                  |
| ------------------------------- | --------------- | --------------------------------------------------------------------------------------------------------------- |
| `JEJAK_API_ORIGIN`              | Semua, produksi | Origin publik, misalnya `https://jejak.example`.                                                                |
| `JEJAK_GOOGLE_CLIENT_ID`        | Drive           | OAuth client tipe Web application di Google Cloud Console.                                                      |
| `JEJAK_GOOGLE_CLIENT_SECRET`    | Drive           | Rahasia client yang sama.                                                                                       |
| `JEJAK_GOOGLE_REDIRECT_URI`     | Drive           | `https://jejak.example/api/v1/storage/drive/callback`, sama persis dengan yang terdaftar.                       |
| `JEJAK_TOKEN_KEYS`              | Drive           | `v1:<32 byte base64>`. Kunci pertama dipakai menulis, kunci berikutnya hanya membaca.                           |
| `JEJAK_GOOGLE_PICKER_KEY`       | Picker          | API key browser, dibatasi ke Google Picker API dan origin JEJAK.                                                |
| `JEJAK_GOOGLE_PROJECT_NUMBER`   | Picker          | Nomor proyek, bukan ID proyek.                                                                                  |
| `JEJAK_GCS_BUCKET`              | Cloud           | Nama bucket privat untuk lingkungan ini.                                                                        |
| `JEJAK_GCS_PROJECT_ID`          | Opsional        | Bila tidak terbaca dari kredensial.                                                                             |
| `JEJAK_GCS_KEY_FILE`            | Opsional        | Path absolut kunci service account di luar proyek. Kosong berarti Application Default Credentials.              |
| `JEJAK_GCS_SIGNED_READS`        | Feature flag    | `false` bawaan. Aktifkan setelah CORS bucket diatur.                                                            |
| `JEJAK_MIDTRANS_SERVER_KEY`     | Pembayaran      | Dasbor Midtrans, menu Access Keys, sesuai lingkungan.                                                           |
| `JEJAK_MIDTRANS_MERCHANT_ID`    | Pembayaran      | Dasbor Midtrans.                                                                                                |
| `JEJAK_MIDTRANS_SIGNATURE_KEYS` | Pembayaran      | Signature Secret Key, pisahkan dengan koma saat rotasi. Kosong berarti Server Key.                              |
| `JEJAK_MIDTRANS_ENV`            | Opsional        | `sandbox` bawaan. `production` hanya diterima bila `NODE_ENV` produksi.                                         |
| `JEJAK_CLOUD_GRACE_DAYS`        | Opsional        | Bawaan 30.                                                                                                      |
| `JEJAK_TRASH_DAYS`              | Opsional        | Bawaan 30.                                                                                                      |
| `JEJAK_SERVER_UPLOADS`          | Feature flag    | `auto` menerima unggahan ke server hanya selama Drive dan Cloud belum aktif. `true` atau `false` menetapkannya. |
| `JEJAK_WORKER`                  | Opsional        | `inline` menjalankan tugas di proses API. `external` bila `npm run storage:worker` berjalan sendiri.            |

Pembelian tetap tertutup selama `JEJAK_GCS_BUCKET` kosong, walaupun kunci Midtrans terisi.

## Menyiapkan dari awal

Buat proyek Google Cloud, bucket, OAuth client dan akun Midtrans terpisah untuk pengembangan dan produksi. Jangan berbagi bucket, kunci enkripsi atau database antarlingkungan.

### 1. Database

```sh
npm ci
npm run migrate
npm run seed
```

### 2. Google Drive

1. Aktifkan **Google Drive API** di Google Cloud Console.
2. Isi layar persetujuan OAuth. Tambahkan hanya scope `https://www.googleapis.com/auth/drive.file`, domain, kebijakan privasi, dan penguji. Selama status aplikasi masih _Testing_, refresh token berakhir setelah 7 hari.
3. Buat OAuth client **Web application** dan daftarkan redirect URI. Untuk pengembangan gunakan `http://127.0.0.1:4174/api/v1/storage/drive/callback`.
4. Buat kunci enkripsi langsung ke tempat rahasia, bukan ke chat atau tiket: `node -e "console.log('v1:' + require('crypto').randomBytes(32).toString('base64'))"`.
5. Isi keempat variabel Drive dan mulai ulang API.

Rotasi kunci: tulis `v2:<baru>,v1:<lama>` lalu mulai ulang. Token dienkripsi ulang ketika diperbarui. Lepaskan `v1` setelah `SELECT count(*) FROM life_archive.storage_connections WHERE key_version = 'v1'` menghasilkan nol. Kehilangan semua kunci hanya memaksa pengguna menghubungkan ulang.

### 3. Google Picker, opsional

Aktifkan **Google Picker API** di proyek yang sama, buat API key browser, batasi ke API itu dan origin JEJAK, lalu isi kedua variabel Picker.

### 4. JEJAK Cloud

1. Buat bucket di region yang dekat dengan server. Aktifkan **uniform bucket-level access** dan **public access prevention**. Tentukan masa soft delete dengan sadar karena objek terhapus tetap ditagih.
2. Buat service account khusus. Beri `roles/storage.objectUser` hanya pada bucket ini, atau peran khusus berisi `storage.objects.create`, `get`, `list` dan `delete`.
3. Gunakan identitas bawaan platform bila tersedia. Bila tidak, simpan berkas kunci di luar proyek dan isi `JEJAK_GCS_KEY_FILE`.
4. Untuk tautan bertanda tangan tanpa berkas kunci, service account memerlukan `iam.serviceAccounts.signBlob` atas dirinya. Atur CORS berikut sebelum menyalakan `JEJAK_GCS_SIGNED_READS`.

```json
[
  {
    "origin": ["https://jejak.example"],
    "method": ["GET"],
    "responseHeader": ["Content-Type"],
    "maxAgeSeconds": 3600
  }
]
```

### 5. Midtrans

1. Mulai dari akun sandbox. Isi Server Key, Merchant ID dan Signature Secret Key.
2. Daftarkan Payment Notification URL `https://jejak.example/api/v1/billing/midtrans/notification`. Alamat harus HTTPS dan dapat dijangkau dari internet.
3. Uji pembayaran sukses, pending, ditolak, kedaluwarsa dan refund di sandbox sebelum memakai kunci produksi.

### 6. Media lama

Baris lama tidak diberi lokasi otomatis. Bila seluruh media lama dipastikan berasal dari satu driver, catat dengan perintah berikut. Tanpa `--apply`, hasilnya hanya jumlah dan sampel.

```sh
npm run storage -- identify --provider local
npm run storage -- identify --provider local --apply
```

Bila hasilnya campuran atau ada yang tidak ditemukan, biarkan jalur baca lama. `JEJAK_MEDIA_DIR` dan `JEJAK_S3_*` boleh terisi bersamaan. Driver yang bukan `JEJAK_MEDIA_DRIVER` hanya dipakai membaca.

## Worker dan pemeriksaan

| Perintah                                         | Fungsi                                                                                   |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------- |
| `npm run storage:worker`                         | Pemindahan, pemulihan unggahan, status pembayaran, penghapusan sampah dan metrik.        |
| `npm run storage -- usage [--apply]`             | Mencocokkan bucket dengan database. `--apply` hanya menghapus objek yatim.               |
| `npm run storage -- derive --limit 50 [--apply]` | Membuat pratinjau foto lama secara bertahap. Berkas asli tidak berubah.                  |
| `npm run storage -- purge [--apply]`             | Menghapus isi sampah yang melewati masa tunggu.                                          |
| `npm run storage -- billing`                     | Memeriksa ulang pembayaran ke Midtrans. Status dapat berubah.                            |
| `npm run media:cleanup [-- --apply]`             | Objek yatim pada driver server. Lihat [media privat](media.md#membersihkan-objek-yatim). |

Beberapa worker boleh berjalan bersamaan. Pekerjaan diklaim dengan lease dan dilanjutkan setelah proses mati. Tidak ada cron tambahan selama salah satu mode worker berjalan. Berkas Drive di luar catatan JEJAK tidak pernah dipindai atau dihapus. Metrik tertulis tiap lima menit sebagai `metrik [...]` berisi nama operasi, jumlah dan waktu, tanpa ID, nama berkas, token, koordinat atau URL.

## Kontrak API

Semua rute memakai prefiks `/api/v1`, cookie sesi, dan header `X-Jejak: account` saat menulis. Media milik akun lain selalu menghasilkan 404.

| Rute                                                                             | Fungsi                                                                          |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| GET, PATCH `/storage`                                                            | Ringkasan dan `{ "destination": "google_drive" \| "gcs" \| "server" }`.         |
| POST `/storage/drive/connect`, `/complete`, `/disconnect`                        | Memulai OAuth, menyelesaikan dengan `code` dan `state`, memutuskan.             |
| GET `/storage/drive/space`                                                       | Kapasitas akun Google. `limit` bernilai `null` bila Google tidak memberi batas. |
| POST `/storage/drive/picker-token`, `/storage/drive/link`                        | Token Picker berumur pendek dan penautan `{ "file_id" }`.                       |
| POST `/media/{kind}`                                                             | Unggah. Header opsional `X-Jejak-Upload-Key` dan `X-Jejak-Destination`.         |
| GET `/media/{id}`, POST `/media/{id}/url`                                        | Byte lewat proxy, atau tautan sementara bila aktif.                             |
| POST `/media/{id}/check`, `/media/{id}/replace`                                  | Memeriksa sumber, menerima versi baru, atau menautkan `{ "file_id" }`.          |
| GET `/storage/media?state=unused` atau `trashed`                                 | Media yang tidak dipakai atau di sampah.                                        |
| POST `/storage/media/trash`, `/restore`                                          | `{ "ids": [...] }`, 1 sampai 100.                                               |
| POST `/storage/jobs/preview`, GET dan POST `/storage/jobs`                       | `{ "all": true }`, `{ "album": id }`, atau `{ "photos": [...] }` sampai 500.    |
| POST `/storage/jobs/{id}/{pause, resume, cancel, retry, restore, trash-sources}` | Mengendalikan pemindahan.                                                       |
| GET, PATCH `/billing`                                                            | Paket, hak, riwayat, serta `renew` dan `next_plan`.                             |
| POST `/billing/quote`, `/billing/orders`                                         | `{ "plan" }`. Harga dan periode selalu ditentukan server.                       |
| POST `/billing/orders/{id}/refresh`, `/cancel`                                   | Memeriksa status ke Midtrans atau membatalkan.                                  |
| POST `/billing/midtrans/notification`                                            | Webhook tanpa sesi, dibatasi 16 KiB dan diperiksa tanda tangannya.              |

Error memakai bentuk `{ "success": false, "error": { "code", "message" } }`.

| Status | Kode                                                                                                   |
| ------ | ------------------------------------------------------------------------------------------------------ |
| 400    | `OAUTH_STATE`                                                                                          |
| 403    | `CLOUD_PLAN_REQUIRED`, `CLOUD_SUSPENDED`, `DRIVE_SCOPE`                                                |
| 409    | `DRIVE_ACCOUNT_MISMATCH`, `MEDIA_IN_USE`, `ORDER_PENDING`, `PLAN_SCHEDULED`, `JOB_ACTIVE`, `JOB_STATE` |
| 422    | `STORAGE_REQUIRED`, `FILE_UNSUPPORTED`, `MEDIA_RELEASED`, `UPLOAD_KEY_REUSED`                          |
| 423    | `UPLOAD_IN_PROGRESS`                                                                                   |
| 424    | `DRIVE_RECONNECT`, `DRIVE_FORBIDDEN`, `MEDIA_MISSING`, `MEDIA_TRASHED`, `MEDIA_CHANGED`                |
| 429    | `PROVIDER_LIMIT`                                                                                       |
| 503    | `NOT_CONFIGURED`, `PROVIDER_DOWN`, `PAYMENT_DOWN`                                                      |
| 507    | `CLOUD_QUOTA`, `DRIVE_FULL`                                                                            |

**Batas transfer.** Satu gambar 10 MiB, 8.192 px per sisi dan 25 juta piksel. Tiap proses API memproses dua unggahan dan dua belas pembacaan bersamaan, sisanya mengantre. Permintaan Drive dibatasi 30 detik per percobaan. Gangguan sementara diulang paling banyak empat kali dengan jeda acak yang meningkat dan mengikuti `Retry-After`.

## Skema

| Migrasi                                 | Tabel                                                                                                         |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `20261224084241_add_media_locations`    | `storage_connections`, `storage_folders`, `storage_preferences`, `media_locations`, peran pada `media_assets` |
| `20261224084242_add_storage_billing`    | `storage_plans`, `payment_orders`, `user_subscriptions`, `payment_events`                                     |
| `20261224084243_add_storage_operations` | `oauth_states`, `upload_operations`, `media_jobs`, `media_job_items`                                          |

FK gabungan `(user_id, id)` mencegah lokasi, koneksi, operasi dan pekerjaan menunjuk milik akun lain. Pemakaian dihitung dari lokasi dan reservasi, bukan dari angka penghitung yang dapat melenceng. Uang dan byte berupa bilangan bulat.

## Rilis bertahap

1. Cadangkan PostgreSQL bersama direktori atau bucket media lama. Uji pemulihannya.
2. Terapkan migrasi dan seed. Jalankan versi baru dengan semua variabel fitur kosong. Perilaku unggah lama tetap berlaku. Periksa beberapa akun lama.
3. Jalankan `identify` sebagai simulasi, periksa hasilnya, lalu terapkan bila yakin.
4. Aktifkan Drive untuk penguji terdaftar. Coba hubungkan, unggah, cabut izin di Google, lalu hubungkan ulang.
5. Aktifkan Cloud tanpa Midtrans dan jalankan `usage`. Pembelian masih tertutup.
6. Aktifkan Midtrans sandbox di lingkungan uji. Setelah lulus, isi kunci produksi di lingkungan produksi dan lakukan satu transaksi kecil yang disetujui pemilik usaha.
7. Nyalakan `JEJAK_GCS_SIGNED_READS` terakhir, setelah CORS terbukti.

## Pemulihan

- **Matikan fitur, jangan mundurkan skema.** Mengosongkan variabel Midtrans menutup pembelian. Setel `JEJAK_WORKER=external` tanpa menjalankan worker untuk menghentikan pemindahan. Jangan mengosongkan variabel Drive atau bucket selama masih ada media di sana karena foto itu tidak dapat dibuka.
- Kode versi lama tidak mengenal `media_locations`. Setelah ada foto di Drive atau Cloud, perbaiki dengan rilis maju, bukan kembali ke versi lama.
- Rollback ditolak selama ada media di Drive atau Cloud, koneksi tercatat, riwayat pembayaran, unggahan tertunda, atau pemindahan berjalan. Penolakan ini disengaja. Pulihkan dari cadangan bila database harus kembali ke keadaan sebelum rilis.
- Setelah memulihkan database lama, objek yang lebih baru di bucket akan terlihat yatim. Jangan jalankan `usage --apply` sebelum selisihnya ditinjau.

## Privasi

JEJAK menyimpan nama foto, tanggal, ukuran, checksum, ID berkas Drive, ID akun Google yang stabil, dan alamat email yang sudah disamarkan. Refresh token dienkripsi AES-256-GCM dan dihapus ketika koneksi diputuskan. Access token hanya berada di memori. Foto Drive melewati memori server tanpa salinan permanen. Data kartu tidak pernah melewati atau disimpan JEJAK. Cadangan JSON tidak memuat token, letak objek atau tautan sementara, tetapi tetap berisi foto asli.

Pengguna dapat mencabut izin di `https://myaccount.google.com/permissions`. Memutuskan koneksi atau mencabut izin tidak menghapus berkas.

## Memperkirakan biaya

Belum ada pengukuran produksi, sehingga dokumen ini tidak menyatakan paket mana pun menguntungkan. Hitung per bulan dengan angka dari metrik, laporan tagihan, dan [harga Cloud Storage](https://cloud.google.com/storage/pricing) untuk region yang dipakai.

```text
penyimpanan = rata-rata GB tersimpan (aktif + sampah + soft delete) × harga region
operasi     = unggahan × 3 varian × harga kelas A + pembacaan × harga kelas B
egress      = byte bucket → server di luar region + byte server atau bucket → pengguna
server      = CPU Sharp, memori, PostgreSQL, cadangan
transaksi   = biaya Midtrans per metode bayar + pajak yang berlaku
```

Unggahan satu foto menulis tiga objek. Proxy memindahkan byte dua kali, tautan langsung sekali. Google Drive tidak menagih penyimpanan ke JEJAK, tetapi egress server tetap ada. Periksa juga [kuota Drive API](https://developers.google.com/workspace/drive/api/guides/quotas), termasuk rencana biaya pemakaian di atas ambang.

## Pemeriksaan sebelum peluncuran

- [ ] Uji OAuth, unggah, baca, sampah dan Picker dengan akun Google uji.
- [ ] Uji unggah, baca, hapus, dan tautan sementara pada bucket uji. Pastikan akses publik ditolak.
- [ ] Uji Midtrans sandbox melalui webhook HTTPS, termasuk refund.
- [ ] Baca ulang [ketentuan Drive API](https://developers.google.com/workspace/drive/api/terms) dan [panduan scope](https://developers.google.com/workspace/drive/api/guides/api-specific-auth). Pastikan pemakaian Drive sebagai penyimpanan pribadi pengguna sesuai, lalu selesaikan verifikasi merek aplikasi.
- [ ] Terbitkan kebijakan privasi, ketentuan refund, dan kebijakan retensi yang disetujui pemilik usaha.
- [ ] Ukur biaya dan latensi nyata pada pengguna terbatas.

## Mencoba tanpa kredensial

Buka `preview.html`, lalu **Cadangan → Penyimpanan (simulasi)**. Seluruh isi panel berada di memori, tanpa jaringan dan tanpa mengubah arsip. Untuk pengujian otomatis lihat [rencana pengujian](rencana-pengujian.md#penyimpanan-dan-langganan).
