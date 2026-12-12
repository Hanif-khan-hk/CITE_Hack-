const express = require('express');
const cors = require('cors');

const app = express();
app.set('trust proxy', 1); // correct client IP behind a proxy for rate limiting
app.use(cors());
app.use(express.json({ limit: '200kb' }));

const fees = require('./routes/fees');
const { courses, regs } = require('./routes/registrations');
const exams = require('./routes/exams');
const results = require('./routes/results');
const { driverName } = require('./db');

app.get('/api/health', (req, res) => res.json({ ok: true, db: driverName, time: new Date() }));
app.use('/api/auth', require('./routes/auth'));
app.use('/api/fees', fees.router);
app.use('/api/courses', courses);
app.use('/api/registrations', regs);
app.use('/api/exams', exams.exams);
app.use('/api/results', results.results);
app.use('/api/admin', require('./routes/admin'), fees.admin, exams.admin, results.admin);

app.use('/api', (req, res) => res.status(404).json({ error: 'Route not found' }));
// Every unexpected error becomes a friendly JSON message, never a blank page or stack trace
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error(err);
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON body' });
  res.status(500).json({ error: 'Something went wrong on the server. Please retry in a moment.' });
});

module.exports = app;
