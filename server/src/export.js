import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import { sections, allQuestions } from '../public/questions.js';

const LOGO = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'glixify-logo-transparent.png');
const NAVY = '#0B2A5B';
const ORANGE = '#E8832A';
const CREAM = '#FFF7EF';
const SKY = '#F4F7FB';
const MUTE = '#6B7480';

/* ------------------------------------------------------------------ helpers */
const score = (v) => { const n = parseInt(v, 10); return Number.isFinite(n) ? n : null; };
const pct = (n, t) => (t ? Math.round((n / t) * 100) : 0);
const qno = (q) => (/^q\d+$/.test(q.id) ? q.id.toUpperCase() : '');

const LIKE = { liked: 'Liked it', avg: 'Average', not: 'Did not like' };
const likeOf = (r) => { const s = score(r.answers.q2); return s == null ? null : s >= 3 ? 'liked' : s === 2 ? 'avg' : 'not'; };
const overallText = (r) => { const k = likeOf(r); return k ? `${LIKE[k]} (${score(r.answers.q2)}/4)` : '-'; };
const rejoinText = (v) => (!v ? '-' : v === 'No' ? 'No' : v.startsWith('Maybe') ? 'Maybe' : 'Yes');

function answerText(q, a) {
  const v = a[q.id];
  const parts = [];
  if (q.type === 'multi') {
    if (Array.isArray(v) && v.length) parts.push(v.join('; '));
  } else if (q.type === 'grid') {
    const g = v || {};
    const lines = q.rows.filter(([k]) => g[k]).map(([k, label]) => `${label}: ${g[k]}`);
    if (lines.length) parts.push(lines.join('\n'));
  } else if (v) parts.push(String(v));
  if (a[q.id + '_other']) parts.push(`Other: ${a[q.id + '_other']}`);
  if (a[q.id + '_comments']) parts.push(`Comments: ${a[q.id + '_comments']}`);
  const fu = q.followUp;
  if (fu && fu.when.includes(v)) {
    const f = answerText(fu, a);
    if (f) parts.push(`${fu.label}\n${f}`);
    if (fu.extraText && a[fu.extraText.id]) parts.push(`${fu.extraText.label}: ${a[fu.extraText.id]}`);
  }
  return parts.join('\n');
}

export function summarise(rows) {
  const n = rows.length;
  const scores = rows.map((r) => score(r.answers.q2)).filter((x) => x != null);
  const rated = scores.length;
  const liked = rows.filter((r) => likeOf(r) === 'liked').length;
  const average = rows.filter((r) => likeOf(r) === 'avg').length;
  const not = rows.filter((r) => likeOf(r) === 'not').length;
  const yes = rows.filter((r) => r.answers.q9 === 'Yes, definitely').length;
  const maybe = rows.filter((r) => (r.answers.q9 || '').startsWith('Maybe')).length;
  const contact = rows.filter((r) => r.answers.q12 === 'Yes').length;
  return [
    ['Responses', String(n)],
    ['Average rating', rated ? `${(scores.reduce((a, b) => a + b, 0) / rated).toFixed(1)} / 4` : '-'],
    ['Liked it (Good / Excellent)', `${pct(liked, rated)}%  (${liked} of ${rated})`],
    ['Average (Satisfied)', `${pct(average, rated)}%  (${average} of ${rated})`],
    ['Did not like (Dissatisfied)', `${pct(not, rated)}%  (${not} of ${rated})`],
    ['Would rejoin (yes + maybe)', `${pct(yes + maybe, n)}%  (${yes} definitely, ${maybe} maybe)`],
    ['OK to contact', `${pct(contact, n)}%  (${contact})`],
  ];
}

