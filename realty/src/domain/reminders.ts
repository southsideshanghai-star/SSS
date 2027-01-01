// План локальных напоминаний: что и когда показать уведомлением на телефоне.
// Чистая функция от данных и текущего времени — планировщик ОС получает готовый список.
//
// Правила:
// - задача с точным временем («в три») — в это время;
// - задача с окном («после трёх») — в начале окна, в тексте — до какого времени;
// - задача на день без времени — утром этого дня (DATE_TASK_HOUR);
// - показ — заранее, за showingLeadMin минут; если подтверждение клиенту не отправлено — так и сказано;
// - отчёт по публикациям — каждый день в reportTime; на сегодня текст зависит от того, загружены ли замеры;
// - прошедшие и демо-записи не напоминают: демо отделены от реальной работы агента.
import { clientTitle } from './ops';
import { propertyLabel } from './nlp/parse';
import type { DataState } from './state';
import { addDays, atLocal, hhmm, localDate } from './time';
import type { ReminderSettings, Task } from './types';

export interface PlannedReminder {
  key: string; // task:<id> | showing:<id> | report:<дата>
  at: Date;
  title: string;
  body: string;
  url: string; // экран, который открывается по нажатию
}

export const DEFAULT_REMINDERS: ReminderSettings = { enabled: false, tasks: true, showings: true, report: true, showingLeadMin: 60 };

export const DATE_TASK_HOUR = 9;
export const HORIZON_DAYS = 7;
/** iOS хранит не больше 64 запланированных уведомлений приложения; оставляем запас. */
export const MAX_REMINDERS = 60;

function leadText(min: number): string {
  if (min === 60) return 'через час';
  if (min === 120) return 'через 2 часа';
  return `через ${min} мин`;
}

function parseHhmm(v: string): { hh: number; mm: number } | null {
  const m = /^(\d{1,2})[:.](\d{2})$/.exec(v.trim());
  if (!m) return null;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  return hh < 24 && mm < 60 ? { hh, mm } : null;
}

function taskMoment(t: Task): { at: Date; when: string } | null {
  switch (t.due.kind) {
    case 'exact':
      return { at: new Date(t.due.at), when: `В ${hhmm(t.due.at)}` };
    case 'window':
      return { at: new Date(t.due.start), when: `После ${hhmm(t.due.start)}, до ${hhmm(t.due.end)}` };
    case 'date':
      return { at: atLocal(t.due.date, DATE_TASK_HOUR), when: 'Сегодня, без точного времени' };
    default:
      return null;
  }
}

export function planReminders(s: DataState, now: Date, opt: ReminderSettings = s.settings.reminders ?? DEFAULT_REMINDERS): PlannedReminder[] {
  if (!opt.enabled) return [];
  const until = now.getTime() + HORIZON_DAYS * 86_400_000;
  const inRange = (d: Date) => d.getTime() > now.getTime() && d.getTime() <= until;
  const out: PlannedReminder[] = [];

  if (opt.tasks) {
    for (const t of s.tasks) {
      if (t.status !== 'open' || t.isDemo) continue;
      const m = taskMoment(t);
      if (!m || !inRange(m.at)) continue;
      const client = s.clients.find((c) => c.id === t.clientId);
      out.push({
        key: `task:${t.id}`,
        at: m.at,
        title: t.title,
        body: [m.when, client ? clientTitle(client) : undefined].filter(Boolean).join(' · '),
        url: t.clientId ? `/client/${t.clientId}` : '/tasks',
      });
    }
  }

  if (opt.showings) {
    for (const sh of s.showings) {
      if (sh.status !== 'planned' || sh.isDemo) continue;
      const at = new Date(new Date(sh.startsAt).getTime() - opt.showingLeadMin * 60_000);
      if (!inRange(at)) continue;
      const client = s.clients.find((c) => c.id === sh.clientId);
      const property = s.properties.find((p) => p.id === sh.propertyId);
      out.push({
        key: `showing:${sh.id}`,
        at,
        title: `Показ в ${hhmm(sh.startsAt)} — ${leadText(opt.showingLeadMin)}`,
        body: [
          client ? clientTitle(client) : undefined,
          property ? propertyLabel(property) : undefined,
          sh.meetingPoint ? `встреча: ${sh.meetingPoint}` : undefined,
          sh.confirmationSentAt ? undefined : 'подтверждение клиенту не отправлено',
        ]
          .filter(Boolean)
          .join(' · '),
        url: `/showing/${sh.id}`,
      });
    }
  }

  const time = parseHhmm(s.settings.reportTime);
  const active = s.listings.filter((l) => l.status === 'active' && !l.isDemo);
  if (opt.report && time && active.length) {
    const today = localDate(now);
    const measured = new Set(s.snapshots.filter((x) => x.date === today && !x.isDemo).map((x) => x.listingId));
    const missing = active.filter((l) => !measured.has(l.id)).length;
    for (let i = 0; i < HORIZON_DAYS; i++) {
      const day = addDays(today, i);
      const at = atLocal(day, time.hh, time.mm);
      if (!inRange(at)) continue;
      const body =
        i > 0
          ? 'Загрузите статистику House.kg и Lalafo за день — отчёт покажет приросты за сутки.'
          : missing === 0
            ? 'Статистика за сегодня загружена — отчёт готов.'
            : `Нет сегодняшнего замера: ${missing} из ${active.length}. Загрузите файл или скриншот из кабинета.`;
      out.push({ key: `report:${day}`, at, title: 'Ежедневный отчёт по публикациям', body, url: '/report' });
    }
  }

  return out.sort((a, b) => a.at.getTime() - b.at.getTime()).slice(0, MAX_REMINDERS);
}

/** Подпись плана: если она не изменилась, планировщик ОС не трогаем. */
export function planSignature(list: PlannedReminder[]): string {
  return list.map((r) => `${r.key}@${r.at.toISOString()}|${r.title}|${r.body}`).join('\n');
}
