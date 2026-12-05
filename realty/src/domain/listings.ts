// Мониторинг публикаций: история замеров и прирост.
// Если площадка показывает накопительный счётчик, прирост = разница между соседними
// удачными замерами. Первый замер — начальное значение. «Нет замера», «снято» и
// настоящий ноль различаются.

import type { ISODate, Listing, ListingSnapshot, Platform } from './types';
import { addDays, daysBetween } from './time';

export interface Metrics {
  views?: number;
  favorites?: number;
  contacts?: number;
  messages?: number;
}

export const METRIC_KEYS: (keyof Metrics)[] = ['views', 'favorites', 'contacts', 'messages'];

export type DayCell =
  | { date: ISODate; kind: 'baseline'; value: Metrics; snapshot: ListingSnapshot }
  | { date: ISODate; kind: 'ok'; value: Metrics; delta: Metrics; spanDays: number; reset: (keyof Metrics)[]; snapshot: ListingSnapshot }
  | { date: ISODate; kind: 'missing' }
  | { date: ISODate; kind: 'removed'; snapshot: ListingSnapshot };

export const PLATFORM_INFO: Record<Platform, { title: string; short: string; metrics: Partial<Record<keyof Metrics, string>>; note: string }> = {
  house_kg: {
    title: 'House.kg',
    short: 'House',
    metrics: { views: 'Просмотры', favorites: 'В избранном', contacts: 'Обращения' },
    note: 'Значения берутся из страницы объявления или кабинета House.kg. Счётчик просмотров накопительный; методика подсчёта площадкой не раскрыта, поэтому сравнивайте динамику, а не абсолютные числа с другими площадками.',
  },
  lalafo: {
    title: 'Lalafo',
    short: 'Lalafo',
    metrics: { views: 'Просмотры', favorites: 'Избранное', contacts: 'Звонки', messages: 'Сообщения' },
    note: 'Статистика по объявлению есть в кабинете Lalafo (расширенная — в Pro-аккаунте). Публичного API нет: данные вносятся импортом файла или скриншота с подтверждением. Просмотры Lalafo не складываются с просмотрами House.kg.',
  },
  instagram: {
    title: 'Instagram',
    short: 'Insta',
    metrics: { views: 'Охват', favorites: 'Сохранения', messages: 'Сообщения' },
    note: 'Охват Instagram — это не просмотры объявления; сравнивать с площадками нельзя.',
  },
  other: { title: 'Другая площадка', short: 'Другое', metrics: { views: 'Просмотры', contacts: 'Обращения' }, note: '' },
};

/** Дни от первого замера до today (включительно) с состоянием каждого дня. */
export function listingDays(listing: Listing, snapshots: ListingSnapshot[], today: ISODate): DayCell[] {
  const own = snapshots.filter((s) => s.listingId === listing.id).sort((a, b) => a.date.localeCompare(b.date) || a.takenAt.localeCompare(b.takenAt));
  if (!own.length) return [];
  // последний замер за день считается итоговым
  const byDate = new Map<ISODate, ListingSnapshot>();
  for (const s of own) byDate.set(s.date, s);
  const first = own[0].date;
  const cells: DayCell[] = [];
  let prev: { value: Metrics; date: ISODate } | null = null;
  for (let d = first; d <= today; d = addDays(d, 1)) {
    const snap = byDate.get(d);
    if (!snap) {
      cells.push({ date: d, kind: 'missing' });
      continue;
    }
    if (snap.status === 'removed') {
      cells.push({ date: d, kind: 'removed', snapshot: snap });
      continue;
    }
    const value: Metrics = { views: snap.views, favorites: snap.favorites, contacts: snap.contacts, messages: snap.messages };
    if (listing.counterMode === 'daily') {
      cells.push({ date: d, kind: 'ok', value, delta: value, spanDays: 1, reset: [], snapshot: snap });
      prev = { value, date: d };
      continue;
    }
    if (!prev) {
      cells.push({ date: d, kind: 'baseline', value, snapshot: snap });
      prev = { value, date: d };
      continue;
    }
    const delta: Metrics = {};
    const reset: (keyof Metrics)[] = [];
    for (const k of METRIC_KEYS) {
      const a = prev.value[k];
      const b = value[k];
      if (a == null || b == null) continue;
      if (b < a) reset.push(k); // счётчик обнулился (переопубликация) — прирост неизвестен
      else delta[k] = b - a;
    }
    cells.push({ date: d, kind: 'ok', value, delta, spanDays: daysBetween(prev.date, d), reset, snapshot: snap });
    prev = { value, date: d };
  }
  return cells;
}

export type Last24 =
  | { kind: 'ok'; delta: Metrics; spanDays: number; value: Metrics }
  | { kind: 'baseline'; value: Metrics }
  | { kind: 'missing_today'; lastDate?: ISODate }
  | { kind: 'removed'; since: ISODate }
  | { kind: 'no_data' };

export function last24(listing: Listing, snapshots: ListingSnapshot[], today: ISODate): Last24 {
  const days = listingDays(listing, snapshots, today);
  if (!days.length) return { kind: 'no_data' };
  const t = days[days.length - 1];
  if (t.kind === 'removed') {
    let since = t.date;
    for (let i = days.length - 1; i >= 0 && days[i].kind === 'removed'; i--) since = days[i].date;
    return { kind: 'removed', since };
  }
  if (t.kind === 'missing') {
    const lastOk = [...days].reverse().find((x) => x.kind === 'ok' || x.kind === 'baseline');
    return { kind: 'missing_today', lastDate: lastOk?.date };
  }
  if (t.kind === 'baseline') return { kind: 'baseline', value: t.value };
  return { kind: 'ok', delta: t.delta, spanDays: t.spanDays, value: t.value };
}

