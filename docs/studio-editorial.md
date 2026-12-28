# Studio editorial JEJAK

Versi kerja pada `refactor/react`, basis `51f7518106c5601d305a356cbdb992246b3d5a25`. Konektor GitHub mengonfirmasi SHA yang sama dengan HEAD dan origin/refactor/react. Fetch lokal terhalang izin tulis ke .git. Perubahan ada di direktori kerja.

## Mencoba desain

Buka preview.html. Pada ponsel, geser bilah alat bawah ke Studio. Tekan **Kolase**, pilih desain, lalu ketuk foto sesuai urutan yang diinginkan. Tanpa pilihan, Studio memakai foto contoh Bandung yang tersedia di arsip. Jika tidak tersedia, bingkai kosong bisa diisi kemudian. Pilih **Bentangan baru** untuk mempertahankan seluruh komposisi sebelumnya. Bila ada isi, pilihan ini aktif secara bawaan. Memakai halaman terisi membutuhkan konfirmasi dan menambahkan objek di atas isi yang ada. Warna kertas dan judul bentangan ikut berubah. Satu undo membatalkan penerapan.

| Desain                  | Langkah setelah diterapkan                                                                                                                                                                                                                                |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Atlas perjalanan        | Pilih panorama melalui Lapisan → Halaman ganda. Geser lalu lepas untuk memperbarui anotasi. Buka Warna & preset. Peta mengikuti kunjungan Linimasa. Bila kosong, kompas menunjukkan bahwa lokasi belum tersedia.                                          |
| Catatan alam            | Pindahkan potongan daun ke atas paragraf, lalu lepas. Periksa perubahan aliran dan panorama di bagian bawah.                                                                                                                                              |
| Sungai cerita           | Pilih paragraf di Lapisan. Buka Gambar & simpul. Geser titik pada pita. Edit Isi teks atau jarak paragraf di Tipografi editorial. Tanda merah menunjukkan kelebihan teks.                                                                                 |
| Petualangan dari kamera | Pilih foto lewat Lapisan, gunakan Ganti isi, lalu Gambar & simpul → Perspektif. Sudut yang membalik bidang akan ditolak. Reset isi membatalkan perspektif, sedangkan Lepas mask menghapus potongan.                                                       |
| NATURE                  | Pilih bilah foto, buka Atur foto untuk menggeser isinya. Ubah kata pada bilah menata ulang baris pada sisi itu menurut koordinat Y. Foto yang masih cocok dipertahankan menurut urutan. Huruf tambahan memakai slot kosong. Pilih slot → Isi dengan foto. |

Ketuk **Bentangan** untuk memaksa pratinjau dua halaman pada layar kecil. **Panduan** memperlihatkan skala, kolom, batas aman, tepi dan lipatan di editor. Alt selama drag menonaktifkan magnet. Mode Baca mengikuti lebar perangkat. Tekan ikon buku di kanan atas.

## Alat Studio

