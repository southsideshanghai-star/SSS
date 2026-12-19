// Сверка документов, сроки без официального основания, контекст карточки и сводка звонка.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { buildSampleData } from './fixtures/sample';
import { docTiming, reconcile } from '../src/domain/deals';
import { applyContextHints } from '../src/domain/nlp/hints';
import { conversationSummary, summaryText } from '../src/domain/nlp/summary';
import { parseNote } from '../src/domain/nlp/parse';
import type { Client, Deal, DealDocument, Property } from '../src/domain/types';

const NOW = new Date('2026-12-03T06:00:00Z');
const s = buildSampleData(NOW);
const ctx = { now: NOW, clients: s.clients, properties: s.properties, requests: s.requests, showings: s.showings, tasks: s.tasks };

const prop = { id: 'p', address: 'ул. Токтогула, д. 120, кв. 14' } as Property;
const owner = { id: 'o', name: 'Мамбетова Гульнара Асановна' } as Client;
const doc = (fields: DealDocument['extracted']): DealDocument => ({ id: 'd', dealId: 'x', title: 'Справка', status: 'needs_check', extracted: fields });

test('сверка: «кв. 41» в документе против «кв. 14» в карточке — расхождение', () => {
  const [r] = reconcile(doc([{ name: 'address', label: 'Адрес', value: 'г. Бишкек, ул. Токтогула, 120, кв. 41', confidence: 0.8 }]), prop, owner);
  assert.equal(r.status, 'mismatch');
  assert.match(r.note, /41.*14/);
});

test('сверка: тот же адрес — совпадает; ФИО собственника совпадает', () => {
  const rows = reconcile(
    doc([
      { name: 'address', label: 'Адрес', value: 'г. Бишкек, ул. Токтогула, д. 120, кв. 14', confidence: 0.9 },
      { name: 'owner', label: 'Собственник', value: 'Мамбетова Гульнара Асановна', confidence: 0.9 },
    ]),
    prop,
    owner,
  );
  assert.deepEqual(rows.map((r) => r.status), ['match', 'match']);
});

test('сверка: обременения указаны — требует внимания, не «ок»', () => {
  const [r] = reconcile(doc([{ name: 'encumbrances', label: 'Ограничения', value: 'Ипотека, залогодержатель банк', confidence: 0.7 }]), prop, owner);
  assert.equal(r.status, 'attention');
});

test('сроки: без официального основания срок действия не выдумывается', () => {
  const deal: Deal = { id: 'x', propertyId: 'p', stage: 'сделка назначена', dealDate: '2026-12-15' };
  const t = docTiming({ ...doc([]), issuedAt: '2026-11-01', validDays: 10 }, deal, '2026-12-03');
  assert.equal(t.expiresAt, undefined);
  assert.equal(t.warning, undefined);
  assert.match(t.note, /Срок действия не указан/);
  assert.equal(t.recheckBy, '2026-12-14');
});

test('сроки: с основанием и датой выдачи — предупреждение, если истечёт до сделки', () => {
  const deal: Deal = { id: 'x', propertyId: 'p', stage: 'сделка назначена', dealDate: '2026-12-15' };
  const t = docTiming({ ...doc([]), issuedAt: '2026-11-20', validDays: 10, legalBasis: { title: 'Требование нотариуса (пример)' } }, deal, '2026-12-03');
  assert.equal(t.expiresAt, '2026-11-30');
  assert.match(t.warning ?? '', /раньше даты сделки/);
});

test('контекст карточки: имя не названо — факты привязываются к открытому клиенту', () => {
  const r = parseNote('Понравилось, но дорого. Завтра в 11 перезвонить.', ctx);
  const h = applyContextHints(r, { clientId: 'c-bakyt', clientLabel: 'Бакыт' });
  const m = h.mentions.find((x) => x.type === 'client');
  assert.equal(m?.selectedId, 'c-bakyt');
  assert.ok(h.facts.filter((f) => f.kind === 'task').every((f) => f.clientKey === m?.key));
});

test('контекст карточки: среди нескольких Айжан выбирается открытая', () => {
  const r = parseNote('Айжан просила перезвонить завтра в 10.', ctx);
  const m0 = r.mentions.find((x) => x.type === 'client');
  assert.ok(m0 && m0.candidates.length >= 2, 'в демо две Айжан');
  const other = m0.candidates.find((c) => c.id !== m0.selectedId) ?? m0.candidates[1];
  const h = applyContextHints(r, { clientId: other.id });
  assert.equal(h.mentions.find((x) => x.type === 'client')?.selectedId, other.id);
});

test('сводка звонка: следующий шаг за клиентом, если агент ничего не обещал', () => {
  const r = parseNote('Говорили с Бакытом про дом. Цена устраивает, но хочет посоветоваться с женой. Он перезвонит в пятницу.', ctx);
  const sum = conversationSummary(r, NOW);
  assert.equal(sum.nextStepOwner, 'client');
  assert.match(summaryText(sum), /За клиентом: он перезвонит/i);
});

test('сводка звонка: обещание агента — следующий шаг за агентом', () => {
  const r = parseNote('С Айжан Токтосуновой созвонились. Завтра в три отправлю ей два варианта в Асанбае.', ctx);
  const sum = conversationSummary(r, NOW);
  assert.equal(sum.nextStepOwner, 'agent');
  assert.match(sum.nextStep, /За агентом/);
});

test('обещание от первого лица: «наберу его и уточню» → задача без лишней подсказки «думает»', () => {
  const r = parseNote('Нурлан думает. В понедельник наберу его и уточню.', ctx);
  const tasks = r.facts.filter((f) => f.kind === 'task');
  assert.equal(tasks.length, 1);
  assert.equal(tasks[0].kind === 'task' && tasks[0].title, 'Позвонить Нурлану и уточнить');
  assert.equal(r.facts.filter((f) => f.kind === 'suggestion').length, 0);
});

test('слова клиента в кавычках — не обещание агента', () => {
  const r = parseNote('Бакыт сказал: «я сам перезвоню в пятницу».', ctx);
  assert.equal(r.facts.filter((f) => f.kind === 'task').length, 0);
});
