import { sections, allQuestions } from './questions.js';

const app = document.getElementById('app');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const flat = (v) => (Array.isArray(v) ? v.join('; ') : v && typeof v === 'object' ? Object.entries(v).map(([k, x]) => `${k}: ${x}`).join('; ') : v ?? '');
const score = (v) => { const n = parseInt(v, 10); return Number.isFinite(n) ? n : null; };
const pct = (n, t) => (t ? Math.round((n / t) * 100) : 0);
const fmtDate = (d) => new Date(d).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });

const state = { all: null, range: 'all', from: '', to: '', search: '', overall: 'all', rejoin: 'all', contact: 'all', error: '', page: 1, size: 15 };

/* ------------------------------------------------------------------ filtering */
function bounds() {
  const now = new Date();
  const sod = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const daysAgo = (n) => new Date(sod.getFullYear(), sod.getMonth(), sod.getDate() - n);
  if (state.range === 'today') return [sod, null];
  if (state.range === '7d') return [daysAgo(6), null];
  if (state.range === '30d') return [daysAgo(29), null];
  if (state.range === 'custom') {
    return [state.from ? new Date(state.from + 'T00:00:00') : null, state.to ? new Date(state.to + 'T23:59:59.999') : null];
  }
  return [null, null];
}

function filtered() {
  const [a, b] = bounds();
  const s = state.search.trim().toLowerCase();
  return state.all.filter((r) => {
    const t = new Date(r.created_at);
    if (a && t < a) return false;
    if (b && t > b) return false;
    if (s && !(`${r.name} ${r.email}`.toLowerCase().includes(s))) return false;
    if (state.overall !== 'all' && String(score(r.answers.q2) ?? 'none') !== state.overall) return false;
    if (state.rejoin !== 'all' && rejoinOf(r) !== state.rejoin) return false;
    if (state.contact !== 'all' && (r.answers.q12 || 'none') !== state.contact) return false;
    return true;
  });
}

/* ------------------------------------------------------------------ summary */
const LIKE = { liked: 'Liked it', avg: 'Average', not: 'Did not like' };
const noNum = (v) => String(v).replace(/^\s*\d+\s*[–-]\s*/, '');
const rejoinOf = (r) => { const v = r.answers.q9; return !v ? 'none' : v === 'No' ? 'No' : v.startsWith('Maybe') ? 'Maybe' : 'Yes'; };
const STATUS = [
  ['overall', 'Overall', [['all', 'All'], ...allQuestions.find((q) => q.id === 'q2').options.map((o) => [String(score(o)), noNum(o)]), ['none', 'Not rated']]],
  ['rejoin', 'Would rejoin', [['all', 'All'], ['Yes', 'Yes'], ['Maybe', 'Maybe'], ['No', 'No'], ['none', 'Not answered']]],
  ['contact', 'OK to contact', [['all', 'All'], ['Yes', 'Yes'], ['No', 'No'], ['none', 'Not answered']]],
];
const likeOf = (r) => { const s = score(r.answers.q2); return s == null ? null : s >= 3 ? 'liked' : s === 2 ? 'avg' : 'not'; };

function summary(rows) {
  const n = rows.length;
  if (!n) return '<div class="empty">No responses match the selected filters.</div>';

  const cnt = (fn, k) => rows.filter((r) => fn(r) === k).length;
  const scores = rows.map((r) => score(r.answers.q2)).filter((x) => x != null);
  const avg = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null;
  const liked = cnt(likeOf, 'liked'), average = cnt(likeOf, 'avg'), not = cnt(likeOf, 'not');
  const rated = liked + average + not;
  const yes = rows.filter((r) => r.answers.q9 === 'Yes, definitely').length;
  const maybe = rows.filter((r) => (r.answers.q9 || '').startsWith('Maybe')).length;
  const contact = rows.filter((r) => r.answers.q12 === 'Yes').length;

  const kpis = `<div class="kpis">
    <div class="kpi"><span>Responses</span><b>${n}</b></div>
    <div class="kpi"><span>Average rating</span><b>${avg == null ? '–' : avg.toFixed(1)}<small> / 4</small></b></div>
    <div class="kpi good"><span>Liked it (Good / Excellent)</span><b>${pct(liked, rated)}%</b><small>${liked} of ${rated} rated</small></div>
    <div class="kpi bad"><span>Did not like (Dissatisfied)</span><b>${pct(not, rated)}%</b><small>${not} of ${rated} rated</small></div>
    <div class="kpi"><span>Would rejoin</span><b>${pct(yes + maybe, n)}%</b><small>${yes} definitely · ${maybe} maybe</small></div>
    <div class="kpi"><span>OK to contact</span><b>${pct(contact, n)}%</b><small>${contact} members</small></div>
  </div>`;

  return `<h2 class="sec">Summary</h2>${kpis}`;
}

