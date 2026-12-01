/*
 * Үй Академия — локальный сервер.
 *  - раздаёт веб-приложение из папки public/
 *  - проксирует ИИ-наставника в Claude API (ключ хранится только на сервере)
 *
 * Запуск:  npm install && npm start   →  http://localhost:3000
 */
"use strict";

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const Anthropic = require("@anthropic-ai/sdk");
const PROMPTS = require("./public/js/prompts.js");

try {
  process.loadEnvFile(); // читает .env, если он есть (Node 20.12+)
} catch {
  /* .env не обязателен */
}

const PORT = Number(process.env.PORT) || 3000;
const MODEL = process.env.CLAUDE_MODEL || "claude-opus-5-5";
const PUBLIC_DIR = path.join(__dirname, "public");

// Ограничения входных данных
const LIMITS = {
  bodyBytes: 200 * 1024,
  messages: 40,
  messageChars: 8000,
  totalChars: 60000,
  requestsPerWindow: 30,
  windowMs: 10 * 60 * 1000
};

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8"
};

let client = null;
function getClient() {
  // Учётные данные берутся из окружения: ANTHROPIC_API_KEY (или ANTHROPIC_AUTH_TOKEN / профиль `ant auth login`).
  if (!client) client = new Anthropic();
  return client;
}

/* ---------- простое ограничение частоты запросов по IP ---------- */
const hits = new Map();
function rateLimited(ip) {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => now - t < LIMITS.windowMs);
  if (list.length >= LIMITS.requestsPerWindow) {
    hits.set(ip, list);
    return true;
  }
  list.push(now);
  hits.set(ip, list);
  return false;
}
setInterval(() => {
  const now = Date.now();
  for (const [ip, list] of hits) {
    if (!list.some((t) => now - t < LIMITS.windowMs)) hits.delete(ip);
  }
}, LIMITS.windowMs).unref();

