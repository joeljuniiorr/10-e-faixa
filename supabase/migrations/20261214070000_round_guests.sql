-- 10 e Faixa: avulsos e lista de espera.
--
-- * Avulso é um jogador sem conta que joga uma rodada só. Ele vira uma linha
--   em players (sem auth_user_id e sem group_members, então não entra na
--   lista de mensalistas nem nos rankings) e uma linha em round_guests.
-- * Qualquer mensalista ativo leva até 3 avulsos por rodada (no máximo 20
--   no total). Quem levou ou o admin tira, até abrir os resultados.
-- * groups.max_players define as vagas. A lista de espera não é gravada:
--   o app ordena os avulsos por ordem de chegada e só os que cabem nas
--   vagas que sobram dos mensalistas confirmados ficam "dentro".
-- * Avulso da rodada pode entrar nos times, no jogo ao vivo e nas
--   estatísticas daquela rodada.

alter table public.groups
  add column if not exists max_players smallint not null default 18;

alter table public.groups
  drop constraint if exists groups_max_players_range;

alter table public.groups
  add constraint groups_max_players_range check (max_players between 6 and 40);

create table if not exists public.round_guests (
  round_id uuid not null references public.rounds(id) on delete cascade,
  player_id uuid not null references public.players(id) on delete cascade,
  added_by uuid references public.players(id) on delete set null,
  created_at timestamp with time zone not null default now(),
  primary key (round_id, player_id)
);

create index if not exists round_guests_player_idx on public.round_guests (player_id);

alter table public.round_guests enable row level security;

revoke all on table public.round_guests from anon, authenticated;
grant select on table public.round_guests to authenticated;

drop policy if exists "group members can read round guests" on public.round_guests;
create policy "group members can read round guests" on public.round_guests
  for select to authenticated
  using (exists (
    select 1
    from public.rounds r
    where r.id = round_guests.round_id
      and r.group_id in (select private.current_player_group_ids())
  ));

-- Pode jogar a rodada: mensalista ativo do grupo ou avulso daquela rodada.
create or replace function private.player_can_play_round(target_round_id uuid, target_player_id uuid)
 returns boolean
 language sql
 stable security definer
 set search_path to ''
as $function$
  select exists (
    select 1
    from public.rounds r
    join public.group_members gm on gm.group_id = r.group_id
    where r.id = target_round_id
      and gm.player_id = target_player_id
      and gm.active = true
  ) or exists (
    select 1
    from public.round_guests g
    where g.round_id = target_round_id
      and g.player_id = target_player_id
  );
$function$;

revoke execute on function private.player_can_play_round(uuid, uuid) from public, anon;
grant execute on function private.player_can_play_round(uuid, uuid) to authenticated;

-- Avulsos das rodadas dos meus grupos (para ler o nome deles em players).
create or replace function private.current_player_guest_player_ids()
 returns setof uuid
 language sql
 stable security definer
 set search_path to ''
as $function$
  select distinct g.player_id
  from public.round_guests g
  join public.rounds r on r.id = g.round_id
  where r.group_id in (select private.current_player_group_ids());
$function$;

revoke execute on function private.current_player_guest_player_ids() from public, anon;
grant execute on function private.current_player_guest_player_ids() to authenticated;

drop policy if exists "group members can read round guest players" on public.players;
create policy "group members can read round guest players" on public.players
  for select to authenticated
  using (id in (select private.current_player_guest_player_ids()));

-- Times: avulso da rodada também pode ser escalado.
drop policy if exists "admins can create round assignments" on public.round_assignments;
create policy "admins can create round assignments" on public.round_assignments as PERMISSIVE for INSERT to authenticated
  with check ((EXISTS ( SELECT 1
   FROM public.rounds r
  WHERE ((r.id = round_assignments.round_id) AND (r.status = 'scheduled'::text) AND private.current_player_is_group_admin(r.group_id) AND private.player_can_play_round(r.id, round_assignments.player_id)))));

drop policy if exists "admins can update round assignments" on public.round_assignments;
create policy "admins can update round assignments" on public.round_assignments as PERMISSIVE for UPDATE to authenticated
  using ((EXISTS ( SELECT 1
   FROM public.rounds r
  WHERE ((r.id = round_assignments.round_id) AND private.current_player_is_group_admin(r.group_id)))))
  with check ((EXISTS ( SELECT 1
   FROM public.rounds r
  WHERE ((r.id = round_assignments.round_id) AND (r.status = 'scheduled'::text) AND private.current_player_is_group_admin(r.group_id) AND private.player_can_play_round(r.id, round_assignments.player_id)))));

