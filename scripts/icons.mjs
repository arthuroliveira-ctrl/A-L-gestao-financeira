// Gera o ícone da aba e os do celular a partir da marca do app. Uso: node scripts/icons.mjs
import { writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { MARK } from '../site/js/ui.js';

const COLORS = { indigo: '#4B4FC4', coral: '#CC4631' };
const BACKGROUND = '#f2f6f3';
const paths = MARK.map(([color, d]) => `<path fill="${COLORS[color]}" d="${d}"/>`).join('');
const svg = (viewBox) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">${paths}</svg>`;

await writeFile('site/icon.svg', `${svg('0 0 32 32')}\n`);

// Nome, tamanho e quanto do quadro a marca ocupa; o "maskable" é cortado em círculo por alguns celulares.
const PNGS = [['apple-touch-icon', 180, 0.8], ['icon-192', 192, 0.8], ['icon-512', 512, 0.8], ['icon-maskable-512', 512, 0.66]];
const browser = await chromium.launch({ channel: 'chrome' });
for (const [name, size, scale] of PNGS) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<style>body{margin:0;height:100vh;display:grid;place-items:center;background:${BACKGROUND}}svg{width:${scale * 100}vw}</style>${svg('0 0 32 32')}`);
  await page.screenshot({ path: `site/icons/${name}.png` });
  await page.close();
}
await browser.close();
