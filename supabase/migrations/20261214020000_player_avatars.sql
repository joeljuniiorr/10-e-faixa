-- 10 e Faixa: foto de perfil de cada jogador.
--
-- * Bucket público "avatars" (qualquer um com o link vê a foto, como um
--   avatar de grupo de WhatsApp), até 2 MB, só JPEG, PNG ou WebP.
-- * Cada conta só mexe na própria pasta: avatars/<auth.uid()>/arquivo.
-- * A tabela players continua sem UPDATE direto. A função update_my_avatar
--   grava em players.avatar_url o caminho do arquivo (não a URL completa),
--   e só aceita arquivo dentro da pasta de quem está logado.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'avatars',
  'avatars',
  true,
  2097152,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "avatars: dono vê a própria pasta" on storage.objects;
create policy "avatars: dono vê a própria pasta"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "avatars: dono envia na própria pasta" on storage.objects;
create policy "avatars: dono envia na própria pasta"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "avatars: dono troca na própria pasta" on storage.objects;
create policy "avatars: dono troca na própria pasta"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "avatars: dono apaga na própria pasta" on storage.objects;
create policy "avatars: dono apaga na própria pasta"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create or replace function public.update_my_avatar(new_avatar_path text)
 returns text
 language plpgsql
 volatile
 security definer
 set search_path to ''
as $function$
declare
  caller_id uuid := (select auth.uid());
  cleaned_path text := nullif(btrim(coalesce(new_avatar_path, '')), '');
  saved_path text;
begin
  if caller_id is null then
    raise exception 'Faça login para trocar a foto.'
      using errcode = '42501';
  end if;

  -- Só arquivos de imagem dentro da pasta da própria conta, sem subpastas.
  if cleaned_path is not null
     and cleaned_path !~ ('^' || caller_id::text || '/[A-Za-z0-9_-]{1,64}\.(jpg|jpeg|png|webp)$') then
    raise exception 'Foto inválida.'
      using errcode = '22023';
  end if;

  update public.players
     set avatar_url = cleaned_path
   where auth_user_id = caller_id
  returning avatar_url into saved_path;

  if not found then
    raise exception 'Jogador não encontrado para esta conta.'
      using errcode = 'P0002';
  end if;

  return saved_path;
end;
$function$;

revoke execute on function public.update_my_avatar(text) from public, anon;
grant execute on function public.update_my_avatar(text) to authenticated;
