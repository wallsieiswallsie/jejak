import { Children, useLayoutEffect, useRef, type ReactNode } from 'react';
import { decimalBytes } from '../shared/bytes.js';
import { mediaRef } from '../shared/media.js';
import { MediaImage } from '../photos/PhotoArt.tsx';
import { providerNames, day } from './sections.js';
import { changeScope, runStorage, type StorageAction, storageUi, useRemote } from './panel.ts';
import type { Billing, FileRow, Job, Overview, Quote, View } from './types.ts';
const zone = { timeZone: 'Asia/Jakarta' };
const moment = (value: string) =>
  new Date(value).toLocaleString('id-ID', { ...zone, dateStyle: 'medium', timeStyle: 'short' }) +
  ' WIB';
const rupiah = (value: number) => 'Rp' + value.toLocaleString('id-ID');
const files = (n: number) => n.toLocaleString('id-ID') + ' berkas';
function button(
  act: StorageAction,
  label: string,
  { primary, value, disabled }: { primary?: boolean; value?: string; disabled?: boolean } = {},
) {
  return (
    <button
      key={act + ':' + (value ?? '')}
      type="button"
      className={'btn ' + (primary ? 'green' : 'outlined')}
      autoFocus={act === 'unconfirm'}
      onClick={() => runStorage(act, value)}
      data-act={act}
      data-value={value}
      disabled={disabled}
    >
      {label}
    </button>
  );
}
const stack = (...nodes: ReactNode[]) => <>{Children.toArray(nodes)}</>;
const actions = (...nodes: ReactNode[]) =>
  nodes.some(Boolean) ? <div className="storage-actions">{stack(...nodes)}</div> : null;
const p = (text: string, cls?: string) => <p className={cls}>{text}</p>;
const card = (title: string, badge: string, body: ReactNode, cls = '') => (
  <section className={'storage-card ' + cls}>
    <header>
      <h3>{title}</h3>
      {badge && <span className="storage-badge">{badge}</span>}
    </header>
    {body}
  </section>
);
const meter = (value: number, max: number, label: string) => (
  <progress max={Math.max(1, max)} value={Math.min(value, Math.max(1, max))} aria-label={label} />
);
function driveCard({ features, drive, destination, available }: Overview, space: View['space']) {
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
      stack(
        p('Akun ' + (drive?.account ?? 'Google')),
        usage,
        linked,
        room ? p(room) : '',
        actions(
          destination !== 'google_drive' &&
            button('choose', 'Jadikan tujuan utama', { value: 'google_drive', primary: true }),
          !space && button('space', 'Lihat ruang Drive'),
          button('disconnect', 'Putuskan'),
        ),
      ),
    );
  }
  const lost = drive && status !== 'active';
  return card(
    'Google Drive',
    lost ? 'Terputus' : 'Gratis',
    stack(
      p(
        lost
          ? 'Koneksi ke ' +
              (drive?.account ?? 'akun Google') +
              ' terputus. Hubungkan akun yang sama untuk membuka foto lama.'
          : 'Foto baru disimpan di folder JEJAK pada Drive milikmu. Tidak perlu paket berbayar.',
      ),
      usage,
      linked,
      actions(
        button('connect', lost ? 'Hubungkan ulang' : 'Hubungkan Google Drive', {
          primary: !available.includes('google_drive'),
        }),
      ),
    ),
    lost ? 'needs-attention' : '',
  );
}

function cloudCard({ features, cloud, destination }: Overview) {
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
      stack(
        meter(used, cloudBytes, 'Pemakaian JEJAK Cloud'),
        p(
          decimalBytes(used) +
            ' dari ' +
            decimalBytes(cloudBytes) +
            ', ' +
            files(objects) +
            '. Aktif sampai ' +
            day(cloud.paidUntil ?? endsAt) +
            '.',
        ),
        used > cloudBytes
          ? p('Pemakaian melebihi paket. Foto lama tetap dapat dibuka, unggahan baru berhenti.')
          : '',
        actions(
          destination !== 'gcs' &&
            button('choose', 'Jadikan tujuan utama', { value: 'gcs', primary: true }),
          button('view', 'Kelola paket', { value: 'plan' }),
        ),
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
    stack(
      p(text),
      objects ? p('Tersimpan ' + decimalBytes(used) + ', ' + files(objects) + '.') : '',
      actions(
        button('view', state === 'none' ? 'Lihat paket' : 'Perpanjang paket', {
          value: 'plan',
          primary: true,
        }),
      ),
    ),
    state === 'none' ? '' : 'needs-attention',
  );
}

