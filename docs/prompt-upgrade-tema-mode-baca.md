# Prompt upgrade lima tema Mode Baca JEJAK

Salin seluruh isi berkas ini ke agen AI yang dapat membaca dan mengubah repositori JEJAK, atau minta agen membaca berkas ini langsung. Semua konteks yang dibutuhkan ada di sini.

## 1. Tugas

Tingkatkan lima tema foto di Mode Baca desktop JEJAK sampai siap dipakai, dalam dua tahap.

- **Tahap 1** memakai kode dan gambar yang sudah ada. Isinya pencahayaan yang menyatu per tema, gerakan yang lebih hidup, pemilih tema bergambar, ingatan pilihan terakhir dan pemuatan ulang yang lebih cepat.
- **Tahap 2** membuat aset gambar baru lalu memasangnya. Isinya foto latar yang lebih tajam, panorama kereta berlapis, ombak berlapis, bayangan tirai yang terpisah dan tiket fiktif tanpa merek.

Kerjakan keduanya sampai selesai. Tahap 1 harus lulus pemeriksaan sebelum Tahap 2 dimulai. Bila Anda tidak dapat membuat gambar, ikuti bagian 7.2 dan tetap selesaikan Tahap 1.

Kelima tema itu adalah `rain-cafe` (Kafe Saat Hujan), `morning-coast` (Pesisir Pagi), `sunset-train` (Kereta Senja), `firefly-camp` (Kemah Kunang-Kunang) dan `analog-archive` (Arsip Analog). Tema keenam, `garden` (Taman), harus tetap tampil dan bergerak seperti sekarang.

Buku adalah pusat perhatian. Gerakan harus terasa ketika mata beristirahat, tetapi tidak mengganggu saat membaca.

## 2. Aturan yang tidak boleh dilanggar

1. Jangan mengubah data, API, database, histori, ekspor, cadangan, isi jurnal, font pengguna, rasio halaman, logika navigasi atau mekanisme balik halaman. Satu-satunya penyimpanan baru yang diizinkan adalah kunci `localStorage` pada bagian 5.3.
2. Jangan mengakses, membuka atau mengirim arsip pribadi pengguna. Untuk pengujian gunakan contoh jurnal bawaan aplikasi. Untuk membuat gambar kirim hanya aset tema dari `src/assets/`.
3. Jangan membaca atau menampilkan isi `.env`. Jangan mengirim token, data pengguna atau alamat database ke browser, Git, paket distribusi atau layanan gambar.
4. Pekerjaan tema mungkin belum masuk Git. Jangan menjalankan `git reset`, `git checkout -- .`, `git restore`, `git clean` atau `git stash`, dan jangan menimpa berkas lokal dengan salinan lama. Bila isi repositori berbeda dari bagian 3, percayai repositori dan sesuaikan rencana.
5. Jangan melakukan commit, push, deploy atau membuat pull request tanpa instruksi terpisah.
6. Edit hanya sumbernya. `preview.html` adalah hasil `npm run build` dan tidak boleh disunting manual. Jangan membuat preview kedua.
7. Aplikasi tidak boleh memanggil layanan AI, jaringan atau CDN untuk tema. Semua gambar tertanam di HTML mandiri.
8. Objek dan tekstur baru, seperti busa, pohon, tiket atau foto latar, harus berasal dari generator gambar. Jangan menggantinya dengan SVG, CSS art, Canvas, emoji, gambar stok atau foto dari web. Gradasi CSS sederhana hanya boleh untuk cahaya, bayangan dan jejak basah.
9. Jangan memberi filter, tint atau lapisan di atas halaman buku dan foto pengguna. Semua efek berada di belakang buku.
10. Jangan menambah dependensi ke `package.json`. `sharp` sudah tersedia untuk mengolah gambar.

## 3. Kondisi saat ini

### 3.1 Baca dahulu

Baca `AGENTS.md`, `README.md`, `docs/arsitektur.md`, `docs/tema-mode-baca.md`, lalu `git status` dan diff lokal. Setelah itu baca berkas berikut sampai paham alurnya.

| Berkas                                   | Peran                                                                                                  |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `src/reader/theme-assets.js`             | `readerThemes`, berisi label, impor WebP, rasio dan titik acuan.                                       |
| `src/reader/themes.js`                   | Satu-satunya pengelola adegan. Mengekspor `syncTheme` dan `bindThemes`.                                |
| `src/reader/theme-switcher.js`           | `defaultTheme`, `resolveTheme`, dan `createThemeSwitcher` dengan penanda generasi.                     |
| `src/reader/theme-scenes.js`             | `createScene` dan lima pembuat adegan di `sceneBuilders`.                                              |
| `src/reader/theme-motion.js`             | `createMotion()` dengan `run`, `repeat`, `pause`, `play` dan `clear`.                                  |
| `src/reader/theme-geometry.js`           | Fungsi murni seperti `coverPlane`, `onPlane`, `inPolygon`, `dropRoute`, `wanderRoute`, `panoramaLoop`. |
| `src/reader/garden.js` dan pendampingnya | Adegan Taman. Baca saja.                                                                               |
| `src/reader/controls.js`                 | Tombol pembaca dan pintasan panah serta Escape.                                                        |
| `src/styles/themes.css`                  | Pemilih, bantalan kontras, bayangan buku dan cincin fokus untuk semua tema.                            |
| `src/styles/theme-scenes.css`            | Gaya lima adegan foto.                                                                                 |
| `src/views/journal.html.in`              | `#readerScenery` dan pemilih `#readerTheme`.                                                           |
| `tests/reader-themes.test.js`            | Tes perilaku tema.                                                                                     |
| `tests/reader-theme-assets.test.js`      | Daftar persis berkas WebP, status alpha, dan jaminan tiap gambar tertanam satu kali.                   |

### 3.2 Kontrak yang dipertahankan

- Dekorasi hanya aktif pada `screen and (min-width: 1200px) and (orientation: landscape)`, saat `session.readMode` benar dan `session.view === 'journal'`. Di luar itu tampil pembaca polos.
- Adegan dipasang di `#readerScenery`, di luar `#readerStage`, karena isi `#readerStage` diganti setiap balik halaman. Akar ini memakai `position: fixed`, `z-index: 0`, `aria-hidden="true"` dan `pointer-events: none`. Workspace berada di `z-index: 1`.
- `mount()` memasang kelas `theme-on` pada `body`. `clear()` melepasnya.
- Setiap adegan menyediakan `layout(space)`, `set('moving' | 'paused' | 'still')` dan `destroy()`. `space` berisi `viewport`, `plane(ratio, focus)`, `sides.left`, `sides.right`, `isClear(point, gap)` dan, setelah `layout`, `box`.
- Pembuat adegan mengembalikan `layout`, `animate(space, motion)` dan `rest(space)` bila perlu. Semua animasi lewat `motion.run` atau `motion.repeat`. Jangan memakai `setInterval`, `setTimeout` atau loop `requestAnimationFrame` sendiri di dalam adegan.
- `theme-scenes.js` dan `garden.js` tidak boleh memuat `matchMedia` atau `addEventListener`. Ada tes untuk itu. Listener hanya di `themes.js`.
- Tes membaca `theme-assets.js` dengan regex. Kunci ID tema harus tetap berindentasi dua spasi, `garden` tetap yang pertama, dan jangan menambahkan objek lain di tingkat itu.
- Latar yang gagal didekode menghasilkan pembaca polos. Lapisan yang gagal cukup dilewati, jadi pembuat adegan harus memeriksa `images.nama` sebelum memakainya.
- Transisi antartema memakai pudar 380 ms.

