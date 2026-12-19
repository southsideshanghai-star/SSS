import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSampleData } from './fixtures/sample';
import { fromRow, planPush } from '../src/domain/sync';
import { COLUMNS } from '../src/services/syncColumns';
import { quickClient, scheduleShowing } from '../src/domain/ops';

const NOW = new Date('2026-12-03T06:00:00Z');

test('синхронизация: демо-данные на сервер не отправляются', () => {
  const plan = planPush(buildSampleData(NOW), 'u1', COLUMNS);
  assert.equal(plan.rows.reduce((n, t) => n + t.rows.length, 0), 0);
});

test('синхронизация: ссылка на демо-объект — запись не отправляется и попадает в отчёт', () => {
  const s0 = buildSampleData(NOW);
  const client = quickClient('Динара', NOW);
  const s1 = { ...s0, clients: [...s0.clients, client] };
  const sh = scheduleShowing(s1, { clientId: client.id, propertyId: 'p-asanbai-82', startsAt: new Date('2026-12-04T10:00:00.000Z'), durationMin: 40 }, NOW);
  const plan = planPush(sh.state, 'u1', COLUMNS);
  const clients = plan.rows.find((t) => t.table === 'clients')!.rows;
  assert.equal(clients.length, 1);
  assert.equal(clients[0].owner_id, 'u1');
  assert.equal(clients[0].is_demo, false);
  assert.equal(clients[0].whatsapp, null, 'пустое поле уходит как null, чтобы очищаться и на сервере');
  assert.ok(plan.skipped.some((x) => x.key === 'showings'));
});

test('синхронизация: строка таблицы → запись приложения', () => {
  const r = fromRow({ owner_id: 'u1', id: 'c1', name: 'Айжан', next_step: null, created_at: '2026-12-03T06:00:00+00:00', is_demo: false, lat: 1 });
  assert.deepEqual(r, { id: 'c1', name: 'Айжан', createdAt: '2026-12-03T06:00:00.000Z' });
});
