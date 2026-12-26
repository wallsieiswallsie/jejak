import { session } from '../model/session.js';
import { byId } from '../shared/helpers.js';
import { storagePanel } from './panel.js';

// Contoh di memori untuk pratinjau offline. Tidak ada jaringan, OAuth, unggahan, pembayaran atau
// perubahan arsip. Semua angka di bawah ini karangan.
const GB = 1e9;
const plans = [
  { code: 'personal', name: 'Personal', price_idr: 0, cloud_bytes: 0 },
  { code: 'plus', name: 'Plus', price_idr: 29000, cloud_bytes: 25 * GB },
  { code: 'premium', name: 'Premium', price_idr: 89000, cloud_bytes: 100 * GB },
];
const inDays = (n) => new Date(Date.now() + n * 86400000).toISOString();
const month = (from) => {
  const date = new Date(from);
  date.setMonth(date.getMonth() + 1);
  return date.toISOString();
};
const drive = (values) => ({
  status: 'active',
  account: 'c•••••h@example.com',
  objects: 0,
  bytes: 0,
  linked_objects: 0,
  ...values,
});
const scenarios = {
  baru: {},
  drive: {
    drive: drive({ objects: 372, bytes: 1.48 * GB, linked_objects: 6 }),
    destination: 'google_drive',
  },
  campuran: {
    drive: drive({ objects: 372, bytes: 1.48 * GB }),
    destination: 'gcs',
    plan: 'plus',
    used: 6.2 * GB,
    objects: 1530,
    ends: 21,
  },
  terputus: {
    drive: drive({ status: 'expired', objects: 372, bytes: 1.48 * GB }),
    destination: 'google_drive',
  },
  penuh: { destination: 'gcs', plan: 'plus', used: 24.996 * GB, objects: 6120, ends: 4 },
  berakhir: { destination: 'gcs', used: 8.4 * GB, objects: 2100, ends: -9 },
};

const refuse = (message) => {
  throw new Error(message);
};

