// Поиск по собственной базе обычным языком. Точные фильтры (цена, комнаты, район,
// даты, статусы) + поиск по словам в заметках, расшифровках и документах.
// Смысловой поиск (pgvector) выполняется на сервере с учётом прав доступа (RLS);
// локально — только по данным этого агента.

import type { ID } from './types';
import type { DataState } from './state';
import { CITIES, DISTRICTS, districtName } from './geo';
import type { PropertyType } from './types';
import { findAmounts, normKeepLength, tokenize } from './nlp/tokens';
import { addDays, atLocal, formatDateRu, localDate, toLocal } from './time';
import { requestText, clientTitle } from './ops';
import { propertyLabel } from './nlp/parse';
import { formatNumber } from './money';

export type SourceRef =
  | { type: 'client'; id: ID }
  | { type: 'property'; id: ID }
  | { type: 'interaction'; id: ID; clientId?: ID; propertyId?: ID }
  | { type: 'voice'; id: ID }
  | { type: 'deal'; id: ID }
  | { type: 'document'; id: ID; dealId: ID };

export interface SearchHit {
  title: string;
  detail: string;
  quote?: string;
  source: SourceRef;
  score: number;
}

export interface SearchAnswer {
  intent: 'clients_for' | 'client_said' | 'deals_docs' | 'text';
  summary: string;
  hits: SearchHit[];
  filters: string[];
}

const STOP = new Set(['что', 'кто', 'кому', 'как', 'про', 'для', 'после', 'последнего', 'нужна', 'нужен', 'нужно', 'это', 'еще', 'ещё', 'каким', 'какие', 'какой', 'сказал', 'сказала', 'есть', 'был', 'была', 'всех', 'мне', 'неделе', 'этой']);

export function stem(w: string): string {
  const s = normKeepLength(w).replace(/[^а-яa-z0-9]/g, '');
  if (s.length <= 4) return s;
  return s.replace(/(иями|ями|ами|ого|его|ому|ему|ыми|ими|ией|ия|ие|ий|ый|ой|ая|яя|ое|ее|ые|ую|юю|ов|ев|ей|ам|ям|ах|ях|ом|ем|ую|а|я|о|е|ы|и|у|ю|ь)$/, '').slice(0, 6);
}

function terms(q: string): string[] {
  return normKeepLength(q)
    .split(/[^а-яa-z0-9]+/)
    .filter((w) => w.length >= 3 && !STOP.has(w))
    .map(stem)
    .filter((w) => w.length >= 3);
}

function textScore(text: string, ts: string[]): number {
  const words = normKeepLength(text).split(/[^а-яa-z0-9]+/).map(stem);
  let s = 0;
  for (const t of ts) if (words.some((w) => w.startsWith(t) || t.startsWith(w) && w.length >= 4)) s++;
  return s;
}

function quoteAround(text: string, ts: string[]): string {
  const sentences = text.match(/[^.!?]+[.!?]*/g) ?? [text];
  const best = sentences.map((s) => ({ s, k: textScore(s, ts) })).sort((a, b) => b.k - a.k)[0];
  return best && best.k > 0 ? best.s : text.slice(0, 140);
}

