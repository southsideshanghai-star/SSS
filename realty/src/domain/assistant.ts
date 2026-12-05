// Ассистент агента: понимает обычную фразу (текстом или голосом) и отвечает по базе агента.
// Правила:
// • ничего не меняет сам: всё, что сохраняет данные или уходит клиенту, приходит карточкой
//   с кнопкой подтверждения;
// • отвечает только по тому, что есть в базе; если данных нет — так и говорит;
// • тексты для клиентов собираются из подтверждённых полей карточек (messages.ts).
// Разбор заметок — тот же, что у голосовой заметки (nlp/parse); с сервером его заменяет Claude.

import type { Client, ID, ISOTime, Property, Showing, Task } from './types';
import type { DataState } from './state';
import { hasRate } from './state';
import { DISTRICTS, districtName, norm } from './geo';
import { conversionLine, formatMoney, rateText } from './money';
import { applyContextHints } from './nlp/hints';
import { findDue } from './nlp/dates';
import { parseNote, propertyLabel, resolvedId, type ParseResult, type ParsedFact } from './nlp/parse';
import { capitalize, findAmounts, firstName, tokenize } from './nlp/tokens';
import { clientTitle, findConflicts, matchingRequests, normalizePhone, phoneDigits, quickClient, requestText, todayView } from './ops';
import { afterShowingMessage, listingDraft } from './messages';
import { buildDailyReport } from './report';
import { search, type SourceRef } from './search';
import { analyze } from './market';
import { addDays, dueDate, dueDeadline, dueStart, dueText, formatDateRu, hhmm, humanDay, localDate, toLocal } from './time';
import { plural } from './listings';

export type Intent =
  | 'empty'
  | 'greeting'
  | 'help'
  | 'plan'
  | 'tasks'
  | 'showings'
  | 'rate'
  | 'report'
  | 'new_client'
  | 'schedule'
  | 'match'
  | 'listing_text'
  | 'client_message'
  | 'cma'
  | 'question'
  | 'note';

export interface ReplyItem {
  title: string;
  sub?: string;
  href?: string;
  tone?: 'warn' | 'danger' | 'primary';
}

export interface ReplyLink {
  label: string;
  href: string;
}

export interface Option {
  id: ID;
  label: string;
}

/** Предложение, которое выполняется только после нажатия агентом. */
export type Proposal =
  | { kind: 'note'; result: ParseResult; newClient?: Client }
  | { kind: 'showing'; clients: Option[]; clientId?: ID; properties: Option[]; propertyId?: ID; startsAt: ISOTime; durationMin: number }
  | { kind: 'text'; title: string; text: string; phone?: string; telegram?: string };

export interface AssistantReply {
  intent: Intent;
  text: string;
  items: ReplyItem[];
  links: ReplyLink[];
  proposal?: Proposal;
  suggestions: string[];
}

export const EXAMPLES = [
  'Что у меня сегодня?',
  'Что завтра?',
  'Новый клиент Бермет Касымова 0700 111 222, ищет двушку в Джале до 70 тысяч',
  'Напомни завтра в 11 позвонить Бакыту',
  'Нурлан посмотрел квартиру в Джале, не понравился этаж',
  'Назначь показ Нурлану завтра в 15:00',
  'Подбери варианты для Чолпон',
  'Напиши объявление для квартиры в Асанбае',
  'Напиши Айжан после показа',
  'Оценка квартиры в Асанбае',
  'Что Айжан сказала про кухню?',
  '76 000 $ в сомах',
];

const reply = (intent: Intent, text: string, extra: Partial<AssistantReply> = {}): AssistantReply => ({ intent, text, items: [], links: [], suggestions: [], ...extra });

// ── Приветствие ──────────────────────────────────────────────────────

export function greeting(s: DataState, now: Date): { title: string; text: string; suggestions: string[] } {
  const h = toLocal(now).hh;
  const hello = h >= 5 && h < 12 ? 'Доброе утро' : h >= 12 && h < 18 ? 'Добрый день' : h >= 18 && h < 23 ? 'Добрый вечер' : 'Доброй ночи';
  const name = s.settings.agentName ? firstName(s.settings.agentName) : '';
  const v = todayView(s, now);
  const parts: string[] = [];
  if (v.todayShowings.length) parts.push(count(v.todayShowings.length, ['показ', 'показа', 'показов']));
  const tasks = v.todayTasks.length + v.calls.length;
  if (tasks) parts.push(count(tasks, ['задача', 'задачи', 'задач']));
  if (v.overdue.length) parts.push(`просрочено: ${v.overdue.length}`);
  const empty = !s.clients.length && !s.properties.length;
  const text = empty
    ? 'База пока пустая. Расскажите о клиенте или объекте своими словами — я разберу и предложу сохранить. Например: «Новый клиент Бермет Касымова, ищет двушку в Джале до 70 тысяч».'
    : parts.length
      ? `Сегодня: ${parts.join(', ')}.`
      : 'На сегодня ничего не запланировано.';
  return {
    title: name ? `${hello}, ${name}!` : `${hello}!`,
    text,
    suggestions: empty ? ['Что ты умеешь?', 'Новый клиент …', 'Курс доллара'] : ['Что у меня сегодня?', 'Что завтра?', 'Задачи', 'Что ты умеешь?'],
  };
}