function overviewSection({ overview, space, billing }: View) {
  const { server, features, destination, available, needs_choice, problems } = overview;
  const soon =
    billing?.renew &&
    overview.cloud.state === 'active' &&
    new Date(overview.cloud.paidUntil).getTime() - Date.now() < 7 * 86400000;
  return stack(
    needs_choice
      ? p(
          destination && !available.includes(destination)
            ? 'Tujuan utama, ' +
                providerNames[destination] +
                ', sedang tidak dapat menerima foto baru. Pilih tujuan lain atau pulihkan yang ini. JEJAK tidak memindahkannya sendiri.'
            : 'Pilih tempat menyimpan foto baru. Pilihan ini dapat diubah kapan saja.',
          'storage-note',
        )
      : '',
    soon
      ? p(
          'Paket berakhir pada ' + day(overview.cloud.paidUntil) + '. Perpanjang di bagian Paket.',
          'storage-note',
        )
      : '',
    problems
      ? p(
          files(problems) + ' di Drive berubah atau tidak ditemukan. Buka fotonya untuk memeriksa.',
          'storage-note',
        )
      : '',
    <div className="storage-cards">
      {driveCard(overview, space)}
      {cloudCard(overview)}
    </div>,
    server.objects || features.server_uploads
      ? card(
          'Server JEJAK',
          destination === 'server' ? 'Tujuan utama' : 'Foto lama',
          stack(
            p(decimalBytes(server.bytes) + ', ' + files(server.objects) + ' tersimpan di server.'),
            actions(
              features.server_uploads &&
                destination !== 'server' &&
                button('choose', 'Jadikan tujuan utama', { value: 'server' }),
            ),
          ),
        )
      : '',
    <details className="storage-privacy">
      <summary>Privasi dan data yang disimpan</summary>
      <ul>
        {[
          'Foto melewati server JEJAK saat diunggah dan dibuka supaya kepemilikannya selalu diperiksa. Dari Google Drive, server membacanya tanpa menyimpan salinan.',
          'JEJAK menyimpan nama foto, tanggal, ukuran, sidik jari berkas, dan ID berkas Drive. Alamat akun Google ditampilkan tersamar.',
          'Izin Drive hanya mencakup berkas yang dibuat JEJAK atau yang kamu pilih sendiri. Token koneksi disimpan terenkripsi dan dihapus saat diputuskan.',
          'Izin di sisi Google dapat dicabut kapan saja di myaccount.google.com/permissions.',
          'Google Drive bukan cadangan otomatis. Unduh cadangan JEJAK secara berkala.',
        ].map((text) => (
          <li key={text}>{text}</li>
        ))}
      </ul>
    </details>,
  );
}

const orderStatus: Record<string, string> = {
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

function quoteCard({ quote, billing }: { quote: Quote; billing: Billing }) {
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
    stack(
      <dl className="storage-facts">
        <dt>Kapasitas</dt>
        <dd>{decimalBytes(plan.cloud_bytes)}</dd>
        <dt>Mulai</dt>
        <dd>{day(starts_at)}</dd>
        <dt>Berakhir</dt>
        <dd>{day(ends_at)}</dd>
        <dt>Dibayar sekarang</dt>
        <dd>{rupiah(plan.price_idr)}</dd>
      </dl>,
      p(lines[kind]),
      p(
        'Berlaku satu bulan kalender dan tidak ada tagihan otomatis. Perpanjangan selalu kamu bayar sendiri.',
      ),
      over_bytes
        ? p(
            'Pemakaianmu ' +
              decimalBytes(over_bytes) +
              ' di atas kapasitas paket ini. Foto lama tidak dihapus, tetapi unggahan ke Cloud berhenti sampai pemakaian turun.',
            'storage-note',
          )
        : '',
      p(
        'Sesudah paket berakhir, foto di Cloud masih dapat dibuka dan diunduh selama ' +
          billing.grace_days +
          ' hari.',
      ),
      actions(
        button('pay', 'Lanjut ke pembayaran', { value: plan.code, primary: true }),
        kind === 'downgrade' &&
          button('next', 'Pilih saat perpanjangan nanti', { value: plan.code }),
        button('unquote', 'Kembali'),
      ),
    ),
    'storage-quote',
  );
}

