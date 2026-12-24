# Tema Mode Baca

Mode Baca desktop punya enam tema. Taman menjadi pilihan awal, disusul Kafe Saat Hujan, Pesisir Pagi, Kereta Senja, Kemah Kunang-Kunang dan Arsip Analog. Browser mengingat pilihan terakhir di localStorage dengan kunci `jejak-reader-theme`. Jika penyimpanan diblokir atau ID tidak dikenal, pembaca mulai dengan Taman. Pilihan ini tidak masuk ke jurnal, cadangan atau API.

## Kapan tema tampil

- Kontrol **Tema** dan dekorasi hanya tampil pada `screen and (min-width: 1200px) and (orientation: landscape)` ketika jurnal sedang dibaca. Di luar itu pembaca memakai tampilan polos dan pilihan tetap diingat.
- Dekorasi tidak ikut dicetak. Dekorasi dihentikan sementara saat tab tersembunyi.
- `prefers-reduced-motion: reduce` menampilkan komposisi diam, juga ketika pengaturan berubah saat aplikasi terbuka.
- Lapisan yang gagal didekode dilewati. Jika foto latar gagal, pembaca polos tampil dan tema lain tetap bisa dipilih.

## Memilih suasana

Buka **Tema** untuk melihat enam gambar kecil. Klik gambar atau gunakan Tab lalu tombol panah untuk memilih sambil membandingkan suasana. Escape menutup panel dan mengembalikan fokus ke tombol. Tekan Escape lagi untuk kembali ke editor.

Gambar kecil di `src/assets/reader-theme-thumbs/` berasal dari adegan diam tanpa workspace, berukuran 320 × 180 dan maksimal 14 KB. Hanya gambar adegan yang diminta yang didekode. Dua adegan lengkap terakhir disimpan di memori agar pembaca bisa masuk kembali dengan cepat. Kegagalan dekode tidak masuk cache.

## Cahaya dan gerakan

Warna kontrol dan bayangan mengikuti arah cahaya pada tiap foto melalui `body[data-scene]`. Efek pada latar tidak mengubah kertas atau foto jurnal.

- Kafe menampilkan lima lampu di balik kaca, uap, 14 tetes dalam tiga ukuran, jejak basah dan sapuan lampu kendaraan.
- Pesisir menjalankan simulasi air dangkal dengan WebGL 2 pada sudut kiri atas foto. Ombak datang berkelompok dari luar bidang foto, menanjak, pecah menjadi buih, menyapu pasir lalu surut mengikuti kemiringannya. Hembusan angin setempat menguatkan riak dan kilau. Pasir yang terkena air tetap gelap dan mengering perlahan. Bayangan palem tetap diam.
- Kereta menempatkan matahari di antara panorama jauh dan pepohonan. Latar jauh, sawah dan rumput bergerak masing-masing 5, 45 dan 150 piksel per detik. Dua berkas cahaya melintas di meja. Mode diam memakai jendela dari foto dasar.
- Kemah memakai tiga lapisan cahaya lentera, pakis bergoyang dan 12 kunang-kunang pada tiga jarak. Delapan tampak saat diam.
- Arsip memakai foto tanpa bayangan tirai. Lapisan bayangan terpisah bergeser 1% dari lebar foto dalam siklus 30 detik, di bawah tujuh kelompok debu. Kilau mengikuti potongan film. Dalam mode diam bayangan tetap di tengah.

## Aset foto

Setiap folder di `src/assets/reader-themes/` berisi `base.webp` 2560 × 1440 tanpa alpha dan lapisan khusus tema. Kelima latar dibuat dengan ImageGen dari dua potongan foto lama yang saling tumpang tindih. Hasil 2172 × 724 per potongan disatukan sebelum dikonversi ke WebP. Hanya gambar akhir yang disertakan dalam aplikasi.

| Tema    | Lapisan WebP selain latar                          |
| ------- | -------------------------------------------------- |
| Kafe    | `droplet`, `steam`                                 |
| Pesisir | `wet-sand`, `sea`, `foam`, `palm-shadow`           |
| Kereta  | `far-landscape`, `near-fields`, `foreground-grass` |
| Kemah   | `fern`                                             |
| Arsip   | `blind-shadow`, `dust`                             |

Semua lapisan kecuali `far-landscape` memakai alpha. Saat mengganti foto, periksa titik acuan, tampilan diam dan bergerak, lalu perbarui gambar kecilnya. Tes aset memeriksa daftar berkas, dimensi dan ukuran aset baru, alpha, serta satu salinan tiap gambar dalam HTML mandiri. Batas lima folder foto 4,8 MB dan batas HTML 26 MB.

## Modul

| Berkas di `src/reader/`        | Peran                                                                                               |
| ------------------------------ | --------------------------------------------------------------------------------------------------- |
| `theme-assets.js`              | Nama tema, gambar, dan titik acuan pada foto.                                                       |
| `themes.js`                    | Mengelola pemilih, dekode, pemasangan, jeda dan pembersihan adegan.                                 |
| `theme-switcher.js`            | Memvalidasi dan menyimpan pilihan, membatasi cache serta mengabaikan hasil dekode yang kedaluwarsa. |
| `theme-scenes.js`              | Susunan dan gerakan lima adegan foto.                                                               |
| `theme-motion.js`              | Pemilik semua animasi satu adegan, tanpa timer terpisah.                                            |
| `theme-geometry.js`            | Bidang foto, poligon kaca, lintasan dan putaran panorama yang dapat diuji tanpa DOM.                |
| `garden.js`, `garden-route.js` | Adegan Taman beserta kunjungan kupu-kupu dan capung.                                                |