const HELP = [
  'Я веду вашу базу: клиентов, объекты, показы и задачи. Пишите или говорите обычными словами.',
  '• «Что у меня сегодня?», «Что завтра?» — план дня;',
  '• «Новый клиент Бермет Касымова 0700 111 222, ищет двушку в Джале до 70 тысяч» — клиент с запросом;',
  '• «Нурлан посмотрел квартиру в Джале, не понравился этаж» — запишу в историю клиента;',
  '• «Напомни завтра в 11 позвонить Бакыту» — задача с напоминанием;',
  '• «Назначь показ Нурлану завтра в 15:00» — проверю пересечения;',
  '• «Подбери варианты для Чолпон» — объекты под её запрос;',
  '• «Напиши объявление для квартиры в Асанбае», «Напиши Айжан после показа» — текст, отправляете вы;',
  '• «Оценка квартиры в Асанбае» — сравнение с аналогами;',
  '• «Что Айжан сказала про кухню?» — поиск по базе со ссылками на источник;',
  '• «Курс», «76 000 $ в сомах».',
  'Перед сохранением я показываю, что понял, — можно исправить или отменить.',
].join('\n');

// ── Вспомогательное ──────────────────────────────────────────────────

function count(n: number, forms: [string, string, string]): string {
  return `${n} ${plural(n, forms)}`;
}

const W = '(?:^|[^а-яa-z0-9])';
const WE = '(?=[^а-яa-z0-9]|$)';
const has = (n: string, re: string) => new RegExp(`${W}(?:${re})`).test(n);

function taskHref(t: Task): string {
  return t.clientId ? `/client/${t.clientId}` : t.propertyId ? `/property/${t.propertyId}` : '/tasks';
}

export function sourceHref(src: SourceRef): string | undefined {
  switch (src.type) {
    case 'client':
      return `/client/${src.id}`;
    case 'property':
      return `/property/${src.id}`;
    case 'interaction':
      return src.clientId ? `/client/${src.clientId}` : src.propertyId ? `/property/${src.propertyId}` : undefined;
    case 'deal':
      return `/deal/${src.id}`;
    case 'document':
      return `/document/${src.id}`;
    case 'voice':
      return undefined;
  }
}

function showingItem(s: DataState, sh: Showing, today: string, withDay = false): ReplyItem {
  const c = s.clients.find((x) => x.id === sh.clientId);
  const p = s.properties.find((x) => x.id === sh.propertyId);
  const day = withDay ? `${humanDay(localDate(sh.startsAt), today)}, ` : '';
  return {
    title: `${day}${hhmm(sh.startsAt)} — показ · ${c ? clientTitle(c) : 'клиент'}`,
    sub: [p ? propertyLabel(p) : '', sh.confirmationSentAt ? '' : 'подтверждение клиенту не отправлено'].filter(Boolean).join(' · '),
    href: `/showing/${sh.id}`,
  };
}

function parseContext(s: DataState, now: Date, extraClients: Client[] = []) {
  return { now, clients: [...s.clients, ...extraClients], properties: s.properties, requests: s.requests, showings: s.showings, tasks: s.tasks };
}

/** Клиенты, названные во фразе (как в разборе заметок: склонения, однофамильцы). */
function clientMention(text: string, s: DataState, now: Date): { options: Option[]; selected?: ID } | null {
  const r = parseNote(text, parseContext(s, now));
  const m = r.mentions.find((x) => x.type === 'client');
  if (!m) return null;
  // разбор всегда выбирает первого; при равных шансах ассистент переспрашивает
  const tie = m.candidates.length > 1 && m.candidates[0].score === m.candidates[1].score;
  return { options: m.candidates.map((c) => ({ id: c.id, label: c.label })), selected: tie ? undefined : (m.selectedId ?? undefined) };
}

const ROOM_WORDS: [RegExp, number][] = [
  [/(однушк|однокомнатн|1-?комн|1-?к\b)/, 1],
  [/(двушк|двухкомнатн|2-?комн|2-?к\b)/, 2],
  [/(трешк|трехкомнатн|3-?комн|3-?к\b)/, 3],
  [/(четырехкомнатн|4-?комн|4-?к\b)/, 4],
];

const PROPERTY_STOP = new Set(['квартира', 'квартиры', 'квартиру', 'квартире', 'объект', 'объекта', 'объявление', 'объявления', 'описание', 'напиши', 'сделай', 'подготовь', 'оценка', 'оценку', 'оцени', 'сравни', 'сравнение', 'текст', 'стоит', 'сколько', 'дома', 'дом', 'для']);

/** Объекты, о которых, похоже, речь: по району, комнатам, адресу или ЖК. */
export function findProperties(text: string, s: DataState, clientId?: ID): Property[] {
  return scoreProperties(text, s, clientId).map((x) => x.p);
}

