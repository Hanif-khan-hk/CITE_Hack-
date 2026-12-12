// End-to-end API tests on a throwaway embedded Postgres seeded with the official dataset.
// Run: npm test   (never touches Supabase: DATABASE_URL is forced empty)
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');

process.env.DATABASE_URL = '';
process.env.NODE_ENV = 'test';
process.env.PGLITE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'qz-test-'));
process.env.JWT_SECRET ||= 'test-secret';

const { seed } = require('../src/seed');
const app = require('../src/app');
const { end } = require('../src/db');
const data = (f) => require(`../data/${f}.json`);

let server, base;
const call = async (method, url, token, body) => {
  const r = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) }, body: body && JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => ({})) };
};
const login = async (identifier, password) => (await call('POST', '/auth/login', null, { identifier, password })).body.token;

before(async () => {
  await seed();
  server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}/api`;
});
after(async () => { server?.close(); await end?.(); fs.rmSync(process.env.PGLITE_DIR, { recursive: true, force: true }); });

test('fake challan detection matches all 22 official dataset cases', async () => {
  const cases = data('challan_verification_tests');
  for (const c of cases) {
    const { body } = await call('GET', `/fees/verify/${encodeURIComponent(c.challanNumber)}?code=${encodeURIComponent(c.verificationCode || '')}`);
    assert.equal(body.result, c.expectedResult, `${c.challanNumber}: ${c.note}`);
  }
});

test('CGPA matches expected_cgpa.json (25 students)', async () => {
  const sample = data('expected_cgpa').slice(0, 25);
  for (const s of sample) {
    const t = await login(s.rollNumber, 'Student@123');
    const { body } = await call('GET', '/results/cgpa', t);
    assert.ok(Math.abs(body.cgpa - s.expectedCGPA) <= 0.01, `${s.rollNumber}: got ${body.cgpa}, expected ${s.expectedCGPA}`);
  }
});

test('unpaid student cannot register (402 FEE_UNPAID)', async () => {
  const roll = 'FA24-BCS-003'; // unpaid, window open, slot started (dataset)
  const t = await login(roll, 'Student@123');
  const { body: list } = await call('GET', '/courses?limit=50', t);
  const res = await call('POST', '/registrations', t, { courseId: list.items[0].id });
  assert.equal(res.status, 402, JSON.stringify(res.body));
  assert.equal(res.body.code, 'FEE_UNPAID');
});

test('paying twice (triple click) issues exactly one verification code', async () => {
  const unpaid = data('challans').filter((c) => c.status === 'generated' && c.rollNumber !== 'FA24-BCS-003')[0];
  const roll = unpaid.rollNumber;
  const t = await login(roll, 'Student@123');
  const { body: ch } = await call('GET', '/fees/my-challan', t);
  const res = await Promise.all([1, 2, 3].map(() => call('POST', `/fees/pay/${ch.id}`, t)));
  const fresh = res.filter((r) => r.body.alreadyPaid === false);
  assert.equal(fresh.length, 1, 'only one request should actually pay');
  assert.equal(new Set(res.map((r) => r.body.verificationCode)).size, 1, 'all clicks see the same code');
});

test('seat race: 30 students hit a 5-seat course at once, exactly 5 get in', async () => {
  const admin = await login('ADMIN-001', 'Admin@123');
  const { body } = await call('POST', '/admin/loadtest/prepare', admin, { requests: 30, seats: 5 });
  const res = await Promise.all(body.tokens.map((t) => call('POST', '/registrations', t, { courseId: body.courseId })));
  const ok = res.filter((r) => r.status === 201 || r.status === 200);
  const full = res.filter((r) => r.body.code === 'COURSE_FULL');
  assert.equal(ok.length, 5, 'exactly 5 seats handed out');
  assert.equal(full.length, 25, 'everyone else told the course is full');
});

test('student cannot open admin APIs (403) and anonymous gets 401', async () => {
  const t = await login(data('users').find((u) => u.role === 'student').rollNumber, 'Student@123');
  assert.equal((await call('GET', '/admin/stats', t)).status, 403);
  assert.equal((await call('GET', '/admin/stats')).status, 401);
});

test('fraud ledger hash chain is intact after the activity above', async () => {
  const admin = await login('ADMIN-001', 'Admin@123');
  const { body } = await call('GET', '/admin/ledger', admin);
  assert.equal(body.integrity.ok, true);
  assert.ok(body.integrity.entries > 0);
});
