import { problemCode, problemMessage } from './storage/errors.js';

const errors = {
  400: ['BAD_REQUEST', 'Permintaan tidak valid.'],
  401: ['UNAUTHORIZED', 'Kredensial tidak valid atau sesi tidak aktif.'],
  403: ['FORBIDDEN', 'Permintaan ditolak.'],
  404: ['NOT_FOUND', 'Data atau rute tidak ditemukan.'],
  408: ['REQUEST_TIMEOUT', 'Waktu pengiriman permintaan habis.'],
  409: ['CONFLICT', 'Perubahan bertentangan dengan data yang tersimpan.'],
  413: ['PAYLOAD_TOO_LARGE', 'Ukuran permintaan melebihi batas.'],
  415: ['UNSUPPORTED_MEDIA_TYPE', 'Tipe media tidak didukung.'],
  429: ['TOO_MANY_REQUESTS', 'Terlalu banyak percobaan. Coba lagi nanti.'],
  500: ['INTERNAL_ERROR', 'Terjadi kesalahan pada server.'],
  503: ['SERVICE_UNAVAILABLE', 'Layanan belum siap.'],
};

export function success(data) {
  return { success: true, data };
}

export function formatResponse(request, h) {
  const response = request.response;
  if (response.isBoom) {
    // Keep Hapi's status and HTTP headers, never return exception details.
    const { output } = response;
    const known = problemCode(response);
    let entry = errors[output.statusCode] ?? errors[output.statusCode >= 500 ? 500 : 400];
    if (known) entry = [known, problemMessage(known)];
    else if (output.statusCode === 409 && response.data === 'EMAIL_UNAVAILABLE')
      entry = ['EMAIL_UNAVAILABLE', 'Email tidak tersedia.'];
    const [code, message] = entry;
    if (response.retryAfter)
      output.headers['retry-after'] ??= String(Math.ceil(response.retryAfter));
    output.payload = { success: false, error: { code, message } };
    output.headers['cache-control'] = 'no-store';
  } else {
    response.header('Cache-Control', 'no-store');
  }
  return h.continue;
}
