import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { build } from 'esbuild';

const out = 'dist/client';
const watch = process.argv.includes('--watch');

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });

for (const file of [
  'og.jpg',
  'favicon.svg',
  'favicon.ico',
  'apple-touch-icon.png',
  'site.webmanifest',
]) {
  await cp(`client/${file}`, `${out}/${file}`);
}
await cp('client/icons', `${out}/icons`, { recursive: true });
await cp('client/fonts', `${out}/fonts`, { recursive: true });
await cp('client/img', `${out}/img`, {
  recursive: true,
  filter: (src) => !src.endsWith('.json') && !src.endsWith('.src'),
});

// Les noms de fichiers portent une empreinte du contenu : un navigateur ou Cloudflare
// qui garde l'ancienne version en cache charge forcément la nouvelle après une mise à jour.
const css = await readFile('client/css/base.css');
const cssName = `base-${createHash('sha256').update(css).digest('hex').slice(0, 10)}.css`;
await mkdir(`${out}/css`, { recursive: true });
await writeFile(`${out}/css/${cssName}`, css);

const result = await build({
  entryPoints: [
    'client/js/main.js',
    'client/js/room.js',
    'client/js/proposer.js',
    'client/js/admin.js',
    'client/js/classement.js',
  ],
  outdir: `${out}/js`,
  entryNames: '[name]-[hash]',
  bundle: true,
  format: 'esm',
  splitting: true,
  minify: !watch,
  sourcemap: true,
  target: ['es2022'],
  metafile: true,
  logLevel: 'info',
});

const renamed = { '/css/base.css': `/css/${cssName}` };
for (const [file, meta] of Object.entries(result.metafile.outputs)) {
  if (!meta.entryPoint || file.endsWith('.map')) continue;
  renamed[`/js/${basename(meta.entryPoint)}`] = `/js/${basename(file)}`;
}

for (const page of ['index.html', 'room.html', 'proposer.html', 'admin.html', 'classement.html']) {
  let html = await readFile(`client/${page}`, 'utf8');
  for (const [from, to] of Object.entries(renamed)) html = html.replaceAll(`"${from}"`, `"${to}"`);
  await writeFile(`${out}/${page}`, html);
}
