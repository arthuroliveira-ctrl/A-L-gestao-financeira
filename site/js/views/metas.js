import { h } from '../ui.js';
import { formatMoney } from '../money.js';
import { monthLabel } from '../dates.js';
import { goalStatus, goalsOf } from '../goals.js';
import { deleteGoal, loadGoals, saveGoal } from '../data.js';
import { href } from '../router.js';
import { pageHead } from './parts.js';
import { field, moneyField, openForm, segmented, toggle } from './form.js';

export const months = (n) => (n === 1 ? '1 mês' : `${n} meses`);

export function progress(status, label) {
  const percent = Math.floor(status.share * 100);
  const fill = h('span');
  fill.style.width = `${status.share * 100}%`;
  return h('div', { class: 'progress', role: 'progressbar', 'aria-label': label, 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': percent }, fill);
}

export function goalCard(goal, contributions, { month, view }) {
  const status = goalStatus(goal, contributions.filter((c) => c.goal_id === goal.id));
  const when = status.done ? 'Meta atingida' : !goal.term_months ? `${formatMoney(goal.monthly_cents)} por mês`
    : status.remaining > 0 ? `até ${monthLabel(status.deadline)}` : 'prazo vencido';
  return h('li', {}, h('a', { class: 'goal', href: href('meta', { month, view, id: goal.id }) },
    h('span', { class: 'goal-top' }, h('strong', {}, goal.name), h('span', {}, `${Math.floor(status.share * 100)}%`)),
    progress(status, `Progresso de ${goal.name}`),
    h('span', { class: 'goal-detail' }, `${formatMoney(status.saved)} de ${formatMoney(goal.target_cents)}, ${goal.couple_id ? 'do casal, ' : ''}${when}`)));
}

export async function metas(ctx) {
  const { goals, contributions } = await loadGoals();
  const all = goalsOf(goals, ctx);
  const active = all.filter((g) => !g.archived);
  const archived = all.filter((g) => g.archived);
  const cards = (list) => h('ul', { class: 'goals' }, list.map((g) => goalCard(g, contributions, ctx)));
  return [
    pageHead('Metas', ctx),
    active.length ? h('section', { class: 'entries' }, cards(active)) : h('section', { class: 'panel' },
      h('p', {}, ctx.view === 'nos' ? 'Nenhuma meta do casal ainda.' : 'Nenhuma meta ainda.'),
      ctx.view !== 'parceiro' && h('button', { type: 'button', class: 'button button-quiet', 'data-key': 'vazio', onclick: () => ctx.openGoal() }, 'Criar a primeira meta')),
    archived.length > 0 && h('section', { class: 'entries' }, h('h2', {}, 'Arquivadas'), cards(archived)),
  ].filter(Boolean);
}

export function openGoalDialog({ me, view, month, goal, hasContributions, onDone }) {
  let couple = goal ? Boolean(goal.couple_id) : view === 'nos';
  let mode = goal?.monthly_cents ? 'monthly' : 'term';
  let division = goal?.division ?? 'equal';

  const nameInput = h('input', { type: 'text', maxlength: 80, autocomplete: 'off', value: goal?.name });
  const name = field('Nome', nameInput, () => (nameInput.value.trim() ? null : 'Dê um nome para a meta.'));
  const target = moneyField('Quanto quer juntar', { value: goal?.target_cents });
  const initial = moneyField('Quanto já tem guardado (opcional)', { value: goal?.initial_cents || null, optional: true, zero: true });
  const termInput = h('input', { type: 'text', inputmode: 'numeric', autocomplete: 'off', placeholder: '12', value: goal?.term_months });
  const termValue = () => (/^\d{1,3}$/.test(termInput.value.trim()) ? Number(termInput.value) : 0);
  const term = field('Prazo em meses', termInput, () => (termValue() >= 1 && termValue() <= 600 ? null : 'Digite o prazo em meses, de 1 a 600.'),
    goal && `Contado desde ${monthLabel(goal.start_on.slice(0, 7))}.`);
  const monthly = moneyField('Quanto dá para guardar por mês', { value: goal?.monthly_cents });
  const archive = goal && toggle('Arquivar esta meta', 'Ela sai do painel, mas o histórico continua.');
  if (goal?.archived) archive.input.checked = true;

  const whose = !goal && me.partner && segmented('De quem é', 'dono', [['eu', 'Só minha'], ['casal', 'Do casal']], couple ? 'casal' : 'eu', (v) => { couple = v === 'casal'; paint(); });
  const split = segmented('Como dividir', 'divisao', [['equal', 'Metade cada um'], ['income', 'Proporcional à renda']], division, (v) => { division = v; });
  const how = segmented('Como planejar', 'modo', [['term', 'Tenho um prazo'], ['monthly', 'Sei o valor mensal']], mode, (v) => { mode = v; paint(); });
  function paint() {
    split.hidden = !couple;
    term.node.hidden = mode !== 'term';
    monthly.node.hidden = mode !== 'monthly';
  }
  paint();

  openForm({
    title: goal ? 'Editar meta' : 'Nova meta',
    fields: [name, target, initial, term, monthly],
    content: [whose, name.node, target.node, initial.node, how, term.node, monthly.node, split, archive?.node].filter(Boolean),
    saveLabel: goal ? 'Salvar meta' : 'Criar meta',
    save: async () => {
      const values = {
        name: nameInput.value.trim(), target_cents: target.cents(), initial_cents: initial.cents() ?? 0, division,
        term_months: mode === 'term' ? termValue() : null, monthly_cents: mode === 'monthly' ? monthly.cents() : null,
        ...(goal ? { archived: archive.input.checked } : { owner_id: me.profile.id, couple_id: couple ? me.couple_id : null }),
      };
      const id = await saveGoal(goal?.id, values);
      if (!goal) location.hash = href('meta', { month, view, id });
      return goal ? 'Meta salva.' : 'Meta criada.';
    },
    remove: goal?.owner_id === me.profile.id && !hasContributions && {
      label: 'Apagar meta', text: `Apagar a meta “${goal.name}”? Não dá para desfazer.`,
      action: async () => { await deleteGoal(goal.id); location.hash = href('metas', { month, view }); return 'Meta apagada.'; },
    },
    onDone,
  });
}
