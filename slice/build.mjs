// Every page is one file without outside parts: dist/index.html is the game, dist/<bench>.html the benches.
// DIST=some/folder puts them elsewhere, so that two people can build in the same tree.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { build } from 'esbuild';
import { letters } from './letters.mjs';
const here = import.meta.dirname + '/', jobs = [['index', 'src/main.js'], ...readdirSync(here + 'bench').filter((f) => f.endsWith('.js')).map((f) => [f.slice(0, -3), 'bench/' + f])], only = process.argv[2], dist = resolve(here, process.env.DIST ?? 'dist') + '/';
mkdirSync(dist, { recursive: true });
for (const [name, entry] of jobs) {
  if (only && only !== name) continue;
  const { outputFiles } = await build({ entryPoints: [here + entry], bundle: true, minify: true, write: false, format: 'esm', target: 'es2022', nodePaths: [here + 'node_modules'] });
  const code = outputFiles[0].text.replaceAll('</script', '<\\/script'), type = name === 'index' ? await letters(code) : '';
  const page = readFileSync(here + 'page.html', 'utf8').replace('<!--LETTERS-->', () => type).replace('<!--CODE-->', () => `<script type="module">${code}</script>`);
  writeFileSync(`${dist}${name}.html`, page); console.log(`${dist}${name}.html`, Math.round(page.length / 1024), 'KB');
}
