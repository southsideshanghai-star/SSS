// Даты и время из речи: «завтра после трёх», «в пятницу в 11», «сегодня вечером».
// «после трёх» → окно 15:00–20:00, «в три» → точно 15:00.

import type { Due, ISODate } from '../types';
import { addDays, atLocal, localDate, toLocal } from '../time';
import { normKeepLength } from './tokens';

export const WORKDAY_END_HOUR = 20;

export interface DateHit {
  due: Due;
  start: number;
  end: number;
  hasDay: boolean;
  hasTime: boolean;
}

const B = '(?:^|[^а-яa-z0-9])'; // граница слова для кириллицы
const E = '(?=[^а-яa-z0-9]|$)';

const HOURS: Record<string, number> = {
  час: 1, часу: 1, одного: 1, один: 1,
  два: 2, двух: 2,
  три: 3, трех: 3,
  четыре: 4, четырех: 4,
  пять: 5, пяти: 5,
  шесть: 6, шести: 6,
  семь: 7, семи: 7,
  восемь: 8, восьми: 8,
  девять: 9, девяти: 9,
  десять: 10, десяти: 10,
  одиннадцать: 11, одиннадцати: 11,
  двенадцать: 12, двенадцати: 12,
};

const HOUR_ALT = Object.keys(HOURS).sort((a, b) => b.length - a.length).join('|');

const WEEKDAYS: [RegExp, number][] = [
  [/понедельник[а]?/, 1],
  [/вторник[а]?/, 2],
  [/сред[уаые]/, 3],
  [/четверг[а]?/, 4],
  [/пятниц[уаые]/, 5],
  [/суббот[уаые]/, 6],
  [/воскресень[ея]/, 0],
];

const MONTHS: [RegExp, number][] = [
  [/январ[яьюе]/, 1], [/феврал[яьюе]/, 2], [/март[ауе]?/, 3], [/апрел[яьюе]/, 4], [/ма[яюе]/, 5], [/июн[яьюе]/, 6],
  [/июл[яьюе]/, 7], [/август[ауе]?/, 8], [/сентябр[яьюе]/, 9], [/октябр[яьюе]/, 10], [/ноябр[яьюе]/, 11], [/декабр[яьюе]/, 12],
];

function hourValue(word: string): number | undefined {
  if (/^\d{1,2}$/.test(word)) return Number(word);
  return HOURS[word];
}

/** Часы 1–7 без «утра» — дневные (13–19); 8–11 — утренние, если не сказано «вечера». */
function toDayHour(h: number, qualifier?: string): number {
  if (qualifier && /утра|ночи/.test(qualifier)) return h === 12 ? 0 : h;
  if (qualifier && /вечера|дня/.test(qualifier)) return h < 12 ? h + 12 : h;
  if (h >= 1 && h <= 7) return h + 12;
  return h;
}

interface TimeHit {
  kind: 'exact' | 'window';
  h1: number;
  m1: number;
  h2?: number;
  m2?: number;
  start: number;
  end: number;
}

