# PRD — JEJAK Life Archive

**Status:** Draf untuk pembahasan  
**Sasaran:** Rilis aplikasi arsip pribadi yang dapat dipakai secara lokal melalui satu HTML mandiri  
**Acuan implementasi saat ini:** `src/`, `tests/`, `preview.html` hasil build, dan `README.md`

## Ringkasan

JEJAK membantu seseorang menyimpan foto dan cerita dalam jurnal visual, mengelompokkan foto dalam album, melihat kenangan menurut tanggal, lalu membaca kembali jurnal tersebut. Aplikasi dapat dipakai secara lokal atau melalui akun. Server lokal menyimpan arsip di PostgreSQL. HTML mandiri memakai IndexedDB. Pengguna memindahkan arsip melalui cadangan JSON.

PRD ini merumuskan perilaku inti yang perlu dipertahankan untuk rilis lokal. Usulan setelah rilis inti ada di [roadmap dan risiko](roadmap-dan-risiko.md). Tidak ada tanggal rilis, pemilik keputusan, atau target penggunaan yang telah disetujui.

## Masalah dan pengguna

Foto pribadi sering tersebar sebagai berkas tanpa konteks cerita. Pengguna perlu menyusun foto dan catatan dalam halaman yang bebas ditata, menemukan kembali foto berdasarkan album atau tanggal, dan membawa arsip ke browser lain tanpa bergantung pada layanan daring.

| Pengguna       | Kebutuhan utama                                                                                  |
| -------------- | ------------------------------------------------------------------------------------------------ |
| Penulis jurnal | Membuat halaman, menambahkan teks dan foto, menata tampilannya, lalu membacanya kembali.         |
| Pengelola foto | Mengimpor foto, mengelompokkan dalam album dan subalbum, serta memperbaiki tanggalnya.           |
| Pemilik arsip  | Mengetahui apakah perubahan tersimpan, mengunduh cadangan, dan memulihkannya di lingkungan lain. |

## Tujuan dan batas produk

1. Pengguna dapat membuat arsip berisi jurnal visual, foto pribadi, album bertingkat, dan stiker buatan sendiri.
2. Pengguna dapat menemukan foto melalui Ruang Tunggu, Album, dan Linimasa tanpa membuat salinan foto untuk setiap tampilan.
3. Pengguna dapat membagikan aplikasi sebagai satu `preview.html` dan memindahkan **data arsipnya secara terpisah** melalui cadangan JSON.
4. Pengguna memperoleh status penyimpanan dan peringatan yang jelas saat penyimpanan lokal gagal.

Tahap 9 menyediakan [migrasi sukarela](migrasi-akun.md) dari IndexedDB atau cadangan v2/v3 ke akun kosong. Pengguna dapat meninjau, mencadangkan dan mengonfirmasi sumber sebelum pengiriman. Pengiriman ulang sumber yang sama tidak menggandakan data.

