// Estrutura de depois do login: barra inferior no celular, menu lateral no computador.
import { h, icon } from '../ui.js';
import { themeButton } from '../theme.js';
import { href, parseHash } from '../router.js';
import { openEntryDialog } from './entry-dialog.js';
import { failure } from './parts.js';
import { painel } from './painel.js';
import { despesas, receitas } from './lancamentos.js';
import { categorias } from './categorias.js';

const NAV = [
  { route: 'painel', label: 'Painel', icon: 'home' },
  { route: 'receitas', label: 'Receitas', icon: 'in' },
  { route: 'despesas', label: 'Despesas', icon: 'out' },
  { route: 'conta', label: 'Conta', icon: 'user' },
];

const conta = async ({ me, email, onSignOut }) => [
  h('h1', { tabindex: '-1' }, 'Conta'),
  h('section', { class: 'panel' },
    h('dl', { class: 'facts' },
      h('div', {}, h('dt', {}, 'Nome'), h('dd', {}, h('span', { class: `dot dot-${me.profile.color}`, 'aria-hidden': 'true' }), me.profile.display_name)),
      h('div', {}, h('dt', {}, 'E-mail'), h('dd', {}, email))),
    h('button', { type: 'button', class: 'button button-quiet', onclick: onSignOut }, 'Sair')),
];
const PAGES = { painel, receitas, despesas, categorias, conta };

export function createShell({ me, email, onSignOut }) {
  let at = parseHash(location.hash);
  let shownRoute = null;
  let turn = 0;
  let toastTimer;

  const main = h('main', { class: 'content' });
  const toast = h('p', { class: 'toast', role: 'status' });
  const links = NAV.map((item) => h('a', {}, icon(item.icon), item.label));
  const add = h('button', { type: 'button', class: 'add', 'data-key': 'lancar', onclick: () => openEntry(at.route === 'receitas' ? 'income' : 'expense') },
    icon('plus'), h('span', {}, 'Lançar'));
  const node = h('div', { class: 'shell' },
    h('header', { class: 'topbar' },
      h('span', { class: 'brand' }, h('span', { class: 'mark mark-small', 'aria-hidden': 'true' }, h('span'), h('span')), 'A&L'),
      themeButton()),
    h('nav', { class: 'nav', 'aria-label': 'Principal' }, links[0], links[1], add, links[2], links[3]),
    main, toast);

  function notify(message) {
    clearTimeout(toastTimer);
    toast.textContent = message;
    toastTimer = setTimeout(() => { toast.textContent = ''; }, 6000);
  }

  function openEntry(type, entry) {
    openEntryDialog({ userId: me.profile.id, month: at.month, type, entry, onDone: refresh });
  }

  // Troca o conteúdo sem perder o lugar de quem usa teclado ou leitor de tela.
  function show(content, moved) {
    const key = document.activeElement?.dataset?.key;
    const lost = main.contains(document.activeElement);
    main.replaceChildren(...content);
    if (moved) return main.querySelector('h1')?.focus();
    if (lost) (main.querySelector(`[data-key="${CSS.escape(key ?? '')}"]`) ?? main.querySelector('h1'))?.focus();
  }

  async function render({ initial = false } = {}) {
    const mine = ++turn;
    at = parseHash(location.hash);
    NAV.forEach((item, i) => {
      links[i].href = href(item.route, { month: at.month });
      const active = item.route === at.route || (item.route === 'despesas' && at.route === 'categorias');
      if (active) links[i].setAttribute('aria-current', 'page'); else links[i].removeAttribute('aria-current');
    });
    const moved = at.route !== shownRoute;
    if (moved) {
      shownRoute = at.route;
      main.replaceChildren(h('p', { class: 'loading', role: 'status' }, 'Carregando…'));
    }
    main.setAttribute('aria-busy', 'true');
    let content;
    try {
      content = await PAGES[at.route]({ ...at, me, email, onSignOut, openEntry, refresh, notify });
    } catch (error) {
      console.error(error);
      content = [failure(() => render())];
    }
    if (mine !== turn) return; // a pessoa já foi para outra tela
    main.removeAttribute('aria-busy');
    show(content, moved && !initial);
  }

  async function refresh(message) {
    if (message) notify(message);
    await render();
  }

  return { node, render };
}
