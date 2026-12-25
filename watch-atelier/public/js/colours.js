// Free colour, as a first-class value. Any part that carries colour stores an exact '#rrggbb'; nothing is ever
// rounded to "the nearest catalogue tone". This module has no imports, so the engine, the drawings and the chat share it.
// A colour is read from a name, a hex code, a modifier ("pale", "neon", "darker") or a likeness ("like the sea").

const rgb = (hex) => hex.slice(1).match(/../g).map((h) => parseInt(h, 16));
const toHex = (c) => `#${c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`;
export const isHex = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
/** '#rrggbb' in lower case, or '' for anything that is not a colour. '#abc' is widened. */
export function hexOf(v) {
  const t = String(v ?? '').trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(t)) return t;
  if (/^#[0-9a-f]{3}$/.test(t)) return `#${[...t.slice(1)].map((ch) => ch + ch).join('')}`;
  return '';
}
export function toHsl(hex) {
  const [r, g, b] = rgb(hex).map((v) => v / 255), max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60 + 360) % 360, s, l];
}
export function fromHsl([h, s, l]) {
  h = ((h % 360) + 360) % 360; s = Math.max(0, Math.min(1, s)); l = Math.max(0, Math.min(1, l));
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return toHex([r, g, b].map((v) => (v + m) * 255));
}
export const mixHex = (a, b, t = 0.5) => { const x = rgb(a), y = rgb(b); return toHex(x.map((v, i) => v + (y[i] - v) * t)); };
export const lumaOf = (hex) => { const [r, g, b] = rgb(hex); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; };
const far = (a, b) => { const x = rgb(a), y = rgb(b); return Math.sqrt(x.reduce((s, v, i) => s + (v - y[i]) ** 2, 0)); };

