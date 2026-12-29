// Formulário único de lançamento: cria e edita receitas e despesas.
import { h, icon } from '../ui.js';
import { parseMoney, moneyInput } from '../money.js';
import { currentMonth, defaultDate, monthLabel, monthOf, monthsBetween } from '../dates.js';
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

export async function openEntryDialog({ userId, month, type: initialType, entry, onDone }) {
  let type = initialType;
  let busy = false;
  const repeating = isRepeating(entry);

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
      ...(type === 'expense' ? { category_id: category.value } : { kind: kind.value }),
    };
    const where = monthOf(date.value) === month ? '' : ` em ${monthLabel(monthOf(date.value))}`;
    submit(save, () => (entry
      ? updateEntry(type, entry, values, repeating && next.input.checked)
      : createEntry(type, userId, values, repeat.input.checked)), `${type === 'expense' ? 'Despesa' : 'Receita'} salva${where}.`);
  }

  const form = h('form', { novalidate: true, onsubmit: onSubmit },
    !entry && types, fields.amount.node, fields.category.node, fields.kind.node, fields.date.node, fields.description.node,
    !entry && repeat.node, repeating && next.node, alert,
    h('div', { class: 'actions' }, save, entry && h('button', { type: 'button', class: 'button button-quiet', onclick: askDelete }, 'Apagar')));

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
  amount.focus();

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
