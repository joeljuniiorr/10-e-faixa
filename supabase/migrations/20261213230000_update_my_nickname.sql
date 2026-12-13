-- 10 e Faixa: cada jogador pode trocar o próprio apelido.
--
-- Não abrimos UPDATE direto na tabela players: com uma policy de UPDATE o
-- jogador também conseguiria mexer em name e auth_user_id. A função muda só
-- o apelido de quem está logado e valida o texto.

create or replace function public.update_my_nickname(new_nickname text)
 returns text
 language plpgsql
 volatile
 security definer
 set search_path to ''
as $function$
declare
  cleaned_nickname text;
  saved_nickname text;
begin
  if (select auth.uid()) is null then
    raise exception 'Faça login para trocar o apelido.'
      using errcode = '42501';
  end if;

  -- Tira espaços das pontas e junta espaços repetidos; vazio vira sem apelido.
  cleaned_nickname := nullif(
    btrim(regexp_replace(coalesce(new_nickname, ''), '\s+', ' ', 'g')),
    ''
  );

  if cleaned_nickname is not null
     and char_length(cleaned_nickname) > 24 then
    raise exception 'O apelido pode ter no máximo 24 caracteres.'
      using errcode = '22001';
  end if;

  update public.players
     set nickname = cleaned_nickname
   where auth_user_id = (select auth.uid())
  returning nickname into saved_nickname;

  if not found then
    raise exception 'Jogador não encontrado para esta conta.'
      using errcode = 'P0002';
  end if;

  return saved_nickname;
end;
$function$;

revoke execute on function public.update_my_nickname(text) from public, anon;
grant execute on function public.update_my_nickname(text) to authenticated;
