import { h } from '../ui.js';
import { formatMoney } from '../money.js';
import { dayLabel, monthLabel, monthShort, todayIn } from '../dates.js';
import { balance, byCategory, byCategoryAndPerson, evolution, forPerson, monthSummary } from '../summary.js';
import { categoryChart, evolutionChart } from '../charts.js';
import { loadGoals, loadPanel, loadSettlement, settleUp, undoSettlement } from '../data.js';
import { href } from '../router.js';
import { goalsOf } from '../goals.js';
import { goalCard } from './metas.js';
import { confirmDialog, pageHead } from './parts.js';

const percent = (share) => (share < 0.01 ? '<1%' : `${Math.round(share * 100)}%`);

function highlight(totals) {
  const figures = [['Receitas', totals.income], ['Despesas', totals.expense], ['Investido', totals.invested]]
    .map(([label, cents]) => [label, formatMoney(cents)]);
  const long = figures.some(([, value]) => value.length > 12);
  return h('section', { class: 'highlight', 'aria-label': 'Resumo do mês' },
    h('p', { class: 'highlight-label' }, 'Sobra do mês'),
    h('p', { class: 'highlight-value' }, formatMoney(totals.left)),
    h('dl', { class: `figures${long ? ' figures-long' : ''}` }, figures.map(([label, value]) => h('div', {}, h('dt', {}, label), h('dd', {}, value)))),
    h('p', { class: 'hint' }, 'Sobra é o que resta das receitas depois das despesas e do que foi investido.'),
    totals.withdrawn > 0 && h('p', { class: 'hint' }, `Investido já desconta ${formatMoney(totals.withdrawn)} resgatados no mês.`));
}

