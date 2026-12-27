import { QueryClient } from '@tanstack/react-query';

// Hanya data server yang disimpan di sini. Dokumen arsip tetap milik model/session.
// Tidak ada retry atau refetch otomatis: penyimpanan dan pembayaran punya alur sendiri, dan
// respons lama tidak boleh menimpa pekerjaan di tab ini.
export const queries = new QueryClient({
  defaultOptions: {
    queries: {
      retry: false,
      staleTime: Infinity,
      gcTime: Infinity,
      networkMode: 'always',
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
      refetchOnMount: false,
    },
    mutations: { retry: false, networkMode: 'always' },
  },
});
