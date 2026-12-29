-- A&L Gestão Financeira: schema completo.
-- Rode uma única vez no SQL Editor de um projeto Supabase novo.
-- Princípio: tudo é negado por padrão; cada permissão abaixo é explícita.
-- Dinheiro sempre em centavos (bigint). Datas de negócio em America/Sao_Paulo.

begin;

create schema if not exists private;

-- ---------------------------------------------------------------- tabelas

-- A cor é única e só tem dois valores, então cabem no máximo duas pessoas.
create table public.allowed_emails (
  email text primary key check (email = lower(btrim(email)) and email like '%_@_%'),
  color text not null unique check (color in ('indigo', 'coral'))
);

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 40),
  color text not null check (color in ('indigo', 'coral')),
  created_at timestamptz not null default now()
);

create table public.couples (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now()
);

create table public.couple_members (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  couple_id uuid not null references public.couples (id) on delete cascade
);
create index on public.couple_members (couple_id);

create table public.couple_invites (
  code text primary key,
  created_by uuid not null unique references public.profiles (id) on delete cascade,
  expires_at timestamptz not null default now() + interval '7 days'
);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  position int not null default 100,
  archived boolean not null default false,
  unique (id, owner_id)
);
create unique index categories_owner_name on public.categories (owner_id, lower(btrim(name)));

-- Regra "repete todo mês". Os lançamentos gerados são linhas próprias:
-- editar um mês não mexe na regra, e editar a regra não mexe no passado.
create table public.recurrences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('income', 'expense')),
  income_kind text check (income_kind in ('salary', 'other')),
  category_id uuid,
  amount_cents bigint not null check (amount_cents between 1 and 100000000000),
  description text not null check (char_length(btrim(description)) between 1 and 120),
  split boolean not null default false,
  partner_share_cents bigint not null default 0,
  day int not null check (day between 1 and 31),
  start_month date not null check (extract(day from start_month) = 1),
  end_month date check (extract(day from end_month) = 1),
  generated_through date,
  created_at timestamptz not null default now(),
  foreign key (category_id, user_id) references public.categories (id, owner_id),
  check ((kind = 'income' and income_kind is not null and category_id is null and not split)
      or (kind = 'expense' and income_kind is null and category_id is not null)),
  check (case when split then partner_share_cents between 0 and amount_cents else partner_share_cents = 0 end)
);
create index on public.recurrences (user_id);

create table public.incomes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('salary', 'other')),
  amount_cents bigint not null check (amount_cents between 1 and 100000000000),
  description text not null check (char_length(btrim(description)) between 1 and 120),
  occurred_on date not null,
  recurrence_id uuid references public.recurrences (id) on delete set null,
  recurrence_month date,
  created_at timestamptz not null default now(),
  unique (recurrence_id, recurrence_month)
);
create index on public.incomes (user_id, occurred_on);

-- O acerto não é receita nem despesa: só registra que o saldo foi quitado.
create table public.settlements (
  id uuid primary key default gen_random_uuid(),
  from_user uuid not null references public.profiles (id) on delete cascade,
  to_user uuid not null references public.profiles (id) on delete cascade,
  amount_cents bigint not null check (amount_cents >= 0),
  created_at timestamptz not null default now(),
  check (from_user <> to_user)
);

-- Quem lança é quem paga. Guardamos só a parte do parceiro; a de quem pagou é
-- total - parte do parceiro, então a soma fecha sempre, centavo por centavo.
create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  category_id uuid not null,
  amount_cents bigint not null check (amount_cents between 1 and 100000000000),
  description text not null check (char_length(btrim(description)) between 1 and 120),
  occurred_on date not null,
  split boolean not null default false,
  partner_id uuid references public.profiles (id),
  partner_share_cents bigint not null default 0,
  settlement_id uuid references public.settlements (id),
  recurrence_id uuid references public.recurrences (id) on delete set null,
  recurrence_month date,
  created_at timestamptz not null default now(),
  foreign key (category_id, user_id) references public.categories (id, owner_id),
  unique (recurrence_id, recurrence_month),
  check (case when split then partner_share_cents between 0 and amount_cents
              else partner_share_cents = 0 and partner_id is null end)
);
create index on public.expenses (user_id, occurred_on);
create index on public.expenses (partner_id) where partner_id is not null;
create index on public.expenses (settlement_id) where settlement_id is not null;

