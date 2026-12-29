import { loginError } from './login-error.js'; // antes de api.js: o cliente lê a URL ao ser criado
import { client, isConfigured, signIn, signOut, bootstrap } from './api.js';
import { parseHash } from './router.js';
import { deniedView, errorView, loadingView, loginView, setupView } from './views/gate.js';
import { shellView } from './views/shell.js';

const app = document.getElementById('app');
const show = (view) => app.replaceChildren(view);

let user;            // undefined = ainda não sabemos; null = ninguém logado
let me = null;       // resposta do bootstrap
let message = loginError;

function render() {
  if (!user) return show(loginView({ message, onSignIn: signIn }));
  if (!me) return show(loadingView());
  if (!me.allowed) return show(deniedView({ email: user.email, onSignOut: signOut }));
  show(shellView(parseHash(location.hash).route, { me, email: user.email, onSignOut: signOut }));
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

if (!isConfigured) {
  show(setupView());
} else {
  // setTimeout: chamar o Supabase dentro deste callback pode travar o cliente.
  client.auth.onAuthStateChange((_event, session) => setTimeout(onSession, 0, session));
  addEventListener('hashchange', () => {
    if (!me?.allowed) return;
    render();
    app.querySelector('h1')?.focus();
  });
}
