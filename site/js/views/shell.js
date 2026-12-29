// Estrutura de depois do login: barra inferior no celular, menu lateral no computador.
import { h, icon } from '../ui.js';
import { themeButton } from '../theme.js';
import { href, parseHash } from '../router.js';
import { openEntryDialog } from './entry-dialog.js';
import { failure } from './parts.js';
import { conta } from './conta.js';
import { painel } from './painel.js';
import { despesas, receitas } from './lancamentos.js';
import { categorias } from './categorias.js';

const NAV = [
  { route: 'painel', label: 'Painel', icon: 'home' },
  { route: 'receitas', label: 'Receitas', icon: 'in' },
  { route: 'despesas', label: 'Despesas', icon: 'out' },
  { route: 'conta', label: 'Conta', icon: 'user' },
];

const PAGES = { painel, receitas, despesas, categorias, conta };

export function createShell({ me, email, onSignOut, onLinked }) {
  let at;
  let shownRoute = null;
  let turn = 0;
  let toastTimer;

  const { profile, partner } = me;
  const both = partner ? [profile, partner] : [profile];
  const main = h('main', { class: 'content' });
  const views = partner ? [['eu', 'Eu', profile.color], ['parceiro', partner.display_name, partner.color], ['nos', 'Nós', 'green']] : [];
  const viewLinks = views.map(([, label, color]) => h('a', { class: `view view-${color}` }, h('span', {}, label)));
  const stage = h('div', { class: 'stage' }, partner && h('nav', { class: 'views', 'aria-label': 'De quem são os dados' }, viewLinks), main);

  // Sem vínculo, só existe a visão Eu.
  const where = () => {
    const now = parseHash(location.hash);
    return partner ? now : { ...now, view: 'eu' };
  };
  const toast = h('p', { class: 'toast', role: 'status' });
  const links = NAV.map((item) => h('a', {}, icon(item.icon), item.label));
  const add = h('button', { type: 'button', class: 'add', 'data-key': 'lancar', onclick: () => openEntry(at.route === 'receitas' ? 'income' : 'expense') },
    icon('plus'), h('span', {}, 'Lançar'));
  const node = h('div', { class: 'shell' },
    h('header', { class: 'topbar' },
      h('span', { class: 'brand' }, h('span', { class: 'mark mark-small', 'aria-hidden': 'true' }, h('span'), h('span')), 'A&L'),
      themeButton()),
    h('nav', { class: 'nav', 'aria-label': 'Principal' }, links[0], links[1], add, links[2], links[3]),
    stage, toast);

  function notify(message) {
    clearTimeout(toastTimer);
    toast.textContent = message;
    toastTimer = setTimeout(() => { toast.textContent = ''; }, 6000);
  }

  function openEntry(type, entry) {
    openEntryDialog({ userId: profile.id, partner, month: at.month, type, entry, onDone: refresh });
  }

  // Troca o conteúdo sem perder o lugar de quem usa teclado ou leitor de tela.
  function show(content, moved) {
    const key = document.activeElement?.dataset?.key;
    const lost = main.contains(document.activeElement);
    main.replaceChildren(...content);
    if (moved) return main.querySelector('h1')?.focus();
    if (lost) (main.querySelector(`[data-key="${CSS.escape(key ?? '')}"]`) ?? main.querySelector('h1'))?.focus();
  }

  // silent: atualização de fundo; se falhar, o que está na tela continua.
  async function render({ initial = false, silent = false } = {}) {
    const mine = ++turn;
    at = where();
    NAV.forEach((item, i) => {
      links[i].href = href(item.route, { month: at.month, view: at.view });
      const active = item.route === at.route || (item.route === 'despesas' && at.route === 'categorias');
      if (active) links[i].setAttribute('aria-current', 'page'); else links[i].removeAttribute('aria-current');
    });
    views.forEach(([view], i) => {
      const personal = ['conta', 'categorias'].includes(at.route); // telas só minhas: o seletor leva aos dados
      viewLinks[i].href = href(personal ? 'painel' : at.route, { month: at.month, view });
      if (view === at.view && !personal) viewLinks[i].setAttribute('aria-current', 'page'); else viewLinks[i].removeAttribute('aria-current');
    });
    const moved = at.route !== shownRoute;
    if (moved) {
      shownRoute = at.route;
      main.replaceChildren(h('p', { class: 'loading', role: 'status' }, 'Carregando…'));
    }
    main.setAttribute('aria-busy', 'true');
    let content;
    try {
      const person = at.view === 'parceiro' ? partner : profile;
      content = await PAGES[at.route]({
        ...at, me, person, both, email, onSignOut, onLinked, openEntry, refresh, notify,
        people: at.view === 'nos' ? both.map((p) => p.id) : [person.id],
        owners: [person, ...both.filter((p) => p !== person)].map((p) => p.id), // donos das categorias
      });
    } catch (error) {
      console.error(error);
      if (silent) return main.removeAttribute('aria-busy');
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
