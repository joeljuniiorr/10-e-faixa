-- 10 e Faixa: evolução do jogador rodada a rodada.
--
-- Devolve, para cada rodada com placar em que o jogador esteve nos times,
-- o time, o resultado, os números dele e a média de notas. A média segue a
-- mesma regra do resumo de avaliações: só depois que a janela fecha e com
-- pelo menos 3 notas (para ninguém descobrir quem deu qual nota).

create or replace function public.get_player_round_history(
  target_group_id uuid,
  target_player_id uuid
)
 returns table(
   round_id uuid,
   scheduled_at timestamp with time zone,
   team text,
   "position" text,
   blue_score integer,
   black_score integer,
   goals integer,
   assists integer,
   goalkeeper_saves integer,
   average_rating numeric,
   ratings_count bigint
 )
 language plpgsql
 stable
 security definer
 set search_path to ''
as $function$
begin
  if target_group_id not in (select private.current_player_group_ids()) then
    return;
  end if;

  if not exists (
    select 1 from public.group_members gm
    where gm.group_id = target_group_id
      and gm.player_id = target_player_id
  ) then
    return;
  end if;

  return query
  select
    r.id,
    r.scheduled_at,
    ra.team,
    ra.position,
    rr.blue_score,
    rr.black_score,
    coalesce(rps.goals, 0),
    coalesce(rps.assists, 0),
    coalesce(rps.goalkeeper_saves, 0),
    case
      when ev.closed and ev.ratings >= 3 then round(ev.average, 2)
      else null
    end,
    case when ev.closed then ev.ratings else null end
  from public.round_assignments ra
  join public.rounds r on r.id = ra.round_id
  join public.round_results rr on rr.round_id = ra.round_id
  left join public.round_player_stats rps
    on rps.round_id = ra.round_id and rps.player_id = ra.player_id
  cross join lateral (
    select
      (r.evaluation_closed_at is not null or now() >= r.evaluation_closes_at) as closed,
      count(re.rating)::bigint as ratings,
      avg(re.rating)::numeric as average
    from public.round_evaluations re
    where re.round_id = r.id
      and re.evaluated_player_id = target_player_id
  ) ev
  where ra.player_id = target_player_id
    and r.group_id = target_group_id
    and r.status <> 'cancelled'
  order by r.scheduled_at asc;
end;
$function$;

revoke execute on function public.get_player_round_history(uuid, uuid) from public, anon;
grant execute on function public.get_player_round_history(uuid, uuid) to authenticated;
