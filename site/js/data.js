// Leitura e gravação no Supabase. Quem decide o que cada um pode fazer é o banco.
import { client } from './api.js';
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

const between = (table, columns, userId, field, from, to) => all(() => client.from(table).select(columns)
  .eq('user_id', userId).gte(field, from).lt(field, to).order(field, { ascending: false }).order('id'));

export const loadCategories = (userId) => all(() => client.from('categories').select('id,name,archived')
  .eq('owner_id', userId).order('position').order('name').order('id'));

export async function loadPanel(userId, month) {
  await ensureRecurrences();
  const from = `${addMonths(month, -5)}-01`;
  const [, to] = monthRange(month);
  const [categories, incomes, expenses, investments] = await Promise.all([
    loadCategories(userId),
    between('incomes', 'amount_cents,occurred_on', userId, 'occurred_on', from, to),
    between('expenses', 'amount_cents,occurred_on,category_id', userId, 'occurred_on', from, to),
    between('investments', 'amount_cents,invested_on', userId, 'invested_on', from, to),
  ]);
  return { categories, incomes, expenses, investments };
}

const COMMON = 'id,amount_cents,description,occurred_on,recurrence_id,recurrence:recurrences(end_month)';
export async function loadEntries(type, userId, month) {
  await ensureRecurrences();
  return between(TABLES[type], `${COMMON},${type === 'expense' ? 'category_id' : 'kind'}`, userId, 'occurred_on', ...monthRange(month));
}

// `values` traz as colunas comuns às duas tabelas mais category_id ou kind.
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

export function errorMessage(error) {
  if (error.code === '23505') return 'Já existe uma categoria com esse nome. Confira também as arquivadas.';
  if (error.code === 'P0001') return error.message; // mensagens escritas por nós
  if (error.code) return 'O banco recusou a alteração. Atualize a página e tente de novo.';
  return 'Não foi possível salvar. Verifique sua conexão e tente de novo.';
}
