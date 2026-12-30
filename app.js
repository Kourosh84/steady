'use strict';
const KEY = 'steady.v1', DAY = 864e5, URGE_MS = 10 * 60e3;
const $ = id => document.getElementById(id);
const TRIGGERS = ['Bored', 'Stressed', 'Lonely', 'Tired', 'Anxious', 'Scrolling', 'Habit'];
const PLACES = ['Bedroom', 'Other room', 'Desk', 'Work or school', 'Out'];
const CHECKS = [
  ['filter', 'Phone limits are turned on'],
  ['code', 'Someone else holds the passcode for them'],
  ['apps', 'Apps that pull me in are deleted or limited'],
  ['install', 'Installing new apps is turned off'],
  ['bed', 'Phone charges outside the bedroom at night'],
  ['told', "One person I trust knows I'm doing this"]
];
const pad = n => String(n).padStart(2, '0');
const dateStr = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const timeStr = d => `${dateStr(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
const midnight = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
// Rounded so that daylight-saving days of 23 or 25 hours still count as one.
const daysBetween = (a, b) => Math.max(0, Math.round((midnight(b) - midnight(a)) / DAY));
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const fresh = () => ({ start: midnight(Date.now()), reasons: [], contact: { name: '', phone: '' }, events: [], checks: {}, urgeEnd: null });

let data = fresh();
try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && Array.isArray(s.events)) data = { ...fresh(), ...s }; } catch { /* start clean */ }
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(data)); return true; }
  catch { alert("Couldn't save. Your phone may be out of space, or you may be in a private tab."); return false; }
}

const slips = () => data.events.filter(e => e.kind === 'slip' && e.t >= data.start).map(e => e.t).sort((a, b) => a - b);
function stats(now = Date.now()) {
  const s = slips(), marks = [data.start, ...s, now];
  let best = 0;
  for (let i = 1; i < marks.length; i++) best = Math.max(best, daysBetween(marks[i - 1], marks[i]));
  const total = Math.min(30, daysBetween(data.start, now) + 1);
  const bad = new Set(s.filter(t => daysBetween(t, now) < total).map(t => dateStr(new Date(t))));
  return { from: marks[marks.length - 2], current: daysBetween(marks[marks.length - 2], now), best, total, clean: total - bad.size };
}

function el(tag, text, cls) { const n = document.createElement(tag); if (text != null) n.textContent = text; if (cls) n.className = cls; return n; }
function showReasons(box) {
  box.replaceChildren();
  if (!data.reasons.length) return;
  const ul = el('ul', null, 'reasons');
  data.reasons.forEach(r => ul.append(el('li', r)));
  box.append(el('h2', "Why I'm doing this"), ul);
}

function drawHome() {
  const s = stats();
  $('days').textContent = s.current;
  $('daysWord').textContent = s.current === 1 ? 'day' : 'days';
  $('since').textContent = 'Since ' + new Date(s.from).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
  $('best').textContent = plural(s.best, 'day');
  $('month').textContent = `${s.clean} of ${s.total}`;
  $('passed').textContent = data.events.filter(e => e.kind === 'passed').length;
  showReasons($('homeReasons'));
}

let ticker;
function tick() {
  const left = Math.max(0, Math.ceil((data.urgeEnd - Date.now()) / 1000));
  $('clock').textContent = `${Math.floor(left / 60)}:${pad(left % 60)}`;
  $('cue').textContent = left ? 'Breathe in as the circle grows, out as it shrinks.' : 'You waited it out. How do you feel now?';
  if (!left) clearInterval(ticker);
}
function startTimer() { clearInterval(ticker); ticker = setInterval(tick, 500); tick(); }
function drawUrge() {
  const { name, phone } = data.contact, num = phone.replace(/[^\d+]/g, '');
  $('callBtn').hidden = $('textBtn').hidden = !num;
  if (num) {
    $('callBtn').textContent = `Call ${name || phone}`; $('callBtn').href = 'tel:' + num;
    $('textBtn').textContent = `Text ${name || phone}`; $('textBtn').href = 'sms:' + num;
  }
  showReasons($('urgeReasons'));
  startTimer();
}

let rec = null;
function chips(box, options, field) {
  box.replaceChildren(...options.map(o => {
    const b = el('button', o); b.type = 'button'; b.setAttribute('aria-pressed', 'false');
    b.onclick = () => {
      rec[field] = rec[field] === o ? '' : o;
      [...box.children].forEach(c => c.setAttribute('aria-pressed', String(c.textContent === rec[field])));
    };
    return b;
  }));
}
function openRecord(kind) {
  rec = { kind, trigger: '', place: '', back: data.urgeEnd ? 'urge' : 'home' };
  const slip = kind === 'slip';
  $('recTitle').textContent = slip ? 'One slip, not the end' : 'You got through it';
  $('recText').textContent = slip
    ? "The days you already did still count. Note what happened while it's fresh, then start again."
    : 'A quick note now helps you see the next one coming.';
  $('whenWrap').hidden = !slip;
  $('when').value = timeStr(new Date());
  $('note').value = ''; $('recError').textContent = '';
  chips($('triggers'), TRIGGERS, 'trigger'); chips($('places'), PLACES, 'place');
  go('record');
}
$('recForm').onsubmit = ev => {
  ev.preventDefault();
  let t = Date.now();
  if (rec.kind === 'slip') {
    t = new Date($('when').value).getTime();
    if (Number.isNaN(t)) return void ($('recError').textContent = 'Enter a date and time.');
    if (t > Date.now()) return void ($('recError').textContent = "That time hasn't happened yet.");
    if (t < data.start) return void ($('recError').textContent = 'That is before the date you started counting from. You can change that date in Setup.');
  }
  const urgeEnd = data.urgeEnd;
  data.events.push({ t, kind: rec.kind, trigger: rec.trigger, place: rec.place, note: $('note').value.trim() });
  data.urgeEnd = null;
  if (!save()) { data.events.pop(); data.urgeEnd = urgeEnd; return; }
  go('home');
};
$('recCancel').onclick = () => go(rec.back);

function mostCommon(field) {
  const c = {};
  data.events.forEach(e => { if (e[field]) c[e[field]] = (c[e[field]] || 0) + 1; });
  return Object.entries(c).sort((a, b) => b[1] - a[1])[0];
}
function drawPatterns() {
  const box = $('insights'), n = data.events.length;
  box.replaceChildren();
  if (n < 3) box.append(el('p', `After 3 entries this shows when and why urges hit. You have ${n} so far.`, 'muted'));
  else {
    const parts = [['Night', 0, 6], ['Morning', 6, 12], ['Afternoon', 12, 18], ['Evening', 18, 24]]
      .map(([w, a, b]) => [w, data.events.filter(e => { const h = new Date(e.t).getHours(); return h >= a && h < b; }).length])
      .sort((a, b) => b[1] - a[1])[0];
    const dl = el('dl', null, 'stats');
    [['Most common time', parts], ['Most common trigger', mostCommon('trigger')], ['Most common place', mostCommon('place')]].forEach(([k, v]) => {
      const d = el('div'); d.append(el('dt', k), el('dd', v ? `${v[0]} (${v[1]})` : 'Not noted')); dl.append(d);
    });
    box.append(dl, el('p', 'Plan for that moment ahead of time: be somewhere else, or leave the phone in another room.'));
  }
  $('history').replaceChildren(...[...data.events].sort((a, b) => b.t - a.t).map(e => {
    const li = el('li');
    li.append(el('strong', e.kind === 'slip' ? 'Slip' : 'Urge passed'),
      el('div', [new Date(e.t).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }), e.trigger, e.place].filter(Boolean).join(', '), 'muted'));
    if (e.note) li.append(el('div', e.note));
    return li;
  }));
  if (!n) $('history').append(el('li', 'Nothing yet.', 'muted'));
}

function drawSetup() {
  $('start').value = dateStr(new Date(data.start)); $('start').max = dateStr(new Date());
  $('reasons').value = data.reasons.join('\n');
  $('cname').value = data.contact.name; $('cphone').value = data.contact.phone;
  $('setError').textContent = $('setOk').textContent = '';
  $('checks').replaceChildren(...CHECKS.map(([id, text]) => {
    const l = el('label', null, 'check'), i = el('input'); i.type = 'checkbox'; i.checked = !!data.checks[id];
    i.onchange = () => { data.checks[id] = i.checked; save(); };
    l.append(i, el('span', text)); return l;
  }));
}
$('setForm').onsubmit = ev => {
  ev.preventDefault(); $('setOk').textContent = $('setError').textContent = '';
  const t = new Date($('start').value + 'T00:00').getTime();
  if (Number.isNaN(t) || t > Date.now()) return void ($('setError').textContent = 'Choose today or an earlier date.');
  data.start = t;
  data.reasons = $('reasons').value.split('\n').map(s => s.trim()).filter(Boolean);
  data.contact = { name: $('cname').value.trim(), phone: $('cphone').value.trim() };
  if (save()) $('setOk').textContent = 'Saved.';
};
$('eraseBtn').onclick = () => {
  if (!confirm('Erase your streak, history and settings from this phone? This cannot be undone.')) return;
  localStorage.removeItem(KEY); data = fresh(); go('home');
};

const draw = { home: drawHome, urge: drawUrge, patterns: drawPatterns, setup: drawSetup };
let screen = 'home';
function go(name) {
  clearInterval(ticker); screen = name;
  document.querySelectorAll('.screen').forEach(s => { s.hidden = s.id !== name; });
  $('nav').hidden = name === 'urge' || name === 'record';
  document.querySelectorAll('nav button').forEach(b => b.dataset.go === name ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  draw[name]?.(); scrollTo(0, 0);
}
document.querySelectorAll('nav button').forEach(b => { b.onclick = () => go(b.dataset.go); });
$('urgeBtn').onclick = $('moreBtn').onclick = () => { data.urgeEnd = Date.now() + URGE_MS; save(); go('urge'); };
$('passedBtn').onclick = () => openRecord('passed');
$('slipBtn').onclick = $('urgeSlipBtn').onclick = () => openRecord('slip');
document.addEventListener('visibilitychange', () => { if (!document.hidden && (screen === 'home' || screen === 'urge')) go(screen); });

// Reopen a running timer, but not one left over from hours ago.
if (data.urgeEnd && Date.now() - data.urgeEnd > 60 * 60e3) { data.urgeEnd = null; save(); }
go(data.urgeEnd ? 'urge' : 'home');
navigator.storage?.persist?.().catch(() => {});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
