import { test, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { ANA, LEO, as, createDb, link } from './helpers/db.mjs';
import { noOverflow, open } from './helpers/browser.mjs';
import { parseMoney } from '../site/js/money.js';
import { portfolio } from '../site/js/summary.js';
import { addMonths, monthOf, todayIn } from '../site/js/dates.js';

const month = monthOf(todayIn());
let db;
before(async () => { db = await createDb(); });
beforeEach(async () => {
  await db.exec('delete from public.investments; delete from public.profiles; delete from public.couples;');
  await as(db, ANA, 'select public.bootstrap()');
});
const enter = async (hash) => {
  const page = await open({ session: true, db, query: hash });
  await page.getByRole('heading', { level: 1 }).waitFor();
  return page;
};
const has = (page, value) => page.waitForFunction((v) => document.querySelector('main').innerText.replace(/\s+/g, ' ').includes(v), value);

test('saldo zero só vale onde faz sentido', () => {
  assert.equal(parseMoney('0'), null);
  assert.equal(parseMoney('0,00', { zero: true }), 0);
  assert.equal(parseMoney('-1', { zero: true }), null);
});

test('carteira: sem saldo informado vale o aporte, e só quem tem saldo entra no rendimento', () => {
  assert.deepEqual(portfolio([
    { type: 'cdb', amount_cents: 100000, current_balance_cents: 110000 },
    { type: 'cdb', amount_cents: 50000, current_balance_cents: null },
    { type: 'poupanca', amount_cents: 20000, current_balance_cents: 19000 },
  ]), { invested: 170000, withdrawn: 0, balance: 179000, earned: 9000, types: [{ type: 'cdb', balance: 160000 }, { type: 'poupanca', balance: 19000 }] });
  assert.deepEqual(portfolio([]), { invested: 0, withdrawn: 0, balance: 0, earned: 0, types: [] });
});

test('registra um CDB, atualiza o saldo à mão e apaga', async () => {
  const page = await enter('#/investimentos');
  await page.getByRole('button', { name: 'Investir', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Valor do aporte').fill('1000');
  await dialog.getByLabel('Tipo').selectOption({ label: 'CDB' });
  await dialog.getByLabel('Instituição').fill('Banco Azul');
  await dialog.getByLabel('% do CDI').fill('abc');
  await dialog.getByRole('button', { name: 'Salvar investimento' }).click();
  await dialog.getByText('Digite um percentual').waitFor();
  await dialog.getByLabel('% do CDI').fill('110,5');
  await dialog.getByRole('button', { name: 'Salvar investimento' }).click();
  await dialog.waitFor({ state: 'detached' });
  await has(page, 'CDB, Banco Azul');
  let [row] = await as(db, ANA, 'select amount_cents, cdi_percent::text, current_balance_cents, balance_updated_on from public.investments');
  assert.deepEqual(row, { amount_cents: 100000, cdi_percent: '110.50', current_balance_cents: null, balance_updated_on: null });

  await page.getByRole('button', { name: /CDB, Banco Azul/ }).click();
  await dialog.getByLabel('Saldo atual').fill('1080,25');
  await dialog.getByRole('button', { name: 'Salvar investimento' }).click();
  await dialog.waitFor({ state: 'detached' });
  await has(page, 'R$ 1.080,25');
  await has(page, 'R$ 80,25');
  [row] = await as(db, ANA, 'select current_balance_cents, balance_updated_on::text from public.investments');
  assert.deepEqual(row, { current_balance_cents: 108025, balance_updated_on: todayIn() });

  await page.getByRole('link', { name: 'Painel' }).click();
  await has(page, 'Investido R$ 1.000,00'); // conta o aporte, não o saldo
  await page.getByRole('link', { name: 'Investir' }).click();
  await page.getByRole('button', { name: /CDB, Banco Azul/ }).click();
  await dialog.getByRole('button', { name: 'Apagar' }).click();
  await dialog.getByRole('button', { name: 'Apagar investimento' }).click();
  await page.getByText('Nenhum investimento ainda').waitFor();
  assert.ok(await noOverflow(page));
  assert.deepEqual(page.errors, []);
});

test('mostra a carteira toda, o aporte do mês, e o do parceiro só para leitura', async () => {
  await link(db);
  const add = (who, type, cents, date) => as(db, who, 'insert into public.investments (user_id, type, amount_cents, invested_on) values ($1, $2, $3, $4)', [who, type, cents, date]);
  await add(ANA, 'tesouro_selic', 30000, `${month}-01`);
  await add(ANA, 'poupanca', 20000, `${addMonths(month, -8)}-01`);
  await add(LEO, 'lci_lca', 70000, `${month}-01`);
  const page = await enter('#/investimentos');
  await has(page, 'R$ 500,00');
  await has(page, 'No mês R$ 300,00');
  await page.getByRole('link', { name: 'Leo' }).click();
  await has(page, 'LCI ou LCA');
  assert.equal(await page.getByRole('main').getByRole('button').count(), 0);
  await page.getByRole('link', { name: 'Nós' }).click();
  await has(page, 'R$ 1.200,00');
});
