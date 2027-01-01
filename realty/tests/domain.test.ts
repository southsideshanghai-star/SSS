// Тесты доменной логики: разбор речи, сроки, прирост метрик, пересечения показов,
// аналоги, отчёт, тексты и поиск. Запуск: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { buildSampleData } from './fixtures/sample';
import { parseNote, resolvedId, type ParseResult } from '../src/domain/nlp/parse';
import { findDue } from '../src/domain/nlp/dates';
import { findAmounts, tokenize, dativeName } from '../src/domain/nlp/tokens';
import { applyParse } from '../src/domain/apply';
import { dueText, hhmm, localDate, toLocal, addDays } from '../src/domain/time';
import { findConflicts, setShowingOutcome, todayView, quickClient, scheduleShowing } from '../src/domain/ops';
import { last24, listingDays, parseStatsTable, parseStatsText } from '../src/domain/listings';
import { analyze } from '../src/domain/market';
import { buildDailyReport } from '../src/domain/report';
import { afterShowingMessage, containsBanned, listingDraft } from '../src/domain/messages';
import { search } from '../src/domain/search';
import { conversionLine, parseNbkrXml } from '../src/domain/money';
import { searchPlaces } from '../src/domain/geo';
import type { Listing, ListingSnapshot } from '../src/domain/types';

// 12:00 по Бишкеку, четверг 3 декабря 2026
const NOW = new Date('2026-12-03T06:00:00Z');
const TODAY = '2026-12-03';
const AIZHAN = 'С Айжан посмотрели двушку в Асанбае за 82 тысячи долларов. Квартира понравилась, но кухня маленькая. Ищет до 85 тысяч. Завтра после трёх напомни отправить ещё два варианта.';

const ctxOf = (s: ReturnType<typeof buildSampleData>) => ({ now: NOW, clients: s.clients, properties: s.properties, requests: s.requests, showings: s.showings, tasks: s.tasks });

test('пример из задания: Айжан, Асанбай, 82 000 $, бюджет 85 000 $, задача завтра после 15:00', () => {
  const s = buildSampleData(NOW);
  const r = parseNote(AIZHAN, ctxOf(s));
  const client = r.mentions.find((m) => m.type === 'client')!;
  assert.equal(client.candidates.length, 2, 'две клиентки с именем Айжан — нужен выбор');
  assert.equal(client.selectedId, 'c-aizhan-t', 'по умолчанию — та, у которой сегодня показ');
  const prop = r.mentions.find((m) => m.type === 'property')!;
  assert.equal(prop.selectedId, 'p-asanbai-82');
  assert.ok(prop.candidates.length >= 2, 'вторая двушка в Асанбае предлагается как альтернатива');

  const price = r.facts.find((f) => f.kind === 'property_price');
  assert.ok(price && price.kind === 'property_price');
  assert.equal(price.amount, 82000);
  assert.equal(price.currency, 'USD');
  assert.equal(resolvedId(r, price.propertyKey), 'p-asanbai-82', '82 000 $ относится к показанной квартире');

  const budget = r.facts.find((f) => f.kind === 'budget');
  assert.ok(budget && budget.kind === 'budget');
  assert.equal(budget.max, 85000);
  assert.equal(budget.currency, 'USD');
  assert.equal(resolvedId(r, budget.clientKey), 'c-aizhan-t');

  const fb = r.facts.find((f) => f.kind === 'feedback');
  assert.ok(fb && fb.kind === 'feedback');
  assert.deepEqual(fb.reasons, ['Кухня маленькая']);

  const task = r.facts.find((f) => f.kind === 'task');
  assert.ok(task && task.kind === 'task');
  assert.equal(task.title, 'Отправить Айжан ещё два варианта');
  assert.equal(task.due.kind, 'window', '«после трёх» — временное окно');
  if (task.due.kind === 'window') {
    assert.equal(localDate(task.due.start), '2026-12-04');
    assert.equal(hhmm(task.due.start), '15:00');
  }
  assert.equal(dueText(task.due, TODAY), 'завтра после 15:00');
  assert.ok(r.facts.some((f) => f.kind === 'showing'));
});

