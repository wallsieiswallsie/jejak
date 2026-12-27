import { skipToken, useQuery } from '@tanstack/react-query';
import { queries } from '../app/query.ts';
import { signal } from '../app/signal.ts';

export interface Me {
  public_id: string;
  display_name: string | null;
}
// Kunci memuat ID sesi, jadi nama akun sebelumnya tidak pernah tampil di sesi berikutnya.
const session = signal('');
const key = (id: string) => ['account', id, 'me'] as const;

export async function fetchProfile(id: string, read: (signal: AbortSignal) => Promise<Me>) {
  session.publish(id);
  return queries.fetchQuery({
    queryKey: key(id),
    queryFn: ({ signal }) => read(signal),
    staleTime: 0,
  });
}
export const keepProfile = (id: string, me: Me) => queries.setQueryData(key(id), me);
export function forgetProfile() {
  void queries.cancelQueries({ queryKey: ['account'] });
  queries.removeQueries({ queryKey: ['account'] });
  session.publish('');
}
export function useProfileName() {
  const id = session.useValue();
  return useQuery<Me>({ queryKey: key(id), queryFn: skipToken }).data?.display_name ?? '';
}
