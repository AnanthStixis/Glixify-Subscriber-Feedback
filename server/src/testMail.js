// Checks the SMTP settings in .env by logging in only. No email is sent.
//   npm run test-mail
import nodemailer from 'nodemailer';
import 'dotenv/config';

const { SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASS, MAIL_FROM } = process.env;
if (!SMTP_HOST || !MAIL_FROM) { console.error('SMTP_HOST and MAIL_FROM must be set in .env'); process.exit(1); }
if (!/<[^<>@\s]+@[^<>\s]+>|^[^<>@\s]+@[^<>\s]+$/.test(MAIL_FROM)) {
  console.warn(`WARNING: MAIL_FROM must contain an email address, e.g. "Glixify <you@yourdomain.com>". Current value has none.`);
}
console.log(`Connecting to ${SMTP_HOST}:${SMTP_PORT || 587} (secure=${SMTP_SECURE || 'false'}) as ${SMTP_USER || '(no auth)'} ...`);
const t = nodemailer.createTransport({
  host: SMTP_HOST, port: Number(SMTP_PORT || 587), secure: String(SMTP_SECURE).toLowerCase() === 'true',
  auth: SMTP_USER ? { user: SMTP_USER, pass: SMTP_PASS } : undefined,
});
try {
  await t.verify();
  console.log('OK: the SMTP server accepted the login. You can send invitations.');
} catch (e) {
  console.error('FAILED:', e.message);
  process.exit(1);
}
