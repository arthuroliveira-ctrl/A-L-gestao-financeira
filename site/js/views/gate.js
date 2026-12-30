// Telas de antes de entrar: login, acesso negado, erro e configuração pendente.
import { h, brandMark, googleLogo } from '../ui.js';
import { themeButton } from '../theme.js';

const gate = (...content) => h('main', { class: 'gate' },
  h('div', { class: 'gate-top' }, themeButton()),
  h('div', { class: 'gate-body' }, brandMark(84), content));

// Botão que fica ocupado durante a ação e volta se ela falhar.
function actionButton(props, label, action, onError) {
  const button = h('button', { type: 'button', ...props, onclick: async () => {
    button.disabled = true;
    try { await action(); } catch (error) { console.error(error); onError?.(); }
    button.disabled = false;
  } }, label);
  return button;
}

// Só a marca, o botão e o aviso, numa caixa de cor própria.
export function loginView({ message, onSignIn }) {
  const alert = h('p', { class: 'notice', role: 'alert', hidden: !message }, message ?? '');
  const fail = () => {
    alert.textContent = 'Não foi possível abrir o login do Google. Verifique sua conexão e tente de novo.';
    alert.hidden = false;
  };
  return h('main', { class: 'gate' },
    h('div', { class: 'gate-top' }, themeButton()),
    h('div', { class: 'gate-card' },
    brandMark(84),
    h('h1', {}, 'A&L Gestão Financeira'),
    alert,
    actionButton({ class: 'button button-google' }, [googleLogo(), 'Entrar com Google'], onSignIn, fail),
    h('p', { class: 'hint' }, 'Acesso restrito às contas autorizadas'),
    h('div', { class: 'gate-demo' },
      h('a', { class: 'button button-primary', href: './?demo' }, 'Ver demonstração'),
      h('p', { class: 'hint' }, 'Sem cadastro, com dados fictícios'))));
}

export const deniedView = ({ email, onSignOut }) => gate(
  h('h1', {}, 'Esta conta não tem acesso'),
  h('p', { class: 'lead' }, 'Você entrou como ', h('strong', {}, email), ', que não está na lista de contas autorizadas.'),
  actionButton({ class: 'button button-primary' }, 'Usar outra conta', onSignOut));

export const errorView = ({ onRetry }) => gate(
  h('h1', {}, 'Não foi possível carregar seus dados'),
  h('p', { class: 'lead', role: 'alert' }, 'Verifique sua conexão. Se o app ficou muitos dias sem uso, o banco pode estar pausado.'),
  actionButton({ class: 'button button-primary' }, 'Tentar de novo', onRetry));

export const setupView = () => gate(
  h('h1', {}, 'Falta conectar o banco'),
  h('p', { class: 'lead' }, 'Preencha a URL e a chave pública do Supabase em ', h('strong', {}, 'js/config.js'), '. O passo a passo está em docs/tecnico.md.'));

export const loadingView = () => h('main', { class: 'gate' },
  h('p', { class: 'loading', role: 'status' }, 'Carregando…'));
