import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from './helpers/db.mjs';
import { noOverflow, open, siteUrl } from './helpers/browser.mjs';

test('sem configuração, explica o que falta', async () => {
  const page = await open({ configured: false });
  await page.getByText('config.js').first().waitFor();
  assert.deepEqual(page.errors, []);
});

test('visitante vê só o login, e o botão leva ao Google com a volta no subcaminho', async () => {
  const page = await open();
  const button = page.getByRole('button', { name: 'Entrar com Google' });
  await button.waitFor();
  assert.equal(await page.getByRole('navigation').count(), 0);
  await page.getByText('Acesso restrito às contas autorizadas').waitFor();
  assert.equal(await page.getByText('no mesmo lugar').count(), 0);
  // Tudo dentro de uma caixa centralizada, de cor diferente do fundo.
  const box = await page.locator('.gate-card').evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { off: Math.abs(r.left + r.width / 2 - innerWidth / 2), color: getComputedStyle(el).backgroundColor, page: getComputedStyle(document.body).backgroundColor,
      holds: Boolean(el.querySelector('.mark') && el.querySelector('.button-google') && el.querySelector('.hint')) };
  });
  assert.ok(box.holds && box.off < 1 && box.color !== box.page, JSON.stringify(box));
  assert.ok(await noOverflow(page));
  const [req] = await Promise.all([page.waitForRequest(/\/authorize/), button.click()]);
  const url = new URL(req.url());
  assert.equal(url.searchParams.get('provider'), 'google');
  assert.equal(url.searchParams.get('redirect_to'), siteUrl());
  assert.deepEqual(page.errors, []);
});

test('a tela de login leva à demonstração, sem passar pelo Google', async () => {
  const page = await open();
  await page.getByRole('link', { name: 'Ver demonstração' }).click();
  await page.getByText('Demonstração com dados fictícios').waitFor();
  await page.getByRole('heading', { name: 'Olá, Arthur' }).waitFor();
  assert.ok(new URL(page.url()).searchParams.has('demo'));
  assert.deepEqual(page.errors, []);
});

test('login cancelado mostra mensagem e limpa a URL', async () => {
  const page = await open({ query: '?error=access_denied&error_description=x' });
  await page.getByRole('alert').waitFor();
  assert.equal(new URL(page.url()).search, '');
});

test('e-mail fora da lista não entra e pode trocar de conta', async () => {
  const page = await open({ session: true, bootstrap: { allowed: false } });
  await page.getByRole('heading', { name: 'Esta conta não tem acesso' }).waitFor();
  await page.getByText('ana@exemplo.com').waitFor();
  assert.equal(await page.getByRole('navigation').count(), 0);
  await page.getByRole('button', { name: 'Usar outra conta' }).click();
  await page.getByRole('button', { name: 'Entrar com Google' }).waitFor();
});

test('e-mail autorizado entra, navega pelo hash e sai', async () => {
  const page = await open({ session: true, db: await createDb() });
  await page.getByRole('heading', { name: 'Olá, Ana' }).waitFor();
  await page.getByRole('link', { name: 'Conta' }).click();
  await page.getByRole('heading', { name: 'Conta' }).waitFor();
  assert.match(page.url(), /#\/conta$/);
  assert.ok(await noOverflow(page));
  await page.getByRole('button', { name: 'Sair' }).click();
  await page.getByRole('button', { name: 'Entrar com Google' }).waitFor();
  assert.deepEqual(page.errors, []);
});

test('falha do servidor mostra erro com nova tentativa', async () => {
  const page = await open({ session: true, status: 500, bootstrap: { message: 'x' } });
  await page.getByRole('button', { name: 'Tentar de novo' }).waitFor();
});

test('tema segue o sistema e depois lembra a escolha', async () => {
  const page = await open({ scheme: 'dark' });
  const theme = () => page.evaluate(() => document.documentElement.dataset.theme);
  assert.equal(await theme(), 'dark');
  await page.getByRole('button', { name: 'Usar tema claro' }).click();
  assert.equal(await theme(), 'light');
  await page.reload();
  assert.equal(await theme(), 'light');
  await page.getByRole('button', { name: 'Usar tema escuro' }).waitFor();
});
