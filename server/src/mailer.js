import nodemailer from 'nodemailer';
import 'dotenv/config';

export const DEFAULT_SUBJECT = 'We would love your feedback on Glixify';
export const DEFAULT_MESSAGE = `Hi {{name}},

Thank you for being part of Glixify. We would like to understand your experience and what we can do better. It takes about 5-7 minutes.

Please share your feedback using your personal link:
{{link}}

This link is unique to you, so please do not forward it.

Thank you,
Team Glixify`;

export const baseUrl = () => (process.env.PUBLIC_BASE_URL || `http://localhost:${process.env.PORT || 4000}`).replace(/\/+$/, '');
export const linkFor = (token) => `${baseUrl()}/?t=${encodeURIComponent(token)}`;

export const mailConfigured = () => Boolean(process.env.SMTP_HOST && process.env.MAIL_FROM);

let transport;
function getTransport() {
  if (!mailConfigured()) throw new Error('Email is not configured. Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS and MAIL_FROM in .env.');
  transport ??= nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: String(process.env.SMTP_SECURE).toLowerCase() === 'true',
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
    pool: true,
    maxConnections: 3,
  });
  return transport;
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function render(message, subject, person) {
  const link = linkFor(person.token);
  const fill = (s) => s.replaceAll('{{name}}', person.name);
  let body = fill(String(message || DEFAULT_MESSAGE));
  if (!body.includes('{{link}}')) body += '\n\n{{link}}';
  const text = body.replaceAll('{{link}}', link);

  const html = esc(body).split(/\n{2,}/).map((p) => {
    const inner = p.replace(/\n/g, '<br>').replaceAll('{{link}}', `<a href="${esc(link)}" style="color:#e8832a;font-weight:700">${esc(link)}</a>`);
    return `<p style="margin:0 0 14px">${inner}</p>`;
  }).join('');
  const button = `<p style="margin:22px 0"><a href="${esc(link)}" style="background:#e8832a;color:#fff;text-decoration:none;font-weight:700;padding:12px 26px;border-radius:10px;display:inline-block">Give feedback</a></p>`;
  return {
    subject: fill(String(subject || DEFAULT_SUBJECT)),
    text,
    html: `<div style="font-family:Segoe UI,Arial,sans-serif;font-size:15px;line-height:1.55;color:#1f2a44;max-width:560px">${html}${button}</div>`,
  };
}

export async function sendInvite(person, subject, message) {
  const m = render(message, subject, person);
  await getTransport().sendMail({ from: process.env.MAIL_FROM, to: `"${person.name.replace(/"/g, '')}" <${person.email}>`, ...m });
}
