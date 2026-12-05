// Синхронизация с Supabase по кнопке в настройках.
// «Отправить на сервер» — сервер становится копией реальных данных этого телефона.
// «Загрузить с сервера» — реальные данные телефона заменяются данными с сервера.
// Все запросы идут от имени вошедшего агента и ограничены RLS.
import { fromRow, planPush, SYNC_TABLES, type SyncKey } from '@/domain/sync';
import { photoContentType, preparePropertyPhotos, restoreLocalPhotos } from '@/domain/photoSync';
import type { DataState } from '@/domain/state';
import type { Property } from '@/domain/types';
import { useStore } from '@/store/store';
import { readLocalPhoto } from './photoStore';
import { supabase } from './server';
import { COLUMNS } from './syncColumns';

export interface SyncReport {
  sent: number;
  deleted: number;
  skipped: { key: SyncKey; id: string; reason: string }[];
}

const BATCH = 500;

let syncing = false;

async function runSync<T>(operation: () => Promise<T>): Promise<T> {
  if (syncing) throw new Error('Синхронизация уже выполняется');
  syncing = true;
  try {
    return await operation();
  } finally {
    syncing = false;
  }
}

export function pushToServer(): Promise<SyncReport> {
  return runSync(push);
}

export function pullFromServer(): Promise<number> {
  return runSync(pull);
}

async function push(): Promise<SyncReport> {
  const sb = supabase();
  const uid = (await sb?.auth.getSession())?.data.session?.user.id;
  if (!sb || !uid) throw new Error('Войдите в аккаунт в настройках');
  const snapshot = useStore.getState();
  // Resolve all photos before changing any database rows or removing records.
  const properties = await preparePropertyPhotos(snapshot.properties, uid, async (path, uri) => {
    const body = await readLocalPhoto(uri);
    if (body.byteLength > 20 * 1024 * 1024) throw new Error('Фото превышает 20 МБ');
    const contentType = photoContentType(new Uint8Array(body));
    const { error } = await sb.storage.from('photos').upload(path, body, { contentType, upsert: true });
    if (error) throw error;
  });
  const plan = planPush({ ...snapshot, properties }, uid, COLUMNS);
  let sent = 0;
  for (const t of plan.rows) {
    for (let i = 0; i < t.rows.length; i += BATCH) {
      const { error } = await sb.from(t.table).upsert(t.rows.slice(i, i + BATCH), { onConflict: 'owner_id,id' });
      if (error) throw new Error(`${t.table}: ${error.message}`);
      sent += Math.min(BATCH, t.rows.length - i);
    }
  }
  // удалённое на телефоне удаляем и на сервере (в обратном порядке: сначала зависимые)
  let deleted = 0;
  for (const t of [...plan.rows].reverse()) {
    const { data, error } = await sb.from(t.table).select('id').eq('owner_id', uid);
    if (error) throw new Error(`${t.table}: ${error.message}`);
    const keep = new Set(t.rows.map((r) => r.id as string));
    const gone = (data ?? []).map((r) => r.id as string).filter((id) => !keep.has(id));
    for (let i = 0; i < gone.length; i += BATCH) {
      const { error: e2 } = await sb.from(t.table).delete().eq('owner_id', uid).in('id', gone.slice(i, i + BATCH));
      if (e2) throw new Error(`${t.table}: ${e2.message}`);
    }
    deleted += gone.length;
  }
  return { sent, deleted, skipped: plan.skipped };
}

async function pull(): Promise<number> {
  const sb = supabase();
  const uid = (await sb?.auth.getSession())?.data.session?.user.id;
  if (!sb || !uid) throw new Error('Войдите в аккаунт в настройках');
  const loaded: Partial<Record<SyncKey, Record<string, unknown>[]>> = {};
  let total = 0;
  for (const t of SYNC_TABLES) {
    const rows: Record<string, unknown>[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await sb.from(t.table).select('*').eq('owner_id', uid).range(from, from + 999);
      if (error) throw new Error(`${t.table}: ${error.message}`);
      rows.push(...(data ?? []).map(fromRow));
      if (!data || data.length < 1000) break;
    }
    loaded[t.key] = rows;
    total += rows.length;
  }
  const activeUser = (await sb.auth.getSession()).data.session?.user.id;
  if (activeUser !== uid || sb !== supabase()) throw new Error('Аккаунт или сервер изменился во время синхронизации');
  useStore.getState().update((s) => {
    const next = { ...s } as DataState;
    for (const t of SYNC_TABLES) {
      if (t.key === 'properties') continue;
      const demo = (s[t.key] as unknown as { isDemo?: boolean }[]).filter((r) => r.isDemo);
      (next as unknown as Record<string, unknown[]>)[t.key] = [...demo, ...(loaded[t.key] ?? [])];
    }
    const local = new Map(s.properties.map((property) => [property.id, property]));
    const remote = (loaded.properties ?? []) as unknown as Property[];
    next.properties = [
      ...s.properties.filter((property) => property.isDemo),
      ...remote.filter((property) => !property.isDemo).map((property) => restoreLocalPhotos(property, local.get(property.id), uid)),
    ];
    return next;
  });
  return total;
}
