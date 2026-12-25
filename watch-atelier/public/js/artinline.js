// A drawing that is turned into a picture file (a PNG, a standalone SVG, a sheet image) cannot fetch anything: the dial
// artwork the server keeps is written into the markup as data first. On the page itself the artwork is simply an address.
const kept = new Map(); // address -> data URL (or a promise of one)
const ADDRESS = /href="(api\/artwork\/[a-f0-9]{32})"/g;
const addresses = (markup) => [...new Set([...String(markup).matchAll(ADDRESS)].map((m) => m[1]))];
function load(url) {
  if (!kept.has(url)) kept.set(url, fetch(url, { credentials: 'same-origin' }).then((r) => (r.ok ? r.blob() : Promise.reject(new Error('gone')))).then((blob) => new Promise((done, fail) => { const fr = new FileReader(); fr.onload = () => done(String(fr.result)); fr.onerror = fail; fr.readAsDataURL(blob); })).then((data) => { kept.set(url, data); return data; }).catch(() => { kept.delete(url); return null; }));
  return kept.get(url);
}
const write = (markup) => String(markup).replace(ADDRESS, (all, url) => (typeof kept.get(url) === 'string' ? `href="${kept.get(url)}"` : all));
/** The markup with every stored artwork written in. Resolves when all of them are read (one that cannot be read stays an address). */
export async function inlineArt(markup) { await Promise.all(addresses(markup).map(load)); return write(markup); }
/** The same at once, with whatever is already read; `later` is called with the finished markup when something was still missing. */
export function inlineArtNow(markup, later) {
  const missing = addresses(markup).filter((url) => typeof kept.get(url) !== 'string');
  if (missing.length && later) inlineArt(markup).then(later);
  return write(markup);
}
