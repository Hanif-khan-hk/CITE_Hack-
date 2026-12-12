require('dotenv').config({ quiet: true });
const path = require('path');

// Two drivers, one interface:
//  - DATABASE_URL set  -> real PostgreSQL (Supabase / local Postgres) through a pg connection pool
//  - DATABASE_URL empty -> embedded PostgreSQL (PGlite, WASM) stored in backend/data/ — zero install for judges
// Both run the exact same SQL, so atomic seat updates behave identically.

const camel = (s) => s.replace(/_([a-z])/g, (_, c) => c.toUpperCase());
const mapRow = (r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [camel(k), v]));

let driver;

if (process.env.DATABASE_URL) {
  const { Pool, types } = require('pg');
  types.setTypeParser(1700, Number); // NUMERIC -> number
  types.setTypeParser(1082, (v) => v); // DATE -> 'YYYY-MM-DD'
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: /localhost|127\.0\.0\.1/.test(process.env.DATABASE_URL) ? false : { rejectUnauthorized: false },
    max: Number(process.env.DB_POOL_MAX || 10),
  });
  driver = {
    name: 'postgres',
    query: (sql, params) => pool.query(sql, params),
    exec: (sql) => pool.query(sql),
    async tx(fn) {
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
    },
    end: () => pool.end(),
  };
} else {
  let dbPromise;
  const get = () => {
    if (!dbPromise) {
      const { PGlite, types } = require('@electric-sql/pglite');
      const dir = process.env.PGLITE_DIR || path.join(__dirname, '..', 'data', 'pgdata');
      require('fs').mkdirSync(dir, { recursive: true });
      dbPromise = PGlite.create(dir, { parsers: { [types.NUMERIC]: Number, [types.DATE]: (v) => v } });
    }
    return dbPromise;
  };
  driver = {
    name: 'embedded-postgres (PGlite)',
    query: async (sql, params) => (await get()).query(sql, params),
    exec: async (sql) => (await get()).exec(sql),
    // PGlite runs one transaction at a time, so concurrent requests are serialized like row locks would.
    tx: async (fn) => (await get()).transaction((t) => fn(t)),
    end: async () => (await get()).close(),
  };
}

// q(sql, params) -> rows (camelCase). one(...) -> first row or undefined. Pass a tx client as 3rd arg.
const q = async (sql, params = [], client) => (await (client || driver).query(sql, params)).rows.map(mapRow);
const one = async (sql, params, client) => (await q(sql, params, client))[0];
const tx = (fn) => driver.tx(fn);

module.exports = { q, one, tx, exec: driver.exec, end: driver.end, driverName: driver.name };
