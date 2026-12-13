-- 10 e Faixa: convites para ligar uma conta a um jogador do grupo.
--
-- Fluxo:
-- 1. O admin gera um convite para um jogador que ainda não tem conta
--    (create_group_invite) e manda o link /convite/<token> no WhatsApp.
-- 2. Quem recebe abre o link, vê para qual grupo e jogador é o convite
--    (get_group_invite) e cria a conta ou entra.
-- 3. Já logado, aceita o convite (accept_group_invite), e a conta passa a
--    ser desse jogador (players.auth_user_id).
--
-- A tabela não tem políticas de leitura/escrita: tudo passa pelas funções,
-- que validam admin, validade e uso único do convite.

create table public.group_invites (
  token uuid not null default gen_random_uuid(),
  group_id uuid not null,
  player_id uuid not null,
  created_by uuid not null,
  created_at timestamp with time zone not null default now(),
  expires_at timestamp with time zone not null default (now() + interval '14 days'),
  accepted_at timestamp with time zone,
  accepted_by uuid
);

alter table public.group_invites add constraint group_invites_pkey PRIMARY KEY (token);
alter table public.group_invites add constraint group_invites_member_fkey FOREIGN KEY (group_id, player_id) REFERENCES group_members(group_id, player_id) ON DELETE CASCADE;
alter table public.group_invites add constraint group_invites_created_by_fkey FOREIGN KEY (created_by) REFERENCES players(id) ON DELETE CASCADE;
alter table public.group_invites add constraint group_invites_accepted_by_fkey FOREIGN KEY (accepted_by) REFERENCES auth.users(id) ON DELETE SET NULL;
alter table public.group_invites add constraint group_invites_accepted_check CHECK (((accepted_at IS NULL) = (accepted_by IS NULL)));

create index group_invites_group_player_idx on public.group_invites (group_id, player_id);

alter table public.group_invites enable row level security;
revoke all on table public.group_invites from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Admin gera (ou reaproveita) um convite válido para um jogador sem conta.
-- ---------------------------------------------------------------------------
create or replace function public.create_group_invite(target_group_id uuid, target_player_id uuid)
 returns uuid
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  admin_player_id uuid;
  invite_token uuid;
begin
  if not private.current_player_is_group_admin(target_group_id) then
    raise exception 'Apenas administradores podem convidar jogadores.';
  end if;

  if not private.player_is_active_group_member(target_group_id, target_player_id) then
    raise exception 'Jogador não encontrado neste grupo.';
  end if;

  if exists (
    select 1
    from public.players p
    where p.id = target_player_id
      and p.auth_user_id is not null
  ) then
    raise exception 'Este jogador já tem conta.';
  end if;

  select gi.token
  into invite_token
  from public.group_invites gi
  where gi.group_id = target_group_id
    and gi.player_id = target_player_id
    and gi.accepted_at is null
    and gi.expires_at > now() + interval '1 day'
  order by gi.created_at desc
  limit 1;

  if invite_token is not null then
    return invite_token;
  end if;

  admin_player_id := private.current_player_id();

  insert into public.group_invites (group_id, player_id, created_by)
  values (target_group_id, target_player_id, admin_player_id)
  returning token into invite_token;

  return invite_token;
end;
$function$;

-- ---------------------------------------------------------------------------
-- Mostra para quem é o convite. Pode ser chamada sem login: quem tem o link
-- (token aleatório) já sabe que foi convidado.
-- status: valid | expired | used | not_found
-- ---------------------------------------------------------------------------
create or replace function public.get_group_invite(invite_token uuid)
 returns table(status text, group_name text, player_name text)
 language plpgsql
 stable
 security definer
 set search_path to ''
as $function$
declare
  invite record;
begin
  select
    gi.accepted_at,
    gi.expires_at,
    g.name as group_name,
    coalesce(p.nickname, p.name) as player_name,
    p.auth_user_id
  into invite
  from public.group_invites gi
  join public.groups g on g.id = gi.group_id
  join public.players p on p.id = gi.player_id
  where gi.token = invite_token;

  if not found then
    return query select 'not_found'::text, null::text, null::text;
    return;
  end if;

  if invite.accepted_at is not null or invite.auth_user_id is not null then
    return query select 'used'::text, invite.group_name, invite.player_name;
    return;
  end if;

  if invite.expires_at <= now() then
    return query select 'expired'::text, invite.group_name, invite.player_name;
    return;
  end if;

  return query select 'valid'::text, invite.group_name, invite.player_name;
end;
$function$;

-- ---------------------------------------------------------------------------
-- Usuário logado aceita o convite: a conta dele vira a conta do jogador.
-- ---------------------------------------------------------------------------
create or replace function public.accept_group_invite(invite_token uuid)
 returns uuid
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  caller_id uuid := (select auth.uid());
  invite record;
  linked_player_id uuid;
begin
  if caller_id is null then
    raise exception 'Entre na sua conta para aceitar o convite.';
  end if;

  select gi.token, gi.group_id, gi.player_id, gi.accepted_at, gi.accepted_by, gi.expires_at
  into invite
  from public.group_invites gi
  where gi.token = invite_token
  for update;

  if not found then
    raise exception 'Convite não encontrado.';
  end if;

  -- Repetir o aceite com a mesma conta não é erro.
  if invite.accepted_by = caller_id then
    return invite.player_id;
  end if;

  if invite.accepted_at is not null then
    raise exception 'Este convite já foi usado.';
  end if;

  if invite.expires_at <= now() then
    raise exception 'Este convite expirou. Peça um novo ao administrador.';
  end if;

  select p.id
  into linked_player_id
  from public.players p
  where p.auth_user_id = caller_id;

  if linked_player_id is not null then
    raise exception 'Esta conta já está ligada a outro jogador.';
  end if;

  update public.players
  set auth_user_id = caller_id
  where id = invite.player_id
    and auth_user_id is null;

  if not found then
    raise exception 'Este jogador já tem conta.';
  end if;

  update public.group_invites
  set accepted_at = now(),
      accepted_by = caller_id
  where token = invite.token;

  return invite.player_id;
end;
$function$;

revoke execute on function public.create_group_invite(uuid, uuid) from public, anon;
grant execute on function public.create_group_invite(uuid, uuid) to authenticated;

revoke execute on function public.get_group_invite(uuid) from public;
grant execute on function public.get_group_invite(uuid) to anon, authenticated;

revoke execute on function public.accept_group_invite(uuid) from public, anon;
grant execute on function public.accept_group_invite(uuid) to authenticated;
