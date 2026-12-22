import nodemailer from 'nodemailer';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import 'dotenv/config';

export const DEFAULT_SUBJECT = 'We would love your feedback on Glixify';
export const DEFAULT_MESSAGE = `Hi {{name}},

Thank you for being part of Glixify. We would like to understand your experience and what we can do better. It takes about 5 minutes.

Please share your feedback using your personal link:
{{link}}`;

// Selectable email designs. `editable` = the message text is part of the template (a fixed design has only a subject).
export const TEMPLATES = [
  { id: 'invite', label: 'Feedback invitation', subject: DEFAULT_SUBJECT, message: DEFAULT_MESSAGE, editable: true },
  { id: 'nextsteps', label: 'Next steps after assessment', subject: 'Your next steps with Glixify', message: '', editable: false },
];

// Images live in public/email. Sent mails embed them as inline attachments (cid:) so they show in Gmail/Outlook
// without needing a publicly reachable server; the admin preview loads them from this server's URL instead.
const imgFile = (name) => fileURLToPath(new URL(`../public/email/${name}`, import.meta.url));
const cidOf = (name) => `${name}@glixify`;
export const attachmentsFor = (html) => [...new Set([...html.matchAll(/cid:([\w.-]+)@glixify/g)].map((m) => m[1]))]
  .map((name) => ({ filename: name, path: imgFile(name), cid: cidOf(name), contentDisposition: 'inline' }));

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

const nextStepsHtml = () => (nextStepsHtml.cache ??= fs.readFileSync(new URL('./templates/nextsteps.html', import.meta.url), 'utf8'));

function renderNextSteps(subject, person, inline) {
  const fill = (s) => s.replaceAll('{{name}}', person.name);
  const html = nextStepsHtml().replace(/\{\{base\}\}\/email\/([\w.-]+)/g, (_, n) => (inline ? `cid:${cidOf(n)}` : `${baseUrl()}/email/${n}`)).replaceAll('{{name}}', esc(person.name));
  const text = html.replace(/<(style|title)[\s\S]*?<\/\1>/gi, '').replace(/<br\s*\/?>|<\/(p|tr|h\d)>/gi, '\n').replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;/g, "'").replace(/&quot;/g, '"')
    .replace(/[ \t\u00a0]+/g, ' ').replace(/\n\s*\n+/g, '\n\n').trim();
  return { subject: fill(String(subject || TEMPLATES[1].subject)), text, html };
}

