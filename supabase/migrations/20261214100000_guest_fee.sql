-- 10 e Faixa: avulso paga por jogo.
--
-- * O admin define no Caixa quanto o avulso paga por jogo.
-- * Na rodada, o admin marca "Recebi" em cada avulso: isso lança a entrada
--   no caixa ("Avulso: Nome (dd/mm)"). Desmarcar apaga esse lançamento.
-- * Se o avulso sair da rodada depois de pagar, o dinheiro continua no
--   caixa (o lançamento fica).

alter table public.group_finance_settings
  add column if not exists guest_fee_cents integer not null default 0;

alter table public.group_finance_settings drop constraint if exists group_finance_settings_guest_fee_range;
alter table public.group_finance_settings add constraint group_finance_settings_guest_fee_range
  check (guest_fee_cents between 0 and 10000000);

alter table public.round_guests
  add column if not exists paid_entry_id uuid references public.group_cash_entries(id) on delete set null;

create or replace function public.admin_set_guest_fee(target_group_id uuid, new_guest_fee_cents integer)
 returns integer
 language plpgsql
 volatile
 security definer
 set search_path to ''
as $function$
begin
  if not private.current_player_is_group_admin(target_group_id) then
    raise exception 'Só o administrador do grupo muda o valor do avulso.'
      using errcode = '42501';
  end if;

  if new_guest_fee_cents is null
     or new_guest_fee_cents < 0
     or new_guest_fee_cents > 10000000 then
    raise exception 'Valor do avulso inválido.'
      using errcode = '22023';
  end if;

  insert into public.group_finance_settings (group_id, guest_fee_cents, updated_by, updated_at)
  values (target_group_id, new_guest_fee_cents, private.current_player_id(), now())
  on conflict (group_id) do update
    set guest_fee_cents = excluded.guest_fee_cents,
        updated_by = excluded.updated_by,
        updated_at = excluded.updated_at;

  return new_guest_fee_cents;
end;
$function$;

create or replace function public.admin_set_guest_paid(
  target_round_id uuid,
  target_player_id uuid,
  is_paid boolean
)
 returns boolean
 language plpgsql
 volatile
 security definer
 set search_path to ''
as $function$
declare
  target_round public.rounds%rowtype;
  guest public.round_guests%rowtype;
  fee integer;
  guest_name text;
  group_timezone text;
  new_entry_id uuid;
  old_entry_id uuid;
begin
  select * into target_round from public.rounds where id = target_round_id;

  if not found then
    raise exception 'Rodada não encontrada.'
      using errcode = 'P0002';
  end if;

  if not private.current_player_is_group_admin(target_round.group_id) then
    raise exception 'Só o administrador marca o pagamento do avulso.'
      using errcode = '42501';
  end if;

  select * into guest
  from public.round_guests
  where round_id = target_round_id and player_id = target_player_id;

  if not found then
    raise exception 'Avulso não encontrado nesta rodada.'
      using errcode = 'P0002';
  end if;

  if coalesce(is_paid, false) then
    if guest.paid_entry_id is not null
       and exists (select 1 from public.group_cash_entries e where e.id = guest.paid_entry_id) then
      return true;
    end if;

    select coalesce(s.guest_fee_cents, 0) into fee
    from public.group_finance_settings s
    where s.group_id = target_round.group_id;

    if coalesce(fee, 0) < 1 then
      raise exception 'Defina no Caixa quanto o avulso paga por jogo.'
        using errcode = '22023';
    end if;

    select p.name into guest_name from public.players p where p.id = target_player_id;
    select g.timezone into group_timezone from public.groups g where g.id = target_round.group_id;

    insert into public.group_cash_entries
      (group_id, kind, amount_cents, description, occurred_on, created_by)
    values (
      target_round.group_id,
      'in',
      fee,
      left(
        'Avulso: ' || coalesce(guest_name, 'avulso') || ' ('
          || to_char((target_round.scheduled_at at time zone coalesce(group_timezone, 'America/Sao_Paulo'))::date, 'DD/MM')
          || ')',
        80
      ),
      (target_round.scheduled_at at time zone coalesce(group_timezone, 'America/Sao_Paulo'))::date,
      private.current_player_id()
    )
    returning id into new_entry_id;

    update public.round_guests
       set paid_entry_id = new_entry_id
     where round_id = target_round_id and player_id = target_player_id;

    return true;
  end if;

  old_entry_id := guest.paid_entry_id;

  update public.round_guests
     set paid_entry_id = null
   where round_id = target_round_id and player_id = target_player_id;

  if old_entry_id is not null then
    delete from public.group_cash_entries where id = old_entry_id;
  end if;

  return false;
end;
$function$;

revoke execute on function public.admin_set_guest_fee(uuid, integer) from public, anon;
revoke execute on function public.admin_set_guest_paid(uuid, uuid, boolean) from public, anon;
grant execute on function public.admin_set_guest_fee(uuid, integer) to authenticated;
grant execute on function public.admin_set_guest_paid(uuid, uuid, boolean) to authenticated;
