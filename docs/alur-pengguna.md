# Alur pengguna dan kondisi tepi

Dokumen ini menjabarkan alur yang sudah tersedia di antarmuka saat ini. Nama kontrol mengikuti aplikasi; tampilan dapat sedikit berbeda menurut lebar layar.

## Mode akun

Masuk melalui `npm run api`. Akun kosong juga dapat memilih **Salin arsip lama ke akun** sebelum membuat jurnal atau memasang contoh Bandung. [Periksa ringkasan, unduh cadangan dan konfirmasi penyalinan](migrasi-akun.md). **Akun** membuka profil dan tombol keluar. Bila sesi berakhir, masuk lagi dengan akun semula untuk meneruskan perubahan di tab. Saat konflik, unduh cadangan versi 4 sebelum memuat ulang. Pulihkan JSON di mode lokal.

### Penyimpanan foto

1. Bila Drive atau Cloud aktif di server, akun baru memilih salah satunya. Akun lama langsung masuk ke arsipnya dan dapat memilih kapan saja.
2. **Akun → Penyimpanan** memuat koneksi, kapasitas, tujuan utama, paket, pemindahan, dan berkas yang tidak dipakai. Saat menambah foto, tujuan dapat diganti untuk batch itu saja.
3. Unggahan menunjukkan kemajuan, dapat dibatalkan, dan mengulang hanya yang gagal. Foto yang sudah masuk tidak hilang.
4. Bila Drive terputus, foto di sana memakai pengganti seukuran aslinya. Jurnal, album, dan foto di tempat lain tetap dapat dibuka dan disunting.

Rincian perilaku ada di [penyimpanan](penyimpanan.md).

## 1. Membuat dan membaca jurnal

1. Buka **Jurnal**. Jurnal contoh Bandung tersedia sebagai materi awal.
2. Pilih **Buat jurnal kosong** atau tombol tambah jurnal, beri nama, lalu tambah spread dua halaman bila perlu.
3. Tambahkan teks, foto, bentuk, tape, atau stiker. Pilih objek untuk mengeditnya. Gunakan **Urungkan/Ulangi** untuk perubahan yang tercatat di histori.
4. Pilih **Baca** untuk berpindah halaman tanpa alat edit; gunakan panah, geser halaman, atau tombol navigasi. Di layar desktop lanskap, pilih suasana lewat **Tema**. Kembali ke editor lewat **Kembali ke editor**.
5. Pilih **Cetak halaman** bila memerlukan keluaran melalui dialog cetak browser.

**Kondisi tepi:** spread terakhir tidak dapat dihapus. Jurnal contoh dapat disalin menjadi jurnal pribadi. Histori undo/redo berada di sesi browser dan tidak ikut dalam berkas cadangan.

## 2. Memasukkan foto dan menyusunnya

1. Dari **Ruang Tunggu** atau **Album**, pilih **Tambah foto** dan tentukan tujuan.
2. Pilih berkas gambar dari perangkat. Aplikasi menampilkan kemajuan baca dan jumlah yang berhasil/gagal. Foto gagal dapat dicoba lagi.
3. Foto tanpa album muncul di Ruang Tunggu. Pilih satu atau beberapa foto, lalu **Pindahkan ke album** atau **Buat album**.
4. Dari pratinjau foto atau pilihan banyak, pilih **Tempel ke jurnal**. Untuk beberapa foto, periksa jurnal tujuan, halaman, dan pratinjau penempatan sebelum menempel.

**Kondisi tepi:** gambar yang tidak dapat dibaca tidak masuk ke arsip. Penempatan satu foto pada halaman padat dapat memberi peringatan tumpang tindih. Foto contoh tidak dipindah seperti foto pribadi.

## 3. Mengelola album dan menemukan foto

1. Di **Album**, buat album utama atau subalbum. Atur nama, lokasi, warna, dan sampul.
2. Cari album lewat nama; di dalam tampilan foto, cari nama foto atau ubah urutan.
3. Buka **Linimasa**, lalu **Foto per bulan** untuk melihat foto menurut bulan. Bumi dan kunjungan dijelaskan di [Linimasa bumi](linimasa-bumi.md). Bila tanggal berkas tidak cocok dengan tanggal pengambilan, buka pratinjau foto dan koreksi tanggalnya.

**Kondisi tepi:** nama album yang sama tidak diterima pada induk yang sama. Pemindahan album ke turunannya ditolak. Hanya album kosong yang dapat dihapus dari antarmuka. Foto berada dalam satu album langsung; subalbum tidak membuat salinan foto.

## 4. Mencadangkan dan memulihkan

1. Pilih **Cadangan → Unduh cadangan**. Simpan JSON pada lokasi yang dikelola sendiri.
2. Untuk pindah dari IndexedDB, unduh dari `npm run preview` di alamat asal, lalu jalankan `npm run dev` dengan PostgreSQL. Sebelum memulihkan, unduh cadangan arsip tujuan bila masih diperlukan.
3. Pilih **Pulihkan cadangan** dan berkas JSON. Aplikasi memvalidasi berkas dan menampilkan jumlah jurnal, foto, album, dan stiker.
4. Pilih **Ganti dengan cadangan** hanya setelah ringkasan sesuai. Periksa status simpan, muat ulang tab, lalu periksa beberapa isi arsip.

**Kondisi tepi:** JSON tidak valid ditolak tanpa mengganti arsip. Pemulihan mengganti seluruh arsip tujuan, bukan menggabungkannya. Jika status menjadi **Mode sesi** atau **Belum tersimpan**, unduh cadangan sebelum menutup tab dan gunakan **Coba lagi** bila tersedia.

Rincian format serta batas kompatibilitas ada di [model data dan cadangan](model-data-dan-cadangan.md).
