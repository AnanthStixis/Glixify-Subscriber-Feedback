import { sections } from './questions.js';

const token = new URLSearchParams(location.search).get('t') || '';
const app = document.getElementById('app');
const total = sections.length;

const state = { step: 0, invite: null, fatal: '', answers: {}, error: '', busy: false, done: false };

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const A = (k) => state.answers[k];

const otherInput = (k) =>
  `<input class="text" placeholder="Please specify" data-k="${esc(k + '_other')}" value="${esc(A(k + '_other') || '')}">`;

function multi(q) {
  const val = A(q.id) || [];
  return `<div class="options">${q.options.map((o) =>
    `<label class="check"><input type="checkbox" data-k="${esc(q.id)}" data-o="${esc(o)}" ${val.includes(o) ? 'checked' : ''}> ${esc(o)}</label>`).join('')}
    ${q.other && val.includes('Other') ? otherInput(q.id) : ''}</div>`;
}

function select(q) {
  return `<select data-k="${esc(q.id)}"><option value="">Choose an option</option>${q.options.map((o) =>
    `<option ${A(q.id) === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>
    ${q.other && A(q.id) === 'Other' ? otherInput(q.id) : ''}`;
}

function grid(q) {
  const cur = A(q.id) || {};
  return `<div class="grid">${q.rows.map(([k, label]) =>
    `<label class="gridrow"><span>${esc(label)}</span>
      <select data-k="${esc(q.id)}" data-r="${esc(k)}"><option value="">Choose</option>${q.options.map((o) =>
        `<option ${cur[k] === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select></label>`).join('')}</div>`;
}

function question(q) {
  const fu = q.followUp;
  const num = /^q\d+$/i.test(q.id) ? `<span class="qid">${esc(q.id.toUpperCase())}</span>` : '';
  return `<div class="question">
    <div class="qlabel">${num}${esc(q.label)}</div>
    ${q.hint ? `<div class="hint">${esc(q.hint)}</div>` : ''}
    ${q.type === 'multi' ? multi(q) : ''}
    ${q.type === 'select' ? select(q) : ''}
    ${q.type === 'text' ? `<textarea rows="5" data-k="${esc(q.id)}">${esc(A(q.id) || '')}</textarea>` : ''}
    ${q.type === 'grid' ? grid(q) : ''}
    ${q.comments ? `<textarea rows="2" placeholder="Comments (optional)" data-k="${esc(q.id + '_comments')}">${esc(A(q.id + '_comments') || '')}</textarea>` : ''}
    ${fu && fu.when.includes(A(q.id)) ? `<div class="followup">${question(fu)}
      ${fu.extraText ? `<div class="qlabel small">${esc(fu.extraText.label)}</div>
        <input class="text" data-k="${esc(fu.extraText.id)}" value="${esc(A(fu.extraText.id) || '')}">` : ''}</div>` : ''}
  </div>`;
}

const notice = (title, msg) => `<div class="thanks"><h1>${esc(title)}</h1><p>${esc(msg)}</p></div>`;

function render() {
  if (state.fatal) { app.innerHTML = notice('Link not available', state.fatal); return; }
  if (!state.invite) { app.innerHTML = '<div class="thanks"><p>Loading…</p></div>'; return; }
  if (state.invite.submitted && !state.done) {
    app.innerHTML = notice('Already submitted', 'We have already received your feedback. Thank you for taking the time to share it with us.');
    return;
  }
  if (state.done) {
    app.innerHTML = `<div class="thanks"><div class="tick"><svg viewBox="0 0 24 24" fill="none" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></div>
      <h1>Thank you!</h1><p>Thank you for taking the time to share your feedback with us.</p></div>`;
    return;
  }
  const { step } = state;
  const body = step === 0
    ? `<section>
        <p class="intro">Thank you for being part of Glixify. We'd like to understand your experience, the value you received, and why you chose not to renew. Your feedback will help us improve our technology, clinical support, personalised recommendations and subscription offerings.</p>
        <h2>Hello, ${esc(state.invite.name)}</h2>
        <p class="sub">Your answers are linked to your personal invitation. Press <b>Start</b> when you are ready.</p>
      </section>`
    : `<section><h2>${esc(sections[step - 1].title)}</h2>${sections[step - 1].questions.map(question).join('')}</section>`;

  app.innerHTML = `
    <div class="progress">
      <div class="meta"><span>Metabolic Health Management Platform · about 5–7 minutes</span><b>${step === 0 ? 'Welcome' : `Section ${step} of ${total}`}</b></div>
      <div class="bar"><div style="width:${(step / total) * 100}%"></div></div>
    </div>
    ${body}
    ${state.error ? `<div class="error">${esc(state.error)}</div>` : ''}
    <footer>
      ${step > 0 ? '<button class="ghost" data-act="back">Back</button>' : '<span></span>'}
      ${step < total
        ? `<button data-act="next">${step === 0 ? 'Start' : 'Next'}</button>`
        : `<button data-act="submit" ${state.busy ? 'disabled' : ''}>${state.busy ? 'Submitting…' : 'Submit'}</button>`}
    </footer>`;
}

function go(step) {
  state.step = step;
  state.error = '';
  render();
  window.scrollTo(0, 0);
}

async function submit() {
  state.busy = true; state.error = ''; render();
  try {
    const res = await fetch('/api/feedback', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, answers: state.answers }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Submission failed.');
    state.done = true;
  } catch (e) {
    state.error = e.message;
  } finally {
    state.busy = false;
    render();
  }
}

app.addEventListener('click', (e) => {
  const act = e.target.closest('[data-act]')?.dataset.act;
  if (act === 'back') return go(state.step - 1);
  if (act === 'submit') return submit();
  if (act === 'next') {
    go(state.step + 1);
  }
});

// Text fields update state silently (no re-render, so focus is kept);
// checkboxes and selects re-render because they can reveal/hide other fields.
app.addEventListener('input', (e) => {
  const t = e.target;
  if (t.dataset.k && (t.tagName === 'TEXTAREA' || t.type === 'text')) state.answers[t.dataset.k] = t.value;
});

app.addEventListener('change', (e) => {
  const t = e.target;
  const k = t.dataset.k;
  if (!k) return;
  if (t.type === 'checkbox') {
    const val = A(k) || [];
    const o = t.dataset.o;
    state.answers[k] = t.checked ? [...val, o] : val.filter((x) => x !== o);
  } else if (t.tagName === 'SELECT') {
    if (t.dataset.r) state.answers[k] = { ...(A(k) || {}), [t.dataset.r]: t.value };
    else state.answers[k] = t.value;
  } else return;
  render();
});

async function init() {
  render();
  if (!token) { state.fatal = 'Please open the personal feedback link from your invitation email.'; return render(); }
  try {
    const res = await fetch('/api/invite/' + encodeURIComponent(token));
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'This feedback link is not valid.');
    state.invite = data;
  } catch (e) {
    state.fatal = e.message;
  }
  render();
}
init();
