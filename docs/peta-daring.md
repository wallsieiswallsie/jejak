# Peta jalan: luring dan Google Maps

Linimasa memakai bumi Three.js untuk tampilan jauh dan peta jalan untuk tampilan dekat. Peta jalannya bergantung pada cara JEJAK dibuka.

| Cara membuka                    | Penyimpanan                             | Peta dekat                                                                |
| ------------------------------- | --------------------------------------- | ------------------------------------------------------------------------- |
| Klik `preview.html` (`file://`) | IndexedDB milik berkas itu              | OpenStreetMap luring, hanya pusat Bandung. Tidak ada permintaan jaringan. |
| `npm run preview`               | IndexedDB milik `http://127.0.0.1:4173` | Sama, ditambah Google Maps bila kunci diisi dan pengguna mengizinkan.     |
| `npm run dev`                   | PostgreSQL, skema `jejak`               | Sama seperti `preview`.                                                   |
| `npm run api`                   | PostgreSQL per akun                     | Sama, dan konfigurasinya hanya dibaca oleh sesi yang sudah masuk.         |

Browser memisahkan penyimpanan `file://` dan setiap alamat HTTP. Arsip yang dibuat di `preview.html` tidak otomatis muncul di alamat server. Pindahkan dengan **Cadangan** lalu **Pulihkan**.

## Menyalakan Google Maps

Langkah ini dilakukan pemilik akun Google Cloud. JEJAK tidak membuat kredensial dan tidak mengaktifkan penagihan.

