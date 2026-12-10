// Ежедневный отчёт по объявлениям: что изменилось за сутки, как объекты выглядят
// на фоне похожих предложений и какое действие стоит рассмотреть сегодня.

import type { ISODate, Listing, Property } from './types';
import type { DataState } from './state';
import { PLATFORM_INFO, last24, listingDays, metricPhrase, plural, sumDelta, type Last24 } from './listings';
import { analyze, type CmaResult } from './market';
import { districtName } from './geo';
import { daysBetween, formatDateRu } from './time';

export interface ReportItem {
  listing: Listing;
  property: Property;
  title: string; // «Асанбай · 2-комн. · House.kg»
  change: Last24;
  changeText: string;
  compareText: string;
  cma: CmaResult;
  flags: ('removed' | 'missing' | 'baseline' | 'no_contacts' | 'falling' | 'insufficient')[];
}

export interface ReportAction {
  title: string;
  why: string;
  propertyId: string;
  listingId?: string;
  priority: number;
}

export interface DailyReport {
  date: ISODate;
  items: ReportItem[];
  action?: ReportAction;
  otherActions: ReportAction[];
  notes: string[];
  totals: { listings: number; measuredToday: number };
}

function shortTitle(p: Property, l: Listing): string {
  return [districtName(p.districtId) || p.landmark || 'Без района', p.rooms ? `${p.rooms}-комн.` : p.propertyType, PLATFORM_INFO[l.platform].title].join(' · ');
}

function changeText(ch: Last24, l: Listing): string {
  switch (ch.kind) {
    case 'no_data':
      return 'Замеров ещё нет — загрузите первую статистику.';
    case 'baseline':
      return `Первый замер: ${ch.value.views ?? '—'} просм. Это начальное значение, прирост появится завтра.`;
    case 'missing_today':
      return `Сегодня замера нет${ch.lastDate ? ` (последний — ${formatDateRu(ch.lastDate)})` : ''}.`;
    case 'removed':
      return `Объявление снято с ${formatDateRu(ch.since)}.`;
    case 'ok': {
      const parts: string[] = [];
      const span = ch.spanDays > 1 ? `За ${ch.spanDays} ${plural(ch.spanDays, ['день', 'дня', 'дней'])}` : 'За сутки';
      if (ch.delta.views != null) parts.push(ch.delta.views === 0 ? '0 просмотров' : `+${metricPhrase('views', ch.delta.views, l.platform)}`);
      if (ch.delta.contacts != null) parts.push(ch.delta.contacts === 0 ? `0 ${l.platform === 'lalafo' ? 'звонков' : 'обращений'}` : metricPhrase('contacts', ch.delta.contacts, l.platform));
      if (ch.delta.favorites) parts.push(`+${ch.delta.favorites} в избранное`);
      if (ch.delta.messages) parts.push(metricPhrase('messages', ch.delta.messages, l.platform));
      return parts.length ? `${span} ${parts.join(', ')}.` : `${span} показатели не изменились.`;
    }
  }
}

