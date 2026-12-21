import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import 'dotenv/config';
import { pool } from './db.js';
import crypto from 'node:crypto';
import { buildXlsx, buildPdf } from './export.js';
import { parseUserList, readRows, inspect, listSheets, EMAIL_RE } from './importList.js';
import { sendInvite, render as renderMail, linkFor, mailConfigured, baseUrl, DEFAULT_SUBJECT, DEFAULT_MESSAGE, TEMPLATES } from './mailer.js';

const app = express();
app.use(express.json({ limit: '200kb' }));

// Optional HTTP Basic login for the admin pages and APIs (enabled when ADMIN_PASSWORD is set).
app.use((req, res, next) => {
  const pw = process.env.ADMIN_PASSWORD;
  if (!pw || !/^\/(admin|invites)(\.html)?(\/|$)|^\/api\/admin\//i.test(req.path)) return next();
  const [u, ...rest] = Buffer.from((req.headers.authorization || '').replace(/^Basic /i, ''), 'base64').toString().split(':');
  const same = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
  if (same(u || '', process.env.ADMIN_USER || 'admin') && same(rest.join(':'), pw)) return next();
  res.set('WWW-Authenticate', 'Basic realm="Glixify admin"').status(401).send('Authentication required.');
});
app.get(['/invites', '/invites.html'], (_req, res) => res.redirect('/admin#invitations'));
// Static pages: / -> index.html, /admin -> admin.html, /invites -> invites.html
app.use(express.static(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public'), { extensions: ['html'] }));

app.get('/api/health', (_req, res) => res.json({ ok: true }));

// Feedback link landing: who is this link for, and have they already responded?
app.get('/api/invite/:token', async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT i.name, EXISTS (SELECT 1 FROM feedback_responses f WHERE f.invitee_id = i.id) AS submitted
         FROM invitees i WHERE i.token = $1`, [req.params.token]);
    if (!rows.length) return res.status(404).json({ error: 'This feedback link is not valid.' });
    res.json(rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Something went wrong. Please try again.' });
  }
});

app.post('/api/feedback', async (req, res) => {
  const { token, answers } = req.body || {};
  if (typeof token !== 'string' || !token) return res.status(400).json({ error: 'This feedback link is not valid.' });
  if (answers && typeof answers !== 'object') return res.status(400).json({ error: 'Invalid answers.' });
  try {
    const inv = await pool.query('SELECT id, name, email FROM invitees WHERE token = $1', [token]);
    if (!inv.rows.length) return res.status(404).json({ error: 'This feedback link is not valid.' });
    const { id, name, email } = inv.rows[0];
    const { rows } = await pool.query(
      'INSERT INTO feedback_responses (name, email, answers, invitee_id) VALUES ($1,$2,$3,$4) RETURNING id',
      [name, email, answers || {}, id]
    );
    res.status(201).json({ id: rows[0].id });
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'Feedback has already been submitted for this link. Thank you!' });
    console.error(err);
    res.status(500).json({ error: 'Could not save your response.' });
  }
});

/* ---------------------------------------------------------------- invitees (admin) */
const INVITEE_COLS = `i.id, i.name, i.email, i.token, i.email_status, i.sent_at, i.send_count, i.last_error, i.created_at,
  (SELECT max(f.created_at) FROM feedback_responses f WHERE f.invitee_id = i.id) AS responded_at`;

app.get('/api/admin/invitees', async (_req, res) => {
  try {
    const { rows } = await pool.query(`SELECT ${INVITEE_COLS} FROM invitees i ORDER BY i.created_at DESC, i.id DESC`);
    res.json({
      mailConfigured: mailConfigured(), baseUrl: baseUrl(), defaults: { subject: DEFAULT_SUBJECT, message: DEFAULT_MESSAGE }, templates: TEMPLATES,
      invitees: rows.map(({ token, ...r }) => ({ ...r, link: linkFor(token) })),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Database error.' });
  }
});

// Upload a .csv / .xlsx of name + email. Existing emails are left untouched (same link is kept).
// Step 1 of an upload: which sheets does the workbook have? (empty list for a .csv)
app.post('/api/admin/invitees/sheets', express.raw({ type: '*/*', limit: '5mb' }), async (req, res) => {
  if (!Buffer.isBuffer(req.body) || !req.body.length) return res.status(400).json({ error: 'The file is empty. Please upload a .csv or .xlsx file.' });
  try {
    res.json({ sheets: await listSheets(req.body, String(req.query.filename || '')) });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Step 2 of an upload: read the file and report its columns so the admin can map name / email.
app.post('/api/admin/invitees/columns', express.raw({ type: '*/*', limit: '5mb' }), async (req, res) => {
  if (!Buffer.isBuffer(req.body) || !req.body.length) return res.status(400).json({ error: 'The file is empty. Please upload a .csv or .xlsx file.' });
  try {
    res.json(inspect(await readRows(req.body, String(req.query.filename || ''), Number(req.query.sheet) || 0), req.query.header === undefined ? undefined : Number(req.query.header)));
  } catch (err) {
    res.status(400).json({ error: err.message || 'Could not read the file.' });
  }
});

app.post('/api/admin/invitees/import', express.raw({ type: '*/*', limit: '5mb' }), async (req, res) => {
  if (!Buffer.isBuffer(req.body) || !req.body.length) return res.status(400).json({ error: 'The file is empty. Please upload a .csv or .xlsx file with name and email columns.' });
  let parsed;
  try {
    const emailCol = req.query.email === undefined ? undefined : Number(req.query.email);
    const nameCols = String(req.query.name || '').split(',').filter((x) => x !== '').map(Number).filter(Number.isInteger);
    parsed = await parseUserList(req.body, String(req.query.filename || ''), emailCol === undefined ? undefined : { emailCol, nameCols, header: req.query.header === undefined ? undefined : Number(req.query.header) }, Number(req.query.sheet) || 0);
  } catch (err) {
    return res.status(400).json({ error: err.message || 'Could not read the file.' });
  }
  const seen = new Set();
  const added = [], duplicates = [], invalid = [...parsed.invalid];
  try {
    for (const p of parsed.people) {
      const key = p.email.toLowerCase();
      if (seen.has(key)) { duplicates.push({ line: p.line, email: p.email, reason: 'Repeated in file' }); continue; }
      seen.add(key);
      const token = crypto.randomBytes(18).toString('base64url');
      const { rowCount } = await pool.query(
        'INSERT INTO invitees (name, email, token) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [p.name, p.email, token]);
      if (rowCount) added.push(p.email); else duplicates.push({ line: p.line, email: p.email, reason: 'Already in the list' });
    }
    res.json({ added: added.length, duplicates, invalid });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Import failed.' });
  }
});

// Add one person by hand (name + email).
app.post('/api/admin/invitees', async (req, res) => {
  const name = String(req.body?.name ?? '').trim().replace(/\s+/g, ' ').slice(0, 200);
  const email = String(req.body?.email ?? '').trim().slice(0, 200);
  if (!name) return res.status(400).json({ error: 'Enter a name.' });
  if (!EMAIL_RE.test(email)) return res.status(400).json({ error: 'Enter a valid email address.' });
  try {
    const token = crypto.randomBytes(18).toString('base64url');
    const { rows } = await pool.query('INSERT INTO invitees (name, email, token) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING id', [name, email, token]);
    if (!rows.length) return res.status(409).json({ error: `${email} is already in the list.` });
    res.status(201).json({ id: rows[0].id });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Database error.' });
  }
});

// Remove several people at once. Feedback they already submitted is kept (invitee_id is just unlinked).
app.post('/api/admin/invitees/delete', async (req, res) => {
  const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(Number).filter(Number.isInteger) : [];
  if (!ids.length) return res.status(400).json({ error: 'Select at least one person.' });
  try {
    const { rowCount } = await pool.query('DELETE FROM invitees WHERE id = ANY($1::int[])', [ids]);
    res.json({ removed: rowCount });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Database error.' });
  }
});

app.delete('/api/admin/invitees/:id', async (req, res) => {
  try {
    await pool.query('DELETE FROM invitees WHERE id = $1', [Number(req.params.id) || 0]);
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Database error.' });
  }
});

// Send invitation emails to the given invitee ids (the page sends them in batches of a few dozen).
app.post('/api/admin/invitees/send', async (req, res) => {
  const { ids, subject, message, template } = req.body || {};
  if (!Array.isArray(ids) || !ids.length) return res.status(400).json({ error: 'Select at least one person.' });
  if (ids.length > 50) return res.status(400).json({ error: 'Send at most 50 emails per request.' });
  if (!mailConfigured()) return res.status(400).json({ error: 'Email is not configured on the server (SMTP_* and MAIL_FROM in .env).' });
  try {
    const { rows } = await pool.query('SELECT id, name, email, token FROM invitees WHERE id = ANY($1::int[])', [ids.map(Number).filter(Number.isInteger)]);
    const results = [];
    const sendOne = async (p) => {
      try {
        await sendInvite(p, subject, message, template);
        await pool.query("UPDATE invitees SET email_status='sent', sent_at=now(), send_count=send_count+1, last_error=NULL WHERE id=$1", [p.id]);
        results.push({ id: p.id, ok: true });
      } catch (err) {
        await pool.query("UPDATE invitees SET email_status='failed', last_error=$2 WHERE id=$1", [p.id, String(err.message).slice(0, 500)]);
        results.push({ id: p.id, ok: false, error: err.message });
      }
    };
    for (let i = 0; i < rows.length; i += 3) await Promise.all(rows.slice(i, i + 3).map(sendOne));
    res.json({ results });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Sending failed.' });
  }
});

// HTML preview of the invitation email, rendered with a sample recipient.
app.post('/api/admin/invitees/preview', (req, res) => {
  const { subject, message, template } = req.body || {};
  res.json(renderMail(message, subject, { name: 'Jane Doe', token: 'SAMPLE-LINK' }, template));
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