function scoreProperties(text: string, s: DataState, clientId?: ID): { p: Property; score: number }[] {
  const n = norm(text);
  const prices = findAmounts(tokenize(text)).filter((a) => a.isMoney && a.value >= 1000);
  const districts = DISTRICTS.filter((d) => [d.name, ...d.aliases].some((a) => new RegExp(`${W}${norm(a).replace(/[-]/g, '[- ]?')}${WE}`).test(n))).map((d) => d.id);
  const rooms = ROOM_WORDS.filter(([re]) => re.test(n)).map(([, r]) => r);
  const words = n.split(' ').filter((w) => w.length >= 4 && !PROPERTY_STOP.has(w));
  const scored = s.properties
    .map((p) => {
      let score = 0;
      if (districts.length) {
        if (!p.districtId || !districts.includes(p.districtId)) return { p, score: -1 };
        score += 2;
      }
      if (rooms.length) {
        if (p.rooms && !rooms.includes(p.rooms)) return { p, score: -1 };
        if (p.rooms) score += 1;
      }
      const addr = norm([p.address ?? '', p.landmark ?? '', s.complexes.find((c) => c.id === p.complexId)?.name ?? ''].join(' '));
      if (addr && words.some((w) => addr.includes(w))) score += 2;
      if (p.price && prices.some((a) => (!a.currency || a.currency === p.currency) && Math.abs(a.value - p.price!) <= p.price! * 0.03)) score += 3;
      return { p, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || (a.p.status === 'в работе' ? -1 : 1));
  if (scored.length) return scored;
  if (clientId) {
    const linked = new Set(s.links.filter((l) => l.clientId === clientId && l.relation !== 'owner' && l.relation !== 'rejected').map((l) => l.propertyId));
    s.showings.filter((x) => x.clientId === clientId).forEach((x) => linked.add(x.propertyId));
    return s.properties.filter((p) => linked.has(p.id)).map((p) => ({ p, score: 1 }));
  }
  return [];
}

// ── Ответы по базе ───────────────────────────────────────────────────

function dayPlan(s: DataState, now: Date, which: 'today' | 'tomorrow'): AssistantReply {
  const today = localDate(now);
  const day = which === 'today' ? today : addDays(today, 1);
  const showings = s.showings.filter((x) => x.status === 'planned' && localDate(x.startsAt) === day).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const open = s.tasks.filter((t) => t.status === 'open');
  const overdue =
    which === 'today'
      ? open.filter((t) => {
          const dl = dueDeadline(t.due);
          return dl && dl.getTime() < now.getTime();
        })
      : [];
  const dayTasks = open
    .filter((t) => !overdue.includes(t) && dueDate(t.due) === day)
    .sort((a, b) => (dueStart(a.due)?.getTime() ?? 0) - (dueStart(b.due)?.getTime() ?? 0));
  const view = todayView(s, now);
  const pending = which === 'today' ? view.pendingOutcome : [];
  const items: ReplyItem[] = [
    ...pending.map((sh) => ({ ...showingItem(s, sh, today), title: `Итог показа не записан: ${showingItem(s, sh, today).title}`, tone: 'warn' as const })),
    ...showings.filter((sh) => !pending.includes(sh)).map((sh) => showingItem(s, sh, today)),
    ...overdue.map((t) => ({ title: `Просрочено: ${t.title}`, sub: dueText(t.due, today), href: taskHref(t), tone: 'danger' as const })),
    ...dayTasks.map((t) => ({ title: t.title, sub: dueText(t.due, today), href: taskHref(t) })),
  ];
  const label = which === 'today' ? 'Сегодня' : 'Завтра';
  const parts: string[] = [];
  if (showings.length) parts.push(count(showings.length, ['показ', 'показа', 'показов']));
  if (dayTasks.length) parts.push(count(dayTasks.length, ['задача', 'задачи', 'задач']));
  if (overdue.length) parts.push(`просрочено: ${overdue.length}`);
  let text = parts.length ? `${label}, ${formatDateRu(day)}: ${parts.join(', ')}.` : `${label}, ${formatDateRu(day)}, ничего не запланировано.`;
  if (which === 'today' && view.suggestions.length) text += ` Есть предложения ассистента: ${view.suggestions.length} — на экране «Сегодня».`;
  return reply('plan', text, {
    items,
    links: [
      { label: 'Экран «Сегодня»', href: '/today' },
      { label: 'Все задачи', href: '/tasks' },
    ],
    suggestions: which === 'today' ? ['Что завтра?', 'Задачи'] : ['Что у меня сегодня?', 'Показы на неделе'],
  });
}

function tasksReply(s: DataState, now: Date): AssistantReply {
  const today = localDate(now);
  const open = s.tasks
    .filter((t) => t.status === 'open')
    .sort((a, b) => (dueStart(a.due)?.getTime() ?? Infinity) - (dueStart(b.due)?.getTime() ?? Infinity));
  const late = (t: Task) => {
    const dl = dueDeadline(t.due);
    return !!dl && dl.getTime() < now.getTime();
  };
  const overdue = open.filter(late);
  if (!open.length) return reply('tasks', 'Открытых задач нет.', { links: [{ label: 'Все задачи', href: '/tasks' }], suggestions: ['Напомни завтра в 10 позвонить …'] });
  return reply('tasks', `Открытых задач: ${open.length}${overdue.length ? `, просрочено: ${overdue.length}` : ''}.`, {
    items: open.slice(0, 10).map((t) => ({ title: late(t) ? `Просрочено: ${t.title}` : t.title, sub: dueText(t.due, today), href: taskHref(t), tone: late(t) ? 'danger' : undefined })),
    links: [{ label: 'Все задачи', href: '/tasks' }],
  });
}

function showingsReply(s: DataState, now: Date): AssistantReply {
  const today = localDate(now);
  const until = new Date(now.getTime() + 7 * 86_400_000);
  const list = s.showings
    .filter((x) => x.status === 'planned' && new Date(x.endsAt) >= now && new Date(x.startsAt) <= until)
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  if (!list.length) return reply('showings', 'На ближайшую неделю показов нет.', { links: [{ label: 'Назначить показ', href: '/showing/new' }] });
  return reply('showings', `Показов на неделе: ${list.length}.`, {
    items: list.map((sh) => showingItem(s, sh, today, true)),
    links: [{ label: 'Все показы', href: '/showings' }],
  });
}

function rateReply(input: string, s: DataState): AssistantReply {
  if (!hasRate(s.fx)) {
    return reply('rate', 'Курс доллара не задан, поэтому пересчёт между сомами и долларами не показываю. Загрузите курс НБКР или введите его вручную.', {
      links: [{ label: 'Настройки → Курс', href: '/settings' }],
    });
  }
  const fx = s.fx;
  const amounts = findAmounts(tokenize(input)).filter((a) => a.value >= 10);
  const lines = amounts.map((a) => {
    const cur = a.currency ?? (/в доллар/.test(norm(input)) ? 'KGS' : 'USD');
    return `${formatMoney(a.value, cur)} ${conversionLine(a.value, cur, fx)}`;
  });
  const head = `1 $ = ${rateText(fx.usdKgs)} сом · ${fx.source} · на ${formatDateRu(fx.date)}.`;
  const stale = fx.source !== 'НБКР' ? ' Это не загруженный курс НБКР — проверьте дату.' : '';
  return reply('rate', lines.length ? `${lines.join('\n')}\n${head}${stale}` : `${head}${stale}`, { links: [{ label: 'Обновить курс', href: '/settings' }] });
}

function reportReply(s: DataState, now: Date): AssistantReply {
  const r = buildDailyReport(s, localDate(now));
  if (!r.totals.listings) {
    return reply('report', 'Публикаций пока нет. Добавьте объявление House.kg или Lalafo в карточке объекта и загрузите статистику из кабинета.', { links: [{ label: 'Импорт статистики', href: '/import' }] });
  }
  return reply('report', `Публикаций: ${r.totals.listings}, с замером за сегодня: ${r.totals.measuredToday}.${r.action ? ` Главное: ${r.action.title} — ${r.action.why}` : ''}`, {
    items: r.items.slice(0, 6).map((it) => ({ title: it.title, sub: it.changeText, href: `/listing/${it.listing.id}`, tone: it.flags.includes('removed') || it.flags.includes('falling') ? 'warn' : undefined })),
    links: [
      { label: 'Отчёт полностью', href: '/report' },
      { label: 'Загрузить статистику', href: '/import' },
    ],
  });
}

function questionReply(input: string, s: DataState, now: Date): AssistantReply {
  const a = search(s, input, now);
  return reply('question', a.summary, {
    items: a.hits.slice(0, 6).map((h) => ({ title: h.title, sub: [h.quote ? `«${h.quote.trim()}»` : '', h.detail].filter(Boolean).join(' · '), href: sourceHref(h.source) })),
    links: [{ label: 'Поиск подробно', href: '/search' }],
  });
}

// ── Предложения, которые подтверждает агент ──────────────────────────

const PHONE_IN_TEXT = /(\+?\d[\d\s()-]{7,}\d)/;
const NAME_RE = /^([А-ЯЁӨҮҢA-Z][а-яёөүңa-z-]+(?:\s+[А-ЯЁӨҮҢA-Z][а-яёөүңa-z-]+){0,2})/;
// продиктовано строчными: одно-два слова до запятой или до глагола запроса
const NAME_LOWER_RE = /^([а-яёөүң-]+(?:\s+[а-яёөүң-]+)?)(?=\s*(?:[,.;]|$|\s(?:ищет|хочет|нужн|бюджет|продает|продаёт|сдает|сдаёт|снимет|снимает|покупает|купит|тел)))/i;

function newClientReply(input: string, body: string, s: DataState, now: Date): AssistantReply {
  let rest = body.replace(/^[\s:,—-]+/, '');
  const phoneM = rest.match(PHONE_IN_TEXT);
  const phone = phoneM ? normalizePhone(phoneM[1]) : undefined;
  if (phoneM) rest = rest.replace(phoneM[1], ' ');
  rest = rest.replace(/^\s*(?:тел(?:ефон)?\.?)\s*/i, '');
  const nameM = rest.trim().match(NAME_RE) ?? rest.trim().match(NAME_LOWER_RE);
  const name = nameM ? displayName(nameM[1].trim()) : '';
  if (nameM) rest = rest.trim().slice(nameM[1].length);
  rest = rest.replace(/^[\s,.;:—-]+/, '').replace(/\s*(?:тел(?:ефон)?\.?)\s*[,.]?\s*$/i, '').trim();
  if (!name && !phone) {
    return reply('new_client', 'Как зовут клиента или какой у него номер? Например: «Новый клиент Бермет Касымова 0700 111 222, ищет двушку в Джале до 70 тысяч».', {
      links: [{ label: 'Добавить вручную', href: '/clients' }],
    });
  }
  const client: Client = { ...quickClient(name || phone!, now), name, phones: phone ? [phone] : [] };
  const items: ReplyItem[] = [];
  const dupes = s.clients.filter((c) => (phone && c.phones.some((p) => phoneDigits(p) === phoneDigits(phone))) || (name && norm(c.name) === norm(name)));
  for (const d of dupes) items.push({ title: `Похоже, уже есть: ${clientTitle(d)}`, sub: d.phones[0], href: `/client/${d.id}`, tone: 'warn' });
  let result: ParseResult = { transcript: input, mentions: [], facts: [], districtIds: [], engine: 'local' };
  if (rest) {
    // «ищет двушку…» без подлежащего разбор не привязывает к клиенту: подставляем имя (только для разбора)
    const subject = firstName(name) || 'Клиент';
    const parsed = parseNote(`${subject} ${rest}`, parseContext(s, now, [{ ...client, name: subject }]));
    // если в остатке нет имени — всё относится к новому клиенту
    const own = { ...parsed, mentions: parsed.mentions.filter((m) => m.type !== 'client'), facts: parsed.facts.map((f) => ({ ...f, clientKey: undefined })) };
    result = { ...applyContextHints(own, { clientId: client.id, clientLabel: clientTitle(client) }), transcript: input };
  }
  return reply('new_client', `Новый клиент: ${[name, phone].filter(Boolean).join(', ')}. Проверьте и сохраните.`, {
    items,
    proposal: { kind: 'note', result, newClient: client },
  });
}

const DURATION_MIN = 40;

function scheduleReply(input: string, s: DataState, now: Date): AssistantReply {
  const cm = clientMention(input, s, now);
  const due = findDue(input, now);
  const props = findProperties(input, s, cm?.selected);
  const startsAt =
    due && due.hasTime
      ? due.due.kind === 'exact'
        ? new Date(due.due.at)
        : due.due.kind === 'window'
          ? new Date(due.due.start)
          : null
      : null;
  const query = [cm?.selected ? `clientId=${cm.selected}` : '', props.length === 1 ? `propertyId=${props[0].id}` : ''].filter(Boolean).join('&');
  const manual = { label: 'Назначить на экране показа', href: `/showing/new${query ? `?${query}` : ''}` };
  if (!cm) {
    const name = namedButMissing(input);
    return name ? notFound('schedule', name) : reply('schedule', 'Кому назначить показ? Назовите клиента, например: «Назначь показ Нурлану завтра в 15:00».', { links: [manual] });
  }
  if (!startsAt) return reply('schedule', 'На какое время? Например: «завтра в 15:00» или «в пятницу в 11».', { links: [manual] });
  if (startsAt.getTime() < now.getTime()) return reply('schedule', `Время ${hhmm(startsAt)} сегодня уже прошло. Назовите другое.`, { links: [manual] });
  return reply('schedule', `Показ ${humanDay(localDate(startsAt), localDate(now))} в ${hhmm(startsAt)}, ${DURATION_MIN} мин. ${props.length ? '' : 'Объект не понял — выберите в карточке или назовите район.'}`.trim(), {
    proposal: {
      kind: 'showing',
      clients: cm.options,
      clientId: cm.selected,
      properties: props.slice(0, 6).map((p) => ({ id: p.id, label: propertyLabel(p) })),
      propertyId: props.length === 1 ? props[0].id : undefined,
      startsAt: startsAt.toISOString(),
      durationMin: DURATION_MIN,
    },
    links: [manual],
  });
}

/** Пересечения для карточки показа (пересчитываются при выборе клиента и объекта). */
export function showingWarnings(s: DataState, p: Extract<Proposal, { kind: 'showing' }>): string[] {
  const start = new Date(p.startsAt);
  const end = new Date(start.getTime() + p.durationMin * 60_000);
  return findConflicts(s.showings, start, end).map((c) => {
    const who = s.clients.find((x) => x.id === c.showing.clientId);
    const what = `${hhmm(c.showing.startsAt)}–${hhmm(c.showing.endsAt)} · ${who ? clientTitle(who) : 'показ'}`;
    return c.kind === 'overlap' ? `Пересекается с показом ${what}` : `Мало времени на дорогу: ${c.minutes} мин до/после показа ${what}`;
  });
}

/** Во фразе есть имя (слово с заглавной не в начале), но такого клиента в базе нет. */
function namedButMissing(input: string): string | undefined {
  return input.trim().split(/\s+/).slice(1).find((w) => /^[А-ЯЁӨҮҢ][а-яёөүң-]+$/.test(w.replace(/[.,!?;:]+$/, '')))?.replace(/[.,!?;:]+$/, '');
}

function notFound(intent: Intent, name: string): AssistantReply {
  // имя может прозвучать в косвенном падеже («Нурлану»), поэтому в заготовку его не подставляем
  return reply(intent, `В базе нет клиента, похожего на «${name}». Назовите имя как в карточке или добавьте: «Новый клиент …».`, {
    suggestions: ['Новый клиент …'],
    links: [{ label: 'Клиенты', href: '/clients' }],
  });
}

function pickClient(input: string, s: DataState, now: Date, intent: Intent, ask: string): { client?: Client; reply?: AssistantReply; others?: Option[] } {
  const cm = clientMention(input, s, now);
  if (!cm) {
    const name = namedButMissing(input);
    return { reply: name ? notFound(intent, name) : reply(intent, ask) };
  }
  if (!cm.selected) {
    return {
      reply: reply(intent, `Какой клиент: ${cm.options.map((o) => o.label).join(' или ')}?`, {
        suggestions: cm.options.map((o) => `${input} (${o.label})`),
        items: cm.options.map((o) => ({ title: o.label, href: `/client/${o.id}` })),
      }),
    };
  }
  return { client: s.clients.find((c) => c.id === cm.selected), others: cm.options.filter((o) => o.id !== cm.selected) };
}

function matchReply(input: string, s: DataState, now: Date): AssistantReply {
  const r = pickClient(stripChoice(input), s, now, 'match', 'Для кого подобрать? Например: «Подбери варианты для Чолпон».');
  const c = choiceClient(input, s) ?? r.client;
  if (!c) return r.reply!;
  const alt = otherChoices(input, r.others, c);
  const reqs = s.requests.filter((x) => x.clientId === c.id && x.status === 'active' && (x.kind === 'buy' || x.kind === 'rent'));
  if (!reqs.length) {
    return reply('match', `У клиента ${clientTitle(c)} нет активного запроса на покупку или аренду. Расскажите, что он ищет: «${firstName(c.name || 'Клиент')} ищет двушку в Джале до 70 тысяч».`, {
      suggestions: alt,
      links: [{ label: 'Карточка клиента', href: `/client/${c.id}` }],
    });
  }
  const shown = new Set(s.links.filter((l) => l.clientId === c.id && (l.relation === 'shown' || l.relation === 'rejected')).map((l) => l.propertyId));
  s.showings.filter((x) => x.clientId === c.id && x.status === 'done').forEach((x) => shown.add(x.propertyId));
  const own = new Set(s.links.filter((l) => l.clientId === c.id && l.relation === 'owner').map((l) => l.propertyId));
  const fits = s.properties.filter((p) => !own.has(p.id) && p.status === 'в работе' && reqs.some((q) => matchingRequests(p, [q], s).length > 0));
  const fresh = fits.filter((p) => !shown.has(p.id));
  const reqLine = reqs.map(requestText).join('; ');
  if (!fits.length) {
    return reply('match', `${clientTitle(c)}. Запрос: ${reqLine}. Подходящих объектов в работе нет.`, { suggestions: alt, links: [{ label: 'Карточка клиента', href: `/client/${c.id}` }] });
  }
  return reply('match', `${clientTitle(c)}. Запрос: ${reqLine}. Подходит: ${fits.length}${fresh.length !== fits.length ? `, из них ещё не показывали: ${fresh.length}` : ''}.`, {
    suggestions: alt,
    items: fits.slice(0, 8).map((p) => ({ title: propertyLabel(p), sub: [p.price ? formatMoney(p.price, p.currency) : '', shown.has(p.id) ? 'уже показывали' : ''].filter(Boolean).join(' · '), href: `/property/${p.id}` })),
    links: [
      { label: `Сообщение: ${clientTitle(c)}`, href: `/message?clientId=${c.id}` },
      { label: 'Карточка клиента', href: `/client/${c.id}` },
    ],
  });
}

// «Подбери варианты для Айжан (Айжан Мамбетова)» — выбор из подсказки
function stripChoice(input: string): string {
  return input.replace(/\s*\(([^)]+)\)\s*$/, '');
}
function otherChoices(input: string, others: Option[] | undefined, chosen: Client): string[] {
  return (others ?? []).filter((o) => o.id !== chosen.id).map((o) => `${stripChoice(input)} (${o.label})`);
}
function choiceClient(input: string, s: DataState): Client | undefined {
  const m = input.match(/\(([^)]+)\)\s*$/);
  return m ? s.clients.find((c) => clientTitle(c) === m[1]) : undefined;
}

