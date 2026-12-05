\set QUIET on
\pset format unaligned
\pset tuples_only on
insert into auth.users values ('00000000-0000-0000-0000-00000000000a', 'a@x'), ('00000000-0000-0000-0000-00000000000b', 'b@x'), ('00000000-0000-0000-0000-00000000000c', 'boss@x');
insert into public.agencies (id, name) values ('11111111-1111-1111-1111-111111111111', 'Агентство');
update public.profiles set agency_id = '11111111-1111-1111-1111-111111111111' where id in ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000c');
update public.profiles set role = 'manager' where id = '00000000-0000-0000-0000-00000000000c';
select 'профили созданы триггером: ' || count(*) from public.profiles;

-- агент A
set role authenticated; select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
insert into public.clients (id, name, phones) values ('c-aizhan', 'Айжан Токтосунова', '{"+996 555 010 101"}');
insert into public.properties (id, deal_type, property_type, address, location, location_precision, price, currency, agent_comment)
  values ('p1', 'sale', 'квартира', 'мкр Асанбай, д. 15', '{"lat":42.8175,"lng":74.626}', 'approximate', 82000, 'USD', 'Собственник готов к торгу? не знаю');
insert into public.interactions (id, kind, text, client_id, property_id) values ('i1', 'feedback', 'Понравилось, но кухня маленькая — 6 метров.', 'c-aizhan', 'p1');
insert into public.voice_notes (id, kind, transcript) values ('v1', 'dictation', 'С Айжан посмотрели двушку в Асанбае.');
insert into public.deals (id, property_id, deal_date) values ('d1', 'p1', '2026-12-15');
insert into public.deal_documents (id, deal_id, title, status) values ('doc1', 'd1', 'Справка об обременениях', 'needs_check');
select 'lat/lng из location: ' || lat || ', ' || lng from public.properties where id = 'p1';
select 'поиск «кухня» у A: ' || coalesce(string_agg(source_table || ':' || source_id, ',' order by source_table, source_id), 'нет') from public.search_chunks_text('Что Айжан сказала про кухню?');

-- ограничения
do $$ begin
  begin insert into public.voice_notes (id, kind, transcript) values ('v2', 'call_recording', 'запись'); raise notice 'FAIL: запись звонка без согласия прошла';
  exception when check_violation then raise notice 'OK: запись звонка без согласия отклонена'; end;
  begin update public.deal_documents set status = 'verified' where id = 'doc1'; raise notice 'FAIL: verified без человека';
  exception when check_violation then raise notice 'OK: «Проверено» без имени и времени отклонено'; end;
  begin update public.deal_documents set valid_days = 10 where id = 'doc1'; raise notice 'FAIL: срок без основания';
  exception when check_violation then raise notice 'OK: срок действия без основания отклонён'; end;
  begin update public.voice_notes set transcript = 'другое' where id = 'v1'; raise notice 'FAIL: расшифровку изменили';
  exception when raise_exception then raise notice 'OK: исходная расшифровка не меняется'; end;
  begin insert into public.showings (id, client_id, property_id, starts_at, ends_at) values ('s1', 'c-нет', 'p1', now(), now() + interval '30 min'); raise notice 'FAIL: ссылка на несуществующего клиента';
  exception when foreign_key_violation then raise notice 'OK: показ с чужим/несуществующим клиентом отклонён'; end;
end $$;
update public.deal_documents set status = 'verified', verified_by = 'Агент', verified_at = now() where id = 'doc1';
select 'документ проверен человеком: ' || status from public.deal_documents where id = 'doc1';

-- агент B (другое агентство) не видит данные A и не может писать от его имени
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
select 'B видит клиентов A: ' || count(*) from public.clients;
select 'B видит фрагменты поиска A: ' || count(*) from public.search_chunks_text('кухня');
do $$ begin
  begin insert into public.clients (owner_id, id, name) values ('00000000-0000-0000-0000-00000000000a', 'x', 'взлом'); raise notice 'FAIL: B записал от имени A';
  exception when insufficient_privilege then raise notice 'OK: B не может писать от имени A'; end;
end $$;
update public.clients set name = 'взлом' where id = 'c-aizhan';
insert into public.clients (id, name) values ('c-aizhan', 'Айжан из базы B');
select 'B: свой клиент с тем же id не конфликтует с A: ' || count(*) from public.clients;

-- руководитель агентства A видит CRM, но не голосовые и документы
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', false);
select 'руководитель видит клиентов A: ' || count(*) from public.clients where owner_id = '00000000-0000-0000-0000-00000000000a';
select 'руководитель видит голосовые A: ' || count(*) from public.voice_notes;
select 'руководитель видит документы A: ' || count(*) from public.deal_documents;
do $$ begin
  update public.clients set name = 'правка руководителя' where id = 'c-aizhan';
  if found then raise notice 'FAIL: руководитель изменил клиента'; else raise notice 'OK: руководитель только читает'; end if;
end $$;
do $$ begin
  begin update public.profiles set role = 'manager' where id = auth.uid(); exception when others then null; end;
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
do $$ begin
  update public.profiles set role = 'manager', agency_id = '11111111-1111-1111-1111-111111111111' where id = auth.uid();
  raise notice 'FAIL: агент сам назначил себя руководителем';
exception when insufficient_privilege then raise notice 'OK: агент не может сам стать руководителем'; end $$;

-- хранилище
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
insert into storage.objects (bucket_id, name) values ('call-recordings', '00000000-0000-0000-0000-00000000000a/2026-12-03/call.m4a');
do $$ begin
  begin insert into storage.objects (bucket_id, name) values ('documents', '00000000-0000-0000-0000-00000000000b/doc.pdf'); raise notice 'FAIL: файл в чужую папку';
  exception when insufficient_privilege then raise notice 'OK: файл в чужую папку не загрузить'; end;
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
select 'B видит записи звонков A: ' || count(*) from storage.objects;
reset role;
select 'бакеты закрыты: ' || string_agg(id || '=' || public::text, ', ' order by id) from storage.buckets;

-- Оригиналы и версии фото доступны только владельцу папки.
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
insert into storage.objects (bucket_id, name) values ('photos', '00000000-0000-0000-0000-00000000000a/property/photo/original/p.jpg');
select 'A видит собственные фото: ' || count(*) from storage.objects where bucket_id = 'photos';
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
select 'B видит фото A: ' || count(*) from storage.objects where bucket_id = 'photos';
do $$ begin
  insert into storage.objects (bucket_id, name) values ('photos', '00000000-0000-0000-0000-00000000000a/property/photo/edited/p.jpg');
  raise notice 'FAIL: загрузка фото в чужую папку';
exception when insufficient_privilege then raise notice 'OK: фото в чужую папку не загрузить'; end $$;
reset role;
