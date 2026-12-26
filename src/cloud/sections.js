import { decimalBytes } from '../shared/bytes.js';
import { escapeHtml as h } from '../shared/helpers.js';
import { imageSource, mediaRef } from '../shared/media.js';

export const providerNames = {
  google_drive: 'Google Drive',
  gcs: 'JEJAK Cloud',
  server: 'Server JEJAK',
};
const zone = { timeZone: 'Asia/Jakarta' };
export const day = (value) =>
  new Date(value).toLocaleDateString('id-ID', { ...zone, dateStyle: 'long' });
const moment = (value) =>
  new Date(value).toLocaleString('id-ID', { ...zone, dateStyle: 'medium', timeStyle: 'short' }) +
  ' WIB';
const rupiah = (value) => 'Rp' + value.toLocaleString('id-ID');
const files = (n) => n.toLocaleString('id-ID') + ' berkas';

export function button(act, label, { primary, value, disabled } = {}) {
  return (
    '<button type="button" class="btn ' +
    (primary ? 'green' : 'outlined') +
    '" data-act="' +
    act +
    '"' +
    (value == null ? '' : ' data-value="' + h(value) + '"') +
    (disabled ? ' disabled' : '') +
    '>' +
    h(label) +
    '</button>'
  );
}
const actions = (...list) =>
  list.some(Boolean)
    ? '<div class="storage-actions">' + list.filter(Boolean).join('') + '</div>'
    : '';
const p = (text, cls = '') => '<p' + (cls && ' class="' + cls + '"') + '>' + h(text) + '</p>';
const card = (title, badge, body, cls = '') =>
  '<section class="storage-card ' +
  cls +
  '"><header><h3>' +
  h(title) +
  '</h3>' +
  (badge ? '<span class="storage-badge">' + h(badge) + '</span>' : '') +
  '</header>' +
  body +
  '</section>';
const meter = (value, max, label) =>
  '<progress max="' +
  Math.max(1, max) +
  '" value="' +
  Math.min(value, Math.max(1, max)) +
  '" aria-label="' +
  h(label) +
  '"></progress>';

function driveCard({ features, drive, destination, available }, space) {
  if (!features.drive)
    return card(
      'Google Drive',
      'Belum aktif',
      p('Penyimpanan ke Google Drive belum diaktifkan di server ini.'),
    );
  const status = drive?.status;
  const usage = drive?.objects
    ? p(
        'JEJAK menyimpan ' +
          decimalBytes(drive.bytes) +
          ' di Drive ini, ' +
          files(drive.objects) +
          '.',
      )
    : '';
  const linked = drive?.linked_objects
    ? p(files(drive.linked_objects) + ' tertaut dari Drive tanpa disalin.')
    : '';
  if (status === 'active') {
    const room =
      space &&
      (space.limit
        ? 'Ruang akun Google terpakai ' +
          decimalBytes(space.usage) +
          ' dari ' +
          decimalBytes(space.limit) +
          ', termasuk berkas di luar JEJAK.'
        : 'Google tidak memberi batas ruang untuk akun ini.');
    return card(
      'Google Drive',
      destination === 'google_drive' ? 'Tujuan utama' : 'Terhubung',
      p('Akun ' + (drive.account ?? 'Google')) +
        usage +
        linked +
        (room ? p(room) : '') +
        actions(
          destination !== 'google_drive' &&
            button('choose', 'Jadikan tujuan utama', { value: 'google_drive', primary: true }),
          !space && button('space', 'Lihat ruang Drive'),
          button('disconnect', 'Putuskan'),
        ),
    );
  }
  const lost = drive && status !== 'active';
  return card(
    'Google Drive',
    lost ? 'Terputus' : 'Gratis',
    p(
      lost
        ? 'Koneksi ke ' +
            (drive.account ?? 'akun Google') +
            ' terputus. Hubungkan akun yang sama untuk membuka foto lama.'
        : 'Foto baru disimpan di folder JEJAK pada Drive milikmu. Tidak perlu paket berbayar.',
    ) +
      usage +
      linked +
      actions(
        button('connect', lost ? 'Hubungkan ulang' : 'Hubungkan Google Drive', {
          primary: !available.includes('google_drive'),
        }),
      ),
    lost ? 'needs-attention' : '',
  );
}

