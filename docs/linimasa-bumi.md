# Linimasa: bumi interaktif

Linimasa membuka bumi kecil yang dapat diputar. **Tampilkan kegiatan** memunculkan tempat yang pernah dikunjungi, lalu **Putar perjalanan** menayangkan kunjungan dalam urutan waktu. Tampilan lama tetap ada sebagai **Foto per bulan**, dengan kontrak `GET /api/v1/timeline` yang tidak berubah.

## Modul

| Berkas di `src/timeline/`                                               | Tanggung jawab                                                                                        |
| ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `stage.js`                                                              | Masa hidup panggung, satu loop render, keadaan tampilan, mode bumi, kegiatan dan tur.                 |
| `events.ts`                                                             | Klik, papan ketik, geser playhead dan rentang waktu.                                                  |
| `geo.js`, `camera.js`, `gestures.js`                                    | Konvensi koordinat, proyeksi, jalur kamera dan input.                                                 |
| `time.js`, `filter.js`, `cluster.js`                                    | Zona waktu, rentang, jumlah tempat dan kunjungan, pengelompokan pin.                                  |
| `tour.js`                                                               | Segmen tur dan `evaluate(tur, detik)` yang murni, sehingga seek mundur selalu sama.                   |
| `route.js`                                                              | Segmen antarkunjungan, pemilihan lintasan terekam, potongan garis pada waktu t dan wilayah rangkuman. |
| `photo-pick.js`                                                         | Foto sumber dan foto kunjungan dari tautan kunjungan itu sendiri.                                     |
| `annotate.js`, `memories.js`, `tour-cards.js`                           | Tata letak kartu yang murni, kartu yang tampil pada waktu t, dan elemen DOM-nya.                      |
| `globe/`                                                                | Renderer Three.js, shader daratan, laut, pohon, awan dan tingkat kualitas.                            |
| `mercator.js`, `base-map.js`, `streets.js`, `land-rings.js`             | Bidang Web Mercator, latar bumi 2D dan pantai, serta jalan OpenStreetMap luring.                      |
| `map-provider.js`, `online/`                                            | Titik sambung dan adapter Google Maps, hanya di build server.                                         |
| `plan.js`, `pins.js`, `panel.js`                                        | Garis perjalanan, penunjuk, pin DOM dan zona waktu.                                                   |
| `visit-editor.ts`, `record-dialog.ts`, `import-dialog.ts`               | Dialog kunjungan, rekaman dan impor. Tidak ada yang tersimpan sebelum disetujui.                      |
| `views.ts` dan berkas `.tsx`                                            | Snapshot tampilan serta komponen React untuk bilah, panel, kartu dan dialog.                          |
| `google.js`, `photo-metadata.js`, `record.js`, `stays.js`               | Pembaca data tanpa UI, dapat diuji di Node.                                                           |
| `commands.js`, `places.js`, dan [`journey.js`](../src/model/journey.js) | Perubahan arsip yang murni, saran tempat serta validasi yang sama untuk browser dan server.           |

`stage.js` dipanggil oleh `render.ts`, jadi tidak boleh mengimpor `history.ts`. Kamera, filter, cluster, posisi pemutar dan perjalanan contoh tidak masuk arsip atau cadangan.

## Garis dan foto selama tur

