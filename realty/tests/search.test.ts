import { test } from 'node:test';
import assert from 'node:assert/strict';
import { search } from '../src/domain/search';
import { buildSampleData } from './fixtures/sample';

const now = new Date('2026-12-03T06:00:00Z');
const s = buildSampleData(now);

test('поиск: кому подходит двушка в Асанбае — находит Айжан', () => {
  const a = search(s, 'Кому подходит двушка в Асанбае до 85 тысяч?', now);
  assert.equal(a.intent, 'clients_for');
  assert.ok(a.hits.some((h) => h.source.type === 'client' && h.source.id === 'c-aizhan-t'));
});

test('поиск: что клиент сказал про кухню — ответ с источником', () => {
  const a = search(s, 'Что Айжан сказала про кухню после последнего показа?', now);
  assert.equal(a.intent, 'client_said');
  assert.ok(a.hits.length > 0);
  assert.ok(a.hits[0].quote?.toLowerCase().includes('кухн'));
});

test('поиск: условие, которого нет в данных, — честное «нет подтверждения»', () => {
  const a = search(s, 'Кто ищет квартиру с бассейном?', now);
  assert.equal(a.hits.length, 0);
  assert.match(a.summary, /Подтверждения в базе нет/);
});

test('поиск: другой город — нет данных, Бишкек не подставляется', () => {
  const a = search(s, 'Кто ищет дом в Оше?', now);
  assert.equal(a.hits.length, 0);
  assert.match(a.summary, /Ош/);
});

test('поиск: дом не путается с квартирой', () => {
  const a = search(s, 'Кому нужен дом?', now);
  for (const h of a.hits) {
    assert.equal(h.source.type, 'client');
    const reqs = s.requests.filter((r) => r.clientId === h.source.id && r.status === 'active' && r.kind === 'buy');
    assert.ok(reqs.some((r) => r.propertyTypes.includes('дом')), h.title);
  }
});
