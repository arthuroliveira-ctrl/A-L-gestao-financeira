// Detalhe da meta: andamento, plano, comparação e aportes.
import { h } from '../ui.js';
import { formatMoney } from '../money.js';
import { addMonths, currentMonth, dateLabel, monthLabel, todayIn } from '../dates.js';
import { goalStatus } from '../goals.js';
import { forPerson, monthSummary, sum } from '../summary.js';
import { buildPlan, capacity, productsFrom, requiredMonths, splitPayment } from '../plan.js';
import { DEFAULT_LCI_PERCENT, REVIEW_EVERY_MONTHS, SERIES, STALE_RATE_DAYS } from '../finance-config.js';
import { deleteContribution, loadGoal, loadMonth, loadRates, saveContribution } from '../data.js';
import { href } from '../router.js';
import { pageHead } from './parts.js';
import { field, moneyField, openForm } from './form.js';
import { months, progress } from './metas.js';

const LCI_KEY = 'al-lci-percentual';
function lciPercent() {
  try {
    const saved = Number(localStorage.getItem(LCI_KEY));
    if (saved > 0 && saved <= 200) return saved;
  } catch { /* armazenamento bloqueado */ }
  return DEFAULT_LCI_PERCENT;
}
const decimal = (value, digits = 2) => Number(value).toLocaleString('pt-BR', { maximumFractionDigits: digits });
const list = (items) => new Intl.ListFormat('pt-BR').format(items);

export function openContributionDialog({ userId, goal, contribution, onDone }) {
  const amount = moneyField('Valor', { value: contribution?.amount_cents, big: true });
  const input = h('input', { type: 'date', min: '2000-01-01', max: todayIn(), value: contribution?.contributed_on ?? todayIn() });
  const date = field('Data', input, () => (input.value && input.validity.valid ? null : 'Escolha uma data até hoje.'));
  openForm({
    title: contribution ? 'Editar aporte' : `Aporte em ${goal.name}`,
    fields: [amount, date],
    content: [amount.node, date.node, h('p', { class: 'hint' }, 'Conta para o progresso da meta. Para descontar da sobra do mês, registre também em Investir.')],
    saveLabel: 'Salvar aporte',
    save: async () => { await saveContribution(userId, goal.id, contribution?.id, { amount_cents: amount.cents(), contributed_on: input.value }); return 'Aporte salvo.'; },
    remove: contribution && { label: 'Apagar aporte', text: `Apagar o aporte de ${formatMoney(contribution.amount_cents)} de ${dateLabel(contribution.contributed_on)}?`,
      action: async () => { await deleteContribution(contribution.id); return 'Aporte apagado.'; } },
    onDone,
  });
}

// Compara o que falta guardar neste mês com a sobra de cada um.
function fitText(goal, plan, members, month) {
  const label = monthLabel(month);
  const alone = members.length === 1;
  if (plan.paid) return ['O aporte deste mês já foi feito.', `O próximo é em ${monthLabel(addMonths(currentMonth(), 1))}.`];
  if (!plan.dueNow) return ['Não precisa de novos aportes.', 'Com o rendimento, o que já está guardado deve chegar ao alvo.'];
  const missing = members.filter((m) => m.income === 0);
  if (missing.length) return ['Falta a renda do mês.', `Lance as receitas de ${label}${alone ? '' : ` de ${list(missing.map((m) => m.name))}`} para comparar o aporte com a sobra.`];
  const shares = splitPayment(plan.dueNow, goal.division, members.map((m) => m.income));
  const whose = alone ? 'sua sobra' : 'sobra dos dois';
  const lefts = alone ? formatMoney(members[0].left) : list(members.map((m) => `${m.name} ${formatMoney(m.left)}`));
  if (shares.every((share, i) => share <= members[i].left)) return [`Cabe na ${whose}.`, `Sobra de ${label}: ${lefts}.`];
  const possible = capacity(members.map((m) => m.left), goal.division, members.map((m) => m.income));
  const best = plan.best;
  const n = possible > 0 ? requiredMonths({ target: goal.target_cents, pv: plan.pv, pmt: possible, i: best.i, taxed: best.taxed }) : null;
  return [`Não cabe na ${whose}.`, `Sobra de ${label}: ${lefts}. ${n
    ? `Prazo realista: ${months(n)}, guardando ${formatMoney(possible)} por mês.`
    : 'Prazo realista: não dá para estimar com essa sobra. Reveja as despesas ou o alvo.'}`];
}

