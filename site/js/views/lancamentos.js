// Telas de Receitas e Despesas: mesma lista, com filtro de categoria nas despesas.
import { h, icon } from '../ui.js';
import { formatMoney } from '../money.js';
import { dayLabel, monthLabel } from '../dates.js';
import { sum } from '../summary.js';
import { isRepeating, loadCategories, loadEntries } from '../data.js';
import { href } from '../router.js';
import { pageHead } from './parts.js';

const row = (type, entry, detail, openEntry) => h('li', {},
  h('button', { type: 'button', class: 'entry', 'data-key': `item-${entry.id}`, onclick: () => openEntry(type, entry) },
    h('span', { class: 'entry-main' },
      h('span', { class: 'entry-title' }, entry.description),
      h('span', { class: 'entry-detail' }, [...new Set([dayLabel(entry.occurred_on), detail !== entry.description && detail])].filter(Boolean).join(', '),
        isRepeating(entry) && h('span', { class: 'repeat', title: 'Repete todo mês' }, icon('repeat', 16), h('span', { class: 'sr-only' }, ', repete todo mês')))),
    h('span', { class: 'entry-value' }, formatMoney(entry.amount_cents))));

function list(type, entries, detailOf, ctx, emptyText) {
  if (!entries.length) {
    return h('section', { class: 'panel' }, h('p', {}, emptyText),
      h('button', { type: 'button', class: 'button button-quiet', 'data-key': 'vazio', onclick: () => ctx.openEntry(type) },
        type === 'expense' ? 'Lançar despesa' : 'Lançar receita'));
  }
  return h('section', { class: 'entries' },
    h('p', { class: 'entries-total' }, h('span', {}, 'Total'), h('strong', {}, formatMoney(sum(entries)))),
    h('ul', {}, entries.map((entry) => row(type, entry, detailOf(entry), ctx.openEntry))));
}

export async function receitas(ctx) {
  const entries = await loadEntries('income', ctx.me.profile.id, ctx.month);
  return [pageHead('Receitas', ctx),
    list('income', entries, (e) => (e.kind === 'salary' ? 'Salário' : 'Outra receita'), ctx, `Nenhuma receita em ${monthLabel(ctx.month)}.`)];
}

export async function despesas(ctx) {
  const id = ctx.me.profile.id;
  const [categories, entries] = await Promise.all([loadCategories(id), loadEntries('expense', id, ctx.month)]);
  const names = new Map(categories.map((c) => [c.id, c.name]));
  const selected = names.has(ctx.category) ? ctx.category : null; // link antigo ou de outra conta
  const filter = h('select', { id: 'filtro-categoria', 'data-key': 'filtro', onchange: () => {
    location.hash = href('despesas', { month: ctx.month, category: filter.value });
  } }, h('option', { value: '' }, 'Todas'), categories.map((c) => h('option', { value: c.id, selected: c.id === selected }, c.name)));
  const shown = selected ? entries.filter((e) => e.category_id === selected) : entries;
  return [pageHead('Despesas', ctx),
    h('div', { class: 'filters' },
      h('div', { class: 'field' }, h('label', { for: 'filtro-categoria' }, 'Categoria'), filter),
      h('a', { class: 'link', href: href('categorias', { month: ctx.month }) }, 'Gerenciar categorias')),
    list('expense', shown, (e) => names.get(e.category_id), ctx,
      `Nenhuma despesa${selected ? ` de ${names.get(selected)}` : ''} em ${monthLabel(ctx.month)}.`)];
}
