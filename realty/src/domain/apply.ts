// Применение подтверждённого разбора голосовой заметки к данным.
// Чистая функция: принимает состояние и возвращает новое — удобно тестировать.

import type { ClientRequest, Interaction, PropertyLink, Showing, Task, VoiceNote } from './types';
import type { DataState } from './state';
import type { ParseResult } from './nlp/parse';
import { propertyLabel, resolvedId } from './nlp/parse';
import { uuid } from './id';
import { dueText, localDate } from './time';
import { formatMoney } from './money';

export interface ApplyOutcome {
  state: DataState;
  noteId: string;
  summary: string[];
  createdTaskIds: string[];
}

export function applyParse(
  s: DataState,
  result: ParseResult,
  now: Date,
  kind: VoiceNote['kind'] = 'dictation',
  extra: Partial<VoiceNote> = {},
): ApplyOutcome {
  const nowIso = now.toISOString();
  const today = localDate(now);
  const noteId = uuid();
  const summary: string[] = [];
  const createdTaskIds: string[] = [];
  let clients = [...s.clients];
  let requests = [...s.requests];
  let properties = [...s.properties];
  let showings = [...s.showings];
  const tasks: Task[] = [...s.tasks];
  const interactions: Interaction[] = [...s.interactions];
  const links: PropertyLink[] = [...s.links];

  const note: VoiceNote = {
    id: noteId,
    kind,
    transcript: result.transcript,
    parsed: result,
    createdAt: nowIso,
    ...extra,
  };

  const addInteraction = (p: Omit<Interaction, 'id' | 'at' | 'sourceNoteId'>) =>
    interactions.push({ id: uuid(), at: nowIso, sourceNoteId: noteId, ...p });
  const touchClient = (id?: string) => {
    if (!id) return;
    clients = clients.map((c) => (c.id === id ? { ...c, updatedAt: nowIso } : c));
  };
  const clientName = (id?: string) => clients.find((c) => c.id === id)?.name ?? '';

  // Сначала показы — чтобы отзыв мог сослаться на показ
  const showingByPair = new Map<string, Showing>();
  for (const f of result.facts) {
    if (!f.accepted || f.kind !== 'showing') continue;
    const clientId = resolvedId(result, f.clientKey);
    const propertyId = resolvedId(result, f.propertyKey);
    if (!clientId) continue;
    const existing = showings.find(
      (x) => x.clientId === clientId && (!propertyId || x.propertyId === propertyId) && x.status === 'planned' && localDate(x.startsAt) === f.date,
    );
    let showing: Showing;
    if (existing) {
      // показ прошёл раньше запланированного — фиксируем фактическое время
      const early = new Date(existing.startsAt).getTime() > now.getTime();
      showing = early
        ? { ...existing, status: 'done', startsAt: new Date(now.getTime() - 40 * 60_000).toISOString(), endsAt: nowIso }
        : { ...existing, status: 'done' };
      showings = showings.map((x) => (x.id === existing.id ? showing : x));
    } else if (propertyId) {
      const start = new Date(now.getTime() - 40 * 60_000);
      showing = {
        id: uuid(),
        clientId,
        propertyId,
        startsAt: start.toISOString(),
        endsAt: nowIso,
        status: 'done',
        createdAt: nowIso,
      };
      showings.push(showing);
    } else {
      addInteraction({ kind: 'showing', text: 'Показ (объект не выбран)', clientId });
      continue;
    }
    showingByPair.set(`${clientId}|${showing.propertyId}`, showing);
    const p = properties.find((x) => x.id === showing.propertyId);
    addInteraction({ kind: 'showing', text: `Показ: ${p ? propertyLabel(p) : 'объект'}`, clientId, propertyId: showing.propertyId, showingId: showing.id });
    if (!links.some((l) => l.clientId === clientId && l.propertyId === showing.propertyId && l.relation === 'shown')) {
      links.push({ id: uuid(), clientId, propertyId: showing.propertyId, relation: 'shown', createdAt: nowIso });
    }
    touchClient(clientId);
    summary.push(`Показ: ${clientName(clientId)} — ${p ? propertyLabel(p) : ''}`);
  }

  for (const f of result.facts) {
    if (!f.accepted) {
      // Непринятое предложение ассистента остаётся в списке предложений
      if (f.kind === 'suggestion') {
        const clientId = resolvedId(result, f.clientKey);
        const t: Task = {
          id: uuid(),
          title: f.title,
          kind: 'followup',
          due: f.due,
          status: 'suggested',
          origin: 'assistant_suggestion',
          clientId,
          sourceNoteId: noteId,
          reason: f.reason,
          createdAt: nowIso,
        };
        tasks.push(t);
      }
      continue;
    }
    const clientId = resolvedId(result, f.clientKey);
    const propertyId = resolvedId(result, f.propertyKey);
    switch (f.kind) {
      case 'showing':
        break;
      case 'feedback': {
        const label = f.sentiment === 'liked' ? 'Понравилось' : f.sentiment === 'disliked' ? 'Не подошло' : 'Понравилось, но есть замечания';
        const text = f.reasons.length ? `${label}: ${f.reasons.map((r) => `«${r}»`).join(', ')}` : label;
        addInteraction({ kind: 'feedback', text, sentiment: f.sentiment, clientId, propertyId });
        const sh = clientId && propertyId ? showingByPair.get(`${clientId}|${propertyId}`) : undefined;
        if (sh) {
          const outcome = f.sentiment === 'liked' ? 'liked' : f.sentiment === 'disliked' ? 'rejected' : 'thinking';
          showings = showings.map((x) => (x.id === sh.id ? { ...x, outcome, outcomeReason: f.reasons.join('; ') || undefined } : x));
        }
        if (f.sentiment === 'disliked' && clientId && propertyId && !links.some((l) => l.clientId === clientId && l.propertyId === propertyId && l.relation === 'rejected')) {
          links.push({ id: uuid(), clientId, propertyId, relation: 'rejected', createdAt: nowIso });
        }
        touchClient(clientId);
        summary.push(`Отзыв ${clientName(clientId)}: ${text}`);
        break;
      }
      case 'budget': {
        if (!clientId) break;
        const kind: ClientRequest['kind'] = f.requestKind;
        const existing = requests.find((r) => r.clientId === clientId && r.kind === kind && r.status === 'active');
        if (existing) {
          requests = requests.map((r) =>
            r.id === existing.id
              ? { ...r, budgetMax: f.max ?? r.budgetMax, budgetMin: f.min ?? r.budgetMin, currency: f.currency, updatedAt: nowIso }
              : r,
          );
        } else {
          requests.push({
            id: uuid(),
            clientId,
            kind,
            propertyTypes: ['квартира'],
            rooms: [],
            budgetMax: f.max,
            budgetMin: f.min,
            currency: f.currency,
            districtIds: [],
            status: 'active',
            updatedAt: nowIso,
          });
        }
        const txt = [f.min ? `от ${formatMoney(f.min, f.currency)}` : '', f.max ? `до ${formatMoney(f.max, f.currency)}` : ''].filter(Boolean).join(' ');
        addInteraction({ kind: 'system', text: `Бюджет запроса: ${txt}`, clientId });
        touchClient(clientId);
        summary.push(`Бюджет ${clientName(clientId)}: ${txt}`);
        break;
      }
      case 'request_prefs': {
        if (!clientId) break;
        const existing = requests.find((r) => r.clientId === clientId && r.kind === f.requestKind && r.status === 'active');
        if (existing) {
          requests = requests.map((r) =>
            r.id === existing.id
              ? {
                  ...r,
                  rooms: f.rooms ? Array.from(new Set([...r.rooms, ...f.rooms])) : r.rooms,
                  districtIds: f.districtIds ? Array.from(new Set([...r.districtIds, ...f.districtIds])) : r.districtIds,
                  updatedAt: nowIso,
                }
              : r,
          );
        } else {
          requests.push({
            id: uuid(),
            clientId,
            kind: f.requestKind,
            propertyTypes: ['квартира'],
            rooms: f.rooms ?? [],
            currency: f.requestKind === 'rent' ? 'KGS' : 'USD',
            districtIds: f.districtIds ?? [],
            status: 'active',
            updatedAt: nowIso,
          });
        }
        summary.push(`Запрос ${clientName(clientId)} уточнён`);
        break;
      }
      case 'property_price': {
        if (!propertyId) break;
        if (f.updatePrice) {
          properties = properties.map((p) => (p.id === propertyId ? { ...p, price: f.amount, currency: f.currency, updatedAt: nowIso } : p));
          summary.push(`Цена объекта: ${formatMoney(f.amount, f.currency)}`);
        }
        addInteraction({ kind: 'note', text: `Названа цена ${formatMoney(f.amount, f.currency)}`, propertyId, clientId });
        break;
      }
      case 'task': {
        if (f.duplicateOfId) {
          summary.push(`Похожая задача уже есть — создана ещё одна: «${f.title}»`);
        }
        const t: Task = {
          id: uuid(),
          title: f.title,
          kind: f.taskKind,
          due: f.due,
          status: 'open',
          origin: 'agent_promise',
          clientId,
          propertyId,
          sourceNoteId: noteId,
          createdAt: nowIso,
        };
        tasks.push(t);
        createdTaskIds.push(t.id);
        if (f.setsNextStep && clientId) {
          clients = clients.map((c) =>
            c.id === clientId ? { ...c, nextStep: { text: `${t.title} — ${dueText(t.due, today)}`, taskId: t.id }, updatedAt: nowIso } : c,
          );
        }
        summary.push(`Задача: ${t.title} (${dueText(t.due, today)})`);
        break;
      }
      case 'suggestion': {
        const t: Task = {
          id: uuid(),
          title: f.title,
          kind: 'followup',
          due: f.due,
          status: 'open',
          origin: 'assistant_suggestion',
          clientId,
          sourceNoteId: noteId,
          reason: f.reason,
          createdAt: nowIso,
        };
        tasks.push(t);
        createdTaskIds.push(t.id);
        summary.push(`Принято предложение: ${t.title}`);
        break;
      }
      case 'note': {
        addInteraction({ kind: 'voice', text: f.text, clientId, propertyId });
        touchClient(clientId);
        summary.push('Заметка сохранена');
        break;
      }
    }
  }

  return {
    state: { ...s, clients, requests, properties, showings, tasks, interactions, links, voiceNotes: [note, ...s.voiceNotes] },
    noteId,
    summary,
    createdTaskIds,
  };
}
