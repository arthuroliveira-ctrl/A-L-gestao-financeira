// Abre o site no Chrome com o Supabase simulado. Não usa rede do projeto real.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { startServer } from '../scripts/serve.mjs';

const SUPA = 'https://teste.supabase.co';
const USER = { id: '00000000-0000-0000-0000-00000000000a', email: 'ana@exemplo.com', aud: 'authenticated', role: 'authenticated' };
const ALLOWED = { allowed: true, couple_id: null, partner: null, profile: { id: USER.id, display_name: 'Ana', color: 'indigo' } };
let server, browser;

before(async () => {
  server = await startServer(0);
  browser = await chromium.launch({ channel: 'chrome' });
});
after(async () => {
  await browser?.close();
  server?.close();
});

async function open({ configured = true, session = false, bootstrap = ALLOWED, status = 200, width = 360, scheme = 'light', query = '' } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height: 740 }, colorScheme: scheme });
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  page.on('console', (m) => /Content Security Policy|integrity/i.test(m.text()) && page.errors.push(m.text()));
  await page.route('**/js/config.js', (r) => r.fulfill({ contentType: 'text/javascript',
    body: `export const SUPABASE_URL='${configured ? SUPA : ''}'; export const SUPABASE_KEY='${configured ? 'sb_publishable_teste' : ''}';` }));
  await page.route(`${SUPA}/**`, (r) => {
    const url = r.request().url();
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    if (url.includes('/rpc/bootstrap')) return r.fulfill({ status, headers, json: bootstrap });
    if (url.includes('/logout')) return r.fulfill({ status: 204, headers });
    if (url.includes('/authorize')) return r.fulfill({ contentType: 'text/html', body: 'google' });
    return r.fulfill({ status: 404, headers, json: {} });
  });
  if (session) await ctx.addInitScript((user) => {
    if (sessionStorage.seeded) return;
    sessionStorage.seeded = '1';
    const b64 = (o) => btoa(JSON.stringify(o)).replace(/=+$/, '');
    const exp = Math.floor(Date.now() / 1000) + 3600;
    localStorage.setItem('sb-teste-auth-token', JSON.stringify({ user, token_type: 'bearer', refresh_token: 'r',
      access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: user.id, exp })}.x`, expires_in: 3600, expires_at: exp }));
  }, USER);
  await page.goto(server.url + query);
  return page;
}
const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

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
  assert.ok(await noOverflow(page));
  const [req] = await Promise.all([page.waitForRequest(/\/authorize/), button.click()]);
  const url = new URL(req.url());
  assert.equal(url.searchParams.get('provider'), 'google');
  assert.equal(url.searchParams.get('redirect_to'), server.url);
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
  const page = await open({ session: true });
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
