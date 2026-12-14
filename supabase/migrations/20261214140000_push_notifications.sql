-- 10 e Faixa: lembretes no celular (Web Push).
--
-- * push_subscriptions guarda o "endereço" de notificação de cada
--   aparelho que aceitou receber lembretes. Cada jogador só vê os seus e
--   só grava pelas funções abaixo (nada de insert/update/delete direto).
-- * push_notifications_sent marca qual aviso já saiu para qual rodada,
--   para a função que envia (Edge Function push-reminders, com a chave de
--   serviço) nunca mandar o mesmo aviso duas vezes. Ninguém do app lê.
-- * ensure_group_active_round passa a aceitar a chave de serviço, para o
--   agendador criar a rodada da semana mesmo se ninguém abriu o app.

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references public.players(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamp with time zone not null default now(),
  last_success_at timestamp with time zone,
  constraint push_subscriptions_endpoint_https check (endpoint ~ '^https://' and char_length(endpoint) <= 1000),
  constraint push_subscriptions_keys_size check (char_length(p256dh) <= 200 and char_length(auth) <= 100)
);

create index if not exists push_subscriptions_player_idx
  on public.push_subscriptions (player_id);

alter table public.push_subscriptions enable row level security;

drop policy if exists "players read own push subscriptions" on public.push_subscriptions;
create policy "players read own push subscriptions" on public.push_subscriptions
  for select to authenticated
  using (player_id = private.current_player_id());

create table if not exists public.push_notifications_sent (
  round_id uuid not null references public.rounds(id) on delete cascade,
  kind text not null check (kind in ('lista-aberta', 'ultima-chamada', 'cancelado')),
  sent_at timestamp with time zone not null default now(),
  recipients integer not null default 0,
  primary key (round_id, kind)
);

alter table public.push_notifications_sent enable row level security;

revoke all on public.push_subscriptions from anon;
revoke insert, update, delete on public.push_subscriptions from authenticated;
revoke all on public.push_notifications_sent from anon, authenticated;

create or replace function public.save_push_subscription(
  subscription_endpoint text,
  subscription_p256dh text,
  subscription_auth text
)
 returns void
 language plpgsql
 volatile
 security definer
 set search_path to ''
as $function$
declare
  caller_player uuid := private.current_player_id();
begin
  if caller_player is null then
    raise exception 'Faça login para receber lembretes.'
      using errcode = '42501';
  end if;

  if subscription_endpoint is null
     or subscription_endpoint !~ '^https://'
     or char_length(subscription_endpoint) > 1000
     or coalesce(char_length(subscription_p256dh), 0) not between 10 and 200
     or coalesce(char_length(subscription_auth), 0) not between 4 and 100 then
    raise exception 'Inscrição de notificação inválida.'
      using errcode = '22023';
  end if;

  -- O mesmo aparelho pode trocar de conta: o endereço passa para quem
  -- está logado agora.
  insert into public.push_subscriptions (player_id, endpoint, p256dh, auth)
  values (caller_player, subscription_endpoint, subscription_p256dh, subscription_auth)
  on conflict (endpoint) do update
    set player_id = excluded.player_id,
        p256dh = excluded.p256dh,
        auth = excluded.auth;
end;
$function$;

create or replace function public.delete_push_subscription(subscription_endpoint text)
 returns void
 language plpgsql
 volatile
 security definer
 set search_path to ''
as $function$
begin
  delete from public.push_subscriptions
   where endpoint = subscription_endpoint
     and player_id = private.current_player_id();
end;
$function$;

revoke execute on function public.save_push_subscription(text, text, text) from public, anon;
revoke execute on function public.delete_push_subscription(text) from public, anon;
grant execute on function public.save_push_subscription(text, text, text) to authenticated;
grant execute on function public.delete_push_subscription(text) to authenticated;