test('применение разбора: история, запрос, задача, следующий шаг, исходная расшифровка', () => {
  const s = buildSampleData(NOW);
  const r = parseNote(AIZHAN, ctxOf(s));
  const out = applyParse(s, r, NOW);
  const st = out.state;
  const hist = st.interactions.filter((i) => i.clientId === 'c-aizhan-t' && i.sourceNoteId === out.noteId);
  assert.ok(hist.some((i) => i.kind === 'showing'), 'в истории появился показ');
  assert.ok(hist.some((i) => i.kind === 'feedback' && i.text.includes('Кухня маленькая')), 'и отзыв «Кухня маленькая»');
  const req = st.requests.find((x) => x.id === 'r-aizhan-buy')!;
  assert.equal(req.budgetMax, 85000);
  assert.equal(req.currency, 'USD');
  const sh = st.showings.find((x) => x.id === 's-aizhan-today')!;
  assert.equal(sh.status, 'done', 'запланированный показ отмечен проведённым, дубль не создан');
  assert.equal(st.showings.length, s.showings.length);
  const t = st.tasks.find((x) => x.title === 'Отправить Айжан ещё два варианта')!;
  assert.equal(t.origin, 'agent_promise');
  assert.equal(st.clients.find((c) => c.id === 'c-aizhan-t')!.nextStep?.taskId, t.id);
  assert.equal(st.voiceNotes[0].transcript, AIZHAN, 'исходная расшифровка сохранена');
  assert.equal(st.properties.find((p) => p.id === 'p-asanbai-82')!.price, 82000);
});

test('выбор другой клиентки в одно касание меняет привязку всех фактов', () => {
  const s = buildSampleData(NOW);
  const r: ParseResult = parseNote(AIZHAN, ctxOf(s));
  const m = r.mentions.find((x) => x.type === 'client')!;
  m.selectedId = 'c-aizhan-m';
  const out = applyParse(s, r, NOW);
  assert.ok(out.state.tasks.some((t) => t.clientId === 'c-aizhan-m' && t.title.startsWith('Отправить Айжан')));
});

test('«в три» — точное время, «после трёх» — окно, «утром», «в пятницу в 11»', () => {
  const a = findDue('позвонить завтра в три', NOW)!;
  assert.equal(a.due.kind, 'exact');
  if (a.due.kind === 'exact') assert.equal(hhmm(a.due.at), '15:00');
  const b = findDue('после трёх', NOW)!;
  assert.equal(b.due.kind, 'window');
  const c = findDue('в пятницу в 11', NOW)!;
  assert.equal(c.due.kind, 'exact');
  if (c.due.kind === 'exact') {
    assert.equal(localDate(c.due.at), '2026-12-04');
    assert.equal(hhmm(c.due.at), '11:00');
  }
  const d = findDue('утром', NOW)!;
  assert.equal(d.due.kind, 'window');
  if (d.due.kind === 'window') assert.equal(localDate(d.due.start), '2026-12-04', 'утро сегодня уже прошло — завтра');
  const e = findDue('в 15:30', NOW)!;
  if (e.due.kind === 'exact') assert.equal(hhmm(e.due.at), '15:30');
  const f = findDue('15 декабря', NOW)!;
  assert.deepEqual(f.due, { kind: 'date', date: '2026-12-15' });
});

test('числа и суммы: слова, «тыс», «к», валюты', () => {
  const v = (s: string) => findAmounts(tokenize(s)).filter((a) => a.isMoney).map((a) => [a.value, a.currency]);
  assert.deepEqual(v('за восемьдесят две тысячи долларов'), [[82000, 'USD']]);
  assert.deepEqual(v('до 85 тыс'), [[85000, undefined]]);
  assert.deepEqual(v('за 82 000 $'), [[82000, 'USD']]);
  assert.deepEqual(v('полтора миллиона сом'), [[1500000, 'KGS']]);
  assert.deepEqual(v('35 тысяч сомов в месяц'), [[35000, 'KGS']]);
  assert.deepEqual(v('отправить ещё два варианта'), []);
});

test('обещание агента создаёт задачу, «клиент думает» — только предложение', () => {
  const s = buildSampleData(NOW);
  const r1 = parseNote('Я обещал позвонить Нурлану в пятницу.', ctxOf(s));
  const t = r1.facts.find((f) => f.kind === 'task');
  assert.ok(t && t.kind === 'task');
  assert.equal(t.title, 'Позвонить Нурлану');
  assert.equal(t.taskKind, 'call');
  const r2 = parseNote('Показал Бакыту трёшку на Токтогула. Клиент думает.', ctxOf(s));
  assert.ok(!r2.facts.some((f) => f.kind === 'task'));
  const sug = r2.facts.find((f) => f.kind === 'suggestion');
  assert.ok(sug && !sug.accepted, 'предложение не принимается автоматически');
});