function cloudCard({ features, cloud, destination }) {
  if (!features.cloud)
    return card(
      'JEJAK Cloud',
      'Belum aktif',
      p('JEJAK Cloud belum diaktifkan di server ini. Paket juga belum dapat dibeli.'),
    );
  const { state, used, cloudBytes, objects, endsAt, graceEndsAt } = cloud;
  if (state === 'active')
    return card(
      'JEJAK Cloud',
      destination === 'gcs' ? 'Tujuan utama' : 'Aktif',
      meter(used, cloudBytes, 'Pemakaian JEJAK Cloud') +
        p(
          decimalBytes(used) +
            ' dari ' +
            decimalBytes(cloudBytes) +
            ', ' +
            files(objects) +
            '. Aktif sampai ' +
            day(cloud.paidUntil ?? endsAt) +
            '.',
        ) +
        (used > cloudBytes
          ? p('Pemakaian melebihi paket. Foto lama tetap dapat dibuka, unggahan baru berhenti.')
          : '') +
        actions(
          destination !== 'gcs' &&
            button('choose', 'Jadikan tujuan utama', { value: 'gcs', primary: true }),
          button('view', 'Kelola paket', { value: 'plan' }),
        ),
      used > cloudBytes ? 'needs-attention' : '',
    );
  const text = {
    none: 'Penyimpanan privat yang dikelola JEJAK. Tidak memerlukan akun Google.',
    grace:
      'Paket berakhir. Foto di Cloud masih dapat dibuka dan diunduh sampai ' +
      (graceEndsAt && day(graceEndsAt)) +
      '. Unggahan baru ke Cloud berhenti.',
    suspended:
      'Masa tenggang berakhir. Foto di Cloud tidak dihapus, tetapi baru dapat dibuka lagi sesudah paket diperpanjang.',
  }[state];
  return card(
    'JEJAK Cloud',
    state === 'none' ? 'Berbayar' : 'Paket berakhir',
    p(text) +
      (objects ? p('Tersimpan ' + decimalBytes(used) + ', ' + files(objects) + '.') : '') +
      actions(
        button('view', state === 'none' ? 'Lihat paket' : 'Perpanjang paket', {
          value: 'plan',
          primary: true,
        }),
      ),
    state === 'none' ? '' : 'needs-attention',
  );
}

export function overviewSection({ overview, space, billing }) {
  const { server, features, destination, available, needs_choice, problems } = overview;
  const soon =
    billing?.renew &&
    overview.cloud.state === 'active' &&
    new Date(overview.cloud.paidUntil) - Date.now() < 7 * 86400000;
  return (
    (needs_choice
      ? p(
          destination && !available.includes(destination)
            ? 'Tujuan utama, ' +
                providerNames[destination] +
                ', sedang tidak dapat menerima foto baru. Pilih tujuan lain atau pulihkan yang ini. JEJAK tidak memindahkannya sendiri.'
            : 'Pilih tempat menyimpan foto baru. Pilihan ini dapat diubah kapan saja.',
          'storage-note',
        )
      : '') +
    (soon
      ? p(
          'Paket berakhir pada ' + day(overview.cloud.paidUntil) + '. Perpanjang di bagian Paket.',
          'storage-note',
        )
      : '') +
    (problems
      ? p(
          files(problems) + ' di Drive berubah atau tidak ditemukan. Buka fotonya untuk memeriksa.',
          'storage-note',
        )
      : '') +
    '<div class="storage-cards">' +
    driveCard(overview, space) +
    cloudCard(overview) +
    '</div>' +
    (server.objects || features.server_uploads
      ? card(
          'Server JEJAK',
          destination === 'server' ? 'Tujuan utama' : 'Foto lama',
          p(decimalBytes(server.bytes) + ', ' + files(server.objects) + ' tersimpan di server.') +
            actions(
              features.server_uploads &&
                destination !== 'server' &&
                button('choose', 'Jadikan tujuan utama', { value: 'server' }),
            ),
        )
      : '') +
    '<details class="storage-privacy"><summary>Privasi dan data yang disimpan</summary><ul>' +
    [
      'Foto melewati server JEJAK saat diunggah dan dibuka supaya kepemilikannya selalu diperiksa. Dari Google Drive, server membacanya tanpa menyimpan salinan.',
      'JEJAK menyimpan nama foto, tanggal, ukuran, sidik jari berkas, dan ID berkas Drive. Alamat akun Google ditampilkan tersamar.',
      'Izin Drive hanya mencakup berkas yang dibuat JEJAK atau yang kamu pilih sendiri. Token koneksi disimpan terenkripsi dan dihapus saat diputuskan.',
      'Izin di sisi Google dapat dicabut kapan saja di myaccount.google.com/permissions.',
      'Google Drive bukan cadangan otomatis. Unduh cadangan JEJAK secara berkala.',
    ]
      .map((text) => '<li>' + h(text) + '</li>')
      .join('') +
    '</ul></details>'
  );
}

