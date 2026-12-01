// Общий календарь тренировок — клиентская часть (без сборки и фреймворков).

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const HOUR_START = 6;
const HOUR_END = 24;
const MOBILE = window.matchMedia('(max-width: 760px)');
const WD = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

const I = {
  history:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3 2"/></svg>',
  settings:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/></svg>',
  chat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"><path d="M20.5 11.6a8.4 8.4 0 0 1-12.4 7.4L3.5 20.5l1.5-4.4a8.4 8.4 0 1 1 15.5-4.5z"/></svg>',
  close:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
};

const state = {
  me: null,
  users: [],
  usersById: new Map(),
  tz: 'Europe/Moscow',
  whatsapp: { live: false },
  icsUrl: '',
  reminderMinutes: 0,
  weekStart: null,
  day: null,
  slots: [],
  pending: [],
  es: null,
  modal: null, // { type: 'slot', id } — чтобы обновлять открытое окно при изменениях
  refreshSeq: 0,
};

// ───────── даты ─────────
const addDays = (d, n) => {
  const x = new Date(`${d}T00:00:00Z`);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};
const weekStartOf = (d) => addDays(d, -((new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7));
const weekdayIndex = (d) => (new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7;
const today = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: state.tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(
    new Date(),
  );
const nowMinutes = () => {
  const [h, m] = new Intl.DateTimeFormat('en-GB', { timeZone: state.tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .format(new Date())
    .split(':')
    .map(Number);
  return h * 60 + m;
};
const toMin = (t) => {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
};
const fromMin = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const fmt = (d, opts) => new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC', ...opts }).format(new Date(`${d}T00:00:00Z`));
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const fmtShort = (d) => fmt(d, { weekday: 'short', day: 'numeric', month: 'short' }); // пн, 7 дек.
const fmtLong = (d) => cap(fmt(d, { weekday: 'long', day: 'numeric', month: 'long' })); // Понедельник, 7 декабря
const when = (s) => `${fmtShort(s.date)}, ${s.start}–${s.end}`;

function relDay(d) {
  const t = today();
  if (d === t) return 'Сегодня';
  if (d === addDays(t, 1)) return 'Завтра';
  if (d === addDays(t, -1)) return 'Вчера';
  return null;
}

function rangeLabel(start) {
  const end = addDays(start, 6);
  const y1 = start.slice(0, 4);
  const y2 = end.slice(0, 4);
  const thisYear = today().slice(0, 4);
  const yearSuffix = y2 !== thisYear || y1 !== y2 ? ` ${y2}` : '';
  if (start.slice(0, 7) === end.slice(0, 7)) {
    return `${Number(start.slice(8))}–${fmt(end, { day: 'numeric', month: 'long' })}${yearSuffix}`;
  }
  return `${fmt(start, { day: 'numeric', month: 'short' })} – ${fmt(end, { day: 'numeric', month: 'short' })}${yearSuffix}`;
}

function timeAgo(ms) {
  const diff = (Date.now() - ms) / 1000;
  if (diff < 60) return 'только что';
  if (diff < 3600) return `${Math.floor(diff / 60)} мин назад`;
  if (diff < 86400 && new Date(ms).toDateString() === new Date().toDateString()) return `${Math.floor(diff / 3600)} ч назад`;
  return new Intl.DateTimeFormat('ru-RU', { timeZone: state.tz, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(
    new Date(ms),
  );
}

// ───────── API ─────────
class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function api(path, { method = 'GET', body } = {}) {
  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : {},
      body: body !== undefined ? JSON.stringify(body) : undefined,
      credentials: 'same-origin',
    });
  } catch {
    throw new ApiError(0, 'Нет связи с сервером. Проверьте интернет');
  }
  const data = (res.headers.get('content-type') || '').includes('json') ? await res.json() : null;
  if (!res.ok) {
    const err = new ApiError(res.status, data?.error || `Ошибка ${res.status}`);
    if (res.status === 401 && path !== '/me') {
      state.me = null;
      closeModal();
      renderLogin();
    }
    throw err;
  }
  return data;
}

const user = (id) => state.usersById.get(id);
const userName = (id) => user(id)?.name ?? '—';
const colorClass = (id) => `c${(user(id)?.color ?? 0) % 4}`;
const others = () => state.users.filter((u) => u.id !== state.me.id);

// ───────── уведомления на экране ─────────
function toast(text, { sub, action, timeout = 4500 } = {}) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = `<div class="toast-text"><span>${esc(text)}</span>${sub ? `<small>${esc(sub)}</small>` : ''}</div>${
    action ? `<a class="toast-action" href="${esc(action.href)}" target="_blank" rel="noopener">${I.chat}${esc(action.label)}</a>` : ''
  }<button class="toast-x" aria-label="Закрыть">×</button>`;
  const remove = () => el.remove();
  el.querySelector('.toast-x').onclick = remove;
  el.querySelector('.toast-action')?.addEventListener('click', () => setTimeout(remove, 300));
  $('#toasts').append(el);
  setTimeout(remove, timeout);
  while ($('#toasts').children.length > 3) $('#toasts').firstChild.remove();
}

/** Сообщение после действия: отправлено ли уведомление в WhatsApp. */
function notifyToast(text, notify = []) {
  if (!notify.length) return toast(text);
  const sent = notify.filter((n) => n.sent).map((n) => n.name);
  const manual = notify.filter((n) => !n.sent && n.waLink);
  if (!manual.length) return toast(text, { sub: `✓ Уведомление в WhatsApp отправлено: ${sent.join(', ')}` });
  const n = manual[0];
  toast(text, {
    sub: n.error
      ? `Не удалось отправить автоматически. Уведомить в WhatsApp: ${n.name}`
      : `Уведомить в WhatsApp: ${n.name}`,
    action: { label: 'Отправить', href: n.waLink },
    timeout: 15000,
  });
}

// ───────── вход ─────────
function renderLogin(errorText = '') {
  stopEvents();
  let savedPhone = '';
  try {
    savedPhone = localStorage.getItem('phone') || '';
  } catch {
    /* хранилище недоступно */
  }
  $('#app').innerHTML = `
    <main class="login">
      <div class="login-card">
        <div class="login-logo"><img src="/icon.svg" alt=""></div>
        <h1>Календарь тренировок</h1>
        <p class="lead">Общий календарь на двоих. Вход — по коду, который придёт в WhatsApp.</p>

        <form id="phone-form" class="stack" novalidate>
          <label class="field"><span>Номер WhatsApp</span>
            <input id="phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="+7 900 123-45-67" value="${esc(savedPhone)}" required>
          </label>
          <button class="btn primary big" type="submit">${I.chat} Получить код в WhatsApp</button>
        </form>

        <form id="code-form" class="stack" hidden novalidate>
          <p class="hint" id="code-hint"></p>
          <div class="dev-code" id="dev-code" hidden></div>
          <label class="field"><span>Код из сообщения</span>
            <input id="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="000000" required>
          </label>
          <button class="btn primary big" type="submit">Войти</button>
          <div class="row between">
            <button type="button" class="link" id="change-phone">Другой номер</button>
            <button type="button" class="link" id="resend" disabled>Отправить ещё раз</button>
          </div>
        </form>

        <p class="error" id="login-error" role="alert">${esc(errorText)}</p>
      </div>
    </main>`;

  const phoneForm = $('#phone-form');
  const codeForm = $('#code-form');
  const errorEl = $('#login-error');
  let phone = '';
  let timer;

  const startResendTimer = () => {
    let left = 60;
    const btn = $('#resend');
    btn.disabled = true;
    clearInterval(timer);
    const tick = () => {
      btn.textContent = left > 0 ? `Отправить ещё раз (${left})` : 'Отправить ещё раз';
      btn.disabled = left > 0;
      if (left-- <= 0) clearInterval(timer);
    };
    tick();
    timer = setInterval(tick, 1000);
  };

  async function requestCode() {
    errorEl.textContent = '';
    const btn = phoneForm.querySelector('button');
    btn.disabled = true;
    try {
      const r = await api('/auth/request-code', { method: 'POST', body: { phone } });
      try {
        localStorage.setItem('phone', $('#phone').value);
      } catch {
        /* ignore */
      }
      phoneForm.hidden = true;
      codeForm.hidden = false;
      $('#code-hint').textContent = r.live
        ? `Мы отправили 6-значный код в WhatsApp на номер ${$('#phone').value}.`
        : 'WhatsApp на сервере ещё не подключён — код напечатан в логе сервера.';
      const dev = $('#dev-code');
      dev.hidden = !r.devCode;
      if (r.devCode) dev.innerHTML = `Режим разработки, код: <b>${esc(r.devCode)}</b>`;
      $('#code').value = '';
      $('#code').focus();
      startResendTimer();
    } catch (e) {
      errorEl.textContent = e.message;
    } finally {
      btn.disabled = false;
    }
  }

  phoneForm.onsubmit = (e) => {
    e.preventDefault();
    phone = $('#phone').value.trim();
    if (phone.replace(/\D/g, '').length < 10) {
      errorEl.textContent = 'Введите номер полностью, с кодом страны';
      return;
    }
    requestCode();
  };

  codeForm.onsubmit = async (e) => {
    e.preventDefault();
    errorEl.textContent = '';
    const code = $('#code').value.replace(/\D/g, '');
    if (code.length !== 6) {
      errorEl.textContent = 'Код состоит из 6 цифр';
      return;
    }
    const btn = codeForm.querySelector('button[type=submit]');
    btn.disabled = true;
    try {
      await api('/auth/verify', { method: 'POST', body: { phone, code } });
      clearInterval(timer);
      await boot();
    } catch (err) {
      errorEl.textContent = err.message;
      btn.disabled = false;
    }
  };

  $('#code').addEventListener('input', (e) => {
    const v = e.target.value.replace(/\D/g, '').slice(0, 6);
    e.target.value = v;
    if (v.length === 6) codeForm.requestSubmit();
  });
  $('#change-phone').onclick = () => {
    clearInterval(timer);
    codeForm.hidden = true;
    phoneForm.hidden = false;
    errorEl.textContent = '';
    $('#phone').focus();
  };
  $('#resend').onclick = requestCode;
}

// ───────── основной экран ─────────
function renderShell() {
  $('#app').innerHTML = `
    <div class="shell">
    <header class="topbar">
      <div class="brand"><img src="/icon.svg" alt=""><span>Тренировки</span></div>
      <div class="top-actions">
        <button class="icon-btn" id="btn-history" title="История изменений" aria-label="История изменений">${I.history}</button>
        <button class="icon-btn" id="btn-settings" title="Настройки" aria-label="Настройки">${I.settings}</button>
      </div>
    </header>
    <section id="pending" class="pending" hidden></section>
    <nav class="toolbar">
      <div class="week-nav">
        <button class="icon-btn" id="prev" aria-label="Предыдущая неделя">‹</button>
        <h2 id="range"></h2>
        <button class="icon-btn" id="next" aria-label="Следующая неделя">›</button>
      </div>
      <button class="btn ghost" id="today">Сегодня</button>
      <div class="spacer"></div>
      <div class="legend" id="legend"></div>
      <button class="btn primary add-btn" id="add">+ Свободное время</button>
    </nav>
    <div id="daystrip" class="daystrip"></div>
    <main id="calendar" class="calendar"></main>
    </div>
    <button class="fab" id="fab" aria-label="Добавить свободное время">+</button>`;

  $('#legend').innerHTML = state.users
    .map((u) => `<span class="legend-item ${colorClass(u.id)}"><i class="dot"></i>${esc(u.name)}${u.id === state.me.id ? ' (я)' : ''}</span>`)
    .join('');

  $('#prev').onclick = () => shiftWeek(-7);
  $('#next').onclick = () => shiftWeek(7);
  $('#today').onclick = () => {
    state.day = today();
    state.weekStart = weekStartOf(state.day);
    state.scrollPending = true;
    refresh();
  };
  $('#add').onclick = () => openForm({});
  $('#fab').onclick = () => openForm({});
  $('#btn-history').onclick = openHistory;
  $('#btn-settings').onclick = openSettings;

  // свайп влево/вправо по календарю на телефоне — смена дня
  let touch = null;
  const cal = $('#calendar');
  cal.addEventListener('touchstart', (e) => (touch = { x: e.touches[0].clientX, y: e.touches[0].clientY }), { passive: true });
  cal.addEventListener(
    'touchend',
    (e) => {
      if (!touch || !MOBILE.matches) return;
      const dx = e.changedTouches[0].clientX - touch.x;
      const dy = e.changedTouches[0].clientY - touch.y;
      touch = null;
      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) selectDay(addDays(state.day, dx < 0 ? 1 : -1));
    },
    { passive: true },
  );
}

function shiftWeek(n) {
  state.weekStart = addDays(state.weekStart, n);
  state.day = addDays(state.day, n);
  state.scrollPending = true;
  refresh();
}

function selectDay(d) {
  state.day = d;
  state.scrollPending = true;
  const ws = weekStartOf(d);
  if (ws !== state.weekStart) {
    state.weekStart = ws;
    refresh();
  } else {
    renderDayStrip();
    renderCalendar();
  }
}

function renderAll() {
  $('#range').textContent = rangeLabel(state.weekStart);
  renderPending();
  renderDayStrip();
  renderCalendar();
}

function renderPending() {
  const el = $('#pending');
  const list = state.pending;
  el.hidden = !list.length;
  if (!list.length) return;
  el.innerHTML = `
    <div class="pending-title">🔔 Ждут подтверждения: ${list.length}</div>
    <div class="pending-list">${list
      .slice(0, 6)
      .map(
        (s) =>
          `<button class="pending-item ${colorClass(s.ownerId)}" data-id="${s.id}"><i class="dot"></i><b>${esc(
            relDay(s.date) ?? fmtShort(s.date),
          )}</b> ${s.start}–${s.end} · ${esc(userName(s.ownerId))}</button>`,
      )
      .join('')}</div>`;
  $$('.pending-item', el).forEach((b) => (b.onclick = () => goToSlot(Number(b.dataset.id))));
}

function renderDayStrip() {
  const t = today();
  const byDay = groupBy(state.slots, (s) => s.date);
  $('#daystrip').innerHTML = Array.from({ length: 7 }, (_, i) => {
    const d = addDays(state.weekStart, i);
    const dots = (byDay.get(d) || [])
      .filter((s) => s.status !== 'declined')
      .slice(0, 4)
      .map((s) => `<i class="${colorClass(s.ownerId)} ${s.status === 'free' ? 'free' : ''}"></i>`)
      .join('');
    const cls = [d === t && 'is-today', d < t && 'is-past', d === state.day && 'active'].filter(Boolean).join(' ');
    return `<button class="ds-day ${cls}" data-date="${d}"><span>${WD[i]}</span><b>${Number(d.slice(8))}</b><div class="ds-dots">${dots}</div></button>`;
  }).join('');
  $$('.ds-day').forEach((b) => (b.onclick = () => selectDay(b.dataset.date)));
}

function groupBy(list, key) {
  const m = new Map();
  for (const x of list) {
    const k = key(x);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(x);
  }
  return m;
}

/** Раскладка пересекающихся слотов по колонкам внутри дня. */
function layoutDay(slots) {
  const items = slots
    .map((s) => ({ s, a: toMin(s.start), b: toMin(s.end) }))
    .sort((x, y) => x.a - y.a || y.b - x.b);
  const out = [];
  let cluster = [];
  let clusterEnd = -1;
  const flush = () => {
    const cols = [];
    for (const it of cluster) {
      let c = cols.findIndex((end) => end <= it.a);
      if (c < 0) {
        c = cols.length;
        cols.push(0);
      }
      cols[c] = it.b;
      it.col = c;
    }
    for (const it of cluster) it.ncol = cols.length;
    out.push(...cluster);
    cluster = [];
  };
  for (const it of items) {
    if (cluster.length && it.a >= clusterEnd) {
      flush();
      clusterEnd = -1;
    }
    cluster.push(it);
    clusterEnd = Math.max(clusterEnd, it.b);
  }
  if (cluster.length) flush();
  return out;
}

/** Свободное время разных людей, которое пересекается, — «совпадение» ⚡ */
function findMatches(slots) {
  const set = new Set();
  const free = slots.filter((s) => s.status === 'free');
  for (let i = 0; i < free.length; i++) {
    for (let j = i + 1; j < free.length; j++) {
      const a = free[i];
      const b = free[j];
      if (a.date === b.date && a.ownerId !== b.ownerId && toMin(a.start) < toMin(b.end) && toMin(b.start) < toMin(a.end)) {
        set.add(a.id);
        set.add(b.id);
      }
    }
  }
  return set;
}

function renderCalendar() {
  const mobile = MOBILE.matches;
  const t = today();
  const days = mobile ? [state.day] : Array.from({ length: 7 }, (_, i) => addDays(state.weekStart, i));
  const visible = state.slots.filter((s) => days.includes(s.date));
  let hStart = HOUR_START;
  let hEnd = HOUR_END;
  for (const s of visible) {
    hStart = Math.min(hStart, Math.floor(toMin(s.start) / 60));
    hEnd = Math.max(hEnd, Math.ceil(toMin(s.end) / 60));
  }
  const hours = hEnd - hStart;
  const byDay = groupBy(visible, (s) => s.date);
  const matches = findMatches(state.slots);
  const nowM = nowMinutes();

  const head = mobile
    ? ''
    : `<div class="cal-head"><div></div>${days
        .map(
          (d, i) =>
            `<div class="day-head ${d === t ? 'is-today' : ''} ${d < t ? 'is-past' : ''}"><span>${WD[i]}</span><b>${Number(d.slice(8))}</b></div>`,
        )
        .join('')}</div>`;

  const labels = Array.from({ length: hours }, (_, i) =>
    `<div class="hour-label ${i === 0 ? 'first' : ''}" style="top:calc(var(--hour) * ${i})">${String(hStart + i).padStart(2, '0')}:00</div>`,
  ).join('');

  const cols = days
    .map((d) => {
      const slotsHtml = layoutDay(byDay.get(d) || [])
        .map((it) => renderSlot(it, hStart, matches))
        .join('');
      const now =
        d === t && nowM >= hStart * 60 && nowM <= hEnd * 60
          ? `<div class="now-line" style="top:calc(var(--hour) * ${(nowM - hStart * 60) / 60})"></div>`
          : '';
      return `<div class="day-col ${d < t ? 'is-past' : ''} ${d === t ? 'is-today' : ''}" data-date="${d}">${now}${slotsHtml}</div>`;
    })
    .join('');

  $('#calendar').innerHTML = `
    <div class="cal" style="--days:${days.length};--hours:${hours}">
      ${head}
      <div class="cal-body" data-hstart="${hStart}"><div class="gutter">${labels}</div>${cols}</div>
    </div>`;

  $$('#calendar .slot').forEach((b) => (b.onclick = () => openSlot(Number(b.dataset.id))));
  $$('#calendar .day-col').forEach((col) => (col.onclick = (e) => onColumnClick(e, col, hStart)));

  if (state.scrollPending) {
    // прокрутка к нужной записи / первому событию / текущему времени
    state.scrollPending = false;
    const container = $('#calendar');
    const first = visible.map((s) => toMin(s.start)).sort((a, b) => a - b)[0];
    const target = state.scrollTarget ?? first ?? (days.includes(t) ? Math.max(nowM - 60, hStart * 60) : 8 * 60);
    state.scrollTarget = null;
    const hourPx = parseFloat(getComputedStyle(container).getPropertyValue('--hour')) || 48;
    const headH = $('.cal-head', container)?.offsetHeight ?? 0;
    const y = $('.cal-body', container).offsetTop + ((target - hStart * 60) / 60) * hourPx - headH - 16;
    container.scrollTop = Math.max(0, y);
  }
}

function renderSlot({ s, col, ncol }, hStart, matches) {
  const top = (toMin(s.start) - hStart * 60) / 60;
  const height = (toMin(s.end) - toMin(s.start)) / 60;
  const mine = s.ownerId === state.me.id;
  const icon = s.status === 'confirmed' ? '✓ ' : s.status === 'declined' ? '✕ ' : matches.has(s.id) ? '⚡ ' : '';
  const classes = [
    'slot',
    colorClass(s.ownerId),
    `s-${s.status}`,
    mine && 'mine',
    matches.has(s.id) && 'match',
    height <= 1 && 'short',
    height <= 0.75 && 'compact',
    ncol > 1 && 'narrow',
  ]
    .filter(Boolean)
    .join(' ');
  const label = `${userName(s.ownerId)}, ${s.start}–${s.end}, ${
    { free: 'ждёт подтверждения', confirmed: 'подтверждено', declined: 'отклонено' }[s.status]
  }`;
  return `<button class="${classes}" data-id="${s.id}" aria-label="${esc(label)}"
    style="top:calc(var(--hour) * ${top} + 1px);height:calc(var(--hour) * ${height} - 2px);left:calc(${col} * 100% / ${ncol} + 3px);width:calc(100% / ${ncol} - 6px)">
      <span class="slot-time">${s.start}–<wbr>${s.end}</span>
      <span class="slot-who">${icon}${esc(userName(s.ownerId))}</span>
      ${s.note ? `<span class="slot-note">${esc(s.note)}</span>` : ''}
    </button>`;
}

function onColumnClick(e, col, hStart) {
  if (e.target.closest('.slot')) return;
  const d = col.dataset.date;
  if (d < today()) return toast('Этот день уже прошёл');
  const hourPx = parseFloat(getComputedStyle(col).getPropertyValue('--hour')) || 48;
  const y = e.clientY - col.getBoundingClientRect().top;
  const start = Math.min(hStart * 60 + Math.floor((y / hourPx) * 2) * 30, 22 * 60 + 30);
  openForm({ date: d, start: fromMin(start) });
}

// ───────── загрузка данных ─────────
async function refresh() {
  const seq = ++state.refreshSeq;
  const from = state.weekStart;
  const to = addDays(from, 6);
  try {
    const [a, b] = await Promise.all([api(`/slots?from=${from}&to=${to}`), api('/pending')]);
    if (seq !== state.refreshSeq) return;
    state.slots = a.slots;
    state.pending = b.slots;
    renderAll();
    if (state.modal?.type === 'slot') {
      const s = findSlot(state.modal.id);
      if (s) renderSlotModal(s, { keep: true });
    }
  } catch (e) {
    if (e.status !== 401) toast(e.message);
  }
}

function findSlot(id) {
  return state.slots.find((s) => s.id === id) || state.pending.find((s) => s.id === id);
}

async function goToSlot(id) {
  try {
    const { slot } = await api(`/slots/${id}`);
    state.day = slot.date;
    state.scrollPending = true;
    state.scrollTarget = toMin(slot.start);
    if (weekStartOf(slot.date) !== state.weekStart) {
      state.weekStart = weekStartOf(slot.date);
      await refresh();
    } else {
      renderAll();
    }
    renderSlotModal(findSlot(id) || slot);
  } catch (e) {
    toast(e.message);
  }
}

function startEvents() {
  stopEvents();
  const es = new EventSource('/api/events');
  es.addEventListener('change', (e) => {
    let by = null;
    try {
      by = JSON.parse(e.data).by;
    } catch {
      /* ignore */
    }
    refresh();
    if (by && by !== state.me?.id) toast(`🔄 ${userName(by)}: изменения в календаре`);
  });
  state.es = es;
}

function stopEvents() {
  state.es?.close();
  state.es = null;
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || !state.me) return;
  if (!state.es || state.es.readyState === EventSource.CLOSED) startEvents();
  refresh();
});

