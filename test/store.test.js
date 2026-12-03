/* Проверка хранилища (локальный режим и имитация облака): node test/store.test.js */
"use strict";
const assert = require("node:assert/strict");
const STORE = require("../public/js/store.js");

let checks = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); checks++; };
const tick = (ms) => new Promise((r) => setTimeout(r, ms || 0));

/** Простая имитация базы артефакта: документы, set/get/delete и подписка на коллекцию. */
function fakeDb(opts) {
  const docs = new Map();
  const subs = new Set();
  const notify = () => subs.forEach((f) => f());
  const ref = (path) => ({
    id: path.split("/").pop(),
    path,
    get: async () => ({ exists: docs.has(path), data: () => docs.get(path) }),
    set: async (d) => {
      if (opts && opts.denyWrites) { const e = new Error("denied"); e.code = "invalid_argument"; throw e; }
      docs.set(path, JSON.parse(JSON.stringify(d)));
      notify();
    },
    delete: async () => { docs.delete(path); notify(); },
    collection: (sub) => col(path + "/" + sub)
  });
  const col = (path) => ({
    path,
    doc: (id) => ref(path + "/" + id),
    onSnapshot: (next) => {
      const depth = path.split("/").length + 1;
      const fire = () =>
        next({
          docs: [...docs.keys()].filter((k) => k.startsWith(path + "/") && k.split("/").length === depth).map((k) => ({ id: k.split("/").pop(), exists: true, data: () => docs.get(k) })),
          metadata: { fromCache: false }
        });
      subs.add(fire);
      setTimeout(fire, 0);
      return () => subs.delete(fire);
    }
  });
  return { docs, doc: ref, collection: col };
}
const fakeClaude = (db, uid) => ({ use: async (name) => (name === "db" ? db : name === "user" ? { id: async () => uid } : null) });

(async () => {
  // слияние прогресса
  const a = { lessons: { "law:0": true }, quiz: { law: 3 }, cases: {}, checks: { x: { 0: true } }, plan: { done: { "d1-1": true } }, trainers: {} };
  const b = { lessons: { "law:1": true }, quiz: { law: 5, docs: 4 }, cases: { c1: 2 }, checks: { x: { 1: true } }, plan: { start: "2026-12-01", done: { "d1-2": true } }, trainers: { series: 7 }, agent: { name: "Айбек" } };
  ok(STORE.mergeProgress(a, b), "слияние что-то изменило");
  ok(a.lessons["law:0"] && a.lessons["law:1"] && a.quiz.law === 5 && a.quiz.docs === 4, "уроки объединены, лучший результат теста сохранён");
  ok(a.checks.x[0] && a.checks.x[1] && a.plan.start === "2026-12-01" && a.plan.done["d1-1"] && a.plan.done["d1-2"], "чек-листы и план объединены");
  ok(a.trainers.series === 7 && a.agent.name === "Айбек", "тренажёр и подпись агента");
  ok(!STORE.mergeProgress(a, b), "повторное слияние ничего не меняет");

  // локальный режим
  const S = STORE.createStore();
  await S.init({});
  ok(S.mode === "local" && S.status === "ready", "без claude — локальный режим");
  const c = S.create({ name: "Айгуль", phone: "0555123456" });
  ok(S.get(c.id) && S.list().length === 1 && c.stage === "new", "клиент создан");
  const exported = S.exportData({ lessons: {} });
  ok(exported.app === "uy-academy" && exported.clients.length === 1, "резервная копия");
  const S2 = STORE.createStore();
  await S2.init({});
  let r = S2.importData(exported);
  ok(r.added === 1 && S2.get(c.id).name === "Айгуль", "загрузка копии добавляет клиентов");
  r = S2.importData(exported);
  ok(r.added === 0 && r.updated === 0, "повторная загрузка не дублирует");
  const newer = JSON.parse(JSON.stringify(exported));
  newer.clients[0].name = "Айгуль Асанова";
  newer.clients[0].updatedAt = "2999-01-01T00:00:00.000Z";
  r = S2.importData(newer);
  ok(r.updated === 1 && S2.get(c.id).name === "Айгуль Асанова", "более свежая версия заменяет старую");
  assert.throws(() => S2.importData({ clients: [] }), /не резервная копия/); checks++;
  const bad = { app: "uy-academy", clients: [{ id: "../x", name: "bad" }, { name: "без id" }] };
  ok(S2.importData(bad).added === 0, "клиенты с плохим id пропускаются");
  await S2.remove(c.id);
  ok(!S2.get(c.id), "клиент удалён");

  // облачный режим
  const db = fakeDb();
  const S3 = STORE.createStore();
  const events = [];
  S3.onChange((k) => events.push(k));
  await S3.init({ claude: fakeClaude(db, "u1") });
  await tick(5);
  ok(S3.mode === "cloud" && S3.status === "ready", "с базой и пользователем — облачный режим");
  const cc = S3.create({ name: "Нурлан" });
  await tick(800);
  ok(db.docs.has("data/users/u1/profile/clients/" + cc.id), "клиент записан в личный раздел пользователя");
  cc.stage = "deposit";
  S3.save(cc);
  S3.save(cc);
  await tick(800);
  ok(db.docs.get("data/users/u1/profile/clients/" + cc.id).stage === "deposit", "изменения сохраняются");
  S3.saveProgress({ lessons: { "law:0": true } });
  await tick(1700);
  ok(db.docs.get("data/users/u1/profile").progress.lessons["law:0"], "прогресс обучения сохраняется в профиле");
  await S3.remove(cc.id);
  await tick(5);
  ok(!db.docs.has("data/users/u1/profile/clients/" + cc.id) && !S3.get(cc.id), "удаление в облаке");
  ok(events.includes("progress") && events.includes("saved"), "события для интерфейса");

  // запрет записи → переход в локальный режим
  const S4 = STORE.createStore();
  await S4.init({ claude: fakeClaude(fakeDb({ denyWrites: true }), "u2") });
  await tick(5);
  S4.create({ name: "Тимур" });
  await tick(800);
  ok(S4.mode === "local" && /Нет прав/.test(S4.note) && S4.list().length === 1, "нет прав на запись — данные остаются в браузере");

  // без пользователя — локально
  const S5 = STORE.createStore();
  await S5.init({ claude: fakeClaude(fakeDb(), null) });
  ok(S5.mode === "local", "без входа в аккаунт — локальный режим");

  console.log(`store: ${checks} проверок пройдено`);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
