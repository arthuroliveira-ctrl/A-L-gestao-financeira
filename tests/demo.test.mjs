import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { noOverflow, open } from './helpers/browser.mjs';
import { createDemoClient, DEMO_USER } from '../site/js/demo.js';
import { currentMonth } from '../site/js/dates.js';
import { balance } from '../site/js/summary.js';

const rows = async (query) => { const { data, error } = await query; assert.equal(error, null); return data; };

test('demonstração: recorrências não duplicam', async () => {
  const demo = createDemoClient();
  await demo.rpc('materialize_recurrences');
  const first = await rows(demo.from('incomes').select('id'));
  await demo.rpc('materialize_recurrences');
  assert.equal((await rows(demo.from('incomes').select('id'))).length, first.length);
  assert.ok(first.length >= 12); // dois salários em seis meses
});

test('demonstração: acerto zera o saldo, desfazer devolve, e valor errado é recusado', async () => {
  const demo = createDemoClient();
  await demo.rpc('materialize_recurrences');
  const pending = () => rows(demo.from('expenses').select('*').eq('split', true).is('settlement_id', null));
  const net = balance(await pending(), DEMO_USER.id);
  assert.ok(net > 0);
  assert.equal((await demo.rpc('settle_up', { p_expected_cents: net + 1 })).error.code, 'P0001');
  assert.equal((await demo.rpc('settle_up', { p_expected_cents: net })).error, null);
  assert.equal(balance(await pending(), DEMO_USER.id), 0);
  const [last] = await rows(demo.from('settlements').select('*').order('created_at', { ascending: false }).limit(1));
  await demo.rpc('undo_settlement', { p_id: last.id });
  assert.equal(balance(await pending(), DEMO_USER.id), net);
});

test('demonstração: começa com os meses anteriores acertados', async () => {
  const demo = createDemoClient();
  const open = await rows(demo.from('expenses').select('*').eq('split', true).is('settlement_id', null));
  assert.ok(open.length > 0);
  assert.ok(open.every((e) => e.occurred_on.startsWith(currentMonth())));
});

test('demonstração: categoria repetida é recusada, como no banco', async () => {
  const { error } = await createDemoClient().from('categories').insert({ owner_id: DEMO_USER.id, name: ' moradia ' });
  assert.equal(error.code, '23505');
});

test('?demo abre sem login, passa por todas as telas e nunca fala com o Supabase', async () => {
  const page = await open({ query: '?demo' });
  const calls = [];
  page.on('request', (r) => r.url().includes('supabase.co') && calls.push(r.url()));
  await page.reload();
  await page.getByRole('heading', { name: 'Olá, Arthur' }).waitFor();
  await page.getByText('Demonstração com dados fictícios').waitFor();
  assert.equal(await page.title(), 'Painel | A&L Gestão Financeira');
  for (const view of ['Eu', 'Larissa', 'Nós']) {
    for (const name of ['Painel', 'Receitas', 'Despesas', 'Investir', 'Metas']) {
      await page.getByRole('link', { name, exact: true }).click();
      await page.getByRole('link', { name: view, exact: true }).click();
      await page.locator('main:not([aria-busy]) h1').waitFor();
      assert.equal(await page.getByText('Não foi possível carregar').count(), 0, `${name} em ${view}`);
      assert.ok(await noOverflow(page), `${name} em ${view}`);
    }
  }
  await page.locator('a.goal').first().click();
  await page.getByText('Taxas de exemplo').waitFor();
  assert.equal(await page.getByText('mais de 3 dias').count(), 0);
  assert.deepEqual(calls, []);
  assert.deepEqual(page.errors, []);
});

test('na demonstração dá para lançar; recarregar volta ao início; sair leva ao login', async () => {
  const page = await open({ query: '?demo#/despesas' });
  await page.getByRole('button', { name: 'Lançar', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('option', { hasText: 'Lazer' }).waitFor({ state: 'attached' });
  await dialog.getByLabel('Valor').fill('12,34');
  await dialog.getByLabel('Categoria').selectOption({ label: 'Lazer' });
  await dialog.getByLabel('Descrição (opcional)').fill('Teste da demo');
  await dialog.getByRole('button', { name: 'Salvar despesa' }).click();
  await page.getByRole('button', { name: /Teste da demo/ }).waitFor();
  await page.reload();
  await page.getByRole('heading', { name: 'Despesas' }).waitFor();
  assert.equal(await page.getByRole('button', { name: /Teste da demo/ }).count(), 0);
  await page.getByRole('link', { name: 'Sair da demonstração' }).click();
  await page.getByRole('button', { name: 'Entrar com Google' }).waitFor();
  assert.equal(new URL(page.url()).search, '');
});

test('instalável: manifesto e ícones existem, com os tamanhos declarados', async () => {
  const site = (file) => new URL(`../site/${file}`, import.meta.url);
  const manifest = JSON.parse(await readFile(site('manifest.webmanifest'), 'utf8'));
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.start_url, './');
  for (const icon of manifest.icons) {
    const png = await readFile(site(icon.src));
    assert.equal(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, icon.sizes, icon.src);
  }
  assert.deepEqual(manifest.icons.map((i) => i.sizes), ['192x192', '512x512', '512x512']);
  const html = await readFile(site('index.html'), 'utf8');
  for (const part of ['manifest.webmanifest', 'apple-touch-icon', 'theme-color']) assert.ok(html.includes(part), part);
});