function pickProperty(input: string, s: DataState, intent: Intent, ask: string): { property?: Property; reply?: AssistantReply } {
  const chosen = choiceProperty(input, s);
  if (chosen) return { property: chosen };
  const scored = scoreProperties(stripChoice(input), s);
  const list = scored.map((x) => x.p);
  const all = s.properties;
  if (list.length === 1 || (scored.length > 1 && scored[0].score > scored[1].score)) return { property: list[0] };
  if (!list.length && all.length === 1) return { property: all[0] };
  if (!list.length) return { reply: reply(intent, all.length ? ask : 'Объектов в базе пока нет. Добавьте объект на карте или во вкладке «Объекты».', { links: [{ label: 'Объекты', href: '/objects' }] }) };
  return {
    reply: reply(intent, `Нашёл несколько объектов (${list.length}). Какой?`, {
      suggestions: list.slice(0, 4).map((p) => `${stripChoice(input)} (${propertyLabel(p)})`),
      items: list.slice(0, 6).map((p) => ({ title: propertyLabel(p), sub: p.price ? formatMoney(p.price, p.currency) : undefined, href: `/property/${p.id}` })),
    }),
  };
}
function choiceProperty(input: string, s: DataState): Property | undefined {
  const m = input.match(/\(([^)]+)\)\s*$/);
  return m ? s.properties.find((p) => propertyLabel(p) === m[1]) : undefined;
}

