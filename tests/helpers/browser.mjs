// Abre o site no Chrome com o Supabase simulado. Não usa rede do projeto real.
import { before, after } from 'node:test';
import { chromium } from 'playwright-core';
import { startServer } from '../../scripts/serve.mjs';
import { rest } from './rest.mjs';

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
export const siteUrl = () => server.url;

export async function open({ configured = true, session = false, bootstrap = ALLOWED, status = 200, width = 360, scheme = 'light', query = '', db = null, user = USER } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height: 740 }, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', colorScheme: scheme });
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  page.on('console', (m) => /Content Security Policy|integrity/i.test(m.text()) && page.errors.push(m.text()));
  await page.route('**/js/config.js', (r) => r.fulfill({ contentType: 'text/javascript',
    body: `export const SUPABASE_URL='${configured ? SUPA : ''}'; export const SUPABASE_KEY='${configured ? 'sb_publishable_teste' : ''}';` }));
  await page.route(`${SUPA}/**`, async (r) => {
    const url = r.request().url();
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (page.offline && url.includes('/rest/')) return r.abort();
    if (db && url.includes('/rest/')) {
      const req = r.request();
      const { status, json } = await rest(db, user.id, req.method(), new URL(url), req.postDataJSON());
      return r.fulfill({ status, headers, json });
    }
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
  }, user);
  await page.goto(server.url + query);
  return page;
}
export const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
