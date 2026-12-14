-- 10 e Faixa: encerrar a rodada.
--
-- * O admin encerra a rodada depois do jogo, com o placar registrado:
--   placar, gols, escalação e notas ficam travados (as policies de escrita
--   já exigem status 'scheduled') e a votação fecha.
-- * A rodada encerrada deixa de ser a "rodada ativa": a do jogo seguinte
--   é criada na hora e já aparece para confirmar presença.
-- * Rodada com placar que passou do prazo das notas encerra sozinha.
-- * O admin pode reabrir para corrigir enquanto o prazo das notas não
--   passou (a votação continua fechada).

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

create or replace function public.admin_finalize_round(target_round_id uuid)
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  target_round public.rounds%rowtype;
begin
  select * into target_round
  from public.rounds r
  where r.id = target_round_id;

  if not found then
    raise exception 'Rodada não encontrada.' using errcode = 'P0002';
  end if;

  if not private.current_player_is_group_admin(target_round.group_id) then
    raise exception 'Só o admin do grupo pode encerrar a rodada.'
      using errcode = '42501';
  end if;

  if target_round.status = 'finalized' then
    return;
  end if;

  if target_round.status <> 'scheduled' then
    raise exception 'Essa rodada foi cancelada.' using errcode = '22023';
  end if;

  if now() < target_round.results_open_at then
    raise exception 'A rodada só pode ser encerrada depois do jogo.'
      using errcode = '22023';
  end if;

  if not exists (
    select 1 from public.round_results rr where rr.round_id = target_round_id
  ) then
    raise exception 'Registre o placar antes de encerrar a rodada.'
      using errcode = '22023';
  end if;

  update public.rounds
     set status = 'finalized',
         evaluation_closed_at = coalesce(evaluation_closed_at, now())
   where id = target_round_id;
end;
$function$;

create or replace function public.admin_reopen_round(target_round_id uuid)
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  target_round public.rounds%rowtype;
begin
  select * into target_round
  from public.rounds r
  where r.id = target_round_id;

  if not found then
    raise exception 'Rodada não encontrada.' using errcode = 'P0002';
  end if;

  if not private.current_player_is_group_admin(target_round.group_id) then
    raise exception 'Só o admin do grupo pode reabrir a rodada.'
      using errcode = '42501';
  end if;

  if target_round.status = 'scheduled' then
    return;
  end if;

  if target_round.status <> 'finalized' then
    raise exception 'Essa rodada foi cancelada.' using errcode = '22023';
  end if;

  if now() > target_round.evaluation_closes_at then
    raise exception 'O prazo dessa rodada já passou. Ela fica encerrada.'
      using errcode = '22023';
  end if;

  update public.rounds
     set status = 'scheduled'
   where id = target_round_id;
end;
$function$;

revoke execute on function public.admin_finalize_round(uuid) from public, anon;
revoke execute on function public.admin_reopen_round(uuid) from public, anon;
grant execute on function public.admin_finalize_round(uuid) to authenticated;
grant execute on function public.admin_reopen_round(uuid) to authenticated;
