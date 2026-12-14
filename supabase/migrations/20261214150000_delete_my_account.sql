-- 10 e Faixa: excluir a própria conta (exigência da App Store e da
-- Google Play).
--
-- O histórico do grupo (placar, times, gols, caixa) continua de pé, mas
-- sem a pessoa: o jogador vira "Ex-jogador", perde apelido, foto e
-- boneco, sai dos grupos, os lembretes do aparelho são apagados e o
-- login (auth.users) é excluído. A foto no Storage o app apaga antes de
-- chamar esta função (a policy só deixa o dono apagar a própria pasta).
--
-- Único admin de um grupo com outros mensalistas ativos não pode sair
-- assim: o grupo ficaria sem ninguém para administrar.

create or replace function public.delete_my_account()
 returns void
 language plpgsql
 volatile
 security definer
 set search_path to ''
as $function$
declare
  caller_id uuid := (select auth.uid());
  caller_player uuid := private.current_player_id();
  orphan_group text;
begin
  if caller_id is null or caller_player is null then
    raise exception 'Faça login para excluir a conta.'
      using errcode = '42501';
  end if;

  select g.name
    into orphan_group
    from public.group_members me
    join public.groups g on g.id = me.group_id
   where me.player_id = caller_player
     and me.active
     and me.role = 'admin'
     and not exists (
       select 1 from public.group_members other
        where other.group_id = me.group_id
          and other.player_id <> caller_player
          and other.active
          and other.role = 'admin'
     )
     and exists (
       select 1 from public.group_members other
        where other.group_id = me.group_id
          and other.player_id <> caller_player
          and other.active
     )
   limit 1;

  if orphan_group is not null then
    raise exception 'Você é o único admin de "%". Passe o admin para outra pessoa antes de excluir a conta.', orphan_group
      using errcode = '22023';
  end if;

  delete from public.push_subscriptions where player_id = caller_player;

  delete from public.group_invites
   where player_id = caller_player
     and accepted_at is null;

  update public.group_members
     set active = false
   where player_id = caller_player;

  update public.players
     set name = 'Ex-jogador',
         nickname = null,
         avatar_url = null,
         avatar_look = null
   where id = caller_player;

  -- players.auth_user_id fica null sozinho (on delete set null).
  delete from auth.users where id = caller_id;
end;
$function$;

revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
