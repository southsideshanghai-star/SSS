import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSampleData } from './fixtures/sample';
import { describeFact, findProperties, greeting, showingWarnings, understand } from '../src/domain/assistant';
import { applyParse } from '../src/domain/apply';
import { emptyState, NO_RATE } from '../src/domain/state';
import type { DataState } from '../src/domain/state';

const NOW = new Date('2026-12-05T04:00:00Z'); // суббота, 10:00 по Бишкеку
const S = (): DataState => ({ ...buildSampleData(NOW), settings: { ...buildSampleData(NOW).settings, agentName: 'Алина Сатыбалдиева', agentGender: 'f' } });

test('ассистент: приветствие по имени и сводка дня; пустая база — подсказка, с чего начать', () => {
  const g = greeting(S(), NOW);
  assert.equal(g.title, 'Доброе утро, Алина!');
  assert.match(g.text, /^Сегодня: /);
  const e = greeting({ ...emptyState(NO_RATE), settings: { ...emptyState().settings, agentName: 'Алина' } }, new Date('2026-12-05T08:00:00Z'));
  assert.equal(e.title, 'Добрый день, Алина!');
  assert.match(e.text, /База пока пустая/);
});

test('ассистент: план на сегодня и на завтра — только из базы, со ссылками', () => {
  const s = S();
  const today = understand('Что у меня сегодня?', s, NOW);
  assert.equal(today.intent, 'plan');
  assert.match(today.text, /^Сегодня, 05\.12\.2026: /);
  assert.ok(today.items.some((i) => /показ/.test(i.title) && i.href?.startsWith('/showing/')));
  const tomorrow = understand('что завтра', s, NOW);
  assert.equal(tomorrow.intent, 'plan');
  assert.match(tomorrow.text, /^Завтра, 06\.12\.2026/);
  assert.equal(understand('какие показы завтра?', s, NOW).intent, 'plan');
  const empty = understand('План на завтра', { ...emptyState(NO_RATE) }, NOW);
  assert.equal(empty.text, 'Завтра, 06.12.2026, ничего не запланировано.');
  assert.equal(empty.items.length, 0);
});

test('ассистент: новый клиент с запросом — карточка на подтверждение, ничего не сохранено', () => {
  const s = S();
  const r = understand('Новый клиент Бермет Касымова 0700 111 222, ищет двушку в Джале до 70 тысяч долларов', s, NOW);
  assert.equal(r.intent, 'new_client');
  assert.equal(r.proposal?.kind, 'note');
  if (r.proposal?.kind !== 'note') return;
  const c = r.proposal.newClient!;
  assert.equal(c.name, 'Бермет Касымова');
  assert.deepEqual(c.phones, ['+996 700 111 222']);
  const kinds = r.proposal.result.facts.map((f) => f.kind).sort();
  assert.deepEqual(kinds, ['budget', 'request_prefs']);
  const result = r.proposal.result;
  const lines = result.facts.map((f) => describeFact(f, result, s, NOW, c));
  assert.ok(lines.some((l) => /^Бюджет \(покупка\): до 70\s000 \$$/.test(l.title) && l.who === 'Бермет Касымова'));
  assert.ok(lines.some((l) => l.title === 'Ищет: 2-комн., Джал'));
  assert.equal(s.clients.some((x) => x.name === 'Бермет Касымова'), false, 'до подтверждения ничего не сохраняется');

  // после подтверждения: клиент и запрос в базе
  const withClient = { ...s, clients: [c, ...s.clients] };
  const out = applyParse(withClient, r.proposal.result, NOW);
  const req = out.state.requests.find((x) => x.clientId === c.id);
  assert.equal(req?.budgetMax, 70000);
  assert.deepEqual(req?.districtIds, ['dzhal']);
});

test('ассистент: новый клиент продиктован строчными, однофамилец не путается, дубль по телефону виден', () => {
  const s = S();
  const r = understand('новый клиент бермет, ищет однушку в центре', s, NOW);
  assert.equal(r.proposal?.kind, 'note');
  if (r.proposal?.kind === 'note') assert.equal(r.proposal.newClient?.name, 'Бермет');
  const d = understand('Добавь клиента Нурлан 0770 030 303', s, NOW);
  assert.ok(d.items.some((i) => i.tone === 'warn' && /Нурлан Абдыкадыров/.test(i.title)));
  assert.match(understand('новый клиент', s, NOW).text, /Как зовут клиента/);
});

