// Разбор голосовой заметки агента на факты: показ, отзыв, бюджет, цена объекта,
// обещание (задача), предложение ассистента, общая заметка. Каждый факт привязан
// к упоминанию клиента и/или объекта; при неоднозначности — несколько кандидатов,
// агент выбирает в одно касание. Работает без сети; серверный разбор (Claude)
// возвращает ту же структуру.

import type { Client, ClientRequest, Currency, Due, ID, ISODate, Property, Showing, Task, TaskKind } from '../types';
import { DISTRICTS, districtName } from '../geo';
import { addDays, atLocal, dueDate, localDate } from '../time';
import { formatMoney } from '../money';
import { capitalize, dativeName, findAmounts, firstName, normKeepLength, tokenize, type Amount } from './tokens';
import { findDue } from './dates';

export interface ParseContext {
  now: Date;
  clients: Client[];
  properties: Property[];
  requests: ClientRequest[];
  showings: Showing[];
  tasks: Task[];
}

export interface Candidate {
  id: ID;
  label: string;
  score: number;
  why: string[];
}

export interface Mention {
  key: string;
  type: 'client' | 'property';
  text: string; // как прозвучало
  start: number;
  candidates: Candidate[];
  selectedId: ID | null;
}

interface FactBase {
  id: string;
  accepted: boolean;
  snippet: string;
  clientKey?: string;
  propertyKey?: string;
}

export type ParsedFact =
  | (FactBase & { kind: 'showing'; date: ISODate; existingShowingId?: ID })
  | (FactBase & { kind: 'feedback'; sentiment: 'liked' | 'disliked' | 'mixed'; reasons: string[] })
  | (FactBase & { kind: 'budget'; requestKind: 'buy' | 'rent'; min?: number; max?: number; currency: Currency; currencyGuessed?: boolean })
  | (FactBase & { kind: 'request_prefs'; requestKind: 'buy' | 'rent'; rooms?: number[]; districtIds?: ID[] })
  | (FactBase & { kind: 'property_price'; amount: number; currency: Currency; currencyGuessed?: boolean; currentText?: string; updatePrice: boolean })
  | (FactBase & { kind: 'task'; title: string; taskKind: TaskKind; due: Due; duplicateOfId?: ID; setsNextStep: boolean })
  | (FactBase & { kind: 'suggestion'; title: string; due: Due; reason: string })
  | (FactBase & { kind: 'note'; text: string });

export interface ParseResult {
  transcript: string;
  mentions: Mention[];
  facts: ParsedFact[];
  districtIds: ID[];
  engine: 'local' | 'server';
}

const B = '(?:^|[^а-яa-z0-9])';
const E = '(?=[^а-яa-z0-9]|$)';

let seq = 0;
const fid = () => `f${Date.now().toString(36)}${(seq++).toString(36)}`;

// ── Предложения ──────────────────────────────────────────────────────

interface Sentence {
  text: string;
  start: number;
  end: number;
}

function splitSentences(src: string): Sentence[] {
  const out: Sentence[] = [];
  const re = /[^.!?…\n]+[.!?…]*/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    const raw = m[0];
    const lead = raw.length - raw.trimStart().length;
    const text = raw.trim();
    if (text) out.push({ text, start: m.index + lead, end: m.index + lead + text.length });
  }
  return out;
}

// ── Клиенты ──────────────────────────────────────────────────────────

function nameRegex(word: string): RegExp {
  const low = normKeepLength(word);
  let stem = low;
  let suf = '(?:а|у|ом|е|ым|ов|ой|ем)?';
  if (/[ая]$/.test(low)) {
    stem = low.slice(0, -1);
    suf = '(?:а|я|ы|и|е|у|ю|ой|ей)';
  } else if (/[йь]$/.test(low)) {
    stem = low.slice(0, -1);
    suf = '(?:й|ь|я|ю|ем|е|и|ью)';
  }
  return new RegExp(`${B}(${stem}${suf})${E}`, 'g');
}

interface RawClientHit {
  clientId: ID;
  start: number;
  end: number;
  text: string;
  full: boolean;
}

