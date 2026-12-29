// Lê e limpa da URL o erro que o Supabase devolve quando o login falha.
const query = new URLSearchParams(location.search);
const hash = new URLSearchParams(location.hash.slice(1));
const code = query.get('error') ?? hash.get('error');

if (code) history.replaceState(null, '', location.pathname);

export const loginError = !code ? null
  : code === 'access_denied' ? 'O login foi cancelado. Entre com o Google para continuar.'
  : 'O login não foi concluído. Tente entrar de novo.';
