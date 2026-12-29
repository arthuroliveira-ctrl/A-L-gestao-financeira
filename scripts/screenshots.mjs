// Gera as imagens do README a partir do modo demonstração. Uso: node scripts/screenshots.mjs
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { startServer } from './serve.mjs';

const SHOTS = [
  ['painel-nos', '#/painel?visao=nos', 'light', 390, 844],
  ['despesas', '#/despesas', 'dark', 390, 844],
  ['meta', '#/metas?visao=nos', 'light', 390, 844],
  ['computador', '#/painel', 'dark', 1280, 860],
];
const server = await startServer(0);
const browser = await chromium.launch({ channel: 'chrome' });
await mkdir('docs', { recursive: true });
for (const [name, hash, colorScheme, width, height] of SHOTS) {
  const context = await browser.newContext({ viewport: { width, height }, colorScheme, locale: 'pt-BR', deviceScaleFactor: width < 500 ? 1.5 : 1 });
  const page = await context.newPage();
  await page.goto(`${server.url}?demo${hash}`);
  await page.locator('main:not([aria-busy]) h1').waitFor();
  if (name === 'meta') {
    await page.locator('a.goal').first().click();
    await page.locator('.steps').waitFor();
    await page.locator('.steps').evaluate((el) => el.parentElement.scrollIntoView({ block: 'start' }));
    await page.evaluate(() => scrollBy(0, -80));
  }
  if (name === 'computador') await page.waitForFunction(() => document.querySelectorAll('canvas[data-ready]').length === 2);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `docs/${name}.png` });
  await context.close();
}
await browser.close();
server.close();