-- Rodada da semana criada também pelo agendador dos lembretes.
create or replace function public.ensure_group_active_round(target_group_id uuid)
 returns uuid
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  existing_round_id uuid;

  target_timezone text;
  target_weekly_game_day integer;
  target_weekly_game_time time;
  target_duration_minutes integer;

  target_confirmation_opens_before interval;
  target_confirmation_closes_before interval;
  target_results_open_after interval;
  target_evaluation_closes_after interval;

  local_now timestamp without time zone;
  candidate_date date;
  candidate_local timestamp without time zone;
  scheduled_timestamp timestamptz;
begin
  -- O agendador dos lembretes (chave de serviço) também pode criar a
  -- rodada da semana, mesmo sem ninguém ter aberto o app.
  if coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '') <> 'service_role'
     and target_group_id not in (
       select private.current_player_group_ids()
     ) then
    raise exception
      'Usuário não pertence ao grupo informado.';
  end if;

  -- Rodada que passou do prazo de notas e tem placar: encerra sozinha.
  update public.rounds r
     set status = 'finalized',
         evaluation_closed_at = coalesce(r.evaluation_closed_at, r.evaluation_closes_at)
   where r.group_id = target_group_id
     and r.status = 'scheduled'
     and r.evaluation_closes_at < now()
     and exists (
       select 1 from public.round_results rr where rr.round_id = r.id
     );

  -- Rodada encerrada pelo admin não segura mais o lugar: a próxima já abre.
  select r.id
  into existing_round_id
  from public.rounds r
  where r.group_id = target_group_id
    and r.status = 'scheduled'
    and r.evaluation_closes_at >= now()
  order by r.scheduled_at asc
  limit 1;

  if existing_round_id is not null then
    return existing_round_id;
  end if;

  select
    g.timezone,
    g.weekly_game_day,
    g.weekly_game_time,
    g.duration_minutes,
    g.confirmation_opens_before,
    g.confirmation_closes_before,
    g.results_open_after,
    g.evaluation_closes_after
  into
    target_timezone,
    target_weekly_game_day,
    target_weekly_game_time,
    target_duration_minutes,
    target_confirmation_opens_before,
    target_confirmation_closes_before,
    target_results_open_after,
    target_evaluation_closes_after
  from public.groups g
  where g.id = target_group_id;

  if not found then
    raise exception
      'Grupo não encontrado.';
  end if;

  local_now := now() at time zone target_timezone;

  candidate_date :=
    local_now::date
    + ((target_weekly_game_day - extract(isodow from local_now)::integer + 7) % 7);

  candidate_local := candidate_date + target_weekly_game_time;

  if candidate_local <= local_now then
    candidate_local := candidate_local + interval '7 days';
  end if;

  scheduled_timestamp := candidate_local at time zone target_timezone;

  -- Semana cancelada ou jogo remarcado para outro dia: vai para a próxima.
  while exists (
    select 1
    from public.rounds r
    where r.group_id = target_group_id
      and (
        (r.scheduled_at = scheduled_timestamp and r.status = 'cancelled')
        or r.original_scheduled_at = scheduled_timestamp
      )
  ) loop
    candidate_local := candidate_local + interval '7 days';
    scheduled_timestamp := candidate_local at time zone target_timezone;
  end loop;

  insert into public.rounds (
    group_id,
    scheduled_at,
    ends_at,
    confirmation_opens_at,
    confirmation_closes_at,
    results_open_at,
    evaluation_closes_at,
    status
  )
  values (
    target_group_id,
    scheduled_timestamp,
    scheduled_timestamp + make_interval(mins => target_duration_minutes),
    scheduled_timestamp - target_confirmation_opens_before,
    scheduled_timestamp - target_confirmation_closes_before,
    scheduled_timestamp + target_results_open_after,
    scheduled_timestamp + target_evaluation_closes_after,
    'scheduled'
  )
  on conflict (group_id, scheduled_at)
  do nothing;

  select r.id
  into existing_round_id
  from public.rounds r
  where r.group_id = target_group_id
    and r.scheduled_at = scheduled_timestamp
  limit 1;

  return existing_round_id;
end;
$function$;
