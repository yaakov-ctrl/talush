// The ground a watch stands on borrows a soft colour from the watch itself: its dial, else its strap, else its metal.
// The page's stylesheet turns the hue and strength into a tile colour for light and dark.
import { CASE_MATERIALS } from '../catalog.js';

/** Studio photographs flat-fielded to a white backdrop (img/watches/flat/<id>-480.webp and -900.webp), so they sit on any ground. */
export const FLAT = new Set(['dive', 'dress', 'field', 'travel', 'chrono', 'salon', 'open-lantern', 'river-of-night', 'winter-bearing', 'kelp-cathedral',
  'lagoon-noon', 'gilded-lift', 'jade-foyer', 'blue-interval', 'copper-terminus', 'wireless-hour', 'pomegranate', 'terracotta-noon']);
export const flatPhoto = (id) => (FLAT.has(id) ? { src: `img/watches/flat/${id}-480.webp`, srcset: `img/watches/flat/${id}-480.webp 480w, img/watches/flat/${id}-900.webp 896w`, width: 896, height: 1200 } : null);

const NAMED = { blue: [214, 60], green: [150, 45] }; // a coloured bezel
const METAL = { 'gold-yellow': [44, 75], 'gold-rose': [16, 70], bronze: [28, 60], 'forged-carbon': [252, 30], ceramic: [230, 22] };
const BARE = ['bracelet', 'milanese']; // bands that take the case's colour, not their own

function hsl(hex) {
  const m = /^#([0-9a-f]{6})$/i.exec(String(hex ?? ''));
  if (!m) return null;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  if (!d) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: (h * 60 + 360) % 360, s, l };
}
const coloured = (c) => c && c.s >= 0.22 && c.l >= 0.1 && c.l <= 0.9;

/** @returns {{h:number, s:number}} hue in degrees and strength in percent */
export function tintOf(design = {}) {
  const dial = hsl(design.dialColor), strap = BARE.includes(design.strap) ? null : hsl(design.strapColor);
  const metal = Object.hasOwn(METAL, design.caseMaterial) ? METAL[design.caseMaterial] : null;
  if (coloured(dial)) return { h: Math.round(dial.h), s: Math.round(42 + dial.s * 30) };
  if (Object.hasOwn(NAMED, design.bezelColor)) return { h: NAMED[design.bezelColor][0], s: NAMED[design.bezelColor][1] };
  if (metal && (design.caseMaterial.startsWith('gold') || design.caseMaterial === 'bronze')) return { h: metal[0], s: metal[1] };
  if (coloured(strap)) return { h: Math.round(strap.h), s: Math.round(40 + strap.s * 28) };
  if (metal) return { h: metal[0], s: metal[1] };
  const steel = hsl(Object.hasOwn(CASE_MATERIALS, design.caseMaterial) ? CASE_MATERIALS[design.caseMaterial].color : null);
  return { h: steel && steel.s > 0.05 ? Math.round(steel.h) : 214, s: 24 };
}

/** Give a node the watch's ground. */
export function ground(node, design) {
  const { h, s } = tintOf(design);
  node.style.setProperty('--h', String(h));
  node.style.setProperty('--s', `${s}%`);
  return node;
}
