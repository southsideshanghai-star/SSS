// Напоминания в браузере: пока страница открыта. Если браузер разрешил уведомления —
// системное уведомление, иначе — сообщение внизу экрана. Фоновых уведомлений
// при закрытой странице веб-версия не даёт (для этого нужен push с сервера).
import type { PlannedReminder } from '@/domain/reminders';
import { toast } from '@/ui/toast';

export type ReminderPermission = 'granted' | 'denied' | 'undetermined' | 'unsupported';

const DAY = 86_400_000;
let timers: ReturnType<typeof setTimeout>[] = [];
let openHandler: ((url: string) => void) | null = null;

function api(): typeof Notification | null {
  try {
    return typeof window !== 'undefined' && 'Notification' in window ? window.Notification : null;
  } catch {
    return null;
  }
}

export async function reminderPermission(): Promise<ReminderPermission> {
  const N = api();
  if (!N) return 'unsupported';
  return N.permission === 'granted' ? 'granted' : N.permission === 'denied' ? 'denied' : 'undetermined';
}

/** В браузере напоминание работает и без разрешения (сообщением на странице), поэтому всегда true. */
export async function requestReminderPermission(): Promise<boolean> {
  const N = api();
  if (N && N.permission === 'default') {
    try {
      await N.requestPermission();
    } catch {
      // встроенное окно может запрещать запрос — останутся сообщения на странице
    }
  }
  return true;
}

function fire(r: PlannedReminder) {
  const N = api();
  if (N && N.permission === 'granted') {
    try {
      const n = new N(r.title, { body: r.body, tag: r.key });
      n.onclick = () => {
        window.focus();
        openHandler?.(r.url);
        n.close();
      };
      return;
    } catch {
      // некоторые браузеры (Android Chrome) не создают уведомления без service worker
    }
  }
  toast(`🔔 ${r.title}. ${r.body}`);
}

export async function applyReminders(list: PlannedReminder[]): Promise<number> {
  timers.forEach(clearTimeout);
  timers = [];
  const now = Date.now();
  for (const r of list) {
    const delay = r.at.getTime() - now;
    if (delay <= 0 || delay > DAY) continue;
    timers.push(setTimeout(() => fire(r), delay));
  }
  return timers.length;
}

export function subscribeReminderTaps(onOpen: (url: string) => void): () => void {
  openHandler = onOpen;
  return () => {
    if (openHandler === onOpen) openHandler = null;
  };
}

export const deniedNote = 'Браузер не разрешил системные уведомления — напоминание появится сообщением на странице, пока она открыта.';

export const remindersNote = 'В браузере напоминания приходят, только пока страница открыта (на ближайшие сутки).';
