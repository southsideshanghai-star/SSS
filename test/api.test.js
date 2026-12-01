import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

import { loadConfig, parseUsers, normalizePhone } from '../server/config.js';
import { createApp } from '../server/app.js';
import { addDays, todayIn, zonedToUtc } from '../server/dates.js';

const silent = { info() {}, error() {}, log() {} };
const TZ = 'Europe/Moscow';
const A = '79001112233';
const B = '79004445566';

let ctx;
let server;
let base;

before(async () => {
  const cfg = loadConfig({
    USERS: `Алексей:+7 900 111-22-33, Марина:8 (900) 444-55-66`,
    DB_PATH: ':memory:',
    TIMEZONE: TZ,
    BASE_URL: 'https://gym.example.com',
    REMINDER_MINUTES: '120',
  });
  ctx = createApp(cfg, { log: silent });
  await new Promise((resolve) => {
    server = ctx.app.listen(0, resolve);
  });
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => {
  server.closeAllConnections?.();
  server.close();
  ctx.close();
});

const outbox = () => ctx.wa.outbox;
const lastTo = (phone) => [...outbox()].reverse().find((m) => m.phone === phone);

async function call(method, path, { body, cookie } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (cookie) headers.Cookie = cookie;
  const res = await fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const type = res.headers.get('content-type') ?? '';
  const data = type.includes('json') ? await res.json() : await res.text();
  return { status: res.status, data, headers: res.headers };
}

async function login(phone) {
  const r1 = await call('POST', '/api/auth/request-code', { body: { phone: '+' + phone } });
  assert.equal(r1.status, 200, JSON.stringify(r1.data));
  const code = /\*(\d{6})\*/.exec(lastTo(phone).text)[1];
  const r2 = await call('POST', '/api/auth/verify', { body: { phone, code } });
  assert.equal(r2.status, 200, JSON.stringify(r2.data));
  const cookie = r2.headers.get('set-cookie').split(';')[0];
  assert.match(cookie, /^sid=/);
  return cookie;
}

let alex;
let marina;
const day = (n) => addDays(todayIn(TZ), n);

test('config: телефоны нормализуются, неверный USERS отклоняется', () => {
  assert.equal(normalizePhone('8 (900) 444-55-66'), '79004445566');
  assert.equal(normalizePhone('+49 151 2345 6789'), '4915123456789');
  assert.deepEqual(parseUsers('A:+79001112233,B:+79004445566').map((u) => u.name), ['A', 'B']);
  assert.throws(() => parseUsers('Без номера'));
  assert.throws(() => loadConfig({ USERS: 'A:+79001112233' }), /двух пользователей/);
});

test('без входа API недоступен', async () => {
  const r = await call('GET', '/api/me');
  assert.equal(r.status, 401);
});

test('чужой номер не получает код', async () => {
  const r = await call('POST', '/api/auth/request-code', { body: { phone: '+7 999 000-00-00' } });
  assert.equal(r.status, 403);
});

test('вход по коду из WhatsApp', async () => {
  alex = await login(A);
  marina = await login(B);
  const me = await call('GET', '/api/me', { cookie: alex });
  assert.equal(me.status, 200);
  assert.equal(me.data.me.name, 'Алексей');
  assert.equal(me.data.users.length, 2);
  assert.match(me.data.icsUrl, /^https:\/\/gym\.example\.com\/calendar\/\d+-[a-f0-9]{32}\.ics$/);
});

test('повторный запрос кода — не чаще раза в минуту', async () => {
  const r1 = await call('POST', '/api/auth/request-code', { body: { phone: A } });
  assert.equal(r1.status, 200);
  const r2 = await call('POST', '/api/auth/request-code', { body: { phone: A } });
  assert.equal(r2.status, 429);
});

test('неверный код отклоняется, после 5 попыток код сгорает', async () => {
  ctx.db.prepare('DELETE FROM login_codes').run();
  // имитируем, что прошлый код отправлен давно
  const r1 = await call('POST', '/api/auth/request-code', { body: { phone: B } });
  assert.equal(r1.status, 200);
  for (let i = 0; i < 5; i++) {
    const r = await call('POST', '/api/auth/verify', { body: { phone: B, code: '000000' } });
    // шанс угадать 1e-6 — пренебрегаем
    assert.equal(r.status, 400);
  }
  const r = await call('POST', '/api/auth/verify', { body: { phone: B, code: '000000' } });
  assert.equal(r.status, 429);
});

test('запрос без JSON / с чужого сайта отклоняется (CSRF)', async () => {
  const r1 = await fetch(base + '/api/slots', {
    method: 'POST',
    headers: { Cookie: alex, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'date=2030-01-01',
  });
  assert.equal(r1.status, 415);
  const r2 = await fetch(base + '/api/slots', {
    method: 'POST',
    headers: { Cookie: alex, 'Content-Type': 'application/json', Origin: 'https://evil.example' },
    body: '{}',
  });
  assert.equal(r2.status, 403);
});

let slotId;

test('Алексей добавляет свободное время → Марине уходит сообщение со ссылкой', async () => {
  const r = await call('POST', '/api/slots', {
    cookie: alex,
    body: { date: day(3), start: '18:00', end: '19:30', note: 'ноги' },
  });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  slotId = r.data.slots[0].id;
  assert.equal(r.data.slots[0].status, 'free');
  // WhatsApp не подключён (console) → клиенту возвращается ссылка для ручной отправки
  assert.equal(r.data.notify.length, 1);
  assert.equal(r.data.notify[0].name, 'Марина');
  assert.equal(r.data.notify[0].sent, false);
  assert.match(r.data.notify[0].waLink, /^https:\/\/wa\.me\/79004445566\?text=/);

  const msg = lastTo(B).text;
  assert.match(msg, /Алексей: есть время для тренировки/);
  assert.match(msg, /18:00–19:30/);
  assert.match(msg, /ноги/);
  assert.match(msg, new RegExp(`https://gym\\.example\\.com/\\?slot=${slotId}`));
});

test('Марина видит запись в календаре и в «ждут подтверждения»', async () => {
  const r = await call('GET', `/api/slots?from=${day(0)}&to=${day(6)}`, { cookie: marina });
  assert.ok(r.data.slots.some((s) => s.id === slotId));
  const p = await call('GET', '/api/pending', { cookie: marina });
  assert.deepEqual(p.data.slots.map((s) => s.id), [slotId]);
  const p2 = await call('GET', '/api/pending', { cookie: alex });
  assert.equal(p2.data.slots.length, 0);
});

test('права: Марина не может менять чужое время, Алексей — подтверждать своё', async () => {
  const r1 = await call('PATCH', `/api/slots/${slotId}`, { cookie: marina, body: { start: '10:00' } });
  assert.equal(r1.status, 403);
  const r2 = await call('POST', `/api/slots/${slotId}/confirm`, { cookie: alex, body: {} });
  assert.equal(r2.status, 403);
  const r3 = await call('DELETE', `/api/slots/${slotId}`, { cookie: marina });
  assert.equal(r3.status, 403);
});

test('Марина подтверждает → Алексею приходит подтверждение', async () => {
  const r = await call('POST', `/api/slots/${slotId}/confirm`, { cookie: marina, body: {} });
  assert.equal(r.status, 200);
  assert.equal(r.data.slot.status, 'confirmed');
  assert.equal(r.data.notify[0].name, 'Алексей');
  assert.match(lastTo(A).text, /Марина: тренировка подтверждена/);
  const p = await call('GET', '/api/pending', { cookie: marina });
  assert.equal(p.data.slots.length, 0);
});

test('Алексей переносит время → подтверждение сбрасывается, Марине приходит «было/стало»', async () => {
  const r = await call('PATCH', `/api/slots/${slotId}`, {
    cookie: alex,
    body: { date: day(4), start: '19:00', end: '20:30' },
  });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.slot.status, 'free');
  assert.equal(r.data.slot.responderId, null);
  const msg = lastTo(B).text;
  assert.match(msg, /время тренировки изменено/);
  assert.match(msg, /Было: ~.*18:00–19:30~/);
  assert.match(msg, /Стало: \*.*19:00–20:30\*/);
});

test('Марина отказывается с комментарием', async () => {
  const r = await call('POST', `/api/slots/${slotId}/decline`, {
    cookie: marina,
    body: { comment: 'Работаю допоздна' },
  });
  assert.equal(r.data.slot.status, 'declined');
  assert.equal(r.data.slot.responseNote, 'Работаю допоздна');
  assert.match(lastTo(A).text, /Марина: не получится[\s\S]*Работаю допоздна/);
});

test('валидация: прошлое, конец раньше начала, мусор', async () => {
  const past = await call('POST', '/api/slots', { cookie: alex, body: { date: day(-1), start: '10:00', end: '11:00' } });
  assert.equal(past.status, 400);
  const order = await call('POST', '/api/slots', { cookie: alex, body: { date: day(1), start: '11:00', end: '10:00' } });
  assert.equal(order.status, 400);
  const junk = await call('POST', '/api/slots', { cookie: alex, body: { date: '2026-02-31', start: '25:00', end: 'x' } });
  assert.equal(junk.status, 400);
});

test('повтор каждую неделю создаёт несколько записей одним сообщением', async () => {
  const before = outbox().length;
  const r = await call('POST', '/api/slots', {
    cookie: marina,
    body: { date: day(1), start: '07:00', end: '08:00', repeatWeeks: 3 },
  });
  assert.equal(r.status, 201);
  assert.deepEqual(
    r.data.slots.map((s) => s.date),
    [day(1), day(8), day(15), day(22)],
  );
  assert.equal(outbox().length, before + 1);
  assert.match(lastTo(A).text, /каждую неделю, 4 раза?/);
});

test('удаление: партнёру приходит сообщение, в истории есть все действия', async () => {
  const r = await call('DELETE', `/api/slots/${slotId}`, { cookie: alex });
  assert.equal(r.status, 200);
  assert.match(lastTo(B).text, /Алексей: свободное время удалено/);
  const g = await call('GET', `/api/slots/${slotId}`, { cookie: alex });
  assert.equal(g.status, 404);

  const h = await call('GET', '/api/history', { cookie: marina });
  const actions = h.data.items.map((i) => i.action);
  for (const a of ['created', 'confirmed', 'updated', 'declined', 'deleted']) assert.ok(actions.includes(a), a);
});

test('напоминание перед подтверждённой тренировкой уходит обоим один раз', async () => {
  const create = await call('POST', '/api/slots', {
    cookie: alex,
    body: { date: day(2), start: '18:00', end: '19:00' },
  });
  const id = create.data.slots[0].id;
  await call('POST', `/api/slots/${id}/confirm`, { cookie: marina, body: {} });
  // подтверждено «давно»
  ctx.db.prepare('UPDATE slots SET updated_at = 0 WHERE id = ?').run(id);

  const start = zonedToUtc(day(2), '18:00', TZ);
  const before = outbox().length;
  assert.equal(await ctx.runReminders(start - 3 * 60 * 60 * 1000), 0, 'за 3 часа — рано');
  assert.equal(await ctx.runReminders(start - 90 * 60 * 1000), 1, 'за 1,5 часа — пора');
  assert.equal(outbox().length, before + 2);
  assert.match(lastTo(A).text, /Скоро тренировка/);
  assert.match(lastTo(B).text, /Алексей и Марина/);
  assert.equal(await ctx.runReminders(start - 60 * 60 * 1000), 0, 'повторно не шлём');
});

test('лента .ics для календаря телефона', async () => {
  const me = await call('GET', '/api/me', { cookie: marina });
  const path = new URL(me.data.icsUrl).pathname;
  const r = await call('GET', path);
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /text\/calendar/);
  assert.match(r.data, /BEGIN:VCALENDAR/);
  assert.match(r.data, /STATUS:CONFIRMED/);
  assert.match(r.data, /DTSTART:\d{8}T\d{6}Z/);
  const bad = await call('GET', path.replace(/-[a-f0-9]{4}/, '-0000'));
  assert.equal(bad.status, 404);
});

test('живые обновления (SSE): вкладка партнёра получает событие', async () => {
  const ac = new AbortController();
  const res = await fetch(base + '/api/events', { headers: { Cookie: marina }, signal: ac.signal });
  assert.equal(res.status, 200);
  const reader = res.body.getReader();
  const got = (async () => {
    let buf = '';
    while (!buf.includes('event: change')) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += new TextDecoder().decode(value);
    }
    return buf;
  })();
  await call('POST', '/api/slots', { cookie: alex, body: { date: day(5), start: '12:00', end: '13:00' } });
  const buf = await got;
  assert.match(buf, /event: change\ndata: \{"by":\d+\}/);
  ac.abort();
});

test('выход завершает сессию', async () => {
  const r = await call('POST', '/api/auth/logout', { cookie: alex, body: {} });
  assert.equal(r.status, 200);
  const me = await call('GET', '/api/me', { cookie: alex });
  assert.equal(me.status, 401);
});
