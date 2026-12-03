/* Проверка правил подбора документов: node test/wizard.test.js */
"use strict";
const assert = require("node:assert/strict");
const W = require("../public/js/deal-wizard.js");

let checks = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); checks++; };
const ids = (r) => r.docs.map((d) => d.id);
const askIds = (r) => r.ask.map((q) => q.id);

// неполный выбор — итога нет
ok(!W.build({ role: "seller", object: "flat" }).ready, "без ПУД итога нет");
ok(!W.build({ role: "seller", object: "new-ddu", pud: "privatization" }).ready, "несовместимый ПУД отклоняется");

// у каждого объекта есть хотя бы одно основание, у каждого основания — текст документа
for (const o of W.OBJECTS) ok(W.pudsFor(o.id).length > 0, `основания для объекта ${o.id}`);
for (const p of W.PUDS) ok(p.doc && p.objects.length, `документ для ПУД ${p.id}`);

// все сочетания строятся без ошибок
for (const role of W.ROLES) for (const o of W.OBJECTS) for (const p of W.pudsFor(o.id)) {
  const r = W.build({ role: role.id, object: o.id, pud: p.id, place: "unknown" });
  ok(r.ready && r.docs.length >= 2 && r.tax && r.steps.length, `сочетание ${role.id}/${o.id}/${p.id}`);
}

// вторичка по ДКП: базовые документы и вопросы
let r = W.build({ role: "seller", object: "flat", pud: "dkp", place: "unknown" });
ok(["passport", "pud", "techpass", "registry", "insurance"].every((id) => ids(r).includes(id)), "базовый комплект вторички");
ok(askIds(r).includes("married") && !askIds(r).includes("divorced"), "сначала спрашиваем о браке, о разводе — только если брак был");
ok(r.stops.length === 0, "без ответов стоп-факторов нет");

// брак и развод
r = W.build({ role: "seller", object: "flat", pud: "dkp", answers: { married: "yes" } });
ok(ids(r).includes("spouseConsent") && askIds(r).includes("divorced"), "брак → согласие супруга и вопрос о разводе");
r = W.build({ role: "seller", object: "flat", pud: "dkp", answers: { married: "yes", divorced: "yes" } });
ok(ids(r).includes("exSpouseConsent") && !ids(r).includes("spouseConsent"), "развод после покупки → согласие бывшего супруга");

// дарение: согласие супруга не нужно, кроме дома, построенного в браке
r = W.build({ role: "seller", object: "flat", pud: "gift" });
ok(!askIds(r).includes("married") && !ids(r).includes("spouseConsent"), "дарение — без согласия супруга");
r = W.build({ role: "seller", object: "house", pud: "gift", answers: { houseInMarriage: "yes" } });
ok(ids(r).includes("spouseConsent"), "дом построен в браке на подаренном участке → согласие супруга");

// приватизация: без справки — стоп, со справкой — нет
r = W.build({ role: "seller", object: "flat", pud: "privatization" });
ok(ids(r).includes("familyCert") && r.stops.some((s) => s.includes("составе семьи")), "приватизация без справки → стоп");
r = W.build({ role: "seller", object: "flat", pud: "privatization", have: { familyCert: true } });
ok(!r.stops.some((s) => s.includes("составе семьи")), "справка есть → стоп снят");
r = W.build({ role: "seller", object: "flat", pud: "privatization", have: { familyCert: true }, answers: { spouseDied: "yes" } });
ok(r.stops.some((s) => s.includes("выделении долей")), "умер участник приватизации → выдел долей и наследство");

// дети, доверенность, залог
r = W.build({ role: "seller", object: "flat", pud: "dkp", answers: { children: "yes", poa: "yes", pledge: "yes", married: "no" } });
ok(["opeka", "parentConsent", "childDocs", "poa", "poaMarital", "bankLetter"].every((id) => ids(r).includes(id)), "дети, доверенность и залог добавляют документы");
ok(r.risks.some((t) => t.includes("видеосвязь")), "доверенность → риск и проверка");

// место сделки: в Госрегистре справка об арестах не нужна
r = W.build({ role: "seller", object: "flat", pud: "dkp", place: "gosreg" });
ok(!ids(r).includes("registry") && r.notes.some((n) => n.includes("Госрегистре")), "Госрегистр → справка не требуется");

// ДДУ и уступка
r = W.build({ role: "seller", object: "new-ddu", pud: "cession", answers: { actSigned: "yes" } });
ok(r.stops.some((s) => s.includes("уступка невозможна")) && ids(r).includes("skConsent"), "уступка после акта → стоп");
ok(!ids(r).includes("techpass") && !ids(r).includes("insurance"), "у строящегося объекта нет техпаспорта и полиса");
r = W.build({ role: "seller", object: "new-done", pud: "developer", answers: { techpassDone: "no" } });
ok(r.stops.length > 0 && !ids(r).includes("techpass"), "сданная новостройка без техпаспорта → стоп");

// рента, рассрочка, наследство, суд
ok(W.build({ role: "seller", object: "flat", pud: "renta", answers: { rentaDeath: "no" } }).stops.length > 0, "рента при живом пользователе → стоп");
ok(W.build({ role: "seller", object: "flat", pud: "installment", answers: { installmentPaid: "no" } }).stops.length > 0, "непогашенная рассрочка → стоп");
ok(W.build({ role: "seller", object: "flat", pud: "inheritance", answers: { sixMonths: "no" } }).stops.length > 0, "наследство не оформлено → стоп");
r = W.build({ role: "seller", object: "flat", pud: "court", answers: { courtRazdel: "yes", married: "yes" } });
ok(!ids(r).includes("spouseConsent"), "решение о разделе → согласие супруга не нужно");

// налог
ok(W.build({ role: "seller", object: "commercial", pud: "dkp" }).tax.includes("не действует"), "коммерция — налог всегда");
ok(W.build({ role: "seller", object: "flat", pud: "dkp", answers: { shortOwn: "no" } }).tax.includes("налога нет"), "жильё больше года — налога нет");
ok(W.build({ role: "seller", object: "flat", pud: "gift", answers: { shortOwn: "yes" } }).tax.includes("всей суммы"), "дарение меньше года — со всей суммы");

// покупатель с ипотекой, иностранец и земля
r = W.build({ role: "buyer", object: "house", pud: "dkp", answers: { mortgage: "yes", foreigner: "yes" } });
ok(r.buyerDocs.some((d) => d.id === "preapproval") && r.risks.some((t) => t.includes("Земельным кодексом")), "покупатель: ипотека и иностранец с землёй");
ok(askIds(r).includes("buyerMarried") && !askIds(r).includes("shortOwn"), "вопросы покупателя без налога продавца");

// отметки «есть у клиента»
r = W.build({ role: "seller", object: "flat", pud: "dkp", have: { passport: true, pud: true } });
ok(r.docs.find((d) => d.id === "passport").have && !r.docs.find((d) => d.id === "techpass").have, "отметки о наличии документов");

console.log(`wizard: ${checks} проверок пройдено`);