/** Сумма приростов за последние n дней (по удачным замерам). */
export function sumDelta(cells: DayCell[], n: number, key: keyof Metrics): { sum: number; covered: number } {
  const tail = cells.slice(-n);
  let sum = 0;
  let covered = 0;
  for (const c of tail) {
    if (c.kind === 'ok' && c.delta[key] != null) {
      sum += c.delta[key]!;
      covered += c.spanDays;
    }
  }
  return { sum, covered };
}

export function plural(n: number, forms: [string, string, string]): string {
  const a = Math.abs(n) % 100;
  const b = a % 10;
  if (a > 10 && a < 20) return forms[2];
  if (b > 1 && b < 5) return forms[1];
  if (b === 1) return forms[0];
  return forms[2];
}

export function metricPhrase(key: keyof Metrics, n: number, platform: Platform): string {
  const forms: Record<keyof Metrics, [string, string, string]> = {
    views: ['просмотр', 'просмотра', 'просмотров'],
    favorites: ['добавление в избранное', 'добавления в избранное', 'добавлений в избранное'],
    contacts: platform === 'lalafo' ? ['звонок', 'звонка', 'звонков'] : ['обращение', 'обращения', 'обращений'],
    messages: ['сообщение', 'сообщения', 'сообщений'],
  };
  return `${n} ${plural(n, forms[key])}`;
}

// ── Импорт статистики ───────────────────────────────────────────────

export interface ImportRow {
  externalId?: string;
  url?: string;
  date?: ISODate;
  views?: number;
  favorites?: number;
  contacts?: number;
  messages?: number;
  status?: 'ok' | 'removed';
  raw: string;
}

const HEADER_MAP: [RegExp, keyof ImportRow][] = [
  [/^(id|ид|номер|объявление|external_?id|ad_?id)$/i, 'externalId'],
  [/^(url|ссылка|link)$/i, 'url'],
  [/^(дата|date|день)$/i, 'date'],
  [/^(просмотры|просмотров|views|показы)$/i, 'views'],
  [/^(избранное|в избранном|favorites|лайки|likes)$/i, 'favorites'],
  [/^(обращения|звонки|calls|contacts|показ телефона|телефон)$/i, 'contacts'],
  [/^(сообщения|messages|чаты)$/i, 'messages'],
  [/^(статус|status)$/i, 'status'],
];

function parseDateCell(v: string): ISODate | undefined {
  const t = v.trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})/.exec(t);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return undefined;
}

function num(v: string | undefined): number | undefined {
  if (v == null) return undefined;
  const t = v.replace(/\s/g, '').replace(',', '.');
  if (t === '' || t === '-' || t === '—') return undefined;
  const n = Number(t);
  return Number.isFinite(n) ? n : undefined;
}

/** Разбор CSV/TSV из кабинета площадки или таблицы агента. Разделитель определяется автоматически. */
export function parseStatsTable(text: string): { rows: ImportRow[]; columns: string[]; errors: string[] } {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return { rows: [], columns: [], errors: ['Нужна строка заголовков и хотя бы одна строка данных.'] };
  const sep = lines[0].includes('\t') ? '\t' : lines[0].split(';').length > lines[0].split(',').length ? ';' : ',';
  const head = lines[0].split(sep).map((h) => h.trim().replace(/^"|"$/g, ''));
  const keys = head.map((h) => HEADER_MAP.find(([re]) => re.test(h))?.[1]);
  const errors: string[] = [];
  if (!keys.includes('views') && !keys.includes('contacts') && !keys.includes('favorites')) errors.push('Не нашёл столбцов с показателями (просмотры, избранное, обращения).');
  const rows: ImportRow[] = [];
  for (const line of lines.slice(1)) {
    const cells = line.split(sep).map((c) => c.trim().replace(/^"|"$/g, ''));
    const row: ImportRow = { raw: line };
    keys.forEach((k, i) => {
      const v = cells[i];
      if (!k || v == null) return;
      if (k === 'date') row.date = parseDateCell(v);
      else if (k === 'status') row.status = /снят|удал|removed|архив/i.test(v) ? 'removed' : 'ok';
      else if (k === 'externalId' || k === 'url') (row as unknown as Record<string, string>)[k] = v;
      else (row as unknown as Record<string, number | undefined>)[k] = num(v);
    });
    rows.push(row);
  }
  return { rows, columns: head, errors };
}

/** Распознавание значений из текста скриншота (результат OCR на сервере или ручной ввод). */
export function parseStatsText(text: string): Metrics {
  const n = text.toLowerCase().replace(/ё/g, 'е');
  const pick = (re: RegExp) => {
    const m = re.exec(n);
    return m ? num(m[1]) : undefined;
  };
  return {
    views: pick(/(?:просмотр[а-я]*|views)[^\d\n]{0,12}(\d[\d \u00a0]{0,8})/) ?? pick(/(\d[\d \u00a0]{0,8})\s*(?:просмотр)/),
    favorites: pick(/(?:избранн[а-я]*|в избранном|сохранени[а-я]*)[^\d\n]{0,12}(\d[\d \u00a0]{0,6})/),
    contacts: pick(/(?:обращени[а-я]*|звонк[а-я]*|показ[а-я]* телефона)[^\d\n]{0,12}(\d[\d \u00a0]{0,6})/),
    messages: pick(/(?:сообщени[а-я]*|чат[а-я]*)[^\d\n]{0,12}(\d[\d \u00a0]{0,6})/),
  };
}