// ───────── модальные окна ─────────
function openModal(html, { onClose } = {}) {
  const root = $('#modal-root');
  root.innerHTML = `<div class="modal-backdrop"></div><div class="modal" role="dialog" aria-modal="true">${html}</div>`;
  root.classList.add('open');
  document.body.classList.add('modal-open');
  $('.modal-backdrop', root).onclick = closeModal;
  $$('[data-dismiss]', root).forEach((b) => (b.onclick = closeModal));
  root._onClose = onClose;
  return $('.modal', root);
}

function closeModal() {
  const root = $('#modal-root');
  if (!root.classList.contains('open')) return;
  root.classList.remove('open');
  root.innerHTML = '';
  document.body.classList.remove('modal-open');
  state.modal = null;
  root._onClose?.();
}

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeModal();
});

const modalHead = (title) =>
  `<div class="modal-head"><h3>${title}</h3><button class="icon-btn" data-dismiss aria-label="Закрыть">${I.close}</button></div>`;

async function withBusy(btn, fn) {
  btn.disabled = true;
  try {
    await fn();
  } catch (e) {
    toast(e.message);
    btn.disabled = false;
  }
}

// Окно слота
function openSlot(id) {
  const s = findSlot(id);
  if (s) renderSlotModal(s);
  else goToSlot(id);
}

