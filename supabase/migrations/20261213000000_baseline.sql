-- 10 e Faixa: migration base (baseline)
--
-- Reproduz o schema que já existe em produção no Supabase, exportado em 2026-12-13
-- com supabase/scripts/exportar-schema.sql (tabelas, constraints, funções, RLS e permissões).
-- Em produção este arquivo NÃO deve ser executado de novo: ele serve para
-- recriar o banco do zero (ambiente local, staging ou recuperação).
-- Mudanças futuras devem entrar em novas migrations, nunca editando esta.
--
-- Fica de fora: public.rls_auto_enable() e seu event trigger, criados pelo
-- próprio Supabase (opção de ativar RLS automaticamente em tabelas novas).

create schema if not exists private;
grant usage on schema private to authenticated;

-- =========================================================
-- Tabelas
-- =========================================================

create table public.players (
  id uuid not null default gen_random_uuid(),
  auth_user_id uuid,
  name text not null,
  nickname text,
  avatar_url text,
  created_at timestamp with time zone not null default now()
);

create table public.groups (
  id uuid not null default gen_random_uuid(),
  name text not null,
  created_by uuid not null,
  created_at timestamp with time zone not null default now(),
  timezone text not null default 'America/Sao_Paulo'::text,
  weekly_game_day smallint not null default 1,
  weekly_game_time time without time zone not null default '20:00:00'::time without time zone,
  duration_minutes integer not null default 60,
  confirmation_opens_before interval not null default '5 days 23:00:00'::interval,
  confirmation_closes_before interval not null default '04:00:00'::interval,
  results_open_after interval not null default '01:00:00'::interval,
  evaluation_closes_after interval not null default '25:00:00'::interval
);

create table public.group_members (
  group_id uuid not null,
  player_id uuid not null,
  role text not null default 'member'::text,
  active boolean not null default true,
  joined_at timestamp with time zone not null default now()
);

create table public.rounds (
  id uuid not null default gen_random_uuid(),
  group_id uuid not null,
  scheduled_at timestamp with time zone not null,
  ends_at timestamp with time zone not null,
  confirmation_opens_at timestamp with time zone not null,
  confirmation_closes_at timestamp with time zone not null,
  results_open_at timestamp with time zone not null,
  evaluation_closes_at timestamp with time zone not null,
  status text not null default 'scheduled'::text,
  created_at timestamp with time zone not null default now(),
  evaluation_closed_at timestamp with time zone
);

create table public.round_confirmations (
  round_id uuid not null,
  player_id uuid not null,
  status text not null,
  updated_at timestamp with time zone not null default now()
);

create table public.round_assignments (
  round_id uuid not null,
  player_id uuid not null,
  team text not null,
  "position" text not null,
  updated_at timestamp with time zone not null default now()
);

create table public.round_results (
  round_id uuid not null,
  blue_score integer not null,
  black_score integer not null,
  updated_by uuid,
  updated_at timestamp with time zone not null default now()
);

create table public.round_player_stats (
  round_id uuid not null,
  player_id uuid not null,
  goals integer not null default 0,
  assists integer not null default 0,
  goalkeeper_saves integer not null default 0,
  updated_by uuid,
  updated_at timestamp with time zone not null default now()
);

create table public.round_evaluations (
  round_id uuid not null,
  evaluator_id uuid not null,
  evaluated_player_id uuid not null,
  rating numeric(3,1) not null,
  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now()
);

-- =========================================================
-- Constraints (PK, FK, UNIQUE, CHECK)
-- =========================================================

