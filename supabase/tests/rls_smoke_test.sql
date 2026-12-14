-- 10 e Faixa: teste de fumaça das regras de segurança (RLS) e RPCs.
--
-- Roda tudo dentro de uma transação e desfaz no final (ROLLBACK),
-- então NÃO deixa dados no banco. Use apenas em banco local/staging,
-- nunca em produção.
--
-- Como rodar (banco local do Supabase CLI):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/rls_smoke_test.sql
-- Se terminar com "TODOS OS TESTES PASSARAM", está tudo certo.

\set QUIET on
\pset tuples_only on
\pset format unaligned

begin;

-- ---------- Dados de teste (como postgres, ignorando RLS) ----------
insert into auth.users (id) values
  ('00000000-0000-0000-0000-00000000000a'),
  ('00000000-0000-0000-0000-00000000000b'),
  ('00000000-0000-0000-0000-00000000000c'),
  ('00000000-0000-0000-0000-00000000000d'),
  ('00000000-0000-0000-0000-0000000000ff'),
  ('00000000-0000-0000-0000-0000000000e1'),
  ('00000000-0000-0000-0000-0000000000e2');

insert into public.players (id, auth_user_id, name) values
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'Admin'),
  ('10000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'Bruno'),
  ('10000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-00000000000c', 'Caio'),
  ('10000000-0000-0000-0000-00000000000d', '00000000-0000-0000-0000-00000000000d', 'Davi'),
  ('10000000-0000-0000-0000-0000000000ff', '00000000-0000-0000-0000-0000000000ff', 'Forasteiro'),
  ('10000000-0000-0000-0000-0000000000e1', null, 'Edu'),
  ('10000000-0000-0000-0000-0000000000e2', null, 'Gil');

insert into public.groups (id, name, created_by) values
  ('20000000-0000-0000-0000-000000000001', 'Grupo Teste', '10000000-0000-0000-0000-00000000000a'),
  ('20000000-0000-0000-0000-000000000002', 'Outro Grupo', '10000000-0000-0000-0000-0000000000ff');

insert into public.group_members (group_id, player_id, role) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-00000000000a', 'admin'),
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-00000000000b', 'member'),
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-00000000000c', 'member'),
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-00000000000d', 'member'),
  ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-0000000000ff', 'admin'),
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-0000000000e1', 'member'),
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-0000000000e2', 'member');

-- Rodada passada: resultado e avaliações abertos agora
insert into public.rounds (id, group_id, scheduled_at, ends_at, confirmation_opens_at,
  confirmation_closes_at, results_open_at, evaluation_closes_at) values
  ('30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001',
   now() - interval '2 hours', now() - interval '1 hour', now() - interval '6 days',
   now() - interval '6 hours', now() - interval '1 hour', now() + interval '1 day');

-- Rodada futura: confirmação aberta agora
insert into public.rounds (id, group_id, scheduled_at, ends_at, confirmation_opens_at,
  confirmation_closes_at, results_open_at, evaluation_closes_at) values
  ('30000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001',
   now() + interval '6 days', now() + interval '6 days 1 hour', now() - interval '1 hour',
   now() + interval '5 days', now() + interval '6 days 1 hour', now() + interval '7 days');

insert into public.round_assignments (round_id, player_id, team, position) values
  ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-00000000000a', 'blue', 'line'),
  ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-00000000000b', 'blue', 'goalkeeper'),
  ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-00000000000c', 'black', 'line'),
  ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-00000000000d', 'black', 'goalkeeper');

-- Helper: troca o usuário "logado" (como o Supabase faz com o JWT)
create function pg_temp.login(auth_id uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', auth_id, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;

create function pg_temp.logout() returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
end $$;

create function pg_temp.expect_error(stmt text, label text) returns void language plpgsql as $$
begin
  begin
    execute stmt;
  exception when others then
    raise notice 'ok: % (bloqueado: %)', label, sqlerrm;
    return;
  end;
  raise exception 'FALHOU: % deveria ter sido bloqueado', label;
end $$;

create function pg_temp.expect(cond boolean, label text) returns void language plpgsql as $$
begin
  if cond is distinct from true then
    raise exception 'FALHOU: %', label;
  end if;
  raise notice 'ok: %', label;
end $$;

-- ---------- Membro comum (Bruno) ----------
select pg_temp.login('00000000-0000-0000-0000-00000000000b');

insert into public.round_confirmations (round_id, player_id, status)
values ('30000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-00000000000b', 'inside');
select pg_temp.expect(true, 'membro confirma a própria presença');

select pg_temp.expect_error($$
  insert into public.round_confirmations (round_id, player_id, status)
  values ('30000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-00000000000c', 'inside')
$$, 'membro confirmar presença de outro jogador');

select pg_temp.expect_error($$
  insert into public.round_confirmations (round_id, player_id, status)
  values ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-00000000000b', 'inside')
$$, 'confirmar presença fora da janela');

select pg_temp.expect_error($$
  insert into public.round_results (round_id, blue_score, black_score, updated_by)
  values ('30000000-0000-0000-0000-000000000001', 9, 0, '10000000-0000-0000-0000-00000000000b')
$$, 'membro registrar placar');

update public.round_assignments set team = 'black'
where round_id = '30000000-0000-0000-0000-000000000001';
select pg_temp.expect(
  (select count(*) from public.round_assignments
   where round_id = '30000000-0000-0000-0000-000000000001' and team = 'blue') = 2,
  'membro não consegue alterar a formação');

select pg_temp.expect_error($$
  select public.close_round_evaluation('30000000-0000-0000-0000-000000000001')
$$, 'membro encerrar avaliações');

insert into public.round_evaluations (round_id, evaluator_id, evaluated_player_id, rating)
values ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-00000000000c', 7.5);
select pg_temp.expect(true, 'participante avalia outro participante');

select pg_temp.expect_error($$
  insert into public.round_evaluations (round_id, evaluator_id, evaluated_player_id, rating)
  values ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-00000000000b', 10)
$$, 'autoavaliação');

select pg_temp.expect_error($$
  insert into public.round_evaluations (round_id, evaluator_id, evaluated_player_id, rating)
  values ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-00000000000d', 7.3)
$$, 'nota fora do passo de 0,5');

select pg_temp.expect_error($$
  insert into public.round_evaluations (round_id, evaluator_id, evaluated_player_id, rating)
  values ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-00000000000c', '10000000-0000-0000-0000-00000000000d', 2)
$$, 'avaliar em nome de outro jogador');

select pg_temp.logout();

-- ---------- Outro membro (Caio) não vê votos de terceiros ----------
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
select pg_temp.expect(
  (select count(*) from public.round_evaluations) = 0,
  'votos individuais de terceiros ficam ocultos');
select pg_temp.expect(
  (select count(*) from public.get_round_evaluation_summary('30000000-0000-0000-0000-000000000001')) = 0,
  'resumo de notas só aparece depois que a janela fecha');
select pg_temp.logout();

-- ---------- Admin ----------
select pg_temp.login('00000000-0000-0000-0000-00000000000a');

insert into public.round_results (round_id, blue_score, black_score, updated_by)
values ('30000000-0000-0000-0000-000000000001', 5, 3, '10000000-0000-0000-0000-00000000000a');
select pg_temp.expect(true, 'admin registra placar');

insert into public.round_player_stats (round_id, player_id, goals, assists, updated_by)
values ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-00000000000a', 2, 1, '10000000-0000-0000-0000-00000000000a');
select pg_temp.expect(true, 'admin registra gols e assistências');

select pg_temp.expect(
  (select (matches_played, wins, draws, losses, goals, assists)
          = (1::bigint, 1::bigint, 0::bigint, 0::bigint, 2::bigint, 1::bigint)
   from public.get_player_group_stats('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-00000000000a')),
  'estatísticas do admin: 1 jogo, 1 vitória, 2 gols, 1 assistência');

select pg_temp.expect(
  (select losses = 1 from public.get_player_group_stats('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-00000000000c')),
  'derrota calculada para quem estava no time perdedor');

select pg_temp.expect(
  public.close_round_evaluation('30000000-0000-0000-0000-000000000001') is not null,
  'admin encerra avaliações');

select pg_temp.expect(
  (select ratings_count = 1 and average_rating is null
   from public.get_round_evaluation_summary('30000000-0000-0000-0000-000000000001')
   where evaluated_player_id = '10000000-0000-0000-0000-00000000000c'),
  'média escondida com menos de 3 avaliações');

select pg_temp.logout();

-- ---------- Jogador de outro grupo ----------
select pg_temp.login('00000000-0000-0000-0000-0000000000ff');
select pg_temp.expect(
  (select count(*) from public.players) = 1,
  'jogador de outro grupo só enxerga o próprio perfil');
select pg_temp.expect(
  (select count(*) from public.rounds) = 0
  and (select count(*) from public.round_results) = 0,
  'jogador de outro grupo não vê rodadas nem placares');
select pg_temp.expect(
  (select count(*) from public.get_player_group_stats('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-00000000000a')) = 0,
  'jogador de outro grupo não vê estatísticas');
select pg_temp.expect_error($$
  select public.ensure_group_active_round('20000000-0000-0000-0000-000000000001')
$$, 'criar rodada em grupo alheio');
select pg_temp.logout();

-- ---------- Visitante sem login ----------
set local role anon;
select pg_temp.expect(
  (select count(*) from public.players) = 0,
  'visitante sem login não lê jogadores');
select pg_temp.expect_error($$
  select public.get_group_round_history('20000000-0000-0000-0000-000000000001')
$$, 'visitante sem login chamar RPC');
reset role;

-- ---------- Convites ----------
select pg_temp.login('00000000-0000-0000-0000-00000000000b');
select pg_temp.expect_error($$
  select public.create_group_invite('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-0000000000e1')
$$, 'membro comum gerar convite');
select pg_temp.expect_error($$ select count(*) from public.group_invites $$,
  'ler a tabela de convites diretamente');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-00000000000a');
select pg_temp.expect_error($$
  select public.create_group_invite('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-00000000000d')
$$, 'convidar jogador que já tem conta');
select pg_temp.expect_error($$
  select public.create_group_invite('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-0000000000ff')
$$, 'convidar jogador de outro grupo');
select public.create_group_invite('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-0000000000e1') as invite_token \gset
select pg_temp.expect(
  public.create_group_invite('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-0000000000e1') = :'invite_token'::uuid,
  'gerar de novo reaproveita o convite válido');
select pg_temp.logout();

set local role anon;
select pg_temp.expect(
  (select status = 'valid' and player_name = 'Edu' and group_name = 'Grupo Teste'
   from public.get_group_invite(:'invite_token')),
  'visitante vê para quem é o convite');
select pg_temp.expect(
  (select status = 'not_found' from public.get_group_invite('99999999-9999-9999-9999-999999999999')),
  'convite inexistente responde not_found');
select pg_temp.expect_error(format('select public.accept_group_invite(%L)', :'invite_token'),
  'visitante sem login aceitar convite');
reset role;

select pg_temp.login('00000000-0000-0000-0000-00000000000b');
select pg_temp.expect_error(format('select public.accept_group_invite(%L)', :'invite_token'),
  'conta já ligada a um jogador aceitar outro convite');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-0000000000e1');
select pg_temp.expect(
  public.accept_group_invite(:'invite_token') = '10000000-0000-0000-0000-0000000000e1',
  'conta nova aceita o convite e vira o jogador Edu');
select pg_temp.expect(
  public.accept_group_invite(:'invite_token') = '10000000-0000-0000-0000-0000000000e1',
  'aceitar de novo com a mesma conta não dá erro');
select pg_temp.expect(
  (select count(*) from public.rounds) = 2,
  'depois de aceitar, Edu enxerga as rodadas do grupo');
select pg_temp.expect(
  (select status = 'used' from public.get_group_invite(:'invite_token')),
  'convite usado aparece como used');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-0000000000e2');
select pg_temp.expect_error(format('select public.accept_group_invite(%L)', :'invite_token'),
  'outra conta reutilizar convite já usado');
select pg_temp.logout();

insert into public.group_invites (token, group_id, player_id, created_by, created_at, expires_at)
values ('40000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001',
        '10000000-0000-0000-0000-0000000000e2', '10000000-0000-0000-0000-00000000000a',
        now() - interval '20 days', now() - interval '6 days');

select pg_temp.login('00000000-0000-0000-0000-0000000000e2');
select pg_temp.expect(
  (select status = 'expired' from public.get_group_invite('40000000-0000-0000-0000-000000000001')),
  'convite vencido aparece como expired');
select pg_temp.expect_error($$
  select public.accept_group_invite('40000000-0000-0000-0000-000000000001')
$$, 'aceitar convite vencido');
select pg_temp.logout();

-- ---------- Ranking do grupo (6.4) ----------
select pg_temp.login('00000000-0000-0000-0000-00000000000b');
select pg_temp.expect(
  (select count(*) from public.get_group_stats_ranking('20000000-0000-0000-0000-000000000001')) = 6,
  'ranking traz uma linha por mensalista ativo');
select pg_temp.expect(
  (select (matches_played, wins, draws, losses, goals, assists)
          = (1::bigint, 1::bigint, 0::bigint, 0::bigint, 2::bigint, 1::bigint)
   from public.get_group_stats_ranking('20000000-0000-0000-0000-000000000001')
   where player_id = '10000000-0000-0000-0000-00000000000a'),
  'ranking bate com as estatísticas do perfil');
select pg_temp.expect(
  (select losses = 1 and wins = 0 from public.get_group_stats_ranking('20000000-0000-0000-0000-000000000001')
   where player_id = '10000000-0000-0000-0000-00000000000d'),
  'ranking calcula derrota do time perdedor');
select pg_temp.expect(
  (select matches_played = 0 and goals = 0 from public.get_group_stats_ranking('20000000-0000-0000-0000-000000000001')
   where player_id = '10000000-0000-0000-0000-0000000000e2'),
  'quem não jogou aparece zerado');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-0000000000ff');
select pg_temp.expect(
  (select count(*) from public.get_group_stats_ranking('20000000-0000-0000-0000-000000000001')) = 0,
  'jogador de outro grupo não vê o ranking');
select pg_temp.logout();

-- ---------- Apelido do próprio jogador ----------
select pg_temp.login('00000000-0000-0000-0000-00000000000b');
select pg_temp.expect(
  public.update_my_nickname('  Brunão   da   Raça  ') = 'Brunão da Raça',
  'jogador troca o próprio apelido (espaços limpos)');
select pg_temp.expect(
  (select (name, nickname) = ('Bruno', 'Brunão da Raça') from public.players
   where id = '10000000-0000-0000-0000-00000000000b'),
  'trocar apelido não mexe no nome');
select pg_temp.expect(
  (select nickname is null from public.players
   where id = '10000000-0000-0000-0000-00000000000c'),
  'apelido dos outros não muda');
select pg_temp.expect_error($$
  select public.update_my_nickname(repeat('a', 25))
$$, 'apelido com mais de 24 caracteres');
select pg_temp.expect(
  public.update_my_nickname('   ') is null,
  'apelido em branco volta para o nome');
with tentativa as (
  update public.players set name = 'Invasor'
  where id = '10000000-0000-0000-0000-00000000000b'
  returning 1
)
select pg_temp.expect(
  (select count(*) from tentativa) = 0,
  'UPDATE direto na tabela players continua bloqueado');
select pg_temp.logout();

set local role anon;
select pg_temp.expect_error($$
  select public.update_my_nickname('Anônimo')
$$, 'visitante sem login não troca apelido');
reset role;

-- ---------- Admin gerencia mensalistas ----------
select pg_temp.login('00000000-0000-0000-0000-00000000000a');
select pg_temp.expect(
  public.admin_add_group_player('20000000-0000-0000-0000-000000000001', '  Novo   Jogador ') is not null,
  'admin adiciona mensalista');
select pg_temp.expect(
  (select count(*) from public.group_members gm join public.players p on p.id = gm.player_id
   where gm.group_id = '20000000-0000-0000-0000-000000000001' and p.name = 'Novo Jogador' and gm.active and gm.role = 'member'
     and p.auth_user_id is null) = 1,
  'mensalista novo entra ativo, como membro e sem conta');
select pg_temp.expect_error($$
  select public.admin_add_group_player('20000000-0000-0000-0000-000000000001', 'novo jogador')
$$, 'nome repetido no grupo');
select pg_temp.expect_error($$
  select public.admin_add_group_player('20000000-0000-0000-0000-000000000001', 'X')
$$, 'nome curto demais');
select pg_temp.expect_error($$
  select public.admin_add_group_player('20000000-0000-0000-0000-000000000002', 'Intruso')
$$, 'admin não adiciona em grupo dos outros');
select public.admin_set_member_active('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-0000000000e2', false);
select pg_temp.expect(
  (select count(*) from public.group_members where group_id = '20000000-0000-0000-0000-000000000001'
     and player_id = '10000000-0000-0000-0000-0000000000e2') = 0,
  'desativado some da lista do grupo');
select pg_temp.expect(
  (select player_name from public.get_group_inactive_members('20000000-0000-0000-0000-000000000001')) = 'Gil',
  'admin vê a lista de desativados');
select public.admin_set_member_active('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-0000000000e2', true);
select pg_temp.expect(
  (select count(*) from public.get_group_inactive_members('20000000-0000-0000-0000-000000000001')) = 0,
  'admin reativa mensalista');
select pg_temp.expect_error($$
  select public.admin_set_member_active('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-00000000000a', false)
$$, 'admin não desativa a si mesmo');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-00000000000b');
select pg_temp.expect_error($$
  select public.admin_add_group_player('20000000-0000-0000-0000-000000000001', 'Penetra')
$$, 'membro comum não adiciona mensalista');
select pg_temp.expect_error($$
  select public.admin_set_member_active('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-00000000000c', false)
$$, 'membro comum não desativa ninguém');
select pg_temp.expect(
  (select count(*) from public.get_group_inactive_members('20000000-0000-0000-0000-000000000001')) = 0,
  'membro comum não vê desativados');
select pg_temp.logout();

-- Desativado perde acesso ao grupo
update public.group_members set active = false
 where group_id = '20000000-0000-0000-0000-000000000001' and player_id = '10000000-0000-0000-0000-00000000000c';
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
select pg_temp.expect(
  (select count(*) from public.rounds where group_id = '20000000-0000-0000-0000-000000000001') = 0,
  'mensalista desativado não vê mais as rodadas');
select pg_temp.logout();
update public.group_members set active = true
 where group_id = '20000000-0000-0000-0000-000000000001' and player_id = '10000000-0000-0000-0000-00000000000c';

set local role anon;
select pg_temp.expect_error($$
  select public.admin_add_group_player('20000000-0000-0000-0000-000000000001', 'Anônimo')
$$, 'visitante sem login não adiciona mensalista');
reset role;

-- ---------- Admin monta os times da rodada ----------
select pg_temp.login('00000000-0000-0000-0000-00000000000a');
select pg_temp.expect(
  public.admin_save_round_lineup('30000000-0000-0000-0000-000000000002', '[{"player_id":"10000000-0000-0000-0000-00000000000a","team":"blue","position":"line"},{"player_id":"10000000-0000-0000-0000-00000000000b","team":"blue","position":"goalkeeper"},{"player_id":"10000000-0000-0000-0000-00000000000c","team":"black","position":"line"},{"player_id":"10000000-0000-0000-0000-00000000000d","team":"black","position":"goalkeeper"}]'::jsonb) = 4,
  'admin salva a formação completa');
select pg_temp.expect(
  (select count(*) from public.round_assignments where round_id = '30000000-0000-0000-0000-000000000002') = 4,
  'formação gravada com 4 jogadores');
select pg_temp.expect(
  public.admin_save_round_lineup('30000000-0000-0000-0000-000000000002', '[{"player_id":"10000000-0000-0000-0000-00000000000a","team":"blue","position":"line"},{"player_id":"10000000-0000-0000-0000-00000000000b","team":"blue","position":"goalkeeper"},{"player_id":"10000000-0000-0000-0000-00000000000c","team":"black","position":"goalkeeper"}]'::jsonb) = 3,
  'admin tira um jogador da formação');
select pg_temp.expect(
  (select count(*) from public.round_assignments where round_id = '30000000-0000-0000-0000-000000000002'
     and player_id = '10000000-0000-0000-0000-00000000000d') = 0
  and (select position from public.round_assignments where round_id = '30000000-0000-0000-0000-000000000002'
     and player_id = '10000000-0000-0000-0000-00000000000c') = 'goalkeeper',
  'quem saiu some e quem mudou de posição é atualizado');
select pg_temp.expect_error($q$
  select public.admin_save_round_lineup('30000000-0000-0000-0000-000000000002', '[{"player_id":"10000000-0000-0000-0000-00000000000a","team":"blue","position":"goalkeeper"},{"player_id":"10000000-0000-0000-0000-00000000000b","team":"blue","position":"goalkeeper"}]'::jsonb)
$q$, 'dois goleiros no mesmo time');
select pg_temp.expect_error($q$
  select public.admin_save_round_lineup('30000000-0000-0000-0000-000000000002', '[{"player_id":"10000000-0000-0000-0000-00000000000a","team":"blue","position":"line"},{"player_id":"10000000-0000-0000-0000-00000000000a","team":"black","position":"line"}]'::jsonb)
$q$, 'jogador repetido na formação');
select pg_temp.expect_error($q$
  select public.admin_save_round_lineup('30000000-0000-0000-0000-000000000002', '[{"player_id":"10000000-0000-0000-0000-0000000000ff","team":"blue","position":"line"}]'::jsonb)
$q$, 'jogador de outro grupo na formação');
select pg_temp.expect_error($q$
  select public.admin_save_round_lineup('30000000-0000-0000-0000-000000000002', '[{"player_id":"10000000-0000-0000-0000-00000000000a","team":"green","position":"line"}]'::jsonb)
$q$, 'time inválido');
select pg_temp.expect_error($q$
  select public.admin_save_round_lineup('30000000-0000-0000-0000-000000000001', '[{"player_id":"10000000-0000-0000-0000-00000000000a","team":"blue","position":"line"}]'::jsonb)
$q$, 'rodada com resultados liberados não remonta times');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-00000000000b');
select pg_temp.expect_error($q$
  select public.admin_save_round_lineup('30000000-0000-0000-0000-000000000002', '[{"player_id":"10000000-0000-0000-0000-00000000000b","team":"blue","position":"line"}]'::jsonb)
$q$, 'membro comum não monta times');
select pg_temp.logout();

set local role anon;
select pg_temp.expect_error($q$
  select public.admin_save_round_lineup('30000000-0000-0000-0000-000000000002', '[]'::jsonb)
$q$, 'visitante sem login não monta times');
reset role;

-- ---------- Foto de perfil ----------
select pg_temp.login('00000000-0000-0000-0000-00000000000b');
insert into storage.objects (bucket_id, name)
values ('avatars', '00000000-0000-0000-0000-00000000000b/foto-1.jpg');
select pg_temp.expect(
  (select count(*) from storage.objects where bucket_id = 'avatars') = 1,
  'jogador envia foto na própria pasta e enxerga o arquivo');
select pg_temp.expect_error($q$
  insert into storage.objects (bucket_id, name)
  values ('avatars', '00000000-0000-0000-0000-00000000000c/foto-1.jpg')
$q$, 'enviar foto na pasta de outra pessoa');
select pg_temp.expect(
  public.update_my_avatar('00000000-0000-0000-0000-00000000000b/foto-1.jpg')
    = '00000000-0000-0000-0000-00000000000b/foto-1.jpg',
  'jogador salva a própria foto');
select pg_temp.expect(
  (select avatar_url is null from public.players
   where id = '10000000-0000-0000-0000-00000000000c'),
  'foto dos outros não muda');
select pg_temp.expect_error($q$
  select public.update_my_avatar('00000000-0000-0000-0000-00000000000c/foto-1.jpg')
$q$, 'apontar a foto para arquivo de outra pessoa');
select pg_temp.expect_error($q$
  select public.update_my_avatar('00000000-0000-0000-0000-00000000000b/../x.jpg')
$q$, 'caminho de foto com subpasta ou ..');
select pg_temp.expect_error($q$
  select public.update_my_avatar('https://site-estranho.com/foto.jpg')
$q$, 'foto com link externo');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-00000000000c');
with tentativa as (
  delete from storage.objects
  where name = '00000000-0000-0000-0000-00000000000b/foto-1.jpg'
  returning 1
)
select pg_temp.expect(
  (select count(*) from tentativa) = 0,
  'ninguém apaga a foto de outra pessoa');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-00000000000b');
select pg_temp.expect(
  public.update_my_avatar(null) is null,
  'jogador remove a própria foto');
with apagado as (
  delete from storage.objects
  where name = '00000000-0000-0000-0000-00000000000b/foto-1.jpg'
  returning 1
)
select pg_temp.expect(
  (select count(*) from apagado) = 1,
  'jogador apaga o próprio arquivo antigo');
select pg_temp.logout();

set local role anon;
select pg_temp.expect_error($q$
  select public.update_my_avatar(null)
$q$, 'visitante sem login não troca foto');
reset role;

-- ---------- Visual do boneco 3D ----------
select pg_temp.login('00000000-0000-0000-0000-00000000000b');
select pg_temp.expect(
  (public.update_my_avatar_look(
    '{"skin":"#a8693f","hairStyle":"black","hairColor":"#16110d","beard":true,"kit":"black","number":7,"boots":"#ff5a36"}'::jsonb
  ))->>'hairStyle' = 'black',
  'jogador salva o visual do próprio boneco');
select pg_temp.expect(
  (select avatar_look->>'number' = '7' from public.players
   where id = '10000000-0000-0000-0000-00000000000b'),
  'visual fica gravado na linha do jogador');
select pg_temp.expect(
  (select avatar_look is null from public.players
   where id = '10000000-0000-0000-0000-00000000000c'),
  'visual dos outros não muda');
select pg_temp.expect_error($q$
  select public.update_my_avatar_look('{"script":"<b>oi</b>"}'::jsonb)
$q$, 'visual com chave desconhecida');
select pg_temp.expect_error($q$
  select public.update_my_avatar_look('{"skin":"red"}'::jsonb)
$q$, 'visual com cor fora do formato');
select pg_temp.expect_error($q$
  select public.update_my_avatar_look('{"number":100}'::jsonb)
$q$, 'número de camisa acima de 99');
select pg_temp.expect_error($q$
  select public.update_my_avatar_look('{"number":2.5}'::jsonb)
$q$, 'número de camisa quebrado');
select pg_temp.expect_error($q$
  select public.update_my_avatar_look('[1,2]'::jsonb)
$q$, 'visual que não é objeto');
select pg_temp.expect(
  (public.update_my_avatar_look(
    '{"body":"f","skin":"#a8693f","hairStyle":"coque","hairColor":"#16110d","beard":false,"kit":"black","number":7,"boots":"#ff5a36"}'::jsonb
  ))->>'body' = 'f',
  'boneco feminino com coque');
select pg_temp.expect_error($q$
  select public.update_my_avatar_look('{"body":"x"}'::jsonb)
$q$, 'tipo de corpo desconhecido');
with tentativa as (
  update public.players set avatar_look = '{}'::jsonb
  where id = '10000000-0000-0000-0000-00000000000c'
  returning 1
)
select pg_temp.expect(
  (select count(*) from tentativa) = 0,
  'ninguém grava visual direto na tabela');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-00000000000c');
select pg_temp.expect(
  (select avatar_look->>'kit' = 'black' from public.players
   where id = '10000000-0000-0000-0000-00000000000b'),
  'colega do grupo enxerga o boneco do outro');
select pg_temp.logout();

set local role anon;
select pg_temp.expect_error($q$
  select public.update_my_avatar_look('{}'::jsonb)
$q$, 'visitante sem login não mexe no boneco');
reset role;

-- ---------- Financeiro ----------
select pg_temp.login('00000000-0000-0000-0000-00000000000a');
select public.admin_save_finance_settings('20000000-0000-0000-0000-000000000001', 5000, 10, '  pix@grupo.com ');
select pg_temp.expect(
  (select monthly_fee_cents = 5000 and due_day = 10 and pix_key = 'pix@grupo.com'
   from public.group_finance_settings
   where group_id = '20000000-0000-0000-0000-000000000001'),
  'admin configura mensalidade, vencimento e Pix');
select public.admin_set_monthly_payment('20000000-0000-0000-0000-000000000001',
  '10000000-0000-0000-0000-00000000000b', '2026-12-15', 'paid');
select pg_temp.expect(
  (select amount_cents = 5000 and reference_month = '2026-12-01'
   from public.member_monthly_payments
   where player_id = '10000000-0000-0000-0000-00000000000b'),
  'pagamento usa o valor da mensalidade e o primeiro dia do mês');
select public.admin_set_monthly_payment('20000000-0000-0000-0000-000000000001',
  '10000000-0000-0000-0000-00000000000c', '2026-12-01', 'exempt');
select pg_temp.expect(
  (select status = 'exempt' and amount_cents = 0 from public.member_monthly_payments
   where player_id = '10000000-0000-0000-0000-00000000000c'),
  'admin marca isento com valor zero');
select public.admin_set_monthly_payment('20000000-0000-0000-0000-000000000001',
  '10000000-0000-0000-0000-00000000000c', '2026-12-01', null);
select pg_temp.expect(
  not exists (select 1 from public.member_monthly_payments
   where player_id = '10000000-0000-0000-0000-00000000000c'),
  'admin desfaz pagamento (volta para em aberto)');
select pg_temp.expect_error($q$
  select public.admin_set_monthly_payment('20000000-0000-0000-0000-000000000001',
    '10000000-0000-0000-0000-0000000000ff', '2026-12-01', 'paid')
$q$, 'marcar pagamento de quem não é do grupo');
select pg_temp.expect_error($q$
  select public.admin_set_monthly_payment('20000000-0000-0000-0000-000000000001',
    '10000000-0000-0000-0000-00000000000b', '2026-12-01', 'talvez')
$q$, 'situação de pagamento inválida');
select pg_temp.expect(
  public.admin_add_cash_entry('20000000-0000-0000-0000-000000000001', 'out', 30000,
    '  Aluguel   da quadra ', '2026-12-07') is not null,
  'admin lança saída no caixa');
select pg_temp.expect(
  (select description = 'Aluguel da quadra' from public.group_cash_entries
   where group_id = '20000000-0000-0000-0000-000000000001'),
  'descrição do caixa é limpa');
select pg_temp.expect_error($q$
  select public.admin_add_cash_entry('20000000-0000-0000-0000-000000000001', 'out', 0, 'Bola')
$q$, 'lançamento com valor zero');
select pg_temp.expect_error($q$
  select public.admin_add_cash_entry('20000000-0000-0000-0000-000000000002', 'in', 100, 'Intruso')
$q$, 'admin de um grupo não lança no caixa de outro');
select pg_temp.expect_error($q$
  insert into public.group_cash_entries (group_id, kind, amount_cents, description)
  values ('20000000-0000-0000-0000-000000000001', 'in', 100, 'Direto')
$q$, 'ninguém grava no caixa sem passar pela função');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-00000000000b');
select pg_temp.expect(
  (select count(*) from public.member_monthly_payments) = 1
  and (select count(*) from public.group_cash_entries) = 1
  and (select count(*) from public.group_finance_settings) = 1,
  'membro vê mensalidades, caixa e configuração do grupo');
select pg_temp.expect_error($q$
  select public.admin_set_monthly_payment('20000000-0000-0000-0000-000000000001',
    '10000000-0000-0000-0000-00000000000b', '2026-11-01', 'paid')
$q$, 'membro comum não marca o próprio pagamento');
select pg_temp.expect_error($q$
  select public.admin_add_cash_entry('20000000-0000-0000-0000-000000000001', 'in', 100, 'Gorjeta')
$q$, 'membro comum não lança no caixa');
select pg_temp.expect_error($q$
  select public.admin_delete_cash_entry((select id from public.group_cash_entries limit 1))
$q$, 'membro comum não apaga lançamento');
select pg_temp.expect_error($q$
  update public.member_monthly_payments set amount_cents = 1
$q$, 'membro comum não altera mensalidade direto na tabela');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-0000000000ff');
select pg_temp.expect(
  (select count(*) from public.member_monthly_payments) = 0
  and (select count(*) from public.group_cash_entries) = 0
  and (select count(*) from public.group_finance_settings) = 0,
  'quem é de outro grupo não vê o financeiro');
select pg_temp.expect_error($q$
  select public.admin_delete_cash_entry((select id from public.group_cash_entries limit 1))
$q$, 'admin de outro grupo não apaga lançamento');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-00000000000a');
select public.admin_delete_cash_entry((select id from public.group_cash_entries limit 1));
select pg_temp.expect(
  (select count(*) from public.group_cash_entries) = 0,
  'admin apaga lançamento do caixa');
select pg_temp.logout();

set local role anon;
select pg_temp.expect_error($q$
  select public.admin_save_finance_settings('20000000-0000-0000-0000-000000000001', 1, 1, null)
$q$, 'visitante sem login não mexe no financeiro');
select pg_temp.expect_error($q$
  select count(*) from public.member_monthly_payments
$q$, 'visitante sem login não lê mensalidades');
reset role;

-- ---------- Jogo ao vivo ----------
insert into public.rounds (id, group_id, scheduled_at, ends_at, confirmation_opens_at,
  confirmation_closes_at, results_open_at, evaluation_closes_at) values
  ('30000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000001',
   now() - interval '10 minutes', now() + interval '50 minutes', now() - interval '6 days',
   now() - interval '5 hours', now() + interval '50 minutes', now() + interval '2 days');
insert into public.round_assignments (round_id, player_id, team, position) values
  ('30000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-00000000000a', 'blue', 'line'),
  ('30000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-00000000000b', 'blue', 'goalkeeper'),
  ('30000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-00000000000c', 'black', 'line'),
  ('30000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-00000000000d', 'black', 'goalkeeper');

select pg_temp.login('00000000-0000-0000-0000-00000000000a');
select public.admin_control_live_clock('30000000-0000-0000-0000-000000000003', 'start');
select pg_temp.expect(
  (select running_since is not null from public.round_live_clock
   where round_id = '30000000-0000-0000-0000-000000000003'),
  'admin liga o cronômetro');
select public.admin_control_live_clock('30000000-0000-0000-0000-000000000003', 'pause');
select pg_temp.expect(
  (select running_since is null from public.round_live_clock
   where round_id = '30000000-0000-0000-0000-000000000003'),
  'admin pausa o cronômetro');
select pg_temp.expect(
  public.admin_add_match_event('30000000-0000-0000-0000-000000000003', 'goal', 'blue',
    '10000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000b', 3) is not null,
  'admin lança gol com assistência');
select public.admin_add_match_event('30000000-0000-0000-0000-000000000003', 'goal', 'blue',
  '10000000-0000-0000-0000-00000000000a', null, 12);
select public.admin_add_match_event('30000000-0000-0000-0000-000000000003', 'own_goal', 'black',
  '10000000-0000-0000-0000-00000000000b', null, 20);
select public.admin_add_match_event('30000000-0000-0000-0000-000000000003', 'save', 'black',
  '10000000-0000-0000-0000-00000000000d', null, 25);
select public.admin_add_match_event('30000000-0000-0000-0000-000000000003', 'goal', 'black',
  null, null, 30);
select pg_temp.expect_error($q$
  select public.admin_add_match_event('30000000-0000-0000-0000-000000000003', 'goal', 'black',
    '10000000-0000-0000-0000-00000000000a', null, 31)
$q$, 'gol creditado a jogador do outro time');
select pg_temp.expect_error($q$
  select public.admin_add_match_event('30000000-0000-0000-0000-000000000003', 'goal', 'blue',
    '10000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000c', 31)
$q$, 'assistência de jogador do outro time');
select pg_temp.expect_error($q$
  select public.admin_add_match_event('30000000-0000-0000-0000-000000000003', 'goal', 'blue',
    '10000000-0000-0000-0000-0000000000e1', null, 31)
$q$, 'gol de quem não está nos times');
select pg_temp.expect_error($q$
  select public.admin_add_match_event('30000000-0000-0000-0000-000000000003', 'save', 'blue', null, null, 31)
$q$, 'defesa sem goleiro');
select pg_temp.expect_error($q$
  select public.admin_add_match_event('30000000-0000-0000-0000-000000000002', 'goal', 'blue', null, null, 1)
$q$, 'lance em jogo que só acontece semana que vem');
select pg_temp.expect_error($q$
  select public.admin_add_match_event('30000000-0000-0000-0000-000000000001', 'goal', 'blue', null, null, 1)
$q$, 'lance em rodada com avaliações encerradas');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-00000000000c');
select pg_temp.expect(
  (select count(*) from public.round_match_events
   where round_id = '30000000-0000-0000-0000-000000000003') = 5
  and (select count(*) from public.round_live_clock) = 1,
  'membro acompanha lances e cronômetro');
select pg_temp.expect_error($q$
  select public.admin_add_match_event('30000000-0000-0000-0000-000000000003', 'goal', 'black',
    '10000000-0000-0000-0000-00000000000c', null, 40)
$q$, 'membro comum não lança gol');
select pg_temp.expect_error($q$
  select public.admin_finish_live_match('30000000-0000-0000-0000-000000000003')
$q$, 'membro comum não encerra o jogo');
select pg_temp.expect_error($q$
  select public.admin_control_live_clock('30000000-0000-0000-0000-000000000003', 'reset')
$q$, 'membro comum não mexe no cronômetro');
select pg_temp.expect_error($q$
  insert into public.round_match_events (round_id, kind, team)
  values ('30000000-0000-0000-0000-000000000003', 'goal', 'black')
$q$, 'ninguém grava lance direto na tabela');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-0000000000ff');
select pg_temp.expect(
  (select count(*) from public.round_match_events) = 0
  and (select count(*) from public.round_live_clock) = 0,
  'outro grupo não vê o jogo ao vivo');
select pg_temp.expect_error($q$
  select public.admin_finish_live_match('30000000-0000-0000-0000-000000000003')
$q$, 'admin de outro grupo não encerra o jogo');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-00000000000a');
select public.admin_remove_match_event((
  select id from public.round_match_events
  where round_id = '30000000-0000-0000-0000-000000000003' and minute = 12));
select pg_temp.expect(
  (select count(*) from public.round_match_events
   where round_id = '30000000-0000-0000-0000-000000000003') = 4,
  'admin desfaz um lance');
select pg_temp.expect(
  (select blue_score = 1 and black_score = 2
   from public.admin_finish_live_match('30000000-0000-0000-0000-000000000003')),
  'apito final calcula o placar (gol contra conta para o outro time)');
select pg_temp.expect(
  (select blue_score = 1 and black_score = 2 from public.round_results
   where round_id = '30000000-0000-0000-0000-000000000003'),
  'placar oficial gravado');
select pg_temp.expect(
  (select goals = 1 and assists = 0 from public.round_player_stats
   where round_id = '30000000-0000-0000-0000-000000000003'
     and player_id = '10000000-0000-0000-0000-00000000000a')
  and (select goals = 0 and assists = 1 from public.round_player_stats
   where round_id = '30000000-0000-0000-0000-000000000003'
     and player_id = '10000000-0000-0000-0000-00000000000b')
  and (select goalkeeper_saves = 1 from public.round_player_stats
   where round_id = '30000000-0000-0000-0000-000000000003'
     and player_id = '10000000-0000-0000-0000-00000000000d'),
  'gols, assistências e defesas viram estatística (gol contra não conta como gol)');
select pg_temp.expect(
  (select finished_at is not null and running_since is null from public.round_live_clock
   where round_id = '30000000-0000-0000-0000-000000000003'),
  'apito final para o cronômetro');
select pg_temp.logout();

set local role anon;
select pg_temp.expect_error($q$
  select count(*) from public.round_match_events
$q$, 'visitante sem login não vê lances');
reset role;

-- ---------- Evolução do jogador ----------
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
select pg_temp.expect(
  (select count(*) from public.get_player_round_history('20000000-0000-0000-0000-000000000001',
    '10000000-0000-0000-0000-00000000000a')) = 2,
  'membro vê a evolução de um colega (rodadas com placar)');
select pg_temp.expect(
  (select goals = 2 and assists = 1 and blue_score = 5 and team = 'blue'
   from public.get_player_round_history('20000000-0000-0000-0000-000000000001',
     '10000000-0000-0000-0000-00000000000a')
   where round_id = '30000000-0000-0000-0000-000000000001'),
  'evolução traz time, placar e números da rodada');
select pg_temp.expect(
  (select average_rating is null and ratings_count is null
   from public.get_player_round_history('20000000-0000-0000-0000-000000000001',
     '10000000-0000-0000-0000-00000000000a')
   where round_id = '30000000-0000-0000-0000-000000000003'),
  'nota não aparece com a janela de avaliação aberta');
select pg_temp.expect(
  (select average_rating is null and ratings_count is not null
   from public.get_player_round_history('20000000-0000-0000-0000-000000000001',
     '10000000-0000-0000-0000-00000000000c')
   where round_id = '30000000-0000-0000-0000-000000000001'),
  'nota escondida com menos de 3 avaliações');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-0000000000ff');
select pg_temp.expect(
  (select count(*) from public.get_player_round_history('20000000-0000-0000-0000-000000000001',
    '10000000-0000-0000-0000-00000000000a')) = 0,
  'outro grupo não vê a evolução');
select pg_temp.logout();

set local role anon;
select pg_temp.expect_error($q$
  select * from public.get_player_round_history('20000000-0000-0000-0000-000000000001',
    '10000000-0000-0000-0000-00000000000a')
$q$, 'visitante sem login não vê evolução');
reset role;

-- ---------- Avulsos e lista de espera ----------
select pg_temp.login('00000000-0000-0000-0000-00000000000b');
select public.add_round_guest('30000000-0000-0000-0000-000000000002', '  Zé   da  Silva ') as guest_one \gset
select pg_temp.expect(
  (select name = 'Zé da Silva' from public.players where id = :'guest_one'),
  'mensalista leva avulso (nome arrumado)');
select public.add_round_guest('30000000-0000-0000-0000-000000000002', 'Tico') as guest_two \gset
select public.add_round_guest('30000000-0000-0000-0000-000000000002', 'Teco') as guest_three \gset
select pg_temp.expect_error($q$
  select public.add_round_guest('30000000-0000-0000-0000-000000000002', 'Quarto')
$q$, 'cada um leva no máximo 3 avulsos');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-00000000000c');
select pg_temp.expect_error($q$
  select public.add_round_guest('30000000-0000-0000-0000-000000000002', 'X')
$q$, 'nome de avulso curto demais');
select pg_temp.expect_error($q$
  select public.add_round_guest('30000000-0000-0000-0000-000000000001', 'Atrasado')
$q$, 'não leva avulso para rodada que já passou');
select pg_temp.expect(
  (select count(*) = 3 from public.round_guests
   where round_id = '30000000-0000-0000-0000-000000000002'),
  'colega vê a lista de avulsos');
select pg_temp.expect(
  (select count(*) = 1 from public.players where id = :'guest_one'),
  'colega lê o nome do avulso');
select pg_temp.expect_error(format($q$
  select public.remove_round_guest('30000000-0000-0000-0000-000000000002', %L)
$q$, :'guest_one'), 'só quem levou ou o admin tira o avulso');
select pg_temp.expect_error($q$
  insert into public.round_guests (round_id, player_id)
  values ('30000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-0000000000ff')
$q$, 'ninguém grava avulso direto na tabela');
select pg_temp.expect_error($q$
  select public.admin_set_max_players('20000000-0000-0000-0000-000000000001', 20)
$q$, 'membro comum não muda as vagas');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-0000000000ff');
select pg_temp.expect_error($q$
  select public.add_round_guest('30000000-0000-0000-0000-000000000002', 'Penetra')
$q$, 'quem é de outro grupo não leva avulso');
select pg_temp.expect(
  (select count(*) = 0 from public.round_guests),
  'outro grupo não vê os avulsos');
select pg_temp.expect(
  (select count(*) = 0 from public.players where id = :'guest_one'),
  'outro grupo não lê o nome do avulso');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-00000000000a');
select pg_temp.expect(
  public.admin_save_round_lineup('30000000-0000-0000-0000-000000000002', format(
    '[{"player_id":"10000000-0000-0000-0000-00000000000a","team":"blue","position":"line"},{"player_id":"%s","team":"black","position":"line"}]',
    :'guest_one')::jsonb) = 2,
  'admin escala avulso nos times');
select pg_temp.expect(
  public.admin_set_max_players('20000000-0000-0000-0000-000000000001', 20) = 20,
  'admin muda as vagas');
select pg_temp.expect_error($q$
  select public.admin_set_max_players('20000000-0000-0000-0000-000000000001', 50)
$q$, 'vagas fora de 6 a 40');
select public.remove_round_guest('30000000-0000-0000-0000-000000000002', :'guest_one');
select pg_temp.expect(
  (select count(*) = 0 from public.round_assignments
   where round_id = '30000000-0000-0000-0000-000000000002' and player_id = :'guest_one'),
  'admin tira avulso e ele sai dos times');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-00000000000b');
select public.remove_round_guest('30000000-0000-0000-0000-000000000002', :'guest_two');
select pg_temp.logout();
reset role;
select pg_temp.expect(
  (select count(*) = 0 from public.players where id in (:'guest_one', :'guest_two')),
  'cadastro do avulso tirado some');
select pg_temp.expect(
  (select count(*) = 0 from public.group_members where player_id = :'guest_three'),
  'avulso não vira mensalista');

set local role anon;
select pg_temp.expect_error($q$
  select public.add_round_guest('30000000-0000-0000-0000-000000000002', 'Anônimo')
$q$, 'visitante sem login não leva avulso');
reset role;

-- ---------- Avulso paga por jogo ----------
select pg_temp.login('00000000-0000-0000-0000-00000000000a');
select pg_temp.expect_error(format($q$
  select public.admin_set_guest_paid('30000000-0000-0000-0000-000000000002', %L, true)
$q$, :'guest_three'), 'sem valor do avulso não marca pagamento');
select pg_temp.expect(
  public.admin_set_guest_fee('20000000-0000-0000-0000-000000000001', 2000) = 2000,
  'admin define quanto o avulso paga');
select pg_temp.expect_error($q$
  select public.admin_set_guest_fee('20000000-0000-0000-0000-000000000001', -1)
$q$, 'valor do avulso negativo');
select pg_temp.expect(
  public.admin_set_guest_paid('30000000-0000-0000-0000-000000000002', :'guest_three', true) = true,
  'admin marca que recebeu do avulso');
select pg_temp.expect(
  (select count(*) = 1
     from public.group_cash_entries e
     join public.round_guests g on g.paid_entry_id = e.id
    where g.player_id = :'guest_three' and e.kind = 'in' and e.amount_cents = 2000
      and e.description like 'Avulso: Teco (%'),
  'pagamento do avulso vira entrada no caixa');
select public.admin_set_guest_paid('30000000-0000-0000-0000-000000000002', :'guest_three', true);
select pg_temp.expect(
  (select count(*) = 1 from public.group_cash_entries where description like 'Avulso: Teco%'),
  'marcar de novo não lança duas vezes');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-00000000000b');
select pg_temp.expect(
  (select paid_entry_id is not null from public.round_guests where player_id = :'guest_three'),
  'membro vê que o avulso pagou');
select pg_temp.expect(
  (select guest_fee_cents = 2000 from public.group_finance_settings
    where group_id = '20000000-0000-0000-0000-000000000001'),
  'membro vê o valor do avulso');
select pg_temp.expect_error(format($q$
  select public.admin_set_guest_paid('30000000-0000-0000-0000-000000000002', %L, false)
$q$, :'guest_three'), 'membro não mexe no pagamento do avulso');
select pg_temp.expect_error($q$
  select public.admin_set_guest_fee('20000000-0000-0000-0000-000000000001', 0)
$q$, 'membro não muda o valor do avulso');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-0000000000ff');
select pg_temp.expect_error(format($q$
  select public.admin_set_guest_paid('30000000-0000-0000-0000-000000000002', %L, false)
$q$, :'guest_three'), 'admin de outro grupo não mexe no pagamento');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-00000000000a');
select pg_temp.expect(
  public.admin_set_guest_paid('30000000-0000-0000-0000-000000000002', :'guest_three', false) = false,
  'admin desmarca o pagamento');
select pg_temp.expect(
  (select count(*) = 0 from public.group_cash_entries where description like 'Avulso: Teco%'),
  'desmarcar apaga o lançamento do caixa');
select public.admin_set_guest_paid('30000000-0000-0000-0000-000000000002', :'guest_three', true);
select public.remove_round_guest('30000000-0000-0000-0000-000000000002', :'guest_three');
select pg_temp.expect(
  (select count(*) = 1 from public.group_cash_entries where description like 'Avulso: Teco%'),
  'dinheiro fica no caixa mesmo se o avulso sair');
select pg_temp.logout();

set local role anon;
select pg_temp.expect_error($q$
  select public.admin_set_guest_fee('20000000-0000-0000-0000-000000000001', 1000)
$q$, 'visitante sem login não muda o valor do avulso');
reset role;

-- ---------- Mural do grupo ----------
select pg_temp.login('00000000-0000-0000-0000-00000000000b');
select public.create_group_post('20000000-0000-0000-0000-000000000001', '  Bora que hoje tem jogo!  ') as post_one \gset
select pg_temp.expect(
  (select body = 'Bora que hoje tem jogo!' from public.group_posts where id = :'post_one'),
  'membro escreve no mural (texto arrumado)');
select pg_temp.expect(
  public.toggle_post_reaction(:'post_one', '⚽') = true,
  'membro reage ao recado');
select pg_temp.expect(
  public.toggle_post_reaction(:'post_one', '⚽') = false,
  'reagir de novo tira a reação');
select public.toggle_post_reaction(:'post_one', '🔥');
select pg_temp.expect_error($q$
  select public.create_group_post('20000000-0000-0000-0000-000000000001', '   ')
$q$, 'recado vazio');
select pg_temp.expect_error($q$
  select public.create_group_post('20000000-0000-0000-0000-000000000001', repeat('a', 501))
$q$, 'recado grande demais');
select pg_temp.expect_error(format($q$
  select public.toggle_post_reaction(%L, '💩')
$q$, :'post_one'), 'reação fora da lista');
select pg_temp.expect_error(format($q$
  select public.admin_pin_group_post(%L, true)
$q$, :'post_one'), 'membro comum não fixa recado');
select pg_temp.expect_error($q$
  insert into public.group_posts (group_id, author_id, body)
  values ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-00000000000b', 'direto')
$q$, 'ninguém grava recado direto na tabela');
select pg_temp.expect(
  public.mark_group_wall_read('20000000-0000-0000-0000-000000000001') is not null,
  'marca o mural como lido');
select pg_temp.expect(
  (select count(*) = 1 from public.group_wall_reads),
  'cada um vê só a própria leitura');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-00000000000c');
select pg_temp.expect(
  (select count(*) = 1 from public.group_posts where id = :'post_one'),
  'colega lê o recado');
select pg_temp.expect(
  (select count(*) = 1 from public.group_post_reactions where post_id = :'post_one'),
  'colega vê as reações');
select pg_temp.expect(
  (select count(*) = 0 from public.group_wall_reads),
  'colega não vê a leitura dos outros');
select pg_temp.expect_error(format($q$
  select public.delete_group_post(%L)
$q$, :'post_one'), 'membro não apaga recado dos outros');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-0000000000ff');
select pg_temp.expect(
  (select count(*) = 0 from public.group_posts),
  'outro grupo não lê o mural');
select pg_temp.expect_error($q$
  select public.create_group_post('20000000-0000-0000-0000-000000000001', 'Spam')
$q$, 'outro grupo não escreve no mural');
select pg_temp.expect_error(format($q$
  select public.toggle_post_reaction(%L, '👍')
$q$, :'post_one'), 'outro grupo não reage');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-00000000000a');
select pg_temp.expect(
  public.admin_pin_group_post(:'post_one', true) = true,
  'admin fixa recado');
select public.create_group_post('20000000-0000-0000-0000-000000000001', 'Recado dois') as post_two \gset
select public.create_group_post('20000000-0000-0000-0000-000000000001', 'Recado três') as post_three \gset
select public.create_group_post('20000000-0000-0000-0000-000000000001', 'Recado quatro') as post_four \gset
select public.admin_pin_group_post(:'post_two', true);
select public.admin_pin_group_post(:'post_three', true);
select pg_temp.expect_error(format($q$
  select public.admin_pin_group_post(%L, true)
$q$, :'post_four'), 'no máximo 3 recados fixados');
select public.delete_group_post(:'post_one');
select pg_temp.expect(
  (select count(*) = 0 from public.group_posts where id = :'post_one'),
  'admin apaga recado de qualquer um');
select pg_temp.logout();
reset role;
select pg_temp.expect(
  (select count(*) = 0 from public.group_post_reactions where post_id = :'post_one'),
  'reações somem junto com o recado');

select pg_temp.login('00000000-0000-0000-0000-00000000000b');
select pg_temp.expect_error($q$
  select public.create_group_post('20000000-0000-0000-0000-000000000001', 'x')
    from generate_series(1, 25)
$q$, 'limite de 20 recados por hora');
select pg_temp.logout();

set local role anon;
select pg_temp.expect_error($q$
  select public.create_group_post('20000000-0000-0000-0000-000000000001', 'Anônimo')
$q$, 'visitante sem login não escreve');
select pg_temp.expect_error($q$
  select count(*) from public.group_posts
$q$, 'visitante não lê o mural');
reset role;

-- ---------- Agenda: remarcar, cancelar e dia do jogo ----------
select pg_temp.login('00000000-0000-0000-0000-00000000000a');
select scheduled_at as round_two_original, ends_at as round_two_ends
  from public.rounds where id = '30000000-0000-0000-0000-000000000002' \gset
select pg_temp.expect(
  public.admin_reschedule_round('30000000-0000-0000-0000-000000000002',
    date_trunc('minute', :'round_two_original'::timestamptz) + interval '1 day')
    = date_trunc('minute', :'round_two_original'::timestamptz) + interval '1 day',
  'admin remarca o jogo para o dia seguinte');
select pg_temp.expect(
  (select original_scheduled_at = :'round_two_original'::timestamptz
      and ends_at - :'round_two_ends'::timestamptz
        = date_trunc('minute', :'round_two_original'::timestamptz) + interval '1 day' - :'round_two_original'::timestamptz
     from public.rounds where id = '30000000-0000-0000-0000-000000000002'),
  'remarcar guarda a data original e move o fim do jogo junto');
select pg_temp.expect_error(format($q$
  select public.admin_reschedule_round('30000000-0000-0000-0000-000000000002', %L::timestamptz + interval '4 days')
$q$, :'round_two_original'), 'não remarca para mais de 3 dias da data original');
select pg_temp.expect_error($q$
  select public.admin_reschedule_round('30000000-0000-0000-0000-000000000001', now() + interval '1 day')
$q$, 'não remarca jogo que já começou');
select public.admin_reschedule_round('30000000-0000-0000-0000-000000000002', :'round_two_original');
select pg_temp.expect(
  (select original_scheduled_at is null from public.rounds where id = '30000000-0000-0000-0000-000000000002'),
  'voltar para a data original limpa a remarcação');
select pg_temp.expect_error($q$
  select public.admin_cancel_round('30000000-0000-0000-0000-000000000002', 'x')
$q$, 'cancelar exige motivo');
select public.admin_cancel_round('30000000-0000-0000-0000-000000000002', '  Feriado   de Natal ');
select pg_temp.expect(
  (select status = 'cancelled' and cancel_reason = 'Feriado de Natal'
          and cancelled_by = '10000000-0000-0000-0000-00000000000a'
     from public.rounds where id = '30000000-0000-0000-0000-000000000002'),
  'admin cancela o jogo com motivo');
select pg_temp.expect_error($q$
  select public.admin_cancel_round('30000000-0000-0000-0000-000000000002', 'De novo')
$q$, 'não cancela duas vezes');
select pg_temp.expect_error($q$
  select public.admin_reschedule_round('30000000-0000-0000-0000-000000000002', now() + interval '6 days')
$q$, 'não remarca jogo cancelado');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-00000000000b');
select pg_temp.expect(
  (select cancel_reason = 'Feriado de Natal' from public.rounds where id = '30000000-0000-0000-0000-000000000002'),
  'membro vê o motivo do cancelamento');
select pg_temp.expect_error($q$
  select public.admin_restore_round('30000000-0000-0000-0000-000000000002')
$q$, 'membro não desfaz cancelamento');
select pg_temp.expect_error($q$
  select public.admin_cancel_round('30000000-0000-0000-0000-000000000001', 'Chuva forte')
$q$, 'membro não cancela jogo');
select pg_temp.expect_error($q$
  select public.admin_reschedule_round('30000000-0000-0000-0000-000000000002', now() + interval '5 days')
$q$, 'membro não remarca jogo');
select pg_temp.expect_error($q$
  select public.admin_update_game_schedule('20000000-0000-0000-0000-000000000001', 2, '21:00', 60)
$q$, 'membro não muda o dia do jogo');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-0000000000ff');
select pg_temp.expect_error($q$
  select public.admin_cancel_round('30000000-0000-0000-0000-000000000002', 'Invasão')
$q$, 'admin de outro grupo não cancela');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-00000000000a');
select public.admin_restore_round('30000000-0000-0000-0000-000000000002');
select pg_temp.expect(
  (select status = 'scheduled' and cancel_reason is null
     from public.rounds where id = '30000000-0000-0000-0000-000000000002'),
  'admin desfaz o cancelamento');
select pg_temp.expect_error($q$
  select public.admin_update_game_schedule('20000000-0000-0000-0000-000000000001', 9, '21:00', 60)
$q$, 'dia da semana inválido');
select pg_temp.expect_error($q$
  select public.admin_update_game_schedule('20000000-0000-0000-0000-000000000001', 3, '21:00', 10)
$q$, 'duração curta demais');
select public.admin_update_game_schedule('20000000-0000-0000-0000-000000000001', 3, '19:30:45', 90);
select pg_temp.expect(
  (select weekly_game_day = 3 and weekly_game_time = '19:30' and duration_minutes = 90
     from public.groups where id = '20000000-0000-0000-0000-000000000001'),
  'admin muda dia, horário e duração do jogo');
select public.admin_cancel_round('30000000-0000-0000-0000-000000000002', 'Quadra fechada');
select pg_temp.logout();

-- Sem rodada ativa: a rodada automática pula a semana cancelada
update public.rounds set evaluation_closes_at = now() - interval '1 minute'
 where id in ('30000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000003');

select pg_temp.login('00000000-0000-0000-0000-00000000000a');
select public.ensure_group_active_round('20000000-0000-0000-0000-000000000001') as auto_round \gset
select scheduled_at as auto_round_at from public.rounds where id = :'auto_round' \gset
select pg_temp.expect(
  (select extract(isodow from scheduled_at at time zone 'America/Sao_Paulo') = 3
          and (scheduled_at at time zone 'America/Sao_Paulo')::time = '19:30'
          and ends_at - scheduled_at = interval '90 minutes'
     from public.rounds where id = :'auto_round'),
  'rodada nova usa o novo dia, horário e duração');
select public.admin_cancel_round(:'auto_round', 'Chuva');
select public.ensure_group_active_round('20000000-0000-0000-0000-000000000001') as next_round \gset
select pg_temp.expect(
  (select scheduled_at = :'auto_round_at'::timestamptz + interval '7 days'
     from public.rounds where id = :'next_round'),
  'rodada automática pula a semana cancelada');
select scheduled_at as next_round_at from public.rounds where id = :'next_round' \gset
select public.admin_reschedule_round(:'next_round', :'next_round_at'::timestamptz - interval '1 day');
select pg_temp.logout();

update public.rounds set evaluation_closes_at = now() - interval '1 minute'
 where id = :'next_round';

select pg_temp.login('00000000-0000-0000-0000-00000000000a');
select public.ensure_group_active_round('20000000-0000-0000-0000-000000000001') as after_moved \gset
select pg_temp.expect(
  (select scheduled_at = :'next_round_at'::timestamptz + interval '7 days'
     from public.rounds where id = :'after_moved'),
  'rodada automática não repete a data original de um jogo remarcado');
select pg_temp.logout();

-- Encerrar rodada
insert into public.rounds (id, group_id, scheduled_at, ends_at, confirmation_opens_at,
  confirmation_closes_at, results_open_at, evaluation_closes_at, status) values
  ('30000000-0000-0000-0000-000000000005', '20000000-0000-0000-0000-000000000001',
   now() - interval '3 hours', now() - interval '2 hours', now() - interval '3 days',
   now() - interval '4 hours', now() - interval '2 hours', now() + interval '1 day', 'scheduled');

select pg_temp.login('00000000-0000-0000-0000-00000000000b');
select pg_temp.expect_error($q$
  select public.admin_finalize_round('30000000-0000-0000-0000-000000000005')
$q$, 'membro comum não encerra rodada');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-00000000000a');
select pg_temp.expect_error($q$
  select public.admin_finalize_round('30000000-0000-0000-0000-000000000005')
$q$, 'não encerra rodada sem placar');
select pg_temp.expect_error(
  format('select public.admin_finalize_round(%L)', :'after_moved'),
  'não encerra rodada antes do jogo');
select pg_temp.expect(
  public.ensure_group_active_round('20000000-0000-0000-0000-000000000001')
    = '30000000-0000-0000-0000-000000000005',
  'rodada recém-jogada segue ativa antes de encerrar');
insert into public.round_results (round_id, blue_score, black_score, updated_by)
  values ('30000000-0000-0000-0000-000000000005', 4, 2, '10000000-0000-0000-0000-00000000000a');
select public.admin_finalize_round('30000000-0000-0000-0000-000000000005');
select public.admin_finalize_round('30000000-0000-0000-0000-000000000005');
select pg_temp.expect(
  (select status = 'finalized' and evaluation_closed_at is not null
     from public.rounds where id = '30000000-0000-0000-0000-000000000005'),
  'admin encerra a rodada e fecha a votação (e repetir não dá erro)');
select pg_temp.expect_error($q$
  update public.round_results set blue_score = 9
   where round_id = '30000000-0000-0000-0000-000000000005'
$q$, 'placar de rodada encerrada fica travado');
select pg_temp.expect(
  public.ensure_group_active_round('20000000-0000-0000-0000-000000000001')
    = :'after_moved'::uuid,
  'rodada encerrada libera a próxima como ativa');
select public.admin_reopen_round('30000000-0000-0000-0000-000000000005');
select pg_temp.expect(
  (select status = 'scheduled' and evaluation_closed_at is not null
     from public.rounds where id = '30000000-0000-0000-0000-000000000005'),
  'admin reabre a rodada para corrigir (votação segue fechada)');
update public.round_results set blue_score = 5
 where round_id = '30000000-0000-0000-0000-000000000005';
select pg_temp.expect(
  (select blue_score = 5 from public.round_results
    where round_id = '30000000-0000-0000-0000-000000000005'),
  'rodada reaberta aceita correção do placar');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-00000000000b');
select pg_temp.expect_error($q$
  select public.admin_reopen_round('30000000-0000-0000-0000-000000000005')
$q$, 'membro comum não reabre rodada');
select pg_temp.logout();

update public.rounds set evaluation_closes_at = now() - interval '1 minute', evaluation_closed_at = null
 where id = '30000000-0000-0000-0000-000000000005';

select pg_temp.login('00000000-0000-0000-0000-00000000000c');
select pg_temp.expect(
  public.ensure_group_active_round('20000000-0000-0000-0000-000000000001') is not null,
  'membro abre o app depois do prazo da rodada');
select pg_temp.expect(
  (select status = 'finalized' and evaluation_closed_at = evaluation_closes_at
     from public.rounds where id = '30000000-0000-0000-0000-000000000005'),
  'rodada com placar encerra sozinha no fim do prazo');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-00000000000a');
select pg_temp.expect_error($q$
  select public.admin_reopen_round('30000000-0000-0000-0000-000000000005')
$q$, 'não reabre rodada depois do prazo');
select pg_temp.logout();

-- Lembretes no celular
select pg_temp.login('00000000-0000-0000-0000-00000000000b');
select public.save_push_subscription('https://push.example.com/abc', 'p256dh-chave-teste', 'auth-teste');
select public.save_push_subscription('https://push.example.com/abc', 'p256dh-chave-nova', 'auth-nova');
select pg_temp.expect(
  (select count(*) = 1 and min(p256dh) = 'p256dh-chave-nova' from public.push_subscriptions),
  'jogador salva a inscrição do aparelho (sem duplicar)');
select pg_temp.expect_error($q$
  select public.save_push_subscription('http://inseguro.example.com/x', 'p256dh-chave-teste', 'auth-teste')
$q$, 'endereço sem https é recusado');
select pg_temp.expect_error($q$
  insert into public.push_subscriptions (player_id, endpoint, p256dh, auth)
  values ('10000000-0000-0000-0000-00000000000c', 'https://push.example.com/x', 'p256dh-chave', 'auth')
$q$, 'ninguém grava inscrição direto na tabela');
select pg_temp.expect_error($q$
  select * from public.push_notifications_sent
$q$, 'app não lê o controle de avisos enviados');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-00000000000c');
select pg_temp.expect(
  (select count(*) = 0 from public.push_subscriptions),
  'jogador não vê a inscrição de outro');
select public.delete_push_subscription('https://push.example.com/abc');
select pg_temp.logout();
select pg_temp.expect(
  (select count(*) = 1 from public.push_subscriptions),
  'jogador não apaga a inscrição de outro');

select pg_temp.login('00000000-0000-0000-0000-00000000000c');
select public.save_push_subscription('https://push.example.com/abc', 'p256dh-chave-c', 'auth-c');
select pg_temp.logout();
select pg_temp.expect(
  (select player_id = '10000000-0000-0000-0000-00000000000c' from public.push_subscriptions
    where endpoint = 'https://push.example.com/abc'),
  'aparelho que troca de conta passa a avisar a conta nova');

select pg_temp.login('00000000-0000-0000-0000-00000000000c');
select public.delete_push_subscription('https://push.example.com/abc');
select pg_temp.logout();
select pg_temp.expect(
  (select count(*) = 0 from public.push_subscriptions),
  'jogador desliga os lembretes do próprio aparelho');

-- O agendador (chave de serviço) cria a rodada mesmo sem ser do grupo.
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;
select pg_temp.expect(
  public.ensure_group_active_round('20000000-0000-0000-0000-000000000002') is not null,
  'agendador dos lembretes cria a rodada da semana');
reset role;
select set_config('request.jwt.claims', '', true);
select pg_temp.login('00000000-0000-0000-0000-00000000000b');
select pg_temp.expect_error($q$
  select public.ensure_group_active_round('20000000-0000-0000-0000-000000000002')
$q$, 'jogador de fora continua sem criar rodada em outro grupo');
select pg_temp.logout();

set local role anon;
select pg_temp.expect_error($q$
  select public.admin_cancel_round('30000000-0000-0000-0000-000000000002', 'Anônimo')
$q$, 'visitante sem login não cancela jogo');
reset role;
set local role anon;
select pg_temp.expect_error($q$
  select public.admin_finalize_round('30000000-0000-0000-0000-000000000005')
$q$, 'visitante sem login não encerra rodada');
reset role;

set local role anon;
select pg_temp.expect_error($q$
  select public.save_push_subscription('https://push.example.com/anon', 'p256dh-chave-teste', 'auth-teste')
$q$, 'visitante sem login não salva inscrição');
reset role;

-- ---------- Excluir a própria conta ----------
set local role anon;
select pg_temp.expect_error($q$
  select public.delete_my_account()
$q$, 'visitante sem login não exclui conta');
reset role;

select pg_temp.login('00000000-0000-0000-0000-00000000000a');
select pg_temp.expect_error($q$
  select public.delete_my_account()
$q$, 'único admin com grupo ativo não exclui a conta');
select pg_temp.logout();

select pg_temp.login('00000000-0000-0000-0000-00000000000d');
select public.delete_my_account();
select pg_temp.logout();
select pg_temp.expect(
  (select name = 'Ex-jogador' and nickname is null and avatar_url is null and auth_user_id is null
     from public.players where id = '10000000-0000-0000-0000-00000000000d'),
  'conta excluída vira Ex-jogador sem login');
select pg_temp.expect(
  not exists (select 1 from auth.users where id = '00000000-0000-0000-0000-00000000000d'),
  'login da conta excluída some');
select pg_temp.expect(
  not exists (select 1 from public.group_members
               where player_id = '10000000-0000-0000-0000-00000000000d' and active),
  'conta excluída sai dos grupos');
select pg_temp.expect(
  exists (select 1 from public.round_assignments
           where player_id = '10000000-0000-0000-0000-00000000000d'),
  'histórico dos jogos continua');

do $$ begin raise notice 'TODOS OS TESTES PASSARAM'; end $$;

rollback;