function renderSlotModal(s, { keep = false } = {}) {
  // не перерисовываем окно, если пользователь пишет комментарий
  if (keep && $('#decline-box') && !$('#decline-box').hidden) return;
  const owner = user(s.ownerId);
  const mine = s.ownerId === state.me.id;
  const past = s.date < today();
  const responder = s.responderId ? userName(s.responderId) : '';
  const rel = relDay(s.date);
  const myOverlap =
    !mine &&
    s.status === 'free' &&
    state.slots.some(
      (x) => x.ownerId === state.me.id && x.status === 'free' && x.date === s.date && toMin(x.start) < toMin(s.end) && toMin(s.start) < toMin(x.end),
    );

  const status = {
    free: `<div class="status free">⏳ <div>Свободное время · ждёт подтверждения</div></div>`,
    confirmed: `<div class="status confirmed">✅ <div>Тренировка подтверждена${responder ? ` · ${esc(responder)}` : ''}</div></div>`,
    declined: `<div class="status declined">❌ <div>${esc(responder)}: не получится${
      s.responseNote ? `<span class="comment">«${esc(s.responseNote)}»</span>` : ''
    }</div></div>`,
  }[s.status];

  let actions = '';
  if (mine) {
    actions = `<div class="actions split">
        <button class="btn danger" id="act-delete">Удалить</button>
        ${past ? '' : '<button class="btn primary" id="act-edit">Изменить</button>'}
      </div>`;
  } else if (!past) {
    const confirmBtn =
      s.status !== 'confirmed'
        ? `<button class="btn ok" id="act-confirm">✅ ${s.status === 'declined' ? 'Всё-таки смогу' : 'Подтвердить'}</button>`
        : '';
    const declineBtn =
      s.status !== 'declined'
        ? `<button class="btn" id="act-decline">${s.status === 'confirmed' ? 'Отменить участие' : 'Не смогу'}</button>`
        : '';
    actions = `
      <div id="decline-box" class="stack" hidden>
        <label class="field"><span>Комментарий <i>(необязательно)</i></span>
          <textarea id="decline-comment" maxlength="200" placeholder="Например: давай в среду?"></textarea></label>
        <div class="actions"><button class="btn ghost" id="decline-cancel">Назад</button><button class="btn primary" id="decline-send">Отправить</button></div>
      </div>
      <div class="actions" id="main-actions">
        <button class="btn ghost" id="act-propose">Предложить другое время</button>
        ${declineBtn}${confirmBtn}
      </div>`;
  }

  const html = `
    ${modalHead(mine ? 'Моё свободное время' : 'Свободное время партнёра')}
    <div class="slot-card ${colorClass(s.ownerId)}">
      <div class="who"><i class="dot"></i>${esc(owner?.name)}${mine ? ' (я)' : ''}</div>
      <div class="when">${s.start}–${s.end}<small>${rel ? `${rel}, ` : ''}${esc(fmtLong(s.date))}</small></div>
      ${s.note ? `<div class="note">📝 ${esc(s.note)}</div>` : ''}
    </div>
    ${status}
    ${myOverlap ? '<div class="match-hint">⚡ В это время у меня тоже отмечено свободное время</div>' : ''}
    ${past ? '<p class="hint">Этот день уже прошёл.</p>' : ''}
    ${actions}`;

  const modal = keep && state.modal?.type === 'slot' ? Object.assign($('#modal-root .modal'), { innerHTML: html }) : openModal(html);
  $$('[data-dismiss]', modal).forEach((b) => (b.onclick = closeModal));
  state.modal = { type: 'slot', id: s.id };

  const run = (btn, fn) => btn && (btn.onclick = () => withBusy(btn, fn));

  run($('#act-confirm', modal), async () => {
    const r = await api(`/slots/${s.id}/confirm`, { method: 'POST', body: {} });
    closeModal();
    notifyToast('Тренировка подтверждена ✅', r.notify);
    refresh();
  });
  const deleteBtn = $('#act-delete', modal);
  if (deleteBtn) {
    deleteBtn.onclick = () => {
      const msg = s.status === 'confirmed' ? 'Отменить подтверждённую тренировку?' : 'Удалить это свободное время?';
      if (!confirm(msg)) return;
      withBusy(deleteBtn, async () => {
        const r = await api(`/slots/${s.id}`, { method: 'DELETE' });
        closeModal();
        notifyToast('Удалено', r.notify);
        refresh();
      });
    };
  }
  const editBtn = $('#act-edit', modal);
  if (editBtn) editBtn.onclick = () => openForm({ slot: s });
  const proposeBtn = $('#act-propose', modal);
  if (proposeBtn) proposeBtn.onclick = () => openForm({ date: s.date, start: s.start, end: s.end });

  const declineBtn = $('#act-decline', modal);
  if (declineBtn) {
    declineBtn.onclick = () => {
      $('#decline-box', modal).hidden = false;
      $('#main-actions', modal).hidden = true;
      $('#decline-comment', modal).focus();
    };
    $('#decline-cancel', modal).onclick = () => {
      $('#decline-box', modal).hidden = true;
      $('#main-actions', modal).hidden = false;
    };
    run($('#decline-send', modal), async () => {
      const comment = $('#decline-comment', modal).value;
      const r = await api(`/slots/${s.id}/decline`, { method: 'POST', body: { comment } });
      closeModal();
      notifyToast('Ответ отправлен', r.notify);
      refresh();
    });
  }
}