test('похожая задача уже есть — новая по умолчанию не создаётся', () => {
  const s = buildSampleData(NOW);
  const r = parseNote('Сегодня вечером перезвонить Чолпон, обещал подобрать однушку.', ctxOf(s));
  const t = r.facts.find((f) => f.kind === 'task');
  assert.ok(t && t.kind === 'task');
  assert.equal(t.duplicateOfId, 't-cholpon-call');
  assert.equal(t.accepted, false);
});

test('склонение имён в задачах', () => {
  assert.equal(dativeName('Нурлан Абдыкадыров', 'm'), 'Нурлану');
  assert.equal(dativeName('Айжан', 'f'), 'Айжан');
  assert.equal(dativeName('Асель', 'f'), 'Асели');
  assert.equal(dativeName('Гульнара', 'f'), 'Гульнаре');
});

test('пересечение показов и запас на дорогу', () => {
  const s = buildSampleData(NOW);
  const start = new Date('2026-12-03T10:20:00Z'); // 16:20 по Бишкеку, пересекается с показом в 16:00
  const c = findConflicts(s.showings, start, new Date(start.getTime() + 30 * 60_000));
  assert.equal(c[0]?.kind, 'overlap');
  const tight = findConflicts(s.showings, new Date('2026-12-03T10:50:00Z'), new Date('2026-12-03T11:20:00Z'));
  assert.equal(tight[0]?.kind, 'tight');
  const free = findConflicts(s.showings, new Date('2026-12-03T12:00:00Z'), new Date('2026-12-03T12:30:00Z'));
  assert.equal(free.length, 0);
});

test('итог показа «Думает» предлагает дату следующего контакта', () => {
  const s = buildSampleData(NOW);
  const st = setShowingOutcome(s, 's-bakyt-yesterday', 'thinking', 'Сравнивает с вариантом в Филармонии', NOW);
  const sug = st.tasks.find((t) => t.showingId === 's-bakyt-yesterday');
  assert.equal(sug?.status, 'suggested');
  assert.equal(st.showings.find((x) => x.id === 's-bakyt-yesterday')!.outcome, 'thinking');
});

test('экран «Сегодня»: просрочено, звонки, ближайший показ, показы без итога', () => {
  const s = buildSampleData(NOW);
  const v = todayView(s, NOW);
  assert.deepEqual(v.overdue.map((t) => t.id), ['t-nurlan-call']);
  assert.deepEqual(v.calls.map((t) => t.id), ['t-cholpon-call']);
  assert.equal(v.nextShowing?.id, 's-aizhan-today');
  assert.deepEqual(v.pendingOutcome.map((x) => x.id), ['s-bakyt-yesterday']);
  assert.equal(v.suggestions.length, 1);
});

test('быстрое добавление по имени или телефону', () => {
  const a = quickClient('0555 123 456', NOW);
  assert.equal(a.phones[0], '+996 555 123 456');
  assert.equal(a.name, '');
  assert.equal(quickClient('Мээрим', NOW).name, 'Мээрим');
});

test('прирост по накопительному счётчику: начальное значение, пропуск, снято, настоящий ноль', () => {
  const s = buildSampleData(NOW);
  const hk = s.listings.find((l) => l.id === 'lst-hk-asanbai')!;
  const days = listingDays(hk, s.snapshots, TODAY);
  assert.equal(days[0].kind, 'baseline');
  assert.ok(days.some((d) => d.kind === 'missing'));
  const afterGap = days[days.findIndex((d) => d.kind === 'missing') + 1];
  assert.ok(afterGap.kind === 'ok' && afterGap.spanDays === 2, 'после пропуска прирост за 2 дня');
  const l24 = last24(hk, s.snapshots, TODAY);
  assert.ok(l24.kind === 'ok');
  if (l24.kind === 'ok') {
    assert.equal(l24.delta.views, 46);
    assert.equal(l24.delta.contacts, 1);
  }
  const ll = s.listings.find((l) => l.id === 'lst-ll-asanbai')!;
  const llDays = listingDays(ll, s.snapshots, TODAY);
  const yesterday = llDays.find((d) => d.date === addDays(TODAY, -1))!;
  assert.ok(yesterday.kind === 'ok' && yesterday.delta.views === 0, 'настоящий ноль');
  const removed = last24(s.listings.find((l) => l.id === 'lst-ll-vostok')!, s.snapshots, TODAY);
  assert.equal(removed.kind, 'removed');
  const missing = last24(s.listings.find((l) => l.id === 'lst-hk-12mkr')!, s.snapshots, TODAY);
  assert.equal(missing.kind, 'missing_today');
});