### 3.3 Sistem koordinat

Semua posisi ditulis sebagai pecahan foto latar, dengan `(0,0)` di kiri atas dan `(1,1)` di kanan bawah. `coverPlane` menghitung bidang foto yang menutup layar, lalu `scene-plane` diletakkan di sana. Fokus horizontal bernilai 0 untuk kafe dan kereta, 0,2 untuk kemah, serta 0,5 untuk pesisir dan arsip. `pivot` adalah pecahan ukuran lapisan itu sendiri.

Foto latar berukuran 1672×941 (kemah 1671×941). Karena itu foto diperbesar sekitar 1,15 kali pada 1920×1080 dan 1,53 kali pada lebar 2560.

### 3.4 Peta objek pada foto latar

Koordinat ini diukur dari berkas saat ini dengan ketelitian sekitar 0,01. Periksa lagi secara visual sebelum mengunci posisi.

| Tema             | Titik penting                                                                                                                                                                                                                                                                                                                                                                        |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `rain-cafe`      | Tepi kaca dari (0,248, 0) ke (0,10, 0,62). Lampu di balik kaca: jingga (0,098, 0,365), merah (0,115, 0,385), putih kuning (0,06, 0,455) dengan pantulan sampai y 0,54, jingga kecil (0,007, 0,465) dan (0,03, 0,27). Pusat cangkir (0,073, 0,785), tatakan sampai x 0,19. Pena dari (0,885, 0,46) ke (0,94, 0,81). Kain di kanan mulai x 0,87. Cahaya datang dari jendela kiri atas. |
| `morning-coast`  | Tepi kiri kain: (0,29, 0), (0,215, 0,17), (0,195, 0,33), (0,13, 0,55), (0,10, 0,72), (0,02, 1). Pasir terlihat di kiri kain. Kerang di (0,93, 0,77), (0,89, 0,86) dan (0,965, 0,91). Bayangan kerang jatuh hampir lurus ke bawah.                                                                                                                                                    |
| `sunset-train`   | Kaca jendela sampai x 0,092. Rangka logam x 0,092–0,165. Meja x 0,165–0,91. Kursi hijau di kanannya. Cakrawala y 0,29. Matahari (0,057, 0,265). Sinar atas dari (0,27, 0) ke (0,70, 0,25), sinar bawah dari (0,20, 0,82) ke (0,38, 1). Tiket di x 0,82–0,92 dan y 0,425–0,665, memuat nama perusahaan kereta sungguhan.                                                              |
| `firefly-camp`   | Api lentera (0,075, 0,32). Badan lentera x 0–0,15 dan y 0,06–0,48. Pantulan hangat di kayu sampai (0,10, 0,60). Tepi atas meja y 0,09, tepi kanan x 0,87–0,89. Pakis di kanan mulai x 0,88 untuk y 0–0,60. Buah pinus (0,87, 0,72). Lumut (0,96, 0,80). Cahaya datang dari kiri.                                                                                                     |
| `analog-archive` | Bayangan tirai diagonal menurun ke kanan sekitar 31°, dari kiri atas, menutupi x 0–0,70 di bagian atas dan menyempit sampai x 0,30 pada y 0,70. Kamera x 0–0,18 dan y 0,58–1. Film di tepi kanan melewati (0,90, 0,14), (0,98, 0,28), (0,91, 0,42), (0,87, 0,58), (1, 0,90). Lembar kontak x 0,89–1 dan y 0,44–0,75. Tabung kuning (0,90, 0,90). Cahaya datang dari kiri atas.       |
| `rice-fields`    | Panorama 1915×821. Dasar pepohonan y 0,44–0,48. Puncak gunung (0,34, 0,24). Rumput buram mulai y 0,75. Tidak ada matahari.                                                                                                                                                                                                                                                           |

### 3.5 Parameter gerak saat ini

| Tema             | Gerakan                                                                                                                                                                             |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `rain-cafe`      | Dua helai uap selebar 0,075 dan 0,06 foto, opasitas puncak 0,30, siklus 6,8 detik. Lima tetes 6–13 px, jatuh 35–110 px selama 3–7 detik.                                            |
| `morning-coast`  | `surf` di kiri −5% dan atas −5%, tinggi 110%, `skewX(-22deg)`, maju 1,6% lebar foto dalam 10,5 detik. Bayangan palem selebar 0,3, opasitas 0,24, ayunan 24 detik.                   |
| `sunset-train`   | Panorama setinggi 127% foto pada atas −26,8%, 45 px per detik, tumpang tindih 10%. Sorot meja berpuncak 0,16 setiap 5–14 detik. Matahari pada foto tertutup panorama saat bergerak. |
| `firefly-camp`   | Cahaya lentera 0,08–0,16 selama 17 detik, lebar 36%. Pakis selebar 0,14, ±1° selama 13,5 detik. Enam kunang-kunang 3–4 px selama 8–16 detik.                                        |
| `analog-archive` | Tiga salinan debu selebar 0,17, 0,13 dan 0,10 foto, puncak 0,9 selama 14–24 detik. Kilau film berpuncak 0,07 setiap 14–25 detik.                                                    |

### 3.6 Garis dasar terukur

Hasil skrip pada Lampiran A, 1920×1080, satu kali jalan. Angka adalah persentase piksel yang berubah lebih dari 12 dari 255 selama sekitar 20 detik.

| Tema             | Seluruh layar | Kiri buku | Kanan buku |
| ---------------- | ------------- | --------- | ---------- |
| `rain-cafe`      | 0,16%         | 0,66%     | 0,00%      |
| `morning-coast`  | 7,70%         | 17,59%    | 13,05%     |
| `sunset-train`   | 11,33%        | 36,87%    | 0,95%      |
| `firefly-camp`   | 1,73%         | 0,32%     | 6,59%      |
| `analog-archive` | 0,09%         | 0,17%     | 0,18%      |

Masalah utamanya terlihat di sini. Kafe dan Arsip hampir diam, sisi lentera Kemah nyaris tidak berubah, dan semua tema memakai bayangan buku yang sama. Memasuki ulang tema mendekode gambar lagi selama sekitar 150–300 ms.

## 4. Persiapan

1. Catat `git status --short`, lalu buat cadangan `src/`, `tests/`, `docs/` dan `preview.html` ke folder sementara di luar repositori.
2. Jalankan `npm ci` hanya bila `node_modules` belum ada. Jalankan `npm run check`. Bila sudah gagal sebelum Anda mengubah apa pun, catat kegagalannya dan jangan menganggapnya akibat pekerjaan Anda.
3. Ambil tangkapan layar keenam tema pada 1920×1080 sebagai pembanding. Bila Playwright atau browser otomatis tersedia, jalankan juga Lampiran A. Pasang Playwright di luar repositori.

## 5. Tahap 1, kode dengan aset yang ada

### 5.1 Pencahayaan per tema

Tambahkan `document.body.dataset.scene = id` di `mount()` dan hapus di `clear()`. Di `themes.css`, ubah bayangan buku, bantalan dan warna teks menjadi variabel. Nilai lama menjadi nilai bawaan sehingga Taman tidak berubah.

