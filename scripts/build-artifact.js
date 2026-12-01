/*
 * Собирает версию для публикации как Artifact на claude.ai:
 *   dist/artifact/index.html — содержимое страницы без <html>/<head>/<body> (их добавляет claude.ai),
 *                             стили встроены в <style>;
 *   dist/artifact/js/*.js     — скрипты приложения.
 * В этой версии ИИ-наставник работает через аккаунт Claude зрителя (capability `sample`).
 */
"use strict";
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const pub = path.join(root, "public");
const out = path.join(root, "dist", "artifact");

const html = fs.readFileSync(path.join(pub, "index.html"), "utf8");
const css = fs.readFileSync(path.join(pub, "css", "styles.css"), "utf8");

const head = (html.match(/<head>([\s\S]*?)<\/head>/i) || [])[1];
const body = (html.match(/<body>([\s\S]*?)<\/body>/i) || [])[1];
if (!head || !body) throw new Error("Не удалось разобрать public/index.html");

const keep = head
  .split("\n")
  .map((l) => l.trim())
  .filter((l) => l && !/charset=|name="viewport"|href="css\/styles\.css"/.test(l));
const title = keep.filter((l) => l.startsWith("<title"));
const rest = keep.filter((l) => !l.startsWith("<title"));

const page = [...title, ...rest, "<style>", css.trim(), "</style>", body.trim(), ""].join("\n");

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(out, "js"), { recursive: true });
fs.writeFileSync(path.join(out, "index.html"), page);
for (const f of fs.readdirSync(path.join(pub, "js"))) {
  fs.copyFileSync(path.join(pub, "js", f), path.join(out, "js", f));
}
console.log("Готово: " + path.relative(root, out));
