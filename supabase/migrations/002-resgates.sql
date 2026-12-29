-- Resgates de investimento. Rode uma única vez, depois de schema.sql.
-- Se algo falhar, nada é gravado: tudo está em uma só transação.

begin;

create table public.investment_withdrawals (
  id uuid primary key default gen_random_uuid(),
  investment_id uuid not null references public.investments (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  amount_cents bigint not null check (amount_cents between 1 and 100000000000),
  withdrawn_on date not null,
  created_at timestamptz not null default now()
);
create index on public.investment_withdrawals (user_id, withdrawn_on);
create index on public.investment_withdrawals (investment_id);

-- O resgate e o novo saldo são gravados juntos, por isso só existe por função.
create function public.withdraw_investment(p_investment uuid, p_amount_cents bigint, p_date date, p_remaining_cents bigint)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'America/Sao_Paulo')::date;
  v_from date;
  v_id uuid;
begin
  perform private.require_allowed();
  select invested_on into v_from from public.investments
  where id = p_investment and user_id = auth.uid() for update;
  if not found then
    raise exception 'Este investimento não existe mais. Atualize a página.';
  end if;
  if p_date is null or p_date < v_from or p_date > v_today then
    raise exception 'A data do resgate precisa estar entre o aporte e hoje.';
  end if;
  if p_remaining_cents is null then
    raise exception 'Informe quanto continua aplicado.';
  end if;
  insert into public.investment_withdrawals (investment_id, user_id, amount_cents, withdrawn_on)
  values (p_investment, auth.uid(), p_amount_cents, p_date) returning id into v_id;
  update public.investments
  set current_balance_cents = p_remaining_cents, balance_updated_on = v_today
  where id = p_investment;
  return v_id;
end $$;

-- Desfazer devolve o valor resgatado ao saldo atual.
create function public.undo_withdrawal(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  w public.investment_withdrawals;
begin
  perform private.require_allowed();
  delete from public.investment_withdrawals where id = p_id and user_id = auth.uid() returning * into w;
  if w.id is null then
    raise exception 'Este resgate não existe mais. Atualize a página.';
  end if;
  update public.investments
  set current_balance_cents = coalesce(current_balance_cents, 0) + w.amount_cents,
      balance_updated_on = (now() at time zone 'America/Sao_Paulo')::date
  where id = w.investment_id;
end $$;

revoke all on public.investment_withdrawals from public, anon, authenticated;
revoke all on function public.withdraw_investment(uuid, bigint, date, bigint), public.undo_withdrawal(uuid)
  from public, anon, authenticated;
grant execute on function public.withdraw_investment(uuid, bigint, date, bigint), public.undo_withdrawal(uuid)
  to authenticated;

alter table public.investment_withdrawals enable row level security;
grant select on public.investment_withdrawals to authenticated;
create policy read on public.investment_withdrawals for select to authenticated using (private.can_read(user_id));

commit;

notify pgrst, 'reload schema';
