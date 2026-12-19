import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import 'dotenv/config';
import { pool } from './db.js';
import { buildXlsx, buildPdf } from './export.js';

const app = express();
app.use(express.json({ limit: '200kb' }));
// Static pages: / -> index.html, /admin -> admin.html
app.use(express.static(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public'), { extensions: ['html'] }));

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

app.get('/api/health', (_req, res) => res.json({ ok: true }));

app.post('/api/feedback', async (req, res) => {
  const { name, email, answers } = req.body || {};
  const n = typeof name === 'string' ? name.trim() : '';
  const e = typeof email === 'string' ? email.trim() : '';
  if (!n) return res.status(400).json({ error: 'Name is required.' });
  if (!EMAIL_RE.test(e)) return res.status(400).json({ error: 'A valid email is required.' });
  if (answers && typeof answers !== 'object') return res.status(400).json({ error: 'Invalid answers.' });
  try {
    const { rows } = await pool.query(
      'INSERT INTO feedback_responses (name, email, answers) VALUES ($1,$2,$3) RETURNING id',
      [n.slice(0, 200), e.slice(0, 200), answers || {}]
    );
    res.status(201).json({ id: rows[0].id });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not save your response.' });
  }
});

app.get('/api/admin/responses', async (_req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT id, name, email, answers, created_at FROM feedback_responses ORDER BY created_at DESC'
    );
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Database error.' });
  }
});

// Export exactly the rows the dashboard is showing (client sends the filtered ids)
app.post('/api/admin/export/:format', async (req, res) => {
  const { format } = req.params;
  const { ids, filterLabel } = req.body || {};
  if (!['xlsx', 'pdf'].includes(format) || !Array.isArray(ids)) return res.status(400).json({ error: 'Bad request.' });
  const order = ids.map(Number).filter(Number.isInteger);
  const meta = { filterLabel: String(filterLabel || 'All time').slice(0, 200) };
  try {
    const { rows } = await pool.query(
      'SELECT id, name, email, answers, created_at FROM feedback_responses WHERE id = ANY($1::int[])', [order]
    );
    rows.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
    const stamp = new Date().toISOString().slice(0, 10);
    if (format === 'xlsx') {
      const buf = await buildXlsx(rows, meta);
      res.set({ 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': `attachment; filename="glixify-feedback-${stamp}.xlsx"` });
      return res.send(Buffer.from(buf));
    }
    res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="glixify-feedback-${stamp}.pdf"` });
    buildPdf(rows, meta, res);
  } catch (err) {
    console.error(err);
    if (!res.headersSent) res.status(500).json({ error: 'Export failed.' });
  }
});

const port = Number(process.env.PORT || 4000);
app.listen(port, () => console.log(`Listening on http://localhost:${port}`));