| Variabel           | Dipakai untuk                            | Bawaan                            |
| ------------------ | ---------------------------------------- | --------------------------------- |
| `--scene-contact`  | bayangan kontak buku                     | `0 1px 4px #2b1f1299`             |
| `--scene-cast`     | bayangan jatuh buku                      | `12px 20px 38px #2b1f1261`        |
| `--scene-pad`      | latar bantalan header dan navigasi       | `#fbf6e9eb`                       |
| `--scene-pad-glow` | tepi lembut bantalan                     | `#fbf6e97a`                       |
| `--scene-ink`      | remah roti, keterangan, posisi, petunjuk | `#46543f`                         |
| `--scene-title`    | judul `#readerTitle`                     | warna judul yang berlaku sekarang |
| `--scene-track`    | jalur kemajuan                           | `#d3d1bd`                         |
| `--scene-fill`     | isi kemajuan                             | `#55734f`                         |

Aturan `.reader-stage:focus-visible::before` menulis ulang seluruh `box-shadow`, jadi gunakan `var(--scene-cast)` di sana juga.

Nilai awal per tema berikut disetel dari arah cahaya foto. Ubah setelah melihat hasil, tetapi jangan membalik arahnya.

| Tema             | `--scene-contact`      | `--scene-cast`             | Bantalan dan teks                                                                                 |
| ---------------- | ---------------------- | -------------------------- | ------------------------------------------------------------------------------------------------- |
| `rain-cafe`      | `0 2px 5px #0d0704b3`  | `18px 24px 46px #0d070499` | pad `#f4eadaeb`, glow `#f4eada66`, ink `#4d4031`                                                  |
| `morning-coast`  | `0 1px 3px #6b563a80`  | `3px 22px 30px #6b563a59`  | pad `#fffaf0eb`, glow `#fffaf07a`, ink `#475360`                                                  |
| `sunset-train`   | `0 1px 4px #3a1a0899`  | `30px 14px 44px #3a1a0880` | pad `#fdf0dceb`, glow `#fdf0dc70`, ink `#5a4128`                                                  |
| `firefly-camp`   | `-2px 0 9px #ffb45a59` | `30px 12px 54px #000000b3` | pad `#1d2420eb`, glow `#1d242080`, ink `#e6dfca`, judul `#fff6df`, jalur `#4a5248`, isi `#e2b566` |
| `analog-archive` | `0 2px 4px #2a080499`  | `18px 22px 40px #2a080480` | pad `#fbeee4eb`, glow `#fbeee466`, ink `#5b3a30`                                                  |

- Buku di Kemah sekarang tampak terlalu terang untuk malam hari. Perbaiki lewat sekelilingnya, yaitu bantalan gelap, bayangan panjang ke kanan dan rona lentera di tepi kiri sampul. Kertas dan foto pengguna tetap pada warna aslinya.
- Periksa tombol panah, tombol kembali, pemilih tema dan cincin fokus di atas bantalan gelap. Cincin dua warna yang ada harus tetap terlihat.
- Kontras teks minimal 4,5:1, diukur dari piksel hasil render terhadap titik latar terburuk di belakangnya.

### 5.2 Gerakan per tema

Semua angka adalah titik awal. Semua lapisan baru memiliki komposisi diam yang utuh untuk `prefers-reduced-motion`. Tidak ada kilatan. Perubahan terang yang luas harus memakai transisi minimal 1,5 detik.

#### Kafe Saat Hujan

- **Lampu di balik kaca.** Tambahkan lima cahaya bundar dari `radial-gradient` di dalam kontainer yang dipotong oleh `droplet.polygon`, memakai `mix-blend-mode: screen`. Letakkan tepat di koordinat lampu pada 3.4. Lebarnya 0,018–0,045 foto. Opasitas tiap lampu naik turun antara 0,05 dan 0,40 selama 4–9 detik dengan fase berbeda. Lampu putih kuning boleh meredup dan muncul lagi seperti kendaraan lewat. Simpan koordinatnya sebagai `lights` pada `assets.base` di `theme-assets.js`.
- **Hujan.** Naikkan menjadi 14 tetes dengan sebaran ukuran: delapan kecil 3–6 px, empat sedang 7–10 px, dua besar 11–15 px. Yang kecil lebih banyak tertahan dan jatuh pendek. Yang besar jatuh 90–200 px. `dropRoute` sekarang mengunci rentang 6–13 px dan 35–110 px, jadi beri parameter opsional dengan nilai bawaan lama agar tes yang ada tetap berlaku.
- **Jejak basah.** Untuk tetes sedang dan besar, tambahkan garis tipis selebar 30–40% tetes di belakangnya. `transform-origin` di atas, `scaleY` tumbuh seiring tetes turun, opasitas puncak 0,18, lalu hilang 2–4 detik setelah tetes berhenti. Jejak ikut dipotong kaca dan menggunakan jalur yang sama dengan tetesnya.
- **Sisi kanan.** Tambahkan sapuan cahaya kendaraan yang lebar dan lembut di atas meja dan kain, dari kiri ke kanan, setiap 12–25 detik selama 4–6 detik. Warna `#ffd9a0`, puncak 0,08–0,14, miring sekitar −20°. Letakkan di belakang buku. Mulai kemunculan pertama dalam 6 detik.
- **Diam.** Uap 0,18, lampu pada opasitas 0,15, tanpa tetes, jejak dan sapuan.

#### Pesisir Pagi

- **Ombak tidak kaku.** Pasang tiga salinan `surf` pada posisi yang sama. Beri tiap salinan `mask-image` gradasi vertikal sehingga masing-masing menguasai sepertiga tinggi, dengan daerah pudar yang bertemu dan berjumlah penuh. Jalankan dengan durasi yang sama 10,5 detik, beda fase 0,35 detik dan jarak maju 1,4%, 1,8% dan 1,5%. Selisih posisi antarsalinan di daerah pudar maksimal 8 px. Bila busa tampak ganda, kecilkan beda fasenya.
- **Pasir basah.** Di bawah `surf`, buat jalur `linear-gradient` cokelat `#8a6a45` dengan mode multiply dan kemiringan yang sama. Tepinya mengikuti titik terjauh ombak. Opasitasnya naik ke 0,28 saat ombak mencapai puncak, lalu mengering ke 0,06 menjelang ombak berikutnya. Jalur ini tidak boleh ikut maju mundur dan tidak boleh menyentuh kain.
- **Busa menipis.** Pada Tahap 1 cukup turunkan opasitas `surf` sampai 0,92 ketika surut. Busa yang benar-benar menipis dikerjakan pada Tahap 2 setelah busa menjadi lapisan sendiri.
- **Palem.** Tambahkan pergeseran 4–8 px pada ayunan supaya bayangan terasa tertiup angin, tidak sekadar berputar.
- **Diam.** Laut, pasir basah 0,16 dan bayangan palem.

#### Kereta Senja

