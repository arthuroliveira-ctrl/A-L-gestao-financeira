// Leitura e gravação no Supabase. Quem decide o que cada um pode fazer é o banco.
import { client } from './api.js';
import { mergeCategories } from './summary.js';
import { SERIES } from './finance-config.js';
import { addMonths, currentMonth, monthOf, monthRange } from './dates.js';

const PAGE = 1000; // o Supabase corta respostas maiores que isto
export const TABLES = { expense: 'expenses', income: 'incomes' };

async function run(query) {
  const { data, error } = await query;
  if (error) throw error;
  return data;
}

async function all(build) {
  const rows = [];
  for (;;) {
    const page = await run(build().range(rows.length, rows.length + PAGE - 1));
    rows.push(...page);
    if (page.length < PAGE) return rows;
  }
}

// Alterar zero linhas não é erro para o banco, mas é para quem está na tela.
async function changeOne(query) {
  const rows = await run(query.select('id'));
  if (!rows.length) throw Object.assign(new Error('Este item não existe mais. Atualize a página.'), { code: 'P0001' });
}

// Cria os lançamentos recorrentes que faltam, uma vez por mês corrente.
let materialized = null;
export const resetData = () => { materialized = null; };
async function ensureRecurrences() {
  const month = currentMonth();
  if (materialized === month) return;
  await run(client.rpc('materialize_recurrences'));
  materialized = month;
}

// `people` são os donos dos dados na visão atual: uma pessoa ou as duas.
const between = (table, columns, field, from, to, scope) => all(() => scope(client.from(table).select(columns))
  .gte(field, from).lt(field, to).order(field, { ascending: false }).order('id'));
const ownedBy = (people) => (query) => query.in('user_id', people);
// Na visão de uma pessoa entram também as despesas que o outro pagou e dividiu com ela.
const expensesOf = (people) => (query) => (people.length > 1 ? query.in('user_id', people)
  : query.or(`user_id.eq.${people[0]},partner_id.eq.${people[0]}`));

const SHARES = 'user_id,partner_id,split,amount_cents,partner_share_cents';

export const loadCategories = (userId) => all(() => client.from('categories').select('id,name,archived,owner_id')
  .eq('owner_id', userId).order('position').order('name').order('id'));

// Categorias dos dois, com as da primeira pessoa mandando na ordem e na cor.
export async function loadSharedCategories([first, second]) {
  return mergeCategories(await loadCategories(first), second ? await loadCategories(second) : []);
}

export async function loadPanel({ people, owners, month }) {
  await ensureRecurrences();
  const from = `${addMonths(month, -5)}-01`;
  const [, to] = monthRange(month);
  const [categories, incomes, expenses, investments, withdrawals] = await Promise.all([
    loadSharedCategories(owners),
    between('incomes', 'user_id,amount_cents,occurred_on', 'occurred_on', from, to, ownedBy(people)),
    between('expenses', `${SHARES},occurred_on,category_id`, 'occurred_on', from, to, expensesOf(people)),
    between('investments', 'user_id,amount_cents,invested_on', 'invested_on', from, to, ownedBy(people)),
    between('investment_withdrawals', 'user_id,amount_cents,withdrawn_on', 'withdrawn_on', from, to, ownedBy(people)),
  ]);
  return { categories, incomes, expenses, investments, withdrawals };
}

const COMMON = 'id,user_id,amount_cents,description,occurred_on,recurrence_id,recurrence:recurrences(end_month)';
export async function loadEntries(type, people, month) {
  await ensureRecurrences();
  return type === 'expense'
    ? between('expenses', `${COMMON},category_id,partner_id,split,partner_share_cents,settlement_id`, 'occurred_on', ...monthRange(month), expensesOf(people))
    : between('incomes', `${COMMON},kind`, 'occurred_on', ...monthRange(month), ownedBy(people));
}

