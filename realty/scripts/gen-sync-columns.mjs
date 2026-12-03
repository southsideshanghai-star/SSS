// Генерирует src/services/syncColumns.ts из SQL-миграции: какие колонки есть у каждой таблицы.
// Запуск: node scripts/gen-sync-columns.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sql = fs.readFileSync(path.join(root, 'supabase/migrations/20261203000001_schema.sql'), 'utf8');
const SKIP = new Set(['primary', 'foreign', 'check', 'constraint', 'unique']);
const out = {};
for (const m of sql.matchAll(/create table public\.(\w+) \(([\s\S]*?)\n\);/g)) {
  const cols = [];
  for (const line of m[2].split('\n')) {
    const w = line.trim().split(/\s+/)[0];
    if (!w || w.startsWith('--') || SKIP.has(w)) continue;
    if (/generated always/.test(line)) continue; // вычисляемые колонки не отправляются
    cols.push(w);
  }
  out[m[1]] = cols;
}
const body = Object.entries(out)
  .map(([t, cols]) => `  ${t}: [${cols.map((c) => `'${c}'`).join(', ')}],`)
  .join('\n');
fs.writeFileSync(
  path.join(root, 'src/services/syncColumns.ts'),
  `// Сгенерировано scripts/gen-sync-columns.mjs из supabase/migrations — не редактировать вручную.\nexport const COLUMNS: Record<string, readonly string[]> = {\n${body}\n};\n`,
);
console.log('таблиц:', Object.keys(out).length);
