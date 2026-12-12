require('dotenv').config({ quiet: true });
const app = require('./app');
const db = require('./db');
// Auto-seed on first boot (fresh DB on a deploy host)
if (!db.prepare('SELECT COUNT(*) n FROM users').get().n) { require('./seed').seed(); console.log('Empty DB -> seeded'); }
const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`API running on http://localhost:${PORT}`));