function findClientHits(src: string, clients: Client[]): RawClientHit[] {
  const n = normKeepLength(src);
  const hits: RawClientHit[] = [];
  for (const c of clients) {
    const parts = c.name.trim().split(/\s+/).filter((p) => p.length >= 3);
    if (!parts.length) continue;
    const first = parts[0];
    const re = nameRegex(first);
    let m: RegExpExecArray | null;
    while ((m = re.exec(n))) {
      const start = m.index + m[0].indexOf(m[1]);
      const end = start + m[1].length;
      // имя в исходном тексте с заглавной буквы — защита от совпадений с обычными словами
      if (src[start] !== src[start].toUpperCase() && first.length <= 4) continue;
      let full = false;
      if (parts[1]) {
        const re2 = nameRegex(parts[1]);
        re2.lastIndex = 0;
        const rest = n.slice(end, end + parts[1].length + 6);
        const m2 = re2.exec(' ' + rest);
        if (m2 && m2.index <= 1) full = true;
      }
      hits.push({ clientId: c.id, start, end, text: src.slice(start, end), full });
    }
    // упоминание только по фамилии
    if (parts[1]) {
      const re3 = nameRegex(parts[1]);
      while ((m = re3.exec(n))) {
        const start = m.index + m[0].indexOf(m[1]);
        if (hits.some((h) => h.clientId === c.id && Math.abs(h.end - start) <= 2)) continue;
        if (src[start] !== src[start].toUpperCase()) continue;
        hits.push({ clientId: c.id, start, end: start + m[1].length, text: src.slice(start, start + m[1].length), full: true });
      }
    }
  }
  return hits.sort((a, b) => a.start - b.start);
}

// ── Районы, комнаты ──────────────────────────────────────────────────

interface DistrictHit {
  id: ID;
  start: number;
  end: number;
}

function findDistricts(src: string): DistrictHit[] {
  const n = normKeepLength(src);
  const out: DistrictHit[] = [];
  for (const d of DISTRICTS) {
    const forms = [d.name, ...d.aliases].map((a) => normKeepLength(a).replace(/[-]/g, '[- ]?'));
    const uniq = Array.from(new Set(forms)).sort((a, b) => b.length - a.length);
    const re = new RegExp(`${B}(${uniq.join('|')})${E}`, 'g');
    let m: RegExpExecArray | null;
    while ((m = re.exec(n))) {
      const start = m.index + m[0].indexOf(m[1]);
      out.push({ id: d.id, start, end: start + m[1].length });
    }
  }
  // убираем вложенные совпадения (например, «центр» внутри другого района)
  return out
    .sort((a, b) => a.start - b.start || b.end - a.end)
    .filter((h, i, arr) => !arr.some((o, j) => j !== i && o.start <= h.start && o.end >= h.end && o.end - o.start > h.end - h.start));
}

interface RoomsHit {
  rooms: number;
  start: number;
  end: number;
}

const ROOM_PATTERNS: [RegExp, number][] = [
  [/однушк[а-я]*|однокомнатн[а-я]*|1[- ]?комн[а-я.]*|гостинк[а-я]*/g, 1],
  [/двушк[а-я]*|двухкомнатн[а-я]*|двухкомн[а-я.]*|2[- ]?х?[- ]?комн[а-я.]*/g, 2],
  [/трешк[а-я]*|трехкомнатн[а-я]*|трехкомн[а-я.]*|3[- ]?х?[- ]?комн[а-я.]*/g, 3],
  [/четырехкомнатн[а-я]*|4[- ]?х?[- ]?комн[а-я.]*/g, 4],
];

function findRooms(src: string): RoomsHit[] {
  const n = normKeepLength(src);
  const out: RoomsHit[] = [];
  for (const [re, rooms] of ROOM_PATTERNS) {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(n))) out.push({ rooms, start: m.index, end: m.index + m[0].length });
  }
  return out.sort((a, b) => a.start - b.start);
}

// ── Маркеры смысла ───────────────────────────────────────────────────

