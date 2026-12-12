require('dotenv').config({ quiet: true });
const app = require('./app');
const { one, driverName } = require('./db');
const { seed } = require('./seed');

const PORT = process.env.PORT || 5050;

(async () => {
  // First run with an empty database: seed automatically so `npm start` alone gives a working demo
  const ready = await one(`SELECT to_regclass('public.users') AS t`);
  if (!ready?.t || !(await one('SELECT 1 FROM users LIMIT 1'))) {
    console.log('Empty database: seeding demo data...');
    await seed();
  }
  app.listen(PORT, () => console.log(`API running on http://localhost:${PORT}  (db: ${driverName})`));
})().catch((e) => { console.error('Startup failed:', e); process.exit(1); });