create table public.investments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  type text not null check (type in ('tesouro_selic', 'cdb', 'lci_lca', 'poupanca', 'outro')),
  institution text not null default '' check (char_length(institution) <= 80),
  amount_cents bigint not null check (amount_cents between 1 and 100000000000),
  invested_on date not null,
  cdi_percent numeric(6, 2) check (cdi_percent > 0 and cdi_percent <= 1000),
  current_balance_cents bigint check (current_balance_cents between 0 and 100000000000),
  balance_updated_on date,
  created_at timestamptz not null default now()
);
create index on public.investments (user_id, invested_on);

-- couple_id nulo = meta individual. Informa-se o prazo OU o valor mensal.
create table public.goals (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  couple_id uuid references public.couples (id),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  target_cents bigint not null check (target_cents between 1 and 100000000000),
  initial_cents bigint not null default 0 check (initial_cents between 0 and 100000000000),
  term_months int check (term_months between 1 and 600),
  monthly_cents bigint check (monthly_cents between 1 and 100000000000),
  division text not null default 'equal' check (division in ('equal', 'income')),
  start_on date not null default (now() at time zone 'America/Sao_Paulo')::date,
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  check (num_nonnulls(term_months, monthly_cents) = 1)
);
create index on public.goals (owner_id);
create index on public.goals (couple_id);

-- Sem cascade: apagar a meta nunca apaga aportes de outra pessoa.
create table public.goal_contributions (
  id uuid primary key default gen_random_uuid(),
  goal_id uuid not null references public.goals (id),
  user_id uuid not null references public.profiles (id) on delete cascade,
  amount_cents bigint not null check (amount_cents between 1 and 100000000000),
  contributed_on date not null,
  created_at timestamptz not null default now()
);
create index on public.goal_contributions (goal_id);
create index on public.goal_contributions (user_id);

-- ref_date é a data informada pelo Banco Central (na Selic, pode ser futura);
-- fetched_at é quando buscamos, e é o que diz se a taxa está velha.
create table public.rates (
  series int not null check (series in (432, 4389, 13522, 195)),
  ref_date date not null,
  value numeric(10, 4) not null,
  fetched_at timestamptz not null default now(),
  primary key (series, ref_date)
);

-- ------------------------------------------------- funções de autorização

-- Lê o e-mail em auth.users, não no token, para valer na hora se a lista mudar.
create function private.is_allowed() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from auth.users u
    join public.allowed_emails a on a.email = lower(u.email)
    where u.id = auth.uid() and u.email_confirmed_at is not null
  )
$$;

