import { createServer } from './server.js';

// Only the process entry point owns the shared pool. Tests can use the factory alone.
export async function startApi({ db, port, html }) {
  let server;
  let stopping;
  async function shutdown() {
    try {
      await server?.stop({ timeout: 10000 });
    } finally {
      await db.destroy();
    }
  }

  try {
    server = createServer({ db, port, html });
    await server.start();
    return { server, stop: () => (stopping ??= shutdown()) };
  } catch (error) {
    await shutdown();
    throw error;
  }
}