function simulate(name) {
  const state = {
    drive: null,
    destination: null,
    plan: 'personal',
    used: 0,
    objects: 0,
    ends: null,
    renew: true,
    next: null,
    orders: [],
    jobs: [],
    unused: [],
    trashed: [],
    ...structuredClone(scenarios[name]),
  };
  if (state.drive)
    state.unused.push({
      id: '00000000-0000-4000-8000-000000000001',
      name: 'Contoh foto yang dilepas.jpg',
      provider: 'google_drive',
      bytes: 4.1e6,
    });
  let endsAt = state.ends == null ? null : inDays(state.ends);
  const plan = () => plans.find((item) => item.code === state.plan);

  function rights() {
    const active = state.plan !== 'personal';
    return {
      state: active ? 'active' : endsAt ? 'grace' : 'none',
      plan: state.plan,
      cloudBytes: plan().cloud_bytes,
      endsAt,
      paidUntil: active ? endsAt : null,
      graceEndsAt: !active && endsAt ? new Date(Date.parse(endsAt) + 30 * 86400000) : null,
    };
  }
  function overview() {
    const cloud = rights();
    const ready = {
      google_drive: state.drive?.status === 'active',
      gcs: cloud.state === 'active',
    };
    return {
      features: { drive: true, picker: false, cloud: true, payments: true, server_uploads: false },
      destination: state.destination,
      needs_choice: !ready[state.destination],
      available: Object.keys(ready).filter((key) => ready[key]),
      drive: state.drive,
      cloud: {
        ...cloud,
        used: state.used,
        objects: state.objects,
        reserved: 0,
        remaining: Math.max(0, cloud.cloudBytes - state.used),
      },
      server: { objects: 0, bytes: 0 },
      trash: { objects: state.trashed.length, bytes: 0, days: 30 },
      problems: 0,
    };
  }
  function quote({ plan: code }) {
    const next = plans.find((item) => item.code === code);
    const active = state.plan !== 'personal';
    const later = active && next.price_idr <= plan().price_idr;
    const bonus =
      active && !later
        ? Math.max(0, ((Date.parse(endsAt) - Date.now()) * plan().price_idr) / next.price_idr)
        : 0;
    const starts_at = later ? endsAt : inDays(0);
    return {
      plan: next,
      kind: !active ? 'new' : !later ? 'upgrade' : code === state.plan ? 'renewal' : 'downgrade',
      starts_at,
      ends_at: new Date(Date.parse(month(starts_at)) + bonus).toISOString(),
      bonus_ms: bonus,
      over_bytes: Math.max(0, state.used - next.cloud_bytes),
    };
  }
  const order = (id) => state.orders.find((item) => item.order_id === id);
  const preview = () => {
    const bytes = state.drive?.bytes ?? 0;
    const { state: status, remaining: available } = overview().cloud;
    return {
      items: Math.round((state.drive?.objects ?? 0) / 3),
      linked: 0,
      bytes,
      available,
      allowed: status === 'active',
      fits: status === 'active' && bytes <= available,
    };
  };

  const routes = {
    'GET storage': overview,
    'PATCH storage': ({ destination }) => {
      state.destination = destination;
      return overview();
    },
    'POST storage/drive/connect': () => {
      state.drive = drive({ ...state.drive, status: 'active' });
      state.destination ??= 'google_drive';
      return { url: null };
    },
    'POST storage/drive/disconnect': () => {
      state.drive.status = 'disconnected';
      return {};
    },
    'GET storage/drive/space': () => ({ limit: 15 * GB, usage: 9.3 * GB }),
    'GET storage/media?state=unused': () => state.unused,
    'GET storage/media?state=trashed': () => state.trashed,
    'POST storage/media/trash': ({ ids }) => {
      const moved = state.unused.filter((file) => ids.includes(file.id));
      state.unused = state.unused.filter((file) => !ids.includes(file.id));
      state.trashed.push(...moved.map((file) => ({ ...file, trashed_at: inDays(0) })));
      return {};
    },
    'POST storage/media/restore': ({ ids }) => {
      state.unused.push(...state.trashed.filter((file) => ids.includes(file.id)));
      state.trashed = state.trashed.filter((file) => !ids.includes(file.id));
      return {};
    },
    'GET billing': () => ({
      enabled: true,
      environment: 'sandbox',
      grace_days: 30,
      plans,
      rights: rights(),
      upcoming: [],
      renew: state.renew,
      next_plan: state.next,
      orders: state.orders,
    }),
    'PATCH billing': ({ renew = state.renew, next_plan = state.next }) => {
      Object.assign(state, { renew, next: next_plan });
      return {};
    },
    'POST billing/quote': quote,
    'POST billing/orders': (input) => {
      if (state.orders.some((item) => item.status === 'pending'))
        refuse('Masih ada pembayaran yang belum selesai.');
      const { plan: chosen } = quote(input);
      state.orders.unshift({
        order_id: 'simulasi-' + (state.orders.length + 1),
        plan: chosen.code,
        plan_name: chosen.name,
        amount_idr: chosen.price_idr,
        refunded_idr: 0,
        status: 'pending',
        created_at: inDays(0),
        expires_at: inDays(1),
        redirect_url: 'simulasi',
      });
      return state.orders[0];
    },
    'GET storage/jobs': () => {
      for (const job of state.jobs) {
        if (job.status !== 'running') continue;
        job.done = Math.min(job.total, job.done + Math.ceil(job.total / 4));
        job.done_bytes = Math.round((job.bytes * job.done) / job.total);
        job.waiting = job.total - job.done;
        if (job.waiting) continue;
        job.status = 'done';
        job.old_copies = state.drive.objects;
        state.used += job.bytes;
        state.objects += state.drive.objects;
        Object.assign(state.drive, { objects: 0, bytes: 0 });
      }
      return state.jobs;
    },
    'POST storage/jobs/preview': preview,
    'POST storage/jobs': () => {
      const { items: total, bytes } = preview();
      const job = { id: 'contoh-' + state.jobs.length, status: 'running', total, bytes };
      state.jobs.unshift({
        ...job,
        created_at: inDays(0),
        done: 0,
        done_bytes: 0,
        waiting: total,
        failed: 0,
        old_copies: 0,
        problems: [],
      });
      return state.jobs[0];
    },
  };

  function dynamic(method, path) {
    const [, kind, id, action] =
      /^(?:billing|storage)\/(orders|jobs)\/([^/]+)\/([a-z-]+)$/.exec(path) ?? [];
    if (kind === 'orders') {
      const item = order(id);
      item.status = action === 'cancel' ? 'cancelled' : 'paid';
      item.redirect_url = null;
      if (action === 'refresh') {
        const next = quote({ plan: item.plan });
        item.paid_at = inDays(0);
        endsAt = next.ends_at;
        state.plan = next.kind === 'downgrade' ? state.plan : item.plan;
        state.renew = true;
      }
      return item;
    }
    const job = state.jobs.find((item) => item.id === id);
    if (action === 'trash-sources') {
      const trashed = job.old_copies;
      job.old_copies = 0;
      return { trashed, delayed: 0 };
    }
    if (action === 'restore') {
      Object.assign(state.drive, { objects: job.old_copies, bytes: job.bytes });
      state.used -= job.bytes;
      state.objects -= job.old_copies;
      const restored = job.done;
      Object.assign(job, { old_copies: 0, done: 0 });
      return { restored, remaining: 0 };
    }
    job.status = { pause: 'paused', resume: 'running', cancel: 'cancelled', retry: 'running' }[
      action
    ];
    return job;
  }
  return async (path, method = 'GET', body = {}) => {
    const route = routes[method + ' ' + path];
    return structuredClone(route ? route(body) : dynamic(method, path));
  };
}

export function bindStorageSimulation() {
  let request = simulate('baru');
  const panel = storagePanel({
    request: (...args) => request(...args),
    describe: (error) => error.message,
    visit: async (start) => {
      await start();
      return null;
    },
    albums: () => session.state.albums.filter((album) => !album.id.startsWith('demo')),
    banner:
      'Simulasi. Tidak ada koneksi Google, unggahan, atau pembayaran, dan arsipmu tidak berubah. Pilih contoh keadaan di bawah.',
  });
  const scenario = byId('storageScenario');
  byId('storageScenarioField').hidden = false;
  scenario.onchange = () => {
    request = simulate(scenario.value);
    panel.reset();
    panel.open();
  };
  const open = () => {
    byId('navigationDialog').close();
    byId('backupDialog').close();
    panel.open();
  };
  for (const id of ['menuStorage', 'storageButton']) {
    byId(id).hidden = false;
    byId(id).textContent = 'Penyimpanan (simulasi)';
    byId(id).onclick = open;
  }
}
