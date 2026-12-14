-- 10 e Faixa: visual do boneco 3D de cada jogador.
--
-- * players.avatar_look guarda um JSON pequeno (pele, cabelo, barba,
--   uniforme, número e chuteira). Quem é do grupo já enxerga a linha do
--   jogador, então enxerga o boneco também.
-- * A tabela players continua sem UPDATE direto: só a função
--   update_my_avatar_look grava, e só na linha de quem está logado,
--   aceitando apenas as chaves e valores conhecidos.

alter table public.players
  add column if not exists avatar_look jsonb;

alter table public.players
  drop constraint if exists players_avatar_look_shape;

alter table public.players
  add constraint players_avatar_look_shape check (
    avatar_look is null
    or (jsonb_typeof(avatar_look) = 'object' and pg_column_size(avatar_look) <= 1024)
  );

create or replace function public.update_my_avatar_look(new_look jsonb)
 returns jsonb
 language plpgsql
 volatile
 security definer
 set search_path to ''
as $function$
declare
  caller_id uuid := (select auth.uid());
  allowed_keys constant text[] := array[
    'skin', 'hairStyle', 'hairColor', 'beard', 'kit', 'number', 'boots'
  ];
  look_key text;
  saved_look jsonb;
begin
  if caller_id is null then
    raise exception 'Faça login para personalizar o boneco.'
      using errcode = '42501';
  end if;

  if new_look is null or jsonb_typeof(new_look) <> 'object' then
    raise exception 'Visual inválido.'
      using errcode = '22023';
  end if;

  for look_key in select jsonb_object_keys(new_look) loop
    if not (look_key = any (allowed_keys)) then
      raise exception 'Visual inválido.'
        using errcode = '22023';
    end if;
  end loop;

  if (new_look ? 'skin' and coalesce(new_look->>'skin', '') !~ '^#[0-9a-f]{6}$')
     or (new_look ? 'hairColor' and coalesce(new_look->>'hairColor', '') !~ '^#[0-9a-f]{6}$')
     or (new_look ? 'boots' and coalesce(new_look->>'boots', '') !~ '^#[0-9a-f]{6}$')
     or (new_look ? 'hairStyle' and coalesce(new_look->>'hairStyle', '') not in
          ('curto', 'raspado', 'black', 'moicano', 'careca', 'longo'))
     or (new_look ? 'kit' and coalesce(new_look->>'kit', '') not in ('blue', 'black'))
     or (new_look ? 'beard' and jsonb_typeof(new_look->'beard') <> 'boolean')
     or (new_look ? 'number' and (
          jsonb_typeof(new_look->'number') <> 'number'
          or (new_look->>'number') !~ '^[0-9]{1,2}$'
        )) then
    raise exception 'Visual inválido.'
      using errcode = '22023';
  end if;

  update public.players
     set avatar_look = new_look
   where auth_user_id = caller_id
  returning avatar_look into saved_look;

  if not found then
    raise exception 'Jogador não encontrado para esta conta.'
      using errcode = 'P0002';
  end if;

  return saved_look;
end;
$function$;

revoke execute on function public.update_my_avatar_look(jsonb) from public, anon;
grant execute on function public.update_my_avatar_look(jsonb) to authenticated;