export function render(message, subject, person, template = 'invite', inline = false) {
  if (template === 'nextsteps') return renderNextSteps(subject, person, inline);
  const link = linkFor(person.token);
  const fill = (s) => s.replaceAll('{{name}}', person.name);
  let body = fill(String(message || DEFAULT_MESSAGE));
  if (!body.includes('{{link}}')) body += '\n\n{{link}}';
  const text = body.replaceAll('{{link}}', link) + '\n\nWarm regards,\nTeam Glixify';

  const href = esc(link);
  const F = "font-family:Arial,Helvetica,sans-serif;";
  const button = `<table align="center" border="0" cellpadding="0" cellspacing="0" style="margin:4px auto 0"><tr><td align="center" bgcolor="#F5821F" style="background:#F5821F;padding:14px 34px;border-radius:24px"><a href="${href}" target="_blank" style="${F}font-size:15px;font-weight:bold;color:#1A0F05;text-decoration:none">Share your feedback &rarr;</a></td></tr></table>
    <p style="margin:12px 0 0;text-align:center;${F}font-size:12px;line-height:18px;color:#6B7280">Button not working? Copy this link into your browser:<br><a href="${href}" style="color:#D9690C;word-break:break-all">${href}</a></p>`;

  const spaced = body.replace(/^[ \t]*\{\{link\}\}[ \t]*$/gm, '\n{{link}}\n');
  const paras = esc(spaced).split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const content = paras.map((p) => {
    if (p === '{{link}}') return `<div style="margin:24px 0 10px">${button}</div>`;
    const inner = p.replace(/\n/g, '<br>').replaceAll('{{link}}', `<a href="${href}" style="color:#D9690C;font-weight:bold">${href}</a>`);
    return `<p style="margin:0 0 14px;${F}font-size:15px;line-height:24px;color:#4A505B">${inner}</p>`;
  }).join('');

  const subj = fill(String(subject || DEFAULT_SUBJECT));
  const base = esc(baseUrl());
  const html = `<!DOCTYPE html>
<html><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>${esc(subj)}</title>
<style>
@media only screen and (max-width:640px) {
  .wrap { width:100% !important; }
  .fluid { width:100% !important; }
  .px { padding-left:18px !important; padding-right:18px !important; }
  .h1 { font-size:25px !important; line-height:31px !important; }
  .h1 span { font-size:25px !important; line-height:31px !important; }
  .stack { display:block !important; width:100% !important; box-sizing:border-box !important; }
  .gap { display:block !important; width:100% !important; height:12px !important; font-size:0 !important; line-height:12px !important; }
}
</style></head>
<body bgcolor="#EFEDE8" style="margin:0;padding:0;background:#EFEDE8">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:#EFEDE8">Your feedback helps us make Glixify better. It takes about 5 minutes.</div>
<table bgcolor="#EFEDE8" border="0" cellpadding="0" cellspacing="0" style="background:#EFEDE8" width="100%"><tr><td align="center" style="padding:0">
<table class="wrap" bgcolor="#FFFFFF" border="0" cellpadding="0" cellspacing="0" style="width:640px;max-width:100%;background:#FFFFFF" width="640">
<tr><td style="padding:0"><img alt="Glixify | Stixis AI Solutions" src="${inline ? `cid:${cidOf('header.jpg')}` : `${base}/email/header.jpg`}" style="display:block;width:100%;max-width:640px;height:auto;border:0" width="640"/></td></tr>
<tr><td bgcolor="#F5821F" height="4" style="background:#F5821F;height:4px;font-size:0;line-height:0">&nbsp;</td></tr>
<tr><td class="px" bgcolor="#141418" style="background:#141418;padding:38px 36px">
<table border="0" cellpadding="0" cellspacing="0"><tr><td bgcolor="#F5821F" style="background:#F5821F;padding:6px 14px;border-radius:14px;${F}font-size:11px;font-weight:bold;letter-spacing:2px;color:#1A0F05">&#10003;&nbsp; YOUR FEEDBACK MATTERS</td></tr></table>
<p class="h1" style="margin:18px 0 0;${F}font-size:30px;line-height:36px;font-weight:bold;color:#FFFFFF">Help us shape<br/><span style="color:#F5821F">a better Glixify</span></p>
<table border="0" cellpadding="0" cellspacing="0" style="margin-top:16px"><tr><td bgcolor="#F5821F" height="3" style="background:#F5821F;font-size:0;line-height:0" width="56">&nbsp;</td></tr></table>
<p style="margin:14px 0 0;${F}font-size:15px;line-height:24px;color:#C9CDD4">Tell us about your experience &mdash; it takes about 5 minutes.</p>
</td></tr>
<tr><td bgcolor="#F5821F" height="3" style="background:#F5821F;height:3px;font-size:0;line-height:0">&nbsp;</td></tr>
<tr><td class="px" style="padding:28px 36px 0">${content}</td></tr>
<tr><td class="px" style="padding:26px 36px 28px;${F}font-size:15px;line-height:24px;color:#4A505B">Warm regards,<br/><b style="color:#16181D">Team Glixify</b></td></tr>
<tr><td class="px" align="center" bgcolor="#141418" style="text-align:center;background:#141418;padding:14px 36px 22px;${F}font-size:11px;line-height:18px;color:#9AA1AC">&copy; 2026 Glixify. Powered by Stixis.ai. <a href="https://www.glixify.ai" style="color:#F5821F;text-decoration:none">www.glixify.ai</a></td></tr>
</table></td></tr></table></body></html>`;
  return { subject: subj, text, html };
}

export async function sendInvite(person, subject, message, template) {
  const m = render(message, subject, person, template, true);
  await getTransport().sendMail({ from: process.env.MAIL_FROM, to: `"${person.name.replace(/"/g, '')}" <${person.email}>`, ...m, attachments: attachmentsFor(m.html) });
}