/* ------------------------------------------------------------------ Excel */
export async function buildXlsx(rows, meta) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Glixify Feedback';
  wb.created = new Date();

  const ws = wb.addWorksheet('Responses', { views: [{ state: 'frozen', xSplit: 4, ySplit: 1 }] });
  const cols = [
    { header: 'S.No', key: 'sno', width: 6 },
    { header: 'Submitted', key: 'at', width: 20, style: { numFmt: 'dd mmm yyyy hh:mm' } },
    { header: 'Name', key: 'name', width: 22 },
    { header: 'Email', key: 'email', width: 30 },
    { header: 'Overall', key: 'overall', width: 18 },
    { header: 'Rejoin', key: 'rejoin', width: 10 },
    { header: 'Contact OK', key: 'contact', width: 11 },
    ...allQuestions.map((q) => ({
      header: `${qno(q)} – ${q.label}`, key: q.id, width: q.type === 'grid' ? 52 : q.type === 'text' ? 50 : 38,
    })),
  ];
  ws.columns = cols;
  rows.forEach((r, i) => {
    const row = {
      sno: i + 1, at: new Date(r.created_at), name: r.name, email: r.email,
      overall: overallText(r), rejoin: rejoinText(r.answers.q9), contact: r.answers.q12 || '-',
    };
    allQuestions.forEach((q) => { row[q.id] = answerText(q, r.answers); });
    ws.addRow(row);
  });
  const head = ws.getRow(1);
  head.height = 48;
  head.eachCell((c) => {
    c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0B2A5B' } };
    c.alignment = { vertical: 'middle', wrapText: true };
    c.border = { bottom: { style: 'medium', color: { argb: 'FFE8832A' } } };
  });
  ws.eachRow((row, n) => {
    if (n === 1) return;
    row.alignment = { vertical: 'top', wrapText: true };
    if (n % 2 === 0) row.eachCell((c) => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF4F7FB' } }; });
  });
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cols.length } };

  const sm = wb.addWorksheet('Summary');
  sm.columns = [{ width: 34 }, { width: 44 }];
  const img = wb.addImage({ buffer: fs.readFileSync(LOGO), extension: 'png' });
  for (let i = 1; i <= 5; i++) {
    const br = sm.getRow(i);
    br.height = 21;
    [1, 2].forEach((c) => { br.getCell(c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0B2A5B' } }; });
    br.commit?.();
  }
  sm.addImage(img, { tl: { col: 0.12, row: 1.1 }, ext: { width: 198, height: 67 } });
  sm.addRow(['Member Feedback Report']).font = { bold: true, size: 16, color: { argb: 'FF0B2A5B' } };
  sm.addRow([`Filter: ${meta.filterLabel}`]);
  sm.addRow([`Generated: ${new Date().toLocaleString()}`]);
  sm.addRow([]);
  summarise(rows).forEach(([k, v]) => {
    const r = sm.addRow([k, v]);
    r.getCell(1).font = { bold: true, color: { argb: 'FF0B2A5B' } };
  });
  return wb.xlsx.writeBuffer();
}

/* ------------------------------------------------------------------ PDF */
export function buildPdf(rows, meta, stream) {
  const doc = new PDFDocument({ size: 'A4', margin: 40, bufferPages: true, info: { Title: 'Glixify Member Feedback' } });
  doc.pipe(stream);
  const W = doc.page.width, L = 40, R = W - 40, CW = R - L;

  // header band
  doc.rect(0, 0, W, 86).fill(NAVY);
  doc.rect(0, 86, W, 4).fill(ORANGE);
  doc.image(LOGO, L, 12, { fit: [170, 62], align: 'left', valign: 'center' });
  const tx = L + 190;
  doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(19).text('Member Feedback Report', tx, 22, { width: R - tx, lineBreak: false });
  doc.fillColor('#c9d6ea').font('Helvetica').fontSize(8)
    .text(`Filter: ${meta.filterLabel}`, tx, 50, { width: R - tx, height: 10, lineBreak: false, ellipsis: true })
    .text(`Generated: ${new Date().toLocaleString()}`, tx, 62, { width: R - tx, lineBreak: false });

  // KPI boxes
  const k = summarise(rows);
  const boxes = [['Responses', k[0][1]], ['Average rating', k[1][1]], ['Liked it', k[2][1]], ['Did not like', k[4][1]], ['Would rejoin', k[5][1]]];
  const bw = (CW - 4 * 8) / 5;
  boxes.forEach(([label, val], i) => {
    const x = L + i * (bw + 8), y = 108;
    doc.roundedRect(x, y, bw, 58, 6).fill(SKY);
    doc.rect(x, y, bw, 3).fill(i === 2 ? '#1f9d6b' : i === 3 ? '#d64545' : NAVY);
    const [big, small] = val.split(/\s{2,}/);
    doc.fillColor(MUTE).font('Helvetica-Bold').fontSize(6.5).text(label.toUpperCase(), x + 8, y + 10, { width: bw - 16, height: 16 });
    doc.fillColor(NAVY).fontSize(15).text(big, x + 8, y + 24, { width: bw - 16, lineBreak: false });
    if (small) doc.fillColor(MUTE).font('Helvetica').fontSize(6.5).text(small, x + 8, y + 44, { width: bw - 16, lineBreak: false, ellipsis: true });
  });

  // line-item table
  const cols = [['S.No', 30], ['Submitted', 104], ['Name', 98], ['Email', 150], ['Overall', 82], ['Rejoin', 51]];
  const drawHead = (y) => {
    doc.rect(L, y, CW, 20).fill(NAVY);
    let x = L;
    cols.forEach(([t, w]) => { doc.fillColor('#fff').font('Helvetica-Bold').fontSize(8).text(t, x + 5, y + 6, { width: w - 8, lineBreak: false }); x += w; });
    return y + 20;
  };
  doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(12).text(`Responses (${rows.length})`, L, 182);
  let y = drawHead(202);
  if (!rows.length) doc.fillColor(MUTE).font('Helvetica').fontSize(9).text('No responses match the selected filters.', L, y + 10);
  rows.forEach((r, i) => {
    if (y > 790) { doc.addPage(); y = drawHead(40); }
    if (i % 2) doc.rect(L, y, CW, 19).fill(SKY);
    const cells = [String(i + 1), new Date(r.created_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }), r.name, r.email, overallText(r), rejoinText(r.answers.q9)];
    let x = L;
    cells.forEach((c, j) => {
      doc.fillColor('#1b2a41').font('Helvetica').fontSize(8).text(c, x + 5, y + 6, { width: cols[j][1] - 8, height: 10, lineBreak: false, ellipsis: true });
      x += cols[j][1];
    });
    y += 19;
  });

  // details
  if (rows.length) {
    doc.addPage();
    doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(14).text('Response details', L, 40);
    doc.moveDown(0.6);
    rows.forEach((r, i) => {
      if (doc.y > 690) doc.addPage();
      const top = doc.y;
      doc.rect(L, top, CW, 30).fill(NAVY);
      doc.rect(L, top, 4, 30).fill(ORANGE);
      doc.fillColor('#fff').font('Helvetica-Bold').fontSize(10).text(`#${i + 1}  ${r.name}`, L + 12, top + 5, { width: CW - 20, lineBreak: false, ellipsis: true });
      doc.fillColor('#c9d6ea').font('Helvetica').fontSize(8).text(`${r.email}   |   ${new Date(r.created_at).toLocaleString()}`, L + 12, top + 18, { width: CW - 20, lineBreak: false, ellipsis: true });
      doc.y = top + 38;
      sections.forEach((s) => {
        s.questions.forEach((q) => {
          const ans = answerText(q, r.answers) || 'Not answered';
          const label = `${qno(q)}  ${q.label}`;
          const need = doc.heightOfString(label, { width: CW - 10 }) + doc.heightOfString(ans, { width: CW - 22 }) + 20;
          if (doc.y + need > 790) doc.addPage();
          doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(8.5).text(label, L + 4, doc.y, { width: CW - 10 });
          doc.moveDown(0.15);
          doc.fillColor(ans === 'Not answered' ? '#9aa6b8' : '#1b2a41').font(ans === 'Not answered' ? 'Helvetica-Oblique' : 'Helvetica').fontSize(8.5)
            .text(ans, L + 14, doc.y, { width: CW - 22 });
          doc.moveDown(0.55);
        });
      });
      doc.moveDown(1);
    });
  }

  // page numbers
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    doc.page.margins.bottom = 0;
    doc.fillColor(MUTE).font('Helvetica').fontSize(7.5)
      .text(`Glixify Member Feedback  |  Page ${i + 1} of ${range.count}`, L, doc.page.height - 26, { width: CW, align: 'center', lineBreak: false });
  }
  doc.end();
}