`src/styles/themes.css` memuat kontrol dan perlindungan kontras untuk semua tema. `garden.css` dan `theme-scenes.css` khusus untuk adegannya.

Adegan dipasang di `#readerScenery`, di luar `#readerStage`, sehingga membalik halaman tidak membangunnya ulang. Setiap adegan menyediakan `layout(ruang)`, `set('moving' | 'paused' | 'still')` dan `destroy()`.

## Simulasi Pesisir Pagi

Kamera menghadap lurus ke bawah, jadi mesh perspektif tidak diperlukan. WebGL 2 dipakai langsung karena hampir semua kerja berada di shader layar penuh dan penyangga internal. Hanya satu canvas yang dipasang di halaman.

| Berkas di `src/reader/` | Peran                                                                                            |
| ----------------------- | ------------------------------------------------------------------------------------------------ |
| `coast.js`              | Siklus hidup, 30 FPS, resolusi adaptif, jeda dan cadangan foto diam.                             |
| `coast-waves.js`        | Parameter, jadwal ombak dan angin, spektrum riak, serta letak jalur pantai. Dapat diuji di Node. |
| `coast-gl.js`           | Program, tekstur, penyangga bolak-balik dan urutan pass.                                         |
| `coast-shaders.js`      | Seluruh GLSL.                                                                                    |

Setiap frame menjalankan pass berikut.

1. **Arus.** Persamaan air dangkal pada grid 186 × 328 sel, 4 piksel foto per sel, disimpan sebagai kedalaman, momentum dan tinggi dasar. Skema volume hingga dengan fluks HLL dan rekonstruksi hidrostatik menjaga kedalaman tidak negatif dan air diam tetap diam. Enam langkah tetap 1/180 detik per frame 30 FPS.
2. **Buih dan kelembapan.** Buih lahir saat arus bertumbukan di muka ombak yang curam, terbawa arus, berubah menjadi renda, lalu habis. Dua set koordinat renda yang diperbarui bergantian mencegah motif tertarik panjang. Kelembapan tidak ikut bergerak.
3. **Riak.** 22 gelombang pendek dengan `omega² = g k tanh(k h)`. Angin menambah riak terpendek hanya di jalurnya.
4. **Kaustik.** Mesh 4 piksel dibiaskan ke dasar. Cahaya terang muncul di tempat sinar berkumpul.
5. **Gambar akhir.** Foto pasir asli dibiaskan paling jauh 7 piksel, diserap dengan Beer-Lambert, lalu diberi pantulan langit, kilau dan buih.

Dasar laut memakai `base.webp`, sehingga butiran pasir tidak bergerak. `sea`, `foam` dan `wet-sand` hanya dipakai untuk tampilan diam dan ketika WebGL gagal.

### Menyetel

Ubah `coastWeather` di `coast-waves.js`. Satuan adalah piksel foto dan detik.

| Parameter             | Pengaruh                                                     |
| --------------------- | ------------------------------------------------------------ |
| `height`, `variation` | Tinggi ombak di laut dan perbedaan antarombak.               |
| `interval`, `lull`    | Jarak kedatangan dalam satu kelompok dan jeda antarkelompok. |
| `width`               | Lama satu puncak. Nilai kecil membuat ombak lebih curam.     |
| `spread`              | Kemiringan arah datang dalam radian.                         |
| `gravity`             | Tempo keseluruhan. Periksa batas langkah pada tes.           |
| `wind`, `gust`        | Kekuatan dan jarak hembusan.                                 |
| `drying`              | Lama pasir mengering.                                        |

Umur buih ada di `foamFragment`, warna dan kejernihan air di `coastFragment` (`through` dan `scatter`), kemiringan pantai di `bedFragment`. `shoreFrame` menentukan letak garis air. Jika diubah, tes batas canvas dan kain harus tetap lulus.

### Performa dan pengujian

Target animasi 30 FPS turun menjadi 15 FPS selama halaman berputar. DPR maksimum 1,5 dengan anggaran 480.000 piksel. Jika laju render di bawah 24 FPS selama dua detik, resolusi gambar akhir diturunkan bertahap hingga 60% per dimensi. Grid simulasi tetap, sehingga perubahan ukuran jendela tidak mengubah fase ombak. Tab tersembunyi menjeda waktu. Shader dikompilasi di latar belakang saat tema dibuka. Foto diam tetap tampil sampai semuanya siap, sehingga halaman tidak tersendat. Mode gerak terbatas, WebGL 2 tanpa `EXT_color_buffer_float`, kegagalan inisialisasi atau hilangnya konteks menampilkan lapisan foto diam.

Sesudah build, jalankan `node --test scripts/coast.integration.js` dengan Playwright dan Chromium yang mendukung WebGL 2. Tes pertama memeriksa siklus hidup pada HTML offline. Tes kedua membaca keadaan simulasi selama 24 detik dan memeriksa kestabilan, volume, muka ombak yang pecah serta perbedaan naik dan surut. Seperti tes browser lain, modul Playwright bisa ditunjuk dengan `JEJAK_TEST_PLAYWRIGHT`. Gunakan `JEJAK_TEST_CHROME` untuk memilih berkas executable Chrome lokal. Tetapkan `JEJAK_COAST_SHOTS` ke folder sementara di luar repositori bila memerlukan gambar pembanding. Tes memakai profil sementara dan jurnal contoh.