/* ------------------------------------------------------------------ line items */
const badge = (kind, text) => `<span class="badge ${kind}">${esc(text)}</span>`;

function table(all) {
  if (!all.length) return '';
  const pages = Math.max(1, Math.ceil(all.length / state.size));
  state.page = Math.min(Math.max(1, state.page), pages);
  const start = (state.page - 1) * state.size;
  const rows = all.slice(start, start + state.size);
  const likeBadge = (r) => { const k = likeOf(r); return k ? badge('b-' + k, noNum(r.answers.q2)) : '–'; };
  const rejoin = (v) => (!v ? '–' : v === 'No' ? badge('b-not', 'No') : v.startsWith('Maybe') ? badge('b-avg', 'Maybe') : badge('b-liked', 'Yes'));
  return `<h2 class="sec" id="resp">Responses <small>${all.length} · click a row to see all answers</small></h2>
    <div class="tablewrap"><table class="items">
      <thead><tr><th>S.No</th><th>Submitted</th><th>Name</th><th>Email</th><th>Overall</th><th>Rejoin</th><th>Contact OK</th><th></th></tr></thead>
      <tbody>${rows.map((r, i) => `<tr data-id="${esc(r.id)}" tabindex="0">
        <td class="sno" data-label="S.No">${start + i + 1}</td>
        <td data-label="Submitted">${esc(fmtDate(r.created_at))}</td><td class="nm" data-label="Name"><b>${esc(r.name)}</b></td><td data-label="Email">${esc(r.email)}</td>
        <td data-label="Overall">${likeBadge(r)}</td><td data-label="Rejoin">${rejoin(r.answers.q9)}</td><td data-label="Contact OK">${esc(r.answers.q12 || '–')}</td><td class="go">›</td></tr>`).join('')}</tbody>
    </table></div>${pager(all.length, pages, start, rows.length)}`;
}


const SIZES = [15, 30, 50, 100];

