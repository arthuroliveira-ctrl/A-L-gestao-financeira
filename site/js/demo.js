// Modo demonstração (?demo): imita, em memória, o pedaço do Supabase que o app usa.
// Tudo é fictício e some ao recarregar. Nenhuma requisição sai para o banco real.
import { addMonths, currentMonth, monthOf, todayIn } from './dates.js';
import { balance } from './summary.js';

const ARTHUR = '00000000-0000-4000-8000-00000000000a';
const LARISSA = '00000000-0000-4000-8000-00000000000b';
const COUPLE = '00000000-0000-4000-8000-0000000000cc';
export const DEMO_USER = { id: ARTHUR, email: 'arthur@exemplo.com' };

const DEFAULTS = {
  categories: () => ({ position: 100, archived: false }),
  recurrences: () => ({ category_id: null, income_kind: null, split: false, partner_share_cents: 0, end_month: null, generated_through: null }),
  incomes: () => ({ recurrence_id: null }),
  expenses: () => ({ split: false, partner_share_cents: 0, settlement_id: null, recurrence_id: null }),
  investments: () => ({ institution: '', cdi_percent: null, current_balance_cents: null, balance_updated_on: null }),
  goals: () => ({ couple_id: null, initial_cents: 0, term_months: null, monthly_cents: null, division: 'equal', start_on: todayIn(), archived: false }),
};
const partnerOf = (id) => (id === ARTHUR ? LARISSA : ARTHUR);
const failure = (code, message) => Object.assign(new Error(message), { code });

function insertInto(db, table, values) {
  const row = { id: crypto.randomUUID(), created_at: new Date().toISOString(), ...DEFAULTS[table]?.(), ...values };
  db[table].push(row);
  return row;
}
// As duas regras do banco que mudam o que aparece na tela.
function check(db, table, row) {
  if (table === 'expenses') row.partner_id = row.split ? partnerOf(row.user_id) : null;
  const key = (c) => c.name.trim().toLowerCase();
  if (table === 'categories' && db.categories.some((c) => c.id !== row.id && c.owner_id === row.owner_id && key(c) === key(row))) throw failure('23505', 'nome repetido');
}

const OPS = { eq: (a, b) => a === b, gte: (a, b) => a >= b, lt: (a, b) => a < b, in: (a, b) => b.includes(a), is: (a, b) => (a ?? null) === b };

// Mesma forma do construtor de consultas do supabase-js: encadeia e executa no await.
class Query {
  constructor(db, table) { Object.assign(this, { db, table, filters: [], sorts: [], action: 'select', from: 0, to: Infinity }); }
  select() { return this; }
  insert(values) { return Object.assign(this, { action: 'insert', values }); }
  update(values) { return Object.assign(this, { action: 'update', values }); }
  delete() { return Object.assign(this, { action: 'delete' }); }
  or(text) {
    const parts = text.split(',').map((part) => part.split('.'));
    this.filters.push((row) => parts.some(([column, op, value]) => OPS[op](row[column], value)));
    return this;
  }
  order(column, { ascending = true } = {}) { this.sorts.push([column, ascending ? 1 : -1]); return this; }
  range(from, to) { return Object.assign(this, { from, to: to + 1 }); }
  limit(count) { return Object.assign(this, { to: count }); }

  run() {
    const { db, table } = this;
    if (this.action === 'insert') {
      const row = insertInto(db, table, this.values);
      try { check(db, table, row); } catch (error) { db[table].pop(); throw error; }
      return [{ ...row }];
    }
    const found = db[table].filter((row) => this.filters.every((test) => test(row)));
    if (this.action === 'update') {
      for (const row of found) {
        check(db, table, { ...row, ...this.values });
        Object.assign(row, this.values);
        check(db, table, row);
      }
    }
    if (this.action === 'delete') {
      db[table] = db[table].filter((row) => !found.includes(row));
      if (table === 'investments') db.investment_withdrawals = db.investment_withdrawals.filter((w) => !found.some((row) => row.id === w.investment_id));
    }
    const sorted = [...found].sort((a, b) => {
      for (const [column, direction] of this.sorts) if (a[column] !== b[column]) return (a[column] < b[column] ? -1 : 1) * direction;
      return 0;
    });
    return sorted.slice(this.from, this.to).map((row) => ({ ...row, recurrence: db.recurrences.find((r) => r.id === row.recurrence_id) ?? null }));
  }
  then(ok, fail) { return attempt(() => this.run()).then(ok, fail); }
}
for (const op of Object.keys(OPS)) {
  Query.prototype[op] = function filter(column, value) { this.filters.push((row) => OPS[op](row[column], value)); return this; };
}
async function attempt(action) {
  try { return { data: action(), error: null }; } catch (error) { return { data: null, error }; }
}

