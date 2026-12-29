// Pedaços usados por mais de uma tela.
import { h, icon } from '../ui.js';
import { addMonths, currentMonth, monthLabel } from '../dates.js';
import { href } from '../router.js';
import { errorMessage } from '../data.js';

export function pageHead(title, { route, month, category, view, id }) {
  const link = (target, props, ...content) => h('a', { href: href(route, { month: target, category, view, id }), ...props }, ...content);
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

// Pede confirmação e executa. Se falhar, o motivo aparece ali mesmo.
export function confirmDialog({ title, text, button, action }) {
  const alert = h('p', { class: 'notice', role: 'alert', hidden: true });
  let busy = false;
  const go = h('button', { type: 'button', class: 'button button-primary', onclick: async () => {
    if (busy) return;
    busy = true;
    go.setAttribute('aria-busy', 'true');
    try {
      await action();
      dialog.close();
    } catch (error) {
      console.error(error);
      alert.textContent = errorMessage(error);
      alert.hidden = false;
    }
    busy = false;
    go.removeAttribute('aria-busy');
  } }, button);
  const cancel = h('button', { type: 'button', class: 'button button-quiet', onclick: () => dialog.close() }, 'Cancelar');
  const dialog = h('dialog', { class: 'sheet', 'aria-labelledby': 'confirmar-titulo', onclose: () => dialog.remove() },
    h('div', { class: 'confirm' }, h('h2', { id: 'confirmar-titulo' }, title), h('p', {}, text), alert, h('div', { class: 'actions' }, go, cancel)));
  document.body.append(dialog);
  dialog.showModal();
  cancel.focus();
}
