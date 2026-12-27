# Migrasi React JEJAK

Acuan: `main` di `c075bb09b1b00d9d0a93906026ae1e775805cdcf`. Skema database, kontrak API, penyimpanan browser dan format cadangan tidak berubah.

## Batas tanggung jawab

`src/app/App.tsx` memasang satu root React 19 dengan StrictMode, penanganan galat, Motion, TanStack Query dan HashRouter. Keempat mode memakai komponen yang sama.

| Lapisan    | Isi                                                                                      | Aturan                                                                  |
| ---------- | ---------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Komponen   | `.tsx`. Markup, teks, isian, status tombol, event                                        | Membaca snapshot lewat selector. Tidak menyalin arsip ke state lokal    |
| Pengendali | `.ts`. Aturan fitur, perintah, snapshot tampilan                                         | Tidak mengimpor `.tsx`. Hanya entry yang boleh                          |
| Model      | `src/model/`. Arsip aktif, riwayat, validasi                                             | `change()` tetap satu checkpoint, satu simpan, satu render              |
| Mesin      | Seret objek, pembalikan halaman, suasana baca, kanvas stiker, bumi, denah, pin dan kartu | Memiliki elemennya sendiri, dipasang `useEffect`, mengembalikan pelepas |

### Satu sumber untuk setiap nilai

| Nilai                                         | Pemilik                                                                   |
| --------------------------------------------- | ------------------------------------------------------------------------- |
| Arsip dan pilihan editor                      | `src/model/session.ts`                                                    |
| Keadaan tampilan setiap panel                 | Store Zustand kecil lewat `signal()` di `src/app/signal.ts`               |
| Isian yang sedang diketik                     | React Hook Form untuk akun, pindah foto dan kunjungan; state lokal lain   |
| Profil akun                                   | TanStack Query, dengan ID sesi di dalam kunci. Dihapus saat sesi berakhir |
| Kuota, status Drive, pemindahan dan paket     | `src/cloud/panel.ts`, dikosongkan `reset()` saat sesi berakhir            |
| Halaman galeri akun                           | Digabung ke arsip oleh adapter akun                                       |
| Posisi pemutar, kamera dan geometri per frame | Mesin Linimasa                                                            |

Dua keputusan sengaja berbeda dari rencana awal:

- Halaman galeri dan kuota tidak dipindahkan ke TanStack Query. Halaman galeri langsung menjadi bagian arsip dan salinan urungkan, sedangkan panel penyimpanan punya alur polling dan konflik sendiri. Cache kedua akan membuat dua sumber untuk nilai yang sama.
- Model masih mengubah arsip di dalam `change()` sesudah menyalinnya ke riwayat. Komponen tidak melihat mutasi itu, karena hanya membaca snapshot yang diterbitkan sesudahnya.

`publish()` memakai `flushSync`. Pengukuran buku, fokus dan dialog membaca DOM tepat sesudah perintah.

## Kode imperatif yang tetap ada

| Modul                                                                              | Yang dimiliki                                                      | Alasan                                           |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------ |
| `editor/drag.js`                                                                   | Posisi sementara dan garis bantu selama seret, ubah ukuran, rotasi | Gerak per pointer tanpa render ulang             |
| `editor/keyboard.ts`                                                               | Isi `contenteditable` selama teks disunting di kertas              | Browser memiliki kursor dan IME                  |
| `reader/reader.js`                                                                 | Transform lembar dan bayangan selama halaman dibalik               | Animasi per frame                                |
| `reader/themes.js`, `garden.js`, `coast.js`, `theme-scenes.js`                     | Isi `#readerScenery` dan penanda suasana pada `body`               | WebGL dan animasi latar                          |
| `stickers/canvas.ts`                                                               | Piksel `#stickerCanvas`                                            | Kanvas                                           |
| `timeline/stage.js`, `globe/`, `plan.js`, `streets.js`, `pins.js`, `tour-cards.js` | Kanvas, pin, posisi kartu, bidang sentuh, geseran playhead         | Satu loop gambar. Isi kartu tetap komponen React |
| `timeline/online/google-map.js`                                                    | Isi `#earthMap`                                                    | SDK Google Maps                                  |
| `storage/account/loader.js`                                                        | `src` gambar privat dan pelepasan Blob URL                         | Antrean media dengan batas memori                |
| `app/dialogs.ts`                                                                   | Buka dan tutup `<dialog>`                                          | Fokus dan Escape bawaan browser                  |