Tahap 8 menghubungkan editor dengan autentikasi dan sesi Hapi. Pengguna yang sudah login dapat [membaca profil dan mengubah nama tampilan sendiri](backend.md#profil-pengguna-aktif) dengan ID publik yang tetap. [Media privat](media.md) mendukung unggah dan baca foto, sampul JPEG serta stiker transparan milik akun sendiri. [API album dan foto](album-dan-foto.md) mendukung hierarki album, sampul, Ruang Tunggu, koreksi tanggal dan Linimasa per akun. [API jurnal dan editor](jurnal-dan-editor.md) menyimpan desain, spread, ketujuh tipe item dan stiker pribadi secara relasional. Revisi mencegah penimpaan dari tab lama. Pengguna akun dapat menyimpan foto di [Google Drive sendiri atau JEJAK Cloud](penyimpanan.md) dengan paket Personal, Plus dan Premium. Avatar, sinkronisasi arsip lokal ke cloud, kolaborasi beberapa pengguna, aplikasi seluler native, dan cadangan otomatis berada di luar ruang lingkup rilis inti.

## Kondisi saat ini

- **Sudah ada:** jurnal contoh dan jurnal baru, spread dua halaman, editor objek, undo/redo, mode baca, serta cetak melalui dialog browser.
- **Sudah ada:** impor gambar dari perangkat, Ruang Tunggu, album dan subalbum, sampul album, pencarian dan urutan foto, serta Linimasa per bulan berdasarkan tanggal foto.
- **Sudah ada:** [Linimasa bumi](linimasa-bumi.md) dengan tempat, kunjungan, filter waktu, tur, rekaman lokasi, metadata foto dan impor Google Maps Timeline.
- **Sudah ada:** studio stiker lokal, status penyimpanan akun, PostgreSQL lokal dan IndexedDB, unduh cadangan versi 4, dan pemulihan cadangan versi 2 sampai 4 dengan ringkasan sebelum penggantian.
- **Batas saat ini:** satu arsip per database PostgreSQL lokal, maksimal 64 MiB per permintaan simpan. IndexedDB terikat pada browser, profil, alamat dan port. Ketiga mode tidak saling menyinkronkan.

Rincian perilaku dan pengecualian ada di [alur pengguna](alur-pengguna.md), sedangkan sumber data ada di [model data dan cadangan](model-data-dan-cadangan.md).

## Kebutuhan fungsional rilis inti

Status **Ada** berarti jalur utama sudah tampak di source; kriteria penerimaan tetap harus diperiksa saat rilis.

| ID   | Kebutuhan                     | Status | Kriteria penerimaan                                                                                                                                                                |
| ---- | ----------------------------- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F-01 | Membuat dan mengelola jurnal  | Ada    | Pengguna dapat membuat serta menamai jurnal, menambah dan menduplikasi spread; jurnal selalu mempunyai sedikitnya satu spread.                                                     |
| F-02 | Menyusun halaman visual       | Ada    | Pengguna dapat menambah teks, foto, bentuk, tape, dan stiker; memilih serta mengubah objek; perubahan yang didukung bisa diurungkan dan diulangi.                                  |
| F-03 | Mengimpor dan menata foto     | Ada    | Gambar yang valid dapat masuk ke Ruang Tunggu, album, atau jurnal; kegagalan membaca berkas ditampilkan dan berkas gagal dapat dicoba lagi.                                        |
| F-04 | Mengelola album bertingkat    | Ada    | Album dapat dibuat, dinamai ulang, diberi warna/sampul, dan dipindah; pemindahan tidak membentuk siklus; hanya album kosong dapat dihapus melalui UI.                              |
| F-05 | Menelusuri arsip              | Ada    | Foto pribadi dapat dicari/diurutkan; Linimasa mengelompokkan menurut bulan; tanggal foto dapat dikoreksi secara manual.                                                            |
| F-06 | Membaca dan mencetak jurnal   | Ada    | Mode baca memungkinkan perpindahan halaman dan kembali ke editor; fungsi cetak membuka dialog cetak browser.                                                                       |
| F-07 | Menjaga dan memindahkan arsip | Ada    | Indikator mengikuti hasil simpan akun, PostgreSQL atau IndexedDB. Cadangan versi 4 dapat diunduh. Berkas versi 2/3/4 yang valid dapat ditinjau lalu dipulihkan setelah konfirmasi. |
| F-08 | Membuat stiker pribadi        | Ada    | Pengguna dapat membuat stiker dari gambar, gambar tangan, atau teks dan menyimpannya sebagai aset arsip lokal.                                                                     |
| F-09 | Mendistribusikan aplikasi     | Ada    | Build menghasilkan satu HTML yang memuat CSS, JavaScript, font, dan gambar contoh tanpa permintaan aset tambahan.                                                                  |

## Kebutuhan mutu

| ID   | Kebutuhan                                                                                        | Pembuktian                                                                                                  |
| ---- | ------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| N-01 | Data pribadi tidak masuk ke source, Git, atau HTML distribusi.                                   | Periksa perubahan berkas dan tes `tests/preview.test.js`; data contoh harus tetap sintetis.                 |
| N-02 | `dotenv` hanya dipakai proses Node; rahasia tidak tersedia dalam bundle browser.                 | Tinjau batas `scripts/` dan `src/`, lalu jalankan `npm run check`.                                          |
| N-03 | Cadangan lama yang didukung tetap dapat dipulihkan setelah perubahan model data.                 | Jalankan tes validasi dan uji pemulihan lintas versi sebelum rilis perubahan skema.                         |
| N-04 | Fungsi utama dapat dipakai di Chrome, Edge, Firefox, dan Safari terbaru.                         | Uji manual alur inti dengan server lokal pada browser target.                                               |
| N-05 | Kontrol penting mempunyai label dan umpan balik; mode baca dapat dinavigasi dengan tombol panah. | Audit keyboard, fokus, pembaca layar dasar, dan status kesalahan secara manual.                             |
| N-06 | Kegagalan baca/simpan tidak diam-diam menimpa arsip yang sudah ada.                              | Uji keadaan Mode sesi, Belum tersimpan, dan pemulihan arsip pada [rencana pengujian](rencana-pengujian.md). |

## Skenario penerimaan utama

1. **Arsip baru:** dari jurnal contoh, pengguna membuat jurnal baru, menambah dua halaman, mengisi teks dan foto, memuat ulang alamat yang sama, lalu melihat perubahan tetap ada dan status tersimpan.
2. **Pengelolaan foto:** pengguna mengimpor beberapa gambar, melihat hasil dan berkas gagal, memindahkan foto dari Ruang Tunggu ke subalbum, lalu menemukannya melalui album dan Linimasa.
3. **Cadangan dan pemulihan:** pengguna mengunduh JSON, membukanya di lingkungan browser tujuan, memeriksa ringkasan, mengonfirmasi penggantian, lalu memuat ulang dan memeriksa jumlah serta isi jurnal/foto/album/stiker.
4. **Kegagalan simpan:** saat API, PostgreSQL atau IndexedDB gagal, aplikasi menampilkan peringatan dan menyediakan unduhan cadangan sebelum tab ditutup.
5. **Paket mandiri:** `preview.html` terbuka tanpa koneksi internet dan memuat aset bawaan; isi `.env` maupun variabel proses Node tidak ada di HTML.

## Ukuran keberhasilan yang diusulkan

Belum ada analitik penggunaan. Untuk rilis inti, gunakan hasil uji tugas, bukan pengiriman data pengguna: seluruh skenario penerimaan di atas lulus; tidak ada kehilangan data pada uji pemulihan; dan tidak ada kegagalan pada `npm run check`. Target waktu penyelesaian tugas dan batas ukuran arsip perlu ditetapkan setelah pengujian dengan pengguna nyata serta pengukuran perangkat target.

## Keputusan terbuka

| Keputusan                                      | Mengapa perlu diputuskan                                                                       |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Browser dan perangkat minimum yang didukung    | Menentukan cakupan uji, terutama penyimpanan dan interaksi sentuh.                             |
| Batas ukuran/jumlah foto yang layak            | IndexedDB dan JSON berisi gambar dapat cepat membesar; batas perlu didasarkan pada pengukuran. |
| Kebijakan penghapusan jurnal, foto, dan stiker | Perlu mendefinisikan hubungan objek yang merujuk aset dan pilihan pemulihan.                   |
| Kebijakan versi cadangan jangka panjang        | Versi 2/3 didukung saat ini; versi berikutnya memerlukan aturan migrasi dan fixture.           |
| Apakah perlu ekspor selain HTML dan JSON       | Cetak browser tersedia, tetapi format berbagi lain belum didefinisikan.                        |

Keputusan yang disetujui harus dicatat di dokumen ini dan diterjemahkan menjadi kriteria uji sebelum implementasi.
