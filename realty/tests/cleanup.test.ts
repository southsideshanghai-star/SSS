import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSampleData } from './fixtures/sample';
import { pruneDangling, removeLegacyDemo } from '../src/domain/cleanup';
import { conversionLine, convert, parseRateInput, pricePerM2Usd } from '../src/domain/money';
import { hasRate, NO_RATE } from '../src/domain/state';
import { quickClient, scheduleShowing } from '../src/domain/ops';

const NOW = new Date('2026-12-03T06:00:00Z');

test('старое демо удаляется, реальные записи агента остаются', () => {
  const s0 = buildSampleData(NOW);
  const legacy = { ...s0, fx: { ...s0.fx, source: 'демо-курс' }, settings: { ...s0.settings, agentName: 'Агент (демо)', watermark: 'Агент · +996 555 00 00 00' } };
  const dinara = quickClient('Динара Асанова', NOW);
  const withReal = { ...legacy, clients: [...legacy.clients, dinara] };
  // показ реальной клиентки на демо-объекте: без объекта показ теряет смысл и удаляется
  const sh = scheduleShowing(withReal, { clientId: dinara.id, propertyId: 'p-asanbai-82', startsAt: new Date('2026-12-04T10:00:00Z'), durationMin: 40 }, NOW).state;
  const task = { id: 't-real', title: 'Позвонить Динаре', kind: 'call', due: { kind: 'none' }, status: 'open', origin: 'manual', clientId: dinara.id, propertyId: 'p-asanbai-82', createdAt: NOW.toISOString() };
  const r = removeLegacyDemo({ ...sh, tasks: [...sh.tasks, task as never] });
  assert.deepEqual(r.state.clients.map((c) => c.id), [dinara.id]);
  assert.equal(r.state.properties.length, 0);
  assert.equal(r.state.showings.length, 0, 'показ на удалённом демо-объекте');
  const t = r.state.tasks.find((x) => x.id === 't-real')!;
  assert.equal(t.clientId, dinara.id);
  assert.equal(t.propertyId, undefined, 'необязательная ссылка на демо-объект обнулена');
  assert.equal(r.state.tasks.length, 1);
  assert.deepEqual(r.state.fx, NO_RATE, 'демо-курс не выдаётся за курс');
  assert.equal(r.state.settings.agentName, '');
  assert.equal(r.state.settings.watermark, '');
  assert.equal(r.state.settings.onboarded, false, 'агент пройдёт знакомство');
  assert.ok(r.removed > 50);
});

test('данные без демо не меняются, знакомство не повторяется', () => {
  const s0 = buildSampleData(NOW);
  const real = Object.fromEntries(Object.entries(s0).map(([k, v]) => [k, Array.isArray(v) ? v.map((x) => ({ ...x, isDemo: false })) : v])) as typeof s0;
  const named = { ...real, settings: { ...real.settings, agentName: 'Нурия Абдыкалыкова' }, fx: { usdKgs: 87.45, date: '2026-12-03', source: 'НБКР' } };
  const r = removeLegacyDemo(named);
  assert.equal(r.removed, 0);
  assert.equal(r.state.settings.onboarded, true);
  assert.equal(r.state.fx.source, 'НБКР');
  assert.equal(pruneDangling(named).removed, 0);
});

test('курс не задан: пересчёт не выдумывается', () => {
  assert.equal(hasRate(NO_RATE), false);
  assert.ok(Number.isNaN(convert(80000, 'USD', 'KGS', NO_RATE)));
  assert.equal(convert(80000, 'USD', 'USD', NO_RATE), 80000);
  assert.equal(conversionLine(76000, 'USD', NO_RATE), 'в сомах: курс не задан — укажите курс НБКР в настройках');
  assert.equal(pricePerM2Usd(6_000_000, 'KGS', 60, NO_RATE), undefined);
  assert.match(conversionLine(76000, 'USD', { usdKgs: 87.45, date: '2026-12-03', source: 'НБКР' }), /^≈ 6\s646\s000\sсом · курс НБКР 87,45 на 03\.12\.2026$/);
});

test('курс вручную: запятая или точка, неправдоподобное значение отклоняется', () => {
  assert.equal(parseRateInput('87,45'), 87.45);
  assert.equal(parseRateInput(' 87.5 '), 87.5);
  assert.equal(parseRateInput('8745'), null, 'забыли запятую');
  assert.equal(parseRateInput('0,0114'), null, 'доллары за сом, а не сомы за доллар');
  assert.equal(parseRateInput(''), null);
  assert.equal(parseRateInput('курс'), null);
});