test('ассистент: поручение себе без «напомни» становится задачей с точным временем', () => {
  const r = understand('Завтра в 11 позвонить Бакыту', S(), NOW);
  assert.equal(r.intent, 'note');
  assert.equal(r.proposal?.kind, 'note');
  if (r.proposal?.kind !== 'note') return;
  const task = r.proposal.result.facts.find((f) => f.kind === 'task');
  assert.ok(task && task.kind === 'task');
  assert.equal(task.title, 'Позвонить Бакыту');
  assert.deepEqual(task.due, { kind: 'exact', at: '2026-12-06T05:00:00.000Z' });
  assert.equal(r.proposal.result.transcript, 'Завтра в 11 позвонить Бакыту', 'исходный текст сохраняется как есть');
});

test('ассистент: отзыв после показа разбирается как в голосовой заметке', () => {
  const r = understand('Нурлан посмотрел квартиру в Джале, не понравился этаж', S(), NOW);
  assert.equal(r.proposal?.kind, 'note');
  if (r.proposal?.kind !== 'note') return;
  assert.deepEqual(r.proposal.result.facts.map((f) => f.kind), ['showing', 'feedback']);
});

test('ассистент: показ — клиент, объект, время; пересечения видны до сохранения', () => {
  const s = S();
  const r = understand('Назначь показ Нурлану завтра в 15:00 в Джале', s, NOW);
  assert.equal(r.intent, 'schedule');
  assert.equal(r.proposal?.kind, 'showing');
  if (r.proposal?.kind !== 'showing') return;
  assert.equal(r.proposal.clientId, 'c-nurlan');
  assert.equal(r.proposal.startsAt, '2026-12-06T09:00:00.000Z');
  assert.ok(r.proposal.properties.length >= 1);
  assert.ok(r.proposal.properties.every((p) => /Джал/.test(p.label)));
  // ставим показ на время уже запланированного — предупреждение
  const planned = s.showings.find((x) => x.status === 'planned')!;
  assert.ok(showingWarnings(s, { ...r.proposal, startsAt: planned.startsAt }).some((w) => w.startsWith('Пересекается')));
  assert.match(understand('Назначь показ Нурлану', s, NOW).text, /На какое время/);
  assert.match(understand('Назначь показ завтра в 15', s, NOW).text, /Кому назначить/);
});

test('ассистент: однофамилицы — берёт вероятного по разбору и предлагает другого одним касанием', () => {
  const s = S();
  const r = understand('Подбери варианты для Айжан', s, NOW);
  assert.equal(r.intent, 'match');
  assert.match(r.text, /^Айжан Токтосунова\. Запрос: /, 'показ сегодня — значит, скорее всего, она');
  assert.deepEqual(r.suggestions, ['Подбери варианты для Айжан (Айжан Мамбетова)']);
  const other = understand(r.suggestions[0], s, NOW);
  assert.match(other.text, /^Айжан Мамбетова\. /);
  // равные кандидаты — переспрашивает
  const twins = { ...s, showings: [], links: s.links.filter((l) => !l.clientId.startsWith('c-aizhan')) };
  assert.match(understand('Напиши Айжан', twins, NOW).text, /^Какой клиент: /);
});

test('ассистент: подбор по запросу клиента — объекты в работе, показанные отмечены', () => {
  const r = understand('Подбери варианты для Айжан Токтосуновой', S(), NOW);
  assert.equal(r.intent, 'match');
  assert.match(r.text, /^Айжан Токтосунова\. Запрос: Купить/);
  assert.ok(r.items.every((i) => i.href?.startsWith('/property/')));
  assert.ok(r.links.some((l) => l.href === '/message?clientId=c-aizhan-t'));
});

