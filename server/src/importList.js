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

async function parseXlsx(buf) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf);
  const ws = wb.worksheets[0];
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

// rows -> { people: [{name,email,line}], invalid: [{line,reason,raw}] }
export function extract(rows) {
  rows = rows.filter((r) => r.some((c) => String(c).trim() !== ''));
  if (!rows.length) throw new Error(NO_RECIPIENTS);
  const head = rows[0].map(norm);
  let nameCol = head.findIndex((h) => ['name', 'fullname', 'username', 'membername'].includes(h));
  let emailCol = head.findIndex((h) => ['email', 'emailid', 'emailaddress', 'mail', 'emailids'].includes(h));
  let start = 1;
  if (emailCol === -1) {
    // No recognisable header row: find the column that looks like emails, name = the other first column
    const first = rows[0];
    emailCol = first.findIndex((c) => EMAIL_RE.test(String(c).trim()));
    if (emailCol === -1) throw new Error(NO_RECIPIENTS + ' The file needs an "email" column, for example a header row of: name, email.');
    nameCol = first.findIndex((_, i) => i !== emailCol);
    start = 0;
  } else if (nameCol === -1) {
    nameCol = rows[0].findIndex((_, i) => i !== emailCol);
  }
  const people = [], invalid = [];
  for (let i = start; i < rows.length; i++) {
    const r = rows[i];
    const name = String(r[nameCol] ?? '').trim();
    const email = String(r[emailCol] ?? '').trim();
    const line = i + 1;
    if (!EMAIL_RE.test(email)) invalid.push({ line, reason: 'Invalid email', raw: `${name} <${email}>` });
    else if (!name) invalid.push({ line, reason: 'Missing name', raw: email });
    else people.push({ name: name.slice(0, 200), email: email.slice(0, 200), line });
  }
  return { people, invalid };
}

export async function parseUserList(buf, filename = '') {
  const isXlsx = /\.xlsx$/i.test(filename) || (buf.length > 3 && buf[0] === 0x50 && buf[1] === 0x4b);
  const looksBinary = !isXlsx && buf.subarray(0, 2000).includes(0);
  if (looksBinary || (!isXlsx && /\.(xls|pdf|docx?|pptx?|png|jpe?g|gif|zip)$/i.test(filename))) {
    throw new Error('Unsupported file. Please upload a .csv or .xlsx file with name and email columns.');
  }
  let rows;
  try {
    rows = isXlsx ? await parseXlsx(buf) : parseCsv(buf.toString('utf8'));
  } catch {
    throw new Error('Could not read this file. Please upload a valid .csv or .xlsx file.');
  }
  const result = extract(rows);
  if (!result.people.length) {
    const n = result.invalid.length;
    throw new Error(`${NO_RECIPIENTS}${n ? ` All ${n} row${n === 1 ? ' was' : 's were'} skipped (missing name or invalid email).` : ''}`);
  }
  return result;
}