const RX = {
  showing: new RegExp(`${B}(посмотрели|посмотрел|посмотрела|смотрели|показал|показала|показали|показывал|показывала|съездили|были на показе|сходили)${E}`),
  liked: /понравил|подошл[аио]|устроил[аи]?|в восторге/,
  disliked: /не понравил|не подошл|не устроил|отказал|не зашл/,
  but: new RegExp(`${B}(но|только|однако|правда|минус в том, что|смущает)${E}`),
  because: new RegExp(`${B}(потому что|так как|из-за того, что|из-за)${E}`),
  thinking: new RegExp(`${B}(думает|подумает|подумают|думают|посоветуется|посоветоваться|возьмет паузу|обсудит)${E}`),
  remind: new RegExp(`${B}(напомни(?:\\s+мне)?|напомнить(?:\\s+мне)?|не забыть|не забудь|обещал[аи]?|пообещал[аи]?|договорились,? что я|я должен|я должна|надо бы|надо|нужно)${E}`),
  wants: new RegExp(`${B}(ищет|ищут|ищем|хочет|хотят|нужна|нужен|нужно жилье|рассматривает|рассматривают|интересует|интересуется|бюджет)${E}`),
  rent: /снять|аренд|в месяц|помесячн/,
  priceBefore: /(за|стоит|стоимость|цена|ценой|по цене|просят|просит|выставлен[а]? за)\s*$/,
  budgetMaxBefore: /(до|не дороже|не больше|максимум|в пределах|потолок|не выше)\s*$/,
  budgetMinBefore: /(от)\s*$/,
  budgetWord: /бюджет\s*(до|около|примерно)?\s*$/,
};

// Обещание агента от первого лица: «завтра отправлю ей два варианта» → задача «Отправить …».
const FIRST_PERSON_INF: Record<string, string> = {
  отправлю: 'отправить', скину: 'скинуть', пришлю: 'прислать', позвоню: 'позвонить', перезвоню: 'перезвонить',
  наберу: 'позвонить', напишу: 'написать', покажу: 'показать', предложу: 'предложить', сообщу: 'сообщить',
  вышлю: 'выслать', перешлю: 'переслать', подготовлю: 'подготовить', узнаю: 'узнать', уточню: 'уточнить',
  запрошу: 'запросить', закажу: 'заказать', договорюсь: 'договориться', подберу: 'подобрать', проверю: 'проверить',
};
const FIRST_PERSON = new RegExp(`(^|[\\s,.;:—-])(?:я\\s+)?(?:сам[аи]?\\s+)?(${Object.keys(FIRST_PERSON_INF).join('|')})(?=[\\s,.!?;]|$)`);

const DATIVE_VERBS = /^(отправить|скинуть|прислать|написать|позвонить|перезвонить|набрать|показать|напомнить|ответить|предложить|сообщить|выслать|переслать)$/;

function taskKindOf(text: string): TaskKind {
  const n = normKeepLength(text);
  if (/позвон|перезвон|набрать|созвон/.test(n)) return 'call';
  if (/отправ|скин|присл|напис|выслать|переслать|предлож/.test(n)) return 'send';
  if (/встрет|показ|съездить/.test(n)) return 'meet';
  if (/справк|документ|кадастр|договор/.test(n)) return 'document';
  return 'other';
}

