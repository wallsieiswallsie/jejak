const { resolve } = require('node:path');

// A process with explicit configuration can opt out of loading a developer's .env.
if (process.env.JEJAK_NO_DOTENV !== '1') {
  const { error } = require('dotenv').config({ path: resolve(__dirname, '../.env'), quiet: true });
  if (error && error.code !== 'ENOENT') {
    throw new Error('Tidak dapat membaca .env.');
  }
}

exports.readPort = function readPort(name = 'JEJAK_PORT', fallback = 4173) {
  const port = Number(process.env[name] || fallback);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(name + ' harus berupa bilangan bulat 1–65535.');
  }
  return port;
};
