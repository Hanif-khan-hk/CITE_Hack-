const router = require('express').Router();
const admin = require('express').Router(); // mounted at /api/admin
const crypto = require('crypto');
const db = require('../db');
const { auth, requireRole, pager } = require('../middleware');

const currentChallan = (studentId) =>
  db.prepare('SELECT * FROM challans WHERE studentId = ? ORDER BY semester DESC, id DESC LIMIT 1').get(studentId);

router.get('/my-challan', auth, requireRole('student'), (req, res) => {
  const ch = currentChallan(req.user.id);
  if (!ch) return res.status(404).json({ error: 'No challan generated for you yet' });
  const u = db.prepare('SELECT isDefaulter FROM users WHERE id = ?').get(req.user.id);
  res.json({ ...ch, isDefaulter: !!u.isDefaulter });
});

// Idempotent simulated payment: conditional UPDATE means a second click / refresh changes nothing.
router.post('/pay/:challanId', auth, requireRole('student'), (req, res) => {
  const ch = db.prepare('SELECT * FROM challans WHERE id = ?').get(req.params.challanId);
  if (!ch || ch.studentId !== req.user.id) return res.status(404).json({ error: 'Challan not found' });
  if (ch.status === 'rejected') return res.status(400).json({ error: 'This challan was rejected. Contact the accounts office.' });
  const code = crypto.randomBytes(4).toString('hex').toUpperCase();
  const r = db.prepare("UPDATE challans SET status = 'paid', paidAt = ?, verificationCode = ? WHERE id = ? AND status = 'generated'")
    .run(new Date().toISOString(), code, ch.id);
  const updated = db.prepare('SELECT * FROM challans WHERE id = ?').get(ch.id);
  res.json({ ...updated, alreadyPaid: r.changes === 0 });
});

// Public verification: challan number + verification code
router.get('/verify/:challanNumber', (req, res) => {
  const ch = db.prepare('SELECT c.*, u.name, u.rollNumber FROM challans c JOIN users u ON u.id = c.studentId WHERE challanNumber = ?')
    .get(req.params.challanNumber.trim());
  const code = (req.query.code || '').trim().toUpperCase();
  if (!ch) return res.json({ result: 'invalid', message: 'No challan with this number exists' });
  const info = { challanNumber: ch.challanNumber, studentName: ch.name, rollNumber: ch.rollNumber, amount: ch.amount, semester: ch.semester };
  if (ch.status === 'rejected') return res.json({ result: 'rejected', message: 'Challan was rejected by admin', ...info });
  if (ch.status === 'generated') return res.json({ result: 'unpaid', message: 'Challan exists but is not paid', ...info });
  if (ch.verificationCode !== code) return res.json({ result: 'invalid', message: 'Verification code does not match — possible fake challan' });
  res.json({ result: 'genuine-paid', message: 'Genuine and paid', paidAt: ch.paidAt, ...info });
});

// Admin: list/filter + reject
admin.get('/challans', auth, requireRole('admin'), (req, res) => {
  const { page, limit, offset } = pager(req.query);
  const where = []; const args = [];
  if (req.query.status) { where.push('c.status = ?'); args.push(req.query.status); }
  if (req.query.search) { where.push('(c.challanNumber LIKE ? OR u.rollNumber LIKE ? OR u.name LIKE ?)'); const s = `%${req.query.search}%`; args.push(s, s, s); }
  const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const total = db.prepare(`SELECT COUNT(*) n FROM challans c JOIN users u ON u.id = c.studentId ${w}`).get(...args).n;
  const items = db.prepare(`SELECT c.id, c.challanNumber, c.amount, c.status, c.paidAt, c.dueDate, u.name, u.rollNumber
    FROM challans c JOIN users u ON u.id = c.studentId ${w} ORDER BY c.id LIMIT ? OFFSET ?`).all(...args, limit, offset);
  res.json({ items, total, page });
});

admin.patch('/challans/:id/reject', auth, requireRole('admin'), (req, res) => {
  const r = db.prepare("UPDATE challans SET status = 'rejected' WHERE id = ?").run(req.params.id);
  if (!r.changes) return res.status(404).json({ error: 'Challan not found' });
  res.json(db.prepare('SELECT * FROM challans WHERE id = ?').get(req.params.id));
});

module.exports = { router, admin };