- **Matahari tetap ada.** Tambahkan matahari dari `radial-gradient` di dalam `scene-window`, diam di (0,057, 0,265), berdiameter sekitar 0,022 foto dengan halo 0,09, mode screen. Matahari tidak bergerak bersama panorama. Pada Tahap 1 ia berada di atas panorama, jadi jaga opasitas inti maksimal 0,85 agar pohon yang lewat masih wajar.
- **Cahaya di meja mengikuti luar jendela.** Ganti sorot tunggal dengan dua sorot sejajar sinar pada foto, sekitar 18° menurun ke kanan. Puncaknya 0,12 dan 0,18. Redupkan 0,3–0,6 detik beberapa kali dalam satu lintasan seperti pohon lewat, dengan perubahan maksimal 0,08 setiap kali dan tidak lebih dari dua kali per detik.
- **Getaran.** Beri panorama gerakan vertikal 1–1,5 px selama 2,5–4 detik. Rangka, meja, tiket dan buku tetap diam. Pastikan tepi atas dan bawah panorama tidak terbuka.
- **Diam.** Panorama dan matahari tambahan disembunyikan karena foto latar sudah lengkap.

#### Kemah Kunang-Kunang

- **Lentera yang hidup.** Gunakan tiga lapis cahaya dengan mode screen. Inti api di (0,075, 0,32) selebar 0,07 dengan opasitas 0,15–0,45. Genangan cahaya di kayu berpusat (0,10, 0,50), elips 0,24×0,30 dari lebar foto, opasitas 0,12–0,30. Cahaya luas selebar 0,55, opasitas 0,08–0,18, yang mencapai tepi kiri buku. Ketiganya memakai durasi 5–9 detik yang tidak sama, dengan nilai tak beraturan seperti api.
- **Kunang-kunang berlapis.** Naikkan menjadi 12. Lima jauh berukuran 2 px dan redup, lima tengah 3–4 px, dua dekat 5–6 px dengan `blur(1px)`. Yang jauh lebih lambat dan yang dekat lebih cepat. Kurang lebih dua pertiga di kanan. Rute tetap melalui `wanderRoute` dan pemeriksaan `isClear`, serta menjauhi lentera seperti sekarang.
- **Pakis.** Naikkan ayunan menjadi ±1,6° dengan embusan kecil yang tidak teratur.
- **Diam.** Cahaya lentera pada nilai tengah dan delapan kunang-kunang redup.

#### Arsip Analog

- **Tirai bergerak pelan.** Tambahkan pita gelap dan terang dari `repeating-linear-gradient` sejajar bayangan pada foto, yaitu 31° menurun ke kanan. Batasi dengan `mask-image` ke wilayah tirai di 3.4. Samakan jarak pita dengan yang terlihat di foto. Geser tegak lurus pita sejauh 0,4–0,8% lebar foto selama 24–36 detik, mode multiply, opasitas 0,10–0,18. Bila tampak seperti garis ganda, kecilkan pergeseran. Efek ini digantikan lapisan sungguhan pada Tahap 2.
- **Terang matahari berubah.** Tambahkan cahaya hangat lebar di kiri atas, puncak 0,06–0,16 selama 16–22 detik, seperti awan yang lewat.
- **Debu.** Naikkan menjadi tujuh salinan selebar 0,06–0,20 foto, semuanya di jalur cahaya kiri atas atau dekat kamera. Dua yang kecil bergerak 1,5 kali lebih cepat. Beri sedikit gerakan vertikal agar terasa melayang.
- **Film.** Naikkan kilau menjadi 0,16 setiap 9–16 detik dan pertahankan `clip-path` film yang ada.
- **Diam.** Bayangan asli foto dan debu 0,6.

### 5.3 Pemilih tema bergambar dan ingatan pilihan

**Gambar kecil.** Buat enam WebP 320×180 di `src/assets/reader-theme-thumbs/<id>.webp`, kualitas 70–75, masing-masing maksimal 14 KB. Ambil dari tangkapan layar adegan pada mode diam dengan workspace disembunyikan sehingga tidak ada buku atau isi jurnal. Bila tidak punya browser otomatis, perkecil foto latar masing-masing dengan `sharp`. Impor di `theme-assets.js` sebagai properti `thumb`, sejajar dengan `label`. Jangan meletakkannya di `src/assets/reader-themes/<id>/`, karena tes memeriksa isi folder itu.

**Kontrol.** Ganti `<select>` di `journal.html.in` dengan struktur berikut dan sesuaikan `bindThemes()`.

```html
<div class="reader-theme" id="readerThemePicker">
  <button
    type="button"
    id="readerThemeButton"
    aria-expanded="false"
    aria-controls="readerThemePanel"
  >
    Tema <span id="readerThemeName"></span>
  </button>
  <fieldset id="readerThemePanel" hidden>
    <legend>Pilih tema</legend>
  </fieldset>
</div>
```

- Isi panel dengan enam `label` yang masing-masing memuat `<input type="radio" name="readerTheme" value="ID">`, gambar dengan `alt=""` dan nama tema. Radio disembunyikan secara visual, bukan dengan `display: none`. Beri tanda terpilih yang tidak hanya bergantung pada warna.
- Panel berukuran sekitar 360 px dengan dua kolom, menempel di kanan bawah tombol, tidak keluar layar pada 1200×800 dan tidak menggeser header atau buku.
- Memilih langsung mengganti tema dan panel tetap terbuka. Panel tertutup lewat tombol, Escape, klik di luar, keluar dari Mode Baca, atau saat syarat desktop tidak lagi terpenuhi.
- `controls.js` mendengarkan `keydown` pada `document`. Escape menutup pembaca dan panah membalik halaman, kecuali target berada di dalam `input` dan sejenisnya. Tombol tidak termasuk pengecualian itu. Pasang satu `keydown` pada `#readerThemePicker` yang memanggil `stopPropagation()` untuk panah. Untuk Escape saat panel terbuka, panggil `preventDefault()` dan `stopPropagation()`, tutup panel, lalu kembalikan fokus ke tombol. Saat panel tertutup, Escape tetap menutup pembaca.
- Pasang semua listener satu kali di `bindThemes()`. Cari `readerTheme` di seluruh repositori dan perbarui semua pemakaiannya.

**Ingatan pilihan.** Simpan ID di `localStorage` dengan kunci `jejak-reader-theme`, mengikuti pola `jejak-recent-fonts` di `src/fonts/picker.js`.

- Baca satu kali di `bindThemes()`, lalu loloskan melalui `resolveTheme`. Nilai kosong, rusak atau tidak dikenal kembali ke `garden`.
- Tulis hanya ketika pengguna memilih. Bungkus baca dan tulis dengan `try/catch`, termasuk akses ke objek `localStorage`.
- Jangan memasukkannya ke `session.state`, jurnal, cadangan, ekspor atau API.
- Letakkan logikanya di `theme-switcher.js` sebagai fungsi kecil yang menerima penyimpanan dari luar, agar dapat diuji di Node.
- Aturan ini menggantikan kalimat "Pilihan disimpan dalam memori selama halaman terbuka" di `docs/tema-mode-baca.md`. Perbarui kalimat itu.

### 5.4 Masuk ulang lebih cepat

- Simpan hasil dekode dua tema terakhir dalam `Map` di `themes.js`. Hapus yang paling lama saat tema ketiga masuk. Simpan hanya bila semua gambarnya berhasil, agar kegagalan sementara bisa dicoba lagi.
- Tema lain tidak didekode di awal.
- Pembuat adegan memakai `cloneNode()`, jadi ukur waktu dari pemilihan sampai adegan terpasang dan pastikan tidak ada kedipan putih. Bila klon masih memicu dekode, pakai elemen asli untuk foto latar.
- Target masuk ulang tema terakhir di bawah 60 ms pada mesin pengujian. Bila tidak tercapai, laporkan angkanya.

