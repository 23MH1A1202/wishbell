import { nextOccurrence, daysUntil, milestone, occasionName, waNumber, waLink, toICS } from './dates.js';
import { shape } from './shapes.js';
import * as push from './push.js';
import { parseBulk, maskPhones, makeDate, sameEntry } from './import.js';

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
let query = '';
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
  if (filter !== 'All' && !data.groups.includes(filter)) filter = 'All';
  const q = data.people.length > 8 ? query.toLowerCase() : '';
  const shown = all.filter(x => (filter === 'All' || x.p.group === filter) && x.p.name.toLowerCase().includes(q));

  const next = q ? null : shown[0];
  $('#hero').innerHTML = next
    ? `<button class="hero glow" data-id="${next.p.id}">${shape(next.left === 0 ? '🎉' : `${next.left}<i>${next.left === 1 ? 'day' : 'days'}</i>`)}
        <span class="info"><small>${next.left === 0 ? 'Today' : 'Next up'}</small><strong>${esc(next.p.name)}</strong><small>${esc(detail(next.p, next.date))}</small></span></button>`
    : '';

  $('#filters').hidden = !data.people.length;
  $('#search').hidden = data.people.length <= 8;
  $('#chips').innerHTML = ['All', ...data.groups].map(g => `<button class="chip" data-g="${esc(g)}" aria-pressed="${g === filter}">${esc(g)}</button>`).join('');

  let section = '';
  const rows = shown.slice(next ? 1 : 0).map(({ p, date, left }) => {
    const title = left <= 7 ? 'This week' : left <= 31 ? 'This month' : 'Later';
    const head = title === section ? '' : `<h3>${(section = title)}</h3>`;
    return `${head}<button class="row" data-id="${p.id}">
      <span class="avatar" style="--h:${[...p.name].reduce((h, c) => (h * 31 + c.codePointAt(0)) % 360, 7)}">${esc([...p.name][0].toUpperCase())}</span>
      <span class="info"><strong>${esc(p.name)}</strong><small>${esc(detail(p, date))}</small></span>
      <span class="left ${left <= 7 ? 'soon' : ''}">${leftLabel(left)}</span></button>`;
  }).join('');
  const empty = (title, text) => `<div class="empty">${shape('🎂')}<h2>${title}</h2><p class="hint">${text}</p></div>`;
  $('#list').innerHTML = !data.people.length ? empty('Never miss a birthday', 'Add one date, or import your whole list at once.')
    : !shown.length ? empty('Nothing found', q ? 'Try another name.' : 'No one is in this group yet.') : rows;
  banner();
}

async function banner() {
  const on = await push.subscription().catch(() => null);
  $('#alertBanner').hidden = !!on || !data.people.length;
}
$('#search').oninput = e => { query = e.target.value.trim(); render(); };

// ---- add / edit ----
const form = $('#editForm');
form.day.innerHTML = '<option value="">Day</option>' + Array.from({ length: 31 }, (_, i) => `<option>${i + 1}</option>`).join('');
form.month.innerHTML = '<option value="">Month</option>' + MONTHS.map((m, i) => `<option value="${i + 1}">${m}</option>`).join('');

function groupPills(selected) {
  $('#groupPick').innerHTML = data.groups.map(g => `<label><input type="radio" name="group" value="${esc(g)}" ${g === selected ? 'checked' : ''}><span class="button chip">${esc(g)}</span></label>`).join('')
    + '<button type="button" class="chip" id="newGroup">+ New group</button>';
}
$('#groupPick').addEventListener('click', e => {
  if (e.target.id !== 'newGroup') return;
  $('#newGroupRow').hidden = false;
  $('#newGroupName').focus();
});
function createGroup() {
  const name = $('#newGroupName').value.trim().slice(0, 20);
  if (!name || name === 'All') return;
  if (!data.groups.includes(name)) data.groups.push(name);
  $('#newGroupName').value = '';
  $('#newGroupRow').hidden = true;
  groupPills(name);
}
$('#newGroupSave').onclick = createGroup;
$('#newGroupName').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); createGroup(); } };

