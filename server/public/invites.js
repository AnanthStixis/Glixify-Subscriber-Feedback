const app = document.getElementById('invApp');
const usersApp = document.getElementById('usersApp');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (d) => (d ? new Date(d).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '–');
const BATCH = 20; // emails per request

const state = { tpl: { subject: '', message: '' }, list: [], filter: 'all', search: '', selected: new Set(), page: 1, size: 25, meta: {}, busy: false };
const SAVED = 'glixify.invite.template';

const FILTERS = [
  ['all', 'All', () => true],
  ['unsent', 'Not sent', (p) => p.email_status === 'pending'],
  ['sent', 'Sent', (p) => p.email_status === 'sent'],
  ['failed', 'Failed', (p) => p.email_status === 'failed'],
  ['waiting', 'Not responded', (p) => !p.responded_at],
  ['done', 'Responded', (p) => !!p.responded_at],
];

const $ = (id) => document.getElementById(id);

async function api(url, opts) {
  const res = await fetch(url, opts);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

function visible() {
  const f = FILTERS.find((x) => x[0] === state.filter)[2];
  const s = state.search.trim().toLowerCase();
  return state.list.filter((p) => f(p) && (!s || `${p.name} ${p.email}`.toLowerCase().includes(s)));
}

/* ------------------------------------------------------------------ shell (rendered once) */
const tplInfo = (id = state.tpl.template) => state.meta.templates.find((t) => t.id === id) || state.meta.templates[0];
const tplSummary = () => `<b>Template:</b> ${esc(tplInfo().label)}<br><b>Subject:</b> ${esc(state.tpl.subject)}<br><span class="tplprev">${tplInfo().editable ? `${esc(state.tpl.message).slice(0, 160)}…` : 'Designed email with fixed content. Only the subject can be changed.'}</span>`;

function shell() {
  const saved = JSON.parse(localStorage.getItem(SAVED) || 'null');
  // Older versions saved the old default wording in this browser; drop those retired lines (the email design now adds the sign-off itself).
  if (saved?.message) {
    const clean = saved.message.replace(/about 5[-–]7 minutes/g, 'about 5 minutes').replace(/\n*This link is unique to you, so please do not forward it\.[ \t]*/g, '').replace(/\n*Thank you,\s*\n\s*Team Glixify\s*$/i, '').trimEnd();
    if (clean !== saved.message) { saved.message = clean; localStorage.setItem(SAVED, JSON.stringify(saved)); }
  }
  const sel = state.meta.templates.some((t) => t.id === saved?.template) ? saved.template : 'invite';
  state.tpl = { template: sel, subject: saved?.subject ?? state.meta.defaults.subject, message: saved?.message ?? state.meta.defaults.message };

  app.innerHTML = `
    <div class="toolbar"><h1>Invitations</h1>
      <div class="actions"><button class="ghost" data-ia="refresh">Refresh</button></div></div>
    <div id="inv-mailwarn"></div>

    <div class="box">
      <h3>1. Upload your user list</h3>
      <div class="sub">Upload a <b>.csv</b> or <b>.xlsx</b> with a name and an email column. <a href="#" data-ia="sample">Sample file</a></div>
      <div class="row"><input type="file" id="inv-file" accept=".csv,.xlsx,text/csv" hidden><button id="inv-upload" data-ia="upload">Upload</button><button class="ghost" data-ia="add">+ Add one person</button></div>
      <div id="inv-importout"></div>
    </div>

    <div class="box">
      <h3>2. Email template</h3>
      <div class="sub">This is the email each person receives, with their own unique link.</div>
      <div class="tplsum" id="inv-tplsum">${tplSummary()}</div>
      <div class="row"><button data-ia="tpl">Edit email template</button><button class="ghost" data-ia="preview">Preview email</button></div>
    </div>
    <div class="sub">Uploaded your list? Go to the <a href="#users">Users</a> tab to choose recipients and send.</div>`;

  usersApp.innerHTML = `
    <div class="toolbar"><h1>Users</h1>
      <div class="actions"><button data-ia="add">+ Add person</button><button class="ghost" data-ia="tpl">Email template</button><button class="ghost" data-ia="refresh">Refresh</button></div></div>
    <div id="inv-mailwarn2"></div>
    <div class="filters">
      <div class="pills" id="inv-pills">${FILTERS.map(([k, l]) => `<button class="pill" data-filter="${k}">${l}</button>`).join('')}</div>
      <input class="text search" id="inv-search" placeholder="Search name or email…">
    </div>
    <div id="inv-list"></div>`;
  $('inv-search').addEventListener('input', (e) => { state.search = e.target.value; state.page = 1; renderList(); });
}

const saveTpl = () => localStorage.setItem(SAVED, JSON.stringify(state.tpl));

function templateDialog(draft = state.tpl) {
  const T = state.meta.templates;
  const el = showDialog(`<div class="tpl">
    <h3>Email template</h3>
    <label for="tpl-pick">Template</label>
    <select class="text" id="tpl-pick">${T.map((t) => `<option value="${t.id}" ${t.id === draft.template ? 'selected' : ''}>${esc(t.label)}</option>`).join('')}</select>
    <label for="tpl-subject">Subject</label><input class="text" id="tpl-subject" value="${esc(draft.subject)}">
    <div id="tpl-body"><p>Use <code>{{name}}</code> for the person's name and <code>{{link}}</code> for their unique feedback link (shown as a button).</p>
      <label for="tpl-message">Message</label><textarea id="tpl-message" rows="10">${esc(draft.message)}</textarea></div>
    <p id="tpl-fixed" hidden>This is a fully designed email, so only the subject can be changed. <code>{{name}}</code> works in the subject too.</p>
    <div class="btns"><button class="ghost" data-d="reset">Reset to default</button><button class="ghost" data-d="preview">Preview</button><button class="ghost" data-d="no">Cancel</button><button data-d="save">Save</button></div></div>`);
  el.firstElementChild.classList.add('wide');
  const read = () => ({ template: $('tpl-pick').value, subject: $('tpl-subject').value, message: $('tpl-message').value });
  const showBody = () => { const ed = tplInfo($('tpl-pick').value).editable; $('tpl-body').hidden = !ed; $('tpl-fixed').hidden = ed; };
  showBody();
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  const close = () => { document.removeEventListener('keydown', onKey); closeDialog(); };
  document.addEventListener('keydown', onKey);
  el.addEventListener('change', (e) => {
    if (e.target.id !== 'tpl-pick') return;
    const t = tplInfo(e.target.value); // switching design loads that design's default text
    $('tpl-subject').value = t.subject; $('tpl-message').value = t.message || state.meta.defaults.message; showBody();
  });
  el.addEventListener('click', (e) => {
    if (e.target === el) return close();
    const d = e.target.closest('[data-d]')?.dataset.d;
    if (d === 'no') close();
    else if (d === 'reset') { const t = tplInfo($('tpl-pick').value); $('tpl-subject').value = t.subject; $('tpl-message').value = t.message || state.meta.defaults.message; }
    else if (d === 'preview') { const t = read(); close(); previewDialog(t, () => templateDialog(t)); }
    else if (d === 'save') { state.tpl = read(); saveTpl(); if ($('inv-tplsum')) $('inv-tplsum').innerHTML = tplSummary(); close(); }
  });
}

async function previewDialog(tpl = state.tpl, back) {
  const el = showDialog('<h3>Loading preview…</h3>');
  const done = () => { document.removeEventListener('keydown', onKey); closeDialog(); back?.(); };
  const onKey = (e) => { if (e.key === 'Escape') done(); };
  document.addEventListener('keydown', onKey);
  el.onclick = (ev) => { if (ev.target === el) done(); };
  let m;
  try { m = await api('/api/admin/invitees/preview', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(tpl) }); }
  catch (e) { el.firstElementChild.innerHTML = `<h3>Preview failed</h3><p>${esc(e.message)}</p><div class="btns"><button data-d="x">Close</button></div>`; el.onclick = (ev) => { if (ev.target.closest('[data-d]') || ev.target === el) done(); }; return; }
  if (!el.isConnected) return;
  el.firstElementChild.classList.add('wide', 'preview');
  el.firstElementChild.innerHTML = `<h3>Email preview</h3><p><b>Subject:</b> ${esc(m.subject)}</p>
    <iframe class="mailprev" sandbox="allow-same-origin" title="Email preview"></iframe>
    <div class="btns"><button data-d="x" data-autofocus>${back ? 'Back to editing' : 'Close'}</button></div>`;
  el.querySelector('iframe').srcdoc = m.html;
  el.onclick = (ev) => { if (ev.target.closest('[data-d]') || ev.target === el) done(); };
}