const orderStatus = {
  creating: 'Sedang dibuat',
  pending: 'Menunggu pembayaran',
  challenge: 'Sedang ditinjau',
  paid: 'Berhasil',
  denied: 'Ditolak',
  cancelled: 'Dibatalkan',
  expired: 'Kedaluwarsa',
  failed: 'Gagal',
  refunded: 'Dana dikembalikan',
  partially_refunded: 'Dikembalikan sebagian',
  chargeback: 'Ditarik kembali',
};
const unpaid = ['creating', 'pending', 'challenge', 'denied'];

function quoteCard({ quote, billing }) {
  const { plan, kind, starts_at, ends_at, bonus_ms, over_bytes } = quote;
  const bonus = Math.round(bonus_ms / 86400000);
  const lines = {
    new: 'Paket mulai begitu pembayaran dikonfirmasi.',
    renewal: 'Satu bulan ditambahkan setelah periode yang sudah dibayar.',
    upgrade:
      'Kapasitas baru berlaku begitu pembayaran dikonfirmasi. Sisa nilai paket lama diubah menjadi tambahan ' +
      bonus +
      ' hari.',
    downgrade: 'Paket sekarang tetap berlaku sampai habis. Paket ini mulai sesudahnya.',
  };
  return card(
    'Ringkasan ' + plan.name,
    rupiah(plan.price_idr),
    '<dl class="storage-facts"><dt>Kapasitas</dt><dd>' +
      h(decimalBytes(plan.cloud_bytes)) +
      '</dd><dt>Mulai</dt><dd>' +
      h(day(starts_at)) +
      '</dd><dt>Berakhir</dt><dd>' +
      h(day(ends_at)) +
      '</dd><dt>Dibayar sekarang</dt><dd>' +
      h(rupiah(plan.price_idr)) +
      '</dd></dl>' +
      p(lines[kind]) +
      p(
        'Berlaku satu bulan kalender dan tidak ada tagihan otomatis. Perpanjangan selalu kamu bayar sendiri.',
      ) +
      (over_bytes
        ? p(
            'Pemakaianmu ' +
              decimalBytes(over_bytes) +
              ' di atas kapasitas paket ini. Foto lama tidak dihapus, tetapi unggahan ke Cloud berhenti sampai pemakaian turun.',
            'storage-note',
          )
        : '') +
      p(
        'Sesudah paket berakhir, foto di Cloud masih dapat dibuka dan diunduh selama ' +
          billing.grace_days +
          ' hari.',
      ) +
      actions(
        button('pay', 'Lanjut ke pembayaran', { value: plan.code, primary: true }),
        kind === 'downgrade' &&
          button('next', 'Pilih saat perpanjangan nanti', { value: plan.code }),
        button('unquote', 'Kembali'),
      ),
    'storage-quote',
  );
}