Panel editor dan Linimasa membaca perintah dari atribut `data-*` lewat satu handler React di akar masing-masing. Pin dibuat mesin, jadi kliknya naik ke handler yang sama.

## Matriks migrasi

Jalur relatif terhadap `src/`. Seluruh baris berstatus selesai.

| Fitur                                          | Sumber lama                                         | Tampilan React                                                   | Pengendali                                          | Uji                      |
| ---------------------------------------------- | --------------------------------------------------- | ---------------------------------------------------------------- | --------------------------------------------------- | ------------------------ |
| Kerangka, menu, riwayat URL                    | `views/header`, `ui/menu`                           | `app/App`, `app/navigation`, `views/Header`                      | `ui/render`, `ui/drawers`                           | components, e2e          |
| Status simpan, coba lagi, urungkan             | `ui/toast`, `storage/archive`                       | `views/Header`, `views/Toast`                                    | `storage/archive`, `model/history`                  | storage, components      |
| Masuk, daftar, profil, migrasi sukarela        | `views/account`, `account/main`                     | `views/Account`                                                  | `account/main`, `gate`, `profile`, `migration`      | browser, components      |
| Daftar jurnal dan halaman                      | `journal/sidebar`                                   | `journal/SidebarView`, `views/Journal`, `views/Entry`            | `journal/commands`, `navigation`                    | e2e, browser             |
| Buku dan objek                                 | `editor/book`, `markup`                             | `editor/Pages`                                                   | `editor/book`, `interaction`, `selection`           | e2e, browser             |
| Inspektur, lapisan, gaya, bilah konteks        | `editor/inspector`, `inputs`, `layers`, `toolbar`   | `editor/InspectorView`, `InspectorFields`, `ContextBar`          | `editor/commands`, `actions`, `views`               | e2e, browser             |
| Pemilih huruf                                  | `fonts/picker`                                      | `fonts/FontList`, `FontSelect`                                   | `fonts/picker`                                      | components, browser      |
| Mode baca dan suasana                          | `reader/reader`, `themes`                           | `reader/Reading`, `Sheets`, `ThemePicker`                        | `reader/controls`, `views`                          | e2e, browser             |
| Ruang Tunggu dan arsip bertahap                | `photos/grid`, `archive`                            | `views/Archive`, `photos/Gallery`, `PhotoArt`                    | `photos/archive`, `account/paging`                  | library, measure:gallery |
| Subalbum, sampul, crop                         | `albums/cards`, `list`, `editor`, `cover`           | `albums/FolderCards`, `views/Albums`                             | `albums/queries`, `cards`, `editor`, `cover`        | e2e, library             |
| Penempatan foto                                | `photos/placement`                                  | `photos/PlacementView`                                           | `photos/destination`, `placement`                   | e2e, browser             |
| Impor, pindah, detail, pelepasan               | `photos/import`, `move`, `preview`, `release`       | `photos/PhotoDialogs`                                            | modul foto, `account/media-service`                 | acceptance, components   |
| Studio stiker                                  | `stickers/studio`                                   | `views/Stickers`                                                 | `stickers/studio`, `canvas`                         | e2e, browser             |
| Cadangan, konflik, pemulihan                   | `storage/backup`, `account/backup`                  | `views/Dialogs`                                                  | `storage/backup`, `account/backup`                  | browser, acceptance      |
| Drive, Cloud, paket, kuota, pemindahan, sampah | `cloud/sections`, `panel`                           | `views/Storage`, `cloud/StorageContent`                          | `cloud/panel`, `simulation`                         | acceptance, storage      |
| Bumi, tur, panel, periode                      | `timeline/stage`, `panel`, `events`                 | `views/Timeline`, `timeline/EarthBar`, `EarthPanel`, `TourCards` | `timeline/stage`, `events`, `views`                 | timeline                 |
| Kunjungan dan tempat                           | `timeline/visit-editor`                             | `timeline/VisitDialog`                                           | `timeline/visit-editor`                             | timeline, components     |
| Tinjau impor, metadata foto, rekaman           | `timeline/review`, `record-dialog`, `import-dialog` | `timeline/ReviewContent`                                         | `timeline/review`, `record-dialog`, `import-dialog` | timeline, components     |
| Lapisan peta dan perkiraan rute                | `timeline/online`                                   | `timeline/online/OnlineViews`, `MapSlots`                        | `online/layer`, `directions`, `views`               | timeline                 |
| Build                                          | `scripts/compile.js`                                | -                                                                | `scripts/compile.js`, `web.js`                      | preview, vendor:check    |