- **Bingkai dan gambar.** Pilih bentuk lalu Isi dengan foto, atau seret foto dari tab Foto ke bentuk atau foto lain. Unggahan pengganti memakai tujuan yang sama. Atur foto menggeser isi. Zoom, crop, balik dan cover/contain tersedia di Foto & bingkai. Tombol Sebelum membandingkan dengan sumber pada crop yang sama. Untuk perspektif pilih empat simpul pada bidang kontrol. Untuk kurva pilih Pena titik, pilih simpul, lalu Pegangan Bézier dan Tampilkan pegangan. Seret titik jingga atau isi koordinat relatif terhadap simpul. Untuk lubang gunakan Bidang kedua lalu Kurangi atau Kecualikan. Lasso menghapus area tertutup. Kuas pulihkan menambah kembali area mask manual.
- **Seleksi lokal.** Hapus latar dari tepi mengambil sampel sudut dan mencari warna tersambung. Tongkat warna mulai dari koordinat pada pratinjau sumber. Toleransi adalah jarak RGB. Tidak ada pengiriman ke layanan segmentasi. Simpan potongan menghasilkan stiker PNG baru dari foto pribadi, crop dan mask, tanpa efek warna dan perspektif. Sumber asli tetap terpisah.
- **Teks.** Pilih kotak teks, buka Tipografi editorial → Isi kontur. Atur tinggi, inset, kolom dan paragraf. Untuk menyambung, siapkan kotak teks kedua dalam mode yang sama di bentangan ini. Teks yang belum muat dibaca sebelum teks kotak berikutnya. Isi asli selalu tersimpan pada kotak asal. Lepas sambungan dengan Tanpa. Untuk melingkari objek, aktifkan Aliran teks pada objek penghalang. Sepanjang jalur memakai garis atau kurva sendiri. Editor isi teks di panel mempertahankan paragraf, termasuk baris kosong.
- **Warna.** Preset dapat diterapkan pada foto terpilih, halaman atau jurnal. Panel menampilkan jumlah foto yang tidak terkunci. Satu objek panorama dihitung sekali. Urutan pemrosesan meliputi seleksi warna, crop dan transformasi, kecerahan dan exposure, kontras, saturasi, suhu dan tint, kurva nada, ketajaman, duotone, blur, vignette, material dan grain, mask, bayangan lalu blending pada halaman terisolasi. Pola memakai seed tetap.
- **Perjalanan.** Filter tanggal memakai tanggal kalender yang tercantum pada kunjungan, atau tanggal UTC untuk titik GPS. Hari pertama berasal dari tanggal kunjungan paling awal di arsip. Durasi memakai selisih waktu dalam menit bila tersedia, jumlah foto menghitung ID unik, bab memakai nomor bentangan. Jarak menjumlahkan jarak lingkaran besar antartitik berurutan per lintasan atau antarkunjungan. Diagram memakai proyeksi lokal sederhana tanpa peta dasar, jalan atau elevasi. Pin foto berasal dari foto pertama kunjungan. Koordinat presisi memerlukan pilihan dan konfirmasi. Lepas tautan data membuat teks biasa.
- **Aset Saya.** Koleksi adalah jurnal biasa bernama Aset Saya · Studio. Pertahankan nama ini agar tercantum di panel. Simpan pilihan, halaman atau bentangan dengan nama yang mudah dicari. Secara bawaan, teks diganti, foto menjadi slot, stiker pribadi dikecualikan dan pengaturan lokasi dihapus. Periksa nama dan huruf mask sebelum membagikan template. Menyertakan media membuat referensi di arsip pemilik. Menghapus template tidak menghapus desain yang sudah ditempel. Menghapus jurnal koleksi menghapus isi koleksi.

## Kontrak data dan API

Sisi acuan `page` tetap 0 atau 1. Bila `scope` tidak ada atau bernilai `page`, X dan lebar adalah persen satu lembar. Untuk `spread` keduanya relatif terhadap dua lembar tanpa celah. Y dan tinggi selalu relatif terhadap satu tinggi lembar. Proyeksi ke sisi s memakai `xL = 2*x - 100*s` dan `wL = 2*w`. Invers memakai `x = (xL + 100*s)/2` dan `w = wL/2`. Mengembalikan objek yang terlalu lebar ke satu halaman membatasi lebar dan posisi. Rotasi berpusat pada objek. Tiap muka flip memakai Page yang sama, dengan pemotongan pada batas fisik lembar.

`art` adalah objek opsional yang disaring melalui src/model/editorial.js. Titik memakai pasangan angka dalam persen bidang lokal. Jalur memiliki 2–256 titik, koordinat -100 hingga 200. Quad harus cembung dengan urutan konsisten. Maksimum 48 goresan per mask. Angka harus hingga. Kunci asing di art, markup, warna tidak valid, ID target hilang, siklus serta rantai teks melebihi 64 sambungan ditolak. Bentuk dan parameter diproses menjadi SVG oleh renderer, tanpa menyimpan markup SVG masukan.