export function planSection({ overview, billing, quote }) {
  if (quote) return quoteCard({ quote, billing });
  const { rights, plans, orders, upcoming, enabled, environment, renew, next_plan } = billing;
  const waiting = orders.filter((order) => unpaid.includes(order.status) && order.redirect_url);
  const name = (code) => plans.find((plan) => plan.code === code)?.name ?? code;
  const current = rights.state === 'active' ? rights.plan : 'personal';
  return (
    (enabled
      ? environment === 'sandbox'
        ? p('Mode uji pembayaran. Tidak ada uang sungguhan yang berpindah.', 'storage-note')
        : ''
      : p(
          overview.features.cloud
            ? 'Pembayaran belum diaktifkan di server ini.'
            : 'Paket belum dapat dibeli karena JEJAK Cloud belum siap.',
          'storage-note',
        )) +
    waiting
      .map((order) =>
        card(
          'Pembayaran ' + order.plan_name,
          orderStatus[order.status],
          p(
            rupiah(order.amount_idr) +
              (order.expires_at ? ', bayar sebelum ' + moment(order.expires_at) + '.' : '.') +
              ' Paket aktif sesudah pembayaran dikonfirmasi, bukan saat kembali dari halaman bayar.',
          ) +
            actions(
              button('resume', 'Lanjutkan membayar', { value: order.redirect_url, primary: true }),
              button('refresh', 'Periksa status', { value: order.order_id }),
              button('cancel-order', 'Batalkan', { value: order.order_id }),
            ),
          'needs-attention',
        ),
      )
      .join('') +
    '<div class="storage-plans">' +
    plans
      .map((plan) => {
        const mine = plan.code === current;
        const label = mine ? 'Perpanjang' : 'Pilih ' + plan.name;
        return card(
          plan.name,
          mine ? 'Paketmu' : '',
          '<strong class="storage-price">' +
            h(plan.price_idr ? rupiah(plan.price_idr) : 'Gratis') +
            '</strong>' +
            p(
              plan.price_idr
                ? 'per bulan · ' + decimalBytes(plan.cloud_bytes) + ' JEJAK Cloud'
                : 'Memakai Google Drive milikmu',
            ) +
            actions(
              plan.price_idr > 0 &&
                button('quote', label, { value: plan.code, primary: mine, disabled: !enabled }),
            ),
        );
      })
      .join('') +
    '</div>' +
    p(
      'Semua paket memiliki fitur jurnal, album, dan Linimasa yang sama. Jumlahnya tidak dibatasi.',
    ) +
    (rights.state === 'active'
      ? card(
          'Langganan',
          renew ? 'Diingatkan' : 'Tidak dilanjutkan',
          p(
            name(rights.plan) +
              ' aktif sampai ' +
              day(rights.endsAt) +
              '.' +
              upcoming
                .map((next) => ' ' + next.plan_name + ' mulai ' + day(next.starts_at) + '.')
                .join('') +
              (next_plan ? ' Perpanjangan berikutnya memakai ' + name(next_plan) + '.' : ''),
          ) +
            p(
              renew
                ? 'JEJAK menampilkan pengingat tujuh hari sebelum paket berakhir.'
                : 'Paket berhenti pada tanggal itu tanpa pengingat. Foto tidak dihapus otomatis.',
            ) +
            actions(
              next_plan &&
                enabled &&
                button('quote', 'Perpanjang dengan ' + name(next_plan), { value: next_plan }),
              button('renew', renew ? 'Hentikan perpanjangan' : 'Ingatkan lagi', {
                value: renew ? '' : 'on',
              }),
            ),
        )
      : '') +
    '<h3>Riwayat pembayaran</h3>' +
    (orders.length
      ? '<ul class="storage-list">' +
        orders
          .map(
            (order) =>
              '<li><div><strong>' +
              h(order.plan_name + ' · ' + rupiah(order.amount_idr)) +
              '</strong><small>' +
              h(
                (orderStatus[order.status] ?? order.status) +
                  ' · ' +
                  moment(order.paid_at ?? order.created_at) +
                  (order.refunded_idr ? ' · kembali ' + rupiah(order.refunded_idr) : ''),
              ) +
              '</small></div></li>',
          )
          .join('') +
        '</ul>'
      : p('Belum ada pembayaran.'))
  );
}

const jobStatus = {
  running: 'Berjalan',
  paused: 'Dijeda',
  cancelled: 'Dihentikan',
  done: 'Selesai',
};

function jobCard(job) {
  const { id, status, total, done, failed, waiting, old_copies, problems } = job;
  const label = status === 'done' && failed ? 'Selesai sebagian' : jobStatus[status];
  return card(
    'Pemindahan ' + moment(job.created_at),
    label,
    meter(done, total, 'Kemajuan pemindahan') +
      p(
        done +
          ' dari ' +
          total +
          ' foto pindah (' +
          decimalBytes(job.done_bytes) +
          ').' +
          (failed ? ' ' + failed + ' gagal dan tetap di Drive.' : '') +
          (status === 'running' && waiting ? ' Sisanya diproses di latar belakang.' : ''),
      ) +
      (problems.length
        ? '<ul class="problem-list">' +
          problems
            .map(
              (item) =>
                '<li><strong>' +
                h(item.name ?? 'Foto yang sudah dilepas') +
                '</strong><small>' +
                h(item.message) +
                '</small></li>',
            )
            .join('') +
          '</ul>'
        : '') +
      actions(
        status === 'running' && button('job', 'Jeda', { value: id + '/pause' }),
        status === 'paused' && button('job', 'Lanjutkan', { value: id + '/resume', primary: true }),
        ['running', 'paused'].includes(status) &&
          button('job', 'Hentikan', { value: id + '/cancel' }),
        failed > 0 &&
          !['running', 'paused'].includes(status) &&
          button('job', 'Coba lagi yang gagal', { value: id + '/retry', primary: true }),
        !['running', 'paused'].includes(status) &&
          old_copies > 0 &&
          done > 0 &&
          button('restore-job', 'Kembalikan ke Drive', { value: id }),
        !['running', 'paused'].includes(status) &&
          old_copies > 0 &&
          button('trash-sources', 'Buang salinan lama di Drive', { value: id }),
      ),
    problems.length ? 'needs-attention' : '',
  );
}

