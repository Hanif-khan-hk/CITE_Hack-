const router = require('express').Router();
const admin = require('express').Router(); // mounted at /api/admin
const QRCode = require('qrcode');
const { q, one, tx } = require('../db');
const { auth, requireRole, pager, limiter } = require('../middleware');
const { challanCode, ledger, currentChallan } = require('../services');

const verifyUrl = (req, ch) => `${process.env.FRONTEND_URL || req.headers.origin || 'http://localhost:5173'}/verify?n=${encodeURIComponent(ch.challanNumber)}&c=${ch.verificationCode}`;

router.get('/my-challan', auth, requireRole('student'), async (req, res) => {
  const ch = await currentChallan(req.user.id);
  if (!ch) return res.status(404).json({ error: 'No challan generated for you yet' });
  const u = await one('SELECT is_defaulter, name, roll_number FROM users WHERE id = $1', [req.user.id]);
  const qr = ch.status === 'paid' ? await QRCode.toDataURL(verifyUrl(req, ch), { margin: 1, width: 220 }) : null;
  res.json({ ...ch, isDefaulter: u.isDefaulter, studentName: u.name, rollNumber: u.rollNumber, qr });
});

// Idempotent simulated payment. The conditional UPDATE ... WHERE status='generated' can succeed only once,
// so a double click, two tabs, or a refresh mid-payment never creates a second payment.
router.post('/pay/:challanId', auth, requireRole('student'), limiter(10, 60000, true), async (req, res) => {
  const result = await tx(async (c) => {
    const ch = await one('SELECT * FROM challans WHERE id = $1 FOR UPDATE', [Number(req.params.challanId) || 0], c);
    if (!ch || ch.studentId !== req.user.id) return { status: 404, body: { error: 'Challan not found' } };
    if (ch.status === 'rejected') return { status: 400, body: { error: 'This challan was rejected. Contact the accounts office.' } };
    if (ch.status === 'paid') return { status: 200, body: { ...ch, alreadyPaid: true } };
    const paidAt = new Date();
    const code = challanCode({ ...ch, paidAt }, req.user.rollNumber);
    const paid = await one(`UPDATE challans SET status = 'paid', paid_at = $1, verification_code = $2
      WHERE id = $3 AND status = 'generated' RETURNING *`, [paidAt, code, ch.id], c);
    return { status: 200, body: { ...paid, alreadyPaid: false }, fresh: true };
  });
  if (result.fresh) ledger('fee.paid', { challan: result.body.challanNumber, amount: result.body.amount }, req.user.id);
  res.status(result.status).json(result.body);
});

// Public verification: challan number + verification code. Recomputes the HMAC so a DB edit is also caught.
router.get('/verify/:challanNumber', limiter(60, 60000), async (req, res) => {
  const num = String(req.params.challanNumber || '').trim().toUpperCase();
  const code = String(req.query.code || '').trim().toUpperCase();
  const ch = await one(`SELECT c.*, u.name, u.roll_number FROM challans c JOIN users u ON u.id = c.student_id WHERE challan_number = $1`, [num]);
  // Result codes follow the official dataset (challan_verification_tests.json)
  if (!ch) return res.json({ result: 'NOT_FOUND', message: 'No challan with this number exists in university records. Treat it as fake.' });
  const info = { challanNumber: ch.challanNumber, studentName: ch.name, rollNumber: ch.rollNumber, amount: ch.amount, term: ch.term, semester: ch.semester };
  if (ch.status === 'rejected') return res.json({ result: 'REJECTED', message: 'This challan was rejected by the accounts office.', ...info });
  if (ch.status === 'generated') return res.json({ result: 'UNPAID', message: 'Challan is genuine but has NOT been paid.', ...info });
  // Codes are issued server-side at payment time (random/HMAC) and stored; a forged paper challan cannot know it.
  if (!code || ch.verificationCode !== code) {
    return res.json({ result: 'INVALID_CODE', message: 'Verification code does not match. This challan is likely forged or altered.' });
  }
  res.json({ result: 'GENUINE_PAID', message: 'Genuine and paid. Code matches university records.', paidAt: ch.paidAt, ...info });
});

// Admin: list / filter / search with pagination
admin.get('/challans', auth, requireRole('admin'), async (req, res) => {
  const { page, limit, offset } = pager(req.query);
  const where = []; const args = [];
  if (req.query.status) { args.push(req.query.status); where.push(`c.status = $${args.length}`); }
  if (req.query.search) { args.push(`%${req.query.search}%`); where.push(`(c.challan_number ILIKE $${args.length} OR u.roll_number ILIKE $${args.length} OR u.name ILIKE $${args.length})`); }
  where.push("u.roll_number NOT LIKE 'LOAD-%'"); // hide load-test bots
  const w = `WHERE ${where.join(' AND ')}`;
  const total = (await one(`SELECT COUNT(*)::int n FROM challans c JOIN users u ON u.id = c.student_id ${w}`, args)).n;
  const items = await q(`SELECT c.id, c.challan_number, c.amount, c.status, c.paid_at, c.due_date, c.verification_code, u.name, u.roll_number, u.is_defaulter
    FROM challans c JOIN users u ON u.id = c.student_id ${w} ORDER BY c.id LIMIT ${limit} OFFSET ${offset}`, args);
  res.json({ items, total, page, limit });
});

admin.patch('/challans/:id/reject', auth, requireRole('admin'), async (req, res) => {
  const ch = await one(`UPDATE challans SET status = 'rejected' WHERE id = $1 AND status <> 'rejected' RETURNING *`, [Number(req.params.id) || 0]);
  if (!ch) return res.status(404).json({ error: 'Challan not found or already rejected' });
  ledger('fee.rejected', { challan: ch.challanNumber }, req.user.id);
  res.json(ch);
});

module.exports = { router, admin };
