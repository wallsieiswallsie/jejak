// Masa aktif dihitung dalam kalender WIB (UTC+7, tanpa waktu musim panas) dan disimpan sebagai UTC.
const wib = 7 * 60 * 60 * 1000;

export const wibDay = (date) => new Date(date.getTime() + wib).getUTCDate();

// Tanggal acuan mencegah pergeseran: 31 Januari, 28 Februari, lalu kembali ke 31 Maret.
export function addMonth(date, anchorDay = wibDay(date)) {
  const local = new Date(date.getTime() + wib);
  const year = local.getUTCFullYear();
  const month = local.getUTCMonth() + 1;
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  local.setUTCFullYear(year, month, Math.min(anchorDay, last));
  return new Date(local.getTime() - wib);
}

const live = (periods, now) =>
  periods
    .filter((p) => p.status === 'active' && p.ends_at > now)
    .sort((a, b) => a.starts_at - b.starts_at);

// force dipakai sesudah uang diterima. Saat itu pembelian selalu mendapat periode.
export function planPurchase(periods, plan, now, { force = false } = {}) {
  const current = live(periods, now);
  const last = current.at(-1);
  const price = Number(plan.price_idr);
  const append = (kind) => {
    const anchorDay = last.anchor_day;
    return {
      kind,
      startsAt: last.ends_at,
      endsAt: addMonth(last.ends_at, anchorDay),
      anchorDay,
      converted: [],
      bonusMs: 0,
    };
  };
  if (last?.plan_code === plan.code) return append('renewal');
  if (last && price <= Number(last.price_idr)) return append('downgrade');
  if (current.some((p) => Number(p.price_idr) >= price)) {
    // Misalnya Premium berjalan dengan Plus terjadwal, lalu Premium dibeli lagi.
    return force ? append('renewal') : null;
  }
  // Upgrade: nilai sisa setiap periode dibagi harga paket baru, sehingga waktu berbayar tidak hilang.
  const converted = current.map((p) => ({
    id: p.id,
    ms: p.ends_at - Math.max(p.starts_at, now),
    price: Number(p.price_idr),
  }));
  const bonusMs = converted.reduce((sum, p) => sum + Math.floor((p.ms * p.price) / price), 0);
  const base = addMonth(now);
  const endsAt = new Date(base.getTime() + bonusMs);
  return {
    kind: current.length ? 'upgrade' : 'new',
    startsAt: now,
    endsAt,
    anchorDay: wibDay(endsAt),
    converted: converted.map(({ id, ms }) => ({ id, ms })),
    bonusMs,
  };
}

// Mengembalikan perubahan baris sesudah satu periode dicabut karena refund atau chargeback.
export function planRevoke(periods, target, now) {
  const queue = [];
  let used = Math.max(0, now - target.starts_at);
  for (const { id, ms } of target.converted) {
    const left = ms - used;
    used = Math.max(0, used - ms);
    if (left > 0) queue.push({ id, ms: left });
  }
  let from = now;
  for (const p of live(periods, now)) {
    if (p.id === target.id) continue;
    if (p.starts_at <= now) from = p.ends_at;
    else queue.push({ id: p.id, ms: p.ends_at - p.starts_at });
  }
  return queue.map(({ id, ms }) => {
    const starts_at = from;
    from = new Date(from.getTime() + ms);
    return { id, starts_at, ends_at: from, status: 'active' };
  });
}

export function entitlement(periods, now, graceDays) {
  const current = live(periods, now);
  const active = current.find((p) => p.starts_at <= now);
  if (active)
    return {
      state: 'active',
      plan: active.plan_code,
      cloudBytes: Number(active.cloud_bytes),
      endsAt: active.ends_at,
      paidUntil: current.at(-1).ends_at,
      graceEndsAt: null,
    };
  const ended = periods
    .filter((p) => p.status !== 'converted')
    .map((p) => (p.status === 'revoked' && p.updated_at < p.ends_at ? p.updated_at : p.ends_at))
    .filter((date) => date <= now)
    .sort((a, b) => b - a)[0];
  const none = { plan: 'personal', cloudBytes: 0, endsAt: ended ?? null, paidUntil: null };
  if (!ended) return { state: 'none', ...none, graceEndsAt: null };
  const graceEndsAt = new Date(ended.getTime() + graceDays * 86400000);
  return { state: graceEndsAt > now ? 'grace' : 'suspended', ...none, graceEndsAt };
}
