import { nextOccurrence, daysUntil, milestone, occasionName, waNumber, waLink, toICS } from './dates.js';
import { shape } from './shapes.js';
import * as push from './push.js';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const KEY = 'wishbell.v1';
const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const WISHES = {
  birthday: {
    Warm: 'Happy birthday, {name}! 🎂 Wishing you a year full of good health, happiness and success.',
    Fun: 'Happy birthday {name}! 🥳 One year older, still awesome. Party kab hai?',
    Formal: 'Dear {name}, wishing you a very happy birthday and a successful year ahead.',
    తెలుగు: 'పుట్టినరోజు శుభాకాంక్షలు {name}! 🎉 ఆయురారోగ్యాలతో సంతోషంగా ఉండాలి.',
  },
  anniversary: {
    Warm: 'Happy anniversary, {name}! 💐 Wishing you many more beautiful years together.',
    Fun: 'Happy anniversary {name}! 🥂 Still together, that deserves a treat!',
    తెలుగు: 'వివాహ వార్షికోత్సవ శుభాకాంక్షలు {name}! 💐',
  },
  other: {
    Warm: 'Thinking of you on your {occasion}, {name}! ✨ Best wishes.',
    Short: 'Best wishes, {name}! 🎉',
  },
};

let data = load();
let filter = 'All';
let editing = null;
let wishing = null;

function load() {
  try { return clean(JSON.parse(localStorage.getItem(KEY))); } catch { return clean(null); }
}
// Also guards restored backup files.
function clean(d) {
  const str = (v, n) => String(v ?? '').slice(0, n);
  const people = (Array.isArray(d?.people) ? d.people : []).filter(p =>
    p && p.name && Number.isInteger(p.month) && p.month >= 1 && p.month <= 12 && Number.isInteger(p.day) && p.day >= 1 && p.day <= 31
  ).map(p => ({
    id: str(p.id, 40).replace(/[^\w-]/g, '') || crypto.randomUUID(), name: str(p.name, 50),
    type: WISHES[p.type] ? p.type : 'birthday', label: str(p.label, 40), month: p.month, day: p.day,
    year: Number.isInteger(p.year) ? p.year : null, phone: str(p.phone, 20), group: str(p.group, 20), message: str(p.message, 1000),
  }));
  const groups = [...new Set(['Friends', 'Family', 'Work', ...(d?.groups || []), ...people.map(p => p.group)].filter(Boolean).map(g => str(g, 20)))];
  return { people, groups, time: /^\d\d:\d\d$/.test(d?.time) ? d.time : '09:00' };
}
async function save() {
  try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { toast('Could not save on this device.'); }
  render();
  try { await push.sync(data.people, data.time); } catch { toast('Saved. Reminders will sync when you are online.'); }
}

const leftLabel = n => (n === 0 ? 'Today 🎉' : n === 1 ? 'Tomorrow' : `${n} days`);
const dateLabel = d => d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
const detail = (p, date) => [p.type === 'other' || (p.type === 'anniversary' && !milestone(p, date)) ? occasionName(p) : '', milestone(p, date), dateLabel(date)].filter(Boolean).join(' · ');

function render() {
  const all = data.people.map(p => { const date = nextOccurrence(p); return { p, date, left: daysUntil(date) }; })
    .sort((a, b) => a.left - b.left || a.p.name.localeCompare(b.p.name));
  const shown = filter === 'All' ? all : all.filter(x => x.p.group === filter);

  const next = shown[0];
  $('#hero').innerHTML = next
    ? `<button class="hero glow" data-id="${next.p.id}">${shape(next.left === 0 ? '🎉' : `${next.left}<i>${next.left === 1 ? 'day' : 'days'}</i>`)}
        <span class="info"><small>${next.left === 0 ? 'Today' : 'Next up'}</small><strong>${esc(next.p.name)}</strong><small>${esc(detail(next.p, next.date))}</small></span></button>`
    : `<div class="empty">${shape('🎂')}<h2>${data.people.length ? 'Nobody here yet' : 'Never miss a birthday'}</h2><p class="hint">${data.people.length ? 'Add someone to this group.' : 'Tap Add to save your first date.'}</p></div>`;

  $('#chips').hidden = !data.people.length;
  $('#chips').innerHTML = ['All', ...data.groups].map(g => `<button class="chip" data-g="${esc(g)}" aria-pressed="${g === filter}">${esc(g)}</button>`).join('');

  $('#list').innerHTML = shown.slice(1).map(({ p, date, left }) => `<li><button class="row" data-id="${p.id}">
    <span class="avatar" style="--h:${[...p.name].reduce((h, c) => (h * 31 + c.codePointAt(0)) % 360, 7)}">${esc([...p.name][0].toUpperCase())}</span>
    <span class="info"><strong>${esc(p.name)}</strong><small>${esc(detail(p, date))}</small></span>
    <span class="left ${left <= 7 ? 'soon' : ''}">${leftLabel(left)}</span></button></li>`).join('');
  banner();
}

