// Сборка веб-версии для размещения по ссылке во встроенном окне (страница Claude, любой
// статический хостинг в подпапке): все пути относительные, маршруты — в общем бандле.
// Запуск: node scripts/build-artifact.mjs [папка]   (по умолчанию dist-artifact)
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.resolve(process.argv[2] ?? path.join(root, 'dist-artifact'));
fs.rmSync(out, { recursive: true, force: true });
execSync(`npx expo export --platform web --output-dir "${out}"`, { cwd: root, stdio: 'inherit', env: { ...process.env, ARTIFACT_BUILD: '1' } });

const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
const files = walk(out);
if (files.some((f) => /_expo\/static\/js\/web\/(?!entry|__common|__expo-metro-runtime)/.test(f.replace(/\\/g, '/')))) {
  console.warn('Внимание: найдены отдельные файлы маршрутов — подгрузка по абсолютным путям может не сработать.');
}
// картинки из пакетов (иконка «назад» и т.п.) встраиваются в бандл: внешние адреса не нужны
const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml' };
let inlined = 0;
for (const f of files.filter((x) => x.endsWith('.js'))) {
  const src = fs.readFileSync(f, 'utf8');
  const next = src.replace(/uri:"\/(assets\/[^"?]+\.(png|jpe?g|gif|webp|svg))(\?[^"]*)?"/g, (m, rel, ext) => {
    const file = path.join(out, rel);
    if (!fs.existsSync(file)) return m;
    inlined++;
    return `uri:"data:${MIME[ext]};base64,${fs.readFileSync(file).toString('base64')}"`;
  });
  if (next !== src) fs.writeFileSync(f, next);
}
console.log('встроено картинок:', inlined);
const indexPath = path.join(out, 'index.html');
let html = fs.readFileSync(indexPath, 'utf8');
// скрипты — в папку js/ (имена с «_» в начале некоторые хостинги резервируют)
fs.mkdirSync(path.join(out, 'js'), { recursive: true });
const scripts = [...html.matchAll(/<script src="\/([^"]+)"[^>]*><\/script>/g)].map((m) => {
  const to = `js/${path.basename(m[1])}`;
  fs.renameSync(path.join(out, m[1]), path.join(out, to));
  return to;
});
fs.rmSync(path.join(out, '_expo'), { recursive: true, force: true });
html = html.replace(/<script src="\/[^"]+"[^>]*><\/script>/g, '');
html = html.replace(/href="\/favicon\.ico"/, 'href="./favicon.ico"');
const boot = `<script>
(function(){
  var base = new URL('.', location.href).href;
  window.__ART_BASE__ = base;
  // приложение строит маршруты от корня: показываем экран «Сегодня», а не адрес файла страницы
  try { if (location.pathname !== '/') history.replaceState(null, '', '/' + location.hash); } catch (e) { window.__ART_NO_HISTORY__ = true; }
  ${JSON.stringify(scripts)}.forEach(function (src) { var s = document.createElement('script'); s.src = base + src; s.async = false; document.body.appendChild(s); });
})();
</script>`;
html = html.replace('</body>', `${boot}</body>`);
fs.writeFileSync(indexPath, html);
console.log('Готово:', out, '· скриптов:', scripts.length, '· файлов:', files.length);