function materialize(db) {
  const now = currentMonth();
  for (const r of db.recurrences) {
    let month = r.generated_through ? addMonths(monthOf(r.generated_through), 1) : monthOf(r.start_month);
    let last = now > monthOf(r.start_month) ? now : monthOf(r.start_month);
    if (r.end_month && monthOf(r.end_month) < last) last = monthOf(r.end_month);
    for (; month <= last; month = addMonths(month, 1)) {
      const days = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate();
      const common = { user_id: r.user_id, amount_cents: r.amount_cents, description: r.description, recurrence_id: r.id,
        occurred_on: `${month}-${String(Math.min(r.day, days)).padStart(2, '0')}` };
      if (r.kind === 'income') insertInto(db, 'incomes', { ...common, kind: r.income_kind });
      else check(db, 'expenses', insertInto(db, 'expenses', { ...common, category_id: r.category_id, split: r.split, partner_share_cents: r.partner_share_cents }));
      r.generated_through = `${month}-01`;
    }
  }
}

const FUNCTIONS = {
  bootstrap: (db) => ({ allowed: true, couple_id: COUPLE, profile: db.profiles[0], partner: db.profiles[1] }),
  materialize_recurrences: materialize,
  settle_up(db, { p_expected_cents: expected }) {
    const pending = db.expenses.filter((e) => e.split && !e.settlement_id);
    const net = balance(pending, ARTHUR);
    if (net !== expected) throw failure('P0001', 'O saldo mudou. Atualize a tela e confira o novo valor.');
    const { id } = insertInto(db, 'settlements', { from_user: LARISSA, to_user: ARTHUR, amount_cents: net });
    for (const expense of pending) expense.settlement_id = id;
    return id;
  },
  withdraw_investment(db, { p_investment: id, p_amount_cents: amount_cents, p_date: withdrawn_on, p_remaining_cents: remaining }) {
    Object.assign(db.investments.find((i) => i.id === id), { current_balance_cents: remaining, balance_updated_on: todayIn() });
    return insertInto(db, 'investment_withdrawals', { investment_id: id, user_id: ARTHUR, amount_cents, withdrawn_on }).id;
  },
  undo_withdrawal(db, { p_id: id }) {
    const gone = db.investment_withdrawals.find((w) => w.id === id);
    db.investment_withdrawals = db.investment_withdrawals.filter((w) => w !== gone);
    const item = db.investments.find((i) => i.id === gone.investment_id);
    Object.assign(item, { current_balance_cents: (item.current_balance_cents ?? 0) + gone.amount_cents, balance_updated_on: todayIn() });
  },
  undo_settlement(db, { p_id: id }) {
    for (const expense of db.expenses) if (expense.settlement_id === id) expense.settlement_id = null;
    db.settlements = db.settlements.filter((s) => s.id !== id);
  },
};

