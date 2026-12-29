// Formulário único de lançamento: cria e edita receitas e despesas.
import { h, icon } from '../ui.js';
import { formatMoney, parseMoney, moneyInput } from '../money.js';
import { currentMonth, defaultDate, monthLabel, monthOf, monthsBetween } from '../dates.js';
import { half } from '../summary.js';
import { createEntry, deleteEntry, errorMessage, isRepeating, loadCategories, stopRepeating, updateEntry } from '../data.js';

const KINDS = { salary: 'Salário', other: 'Outra receita' };
const NOUN = { expense: 'despesa', income: 'receita' };
let nextId = 0;

// Rótulo + controle + erro. O erro aparece ao sair do campo e some ao corrigir.
function field(label, control, check, hint) {
  const id = `campo-${++nextId}`;
  const error = h('p', { class: 'field-error', id: `${id}-erro`, hidden: true });
  control.id = id;
  control.setAttribute('aria-describedby', `${id}-erro`);
  const show = (message) => {
    error.textContent = message ?? '';
    error.hidden = !message;
    if (message) control.setAttribute('aria-invalid', 'true'); else control.removeAttribute('aria-invalid');
    return !message;
  };
  let touched = false; // sair de um campo intocado não acusa erro
  control.addEventListener('input', () => { touched = true; show(null); });
  control.addEventListener('blur', () => touched && show(check?.()));
  const node = h('div', { class: 'field' }, h('label', { for: id }, label), control, hint, error);
  return { node, control, validate: () => show(check?.()) };
}

const toggle = (label, hint) => {
  const input = h('input', { type: 'checkbox' });
  return { input, node: h('label', { class: 'check' }, input, h('span', {}, label, hint && h('small', {}, hint))) };
};