function renderWarn() {
  const html = state.meta.mailConfigured ? '' :
    `<div class="warn"><b>Email is not set up on the server yet.</b> Add SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS and MAIL_FROM to the server <code>.env</code> and restart. Until then you can still upload the list and copy each person's link.</div>`;
  $('inv-mailwarn').innerHTML = html; $('inv-mailwarn2').innerHTML = html;
}

/* ------------------------------------------------------------------ list */
const statusBadge = (p) => `<span class="badge b-${p.email_status}" ${p.last_error ? `title="${esc(p.last_error)}"` : ''}>${{ pending: 'Not sent', sent: 'Sent', failed: 'Failed' }[p.email_status]}</span>`;

function renderList() {
  const rows = visible();
  document.querySelectorAll('#inv-pills .pill').forEach((b) => b.classList.toggle('on', b.dataset.filter === state.filter));
  if (!state.list.length) { $('inv-list').innerHTML = '<div class="empty">No one yet. Upload a user list in the Invitations tab to get started.</div>'; return; }
  const pages = Math.max(1, Math.ceil(rows.length / state.size));
  state.page = Math.min(Math.max(1, state.page), pages);
  const slice = rows.slice((state.page - 1) * state.size, state.page * state.size);
  const sel = [...state.selected].filter((id) => state.list.some((p) => p.id === id));
  const allOn = rows.length > 0 && rows.every((p) => state.selected.has(p.id));

  $('inv-list').innerHTML = `
    <div class="selbar">
      <span><b>${sel.length}</b> selected · showing ${rows.length} of ${state.list.length}</span>
      <button class="ghost" data-ia="selall">${allOn ? 'Clear selection' : `Select all ${rows.length} shown`}</button>
 <button class="ghost danger" data-ia="delsel" ${!sel.length || state.busy ? 'disabled' : ''}>Remove ${sel.length || ''} selected</button>
      <button data-ia="sendsel" ${!sel.length || state.busy ? 'disabled' : ''}>${state.busy ? 'Sending…' : `Send email to ${sel.length || ''} selected`}</button>
    </div>
    ${rows.length ? `<div class="tablewrap"><table class="items inv">
      <thead><tr><th class="chk"><input type="checkbox" data-ia="pageall" ${slice.length && slice.every((p) => state.selected.has(p.id)) ? 'checked' : ''} aria-label="Select this page"></th>
        <th>Name</th><th>Email</th><th>Email status</th><th>Last sent</th><th>Feedback</th><th></th></tr></thead>
      <tbody>${slice.map((p) => `<tr>
        <td class="chk"><input type="checkbox" data-id="${p.id}" ${state.selected.has(p.id) ? 'checked' : ''} aria-label="Select ${esc(p.name)}"></td>
        <td data-label="Name"><b>${esc(p.name)}</b></td>
        <td data-label="Email">${esc(p.email)}</td>
        <td data-label="Email status">${statusBadge(p)}${p.send_count > 1 ? ` <small>×${p.send_count}</small>` : ''}</td>
        <td data-label="Last sent">${fmt(p.sent_at)}</td>
        <td data-label="Feedback">${p.responded_at ? `<span class="badge b-liked">Responded</span>` : `<span class="badge b-pending">Waiting</span>`}</td>
        <td class="acts"><button class="ghost" data-ia="send1" data-id="${p.id}" ${state.busy ? 'disabled' : ''}>${p.email_status === 'pending' ? 'Send' : 'Resend'}</button><button class="ghost" data-ia="copy" data-id="${p.id}">Copy link</button><button class="ghost danger" data-ia="del" data-id="${p.id}">Remove</button></td>
      </tr>`).join('')}</tbody></table></div>
      <footer><button class="ghost" data-ia="prev" ${state.page <= 1 ? 'disabled' : ''}>Previous</button><span class="showing">Page ${state.page} of ${pages}</span><button class="ghost" data-ia="next" ${state.page >= pages ? 'disabled' : ''}>Next</button></footer>`
      : '<div class="empty">No one matches this filter.</div>'}`;
}

