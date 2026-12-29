// Fluxos da fase 2 de ponta a ponta: tela no Chrome, banco com o schema real.
import { test, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { ANA, as, createDb } from './helpers/db.mjs';
import { noOverflow, open } from './helpers/browser.mjs';
import { addMonths, defaultDate, monthLabel, monthOf, todayIn } from '../site/js/dates.js';

const today = todayIn();
const month = monthOf(today);
let db;
before(async () => { db = await createDb(); });
beforeEach(async () => {
  await db.exec('delete from public.expenses; delete from public.incomes; delete from public.investments; delete from public.recurrences; delete from public.profiles;');
  await as(db, ANA, 'select public.bootstrap()');
});

const enter = async (hash = '', options = {}) => {
  const page = await open({ session: true, db, query: hash, ...options });
  await page.getByRole('heading', { level: 1 }).waitFor();
  return page;
};
const rows = (table) => as(db, ANA, `select * from public.${table} order by occurred_on`);
const category = async (name) => (await as(db, ANA, 'select id from public.categories where name = $1', [name]))[0].id;
const addExpense = async (name, cents, date, description = 'Teste') => as(db, ANA,
  'insert into public.expenses (user_id, category_id, amount_cents, description, occurred_on) values ($1, $2, $3, $4, $5)',
  [ANA, await category(name), cents, description, date]);
const addIncome = (cents, date) => as(db, ANA,
  `insert into public.incomes (user_id, kind, amount_cents, description, occurred_on) values ($1, 'salary', $2, 'Salário', $3)`, [ANA, cents, date]);
const text = (s) => s.replace(/\s+/g, ' ');
const has = (page, value) => page.waitForFunction((v) => document.querySelector('main').innerText.replace(/\s+/g, ' ').includes(v), value);

test('lança uma despesa pelo botão + e ela aparece na lista e no painel', async () => {
  const page = await enter();
  await page.getByRole('button', { name: 'Lançar' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Valor').fill('1234,5');
  await dialog.getByLabel('Categoria').selectOption({ label: 'Alimentação' });
  await dialog.getByRole('button', { name: 'Salvar despesa' }).click();
  await dialog.waitFor({ state: 'detached' });
  await has(page, 'R$ 1.234,50');
  const [row] = await rows('expenses');
  assert.equal(row.amount_cents, 123450);
  assert.equal(row.description, 'Alimentação'); // sem descrição, usa a categoria
  await page.getByRole('link', { name: 'Despesas' }).click();
  await page.getByRole('button', { name: /Alimentação/ }).waitFor();
  assert.ok(await noOverflow(page));
  assert.deepEqual(page.errors, []);
});

test('formulário incompleto não envia e leva ao primeiro erro', async () => {
  const page = await enter('#/despesas');
  await page.getByRole('button', { name: 'Lançar', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Salvar despesa' }).click();
  await dialog.getByText('Digite um valor maior que zero').waitFor();
  await dialog.getByText('Escolha uma categoria').waitFor();
  assert.ok(await dialog.getByLabel('Valor').evaluate((el) => el === document.activeElement));
  await dialog.getByLabel('Valor').fill('5');
  assert.equal(await dialog.getByText('Digite um valor maior que zero').isVisible(), false);
  assert.equal((await rows('expenses')).length, 0);
});

test('sem conexão, o lançamento não se perde e dá para salvar de novo', async () => {
  const page = await enter('#/despesas');
  await page.getByRole('button', { name: 'Lançar', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Valor').fill('20');
  await dialog.getByLabel('Categoria').selectOption({ label: 'Lazer' });
  page.offline = true;
  await dialog.getByRole('button', { name: 'Salvar despesa' }).click();
  await dialog.getByRole('alert').filter({ hasText: 'conexão' }).waitFor();
  page.offline = false;
  await dialog.getByRole('button', { name: 'Salvar despesa' }).click();
  await dialog.waitFor({ state: 'detached' });
  assert.equal((await rows('expenses')).length, 1);
});

test('salário que repete lança cada mês uma vez, sem duplicar ao reabrir', async () => {
  const start = addMonths(month, -2);
  const page = await enter(`#/receitas?mes=${start}`);
  await page.getByRole('button', { name: 'Lançar', exact: true }).click();
  const dialog = page.getByRole('dialog');
  assert.ok(await dialog.getByRole('radio', { name: 'Receita' }).isChecked());
  assert.equal(await dialog.getByLabel('Data').inputValue(), defaultDate(start, today));
  await dialog.getByLabel('Valor').fill('3000');
  await dialog.getByLabel('Repete todo mês').check();
  await dialog.getByText('Cria 3 lançamentos agora').waitFor();
  await dialog.getByRole('button', { name: 'Salvar receita' }).click();
  await dialog.waitFor({ state: 'detached' });
  await has(page, 'R$ 3.000,00');
  await page.reload();
  await has(page, 'R$ 3.000,00');
  const saved = await rows('incomes');
  assert.equal(saved.length, 3);
  assert.deepEqual([...new Set(saved.map((r) => r.kind))], ['salary']);
});

test('editar um mês não muda os outros; só os próximos, se eu pedir', async () => {
  await as(db, ANA, `insert into public.recurrences (user_id, kind, category_id, amount_cents, description, day, start_month)
    values ($1, 'expense', $2, 100000, 'Aluguel', 31, $3)`, [ANA, await category('Moradia'), `${addMonths(month, -1)}-01`]);
  const page = await enter('#/despesas');
  const edit = async (value, next) => {
    await page.getByRole('button', { name: /Aluguel/ }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Valor').fill(value);
    if (next) await dialog.getByLabel('Usar também nos próximos meses').check();
    await dialog.getByRole('button', { name: 'Salvar despesa' }).click();
    await dialog.waitFor({ state: 'detached' });
  };
  const rule = async () => (await as(db, ANA, 'select amount_cents, day from public.recurrences'))[0];
  await edit('1100');
  assert.deepEqual((await rows('expenses')).map((r) => r.amount_cents), [100000, 110000]);
  assert.deepEqual(await rule(), { amount_cents: 100000, day: 31 });
  await edit('1200', true);
  assert.deepEqual((await rows('expenses')).map((r) => r.amount_cents), [100000, 120000]);
  assert.deepEqual(await rule(), { amount_cents: 120000, day: 31 }); // o dia 31 não encolhe em mês curto
});

test('apaga com confirmação e pode parar de repetir', async () => {
  await as(db, ANA, `insert into public.recurrences (user_id, kind, category_id, amount_cents, description, day, start_month)
    values ($1, 'expense', $2, 4000, 'Streaming', 1, $3)`, [ANA, await category('Lazer'), `${addMonths(month, -1)}-01`]);
  const page = await enter('#/despesas');
  await page.getByRole('button', { name: /Streaming/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Apagar' }).click();
  await dialog.getByText('Apagar “Streaming”').waitFor();
  assert.equal((await rows('expenses')).length, 2);
  await dialog.getByRole('button', { name: 'Apagar e parar de repetir' }).click();
  await dialog.waitFor({ state: 'detached' });
  await page.getByText(`Nenhuma despesa em ${monthLabel(month)}`).waitFor();
  assert.equal((await rows('expenses')).length, 1); // o mês passado continua
  const [rule] = await as(db, ANA, 'select end_month::text from public.recurrences');
  assert.equal(rule.end_month, `${month}-01`);
});

test('filtra despesas por mês e categoria e soma só o que aparece', async () => {
  await addExpense('Lazer', 5000, `${month}-01`, 'Cinema');
  await addExpense('Moradia', 90000, `${month}-02`, 'Aluguel');
  await addExpense('Lazer', 700, `${addMonths(month, -1)}-15`, 'Sorvete');
  const page = await enter('#/despesas');
  await has(page, 'R$ 950,00');
  await page.getByLabel('Categoria').selectOption({ label: 'Lazer' });
  await page.getByRole('button', { name: /Aluguel/ }).waitFor({ state: 'detached' });
  await has(page, 'Total R$ 50,00');
  await page.getByRole('link', { name: 'Mês anterior' }).click();
  await page.getByRole('button', { name: /Sorvete/ }).waitFor();
  await has(page, 'Total R$ 7,00');
  assert.ok(await page.getByRole('link', { name: 'Mês anterior' }).evaluate((el) => el === document.activeElement));
});

test('painel mostra a sobra, as categorias e a evolução, sem quebrar em 360 px', async () => {
  await addIncome(1234567, `${month}-01`);
  await addExpense('Moradia', 140000, `${month}-01`);
  await addExpense('Lazer', 60000, `${month}-01`);
  await addExpense('Contas fixas', 1, `${addMonths(month, -1)}-01`);
  await as(db, ANA, `insert into public.investments (user_id, type, amount_cents, invested_on) values ($1, 'cdb', 34567, $2)`, [ANA, `${month}-01`]);
  const page = await enter();
  await has(page, 'R$ 10.000,00');
  const main = text(await page.getByRole('main').innerText());
  for (const part of ['R$ 12.345,67', 'R$ 2.000,00', 'R$ 345,67', 'Moradia', '70%', 'Lazer', '30%']) assert.ok(main.includes(part), part);
  const widths = await page.locator('.figures > div').evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().width)));
  assert.equal(new Set(widths).size, 1);
  assert.ok(await page.locator('.figures dd').evaluateAll((els) => els.every((el) => el.scrollWidth <= el.clientWidth && el.getClientRects().length === 1)));
  await page.waitForFunction(() => document.querySelectorAll('canvas[data-ready]').length === 2);
  assert.ok(await page.locator('.panel').evaluateAll((panels) => panels.every((p) => // nada passa da margem interna do cartão
    [...p.querySelectorAll('*')].every((el) => el.getBoundingClientRect().right <= p.getBoundingClientRect().right - 20))));
  assert.ok(await noOverflow(page));
  assert.deepEqual(page.errors, []);
});

test('mais de mil lançamentos entram todos na soma', async () => {
  await as(db, ANA, `insert into public.expenses (user_id, category_id, amount_cents, description, occurred_on)
    select $1, $2, 100, 'x', $3 from generate_series(1, 1203)`, [ANA, await category('Outros'), `${month}-01`]);
  const page = await enter();
  await has(page, 'R$ 1.203,00');
});

test('cria, renomeia, arquiva e restaura categoria', async () => {
  const page = await enter('#/categorias');
  await page.getByLabel('Nova categoria').fill('Pets');
  await page.getByRole('button', { name: 'Criar categoria' }).click();
  await page.getByRole('button', { name: 'Renomear Pets' }).click();
  await page.getByLabel('Novo nome para Pets').fill('Lazer');
  await page.getByRole('button', { name: 'Salvar nome' }).click();
  await page.getByText('Já existe uma categoria com esse nome').waitFor();
  await page.getByLabel('Novo nome para Pets').fill('Gatos');
  await page.getByRole('button', { name: 'Salvar nome' }).click();
  await page.getByRole('button', { name: 'Arquivar Gatos' }).click();
  await page.getByRole('button', { name: 'Restaurar Gatos' }).waitFor();
  await page.getByRole('button', { name: 'Lançar', exact: true }).click();
  const select = page.getByRole('dialog').getByLabel('Categoria');
  await select.locator('option', { hasText: 'Moradia' }).waitFor({ state: 'attached' }); // a lista chega depois do formulário
  const options = await select.innerText();
  assert.ok(options.includes('Moradia') && !options.includes('Gatos'));
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Restaurar Gatos' }).click();
  await page.getByRole('button', { name: 'Arquivar Gatos' }).waitFor();
});

test('falha ao buscar mostra nova tentativa sem sair do app', async () => {
  const page = await enter('#/conta');
  page.offline = true;
  await page.getByRole('link', { name: 'Despesas' }).click();
  const retry = page.getByRole('button', { name: 'Tentar de novo' });
  await retry.waitFor();
  page.offline = false;
  await retry.click();
  await page.getByText('Nenhuma despesa').waitFor();
});
