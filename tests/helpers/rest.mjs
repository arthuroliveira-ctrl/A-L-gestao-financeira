// O mínimo do PostgREST que o app usa, sobre o Postgres dos testes: valem a RLS,
// as permissões por coluna e as restrições reais do schema.
import { as } from './db.mjs';

const name = (s) => { if (!/^[a-z_]+$/.test(s)) throw new Error(`nome inesperado: ${s}`); return s; };
const OPS = { eq: '=', gte: '>=', lt: '<' };

export async function rest(db, userId, method, url, body) {
  const [, kind, fn] = /\/rest\/v1\/(rpc\/)?([a-z_]+)$/.exec(url.pathname);
  try {
    if (kind) {
      const args = Object.entries(body ?? {});
      const list = args.map(([key], i) => `${name(key)} => $${i + 1}`);
      const [row] = await as(db, userId, `select public.${name(fn)}(${list}) as r`, args.map(([, value]) => value));
      return { status: 200, json: row.r || null };
    }
    const table = `public.${name(fn)}`;
    const params = [];
    const where = [];
    const compare = (column, op, arg) => {
      if (op === 'is' || arg === 'true' || arg === 'false') return `t.${name(column)} is ${name(arg)}`;
      if (op === 'in') return `(${arg.slice(1, -1).split(',').map((v) => compare(column, 'eq', v)).join(' or ')})`;
      params.push(arg);
      return `t.${name(column)} ${OPS[op]} $${params.length}`;
    };
    for (const [key, value] of url.searchParams) {
      if (['select', 'order', 'offset', 'limit', 'columns'].includes(key)) continue;
      if (key === 'or') {
        where.push(`(${value.slice(1, -1).split(',').map((part) => compare(...part.split('.'))).join(' or ')})`);
        continue;
      }
      const [, op, arg] = /^(\w+)\.(.*)$/.exec(value);
      where.push(compare(key, op, arg));
    }
    const filter = where.length ? `where ${where.join(' and ')}` : '';
    const select = (url.searchParams.get('select') ?? '').split(/,(?![^(]*\))/).filter(Boolean).map((part) => {
      const embed = /^(\w+):recurrences\(([\w,]+)\)$/.exec(part);
      return embed
        ? `(select to_jsonb(r) from (select ${embed[2].split(',').map(name)} from public.recurrences where id = t.recurrence_id) r) as ${name(embed[1])}`
        : `t.${name(part)}`;
    }).join(', ');

    let sql;
    if (method === 'GET') {
      const order = (url.searchParams.get('order') ?? '').split(',').filter(Boolean).map((o) => {
        const [column, dir = 'asc'] = o.split('.');
        return `t.${name(column)} ${name(dir)}`;
      });
      const limit = Number(url.searchParams.get('limit') ?? 1000);
      sql = `select ${select} from ${table} t ${filter} ${order.length ? `order by ${order}` : ''} limit ${Math.min(limit, 1000)} offset ${Number(url.searchParams.get('offset') ?? 0)}`;
    } else if (method === 'DELETE') {
      sql = `delete from ${table} t ${filter} returning ${select || '1'}`;
    } else {
      const columns = Object.keys(body).map(name);
      params.push(JSON.stringify(body));
      const from = `from json_populate_record(null::${table}, $${params.length}::json) n`;
      sql = method === 'POST'
        ? `insert into ${table} as t (${columns}) select ${columns.map((c) => `n.${c}`)} ${from}${select ? ` returning ${select}` : ''}`
        : `update ${table} t set ${columns.map((c) => `${c} = n.${c}`)} ${from} ${filter} returning ${select || '1'}`;
    }
    const rows = method === 'GET'
      ? (await as(db, userId, `select coalesce(json_agg(q), '[]') as r from (${sql}) q`, params))[0].r
      : await as(db, userId, sql, params);
    return { status: method === 'POST' ? 201 : 200, json: rows };
  } catch (error) {
    if (!error.code) throw error;
    return { status: 400, json: { code: error.code, message: error.message, details: null, hint: null } };
  }
}
