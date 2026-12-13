-- 10 e Faixa: Entrega 6.4, ranking de estatísticas acumuladas do grupo.
--
-- Uma linha por mensalista ativo, com jogos, vitórias, empates, derrotas,
-- gols, assistências e defesas somados de todas as rodadas com placar
-- registrado (mesma regra de get_player_group_stats).

create or replace function public.get_group_stats_ranking(target_group_id uuid)
 returns table(
   player_id uuid,
   player_name text,
   matches_played bigint,
   wins bigint,
   draws bigint,
   losses bigint,
   goals bigint,
   assists bigint,
   goalkeeper_saves bigint
 )
 language plpgsql
 stable
 security definer
 set search_path to ''
as $function$
begin
  if target_group_id not in (
    select private.current_player_group_ids()
  ) then
    return;
  end if;

  return query
  with played as (
    select
      ra.player_id,
      ra.team,
      rr.blue_score,
      rr.black_score,
      coalesce(rps.goals, 0) as goals,
      coalesce(rps.assists, 0) as assists,
      coalesce(rps.goalkeeper_saves, 0) as goalkeeper_saves
    from public.round_assignments ra
    join public.rounds r
      on r.id = ra.round_id
    join public.round_results rr
      on rr.round_id = ra.round_id
    left join public.round_player_stats rps
      on rps.round_id = ra.round_id
      and rps.player_id = ra.player_id
    where r.group_id = target_group_id
      and r.status <> 'cancelled'
  )
  select
    p.id,
    coalesce(p.nickname, p.name),
    count(pl.player_id)::bigint,
    count(*) filter (
      where (pl.team = 'blue' and pl.blue_score > pl.black_score)
         or (pl.team = 'black' and pl.black_score > pl.blue_score)
    )::bigint,
    count(*) filter (
      where pl.player_id is not null
        and pl.blue_score = pl.black_score
    )::bigint,
    count(*) filter (
      where (pl.team = 'blue' and pl.blue_score < pl.black_score)
         or (pl.team = 'black' and pl.black_score < pl.blue_score)
    )::bigint,
    coalesce(sum(pl.goals), 0)::bigint,
    coalesce(sum(pl.assists), 0)::bigint,
    coalesce(sum(pl.goalkeeper_saves), 0)::bigint
  from public.group_members gm
  join public.players p
    on p.id = gm.player_id
  left join played pl
    on pl.player_id = gm.player_id
  where gm.group_id = target_group_id
    and gm.active = true
  group by p.id, p.nickname, p.name;
end;
$function$;

revoke execute on function public.get_group_stats_ranking(uuid) from public, anon;
grant execute on function public.get_group_stats_ranking(uuid) to authenticated;