alter table public.group_members add constraint group_members_pkey PRIMARY KEY (group_id, player_id);
alter table public.groups add constraint groups_pkey PRIMARY KEY (id);
alter table public.players add constraint players_pkey PRIMARY KEY (id);
alter table public.round_assignments add constraint round_assignments_pkey PRIMARY KEY (round_id, player_id);
alter table public.round_confirmations add constraint round_confirmations_pkey PRIMARY KEY (round_id, player_id);
alter table public.round_evaluations add constraint round_evaluations_pkey PRIMARY KEY (round_id, evaluator_id, evaluated_player_id);
alter table public.round_player_stats add constraint round_player_stats_pkey PRIMARY KEY (round_id, player_id);
alter table public.round_results add constraint round_results_pkey PRIMARY KEY (round_id);
alter table public.rounds add constraint rounds_pkey PRIMARY KEY (id);
alter table public.players add constraint players_auth_user_id_key UNIQUE (auth_user_id);
alter table public.rounds add constraint rounds_group_id_scheduled_at_key UNIQUE (group_id, scheduled_at);
alter table public.group_members add constraint group_members_role_check CHECK ((role = ANY (ARRAY['admin'::text, 'member'::text])));
alter table public.groups add constraint groups_confirmation_window_check CHECK (((confirmation_opens_before > confirmation_closes_before) AND (confirmation_closes_before >= '00:00:00'::interval)));
alter table public.groups add constraint groups_duration_minutes_check CHECK ((duration_minutes > 0));
alter table public.groups add constraint groups_evaluation_window_check CHECK ((evaluation_closes_after > results_open_after));
alter table public.groups add constraint groups_results_window_check CHECK ((results_open_after >= '00:00:00'::interval));
alter table public.groups add constraint groups_weekly_game_day_check CHECK (((weekly_game_day >= 1) AND (weekly_game_day <= 7)));
alter table public.round_assignments add constraint round_assignments_position_check CHECK (("position" = ANY (ARRAY['line'::text, 'reserve'::text, 'goalkeeper'::text])));
alter table public.round_assignments add constraint round_assignments_team_check CHECK ((team = ANY (ARRAY['blue'::text, 'black'::text])));
alter table public.round_confirmations add constraint round_confirmations_status_check CHECK ((status = ANY (ARRAY['inside'::text, 'outside'::text])));
alter table public.round_evaluations add constraint round_evaluations_no_self_rating CHECK ((evaluator_id <> evaluated_player_id));
alter table public.round_evaluations add constraint round_evaluations_rating_range CHECK (((rating >= (0)::numeric) AND (rating <= (10)::numeric) AND ((rating * (2)::numeric) = trunc((rating * (2)::numeric)))));
alter table public.round_player_stats add constraint round_player_stats_assists_check CHECK ((assists >= 0));
alter table public.round_player_stats add constraint round_player_stats_goals_check CHECK ((goals >= 0));
alter table public.round_player_stats add constraint round_player_stats_saves_check CHECK ((goalkeeper_saves >= 0));
alter table public.round_results add constraint round_results_black_score_check CHECK ((black_score >= 0));
alter table public.round_results add constraint round_results_blue_score_check CHECK ((blue_score >= 0));
alter table public.rounds add constraint rounds_status_check CHECK ((status = ANY (ARRAY['scheduled'::text, 'finalized'::text, 'cancelled'::text])));
alter table public.group_members add constraint group_members_group_id_fkey FOREIGN KEY (group_id) REFERENCES groups(id) ON DELETE CASCADE;
alter table public.group_members add constraint group_members_player_id_fkey FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE CASCADE;
alter table public.groups add constraint groups_created_by_fkey FOREIGN KEY (created_by) REFERENCES players(id) ON DELETE RESTRICT;
alter table public.players add constraint players_auth_user_id_fkey FOREIGN KEY (auth_user_id) REFERENCES auth.users(id) ON DELETE SET NULL;
alter table public.round_assignments add constraint round_assignments_player_id_fkey FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE RESTRICT;
alter table public.round_assignments add constraint round_assignments_round_id_fkey FOREIGN KEY (round_id) REFERENCES rounds(id) ON DELETE CASCADE;
alter table public.round_confirmations add constraint round_confirmations_player_id_fkey FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE RESTRICT;
alter table public.round_confirmations add constraint round_confirmations_round_id_fkey FOREIGN KEY (round_id) REFERENCES rounds(id) ON DELETE CASCADE;
alter table public.round_evaluations add constraint round_evaluations_evaluated_assignment_fk FOREIGN KEY (round_id, evaluated_player_id) REFERENCES round_assignments(round_id, player_id) ON DELETE RESTRICT;
alter table public.round_evaluations add constraint round_evaluations_evaluator_assignment_fk FOREIGN KEY (round_id, evaluator_id) REFERENCES round_assignments(round_id, player_id) ON DELETE RESTRICT;
alter table public.round_player_stats add constraint round_player_stats_assignment_fk FOREIGN KEY (round_id, player_id) REFERENCES round_assignments(round_id, player_id) ON DELETE CASCADE;
alter table public.round_player_stats add constraint round_player_stats_updated_by_fk FOREIGN KEY (updated_by) REFERENCES players(id) ON DELETE SET NULL;
alter table public.round_results add constraint round_results_round_id_fkey FOREIGN KEY (round_id) REFERENCES rounds(id) ON DELETE CASCADE;
alter table public.round_results add constraint round_results_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES players(id) ON DELETE SET NULL;
alter table public.rounds add constraint rounds_group_id_fkey FOREIGN KEY (group_id) REFERENCES groups(id) ON DELETE CASCADE;

