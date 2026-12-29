// Monta os arquivos de exportação. Traz tudo o que a pessoa pode ver: o dela e o do parceiro.
import { csvMoney, toCsv } from './csv.js';
import { dateLabel, todayIn } from './dates.js';
import { loadTable } from './data.js';
import { forPerson } from './summary.js';
import { TYPES } from './views/investimentos.js';

const yes = (value) => (value ? 'Sim' : 'Não');
const date = (value) => (value ? dateLabel(value) : '');
const nameOf = (both, id) => both.find((p) => p.id === id)?.display_name ?? '';
const decimal = (value) => (value == null ? '' : String(Number(value)).replace('.', ','));
const namesById = (rows) => new Map(rows.map((row) => [row.id, row.name]));

export const EXPORTS = {
  Receitas: async (both) => {
    const rows = await loadTable('incomes', 'occurred_on');
    return [['Data', 'Descrição', 'Tipo', 'Pessoa', 'Valor', 'Repete'],
      rows.map((r) => [date(r.occurred_on), r.description, r.kind === 'salary' ? 'Salário' : 'Outra receita', nameOf(both, r.user_id), csvMoney(r.amount_cents), yes(r.recurrence_id)])];
  },
  Despesas: async (both) => {
    const [rows, categories] = await Promise.all([loadTable('expenses', 'occurred_on'), loadTable('categories', 'position')]);
    const names = namesById(categories);
    const share = (row, person) => csvMoney(forPerson([row], person.id)[0]?.amount_cents ?? 0);
    const people = both.length > 1 ? both : [];
    return [['Data', 'Descrição', 'Categoria', 'Pago por', 'Valor total', 'Dividida', ...people.map((p) => `Parte de ${p.display_name}`), 'Acertada', 'Repete'],
      rows.map((r) => [date(r.occurred_on), r.description, names.get(r.category_id), nameOf(both, r.user_id), csvMoney(r.amount_cents), yes(r.split),
        ...people.map((p) => share(r, p)), r.split ? yes(r.settlement_id) : '', yes(r.recurrence_id)])];
  },
  Investimentos: async (both) => {
    const rows = await loadTable('investments', 'invested_on');
    return [['Data', 'Pessoa', 'Tipo', 'Instituição', 'Valor aportado', '% do CDI', 'Saldo informado', 'Data do saldo'],
      rows.map((r) => [date(r.invested_on), nameOf(both, r.user_id), TYPES[r.type], r.institution, csvMoney(r.amount_cents), decimal(r.cdi_percent), csvMoney(r.current_balance_cents), date(r.balance_updated_on)])];
  },
  Resgates: async (both) => {
    const [rows, investments] = await Promise.all([loadTable('investment_withdrawals', 'withdrawn_on'), loadTable('investments', 'invested_on')]);
    const source = new Map(investments.map((i) => [i.id, i]));
    return [['Data', 'Pessoa', 'Tipo', 'Instituição', 'Valor resgatado'],
      rows.map((r) => [date(r.withdrawn_on), nameOf(both, r.user_id), TYPES[source.get(r.investment_id)?.type] ?? '', source.get(r.investment_id)?.institution ?? '', csvMoney(r.amount_cents)])];
  },
  Metas: async (both) => {
    const rows = await loadTable('goals', 'start_on');
    return [['Nome', 'De quem', 'Início', 'Valor alvo', 'Já guardado no início', 'Prazo em meses', 'Valor mensal', 'Arquivada'],
      rows.map((r) => [r.name, r.couple_id ? 'Casal' : nameOf(both, r.owner_id), date(r.start_on), csvMoney(r.target_cents), csvMoney(r.initial_cents), r.term_months, csvMoney(r.monthly_cents), yes(r.archived)])];
  },
  'Aportes em metas': async (both) => {
    const [rows, goals] = await Promise.all([loadTable('goal_contributions', 'contributed_on'), loadTable('goals', 'start_on')]);
    const names = namesById(goals);
    return [['Data', 'Meta', 'Pessoa', 'Valor'], rows.map((r) => [date(r.contributed_on), names.get(r.goal_id), nameOf(both, r.user_id), csvMoney(r.amount_cents)])];
  },
};

export async function buildExport(name, both) {
  const [headers, rows] = await EXPORTS[name](both);
  return { file: `${name.toLowerCase().replaceAll(' ', '-')}-${todayIn()}.csv`, content: toCsv(headers, rows), count: rows.length };
}
