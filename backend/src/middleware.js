const jwt = require('jsonwebtoken');
const { rateLimit, ipKeyGenerator } = require('express-rate-limit');

const SECRET = () => process.env.JWT_SECRET || 'dev_secret';

function auth(req, res, next) {
  const token = (req.headers.authorization || '').replace('Bearer ', '');
  if (!token) return res.status(401).json({ error: 'Please log in' });
  try {
    req.user = jwt.verify(token, SECRET());
    next();
  } catch {
    res.status(401).json({ error: 'Session expired, please log in again' });
  }
}

const requireRole = (...roles) => (req, res, next) =>
  roles.includes(req.user.role) ? next() : res.status(403).json({ error: 'Access denied' });

const sign = (u) => jwt.sign({ id: u.id, role: u.role, semester: u.semester, rollNumber: u.rollNumber }, SECRET(), { expiresIn: '8h' });

// keyBy: 'ip' (default), 'user' (logged-in user id) or 'login' (ip + identifier: stops brute force on one account)
const limiter = (max, windowMs, keyBy = 'ip') => rateLimit({
  windowMs, max, standardHeaders: true, legacyHeaders: false,
  skip: () => process.env.NODE_ENV === 'test' || process.env.DISABLE_RATE_LIMIT === '1',
  keyGenerator: (req) => (keyBy === 'user' || keyBy === true ? `u${req.user?.id}`
    : keyBy === 'login' ? `${ipKeyGenerator(req.ip)}:${String(req.body?.identifier || '').toLowerCase()}` : ipKeyGenerator(req.ip)),
  message: { error: 'Too many requests, please wait a moment and retry' },
});

// Pagination helper: returns { limit, offset, page }
const pager = (q) => {
  const page = Math.max(1, parseInt(q.page) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(q.limit) || 20));
  return { page, limit, offset: (page - 1) * limit };
};

// Grading scale from the official dataset (backend/data/grading_scale.json), highest first
const GRADES = require('../data/grading_scale.json').sort((a, b) => b.minMarks - a.minMarks);
const grade = (pct) => { const g = GRADES.find((x) => pct >= x.minMarks); return { grade: g.grade, points: g.gradePoints }; };

const toCsv = (rows) => {
  if (!rows.length) return '';
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const keys = Object.keys(rows[0]);
  return [keys.join(','), ...rows.map((r) => keys.map((k) => esc(r[k])).join(','))].join('\n');
};

module.exports = { auth, requireRole, sign, limiter, pager, grade, GRADES, toCsv };