export async function openEntryDialog({ userId, partner, month, type: initialType, entry, onDone }) {
  let type = initialType;
  let busy = false;
  const repeating = isRepeating(entry);
  const settled = Boolean(entry?.settlement_id); // o banco não deixa mudar valores já acertados

  const amount = h('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', placeholder: '0,00', class: 'amount', value: entry && moneyInput(entry.amount_cents) });
  const category = h('select', {}, h('option', { value: '' }, 'Carregando…'));
  const kind = h('select', {}, Object.entries(KINDS).map(([value, text]) => h('option', { value, selected: entry?.kind === value }, text)));
  const date = h('input', { type: 'date', min: '2000-01-01', max: '2099-12-31', value: entry?.occurred_on ?? defaultDate(month) });
  const description = h('input', { type: 'text', maxlength: 120, autocomplete: 'off', value: entry?.description });

  const fields = {
    amount: field('Valor', amount, () => (parseMoney(amount.value) ? null : 'Digite um valor maior que zero, como 25,90.')),
    category: field('Categoria', category, () => (type !== 'expense' || category.value ? null : 'Escolha uma categoria.')),
    kind: field('Tipo de receita', kind),
    date: field('Data', date, () => (date.value && date.validity.valid ? null : 'Escolha uma data válida.')),
    description: field('Descrição (opcional)', description),
  };

  // Dividir: digita-se só a parte do parceiro; a minha é o resto, então a soma sempre fecha.
  const name = partner?.display_name;
  const split = toggle(`Dividir com ${name}`, 'Você paga e o app calcula o acerto.');
  split.input.checked = Boolean(entry?.split);
  const share = h('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', value: entry?.split && (moneyInput(entry.partner_share_cents)) });
  let custom = Boolean(entry?.split) && entry.partner_share_cents !== half(entry.amount_cents);
  const divides = () => Boolean(partner) && type === 'expense' && split.input.checked;
  const keepsZero = () => entry?.split && entry.partner_share_cents === 0 && share.value.trim() === moneyInput(0);
  const shareCents = () => (keepsZero() ? 0 : parseMoney(share.value));
  fields.share = field(`Parte de ${name}`, share, () => {
    const total = parseMoney(amount.value);
    if (!divides() || !total) return null; // sem total, o erro fica no campo Valor
    if (!custom) return null;
    if (shareCents() === null) return `Digite a parte de ${name}, como 25,90.`;
    return shareCents() > total ? `A parte de ${name} pode ser no máximo ${formatMoney(total)}.` : null;
  });
  const mine = h('span');
  const equal = h('button', { type: 'button', class: 'link', onclick: () => { custom = false; paintSplit(); } }, 'Dividir em partes iguais');
  const shareBox = h('div', { class: 'split-box' }, fields.share.node, h('p', { class: 'split-mine' }, mine, equal));
  function paintSplit() {
    const total = parseMoney(amount.value);
    shareBox.hidden = !divides();
    if (!custom) { share.value = total ? moneyInput(half(total)) : ''; fields.share.validate(); }
    const partnerPart = custom ? shareCents() : total && half(total);
    mine.textContent = total && partnerPart !== null && partnerPart <= total ? `Sua parte: ${formatMoney(total - partnerPart)}` : 'Sua parte é o que resta do total.';
    equal.hidden = !custom || settled;
  }
  split.input.addEventListener('change', paintSplit);
  amount.addEventListener('input', paintSplit);
  share.addEventListener('input', () => { custom = true; paintSplit(); });
  share.addEventListener('blur', () => { const cents = parseMoney(share.value); if (cents) share.value = moneyInput(cents); });
  if (settled) for (const control of [amount, share, split.input]) control.disabled = true;
  amount.addEventListener('blur', () => { const cents = parseMoney(amount.value); if (cents) amount.value = moneyInput(cents); });

  const repeatHint = h('small');
  const repeat = toggle('Repete todo mês');
  repeat.node.lastChild.append(repeatHint);
  const paintRepeat = () => {
    const from = date.value && monthOf(date.value);
    const count = from ? monthsBetween(from, currentMonth()) + 1 : 1;
    repeatHint.textContent = count > 1
      ? `Cria ${count} lançamentos agora, de ${monthLabel(from)} até este mês, e um novo a cada mês.`
      : 'Cria um lançamento novo a cada mês, no mesmo dia.';
  };
  date.addEventListener('input', paintRepeat);
  const next = toggle('Usar também nos próximos meses', 'Os meses já lançados não mudam.');

  const alert = h('p', { class: 'notice', role: 'alert', hidden: true });
  const title = h('h2', { id: 'lancamento-titulo' });
  const save = h('button', { type: 'submit', class: 'button button-primary' });
  const types = h('fieldset', { class: 'segmented' }, h('legend', { class: 'sr-only' }, 'O que lançar'),
    [['expense', 'Despesa'], ['income', 'Receita']].map(([value, text]) => h('label', {},
      h('input', { type: 'radio', name: 'tipo', value, checked: value === type, onchange: () => { type = value; paint(); } }), h('span', {}, text))));

  function paint() {
    title.textContent = entry ? `Editar ${NOUN[type]}` : 'Novo lançamento';
    save.textContent = `Salvar ${NOUN[type]}`;
    fields.category.node.hidden = type !== 'expense';
    fields.kind.node.hidden = type !== 'income';
    split.node.hidden = !partner || type !== 'expense';
    paintSplit();
  }

  // Executa uma gravação por vez; se falhar, o que foi digitado continua na tela.
  async function submit(button, action, message) {
    if (busy) return;
    busy = true;
    alert.hidden = true;
    button.setAttribute('aria-busy', 'true');
    try {
      await action();
      dialog.close();
      onDone(message);
    } catch (error) {
      console.error(error);
      alert.textContent = errorMessage(error);
      alert.hidden = false;
      alert.scrollIntoView({ block: 'nearest' });
    } finally {
      busy = false;
      button.removeAttribute('aria-busy');
    }
  }

  function onSubmit(event) {
    event.preventDefault();
    const invalid = Object.values(fields).filter((f) => !f.validate());
    if (invalid.length) return invalid[0].control.focus();
    const fallback = type === 'expense' ? category.selectedOptions[0].text : KINDS[kind.value];
    const values = {
      amount_cents: parseMoney(amount.value),
      occurred_on: date.value,
      description: description.value.trim() || fallback,
      ...(type === 'expense'
        ? { category_id: category.value, split: divides(), partner_share_cents: divides() ? (custom ? shareCents() : half(parseMoney(amount.value))) : 0 }
        : { kind: kind.value }),
    };
    const where = monthOf(date.value) === month ? '' : ` em ${monthLabel(monthOf(date.value))}`;
    submit(save, () => (entry
      ? updateEntry(type, entry, values, repeating && next.input.checked)
      : createEntry(type, userId, values, repeat.input.checked)), `${type === 'expense' ? 'Despesa' : 'Receita'} salva${where}.`);
  }

  const form = h('form', { novalidate: true, onsubmit: onSubmit },
    !entry && types, settled && h('p', { class: 'notice' }, 'Esta despesa já foi acertada. Para mudar o valor ou apagar, desfaça o acerto no painel.'),
    fields.amount.node, partner && split.node, partner && shareBox, fields.category.node, fields.kind.node, fields.date.node, fields.description.node,
    !entry && repeat.node, repeating && next.node, alert,
    h('div', { class: 'actions' }, save, entry && !settled && h('button', { type: 'button', class: 'button button-quiet', onclick: askDelete }, 'Apagar')));

  function askDelete() {
    alert.hidden = true;
    const act = (label, action, message) => {
      const button = h('button', { type: 'button', class: 'button button-danger', onclick: () => submit(button, action, message) }, label);
      return button;
    };
    const back = h('button', { type: 'button', class: 'button button-quiet', onclick: () => { form.querySelector('.actions').before(alert); confirm.replaceWith(form); amount.focus(); } }, 'Voltar');
    const confirm = h('div', { class: 'confirm' },
      h('p', {}, `Apagar “${entry.description}” de ${monthLabel(monthOf(entry.occurred_on))}? Não dá para desfazer.`),
      alert,
      h('div', { class: 'actions' },
        act(repeating ? 'Apagar só este mês' : 'Apagar lançamento', () => deleteEntry(type, entry), 'Lançamento apagado.'),
        repeating && act('Apagar e parar de repetir', async () => { await stopRepeating(entry); await deleteEntry(type, entry); }, 'Lançamento apagado. Ele não repete mais.'),
        back));
    form.replaceWith(confirm);
    back.focus();
  }

  const stop = repeating && h('button', { type: 'button', class: 'link', onclick: () =>
    submit(stop, () => stopRepeating(entry), 'Este lançamento não repete mais. Os meses já lançados continuam.') }, 'Parar de repetir');
  if (stop) next.node.after(stop);

  const dialog = h('dialog', { class: 'sheet', 'aria-labelledby': 'lancamento-titulo', onclose: () => dialog.remove() },
    h('div', { class: 'sheet-top' }, title,
      h('button', { type: 'button', class: 'icon-button', 'aria-label': 'Fechar', title: 'Fechar', onclick: () => dialog.close() }, icon('close'))),
    form);
  paint();
  paintRepeat();
  document.body.append(dialog);
  dialog.showModal();
  (settled ? description : amount).focus();

  try {
    const list = await loadCategories(userId);
    const usable = list.filter((c) => !c.archived || c.id === entry?.category_id);
    category.replaceChildren(h('option', { value: '' }, 'Escolha'),
      ...usable.map((c) => h('option', { value: c.id, selected: c.id === entry?.category_id }, c.name)));
  } catch (error) {
    console.error(error);
    category.replaceChildren(h('option', { value: '' }, 'Não carregou'));
    alert.textContent = 'Não foi possível carregar as categorias. Feche e tente de novo.';
    alert.hidden = false;
  }
}