function planSection({ overview, billing, quote }: View) {
  if (!billing) return null;
  if (quote) return quoteCard({ quote, billing });
  const { rights, plans, orders, upcoming, enabled, environment, renew, next_plan } = billing;
  const waiting = orders.filter((order) => unpaid.includes(order.status) && order.redirect_url);
  const name = (code: string) => plans.find((plan) => plan.code === code)?.name ?? code;
  const current = rights.state === 'active' ? rights.plan : 'personal';
  return stack(
    enabled
      ? environment === 'sandbox'
        ? p('Mode uji pembayaran. Tidak ada uang sungguhan yang berpindah.', 'storage-note')
        : ''
      : p(
          overview.features.cloud
            ? 'Pembayaran belum diaktifkan di server ini.'
            : 'Paket belum dapat dibeli karena JEJAK Cloud belum siap.',
          'storage-note',
        ),
    waiting.map((order) =>
      card(
        'Pembayaran ' + order.plan_name,
        orderStatus[order.status],
        stack(
          p(
            rupiah(order.amount_idr) +
              (order.expires_at ? ', bayar sebelum ' + moment(order.expires_at) + '.' : '.') +
              ' Paket aktif sesudah pembayaran dikonfirmasi, bukan saat kembali dari halaman bayar.',
          ),
          actions(
            button('resume', 'Lanjutkan membayar', { value: order.redirect_url, primary: true }),
            button('refresh', 'Periksa status', { value: order.order_id }),
            button('cancel-order', 'Batalkan', { value: order.order_id }),
          ),
        ),
        'needs-attention',
      ),
    ),
    <div className="storage-plans">
      {stack(
        plans.map((plan) => {
          const mine = plan.code === current;
          const label = mine ? 'Perpanjang' : 'Pilih ' + plan.name;
          return card(
            plan.name,
            mine ? 'Paketmu' : '',
            stack(
              <strong className="storage-price">
                {plan.price_idr ? rupiah(plan.price_idr) : 'Gratis'}
              </strong>,
              p(
                plan.price_idr
                  ? 'per bulan · ' + decimalBytes(plan.cloud_bytes) + ' JEJAK Cloud'
                  : 'Memakai Google Drive milikmu',
              ),
              actions(
                plan.price_idr > 0 &&
                  button('quote', label, { value: plan.code, primary: mine, disabled: !enabled }),
              ),
            ),
          );
        }),
      )}
    </div>,
    p(
      'Semua paket memiliki fitur jurnal, album, dan Linimasa yang sama. Jumlahnya tidak dibatasi.',
    ),
    rights.state === 'active'
      ? card(
          'Langganan',
          renew ? 'Diingatkan' : 'Tidak dilanjutkan',
          stack(
            p(
              name(rights.plan) +
                ' aktif sampai ' +
                day(rights.endsAt) +
                '.' +
                upcoming
                  .map((next) => ' ' + next.plan_name + ' mulai ' + day(next.starts_at) + '.')
                  .join('') +
                (next_plan ? ' Perpanjangan berikutnya memakai ' + name(next_plan) + '.' : ''),
            ),
            p(
              renew
                ? 'JEJAK menampilkan pengingat tujuh hari sebelum paket berakhir.'
                : 'Paket berhenti pada tanggal itu tanpa pengingat. Foto tidak dihapus otomatis.',
            ),
            actions(
              next_plan &&
                enabled &&
                button('quote', 'Perpanjang dengan ' + name(next_plan), { value: next_plan }),
              button('renew', renew ? 'Hentikan perpanjangan' : 'Ingatkan lagi', {
                value: renew ? '' : 'on',
              }),
            ),
          ),
        )
      : '',
    <h3>Riwayat pembayaran</h3>,
    orders.length ? (
      <ul className="storage-list">
        {orders.map((order) => (
          <li key={order.order_id}>
            <div>
              <strong>
                {order.plan_name} · {rupiah(order.amount_idr)}
              </strong>
              <small>
                {orderStatus[order.status] ?? order.status} ·{' '}
                {moment(order.paid_at ?? order.created_at)}
                {order.refunded_idr ? ' · kembali ' + rupiah(order.refunded_idr) : ''}
              </small>
            </div>
          </li>
        ))}
      </ul>
    ) : (
      p('Belum ada pembayaran.')
    ),
  );
}

