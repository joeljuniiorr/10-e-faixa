-- 10 e Faixa: administrador gerencia os mensalistas pelo app.
--
-- Antes, jogador novo só entrava pelo banco. Agora o admin pode:
--   * adicionar um mensalista (cria o jogador sem conta e o liga ao grupo);
--   * desativar um mensalista (sai das listas, times e rankings, perde o
--     acesso ao grupo) e reativar depois. Nada é apagado.
-- Tudo passa por funções que conferem se quem chama é admin do grupo.

create or replace function public.admin_add_group_player(
  target_group_id uuid,
  player_name text,
  player_nickname text default null
)
 returns uuid
 language plpgsql
 volatile
 security definer
 set search_path to ''
as $function$
declare
  cleaned_name text;
  cleaned_nickname text;
  new_player_id uuid;
begin
  if not private.current_player_is_group_admin(target_group_id) then
    raise exception 'Só o administrador do grupo pode adicionar mensalistas.'
      using errcode = '42501';
  end if;

  cleaned_name := btrim(regexp_replace(coalesce(player_name, ''), '\s+', ' ', 'g'));
  cleaned_nickname := nullif(
    btrim(regexp_replace(coalesce(player_nickname, ''), '\s+', ' ', 'g')),
    ''
  );

  if char_length(cleaned_name) < 2 or char_length(cleaned_name) > 40 then
    raise exception 'O nome precisa ter entre 2 e 40 caracteres.'
      using errcode = '22023';
  end if;

  if cleaned_nickname is not null and char_length(cleaned_nickname) > 24 then
    raise exception 'O apelido pode ter no máximo 24 caracteres.'
      using errcode = '22001';
  end if;

  if exists (
    select 1
    from public.group_members gm
    join public.players p on p.id = gm.player_id
    where gm.group_id = target_group_id
      and lower(coalesce(p.nickname, p.name)) = lower(coalesce(cleaned_nickname, cleaned_name))
  ) then
    raise exception 'Já existe um mensalista com esse nome no grupo.'
      using errcode = '23505';
  end if;

  insert into public.players (name, nickname)
  values (cleaned_name, cleaned_nickname)
  returning id into new_player_id;

  insert into public.group_members (group_id, player_id, role, active)
  values (target_group_id, new_player_id, 'member', true);

  return new_player_id;
end;
$function$;

create or replace function public.admin_set_member_active(
  target_group_id uuid,
  target_player_id uuid,
  make_active boolean
)
 returns void
 language plpgsql
 volatile
 security definer
 set search_path to ''
as $function$
begin
  if not private.current_player_is_group_admin(target_group_id) then
    raise exception 'Só o administrador do grupo pode mudar mensalistas.'
      using errcode = '42501';
  end if;

  if target_player_id = private.current_player_id() then
    raise exception 'Você não pode desativar a si mesmo.'
      using errcode = '42501';
  end if;

  update public.group_members
     set active = coalesce(make_active, false)
   where group_id = target_group_id
     and player_id = target_player_id;

  if not found then
    raise exception 'Mensalista não encontrado neste grupo.'
      using errcode = 'P0002';
  end if;
end;
$function$;

create or replace function public.get_group_inactive_members(target_group_id uuid)
 returns table(player_id uuid, player_name text, has_account boolean)
 language plpgsql
 stable
 security definer
 set search_path to ''
as $function$
begin
  if not private.current_player_is_group_admin(target_group_id) then
    return;
  end if;

  return query
  select p.id, coalesce(p.nickname, p.name), p.auth_user_id is not null
  from public.group_members gm
  join public.players p on p.id = gm.player_id
  where gm.group_id = target_group_id
    and gm.active = false
  order by coalesce(p.nickname, p.name);
end;
$function$;

revoke execute on function public.admin_add_group_player(uuid, text, text) from public, anon;
grant execute on function public.admin_add_group_player(uuid, text, text) to authenticated;
revoke execute on function public.admin_set_member_active(uuid, uuid, boolean) from public, anon;
grant execute on function public.admin_set_member_active(uuid, uuid, boolean) to authenticated;
revoke execute on function public.get_group_inactive_members(uuid) from public, anon;
grant execute on function public.get_group_inactive_members(uuid) to authenticated;