function listingReply(input: string, s: DataState): AssistantReply {
  const r = pickProperty(input, s, 'listing_text', 'Для какого объекта? Назовите район, комнаты или адрес: «объявление для двушки в Асанбае».');
  if (!r.property) return r.reply!;
  const p = r.property;
  const complexName = s.complexes.find((c) => c.id === p.complexId)?.name;
  const text = listingDraft(p, 'house_kg', s.settings, complexName);
  return reply('listing_text', `Черновик объявления для House.kg: ${propertyLabel(p)}. Только подтверждённые поля карточки — незаполненное не придумываю.`, {
    proposal: { kind: 'text', title: 'Объявление · House.kg', text },
    links: [
      { label: 'Другие площадки и правка', href: `/message?propertyId=${p.id}` },
      { label: 'Карточка объекта', href: `/property/${p.id}` },
    ],
  });
}

function messageReply(input: string, s: DataState, now: Date): AssistantReply {
  const r = pickClient(stripChoice(input), s, now, 'client_message', 'Кому написать? Например: «Напиши Айжан после показа».');
  const c = choiceClient(input, s) ?? r.client;
  if (!c) return r.reply!;
  const { text } = afterShowingMessage(s, c, now);
  return reply('client_message', `Сообщение для ${clientTitle(c)}. Отправляете вы — проверьте текст.`, {
    suggestions: otherChoices(input, r.others, c),
    proposal: { kind: 'text', title: `Сообщение · ${clientTitle(c)}`, text, phone: c.whatsapp ?? c.phones[0], telegram: c.telegram },
    links: [
      { label: 'Править сообщение', href: `/message?clientId=${c.id}` },
      { label: 'Карточка клиента', href: `/client/${c.id}` },
    ],
  });
}

