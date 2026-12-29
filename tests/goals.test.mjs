import { test, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { ANA, LEO, as, createDb, link } from './helpers/db.mjs';
import { noOverflow, open } from './helpers/browser.mjs';
import { addMonths, monthOf, todayIn } from '../site/js/dates.js';
import { goalStatus } from '../site/js/goals.js';

const month = monthOf(todayIn());
const LEO_USER = { id: LEO, email: 'leo@exemplo.com', aud: 'authenticated', role: 'authenticated' };
let db;
const seedRates = (age = '0 days') => db.exec(`delete from public.rates; insert into public.rates (series, ref_date, value, fetched_at) values
  (432, '2027-01-27', 13.75, now() - interval '${age}'), (4389, '2026-12-28', 13.65, now() - interval '${age}'),
  (13522, '2026-11-01', 4.82, now() - interval '${age}'), (195, '2026-12-28', 0.6714, now() - interval '${age}'),
  (195, '2026-01-01', 0.1, now() - interval '200 days');`);
before(async () => { db = await createDb(); });
beforeEach(async () => {
  await db.exec(`delete from public.goal_contributions; delete from public.goals; delete from public.expenses; delete from public.incomes;
    delete from public.profiles; delete from public.couples;`);
  await seedRates();
  await as(db, ANA, 'select public.bootstrap()');
});
const enter = async (hash, options = {}) => {
  const page = await open({ session: true, db, query: hash, ...options });
  await page.getByRole('heading', { level: 1 }).waitFor();
  return page;
};
const has = (page, value) => page.waitForFunction((v) => document.querySelector('main').innerText.replace(/\s+/g, ' ').includes(v), value);
const earn = (who, cents) => as(db, who, `insert into public.incomes (user_id, kind, amount_cents, description, occurred_on) values ($1, 'salary', $2, 'Salário', $3)`, [who, cents, `${month}-05`]);

test('andamento da meta separa o mês atual e conta os meses que faltam', () => {
  const goal = { target_cents: 100000, initial_cents: 10000, term_months: 12, start_on: '2026-10-15' };
  const rows = [{ amount_cents: 5000, contributed_on: '2026-11-30' }, { amount_cents: 7000, contributed_on: '2026-12-01' }];
  assert.deepEqual(goalStatus(goal, rows, '2026-12'),
    { saved: 22000, before: 15000, thisMonth: 7000, left: 78000, share: 0.22, done: false, remaining: 10, deadline: '2027-10' });
  assert.equal(goalStatus({ ...goal, initial_cents: 200000 }, [], '2026-12').share, 1);
  assert.equal(goalStatus({ ...goal, term_months: null }, [], '2026-12').remaining, null);
});

test('cria a meta de R$ 10.000 em 12 meses e recebe o plano', async () => {
  await earn(ANA, 500000);
  const page = await enter('#/metas');
  await page.getByRole('button', { name: 'Nova meta', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Nome').fill('Viagem');
  await dialog.getByLabel('Quanto quer juntar').fill('10000');
  await dialog.getByRole('button', { name: 'Criar meta' }).click();
  await dialog.getByText('Digite o prazo').waitFor();
  await dialog.getByLabel('Prazo em meses').fill('12');
  await dialog.getByRole('button', { name: 'Criar meta' }).click();
  await dialog.waitFor({ state: 'detached' });
  await page.getByRole('heading', { level: 1, name: 'Viagem' }).waitFor();
  for (const part of ['Tesouro Selic', 'Poupança', 'CDB 100% do CDI', 'LCI ou LCA', 'por mês', 'Cabe na sua sobra', 'no dia 5', 'não é recomendação de investimento', 'Taxas buscadas em']) await has(page, part);
  assert.equal(await page.getByText('mais de 3 dias').count(), 0);
  assert.ok(await noOverflow(page));

  await page.getByRole('button', { name: 'Registrar aporte' }).click();
  await dialog.getByLabel('Valor').fill('2500');
  await dialog.getByRole('button', { name: 'Salvar aporte' }).click();
  await dialog.waitFor({ state: 'detached' });
  await has(page, '25%');
  await has(page, 'O aporte deste mês já foi feito');
  await page.getByRole('link', { name: 'Painel' }).click();
  await has(page, 'Viagem');
  await has(page, '25%');
  assert.deepEqual(page.errors, []);
});

test('quando não cabe na sobra, mostra o prazo realista', async () => {
  await earn(ANA, 40000);
  await as(db, ANA, `insert into public.goals (owner_id, name, target_cents, term_months) values ($1, 'Carro', 1000000, 12)`, [ANA]);
  const page = await enter('#/metas');
  await page.getByRole('link', { name: /Carro/ }).click();
  await has(page, 'Não cabe na sua sobra');
  await has(page, 'Prazo realista');
});

test('meta por valor mensal mostra em quanto tempo chega, e o % da LCI é editável', async () => {
  await as(db, ANA, `insert into public.goals (owner_id, name, target_cents, monthly_cents) values ($1, 'Curso', 1000000, 50000)`, [ANA]);
  const page = await enter('#/metas');
  await page.getByRole('link', { name: /Curso/ }).click();
  await has(page, 'Em 19 meses');
  const row = page.locator('.compare', { hasText: 'LCI ou LCA' });
  const earlier = await row.innerText();
  await page.getByLabel('LCI ou LCA: % do CDI').fill('50');
  await page.getByRole('button', { name: 'Recalcular' }).click();
  await page.waitForFunction((t) => [...document.querySelectorAll('.compare')].find((e) => e.innerText.includes('LCI')).innerText !== t, earlier);
  await page.reload();
  await has(page, 'Curso');
  assert.equal(await page.getByLabel('LCI ou LCA: % do CDI').inputValue(), '50');
});

test('meta do casal: os dois aportam e editam, cada um só o próprio aporte, dividida pela renda', async () => {
  await link(db);
  await earn(ANA, 300000);
  await earn(LEO, 100000);
  const ana = await enter('#/metas');
  await ana.getByRole('button', { name: 'Nova meta', exact: true }).click();
  const dialog = ana.getByRole('dialog');
  await dialog.getByLabel('Nome').fill('Casa');
  await dialog.getByLabel('Quanto quer juntar').fill('12000');
  await dialog.getByRole('radio', { name: 'Do casal' }).check();
  await dialog.getByRole('radio', { name: 'Proporcional à renda' }).check();
  await dialog.getByLabel('Prazo em meses').fill('12');
  await dialog.getByRole('button', { name: 'Criar meta' }).click();
  await ana.getByRole('heading', { level: 1, name: 'Casa' }).waitFor();
  await has(ana, 'Ana guarda');
  await has(ana, 'Leo guarda');
  await ana.getByRole('button', { name: 'Registrar aporte' }).click();
  await dialog.getByLabel('Valor').fill('100');
  await dialog.getByRole('button', { name: 'Salvar aporte' }).click();
  await dialog.waitFor({ state: 'detached' });

  const leo = await enter('#/metas?visao=nos', { user: LEO_USER });
  await leo.getByRole('link', { name: /Casa/ }).click();
  await has(leo, 'R$ 100,00');
  await has(leo, 'Neste mês ainda faltam');
  assert.equal(await leo.getByRole('button', { name: /R\$\s100,00/ }).count(), 0); // aporte da Ana não é editável por Leo
  await leo.getByRole('button', { name: 'Editar meta' }).click();
  const edit = leo.getByRole('dialog');
  assert.equal(await edit.getByRole('button', { name: 'Apagar' }).count(), 0); // só quem criou apaga
  await edit.getByLabel('Nome').fill('Apartamento');
  await edit.getByRole('button', { name: 'Salvar meta' }).click();
  await leo.getByRole('heading', { level: 1, name: 'Apartamento' }).waitFor();
  assert.deepEqual([...ana.errors, ...leo.errors], []);
});

test('meta individual do parceiro é só leitura', async () => {
  await link(db);
  await as(db, LEO, `insert into public.goals (owner_id, name, target_cents, term_months) values ($1, 'Moto', 1000000, 12)`, [LEO]);
  const page = await enter('#/metas');
  await has(page, 'Nenhuma meta');
  await page.getByRole('link', { name: 'Leo' }).click();
  await page.getByRole('link', { name: /Moto/ }).click();
  await page.getByRole('heading', { level: 1, name: 'Moto' }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Registrar aporte' }).count(), 0);
  assert.equal(await page.getByRole('button', { name: 'Editar meta' }).count(), 0);
});

test('meta com aportes é arquivada, não apagada; vazia pode ser apagada', async () => {
  const [{ id }] = await as(db, ANA, `insert into public.goals (owner_id, name, target_cents, term_months) values ($1, 'Fone', 50000, 5) returning id`, [ANA]);
  await as(db, ANA, 'insert into public.goal_contributions (goal_id, user_id, amount_cents, contributed_on) values ($1, $2, 1000, $3)', [id, ANA, todayIn()]);
  const page = await enter(`#/meta?id=${id}`);
  const dialog = page.getByRole('dialog');
  await page.getByRole('button', { name: 'Editar meta' }).click();
  assert.equal(await dialog.getByRole('button', { name: 'Apagar' }).count(), 0);
  await dialog.getByLabel('Arquivar esta meta').check();
  await dialog.getByRole('button', { name: 'Salvar meta' }).click();
  await dialog.waitFor({ state: 'detached' });
  await page.getByRole('link', { name: 'Metas' }).first().click();
  await has(page, 'Arquivadas');
});

test('taxas antigas avisam; sem taxas, o plano simula sem rendimento', async () => {
  const [{ id }] = await as(db, ANA, `insert into public.goals (owner_id, name, target_cents, term_months) values ($1, 'TV', 1200000, 12) returning id`, [ANA]);
  await seedRates('5 days');
  const page = await enter(`#/meta?id=${id}`);
  await has(page, 'mais de 3 dias');
  await db.exec('delete from public.rates');
  await page.reload();
  await has(page, 'R$ 1.000,00');
  await has(page, 'sem rendimento');
});

test('prazo vencido e meta atingida têm mensagem própria', async () => {
  const add = async (name, initial, start) => (await as(db, ANA, `insert into public.goals (owner_id, name, target_cents, initial_cents, term_months, start_on) values ($1, $2, 100000, $3, 2, $4) returning id`, [ANA, name, initial, start]))[0].id;
  const late = await add('Velha', 0, `${addMonths(month, -4)}-01`);
  const done = await add('Pronta', 100000, `${month}-01`);
  const page = await enter(`#/meta?id=${late}`);
  await has(page, 'O prazo terminou');
  await page.goto(page.url().replace(late, done));
  await has(page, 'Meta atingida');
  await page.goto(page.url().replace(done, LEO));
  await has(page, 'Meta não encontrada');
});