Akun tetap mengirim seluruh susunan objek per spread dengan revision. Properti art dan scope disimpan di JSONB style dan dibaca melalui readStyle. Geometri serta ID asli tetap menggunakan kolom lama. Tidak perlu migrasi Knex. Objek huruf merupakan item photo biasa. Slot kosong merupakan shape. Foto pin diambil dari visits.photos. Tidak ada referensi media baru tersembunyi di dalam art. Alur galeri parsial, izin pemilik, penghapusan dan ekspor memakai jalur lama. copyItems membuat ID objek dan grup baru, memetakan target dan next internal, serta melepaskan tautan ke luar pilihan. Konflik dan kegagalan simpan tetap menggunakan penanganan aplikasi. Batas 1 MiB per permintaan desain tetap berlaku. Hindari menumpuk banyak mask terperinci pada satu bentangan.

Cadangan biasa memakai v4. Jika ada art atau scope, ekspor lokal dan ekspor akun memakai v5 agar klien lama menolak data yang tidak dipahami. Pembaca menerima v2–v5. HTML mandiri menggunakan IndexedDB, server lokal menggunakan jejak dan akun menggunakan life_archive. Gunakan cadangan lengkap untuk memindahkan arsip. Migrasi hanya ke akun kosong.

## Cakupan pekerjaan dan batas

| Tahap | Implementasi dan verifikasi                                                                                             | Batas yang masih ada                                                                                                                                                                                                                                                                                                      |
| ----- | ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A     | editorial.js, markup.ts, drag.js dan Pages.tsx. Tes proyeksi, invers, pemilihan, penempatan, miniatur dan reload.       | Penggaris dan bleed berupa panduan visual. Belum ada ekspor cetak, distribusi jarak bebas dan transformasi grup campuran dua sistem koordinat.                                                                                                                                                                            |
| B     | geometry.ts, Nodes.tsx, Crop.tsx, flood.ts, cutout.ts. Mask, sudut perspektif, lasso, kuas dan warna.                   | Tidak ada model segmentasi subjek. Pegangan Bézier bisa diseret atau diatur melalui koordinat masuk dan keluar. Operasi boolean berbasis mask dua bidang. Belum ada pemisahan isi foto bersama lintas objek yang bebas.                                                                                                   |
| C     | flow.ts dan Art.tsx. Pengukuran Canvas, interval kontur, aliran, jalur, huruf dan teks vertikal.                        | Sambungan antarhalaman dalam bentangan yang sama. Jarak penghalang dapat diatur per sisi. Rotasi paragraf terhadap penghalang, bentuk huruf kompleks dan tipografi ekstrem perlu uji tambahan.                                                                                                                            |
| D     | effects.ts, Studio.tsx, Collection.tsx. Tujuh preset, material prosedural, anotasi terikat dan navigasi bertingkat.     | Beberapa anotasi berupa teks suntingan. Tekstur bersifat ilustratif. Emboss, deboss, lengkung dan tepi terbakar memakai simulasi cahaya dua dimensi.                                                                                                                                                                      |
| E     | trip.ts, templates.ts dan studio.ts. Diagram nyata, elemen otomatis, aset dan lima desain serta sepuluh pilihan kolase. | Diagram tanpa tile dan elevasi. Kamera belum tersedia dari metadata arsip. Kolase memakai pola geometris dan urutan pilihan maksimal 24 foto termuat. Minimalist Gallery dan Travel Documentary menimbang rasio thumbnail yang termuat. Pilihan lain memakai pola tetap. Palet dan pustaka preset terpisah belum lengkap. |
| F     | Validasi, penyimpanan, versi berkas dan pengujian lokal.                                                                | Tidak ada penerapan ke produksi, akses Drive/Cloud sungguhan atau uji perangkat fisik. Skenario penyimpanan tiruan tidak membuktikan seluruh kombinasi fitur editorial pada akun nyata.                                                                                                                                   |

