import { createBilling } from '../billing/service.js';
import { midtransGateway } from '../billing/midtrans.js';
import { createLibrary } from '../media/library.js';
import { createMediaService } from '../media/service.js';
import { createUploads } from '../media/uploads.js';
import { createConnections } from './connections.js';
import { gcsStorage } from './gcs.js';
import { googleOAuth } from './google.js';
import { createJobs } from './jobs.js';
import { createMetrics } from './metrics.js';
import { createProviders } from './providers.js';
import { createQuota } from './quota.js';
import { createStorageService } from './service.js';

// Satu tempat merangkai adapter. overrides hanya dipakai tes untuk layanan tiruan lokal.
export function createPlatform(db, { storage, others, config, origin, overrides = {} }) {
  const { oauth, driveOptions, cloud, gateway, now } = overrides;
  const connections = createConnections(db, config.google, {
    oauth: oauth ?? (config.google && googleOAuth(config.google)),
    driveOptions,
  });
  const bucket = cloud ?? (config.gcs && gcsStorage(config.gcs));
  const providers = createProviders({ server: storage, others, cloud: bucket, connections });
  const quota = createQuota({ graceDays: config.graceDays, now });
  const metrics = createMetrics();
  const uploads = createUploads(db, {
    providers,
    quota,
    connections,
    serverUploads: config.serverUploads,
  });
  const media = createMediaService(db, { providers, quota, connections, uploads, metrics });
  const library = createLibrary(db, { providers, quota, connections, uploads, media });
  const billing = createBilling(db, {
    gateway: gateway ?? (config.midtrans && midtransGateway(config.midtrans)),
    quota,
    ready: !!bucket,
    graceDays: config.graceDays,
    finishUrl: origin && origin + '/',
    metrics,
    now,
  });
  const platform = {
    db,
    storage,
    config,
    connections,
    providers,
    quota,
    metrics,
    uploads,
    media,
    library,
    billing,
    jobs: createJobs(db, { providers, quota, media, metrics }),
  };
  return { ...platform, service: createStorageService(db, platform) };
}
