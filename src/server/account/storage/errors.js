import Boom from '@hapi/boom';

// Kode yang boleh sampai ke browser. Pesannya tidak pernah memuat detail provider.
const problems = {
  STORAGE_REQUIRED: [422, 'Pilih Google Drive atau JEJAK Cloud sebagai tujuan unggahan.'],
  NOT_CONFIGURED: [503, 'Fitur ini belum diaktifkan di server.'],
  DRIVE_RECONNECT: [424, 'Google Drive terputus. Hubungkan ulang akun yang sama.'],
  DRIVE_FORBIDDEN: [424, 'JEJAK tidak lagi punya izin membuka berkas ini di Drive.'],
  DRIVE_FULL: [507, 'Kapasitas Google Drive penuh.'],
  DRIVE_ACCOUNT_MISMATCH: [
    409,
    'Akun Google berbeda dari yang menyimpan foto lama. Hubungkan akun yang sama.',
  ],
  DRIVE_SCOPE: [403, 'Izin berkas Drive belum diberikan.'],
  OAUTH_STATE: [400, 'Permintaan koneksi tidak dikenal atau kedaluwarsa. Mulai lagi.'],
  PROVIDER_LIMIT: [429, 'Penyimpanan sedang membatasi permintaan. Coba lagi sebentar lagi.'],
  PROVIDER_DOWN: [503, 'Penyimpanan belum dapat dihubungi. Coba lagi nanti.'],
  MEDIA_MISSING: [424, 'Berkas sumber tidak ditemukan.'],
  MEDIA_TRASHED: [424, 'Berkas ada di sampah Drive. Pulihkan di Drive, lalu coba lagi.'],
  MEDIA_CHANGED: [424, 'Isi berkas sumber berubah. Tinjau sebelum memakainya.'],
  MEDIA_RELEASED: [422, 'Berkas ini ada di sampah JEJAK. Pulihkan lewat Penyimpanan.'],
  MEDIA_IN_USE: [409, 'Media masih dipakai di arsip.'],
  CLOUD_PLAN_REQUIRED: [403, 'JEJAK Cloud memerlukan paket Plus atau Premium yang aktif.'],
  CLOUD_SUSPENDED: [403, 'Masa tenggang JEJAK Cloud berakhir. Perpanjang paket untuk membuka.'],
  CLOUD_QUOTA: [507, 'Kuota JEJAK Cloud tidak cukup.'],
  FILE_UNSUPPORTED: [422, 'Pilih foto JPEG, PNG atau WebP yang ukurannya sesuai batas.'],
  UPLOAD_IN_PROGRESS: [423, 'Unggahan yang sama masih diproses.'],
  UPLOAD_KEY_REUSED: [422, 'Kunci unggahan sudah dipakai untuk berkas lain.'],
  ORDER_PENDING: [409, 'Masih ada pembayaran yang belum selesai.'],
  PLAN_SCHEDULED: [409, 'Paket ini tidak dapat dibeli selama ada periode lain yang terjadwal.'],
  PAYMENT_DOWN: [503, 'Layanan pembayaran belum dapat dihubungi.'],
  JOB_ACTIVE: [409, 'Masih ada pemindahan yang belum selesai.'],
  JOB_STATE: [409, 'Status pemindahan sudah berubah.'],
};

export function problem(code, cause) {
  const [statusCode, message] = problems[code];
  const error = new Boom.Boom(message, { statusCode, data: code });
  // Hanya untuk diagnosis di proses server. Tidak pernah masuk ke jawaban.
  if (cause) error.cause = cause;
  return error;
}

export const problemCode = (error) =>
  Boom.isBoom(error) && Object.hasOwn(problems, error.data ?? '') ? error.data : null;

export const problemMessage = (code) => problems[code]?.[1];

// Gangguan sementara. Kode lain tidak membaik hanya dengan diulang.
export const transient = (error) =>
  ['PROVIDER_LIMIT', 'PROVIDER_DOWN'].includes(problemCode(error));
