/* Проверка целостности учебного контента: node test/content.test.js */
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ctx = { window: {} };
vm.createContext(ctx);
for (const f of ["content-course.js", "content-practice.js", "content-reference.js", "content-plan.js", "content-deals.js"]) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "public", "js", f), "utf8"), ctx, { filename: f });
}
const C = ctx.window.UY_CONTENT;
const P = require("../public/js/prompts.js");

let checks = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); checks++; };

ok(Array.isArray(C.modules) && C.modules.length >= 5, "есть модули");
const ids = new Set();
for (const m of C.modules) {
  ok(/^[a-z]+$/.test(m.id), `id модуля без дефисов и цифр: ${m.id}`);
  ok(!ids.has(m.id), `id модуля уникален: ${m.id}`);
  ids.add(m.id);
  ok(m.lessons.length > 0, `уроки в ${m.id}`);
  for (const l of m.lessons) ok(l.title && l.html && l.html.length > 200, `урок «${l.title}» не пустой`);
  ok(m.keyPoints.length >= 3, `ключевые мысли в ${m.id}`);
  ok(m.quiz.length >= 3, `тест в ${m.id}`);
  for (const q of m.quiz) {
    ok(q.options.length === 4, `4 варианта: ${q.q}`);
    ok(Number.isInteger(q.answer) && q.answer >= 0 && q.answer < q.options.length, `индекс ответа в диапазоне: ${q.q}`);
    ok(q.explain && q.explain.length > 20, `есть пояснение: ${q.q}`);
  }
}
for (const c of C.cases) {
  ok(c.steps.length > 0, `шаги ситуации ${c.id}`);
  for (const s of c.steps) {
    ok(s.options.length >= 2, `варианты шага в ${c.id}`);
    ok(s.options.some((o) => o.score === 2), `есть лучший вариант в ${c.id}`);
  }
}
for (const l of C.checklists) ok(l.items.length > 0 && /^[a-z-]+$/.test(l.id), `чек-лист ${l.id}`);
ok(C.glossary.length >= 20, "словарь");
ok(C.scripts.length > 0 && C.objections.length > 0 && C.phrases.length > 0, "скрипты, возражения, фразы");

for (const mode of Object.keys(P.MODES)) {
  if (mode === "roleplay") {
    for (const s of P.SCENARIOS) ok(P.buildInstructions(mode, s.id).includes(s.title), `инструкции сценария ${s.id}`);
    ok(P.buildInstructions(mode, "nope") === null, "неизвестный сценарий отклоняется");
  } else {
    ok(P.buildInstructions(mode, null).includes(P.MODES[mode].title.toUpperCase().split(" ")[0]) || P.buildInstructions(mode, null).length > 500, `инструкции режима ${mode}`);
  }
}
ok(P.buildInstructions("unknown") === null, "неизвестный режим отклоняется");

