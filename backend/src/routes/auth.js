const router = require('express').Router();
const bcrypt = require('bcryptjs');
const { q, one } = require('../db');
const { auth, sign, limiter } = require('../middleware');

const publicUser = (u) => ({ id: u.id, name: u.name, rollNumber: u.rollNumber, email: u.email, role: u.role, semester: u.semester, department: u.department, isDefaulter: u.isDefaulter, slotStart: u.slotStart });

// Standard login: roll number or email + bcrypt-hashed password (rate limited)
router.post('/login', limiter(10, 60000, 'login'), async (req, res) => {
  const { identifier, password } = req.body || {};
  if (!identifier || !password) return res.status(400).json({ error: 'Roll number/email and password are required' });
  const id = String(identifier).trim();
  const u = await one('SELECT * FROM users WHERE roll_number = $1 OR email = $2', [id.toUpperCase(), id.toLowerCase()]);
  if (!u || !bcrypt.compareSync(String(password), u.passwordHash)) return res.status(401).json({ error: 'Invalid roll number or password' });
  res.json({ token: sign(u), user: publicUser(u) });
});

// Demo "portal" sign-in: pick a portal (and optionally a seeded persona) without typing credentials.
// Still issues a normal signed JWT, so every protected route and role check works exactly the same.
// Turn off for production with PORTAL_LOGIN=0.
const portalEnabled = () => process.env.PORTAL_LOGIN !== '0';

router.get('/portal-accounts', async (req, res) => {
  if (!portalEnabled()) return res.json({ enabled: false, students: [] });
  const students = await q(`SELECT u.id, u.name, u.roll_number, u.is_defaulter, u.slot_start, c.status AS fee_status
    FROM users u LEFT JOIN LATERAL (SELECT status FROM challans WHERE student_id = u.id ORDER BY id DESC LIMIT 1) c ON TRUE
    WHERE u.role = 'student' AND u.roll_number NOT LIKE 'LOAD-%' ORDER BY u.roll_number LIMIT 20`);
  res.json({ enabled: true, students });
});

router.post('/portal', limiter(60, 60000), async (req, res) => {
  if (!portalEnabled()) return res.status(403).json({ error: 'Portal sign-in is disabled. Use roll number and password.' });
  const { role, userId } = req.body || {};
  if (!['student', 'admin'].includes(role)) return res.status(400).json({ error: 'Choose the Student or Admin portal' });
  const u = userId
    ? await one('SELECT * FROM users WHERE id = $1 AND role = $2', [Number(userId) || 0, role])
    : await one('SELECT * FROM users WHERE role = $1 ORDER BY id LIMIT 1', [role]);
  if (!u) return res.status(404).json({ error: 'No account found for this portal. Run the seed script first.' });
  res.json({ token: sign(u), user: publicUser(u) });
});

router.get('/me', auth, async (req, res) => {
  const u = await one('SELECT * FROM users WHERE id = $1', [req.user.id]);
  if (!u) return res.status(401).json({ error: 'User not found' });
  res.json({ user: publicUser(u) });
});

module.exports = router;
