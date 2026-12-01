/* Проверка целостности учебного контента: node test/content.test.js */
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ctx = { window: {} };
vm.createContext(ctx);
for (const f of ["content-course.js", "content-practice.js"]) {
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

console.log(`content: ${checks} проверок пройдено`);