create function private.couple_of(p_user uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select couple_id from public.couple_members where user_id = p_user
$$;

create function private.partner_of(p_user uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select o.user_id from public.couple_members m
  join public.couple_members o on o.couple_id = m.couple_id and o.user_id <> m.user_id
  where m.user_id = p_user
$$;

create function private.my_couple() returns uuid
language sql stable security definer set search_path = '' as $$
  select private.couple_of(auth.uid())
$$;

-- Posso ler dados deste dono? (eu mesmo ou meu parceiro, e só se autorizado)
create function private.can_read(p_owner uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_allowed()
     and (p_owner = auth.uid() or p_owner = private.partner_of(auth.uid())) is true
$$;

create function private.can_write(p_owner uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_allowed() and (p_owner = auth.uid()) is true
$$;

create function private.can_read_goal(p_owner uuid, p_couple uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_allowed() and case
    when p_couple is null then private.can_read(p_owner)
    else (p_couple = private.my_couple()) is true end
$$;

create function private.can_edit_goal(p_owner uuid, p_couple uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_allowed() and case
    when p_couple is null then (p_owner = auth.uid()) is true
    else (p_couple = private.my_couple()) is true end
$$;

create function private.require_allowed() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_allowed() then
    raise exception 'Acesso não autorizado.' using errcode = '42501';
  end if;
end $$;

-- ------------------------------------------------------------ gatilhos

create function private.guard_expense() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op <> 'INSERT' and old.settlement_id is not null then
    if tg_op = 'DELETE' then
      raise exception 'Esta despesa já foi acertada. Desfaça o acerto antes de apagar.';
    end if;
    if new.settlement_id is not null and
       (new.amount_cents, new.split, new.partner_share_cents)
         is distinct from (old.amount_cents, old.split, old.partner_share_cents) then
      raise exception 'Esta despesa já foi acertada. Desfaça o acerto antes de mudar os valores.';
    end if;
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  -- O parceiro vem sempre do vínculo, nunca do navegador.
  new.partner_id := case when new.split then private.partner_of(new.user_id) end;
  if new.split and new.partner_id is null then
    raise exception 'Para dividir uma despesa é preciso ter o vínculo do casal.';
  end if;
  return new;
end $$;

create trigger guard_expense before insert or update or delete on public.expenses
for each row execute function private.guard_expense();

create function private.guard_recurrence() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.split and private.partner_of(new.user_id) is null then
    raise exception 'Para dividir uma despesa é preciso ter o vínculo do casal.';
  end if;
  return new;
end $$;

create trigger guard_recurrence before insert or update on public.recurrences
for each row execute function private.guard_recurrence();

-- ------------------------------------------------------ funções do app (RPC)

-- Chamada após o login: cria perfil e categorias na primeira vez.
create function public.bootstrap() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
begin
  if not private.is_allowed() then
    return jsonb_build_object('allowed', false);
  end if;

  insert into public.profiles (id, display_name, color)
  select u.id,
         left(coalesce(nullif(split_part(btrim(u.raw_user_meta_data->>'full_name'), ' ', 1), ''),
                       split_part(u.email, '@', 1)), 40),
         a.color
  from auth.users u join public.allowed_emails a on a.email = lower(u.email)
  where u.id = v_user
  on conflict (id) do nothing;

  if found then
    insert into public.categories (owner_id, name, position)
    select v_user, c.name, c.ord
    from unnest(array['Moradia', 'Contas fixas', 'Transporte', 'Alimentação', 'Saúde',
                      'Educação', 'Lazer', 'Compras', 'Outros']) with ordinality as c (name, ord);
  end if;

  return jsonb_build_object(
    'allowed', true,
    'couple_id', private.couple_of(v_user),
    'profile', (select to_jsonb(p) from public.profiles p where p.id = v_user),
    'partner', (select to_jsonb(p) from public.profiles p where p.id = private.partner_of(v_user))
  );
end $$;

create function public.create_invite() returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_code text := upper(left(replace(gen_random_uuid()::text, '-', ''), 10));
begin
  perform private.require_allowed();
  if private.my_couple() is not null then
    raise exception 'Você já tem um vínculo.';
  end if;
  delete from public.couple_invites where created_by = auth.uid();
  insert into public.couple_invites (code, created_by) values (v_code, auth.uid());
  return v_code;
end $$;

create function public.accept_invite(p_code text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_from uuid;
  v_couple uuid;
begin
  perform private.require_allowed();
  select created_by into v_from from public.couple_invites
  where code = upper(btrim(p_code)) and expires_at > now()
  for update;
  if v_from is null then
    raise exception 'Convite inválido ou vencido. Peça um novo código.';
  end if;
  if v_from = auth.uid() then
    raise exception 'Você não pode aceitar o próprio convite.';
  end if;
  if private.my_couple() is not null or private.couple_of(v_from) is not null then
    raise exception 'Um de vocês já tem um vínculo.';
  end if;
  insert into public.couples default values returning id into v_couple;
  insert into public.couple_members (user_id, couple_id)
  values (v_from, v_couple), (auth.uid(), v_couple);
  delete from public.couple_invites where created_by in (v_from, auth.uid());
end $$;

-- Gera os lançamentos recorrentes até o mês atual, meus e do parceiro.
-- generated_through só avança, então nada é duplicado nem recriado após apagar.
create function public.materialize_recurrences() returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_now date := date_trunc('month', now() at time zone 'America/Sao_Paulo')::date;
  v_month date;
  v_limit date;
  v_date date;
  r public.recurrences;
begin
  perform private.require_allowed();
  for r in
    select * from public.recurrences
    where user_id in (auth.uid(), private.partner_of(auth.uid()))
    order by id
    for update
  loop
    v_month := coalesce((r.generated_through + interval '1 month')::date, r.start_month);
    v_limit := least(greatest(v_now, r.start_month), r.end_month);
    while v_month <= v_limit loop
      -- Dia 31 em mês curto vira o último dia do mês.
      v_date := least(v_month + (r.day - 1), (v_month + interval '1 month')::date - 1);
      if r.kind = 'income' then
        insert into public.incomes
          (user_id, kind, amount_cents, description, occurred_on, recurrence_id, recurrence_month)
        values (r.user_id, r.income_kind, r.amount_cents, r.description, v_date, r.id, v_month);
      else
        insert into public.expenses
          (user_id, category_id, amount_cents, description, occurred_on, split, partner_share_cents,
           recurrence_id, recurrence_month)
        values (r.user_id, r.category_id, r.amount_cents, r.description, v_date, r.split,
                r.partner_share_cents, r.id, v_month);
      end if;
      update public.recurrences set generated_through = v_month where id = r.id;
      v_month := (v_month + interval '1 month')::date;
    end loop;
  end loop;
end $$;

-- Quita o saldo líquido. O valor visto na tela é conferido para não quitar
-- uma despesa que o parceiro lançou nesse meio-tempo.
create function public.settle_up(p_expected_cents bigint) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := auth.uid();
  v_partner uuid;
  v_ids uuid[];
  v_net bigint;
  v_id uuid;
begin
  perform private.require_allowed();
  v_partner := private.partner_of(v_me);
  perform 1 from public.couples where id = private.my_couple() for update;

  with pending as (
    select id, user_id, partner_share_cents from public.expenses
    where split and settlement_id is null
      and ((user_id = v_me and partner_id = v_partner) or (user_id = v_partner and partner_id = v_me))
    for update
  )
  select array_agg(id),
         sum(case when user_id = v_me then partner_share_cents else -partner_share_cents end)
  into v_ids, v_net from pending;

  if v_ids is null then
    raise exception 'Não há nada a acertar.';
  end if;
  if v_net < 0 then
    raise exception 'Só quem tem a receber pode marcar como acertado.';
  end if;
  if v_net is distinct from p_expected_cents then
    raise exception 'O saldo mudou. Atualize a tela e confira o novo valor.';
  end if;

  insert into public.settlements (from_user, to_user, amount_cents)
  values (v_partner, v_me, v_net) returning id into v_id;
  update public.expenses set settlement_id = v_id where id = any (v_ids);
  return v_id;
end $$;

create function public.undo_settlement(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_allowed();
  perform 1 from public.settlements where id = p_id and to_user = auth.uid() for update;
  if not found then
    raise exception 'Só quem recebeu pode desfazer este acerto.';
  end if;
  update public.expenses set settlement_id = null where settlement_id = p_id;
  delete from public.settlements where id = p_id;
end $$;

-- ------------------------------------------------------ permissões e RLS

-- O Supabase pode conceder tudo por padrão a anon e authenticated: zeramos antes.
revoke all on
  public.allowed_emails, public.profiles, public.couples, public.couple_members,
  public.couple_invites, public.categories, public.recurrences, public.incomes,
  public.settlements, public.expenses, public.investments, public.goals,
  public.goal_contributions, public.rates
from public, anon, authenticated;

revoke all on function
  public.bootstrap(), public.create_invite(), public.accept_invite(text),
  public.materialize_recurrences(), public.settle_up(bigint), public.undo_settlement(uuid)
from public, anon, authenticated;
grant execute on function
  public.bootstrap(), public.create_invite(), public.accept_invite(text),
  public.materialize_recurrences(), public.settle_up(bigint), public.undo_settlement(uuid)
to authenticated;

revoke all on schema private from public;
revoke all on all functions in schema private from public, anon, authenticated;
grant usage on schema private to authenticated;
grant execute on function
  private.is_allowed(), private.my_couple(), private.can_read(uuid), private.can_write(uuid),
  private.can_read_goal(uuid, uuid), private.can_edit_goal(uuid, uuid)
to authenticated;

alter table public.allowed_emails enable row level security;
alter table public.profiles enable row level security;
alter table public.couples enable row level security;
alter table public.couple_members enable row level security;
alter table public.couple_invites enable row level security;
alter table public.categories enable row level security;
alter table public.recurrences enable row level security;
alter table public.incomes enable row level security;
alter table public.settlements enable row level security;
alter table public.expenses enable row level security;
alter table public.investments enable row level security;
alter table public.goals enable row level security;
alter table public.goal_contributions enable row level security;
alter table public.rates enable row level security;

-- allowed_emails: nenhum acesso pelo app. Só o SQL Editor.

-- Os grants por coluna impedem trocar dono, vínculo, acerto ou recorrência.
grant select, update (display_name) on public.profiles to authenticated;
create policy read on public.profiles for select to authenticated using (private.can_read(id));
create policy edit on public.profiles for update to authenticated
  using (private.can_write(id)) with check (private.can_write(id));

grant select on public.couples, public.couple_members, public.couple_invites, public.settlements to authenticated;
create policy read on public.couples for select to authenticated
  using ((select private.is_allowed()) and id = (select private.my_couple()));
create policy read on public.couple_members for select to authenticated
  using ((select private.is_allowed()) and couple_id = (select private.my_couple()));
create policy read on public.couple_invites for select to authenticated using (private.can_write(created_by));
create policy read on public.settlements for select to authenticated
  using ((select private.is_allowed()) and (select auth.uid()) in (from_user, to_user));

grant select, insert (owner_id, name, position), update (name, position, archived)
  on public.categories to authenticated;
create policy read on public.categories for select to authenticated using (private.can_read(owner_id));
create policy add on public.categories for insert to authenticated with check (private.can_write(owner_id));
create policy edit on public.categories for update to authenticated
  using (private.can_write(owner_id)) with check (private.can_write(owner_id));

grant select,
  insert (user_id, kind, income_kind, category_id, amount_cents, description, split,
          partner_share_cents, day, start_month, end_month),
  update (income_kind, category_id, amount_cents, description, split, partner_share_cents, day, end_month)
  on public.recurrences to authenticated;
create policy read on public.recurrences for select to authenticated using (private.can_read(user_id));
create policy add on public.recurrences for insert to authenticated with check (private.can_write(user_id));
create policy edit on public.recurrences for update to authenticated
  using (private.can_write(user_id)) with check (private.can_write(user_id));

grant select, delete,
  insert (user_id, kind, amount_cents, description, occurred_on),
  update (kind, amount_cents, description, occurred_on)
  on public.incomes to authenticated;
create policy read on public.incomes for select to authenticated using (private.can_read(user_id));
create policy add on public.incomes for insert to authenticated with check (private.can_write(user_id));
create policy edit on public.incomes for update to authenticated
  using (private.can_write(user_id)) with check (private.can_write(user_id));
create policy remove on public.incomes for delete to authenticated using (private.can_write(user_id));

grant select, delete,
  insert (user_id, category_id, amount_cents, description, occurred_on, split, partner_share_cents),
  update (category_id, amount_cents, description, occurred_on, split, partner_share_cents)
  on public.expenses to authenticated;
create policy read on public.expenses for select to authenticated using (private.can_read(user_id));
create policy add on public.expenses for insert to authenticated with check (private.can_write(user_id));
create policy edit on public.expenses for update to authenticated
  using (private.can_write(user_id)) with check (private.can_write(user_id));
create policy remove on public.expenses for delete to authenticated using (private.can_write(user_id));

grant select, delete,
  insert (user_id, type, institution, amount_cents, invested_on, cdi_percent, current_balance_cents, balance_updated_on),
  update (type, institution, amount_cents, invested_on, cdi_percent, current_balance_cents, balance_updated_on)
  on public.investments to authenticated;
create policy read on public.investments for select to authenticated using (private.can_read(user_id));
create policy add on public.investments for insert to authenticated with check (private.can_write(user_id));
create policy edit on public.investments for update to authenticated
  using (private.can_write(user_id)) with check (private.can_write(user_id));
create policy remove on public.investments for delete to authenticated using (private.can_write(user_id));

grant select, delete,
  insert (owner_id, couple_id, name, target_cents, initial_cents, term_months, monthly_cents, division, start_on),
  update (name, target_cents, initial_cents, term_months, monthly_cents, division, start_on, archived)
  on public.goals to authenticated;
create policy read on public.goals for select to authenticated using (private.can_read_goal(owner_id, couple_id));
create policy add on public.goals for insert to authenticated
  with check (private.can_write(owner_id) and private.can_edit_goal(owner_id, couple_id));
create policy edit on public.goals for update to authenticated
  using (private.can_edit_goal(owner_id, couple_id)) with check (private.can_edit_goal(owner_id, couple_id));
create policy remove on public.goals for delete to authenticated using (private.can_write(owner_id));

grant select, delete,
  insert (goal_id, user_id, amount_cents, contributed_on),
  update (amount_cents, contributed_on)
  on public.goal_contributions to authenticated;
-- As subconsultas em goals passam pela RLS de goals.
create policy read on public.goal_contributions for select to authenticated
  using (exists (select 1 from public.goals g where g.id = goal_id));
create policy add on public.goal_contributions for insert to authenticated
  with check (private.can_write(user_id) and exists (
    select 1 from public.goals g where g.id = goal_id and private.can_edit_goal(g.owner_id, g.couple_id)));
create policy edit on public.goal_contributions for update to authenticated
  using (private.can_write(user_id)) with check (private.can_write(user_id));
create policy remove on public.goal_contributions for delete to authenticated using (private.can_write(user_id));

grant select on public.rates to authenticated;
create policy read on public.rates for select to authenticated using ((select private.is_allowed()));
-- service_role é usado apenas pelo GitHub Actions para gravar as taxas.
grant select, insert, update on public.rates to service_role;

commit;