async function banner() {
  const on = await push.subscription().catch(() => null);
  const b = $('#alertBanner');
  b.hidden = !!on || !data.people.length;
  b.textContent = '🔔 Reminders are off. Turn them on';
}

// ---- add / edit ----
const form = $('#editForm');
form.day.innerHTML = '<option value="">Day</option>' + Array.from({ length: 31 }, (_, i) => `<option>${i + 1}</option>`).join('');
form.month.innerHTML = '<option value="">Month</option>' + MONTHS.map((m, i) => `<option value="${i + 1}">${m}</option>`).join('');

function groupPills(selected) {
  $('#groupPick').innerHTML = data.groups.map(g => `<label><input type="radio" name="group" value="${esc(g)}" ${g === selected ? 'checked' : ''}><span class="button chip">${esc(g)}</span></label>`).join('')
    + '<button type="button" class="chip text" id="newGroup">+ New group</button>';
}
$('#groupPick').addEventListener('click', e => {
  if (e.target.id !== 'newGroup') return;
  const name = prompt('Group name')?.trim().slice(0, 20);
  if (!name || name === 'All') return;
  if (!data.groups.includes(name)) data.groups.push(name);
  groupPills(name);
});

function openEdit(p) {
  editing = p;
  form.reset();
  $('#editTitle').textContent = p ? 'Edit' : 'New date';
  $('#deleteBtn').hidden = !p;
  groupPills(p ? p.group : filter !== 'All' ? filter : 'Friends');
  if (p) for (const k of ['type', 'label', 'name', 'day', 'month', 'year', 'phone']) form.elements[k].value = p[k] ?? '';
  form.label.hidden = form.elements.type.value !== 'other';
  $('#editDialog').showModal();
}
$('#typeSeg').addEventListener('change', () => (form.label.hidden = form.elements.type.value !== 'other'));
form.addEventListener('input', () => { form.day.setCustomValidity(''); form.year.setCustomValidity(''); form.phone.setCustomValidity(''); });

form.addEventListener('submit', e => {
  e.preventDefault();
  const f = Object.fromEntries(new FormData(form));
  const month = +f.month, day = +f.day, year = f.year ? +f.year : null;
  const fail = (el, msg) => { el.setCustomValidity(msg); el.reportValidity(); };
  if (!f.name.trim()) return;
  if (day > new Date(year || 2000, month, 0).getDate()) return fail(form.day, 'That date does not exist.');
  if (year && new Date(year, month - 1, day) > new Date()) return fail(form.year, 'That date is in the future.');
  const digits = waNumber(f.phone);
  if (f.phone.trim() && (digits.length < 11 || digits.length > 15)) return fail(form.phone, 'Enter 10 digits, or + and the country code.');
  const p = { ...(editing || { id: crypto.randomUUID(), message: '' }), name: f.name.trim(), type: f.type, label: f.label.trim(), month, day, year, phone: f.phone.trim(), group: f.group || '' };
  if (editing && editing.type !== p.type) p.message = '';
  data.people = [...data.people.filter(x => x.id !== p.id), p];
  $('#editDialog').close();
  save();
  navigator.storage?.persist?.();
  toast(`${p.name}: ${leftLabel(daysUntil(nextOccurrence(p))).replace(/^(\d+) days$/, '$1 days to go')}`);
});

$('#deleteBtn').onclick = () => {
  if (!confirm(`Delete ${editing.name}?`)) return;
  data.people = data.people.filter(x => x.id !== editing.id);
  $('#editDialog').close();
  save();
};

if (navigator.contacts?.select) {
  $('#pickContact').hidden = false;
  $('#pickContact').onclick = async () => {
    try {
      const [c] = await navigator.contacts.select(['name', 'tel'], { multiple: false });
      if (c?.name?.[0] && !form.elements.name.value) form.elements.name.value = c.name[0];
      if (c?.tel?.[0]) form.phone.value = c.tel[0];
    } catch { /* cancelled */ }
  };
}

