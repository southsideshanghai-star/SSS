/* Проверка сервера без обращения к Claude API: node test/server.test.js */
"use strict";
const assert = require("node:assert/strict");

delete process.env.ANTHROPIC_API_KEY;
delete process.env.ANTHROPIC_AUTH_TOKEN;
const { createServer, validateChat } = require("../server.js");

(async () => {
  let checks = 0;
  const ok = (cond, msg) => { assert.ok(cond, msg); checks++; };

  // validateChat
  const v = validateChat({ mode: "mentor", messages: [{ role: "assistant", content: "x" }, { role: "user", content: " Привет " }] });
  ok(v.messages.length === 1 && v.messages[0].content === "Привет", "история начинается с user и обрезает пробелы");
  ok(v.system.includes("НАСТАВНИК"), "системный промпт режима");
  for (const bad of [
    {},
    { mode: "x", messages: [{ role: "user", content: "a" }] },
    { mode: "roleplay", scenarioId: "nope", messages: [{ role: "user", content: "a" }] },
    { mode: "mentor", messages: [] },
    { mode: "mentor", messages: [{ role: "system", content: "a" }] },
    { mode: "mentor", messages: [{ role: "user", content: "a".repeat(8001) }] },
    { mode: "mentor", messages: [{ role: "user", content: "a" }, { role: "assistant", content: "b" }] }
  ]) {
    assert.throws(() => validateChat(bad), (e) => e.status === 400);
    checks++;
  }

  const server = createServer();
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    let res = await fetch(base + "/api/health");
    ok(res.status === 200 && (await res.json()).ok === true, "health");

    res = await fetch(base + "/");
    const html = await res.text();
    ok(res.status === 200 && html.includes("Үй Академия"), "главная страница");

    res = await fetch(base + "/js/app.js");
    ok(res.status === 200 && res.headers.get("content-type").startsWith("text/javascript"), "статика js");

    res = await fetch(base + "/..%2fserver.js");
    ok(res.status === 403 || res.status === 404, "нет выхода за пределы public/");

    res = await fetch(base + "/api/chat", { method: "POST", body: "{bad" });
    ok(res.status === 400, "неверный JSON → 400");

    res = await fetch(base + "/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "mentor", messages: [{ role: "user", content: "Тест" }] })
    });
    ok(res.status === 200, "чат отвечает потоком");
    const lines = (await res.text()).trim().split("\n").map((l) => JSON.parse(l));
    const last = lines[lines.length - 1];
    ok(last.type === "error" && typeof last.message === "string", "без ключа приходит понятная ошибка: " + JSON.stringify(last));
  } finally {
    server.close();
  }
  console.log(`server: ${checks} проверок пройдено`);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
