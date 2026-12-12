require('dotenv').config({ quiet: true });
const { Pool, types } = require('pg');

types.setTypeParser(1700, Number); // NUMERIC -> number
types.setTypeParser(1082, (v) => v); // DATE -> 'YYYY-MM-DD' string

// Supabase: use the pooler connection string (Transaction mode, port 6543) for Vercel/serverless.
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL?.includes('localhost') ? false : { rejectUnauthorized: false },
  max: Number(process.env.DB_POOL_MAX || 5),
});

const camel = (s) => s.replace(/_([a-z])/g, (_, c) => c.toUpperCase());
const mapRow = (r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [camel(k), v]));

// q(sql, params) -> rows (camelCase). one(...) -> first row or undefined.
const q = async (sql, params = [], client = pool) => (await client.query(sql, params)).rows.map(mapRow);
const one = async (sql, params, client) => (await q(sql, params, client))[0];

// Transaction helper: tx(async (c) => { await q(sql, params, c) ... })
async function tx(fn) {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const out = await fn(c);
    await c.query('COMMIT');
    return out;
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}

module.exports = { pool, q, one, tx };
