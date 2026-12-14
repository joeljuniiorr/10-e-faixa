-- 10 e Faixa: agenda do jogo.
--
-- * O admin muda o dia, o horário e a duração do jogo semanal. Vale para
--   as próximas rodadas criadas.
-- * O admin remarca o jogo desta semana (até 3 dias antes ou depois do
--   horário original), cancela com um motivo (feriado, chuva...) ou
--   desfaz o cancelamento enquanto o jogo não começou.
-- * A rodada automática pula a semana cancelada e também a data original
--   de um jogo remarcado, para não criar dois jogos na mesma semana.

alter table public.rounds
  add column if not exists cancel_reason text,
  add column if not exists cancelled_at timestamp with time zone,
  add column if not exists cancelled_by uuid references public.players(id) on delete set null,
  add column if not exists original_scheduled_at timestamp with time zone;

alter table public.rounds drop constraint if exists rounds_cancel_reason_length;
alter table public.rounds add constraint rounds_cancel_reason_length
  check (cancel_reason is null or char_length(cancel_reason) <= 120);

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
  if target_group_id not in (
    select private.current_player_group_ids()
  ) then
    raise exception
      'Usuário não pertence ao grupo informado.';
  end if;

  select r.id
  into existing_round_id
  from public.rounds r
  where r.group_id = target_group_id
    and r.status <> 'cancelled'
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

create or replace function public.admin_update_game_schedule(
  target_group_id uuid,
  game_weekday integer,
  game_time time without time zone,
  game_duration_minutes integer
)
 returns void
 language plpgsql
 volatile
 security definer
 set search_path to ''
as $function$
begin
  if not private.current_player_is_group_admin(target_group_id) then
    raise exception 'Só o administrador muda o dia e o horário do jogo.'
      using errcode = '42501';
  end if;

  if game_weekday is null or game_weekday < 1 or game_weekday > 7 then
    raise exception 'Escolha um dia da semana válido.'
      using errcode = '22023';
  end if;

  if game_time is null then
    raise exception 'Escolha o horário do jogo.'
      using errcode = '22023';
  end if;

  if game_duration_minutes is null
     or game_duration_minutes < 30
     or game_duration_minutes > 240 then
    raise exception 'O jogo precisa durar de 30 minutos a 4 horas.'
      using errcode = '22023';
  end if;

  update public.groups
     set weekly_game_day = game_weekday,
         weekly_game_time = date_trunc('minute', game_time)::time,
         duration_minutes = game_duration_minutes
   where id = target_group_id;
end;
$function$;

create or replace function public.admin_reschedule_round(
  target_round_id uuid,
  new_scheduled_at timestamp with time zone
)
 returns timestamp with time zone
 language plpgsql
 volatile
 security definer
 set search_path to ''
as $function$
declare
  target_round public.rounds%rowtype;
  base_time timestamp with time zone;
  shift interval;
  clean_time timestamp with time zone := date_trunc('minute', new_scheduled_at);
begin
  select * into target_round from public.rounds where id = target_round_id;

  if not found then
    raise exception 'Rodada não encontrada.'
      using errcode = 'P0002';
  end if;

  if not private.current_player_is_group_admin(target_round.group_id) then
    raise exception 'Só o administrador remarca o jogo.'
      using errcode = '42501';
  end if;

  if target_round.status <> 'scheduled' then
    raise exception 'Este jogo não está marcado. Desfaça o cancelamento antes.'
      using errcode = '22023';
  end if;

  if now() >= target_round.scheduled_at then
    raise exception 'O jogo já começou. Não dá mais para remarcar.'
      using errcode = '22023';
  end if;

  if clean_time is null or clean_time < now() + interval '15 minutes' then
    raise exception 'Escolha um horário que ainda não passou.'
      using errcode = '22023';
  end if;

  base_time := coalesce(target_round.original_scheduled_at, target_round.scheduled_at);

  if clean_time < base_time - interval '3 days'
     or clean_time > base_time + interval '3 days' then
    raise exception 'Dá para remarcar até 3 dias antes ou depois da data original.'
      using errcode = '22023';
  end if;

  if exists (
    select 1 from public.rounds r
    where r.group_id = target_round.group_id
      and r.scheduled_at = clean_time
      and r.id <> target_round_id
  ) then
    raise exception 'Já existe um jogo marcado nesse horário.'
      using errcode = '22023';
  end if;

  shift := clean_time - target_round.scheduled_at;

  update public.rounds
     set scheduled_at = clean_time,
         ends_at = ends_at + shift,
         confirmation_opens_at = confirmation_opens_at + shift,
         confirmation_closes_at = confirmation_closes_at + shift,
         results_open_at = results_open_at + shift,
         evaluation_closes_at = evaluation_closes_at + shift,
         original_scheduled_at = case
           when date_trunc('minute', base_time) = clean_time then null
           else base_time
         end
   where id = target_round_id;

  return clean_time;