function cmaReply(input: string, s: DataState, now: Date): AssistantReply {
  const r = pickProperty(input, s, 'cma', 'Какой объект оценить? Назовите район, комнаты или адрес.');
  if (!r.property) return r.reply!;
  const p = r.property;
  const cma = analyze(p, s.market, s.closedDeals, s.fx, localDate(now), new Set(), 6, (id) => s.complexes.find((c) => c.id === id)?.name);
  const links = [{ label: 'Сравнение и оценка', href: `/compare/${p.id}` }];
  if (cma.insufficient || !cma.stats) {
    return reply('cma', `${propertyLabel(p)}: аналогов мало, оценку не даю. ${cma.toClarify[0] ?? 'Загрузите объявления района (импорт таблицы).'}`, { links });
  }
  const st = cma.stats;
  const range = `${formatMoney(st.rangeForSubjectUsd[0], 'USD')} – ${formatMoney(st.rangeForSubjectUsd[1], 'USD')}`;
  const lines = [
    `${propertyLabel(p)}: по ${count(st.count, ['аналогу', 'аналогам', 'аналогам'])} диапазон ${range}, медиана ${formatMoney(st.medianPpm2Usd, 'USD')}/м².`,
    st.suggestedStartUsd ? `Стартовая цена: около ${formatMoney(st.suggestedStartUsd, 'USD')}.` : '',
    `Уверенность ${cma.confidence}: ${cma.confidenceText}`,
  ];
  return reply('cma', lines.filter(Boolean).join(' '), { links });
}

