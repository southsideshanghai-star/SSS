-- Ассистент агента недвижимости: схема данных, права доступа (RLS), закрытое хранилище,
-- поиск с источниками. Колонки повторяют поля приложения в snake_case (clientId → client_id),
-- поэтому синхронизация с телефоном не требует ручного сопоставления полей.
--
-- Права:
--   • каждая запись принадлежит агенту (owner_id = auth.uid());
--   • руководитель агентства (profiles.role = 'manager') может читать CRM своих агентов,
--     но НЕ видит голосовые заметки, записи звонков и документы сделок;
--   • писать может только владелец записи;
--   • файлы лежат в закрытых бакетах, путь начинается с owner_id.

create extension if not exists vector with schema extensions;

-- ── Справочники (общие для всех, правит администратор) ─────────────────

create table public.cities (
  id text primary key,
  name text not null,
  tz text not null default 'Asia/Bishkek',
  utc_offset_minutes int not null default 360,
  center_lat double precision not null,
  center_lng double precision not null,
  enabled boolean not null default false
);

create table public.districts (
  id text primary key,
  city_id text not null references public.cities (id),
  name text not null,
  kind text not null check (kind in ('район', 'мкр', 'жилмассив', 'часть города')),
  aliases text[] not null default '{}',
  center_lat double precision not null,
  center_lng double precision not null
);

create table public.landmarks (
  id text primary key,
  city_id text not null references public.cities (id),
  name text not null,
  aliases text[] not null default '{}',
  district_id text references public.districts (id),
  center_lat double precision not null,
  center_lng double precision not null
);

create table public.fx_rates (
  date date primary key,
  usd_kgs numeric(12, 4) not null check (usd_kgs > 0),
  source text not null default 'НБКР',
  fetched_at timestamptz not null default now()
);

-- ── Агентство и профиль агента ────────────────────────────────────────

create table public.agencies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  agency_id uuid references public.agencies (id) on delete set null,
  role text not null default 'agent' check (role in ('agent', 'manager')),
  agent_name text,
  agent_gender text check (agent_gender in ('f', 'm')),
  agent_phone text,
  city_id text not null default 'bishkek',
  watermark text,
  report_time time not null default '09:00',
  default_currency text not null default 'USD' check (default_currency in ('USD', 'KGS')),
  created_at timestamptz not null default now()
);

