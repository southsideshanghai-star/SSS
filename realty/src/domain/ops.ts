// Операции над данными: показы и их пересечения, итог показа, задачи и предложения,
// быстрое добавление, подбор клиентов к объекту.

import type { Client, ClientRequest, ID, Property, Showing, ShowingOutcome, Task } from './types';
import type { DataState } from './state';
import { uuid } from './id';
import { addDays, atLocal, dueDeadline, dueStart, hhmm, humanDay, localDate } from './time';
import { districtName } from './geo';
import { formatMoney, toUsd } from './money';
import { firstName, instrumentalName } from './nlp/tokens';
import { propertyLabel } from './nlp/parse';

export const TRAVEL_BUFFER_MIN = 20;

export interface Conflict {
  showing: Showing;
  kind: 'overlap' | 'tight';
  minutes: number;
}

/** Пересечения показа с уже запланированными (с запасом на дорогу). */
export function findConflicts(showings: Showing[], startsAt: Date, endsAt: Date, excludeId?: ID): Conflict[] {
  const out: Conflict[] = [];
  for (const s of showings) {
    if (s.id === excludeId || s.status !== 'planned') continue;
    const a1 = new Date(s.startsAt).getTime();
    const a2 = new Date(s.endsAt).getTime();
    const b1 = startsAt.getTime();
    const b2 = endsAt.getTime();
    if (b1 < a2 && a1 < b2) {
      out.push({ showing: s, kind: 'overlap', minutes: Math.round((Math.min(a2, b2) - Math.max(a1, b1)) / 60_000) });
    } else {
      const gap = b1 >= a2 ? (b1 - a2) / 60_000 : (a1 - b2) / 60_000;
      if (gap < TRAVEL_BUFFER_MIN) out.push({ showing: s, kind: 'tight', minutes: Math.round(gap) });
    }
  }
  return out;
}

export interface NewShowing {
  clientId: ID;
  propertyId: ID;
  startsAt: Date;
  durationMin: number;
  meetingPoint?: string;
  accessContact?: string;
}

export function scheduleShowing(s: DataState, input: NewShowing, now: Date): { state: DataState; showing: Showing } {
  const showing: Showing = {
    id: uuid(),
    clientId: input.clientId,
    propertyId: input.propertyId,
    startsAt: input.startsAt.toISOString(),
    endsAt: new Date(input.startsAt.getTime() + input.durationMin * 60_000).toISOString(),
    meetingPoint: input.meetingPoint,
    accessContact: input.accessContact,
    status: 'planned',
    createdAt: now.toISOString(),
  };
  const p = s.properties.find((x) => x.id === input.propertyId);
  const links = s.links.some((l) => l.clientId === input.clientId && l.propertyId === input.propertyId)
    ? s.links
    : [...s.links, { id: uuid(), clientId: input.clientId, propertyId: input.propertyId, relation: 'interested' as const, createdAt: now.toISOString() }];
  return {
    showing,
    state: {
      ...s,
      showings: [...s.showings, showing],
      links,
      interactions: [
        ...s.interactions,
        {
          id: uuid(),
          kind: 'system',
          text: `Назначен показ на ${humanDay(localDate(input.startsAt), localDate(now))}, ${hhmm(input.startsAt)}: ${p ? propertyLabel(p) : ''}`,
          clientId: input.clientId,
          propertyId: input.propertyId,
          showingId: showing.id,
          at: now.toISOString(),
        },
      ],
    },
  };
}

/** Короткое сообщение клиенту с адресом, ориентиром и временем. Отправляет агент. */
export function showingConfirmationText(showing: Showing, client: Client | undefined, property: Property | undefined, now: Date): string {
  const day = humanDay(localDate(showing.startsAt), localDate(now));
  const name = client ? firstName(client.name) : '';
  const where = [property?.address, property?.landmark ? `ориентир: ${property.landmark}` : ''].filter(Boolean).join(', ');
  const lines = [
    `${name ? name + ', ' : ''}добрый день! Подтверждаю показ ${day} в ${hhmm(showing.startsAt)}.`,
    where ? `Адрес: ${where}.` : property?.districtId ? `Район: ${districtName(property.districtId)}.` : '',
    showing.meetingPoint ? `Встречаемся: ${showing.meetingPoint}.` : '',
    'Если планы изменятся, напишите, пожалуйста, — перенесём.',
  ];
  return lines.filter(Boolean).join('\n');
}

