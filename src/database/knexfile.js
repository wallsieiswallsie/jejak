const path = require('node:path');
const { types } = require('pg');

require('../../scripts/config.cjs');

const min = Number(process.env.DATABASE_POOL_MIN ?? 0);
const max = Number(process.env.DATABASE_POOL_MAX ?? 10);
if (!Number.isSafeInteger(min) || !Number.isSafeInteger(max) || min < 0 || max < 1 || min > max) {
  throw new Error('Periksa DATABASE_POOL_MIN dan DATABASE_POOL_MAX.');
}

function target(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Isi ${name} untuk mengakses PostgreSQL.`);

  // Only accept explicit targets. URI parameters could override pg host, database or TLS.
  try {
    const url = new URL(value);
    if (
      !['postgres:', 'postgresql:'].includes(url.protocol) ||
      !url.hostname ||
      !url.username ||
      !/^\/[^/]+$/.test(url.pathname) ||
      url.port === '0' ||
      url.search ||
      url.hash
    ) {
      throw new Error();
    }
    return {
      host: url.hostname.replace(/^\[|\]$/g, '').toLowerCase(),
      port: Number(url.port || 5432),
      user: decodeURIComponent(url.username),
      password: decodeURIComponent(url.password),
      database: decodeURIComponent(url.pathname.slice(1)),
    };
  } catch {
    throw new Error(
      `Periksa ${name}. Gunakan URI PostgreSQL dengan pengguna, host dan database tanpa parameter.`,
    );
  }
}

function connection(name) {
  const server = target(name);
  if (name === 'TEST_DATABASE_URL' && process.env.DATABASE_URL?.trim()) {
    const main = target('DATABASE_URL');
    if (
      server.host === main.host &&
      server.port === main.port &&
      server.database === main.database
    ) {
      throw new Error('TEST_DATABASE_URL harus terpisah dari DATABASE_URL.');
    }
  }
  const ssl = process.env.DATABASE_SSL ?? 'false';
  if (!['true', 'false'].includes(ssl)) throw new Error('DATABASE_SSL harus true atau false.');
  return {
    ...server,
    ssl: ssl === 'true' ? { rejectUnauthorized: true } : false,
    connectionTimeoutMillis: 5000,
    // Calendar dates must not pass through JavaScript's time zone conversion.
    types: {
      getTypeParser(oid, format) {
        if (oid === types.builtins.DATE && format !== 'binary') return (date) => date;
        return types.getTypeParser(oid, format);
      },
    },
  };
}

function config(name) {
  return {
    client: 'pg',
    connection: () => connection(name),
    pool: { min, max },
    migrations: {
      directory: path.resolve(__dirname, 'migrations'),
      extension: 'js',
      loadExtensions: ['.js'],
      tableName: 'knex_migrations',
      schemaName: 'public',
    },
    seeds: {
      directory: path.resolve(__dirname, 'seeds'),
      extension: 'js',
      loadExtensions: ['.js'],
    },
  };
}

module.exports = {
  development: config('DATABASE_URL'),
  production: config('DATABASE_URL'),
  docker: config('DATABASE_URL'),
  test: config('TEST_DATABASE_URL'),
};