function openEdit(p) {
  editing = p;
  form.reset();
  $('#newGroupRow').hidden = true;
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
  const gone = editing;
  data.people = data.people.filter(x => x.id !== gone.id);
  $('#editDialog').close();
  save();
  toast(`Deleted ${gone.name}`, () => { data.people.push(gone); save(); });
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
  $('#wishDialog details').open = false;
  $('#laterHint').textContent = left > 14
    ? 'WhatsApp only schedules up to 14 days ahead. Come back when the reminder arrives.'
    : left > 0 ? `Schedule it for ${dateLabel(date)}. WhatsApp sends it even if your phone is off.` : 'It’s today, so just send it now.';
  $('#sendBtn').textContent = 'Open in WhatsApp';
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

// ---- import assistant ----
const log = $('#log');
function say(html, cls = '') {
  const el = document.createElement('div');
  el.className = `msg ${cls}`;
  el.innerHTML = html;
  log.append(el);
  log.scrollTop = log.scrollHeight;
  return el;
}
function openChat() {
  if (!log.childElementCount) say('Paste your list in any form, or attach a CSV or contacts (.vcf) file. I’ll read the names and dates, and you check them before they’re added.<small>Lines I can’t read on this phone go to Cloudflare’s AI, with phone numbers hidden.</small>');
  $('#chatDialog').showModal();
}

/** Groups lines into requests small enough for the server. */
function chunks(lines, size = 1500) {
  const out = [''];
  for (const line of lines) {
    if (out.at(-1).length + line.length > size && out.at(-1)) out.push('');
    out[out.length - 1] += `${line.slice(0, size)}\n`;
  }
  return out.filter(c => c.trim());
}

async function askAI(lines) {
  const found = [], failed = [];
  let error = '';
  for (const chunk of chunks(lines)) {
    const { masked, phones } = maskPhones(chunk);
    try {
      for (const p of await push.parseMessy(masked)) {
        const date = makeDate(p.day, p.month, p.year || null);
        // Keep only names that really appear in the text, so nothing is invented.
        if (!date || !p.name || !chunk.toLowerCase().includes(String(p.name).split(' ')[0].toLowerCase())) continue;
        const phone = phones[String(p.phone).match(/^PH(\d+)$/)?.[1]] || '';
        found.push({ name: String(p.name).trim(), type: p.type, label: p.label || '', ...date, phone, group: String(p.group || '').trim() });
      }
    } catch (e) {
      error = e.message;
      failed.push(...chunk.trim().split('\n'));
    }
  }
  return { found, failed, error };
}

async function importText(text) {
  text = text.trim().slice(0, 100_000);
  if (!text) return;
  say(esc(text.length > 600 ? `${text.slice(0, 600)}…` : text), 'me');
  const busy = say(`${shape()}<span>Reading your list…</span>`, 'busy');
  const local = parseBulk(text);
  const ai = local.rest.length ? await askAI(local.rest.slice(0, 200)) : { found: [], failed: [], error: '' };
  busy.remove();

  const ready = [];
  let skipped = 0;
  for (const raw of [...local.people, ...ai.found]) {
    const p = clean({ people: [{ ...raw, id: crypto.randomUUID() }] }).people[0];
    if (!p) continue;
    if ([...data.people, ...ready].some(x => sameEntry(x, p))) skipped++;
    else ready.push(p);
  }
  const notes = [
    skipped && `${skipped} already saved, so I left ${skipped === 1 ? 'it' : 'them'} out.`,
    ai.error && `${ai.failed.length} line(s) need the AI, which didn’t answer: ${ai.error}`,
    local.rest.length > 200 && `Only the first 200 unclear lines were read. Paste the rest separately.`,
  ].filter(Boolean).map(n => `<small>${esc(n)}</small>`).join('');
  if (!ready.length) return say(`${skipped ? 'Nothing new to add.' : 'I couldn’t find a name with a day and month. Try one person per line, like “Ravi 12 March 2004”.'}${notes}`);
  preview(ready, notes);
}

function preview(ready, notes) {
  const card = say('', 'wide');
  const draw = () => {
    card.innerHTML = `<b>Found ${ready.length}. Check, then add.</b><ul class="found">${ready.map((p, i) => `<li><span><b>${esc(p.name)}</b><small>${esc([p.day + ' ' + MONTHS[p.month - 1].slice(0, 3), p.year, p.type !== 'birthday' && occasionName(p), p.group, p.phone].filter(Boolean).join(' · '))}</small></span><button type="button" class="icon" data-i="${i}" aria-label="Remove ${esc(p.name)}">✕</button></li>`).join('')}</ul>${notes}<button type="button" class="filled" data-add ${ready.length ? '' : 'disabled'}>Add ${ready.length} ${ready.length === 1 ? 'date' : 'dates'}</button>`;
  };
  card.onclick = e => {
    const x = e.target.closest('[data-i]');
    if (x) { ready.splice(+x.dataset.i, 1); return draw(); }
    if (e.target.closest('[data-add]')) {
      const added = ready.filter(p => !data.people.some(x => sameEntry(x, p)));
      data.people.push(...added);
      data = clean(data);
      const ids = new Set(added.map(p => p.id));
      save();
      navigator.storage?.persist?.();
      card.onclick = e2 => {
        if (!e2.target.closest('[data-undo]')) return;
        data.people = data.people.filter(p => !ids.has(p.id));
        save();
        card.innerHTML = 'Removed them again.';
      };
      card.innerHTML = `<b>Added ${added.length} 🎉</b><button type="button" class="tonal" data-undo>Undo</button>`;
    }
  };
  draw();
  log.scrollTop = log.scrollHeight;
}

const dump = $('#dump');
const grow = () => { dump.style.height = 'auto'; dump.style.height = `${dump.scrollHeight + 4}px`; };
dump.oninput = grow;
$('#composer').onsubmit = async e => {
  e.preventDefault();
  const text = dump.value;
  if (!text.trim()) return;
  dump.value = ''; grow();
  const button = $('#composer .filled');
  button.disabled = true;
  try { await importText(text); } finally { button.disabled = false; }
};
$('#fileInput').onchange = async e => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  if (file.size > 2_000_000) return say('That file is too large. Keep it under 2 MB.');
  await importText(await file.text());
};