// справочник
ok(C.propertyTypes.length >= 10, "виды недвижимости");
for (const t of C.propertyTypes) ok(t.docs.length >= 3 && t.risks.length >= 2 && t.what, `вид ${t.id}: документы и риски`);
ok(C.legalDocs.length >= 5, "группы юридических документов");
for (const g of C.legalDocs) for (const it of g.items) ok(it.name && it.what && it.where && it.check, `документ «${it.name}» заполнен`);
ok(C.adminDistricts.length === 4, "четыре района Бишкека");
const seriesKeys = C.series.map((x) => x.name.split(" (")[0]);
for (const a of C.areas) {
  ok(a.aka.length > 0 && a.housing.length > 0, `район «${a.name}»: названия и жилой фонд`);
  for (const h of a.housing) ok(seriesKeys.includes(h), `тип дома «${h}» есть в справочнике серий`);
}
for (const u of C.updates2026) {
  ok(u.sources.length > 0 && u.sources.every((x) => /^https:\/\//.test(x.url)), `источник «${u.title}» — https`);
}
const terms = C.glossary.concat(C.glossaryExtra).map((g) => g.term.toLowerCase());
ok(new Set(terms).size === terms.length, "термины словаря не повторяются");

// план: все ссылки ведут на существующие страницы
const modIds = new Set(C.modules.map((m) => m.id));
const refTabs = new Set(["types", "packages", "legal", "taxes", "newbuilds", "series", "flats", "areas", "regions", "updates", "glossary"]);
const pages = new Set(["home", "plan", "clients", "client-docs", "course", "reference", "tutor", "practice", "cases", "scripts", "checklists", "calc", "series-quiz"]);
const caseIds = new Set(C.cases.map((c) => c.id));
const scenarioIds = new Set(P.SCENARIOS.map((s) => s.id));
const examTopics = new Set(["Вся программа"].concat(C.modules.map((m) => m.title)));
const taskIds = new Set();
ok(C.plan.length === 6, "план на 6 дней");
for (const d of C.plan) {
  ok(d.tasks.length >= 4 && d.check.length >= 2, `день ${d.id}: задачи и самопроверка`);
  for (const t of d.tasks) {
    ok(!taskIds.has(t.id), `id задачи уникален: ${t.id}`);
    taskIds.add(t.id);
    ok(["read", "quiz", "ai", "practice", "field"].includes(t.kind), `тип задачи ${t.id}`);
    if (t.kind !== "field") ok(!!t.href, `у задачи ${t.id} есть ссылка`);
    if (!t.href) continue;
    const h = t.href.slice(1);
    let valid = pages.has(h);
    let m;
    if ((m = h.match(/^m-([a-z]+)-(\d+)$/))) valid = modIds.has(m[1]) && Number(m[2]) <= C.modules.find((x) => x.id === m[1]).lessons.length;
    else if ((m = h.match(/^quiz-([a-z]+)$/))) valid = modIds.has(m[1]);
    else if ((m = h.match(/^ref-([a-z]+)$/))) valid = refTabs.has(m[1]);
    else if ((m = h.match(/^case-(.+)$/))) valid = caseIds.has(m[1]);
    ok(valid, `ссылка задачи ${t.id} ведёт на существующую страницу: ${t.href}`);
    if (t.tutor) {
      ok(!!P.MODES[t.tutor.mode], `режим тренажёра в ${t.id}`);
      if (t.tutor.scenario) ok(scenarioIds.has(t.tutor.scenario), `сценарий в ${t.id}`);
      if (t.tutor.topic) ok(examTopics.has(t.tutor.topic), `тема экзамена в ${t.id} совпадает с модулем`);
      if (t.tutor.level) ok(P.EXAM_LEVELS.includes(t.tutor.level), `уровень экзамена в ${t.id}`);
    }
  }
}

// пакеты по ПУД, налоги, новостройки (из конспектов)
ok(C.pudPackages.length >= 8, "пакеты по видам ПУД");
for (const p of C.pudPackages) ok(p.title && p.essence && (p.docs || []).length > 0, `пакет «${p.title}» заполнен`);
ok(C.childrenRules.rows.length === 3, "таблица по детям");
for (const s of C.series) if (s.rooms) for (const r of s.rooms) ok(r.length === C.seriesRoomsHead.length, `строка площадей «${s.name}: ${r[0]}» полная`);
ok(C.newBuilds.classes.rows.length === 5, "пять классов новостроек");
ok(C.apartmentKinds.length >= 3 && C.buildingTypes.construction.length >= 4, "виды квартир и типы новых домов");
for (const r of C.seriesCompare.rows) ok(r.length === C.seriesCompare.head.length, `строка сравнения «${r[0]}» полная`);
for (const it of C.seriesQuiz.items) ok(C.seriesQuiz.names.includes(it.answer) && it.clue && it.explain, `подсказка тренажёра «${it.clue.slice(0, 30)}…»`);
ok(C.seriesQuiz.items.length >= 10, "в тренажёре не меньше 10 подсказок");

// налоговый калькулятор считает кейсы из конспекта так же, как в справочнике
const TAX = require("../public/js/tax.js");
for (const c of C.taxRules.cases) {
  const r = TAX.saleTax(c.input);
  const expected = Number(c.result.replace(/[^\d]/g, ""));
  ok(!r.error && r.tax === expected, `кейс «${c.title}»: ${r.tax} = ${expected}`);
}
ok(TAX.saleTax({ kind: "residential", basis: "purchase", acquired: "2023-01-01", sold: "2024-01-01", buyPrice: 1, sellPrice: 11 }).tax === 1, "ровно год — ещё не освобождение");
ok(TAX.saleTax({ kind: "ddu", sold: "2026-01-01", buyPrice: 40000, sellPrice: 50000 }).tax === 1000, "ДДУ до ввода — 10% с разницы");
ok(TAX.saleTax({ kind: "ddu", commissioned: "2024-06-01", sold: "2026-01-01", buyPrice: 40000, sellPrice: 50000 }).tax === 0, "ДДУ через год после ввода — 0");
ok(TAX.saleTax({ kind: "land", basis: "purchase", sold: "2026-01-01", buyPrice: 10000, sellPrice: 15000 }).tax === 500, "участок без дома — 10% всегда");
ok(!!TAX.saleTax({ kind: "residential", basis: "purchase", acquired: "2026-01-01", sold: "2025-01-01", buyPrice: 1, sellPrice: 2 }).error, "продажа раньше покупки — ошибка");

console.log(`content: ${checks} проверок пройдено`);
