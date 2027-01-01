// Наведение порядка в данных телефона.
// - pruneDangling: записи с обязательной ссылкой на несуществующую запись удаляются
//   (показ без клиента, документ без сделки), необязательные ссылки обнуляются.
// - removeLegacyDemo: раньше при первом запуске загружались демонстрационные клиенты и объекты.
//   В рабочей программе их нет: у тех, у кого они остались, они удаляются вместе с «демо-курсом»
//   и демо-именем агента. Реальные записи агента не трогаются.
import { SYNC_TABLES, type SyncKey } from './sync';
import { NO_RATE, withoutDemo, type DataState } from './state';

type Rec = { id: string } & Record<string, unknown>;

export function pruneDangling(s: DataState): { state: DataState; removed: number } {
  const next = { ...s } as DataState;
  const ids = new Map<SyncKey, Set<string>>();
  let removed = 0;
  for (const t of SYNC_TABLES) {
    const kept: Rec[] = [];
    for (const r of next[t.key] as unknown as Rec[]) {
      let drop = false;
      let fixed: Rec | null = null;
      for (const ref of t.refs ?? []) {
        const v = r[ref.field];
        if (typeof v !== 'string' || !v || ids.get(ref.to)?.has(v)) continue;
        if (ref.required) {
          drop = true;
          break;
        }
        fixed = { ...(fixed ?? r), [ref.field]: undefined };
      }
      if (drop) removed++;
      else kept.push(fixed ?? r);
    }
    ids.set(t.key, new Set(kept.map((r) => r.id)));
    (next as unknown as Record<string, unknown[]>)[t.key] = kept;
  }
  return { state: next, removed };
}

const OLD_DEFAULT_WATERMARK = 'Агент · +996 555 00 00 00';

export function removeLegacyDemo(s: DataState): { state: DataState; removed: number } {
  const count = (x: DataState) => SYNC_TABLES.reduce((n, t) => n + (x[t.key] as unknown[]).length, 0);
  const before = count(s);
  const { state } = pruneDangling(withoutDemo(s));
  const demoName = /\(демо\)/i.test(s.settings.agentName) || s.settings.agentName === 'Агент';
  const settings = {
    ...s.settings,
    agentName: demoName ? '' : s.settings.agentName,
    watermark: s.settings.watermark === OLD_DEFAULT_WATERMARK ? '' : s.settings.watermark,
    onboarded: s.settings.onboarded ?? !demoName,
  };
  const fx = /демо/i.test(s.fx.source) ? NO_RATE : s.fx;
  return { state: { ...state, settings, fx }, removed: before - count(state) };
}
