#!/usr/bin/env bash
# Проверка серверной схемы на чистом PostgreSQL 16, без Supabase:
#   заглушки auth/storage/vault → миграции → права → поведение (RLS, ограничения, хранилище) → синхронизация.
# Запуск из папки realty:  PGURL=postgres://postgres@127.0.0.1:5432/postgres supabase/tests/run.sh
# PGURL — сервер с правами суперпользователя; база realty_check на нём пересоздаётся.
# pgvector не нужен: тип vector(1024) заменяется на real[], оператор <=> — заглушка из stubs.sql.
set -euo pipefail
cd "$(dirname "$0")/../.."
ADMIN=${PGURL:?укажите PGURL}
DB=realty_check
URL="${ADMIN%/*}/$DB"
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

psql "$ADMIN" -v ON_ERROR_STOP=1 -q -c "drop database if exists $DB" -c "create database $DB"
sed -e 's/extensions\.vector(1024)/real[]/g' -e '/using hnsw/d' -e '/create extension if not exists vector/d' \
  supabase/migrations/20261203000001_schema.sql > "$TMP/schema.sql"
psql "$URL" -v ON_ERROR_STOP=1 -q -f supabase/tests/stubs.sql -f "$TMP/schema.sql" \
  -f supabase/migrations/20261203000002_cron.sql -f supabase/tests/grants.sql > "$TMP/apply.log" 2>&1 || { cat "$TMP/apply.log"; exit 1; }
echo "✓ миграции применены"

psql "$URL" -v ON_ERROR_STOP=1 -f supabase/tests/behaviour.sql > "$TMP/behaviour.out" 2>&1 || { cat "$TMP/behaviour.out"; exit 1; }
sed -e 's/^psql:[^:]*:[0-9]*: //' "$TMP/behaviour.out" > "$TMP/behaviour.txt"
if grep -q 'FAIL' "$TMP/behaviour.txt"; then
  grep 'FAIL' "$TMP/behaviour.txt"
  echo "✗ нарушены правила доступа или ограничения"
  exit 1
fi
if ! diff -u supabase/tests/behaviour.expected "$TMP/behaviour.txt"; then
  echo "✗ вывод проверки поведения отличается от supabase/tests/behaviour.expected"
  echo "  если изменение задумано — обновите файл: cp вывод в behaviour.expected и объясните в описании изменений"
  exit 1
fi
echo "✓ поведение совпадает с ожидаемым ($(grep -c '^NOTICE:  OK' "$TMP/behaviour.txt") проверок OK)"

PGURL="$URL" npx tsx supabase/tests/sync-roundtrip.ts
