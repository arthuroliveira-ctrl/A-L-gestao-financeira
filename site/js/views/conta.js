import { h } from '../ui.js';
import { dayLabel, todayIn } from '../dates.js';
import { buildExport, EXPORTS } from '../export.js';
import { saveFile } from '../csv.js';
import { acceptInvite, createInvite, errorMessage, loadInvite } from '../data.js';

const person = (p) => [h('span', { class: `dot dot-${p.color}`, 'aria-hidden': 'true' }), p.display_name];

function coupleSection(invite, ctx) {
  const alert = h('p', { class: 'notice', role: 'alert', hidden: true });
  let busy = false;
  const attempt = async (action) => {
    if (busy) return;
    busy = true;
    alert.hidden = true;
    try { await action(); } catch (error) {
      console.error(error);
      alert.textContent = errorMessage(error);
      alert.hidden = false;
    }
    busy = false;
  };
  const button = (label, action, style = 'button-quiet') =>
    h('button', { type: 'button', class: `button ${style}`, 'data-key': 'convite', onclick: () => attempt(action) }, label);

  const code = h('input', { type: 'text', id: 'codigo-convite', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false' });
  const accept = h('form', { class: 'name-form', novalidate: true, onsubmit: (event) => {
    event.preventDefault();
    if (!code.value.trim()) return code.focus();
    attempt(async () => { await acceptInvite(code.value.trim()); await ctx.onLinked(); });
  } },
  h('div', { class: 'field' }, h('label', { for: 'codigo-convite' }, 'Código do convite'), code),
  h('button', { type: 'submit', class: 'button button-quiet' }, 'Aceitar convite'));

  return h('section', { class: 'panel' },
    h('h2', {}, 'Vínculo do casal'),
    h('p', {}, 'Um de vocês gera o convite e o outro digita o código. Depois disso, cada um vê todos os lançamentos do outro, sem poder alterar.'),
    alert,
    invite ? [
      h('p', {}, `Envie este código. Ele vale até ${dayLabel(todayIn(new Date(invite.expires_at)))}.`),
      h('p', { class: 'invite-code' }, invite.code),
      h('div', { class: 'actions' },
        button('Copiar código', async () => {
          try { await navigator.clipboard.writeText(invite.code); ctx.notify('Código copiado.'); } catch { ctx.notify('Não deu para copiar. Selecione o código e copie à mão.'); }
        }),
        button('Já aceitou? Verificar', () => ctx.onLinked())),
    ] : button('Gerar convite', async () => { await createInvite(); await ctx.refresh('Convite criado.'); }, 'button-primary'),
    h('h3', {}, 'Recebeu um código?'), accept);
}

function exportSection({ both, notify }) {
  let busy = false;
  const button = (name) => {
    const node = h('button', { type: 'button', class: 'button button-quiet', onclick: async () => {
      if (busy) return;
      busy = true;
      node.setAttribute('aria-busy', 'true');
      try {
        const { file, content, count } = await buildExport(name, both);
        if (count) await saveFile(file, content);
        notify(count ? `${name}: ${count === 1 ? '1 linha exportada' : `${count} linhas exportadas`}.` : `${name}: ainda não há nada para exportar.`);
      } catch (error) {
        console.error(error);
        notify('Não foi possível exportar. Verifique sua conexão e tente de novo.');
      }
      busy = false;
      node.removeAttribute('aria-busy');
    } }, name);
    return node;
  };
  return h('section', { class: 'panel' }, h('h2', {}, 'Exportar em CSV'),
    h('p', {}, `Baixe para abrir no Excel ou no Google Planilhas, ou para guardar uma cópia.${both.length > 1 ? ' Os arquivos trazem os lançamentos de vocês dois.' : ''}`),
    h('div', { class: 'exports' }, Object.keys(EXPORTS).map(button)));
}

export async function conta(ctx) {
  const { me, email, onSignOut } = ctx;
  const invite = me.partner ? null : await loadInvite(me.profile.id);
  return [
    h('h1', { tabindex: '-1' }, 'Conta'),
    h('section', { class: 'panel' },
      h('dl', { class: 'facts' },
        h('div', {}, h('dt', {}, 'Nome'), h('dd', {}, person(me.profile))),
        h('div', {}, h('dt', {}, 'E-mail'), h('dd', {}, email)),
        me.partner && h('div', {}, h('dt', {}, 'Vínculo com'), h('dd', {}, person(me.partner)))),
      h('button', { type: 'button', class: 'button button-quiet', onclick: onSignOut }, 'Sair')),
    !me.partner && coupleSection(invite, ctx),
    exportSection(ctx),
  ].filter(Boolean);
}