const jobStatus = {
  running: 'Berjalan',
  paused: 'Dijeda',
  cancelled: 'Dihentikan',
  done: 'Selesai',
};

function jobCard(job: Job) {
  const { id, status, total, done, failed, waiting, old_copies, problems } = job;
  const label = status === 'done' && failed ? 'Selesai sebagian' : jobStatus[status];
  return card(
    'Pemindahan ' + moment(job.created_at),
    label,
    stack(
      meter(done, total, 'Kemajuan pemindahan'),
      p(
        done +
          ' dari ' +
          total +
          ' foto pindah (' +
          decimalBytes(job.done_bytes) +
          ').' +
          (failed ? ' ' + failed + ' gagal dan tetap di Drive.' : '') +
          (status === 'running' && waiting ? ' Sisanya diproses di latar belakang.' : ''),
      ),
      problems.length ? (
        <ul className="problem-list">
          {problems.map((item, i) => (
            <li key={i}>
              <strong>{item.name ?? 'Foto yang sudah dilepas'}</strong>
              <small>{item.message}</small>
            </li>
          ))}
        </ul>
      ) : (
        ''
      ),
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
    ),
    problems.length ? 'needs-attention' : '',
  );
}

function moveSection({ overview, jobs, preview, albums, scope, selected }: View) {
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
      ? stack(
          p(
            preview.items +
              ' foto, ' +
              decimalBytes(preview.bytes) +
              ' termasuk versi kecilnya. Ruang Cloud tersisa ' +
              decimalBytes(preview.available) +
              '.' +
              (preview.linked
                ? ' ' + preview.linked + ' di antaranya berkas tertaut, aslinya tetap di Drive.'
                : ''),
          ),
          p(
            'Letak foto di jurnal, potongan, stiker, dan sampul tidak berubah. Berkas di Drive tidak dihapus.',
          ),
          preview.fits
            ? ''
            : p(
                preview.allowed
                  ? 'Ruang Cloud tidak cukup. Pilih lebih sedikit foto atau paket yang lebih besar.'
                  : 'Pemindahan memerlukan paket Plus atau Premium yang aktif.',
                'storage-note',
              ),
          actions(
            button('start-job', 'Mulai pindahkan', { primary: true, disabled: !preview.fits }),
            !preview.fits && button('view', 'Lihat paket', { value: 'plan' }),
          ),
        )
      : p('Tidak ada foto di Drive pada pilihan ini.'));
  const ready = features.cloud && drive?.status === 'active';
  return stack(
    card(
      'Pindahkan dari Drive ke JEJAK Cloud',
      '',
      ready
        ? stack(
            <label className="field">
              Yang dipindahkan
              <select
                data-act="scope"
                value={scope}
                onChange={(e) => changeScope(e.currentTarget.value)}
              >
                {options.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>,
            summary || '',
            preview ? '' : actions(button('preview-job', 'Hitung dahulu', { disabled: active })),
            active
              ? p('Selesaikan atau hentikan pemindahan yang berjalan sebelum memulai lagi.')
              : '',
          )
        : p(
            !features.cloud
              ? 'JEJAK Cloud belum diaktifkan di server ini.'
              : cloud.objects && !drive
                ? 'Belum ada Google Drive yang terhubung, jadi tidak ada foto untuk dipindahkan.'
                : 'Hubungkan Google Drive yang menyimpan foto lama lebih dahulu.',
          ),
    ),
    jobs.map(jobCard),
  );
}
function fileRow(file: FileRow, trashed: boolean) {
  return (
    <li key={file.id}>
      {file.thumbnail_asset_id ? (
        <MediaImage source={mediaRef(file.thumbnail_asset_id)} name="" />
      ) : (
        <span className="storage-thumb" aria-hidden="true" />
      )}
      <div>
        <strong>{file.name ?? 'Stiker, sampul, atau unggahan yang belum dipakai'}</strong>
        <small>
          {providerNames[file.provider] ?? providerNames.server} · {decimalBytes(file.bytes)}
          {trashed ? ' · di sampah sejak ' + day(file.trashed_at) : ''}
        </small>
      </div>
      {actions(
        trashed && button('restore-file', 'Pulihkan', { value: file.id }),
        !trashed &&
          file.returnable &&
          button('return-file', 'Kembalikan ke arsip', { value: file.id }),
        !trashed && button('trash-file', 'Ke sampah', { value: file.id }),
      )}
    </li>
  );
}
function filesSection({ overview, unused, trashed }: View) {
  const list = (rows: FileRow[], trash: boolean, none: string) =>
    rows.length ? (
      <ul className="storage-list">{rows.map((file) => fileRow(file, trash))}</ul>
    ) : (
      p(none)
    );
  return stack(
    <h3>Tidak dipakai di arsip</h3>,
    p('Berkas ini sudah dilepas dari arsip, tetapi masih memakai ruang.'),
    list(unused, false, 'Tidak ada berkas yang menganggur.'),
    <h3>Sampah</h3>,
    p(
      'Berkas Cloud dan server dihapus permanen sesudah ' +
        overview.trash.days +
        ' hari. Sampah Google Drive mengikuti jadwal Google.',
    ),
    list(trashed, true, 'Sampah kosong.'),
  );
}