### 5.5 Tes dan titik henti Tahap 1

Tambahkan tes untuk nilai tersimpan yang valid, tidak dikenal, dan penyimpanan yang melempar galat. Uji juga batas dua tema pada penyimpanan dekode, rentang baru `dropRoute`, serta keberadaan keenam gambar kecil yang masing-masing tertanam satu kali. Koordinat lampu harus berada di dalam poligon kaca.

Jalankan `npm run format`, `npm run build`, lalu `npm run check`. Kerjakan pemeriksaan visual bagian 9. Lanjutkan ke Tahap 2 hanya setelah semuanya lulus. Catat hash dan ukuran `preview.html`.

## 6. Daftar aset Tahap 2

Semua berkas berada di `src/assets/reader-themes/<id>/`.

| Grup | Berkas                               | Ukuran akhir | Alpha | Batas berkas | Pengganti untuk            |
| ---- | ------------------------------------ | ------------ | ----- | ------------ | -------------------------- |
| A    | `rain-cafe/base.webp`                | 2560×1440    | tidak | 650 KB       | latar lama                 |
| B    | `firefly-camp/base.webp`             | 2560×1440    | tidak | 650 KB       | latar lama                 |
| C    | `morning-coast/base.webp`            | 2560×1440    | tidak | 650 KB       | latar lama                 |
| C    | `morning-coast/sea.webp`             | 1024×2048    | ya    | 260 KB       | bagian air pada `surf`     |
| C    | `morning-coast/foam.webp`            | 1024×2048    | ya    | 260 KB       | bagian busa pada `surf`    |
| C    | `morning-coast/wet-sand.webp`        | 1024×2048    | ya    | 120 KB       | gradasi pasir basah        |
| D    | `sunset-train/base.webp`             | 2560×1440    | tidak | 650 KB       | latar dan tiket lama       |
| D    | `sunset-train/far-landscape.webp`    | 2400×1029    | tidak | 260 KB       | langit pada `rice-fields`  |
| D    | `sunset-train/near-fields.webp`      | 2400×1029    | ya    | 420 KB       | sawah pada `rice-fields`   |
| D    | `sunset-train/foreground-grass.webp` | 2400×400     | ya    | 160 KB       | rumput buram               |
| E    | `analog-archive/base.webp`           | 2560×1440    | tidak | 650 KB       | latar tanpa bayangan tirai |
| E    | `analog-archive/blind-shadow.webp`   | 1600×900     | ya    | 90 KB        | pita gradasi Tahap 1       |

`droplet`, `steam`, `palm-shadow`, `fern` dan `dust` tetap dipakai. Total WebP kelima folder maksimal 4,8 MB dan `preview.html` maksimal 26 MB. Keadaan awalnya sekitar 1,98 MB dan 21,2 MB.

Kerjakan per grup. Satu grup dipasang hanya bila semua berkasnya lulus pemeriksaan. Impor WebP bersifat statis, sehingga impor ke berkas yang belum ada akan menggagalkan build. Bila satu grup gagal, versi Tahap 1 untuk tema itu tetap dipakai dan grup lain tetap dilanjutkan.

## 7. Membuat aset

### 7.1 Bila Anda punya generator gambar

1. Gunakan generator gambar milik lingkungan Anda. Jangan meminta kunci API, membuat akun atau mengeluarkan biaya tanpa izin pengguna.
2. Untuk setiap latar, lampirkan `base.webp` lama sebagai acuan komposisi dan minta penyuntingan atau pembuatan ulang yang setia. Jangan melampirkan tangkapan layar yang memuat jurnal.
3. Minta resolusi asli tertinggi. Sisi panjang asli minimal 2048 px sebelum diubah menjadi 2560. Memperbesar gambar 1672 px dengan `sharp` tidak menambah detail dan tidak boleh disebut peningkatan ketajaman. Bila generator Anda terbatas, boleh memakai fitur pembesaran berbasis AI miliknya, lalu bandingkan detail pada 100%.
4. Buat dua sampai empat kandidat, periksa pada ukuran penuh, lalu pilih satu. Simpan prompt akhir dan nama generator untuk laporan.
5. Simpan hasil mentah di luar repositori. Yang masuk ke `src/assets/` hanya WebP final.
6. Pemotongan, perubahan ukuran, pembuatan alpha, koreksi warna ringan dan kompresi boleh dilakukan dengan `sharp`. Jangan menghapus penanda asal-usul dengan sengaja.

### 7.2 Bila Anda tidak punya generator gambar

1. Selesaikan Tahap 1 sepenuhnya.
2. Berikan prompt pada 7.4 kepada pengguna, dikelompokkan per grup, disertai nama berkas acuan, folder tujuan dan spesifikasi bagian 6. Pengguna dapat menjalankannya di generator gambar pilihannya.
3. Jangan mengimpor berkas yang belum ada, membuat gambar pengganti atau menyatakan Tahap 2 selesai. Tulis jelas bahwa Tahap 2 menunggu aset.
4. Saat berkas datang, lanjutkan dari 7.3.

### 7.3 Pemeriksaan setiap aset

- Ukuran, format, status alpha dan batas berkas sesuai bagian 6.
- Objek latar bergeser maksimal 0,015 dari koordinat 3.4. Buat tumpukan setengah transparan antara latar lama dan baru untuk memeriksanya. Bila lebih, buat ulang. Penyesuaian titik di `theme-assets.js` dan CSS hanya untuk selisih kecil yang tersisa.
- Bagian tengah, x 0,22–0,80, tetap tenang karena akan ditutup buku.
- Tidak ada buku, orang, tangan, tulisan terbaca, logo, merek, tanda air atau bingkai.
- Lapisan alpha diperiksa di atas latar putih, hitam dan foto temanya. Tidak ada halo, kotak samar, sisa warna latar atau pola papan catur yang ikut tergambar.
- Cahaya, sudut pandang dan warna sesuai dengan foto temanya.

**Alpha tanpa generator transparan.** Banyak generator tidak menghasilkan alpha sungguhan. Gunakan cara berikut.

- Busa: minta di atas hitam murni, lalu Lampiran B mode `terang`.
- Bayangan tirai dan pasir basah: minta di atas putih murni, lalu Lampiran B mode `gelap`. Untuk pasir basah ganti `shade` menjadi `[112, 82, 52]`.
- Air laut, sawah dan rumput: minta di atas magenta polos `#ff00ff`, lalu Lampiran B mode `magenta`, yang juga membersihkan pantulan magenta dari tepi. Untuk air laut, lembutkan alpha di garis pantai sekitar 12–20 px. Pilih fasilitas transparan bawaan generator bila tersedia.

### 7.4 Prompt gambar siap pakai

Tambahkan kalimat berikut di akhir setiap prompt.

```text
Photorealistic, natural lens rendering, fine real texture, no illustration look. No book, no notebook, no people, no hands, no readable text, no logo, no brand, no watermark, no border, no frame.
```

**A. `rain-cafe/base.webp`** dengan acuan `rain-cafe/base.webp`

