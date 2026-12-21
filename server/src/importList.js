// Parses an uploaded user list (.csv or .xlsx) into [{ name, email }] rows.
import ExcelJS from 'exceljs';

export const NO_RECIPIENTS = 'No recipients with an email address were found in this file.';
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Minimal RFC-4180 CSV parser (quotes, escaped quotes, CRLF, embedded newlines).
function parseCsv(text) {
  text = text.replace(/^\uFEFF/, '');
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',' || c === ';' || c === '\t') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

const isXlsxFile = (buf, filename) => /\.xlsx$/i.test(filename) || (buf.length > 3 && buf[0] === 0x50 && buf[1] === 0x4b);

// Sheets in a workbook with their (non-empty) row counts. A .csv has no sheets: returns [].
export async function listSheets(buf, filename = '') {
  if (!isXlsxFile(buf, filename)) return [];
  try {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf);
    return wb.worksheets.map((ws, index) => {
      let rows = 0;
      ws.eachRow({ includeEmpty: false }, (r) => { if (r.hasValues) rows++; });
      return { index, name: ws.name, rows };
    });
  } catch {
    throw new Error('Could not read this file. Please upload a valid .csv or .xlsx file.');
  }
}

async function parseXlsx(buf, sheet = 0) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf);
  const ws = wb.worksheets[sheet];
  const rows = [];
  if (!ws) return rows;
  ws.eachRow({ includeEmpty: false }, (r) => {
    const vals = [];
    r.eachCell({ includeEmpty: true }, (c, n) => {
      let v = c.value;
      if (v && typeof v === 'object') v = v.text ?? v.result ?? (Array.isArray(v.richText) ? v.richText.map((t) => t.text).join('') : '');
      vals[n - 1] = String(v ?? '');
    });
    rows.push(Array.from(vals, (x) => x ?? ''));
  });
  return rows;
}

const norm = (s) => String(s).toLowerCase().replace(/[^a-z]/g, '');

const looksLikeHeaderless = (row) => row.some((c) => EMAIL_RE.test(String(c).trim()));
const colLabel = (i) => { let n = i + 1, s = ''; while (n > 0) { s = String.fromCharCode(65 + ((n - 1) % 26)) + s; n = Math.floor((n - 1) / 26); } return `Column ${s}`; };

const cells = (r) => r.filter((c) => String(c).trim() !== '').length;

// What the admin sees before importing: the heading row, the columns that hold data, a few sample rows and our best guess.
// `header` = index (among non-empty rows) of the heading row, -1 for none; detected when omitted.
export function inspect(rows, header) {
  rows = rows.filter((r) => r.some((c) => String(c).trim() !== ''));
  if (!rows.length) throw new Error(NO_RECIPIENTS);
  if (!Number.isInteger(header)) {
    if (looksLikeHeaderless(rows[0])) header = -1;
    else { // titles / notes above the table: the heading row is the widest of the first 10 rows
      let best = 0;
      rows.slice(0, 10).forEach((r, i) => { if (cells(r) > cells(rows[best])) best = i; });
      header = best;
    }
  }
  header = Math.min(header, rows.length - 1);
  const hasHeader = header >= 0, first = header + 1;
  const body = rows.slice(first, first + 200);
  const width = Math.max(...rows.slice(Math.max(header, 0), first + 200).map((r) => r.length));
  const label = (i) => (hasHeader && String(rows[header][i] ?? '').trim()) || colLabel(i);
  // keep only columns with a heading or some data, so empty spreadsheet columns do not clutter the list
  const cols = Array.from({ length: width }, (_, i) => i).filter((i) => (hasHeader && String(rows[header][i] ?? '').trim()) || body.some((r) => String(r[i] ?? '').trim()));
  const columns = cols.map((i) => ({ index: i, label: label(i) }));
  const head = columns.map((c) => norm(c.label));
  const at = (k) => columns[k]?.index ?? -1;
  let e = head.findIndex((h) => ['email', 'emailid', 'emailaddress', 'mail', 'emailids', 'mailid'].includes(h));
  if (e === -1) e = head.findIndex((h) => h.includes('mail'));
  if (e === -1) e = columns.findIndex((c) => body.slice(0, 20).some((r) => EMAIL_RE.test(String(r[c.index] ?? '').trim())));
  const emailCol = at(e);
  let nameCols = head.map((h, k) => (['name', 'fullname', 'username', 'membername', 'participantname', 'customername'].includes(h) ? at(k) : -1)).filter((i) => i >= 0).slice(0, 1);
  if (!nameCols.length) {
    const f = head.findIndex((h) => ['firstname', 'fname', 'givenname'].includes(h)), l = head.findIndex((h) => ['lastname', 'lname', 'surname', 'familyname'].includes(h));
    nameCols = [f, l].filter((k) => k >= 0).map(at);
  }
  if (!nameCols.length) nameCols = [head.findIndex((h) => h.includes('name'))].filter((k) => k >= 0).map(at);
  if (!nameCols.length) nameCols = [columns.find((c) => c.index !== emailCol)?.index ?? -1].filter((i) => i >= 0);
  const sample = body.slice(0, 3).map((r) => Object.fromEntries(columns.map((c) => [c.index, String(r[c.index] ?? '').trim()])));
  const topRows = rows.slice(0, 10).map((r, i) => ({ index: i, text: r.map((c) => String(c).trim()).filter(Boolean).slice(0, 4).join(' · ').slice(0, 90) }));
  return { header, hasHeader, columns, sample, topRows, total: rows.length - first, guess: { emailCol, nameCols } };
}