/* ------------------------------------------------------------------ actions */
async function load() {
  const data = await api('/api/admin/invitees');
  state.list = data.invitees;
  state.meta = data;
}

async function upload() {
  const f = $('inv-file').files[0];
  if (!f) return;
  $('inv-upload').disabled = true; $('inv-importout').innerHTML = '';
  try {
    const buf = await f.arrayBuffer();
    const post = (path, qs) => api(`/api/admin/invitees/${path}?filename=${encodeURIComponent(f.name)}${qs}`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: buf });
    // 1) which sheet (Excel files with several sheets), 2) which columns hold name and email
    const { sheets } = await post('sheets', '');
    let sheet = 0;
    if (f.name.match(/\.xlsx$/i) && sheets.length) {
      const usable = sheets.filter((x) => x.rows > 1);
      if (!usable.length) throw new Error('This workbook has no sheet with data. Each sheet needs a heading row and at least one person.');
      sheet = usable.length === 1 && sheets.length === 1 ? usable[0].index : await pickSheet(sheets, f.name);
      if (sheet === null) return;
    }
    const sq = `&sheet=${sheet}`;
    const title = f.name + (sheets.length > 1 ? ` · ${sheets[sheet].name}` : '');
    const map = await mapColumns((h) => post('columns', sq + (h === undefined ? '' : `&header=${h}`)), title);
    if (!map) return;
    const r = await post('import', `${sq}&header=${map.header}&email=${map.email}&name=${map.names.join(',')}`);
    const list = (title, items, fn) => items.length ? `<details><summary>${title} (${items.length})</summary>${items.slice(0, 50).map(fn).join('<br>')}${items.length > 50 ? '<br>…' : ''}</details>` : '';
    $('inv-importout').innerHTML = `<div class="ok"><b>${r.added}</b> new ${r.added === 1 ? 'person' : 'people'} added.
      ${list('Skipped duplicates', r.duplicates, (d) => `Row ${d.line}: ${esc(d.email)} – ${esc(d.reason)}`)}
      ${list('Skipped invalid rows', r.invalid, (d) => `Row ${d.line}: ${esc(d.raw)} – ${esc(d.reason)}`)}</div>`;
    $('inv-file').value = '';
    await load(); state.filter = 'all'; state.page = 1; renderList();
  } catch (e) {
    $('inv-importout').innerHTML = `<div class="error">${esc(e.message)}</div>`;
  } finally { $('inv-upload').disabled = false; $('inv-file').value = ''; }
}