export function buildDailyReport(s: DataState, today: ISODate): DailyReport {
  const complexName = (id?: string) => s.complexes.find((c) => c.id === id)?.name;
  const items: ReportItem[] = [];
  const actions: ReportAction[] = [];
  const recentlyRemoved = (l: Listing) => {
    if (l.status !== 'removed') return true;
    const lastRemoved = s.snapshots.filter((x) => x.listingId === l.id && x.status === 'removed').map((x) => x.date).sort().pop();
    return !!lastRemoved && daysBetween(lastRemoved, today) <= 14;
  };
  for (const l of s.listings.filter(recentlyRemoved)) {
    const p = s.properties.find((x) => x.id === l.propertyId);
    if (!p) continue;
    const ch = last24(l, s.snapshots, today);
    const cells = listingDays(l, s.snapshots, today);
    const cma = analyze(p, s.market, s.closedDeals, s.fx, today, new Set(), 5, complexName);
    const flags: ReportItem['flags'] = [];
    let compareText = '';
    if (cma.stats?.diffPct != null && !cma.insufficient) {
      const d = cma.stats.diffPct;
      compareText = `Цена за м² ${d === 0 ? 'на уровне' : `на ${Math.abs(d)}% ${d > 0 ? 'выше' : 'ниже'}`} медианы ${cma.stats.count} ${plural(cma.stats.count, ['похожего объявления', 'похожих объявлений', 'похожих объявлений'])}.`;
      if (cma.sameComplexCount) compareText += ` ${cma.sameComplexCount} ${plural(cma.sameComplexCount, ['аналог', 'аналога', 'аналогов'])} в том же ЖК.`;
    } else {
      flags.push('insufficient');
      compareText = `Для сравнения данных мало (${cma.comps.length} ${plural(cma.comps.length, ['аналог', 'аналога', 'аналогов'])}).`;
    }
    if (ch.kind === 'removed') flags.push('removed');
    if (ch.kind === 'missing_today') flags.push('missing');
    if (ch.kind === 'baseline') flags.push('baseline');

    const v5 = sumDelta(cells, 5, 'views');
    const c5 = sumDelta(cells, 5, 'contacts');
    if (l.status === 'active' && v5.covered >= 4 && v5.sum >= 100 && c5.sum === 0) flags.push('no_contacts');
    const prev3 = sumDelta(cells.slice(0, -3), 3, 'views');
    const last3 = sumDelta(cells, 3, 'views');
    if (l.status === 'active' && prev3.covered >= 3 && last3.covered >= 2 && last3.sum / last3.covered < 0.5 * (prev3.sum / prev3.covered)) flags.push('falling');

    const title = shortTitle(p, l);
    items.push({ listing: l, property: p, title, change: ch, changeText: changeText(ch, l), compareText, cma, flags });

    // Кандидаты действий
    const where = `${title}`;
    if (flags.includes('removed')) {
      actions.push({ priority: 90, propertyId: p.id, listingId: l.id, title: `Уточнить у собственника, почему снято объявление (${where})`, why: `Публикация снята ${ch.kind === 'removed' ? formatDateRu(ch.since) : ''}. Если объект ещё продаётся, без объявления поток обращений с ${PLATFORM_INFO[l.platform].title} остановится.` });
    }
    if (flags.includes('no_contacts')) {
      const above = cma.stats?.diffPct != null && cma.stats.diffPct > 3 && !cma.insufficient;
      actions.push({
        priority: above ? 85 : 70,
        propertyId: p.id,
        listingId: l.id,
        title: above ? `Обсудить с собственником цену (${where})` : `Обновить фото и первые строки объявления (${where})`,
        why: `За ${v5.covered} ${plural(v5.covered, ['день', 'дня', 'дней'])} ${v5.sum} ${plural(v5.sum, ['просмотр', 'просмотра', 'просмотров'])} и ни одного обращения.${above ? ` Цена за м² на ${cma.stats!.diffPct}% выше медианы аналогов.` : ' Цена близка к рынку — вероятно, не цепляет подача.'}`,
      });
    }
    if (flags.includes('falling')) {
      actions.push({ priority: 60, propertyId: p.id, listingId: l.id, title: `Поднять объявление или обновить обложку (${where})`, why: `Просмотры за последние дни упали больше чем вдвое по сравнению с предыдущими.` });
    }
    if (ch.kind === 'ok' && (ch.delta.contacts ?? 0) > 0 && l.status === 'active') {
      actions.push({ priority: 55, propertyId: p.id, listingId: l.id, title: `Ответить на новые обращения и предложить показ (${where})`, why: `${metricPhrase('contacts', ch.delta.contacts!, l.platform)} за сутки — пока интерес свежий, лучше перезвонить сегодня.` });
    }
    if (flags.includes('missing')) {
      actions.push({ priority: 35, propertyId: p.id, listingId: l.id, title: `Загрузить сегодняшнюю статистику (${where})`, why: 'Без сегодняшнего замера прирост завтра будет посчитан сразу за два дня.' });
    }
  }
  // Объекты в работе без публикации на одной из площадок
  for (const p of s.properties.filter((x) => x.status === 'в работе')) {
    const platforms = new Set(s.listings.filter((l) => l.propertyId === p.id && l.status === 'active').map((l) => l.platform));
    if (platforms.size && !platforms.has('lalafo')) {
      actions.push({ priority: 25, propertyId: p.id, title: `Опубликовать ${districtName(p.districtId)} · ${p.rooms ?? ''}-комн. на Lalafo`, why: 'Сейчас объект есть только на House.kg; на Lalafo другая аудитория.' });
    }
  }
  actions.sort((a, b) => b.priority - a.priority);
  const measuredToday = new Set(s.snapshots.filter((x) => x.date === today).map((x) => x.listingId)).size;
  const notes: string[] = [];
  if (items.some((i) => i.flags.includes('insufficient'))) notes.push('Где аналогов меньше трёх, сравнение не делается — нужно импортировать больше объявлений района.');
  notes.push('Просмотры House.kg и Lalafo считаются по-разному и не складываются.');
  return { date: today, items, action: actions[0], otherActions: actions.slice(1, 3), notes, totals: { listings: items.length, measuredToday } };
}
