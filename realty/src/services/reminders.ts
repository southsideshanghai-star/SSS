// Локальные уведомления iOS / Android (expo-notifications). Работают без сервера и без сети,
// в том числе в Expo Go: там недоступны только push-уведомления с сервера.
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';
import type { PlannedReminder } from '@/domain/reminders';

const CHANNEL = 'reminders';
let initialized = false;

export type ReminderPermission = 'granted' | 'denied' | 'undetermined' | 'unsupported';

async function init(): Promise<void> {
  if (initialized) return;
  initialized = true;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
  });
  // на Android 13+ канал нужен до запроса разрешения, иначе системный запрос не появится
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL, {
      name: 'Напоминания: задачи, показы, отчёт',
      importance: AndroidImportance.HIGH,
    });
  }
}

export async function reminderPermission(): Promise<ReminderPermission> {
  await init();
  const p = await Notifications.getPermissionsAsync();
  return p.granted ? 'granted' : p.canAskAgain ? 'undetermined' : 'denied';
}

export async function requestReminderPermission(): Promise<boolean> {
  await init();
  const cur = await Notifications.getPermissionsAsync();
  if (cur.granted) return true;
  if (!cur.canAskAgain) return false;
  const r = await Notifications.requestPermissionsAsync();
  return r.granted;
}

/** Заменяет все запланированные напоминания приложения новым списком. Возвращает число запланированных. */
export async function applyReminders(list: PlannedReminder[]): Promise<number> {
  await init();
  await Notifications.cancelAllScheduledNotificationsAsync();
  if (!list.length) return 0;
  if (!(await Notifications.getPermissionsAsync()).granted) return 0;
  let n = 0;
  for (const r of list) {
    try {
      await Notifications.scheduleNotificationAsync({
        identifier: r.key,
        content: { title: r.title, body: r.body, data: { url: r.url, key: r.key } },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: r.at, channelId: CHANNEL },
      });
      n++;
    } catch (e) {
      console.warn('Напоминание не запланировано', r.key, e);
    }
  }
  return n;
}

/** Подписка на нажатие по уведомлению; вызывает onOpen(url). Учитывает и нажатие, которым приложение было запущено. */
export function subscribeReminderTaps(onOpen: (url: string) => void): () => void {
  const seen = new Set<string>();
  const handle = (resp: Notifications.NotificationResponse | null) => {
    if (!resp) return;
    const id = resp.notification.request.identifier + resp.notification.date;
    if (seen.has(id)) return;
    seen.add(id);
    const url = resp.notification.request.content.data?.url;
    if (typeof url === 'string') onOpen(url);
  };
  handle(Notifications.getLastNotificationResponse());
  const sub = Notifications.addNotificationResponseReceivedListener(handle);
  return () => sub.remove();
}

export const deniedNote = 'Уведомления для приложения запрещены в настройках телефона — без этого напоминания не придут.';

export const remindersNote = 'Напоминания планируются на телефоне и приходят без сети, даже когда приложение закрыто.';
