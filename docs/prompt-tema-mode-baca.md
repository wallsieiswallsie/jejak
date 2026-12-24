# Prompt implementasi lima tema Mode Baca JEJAK

Implementasikan pemilih tema dan animasi pada Mode Baca desktop JEJAK sampai siap digunakan. Bekerjalah langsung di repositori JEJAK. Baca `AGENTS.md`, `README.md`, `docs/arsitektur.md`, status Git, diff lokal, entry point serta modul aktif terlebih dahulu. Pertahankan pekerjaan lokal, termasuk Taman yang mungkin belum masuk Git. Kerjakan perubahan di `src/` dan ikuti pola modul tanpa siklus.

## Akses langsung ke aset

Buka dan baca **`src/reader/theme-assets.js`** dan **`src/assets/reader-themes/`** langsung dari workspace. Modul sudah menyediakan `readerThemes` dengan enam entri termasuk Taman. Dari modul di `src/reader/` gunakan

```js
import { readerThemes } from './theme-assets.js';

const { label, assets } = readerThemes[themeId];
```

Validasi ID dengan `Object.hasOwn(readerThemes, themeId)`, gunakan `garden` bila tidak valid. Ambil setiap gambar dari `assets.<nama>.src`. WebP sudah diimpor statis dan dikemas oleh esbuild sebagai data URL. Jangan buat ulang gambar, unduh dari internet, memuat URL relatif saat runtime, menyalin data base64, atau memasukkan mockup berisi buku. Periksa langsung dimensi dan alpha berkas lokal sebelum mengatur posisi. Folder di bawah `src/assets/reader-themes/` memakai ID berikut.

| ID             | Nama                | Berkas di samping base.webp | Kunci di assets  |
| -------------- | ------------------- | --------------------------- | ---------------- |
| rain-cafe      | Kafe Saat Hujan     | droplet.webp, steam.webp    | droplet, steam   |
| morning-coast  | Pesisir Pagi        | surf.webp, palm-shadow.webp | surf, palmShadow |
| sunset-train   | Kereta Senja        | rice-fields.webp            | riceFields       |
| firefly-camp   | Kemah Kunang-Kunang | fern.webp                   | fern             |
| analog-archive | Arsip Analog        | dust.webp                   | dust             |

Taman menggunakan `src/reader/garden-assets.js`, `src/assets/garden/`, `garden.js`, `garden-route.js`, dan `src/styles/garden.css`. Pertahankan bunga, capung, kupu-kupu dan perilaku Taman saat ini.

## Integrasi

1. Periksa `src/main.js`, `src/ui/render.js`, `src/views/journal.html.in`, `src/reader/{reader,controls,garden}.js` dan stylesheet aktif. Tambahkan kontrol native berlabel **Tema** di header dekat tombol kembali. Gunakan label dari modul. Taman menjadi pilihan awal. Simpan ID hanya dalam memori sesi UI, di luar data jurnal, cadangan dan API. Pastikan tombol panah saat fokus pada kontrol tidak membalik halaman, fokus terlihat, dan judul panjang tidak menabrak kontrol.
2. Gunakan satu pengelola tema di `src/reader/` untuk memilih, memuat, menghentikan, dan membersihkan adegan. Sesuaikan `bindGarden` dan `syncGarden` beserta pemanggilnya agar Taman hanya berjalan saat dipilih. Hindari dua pengelola yang menyalakan latar bersamaan. Pasang listener sekali. Gunakan kembali perlindungan kontras header, petunjuk dan navigasi Taman pada semua tema melalui kelas bersama. Pisahkan aturan khusus taman.
3. Ikuti syarat Taman, yaitu `screen and (min-width: 1200px) and (orientation: landscape)`, `session.readMode` dan tampilan jurnal. Di luar syarat itu sembunyikan kontrol tema dan dekorasi, pertahankan pembaca asli serta pilihan sesi. Jangan tampilkan dekorasi saat cetak. Jangan mengubah ukuran buku, posisi halaman, isi, gestur, animasi balik halaman, atau editor.
4. Pasang akar dekorasi tetap di luar `#readerStage`, di belakang workspace. Gunakan `aria-hidden="true"`, `alt=""`, `pointer-events:none`, `overflow:hidden`, dan nonaktifkan drag. Jangan bangun ulang adegan saat pindah halaman. Gunakan koordinat satu bidang gambar untuk latar dan semua lapisan. `ratio` adalah lebar dibagi tinggi. `anchor`, `lantern` dan `polygon` memakai pecahan lebar dan tinggi foto asal dari kiri atas. `pivot` memakai pecahan ukuran lapisan. Untuk cover terpusat hitung skala terbesar dari dua rasio viewport terhadap foto, lalu tambahkan offset pemotongan pada posisi setiap titik. Gunakan posisi horizontal ke kiri untuk kafe dan kereta bila perlu agar jendela tetap terlihat. Uji layar lebar dan sempit. Jika titik terpotong sembunyikan efek terkait. Jangan menggeser titik asal menjauhi objek.
5. Dekode hanya gambar tema terpilih dengan `Image.decode()`. Gunakan penanda generasi untuk mengabaikan hasil asinkron yang kedaluwarsa, termasuk saat keluar. Jika lapisan gagal, lanjutkan dengan latar. Jika latar gagal, tampilkan pembaca polos dan biarkan pemilih tetap dapat dipakai. Transisi antartema cukup 300–450 ms pada latar. Jangan membuat halaman berkedip atau mereset spread.
6. Pakai CSS keyframes atau Web Animations API. Utamakan transform dan opacity. Batasi gerakan ke ruang kosong di samping buku dan di luar kontrol. Ukur ulang saat resize. Jeda ketika tab tersembunyi. Batalkan animasi, timer, frame dan listener khusus adegan serta lepas elemen lama saat ganti tema atau keluar. Hormati perubahan langsung `prefers-reduced-motion: reduce` dengan komposisi statis yang tetap lengkap, tanpa gerak, kedip, atau transisi.