-- =========================================================
-- Row Level Security
-- =========================================================

alter table public.players enable row level security;
alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.rounds enable row level security;
alter table public.round_confirmations enable row level security;
alter table public.round_assignments enable row level security;
alter table public.round_results enable row level security;
alter table public.round_player_stats enable row level security;
alter table public.round_evaluations enable row level security;

-- =========================================================
-- Funções auxiliares (schema private, usadas nas políticas)
-- =========================================================

CREATE OR REPLACE FUNCTION private.current_player_group_ids()
 RETURNS SETOF uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select gm.group_id
  from public.group_members gm
  join public.players p
    on p.id = gm.player_id
  where p.auth_user_id = (select auth.uid())
    and gm.active = true;
$function$;

CREATE OR REPLACE FUNCTION private.current_player_group_player_ids()
 RETURNS SETOF uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select distinct gm.player_id
  from public.group_members gm
  where gm.active = true
    and gm.group_id in (
      select private.current_player_group_ids()
    );
$function$;

CREATE OR REPLACE FUNCTION private.current_player_id()
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select p.id
  from public.players p
  where p.auth_user_id = (select auth.uid())
  limit 1;
$function$;

CREATE OR REPLACE FUNCTION private.current_player_is_group_admin(target_group_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1
    from public.group_members gm
    join public.players p
      on p.id = gm.player_id
    where gm.group_id = target_group_id
      and gm.active = true
      and gm.role = 'admin'
      and p.auth_user_id = (select auth.uid())
  );
$function$;

CREATE OR REPLACE FUNCTION private.player_is_active_group_member(target_group_id uuid, target_player_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1
    from public.group_members gm
    where gm.group_id = target_group_id
      and gm.player_id = target_player_id
      and gm.active = true
  );
$function$;

-- =========================================================
-- Funções RPC chamadas pelo app (schema public)
-- =========================================================

CREATE OR REPLACE FUNCTION public.close_round_evaluation(target_round_id uuid)
 RETURNS timestamp with time zone
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  target_group_id uuid;
  target_results_open_at timestamptz;
  target_evaluation_closes_at timestamptz;
  current_closed_at timestamptz;
