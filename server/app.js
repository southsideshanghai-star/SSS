import express from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { normalizePhone, isValidPhone } from './config.js';
import { openDb, syncUsers, getSecret, transaction } from './db.js';
import { addDays, isValidDate, todayIn, toMinutes, zonedToUtc } from './dates.js';
import { createHub } from './events.js';
import { buildIcs } from './ics.js';
import * as M from './messages.js';
import { createWhatsApp } from './whatsapp.js';

const PUBLIC_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');

const SESSION_TTL = 180 * 24 * 60 * 60 * 1000; // 180 дней
const CODE_TTL = 10 * 60 * 1000;
const CODE_RESEND = 60 * 1000;
const CODE_MAX_ATTEMPTS = 5;
const MAX_REPEAT_WEEKS = 12;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const badRequest = (msg) => new HttpError(400, msg);

function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    try {
      out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
    } catch {
      /* битая cookie — пропускаем */
    }
  }
  return out;
}

function safeEqual(a, b) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

/** Простой ограничитель частоты запросов по IP (в памяти). */
function rateLimit({ windowMs, max }) {
  const hits = new Map();
  setInterval(() => {
    const now = Date.now();
    for (const [ip, h] of hits) if (h.reset < now) hits.delete(ip);
  }, windowMs).unref();
  return (req, res, next) => {
    const now = Date.now();
    const h = hits.get(req.ip) ?? { count: 0, reset: now + windowMs };
    if (h.reset < now) Object.assign(h, { count: 0, reset: now + windowMs });
    h.count++;
    hits.set(req.ip, h);
    if (h.count > max) return next(new HttpError(429, 'Слишком много попыток, подождите несколько минут'));
    next();
  };
}

function normalizeTime(t) {
  const s = String(t ?? '');
  return /^\d{2}:\d{2}(:\d{2})?$/.test(s) ? s.slice(0, 5) : s;
}

function validateSlot(body) {
  const date = String(body.date ?? '');
  const start = normalizeTime(body.start);
  const end = normalizeTime(body.end);
  if (!isValidDate(date)) throw badRequest('Укажите корректную дату');
  const re = /^([01]\d|2[0-3]):[0-5]\d$/;
  if (!re.test(start) || !re.test(end)) throw badRequest('Укажите время в формате ЧЧ:ММ');
  if (toMinutes(end) <= toMinutes(start)) throw badRequest('Время окончания должно быть позже начала');
  const note = String(body.note ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200);
  return { date, start, end, note };
}

const slotOut = (s) => ({
  id: s.id,
  ownerId: s.owner_id,
  date: s.date,
  start: s.start_time,
  end: s.end_time,
  note: s.note,
  status: s.status,
  responderId: s.responder_id,
  responseNote: s.response_note,
  createdAt: s.created_at,
  updatedAt: s.updated_at,
});

const userOut = (u) => ({ id: u.id, name: u.name, phone: u.phone, color: u.color });

