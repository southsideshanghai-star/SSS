// Тренировки вдвоём — сайт без сервера: страница на GitHub Pages, общая база Firebase,
// уведомления: после каждого изменения сайт открывает WhatsApp с готовым сообщением партнёру.
(() => {
  'use strict';
  const APP_VERSION = '2026-12-01 · 8';

  const FIREBASE_VERSION = '10.12.2';
  const HOUR_START = 6;
  const HOUR_END = 24;
  const MOBILE = window.matchMedia('(max-width: 760px)');
  const WD = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
  const ICON_CHAT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"><path d="M20.5 11.6a8.4 8.4 0 0 1-12.4 7.4L3.5 20.5l1.5-4.4a8.4 8.4 0 1 1 15.5-4.5z"/></svg>';
  const ICON_CLOSE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';

  // Группы мышц: ключ хранится в базе, название — на экране.
  const MUSCLES = [['chest', 'Грудь'], ['back', 'Спина'], ['legs', 'Ноги'], ['shoulders', 'Плечи'], ['arms', 'Руки'], ['abs', 'Пресс'], ['cardio', 'Кардио'], ['stretch', 'Растяжка']];
  const MUSCLE_NAME = Object.fromEntries(MUSCLES);
  // Для старых записей без отметок — угадываем по заметке.
  const MUSCLE_HINTS = [['chest', /груд|жим леж|жим лёж/i], ['back', /спин|тяг/i], ['legs', /ног|присед|ягодиц/i], ['shoulders', /плеч|дельт/i], ['arms', /рук|бицеп|трицеп/i], ['abs', /пресс/i], ['cardio', /кардио|бег|дорожк|велос|эллипс/i], ['stretch', /растяж|йог|мобил/i]];
  const musclesOf = (s) => (s.muscles && s.muscles.length ? s.muscles : MUSCLE_HINTS.filter(([, re]) => re.test(s.note || '')).map(([k]) => k));
  const musclesLabel = (arr) => (arr || []).map((k) => MUSCLE_NAME[k]).filter(Boolean).join(', ');
  const sortMuscles = (arr) => MUSCLES.map(([k]) => k).filter((k) => arr.includes(k));

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const newId = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const randomCode = (n) => {
    const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
    const bytes = crypto.getRandomValues(new Uint8Array(n));
    return [...bytes].map((b) => abc[b % abc.length]).join('');
  };
  const LS = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch { /* недоступно */ } },
    del(k) { try { localStorage.removeItem(k); } catch { /* недоступно */ } },
  };

  // ───────── даты ─────────
  const addDays = (d, n) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const weekStartOf = (d) => addDays(d, -((new Date(d + 'T00:00:00Z').getUTCDay() + 6) % 7));
  const today = () => { const n = new Date(); return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`; };
  const nowMinutes = () => { const n = new Date(); return n.getHours() * 60 + n.getMinutes(); };
  const toMin = (t) => { const [h, m] = String(t).split(':').map(Number); return h * 60 + m; };
  const fromMin = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  const fmt = (d, o) => new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC', ...o }).format(new Date(d + 'T00:00:00Z'));
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const fmtShort = (d) => fmt(d, { weekday: 'short', day: 'numeric', month: 'short' });
  const fmtLong = (d) => cap(fmt(d, { weekday: 'long', day: 'numeric', month: 'long' }));
  const fmtMsg = (d) => fmt(d, { weekday: 'short', day: 'numeric', month: 'long' });
  const when = (s) => `${fmtShort(s.date)}, ${s.start}–${s.end}`;
  const whenMsg = (s) => `${fmtMsg(s.date)}, ${s.start}–${s.end}`;
  const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
  const isTime = (s) => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);

  function relDay(d) {
    const t = today();
    if (d === t) return 'Сегодня';
    if (d === addDays(t, 1)) return 'Завтра';
    if (d === addDays(t, -1)) return 'Вчера';
    return null;
  }
  function plural(n, one, few, many) {
    const a = n % 10, b = n % 100;
    if (a === 1 && b !== 11) return one;
    if (a >= 2 && a <= 4 && (b < 12 || b > 14)) return few;
    return many;
  }
  function rangeLabel(start) {
    const end = addDays(start, 6);
    const year = end.slice(0, 4) !== today().slice(0, 4) || start.slice(0, 4) !== end.slice(0, 4) ? ' ' + end.slice(0, 4) : '';
    if (start.slice(0, 7) === end.slice(0, 7)) return `${Number(start.slice(8))}–${fmt(end, { day: 'numeric', month: 'long' })}${year}`;
    return `${fmt(start, { day: 'numeric', month: 'short' })} – ${fmt(end, { day: 'numeric', month: 'short' })}${year}`;
  }
  function timeAgo(ms) {
    const diff = (Date.now() - ms) / 1000;
    if (diff < 60) return 'только что';
    if (diff < 3600) return `${Math.floor(diff / 60)} мин назад`;
    if (diff < 86400 && new Date(ms).toDateString() === new Date().toDateString()) return `${Math.floor(diff / 3600)} ч назад`;
    return new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(ms));
  }

  // ───────── адрес: #c=<код календаря>&slot=<id> ─────────
  function hashParams() { return new URLSearchParams((location.hash || '').replace(/^#/, '')); }
  const baseUrl = () => location.origin + location.pathname;
  const calendarLink = () => `${baseUrl()}#c=${S.calId}`;
  const slotLink = (id) => `${calendarLink()}&slot=${id}`;

  // ───────── состояние ─────────
  const S = {
    db: null,
    calId: null,
    meKey: null,
    members: new Map(),
    slots: [],
    history: [],
    loaded: { members: false, slots: false, history: false },
    fatal: '',
    stale: false,
    weekStart: weekStartOf(today()),
    day: today(),
    modal: null,
    scrollPending: true,
    scrollTarget: null,
    lastSeen: 0,
    whoShown: false,
    pruned: false,
    pendingSlot: null,
    flashId: null,
    unsub: [],
    view: 'calendar',
    statsMonth: today().slice(0, 7),
    statsCache: new Map(),
    statsSeq: 0,
  };

  const me = () => (S.meKey ? S.members.get(S.meKey) : null);
  const member = (k) => S.members.get(k);
  const nameOf = (k) => member(k)?.name || 'Участник';
  const colorClass = (k) => `c${(member(k)?.color ?? 0) % 4}`;
  const others = () => [...S.members.entries()].filter(([k]) => k !== S.meKey).map(([k, m]) => ({ key: k, ...m }));
  const findSlot = (id) => S.slots.find((s) => s.id === id);
  // В режиме Chrome «Версия для ПК» телефон представляется компьютером с Linux — узнаём его по сенсорному экрану.
  const isAndroid = () => /Android/i.test(navigator.userAgent)
    || navigator.userAgentData?.platform === 'Android'
    || (/Linux/i.test(navigator.userAgent) && !/CrOS/i.test(navigator.userAgent) && navigator.maxTouchPoints > 0);
  const isIOS = () => /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));
  // Если на Android стоят оба WhatsApp, ссылка wa.me может открыть Business. Поэтому на Android
  // открываем нужное приложение напрямую (по умолчанию — обычный WhatsApp), а wa.me — запасной вариант.
  const WA_PACKAGES = { normal: 'com.whatsapp', business: 'com.whatsapp.w4b' };
  const waApp = () => (LS.get('gymcal:waApp') === 'business' ? 'business' : 'normal');
  function waLink(phone, text) {
    const digits = String(phone || '').replace(/\D/g, '');
    const web = `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
    if (!isAndroid()) return web;
    const query = `${digits ? `phone=${digits}&` : ''}text=${encodeURIComponent(text)}`;
    return `intent://send?${query}#Intent;scheme=whatsapp;package=${WA_PACKAGES[waApp()]};S.browser_fallback_url=${encodeURIComponent(web)};end`;
  }
  const linkTarget = (href) => (String(href).startsWith('intent:') ? '' : ' target="_blank" rel="noopener"');
  const meStorageKey = () => `gymcal:${S.calId}:me`;

  // ───────── WhatsApp ─────────
  // Сообщение уходит с WhatsApp самого человека: сайт открывает чат с партнёром и готовым текстом,
  // остаётся нажать «Отправить». Поэтому тексты — от первого лица.
  const linkLine = (id, label) => `\n\n${label ? label + ' 👉 ' : ''}${slotLink(id)}`;
  const noteLine = (n) => (n ? `\n📝 ${n}` : '');
  const muscleLine = (s) => { const l = musclesLabel(s.muscles); return l ? `\n💪 ${l}` : ''; };
  const MSG = {
    created: (list) => {
      const s = list[0];
      let t = `🏋️ Предлагаю тренировку\n*${whenMsg(s)}*`;
      if (list.length > 1) t += `\n🔁 каждую неделю, ${list.length} ${plural(list.length, 'раз', 'раза', 'раз')} (до ${fmt(list[list.length - 1].date, { day: 'numeric', month: 'long' })})`;
      return t + muscleLine(s) + noteLine(s.note) + linkLine(s.id, 'Подтверди или откажись тут');
    },
    updated: (s, prev) => prev
      ? `✏️ Тренировка перенесена\nБыло: ~${whenMsg(prev)}~\nСтало: *${whenMsg(s)}*${muscleLine(s)}${noteLine(s.note)}${linkLine(s.id, 'Подтверди новое время тут')}`
      : `✏️ Изменение в тренировке\n*${whenMsg(s)}*${noteLine(s.note || 'заметка удалена')}${linkLine(s.id, 'Посмотреть')}`,
    confirmed: (s) => `✅ Подтверждаю тренировку\n*${whenMsg(s)}*${muscleLine(s)}${noteLine(s.note)}\n\nДо встречи в зале! 💪${linkLine(s.id)}`,
    declined: (s, c) => `❌ Не смогу на тренировку\n${whenMsg(s)}${c ? `\n💬 ${c}` : ''}${linkLine(s.id, 'Предложи другое время тут')}`,
    deleted: (s, wasConfirmed) => `🗑 ${wasConfirmed ? 'Отменяю тренировку' : 'Убираю своё свободное время'}\n~${whenMsg(s)}~\n\nКалендарь 👉 ${calendarLink()}`,
    about: (s) => `🏋️ Про тренировку *${whenMsg(s)}*${linkLine(s.id)}`,
  };

  const isPhone = () => isAndroid() || isIOS();

  /** Ссылка на чат с партнёром и готовым текстом. Если номера партнёра ещё нет — WhatsApp предложит выбрать контакт. */
  function partnerChatLink(message) {
    const partner = others().find((p) => p.phone);
    return waLink(partner ? partner.phone : '', message);
  }

  /** Открыть WhatsApp. Вызывать прямо из нажатия кнопки (до любых await), иначе браузер заблокирует переход.
   *  На телефоне ссылка wa.me открывает приложение WhatsApp, а календарь остаётся на месте;
   *  на компьютере WhatsApp открывается в новой вкладке. */
  function openWhatsApp(message) {
    const url = partnerChatLink(message);
    if (!isPhone() && !url.startsWith('intent:')) {
      const w = window.open(url, '_blank');
      if (w) { try { w.opener = null; } catch { /* ignore */ } return url; }
    }
    location.href = url;
    return url;
  }

  // ───────── всплывающие сообщения ─────────
  function toast(text, { sub, actions = [], timeout = 5000 } = {}) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.innerHTML = `<div class="toast-text"><span>${esc(text)}</span>${sub ? `<small>${esc(sub)}</small>` : ''}</div>${actions
      .map((a, i) => (a.href
        ? `<a class="toast-action" href="${esc(a.href)}"${linkTarget(a.href)}>${ICON_CHAT}${esc(a.label)}</a>`
        : `<button class="toast-action alt" type="button" data-i="${i}">${esc(a.label)}</button>`))
      .join('')}<button class="toast-x" type="button" aria-label="Закрыть">×</button>`;
    const remove = () => el.remove();
    $('.toast-x', el).onclick = remove;
    $$('.toast-action', el).forEach((a) => a.addEventListener('click', () => {
      const act = actions[Number(a.dataset.i)];
      if (a.dataset.i !== undefined && act?.onClick) act.onClick();
      setTimeout(remove, 400);
    }));
    $('#toasts').append(el);
    while ($('#toasts').children.length > 3) $('#toasts').firstChild.remove();
    setTimeout(remove, timeout);
  }

  /** Подсказка после действия: WhatsApp уже открыт; кнопка — если он не открылся. */
  function afterAction(done, url, { remind } = {}) {
    const partner = others().find((p) => p.phone);
    const actions = [{ label: 'WhatsApp ещё раз', href: url }];
    if (remind) actions.push({ label: '⏰ Напомнить мне', onClick: () => addReminder(remind) });
    toast(done, {
      sub: partner ? 'Открыт WhatsApp с готовым сообщением партнёру — нажмите «Отправить».' : 'Открыт WhatsApp — выберите партнёра и отправьте сообщение.',
      actions,
      timeout: remind ? 20000 : 12000,
    });
  }

  // ───────── напоминание: событие в календаре телефона ─────────
  // Без своего сервера сайт не может сам прислать сообщение в нужный момент, а календарь телефона — может.
  const localDate = (date, time) => { const [y, m, d] = date.split('-').map(Number); const [hh, mm] = time.split(':').map(Number); return new Date(y, m - 1, d, hh, mm); };
  const trainingTitle = (s) => `🏋️ Тренировка: ${[nameOf(s.ownerKey), s.responderKey ? nameOf(s.responderKey) : ''].filter(Boolean).join(' + ')}`;
  const trainingDetails = (s) => [musclesLabel(musclesOf(s)) && `💪 ${musclesLabel(musclesOf(s))}`, s.note, slotLink(s.id)].filter(Boolean).join('\n');

  function icsFor(s) {
    const stamp = (dt) => dt.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    const txt = (t) => String(t).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
    return [
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Gym Calendar//RU', 'METHOD:PUBLISH', 'BEGIN:VEVENT',
      `UID:${s.id}@gym-calendar`, `DTSTAMP:${stamp(new Date())}`,
      `DTSTART:${stamp(localDate(s.date, s.start))}`, `DTEND:${stamp(localDate(s.date, s.end))}`,
      `SUMMARY:${txt(trainingTitle(s))}`, `DESCRIPTION:${txt(trainingDetails(s))}`, `URL:${slotLink(s.id)}`,
      'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Через час тренировка', 'TRIGGER:-PT1H', 'END:VALARM',
      'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Через 15 минут тренировка', 'TRIGGER:-PT15M', 'END:VALARM',
      'END:VEVENT', 'END:VCALENDAR',
    ].join('\r\n');
  }

  function androidCalendarIntent(s) {
    const e = encodeURIComponent;
    return `intent:#Intent;action=android.intent.action.INSERT;type=vnd.android.cursor.item/event;S.title=${e(trainingTitle(s))};l.beginTime=${localDate(s.date, s.start).getTime()};l.endTime=${localDate(s.date, s.end).getTime()};S.description=${e(trainingDetails(s))};S.browser_fallback_url=${e(gcalLink(s))};end`;
  }

  /** Добавить тренировку в календарь телефона — он сам напомнит перед ней. Вызывать из нажатия. */
  function addReminder(s) {
    if (isIOS()) {
      const url = URL.createObjectURL(new Blob([icsFor(s)], { type: 'text/calendar;charset=utf-8' }));
      location.href = url;
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      toast('Добавьте событие в календарь', { sub: 'iPhone напомнит за час и за 15 минут до тренировки.' });
    } else if (isAndroid()) {
      location.href = androidCalendarIntent(s);
      toast('Сохраните событие в календаре', { sub: 'Календарь телефона напомнит перед тренировкой — время напоминания можно поменять в событии.' });
    } else {
      const w = window.open(gcalLink(s), '_blank');
      if (!w) location.href = gcalLink(s);
    }
  }

  // ───────── запись в базу ─────────
  async function write(fn, { ref } = {}) {
    if (!S.db) throw new Error('База недоступна.');
    // Firestore применяет запись сразу на экране, а подтверждение сервера может задержаться (плохая связь).
    // Ждём его не дольше 6 секунд: дальше запись досинхронизируется сама.
    const attempt = () => Promise.race([fn().then(() => 'ok'), sleep(6000).then(() => 'timeout')]);
    try {
      const r = await attempt();
      if (r === 'timeout' && Date.now() - (S.offlineToastAt || 0) > 15000) {
        S.offlineToastAt = Date.now();
        toast('Слабая связь с базой', { sub: 'Изменение уже сохранено на этом устройстве и отправится, когда появится интернет.' });
      }
    } catch (e) {
      const code = e?.code || '';
      if (code === 'unavailable') {
        await sleep(500 + Math.random() * 800);
        try { await attempt(); return; } catch { throw new Error('Не удалось сохранить: нет связи. Попробуйте ещё раз.'); }
      }
      if (code === 'not-found' || code === 'invalid_argument') {
        if (ref) {
          const snap = await Promise.race([ref.get().catch(() => null), sleep(4000).then(() => null)]);
          if (snap && !snap.exists) throw new Error('Эту запись уже удалили.');
        }
      }
      if (code === 'permission-denied') throw new Error('База отклонила запись. Проверьте правила Firestore (см. инструкцию в README).');
      if (code === 'resource-exhausted') throw new Error('Бесплатный лимит базы на сегодня исчерпан. Попробуйте завтра.');
      throw new Error('Не удалось сохранить. Попробуйте ещё раз.');
    }
  }

  function logHistory(action, slot, extra = {}) {
    const id = newId('h');
    const data = { date: slot.date, start: slot.start, end: slot.end, note: slot.note || '', ...extra };
    return write(() => S.db.collection('history').doc(id).set({ actorKey: S.meKey, action, slotId: slot.id, data, createdAt: Date.now() })).catch(() => {});
  }

  // ───────── действия ─────────
  // Все данные известны заранее (id создаются на устройстве), поэтому порядок такой:
  // запускаем запись → сразу открываем WhatsApp (ещё внутри нажатия) → ждём подтверждения записи.
  async function createSlots(body, repeat) {
    const now = Date.now();
    const series = repeat > 0 ? newId('r') : null;
    const list = Array.from({ length: repeat + 1 }, (_, i) => ({
      id: newId('w') + i,
      ownerKey: S.meKey, date: addDays(body.date, 7 * i), start: body.start, end: body.end, note: body.note, muscles: body.muscles || [],
      status: 'free', responderKey: null, responseNote: '', seriesId: series, createdAt: now, updatedAt: now,
    }));
    const saving = Promise.all(list.map(({ id, ...doc }) => write(() => S.db.collection('slots').doc(id).set(doc))));
    const url = openWhatsApp(MSG.created(list));
    await saving;
    S.flashId = list[0].id;
    logHistory('created', list[0], { count: list.length });
    afterAction(list.length > 1 ? `Добавлено на ${list.length} ${plural(list.length, 'неделю', 'недели', 'недель')}` : 'Добавлено', url);
  }

  async function updateSlot(slot, body) {
    const timeChanged = body.date !== slot.date || body.start !== slot.start || body.end !== slot.end;
    const noteChanged = body.note !== (slot.note || '');
    const muscles = body.muscles || [];
    const musclesChanged = muscles.join() !== (slot.muscles || []).join();
    if (!timeChanged && !noteChanged && !musclesChanged) return toast('Ничего не изменилось');
    const ref = S.db.collection('slots').doc(slot.id);
    const patch = timeChanged
      ? { date: body.date, start: body.start, end: body.end, note: body.note, muscles, status: 'free', responderKey: null, responseNote: '', updatedAt: Date.now() }
      : { note: body.note, muscles, updatedAt: Date.now() };
    const next = { ...slot, ...patch };
    const prev = timeChanged ? { date: slot.date, start: slot.start, end: slot.end } : null;
    const saving = write(() => ref.update(patch), { ref });
    // Отметки «что качаем» — мелочь, партнёру не пишем; перенос и заметка — пишем.
    const url = timeChanged || noteChanged ? openWhatsApp(MSG.updated(next, prev)) : null;
    await saving;
    S.flashId = slot.id;
    if (timeChanged || noteChanged) logHistory('updated', next, { prev, wasStatus: slot.status });
    if (url) afterAction('Сохранено', url);
    else toast('Сохранено');
  }

  async function setResponse(slot, status, comment = '') {
    const ref = S.db.collection('slots').doc(slot.id);
    const patch = { status, responderKey: S.meKey, responseNote: comment, updatedAt: Date.now() };
    const next = { ...slot, ...patch };
    const saving = write(() => ref.update(patch), { ref });
    const url = openWhatsApp(status === 'confirmed' ? MSG.confirmed(next) : MSG.declined(next, comment));
    await saving;
    logHistory(status, next, status === 'declined' ? { comment, wasStatus: slot.status } : {});
    afterAction(status === 'confirmed' ? 'Тренировка подтверждена ✅' : 'Ответ сохранён', url, status === 'confirmed' && next.date >= today() ? { remind: next } : {});
  }

  async function saveMuscles(slot, muscles) {
    const ref = S.db.collection('slots').doc(slot.id);
    await write(() => ref.update({ muscles, updatedAt: Date.now() }), { ref });
  }

  async function deleteSlot(slot) {
    const saving = write(() => S.db.collection('slots').doc(slot.id).delete());
    const url = slot.date >= today() ? openWhatsApp(MSG.deleted(slot, slot.status === 'confirmed')) : null;
    await saving;
    logHistory('deleted', slot, { wasStatus: slot.status });
    if (url) afterAction('Удалено', url);
    else toast('Удалено');
  }

  async function saveProfile({ name, phone }) {
    const key = S.meKey || newId('m');
    const existing = S.members.get(key);
    const used = new Set([...S.members.entries()].filter(([k]) => k !== key).map(([, m]) => m.color));
    let color = existing?.color;
    if (color === undefined) { color = 0; while (used.has(color)) color++; }
    const doc = { name, phone, color, createdAt: existing?.createdAt || Date.now(), updatedAt: Date.now() };
    await write(() => S.db.collection('members').doc(key).set(doc));
    S.meKey = key;
    LS.set(meStorageKey(), key);
    if (!existing) markSeen(Date.now());
  }

  async function pruneOld() {
    if (S.pruned || !me()) return;
    S.pruned = true;
    try {
      const old = await S.db.collection('history').where('createdAt', '<', Date.now() - 120 * 86400000).limit(50).get();
      for (const d of old.docs) await S.db.collection('history').doc(d.id).delete();
    } catch { /* не критично */ }
  }

  // ───────── «новое с прошлого визита» ─────────
  function loadSeen() {
    const v = Number(LS.get(`gymcal:${S.calId}:seen:${S.meKey}`));
    S.lastSeen = Number.isFinite(v) && v > 0 ? v : Date.now() - 3 * 86400000;
  }
  function markSeen(ts = Date.now()) {
    S.lastSeen = ts;
    LS.set(`gymcal:${S.calId}:seen:${S.meKey}`, String(ts));
  }

  // ───────── отрисовка ─────────
  function renderAll() {
    if (S.view === 'stats') {
      renderPeople();
      renderStats();
      return;
    }
    renderPeople();
    renderBanners();
    renderToolbar();
    renderDayStrip();
    renderCalendar();
    const hideAdd = !S.db || !me();
    $('#add').hidden = hideAdd;
    $('#fab').hidden = hideAdd;
  }

  function renderPeople() {
    const list = [...S.members.entries()].sort((a, b) => a[1].color - b[1].color);
    let html = list.map(([k, m]) => `<span class="person c${m.color % 4} ${k === S.meKey ? 'me' : ''}" title="${esc(m.name)}${k === S.meKey ? ' (я)' : ''}"><span class="avatar">${esc((m.name || '?').trim().charAt(0).toUpperCase())}</span><span class="pname">${esc(m.name)}${k === S.meKey ? ' (я)' : ''}</span></span>`).join('');
    if (S.loaded.members && list.length < 2) html += '<span class="person empty">ждём партнёра</span>';
    $('#people').innerHTML = html;
  }

  function renderBanners() {
    const out = [];
    const t = today();
    if (S.fatal) out.push(`<div class="banner warn"><div class="grow"><div class="banner-title">${esc(S.fatal)}</div></div></div>`);
    if (S.stale) out.push('<div class="banner warn"><div class="grow">Нет связи с базой — показанное может быть устаревшим.</div></div>');
    if (S.loaded.members && S.db && !me()) {
      out.push('<div class="banner warn"><div class="grow"><div class="banner-title">Кто вы?</div>Выберите себя или представьтесь и подключите WhatsApp.</div><button class="btn primary" type="button" data-act="who">Выбрать</button></div>');
    }
    if (me()) {
      if (others().length === 0) {
        out.push('<div class="banner"><div class="grow"><div class="banner-title">Пригласите партнёра</div>Отправьте ему ссылку на этот календарь — он откроет её в браузере, без регистрации.</div><button class="btn primary" type="button" data-act="share">Отправить ссылку</button></div>');
      }
      const todays = S.slots.filter((s) => s.date === t && s.status === 'confirmed' && toMin(s.end) > nowMinutes()).sort((a, b) => toMin(a.start) - toMin(b.start));
      if (todays.length) out.push(`<div class="banner ok"><div class="grow"><span class="banner-title">💪 Сегодня тренировка:</span> ${todays.map((s) => `${s.start}–${s.end}`).join(', ')}</div></div>`);

      const pending = S.slots.filter((s) => s.ownerKey !== S.meKey && s.status === 'free' && s.date >= t).sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
      if (pending.length) {
        out.push(`<div class="banner warn"><span class="banner-title">🔔 Ждут подтверждения: ${pending.length}</span><div class="banner-list">${pending.slice(0, 6).map((s) => `<button class="pill-btn ${colorClass(s.ownerKey)}" type="button" data-slot="${esc(s.id)}"><i class="dot"></i><b>${esc(relDay(s.date) || fmtShort(s.date))}</b> ${esc(s.start)}–${esc(s.end)} · ${esc(nameOf(s.ownerKey))}</button>`).join('')}</div></div>`);
      }

      const news = S.history.filter((h) => h.actorKey !== S.meKey && h.createdAt > S.lastSeen);
      if (news.length) {
        out.push(`<div class="banner"><div class="grow"><div class="banner-title">С прошлого визита</div><ul class="news-list">${news.slice(0, 4).map((h) => `<li class="${colorClass(h.actorKey)}"><i class="dot"></i><span>${esc(nameOf(h.actorKey))}: ${esc(describe(h))}</span></li>`).join('')}</ul>${news.length > 4 ? `<span class="hint">и ещё ${news.length - 4}</span>` : ''}</div><button class="btn" type="button" data-act="seen">Понятно</button></div>`);
      }
    }
    const el = $('#banners');
    el.innerHTML = out.join('');
    $$('[data-slot]', el).forEach((b) => (b.onclick = () => goToSlot(b.dataset.slot)));
    const bind = (act, fn) => { const b = $(`[data-act="${act}"]`, el); if (b) b.onclick = fn; };
    bind('who', () => openWho());
    bind('share', () => openSettings());
    bind('profile', () => openProfile());
    bind('seen', () => { markSeen(); renderBanners(); });
  }

  function renderToolbar() {
    $('#range').textContent = rangeLabel(S.weekStart);
    const end = addDays(S.weekStart, 6);
    const n = S.slots.filter((s) => s.status === 'confirmed' && s.date >= S.weekStart && s.date <= end).length;
    $('#stat').innerHTML = n ? `На неделе: <b>${n}</b> ${plural(n, 'тренировка', 'тренировки', 'тренировок')}` : 'На неделе пока нет подтверждённых тренировок';
  }

  function groupBy(list, key) {
    const m = new Map();
    for (const x of list) { const k = key(x); if (!m.has(k)) m.set(k, []); m.get(k).push(x); }
    return m;
  }

  function renderDayStrip() {
    const t = today();
    const byDay = groupBy(S.slots, (s) => s.date);
    $('#daystrip').innerHTML = Array.from({ length: 7 }, (_, i) => {
      const d = addDays(S.weekStart, i);
      const dots = (byDay.get(d) || []).filter((s) => s.status !== 'declined').slice(0, 4).map((s) => `<i class="${colorClass(s.ownerKey)} ${s.status === 'free' ? 'free' : ''}"></i>`).join('');
      const cls = [d === t && 'is-today', d < t && 'is-past', d === S.day && 'active'].filter(Boolean).join(' ');
      return `<button class="ds-day ${cls}" type="button" data-date="${d}" aria-label="${esc(fmtLong(d))}"><span>${WD[i]}</span><b>${Number(d.slice(8))}</b><div class="ds-dots">${dots}</div></button>`;
    }).join('');
    $$('.ds-day').forEach((b) => (b.onclick = () => selectDay(b.dataset.date)));
  }

  function layoutDay(slots) {
    const items = slots.map((s) => ({ s, a: toMin(s.start), b: toMin(s.end) })).sort((x, y) => x.a - y.a || y.b - x.b);
    const out = [];
    let cluster = [];
    let end = -1;
    const flush = () => {
      const cols = [];
      for (const it of cluster) {
        let c = cols.findIndex((e) => e <= it.a);
        if (c < 0) { c = cols.length; cols.push(0); }
        cols[c] = it.b;
        it.col = c;
      }
      for (const it of cluster) it.ncol = cols.length;
      out.push(...cluster);
      cluster = [];
    };
    for (const it of items) {
      if (cluster.length && it.a >= end) { flush(); end = -1; }
      cluster.push(it);
      end = Math.max(end, it.b);
    }
    if (cluster.length) flush();
    return out;
  }

  function findMatches(slots) {
    const set = new Set();
    const free = slots.filter((s) => s.status === 'free');
    for (let i = 0; i < free.length; i++) {
      for (let j = i + 1; j < free.length; j++) {
        const a = free[i], b = free[j];
        if (a.date === b.date && a.ownerKey !== b.ownerKey && toMin(a.start) < toMin(b.end) && toMin(b.start) < toMin(a.end)) { set.add(a.id); set.add(b.id); }
      }
    }
    return set;
  }

  function renderCalendar() {
    const mobile = MOBILE.matches;
    const t = today();
    const days = mobile ? [S.day] : Array.from({ length: 7 }, (_, i) => addDays(S.weekStart, i));
    const visible = S.slots.filter((s) => days.includes(s.date));
    let hStart = HOUR_START, hEnd = HOUR_END;
    for (const s of visible) { hStart = Math.min(hStart, Math.floor(toMin(s.start) / 60)); hEnd = Math.max(hEnd, Math.ceil(toMin(s.end) / 60)); }
    const hours = hEnd - hStart;
    const byDay = groupBy(visible, (s) => s.date);
    const matches = findMatches(S.slots);
    const nowM = nowMinutes();

    const head = mobile ? '' : `<div class="cal-head"><div></div>${days.map((d, i) => `<div class="day-head ${d === t ? 'is-today' : ''} ${d < t ? 'is-past' : ''}"><span>${WD[i]}</span><b>${Number(d.slice(8))}</b></div>`).join('')}</div>`;
    const labels = Array.from({ length: hours }, (_, i) => `<div class="hour-label ${i === 0 ? 'first' : ''}" style="top:calc(var(--hour) * ${i})">${String(hStart + i).padStart(2, '0')}:00</div>`).join('');
    const cols = days.map((d) => {
      const slots = layoutDay(byDay.get(d) || []).map((it) => renderSlot(it, hStart, matches)).join('');
      const now = d === t && nowM >= hStart * 60 && nowM <= hEnd * 60 ? `<div class="now-line" style="top:calc(var(--hour) * ${(nowM - hStart * 60) / 60})"></div>` : '';
      return `<div class="day-col ${d < t ? 'is-past' : ''}" data-date="${d}">${now}${slots}</div>`;
    }).join('');

    const hint = S.loaded.slots && !S.slots.length && me()
      ? '<p class="empty-cal">Нажмите на нужный час, чтобы отметить свободное время — партнёр увидит его и подтвердит.</p>'
      : '';
    const container = $('#calendar');
    container.innerHTML = `<div class="cal" style="--days:${days.length};--hours:${hours}">${head}<div class="cal-body"><div class="hours">${labels}</div>${cols}</div></div>${hint}`;
    S.flashId = null;

    $$('.slot', container).forEach((b) => (b.onclick = () => openSlot(b.dataset.id)));
    $$('.day-col', container).forEach((col) => (col.onclick = (e) => onColumnClick(e, col, hStart)));

    if (S.scrollPending && (S.loaded.slots || S.fatal || !S.db)) {
      S.scrollPending = false;
      const first = visible.map((s) => toMin(s.start)).sort((a, b) => a - b)[0];
      const target = S.scrollTarget ?? first ?? (days.includes(t) ? Math.max(nowM - 60, hStart * 60) : 17 * 60);
      S.scrollTarget = null;
      const hourPx = parseFloat(getComputedStyle(container).getPropertyValue('--hour')) || 48;
      const headH = $('.cal-head', container)?.offsetHeight ?? 0;
      container.scrollTop = Math.max(0, $('.cal-body', container).offsetTop + ((target - hStart * 60) / 60) * hourPx - headH - 16);
    }
  }

  function renderSlot({ s, col, ncol }, hStart, matches) {
    const top = (toMin(s.start) - hStart * 60) / 60;
    const height = (toMin(s.end) - toMin(s.start)) / 60;
    const icon = s.status === 'confirmed' ? '✓ ' : s.status === 'declined' ? '✕ ' : matches.has(s.id) ? '⚡ ' : '';
    const cls = ['slot', colorClass(s.ownerKey), `s-${s.status}`, matches.has(s.id) && 'match', height <= 1 && 'short', height <= 0.75 && 'compact', ncol > 1 && 'narrow', S.flashId === s.id && 'is-new'].filter(Boolean).join(' ');
    const label = `${nameOf(s.ownerKey)}, ${s.start}–${s.end}, ${{ free: 'ждёт подтверждения', confirmed: 'подтверждено', declined: 'отклонено' }[s.status] || ''}`;
    return `<button type="button" class="${cls}" data-id="${esc(s.id)}" aria-label="${esc(label)}" style="top:calc(var(--hour) * ${top} + 1px);height:calc(var(--hour) * ${height} - 2px);left:calc(${col} * 100% / ${ncol} + 3px);width:calc(100% / ${ncol} - 6px)">
      <span class="slot-time">${esc(s.start)}–<wbr>${esc(s.end)}</span>
      <span class="slot-who">${icon}${esc(nameOf(s.ownerKey))}</span>
      ${s.note || musclesOf(s).length ? `<span class="slot-note">${esc(s.note || musclesLabel(musclesOf(s)))}</span>` : ''}
    </button>`;
  }

  function onColumnClick(e, col, hStart) {
    if (e.target.closest('.slot')) return;
    if (!S.db) return;
    if (!me()) return openWho();
    const d = col.dataset.date;
    if (d < today()) return toast('Этот день уже прошёл');
    const hourPx = parseFloat(getComputedStyle(col).getPropertyValue('--hour')) || 48;
    const y = e.clientY - col.getBoundingClientRect().top;
    const start = Math.min(hStart * 60 + Math.floor((y / hourPx) * 2) * 30, 22 * 60 + 30);
    openForm({ date: d, start: fromMin(start) });
  }

  // ───────── навигация ─────────
  function shiftWeek(n) {
    S.weekStart = addDays(S.weekStart, n);
    S.day = addDays(S.day, n);
    S.scrollPending = true;
    renderAll();
  }
  function selectDay(d) {
    S.day = d;
    S.weekStart = weekStartOf(d);
    S.scrollPending = true;
    renderAll();
  }
  function goToSlot(id) {
    const s = findSlot(id);
    if (!s) return toast('Запись не найдена — возможно, её удалили');
    S.day = s.date;
    S.weekStart = weekStartOf(s.date);
    S.scrollPending = true;
    S.scrollTarget = toMin(s.start);
    renderAll();
    renderSlotModal(s);
  }
  function openSlot(id) {
    const s = findSlot(id);
    if (s) renderSlotModal(s);
  }
  function cleanHash() {
    try { history.replaceState(null, '', `#c=${S.calId}`); } catch { /* ignore */ }
  }

  // ───────── окна ─────────
  function openModal(html, type = 'other') {
    const root = $('#modal-root');
    root.innerHTML = `<div class="backdrop"></div><div class="modal" role="dialog" aria-modal="true">${html}</div>`;
    root.hidden = false;
    $('.backdrop', root).onclick = closeModal;
    $$('[data-dismiss]', root).forEach((b) => (b.onclick = closeModal));
    S.modal = { type };
    return $('.modal', root);
  }
  function closeModal() {
    const root = $('#modal-root');
    root.hidden = true;
    root.innerHTML = '';
    S.modal = null;
  }
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && S.modal?.type !== 'start') closeModal(); });
  const head = (title) => `<div class="modal-head"><h3>${title}</h3><button class="icon-btn" type="button" data-dismiss aria-label="Закрыть">${ICON_CLOSE}</button></div>`;

  async function busy(btn, fn) {
    btn.disabled = true;
    try { await fn(); } catch (e) { toast(e.message || 'Ошибка'); btn.disabled = false; }
  }

  async function copyText(text, input) {
    try { await navigator.clipboard.writeText(text); toast('Ссылка скопирована'); }
    catch { if (input) { input.focus(); input.select(); } toast('Выделите ссылку и скопируйте'); }
  }

  function gcalLink(s) {
    const d = s.date.replace(/-/g, '');
    const t = (x) => x.replace(':', '') + '00';
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    const names = [nameOf(s.ownerKey), s.responderKey ? nameOf(s.responderKey) : ''].filter(Boolean).join(' + ');
    const p = new URLSearchParams({ action: 'TEMPLATE', text: `🏋️ Тренировка: ${names}`, dates: `${d}T${t(s.start)}/${d}T${t(s.end)}`, details: [s.note, slotLink(s.id)].filter(Boolean).join('\n') });
    if (tz) p.set('ctz', tz);
    return `https://calendar.google.com/calendar/render?${p}`;
  }

  function notifyTextFor(s) {
    const mine = s.ownerKey === S.meKey;
    if (mine && s.status === 'free') return MSG.created([s]);
    if (s.responderKey === S.meKey && s.status === 'confirmed') return MSG.confirmed(s);
    if (s.responderKey === S.meKey && s.status === 'declined') return MSG.declined(s, s.responseNote);
    return MSG.about(s);
  }

  function renderSlotModal(s, { keep = false } = {}) {
    if (keep && $('#decline-box') && !$('#decline-box').hidden) return;
    if (keep && $('#confirm-delete') && !$('#confirm-delete').hidden) return;
    const mine = s.ownerKey === S.meKey;
    const past = s.date < today();
    const canAct = !!me();
    const responder = s.responderKey ? nameOf(s.responderKey) : '';
    const rel = relDay(s.date);
    const overlap = !mine && s.status === 'free' && S.slots.some((x) => x.ownerKey === S.meKey && x.status === 'free' && x.date === s.date && toMin(x.start) < toMin(s.end) && toMin(s.start) < toMin(x.end));
    const status = {
      free: '<div class="status free">⏳ Свободное время · ждёт подтверждения</div>',
      confirmed: `<div class="status confirmed">✅ Тренировка подтверждена${responder ? ` · ${esc(responder)}` : ''}</div>`,
      declined: `<div class="status declined">❌ ${esc(responder)}: не получится${s.responseNote ? `<span class="comment">«${esc(s.responseNote)}»</span>` : ''}</div>`,
    }[s.status] || '';
    const canTag = !!me() && (mine || s.responderKey === S.meKey) && s.status !== 'declined';
    const tagged = musclesOf(s);
    const musclesBlock = canTag
      ? `<div class="muscles-edit"><div class="meta">${past || s.status === 'confirmed' ? 'Что качали — отметьте, это пойдёт в статистику' : 'Что качаем'}</div>
           <div class="chips" id="m-edit">${MUSCLES.map(([k, n]) => `<button type="button" class="chip ${tagged.includes(k) ? 'active' : ''}" data-m="${k}" aria-pressed="${tagged.includes(k)}">${n}</button>`).join('')}</div></div>`
      : tagged.length ? `<div class="muscles-edit"><div class="meta">Что качаем</div><div>💪 ${esc(musclesLabel(tagged))}</div></div>` : '';
    const partnerWithPhone = others().find((p) => p.phone);
    const links = [];
    if (me() && partnerWithPhone && !past) { const href = waLink(partnerWithPhone.phone, notifyTextFor(s)); links.push(`<a class="link" href="${esc(href)}"${linkTarget(href)}>💬 Написать в WhatsApp</a>`); }
    if (s.status === 'confirmed' && !past) links.push('<button type="button" class="link" id="act-remind">⏰ Напомнить мне</button>');

    let actions = '';
    if (canAct && mine) {
      actions = `
        <div id="confirm-delete" class="stack" hidden>
          <p class="notice">${s.status === 'confirmed' ? 'Отменить подтверждённую тренировку?' : 'Удалить это свободное время?'}</p>
          <div class="actions"><button class="btn ghost" type="button" id="del-no">Нет</button><button class="btn danger" type="button" id="del-yes">Да, удалить</button></div>
        </div>
        <div class="actions split" id="main-actions">
          <button class="btn danger" type="button" id="act-delete">Удалить</button>
          ${past ? '' : '<button class="btn primary" type="button" id="act-edit">Изменить</button>'}
        </div>`;
    } else if (canAct && !past) {
      const confirmBtn = s.status !== 'confirmed' ? `<button class="btn ok" type="button" id="act-confirm">✅ ${s.status === 'declined' ? 'Всё-таки смогу' : 'Подтвердить'}</button>` : '';
      const declineBtn = s.status !== 'declined' ? `<button class="btn" type="button" id="act-decline">${s.status === 'confirmed' ? 'Отменить участие' : 'Не смогу'}</button>` : '';
      actions = `
        <div id="decline-box" class="stack" hidden>
          <label class="field"><span>Комментарий <i>(необязательно)</i></span><textarea id="decline-comment" maxlength="200" placeholder="Например: давай в среду?"></textarea></label>
          <div class="actions"><button class="btn ghost" type="button" id="decline-back">Назад</button><button class="btn primary" type="button" id="decline-send">Отправить ответ</button></div>
        </div>
        <div class="actions" id="main-actions">
          <button class="btn ghost" type="button" id="act-propose">Предложить другое время</button>
          ${declineBtn}${confirmBtn}
        </div>`;
    } else if (!canAct) {
      actions = '<div class="actions"><button class="btn primary" type="button" id="act-who">Кто вы? Выбрать себя</button></div>';
    }

    const html = `${head(s.status === 'confirmed' ? 'Тренировка' : mine ? 'Моё свободное время' : 'Свободное время партнёра')}
      <div class="slot-card ${colorClass(s.ownerKey)}">
        <div class="who"><i class="dot"></i>${esc(nameOf(s.ownerKey))}${mine ? ' (я)' : ''}</div>
        <div class="when">${esc(s.start)}–${esc(s.end)}<small>${rel ? `${rel}, ${esc(fmt(s.date, { weekday: 'long', day: 'numeric', month: 'long' }))}` : esc(fmtLong(s.date))}</small></div>
        ${s.note ? `<div class="note">📝 ${esc(s.note)}</div>` : ''}
      </div>
      ${status}
      ${musclesBlock}
      ${overlap ? '<div class="match-hint">⚡ В это время у меня тоже отмечено свободное время</div>' : ''}
      ${past ? '<p class="hint" style="margin-bottom:12px">Этот день уже прошёл.</p>' : ''}
      ${links.length ? `<div class="side-links">${links.join('')}</div>` : ''}
      ${actions}`;

    const modal = keep && S.modal?.type === 'slot' ? Object.assign($('#modal-root .modal'), { innerHTML: html }) : openModal(html, 'slot');
    $$('[data-dismiss]', modal).forEach((b) => (b.onclick = closeModal));
    S.modal = { type: 'slot', id: s.id };

    const on = (id, fn) => { const b = $('#' + id, modal); if (b) b.onclick = () => fn(b); };
    on('act-who', () => openWho());
    on('act-remind', () => addReminder(s));
    $$('#m-edit [data-m]', modal).forEach((c) => (c.onclick = () => {
      const active = !c.classList.contains('active');
      c.classList.toggle('active', active);
      c.setAttribute('aria-pressed', String(active));
      const picked = sortMuscles($$('#m-edit .chip.active', modal).map((x) => x.dataset.m));
      clearTimeout(S.muscleTimer);
      S.muscleTimer = setTimeout(() => saveMuscles(s, picked).then(() => toast('Отмечено: ' + (musclesLabel(picked) || 'ничего'))).catch((e) => toast(e.message)), 700);
    }));
    on('act-confirm', (b) => busy(b, async () => { await setResponse(s, 'confirmed'); closeModal(); }));
    on('act-edit', () => openForm({ slot: s }));
    on('act-propose', () => openForm({ date: s.date, start: s.start, end: s.end }));
    on('act-delete', () => { $('#confirm-delete', modal).hidden = false; $('#main-actions', modal).hidden = true; });
    on('del-no', () => { $('#confirm-delete', modal).hidden = true; $('#main-actions', modal).hidden = false; });
    on('del-yes', (b) => busy(b, async () => { await deleteSlot(s); closeModal(); }));
    on('act-decline', () => { $('#decline-box', modal).hidden = false; $('#main-actions', modal).hidden = true; $('#decline-comment', modal).focus(); });
    on('decline-back', () => { $('#decline-box', modal).hidden = true; $('#main-actions', modal).hidden = false; });
    on('decline-send', (b) => busy(b, async () => {
      const comment = $('#decline-comment', modal).value.replace(/\s+/g, ' ').trim().slice(0, 200);
      await setResponse(s, 'declined', comment);
      closeModal();
    }));
  }

  function openForm({ slot, date, start, end }) {
    if (!me()) return openWho();
    const isEdit = !!slot;
    const t = today();
    const d = slot?.date ?? date ?? (S.day >= t ? S.day : t);
    const st = slot?.start ?? start ?? '18:00';
    const en = slot?.end ?? end ?? fromMin(Math.min(toMin(st) + 90, 23 * 60 + 45));
    const partners = others();
    const who = partners.length ? partners.map((p) => p.name).join(', ') : 'Партнёр';
    const modal = openModal(`${head(isEdit ? 'Изменить время' : 'Свободное время для тренировки')}
      <form id="slot-form" class="stack" novalidate>
        <label class="field"><span>Дата</span><input id="f-date" type="date" value="${d}" min="${t}" required></label>
        <div class="row2">
          <label class="field"><span>Начало</span><input id="f-start" type="time" value="${st}" step="900" required></label>
          <label class="field"><span>Конец</span><input id="f-end" type="time" value="${en}" step="900" required></label>
        </div>
        <div class="chips" role="group" aria-label="Длительность">
          <button type="button" class="chip" data-dur="60">1 ч</button>
          <button type="button" class="chip" data-dur="90">1,5 ч</button>
          <button type="button" class="chip" data-dur="120">2 ч</button>
        </div>
        <div class="field"><span>Что качаем <i>(необязательно)</i></span>
          <div class="chips" id="f-muscles" role="group" aria-label="Группы мышц">${MUSCLES.map(([k, n]) => `<button type="button" class="chip ${(slot ? musclesOf(slot) : []).includes(k) ? 'active' : ''}" data-m="${k}">${n}</button>`).join('')}</div>
        </div>
        <label class="field"><span>Заметка <i>(необязательно)</i></span><input id="f-note" maxlength="200" placeholder="Например: новый рекорд в жиме" value="${esc(slot?.note || '')}"></label>
        ${isEdit
          ? (slot.status !== 'free' ? '<div class="notice">Если изменить дату или время, подтверждение сбросится и партнёру нужно будет подтвердить заново.</div>' : '')
          : `<label class="field"><span>Повтор</span><select id="f-repeat">
              <option value="0">Только этот день</option>
              <option value="1">Каждую неделю — 2 недели</option>
              <option value="3">Каждую неделю — 4 недели</option>
              <option value="7">Каждую неделю — 8 недель</option>
            </select></label>`}
        <p class="hint">💬 После сохранения откроется WhatsApp с готовым сообщением ${partners.length ? 'партнёру' : '— выберите в нём партнёра'}. Останется нажать «Отправить».</p>
        <p class="error" id="f-error" role="alert"></p>
        <div class="actions">
          <button type="button" class="btn ghost" data-dismiss>Отмена</button>
          <button type="submit" class="btn primary">${isEdit ? 'Сохранить' : 'Добавить'}</button>
        </div>
      </form>`, 'form');

    const fs = $('#f-start', modal), fe = $('#f-end', modal);
    let duration = toMin(en) - toMin(st);
    const mark = () => {
      const dur = fs.value && fe.value ? toMin(fe.value) - toMin(fs.value) : 0;
      $$('[data-dur]', modal).forEach((c) => c.classList.toggle('active', Number(c.dataset.dur) === dur));
    };
    $$('#f-muscles [data-m]', modal).forEach((c) => (c.onclick = () => c.classList.toggle('active')));
    $$('[data-dur]', modal).forEach((c) => (c.onclick = () => {
      duration = Number(c.dataset.dur);
      if (fs.value) fe.value = fromMin(Math.min(toMin(fs.value) + duration, 23 * 60 + 59));
      mark();
    }));
    fs.addEventListener('change', () => { if (fs.value && duration > 0) fe.value = fromMin(Math.min(toMin(fs.value) + duration, 23 * 60 + 59)); mark(); });
    fe.addEventListener('change', () => { if (fs.value && fe.value) duration = toMin(fe.value) - toMin(fs.value); mark(); });
    mark();

    $('#slot-form', modal).onsubmit = async (e) => {
      e.preventDefault();
      const err = $('#f-error', modal);
      err.textContent = '';
      const body = { date: $('#f-date', modal).value, start: fs.value.slice(0, 5), end: fe.value.slice(0, 5), note: $('#f-note', modal).value.replace(/\s+/g, ' ').trim().slice(0, 200), muscles: sortMuscles($$('#f-muscles .chip.active', modal).map((c) => c.dataset.m)) };
      if (!isDate(body.date)) return (err.textContent = 'Укажите дату');
      if (!isTime(body.start) || !isTime(body.end)) return (err.textContent = 'Укажите время начала и конца');
      if (toMin(body.end) <= toMin(body.start)) return (err.textContent = 'Конец должен быть позже начала');
      if (body.date < today() && (!isEdit || body.date !== slot.date)) return (err.textContent = 'Эта дата уже прошла');
      const btn = $('[type=submit]', modal);
      btn.disabled = true;
      try {
        if (isEdit) await updateSlot(slot, body);
        else await createSlots(body, Number($('#f-repeat', modal).value) || 0);
        closeModal();
        if (S.day !== body.date) { S.scrollTarget = toMin(body.start); S.scrollPending = true; }
        S.day = body.date;
        S.weekStart = weekStartOf(body.date);
        renderAll();
      } catch (ex) {
        err.textContent = ex.message || 'Не удалось сохранить';
        btn.disabled = false;
      }
    };
  }

  // «Кто вы?» — выбрать себя на этом устройстве или представиться
  function openWho() {
    if (!S.db) return;
    if (!S.members.size) return openProfile({ fresh: true });
    const modal = openModal(`${head('Кто вы?')}
      <p class="lead">Выберите себя — так календарь узнает вас на этом устройстве.</p>
      <div class="stack">
        <div class="chips">${[...S.members.entries()].sort((a, b) => a[1].color - b[1].color).map(([k, x]) => `<button type="button" class="chip c${x.color % 4}" data-pick="${esc(k)}"><i class="dot"></i>${esc(x.name)}</button>`).join('')}</div>
        <div class="actions split"><span class="hint">Вас нет в списке?</span><button type="button" class="btn primary" id="who-new">Я здесь впервые</button></div>
      </div>`, 'who');
    $$('[data-pick]', modal).forEach((b) => (b.onclick = () => {
      S.meKey = b.dataset.pick;
      LS.set(meStorageKey(), S.meKey);
      loadSeen();
      closeModal();
      renderAll();
      toast(`Готово, вы — ${nameOf(S.meKey)}`);
      if (S.pendingSlot) { const id = S.pendingSlot; S.pendingSlot = null; goToSlot(id); }
    }));
    $('#who-new', modal).onclick = () => openProfile({ fresh: true });
  }

  // Профиль: имя и номер WhatsApp (на него партнёр будет писать из календаря)
  function openProfile({ fresh = false } = {}) {
    if (!S.db) return;
    const m = fresh ? null : me();
    const modal = openModal(`${head(m ? 'Профиль и WhatsApp' : 'Добро пожаловать 👋')}
      ${m ? '' : '<p class="lead">Это общий календарь тренировок на двоих. Укажите имя и номер WhatsApp — когда партнёр что-то меняет, его WhatsApp сразу откроет чат с вами и готовым сообщением.</p>'}
      <form id="profile-form" class="stack" novalidate>
        <label class="field"><span>Как вас зовут</span><input id="p-name" maxlength="40" autocomplete="given-name" placeholder="Например: Алексей" value="${esc(m?.name || '')}" required></label>
        <label class="field"><span>Номер WhatsApp</span><input id="p-phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="+7 900 123-45-67" value="${m?.phone ? '+' + esc(m.phone) : ''}" required></label>
        <p class="hint">Номер видит только партнёр — у кого есть ссылка на этот календарь.</p>
        <p class="error" id="p-error" role="alert"></p>
        <div class="actions">
          <button type="button" class="btn ghost" data-dismiss>${m ? 'Отмена' : 'Позже'}</button>
          <button type="submit" class="btn primary">${m ? 'Сохранить' : 'Готово'}</button>
        </div>
      </form>`, 'profile');

    const readPhone = () => {
      let phone = $('#p-phone', modal).value.replace(/\D/g, '');
      if (phone.length === 11 && phone.startsWith('8')) phone = '7' + phone.slice(1);
      return phone;
    };
    $('#profile-form', modal).onsubmit = async (e) => {
      e.preventDefault();
      const err = $('#p-error', modal);
      err.textContent = '';
      const name = $('#p-name', modal).value.replace(/\s+/g, ' ').trim().slice(0, 40);
      const phone = readPhone();
      if (!name) return (err.textContent = 'Укажите имя');
      if (phone.length < 10 || phone.length > 15) return (err.textContent = 'Укажите номер полностью, с кодом страны, например +7 900 123-45-67');
      const btn = $('[type=submit]', modal);
      btn.disabled = true;
      try {
        if (fresh) { S.meKey = null; }
        const first = !m;
        await saveProfile({ name, phone });
        closeModal();
        renderAll();
        toast(first ? 'Готово ✓' : 'Сохранено', { sub: first ? (others().length ? 'Теперь отметьте свободное время — нажмите на нужный час.' : 'Теперь отправьте ссылку партнёру — кнопка «Отправить ссылку».') : undefined, timeout: 7000 });
        if (S.pendingSlot) { const id = S.pendingSlot; S.pendingSlot = null; goToSlot(id); }
      } catch (ex) {
        err.textContent = ex.message || 'Не удалось сохранить';
        btn.disabled = false;
      }
    };
  }

  function openSettings() {
    if (!S.db) return;
    if (!me()) return openWho();
    const m = me();
    const partners = others();
    const link = calendarLink();
    const invite = `🏋️ Наш общий календарь тренировок: ${link}\nОткрой ссылку, укажи имя и свой WhatsApp.`;
    const modal = openModal(`${head('Настройки')}
      <div class="section">
        <h4>Ссылка на календарь</h4>
        <p>Отправьте её партнёру — он откроет календарь в обычном браузере, без регистрации. Ссылка — это ключ: у кого она есть, тот видит и меняет расписание.</p>
        <div class="copy-row"><input readonly id="s-link" value="${esc(link)}" aria-label="Ссылка на календарь"><button class="btn" type="button" id="s-copy">Копировать</button></div>
        <div style="margin-top:10px"><a class="btn wa" href="${esc(waLink('', invite))}"${linkTarget(waLink('', invite))}>${ICON_CHAT} Отправить ссылку в WhatsApp</a></div>
      </div>
      <div class="section">
        <h4>Я</h4>
        <p><span class="dot ${colorClass(S.meKey)}"></span> ${esc(m.name)} · WhatsApp +${esc(m.phone)}</p>
        <div class="chips"><button class="chip" type="button" id="s-edit">Изменить профиль</button><button class="chip" type="button" id="s-switch">Это не я</button></div>
      </div>
      <div class="section">
        <h4>Партнёр</h4>
        ${partners.length
          ? partners.map((p) => `<p><span class="dot c${p.color % 4}"></span> ${esc(p.name)} · ${p.phone ? 'WhatsApp +' + esc(p.phone) : 'номер WhatsApp не указан'}</p>`).join('')
          : '<p>Партнёр ещё не присоединился. Отправьте ему ссылку выше.</p>'}
      </div>
      <div class="section">
        <h4>Сообщения в WhatsApp</h4>
        <p>После каждого изменения сайт сам открывает ваш WhatsApp: чат с партнёром и готовый текст со ссылкой на тренировку. Останется нажать «Отправить».</p>
        ${isAndroid() ? `<p style="margin-top:6px">Какой WhatsApp открывать на этом телефоне:</p>
          <div class="chips"><button class="chip ${waApp() === 'normal' ? 'active' : ''}" type="button" data-wa="normal">WhatsApp</button><button class="chip ${waApp() === 'business' ? 'active' : ''}" type="button" data-wa="business">WhatsApp Business</button></div>` : ''}
      </div>
      <div class="section">
        <h4>Напоминания</h4>
        <p>Откройте подтверждённую тренировку и нажмите «⏰ Напомнить мне» — она сохранится в календаре телефона, и он напомнит перед ней.</p>
      </div>
      <div class="section">
        <p>Совет: добавьте сайт на главный экран телефона — «Поделиться» → «На экран Домой».</p>
        <p class="hint">Версия сайта: 2026-12-01 · 8${isAndroid() ? ' · Android' : isIOS() ? ' · iPhone' : ''}</p>
      </div>`, 'settings');
    $('#s-copy', modal).onclick = () => copyText(link, $('#s-link', modal));
    $$('[data-wa]', modal).forEach((b) => (b.onclick = () => {
      LS.set('gymcal:waApp', b.dataset.wa);
      $$('[data-wa]', modal).forEach((x) => x.classList.toggle('active', x === b));
      toast(b.dataset.wa === 'business' ? 'Будет открываться WhatsApp Business' : 'Будет открываться обычный WhatsApp');
    }));
    $('#s-edit', modal).onclick = () => openProfile();
    $('#s-switch', modal).onclick = () => { LS.del(meStorageKey()); S.meKey = null; closeModal(); renderAll(); openWho(); };
  }

  const ACTIONS = {
    created: (h) => `новое свободное время ${when(h.data)}${h.data.count > 1 ? ` · 🔁 ${h.data.count} нед.` : ''}`,
    updated: (h) => (h.data.prev ? `перенос ${when(h.data.prev)} → ${when(h.data)}` : `изменена заметка, ${when(h.data)}`),
    confirmed: (h) => `✅ подтверждение, ${when(h.data)}`,
    declined: (h) => `❌ не получится, ${when(h.data)}${h.data.comment ? ` — «${h.data.comment}»` : ''}`,
    deleted: (h) => `🗑 ${h.data.wasStatus === 'confirmed' ? 'отмена тренировки' : 'удалено свободное время'}, ${when(h.data)}`,
  };
  function describe(h) {
    try { return (ACTIONS[h.action] || (() => 'изменение'))(h); } catch { return 'изменение'; }
  }

  function openHistory() {
    if (!S.db) return;
    const items = S.history;
    const modal = openModal(`${head('История изменений')}${items.length
      ? `<ul class="history-list">${items.map((h) => `<li class="${colorClass(h.actorKey)}" ${h.action !== 'deleted' && findSlot(h.slotId) ? `data-slot="${esc(h.slotId)}"` : ''}><i class="dot"></i><div><div class="meta">${esc(nameOf(h.actorKey))}${h.actorKey === S.meKey ? ' (я)' : ''} · ${esc(timeAgo(h.createdAt))}</div><div>${esc(cap(describe(h)))}</div></div></li>`).join('')}</ul>`
      : '<div class="empty">Пока ничего не менялось</div>'}`, 'history');
    $$('li[data-slot]', modal).forEach((li) => (li.onclick = () => goToSlot(li.dataset.slot)));
    if (me()) { markSeen(); renderBanners(); }
  }

  // ───────── экран запуска (нет базы или нет кода календаря) ─────────
  function renderStart({ setup }) {
    const modal = openModal(setup
      ? `${head('Сайт ещё не подключён к базе')}
         <p class="lead">Владельцу сайта нужно один раз подключить бесплатную базу Firebase: вставить настройки в файл <code>docs/config.js</code>. Пошаговая инструкция — в README репозитория.</p>`
      : `${head('Календарь тренировок на двоих')}
         <p class="lead">Отмечайте свободное время для зала, партнёр подтверждает — и вам обоим приходят сообщения в WhatsApp.</p>
         <div class="stack">
           <button class="btn primary" type="button" id="start-new">Создать общий календарь</button>
           <p class="hint">Если партнёр уже создал календарь — откройте ссылку, которую он прислал.</p>
         </div>`, 'start');
    $$('[data-dismiss]', modal).forEach((b) => b.remove());
    $('.backdrop').onclick = null;
    const btn = $('#start-new', modal);
    if (btn) btn.onclick = () => {
      S.calId = randomCode(24);
      LS.set('gymcal:last', S.calId);
      try { history.replaceState(null, '', `#c=${S.calId}`); } catch { location.hash = `c=${S.calId}`; }
      closeModal();
      connect();
    };
  }

  // ───────── статистика (отдельная страница) ─────────
  const MONTH_DAT = ['январю', 'февралю', 'марту', 'апрелю', 'маю', 'июню', 'июлю', 'августу', 'сентябрю', 'октябрю', 'ноябрю', 'декабрю'];
  const MONTH_PREP = ['январе', 'феврале', 'марте', 'апреле', 'мае', 'июне', 'июле', 'августе', 'сентябре', 'октябре', 'ноябре', 'декабре'];
  const ymAdd = (ym, n) => { const [y, m] = ym.split('-').map(Number); return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7); };
  const ymLast = (ym) => addDays(ymAdd(ym, 1) + '-01', -1);
  const monthIdx = (ym) => Number(ym.slice(5)) - 1;
  const monthTitle = (ym) => cap(new Intl.DateTimeFormat('ru-RU', { month: 'long', timeZone: 'UTC' }).format(new Date(ym + '-01T00:00:00Z'))) + ' ' + ym.slice(0, 4);
  const durMin = (s) => toMin(s.end) - toMin(s.start);
  function fmtDur(min) {
    const h = Math.floor(min / 60), m = Math.round(min % 60);
    if (!h) return `${m} мин`;
    return m ? `${h} ч ${m} мин` : `${h} ч`;
  }
  // Тренировка «состоялась», если подтверждена и уже закончилась.
  const isDone = (s) => s.status === 'confirmed' && (s.date < today() || (s.date === today() && toMin(s.end) <= nowMinutes()));

  async function slotsForMonth(ym) {
    const start = ym + '-01', end = ymLast(ym);
    if (start >= addDays(today(), -120)) return S.slots.filter((x) => x.date >= start && x.date <= end);
    if (S.statsCache.has(ym)) return S.statsCache.get(ym);
    const snap = await S.db.collection('slots').where('date', '>=', start).where('date', '<=', end).get();
    const list = snap.docs.map((d) => validSlot(d.id, d.data())).filter(Boolean);
    S.statsCache.set(ym, list);
    return list;
  }

  function weekStreak(done) {
    const weeks = new Set(done.map((x) => weekStartOf(x.date)));
    let w = weekStartOf(today());
    if (!weeks.has(w)) w = addDays(w, -7);
    let n = 0;
    while (weeks.has(w)) { n++; w = addDays(w, -7); }
    return n;
  }

  function computeStats(list, prevList) {
    const byTime = (a, b) => (a.date + a.start).localeCompare(b.date + b.start);
    const done = list.filter(isDone).sort(byTime);
    const planned = list.filter((x) => x.status === 'confirmed' && !isDone(x)).sort(byTime);
    const minutes = done.reduce((a, x) => a + durMin(x), 0);
    const prevDone = prevList.filter(isDone);
    const muscles = new Map(MUSCLES.map(([k]) => [k, { count: 0, minutes: 0 }]));
    const weekday = Array(7).fill(0);
    const daypart = [0, 0, 0];
    const starts = new Map();
    const byOwner = new Map();
    let untagged = 0;
    for (const x of done) {
      const ms = musclesOf(x);
      if (!ms.length) untagged++;
      for (const k of ms) { const m = muscles.get(k); m.count++; m.minutes += durMin(x); }
      weekday[(new Date(x.date + 'T00:00:00Z').getUTCDay() + 6) % 7]++;
      const st = toMin(x.start);
      daypart[st < 12 * 60 ? 0 : st < 17 * 60 ? 1 : 2]++;
      starts.set(x.start, (starts.get(x.start) || 0) + 1);
      byOwner.set(x.ownerKey, (byOwner.get(x.ownerKey) || 0) + 1);
    }
    const topStart = [...starts.entries()].sort((a, b) => b[1] - a[1])[0] || null;
    return {
      done, planned, minutes, untagged, muscles, weekday, daypart, topStart, byOwner,
      prevCount: prevDone.length, prevMinutes: prevDone.reduce((a, x) => a + durMin(x), 0),
    };
  }

  function deltaText(diff, ym, unit) {
    const i = monthIdx(ymAdd(ym, -1));
    if (!diff) return `как в ${MONTH_PREP[i]}`;
    return `${diff > 0 ? '+' : '−'}${unit(Math.abs(diff))} к ${MONTH_DAT[i]}`;
  }

  // Горизонтальные столбики: один ряд данных — один цвет, подписи и значения текстом.
  function hbars(rows, emptyText) {
    if (!rows.some((r) => r.value)) return `<p class="empty-note">${esc(emptyText)}</p>`;
    const max = Math.max(...rows.map((r) => r.value));
    return `<div class="hbars">${rows.map((r) => `
      <div class="hbar ${r.muted ? 'muted' : ''}" title="${esc(r.title || `${r.label}: ${r.text}`)}">
        <span class="hbar-label">${esc(r.label)}</span>
        <span class="hbar-val">${esc(r.text)}</span>
        <span class="hbar-track"><span class="hbar-fill" style="width:${r.value ? Math.max(3, (r.value / max) * 100) : 0}%"></span></span>
      </div>`).join('')}</div>`;
  }

  function vbars(values, labels) {
    const max = Math.max(1, ...values);
    return `<div class="vbars" role="img" aria-label="${esc(values.map((v, i) => `${labels[i]}: ${v}`).join(', '))}">${values.map((v, i) => `
      <div class="vbar" title="${esc(`${labels[i]}: ${v} ${plural(v, 'тренировка', 'тренировки', 'тренировок')}`)}">
        <span class="vbar-num">${v || ''}</span>
        <span class="vbar-fill" style="height:${v ? Math.max(4, (v / max) * 100) : 0}%"></span>
        <span class="vbar-lbl">${labels[i]}</span>
      </div>`).join('')}</div>`;
  }

  function statsHead(ym) {
    const nextAllowed = ym < ymAdd(today().slice(0, 7), 1);
    return `<div class="stats-head">
      <button class="btn ghost" type="button" id="st-back">← Календарь</button>
      <div class="week-nav">
        <button class="icon-btn" type="button" id="st-prev" aria-label="Предыдущий месяц">‹</button>
        <h2>${esc(monthTitle(ym))}</h2>
        <button class="icon-btn" type="button" id="st-next" aria-label="Следующий месяц" ${nextAllowed ? '' : 'disabled'}>›</button>
      </div>
    </div>`;
  }

  function bindStatsHead(el) {
    $('#st-back', el).onclick = () => setView('calendar');
    $('#st-prev', el).onclick = () => { S.statsMonth = ymAdd(S.statsMonth, -1); renderStats(); };
    const next = $('#st-next', el);
    if (next) next.onclick = () => { S.statsMonth = ymAdd(S.statsMonth, 1); renderStats(); };
  }

  async function renderStats() {
    const el = $('#stats');
    const ym = S.statsMonth;
    const seq = ++S.statsSeq;
    if (!S.db) {
      el.innerHTML = `<div class="stats-inner">${statsHead(ym)}<p class="empty-note">Статистика появится, когда календарь подключится к базе.</p></div>`;
      return bindStatsHead(el);
    }
    let list, prev;
    try {
      [list, prev] = await Promise.all([slotsForMonth(ym), slotsForMonth(ymAdd(ym, -1))]);
    } catch {
      el.innerHTML = `<div class="stats-inner">${statsHead(ym)}<p class="empty-note">Не удалось загрузить данные за этот месяц. Проверьте интернет.</p></div>`;
      return bindStatsHead(el);
    }
    if (seq !== S.statsSeq) return;
    const st = computeStats(list, prev);
    const known = new Map([...S.slots, ...[...S.statsCache.values()].flat()].map((x) => [x.id, x]));
    const streak = weekStreak([...known.values()].filter(isDone));
    const n = st.done.length;
    const mp = MONTH_PREP[monthIdx(ym)];

    const tiles = `<section class="tiles">
      <div class="tile"><div class="tile-label">Тренировок</div><div class="tile-value">${n}</div><div class="tile-sub">${esc(deltaText(n - st.prevCount, ym, (v) => String(v)))}</div></div>
      <div class="tile"><div class="tile-label">Время в зале</div><div class="tile-value">${esc(fmtDur(st.minutes))}</div><div class="tile-sub">${esc(deltaText(st.minutes - st.prevMinutes, ym, fmtDur))}</div></div>
      <div class="tile"><div class="tile-label">В среднем</div><div class="tile-value">${n ? esc(fmtDur(Math.round(st.minutes / n))) : '—'}</div><div class="tile-sub">за одну тренировку</div></div>
      <div class="tile"><div class="tile-label">Серия</div><div class="tile-value">${streak} ${plural(streak, 'неделя', 'недели', 'недель')}</div><div class="tile-sub">подряд с тренировками</div></div>
    </section>`;

    const muscleRows = [...st.muscles.entries()].filter(([, v]) => v.count).sort((a, b) => b[1].count - a[1].count || b[1].minutes - a[1].minutes)
      .map(([k, v]) => ({ label: MUSCLE_NAME[k], value: v.count, text: `${v.count} ${plural(v.count, 'раз', 'раза', 'раз')} · ${fmtDur(v.minutes)}` }));
    if (st.untagged) muscleRows.push({ label: 'Не отмечено', value: st.untagged, text: `${st.untagged} ${plural(st.untagged, 'тренировка', 'тренировки', 'тренировок')}`, muted: true });
    const musclesCard = `<section class="card"><h3>Что качали</h3>
      ${hbars(muscleRows, `В ${mp} пока нет прошедших тренировок.`)}
      ${st.untagged ? '<p class="hint" style="margin-top:10px">Откройте тренировку в календаре и отметьте, что качали, — статистика станет точнее.</p>' : ''}
    </section>`;

    const whenCard = `<div class="card-row">
      <section class="card"><h3>Дни недели</h3>${n ? vbars(st.weekday, WD) : '<p class="empty-note">Пока нет данных.</p>'}</section>
      <section class="card"><h3>Время суток</h3>
        ${hbars([
          { label: 'Утро', value: st.daypart[0], text: String(st.daypart[0]), title: `Утро (до 12:00): ${st.daypart[0]}` },
          { label: 'День', value: st.daypart[1], text: String(st.daypart[1]), title: `День (12:00–17:00): ${st.daypart[1]}` },
          { label: 'Вечер', value: st.daypart[2], text: String(st.daypart[2]), title: `Вечер (после 17:00): ${st.daypart[2]}` },
        ], 'Нет данных.')}
        ${st.topStart ? `<p class="hint" style="margin-top:10px">Чаще всего начинаете в <b>${esc(st.topStart[0])}</b>.</p>` : ''}
      </section>
    </div>`;

    const rows = [...st.done.map((x) => ({ x, planned: false })), ...st.planned.map((x) => ({ x, planned: true }))];
    const owners = [...st.byOwner.entries()].map(([k, v]) => `<span class="${colorClass(k)}"><i class="dot"></i> ${esc(nameOf(k))} — ${v}</span>`).join(' · ');
    const listCard = `<section class="card"><h3>Тренировки за ${esc(monthTitle(ym).split(' ')[0].toLowerCase())}</h3>
      ${owners ? `<p class="owners">Предлагали: ${owners}</p>` : ''}
      ${rows.length ? `<ul class="tr-list">${rows.map(({ x, planned }) => `
        <li class="tr-row ${planned ? 'planned' : ''} ${findSlot(x.id) ? 'clickable' : ''}" data-id="${esc(x.id)}">
          <div class="tr-date"><b>${Number(x.date.slice(8))}</b><span>${WD[(new Date(x.date + 'T00:00:00Z').getUTCDay() + 6) % 7]}</span></div>
          <div class="tr-main">
            <div class="tr-time">${esc(x.start)}–${esc(x.end)} · ${esc(fmtDur(durMin(x)))}${planned ? ' <span class="badge-soft">впереди</span>' : ''}</div>
            <div class="tr-meta"><span class="${colorClass(x.ownerKey)}"><i class="dot"></i> ${esc(nameOf(x.ownerKey))}</span>${musclesOf(x).length ? ` · ${esc(musclesLabel(musclesOf(x)))}` : ''}${x.note ? ` · ${esc(x.note)}` : ''}</div>
          </div>
        </li>`).join('')}</ul>` : `<p class="empty-note">В ${mp} тренировок пока нет. Подтверждённые тренировки появятся здесь.</p>`}
    </section>`;

    el.innerHTML = `<div class="stats-inner">${statsHead(ym)}${tiles}${musclesCard}${whenCard}${listCard}</div>`;
    bindStatsHead(el);
    $$('.tr-row.clickable', el).forEach((li) => (li.onclick = () => { setView('calendar'); goToSlot(li.dataset.id); }));
  }

  function setView(v) {
    S.view = v;
    const stats = v === 'stats';
    $('#stats').hidden = !stats;
    for (const sel of ['#banners', '.toolbar', '#daystrip', '#calendar']) $(sel).hidden = stats;
    const btn = $('#btn-stats');
    btn.classList.toggle('active', stats);
    btn.setAttribute('aria-pressed', String(stats));
    if (stats) {
      $('#fab').hidden = true;
      $('#stats').scrollTop = 0;
      renderStats();
    } else {
      S.scrollPending = true;
      renderAll();
    }
  }

  // ───────── подключение к базе ─────────
  async function connectFirebase(config, calId) {
    const [{ initializeApp }, F] = await Promise.all([
      import(`https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-app.js`),
      import(`https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-firestore.js`),
    ]);
    const app = initializeApp(config);
    let fs;
    try { fs = F.initializeFirestore(app, { localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) }); }
    catch { fs = F.getFirestore(app); }
    const base = ['calendars', calId];
    const wrapDoc = (d) => ({ id: d.id, exists: d.exists(), data: () => d.data(), metadata: d.metadata });
    const wrapQS = (s) => ({ docs: s.docs.map(wrapDoc), size: s.size, empty: s.empty, metadata: s.metadata, docChanges: () => s.docChanges().map((c) => ({ type: c.type, doc: wrapDoc(c.doc) })) });
    const docRef = (c, id) => {
      const r = F.doc(fs, ...base, c, id);
      return { id, get: async () => wrapDoc(await F.getDoc(r)), set: (d) => F.setDoc(r, d), update: (d) => F.updateDoc(r, d), delete: () => F.deleteDoc(r) };
    };
    const makeQuery = (c, cons = []) => {
      const build = () => F.query(F.collection(fs, ...base, c), ...cons);
      return {
        where: (f, op, v) => makeQuery(c, [...cons, F.where(f, op, v)]),
        orderBy: (f, d) => makeQuery(c, [...cons, F.orderBy(f, d)]),
        limit: (n) => makeQuery(c, [...cons, F.limit(n)]),
        get: async () => wrapQS(await F.getDocs(build())),
        onSnapshot: (next, err) => F.onSnapshot(build(), (s) => next(wrapQS(s)), err),
      };
    };
    return { collection: (c) => Object.assign(makeQuery(c), { doc: (id) => docRef(c, id) }) };
  }

  function validSlot(id, d) {
    return d && isDate(d.date) && isTime(d.start) && isTime(d.end) && typeof d.ownerKey === 'string'
      ? { id, ownerKey: d.ownerKey, date: d.date, start: d.start, end: d.end, note: typeof d.note === 'string' ? d.note : '', status: ['free', 'confirmed', 'declined'].includes(d.status) ? d.status : 'free', responderKey: typeof d.responderKey === 'string' ? d.responderKey : null, responseNote: typeof d.responseNote === 'string' ? d.responseNote : '', muscles: Array.isArray(d.muscles) ? sortMuscles(d.muscles.filter((k) => MUSCLE_NAME[k])) : [], createdAt: Number(d.createdAt) || 0, updatedAt: Number(d.updatedAt) || 0 }
      : null;
  }

  function onError(e) {
    S.fatal = e?.code === 'permission-denied'
      ? 'База отклонила доступ. Проверьте правила Firestore (см. README) и ссылку на календарь.'
      : 'Не удалось загрузить календарь. Проверьте интернет и обновите страницу.';
    renderAll();
  }

  function subscribe() {
    const db = S.db;
    const timer = setTimeout(() => { S.stale = true; renderBanners(); }, 10000);
    const fresh = (snap) => { if (!snap.metadata.fromCache) { clearTimeout(timer); S.stale = false; } };

    S.unsub.push(db.collection('members').onSnapshot((snap) => {
      fresh(snap);
      const map = new Map();
      for (const d of snap.docs) {
        const v = d.data();
        if (v && typeof v.name === 'string') map.set(d.id, { name: v.name.slice(0, 40), phone: String(v.phone || '').replace(/\D/g, ''), color: Number(v.color) || 0, createdAt: Number(v.createdAt) || 0 });
      }
      S.members = map;
      S.loaded.members = true;
      if (S.meKey && !map.has(S.meKey) && !snap.metadata.fromCache) { S.meKey = null; }
      renderAll();
      if (S.modal?.type === 'slot') { const s = findSlot(S.modal.id); if (s) renderSlotModal(s, { keep: true }); }
      if (!snap.metadata.fromCache && !me() && !S.whoShown && !S.modal) { S.whoShown = true; openWho(); }
      pruneOld();
    }, onError));

    S.unsub.push(db.collection('slots').where('date', '>=', addDays(today(), -120)).onSnapshot((snap) => {
      fresh(snap);
      S.slots = snap.docs.map((d) => validSlot(d.id, d.data())).filter(Boolean);
      S.loaded.slots = true;
      renderAll();
      if (S.modal?.type === 'slot') {
        const s = findSlot(S.modal.id);
        if (s) renderSlotModal(s, { keep: true });
        else { closeModal(); toast('Эту запись удалили'); }
      }
      if (S.pendingSlot && me()) { const id = S.pendingSlot; S.pendingSlot = null; goToSlot(id); }
    }, onError));

    S.unsub.push(db.collection('history').orderBy('createdAt', 'desc').limit(60).onSnapshot((snap) => {
      fresh(snap);
      const first = !S.loaded.history;
      S.history = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((h) => h && typeof h.actorKey === 'string' && h.data);
      S.loaded.history = true;
      if (!first) {
        for (const ch of snap.docChanges()) {
          const h = ch.doc.data();
          if (ch.type === 'added' && h && h.actorKey !== S.meKey && Number(h.createdAt) > Date.now() - 120000) {
            const slot = h.action === 'confirmed' ? findSlot(h.slotId) : null;
            toast(`🔄 ${nameOf(h.actorKey)}: ${describe({ ...h })}`, slot && slot.date >= today()
              ? { actions: [{ label: '⏰ Напомнить мне', onClick: () => addReminder(slot) }], timeout: 15000 }
              : { timeout: 7000 });
          }
        }
      }
      renderBanners();
    }, onError));
  }

  async function connect() {
    const cfg = window.GYM_CONFIG || {};
    const testDb = window.__gymTestDb;
    if (!cfg.firebase && !testDb) { S.fatal = ''; renderAll(); return renderStart({ setup: true }); }
    const params = hashParams();
    const fromHash = params.get('c');
    S.calId = fromHash && /^[A-Za-z0-9]{20,64}$/.test(fromHash) ? fromHash : LS.get('gymcal:last');
    if (!S.calId) { renderAll(); return renderStart({ setup: false }); }
    LS.set('gymcal:last', S.calId);
    S.pendingSlot = /^[A-Za-z0-9]+$/.test(params.get('slot') || '') ? params.get('slot') : null;
    if (!fromHash || params.get('slot')) cleanHash();
    S.meKey = LS.get(meStorageKey());
    if (S.meKey) loadSeen();
    try {
      S.db = testDb ? testDb(S.calId) : await connectFirebase(cfg.firebase, S.calId);
    } catch {
      S.fatal = 'Не удалось подключиться к базе. Проверьте интернет и обновите страницу.';
      return renderAll();
    }
    renderAll();
    subscribe();
  }

  // ───────── запуск ─────────
  $('#prev').onclick = () => shiftWeek(-7);
  $('#next').onclick = () => shiftWeek(7);
  $('#today').onclick = () => selectDay(today());
  $('#add').onclick = () => openForm({});
  $('#fab').onclick = () => openForm({});
  $('#btn-history').onclick = openHistory;
  $('#btn-stats').onclick = () => setView(S.view === 'stats' ? 'calendar' : 'stats');
  $('#btn-settings').onclick = openSettings;
  MOBILE.addEventListener('change', () => { S.scrollPending = true; renderAll(); });
  window.addEventListener('hashchange', () => {
    const p = hashParams();
    if (p.get('c') && p.get('c') !== S.calId) return location.reload();
    if (p.get('slot')) { const id = p.get('slot'); cleanHash(); goToSlot(id); }
  });
  setInterval(() => { if (!document.hidden && !S.modal && S.view === 'calendar') renderCalendar(); }, 60000);

  let touch = null;
  const cal = $('#calendar');
  cal.addEventListener('touchstart', (e) => { touch = { x: e.touches[0].clientX, y: e.touches[0].clientY }; }, { passive: true });
  cal.addEventListener('touchend', (e) => {
    if (!touch || !MOBILE.matches) return;
    const dx = e.changedTouches[0].clientX - touch.x, dy = e.changedTouches[0].clientY - touch.y;
    touch = null;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) selectDay(addDays(S.day, dx < 0 ? 1 : -1));
  }, { passive: true });

  renderAll();
  connect();
})();