- Setiap pasangan kunjungan berturutan pada posisi berbeda menjadi satu segmen dengan kunci ID kunjungan. Kunjungan ulang di tempat yang sama hanya mengganti waktu dan foto.
- Titik segmen menyimpan kemajuan 0 sampai 1. `cutSegment` memotongnya menurut waktu virtual, jadi jeda, seek dan kecepatan selalu memberi gambar yang sama.
- **Lintasan terekam** (solid) dipakai hanya bila sampelnya berada di antara akhir kunjungan pertama dan awal kunjungan kedua, dan kedua ujung rekaman berada dalam 1,5 kali jarak kedua tempat ditambah 1 km. Bagian yang tidak terekam digambar sebagai **Urutan kunjungan** (putus-putus). Hari dengan kunjungan tanpa jam diberi label **Urutan belum pasti**.
- Jarak waktu dua minggu atau lebih tidak dihubungkan garis. Penanda jeda atau pergantian tanggal tetap tampil.
- Tur menggambar garisnya sendiri. Pilihan Lintasan terekam dan Penghubung antartempat di menu tidak berubah.
- **Foto sumber** berarti `visit.source` adalah `photo` dan `sourceId` menunjuk foto yang masih ada serta masih tertaut. Selain itu labelnya **Foto kunjungan**, dan foto bawaan contoh berlabel **Foto ilustrasi**. Panel tempat menyebut koordinatnya sebagai **Lokasi kunjungan** beserta asalnya, bukan sebagai lokasi pengambilan setiap foto. Mengubah waktu mulai, atau memindahkan titik lebih dari 300 m, mengubah sumber kunjungan menjadi `manual`. Penyimpanan akun menerjemahkan `sourceId` ke ID foto dari server.
- Tata letak kartu dihitung pada kamera pemberhentian lalu diinterpolasi. Saat pengguna menggeser peta, tata letak mengikuti kamera dan mempertahankan sisi kartu selama masih layak.
- Paling banyak 300 segmen selesai digambar sekaligus. Kartu yang tampil dibatasi: di layar lebar satu aktif dan empat terdahulu, atau tujuh pada rangkuman; di ponsel satu aktif dan satu tambahan.
- Perjalanan yang muat dalam satu wilayah ditutup dengan bingkai seluruh jalur. Perjalanan lintas belahan bumi menampilkan tombol per wilayah.

## Gambar bumi

- Proyeksi memakai bujur 0 di +X, 90° BT di −Z dan utara di +Y. Pin, kamera, shader dan denah memakai rumus yang sama di `geo.js`.
- Daratan digambar sebagai lapisan rumput bertumpuk di atas laut, dengan tebing tanah di garis pantai. Pohon ditanam menurut tutupan lahan dengan seed tetap. Awan orisinal dibuat dari derau tiga dimensi.
- Di bawah cakupan 700 km, bumi berganti ke bidang Web Mercator dengan utara di atas. Kembali ke bumi terjadi di atas 950 km. Pusat Bandung memiliki jalan OpenStreetMap luring, dan versi server dapat memuat Google Maps untuk semua tempat. Lihat [peta jalan](peta-daring.md). Garis pantai 1:10 juta disamarkan pada skala kota karena tidak cukup teliti.
- Pemberhentian tur dan tempat tunggal turun sampai kira-kira 1,6 km, atau lebih lebar bila tetangganya masih dalam 4 km. Koordinat dengan paling banyak dua angka desimal dianggap berpresisi kota dan dibingkai lebih lebar. Di antara dua kota kamera naik lebih dulu.
- Kualitas turun otomatis bila frame lambat. Tanpa WebGL 2, saat konteks hilang, atau bila grafis dihitung prosesor, bumi 2D dan daftar tempat mengambil alih.
- Semua sumber daya grafis dilepas saat meninggalkan Linimasa. Tekstur baru didekode saat Linimasa dibuka.

## Sumber data dan lisensi