create or replace function public.admin_save_round_lineup(
  target_round_id uuid,
  lineup jsonb
)
 returns integer
 language plpgsql
 volatile
 security definer
 set search_path to ''
as $function$
declare
  target_round public.rounds%rowtype;
  saved_count integer;
  distinct_count integer;
begin
  select * into target_round
  from public.rounds
  where id = target_round_id;

  if not found then
    raise exception 'Rodada não encontrada.'
      using errcode = 'P0002';
  end if;

  if not private.current_player_is_group_admin(target_round.group_id) then
    raise exception 'Só o administrador do grupo pode montar os times.'
      using errcode = '42501';
  end if;

  if target_round.status <> 'scheduled' then
    raise exception 'Esta rodada não está mais aberta para mudar os times.'
      using errcode = '22023';
  end if;

  if now() >= target_round.results_open_at then
    raise exception 'Os resultados já foram liberados. Agora só dá para trocar jogadores de lugar.'
      using errcode = '22023';
  end if;

  if lineup is null or jsonb_typeof(lineup) <> 'array' then
    raise exception 'Formação inválida.'
      using errcode = '22023';
  end if;

  begin
    select count(*), count(distinct r.player_id)
      into saved_count, distinct_count
    from jsonb_to_recordset(lineup) as r(player_id uuid, team text, position text);
  exception
    when invalid_text_representation then
      raise exception 'Formação inválida.'
        using errcode = '22023';
  end;

  if saved_count <> distinct_count then
    raise exception 'Um jogador apareceu duas vezes na formação.'
      using errcode = '22023';
  end if;

  if exists (
    select 1
    from jsonb_to_recordset(lineup) as r(player_id uuid, team text, position text)
    where r.player_id is null
       or r.team is null or r.team not in ('blue', 'black')
       or r.position is null or r.position not in ('line', 'reserve', 'goalkeeper')
  ) then
    raise exception 'Time ou posição inválida.'
      using errcode = '22023';
  end if;

  if exists (
    select 1
    from jsonb_to_recordset(lineup) as r(player_id uuid, team text, position text)
    where not private.player_can_play_round(target_round_id, r.player_id)
  ) then
    raise exception 'Só mensalistas ativos e avulsos da rodada podem entrar nos times.'
      using errcode = '22023';
  end if;

  if exists (
    select 1
    from jsonb_to_recordset(lineup) as r(player_id uuid, team text, position text)
    where r.position = 'goalkeeper'
    group by r.team
    having count(*) > 1
  ) then
    raise exception 'Cada time pode ter no máximo um goleiro.'
      using errcode = '22023';
  end if;

  delete from public.round_assignments ra
  where ra.round_id = target_round_id
    and not exists (
      select 1
      from jsonb_to_recordset(lineup) as r(player_id uuid, team text, position text)
      where r.player_id = ra.player_id
    );

  insert into public.round_assignments (round_id, player_id, team, position, updated_at)
  select target_round_id, r.player_id, r.team, r.position, now()
  from jsonb_to_recordset(lineup) as r(player_id uuid, team text, position text)
  on conflict (round_id, player_id) do update
    set team = excluded.team,
        position = excluded.position,
        updated_at = excluded.updated_at;

  return saved_count;
end;
$function$;

revoke execute on function public.admin_save_round_lineup(uuid, jsonb) from public, anon;
grant execute on function public.admin_save_round_lineup(uuid, jsonb) to authenticated;


create or replace function public.add_round_guest(target_round_id uuid, guest_name text)
 returns uuid
 language plpgsql
 volatile
 security definer
 set search_path to ''
as $function$
declare
  target_round public.rounds%rowtype;
  caller_player_id uuid := private.current_player_id();
  cleaned_name text := regexp_replace(btrim(coalesce(guest_name, '')), '[[:space:]]+', ' ', 'g');
  new_player_id uuid;
