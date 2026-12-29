// Peças dos formulários: campo com erro ao sair, caixa de seleção e diálogo com salvar e apagar.
import { h, icon } from '../ui.js';
import { moneyInput, parseMoney } from '../money.js';
import { errorMessage } from '../data.js';

let nextId = 0;

// Rótulo + controle + erro. O erro aparece ao sair do campo e some ao corrigir.
export function field(label, control, check, hint) {
  const id = `campo-${++nextId}`;
  const error = h('p', { class: 'field-error', id: `${id}-erro`, hidden: true });
  const help = hint && h('p', { class: 'hint', id: `${id}-dica` }, hint);
  control.id = id;
  control.setAttribute('aria-describedby', `${id}-erro${help ? ` ${id}-dica` : ''}`);
  const show = (message) => {
    error.textContent = message ?? '';
    error.hidden = !message;
    if (message) control.setAttribute('aria-invalid', 'true'); else control.removeAttribute('aria-invalid');
    return !message;
  };
  let touched = false; // sair de um campo intocado não acusa erro
  control.addEventListener('input', () => { touched = true; show(null); });
  control.addEventListener('blur', () => touched && show(check?.()));
  const node = h('div', { class: 'field' }, h('label', { for: id }, label), control, help, error);
  return { node, control, validate: () => show(check?.()) };
}

export function toggle(label, hint) {
  const input = h('input', { type: 'checkbox' });
  return { input, node: h('label', { class: 'check' }, input, h('span', {}, label, hint && h('small', {}, hint))) };
}

// Campo de dinheiro. `optional` aceita vazio; `zero` aceita R$ 0,00.
export function moneyField(label, { value, optional = false, zero = false, big = false, hint, message = 'Digite um valor maior que zero, como 25,90.' } = {}) {
  const input = h('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', placeholder: '0,00', class: big && 'amount', value: value == null ? null : moneyInput(value) });
  const cents = () => parseMoney(input.value, { zero });
  input.addEventListener('blur', () => { if (cents() !== null) input.value = moneyInput(cents()); });
  const made = field(label, input, () => ((optional && !input.value.trim()) || cents() !== null ? null : message), hint);
  return { ...made, cents: () => (input.value.trim() ? cents() : null) };
}

export function segmented(legend, name, options, selected, onchange) {
  return h('fieldset', { class: 'choice' }, h('legend', {}, legend),
    h('div', { class: 'segmented' }, options.map(([value, text]) => h('label', {},
      h('input', { type: 'radio', name, value, checked: value === selected, onchange: () => onchange(value) }), h('span', {}, text)))));
}

// Abre o formulário. `save` grava e devolve a mensagem de sucesso; `remove` é opcional.
export function openForm({ title, content, fields, saveLabel, save, remove, onDone }) {
  let busy = false;
  const alert = h('p', { class: 'notice', role: 'alert', hidden: true });
  async function submit(button, action) {
    if (busy) return;
    busy = true;
    alert.hidden = true;
    button.setAttribute('aria-busy', 'true');
    try {
      const message = await action();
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
  const saveButton = h('button', { type: 'submit', class: 'button button-primary' }, saveLabel);
  const actions = h('div', { class: 'actions' }, saveButton,
    remove && h('button', { type: 'button', class: 'button button-quiet', onclick: askRemove }, 'Apagar'));
  const form = h('form', { novalidate: true, onsubmit: (event) => {
    event.preventDefault();
    const invalid = fields.filter((f) => !f.node.hidden && !f.validate());
    if (invalid.length) return invalid[0].control.focus();
    submit(saveButton, save);
  } }, content, alert, actions);

  function askRemove() {
    alert.hidden = true;
    const back = h('button', { type: 'button', class: 'button button-quiet', onclick: () => { actions.before(alert); confirm.replaceWith(form); fields[0].control.focus(); } }, 'Voltar');
    const go = h('button', { type: 'button', class: 'button button-danger', onclick: () => submit(go, remove.action) }, remove.label);
    const confirm = h('div', { class: 'confirm' }, h('p', {}, remove.text), alert, h('div', { class: 'actions' }, go, back));
    form.replaceWith(confirm);
    back.focus();
  }

  const dialog = h('dialog', { class: 'sheet', 'aria-labelledby': 'form-titulo', onclose: () => dialog.remove() },
    h('div', { class: 'sheet-top' }, h('h2', { id: 'form-titulo' }, title),
      h('button', { type: 'button', class: 'icon-button', 'aria-label': 'Fechar', title: 'Fechar', onclick: () => dialog.close() }, icon('close'))),
    form);
  document.body.append(dialog);
  dialog.showModal();
  fields[0].control.focus();
}
