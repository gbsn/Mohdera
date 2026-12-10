const { Pool } = require('pg');
const ca = require('./supabase-ca.cjs');

let pool;

function database() {
  if (pool) return pool;
  const { MOHDERA_DATABASE_URL: connectionString } = process.env;
  if (!connectionString) throw new Error('Banco do Mohdera indisponível');
  const url = new URL(connectionString);
  pool = new Pool({
    host: url.hostname, port: Number(url.port || 5432),
    user: decodeURIComponent(url.username), password: decodeURIComponent(url.password),
    database: url.pathname.slice(1),
    ssl: { ca, rejectUnauthorized: true },
    max: 2, connectionTimeoutMillis: 4500, statement_timeout: 5500, idleTimeoutMillis: 10000,
  });
  pool.on('error', error => console.error('Conexão ociosa do Mohdera encerrada', error.code ?? error.name));
  return pool;
}

const schema = process.env.MOHDERA_DB_ENV === 'production' ? 'mohdera_live' : 'mohdera_stage';
module.exports = { database, schema };