const categoriesPanel = (rows, { month, view }) => h('section', { class: 'panel' },
  h('h2', {}, 'Gastos por categoria'),
  rows.length === 0 ? h('p', {}, `Nenhuma despesa em ${monthLabel(month)}.`) : h('div', { class: 'split-view' },
    categoryChart(rows),
    h('ul', { class: 'legend-list' }, [...rows].sort((a, b) => b.total - a.total).map((row) => h('li', {},
      h('a', { href: href('despesas', { month, view, category: row.id }) },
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

// Barras de Nós: o comprimento é o total da categoria e cada trecho é a parte de uma pessoa.
function sharedCategoriesPanel(rows, { month, both }) {
  const max = Math.max(...rows.map((r) => r.total));
  const segment = (cents, color) => {
    const node = h('span', { class: `bar-${color}` });
    node.style.width = `${(cents / max) * 100}%`;
    return node;
  };
  const bar = (row) => {
    const parts = both.map((p, i) => [p, row.parts[i]]);
    return h('li', {}, h('button', { type: 'button', class: 'bar-row',
      'aria-label': `${row.name} ${formatMoney(row.total)}: ${parts.map(([p, cents]) => `${p.display_name} ${formatMoney(cents)}`).join(', ')}` },
    h('span', { class: 'bar-head' }, h('span', { class: 'legend-name' }, row.name), h('span', { class: 'legend-value' }, formatMoney(row.total))),
    h('span', { class: 'bar' }, parts.filter(([, cents]) => cents > 0).map(([p, cents]) => segment(cents, p.color))),
    h('span', { class: 'tip', 'aria-hidden': 'true' }, parts.map(([p, cents]) => h('span', {}, h('span', { class: `dot dot-${p.color}` }), h('span', { class: 'legend-name' }, p.display_name), formatMoney(cents))),
      h('span', { class: 'tip-total' }, h('span', { class: 'legend-name' }, 'Total'), formatMoney(row.total)))));
  };
  return h('section', { class: 'panel' }, h('h2', {}, 'Gastos por categoria'),
    rows.length === 0 ? h('p', {}, `Nenhuma despesa em ${monthLabel(month)}.`) : [
      h('p', { class: 'legend', 'aria-hidden': 'true' }, both.map((p) => h('span', {}, h('span', { class: `dot dot-${p.color}` }), p.display_name))),
      h('ul', { class: 'bars' }, [...rows].sort((a, b) => b.total - a.total).map(bar))]);
}

function contributionPanel(totals, { both }) {
  const lines = [['Receitas', 'income'], ['Despesas', 'expense'], ['Investido', 'invested'], ['Sobra', 'left']];
  return h('section', { class: 'panel' }, h('h2', {}, 'A parte de cada um'),
    h('table', { class: 'table' },
      h('thead', {}, h('tr', {}, h('td'), both.map((p) => h('th', { scope: 'col' }, h('span', { class: `dot dot-${p.color}`, 'aria-hidden': 'true' }), p.display_name)))),
      h('tbody', {}, lines.map(([label, key]) => h('tr', {}, h('th', { scope: 'row' }, label), totals.map((t) => h('td', {}, formatMoney(t[key]))))))),
    h('p', {}, 'Nas despesas divididas, cada um aparece só com a sua parte.'));
}

function settlementPanel({ pending, last }, { me, refresh }) {
  const { profile, partner } = me;
  const other = partner.display_name;
  const net = balance(pending, profile.id);
  const mine = last?.to_user === profile.id;
  const settle = () => confirmDialog({
    title: 'Marcar como acertado?', button: 'Confirmar que recebi',
    text: `Confirme se ${other} já pagou ${formatMoney(net)} a você. O acerto não entra como receita nem despesa.`,
    action: async () => { await settleUp(net); refresh('Acerto registrado.'); },
  });
  const undo = () => confirmDialog({
    title: 'Desfazer o último acerto?', button: 'Desfazer acerto',
    text: `As despesas desse acerto, de ${formatMoney(last.amount_cents)}, voltam para o saldo.`,
    action: async () => { await undoSettlement(last.id); refresh('Acerto desfeito.'); },
  });
  return h('section', { class: 'panel' }, h('h2', {}, 'Acerto de contas'),
    net === 0 ? h('p', {}, 'Vocês estão quites.')
      : h('p', { class: 'balance' }, net > 0 ? `${other} deve ${formatMoney(net)} a você` : `Você deve ${formatMoney(-net)} a ${other}`),
    net !== 0 && h('p', {}, net > 0 ? 'Soma das despesas divididas de todos os meses.' : `Soma das despesas divididas de todos os meses. Quando receber, ${other} marca como acertado.`),
    net > 0 && h('button', { type: 'button', class: 'button button-primary', 'data-key': 'acertar', onclick: settle }, 'Marcar como acertado'),
    last && h('p', { class: 'last-settlement' }, `Último acerto: ${formatMoney(last.amount_cents)} em ${dayLabel(todayIn(new Date(last.created_at)))}, ${mine ? `pago por ${other}` : 'pago por você'}.`,
      mine && h('button', { type: 'button', class: 'link', 'data-key': 'desfazer', onclick: undo }, 'Desfazer')));
}

function goalsPanel({ goals, contributions }, ctx) {
  const shown = goalsOf(goals, ctx).filter((g) => !g.archived);
  return shown.length > 0 && h('section', { class: 'panel' }, h('h2', {}, 'Metas'),
    h('ul', { class: 'goals' }, shown.map((goal) => goalCard(goal, contributions, ctx))));
}

export async function painel(ctx) {
  const { month, view, person, both } = ctx;
  const [data, settlement, allGoals] = await Promise.all([loadPanel(ctx), both.length > 1 && view !== 'parceiro' ? loadSettlement() : null, loadGoals()]);
  const goals = goalsPanel(allGoals, ctx);
  const settle = settlement && settlementPanel(settlement, ctx);

  if (view === 'nos') {
    const totals = both.map(({ id }) => monthSummary(month, {
      incomes: data.incomes.filter((r) => r.user_id === id),
      expenses: forPerson(data.expenses, id),
      investments: data.investments.filter((r) => r.user_id === id),
      withdrawals: data.withdrawals.filter((r) => r.user_id === id),
    }));
    return [
      pageHead('Nós', ctx),
      highlight(monthSummary(month, data)),
      contributionPanel(totals, ctx),
      settle,
      sharedCategoriesPanel(byCategoryAndPerson(month, data.expenses, data.categories, both.map((p) => p.id)), ctx),
      goals,
      evolutionPanel(evolution(month, data)),
    ].filter(Boolean);
  }

  const own = { ...data, expenses: forPerson(data.expenses, person.id) };
  return [
    pageHead(view === 'parceiro' ? person.display_name : `Olá, ${person.display_name}`, ctx),
    highlight(monthSummary(month, own)),
    settle,
    categoriesPanel(byCategory(month, own.expenses, own.categories), ctx),
    goals,
    evolutionPanel(evolution(month, own)),
  ].filter(Boolean);
}