export function setShowingOutcome(s: DataState, showingId: ID, outcome: ShowingOutcome, reason: string | undefined, now: Date): DataState {
  const sh = s.showings.find((x) => x.id === showingId);
  if (!sh) return s;
  const nowIso = now.toISOString();
  const today = localDate(now);
  const client = s.clients.find((c) => c.id === sh.clientId);
  const label = outcome === 'liked' ? 'Понравилось' : outcome === 'rejected' ? 'Не подошло' : 'Думает';
  const tasks = [...s.tasks];
  const name = client ? instrumentalName(client.name, client.gender) : 'клиентом';
  const hasOpen = (title: string) => tasks.some((t) => t.clientId === sh.clientId && (t.status === 'open' || t.status === 'suggested') && t.title === title);
  const suggest = (title: string, due: Task['due'], why: string) => {
    if (hasOpen(title)) return;
    tasks.push({ id: uuid(), title, kind: 'followup', due, status: 'suggested', origin: 'assistant_suggestion', clientId: sh.clientId, propertyId: sh.propertyId, showingId, reason: why, createdAt: nowIso });
  };
  if (outcome === 'thinking') {
    suggest(`Связаться с ${name}: узнать решение по показу`, { kind: 'exact', at: atLocal(addDays(today, 2), 11).toISOString() }, 'Клиент думает — через два дня уместно напомнить о себе.');
  } else if (outcome === 'rejected') {
    suggest(`Подобрать ${client ? firstName(client.name) : 'клиенту'} другие варианты`, { kind: 'date', date: addDays(today, 1) }, reason ? `Причина отказа: ${reason}. Учту её при подборе.` : 'Объект не подошёл.');
  } else {
    suggest(`Обсудить с собственником условия для ${client ? firstName(client.name) : 'клиента'}`, { kind: 'date', date: today }, 'Объект понравился — стоит уточнить у собственника торг и сроки.');
  }
  return {
    ...s,
    showings: s.showings.map((x) => (x.id === showingId ? { ...x, status: 'done', outcome, outcomeReason: reason || x.outcomeReason } : x)),
    tasks,
    links:
      outcome === 'rejected' && !s.links.some((l) => l.clientId === sh.clientId && l.propertyId === sh.propertyId && l.relation === 'rejected')
        ? [...s.links, { id: uuid(), clientId: sh.clientId, propertyId: sh.propertyId, relation: 'rejected', createdAt: nowIso }]
        : s.links,
    interactions: [
      ...s.interactions,
      {
        id: uuid(),
        kind: 'feedback',
        text: reason ? `${label}: «${reason}»` : label,
        sentiment: outcome === 'liked' ? 'liked' : outcome === 'rejected' ? 'disliked' : 'mixed',
        clientId: sh.clientId,
        propertyId: sh.propertyId,
        showingId,
        at: nowIso,
      },
    ],
  };
}

export function completeTask(s: DataState, id: ID, now: Date): DataState {
  const t = s.tasks.find((x) => x.id === id);
  return {
    ...s,
    tasks: s.tasks.map((x) => (x.id === id ? { ...x, status: 'done', completedAt: now.toISOString() } : x)),
    clients: s.clients.map((c) => (t && c.nextStep?.taskId === id ? { ...c, nextStep: undefined } : c)),
  };
}

export function acceptSuggestion(s: DataState, id: ID): DataState {
  return { ...s, tasks: s.tasks.map((x) => (x.id === id ? { ...x, status: 'open' } : x)) };
}

export function dismissSuggestion(s: DataState, id: ID): DataState {
  return { ...s, tasks: s.tasks.map((x) => (x.id === id ? { ...x, status: 'dismissed' } : x)) };
}

const PHONE_RE = /^[+\d][\d\s()-]{6,}$/;

/** Быстрое добавление: достаточно имени или номера телефона. */
export function quickClient(input: string, now: Date): Client {
  const v = input.trim();
  const isPhone = PHONE_RE.test(v);
  return {
    id: uuid(),
    name: isPhone ? '' : v,
    phones: isPhone ? [normalizePhone(v)] : [],
    roles: [],
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };
}