```text
Recreate the attached top-down photograph at much higher native detail, 16:9, keeping every object in the same position and scale. Dark walnut cafe table seen from directly above. Upper left: a rain-covered window whose edge runs diagonally from 25% of the width at the top edge to 10% of the width at 62% of the height, with blurred evening street lights behind it: a small orange light at 10% x 36% y, a red light at 11.5% x 38% y, white-yellow headlights at 6% x 45% y with a soft vertical reflection. Lower left: a ceramic latte cup on a saucer, cup centre at 7% x 78% y, latte art. Right edge: a folded brown linen cloth starting at 87% x and a brass pen from 88% x 46% y to 94% x 81% y. The centre of the table is empty, calm wood grain. Cool window light from the upper left, one faint warm reflection on the wood near the top. No steam in the picture.
```

**B. `firefly-camp/base.webp`** dengan acuan `firefly-camp/base.webp`

```text
Recreate the attached top-down night photograph at much higher native detail, 16:9, keeping every object in the same position and scale. Weathered dark wooden camping table with horizontal planks, top edge at 9% of the height, right edge at about 88% of the width. Left: a lit vintage brass kerosene lantern, flame at 7.5% x 32% y, body between 0% and 15% x and between 6% and 48% y, casting a warm pool of light on the planks down to 60% y. Pine needles on the lower left. Right edge: dark green fern fronds from the top to 60% y, one pine cone at 87% x 72% y, moss at 96% x 80% y. The centre of the table is empty and dark but the wood grain is still visible. Deep night, soft blue-black ambience, warm lantern as the only light source. No fireflies and no light dots in the picture.
```

**C1. `morning-coast/base.webp`** dengan acuan `morning-coast/base.webp`

```text
Recreate the attached top-down photograph at much higher native detail, 16:9, keeping the fabric and shells in the same position and scale. Cream linen beach cloth with thin navy stripes and soft wrinkles covering the centre. Its left edge runs diagonally from 29% of the width at the top, through 19.5% x 33% y and 13% x 55% y, to 2% of the width at the bottom. Everything left of the cloth is clean dry pale sand with fine grain, no water, no foam and no wet area. Right side: three spiral shells on sand at 93% x 77% y, 89% x 86% y and 96.5% x 91% y, with short shadows falling straight down. Bright gentle morning sun. No palm shadow in the picture.
```

**C2. `morning-coast/sea.webp`** dengan acuan `morning-coast/surf.webp`

```text
Vertical 1:2 top-down photograph of shallow clear turquoise sea water, filling the left part of the frame from top to bottom. The right boundary of the water is a gently irregular vertical shoreline at about 70% of the width where the water becomes very shallow and pale, ending in a crisp clean edge. Soft sun caustics and small ripples, no white foam. Everything right of the shoreline is a flat solid pure magenta #ff00ff background. The water continues naturally past the top and bottom edges.
```

**C3. `morning-coast/foam.webp`** dengan acuan `morning-coast/surf.webp`

```text
Vertical 1:2 top-down photograph of only white sea foam from one small wave reaching a beach, isolated on a pure solid black #000000 background. The foam forms one irregular vertical band between 60% and 85% of the width, dense and bubbly along its right front, breaking into delicate lace and scattered bubbles toward the left. No water colour, no sand, no blue. The band continues naturally past the top and bottom edges.
```

**C4. `morning-coast/wet-sand.webp`** tanpa acuan

```text
Vertical 1:2 image on a pure solid white #ffffff background. A soft irregular vertical band of darker wet-sand tone between 45% and 85% of the width, like the damp mark left by a retreating wave seen from directly above. The right edge has a natural scalloped waterline, the left side fades gradually to white. Fine sand grain inside the band, neutral grey-brown, no foam, no water, no objects. The band continues past the top and bottom edges.
```

**D1. `sunset-train/base.webp`** dengan acuan `sunset-train/base.webp`

```text
Recreate the attached top-down photograph at much higher native detail, 16:9, keeping every object in the same position and scale, except for the ticket described below. Honey-coloured wooden train table from 16.5% to 91% of the width. Left: a narrow train window from 0% to 9.2% of the width showing terraced rice fields at sunset, horizon at 29% of the height, sun at 5.7% x 26.5% y, then a brushed metal window frame from 9.2% to 16.5%. Right edge: dark green fabric seat. Two groups of low golden light rays on the table, one from 27% x 0% y to 70% x 25% y, one from 20% x 82% y to 38% x 100% y. Replace the ticket: a small aged cream paper ticket with perforated short edges at 82-92% x and 42-66% y, slightly rotated clockwise, decorated only with plain thin ruled lines and one faded purple round stamp showing a simple mountain shape. The ticket has no letters, no numbers and no logo. The centre of the table is empty.
```

**D2. `sunset-train/far-landscape.webp`** dengan acuan `sunset-train/rice-fields.webp`

```text
Very wide panorama, aspect ratio 7:3, view from a train window at sunset. Only the far distance: a warm orange and peach sky with thin soft clouds, and layered hazy violet mountain silhouettes whose base sits at 46% of the height, one main peak reaching 24% of the height. Below the mountains only a flat soft hazy green-gold plain without trees, houses or details. No sun disc and no bright sun spot. The left and right edges have the same sky colour, brightness and mountain height so the image can repeat horizontally.
```

**D3. `sunset-train/near-fields.webp`** dengan acuan `sunset-train/rice-fields.webp`

```text
Very wide panorama, aspect ratio 7:3, view from a train window. Only the middle distance: Javanese rice terraces with small water reflections, groups of coconut palms and leafy trees of different heights standing along the field edge at 47% of the height, palm crowns reaching up to 27% of the height, wide open gaps between the tree groups. Golden sunset light. Everything above the trees and the field edge is a flat solid pure magenta #ff00ff background, with crisp tree silhouettes and no haze blending into it. Fields fill the image from the field edge down to the bottom. No tall trees within 10% of the left and right edges, same field height and colour at both edges.
```

**D4. `sunset-train/foreground-grass.webp`** dengan acuan `sunset-train/rice-fields.webp`

```text
Very wide strip, aspect ratio 6:1. Only tall grass and low shrubs very close to a moving train, with strong horizontal motion blur, dark green with golden highlights. The grass fills the bottom, its uneven top reaches between 35% and 70% of the image height. Everything above it is a flat solid pure magenta #ff00ff background. Same height, colour and density at the left and right edges so the strip can repeat horizontally.
```

**E1. `analog-archive/base.webp`** dengan acuan `analog-archive/base.webp`

```text
Recreate the attached top-down photograph at much higher native detail, 16:9, keeping every object in the same position and scale, but remove all window blind shadows. Terracotta red felt surface with fine fibre texture, evenly lit by soft warm light that is slightly brighter at the upper left. Lower left: a vintage silver and black film camera with no brand name, between 0% and 18% x and between 58% and 100% y. Right edge: a curling strip of brown film negative passing 90% x 14% y, 98% x 28% y, 91% x 42% y, 87% x 58% y and 100% x 90% y, a contact sheet of tiny black and white landscape photos at 89-100% x and 44-75% y, and one plain yellow film canister without text at 90% x 90% y. Object shadows fall toward the lower right. The centre is empty felt.
```

**E2. `analog-archive/blind-shadow.webp`** dengan acuan `analog-archive/base.webp`

