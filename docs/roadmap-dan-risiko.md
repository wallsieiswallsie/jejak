# Roadmap usulan dan risiko

Roadmap ini adalah urutan kerja yang diusulkan, bukan komitmen tanggal atau daftar fitur yang sudah disetujui. Prioritas akhir mengikuti keputusan terbuka di [PRD](PRD.md).

## Tahapan

| Tahap                  | Hasil yang diharapkan                                                                                                 | Status                                                          |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| Dasar produk           | Jurnal, editor, arsip foto, album bertingkat, linimasa, stiker, mode baca, cadangan manual, dan HTML mandiri.         | Sudah ada di source; tetap memerlukan pemeriksaan rilis.        |
| Pematangan rilis lokal | Jalankan matriks browser dan pemulihan; tambah fixture cadangan sintetis lintas versi; perbaiki temuan yang terbukti. | Usulan berikutnya.                                              |
| Ketahanan arsip        | Ukur kapasitas praktis per browser, desain pesan kuota, dan tetapkan kebijakan versi cadangan/migrasi.                | Perlu data pengukuran dan keputusan produk.                     |
| Penyimpanan akun       | Google Drive pribadi, JEJAK Cloud, langganan dan pemindahan media.                                                    | Kode dan tes tiruan selesai. Menunggu uji sandbox dan langsung. |
| Perluasan distribusi   | Evaluasi format berbagi lain atau sinkronisasi hanya setelah kebutuhan, privasi, dan model konflik disepakati.        | Penjajakan, di luar rilis inti.                                 |

## Backlog prioritas awal

| Prioritas usulan | Pekerjaan                                                                | Syarat selesai                                                               |
| ---------------- | ------------------------------------------------------------------------ | ---------------------------------------------------------------------------- |
| P0               | Uji pemulihan versi 2/3 dengan fixture sintetis melalui alur browser.    | Arsip hasil pemulihan bertahan setelah muat ulang dan ekspor ulang.          |
| P0               | Uji kegagalan baca/simpan IndexedDB dan pencegahan kehilangan data.      | Status dan tindakan penyelamatan jelas pada setiap keadaan gagal.            |
| P0               | Audit navigasi keyboard, fokus dialog, dan kontrol layar sempit.         | Alur inti pada rencana pengujian dapat diselesaikan.                         |
| P1               | Ukur waktu impor dan ukuran arsip pada kumpulan foto sintetis.           | Batas praktis dan perangkat acuan terdokumentasi.                            |
| P1               | Tentukan aturan penghapusan aset yang masih dipakai halaman atau sampul. | Aturan disetujui, dijelaskan pada PRD, dan diuji.                            |
| P2               | Evaluasi kebutuhan ekspor tambahan.                                      | Format, tujuan pengguna, dan risiko privasi dijelaskan sebelum implementasi. |

## Risiko dan penanganan

| Risiko                                                           | Dampak                                                   | Penanganan saat ini / langkah berikutnya                                                          |
| ---------------------------------------------------------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Penyimpanan browser dibersihkan, dibatasi, atau kehabisan ruang  | Arsip lokal dapat hilang atau perubahan tidak tersimpan. | Status simpan dan cadangan manual sudah ada; uji kegagalan dan tetapkan panduan kapasitas.        |
| Pemulihan mengganti arsip tujuan                                 | Data tujuan dapat tertimpa.                              | Dialog ringkasan dan opsi unduh arsip saat ini sudah ada; uji pemulihan end-to-end.               |
| JSON cadangan mengandung foto dan cerita pribadi                 | Kebocoran bila berkas dibagikan sembarangan.             | Jangan masukkan ke repositori/paket; jelaskan bahwa JSON adalah salinan penuh arsip.              |
| Drive terputus, penuh, atau berkas diubah dari luar              | Sebagian foto tidak terbuka.                             | Status dibedakan, letak foto dipertahankan, dan tersedia hubungkan atau tautkan ulang.            |
| Biaya Cloud, egress dan transaksi melebihi harga paket           | Layanan merugi.                                          | Belum diukur. Ikuti [cara estimasi](penyimpanan.md#memperkirakan-biaya) sebelum menetapkan harga. |
| Perubahan skema memutus cadangan lama                            | Pengguna tidak dapat memindahkan arsip.                  | Pertahankan versi 2/3; tambahkan migrasi dan fixture sebelum perubahan skema.                     |
| Perilaku browser berbeda untuk file lokal, IndexedDB, atau cetak | Pengalaman antarperangkat tidak konsisten.               | Pakai server lokal untuk uji persistensi dan jalankan matriks browser yang disepakati.            |

Keputusan tentang browser minimum, kapasitas, penghapusan, versi cadangan, dan format ekspor dicatat di [PRD](PRD.md) sebelum pekerjaan terkait dimulai.
