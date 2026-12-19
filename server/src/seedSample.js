// Adds (or removes) clearly-marked SAMPLE responses for testing the dashboard.
//   node src/seedSample.js          add 30 sample responses
//   node src/seedSample.js --remove delete every sample response
// Sample rows are identified by the email domain @sample.glixify.test
import { pool } from './db.js';

const DOMAIN = '@sample.glixify.test';

if (process.argv.includes('--remove')) {
  const { rowCount } = await pool.query('DELETE FROM feedback_responses WHERE email LIKE $1', ['%' + DOMAIN]);
  console.log(`Removed ${rowCount} sample responses.`);
  await pool.end();
  process.exit(0);
}

let seed = 42;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const pick = (a) => a[Math.floor(rnd() * a.length)];
const some = (a, min, max) => [...a].sort(() => rnd() - 0.5).slice(0, min + Math.floor(rnd() * (max - min + 1)));
const weighted = (items) => { const t = items.reduce((s, [, w]) => s + w, 0); let x = rnd() * t; for (const [v, w] of items) if ((x -= w) < 0) return v; return items[0][0]; };

const R4 = ['1 – Poor', '2 – Satisfactory', '3 – Good', '4 – Excellent'];
const names = ['Aarav Sharma', 'Priya Nair', 'Rohan Mehta', 'Ananya Iyer', 'Vikram Singh', 'Meera Krishnan', 'Karthik Raman', 'Sneha Patel', 'Arjun Reddy',
  'Divya Menon', 'Rahul Gupta', 'Kavya Pillai', 'Siddharth Rao', 'Isha Kapoor', 'Manish Verma', 'Lakshmi Narayan', 'Nikhil Joshi', 'Pooja Desai',
  'Aditya Kulkarni', 'Neha Bansal', 'Suresh Kumar', 'Anjali Das', 'Varun Malhotra', 'Shreya Ghosh', 'Harish Babu', 'Tanvi Shah', 'Deepak Chawla',
  'Ritu Agarwal', 'Gautam Bhatt', 'Sana Khan'];

const q1 = ['I completed my intended programme', 'I did not use the app regularly', 'I found the app difficult to use', 'I experienced CGM/wearable connectivity issues',
  'I did not receive sufficient guidance or follow-up', 'I found it difficult to follow the recommended programme', 'I was unable to dedicate sufficient time',
  'I switched to another health programme', 'I only intended to use the programme for a short period'];
const q4 = ['Better understanding of my glucose patterns', 'Improved food choices and eating habits', 'Better awareness of my metabolic health', 'Improved lifestyle habits',
  'Improved health markers (where measured)', 'Better understanding of how food, sleep and activity affect my health'];
const barriers = ['Time constraints or work commitments', 'Difficulty using the app', 'Difficulty maintaining food logs', 'Difficulty using or syncing the CGM/wearable',
  'Insufficient follow-up or engagement from the team', 'Difficulty following the recommended programme'];
const q6 = ['More personalised health recommendations', 'More actionable CGM insights and food-response analysis', 'Better integration of wearable and health data',
  'More frequent doctor/Health Advisor consultations', 'Better nutrition and dietary guidance', 'Easier-to-understand health reports', 'Better app experience and usability',
  'More frequent follow-ups and accountability'];
const q10 = ['Reduced subscription pricing', 'Flexible subscription options', 'More personalised health plans', 'Demonstrable progress in my health markers',
  'More regular doctor consultations', 'Better Health Advisor support and follow-ups', 'Improved app and device experience', 'Better CGM and wearable integration'];
const aspects = ['app', 'dashboard', 'cgm', 'insights', 'biomarkers', 'doctor', 'dha', 'support'];
const comments = ['The CGM sensor kept disconnecting.', 'Loved the insights but the price was high for me.', 'Doctor was great, app felt slow.', 'Would come back with a monthly plan.',
  'Good programme, just got busy at work.', '', '', 'More Hindi/regional language support please.', 'Reports were hard to understand.', ''];

const rows = [];
for (let i = 0; i < 30; i++) {
  // mood drives how positive each answer is, so the charts have a believable spread
  const mood = weighted([[4, 3], [3, 4], [2, 3], [1, 2]]);
  const rate = () => R4[Math.max(0, Math.min(3, mood - 1 + Math.floor(rnd() * 3) - 1))];
  const regular = weighted([['Consistently', mood >= 3 ? 3 : 1], ['Most of the time', 3], ['Occasionally', 3], ['Rarely', mood <= 2 ? 3 : 1]]);
  const contact = rnd() > 0.45 ? 'Yes' : 'No';
  const a = {
    q1: some(q1, 1, 3), q2: ['1 – Dissatisfied', '2 – Satisfied', '3 – Good', '4 – Excellent'][mood - 1],
    q3: Object.fromEntries(aspects.map((k) => [k, rate()])),
    q4: some(q4, 1, 3), q5: regular, q6: some(q6, 1, 4),
    q7: mood === 4 ? pick(['Excellent value for money', 'Good value for money']) : mood === 3 ? pick(['Good value for money', 'Fair value for money'])
      : mood === 2 ? pick(['Fair value for money', 'Poor value for money', 'Unable to assess']) : pick(['Poor value for money', 'Too expensive for my budget']),
    q8: pick(['Monthly subscription', 'Quarterly subscription', 'Six-month subscription', 'Annual subscription', 'Pay-as-you-go / modular services']),
    q9: mood >= 3 ? pick(['Yes, definitely', 'Yes, definitely', 'Maybe, depending on the improvements']) : mood === 2 ? pick(['Maybe, depending on the improvements', 'No']) : 'No',
    q10: some(q10, 1, 3), q11: pick(comments), q12: contact,
  };
  if (rnd() > 0.7) { a.q1.push('Other'); a.q1_other = pick(['Moved cities', 'Health issue', 'Company stopped reimbursing']); }
  if (mood <= 2) a.q2_comments = pick(['Expected more guidance.', 'Did not see results.', 'Support was slow to respond.']);
  if (a.q7.startsWith('Poor') || a.q7.startsWith('Too')) a.q7_comments = pick(['Price vs features.', 'Too costly for monthly use.']);
  if (['Occasionally', 'Rarely'].includes(regular)) a.q5_barriers = some(barriers, 1, 3);
  if (contact === 'Yes') { a.q12_method = pick(['Phone', 'WhatsApp', 'Email']); if (rnd() > 0.5) a.q12_details = '+91 9' + String(Math.floor(rnd() * 1e9)).padStart(9, '0'); }
  if (!a.q11) delete a.q11;

  const daysAgo = i < 4 ? 0 : i < 10 ? Math.floor(rnd() * 7) + 1 : i < 20 ? Math.floor(rnd() * 23) + 7 : Math.floor(rnd() * 60) + 30;
  const at = new Date(Date.now() - daysAgo * 864e5 - Math.floor(rnd() * 8 * 36e5));
  const n = names[i];
  rows.push([n, n.toLowerCase().replace(/[^a-z]+/g, '.') + DOMAIN, a, at]);
}

for (const [n, e, a, at] of rows) {
  await pool.query('INSERT INTO feedback_responses (name, email, answers, created_at) VALUES ($1,$2,$3,$4)', [n, e, a, at]);
}
console.log(`Added ${rows.length} sample responses (${DOMAIN}). Remove with: node src/seedSample.js --remove`);
await pool.end();