export function search(s: DataState, query: string, now: Date): SearchAnswer {
  const q = normKeepLength(query);
  const today = localDate(now);

  // 1) «Кому нужна двушка до 85 тысяч в Асанбае?»
  if (/(кому|кто ищет|кто хочет|у кого запрос|кому подойдет|кому подходит)/.test(q)) {
    const filters: string[] = [];
    const rooms = /однушк|1[- ]?комн/.test(q) ? 1 : /двушк|2[- ]?комн|двухкомн/.test(q) ? 2 : /трешк|3[- ]?комн|трехкомн/.test(q) ? 3 : undefined;
    if (rooms) filters.push(`${rooms}-комн.`);
    const districts = DISTRICTS.filter((d) => [d.name, ...d.aliases].some((a) => q.includes(normKeepLength(a)))).map((d) => d.id);
    if (districts.length) filters.push(districts.map(districtName).join(', '));
    const amounts = findAmounts(tokenize(query)).filter((a) => a.isMoney);
    const limit = amounts[0];
    const cur = limit?.currency ?? (/сом/.test(q) ? 'KGS' : 'USD');
    if (limit) filters.push(`бюджет около ${formatNumber(limit.value)} ${cur === 'USD' ? '$' : 'сом'}`);
    const rent = /снять|аренд/.test(q);
    const ptype: PropertyType | undefined = /(^|[^а-я])(дом|дома|домик|частный)([^а-я]|$)/.test(q) ? 'дом' : /участ/.test(q) ? 'участок' : /коммерц|офис|помещени/.test(q) ? 'коммерция' : /квартир/.test(q) ? 'квартира' : undefined;
    if (ptype) filters.push(ptype);
    // Другой город: данных по нему нет — так и говорим, а не подставляем Бишкек.
    const otherCity = CITIES.find((c) => c.id !== 'bishkek' && new RegExp(`(^|[^а-я])${normKeepLength(c.name).slice(0, Math.max(2, c.name.length - 1))}[а-я]?([^а-я]|$)`).test(q));
    if (otherCity) {
      return { intent: 'clients_for', summary: `По городу ${otherCity.name} в базе пока нет данных: сейчас подключён Бишкек.`, hits: [], filters: [...filters, otherCity.name] };
    }
    // Условия, которые нельзя проверить фильтром (например, «с бассейном»), ищем в заметках запроса.
    const districtWords = DISTRICTS.flatMap((d) => [d.name, ...d.aliases]).flatMap((a) => normKeepLength(a).split(/[^а-яa-z0-9]+/)).map(stem);
    const KNOWN = /^(кому|кто|ищет|ищут|ищу|хоче|запрос|подход|подойд|нужн|двушк|однуш|трешк|комн|комнат|двухк|трехк|квартир|дом|домик|частн|участ|коммер|офис|помеще|тысяч|тыс|долл|сом|купит|снят|аренд|бюджет|район|мкр|микрор|центр|около|пример)/;
    const extra = terms(q).filter((t) => !/^\d/.test(t) && !KNOWN.test(t) && !districtWords.includes(t));
    if (extra.length) filters.push(`в заметках: ${extra.join(', ')}`);
    const hits: SearchHit[] = [];
    for (const r of s.requests) {
      if (r.status !== 'active' || (rent ? r.kind !== 'rent' : r.kind !== 'buy')) continue;
      if (ptype && r.propertyTypes.length && !r.propertyTypes.includes(ptype)) continue;
      if (ptype && ptype !== 'квартира' && !r.propertyTypes.length) continue;
      if (extra.length && textScore(`${r.notes ?? ''}`, extra) < extra.length) continue;
      if (rooms && r.rooms.length && !r.rooms.includes(rooms)) continue;
      if (rooms && !r.rooms.length) continue;
      if (districts.length && r.districtIds.length && !r.districtIds.some((d) => districts.includes(d))) continue;
      if (limit && r.budgetMax) {
        if (r.currency !== cur) continue;
        if (r.budgetMax < limit.value * 0.6 || r.budgetMax > limit.value * 1.1) continue;
      }
      const c = s.clients.find((x) => x.id === r.clientId);
      if (!c) continue;
      hits.push({ title: clientTitle(c), detail: requestText(r), source: { type: 'client', id: c.id }, score: 1 });
    }
    return {
      intent: 'clients_for',
      summary: hits.length ? `Подходящих запросов: ${hits.length}.` : extra.length ? `Подтверждения в базе нет: в активных запросах не упоминается «${extra.join(', ')}».` : 'В базе нет активных запросов с такими условиями.',
      hits,
      filters,
    };
  }

  // 2) «Что Айжан сказала про кухню после последнего показа?»
  const said = /(что|как)\s+(.+?)\s+(сказал|сказала|говорил|говорила|ответил|ответила|писал|писала)/.exec(q);
  if (said) {
    const namePart = said[2];
    const client = s.clients.find((c) => {
      const f = normKeepLength(c.name.split(' ')[0] ?? '');
      return f.length >= 3 && namePart.includes(f.slice(0, Math.max(3, f.length - 1)));
    });
    const candidates = client
      ? s.clients.filter((c) => normKeepLength(c.name.split(' ')[0]) === normKeepLength(client.name.split(' ')[0]))
      : [];
    const topicM = /про\s+([а-я]+)/.exec(q) ?? /о\s+([а-я]+)/.exec(q);
    const ts = topicM ? [stem(topicM[1])] : terms(q.slice(said.index + said[0].length));
    const filters: string[] = [];
    const hits: SearchHit[] = [];
    for (const c of candidates) {
      let since = '';
      if (/после последнего показа|после показа/.test(q)) {
        const last = s.showings.filter((x) => x.clientId === c.id && x.status === 'done').sort((a, b) => b.startsAt.localeCompare(a.startsAt))[0];
        if (last) {
          since = last.startsAt;
          filters.push(`после показа ${formatDateRu(localDate(last.startsAt))}`);
        }
      }
      for (const it of s.interactions) {
        if (it.clientId !== c.id || (since && it.at < since)) continue;
        const k = textScore(it.text, ts);
        if (k > 0) hits.push({ title: clientTitle(c), detail: `${formatDateRu(localDate(it.at))} · ${kindTitle(it.kind)}`, quote: it.text, source: { type: 'interaction', id: it.id, clientId: c.id, propertyId: it.propertyId }, score: k });
      }
      for (const vn of s.voiceNotes) {
        if (since && vn.createdAt < since) continue;
        const parsed = vn.parsed as { mentions?: { selectedId: string | null }[] } | undefined;
        const linked = parsed?.mentions?.some((m) => m.selectedId === c.id);
        if (!linked) continue;
        const k = textScore(vn.transcript, ts);
        if (k > 0) hits.push({ title: `Расшифровка · ${clientTitle(c)}`, detail: formatDateRu(localDate(vn.createdAt)), quote: quoteAround(vn.transcript, ts), source: { type: 'voice', id: vn.id }, score: k + 0.5 });
      }
    }
    hits.sort((a, b) => b.score - a.score);
    if (topicM) filters.unshift(`тема: «${topicM[1]}»`);
    return {
      intent: 'client_said',
      summary: !candidates.length
        ? 'Клиент с таким именем в базе не найден.'
        : hits.length
          ? `Нашёл ${hits.length} ${hits.length === 1 ? 'запись' : 'записи'}${candidates.length > 1 ? ` у ${candidates.length} клиентов с таким именем` : ''}.`
          : 'Подтверждения в базе нет: в заметках и расшифровках такой темы не нашлось.',
      hits,
      filters,
    };
  }

  // 3) «По каким сделкам на этой неделе ещё нужно проверить справку?»
  if (/сделк/.test(q) && /(справк|документ|провер)/.test(q)) {
    const filters: string[] = [];
    let from = '0000-00-00';
    let to = '9999-12-31';
    if (/этой неделе|на неделе/.test(q)) {
      const dow = toLocal(atLocal(today, 12)).dow;
      const mon = addDays(today, -((dow + 6) % 7));
      from = mon;
      to = addDays(mon, 6);
      filters.push(`сделки с ${formatDateRu(from)} по ${formatDateRu(to)}`);
    }
    const needSpravka = /справк/.test(q);
    filters.push(needSpravka ? 'справки не проверены агентом' : 'документы не проверены агентом');
    const hits: SearchHit[] = [];
    for (const d of s.deals) {
      if (d.dealDate && (d.dealDate < from || d.dealDate > to)) continue;
      if (!d.dealDate && from !== '0000-00-00') continue;
      const docs = s.documents.filter((x) => x.dealId === d.id && x.status !== 'verified' && (!needSpravka || /справк/i.test(x.title)));
      if (!docs.length) continue;
      const p = s.properties.find((x) => x.id === d.propertyId);
      for (const doc of docs) {
        hits.push({
          title: p ? propertyLabel(p) : 'Сделка',
          detail: `${doc.title} — ${DOC_STATUS[doc.status]}${d.dealDate ? ` · сделка ${formatDateRu(d.dealDate)}` : ''}`,
          source: { type: 'document', id: doc.id, dealId: d.id },
          score: 1,
        });
      }
    }
    return { intent: 'deals_docs', summary: hits.length ? `Нужно проверить: ${hits.length}.` : 'Непроверенных справок по таким сделкам нет.', hits, filters };
  }

  // 4) Общий поиск по словам
  const ts = terms(query);
  const hits: SearchHit[] = [];
  if (ts.length) {
    for (const c of s.clients) {
      const k = textScore([c.name, c.phones.join(' '), c.notes ?? '', c.roles.join(' ')].join(' '), ts);
      if (k) hits.push({ title: clientTitle(c), detail: c.roles.join(', ') || 'клиент', source: { type: 'client', id: c.id }, score: k + 0.3 });
    }
    for (const p of s.properties) {
      const text = [p.address, p.landmark, districtName(p.districtId), p.series, p.condition, p.agentComment, p.clientText].filter(Boolean).join(' ');
      const k = textScore(text, ts);
      if (k) hits.push({ title: propertyLabel(p), detail: p.address ?? p.landmark ?? '', quote: p.agentComment, source: { type: 'property', id: p.id }, score: k + 0.2 });
    }
    for (const it of s.interactions) {
      const k = textScore(it.text, ts);
      if (k) {
        const c = s.clients.find((x) => x.id === it.clientId);
        hits.push({ title: c ? clientTitle(c) : 'Заметка', detail: `${formatDateRu(localDate(it.at))} · ${kindTitle(it.kind)}`, quote: it.text, source: { type: 'interaction', id: it.id, clientId: it.clientId, propertyId: it.propertyId }, score: k });
      }
    }
    for (const vn of s.voiceNotes) {
      const k = textScore(vn.transcript, ts);
      if (k) hits.push({ title: 'Расшифровка', detail: formatDateRu(localDate(vn.createdAt)), quote: quoteAround(vn.transcript, ts), source: { type: 'voice', id: vn.id }, score: k });
    }
    for (const doc of s.documents) {
      const text = [doc.title, ...(doc.extracted ?? []).map((f) => `${f.label} ${f.value}`)].join(' ');
      const k = textScore(text, ts);
      if (k) hits.push({ title: doc.title, detail: DOC_STATUS[doc.status], source: { type: 'document', id: doc.id, dealId: doc.dealId }, score: k });
    }
  }
  hits.sort((a, b) => b.score - a.score);
  return { intent: 'text', summary: hits.length ? `Найдено: ${hits.length}.` : 'Подтверждения в базе нет.', hits: hits.slice(0, 30), filters: ts.length ? [`слова: ${ts.join(', ')}`] : [] };
}

export const DOC_STATUS: Record<'need_request' | 'received' | 'needs_check' | 'verified', string> = {
  need_request: 'Нужно запросить',
  received: 'Получено',
  needs_check: 'Требует сверки',
  verified: 'Проверено агентом',
};

function kindTitle(k: string): string {
  return ({ note: 'заметка', call: 'звонок', message: 'сообщение', showing: 'показ', feedback: 'отзыв', voice: 'голосовая заметка', system: 'событие' } as Record<string, string>)[k] ?? k;
}