// ---- wish ----
const fill = (t, p) => t.replaceAll('{name}', p.name.split(' ')[0]).replaceAll('{occasion}', occasionName(p));
function link() {
  $('#sendBtn').href = waLink(wishing.phone, $('#message').value);
}
function openWish(p) {
  wishing = p;
  const date = nextOccurrence(p), left = daysUntil(date);
  $('#wishName').textContent = p.name;
  $('#wishInfo').textContent = `${detail(p, date)} · ${left > 1 ? `${left} days to go` : leftLabel(left)}`;
  $('#suggestions').innerHTML = Object.keys(WISHES[p.type]).map(k => `<button type="button" class="chip" data-k="${k}">${k}</button>`).join('');
  $('#message').value = p.message || fill(Object.values(WISHES[p.type])[0], p);
  $('#laterHint').textContent = left > 14
    ? 'WhatsApp only schedules up to 14 days ahead. Come back when the reminder arrives.'
    : left > 0 ? `Schedule it for ${dateLabel(date)}. WhatsApp sends it even if your phone is off.` : 'It’s today, so just send it now.';
  $('#sendBtn').textContent = p.phone ? 'Open in WhatsApp' : 'Choose a chat in WhatsApp';
  link();
  $('#wishDialog').showModal();
}
$('#suggestions').onclick = e => {
  const k = e.target.dataset.k;
  if (!k) return;
  $('#message').value = fill(WISHES[wishing.type][k], wishing);
  keepMessage();
};
function keepMessage() {
  wishing.message = $('#message').value;
  try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* storage full */ }
  link();
}
$('#message').oninput = keepMessage;
$('#editBtn').onclick = () => { $('#wishDialog').close(); openEdit(wishing); };

// ---- settings ----
const status = msg => ($('#status').textContent = msg);
async function openSettings() {
  $('#timeInput').value = data.time;
  const on = await push.subscription().catch(() => null);
  $('#enableBtn').hidden = !!on;
  $('#testBtn').hidden = !on;
  status(on ? 'Notifications are on for this device.' : '');
  $('#settingsDialog').showModal();
}
$('#timeInput').onchange = e => { if (e.target.value) { data.time = e.target.value; save(); } };
$('#enableBtn').onclick = async () => {
  status('Turning on…');
  try {
    await push.enable();
    await push.sync(data.people, data.time);
    $('#enableBtn').hidden = true; $('#testBtn').hidden = false;
    status('On. Send a test to make sure it arrives.');
    banner();
  } catch (e) { status(e.message); }
};
$('#testBtn').onclick = async () => {
  status('Sending…');
  try { await push.test(); status('Sent. It should appear in a few seconds.'); }
  catch (e) { status(e.message); }
};

function download(name, type, text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
$('#icsBtn').onclick = () => {
  if (!data.people.length) return status('Add someone first.');
  download('wishbell.ics', 'text/calendar', toICS(data.people, data.time));
  status('Open the downloaded file to add the dates to your calendar.');
};
$('#exportBtn').onclick = () => download('wishbell-backup.json', 'application/json', JSON.stringify(data, null, 2));
$('#importInput').onchange = async e => {
  try {
    const incoming = clean(JSON.parse(await e.target.files[0].text()));
    if (!incoming.people.length) throw new Error();
    const byId = new Map([...data.people, ...incoming.people].map(p => [p.id, p]));
    data = clean({ ...data, people: [...byId.values()], groups: [...data.groups, ...incoming.groups] });
    await save();
    status(`Restored ${incoming.people.length}.`);
  } catch { status('That is not a Wishbell backup.'); }
  e.target.value = '';
};

// ---- shared ----
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.remove('show'), 2800);
}
const byId = id => data.people.find(p => p.id === id);
$('#addBtn').onclick = () => openEdit(null);
$('#settingsBtn').onclick = openSettings;
$('#alertBanner').onclick = openSettings;
$('main').addEventListener('click', e => {
  const g = e.target.closest('[data-g]');
  if (g) { filter = g.dataset.g; return render(); }
  const row = e.target.closest('[data-id]');
  if (row) openWish(byId(row.dataset.id));
});
document.querySelectorAll('dialog').forEach(d => d.addEventListener('click', e => {
  if (e.target === d || e.target.closest('[data-close]')) d.close();
}));

function openFromUrl(url) {
  const p = byId(new URL(url, location.href).searchParams.get('p'));
  if (!p) return;
  document.querySelectorAll('dialog[open]').forEach(d => d.close());
  openWish(p);
  history.replaceState(null, '', location.pathname);
}

render();
openFromUrl(location.href);
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js');
  navigator.serviceWorker.addEventListener('message', e => e.data?.url && openFromUrl(e.data.url));
  push.sync(data.people, data.time).catch(() => {});
}
// Day counts must roll over if the app stays open past midnight.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  render();
  push.sync(data.people, data.time).catch(() => {});
});
