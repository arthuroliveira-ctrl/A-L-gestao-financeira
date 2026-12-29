// Contas do painel. Recebem linhas do banco e devolvem centavos.
import { addMonths, monthOf } from './dates.js';

const COLORS = 8; // cores de categoria validadas; da nona em diante, cinza (0)
export const sum = (rows) => rows.reduce((total, row) => total + row.amount_cents, 0);
const inMonth = (rows, month, field = 'occurred_on') => rows.filter((row) => monthOf(row[field]) === month);

export function monthSummary(month, { incomes, expenses, investments }) {
  const income = sum(inMonth(incomes, month));
  const expense = sum(inMonth(expenses, month));
  const invested = sum(inMonth(investments, month, 'invested_on'));
  return { income, expense, invested, left: income - expense - invested };
}

// A cor vem da posição da categoria, não do valor: Moradia tem a mesma cor todo mês.
export function byCategory(month, expenses, categories) {
  const rows = inMonth(expenses, month);
  const all = sum(rows);
  return categories
    .map(({ id, name }, i) => ({ id, name, slot: i < COLORS ? i + 1 : 0, total: sum(rows.filter((r) => r.category_id === id)) }))
    .filter((c) => c.total > 0)
    .map((c) => ({ ...c, share: c.total / all }));
}

export function evolution(month, { incomes, expenses }) {
  return Array.from({ length: 6 }, (_, i) => addMonths(month, i - 5)).map((m) => (
    { month: m, income: sum(inMonth(incomes, m)), expense: sum(inMonth(expenses, m)) }));
}
