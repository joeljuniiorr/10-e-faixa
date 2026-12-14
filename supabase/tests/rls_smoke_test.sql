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

do $$ begin raise notice 'TODOS OS TESTES PASSARAM'; end $$;

rollback;