begin
  select
    r.group_id,
    r.results_open_at,
    r.evaluation_closes_at,
    r.evaluation_closed_at
  into
    target_group_id,
    target_results_open_at,
    target_evaluation_closes_at,
    current_closed_at
  from public.rounds r
  where r.id = target_round_id
    and r.status = 'scheduled';

  if target_group_id is null then
    raise exception
      'Rodada não encontrada ou indisponível.';
  end if;

  if not private.current_player_is_group_admin(
    target_group_id
  ) then
    raise exception
      'Apenas administradores podem encerrar avaliações.';
  end if;

  if now() < target_results_open_at then
    raise exception
      'A janela de avaliações ainda não abriu.';
  end if;

  if current_closed_at is not null then
    return current_closed_at;
  end if;

  if now() >= target_evaluation_closes_at then
    return target_evaluation_closes_at;
  end if;

  update public.rounds
  set evaluation_closed_at = now()
  where id = target_round_id
  returning evaluation_closed_at
  into current_closed_at;

  return current_closed_at;
end;
$function$;

CREATE OR REPLACE FUNCTION public.ensure_group_active_round(target_group_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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

  local_now :=
    now() at time zone target_timezone;

  candidate_date :=
    local_now::date
    +
    (
      (
        target_weekly_game_day
        -
        extract(
          isodow from local_now
        )::integer
        +
        7
      ) % 7
    );

  candidate_local :=
    candidate_date
    +
    target_weekly_game_time;

  if candidate_local <= local_now then
    candidate_local :=
      candidate_local
      + interval '7 days';
  end if;

  scheduled_timestamp :=
    candidate_local
    at time zone target_timezone;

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

    scheduled_timestamp
      + make_interval(
          mins => target_duration_minutes
        ),

    scheduled_timestamp
      - target_confirmation_opens_before,

    scheduled_timestamp
      - target_confirmation_closes_before,

    scheduled_timestamp
      + target_results_open_after,

    scheduled_timestamp
      + target_evaluation_closes_after,

    'scheduled'
  )
  on conflict (
    group_id,
    scheduled_at
  )
  do nothing;

  select r.id
  into existing_round_id
  from public.rounds r
  where r.group_id = target_group_id
    and r.scheduled_at =
      scheduled_timestamp
  limit 1;

  return existing_round_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.get_group_evaluation_ranking(target_group_id uuid)
 RETURNS TABLE(player_id uuid, player_name text, average_rating numeric, ratings_count bigint, evaluated_rounds_count bigint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if target_group_id not in (
    select private.current_player_group_ids()
  ) then
    return;
  end if;

  return query
  select
    p.id,
    coalesce(p.nickname, p.name),

    case
      when count(*) >= 3
        then round(
          avg(re.rating)::numeric,
          2
        )
      else null
    end,

    count(*)::bigint,

    count(
      distinct re.round_id
    )::bigint

  from public.round_evaluations re

  join public.rounds r
    on r.id = re.round_id

  join public.players p
    on p.id = re.evaluated_player_id

  where r.group_id = target_group_id

    and r.status <> 'cancelled'

    and (
      r.evaluation_closed_at is not null
      or now() >= r.evaluation_closes_at
    )

  group by
    p.id,
    p.nickname,
    p.name;
end;
$function$;

CREATE OR REPLACE FUNCTION public.get_group_round_history(target_group_id uuid)
 RETURNS TABLE(round_id uuid, scheduled_at timestamp with time zone, round_status text, blue_score integer, black_score integer, evaluation_closed_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if target_group_id not in (
    select private.current_player_group_ids()
  ) then
    return;
  end if;

  return query
  select
    r.id,
    r.scheduled_at,
    r.status,
    rr.blue_score,
    rr.black_score,
    r.evaluation_closed_at
  from public.rounds r
  left join public.round_results rr
    on rr.round_id = r.id
  where r.group_id = target_group_id
    and r.scheduled_at < now()
    and r.status <> 'cancelled'
  order by r.scheduled_at desc;
end;
$function$;

CREATE OR REPLACE FUNCTION public.get_player_group_stats(target_group_id uuid, target_player_id uuid)
 RETURNS TABLE(player_id uuid, matches_played bigint, wins bigint, draws bigint, losses bigint, goals bigint, assists bigint, goalkeeper_saves bigint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if target_group_id not in (
    select private.current_player_group_ids()
  ) then
    return;
  end if;

  if not exists (
    select 1
    from public.group_members gm
    where gm.group_id = target_group_id
      and gm.player_id = target_player_id
  ) then
    return;
  end if;

  return query
  select
    target_player_id,

    count(*)::bigint
      as matches_played,

    count(*) filter (
      where
        (
          ra.team = 'blue'
          and rr.blue_score > rr.black_score
        )
        or
        (
          ra.team = 'black'
          and rr.black_score > rr.blue_score
        )
    )::bigint
      as wins,

    count(*) filter (
      where
        rr.blue_score = rr.black_score
    )::bigint
      as draws,

    count(*) filter (
      where
        (
          ra.team = 'blue'
          and rr.blue_score < rr.black_score
        )
        or
        (
          ra.team = 'black'
          and rr.black_score < rr.blue_score
        )
    )::bigint
      as losses,

    coalesce(
      sum(rps.goals),
      0
    )::bigint
      as goals,

    coalesce(
      sum(rps.assists),
      0
    )::bigint
      as assists,

    coalesce(
      sum(rps.goalkeeper_saves),
      0
    )::bigint
      as goalkeeper_saves

  from public.round_assignments ra

  join public.rounds r
    on r.id = ra.round_id

  join public.round_results rr
    on rr.round_id = ra.round_id

  left join public.round_player_stats rps
    on rps.round_id = ra.round_id
    and rps.player_id = ra.player_id

  where ra.player_id = target_player_id
    and r.group_id = target_group_id
    and r.status <> 'cancelled';
end;
$function$;

CREATE OR REPLACE FUNCTION public.get_round_evaluation_summary(target_round_id uuid)
 RETURNS TABLE(evaluated_player_id uuid, average_rating numeric, ratings_count bigint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not exists (
    select 1
    from public.rounds r
    where r.id = target_round_id
      and r.status <> 'cancelled'
      and r.group_id in (
        select private.current_player_group_ids()
      )
      and (
        r.evaluation_closed_at is not null
        or now() >= r.evaluation_closes_at
      )
  ) then
    return;
  end if;

  return query
  select
    re.evaluated_player_id,

    case
      when count(*) >= 3
        then round(
          avg(re.rating)::numeric,
          2
        )
      else null
    end as average_rating,

    count(*)::bigint as ratings_count

  from public.round_evaluations re

  where re.round_id = target_round_id

  group by re.evaluated_player_id;
end;
$function$;

-- =========================================================
-- Políticas
-- =========================================================

create policy "admins can create round assignments" on public.round_assignments as PERMISSIVE for INSERT to authenticated
  with check ((EXISTS ( SELECT 1
   FROM rounds r
  WHERE ((r.id = round_assignments.round_id) AND (r.status = 'scheduled'::text) AND private.current_player_is_group_admin(r.group_id) AND private.player_is_active_group_member(r.group_id, round_assignments.player_id)))));

create policy "admins can create round player stats" on public.round_player_stats as PERMISSIVE for INSERT to authenticated
  with check (((updated_by = private.current_player_id()) AND (EXISTS ( SELECT 1
   FROM rounds r
  WHERE ((r.id = round_player_stats.round_id) AND (r.status = 'scheduled'::text) AND (now() >= r.results_open_at) AND private.current_player_is_group_admin(r.group_id))))));

create policy "admins can create round result" on public.round_results as PERMISSIVE for INSERT to authenticated
  with check (((updated_by = private.current_player_id()) AND (EXISTS ( SELECT 1
   FROM rounds r
  WHERE ((r.id = round_results.round_id) AND (r.status = 'scheduled'::text) AND (now() >= r.results_open_at) AND private.current_player_is_group_admin(r.group_id))))));

create policy "admins can update round assignments" on public.round_assignments as PERMISSIVE for UPDATE to authenticated
  using ((EXISTS ( SELECT 1
   FROM rounds r
  WHERE ((r.id = round_assignments.round_id) AND private.current_player_is_group_admin(r.group_id)))))
  with check ((EXISTS ( SELECT 1
   FROM rounds r
  WHERE ((r.id = round_assignments.round_id) AND (r.status = 'scheduled'::text) AND private.current_player_is_group_admin(r.group_id) AND private.player_is_active_group_member(r.group_id, round_assignments.player_id)))));

create policy "admins can update round player stats" on public.round_player_stats as PERMISSIVE for UPDATE to authenticated
  using ((EXISTS ( SELECT 1
   FROM rounds r
  WHERE ((r.id = round_player_stats.round_id) AND private.current_player_is_group_admin(r.group_id)))))
  with check (((updated_by = private.current_player_id()) AND (EXISTS ( SELECT 1
   FROM rounds r
  WHERE ((r.id = round_player_stats.round_id) AND (r.status = 'scheduled'::text) AND (now() >= r.results_open_at) AND private.current_player_is_group_admin(r.group_id))))));

create policy "admins can update round result" on public.round_results as PERMISSIVE for UPDATE to authenticated
  using ((EXISTS ( SELECT 1
   FROM rounds r
  WHERE ((r.id = round_results.round_id) AND private.current_player_is_group_admin(r.group_id)))))
  with check (((updated_by = private.current_player_id()) AND (EXISTS ( SELECT 1
   FROM rounds r
  WHERE ((r.id = round_results.round_id) AND (r.status = 'scheduled'::text) AND (now() >= r.results_open_at) AND private.current_player_is_group_admin(r.group_id))))));

create policy "group members can read active group players" on public.players as PERMISSIVE for SELECT to authenticated
  using ((id IN ( SELECT private.current_player_group_player_ids() AS current_player_group_player_ids)));

create policy "group members can read active roster" on public.group_members as PERMISSIVE for SELECT to authenticated
  using (((active = true) AND (group_id IN ( SELECT private.current_player_group_ids() AS current_player_group_ids))));

create policy "group members can read group rounds" on public.rounds as PERMISSIVE for SELECT to authenticated
  using ((group_id IN ( SELECT private.current_player_group_ids() AS current_player_group_ids)));

create policy "group members can read round assignments" on public.round_assignments as PERMISSIVE for SELECT to authenticated
  using ((EXISTS ( SELECT 1
   FROM rounds r
  WHERE ((r.id = round_assignments.round_id) AND (r.group_id IN ( SELECT private.current_player_group_ids() AS current_player_group_ids))))));

create policy "group members can read round confirmations" on public.round_confirmations as PERMISSIVE for SELECT to authenticated
  using ((EXISTS ( SELECT 1
   FROM rounds r
  WHERE ((r.id = round_confirmations.round_id) AND (r.group_id IN ( SELECT private.current_player_group_ids() AS current_player_group_ids))))));

create policy "group members can read round player stats" on public.round_player_stats as PERMISSIVE for SELECT to authenticated
  using ((EXISTS ( SELECT 1
   FROM rounds r
  WHERE ((r.id = round_player_stats.round_id) AND (r.group_id IN ( SELECT private.current_player_group_ids() AS current_player_group_ids))))));

create policy "group members can read round result" on public.round_results as PERMISSIVE for SELECT to authenticated
  using ((EXISTS ( SELECT 1
   FROM rounds r
  WHERE ((r.id = round_results.round_id) AND (r.group_id IN ( SELECT private.current_player_group_ids() AS current_player_group_ids))))));

create policy "players can create own confirmation" on public.round_confirmations as PERMISSIVE for INSERT to authenticated
  with check (((player_id = private.current_player_id()) AND (EXISTS ( SELECT 1
   FROM rounds r
  WHERE ((r.id = round_confirmations.round_id) AND (r.group_id IN ( SELECT private.current_player_group_ids() AS current_player_group_ids)) AND (r.status = 'scheduled'::text) AND (now() >= r.confirmation_opens_at) AND (now() <= r.confirmation_closes_at))))));

create policy "players can create own evaluations" on public.round_evaluations as PERMISSIVE for INSERT to authenticated
  with check (((evaluator_id = private.current_player_id()) AND (evaluator_id <> evaluated_player_id) AND (EXISTS ( SELECT 1
   FROM rounds r
  WHERE ((r.id = round_evaluations.round_id) AND (r.status = 'scheduled'::text) AND (now() >= r.results_open_at) AND (now() <= r.evaluation_closes_at) AND (r.evaluation_closed_at IS NULL))))));

create policy "players can read own evaluations" on public.round_evaluations as PERMISSIVE for SELECT to authenticated
  using ((evaluator_id = private.current_player_id()));

create policy "players can read own groups" on public.groups as PERMISSIVE for SELECT to authenticated
  using ((EXISTS ( SELECT 1
   FROM group_members
  WHERE ((group_members.group_id = groups.id) AND (group_members.active = true) AND (group_members.player_id = ( SELECT players.id
           FROM players
          WHERE (players.auth_user_id = ( SELECT auth.uid() AS uid))))))));

create policy "players can read own memberships" on public.group_members as PERMISSIVE for SELECT to authenticated
  using ((player_id = ( SELECT players.id
   FROM players
  WHERE (players.auth_user_id = ( SELECT auth.uid() AS uid)))));

create policy "players can read own profile" on public.players as PERMISSIVE for SELECT to authenticated
  using ((( SELECT auth.uid() AS uid) = auth_user_id));

create policy "players can update own confirmation" on public.round_confirmations as PERMISSIVE for UPDATE to authenticated
  using ((player_id = private.current_player_id()))
  with check (((player_id = private.current_player_id()) AND (EXISTS ( SELECT 1
   FROM rounds r
  WHERE ((r.id = round_confirmations.round_id) AND (r.group_id IN ( SELECT private.current_player_group_ids() AS current_player_group_ids)) AND (r.status = 'scheduled'::text) AND (now() >= r.confirmation_opens_at) AND (now() <= r.confirmation_closes_at))))));

create policy "players can update own evaluations" on public.round_evaluations as PERMISSIVE for UPDATE to authenticated
  using ((evaluator_id = private.current_player_id()))
  with check (((evaluator_id = private.current_player_id()) AND (evaluator_id <> evaluated_player_id) AND (EXISTS ( SELECT 1
   FROM rounds r
  WHERE ((r.id = round_evaluations.round_id) AND (r.status = 'scheduled'::text) AND (now() >= r.results_open_at) AND (now() <= r.evaluation_closes_at) AND (r.evaluation_closed_at IS NULL))))));

-- =========================================================
-- Permissões de execução
-- =========================================================

revoke execute on function public.close_round_evaluation(uuid) from public, anon;
grant execute on function public.close_round_evaluation(uuid) to authenticated;
revoke execute on function public.ensure_group_active_round(uuid) from public, anon;
grant execute on function public.ensure_group_active_round(uuid) to authenticated;
revoke execute on function public.get_group_evaluation_ranking(uuid) from public, anon;
grant execute on function public.get_group_evaluation_ranking(uuid) to authenticated;
revoke execute on function public.get_group_round_history(uuid) from public, anon;
grant execute on function public.get_group_round_history(uuid) to authenticated;
revoke execute on function public.get_player_group_stats(uuid,uuid) from public, anon;
grant execute on function public.get_player_group_stats(uuid,uuid) to authenticated;
revoke execute on function public.get_round_evaluation_summary(uuid) from public, anon;
grant execute on function public.get_round_evaluation_summary(uuid) to authenticated;
grant execute on function private.current_player_group_ids() to authenticated;
grant execute on function private.current_player_group_player_ids() to authenticated;
grant execute on function private.current_player_id() to authenticated;
grant execute on function private.current_player_is_group_admin(uuid) to authenticated;
grant execute on function private.player_is_active_group_member(uuid,uuid) to authenticated;
