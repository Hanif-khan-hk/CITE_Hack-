// Registration-day load test.
// Fires N truly simultaneous POST /api/registrations requests (default 50) from N different paid students
// at a fresh course with S seats (default 5) and prints how many succeeded. Expected output: exactly S.
//
// Usage (server must be running):  npm run loadtest            -> 50 requests, 5 seats
//                                  npm run loadtest -- 200 5   -> 200 requests, 5 seats
const API = process.env.API_URL || 'http://localhost:5050/api';
const N = Number(process.argv[2]) || 50;
const SEATS = Number(process.argv[3]) || 5;

async function main() {
  const login = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ identifier: process.env.ADMIN_ID || 'ADMIN-001', password: process.env.ADMIN_PW || 'Admin@123' }) });
  if (!login.ok) throw new Error(`Admin login failed (${login.status}). Is the server running and seeded?`);
  const { token } = await login.json();

  const prep = await fetch(`${API}/admin/loadtest/prepare`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ requests: N, seats: SEATS }) });
  const { courseId, tokens } = await prep.json();
  console.log(`Prepared course RACE-101 (id ${courseId}) with ${SEATS} seats and ${tokens.length} paid students.`);
  console.log(`Firing ${tokens.length} simultaneous registration requests...`);

  const t0 = Date.now();
  const res = await Promise.all(tokens.map((t) => fetch(`${API}/registrations`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t}` }, body: JSON.stringify({ courseId }),
  }).then(async (r) => ({ status: r.status, body: await r.json() })).catch((e) => ({ status: 0, body: { error: e.message } }))));

  const ok = res.filter((r) => r.status === 201 && r.body.status === 'registered').length;
  const reasons = {};
  for (const r of res.filter((x) => x.status !== 201)) reasons[`${r.status} ${r.body.error?.split(':')[0]}`] = (reasons[`${r.status} ${r.body.error?.split(':')[0]}`] || 0) + 1;
  console.log(`Done in ${Date.now() - t0} ms`);
  console.log('Rejections:', reasons);
  console.log(`\nSUCCEEDED: ${ok} of ${tokens.length}  (seats: ${SEATS})`);
  console.log(ok === SEATS ? 'PASS: no overbooking' : 'FAIL: seat count mismatch');
  process.exit(ok === SEATS ? 0 : 1);
}
main().catch((e) => { console.error(e.message); process.exit(1); });
