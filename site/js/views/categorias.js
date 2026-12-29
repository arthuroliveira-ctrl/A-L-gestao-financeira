import { h } from '../ui.js';
import { createCategory, errorMessage, loadCategories, updateCategory } from '../data.js';
import { href } from '../router.js';

// Campo de nome com botão, usado para criar e para renomear.
function nameForm({ label, value = '', button, action, onCancel }) {
  const id = `nome-${label}`.replace(/\W+/g, '-');
  const error = h('p', { class: 'field-error', id: `${id}-erro`, role: 'alert', hidden: true });
  const show = (text) => { error.textContent = text ?? ''; error.hidden = !text; };
  const input = h('input', { type: 'text', id, value, maxlength: 40, autocomplete: 'off', 'aria-describedby': `${id}-erro`, oninput: () => show(null) });
  let busy = false;
  const form = h('form', { class: 'name-form', novalidate: true, onsubmit: async (event) => {
    event.preventDefault();
    const name = input.value.trim();
    if (!name) { show('Digite um nome.'); return input.focus(); }
    if (busy) return;
    busy = true;
    try { await action(name); } catch (e) { console.error(e); show(errorMessage(e)); input.focus(); }
    busy = false;
  } },
  h('div', { class: 'field' }, h('label', { for: id }, label), input, error),
  h('div', { class: 'actions' }, h('button', { type: 'submit', class: 'button button-primary' }, button),
    onCancel && h('button', { type: 'button', class: 'button button-quiet', onclick: onCancel }, 'Cancelar')));
  return { form, input };
}

function item(category, ctx) {
  const act = (values, message) => updateCategory(category.id, values).then(() => ctx.refresh(message));
  const small = (text, key, onclick) => h('button', { type: 'button', class: 'button button-small', 'aria-label': `${text} ${category.name}`,
    'data-key': `${key}-${category.id}`, onclick }, text);
  const arquivar = (archived) => act({ archived }, archived ? 'Categoria arquivada. Os lançamentos antigos continuam nela.' : 'Categoria restaurada.')
    .catch((error) => { console.error(error); ctx.notify(errorMessage(error)); });
  const view = h('li', { class: 'category' }, h('span', {}, category.name), h('div', { class: 'category-actions' },
    category.archived ? small('Restaurar', 'arquivo', () => arquivar(false)) : [
      small('Renomear', 'renomear', () => {
        const { form, input } = nameForm({ label: `Novo nome para ${category.name}`, value: category.name, button: 'Salvar nome',
          action: (name) => act({ name }, 'Categoria renomeada.'), onCancel: () => { edit.replaceWith(view); view.querySelector('button').focus(); } });
        const edit = h('li', { class: 'category' }, form);
        view.replaceWith(edit);
        input.select();
      }),
      small('Arquivar', 'arquivo', () => arquivar(true))]));
  return view;
}

export async function categorias(ctx) {
  const all = await loadCategories(ctx.me.profile.id);
  const archived = all.filter((c) => c.archived);
  const { form } = nameForm({ label: 'Nova categoria', button: 'Criar categoria',
    action: async (name) => { await createCategory(ctx.me.profile.id, name); await ctx.refresh('Categoria criada.'); } });
  return [
    h('div', { class: 'page-head' }, h('h1', { tabindex: '-1' }, 'Categorias'),
      h('a', { class: 'link', href: href('despesas', { month: ctx.month }) }, 'Voltar para despesas')),
    h('section', { class: 'panel' }, form),
    h('section', { class: 'entries' }, h('ul', {}, all.filter((c) => !c.archived).map((c) => item(c, ctx)))),
    archived.length > 0 && h('section', { class: 'entries' }, h('h2', {}, 'Arquivadas'),
      h('p', { class: 'hint' }, 'Não aparecem em novos lançamentos.'), h('ul', {}, archived.map((c) => item(c, ctx)))),
  ].filter(Boolean);
}