/** Описание факта из разбора для карточки подтверждения. */
export function describeFact(f: ParsedFact, result: ParseResult, s: DataState, now: Date, newClient?: Client): { title: string; who?: string } {
  const label = (key?: string) => {
    const id = resolvedId(result, key);
    if (!id) return undefined;
    const c = s.clients.find((x) => x.id === id) ?? (newClient?.id === id ? newClient : undefined);
    if (c) return clientTitle(c);
    const p = s.properties.find((x) => x.id === id);
    return p ? propertyLabel(p) : undefined;
  };
  const who = [label(f.clientKey), label(f.propertyKey)].filter(Boolean).join(' · ') || undefined;
  const today = localDate(now);
  switch (f.kind) {
    case 'showing':
      return { title: `Показ ${humanDay(f.date, today)}`, who };
    case 'feedback':
      return { title: `Отзыв: ${f.sentiment === 'liked' ? 'понравилось' : f.sentiment === 'disliked' ? 'не подошло' : 'понравилось с оговорками'}${f.reasons.length ? ` — ${f.reasons.join('; ').toLowerCase()}` : ''}`, who };
    case 'budget': {
      const range = [f.min ? `от ${formatMoney(f.min, f.currency)}` : '', f.max ? `до ${formatMoney(f.max, f.currency)}` : ''].filter(Boolean).join(' ');
      return { title: `Бюджет (${f.requestKind === 'rent' ? 'аренда' : 'покупка'}): ${range}${f.currencyGuessed ? ' — валюта не прозвучала, считаю в долларах' : ''}`, who };
    }
    case 'request_prefs':
      return { title: `Ищет: ${[f.rooms?.length ? `${f.rooms.join(' или ')}-комн.` : '', f.districtIds?.map(districtName).join(', ') ?? ''].filter(Boolean).join(', ')}`, who };
    case 'property_price':
      return { title: `Цена объекта: ${formatMoney(f.amount, f.currency)}${f.updatePrice ? ' — обновить в карточке' : ''}`, who };
    case 'task':
      return { title: `Задача: ${f.title} — ${dueText(f.due, today)}${f.duplicateOfId ? ' (похожая уже есть)' : ''}`, who };
    case 'suggestion':
      return { title: `Предложение: ${f.title} — ${dueText(f.due, today)}. ${f.reason}`, who };
    case 'note':
      return { title: `Заметка: ${f.text}`, who };
  }
}

const TASK_VERB = /^(позвонить|перезвонить|набрать|отправить|скинуть|прислать|написать|встретиться|подготовить|проверить|забрать|съездить|показать|ответить|выслать|переслать|уточнить|заказать|запросить)$/;

