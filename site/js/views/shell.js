// Estrutura de depois do login: barra inferior no celular, menu lateral no computador.
import { h, icon } from '../ui.js';
import { themeButton } from '../theme.js';

const NAV = [
  { route: 'painel', label: 'Painel', icon: 'home' },
  { route: 'conta', label: 'Conta', icon: 'user' },
];

const pages = {
  painel: ({ me }) => [
    h('h1', { tabindex: '-1' }, `Olá, ${me.profile.display_name}`),
    h('section', { class: 'panel' },
      h('h2', {}, 'Sua conta está pronta'),
      h('p', {}, 'O acesso está liberado e suas categorias foram criadas. Receitas e despesas chegam na próxima etapa.')),
  ],
  conta: ({ me, email, onSignOut }) => [
    h('h1', { tabindex: '-1' }, 'Conta'),
    h('section', { class: 'panel' },
      h('dl', { class: 'facts' },
        h('div', {}, h('dt', {}, 'Nome'), h('dd', {}, h('span', { class: `dot dot-${me.profile.color}`, 'aria-hidden': 'true' }), me.profile.display_name)),
        h('div', {}, h('dt', {}, 'E-mail'), h('dd', {}, email))),
      h('button', { type: 'button', class: 'button button-quiet', onclick: onSignOut }, 'Sair')),
  ],
};

export function shellView(route, context) {
  return h('div', { class: 'shell' },
    h('header', { class: 'topbar' },
      h('span', { class: 'brand' }, h('span', { class: 'mark mark-small', 'aria-hidden': 'true' }, h('span'), h('span')), 'A&L'),
      themeButton()),
    h('nav', { class: 'nav', 'aria-label': 'Principal' }, NAV.map((item) =>
      h('a', { href: `#/${item.route}`, 'aria-current': item.route === route && 'page' }, icon(item.icon), item.label))),
    h('main', { class: 'content' }, pages[route](context)));
}