// ---- theme ----
const dark = matchMedia('(prefers-color-scheme: dark)');
const themeChoice = () => document.documentElement.dataset.theme || 'auto';
const isDark = () => themeChoice() === 'dark' || (themeChoice() === 'auto' && dark.matches);
function setTheme(t) {
  if (t === 'auto') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = t;
  try { localStorage.setItem('wishbell.theme', t); } catch { /* not remembered */ }
  $('meta[name=theme-color]').content = isDark() ? '#101217' : '#f8f9ff';
}
setTheme(themeChoice());
dark.addEventListener('change', () => setTheme(themeChoice()));
$('#themeBtn').onclick = () => setTheme(isDark() ? 'light' : 'dark');
$('#themeSeg').onchange = e => setTheme(e.target.value);

// ---- settings ----
const status = msg => ($('#status').textContent = msg);
function groupList() {
  const own = data.groups.filter(g => !['Friends', 'Family', 'Work'].includes(g));
  $('#groupSection').hidden = !own.length;
  $('#groupList').innerHTML = own.map(g => `<button type="button" class="chip" data-del="${esc(g)}" aria-label="Delete group ${esc(g)}">${esc(g)} ✕</button>`).join('');
}
$('#groupList').onclick = e => {
  const g = e.target.closest('[data-del]')?.dataset.del;
  if (!g) return;
  data.groups = data.groups.filter(x => x !== g);
  data.people.forEach(p => { if (p.group === g) p.group = ''; });
  save();
  groupList();
};
async function openSettings() {
  $('#timeInput').value = data.time;
  const on = await push.subscription().catch(() => null);
  $('#notifySwitch').checked = !!on;
  $(`#themeSeg [value=${themeChoice()}]`).checked = true;
  groupList();
  status('');
  $('#settingsDialog').showModal();
}
$('#timeInput').onchange = e => { if (e.target.value) { data.time = e.target.value; save(); } };

async function turnOn() {
  await push.enable();
  await push.sync(data.people, data.time);
  // A real notification right away is the proof that it works.
  await push.welcome();
}
$('#notifySwitch').onchange = async e => {
  const box = e.target;
  const want = box.checked;
  box.disabled = true;
  status(want ? 'Turning on…' : 'Turning off…');
  try {
    if (want) await turnOn(); else await push.disable();
    status(want ? 'Reminders are on.' : 'Reminders are off.');
  } catch (err) {
    box.checked = !!(await push.subscription().catch(() => null));
    status(err.message);
  }
  box.disabled = false;
  banner();
};
$('#alertBanner').onclick = async () => {
  try { await turnOn(); toast('Reminders are on'); }
  catch (e) { toast(e.message); }
  banner();
};

function download(name, type, text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
$('#icsBtn').onclick = () => {
  if (!data.people.length) return toast('Add someone first');
  download('wishbell.ics', 'text/calendar', toICS(data.people, data.time));
  toast('Open the downloaded file');
};
$('#exportBtn').onclick = () => download('wishbell-backup.json', 'application/json', JSON.stringify(data, null, 2));
$('#importInput').onchange = async e => {
  try {
    const incoming = clean(JSON.parse(await e.target.files[0].text()));
    if (!incoming.people.length) throw new Error();
    const byId = new Map([...data.people, ...incoming.people].map(p => [p.id, p]));
    data = clean({ ...data, people: [...byId.values()], groups: [...data.groups, ...incoming.groups] });
    await save();
    toast(`Restored ${incoming.people.length}`);
  } catch { toast('Not a Wishbell backup'); }
  e.target.value = '';
};

// ---- shared ----
function toast(msg, undo) {
  const t = $('#toast'), button = t.querySelector('button');
  // Inside an open sheet the toast has to live in the sheet, or it is hidden behind it.
  (document.querySelector('dialog[open]') || document.body).append(t);
  t.querySelector('span').textContent = msg;
  button.hidden = !undo;
  button.onclick = () => { undo(); t.classList.remove('show'); };
  t.classList.add('show');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.remove('show'), undo ? 6000 : 3000);
}
const byId = id => data.people.find(p => p.id === id);
$('#addBtn').onclick = () => openEdit(null);
$('#settingsBtn').onclick = openSettings;
$('#importBtn').onclick = openChat;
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