// Popup: choose which sheet of the workbook to import. Resolves the sheet index, or null on cancel.
function pickSheet(sheets, filename) {
  return new Promise((resolve) => {
    const first = sheets.find((x) => x.rows > 1)?.index;
    const el = showDialog(`<div class="map"><h3>Choose a sheet</h3><p><b>${esc(filename)}</b> has ${sheets.length} sheets. Which one holds your user list?</p>
      <div class="sheets">${sheets.map((x) => `<label class="chip sheet ${x.rows > 1 ? '' : 'off'}"><input type="radio" name="sheet" value="${x.index}" ${x.index === first ? 'checked' : ''} ${x.rows > 1 ? '' : 'disabled'}> <b>${esc(x.name)}</b> <span>${x.rows > 1 ? `${x.rows - 1} row${x.rows === 2 ? '' : 's'}` : 'empty'}</span></label>`).join('')}</div>
      <div class="btns"><button class="ghost" data-d="no">Cancel</button><button data-d="go">Next</button></div></div>`);
    el.firstElementChild.classList.add('wide');
    const onKey = (e) => { if (e.key === 'Escape') done(null); };
    const done = (v) => { document.removeEventListener('keydown', onKey); closeDialog(); resolve(v); };
    document.addEventListener('keydown', onKey);
    el.addEventListener('click', (e) => {
      const d = e.target.closest('[data-d]')?.dataset.d;
      if (d === 'go') { const c = el.querySelector('input:checked'); if (c) done(Number(c.value)); }
      else if (d === 'no' || e.target === el) done(null);
    });
  });
}

