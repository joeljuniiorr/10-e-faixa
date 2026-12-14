-- 10 e Faixa: financeiro do grupo.
--
-- * Configuração: valor da mensalidade, dia de vencimento e chave Pix.
-- * Mensalidades: quem pagou (ou está isento) em cada mês.
-- * Caixa: entradas e saídas avulsas (aluguel da quadra, bola, colete...).
--
-- Todo mundo do grupo enxerga o financeiro (transparência do caixa).
-- Só o administrador muda alguma coisa, e sempre por funções que conferem
-- isso no banco. Valores ficam em centavos (inteiro) para não ter erro de
-- arredondamento.

create table public.group_finance_settings (
  group_id uuid primary key references public.groups(id) on delete cascade,
  monthly_fee_cents integer not null default 0
    check (monthly_fee_cents between 0 and 10000000),
  due_day smallint not null default 10 check (due_day between 1 and 28),
  pix_key text check (pix_key is null or char_length(pix_key) between 1 and 120),
  updated_by uuid references public.players(id) on delete set null,
  updated_at timestamp with time zone not null default now()
);

create table public.member_monthly_payments (
  group_id uuid not null references public.groups(id) on delete cascade,
  player_id uuid not null references public.players(id) on delete cascade,
  reference_month date not null check (extract(day from reference_month) = 1),
  status text not null check (status in ('paid', 'exempt')),
  amount_cents integer not null default 0
    check (amount_cents between 0 and 10000000),
  recorded_by uuid references public.players(id) on delete set null,
  recorded_at timestamp with time zone not null default now(),
  primary key (group_id, player_id, reference_month)
);

create index member_monthly_payments_month_idx
  on public.member_monthly_payments (group_id, reference_month);

create table public.group_cash_entries (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  kind text not null check (kind in ('in', 'out')),
  amount_cents integer not null check (amount_cents between 1 and 100000000),
  description text not null check (char_length(description) between 2 and 80),
  occurred_on date not null default current_date,
  created_by uuid references public.players(id) on delete set null,
  created_at timestamp with time zone not null default now()
);

create index group_cash_entries_group_date_idx
  on public.group_cash_entries (group_id, occurred_on desc);

alter table public.group_finance_settings enable row level security;
alter table public.member_monthly_payments enable row level security;
alter table public.group_cash_entries enable row level security;

create policy "financeiro: membros veem a configuração do grupo"
  on public.group_finance_settings for select to authenticated
  using (group_id in (select private.current_player_group_ids()));

create policy "financeiro: membros veem as mensalidades do grupo"
  on public.member_monthly_payments for select to authenticated
  using (group_id in (select private.current_player_group_ids()));

create policy "financeiro: membros veem o caixa do grupo"
  on public.group_cash_entries for select to authenticated
  using (group_id in (select private.current_player_group_ids()));

-- Escrita só pelas funções abaixo.
revoke all on public.group_finance_settings from anon, authenticated;
revoke all on public.member_monthly_payments from anon, authenticated;
revoke all on public.group_cash_entries from anon, authenticated;
grant select on public.group_finance_settings to authenticated;
grant select on public.member_monthly_payments to authenticated;
grant select on public.group_cash_entries to authenticated;

create or replace function public.admin_save_finance_settings(
  target_group_id uuid,
  new_monthly_fee_cents integer,
  new_due_day integer,
  new_pix_key text default null
)
 returns void
 language plpgsql
 volatile
 security definer
 set search_path to ''
as $function$
declare
  cleaned_pix text;
begin
  if not private.current_player_is_group_admin(target_group_id) then
    raise exception 'Só o administrador do grupo pode mudar o financeiro.'
      using errcode = '42501';
  end if;

  if new_monthly_fee_cents is null
     or new_monthly_fee_cents < 0
     or new_monthly_fee_cents > 10000000 then
    raise exception 'Valor da mensalidade inválido.' using errcode = '22023';
  end if;

  if new_due_day is null or new_due_day < 1 or new_due_day > 28 then
    raise exception 'O vencimento precisa ser entre o dia 1 e o dia 28.'
      using errcode = '22023';
  end if;

  cleaned_pix := nullif(btrim(coalesce(new_pix_key, '')), '');

  if cleaned_pix is not null and char_length(cleaned_pix) > 120 then
    raise exception 'A chave Pix pode ter no máximo 120 caracteres.'
      using errcode = '22001';
  end if;

  insert into public.group_finance_settings as s
    (group_id, monthly_fee_cents, due_day, pix_key, updated_by, updated_at)
  values
    (target_group_id, new_monthly_fee_cents, new_due_day, cleaned_pix,
     private.current_player_id(), now())
  on conflict (group_id) do update
    set monthly_fee_cents = excluded.monthly_fee_cents,
        due_day = excluded.due_day,
        pix_key = excluded.pix_key,
        updated_by = excluded.updated_by,
        updated_at = now();
end;
$function$;

