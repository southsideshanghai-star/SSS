// Проверка совместимости синхронизации со схемой: демо-данные (как будто реальные) →
// строки таблиц → вставка в PostgreSQL от имени агента (RLS) → чтение → обратно в записи.
// Запуск (нужен PostgreSQL с применёнными миграциями и заглушками из stubs.sql):
//   PGURL=postgres://postgres@127.0.0.1:5499/realty npx tsx supabase/tests/sync-roundtrip.ts
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { buildSampleData } from '../../tests/fixtures/sample';
import { fromRow, planPush, SYNC_TABLES } from '../../src/domain/sync';
import { COLUMNS } from '../../src/services/syncColumns';

const PGURL = process.env.PGURL ?? 'postgres://postgres@127.0.0.1:5499/realty';
const UID = '00000000-0000-0000-0000-0000000000aa';
const psql = (sql: string) => execFileSync('psql', [PGURL, '-v', 'ON_ERROR_STOP=1', '-qAt'], { input: sql, encoding: 'utf8' });

const demo = buildSampleData(new Date('2026-12-03T06:00:00Z'));
const real = Object.fromEntries(Object.entries(demo).map(([k, v]) => [k, Array.isArray(v) ? v.map((r) => ({ ...r, isDemo: false })) : v])) as typeof demo;
real.properties[0].photos = [{
  id: 'photo-1',
  originalUri: `supabase-photo://${UID}/${real.properties[0].id}/photo-1/original/p.jpg`,
  editedUri: `supabase-photo://${UID}/${real.properties[0].id}/photo-1/edited/p.jpg`,
  edits: { rotate: 90, brightness: 1, contrast: 1, sharpen: 0 },
  isCover: true,
}];
const plan = planPush(real, UID, COLUMNS);
assert.equal(plan.skipped.length, 0, JSON.stringify(plan.skipped));

const q = (s: string) => `'${s.replace(/'/g, "''")}'`;
let sql = `delete from auth.users where id = '${UID}';\ninsert into auth.users values ('${UID}', 'sync@test');\nset role authenticated;\nselect set_config('request.jwt.claim.sub', '${UID}', false);\n`;
for (const t of plan.rows) {
  if (!t.rows.length) continue;
  const cols = ['owner_id', ...COLUMNS[t.table].filter((c) => c !== 'owner_id')];
  sql += `insert into public.${t.table} (${cols.join(', ')}) select ${cols.join(', ')} from jsonb_populate_recordset(null::public.${t.table}, ${q(JSON.stringify(t.rows))}::jsonb);\n`;
}
psql(sql);
let total = 0;
for (const t of SYNC_TABLES) {
  const json = psql(`set role authenticated; select set_config('request.jwt.claim.sub', '${UID}', false); select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.${t.table} x;`).trim().split('\n').pop()!;
  const back = (JSON.parse(json) as Record<string, unknown>[]).map(fromRow);
  const orig = (real[t.key] as unknown as Record<string, unknown>[]).map((r) => JSON.parse(JSON.stringify({ ...r, isDemo: undefined })));
  assert.equal(back.length, orig.length, `${t.table}: количество`);
  for (const o of orig) {
    const b = back.find((x) => x.id === o.id)!;
    const norm = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v) ? new Date(v).toISOString() : v);
    for (const [k, v] of Object.entries(o)) assert.deepEqual(norm(b[k]), norm(v), `${t.table}.${o.id}.${k}`);
  }
  total += back.length;
}
console.log(`OK: ${total} записей в ${SYNC_TABLES.length} таблицах прошли туда и обратно без потерь`);
