-- 10 e Faixa: administrador monta os times da rodada de uma vez.
--
-- Antes só dava para trocar dois jogadores de lugar, e quem não estava na
-- formação inicial (fixa por nome) não entrava. Agora o admin envia a
-- formação completa e a função:
--   * confere se ele é admin do grupo da rodada;
--   * só aceita rodada agendada e antes de abrir resultados (depois disso
--     já existem estatísticas e avaliações presas à formação);
--   * valida time, posição, mensalista ativo, repetição e no máximo um
--     goleiro por time;
--   * tira quem saiu e grava quem entrou, tudo na mesma transação.
--
-- Formato de lineup: [{"player_id": "...", "team": "blue", "position": "line"}, ...]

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
    where not private.player_is_active_group_member(target_round.group_id, r.player_id)
  ) then
    raise exception 'Só mensalistas ativos do grupo podem entrar nos times.'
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
