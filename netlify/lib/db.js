const { Pool } = require('pg');

let pool;

function resolveDatabaseUrl() {
  return (
    process.env.DATABASE_URL ||
    process.env.NETLIFY_DATABASE_URL ||
    process.env.NETLIFY_DATABASE_URL_UNPOOLED ||
    ''
  ).trim();
}

function getPool() {
  if (!pool) {
    const connectionString = resolveDatabaseUrl();
    if (!connectionString) {
      const error = new Error('DATABASE_URL is missing.');
      error.code = 'DATABASE_NOT_CONFIGURED';
      throw error;
    }

    pool = new Pool({
      connectionString,
      max: 4,
      connectionTimeoutMillis: 15000,
      idleTimeoutMillis: 10000,
      allowExitOnIdle: true,
    });
    pool.on('error', (error) => {
      console.error('[database] Idle connection error:', error.code || error.name);
    });
  }
  return pool;
}

function isTransientConnectionError(error) {
  const code = String(error?.code || '');
  const msg = String(error?.message || '').toLowerCase();
  return (
    code === 'ECONNRESET' ||
    code === 'ETIMEDOUT' ||
    code === 'EPIPE' ||
    code === '57P01' ||
    code === '57P02' ||
    code === '57P03' ||
    msg.includes('connection terminated') ||
    msg.includes('timeout exceeded when trying to connect')
  );
}

async function connectWithRetry() {
  try {
    return await getPool().connect();
  } catch (error) {
    if (!isTransientConnectionError(error)) throw error;
    return getPool().connect();
  }
}

async function query(sql, values) {
  try {
    return await getPool().query(sql, values);
  } catch (error) {
    if (!isTransientConnectionError(error)) throw error;
    return getPool().query(sql, values);
  }
}

module.exports = { getPool, connectWithRetry, query };
