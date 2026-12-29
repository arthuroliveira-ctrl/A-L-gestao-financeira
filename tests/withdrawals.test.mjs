import { test, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { ANA, INTRUSO, LEO, as, createDb, link } from './helpers/db.mjs';
import { noOverflow, open } from './helpers/browser.mjs';
import { addMonths, monthOf, todayIn } from '../site/js/dates.js';
import { monthSummary, portfolio } from '../site/js/summary.js';

const today = todayIn();
const month = monthOf(today);
let db, cdb;
before(async () => { db = await createDb(); });
beforeEach(async () => {
  await db.exec('delete from public.investments; delete from public.incomes; delete from public.profiles; delete from public.couples;');
  await link(db);
  [{ id: cdb }] = await as(db, ANA, `insert into public.investments (user_id, type, institution, amount_cents, invested_on) values ($1, 'cdb', 'Banco Azul', 100000, $2) returning id`, [ANA, `${addMonths(month, -2)}-01`]);
});
const withdraw = (who, amount = 30000, date = today, remaining = 70000) =>
  as(db, who, 'select public.withdraw_investment($1, $2, $3, $4) as id', [cdb, amount, date, remaining]);
const state = async () => (await as(db, ANA, `select current_balance_cents as balance, (select count(*)::int from public.investment_withdrawals) as count from public.investments where id = $1`, [cdb]))[0];

test('resgate entra no mês como investimento a menos, e o rendimento conta o que já saiu', () => {
  const data = { incomes: [], expenses: [], investments: [{ amount_cents: 50000, invested_on: '2026-12-01' }], withdrawals: [{ amount_cents: 80000, withdrawn_on: '2026-12-20' }, { amount_cents: 9, withdrawn_on: '2026-11-20' }] };
  assert.deepEqual(monthSummary('2026-12', data), { income: 0, expense: 0, invested: -30000, withdrawn: 80000, left: 30000 });
  const sold = portfolio([{ type: 'cdb', amount_cents: 100000, current_balance_cents: 0 }], [{ amount_cents: 108000 }]);
  assert.deepEqual([sold.balance, sold.withdrawn, sold.earned], [0, 108000, 8000]);
});

test('banco: grava resgate e saldo juntos, e desfazer devolve', async () => {
  const [{ id }] = await withdraw(ANA);
  assert.deepEqual(await state(), { balance: 70000, count: 1 });
  await as(db, ANA, 'select public.undo_withdrawal($1)', [id]);
  assert.deepEqual(await state(), { balance: 100000, count: 0 });
});

test('banco: valor, saldo ou data inválidos não gravam nada', async () => {
  for (const args of [[0], [100, `${addMonths(month, -3)}-01`], [100, '2099-01-01'], [100, today, -1], [100, today, null]]) await assert.rejects(withdraw(ANA, ...args), String(args));
  assert.deepEqual(await state(), { balance: null, count: 0 });
});

test('permissões: parceiro só lê; terceiro e visitante, nada; ninguém grava por fora da função', async () => {
  const [{ id }] = await withdraw(ANA);
  const read = (who) => as(db, who, 'select id from public.investment_withdrawals');
  assert.equal((await read(LEO)).length, 1);
  assert.equal((await read(INTRUSO)).length, 0);
  await assert.rejects(read(null), /permission denied/);
  for (const who of [LEO, INTRUSO, null]) {
    await assert.rejects(withdraw(who));
    await assert.rejects(as(db, who, 'select public.undo_withdrawal($1)', [id]));
  }
  await assert.rejects(as(db, ANA, 'insert into public.investment_withdrawals (investment_id, user_id, amount_cents, withdrawn_on) values ($1, $2, 1, $3)', [cdb, ANA, today]), /permission denied/);
  await assert.rejects(as(db, ANA, 'update public.investment_withdrawals set amount_cents = 1'), /permission denied/);
  await assert.rejects(as(db, ANA, 'delete from public.investment_withdrawals'), /permission denied/);
  assert.deepEqual(await state(), { balance: 70000, count: 1 });
});

const has = (page, value) => page.waitForFunction((v) => document.querySelector('main').innerText.replace(/\s+/g, ' ').includes(v), value);
test('tela: resgata tudo com rendimento, a sobra aumenta, e dá para desfazer', async () => {
  const page = await open({ session: true, db, query: '#/investimentos' });
  const dialog = page.getByRole('dialog');
  await page.getByRole('button', { name: /CDB, Banco Azul/ }).click();
  await dialog.getByRole('button', { name: 'Registrar resgate' }).click();
  await dialog.getByRole('heading', { name: 'Resgate de CDB, Banco Azul' }).waitFor();
  await dialog.getByLabel('Quanto entrou na sua conta').fill('300');
  assert.equal(await dialog.getByLabel('Quanto continua aplicado').inputValue(), '700,00');
  await dialog.getByLabel('Quanto entrou na sua conta').fill('1080');
  assert.equal(await dialog.getByLabel('Quanto continua aplicado').inputValue(), '0,00');
  await dialog.getByRole('button', { name: 'Salvar resgate' }).click();
  await dialog.waitFor({ state: 'detached' });
  await has(page, 'Rendimento R$ 80,00');
  await has(page, 'Encerrados');
  assert.ok(await noOverflow(page));
  await page.getByRole('link', { name: 'Painel' }).click();
  await has(page, 'Sobra do mês R$ 1.080,00');
  await has(page, 'Investido -R$ 1.080,00');
  await has(page, 'resgatados');
  await page.getByRole('link', { name: 'Nós' }).click();
  await has(page, 'Sobra do mês R$ 1.080,00');
  await page.getByRole('link', { name: 'Leo', exact: true }).click();
  await has(page, 'Sobra do mês R$ 0,00');
  await page.getByRole('link', { name: 'Eu', exact: true }).click();
  await page.getByRole('link', { name: 'Investir' }).click();
  await page.getByRole('button', { name: /1\.080,00/ }).click();
  await dialog.getByRole('button', { name: 'Desfazer resgate' }).click();
  await dialog.waitFor({ state: 'detached' });
  await page.getByText('Encerrados').waitFor({ state: 'detached' });
  assert.equal((await state()).count, 0);
  assert.deepEqual(page.errors, []);
});

test('demonstração também resgata e exporta', async () => {
  const page = await open({ query: '?demo#/conta' });
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Resgates', exact: true }).click()]);
  assert.match(file.suggestedFilename(), /^resgates-/);
});