// Popup: match "Name" and "Email" to the file's own columns (dropdowns). Several name columns are joined with a space.
// `getInfo(header?)` fetches the column list. Resolves { email, names, header } or null.
async function mapColumns(getInfo, title) {
  let info = await getInfo();
  return new Promise((resolve) => {
    const el = showDialog('<div class="map"></div>');
    el.firstElementChild.classList.add('wide');
    const box = el.firstElementChild;
    let emailSel = info.guess.emailCol, nameSel = info.guess.nameCols.length ? [...info.guess.nameCols] : [-1];
    const opts = (sel, taken = []) => `<option value="-1" ${sel === -1 ? 'selected' : ''}>– Select column –</option>` + info.columns.filter((c) => c.index === sel || !taken.includes(c.index)).map((c) => `<option value="${c.index}" ${c.index === sel ? 'selected' : ''}>${esc(c.label)}</option>`).join('');
    const names = () => nameSel.filter((i) => i >= 0);
    const draw = () => {
      const ok = emailSel >= 0 && names().length;
      box.innerHTML = `<h3>Match your columns</h3><p><b>${esc(title)}</b> · ${info.total} row${info.total === 1 ? '' : 's'}</p>
        ${info.topRows.length > 1 ? `<div class="maprow"><div class="lhs">Headings are in</div><div class="rhs"><select class="text" id="map-head">${info.topRows.map((r) => `<option value="${r.index}" ${r.index === info.header ? 'selected' : ''}>Row ${r.index + 1}: ${esc(r.text)}</option>`).join('')}<option value="-1" ${info.header === -1 ? 'selected' : ''}>No heading row</option></select></div></div>` : ''}
        <div class="maphead"><div class="lhs">We need</div><div class="rhs">Column in your file</div></div>
        <div class="maprow"><div class="lhs">Name</div><div class="rhs">${nameSel.map((v, k) => `<div class="namepick"><select class="text" data-name="${k}">${opts(v, [emailSel, ...nameSel])}</select>${nameSel.length > 1 ? `<button class="ghost x" data-d="rm" data-k="${k}" title="Remove">✕</button>` : ''}</div>`).join('')}
          <button class="linkbtn" data-d="add">+ Add another name column <small>(e.g. first + last name)</small></button></div></div>
        <div class="maprow"><div class="lhs">Email</div><div class="rhs"><select class="text" id="map-email">${opts(emailSel, nameSel)}</select></div></div>
        <div class="mapprev"><b>Preview</b>${ok ? info.sample.map((r) => `<div>${esc(names().map((c) => r[c]).filter(Boolean).join(' ') || '–')} &nbsp;<span>&lt;${esc(r[emailSel] || '')}&gt;</span></div>`).join('') : '<div>Choose a name and an email column.</div>'}</div>
        <div class="btns"><button class="ghost" data-d="no">Cancel</button><button data-d="go" ${ok ? '' : 'disabled'}>Import</button></div>`;
    };
    const onKey = (e) => { if (e.key === 'Escape') done(null); };
    const done = (v) => { document.removeEventListener('keydown', onKey); closeDialog(); resolve(v); };
    document.addEventListener('keydown', onKey);
    el.addEventListener('change', async (e) => {
      const t = e.target;
      if (t.id === 'map-email') emailSel = Number(t.value);
      else if (t.dataset.name !== undefined) nameSel[Number(t.dataset.name)] = Number(t.value);
      else if (t.id === 'map-head') {
        try { info = await getInfo(Number(t.value)); emailSel = info.guess.emailCol; nameSel = info.guess.nameCols.length ? [...info.guess.nameCols] : [-1]; }
        catch (err) { alert(err.message); }
      } else return;
      draw();
    });
    el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-d]'), d = b?.dataset.d;
      if (d === 'go') done({ email: emailSel, names: names(), header: info.header });
      else if (d === 'add') { nameSel.push(-1); draw(); }
      else if (d === 'rm') { nameSel.splice(Number(b.dataset.k), 1); draw(); }
      else if (d === 'no' || e.target === el) done(null);
    });
    draw();
  });
}

