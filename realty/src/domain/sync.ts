// Преобразование данных телефона в строки таблиц Supabase и обратно.
// • Отправляются только реальные записи: демо-данные остаются на телефоне.
// • Ссылка реальной записи на демо-запись обнуляется, а если ссылка обязательна
//   (например, показ демо-объекта) — запись не отправляется и попадает в отчёт.
// • Поля переводятся из camelCase в snake_case; незаполненные поля отправляются как null,
//   чтобы очистка поля на телефоне очищала его и на сервере.
import type { DataState } from './state';

export type SyncKey = Exclude<keyof DataState, 'fx' | 'settings'>;

/** Порядок важен: сначала родители, затем записи, которые на них ссылаются. */
export const SYNC_TABLES: { key: SyncKey; table: string; refs?: { field: string; to: SyncKey; required?: boolean }[] }[] = [
  { key: 'clients', table: 'clients' },
  { key: 'developers', table: 'developers' },
  { key: 'complexes', table: 'complexes', refs: [{ field: 'developerId', to: 'developers', required: true }] },
  { key: 'properties', table: 'properties', refs: [{ field: 'complexId', to: 'complexes' }, { field: 'ownerClientId', to: 'clients' }] },
  { key: 'requests', table: 'client_requests', refs: [{ field: 'clientId', to: 'clients', required: true }, { field: 'propertyId', to: 'properties' }] },
  { key: 'links', table: 'property_links', refs: [{ field: 'clientId', to: 'clients', required: true }, { field: 'propertyId', to: 'properties', required: true }] },
  { key: 'listings', table: 'listings', refs: [{ field: 'propertyId', to: 'properties', required: true }] },
  { key: 'snapshots', table: 'listing_snapshots', refs: [{ field: 'listingId', to: 'listings', required: true }] },
  { key: 'market', table: 'market_listings' },
  { key: 'closedDeals', table: 'closed_deals' },
  { key: 'showings', table: 'showings', refs: [{ field: 'clientId', to: 'clients', required: true }, { field: 'propertyId', to: 'properties', required: true }] },
  { key: 'deals', table: 'deals', refs: [{ field: 'propertyId', to: 'properties', required: true }, { field: 'buyerClientId', to: 'clients' }, { field: 'sellerClientId', to: 'clients' }] },
  { key: 'documents', table: 'deal_documents', refs: [{ field: 'dealId', to: 'deals', required: true }] },
  { key: 'voiceNotes', table: 'voice_notes' },
  {
    key: 'interactions',
    table: 'interactions',
    refs: [{ field: 'clientId', to: 'clients' }, { field: 'propertyId', to: 'properties' }, { field: 'showingId', to: 'showings' }, { field: 'sourceNoteId', to: 'voiceNotes' }],
  },
  { key: 'tasks', table: 'tasks', refs: [{ field: 'clientId', to: 'clients' }, { field: 'propertyId', to: 'properties' }, { field: 'showingId', to: 'showings' }, { field: 'dealId', to: 'deals' }] },
  { key: 'drafts', table: 'message_drafts' },
];

export const snake = (k: string) => k.replace(/[A-Z]/g, (m) => `_${m.toLowerCase()}`);
export const camel = (k: string) => k.replace(/_([a-z])/g, (_m, c: string) => c.toUpperCase());

type Rec = { id: string; isDemo?: boolean } & Record<string, unknown>;

export interface PushPlan {
  rows: { table: string; key: SyncKey; rows: Record<string, unknown>[] }[];
  skipped: { key: SyncKey; id: string; reason: string }[];
}

export function planPush(s: DataState, ownerId: string, columns: Record<string, readonly string[]>): PushPlan {
  const sent = new Map<SyncKey, Set<string>>();
  const out: PushPlan = { rows: [], skipped: [] };
  for (const t of SYNC_TABLES) {
    const cols = columns[t.table];
    const ids = new Set<string>();
    const rows: Record<string, unknown>[] = [];
    for (const raw of s[t.key] as unknown as Rec[]) {
      if (raw.isDemo) continue;
      const rec: Rec = { ...raw };
      let skip = '';
      for (const r of t.refs ?? []) {
        const v = rec[r.field] as string | undefined;
        if (v && !sent.get(r.to)?.has(v)) {
          if (r.required) {
            skip = `ссылается на демо-запись или удалённую запись (${r.field})`;
            break;
          }
          rec[r.field] = undefined;
        }
      }
      if (skip) {
        out.skipped.push({ key: t.key, id: rec.id, reason: skip });
        continue;
      }
      const row: Record<string, unknown> = { owner_id: ownerId };
      for (const c of cols) {
        if (c === 'owner_id') continue;
        const v = rec[camel(c)];
        row[c] = v === undefined ? (c === 'is_demo' ? false : null) : v;
      }
      ids.add(rec.id);
      rows.push(row);
    }
    sent.set(t.key, ids);
    out.rows.push({ table: t.table, key: t.key, rows });
  }
  return out;
}

const TS = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

/** Строка таблицы → запись приложения: snake_case → camelCase, null → поле отсутствует. */
export function fromRow(row: Record<string, unknown>): Record<string, unknown> {
  const rec: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    if (k === 'owner_id' || k === 'lat' || k === 'lng' || v === null) continue;
    if (k === 'is_demo' && v === false) continue;
    rec[camel(k)] = typeof v === 'string' && TS.test(v) && !/^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(v).toISOString() : v;
  }
  return rec;
}
