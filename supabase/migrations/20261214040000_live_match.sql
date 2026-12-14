-- 10 e Faixa: jogo ao vivo.
--
-- O administrador (mesário) lança, na hora, cada gol (com assistência),
-- gol contra e defesa do goleiro, e controla o cronômetro. Todo o grupo
-- acompanha o placar e a linha do tempo. No apito final, uma função
-- transforma os lances no placar oficial e nas estatísticas da rodada.

create table public.round_match_events (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references public.rounds(id) on delete cascade,
  kind text not null check (kind in ('goal', 'own_goal', 'save')),
  -- Gol / gol contra: time que ganhou o ponto. Defesa: time do goleiro.
  team text not null check (team in ('blue', 'black')),
  player_id uuid references public.players(id) on delete set null,
  assist_player_id uuid references public.players(id) on delete set null,
  minute smallint not null default 0 check (minute between 0 and 300),
  created_by uuid references public.players(id) on delete set null,
  created_at timestamp with time zone not null default now(),
  check (assist_player_id is null or kind = 'goal'),
  check (assist_player_id is null or assist_player_id <> player_id)
);

create index round_match_events_round_idx
  on public.round_match_events (round_id, created_at);

create table public.round_live_clock (
  round_id uuid primary key references public.rounds(id) on delete cascade,
  running_since timestamp with time zone,
  elapsed_seconds integer not null default 0 check (elapsed_seconds >= 0),
  finished_at timestamp with time zone,
  updated_at timestamp with time zone not null default now()
);

alter table public.round_match_events enable row level security;
alter table public.round_live_clock enable row level security;

create policy "ao vivo: membros veem os lances"
  on public.round_match_events for select to authenticated
  using (exists (
    select 1 from public.rounds r
    where r.id = round_match_events.round_id
      and r.group_id in (select private.current_player_group_ids())
  ));

create policy "ao vivo: membros veem o cronômetro"
  on public.round_live_clock for select to authenticated
  using (exists (
    select 1 from public.rounds r
    where r.id = round_live_clock.round_id
      and r.group_id in (select private.current_player_group_ids())
  ));

revoke all on public.round_match_events from anon, authenticated;
revoke all on public.round_live_clock from anon, authenticated;
grant select on public.round_match_events to authenticated;
grant select on public.round_live_clock to authenticated;

-- Confere se quem chama é admin e se a rodada aceita lances ao vivo:
-- de 30 minutos antes do jogo até o fim das avaliações.
create or replace function private.assert_live_round_admin(target_round_id uuid)
 returns uuid
 language plpgsql
 stable
 security definer
 set search_path to ''
as $function$
declare
  target_round public.rounds%rowtype;
begin
  select * into target_round from public.rounds where id = target_round_id;

  if not found or not private.current_player_is_group_admin(target_round.group_id) then
    raise exception 'Só o administrador do grupo pode comandar o jogo ao vivo.'
      using errcode = '42501';
  end if;

  if target_round.status <> 'scheduled'
     or target_round.evaluation_closed_at is not null
     or now() > target_round.evaluation_closes_at then
    raise exception 'Esta rodada já foi encerrada.' using errcode = '22023';
  end if;

  if now() < target_round.scheduled_at - interval '30 minutes' then
    raise exception 'O jogo ao vivo abre 30 minutos antes da partida.'
      using errcode = '22023';
  end if;

  return target_round.group_id;
end;
$function$;

revoke execute on function private.assert_live_round_admin(uuid) from public, anon;
grant execute on function private.assert_live_round_admin(uuid) to authenticated;

create or replace function public.admin_add_match_event(
  target_round_id uuid,
  event_kind text,
  event_team text,
  event_player_id uuid default null,
  event_assist_player_id uuid default null,
  event_minute integer default 0
)
 returns uuid
 language plpgsql
 volatile
 security definer
 set search_path to ''
as $function$
declare
  player_team text;
  assist_team text;
  new_event_id uuid;
begin
  perform private.assert_live_round_admin(target_round_id);

  if event_kind is null or event_kind not in ('goal', 'own_goal', 'save') then
    raise exception 'Tipo de lance inválido.' using errcode = '22023';
  end if;

  if event_team is null or event_team not in ('blue', 'black') then
    raise exception 'Time inválido.' using errcode = '22023';
  end if;

  if event_minute is null or event_minute < 0 or event_minute > 300 then
    raise exception 'Minuto inválido.' using errcode = '22023';
  end if;

  if event_player_id is not null then
    select a.team into player_team
    from public.round_assignments a
    where a.round_id = target_round_id and a.player_id = event_player_id;

    if player_team is null then
      raise exception 'Esse jogador não está nos times desta rodada.'
        using errcode = '22023';
    end if;

    -- Gol contra é marcado por alguém do outro time.
    if (event_kind = 'own_goal' and player_team = event_team)
       or (event_kind <> 'own_goal' and player_team <> event_team) then
      raise exception 'O jogador não é do time certo para esse lance.'
        using errcode = '22023';
    end if;
  elsif event_kind = 'save' then
    raise exception 'Escolha o goleiro que fez a defesa.' using errcode = '22023';
  end if;

  if event_assist_player_id is not null then
    if event_kind <> 'goal' or event_assist_player_id = event_player_id then
      raise exception 'Assistência inválida.' using errcode = '22023';
    end if;

    select a.team into assist_team
    from public.round_assignments a
    where a.round_id = target_round_id and a.player_id = event_assist_player_id;

    if assist_team is null or assist_team <> event_team then
      raise exception 'A assistência precisa ser de alguém do mesmo time.'
        using errcode = '22023';
    end if;
  end if;

  insert into public.round_match_events
    (round_id, kind, team, player_id, assist_player_id, minute, created_by)
  values
    (target_round_id, event_kind, event_team, event_player_id,
     event_assist_player_id, event_minute, private.current_player_id())
  returning id into new_event_id;

  return new_event_id;