// Форма: добавить / изменить
function openForm({ slot, date, start, end }) {
  const isEdit = Boolean(slot);
  const t = today();
  const d = slot?.date ?? date ?? (state.day && state.day >= t ? state.day : t);
  const st = slot?.start ?? start ?? '18:00';
  const en = slot?.end ?? end ?? fromMin(Math.min(toMin(st) + 90, 23 * 60 + 45));
  const partnerNames = others()
    .map((u) => u.name)
    .join(', ');

  const modal = openModal(`
    ${modalHead(isEdit ? 'Изменить время' : 'Свободное время для тренировки')}
    <form id="slot-form" class="stack" novalidate>
      <label class="field"><span>Дата</span><input type="date" name="date" value="${d}" min="${t}" required></label>
      <div class="row2">
        <label class="field"><span>Начало</span><input type="time" name="start" value="${st}" step="900" required></label>
        <label class="field"><span>Конец</span><input type="time" name="end" value="${en}" step="900" required></label>
      </div>
      <div class="chips" role="group" aria-label="Длительность">
        <button type="button" class="chip" data-dur="60">1 ч</button>
        <button type="button" class="chip" data-dur="90">1,5 ч</button>
        <button type="button" class="chip" data-dur="120">2 ч</button>
      </div>
      <label class="field"><span>Заметка <i>(необязательно)</i></span>
        <input name="note" maxlength="200" placeholder="Например: ноги, кардио, бассейн" value="${esc(slot?.note ?? '')}"></label>
      ${
        isEdit
          ? slot.status !== 'free'
            ? '<div class="notice">Если изменить дату или время, подтверждение сбросится и партнёру нужно будет подтвердить заново.</div>'
            : ''
          : `<label class="field"><span>Повтор</span><select name="repeat">
               <option value="0">Только этот день</option>
               <option value="1">Каждую неделю — 2 недели</option>
               <option value="3">Каждую неделю — 4 недели</option>
               <option value="7">Каждую неделю — 8 недель</option>
             </select></label>`
      }
      <p class="hint">💬 ${esc(partnerNames)} получит уведомление в WhatsApp.</p>
      <p class="error" role="alert"></p>
      <div class="actions">
        <button type="button" class="btn ghost" data-dismiss>Отмена</button>
        <button type="submit" class="btn primary">${isEdit ? 'Сохранить' : 'Добавить'}</button>
      </div>
    </form>`);

  const form = $('#slot-form', modal);
  const f = form.elements;
  const markChip = () => {
    const dur = toMin(f.end.value || '00:00') - toMin(f.start.value || '00:00');
    $$('.chip', modal).forEach((c) => c.classList.toggle('active', Number(c.dataset.dur) === dur));
  };
  let duration = toMin(en) - toMin(st);
  $$('.chip', modal).forEach(
    (c) =>
      (c.onclick = () => {
        duration = Number(c.dataset.dur);
        if (f.start.value) f.end.value = fromMin(Math.min(toMin(f.start.value) + duration, 23 * 60 + 59));
        markChip();
      }),
  );
  f.start.addEventListener('change', () => {
    if (f.start.value && duration > 0) f.end.value = fromMin(Math.min(toMin(f.start.value) + duration, 23 * 60 + 59));
    markChip();
  });
  f.end.addEventListener('change', () => {
    if (f.start.value && f.end.value) duration = toMin(f.end.value) - toMin(f.start.value);
    markChip();
  });
  markChip();

  form.onsubmit = async (e) => {
    e.preventDefault();
    const errorEl = $('.error', form);
    errorEl.textContent = '';
    const body = { date: f.date.value, start: f.start.value, end: f.end.value, note: f.note.value };
    if (!body.date || !body.start || !body.end) return (errorEl.textContent = 'Заполните дату и время');
    if (toMin(body.end) <= toMin(body.start)) return (errorEl.textContent = 'Конец должен быть позже начала');
    const btn = form.querySelector('[type=submit]');
    btn.disabled = true;
    try {
      let r;
      if (isEdit) {
        r = await api(`/slots/${slot.id}`, { method: 'PATCH', body });
      } else {
        r = await api('/slots', { method: 'POST', body: { ...body, repeatWeeks: Number(f.repeat.value) } });
      }
      closeModal();
      if (state.day !== body.date) {
        state.scrollPending = true;
        state.scrollTarget = toMin(body.start);
      }
      state.day = body.date;
      state.weekStart = weekStartOf(body.date);
      const count = r.slots?.length ?? 1;
      notifyToast(isEdit ? 'Сохранено' : count > 1 ? `Добавлено на ${count} ${plural(count, 'неделю', 'недели', 'недель')}` : 'Добавлено', r.notify);
      refresh();
    } catch (err) {
      errorEl.textContent = err.message;
      btn.disabled = false;
    }
  };
}