/* ---------- утилиты ---------- */
function sendJson(res, status, data) {
  res.writeHead(status, { "Content-Type": MIME[".json"], "Cache-Control": "no-store" });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > LIMITS.bodyBytes) {
        reject(Object.assign(new Error("Слишком большой запрос"), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

/**
 * Проверяет и нормализует тело запроса к /api/chat.
 * Возвращает { mode, system, messages } или бросает ошибку со статусом 400.
 */
function validateChat(body) {
  const fail = (msg) => {
    throw Object.assign(new Error(msg), { status: 400 });
  };
  if (!body || typeof body !== "object") fail("Пустой запрос");

  const mode = String(body.mode || "");
  if (!PROMPTS.MODES[mode]) fail("Неизвестный режим");

  const system = PROMPTS.buildInstructions(mode, body.scenarioId ? String(body.scenarioId) : null);
  if (!system) fail("Неизвестный сценарий");

  if (!Array.isArray(body.messages) || body.messages.length === 0) fail("Нет сообщений");

  let messages = body.messages.slice(-LIMITS.messages).map((m) => {
    if (!m || (m.role !== "user" && m.role !== "assistant")) fail("Неверная роль сообщения");
    const content = typeof m.content === "string" ? m.content.trim() : "";
    if (!content) fail("Пустое сообщение");
    if (content.length > LIMITS.messageChars) fail("Сообщение слишком длинное (максимум 8000 символов)");
    return { role: m.role, content };
  });

  // История должна начинаться с сообщения пользователя и заканчиваться им.
  while (messages.length && messages[0].role !== "user") messages.shift();
  if (!messages.length || messages[messages.length - 1].role !== "user") fail("Последнее сообщение должно быть от пользователя");

  let total = messages.reduce((n, m) => n + m.content.length, 0);
  while (total > LIMITS.totalChars && messages.length > 1) {
    total -= messages.shift().content.length;
    while (messages.length && messages[0].role !== "user") total -= messages.shift().content.length;
  }
  if (!messages.length) fail("Слишком длинная история");

  return { mode, system, messages };
}

function describeApiError(err) {
  if (err instanceof Anthropic.AuthenticationError) {
    return { code: "auth", message: "Claude API не принял ключ. Проверьте ANTHROPIC_API_KEY в файле .env и перезапустите сервер." };
  }
  if (err instanceof Anthropic.PermissionDeniedError) {
    return { code: "permission", message: "У ключа нет доступа к модели. Проверьте настройки аккаунта Claude API." };
  }
  if (err instanceof Anthropic.RateLimitError) {
    return { code: "rate_limited", message: "Слишком много запросов к Claude API. Подождите минуту и попробуйте снова." };
  }
  if (err instanceof Anthropic.BadRequestError) {
    return { code: "bad_request", message: "Claude API отклонил запрос: " + err.message };
  }
  if (err instanceof Anthropic.APIConnectionError) {
    return { code: "connection", message: "Нет связи с Claude API. Проверьте интернет на сервере." };
  }
  if (err instanceof Anthropic.APIError) {
    return { code: "api_error", message: "Ошибка Claude API (" + (err.status || "?") + "). Попробуйте ещё раз." };
  }
  if (err && /api[_ ]?key|credentials|authentication/i.test(String(err.message))) {
    return { code: "no_key", message: "Не задан ключ Claude API. Создайте файл .env с ANTHROPIC_API_KEY=... и перезапустите сервер." };
  }
  return { code: "internal", message: "Внутренняя ошибка сервера." };
}

/* ---------- /api/chat: потоковый ответ в формате NDJSON ---------- */
async function handleChat(req, res) {
  const ip = req.socket.remoteAddress || "unknown";
  if (rateLimited(ip)) {
    return sendJson(res, 429, { error: "Слишком много запросов. Попробуйте через несколько минут." });
  }

  let payload;
  try {
    const raw = await readBody(req);
    payload = validateChat(JSON.parse(raw || "{}"));
  } catch (err) {
    const status = err.status || 400;
    return sendJson(res, status, { error: err instanceof SyntaxError ? "Неверный JSON" : err.message });
  }

  res.writeHead(200, {
    "Content-Type": "application/x-ndjson; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Accel-Buffering": "no"
  });
  const write = (obj) => {
    if (!res.writableEnded) res.write(JSON.stringify(obj) + "\n");
  };

  let stream;
  let closed = false;
  res.on("close", () => {
    closed = true;
    if (stream) stream.abort();
  });

  try {
    stream = getClient().beta.messages.stream({
      model: MODEL,
      max_tokens: 16000,
      // Мышление у модели адаптивное; effort «medium» — баланс скорости и глубины для чата.
      output_config: { effort: "medium" },
      // Если модель отклонит запрос по политике безопасности, API сам продолжит на резервной модели.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: [{ type: "text", text: payload.system, cache_control: { type: "ephemeral" } }],
      messages: payload.messages
    });

    stream.on("text", (delta) => write({ type: "text", text: delta }));
    const final = await stream.finalMessage();

    if (final.stop_reason === "refusal") {
      write({ type: "error", code: "refusal", message: "Наставник не может ответить на этот запрос. Переформулируйте вопрос." });
    } else {
      write({ type: "done", stopReason: final.stop_reason, truncated: final.stop_reason === "max_tokens" });
    }
  } catch (err) {
    if (closed || (err && err.name === "APIUserAbortError")) return;
    const info = describeApiError(err);
    console.error("[chat]", info.code, err && err.message);
    write({ type: "error", code: info.code, message: info.message });
  } finally {
    if (!res.writableEnded) res.end();
  }
}

/* ---------- статика ---------- */
function serveStatic(req, res) {
  let urlPath;
  try {
    urlPath = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
  } catch {
    res.writeHead(400);
    return res.end("Bad request");
  }
  if (urlPath === "/") urlPath = "/index.html";
  const filePath = path.normalize(path.join(PUBLIC_DIR, urlPath));
  if (!filePath.startsWith(PUBLIC_DIR + path.sep)) {
    res.writeHead(403);
    return res.end("Forbidden");
  }
  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404, { "Content-Type": MIME[".txt"] });
      return res.end("Не найдено");
    }
    res.writeHead(200, {
      "Content-Type": MIME[path.extname(filePath).toLowerCase()] || "application/octet-stream",
      "Cache-Control": "no-cache",
      "X-Content-Type-Options": "nosniff"
    });
    fs.createReadStream(filePath).pipe(res);
  });
}

function createServer() {
  return http.createServer((req, res) => {
    const url = (req.url || "/").split("?")[0];
    if (url === "/api/health" && req.method === "GET") {
      return sendJson(res, 200, { ok: true, ai: true, model: MODEL });
    }
    if (url === "/api/chat") {
      if (req.method !== "POST") return sendJson(res, 405, { error: "Только POST" });
      return handleChat(req, res);
    }
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(405);
      return res.end();
    }
    return serveStatic(req, res);
  });
}

if (require.main === module) {
  createServer().listen(PORT, () => {
    const keyNote = process.env.ANTHROPIC_API_KEY ? "ключ Claude API найден" : "ключ Claude API не задан — ИИ-наставник покажет подсказку";
    console.log(`Үй Академия: http://localhost:${PORT}  (${keyNote}, модель ${MODEL})`);
  });
}

module.exports = { createServer, validateChat };
