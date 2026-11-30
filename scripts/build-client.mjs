import { cp, mkdir, rm } from 'node:fs/promises';
import { build } from 'esbuild';

const out = 'dist/client';
const watch = process.argv.includes('--watch');

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });

for (const file of ['index.html', 'room.html']) await cp(`client/${file}`, `${out}/${file}`);
await cp('client/css', `${out}/css`, { recursive: true });
await cp('client/og.jpg', `${out}/og.jpg`);

await build({
  entryPoints: ['client/js/main.js', 'client/js/room.js'],
  outdir: `${out}/js`,
  bundle: true,
  format: 'esm',
  splitting: true,
  minify: !watch,
  sourcemap: true,
  target: ['es2022'],
  logLevel: 'info',
});
