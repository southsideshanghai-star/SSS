// Время по Бишкеку. В Кыргызстане нет перехода на летнее время, поэтому
// используется фиксированное смещение UTC+6 — так результат одинаков на любом
// устройстве, независимо от его часового пояса и поддержки Intl.

import type { Due, ISODate, ISOTime } from './types';

export const BISHKEK_OFFSET_MIN = 360;

export interface LocalParts {
  y: number;
  m: number; // 1..12
  d: number;
  hh: number;
  mm: number;
  dow: number; // 0 = воскресенье
}

export function toLocal(date: Date | ISOTime, offsetMin = BISHKEK_OFFSET_MIN): LocalParts {
  const t = (typeof date === 'string' ? new Date(date) : date).getTime() + offsetMin * 60_000;
  const x = new Date(t);
  return {
    y: x.getUTCFullYear(),
    m: x.getUTCMonth() + 1,
    d: x.getUTCDate(),
    hh: x.getUTCHours(),
    mm: x.getUTCMinutes(),
    dow: x.getUTCDay(),
  };
}

/** Момент времени по местным часам Бишкека → Date (UTC внутри). */
export function fromLocal(y: number, m: number, d: number, hh = 0, mm = 0, offsetMin = BISHKEK_OFFSET_MIN): Date {
  return new Date(Date.UTC(y, m - 1, d, hh, mm) - offsetMin * 60_000);
}

export function localDate(date: Date | ISOTime = new Date()): ISODate {
  const p = toLocal(date);
  return `${p.y}-${pad(p.m)}-${pad(p.d)}`;
}

export function parseISODate(s: ISODate): { y: number; m: number; d: number } {
  const [y, m, d] = s.split('-').map(Number);
  return { y, m, d };
}

export function addDays(date: ISODate, n: number): ISODate {
  const { y, m, d } = parseISODate(date);
  const x = new Date(Date.UTC(y, m - 1, d + n));
  return `${x.getUTCFullYear()}-${pad(x.getUTCMonth() + 1)}-${pad(x.getUTCDate())}`;
}

export function daysBetween(a: ISODate, b: ISODate): number {
  const pa = parseISODate(a);
  const pb = parseISODate(b);
  return Math.round((Date.UTC(pb.y, pb.m - 1, pb.d) - Date.UTC(pa.y, pa.m - 1, pa.d)) / 86_400_000);
}

export function atLocal(date: ISODate, hh: number, mm = 0): Date {
  const { y, m, d } = parseISODate(date);
  return fromLocal(y, m, d, hh, mm);
}

export function pad(n: number): string {
  return String(n).padStart(2, '0');
}

export function hhmm(date: Date | ISOTime): string {
  const p = toLocal(date);
  return `${pad(p.hh)}:${pad(p.mm)}`;
}

const MONTHS_GEN = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const DOW_SHORT = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
export const DOW_ACC = ['воскресенье', 'понедельник', 'вторник', 'среду', 'четверг', 'пятницу', 'субботу'];

/** «сегодня», «завтра», «вчера» или «пт, 5 декабря». */
export function humanDay(date: ISODate, today: ISODate = localDate()): string {
  const diff = daysBetween(today, date);
  if (diff === 0) return 'сегодня';
  if (diff === 1) return 'завтра';
  if (diff === 2) return 'послезавтра';
  if (diff === -1) return 'вчера';
  const { y, m, d } = parseISODate(date);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${DOW_SHORT[dow]}, ${d} ${MONTHS_GEN[m - 1]}`;
}

export function humanDateTime(t: Date | ISOTime, today: ISODate = localDate()): string {
  return `${humanDay(localDate(t), today)}, ${hhmm(t)}`;
}

export function formatDateRu(date: ISODate): string {
  const { y, m, d } = parseISODate(date);
  return `${pad(d)}.${pad(m)}.${y}`;
}

/** Текст срока задачи: «завтра после 15:00», «сегодня в 11:00», «до пятницы». */
export function dueText(due: Due, today: ISODate = localDate()): string {
  switch (due.kind) {
    case 'exact':
      return `${humanDay(localDate(due.at), today)} в ${hhmm(due.at)}`;
    case 'window': {
      const day = humanDay(localDate(due.start), today);
      const s = hhmm(due.start);
      const e = hhmm(due.end);
      if (e >= '19:00') return `${day} после ${s}`;
      return `${day} с ${s} до ${e}`;
    }
    case 'date':
      return humanDay(due.date, today);
    case 'none':
      return 'без срока';
  }
}

/** Момент, после которого задача считается просроченной. */
export function dueDeadline(due: Due): Date | null {
  switch (due.kind) {
    case 'exact':
      return new Date(due.at);
    case 'window':
      return new Date(due.end);
    case 'date':
      return atLocal(due.date, 23, 59);
    default:
      return null;
  }
}

/** Момент начала, для сортировки. */
export function dueStart(due: Due): Date | null {
  switch (due.kind) {
    case 'exact':
      return new Date(due.at);
    case 'window':
      return new Date(due.start);
    case 'date':
      return atLocal(due.date, 9, 0);
    default:
      return null;
  }
}

export function dueDate(due: Due): ISODate | null {
  const s = dueStart(due);
  return s ? localDate(s) : null;
}