-- new_status: 'paid', 'exempt' ou null (volta para "em aberto").
-- paid_amount_cents: se vier null, usa o valor da mensalidade configurado.
create or replace function public.admin_set_monthly_payment(
  target_group_id uuid,
  target_player_id uuid,
  target_month date,
  new_status text,
  paid_amount_cents integer default null
)
 returns void
 language plpgsql
 volatile
 security definer
 set search_path to ''
as $function$
declare
  month_start date;
  final_amount integer;
begin
  if not private.current_player_is_group_admin(target_group_id) then
    raise exception 'Só o administrador do grupo pode marcar pagamentos.'
      using errcode = '42501';
  end if;

  if target_month is null then
    raise exception 'Informe o mês.' using errcode = '22023';
  end if;

  month_start := date_trunc('month', target_month)::date;

  if not exists (
    select 1 from public.group_members gm
    where gm.group_id = target_group_id
      and gm.player_id = target_player_id
  ) then
    raise exception 'Mensalista não encontrado neste grupo.'
      using errcode = 'P0002';
  end if;

  if new_status is null then
    delete from public.member_monthly_payments
     where group_id = target_group_id
       and player_id = target_player_id
       and reference_month = month_start;
    return;
  end if;

  if new_status not in ('paid', 'exempt') then
    raise exception 'Situação de pagamento inválida.' using errcode = '22023';
  end if;

  if new_status = 'exempt' then
    final_amount := 0;
  else
    final_amount := coalesce(
      paid_amount_cents,
      (select s.monthly_fee_cents from public.group_finance_settings s
        where s.group_id = target_group_id),
      0
    );
  end if;

  if final_amount < 0 or final_amount > 10000000 then
    raise exception 'Valor pago inválido.' using errcode = '22023';
  end if;

  insert into public.member_monthly_payments
    (group_id, player_id, reference_month, status, amount_cents,
     recorded_by, recorded_at)
  values
    (target_group_id, target_player_id, month_start, new_status, final_amount,
     private.current_player_id(), now())
  on conflict (group_id, player_id, reference_month) do update
    set status = excluded.status,
        amount_cents = excluded.amount_cents,
        recorded_by = excluded.recorded_by,
        recorded_at = now();
end;
$function$;

create or replace function public.admin_add_cash_entry(
  target_group_id uuid,
  entry_kind text,
  entry_amount_cents integer,
  entry_description text,
  entry_date date default null
)
 returns uuid
 language plpgsql
 volatile
 security definer
 set search_path to ''
as $function$
declare
  cleaned_description text;
  new_entry_id uuid;
begin
  if not private.current_player_is_group_admin(target_group_id) then
    raise exception 'Só o administrador do grupo pode lançar no caixa.'
      using errcode = '42501';
  end if;

  if entry_kind is null or entry_kind not in ('in', 'out') then
    raise exception 'Escolha entrada ou saída.' using errcode = '22023';
  end if;

  if entry_amount_cents is null
     or entry_amount_cents < 1
     or entry_amount_cents > 100000000 then
    raise exception 'Informe um valor maior que zero.' using errcode = '22023';
  end if;

  cleaned_description := btrim(
    regexp_replace(coalesce(entry_description, ''), '\s+', ' ', 'g')
  );

  if char_length(cleaned_description) < 2 or char_length(cleaned_description) > 80 then
    raise exception 'A descrição precisa ter entre 2 e 80 caracteres.'
      using errcode = '22023';
  end if;

  insert into public.group_cash_entries
    (group_id, kind, amount_cents, description, occurred_on, created_by)
  values
    (target_group_id, entry_kind, entry_amount_cents, cleaned_description,
     coalesce(entry_date, current_date), private.current_player_id())
  returning id into new_entry_id;

  return new_entry_id;
end;
$function$;

create or replace function public.admin_delete_cash_entry(target_entry_id uuid)
 returns void
 language plpgsql
 volatile
 security definer
 set search_path to ''
as $function$
declare
  entry_group_id uuid;
begin
  select e.group_id into entry_group_id
  from public.group_cash_entries e
  where e.id = target_entry_id;

  if entry_group_id is null
     or not private.current_player_is_group_admin(entry_group_id) then
    raise exception 'Lançamento não encontrado ou sem permissão.'
      using errcode = '42501';
  end if;

  delete from public.group_cash_entries where id = target_entry_id;
end;
$function$;

revoke execute on function public.admin_save_finance_settings(uuid, integer, integer, text) from public, anon;
grant execute on function public.admin_save_finance_settings(uuid, integer, integer, text) to authenticated;
revoke execute on function public.admin_set_monthly_payment(uuid, uuid, date, text, integer) from public, anon;
grant execute on function public.admin_set_monthly_payment(uuid, uuid, date, text, integer) to authenticated;
revoke execute on function public.admin_add_cash_entry(uuid, text, integer, text, date) from public, anon;
grant execute on function public.admin_add_cash_entry(uuid, text, integer, text, date) to authenticated;
revoke execute on function public.admin_delete_cash_entry(uuid) from public, anon;
grant execute on function public.admin_delete_cash_entry(uuid) to authenticated;
