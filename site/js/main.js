import { loginError } from './login-error.js'; // antes de api.js: o cliente lê a URL ao ser criado
import { client, demoUser, isConfigured, isDemo, signIn, signOut, bootstrap } from './api.js';
import { parseHash } from './router.js';
import { resetData } from './data.js';
import { deniedView, errorView, loadingView, loginView, setupView } from './views/gate.js';
import { createShell } from './views/shell.js';

const app = document.getElementById('app');
const show = (view) => app.replaceChildren(view);

let user;            // undefined = ainda não sabemos; null = ninguém logado
let me = null;       // resposta do bootstrap
let shell = null;    // app aberto, depois do login
let message = loginError;

function render() {
  shell = null;
  document.title = 'A&L Gestão Financeira';
  document.querySelector('dialog')?.close(); // sessão mudou com o formulário aberto
  if (!user) return show(loginView({ message, onSignIn: signIn }));
  if (!me) return show(loadingView());
  if (!me.allowed) return show(deniedView({ email: user.email, onSignOut: signOut }));
  resetData();
  shell = createShell({ me, email: user.email, onSignOut: signOut, onLinked: load });
  show(shell.node);
  shell.render({ initial: true });
}

async function load() {
  const current = user;
  me = null;
  render();
  try {
    const result = await bootstrap();
    if (user !== current) return; // trocou de conta enquanto carregava
    me = result;
    render();
  } catch (error) {
    console.error(error);
    if (user === current) show(errorView({ onRetry: load }));
  }
}

function onSession(session) {
  const next = session?.user ?? null;
  if (user !== undefined && next?.id === user?.id) return; // só renovou o token
  user = next;
  if (user) {
    message = null;
    load();
  } else {
    me = null;
    render();
  }
}

if (!isConfigured && !isDemo) {
  show(setupView());
} else {
  if (isDemo) onSession({ user: demoUser });
  // setTimeout: chamar o Supabase dentro deste callback pode travar o cliente.
  else client.auth.onAuthStateChange((_event, session) => setTimeout(onSession, 0, session));
  // Ao voltar para o app, busca o que o parceiro lançou (ou se ele aceitou o convite).
  document.addEventListener('visibilitychange', async () => {
    if (document.hidden || !shell || document.querySelector('dialog')) return;
    if (!me.partner) {
      const current = shell;
      const fresh = await bootstrap().catch(() => null);
      if (shell !== current || document.querySelector('dialog')) return;
      if (fresh?.partner) { me = fresh; return render(); }
    }
    if (!['conta', 'categorias'].includes(parseHash(location.hash).route)) shell.render({ silent: true });
  });
  addEventListener('hashchange', () => shell?.render());
}