/** Colours as they are painted on a small part (a hand, an inlay, a stitch): clear and saturated, so they read at a glance. */
export const ACCENTS = {
  white: '#f6f5f0', 'off-white': '#efece3', ivory: '#efe8d6', cream: '#efe6cf', bone: '#e9e2cf', black: '#101114', jet: '#0a0a0c', grey: '#8a8d92', gray: '#8a8d92', silver: '#c8cacd', charcoal: '#33363b', anthracite: '#2f3136',
  red: '#d2232a', scarlet: '#e0301e', crimson: '#b3142c', cherry: '#b81d33', burgundy: '#6b1626', wine: '#5a1a28', maroon: '#5e1a24', oxblood: '#4a1216', coral: '#f0705a', salmon: '#f08f72', rust: '#a8461f', terracotta: '#b8583c', brick: '#9c3b2a',
  orange: '#f07a1c', tangerine: '#f58a2b', 'burnt orange': '#c2581a', amber: '#f0a81e', peach: '#f5b896', apricot: '#f0a56b', copper: '#b86a3c', bronze: '#a9783f',
  yellow: '#f2c81e', lemon: '#f5e04a', mustard: '#c99a2a', gold: '#d4af37', honey: '#d9982e', champagne: '#e2cd9a', sand: '#d6c19a', beige: '#d9cbb0', khaki: '#8a8458', tan: '#b08b5e', cognac: '#9a5b2e', caramel: '#a8703a', brown: '#5a3a26', chocolate: '#3e2618', coffee: '#4f3524', tobacco: '#6b4a2b',
  green: '#1f9a4c', emerald: '#0f8a5a', 'forest green': '#1f5a2c', 'racing green': '#0f4a32', 'british racing green': '#0f4a32', 'bottle green': '#12503a', olive: '#6a6d2c', lime: '#9fd41e', mint: '#9fe0bf', sage: '#8a9a7b', pistachio: '#a9c58a', jade: '#1fa87a', 'neon green': '#39ff14', 'army green': '#4b5a2a',
  teal: '#1f8f8a', turquoise: '#2fc4b8', aqua: '#5fd4cc', cyan: '#1fc0e0', petrol: '#0f5c6c', tiffany: '#7fd8cf',
  blue: '#2456c8', navy: '#1c2f63', midnight: '#101a33', 'royal blue': '#1f3fbf', cobalt: '#1d47c8', 'electric blue': '#1470ff', 'sky blue': '#6fb4ee', 'baby blue': '#a9cbf0', 'powder blue': '#b4cde0', 'ice blue': '#bfe0f0', 'light blue': '#8fc4f0', 'dark blue': '#142a6a', denim: '#3b5b8c', azure: '#2f8fe0', indigo: '#3a2f9a',
  purple: '#7a3fc0', violet: '#6a3fd0', lavender: '#b0a0e0', lilac: '#c8aae0', plum: '#6a2a5a', aubergine: '#3f1c3a', mauve: '#a87aa0', amethyst: '#8a4fc8',
  pink: '#ee6fa8', 'hot pink': '#ff3f9a', 'baby pink': '#f5b8cf', rose: '#e0789a', blush: '#f0c4c8', fuchsia: '#e02a9a', magenta: '#d81e8a', 'dusty pink': '#c99a9d',
};
/** Likenesses people say instead of a colour name. */
const LIKE = [
  [/\b(sea|ocean|caribbean)\b/, '#1f7fa8'], [/\bsky\b/, '#6fb4ee'], [/\b(grass|lawn|leaf|leaves)\b/, '#3f9a3a'], [/\b(blood|ferrari|fire ?engine|tomato)\b/, '#c4161c'], [/\b(sun|sunflower|taxi|banana)\b/, '#f2c81e'],
  [/\b(sunset|flame|fire)\b/, '#f0621e'], [/\b(snow|milk|paper|teeth|tooth|bone)\b/, '#f6f5f0'], [/\b(night|coal|ink)\b/, '#101218'], [/\b(barbie|bubble ?gum|flamingo)\b/, '#f25fa8'], [/\b(wine|merlot)\b/, '#5a1a28'],
  [/\b(lagoon|pool)\b/, '#2fc4c8'], [/\b(desert|dune)\b/, '#d6b98a'], [/\b(forest|pine|jungle)\b/, '#1f5a2c'], [/\b(lavender field|lavender)\b/, '#b0a0e0'], [/\b(tiffany)\b/, '#7fd8cf'], [/\b(zombie|slime|toxic|radioactive)\b/, '#8fd41e'],
  [/\b(chocolate|cocoa)\b/, '#3e2618'], [/\b(cherry|cherries)\b/, '#b81d33'], [/\b(orange|carrot|pumpkin)\b/, '#f07a1c'], [/\b(lemon)\b/, '#f5e04a'], [/\b(plum|grape)\b/, '#6a2a7a'], [/\b(steel|concrete|storm)\b/, '#7a8087'],
];
const NAMES = Object.keys(ACCENTS).sort((a, b) => b.length - a.length);
const MODS = [
  [/\b(very |really |super )?(light|pale|soft|pastel)\b/, (h) => { const [a, s, l] = toHsl(h); return fromHsl([a, s * 0.75, Math.min(0.92, l + (1 - l) * 0.45)]); }],
  [/\b(very |really |super )?(dark|deep)\b/, (h) => { const [a, s, l] = toHsl(h); return fromHsl([a, Math.min(1, s * 1.05), l * 0.55]); }],
  [/\b(neon|fluorescent|fluo|electric|vivid|bright|hot|loud|wild)\b/, (h) => { const [a, s, l] = toHsl(h); return s < 0.08 ? h : fromHsl([a, 1, Math.max(0.45, Math.min(0.6, l))]); }],
  [/\b(dusty|muted|matte?|faded|smoky)\b/, (h) => { const [a, s, l] = toHsl(h); return fromHsl([a, s * 0.5, l]); }],
];

/**
 * Every colour named in these words, in the order said: [{ hex, name, index, len, before, after }].
 * `accent` picks the saturated small-part value of a name; without it the caller's own table (`table`) is used first.
 */
