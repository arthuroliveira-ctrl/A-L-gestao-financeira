import { h } from '../ui.js';
import { formatMoney } from '../money.js';
import { monthLabel, monthShort } from '../dates.js';
import { byCategory, evolution, monthSummary } from '../summary.js';
import { categoryChart, evolutionChart } from '../charts.js';
import { loadPanel } from '../data.js';
import { href } from '../router.js';
import { pageHead } from './parts.js';

const percent = (share) => (share < 0.01 ? '<1%' : `${Math.round(share * 100)}%`);

function highlight(totals) {
  const figures = [['Receitas', totals.income], ['Despesas', totals.expense], ['Investido', totals.invested]]
    .map(([label, cents]) => [label, formatMoney(cents)]);
  const long = figures.some(([, value]) => value.length > 12);
  return h('section', { class: 'highlight', 'aria-label': 'Resumo do mês' },
    h('p', { class: 'highlight-label' }, 'Sobra do mês'),
    h('p', { class: 'highlight-value' }, formatMoney(totals.left)),
    h('dl', { class: `figures${long ? ' figures-long' : ''}` }, figures.map(([label, value]) => h('div', {}, h('dt', {}, label), h('dd', {}, value)))),
    h('p', { class: 'hint' }, 'Sobra é o que resta das receitas depois das despesas e do que foi investido.'));
}

const categoriesPanel = (rows, month) => h('section', { class: 'panel' },
  h('h2', {}, 'Gastos por categoria'),
  rows.length === 0 ? h('p', {}, `Nenhuma despesa em ${monthLabel(month)}.`) : h('div', { class: 'split-view' },
    categoryChart(rows),
    h('ul', { class: 'legend-list' }, [...rows].sort((a, b) => b.total - a.total).map((row) => h('li', {},
      h('a', { href: href('despesas', { month, category: row.id }) },
        h('span', { class: `swatch cat-${row.slot}`, 'aria-hidden': 'true' }),
        h('span', { class: 'legend-name' }, row.name),
        h('span', { class: 'legend-share' }, percent(row.share)),
        h('span', { class: 'legend-value' }, formatMoney(row.total))))))));

const evolutionPanel = (rows) => h('section', { class: 'panel' },
  h('h2', {}, 'Últimos 6 meses'),
  rows.every((r) => !r.income && !r.expense) ? h('p', {}, 'A evolução aparece aqui conforme você lança receitas e despesas.') : [
    h('p', { class: 'legend', 'aria-hidden': 'true' },
      h('span', {}, h('span', { class: 'swatch swatch-income' }), 'Receitas'),
      h('span', {}, h('span', { class: 'swatch swatch-expense' }), 'Despesas')),
    evolutionChart(rows, rows.map((r) => monthShort(r.month))),
    h('details', { class: 'more' }, h('summary', {}, 'Ver em tabela'),
      h('table', {},
        h('thead', {}, h('tr', {}, ['Mês', 'Receitas', 'Despesas'].map((t) => h('th', { scope: 'col' }, t)))),
        h('tbody', {}, rows.map((r) => h('tr', {}, h('th', { scope: 'row' }, monthShort(r.month)),
          h('td', {}, formatMoney(r.income)), h('td', {}, formatMoney(r.expense))))))),
  ]);

export async function painel(ctx) {
  const data = await loadPanel(ctx.me.profile.id, ctx.month);
  return [
    pageHead(`Olá, ${ctx.me.profile.display_name}`, ctx),
    highlight(monthSummary(ctx.month, data)),
    categoriesPanel(byCategory(ctx.month, data.expenses, data.categories), ctx.month),
    evolutionPanel(evolution(ctx.month, data)),
  ];
}
