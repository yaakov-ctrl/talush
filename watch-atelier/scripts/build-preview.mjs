// Packs the static app into one HTML file (demo mode, no server).
import { readFile, writeFile, mkdir } from 'node:fs/promises';

const read = (p) => readFile(new URL(`../public/${p}`, import.meta.url), 'utf8');
const modules = ['catalog', 'engine', 'render', 'market', 'app'];
const js = (await Promise.all(modules.map((m) => read(`js/${m}.js`))))
  .join('\n')
  .replace(/^import[\s\S]*?from '[^']+';$/gm, '')
  .replace(/^export /gm, '');
const css = await read('styles.css');
const html = (await read('index.html'))
  .replace('<link rel="stylesheet" href="styles.css">', () => `<style>\n${css}</style>`)
  .replace('<script type="module" src="js/app.js"></script>', () => `<script type="module">\n${js}</script>`);

await mkdir(new URL('../dist/', import.meta.url), { recursive: true });
await writeFile(new URL('../dist/preview.html', import.meta.url), html);
console.log('dist/preview.html');
