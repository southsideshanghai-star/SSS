// Подбор аналогов и сравнительный анализ (CMA). Учитываются район, серия или ЖК,
// площадь, комнаты, состояние, этаж и дата публикации. Дубли одной квартиры
// с разных площадок объединяются.

import type { ClosedDeal, FxRate, ISODate, MarketListing, Property } from './types';
import { districtById, districtName, distanceKm } from './geo';
import { formatNumber, toUsd } from './money';
import { daysBetween } from './time';
import { plural } from './listings';

export interface Comp {
  item: MarketListing;
  duplicates: MarketListing[]; // та же квартира на других площадках
  score: number;
  reasons: string[];
  differences: string[];
  ppm2Usd: number;
  priceUsd: number;
}

export interface CmaStats {
  count: number;
  minPriceUsd: number;
  maxPriceUsd: number;
  medianPpm2Usd: number;
  rangeForSubjectUsd: [number, number];
  suggestedStartUsd?: number;
  subjectPpm2Usd?: number;
  diffPct?: number; // цена/м² объекта относительно медианы
}

export interface CmaResult {
  date: ISODate;
  comps: Comp[];
  excluded: Comp[];
  stats?: CmaStats;
  sameComplexCount: number;
  confidence: 'высокая' | 'средняя' | 'низкая';
  confidenceText: string;
  explanation: string[];
  toClarify: string[];
  closedDeals: { deal: ClosedDeal; ppm2Usd: number; reasons: string[] }[];
  insufficient: boolean;
}

function floorCategory(floor?: number, floors?: number): 'first' | 'last' | 'middle' | undefined {
  if (!floor || !floors) return undefined;
  if (floor === 1) return 'first';
  if (floor === floors) return 'last';
  return 'middle';
}

export function median(xs: number[]): number {
  if (!xs.length) return NaN;
  const a = [...xs].sort((x, y) => x - y);
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}

const round500 = (x: number) => Math.round(x / 500) * 500;

/** Ключ дедупликации: одна квартира на разных площадках. */
function sameFlat(a: MarketListing, b: Pick<MarketListing, 'districtId' | 'rooms' | 'areaTotal' | 'floor' | 'floorsTotal' | 'price' | 'currency'>): boolean {
  if (a.districtId !== b.districtId || a.rooms !== b.rooms) return false;
  if (!a.areaTotal || !b.areaTotal || Math.abs(a.areaTotal - b.areaTotal) > 1) return false;
  if (a.floor && b.floor && a.floor !== b.floor) return false;
  if (a.floorsTotal && b.floorsTotal && a.floorsTotal !== b.floorsTotal) return false;
  if (a.currency === b.currency && Math.abs(a.price - b.price) / a.price > 0.03) return false;
  return true;
}

export function dedupe(items: MarketListing[]): { item: MarketListing; duplicates: MarketListing[] }[] {
  const groups: { item: MarketListing; duplicates: MarketListing[] }[] = [];
  const sorted = [...items].sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? ''));
  for (const it of sorted) {
    const g = groups.find((x) => sameFlat(x.item, it));
    if (g) g.duplicates.push(it);
    else groups.push({ item: it, duplicates: [] });
  }
  return groups;
}