```text
16:9 image on a pure solid white #ffffff background. Only the soft shadow of a venetian window blind cast on a flat surface: parallel dark grey bands sloping down to the right at about 31 degrees, evenly spaced as in the attached photo, with soft penumbra edges. The bands start at the upper left, cover the top edge up to 70% of the width, get narrower and fainter toward the right and disappear before 30% of the width at 70% of the height. The rest is pure white. No texture, no objects, no colour.
```

## 8. Memasang aset Tahap 2

### 8.1 Semua latar

- Ganti berkas dengan nama yang sama dan ubah `ratio` menjadi `2560 / 1440`.
- Periksa ulang semua titik, termasuk `clip-path` film, `scene-window`, `scene-table`, lampu kafe dan lentera.
- Perbarui gambar kecil tema yang berubah.

### 8.2 Ombak

- Urutan dari bawah: latar, `wetSand`, `sea`, `foam`, bayangan palem.
- Ketiga lapisan memakai kemiringan pantai yang sama. Mulai dari `--shore-slant: -22deg`, lalu sesuaikan dengan tepi kain di 3.4.
- `sea` maju 1,2–1,6% lebar foto dalam siklus 10–11 detik. `foam` maju 1,8–2,4%, tiba sekitar 0,3 detik setelah air, lalu menipis dari 1 ke 0,25 ketika surut sambil tertinggal di belakang air.
- `wetSand` tidak bergeser. Opasitasnya 0,55 tepat setelah puncak ombak, lalu mengering ke 0,12.
- Pertahankan teknik tiga irisan untuk `foam`. `sea` cukup satu atau dua irisan.
- Busa tidak boleh menyentuh kain pada titik terjauh di semua ukuran uji. Hapus `surf.webp` beserta impor dan gayanya setelah tidak lagi dirujuk.

### 8.3 Kereta

- Urutan di dalam `scene-window` dari bawah: `farLandscape`, matahari, `nearFields`, `foregroundGrass`. Pohon sekarang lewat di depan matahari.
- Kecepatan awal: jauh 5 px, sawah 45 px dan rumput 150 px per detik. Tinggi `farLandscape` dan `nearFields` mengikuti rumus saat ini, 127% foto dengan atas −26,8%, lalu disetel sampai cakrawala jatuh di y 0,29. Rumput menempel di bawah jendela setinggi 18–24% foto.
- Gunakan `panoramaLoop` untuk ketiganya. Untuk gambar tanpa alpha, cukup salinan kedua yang memudar masuk seperti sekarang. Untuk gambar dengan alpha, salinan pertama juga memudar keluar pada daerah tumpang tindih agar pohon tidak ganda.
- Pastikan satu putaran penuh tiap lapisan tanpa lompatan. Untuk lapisan yang lambat, majukan `currentTime` animasi ke dekat akhir putaran dan bandingkan dengan awalnya.
- Hapus `rice-fields.webp` beserta impor dan gayanya setelah tidak lagi dirujuk.

### 8.4 Tirai

- Pasang `blindShadow` di atas latar dan di bawah debu, mode multiply, opasitas 0,55–0,75. Ukurannya sedikit lebih besar dari foto agar tepinya tidak terlihat saat bergeser.
- Geser tegak lurus pita sejauh 1–1,8% lebar foto selama 28–40 detik, disertai perubahan opasitas kecil.
- Hapus pita `repeating-linear-gradient` dari Tahap 1. Pada mode diam bayangan tetap terlihat di posisi tengah.

### 8.5 Tes aset

Perbarui `tests/reader-theme-assets.test.js` tanpa melonggarkan pemeriksaannya. Daftar lapisan setelah semua grup terpasang adalah sebagai berikut.

```js
const layers = {
  'rain-cafe': ['droplet', 'steam'],
  'morning-coast': ['foam', 'palm-shadow', 'sea', 'wet-sand'],
  'sunset-train': ['far-landscape', 'foreground-grass', 'near-fields'],
  'firefly-camp': ['fern'],
  'analog-archive': ['blind-shadow', 'dust'],
};
```

Berkas tanpa alpha hanya `base.webp` dan `far-landscape.webp`. Bila hanya sebagian grup terpasang, sesuaikan daftar dengan keadaan sebenarnya. Tambahkan pemeriksaan bahwa kelima `base.webp` baru berukuran 2560×1440 dan total ukuran tidak melewati batas.

## 9. Pemeriksaan penerimaan

### 9.1 Matriks

| Keadaan                                                      | Yang harus terlihat                                                             |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| 1200×800, 1366×768, 1920×1080, 2560×1080, 2560×1440          | Efek menempel pada objeknya, buku dan kontrol tidak berubah ukuran atau posisi. |
| Lebar 1199, ponsel, potret                                   | Pembaca polos, tanpa pemilih dan dekorasi. Pilihan tetap diingat saat kembali.  |
| Cetak                                                        | Tanpa dekorasi.                                                                 |
| `prefers-reduced-motion`, sejak awal dan diubah saat terbuka | Komposisi diam yang utuh, nol animasi berjalan di `#readerScenery`.             |
| Tab tersembunyi lalu kembali                                 | Animasi berhenti lalu berlanjut tanpa lompatan.                                 |
| Ganti tema cepat berkali-kali                                | Hanya pilihan terakhir yang terpasang, satu `.scene` setelah pudar selesai.     |
| Balik halaman lewat tombol, gestur dan keyboard              | Adegan tidak dibangun ulang dan animasinya tidak mulai dari awal.               |
| Keluar masuk Mode Baca 20 kali                               | Jumlah elemen, animasi dan listener tidak bertambah.                            |
| Satu lapisan rusak, lalu foto latar rusak                    | Lapisan dilewati, lalu pembaca polos. Pemilih tetap berfungsi.                  |
| `localStorage` diblokir atau berisi nilai rusak              | Aplikasi berjalan dengan Taman, tanpa galat.                                    |
| `preview.html` dibuka langsung tanpa jaringan                | Semua tema tampil, tanpa permintaan jaringan dan galat konsol.                  |
| Taman                                                        | Sama dengan tangkapan layar awal, selain posisi hewan dan pemilih baru.         |

Uji di Chromium. Uji juga Firefox dan Safari atau WebKit bila tersedia, terutama `mask-image`, `mix-blend-mode` dan `:has()`. Tulis browser yang tidak diuji.

### 9.2 Sasaran terukur

Jalankan Lampiran A sebelum dan sesudah, pada mesin dan ukuran yang sama. Angka ini membantu menemukan tema yang masih diam. Penilaian mata tetap menentukan, jadi jangan menambah gerakan yang mengganggu hanya untuk mencapai angka.

| Tema             | Seluruh layar | Kiri buku   | Kanan buku   |
| ---------------- | ------------- | ----------- | ------------ |
| `rain-cafe`      | 1–6%          | minimal 3%  | minimal 1%   |
| `morning-coast`  | 7–15%         | minimal 17% | minimal 8%   |
| `sunset-train`   | 11–20%        | minimal 36% | minimal 1%   |
| `firefly-camp`   | 3–12%         | minimal 5%  | minimal 6%   |
| `analog-archive` | 1–8%          | minimal 3%  | minimal 0,5% |