function noteReply(input: string, s: DataState, now: Date): AssistantReply {
  // «Завтра в 11 позвонить Бакыту» — без «напомни» это тоже поручение себе
  const words = norm(input).split(' ');
  const hasRemind = has(norm(input), 'напомни|напомнить|не забыть|не забудь|надо|нужно|обещал|обещала');
  const text = !hasRemind && words.slice(0, 6).some((w) => TASK_VERB.test(w)) ? `Напомни ${input.charAt(0).toLowerCase()}${input.slice(1)}` : input;
  const parsed = parseNote(text, parseContext(s, now));
  const result: ParseResult = { ...parsed, transcript: input };
  const meaningful = result.facts.some((f) => f.kind !== 'note');
  const unresolved = result.mentions.filter((m) => !m.selectedId);
  let head = meaningful ? 'Вот что я понял. Проверьте и сохраните.' : 'Сохраню как заметку.';
  if (!meaningful && !result.mentions.length) head = 'Не нашёл в базе, о ком или о чём речь. Могу сохранить как общую заметку — или назовите клиента или объект.';
  if (unresolved.length) head += ` Уточните: ${unresolved.map((m) => `«${m.text}»`).join(', ')}.`;
  return reply('note', head, { proposal: { kind: 'note', result }, suggestions: meaningful ? [] : ['Что ты умеешь?'] });
}

// ── Главная функция ──────────────────────────────────────────────────

export function understand(input: string, s: DataState, now: Date): AssistantReply {
  const raw = input.trim();
  const n = norm(raw);
  if (!n) return reply('empty', 'Напишите или продиктуйте, что сделать.', { suggestions: EXAMPLES.slice(0, 4) });

  if (/^(привет|здравствуй|здравствуйте|салам|салам алейкум|добрый (день|вечер)|доброе утро|hi|hello)$/.test(n)) {
    const g = greeting(s, now);
    return reply('greeting', `${g.title} ${g.text}`, { suggestions: g.suggestions });
  }
  if (/(что (ты )?(умеешь|можешь)|^помо(щь|ги)|как (тобой )?пользоваться|^help$|^справка$|^\?$)/.test(n)) {
    return reply('help', HELP, { suggestions: ['Что у меня сегодня?', 'Новый клиент …', 'Курс доллара'] });
  }

  const nc = raw.match(/^\s*(?:нов(?:ый|ая|ого|ую)\s+клиент[а-яё]*|добав(?:ь|ить)\s+(?:нов[а-яё]+\s+)?клиент[а-яё]*|запиши\s+(?:нов[а-яё]+\s+)?клиент[а-яё]*|клиент:)/i);
  if (nc) return newClientReply(raw, raw.slice(nc[0].length), s, now);

  if (has(n, 'назнач|поставь показ|организуй показ|договорились о показ|договорилась о показ|договорился о показ') && has(n, 'показ|просмотр')) return scheduleReply(raw, s, now);

  const dayWord = /(^|\s)(сегодня|завтра)(\s|$)/.test(n);
  if (
    /(^|\s)(план|расписание|мой день|что по делам)(\s|$)/.test(n) ||
    /^что (у меня )?(на )?(сегодня|завтра)/.test(n) ||
    /^(на )?(сегодня|завтра)$/.test(n) ||
    (dayWord && /(показ|задач|дела|встреч|что у меня|что на)/.test(n))
  ) {
    return dayPlan(s, now, /завтра/.test(n) ? 'tomorrow' : 'today');
  }
  if (/^(мои |все |открытые |какие )?задачи/.test(n) || has(n, 'просроч[а-яё]*') || /^что (я )?(обещал|обещала|должен|должна)/.test(n)) return tasksReply(s, now);
  if (/^(мои |все |какие |ближайшие )?(показы|показ)( на неделе| на неделю)?$/.test(n) || /(ближайш[а-яё]* показ|показы на недел)/.test(n)) return showingsReply(s, now);
  if (has(n, 'курс[а-яё]*') || /в (сомах|сомы|долларах|доллары)$/.test(n) || /^сколько (это )?(в )?(сомах|долларах)/.test(n)) return rateReply(raw, s);
  if (has(n, 'отчет[а-яё]*|статистик[а-яё]*') && !has(n, 'загрузи[а-яё]*|импорт[а-яё]*')) return reportReply(s, now);
  if (has(n, 'загрузи[а-яё]* статистик[а-яё]*|импорт[а-яё]*')) return reply('report', 'Статистику House.kg и Lalafo загружают из кабинета: таблицей или скриншотом. Я покажу, что распознал, — вы подтверждаете.', { links: [{ label: 'Импорт статистики', href: '/import' }] });

  if (has(n, 'подбери|подобрать|подбор|что (можно )?предложить|варианты для|что подойдет|что подходит')) return matchReply(raw, s, now);
  if (has(n, 'объявлени[а-яё]*|описани[а-яё]*') && !has(n, 'статистик[а-яё]*')) return listingReply(raw, s);
  if (has(n, 'оцен[а-яё]*|сравни[а-яё]*|аналог[а-яё]*|рыночн[а-яё]*|сколько (может )?стоит')) return cmaReply(raw, s, now);
  if (has(n, 'напиши|написать|сообщени[а-яё]*|ответь|ответить') && !has(n, 'напомни[а-яё]*')) return messageReply(raw, s, now);

  const question = /\?\s*$/.test(raw) || /^(кто|что|кому|кого|где|когда|сколько|какой|какая|какие|каких|каком|есть ли|найди|покажи|у кого|почему|чем|зачем)(\s|$)/.test(n);
  if (question) return questionReply(raw, s, now);

  return noteReply(raw, s, now);
}

/** Имя нового клиента с заглавной (если продиктовано строчными). */
export function displayName(name: string): string {
  return name
    .split(/\s+/)
    .map((w) => capitalize(w))
    .join(' ');
}
