import { h } from '../ui.js';
import { formatMoney, moneyInput } from '../money.js';
import { currentMonth, dateLabel, defaultDate, monthLabel, monthOf, todayIn } from '../dates.js';
import { portfolio, sum } from '../summary.js';
import { deleteInvestment, loadInvestments, loadWithdrawals, saveInvestment, undoWithdrawal, withdraw } from '../data.js';
import { confirmDialog, pageHead } from './parts.js';
import { field, moneyField, openForm } from './form.js';

export const TYPES = { tesouro_selic: 'Tesouro Selic', cdb: 'CDB', lci_lca: 'LCI ou LCA', poupanca: 'Poupança', outro: 'Outro' };
const WITH_CDI = ['cdb', 'lci_lca'];
const percentText = (value) => String(Number(value)).replace('.', ',');

const titleOf = (item) => [TYPES[item.type], item.institution].filter(Boolean).join(', ');
const valueOf = (item) => item.current_balance_cents ?? item.amount_cents;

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

  const redeem = investment && valueOf(investment) > 0 && h('button', { type: 'button', class: 'button button-quiet', onclick: () => {
    redeem.closest('dialog').close();
    openWithdrawDialog({ investment, onDone });
  } }, 'Registrar resgate');

  openForm({
    title: investment ? 'Editar investimento' : 'Novo investimento',
    fields: [amount, type, institution, cdi, date, balance],
    content: [amount.node, type.node, institution.node, cdi.node, date.node, balance.node, redeem].filter(Boolean),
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
      label: 'Apagar investimento', text: `Apagar o aporte de ${formatMoney(investment.amount_cents)} em ${TYPES[investment.type]}? Ele e os resgates dele saem do histórico do painel.`,
      action: async () => { await deleteInvestment(investment.id); return 'Investimento apagado.'; },
    },
    onDone,
  });
}

export function openWithdrawDialog({ investment, onDone }) {
  const available = valueOf(investment);
  const amount = moneyField('Quanto entrou na sua conta', { big: true, hint: `Saldo registrado: ${formatMoney(available)}. Use o valor já com o imposto descontado.` });
  const remaining = moneyField('Quanto continua aplicado', { value: available, zero: true, message: 'Digite o que sobrou. Se resgatou tudo, use 0,00.',
    hint: 'O app calcula pelo saldo registrado. Corrija se o banco mostrar outro valor.' });
  let custom = false;
  remaining.control.addEventListener('input', () => { custom = true; });
  amount.control.addEventListener('input', () => {
    if (!custom) remaining.control.value = moneyInput(Math.max(0, available - (amount.cents() ?? 0)));
  });
  const input = h('input', { type: 'date', min: investment.invested_on, max: todayIn(), value: todayIn() });
  const date = field('Data do resgate', input, () => (input.value && input.validity.valid ? null : 'Escolha uma data entre o aporte e hoje.'));
  openForm({
    title: `Resgate de ${titleOf(investment)}`,
    fields: [amount, remaining, date],
    content: [amount.node, remaining.node, date.node, h('p', { class: 'hint' }, 'O valor volta para a sobra do mês. Não lance também como receita.')],
    saveLabel: 'Salvar resgate',
    save: async () => { await withdraw(investment.id, { amount: amount.cents(), date: input.value, remaining: remaining.cents() }); return 'Resgate salvo.'; },
    onDone,
  });
}

