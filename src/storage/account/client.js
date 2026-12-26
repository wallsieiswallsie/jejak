const generic = new Set([
  'BAD_REQUEST',
  'UNAUTHORIZED',
  'FORBIDDEN',
  'NOT_FOUND',
  'REQUEST_TIMEOUT',
  'CONFLICT',
  'PAYLOAD_TOO_LARGE',
  'UNSUPPORTED_MEDIA_TYPE',
  'TOO_MANY_REQUESTS',
  'INTERNAL_ERROR',
  'SERVICE_UNAVAILABLE',
]);

export function describeError(error) {
  if (error.code === 'EMAIL_UNAVAILABLE')
    return 'Email tidak tersedia. Gunakan email lain atau masuk.';
  // Kode penyimpanan dan pembayaran membawa pesan yang memang ditulis untuk pengguna.
  if (error.code && !generic.has(error.code)) return error.message;
  return (
    {
      400: 'Data tidak valid. Periksa isian dan format gambar.',
      401: 'Sesi berakhir atau berubah. Masuk kembali.',
      403: 'Akses ditolak. Periksa alamat aplikasi.',
      404: 'Data akun tidak ditemukan.',
      409: 'Data akun berubah. Muat ulang sebelum melanjutkan.',
      413: 'Batas ukuran terlampaui. Maksimal 10 MiB per gambar dan 1 MiB per desain spread.',
      415: 'Gunakan gambar JPEG, PNG atau WebP.',
      429: 'Terlalu banyak percobaan. Coba lagi nanti.',
      500: 'Server gagal memproses permintaan.',
      503: 'Layanan belum siap. Coba lagi nanti.',
    }[error.status] ?? 'Koneksi gagal. Periksa jaringan dan coba lagi.'
  );
}

// Only Hapi's HttpOnly cookie authenticates a request. The public session ID
// is a precondition, so a stale tab cannot write through a replacement cookie.
export function apiClient(sessionId, expired) {
  return async function request(path, method = 'GET', data, { signal, key, destination } = {}) {
    const headers = { 'X-Jejak': 'account' };
    if (key) headers['X-Jejak-Upload-Key'] = key;
    if (destination) headers['X-Jejak-Destination'] = destination;
    if (sessionId) headers['X-Jejak-Session'] = sessionId;
    let body;
    if (data !== undefined) {
      const binary = data instanceof Blob;
      headers['Content-Type'] = binary ? data.type : 'application/json';
      body = binary ? data : JSON.stringify(data);
    }
    const slow = path.startsWith('media/') && method === 'POST';
    const timeout = AbortSignal.timeout(
      path === 'migration' && method === 'POST' ? 300000 : slow ? 180000 : 60000,
    );
    const response = await fetch('/api/v1/' + path, {
      method,
      headers,
      body,
      credentials: 'same-origin',
      mode: 'same-origin',
      redirect: 'error',
      cache: 'no-store',
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
    if (response.ok && method === 'GET' && path.startsWith('media/')) {
      if (!/^image\/(png|jpeg|webp)\b/.test(response.headers.get('content-type'))) throw Error();
      return response.blob();
    }
    const result = await response.json().catch(() => null);
    if (!response.ok || !result?.success || result.data == null) {
      if (response.status === 401) expired?.(sessionId);
      throw Object.assign(new Error(result?.error?.message ?? 'Permintaan akun gagal.'), {
        status: response.status,
        code: result?.error?.code,
      });
    }
    return result.data;
  };
}
