const knex = require('knex');
const configs = require('./knexfile');

const environment = process.env.NODE_ENV || 'development';
if (!Object.hasOwn(configs, environment)) throw new Error('NODE_ENV tidak didukung.');

// CommonJS caches one instance per process. Call db.destroy() at shutdown.
module.exports = knex(configs[environment]);