## Instalasi dan empat mode

Gunakan Node 22 dan `npm ci --include=dev`. Konfigurasi `.env` tidak berubah. Lihat [panduan konfigurasi](../README.md) dan [panduan PostgreSQL](database.md).

| Cara menjalankan                         | Data                            | Penyajian                                      |
| ---------------------------------------- | ------------------------------- | ---------------------------------------------- |
| `npm run build` lalu buka `preview.html` | IndexedDB lokal                 | Satu berkas, peta luring, simulasi penyimpanan |
| `npm run preview`                        | IndexedDB sesuai origin HTTP    | Vite, peta daring opsional                     |
| `npm run dev`                            | PostgreSQL skema `jejak`        | `/api/archive`, loopback                       |
| `npm run api`                            | PostgreSQL skema `life_archive` | Hapi, `/api/v1`, sesi, media privat, CSP nonce |

## Pengukuran

Median tiga kali, bergantian antara versi acuan dan versi ini di mesin yang sama. Chrome tanpa GPU dan data sintetis, jadi angka absolut hanya berlaku untuk mesin itu.

| Ukuran                                           |         Acuan |         React |
| ------------------------------------------------ | ------------: | ------------: |
| Ukuran `preview.html`, byte                      |    25.885.879 |    25.901.259 |
| Buka `preview.html` sampai siap, ms              |           805 |           846 |
| Jurnal akun siap, ms (1.000 foto)                |         2.290 |         2.311 |
| Galeri terlihat, ms                              |         2.608 |         2.556 |
| Daftar lengkap, ms                               |         2.634 |         2.571 |
| Metadata dan turunan, byte                       |       648.744 |       649.836 |
| Berkas asli yang diambil                         |             0 |             0 |
| Kartu di DOM                                     |            60 |            60 |
| Frame saat menyeret objek, median / p95 ms       |   16,7 / 16,7 |   16,7 / 16,8 |
| Frame saat membalik halaman, median / p95 ms     |   16,7 / 33,4 |   16,7 / 50,0 |
| Memori JS sesudah Linimasa dibuka 1 / 7 kali, MB |   10,4 / 10,9 |   13,9 / 14,7 |
| Node DOM sesudah 1 / 7 kali                      | 2.589 / 2.589 | 1.609 / 1.609 |

Balik halaman diperiksa ulang dengan delapan putaran per versi. Jumlah frame yang terlewat setara: 7–13 di acuan dan 6–14 di versi React.

Tur dan bumi memakai WebGL perangkat lunak saat diuji. Kelancaran di perangkat nyata belum diukur.

## Perbedaan tampilan yang disengaja

Tab Gaya, Edit, Foto, Lapisan dan Stiker pada panel desain sekarang selalu terlihat. Di versi acuan barisnya menyusut menjadi nol ketika isi panel panjang.

## Kembali ke versi sebelumnya

1. Tunggu status Tersimpan, lalu unduh cadangan lengkap.
2. Untuk mode server, simpan juga snapshot PostgreSQL dan media.
3. Bangun commit acuan di folder terpisah dengan `npm ci --include=dev` dan `npm run build`.
4. Ganti `preview.html` di lokasi dan nama yang sama, supaya IndexedDB tetap terbaca.

Format data sama di kedua versi, jadi tidak ada migrasi database yang perlu dibatalkan. Jangan menghapus IndexedDB.

## Batas verifikasi

- Google Drive, Google Maps, Google Cloud Storage dan Midtrans hanya diuji dengan layanan tiruan. Tidak ada koneksi, transaksi atau tagihan sungguhan.
- Safari, Firefox dan ponsel fisik belum diuji.
- Modul `.js` yang tersisa adalah mesin, model murni dan kode server. TypeScript membaca tipenya tetapi tidak memeriksa isinya.
