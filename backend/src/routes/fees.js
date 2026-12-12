const router = require('express').Router();
const admin = require('express').Router(); // mounted at /api/admin
const crypto = require('crypto');
const { q, one } = require('../db');
const { auth, requireRole, pager } = require('../middleware');

const currentChallan = (studentId) =>
  one('SELECT * FROM challans WHERE student_id = $1 ORDER BY semester DESC, id DESC LIMIT 1', [studentId]);

router.get('/my-challan', auth, requireRole('student'), async (req, res) => {
  const ch = await currentChallan(req.user.id);
  if (!ch) return res.status(404).json({ error: 'No challan generated for you yet' });
  const u = await one('SELECT is_defaulter FROM users WHERE id = $1', [req.user.id]);
  res.json({ ...ch, isDefaulter: u.isDefaulter });
});

// Idempotent simulated payment: the conditional UPDATE only succeeds once, so a double click / refresh changes nothing.
router.post('/pay/:challanId', auth, requireRole('student'), async (req, res) => {
  const ch = await one('SELECT * FROM challans WHERE id = $1', [Number(req.params.challanId) || 0]);
  if (!ch || ch.studentId !== req.user.id) return res.status(404).json({ error: 'Challan not found' });
  if (ch.status === 'rejected') return res.status(400).json({ error: 'This challan was rejected. Contact the accounts office.' });
  const code = crypto.randomBytes(4).toString('hex').toUpperCase();
  const paid = await one(`UPDATE challans SET status = 'paid', paid_at = now(), verification_code = $1
    WHERE id = $2 AND status = 'generated' RETURNING *`, [code, ch.id]);
  res.json(paid ? { ...paid, alreadyPaid: false } : { ...(await one('SELECT * FROM challans WHERE id = $1', [ch.id])), alreadyPaid: true });
});

// Public verification: challan number + verification code
router.get('/verify/:challanNumber', async (req, res) => {
  const ch = await one(`SELECT c.*, u.name, u.roll_number FROM challans c JOIN users u ON u.id = c.student_id WHERE challan_number = $1`,
    [req.params.challanNumber.trim()]);
  const code = String(req.query.code || '').trim().toUpperCase();
  if (!ch) return res.json({ result: 'invalid', message: 'No challan with this number exists' });
  const info = { challanNumber: ch.challanNumber, studentName: ch.name, rollNumber: ch.rollNumber, amount: ch.amount, semester: ch.semester };
  if (ch.status === 'rejected') return res.json({ result: 'rejected', message: 'Challan was rejected by admin', ...info });
  if (ch.status === 'generated') return res.json({ result: 'unpaid', message: 'Challan exists but is not paid', ...info });
  if (ch.verificationCode !== code) return res.json({ result: 'invalid', message: 'Verification code does not match - possible fake challan' });
  res.json({ result: 'genuine-paid', message: 'Genuine and paid', paidAt: ch.paidAt, ...info });
});

// Admin: list / filter / search with pagination
admin.get('/challans', auth, requireRole('admin'), async (req, res) => {
  const { page, limit, offset } = pager(req.query);
  const where = []; const args = [];
  if (req.query.status) { args.push(req.query.status); where.push(`c.status = $${args.length}`); }
  if (req.query.search) { args.push(`%${req.query.search}%`); where.push(`(c.challan_number ILIKE $${args.length} OR u.roll_number ILIKE $${args.length} OR u.name ILIKE $${args.length})`); }
  const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const total = (await one(`SELECT COUNT(*)::int n FROM challans c JOIN users u ON u.id = c.student_id ${w}`, args)).n;
  const items = await q(`SELECT c.id, c.challan_number, c.amount, c.status, c.paid_at, c.due_date, u.name, u.roll_number
    FROM challans c JOIN users u ON u.id = c.student_id ${w} ORDER BY c.id LIMIT ${limit} OFFSET ${offset}`, args);
  res.json({ items, total, page });
});

admin.patch('/challans/:id/reject', auth, requireRole('admin'), async (req, res) => {
  const ch = await one(`UPDATE challans SET status = 'rejected' WHERE id = $1 RETURNING *`, [Number(req.params.id) || 0]);
  if (!ch) return res.status(404).json({ error: 'Challan not found' });
  res.json(ch);
});

module.exports = { router, admin };