test('сброс счётчика не превращается в отрицательный прирост', () => {
  const l: Listing = { id: 'x', propertyId: 'p', platform: 'house_kg', status: 'active', counterMode: 'cumulative', createdAt: '' };
  const snap = (date: string, views: number): ListingSnapshot => ({ id: date, listingId: 'x', date, takenAt: date, source: 'manual', status: 'ok', views });
  const days = listingDays(l, [snap('2026-12-01', 100), snap('2026-12-02', 20)], '2026-12-02');
  const d = days[1];
  assert.ok(d.kind === 'ok' && d.reset.includes('views') && d.delta.views === undefined);
});

test('импорт CSV из кабинета и распознавание текста со скриншота', () => {
  const t = parseStatsTable('Дата;ID;Просмотры;Избранное;Звонки\n03.12.2026;12345;1 204;18;6\n02.12.2026;12345;1 150;17;5');
  assert.equal(t.rows.length, 2);
  assert.equal(t.rows[0].date, '2026-12-03');
  assert.equal(t.rows[0].views, 1204);
  assert.equal(t.rows[0].contacts, 6);
  const m = parseStatsText('Просмотры: 1 204\nВ избранном 18\nЗвонки 6');
  assert.deepEqual(m, { views: 1204, favorites: 18, contacts: 6, messages: undefined });
});

test('аналоги: дубли разных площадок объединены, исключение аналога пересчитывает медиану', () => {
  const s = buildSampleData(NOW);
  const p = s.properties.find((x) => x.id === 'p-asanbai-82')!;
  const cx = (id?: string) => s.complexes.find((c) => c.id === id)?.name;
  const r = analyze(p, s.market, s.closedDeals, s.fx, TODAY, new Set(), 5, cx);
  assert.ok(r.comps.length >= 4);
  const ids = r.comps.map((c) => c.item.id);
  assert.ok(!(ids.includes('m2') && ids.includes('m3')), 'm2 и m3 — одна квартира');
  const dup = r.comps.find((c) => c.item.id === 'm2' || c.item.id === 'm3');
  assert.equal(dup?.duplicates.length, 1);
  assert.ok(r.sameComplexCount >= 3);
  assert.ok(r.stats && r.stats.diffPct! > 0, 'объект дороже медианы');
  const r2 = analyze(p, s.market, s.closedDeals, s.fx, TODAY, new Set([r.comps[0].item.id]), 5, cx);
  assert.equal(r2.excluded.length, 1);
  assert.notEqual(r2.stats?.medianPpm2Usd, undefined);
  assert.equal(r.closedDeals.length, 1, 'подтверждённая сделка в том же ЖК показана отдельно');
});

test('мало данных — прямо об этом сказано', () => {
  const s = buildSampleData(NOW);
  const house = s.properties.find((x) => x.id === 'p-kokzhar-house')!;
  const r = analyze(house, s.market, s.closedDeals, s.fx, TODAY);
  assert.equal(r.insufficient, true);
  assert.equal(r.confidence, 'низкая');
  assert.ok(r.toClarify.includes('этаж и этажность') || r.toClarify.length > 0);
});

test('ежедневный отчёт отвечает на три вопроса', () => {
  const s = buildSampleData(NOW);
  const rep = buildDailyReport(s, TODAY);
  const a = rep.items.find((i) => i.listing.id === 'lst-hk-asanbai')!;
  assert.equal(a.title, 'Асанбай · 2-комн. · House.kg');
  assert.match(a.changeText, /За сутки \+46 просмотров, 1 обращение/);
  assert.match(a.compareText, /выше медианы 5 похожих объявлений/);
  assert.match(a.compareText, /в том же ЖК/);
  assert.ok(rep.action, 'есть конкретное действие');
  assert.ok(rep.action!.why.length > 10, 'с объяснением почему');
  assert.ok(rep.items.some((i) => i.flags.includes('removed')));
  assert.ok(rep.items.some((i) => i.flags.includes('missing')));
});