// `values` traz as colunas comuns às duas tabelas mais as da despesa ou kind.
export async function createEntry(type, userId, values, repeat) {
  if (!repeat) return run(client.from(TABLES[type]).insert({ user_id: userId, ...values }));
  const { occurred_on: date, kind, ...rest } = values;
  await run(client.from('recurrences').insert({
    user_id: userId, kind: type, ...rest, ...(kind && { income_kind: kind }),
    day: Number(date.slice(8)), start_month: `${monthOf(date)}-01`,
  }));
  materialized = null; // a próxima leitura gera os meses
}

export async function updateEntry(type, entry, values, alsoNext) {
  await changeOne(client.from(TABLES[type]).update(values).eq('id', entry.id));
  if (!alsoNext) return;
  const { occurred_on: date, kind, ...rest } = values;
  await changeOne(client.from('recurrences').update({
    ...rest, ...(kind && { income_kind: kind }),
    ...(date !== entry.occurred_on && { day: Number(date.slice(8)) }), // senão, dia 31 viraria 28 em fevereiro
  }).eq('id', entry.recurrence_id));
}

export const isRepeating = (entry) => Boolean(entry?.recurrence)
  && (!entry.recurrence.end_month || monthOf(entry.recurrence.end_month) > currentMonth());

export const stopRepeating = (entry) =>
  changeOne(client.from('recurrences').update({ end_month: `${currentMonth()}-01` }).eq('id', entry.recurrence_id));

export const deleteEntry = (type, entry) => changeOne(client.from(TABLES[type]).delete().eq('id', entry.id));

export const createCategory = (userId, name) => run(client.from('categories').insert({ owner_id: userId, name }));
export const updateCategory = (id, values) => changeOne(client.from('categories').update(values).eq('id', id));

// Tabela inteira, para exportar. A RLS limita ao que é meu e do meu parceiro.
const EXPORT_COLUMNS = {
  incomes: 'id,user_id,kind,amount_cents,description,occurred_on,recurrence_id',
  expenses: 'id,user_id,partner_id,category_id,amount_cents,description,occurred_on,split,partner_share_cents,settlement_id,recurrence_id',
  categories: 'id,name',
  investments: 'id,user_id,type,institution,amount_cents,invested_on,cdi_percent,current_balance_cents,balance_updated_on',
  investment_withdrawals: 'id,investment_id,user_id,amount_cents,withdrawn_on',
  goals: 'id,owner_id,couple_id,name,target_cents,initial_cents,term_months,monthly_cents,start_on,archived',
  goal_contributions: 'id,goal_id,user_id,amount_cents,contributed_on',
};
export async function loadTable(table, order) {
  await ensureRecurrences();
  return all(() => client.from(table).select(EXPORT_COLUMNS[table]).order(order).order('id'));
}

// ---- investimentos
export const loadInvestments = (people) => all(() => client.from('investments')
  .select('id,user_id,type,institution,amount_cents,invested_on,cdi_percent,current_balance_cents,balance_updated_on')
  .in('user_id', people).order('invested_on', { ascending: false }).order('id'));
export const saveInvestment = (userId, id, values) => (id
  ? changeOne(client.from('investments').update(values).eq('id', id))
  : run(client.from('investments').insert({ user_id: userId, ...values })));
export const loadWithdrawals = (people) => all(() => client.from('investment_withdrawals').select('id,investment_id,user_id,amount_cents,withdrawn_on')
  .in('user_id', people).order('withdrawn_on', { ascending: false }).order('id'));
export const withdraw = (id, { amount, date, remaining }) => run(client.rpc('withdraw_investment',
  { p_investment: id, p_amount_cents: amount, p_date: date, p_remaining_cents: remaining }));
export const undoWithdrawal = (id) => run(client.rpc('undo_withdrawal', { p_id: id }));
export const deleteInvestment = (id) => changeOne(client.from('investments').delete().eq('id', id));