export function coloursIn(text, { table = null } = {}) {
  // "tiffany blue", "robin egg blue" are one colour, a pale blue-green, never plain blue
  const words = String(text ?? '').toLowerCase().replace(/\btiffany[ -]blue\b/g, 'tiffany     ').replace(/\brobin.?s?[ -]egg(?:[ -]blue)?\b/g, (m) => 'tiffany'.padEnd(m.length));
  let rest = words;
  const found = [];
  const blank = (i, n) => { rest = `${rest.slice(0, i)}${' '.repeat(n)}${rest.slice(i + n)}`; };
  for (const m of [...rest.matchAll(/#([0-9a-f]{6}|[0-9a-f]{3})\b/g)]) { found.push({ hex: hexOf(m[0]), name: nameOf(hexOf(m[0])), index: m.index, len: m[0].length }); }
  for (const f of found) blank(f.index, f.len);
  for (const m of [...rest.matchAll(/\b(?:like|as|colou?r of) (?:the |a |an )?([a-z]+(?: [a-z]+)?)/g)]) {
    const hit = LIKE.find(([re]) => re.test(m[1]));
    if (hit && !NAMES.some((n) => new RegExp(`^${n}\\b`).test(m[1]) && !['orange', 'lemon', 'cherry', 'plum', 'chocolate', 'wine', 'lavender', 'tiffany'].includes(n))) { found.push({ hex: hit[1], name: nameOf(hit[1]), index: m.index, len: m[0].length }); blank(m.index, m[0].length); }
  }
  for (const name of NAMES) {
    const re = new RegExp(`\\b${name}\\b`, 'g');
    let m;
    while ((m = re.exec(rest))) {
      let hex = table?.[name] ?? ACCENTS[name], at = m.index, len = name.length;
      const lead = rest.slice(Math.max(0, at - 18), at);
      for (const [mre, fn] of MODS) { const mm = lead.match(new RegExp(`${mre.source} $`)); if (mm) { hex = fn(hex); at -= mm[0].length; len += mm[0].length; break; } }
      found.push({ hex, name: len > name.length ? `${words.slice(at, at + len).trim()}` : name, index: at, len });
      blank(at, len);
    }
  }
  return found.sort((a, b) => a.index - b.index).map((f) => ({ ...f, before: words.slice(Math.max(0, f.index - 40), f.index), after: words.slice(f.index + f.len, f.index + f.len + 40) }));
}
/** The one colour these words name, or ''. */
export const colourOf = (text, opts) => coloursIn(text, opts)[0]?.hex ?? '';

/** A plain name for any colour: the nearest named colour, with "dark" or "light" when it is clearly off it. */
export function nameOf(hex) {
  if (!isHex(hex)) return String(hex ?? '');
  const h = hex.toLowerCase();
  const skip = ['gray', 'cream', 'racing green', 'jet', 'off-white', 'bone', 'tiffany', 'amethyst', 'jade', 'azure', 'brick', 'amber', 'indigo', 'mauve'];
  const [name] = Object.entries(ACCENTS).filter(([n]) => !skip.includes(n)).map(([n, v]) => [n, far(h, v)]).sort((a, b) => a[1] - b[1])[0];
  const light = rgb(h).reduce((s, v) => s + v, 0) - rgb(ACCENTS[name]).reduce((s, v) => s + v, 0);
  return `${light < -70 ? 'dark ' : light > 70 ? 'light ' : ''}${name}`;
}
/** "purple (#7a3fc0)": how a free colour is written for the watchmaker. */
export const colourLabel = (hex) => (isHex(hex) ? `${nameOf(hex)} (${hex.toLowerCase()})` : '');

/** Lighter or darker by one step, keeping the hue. */
export const lighter = (hex, by = 0.14) => { const [h, s, l] = toHsl(hex); return fromHsl([h, s, Math.min(0.95, l + by)]); };
export const darker = (hex, by = 0.14) => { const [h, s, l] = toHsl(hex); return fromHsl([h, s, Math.max(0.05, l - by)]); };
const spin = (hex, deg, sat, lit) => { const [h, s, l] = toHsl(hex); return fromHsl([h + deg, sat ?? Math.max(s, 0.55), lit ?? Math.max(0.35, Math.min(0.6, l))]); };

/**
 * Real colour harmony around one colour. Each scheme is a list of colours that sit well together:
 * complementary (opposite), split (the two beside the opposite), triad (three evenly spaced), analogous (neighbours), tetrad (four).
 */
export function harmony(hex, scheme = 'complementary') {
  const base = isHex(hex) ? hex : '#2456c8';
  const key = spin(base, 0);
  if (scheme === 'split') return [key, spin(base, 150), spin(base, 210)];
  if (scheme === 'triad') return [key, spin(base, 120), spin(base, 240)];
  if (scheme === 'analogous') return [key, spin(base, 30), spin(base, -30)];
  if (scheme === 'tetrad') return [key, spin(base, 90), spin(base, 180), spin(base, 270)];
  if (scheme === 'mono') return [key, lighter(key, 0.22), darker(key, 0.2)];
  return [key, spin(base, 180)];
}
/** A full rainbow of n colours, for a graded stone run. */
export const rainbow = (n, sat = 0.85, lit = 0.52) => Array.from({ length: Math.max(1, n) }, (_, i) => fromHsl([(i * 360) / Math.max(1, n), sat, lit]));
/** n colours graded from one to another. */
export const gradient = (from, to, n) => Array.from({ length: Math.max(1, n) }, (_, i) => mixHex(from, to, n > 1 ? i / (n - 1) : 0));
/** How far apart two colours are, 0 to about 440. */
export const colourDistance = far;
/** Short, smart suggestions beside a colour already on the watch: its harmony partners and two shades. */
export function suggestionsFor(hex) {
  const base = isHex(hex) ? hex : '#2456c8';
  return [...new Set([lighter(base), darker(base), ...harmony(base, 'complementary').slice(1), ...harmony(base, 'triad').slice(1), '#f6f5f0', '#101114'])].slice(0, 7).map((h) => ({ hex: h, name: nameOf(h) }));
}
