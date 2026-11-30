// Tire les images du logo à partir des SVG de dessiner.py : icônes PNG, favicon.ico et
// l'image de partage og.jpg. Outil ponctuel, hors de npm run check : il lui faut
// Playwright avec Chromium (npx playwright install chromium).
// Usage : node scripts/logo/rendre.mjs
import { readFile, writeFile } from 'node:fs/promises';
import { Buffer } from 'node:buffer';
import { fileURLToPath, URL } from 'node:url';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('../../', import.meta.url));
const browser = await chromium.launch();

async function png(svgPath, size) {
  const svg = await readFile(root + svgPath, 'utf8');
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(
    `<style>html,body{margin:0;background:transparent}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`,
  );
  const buffer = await page.screenshot({ omitBackground: true });
  await page.close();
  return buffer;
}

// Icônes d'application et d'écran d'accueil.
await writeFile(root + 'client/apple-touch-icon.png', await png('scripts/logo/icone.svg', 180));
await writeFile(root + 'client/icons/icon-192.png', await png('scripts/logo/icone.svg', 192));
await writeFile(root + 'client/icons/icon-512.png', await png('scripts/logo/icone.svg', 512));

// favicon.ico : trois tailles en PNG dans un seul fichier, pour les navigateurs sans SVG.
const sizes = [16, 32, 48];
const images = await Promise.all(sizes.map((s) => png('client/favicon.svg', s)));
const header = Buffer.alloc(6 + 16 * sizes.length);
header.writeUInt16LE(0, 0);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(sizes.length, 4);
let offset = header.length;
sizes.forEach((s, i) => {
  const at = 6 + 16 * i;
  const image = images[i];
  header.writeUInt8(s, at);
  header.writeUInt8(s, at + 1);
  header.writeUInt16LE(1, at + 4);
  header.writeUInt16LE(32, at + 6);
  header.writeUInt32LE(image.length, at + 8);
  header.writeUInt32LE(offset, at + 12);
  offset += image.length;
});
await writeFile(root + 'client/favicon.ico', Buffer.concat([header, ...images]));

// Image de partage (liens sur Discord, WhatsApp, etc.).
const og = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await og.goto('file://' + root + 'scripts/logo/og.html');
// eslint-disable-next-line no-undef -- exécuté dans la page
await og.evaluate(() => document.fonts.ready);
await og.screenshot({ path: root + 'client/og.jpg', type: 'jpeg', quality: 88 });

await browser.close();