end;
$function$;

create or replace function public.admin_remove_match_event(target_event_id uuid)
 returns void
 language plpgsql
 volatile
 security definer
 set search_path to ''
as $function$
declare
  event_round_id uuid;
begin
  select e.round_id into event_round_id
  from public.round_match_events e
  where e.id = target_event_id;

  if event_round_id is null then
    raise exception 'Lance não encontrado.' using errcode = 'P0002';
  end if;

  perform private.assert_live_round_admin(event_round_id);

  delete from public.round_match_events where id = target_event_id;
end;
$function$;

-- clock_action: 'start', 'pause' ou 'reset'.
create or replace function public.admin_control_live_clock(
  target_round_id uuid,
  clock_action text
)
 returns void
 language plpgsql
 volatile
 security definer
 set search_path to ''
as $function$
begin
  perform private.assert_live_round_admin(target_round_id);

  if clock_action is null or clock_action not in ('start', 'pause', 'reset') then
    raise exception 'Ação do cronômetro inválida.' using errcode = '22023';
  end if;

  insert into public.round_live_clock (round_id)
  values (target_round_id)
  on conflict (round_id) do nothing;

  if clock_action = 'start' then
    update public.round_live_clock
       set running_since = coalesce(running_since, now()),
           finished_at = null,
           updated_at = now()
     where round_id = target_round_id;
  elsif clock_action = 'pause' then
    update public.round_live_clock
       set elapsed_seconds = elapsed_seconds + coalesce(
             floor(extract(epoch from now() - running_since))::integer, 0),
           running_since = null,
           updated_at = now()
     where round_id = target_round_id;
  else
    update public.round_live_clock
       set elapsed_seconds = 0,
           running_since = null,
           finished_at = null,
           updated_at = now()
     where round_id = target_round_id;
  end if;
end;
$function$;

-- Apito final: placar e estatísticas oficiais saem dos lances.
-- Substitui o que tiver sido lançado à mão nesta rodada.
create or replace function public.admin_finish_live_match(target_round_id uuid)
 returns table(blue_score integer, black_score integer)
 language plpgsql
 volatile
 security definer
 set search_path to ''
as $function$
#variable_conflict use_column
declare
  target_scheduled_at timestamptz;
  final_blue integer;
  final_black integer;
  me uuid;
begin
  perform private.assert_live_round_admin(target_round_id);

  select r.scheduled_at into target_scheduled_at
  from public.rounds r where r.id = target_round_id;

  if now() < target_scheduled_at then
    raise exception 'O jogo ainda não começou.' using errcode = '22023';
  end if;

  me := private.current_player_id();

  select
    count(*) filter (where e.kind in ('goal', 'own_goal') and e.team = 'blue'),
    count(*) filter (where e.kind in ('goal', 'own_goal') and e.team = 'black')
  into final_blue, final_black
  from public.round_match_events e
  where e.round_id = target_round_id;

  insert into public.round_results as rr
    (round_id, blue_score, black_score, updated_by, updated_at)
  values (target_round_id, final_blue, final_black, me, now())
  on conflict (round_id) do update
    set blue_score = excluded.blue_score,
        black_score = excluded.black_score,
        updated_by = excluded.updated_by,
        updated_at = now();

  insert into public.round_player_stats as s
    (round_id, player_id, goals, assists, goalkeeper_saves, updated_by, updated_at)
  select
    a.round_id,
    a.player_id,
    (select count(*) from public.round_match_events e
      where e.round_id = a.round_id and e.kind = 'goal' and e.player_id = a.player_id)::integer,
    (select count(*) from public.round_match_events e
      where e.round_id = a.round_id and e.kind = 'goal' and e.assist_player_id = a.player_id)::integer,
    (select count(*) from public.round_match_events e
      where e.round_id = a.round_id and e.kind = 'save' and e.player_id = a.player_id)::integer,
    me,
    now()
  from public.round_assignments a
  where a.round_id = target_round_id
  on conflict (round_id, player_id) do update
    set goals = excluded.goals,
        assists = excluded.assists,
        goalkeeper_saves = excluded.goalkeeper_saves,
        updated_by = excluded.updated_by,
        updated_at = now();

  insert into public.round_live_clock (round_id, finished_at)
  values (target_round_id, now())
  on conflict (round_id) do update
    set elapsed_seconds = public.round_live_clock.elapsed_seconds + coalesce(
          floor(extract(epoch from now() - public.round_live_clock.running_since))::integer, 0),
        running_since = null,
        finished_at = now(),
        updated_at = now();

  return query select final_blue, final_black;
end;
$function$;

revoke execute on function public.admin_add_match_event(uuid, text, text, uuid, uuid, integer) from public, anon;
grant execute on function public.admin_add_match_event(uuid, text, text, uuid, uuid, integer) to authenticated;
revoke execute on function public.admin_remove_match_event(uuid) from public, anon;
grant execute on function public.admin_remove_match_event(uuid) to authenticated;
revoke execute on function public.admin_control_live_clock(uuid, text) from public, anon;
grant execute on function public.admin_control_live_clock(uuid, text) to authenticated;
revoke execute on function public.admin_finish_live_match(uuid) from public, anon;
grant execute on function public.admin_finish_live_match(uuid) to authenticated;
