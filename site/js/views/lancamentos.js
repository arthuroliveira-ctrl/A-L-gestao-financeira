// Telas de Receitas e Despesas: mesma lista, com filtro de categoria nas despesas.
import { h, icon } from '../ui.js';
import { formatMoney } from '../money.js';
import { dayLabel, monthLabel } from '../dates.js';
import { forPerson, sum } from '../summary.js';
import { isRepeating, loadEntries, loadSharedCategories } from '../data.js';
import { href } from '../router.js';
import { pageHead } from './parts.js';

// Na visão do parceiro nada é editável; em Nós, só o que eu lancei.
const canEdit = (entry, ctx) => ctx.view !== 'parceiro' && entry.user_id === ctx.me.profile.id;

function splitNote(entry, ctx) {
  if (!entry.split) return null;
  if (ctx.view === 'nos') return 'dividida';
  const total = `parte de ${formatMoney(entry.original.amount_cents)}`;
  const payer = ctx.both.find((p) => p.id === entry.user_id);
  return entry.user_id === ctx.person.id ? total : `${total}, ${payer.id === ctx.me.profile.id ? 'paga por você' : `paga por ${payer.display_name}`}`;
}

function row(type, entry, detail, ctx) {
  const owner = ctx.view === 'nos' && ctx.both.find((p) => p.id === entry.user_id);
  const content = [
    h('span', { class: 'entry-main' },
      h('span', { class: 'entry-title' }, entry.description),
      h('span', { class: 'entry-detail' },
        owner && h('span', { class: 'owner' }, h('span', { class: `dot dot-${owner.color}`, 'aria-hidden': 'true' }), owner.display_name),
        h('span', {}, [dayLabel(entry.occurred_on), detail !== entry.description && detail, splitNote(entry, ctx)].filter(Boolean).join(', ')),
        isRepeating(entry) && h('span', { class: 'repeat', title: 'Repete todo mês' }, icon('repeat', 16), h('span', { class: 'sr-only' }, ', repete todo mês')))),
    h('span', { class: 'entry-value' }, formatMoney(entry.amount_cents))];
  return h('li', {}, canEdit(entry, ctx)
    ? h('button', { type: 'button', class: 'entry', 'data-key': `item-${entry.id}`, onclick: () => ctx.openEntry(type, entry.original ?? entry) }, content)
    : h('div', { class: 'entry' }, content));
}

function list(type, entries, detailOf, ctx, emptyText) {
  if (!entries.length) {
    return h('section', { class: 'panel' }, h('p', {}, emptyText),
      ctx.view !== 'parceiro' && h('button', { type: 'button', class: 'button button-quiet', 'data-key': 'vazio', onclick: () => ctx.openEntry(type) },
        type === 'expense' ? 'Lançar despesa' : 'Lançar receita'));
  }
  return h('section', { class: 'entries' },
    h('p', { class: 'entries-total' }, h('span', {}, 'Total'), h('strong', {}, formatMoney(sum(entries)))),
    h('ul', {}, entries.map((entry) => row(type, entry, detailOf(entry), ctx))));
}

export async function receitas(ctx) {
  const entries = await loadEntries('income', ctx.people, ctx.month);
  return [pageHead('Receitas', ctx),
    list('income', entries, (e) => (e.kind === 'salary' ? 'Salário' : 'Outra receita'), ctx, `Nenhuma receita em ${monthLabel(ctx.month)}.`)];
}

export async function despesas(ctx) {
  const [all, raw] = await Promise.all([loadSharedCategories(ctx.owners), loadEntries('expense', ctx.people, ctx.month)]);
  const entries = ctx.view === 'nos' ? raw : forPerson(raw, ctx.person.id);
  // Categoria que só o outro tem aparece no filtro apenas se houver despesa nela.
  const categories = all.filter((c) => ctx.view === 'nos' || c.owner_id === ctx.person.id || entries.some((e) => c.ids.includes(e.category_id)));
  const names = new Map(all.flatMap((c) => c.ids.map((id) => [id, c.name])));
  const chosen = categories.find((c) => c.ids.includes(ctx.category)); // link antigo ou de outra conta cai em "Todas"
  const filter = h('select', { id: 'filtro-categoria', 'data-key': 'filtro', onchange: () => {
    location.hash = href('despesas', { month: ctx.month, view: ctx.view, category: filter.value });
  } }, h('option', { value: '' }, 'Todas'), categories.map((c) => h('option', { value: c.id, selected: c === chosen }, c.name)));
  const shown = chosen ? entries.filter((e) => chosen.ids.includes(e.category_id)) : entries;
  return [pageHead('Despesas', ctx),
    h('div', { class: 'filters' },
      h('div', { class: 'field' }, h('label', { for: 'filtro-categoria' }, 'Categoria'), filter),
      ctx.view === 'eu' && h('a', { class: 'link', href: href('categorias', { month: ctx.month }) }, 'Gerenciar categorias')),
    list('expense', shown, (e) => names.get(e.category_id), ctx,
      `Nenhuma despesa${chosen ? ` de ${chosen.name}` : ''} em ${monthLabel(ctx.month)}.`)];
}
