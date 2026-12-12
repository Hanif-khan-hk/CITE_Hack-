const router = require('express').Router();
const bcrypt = require('bcryptjs');
const db = require('../db');
const { auth, sign, limiter } = require('../middleware');

const publicUser = (u) => ({ id: u.id, name: u.name, rollNumber: u.rollNumber, email: u.email, role: u.role, semester: u.semester, department: u.department, isDefaulter: !!u.isDefaulter, slotStart: u.slotStart });

router.post('/login', limiter(20, 60000), (req, res) => {
  const { identifier, password } = req.body || {};
  if (!identifier || !password) return res.status(400).json({ error: 'Roll number/email and password are required' });
  const u = db.prepare('SELECT * FROM users WHERE rollNumber = ? OR email = ?').get(identifier.trim(), identifier.trim().toLowerCase());
  if (!u || !bcrypt.compareSync(password, u.passwordHash)) return res.status(401).json({ error: 'Invalid roll number or password' });
  res.json({ token: sign(u), user: publicUser(u) });
});

router.get('/me', auth, (req, res) => {
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  if (!u) return res.status(401).json({ error: 'User not found' });
  res.json({ user: publicUser(u) });
});

module.exports = router;
