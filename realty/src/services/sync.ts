// Синхронизация с Supabase по кнопке в настройках.
// «Отправить на сервер» — сервер становится копией реальных данных этого телефона.
// «Загрузить с сервера» — реальные данные телефона заменяются данными с сервера.
// Все запросы идут от имени вошедшего агента и ограничены RLS.
import { fromRow, planPush, SYNC_TABLES, type SyncKey } from '@/domain/sync';
import type { DataState } from '@/domain/state';
import { useStore } from '@/store/store';
import { currentUserId, supabase } from './server';
import { COLUMNS } from './syncColumns';

export interface SyncReport {
  sent: number;
  deleted: number;
  skipped: { key: SyncKey; id: string; reason: string }[];
}

const BATCH = 500;

export async function pushToServer(): Promise<SyncReport> {
  const sb = supabase();
  const uid = await currentUserId();
  if (!sb || !uid) throw new Error('Войдите в аккаунт в настройках');
  const plan = planPush(useStore.getState(), uid, COLUMNS);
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

export async function pullFromServer(): Promise<number> {
  const sb = supabase();
  const uid = await currentUserId();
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
  useStore.getState().update((s) => {
    const next = { ...s } as DataState;
    for (const t of SYNC_TABLES) {
      const demo = (s[t.key] as unknown as { isDemo?: boolean }[]).filter((r) => r.isDemo);
      (next as unknown as Record<string, unknown[]>)[t.key] = [...demo, ...(loaded[t.key] ?? [])];
    }
    return next;
  });
  return total;
}