| Aset di `src/assets/earth/` | Sumber                                                                                                                                                         | Hasil                               |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| `land-color.webp`           | [Natural Earth I dengan tutupan lahan, 10m](https://www.naturalearthdata.com/downloads/10m-raster-data/10m-natural-earth-1/), domain publik                    | 4096 × 2048                         |
| `coast.webp`, `land.js`     | Natural Earth daratan, pulau kecil dan danau 1:10m, domain publik                                                                                              | Jarak pantai 4096 × 2048 dan vektor |
| `relief.webp`               | [Terrain Tiles di AWS Open Data](https://registry.opendata.aws/terrain-tiles/), zoom 4. Memuat data SRTM, GMTED2010 dan ETOPO1, dengan atribusi Mapzen/Tilezen | 2048 × 1024                         |
| `forest.webp`               | Turunan warna tutupan lahan Natural Earth                                                                                                                      | 1024 × 512                          |
| `clouds.webp`               | Derau orisinal dari skrip proyek                                                                                                                               | 2048 × 1024                         |

Gambar acuan artistik tidak disertakan atau dipakai sebagai tekstur. Unduh `NE1_LR_LC.zip`, `ne_10m_land.zip`, `ne_10m_minor_islands.zip` dan `ne_10m_lakes.zip` dari Natural Earth serta ubin `terrarium/4/x/y.png` ke satu folder sesuai kepala skrip, lalu jalankan:

```sh
python3 -I scripts/geo/prepare.py FOLDER_SUMBER src/assets/earth
```

## Pustaka vendor

`three` 0.188.0 dan `exifr` 7.1.3 (keduanya MIT) dikunci di `package-lock.json`. Kedua pustaka ini tidak diimpor langsung dari npm oleh entry browser. `npm run vendor` membundel berkas yang disebut satu per satu di `scripts/vendor.js` ke `src/vendor/`, bersama lisensinya. Berkas lain, traversal, `.env` dan symlink ditolak. `npm run vendor:check` dan tes hanya membandingkan hasil, tidak memperbaruinya. Untuk memperbarui versi, ubah versi di `package.json` dan `scripts/vendor.js`, jalankan `npm install`, lalu `npm run vendor`.

Build menghapus spasi JavaScript dan CSS agar `preview.html` tetap di bawah batas 26 MB.

## Waktu, tempat dan bukti

- Tanggal berkas foto tidak pernah menjadi jam atau lokasi. Kunjungan tanpa jam disimpan sebagai tanggal, tampil sebagai **Jam tidak diketahui**, dan dipisahkan ketika filter memakai jam.
- Kunjungan berjam disimpan dalam UTC dengan zona asal. Filter memakai rentang [awal, akhir) dalam zona yang tampil di panel periode.
- Tempat yang sama dikenali otomatis hanya dari ID penyedia yang sama. Kedekatan dan nama hanya menghasilkan saran. Gabung, pisah, hapus dan koreksi dapat diurungkan.
- Lintasan terputus pada jeda lebih dari sepuluh menit. **Penghubung antartempat** hanya menunjukkan urutan, bukan rute.
- Singgah dari rekaman (radius 50 m, minimal lima menit) hanya dugaan sampai dicentang.

## Lokasi dan privasi

Lokasi perangkat dibaca hanya setelah **Gunakan lokasi saat ini** atau **Mulai merekam**. Perekaman berhenti saat selesai, akun terkunci atau halaman ditutup. Browser dapat menahan lokasi saat tab tersembunyi, jadi rekaman penuh sehari tidak dijanjikan. Geolokasi umumnya membutuhkan HTTPS atau localhost; pada berkas HTML yang dibuka langsung, izinnya bergantung pada browser.

Metadata foto dan JSON Google diproses di perangkat. Tidak ada permintaan ke layanan peta kecuali pengguna mengaktifkan peta Google di versi server. Mode akun mengirim tempat, kunjungan dan lintasan yang disimpan ke server JEJAK milik akun itu.

## Impor Google Maps Timeline

Format yang dikenali adalah ekspor ponsel dengan `semanticSegments` dan varian larik dari iPhone. Takeout lama (`timelineObjects`, `Records.json`) ditolak dengan penjelasan. Batasnya 80 MB per berkas, 20.000 kunjungan dan 200.000 titik lintasan per arsip. Google dapat mengubah format sewaktu-waktu. Berkas tidak memuat nama tempat, jadi namanya diisi pengguna.

Impor ulang melewati kunjungan yang sudah ada berdasarkan waktu mulai dan tempat asal, sehingga koreksi tetap utuh. Kunjungan yang sudah dihapus dianggap baru bila berkasnya diimpor lagi.

## Papan ketik

| Tombol               | Fungsi                                       |
| -------------------- | -------------------------------------------- |
| Panah, `+`, `−`      | Memutar dan memperbesar saat bumi terpilih   |
| Spasi                | Putar atau jeda tur                          |
| Panah kiri dan kanan | Kunjungan sebelumnya dan berikutnya di tur   |
| Escape               | Batal memilih titik, keluar tur, tutup panel |

## Pengujian

`tests/timeline.test.js`, `tests/tour-route.test.js` dan `tests/vendor.test.js` berjalan dengan `npm test`. `tests/street-map.test.js` memeriksa proyeksi, skala, data jalan dan perkiraan rute, dan `tests/maps-server.test.js` memeriksa konfigurasi, CSP dan layanan rute. `npm run test:timeline` menguji `preview.html` secara luring di Chrome, lalu versi server dengan SDK peta tiruan. Isi `JEJAK_TEST_PLAYWRIGHT` dan `JEJAK_TEST_CHROME` bila Playwright atau Chrome tidak berada di lokasi baku. Relasi akun diuji oleh `npm run test:db`, skema lokal oleh `npm run test:postgres`.
