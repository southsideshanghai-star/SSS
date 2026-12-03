-- Заглушки окружения Supabase для локальной проверки миграций
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth; create schema storage; create schema extensions; create schema vault;
create table auth.users (id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets(id), name text, owner uuid);
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
-- pgvector недоступен локально: тип и оператор-заглушки
create function extensions.cos_dist(a real[], b real[]) returns float8 language sql immutable as $$ select 0.5::float8 $$;
create operator extensions.<=> (leftarg = real[], rightarg = real[], function = extensions.cos_dist);
grant usage on schema public, auth, storage, extensions to authenticated, anon, service_role;
grant execute on all functions in schema auth to authenticated, anon;