## Bukti visual

[Ikhtisar editor dan pembaca](studio/ikhtisar.png). Urutan kolom dari kiri ke kanan adalah editor desktop, pembaca desktop, editor ponsel dan pembaca ponsel. Gambar diambil memakai contoh Bandung di Chrome luring. Pada desain potret, halaman di sampingnya dibiarkan kosong untuk catatan.

| Desain                  | Editor 1440 × 900                  | Baca 1440 × 900                    | Editor 390 × 844                  | Baca 390 × 844                    |
| ----------------------- | ---------------------------------- | ---------------------------------- | --------------------------------- | --------------------------------- |
| Atlas perjalanan        | [Buka](studio/s0-1440-editor.webp) | [Buka](studio/s0-1440-reader.webp) | [Buka](studio/s0-390-editor.webp) | [Buka](studio/s0-390-reader.webp) |
| Catatan alam            | [Buka](studio/s1-1440-editor.webp) | [Buka](studio/s1-1440-reader.webp) | [Buka](studio/s1-390-editor.webp) | [Buka](studio/s1-390-reader.webp) |
| Sungai cerita           | [Buka](studio/s2-1440-editor.webp) | [Buka](studio/s2-1440-reader.webp) | [Buka](studio/s2-390-editor.webp) | [Buka](studio/s2-390-reader.webp) |
| Petualangan dari kamera | [Buka](studio/s3-1440-editor.webp) | [Buka](studio/s3-1440-reader.webp) | [Buka](studio/s3-390-editor.webp) | [Buka](studio/s3-390-reader.webp) |
| NATURE                  | [Buka](studio/s4-1440-editor.webp) | [Buka](studio/s4-1440-reader.webp) | [Buka](studio/s4-390-editor.webp) | [Buka](studio/s4-390-reader.webp) |

## Hasil verifikasi lokal

Pengujian menggunakan arsip contoh Bandung dan unggahan sintetis. Tidak ada data produksi. Tautan di bawah membuka hasil sebelum perubahan dan saat membalik halaman.

- Editor awal [desktop](studio/beforedesk.webp) dan [ponsel](studio/beforephone.webp).
- Pembaca awal [desktop](studio/beforeread.webp) dan [ponsel](studio/beforephoneRead.webp).
- Atlas di tengah gerakan [mundur](studio/flipback.webp) dan [maju](studio/flipfront.webp). Pengujian menahan penunjuk di sekitar 62 derajat sebelum melepasnya. Kedua muka mengikuti lembar buku.

Pada kelima desain, editor dan pembaca diperiksa di Chrome luring 1440 × 900 dan 390 × 844. Pada desktop, opasitas satu foto diubah dari 100% ke 99% dan tetap 99% setelah dibuka ulang. Lebar dokumen tidak melampaui viewport dalam pemeriksaan tambahan 360, 680, 681 dan 768 px. Pengujian ini menggunakan emulasi dan mencakup mode gerak terbatas.

| Desain                  | Tindakan dan hasil                                                                                                                                                                                                                                             |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Atlas perjalanan        | Seret sisi kanan lalu Escape mempertahankan Y 33%. Seret dan lepas memindahkan panorama ke Y 38,1% serta kedua anotasi sebesar 5,1 poin persentase. Dalam uji lain, preset Monochrome Archive tetap memberi saturasi −100 dan kontras 20 setelah dibuka ulang. |
| Catatan alam            | Memindahkan potongan daun mengubah susunan baris. Susunan objek hasil ekspor sesudah pindah identik dengan hasil ekspor setelah pemuatan ulang.                                                                                                                |
| Sungai cerita           | Titik pita dapat dipindah, ukuran teks dapat diubah, dan paragraf panjang memunculkan satu penanda luapan. Undo memulihkan teks asli utuh. Data objek tetap sama setelah pemuatan ulang.                                                                       |
| Petualangan dari kamera | Tes Playwright mengubah pegangan, sudut perspektif dan posisi isi bingkai pertama. Arsip setelah reload mempertahankan ketiganya. Empat foto lain tetap tanpa pegangan dan perspektif. Reset dan lepas mask juga diuji terpisah.                               |
| NATURE                  | Pan dan ganti kata ke BANDUNG menghasilkan tujuh bilah, termasuk satu slot baru. Uji terpisah mengubah huruf ke Z, menduplikasi, membuka pembaca, mengunduh v5 dan memulihkannya kembali hingga tujuh foto tampil.                                             |

