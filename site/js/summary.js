// Contas do painel. Recebem linhas do banco e devolvem centavos.
import { addMonths, monthOf } from './dates.js';

const COLORS = 8; // cores de categoria validadas; da nona em diante, cinza (0)
export const sum = (rows) => rows.reduce((total, row) => total + row.amount_cents, 0);
const inMonth = (rows, month, field = 'occurred_on') => rows.filter((row) => monthOf(row[field]) === month);

export function monthSummary(month, { incomes, expenses, investments, withdrawals = [] }) {
  const income = sum(inMonth(incomes, month));
  const expense = sum(inMonth(expenses, month));
  // Resgate é investimento a menos: o dinheiro volta para a sobra sem virar receita.
  const withdrawn = sum(inMonth(withdrawals, month, 'withdrawn_on'));
  const invested = sum(inMonth(investments, month, 'invested_on')) - withdrawn;
  return { income, expense, invested, withdrawn, left: income - expense - invested };
}

const isOf = (row, category) => (category.ids ?? [category.id]).includes(row.category_id);

// Quem lança é quem paga; o banco guarda a parte do parceiro e o resto é de quem pagou.
export const half = (cents) => Math.floor(cents / 2);
const shareOf = (row, userId) => (row.user_id === userId ? row.amount_cents - row.partner_share_cents : row.partner_share_cents);

// As despesas vistas por uma pessoa: só a parte dela. `original` guarda a linha do banco.
export const forPerson = (rows, userId) => rows
  .filter((row) => row.user_id === userId || (row.partner_id === userId && row.partner_share_cents > 0))
  .map((row) => ({ ...row, amount_cents: shareOf(row, userId), original: row }));

// Positivo: o parceiro me deve. Recebe só despesas divididas ainda não acertadas.
export const balance = (pending, me) => pending.reduce((total, row) => total + (row.user_id === me ? 1 : -1) * row.partner_share_cents, 0);

// Cada um tem as próprias categorias; as de mesmo nome são tratadas como uma só.
export function mergeCategories(first, second) {
  const key = (c) => c.name.trim().toLocaleLowerCase('pt-BR');
  const merged = new Map(first.map((c) => [key(c), { ...c, ids: [c.id] }]));
  for (const c of second) {
    if (merged.has(key(c))) merged.get(key(c)).ids.push(c.id);
    else merged.set(key(c), { ...c, ids: [c.id] });
  }
  return [...merged.values()];
}

export function byCategoryAndPerson(month, expenses, categories, people) {
  const rows = inMonth(expenses, month);
  return categories.map((category) => {
    const mine = rows.filter((row) => isOf(row, category));
    return { id: category.id, name: category.name, total: sum(mine), parts: people.map((id) => sum(forPerson(mine, id))) };
  }).filter((c) => c.total > 0);
}

// A cor vem da posição da categoria, não do valor: Moradia tem a mesma cor todo mês.
export function byCategory(month, expenses, categories) {
  const rows = inMonth(expenses, month);
  const all = sum(rows);
  return categories
    .map((c, i) => ({ id: c.id, name: c.name, slot: i < COLORS ? i + 1 : 0, total: sum(rows.filter((row) => isOf(row, c))) }))
    .filter((c) => c.total > 0)
    .map((c) => ({ ...c, share: c.total / all }));
}

export function evolution(month, { incomes, expenses }) {
  return Array.from({ length: 6 }, (_, i) => addMonths(month, i - 5)).map((m) => (
    { month: m, income: sum(inMonth(incomes, m)), expense: sum(inMonth(expenses, m)) }));
}

// Sem saldo informado, vale o que foi aportado (e não conta como rendimento).
export function portfolio(items, withdrawals = []) {
  const value = (item) => item.current_balance_cents ?? item.amount_cents;
  const total = (rows) => rows.reduce((all, item) => all + value(item), 0);
  const invested = sum(items);
  const withdrawn = sum(withdrawals);
  const balance = total(items);
  const types = [...new Set(items.map((i) => i.type))]
    .map((type) => ({ type, balance: total(items.filter((i) => i.type === type)) }))
    .sort((a, b) => b.balance - a.balance);
  return { invested, withdrawn, balance, earned: balance + withdrawn - invested, types };
}
