/*
 * Расчёт подоходного налога при продаже недвижимости (по конспекту раздела VII НК КР).
 * Общий для браузера (window.UY_TAX) и тестов в Node (require).
 * Правила:
 *  - ставка 10%;
 *  - жилой фонд: владение больше 1 года — 0; иначе 10% с разницы (покупка/мена/отступное)
 *    или 10% со всей суммы (дарение/наследство; год считается от регистрации у дарителя/наследодателя);
 *  - нежилой фонд: всегда 10% (с разницы или со всей суммы при дарении/наследстве);
 *  - строящийся объект (ДДУ): 10% с разницы до ввода дома; через год после ввода — 0;
 *  - участок без жилого дома: всегда 10% с разницы (при дарении/наследстве — со всей суммы).
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.UY_TAX = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var RATE = 0.1;

  function parseDate(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ""));
    if (!m) return null;
    return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  }

  // Строго больше одного года: куплено 01.01.2023 — без налога с 02.01.2024.
  function heldOverYear(from, to) {
    var limit = new Date(from.getTime());
    limit.setUTCFullYear(limit.getUTCFullYear() + 1);
    return to.getTime() > limit.getTime();
  }

  /**
   * @param {object} o
   *   kind: "residential" | "nonresidential" | "ddu" | "land"
   *   basis: "purchase" | "gift"   (gift = дарение или наследство)
   *   acquired: "YYYY-MM-DD" — дата регистрации права (для дарения/наследства — у дарителя/наследодателя)
   *   commissioned: "YYYY-MM-DD" — для ДДУ: дата ввода дома в эксплуатацию (если введён)
   *   sold: "YYYY-MM-DD" — дата продажи
   *   buyPrice, sellPrice — суммы в одной валюте
   * @returns {{tax:number, base:number, exempt:boolean, rule:string} | {error:string}}
   */
  function saleTax(o) {
    var kind = o && o.kind;
    var gift = o && o.basis === "gift" && kind !== "ddu";
    var sell = Number(o && o.sellPrice);
    var buy = gift ? 0 : Number(o && o.buyPrice);
    if (!isFinite(sell) || sell < 0 || !isFinite(buy) || buy < 0) return { error: "Укажите цены" };
    var sold = parseDate(o.sold);
    var base = Math.max(0, sell - buy);
    var result = function (tax, rule, exempt) {
      return { tax: Math.round(tax * 100) / 100, base: base, exempt: !!exempt, rule: rule };
    };

    if (kind === "residential") {
      var acq = parseDate(o.acquired);
      if (!acq || !sold) return { error: "Укажите даты" };
      if (sold < acq) return { error: "Дата продажи раньше даты приобретения" };
      if (heldOverYear(acq, sold)) {
        return result(0, gift
          ? "Жилой фонд, дарение/наследство: с регистрации у дарителя или наследодателя прошло больше года — налог не платится."
          : "Жилой фонд: владение больше 1 года — налог не платится.", true);
      }
      return result(base * RATE, gift
        ? "Жилой фонд, дарение/наследство: меньше года с регистрации у дарителя или наследодателя — 10% со всей суммы продажи."
        : "Жилой фонд: владение меньше 1 года — 10% с разницы (продажа − покупка).");
    }
    if (kind === "nonresidential") {
      return result(base * RATE, gift
        ? "Нежилой фонд, дарение/наследство: 10% со всей суммы продажи, срок владения не важен."
        : "Нежилой фонд: 10% с разницы, льгота одного года не действует.");
    }
    if (kind === "ddu") {
      var com = parseDate(o.commissioned);
      if (com && sold && heldOverYear(com, sold)) {
        return result(0, "Дом введён в эксплуатацию больше года назад — объект стал жилым фондом, налог не платится.", true);
      }
      return result(base * RATE, com
        ? "Меньше года после ввода дома — 10% с разницы (цена продажи − цена ДДУ)."
        : "До ввода в эксплуатацию — 10% с разницы (цена уступки − цена ДДУ).");
    }
    if (kind === "land") {
      return result(base * RATE, gift
        ? "Участок без жилого дома, дарение/наследство: 10% со всей суммы, бессрочно."
        : "Участок без жилого дома (дача, сад, огород): 10% с разницы, бессрочно. С введённым жилым домом действует правило одного года.");
    }
    return { error: "Неизвестный тип объекта" };
  }

  return { RATE: RATE, saleTax: saleTax };
});
