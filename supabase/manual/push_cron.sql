-- 10 e Faixa: agenda os lembretes no celular (rodar UMA vez no SQL Editor,
-- depois de publicar a Edge Function push-reminders).
--
-- Não é migration: depende do projeto (endereço da função) e das extensões
-- pg_cron e pg_net, que o Supabase oferece mas vêm desligadas.
-- A cada 15 minutos o banco chama a função; ela só manda o que estiver no
-- horário e nunca repete aviso.

create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.unschedule('push-reminders')
where exists (select 1 from cron.job where jobname = 'push-reminders');

select cron.schedule(
  'push-reminders',
  '*/15 * * * *',
  $$
  select net.http_post(
    url := 'https://vfugjuggfkajtnxprxef.supabase.co/functions/v1/push-reminders',
    headers := '{"Content-Type": "application/json"}'::jsonb,
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
  $$
);

-- Conferir: select jobname, schedule, active from cron.job;
-- Últimas execuções: select status, return_message, start_time
--   from cron.job_run_details order by start_time desc limit 5;