function steps(goal, plan, members, status) {
  const { best } = plan;
  const alone = members.length === 1;
  const shares = splitPayment(best.pmt, goal.division, members.map((m) => m.income));
  const paydays = members.filter((m) => m.payday);
  const when = !paydays.length ? 'assim que a renda do mês entrar, antes dos outros gastos'
    : alone ? `no dia ${paydays[0].payday}, quando entra o salário`
      : `no dia em que o salário entra (${list(paydays.map((m) => `${m.name} no dia ${m.payday}`))})`;
  const review = [addMonths(currentMonth(), REVIEW_EVERY_MONTHS), status.deadline].filter(Boolean).sort()[0];
  const why = {
    tesouro_selic: 'Entre as opções que permitem resgate a qualquer dia útil, é a de maior valor líquido.',
    cdb: 'Escolha um CDB com liquidez diária que pague pelo menos 100% do CDI.',
    poupanca: 'É isenta de imposto e, neste prazo, tem o maior valor líquido.',
    lci_lca: 'É isenta de imposto e tem o maior valor líquido neste prazo. Tem carência: confira se o vencimento é antes da data da meta e use uma opção com resgate diário nos últimos meses.',
    sem_rendimento: 'As taxas ainda não foram carregadas, então o cálculo está sem rendimento.',
  }[best.id];
  return h('ol', { class: 'steps' }, [
    alone || !best.pmt ? `Guarde ${formatMoney(best.pmt)} por mês, durante ${months(best.n)}.`
      : `Guardem ${formatMoney(best.pmt)} por mês, durante ${months(best.n)}: ${members.map((m, i) => `${m.name} guarda ${formatMoney(shares[i])}`).join(' e ')}.`,
    `Separe o dinheiro ${when}.`,
    best.id === 'sem_rendimento' ? why : `Aplique em ${best.name}. ${why}`,
    'Registre cada aporte aqui, para o plano se ajustar sozinho.',
    `Revise em ${monthLabel(review)}, ou antes, se a renda ou as taxas mudarem.`,
  ].map((text) => h('li', {}, text)));
}

function planPanel(goal, plan, members, status, month) {
  const { best } = plan;
  if (!best) {
    return h('section', { class: 'panel' }, h('h2', {}, 'Plano'), h('p', {}, `Com ${formatMoney(goal.monthly_cents)} por mês, a meta levaria mais de 100 anos. Aumente o valor mensal ou reduza o alvo.`));
  }
  const [title, text] = fitText(goal, plan, members, month);
  return h('section', { class: 'panel' },
    h('h2', {}, 'Plano'),
    h('p', { class: 'balance' }, goal.monthly_cents ? `Em ${months(best.n)}, com ${formatMoney(best.pmt)} por mês` : `${formatMoney(best.pmt)} por mês, por ${months(best.n)}`),
    status.thisMonth > 0 && plan.dueNow > 0 && h('p', {}, `Neste mês ainda faltam ${formatMoney(plan.dueNow)}.`),
    h('p', {}, h('strong', {}, title), ' ', text),
    steps(goal, plan, members, status));
}