/* ------------------------------------------------------------------ centered overlay */
let overlay;
// Every popup gets a close icon (pass closable=false for one that must stay open). Clicking it behaves like clicking
// the backdrop, so each popup's own cancel logic runs. It is re-added when a popup redraws its contents.
function showDialog(html, closable = true) {
  overlay?.remove();
  overlay = document.createElement('div');
  overlay.className = 'dlg-overlay';
  overlay.innerHTML = `<div class="dialog" role="dialog" aria-modal="true">${html}</div>`;
  document.body.appendChild(overlay);
  if (closable) {
    const root = overlay, box = root.firstElementChild;
    const addClose = () => {
      if (box.querySelector(':scope > .dlg-x')) return;
      const x = document.createElement('button');
      x.type = 'button'; x.className = 'dlg-x'; x.textContent = '✕'; x.title = 'Close'; x.setAttribute('aria-label', 'Close');
      x.onclick = (e) => { e.stopPropagation(); root.click(); };
      box.prepend(x);
    };
    addClose();
    new MutationObserver(addClose).observe(box, { childList: true });
  }
  overlay.querySelector('[data-autofocus]')?.focus();
  return overlay;
}
const closeDialog = () => { overlay?.remove(); overlay = null; };
// Resolves true when the "go" button is pressed, false on cancel / backdrop click / Esc.
function askDialog(html, goLabel) {
  return new Promise((resolve) => {
    const el = showDialog(`${html}<div class="btns"><button class="ghost" data-d="no">Cancel</button><button data-d="yes" data-autofocus>${goLabel}</button></div>`);
    const done = (v) => { document.removeEventListener('keydown', onKey); closeDialog(); resolve(v); };
    const onKey = (e) => { if (e.key === 'Escape') done(false); };
    document.addEventListener('keydown', onKey);
    el.addEventListener('click', (e) => { const d = e.target.closest('[data-d]')?.dataset.d; if (d) done(d === 'yes'); else if (e.target === el) done(false); });
  });
}
function infoDialog(html) {
  const el = showDialog(`${html}<div class="btns"><button data-d="ok" data-autofocus>OK</button></div>`);
  el.addEventListener('click', (e) => { if (e.target.closest('[data-d]') || e.target === el) closeDialog(); });
}

