// Pedaços usados por mais de uma tela.
import { h, icon } from '../ui.js';
import { addMonths, currentMonth, monthLabel } from '../dates.js';
import { href } from '../router.js';

export function pageHead(title, { route, month, category }) {
  const link = (target, props, ...content) => h('a', { href: href(route, { month: target, category }), ...props }, ...content);
  return h('div', { class: 'page-head' },
    h('h1', { tabindex: '-1' }, title),
    h('div', { class: 'months', role: 'group', 'aria-label': 'Mês' },
      link(addMonths(month, -1), { class: 'icon-button', 'aria-label': 'Mês anterior', title: 'Mês anterior', 'data-key': 'mes-anterior' }, icon('left')),
      h('span', { class: 'month' }, monthLabel(month)),
      link(addMonths(month, 1), { class: 'icon-button', 'aria-label': 'Próximo mês', title: 'Próximo mês', 'data-key': 'mes-seguinte' }, icon('right')),
      month !== currentMonth() && link(currentMonth(), { class: 'link', 'data-key': 'mes-atual' }, 'Ir para o mês atual')));
}

export const failure = (onRetry) => h('section', { class: 'panel', role: 'alert' },
  h('h2', {}, 'Não foi possível carregar'),
  h('p', {}, 'Verifique sua conexão. Nada do que já foi salvo se perdeu.'),
  h('button', { type: 'button', class: 'button button-primary', onclick: onRetry }, 'Tentar de novo'));
