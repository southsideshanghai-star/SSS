// Разбор заметки на сервере (функция parse-note, Claude). Возвращает ту же структуру, что и разбор
// на телефоне; если сервер не подключён или недоступен — null, и вызывающий разбирает локально.
import { districtsOfCity } from '@/domain/geo';
import { propertyLabel, type ParseResult } from '@/domain/nlp/parse';
import type { DataState } from '@/domain/state';
import { callFunction, isServerConfigured } from './server';

export async function parseOnServer(transcript: string, s: DataState, now: Date): Promise<ParseResult | null> {
  if (!isServerConfigured()) return null;
  try {
    const r = await callFunction<ParseResult>('parse-note', {
      transcript,
      now: now.toISOString(),
      context: {
        clients: s.clients.map((c) => ({ id: c.id, name: c.name, gender: c.gender })),
        properties: s.properties.map((p) => ({ id: p.id, label: propertyLabel(p), districtId: p.districtId, rooms: p.rooms, price: p.price, currency: p.currency })),
        openShowings: s.showings.filter((x) => x.status === 'planned').map((x) => ({ id: x.id, clientId: x.clientId, propertyId: x.propertyId, startsAt: x.startsAt })),
        openTasks: s.tasks.filter((t) => t.status === 'open').map((t) => ({ id: t.id, title: t.title, clientId: t.clientId })),
        districts: districtsOfCity(s.settings.cityId).map((d) => ({ id: d.id, name: d.name })),
      },
    });
    return r?.facts ? r : null;
  } catch {
    return null;
  }
}