async function send(ids, skipConfirm = false) {
  if (state.busy || !ids.length) return;
  if (!state.meta.mailConfigured) return infoDialog('<h3>Email is not set up</h3><p>Add the SMTP settings to the server <code>.env</code> and restart. See the notice at the top of this page.</p>');
  const total = ids.length;
  const one = total === 1 ? esc(state.list.find((p) => p.id === ids[0])?.email) : '';
  const go = skipConfirm || await askDialog(`<h3>Send invitation emails?</h3><div class="count">${total} <small>recipient${total === 1 ? '' : 's'}</small></div><p>${one || 'Each person receives their own unique feedback link.'}</p>`, `Send ${total === 1 ? 'email' : 'to ' + total}`);
  if (!go) return;

  const { subject, message, template } = state.tpl;
  state.busy = true; renderList();
  let ok = 0; const failed = [];
  const draw = () => {
    const doneN = ok + failed.length;
    showDialog(`<h3>Sending emails…</h3><div class="count">${ok} <small>of ${total} sent</small></div>
      <div class="bar"><div style="width:${(doneN / total) * 100}%"></div></div>
      <div class="stats"><span class="g">✓ ${ok} sent</span><span class="r">✕ ${failed.length} failed</span><span>${total - doneN} remaining</span></div>
      <p>Please keep this page open.</p>`, false);
  };
  draw();
  for (let i = 0; i < ids.length; i += BATCH) {
    const part = ids.slice(i, i + BATCH);
    try {
      const { results } = await api('/api/admin/invitees/send', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids: part, subject, message, template }) });
      for (const r of results) r.ok ? ok++ : failed.push(r);
    } catch (e) {
      for (const id of part) failed.push({ id, error: e.message });
    }
    draw();
  }
  state.busy = false;
  await load();
  state.selected = new Set(failed.map((f) => f.id)); // leave only failures selected so they are easy to retry
  renderList();
  const who = (id) => esc(state.list.find((p) => p.id === id)?.email || id);
  const el = showDialog(`<h3>${failed.length ? (ok ? 'Finished with some errors' : 'Could not send') : 'All emails sent'}</h3>
    <div class="count">${ok} <small>of ${total} sent</small></div>
    <div class="bar"><div style="width:${(ok / total) * 100}%"></div></div>
    <div class="stats"><span class="g">✓ ${ok} sent</span><span class="r">✕ ${failed.length} failed</span></div>
    ${failed.length ? `<p>Failed recipients stay selected so you can retry.</p><div class="fails">${failed.slice(0, 20).map((f) => `<b>${who(f.id)}</b>: ${esc(f.error)}`).join('<br>')}${failed.length > 20 ? '<br>…' : ''}</div>` : ''}
    <div class="btns"><button data-d="ok" data-autofocus>Close</button></div>`);
  el.addEventListener('click', (e) => { if (e.target.closest('[data-d]') || e.target === el) closeDialog(); });
}

// Popup: add a single person by hand, optionally emailing them straight away.
function addDialog() {
  const el = showDialog(`<div class="map"><h3>Add a person</h3>
    <label for="add-name">Name</label><input class="text" id="add-name" autocomplete="off" data-autofocus>
    <label for="add-email">Email</label><input class="text" id="add-email" type="email" autocomplete="off">
    <label class="chip" style="margin-top:14px"><input type="checkbox" id="add-send" checked> Send the invitation email now</label>
    <div class="error" id="add-err" hidden></div>
    <div class="btns"><button class="ghost" data-d="no">Cancel</button><button data-d="go" id="add-go">Add</button></div></div>`);
  el.firstElementChild.classList.add('wide');
  const onKey = (e) => { if (e.key === 'Escape') close(); else if (e.key === 'Enter') submit(); };
  const close = () => { document.removeEventListener('keydown', onKey); closeDialog(); };
  document.addEventListener('keydown', onKey);
  const sync = () => { $('add-go').textContent = $('add-send').checked ? 'Add & send email' : 'Add'; };
  const submit = async () => {
    const err = $('add-err'); err.hidden = true;
    $('add-go').disabled = true;
    const sendNow = $('add-send').checked;
    try {
      const { id } = await api('/api/admin/invitees', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: $('add-name').value, email: $('add-email').value }) });
      close();
      await load(); state.filter = 'all'; state.search = ''; state.page = 1; renderList();
      if (sendNow) await send([id], true);
    } catch (e) { err.textContent = e.message; err.hidden = false; $('add-go').disabled = false; }
  };
  sync();
  el.addEventListener('change', sync);
  el.addEventListener('click', (e) => { const d = e.target.closest('[data-d]')?.dataset.d; if (d === 'go') submit(); else if (d === 'no' || e.target === el) close(); });
}