export function analyze(
  subject: Property,
  market: MarketListing[],
  closed: ClosedDeal[],
  fx: FxRate,
  today: ISODate,
  excludedIds: Set<string> = new Set(),
  limit = 6,
  complexNameOf: (id?: string) => string | undefined = () => undefined,
): CmaResult {
  const subjComplex = complexNameOf(subject.complexId);
  const subjFloorCat = floorCategory(subject.floor, subject.floorsTotal);
  const subjDistrict = districtById(subject.districtId);

  const pool = market.filter(
    (m) =>
      m.cityId === subject.cityId &&
      m.dealType === subject.dealType &&
      m.propertyType === subject.propertyType &&
      // наш собственный объект, импортированный с площадки, — не аналог
      !(subject.price && subject.currency && sameFlat(m, { ...subject, price: subject.price, currency: subject.currency })),
  );

  const scoreOne = (m: MarketListing, relaxRooms: boolean): Comp | null => {
    const reasons: string[] = [];
    const differences: string[] = [];
    let score = 0;
    if (subject.rooms && m.rooms !== subject.rooms) {
      if (!relaxRooms || !m.rooms || Math.abs(m.rooms - subject.rooms) > 1) return null;
      score -= 0.15;
      differences.push(`${m.rooms}-комн. вместо ${subject.rooms}`);
    } else if (subject.rooms) reasons.push(`${m.rooms}-комн.`);
    if (subject.areaTotal && m.areaTotal) {
      const diff = Math.abs(m.areaTotal - subject.areaTotal) / subject.areaTotal;
      if (diff > 0.25) return null;
      score += 0.25 * (1 - diff / 0.25);
      if (diff <= 0.08) reasons.push(`площадь ${m.areaTotal} м²`);
      else differences.push(`площадь ${m.areaTotal} м² (${m.areaTotal > subject.areaTotal ? '+' : '−'}${Math.round(diff * 100)}%)`);
    } else if (!m.areaTotal) return null;
    if (subject.districtId && m.districtId === subject.districtId) {
      score += 0.25;
      reasons.push(`тот же район (${districtName(m.districtId)})`);
    } else {
      const md = districtById(m.districtId);
      if (subjDistrict && md && distanceKm(subjDistrict.center, md.center) < 2.5) {
        score += 0.1;
        differences.push(`соседний район: ${md.name}`);
      } else if (subject.districtId) return null;
    }
    if (subjComplex && m.complexName && m.complexName === subjComplex) {
      score += 0.2;
      reasons.push(`тот же ЖК «${subjComplex}»`);
    } else if (subject.series && m.series === subject.series) {
      score += 0.1;
      reasons.push(`серия: ${m.series}`);
    } else if (subject.series && m.series) differences.push(`серия: ${m.series}`);
    if (subject.condition && m.condition === subject.condition) {
      score += 0.1;
      reasons.push(`состояние: ${m.condition.toLowerCase()}`);
    } else if (subject.condition && m.condition) differences.push(`состояние: ${m.condition.toLowerCase()}`);
    const fc = floorCategory(m.floor, m.floorsTotal);
    if (subjFloorCat && fc && fc === subjFloorCat) score += 0.05;
    else if (subjFloorCat && fc) differences.push(fc === 'first' ? 'первый этаж' : fc === 'last' ? 'последний этаж' : `этаж ${m.floor}/${m.floorsTotal}`);
    if (m.publishedAt) {
      const age = daysBetween(m.publishedAt, today);
      if (age <= 30) score += 0.05;
      else if (age > 90) {
        score -= 0.1;
        differences.push(`опубликовано ${age} дн. назад`);
      }
    }
    const priceUsd = toUsd(m.price, m.currency, fx);
    if (!Number.isFinite(priceUsd)) return null; // другая валюта и курс не задан — сравнить нельзя
    return { item: m, duplicates: [], score: Math.max(0, Math.min(1, score + 0.1)), reasons, differences, ppm2Usd: priceUsd / m.areaTotal!, priceUsd };
  };

  const groups = dedupe(pool);
  let scored = groups
    .map((g) => {
      const c = scoreOne(g.item, false);
      return c ? { ...c, duplicates: g.duplicates } : null;
    })
    .filter((x): x is Comp => !!x);
  let relaxed = false;
  if (scored.length < 3) {
    relaxed = true;
    scored = groups
      .map((g) => {
        const c = scoreOne(g.item, true);
        return c ? { ...c, duplicates: g.duplicates } : null;
      })
      .filter((x): x is Comp => !!x);
  }
  scored.sort((a, b) => b.score - a.score);
  const top = scored.slice(0, limit);
  const comps = top.filter((c) => !excludedIds.has(c.item.id));
  const excluded = top.filter((c) => excludedIds.has(c.item.id));
  const sameComplexCount = subjComplex ? comps.filter((c) => c.item.complexName === subjComplex).length : 0;

  const toClarify: string[] = [];
  if (!subject.areaTotal) toClarify.push('площадь');
  if (!subject.rooms && subject.propertyType === 'квартира') toClarify.push('количество комнат');
  if (!subject.districtId) toClarify.push('район');
  if (!subject.series && !subject.complexId) toClarify.push('серию дома или ЖК');
  if (!subject.condition) toClarify.push('состояние');
  if (!subject.floor || !subject.floorsTotal) toClarify.push('этаж и этажность');

  let stats: CmaStats | undefined;
  if (comps.length && subject.areaTotal) {
    const ppm = comps.map((c) => c.ppm2Usd);
    const med = median(ppm);
    const subjRaw = subject.price && subject.currency ? toUsd(subject.price, subject.currency, fx) / subject.areaTotal : undefined;
    const subjPpm = subjRaw !== undefined && Number.isFinite(subjRaw) ? subjRaw : undefined;
    stats = {
      count: comps.length,
      minPriceUsd: Math.min(...comps.map((c) => c.priceUsd)),
      maxPriceUsd: Math.max(...comps.map((c) => c.priceUsd)),
      medianPpm2Usd: med,
      rangeForSubjectUsd: [round500(Math.min(...ppm) * subject.areaTotal), round500(Math.max(...ppm) * subject.areaTotal)],
      suggestedStartUsd: round500(med * subject.areaTotal),
      subjectPpm2Usd: subjPpm,
      diffPct: subjPpm ? Math.round(((subjPpm - med) / med) * 100) : undefined,
    };
  }

  const avgScore = comps.length ? comps.reduce((a, c) => a + c.score, 0) / comps.length : 0;
  const insufficient = comps.length < 3 || !subject.areaTotal;
  const confidence: CmaResult['confidence'] = comps.length >= 5 && avgScore >= 0.6 && !relaxed ? 'высокая' : comps.length >= 3 && !relaxed ? 'средняя' : 'низкая';
  const confidenceText =
    confidence === 'высокая'
      ? `${comps.length} близких аналогов, отличия небольшие.`
      : confidence === 'средняя'
        ? `${comps.length} ${plural(comps.length, ['аналог', 'аналога', 'аналогов'])} — оценка ориентировочная.`
        : insufficient
          ? `Данных мало: ${comps.length} ${plural(comps.length, ['аналог', 'аналога', 'аналогов'])}${relaxed ? ', пришлось расширить поиск по комнатам' : ''}.`
          : 'Аналоги заметно отличаются от объекта — оценка грубая.';

  const explanation: string[] = [];
  if (comps.length) {
    const best = comps.slice(0, 2);
    explanation.push(
      `Ближе всего: ${best
        .map((c) => `${c.item.rooms}-комн. ${c.item.areaTotal} м²${c.item.complexName ? ` в ЖК «${c.item.complexName}»` : ''} за ${formatNumber(c.priceUsd)} $`)
        .join(' и ')}.`,
    );
    const diffs = comps.flatMap((c) => c.differences);
    if (diffs.length) explanation.push(`Основные отличия: ${Array.from(new Set(diffs)).slice(0, 4).join('; ')}.`);
    if (stats?.diffPct != null) {
      explanation.push(
        stats.diffPct === 0
          ? 'Цена за м² совпадает с медианой.'
          : `Цена за м² ${stats.diffPct > 0 ? 'выше' : 'ниже'} медианы на ${Math.abs(stats.diffPct)}%.`,
      );
    }
    explanation.push('Это цены предложения, а не сделок: реальные сделки обычно проходят с торгом.');
  }

  const closedDeals = closed
    .filter((d) => d.verified && d.rooms === subject.rooms && (d.districtId === subject.districtId || (subjComplex && d.complexName === subjComplex)) && d.areaTotal)
    .map((d) => {
      const reasons: string[] = [];
      if (subjComplex && d.complexName === subjComplex) reasons.push(`тот же ЖК`);
      if (d.districtId === subject.districtId) reasons.push('тот же район');
      return { deal: d, ppm2Usd: toUsd(d.price, d.currency, fx) / d.areaTotal!, reasons };
    })
    .filter((d) => Number.isFinite(d.ppm2Usd));

  return { date: today, comps, excluded, stats, sameComplexCount, confidence, confidenceText, explanation, toClarify, closedDeals, insufficient };
}
