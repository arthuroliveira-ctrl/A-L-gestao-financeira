import { h } from '../ui.js';
import { formatMoney } from '../money.js';
import { currentMonth, dateLabel, defaultDate, monthLabel, monthOf, todayIn } from '../dates.js';
import { portfolio, sum } from '../summary.js';
import { deleteInvestment, loadInvestments, saveInvestment } from '../data.js';
import { pageHead } from './parts.js';
import { field, moneyField, openForm } from './form.js';

export const TYPES = { tesouro_selic: 'Tesouro Selic', cdb: 'CDB', lci_lca: 'LCI ou LCA', poupanca: 'Poupança', outro: 'Outro' };
const WITH_CDI = ['cdb', 'lci_lca'];
const percentText = (value) => String(Number(value)).replace('.', ',');

function parsePercent(text) {
  const match = /^(\d{1,4})(?:[.,](\d{1,2}))?\s*%?$/.exec(text.trim());
  const value = match ? Number(`${match[1]}.${match[2] ?? 0}`) : 0;
  return value > 0 && value <= 1000 ? value : null;
}

export function openInvestmentDialog({ userId, month, investment, onDone }) {
  const amount = moneyField('Valor do aporte', { value: investment?.amount_cents, big: true });
  const typeSelect = h('select', {}, h('option', { value: '' }, 'Escolha'),
    Object.entries(TYPES).map(([value, text]) => h('option', { value, selected: value === investment?.type }, text)));
  const type = field('Tipo', typeSelect, () => (typeSelect.value ? null : 'Escolha o tipo.'));
  const place = h('input', { type: 'text', maxlength: 80, autocomplete: 'off', value: investment?.institution });
  const institution = field('Instituição (opcional)', place, null);
  const dateInput = h('input', { type: 'date', min: '2000-01-01', max: '2099-12-31', value: investment?.invested_on ?? defaultDate(month) });
  const date = field('Data do aporte', dateInput, () => (dateInput.value && dateInput.validity.valid ? null : 'Escolha uma data válida.'));
  const cdiInput = h('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', placeholder: '100', value: investment?.cdi_percent && percentText(investment.cdi_percent) });
  const cdi = field('% do CDI (opcional)', cdiInput, () => (!cdiInput.value.trim() || parsePercent(cdiInput.value) ? null : 'Digite um percentual, como 100 ou 110,5.'));
  const balance = moneyField('Saldo atual (opcional)', { value: investment?.current_balance_cents, optional: true, zero: true,
    message: 'Digite o saldo, como 1.080,25.', hint: 'Copie do aplicativo do banco. Sem ele, o app usa o valor do aporte.' });
  balance.node.hidden = !investment;
  const paint = () => { cdi.node.hidden = !WITH_CDI.includes(typeSelect.value); };
  typeSelect.addEventListener('change', paint);
  paint();

  openForm({
    title: investment ? 'Editar investimento' : 'Novo investimento',
    fields: [amount, type, institution, cdi, date, balance],
    content: [amount.node, type.node, institution.node, cdi.node, date.node, balance.node],
    saveLabel: 'Salvar investimento',
    save: async () => {
      const current = investment ? balance.cents() : null;
      const values = {
        type: typeSelect.value, institution: place.value.trim(), amount_cents: amount.cents(), invested_on: dateInput.value,
        cdi_percent: cdi.node.hidden || !cdiInput.value.trim() ? null : parsePercent(cdiInput.value),
      };
      if (investment && current !== investment.current_balance_cents) {
        Object.assign(values, { current_balance_cents: current, balance_updated_on: current === null ? null : todayIn() });
      }
      await saveInvestment(userId, investment?.id, values);
      return 'Investimento salvo.';
    },
    remove: investment && {
      label: 'Apagar investimento', text: `Apagar o aporte de ${formatMoney(investment.amount_cents)} em ${TYPES[investment.type]}? Ele também sai do histórico do painel.`,
      action: async () => { await deleteInvestment(investment.id); return 'Investimento apagado.'; },
    },
    onDone,
  });
}

function row(item, ctx) {
  const owner = ctx.view === 'nos' && ctx.both.find((p) => p.id === item.user_id);
  const details = [
    `aporte de ${formatMoney(item.amount_cents)} em ${dateLabel(item.invested_on)}`,
    item.cdi_percent && `${percentText(item.cdi_percent)}% do CDI`,
    item.balance_updated_on && `saldo de ${dateLabel(item.balance_updated_on)}`,
  ];
  const content = [
    h('span', { class: 'entry-main' },
      h('span', { class: 'entry-title' }, [TYPES[item.type], item.institution].filter(Boolean).join(', ')),
      h('span', { class: 'entry-detail' }, owner && h('span', { class: 'owner' }, h('span', { class: `dot dot-${owner.color}`, 'aria-hidden': 'true' }), owner.display_name),
        h('span', {}, details.filter(Boolean).join(', ')))),
    h('span', { class: 'entry-value' }, formatMoney(item.current_balance_cents ?? item.amount_cents))];
  const mine = ctx.view !== 'parceiro' && item.user_id === ctx.me.profile.id;
  return h('li', {}, mine
    ? h('button', { type: 'button', class: 'entry', 'data-key': `item-${item.id}`, onclick: () => ctx.openInvestment(item) }, content)
    : h('div', { class: 'entry' }, content));
}

export async function investimentos(ctx) {
  const items = await loadInvestments(ctx.people);
  const head = pageHead('Investimentos', ctx);
  if (!items.length) {
    return [head, h('section', { class: 'panel' }, h('p', {}, 'Nenhum investimento ainda.'),
      ctx.view !== 'parceiro' && h('button', { type: 'button', class: 'button button-quiet', 'data-key': 'vazio', onclick: () => ctx.openInvestment() }, 'Registrar um aporte'))];
  }
  const { invested, balance, earned, types } = portfolio(items);
  const inMonth = sum(items.filter((i) => monthOf(i.invested_on) === ctx.month));
  return [head,
    h('section', { class: 'highlight', 'aria-label': 'Resumo da carteira' },
      h('p', { class: 'highlight-label' }, 'Saldo da carteira hoje'),
      h('p', { class: 'highlight-value' }, formatMoney(balance)),
      h('dl', { class: 'figures' }, [['Total aportado', invested], ['Rendimento', earned], ['Aportado no mês', inMonth]]
        .map(([label, cents]) => h('div', {}, h('dt', {}, label), h('dd', {}, formatMoney(cents))))),
      h('p', { class: 'hint' }, `O mês escolhido (${monthLabel(ctx.month)}${ctx.month === currentMonth() ? ', o atual' : ''}) muda só o valor aportado no mês. O rendimento conta apenas os saldos que você atualizou.`)),
    types.length > 1 && h('section', { class: 'panel' }, h('h2', {}, 'Por tipo'),
      h('dl', { class: 'pairs' }, types.map((t) => h('div', {}, h('dt', {}, TYPES[t.type]), h('dd', {}, formatMoney(t.balance)))))),
    h('section', { class: 'entries' }, h('ul', {}, items.map((item) => row(item, ctx)))),
  ].filter(Boolean);
}
