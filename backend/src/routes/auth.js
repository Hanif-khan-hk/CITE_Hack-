const router = require('express').Router();
const bcrypt = require('bcryptjs');
const { one } = require('../db');
const { auth, sign, limiter } = require('../middleware');

const publicUser = (u) => ({ id: u.id, name: u.name, rollNumber: u.rollNumber, email: u.email, role: u.role, semester: u.semester, department: u.department, isDefaulter: u.isDefaulter, slotStart: u.slotStart, slotEnd: u.slotEnd });

router.post('/login', limiter(10, 60000, 'login'), async (req, res) => {
  const { identifier, password } = req.body || {};
  if (!identifier || !password) return res.status(400).json({ error: 'Roll number/email and password are required' });
  const id = String(identifier).trim();
  const u = await one('SELECT * FROM users WHERE roll_number = $1 OR email = $2', [id, id.toLowerCase()]);
  if (!u || !bcrypt.compareSync(password, u.passwordHash)) return res.status(401).json({ error: 'Invalid roll number or password' });
  res.json({ token: sign(u), user: publicUser(u) });
});

router.get('/me', auth, async (req, res) => {
  const u = await one('SELECT * FROM users WHERE id = $1', [req.user.id]);
  if (!u) return res.status(401).json({ error: 'User not found' });
  res.json({ user: publicUser(u) });
});

module.exports = router;
