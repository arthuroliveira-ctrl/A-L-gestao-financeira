// Navegação por hash: funciona no subcaminho do GitHub Pages sem regra de servidor.
import { currentMonth } from './dates.js';

export const ROUTES = ['painel', 'receitas', 'despesas', 'categorias', 'conta'];

export function parseHash(hash, now = currentMonth()) {
  const [path, query = ''] = hash.replace(/^#\/?/, '').split('?');
  const params = new URLSearchParams(query);
  const month = params.get('mes') ?? '';
  return {
    route: ROUTES.includes(path) ? path : 'painel',
    month: /^20\d\d-(0[1-9]|1[0-2])$/.test(month) ? month : now,
    category: params.get('categoria'),
  };
}

export function href(route, { month, category } = {}, now = currentMonth()) {
  const params = new URLSearchParams();
  if (month && month !== now) params.set('mes', month);
  if (category) params.set('categoria', category);
  return `#/${route}${params.size ? `?${params}` : ''}`;
}
