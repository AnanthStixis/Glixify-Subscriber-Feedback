import nodemailer from 'nodemailer';
import 'dotenv/config';

export const DEFAULT_SUBJECT = 'We would love your feedback on Glixify';
export const DEFAULT_MESSAGE = `Hi {{name}},

Thank you for being part of Glixify. We would like to understand your experience and what we can do better. It takes about 5-7 minutes.

Please share your feedback using your personal link:
{{link}}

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

  const href = esc(link);
  const button = `<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:6px auto 4px"><tr><td align="center" bgcolor="#E8832A" style="border-radius:10px;background:linear-gradient(135deg,#E8832A,#f2a04f)">
      <a href="${href}" style="display:inline-block;padding:15px 38px;font-family:'Segoe UI',Arial,sans-serif;font-size:16px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:10px">Share your feedback &rarr;</a></td></tr></table>
    <p style="margin:12px 0 0;text-align:center;font-size:12px;line-height:1.5;color:#6B7480">Button not working? Copy this link into your browser:<br><a href="${href}" style="color:#143a78;word-break:break-all">${href}</a></p>`;

  const spaced = body.replace(/^[ \t]*\{\{link\}\}[ \t]*$/gm, '\n{{link}}\n');
  const paras = esc(spaced).split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const content = paras.map((p) => {
    if (p === '{{link}}') return `<div style="margin:26px 0 22px">${button}</div>`;
    const inner = p.replace(/\n/g, '<br>').replaceAll('{{link}}', `<a href="${href}" style="color:#E8832A;font-weight:700">${href}</a>`);
    return `<p style="margin:0 0 16px;font-size:16px;line-height:1.65;color:#1b2a41">${inner}</p>`;
  }).join('');

  const subj = fill(String(subject || DEFAULT_SUBJECT));
  const base = baseUrl();
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(subj)}</title></head>
<body style="margin:0;padding:0;background:#EEF2F8;-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:#EEF2F8">Your feedback helps us make Glixify better. It takes about 5-7 minutes.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#EEF2F8"><tr><td align="center" style="padding:28px 12px">
  <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;font-family:'Segoe UI',Arial,Helvetica,sans-serif">
    <tr><td align="center" bgcolor="#0B2A5B" style="background:#0B2A5B;background:linear-gradient(160deg,#0B2A5B,#143a78);border-radius:16px 16px 0 0;padding:30px 28px 36px">
      <img src="${esc(base)}/glixify-logo-transparent.png" alt="Glixify" width="200" style="width:200px;max-width:70%;height:auto;border:0;display:block;margin:0 auto 22px">
      <div style="width:100%;height:1px;background:#2a4f8a;line-height:1px;font-size:1px">&nbsp;</div>
      <div style="font-size:12px;letter-spacing:2px;text-transform:uppercase;color:#ffb877;font-weight:700;margin-top:24px">Member feedback</div>
      <div style="font-size:26px;line-height:1.3;font-weight:800;color:#ffffff;margin-top:8px">We'd love to hear from you</div>
      <div style="width:48px;height:3px;background:#E8832A;margin:16px auto 0;border-radius:2px"></div>
    </td></tr>
    <tr><td style="background:#ffffff;padding:32px 36px 14px">${content}</td></tr>
    <tr><td style="background:#ffffff;padding:0 36px 30px">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td style="background:#FFF7EF;border-left:4px solid #E8832A;border-radius:8px;padding:12px 16px;font-size:13px;line-height:1.5;color:#6B7480">&#128274; This link is created just for you. Please don't forward it.</td></tr></table>
    </td></tr>
    <tr><td align="center" style="background:#0B2A5B;border-radius:0 0 16px 16px;padding:22px 24px;font-size:12px;line-height:1.6;color:#b9c6dd">
      <b style="color:#ffffff">Glixify</b> &middot; The Spark of Metabolic Reversal<br>You received this because you are a Glixify member.
    </td></tr>
  </table>
</td></tr></table>
</body></html>`;
  return { subject: subj, text, html };
}

export async function sendInvite(person, subject, message) {
  const m = render(message, subject, person);
  await getTransport().sendMail({ from: process.env.MAIL_FROM, to: `"${person.name.replace(/"/g, '')}" <${person.email}>`, ...m });
}