const views = {
  overview: overviewSection,
  plan: planSection,
  move: moveSection,
  files: filesSection,
};
export function StorageContent() {
  const ui = storageUi.useValue();
  const overview = useRemote<Overview>('storage');
  const billing = useRemote<Billing>('billing');
  const jobs = useRemote<Job[]>('storage/jobs') ?? [];
  const unused = (useRemote<FileRow[]>('storage/media?state=unused') ?? []).map((file) => ({
    ...file,
    returnable: ui.canReturn && !!file.name,
  }));
  const trashed = useRemote<FileRow[]>('storage/media?state=trashed') ?? [];
  const body = useRef<HTMLDivElement>(null);
  const focused = useRef<DOMStringMap | null>(null);
  // Tombol yang sedang difokus dapat hilang sesudah tindakannya selesai.
  useLayoutEffect(() => {
    const last = focused.current;
    if (!last?.act || !body.current || document.activeElement !== document.body) return;
    const buttons = [...body.current.querySelectorAll('button')];
    const same = buttons.find(
      ({ dataset }) => dataset.act === last.act && dataset.value === last.value,
    );
    (same ?? buttons[0])?.focus();
  });
  const { confirm } = ui;
  return (
    <div
      id="storageBody"
      ref={body}
      onFocus={(e) => (focused.current = { ...e.target.dataset })}
      onBlur={(e) => {
        if (e.relatedTarget) focused.current = null;
      }}
    >
      {!overview ? null : confirm ? (
        <section className="storage-card needs-attention" role="group" aria-label="Konfirmasi">
          <h3>{confirm.title}</h3>
          <p>{confirm.text}</p>
          <div className="storage-actions">
            {button('confirm', confirm.label, { primary: true })}
            {button('unconfirm', 'Batal')}
          </div>
        </section>
      ) : (
        views[ui.view]({ ...ui, overview, billing, jobs, unused, trashed })
      )}
    </div>
  );
}