end;
$function$;

create or replace function public.admin_cancel_round(target_round_id uuid, reason text)
 returns void
 language plpgsql
 volatile
 security definer
 set search_path to ''
as $function$
declare
  target_round public.rounds%rowtype;
  cleaned_reason text := btrim(regexp_replace(coalesce(reason, ''), '[[:space:]]+', ' ', 'g'));
begin
  select * into target_round from public.rounds where id = target_round_id;

  if not found then
    raise exception 'Rodada não encontrada.'
      using errcode = 'P0002';
  end if;

  if not private.current_player_is_group_admin(target_round.group_id) then
    raise exception 'Só o administrador cancela o jogo.'
      using errcode = '42501';
  end if;

  if target_round.status <> 'scheduled' then
    raise exception 'Este jogo já foi cancelado.'
      using errcode = '22023';
  end if;

  if now() >= target_round.ends_at then
    raise exception 'O jogo já terminou. Não dá mais para cancelar.'
      using errcode = '22023';
  end if;

  if char_length(cleaned_reason) < 2 or char_length(cleaned_reason) > 120 then
    raise exception 'Escreva o motivo do cancelamento (até 120 letras).'
      using errcode = '22023';
  end if;

  update public.rounds
     set status = 'cancelled',
         cancel_reason = cleaned_reason,
         cancelled_at = now(),
         cancelled_by = private.current_player_id()
   where id = target_round_id;
end;
$function$;

create or replace function public.admin_restore_round(target_round_id uuid)
 returns void
 language plpgsql
 volatile
 security definer
 set search_path to ''
as $function$
declare
  target_round public.rounds%rowtype;
begin
  select * into target_round from public.rounds where id = target_round_id;

  if not found then
    raise exception 'Rodada não encontrada.'
      using errcode = 'P0002';
  end if;

  if not private.current_player_is_group_admin(target_round.group_id) then
    raise exception 'Só o administrador desfaz o cancelamento.'
      using errcode = '42501';
  end if;

  if target_round.status <> 'cancelled' then
    raise exception 'Este jogo não está cancelado.'
      using errcode = '22023';
  end if;

  if now() >= target_round.scheduled_at then
    raise exception 'O horário do jogo já passou. Não dá mais para desfazer.'
      using errcode = '22023';
  end if;

  update public.rounds
     set status = 'scheduled',
         cancel_reason = null,
         cancelled_at = null,
         cancelled_by = null
   where id = target_round_id;
end;
$function$;

revoke execute on function public.admin_update_game_schedule(uuid, integer, time without time zone, integer) from public, anon;
revoke execute on function public.admin_reschedule_round(uuid, timestamp with time zone) from public, anon;
revoke execute on function public.admin_cancel_round(uuid, text) from public, anon;
revoke execute on function public.admin_restore_round(uuid) from public, anon;
grant execute on function public.admin_update_game_schedule(uuid, integer, time without time zone, integer) to authenticated;
grant execute on function public.admin_reschedule_round(uuid, timestamp with time zone) to authenticated;
grant execute on function public.admin_cancel_round(uuid, text) to authenticated;
grant execute on function public.admin_restore_round(uuid) to authenticated;
