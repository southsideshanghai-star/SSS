-- Ежедневные задания (pg_cron + pg_net).
--
-- 09:15 по Бишкеку (03:15 UTC) — обновить курс USD/KGS НБКР: вызывается функция fx-rate,
-- она сохраняет курс в fx_rates. Адрес проекта и anon-ключ берутся из Vault — их задаёт владелец:
--   select vault.create_secret('https://<project-ref>.supabase.co', 'project_url');
--   select vault.create_secret('<anon key>', 'anon_key');
--
-- Ежедневный отчёт по публикациям строится в приложении в заданное агентом время из
-- сохранённых замеров; для push-уведомления о готовом отчёте нужен доступ владельца к Expo Push.

do $$
begin
  if not exists (select 1 from pg_available_extensions where name = 'pg_cron')
     or not exists (select 1 from pg_available_extensions where name = 'pg_net') then
    raise notice 'pg_cron/pg_net недоступны — расписание не создано';
    return;
  end if;
  create extension if not exists pg_cron;
  create extension if not exists pg_net with schema extensions;
  perform cron.schedule(
    'fx-rate-daily',
    '15 3 * * *',
    $job$
      select net.http_post(
        url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/fx-rate',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'anon_key')
        ),
        body := '{}'::jsonb
      )
    $job$
  );
end $$;