Satu pengujian tambahan memasukkan PNG sintetis ke bingkai Blob, menghapus latar dari tepi dan menyimpan potongan menjadi stiker. Mask dan satu stiker masih tersedia setelah membuka ulang. Seleksi warna belum diuji pada ragam potret kompleks.

### Lingkungan pengujian

Node 22.14.0 dan npm 10.9.2 menggunakan dependensi yang sudah terpasang. Instalasi bersih di salinan terisolasi berhenti karena cache npm tidak memuat zustand 5.1.1 dan jaringan tidak tersedia. Pada pemeriksaan dasar, tiga berkas uji tidak dapat memuat ekstensi .ts. Untuk versi Node ini jalankan `$env:NODE_OPTIONS='--experimental-strip-types'` di PowerShell. Pengujian Linimasa memakai Chrome lokal dengan JEJAK_TEST_CHROME. PostgreSQL 17 berjalan dalam klaster sementara.

Rangkaian perintah dijalankan bertahap. Vendor, typecheck, komponen, format, build, check dan Playwright lulus. API (23), produksi lokal (1), browser (1), penyimpanan (28), pustaka (7), penerimaan (16), Linimasa (11), basis data (43) dan PostgreSQL (4) lulus setelah pengujian ulang yang diperlukan. Sesudah perbaikan terakhir pada bidang simpul, format, build, typecheck, 15 tes komponen, 123 tes unit, kecocokan HTML dan 6 tes Playwright diperiksa ulang. Penyedia eksternal memakai tiruan. Tes akun dan database mencakup isolasi pemilik serta penyimpanan art dan scope, belum seluruh kombinasi gaya, media dan galeri parsial dari antarmuka sampai server.

### Performa sebelum dan sesudah

Median tiga pembukaan per versi secara bergantian di Chrome luring 1440 × 900, tanpa suite tes lain yang berjalan. Arsip Bandung sama untuk kedua versi. Waktu buka berakhir saat status simpan siap dan font selesai dimuat. Laju frame menggunakan interval requestAnimationFrame saat menyeret objek pertama 30 langkah dan saat menekan tombol halaman selanjutnya selama sekitar satu detik.

| Metrik                      | Versi dasar |     Studio |
| --------------------------- | ----------: | ---------: |
| preview.html (byte)         |  25.901.259 | 25.973.716 |
| Buka (ms)                   |       2.153 |      2.127 |
| Seret (frame/detik)         |        60,0 |       60,0 |
| Balik halaman (frame/detik) |        60,0 |       60,0 |
| Heap JS saat buka (byte)    |  26.266.827 | 26.499.183 |
| Heap JS setelah flip (byte) |  28.808.181 | 29.267.702 |

HTML bertambah 72.457 byte atau sekitar 0,28%. Waktu buka bervariasi dari 2.085 hingga 2.556 ms pada versi dasar dan 2.069 hingga 2.172 ms pada Studio. Tiga sampel belum cukup untuk menyimpulkan percepatan. Pengukuran heap tidak mencakup seluruh alokasi grafis. Uji ini tidak menjamin bebas kebocoran memori pada sesi panjang atau kinerja setara pada arsip besar.