test('черновик объявления только из полей карточки, без штампов', () => {
  const s = buildSampleData(NOW);
  const p = s.properties.find((x) => x.id === 'p-asanbai-82')!;
  const t = listingDraft(p, 'house_kg', s.settings, 'Пример-Асанбай');
  assert.match(t.split('\n')[0], /^2-комн\. квартира, 64 м², Асанбай — 82\s000 \$/);
  assert.deepEqual(containsBanned(t), []);
  assert.ok(!/торг|вид на горы|документы готовы/i.test(t));
  const bare = s.properties.find((x) => x.id === 'p-kokzhar-house')!;
  const t2 = listingDraft(bare, 'lalafo', s.settings);
  assert.ok(!/этаж|ремонт/i.test(t2), 'неизвестные поля не придумываются');
});

test('сообщение после показа опирается на отзыв', () => {
  const s = buildSampleData(NOW);
  const r = parseNote(AIZHAN, ctxOf(s));
  const st = applyParse(s, r, NOW).state;
  const client = st.clients.find((c) => c.id === 'c-aizhan-t')!;
  const m = afterShowingMessage(st, client, NOW);
  assert.match(m.text, /^Айжан, добрый день!/);
  assert.match(m.text, /нужна кухня побольше/);
});

test('поиск обычным языком', () => {
  const s0 = buildSampleData(NOW);
  const s = applyParse(s0, parseNote(AIZHAN, ctxOf(s0)), NOW).state;
  const a = search(s, 'Кому нужна двушка до 85 тысяч в Асанбае?', NOW);
  assert.equal(a.intent, 'clients_for');
  assert.ok(a.hits.some((h) => h.source.type === 'client' && h.source.id === 'c-aizhan-t'));
  const b = search(s, 'Что Айжан сказала про кухню после последнего показа?', NOW);
  assert.equal(b.intent, 'client_said');
  assert.ok(b.hits.some((h) => (h.quote ?? '').includes('Кухня маленькая')));
  const c = search(s, 'По каким сделкам на этой неделе ещё нужно проверить справку?', NOW);
  assert.equal(c.intent, 'deals_docs');
  const none = search(s, 'Что Нурлан сказал про балкон?', NOW);
  assert.match(none.summary, /Подтверждения в базе нет/);
  void c;
});

test('курс: строка пересчёта с курсом и датой, разбор XML НБКР', () => {
  const line = conversionLine(82000, 'USD', { date: '2026-12-03', usdKgs: 87.5, source: 'НБКР' });
  assert.equal(line, '≈ 7 175 000 сом · курс НБКР 87,50 на 03.12.2026');
  const xml = '<CurrencyRates Name="Daily Exchange Rates" Date="03.12.2026"><Currency ISOCode="USD"><Nominal>1</Nominal><Value>87,4500</Value></Currency></CurrencyRates>';
  assert.deepEqual(parseNbkrXml(xml), { date: '2026-12-03', usdKgs: 87.45, source: 'НБКР' });
});

test('поиск ориентира без сети: «ЦУМ», «Ошский базар»', () => {
  assert.equal(searchPlaces('цум')[0].name, 'ЦУМ');
  assert.equal(searchPlaces('Ошский базар')[0].name, 'Ошский базар');
  assert.equal(searchPlaces('асанбай')[0].name, 'Асанбай');
});

test('время Бишкека не зависит от часового пояса устройства', () => {
  const p = toLocal(new Date('2026-12-03T18:30:00Z'));
  assert.deepEqual([p.d, p.hh, p.mm], [4, 0, 30]);
});

test('назначение показа добавляет связь и событие в историю', () => {
  const s = buildSampleData(NOW);
  const { state, showing } = scheduleShowing(s, { clientId: 'c-cholpon', propertyId: 'p-12mkr', startsAt: new Date('2026-12-04T05:00:00Z'), durationMin: 30 }, NOW);
  assert.ok(state.links.some((l) => l.clientId === 'c-cholpon' && l.propertyId === 'p-12mkr'));
  assert.ok(state.interactions.some((i) => i.showingId === showing.id));
});
