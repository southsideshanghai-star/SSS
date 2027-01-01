// Цены в сомах и долларах. Пересчёт всегда сопровождается курсом и датой.

import type { Currency, FxRate } from './types';
import { formatDateRu } from './time';

export function formatNumber(n: number): string {
  const s = Math.round(n).toString();
  return s.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

export function formatMoney(amount: number | undefined, currency: Currency | undefined): string {
  if (amount == null || !currency) return '';
  return currency === 'USD' ? `${formatNumber(amount)} $` : `${formatNumber(amount)} сом`;
}

export function shortMoney(amount: number | undefined, currency: Currency | undefined): string {
  if (amount == null || !currency) return '—';
  if (amount >= 1_000_000) {
    const v = (amount / 1_000_000).toFixed(amount % 1_000_000 === 0 ? 0 : 2).replace('.', ',');
    return currency === 'USD' ? `${v} млн $` : `${v} млн сом`;
  }
  if (amount >= 10_000 && currency === 'USD') return `${(amount / 1000).toFixed(amount % 1000 === 0 ? 0 : 1).replace('.', ',')} тыс $`;
  return formatMoney(amount, currency);
}

export function convert(amount: number, from: Currency, to: Currency, rate: FxRate): number {
  if (from === to) return amount;
  if (!(rate.usdKgs > 0)) return NaN; // курс не задан — пересчитать нельзя
  return from === 'USD' ? amount * rate.usdKgs : amount / rate.usdKgs;
}

export function toUsd(amount: number, currency: Currency, rate: FxRate): number {
  return convert(amount, currency, 'USD', rate);
}

/** «≈ 7 150 400 сом · курс НБКР 87,20 на 03.12.2026» */
export function conversionLine(amount: number | undefined, currency: Currency | undefined, rate: FxRate | undefined): string {
  if (amount == null || !currency || !rate) return '';
  const other: Currency = currency === 'USD' ? 'KGS' : 'USD';
  if (!(rate.usdKgs > 0)) return `в ${other === 'USD' ? 'долларах' : 'сомах'}: курс не задан — укажите курс НБКР в настройках`;
  const v = convert(amount, currency, other, rate);
  const rounded = other === 'USD' ? Math.round(v / 100) * 100 : Math.round(v / 1000) * 1000;
  return `≈ ${formatMoney(rounded, other)} · курс ${rate.source} ${rate.usdKgs.toFixed(2).replace('.', ',')} на ${formatDateRu(rate.date)}`;
}

export function pricePerM2Usd(price: number | undefined, currency: Currency | undefined, area: number | undefined, rate: FxRate): number | undefined {
  if (!price || !currency || !area) return undefined;
  const v = toUsd(price, currency, rate) / area;
  return Number.isFinite(v) ? v : undefined;
}

/** Разбор курса НБКР из XML daily.xml (элементы Currency ISOCode="USD" → Value "87,4500"). */
export function parseNbkrXml(xml: string): FxRate | null {
  const dateM = xml.match(/Date="(\d{2})\.(\d{2})\.(\d{4})"/);
  const usdM = xml.match(/ISOCode="USD"[\s\S]*?<Value>([\d.,]+)<\/Value>/);
  if (!dateM || !usdM) return null;
  const value = Number(usdM[1].replace(',', '.'));
  if (!Number.isFinite(value) || value <= 0) return null;
  return { date: `${dateM[3]}-${dateM[2]}-${dateM[1]}`, usdKgs: value, source: 'НБКР' };
}

/** Курс, введённый агентом вручную: «87,45» или «87.45» сомов за 1 доллар. Явно неправдоподобное значение — null. */
export function parseRateInput(text: string): number | null {
  const v = Number(text.trim().replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(v) && v > 20 && v < 500 ? v : null;
}

/** «87,45» */
export function rateText(v: number): string {
  return String(v).replace('.', ',');
}
