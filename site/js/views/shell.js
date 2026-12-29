// Estrutura de depois do login: barra inferior no celular, menu lateral no computador.
import { h, icon } from '../ui.js';
import { themeButton } from '../theme.js';
import { isDemo } from '../api.js';
import { href, parseHash } from '../router.js';
import { openEntryDialog } from './entry-dialog.js';
import { failure } from './parts.js';
import { conta } from './conta.js';
import { metas, openGoalDialog } from './metas.js';
import { meta, openContributionDialog } from './meta.js';
import { investimentos, openInvestmentDialog } from './investimentos.js';
import { painel } from './painel.js';
import { despesas, receitas } from './lancamentos.js';
import { categorias } from './categorias.js';

const NAV = [
  { route: 'painel', label: 'Painel', icon: 'home' },
  { route: 'receitas', label: 'Receitas', icon: 'in' },
  { route: 'despesas', label: 'Despesas', icon: 'out' },
  { route: 'investimentos', label: 'Investir', icon: 'invest' },
  { route: 'metas', label: 'Metas', icon: 'goal' },
];

const PAGES = { painel, receitas, despesas, investimentos, metas, meta, categorias, conta };
const TITLES = { painel: 'Painel', receitas: 'Receitas', despesas: 'Despesas', investimentos: 'Investimentos', metas: 'Metas', meta: 'Meta', categorias: 'Categorias', conta: 'Conta' };
const PARENT = { categorias: 'despesas', meta: 'metas' }; // telas de dentro de outra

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
  const stage = h('div', { class: 'stage' },
    isDemo && h('aside', { class: 'demo-bar', 'aria-label': 'Aviso' }, h('span', {}, 'Demonstração com dados fictícios. Recarregar volta ao início.'), h('a', { class: 'link', href: './' }, 'Sair da demonstração')),
    partner && h('nav', { class: 'views', 'aria-label': 'De quem são os dados' }, viewLinks), main);

  // Sem vínculo, só existe a visão Eu.
  const where = () => {
    const now = parseHash(location.hash);
    return partner ? now : { ...now, view: 'eu' };
  };
  const toast = h('p', { class: 'toast', role: 'status' });
  const links = NAV.map((item) => h('a', {}, icon(item.icon), item.label));
  const account = h('a', { class: 'icon-button', 'aria-label': 'Conta', title: 'Conta' }, icon('user'));
  const addLabel = h('span', {}, 'Lançar');
  const ADD = { investimentos: ['Investir', () => openInvestment()], metas: ['Nova meta', () => openGoal()], meta: ['Nova meta', () => openGoal()] };
  const add = h('button', { type: 'button', class: 'add', 'data-key': 'lancar',
    onclick: () => (ADD[at.route]?.[1] ?? (() => openEntry(at.route === 'receitas' ? 'income' : 'expense')))() }, icon('plus'), addLabel);
  const node = h('div', { class: 'shell' },
    h('header', { class: 'topbar' },
      h('span', { class: 'brand' }, h('span', { class: 'mark mark-small', 'aria-hidden': 'true' }, h('span'), h('span')), 'A&L'),
      h('div', { class: 'topbar-actions' }, account, themeButton())),
    h('nav', { class: 'nav', 'aria-label': 'Principal' }, add, links),
    stage, toast);

  function notify(message) {
    clearTimeout(toastTimer);
    toast.textContent = message;
    toastTimer = setTimeout(() => { toast.textContent = ''; }, 6000);
  }

  function openEntry(type, entry) {
    openEntryDialog({ userId: profile.id, partner, month: at.month, type, entry, onDone: refresh });
  }

  const openInvestment = (investment) => openInvestmentDialog({ userId: profile.id, month: at.month, investment, onDone: refresh });

  const openGoal = (goal, hasContributions) => openGoalDialog({ me, view: at.view, month: at.month, goal, hasContributions, onDone: refresh });
  const openContribution = (goal, contribution) => openContributionDialog({ userId: profile.id, goal, contribution, onDone: refresh });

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
    document.title = `${TITLES[at.route]} | A&L Gestão Financeira`;
    NAV.forEach((item, i) => {
      links[i].href = href(item.route, { month: at.month, view: at.view });
      const active = item.route === (PARENT[at.route] ?? at.route);
      if (active) links[i].setAttribute('aria-current', 'page'); else links[i].removeAttribute('aria-current');
    });
    addLabel.textContent = ADD[at.route]?.[0] ?? 'Lançar';
    account.href = href('conta', { month: at.month, view: at.view });
    if (at.route === 'conta') account.setAttribute('aria-current', 'page'); else account.removeAttribute('aria-current');
    views.forEach(([view], i) => {
      const personal = ['conta', 'categorias'].includes(at.route); // telas só minhas: o seletor leva aos dados
      viewLinks[i].href = href(personal ? 'painel' : PARENT[at.route] ?? at.route, { month: at.month, view });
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
        ...at, me, person, both, email, onSignOut, onLinked, openEntry, openInvestment, openGoal, openContribution, refresh, notify,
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