function cleanClause(s: string): string {
  return s
    .replace(/^[\s,–—-]+/, '')
    .replace(/[\s,.;!?–—-]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenOverlap(a: string, b: string): number {
  const ta = new Set(normKeepLength(a).split(/[^а-яa-z0-9]+/).filter((w) => w.length > 2));
  const tb = new Set(normKeepLength(b).split(/[^а-яa-z0-9]+/).filter((w) => w.length > 2));
  if (!ta.size || !tb.size) return 0;
  let inter = 0;
  ta.forEach((w) => {
    if (tb.has(w) || Array.from(tb).some((x) => x.slice(0, 5) === w.slice(0, 5))) inter++;
  });
  return inter / Math.min(ta.size, tb.size);
}

// ── Основная функция ─────────────────────────────────────────────────

export function parseNote(transcript: string, ctx: ParseContext): ParseResult {
  const src = transcript.trim();
  const today = localDate(ctx.now);
  const sentences = splitSentences(src);
  const tokens = tokenize(src);
  const amounts = findAmounts(tokens).filter((a) => a.isMoney);
  const districtHits = findDistricts(src);
  const roomHits = findRooms(src);
  const clientHits = findClientHits(src, ctx.clients);
  const mentions: Mention[] = [];
  const facts: ParsedFact[] = [];

  // Упоминания клиентов: группируем совпадения по тексту имени
  const byText = new Map<string, RawClientHit[]>();
  for (const h of clientHits) {
    const key = normKeepLength(firstName(h.text)).slice(0, 4);
    const arr = byText.get(key) ?? [];
    arr.push(h);
    byText.set(key, arr);
  }
  const clientMentionAt: { start: number; key: string }[] = [];
  let ci = 0;
  for (const [, hits] of Array.from(byText.entries()).sort((a, b) => a[1][0].start - b[1][0].start)) {
    const key = `c${ci++}`;
    const ids = Array.from(new Set(hits.map((h) => h.clientId)));
    const candidates: Candidate[] = ids.map((id) => {
      const c = ctx.clients.find((x) => x.id === id)!;
      const why: string[] = [];
      let score = hits.some((h) => h.clientId === id && h.full) ? 1 : 0.7;
      if (hits.some((h) => h.clientId === id && h.full)) why.push('совпало имя и фамилия');
      const recentShowing = ctx.showings.find(
        (s) => s.clientId === id && s.status !== 'canceled' && Math.abs(new Date(s.startsAt).getTime() - ctx.now.getTime()) < 2 * 86_400_000,
      );
      if (recentShowing) {
        score += 0.2;
        why.push('показ сегодня/вчера');
      }
      const openTask = ctx.tasks.find((t) => t.clientId === id && t.status === 'open');
      if (openTask) score += 0.05;
      return { id, label: c.name, score, why };
    });
    candidates.sort((a, b) => b.score - a.score);
    const first = hits[0];
    mentions.push({
      key,
      type: 'client',
      text: first.text,
      start: first.start,
      candidates,
      selectedId: candidates[0]?.id ?? null,
    });
    for (const h of hits) clientMentionAt.push({ start: h.start, key });
  }
  clientMentionAt.sort((a, b) => a.start - b.start);

  const clientKeyFor = (pos: number): string | undefined => {
    let k: string | undefined;
    for (const c of clientMentionAt) if (c.start <= pos) k = c.key;
    return k ?? clientMentionAt[0]?.key;
  };
  const clientIdOf = (key?: string) => mentions.find((m) => m.key === key)?.selectedId ?? undefined;

  // Валюта по умолчанию: от предыдущей названной суммы
  let lastCurrency: Currency | undefined;
  const amountCurrency = (a: Amount, rentContext: boolean): { currency: Currency; guessed: boolean } => {
    if (a.currency) {
      lastCurrency = a.currency;
      return { currency: a.currency, guessed: false };
    }
    if (lastCurrency) return { currency: lastCurrency, guessed: true };
    return { currency: rentContext ? 'KGS' : 'USD', guessed: true };
  };

  let pi = 0;
  const propertyMentionAt: { start: number; end: number; key: string }[] = [];

  for (const s of sentences) {
    const sn = normKeepLength(s.text);
    const inS = <T extends { start: number }>(arr: T[]) => arr.filter((x) => x.start >= s.start && x.start < s.end);
    const sAmounts = inS(amounts);
    const sDistricts = inS(districtHits);
    const sRooms = inS(roomHits);
    const isShowing = RX.showing.test(sn);
    const wants = RX.wants.test(sn);
    const rentCtx = RX.rent.test(sn);
    const cKey = clientKeyFor(s.end);

    // Роли сумм в предложении
    const priceAmounts: Amount[] = [];
    const budget: { min?: Amount; max?: Amount } = {};
    for (const a of sAmounts) {
      const before = normKeepLength(src.slice(Math.max(s.start, a.start - 24), a.start));
      if (RX.priceBefore.test(before)) priceAmounts.push(a);
      else if (RX.budgetMaxBefore.test(before) || RX.budgetWord.test(before)) budget.max = a;
      else if (RX.budgetMinBefore.test(before)) budget.min = a;
      else if (wants) budget.max = a;
      else if (sRooms.length || sDistricts.length || isShowing) priceAmounts.push(a);
      else budget.max = a;
    }

    // Объект: предложение описывает квартиру (комнаты, район, цена) — особенно при показе
    const describesProperty = (sRooms.length > 0 || priceAmounts.length > 0) && (!wants || isShowing);
    let pKey: string | undefined;
    if (describesProperty) {
      const rooms = sRooms[0]?.rooms;
      const districtIds = sDistricts.map((d) => d.id);
      const price = priceAmounts[0];
      const priceCur = price ? amountCurrency(price, rentCtx) : undefined;
      const linkedClientId = clientIdOf(cKey);
      const cands: Candidate[] = [];
      for (const p of ctx.properties) {
        let score = 0;
        const why: string[] = [];
        if (rooms && p.rooms === rooms) {
          score += 0.25;
          why.push(`${rooms}-комн.`);
        } else if (rooms && p.rooms && p.rooms !== rooms) score -= 0.3;
        if (districtIds.length && p.districtId && districtIds.includes(p.districtId)) {
          score += 0.35;
          why.push(districtName(p.districtId));
        } else if (districtIds.length && p.districtId) score -= 0.2;
        if (price && priceCur && p.price && p.currency === priceCur.currency) {
          const diff = Math.abs(p.price - price.value) / p.price;
          if (diff < 0.005) {
            score += 0.3;
            why.push(`цена ${formatMoney(p.price, p.currency)}`);
          } else if (diff < 0.1) {
            score += 0.12;
            why.push(`цена близка (${formatMoney(p.price, p.currency)})`);
          }
        }
        if (linkedClientId) {
          const sh = ctx.showings.find((x) => x.propertyId === p.id && x.clientId === linkedClientId && x.status !== 'canceled');
          if (sh) {
            score += 0.2;
            why.push('показ этому клиенту');
          }
        }
        if (p.status === 'продан' || p.status === 'снят') score -= 0.2;
        if (score >= 0.35) cands.push({ id: p.id, label: propertyLabel(p), score, why });
      }
      cands.sort((a, b) => b.score - a.score);
      pKey = `p${pi++}`;
      const text = src.slice(
        Math.min(...[...sRooms.map((r) => r.start), ...priceAmounts.map((a) => a.start), ...sDistricts.map((d) => d.start)]),
        Math.max(...[...sRooms.map((r) => r.end), ...priceAmounts.map((a) => a.end), ...sDistricts.map((d) => d.end)]),
      );
      mentions.push({ key: pKey, type: 'property', text, start: s.start, candidates: cands, selectedId: cands[0]?.id ?? null });
      propertyMentionAt.push({ start: s.start, end: s.end, key: pKey });

      if (price && priceCur) {
        const cand = cands[0] ? ctx.properties.find((p) => p.id === cands[0].id) : undefined;
        facts.push({
          id: fid(),
          kind: 'property_price',
          accepted: true,
          snippet: src.slice(price.start, price.end),
          propertyKey: pKey,
          amount: price.value,
          currency: priceCur.currency,
          currencyGuessed: priceCur.guessed,
          currentText: cand?.price ? formatMoney(cand.price, cand.currency) : undefined,
          updatePrice: !cand?.price,
        });
      }
    }
    const pKeyNear = pKey ?? propertyMentionAt.filter((p) => p.start <= s.start).slice(-1)[0]?.key;

    if (isShowing && cKey) {
      const date = /вчера/.test(sn) ? addDays(today, -1) : today;
      facts.push({ id: fid(), kind: 'showing', accepted: true, snippet: s.text, clientKey: cKey, propertyKey: pKeyNear, date });
    }

    // Бюджет и предпочтения
    if ((budget.max || budget.min) && cKey) {
      const ref = budget.max ?? budget.min!;
      const cur = amountCurrency(ref, rentCtx);
      if (budget.min && budget.max && !budget.min.currency) budget.min.currency = cur.currency;
      facts.push({
        id: fid(),
        kind: 'budget',
        accepted: true,
        snippet: src.slice((budget.min ?? ref).start, ref.end),
        clientKey: cKey,
        requestKind: rentCtx ? 'rent' : 'buy',
        max: budget.max?.value,
        min: budget.min?.value,
        currency: cur.currency,
        currencyGuessed: cur.guessed,
      });
    }
    if (wants && !isShowing && cKey && (sRooms.length || sDistricts.length)) {
      facts.push({
        id: fid(),
        kind: 'request_prefs',
        accepted: true,
        snippet: s.text,
        clientKey: cKey,
        requestKind: rentCtx ? 'rent' : 'buy',
        rooms: sRooms.length ? Array.from(new Set(sRooms.map((r) => r.rooms))) : undefined,
        districtIds: sDistricts.length ? Array.from(new Set(sDistricts.map((d) => d.id))) : undefined,
      });
    }
  }

  // Отзыв: ищем во всём тексте, привязываем к последнему показу/объекту
  {
    const n = normKeepLength(src);
    const likedM = RX.liked.exec(n);
    const dislikedM = RX.disliked.exec(n);
    if (likedM || dislikedM) {
      const anchor = (dislikedM ?? likedM)!.index;
      const sent = sentences.find((s) => anchor >= s.start && anchor < s.end) ?? sentences[0];
      const reasons: string[] = [];
      let sentiment: 'liked' | 'disliked' | 'mixed' = dislikedM ? 'disliked' : 'liked';
      const sentN = normKeepLength(sent.text);
      const butM = RX.but.exec(sentN);
      if (butM && !dislikedM) {
        sentiment = 'mixed';
        const after = sent.text.slice(butM.index + butM[0].length);
        reasons.push(capitalize(cleanClause(after)));
      }
      const becM = RX.because.exec(sentN);
      if (becM) reasons.push(capitalize(cleanClause(sent.text.slice(becM.index + becM[0].length))));
      if (dislikedM && !becM) {
        const m2 = /не понравил[а-я]*|не подошл[а-я]*|не устроил[а-я]*/.exec(sentN);
        if (m2) {
          const rest = cleanClause(sent.text.slice(m2.index + m2[0].length));
          if (rest.length > 3) reasons.push(capitalize(rest));
        }
      }
      facts.push({
        id: fid(),
        kind: 'feedback',
        accepted: true,
        snippet: sent.text,
        clientKey: clientKeyFor(sent.end),
        propertyKey: propertyMentionAt.filter((p) => p.start <= sent.start).slice(-1)[0]?.key ?? propertyMentionAt[0]?.key,
        sentiment,
        reasons: reasons.filter((r) => r.length > 1),
      });
    }
  }

  // Обещания → задачи; «думает» → предложение ассистента
  for (const s of sentences) {
    const sn = normKeepLength(s.text);
    const rm = RX.remind.exec(sn);
    const cKey = clientKeyFor(s.end);
    const cId = clientIdOf(cKey);
    const client = cId ? ctx.clients.find((c) => c.id === cId) : undefined;
    // первое лицо вне кавычек (в кавычках — слова клиента)
    let fp = rm ? null : FIRST_PERSON.exec(sn);
    if (fp && /[«"„][^»"“]*$/.test(s.text.slice(0, fp.index))) fp = null;
    if (rm || fp) {
      const trigEnd = rm ? rm.index + rm[0].length : fp!.index + fp![1].length;
      // «надо/нужно» считаем обещанием, только если дальше глагол в инфинитиве
      const afterTrigger = s.text.slice(trigEnd);
      const firstWord = normKeepLength(afterTrigger.trim().split(/\s+/)[0] ?? '');
      if (rm && /^(надо|нужно|надо бы)$/.test(rm[1]) && !/(ть|ти|чь)$/.test(firstWord)) continue;
      const hit = findDue(s.text, ctx.now);
      let clause = afterTrigger;
      if (hit && hit.start >= trigEnd) {
        const rel = hit.start - trigEnd;
        clause = afterTrigger.slice(0, rel) + afterTrigger.slice(rel + (hit.end - hit.start));
      }
      if (fp) clause = clause.replace(/^\s*(?:я\s+)?(?:сам[аи]?\s+)?(\S+)/i, (_m, v: string) => FIRST_PERSON_INF[normKeepLength(v)] ?? v);
      clause = cleanClause(clause.replace(/^(мне|ему|ей|им)\s+/i, '').replace(/^что\s+/i, ''));
      if (fp) clause = clause.replace(new RegExp(`(^|\\s)(${Object.keys(FIRST_PERSON_INF).join('|')})(?=[\\s,.!?;]|$)`, 'gi'), (_m, sp: string, v: string) => sp + (FIRST_PERSON_INF[normKeepLength(v)] ?? v));
      if (client) clause = clause.replace(/^(\S+)\s+(ему|ей|им|его|ее|её|их)(\s+|$)/i, '$1$3');
      // «обещал позвонить Нурлану» — имя уже внутри; иначе вставляем в дательном падеже
      if (client && !normKeepLength(clause).includes(normKeepLength(firstName(client.name)).slice(0, 4))) {
        const words = clause.split(/\s+/);
        if (DATIVE_VERBS.test(normKeepLength(words[0] ?? ''))) {
          words.splice(1, 0, dativeName(client.name, client.gender));
          clause = words.join(' ');
        } else if (clause) {
          clause = `${clause} — ${firstName(client.name)}`;
        }
      }
      const title = capitalize(clause || 'Связаться с клиентом');
      const due: Due = hit?.due ?? { kind: 'date', date: addDays(today, 1) };
      const dup = ctx.tasks.find(
        (t) =>
          (t.status === 'open' || t.status === 'suggested') &&
          (!cId || t.clientId === cId) &&
          tokenOverlap(t.title, title) >= 0.6 &&
          (dueDate(t.due) === dueDate(due) || dueDate(t.due) === null),
      );
      facts.push({
        id: fid(),
        kind: 'task',
        accepted: !dup,
        snippet: s.text,
        clientKey: cKey,
        propertyKey: propertyMentionAt.filter((p) => p.start <= s.start).slice(-1)[0]?.key,
        title,
        taskKind: taskKindOf(title),
        due,
        duplicateOfId: dup?.id,
        setsNextStep: !!cKey,
      });
    } else if (RX.thinking.test(sn) && cKey) {
      const date = addDays(today, 2);
      const name = client ? firstName(client.name) : 'клиентом';
      facts.push({
        id: fid(),
        kind: 'suggestion',
        accepted: false,
        snippet: s.text,
        clientKey: cKey,
        title: `Связаться с ${client ? instrumental(client) : name}: узнать решение`,
        due: { kind: 'exact', at: atLocal(date, 11, 0).toISOString() },
        reason: 'Клиент думает. Предлагаю напомнить о себе через два дня, если он не выйдет на связь раньше.',
      });
    }
  }

  // Агент сам пообещал следующий шаг — подсказка «связаться, узнать решение» не нужна
  for (let i = facts.length - 1; i >= 0; i--) {
    const f = facts[i];
    if (f.kind === 'suggestion' && facts.some((t) => t.kind === 'task' && t.accepted && t.clientKey === f.clientKey)) facts.splice(i, 1);
  }

  // Если ничего не распознано — общая заметка, привязку выберет агент
  const hasEntityFacts = facts.length > 0;
  if (!hasEntityFacts) {
    facts.push({
      id: fid(),
      kind: 'note',
      accepted: true,
      snippet: src,
      text: src,
      clientKey: mentions.find((m) => m.type === 'client')?.key,
      propertyKey: mentions.find((m) => m.type === 'property')?.key,
    });
  }

  return {
    transcript: transcript,
    mentions,
    facts,
    districtIds: Array.from(new Set(districtHits.map((d) => d.id))),
    engine: 'local',
  };
}

function instrumental(c: Client): string {
  const first = firstName(c.name);
  const low = first.toLowerCase();
  if (/а$/.test(low)) return first.slice(0, -1) + 'ой';
  if (/я$/.test(low)) return first.slice(0, -1) + 'ей';
  if (c.gender === 'f') return first;
  if (/[бвгджзклмнпрстфхцчшщ]$/.test(low)) return first + 'ом';
  return first;
}

export function propertyLabel(p: Property): string {
  const parts: string[] = [];
  if (p.rooms) parts.push(`${p.rooms}-комн.`);
  else parts.push(p.propertyType);
  if (p.districtId) parts.push(districtName(p.districtId));
  if (p.areaTotal) parts.push(`${p.areaTotal} м²`);
  if (p.price) parts.push(formatMoney(p.price, p.currency));
  return parts.join(' · ');
}

/** Ссылка факта на выбранную сущность. */
export function resolvedId(result: ParseResult, key?: string): ID | undefined {
  if (!key) return undefined;
  return result.mentions.find((m) => m.key === key)?.selectedId ?? undefined;
}
