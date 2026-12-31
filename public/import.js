// Turns dumped text (lines, CSV, contact files) into people. Runs on the device.
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const DATE_RULES = [
  [/\b((?:19|20)\d\d)[-/.](\d{1,2})[-/.](\d{1,2})\b/, m => [+m[3], +m[2], +m[1]]],
  [/\b(\d{1,2})[-/.](\d{1,2})(?:[-/.](\d{4}|\d{2}))?\b/, m => [+m[1], +m[2], m[3]]], // day first
  [new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?[\\s\\-]*(?:of\\s+)?${MONTH}\\b\\.?(?:[\\s,\\-]*((?:19|20)\\d\\d))?`, 'i'), m => [+m[1], monthNo(m[2]), m[3]]],
  [new RegExp(`\\b${MONTH}\\.?[\\s\\-]*(\\d{1,2})(?:st|nd|rd|th)?\\b(?:[\\s,\\-]*((?:19|20)\\d\\d))?`, 'i'), m => [+m[2], monthNo(m[1]), m[3]]],
];
const monthNo = s => MONTHS.indexOf(s.slice(0, 3).toLowerCase()) + 1;

function fullYear(y, now) {
  if (y === undefined || y === '' || y === null) return null;
  y = +y;
  if (y < 100) y += y > now.getFullYear() % 100 ? 1900 : 2000;
  return y >= 1900 && y <= now.getFullYear() ? y : null;
}
export function makeDate(day, month, year, now = new Date()) {
  const y = fullYear(year, now);
  if (!(month >= 1 && month <= 12 && day >= 1 && day <= new Date(y || 2000, month, 0).getDate())) return null;
  return { day, month, year: y };
}
function findDates(text, now) {
  const found = [];
  let rest = text;
  for (const [re, read] of DATE_RULES) {
    let m;
    while ((m = rest.match(re))) {
      const d = makeDate(...read(m), now);
      if (d) found.push(d);
      rest = rest.slice(0, m.index) + ' ' + rest.slice(m.index + m[0].length);
    }
  }
  return { found, rest };
}

// Fixed phone shapes, so a year written just before a number is not swallowed into it.
const PHONE = /(?<![\w/.])(?:\+\d[\d ()-]{8,16}\d|(?:91[ -])?(?:\d{10,12}|\d{5}[ -]\d{5}|\d{3}[ -]\d{3}[ -]\d{4}|\d{4}[ -]\d{3}[ -]\d{3}|\(\d{3}\) ?\d{3}[ -]?\d{4}))(?![\w/]|\.\d)/g;
/** Swaps phone numbers for tokens, so they are never sent to the AI. */
export function maskPhones(text) {
  const phones = [];
  const masked = text.replace(PHONE, s => `PH${phones.push(s.trim()) - 1}`);
  return { masked, phones };
}

const GROUPS = { friend: 'Friends', friends: 'Friends', family: 'Family', work: 'Work', office: 'Work', colleague: 'Work', colleagues: 'Work' };
const RELATIVES = /^(mom|mum|amma|mother|dad|nanna|father|brother|sister|anna|akka|thammudu|chelli)$/i;
const FILLER = /\b(birth ?day|b ?day|bday|dob|d\.o\.b|date of birth|born|anniversary|wedding|marriage|phone|mobile|whatsapp|contact|number|no|ph|on|is|date)\b/gi;

function tidy(s) {
  return s.replace(/^\s*(\d{1,3}[.)]|[-*•▪])\s+/, '').replace(/['’]s\b/g, '').replace(/[|,;:=\t()[\]_–—\-\/]+/g, ' ').replace(/\s+/g, ' ').replace(/^[\s.]+|[\s.]+$/g, '').trim();
}

/** One line we are sure about, or null so the AI can have a look. */
export function parseLine(line, group = '', now = new Date()) {
  let phone = '';
  const noPhone = line.replace(PHONE, s => (phone ? s : ((phone = s.trim()), ' ')));
  const { found, rest } = findDates(noPhone, now);
  if (found.length !== 1) return null;
  const type = /anniversary|wedding|marriage/i.test(rest) ? 'anniversary' : 'birthday';
  let name = tidy(rest.replace(FILLER, ' '));
  const words = name.split(' ').filter(Boolean);
  const last = words.at(-1)?.toLowerCase();
  if (GROUPS[last] && words.length > 1) { group = GROUPS[last]; words.pop(); name = words.join(' '); }
  if (!name || words.length > 4 || name.length > 40 || /\d/.test(name) || /\b(and then|turns|will|his|her|my|the)\b/i.test(name)) return null;
  if (!group && RELATIVES.test(name)) group = 'Family';
  return { name: name.replace(/(^|\s)\p{Ll}/gu, c => c.toUpperCase()), type, ...found[0], phone, group, label: '' };
}

function parseVCards(text, now) {
  const people = [];
  for (const card of text.replace(/\r?\n[ \t]/g, '').split(/BEGIN:VCARD/i).slice(1)) {
    const get = k => card.match(new RegExp(`^(?:item\\d+\\.)?${k}(?:;[^:\\n]*)?:(.*)$`, 'im'))?.[1].trim() || '';
    const b = get('BDAY').match(/^(\d{4}|--)-?(\d\d)-?(\d\d)/);
    const name = get('FN').replace(/\\(.)/g, '$1');
    const date = b && makeDate(+b[3], +b[2], b[1] === '--' ? null : b[1], now);
    if (name && date) people.push({ name, type: 'birthday', ...date, phone: get('TEL'), group: '', label: '' });
  }
  return people;
}

function splitCSV(line, sep) {
  const out = [''];
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') { if (quoted && line[i + 1] === '"') { out[out.length - 1] += '"'; i++; } else quoted = !quoted; }
    else if (c === sep && !quoted) out.push('');
    else out[out.length - 1] += c;
  }
  return out.map(s => s.trim());
}

/** Tables with a header row, pasted from a spreadsheet or CSV file. */
function parseTable(lines, now) {
  const sep = ['\t', ';', ','].find(s => lines[0].includes(s));
  if (!sep) return null;
  const head = splitCSV(lines[0], sep).map(h => h.toLowerCase());
  const col = re => head.findIndex(h => re.test(h));
  const c = { name: col(/name/), date: col(/birth|dob|date|anniv/), phone: col(/phone|mobile|whatsapp|number|contact/), group: col(/group|relation|category/), type: col(/type|occasion|event/) };
  if (c.name < 0 || c.date < 0) return null;
  const people = [], rest = [];
  for (const line of lines.slice(1)) {
    const v = splitCSV(line, sep);
    const date = findDates(v[c.date] || '', now).found[0];
    if (!v[c.name] || !date) { rest.push(line); continue; }
    const g = v[c.group] || '';
    const anniversary = /anniv|wedding|marriage/i.test(v[c.type] || head[c.date]);
    people.push({ name: v[c.name], type: anniversary ? 'anniversary' : 'birthday', ...date, phone: v[c.phone] || '', group: GROUPS[g.toLowerCase()] || g, label: '' });
  }
  return { people, rest };
}

export function parseBulk(text, now = new Date()) {
  if (/BEGIN:VCARD/i.test(text)) return { people: parseVCards(text, now), rest: [] };
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  if (!lines.length) return { people: [], rest: [] };
  const table = parseTable(lines, now);
  if (table) return table;
  const people = [], rest = [];
  let group = '';
  for (const line of lines) {
    const heading = line.match(/^[#*\s]*(friends?|family|work|office|colleagues?)\b[\s:*-]*$/i);
    if (heading) { group = GROUPS[heading[1].toLowerCase()]; continue; }
    const p = parseLine(line, group, now);
    if (p) people.push(p);
    else rest.push(group ? `${line} (group: ${group})` : line);
  }
  return { people, rest };
}

export const sameEntry = (a, b) => a.type === b.type && a.month === b.month && a.day === b.day && a.name.trim().toLowerCase() === b.name.trim().toLowerCase();