function findTime(n: string): TimeHit | null {
  let m: RegExpExecArray | null;
  const q = '(?:\\s+(утра|дня|вечера|ночи))?';
  // с трёх до пяти / с 15 до 17
  m = new RegExp(`${B}(с)\\s+(\\d{1,2}|${HOUR_ALT})(?::(\\d{2}))?\\s+до\\s+(\\d{1,2}|${HOUR_ALT})(?::(\\d{2}))?${q}${E}`).exec(n);
  if (m) {
    const h1 = toDayHour(hourValue(m[2])!, m[6]);
    let h2 = toDayHour(hourValue(m[4])!, m[6]);
    if (h2 <= h1) h2 += 12;
    return { kind: 'window', h1, m1: Number(m[3] ?? 0), h2, m2: Number(m[5] ?? 0), start: m.index + m[0].indexOf(m[1]), end: m.index + m[0].length };
  }
  // после трёх / после 15:00
  m = new RegExp(`${B}(после)\\s+(\\d{1,2}|${HOUR_ALT})(?:[:.](\\d{2}))?(?:\\s+часов|\\s+часа)?${q}${E}`).exec(n);
  if (m) {
    const h1 = /^\d/.test(m[2]) && Number(m[2]) >= 13 ? Number(m[2]) : toDayHour(hourValue(m[2])!, m[4]);
    const h2 = h1 >= WORKDAY_END_HOUR - 1 ? Math.min(h1 + 2, 23) : WORKDAY_END_HOUR;
    return { kind: 'window', h1, m1: Number(m[3] ?? 0), h2, m2: 0, start: m.index + m[0].indexOf(m[1]), end: m.index + m[0].length };
  }
  // около трёх / в районе трёх
  m = new RegExp(`${B}(около|в районе|примерно в)\\s+(\\d{1,2}|${HOUR_ALT})(?:[:.](\\d{2}))?${q}${E}`).exec(n);
  if (m) {
    const h = /^\d/.test(m[2]) && Number(m[2]) >= 13 ? Number(m[2]) : toDayHour(hourValue(m[2])!, m[4]);
    const mm = Number(m[3] ?? 0);
    const s = h * 60 + mm - 30;
    const e = h * 60 + mm + 30;
    return { kind: 'window', h1: Math.floor(s / 60), m1: s % 60, h2: Math.floor(e / 60), m2: e % 60, start: m.index + m[0].indexOf(m[1]), end: m.index + m[0].length };
  }
  // в 15:00 / в 15.30 / к 15:00
  m = new RegExp(`${B}(в|к|на)\\s+(\\d{1,2})[:.](\\d{2})${E}`).exec(n);
  if (m) {
    const hRaw = Number(m[2]);
    const h = hRaw >= 13 || hRaw === 0 ? hRaw : toDayHour(hRaw);
    return { kind: 'exact', h1: h, m1: Number(m[3]), start: m.index + m[0].indexOf(m[1]), end: m.index + m[0].length };
  }
  // в три / в 3 / в три часа / в 3 часа дня / в три тридцать
  m = new RegExp(`${B}(в|к)\\s+(\\d{1,2}|${HOUR_ALT})(?:\\s+(тридцать|пятнадцать|сорок пять))?(?:\\s+(?:часов|часа|час))?${q}${E}`).exec(n);
  if (m) {
    const raw = m[2];
    const hv = hourValue(raw)!;
    const h = /^\d/.test(raw) && hv >= 13 ? hv : toDayHour(hv, m[4]);
    const mm = m[3] === 'тридцать' ? 30 : m[3] === 'пятнадцать' ? 15 : m[3] === 'сорок пять' ? 45 : 0;
    // «в два варианта» и т.п. не время: требуем, чтобы рядом не было существительного-счётного
    const after = n.slice(m.index + m[0].length, m.index + m[0].length + 12);
    if (/^\s*(вариант|квартир|объект|комнат|раз)/.test(after)) return null;
    return { kind: 'exact', h1: h, m1: mm, start: m.index + m[0].indexOf(m[1]), end: m.index + m[0].length };
  }
  // части дня
  const parts: [RegExp, number, number, number, number][] = [
    [/(до обеда)/, 9, 0, 13, 0],
    [/(после обеда)/, 14, 0, WORKDAY_END_HOUR, 0],
    [/(в обед)/, 12, 30, 14, 0],
    [/(с утра|утром)/, 9, 0, 12, 0],
    [/(днем)/, 12, 0, 17, 0],
    [/(вечером)/, 17, 0, 21, 0],
  ];
  for (const [re, h1, m1, h2, m2] of parts) {
    m = new RegExp(`${B}${re.source}${E}`).exec(n);
    if (m) return { kind: 'window', h1, m1, h2, m2, start: m.index + m[0].indexOf(m[1]), end: m.index + m[0].length };
  }
  return null;
}

interface DayHit {
  date: ISODate;
  start: number;
  end: number;
}