function pager(total, pages, start, shown) {
  // 1 … 4 5 [6] 7 8 … 20
  const nums = [];
  for (let p = 1; p <= pages; p++) if (p === 1 || p === pages || Math.abs(p - state.page) <= 1) nums.push(p);
  const items = [];
  nums.forEach((p, i) => { if (i && p - nums[i - 1] > 1) items.push('…'); items.push(p); });
  return `<nav class="pager" aria-label="Pagination">
    <div class="pinfo">Showing <b>${start + 1}–${start + shown}</b> of <b>${total}</b></div>
    <div class="pbtns">
      <button class="pg" data-page="${state.page - 1}" ${state.page === 1 ? 'disabled' : ''} aria-label="Previous page">‹ Prev</button>
      ${items.map((p) => (p === '…' ? '<span class="gap">…</span>' : `<button class="pg ${p === state.page ? 'on' : ''}" data-page="${p}" ${p === state.page ? 'aria-current="page"' : ''}>${p}</button>`)).join('')}
      <button class="pg" data-page="${state.page + 1}" ${state.page === pages ? 'disabled' : ''} aria-label="Next page">Next ›</button>
    </div>
    <label class="psize">Rows per page <select id="size">${SIZES.map((n) => `<option ${n === state.size ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
  </nav>`;
}

/* ------------------------------------------------------------------ detail drawer */
const none = '<span class="none">Not answered</span>';

function answerHtml(q, a) {
  const v = a[q.id];
  let h = '';
  if (q.type === 'multi') {
    h = Array.isArray(v) && v.length ? `<div class="chips">${v.map((o) => `<span class="chip">${esc(o)}</span>`).join('')}</div>` : none;
    if (a[q.id + '_other']) h += `<div class="oth">Other: ${esc(a[q.id + '_other'])}</div>`;
  } else if (q.type === 'select') {
    h = v ? `<div class="val">${esc(v)}</div>` : none;
    if (a[q.id + '_other']) h += `<div class="oth">Other: ${esc(a[q.id + '_other'])}</div>`;
  } else if (q.type === 'text') {
    h = v ? `<p class="txt">${esc(v)}</p>` : none;
  } else if (q.type === 'grid') {
    const g = v || {};
    h = `<table class="mini">${q.rows.map(([k, label]) => `<tr><td>${esc(label)}</td><td>${g[k] ? `<b>${esc(g[k])}</b>` : none}</td></tr>`).join('')}</table>`;
  }
  if (a[q.id + '_comments']) h += `<div class="oth">Comments: ${esc(a[q.id + '_comments'])}</div>`;
  const fu = q.followUp;
  if (fu && fu.when.includes(v)) {
    h += `<div class="followup"><div class="qlabel small">${esc(fu.label)}</div>${answerHtml(fu, a)}
      ${fu.extraText ? `<div class="qlabel small">${esc(fu.extraText.label)}</div>${a[fu.extraText.id] ? `<div class="val">${esc(a[fu.extraText.id])}</div>` : none}` : ''}</div>`;
  }
  return h;
}

function openDrawer(r) {
  closeDrawer();
  const el = document.createElement('div');
  el.className = 'drawer-wrap';
  el.innerHTML = `<div class="overlay" data-act="close"></div>
    <aside class="drawer" role="dialog" aria-label="Response details">
      <div class="dhead"><div><h2>${esc(r.name)}</h2><p>${esc(r.email)} · ${esc(fmtDate(r.created_at))}</p></div>
        <button class="ghost" data-act="close" aria-label="Close">✕</button></div>
      <div class="dbody">${sections.map((s) => `<h3 class="dsec">${esc(s.title)}</h3>${s.questions.map((q) => `
        <div class="dq"><div class="qlabel"><span class="qid">${esc(q.id.toUpperCase())}</span>${esc(q.label)}</div>${answerHtml(q, r.answers)}</div>`).join('')}`).join('')}</div>
    </aside>`;
  document.body.appendChild(el);
  document.body.classList.add('noscroll');
  el.querySelector('.drawer').focus?.();
}
function closeDrawer() {
  document.querySelector('.drawer-wrap')?.remove();
  document.body.classList.remove('noscroll');
}

/* ------------------------------------------------------------------ CSV */
function toCsv(rows) {
  const keys = [];
  allQuestions.forEach((q) => {
    keys.push(q.id);
    if (q.comments) keys.push(q.id + '_comments');
    if (q.other) keys.push(q.id + '_other');
    if (q.followUp) { keys.push(q.followUp.id); if (q.followUp.other) keys.push(q.followUp.id + '_other'); if (q.followUp.extraText) keys.push(q.followUp.extraText.id); }
  });
  const c = (s) => `"${String(s).replace(/"/g, '""')}"`;
  const head = ['id', 'submitted_at', 'name', 'email', ...keys];
  const lines = rows.map((r) => [r.id, r.created_at, r.name, r.email, ...keys.map((k) => flat(r.answers[k]))].map(c).join(','));
  return [head.map(c).join(','), ...lines].join('\n');
}

function filterLabel() {
  const names = { today: 'Today', '7d': 'Last 7 days', '30d': 'Last 30 days', all: 'All time' };
  let l = state.range === 'custom' ? `Custom ${state.from || '…'} to ${state.to || '…'}` : names[state.range];
  if (state.search.trim()) l += ` · search "${state.search.trim()}"`;
  for (const [k, name, opts] of STATUS) if (state[k] !== 'all') l += ` · ${name}: ${opts.find((o) => o[0] === state[k])[1]}`;
  return l;
}

