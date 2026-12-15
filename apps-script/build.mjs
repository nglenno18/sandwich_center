// Bundles src/ into dist/Code.js for Apps Script. Apps Script needs top-level function
// declarations, so the bundle is an IIFE exposing `SandwichApi`, plus small global stubs.
import { build } from 'esbuild';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const ENTRY_POINTS = ['doGet', 'doPost', 'setupSheet'];
const extra = JSON.parse(readFileSync('globals.json', 'utf8'));

await build({
  entryPoints: ['src/gas.ts'],
  bundle: true,
  format: 'iife',
  globalName: 'SandwichApi',
  target: 'es2020',
  outfile: 'dist/bundle.js',
});

const stubs = [...ENTRY_POINTS, ...extra]
  .map((name) => `function ${name}() { return SandwichApi.${name}.apply(null, arguments); }`)
  .join('\n');
mkdirSync('dist', { recursive: true });
writeFileSync('dist/Code.js', `${readFileSync('dist/bundle.js', 'utf8')}\n${stubs}\n`);
copyFileSync('appsscript.json', 'dist/appsscript.json');
console.log('Wrote dist/Code.js');
