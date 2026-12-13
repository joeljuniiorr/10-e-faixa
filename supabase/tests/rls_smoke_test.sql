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
  ('00000000-0000-0000-0000-0000000000ff');

insert into public.players (id, auth_user_id, name) values
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'Admin'),
  ('10000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'Bruno'),
  ('10000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-00000000000c', 'Caio'),
  ('10000000-0000-0000-0000-00000000000d', '00000000-0000-0000-0000-00000000000d', 'Davi'),
  ('10000000-0000-0000-0000-0000000000ff', '00000000-0000-0000-0000-0000000000ff', 'Forasteiro');

insert into public.groups (id, name, created_by) values
  ('20000000-0000-0000-0000-000000000001', 'Grupo Teste', '10000000-0000-0000-0000-00000000000a'),
  ('20000000-0000-0000-0000-000000000002', 'Outro Grupo', '10000000-0000-0000-0000-0000000000ff');

insert into public.group_members (group_id, player_id, role) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-00000000000a', 'admin'),
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-00000000000b', 'member'),
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-00000000000c', 'member'),
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-00000000000d', 'member'),
  ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-0000000000ff', 'admin');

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

do $$ begin raise notice 'TODOS OS TESTES PASSARAM'; end $$;

rollback;
