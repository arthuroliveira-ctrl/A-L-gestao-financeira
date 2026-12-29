// Fase 3 de ponta a ponta: Ana e Leo, cada um no seu navegador, no mesmo banco.
import { test, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { ANA, LEO, as, createDb, link } from './helpers/db.mjs';
import { noOverflow, open } from './helpers/browser.mjs';
import { monthOf, todayIn } from '../site/js/dates.js';

const month = monthOf(todayIn());
const LEO_USER = { id: LEO, email: 'leo@exemplo.com', aud: 'authenticated', role: 'authenticated' };
let db;
before(async () => { db = await createDb(); });
beforeEach(() => db.exec(`update public.expenses set settlement_id = null; delete from public.expenses; delete from public.incomes;
  delete from public.investments; delete from public.recurrences; delete from public.profiles; delete from public.couples;`));

const enter = async (hash = '', options = {}) => {
  const page = await open({ session: true, db, query: hash, ...options });
  await page.getByRole('heading', { level: 1 }).waitFor();
  return page;
};
const asLeo = { user: LEO_USER };
const has = (page, value) => page.waitForFunction((v) => document.querySelector('main').innerText.replace(/\s+/g, ' ').includes(v), value);
const category = async (owner, name) => (await as(db, owner, 'select id from public.categories where owner_id = $1 and name = $2', [owner, name]))[0].id;
const spend = async (owner, name, cents, description, partnerShare = null) => as(db, owner,
  `insert into public.expenses (user_id, category_id, amount_cents, description, occurred_on, split, partner_share_cents) values ($1, $2, $3, $4, $5, $6, $7)`,
  [owner, await category(owner, name), cents, description, `${month}-01`, partnerShare !== null, partnerShare ?? 0]);
const earn = (owner, cents) => as(db, owner,
  `insert into public.incomes (user_id, kind, amount_cents, description, occurred_on) values ($1, 'salary', $2, 'Salário', $3)`, [owner, cents, `${month}-01`]);

test('sem vínculo não há seletor nem divisão', async () => {
  const page = await enter('#/despesas?visao=nos');
  await has(page, 'Nenhuma despesa');
  assert.equal(await page.getByRole('link', { name: 'Nós' }).count(), 0);
  await page.getByRole('button', { name: 'Lançar', exact: true }).click();
  assert.equal(await page.getByRole('dialog').getByLabel('Dividir com').count(), 0);
});

test('um convida, o outro aceita e os dois passam a se ver', async () => {
  const ana = await enter('#/conta');
  await ana.getByRole('button', { name: 'Gerar convite' }).click();
  const code = (await ana.locator('.invite-code').innerText()).trim();
  const leo = await enter('#/conta', asLeo);
  const field = leo.getByLabel('Código do convite');
  await field.fill('ERRADO');
  await leo.getByRole('button', { name: 'Aceitar convite' }).click();
  await leo.getByText('Convite inválido ou vencido').waitFor();
  await field.fill(` ${code.toLowerCase()} `);
  await leo.getByRole('button', { name: 'Aceitar convite' }).click();
  await leo.getByRole('link', { name: 'Ana' }).waitFor();
  await ana.getByRole('button', { name: 'Já aceitou? Verificar' }).click();
  await ana.getByRole('link', { name: 'Leo' }).waitFor();
  await ana.getByRole('link', { name: 'Nós' }).waitFor();
  assert.deepEqual([...ana.errors, ...leo.errors], []);
});

test('parceiro é só leitura; Nós soma os dois sem contar nada duas vezes', async () => {
  await link(db);
  await earn(ANA, 400000);
  await earn(LEO, 300000);
  await spend(ANA, 'Moradia', 140000, 'Aluguel', 70000);
  await spend(LEO, 'Lazer', 5000, 'Cinema');
  const page = await enter();
  await has(page, 'R$ 3.300,00'); // 4.000 - 700
  await page.getByRole('link', { name: 'Leo' }).click();
  await has(page, 'R$ 2.250,00'); // 3.000 - 700 - 50
  await page.getByRole('link', { name: 'Despesas' }).click();
  await has(page, 'Total R$ 750,00');
  assert.equal(await page.getByRole('main').getByRole('button').count(), 0);
  await page.getByRole('link', { name: 'Nós' }).click();
  await has(page, 'Total R$ 1.450,00');
  await page.getByRole('link', { name: 'Painel' }).click();
  await has(page, 'R$ 5.550,00');
  const bar = page.getByRole('button', { name: /Moradia/ });
  assert.match((await bar.getAttribute('aria-label')).replace(/\s+/g, ' '), /R\$ 1\.400,00.*Ana R\$ 700,00.*Leo R\$ 700,00/);
  await bar.focus();
  assert.ok(await bar.locator('.tip').isVisible());
  const widths = await bar.locator('.bar > span').evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().width)));
  assert.ok(Math.abs(widths[0] - widths[1]) <= 1 && widths[0] > 20, String(widths));
  assert.ok(await noOverflow(page));
  assert.deepEqual(page.errors, []);
});