begin
  select * into target_round
  from public.rounds
  where id = target_round_id;

  if not found then
    raise exception 'Rodada não encontrada.'
      using errcode = 'P0002';
  end if;

  if caller_player_id is null
     or not private.player_is_active_group_member(target_round.group_id, caller_player_id) then
    raise exception 'Só mensalistas do grupo podem levar avulsos.'
      using errcode = '42501';
  end if;

  if target_round.status <> 'scheduled' or now() >= target_round.ends_at then
    raise exception 'Esta rodada já passou.'
      using errcode = '22023';
  end if;

  if char_length(cleaned_name) < 2 or char_length(cleaned_name) > 40 then
    raise exception 'O nome do avulso precisa ter de 2 a 40 letras.'
      using errcode = '22023';
  end if;

  if (select count(*) from public.round_guests g
      where g.round_id = target_round_id and g.added_by = caller_player_id) >= 3 then
    raise exception 'Cada um leva no máximo 3 avulsos por rodada.'
      using errcode = '22023';
  end if;

  if (select count(*) from public.round_guests g where g.round_id = target_round_id) >= 20 then
    raise exception 'A lista de avulsos desta rodada está cheia.'
      using errcode = '22023';
  end if;

  insert into public.players (name)
  values (cleaned_name)
  returning id into new_player_id;

  insert into public.round_guests (round_id, player_id, added_by)
  values (target_round_id, new_player_id, caller_player_id);

  return new_player_id;
end;
$function$;

revoke execute on function public.add_round_guest(uuid, text) from public, anon;
grant execute on function public.add_round_guest(uuid, text) to authenticated;

create or replace function public.remove_round_guest(target_round_id uuid, target_player_id uuid)
 returns void
 language plpgsql
 volatile
 security definer
 set search_path to ''
as $function$
declare
  target_round public.rounds%rowtype;
  guest public.round_guests%rowtype;
  caller_player_id uuid := private.current_player_id();
begin
  select * into target_round
  from public.rounds
  where id = target_round_id;

  if not found then
    raise exception 'Rodada não encontrada.'
      using errcode = 'P0002';
  end if;

  select * into guest
  from public.round_guests
  where round_id = target_round_id
    and player_id = target_player_id;

  if not found then
    raise exception 'Avulso não encontrado nesta rodada.'
      using errcode = 'P0002';
  end if;

  if caller_player_id is null
     or not (
       guest.added_by = caller_player_id
       or private.current_player_is_group_admin(target_round.group_id)
     ) then
    raise exception 'Só quem levou o avulso ou o administrador pode tirar.'
      using errcode = '42501';
  end if;

  if now() >= target_round.results_open_at then
    raise exception 'O jogo já aconteceu: o avulso fica no histórico da rodada.'
      using errcode = '22023';
  end if;

  if exists (
    select 1 from public.round_match_events e
    where e.round_id = target_round_id
      and (e.player_id = target_player_id or e.assist_player_id = target_player_id)
  ) then
    raise exception 'O avulso já tem lance no jogo ao vivo. Apague o lance antes.'
      using errcode = '22023';
  end if;

  delete from public.round_assignments
  where round_id = target_round_id
    and player_id = target_player_id;

  delete from public.round_guests
  where round_id = target_round_id
    and player_id = target_player_id;

  -- O cadastro do avulso só some se ele não estiver em mais nada.
  if not exists (select 1 from public.round_guests g where g.player_id = target_player_id)
     and not exists (select 1 from public.group_members gm where gm.player_id = target_player_id)
     and not exists (select 1 from public.round_assignments a where a.player_id = target_player_id) then
    delete from public.players
    where id = target_player_id
      and auth_user_id is null;
  end if;
end;
$function$;

revoke execute on function public.remove_round_guest(uuid, uuid) from public, anon;
grant execute on function public.remove_round_guest(uuid, uuid) to authenticated;

create or replace function public.admin_set_max_players(target_group_id uuid, new_max_players integer)
 returns smallint
 language plpgsql
 volatile
 security definer
 set search_path to ''
as $function$
declare
  saved smallint;
begin
  if not private.current_player_is_group_admin(target_group_id) then
    raise exception 'Só o administrador do grupo pode mudar as vagas.'
      using errcode = '42501';
  end if;

  if new_max_players is null or new_max_players < 6 or new_max_players > 40 then
    raise exception 'As vagas precisam ficar entre 6 e 40.'
      using errcode = '22023';
  end if;

  update public.groups
     set max_players = new_max_players
   where id = target_group_id
  returning max_players into saved;

  return saved;
end;
$function$;

revoke execute on function public.admin_set_max_players(uuid, integer) from public, anon;
grant execute on function public.admin_set_max_players(uuid, integer) to authenticated;
