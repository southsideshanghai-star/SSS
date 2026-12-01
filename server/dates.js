// Работа с датами. Даты храним строками "YYYY-MM-DD", время — "HH:MM"
// (локальное время в часовом поясе TIMEZONE).

export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export function isValidDate(s) {
  if (typeof s !== 'string' || !DATE_RE.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export function addDays(date, n) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function toMinutes(time) {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
}

const dayFormatters = new Map();
export function todayIn(tz, now = Date.now()) {
  if (!dayFormatters.has(tz)) {
    dayFormatters.set(
      tz,
      new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }),
    );
  }
  return dayFormatters.get(tz).format(new Date(now));
}

const partFormatters = new Map();
function tzOffsetMs(utcMs, tz) {
  if (!partFormatters.has(tz)) {
    partFormatters.set(
      tz,
      new Intl.DateTimeFormat('en-US', {
        timeZone: tz,
        hourCycle: 'h23',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }),
    );
  }
  const parts = partFormatters.get(tz).formatToParts(new Date(utcMs));
  const get = (type) => Number(parts.find((p) => p.type === type).value);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return asUtc - Math.floor(utcMs / 1000) * 1000;
}

/** Локальные дата+время в поясе tz → миллисекунды UTC. */
export function zonedToUtc(date, time, tz) {
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm] = time.split(':').map(Number);
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  const offset = tzOffsetMs(guess, tz);
  let utc = guess - offset;
  const offset2 = tzOffsetMs(utc, tz);
  if (offset2 !== offset) utc = guess - offset2;
  return utc;
}

const ruShort = new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'long' });
const ruDay = new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC', day: 'numeric', month: 'long' });

/** "пн, 7 декабря" */
export function formatDateRu(date) {
  return ruShort.format(new Date(`${date}T00:00:00Z`));
}

/** "7 декабря" */
export function formatDayMonthRu(date) {
  return ruDay.format(new Date(`${date}T00:00:00Z`));
}