// История
const ACTIONS = {
  created: (h) => `Новое свободное время: ${when(h.data)}${h.data.count > 1 ? ` · 🔁 ${h.data.count} нед.` : ''}`,
  updated: (h) =>
    h.data.prev ? `Перенос: ${when(h.data.prev)} → ${when(h.data)}` : `Изменена заметка: ${when(h.data)}`,
  confirmed: (h) => `✅ Подтверждение: ${when(h.data)}`,
  declined: (h) => `❌ Не получится: ${when(h.data)}${h.data.comment ? ` — «${h.data.comment}»` : ''}`,
  deleted: (h) => `🗑 ${h.data.wasStatus === 'confirmed' ? 'Отмена тренировки' : 'Удалено свободное время'}: ${when(h.data)}`,
};

async function openHistory() {
  const modal = openModal(`${modalHead('История изменений')}<div id="history-body"><div class="empty">Загрузка…</div></div>`);
  try {
    const { items } = await api('/history?limit=80');
    const body = $('#history-body', modal);
    if (!body) return;
    if (!items.length) {
      body.innerHTML = '<div class="empty">Пока ничего не менялось</div>';
      return;
    }
    body.innerHTML = `<ul class="history-list">${items
      .map(
        (h) => `<li class="${h.action !== 'deleted' ? 'clickable' : ''} ${colorClass(h.userId)}" data-slot="${h.action !== 'deleted' ? h.slotId : ''}">
          <i class="dot"></i>
          <div><div class="meta">${esc(userName(h.userId))}${h.userId === state.me.id ? ' (я)' : ''} · ${esc(timeAgo(h.createdAt))}</div>
          <div class="what">${esc((ACTIONS[h.action] ?? (() => h.action))(h))}</div></div>
        </li>`,
      )
      .join('')}</ul>`;
    $$('li.clickable', body).forEach((li) => (li.onclick = () => goToSlot(Number(li.dataset.slot))));
  } catch (e) {
    toast(e.message);
  }
}

