// Держит запланированные напоминания в соответствии с данными: после любого изменения
// задач, показов, публикаций или настроек (и раз в час) план пересчитывается, и если он
// изменился — передаётся планировщику ОС. Нажатие на уведомление открывает нужный экран.
import { router, type Href } from 'expo-router';
import { useEffect } from 'react';
import { create } from 'zustand';
import { useShallow } from 'zustand/react/shallow';
import { planReminders, planSignature, type PlannedReminder } from '@/domain/reminders';
import { applyReminders, subscribeReminderTaps } from '@/services/reminders';
import { getData, useStore } from '@/store/store';
import { useNow } from '@/ui/hooks';

export const useReminderStatus = create<{ plan: PlannedReminder[]; scheduled: number; signature: string }>(() => ({ plan: [], scheduled: 0, signature: '' }));

/** Пересчитать и применить план сейчас (например, сразу после выдачи разрешения). */
export async function syncReminders(force = false): Promise<void> {
  const plan = planReminders(getData(), new Date());
  const signature = planSignature(plan);
  if (!force && signature === useReminderStatus.getState().signature) return;
  useReminderStatus.setState({ plan, signature });
  const scheduled = await applyReminders(plan);
  useReminderStatus.setState({ scheduled });
}

export function ReminderHost() {
  const deps = useStore(useShallow((s) => [s.tasks, s.showings, s.listings, s.snapshots, s.clients, s.properties, s.settings]));
  const hour = useNow(60 * 60_000);

  useEffect(() => subscribeReminderTaps((url) => router.push(url as Href)), []);

  useEffect(() => {
    const id = setTimeout(() => {
      syncReminders().catch((e) => console.warn('Напоминания не обновлены', e));
    }, 800);
    return () => clearTimeout(id);
  }, [deps, hour]);

  return null;
}