export function normalizePhone(v: string): string {
  const digits = v.replace(/\D/g, '');
  if (digits.length === 9) return `+996 ${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6)}`;
  if (digits.length === 10 && digits.startsWith('0')) return `+996 ${digits.slice(1, 4)} ${digits.slice(4, 7)} ${digits.slice(7)}`;
  if (digits.length === 12 && digits.startsWith('996')) return `+996 ${digits.slice(3, 6)} ${digits.slice(6, 9)} ${digits.slice(9)}`;
  return v.trim();
}

export function phoneDigits(v?: string): string {
  return (v ?? '').replace(/\D/g, '');
}

export function clientTitle(c: Client): string {
  return c.name || c.phones[0] || 'Без имени';
}

/** Клиенты, чьи активные запросы подходят под объект. */
export function matchingRequests(p: Property, requests: ClientRequest[], s: Pick<DataState, 'fx'>): ClientRequest[] {
  return requests.filter((r) => {
    if (r.status !== 'active') return false;
    if ((r.kind === 'buy' && p.dealType !== 'sale') || (r.kind === 'rent' && p.dealType !== 'rent')) return false;
    if (r.kind !== 'buy' && r.kind !== 'rent') return false;
    if (r.propertyTypes.length && !r.propertyTypes.includes(p.propertyType)) return false;
    if (r.rooms.length && p.rooms && !r.rooms.includes(p.rooms)) return false;
    if (r.districtIds.length && p.districtId && !r.districtIds.includes(p.districtId)) return false;
    if (r.budgetMax && p.price && p.currency) {
      const priceInReq = r.currency === p.currency ? p.price : r.currency === 'USD' ? toUsd(p.price, p.currency, s.fx) : p.price * s.fx.usdKgs;
      if (priceInReq > r.budgetMax * 1.05) return false;
    }
    return true;
  });
}

export function requestText(r: ClientRequest): string {
  const kind = { buy: 'Купить', sell: 'Продать', rent: 'Снять', rent_out: 'Сдать' }[r.kind];
  const parts = [kind];
  if (r.rooms.length) parts.push(`${r.rooms.join(' или ')}-комн.`);
  else if (r.propertyTypes.length) parts.push(r.propertyTypes.join(', '));
  if (r.districtIds.length) parts.push(r.districtIds.map(districtName).join(', '));
  const budget = [r.budgetMin ? `от ${formatMoney(r.budgetMin, r.currency)}` : '', r.budgetMax ? `до ${formatMoney(r.budgetMax, r.currency)}` : '']
    .filter(Boolean)
    .join(' ');
  if (budget) parts.push(budget);
  return parts.join(' · ');
}

export interface TodayView {
  overdue: Task[];
  calls: Task[];
  todayTasks: Task[];
  suggestions: Task[];
  nextShowing?: Showing;
  todayShowings: Showing[];
  pendingOutcome: Showing[];
}

/** Что показать на экране «Сегодня»: сначала то, что требует действия. */
export function todayView(s: DataState, now: Date): TodayView {
  const today = localDate(now);
  const open = s.tasks.filter((t) => t.status === 'open');
  const overdue = open.filter((t) => {
    const dl = dueDeadline(t.due);
    return dl && dl.getTime() < now.getTime();
  });
  const isToday = (t: Task) => {
    const st = dueStart(t.due);
    return st && localDate(st) === today && !overdue.includes(t);
  };
  const calls = open.filter((t) => t.kind === 'call' && isToday(t));
  const todayTasks = open.filter((t) => t.kind !== 'call' && isToday(t));
  const sortByDue = (a: Task, b: Task) => (dueStart(a.due)?.getTime() ?? 0) - (dueStart(b.due)?.getTime() ?? 0);
  const planned = s.showings.filter((x) => x.status === 'planned').sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const nextShowing = planned.find((x) => new Date(x.endsAt).getTime() >= now.getTime());
  const pendingOutcome = planned.filter((x) => new Date(x.endsAt).getTime() < now.getTime());
  return {
    overdue: overdue.sort(sortByDue),
    calls: calls.sort(sortByDue),
    todayTasks: todayTasks.sort(sortByDue),
    suggestions: s.tasks.filter((t) => t.status === 'suggested').sort(sortByDue),
    nextShowing,
    todayShowings: planned.filter((x) => localDate(x.startsAt) === today),
    pendingOutcome,
  };
}