export function createApp(cfg, { log = console, whatsapp } = {}) {
  const db = openDb(cfg.dbPath);
  syncUsers(db, cfg.users);
  const secret = cfg.secret || getSecret(db);
  const wa = whatsapp ?? createWhatsApp(cfg.whatsapp, log);
  const hub = createHub();
  const tz = cfg.timezone;
  const hmac = (s) => crypto.createHmac('sha256', secret).update(s).digest('hex');
  const icsToken = (userId) => hmac(`ics:${userId}`).slice(0, 32);
  const slotLink = (id) => `${cfg.baseUrl}/?slot=${id}`;
  const baseHost = new URL(cfg.baseUrl).host;

  const q = {
    activeUsers: db.prepare('SELECT * FROM users WHERE active = 1 ORDER BY color'),
    userByPhone: db.prepare('SELECT * FROM users WHERE phone = ? AND active = 1'),
    userById: db.prepare('SELECT * FROM users WHERE id = ?'),
    sessionUser: db.prepare(
      `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > ? AND u.active = 1`,
    ),
    insertSession: db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)'),
    deleteSession: db.prepare('DELETE FROM sessions WHERE token_hash = ?'),
    getCode: db.prepare('SELECT * FROM login_codes WHERE phone = ?'),
    upsertCode: db.prepare(
      `INSERT INTO login_codes (phone, code_hash, expires_at, attempts, sent_at) VALUES (?, ?, ?, 0, ?)
       ON CONFLICT(phone) DO UPDATE SET code_hash = excluded.code_hash, expires_at = excluded.expires_at,
         attempts = 0, sent_at = excluded.sent_at`,
    ),
    incAttempts: db.prepare('UPDATE login_codes SET attempts = attempts + 1 WHERE phone = ?'),
    deleteCode: db.prepare('DELETE FROM login_codes WHERE phone = ?'),
    cleanup: db.prepare('DELETE FROM sessions WHERE expires_at < ?'),
    cleanupCodes: db.prepare('DELETE FROM login_codes WHERE expires_at < ?'),

    slotById: db.prepare('SELECT * FROM slots WHERE id = ?'),
    slotsBetween: db.prepare('SELECT * FROM slots WHERE date BETWEEN ? AND ? ORDER BY date, start_time'),
    pending: db.prepare(
      `SELECT * FROM slots WHERE owner_id != ? AND status = 'free' AND date >= ?
       ORDER BY date, start_time LIMIT 50`,
    ),
    insertSlot: db.prepare(
      `INSERT INTO slots (owner_id, date, start_time, end_time, note, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ),
    updateSlotTime: db.prepare(
      `UPDATE slots SET date = ?, start_time = ?, end_time = ?, note = ?, status = 'free',
         responder_id = NULL, response_note = '', reminded = 0, updated_at = ? WHERE id = ?`,
    ),
    updateSlotNote: db.prepare('UPDATE slots SET note = ?, updated_at = ? WHERE id = ?'),
    setStatus: db.prepare(
      'UPDATE slots SET status = ?, responder_id = ?, response_note = ?, updated_at = ? WHERE id = ?',
    ),
    deleteSlot: db.prepare('DELETE FROM slots WHERE id = ?'),
    reminderCandidates: db.prepare(
      "SELECT * FROM slots WHERE status = 'confirmed' AND reminded = 0 AND date BETWEEN ? AND ?",
    ),
    markReminded: db.prepare('UPDATE slots SET reminded = 1 WHERE id = ?'),
    icsSlots: db.prepare("SELECT * FROM slots WHERE status != 'declined' AND date >= ? ORDER BY date, start_time"),

    insertHistory: db.prepare(
      'INSERT INTO history (user_id, action, slot_id, data, created_at) VALUES (?, ?, ?, ?, ?)',
    ),
    history: db.prepare('SELECT * FROM history ORDER BY id DESC LIMIT ?'),
    pruneHistory: db.prepare('DELETE FROM history WHERE id <= (SELECT MAX(id) FROM history) - 1000'),
  };

  const usersMap = () => new Map(q.activeUsers.all().map((u) => [u.id, u]));

  function logHistory(userId, action, slot, extra = {}) {
    const data = { date: slot.date, start: slot.start_time, end: slot.end_time, note: slot.note, ...extra };
    q.insertHistory.run(userId, action, slot.id, JSON.stringify(data), Date.now());
  }

  /** Отправляет сообщение; если WhatsApp не подключён — возвращает ссылку wa.me для ручной отправки. */
  async function deliver(user, text) {
    const waLink = `https://wa.me/${user.phone}?text=${encodeURIComponent(text)}`;
    const base = { userId: user.id, name: user.name };
    if (!wa.live) {
      await wa.send(user.phone, text);
      return { ...base, sent: false, waLink };
    }
    try {
      await wa.send(user.phone, text);
      return { ...base, sent: true };
    } catch (err) {
      log.error(`[whatsapp] не удалось отправить сообщение +${user.phone}: ${err.message}`);
      return { ...base, sent: false, error: 'Не удалось отправить сообщение', waLink };
    }
  }

  function notifyOthers(actor, text) {
    const others = q.activeUsers.all().filter((u) => u.id !== actor.id);
    return Promise.all(others.map((u) => deliver(u, text)));
  }

  function changed(actor) {
    hub.broadcast('change', { by: actor.id });
  }

  function currentUser(req) {
    const token = parseCookies(req.headers.cookie).sid;
    if (!token) return null;
    return q.sessionUser.get(hmac(`sid:${token}`), Date.now()) ?? null;
  }

  function requireUser(req, res, next) {
    const user = currentUser(req);
    if (!user) return next(new HttpError(401, 'Нужно войти'));
    req.user = user;
    next();
  }

  function getSlot(id) {
    const slot = /^\d+$/.test(String(id)) ? q.slotById.get(Number(id)) : null;
    if (!slot) throw new HttpError(404, 'Запись не найдена — возможно, её уже удалили');
    return slot;
  }

  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use((req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'same-origin',
      'X-Frame-Options': 'DENY',
    });
    next();
  });

  // Защита от CSRF: изменяющие запросы — только JSON и только со своего сайта.
  app.use('/api', (req, res, next) => {
    if (req.method === 'GET' || req.method === 'HEAD') return next();
    const origin = req.get('origin');
    if (origin) {
      let host = '';
      try {
        host = new URL(origin).host;
      } catch {
        /* ignore */
      }
      if (host !== req.get('host') && host !== baseHost) return next(new HttpError(403, 'Запрос с чужого сайта'));
    }
    if (req.method !== 'DELETE' && !req.is('application/json')) {
      return next(new HttpError(415, 'Ожидается JSON'));
    }
    next();
  });
  app.use(express.json({ limit: '16kb' }));

  // ───────────── Вход через WhatsApp ─────────────
  const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 30 });

  app.post('/api/auth/request-code', authLimiter, async (req, res) => {
    const phone = normalizePhone(req.body?.phone);
    if (!isValidPhone(phone)) throw badRequest('Введите номер в международном формате, например +7 900 123-45-67');
    const user = q.userByPhone.get(phone);
    if (!user) throw new HttpError(403, 'Этот номер не добавлен в календарь');

    const now = Date.now();
    const existing = q.getCode.get(phone);
    if (existing && now - existing.sent_at < CODE_RESEND) {
      const wait = Math.ceil((CODE_RESEND - (now - existing.sent_at)) / 1000);
      throw new HttpError(429, `Код уже отправлен. Повторить можно через ${wait} с`);
    }

    const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
    q.upsertCode.run(phone, hmac(`code:${phone}:${code}`), now + CODE_TTL, now);

    const result = await deliver(user, M.loginCode(code));
    if (wa.live && !result.sent) {
      q.deleteCode.run(phone);
      throw new HttpError(502, 'Не удалось отправить код в WhatsApp. Попробуйте ещё раз позже');
    }
    const out = { ok: true, live: wa.live };
    if (cfg.devShowCode) out.devCode = code;
    res.json(out);
  });

  app.post('/api/auth/verify', authLimiter, (req, res) => {
    const phone = normalizePhone(req.body?.phone);
    const code = String(req.body?.code ?? '').replace(/\D/g, '');
    const row = q.getCode.get(phone);
    const now = Date.now();
    if (!row || row.expires_at < now) throw badRequest('Код истёк или не запрашивался — запросите новый');
    if (row.attempts >= CODE_MAX_ATTEMPTS) {
      q.deleteCode.run(phone);
      throw new HttpError(429, 'Слишком много попыток — запросите новый код');
    }
    if (!safeEqual(row.code_hash, hmac(`code:${phone}:${code}`))) {
      q.incAttempts.run(phone);
      throw badRequest('Неверный код');
    }
    q.deleteCode.run(phone);
    const user = q.userByPhone.get(phone);
    if (!user) throw new HttpError(403, 'Этот номер не добавлен в календарь');

    const token = crypto.randomBytes(32).toString('base64url');
    q.insertSession.run(hmac(`sid:${token}`), user.id, now, now + SESSION_TTL);
    res.cookie('sid', token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: cfg.secureCookies,
      maxAge: SESSION_TTL,
      path: '/',
    });
    res.json({ ok: true });
  });

  app.post('/api/auth/logout', (req, res) => {
    const token = parseCookies(req.headers.cookie).sid;
    if (token) q.deleteSession.run(hmac(`sid:${token}`));
    res.clearCookie('sid', { path: '/' });
    res.json({ ok: true });
  });

  app.get('/api/me', requireUser, (req, res) => {
    res.json({
      me: userOut(req.user),
      users: q.activeUsers.all().map(userOut),
      timezone: tz,
      today: todayIn(tz),
      whatsapp: { provider: wa.provider, live: wa.live },
      reminderMinutes: cfg.reminderMinutes,
      icsUrl: `${cfg.baseUrl}/calendar/${req.user.id}-${icsToken(req.user.id)}.ics`,
    });
  });

  app.get('/api/events', requireUser, (req, res) => hub.add(req, res, req.user.id));

  // ───────────── Слоты ─────────────
  app.get('/api/slots', requireUser, (req, res) => {
    const { from, to } = req.query;
    if (!isValidDate(from) || !isValidDate(to) || to < from) throw badRequest('Неверный диапазон дат');
    if (to > addDays(from, 62)) throw badRequest('Слишком большой диапазон дат');
    res.json({ slots: q.slotsBetween.all(from, to).map(slotOut) });
  });

  app.get('/api/slots/:id', requireUser, (req, res) => {
    res.json({ slot: slotOut(getSlot(req.params.id)) });
  });

  app.get('/api/pending', requireUser, (req, res) => {
    res.json({ slots: q.pending.all(req.user.id, todayIn(tz)).map(slotOut) });
  });

  app.post('/api/slots', requireUser, async (req, res) => {
    const input = validateSlot(req.body ?? {});
    if (input.date < todayIn(tz)) throw badRequest('Нельзя добавить время в прошлом');
    const repeat = Math.min(MAX_REPEAT_WEEKS, Math.max(0, Math.trunc(Number(req.body.repeatWeeks) || 0)));
    const now = Date.now();

    const created = transaction(db, () => {
      const rows = [];
      for (let i = 0; i <= repeat; i++) {
        const r = q.insertSlot.run(req.user.id, addDays(input.date, 7 * i), input.start, input.end, input.note, now, now);
        rows.push(q.slotById.get(r.lastInsertRowid));
      }
      logHistory(req.user.id, 'created', rows[0], { count: rows.length, lastDate: rows.at(-1).date });
      return rows;
    });

    changed(req.user);
    const out = created.map(slotOut);
    const notify = await notifyOthers(req.user, M.created(req.user.name, out, slotLink(out[0].id)));
    res.status(201).json({ slots: out, notify });
  });

  app.patch('/api/slots/:id', requireUser, async (req, res) => {
    const slot = getSlot(req.params.id);
    if (slot.owner_id !== req.user.id) throw new HttpError(403, 'Изменять можно только своё время');
    const input = validateSlot({
      date: slot.date,
      start: slot.start_time,
      end: slot.end_time,
      note: slot.note,
      ...req.body,
    });
    const timeChanged = input.date !== slot.date || input.start !== slot.start_time || input.end !== slot.end_time;
    const noteChanged = input.note !== slot.note;
    if (!timeChanged && !noteChanged) return res.json({ slot: slotOut(slot), notify: [] });
    if (timeChanged && input.date < todayIn(tz)) throw badRequest('Нельзя перенести время в прошлое');

    const now = Date.now();
    if (timeChanged) q.updateSlotTime.run(input.date, input.start, input.end, input.note, now, slot.id);
    else q.updateSlotNote.run(input.note, now, slot.id);
    const updated = q.slotById.get(slot.id);
    const prev = timeChanged ? { date: slot.date, start: slot.start_time, end: slot.end_time } : null;
    logHistory(req.user.id, 'updated', updated, { prev, wasStatus: slot.status });

    changed(req.user);
    const out = slotOut(updated);
    const notify = await notifyOthers(req.user, M.updated(req.user.name, out, prev, slotLink(slot.id)));
    res.json({ slot: out, notify });
  });

  app.post('/api/slots/:id/confirm', requireUser, async (req, res) => {
    const slot = getSlot(req.params.id);
    if (slot.owner_id === req.user.id) throw new HttpError(403, 'Своё время подтверждает партнёр');
    if (slot.status === 'confirmed') return res.json({ slot: slotOut(slot), notify: [] });

    q.setStatus.run('confirmed', req.user.id, '', Date.now(), slot.id);
    const updated = q.slotById.get(slot.id);
    logHistory(req.user.id, 'confirmed', updated);

    changed(req.user);
    const out = slotOut(updated);
    const notify = await notifyOthers(req.user, M.confirmed(req.user.name, out, slotLink(slot.id)));
    res.json({ slot: out, notify });
  });

  app.post('/api/slots/:id/decline', requireUser, async (req, res) => {
    const slot = getSlot(req.params.id);
    if (slot.owner_id === req.user.id) throw new HttpError(403, 'Своё время можно удалить или изменить');
    const comment = String(req.body?.comment ?? '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 200);

    q.setStatus.run('declined', req.user.id, comment, Date.now(), slot.id);
    const updated = q.slotById.get(slot.id);
    logHistory(req.user.id, 'declined', updated, { comment, wasStatus: slot.status });

    changed(req.user);
    const out = slotOut(updated);
    const notify = await notifyOthers(req.user, M.declined(req.user.name, out, comment, slotLink(slot.id)));
    res.json({ slot: out, notify });
  });

  app.delete('/api/slots/:id', requireUser, async (req, res) => {
    const slot = getSlot(req.params.id);
    if (slot.owner_id !== req.user.id) throw new HttpError(403, 'Удалять можно только своё время');
    q.deleteSlot.run(slot.id);
    logHistory(req.user.id, 'deleted', slot, { wasStatus: slot.status });

    changed(req.user);
    let notify = [];
    if (slot.date >= todayIn(tz)) {
      notify = await notifyOthers(req.user, M.deleted(req.user.name, slotOut(slot), slot.status === 'confirmed'));
    }
    res.json({ ok: true, notify });
  });

  app.get('/api/history', requireUser, (req, res) => {
    const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 60));
    const items = q.history.all(limit).map((h) => ({
      id: h.id,
      userId: h.user_id,
      action: h.action,
      slotId: h.slot_id,
      data: JSON.parse(h.data),
      createdAt: h.created_at,
    }));
    res.json({ items });
  });

  app.use('/api', (req, res, next) => next(new HttpError(404, 'Не найдено')));

  // ───────────── Подписка на календарь (.ics) ─────────────
  app.get('/calendar/:file', (req, res, next) => {
    const m = /^(\d+)-([a-f0-9]{32})\.ics$/.exec(req.params.file);
    if (!m || !safeEqual(m[2], icsToken(Number(m[1])))) return next(new HttpError(404, 'Не найдено'));
    const body = buildIcs({
      slots: q.icsSlots.all(addDays(todayIn(tz), -60)),
      usersById: usersMap(),
      tz,
      baseUrl: cfg.baseUrl,
      host: baseHost,
    });
    res.set('Content-Type', 'text/calendar; charset=utf-8');
    res.set('Cache-Control', 'no-cache');
    res.send(body);
  });

  app.get('/healthz', (req, res) => res.json({ ok: true }));

  app.use(express.static(PUBLIC_DIR));

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    let status = err.status || err.statusCode || 500;
    let message = err.message;
    if (err.type === 'entity.parse.failed') message = 'Некорректный JSON';
    else if (err.type === 'entity.too.large') message = 'Слишком большой запрос';
    if (status >= 500) {
      log.error(err);
      message = 'Внутренняя ошибка сервера';
    }
    if (req.path.startsWith('/api')) res.status(status).json({ error: message });
    else res.status(status).type('text').send(message);
  });

  // ───────────── Напоминания ─────────────
  async function runReminders(now = Date.now()) {
    q.cleanup.run(now);
    q.cleanupCodes.run(now);
    q.pruneHistory.run();
    if (!cfg.reminderMinutes) return 0;

    const windowMs = cfg.reminderMinutes * 60 * 1000;
    const today = todayIn(tz, now);
    const horizon = addDays(today, Math.ceil(cfg.reminderMinutes / 1440) + 1);
    const users = usersMap();
    let count = 0;

    for (const s of q.reminderCandidates.all(addDays(today, -1), horizon)) {
      const start = zonedToUtc(s.date, s.start_time, tz);
      if (start <= now || start - now > windowMs) continue;
      q.markReminded.run(s.id);
      // Если тренировку подтвердили/изменили уже внутри окна напоминания — напоминать незачем.
      if (s.updated_at > start - windowMs) continue;
      const participants = [s.owner_id, s.responder_id].map((id) => users.get(id)).filter(Boolean);
      const text = M.reminder(slotOut(s), participants.map((u) => u.name), today, slotLink(s.id));
      await Promise.all(participants.map((u) => deliver(u, text)));
      count++;
    }
    return count;
  }

  return {
    app,
    db,
    wa,
    hub,
    runReminders,
    close() {
      hub.close();
      db.close();
    },
  };
}