1. Buat atau pilih proyek di [Google Cloud Console](https://console.cloud.google.com/), aktifkan penagihan, lalu aktifkan **Maps JavaScript API**. Lihat [harga dan kuota](https://developers.google.com/maps/documentation/javascript/usage-and-billing), dan pasang batas kuota harian serta peringatan anggaran.
2. Buat kunci API untuk browser. Batasi **Websites** ke origin `http://127.0.0.1:4173` tanpa path, tambahkan alamat `npm run api` bila dipakai, dan batasi **API** hanya ke Maps JavaScript API. Lihat [praktik keamanan kunci](https://developers.google.com/maps/api-security-best-practices).
3. Opsional: buat **Map ID** jenis JavaScript, vektor, dengan gaya terang. Kecilkan label usaha dari editor gaya bila perlu. Tanpa Map ID, JEJAK memakai gaya bawaan Google.
4. Opsional, untuk perkiraan rute: aktifkan **Routes API** dan buat kunci kedua yang dibatasi ke API itu dan ke alamat IP server. Jangan pakai kunci browser.
5. Isi `.env`, lalu mulai ulang server:

```sh
JEJAK_MAPS_BROWSER_KEY=
JEJAK_MAPS_MAP_ID=
JEJAK_ROUTES_SERVER_KEY=
```

6. Buka Linimasa, pilih tempat atau putar perjalanan, tekan **Peta** di kiri atas, lalu setujui penjelasannya.

Bila kunci kosong, Linimasa menulis "Peta daring belum diatur di server" dan tetap memakai peta lokal.

## Kunci dan aturan proyek

`AGENTS.md` melarang isi `.env` dikirim ke browser. Maps JavaScript API tidak dapat berjalan tanpa kunci di browser, jadi ada satu pengecualian yang disengaja: `JEJAK_MAPS_BROWSER_KEY` dan `JEJAK_MAPS_MAP_ID`. Keduanya dikirim saat berjalan lewat `GET /api/maps` atau `GET /api/v1/maps`, tidak pernah masuk source, `preview.html`, hasil build, log atau cadangan. Perlindungannya adalah pembatasan origin dan API di Google Cloud. `JEJAK_ROUTES_SERVER_KEY` tidak pernah keluar dari Node. Bila pengecualian ini tidak dikehendaki, kosongkan kuncinya: peta lokal tetap bekerja.

## Cara kerja

- `src/main-online.js` dan entry akun mendaftarkan `src/timeline/online/`. Build `preview.html` memakai `src/main.js`, sehingga tidak memuat kode Google sama sekali.
- `loader.js` memuat skrip resmi satu kali sesudah izin dan ketika skala mendekati peta. `google-map.js` memakai satu `Map` untuk semua pin, filter dan seek.
- Kamera hanya dikendalikan JEJAK. Gerakan bawaan SDK dimatikan, dan `moveCamera()` dipanggil hanya bila pusat atau zoom berubah. Pusat dihitung dalam bidang Mercator supaya tempat tujuan jatuh tepat di ruang bebas panel dan pemutar.
- Pin, garis, penunjuk, kartu dan **Pilih titik di peta** membaca `MapCanvasProjection` dari `OverlayView` pada frame yang sama. Loop JEJAK mendaftarkan frame berikutnya paling akhir, jadi SDK selalu memindahkan peta lebih dulu.
- Koordinat arsip tetap WGS84 `{ lat, lon }`. Perubahan ke `{ lat, lng }` hanya terjadi di `google-map.js`.
- Bumi tetap tampil sampai peta dan proyeksinya siap. Galat kunci, kuota, jaringan atau ubin mengembalikan peta lokal dengan alasan dan tombol **Coba lagi**.
- Baris 26 px di bawah pemutar disediakan untuk logo dan ketentuan Google atau atribusi OpenStreetMap.

## Perkiraan rute

Garis putus-putus **Urutan kunjungan** bukan rute. Menu **Perkirakan rute lewat jalan** muncul bila Routes API diatur dan peta Google sedang dipilih. Pengguna memilih moda, melihat jumlah pasangan titik yang akan dikirim (paling banyak 10), lalu menekan kirim. Hasilnya digambar biru dengan label **Perkiraan rute**, hanya di atas peta Google, hilang saat halaman ditutup, dan tidak menggantikan lintasan GPS.

`POST /api/maps/route` hanya menerima dua koordinat dan satu moda, jarak paling jauh 500 km, dengan batas 30 permintaan per menit untuk setiap akun atau proses lokal. Bidang lain ditolak dan isi galat Google tidak diteruskan.

## Privasi dan penerbitan

Saat peta Google aktif, Google menerima wilayah peta yang dilihat, alamat IP dan informasi browser. JEJAK tidak mengirim foto, EXIF, catatan, nama tempat, tanggal atau isi jurnal. Perkiraan rute mengirim koordinat pasangan yang disetujui.

Sebelum mode ini dibuka untuk orang lain, terbitkan Ketentuan Penggunaan dan Kebijakan Privasi yang menyebut pemakaian Google Maps serta menautkan [ketentuan](https://maps.google.com/help/terms_maps/) dan [kebijakan privasi](https://policies.google.com/privacy) Google, sesuai [kebijakan Maps JavaScript API](https://developers.google.com/maps/documentation/javascript/policies). Konten Google tidak boleh disimpan, digabung dengan peta lain atau dipakai luring.

CSP server hanya berubah bila kunci browser diisi: skrip memakai nonce baru setiap permintaan, dan koneksi, gambar serta bingkai dibatasi ke domain Google yang disebut [panduan CSP](https://developers.google.com/maps/documentation/javascript/content-security-policy). Tanpa kunci, kebijakan lama tetap berlaku.

## Peta OpenStreetMap luring

`src/assets/streets/bandung.js` memuat potongan data vektor: jalan, nama jalan, rel, sungai, taman, area stasiun dan beberapa bangunan umum. Datanya © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) di bawah [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/), diambil dari rilis Overture Maps `2026-12-16.0` dengan pembaruan OSM sampai 28 November 2026. Basis data turunan di berkas itu juga berlisensi ODbL 1.0. Hanya baris yang seluruh sumbernya OpenStreetMap yang dipakai.

| Hal               | Nilai                                                               |
| ----------------- | ------------------------------------------------------------------- |
| Batas             | 6,938° sampai 6,896° LS dan 107,574° sampai 107,638° BT, 7 × 4,6 km |
| Isi               | 13.263 fitur sumber menjadi 7.748 garis dan bidang, 41.693 titik    |
| Ketelitian simpan | Kisi 2×10⁻⁶ derajat (22 cm), penyederhanaan 50 cm                   |
| Ukuran            | 158 KB biner, 247 KB sebagai modul                                  |

Bangun ulang dengan `pyarrow` dan `shapely`. Overture hanya menyimpan rilis terbaru, jadi perbarui `RELEASE` di skrip bila rilis lama sudah dihapus:

```sh
python3 -I scripts/geo/streets.py unduh FOLDER_SUMBER
python3 -I scripts/geo/streets.py susun FOLDER_SUMBER src/assets/streets/bandung.js
```

Di luar batas itu peta tidak mengulang Bandung. Garis putus menandai tepi cakupan, dan keterangan di kiri atas menyebut bahwa jalannya belum ada. Hasil Google tidak pernah digambar di atas peta ini.