export function moveSection({ overview, jobs, preview, albums, scope, selected }) {
  const { features, drive, cloud } = overview;
  const active = jobs.some((job) => ['running', 'paused'].includes(job.status));
  const options = [
    ...(selected?.length ? [['selected', selected.length + ' foto yang dipilih']] : []),
    ['all', 'Semua foto di Google Drive'],
    ...albums.map((album) => ['album:' + album.id, 'Album ' + album.name]),
  ];
  const summary =
    preview &&
    (preview.items
      ? p(
          preview.items +
            ' foto, ' +
            decimalBytes(preview.bytes) +
            ' termasuk versi kecilnya. Ruang Cloud tersisa ' +
            decimalBytes(preview.available) +
            '.' +
            (preview.linked
              ? ' ' + preview.linked + ' di antaranya berkas tertaut, aslinya tetap di Drive.'
              : ''),
        ) +
        p(
          'Letak foto di jurnal, potongan, stiker, dan sampul tidak berubah. Berkas di Drive tidak dihapus.',
        ) +
        (preview.fits
          ? ''
          : p(
              preview.allowed
                ? 'Ruang Cloud tidak cukup. Pilih lebih sedikit foto atau paket yang lebih besar.'
                : 'Pemindahan memerlukan paket Plus atau Premium yang aktif.',
              'storage-note',
            )) +
        actions(
          button('start-job', 'Mulai pindahkan', { primary: true, disabled: !preview.fits }),
          !preview.fits && button('view', 'Lihat paket', { value: 'plan' }),
        )
      : p('Tidak ada foto di Drive pada pilihan ini.'));
  const ready = features.cloud && drive?.status === 'active';
  return (
    card(
      'Pindahkan dari Drive ke JEJAK Cloud',
      '',
      ready
        ? '<label class="field">Yang dipindahkan<select data-act="scope">' +
            options
              .map(
                ([value, label]) =>
                  '<option value="' +
                  h(value) +
                  '"' +
                  (value === scope ? ' selected' : '') +
                  '>' +
                  h(label) +
                  '</option>',
              )
              .join('') +
            '</select></label>' +
            (summary || '') +
            (preview ? '' : actions(button('preview-job', 'Hitung dahulu', { disabled: active }))) +
            (active
              ? p('Selesaikan atau hentikan pemindahan yang berjalan sebelum memulai lagi.')
              : '')
        : p(
            !features.cloud
              ? 'JEJAK Cloud belum diaktifkan di server ini.'
              : cloud.objects && !drive
                ? 'Belum ada Google Drive yang terhubung, jadi tidak ada foto untuk dipindahkan.'
                : 'Hubungkan Google Drive yang menyimpan foto lama lebih dahulu.',
          ),
    ) + jobs.map(jobCard).join('')
  );
}

function fileRow(file, trashed) {
  return (
    '<li>' +
    (file.thumbnail_asset_id
      ? '<img ' + imageSource(mediaRef(file.thumbnail_asset_id)) + ' alt="">'
      : '<span class="storage-thumb" aria-hidden="true"></span>') +
    '<div><strong>' +
    h(file.name ?? 'Stiker, sampul, atau unggahan yang belum dipakai') +
    '</strong><small>' +
    h(
      (providerNames[file.provider] ?? providerNames.server) +
        ' · ' +
        decimalBytes(file.bytes) +
        (trashed ? ' · di sampah sejak ' + day(file.trashed_at) : ''),
    ) +
    '</small></div>' +
    actions(
      trashed && button('restore-file', 'Pulihkan', { value: file.id }),
      !trashed &&
        file.returnable &&
        button('return-file', 'Kembalikan ke arsip', { value: file.id }),
      !trashed && button('trash-file', 'Ke sampah', { value: file.id }),
    ) +
    '</li>'
  );
}

export function filesSection({ overview, unused, trashed }) {
  const list = (rows, trash, none) =>
    rows.length
      ? '<ul class="storage-list">' + rows.map((file) => fileRow(file, trash)).join('') + '</ul>'
      : p(none);
  return (
    '<h3>Tidak dipakai di arsip</h3>' +
    p('Berkas ini sudah dilepas dari arsip, tetapi masih memakai ruang.') +
    list(unused, false, 'Tidak ada berkas yang menganggur.') +
    '<h3>Sampah</h3>' +
    p(
      'Berkas Cloud dan server dihapus permanen sesudah ' +
        overview.trash.days +
        ' hari. Sampah Google Drive mengikuti jadwal Google.',
    ) +
    list(trashed, true, 'Sampah kosong.')
  );
}