function comparePanel(goal, plan, lci, ctx) {
  const input = h('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', value: decimal(lci) });
  const percent = () => Number(input.value.trim().replace('%', '').replace(',', '.'));
  const portion = field('LCI ou LCA: % do CDI', input, () => (percent() > 0 && percent() <= 200 ? null : 'Digite um percentual de 1 a 200.'));
  const form = h('form', { class: 'inline-form', novalidate: true, onsubmit: (event) => {
    event.preventDefault();
    if (!portion.validate()) return input.focus();
    try { localStorage.setItem(LCI_KEY, percent()); } catch { return ctx.notify('Este navegador bloqueou a gravação da preferência.'); }
    ctx.refresh();
  } }, portion.node, h('button', { type: 'submit', class: 'button button-quiet', 'data-key': 'recalcular' }, 'Recalcular'));
  return h('section', { class: 'panel' },
    h('h2', {}, 'Comparação'),
    h('p', {}, 'Todas chegam ao alvo já com o imposto descontado.'),
    h('ul', { class: 'compares' }, plan.rows.map((row) => h('li', { class: `compare${row.id === plan.best?.id ? ' compare-best' : ''}` },
      h('h3', {}, row.id === 'lci_lca' ? `${row.name}, ${decimal(lci)}% do CDI` : row.name),
      row.id === plan.best?.id && h('p', { class: 'badge' }, 'Usada no plano'),
      row.n === null ? h('p', {}, 'Levaria mais de 100 anos.') : h('dl', { class: 'pairs' }, [
        goal.monthly_cents ? ['Prazo', months(row.n)] : ['Aporte mensal', formatMoney(row.pmt)],
        ['Total aportado', formatMoney(row.deposited)], ['Rendimento bruto', formatMoney(row.gross)],
        ['Imposto', row.taxed ? formatMoney(row.tax) : 'Isento'], ['Valor líquido', formatMoney(row.net)],
      ].map(([label, value]) => h('div', {}, h('dt', {}, label), h('dd', {}, value))))))),
    form);
}

function premisesPanel(rates) {
  const known = Object.values(rates);
  const show = (name, series, unit) => rates[series] && `${name} ${decimal(rates[series].value, 4)}% ${unit}`;
  const oldest = known.map((r) => r.fetched_at).sort()[0];
  const example = known.some((r) => r.example); // só no modo demonstração
  const stale = !example && oldest && Date.now() - new Date(oldest) > STALE_RATE_DAYS * 86_400_000;
  return h('section', { class: 'panel' },
    h('h2', {}, 'Premissas'),
    stale && h('p', { class: 'notice' }, 'As taxas foram buscadas há mais de 3 dias. O plano usa o último valor salvo. A documentação técnica no GitHub explica como reativar a atualização na aba Actions do GitHub.'),
    known.length ? h('p', {}, `${example ? 'Taxas de exemplo, de' : 'Taxas buscadas em'} ${dateLabel(todayIn(new Date(oldest)))}${example ? '' : ' no Banco Central'}: ${
      [show('Selic', SERIES.selic, 'ao ano'), show('CDI', SERIES.cdi, 'ao ano'), show('poupança', SERIES.savings, 'ao mês'), show('inflação (IPCA)', SERIES.ipca, 'em 12 meses')].filter(Boolean).join('; ')}.`)
      : h('p', {}, 'As taxas ainda não foram carregadas. O plano está sem rendimento.'),
    h('ul', { class: 'premises' }, [
      'As taxas de hoje valem até o fim do prazo. Na prática, elas mudam.',
      'Os aportes são feitos no fim de cada mês, e o que já está guardado conta como aplicado hoje.',
      'O Tesouro Selic usa a meta da Selic como aproximação, sem a taxa de custódia da bolsa.',
      'O imposto de renda incide só sobre o rendimento, de 22,5% a 15%, conforme a idade de cada aporte.',
      'O alvo não é corrigido pela inflação.',
    ].map((text) => h('li', {}, text))),
    h('p', {}, h('strong', {}, 'Simulação educativa: não é recomendação de investimento.')));
}