test('ассистент: тексты — объявление из полей карточки и сообщение клиенту; отправляет агент', () => {
  const s = S();
  const two = understand('Напиши объявление для двушки в Асанбае', s, NOW);
  assert.match(two.text, /^Нашёл несколько объектов \(2\)/);
  assert.equal(two.suggestions.length, 2);
  const l = understand('Напиши объявление для двушки в Асанбае за 82 тысячи', s, NOW);
  assert.equal(l.intent, 'listing_text');
  assert.equal(l.proposal?.kind, 'text');
  if (l.proposal?.kind === 'text') assert.match(l.proposal.text, /Асанбай/);
  const m = understand('Напиши Айжан Токтосуновой после показа', s, NOW);
  assert.equal(m.intent, 'client_message');
  assert.equal(m.proposal?.kind, 'text');
  if (m.proposal?.kind === 'text') {
    assert.match(m.proposal.text, /^Айжан, добрый день!/);
    assert.equal(m.proposal.phone, '+996555010101');
  }
  assert.match(understand('Напиши объявление', { ...emptyState(NO_RATE) }, NOW).text, /Объектов в базе пока нет/);
});

test('ассистент: оценка — по аналогам или честное «аналогов мало»', () => {
  const r = understand('Оценка квартиры в Асанбае за 82 000 $', S(), NOW);
  assert.equal(r.intent, 'cma');
  assert.ok(r.links.some((x) => x.href === '/compare/p-asanbai-82'));
  assert.match(r.text, /диапазон|аналогов мало/);
});

test('ассистент: вопрос — поиск по базе со ссылкой на источник; нет данных — так и говорит', () => {
  const s = S();
  const q = understand('Что Айжан сказала про кухню после последнего показа?', s, NOW);
  assert.equal(q.intent, 'question');
  assert.ok(q.items.length > 0 && q.items[0].href);
  const none = understand('Кто ищет дом с бассейном в Оше?', s, NOW);
  assert.match(none.text, /нет данных|Подтверждения в базе нет/);
});

test('ассистент: курс и пересчёт — с курсом и датой; без курса пересчёт не выдумывается', () => {
  const s = S();
  const r = understand('76 000 $ в сомах', s, NOW);
  assert.equal(r.intent, 'rate');
  assert.match(r.text, /^76\s000 \$ ≈ 6\s650\s000 сом · курс тестовый курс 87,50 на 05\.12\.2026/);
  const none = understand('курс', { ...s, fx: NO_RATE }, NOW);
  assert.match(none.text, /Курс доллара не задан/);
});

test('ассистент: задачи, показы, справка и непонятная фраза', () => {
  const s = S();
  assert.equal(understand('Задачи', s, NOW).intent, 'tasks');
  assert.equal(understand('Какие задачи просрочены?', s, NOW).intent, 'tasks');
  assert.equal(understand('Показы на неделе', s, NOW).intent, 'showings');
  assert.equal(understand('Что ты умеешь?', s, NOW).intent, 'help');
  const x = understand('Купить молоко', s, NOW);
  assert.equal(x.intent, 'note');
  assert.match(x.text, /Не нашёл в базе/);
});

test('ассистент: поиск объекта по району и комнатам', () => {
  const s = S();
  assert.ok(findProperties('двушка в Асанбае', s).every((p) => p.districtId === 'asanbai' && (!p.rooms || p.rooms === 2)));
  assert.deepEqual(findProperties('квартира на Марсе', s), []);
});

test('ассистент: названный клиент, которого нет в базе, — так и говорит и предлагает добавить', () => {
  const s = { ...emptyState(NO_RATE) };
  const r = understand('Подбери варианты для Чолпон', s, NOW);
  assert.equal(r.text, 'В базе нет клиента, похожего на «Чолпон». Назовите имя как в карточке или добавьте: «Новый клиент …».');
  assert.deepEqual(r.suggestions, ['Новый клиент …']);
  assert.match(understand('Назначь показ Нурлану завтра в 15:00', s, NOW).text, /^В базе нет клиента, похожего на «Нурлану»/);
  assert.match(understand('Подбери варианты', s, NOW).text, /^Для кого подобрать\?/);
});
