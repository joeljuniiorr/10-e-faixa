-- 10 e Faixa: mural do grupo.
--
-- * Recados de até 500 letras, com reações (👍 ⚽ 🔥 😂 🙏) e recados
--   fixados pelo admin no topo.
-- * Só quem é do grupo lê. Ninguém grava direto nas tabelas: tudo passa
--   pelas funções abaixo, que conferem quem pode o quê.
-- * Quem escreveu ou o admin apaga. Limite de 20 recados por hora por
--   pessoa, para ninguém lotar o mural.
-- * group_wall_reads guarda até quando cada um leu, para o aviso de
--   recado novo no menu.

create table if not exists public.group_posts (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  author_id uuid references public.players(id) on delete set null,
  body text not null check (char_length(btrim(body)) between 1 and 500),
  pinned boolean not null default false,
  created_at timestamp with time zone not null default now()
);

create index if not exists group_posts_group_created_idx
  on public.group_posts (group_id, created_at desc);

create table if not exists public.group_post_reactions (
  post_id uuid not null references public.group_posts(id) on delete cascade,
  player_id uuid not null references public.players(id) on delete cascade,
  emoji text not null check (emoji in ('👍', '⚽', '🔥', '😂', '🙏')),
  created_at timestamp with time zone not null default now(),
  primary key (post_id, player_id, emoji)
);

create table if not exists public.group_wall_reads (
  group_id uuid not null references public.groups(id) on delete cascade,
  player_id uuid not null references public.players(id) on delete cascade,
  last_read_at timestamp with time zone not null default now(),
  primary key (group_id, player_id)
);

alter table public.group_posts enable row level security;
alter table public.group_post_reactions enable row level security;
alter table public.group_wall_reads enable row level security;

revoke all on table public.group_posts from anon, authenticated;
revoke all on table public.group_post_reactions from anon, authenticated;
revoke all on table public.group_wall_reads from anon, authenticated;
grant select on table public.group_posts to authenticated;
grant select on table public.group_post_reactions to authenticated;
grant select on table public.group_wall_reads to authenticated;

drop policy if exists "group members can read posts" on public.group_posts;
create policy "group members can read posts" on public.group_posts
  for select to authenticated
  using (group_id in (select private.current_player_group_ids()));

drop policy if exists "group members can read post reactions" on public.group_post_reactions;
create policy "group members can read post reactions" on public.group_post_reactions
  for select to authenticated
  using (exists (
    select 1 from public.group_posts p
    where p.id = group_post_reactions.post_id
      and p.group_id in (select private.current_player_group_ids())
  ));

drop policy if exists "players read own wall reads" on public.group_wall_reads;
create policy "players read own wall reads" on public.group_wall_reads
  for select to authenticated
  using (player_id = private.current_player_id());

create or replace function public.create_group_post(target_group_id uuid, post_body text)
 returns uuid
 language plpgsql
 volatile
 security definer
 set search_path to ''
as $function$
declare
  caller_player_id uuid := private.current_player_id();
  cleaned_body text := btrim(coalesce(post_body, ''));
  new_post_id uuid;
begin
  if caller_player_id is null
     or not private.player_is_active_group_member(target_group_id, caller_player_id) then
    raise exception 'Só quem é do grupo escreve no mural.'
      using errcode = '42501';
  end if;

  if char_length(cleaned_body) < 1 or char_length(cleaned_body) > 500 then
    raise exception 'O recado precisa ter de 1 a 500 letras.'
      using errcode = '22023';
  end if;

  if (select count(*) from public.group_posts p
      where p.author_id = caller_player_id
        and p.created_at > now() - interval '1 hour') >= 20 then
    raise exception 'Calma! Espere um pouco antes de mandar outro recado.'
      using errcode = '22023';
  end if;

  insert into public.group_posts (group_id, author_id, body)
  values (target_group_id, caller_player_id, cleaned_body)
  returning id into new_post_id;

  insert into public.group_wall_reads (group_id, player_id, last_read_at)
  values (target_group_id, caller_player_id, now())
  on conflict (group_id, player_id) do update set last_read_at = excluded.last_read_at;

  return new_post_id;
end;
$function$;

create or replace function public.delete_group_post(target_post_id uuid)
 returns void
 language plpgsql
 volatile
 security definer
 set search_path to ''
