// Navegação por hash: funciona no subcaminho do GitHub Pages sem regra de servidor.
export const ROUTES = ['painel', 'conta'];

export function parseHash(hash) {
  const [path, query = ''] = hash.replace(/^#\/?/, '').split('?');
  return { route: ROUTES.includes(path) ? path : 'painel', params: new URLSearchParams(query) };
}