// Настройки
function openSettings() {
  const me = state.me;
  const wa = state.whatsapp;
  const webcal = state.icsUrl.replace(/^https?:\/\//, 'webcal://');
  const modal = openModal(`
    ${modalHead('Настройки')}
    <div class="settings-section">
      <h4>Аккаунт</h4>
      <p><span class="dot ${colorClass(me.id)}" style="display:inline-block;vertical-align:middle"></span> ${esc(me.name)} · +${esc(me.phone)}</p>
    </div>
    <div class="settings-section">
      <h4>Уведомления WhatsApp</h4>
      <p>${
        wa.live
          ? '<span class="pill on">● Подключены</span> Сообщения об изменениях приходят автоматически.'
          : '<span class="pill off">● Не подключены</span> После каждого действия появится кнопка «Отправить» — сообщение партнёру откроется в WhatsApp.'
      }</p>
      ${state.reminderMinutes ? `<p>⏰ Напоминание обоим — за ${formatMinutes(state.reminderMinutes)} до подтверждённой тренировки.</p>` : ''}
    </div>
    <div class="settings-section">
      <h4>Календарь на телефоне</h4>
      <p>Подпишитесь — тренировки появятся в Google Календаре или календаре iPhone и будут обновляться сами.</p>
      <div class="copy-row"><input readonly value="${esc(state.icsUrl)}" id="ics-url" aria-label="Ссылка на календарь"><button class="btn" id="copy-ics">Копировать</button></div>
      <p style="margin-top:10px"><a class="link" href="${esc(webcal)}">Открыть на iPhone / Mac</a> · <a class="link" href="https://calendar.google.com/calendar/r/settings/addbyurl" target="_blank" rel="noopener">Добавить в Google Календарь</a></p>
    </div>
    <div class="settings-section">
      <p>Добавьте сайт на главный экран телефона: «Поделиться» → «На экран Домой».</p>
      <button class="btn danger" id="logout">Выйти</button>
    </div>`);

  $('#copy-ics', modal).onclick = async () => {
    try {
      await navigator.clipboard.writeText(state.icsUrl);
      toast('Ссылка скопирована');
    } catch {
      $('#ics-url', modal).select();
    }
  };
  $('#logout', modal).onclick = async () => {
    await api('/auth/logout', { method: 'POST', body: {} }).catch(() => {});
    closeModal();
    state.me = null;
    renderLogin();
  };
}

function plural(n, one, few, many) {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}

function formatMinutes(m) {
  if (m % 60 === 0) {
    const h = m / 60;
    return `${h} ${plural(h, 'час', 'часа', 'часов')}`;
  }
  return `${m} мин`;
}

// ───────── запуск ─────────
async function boot() {
  try {
    const data = await api('/me');
    state.me = data.me;
    state.users = data.users;
    state.usersById = new Map(data.users.map((u) => [u.id, u]));
    state.tz = data.timezone;
    state.whatsapp = data.whatsapp;
    state.icsUrl = data.icsUrl;
    state.reminderMinutes = data.reminderMinutes;
  } catch (e) {
    if (e.status === 401) return renderLogin();
    $('#app').innerHTML = `<div class="boot">${esc(e.message)}</div>`;
    return;
  }

  state.day = today();
  state.weekStart = weekStartOf(state.day);
  state.scrollPending = true;
  renderShell();
  startEvents();

  // ссылка из WhatsApp: /?slot=123
  const params = new URLSearchParams(location.search);
  const slotParam = params.get('slot');
  if (slotParam) {
    history.replaceState(null, '', location.pathname);
    await goToSlot(Number(slotParam));
  } else {
    await refresh();
  }
}

MOBILE.addEventListener('change', () => state.me && renderAll());
setInterval(() => {
  if (state.me && !document.hidden && $('#calendar')) renderCalendar();
}, 60_000);

boot();