as $function$
declare
  post public.group_posts%rowtype;
  caller_player_id uuid := private.current_player_id();
begin
  select * into post from public.group_posts where id = target_post_id;

  if not found then
    raise exception 'Recado não encontrado.'
      using errcode = 'P0002';
  end if;

  if caller_player_id is null
     or not (
       (post.author_id = caller_player_id
         and private.player_is_active_group_member(post.group_id, caller_player_id))
       or private.current_player_is_group_admin(post.group_id)
     ) then
    raise exception 'Só quem escreveu ou o administrador apaga o recado.'
      using errcode = '42501';
  end if;

  delete from public.group_posts where id = target_post_id;
end;
$function$;

create or replace function public.admin_pin_group_post(target_post_id uuid, should_pin boolean)
 returns boolean
 language plpgsql
 volatile
 security definer
 set search_path to ''
as $function$
declare
  post public.group_posts%rowtype;
begin
  select * into post from public.group_posts where id = target_post_id;

  if not found then
    raise exception 'Recado não encontrado.'
      using errcode = 'P0002';
  end if;

  if not private.current_player_is_group_admin(post.group_id) then
    raise exception 'Só o administrador fixa recados.'
      using errcode = '42501';
  end if;

  if coalesce(should_pin, false)
     and not post.pinned
     and (select count(*) from public.group_posts p
          where p.group_id = post.group_id and p.pinned) >= 3 then
    raise exception 'Já tem 3 recados fixados. Desafixe um antes.'
      using errcode = '22023';
  end if;

  update public.group_posts
     set pinned = coalesce(should_pin, false)
   where id = target_post_id;

  return coalesce(should_pin, false);
end;
$function$;

create or replace function public.toggle_post_reaction(target_post_id uuid, reaction text)
 returns boolean
 language plpgsql
 volatile
 security definer
 set search_path to ''
as $function$
declare
  post public.group_posts%rowtype;
  caller_player_id uuid := private.current_player_id();
begin
  select * into post from public.group_posts where id = target_post_id;

  if not found then
    raise exception 'Recado não encontrado.'
      using errcode = 'P0002';
  end if;

  if caller_player_id is null
     or not private.player_is_active_group_member(post.group_id, caller_player_id) then
    raise exception 'Só quem é do grupo reage aos recados.'
      using errcode = '42501';
  end if;

  if reaction is null or reaction not in ('👍', '⚽', '🔥', '😂', '🙏') then
    raise exception 'Reação inválida.'
      using errcode = '22023';
  end if;

  delete from public.group_post_reactions
  where post_id = target_post_id
    and player_id = caller_player_id
    and emoji = reaction;

  if found then
    return false;
  end if;

  insert into public.group_post_reactions (post_id, player_id, emoji)
  values (target_post_id, caller_player_id, reaction);

  return true;
end;
$function$;

create or replace function public.mark_group_wall_read(target_group_id uuid)
 returns timestamp with time zone
 language plpgsql
 volatile
 security definer
 set search_path to ''
as $function$
declare
  caller_player_id uuid := private.current_player_id();
  read_at timestamp with time zone := now();
begin
  if caller_player_id is null
     or not private.player_is_active_group_member(target_group_id, caller_player_id) then
    raise exception 'Só quem é do grupo lê o mural.'
      using errcode = '42501';
  end if;

  insert into public.group_wall_reads (group_id, player_id, last_read_at)
  values (target_group_id, caller_player_id, read_at)
  on conflict (group_id, player_id) do update set last_read_at = excluded.last_read_at;

  return read_at;
end;
$function$;

revoke execute on function public.create_group_post(uuid, text) from public, anon;
revoke execute on function public.delete_group_post(uuid) from public, anon;
revoke execute on function public.admin_pin_group_post(uuid, boolean) from public, anon;
revoke execute on function public.toggle_post_reaction(uuid, text) from public, anon;
revoke execute on function public.mark_group_wall_read(uuid) from public, anon;
grant execute on function public.create_group_post(uuid, text) to authenticated;
grant execute on function public.delete_group_post(uuid) to authenticated;
grant execute on function public.admin_pin_group_post(uuid, boolean) to authenticated;
grant execute on function public.toggle_post_reaction(uuid, text) to authenticated;
grant execute on function public.mark_group_wall_read(uuid) to authenticated;
