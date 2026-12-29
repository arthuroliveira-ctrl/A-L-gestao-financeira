// Navegação por hash: funciona no subcaminho do GitHub Pages sem regra de servidor.
import { currentMonth } from './dates.js';

export const ROUTES = ['painel', 'receitas', 'despesas', 'investimentos', 'metas', 'meta', 'categorias', 'conta'];

const VIEWS = ['eu', 'parceiro', 'nos'];

export function parseHash(hash, now = currentMonth()) {
  const [path, query = ''] = hash.replace(/^#\/?/, '').split('?');
  const params = new URLSearchParams(query);
  const month = params.get('mes') ?? '';
  return {
    route: ROUTES.includes(path) ? path : 'painel',
    month: /^20\d\d-(0[1-9]|1[0-2])$/.test(month) ? month : now,
    category: params.get('categoria'),
    id: params.get('id'),
    view: VIEWS.includes(params.get('visao')) ? params.get('visao') : 'eu',
  };
}

export function href(route, { month, category, view, id } = {}, now = currentMonth()) {
  const params = new URLSearchParams();
  if (view && view !== 'eu') params.set('visao', view);
  if (month && month !== now) params.set('mes', month);
  if (id) params.set('id', id);
  if (category) params.set('categoria', category);
  return `#/${route}${params.size ? `?${params}` : ''}`;
}