const find = (id) => state.list.find((p) => p.id === Number(id));

for (const root of [app, usersApp]) root.addEventListener('click', onClick);
async function onClick(e) {
  const pill = e.target.closest('[data-filter]');
  if (pill) { state.filter = pill.dataset.filter; state.page = 1; return renderList(); }
  const el = e.target.closest('[data-ia]');
  if (!el || el.type === 'checkbox') return;
  const { ia: act, id } = el.dataset;
  if (act === 'sample') {
    e.preventDefault();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['name,email\nJane Doe,jane@example.com\nJohn Smith,john@example.com\n'], { type: 'text/csv' }));
    a.download = 'glixify-user-list-sample.csv'; a.click(); URL.revokeObjectURL(a.href);
  }
  else if (act === 'upload') $('inv-file').click();
  else if (act === 'refresh') { await load(); renderWarn(); renderList(); }
  else if (act === 'tpl') templateDialog();
  else if (act === 'add') addDialog();
  else if (act === 'preview') previewDialog();
  else if (act === 'selall') {
    const rows = visible();
    if (rows.every((p) => state.selected.has(p.id))) rows.forEach((p) => state.selected.delete(p.id)); else rows.forEach((p) => state.selected.add(p.id));
    renderList();
  }
  else if (act === 'delsel') {
    const ids = [...state.selected].filter((i) => find(i));
    if (!ids.length) return;
    const go = await askDialog(`<h3>Remove ${ids.length} ${ids.length === 1 ? 'person' : 'people'}?</h3><p>Their feedback links will stop working. Feedback they already submitted is kept. This cannot be undone.</p>`, `Remove ${ids.length}`);
    if (!go) return;
    try { await api('/api/admin/invitees/delete', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids }) }); ids.forEach((i) => state.selected.delete(i)); await load(); renderList(); }
    catch (err) { infoDialog(`<h3>Could not remove</h3><p>${esc(err.message)}</p>`); }
  }
  else if (act === 'sendsel') send([...state.selected].filter((i) => find(i)));
  else if (act === 'send1') send([Number(id)]);
  else if (act === 'copy') {
    const link = find(id)?.link;
    try { await navigator.clipboard.writeText(link); el.textContent = 'Copied ✓'; } catch { prompt('Copy this link:', link); }
    setTimeout(() => { el.textContent = 'Copy link'; }, 1500);
  }
  else if (act === 'del') {
    const p = find(id);
    if (!confirm(`Remove ${p.name} (${p.email})? Their feedback link will stop working. Any feedback they already submitted is kept.`)) return;
    try { await api('/api/admin/invitees/' + id, { method: 'DELETE' }); state.selected.delete(p.id); await load(); renderList(); } catch (err) { alert(err.message); }
  }
  else if (act === 'prev') { state.page--; renderList(); }
  else if (act === 'next') { state.page++; renderList(); }
}

app.addEventListener('change', (e) => { if (e.target.id === 'inv-file') upload(); });
usersApp.addEventListener('change', (e) => {
  const t = e.target;
  if (t.type !== 'checkbox') return;
  if (t.dataset.ia === 'pageall') {
    const rows = visible().slice((state.page - 1) * state.size, state.page * state.size);
    rows.forEach((p) => (t.checked ? state.selected.add(p.id) : state.selected.delete(p.id)));
  } else if (t.dataset.id) {
    const id = Number(t.dataset.id);
    t.checked ? state.selected.add(id) : state.selected.delete(id);
  } else return;
  renderList();
});

export async function start() {
  try {
    await load();
    shell(); renderWarn(); renderList();
  } catch (e) {
    app.innerHTML = usersApp.innerHTML = `<div class="error">${esc(e.message)}</div><footer><span></span><button onclick="location.reload()">Try again</button></footer>`;
  }
}