## Koreografi tiap tema

Nilai berikut merupakan titik awal. Sesuaikan seperlunya setelah melihat hasil render. Pertahankan buku sebagai pusat perhatian.

### Kafe Saat Hujan

- Pada `base`, gelas berada di kiri bawah. Letakkan pangkal `steam` dengan menyelaraskan `pivot` ke `anchor`. Dua helai selebar 4–6% foto, jeda setengah siklus. Selama 5–8 detik naikkan ujung 20–40 px sambil mengembang dari pangkal, bergeser 4–8 px dan memudar. Opasitas puncak sekitar 0,15. Hindari asap putih pekat.
- Potong area kaca sesuai `droplet.polygon` pada bidang foto. Jalankan 3–6 tetes selebar 6–13 px dengan waktu mulai acak. Tetes tertahan sejenak, meluncur turun 35–110 px dalam 3–7 detik, kemudian memudar sebelum tepi kaca. Jaga agar tidak jatuh di meja atau cangkir.

### Pesisir Pagi

- `surf` memiliki laut di kiri dan busa transparan di kanan. Susun setinggi sekitar 110% foto dengan tepi atas dan bawah di luar bingkai. Miringkan garis pantai mengikuti diagonal pasir, misalnya dengan `skewX(-15deg)` dari kiri atas dan offset kiri sekitar −3% lebar foto. Periksa agar busa tetap di pasir sepanjang siklus dan laut keluar dari bingkai bawah secara alami. Gerakkan mendekat 1–2% lebar foto lalu surut lebih lambat dalam 8–12 detik. Hindari sambungan dan busa di kain.
- Pasang `palmShadow` di kanan atas, lebar 26–34% foto. Gunakan pivot bawaan, mode multiply dengan opasitas 0,18–0,30 dan ayunan sekitar 1,5 derajat selama 10–15 detik. Saat gerak dikurangi pertahankan laut dan bayangan statis.

### Kereta Senja

- Batasi panorama secara presisi ke sisi kiri selebar `riceFields.windowWidth` kali lebar foto dan setinggi foto. Rangka logam, meja, tiket dan buku harus diam. Gunakan `overflow:hidden`, pertahankan rasio panorama dan sejajarkan cakrawala. Latar asal sudah punya pemandangan untuk mode statis.
- Geser panorama dari kanan ke kiri sekitar 35–55 px/detik. Pakai dua salinan sumber yang sama dengan tumpang tindih dan gradasi alpha pada sambungan. Atur jarak satu putaran sepanjang lebar panorama dikurangi tumpang tindih. Pastikan tidak ada lompatan, arah berbalik, atau tepi kosong. Gunakan sorot warna madu sangat tipis yang melintas sesekali di sisi meja, tanpa mengubah warna halaman.

### Kemah Kunang-Kunang

- Buat cahaya hangat dengan radial-gradient CSS tepat di `base.lantern`. Variasikan opasitas perlahan antara 0,08 dan 0,16 selama 4–7 detik. Hindari kilatan atau perubahan terang seluruh layar.
- Posisikan `fern` di tepi kanan bawah selebar 12–16% foto. Ayunkan dari pivot pangkal ±1 derajat selama 11–16 detik. Buat 4–7 kunang-kunang berupa titik cahaya CSS 2–4 px dengan halo kuning kehijauan yang lembut. Gerakkan satu per satu pada lintasan melengkung acak di sisi gelap selama 8–16 detik. Terangkan dan redupkan secara asinkron. Jangan menyeberangi buku, kontrol atau lentera. Saat gerak dikurangi sisakan beberapa titik redup statis.

### Arsip Analog

- Gunakan 2–3 salinan `dust` selebar 10–17% foto di jalur cahaya diagonal kiri atas dan sisi kamera. Terapkan `mix-blend-mode:screen` dalam kontainer terisolasi. Variasikan ukuran dan fase, hanyutkan 15–35 px secara diagonal selama 14–24 detik dengan opacity 0–0,45–0. Hindari pola berulang yang kentara.
- Beri pantulan hangat tipis pada negatif film di tepi kanan dengan gradasi CSS yang lewat setiap 18–30 detik, opacity puncak 0,07. Biarkan kamera, film dan bayangan dasar tetap diam. Jangan memberi filter pada foto pengguna.

## Pemeriksaan penerimaan

- Uji Taman dan kelima tema pada 1200×800, 1366×768, 1920×1080 dan layar ultralebar. Cek fallback pada 1199 px, ponsel, potret dan cetak. Pastikan pemilih dapat dipakai dengan keyboard dan fokus terlihat di semua latar. Periksa gerakan minimal satu siklus, khususnya sambungan panorama dan batas ombak.
- Uji ganti tema cepat saat decoding, pindah halaman dengan tombol, gestur dan keyboard, keluar-masuk Mode Baca, resize, tab tersembunyi, pengaturan pengurangan gerakan saat aplikasi terbuka dan gambar gagal. Pastikan tidak ada penumpukan elemen, timer, animasi, listener, atau permintaan jaringan aset. Periksa HTML mandiri secara offline.
- Tambahkan tes untuk pemilihan dan fallback, koordinat serta pembatalan adegan. Pertahankan tes aset dan Taman. Perbarui dokumentasi perilaku. Jalankan `npm run format`, `npm run build`, lalu `npm run check`. Tinjau diff dan `preview.html` hasil build tanpa menyuntingnya manual. Laporkan hasil tes, berkas yang berubah dan batasan yang belum diverifikasi.