function withdrawalRow(item, source, ctx) {
  const owner = ctx.view === 'nos' && ctx.both.find((p) => p.id === item.user_id);
  const content = [
    h('span', { class: 'entry-main' },
      h('span', { class: 'entry-title' }, source ? titleOf(source) : 'Investimento'),
      h('span', { class: 'entry-detail' }, owner && h('span', { class: 'owner' }, h('span', { class: `dot dot-${owner.color}`, 'aria-hidden': 'true' }), owner.display_name),
        h('span', {}, `resgate em ${dateLabel(item.withdrawn_on)}`))),
    h('span', { class: 'entry-value' }, formatMoney(item.amount_cents))];
  const undo = () => confirmDialog({
    title: 'Desfazer este resgate?', button: 'Desfazer resgate',
    text: `${formatMoney(item.amount_cents)} voltam para o saldo do investimento e saem da sobra do mês.`,
    action: async () => { await undoWithdrawal(item.id); ctx.refresh('Resgate desfeito. Confira o saldo do investimento.'); },
  });
  return h('li', {}, ctx.view !== 'parceiro' && item.user_id === ctx.me.profile.id
    ? h('button', { type: 'button', class: 'entry', 'data-key': `resgate-${item.id}`, onclick: undo }, content)
    : h('div', { class: 'entry' }, content));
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
      h('span', { class: 'entry-title' }, titleOf(item)),
      h('span', { class: 'entry-detail' }, owner && h('span', { class: 'owner' }, h('span', { class: `dot dot-${owner.color}`, 'aria-hidden': 'true' }), owner.display_name),
        h('span', {}, details.filter(Boolean).join(', ')))),
    h('span', { class: 'entry-value' }, formatMoney(valueOf(item)))];
  const mine = ctx.view !== 'parceiro' && item.user_id === ctx.me.profile.id;
  return h('li', {}, mine
    ? h('button', { type: 'button', class: 'entry', 'data-key': `item-${item.id}`, onclick: () => ctx.openInvestment(item) }, content)
    : h('div', { class: 'entry' }, content));
}

export async function investimentos(ctx) {
  const [items, withdrawals] = await Promise.all([loadInvestments(ctx.people), loadWithdrawals(ctx.people)]);
  const head = pageHead('Investimentos', ctx);
  if (!items.length) {
    return [head, h('section', { class: 'panel' }, h('p', {}, 'Nenhum investimento ainda.'),
      ctx.view !== 'parceiro' && h('button', { type: 'button', class: 'button button-quiet', 'data-key': 'vazio', onclick: () => ctx.openInvestment() }, 'Registrar um aporte'))];
  }
  const { invested, balance, earned, types } = portfolio(items, withdrawals);
  const byId = new Map(items.map((i) => [i.id, i]));
  const open = items.filter((i) => valueOf(i) > 0);
  const closed = items.filter((i) => valueOf(i) === 0);
  const inMonth = sum(items.filter((i) => monthOf(i.invested_on) === ctx.month)) - sum(withdrawals.filter((w) => monthOf(w.withdrawn_on) === ctx.month));
  return [head,
    h('section', { class: 'highlight', 'aria-label': 'Resumo da carteira' },
      h('p', { class: 'highlight-label' }, 'Saldo da carteira hoje'),
      h('p', { class: 'highlight-value' }, formatMoney(balance)),
      h('dl', { class: 'figures' }, [['Total aportado', invested], ['Rendimento', earned], ['No mês', inMonth]]
        .map(([label, cents]) => h('div', {}, h('dt', {}, label), h('dd', {}, formatMoney(cents))))),
      h('p', { class: 'hint' }, `O mês escolhido (${monthLabel(ctx.month)}${ctx.month === currentMonth() ? ', o atual' : ''}) muda só o valor do mês, que é o aportado menos o resgatado. O rendimento conta apenas os saldos atualizados.`)),
    types.filter((t) => t.balance > 0).length > 1 && h('section', { class: 'panel' }, h('h2', {}, 'Por tipo'),
      h('dl', { class: 'pairs' }, types.filter((t) => t.balance > 0).map((t) => h('div', {}, h('dt', {}, TYPES[t.type]), h('dd', {}, formatMoney(t.balance)))))),
    open.length > 0 && h('section', { class: 'entries' }, h('ul', {}, open.map((item) => row(item, ctx)))),
    withdrawals.length > 0 && h('section', { class: 'entries' }, h('h2', {}, 'Resgates'), h('ul', {}, withdrawals.map((w) => withdrawalRow(w, byId.get(w.investment_id), ctx)))),
    closed.length > 0 && h('section', { class: 'entries' }, h('h2', {}, 'Encerrados'), h('ul', {}, closed.map((item) => row(item, ctx)))),
  ].filter(Boolean);
}
