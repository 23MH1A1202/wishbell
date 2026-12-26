// Pure date logic. All dates are the user's local time.
const DAY = 86400000;
export const startOfDay = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());

/** The date an occasion is celebrated in a given year. 29 Feb falls on 28 Feb in non-leap years. */
export function inYear(month, day, year) {
  const last = new Date(year, month, 0).getDate();
  return new Date(year, month - 1, Math.min(day, last));
}

export function nextOccurrence(p, now = new Date()) {
  const today = startOfDay(now);
  let d = inYear(p.month, p.day, today.getFullYear());
  if (d < today) d = inYear(p.month, p.day, today.getFullYear() + 1);
  return d;
}

// Math.round absorbs 23/25 hour days in daylight-saving zones.
export const daysUntil = (date, now = new Date()) => Math.round((startOfDay(date) - startOfDay(now)) / DAY);

export const yearsAt = (p, date) => (p.year && date.getFullYear() > p.year ? date.getFullYear() - p.year : null);

export function ordinal(n) {
  const t = n % 100;
  return n + (t >= 11 && t <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th'));
}

export const occasionName = p => (p.type === 'birthday' ? 'birthday' : p.type === 'anniversary' ? 'anniversary' : p.label || 'special day');

export function milestone(p, date) {
  const n = yearsAt(p, date);
  if (n === null) return '';
  if (p.type === 'birthday') return `turns ${n}`;
  return `${ordinal(n)} ${p.type === 'anniversary' ? 'anniversary' : 'year'}`;
}

/**
 * Every reminder for the next few years: one the day before and one on the day.
 * `expires` is midnight after the reminder day; a late reminder is still useful until then.
 */
export function buildReminders(people, time = '09:00', now = new Date(), years = 3, max = 1000) {
  const [h, m] = time.split(':').map(Number);
  const out = [];
  for (const p of people) {
    const first = nextOccurrence(p, now).getFullYear();
    for (let y = first; y < first + years; y++) {
      const date = inYear(p.month, p.day, y);
      const extra = milestone(p, date);
      for (const kind of ['eve', 'day']) {
        const on = new Date(y, date.getMonth(), date.getDate() - (kind === 'eve' ? 1 : 0));
        const at = new Date(on.getFullYear(), on.getMonth(), on.getDate(), h, m).getTime();
        const expires = new Date(on.getFullYear(), on.getMonth(), on.getDate() + 1).getTime();
        if (expires <= now.getTime()) continue;
        const when = kind === 'eve' ? 'Tomorrow' : 'Today';
        out.push({
          tag: `${p.id}:${y}-${p.month}-${p.day}:${kind}`,
          at, expires,
          title: `${when}: ${p.name}'s ${occasionName(p)}`,
          body: (extra ? `${p.name} ${extra}. ` : '') + (kind === 'eve' ? 'Tap to get your wish ready.' : 'Tap to send your wish.'),
          url: `./?p=${encodeURIComponent(p.id)}`,
        });
      }
    }
  }
  return out.sort((a, b) => a.at - b.at).slice(0, max);
}

export function waNumber(phone, countryCode = '91') {
  const raw = String(phone || '').trim();
  let d = raw.replace(/\D/g, '');
  if (!d) return '';
  if (raw.startsWith('+')) return d;
  if (d.startsWith('00')) return d.slice(2);
  d = d.replace(/^0+/, '');
  return d.length === 10 ? countryCode + d : d;
}

export const waLink = (phone, text) => `https://wa.me/${waNumber(phone)}?text=${encodeURIComponent(text)}`;

const icsText = s => String(s).replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1');
const pad = n => String(n).padStart(2, '0');

/** Yearly calendar events placed on the day BEFORE each occasion, as a backup alarm. */
export function toICS(people, time = '09:00', now = new Date()) {
  const [h, m] = time.split(':');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Wishbell//EN'];
  for (const p of people) {
    const next = nextOccurrence(p, now);
    const eve = new Date(next.getFullYear(), next.getMonth(), next.getDate() - 1);
    // "Last day of February" cannot be written as a fixed date.
    let rule = 'FREQ=YEARLY';
    if (p.month === 3 && p.day === 1) rule += ';BYMONTH=2;BYMONTHDAY=-1';
    if (p.month === 2 && p.day === 29) rule += ';BYMONTH=2;BYMONTHDAY=-2';
    const title = `Tomorrow: ${p.name}'s ${occasionName(p)}`;
    lines.push('BEGIN:VEVENT', `UID:${p.id}@wishbell`,
      `DTSTAMP:${now.toISOString().replace(/[-:]|\.\d{3}/g, '')}`,
      `DTSTART:${eve.getFullYear()}${pad(eve.getMonth() + 1)}${pad(eve.getDate())}T${h}${m}00`,
      'DURATION:PT15M', `RRULE:${rule}`, `SUMMARY:${icsText(title)}`,
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsText(title)}`, 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}
