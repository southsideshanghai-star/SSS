// Встраивает Leaflet (JS и CSS) в модуль, чтобы карта работала без CDN.
// Запуск: node scripts/build-leaflet-assets.mjs (выполняется в postinstall).
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const dir = require.resolve('leaflet/dist/leaflet.js').replace(/leaflet\.js$/, '');
const js = readFileSync(dir + 'leaflet.js', 'utf8');
const css = readFileSync(dir + 'leaflet.css', 'utf8');
const out = `// Сгенерировано scripts/build-leaflet-assets.mjs из leaflet@1.9.4 (BSD-2-Clause). Не редактировать.\nexport const LEAFLET_JS: string = ${JSON.stringify(js)};\nexport const LEAFLET_CSS: string = ${JSON.stringify(css)};\n`;
writeFileSync(new URL('../src/components/map/leafletAssets.ts', import.meta.url), out);
console.log('leafletAssets.ts:', (out.length / 1024).toFixed(0), 'KB');
