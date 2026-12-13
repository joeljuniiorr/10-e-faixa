-- 10 e Faixa: exporta a estrutura do banco (sem dados de jogadores)
-- Rode no Supabase > SQL Editor e baixe o resultado em CSV.
with parts as (
  select 0 as ord,
         format('create type %I.%I as enum (%s);', n.nspname, t.typname,
                string_agg(quote_literal(e.enumlabel), ', ' order by e.enumsortorder)) as txt
  from pg_type t
  join pg_enum e on e.enumtypid = t.oid
  join pg_namespace n on n.oid = t.typnamespace
  where n.nspname in ('public', 'private')
  group by n.nspname, t.typname

  union all
  select 1,
         format('-- TABELA %I.%I (RLS %s)', n.nspname, c.relname,
                case when c.relrowsecurity then 'ON' else 'OFF' end) || E'\n' ||
         coalesce((
           select string_agg(format('  %I %s%s%s', a.attname,
                                    format_type(a.atttypid, a.atttypmod),
                                    case when a.attnotnull then ' not null' else '' end,
                                    coalesce(' default ' || pg_get_expr(d.adbin, d.adrelid), '')),
                             E'\n' order by a.attnum)
           from pg_attribute a
           left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
           where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
         ), '')
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname in ('public', 'private') and c.relkind in ('r', 'p', 'v')

  union all
  select 2, format('alter table %s add constraint %I %s;', conrelid::regclass, conname, pg_get_constraintdef(oid))
  from pg_constraint
  where connamespace in ('public'::regnamespace, 'private'::regnamespace)
    and conrelid <> 0 and contype in ('p', 'f', 'u', 'c', 'x')

  union all
  select 3, indexdef || ';'
  from pg_indexes
  where schemaname in ('public', 'private')

  union all
  select 4, pg_get_functiondef(p.oid) || ';'
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('public', 'private')
    and p.prokind in ('f', 'p')
    and not exists (select 1 from pg_depend dep where dep.objid = p.oid and dep.deptype = 'e')

  union all
  select 5, pg_get_triggerdef(t.oid) || ';'
  from pg_trigger t
  join pg_class c on c.oid = t.tgrelid
  where c.relnamespace in ('public'::regnamespace, 'private'::regnamespace)
    and not t.tgisinternal

  union all
  select 6, format('create policy %I on %I.%I as %s for %s to %s%s%s;',
                   policyname, schemaname, tablename, permissive, cmd,
                   array_to_string(roles, ', '),
                   coalesce(E'\n  using (' || qual || ')', ''),
                   coalesce(E'\n  with check (' || with_check || ')', ''))
  from pg_policies
  where schemaname in ('public', 'private')

  union all
  select 7, format('grant %s on function %s to %s;', 'execute', p.oid::regprocedure,
                   string_agg(distinct coalesce(r.rolname, 'PUBLIC'), ', '))
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) acl
  left join pg_roles r on r.oid = acl.grantee
  where n.nspname in ('public', 'private')
    and p.prokind in ('f', 'p')
    and (acl.grantee = 0 or r.rolname in ('anon', 'authenticated', 'service_role'))
  group by p.oid
)
select ord as secao, txt as sql
from parts
order by ord, txt;