// ---- metas: a RLS devolve as minhas, as do parceiro e as do casal
const GOAL = 'id,owner_id,couple_id,name,target_cents,initial_cents,term_months,monthly_cents,division,start_on,archived';
const CONTRIBUTION = 'id,goal_id,user_id,amount_cents,contributed_on';
export async function loadGoals() {
  const [goals, contributions] = await Promise.all([
    all(() => client.from('goals').select(GOAL).order('created_at').order('id')),
    all(() => client.from('goal_contributions').select(CONTRIBUTION).order('id')),
  ]);
  return { goals, contributions };
}
export async function loadGoal(id) {
  if (!/^[0-9a-f-]{36}$/i.test(id ?? '')) return { goal: null, contributions: [] };
  const [[goal], contributions] = await Promise.all([
    run(client.from('goals').select(GOAL).eq('id', id)),
    all(() => client.from('goal_contributions').select(CONTRIBUTION).eq('goal_id', id).order('contributed_on', { ascending: false }).order('id')),
  ]);
  return { goal: goal ?? null, contributions };
}
export async function saveGoal(id, values) {
  if (id) { await changeOne(client.from('goals').update(values).eq('id', id)); return id; }
  const [created] = await run(client.from('goals').insert(values).select('id'));
  return created.id;
}
export const deleteGoal = (id) => changeOne(client.from('goals').delete().eq('id', id));
export const saveContribution = (userId, goalId, id, values) => (id
  ? changeOne(client.from('goal_contributions').update(values).eq('id', id))
  : run(client.from('goal_contributions').insert({ goal_id: goalId, user_id: userId, ...values })));
export const deleteContribution = (id) => changeOne(client.from('goal_contributions').delete().eq('id', id));

// Só o necessário para a sobra de um mês.
export async function loadMonth(people, month) {
  await ensureRecurrences();
  const [from, to] = monthRange(month);
  const [incomes, expenses, investments, withdrawals] = await Promise.all([
    between('incomes', 'user_id,kind,amount_cents,occurred_on', 'occurred_on', from, to, ownedBy(people)),
    between('expenses', `${SHARES},occurred_on`, 'occurred_on', from, to, expensesOf(people)),
    between('investments', 'user_id,amount_cents,invested_on', 'invested_on', from, to, ownedBy(people)),
    between('investment_withdrawals', 'user_id,amount_cents,withdrawn_on', 'withdrawn_on', from, to, ownedBy(people)),
  ]);
  return { incomes, expenses, investments, withdrawals };
}

// O valor buscado por último de cada série. ref_date da Selic pode ser futura.
export async function loadRates() {
  const rows = await Promise.all(Object.values(SERIES).map((series) => run(client.from('rates')
    .select('series,ref_date,value,fetched_at').eq('series', series).order('fetched_at', { ascending: false }).order('ref_date', { ascending: false }).limit(1))));
  return Object.fromEntries(rows.flat().map((rate) => [rate.series, rate]));
}

// ---- casal: a RLS só devolve o que é meu ou do meu parceiro
export async function loadSettlement() {
  await ensureRecurrences();
  const [pending, last] = await Promise.all([
    all(() => client.from('expenses').select('id,user_id,partner_share_cents').eq('split', true).is('settlement_id', null).order('id')),
    run(client.from('settlements').select('id,to_user,amount_cents,created_at').order('created_at', { ascending: false }).limit(1)),
  ]);
  return { pending, last: last[0] ?? null };
}
export const settleUp = (cents) => run(client.rpc('settle_up', { p_expected_cents: cents }));
export const undoSettlement = (id) => run(client.rpc('undo_settlement', { p_id: id }));

export async function loadInvite(userId) {
  const [invite] = await run(client.from('couple_invites').select('code,expires_at').eq('created_by', userId));
  return invite && new Date(invite.expires_at) > new Date() ? invite : null;
}
export const createInvite = () => run(client.rpc('create_invite'));
export const acceptInvite = (code) => run(client.rpc('accept_invite', { p_code: code }));

export function errorMessage(error) {
  if (error.code === '23503') return 'Esta meta já tem aportes. Arquive em vez de apagar.';
  if (error.code === '23505') return 'Já existe uma categoria com esse nome. Confira também as arquivadas.';
  if (error.code === 'P0001') return error.message; // mensagens escritas por nós
  if (error.code) return 'O banco recusou a alteração. Atualize a página e tente de novo.';
  return 'Não foi possível salvar. Verifique sua conexão e tente de novo.';
}
