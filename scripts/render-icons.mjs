// Genera los PNG de la PWA a partir de client/public/icon.svg usando el Chromium de Playwright.
// Uso: node scripts/render-icons.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const root = fileURLToPath(new URL('..', import.meta.url));
const svg = readFileSync(`${root}client/public/icon.svg`, 'utf8');
const maskable = svg
  .replace('rx="112"', 'rx="0"')
  .replace(/<rect x="(\d+)" y="(\d+)" width="120" height="120"/g, (_, x, y) => {
    // Zona segura de íconos maskable: el dibujo entra en el 80 % central.
    const scale = 0.8;
    const offset = 256 * (1 - scale);
    return `<rect x="${Number(x) * scale + offset}" y="${Number(y) * scale + offset}" width="96" height="96"`;
  });

const targets = [
  { file: 'icon-192.png', size: 192, source: svg },
  { file: 'icon-512.png', size: 512, source: svg },
  { file: 'maskable-512.png', size: 512, source: maskable },
  { file: 'apple-touch-icon.png', size: 180, source: maskable },
];

const browser = await chromium.launch();
const page = await browser.newPage();
for (const { file, size, source } of targets) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<html><body style="margin:0;background:transparent">${source.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body></html>`,
  );
  await page.screenshot({ path: `${root}client/public/icons/${file}`, omitBackground: true });
  console.log(`icons/${file}`);
}
await browser.close();