function seed() {
  const db = {
    profiles: [{ id: ARTHUR, display_name: 'Arthur', color: 'indigo' }, { id: LARISSA, display_name: 'Larissa', color: 'coral' }],
    categories: [], recurrences: [], incomes: [], expenses: [], settlements: [], investments: [], investment_withdrawals: [], goals: [], goal_contributions: [], couple_invites: [],
    // Taxas reais de um dia fixo, marcadas como exemplo na tela. O app de verdade lê as atuais no banco.
    rates: [[432, 13.75], [4389, 13.65], [13522, 4.82], [195, 0.6714]]
      .map(([series, value]) => ({ series, value, ref_date: '2026-12-29', fetched_at: '2026-12-29T12:00:00Z', example: true })),
  };
  const names = ['Moradia', 'Contas fixas', 'Transporte', 'Alimentação', 'Saúde', 'Educação', 'Lazer', 'Compras', 'Outros'];
  const ids = {};
  for (const owner of [ARTHUR, LARISSA]) names.forEach((name, i) => { ids[owner + name] = insertInto(db, 'categories', { owner_id: owner, name, position: i + 1 }).id; });

  const now = currentMonth();
  const today = todayIn();
  const back = (n) => addMonths(now, -n);
  // Nada com data futura: no mês atual, o dia nunca passa de hoje.
  const on = (month, day) => { const date = `${month}-${String(day).padStart(2, '0')}`; return date > today ? today : date; };
  const repeat = (user_id, kind, description, amount_cents, day, extra) =>
    insertInto(db, 'recurrences', { user_id, kind, description, amount_cents, day, start_month: `${back(5)}-01`, ...extra });
  repeat(ARTHUR, 'income', 'Salário', 420000, 5, { income_kind: 'salary' });
  repeat(LARISSA, 'income', 'Salário', 380000, 5, { income_kind: 'salary' });
  repeat(ARTHUR, 'expense', 'Aluguel', 160000, 8, { category_id: ids[`${ARTHUR}Moradia`], split: true, partner_share_cents: 80000 });
  repeat(LARISSA, 'expense', 'Luz e internet', 25980, 10, { category_id: ids[`${LARISSA}Contas fixas`], split: true, partner_share_cents: 12990 });
  repeat(ARTHUR, 'expense', 'Curso de inglês', 18900, 12, { category_id: ids[`${ARTHUR}Educação`] });

  const spend = (user_id, month, day, category, description, amount_cents, share = null) => check(db, 'expenses', insertInto(db, 'expenses', {
    user_id, category_id: ids[user_id + category], description, amount_cents, occurred_on: on(month, day), split: share !== null, partner_share_cents: share ?? 0 }));
  for (let i = 5; i >= 0; i--) {
    const month = back(i);
    const vary = (cents) => cents + ((i * 37) % 11) * 410 - 1600; // variação fixa, para a demo ser sempre igual
    spend(LARISSA, month, 3, 'Alimentação', 'Mercado', vary(64280), Math.floor(vary(64280) / 2));
    spend(ARTHUR, month, 9, 'Transporte', 'Ônibus e metrô', vary(17600));
    spend(LARISSA, month, 11, 'Transporte', 'Combustível', vary(24000));
    spend(ARTHUR, month, 14, 'Lazer', 'Cinema e jantar', vary(15800), Math.floor(vary(15800) / 2));
    if (i % 2 === 0) spend(ARTHUR, month, 16, 'Saúde', 'Farmácia', vary(8790));
    if (i % 3 === 0) spend(LARISSA, month, 18, 'Compras', 'Tênis', vary(32990));
  }
  insertInto(db, 'incomes', { user_id: ARTHUR, kind: 'other', description: 'Projeto avulso', amount_cents: 65000, occurred_on: on(back(1), 20) });

  const invest = (user_id, type, institution, amount_cents, month, extra) => insertInto(db, 'investments', { user_id, type, institution, amount_cents, invested_on: on(month, 6), ...extra });
  const treasury = invest(ARTHUR, 'tesouro_selic', 'Corretora Exemplo', 150000, back(5), { current_balance_cents: 118240, balance_updated_on: today });
  insertInto(db, 'investment_withdrawals', { investment_id: treasury.id, user_id: ARTHUR, amount_cents: 40000, withdrawn_on: on(back(1), 15) });
  invest(ARTHUR, 'cdb', 'Banco Exemplo', 60000, now, { cdi_percent: 110 });
  invest(LARISSA, 'lci_lca', 'Banco Exemplo', 120000, back(3), { cdi_percent: 92, current_balance_cents: 123510, balance_updated_on: today });

  const goal = (values, contributions) => {
    const { id } = insertInto(db, 'goals', { start_on: `${back(3)}-01`, ...values });
    for (const [user_id, month, amount_cents] of contributions) insertInto(db, 'goal_contributions', { goal_id: id, user_id, amount_cents, contributed_on: on(month, 6) });
  };
  goal({ owner_id: ARTHUR, couple_id: COUPLE, name: 'Viagem dos dois', target_cents: 1000000, initial_cents: 80000, term_months: 15, division: 'income' },
    [3, 2, 1].flatMap((n) => [[ARTHUR, back(n), 32000], [LARISSA, back(n), 29000]]));
  goal({ owner_id: ARTHUR, name: 'Notebook', target_cents: 450000, monthly_cents: 35000 }, [[ARTHUR, back(2), 35000], [ARTHUR, back(1), 35000]]);
  goal({ owner_id: LARISSA, name: 'Curso de fotografia', target_cents: 180000, term_months: 9 }, [[LARISSA, back(1), 20000]]);

  // Os meses anteriores já começam acertados: o saldo em aberto é só o do mês atual.
  materialize(db);
  const past = db.expenses.filter((e) => e.split && monthOf(e.occurred_on) < now);
  const { id } = insertInto(db, 'settlements', { from_user: LARISSA, to_user: ARTHUR, amount_cents: balance(past, ARTHUR), created_at: `${back(1)}-28T12:00:00Z` });
  for (const expense of past) expense.settlement_id = id;
  return db;
}

export function createDemoClient() {
  const db = seed();
  return {
    from: (table) => new Query(db, table),
    rpc: (name, args = {}) => attempt(() => FUNCTIONS[name](db, args) ?? null),
  };
}
