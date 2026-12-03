/* Үй Академия — логика приложения (без сборки и зависимостей). */
(function () {
  "use strict";

  const C = window.UY_CONTENT || {};
  const P = window.TUTOR_PROMPTS;
  const MODULES = C.modules || [];
  const PASS_SHARE = 0.8;

  /* ================= хранилище прогресса (только этот браузер) ================= */
  const KEY = "uy-academy-v1";
  const defaults = () => ({ lessons: {}, quiz: {}, cases: {}, checks: {}, chats: {}, plan: {}, trainers: {}, wizard: {} });
  function load() {
    const d = defaults();
    try {
      const raw = window.localStorage.getItem(KEY);
      const s = raw ? JSON.parse(raw) : null;
      if (s && typeof s === "object") {
        for (const k of Object.keys(d)) if (s[k] && typeof s[k] === "object") d[k] = s[k];
      }
    } catch (e) {
      /* хранилище недоступно — работаем без сохранения */
    }
    return d;
  }
  let state = load();
  function save() {
    try {
      window.localStorage.setItem(KEY, JSON.stringify(state));
    } catch (e) {
      /* ignore */
    }
  }

  /* ================= утилиты ================= */
  const view = document.getElementById("view");
  const esc = (s) =>
    String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  const fmt = (n, digits = 0) =>
    Number.isFinite(n) ? n.toLocaleString("ru-RU", { maximumFractionDigits: digits, minimumFractionDigits: 0 }) : "—";
  const plural = (n, one, few, many) => {
    const m10 = n % 10, m100 = n % 100;
    if (m10 === 1 && m100 !== 11) return one;
    if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
    return many;
  };
  const moduleById = (id) => MODULES.find((m) => m.id === id) || null;
  const lessonKey = (mid, i) => mid + ":" + i;
  const isLessonDone = (mid, i) => !!state.lessons[lessonKey(mid, i)];
  const lessonsDone = (m) => m.lessons.filter((_, i) => isLessonDone(m.id, i)).length;
  const passMark = (m) => Math.ceil(m.quiz.length * PASS_SHARE);
  const quizPassed = (m) => (state.quiz[m.id] || 0) >= passMark(m);
  const totalLessons = () => MODULES.reduce((n, m) => n + m.lessons.length, 0);
  const totalDone = () => MODULES.reduce((n, m) => n + lessonsDone(m), 0);

  function nextStep() {
    for (const m of MODULES) {
      const i = m.lessons.findIndex((_, idx) => !isLessonDone(m.id, idx));
      if (i >= 0) return { href: "#m-" + m.id + "-" + i, label: m.title + ": " + m.lessons[i].title };
      if (!quizPassed(m)) return { href: "#quiz-" + m.id, label: "Тест: " + m.title };
    }
    return null;
  }

  async function copyText(text, btn) {
    const done = () => {
      const old = btn.textContent;
      btn.textContent = "Скопировано";
      setTimeout(() => (btn.textContent = old), 1400);
    };
    try {
      await navigator.clipboard.writeText(text);
      done();
    } catch (e) {
      const range = document.createRange();
      const target = btn.closest("[data-copy-root]") || btn.parentElement;
      range.selectNodeContents(target);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
    }
  }

  /* Безопасный рендер простой разметки из ответов ИИ: **жирный**, *курсив*, `код`, ###, списки. */
  function renderMarkdown(src) {
    const inline = (s) =>
      esc(s)
        .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
        .replace(/(^|[\s(])\*([^*\s][^*]*)\*(?=[\s).,!?:;]|$)/g, "$1<em>$2</em>")
        .replace(/`([^`]+)`/g, "<code>$1</code>");
    const lines = String(src).replace(/\r/g, "").split("\n");
    let html = "";
    let list = null; // "ul" | "ol"
    let para = [];
    const flushPara = () => {
      if (para.length) html += "<p>" + para.map(inline).join("<br>") + "</p>";
      para = [];
    };
    const closeList = () => {
      if (list) html += "</" + list + ">";
      list = null;
    };
    for (const raw of lines) {
      const line = raw.trimEnd();
      let m;
      if (!line.trim()) {
        flushPara();
        closeList();
      } else if ((m = line.match(/^\s*#{1,6}\s+(.*)$/))) {
        flushPara();
        closeList();
        html += "<h3>" + inline(m[1]) + "</h3>";
      } else if ((m = line.match(/^\s*[-*•]\s+(.*)$/))) {
        flushPara();
        if (list !== "ul") {
          closeList();
          html += "<ul>";
          list = "ul";
        }
        html += "<li>" + inline(m[1]) + "</li>";
      } else if ((m = line.match(/^\s*\d+[.)]\s+(.*)$/))) {
        flushPara();
        if (list !== "ol") {
          closeList();
          html += "<ol>";
          list = "ol";
        }
        html += "<li>" + inline(m[1]) + "</li>";
      } else if (/^\s*([-*_])\1{2,}\s*$/.test(line)) {
        flushPara();
        closeList();
      } else {
        closeList();
        para.push(line.trim());
      }
    }
    flushPara();
    closeList();
    return html;
  }

  /* ================= ИИ-наставник: выбор провайдера ================= */
  const Tutor = {
    provider: "detecting", // "artifact" | "server" | "none" | "blocked" | "detecting"
    sample: null,
    model: "",
    ready: null,

    detect() {
      if (this.ready) return this.ready;
      this.ready = (async () => {
        if (window.claude && typeof window.claude.use === "function") {
          try {
            const s = await window.claude.use("sample");
            if (s) {
              this.sample = s;
              this.provider = "artifact";
              return;
            }
          } catch (e) {
            /* нет доступа — пробуем сервер */
          }
        }
        try {
          const res = await fetch("api/health", { cache: "no-store" });
          if (res.ok) {
            const data = await res.json();
            if (data && data.ok) {
              this.provider = "server";
              this.model = data.model || "";
              return;
            }
          }
        } catch (e) {
          /* сервера нет */
        }
        this.provider = "none";
      })();
      return this.ready;
    },

    statusText() {
      switch (this.provider) {
        case "artifact":
          return ["on", "Claude подключён"];
        case "server":
          return ["on", "Claude подключён через сервер"];
        case "detecting":
          return ["", "Проверяю подключение"];
        case "blocked":
          return ["off", "Доступ к Claude отключён"];
        default:
          return ["off", "ИИ недоступен"];
      }
    },

    /** Отправляет диалог. onText получает весь текст ответа по мере написания. */
    async send({ mode, scenarioId, messages, onText, signal }) {
      const turns = trimTurns(messages.map((m) => ({ role: m.role, content: m.content })));
      if (this.provider === "artifact") {
        const instructions =
          "ИНСТРУКЦИИ ДЛЯ ЭТОГО ЧАТА (пользователь их не видит, следуй им во всех ответах):\n\n" +
          P.buildInstructions(mode, scenarioId) +
          "\n\n--- Конец инструкций. Ниже начинается диалог. ---";
        try {
          const r = await this.sample([{ role: "user", content: instructions }].concat(turns), {
            cache: false,
            signal,
            onText: ({ text }) => onText(text)
          });
          return { text: r.text, truncated: !!r.truncated };
        } catch (e) {
          if (e && (e.code === "not_granted" || e.code === "sampling_disabled" || e.code === "not_declared" || e.code === "capability_disabled" || e.code === "capability_removed")) {
            this.provider = "blocked";
          }
          throw normalizeError(e);
        }
      }
      if (this.provider === "server") {
        return askServer({ mode, scenarioId, messages: turns }, onText, signal);
      }
      throw { code: "unavailable", message: "ИИ-наставник сейчас недоступен." };
    }
  };

  function trimTurns(turns) {
    let t = turns.slice(-30);
    while (t.length && t[0].role !== "user") t = t.slice(1);
    return t;
  }

  function normalizeError(e) {
    const code = (e && e.code) || "upstream_error";
    const copy = {
      cancelled: "",
      not_granted: "Вы не разрешили этой странице обращаться к Claude. Обновите страницу, чтобы разрешить снова.",
      sampling_disabled: "Claude недоступен для этого аккаунта.",
      not_declared: "ИИ-наставник отключён в этой версии страницы.",
      capability_disabled: "ИИ-наставник недоступен в этом окне.",
      capability_removed: "Обновите приложение Claude, чтобы пользоваться наставником.",
      rate_limited: "Слишком много запросов. Подождите немного и попробуйте снова.",
      session_expired: "Сессия истекла — войдите в claude.ai заново.",
      refused: "Наставник не может ответить на этот запрос. Переформулируйте вопрос.",
      prompt_too_large: "Диалог слишком длинный. Начните новый диалог.",
      empty_completion: "Наставник не дал ответа. Попробуйте сформулировать иначе.",
      upstream_error: "Связь прервалась. Попробуйте отправить ещё раз."
    };
    return {
      code,
      message: code in copy ? copy[code] : (e && e.message) || copy.upstream_error,
      text: code === "refused" ? "" : e && e.text
    };
  }

  async function askServer(payload, onText, signal) {
    let res;
    try {
      res = await fetch("api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal
      });
    } catch (e) {
      if (e && e.name === "AbortError") throw { code: "cancelled", message: "" };
      throw { code: "connection", message: "Сервер не отвечает. Проверьте, что он запущен (npm start)." };
    }
    if (!res.ok) {
      let msg = "Ошибка сервера (" + res.status + ").";
      try {
        const j = await res.json();
        if (j && j.error) msg = j.error;
      } catch (e) {
        /* ignore */
      }
      throw { code: "http_" + res.status, message: msg };
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = "";
    let text = "";
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        let idx;
        while ((idx = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, idx).trim();
          buf = buf.slice(idx + 1);
          if (!line) continue;
          let ev;
          try {
            ev = JSON.parse(line);
          } catch (e) {
            continue;
          }
          if (ev.type === "text") {
            text += ev.text;
            onText(text);
          } else if (ev.type === "error") {
            throw { code: ev.code || "error", message: ev.message || "Ошибка", text: ev.code === "refusal" ? "" : text };
          } else if (ev.type === "done") {
            return { text, truncated: !!ev.truncated };
          }
        }
      }
    } catch (e) {
      if (e && e.name === "AbortError") throw { code: "cancelled", message: "", text };
      throw e && e.code ? e : { code: "connection", message: "Связь с сервером прервалась.", text };
    }
    if (!text) throw { code: "empty", message: "Сервер вернул пустой ответ." };
    return { text, truncated: false };
  }

  /* ================= состояние интерфейса (не сохраняется) ================= */
  const ui = {
    quiz: null,
    caseRun: null,
    tutorMode: "mentor",
    streaming: null,
    pendingPrompt: "",
    scriptsTab: "scripts",
    refTab: "types",
    refQuery: "",
    refSeries: "",
    resetArmed: null
  };

  /* ================= маршрутизация ================= */
  const NAV = ["home", "plan", "client-docs", "course", "reference", "tutor", "cases", "scripts", "checklists", "calc"];

  function route() {
    const hash = (location.hash || "#home").slice(1);
    let navKey = "home";
    if (ui.streaming && hash !== "tutor") ui.streaming.abort();

    if (hash.startsWith("m-")) {
      const parts = hash.slice(2).split("-");
      const m = moduleById(parts[0]);
      if (m) {
        navKey = "course";
        renderModule(m, parts[1] !== undefined ? parseInt(parts[1], 10) : null);
      } else renderNotFound();
    } else if (hash.startsWith("quiz-")) {
      const m = moduleById(hash.slice(5));
      navKey = "course";
      m ? startQuiz(m) : renderNotFound();
    } else if (hash.startsWith("case-")) {
      const c = (C.cases || []).find((x) => x.id === hash.slice(5));
      navKey = "cases";
      c ? startCase(c) : renderNotFound();
    } else if (hash === "series-quiz") {
      navKey = "reference";
      startSeriesQuiz();
    } else if (hash.startsWith("ref-") || hash === "glossary") {
      const tab = hash === "glossary" ? "glossary" : hash.slice(4);
      navKey = "reference";
      if (REF_TABS.some(([k]) => k === tab)) {
        if (ui.refTab !== tab) ui.refQuery = "";
        ui.refTab = tab;
        renderReference();
      } else renderNotFound();
    } else if (NAV.includes(hash)) {
      navKey = hash;
      ({ home: renderHome, plan: renderPlan, "client-docs": renderWizard, course: renderCourse, reference: renderReference, tutor: renderTutor, cases: renderCases, scripts: renderScripts, checklists: renderChecklists, calc: renderCalc })[hash]();
    } else {
      renderHome();
    }

    document.querySelectorAll("[data-nav]").forEach((a) => {
      if (a.dataset.nav === navKey) {
        a.setAttribute("aria-current", "page");
        a.scrollIntoView({ block: "nearest", inline: "nearest" });
      } else a.removeAttribute("aria-current");
    });
  }

  function mount(html, focusSelector) {
    view.innerHTML = html;
    window.scrollTo(0, 0);
    const target = view.querySelector(focusSelector || "h1");
    if (target) {
      target.setAttribute("tabindex", "-1");
      target.focus({ preventScroll: true });
    }
  }

  function renderNotFound() {
    mount(`<div class="page-head"><h1>Страница не найдена</h1><p>Возможно, ссылка устарела.</p></div><div><a class="btn btn--primary" href="#home">На главную</a></div>`);
  }

  /* ================= главная ================= */
  function renderHome() {
    const lessons = totalLessons();
    const done = totalDone();
    const passed = MODULES.filter(quizPassed).length;
    const casesDone = Object.keys(state.cases).length;
    const pct = lessons ? Math.round((done / lessons) * 100) : 0;
    const next = nextStep();
    const tips = C.tips || [];
    const day = Math.floor(Date.now() / 86400000);
    const tip = tips.length ? tips[day % tips.length] : "";

    mount(`
<section class="hero">
  <span class="eyebrow">Школа агента по недвижимости · Кыргызстан</span>
  <h1>Үй Академия</h1>
  <p>Курс для риэлторов Бишкека, Оша и регионов: документы и проверка объекта, сделка и расчёты, ипотека, продажи и переговоры. С тестами, ситуациями из практики и ИИ-наставником, который играет роль клиента.</p>
  <div class="row">
    ${next ? `<a class="btn btn--primary" href="${next.href}">${done ? "Продолжить" : "Начать обучение"}</a>` : `<a class="btn btn--primary" href="#course">Курс пройден — повторить</a>`}
    <a class="btn" href="#tutor">Тренироваться с ИИ</a>
  </div>
  ${next ? `<p class="small muted">Следующий шаг: ${esc(next.label)}</p>` : ""}
  <svg class="hero__ridge" viewBox="0 0 1200 84" preserveAspectRatio="none" aria-hidden="true">
    <path class="far" d="M0 84 L0 52 L90 30 L170 46 L260 14 L340 40 L420 22 L520 48 L610 10 L700 38 L780 24 L880 50 L960 18 L1050 42 L1130 28 L1200 44 L1200 84 Z"/>
    <path class="near" d="M0 84 L0 66 L120 50 L220 62 L330 44 L450 64 L560 52 L660 68 L780 50 L900 66 L1010 54 L1110 66 L1200 58 L1200 84 Z"/>
    <path class="snow" d="M240 19 L260 14 L280 22 M590 15 L610 10 L632 18 M940 23 L960 18 L982 25"/>
  </svg>
</section>

${todayBlock()}

<section class="stats" aria-label="Прогресс">
  <div class="stat"><span class="stat__value">${pct}%</span><span class="stat__label">курса пройдено</span><div class="bar" aria-hidden="true"><span style="width:${pct}%"></span></div></div>
  <div class="stat"><span class="stat__value">${done}/${lessons}</span><span class="stat__label">уроков</span></div>
  <div class="stat"><span class="stat__value">${passed}/${MODULES.length}</span><span class="stat__label">тестов сдано на 80%+</span></div>
  <div class="stat"><span class="stat__value">${casesDone}/${(C.cases || []).length}</span><span class="stat__label">ситуаций разобрано</span></div>
</section>

<section class="grid grid--2">
  <div class="stack">
    <h2>Маршрут обучения</h2>
    <ol class="route">
      ${MODULES.map((m, i) => {
        const d = lessonsDone(m);
        const full = d === m.lessons.length && quizPassed(m);
        return `<li><a href="#m-${m.id}">
          <span class="route__num ${full ? "done" : ""}">${full ? "✓" : i + 1}</span>
          <span class="route__title">${esc(m.title)}</span>
          <span class="chip ${quizPassed(m) ? "chip--ok" : ""}">${d}/${m.lessons.length}</span>
        </a></li>`;
      }).join("")}
    </ol>
  </div>
  <div class="stack">
    <h2>Практика</h2>
    <a class="card" href="#client-docs"><h3>Подбор документов</h3><p class="muted">Звоните клиенту и отмечайте объект, основание права и обстоятельства — приложение покажет, чего не хватает и что уточнить.</p></a>
    <a class="card" href="#tutor"><h3>ИИ-тренажёр</h3><p class="muted">Ролевые игры с клиентами, экзамен, разбор объявления и наставник для вопросов.</p></a>
    <a class="card" href="#cases"><h3>Ситуации</h3><p class="muted">Звонок «без посредников», доверенность, показ, задаток — выберите лучший ответ.</p></a>
    <a class="card" href="#ref-areas"><h3>Справочник</h3><p class="muted">Виды недвижимости и документы к ним, юридические документы, серии домов, районы Бишкека с народными названиями.</p></a>
    <a class="card" href="#calc"><h3>Калькуляторы</h3><p class="muted">Ипотечный платёж, комиссия и мини-анализ цены по аналогам.</p></a>
    ${tip ? `<div class="tip"><strong>Совет дня</strong>${esc(tip)}</div>` : ""}
  </div>
</section>`);
  }

  /* ================= курс ================= */
  function renderCourse() {
    mount(`
<div class="page-head">
  <span class="eyebrow">Курс · ${MODULES.length} ${plural(MODULES.length, "модуль", "модуля", "модулей")} · ${totalLessons()} уроков</span>
  <h1>Программа обучения</h1>
  <p>Проходите модули по порядку: каждый следующий опирается на предыдущий. Тест засчитывается при 80% правильных ответов.</p>
</div>
<div class="grid">
  ${MODULES.map((m, i) => {
    const d = lessonsDone(m);
    const pct = Math.round((d / m.lessons.length) * 100);
    const best = state.quiz[m.id];
    return `<a class="card" href="#m-${m.id}">
      <div class="card__meta"><span>Модуль ${i + 1}</span><span>·</span><span>${m.minutes} мин</span>
        ${best != null ? `<span class="chip ${quizPassed(m) ? "chip--ok" : "chip--gold"}">тест ${best}/${m.quiz.length}</span>` : ""}</div>
      <h3>${esc(m.title)}</h3>
      <p class="muted">${esc(m.summary)}</p>
      <div class="bar" aria-label="Пройдено ${d} из ${m.lessons.length}"><span style="width:${pct}%"></span></div>
    </a>`;
  }).join("")}
</div>`);
  }

  function renderModule(m, idx) {
    const n = m.lessons.length;
    if (idx == null || Number.isNaN(idx)) {
      const firstOpen = m.lessons.findIndex((_, i) => !isLessonDone(m.id, i));
      idx = firstOpen >= 0 ? firstOpen : n;
    }
    idx = Math.max(0, Math.min(n, idx));
    const mi = MODULES.indexOf(m);
    const rail = m.lessons
      .map(
        (l, i) => `<a href="#m-${m.id}-${i}" ${i === idx ? 'aria-current="page"' : ""}>
          <span class="mark ${isLessonDone(m.id, i) ? "done" : ""}">${isLessonDone(m.id, i) ? "✓" : i + 1}</span><span>${esc(l.title)}</span></a>`
      )
      .join("") +
      `<a href="#m-${m.id}-${n}" ${idx === n ? 'aria-current="page"' : ""}><span class="mark ${quizPassed(m) ? "done" : ""}">${quizPassed(m) ? "✓" : "★"}</span><span>Итоги и тест</span></a>`;

    let body;
    if (idx < n) {
      const l = m.lessons[idx];
      const done = isLessonDone(m.id, idx);
      body = `
<span class="eyebrow">Урок ${idx + 1} из ${n}</span>
<h1>${esc(l.title)}</h1>
<div class="prose">${l.html}</div>
<div class="lesson-nav">
  ${idx > 0 ? `<a class="btn" href="#m-${m.id}-${idx - 1}">← Назад</a>` : `<a class="btn" href="#course">← К программе</a>`}
  <div class="row">
    <a class="btn btn--ghost" href="#tutor" data-ask="${esc("Объясни на примерах из практики тему «" + l.title + "» (модуль «" + m.title + "»).")}">Спросить наставника</a>
    <button class="btn btn--primary" type="button" id="lesson-done">${done ? "Дальше →" : "Урок пройден →"}</button>
  </div>
</div>`;
    } else {
      const best = state.quiz[m.id];
      const nextM = MODULES[mi + 1];
      body = `
<span class="eyebrow">Итоги модуля</span>
<h1>${esc(m.title)}</h1>
<h3>Главное</h3>
<ul class="keypoints">${m.keyPoints.map((k) => `<li>${esc(k)}</li>`).join("")}</ul>
<div class="row">
  <a class="btn btn--primary" href="#quiz-${m.id}">${best != null ? "Пройти тест ещё раз" : "Пройти тест"} (${m.quiz.length} ${plural(m.quiz.length, "вопрос", "вопроса", "вопросов")})</a>
  ${best != null ? `<span class="chip ${quizPassed(m) ? "chip--ok" : "chip--gold"}">лучший результат ${best}/${m.quiz.length}</span>` : ""}
</div>
<div class="lesson-nav">
  <a class="btn" href="#m-${m.id}-${n - 1}">← Последний урок</a>
  ${nextM ? `<a class="btn" href="#m-${nextM.id}">Следующий модуль →</a>` : `<a class="btn" href="#course">К программе</a>`}
</div>`;
    }

    mount(`
<nav class="crumbs" aria-label="Навигация"><a href="#course">Курс</a><span>/</span><span>Модуль ${mi + 1}. ${esc(m.title)}</span></nav>
<div class="module">
  <nav class="lessons-rail" aria-label="Уроки модуля">${rail}</nav>
  <article class="reading">${body}</article>
</div>`);

    const btn = document.getElementById("lesson-done");
    if (btn) {
      btn.addEventListener("click", () => {
        state.lessons[lessonKey(m.id, idx)] = true;
        save();
        location.hash = "#m-" + m.id + "-" + (idx + 1);
      });
    }
  }

  /* Ссылки в ИИ-тренажёр: data-ask (готовый вопрос), data-tutor-mode, data-scenario, data-exam-topic, data-exam-level. */
  function onTutorLinkClick(e) {
    const t = e.target.closest("[data-ask], [data-tutor-mode]");
    if (!t) return;
    const mode = t.getAttribute("data-tutor-mode") || "mentor";
    if (!P.MODES[mode]) return;
    if (ui.streaming) ui.streaming.abort();
    ui.tutorMode = mode;
    const ask = t.getAttribute("data-ask");
    if (ask) ui.pendingPrompt = ask;
    const scenario = t.getAttribute("data-scenario");
    const topic = t.getAttribute("data-exam-topic");
    const level = t.getAttribute("data-exam-level");
    if (scenario || topic) {
      const chat = chatFor(mode);
      const differs = (scenario && chat.scenarioId !== scenario) || (topic && chat.topic !== topic) || (level && chat.level !== level);
      if (differs) chat.messages = [];
      if (scenario) chat.scenarioId = scenario;
      if (topic) chat.topic = topic;
      if (level) chat.level = level;
      save();
    }
  }

  /* ================= тест ================= */
  function startQuiz(m) {
    ui.quiz = { mid: m.id, i: 0, correct: 0, picked: null };
    renderQuiz();
  }

  function renderQuiz() {
    const q = ui.quiz;
    const m = moduleById(q.mid);
    const total = m.quiz.length;
    if (q.i >= total) return renderQuizResult(m);
    const item = m.quiz[q.i];
    const answered = q.picked != null;
    const right = answered && q.picked === item.answer;

    mount(`
<nav class="crumbs"><a href="#course">Курс</a><span>/</span><a href="#m-${m.id}-${m.lessons.length}">${esc(m.title)}</a><span>/</span><span>Тест</span></nav>
<section class="quiz stack">
  <span class="eyebrow">Вопрос ${q.i + 1} из ${total}</span>
  <div class="bar" aria-hidden="true"><span style="width:${Math.round((q.i / total) * 100)}%"></span></div>
  <h1 style="font-size:var(--step-2)">${esc(item.q)}</h1>
  <div class="options" role="group" aria-label="Варианты ответа">
    ${item.options
      .map((o, i) => {
        let cls = "";
        if (answered && i === item.answer) cls = "correct";
        else if (answered && i === q.picked) cls = "wrong";
        return `<button class="option ${cls}" type="button" data-opt="${i}" ${answered ? "disabled" : ""}>${esc(o)}</button>`;
      })
      .join("")}
  </div>
  ${answered ? `<div class="feedback ${right ? "ok" : "bad"}" role="status"><strong>${right ? "Верно" : "Неверно"}</strong>${esc(item.explain)}</div>
  <div class="row">
    <button class="btn btn--primary" type="button" id="quiz-next">${q.i + 1 < total ? "Следующий вопрос" : "Результат"}</button>
    <a class="btn btn--ghost" href="#tutor" data-ask="${esc("Разбери подробнее вопрос из теста: «" + item.q + "». Правильный ответ: «" + item.options[item.answer] + "». Почему так и какие есть нюансы на практике в Кыргызстане?")}">Разобрать с наставником</a>
  </div>` : ""}
</section>`, answered ? "#quiz-next" : "h1");

    view.querySelectorAll("[data-opt]").forEach((b) =>
      b.addEventListener("click", () => {
        q.picked = Number(b.dataset.opt);
        if (q.picked === item.answer) q.correct += 1;
        renderQuiz();
      })
    );
    const next = document.getElementById("quiz-next");
    if (next)
      next.addEventListener("click", () => {
        q.i += 1;
        q.picked = null;
        renderQuiz();
      });
  }

  function renderQuizResult(m) {
    const q = ui.quiz;
    const total = m.quiz.length;
    const prev = state.quiz[m.id];
    if (prev == null || q.correct > prev) {
      state.quiz[m.id] = q.correct;
      save();
    }
    const ok = q.correct >= passMark(m);
    const nextM = MODULES[MODULES.indexOf(m) + 1];
    mount(`
<section class="quiz stack result">
  <span class="eyebrow">Тест · ${esc(m.title)}</span>
  <h1>${ok ? "Тест сдан" : "Нужно повторить"}</h1>
  <div class="result__score">${q.correct}/${total}</div>
  <p class="muted">${ok ? "Отличная работа. Закрепите тему в ИИ-тренажёре или переходите к следующему модулю." : `Для зачёта нужно ${passMark(m)} из ${total}. Перечитайте уроки модуля и попробуйте снова.`}</p>
  <div class="row">
    <a class="btn ${ok ? "" : "btn--primary"}" href="#quiz-${m.id}" id="quiz-retry">Пройти ещё раз</a>
    <a class="btn" href="#m-${m.id}-0">Уроки модуля</a>
    ${nextM ? `<a class="btn ${ok ? "btn--primary" : ""}" href="#m-${nextM.id}">Следующий модуль →</a>` : `<a class="btn ${ok ? "btn--primary" : ""}" href="#tutor">В ИИ-тренажёр</a>`}
  </div>
</section>`);
    const retry = document.getElementById("quiz-retry");
    retry.addEventListener("click", (e) => {
      e.preventDefault();
      startQuiz(m);
    });
  }

  /* ================= ситуации ================= */
  function caseMax(c) {
    return c.steps.reduce((n, s) => n + Math.max(...s.options.map((o) => o.score)), 0);
  }

  function renderCases() {
    const cases = C.cases || [];
    mount(`
<div class="page-head">
  <span class="eyebrow">Тренажёр ситуаций · работает без ИИ</span>
  <h1>Ситуации из практики</h1>
  <p>Выберите, как бы вы ответили клиенту. После каждого шага — разбор. Для живого диалога используйте ролевые игры в ИИ-тренажёре.</p>
</div>
<div class="grid">
  <a class="card" href="#series-quiz">
    <div class="card__meta"><span class="chip chip--sky">Тренажёр</span><span>10 вопросов</span>${
      state.trainers && state.trainers.series != null ? `<span class="chip chip--ok">лучший результат ${state.trainers.series}/10</span>` : ""
    }</div>
    <h3>Узнай тип дома</h3>
    <p class="muted">По описанию — этажность, лоджия, кухня, площади — назовите серию: сталинка, хрущёвка, 104, 105, 106, малосемейка, индивидуалка, элитка.</p>
  </a>
  ${cases
    .map((c) => {
      const best = state.cases[c.id];
      return `<a class="card" href="#case-${c.id}">
      <div class="card__meta"><span class="chip">${esc(c.level)}</span><span>${c.steps.length} шага</span>
        ${best != null ? `<span class="chip chip--ok">лучший результат ${best}/${caseMax(c)}</span>` : ""}</div>
      <h3>${esc(c.title)}</h3>
      <p class="muted">${esc(c.intro)}</p>
    </a>`;
    })
    .join("")}
</div>`);
  }

  function startCase(c) {
    ui.caseRun = { id: c.id, i: 0, score: 0, picked: null };
    renderCaseStep();
  }

  function renderCaseStep() {
    const r = ui.caseRun;
    const c = (C.cases || []).find((x) => x.id === r.id);
    const max = caseMax(c);
    if (r.i >= c.steps.length) {
      const prev = state.cases[c.id];
      if (prev == null || r.score > prev) {
        state.cases[c.id] = r.score;
        save();
      }
      const share = r.score / max;
      const verdict = share >= 0.85 ? "Профессионально" : share >= 0.5 ? "Неплохо, есть что улучшить" : "Стоит повторить тему";
      mount(`
<section class="quiz stack result">
  <span class="eyebrow">Ситуация · ${esc(c.title)}</span>
  <h1>${verdict}</h1>
  <div class="result__score">${r.score}/${max}</div>
  <p class="muted">Хотите отработать это вживую? В ИИ-тренажёре клиент будет реагировать на ваши собственные слова.</p>
  <div class="row">
    <a class="btn" href="#case-${c.id}" id="case-retry">Пройти ещё раз</a>
    <a class="btn btn--primary" href="#tutor" id="case-roleplay">Ролевая игра с ИИ</a>
    <a class="btn" href="#cases">Все ситуации</a>
  </div>
</section>`);
      document.getElementById("case-retry").addEventListener("click", (e) => {
        e.preventDefault();
        startCase(c);
      });
      document.getElementById("case-roleplay").addEventListener("click", () => (ui.tutorMode = "roleplay"));
      return;
    }
    const step = c.steps[r.i];
    const answered = r.picked != null;
    const best = Math.max(...step.options.map((o) => o.score));
    const picked = answered ? step.options[r.picked] : null;

    mount(`
<nav class="crumbs"><a href="#cases">Ситуации</a><span>/</span><span>${esc(c.title)}</span></nav>
<section class="quiz stack">
  <span class="eyebrow">Шаг ${r.i + 1} из ${c.steps.length}</span>
  ${r.i === 0 ? `<p class="muted">${esc(c.intro)}</p>` : ""}
  <h1 style="font-size:var(--step-1)">Что вы ответите?</h1>
  <div class="speech">${esc(step.situation)}</div>
  <div class="options" role="group" aria-label="Варианты ответа">
    ${step.options
      .map((o, i) => {
        let cls = "";
        if (answered) cls = o.score === best ? "correct" : i === r.picked ? (o.score > 0 ? "partial" : "wrong") : "";
        return `<button class="option ${cls}" type="button" data-opt="${i}" ${answered ? "disabled" : ""}>${esc(o.text)}</button>`;
      })
      .join("")}
  </div>
  ${answered ? `<div class="feedback ${picked.score === best ? "ok" : "bad"}" role="status"><strong>${picked.score === best ? "Лучший вариант" : picked.score > 0 ? "Допустимо, но есть лучше" : "Неудачный ответ"}</strong>${esc(picked.feedback)}</div>
  <div class="row"><button class="btn btn--primary" type="button" id="case-next">${r.i + 1 < c.steps.length ? "Дальше" : "Итог"}</button></div>` : ""}
</section>`, answered ? "#case-next" : "h1");

    view.querySelectorAll("[data-opt]").forEach((b) =>
      b.addEventListener("click", () => {
        r.picked = Number(b.dataset.opt);
        r.score += step.options[r.picked].score;
        renderCaseStep();
      })
    );
    const next = document.getElementById("case-next");
    if (next)
      next.addEventListener("click", () => {
        r.i += 1;
        r.picked = null;
        renderCaseStep();
      });
  }

  /* ================= ИИ-тренажёр ================= */
  function chatFor(mode) {
    if (!state.chats[mode] || !Array.isArray(state.chats[mode].messages)) {
      state.chats[mode] = { scenarioId: null, topic: "", level: P.EXAM_LEVELS[0], messages: [] };
    }
    return state.chats[mode];
  }

  function renderTutor() {
    Tutor.detect().then(() => {
      if ((location.hash || "").slice(1) === "tutor") updateTutorStatus();
    });
    const mode = ui.tutorMode;
    const M = P.MODES;
    mount(`
<div class="page-head">
  <span class="eyebrow">ИИ-тренажёр</span>
  <h1>Тренировка с наставником</h1>
  <p>Отрабатывайте разговоры с клиентами, сдавайте устный экзамен и проверяйте объявления. Наставник знает специфику рынка Кыргызстана.</p>
  <span class="status" id="tutor-status"></span>
</div>
<div class="tutor">
  <div class="modes" role="group" aria-label="Режимы">
    ${Object.keys(M)
      .map((k) => `<button class="mode" type="button" data-mode="${k}" aria-pressed="${k === mode}"><strong>${esc(M[k].title)}</strong><span>${esc(M[k].short)}</span></button>`)
      .join("")}
  </div>
  <section class="chat" aria-label="Диалог">
    <div class="chat__setup" id="chat-setup"></div>
    <div class="chat__log" id="chat-log" aria-live="polite"></div>
    <form class="composer" id="composer">
      <label for="chat-input" class="small muted" id="chat-label">Ваше сообщение</label>
      <textarea id="chat-input" rows="3" placeholder="Напишите сообщение… (Enter — отправить, Shift+Enter — новая строка)"></textarea>
      <div class="composer__actions">
        <div class="row">
          <button class="btn" type="button" id="chat-new">Новый диалог</button>
          <button class="btn" type="button" id="chat-finish" hidden>Завершить и оценить</button>
        </div>
        <div class="row">
          <button class="btn" type="button" id="chat-stop" hidden>Остановить</button>
          <button class="btn btn--primary" type="submit" id="chat-send">Отправить</button>
        </div>
      </div>
    </form>
  </section>
</div>`);

    view.querySelectorAll("[data-mode]").forEach((b) =>
      b.addEventListener("click", () => {
        if (ui.streaming) ui.streaming.abort();
        ui.tutorMode = b.dataset.mode;
        renderTutor();
      })
    );
    const input = document.getElementById("chat-input");
    if (ui.pendingPrompt) {
      input.value = ui.pendingPrompt;
      ui.pendingPrompt = "";
    }
    document.getElementById("composer").addEventListener("submit", (e) => {
      e.preventDefault();
      sendUserMessage(input.value);
    });
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        sendUserMessage(input.value);
      }
    });
    document.getElementById("chat-new").addEventListener("click", () => {
      if (ui.streaming) ui.streaming.abort();
      const chat = chatFor(ui.tutorMode);
      chat.messages = [];
      save();
      renderTutorBody();
    });
    document.getElementById("chat-stop").addEventListener("click", () => ui.streaming && ui.streaming.abort());
    document.getElementById("chat-finish").addEventListener("click", () => {
      sendHidden(P.MODES.roleplay.finishMessage, "Запрошен разбор игры");
    });

    renderTutorBody();
    updateTutorStatus();
  }

  function updateTutorStatus() {
    const s = document.getElementById("tutor-status");
    if (!s) return;
    const [cls, text] = Tutor.statusText();
    s.className = "status " + cls;
    s.textContent = text + (Tutor.provider === "server" && Tutor.model ? " · " + Tutor.model : "");
    renderTutorSetup();
    syncComposer();
  }

  function renderTutorBody() {
    renderTutorSetup();
    renderLog();
    syncComposer();
  }

  function unavailableNotice() {
    if (Tutor.provider === "detecting") return `<p class="muted">Проверяю подключение к Claude…</p>`;
    if (Tutor.provider === "blocked")
      return `<div class="notice"><strong>Доступ к Claude отключён</strong><p>Вы не разрешили странице обращаться к Claude или он недоступен для аккаунта. Обновите страницу, чтобы разрешить снова. Курс, тесты и ситуации работают без ИИ.</p></div>`;
    if (Tutor.provider === "none")
      return `<div class="notice"><strong>ИИ-наставник недоступен в этом режиме</strong>
        <p>Курс, тесты, ситуации, скрипты и калькуляторы работают без него. Чтобы включить наставника, запустите приложение через сервер:</p>
        <ol style="margin:0;padding-left:1.2rem"><li><code>npm install</code></li><li>создайте файл <code>.env</code> с <code>ANTHROPIC_API_KEY=...</code></li><li><code>npm start</code> и откройте <code>http://localhost:3000</code></li></ol>
        <p>Или откройте опубликованную версию приложения на claude.ai — там наставник работает через ваш аккаунт Claude.</p></div>`;
    return "";
  }

  function renderTutorSetup() {
    const box = document.getElementById("chat-setup");
    if (!box) return;
    const mode = ui.tutorMode;
    const M = P.MODES[mode];
    const chat = chatFor(mode);
    const started = chat.messages.length > 0;
    let html = `<p>${esc(M.intro)}</p>`;

    if (mode === "roleplay") {
      if (!started) {
        html += `<div class="scenarios" role="group" aria-label="Сценарии">${P.SCENARIOS.map(
          (s) => `<button class="scenario" type="button" data-scn="${s.id}" aria-pressed="${chat.scenarioId === s.id}">
            <span class="row"><strong>${esc(s.title)}</strong><span class="chip">${esc(s.level)}</span></span>
            <p>${esc(s.brief)}</p><p><b>Цель:</b> ${esc(s.goal)}</p></button>`
        ).join("")}</div>
        <div class="row"><button class="btn btn--primary" type="button" id="rp-start" ${chat.scenarioId && isAiReady() ? "" : "disabled"}>Начать игру</button></div>`;
      } else {
        const s = P.scenarioById(chat.scenarioId);
        html = s ? `<div class="row"><strong>${esc(s.title)}</strong><span class="chip chip--accent">${esc(s.level)}</span></div><p class="small muted">${esc(s.brief)} <b>Цель:</b> ${esc(s.goal)}</p>` : html;
      }
    } else if (mode === "exam") {
      if (!started) {
        const topics = ["Вся программа"].concat(MODULES.map((m) => m.title));
        html += `<div class="fields">
          <div class="field"><label for="exam-topic">Тема</label><select id="exam-topic">${topics
            .map((t) => `<option ${chat.topic === t ? "selected" : ""}>${esc(t)}</option>`)
            .join("")}</select></div>
          <div class="field"><label for="exam-level">Уровень</label><select id="exam-level">${P.EXAM_LEVELS.map(
            (l) => `<option ${chat.level === l ? "selected" : ""}>${esc(l)}</option>`
          ).join("")}</select></div>
        </div>
        <div class="row"><button class="btn btn--primary" type="button" id="exam-start" ${isAiReady() ? "" : "disabled"}>Начать экзамен</button></div>`;
      } else {
        html = `<div class="row"><strong>Экзамен: ${esc(chat.topic || "Вся программа")}</strong><span class="chip chip--sky">${esc(chat.level)}</span></div>`;
      }
    } else if (!started && M.suggestions.length) {
      html += `<div class="stack" role="group" aria-label="Примеры">${M.suggestions
        .map((s) => `<button class="suggest" type="button" data-suggest="${esc(s)}">${esc(s)}</button>`)
        .join("")}</div>`;
    }

    const notice = unavailableNotice();
    box.innerHTML = html + notice;

    box.querySelectorAll("[data-scn]").forEach((b) =>
      b.addEventListener("click", () => {
        chat.scenarioId = b.dataset.scn;
        save();
        renderTutorSetup();
      })
    );
    const rp = document.getElementById("rp-start");
    if (rp) rp.addEventListener("click", () => sendHidden(P.MODES.roleplay.kickoff, "Игра началась: клиент пишет первым"));
    const ex = document.getElementById("exam-start");
    if (ex)
      ex.addEventListener("click", () => {
        chat.topic = document.getElementById("exam-topic").value;
        chat.level = document.getElementById("exam-level").value;
        save();
        sendHidden(
          "Проведи экзамен по теме: «" + chat.topic + "». Уровень: " + chat.level + ". Начни с вопроса 1 из 5.",
          "Экзамен начался"
        );
      });
    box.querySelectorAll("[data-suggest]").forEach((b) =>
      b.addEventListener("click", () => {
        const input = document.getElementById("chat-input");
        input.value = b.getAttribute("data-suggest");
        input.focus();
      })
    );
  }

  function isAiReady() {
    return Tutor.provider === "artifact" || Tutor.provider === "server";
  }

  function renderLog() {
    const log = document.getElementById("chat-log");
    if (!log) return;
    const chat = chatFor(ui.tutorMode);
    log.textContent = "";
    if (!chat.messages.length) {
      const p = document.createElement("p");
      p.className = "chat__empty";
      p.textContent =
        ui.tutorMode === "roleplay"
          ? "Выберите сценарий и нажмите «Начать игру» — клиент напишет первым."
          : ui.tutorMode === "exam"
          ? "Выберите тему и уровень, затем нажмите «Начать экзамен»."
          : "Здесь появится диалог.";
      log.appendChild(p);
      return;
    }
    for (const msg of chat.messages) log.appendChild(messageNode(msg));
    log.scrollTop = log.scrollHeight;
  }

  function messageNode(msg) {
    const div = document.createElement("div");
    if (msg.hidden) {
      div.className = "msg__note";
      div.textContent = msg.note || "Служебное сообщение";
    } else if (msg.failed) {
      div.className = "msg msg--error";
      div.setAttribute("role", "alert");
      div.textContent = msg.content;
    } else if (msg.role === "user") {
      div.className = "msg msg--user";
      div.textContent = msg.content;
    } else {
      div.className = "msg msg--assistant";
      const md = document.createElement("div");
      md.className = "md";
      md.innerHTML = renderMarkdown(msg.content);
      div.appendChild(md);
      if (msg.truncated) {
        const n = document.createElement("p");
        n.className = "small muted";
        n.textContent = msg.interrupted ? "Ответ прерван." : "Ответ обрезан по длине. Попросите продолжить.";
        div.appendChild(n);
      }
    }
    return div;
  }

  function syncComposer() {
    const send = document.getElementById("chat-send");
    if (!send) return;
    const input = document.getElementById("chat-input");
    const chat = chatFor(ui.tutorMode);
    const busy = !!ui.streaming;
    const ready = isAiReady();
    const needsStart = (ui.tutorMode === "roleplay" || ui.tutorMode === "exam") && chat.messages.length === 0;
    send.disabled = busy || !ready || needsStart;
    input.disabled = !ready || needsStart;
    document.getElementById("chat-stop").hidden = !busy;
    document.getElementById("chat-finish").hidden = !(ui.tutorMode === "roleplay" && chat.messages.length > 1 && ready);
    document.getElementById("chat-finish").disabled = busy;
    document.getElementById("chat-label").textContent =
      ui.tutorMode === "roleplay" ? "Ваша реплика (вы — агент)" : ui.tutorMode === "exam" ? "Ваш ответ" : ui.tutorMode === "listing" ? "Текст объявления" : "Ваш вопрос";
  }

  function sendUserMessage(text) {
    const value = String(text || "").trim();
    if (!value || ui.streaming || !isAiReady()) return;
    const input = document.getElementById("chat-input");
    if (input) input.value = "";
    pushAndAsk({ role: "user", content: value.slice(0, 8000) });
  }

  function sendHidden(content, note) {
    if (ui.streaming || !isAiReady()) return;
    pushAndAsk({ role: "user", content, hidden: true, note });
  }

  async function pushAndAsk(userMsg) {
    const mode = ui.tutorMode;
    const chat = chatFor(mode);
    chat.messages.push(userMsg);
    save();
    renderTutorSetup();
    renderLog();

    const log = document.getElementById("chat-log");
    const bubble = document.createElement("div");
    bubble.className = "msg msg--assistant";
    const md = document.createElement("div");
    md.className = "md";
    const thinking = document.createElement("span");
    thinking.className = "thinking";
    thinking.textContent = "Наставник думает";
    md.appendChild(thinking);
    bubble.appendChild(md);
    log.appendChild(bubble);
    log.scrollTop = log.scrollHeight;

    const controller = new AbortController();
    ui.streaming = controller;
    syncComposer();

    let latest = "";
    let frame = 0;
    const paint = () => {
      frame = 0;
      md.innerHTML = renderMarkdown(latest);
      const nearBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 120;
      if (nearBottom) log.scrollTop = log.scrollHeight;
    };

    try {
      const result = await Tutor.send({
        mode,
        scenarioId: chat.scenarioId,
        messages: chat.messages.filter((m) => !m.failed),
        signal: controller.signal,
        onText: (text) => {
          latest = text;
          if (!frame) frame = requestAnimationFrame(paint);
        }
      });
      chat.messages.push({ role: "assistant", content: result.text, truncated: result.truncated });
    } catch (err) {
      const e = err && err.code ? err : normalizeError(err);
      if (e.text) chat.messages.push({ role: "assistant", content: e.text, truncated: true, interrupted: true });
      if (e.code !== "cancelled" && e.message) {
        chat.messages.push({ role: "assistant", content: "⚠️ " + e.message, failed: true });
      }
    } finally {
      if (frame) cancelAnimationFrame(frame);
      ui.streaming = null;
      save();
      if ((location.hash || "").slice(1) === "tutor" && ui.tutorMode === mode) {
        renderTutorSetup();
        renderLog();
        syncComposer();
        updateTutorStatus();
        const input = document.getElementById("chat-input");
        if (input && !input.disabled) input.focus({ preventScroll: true });
      }
    }
  }

  /* ================= скрипты ================= */
  function renderScripts() {
    const tabs = [
      ["scripts", "Скрипты разговоров"],
      ["objections", "Возражения"],
      ["phrases", "Фразы на кыргызском"]
    ];
    let body = "";
    if (ui.scriptsTab === "scripts") {
      body = (C.scripts || [])
        .map(
          (s) => `<article class="card">
        <h3>${esc(s.title)}</h3>
        <p class="small muted">Когда: ${esc(s.when)}</p>
        <div class="dialog">${s.lines
          .map((l) => `<div class="line ${l.who === "Агент" ? "agent" : ""}"><b>${esc(l.who)}</b><span>${esc(l.text)}</span></div>`)
          .join("")}</div>
        <ul class="keypoints">${s.tips.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>
      </article>`
        )
        .join("");
      body = `<div class="grid grid--2">${body}</div>`;
    } else if (ui.scriptsTab === "objections") {
      body = `<div class="stack">${(C.objections || [])
        .map(
          (o) => `<details class="obj"><summary>${esc(o.objection)}</summary><div class="stack">
          <p data-copy-root>${esc(o.answer)}</p><p class="small muted">${esc(o.why)}</p>
          <div><button class="btn btn--ghost" type="button" data-copy="${esc(o.answer)}">Скопировать ответ</button></div></div></details>`
        )
        .join("")}</div>`;
    } else {
      body = `<p class="muted">Даже несколько фраз на кыргызском помогают установить контакт. Произношение уточните у носителя языка.</p>
      <div class="phrases">${(C.phrases || [])
        .map(
          (p) => `<div class="phrase" data-copy-root><span class="ky" lang="ky">${esc(p.ky)}</span><span class="ru muted">${esc(p.ru)}</span>
          <button class="btn btn--ghost" type="button" data-copy="${esc(p.ky)}">Копировать</button></div>`
        )
        .join("")}</div>`;
    }

    mount(`
<div class="page-head">
  <span class="eyebrow">Скрипты и фразы</span>
  <h1>Что говорить клиенту</h1>
  <p>Готовые структуры разговоров, ответы на частые возражения и базовые фразы на кыргызском. Адаптируйте под себя — клиент должен слышать живого человека, а не заученный текст.</p>
</div>
<div class="tabs" role="tablist">${tabs
      .map(([k, t]) => `<button class="tab" role="tab" type="button" data-tab="${k}" aria-selected="${ui.scriptsTab === k}">${t}</button>`)
      .join("")}</div>
${body}`);

    view.querySelectorAll("[data-tab]").forEach((b) =>
      b.addEventListener("click", () => {
        ui.scriptsTab = b.dataset.tab;
        renderScripts();
        const t = view.querySelector(`[data-tab="${ui.scriptsTab}"]`);
        if (t) t.focus();
      })
    );
    view.querySelectorAll("[data-copy]").forEach((b) => b.addEventListener("click", () => copyText(b.getAttribute("data-copy"), b)));
  }

  /* ================= чек-листы ================= */
  function renderChecklists() {
    const lists = C.checklists || [];
    mount(`
<div class="page-head">
  <span class="eyebrow">Чек-листы</span>
  <h1>Ничего не забыть</h1>
  <p>Отмечайте пункты по ходу работы с объектом. Отметки сохраняются в этом браузере — перед новым объектом нажмите «Сбросить».</p>
</div>
<div class="grid grid--2">
  ${lists
    .map((l) => {
      const marks = state.checks[l.id] || {};
      const count = l.items.filter((_, i) => marks[i]).length;
      return `<section class="card" aria-labelledby="cl-${l.id}">
      <div class="row" style="justify-content:space-between"><h3 id="cl-${l.id}">${esc(l.title)}</h3><span class="chip ${count === l.items.length ? "chip--ok" : ""}" data-count="${l.id}">${count}/${l.items.length}</span></div>
      <ul class="checks">${l.items
        .map(
          (it, i) => `<li><label for="ck-${l.id}-${i}"><input type="checkbox" id="ck-${l.id}-${i}" data-list="${l.id}" data-i="${i}" ${marks[i] ? "checked" : ""}><span>${esc(it)}</span></label></li>`
        )
        .join("")}</ul>
      <div><button class="btn btn--ghost" type="button" data-reset="${l.id}">Сбросить</button></div>
    </section>`;
    })
    .join("")}
</div>`);

    view.querySelectorAll("input[data-list]").forEach((cb) =>
      cb.addEventListener("change", () => {
        const id = cb.dataset.list;
        const marks = (state.checks[id] = state.checks[id] || {});
        if (cb.checked) marks[cb.dataset.i] = true;
        else delete marks[cb.dataset.i];
        save();
        const l = lists.find((x) => x.id === id);
        const count = l.items.filter((_, i) => marks[i]).length;
        const chip = view.querySelector(`[data-count="${id}"]`);
        chip.textContent = count + "/" + l.items.length;
        chip.className = "chip " + (count === l.items.length ? "chip--ok" : "");
      })
    );
    view.querySelectorAll("[data-reset]").forEach((b) =>
      b.addEventListener("click", () => {
        const id = b.dataset.reset;
        if (ui.resetArmed !== id) {
          ui.resetArmed = id;
          b.textContent = "Точно сбросить? Нажмите ещё раз";
          setTimeout(() => {
            if (ui.resetArmed === id) {
              ui.resetArmed = null;
              if (b.isConnected) b.textContent = "Сбросить";
            }
          }, 4000);
          return;
        }
        ui.resetArmed = null;
        delete state.checks[id];
        save();
        renderChecklists();
      })
    );
  }

  /* ================= калькуляторы ================= */
  function renderCalc() {
    mount(`
<div class="page-head">
  <span class="eyebrow">Калькуляторы</span>
  <h1>Посчитать за клиента</h1>
  <p>Быстрые расчёты для встречи с клиентом. Результаты ориентировочные: точные условия дают банк, нотариус и договор.</p>
</div>
<div class="grid grid--2">
  <section class="card" aria-labelledby="calc-m">
    <h2 id="calc-m" style="font-size:var(--step-1)">Ипотечный платёж</h2>
    <div class="fields">
      <div class="field"><label for="m-price">Стоимость, сом</label><input id="m-price" type="number" inputmode="numeric" min="0" step="10000" value="4000000"></div>
      <div class="field"><label for="m-down">Взнос, %</label><input id="m-down" type="number" inputmode="decimal" min="0" max="99" step="1" value="20"></div>
      <div class="field"><label for="m-rate">Ставка, % годовых</label><input id="m-rate" type="number" inputmode="decimal" min="0" max="60" step="0.1" value="12"></div>
      <div class="field"><label for="m-years">Срок, лет</label><input id="m-years" type="number" inputmode="numeric" min="1" max="30" step="1" value="15"></div>
    </div>
    <div class="out" id="m-out"></div>
    <p class="small muted">Аннуитетный платёж. Доход-ориентир — при доле платежа 40% от дохода; требования банков отличаются.</p>
  </section>

  <section class="card" aria-labelledby="calc-c">
    <h2 id="calc-c" style="font-size:var(--step-1)">Комиссия агента</h2>
    <div class="fields">
      <div class="field"><label for="c-price">Цена сделки, сом</label><input id="c-price" type="number" inputmode="numeric" min="0" step="10000" value="6500000"></div>
      <div class="field"><label for="c-rate">Комиссия, %</label><input id="c-rate" type="number" inputmode="decimal" min="0" max="20" step="0.1" value="2"></div>
      <div class="field"><label for="c-share">Доля агента, %</label><input id="c-share" type="number" inputmode="numeric" min="0" max="100" step="5" value="50"><small>остальное — агентству</small></div>
    </div>
    <div class="out" id="c-out"></div>
  </section>

  <section class="card" aria-labelledby="calc-s">
    <h2 id="calc-s" style="font-size:var(--step-1)">Мини-анализ цены по аналогам</h2>
    <div class="fields">
      <div class="field"><label for="s-area">Площадь объекта, м²</label><input id="s-area" type="number" inputmode="decimal" min="1" step="0.1" value="60"></div>
      <div class="field"><label for="s-adj">Корректировка, %</label><input id="s-adj" type="number" inputmode="decimal" min="-50" max="50" step="1" value="-5"><small>этаж, ремонт, документы</small></div>
    </div>
    <div class="field"><label for="s-list">Цены аналогов за м² (через запятую)</label><textarea id="s-list" rows="2">1300, 1350, 1400, 1420, 1500</textarea><small>Любая валюта, но одна для всех. Пример — условные цифры.</small></div>
    <div class="out" id="s-out"></div>
  </section>

  <section class="card" aria-labelledby="calc-t">
    <h2 id="calc-t" style="font-size:var(--step-1)">Налог при продаже</h2>
    <div class="fields">
      <div class="field"><label for="t-kind">Объект</label><select id="t-kind"><option value="residential">Жилой фонд (квартира, дом)</option><option value="nonresidential">Нежилой (офис, магазин, склад, паркинг)</option><option value="ddu">Строящийся объект (ДДУ, уступка)</option><option value="land">Участок без жилого дома</option></select></div>
      <div class="field" id="f-t-basis"><label for="t-basis">Как получен</label><select id="t-basis"><option value="purchase">Купля-продажа, мена, отступное, приватизация</option><option value="gift">Дарение или наследство</option></select></div>
      <div class="field" id="f-t-acq"><label for="t-acq" id="l-t-acq">Дата регистрации права</label><input id="t-acq" type="date"></div>
      <div class="field" id="f-t-com"><label for="t-com">Дата ввода дома (если введён)</label><input id="t-com" type="date"></div>
      <div class="field"><label for="t-sold">Дата продажи</label><input id="t-sold" type="date"></div>
      <div class="field" id="f-t-buy"><label for="t-buy" id="l-t-buy">Цена покупки</label><input id="t-buy" type="number" inputmode="numeric" min="0" step="1000" value="50000"></div>
      <div class="field"><label for="t-sell">Цена продажи</label><input id="t-sell" type="number" inputmode="numeric" min="0" step="1000" value="60000"></div>
    </div>
    <div class="out" id="t-out"></div>
    <p class="small" id="t-rule"></p>
    <p class="small muted">Ставка 10% по конспекту раздела VII НК КР; суммы — в одной валюте. Перед консультацией сверяйте с ГНС. <a href="#ref-taxes">Матрица и кейсы →</a></p>
  </section>
</div>`);

    const val = (id) => {
      const v = parseFloat(String(document.getElementById(id).value).replace(",", "."));
      return Number.isFinite(v) ? v : NaN;
    };
    const out = (id, cells) => {
      document.getElementById(id).innerHTML = cells
        .map(([label, value, hl]) => `<div class="${hl ? "hl" : ""}"><span>${esc(label)}</span><b>${esc(value)}</b></div>`)
        .join("");
    };

    function mortgage() {
      const price = val("m-price"), down = val("m-down"), rate = val("m-rate"), years = val("m-years");
      if (![price, down, rate, years].every(Number.isFinite) || price <= 0 || years <= 0 || down < 0 || down >= 100) {
        return out("m-out", [["Проверьте данные", "—"]]);
      }
      const loan = price * (1 - down / 100);
      const n = Math.round(years * 12);
      const r = rate / 100 / 12;
      const pay = r === 0 ? loan / n : (loan * r) / (1 - Math.pow(1 + r, -n));
      const total = pay * n;
      out("m-out", [
        ["Платёж в месяц", fmt(Math.round(pay)) + " с", true],
        ["Сумма кредита", fmt(Math.round(loan)) + " с"],
        ["Первый взнос", fmt(Math.round(price - loan)) + " с"],
        ["Переплата", fmt(Math.round(total - loan)) + " с"],
        ["Доход от", fmt(Math.round(pay / 0.4)) + " с/мес"]
      ]);
    }
    function commission() {
      const price = val("c-price"), rate = val("c-rate"), share = val("c-share");
      if (![price, rate, share].every(Number.isFinite) || price < 0 || rate < 0 || share < 0 || share > 100) {
        return out("c-out", [["Проверьте данные", "—"]]);
      }
      const total = (price * rate) / 100;
      out("c-out", [
        ["Комиссия", fmt(Math.round(total)) + " с", true],
        ["Агенту", fmt(Math.round((total * share) / 100)) + " с"],
        ["Агентству", fmt(Math.round((total * (100 - share)) / 100)) + " с"]
      ]);
    }
    function comps() {
      const area = val("s-area"), adj = val("s-adj");
      const list = String(document.getElementById("s-list").value)
        .split(/[;,\s]+/)
        .map((x) => parseFloat(x.replace(/[^\d.]/g, "")))
        .filter((x) => Number.isFinite(x) && x > 0)
        .sort((a, b) => a - b);
      if (!list.length || !Number.isFinite(area) || area <= 0 || !Number.isFinite(adj)) {
        return out("s-out", [["Добавьте аналоги", "—"]]);
      }
      const mid = Math.floor(list.length / 2);
      const median = list.length % 2 ? list[mid] : (list[mid - 1] + list[mid]) / 2;
      const avg = list.reduce((a, b) => a + b, 0) / list.length;
      const perM = median * (1 + adj / 100);
      out("s-out", [
        ["Рекомендуемая цена", fmt(Math.round(perM * area)), true],
        ["Медиана за м²", fmt(Math.round(median))],
        ["Среднее за м²", fmt(Math.round(avg))],
        ["С корректировкой за м²", fmt(Math.round(perM))],
        ["Диапазон объекта", fmt(Math.round(list[0] * area)) + " – " + fmt(Math.round(list[list.length - 1] * area))]
      ]);
    }
    ["m-price", "m-down", "m-rate", "m-years"].forEach((id) => document.getElementById(id).addEventListener("input", mortgage));
    ["c-price", "c-rate", "c-share"].forEach((id) => document.getElementById(id).addEventListener("input", commission));
    ["s-area", "s-adj", "s-list"].forEach((id) => document.getElementById(id).addEventListener("input", comps));
    const isoDate = (d) => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
    const now = new Date();
    const halfYearAgo = new Date(now);
    halfYearAgo.setMonth(halfYearAgo.getMonth() - 6);
    document.getElementById("t-acq").value = isoDate(halfYearAgo);
    document.getElementById("t-sold").value = isoDate(now);
    function saleTax() {
      const kind = document.getElementById("t-kind").value;
      const basis = document.getElementById("t-basis").value;
      const gift = basis === "gift" && kind !== "ddu";
      document.getElementById("f-t-basis").hidden = kind === "ddu";
      document.getElementById("f-t-acq").hidden = kind !== "residential";
      document.getElementById("f-t-com").hidden = kind !== "ddu";
      document.getElementById("f-t-buy").hidden = gift;
      document.getElementById("l-t-acq").textContent = gift ? "Дата регистрации у дарителя или наследодателя" : "Дата регистрации права";
      document.getElementById("l-t-buy").textContent = kind === "ddu" ? "Цена по ДДУ" : "Цена покупки";
      const r = window.UY_TAX
        ? window.UY_TAX.saleTax({
            kind,
            basis,
            acquired: document.getElementById("t-acq").value,
            commissioned: document.getElementById("t-com").value,
            sold: document.getElementById("t-sold").value,
            buyPrice: val("t-buy"),
            sellPrice: val("t-sell")
          })
        : { error: "Модуль расчёта не загрузился" };
      const rule = document.getElementById("t-rule");
      if (r.error) {
        out("t-out", [["Проверьте данные", r.error]]);
        rule.textContent = "";
        return;
      }
      out("t-out", [
        ["Налог", fmt(r.tax, 2), true],
        ["Облагаемая база", fmt(r.base)],
        ["Ставка", r.exempt ? "освобождение" : "10%"]
      ]);
      rule.textContent = r.rule;
    }
    ["t-kind", "t-basis", "t-acq", "t-com", "t-sold", "t-buy", "t-sell"].forEach((id) => {
      const el = document.getElementById(id);
      el.addEventListener("input", saleTax);
      el.addEventListener("change", saleTax);
    });
    mortgage();
    commission();
    comps();
    saleTax();
  }

  /* ================= план недели ================= */
  const PLAN = C.plan || [];
  const KIND = {
    read: ["Читать", "chip--sky"],
    quiz: ["Тест", "chip--gold"],
    ai: ["ИИ", "chip--accent"],
    practice: ["Практика", "chip--ok"],
    field: ["Задание", ""]
  };
  const pad2 = (n) => String(n).padStart(2, "0");
  const todayISO = () => {
    const d = new Date();
    return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
  };
  const parseISO = (iso) => {
    const [y, m, d] = String(iso).split("-").map(Number);
    return new Date(y, (m || 1) - 1, d || 1);
  };

  function planStart() {
    if (!state.plan || typeof state.plan !== "object") state.plan = {};
    if (!state.plan.done || typeof state.plan.done !== "object") state.plan.done = {};
    if (!/^\d{4}-\d{2}-\d{2}$/.test(state.plan.start || "")) {
      state.plan.start = todayISO();
      save();
    }
    return state.plan.start;
  }
  const planDayIndex = () => Math.round((parseISO(todayISO()) - parseISO(planStart())) / 86400000);
  function planDayDate(i) {
    const d = parseISO(planStart());
    d.setDate(d.getDate() + i);
    return d.toLocaleDateString("ru-RU", { weekday: "short", day: "numeric", month: "long" });
  }
  const taskDone = (t) => !!(state.plan && state.plan.done && state.plan.done[t.id]);
  const dayDoneCount = (day) => day.tasks.filter(taskDone).length;
  function planTotals() {
    let all = 0, done = 0;
    for (const d of PLAN) {
      all += d.tasks.length;
      done += dayDoneCount(d);
    }
    return { all, done };
  }

  function tutorAttrs(t) {
    if (!t.tutor) return "";
    const a = t.tutor;
    return [
      `data-tutor-mode="${esc(a.mode)}"`,
      a.ask ? `data-ask="${esc(a.ask)}"` : "",
      a.scenario ? `data-scenario="${esc(a.scenario)}"` : "",
      a.topic ? `data-exam-topic="${esc(a.topic)}"` : "",
      a.level ? `data-exam-level="${esc(a.level)}"` : ""
    ].join(" ");
  }

  function taskHTML(t, prefix) {
    const [label, cls] = KIND[t.kind] || ["Задача", ""];
    const id = prefix + "-" + t.id;
    const done = taskDone(t);
    return `<li class="task ${done ? "is-done" : ""}">
      <input type="checkbox" id="${id}" data-task="${esc(t.id)}" ${done ? "checked" : ""}>
      <label for="${id}">${esc(t.text)}</label>
      <span class="task__meta"><span class="chip ${cls}">${label}</span>${t.href ? `<a href="${esc(t.href)}" ${tutorAttrs(t)}>Открыть →</a>` : ""}</span>
    </li>`;
  }

  function onPlanTaskChange(e) {
    const cb = e.target && e.target.closest ? e.target.closest("input[data-task]") : null;
    if (!cb) return;
    planStart();
    if (cb.checked) state.plan.done[cb.dataset.task] = true;
    else delete state.plan.done[cb.dataset.task];
    save();
    const li = cb.closest(".task");
    if (li) li.classList.toggle("is-done", cb.checked);
    updatePlanCounters();
  }

  function updatePlanCounters() {
    for (const d of PLAN) {
      const n = dayDoneCount(d);
      view.querySelectorAll(`[data-day-count="${d.id}"]`).forEach((el) => {
        el.textContent = n + "/" + d.tasks.length;
        el.className = "chip " + (n === d.tasks.length ? "chip--ok" : "");
      });
    }
    const { all, done } = planTotals();
    view.querySelectorAll("[data-plan-progress]").forEach((el) => (el.style.width = Math.round((done / all) * 100) + "%"));
    view.querySelectorAll("[data-plan-count]").forEach((el) => (el.textContent = done + " из " + all));
  }

  function todayBlock() {
    if (!PLAN.length) return "";
    planStart();
    const idx = planDayIndex();
    const { all, done } = planTotals();
    if (done === all) {
      return `<section class="today"><div class="today__head"><div><span class="eyebrow">Интенсив · ${PLAN.length} дней</span><h2>Все задачи интенсива выполнены</h2></div><a class="btn" href="#plan">Открыть план</a></div>
        <p class="muted">Повторяйте справочник и тренируйтесь в ИИ-тренажёре, чтобы знания не забылись.</p></section>`;
    }
    const late = idx >= PLAN.length;
    let i = Math.min(Math.max(idx, 0), PLAN.length - 1);
    if (late) i = PLAN.findIndex((d) => dayDoneCount(d) < d.tasks.length);
    const day = PLAN[i];
    const n = dayDoneCount(day);
    return `<section class="today" aria-labelledby="today-h">
      <div class="today__head">
        <div class="stack" style="gap:4px;min-width:0">
          <span class="eyebrow">${late ? "Осталось доделать" : "Задачи на сегодня"} · День ${i + 1} из ${PLAN.length} · ${esc(planDayDate(i))}</span>
          <h2 id="today-h">${esc(day.theme)}</h2>
        </div>
        <div class="row"><span class="chip ${n === day.tasks.length ? "chip--ok" : ""}" data-day-count="${day.id}">${n}/${day.tasks.length}</span><a class="btn" href="#plan">Весь план недели</a></div>
      </div>
      <ul class="tasks">${day.tasks.map((t) => taskHTML(t, "ht")).join("")}</ul>
    </section>`;
  }

  function renderPlan() {
    planStart();
    const idx = planDayIndex();
    const { all, done } = planTotals();
    const firstOpen = PLAN.findIndex((d) => dayDoneCount(d) < d.tasks.length);
    const openIdx = idx >= 0 && idx < PLAN.length ? idx : firstOpen;
    const status = idx >= 0 && idx < PLAN.length ? `Сегодня — день ${idx + 1} из ${PLAN.length}` : "Сроки интенсива прошли — доделайте оставшиеся задачи";
    mount(`
<div class="page-head">
  <span class="eyebrow">План обучения · ${esc(planDayDate(0))} — ${esc(planDayDate(PLAN.length - 1))}</span>
  <h1>Интенсив до конца недели</h1>
  <p>Виды недвижимости и участки, документы к каждому виду, юридические документы, районы Бишкека и жилой фонд. Каждый день — 5–6 задач примерно на 1,5–2 часа. Отмечайте выполненное галочкой.</p>
</div>
<section class="plan-summary">
  <div class="stack" style="gap:6px;min-width:0;flex:1 1 320px">
    <div class="row" style="justify-content:space-between"><strong>${status}</strong><span class="muted small">Выполнено <span data-plan-count>${done} из ${all}</span></span></div>
    <div class="bar"><span data-plan-progress style="width:${all ? Math.round((done / all) * 100) : 0}%"></span></div>
  </div>
  <button class="btn btn--ghost" type="button" id="plan-restart">Начать заново с сегодняшнего дня</button>
</section>
<div class="days">
  ${PLAN.map((d, i) => {
    const n = dayDoneCount(d);
    const full = n === d.tasks.length;
    const isToday = i === idx;
    const overdue = i < idx && !full;
    return `<details class="day ${isToday ? "is-today" : ""}" ${i === openIdx ? "open" : ""}>
      <summary>
        <span class="day__num ${full ? "done" : ""}">${full ? "✓" : i + 1}</span>
        <span class="day__title"><span class="small muted">${esc(planDayDate(i))}${isToday ? " · сегодня" : ""}${overdue ? " · не завершён" : ""}</span><strong>${esc(d.theme)}</strong></span>
        <span class="chip ${full ? "chip--ok" : ""}" data-day-count="${d.id}">${n}/${d.tasks.length}</span>
      </summary>
      <div class="day__body">
        <p><b>Цель дня:</b> ${esc(d.goal)}</p>
        <ul class="tasks">${d.tasks.map((t) => taskHTML(t, "pt")).join("")}</ul>
        <details class="selfcheck"><summary>Вопросы для самопроверки (${d.check.length})</summary>
          <ol>${d.check.map((c) => `<li><p>${esc(c.q)}</p><details><summary>Показать ответ</summary><p class="muted">${esc(c.a)}</p></details></li>`).join("")}</ol>
        </details>
      </div>
    </details>`;
  }).join("")}
</div>`);

    const btn = document.getElementById("plan-restart");
    btn.addEventListener("click", () => {
      if (ui.resetArmed !== "plan") {
        ui.resetArmed = "plan";
        btn.textContent = "Сбросить отметки и начать с сегодня? Нажмите ещё раз";
        setTimeout(() => {
          if (ui.resetArmed === "plan") {
            ui.resetArmed = null;
            if (btn.isConnected) btn.textContent = "Начать заново с сегодняшнего дня";
          }
        }, 4000);
        return;
      }
      ui.resetArmed = null;
      state.plan = { start: todayISO(), done: {} };
      save();
      renderPlan();
    });
  }

  /* ================= подбор документов клиента ================= */
  const TRI = [["yes", "Да"], ["no", "Нет"], ["unknown", "Не знаю"]];

  function wz() {
    if (!state.wizard || typeof state.wizard !== "object") state.wizard = {};
    const w = state.wizard;
    if (!w.answers || typeof w.answers !== "object") w.answers = {};
    if (!w.have || typeof w.have !== "object") w.have = {};
    if (!w.place) w.place = "unknown";
    return w;
  }

  function wizardTexts(w, res) {
    const W = window.UY_WIZARD;
    const label = (list, id) => ((list.find((x) => x.id === id) || {}).label || "—");
    const all = res.docs.concat(res.buyerDocs);
    const missing = all.filter((d) => !d.have);
    const objLabel = label(W.OBJECTS, w.object);
    const msg = missing.length
      ? `Здравствуйте! Для подготовки сделки (${objLabel.toLowerCase()}) подготовьте, пожалуйста:\n` +
        missing.map((d, i) => `${i + 1}. ${d.text}`).join("\n") +
        "\nЕсли чего-то нет — напишите, подскажу, где получить."
      : "Здравствуйте! Все нужные документы у вас есть, спасибо. Следующий шаг — согласуем дату сделки.";
    const ask = "Вопросы клиенту:\n" + res.ask.map((q, i) => `${i + 1}. ${w.role === "seller" && q.say ? q.say : q.text}`).join("\n");
    const answered = res.questions.filter((q) => q.answer !== "unknown").map((q) => `${q.text} — ${q.answer === "yes" ? "да" : "нет"}`);
    const summary = [
      "Помоги разобрать ситуацию клиента.",
      `Клиент: ${label(W.ROLES, w.role).toLowerCase()}. Объект: ${objLabel}. Основание права: ${label(W.PUDS, w.pud)}. Сделка: ${label(W.PLACES, w.place).toLowerCase()}.`,
      answered.length ? "Известно: " + answered.join("; ") + "." : "",
      res.ask.length ? "Не уточнено: " + res.ask.map((q) => q.text).join("; ") + "." : "",
      "Документы есть: " + (all.filter((d) => d.have).map((d) => d.text).join("; ") || "пока ничего") + ".",
      "Не хватает: " + (missing.map((d) => d.text).join("; ") || "ничего") + ".",
      "Что ещё проверить, какие риски и как выстроить сделку?"
    ]
      .filter(Boolean)
      .join("\n")
      .slice(0, 3500);
    return { msg, ask, summary };
  }

  function renderWizard() {
    if (!window.UY_WIZARD) return renderNotFound();
    mount(`
<div class="page-head">
  <span class="eyebrow">Подбор документов</span>
  <h1>Документы клиента</h1>
  <p>Во время звонка отмечайте, кто клиент, что за объект и на каком основании он принадлежит собственнику. Итог обновляется сразу: каких документов не хватает, что уточнить, где стоп-факторы и будет ли налог.</p>
</div>
<div class="wz">
  <div class="wz__steps" id="wz-left"></div>
  <aside class="wz__result" id="wz-right" aria-label="Итог по документам"></aside>
</div>`);
    const left = document.getElementById("wz-left");
    const right = document.getElementById("wz-right");
    left.addEventListener("click", onWizardClick);
    right.addEventListener("click", onWizardClick);
    right.addEventListener("change", (e) => {
      const cb = e.target.closest("[data-have]");
      if (!cb) return;
      const w = wz();
      if (cb.checked) w.have[cb.dataset.have] = true;
      else delete w.have[cb.dataset.have];
      save();
      drawWizard(`[data-have="${cb.dataset.have}"]`);
    });
    drawWizard();
  }

  function onWizardClick(e) {
    const W = window.UY_WIZARD;
    const t = e.target.closest("[data-wz]");
    if (t) {
      const w = wz();
      const key = t.dataset.wz;
      const val = t.dataset.val;
      if (key === "role") w.role = val;
      else if (key === "object") {
        w.object = val;
        if (w.pud && !W.pudsFor(val).some((p) => p.id === w.pud)) w.pud = null;
      } else if (key === "pud") w.pud = val;
      else if (key === "place") w.place = val;
      else if (key.startsWith("q:")) {
        const id = key.slice(2);
        if (val === "unknown") delete w.answers[id];
        else w.answers[id] = val;
      }
      save();
      drawWizard(`[data-wz="${key}"][data-val="${val}"]`);
      return;
    }
    const act = e.target.closest("[data-wz-act]");
    if (!act) return;
    const kind = act.dataset.wzAct;
    const w = wz();
    if (kind === "to-result") {
      document.getElementById("wz-right").scrollIntoView({ behavior: "smooth", block: "start" });
    } else if (kind === "copy-ask" || kind === "copy-msg") {
      const texts = wizardTexts(w, W.build(w));
      copyText(kind === "copy-ask" ? texts.ask : texts.msg, act);
    } else if (kind === "reset") {
      if (ui.resetArmed !== "wizard") {
        ui.resetArmed = "wizard";
        act.textContent = "Очистить всё? Нажмите ещё раз";
        setTimeout(() => {
          if (ui.resetArmed === "wizard") {
            ui.resetArmed = null;
            if (act.isConnected) act.textContent = "Новый клиент — очистить";
          }
        }, 4000);
        return;
      }
      ui.resetArmed = null;
      state.wizard = {};
      save();
      drawWizard();
      window.scrollTo(0, 0);
    }
  }

  function drawWizard(focusSel) {
    const W = window.UY_WIZARD;
    const left = document.getElementById("wz-left");
    const right = document.getElementById("wz-right");
    if (!left || !right) return;
    const w = wz();
    const res = W.build(w);
    const pick = (key, list, cur) =>
      `<div class="picks" role="group">${list
        .map(
          (x) =>
            `<button type="button" class="pick" data-wz="${key}" data-val="${esc(x.id)}" aria-pressed="${cur === x.id}">${esc(x.label)}${
              x.hint ? `<small>${esc(x.hint)}</small>` : ""
            }</button>`
        )
        .join("")}</div>`;
    const all = res.docs.concat(res.buyerDocs);
    const missing = all.filter((d) => !d.have);
    const groups = {};
    res.questions.forEach((q) => (groups[q.group] = groups[q.group] || []).push(q));

    left.innerHTML = `
      <div class="wz-mini">${
        res.ready
          ? `<span class="chip ${res.stops.length ? "chip--accent" : "chip--ok"}">Стоп: ${res.stops.length}</span><span class="chip chip--gold">Не хватает: ${missing.length}</span><span class="chip chip--sky">Уточнить: ${res.ask.length}</span><button class="btn btn--ghost wz-jump" type="button" data-wz-act="to-result">К итогу ↓</button>`
          : `<span class="small muted">Выберите шаги 1–3 — итог появится сразу.</span>`
      }</div>
      <section class="card wz-step"><h2 class="wz-h"><span class="wz-n">1</span>Кто клиент</h2>${pick("role", W.ROLES, w.role)}</section>
      <section class="card wz-step"><h2 class="wz-h"><span class="wz-n">2</span>Объект</h2>${pick("object", W.OBJECTS, w.object)}</section>
      <section class="card wz-step"><h2 class="wz-h"><span class="wz-n">3</span>Основание права (ПУД)</h2>${
        w.object ? pick("pud", W.pudsFor(w.object), w.pud) : `<p class="muted small">Сначала выберите объект.</p>`
      }</section>
      <section class="card wz-step"><h2 class="wz-h"><span class="wz-n">4</span>Где будет сделка</h2>${pick("place", W.PLACES, w.place)}</section>
      <section class="card wz-step"><h2 class="wz-h"><span class="wz-n">5</span>Обстоятельства</h2>${
        res.ready
          ? `<p class="small muted">Отвечайте по ходу разговора. «Не знаю» попадает в список «Уточнить у клиента».</p>` +
            Object.keys(groups)
              .map(
                (g) =>
                  `<div class="tri-group"><h3 class="eyebrow">${esc(g)}</h3>${groups[g]
                    .map(
                      (q) =>
                        `<div class="tri ${q.answer === q.risk ? "is-risk" : ""}"><p>${esc(q.text)}</p><div class="tri__btns" role="group" aria-label="${esc(q.text)}">${TRI.map(
                          ([v, l]) => `<button type="button" class="tri__b" data-wz="q:${q.id}" data-val="${v}" aria-pressed="${q.answer === v}">${l}</button>`
                        ).join("")}</div></div>`
                    )
                    .join("")}</div>`
              )
              .join("")
          : `<p class="muted small">Вопросы появятся после выбора клиента, объекта и основания права.</p>`
      }</section>
      <div class="row"><button class="btn btn--ghost" type="button" data-wz-act="reset">Новый клиент — очистить</button></div>`;

    if (!res.ready) {
      right.innerHTML = `<div class="card wz-card"><h2>Итог</h2><p class="muted">Выберите, кто клиент, объект и основание права. Здесь появятся документы, вопросы для уточнения, стоп-факторы и налог.</p></div>`;
    } else {
      const seller = w.role === "seller";
      const texts = wizardTexts(w, res);
      const docList = (list) =>
        `<ul class="checks wz-docs">${list
          .map(
            (d) =>
              `<li><label for="wzd-${esc(d.id)}"><input type="checkbox" id="wzd-${esc(d.id)}" data-have="${esc(d.id)}" ${d.have ? "checked" : ""}><span>${esc(d.text)}${
                d.why ? `<small>${esc(d.why)}</small>` : ""
              }</span></label></li>`
          )
          .join("")}</ul>`;
      const haveCount = res.docs.filter((d) => d.have).length;
      right.innerHTML = `
      <div class="card wz-card">
        <div class="ref-card__head"><h2>Итог</h2><div class="row"><span class="chip ${res.stops.length ? "chip--accent" : "chip--ok"}">Стоп: ${res.stops.length}</span><span class="chip chip--gold">Не хватает: ${missing.length}</span><span class="chip chip--sky">Уточнить: ${res.ask.length}</span></div></div>
        ${
          res.stops.length
            ? `<div class="callout bad"><b>Стоп-факторы — задаток не брать</b><ul class="risklist">${res.stops.map(li).join("")}</ul></div>`
            : `<p class="callout ok">Стоп-факторов по ответам не найдено.</p>`
        }
        <h3>${seller ? "Документы собственника" : "Что запросить у продавца"} <span class="chip">${haveCount}/${res.docs.length}</span></h3>
        <p class="small muted">Отметьте галочкой, что у клиента уже есть.</p>
        ${docList(res.docs)}
        ${res.buyerDocs.length ? `<h3>Документы покупателя</h3>${docList(res.buyerDocs)}` : ""}
        ${
          res.ask.length
            ? `<h3>Уточнить у клиента (${res.ask.length})</h3><ol class="doclist wz-ask">${res.ask
                .map((q) => `<li>${esc(q.text)}${seller && q.say ? `<span class="small muted wz-say">Спросите: «${esc(q.say)}»</span>` : ""}</li>`)
                .join("")}</ol><div><button class="btn" type="button" data-wz-act="copy-ask">Скопировать вопросы</button></div>`
            : `<p class="small muted">Все вопросы отвечены.</p>`
        }
        ${res.risks.length ? `<h3>Риски</h3><ul class="risklist">${res.risks.map(li).join("")}</ul>` : ""}
        ${res.notes.length ? `<h3>Важно знать</h3><ul class="doclist">${res.notes.map(li).join("")}</ul>` : ""}
        <h3>Налог</h3><p class="callout">${esc(res.tax)} <a href="#calc">Калькулятор налога →</a></p>
        <h3>Следующие шаги</h3><ol class="doclist">${res.steps.map(li).join("")}</ol>
        <div class="row wz-actions">
          <button class="btn btn--primary" type="button" data-wz-act="copy-msg">Скопировать список для клиента</button>
          <a class="btn" href="#tutor" data-tutor-mode="mentor" data-ask="${esc(texts.summary)}">Разобрать с ИИ-наставником</a>
        </div>
        <details class="wz-preview"><summary>Текст сообщения клиенту (WhatsApp)</summary><pre data-copy-root>${esc(texts.msg)}</pre></details>
      </div>`;
    }
    if (focusSel) {
      const el = view.querySelector(focusSel);
      if (el) el.focus({ preventScroll: true });
    }
  }

  /* ================= тренажёр «Узнай тип дома» ================= */
  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function startSeriesQuiz() {
    const Q = C.seriesQuiz;
    if (!Q) return renderNotFound();
    const items = shuffle(Q.items)
      .slice(0, 10)
      .map((it) => Object.assign({}, it, { options: shuffle([it.answer].concat(shuffle(Q.names.filter((n) => n !== it.answer)).slice(0, 3))) }));
    ui.sq = { items, i: 0, score: 0, picked: null };
    renderSeriesQuiz();
  }

  function renderSeriesQuiz() {
    const q = ui.sq;
    const total = q.items.length;
    if (!state.trainers || typeof state.trainers !== "object") state.trainers = {};
    if (q.i >= total) {
      const prev = state.trainers.series;
      if (prev == null || q.score > prev) {
        state.trainers.series = q.score;
        save();
      }
      const verdict = q.score >= 9 ? "Отлично узнаёте дома" : q.score >= 6 ? "Хорошо, повторите таблицу сравнения" : "Повторите серии и попробуйте снова";
      mount(`
<section class="quiz stack result">
  <span class="eyebrow">Тренажёр «Узнай тип дома»</span>
  <h1>${verdict}</h1>
  <div class="result__score">${q.score}/${total}</div>
  <p class="muted">Лучший результат: ${state.trainers.series}/${total}. Вопросы и варианты каждый раз перемешиваются.</p>
  <div class="row">
    <a class="btn btn--primary" href="#series-quiz" id="sq-retry">Ещё раз</a>
    <a class="btn" href="#ref-series">Таблица сравнения серий</a>
    <a class="btn" href="#m-housing-0">Модуль «Типы домов и квартир»</a>
  </div>
</section>`);
      document.getElementById("sq-retry").addEventListener("click", (e) => {
        e.preventDefault();
        startSeriesQuiz();
      });
      return;
    }
    const item = q.items[q.i];
    const answered = q.picked != null;
    const right = answered && item.options[q.picked] === item.answer;
    mount(
      `
<nav class="crumbs"><a href="#ref-series">Справочник: серии</a><span>/</span><span>Тренажёр</span></nav>
<section class="quiz stack">
  <span class="eyebrow">Узнай тип дома · ${q.i + 1} из ${total}</span>
  <div class="bar" aria-hidden="true"><span style="width:${Math.round((q.i / total) * 100)}%"></span></div>
  <h1 style="font-size:var(--step-1)">Какой это тип дома?</h1>
  <div class="speech">${esc(item.clue)}</div>
  <div class="options" role="group" aria-label="Варианты ответа">
    ${item.options
      .map((o, i) => {
        let cls = "";
        if (answered && o === item.answer) cls = "correct";
        else if (answered && i === q.picked) cls = "wrong";
        return `<button class="option ${cls}" type="button" data-sq="${i}" ${answered ? "disabled" : ""}>${esc(o)}</button>`;
      })
      .join("")}
  </div>
  ${answered ? `<div class="feedback ${right ? "ok" : "bad"}" role="status"><strong>${right ? "Верно" : "Правильный ответ: " + esc(item.answer)}</strong>${esc(item.explain)}</div>
  <div class="row"><button class="btn btn--primary" type="button" id="sq-next">${q.i + 1 < total ? "Дальше" : "Итог"}</button></div>` : ""}
</section>`,
      answered ? "#sq-next" : "h1"
    );
    view.querySelectorAll("[data-sq]").forEach((b) =>
      b.addEventListener("click", () => {
        q.picked = Number(b.dataset.sq);
        if (item.options[q.picked] === item.answer) q.score += 1;
        renderSeriesQuiz();
      })
    );
    const next = document.getElementById("sq-next");
    if (next)
      next.addEventListener("click", () => {
        q.i += 1;
        q.picked = null;
        renderSeriesQuiz();
      });
  }

  /* ================= справочник ================= */
  const REF_TABS = [
    ["types", "Виды и документы"],
    ["packages", "Пакеты по ПУД"],
    ["legal", "Юридические документы"],
    ["taxes", "Налоги"],
    ["newbuilds", "Новостройки"],
    ["series", "Серии и планировки"],
    ["flats", "Виды квартир"],
    ["areas", "Районы Бишкека"],
    ["regions", "Регионы"],
    ["updates", "Изменения 2026"],
    ["glossary", "Словарь"]
  ];
  const REF_PLACEHOLDER = {
    types: "Например: госакт, дача, гараж",
    legal: "Например: доверенность",
    packages: "Например: приватизация, развод",
    taxes: "Например: дарение",
    newbuilds: "Например: зелёная книга",
    flats: "Например: угловая, распашонка",
    series: "Например: 106",
    areas: "Например: Джал, Дзержинка",
    regions: "Например: Чолпон-Ата",
    updates: "Например: адрес",
    glossary: "Например: задаток"
  };
  const seriesKey = (name) => String(name).split(" (")[0];

  function seriesOptions() {
    const order = (C.series || []).map((x) => seriesKey(x.name));
    const all = [...new Set((C.areas || []).flatMap((a) => a.housing))];
    all.sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99));
    return all.map((x) => `<option value="${esc(x)}" ${ui.refSeries === x ? "selected" : ""}>${esc(x)}</option>`).join("");
  }

  const li = (x) => `<li>${esc(x)}</li>`;
  const TONE = { bad: "chip--accent", gold: "chip--gold", ok: "chip--ok", sky: "chip--sky" };
  const tableHTML = (head, rows) =>
    `<div class="table-wrap"><table class="ref-table"><thead><tr>${head.map((h) => `<th scope="col">${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows
      .map((r) => `<tr>${r.map((c, i) => (i === 0 ? `<th scope="row">${esc(c)}</th>` : `<td>${esc(c)}</td>`)).join("")}</tr>`)
      .join("")}</tbody></table></div>`;

  const kv = (pairs) =>
    `<dl class="kv">${pairs.filter(([, v]) => v).map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>`;

  const REF_RENDER = {
    types(match) {
      const items = (C.propertyTypes || []).filter((p) => match([p.title, p.group, p.what].concat(p.docs, p.risks).join(" ")));
      if (!items.length) return "";
      return `<div class="grid grid--2">${items
        .map(
          (p) => `<article class="card ref-card">
        <div class="ref-card__head"><h3>${esc(p.title)}</h3><span class="chip">${esc(p.group)}</span></div>
        <p>${esc(p.what)}</p>
        <h4>Документы</h4><ul class="doclist">${p.docs.map((d) => `<li>${esc(d)}</li>`).join("")}</ul>
        <h4>На что смотреть</h4><ul class="risklist">${p.risks.map((d) => `<li>${esc(d)}</li>`).join("")}</ul>
      </article>`
        )
        .join("")}</div>`;
    },
    legal(match) {
      const groups = (C.legalDocs || [])
        .map((g) => Object.assign({}, g, { items: g.items.filter((it) => match([g.group, it.name, it.what, it.where, it.check].join(" "))) }))
        .filter((g) => g.items.length);
      if (!groups.length) return "";
      return groups
        .map(
          (g) => `<section class="stack ref-group"><h2>${esc(g.group)}</h2><p class="muted">${esc(g.desc)}</p>
        <div class="grid">${g.items
          .map((it) => `<article class="card doc-card"><h3>${esc(it.name)}</h3><p>${esc(it.what)}</p>${kv([["Где оформляют", it.where], ["Что проверить", it.check]])}</article>`)
          .join("")}</div></section>`
        )
        .join("");
    },
    series(match) {
      const items = (C.series || []).filter((x) =>
        match(Object.keys(x).map((k) => (Array.isArray(x[k]) ? x[k].flat().join(" ") : x[k])).join(" "))
      );
      if (!items.length) return "";
      const cmp = C.seriesCompare;
      const areasFor = (key) => (C.areas || []).filter((a) => a.housing.includes(key)).map((a) => a.name);
      const compare =
        cmp && !ui.refQuery.trim()
          ? `<section class="stack"><div class="ref-card__head"><h2>Серии в сравнении</h2><a class="btn btn--primary" href="#series-quiz">Тренажёр «Узнай тип дома» →</a></div>
          ${tableHTML(cmp.head.concat(["Где встречается"]), cmp.rows.map((r) => r.concat([areasFor(r[0]).join(", ") || ((C.series || []).find((x) => seriesKey(x.name).startsWith(r[0])) || {}).where || "—"])))}</section>`
          : "";
      return `${compare}<p class="small muted">${esc(C.referenceNote || "")}</p><div class="grid grid--2">${items
        .map((x) => {
          const key = seriesKey(x.name);
          const areas = (C.areas || []).filter((a) => a.housing.includes(key)).map((a) => a.name);
          return `<article class="card ref-card"><h3>${esc(x.name)}</h3>${kv([
            ["Годы", x.years],
            ["Этажность", x.floors],
            ["Стены", x.walls],
            ["Потолки", x.ceilings],
            ["Крыша, лифт", x.roof],
            ["На площадке", x.perLanding],
            ["Санузел", x.bath],
            ["Балконы, лоджии", x.balcony],
            ["Планировка", x.layout],
            ["Где встречается", x.where]
          ])}${x.rooms ? tableHTML(C.seriesRoomsHead || [], x.rooms) : ""}
          ${x.pros ? `<h4>Плюсы</h4><ul class="doclist">${x.pros.map(li).join("")}</ul>` : ""}
          ${x.cons ? `<h4>Минусы</h4><ul class="risklist">${x.cons.map(li).join("")}</ul>` : ""}
          ${x.recognize ? `<h4>Как узнать на показе</h4><ul class="doclist">${x.recognize.map(li).join("")}</ul>` : ""}
          ${x.suits ? `<p class="small"><b>Кому подходит:</b> ${esc(x.suits)}</p>` : ""}${areas.length ? `<p class="small"><a href="#ref-areas" data-pick-series="${esc(key)}">Районы с этим типом дома (${areas.length}) →</a></p>` : ""}</article>`;
        })
        .join("")}</div>`;
    },
    areas(match) {
      const s = ui.refSeries;
      const items = (C.areas || []).filter(
        (a) => (!s || a.housing.includes(s)) && match([a.name, a.direction, a.about, a.buyers, a.tips].concat(a.aka, a.housing).join(" "))
      );
      const admin = `<section class="stack"><h2>Административные районы</h2>
        <div class="admin">${(C.adminDistricts || []).map((d) => `<div class="admin__item"><strong>${esc(d.name)}</strong><span class="muted small">${esc(d.where)}</span></div>`).join("")}</div>
        <p class="small muted">${esc(C.districtsNote || "")}</p></section>`;
      const list = items.length
        ? `<div class="grid grid--2">${items
            .map(
              (a) => `<article class="card ref-card">
          <div class="ref-card__head"><h3>${esc(a.name)}</h3><span class="chip">${esc(a.direction)}</span></div>
          <div class="aka"><span class="small muted">В народе:</span> ${a.aka.map((x) => `<span class="chip chip--gold">${esc(x)}</span>`).join(" ")}</div>
          <div class="aka"><span class="small muted">Жилой фонд:</span> ${a.housing
            .map((x) => `<button type="button" class="chip chip--sky chip-btn" data-series="${esc(x)}" aria-pressed="${ui.refSeries === x}">${esc(x)}</button>`)
            .join(" ")}</div>
          <p>${esc(a.about)}</p>
          ${kv([["Кто покупает", a.buyers], ["Совет агенту", a.tips]])}
        </article>`
            )
            .join("")}</div>`
        : `<p class="muted">Нет районов по этому фильтру.</p>`;
      return `${admin}<section class="stack"><div class="row" style="justify-content:space-between"><h2>Районы и народные названия${s ? " · " + esc(s) : ""}</h2>${
        s ? `<button class="btn btn--ghost" type="button" data-series="">Сбросить фильтр</button>` : ""
      }</div><p class="small muted">${esc(C.referenceNote || "")}</p>${list}</section>`;
    },
    packages(match) {
      const kit = C.baseKit;
      const ins = C.insurance;
      const top =
        kit && ins && match(kit.items.join(" ") + " " + [ins.title, ins.text, ins.where, ins.cost].join(" "))
          ? `<div class="grid grid--2">
        <article class="card ref-card"><h3>Базовый комплект для любого объекта</h3><ul class="doclist">${kit.items.map(li).join("")}</ul><p class="small muted">${esc(kit.note)}</p></article>
        <article class="card ref-card"><div class="ref-card__head"><h3>${esc(ins.title)}</h3><span class="chip chip--accent">Каждая сделка</span></div><p>${esc(ins.text)}</p>
          ${kv([["Где оформить", ins.where], ["Стоимость", ins.cost], ["Формат", ins.format]])}
          <h4>Чек-лист перед Госрегистром</h4><ul class="doclist">${ins.checklist.map(li).join("")}</ul></article>
      </div>`
          : "";
      const pk = (C.pudPackages || []).filter((p) =>
        match([p.title, p.badge, p.essence, p.rule].concat(p.docs || [], p.consents || [], p.where || [], p.warnings || [], p.tips || [], p.table ? p.table.rows.flat() : []).join(" "))
      );
      const cards = pk
        .map(
          (p) => `<article class="card ref-card" id="pud-${esc(p.id)}">
        <div class="ref-card__head"><h3>${esc(p.title)}</h3>${p.badge ? `<span class="chip ${TONE[p.tone] || ""}">${esc(p.badge)}</span>` : ""}</div>
        <p>${esc(p.essence)}</p>
        ${p.rule ? `<p class="callout bad"><b>Критическое правило:</b> ${esc(p.rule)}</p>` : ""}
        ${p.docs && p.docs.length ? `<h4>Документы</h4><ul class="doclist">${p.docs.map(li).join("")}</ul>` : ""}
        ${p.consents && p.consents.length ? `<h4>Согласия и участники</h4><ul class="doclist">${p.consents.map(li).join("")}</ul>` : ""}
        ${p.where && p.where.length ? `<h4>Где получить справку о составе семьи</h4><ol class="doclist">${p.where.map(li).join("")}</ol>` : ""}
        ${p.warnings && p.warnings.length ? `<h4>Важно</h4><ul class="risklist">${p.warnings.map(li).join("")}</ul>` : ""}
        ${p.table ? tableHTML(p.table.head, p.table.rows) : ""}
        ${(p.tips || []).map((t) => `<p class="callout">${esc(t)}</p>`).join("")}
      </article>`
        )
        .join("");
      const kr = C.childrenRules;
      const kids = kr && match("дети ребёнок опека " + kr.rows.flat().join(" ")) ? `<section class="stack"><h2>Дети в сделке</h2>${tableHTML(kr.head, kr.rows)}</section>` : "";
      const special = (C.specialParticipants || []).filter((x) => match(x));
      const sp = special.length
        ? `<section class="stack"><h2>Особые участники сделки</h2><article class="card ref-card"><ul class="risklist">${special.map(li).join("")}</ul></article></section>`
        : "";
      if (!top && !cards && !kids && !sp) return "";
      return `${top}${cards ? `<div class="stack">${cards}</div>` : ""}${kids}${sp}`;
    },
    taxes(match) {
      const T = C.taxRules;
      if (!T) return "";
      const blob = [T.intro]
        .concat(T.payers, T.funds.map((f) => f.title + " " + f.text), T.matrix.rows.flat(), T.cases.map((c) => c.title + " " + c.text), T.notes)
        .join(" ");
      if (!match(blob)) return "";
      return `<p class="small muted">По конспекту раздела VII Налогового кодекса КР. Перед консультацией клиента сверяйте с действующей редакцией и ГНС.</p>
      <article class="card ref-card"><p>${esc(T.intro)}</p><h4>Кто платит</h4><ul class="doclist">${T.payers.map(li).join("")}</ul></article>
      <div class="grid grid--2">${T.funds.map((f) => `<article class="card ref-card"><h3>${esc(f.title)}</h3><p>${esc(f.text)}</p></article>`).join("")}</div>
      <section class="stack"><h2>Сводная матрица</h2>${tableHTML(T.matrix.head, T.matrix.rows)}</section>
      <section class="stack"><div class="ref-card__head"><h2>Кейсы с расчётом</h2><a class="btn" href="#calc">Калькулятор налога →</a></div>
        <div class="grid">${T.cases
          .map(
            (c) => `<article class="card ref-card"><div class="ref-card__head"><h3>${esc(c.title)}</h3><span class="chip ${c.ok ? "chip--ok" : "chip--accent"}">${esc(c.result)}</span></div>
          <p>${esc(c.text)}</p><p class="formula small">${esc(c.calc)}</p></article>`
          )
          .join("")}</div></section>
      <section class="stack"><h2>Особые случаи</h2><article class="card ref-card"><ul class="risklist">${T.notes.map(li).join("")}</ul></article></section>`;
    },
    newbuilds(match) {
      const N = C.newBuilds;
      if (!N) return "";
      const blob = [N.intro, N.moratorium, N.price]
        .concat(
          N.check,
          N.land.map((x) => x.title + " " + x.sub + " " + x.text),
          N.permits.map((x) => x.name + " " + x.text),
          N.materials.map((x) => x.name + " " + x.text),
          N.heating.map((x) => x.name + " " + x.text),
          N.classes.rows.flat(),
          C.buildingTypes ? [].concat(C.buildingTypes.construction, C.buildingTypes.formats, C.buildingTypes.stages).map((x) => [x.name, x.text, x.plus, x.minus].join(" ")) : []
        )
        .join(" ");
      if (!match(blob)) return "";
      const named = (arr) => `<ul class="doclist">${arr.map((x) => `<li><b>${esc(x.name)}.</b> ${esc(x.text)}</li>`).join("")}</ul>`;
      const BT = C.buildingTypes;
      const kinds = (arr) =>
        `<div class="grid">${arr
          .map((x) => `<article class="card ref-card"><h3>${esc(x.name)}</h3><p>${esc(x.text)}</p>${kv([["Плюсы", x.plus], ["Минусы", x.minus]])}</article>`)
          .join("")}</div>`;
      const types = BT
        ? `<section class="stack"><h2>Типы новых домов по конструкции</h2>${kinds(BT.construction)}</section>
        <section class="stack"><h2>Форматы застройки</h2>${kinds(BT.formats)}</section>
        <section class="stack"><h2>Стадии строительства</h2><article class="card ref-card"><ol class="doclist">${BT.stages.map((x) => `<li><b>${esc(x.name)}.</b> ${esc(x.text)}</li>`).join("")}</ol></article></section>`
        : "";
      return `<article class="card ref-card"><p>${esc(N.intro)}</p><h4>Алгоритм проверки застройщика</h4><ol class="doclist">${N.check.map(li).join("")}</ol></article>
      ${types}
      <section class="stack"><h2>Статус земли</h2>
        <div class="grid grid--2">${N.land
          .map((x, i) => `<article class="card ref-card"><div class="ref-card__head"><h3>${esc(x.title)}</h3><span class="chip ${i ? "chip--gold" : "chip--ok"}">${esc(x.sub)}</span></div><p>${esc(x.text)}</p></article>`)
          .join("")}</div>
        <p class="callout">${esc(N.moratorium)}</p></section>
      <section class="stack"><h2>Разрешительные документы СК</h2><article class="card ref-card">${named(N.permits)}</article></section>
      <div class="grid grid--2"><article class="card ref-card"><h3>Материалы стен и каркаса</h3>${named(N.materials)}</article><article class="card ref-card"><h3>Отопление</h3>${named(N.heating)}</article></div>
      <section class="stack"><h2>Классы жилья в Бишкеке</h2><p>${esc(N.price)}</p>${tableHTML(N.classes.head, N.classes.rows)}</section>
      <p class="small"><a href="#ref-packages">ДДУ и уступка права требования — в разделе «Пакеты по ПУД» →</a></p>`;
    },
    flats(match) {
      const groups = (C.apartmentKinds || [])
        .map((g) => Object.assign({}, g, { items: g.items.filter((it) => match([g.group, it.name, it.text, it.plus, it.minus].join(" "))) }))
        .filter((g) => g.items.length);
      if (!groups.length) return "";
      const clean = (v) => (v && v !== "—" ? v : "");
      return (
        groups
          .map(
            (g) => `<section class="stack"><h2>${esc(g.group)}</h2><div class="grid">${g.items
              .map((it) => `<article class="card ref-card"><h3>${esc(it.name)}</h3><p>${esc(it.text)}</p>${kv([["Плюсы", clean(it.plus)], ["Минусы", clean(it.minus)]])}</article>`)
              .join("")}</div></section>`
          )
          .join("") + `<p class="small"><a href="#ref-series">Серии домов и таблица сравнения →</a></p>`
      );
    },
    regions(match) {
      const items = (C.regions || []).filter((r) => match([r.name, r.about, r.demand, r.tips].join(" ")));
      if (!items.length) return "";
      return `<div class="grid grid--2">${items
        .map((r) => `<article class="card ref-card"><h3>${esc(r.name)}</h3><p>${esc(r.about)}</p>${kv([["Спрос", r.demand], ["Совет агенту", r.tips]])}</article>`)
        .join("")}</div>`;
    },
    updates(match) {
      const items = (C.updates2026 || []).filter((u) => match([u.date, u.title, u.text, u.action].join(" ")));
      if (!items.length) return "";
      return `<p class="small muted">Собрано по сообщениям СМИ. Прежде чем советовать клиенту, откройте первоисточник и проверьте, что изменилось с тех пор.</p>
      <div class="stack">${items
        .map(
          (u) => `<article class="card"><div class="ref-card__head"><h3>${esc(u.title)}</h3><span class="chip chip--sky">${esc(u.date)}</span></div>
        <p>${esc(u.text)}</p><p><b>Что делать агенту:</b> ${esc(u.action)}</p>
        <p class="small">Источник: ${u.sources
          .filter((x) => /^https:\/\//.test(x.url))
          .map((x) => `<a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${esc(x.title)}</a>`)
          .join(" · ")}</p></article>`
        )
        .join("")}</div>`;
    },
    glossary(match) {
      const all = (C.glossary || []).concat(C.glossaryExtra || []).sort((a, b) => a.term.localeCompare(b.term, "ru"));
      const items = all.filter((g) => match(g.term + " " + g.def));
      if (!items.length) return "";
      return `<p class="small muted">${all.length} терминов</p><dl class="terms">${items
        .map((g) => `<div class="term"><dt>${esc(g.term)}</dt><dd>${esc(g.def)}</dd></div>`)
        .join("")}</dl>`;
    }
  };

  function renderReference() {
    const tab = REF_RENDER[ui.refTab] ? ui.refTab : "types";
    mount(`
<div class="page-head">
  <span class="eyebrow">Справочник</span>
  <h1>Справочник агента</h1>
  <p>Виды недвижимости и документы к ним, юридические документы, серии домов, районы Бишкека с народными названиями, регионы и изменения 2026 года.</p>
</div>
<nav class="tabs" aria-label="Разделы справочника">${REF_TABS.map(
      ([k, t]) => `<a class="tab" href="#ref-${k}" ${k === tab ? 'aria-current="page"' : ""}>${t}</a>`
    ).join("")}</nav>
<div class="ref-tools">
  <div class="field"><label for="ref-q">Поиск в разделе</label><input id="ref-q" class="search" type="search" value="${esc(ui.refQuery)}" placeholder="${esc(REF_PLACEHOLDER[tab] || "Поиск")}"></div>
  ${tab === "areas" ? `<div class="field"><label for="ref-series">Тип дома</label><select id="ref-series"><option value="">Все типы</option>${seriesOptions()}</select></div>` : ""}
</div>
<div id="ref-body" class="stack" style="gap:24px"></div>`);

    const body = document.getElementById("ref-body");
    const sel = document.getElementById("ref-series");
    const draw = () => {
      const q = ui.refQuery.trim().toLowerCase();
      const match = (text) => !q || String(text).toLowerCase().includes(q);
      body.innerHTML = REF_RENDER[tab](match) || `<p class="muted">Ничего не найдено. Попробуйте другое слово или спросите ИИ-наставника.</p>`;
      if (sel) sel.value = ui.refSeries;
    };
    document.getElementById("ref-q").addEventListener("input", (e) => {
      ui.refQuery = e.target.value;
      draw();
    });
    if (sel)
      sel.addEventListener("change", () => {
        ui.refSeries = sel.value;
        draw();
      });
    body.addEventListener("click", (e) => {
      const chip = e.target.closest("[data-series]");
      if (chip) {
        ui.refSeries = chip.getAttribute("data-series");
        draw();
        return;
      }
      const pick = e.target.closest("[data-pick-series]");
      if (pick) {
        ui.refSeries = pick.getAttribute("data-pick-series");
        ui.refQuery = "";
      }
    });
    draw();
  }

  /* ================= запуск ================= */
  const disc = document.getElementById("disclaimer");
  if (disc) disc.textContent = C.disclaimer || "";
  window.addEventListener("hashchange", route);
  view.addEventListener("click", onTutorLinkClick);
  view.addEventListener("change", onPlanTaskChange);
  route();
  Tutor.detect();
})();