test('divide meio a meio por padrão e aceita outros valores que fecham o total', async () => {
  await link(db);
  const page = await enter('#/despesas');
  const launch = async (value, share) => {
    await page.getByRole('button', { name: 'Lançar', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Valor').fill(value);
    await dialog.locator('option', { hasText: 'Lazer' }).waitFor({ state: 'attached' });
    await dialog.getByLabel('Categoria').selectOption({ label: 'Lazer' });
    await dialog.getByLabel('Dividir com Leo').check();
    if (share) await dialog.getByLabel('Parte de Leo').fill(share);
    return dialog;
  };
  let dialog = await launch('100,01');
  assert.equal(await dialog.getByLabel('Parte de Leo').inputValue(), '50,00');
  await dialog.getByText('Sua parte: R$ 50,01').waitFor();
  await dialog.getByRole('button', { name: 'Salvar despesa' }).click();
  await dialog.waitFor({ state: 'detached' });
  await has(page, 'Total R$ 50,01');
  dialog = await launch('30', '45');
  await dialog.getByRole('button', { name: 'Salvar despesa' }).click();
  await dialog.getByText('no máximo R$ 30,00').waitFor();
  await dialog.getByLabel('Parte de Leo').fill('10');
  await dialog.getByRole('button', { name: 'Salvar despesa' }).click();
  await dialog.waitFor({ state: 'detached' });
  const saved = await as(db, ANA, 'select amount_cents, partner_share_cents from public.expenses order by amount_cents');
  assert.deepEqual(saved, [{ amount_cents: 3000, partner_share_cents: 1000 }, { amount_cents: 10001, partner_share_cents: 5000 }]);
});

test('editar despesa dividida parte do valor total, não da minha parte', async () => {
  await link(db);
  await spend(ANA, 'Lazer', 10000, 'Show', 3000);
  const page = await enter('#/despesas');
  await has(page, 'Total R$ 70,00');
  await page.getByRole('button', { name: /Show/ }).click();
  const dialog = page.getByRole('dialog');
  assert.equal(await dialog.getByLabel('Valor').inputValue(), '100,00');
  assert.equal(await dialog.getByLabel('Parte de Leo').inputValue(), '30,00');
  await dialog.getByLabel('Descrição (opcional)').fill('Show novo');
  await dialog.getByRole('button', { name: 'Salvar despesa' }).click();
  await dialog.waitFor({ state: 'detached' });
  const [row] = await as(db, ANA, 'select amount_cents, partner_share_cents, description from public.expenses');
  assert.deepEqual(row, { amount_cents: 10000, partner_share_cents: 3000, description: 'Show novo' });
});

test('acerto: quem deve só vê; quem recebe marca e pode desfazer', async () => {
  await link(db);
  await spend(ANA, 'Lazer', 10000, 'Show', 5000);
  await spend(LEO, 'Alimentação', 4000, 'Pizza', 2000);
  const leo = await enter('', asLeo);
  await has(leo, 'Você deve R$ 30,00 a Ana');
  assert.equal(await leo.getByRole('button', { name: 'Marcar como acertado' }).count(), 0);
  const ana = await enter();
  await has(ana, 'Leo deve R$ 30,00 a você');
  await ana.getByRole('button', { name: 'Marcar como acertado' }).click();
  await ana.getByRole('dialog').getByRole('button', { name: 'Confirmar que recebi' }).click();
  await has(ana, 'Vocês estão quites');
  await has(ana, 'Sobra do mês -R$ 70,00'); // o acerto não vira receita nem despesa
  await ana.getByRole('link', { name: 'Despesas' }).click();
  await ana.getByRole('button', { name: /Show/ }).click();
  assert.ok(await ana.getByRole('dialog').getByLabel('Valor').isDisabled());
  assert.equal(await ana.getByRole('dialog').getByRole('button', { name: 'Apagar' }).count(), 0);
  await ana.keyboard.press('Escape');
  await ana.getByRole('link', { name: 'Painel' }).click();
  await ana.getByRole('button', { name: 'Desfazer' }).click();
  await ana.getByRole('dialog').getByRole('button', { name: 'Desfazer acerto' }).click();
  await has(ana, 'Leo deve R$ 30,00 a você');
});

test('se o saldo mudou no meio do caminho, o acerto não quita o valor errado', async () => {
  await link(db);
  await spend(ANA, 'Lazer', 10000, 'Show', 5000);
  const page = await enter();
  await page.getByRole('button', { name: 'Marcar como acertado' }).click();
  await spend(LEO, 'Lazer', 1000, 'Pipoca', 500);
  await page.getByRole('dialog').getByRole('button', { name: 'Confirmar que recebi' }).click();
  await page.getByText('O saldo mudou').waitFor();
  assert.equal((await as(db, ANA, 'select id from public.settlements')).length, 0);
});
