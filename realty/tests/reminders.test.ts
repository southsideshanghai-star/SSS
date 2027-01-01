import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSampleData } from './fixtures/sample';
import { DEFAULT_REMINDERS, MAX_REMINDERS, planReminders } from '../src/domain/reminders';
import { quickClient, scheduleShowing } from '../src/domain/ops';
import type { DataState } from '../src/domain/state';
import type { Listing, Task } from '../src/domain/types';

const NOW = new Date('2026-12-03T06:00:00Z'); // 12:00 по Бишкеку
const ON = { ...DEFAULT_REMINDERS, enabled: true };

function task(id: string, due: Task['due'], extra: Partial<Task> = {}): Task {
  return { id, title: `Задача ${id}`, kind: 'other', due, status: 'open', origin: 'manual', createdAt: NOW.toISOString(), ...extra } as Task;
}

function withReal(): { s: DataState; clientId: string } {
  const s0 = buildSampleData(NOW);
  const c = quickClient('Динара Асанова', NOW);
  return { s: { ...s0, clients: [...s0.clients, c] }, clientId: c.id };
}

test('напоминания: выключены — ничего не планируется', () => {
  const { s } = withReal();
  assert.deepEqual(planReminders({ ...s, tasks: [task('t1', { kind: 'exact', at: '2026-12-03T09:00:00.000Z' })] }, NOW, DEFAULT_REMINDERS), []);
});

test('напоминания: демо-записи не напоминают', () => {
  assert.deepEqual(planReminders(buildSampleData(NOW), NOW, ON), []);
});

test('напоминания: «после трёх» — в начале окна, «в три» — точно, день без времени — в 9:00', () => {
  const { s, clientId } = withReal();
  const tasks = [
    task('win', { kind: 'window', start: '2026-12-04T09:00:00.000Z', end: '2026-12-04T14:00:00.000Z' }, { clientId, title: 'Отправить Динаре ещё два варианта' }),
    task('exact', { kind: 'exact', at: '2026-12-03T09:00:00.000Z' }),
    task('day', { kind: 'date', date: '2026-12-05' }),
    task('late', { kind: 'exact', at: '2026-12-03T05:00:00.000Z' }), // уже прошло
    task('far', { kind: 'date', date: '2026-12-20' }), // дальше 7 дней
    task('none', { kind: 'none' }),
    task('done', { kind: 'exact', at: '2026-12-03T10:00:00.000Z' }, { status: 'done' }),
  ];
  const plan = planReminders({ ...s, tasks }, NOW, ON);
  assert.deepEqual(plan.map((r) => r.key), ['task:exact', 'task:win', 'task:day']);
  const win = plan.find((r) => r.key === 'task:win')!;
  assert.equal(win.at.toISOString(), '2026-12-04T09:00:00.000Z', '15:00 по Бишкеку');
  assert.equal(win.body, 'После 15:00, до 20:00 · Динара Асанова');
  assert.equal(win.url, `/client/${clientId}`);
  assert.equal(plan.find((r) => r.key === 'task:exact')!.body, 'В 15:00');
  assert.equal(plan.find((r) => r.key === 'task:day')!.at.toISOString(), '2026-12-05T03:00:00.000Z', '9:00 по Бишкеку');
});

test('напоминания: показ — за час, с пометкой о неотправленном подтверждении', () => {
  const { s, clientId } = withReal();
  const r = scheduleShowing(s, { clientId, propertyId: 'p-asanbai-82', startsAt: new Date('2026-12-04T13:00:00.000Z'), durationMin: 40 }, NOW);
  // объект демо, но показ — реальная запись агента
  const sh = r.state.showings.find((x) => x.clientId === clientId)!;
  const state = { ...r.state, showings: r.state.showings.map((x) => (x.id === sh.id ? { ...x, isDemo: false } : x)) };
  const plan = planReminders(state, NOW, ON).filter((x) => x.key.startsWith('showing:'));
  assert.equal(plan.length, 1);
  assert.equal(plan[0].at.toISOString(), '2026-12-04T12:00:00.000Z');
  assert.equal(plan[0].title, 'Показ в 19:00 — через час');
  assert.match(plan[0].body, /^Динара Асанова · .*подтверждение клиенту не отправлено$/);
  assert.equal(plan[0].url, `/showing/${sh.id}`);

  const confirmed = { ...state, showings: state.showings.map((x) => (x.id === sh.id ? { ...x, confirmationSentAt: NOW.toISOString() } : x)) };
  const p2 = planReminders(confirmed, NOW, { ...ON, showingLeadMin: 30 }).find((x) => x.key.startsWith('showing:'))!;
  assert.equal(p2.title, 'Показ в 19:00 — через 30 мин');
  assert.doesNotMatch(p2.body, /не отправлено/);
});

test('напоминания: отчёт по публикациям — в reportTime, текст на сегодня зависит от замеров', () => {
  const { s } = withReal();
  const listing: Listing = { id: 'l-real', propertyId: 'p-asanbai-82', platform: 'house_kg', status: 'active', counterMode: 'cumulative', createdAt: NOW.toISOString() };
  const base = { ...s, listings: [...s.listings, listing] };

  // 09:00 сегодня уже прошло (сейчас 12:00) — первое напоминание завтра
  const morning = planReminders({ ...base, settings: { ...base.settings, reportTime: '09:00' } }, NOW, ON);
  assert.equal(morning.length, 6);
  assert.equal(morning[0].key, 'report:2026-12-04');
  assert.equal(morning[0].at.toISOString(), '2026-12-04T03:00:00.000Z');

  const evening = { ...base, settings: { ...base.settings, reportTime: '18:00' } };
  const p1 = planReminders(evening, NOW, ON);
  assert.equal(p1[0].key, 'report:2026-12-03');
  assert.equal(p1[0].body, 'Нет сегодняшнего замера: 1 из 1. Загрузите файл или скриншот из кабинета.');

  const measured = { ...evening, snapshots: [...evening.snapshots, { id: 'sn', listingId: 'l-real', date: '2026-12-03', takenAt: NOW.toISOString(), source: 'manual' as const, status: 'ok' as const, views: 10 }] };
  assert.equal(planReminders(measured, NOW, ON)[0].body, 'Статистика за сегодня загружена — отчёт готов.');

  assert.equal(planReminders(evening, NOW, { ...ON, report: false }).length, 0);
  assert.equal(planReminders({ ...evening, settings: { ...evening.settings, reportTime: 'утром' } }, NOW, ON).length, 0, 'непонятное время — не гадаем');
});

test('напоминания: не больше лимита iOS, по возрастанию времени', () => {
  const { s } = withReal();
  const tasks = Array.from({ length: 80 }, (_, i) => task(`t${i}`, { kind: 'exact', at: new Date(NOW.getTime() + (80 - i) * 3_600_000).toISOString() }));
  const plan = planReminders({ ...s, tasks }, NOW, ON);
  assert.equal(plan.length, MAX_REMINDERS);
  assert.ok(plan.every((r, i) => i === 0 || plan[i - 1].at <= r.at));
});