- Maksimal 45 animasi berjalan per adegan.
- Animasikan hanya `transform` dan `opacity`. Jangan menganimasikan `filter`, `box-shadow`, `width`, `top` atau `background-position`.
- Rekam 10 detik di panel performa pada 1920×1080. Target rata-rata minimal 55 fps di mesin dengan GPU. Mesin tanpa GPU tidak bisa membuktikan ini, jadi laporkan apa adanya.
- Selama 40 detik, tidak ada tetes, kunang-kunang atau busa yang menyeberang ke depan buku atau kontrol.

### 9.3 Pemeriksaan mata

Lihat tangkapan layar setiap tema pada ukuran penuh dan jawab dengan jujur. Apakah bayangan buku searah dengan benda lain di foto? Apakah ada tepi lapisan, garis sambungan, bayangan ganda atau cahaya yang tampak seperti tempelan? Apakah gerakan terasa dalam 10 detik pertama? Apakah halaman buku tetap paling mudah dibaca? Perbaiki sebelum menyerahkan.

## 10. Urutan kerja

1. Baca berkas pada 3.1, catat status, buat cadangan dan ukur garis dasar.
2. Kerjakan pencahayaan per tema.
3. Kerjakan gerakan satu tema pada satu waktu. Build dan lihat hasilnya sebelum pindah ke tema berikutnya.
4. Kerjakan pemilih, ingatan pilihan dan penyimpanan dekode.
5. Tambahkan tes, perbarui dokumentasi dan luluskan titik henti Tahap 1.
6. Buat aset per grup dengan urutan D, C, E, A, B. Periksa, pasang dan uji setiap grup sebelum membuat grup berikutnya.
7. Hapus gambar, impor, gaya dan fungsi yang tidak lagi dirujuk. Cari namanya di seluruh repositori lebih dahulu.
8. Perbarui `docs/tema-mode-baca.md`. Jangan mengubah `docs/prompt-tema-mode-baca.md` karena itu catatan tahap sebelumnya.
9. Jalankan `npm run format`, `npm run build` dan `npm run check`, lalu seluruh bagian 9. Tinjau diff terakhir dan pastikan hanya berkas terkait yang berubah.

Bila satu bagian terhambat, selesaikan bagian lain yang tidak bergantung padanya. Pilih sendiri detail kecil yang tidak diatur di sini dan catat pilihannya. Tanyakan kepada pengguna hanya bila langkahnya tidak dapat dibatalkan, membutuhkan biaya atau bertentangan dengan bagian 2.

## 11. Laporan akhir

Laporkan hal berikut dalam bahasa Indonesia yang ringkas.

- Hasil per tema dalam satu atau dua kalimat, disertai tangkapan layar sebelum dan sesudah.
- Status setiap grup aset A–E, yaitu terpasang, gagal atau menunggu, beserta generator dan ukuran asli gambarnya.
- Hasil `npm run check`, tabel sasaran 9.2 sebelum dan sesudah, serta ukuran `preview.html`.
- Berkas yang ditambah, diubah dan dihapus.
- Hal yang belum diuji atau tidak mencapai sasaran.

Jangan menyatakan sesuatu lulus bila tidak dijalankan.

## Lampiran A. Skrip pengukur gerakan

Simpan sebagai `gerak.mjs` di folder di luar repositori yang memiliki `playwright` dan `sharp`. Jalankan dengan `node gerak.mjs file:///lokasi/JEJAK/preview.html`. Tambahkan ID tema di belakangnya untuk mengukur sebagian saja. Skrip ini bekerja dengan pemilih lama dan pemilih baru dari 5.3.

```js
import { chromium } from 'playwright';
import sharp from 'sharp';

const [, , url, ...chosen] = process.argv;
const all = ['rain-cafe', 'morning-coast', 'sunset-train', 'firefly-camp', 'analog-archive'];
const ids = chosen.length ? chosen : all;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
await page.goto(url);
await page.click('#reader');
for (const id of ids) {
  if (await page.locator('select#readerTheme').count()) {
    await page.selectOption('#readerTheme', id);
  } else {
    await page.click('#readerThemeButton');
    await page.check('input[name="readerTheme"][value="' + id + '"]', { force: true });
    await page.keyboard.press('Escape');
  }
  await page.waitForSelector('.scene-' + id);
  await page.waitForTimeout(1000);
  const book = await page.locator('#readerStage').boundingBox();
  let low, high, info;
  for (let i = 0; i < 14; i++) {
    const shot = await page.screenshot();
    const raw = await sharp(shot).greyscale().raw().toBuffer({ resolveWithObject: true });
    info = raw.info;
    low ??= Buffer.from(raw.data);
    high ??= Buffer.from(raw.data);
    raw.data.forEach((v, n) => {
      if (v < low[n]) low[n] = v;
      if (v > high[n]) high[n] = v;
    });
    await page.waitForTimeout(1500);
  }
  const part = (from, to) => {
    let moved = 0;
    for (let y = 0; y < info.height; y++)
      for (let x = from; x < to; x++) {
        const n = (y * info.width + x) * info.channels;
        if (high[n] - low[n] > 12) moved++;
      }
    return ((100 * moved) / (info.height * (to - from))).toFixed(2) + '%';
  };
  const left = Math.floor(book.x),
    right = Math.ceil(book.x + book.width);
  console.log(
    id,
    'layar',
    part(0, info.width),
    'kiri',
    part(0, left),
    'kanan',
    part(right, info.width),
  );
}
await browser.close();
```

## Lampiran B. Skrip pembuat alpha

Simpan sebagai `alfa.mjs` di folder yang sama. Skrip ini mengubah terang, gelap atau warna magenta menjadi transparansi. Ubah ukuran gambar sesudahnya sesuai bagian 6.

```js
import sharp from 'sharp';

// node alfa.mjs terang busa.png foam.webp          busa putih di atas latar hitam murni
// node alfa.mjs gelap tirai.png blind-shadow.webp  bayangan gelap di atas latar putih murni
// node alfa.mjs magenta sawah.png near-fields.webp objek berwarna di atas latar #ff00ff
const [, , mode, input, output] = process.argv;
const { data, info } = await sharp(input)
  .removeAlpha()
  .toColourspace('srgb')
  .raw()
  .toBuffer({ resolveWithObject: true });
const out = Buffer.alloc(info.width * info.height * 4);
const shade = [43, 20, 14];
for (let i = 0, o = 0; i < data.length; i += 3, o += 4) {
  const rgb = [data[i], data[i + 1], data[i + 2]];
  const raw = {
    terang: Math.max(...rgb) / 255,
    gelap: 1 - Math.min(...rgb) / 255,
    magenta: 1 - Math.max(0, Math.min(rgb[0], rgb[2]) - rgb[1]) / 255,
  }[mode];
  // Buang noise latar, lalu regangkan kembali ke rentang penuh.
  const alpha = Math.min(1, Math.max(0, (raw - 0.04) / 0.92));
  rgb.forEach((v, c) => {
    const behind = mode === 'magenta' && c !== 1 ? 255 * (1 - raw) : 0,
      clean = Math.min(255, Math.max(0, (v - behind) / Math.max(raw, 0.01)));
    out[o + c] = mode === 'gelap' ? shade[c] : clean;
  });
  out[o + 3] = Math.round(alpha * 255);
}
await sharp(out, { raw: { width: info.width, height: info.height, channels: 4 } })
  .webp({ quality: 82, alphaQuality: 90, effort: 6 })
  .toFile(output);
```