-- Профиль создаётся при регистрации пользователя.
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id) values (new.id) on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Может ли текущий пользователь читать записи агента row_owner.
create function public.can_read(row_owner uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select row_owner = auth.uid()
      or exists (
        select 1
        from public.profiles me
        join public.profiles o on o.agency_id = me.agency_id
        where me.id = auth.uid()
          and me.role = 'manager'
          and me.agency_id is not null
          and o.id = row_owner
      )
$$;

-- ── Данные агента ─────────────────────────────────────────────────────
-- id — строковый идентификатор из приложения; первичный ключ (owner_id, id),
-- внешние ключи составные — запись не может сослаться на чужого клиента или объект.

create table public.clients (
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  name text not null,
  phones text[] not null default '{}',
  whatsapp text,
  telegram text,
  roles text[] not null default '{}',
  gender text check (gender in ('f', 'm')),
  language text check (language in ('ru', 'ky')),
  source text,
  notes text,
  next_step jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  is_demo boolean not null default false,
  primary key (owner_id, id)
);

create table public.developers (
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  name text not null,
  phones text[] not null default '{}',
  website text,
  address text,
  notes jsonb not null default '[]', -- [{value, source: developer|verified|agent_note, sourceTitle, updatedAt}]
  is_demo boolean not null default false,
  primary key (owner_id, id)
);

create table public.complexes (
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  developer_id text not null,
  name text not null,
  city_id text not null default 'bishkek',
  district_id text,
  address text,
  location jsonb,
  declared_stage jsonb,
  actual_stage jsonb,
  declared_completion jsonb,
  documents jsonb not null default '[]',
  is_demo boolean not null default false,
  primary key (owner_id, id),
  foreign key (owner_id, developer_id) references public.developers (owner_id, id) on delete cascade
);

create table public.properties (
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  deal_type text not null check (deal_type in ('sale', 'rent')),
  property_type text not null check (property_type in ('квартира', 'дом', 'участок', 'коммерция', 'комната')),
  city_id text not null default 'bishkek',
  district_id text,
  microdistrict text,
  address text,
  landmark text,
  location jsonb, -- {lat, lng}
  location_precision text check (location_precision in ('exact', 'approximate')),
  lat double precision generated always as ((location ->> 'lat')::double precision) stored,
  lng double precision generated always as ((location ->> 'lng')::double precision) stored,
  rooms int,
  area_total numeric,
  area_kitchen numeric,
  floor int,
  floors_total int,
  series text,
  complex_id text,
  condition text,
  price numeric,
  currency text check (currency in ('USD', 'KGS')),
  owner_client_id text,
  access_contact text,
  status text not null default 'в работе' check (status in ('черновик', 'в работе', 'задаток', 'продан', 'сдан', 'снят')),
  agent_comment text, -- личный комментарий агента, клиенту не показывается
  client_text text,   -- текст для клиента
  photos jsonb not null default '[]',    -- оригинал не меняется, правки — отдельной копией
  documents jsonb not null default '[]',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  is_demo boolean not null default false,
  primary key (owner_id, id),
  check (price is null or currency is not null),
  foreign key (owner_id, complex_id) references public.complexes (owner_id, id) on delete set null (complex_id),
  foreign key (owner_id, owner_client_id) references public.clients (owner_id, id) on delete set null (owner_client_id)
);

create table public.client_requests (
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  client_id text not null,
  kind text not null check (kind in ('buy', 'sell', 'rent', 'rent_out')),
  property_types text[] not null default '{}',
  rooms int[] not null default '{}',
  budget_min numeric,
  budget_max numeric,
  currency text not null default 'USD' check (currency in ('USD', 'KGS')),
  district_ids text[] not null default '{}',
  property_id text,
  notes text,
  status text not null default 'active' check (status in ('active', 'paused', 'closed')),
  updated_at timestamptz not null default now(),
  is_demo boolean not null default false,
  primary key (owner_id, id),
  foreign key (owner_id, client_id) references public.clients (owner_id, id) on delete cascade,
  foreign key (owner_id, property_id) references public.properties (owner_id, id) on delete set null (property_id)
);

create table public.property_links (
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  client_id text not null,
  property_id text not null,
  relation text not null check (relation in ('owner', 'interested', 'shown', 'offered', 'rejected')),
  created_at timestamptz not null default now(),
  is_demo boolean not null default false,
  primary key (owner_id, id),
  foreign key (owner_id, client_id) references public.clients (owner_id, id) on delete cascade,
  foreign key (owner_id, property_id) references public.properties (owner_id, id) on delete cascade
);

create table public.listings (
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  property_id text not null,
  platform text not null check (platform in ('house_kg', 'lalafo', 'instagram', 'other')),
  url text,
  external_id text,
  title text,
  price numeric,
  currency text check (currency in ('USD', 'KGS')),
  status text not null default 'active' check (status in ('active', 'removed', 'paused')),
  published_at date,
  counter_mode text not null default 'cumulative' check (counter_mode in ('cumulative', 'daily')),
  created_at timestamptz not null default now(),
  is_demo boolean not null default false,
  primary key (owner_id, id),
  foreign key (owner_id, property_id) references public.properties (owner_id, id) on delete cascade
);

-- Замер публикации. Нет строки за день — «нет замера»; status = 'removed' — объявление снято;
-- views = 0 — настоящий ноль. Эти три случая не смешиваются.
create table public.listing_snapshots (
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  listing_id text not null,
  date date not null, -- дата по Бишкеку
  taken_at timestamptz not null default now(),
  source text not null check (source in ('import_csv', 'screenshot', 'manual', 'connector')),
  status text not null default 'ok' check (status in ('ok', 'removed')),
  views int check (views >= 0),
  favorites int check (favorites >= 0),
  contacts int check (contacts >= 0),
  messages int check (messages >= 0),
  confirmed_at timestamptz, -- агент подтвердил распознанные цифры
  raw text,
  is_demo boolean not null default false,
  primary key (owner_id, id),
  foreign key (owner_id, listing_id) references public.listings (owner_id, id) on delete cascade
);
create index listing_snapshots_listing_date on public.listing_snapshots (owner_id, listing_id, date);

create table public.market_listings (
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  platform text not null,
  url text,
  city_id text not null default 'bishkek',
  district_id text,
  complex_name text,
  series text,
  deal_type text not null check (deal_type in ('sale', 'rent')),
  property_type text not null,
  rooms int,
  area_total numeric,
  floor int,
  floors_total int,
  condition text,
  price numeric not null,
  currency text not null check (currency in ('USD', 'KGS')),
  published_at date,
  seen_at date not null,
  location jsonb,
  is_demo boolean not null default false,
  primary key (owner_id, id)
);

create table public.closed_deals (
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  property_id text,
  district_id text,
  complex_name text,
  series text,
  rooms int,
  area_total numeric,
  condition text,
  price numeric not null,
  currency text not null check (currency in ('USD', 'KGS')),
  closed_at date not null,
  verified boolean not null default false,
  is_demo boolean not null default false,
  primary key (owner_id, id)
);

create table public.showings (
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  client_id text not null,
  property_id text not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  meeting_point text,
  access_contact text,
  status text not null default 'planned' check (status in ('planned', 'done', 'canceled')),
  outcome text check (outcome in ('liked', 'rejected', 'thinking')),
  outcome_reason text,
  confirmation_sent_at timestamptz, -- ставится только после подтверждения агентом
  created_at timestamptz not null default now(),
  is_demo boolean not null default false,
  primary key (owner_id, id),
  check (ends_at > starts_at),
  foreign key (owner_id, client_id) references public.clients (owner_id, id) on delete cascade,
  foreign key (owner_id, property_id) references public.properties (owner_id, id) on delete cascade
);
create index showings_owner_time on public.showings (owner_id, starts_at);

create table public.deals (
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  property_id text not null,
  buyer_client_id text,
  seller_client_id text,
  stage text not null default 'подготовка' check (stage in ('подготовка', 'задаток', 'сделка назначена', 'закрыта', 'сорвалась')),
  deal_date date,
  amount numeric,
  currency text check (currency in ('USD', 'KGS')),
  is_demo boolean not null default false,
  primary key (owner_id, id),
  foreign key (owner_id, property_id) references public.properties (owner_id, id) on delete cascade,
  foreign key (owner_id, buyer_client_id) references public.clients (owner_id, id) on delete set null (buyer_client_id),
  foreign key (owner_id, seller_client_id) references public.clients (owner_id, id) on delete set null (seller_client_id)
);

create table public.deal_documents (
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  deal_id text not null,
  title text not null,
  status text not null default 'need_request' check (status in ('need_request', 'received', 'needs_check', 'verified')),
  issued_at date,
  received_at date,
  file_uri text,     -- путь на устройстве
  remote_path text,  -- путь в закрытом бакете documents: <owner_id>/...
  verified_by text,
  verified_at timestamptz,
  extracted jsonb,   -- распознанные поля: значение, уверенность, сомнительные символы, сверено ли
  legal_basis jsonb, -- {title, url}: официальное основание обязательности/срока
  valid_days int,
  recheck_by date,
  is_demo boolean not null default false,
  primary key (owner_id, id),
  foreign key (owner_id, deal_id) references public.deals (owner_id, id) on delete cascade,
  -- срок действия указывается только при наличии официального основания
  constraint valid_days_need_basis check (valid_days is null or legal_basis is not null),
  -- «Проверено агентом» — только с именем человека и временем отметки
  constraint verified_by_human check (status <> 'verified' or (verified_by is not null and verified_at is not null))
);

create table public.voice_notes (
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  kind text not null check (kind in ('dictation', 'voice_message', 'call_recording')),
  transcript text not null, -- исходная расшифровка, не меняется
  summary text,
  audio_uri text,
  audio_path text, -- путь в закрытом бакете call-recordings
  consent_confirmed boolean,
  parsed jsonb,
  created_at timestamptz not null default now(),
  is_demo boolean not null default false,
  primary key (owner_id, id),
  -- чужие голосовые и записи звонков — только с подтверждённым правом на использование
  constraint consent_required check (kind = 'dictation' or consent_confirmed is true)
);

create function public.keep_raw_transcript() returns trigger
language plpgsql as $$
begin
  if new.transcript is distinct from old.transcript then
    raise exception 'Исходная расшифровка не меняется: правки сохраняются в разборе (parsed)';
  end if;
  return new;
end $$;
create trigger voice_notes_keep_transcript before update on public.voice_notes
  for each row execute function public.keep_raw_transcript();

create table public.interactions (
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  kind text not null check (kind in ('note', 'call', 'message', 'showing', 'feedback', 'voice', 'system')),
  text text not null,
  client_id text,
  property_id text,
  showing_id text,
  sentiment text check (sentiment in ('liked', 'disliked', 'mixed')),
  source_note_id text,
  at timestamptz not null default now(),
  is_demo boolean not null default false,
  primary key (owner_id, id),
  foreign key (owner_id, client_id) references public.clients (owner_id, id) on delete set null (client_id),
  foreign key (owner_id, property_id) references public.properties (owner_id, id) on delete set null (property_id),
  foreign key (owner_id, showing_id) references public.showings (owner_id, id) on delete set null (showing_id),
  foreign key (owner_id, source_note_id) references public.voice_notes (owner_id, id) on delete set null (source_note_id)
);
create index interactions_client on public.interactions (owner_id, client_id, at desc);

create table public.tasks (
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  title text not null,
  kind text not null default 'other' check (kind in ('call', 'send', 'meet', 'document', 'followup', 'other')),
  -- срок: {kind:'exact', at} | {kind:'window', start, end} | {kind:'date', date} | {kind:'none'}
  due jsonb not null default '{"kind":"none"}',
  status text not null default 'open' check (status in ('open', 'done', 'canceled', 'suggested', 'dismissed')),
  -- agent_promise — обещание агента; assistant_suggestion — предложение, которое агент должен принять
  origin text not null default 'manual' check (origin in ('agent_promise', 'assistant_suggestion', 'manual', 'system')),
  client_id text,
  property_id text,
  showing_id text,
  deal_id text,
  source_note_id text,
  reason text,
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  is_demo boolean not null default false,
  primary key (owner_id, id),
  check (due ->> 'kind' in ('exact', 'window', 'date', 'none')),
  foreign key (owner_id, client_id) references public.clients (owner_id, id) on delete set null (client_id),
  foreign key (owner_id, property_id) references public.properties (owner_id, id) on delete set null (property_id),
  foreign key (owner_id, showing_id) references public.showings (owner_id, id) on delete set null (showing_id),
  foreign key (owner_id, deal_id) references public.deals (owner_id, id) on delete set null (deal_id)
);
create index tasks_open on public.tasks (owner_id, status);

create table public.message_drafts (
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  channel text not null check (channel in ('whatsapp', 'telegram', 'house_kg', 'lalafo', 'instagram')),
  text text not null,
  client_id text,
  property_id text,
  created_at timestamptz not null default now(),
  sent_at timestamptz, -- отметка ставится только после подтверждения агентом
  primary key (owner_id, id)
);

-- Способ получения статистики по площадке. Ключи и пароли кабинетов здесь НЕ хранятся:
-- они лежат в секретах Edge Functions или в Vault.
create table public.platform_connections (
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  platform text not null check (platform in ('house_kg', 'lalafo', 'instagram', 'other')),
  method text not null default 'import' check (method in ('import', 'cabinet_export', 'api')),
  vault_secret_name text, -- имя секрета в Vault, если владелец дал доступ к кабинету/API
  note text,
  updated_at timestamptz not null default now(),
  primary key (owner_id, platform)
);

-- ── Поиск по своей базе с источниками ──────────────────────────────────
-- Фрагменты собираются триггерами из заметок, расшифровок, документов и карточек.
-- Полнотекстовый поиск работает сразу; векторы (pgvector) заполняет функция search,
-- если на сервере задан ключ сервиса эмбеддингов.

create table public.search_chunks (
  owner_id uuid not null references auth.users (id) on delete cascade,
  source_table text not null,
  source_id text not null,
  client_id text,
  property_id text,
  deal_id text,
  title text,
  content text not null,
  at timestamptz,
  fts tsvector generated always as (to_tsvector('russian', coalesce(title, '') || ' ' || content)) stored,
  embedding extensions.vector(1024),
  embedded_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (owner_id, source_table, source_id)
);
create index search_chunks_fts on public.search_chunks using gin (fts);
create index search_chunks_embedding on public.search_chunks using hnsw (embedding extensions.vector_cosine_ops);

create function public.upsert_chunk(
  p_owner uuid, p_table text, p_id text, p_client text, p_property text, p_deal text,
  p_title text, p_content text, p_at timestamptz
) returns void
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(btrim(p_content), '') = '' then
    delete from public.search_chunks where owner_id = p_owner and source_table = p_table and source_id = p_id;
    return;
  end if;
  insert into public.search_chunks as c (owner_id, source_table, source_id, client_id, property_id, deal_id, title, content, at, updated_at)
  values (p_owner, p_table, p_id, p_client, p_property, p_deal, p_title, p_content, p_at, now())
  on conflict (owner_id, source_table, source_id) do update
    set client_id = excluded.client_id, property_id = excluded.property_id, deal_id = excluded.deal_id,
        title = excluded.title, at = excluded.at, updated_at = now(),
        embedding = case when c.content = excluded.content then c.embedding end,
        embedded_at = case when c.content = excluded.content then c.embedded_at end,
        content = excluded.content;
end $$;

create function public.chunk_sync() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    delete from public.search_chunks where owner_id = old.owner_id and source_table = tg_table_name and source_id = old.id;
    return old;
  end if;
  case tg_table_name
    when 'interactions' then
      perform public.upsert_chunk(new.owner_id, tg_table_name, new.id, new.client_id, new.property_id, null,
        new.kind, new.text, new.at);
    when 'voice_notes' then
      perform public.upsert_chunk(new.owner_id, tg_table_name, new.id, null, null, null,
        'Расшифровка', concat_ws(E'\n', new.transcript, new.summary), new.created_at);
    when 'properties' then
      perform public.upsert_chunk(new.owner_id, tg_table_name, new.id, new.owner_client_id, new.id, null,
        concat_ws(', ', new.address, new.landmark), concat_ws(E'\n', new.address, new.landmark, new.agent_comment, new.client_text), new.updated_at);
    when 'clients' then
      perform public.upsert_chunk(new.owner_id, tg_table_name, new.id, new.id, null, null,
        new.name, concat_ws(E'\n', new.name, new.notes, new.next_step ->> 'text'), new.updated_at);
    when 'deal_documents' then
      perform public.upsert_chunk(new.owner_id, tg_table_name, new.id, null, null, new.deal_id,
        new.title,
        concat_ws(E'\n', new.title, (select string_agg((f ->> 'label') || ': ' || (f ->> 'value'), E'\n') from jsonb_array_elements(coalesce(new.extracted, '[]')) f)),
        coalesce(new.verified_at, now()));
    else
      null;
  end case;
  return new;
end $$;

create trigger interactions_chunk after insert or update or delete on public.interactions for each row execute function public.chunk_sync();
create trigger voice_notes_chunk after insert or update or delete on public.voice_notes for each row execute function public.chunk_sync();
create trigger properties_chunk after insert or update or delete on public.properties for each row execute function public.chunk_sync();
create trigger clients_chunk after insert or update or delete on public.clients for each row execute function public.chunk_sync();
create trigger deal_documents_chunk after insert or update or delete on public.deal_documents for each row execute function public.chunk_sync();

-- Полнотекстовый поиск: слова вопроса объединяются через ИЛИ, чем больше совпало — тем выше.
-- security invoker: работает от имени пользователя, RLS отдаёт только его фрагменты.
create function public.search_chunks_text(query_text text, match_count int default 12)
returns table (source_table text, source_id text, client_id text, property_id text, deal_id text,
               title text, content text, at timestamptz, rank real)
language sql stable security invoker set search_path = public as $$
  with q as (
    select to_tsquery('simple', coalesce(
      (select string_agg(quote_literal(lexeme), ' | ') from unnest(to_tsvector('russian', query_text))),
      quote_literal('∅'))) as tsq
  )
  select c.source_table, c.source_id, c.client_id, c.property_id, c.deal_id, c.title, c.content, c.at,
         ts_rank_cd(c.fts, q.tsq) as rank
  from public.search_chunks c, q
  where c.fts @@ q.tsq
  order by rank desc, c.at desc nulls last
  limit match_count
$$;

create function public.match_search_chunks(query_embedding extensions.vector(1024), match_count int default 12)
returns table (source_table text, source_id text, client_id text, property_id text, deal_id text,
               title text, content text, at timestamptz, similarity double precision)
language sql stable security invoker set search_path = public, extensions as $$
  select c.source_table, c.source_id, c.client_id, c.property_id, c.deal_id, c.title, c.content, c.at,
         1 - (c.embedding <=> query_embedding) as similarity
  from public.search_chunks c
  where c.embedding is not null
  order by c.embedding <=> query_embedding
  limit match_count
$$;

-- Приросты по дням для отчёта и аналитики на сервере: прирост считается между соседними
-- удачными замерами накопительного счётчика; первый замер — начальное значение (delta = null).
create view public.listing_daily_deltas with (security_invoker = true) as
select s.owner_id, s.listing_id, l.platform, s.date, s.source, s.status, s.views,
       case when l.counter_mode = 'daily' then s.views
            else s.views - lag(s.views) over w end as views_delta,
       case when l.counter_mode = 'daily' then s.contacts
            else s.contacts - lag(s.contacts) over w end as contacts_delta,
       s.date - lag(s.date) over w as days_since_prev
from public.listing_snapshots s
join public.listings l on l.owner_id = s.owner_id and l.id = s.listing_id
where s.status = 'ok'
window w as (partition by s.owner_id, s.listing_id order by s.date, s.taken_at);

-- ── RLS ───────────────────────────────────────────────────────────────

alter table public.cities enable row level security;
alter table public.districts enable row level security;
alter table public.landmarks enable row level security;
alter table public.fx_rates enable row level security;
create policy "справочник читают все" on public.cities for select using (true);
create policy "справочник читают все" on public.districts for select using (true);
create policy "справочник читают все" on public.landmarks for select using (true);
create policy "курс читают все" on public.fx_rates for select using (true);
-- запись курса — только service role (функция fx-rate), политика на запись не нужна

alter table public.agencies enable row level security;
alter table public.profiles enable row level security;
create policy "свой профиль" on public.profiles for select using (id = auth.uid() or public.can_read(id));
create policy "правлю свой профиль" on public.profiles for update using (id = auth.uid())
  with check (id = auth.uid() and role = (select p.role from public.profiles p where p.id = auth.uid())
              and agency_id is not distinct from (select p.agency_id from public.profiles p where p.id = auth.uid()));
create policy "своё агентство" on public.agencies for select
  using (id = (select agency_id from public.profiles where id = auth.uid()));

-- CRM: читает владелец и руководитель агентства, пишет только владелец.
do $$
declare
  t text;
begin
  foreach t in array array[
    'clients', 'developers', 'complexes', 'properties', 'client_requests', 'property_links',
    'listings', 'listing_snapshots', 'market_listings', 'closed_deals', 'showings', 'deals',
    'interactions', 'tasks', 'message_drafts'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "чтение: владелец и руководитель" on public.%I for select to authenticated using (public.can_read(owner_id))', t);
    execute format('create policy "добавление: владелец" on public.%I for insert to authenticated with check (owner_id = auth.uid())', t);
    execute format('create policy "изменение: владелец" on public.%I for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid())', t);
    execute format('create policy "удаление: владелец" on public.%I for delete to authenticated using (owner_id = auth.uid())', t);
  end loop;
  -- Личное: голосовые, записи звонков, документы сделок, поиск по ним, доступы к площадкам — только владелец.
  foreach t in array array['voice_notes', 'deal_documents', 'platform_connections', 'search_chunks'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "только владелец" on public.%I for all to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid())', t);
  end loop;
end $$;

-- ── Закрытое хранилище файлов ─────────────────────────────────────────
-- Путь файла: <owner_id>/<...>. Публичных ссылок нет, только временные подписанные.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('documents', 'documents', false, 20971520, array['image/jpeg', 'image/png', 'image/heic', 'image/webp', 'application/pdf']),
  ('call-recordings', 'call-recordings', false, 104857600, array['audio/mpeg', 'audio/mp4', 'audio/m4a', 'audio/x-m4a', 'audio/aac', 'audio/ogg', 'audio/wav', 'audio/webm', 'audio/amr', 'audio/3gpp']),
  ('photos', 'photos', false, 20971520, array['image/jpeg', 'image/png', 'image/heic', 'image/webp'])
on conflict (id) do nothing;

create policy "свои файлы: чтение" on storage.objects for select to authenticated
  using (bucket_id in ('documents', 'call-recordings', 'photos') and (storage.foldername(name))[1] = auth.uid()::text);
create policy "свои файлы: загрузка" on storage.objects for insert to authenticated
  with check (bucket_id in ('documents', 'call-recordings', 'photos') and (storage.foldername(name))[1] = auth.uid()::text);
create policy "свои файлы: замена" on storage.objects for update to authenticated
  using (bucket_id in ('documents', 'call-recordings', 'photos') and (storage.foldername(name))[1] = auth.uid()::text);
create policy "свои файлы: удаление" on storage.objects for delete to authenticated
  using (bucket_id in ('documents', 'call-recordings', 'photos') and (storage.foldername(name))[1] = auth.uid()::text);
