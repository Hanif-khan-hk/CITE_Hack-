const express = require('express');
const cors = require('cors');


const app = express();
app.set('trust proxy', 1); // correct client IP behind Vercel for rate limiting
app.use(cors());
app.use(express.json());

const fees = require('./routes/fees');
app.get('/api/health', (req, res) => res.json({ ok: true }));
app.use('/api/auth', require('./routes/auth'));
app.use('/api/fees', fees.router);
app.use('/api/admin', fees.admin);

app.use('/api', (req, res) => res.status(404).json({ error: 'Route not found' }));
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error(err);
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON body' });
  res.status(500).json({ error: 'Something went wrong on the server. Please retry.' });
});

module.exports = app;