function findDay(n: string, today: ISODate): DayHit | null {
  let m: RegExpExecArray | null;
  const simple: [string, number][] = [
    ['послезавтра', 2],
    ['завтра', 1],
    ['сегодня', 0],
    ['вчера', -1],
  ];
  for (const [w, k] of simple) {
    m = new RegExp(`${B}(${w})${E}`).exec(n);
    if (m) return { date: addDays(today, k), start: m.index + m[0].indexOf(m[1]), end: m.index + m[0].length };
  }
  m = new RegExp(`${B}(через\\s+(день|пару дней|неделю|(\\d+|два|три|четыре|пять)\\s+дн(?:я|ей)))${E}`).exec(n);
  if (m) {
    const w = m[2];
    const map: Record<string, number> = { два: 2, три: 3, четыре: 4, пять: 5 };
    const k = w === 'день' ? 2 : w === 'пару дней' ? 2 : w === 'неделю' ? 7 : Number(m[3]) || map[m[3]] || 2;
    return { date: addDays(today, k), start: m.index + m[0].indexOf(m[1]), end: m.index + m[0].length };
  }
  m = new RegExp(`${B}(на следующей неделе)${E}`).exec(n);
  if (m) {
    const dow = toLocal(atLocal(today, 12)).dow;
    const toMon = ((8 - dow) % 7) || 7;
    return { date: addDays(today, toMon), start: m.index + m[0].indexOf(m[1]), end: m.index + m[0].length };
  }
  for (const [re, wd] of WEEKDAYS) {
    m = new RegExp(`${B}((?:в|во|к|до|на)\\s+(?:эту\\s+|этот\\s+|следующую\\s+|следующий\\s+)?${re.source})${E}`).exec(n);
    if (m) {
      const dow = toLocal(atLocal(today, 12)).dow;
      let diff = (wd - dow + 7) % 7;
      if (diff === 0) diff = 7;
      if (/следующ/.test(m[1]) && diff < 7) diff += 7;
      return { date: addDays(today, diff), start: m.index + m[0].indexOf(m[1]), end: m.index + m[0].length };
    }
  }
  // 15 декабря / 15-го декабря
  for (const [re, month] of MONTHS) {
    m = new RegExp(`${B}((\\d{1,2})(?:-?го)?\\s+${re.source})${E}`).exec(n);
    if (m) {
      const d = Number(m[2]);
      const ty = Number(today.slice(0, 4));
      let y = ty;
      const candidate = `${y}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      if (candidate < today) y++;
      return { date: `${y}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`, start: m.index + m[0].indexOf(m[1]), end: m.index + m[0].length };
    }
  }
  // 15.12
  m = new RegExp(`${B}((\\d{1,2})\\.(\\d{1,2})(?:\\.(\\d{2,4}))?)${E}`).exec(n);
  if (m) {
    const d = Number(m[2]);
    const mo = Number(m[3]);
    if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
      const ty = Number(today.slice(0, 4));
      let y = m[4] ? (m[4].length === 2 ? 2000 + Number(m[4]) : Number(m[4])) : ty;
      const cand = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      if (!m[4] && cand < today) y++;
      return { date: `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`, start: m.index + m[0].indexOf(m[1]), end: m.index + m[0].length };
    }
  }
  return null;
}

/** Ищет срок в фрагменте текста. now — текущий момент (для «сегодня»). */
export function findDue(text: string, now: Date): DateHit | null {
  const n = normKeepLength(text);
  const today = localDate(now);
  const day = findDay(n, today);
  // время ищем вне найденного фрагмента даты, чтобы «15.12» не стало временем
  const masked = day ? n.slice(0, day.start) + ' '.repeat(day.end - day.start) + n.slice(day.end) : n;
  const time = findTime(masked);
  if (!day && !time) return null;
  const start = Math.min(day?.start ?? Infinity, time?.start ?? Infinity);
  const end = Math.max(day?.end ?? -Infinity, time?.end ?? -Infinity);
  if (!time) return { due: { kind: 'date', date: day!.date }, start, end, hasDay: true, hasTime: false };
  let date = day?.date ?? today;
  if (!day) {
    // только время: если уже прошло — завтра
    const startT = atLocal(today, time.h1, time.m1);
    if (startT.getTime() < now.getTime()) date = addDays(today, 1);
  }
  if (time.kind === 'exact') {
    return { due: { kind: 'exact', at: atLocal(date, time.h1, time.m1).toISOString() }, start, end, hasDay: !!day, hasTime: true };
  }
  return {
    due: { kind: 'window', start: atLocal(date, time.h1, time.m1).toISOString(), end: atLocal(date, time.h2!, time.m2 ?? 0).toISOString() },
    start,
    end,
    hasDay: !!day,
    hasTime: true,
  };
}
