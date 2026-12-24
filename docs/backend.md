# Backend akun JEJAK tahap 9

## Menjalankan dan memeriksa

Gunakan Node.js 22+ dan jalankan `npm ci` dari akar proyek. Bila belum ada `.env`, salin `.env.example` dan atur koneksi mengikuti [panduan PostgreSQL](database.md#persiapan). Gunakan skema yang telah dimigrasikan. Server tidak menjalankan migrasi saat mulai.

```sh
npm run api
```

Buka aplikasi akun di `http://127.0.0.1:4174/`. Di terminal kedua, jalankan dua permintaan berikut atau buka alamatnya di browser.

```sh
curl http://127.0.0.1:4174/api/v1/health
curl http://127.0.0.1:4174/api/v1/ready
```

| Proses            | Port bawaan           | Layanan                                                                                                 |
| ----------------- | --------------------- | ------------------------------------------------------------------------------------------------------- |
| `npm run api`     | `JEJAK_API_PORT=4174` | Hapi, autentikasi, sesi, profil, media, album, foto, Linimasa, jurnal, stiker dan pemeriksaan kesehatan |
| `npm run dev`     | `JEJAK_PORT=4173`     | HTML, `/changes`, GET dan PUT `/api/archive` untuk skema `jejak`, serta `/api/maps`                     |
| `npm run preview` | `JEJAK_PORT=4173`     | HTML, `/changes`, `/api/maps` dan penyimpanan IndexedDB di browser                                      |

Pilih port berbeda untuk proses yang berjalan bersamaan. Port dikonfigurasi dalam rentang 1–65535. Setelah mengubah konfigurasi atau kode backend, mulai ulang proses. `scripts/config.cjs` memuat dotenv hanya di Node. `NODE_ENV`, koneksi, TLS dan pool mengikuti [konfigurasi Knex](database.md#persiapan). Lingkungan `test` memakai `TEST_DATABASE_URL` terpisah.

Kedua server terikat ke loopback. Jangan meneruskan port ke jaringan publik. API lokal belum memiliki autentikasi. Server akun tidak mendaftarkan handler arsip, menyajikan direktori statis, atau meneruskan permintaan ke server lokal. `/api/archive` dan `/api/v1/archive` di port akun menghasilkan 404.

## Kontrak HTTP

Respons JSON memakai `Cache-Control: no-store`. Hanya daftar album, daftar foto dan Linimasa menerima parameter kueri yang didokumentasikan. Kedua pemeriksaan publik menerima GET tanpa isi.

| Rute                 | Hasil                                                                                                               |
| -------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `GET /api/v1/health` | 200 dengan `{"success":true,"data":{"status":"ok"}}`. Tidak memakai database.                                       |
| `GET /api/v1/ready`  | 200 dengan `{"success":true,"data":{"status":"ready"}}` bila pemeriksaan akses PostgreSQL berhasil. Selain itu 503. |

Contoh saat database belum siap

```json
{
  "success": false,
  "error": { "code": "SERVICE_UNAVAILABLE", "message": "Layanan belum siap." }
}
```

Gunakan status HTTP dan `error.code` untuk mengenali kegagalan. Validasi menghasilkan 400 `BAD_REQUEST`, rute yang tidak tersedia 404 `NOT_FOUND`, dan exception tak terduga 500 `INTERNAL_ERROR`. Untuk rute dengan isi, konfigurasi dasar Hapi menerima JSON hingga 1 MiB. JSON rusak menghasilkan 400, isi terlalu besar 413 `PAYLOAD_TOO_LARGE` dan tipe media yang tidak didukung 415 `UNSUPPORTED_MEDIA_TYPE`. Batas PUT arsip lokal dan POST [migrasi akun](migrasi-akun.md) masing-masing 64 MiB.

Readiness memeriksa kolom pada `users`, `sessions`, `auth_limits`, `media_assets`, `albums`, `photos`, `journals`, `journal_spreads`, `journal_items`, `stickers` dan `archive_imports` di skema `life_archive` dengan `LIMIT 0`, tanpa mengambil baris. Pemeriksaan bersamaan berbagi kueri yang sedang berjalan. Batas eksekusi kueri 3 detik dan batas respons HTTP 6 detik termasuk waktu menunggu pool. Pemeriksaan ini tidak memvalidasi izin tulis atau seluruh riwayat migrasi. Jika 503 berlanjut, periksa konfigurasi koneksi, hak akses dan `npm run migrate:list` sesuai panduan database.

### Akun dan sesi

Gunakan prefiks `/api/v1/auth`. Kirim `X-Jejak: account` pada semua POST dan DELETE. Registrasi dan login menerima objek `application/json` hingga 4 KiB dengan tepat dua properti string, `email` dan `password`. Rute lain tidak memerlukan isi. Klien HTTP perlu mempertahankan cookie dari login untuk permintaan berikutnya.

| Metode dan path         | Akses      | Hasil dalam `data`                                                           |
| ----------------------- | ---------- | ---------------------------------------------------------------------------- |
| POST `/register`        | Publik     | 201 dengan `userId` publik. Lakukan login secara terpisah.                   |
| POST `/login`           | Publik     | 200 dengan `userId`, `sessionId`, `expiresAt` dan cookie lewat Set-Cookie.   |
| GET `/session`          | Sesi aktif | 200 dengan identitas publik dan waktu kedaluwarsa seperti login.             |
| GET `/sessions`         | Sesi aktif | 200 dengan daftar `sessionId` dan `expiresAt` sesi aktif milik sendiri.      |
| DELETE `/sessions/{id}` | Sesi aktif | 200 dengan `revoked: true` untuk ID sesi milik sendiri.                      |
| POST `/logout`          | Sesi aktif | 200 dengan `revoked: true`. Menghapus sesi saat ini dan mengosongkan cookie. |

ID sesi berupa UUID publik. Klien akun menyertakannya dalam header `X-Jejak-Session` pada permintaan terautentikasi setelah login atau pemeriksaan sesi awal. Bila header ada dan berbeda dari sesi cookie, Hapi menolak dengan 401 sebelum handler dijalankan. ID tersebut tidak bisa dipakai untuk login. Waktu dikirim dalam ISO 8601 UTC. Login ulang dengan cookie akun yang sama mengganti sesi tersebut. Sesi lain tetap berlaku sampai dicabut atau mencapai batas absolut 24 jam. Server memeriksa waktu PostgreSQL setiap kali mengautentikasi dan membersihkan sesi kedaluwarsa saat login berhasil. Menghapus sesi yang sedang dipakai juga mengosongkan cookie.

| Status | `error.code`        | Arti                                                                                   |
| ------ | ------------------- | -------------------------------------------------------------------------------------- |
| 400    | `BAD_REQUEST`       | Format kredensial, ID atau parameter salah, termasuk field tambahan seperti `user_id`. |
| 401    | `UNAUTHORIZED`      | Login gagal atau sesi tidak tersedia, tidak valid, sudah dicabut atau kedaluwarsa.     |
| 403    | `FORBIDDEN`         | Host, origin atau pemeriksaan CSRF gagal.                                              |
| 404    | `NOT_FOUND`         | Sesi tujuan tidak aktif, tidak ada atau milik orang lain.                              |
| 409    | `EMAIL_UNAVAILABLE` | Email tidak tersedia untuk registrasi.                                                 |
| 429    | `TOO_MANY_REQUESTS` | Tunggu sesuai `Retry-After` dalam detik.                                               |

### Profil pengguna aktif

Kedua rute memakai cookie sesi dari login. Identitas tujuan selalu berasal dari sesi. `public_id` sama dengan nilai `userId` pada respons login dan tetap sama setelah perubahan nama.

| Rute               | Permintaan                                                                     | Hasil                                                                      |
| ------------------ | ------------------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| `GET /api/v1/me`   | Tanpa isi                                                                      | 200 dengan `public_id` dan `display_name`. Nama akun baru bernilai `null`. |
| `PATCH /api/v1/me` | Header `X-Jejak: account` dan `Content-Type: application/json`, maksimal 4 KiB | 200 dengan kedua field setelah penyimpanan.                                |

Contoh isi PATCH

```json
{ "display_name": "  Zoé   李  " }
```

Contoh respons PATCH dan GET berikutnya

```json
{
  "success": true,
  "data": { "public_id": "6cacfc95-047d-4000-83cf-f131e4ba98eb", "display_name": "Zoé 李" }
}
```

- PATCH menerima tepat satu properti string `display_name`. Server menerapkan Unicode NFC, membuang spasi tepi dan merapatkan spasi Unicode (kategori `Zs`) menjadi satu spasi biasa. Panjang akhir 1–100 titik kode Unicode.
- Nama harus memuat setidaknya satu huruf atau angka. Tanda diakritik, spasi, titik, apostrof (`'`, `’`), titik tengah (`·`) dan tanda hubung (`-`, `‐`, `‑`) diperbolehkan. Karakter kontrol, baris baru dan karakter Unicode dengan properti `Default_Ignorable_Code_Point` ditolak.
- Nama tidak valid, nilai `null`, parameter kueri atau field tambahan menghasilkan 400 tanpa perubahan. Larangan ini mencakup `id`, `public_id`, `user_id`, hak akses, kredensial serta waktu pembuatan dan pembaruan. PostgreSQL mengatur `updated_at` melalui trigger.
- Sesi yang hilang, dicabut atau kedaluwarsa menghasilkan 401. Pemeriksaan origin dan header tulis berlaku sebelum autentikasi dan dapat menghasilkan 403. Tidak ada rute profil dengan ID pengguna di path.

### Media privat

[Kontrak media](media.md) mencakup unggahan biner hingga 10 MiB untuk foto, sampul dan stiker. GET mengirim gambar hanya setelah pemeriksaan sesi dan kepemilikan. Respons error tetap memakai JSON.

### Album dan foto

[Kontrak tahap 6](album-dan-foto.md) menjelaskan rute album, foto, contoh Bandung dan Linimasa. Semua rute memerlukan sesi. Gunakan ID publik untuk memilih album, foto dan media. Konflik koleksi menghasilkan 409 `CONFLICT`.

### Jurnal dan editor

[Kontrak tahap 7](jurnal-dan-editor.md) mencakup jurnal, spread, item, pengaturan halaman dan stiker. Setiap mutasi pada jurnal atau stiker yang sudah ada memerlukan `revision`, termasuk DELETE.

### Pengamanan

- Validator memeriksa format alamat email ASCII. Spasi tepi dibuang dan huruf dilipat ke huruf kecil sebelum pencarian dan penyimpanan. UNIQUE di PostgreSQL mencegah duplikat dalam registrasi serentak. Registrasi dapat mengungkap ketersediaan alamat. Tahap ini belum memverifikasi kepemilikan kotak surat.
- Password harus memuat 15–128 karakter Unicode yang valid dengan setidaknya satu karakter selain spasi putih. Password dipakai utuh. Pustaka `argon2` menghasilkan salt acak dan hash Argon2id dengan memori 19 MiB, dua iterasi dan paralelisme satu. Login dengan email yang tidak terdaftar juga menjalankan hashing dan menghasilkan error yang sama dengan password salah.
- Jendela tetap 15 menit membatasi login hingga lima percobaan per email serta 60 per alamat koneksi. Login berhasil mereset penghitung email. Registrasi dibatasi 20 per alamat koneksi. PostgreSQL menghitung percobaan secara atomik sebelum hashing. Hapi memakai alamat peer langsung, mengabaikan `X-Forwarded-For`. Pengguna loopback atau satu proxy berbagi batas per alamat.
- Cookie host-only `jejak_session` memakai `HttpOnly`, `SameSite=Strict` dan `Path=/api/v1`. Nilai acak 32 byte hanya dikirim melalui cookie. Database menyimpan digest SHA-256. Jangan mencatat payload, Cookie atau Set-Cookie. Cookie satu host dapat dibagikan antarport. Gunakan host khusus yang tepercaya.
- HTTP tanpa `Secure` hanya untuk loopback pengembangan dan pengujian. Mode `production` dan `docker` mengaktifkan `Secure`. Untuk terminasi TLS pada proxy tepercaya, atur `JEJAK_API_ORIGIN` ke origin HTTPS persis tanpa path atau garis miring akhir dan pertahankan Host asli. Pengaturan ini juga mengaktifkan `Secure`. Hapi sendiri tetap mendengarkan HTTP pada loopback.
- Hapi memeriksa Host dan Origin bila disertakan terhadap origin yang dikonfigurasi atau alamat listener untuk akses akun. Permintaan tulis wajib membawa header khusus dan bila ada, `Sec-Fetch-Site: same-origin`. CORS tetap nonaktif sehingga situs lain tidak mendapat izin preflight. Klien nonbrowser boleh tidak menyertakan Origin.

Rujukan pengamanan mencakup panduan OWASP untuk [autentikasi](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html), [penyimpanan password](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html), [sesi](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html) dan [header khusus untuk CSRF](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html#employing-custom-request-headers-for-ajaxapi).

## Alur kode

1. `scripts/api.js` membaca port dan mengimpor instance bersama dari `src/database/index.js`. Satu proses memakai satu pool. `src/server/account/start.js` mengelola proses mulai dan berhenti.
2. `src/server/account/server.js` menyediakan `createServer({ db, port })`. Parameter opsional `html` menambahkan GET `/` khusus aplikasi akun. Factory mengatur Hapi dan mendaftarkan rute dengan prefix `/api/v1`. Factory dapat dipakai dengan objek uji tanpa membuka port, membaca konfigurasi database atau memasang penangan sinyal.
3. Di `health/`, `routes.js` menghubungkan rute dan aturan di `validation.js`. `handlers.js` menghasilkan respons HTTP. `service.js` mengoordinasikan pemeriksaan dan `repository.js` menjalankan kueri Knex.
4. `response.js` menyediakan `success(data)` dan menangani error Boom melalui `onPreResponse`. Pesan publik berasal dari daftar tetap. Isi exception, SQL dan stack trace tidak dikirim ke klien.
5. Ctrl+C (SIGINT) atau SIGTERM meminta Hapi berhenti menerima koneksi dan memberi waktu hingga 10 detik untuk permintaan aktif. Setelah itu proses menutup pool satu kali. Jika proses gagal membuka port, pool juga ditutup. Pemanggil factory yang menyuntikkan database sendiri tetap bertanggung jawab atas pool tersebut.

### Otorisasi

Strategi `session` di `auth/strategy.js` berlaku secara default. Hanya HTML aplikasi, probe, registrasi dan login yang menetapkan `auth: false`. Pada rute terlindungi, gunakan `request.auth.credentials` dari strategi. Properti `userId` internal merupakan integer dari relasi sesi ke pengguna. Respons HTTP hanya mengembalikan ID publik. Gunakan `ownedRows(db, 'journals', request.auth.credentials)` atau tabel milik pengguna lain yang ditentukan kode server untuk memfilter baca, ubah dan hapus dalam pernyataan SQL yang sama. Pilih kolom secara eksplisit dan jangan meneruskan objek masukan utuh ke Knex.

## Pengujian

`npm run test:api` memakai `server.inject` untuk kontrak HTTP, termasuk rute POST khusus tes untuk menguji parser JSON dan exception. Uji siklus hidup membuka port loopback dinamis. `npm run check` juga menjalankan tes tersebut. Jalankan `npm run test:db` dan `npm run test:postgres` dengan PostgreSQL di PATH untuk memeriksa readiness, migrasi dan pemulihan arsip pada klaster terisolasi.

Tes dua akun di `scripts/auth.integration.js` menggunakan sesi, profil dan jurnal sintetis. `scripts/journals.integration.js` menguji rute produksi dengan cookie kedua akun, media privat, revisi serentak dan kegagalan transaksi. Uji browser tahap 8 mencakup ketiga mode penyimpanan.

## Perjalanan

`GET /api/v1/journey` mengembalikan `{ revision, places, visits, tracks }` milik sesi aktif. `PATCH /api/v1/journey` menerima `revision` terakhir serta `{ put, remove }` untuk setiap koleksi, maksimal 4 MiB dan 5.000 baris per koleksi. Semua perubahan dalam satu permintaan berhasil atau batal bersama, lalu revisi bertambah satu. Revisi lama menerima 409, referensi yang tidak dimiliki akun menerima 404. ID tempat, kunjungan dan lintasan dibuat klien dan unik per akun. Kontrak ini terpisah dari `GET /api/v1/timeline`, yang tetap berisi foto per bulan.

## Peta

`GET /api/v1/maps` mengembalikan kunci browser, Map ID dan ketersediaan rute. `POST /api/v1/maps/route` menerima `{ from: { lat, lon }, to: { lat, lon }, mode }` dan mengembalikan titik perkiraan rute. Keduanya memerlukan sesi, dan rute dibatasi 30 permintaan per menit per akun. Bila `JEJAK_MAPS_BROWSER_KEY` kosong, kuncinya kosong dan CSP halaman tidak berubah. Lihat [peta jalan](peta-daring.md).