function save(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

async function download(format) {
  const stamp = new Date().toISOString().slice(0, 10);
  const rows = filtered();
  if (format === 'csv') return save(new Blob([toCsv(rows)], { type: 'text/csv' }), `glixify-feedback-${stamp}.csv`);
  const btn = document.getElementById('dlbtn');
  const label = btn.textContent;
  btn.textContent = 'Preparing…';
  btn.classList.add('busy');
  try {
    const res = await fetch(`/api/admin/export/${format}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: rows.map((r) => r.id), filterLabel: filterLabel() }),
    });
    if (!res.ok) throw new Error();
    save(await res.blob(), `glixify-feedback-${stamp}.${format}`);
  } catch {
    alert('Export failed. Please try again.');
  } finally {
    btn.textContent = label;
    btn.classList.remove('busy');
  }
}

/* ------------------------------------------------------------------ views */
function renderError() {
  app.classList.remove('wide');
  app.innerHTML = `<h1>Could not load responses</h1>
    <div class="error">${esc(state.error || 'Something went wrong.')}</div>
    <footer><span></span><button data-act="refresh">Try again</button></footer>`;
}

const RANGES = [['today', 'Today'], ['7d', 'Last 7 days'], ['30d', 'Last 30 days'], ['all', 'All time'], ['custom', 'Custom']];

function renderShell() {
  app.classList.add('wide');
  app.innerHTML = `<div class="toolbar"><h1>Dashboard</h1>
      <div class="actions"><button class="ghost" data-act="refresh">Refresh</button>
        <details class="menu" id="dl"><summary class="btn" id="dlbtn">Download ▾</summary>
          <div class="menu-list"><button class="ghost" data-fmt="csv">CSV (.csv)</button><button class="ghost" data-fmt="xlsx">Excel (.xlsx)</button><button class="ghost" data-fmt="pdf">PDF (.pdf)</button></div></details>
      </div></div>
    <div class="filters">
      <div class="pills" id="pills">${RANGES.map(([k, l]) => `<button class="pill" data-range="${k}">${l}</button>`).join('')}</div>
      <div class="custom" id="custom"><label>From <input type="date" id="from"></label><label>To <input type="date" id="to"></label></div>
      <input class="text search" id="search" placeholder="Search name or email…" value="${esc(state.search)}">
    </div>
    <div class="filters statusf">
      <b>Status</b>
      ${STATUS.map(([k, name, opts]) => `<label>${name} <select data-status="${k}">${opts.map(([v, l]) => `<option value="${v}" ${state[k] === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`).join('')}
      <button class="ghost" data-act="clearstatus" id="clearstatus">Clear</button>
    </div>
    <div class="showing" id="showing"></div>
    <div id="out"></div>`;
  document.getElementById('from').value = state.from;
  document.getElementById('to').value = state.to;
  update();
}

function update() {
  document.querySelectorAll('.pill').forEach((p) => p.classList.toggle('on', p.dataset.range === state.range));
  document.getElementById('custom').hidden = state.range !== 'custom';
  document.getElementById('clearstatus').hidden = STATUS.every(([k]) => state[k] === 'all');
  const rows = filtered();
  const [a, b] = bounds();
  const span = a || b ? ` · ${a ? a.toLocaleDateString() : '…'} → ${b ? b.toLocaleDateString() : 'now'}` : '';
  document.getElementById('showing').textContent = `Showing ${rows.length} of ${state.all.length} responses${span}`;
  document.getElementById('out').innerHTML = summary(rows) + table(rows);
}

/* ------------------------------------------------------------------ data */
async function load() {
  state.error = '';
  try {
    const res = await fetch('/api/admin/responses');
    if (!res.ok) throw new Error('Failed to load.');
    state.all = await res.json();
    if (document.getElementById('out')) update(); else renderShell();
  } catch {
    state.error = 'Failed to load responses. Check that the server and database are running.';
    if (document.getElementById('out')) alert(state.error); else renderError();
  }
}

/* ------------------------------------------------------------------ events */
document.addEventListener('click', (e) => {
  const t = e.target;
  const act = t.closest('[data-act]')?.dataset.act;
  if (act === 'refresh') return load();
  if (act === 'close') return closeDrawer();
  if (act === 'clearstatus') { STATUS.forEach(([k]) => { state[k] = 'all'; }); document.querySelectorAll('[data-status]').forEach((x) => { x.value = 'all'; }); state.page = 1; return update(); }
  const fmt = t.closest('[data-fmt]')?.dataset.fmt;
  if (fmt) { document.getElementById('dl').open = false; return download(fmt); }
  if (!t.closest('#dl')) { const d = document.getElementById('dl'); if (d) d.open = false; }
  const pill = t.closest('[data-range]');
  if (pill) { state.range = pill.dataset.range; state.page = 1; return update(); }
  const pg = t.closest('[data-page]');
  if (pg && !pg.disabled) { state.page = Number(pg.dataset.page); update(); return document.getElementById('resp')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  const tr = t.closest('tr[data-id]');
  if (tr) openDrawer(state.all.find((r) => String(r.id) === tr.dataset.id));
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeDrawer();
  if (e.key === 'Enter' && e.target.matches?.('tr[data-id]')) openDrawer(state.all.find((r) => String(r.id) === e.target.dataset.id));
});
document.addEventListener('input', (e) => {
  if (e.target.id === 'search') { state.search = e.target.value; state.page = 1; update(); }
});
document.addEventListener('change', (e) => {
  if (e.target.dataset.status) { state[e.target.dataset.status] = e.target.value; state.page = 1; update(); }
  if (e.target.id === 'size') { state.size = Number(e.target.value); state.page = 1; update(); }
  if (e.target.id === 'from') { state.from = e.target.value; state.page = 1; update(); }
  if (e.target.id === 'to') { state.to = e.target.value; state.page = 1; update(); }
});

load();
