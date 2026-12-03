/*
 * Хранилище «Үй Академии».
 *  - На claude.ai (артефакт) — личный раздел пользователя в базе артефакта
 *    (data/users/<id>/…): клиенты и прогресс доступны с любого устройства,
 *    другие пользователи их не видят.
 *  - Иначе — localStorage этого браузера.
 * Общий для браузера (window.UY_STORE) и тестов в Node (require).
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.UY_STORE = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var LOCAL_KEY = "uy-clients-v1";
  var MAX_NOTES = 300;

  function safeLocal() {
    try {
      return typeof localStorage !== "undefined" ? localStorage : null;
    } catch (e) {
      return null;
    }
  }
  function clone(v) {
    return JSON.parse(JSON.stringify(v));
  }
  function newId() {
    return "c" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  /** Объединяет прогресс обучения: ничего пройденного не теряется. */
  function mergeProgress(a, b) {
    if (!a || !b) return false;
    var changed = false;
    var k;
    a.lessons = a.lessons || {};
    for (k in b.lessons || {}) if (b.lessons[k] && !a.lessons[k]) { a.lessons[k] = true; changed = true; }
    ["quiz", "cases", "trainers"].forEach(function (key) {
      a[key] = a[key] || {};
      var src = b[key] || {};
      for (var id in src) {
        if (typeof src[id] === "number" && (a[key][id] == null || src[id] > a[key][id])) { a[key][id] = src[id]; changed = true; }
      }
    });
    a.checks = a.checks || {};
    for (k in b.checks || {}) {
      a.checks[k] = a.checks[k] || {};
      for (var i in b.checks[k]) if (b.checks[k][i] && !a.checks[k][i]) { a.checks[k][i] = true; changed = true; }
    }
    a.plan = a.plan || {};
    var bp = b.plan || {};
    if (!a.plan.start && bp.start) { a.plan.start = bp.start; changed = true; }
    a.plan.done = a.plan.done || {};
    for (k in bp.done || {}) if (bp.done[k] && !a.plan.done[k]) { a.plan.done[k] = true; changed = true; }
    if (b.agent && typeof b.agent === "object") {
      a.agent = a.agent || {};
      for (k in b.agent) if (b.agent[k] && !a.agent[k]) { a.agent[k] = b.agent[k]; changed = true; }
    }
    return changed;
  }

  function createStore() {
    var listeners = [];
    var S = {
      mode: "local", // "local" | "cloud"
      status: "loading", // "loading" | "ready"
      note: "",
      clients: {},
      cloudProgress: null,
      _db: null,
      _profileRef: null,
      _clientsRef: null,
      _unsub: null,
      _timers: {},
      _pending: {},
      _queue: [],
      _working: false,
      _pTimer: null,
      _pWriting: false,
      _pNext: null
    };

    function emit(kind) {
      listeners.slice().forEach(function (fn) {
        try { fn(kind); } catch (e) { if (typeof console !== "undefined") console.error(e); }
      });
    }
    function writeLocal() {
      var ls = safeLocal();
      if (!ls) return;
      try { ls.setItem(LOCAL_KEY, JSON.stringify(S.list())); } catch (e) { /* хранилище недоступно */ }
    }
    function readLocal() {
      var ls = safeLocal();
      if (!ls) return [];
      try {
        var arr = JSON.parse(ls.getItem(LOCAL_KEY) || "[]");
        return Array.isArray(arr) ? arr : [];
      } catch (e) {
        return [];
      }
    }

    S.onChange = function (fn) {
      listeners.push(fn);
      return function () { listeners = listeners.filter(function (f) { return f !== fn; }); };
    };
    S.list = function () {
      return Object.keys(S.clients).map(function (id) { return S.clients[id]; });
    };
    S.get = function (id) { return S.clients[id] || null; };
    S.describe = function () {
      if (S.status === "loading") return { mode: "loading", text: "Подключаю хранилище…" };
      return S.mode === "cloud"
        ? { mode: "cloud", text: "Сохраняется в вашем аккаунте Claude — доступно на любом устройстве" }
        : { mode: "local", text: "Сохраняется в этом браузере — регулярно делайте резервную копию" };
    };

    function fallbackLocal(note) {
      if (S._unsub) { try { S._unsub(); } catch (e) { /* ignore */ } }
      S._unsub = null;
      S.mode = "local";
      S.status = "ready";
      if (note) S.note = note;
      writeLocal();
      emit("status");
    }

    function writeError(e, client) {
      var code = e && e.code;
      if (code === "unavailable" && !client.__retried) {
        client.__retried = true;
        S._pending[client.id] = client;
        setTimeout(function () { enqueue(client.id); }, 1200 + Math.random() * 800);
        return true;
      }
      if (code === "quota_exceeded") {
        S.note = "Хранилище заполнено — удалите старых клиентов или сделайте резервную копию.";
        emit("status");
        return true;
      }
      fallbackLocal(code === "invalid_argument"
        ? "Нет прав на запись в аккаунт (нужен доступ уровня «Участник» или выше) — данные сохраняются в этом браузере."
        : "Облачное хранилище недоступно — данные сохраняются в этом браузере.");
      return false;
    }

    function enqueue(id) {
      if (S._queue.indexOf(id) === -1) S._queue.push(id);
      run();
    }
    function run() {
      if (S._working || S.mode !== "cloud") return;
      S._working = true;
      (function next() {
        if (!S._queue.length || S.mode !== "cloud") { S._working = false; return; }
        var id = S._queue.shift();
        var c = S._pending[id];
        if (!c) return next();
        delete S._pending[id];
        var body = clone(c);
        delete body.__retried;
        S._clientsRef.doc(id).set(body).then(function () {
          S.lastSaved = Date.now();
          emit("saved");
          next();
        }, function (e) {
          if (writeError(e, c)) next();
          else S._working = false;
        });
      })();
    }

    /** Сохраняет клиента. keepTime — не менять updatedAt (импорт). */
    S.save = function (client, keepTime) {
      if (!client || !client.id) return;
      if (!keepTime || !client.updatedAt) client.updatedAt = new Date().toISOString();
      if (Array.isArray(client.notes) && client.notes.length > MAX_NOTES) client.notes = client.notes.slice(0, MAX_NOTES);
      S.clients[client.id] = client;
      emit("data");
      if (S.mode === "local") { writeLocal(); return; }
      S._pending[client.id] = client;
      clearTimeout(S._timers[client.id]);
      S._timers[client.id] = setTimeout(function () { enqueue(client.id); }, 700);
    };

    S.create = function (fields) {
      var now = new Date().toISOString();
      var c = Object.assign({
        id: newId(), name: "", phone: "", role: "seller", stage: "new", nextAt: "", nextNote: "", source: "",
        object: {}, wizard: {}, notes: [], createdAt: now, updatedAt: now
      }, fields || {});
      S.save(c);
      return c;
    };

    S.remove = function (id) {
      delete S.clients[id];
      delete S._pending[id];
      clearTimeout(S._timers[id]);
      emit("data");
      if (S.mode === "local") { writeLocal(); return Promise.resolve(); }
      return S._clientsRef.doc(id).delete().catch(function (e) { writeError(e, { id: id }); });
    };

    /** Прогресс обучения — один документ профиля, не чаще раза в 1,5 секунды. */
    S.saveProgress = function (progress) {
      if (S.mode !== "cloud" || !S._profileRef) return;
      S._pNext = clone(progress);
      clearTimeout(S._pTimer);
      S._pTimer = setTimeout(flushProgress, 1500);
    };
    function flushProgress() {
      if (!S._pNext || S.mode !== "cloud") return;
      if (S._pWriting) { S._pTimer = setTimeout(flushProgress, 800); return; }
      var body = { progress: S._pNext, updatedAt: new Date().toISOString() };
      S._pNext = null;
      S._pWriting = true;
      S._profileRef.set(body).then(function () { S._pWriting = false; }, function () { S._pWriting = false; });
    }

    S.exportData = function (progress) {
      return { app: "uy-academy", version: 1, exportedAt: new Date().toISOString(), clients: S.list(), progress: progress || null };
    };

    /** Загружает резервную копию: новые клиенты добавляются, у существующих побеждает более свежая версия. */
    S.importData = function (obj) {
      if (!obj || obj.app !== "uy-academy" || !Array.isArray(obj.clients)) {
        throw new Error("Это не резервная копия Үй Академии.");
      }
      var added = 0;
      var updated = 0;
      obj.clients.forEach(function (c) {
        if (!c || typeof c !== "object" || typeof c.id !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(c.id)) return;
        var cur = S.clients[c.id];
        if (!cur) { added++; S.save(clone(c), true); }
        else if (String(c.updatedAt || "") > String(cur.updatedAt || "")) { updated++; S.save(clone(c), true); }
      });
      return { added: added, updated: updated };
    };

    S.init = function (env) {
      readLocal().forEach(function (c) { if (c && c.id) S.clients[c.id] = c; });
      emit("data");
      var claude = env && env.claude;
      if (!claude || typeof claude.use !== "function") {
        S.status = "ready";
        emit("status");
        return Promise.resolve();
      }
      return Promise.all([claude.use("db"), claude.use("user")])
        .then(function (r) {
          var db = r[0];
          var user = r[1];
          return Promise.resolve(user ? user.id() : null).then(function (uid) {
            if (!db || !uid) { S.status = "ready"; emit("status"); return; }
            S._db = db;
            S._profileRef = db.doc("data/users/" + uid + "/profile");
            S._clientsRef = S._profileRef.collection("clients");
            var localOnes = S.list();
            S.mode = "cloud";
            S.clients = {};
            var first = true;
            var timer = setTimeout(function () {
              if (first) { S.note = "Облачное хранилище отвечает медленно — данные могут быть неактуальны."; S.status = "ready"; emit("status"); }
            }, 10000);
            S._unsub = S._clientsRef.onSnapshot(function (snap) {
              var next = {};
              snap.docs.forEach(function (d) {
                var v = d.data();
                if (v) next[d.id] = Object.assign({}, v, { id: d.id });
              });
              Object.keys(S._pending).forEach(function (id) { next[id] = S._pending[id]; });
              S.clients = next;
              if (!snap.metadata || !snap.metadata.fromCache) {
                if (first) {
                  first = false;
                  clearTimeout(timer);
                  if (S.note.indexOf("медленно") !== -1) S.note = "";
                  // Перенос клиентов, созданных в браузере до подключения аккаунта
                  if (localOnes.length) {
                    localOnes.forEach(function (c) { if (!next[c.id]) S.save(c, true); });
                    var ls = safeLocal();
                    try { if (ls) ls.removeItem(LOCAL_KEY); } catch (e) { /* ignore */ }
                    S.note = "Клиенты из этого браузера перенесены в ваш аккаунт.";
                  }
                }
                S.status = "ready";
              }
              emit("data");
              emit("status");
            }, function () {
              clearTimeout(timer);
              localOnes.forEach(function (c) { if (!S.clients[c.id]) S.clients[c.id] = c; });
              fallbackLocal("Облачное хранилище недоступно — данные сохраняются в этом браузере.");
            });
            return S._profileRef.get().then(function (snap) {
              S.cloudProgress = snap.exists ? (snap.data() || {}).progress || null : null;
              emit("progress");
            }, function () { /* профиль не прочитан — ничего страшного */ });
          });
        })
        .catch(function () {
          fallbackLocal("");
        });
    };

    return S;
  }

  var store = createStore();
  store.createStore = createStore;
  store.mergeProgress = mergeProgress;
  return store;
});
