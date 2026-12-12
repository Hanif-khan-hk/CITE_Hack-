const crypto = require('crypto');
const { q, one, tx } = require('./db');

const SECRET = () => process.env.CHALLAN_SECRET || process.env.JWT_SECRET || 'dev_secret';

// Tamper-evident challan code: HMAC over the facts printed on the challan.
// A forged paper challan cannot carry a valid code without the server secret,
// and editing the amount/student in the database invalidates the code too.
const challanCode = (ch, rollNumber) => crypto
  .createHmac('sha256', SECRET())
  .update([ch.challanNumber, rollNumber, ch.amount, ch.semester, new Date(ch.paidAt).toISOString()].join('|'))
  .digest('hex').slice(0, 10).toUpperCase();

const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const GENESIS = '0'.repeat(64);

// Append to the hash-chained audit ledger (own transaction + advisory lock so the chain stays linear).
async function ledger(action, detail = {}, actorId = null) {
  try {
    await tx(async (c) => {
      await c.query('SELECT pg_advisory_xact_lock(4242)');
      const last = (await c.query('SELECT hash FROM audit_log ORDER BY id DESC LIMIT 1')).rows[0];
      const prev = last ? last.hash : GENESIS;
      const at = new Date().toISOString();
      const hash = sha(`${prev}|${at}|${actorId}|${action}|${JSON.stringify(detail)}`);
      await c.query('INSERT INTO audit_log (at, actor_id, action, detail, prev_hash, hash) VALUES ($1,$2,$3,$4,$5,$6)',
        [at, actorId, action, JSON.stringify(detail), prev, hash]);
    });
  } catch (e) { console.error('ledger write failed', e.message); }
}

async function verifyLedger() {
  const rows = await q('SELECT * FROM audit_log ORDER BY id');
  let prev = GENESIS;
  for (const r of rows) {
    const at = new Date(r.at).toISOString();
    const expect = sha(`${prev}|${at}|${r.actorId}|${r.action}|${r.detail}`);
    if (r.prevHash !== prev || r.hash !== expect) return { ok: false, entries: rows.length, brokenAt: r.id };
    prev = r.hash;
  }
  return { ok: true, entries: rows.length, head: prev.slice(0, 16) };
}

const notify = (userId, message, kind = 'info', client) =>
  q('INSERT INTO notifications (user_id, message, kind) VALUES ($1,$2,$3)', [userId, message, kind], client);

// --- Live seat feed (Server-Sent Events, no extra dependency) ---
const listeners = new Set();
function subscribeSeats(res) { listeners.add(res); res.on('close', () => listeners.delete(res)); }
async function broadcastSeats(courseId) {
  if (!listeners.size) return;
  const c = await one('SELECT id, code, total_seats, enrolled_count FROM courses WHERE id = $1', [courseId]);
  if (!c) return;
  const msg = `data: ${JSON.stringify({ id: c.id, code: c.code, totalSeats: c.totalSeats, enrolledCount: c.enrolledCount, remainingSeats: c.totalSeats - c.enrolledCount })}\n\n`;
  for (const res of listeners) res.write(msg);
}

const currentChallan = (studentId, client) =>
  one('SELECT * FROM challans WHERE student_id = $1 ORDER BY semester DESC, id DESC LIMIT 1', [studentId], client);

module.exports = { challanCode, ledger, verifyLedger, notify, subscribeSeats, broadcastSeats, currentChallan };
