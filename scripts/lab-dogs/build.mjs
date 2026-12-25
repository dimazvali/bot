// Bundles src/main.ts → public/lab/dogs/game.js (three stays external: the page maps it to the CDN
// via an importmap, like the other /lab/ games). `--test` bundles test/*.test.ts for `node --test`.
import * as esbuild from 'esbuild';
import { readdirSync } from 'node:fs';

const args = process.argv.slice(2);
if (args.includes('--test')) {
  const tests = readdirSync('test').filter((f) => f.endsWith('.test.ts')).map((f) => 'test/' + f);
  await esbuild.build({ entryPoints: tests, bundle: true, platform: 'node', format: 'esm',
    outdir: '.test-out', outExtension: { '.js': '.mjs' }, logLevel: 'warning' });
} else {
  const opts = { entryPoints: ['src/main.ts'], bundle: true, format: 'esm', target: 'es2020',
    outfile: '../../public/lab/dogs/game.js', external: ['three', 'three/addons/*'],
    minify: !args.includes('--watch'), charset: 'utf8', sourcemap: false, legalComments: 'none', logLevel: 'info' };
  if (args.includes('--watch')) { const ctx = await esbuild.context(opts); await ctx.watch(); }
  else await esbuild.build(opts);
}