// rows -> { people: [{name,email,line}], invalid: [{line,reason,raw}] }
// `map` = { emailCol, nameCols: [..], header } picks the columns; several name columns are joined with a space.
export function extract(rows, map) {
  const info = inspect(rows, map?.header);
  rows = rows.filter((r) => r.some((c) => String(c).trim() !== ''));
  const emailCol = map?.emailCol ?? info.guess.emailCol;
  const nameCols = map?.nameCols?.length ? map.nameCols : info.guess.nameCols;
  if (!Number.isInteger(emailCol) || emailCol < 0) throw new Error(NO_RECIPIENTS + ' Choose which column holds the email address.');
  if (!nameCols.length) throw new Error('Choose which column holds the name.');
  const start = info.header + 1;
  const people = [], invalid = [];
  for (let i = start; i < rows.length; i++) {
    const r = rows[i];
    const name = nameCols.map((c) => String(r[c] ?? '').trim()).filter(Boolean).join(' ').replace(/\s+/g, ' ');
    const email = String(r[emailCol] ?? '').trim();
    const line = i + 1;
    if (!EMAIL_RE.test(email)) invalid.push({ line, reason: 'Invalid email', raw: `${name} <${email}>` });
    else if (!name) invalid.push({ line, reason: 'Missing name', raw: email });
    else people.push({ name: name.slice(0, 200), email: email.slice(0, 200), line });
  }
  return { people, invalid };
}

export async function readRows(buf, filename = '', sheet = 0) {
  const isXlsx = isXlsxFile(buf, filename);
  const looksBinary = !isXlsx && buf.subarray(0, 2000).includes(0);
  if (looksBinary || (!isXlsx && /\.(xls|pdf|docx?|pptx?|png|jpe?g|gif|zip)$/i.test(filename))) {
    throw new Error('Unsupported file. Please upload a .csv or .xlsx file with name and email columns.');
  }
  try {
    return isXlsx ? await parseXlsx(buf, sheet) : parseCsv(buf.toString('utf8'));
  } catch {
    throw new Error('Could not read this file. Please upload a valid .csv or .xlsx file.');
  }
}

export async function parseUserList(buf, filename = '', map, sheet = 0) {
  const result = extract(await readRows(buf, filename, sheet), map);
  if (!result.people.length) {
    const n = result.invalid.length;
    throw new Error(`${NO_RECIPIENTS}${n ? ` All ${n} row${n === 1 ? ' was' : 's were'} skipped (missing name or invalid email).` : ''}`);
  }
  return result;
}