function contributionsPanel(goal, contributions, ctx, canAdd) {
  const mine = (c) => canAdd && c.user_id === ctx.me.profile.id;
  const row = (c) => {
    const who = ctx.both.find((p) => p.id === c.user_id);
    const content = [h('span', { class: 'entry-main' },
      h('span', { class: 'entry-title' }, dateLabel(c.contributed_on)),
      goal.couple_id && who && h('span', { class: 'entry-detail' }, h('span', { class: 'owner' }, h('span', { class: `dot dot-${who.color}`, 'aria-hidden': 'true' }), who.display_name))),
    h('span', { class: 'entry-value' }, formatMoney(c.amount_cents))];
    return h('li', {}, mine(c)
      ? h('button', { type: 'button', class: 'entry', 'data-key': `item-${c.id}`, onclick: () => ctx.openContribution(goal, c) }, content)
      : h('div', { class: 'entry' }, content));
  };
  return contributions.length > 0 && h('section', { class: 'entries' },
    h('p', { class: 'entries-total' }, h('span', {}, 'Aportes'), h('strong', {}, formatMoney(sum(contributions)))),
    h('ul', {}, contributions.map(row)));
}

export async function meta(ctx) {
  const { me, both, month, view } = ctx;
  const back = h('a', { class: 'link', href: href('metas', { month, view }) }, 'Voltar para metas');
  const { goal, contributions } = await loadGoal(ctx.id);
  if (!goal) return [h('h1', { tabindex: '-1' }, 'Meta não encontrada'), h('section', { class: 'panel' }, h('p', {}, 'Ela pode ter sido apagada.'), back)];

  const people = goal.couple_id ? both : both.filter((p) => p.id === goal.owner_id);
  const canEdit = Boolean(goal.couple_id) || goal.owner_id === me.profile.id;
  const status = goalStatus(goal, contributions);
  const content = [
    pageHead(goal.name, ctx),
    h('section', { class: 'highlight', 'aria-label': 'Andamento' },
      h('p', { class: 'highlight-label' }, `Guardado de ${formatMoney(goal.target_cents)}`),
      h('p', { class: 'highlight-value' }, formatMoney(status.saved)),
      progress(status, `Progresso de ${goal.name}`),
      h('p', { class: 'goal-detail' }, `${Math.floor(status.share * 100)}%. ${status.done ? 'Meta atingida.' : `Faltam ${formatMoney(status.left)}${status.remaining > 0 ? ` até ${monthLabel(status.deadline)}` : ''}.`}`),
      canEdit && h('div', { class: 'actions highlight-actions' },
        h('button', { type: 'button', class: 'button button-primary', 'data-key': 'aportar', onclick: () => ctx.openContribution(goal) }, 'Registrar aporte'),
        h('button', { type: 'button', class: 'button button-quiet', 'data-key': 'editar', onclick: () => ctx.openGoal(goal, contributions.length > 0) }, 'Editar meta'))),
  ];

  if (!status.done && status.remaining !== null && status.remaining <= 0) {
    content.push(h('section', { class: 'panel' }, h('h2', {}, 'O prazo terminou'),
      h('p', {}, `Era ${monthLabel(status.deadline)}, e ainda faltam ${formatMoney(status.left)}. Aumente o prazo da meta para receber um novo plano.`)));
  } else if (!status.done) {
    const [data, rates] = await Promise.all([loadMonth(people.map((p) => p.id), month), loadRates()]);
    const members = people.map((p) => {
      const incomes = data.incomes.filter((r) => r.user_id === p.id);
      const totals = monthSummary(month, { incomes, expenses: forPerson(data.expenses, p.id), investments: data.investments.filter((r) => r.user_id === p.id),
        withdrawals: data.withdrawals.filter((r) => r.user_id === p.id) });
      const payday = incomes.filter((r) => r.kind === 'salary').map((r) => Number(r.occurred_on.slice(8))).sort((a, b) => a - b)[0];
      return { name: p.display_name, income: totals.income, left: totals.left, payday };
    });
    const lci = lciPercent();
    const plan = buildPlan(goal, status, productsFrom(rates, lci));
    content.push(planPanel(goal, plan, members, status, month), comparePanel(goal, plan, lci, ctx), premisesPanel(rates));
  }
  return [...content, contributionsPanel(goal, contributions, ctx, canEdit), back].filter(Boolean);
}
