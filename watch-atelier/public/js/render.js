// SVG renderers. 1 unit = 1 mm, so proportions are true. Only normalized catalog values reach the markup.
// Light comes from the upper left. No filters and no external assets: depth is built from
// gradients, small patterns and facets, so a page of a dozen watches stays quick.
import { hourLayout, dialObstacles, numeralPaint } from './hourmarks.js'; // hour numerals: one layout for the drawing and the 3D model
import { movementArt } from './movementart.js'; // the movement behind a glass back, per calibre
import { subdialArt } from './subdialart.js'; // small dials
import { CASE_MATERIALS, GEMS, OPTIONS, CALIBERS, BEZELS, SHAPES } from './catalog.js';
import { gemSvg } from './gems.js'; // gems: a cut stone, facet by facet
import { derive, normalize } from './engine.js';
import { markerMakeOf, dateHour } from './catalog.js';
import { buckleOf, buckleWidthOf } from './catalog.js';
import { frontMarks } from './personalart.js';
import { movementTurn } from './consequences.js'; // knock-on effects: how far the movement is turned for the crown
import { detailLayers, drawnView, openTones, textOf, userAttr } from './details.js'; // free design: any colour on any part, placed details, editable texts
import { nameOf as freeColourName } from './colours.js';

let serial = 0; // gradient ids must be unique across many watches on one page
const f = (n) => Math.round(n * 100) / 100;
const rad = (deg) => (deg * Math.PI) / 180;
const rgb = (hex) => { const n = parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const mix = (from, to, t) => {
  const a = rgb(from), b = rgb(to), k = Math.min(1, Math.max(0, t));
  return `#${a.map((v, i) => Math.round(v + (b[i] - v) * k).toString(16).padStart(2, '0')).join('')}`;
};
const shade = (hex, amt) => mix(hex, amt > 0 ? '#ffffff' : '#000000', Math.abs(amt));
const dark0 = (hex) => { const n = parseInt(hex.slice(1), 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255 <= 0.55; };
const luma = (hex) => { const [r, g, b] = rgb(hex); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; };
/** Small repeatable random source, so a design always draws the same way. */
const noise = (seed) => () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const at = (r, deg) => [f(r * Math.sin(rad(deg))), f(-r * Math.cos(rad(deg)))];
const stops = (list) => list.map(([o, col, op]) => `<stop offset="${o}" stop-color="${col}"${op == null ? '' : ` stop-opacity="${op}"`}/>`).join('');

const HANDS = openTones({ silver: '#dfe2e8', gold: '#d9b565', black: '#1d1d22', blued: '#27479c', white: '#f4f2ea', 'blue-painted': '#2f62c8' }); // free design: a '#rrggbb' key is that colour itself
const BEZEL_INK = openTones({ black: '#0e0f12', blue: '#13306a', green: '#0f4330' });
const LUME = openTones({ none: null, c3: '#dcecc0', bgw9: '#d5f0f4', cream: '#e7d3a1' });
const SANS = "'Hanken Grotesk', Futura, sans-serif";
const SERIF = 'Newsreader, Garamond, serif';
const HEBREW_SERIF = "'Frank Ruhl Libre', 'David Libre', David, 'Times New Roman', serif";
// by hour, twelve first
const HEBREW = ['\u05d9\u05d1', '\u05d0', '\u05d1', '\u05d2', '\u05d3', '\u05d4', '\u05d5', '\u05d6', '\u05d7', '\u05d8', '\u05d9', '\u05d9\u05d0'];

const caseColor = (d) => d.caseTint || (d.coating === 'dlc-black' ? '#2c2d32' : d.coating === 'pvd-gold' ? '#d2ad58' : d.coating === 'pvd-rose' ? '#d39c82' : CASE_MATERIALS[d.caseMaterial].color);

/** How a metal answers the light: `hi`/`lo` are reflection tones at strength 0..1. */
function metalFor(d) {
  const base = caseColor(d);
  const warm = rgb(base)[0] - rgb(base)[2] > 40, dim = luma(base) < 0.3;
  const hiTo = warm ? '#fff6da' : dim ? '#c9ced8' : '#ffffff';
  const loTo = warm ? '#2a1804' : '#07080b';
  // free design: a coloured coating shows its colour, not a mirror: ceramic coatings and anodising are matt, lacquer and coloured PVD a little glossier
  const [hi, lo] = d.caseTint ? (['lacquer', 'pvd'].includes(d.caseTintKind) ? [0.36, 0.26] : [0.2, 0.2]) : { polished: [0.9, 0.7], mixed: [0.78, 0.55], brushed: [0.52, 0.36], beadblast: [0.2, 0.18] }[d.caseFinish];
  return {
    base, hi, lo, finish: d.caseFinish,
    light: (t) => mix(base, hiTo, t * hi * (dim ? 0.7 : 1)),
    dark: (t) => mix(base, loTo, t * lo),
    tone(v) { return v >= 0 ? this.light(v) : this.dark(-v); },
  };
}

/** Outline of a case or dial: half width a, half height b. */
function outline(shape, a, b, attrs) {
  if (shape === 'round') return `<circle r="${f(a)}" ${attrs}/>`;
  const P = (x, y) => `${f(a * x)} ${f(b * y)}`;
  let p;
  if (shape === 'cushion') p = `M ${P(-0.62, -1)} C ${P(-0.2, -1.04)} ${P(0.2, -1.04)} ${P(0.62, -1)} Q ${P(1, -1)} ${P(1, -0.62)} C ${P(1.04, -0.2)} ${P(1.04, 0.2)} ${P(1, 0.62)} Q ${P(1, 1)} ${P(0.62, 1)} C ${P(0.2, 1.04)} ${P(-0.2, 1.04)} ${P(-0.62, 1)} Q ${P(-1, 1)} ${P(-1, 0.62)} C ${P(-1.04, 0.2)} ${P(-1.04, -0.2)} ${P(-1, -0.62)} Q ${P(-1, -1)} ${P(-0.62, -1)} Z`;
  else if (shape === 'tonneau') p = `M ${P(-0.78, -0.965)} Q ${P(0, -1.035)} ${P(0.78, -0.965)} C ${P(1.08, -0.5)} ${P(1.08, 0.5)} ${P(0.78, 0.965)} Q ${P(0, 1.035)} ${P(-0.78, 0.965)} C ${P(-1.08, 0.5)} ${P(-1.08, -0.5)} ${P(-0.78, -0.965)} Z`;
  else return `<rect x="${f(-a)}" y="${f(-b)}" width="${f(a * 2)}" height="${f(b * 2)}" rx="${f(a * (shape === 'square' ? 0.2 : 0.13))}" ${attrs}/>`;
  return `<path d="${p}" ${attrs}/>`;
}

/** Points evenly spaced along a shaped outline, for stone setting. */
function walk(shape, a, b) {
  const curve = (p0, p1, p2, p3) => Array.from({ length: 24 }, (_, i) => {
    const t = i / 24, m = 1 - t;
    return [0, 1].map((k) => (m ** 3 * p0[k] + 3 * m * m * t * p1[k] + 3 * m * t * t * p2[k] + t ** 3 * p3[k]) * (k ? b : a));
  });
  // rounded corners, so stones and flutes sit on the metal and not beyond it
  const k = a * (shape === 'square' ? 0.2 : 0.13);
  const corner = (cx, cy, from) => Array.from({ length: 6 }, (_, i) => [cx + k * Math.cos(from + (i * Math.PI) / 10), cy + k * Math.sin(from + (i * Math.PI) / 10)]);
  const points = shape === 'tonneau'
    ? [
      ...curve([-0.78, -0.965], [-0.26, -1.012], [0.26, -1.012], [0.78, -0.965]),
      ...curve([0.78, -0.965], [1.08, -0.5], [1.08, 0.5], [0.78, 0.965]),
      ...curve([0.78, 0.965], [0.26, 1.012], [-0.26, 1.012], [-0.78, 0.965]),
      ...curve([-0.78, 0.965], [-1.08, 0.5], [-1.08, -0.5], [-0.78, -0.965]),
    ]
    : [[0, -b], ...corner(a - k, k - b, -Math.PI / 2), ...corner(a - k, b - k, 0), ...corner(k - a, b - k, Math.PI / 2), ...corner(k - a, k - b, Math.PI)];
  points.push(points[0]);
  const lengths = points.slice(1).map((p, i) => Math.hypot(p[0] - points[i][0], p[1] - points[i][1]));
  const total = lengths.reduce((sum, l) => sum + l, 0);
  return (share) => {
    let left = (share % 1) * total, i = 0;
    while (i < lengths.length - 1 && left > lengths[i]) left -= lengths[i++];
    const t = lengths[i] ? left / lengths[i] : 0;
    return [0, 1].map((k) => f(points[i][k] + (points[i + 1][k] - points[i][k]) * t));
  };
}

/** Annular sectors coloured by angle: the conic sheen SVG has no gradient for. */
function sweep(r0, r1, paint, n = 90) {
  let s = '';
  const step = 360 / n;
  for (let i = 0; i < n; i++) {
    const t0 = i * step, t1 = t0 + step + 0.5;
    const [ax, ay] = at(r1, t0), [bx, by] = at(r1, t1), [cx, cy] = at(r0, t1), [dx, dy] = at(r0, t0);
    s += `<path d="M ${ax} ${ay} A ${f(r1)} ${f(r1)} 0 0 1 ${bx} ${by} L ${cx} ${cy} A ${f(r0)} ${f(r0)} 0 0 0 ${dx} ${dy} Z" ${paint(t0 + step / 2)}/>`;
  }
  return s;
}
// Reflection pattern of a turned metal ring: bright toward the lamp and opposite it, dark between.
const glint = (deg) => {
  const v = 0.62 * Math.cos(rad(2 * (deg - 322))) + 0.22 * Math.cos(rad(deg - 322)) + 0.24 * Math.cos(rad(5 * deg + 40));
  return Math.sign(v) * Math.min(1, Math.abs(v)) ** 0.8;
};

// ---------- shared small parts ----------
const TINT = openTones({ silver: '#d5d8de', gilt: '#d8b566', black: '#1c1c22', white: '#f4f2ea', blue: '#27479c' });
const BRIDGE = openTones({ rhodium: '#bfc3ca', gilt: '#cfa95a', rose: '#d0957a', black: '#3a3c44', blue: '#2a4a98' });
const CHAPTER = openTones({ silver: '#d6d8dc', gilt: '#d6b466', black: '#141418', white: '#f1ebda', blue: '#1b3263' });
const STONE_ART = { onyx: '#0c0c0f', lapis: '#1d3a86', malachite: '#0f6b4a' };

/** A brilliant of radius 1, seen from the table, to be scaled into place. */
function brilliant(id, gem, seat) {
  const oct = (rr, turn) => Array.from({ length: 8 }, (_, k) => at(rr, k * 45 + turn));
  const outer = oct(1, 0), table = oct(0.52, 22.5);
  let g = `<circle r="1.12" fill="${seat}"/><circle r="1" fill="${gem}"/>`;
  for (let k = 0; k < 8; k++) {
    const next = (k + 1) % 8;
    const v = [0.75, -0.35, 0.3, -0.5, 0.1, -0.2, 0.55, -0.15][k];
    g += `<path d="M ${outer[k]} L ${outer[next]} L ${table[k]} Z" fill="${v > 0 ? '#fff' : '#000'}" opacity="${Math.abs(v)}"/><path d="M ${table[k]} L ${outer[next]} L ${table[next]} Z" fill="${v > 0 ? '#000' : '#fff'}" opacity="${f(Math.abs(v) * 0.6)}"/>`;
  }
  g += `<path d="M ${table.join(' L ')} Z" fill="${shade(gem, 0.15)}" opacity=".85"/><path d="M ${table[5]} L ${table[6]} L ${table[7]} L 0,0 Z" fill="#fff" opacity=".8"/><circle cx="-.3" cy="-.34" r=".13" fill="#fff"/>`;
  return `<g id="${id}">${g}</g>`;
}
const place = (id, x, y, r) => `<use href="#${id}" transform="translate(${f(x)} ${f(y)}) scale(${f(r)})"/>`;

// ---------- hand engraving ----------
// One repeat of each motif: 6 units long, 3 high, centred on the origin.
const MOTIFS = {
  scroll: 'M -3 .5 C -2 1.5 .6 1.6 1.1 .1 C 1.6 -1.3 -.4 -1.8 -.9 -.6 C -1.2 .3 0 .7 .3 0 M -2.6 .8 C -2.6 -.6 -1.7 -1.4 -.6 -1.4 M -1.9 1.1 C -1.6 .3 -1.9 -.3 -2.4 -.4 M 1.1 .1 C 1.6 1.1 2.4 1.2 3 .5 M 1.5 -1.3 C 2.3 -1.4 2.9 -.8 2.6 -.2 C 2.3 .2 1.8 -.1 2 -.5',
  geometric: 'M -3 0 L -1.5 -1.3 L 0 0 L 1.5 -1.3 L 3 0 L 1.5 1.3 L 0 0 L -1.5 1.3 Z M -1.5 -.55 L -.9 0 L -1.5 .55 L -2.1 0 Z M 1.5 -.55 L 2.1 0 L 1.5 .55 L .9 0 Z',
  floral: 'M 0 -.35 C -.9 -1.9 .9 -1.9 0 -.35 M .33 -.11 C 1.4 -1.5 2 .2 .33 -.11 M .21 .28 C 1.9 .8 .5 1.9 .21 .28 M -.21 .28 C -.5 1.9 -1.9 .8 -.21 .28 M -.33 -.11 C -2 .2 -1.4 -1.5 -.33 -.11 M -3 0 C -2.6 .9 -1.8 .9 -1.4 .3 M 3 0 C 2.6 -.9 1.8 -.9 1.4 -.3 M -2.6 .1 C -2.6 -1.1 -1.8 -1.2 -1.7 -.8 C -1.8 -.2 -2.2 .1 -2.6 .1 M 2.6 -.1 C 2.6 1.1 1.8 1.2 1.7 .8 C 1.8 .2 2.2 -.1 2.6 -.1 M 0 0 h .01',
  waves: 'M -3 -.6 C -2 -1.8 -1 -1.8 0 -.6 C 1 .6 2 .6 3 -.6 M -3 .3 C -2 -.9 -1 -.9 0 .3 C 1 1.5 2 1.5 3 .3 M -3 1.2 C -2 0 -1 0 0 1.2 M -1.1 -1.1 c -.6 .1 -.7 .9 -.1 .9',
};
/** Cut lines laid twice: the lit lip first, then the groove, so the light stays upper left. */
const incise = (id, M, w = 0.17) => `<use href="#${id}" transform="translate(.09 .12)" fill="none" stroke="${M.light(1)}" stroke-width="${f(w * 1.1)}" stroke-linecap="round" opacity=".85"/><use href="#${id}" fill="none" stroke="${M.dark(1)}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" opacity=".9"/>`;
/** The motif repeated round a closed outline; `spot(share)` gives the point. */
function motifRing(id, motif, spot, length, band) {
  const k = Math.max(0.12, Math.min(1.15, band / 3.3));
  const n = Math.max(8, Math.round(length / (6 * k)));
  const sx = length / n / 6;
  let g = '';
  for (let i = 0; i < n; i++) {
    const [px, py] = spot((i + 0.5) / n), [qx, qy] = spot((i + 0.55) / n), [ox, oy] = spot((i + 0.45) / n);
    const turn = (Math.atan2(qy - oy, qx - ox) * 180) / Math.PI;
    g += `<path transform="translate(${px} ${py}) rotate(${f(turn)}) scale(${f(sx)} ${f(k)})" d="${MOTIFS[motif]}" vector-effect="non-scaling-stroke"/>`;
  }
  // non-scaling strokes would be in screen pixels, so the attribute is removed again
  return `<g id="${id}">${g.replaceAll(' vector-effect="non-scaling-stroke"', '')}</g>`;
}

// ---------- Breguet numerals, drawn: a 10 x 16 cell, hairlines and swelled strokes ----------
const BREGUET = {
  0: ['M 5 1 C 0 1 0 15 5 15 C 10 15 10 1 5 1', 'M 2 4.8 C 1 7 1 10 2.1 11.8 M 8 4.2 C 9 6 9 9 7.9 11.2'],
  1: ['M 2.2 4.6 Q 4.8 3.4 6 1 M 3.2 15 H 8.4', 'M 5.9 1.6 C 5.6 6 5.6 10 5.8 14.6'],
  2: ['M 1.9 4.4 C 2 .2 8.9 -.2 8.8 4.6 C 8.8 8 3.6 10.4 1.6 14.8', 'M 7.7 2.4 C 9.3 4.6 8 7.2 5.6 9.4 M 2.4 14.2 C 4.6 12.6 6 16.4 9 13.6'],
  3: ['M 2 3 C 3.8 0 8.8 .4 8.4 4.2 C 8.2 6.8 6 7.6 4 7.8 C 10.4 7.4 10.2 15.6 4.8 15.2 C 3 15.2 1.8 14.2 2 13', 'M 7.6 2.2 C 8.8 4 8 6 6.6 7 M 7.4 8.8 C 9.4 10.4 9 13.6 6.8 14.8'],
  4: ['M 7 1 L 1 11 H 9.6 M 4.6 15 H 9', 'M 7 2 V 14.6'],
  5: ['M 8.6 1.4 C 6 2.8 4.6 1.2 3 1.4 L 2.2 7.6 C 4.6 5.4 9 6.6 8.9 10.8 C 8.8 15.4 3.6 16.4 1.8 13.6', 'M 7.6 8 C 9.4 10 8.8 13.4 6.6 14.6 M 3.4 1.8 C 5 2.6 6.6 2.4 8 1.8'],
  6: ['M 8.4 1.6 C 3.4 2.6 1.4 7 1.6 10.6 C 2 17 9.2 16.4 8.9 11 C 8.6 6.6 3.4 6.4 2 9.6', 'M 4.6 3.6 C 2.6 5.8 1.6 8.4 1.8 11.4 M 7.8 9 C 9 10.6 8.8 12.8 7.6 14'],
  7: ['M 1.6 4.6 L 1.8 1.4 M 9 1.4 C 6 6 4.2 10 4.6 15', 'M 1.8 2.8 C 3.6 .4 6 3.8 8.6 1.6'],
  8: ['M 5 1 C 1 1 1 7 5 8 C 10 9.4 9.6 15 5 15 C .4 15 0 9.4 5 8 C 9 7 9 1 5 1', 'M 2.8 3.4 C 2.8 6.6 7.8 9.4 7.8 12.4'],
};
BREGUET[9] = BREGUET[6];
function breguet(value, x, y, size, paint) {
  const chars = String(value).split(''), adv = chars.map((ch) => (ch === '1' ? 7.6 : 10));
  const k = size / 14.5;
  let left = -adv.reduce((s, v) => s + v, 0) / 2, g = '';
  chars.forEach((ch, i) => {
    const [thin, thick] = BREGUET[ch], shift = ch === '1' ? -1.2 : 0;
    const flip = ch === '9' ? ' rotate(180 5 8)' : '';
    g += `<g transform="translate(${f(left + shift)} -8)${flip}"><path d="${thin}" stroke-width="1.15"/><path d="${thick}" stroke-width="2.35"/></g>`;
    left += adv[i];
  });
  return `<g transform="translate(${f(x)} ${f(y)}) scale(${f(k)}) skewX(-9)" fill="none" stroke="${paint}" stroke-linecap="round" stroke-linejoin="round">${g}</g>`;
}

// ---------- the openworked movement ----------
const polar = (cx, cy, r, deg) => [f(cx + r * Math.sin(rad(deg))), f(cy - r * Math.cos(rad(deg)))];
/** A toothed wheel with curved crossings. */
function wheel(cx, cy, r, { teeth, fill, edge, spokes = 5, turn = 0, fine = true }) {
  const n = fine ? teeth : Math.round(teeth / 2), tooth = r * 0.075;
  let p = '';
  for (let i = 0; i < n; i++) {
    const a0 = turn + (i * 360) / n, w = 360 / n;
    p += `${i ? 'L' : 'M'} ${polar(cx, cy, r - tooth, a0)} L ${polar(cx, cy, r, a0 + w * 0.22)} L ${polar(cx, cy, r, a0 + w * 0.48)} L ${polar(cx, cy, r - tooth, a0 + w * 0.7)} `;
  }
  const circle = (rr) => `M ${f(cx - rr)} ${f(cy)} a ${f(rr)} ${f(rr)} 0 1 0 ${f(2 * rr)} 0 a ${f(rr)} ${f(rr)} 0 1 0 ${f(-2 * rr)} 0 Z`;
  let g = `<path d="${p}Z ${circle(r * 0.72)}" fill="${fill}" fill-rule="evenodd" stroke="${edge}" stroke-width=".06"/>`;
  g += `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(r * 0.81)}" fill="none" stroke="#fff" stroke-width=".09" opacity=".45"/>`;
  for (let i = 0; i < spokes; i++) {
    const a0 = turn + (i * 360) / spokes;
    const d = `M ${f(cx)} ${f(cy)} Q ${polar(cx, cy, r * 0.42, a0 + 24)} ${polar(cx, cy, r * 0.76, a0)}`;
    g += `<path d="${d}" fill="none" stroke="${edge}" stroke-width="${f(r * 0.13)}"/><path d="${d}" fill="none" stroke="${fill}" stroke-width="${f(r * 0.085)}"/>`;
  }
  return `${g}<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(r * 0.2)}" fill="${fill}" stroke="${edge}" stroke-width=".1"/><circle cx="${f(cx)}" cy="${f(cy)}" r="${f(r * 0.07)}" fill="#d9dce2" stroke="#33343a" stroke-width=".07"/>`;
}

/** An inward spiral from angle `from`, turning `dir` (1 or -1): the curl of a scroll. */
function curl(cx, cy, r, from, dir, sweepBy = 450) {
  let p = '';
  for (let i = 0; i <= 26; i++) {
    const t = i / 26;
    p += `${i ? 'L' : 'M'} ${polar(cx, cy, r * (1 - 0.7 * t), from + dir * sweepBy * t)} `;
  }
  return p;
}

function skeleton({ d, c, u, a, b, shaped, bShape, fine, ringW, arc, M }) {
  const url = (n) => `url(#${u}${n})`;
  const R = Math.min(a, b);
  const open = d.chapterRing === 'none' || arc ? R : R - ringW; // radius the openwork fills
  const base = BRIDGE[d.bridgeColor];
  const hi = mix(base, '#ffffff', d.bridgeColor === 'black' || d.bridgeColor === 'blue' ? 0.45 : 0.75);
  const lo = mix(base, '#000000', 0.58);
  const geo = (n, list) => `<linearGradient id="${u}${n}" gradientUnits="userSpaceOnUse" x1="${f(-R)}" y1="${f(-R)}" x2="${f(R)}" y2="${f(R)}">${stops(list)}</linearGradient>`;
  let defs = geo('sb', [[0, mix(base, '#ffffff', 0.4)], [0.22, base], [0.4, mix(base, '#000000', 0.22)], [0.56, mix(base, '#ffffff', 0.25)], [0.75, base], [1, mix(base, '#000000', 0.4)]])
    + geo('se', [[0, hi], [0.3, mix(base, '#ffffff', 0.3)], [0.5, lo], [0.72, hi], [1, lo]])
    + geo('sg', [[0, '#f6dfa0'], [0.35, '#c99f4c'], [0.6, '#8d6a2a'], [0.8, '#d9b361'], [1, '#6e501c']])
    + geo('ss', [[0, '#f0f1f4'], [0.4, '#a9adb6'], [0.65, '#73767f'], [1, '#b9bcc4']])
    + `<radialGradient id="${u}sj" cx=".35" cy=".3" r=".8">${stops([[0, '#ff8aa2'], [0.45, '#b31941'], [1, '#4a0419']])}</radialGradient>
    <radialGradient id="${u}sn" cx=".35" cy=".3" r=".85">${stops([[0, '#8fb4ff'], [0.45, '#2446a6'], [1, '#0a1440']])}</radialGradient>`;
  if (fine && d.bridgeFinish === 'grained') defs += `<pattern id="${u}sf" width="3" height=".42" patternUnits="userSpaceOnUse" patternTransform="rotate(-32)"><path d="M 0 .1 H 3" stroke="#fff" stroke-width=".06" opacity=".5"/><path d="M 0 .3 H 3" stroke="#000" stroke-width=".07" opacity=".4"/></pattern>`;
  if (fine && d.bridgeFinish === 'frosted') {
    const r = noise(881);
    let dots = '';
    for (let i = 0; i < 60; i++) dots += `<circle cx="${f(r() * 2)}" cy="${f(r() * 2)}" r=".075" fill="${i % 2 ? '#fff' : '#000'}" opacity=".42"/>`;
    defs += `<pattern id="${u}sf" width="2" height="2" patternUnits="userSpaceOnUse">${dots}</pattern>`;
  }
  const engraved = d.engravingMotif !== 'none' && d.engravingOn === 'movement';
  if (engraved) defs += `<pattern id="${u}se2" width="3.6" height="1.8" patternUnits="userSpaceOnUse" patternTransform="rotate(-24)"><path d="${MOTIFS[d.engravingMotif]}" transform="translate(1.8 .9) scale(.6)" fill="none" stroke="#fff" stroke-width=".3" opacity=".7"/><path d="${MOTIFS[d.engravingMotif]}" transform="translate(1.72 .8) scale(.6)" fill="none" stroke="#000" stroke-width=".26" opacity=".75"/></pattern>`;

  const P = (x, y) => `${f(x * open)} ${f(y * open)}`;
  const xy = (deg, k) => [f(k * open * Math.sin(rad(deg))), f(-k * open * Math.cos(rad(deg)))];
  // the calibre's own layout: subdials keep their place, balance and barrel take what is free
  const subs = c.subdials.map((pos) => ((pos + movementTurn(d)) % 12) * 30); // knock-on effects: turned with the crown
  const clear = (list) => list.find((deg) => subs.every((s) => Math.abs(((deg - s + 540) % 360) - 180) > 50)) ?? list[0];
  const balDeg = clear([180, 222, 138]), barDeg = clear([292, 68, 248]);
  const [bx, by] = xy(balDeg, 0.54), br = open * 0.34;
  const [mx, my] = xy(barDeg, 0.5), mr = open * 0.34;
  const train = [[0, 0, 0.27, 64], [...xy(78, 0.43).map((v) => v / open), 0.23, 52], [...xy(128, 0.56).map((v) => v / open), 0.19, 44], [...xy(35, 0.6).map((v) => v / open), 0.16, 36]]
    .map(([x, y, r, teeth]) => [f(x * open), f(y * open), r * open, teeth]);

  // ---- depth: the pierced mainplate seen far below ----
  let s = `<circle r="${f(Math.max(a, b) * 1.5)}" fill="#0b0a09"/>`;
  let deep = '';
  for (let i = 0; i < 9; i++) deep += `M 0 0 Q ${polar(0, 0, open * 0.6, i * 40 + 34)} ${polar(0, 0, open, i * 40 + 12)} `;
  s += `<g fill="none" stroke="#4a4337" opacity=".85"><path d="${deep}" stroke-width="${f(open * 0.045)}"/><circle r="${f(open * 0.66)}" stroke-width="${f(open * 0.05)}"/><circle r="${f(open * 0.93)}" stroke-width="${f(open * 0.11)}"/></g>`;
  for (const [x, y, r] of [[-0.3, 0.42, 0.24], [0.42, -0.36, 0.28], [-0.12, -0.5, 0.2], [0.55, 0.3, 0.2], [-0.55, 0.28, 0.18]]) s += `<g opacity=".5">${wheel(f(x * open), f(y * open), r * open, { teeth: 36, fill: url('ss'), edge: '#1c1b19', spokes: 4, turn: x * 90, fine })}</g>`;

  // ---- going train and barrel ----
  const shadow = (cx, cy, r) => `<circle cx="${f(cx + 0.35)}" cy="${f(cy + 0.5)}" r="${f(r * 0.86)}" fill="none" stroke="#000" stroke-width="${f(r * 0.28)}" opacity=".4"/>`;
  for (let i = train.length - 1; i >= 0; i--) {
    const [x, y, r, teeth] = train[i];
    s += shadow(x, y, r) + wheel(x, y, r, { teeth, fill: url('sg'), edge: '#4a3410', spokes: i ? 4 : 5, turn: i * 23, fine });
  }
  s += shadow(mx, my, mr) + wheel(mx, my, mr, { teeth: 76, fill: url('ss'), edge: '#3b3d44', spokes: 0, fine });
  s += `<circle cx="${mx}" cy="${my}" r="${f(mr * 0.73)}" fill="${url('ss')}"/>`;
  // the coiled mainspring, seen through the barrel lid
  let coil = '';
  for (let i = 0; i <= 200; i++) coil += `${i ? 'L' : 'M'} ${polar(mx, my, mr * (0.2 + 0.5 * (i / 200)), i * 12.6)} `;
  s += `<path d="${coil}" fill="none" stroke="#33353d" stroke-width=".11" opacity=".8"/>`;
  s += wheel(mx, my, mr * 0.34, { teeth: 24, fill: url('ss'), edge: '#3b3d44', spokes: 0, fine });

  // ---- bridges: one union of strokes, so junctions flow into each other ----
  const paths = []; // [path, width as a share of the radius]
  const add = (p, w) => paths.push([p, w * open]);
  const bosses = [...train.map(([x, y]) => [x, y]), [mx, my]];
  if (d.bridgeStyle === 'scroll') {
    // foliate scrolls: each curl swells at its root and runs out to a fine eye
    const scroll = (cx, cy, r, from, dir, w, sweepBy = 440) => {
      add(curl(cx, cy, r, from, dir, sweepBy), w * 0.85);
      add(curl(cx, cy, r, from, dir, sweepBy).split('L').slice(0, 12).join('L'), w * 1.55);
    };
    for (let i = 0; i < 10; i++) {
      const deg = i * 36 + 18, [cx, cy] = xy(deg, 0.77), dir = i % 2 ? 1 : -1;
      if (Math.hypot(cx - bx, cy - by) < br * 0.85) continue;
      scroll(cx, cy, open * 0.2, deg, dir, 0.066);
      add(`M ${xy(deg, 0.96)} Q ${xy(deg + dir * 13, 0.95)} ${xy(deg + dir * 22, 0.76)}`, 0.05);
    }
    for (const [start, side] of [[barDeg, 1], [barDeg + 180, -1]]) add(`M ${xy(start - 62, 0.98)} C ${xy(start - 30, 0.55)} ${xy(start + 30, 0.95)} ${xy(start, 0.5)} S ${xy(start + side * 70, 0.3)} 0 0`, 0.082);
    add(`M 0 0 C ${P(0.05, -0.34)} ${P(-0.3, -0.34)} ${P(-0.25, -0.62)} S ${P(0.06, -0.92)} ${P(0, -0.98)}`, 0.09);
    add(`M 0 0 C ${P(0.3, -0.06)} ${P(0.3, -0.52)} ${P(0.62, -0.56)} S ${P(0.8, -0.56)} ${P(0.8, -0.6)}`, 0.088);
    add(`M 0 0 C ${P(0.2, 0.28)} ${P(0.62, 0.02)} ${P(0.97, 0.2)}`, 0.085);
    for (const [cx, cy, r, from, dir] of [[-0.14, -0.4, 0.16, 60, 1], [0.2, -0.4, 0.18, 300, -1], [0.4, -0.12, 0.15, 200, 1], [-0.34, 0.24, 0.16, 30, -1], [0.3, 0.36, 0.15, 330, 1], [-0.5, -0.12, 0.14, 120, -1]]) scroll(f(cx * open), f(cy * open), r * open, from, dir, 0.055);
  } else {
    // architectural openwork: tapered straight arms, a ribbed fan and two arcs
    for (const [x, y] of bosses.slice(1)) {
      const deg = (Math.atan2(x, -y) * 180) / Math.PI;
      add(`M 0 0 L ${x} ${y} L ${xy(deg + 24, 0.98)} M ${x} ${y} L ${xy(deg - 24, 0.98)}`, 0.065);
    }
    for (const k of [0.6, 0.76]) add(`M ${xy(34, 0.98)} Q ${xy(84, k - 0.3)} ${xy(134, 0.98)}`, 0.038);
    add(`M ${xy(318, 0.98)} A ${f(open * 0.9)} ${f(open * 0.9)} 0 0 1 ${xy(42, 0.98)}`, 0.05);
    add(`M ${xy(340, 0.98)} L 0 0 L ${xy(20, 0.98)}`, 0.052);
    add(`M ${xy(214, 0.98)} L ${xy(250, 0.42)} L 0 0`, 0.06);
  }
  // the frame that everything hangs from
  add(`M ${f(-open * 0.96)} 0 a ${f(open * 0.96)} ${f(open * 0.96)} 0 1 0 ${f(open * 1.92)} 0 a ${f(open * 0.96)} ${f(open * 0.96)} 0 1 0 ${f(-open * 1.92)} 0`, 0.085);
  // the balance sits in a round aperture, held by a rim
  add(`M ${f(bx - br * 1.12)} ${by} a ${f(br * 1.12)} ${f(br * 1.12)} 0 1 0 ${f(br * 2.24)} 0 a ${f(br * 1.12)} ${f(br * 1.12)} 0 1 0 ${f(-br * 2.24)} 0`, 0.042);
  const lay = (stroke, grow, extra = '') => paths.map(([p, w]) => `<path d="${p}" stroke="${stroke}" stroke-width="${f(Math.max(0.12, w + grow))}" ${extra}/>`).join('');
  const bev = Math.min(0.42, open * 0.028);
  s += `<g fill="none" stroke-linecap="round" stroke-linejoin="round">`;
  s += `<g transform="translate(.45 .7)" opacity=".5">${lay('#000', 0.15)}</g>`;
  s += lay('#100c06', 0.22) + lay(url('se'), 0) + lay(url('sb'), -2 * bev);
  if (fine && d.bridgeFinish !== 'polished') s += lay(url('sf'), -2 * bev - 0.05);
  if (engraved) s += lay(url('se2'), -2 * bev - 0.05);
  else if (d.bridgeFinish === 'polished') s += `<g transform="translate(-.08 -.1)" opacity=".5">${lay('#fff', 0, 'style="stroke-width:.11"')}</g>`;
  else if (d.bridgeStyle === 'scroll' && fine) s += lay(lo, 0, 'style="stroke-width:.09" opacity=".75"'); // chased midrib
  s += '</g>';

  const screw = (x, y, r, turn) => `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r * 1.4)}" fill="${lo}"/><circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="url(#${u}sn)" stroke="#070d2a" stroke-width=".07"/><path d="M ${polar(x, y, r * 0.85, turn)} L ${polar(x, y, r * 0.85, turn + 180)}" stroke="#050a22" stroke-width="${f(r * 0.28)}"/>`;
  const jewel = (x, y, r) => `<circle cx="${f(x + 0.2)}" cy="${f(y + 0.3)}" r="${f(r * 1.9)}" fill="#000" opacity=".35"/><circle cx="${f(x)}" cy="${f(y)}" r="${f(r * 1.85)}" fill="${url('sb')}" stroke="${lo}" stroke-width=".08"/><circle cx="${f(x)}" cy="${f(y)}" r="${f(r * 1.35)}" fill="${url('sg')}"/><circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="url(#${u}sj)"/><circle cx="${f(x)}" cy="${f(y)}" r="${f(r * 0.26)}" fill="#2a0210"/><circle cx="${f(x - r * 0.35)}" cy="${f(y - r * 0.4)}" r="${f(r * 0.2)}" fill="#fff" opacity=".8"/>`;
  const jr = open * 0.043;
  for (const [x, y] of bosses.slice(1)) s += jewel(x, y, jr);
  for (const [i, deg] of [8, 98, 196, 262, 322].entries()) s += screw(...xy(deg, 0.955), open * 0.036, i * 47 + 20);

  // ---- balance, hairspring and cock ----
  s += `<circle cx="${f(bx + 0.4)}" cy="${f(by + 0.6)}" r="${f(br * 0.9)}" fill="none" stroke="#000" stroke-width="${f(br * 0.13)}" opacity=".45"/>`;
  let spiral = '';
  for (let i = 0; i <= 220; i++) spiral += `${i ? 'L' : 'M'} ${polar(bx, by, br * (0.1 + 0.55 * (i / 220)), i * 14.7)} `;
  s += `<path d="${spiral}" fill="none" stroke="#9fb0d6" stroke-width="${fine ? 0.085 : 0.14}"/>`;
  s += `<circle cx="${bx}" cy="${by}" r="${f(br * 0.9)}" fill="none" stroke="${url('sg')}" stroke-width="${f(br * 0.12)}"/><circle cx="${bx}" cy="${by}" r="${f(br * 0.96)}" fill="none" stroke="#fff5cf" stroke-width=".08" opacity=".7"/>`;
  for (const t of [35, 155, 275]) s += `<path d="M ${bx} ${by} L ${polar(bx, by, br * 0.88, t)}" stroke="${url('sg')}" stroke-width="${f(br * 0.11)}"/>`;
  for (let t = 0; t < 360; t += 30) { const [x, y] = polar(bx, by, br * 0.9, t + 5); s += `<circle cx="${x}" cy="${y}" r="${f(br * 0.055)}" fill="#f6e0a2" stroke="#5d4314" stroke-width=".07"/>`; }
  const out = (Math.atan2(bx, -by) * 180) / Math.PI;
  const cock = `M ${polar(0, 0, open * 0.95, out + 30)} Q ${polar(bx, by, br * 0.55, out + 80)} ${bx} ${by}`;
  s += `<g fill="none" stroke-linecap="round"><path d="${cock}" transform="translate(.35 .55)" stroke="#000" stroke-width="${f(open * 0.1)}" opacity=".35"/><path d="${cock}" stroke="#100c06" stroke-width="${f(open * 0.095)}"/><path d="${cock}" stroke="${url('se')}" stroke-width="${f(open * 0.08)}"/><path d="${cock}" stroke="${url('sb')}" stroke-width="${f(open * 0.08 - 2 * bev)}"/></g>`;
  s += jewel(bx, by, jr * 1.15) + screw(...polar(0, 0, open * 0.86, out + 27), open * 0.032, 70);

  // ---- shaped openings: the corners outside the round calibre are pierced plate ----
  if (shaped) {
    let fill = '';
    for (const sy of [-1, 1]) for (const sx of [-1, 1]) {
      const k = (b - a) / 2;
      fill += curl(f(sx * a * 0.55), f(sy * (R + Math.max(k, 0.5))), Math.min(a * 0.38, Math.max(k, a * 0.2)), sy < 0 ? 180 : 0, sx * sy) + `M ${f(sx * a)} ${f(sy * b)} Q ${f(sx * a * 0.5)} ${f(sy * (R + k * 0.6))} 0 ${f(sy * open * 0.96)} `;
    }
    fill += outline(bShape, a - ringW - 0.2, b - ringW - 0.2, '').startsWith('<rect') ? `M ${f(-a + ringW)} ${f(-b + ringW)} H ${f(a - ringW)} V ${f(b - ringW)} H ${f(-a + ringW)} Z` : '';
    const w = Math.min(1.1, a * 0.075);
    s += `<g fill="none" stroke-linecap="round"><path d="${fill}" stroke="#100c06" stroke-width="${f(w + 0.2)}"/><path d="${fill}" stroke="${url('se')}" stroke-width="${f(w)}"/><path d="${fill}" stroke="${url('sb')}" stroke-width="${f(w * 0.45)}"/></g>`;
  }

  // ---- arc ring: the lower dial is all filigree out to the case ----
  if (arc && !shaped) {
    let p = '';
    for (const sx of [-1, 1]) for (const [deg, k] of [[122, 0.83], [151, 0.85]]) p += curl(...polar(0, 0, a * k, sx * deg), a * 0.13, sx * deg, sx, 430);
    p += `M ${polar(0, 0, a - 0.5, 104)} A ${f(a - 0.5)} ${f(a - 0.5)} 0 0 1 ${polar(0, 0, a - 0.5, 256)}`;
    s += `<g fill="none" stroke-linecap="round"><path d="${p}" stroke="#100c06" stroke-width="${f(a * 0.062 + 0.2)}"/><path d="${p}" stroke="${url('se')}" stroke-width="${f(a * 0.062)}"/><path d="${p}" stroke="${url('sb')}" stroke-width="${f(a * 0.028)}"/></g>`;
  }
  return { defs, svg: s, open };
}

/**
 * Front view. `detail: 'thumb'` leaves out what cannot be seen under roughly 250 px of width
 * (grain patterns, brush marks, minute print) for grids of many watches.
 */
// ---------- the back and the sides (Back and Side views, personalart.js) ----------
/**
 * The movement as it is seen through a glass back, in a circle of radius `w` round the centre: { defs, svg }.
 * Drawn from the calibre (self-winding, hand-wound, battery or light, chronograph) and from how it is finished:
 * plain as supplied, decorated (striped bridges, a pearled plate, blued screws, jewels in gold settings),
 * or decorated with the client's own openworked rotor.
 */
export function backMovementArt(design, { u, w }) {
  const d = normalize(design), c = derive(d).caliber, P = (px, py) => `${f(px * w)} ${f(py * w)}`;
  if (movementArt) return movementArt(c, d.caliber, { u, w, decor: d.movementDecor, rotorTint: d.rotorTint }); // per calibre, from the description the 3D model is built from (movementspec.js)
  const decor = d.movementDecor, rich = decor !== 'plain', auto = c.type === 'automatic', chrono = c.complications.includes('chrono');
  const gold = '#cfa95a', brass = '#d8b25c', blue = '#2545b0';
  let defs = '', s = '';
  if (c.type === 'quartz' || c.type === 'solar') {
    // a sealed module: holder ring, circuit, coil, and the cell that runs it
    defs += `<radialGradient id="${u}qb" cx=".35" cy=".3" r=".8">${stops([[0, '#ffffff'], [0.45, '#d9dbe0'], [1, '#8f9299']])}</radialGradient><pattern id="${u}qc" width=".36" height="2" patternUnits="userSpaceOnUse"><path d="M .18 0 V 2" stroke="#7a4a1c" stroke-width=".14"/></pattern>`;
    s += `<circle r="${f(w * 0.97)}" fill="#e7e4dc"/><circle r="${f(w * 0.9)}" fill="none" stroke="#b9b5aa" stroke-width="${f(w * 0.12)}"/><circle r="${f(w * 0.8)}" fill="#b9bcc4" stroke="#6f7178" stroke-width=".1"/>`;
    s += `<path d="M ${P(-0.72, -0.2)} Q ${P(-0.6, -0.72)} ${P(-0.05, -0.74)} L ${P(-0.05, -0.3)} Q ${P(-0.4, -0.3)} ${P(-0.72, -0.2)} Z" fill="#c9a24e" stroke="#7d6229" stroke-width=".08"/>`;
    for (const [px, py] of [[-0.5, -0.42], [-0.3, -0.56], [-0.18, -0.4]]) s += `<circle cx="${f(px * w)}" cy="${f(py * w)}" r="${f(w * 0.035)}" fill="#f1e2b4" stroke="#7d6229" stroke-width=".05"/>`;
    const coil = `x="${f(-w * 0.72)}" y="${f(w * 0.08)}" width="${f(w * 0.62)}" height="${f(w * 0.3)}" rx="${f(w * 0.15)}"`;
    s += `<rect ${coil} fill="#b5702f"/><rect ${coil} fill="url(#${u}qc)"/><rect ${coil} fill="none" stroke="#5a3513" stroke-width=".08"/>`;
    s += wheel(-w * 0.2, w * 0.58, w * 0.13, { teeth: 20, fill: brass, edge: '#7d6229', spokes: 4 });
    if (c.type === 'solar') s += `<path d="M ${P(0.12, -0.7)} A ${f(w * 0.72)} ${f(w * 0.72)} 0 0 1 ${P(0.7, 0.2)} L ${P(0.12, 0.2)} Z" fill="#33305e" stroke="#1c1a38" stroke-width=".08"/>${[-0.45, -0.2, 0.05].map((py) => `<path d="M ${P(0.12, py)} H ${f(w * (0.5 + (py + 0.7) * 0.25))}" stroke="#8d8ad0" stroke-width=".06" opacity=".7"/>`).join('')}<circle cx="${f(w * 0.36)}" cy="${f(w * 0.5)}" r="${f(w * 0.2)}" fill="url(#${u}qb)" stroke="#55575e" stroke-width=".1"/>`;
    else s += `<circle cx="${f(w * 0.3)}" cy="${f(w * 0.12)}" r="${f(w * 0.44)}" fill="url(#${u}qb)" stroke="#55575e" stroke-width=".12"/><circle cx="${f(w * 0.3)}" cy="${f(w * 0.12)}" r="${f(w * 0.37)}" fill="none" stroke="#fff" stroke-width=".08" opacity=".7"/><path d="M ${P(0.2, 0.12)} h ${f(w * 0.2)} M ${P(0.3, 0.02)} v ${f(w * 0.2)}" stroke="#6f7178" stroke-width=".14"/><path d="M ${P(0.05, -0.36)} Q ${P(0.3, -0.5)} ${P(0.6, -0.3)}" fill="none" stroke="#e9e9ec" stroke-width="${f(w * 0.07)}" stroke-linecap="round"/><path d="M ${P(0.05, -0.36)} Q ${P(0.3, -0.5)} ${P(0.6, -0.3)}" fill="none" stroke="#6f7178" stroke-width=".07"/>`;
    return { defs, svg: s };
  }
  // ---- finishes ----
  defs += `<linearGradient id="${u}vb" x1="0" y1="0" x2="1" y2="1">${stops(rich ? [[0, '#fbfcfe'], [0.45, '#cdd0d7'], [1, '#8e9199']] : [[0, '#d5d7dc'], [0.5, '#b4b7be'], [1, '#93969d']])}</linearGradient>`;
  if (rich) {
    // Geneva stripes on the bridges, pearling on the plate below them
    defs += `<pattern id="${u}vs" width="${f(w * 0.26)}" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(24)"><rect width="${f(w * 0.13)}" height="4" fill="#fff" opacity=".34"/><rect x="${f(w * 0.13)}" width="${f(w * 0.13)}" height="4" fill="#000" opacity=".16"/><path d="M ${f(w * 0.13)} 0 V 4" stroke="#fff" stroke-width=".06" opacity=".7"/><path d="M 0 0 V 4" stroke="#000" stroke-width=".06" opacity=".35"/></pattern>`;
    const pr = Math.max(0.5, w * 0.075);
    defs += `<pattern id="${u}vp" width="${f(pr * 1.5)}" height="${f(pr * 1.5)}" patternUnits="userSpaceOnUse"><circle cx="${f(pr * 0.75)}" cy="${f(pr * 0.75)}" r="${f(pr)}" fill="#fff" fill-opacity=".1" stroke="#000" stroke-opacity=".3" stroke-width=".07"/><circle cx="0" cy="0" r="${f(pr)}" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width=".06"/><circle cx="${f(pr * 1.5)}" cy="${f(pr * 1.5)}" r="${f(pr)}" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width=".06"/></pattern>`;
  } else defs += `<pattern id="${u}vs" width=".5" height="4" patternUnits="userSpaceOnUse"><path d="M .12 0 V 4" stroke="#fff" stroke-width=".05" opacity=".25"/><path d="M .37 0 V 4" stroke="#000" stroke-width=".05" opacity=".16"/></pattern>`;
  const jewel = (px, py, r = 0.045) => (rich
    ? `<circle cx="${f(px * w)}" cy="${f(py * w)}" r="${f(w * r * 1.75)}" fill="#f0d596" stroke="#8a6c2c" stroke-width=".08"/><circle cx="${f(px * w)}" cy="${f(py * w)}" r="${f(w * r)}" fill="#c4294c"/><circle cx="${f(px * w - w * r * 0.3)}" cy="${f(py * w - w * r * 0.3)}" r="${f(w * r * 0.32)}" fill="#fff" opacity=".7"/>`
    : `<circle cx="${f(px * w)}" cy="${f(py * w)}" r="${f(w * r * 1.25)}" fill="#8d9098" stroke="#5c5e66" stroke-width=".06"/><circle cx="${f(px * w)}" cy="${f(py * w)}" r="${f(w * r * 0.85)}" fill="#b02445"/>`);
  const screw = (px, py, turn = 20, r = 0.055) => `<circle cx="${f(px * w)}" cy="${f(py * w)}" r="${f(w * r * 1.25)}" fill="#000" opacity=".3"/><circle cx="${f(px * w)}" cy="${f(py * w)}" r="${f(w * r)}" fill="${rich ? blue : '#e3e5ea'}" stroke="${rich ? '#14246a' : '#6f7178'}" stroke-width=".07"/><path d="M ${f(-w * r * 0.8)} 0 H ${f(w * r * 0.8)}" transform="translate(${f(px * w)} ${f(py * w)}) rotate(${turn})" stroke="${rich ? '#0b1440' : '#3c3d42'}" stroke-width="${f(Math.max(0.1, w * r * 0.3))}"/>${rich ? `<circle cx="${f(px * w - w * r * 0.3)}" cy="${f(py * w - w * r * 0.35)}" r="${f(w * r * 0.25)}" fill="#fff" opacity=".55"/>` : ''}`;
  const bridge = (path) => `<path d="${path}" transform="translate(.12 .16)" fill="#000" opacity=".4"/><path d="${path}" fill="url(#${u}vb)" stroke="#5c5e66" stroke-width=".1" stroke-linejoin="round"/><path d="${path}" fill="url(#${u}vs)"/>${rich ? `<path d="${path}" fill="none" stroke="#fff" stroke-width=".22" stroke-linejoin="round" opacity=".85"/><path d="${path}" fill="none" stroke="#5c5e66" stroke-width=".06" stroke-linejoin="round"/>` : ''}`;
  // ---- plate ----
  s += `<circle r="${f(w * 0.97)}" fill="${rich ? '#b9bcc4' : '#a9acb3'}"/>${rich ? `<circle r="${f(w * 0.97)}" fill="url(#${u}vp)"/>` : ''}`;
  // ---- going train, seen between the bridges ----
  s += wheel(w * 0.5, -w * 0.05, w * 0.27, { teeth: 48, fill: brass, edge: '#7d6229', turn: 7 });
  s += wheel(w * 0.3, w * 0.42, w * 0.22, { teeth: 40, fill: brass, edge: '#7d6229', turn: 3 });
  s += wheel(-w * 0.02, w * 0.6, w * 0.12, { teeth: 15, fill: '#dfe2e8', edge: '#5c5e66', spokes: 4 });
  // ---- balance and its spring, under a cock ----
  const bx = -w * 0.46, by = w * 0.3, br = w * 0.3;
  s += `<circle cx="${f(bx)}" cy="${f(by)}" r="${f(br * 1.12)}" fill="#1b1a17"/><path d="${curl(bx, by, br * 0.62, 0, 1, 1500)}" fill="none" stroke="#4b6fd8" stroke-width=".09"/>`;
  s += `<circle cx="${f(bx)}" cy="${f(by)}" r="${f(br * 0.93)}" fill="none" stroke="${gold}" stroke-width="${f(br * 0.15)}"/><circle cx="${f(bx)}" cy="${f(by)}" r="${f(br)}" fill="none" stroke="#7d6229" stroke-width=".06"/><path d="M ${f(bx - br * 0.9)} ${f(by)} H ${f(bx + br * 0.9)} M ${f(bx)} ${f(by - br * 0.9)} V ${f(by + br * 0.9)}" transform="rotate(28 ${f(bx)} ${f(by)})" stroke="${gold}" stroke-width="${f(br * 0.12)}"/>`;
  // ---- bridges ----
  if (c.type === 'manual') {
    // a three-quarter plate, the ratchet and crown wheels on top of it
    s += bridge(`M ${P(-0.93, -0.12)} A ${f(w * 0.94)} ${f(w * 0.94)} 0 0 1 ${P(0.93, -0.12)} Q ${P(0.6, 0.02)} ${P(0.22, -0.04)} Q ${P(-0.05, 0.2)} ${P(-0.4, -0.06)} Q ${P(-0.7, -0.2)} ${P(-0.93, -0.12)} Z`);
    s += bridge(`M ${P(0.9, 0.2)} Q ${P(0.95, 0.62)} ${P(0.5, 0.82)} Q ${P(0.2, 0.9)} ${P(0.12, 0.72)} Q ${P(0.5, 0.5)} ${P(0.62, 0.18)} Z`);
    defs += `<radialGradient id="${u}vr" cx=".5" cy=".5" r=".5">${stops([[0, '#fafbfd'], [0.55, '#c3c6cd'], [1, '#8e9199']])}</radialGradient>`;
    for (const [px, py, r, n] of [[0.12, -0.5, 0.3, 40], [-0.44, -0.6, 0.17, 24]]) {
      s += wheel(px * w, py * w, r * w, { teeth: n, fill: `url(#${u}vr)`, edge: '#5c5e66', spokes: 0 }) + `<circle cx="${f(px * w)}" cy="${f(py * w)}" r="${f(r * w * 0.74)}" fill="url(#${u}vr)" stroke="#5c5e66" stroke-width=".07"/>`;
      if (rich) for (let i = 0; i < 24; i++) s += `<path d="M ${f(px * w)} ${f(py * w)} L ${polar(px * w, py * w, r * w * 0.72, i * 15).join(' ')}" stroke="${i % 2 ? '#fff' : '#000'}" stroke-width=".06" opacity=".22"/>`; // snailed
      s += screw(px, py, 35 + n, r * 0.22);
    }
  } else {
    s += bridge(`M ${P(-0.9, -0.3)} Q ${P(-0.72, -0.9)} ${P(0, -0.95)} Q ${P(0.72, -0.9)} ${P(0.9, -0.3)} Q ${P(0.5, -0.2)} ${P(0.05, -0.2)} Q ${P(-0.45, -0.16)} ${P(-0.9, -0.3)} Z`);
    s += bridge(`M ${P(0.93, -0.21)} Q ${P(1.02, 0.25)} ${P(0.72, 0.62)} Q ${P(0.45, 0.5)} ${P(0.3, 0.18)} Q ${P(0.12, -0.06)} ${P(0.3, -0.3)} Z`);
    s += `<circle cx="${f(w * 0.1)}" cy="${f(-w * 0.5)}" r="${f(w * 0.26)}" fill="none" stroke="#000" stroke-width=".08" opacity=".3"/>`;
  }
  // balance cock
  s += bridge(`M ${P(-0.97, 0.02)} Q ${P(-0.99, -0.14)} ${P(-0.86, -0.14)} L ${P(-0.42, 0.2)} Q ${P(-0.34, 0.3)} ${P(-0.42, 0.4)} Q ${P(-0.52, 0.44)} ${P(-0.6, 0.36)} Z`);
  s += jewel(-0.46, 0.3, 0.04) + screw(-0.88, -0.04, 70);
  if (chrono) {
    // the column wheel and two of the levers it commands
    s += `<path d="M ${P(0.52, -0.56)} L ${P(-0.1, -0.2)} L ${P(-0.14, -0.3)} L ${P(0.48, -0.66)} Z M ${P(0.6, -0.46)} L ${P(0.66, 0.2)} L ${P(0.56, 0.22)} L ${P(0.5, -0.44)} Z" fill="#e3e5ea" stroke="#5c5e66" stroke-width=".08"/>`;
    s += wheel(w * 0.56, -w * 0.54, w * 0.11, { teeth: 7, fill: rich ? blue : '#8d9098', edge: '#14246a', spokes: 0 }) + screw(0.56, -0.54, 10, 0.04);
  }
  for (const [px, py] of c.type === 'manual' ? [[0.5, -0.05], [0.3, 0.42], [-0.02, 0.6], [0.62, -0.5]] : [[0.1, -0.5], [0.5, -0.05], [0.3, 0.42], [-0.02, 0.6], [-0.1, -0.72]]) s += jewel(px, py);
  [[-0.78, -0.46, 15], [0.7, -0.62, 80], [0.9, -0.1, 130], [0.64, 0.56, 40], [-0.52, -0.56, 100]].forEach(([px, py, t]) => { s += screw(px, py, t); });
  if (auto) {
    // the winding weight over the lower half; a free colour is that colour
    const tint = d.rotorTint;
    defs += `<linearGradient id="${u}r" x1="0" y1="0" x2="1" y2="1">${stops(tint ? [[0, mix(tint, '#ffffff', 0.45)], [0.5, tint], [1, mix(tint, '#000000', 0.35)]] : rich ? [[0, '#fbfcfe'], [0.5, '#c8cbd2'], [1, '#8e9199']] : [[0, '#dcdee2'], [0.5, '#b9bcc3'], [1, '#93969d']])}</linearGradient>`;
    const R1 = w * 0.95, R0 = w * 0.2, arc = (r, sweep = 0) => `A ${f(r)} ${f(r)} 0 0 ${sweep}`;
    let plate = `M ${f(-R1)} 0 ${arc(R1)} ${f(R1)} 0 L ${f(R0)} 0 ${arc(R0)} ${f(-R0)} 0 Z`;
    if (decor === 'custom-rotor') {
      // the client's own rotor: openworked into three arms, the outer weight in gold
      for (const mid of [38, 90, 142]) { const a0 = mid - 17, a1 = mid + 17, [x0, y0] = [Math.cos(rad(a0)), Math.sin(rad(a0))], [x1, y1] = [Math.cos(rad(a1)), Math.sin(rad(a1))]; plate += ` M ${f(-x0 * w * 0.66)} ${f(y0 * w * 0.66)} A ${f(w * 0.66)} ${f(w * 0.66)} 0 0 0 ${f(-x1 * w * 0.66)} ${f(y1 * w * 0.66)} L ${f(-x1 * w * 0.32)} ${f(y1 * w * 0.32)} A ${f(w * 0.32)} ${f(w * 0.32)} 0 0 1 ${f(-x0 * w * 0.32)} ${f(y0 * w * 0.32)} Z`; }
    }
    s += `<path d="${plate}" transform="translate(.15 .2)" fill="#000" fill-rule="evenodd" opacity=".45"/><path data-rotor="${decor}" d="${plate}" fill="url(#${u}r)" fill-rule="evenodd" stroke="#5c5e66" stroke-width=".1"/>`;
    if (rich && !tint) { defs += `<clipPath id="${u}rc"><path d="${plate}" clip-rule="evenodd"/></clipPath>`; let rays = ''; for (let i = 0; i <= 36; i++) rays += `<path d="M 0 0 L ${f(-Math.cos(rad(i * 5)) * R1)} ${f(Math.sin(rad(i * 5)) * R1)}" stroke="${i % 2 ? '#fff' : '#000'}" stroke-width="${f(w * 0.045)}" opacity="${i % 2 ? 0.3 : 0.13}"/>`; s += `<g clip-path="url(#${u}rc)">${rays}</g>`; }
    // the heavy rim: plain steel as supplied, gold-toned when decorated, broad solid gold on the client's own
    const rim = decor === 'custom-rotor' ? 0.7 : 0.78;
    s += `<path d="M ${f(-R1)} 0 ${arc(R1)} ${f(R1)} 0 L ${f(w * rim)} 0 ${arc(w * rim, 1)} ${f(-w * rim)} 0 Z" fill="${rich ? '#d7b46a' : '#a3a6ad'}" opacity="${rich ? 0.95 : 0.85}" stroke="${rich ? '#7d6229' : '#5c5e66'}" stroke-width=".08"/>`;
    if (rich) s += `<path d="M ${f(-w * (rim + 0.035))} 0 ${arc(w * (rim + 0.035))} ${f(w * (rim + 0.035))} 0" fill="none" stroke="#fff" stroke-width=".1" opacity=".6"/>`;
    s += `<circle r="${f(R0)}" fill="url(#${u}r)" stroke="#5c5e66" stroke-width=".1"/><circle r="${f(w * 0.12)}" fill="none" stroke="#5c5e66" stroke-width=".07"/>`;
    for (let i = 0; i < 5; i++) s += `<circle cx="${f(Math.cos(rad(i * 72 + 20)) * w * 0.12)}" cy="${f(Math.sin(rad(i * 72 + 20)) * w * 0.12)}" r="${f(w * 0.022)}" fill="#3c3d42"/>`;
    s += screw(0, 0, 40, 0.06);
  }
  return { defs, svg: s };
}

/** A point and its unit tangent on the quadratic from p0 by p1 to p2. */
const quadAt = (p0, p1, p2, t) => {
  const q = 1 - t, px = q * q * p0[0] + 2 * q * t * p1[0] + t * t * p2[0], py = q * q * p0[1] + 2 * q * t * p1[1] + t * t * p2[1];
  const tx = 2 * q * (p1[0] - p0[0]) + 2 * t * (p2[0] - p1[0]), ty = 2 * q * (p1[1] - p0[1]) + 2 * t * (p2[1] - p1[1]), l = Math.hypot(tx, ty) || 1;
  return { x: px, y: py, tx: tx / l, ty: ty / l };
};
const LEATHER_KINDS = ['calf', 'alligator', 'cordovan', 'lizard', 'ostrich', 'suede'];
/**
 * What the Side view shows of the strap at one end of the watch (`sx` -1 or 1), seen edge-on as it leaves the lug.
 * A leather strap shows its two layers (the lining in its own colour); a bracelet shows its links with the
 * pin or screw that holds each; drilled lugs show the hole the bar is pushed out through.
 */
export function sideStrapArt(design, { sx, lugLen, yCase, T }) {
  const d = normalize(design), v = drawnView(d), metal = caseColor(v);
  const p0 = [sx * (lugLen - 1.6), yCase + 3.3], p1 = [sx * (lugLen + 3), yCase + 5], p2 = [sx * (lugLen + 5), T + 3];
  const pts = [...Array(17)].map((_, i) => quadAt(p0, p1, p2, i / 16));
  // the inside of the curve is the wrist side
  const inward = (q) => { const n = [-q.ty, q.tx]; return n[0] * -sx + n[1] > 0 ? n : [-n[0], -n[1]]; };
  const line = (off) => pts.map((q, i) => { const n = inward(q); return `${i ? 'L' : 'M'} ${f(q.x + n[0] * off)} ${f(q.y + n[1] * off)}`; }).join(' ');
  let g = '';
  if (d.strap === 'bracelet') {
    let len = 0; const marks = [];
    for (let i = 1; i < pts.length; i++) { const step = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y); if (Math.floor((len + step) / 2.9) > Math.floor(len / 2.9)) marks.push(pts[i]); len += step; }
    g += `<path d="${line(0)}" fill="none" stroke="${mix(metal, '#000000', 0.55)}" stroke-width="2.3" stroke-linecap="round"/>`;
    const joints = [pts[0], ...marks, pts[16]];
    for (let i = 1; i < joints.length; i++) {
      const a = joints[i - 1], b = joints[i], cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2, ang = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI, l = Math.hypot(b.x - a.x, b.y - a.y);
      if (l < 0.5) continue; // the last joint can fall on the end of the band: no link is that short (a negative width is not a drawing)
      g += `<g transform="translate(${f(cx)} ${f(cy)}) rotate(${f(ang)})"><rect x="${f(-l / 2 + 0.12)}" y="-1.05" width="${f(l - 0.24)}" height="2.1" rx=".7" fill="${i % 2 ? metal : mix(metal, '#ffffff', 0.3)}" stroke="#000" stroke-opacity=".55" stroke-width=".1"/><path d="M ${f(-l / 2 + 0.6)} -.62 H ${f(l / 2 - 0.6)}" stroke="#fff" stroke-width=".16" opacity=".6"/></g>`;
    }
    for (const q of joints.slice(1, -1)) g += d.braceletFix === 'screws'
      ? `<g data-fix="screw" transform="translate(${f(q.x)} ${f(q.y)})"><circle r=".52" fill="${mix(metal, '#ffffff', 0.45)}" stroke="#000" stroke-opacity=".7" stroke-width=".1"/><path d="M -.4 -.14 L .4 .14" stroke="#1d1d22" stroke-width=".17"/></g>`
      : `<g data-fix="pin" transform="translate(${f(q.x)} ${f(q.y)})"><circle r=".3" fill="${mix(metal, '#000000', 0.55)}" stroke="#fff" stroke-opacity=".5" stroke-width=".07"/></g>`;
  } else if (d.strap === 'milanese') {
    g += `<path d="${line(0)}" fill="none" stroke="${mix(metal, '#000000', 0.2)}" stroke-width="1.5" stroke-linecap="round"/><path d="${line(0)}" fill="none" stroke="#fff" stroke-width="1.5" stroke-dasharray=".22 .3" opacity=".4"/><path d="${line(-0.5)}" fill="none" stroke="#fff" stroke-width=".14" opacity=".6"/>`;
  } else {
    const lined = LEATHER_KINDS.includes(d.strap) || d.strap === 'canvas', rubberised = lined && d.strapLining === 'rubberised';
    const sc = d.strapColor, lining = d.liningTint || (rubberised ? mix(sc, '#17181b', 0.82) : mix(sc, '#000000', 0.35));
    if (lined) {
      // two layers, glued and sewn: the strap leather over its lining
      g += `<path d="${line(0)}" fill="none" stroke="#000" stroke-width="2.5" stroke-linecap="round" opacity=".55"/><path d="${line(0.62)}" data-layer="lining" fill="none" stroke="${lining}" stroke-width=".95" stroke-linecap="round"/><path d="${line(-0.42)}" fill="none" stroke="${sc}" stroke-width="1.35" stroke-linecap="round"/><path d="${line(-0.85)}" fill="none" stroke="#fff" stroke-width=".14" opacity=".3"/>`;
      if (rubberised) g += `<path d="${line(0.62)}" fill="none" stroke="#fff" stroke-width=".95" stroke-dasharray=".12 .5" opacity=".18"/>`;
      if (d.stitching !== 'none') g += `<path d="${line(-0.42)}" fill="none" stroke="${d.stitchTint || mix(sc, '#f1e6cf', d.stitching === 'contrast' ? 0.85 : 0.3)}" stroke-width="${d.strapMake === 'hand' ? 0.34 : 0.2}" stroke-linecap="round" stroke-dasharray="${d.strapMake === 'hand' ? '.5 1.1' : '.3 .7'}"/>`;
    } else g += `<path d="${line(0)}" fill="none" stroke="${sc}" stroke-width="${d.strap === 'nato' ? 1.5 : 2.2}" stroke-linecap="round"/><path d="${line(-0.6)}" fill="none" stroke="#fff" stroke-width=".14" opacity=".25"/>${d.strap === 'nato' ? `<path d="${line(0.9)}" fill="none" stroke="${mix(sc, '#000000', 0.25)}" stroke-width=".9" stroke-linecap="round"/>` : ''}`;
  }
  // drilled lugs: the bar's hole goes right through the lug
  if (d.strapBars === 'drilled' && !['wire', 'integrated'].includes(d.lugStyle)) g += `<g data-bars="drilled"><circle cx="${f(sx * (lugLen - 1.55))}" cy="${f(yCase + 3.5)}" r=".52" fill="#0d0d10" stroke="#fff" stroke-opacity=".7" stroke-width=".1"/><circle cx="${f(sx * (lugLen - 1.55) + 0.1)}" cy="${f(yCase + 3.6)}" r=".24" fill="${mix(metal, '#000000', 0.3)}"/></g>`;
  return g;
}
/**
 * The bezel seen edge-on in the Side view: the grip a turning or coin-edge bezel is cut with, the flutes of a fluted one,
 * the stones of a set one. `open` and `bez` are the half widths of its top and its foot, `y0` and `y1` its top and foot.
 */
export function sideBezelArt(design, { open, bez, y0, y1 }) {
  const d = normalize(design), v = drawnView(d), kind = d.bezel, h = y1 - y0;
  if (h < 0.25) return '';
  const xAt = (t, k) => (open + (bez - open) * k) * t; // t across (-1..1), k down (0..1)
  let g = '';
  const ticks = (n, k0, k1, wd, op) => { let p = ''; for (let i = -n; i <= n; i++) { const t = Math.sin(((i / n) * Math.PI) / 2); p += `M ${f(xAt(t, k0))} ${f(y0 + h * k0)} L ${f(xAt(t, k1))} ${f(y0 + h * k1)} `; } return `<path d="${p}" stroke="#000" stroke-width="${wd}" opacity="${op}"/><path d="${p}" transform="translate(.09 0)" stroke="#fff" stroke-width="${f(wd * 0.6)}" opacity="${f(op * 0.7)}"/>`; };
  const ringHex = /^#[0-9a-f]{6}$/i.test(String(v.bezelColor)) ? v.bezelColor : { black: '#16171a', blue: '#1c3a63', green: '#20452f' }[d.bezelColor];
  if (kind === 'dive' || kind === 'gmt') g += ticks(30, 0.35, 0.98, 0.13, 0.55) + (ringHex ? `<path data-bezel="insert" d="M ${f(-open - 0.2)} ${f(y0)} H ${f(open + 0.2)} L ${f(xAt(1, 0.3))} ${f(y0 + h * 0.3)} H ${f(xAt(-1, 0.3))} Z" fill="${ringHex}" stroke="#000" stroke-opacity=".5" stroke-width=".08"/>` : '');
  else if (kind === 'coin') g += ticks(46, 0.1, 0.98, 0.09, 0.5);
  else if (kind === 'fluted') g += ticks(18, 0.02, 0.98, 0.3, 0.3);
  else if (kind === 'stepped') g += `<path d="M ${f(xAt(-1, 0.5))} ${f(y0 + h * 0.5)} H ${f(xAt(1, 0.5))}" stroke="#000" stroke-width=".12" opacity=".5"/><path d="M ${f(xAt(-1, 0.5))} ${f(y0 + h * 0.5 + 0.12)} H ${f(xAt(1, 0.5))}" stroke="#fff" stroke-width=".08" opacity=".5"/>`;
  else if (kind === 'gemset' && d.gem !== 'none') { const col = GEMS[d.gem]?.color ?? '#f4fbff', n = Math.max(6, Math.round((2 * open) / Math.max(1, d.gemSize))); for (let i = 0; i < n; i++) { const t = Math.sin(((((i + 0.5) / n) * 2 - 1) * Math.PI) / 2); g += `<circle cx="${f(xAt(t, 0.35))}" cy="${f(y0 + h * 0.4)}" r="${f(Math.min(0.45, h * 0.42))}" fill="${col}" stroke="#000" stroke-opacity=".45" stroke-width=".06"/><circle cx="${f(xAt(t, 0.35) - 0.1)}" cy="${f(y0 + h * 0.32)}" r=".12" fill="#fff"/>`; } }
  else if (kind === 'tachymeter') g += `<path d="M ${f(xAt(-1, 0.55))} ${f(y0 + h * 0.55)} H ${f(xAt(1, 0.55))}" stroke="#000" stroke-width=".1" opacity=".4"/>`;
  return g;
}
/**
 * Beside the crown seen end-on, in the Side view: the crown guards and the pushers of this watch, where the engine put them.
 * `cx`, `cy` the centre of the crown, `cr` its radius, `half` the half length of the case along this side, `u` the drawing's id prefix.
 */
export function sideCrownArt(design, { cx, cy, cr, half, u }) {
  const d = normalize(design), G = derive(d).crown;
  let g = '';
  if (G.guards) for (const sx of [-1, 1]) g += `<path data-crown="guard" d="M ${f(cx + sx * (cr + 0.35))} ${f(cy - cr * 0.9)} Q ${f(cx + sx * (cr + 2.3))} ${f(cy - cr * 0.95)} ${f(cx + sx * (cr + 2.9))} ${f(cy - cr * 0.2)} L ${f(cx + sx * (cr + 2.9))} ${f(cy + cr * 0.75)} Q ${f(cx + sx * (cr + 1.6))} ${f(cy + cr * 1.05)} ${f(cx + sx * (cr + 0.35))} ${f(cy + cr * 0.9)} Z" fill="url(#${u}v)" stroke="#000" stroke-opacity=".55" stroke-width=".1"/>`;
  // pushers on the crown's own side, end-on: round caps standing proud of the flank
  for (const deg of G.pushers) {
    if (G.at === 0 || Math.sign(Math.sin(rad(deg))) !== Math.sign(Math.sin(rad(G.at)))) continue;
    const off = -Math.cos(rad(deg)) * half * 0.98;
    g += `<g data-crown="pusher"><circle cx="${f(off)}" cy="${f(cy)}" r="1.75" fill="url(#${u}p)" stroke="#000" stroke-opacity=".6" stroke-width=".12"/><circle cx="${f(off)}" cy="${f(cy)}" r="1.15" fill="url(#${u}p)" stroke="#fff" stroke-opacity=".55" stroke-width=".08"/></g>`;
  }
  return g;
}

// ---------- parts: what a click on the drawing means ----------
/** The parts of a watch, from the outside in. Every design field belongs to exactly one of them. */
export const PART_KEYS = ['case', 'bezel', 'dial', 'markers', 'hands', 'crystal', 'crown', 'strap', 'buckle', 'movement'];
const PART_FIELDS = {
  case: ['caseShape', 'caseDiameter', 'caseMaterial', 'caseFinish', 'coating', 'lugStyle', 'lugLength', 'waterResistance', 'caseback', 'engravingMotif', 'engravingOn', 'engraving', 'engraving2', 'engraving3', 'engravingFont', 'engravingLayout', 'marks', 'markImage', 'customWork'],
  bezel: ['bezel', 'bezelColor', 'gem', 'gemSize', 'gemSetting'],
  dial: ['dialColor', 'dialFinish', 'dialArt', 'dialLayout', 'dateWindow', 'bridgeStyle', 'bridgeFinish', 'bridgeColor', 'chapterRing', 'chapterColor'],
  markers: ['markers', 'markerColor', 'lume'],
  hands: ['handStyle', 'handColor'],
  crystal: ['crystal', 'crystalShape', 'arCoating'],
  crown: ['crown', 'crownStyle', 'crownPosition'],
  strap: ['strap', 'strapColor', 'stitching', 'lugWidth', 'wrist'],
  movement: ['caliber', 'purpose', 'quality'],
  buckle: ['clasp', 'buckleShape', 'buckleMetal', 'buckleFinish'], // the buckle or clasp: a part of its own, under the wrist
};
// everything buyers ask for: the fields added from knowhow.js, each in the part a client would look for it
for (const [key, fields] of Object.entries({
  case: ['hallmark', 'assembly', 'caseOrigin', 'thicknessTarget'], bezel: ['bezelInsert', 'bezelClicks', 'gemGrade', 'gemCertificate'],
  dial: ['patternMake', 'datePosition', 'dateDisc', 'dialOrigin'], markers: ['markerMake', 'lumeGrade', 'lumeDial'], hands: ['handLume', 'handsOrigin'], crown: ['crownGuards'],
  strap: ['strapTaper', 'strapKeepers', 'strapHoles', 'strapTail', 'strapTip', 'braceletLinks', 'braceletFix', 'braceletTaper', 'strapBars', 'leatherGrade', 'strapLining', 'strapMake', 'strapOrigin'], movement: ['accuracy', 'movementDecor'],
})) PART_FIELDS[key].push(...fields);
/** The design fields a part covers; an unknown key covers none. */
PART_FIELDS.crown.push('crownTop', 'crownSize'); PART_FIELDS.dial.push('dialTurn'); PART_FIELDS.dial.push('subdials'); // small dials // knock-on effects
// free design: each free colour in the part it colours; the details list and the edited texts travel with the case, as the client's marks do
for (const [key, fields] of Object.entries({ case: ['caseTint', 'caseTintKind', 'details', 'texts'], bezel: ['bezelTint'], dial: ['chapterTint', 'bridgeTint'], markers: ['markerTint', 'lumeTint'], hands: ['handTint', 'handTipTint', 'handLumeTint', 'secondsTint'], crown: ['crownTint', 'pusherTint'], strap: ['stitchTint', 'liningTint'], buckle: ['buckleTint'], movement: ['rotorTint'] })) PART_FIELDS[key].push(...fields);
export const partFields = (key) => (Object.hasOwn(PART_FIELDS, key) ? [...PART_FIELDS[key]] : []);

const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
// catalogue labels are written as titles; inside a sentence only proper names keep their capital
const plain = (t) => (/^[A-Z][a-z\u00e9-]+(\s|$)/.test(t) && !/^(Breguet|Arabic|Roman|Hebrew|Mercedes|Milanese|Clous)\b/.test(t) ? t[0].toLowerCase() + t.slice(1) : t);
const say = (field, value, drop) => { const t = plain(OPTIONS[field][value] ?? (/^#[0-9a-f]{6}$/i.test(String(value)) ? freeColourName(String(value)) : String(value))); return drop ? t.replace(drop, '') : t; }; // free design: a free colour is said by its name

// ---------- buckle and clasp (begin) ----------
/** "Buckle: pin buckle, rounded, 18K yellow gold, mirror polished, 18 mm". */
export function buckleLabel(d) {
  const b = buckleOf(d), pin = b.type === 'pin';
  const finish = d.buckleFinish === 'auto' ? null : plain(OPTIONS.buckleFinish[d.buckleFinish]);
  return `${pin ? 'Buckle' : 'Clasp'}: ${[plain(OPTIONS.clasp[b.type]), d.strap !== 'bracelet' && d.strap !== 'milanese' && plain(OPTIONS.buckleShape[d.buckleShape]), b.name, finish, `${buckleWidthOf(d)} mm`].filter(Boolean).join(', ')}`;
}
// ---------- buckle and clasp (end) ----------

/** A short plain description of the current choice, per region of the hit layer. */
function partLabels(d, c) {
  const skel = d.dialFinish === 'skeleton', gem = d.gem !== 'none' && plain(GEMS[d.gem].name);
  const metalStrap = d.strap === 'bracelet' || d.strap === 'milanese';
  const scale = ['dive', 'gmt', 'tachymeter'].includes(d.bezel);
  const list = (...items) => items.filter(Boolean).join(', ');
  return {
    strap: `Strap: ${list(say('strap', d.strap), !metalStrap && d.strap !== 'rubber' && d.strap !== 'silicone' && say('stitching', d.stitching), `${d.lugWidth} mm`, d.strap === 'bracelet' && d.braceletTaper === 'taper' && 'tapered')}`,
    buckle: buckleLabel(d),
    lugs: `Lugs: ${list(say('lugStyle', d.lugStyle, / lugs$/), say('lugLength', d.lugLength, / lugs$/))}`,
    case: `Case: ${list(plain(SHAPES[d.caseShape].name), `${d.caseDiameter} mm`, CASE_MATERIALS[d.caseMaterial].name, say('caseFinish', d.caseFinish), d.coating !== 'none' && say('coating', d.coating))}`,
    crown: `Crown: ${list(say('crownStyle', d.crownStyle, / crown$/), say('crown', d.crown, / crown$/), OPTIONS.crownPosition[d.crownPosition].replace(/^Crown /, '').replace(/ \(.*/, ''), d.crownGuards === 'guards' && 'crown guards', d.crownSize !== 'regular' && d.crownSize, d.crownTop !== 'open' && plain(OPTIONS.crownTop[d.crownTop]).split(':')[0])}`,
    pushers: `Chronograph pushers: set by the ${c.name}`,
    bezel: `Bezel: ${list(plain(BEZELS[d.bezel].name), scale && say('bezelColor', d.bezelColor), scale && d.bezelColor !== 'metal' && d.bezelInsert !== 'ceramic' && `${say('bezelInsert', d.bezelInsert)} insert`)}`,
    gems: `Stones: ${list(gem, say('gemSetting', d.gemSetting), `${d.gemSize} mm`)}`,
    dial: `Dial: ${skel ? list(say('dialFinish', d.dialFinish), say('bridgeStyle', d.bridgeStyle), `${say('bridgeColor', d.bridgeColor)} bridges`) : list(say('dialFinish', d.dialFinish), d.dialArt !== 'classic' && say('dialArt', d.dialArt), d.dialLayout !== 'standard' && say('dialLayout', d.dialLayout), gem && d.gemSetting === 'pave' && `${gem} pav\u00e9`)}`,
    'chapter-ring': `Chapter ring: ${list(say('chapterRing', d.chapterRing, / chapter ring$/), say('chapterColor', d.chapterColor))}`,
    markers: `Markers: ${list(gem && d.gemSetting === 'indices' ? `${gem} as hour markers` : say('markers', d.markers), d.markerColor !== 'auto' && say('markerColor', d.markerColor), d.markerMake !== 'auto' && say('markerMake', d.markerMake), say('lume', d.lume), d.lumeDial === 'full' && d.lume !== 'none' && 'whole dial glows')}`,
    date: `Date window: set by the ${c.name}${d.datePosition !== 'at-3' ? `, ${say('datePosition', d.datePosition)}` : ''}${d.dateDisc !== 'white' ? `, ${say('dateDisc', d.dateDisc)}` : ''}`,
    subdial: `Small dial: click to change what it shows, its size, colour and hand`,
    'open-heart': `Open heart: set by the ${c.name}`,
    hands: `Hands: ${list(say('handStyle', d.handStyle), say('handColor', d.handColor), d.handLume === 'plain' && d.lume !== 'none' && 'no glow')}`,
  };
}

/**
 * The transparent layer a pointer meets: one or more shapes per part, each carrying
 * `data-part` (a PART_KEYS key), `data-region` (which piece of that part), `data-label` (the
 * current choice in plain words) and `data-box` (its bounds, "x0 y0 x1 y1" in viewBox units).
 * Shapes are stacked large under small, so the smallest part under the pointer is the one hit,
 * and none reaches beyond the viewBox. Also returns where to anchor a popover for each part.
 */
function hitLayer(g) {
  const { d, x, c, u, vb, shape, bShape, shaped, A, B, a, b, bA, bB, lug, lw, top, end, endW, rootY, lugGeo, cw, flank, reachX, crownDeg, slid, G, topExtra, pusherR, skel, onRing, arc, ringW, marks, pave, jewelled, reach, inner, turned, edge } = g;
  const [X0, Y0, X1, Y1] = vb;
  const labels = partLabels(d, c);
  const clampX = (v) => Math.min(X1, Math.max(X0, v)), clampY = (v) => Math.min(Y1, Math.max(Y0, v));
  const boxes = {}, regions = {};
  let svg = '';
  const put = (part, region, tag, box) => {
    const [x0, y0, x1, y1] = box.map(f);
    if (x1 - x0 < 0.3 || y1 - y0 < 0.3) return; // cropped away
    svg += `<${tag} data-part="${part}" data-region="${region}" data-label="${esc(labels[region])}" data-box="${x0} ${y0} ${x1} ${y1}" fill="transparent"/>`;
    for (const [into, key] of [[boxes, part], [regions, region]]) {
      const o = into[key];
      into[key] = o ? [Math.min(o[0], x0), Math.min(o[1], y0), Math.max(o[2], x1), Math.max(o[3], y1)] : [x0, y0, x1, y1];
    }
  };
  let spin = false; // knock-on effects: on a sideways dial everything on the dial is a quarter turn round
  const lugEnd = (sy) => (sy < 0 ? lug + topExtra : lug);
  const poly = (part, region, points) => {
    if (spin) points = points.map(([px, py]) => [-py, px]);
    const pts = points.map(([px, py]) => [f(clampX(px)), f(clampY(py))]);
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    put(part, region, `polygon points="${pts.map((p) => p.join(',')).join(' ')}"`, [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]);
  };
  const disc = (part, region, cx, cy, r) => {
    if (spin) [cx, cy] = [-cy, cx];
    const rr = Math.min(r, cx - X0, X1 - cx, cy - Y0, Y1 - cy);
    if (rr > 0.15) put(part, region, `circle cx="${f(cx)}" cy="${f(cy)}" r="${f(rr)}"`, [cx - rr, cy - rr, cx + rr, cy + rr]);
  };
  // an outline as path data, so two of them can make a band
  const trace = (sh, ha, hb) => {
    if (sh === 'round') return `M ${f(-ha)} 0 A ${f(ha)} ${f(ha)} 0 1 0 ${f(ha)} 0 A ${f(ha)} ${f(ha)} 0 1 0 ${f(-ha)} 0 Z`;
    if (sh === 'cushion' || sh === 'tonneau') return outline(sh, ha, hb, '').match(/ d="([^"]+)"/)[1];
    const x0 = f(clampX(-ha)), x1 = f(clampX(ha)), y0 = f(clampY(-hb)), y1 = f(clampY(hb)), k = f(Math.min(ha * (sh === 'square' ? 0.2 : 0.13), (x1 - x0) / 2, (y1 - y0) / 2));
    return `M ${f(x0 + k)} ${y0} H ${f(x1 - k)} Q ${x1} ${y0} ${x1} ${f(y0 + k)} V ${f(y1 - k)} Q ${x1} ${y1} ${f(x1 - k)} ${y1} H ${f(x0 + k)} Q ${x0} ${y1} ${x0} ${f(y1 - k)} V ${f(y0 + k)} Q ${x0} ${y0} ${f(x0 + k)} ${y0} Z`;
  };
  // curved outlines bulge a little past their half sizes
  const bounds = (sh, ha, hb) => { const kx = sh === 'cushion' ? 1.03 : sh === 'tonneau' ? 1.005 : 1, ky = sh === 'cushion' ? 1.03 : 1; return [clampX(-ha * kx), clampY(-hb * ky), clampX(ha * kx), clampY(hb * ky)]; };
  const whole = (part, region, sh, ha, hb) => put(part, region, `path d="${trace(sh, ha, hb)}"`, bounds(sh, ha, hb));
  const band = (part, region, sh, ha, hb, depth, clip = '', floor = Y1) => { const [x0, y0, x1, y1] = bounds(sh, ha, hb); put(part, region, `path fill-rule="evenodd"${clip} d="${trace(sh, ha, hb)} ${trace(sh, Math.max(ha - depth, 0.5), Math.max(hb - depth, 0.5))}"`, [x0, y0, x1, Math.min(y1, floor)]); };
  const turn = (deg, px, py) => [px * Math.cos(rad(deg)) - py * Math.sin(rad(deg)), px * Math.sin(rad(deg)) + py * Math.cos(rad(deg))];
  const bar = (part, region, deg, x0, y0, x1, y1, dx = 0, dy = 0) => poly(part, region, [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([px, py]) => { const [qx, qy] = turn(deg, px, py); return [qx + dx, qy + dy]; }));
  const curve = (p0, p1, p2, p3, n = 6) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n, m = 1 - t; return [0, 1].map((k) => m ** 3 * p0[k] + 3 * m * m * t * p1[k] + 3 * m * t * t * p2[k] + t ** 3 * p3[k]); });

  // strap: both halves, as drawn
  const tail = Math.min(end, Y1);
  for (const sy of [1, -1]) {
    const lug = lugEnd(sy), top = sy < 0 && G.top ? G.top.strapStart : g.top; // with a crown at 12 the upper strap begins beyond the crown
    poly('strap', 'strap', [[-lw, top], [lw, top], ...curve([lw, lug], [lw, lug + 6], [endW, end - 8], [endW, tail]), ...curve([-endW, tail], [-endW, end - 8], [-lw, lug + 6], [-lw, lug])].map(([px, py]) => [px, sy * py]));
  }

  // lugs, which belong to the case
  const pad = 0.35;
  if (d.lugStyle === 'integrated') {
    const w0 = G.slender ? lw + 2.6 : Math.max(lw + 2.6, A * 0.82), w1 = lw + 0.25, y0 = B * 0.5;
    for (const sy of [-1, 1]) {
      const lug = lugEnd(sy);
      // a hooded lug has a window for the crown at 12: the crown stands in it, not on it
      const window = sy < 0 && G.top?.style === 'hooded' ? [[G.half + 0.9, y0], [G.half + 0.9, B + G.top.out + 0.6], [-G.half - 0.9, B + G.top.out + 0.6], [-G.half - 0.9, y0]] : [];
      poly('case', 'lugs', [...curve([-w0, y0], [-w0 + 0.4, rootY], [-w1 - 0.6, lug - 3], [-w1, lug + 0.8]), ...curve([w1, lug + 0.8], [w1 + 0.6, lug - 3], [w0 - 0.4, rootY], [w0, y0]), ...window].map(([px, py]) => [px, sy * py]));
    }
  } else for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    const lug = lugEnd(sy);
    let pts;
    if (d.lugStyle === 'classic') {
      const { xr, yr, cx, cy, out, inner: i } = lugGeo;
      pts = [[i - pad, Math.min(yr, B * 0.5)], ...curve([xr + pad, yr], [cx + pad, cy], [out + 0.9 + pad, lug - 3.8], [out + pad, lug - 1]), [out + pad, lug + pad], [i - pad, lug + pad]];
    } else if (d.lugStyle === 'teardrop') {
      const i = lw + 0.15, w = 3.1, y0 = rootY - 1.4;
      pts = [[i - pad, y0 - 0.6], [i + w + pad, y0 - 0.6], [i + w * 0.75 + pad, (y0 + lug) / 2], [i + w * 1.25 + pad, lug], [i + w + pad, lug + 1.3 + pad], [i - pad, lug + 1.3 + pad]];
    } else pts = [[lw * 0.82 - 1, rootY - 1.2], [lw + 2.6, rootY - 0.6], [lw + 3.8, lug - 2.8], [lw + 3.8, lug + 0.4], [lw, lug + 0.4], [lw, rootY + 1]];
    poly('case', 'lugs', pts.map(([px, py]) => [sx * px, sy * py]));
  }

  whole('case', 'case', shape, A, B);
  // crown and pushers: small, so they lie over the flank they grow from
  const crownH = Math.round((G.half + 0.25) * 10) / 10 + (G.guards ? 3 : 0);
  bar('crown', 'crown', slid ? (G.side < 0 ? 180 : 0) : crownDeg, reachX - 1.2, -crownH, reachX + G.gap + G.body + (G.top?.bow ?? 0) + 0.3, crownH, 0, slid ? G.slide : 0);
  for (const deg of G.pushers) bar('crown', 'pushers', deg - 90, pusherR(deg) - 1, -1.95, pusherR(deg) + 3.4, 1.95);

  whole('bezel', 'bezel', bShape, bA, bB);
  if (x.gemCount) {
    // the track the stones sit in, as the drawing places it
    const ga = a + x.bezelWidth / 2, gb = b + x.bezelWidth / 2;
    const room = shaped ? 3.9 * (ga + gb) : 2 * Math.PI * Math.min(ga, A - d.gemSize / 2 - 0.2);
    const r = Math.min(d.gemSize, room / x.gemCount - 0.04) / 2;
    const half = d.gemSetting === 'baguette' ? Math.max(r, (x.bezelWidth - 0.55) / 2) : r;
    const sa = Math.min(ga, A - half - 0.25), sb = Math.min(gb, B - half - 0.25);
    band('bezel', 'gems', bShape, sa + half + 0.3, sb + half + 0.3, Math.min(2 * half + 0.6, sa + half + 0.3 - a));
  }
  whole('dial', 'dial', bShape, a, b);
  spin = d.dialTurn === 'sideways';
  if (onRing && arc && !shaped) poly('dial', 'chapter-ring', [...Array.from({ length: 25 }, (_, i) => at(a, -103 + (i * 206) / 24)), ...Array.from({ length: 25 }, (_, i) => at(a - ringW, 103 - (i * 206) / 24))]);
  else if (onRing) band('dial', 'chapter-ring', bShape, a, b, ringW, arc ? ` clip-path="url(#${u}ar)"` : '', arc ? 3 : Y1);

  // markers: a band over the minute track and the hours; on shaped dials and on a skeleton's ring, a spot per hour
  const spots = marks.length || !onRing ? marks : Array.from({ length: 12 }, (_, h) => [h * 30, shaped ? Math.min((a - ringW / 2) / Math.abs(Math.sin(rad(h * 30)) || 1e-9), (b - ringW / 2) / Math.abs(Math.cos(rad(h * 30)) || 1e-9)) : a - ringW / 2, ringW * 0.3]).filter(([deg]) => !(arc && deg > 93 && deg < 267));
  if (!onRing) {
    const depth = !shaped && marks.length ? Math.max(...marks.map(([deg, m, q]) => edge(deg) - m + q)) + 0.25 : Math.max(2.2, reach * 0.14);
    band('markers', 'markers', bShape, a, b, Math.min(depth, reach * 0.48));
  }
  if (onRing || shaped) for (const [deg, m, q] of spots) { const [px, py] = at(m, deg); disc('markers', 'markers', px, py, Math.max(q + 0.35, onRing ? ringW * 0.42 : 1.2)); }

  // what the calibre fixes on the dial
  let heart = null;
  const features = []; // what already stands on the dial, so the dial's own anchor can keep clear of it
  for (const sd of x.subdials.list) { // small dials: each can be clicked on its own
    heart ??= [sd.x, sd.y];
    features.push([sd.x, sd.y]);
    const [cx, cy] = spin ? [-sd.y, sd.x] : [sd.x, sd.y], rr = sd.r + 0.4;
    put('dial', 'subdial', `circle data-subdial="${sd.index}" cx="${f(cx)}" cy="${f(cy)}" r="${f(rr)}"`, [cx - rr, cy - rr, cx + rr, cy + rr]);
  }
  if (c.complications.includes('openheart')) { const [px, py] = at(inner, turned(9) * 30); heart ??= [px, py]; features.push([px, py]); disc('movement', 'open-heart', px, py, a * 0.26 + 0.5); }
  if (c.datePos && d.dateWindow) { const dx = Math.min(c.movementD / 2 - 3.2, a - 3.2), [px, py] = g.dateAt ?? [dx, 0], k = d.datePosition === 'at-430' ? 0.6 : 0; bar('dial', 'date', 0, px - 2.3 - k, py - 2.05 - k, px + 2.3 + k, py + 2.05 + k); }

  // hands: generous, so a fine hand can still be picked
  if (c.complications.includes('gmt')) bar('hands', 'hands', 128, -1.5, -reach * 0.86 - 0.3, 1.5, 2.6);
  if (!c.complications.includes('smallseconds')) bar('hands', 'hands', 212, -0.9, -reach * 0.9 - 0.3, 0.9, 4.8);
  for (const [deg, L, w] of [[-55, reach * 0.55, Math.max(0.8, reach * 0.066)], [60, reach * 0.83, Math.max(0.62, reach * 0.05)]]) bar('hands', 'hands', deg, -Math.max(w * 2.1, 1.3), -L - 0.4, Math.max(w * 2.1, 1.3), 3.2);
  disc('hands', 'hands', 0, 0, 1.9);

  const mid = ([x0, y0, x1, y1]) => [(x0 + x1) / 2, (y0 + y1) / 2];
  const first = spots.find(([deg]) => deg === 0) ?? spots[0];
  const points = {
    case: [-(A + bA) / 2, 0], bezel: [0, -(bB + b) / 2], dial: [[0, b * 0.5], [-a * 0.4, b * 0.4], [a * 0.4, b * 0.4], [0, -b * 0.42]].find(([px, py]) => features.every(([qx, qy]) => Math.hypot(px - qx, py - qy) > a * 0.36)) ?? [0, b * 0.5], markers: first ? at(first[1], first[0]) : at(edge(0) - 1.5, 0),
    hands: at(reach * 0.45, 60), crystal: [-a * 0.42, -b * 0.55], crown: regions.crown ? mid(regions.crown) : [flank, 0],
    strap: [0, (lug + Math.min(end, Y1)) / 2], movement: heart ?? [0, 0],
  };
  // the buckle is under the wrist, out of the front drawing: its anchor is the far end of the lower strap
  if (boxes.strap) { points.buckle = [0, Math.max(boxes.strap[1], Math.min(boxes.strap[3], Math.min(end, Y1) - 1.5))]; boxes.buckle = boxes.strap; } else points.buckle = points.strap;
  if (spin) for (const k of ['dial', 'markers', 'hands', 'movement']) points[k] = [-points[k][1], points[k][0]];
  const anchors = {};
  for (const key of PART_KEYS) anchors[key] = { x: f(clampX(points[key][0])), y: f(clampY(points[key][1])), box: boxes[key] ?? boxes.dial };
  return { svg: `<g data-parts="" fill="transparent" stroke="none">${svg}</g>`, anchors };
}

let anchorsFor = null; // the last design asked about, so nine questions cost one drawing
/**
 * Where a part is in the top view: `{ x, y }` in viewBox units to anchor a popover on, and
 * `box` ([x0, y0, x1, y1]) to zoom to. Crystal and movement have no shape of their own: they
 * answer with a point on the glass and the calibre's own feature (or the centre), over the dial's box.
 */
export function partAnchor(design, key, { crop = false } = {}) {
  if (!PART_KEYS.includes(key)) return null;
  const id = `${crop}${JSON.stringify(normalize(design))}`;
  if (anchorsFor?.id !== id) anchorsFor = { id, anchors: drawTop(design, { crop, detail: 'thumb', parts: true }).anchors };
  const { x, y, box } = anchorsFor.anchors[key];
  return { x, y, box: [...box] };
}

/**
 * The watch from above. `parts: true` appends a transparent hit layer as the last group of the
 * drawing (see `hitLayer`); without it the markup is exactly what it always was.
 */
export const renderTop = (design, options) => drawTop(design, options).svg;
/**
 * The watch's outline as it is seen from behind, for the Back view: `strap` (the strap from its lining, or the bracelet's
 * inner face), `body` (lugs, crown, pushers, crown guards and the case band, mirrored so 3 o'clock is on the left) and their `defs`.
 * It is the front drawing's own geometry, so the back can never disagree with the front.
 */
export const outerArt = (design) => drawTop(design, { outer: true }).outer;

function drawTop(design, { crop = false, detail = 'full', parts = false, outer = false } = {}) {
  const fine = detail !== 'thumb';
  // free design: `d0` is the design itself; `d` is the same design with every free colour written over the catalogue tone it replaces
  const d0 = normalize(design), x = derive(d0), d = drawnView(d0), c = x.caliber, u = `w${++serial}`;
  const url = (n) => `url(#${u}${n})`;
  const M = metalFor(d), metal = M.base, shape = d.caseShape, shaped = Boolean(x.shape.shapedDial);
  const A = d.caseDiameter / 2, B = x.caseLength / 2;
  const a = x.dialD / 2, b = shaped ? a + (B - A) : a;
  const bShape = shaped ? shape : 'round';
  // distance from centre to the dial edge along a clock angle
  const edge = (deg) => (shaped ? Math.min(a / Math.abs(Math.sin(rad(deg)) || 1e-9), b / Math.abs(Math.cos(rad(deg)) || 1e-9)) : a);
  const mop = d.dialFinish === 'mop', meteorite = d.dialFinish === 'meteorite';
  const skel = d.dialFinish === 'skeleton';
  // a hardstone is its own colour; wood veneer keeps the chosen stain over its brown
  const dialBase = LUME[d.lume] && d.lumeDial === 'full' && !skel ? LUME[d.lume] : skel ? '#17140f' : mop ? mix(d.dialColor, '#f4f1ee', 0.3) : STONE_ART[d.dialArt] ?? (d.dialArt === 'wood' ? mix(d.dialColor, '#8a5730', 0.5) : d.dialColor);
  const dark = luma(dialBase) <= 0.55;
  const ink = dark ? '#eeeade' : '#1b1b20';
  const lume = LUME[d.lume];
  // everything buyers ask for: what the newer choices change in the picture
  const strapKind = { silicone: 'rubber', canvas: 'nato' }[d.strap] ?? d.strap; // drawn on the nearest strap, then told apart
  const handGlow = d.handLume === 'plain' ? null : lume;
  const mkMake = markerMakeOf(d), flatMk = d.markerMake === 'printed' || mkMake === 'cutout';
  const cutInk = mkMake === 'cutout' ? lume ?? shade(dialBase, dark0(dialBase) ? 0.35 : -0.5) : null;
  let dateAt = null;
  const lug = x.lugToLug / 2, lw = d.lugWidth / 2;
  const tone = HANDS[d.handColor];
  const gilt = d.handColor === 'gold';
  // what the indices stand on: the chapter ring of a skeleton, else the dial
  const onRing = skel && d.chapterRing !== 'none';
  const paleGround = luma(onRing ? CHAPTER[d.chapterColor] : dialBase) > 0.55;
  const printInk = skel ? (paleGround ? '#17161a' : '#eee6d2') : ink;
  const applied = TINT[d.markerColor] ?? (skel ? (d.chapterColor === 'gilt' || paleGround ? '#1b1a1f' : '#dcbc72') : gilt ? '#d8b566' : d.handColor === 'blued' && !dark ? '#3a5294' : d.handColor === 'black' && !dark ? '#2a2a30' : '#d5d8de');
  const trim = TINT[d.markerColor] ?? (gilt || (d.coating !== 'dlc-black' && (d.coating === 'pvd-gold' || d.coating === 'pvd-rose' || /gold-(yellow|rose|14k)|bronze/.test(d.caseMaterial))) ? '#d8b566' : '#d5d8de');
  const brushed = M.finish === 'brushed' || M.finish === 'mixed';
  const matte = M.finish === 'beadblast';
  const carbon = d.caseMaterial === 'forged-carbon' && d.coating === 'none';
  const sc = d.strapColor;
  const rnd = noise(7919 + Math.round(a * 100));

  // ---------- paints ----------
  const caseStops = {
    polished: [[0, M.light(1)], [0.16, M.light(0.25)], [0.27, M.dark(0.75)], [0.33, M.light(0.9)], [0.47, metal], [0.66, M.dark(0.45)], [0.78, M.light(0.65)], [0.88, M.dark(0.15)], [1, M.dark(0.95)]],
    mixed: [[0, M.light(0.95)], [0.22, M.light(0.2)], [0.42, M.dark(0.45)], [0.56, M.light(0.55)], [0.74, metal], [1, M.dark(0.85)]],
    brushed: [[0, M.light(0.8)], [0.3, M.light(0.15)], [0.55, M.light(0.45)], [0.75, M.dark(0.3)], [1, M.dark(0.8)]],
    beadblast: [[0, M.light(0.85)], [0.5, metal], [1, M.dark(0.9)]],
  }[M.finish];

  let defs = `<linearGradient id="${u}m" x1="0" y1="0" x2="1" y2="1">${stops(caseStops)}</linearGradient>
  <linearGradient id="${u}r" x1="1" y1="0" x2="0" y2="1">${stops([[0, M.dark(0.3)], [0.2, M.light(0.95)], [0.4, M.dark(0.55)], [0.62, M.light(0.3)], [0.8, M.light(1)], [1, M.dark(0.7)]])}</linearGradient>
  <linearGradient id="${u}e" x1="0" y1="0" x2="1" y2="1">${stops([[0, M.light(1)], [0.35, M.light(0.35)], [0.55, M.dark(0.6)], [0.8, M.light(0.7)], [1, M.dark(0.5)]])}</linearGradient>
  <linearGradient id="${u}v" x1="0" y1="0" x2="1" y2="0">${stops([[0, M.dark(0.8)], [0.18, M.light(0.9)], [0.45, metal], [0.62, M.light(0.45)], [0.85, M.dark(0.35)], [1, M.dark(0.9)]])}</linearGradient>
  <linearGradient id="${u}h" x1="0" y1="0" x2="0" y2="1">${stops([[0, M.dark(0.7)], [0.22, M.light(0.85)], [0.5, metal], [0.72, M.dark(0.5)], [0.88, M.light(0.4)], [1, M.dark(0.8)]])}</linearGradient>
  <linearGradient id="${u}g" x1="0" y1="0" x2="1" y2="1">${stops([[0, '#ffffff'], [0.3, mix(applied, '#ffffff', 0.3)], [0.52, mix(applied, '#000000', 0.45)], [0.72, mix(applied, '#ffffff', 0.55)], [1, mix(applied, '#000000', 0.5)]])}</linearGradient>
  <linearGradient id="${u}t" x1="0" y1="0" x2="1" y2="1">${stops([[0, '#ffffff'], [0.3, mix(trim, '#ffffff', 0.3)], [0.52, mix(trim, '#000000', 0.42)], [0.72, mix(trim, '#ffffff', 0.5)], [1, mix(trim, '#000000', 0.45)]])}</linearGradient>
  <radialGradient id="${u}d" gradientUnits="userSpaceOnUse" cx="${f(-a * 0.3)}" cy="${f(-b * 0.38)}" r="${f(Math.max(a, b) * 1.75)}">${stops([[0, shade(dialBase, { matte: 0.09, enamel: 0.2, sunburst: 0.22 }[d.dialFinish] ?? 0.2)], [0.45, dialBase], [1, shade(dialBase, d.dialFinish === 'matte' ? -0.28 : -0.52)]])}</radialGradient>
  <clipPath id="${u}k">${outline(bShape, a, b, '')}</clipPath>`;

  // fine surface textures, drawn once and tiled
  if (brushed) defs += `<pattern id="${u}br" width="1.3" height="6" patternUnits="userSpaceOnUse"><path d="M .12 0 V 6 M .77 0 V 6" stroke="#fff" stroke-width=".07" opacity=".22"/><path d="M .4 0 V 6 M 1.08 0 V 6" stroke="#000" stroke-width=".09" opacity=".2"/></pattern>`;
  if (matte || d.dialFinish === 'matte') {
    let dots = '';
    for (let i = 0; i < 46; i++) dots += `<circle cx="${f(rnd() * 3)}" cy="${f(rnd() * 3)}" r=".07" fill="${i % 2 ? '#fff' : '#000'}" opacity=".3"/>`;
    defs += `<pattern id="${u}gn" width="3" height="3" patternUnits="userSpaceOnUse">${dots}</pattern>`;
  }
  if (carbon) {
    let flakes = '';
    for (let i = 0; i < 70; i++) {
      const px = rnd() * 13, py = rnd() * 13, t = rnd() * 6.3, l = 1 + rnd() * 2.6, w = 0.3 + rnd() * 0.9;
      flakes += `<path d="M ${f(px)} ${f(py)} l ${f(Math.cos(t) * l)} ${f(Math.sin(t) * l)} l ${f(-Math.sin(t) * w)} ${f(Math.cos(t) * w)} Z" fill="${rnd() > 0.45 ? '#aeb4c2' : '#000'}" opacity="${f(0.08 + rnd() * 0.3)}"/>`;
    }
    defs += `<pattern id="${u}cf" width="13" height="13" patternUnits="userSpaceOnUse">${flakes}</pattern>`;
  }
  const texture = carbon ? url('cf') : !fine ? null : matte ? url('gn') : brushed ? url('br') : null;

  // ---------- strap ----------
  const bracelet = d.strap === 'bracelet', mesh = d.strap === 'milanese';
  const leather = ['calf', 'alligator', 'cordovan', 'lizard', 'ostrich', 'suede'].includes(d.strap);
  // knock-on effects: the crown, the pushers and the room they take, as the engine measured them (consequences.js)
  // `outer` draws the watch as it is seen from behind: the crown and pushers change side, the light stays upper left
  const G = outer ? { ...x.crown, at: (360 - x.crown.at) % 360, side: -x.crown.side, pushers: x.crown.pushers.map((p) => (360 - p) % 360) } : x.crown, topExtra = x.topExtra, lugEnd = (sy) => (sy < 0 ? lug + topExtra : lug), sideways = d.dialTurn === 'sideways';
  const end = 49, top = Math.max(B - 5.5, 6), endW = lw * (d.strap === 'nato' ? 1 : strapKind === 'rubber' ? 0.9 : d.strap === 'bracelet' && d.braceletTaper === 'taper' ? 0.68 : d.strap === 'bracelet' || d.strap === 'milanese' ? 0.84 : { straight: 1, strong: 0.72 }[d.strapTaper] ?? 0.84);
  const widthAt = (y) => (y <= lug ? lw : lw - ((lw - endW) * (y - lug)) / Math.max(end - lug, 1));
  const strapPath = (inset = 0) => `M ${f(-lw + inset)} ${f(top)} L ${f(lw - inset)} ${f(top)} L ${f(lw - inset)} ${f(lug)} C ${f(lw - inset)} ${f(lug + 6)} ${f(endW - inset)} ${f(end - 8)} ${f(endW - inset)} ${end} L ${f(-endW + inset)} ${end} C ${f(-endW + inset)} ${f(end - 8)} ${f(-lw + inset)} ${f(lug + 6)} ${f(-lw + inset)} ${f(lug)} Z`;
  // free design: the placed details of this watch, one string per layer of the drawing (details.js)
  const fx = detailLayers(d0, x, { u, a, b, A, B, bA: Math.min(a + x.bezelWidth, A - 0.4), metal: { base: metal, light: M.light(0.8), dark: M.dark(0.8) }, applied, ink, dialBase, skel, strap: { path: strapPath(0.12), topExtra } });
  defs += fx.defs;

  if (!bracelet) {
    // cross-wise padding: rounded, lit from the left
    const gloss = { cordovan: 0.2, calf: 0.13, alligator: 0.11, lizard: 0.17, ostrich: 0.12, suede: 0.03, rubber: 0.1, nato: 0.08, milanese: 0, silicone: 0.035, canvas: 0.04 }[d.strap] ?? 0.1;
    defs += mesh
      ? `<linearGradient id="${u}s" x1="0" y1="0" x2="1" y2="0">${stops([[0, '#000', 0.65], [0.14, '#fff', 0.28], [0.34, '#fff', 0.02], [0.52, '#fff', 0.34], [0.72, '#000', 0.1], [1, '#000', 0.68]])}</linearGradient>`
      : `<linearGradient id="${u}s" x1="0" y1="0" x2="1" y2="0">${stops([[0, '#000', 0.66], [0.05, '#000', 0.26], [0.13, '#fff', f(gloss * 0.45)], [0.3, '#fff', gloss], [0.44, '#fff', f(gloss * 0.3)], [0.6, '#000', 0.04], [0.83, '#000', 0.24], [0.95, '#000', 0.5], [1, '#000', 0.72]])}</linearGradient>`;
  }
  if (mesh) defs += `<pattern id="${u}w" width="1.1" height=".9" patternUnits="userSpaceOnUse"><rect width="1.1" height=".9" fill="${M.dark(0.55)}"/><path d="M 0 .66 Q .275 -.06 .55 .24 T 1.1 .66" fill="none" stroke="${metal}" stroke-width=".34"/><path d="M .12 .42 Q .3 .08 .5 .18" fill="none" stroke="${M.light(1)}" stroke-width=".13"/><path d="M .55 .9 Q .8 .55 1.1 .9 M 0 .9 Q .2 .7 .3 .9" fill="none" stroke="${M.light(0.4)}" stroke-width=".18"/></pattern>`;
  if (strapKind === 'nato' && fine) defs += `<pattern id="${u}w" width="1.5" height=".76" patternUnits="userSpaceOnUse"><path d="M 0 .2 Q .375 .02 .75 .2 T 1.5 .2" fill="none" stroke="#fff" stroke-width=".2" opacity=".17"/><path d="M 0 .56 Q .375 .4 .75 .56 T 1.5 .56" fill="none" stroke="#000" stroke-width=".25" opacity=".34"/><path d="M .36 0 V .76 M 1.11 0 V .76" stroke="#000" stroke-width=".09" opacity=".22"/></pattern>`;
  if (d.strap === 'calf' && fine) {
    // pebble grain: short curved creases, each with its lit lip, and a few pores
    let grain = '';
    for (let i = 0; i < 64; i++) {
      const px = rnd() * 6, py = rnd() * 6, t = rnd() * 6.3, l = 0.3 + rnd() * 0.55, bend = (rnd() - 0.5) * 0.6;
      const path = `M ${f(px)} ${f(py)} q ${f((Math.cos(t) * l) / 2 - Math.sin(t) * bend)} ${f((Math.sin(t) * l) / 2 + Math.cos(t) * bend)} ${f(Math.cos(t) * l)} ${f(Math.sin(t) * l)}`;
      grain += `<path d="${path}" stroke="#000" stroke-width=".11" opacity=".34"/><path d="${path}" transform="translate(.08 .11)" stroke="#fff" stroke-width=".08" opacity=".14"/>`;
      if (i % 4 === 0) grain += `<circle cx="${f(rnd() * 6)}" cy="${f(rnd() * 6)}" r=".09" fill="#000" stroke="none" opacity=".3"/>`;
    }
    defs += `<pattern id="${u}w" width="6" height="6" patternUnits="userSpaceOnUse" fill="none" stroke-linecap="round">${grain}</pattern>`;
  }
  if (d.strap === 'lizard') {
    // small square-round scales in staggered rows
    let scales = '';
    for (let row = 0; row < 4; row++) for (let col = -1; col < 4; col++) {
      const px = col * 1.1 + (row % 2) * 0.55, py = row * 0.85;
      scales += `<rect x="${f(px + 0.06)}" y="${f(py + 0.05)}" width=".98" height=".76" rx=".32" fill="${shade(sc, [0.1, -0.04, 0.03, -0.1][(row + col + 4) % 4])}"/><path d="M ${f(px + 0.22)} ${f(py + 0.2)} q .3 -.14 .62 0" fill="none" stroke="#fff" stroke-width=".12" opacity=".3"/>`;
    }
    defs += `<pattern id="${u}w" width="3.3" height="3.4" patternUnits="userSpaceOnUse"><rect width="3.3" height="3.4" fill="${shade(sc, -0.5)}"/>${scales}</pattern>`;
  }
  if (d.strap === 'ostrich') {
    // raised quill follicles scattered over a soft grain
    let quills = '';
    [[1.1, 0.9], [4.6, 1.5], [7.4, 0.8], [2.9, 3.1], [6.2, 3.8], [0.9, 5], [4.1, 5.6], [7.6, 6.1], [2.2, 7.5], [5.8, 7.7]].forEach(([x0, y0], i) => {
      const r = 0.42 + (i % 3) * 0.09;
      quills += `<circle cx="${f(x0 + 0.14)}" cy="${f(y0 + 0.2)}" r="${f(r * 1.25)}" fill="#000" opacity=".3"/><circle cx="${x0}" cy="${y0}" r="${f(r)}" fill="${shade(sc, 0.09)}"/><path d="M ${f(x0 - r * 0.7)} ${f(y0)} a ${f(r * 0.7)} ${f(r * 0.7)} 0 0 1 ${f(r * 0.8)} ${f(-r * 0.7)}" fill="none" stroke="#fff" stroke-width=".14" opacity=".4"/><circle cx="${f(x0 + 0.08)}" cy="${f(y0 + 0.1)}" r="${f(r * 0.3)}" fill="${shade(sc, -0.45)}"/>`;
    });
    defs += `<pattern id="${u}w" width="8.6" height="8.6" patternUnits="userSpaceOnUse">${quills}</pattern>`;
  }
  if (d.strap === 'suede') {
    // napped leather: short raised fibres, no shine
    let nap = '';
    const r = noise(6011);
    for (let i = 0; i < (fine ? 210 : 60); i++) nap += `<path d="M ${f(r() * 5)} ${f(r() * 5)} l ${f((r() - 0.5) * 0.3)} ${f(0.15 + r() * 0.35)}" stroke="${i % 2 ? '#fff' : '#000'}" stroke-width=".12" opacity="${i % 2 ? 0.16 : 0.24}"/>`;
    defs += `<pattern id="${u}w" width="5" height="5" patternUnits="userSpaceOnUse">${nap}</pattern>`;
  }
  if (d.strap === 'rubber' && fine) defs += `<pattern id="${u}w" width=".7" height=".7" patternUnits="userSpaceOnUse"><circle cx=".2" cy=".2" r=".13" fill="#fff" opacity=".07"/><circle cx=".55" cy=".55" r=".13" fill="#000" opacity=".22"/></pattern>`;
  if (d.strap === 'alligator') {
    // each scale is a small pillow: lit on its upper left, rolling into the crease
    defs += `<linearGradient id="${u}al" x1="0" y1="0" x2=".7" y2="1">${stops([[0, shade(sc, 0.2)], [0.35, shade(sc, 0.05)], [0.72, shade(sc, -0.06)], [1, shade(sc, -0.36)]])}</linearGradient>`;
  }
  if (bracelet) {
    // outer links are satin and roll off at the sides; centre links are polished, in hard bands
    const satin = matte ? 0.35 : 1;
    defs += `<linearGradient id="${u}lo" x1="0" y1="0" x2="0" y2="1">${stops([[0, M.light(0.95 * satin)], [0.14, M.light(0.45)], [0.5, metal], [0.82, M.dark(0.25)], [1, M.dark(0.7)]])}</linearGradient>
    <linearGradient id="${u}lc" x1="0" y1="0" x2="0" y2="1">${stops(matte ? [[0, M.light(0.6)], [0.4, metal], [1, M.dark(0.55)]] : [[0, M.light(1)], [0.2, M.light(0.3)], [0.38, M.dark(0.6)], [0.52, M.light(0.15)], [0.72, M.light(0.85)], [0.86, M.dark(0.2)], [1, M.dark(0.75)]])}</linearGradient>
    <linearGradient id="${u}lx" x1="0" y1="0" x2="1" y2="0">${stops([[0, '#000', 0.6], [0.07, '#fff', f(0.3 * satin)], [0.16, '#000', 0], [0.34, '#fff', f(0.3 * satin)], [0.55, '#000', 0], [0.84, '#000', 0.16], [0.94, '#fff', f(0.14 * satin)], [1, '#000', 0.65]])}</linearGradient>`;
  }
  defs += `<linearGradient id="${u}f" gradientUnits="userSpaceOnUse" x1="0" y1="${f(lug)}" x2="0" y2="${end}">${stops([[0, '#000', 0], [0.45, '#000', 0.04], [1, '#000', 0.62]])}</linearGradient>
  <linearGradient id="${u}n" gradientUnits="userSpaceOnUse" x1="0" y1="${f(B - 1)}" x2="0" y2="${f(lug + 1.6)}">${stops([[0, '#000', 0.55], [1, '#000', 0]])}</linearGradient>`;

  const handSewn = d.strapMake === 'hand' && (leather || d.strap === 'canvas');
  const stitches = (inset) => {
    const bold = d.stitching === 'contrast';
    const thread = d.stitchTint || (bold ? (luma(sc) > 0.55 ? '#3a2418' : '#f3e9d2') : d.strap === 'nato' ? shade(sc, -0.28) : mix(sc, '#f1e6cf', d.strap === 'calf' ? 0.3 : 0.2)); // free design: any thread colour
    const seam = strapPath(inset);
    if (handSewn) {
      // saddle stitch, sewn by hand with two needles: longer, fatter stitches that lean, each from its own awl hole, inside a creased line
      const crease = strapPath(inset - 0.5), w = bold ? 0.5 : 0.42;
      return `<path data-stitch="hand" d="${crease}" fill="none" stroke="#000" stroke-width=".16" opacity=".5"/><path d="${crease}" transform="translate(.1 .12)" fill="none" stroke="#fff" stroke-width=".1" opacity=".22"/>`
        + `<path d="${seam}" fill="none" stroke="#000" stroke-width=".5" stroke-linecap="round" opacity=".7" stroke-dasharray=".01 2.19"/>`
        + `<path d="${seam}" transform="translate(.14 .18)" fill="none" stroke="#000" stroke-width="${f(w)}" opacity=".45" stroke-dasharray="1.55 .65" stroke-dashoffset="-.32"/>`
        + `<path d="${seam}" transform="translate(-.07 0)" fill="none" stroke="${thread}" stroke-width="${f(w)}" stroke-linecap="round" stroke-dasharray=".7 1.5" stroke-dashoffset="-.4"/><path d="${seam}" transform="translate(.07 0)" fill="none" stroke="${thread}" stroke-width="${f(w)}" stroke-linecap="round" stroke-dasharray=".7 1.5" stroke-dashoffset="-1.1"/>`
        + `<path d="${seam}" transform="translate(-.1 -.08)" fill="none" stroke="#fff" stroke-width=".1" opacity=".35" stroke-dasharray="1.2 1" stroke-dashoffset="-.5"/>`;
    }
    return `<path d="${seam}" transform="translate(.12 .16)" fill="none" stroke="#000" stroke-width=".32" opacity=".45" stroke-dasharray="1.25 .65"/><path d="${seam}" fill="none" stroke="${thread}" stroke-width="${bold ? 0.4 : 0.3}" stroke-linecap="round" stroke-dasharray="1.15 .75"/>`;
  };

  /** One half of the strap, drawn downwards; the upper half is its mirror image (metal is redrawn so light stays above). */
  const half = (lower) => {
    let s = '';
    if (bracelet) {
      const sy = lower ? 1 : -1;
      const Y = (y, h = 0) => f(lower ? y : -y - h);
      const linkH = 3.7;
      s += `<path d="${strapPath(0.15)}" fill="${M.dark(0.9)}"${lower ? '' : ' transform="scale(1 -1)"'}/>`;
      const link = (x0, y, w, h, fill, rx) => {
        const top = Y(y, h);
        let g = `<rect x="${f(x0)}" y="${top}" width="${f(w)}" height="${f(h)}" rx="${rx}" fill="${fill}"/>`;
        if (texture) g += `<rect x="${f(x0)}" y="${top}" width="${f(w)}" height="${f(h)}" rx="${rx}" fill="${texture}"/>`;
        // chamfer catching the lamp on the upper edge, shadow under the lower one
        return `${g}<path d="M ${f(x0 + rx)} ${f(top + 0.16)} h ${f(w - 2 * rx)}" stroke="${M.light(1)}" stroke-width=".17" opacity="${matte ? 0.35 : 0.85}"/><path d="M ${f(x0 + rx)} ${f(top + h - 0.06)} h ${f(w - 2 * rx)}" stroke="${M.dark(1)}" stroke-width=".2" opacity=".8"/>`;
      };
      for (let y = lug + 0.4; y < end; y += linkH) {
        const w = widthAt(y + linkH / 2), mid = w * 0.4;
        for (const sx of [-1, 1]) s += link(sx < 0 ? -w : mid + 0.14, y, w - mid - 0.14, linkH - 0.3, url('lo'), 0.5);
        // shadow of the raised centre link on its neighbours
        s += `<rect x="${f(-mid + 0.25)}" y="${Y(y + linkH * 0.42 + 0.45, linkH - 0.24)}" width="${f(mid * 2)}" height="${linkH - 0.24}" rx="1" fill="#000" opacity=".4"/>`;
        s += link(-mid, y + linkH * 0.42, mid * 2, linkH - 0.26, url(matte ? 'lo' : 'lc'), 0.85);
        s += `<rect x="${f(-w)}" y="${Y(y, linkH)}" width="${f(2 * w)}" height="${linkH}" fill="${url('lx')}"/>`;
      }
      // solid end link, hugging the case and stepping down between the lugs
      const e = (x0, y) => `${f(x0)} ${f(y * sy)}`;
      s += `<path d="M ${e(-lw + 0.08, top)} L ${e(lw - 0.08, top)} L ${e(lw - 0.08, lug + 0.7)} Q ${e(lw * 0.55, lug + 0.1)} ${e(lw * 0.4, lug + 1.5)} L ${e(-lw * 0.4, lug + 1.5)} Q ${e(-lw * 0.55, lug + 0.1)} ${e(-lw + 0.08, lug + 0.7)} Z" fill="${url('lo')}" stroke="${M.dark(0.95)}" stroke-width=".18"/>`;
      s += `<rect x="${f(-lw * 0.4)}" y="${Y(top, lug + 1.4 - top)}" width="${f(lw * 0.8)}" height="${f(lug + 1.4 - top)}" rx=".5" fill="${url(matte ? 'lo' : 'lc')}" stroke="${M.dark(0.95)}" stroke-width=".16"/>`;
      s += `<rect x="${f(-lw)}" y="${Y(top, lug + 0.6 - top)}" width="${f(2 * lw)}" height="${f(lug + 0.6 - top)}" fill="${url('lx')}"/>`;
    } else if (mesh) {
      s += `<path d="${strapPath()}" fill="${url('w')}"/><path d="${strapPath()}" fill="${url('s')}"/>`;
      s += `<path d="${strapPath(0.3)}" fill="none" stroke="${M.light(0.5)}" stroke-width=".35" opacity=".6"/>`;
      s += `<rect x="${f(-lw - 0.1)}" y="${f(top)}" width="${f(lw * 2 + 0.2)}" height="${f(lug - top + 1)}" rx=".6" fill="${url('h')}"/>`;
    } else {
      s += `<path d="${strapPath()}" fill="${sc}"/>`;
      if (((d.strap === 'calf' || strapKind === 'nato') && fine) || ['lizard', 'ostrich', 'suede'].includes(d.strap)) s += `<path d="${strapPath()}" fill="${url('w')}"/>`;
      if (d.strap === 'alligator') {
        // square-cut belly scales: broad down the centre, small and tight toward the edges
        const r = noise(lower ? 4243 : 1117);
        const clip = `${u}a${lower ? 1 : 0}`;
        const scaleAt = (x0, x1, y0, h) => {
          const w = x1 - x0, k = Math.min(w, h) * 0.3;
          const j = () => (r() - 0.5) * Math.min(h, w) * 0.2;
          const [ax, ay, bx, by, cx, cy, dx, dy] = [x0 + j(), y0 + j(), x1 + j(), y0 + j(), x1 + j(), y0 + h + j(), x0 + j(), y0 + h + j()];
          return `<path d="M ${f(ax + k)} ${f(ay)} Q ${f((ax + bx) / 2)} ${f((ay + by) / 2 - 0.12)} ${f(bx - k)} ${f(by)} Q ${f(bx)} ${f(by)} ${f(bx)} ${f(by + k)} L ${f(cx)} ${f(cy - k)} Q ${f(cx)} ${f(cy)} ${f(cx - k)} ${f(cy)} Q ${f((cx + dx) / 2)} ${f((cy + dy) / 2 + 0.16)} ${f(dx + k)} ${f(dy)} Q ${f(dx)} ${f(dy)} ${f(dx)} ${f(dy - k)} L ${f(ax)} ${f(ay + k)} Q ${f(ax)} ${f(ay)} ${f(ax + k)} ${f(ay)} Z" fill="${url('al')}"/>`;
        };
        s += `<path d="${strapPath()}" fill="#000" opacity=".5"/><clipPath id="${clip}"><path d="${strapPath(0.1)}"/></clipPath><g clip-path="url(#${clip})">`;
        let y = top + 0.3;
        while (y < end) {
          const h = 1.7 + r() * 1.1, w = widthAt(y + h / 2), split = (r() - 0.5) * w * 0.55;
          s += scaleAt(-w * 0.64, split - 0.1, y + r() * 0.25, h) + scaleAt(split + 0.1, w * 0.64, y + r() * 0.5, h);
          y += h + 0.22;
        }
        for (const sx of [-1, 1]) for (let y2 = top; y2 < end; y2 += 1.25) {
          const w = widthAt(y2), x0 = sx < 0 ? -w - 0.1 : w * 0.66, x1 = sx < 0 ? -w * 0.66 : w + 0.1;
          s += scaleAt(x0, x1, y2 + r() * 0.3, 1.05);
        }
        s += '</g>';
      }
      if (d.strap === 'nato') {
        // second layer of the pass-through strap and its stripe
        s += `<path d="M ${f(-lw * 0.34)} ${f(top)} V ${end} M ${f(lw * 0.34)} ${f(top)} V ${end}" stroke="#000" stroke-width=".2" opacity=".4"/><rect x="${f(-lw * 0.18)}" y="${f(top)}" width="${f(lw * 0.36)}" height="${f(end - top)}" fill="${luma(sc) > 0.45 ? '#000' : '#fff'}" opacity=".13"/>`;
      }
      if (d.strap === 'rubber' && fine) s += `<path d="${strapPath()}" fill="${url('w')}"/>`;
      s += `<path d="${strapPath()}" fill="${url('s')}"/>`;
      if (d.strap === 'rubber') {
        const w = lw * 0.55;
        s += `<path d="M ${f(-w)} ${f(lug + 2)} C ${f(-w)} ${f(lug + 9)} ${f(-w * 0.65)} ${end - 6} ${f(-w * 0.65)} ${end} H ${f(w * 0.65)} C ${f(w * 0.65)} ${end - 6} ${f(w)} ${f(lug + 9)} ${f(w)} ${f(lug + 2)} Z" fill="#000" opacity=".16" stroke="#fff" stroke-opacity=".16" stroke-width=".22"/>`;
        for (let y = lug + 4; y < lug + 15 && y < end - 2; y += 2.5) s += `<rect x="${f(-w * 0.72)}" y="${f(y)}" width="${f(w * 1.44)}" height="1.1" rx=".55" fill="#000" opacity=".48"/><path d="M ${f(-w * 0.62)} ${f(y + 1.22)} h ${f(w * 1.24)}" stroke="#fff" stroke-width=".18" opacity=".2"/>`;
      } else if (d.strap === 'silicone') {
        // moulded in one piece: no seam and no stitches, only a soft channel down the middle
        const w = lw * 0.5;
        s += `<path d="M ${f(-w)} ${f(lug + 1.5)} C ${f(-w)} ${f(lug + 9)} ${f(-w * 0.7)} ${end - 6} ${f(-w * 0.7)} ${end} H ${f(w * 0.7)} C ${f(w * 0.7)} ${end - 6} ${f(w)} ${f(lug + 9)} ${f(w)} ${f(lug + 1.5)} Z" fill="#000" opacity=".1" stroke="#fff" stroke-opacity=".1" stroke-width=".2"/>`;
      } else {
        // turned edge, then saddle stitching
        s += `<path d="${strapPath(0.28)}" fill="none" stroke="#000" stroke-width=".4" opacity=".5"/><path d="${strapPath(0.6)}" fill="none" stroke="#fff" stroke-width=".12" opacity=".14"/>`;
        if (d.stitching !== 'none') s += stitches(d.strap === 'nato' ? 0.75 : 1.25);
      }
      if (d.strap === 'rubber' && d.stitching === 'contrast') s += stitches(1.1);
      if (leather) {
        // flex creases where the strap leaves the spring bar, each with a lit lip
        for (const [dy, sag, op, inset] of [[-1.5, 0.7, 0.34, 0.3], [1.7, 0.9, 0.16, 1.6], [3.6, 0.5, 0.09, 3]]) {
          const crease = `M ${f(-lw + inset)} ${f(lug + dy)} Q ${f(lw * 0.1)} ${f(lug + dy + sag)} ${f(lw - inset)} ${f(lug + dy - 0.1)}`;
          s += `<path d="${crease}" fill="none" stroke="#000" stroke-width=".5" opacity="${op}"/><path d="${crease}" transform="translate(0 .42)" fill="none" stroke="#fff" stroke-width=".2" opacity="${f(op * 0.45)}"/>`;
        }
      }
    }
    // strap curves away from the light, and dives under the case
    const flip = bracelet && !lower ? ' transform="scale(1 -1)"' : '';
    s += `<path d="${strapPath()}" fill="${url('f')}"${flip}/><path d="${strapPath()}" fill="${url('n')}"${flip}/>`;
    return s;
  };

  // ---------- the strap seen from behind, for the Back view: its lining, how it is sewn, how it comes off ----------
  const backStrap = () => {
    const quick = d.strapBars === 'quick' && d.lugStyle !== 'wire';
    // the small lever of a quick-release bar, in its slot beside the lug
    const lever = (y) => `<rect data-bars="quick" x="${f(-lw * 0.78)}" y="${f(y - 0.62)}" width="${f(lw * 0.95)}" height="1.24" rx=".62" fill="#000" opacity=".62"/><path d="M ${f(-lw * 0.78 + 0.5)} ${f(y + 0.7)} h ${f(lw * 0.95 - 1)}" stroke="#fff" stroke-width=".1" opacity=".3"/><rect x="${f(-lw * 0.2)}" y="${f(y - 0.34)}" width="${f(lw * 0.3)}" height=".68" fill="#b9bcc2"/><circle cx="${f(-lw * 0.36)}" cy="${f(y)}" r=".74" fill="#d9dbe0" stroke="#3c3d42" stroke-width=".14"/><circle cx="${f(-lw * 0.4)}" cy="${f(y - 0.1)}" r=".36" fill="#fff" opacity=".7"/>`;
    if (bracelet) {
      let g = '';
      const linkH = 3.7, adjust = 5; // the last links before the clasp come out, to size the bracelet
      for (const sy of [1, -1]) {
        const Y = (y, h = 0) => f(sy > 0 ? y : -y - h);
        g += `<path d="${strapPath(0.15)}" fill="${M.dark(0.9)}"${sy > 0 ? '' : ' transform="scale(1 -1)"'}/>`;
        const flat = (x0, y, w, h) => `<rect x="${f(x0)}" y="${Y(y, h)}" width="${f(w)}" height="${f(h)}" rx=".35" fill="${url('lo')}"/>${texture ? `<rect x="${f(x0)}" y="${Y(y, h)}" width="${f(w)}" height="${f(h)}" rx=".35" fill="${texture}"/>` : ''}<path d="M ${f(x0 + 0.3)} ${f(Number(Y(y, h)) + 0.14)} h ${f(w - 0.6)}" stroke="${M.light(1)}" stroke-width=".13" opacity=".5"/>`;
        let row = 0;
        const rows = Math.ceil((end - lug - 0.4) / linkH);
        for (let y = lug + 0.4; y < end; y += linkH, row++) {
          const w = widthAt(y + linkH / 2), mid = w * 0.4;
          for (const sx of [-1, 1]) g += flat(sx < 0 ? -w : mid + 0.14, y, w - mid - 0.14, linkH - 0.3);
          g += flat(-mid, y + linkH * 0.42, mid * 2, linkH - 0.26);
          g += `<rect x="${f(-w)}" y="${Y(y, linkH)}" width="${f(2 * w)}" height="${linkH}" fill="${url('lx')}"/>`;
          if (row >= rows - adjust) {
            const cy = Number(Y(y + linkH * 0.42, linkH - 0.26)) + (linkH - 0.26) / 2;
            // pinned links carry an arrow for the way the pin is pushed out; screwed links show the slotted head at each edge
            if (d.braceletFix === 'screws') for (const sx of [-1, 1]) g += `<circle data-fix="screw" cx="${f(sx * (w - 0.62))}" cy="${f(cy)}" r=".46" fill="${M.light(0.5)}" stroke="${M.dark(1)}" stroke-width=".12"/><path d="M ${f(sx * (w - 0.62) - 0.34)} ${f(cy - 0.12)} L ${f(sx * (w - 0.62) + 0.34)} ${f(cy + 0.12)}" stroke="${M.dark(1)}" stroke-width=".16"/>`;
            else g += `<path data-fix="pin" d="M ${f(-mid * 0.5)} ${f(cy)} H ${f(mid * 0.45)} M ${f(mid * 0.12)} ${f(cy - 0.5)} L ${f(mid * 0.5)} ${f(cy)} L ${f(mid * 0.12)} ${f(cy + 0.5)}" fill="none" stroke="${M.dark(1)}" stroke-width=".17" stroke-linecap="round" stroke-linejoin="round" opacity=".8"/>`;
          }
        }
        const e = (x0, y) => `${f(x0)} ${f(y * sy)}`;
        g += `<path d="M ${e(-lw + 0.08, top)} L ${e(lw - 0.08, top)} L ${e(lw - 0.08, lug + 0.7)} L ${e(-lw + 0.08, lug + 0.7)} Z" fill="${url('lo')}" stroke="${M.dark(0.95)}" stroke-width=".18"/>`;
        if (quick) g += `<g${sy > 0 ? '' : ' transform="scale(1 -1)"'}>${lever(lug - 1.5)}</g>`;
        g += `<path d="${strapPath()}" fill="${url('f')}"${sy > 0 ? '' : ' transform="scale(1 -1)"'}/>`;
      }
      return g;
    }
    let h = '';
    if (mesh) {
      h += `<path d="${strapPath()}" fill="${url('w')}"/><path d="${strapPath()}" fill="${url('s')}"/><path d="${strapPath(0.3)}" fill="none" stroke="${M.light(0.5)}" stroke-width=".35" opacity=".6"/>`;
      h += `<rect x="${f(-lw - 0.1)}" y="${f(top)}" width="${f(lw * 2 + 0.2)}" height="${f(lug - top + 1)}" rx=".6" fill="${url('h')}"/>`;
    } else {
      const lined = leather || d.strap === 'canvas', rubberised = lined && d.strapLining === 'rubberised';
      // the lining: soft leather in the strap's own darker tone, or a rubberised layer that sweat cannot reach; a free colour is that colour
      const lining = d0.liningTint || (rubberised ? mix(sc, '#17181b', 0.82) : lined ? mix(sc, '#000000', 0.35) : mix(sc, '#000000', 0.18));
      h += `<path data-layer="lining" d="${strapPath()}" fill="${lining}"/>`;
      if (rubberised) {
        defs += `<pattern id="${u}lr" width="1.3" height="1.3" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="1.3" height="1.3" fill="#000" opacity=".12"/><rect x=".18" y=".18" width=".94" height=".94" rx=".2" fill="#fff" opacity=".1"/><path d="M .2 1.12 H 1.12 V .2" fill="none" stroke="#000" stroke-width=".12" opacity=".45"/></pattern>`;
        h += `<path data-lining="rubberised" d="${strapPath(0.9)}" fill="${url('lr')}"/>`;
      } else if (lined) {
        // nubuck lining: a soft nap and a few pores
        let nap = '';
        const r = noise(3301);
        for (let i = 0; i < 70; i++) nap += `<circle cx="${f(r() * 5)}" cy="${f(r() * 5)}" r="${f(0.05 + r() * 0.07)}" fill="${i % 3 ? '#000' : '#fff'}" opacity="${i % 3 ? 0.2 : 0.12}"/>`;
        defs += `<pattern id="${u}ll" width="5" height="5" patternUnits="userSpaceOnUse">${nap}</pattern>`;
        h += `<path d="${strapPath()}" fill="${url('ll')}"/>`;
      } else if (strapKind === 'nato' && fine) h += `<path d="${strapPath()}" fill="${url('w')}"/>`;
      else if (strapKind === 'rubber') {
        // moulded underside: two channels that let the skin breathe
        for (const sx of [-1, 1]) h += `<path d="M ${f(sx * lw * 0.42)} ${f(lug + 2.5)} L ${f(sx * endW * 0.5)} ${end}" stroke="#000" stroke-width="${f(lw * 0.24)}" stroke-linecap="round" opacity=".3"/><path d="M ${f(sx * lw * 0.42 + lw * 0.13)} ${f(lug + 2.5)} L ${f(sx * endW * 0.5 + lw * 0.13)} ${end}" stroke="#fff" stroke-width=".14" opacity=".14"/>`;
      }
      h += `<path d="${strapPath()}" fill="${url('s')}" opacity="${rubberised ? 0.75 : 0.9}"/>`;
      if (lined) {
        h += `<path d="${strapPath(0.28)}" fill="none" stroke="#000" stroke-width=".4" opacity=".5"/>`;
        if (d.stitching !== 'none') h += stitches(1.25);
      }
    }
    if (quick) h += lever(lug - 1.5);
    h += `<path d="${strapPath()}" fill="${url('f')}"/>`;
    return `<g>${h}</g><g transform="scale(1 -1)">${h}</g>`;
  };

  // knock-on effects: with a crown at 12 the upper strap begins beyond the crown, on longer lugs
  const upperHalf = bracelet ? half(false) : `<g transform="scale(1 -1)">${half(false)}</g>`;
  if (G.top) defs += `<clipPath id="${u}ts"><rect x="-40" y="-140" width="80" height="${f(140 - G.top.strapStart)}"/></clipPath>`;
  let s = (bracelet ? half(true) : `<g>${half(true)}</g>`) + (G.top ? `<g clip-path="${url('ts')}"><g transform="translate(0 ${f(-topExtra)})">${upperHalf}</g></g><path d="M ${f(-lw + 0.2)} ${f(-G.top.strapStart - 0.25)} H ${f(lw - 0.2)}" stroke="#000" stroke-width=".5" opacity=".45"/>` : upperHalf);

  s += fx.strap; // free design: stripes, studs and stones on the strap
  // ---------- soft shadow the head casts on the strap ----------
  for (const [grow, op] of [[2.6, 0.05], [1.8, 0.07], [1.1, 0.11], [0.5, 0.16]]) s += `<g transform="translate(${f(grow * 0.4)} ${f(grow * 0.55)})">${outline(shape, A + grow * 0.5, B + grow * 0.5, `fill="#000" opacity="${op}"`)}</g>`;

  const outerFrom = s.length; // what follows, up to the bezel, is the watch's outline: lugs, crown, pushers and the case band
  // ---------- hand engraving ----------
  const carve = d.engravingMotif !== 'none' && !x.material.specialist ? d.engravingMotif : null;
  const carveCase = carve && d.engravingOn.startsWith('case');
  const carveBezel = carve && d.engravingOn.includes('bezel') && !['dive', 'gmt', 'tachymeter', 'gemset'].includes(d.bezel);
  if (carveCase) defs += `<pattern id="${u}ep" width="3.6" height="2.2" patternUnits="userSpaceOnUse" patternTransform="rotate(58)"><path d="${MOTIFS[carve]}" transform="translate(1.89 1.22) scale(.6)" fill="none" stroke="${M.light(1)}" stroke-width=".3" opacity=".9"/><path d="${MOTIFS[carve]}" transform="translate(1.8 1.1) scale(.6)" fill="none" stroke="${M.dark(1)}" stroke-width=".27" opacity=".85"/></pattern>`;

  // ---------- lugs ----------
  const tipOut = lw + Math.max(2, Math.min(2.9, A * 0.13));
  let lugGeo;
  const lugPath = (lug) => {
    let xr, yr, cx, cy;
    if (shape === 'round') {
      yr = Math.min(A * (G.slender ? 0.97 : 0.52), Math.sqrt(Math.max(A * A - (tipOut + 1.4) ** 2, (A * 0.25) ** 2))); // slender where a crown or pusher stands beside it
      xr = Math.sqrt(A * A - yr * yr) - 0.05;
      const k = (lug - yr) * 0.38;
      [cx, cy] = [Math.max(xr - (yr / A) * k, tipOut + 0.9), yr + (xr / A) * k];
    } else if (shape === 'cushion') {
      [xr, yr] = [A * 0.95, B * 0.66];
      [cx, cy] = [Math.max(A * 0.88, tipOut + 0.6), B * 0.98];
    } else if (shape === 'tonneau') {
      [xr, yr] = [A * 0.91, B * 0.7];
      [cx, cy] = [Math.max(A * 0.76, tipOut + 0.3), B * 0.98];
    } else {
      [xr, yr] = [Math.min(A - 0.05, tipOut + 1.3), B * 0.72];
      [cx, cy] = [xr, B * 0.99];
    }
    const out = Math.max(tipOut, lw + 2);
    const inner = lw + 0.12;
    lugGeo = { xr, yr, cx, cy, out, inner };
    // mirrored in the numbers, not by transform, so every lug is lit from the same upper left
    return (sx, sy) => {
      const P = (px, py) => `${f(sx * px)} ${f(sy * py)}`;
      return {
        body: `M ${P(inner, Math.min(yr, B * 0.5))} L ${P(xr, yr)} C ${P(cx, cy)} ${P(out + 0.9, lug - 3.8)} ${P(out, lug - 1)} Q ${P(out - 0.15, lug + 0.1)} ${P((inner + out) / 2, lug)} Q ${P(inner, lug - 0.1)} ${P(inner, lug - 1)} Z`,
        bevel: `M ${P(xr - 0.5, yr - 0.9)} L ${P(xr - 0.5, yr + 0.1)} C ${P(cx - 0.55, cy)} ${P(out + 0.3, lug - 3.9)} ${P(out - 0.55, lug - 1.1)}`,
        ridge: `M ${P((inner + xr) / 2 + 0.3, yr)} C ${P((inner + cx) / 2 + 0.3, cy)} ${P((inner + out) / 2 + 0.2, lug - 4)} ${P((inner + out) / 2, lug - 1)}`,
        side: `M ${P(inner + 0.16, B * 0.8)} L ${P(inner + 0.16, lug - 0.9)}`,
      };
    };
  };
  const lugAtTop = lugPath(lugEnd(-1)), lugAt = lugPath(lug);
  // the horns bend down to the wrist, so they lose light toward the tips
  for (const [id, sy] of [['lt', -1], ['lb', 1]]) defs += `<linearGradient id="${u}${id}" gradientUnits="userSpaceOnUse" x1="0" y1="${f(sy * B * 0.75)}" x2="0" y2="${f(sy * lug)}">${stops([[0, '#000', 0.3], [0.32, '#000', 0], [0.66, '#fff', sy < 0 ? 0.28 : 0.1], [1, '#000', 0.36]])}</linearGradient>`;
  const solid = (path, sy, lit) => {
    let g = `<path d="${path}" fill="${url('m')}" stroke="${M.dark(0.9)}" stroke-width=".2" stroke-linejoin="round"/>`;
    if (texture) g += `<path d="${path}" fill="${texture}"/>`;
    g += `<path d="${path}" fill="${lit > 0 ? '#fff' : '#000'}" opacity="${f(Math.abs(lit) * 0.26)}"/><path d="${path}" fill="${url(sy < 0 ? 'lt' : 'lb')}"/>`;
    return carveCase ? `${g}<path d="${path}" fill="${url('ep')}"/>` : g;
  };
  const lugs = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sy]) => ({ sx, sy, ...(sy < 0 ? lugAtTop : lugAt)(sx, sy), lit: (sx < 0 ? 0.5 : -0.3) + (sy < 0 ? 0.3 : -0.3) }));
  // where a lug leaves the case
  const rootY = shape === 'round' ? Math.sqrt(Math.max(A * A - (lw + 1.2) ** 2, (A * 0.3) ** 2)) : B * 0.86;
  if (d.lugStyle === 'classic') for (const { sy, lit, body, bevel, ridge, side } of lugs) {
    s += solid(body, sy, lit);
    if (!matte) s += `<path d="${ridge}" fill="none" stroke="#fff" stroke-width=".9" stroke-linecap="round" opacity="${lit > 0 ? 0.2 : 0.09}"/>`;
    s += `<path d="${bevel}" fill="none" stroke="${M.tone(matte ? lit * 0.5 : lit > 0 ? 1 : 0.35)}" stroke-width="${M.finish === 'polished' ? 0.55 : 0.42}" stroke-linecap="round" opacity=".92"/>`;
    s += `<path d="${side}" stroke="${M.dark(0.85)}" stroke-width=".3"/>`;
  }
  else if (d.lugStyle === 'teardrop') for (const { sx, sy, lit } of lugs) {
    const lug = lugEnd(sy);
    // a slender neck swelling into a drop beyond the spring bar
    const P = (px, py) => `${f(sx * px)} ${f(sy * py)}`;
    const i = lw + 0.15, w = 3.1, y0 = rootY - 1.4;
    s += solid(`M ${P(i, y0)} L ${P(i + w * 0.95, y0 - 0.6)} C ${P(i + w * 0.55, y0 + 2.6)} ${P(i + w * 0.3, lug - 4.4)} ${P(i + w * 0.86, lug - 2)} C ${P(i + w * 1.3, lug + 0.3)} ${P(i + w * 0.95, lug + 1.3)} ${P(i + w * 0.5, lug + 1.3)} C ${P(i, lug + 1.3)} ${P(i - 0.05, lug - 0.2)} ${P(i, lug - 1.6)} Z`, sy, lit);
    s += `<ellipse cx="${f(sx * (i + w * 0.45))}" cy="${f(sy * (lug - 1.1))}" rx=".5" ry="1.25" fill="#fff" opacity="${matte ? 0.15 : lit > 0 ? 0.6 : 0.3}"/><path d="M ${P(i + 0.55, y0 + 0.4)} Q ${P(i + 0.75, lug - 4)} ${P(i + 0.7, lug - 2.4)}" fill="none" stroke="${M.light(1)}" stroke-width=".3" stroke-linecap="round" opacity=".6"/>`;
  }
  else if (d.lugStyle === 'wire') {
    for (const sy of [-1, 1]) {
      const lug = lugEnd(sy);
      const yb = sy * (lug - 1.2);
      for (const sx of [-1, 1]) {
        const path = `M ${f(sx * (lw * 0.82))} ${f(sy * (rootY - 0.6))} C ${f(sx * (lw + 2.4))} ${f(sy * (rootY + 0.4))} ${f(sx * (lw + 1.1))} ${f(sy * (lug - 3.4))} ${f(sx * (lw + 1))} ${f(yb)}`;
        s += `<g fill="none" stroke-linecap="round"><path d="${path}" transform="translate(.3 .45)" stroke="#000" stroke-width="1.7" opacity=".35"/><path d="${path}" stroke="${M.dark(0.9)}" stroke-width="1.75"/><path d="${path}" stroke="${M.base}" stroke-width="1.35"/><path d="${path}" transform="translate(-.2 -.2)" stroke="${M.light(1)}" stroke-width=".35" opacity=".85"/></g>`;
      }
      // turned barrels and end caps where the bar leaves the strap
      for (const sx of [-1, 1]) {
        const x0 = sx < 0 ? -lw - 2.7 : lw + 0.15;
        const barrel = `x="${f(x0)}" y="${f(yb - 1.35)}" width="2.55" height="2.7" rx=".7"`;
        s += `<rect ${barrel} fill="${url('h')}" stroke="${M.dark(0.9)}" stroke-width=".18"/>${carveCase ? `<rect ${barrel} fill="${url('ep')}"/>` : ''}<path d="M ${f(x0 + 0.6)} ${f(yb - 1.35)} v 2.7 M ${f(x0 + 1.95)} ${f(yb - 1.35)} v 2.7" stroke="${M.dark(0.8)}" stroke-width=".18"/><circle cx="${f(sx * (lw + 2.95))}" cy="${f(yb)}" r=".62" fill="${url('e')}" stroke="${M.dark(0.9)}" stroke-width=".14"/>`;
      }
    }
  } else {
    // integrated: the case flows into one broad shoulder that the strap is cut to meet
    for (const sy of [-1, 1]) {
      const lug = lugEnd(sy);
      const P = (px, py) => `${f(px)} ${f(sy * py)}`;
      const w0 = G.slender ? lw + 2.6 : Math.max(lw + 2.6, A * 0.82), w1 = lw + 0.25, y0 = B * 0.5;
      s += solid(`M ${P(-w0, y0)} C ${P(-w0 + 0.4, rootY)} ${P(-w1 - 0.6, lug - 3)} ${P(-w1, lug + 0.8)} L ${P(w1, lug + 0.8)} C ${P(w1 + 0.6, lug - 3)} ${P(w0 - 0.4, rootY)} ${P(w0, y0)} Z`, sy, sy < 0 ? 0.35 : -0.25);
      for (const sx of [-1, 1]) s += `<path d="M ${P(sx * lw * 0.46, y0)} L ${P(sx * lw * 0.42, lug + 0.6)}" stroke="${M.dark(0.9)}" stroke-width=".25"/><path d="M ${P(sx * lw * 0.46 + 0.24, y0)} L ${P(sx * lw * 0.42 + 0.24, lug + 0.6)}" stroke="${M.light(1)}" stroke-width=".16" opacity=".7"/><path d="M ${P(sx * (w0 - 0.6), y0 + 1)} C ${P(sx * (w0 - 0.4), rootY)} ${P(sx * (w1 + 0.2), lug - 3)} ${P(sx * (w1 - 0.35), lug + 0.4)}" fill="none" stroke="${M.light(sx < 0 ? 1 : 0.4)}" stroke-width=".45" opacity=".85"/>`;
    }
  }

  // knock-on effects: the window in a hooded lug, in which a crown at 12 sits
  if (G.top?.style === 'hooded') {
    const wh = G.half + 0.9, y1 = -(B + G.top.out + 0.6), y0 = -(B - 0.6);
    s += `<rect x="${f(-wh)}" y="${f(y1)}" width="${f(wh * 2)}" height="${f(y0 - y1)}" rx=".7" fill="#0b0b0e" stroke="${M.dark(0.95)}" stroke-width=".3"/><path d="M ${f(-wh + 0.5)} ${f(y1 + 0.2)} H ${f(wh - 0.5)}" stroke="#000" stroke-width=".5" opacity=".6"/><path d="M ${f(-wh + 0.2)} ${f(y1 + 0.5)} V ${f(y0)} M ${f(wh - 0.2)} ${f(y1 + 0.5)} V ${f(y0)}" stroke="${M.light(0.9)}" stroke-width=".16" opacity=".6"/>`;
  }

  // ---------- crown and pushers ----------
  const cw = G.dia;
  const flank = shape === 'tonneau' ? A * 0.99 : A;
  const knurl = (x0, len, w) => {
    let g = `<path d="M ${f(x0)} ${f(-w / 2 + 0.25)} Q ${f(x0 + 0.25)} ${f(-w / 2)} ${f(x0 + 0.6)} ${f(-w / 2)} H ${f(x0 + len - 0.6)} Q ${f(x0 + len)} ${f(-w / 2)} ${f(x0 + len)} ${f(-w / 2 + 0.9)} V ${f(w / 2 - 0.9)} Q ${f(x0 + len)} ${f(w / 2)} ${f(x0 + len - 0.6)} ${f(w / 2)} H ${f(x0 + 0.6)} Q ${f(x0 + 0.25)} ${f(w / 2)} ${f(x0)} ${f(w / 2 - 0.25)} Z" fill="${url('h')}" stroke="${M.dark(0.9)}" stroke-width=".18"/>`;
    for (let i = 1; i < 9; i++) {
      const y = (-Math.cos((Math.PI * i) / 9) * w) / 2 * 0.98;
      g += `<path d="M ${f(x0 + 0.2)} ${f(y)} h ${f(len - 0.55)}" stroke="${M.dark(0.85)}" stroke-width=".22"/><path d="M ${f(x0 + 0.2)} ${f(y + 0.22)} h ${f(len - 0.55)}" stroke="${M.light(0.8)}" stroke-width=".12"/>`;
    }
    return g;
  };
  const body = (path) => `<path d="${path}" fill="${url('h')}" stroke="${M.dark(0.9)}" stroke-width=".18" stroke-linejoin="round"/>`;
  const flute = (path) => `<path d="${path}" fill="none" stroke="${M.dark(0.85)}" stroke-width=".26"/><path d="${path}" transform="translate(0 .24)" fill="none" stroke="${M.light(0.9)}" stroke-width=".14"/>`;
  const crownAt = (x0) => {
    const h = cw / 2;
    if (G.style === 'onion') {
      const len = cw * 0.78, w = h * 1.12;
      let g = body(`M ${f(x0)} ${f(-h * 0.55)} C ${f(x0 + len * 0.05)} ${f(-w * 1.15)} ${f(x0 + len * 0.62)} ${f(-w * 1.2)} ${f(x0 + len * 0.86)} ${f(-w * 0.45)} Q ${f(x0 + len)} ${f(-w * 0.3)} ${f(x0 + len)} 0 Q ${f(x0 + len)} ${f(w * 0.3)} ${f(x0 + len * 0.86)} ${f(w * 0.45)} C ${f(x0 + len * 0.62)} ${f(w * 1.2)} ${f(x0 + len * 0.05)} ${f(w * 1.15)} ${f(x0)} ${f(h * 0.55)} Z`);
      for (const k of [-0.72, -0.37, 0, 0.37, 0.72]) g += flute(`M ${f(x0 + 0.25)} ${f(k * h * 0.6)} Q ${f(x0 + len * 0.42)} ${f(k * w * 1.55)} ${f(x0 + len * 0.9)} ${f(k * w * 0.42)}`);
      return `${g}<ellipse cx="${f(x0 + len)}" cy="0" rx=".5" ry="${f(w * 0.3)}" fill="${url('e')}" stroke="${M.dark(0.9)}" stroke-width=".14"/>`;
    }
    if (G.style === 'cabochon') {
      const len = d.crown === 'screw-down' ? 2.3 : 2, stone = d.gem === 'none' ? '#2446a8' : GEMS[d.gem].color;
      return `${knurl(x0, len, cw * 0.92)}${body(`M ${f(x0 + len - 0.1)} ${f(-h * 0.66)} h .55 v ${f(h * 1.32)} h -.55 Z`)}<path d="M ${f(x0 + len + 0.45)} ${f(-h * 0.56)} C ${f(x0 + len + 2.6)} ${f(-h * 0.5)} ${f(x0 + len + 2.6)} ${f(h * 0.5)} ${f(x0 + len + 0.45)} ${f(h * 0.56)} Z" fill="${stone}" stroke="${M.dark(0.8)}" stroke-width=".16"/><path d="M ${f(x0 + len + 0.75)} ${f(-h * 0.38)} q 1 .1 1.2 ${f(h * 0.25)}" fill="none" stroke="#fff" stroke-width=".3" stroke-linecap="round" opacity=".85"/>`;
    }
    if (G.style === 'conical') {
      const len = cw * 0.72;
      let g = body(`M ${f(x0)} ${f(-h * 0.58)} L ${f(x0 + len - 0.35)} ${f(-h * 1.12)} Q ${f(x0 + len)} ${f(-h * 1.12)} ${f(x0 + len)} ${f(-h * 0.9)} V ${f(h * 0.9)} Q ${f(x0 + len)} ${f(h * 1.12)} ${f(x0 + len - 0.35)} ${f(h * 1.12)} L ${f(x0)} ${f(h * 0.58)} Z`);
      for (const k of [-0.75, -0.45, -0.15, 0.15, 0.45, 0.75]) g += flute(`M ${f(x0 + 0.2)} ${f(k * h * 0.6)} L ${f(x0 + len - 0.45)} ${f(k * h * 1.1)}`);
      return g;
    }
    return knurl(x0, d.crown === 'screw-down' ? 2.9 : 2.5, cw);
  };
  const crownDeg = G.at - 90;
  // on straight-sided cases a crown above or below the middle simply slides along the flank
  const slid = G.slide !== 0;
  const reachX = (G.at === 0 ? B : slid ? (shape === 'cushion' ? A : flank) : shape === 'cushion' && crownDeg ? A * 1.02 : flank) - G.sink;
  const crownTurn = slid ? `translate(0 ${f(G.slide)})${G.side < 0 ? ' rotate(180)' : ''}` : `rotate(${crownDeg})`;
  // pushers near 12 or 6 stand on the top or bottom of a case that is longer than it is wide
  const pusherR = (deg) => (shape !== 'round' && Math.abs(Math.cos(rad(deg))) > 0.8 ? B / Math.abs(Math.cos(rad(deg))) : flank);
  if (G.guards) {
    // two shoulders raised from the flank, one each side of the crown
    const gy = cw * 0.5 + 0.3, gl = 2.3, gw = 1.7;
    const guard = (sy) => `M ${f(reachX - 1.4)} ${f(sy * (gy + gw + 1.7))} Q ${f(reachX + gl * 0.45)} ${f(sy * (gy + gw + 0.7))} ${f(reachX + gl)} ${f(sy * (gy + gw * 0.5))} Q ${f(reachX + gl + 0.2)} ${f(sy * (gy + 0.05))} ${f(reachX + gl - 0.4)} ${f(sy * gy)} L ${f(reachX - 1.4)} ${f(sy * gy)} Z`;
    s += `<g transform="${crownTurn}">`;
    for (const sy of [-1, 1]) s += `<path d="${guard(sy)}" transform="translate(.25 .35)" fill="#000" opacity=".3"/><path d="${guard(sy)}" fill="${url('h')}" stroke="${M.dark(0.9)}" stroke-width=".18" stroke-linejoin="round"/><path d="M ${f(reachX - 0.2)} ${f(sy * (gy + gw + 0.9))} Q ${f(reachX + gl * 0.5)} ${f(sy * (gy + gw + 0.3))} ${f(reachX + gl - 0.25)} ${f(sy * (gy + gw * 0.5))}" fill="none" stroke="${M.light(1)}" stroke-width=".22" stroke-linecap="round" opacity="${sy < 0 ? 0.8 : 0.4}"/>`;
    s += '</g>';
  }
  { // free design: a crown in its own colour is the same crown, drawn with a gradient of that colour
    const crownSvg = `<g transform="${crownTurn}"><rect x="${f(reachX - 0.6)}" y="${f(-cw * 0.3)}" width="1.5" height="${f(cw * 0.6)}" fill="${url('h')}" stroke="${M.dark(0.85)}" stroke-width=".15"/>${crownAt(reachX + G.gap)}${G.top?.bow ? `<circle cx="${f(reachX + G.gap + G.body + G.top.bow - cw * 0.33)}" cy="0" r="${f(cw * 0.3)}" fill="none" stroke="${M.dark(0.9)}" stroke-width=".95"/><circle cx="${f(reachX + G.gap + G.body + G.top.bow - cw * 0.33)}" cy="0" r="${f(cw * 0.3)}" fill="none" stroke="${M.base}" stroke-width=".65"/><path d="M ${f(reachX + G.gap + G.body + G.top.bow - cw * 0.33)} ${f(-cw * 0.3)} a ${f(cw * 0.3)} ${f(cw * 0.3)} 0 0 0 0 ${f(cw * 0.6)}" fill="none" stroke="${M.light(1)}" stroke-width=".22" opacity=".8"/>` : ''}</g>`;
    if (d.crownTint) defs += `<linearGradient id="${u}hc" x1="0" y1="0" x2="0" y2="1">${stops([[0, mix(d.crownTint, '#000000', 0.5)], [0.22, mix(d.crownTint, '#ffffff', 0.45)], [0.5, d.crownTint], [0.72, mix(d.crownTint, '#000000', 0.35)], [0.88, mix(d.crownTint, '#ffffff', 0.2)], [1, mix(d.crownTint, '#000000', 0.55)]])}</linearGradient>`;
    s += d.crownTint ? crownSvg.replaceAll(url('h'), url('hc')) : crownSvg;
  }
  if (d.pusherTint) defs += `<linearGradient id="${u}hp" x1="0" y1="0" x2="0" y2="1">${stops([[0, mix(d.pusherTint, '#000000', 0.5)], [0.22, mix(d.pusherTint, '#ffffff', 0.45)], [0.5, d.pusherTint], [0.72, mix(d.pusherTint, '#000000', 0.35)], [1, mix(d.pusherTint, '#000000', 0.55)]])}</linearGradient>`;
  for (const deg of G.pushers) {
    const flank = pusherR(deg);
    const pusherSvg = `<g transform="rotate(${deg - 90})"><rect x="${f(flank - 0.8)}" y="-.95" width="2.4" height="1.9" fill="${url('h')}" stroke="${M.dark(0.85)}" stroke-width=".15"/><rect x="${f(flank + 1.5)}" y="-1.75" width="1.7" height="3.5" rx=".7" fill="${url('h')}" stroke="${M.dark(0.9)}" stroke-width=".18"/><path d="M ${f(flank + 1.9)} -1.35 v 2.7" stroke="${M.light(1)}" stroke-width=".25" opacity=".7"/></g>`;
    s += d.pusherTint ? pusherSvg.replaceAll(url('h'), url('hp')) : pusherSvg; // free design: pushers in their own colour
  }

  // ---------- case middle ----------
  s += outline(shape, A, B, `fill="${url('m')}"`);
  if (texture) s += outline(shape, A, B, `fill="${texture}"`);
  s += outline(shape, A - 0.1, B - 0.1, `fill="none" stroke="${M.dark(0.95)}" stroke-width=".24"`);
  // the flank rolls away on the shadow side, and the lug bevels run on into the case
  defs += `<linearGradient id="${u}cl" x1="0" y1="0" x2="1" y2="1">${stops([[0, '#fff', matte ? 0.14 : 0.3], [0.3, '#fff', 0], [0.68, '#000', 0], [1, '#000', 0.34]])}</linearGradient>`;
  s += outline(shape, A - 0.2, B - 0.2, `fill="${url('cl')}"`);
  if (!matte && shape === 'round') for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    const from = Math.atan2(sx * tipOut, -sy * A) * (180 / Math.PI);
    const [p, q] = at(A - 0.3, from - 11), [r, t] = at(A - 0.3, from + 11);
    s += `<path d="M ${p} ${q} A ${f(A - 0.3)} ${f(A - 0.3)} 0 0 1 ${r} ${t}" fill="none" stroke="${sx + sy < 0 ? '#fff' : M.light(0.7)}" stroke-width=".36" stroke-linecap="round" opacity="${sx + sy > 0 ? 0.3 : 0.6}"/>`;
  }
  // polished chamfer
  s += outline(shape, A - 0.5, B - 0.5, `fill="none" stroke="${url('e')}" stroke-width="${matte ? 0.25 : 0.55}" opacity="${matte ? 0.6 : 1}"`);
  s += outline(shape, A - 0.9, B - 0.9, `fill="none" stroke="${M.dark(0.55)}" stroke-width=".12" opacity=".8"`);
  if (outer) return { svg: '', anchors: null, outer: { defs, strap: backStrap(), body: s.slice(outerFrom) } };
  s += fx.caseTop; // free design: inlays and stones on the case side, the lugs and the crown

  // ---------- bezel ----------
  const bA = Math.min(a + x.bezelWidth, A - 0.4), bB = shaped ? Math.min(b + x.bezelWidth, B - 0.4) : bA, mid = (bA + a) / 2;
  if (carveCase) {
    const room = Math.min(A - bA, B - bB) - 0.5;
    if (room > 0.45) {
      const ma = (A - 0.45 + bA) / 2, mb = (B - 0.45 + bB) / 2;
      defs += motifRing(`${u}ec`, carve, shaped ? walk(shape, ma, mb) : (t) => at(ma, t * 360), shaped ? 3.8 * (ma + mb) : 2 * Math.PI * ma, room);
      s += incise(`${u}ec`, M, 0.14);
    }
  }
  s += `<g transform="translate(.18 .28)">${outline(bShape, bA + 0.15, bB + 0.15, 'fill="#000" opacity=".4"')}</g>`;
  s += outline(bShape, bA, bB, `fill="${url('r')}"`);
  const inserted = BEZEL_INK[d.bezelColor] && ['dive', 'gmt', 'tachymeter'].includes(d.bezel);
  if (!shaped) {
    if (matte || !fine) s += sweep(a + 0.2, bA, (t) => `fill="${M.tone(glint(t) * (matte ? 0.7 : 1))}"`, fine ? 72 : 48);
    else s += sweep(a + 0.2, bA, (t) => `fill="${M.tone(glint(t))}"`, 120);
    if (texture && (matte || carbon)) s += `<circle r="${f((bA + a + 0.2) / 2)}" fill="none" stroke="${texture}" stroke-width="${f(bA - a - 0.2)}"/>`;
    // inner step bevel
    s += sweep(a + 0.2, a + Math.min(0.85, (bA - a) * 0.4), (t) => `fill="${M.tone(glint(t + 90))}"`, fine ? 72 : 36);
  } else {
    // four mitred faces, each catching its own amount of light
    defs += `<clipPath id="${u}bz">${outline(bShape, bA - 0.1, bB - 0.1, '')}</clipPath>`;
    const k = [f(bA), f(bB), f(-bA), f(-bB)];
    s += `<g clip-path="${url('bz')}">`;
    for (const [pts, col, op] of [[`${k[2]} ${k[3]} L ${k[0]} ${k[3]}`, '#fff', 0.34], [`${k[2]} ${k[1]} L ${k[2]} ${k[3]}`, '#fff', 0.14], [`${k[0]} ${k[3]} L ${k[0]} ${k[1]}`, '#000', 0.22], [`${k[0]} ${k[1]} L ${k[2]} ${k[1]}`, '#000', 0.34]]) s += `<path d="M 0 0 L ${pts} Z" fill="${col}" opacity="${matte ? op / 2 : op}"/>`;
    s += `<path d="M ${k[2]} ${k[3]} L ${k[0]} ${k[1]} M ${k[0]} ${k[3]} L ${k[2]} ${k[1]}" stroke="${M.light(1)}" stroke-width=".14" opacity=".5"/></g>`;
    if (texture) s += outline(bShape, bA, bB, `fill="${texture}"`);
    s += outline(bShape, a + 0.75, b + 0.75, `fill="none" stroke="${url('e')}" stroke-width=".8"`);
  }
  s += outline(bShape, bA - 0.06, bB - 0.06, `fill="none" stroke="${M.dark(0.95)}" stroke-width=".2"`);
  s += outline(bShape, bA - 0.34, bB - 0.34, `fill="none" stroke="${url('e')}" stroke-width=".28" opacity="${matte ? 0.4 : 0.95}"`);

  if (d.bezel === 'fluted' && shaped) {
    const rim = walk(shape, bA - 0.14, bB - 0.14), root = walk(shape, a + 0.75, b + 0.75);
    for (let i = 0; i < 112; i++) {
      const p = rim(i / 112), q = rim((i + 0.5) / 112), t = rim((i + 1) / 112), o = root((i + 0.5) / 112);
      const g = glint((Math.atan2(q[0], -q[1]) * 180) / Math.PI);
      s += `<path d="M ${o} L ${p} L ${q} Z" fill="${M.tone(Math.max(-1, Math.min(1, g + 0.75)))}"/><path d="M ${o} L ${q} L ${t} Z" fill="${M.tone(Math.max(-1, g - 0.75))}"/>`;
    }
  }
  if (d.bezel === 'fluted' && !shaped) for (let i = 0; i < 90; i++) {
    const deg = i * 4, r0 = a + 0.75, r1 = bA - 0.1, g = glint(deg);
    const [ox, oy] = at(r1, deg - 1.9), [px, py] = at(r1, deg), [qx, qy] = at(r1, deg + 1.9), [ix, iy] = at(r0, deg);
    s += `<path d="M ${ix} ${iy} L ${ox} ${oy} L ${px} ${py} Z" fill="${M.tone(Math.max(-1, Math.min(1, g + 0.75)))}"/><path d="M ${ix} ${iy} L ${px} ${py} L ${qx} ${qy} Z" fill="${M.tone(Math.max(-1, g - 0.75))}"/>`;
  }
  if (d.bezel === 'stepped') {
    // three terraces, each with a lit upper lip and a shaded riser
    const step = (bA - a - 0.75) / 3;
    for (const [i, lift] of [[2, -0.35], [1, 0.1], [0, 0.5]]) {
      const oa = a + 0.75 + step * (i + 1), ob = b + 0.75 + step * (i + 1);
      s += `<g transform="translate(.16 .24)">${outline(bShape, oa - 0.06, ob - 0.06, 'fill="none" stroke="#000" stroke-width=".3" opacity=".45"')}</g>`;
      s += outline(bShape, oa - step / 2, ob - step / 2, `fill="none" stroke="${url(i % 2 ? 'r' : 'm')}" stroke-width="${f(step * 0.92)}"`);
      s += outline(bShape, oa - step / 2, ob - step / 2, `fill="none" stroke="${lift > 0 ? '#fff' : '#000'}" stroke-width="${f(step * 0.92)}" opacity="${f(Math.abs(lift) * 0.3)}"`);
      s += outline(bShape, oa - 0.1, ob - 0.1, `fill="none" stroke="${url('e')}" stroke-width=".24"`);
    }
  }
  if (d.bezel === 'coin') {
    // fine reeding round the outer edge
    const rim = shaped ? walk(shape, bA - 0.1, bB - 0.1) : (t) => at(bA - 0.08, t * 360);
    const root = shaped ? walk(shape, bA - 0.95, bB - 0.95) : (t) => at(bA - 0.95, t * 360);
    const n = fine ? 150 : 90;
    for (let i = 0; i < n; i++) {
      s += `<path d="M ${root(i / n)} L ${rim(i / n)}" stroke="${M.dark(0.95)}" stroke-width=".3"/><path d="M ${root((i + 0.5) / n)} L ${rim((i + 0.5) / n)}" stroke="${M.light(Math.max(0.25, glint((i * 360) / n)))}" stroke-width=".22"/>`;
    }
    s += outline(bShape, bA - 1.05, bB - 1.05, `fill="none" stroke="${url('e')}" stroke-width=".3"`);
  }
  if (carveBezel) {
    const inner0 = a + 0.4, outer0 = bA - (d.bezel === 'coin' ? 1.1 : 0.22), width = d.bezel === 'fluted' ? (outer0 - inner0) * 0.6 : outer0 - inner0;
    if (width > 0.4) {
      const ma = inner0 + width / 2, mb = ma + (b - a);
      s += outline(bShape, ma, mb, `fill="none" stroke="${url('m')}" stroke-width="${f(width)}"`);
      s += outline(bShape, ma, mb, `fill="none" stroke="${M.dark(0.6)}" stroke-width="${f(width)}" opacity=".42"`);
      defs += motifRing(`${u}eb`, carve, shaped ? walk(shape, ma, mb) : (t) => at(ma, t * 360), shaped ? 3.8 * (ma + mb) : 2 * Math.PI * ma, width);
      s += incise(`${u}eb`, M, Math.min(0.24, width * 0.14));
      for (const off of [-width / 2, width / 2]) s += outline(bShape, ma + off, mb + off, `fill="none" stroke="${url('e')}" stroke-width=".18"`);
    }
  }
  const rotating = d.bezel === 'dive' || d.bezel === 'gmt';
  if (rotating) for (let i = 0; i < 90; i++) { // coin-edge grip
    const [p, q] = at(bA - 0.62, i * 4), [r, t] = at(bA + 0.02, i * 4);
    s += `<path d="M ${p} ${q} L ${r} ${t}" stroke="${M.dark(0.9)}" stroke-width=".5"/><path d="M ${p} ${q} L ${r} ${t}" transform="rotate(1.1)" stroke="${M.light(0.85)}" stroke-width=".22"/>`;
  }
  const scale = ['dive', 'gmt', 'tachymeter'].includes(d.bezel);
  const i0 = a + 0.65, i1 = bA - (rotating ? 0.75 : 0.5);
  if (inserted) {
    const paint = BEZEL_INK[d.bezelColor];
    // ceramic insert: deep colour with a moving gloss
    // what the insert is made of shows in how it answers the light: ceramic deep and glossy, aluminium matte and a little faded, sapphire glassy, steel brushed
    const ins = d.bezelInsert, [up, down] = { aluminium: [0.07, 0.14], steel: [0.32, 0.28], sapphire: [0.3, 0.5] }[ins] ?? [0.2, 0.4];
    const body = ins === 'aluminium' ? mix(paint, '#9aa0a8', 0.26) : ins === 'steel' ? mix(paint, '#8e9299', 0.14) : paint;
    s += sweep(i0, i1, (t) => `fill="${mix(body, glint(t) > 0 ? '#ffffff' : '#000000', Math.abs(glint(t)) * (glint(t) > 0 ? up : down))}"`, fine ? 90 : 48);
    if (ins === 'sapphire') {
      const rm = (i0 + i1) / 2, w = i1 - i0;
      for (const [from, to, op, k] of [[296, 352, 0.3, 0.62], [306, 340, 0.4, 0.22], [118, 160, 0.16, 0.5]]) s += `<path d="M ${at(rm, from)} A ${f(rm)} ${f(rm)} 0 0 1 ${at(rm, to)}" fill="none" stroke="#fff" stroke-width="${f(w * k)}" stroke-linecap="round" opacity="${op}"/>`;
      s += `<circle r="${f(i1 - 0.12)}" fill="none" stroke="#fff" stroke-width=".1" opacity=".5"/>`;
    }
    if (ins === 'steel' && fine) for (let i = 0; i < 180; i++) s += `<path d="M ${at(i0 + 0.1, i * 2)} L ${at(i1 - 0.1, i * 2)}" stroke="${i % 2 ? '#fff' : '#000'}" stroke-width=".05" opacity=".16"/>`;
    if (ins === 'aluminium' && fine) for (let i = 0; i < 70; i++) { const [p, q] = at(i0 + (i1 - i0) * rnd(), rnd() * 360); s += `<circle cx="${p}" cy="${q}" r=".06" fill="#fff" opacity=".16"/>`; }
    for (const r of [i0, i1]) s += `<circle r="${f(r)}" fill="none" stroke="${M.dark(0.9)}" stroke-width=".18"/>`;
    s += `<circle r="${f(i1 + 0.16)}" fill="none" stroke="${url('e')}" stroke-width=".14"/>`;
  }
  const bInk = inserted ? '#eeeade' : luma(metal) < 0.4 ? '#e4e4e4' : M.dark(1);
  const im = (i0 + i1) / 2, iw = i1 - i0;
  const label = (r, deg, text, size) => {
    const [tx, ty] = at(r, deg), turn = deg > 90 && deg < 270 ? deg - 180 : deg;
    return `<text x="${tx}" y="${ty}" fill="${bInk}" font-size="${f(size)}" font-family="${SANS}" font-weight="500" text-anchor="middle" dominant-baseline="central" transform="rotate(${turn} ${tx} ${ty})">${text}</text>`;
  };
  if (rotating) {
    for (let i = 0; i < 60; i++) {
      const fine = d.bezel === 'dive' ? i < 16 : i % 5;
      if (i % 5 && fine) { const [p, q] = at(im + iw * 0.3, i * 6), [r, t] = at(im - iw * 0.02, i * 6); s += `<path d="M ${p} ${q} L ${r} ${t}" stroke="${bInk}" stroke-width=".2" opacity=".85"/>`; }
    }
    for (let i = 0; i < 12; i++) {
      const deg = i * 30;
      if (i === 0 && d.bezel === 'dive') s += `<path d="M -1.35 ${f(-i1 + 0.25)} h 2.7 L 0 ${f(-i0 - 0.2)} Z" fill="${url('g')}"/><circle cy="${f(-im - iw * 0.14)}" r=".48" fill="${lume ?? '#eeeade'}"/>`;
      else if (i % 2) s += `<g transform="rotate(${deg})"><rect x="-.28" y="${f(-im - iw * 0.3)}" width=".56" height="${f(iw * 0.6)}" rx=".1" fill="${bInk}"/></g>`;
      else s += label(im, deg, d.bezel === 'gmt' ? i * 2 || 24 : i * 5, iw * 0.66);
    }
  }
  if (d.bezel === 'tachymeter') {
    for (const [v, deg] of [[500, 43], [300, 72], [240, 90], [180, 120], [160, 135], [140, 154], [120, 180], [100, 216], [90, 240], [80, 270], [70, 309], [60, 360]]) s += label(im, deg, v, Math.min(1.55, iw * 0.62));
    for (const deg of [14, 56, 81, 105, 127, 145, 167, 198, 228, 255, 290, 335]) { const [p, q] = at(im, deg); s += `<circle cx="${p}" cy="${q}" r=".17" fill="${bInk}"/>`; }
  }
  if (scale && !inserted) s += `<circle r="${f(i0)}" fill="none" stroke="${M.dark(0.8)}" stroke-width=".14"/>`;

  // ---------- gem setting ----------
  const stone = d.gem === 'none' ? null : GEMS[d.gem].color;
  if (stone) defs += `<g id="${u}gem"><circle r="1.1" fill="${M.dark(0.8)}"/><g transform="scale(2)">${gemSvg({ id: `${u}gm`, cut: 'round', stone: GEMS[d.gem].name, colour: stone, setting: 'none', shadow: false, seed: 7 })}</g></g>`; // gems.js: the brilliant drawn facet by facet
  if (x.gemCount) {
    const ga = a + x.bezelWidth / 2, gb = b + x.bezelWidth / 2;
    const room = shaped ? 3.9 * (ga + gb) : 2 * Math.PI * Math.min(ga, A - d.gemSize / 2 - 0.2);
    const r = Math.min(d.gemSize, room / x.gemCount - 0.04) / 2;
    const baguette = d.gemSetting === 'baguette';
    const half = baguette ? Math.max(r, (x.bezelWidth - 0.55) / 2) : r;
    const sa = Math.min(ga, A - half - 0.25), sb = Math.min(gb, B - half - 0.25);
    const track = shaped ? walk(shape, sa, sb) : null;
    const spot = (i) => (shaped ? track(i / x.gemCount) : at(sa, (i * 360) / x.gemCount));
    if (baguette) {
      // step-cut stones set edge to edge, each a little trapezium pointing at the centre
      const pitch = room / x.gemCount;
      for (let i = 0; i < x.gemCount; i++) {
        const [gx, gy] = spot(i + 0.5), [px, py] = spot(i), [qx, qy] = spot(i + 1);
        const turn = f((Math.atan2(qy - py, qx - px) * 180) / Math.PI);
        const wo = pitch * 0.47, wi = wo * Math.max(0.6, 1 - half / Math.max(sa, 1));
        const cut = (k) => `M ${f(-wo * k)} ${f(-half * k)} H ${f(wo * k)} L ${f(wi * k)} ${f(half * k)} H ${f(-wi * k)} Z`;
        const flash = glint((i * 360) / x.gemCount);
        s += `<g transform="translate(${gx} ${gy}) rotate(${turn})"><path d="${cut(1)}" fill="${stone}" stroke="${M.dark(0.75)}" stroke-width=".12"/><path d="${cut(0.72)}" fill="none" stroke="#fff" stroke-width=".07" opacity=".7"/><path d="M ${f(-wo)} ${f(-half)} L ${f(-wo * 0.45)} ${f(-half * 0.45)} H ${f(wo * 0.45)} L ${f(wo)} ${f(-half)} Z" fill="#fff" opacity="${f(0.3 + Math.max(0, flash) * 0.5)}"/><path d="M ${f(-wi)} ${f(half)} L ${f(-wi * 0.45)} ${f(half * 0.45)} H ${f(wi * 0.45)} L ${f(wi)} ${f(half)} Z" fill="#000" opacity=".3"/><path d="${cut(0.45)}" fill="${shade(stone, 0.2)}" opacity=".9"/><path d="M ${f(-wo * 0.4)} ${f(half * 0.4)} L ${f(wo * 0.15)} ${f(-half * 0.42)}" stroke="#fff" stroke-width=".12" opacity=".8"/></g>`;
      }
      for (const off of [-half - 0.14, half + 0.14]) s += outline(bShape, sa + off, sb + off, `fill="none" stroke="${url('e')}" stroke-width=".22"`);
    } else {
      let prongs = '';
      for (let i = 0; i < x.gemCount; i++) {
        const [gx, gy] = spot(i + 0.5);
        s += place(`${u}gem`, gx, gy, r);
        const [px, py] = spot(i + 1);
        for (const k of [0.62, -0.62]) {
          const len = Math.hypot(px, py) || 1;
          prongs += `<circle cx="${f(px + (px / len) * r * k)}" cy="${f(py + (py / len) * r * k)}" r="${f(r * 0.24)}" fill="${url('g')}" stroke="${M.dark(0.6)}" stroke-width=".06"/>`;
        }
      }
      s += prongs;
    }
  }

  // free design: a bezel ring in any colour (ceramic, lacquer or anodised), then what is set into the bezel
  if (d.bezelTint && !inserted) s += outline(bShape, bA - 0.1, bB - 0.1, `fill="${d.bezelTint}" opacity=".88"`) + outline(bShape, (a + bA) / 2, (b + bB) / 2, `fill="none" stroke="#fff" stroke-width="${f((bA - a) * 0.22)}" opacity=".13"`);
  s += fx.bezel;
  if (sideways) s += '<g transform="rotate(90)">'; // knock-on effects: a sideways dial is the same dial, a quarter turn round
  // ---------- dial ----------
  s += outline(bShape, a + 0.32, b + 0.32, `fill="#0b0b0d" stroke="${url('e')}" stroke-width=".3"`);
  const far = Math.hypot(a, b) + 1;
  s += `<g clip-path="${url('k')}">`;
  const box = (fill) => `<rect x="${f(-a)}" y="${f(-b)}" width="${f(2 * a)}" height="${f(2 * b)}" fill="${fill}"/>`;
  s += box(url('d'));
  if (d.dialFinish === 'gradient') {
    // fumé: the colour glows at the centre and falls to near black at the rim
    defs += `<radialGradient id="${u}fu" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="${f(Math.max(a, b) * 1.04)}">${stops([[0, shade(dialBase, 0.3), 0.85], [0.38, dialBase, 0.1], [0.7, '#000', 0.38], [1, '#000', 0.86]])}</radialGradient>`;
    s += box(url('fu'));
  }
  if (d.dialFinish === 'matte') s += `<g opacity=".55">${box(url('gn'))}</g>`;
  if (d.dialFinish === 'sunburst') {
    // two broad fans of light, laid as solid sectors so no seams show, then a hair-fine radial grain
    const n = fine ? 180 : 60;
    s += sweep(0, far, (t) => {
      const v = Math.cos(rad(2 * (t - 312)));
      return `fill="${shade(dialBase, v > 0 ? v ** 3 * (dark ? 0.24 : 0.36) : -((-v) ** 1.5) * 0.3)}"`;
    }, n);
    if (fine) {
      const r = noise(31);
      for (const [col, op] of [['#fff', 0.09], ['#000', 0.13]]) {
        let spokes = '';
        for (let i = 0; i < 260; i++) { const [p, q] = at(far, r() * 360); spokes += `M 0 0 L ${p} ${q} `; }
        s += `<path d="${spokes}" stroke="${col}" stroke-width=".055" opacity="${op}"/>`;
      }
    }
    defs += `<radialGradient id="${u}sv" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="${f(Math.max(a, b) * 1.12)}">${stops([[0, dialBase, 0.55], [0.22, dialBase, 0], [0.62, '#000', 0], [1, '#000', dark ? 0.55 : 0.28]])}</radialGradient>`;
    s += box(url('sv'));
  }
  // how the pattern is cut: pressed is shallow and soft; machine-cut is crisp and even; hand-turned on a rose engine is cut deeper, a second pass crossing the first, so the light breaks on it
  const patternMake = d.patternMake !== 'auto' ? d.patternMake : { standard: 'stamped', haute: 'hand' }[d.quality] ?? 'cnc';
  const cut = (art) => (patternMake === 'stamped' ? `<g opacity=".5" data-cut="stamped">${art}</g>` : patternMake === 'hand' ? `<g data-cut="hand">${art}<g opacity=".6" transform="rotate(-2.4)">${art}</g></g>` : `<g data-cut="cnc">${art}</g>`);
  const patternSheen = patternMake === 'stamped' ? [[0, '#000', 0.12], [0.3, '#fff', 0.14], [0.52, '#fff', 0], [0.75, '#000', 0.16], [1, '#fff', 0.08]]
    : patternMake === 'hand' ? [[0, '#000', 0.3], [0.22, '#fff', 0.1], [0.3, '#fff', 0.5], [0.38, '#fff', 0.06], [0.52, '#fff', 0], [0.7, '#000', 0.36], [0.86, '#fff', 0.3], [1, '#000', 0.14]]
      : [[0, '#000', 0.22], [0.3, '#fff', 0.3], [0.52, '#fff', 0], [0.75, '#000', 0.3], [1, '#fff', 0.16]];
  const span = (from, to, step) => Array.from({ length: Math.ceil((to - from) / step) }, (_, i) => from + i * step);
  if (d.dialFinish === 'guilloche' && d.dialArt !== 'classic') {
    let art = '';
    const lines = (path, w = 0.16) => `<path d="${path}" fill="none" stroke="#000" stroke-width="${w}" opacity="${dark ? 0.6 : 0.32}"/><path d="${path}" transform="translate(.13 .15)" fill="none" stroke="#fff" stroke-width="${f(w * 0.85)}" opacity="${dark ? 0.3 : 0.75}"/>`;
    if (d.dialArt === 'hobnail') {
      defs += `<pattern id="${u}gp" width="1.9" height="1.9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M 0 0 L .95 .95 L 0 1.9 Z" fill="#fff" opacity=".2"/><path d="M 0 0 H 1.9 L .95 .95 Z" fill="#fff" opacity=".38"/><path d="M 1.9 0 V 1.9 L .95 .95 Z" fill="#000" opacity=".25"/><path d="M 0 1.9 L .95 .95 L 1.9 1.9 Z" fill="#000" opacity=".42"/></pattern>`;
      art = box(url('gp'));
    } else if (d.dialArt === 'barleycorn') {
      // rings of engine-turned loops, each ring half a pitch on from the last
      let p = '';
      for (let r = 2, k = 0; r < far; r += 1.25, k++) for (let i = 0; i <= 192; i++) {
        const deg = (i * 360) / 192;
        p += `${i ? 'L' : 'M'} ${at(r + Math.abs(Math.sin(rad(deg * 24 + (k % 2) * 90))) * 0.95, deg)} `;
      }
      art = lines(p, fine ? 0.13 : 0.22);
    } else if (d.dialArt === 'wave') {
      let p = '';
      for (const y of span(-b - 1, b + 1, 1.15)) for (let i = 0, px = -a - 1; px <= a + 1; px += 0.6, i++) p += `${i ? 'L' : 'M'} ${f(px)} ${f(y + Math.sin(px * 0.95) * 0.72)} `;
      art = lines(p);
    } else {
      const cell = 2.4;
      let h = '';
      for (const q of [0.3, 0.9, 1.5, 2.1]) h += `M .1 ${q} H 2.3 M ${f(cell + q)} .1 V 2.3 M ${q} ${f(cell + 0.1)} V 4.7 M 2.5 ${f(cell + q)} H 4.7 `;
      defs += `<pattern id="${u}gp" width="4.8" height="4.8" patternUnits="userSpaceOnUse">${lines(h, 0.24)}</pattern>`;
      art = box(url('gp'));
    }
    defs += `<linearGradient id="${u}gl" x1="0" y1="0" x2="1" y2="1">${stops(patternSheen)}</linearGradient>`;
    s += cut(art) + box(url('gl'));
    // a plain ring keeps the indices legible
    s += outline(bShape, a - 1.5, b - 1.5, `fill="none" stroke="${dialBase}" stroke-width="3" opacity=".82"`) + outline(bShape, a - 3, b - 3, `fill="none" stroke="${url('t')}" stroke-width=".22"`);
  }
  if (d.dialFinish === 'guilloche' && d.dialArt === 'classic') {
    // hobnail centre framed by polished rings
    defs += `<pattern id="${u}gp" width="1.5" height="1.5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M 0 0 L .75 .75 L 0 1.5 Z" fill="#fff" opacity=".22"/><path d="M 0 0 L 1.5 0 L .75 .75 Z" fill="#fff" opacity=".38"/><path d="M 1.5 0 L 1.5 1.5 L .75 .75 Z" fill="#000" opacity=".22"/><path d="M 0 1.5 L .75 .75 L 1.5 1.5 Z" fill="#000" opacity=".38"/></pattern>`;
    const ga = a * (shaped ? 0.52 : 0.6), gb = shaped ? b * 0.52 : ga;
    s += cut(outline(bShape, ga, gb, `fill="${url('gp')}"`));
    defs += `<linearGradient id="${u}gl" x1="0" y1="0" x2="1" y2="1">${stops(patternSheen)}</linearGradient>`;
    s += outline(bShape, ga, gb, `fill="${url('gl')}"`);
    for (let i = 0; i < 120; i++) { const [p, q] = at(far, i * 3), [m, n] = at(a * 0.86, i * 3); s += `<path d="M ${p} ${q} L ${m} ${n}" stroke="${i % 2 ? '#fff' : '#000'}" stroke-width=".22" opacity=".13"/>`; }
    for (const grow of [0, 0.55]) s += outline(bShape, ga + grow, gb + grow, `fill="none" stroke="${grow ? '#000' : '#fff'}" stroke-width=".22" opacity=".45"`);
  }
  if (meteorite) {
    // Widmanstätten figure: families of parallel lamellae, etched in three directions
    const r = noise(977);
    const clusters = Math.round(a * b * (fine ? 0.42 : 0.2));
    for (let i = 0; i < clusters; i++) {
      const cx = (r() * 2 - 1) * a, cy = (r() * 2 - 1) * b;
      const t = rad([18, 77, 134][i % 3] + (r() - 0.5) * 4), ux = Math.cos(t), uy = Math.sin(t);
      const bright = r() > 0.4, count = 2 + Math.floor(r() * 4), w = 0.22 + r() * 0.42;
      let fill = '', edge = '';
      for (let k = 0; k < count; k++) {
        const len = 1.5 + r() * a * 0.45, slide = (r() - 0.5) * 2.5, off = (k - count / 2) * (w + 0.2);
        const mx = cx + ux * slide - uy * off, my = cy + uy * slide + ux * off;
        const P = (l, n) => `${f(mx + ux * l - uy * n)} ${f(my + uy * l + ux * n)}`;
        fill += `M ${P(-len / 2, 0)} L ${P(-len / 4, w / 2)} L ${P(len / 2, w * 0.3)} L ${P(len / 3, -w / 2)} Z `;
        edge += `M ${P(-len / 2, 0)} L ${P(len / 3, -w / 2)} `;
      }
      s += `<path d="${fill}" fill="${bright ? '#fff' : '#000'}" opacity="${f(bright ? 0.14 + r() * 0.3 : 0.1 + r() * 0.2)}"/>`;
      if (fine) s += `<path d="${edge}" stroke="#14161a" stroke-width=".06" opacity=".38"/>`;
    }
    defs += `<linearGradient id="${u}mt" x1="0" y1="0" x2="1" y2="1">${stops([[0, '#fff', 0.3], [0.42, '#fff', 0], [0.7, '#000', 0.08], [1, '#000', 0.4]])}</linearGradient>`;
    s += box(url('mt'));
  }
  if (mop) {
    const hues = ['#ffb8d2', '#a9ecec', '#fff2bd', '#c9bfff', '#c5f5d0'];
    hues.forEach((h, i) => { defs += `<radialGradient id="${u}o${i}">${stops([[0, h, 0.6], [1, h, 0]])}</radialGradient>`; });
    const r = noise(503);
    for (let i = 0; i < 26; i++) {
      const cx = (r() * 2 - 1) * a, cy = (r() * 2 - 1) * b;
      s += `<ellipse cx="${f(cx)}" cy="${f(cy)}" rx="${f(a * (0.25 + r() * 0.45))}" ry="${f(a * (0.06 + r() * 0.16))}" transform="rotate(${f(-35 + r() * 30)} ${f(cx)} ${f(cy)})" fill="url(#${u}o${i % 5})"/>`;
    }
    for (let i = 0; i < (fine ? 130 : 30); i++) { // flashes from the nacre platelets
      const cx = (r() * 2 - 1) * a, cy = (r() * 2 - 1) * b;
      s += `<ellipse cx="${f(cx)}" cy="${f(cy)}" rx="${f(0.5 + r() * 2.2)}" ry="${f(0.15 + r() * 0.55)}" transform="rotate(${f(-30 + r() * 24)} ${f(cx)} ${f(cy)})" fill="url(#${u}o${i % 5})" opacity="${f(0.5 + r() * 0.5)}"/>`;
    }
    for (let i = 0; i < 15; i++) { // growth lines of the shell, soft and broken
      const y = -b + (i + r()) * ((2 * b) / 15), x0 = -a + r() * a * 0.7;
      s += `<path d="M ${f(x0)} ${f(y)} q ${f(a * 0.3)} ${f(-0.8 - r() * 1.6)} ${f(a * 0.6)} ${f(-0.3)} t ${f(a * (0.4 + r() * 0.6))} ${f(r() * 1.4 - 1)}" fill="none" stroke="${i % 3 ? '#fff' : '#8a7fa6'}" stroke-width="${f(0.25 + r() * 0.6)}" stroke-linecap="round" opacity="${i % 3 ? 0.26 : 0.1}"/>`;
    }
  }
  if (d.dialFinish === 'lacquer') {
    // many polished coats: depth at the edges and a hard-edged reflection
    defs += `<radialGradient id="${u}lq" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="${f(Math.max(a, b) * 1.1)}">${stops([[0, shade(dialBase, 0.1)], [0.55, dialBase], [1, shade(dialBase, -0.5)]])}</radialGradient>`;
    s += box(url('lq'));
    s += `<path d="M ${f(-a)} ${f(-b)} H ${f(a * 0.62)} C ${f(a * 0.05)} ${f(-b * 0.55)} ${f(-a * 0.5)} ${f(-b * 0.1)} ${f(-a)} ${f(b * 0.5)} Z" fill="#fff" opacity="${dark ? 0.11 : 0.22}"/><path d="M ${f(-a * 0.76)} ${f(-b * 0.2)} Q ${f(-a * 0.62)} ${f(-b * 0.66)} ${f(-a * 0.14)} ${f(-b * 0.8)}" fill="none" stroke="#fff" stroke-width=".55" stroke-linecap="round" opacity=".55"/>`;
  }
  if (d.dialFinish === 'stone') {
    const r = noise(1301 + d.dialArt.length);
    const blob = (cx, cy, rr, fill, op) => {
      let p = '';
      for (let i = 0; i < 9; i++) p += `${i ? 'L' : 'M'} ${polar(cx, cy, rr * (0.5 + r() * 0.8), i * 40)} `;
      return `<path d="${p}Z" fill="${fill}" opacity="${f(op)}"/>`;
    };
    const vein = (col, w, op) => {
      let px = -a, py = (r() * 2 - 1) * b, p = `M ${f(px)} ${f(py)}`;
      while (px < a) { px += 1.2 + r() * 3; py += (r() - 0.5) * 4; p += ` L ${f(px)} ${f(py)}`; }
      return `<path d="${p}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linejoin="round" opacity="${op}"/>`;
    };
    s += box(dialBase);
    if (d.dialArt === 'malachite') {
      // concentric growth bands of light and dark green
      for (const [cx, cy] of [[-a * 0.9, b * 0.55], [a * 0.75, -b * 0.75], [a * 0.6, b * 0.8]]) for (let k = 14; k > 0; k--) {
        let p = '';
        for (let i = 0; i <= 90; i++) p += `${i ? 'L' : 'M'} ${polar(cx, cy, k * a * 0.085 * (1 + 0.08 * Math.sin(rad(i * 12) + cx) + 0.045 * Math.sin(rad(i * 28) + k * 0.25)), i * 4)} `;
        s += `<path d="${p}Z" fill="${['#0a4a34', '#1f9468', '#0d5f42', '#46b686', '#073a29', '#14734f'][(k + (cx > 0 ? 2 : 0)) % 6]}" stroke="#8fe0b8" stroke-width=".07" stroke-opacity=".5"/>`;
      }
    } else if (d.dialArt === 'lapis') {
      for (let i = 0; i < 90; i++) s += blob((r() * 2 - 1) * a, (r() * 2 - 1) * b, 0.8 + r() * 2.8, ['#0b1b55', '#2b55bd', '#14286e', '#6d8fe0'][i % 4], 0.15 + r() * 0.35);
      s += vein('#c6d4f5', 0.3, 0.28);
      for (let i = 0; i < (fine ? 420 : 110); i++) s += `<circle cx="${f((r() * 2 - 1) * a * (i % 3 ? 1 : 0.6))}" cy="${f((r() * 2 - 1) * b)}" r="${f(0.04 + r() ** 3 * 0.26)}" fill="${i % 5 ? '#e9c766' : '#fff3bd'}" opacity="${f(0.55 + r() * 0.45)}"/>`;
    } else if (d.dialArt === 'onyx') {
      for (let i = 0; i < 3; i++) s += vein('#fff', 0.5 + i * 0.5, 0.05) + vein('#aab', 0.08, 0.16);
    } else {
      for (let i = 0; i < 80; i++) s += blob((r() * 2 - 1) * a, (r() * 2 - 1) * b, 0.7 + r() * 3, i % 2 ? shade(dialBase, 0.35) : shade(dialBase, -0.45), 0.14 + r() * 0.3);
      for (let i = 0; i < 5; i++) s += vein(shade(dialBase, 0.65), f(0.07 + r() * 0.25), 0.45) + vein(shade(dialBase, -0.6), 0.14, 0.4);
    }
    defs += `<linearGradient id="${u}sp" x1="0" y1="0" x2="1" y2="1">${stops([[0, '#fff', 0.14], [0.36, '#fff', 0.2], [0.44, '#fff', 0], [0.7, '#000', 0], [1, '#000', 0.38]])}</linearGradient>`;
    s += box(url('sp'));
  }
  if (d.dialFinish === 'marquetry') {
    const r = noise(2203);
    s += box(dialBase);
    if (d.dialArt === 'straw') {
      // split straw laid in a sunburst of sectors, each catching the light its own way
      for (let k = 0; k < 16; k++) {
        const t0 = k * 22.5, lift = (k % 2 ? 0.2 : -0.14) + 0.14 * Math.cos(rad(t0 - 315));
        s += `<path d="M 0 0 L ${at(far, t0)} L ${at(far, t0 + 11.25)} L ${at(far, t0 + 22.5)} Z" fill="${shade(dialBase, lift)}"/>`;
        for (let i = 0; i < (fine ? 17 : 6); i++) s += `<path d="M ${at(r() * 2, t0)} L ${at(far, t0 + r() * 22.5)}" stroke="${r() > 0.5 ? '#fff6c8' : '#2a1600'}" stroke-width="${f(0.08 + r() * 0.2)}" opacity="${f(0.16 + r() * 0.3)}"/>`;
        s += `<path d="M 0 0 L ${at(far, t0)}" stroke="#000" stroke-width=".14" opacity=".45"/>`;
      }
    } else if (d.dialArt === 'wood') {
      // two book-matched leaves of figured veneer
      for (let i = 0; i < 46; i++) {
        const x0 = r() * a, bend = (r() - 0.5) * 3.4, w = f(0.08 + r() ** 2 * 0.8), tint = r() > 0.62 ? shade(dialBase, 0.38) : shade(dialBase, -0.55), op = f(0.3 + r() * 0.5);
        for (const sx of [-1, 1]) s += `<path d="M ${f(sx * x0)} ${f(-b)} C ${f(sx * (x0 + bend))} ${f(-b * 0.4)} ${f(sx * (x0 - bend))} ${f(b * 0.3)} ${f(sx * (x0 + bend * 0.6))} ${f(b)}" fill="none" stroke="${tint}" stroke-width="${w}" opacity="${op}"/>`;
      }
      for (let i = 0; i < (fine ? 300 : 60); i++) s += `<path d="M ${f((r() * 2 - 1) * a)} ${f((r() * 2 - 1) * b)} v ${f(0.2 + r() * 0.5)}" stroke="#1c0c02" stroke-width=".08" opacity=".5"/>`;
      s += `<path d="M 0 ${f(-b)} V ${f(b)}" stroke="#000" stroke-width=".12" opacity=".35"/>`;
    } else {
      // cube parquetry: three cuts of one material make the blocks stand up
      const k = 2.2, h = (k * Math.sqrt(3)) / 2;
      defs += `<pattern id="${u}mq" width="${f(2 * h)}" height="${f(3 * k)}" patternUnits="userSpaceOnUse">${[[h, 0], [0, 1.5 * k], [2 * h, 1.5 * k], [h, 3 * k]].map(([x0, y0]) => `<path d="M ${f(x0)} ${f(y0)} l ${f(h)} ${f(-k / 2)} l ${f(-h)} ${f(-k / 2)} l ${f(-h)} ${f(k / 2)} Z" fill="${shade(dialBase, 0.34)}"/><path d="M ${f(x0)} ${f(y0)} l ${f(-h)} ${f(-k / 2)} v ${f(k)} l ${f(h)} ${f(k / 2)} Z" fill="${shade(dialBase, 0.06)}"/><path d="M ${f(x0)} ${f(y0)} l ${f(h)} ${f(-k / 2)} v ${f(k)} l ${f(-h)} ${f(k / 2)} Z" fill="${shade(dialBase, -0.42)}"/>`).join('')}</pattern>`;
      s += box(url('mq'));
    }
    defs += `<linearGradient id="${u}mg" x1="0" y1="0" x2="1" y2="1">${stops([[0, '#fff', 0.16], [0.45, '#fff', 0], [1, '#000', 0.4]])}</linearGradient>`;
    s += box(url('mg'));
  }
  if (d.dialArt === 'flinque') {
    // translucent enamel over engine-turned rays: the pattern shimmers from below
    let rays = '';
    for (let k = 0; k < 72; k++) for (let i = 0; i <= 24; i++) { const r = 1.5 + (far - 1.5) * (i / 24); rays += `${i ? 'L' : 'M'} ${at(r, k * 5 + 2.6 * Math.sin(r * 1.15))} `; }
    s += cut(`<path d="${rays}" fill="none" stroke="#000" stroke-width=".3" opacity=".3"/><path d="${rays}" transform="rotate(1.6)" fill="none" stroke="#fff" stroke-width=".2" opacity=".34"/>`);
    for (const k of [0.3, 0.62]) s += `<circle r="${f(a * k)}" fill="none" stroke="#fff" stroke-width=".18" opacity=".4"/>`;
  }
  if (d.dialArt === 'cloisonne' || d.dialArt === 'champleve') {
    const wire = url('wg'), R = Math.min(a, b);
    defs += `<linearGradient id="${u}wg" gradientUnits="userSpaceOnUse" x1="${f(-a)}" y1="${f(-b)}" x2="${f(a)}" y2="${f(b)}">${stops([[0, '#fff0bd'], [0.35, '#d2aa55'], [0.6, '#8c6a27'], [0.8, '#e8c775'], [1, '#8a6624']])}</linearGradient>`;
    const cell = (path, fill, w) => `<path d="${path}" fill="${fill}" stroke="${wire}" stroke-width="${w}" stroke-linejoin="round"/>`;
    if (d.dialArt === 'cloisonne') {
      // gold wires bent into waves and blossoms, each cell flooded with its own enamel
      const sea = [shade(dialBase, -0.3), mix(dialBase, '#2f8f9d', 0.55), shade(dialBase, 0.22), mix(dialBase, '#f3efe4', 0.6)];
      for (let row = 0; row < 4; row++) {
        const y = R * (0.18 + row * 0.22), w = R * 0.21;
        for (let i = -4; i <= 4; i++) {
          const x0 = i * R * 0.34 + (row % 2) * R * 0.17;
          for (let k = 0; k < 3; k++) { const q = w * (1 - k * 0.3); s += cell(`M ${f(x0 - q)} ${f(y + w)} C ${f(x0 - q)} ${f(y + w - q * 1.5)} ${f(x0 + q)} ${f(y + w - q * 1.5)} ${f(x0 + q)} ${f(y + w)} Z`, sea[(row + k) % 4], 0.18); }
        }
      }
      for (const [fx, fy, fr, col] of [[-0.5, -0.34, 0.2, '#e58a9b'], [-0.18, -0.6, 0.12, '#f3efe4'], [-0.68, 0.02, 0.1, '#e9b44c']]) {
        const cx = fx * R, cy = fy * R, rr = fr * R;
        s += `<path d="M ${f(-a)} ${f(cy - rr)} C ${f(cx - rr * 2)} ${f(cy + rr * 2.2)} ${f(cx)} ${f(cy + rr)} ${f(cx)} ${f(cy)} S ${f(R * 0.2)} ${f(-R * 0.55)} ${f(R * 0.5)} ${f(-R * 0.7)}" fill="none" stroke="${wire}" stroke-width=".35"/>`;
        for (const t of [1, -1]) s += cell(`M ${f(cx + t * rr * 1.1)} ${f(cy + rr * 0.6)} q ${f(t * rr * 1.2)} ${f(-rr * 0.5)} ${f(t * rr * 1.7)} ${f(rr * 0.5)} q ${f(-t * rr * 0.9)} ${f(rr * 0.8)} ${f(-t * rr * 1.7)} ${f(-rr * 0.5)} Z`, '#2f7a52', 0.2);
        for (let i = 0; i < 5; i++) s += cell(`M ${f(cx)} ${f(cy)} C ${polar(cx, cy, rr * 1.5, i * 72 - 34)} ${polar(cx, cy, rr * 1.5, i * 72 + 34)} ${f(cx)} ${f(cy)} Z`, col, 0.22);
        s += `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(rr * 0.25)}" fill="#f4cf63" stroke="${wire}" stroke-width=".18"/>`;
      }
    } else {
      // champlevé: cells cut into the metal and filled, leaving broad gilt walls
      s += box(wire);
      const fills = [dialBase, shade(dialBase, 0.2), shade(dialBase, -0.3)];
      const ring = (r0, r1, n, k, turn) => {
        for (let i = 0; i < n; i++) {
          const t = (i * 360) / n + turn, w = (180 / n) * 0.86;
          s += `<path d="M ${at(r0, t)} Q ${at((r0 + r1) / 2, t - w * 1.5)} ${at(r1, t)} Q ${at((r0 + r1) / 2, t + w * 1.5)} ${at(r0, t)} Z" fill="${fills[k]}" stroke="#4d360c" stroke-width=".14"/>`;
          const [px, py] = at((r0 + r1) / 2 + (r1 - r0) * 0.22, t + 180 / n);
          s += `<circle cx="${px}" cy="${py}" r="${f(Math.min(1.3, (r1 - r0) * 0.17))}" fill="${fills[(k + 1) % 3]}" stroke="#4d360c" stroke-width=".14"/>`;
        }
      };
      ring(R * 0.08, R * 0.42, 8, 1, 0); ring(R * 0.4, R * 0.72, 14, 0, 12); ring(R * 0.7, R * 1.05, 24, 2, 0);
      for (const k of [0.42, 0.72]) s += `<circle r="${f(R * k)}" fill="none" stroke="${wire}" stroke-width=".5"/>`;
    }
  }
  if (d.dialFinish === 'enamel') {
    // glassy kiln-fired surface: meniscus at the edge and one soft window reflection
    s += outline(bShape, a - 0.45, b - 0.45, 'fill="none" stroke="#fff" stroke-width=".35" opacity=".4"');
    s += `<path d="M ${f(-a * 0.82)} ${f(b * 0.05)} C ${f(-a * 0.82)} ${f(-b * 0.55)} ${f(-a * 0.5)} ${f(-b * 0.82)} ${f(a * 0.05)} ${f(-b * 0.84)} C ${f(-a * 0.34)} ${f(-b * 0.66)} ${f(-a * 0.64)} ${f(-b * 0.4)} ${f(-a * 0.82)} ${f(b * 0.05)} Z" fill="#fff" opacity="${dark ? 0.1 : 0.45}"/>`;
  }
  // ---------- dial architecture ----------
  if (!skel && d.dialLayout === 'sector') {
    // sector dial: a toned outer ring, railway, and spokes from the inner circle
    const o = Math.min(a, b);
    s += outline(bShape, a - o * 0.14, b - o * 0.14, `fill="none" stroke="${dark ? '#fff' : '#000'}" stroke-width="${f(o * 0.28)}" opacity="${dark ? 0.09 : 0.08}"`);
    for (const inset of [0.28, 0.33]) s += outline(bShape, a - o * inset, b - o * inset, `fill="none" stroke="${ink}" stroke-width="${inset < 0.3 ? 0.2 : 0.07}" opacity=".8"`);
    s += `<circle r="${f(o * 0.36)}" fill="none" stroke="${ink}" stroke-width=".11" opacity=".75"/>`;
    for (let i = 0; i < 12; i++) s += `<path d="M ${at(i % 3 ? o * 0.36 : 1.8, i * 30)} L ${at(o * (i % 3 ? 0.67 : 0.72), i * 30)}" stroke="${ink}" stroke-width="${i % 3 ? 0.08 : 0.13}" opacity=".7"/>`;
  }
  if (!skel && d.dialLayout === 'layered') {
    // a raised outer flange over a sunken centre: the step casts and catches light
    const o = Math.min(a, b), ia = a - o * 0.34, ib = b - o * 0.34;
    s += outline(bShape, a - o * 0.17, b - o * 0.17, `fill="none" stroke="${shade(dialBase, dark ? 0.12 : -0.07)}" stroke-width="${f(o * 0.34)}" opacity=".9"`);
    for (const [w, op] of [[1.5, 0.14], [0.75, 0.24]]) s += `<g transform="translate(${f(w * 0.45)} ${f(w * 0.6)})">${outline(bShape, ia, ib, `fill="none" stroke="#000" stroke-width="${w}" opacity="${op}"`)}</g>`;
    s += outline(bShape, ia - 0.05, ib - 0.05, `fill="none" stroke="${url('t')}" stroke-width=".42"`);
    s += outline(bShape, ia * 0.62, ib * 0.62, 'fill="#000" opacity=".12"') + `<g transform="translate(.16 .22)">${outline(bShape, ia * 0.62, ib * 0.62, 'fill="none" stroke="#fff" stroke-width=".2" opacity=".35"')}</g>` + outline(bShape, ia * 0.62, ib * 0.62, 'fill="none" stroke="#000" stroke-width=".26" opacity=".55"');
  }
  const ringW = d.chapterRing === 'slim' ? Math.max(2.3, Math.min(a, b) * 0.17) : Math.max(3.6, Math.min(a, b) * 0.29);
  const arc = skel && d.chapterRing === 'arc';
  if (skel) {
    const move = skeleton({ d, c, u, a, b, shaped, bShape, fine, ringW, arc });
    defs += move.defs;
    s += move.svg;
    if (d.chapterRing !== 'none') {
      const tintOf = CHAPTER[d.chapterColor];
      defs += `<linearGradient id="${u}cr" gradientUnits="userSpaceOnUse" x1="${f(-a)}" y1="${f(-b)}" x2="${f(a)}" y2="${f(b)}">${stops([[0, mix(tintOf, '#ffffff', 0.22)], [0.45, tintOf], [0.75, mix(tintOf, '#000000', 0.18)], [1, mix(tintOf, '#ffffff', 0.08)]])}</linearGradient>`;
      // the ring stands above the movement, so it throws a shadow inward
      if (arc && !shaped) {
        const ri = a - ringW, end = 103;
        const ring = `M ${at(a + 0.1, -end)} A ${f(a + 0.1)} ${f(a + 0.1)} 0 1 1 ${at(a + 0.1, end)} L ${at(ri, end)} A ${f(ri)} ${f(ri)} 0 1 0 ${at(ri, -end)} Z`;
        s += `<path d="M ${at(ri, -end)} A ${f(ri)} ${f(ri)} 0 1 1 ${at(ri, end)}" transform="translate(.35 .6)" fill="none" stroke="#000" stroke-width="1" opacity=".45"/><path d="${ring}" fill="url(#${u}cr)"/><path d="${ring}" fill="none" stroke="url(#${u}t)" stroke-width=".36"/>`;
      } else {
        const stroke = (grow, w, attrs) => outline(bShape, a - ringW + grow, b - ringW + grow, `fill="none" stroke-width="${w}" ${attrs}`);
        let ringSvg = `<g transform="translate(.35 .6)">${stroke(-0.3, 1, 'stroke="#000" opacity=".45"')}</g>`;
        ringSvg += outline(bShape, a - ringW / 2 + 0.05, b - ringW / 2 + 0.05, `fill="none" stroke="url(#${u}cr)" stroke-width="${f(ringW + 0.1)}"`);
        ringSvg += stroke(0, 0.45, `stroke="url(#${u}t)"`) + stroke(0.42, 0.07, `stroke="${printInk}" opacity=".5"`);
        if (arc) { defs += `<clipPath id="${u}ar"><rect x="${f(-a - 1)}" y="${f(-b - 1)}" width="${f(2 * a + 2)}" height="${f(b + 4)}"/></clipPath>`; ringSvg = `<g clip-path="url(#${u}ar)">${ringSvg}</g>`; }
        s += ringSvg;
      }
    }
  }
  // stones across the whole dial, hexagonally packed at the chosen size
  const pave = stone && d.gemSetting === 'pave' && !skel;
  if (pave) {
    const pitch = d.gemSize + 0.1, row = pitch * 0.9;
    s += box(M.light(0.55));
    let j = 0;
    for (let y = -Math.ceil(b / row) * row; y <= b; y += row, j++) {
      for (let px = -Math.ceil(a / pitch) * pitch + ((j % 2) * pitch) / 2; px <= a; px += pitch) {
        if (!shaped && Math.hypot(px, y) > a) continue;
        s += place(`${u}gem`, px, y, d.gemSize / 2);
        if (fine) s += `<circle cx="${f(px + pitch / 2)}" cy="${f(y + row / 3)}" r="${f(d.gemSize * 0.13)}" fill="${M.light(0.9)}" stroke="${M.dark(0.5)}" stroke-width=".06"/>`;
      }
    }
  }

  if (fx.dialUnder) s += `<g clip-path="${url('k')}">${fx.dialUnder}</g>`; // free design: colour blocks, stripes and full-dial artwork lie under the markers
  // the rehaut casts its shadow onto the edge of the dial
  for (const [w, op] of [[2.6, 0.08], [1.5, 0.12], [0.7, 0.2]]) s += outline(bShape, a, b, `fill="none" stroke="#000" stroke-width="${w}" opacity="${op}"`);
  // the wall throws its shadow toward the lower right, deepest under the upper left
  for (const [w, op] of [[1.9, 0.16], [0.9, 0.24]]) s += `<g transform="translate(.45 .6)">${outline(bShape, a + 0.35, b + 0.35, `fill="none" stroke="#000" stroke-width="${w}" opacity="${op}"`)}</g>`;
  s += '</g>';
  // sloped rehaut: dark on the lamp side, lit opposite
  defs += `<linearGradient id="${u}rh" x1="0" y1="0" x2="1" y2="1">${stops([[0, '#08080a'], [0.45, M.dark(0.6)], [0.72, M.light(0.25)], [0.9, M.light(0.85)], [1, M.dark(0.2)]])}</linearGradient>`;
  s += outline(bShape, a + 0.22, b + 0.22, `fill="none" stroke="${url('rh')}" stroke-width=".46"`);

  // ---------- chapter ring ----------
  // a crown at 12 means the movement is turned a quarter, and its subdials with it
  // a crown on the left means the movement is turned half a circle: what it drives changes side, and the date keeps its place on a disc printed for it
  const turned = (pos) => (movementTurn(d) ? ((pos + movementTurn(d) - 1) % 12) + 1 : pos); // knock-on effects
  const occupied = dialObstacles(d, x).hours; // the hours given up to a small dial, the date, the moon, the gauge or the open heart (hourmarks.js)
  const lowerGone = (deg) => arc && deg % 360 > 93 && deg % 360 < 267;
  for (let i = 0; i < 240; i++) {
    if (pave || lowerGone(i * 1.5) || (skel && d.chapterRing === 'none') || (d.dialArt === 'cloisonne' && i % 20)) continue;
    const major = i % 20 === 0, minute = i % 4 === 0;
    if (!minute && (!fine || d.quality === 'standard' || d.markers === 'none')) continue;
    if (d.markers === 'none' && !major) continue;
    const e = edge(i * 1.5), [p, q] = at(e - 0.35, i * 1.5), [r, t] = at(e - (major ? 1.45 : minute ? 1.05 : 0.65), i * 1.5);
    s += `<path d="M ${p} ${q} L ${r} ${t}" stroke="${printInk}" stroke-width="${major ? 0.19 : minute ? 0.1 : 0.055}" opacity="${minute ? 0.85 : 0.5}"/>`;
  }

  // Roman dials carry a printed railway track
  if (d.markers === 'roman' && !skel && !pave) for (const inset of [0.35, 1.05]) s += outline(bShape, a - inset, b - inset, `fill="none" stroke="${ink}" stroke-width=".06" opacity=".7"`);

  // ---------- indices: raised, faceted, casting shadows ----------
  const marksFrom = s.length; // over a busy artwork the markers get a thin contrasting outline (see `halo` below)
  const roman = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
  const reach = Math.min(a, b);
  const baton = (w, y0, len, turn = 0) => {
    // shadow offset expressed in the index's own frame, so it always falls to the lower right
    const cast = (dx, dy) => `translate(${f(dx * Math.cos(rad(turn)) + dy * Math.sin(rad(turn)))} ${f(dy * Math.cos(rad(turn)) - dx * Math.sin(rad(turn)))})`;
    const y1 = y0 + len;
    // printed: flat ink. Sandwich: a slot cut through the top plate, the glowing plate seen below its shadowed edge.
    if (flatMk) return `<rect x="${f(-w)}" y="${f(y0)}" width="${f(w * 2)}" height="${f(len)}"${cutInk ? ' rx=".12"' : ''} fill="${flatInk}"/>${cutInk ? `<path d="M ${f(-w)} ${f(y1)} V ${f(y0)} H ${f(w)}" fill="none" stroke="#000" stroke-width=".24" opacity=".6"/><path d="M ${f(w)} ${f(y0)} V ${f(y1)} H ${f(-w)}" fill="none" stroke="#fff" stroke-width=".1" opacity=".3"/>` : ''}`;
    const foot = `M ${f(-w)} ${f(y0)} h ${f(w * 2)} V ${f(y1)} h ${f(-w * 2)} Z`;
    return `<path d="${foot}" transform="${cast(0.5, 0.7)}" fill="#000" stroke="#000" stroke-width=".3" opacity=".12"/><path d="${foot}" transform="${cast(0.22, 0.3)}" fill="#000" opacity=".38"/><path d="M ${f(-w)} ${f(y0)} L 0 ${f(y0 + w * 0.7)} V ${f(y1 - w * 0.7)} L ${f(-w)} ${f(y1)} Z" fill="${mix(applied, '#ffffff', 0.7)}"/><path d="M ${f(w)} ${f(y0)} L 0 ${f(y0 + w * 0.7)} V ${f(y1 - w * 0.7)} L ${f(w)} ${f(y1)} Z" fill="${mix(applied, '#000000', 0.42)}"/><path d="M ${f(-w)} ${f(y0)} L 0 ${f(y0 + w * 0.7)} L ${f(w)} ${f(y0)} Z" fill="${applied}"/><path d="M ${f(-w)} ${f(y1)} L 0 ${f(y1 - w * 0.7)} L ${f(w)} ${f(y1)} Z" fill="${mix(applied, '#000000', 0.2)}"/><rect x="${f(-w)}" y="${f(y0)}" width="${f(w * 2)}" height="${f(len)}" fill="none" stroke="${mix(applied, '#000000', 0.55)}" stroke-width=".07"/>`;
  };
  const lumeDot = (r) => (flatMk ? `<circle r="${f(r)}" fill="${cutInk ?? lume ?? flatInk}"${cutInk ? '' : ` stroke="${flatInk}" stroke-width=".12"`}/>${cutInk ? `<path d="M ${f(-r * 0.7)} ${f(r * 0.7)} A ${f(r)} ${f(r)} 0 0 1 ${f(r * 0.7)} ${f(-r * 0.7)}" fill="none" stroke="#000" stroke-width=".24" opacity=".55"/>` : ''}` : lumeDotRaised(r));
  const lumeDotRaised = (r) => `<circle cx=".5" cy=".7" r="${f(r + 0.15)}" fill="#000" opacity=".12"/><circle cx=".22" cy=".3" r="${f(r)}" fill="#000" opacity=".38"/><circle r="${f(r)}" fill="${url('g')}"/><circle r="${f(r * 0.74)}" fill="${lume ?? '#f1efe8'}"/><circle cx="${f(-r * 0.2)}" cy="${f(-r * 0.24)}" r="${f(r * 0.24)}" fill="#fff" opacity=".65"/>`;
  const flatInk = cutInk ?? TINT[d.markerColor] ?? (skel ? applied : ink);
  const lettered = ['arabic', 'arabic-raised', 'breguet', 'roman', 'hebrew'].includes(d.markers);
  const marks = []; // [clock angle, distance from centre, half size] of every index drawn, for the hit layer
  const jewelled = stone && d.gemSetting === 'indices';
  // hour numerals: where each stands and the one height they share come from hourmarks.js, which the 3D model reads too
  const HL = lettered && !jewelled ? hourLayout(d, x, { ring: onRing ? { width: ringW } : null, pave, clear: skel, skip: [...fx.hours, ...(x.personal.marks.some((p) => p.ok && p.replaces12) ? [12] : []), ...Array.from({ length: 12 }, (_, h) => h || 12).filter((h) => lowerGone((h % 12) * 30))] }) : null;
  for (let h = 0; h < 12; h++) {
    if ((d.markers === 'none' && !jewelled) || (pave && !lettered)) continue;
    // on a skeleton the openworked seconds sit inside the ring, clear of the hours
    if ((!skel && occupied.has(h || 12)) || lowerGone(h * 30)) continue;
    if (fx.hours.has(h || 12)) continue; // free design: a figure or a stone stands at this hour
    if (h === 0 && x.personal.marks.some((p) => p.ok && p.replaces12)) continue; // the client's mark stands at 12 on the ring
    const deg = h * 30, e = edge(deg);
    // on shaped dials the indices follow an inner rectangle, clear of the corners
    const inset = onRing ? (ringW + 0.35) / 2 : 0;
    const corner = shaped ? Math.min((a - 0.2) / Math.abs(Math.sin(rad(deg)) || 1e-9), (b - 0.9) / Math.abs(Math.cos(rad(deg)) || 1e-9), far * 0.74) : e;
    const ringAt = shaped ? Math.min((a - inset) / Math.abs(Math.sin(rad(deg)) || 1e-9), (b - inset) / Math.abs(Math.cos(rad(deg)) || 1e-9)) : e - inset;
    if (jewelled) {
      const r = Math.min(d.gemSize * (h % 3 ? 0.62 : 0.74), onRing ? ringW * 0.36 : a * 0.09);
      const [gx, gy] = at(onRing ? ringAt : corner - 1.7 - r, deg);
      marks.push([deg, onRing ? ringAt : corner - 1.7 - r, r * 1.5]);
      s += `<circle cx="${f(gx + 0.25)}" cy="${f(gy + 0.35)}" r="${f(r * 1.4)}" fill="#000" opacity=".35"/><circle cx="${gx}" cy="${gy}" r="${f(r * 1.38)}" fill="${url('t')}"/>${place(`${u}gem`, gx, gy, r)}`;
      for (const t of [45, 135, 225, 315]) { const [p, q] = polar(gx, gy, r * 1.12, t); s += `<circle cx="${p}" cy="${q}" r="${f(r * 0.2)}" fill="${url('t')}" stroke="#000" stroke-opacity=".35" stroke-width=".05"/>`; }
    } else if (lettered) {
      const isRoman = d.markers === 'roman', hebrew = d.markers === 'hebrew', raised = (d.markers === 'arabic-raised' || (d.markers === 'arabic' && d.markerMake === 'applied')) && !flatMk, curly = d.markers === 'breguet';
      const hm = HL.marks.find((q) => q.h === h);
      if (!hm) continue; // left out whole: it would stand on a small dial, the date window or another feature
      const size = HL.size, tx = f(hm.x), ty = f(hm.y), text = hm.text;
      marks.push([deg, hm.r, size * 0.62]);
      // figures sit on their baseline, so the height drawn is exactly the height the layout measured; Hebrew letters are centred
      const PAINT = numeralPaint(d, { dark, skel, paleGround, pave, ink, cutInk });
      const attrs = `font-size="${f(size)}" font-family="${hebrew ? HEBREW_SERIF : SERIF}" font-weight="${raised || hebrew ? 700 : 600}" style="font-variant-numeric:lining-nums" text-anchor="middle"${hebrew ? ' dominant-baseline="central" direction="rtl"' : ` dy="${f(HL.cap / 2)}"`} data-paint="${PAINT.hex}" data-metal="${PAINT.metal ? 1 : 0}" data-hour="${hm.hour}"`;
      const turn = isRoman ? ` transform="rotate(${deg > 90 && deg < 270 ? deg - 180 : deg} ${tx} ${ty})"` : '';
      // applied metal where the specification or the dial calls for it, printed enamel otherwise
      const NP = numeralPaint(d, { dark, skel, paleGround, pave, ink, cutInk }), metalNumeral = NP.metal, numInk = NP.hex; // one colour rule with the 3D model (hourmarks.js)
      if (curly) {
        const bsize = HL.cap * 14.5 / 14; // the drawn figure is 14 units tall: exactly the height the layout measured, as in the 3D model
        if (metalNumeral) s += breguet(text, tx + 0.22, ty + 0.32, bsize, '#000').replace('<g ', '<g opacity=".5" ');
        else if (pave) s += breguet(text, tx, ty, bsize * 1.08, '#fff');
        s += breguet(text, tx, ty, bsize, metalNumeral ? applied : numInk).replace('<g ', `<g data-hour="${hm.hour}" data-cap="${f(HL.cap)}" data-at="${tx} ${ty}" data-paint="${NP.hex}" data-metal="${NP.metal ? 1 : 0}" `);
        if (metalNumeral) s += breguet(text, tx - 0.06, ty - 0.08, bsize, mix(applied, '#ffffff', 0.55)).replace('<g ', '<g opacity=".55" ').replaceAll('stroke-width="2.35"', 'stroke-width=".7"').replaceAll('stroke-width="1.15"', 'stroke-width=".4"');
      } else if (raised) {
        // tall applied numerals: a cast shadow, a dark side wall, a bright face
        s += `<g transform="translate(.55 .75)"><text x="${tx}" y="${ty}" fill="#000" opacity=".28" ${attrs}>${text}</text></g>`;
        for (const [dx, dy] of [[0.3, 0.42], [0.2, 0.28], [0.1, 0.14]]) s += `<g transform="translate(${dx} ${dy})"><text x="${tx}" y="${ty}" fill="${mix(applied, '#000000', 0.6)}" ${attrs}>${text}</text></g>`;
        s += `<text x="${tx}" y="${ty}" fill="${url('g')}" stroke="${mix(applied, '#ffffff', 0.45)}" stroke-width=".09" ${attrs}>${text}</text>`;
      } else {
        s += `<g transform="translate(.2 .28)"><text x="${tx}" y="${ty}" fill="#000" opacity="${metalNumeral ? 0.5 : 0.18}" ${attrs}${turn}>${text}</text></g>`;
        s += `<text x="${tx}" y="${ty}" fill="${hebrew && metalNumeral ? mix(applied, '#ffffff', 0.45) : metalNumeral || pave ? url('g') : numInk}" ${attrs}${turn}>${text}</text>`;
      }
      if (lume && d.markers === 'arabic' && !shaped && !skel) { const [p, q] = at(e - 1.9, deg); s += `<circle cx="${p}" cy="${q}" r=".26" fill="${lume}"/>`; }
    } else if (skel) {
      const len = onRing ? ringW * (h % 3 ? 0.5 : 0.66) : reach * 0.11, top0 = -(onRing ? ringAt + len / 2 : e - 0.6);
      marks.push([deg, onRing ? ringAt : e - 0.6 - len / 2, len / 2 + 0.3]);
      if (d.markers === 'dots') { const [p, q] = at(onRing ? ringAt : e - 1.4, deg); s += `<g transform="translate(${p} ${q})">${lumeDot(Math.min(a * 0.05, ringW * 0.22))}</g>`; }
      else s += `<g transform="rotate(${deg})">${baton(Math.max(0.3, a * 0.022), top0, len, deg)}</g>`;
    } else if (d.markers === 'dots') {
      marks.push([deg, corner - 1.9 - a * (h % 3 ? 0.075 : 0.1), a * (h % 3 ? 0.09 : 0.13)]);
      s += `<g transform="rotate(${deg}) translate(0 ${f(-(corner - 1.9 - a * 0.075))})">`;
      if (h === 0) s += `<path d="M ${f(-a * 0.11)} ${f(-a * 0.075)} h ${f(a * 0.22)} L 0 ${f(a * 0.14)} Z" transform="translate(.28 .38)" fill="#000" opacity=".4"/><path d="M ${f(-a * 0.11)} ${f(-a * 0.075)} h ${f(a * 0.22)} L 0 ${f(a * 0.14)} Z" fill="${lume ?? '#f1efe8'}" stroke="${flatMk ? flatInk : url('g')}" stroke-width="${flatMk ? 0.12 : 0.34}" stroke-linejoin="round"/>`;
      else if (h % 3 === 0) s += `<g transform="translate(0 ${f(-a * 0.075)})">${baton(a * 0.042, 0, a * 0.2, h * 30)}<rect x="${f(-a * 0.022)}" y="${f(a * 0.022)}" width="${f(a * 0.044)}" height="${f(a * 0.156)}" rx=".1" fill="${lume ?? '#f1efe8'}"/></g>`;
      else s += lumeDot(a * 0.072);
      s += '</g>';
    } else {
      const len = Math.min(reach * 0.21, corner * 0.24), w = Math.max(0.34, a * 0.027), top0 = -(corner - 1.65);
      marks.push([deg, corner - 1.65 - len / 2, len / 2 + 0.3]);
      for (const off of h === 0 ? [-w * 1.45, w * 1.45] : [0]) {
        s += `<g transform="rotate(${deg}) translate(${f(off)} 0)">${baton(w, top0, len, deg)}`;
        if (lume && !cutInk) s += `<rect x="${f(-w * 0.34)}" y="${f(top0 + len * 0.1)}" width="${f(w * 0.68)}" height="${f(len * 0.42)}" rx=".08" fill="${lume}"/>`;
        s += '</g>';
      }
    }
  }

  if (fx.legibility) s = `${s.slice(0, marksFrom)}<g filter="${url('ho')}" data-outline="markers">${s.slice(marksFrom)}</g>`;
  // ---------- printing: only what the specification states ----------
  const print = (y, text, size, spacing = 0.18) => `<text x="0" y="${f(y)}" fill="${ink}" font-size="${f(size)}" letter-spacing="${spacing}" font-family="${SANS}" font-weight="400" text-anchor="middle" dominant-baseline="central" opacity=".82">${text}</text>`;
  const movementWord = { automatic: 'AUTOMATIC', manual: 'HAND WOUND', quartz: 'QUARTZ' }[c.type] ?? '';
  const ownAt6 = x.personal.marks.some((p) => p.ok && p.view === 'front' && p.y > 0 && p.place !== 'bezel'); // the client's mark takes the place of the house print
  if (!skel && !pave && !occupied.has(6) && !ownAt6 && movementWord && d.quality !== 'standard' && !x.subdials.list.some((sd) => sd.y + sd.r > (shaped ? b : a) * 0.4 - 1.2 && sd.y - sd.r < (shaped ? b : a) * 0.4 + a * 0.11 + 1.2 && Math.abs(sd.x) - sd.r < a * 0.34)) {
    const y = (shaped ? b : a) * 0.4;
    // free design: each printed line can be removed or reworded on its own (details.js texts); the client's own wording goes in as a text node
    const own = (t, ...at) => (!t.text ? '' : t.edited ? print(at[0], '', ...at.slice(1)).replace('></text>', `${userAttr(t.text)}></text>`) : print(at[0], t.text, ...at.slice(1)));
    s += own(textOf(d0, 'dialMovement', c), y, Math.max(0.95, a * 0.068));
    s += own(textOf(d0, 'dialWater', c), y + a * 0.11, Math.max(0.95, a * 0.07), 0.08);
  }

  // ---------- features fixed by the calibre ----------
  const inner = Math.min(c.movementD / 2, a) * 0.56;
  // small dials: each with its own colour, finish, ring, scale and hand (subdials.js says where and how large, subdialart.js draws one)
  {
    const look = { dialBase, ink, tone: d.handColor === 'black' && (dark || skel) ? '#eeeade' : tone, gold: url('g'), skel, fine, shade, uid: u, reserve: c.reserve };
    for (const sd of x.subdials.list) s += `<g transform="translate(${f(sd.x)} ${f(sd.y)})">${subdialArt(sd, look)}</g>`;
  }
  if (c.complications.includes('openheart')) {
    const [px, py] = at(inner, turned(9) * 30), r = a * 0.26;
    s += `<g transform="translate(${px} ${py})"><circle r="${f(r + 0.35)}" fill="#0d0b09" stroke="${url('g')}" stroke-width=".65"/><circle r="${f(r * 0.9)}" fill="#3a352c"/>`;
    for (const [gx, gy, gr] of [[-0.45, 0.4, 0.45], [0.5, 0.45, 0.32]]) s += `<circle cx="${f(r * gx)}" cy="${f(r * gy)}" r="${f(r * gr)}" fill="none" stroke="#9c9a93" stroke-width=".5" stroke-dasharray=".25 .2"/>`;
    let spiral = 'M 0 0';
    for (let i = 1; i <= 90; i++) { const [p, q] = at((r * 0.5 * i) / 90, i * 14); spiral += ` L ${p} ${q}`; }
    s += `<circle r="${f(r * 0.68)}" fill="none" stroke="#d9b565" stroke-width=".55"/><path d="${spiral}" fill="none" stroke="#b9c1d2" stroke-width=".08"/>`;
    for (const t of [20, 140, 260]) s += `<path d="M 0 0 V ${f(-r * 0.68)}" transform="rotate(${t})" stroke="#d9b565" stroke-width=".28"/>`;
    for (let t = 0; t < 360; t += 45) { const [p, q] = at(r * 0.68, t); s += `<circle cx="${p}" cy="${q}" r=".22" fill="#f0d596"/>`; }
    s += `<path d="M ${f(-r * 0.9)} ${f(-r * 0.15)} Q ${f(-r * 0.3)} ${f(-r * 0.4)} 0 ${f(-r * 0.1)} L 0 ${f(r * 0.12)} Q ${f(-r * 0.4)} ${f(-r * 0.1)} ${f(-r * 0.86)} ${f(r * 0.22)} Z" fill="#c7cad1" stroke="#55565c" stroke-width=".08"/><circle r="${f(r * 0.13)}" fill="#b02a4a" stroke="#e8cf8e" stroke-width=".18"/></g>`;
  }
  if (c.moon && !x.subdials.own) {
    // moon phase: a window with two shoulders, a night-blue disc turning behind it, a gold moon and stars
    const [px, py] = at(shaped ? b * 0.5 : inner, turned(c.moon) * 30), r = Math.min(a * 0.3, inner * 0.7), h = f(r / 2);
    const win = `M ${f(-r)} 0 A ${f(r)} ${f(r)} 0 0 1 ${f(r)} 0 A ${h} ${h} 0 0 0 0 0 A ${h} ${h} 0 0 0 ${f(-r)} 0 Z`;
    defs += `<clipPath id="${u}mo"><path d="${win}"/></clipPath>`;
    s += `<g transform="translate(${px} ${f(py + r * 0.45)})"><path d="${win}" transform="translate(.2 .28)" fill="#000" opacity=".35"/><path d="${win}" fill="#0f1b4d"/><g clip-path="${url('mo')}"><circle cx="${f(-r * 0.22)}" cy="${f(-r * 0.5)}" r="${f(r * 0.36)}" fill="#f0d38a"/><circle cx="${f(-r * 0.3)}" cy="${f(-r * 0.58)}" r="${f(r * 0.09)}" fill="#d9b565" opacity=".6"/>`;
    for (const [sx, sy, sr] of [[0.45, -0.62, 0.05], [0.68, -0.3, 0.04], [0.2, -0.84, 0.035], [-0.72, -0.28, 0.04], [0.5, -0.16, 0.03]]) s += `<circle cx="${f(r * sx)}" cy="${f(r * sy)}" r="${f(r * sr)}" fill="#f6e7b8"/>`;
    s += `</g><path d="${win}" fill="none" stroke="${url('g')}" stroke-width=".36" stroke-linejoin="round"/></g>`;
  }
  if (c.gauge && !x.subdials.own) {
    // power reserve: an arc from empty to full, with a small hand
    const [px, py] = at(shaped ? b * 0.5 : inner, turned(c.gauge) * 30), r = Math.min(a * 0.26, inner * 0.62), gInk = skel ? '#eee6d2' : ink;
    const P = (rr, deg) => polar(0, 0, rr, deg).join(' ');
    s += `<g transform="translate(${px} ${f(py + r * 0.3)})"><path d="M ${P(r, -62)} A ${f(r)} ${f(r)} 0 0 1 ${P(r, 62)}" fill="none" stroke="${gInk}" stroke-width=".14" opacity=".9"/><path d="M ${P(r, -62)} A ${f(r)} ${f(r)} 0 0 1 ${P(r, -38)}" fill="none" stroke="#c8402a" stroke-width=".42"/>`;
    for (const t of [-62, -31, 0, 31, 62]) s += `<path d="M ${P(r, t)} L ${P(r * 0.84, t)}" stroke="${gInk}" stroke-width=".16"/>`;
    s += `<text x="${polar(0, 0, r * 0.62, 62)[0]}" y="${polar(0, 0, r * 0.62, 62)[1]}" fill="${gInk}" font-size="${f(r * 0.24)}" font-family="${SANS}" text-anchor="middle" dominant-baseline="central" opacity=".85">40</text><text x="${polar(0, 0, r * 0.62, -62)[0]}" y="${polar(0, 0, r * 0.62, -62)[1]}" fill="${gInk}" font-size="${f(r * 0.24)}" font-family="${SANS}" text-anchor="middle" dominant-baseline="central" opacity=".85">0</text>`;
    s += `<g transform="rotate(34)"><path d="M -.2 ${f(r * 0.12)} L 0 ${f(-r * 0.86)} L .2 ${f(r * 0.12)} Z" fill="${tone}"/></g><circle r=".5" fill="${url('g')}"/></g>`;
  }
  if (c.datePos && d.dateWindow && (d.datePosition !== 'at-3' || d.dateDisc !== 'white')) {
    // the window where the client put it, on the disc colour chosen; between 4 and 5 it sits at an angle, as on a real watch
    const hr = dateHour(d), r0 = Math.min(c.movementD / 2 - 3.2, a - 3.2);
    dateAt = hr === 3 ? [r0, 0] : at(r0, hr * 30).map(Number);
    const disc = d.dateDisc === 'black' ? '#15161a' : d.dateDisc === 'matched' ? dialBase : '#f8f6ef', figure = luma(disc) > 0.55 ? '#17181b' : '#f1efe8';
    s += `<g transform="translate(${f(dateAt[0])} ${f(dateAt[1])})"><rect x="-1.95" y="-1.7" width="3.9" height="3.4" rx=".35" fill="${url('g')}"/><rect x="-1.5" y="-1.27" width="3" height="2.54" rx=".12" fill="${disc}"/><path d="M -1.5 1.27 V -1.27 H 1.5" fill="none" stroke="#000" stroke-width=".3" opacity=".3"/><text x="0" y=".1" font-size="2.05" font-family="${SANS}" font-weight="500" text-anchor="middle" dominant-baseline="central" fill="${figure}">24</text></g>`;
  } else if (c.datePos && d.dateWindow) {
    const dx = f(Math.min(c.movementD / 2 - 3.2, a - 3.2));
    s += `<rect x="${f(dx - 1.95)}" y="-1.7" width="3.9" height="3.4" rx=".35" fill="${url('g')}"/><rect x="${f(dx - 1.5)}" y="-1.27" width="3" height="2.54" rx=".12" fill="#f8f6ef"/><path d="M ${f(dx - 1.5)} 1.27 V -1.27 H ${f(dx + 1.5)}" fill="none" stroke="#000" stroke-width=".3" opacity=".3"/><text x="${dx}" y=".1" font-size="2.05" font-family="${SANS}" font-weight="500" text-anchor="middle" dominant-baseline="central" fill="#17181b">24</text>`;
  }

  // ---------- the client's own marks (personalart.js): drawn exactly, under the hands ----------
  { const own = frontMarks(d, x, { u, ink, printInk, applied, dialBase, metal }); defs += own.defs; s += own.svg; }
  if (fx.dialOver) s += `<g clip-path="${url('k')}">${fx.dialOver}</g>`; // free design: figures, stones and words on the dial, under the hands

  // ---------- hands at ten past ten ----------
  const handsFrom = s.length;
  const st = d.handStyle;
  const hand = (deg, length, width, hour) => {
    const L = length, w = width, lume = d.handLumeTint || handGlow; // hands may be left plain while the markers glow; free design: the fill in the hands can have its own colour
    let p, core = 0.82; // half outline (x >= 0) from tail to tip
    if (st === 'dauphine') p = `M 0 ${f(L * 0.17)} L ${f(w * 0.5)} ${f(L * 0.1)} L ${f(w * 1.12)} ${f(-L * 0.04)} L 0 ${f(-L)} Z`;
    else if (st === 'sword') p = `M 0 2.6 L ${f(w * 0.5)} 2.4 L ${f(w * 0.58)} 0 L ${f(w * 1.02)} ${f(-L * 0.76)} L 0 ${f(-L)} Z`;
    else if (st === 'leaf') p = `M 0 2.8 C .5 2.6 .2 1.4 .22 .4 L .2 ${f(-L * 0.16)} C ${f(w * 0.5)} ${f(-L * 0.3)} ${f(w * 1.75)} ${f(-L * 0.52)} .14 ${f(-L * 0.88)} L 0 ${f(-L)} Z`;
    else if (st === 'mercedes' && hour) p = `M 0 2.6 H .55 L .42 ${f(-L * 0.8)} L ${f(w * 0.62)} ${f(-L * 0.83)} L 0 ${f(-L)} Z`;
    else if (st === 'mercedes') p = `M 0 3 L ${f(w * 0.55)} 2.8 L ${f(w * 0.75)} ${f(-L * 0.82)} L 0 ${f(-L)} Z`;
    else if (st === 'syringe') {
      const s0 = hour ? 0.6 : 0.68; // the barrel, then a fine needle
      p = `M 0 3 H ${f(w * 0.45)} L .2 .2 L .2 ${f(-L * 0.16)} L ${f(w * 0.72)} ${f(-L * 0.2)} V ${f(-L * s0)} L .13 ${f(-L * (s0 + 0.06))} L .09 ${f(-L)} H 0 Z`;
    } else if (st === 'cathedral') p = `M 0 2.8 H .5 L .3 ${f(-L * 0.18)} C ${f(w * 1.9)} ${f(-L * 0.24)} ${f(w * 1.8)} ${f(-L * 0.42)} ${f(w * 0.8)} ${f(-L * 0.46)} C ${f(w * 1.7)} ${f(-L * 0.54)} ${f(w * 1.5)} ${f(-L * 0.68)} .3 ${f(-L * 0.76)} L ${f(w * 0.5)} ${f(-L * 0.8)} L 0 ${f(-L)} Z`;
    else if (st === 'openworked') p = `M 0 3 L ${f(w * 0.8)} 2.2 L ${f(w * 0.5)} 0 L ${f(w * 1.35)} ${f(-L * 0.7)} L 0 ${f(-L)} Z`;
    else if (st === 'breguet') {
      // slender shaft, open "apple" ring, fine tip
      const cy = -L * (hour ? 0.7 : 0.74), ro = Math.max(1.05, w * 1.55);
      p = `M 0 3 C .9 2.9 .7 1.7 ${f(w * 0.34)} 1 L ${f(w * 0.4)} ${f(cy + ro * 0.85)} L ${f(ro * 0.72)} ${f(cy + ro * 0.7)} C ${f(ro * 1.25)} ${f(cy)} ${f(ro)} ${f(cy - ro)} ${f(w * 0.28)} ${f(cy - ro * 0.95)} L .09 ${f(-L)} H 0 V ${f(cy - ro * 0.52)} C ${f(ro * 0.76)} ${f(cy - ro * 0.5)} ${f(ro * 0.76)} ${f(cy + ro * 0.56)} 0 ${f(cy + ro * 0.56)} Z`;
    }
    else p = `M 0 3 H ${f(w * 0.62)} L ${f(w * 0.46)} ${f(-L + 0.25)} L ${f(w * 0.2)} ${f(-L)} H 0 Z`;
    const lit = -0.7 * Math.cos(rad(deg)) - 0.7 * Math.sin(rad(deg)) > 0; // is the right-hand facet toward the lamp
    const hi = mix(tone, '#ffffff', d.handColor === 'blue-painted' || d.handTint ? 0.1 : d.handColor === 'black' ? 0.3 : d.handColor === 'blued' ? 0.4 : 0.7); // lacquer is one flat blue
    const lo = mix(tone, d.handColor === 'blued' ? '#05061a' : '#000000', d.handColor === 'blue-painted' || d.handTint ? 0.12 : d.handColor === 'white' ? 0.14 : 0.38);
    const both = (attrs, mirrorAttrs = attrs) => `<path d="${p}" ${attrs}/><path d="${p}" transform="scale(-1 1)" ${mirrorAttrs}/>`;
    const disc = st === 'mercedes' && hour ? `<circle cy="${f(-L * 0.64)}" r="${f(w * 1.1)}"` : null; // the ring of a Mercedes hand is about twice the blade's width across: larger, it hid the dial and any mark under it
    const cast = (dx, dy, op, spread) => `<g transform="translate(${dx} ${dy}) rotate(${deg})" opacity="${op}">${both(`fill="#000" stroke="#000" stroke-width="${spread}"`)}${disc ? `${disc} fill="#000"/>` : ''}</g>`;
    let g = `${cast(1, 1.4, 0.09, 0.5)}${cast(0.55, 0.75, 0.24, 0.1)}<g transform="rotate(${deg})">`;
    g += both(`fill="${lit ? hi : lo}"`, `fill="${lit ? lo : hi}"`);
    g += both(`fill="none" stroke="${mix(tone, '#000000', 0.55)}" stroke-width=".07"`);
    // a fine contrasting edge keeps the hands readable over the open movement
    if (skel) g += both(`fill="none" stroke="${luma(tone) > 0.4 ? '#14100a' : '#f4ecd6'}" stroke-width=".11" opacity=".55"`);
    if (disc) {
      g += `${disc} fill="${lume ?? (dark ? '#3a3b40' : '#e8e6df')}" stroke="${url('g')}" stroke-width=".48"/>`;
      for (const t of [0, 120, 240]) g += `<path d="M 0 ${f(-L * 0.64)} v ${f(-w * 1.1)}" transform="rotate(${t} 0 ${f(-L * 0.64)})" stroke="${url('g')}" stroke-width=".32"/>`;
    } else if (st === 'openworked') {
      // the blade is pierced, leaving a frame and one bridge
      const hole = `M 0 -1.4 L ${f(w * 0.72)} ${f(-L * 0.66)} L 0 ${f(-L * 0.85)} L ${f(-w * 0.72)} ${f(-L * 0.66)} Z`;
      g += `<path d="${hole}" fill="${skel ? '#17130c' : dialBase}" stroke="${mix(tone, '#000000', 0.5)}" stroke-width=".12"/><path d="M ${f(-w * 0.5)} ${f(-L * 0.42)} H ${f(w * 0.5)}" stroke="${tone}" stroke-width=".3"/>`;
      if (lume) g += `<path d="M 0 ${f(-L * 0.86)} V ${f(-L * 0.93)}" stroke="${lume}" stroke-width="${f(w * 0.45)}" stroke-linecap="round"/>`;
    } else if (st === 'cathedral') {
      const fill = lume ?? (dark ? '#26272b' : '#efeadc');
      for (const [y0, y1, k] of [[0.215, 0.445, 1.2], [0.475, 0.73, 1.05]]) g += `<path d="M 0 ${f(-L * y0)} Q ${f(w * k * 1.6)} ${f((-L * (y0 + y1)) / 2)} 0 ${f(-L * y1)} Q ${f(-w * k * 1.6)} ${f((-L * (y0 + y1)) / 2)} 0 ${f(-L * y0)} Z" fill="${fill}" stroke="${mix(tone, '#000000', 0.5)}" stroke-width=".12"/><path d="M 0 ${f(-L * y0)} V ${f(-L * y1)}" stroke="${tone}" stroke-width=".2"/>`;
    } else if (st === 'syringe') {
      g += `<path d="M 0 ${f(-L * 0.24)} V ${f(-L * (hour ? 0.55 : 0.63))}" stroke="${lume ?? mix(tone, '#ffffff', 0.45)}" stroke-width="${f(w * 0.75)}" stroke-linecap="round"/>`;
    } else if (lume && ['baton', 'sword', 'mercedes'].includes(st)) {
      g += `<path d="M 0 ${f(-L * core)} V ${f(-L * 0.3)}" stroke="${lume}" stroke-width="${f(w * (st === 'sword' ? 0.72 : 0.56))}" stroke-linecap="round"/>`;
    }
    else if (st !== 'breguet') g += `<path d="M 0 ${f(-L * 0.9)} V -1" stroke="#fff" stroke-width=".09" opacity="${lit ? 0.75 : 0.4}"/>`;
    if (d.handTipTint) { // free design: the last quarter of each hand in its own colour
      defs += `<clipPath id="${u}tp${hour ? 'h' : 'm'}"><rect x="-9" y="${f(-L - 1)}" width="18" height="${f(L * 0.26 + 1)}"/></clipPath>`;
      g += `<g clip-path="${url(`tp${hour ? 'h' : 'm'}`)}">${both(`fill="${d.handTipTint}"`)}</g>`;
    }
    return `${g}</g>`;
  };
  if (c.complications.includes('gmt')) {
    const g = `M -.2 2.4 V ${f(-reach * 0.7)} L -1.25 ${f(-reach * 0.69)} L 0 ${f(-reach * 0.86)} L 1.25 ${f(-reach * 0.69)} L .2 ${f(-reach * 0.7)} V 2.4 Z`;
    s += `<g transform="translate(.45 .65) rotate(128)"><path d="${g}" fill="#000" opacity=".28"/></g><g transform="rotate(128)"><path d="${g}" fill="#dd5a2a" stroke="#8c2f10" stroke-width=".1"/></g>`;
  }
  s += hand(-55, reach * 0.55, Math.max(0.8, reach * 0.066), true) + hand(60, reach * 0.83, Math.max(0.62, reach * 0.05), false);
  if (!c.complications.includes('smallseconds')) {
    const sec = d.secondsTint || (c.complications.includes('chrono') ? '#cf4527' : d.handColor === 'black' && (dark || skel) ? '#eeeade' : tone); // free design: the seconds hand in any colour
    const needle = `<path d="M -.34 4.4 L -.2 1.4 L -.09 ${f(-reach * 0.9)} H .09 L .2 1.4 L .34 4.4 Z" fill="${sec}"/><circle cy="3.6" r=".72" fill="${sec}"/>`;
    s += `<g transform="translate(.6 .85) rotate(212)" opacity=".22"><path d="M -.2 4 L -.09 ${f(-reach * 0.9)} H .09 L .2 4 Z" fill="#000"/></g><g transform="rotate(212)">${needle}<circle r=".75" fill="${sec}"/></g>`;
  }
  s += `<circle cx=".2" cy=".3" r="1.2" fill="#000" opacity=".3"/><circle r="1.15" fill="${url('g')}"/><circle r=".5" fill="${mix(applied, '#000000', 0.55)}"/><circle cx="-.12" cy="-.14" r=".22" fill="#fff" opacity=".85"/>`;

  if (sideways) s += '</g>';
  if (fx.legibility) {
    // free design: over a strong artwork the time must still be read: a hairline of the contrasting tone round every marker and hand
    const halo = luma(dialBase) > 0.5 ? '#ffffff' : '#0b0b0d';
    defs += `<filter id="${u}ho" x="-20%" y="-20%" width="140%" height="140%"><feMorphology in="SourceAlpha" operator="dilate" radius=".16"/><feFlood flood-color="${halo}" flood-opacity=".9" result="c"/><feComposite in="c" in2="SourceAlpha" operator="in"/><feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter>`;
    s = `${s.slice(0, handsFrom)}<g filter="${url('ho')}" data-outline="hands">${s.slice(handsFrom)}</g>`;
  }
  // ---------- crystal ----------
  const none = d.arCoating === 'none';
  const glare = none ? 0.2 : d.arCoating === 'inside' ? 0.11 : 0.055;
  const sheen = d.arCoating === 'both' ? '#a9bcff' : '#ffffff';
  defs += `<radialGradient id="${u}c">${stops([[0, '#fff', f(glare * 1.5)], [0.5, '#fff', f(glare * 0.75)], [1, '#fff', 0]])}</radialGradient>
  <radialGradient id="${u}c2">${stops([[0, sheen, f(glare * 1.1)], [1, sheen, 0]])}</radialGradient>
  <linearGradient id="${u}c3" gradientUnits="userSpaceOnUse" x1="${f(-a)}" y1="${f(-b)}" x2="${f(a)}" y2="${f(b)}">${stops([[0.16, '#fff', 0], [0.215, '#fff', f(glare * 0.9)], [0.3, '#fff', f(glare * 0.55)], [0.325, '#fff', 0], [0.355, '#fff', 0], [0.37, '#fff', f(glare * 0.5)], [0.4, '#fff', 0]])}</linearGradient>`;
  s += `<g clip-path="${url('k')}" pointer-events="none">`;
  if (d.crystal === 'acrylic') s += box('#ffcf7a').replace('/>', ' opacity=".07"/>');
  // a studio softbox upper left, a window bar across it, and the faint return lower right
  s += `<ellipse cx="${f(-a * 0.42)}" cy="${f(-b * 0.55)}" rx="${f(a * 0.95)}" ry="${f(a * 0.46)}" transform="rotate(-38 ${f(-a * 0.42)} ${f(-b * 0.55)})" fill="${url('c')}"/>`;
  s += box(url('c3'));
  s += `<ellipse cx="${f(a * 0.5)}" cy="${f(b * 0.62)}" rx="${f(a * 0.85)}" ry="${f(a * 0.3)}" transform="rotate(-40 ${f(a * 0.5)} ${f(b * 0.62)})" fill="${url('c2')}"/>`;
  s += '</g>';
  if (d.crystalShape !== 'flat') {
    const boxy = d.crystalShape === 'box', arc = shaped ? Math.min(a, b) - 0.9 : a - (boxy ? 0.55 : 0.95);
    if (boxy) s += outline(bShape, a - 0.95, b - 0.95, 'fill="none" stroke="#fff" stroke-opacity=".2" stroke-width=".18"');
    if (!shaped) {
      // tapered crescents: thick where the dome faces the lamp, fading to nothing
      const crescent = (from, to, thick, op) => {
        const [p, q] = at(arc, from), [r, t] = at(arc, to), rr = f(arc), inner = f(arc * (1 + thick / arc));
        return `<path d="M ${p} ${q} A ${rr} ${rr} 0 0 1 ${r} ${t} A ${inner} ${inner} 0 0 0 ${p} ${q} Z" fill="#fff" opacity="${op}"/>`;
      };
      const t = boxy ? 0.8 : 1.15;
      s += crescent(266, 358, t * 2.1, 0.14) + crescent(274, 350, t, 0.34) + crescent(292, 332, t * 0.45, 0.45) + crescent(100, 172, t * 0.9, 0.2) + crescent(118, 150, t * 0.4, 0.3);
    } else {
      s += `<path d="M ${f(-a + 0.8)} ${f(-b * 0.15)} V ${f(-b + 2)} Q ${f(-a + 0.8)} ${f(-b + 0.8)} ${f(-a + 2)} ${f(-b + 0.8)} H ${f(a * 0.2)}" fill="none" stroke="#fff" stroke-width="${boxy ? 0.45 : 0.65}" stroke-linecap="round" opacity=".45"/>`;
    }
    s += outline(bShape, a - 0.18, b - 0.18, `fill="none" stroke="#fff" stroke-opacity="${boxy ? 0.5 : 0.22}" stroke-width="${boxy ? 0.36 : 0.22}"`);
  }
  s += outline(bShape, a + 0.12, b + 0.12, 'fill="none" stroke="#000" stroke-opacity=".55" stroke-width=".22"');

  let anchors = null;
  if (parts) {
    const hit = hitLayer({
      d, x, c, u, vb: crop ? [-27, -31, 27, 31] : [-31, -48, 31, 48], shape, bShape, shaped, A, B, a, b, bA, bB, lug, lw, top, end, endW, rootY, lugGeo,
      cw, flank, reachX, crownDeg, slid, G, topExtra, pusherR, skel, onRing, arc, ringW, marks, pave, jewelled, reach, inner, turned, edge, dateAt,
    });
    s += hit.svg;
    anchors = hit.anchors;
  }
  return { anchors, svg: `<svg viewBox="${crop ? '-27 -31 54 62' : '-31 -48 62 96'}" role="img" aria-label="Watch design" xmlns="http://www.w3.org/2000/svg" text-rendering="geometricPrecision"><defs>${defs}</defs>${s}${fx.top}</svg>` };
}

/** Cross-section: the stack that produces the case thickness. */
export function renderSide(design) {
  const d = normalize(design), x = derive(d), c = x.caliber, u = `x${++serial}`;
  const url = (n) => `url(#${u}${n})`;
  const R = d.caseDiameter / 2, T = x.thickness, M = metalFor(d);
  const at0 = {}; // top edge (y) of each layer, crystal at 0
  let y = T;
  for (const layer of x.stack) { y = f(y - layer.mm); at0[layer.key] = Math.max(0, y); }
  const mm = Object.fromEntries(x.stack.map((l) => [l.key, l.mm]));

  const rowH = 2.05, rows = [...x.stack].reverse();
  const H = Math.max(T, rows.length * rowH);
  const top = (T - H) / 2;
  const lx = R + 12.5;
  let s = `<svg viewBox="${f(-R - 6)} ${f(top - 2)} ${f(2 * R + 37)} ${f(H + 4)}" role="img" aria-label="Cross-section to scale" xmlns="http://www.w3.org/2000/svg"><defs>
  <linearGradient id="${u}m" x1="0" y1="0" x2="0" y2="1">${stops([[0, M.light(0.9)], [0.3, M.base], [0.6, M.dark(0.55)], [0.8, M.light(0.35)], [1, M.dark(0.7)]])}</linearGradient>
  <linearGradient id="${u}b" x1="0" y1="0" x2="0" y2="1">${stops([[0, '#e6cd8e'], [0.5, '#bd9a52'], [1, '#8a6c30']])}</linearGradient>
  <linearGradient id="${u}g" x1="0" y1="0" x2=".3" y2="1">${stops([[0, '#eaf8ff', 0.85], [0.45, '#9ccbe0', 0.38], [1, '#d8f1fb', 0.55]])}</linearGradient>
  <pattern id="${u}h" width=".8" height=".8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M 0 0 V .8" stroke="#000" stroke-width=".16" opacity=".38"/></pattern>
  </defs>`;
  const part = (dPath, fill, extra = '') => `<path d="${dPath}" fill="${fill}" stroke="#f4ead3" stroke-opacity=".55" stroke-width=".09" stroke-linejoin="round" ${extra}/>`;
  const rect = (x0, y0, w, h, fill, rx = 0, extra = '') => `<rect x="${f(x0)}" y="${f(y0)}" width="${f(Math.max(w, 0.1))}" height="${f(Math.max(h, 0.1))}" rx="${rx}" fill="${fill}" ${extra}/>`;

  const open = x.dialD / 2, seat = Math.min(open + 0.45, R - 0.9);
  const inside = R - x.wall;
  const backTop = at0.back, bezelBottom = f(at0.bezel + mm.bezel);

  // crown and stem
  const cy = f(at0.movement + c.height * 0.45), cw = Math.min(d.crown === 'screw-down' ? 4 : 3.4, T * 0.55);
  s += rect(c.movementD / 2 - 0.5, cy - 0.35, R - c.movementD / 2 + 1.4, 0.7, '#9a9ca3');
  const crownPaint = `fill="${url('m')}" stroke="${M.dark(0.9)}" stroke-width=".12"`;
  const x0 = R + 0.5, h = cw / 2;
  if (d.crownStyle === 'onion') s += `<path d="M ${f(x0)} ${f(cy - h * 0.55)} C ${f(x0 + 0.2)} ${f(cy - h * 1.3)} ${f(x0 + 2.2)} ${f(cy - h * 1.3)} ${f(x0 + 2.8)} ${f(cy - h * 0.35)} Q ${f(x0 + 3.3)} ${cy} ${f(x0 + 2.8)} ${f(cy + h * 0.35)} C ${f(x0 + 2.2)} ${f(cy + h * 1.3)} ${f(x0 + 0.2)} ${f(cy + h * 1.3)} ${f(x0)} ${f(cy + h * 0.55)} Z" ${crownPaint}/>`;
  else if (d.crownStyle === 'conical') s += `<path d="M ${f(x0)} ${f(cy - h * 0.6)} L ${f(x0 + 2.8)} ${f(cy - h * 1.1)} V ${f(cy + h * 1.1)} L ${f(x0)} ${f(cy + h * 0.6)} Z" ${crownPaint}/>`;
  else s += rect(x0, cy - h, d.crownStyle === 'cabochon' ? 2.1 : 2.8, cw, url('m'), 0.6, `stroke="${M.dark(0.9)}" stroke-width=".12"`);
  if (d.crownStyle === 'cabochon') s += `<path d="M ${f(x0 + 2.1)} ${f(cy - h * 0.6)} q 2 ${f(h * 0.6)} 0 ${f(h * 1.2)} Z" fill="${d.gem === 'none' ? '#2446a8' : GEMS[d.gem].color}" stroke="#fff" stroke-width=".07"/>`;
  else for (let i = 1; i < 6; i++) s += `<path d="M ${f(x0 + 0.3)} ${f(cy - h + (cw * i) / 6)} h 2" stroke="${M.dark(0.8)}" stroke-width=".12"/>`;
  if (d.crownPosition !== '3') s += `<text x="${f(x0 + 1.4)}" y="${f(cy + h + 1.7)}" fill="#c8a96a" font-size="1.3" font-family="${SANS}" text-anchor="middle">at ${d.crownPosition}</text>`;

  // case middle: walls from under the crystal to the back
  for (const sx of [-1, 1]) {
    const o = R * sx, i = inside * sx;
    const wallPath = `M ${f(i)} ${bezelBottom} H ${f(o - 0.5 * sx)} Q ${f(o)} ${bezelBottom} ${f(o)} ${f(bezelBottom + 0.7)} V ${f(backTop - 0.6)} L ${f(o - 0.9 * sx)} ${f(backTop + 0.3)} H ${f(i)} Z`;
    s += part(wallPath, url('m')) + part(wallPath, url('h'));
    if (d.engravingMotif !== 'none' && d.engravingOn.startsWith('case')) for (let k = 0; k < 4; k++) s += `<circle cx="${f(o - 0.55 * sx)}" cy="${f(bezelBottom + 0.9 + k * Math.max(0.3, (backTop - bezelBottom - 2) / 3))}" r=".28" fill="none" stroke="${M.dark(1)}" stroke-width=".12"/>`;
  }

  // caseback
  const backH = mm.back, br = R - 0.5, win = c.movementD * 0.36;
  const backRing = (sx) => `M ${f(br * sx)} ${backTop} V ${f(T - backH * 0.55)} Q ${f((br - 1.2) * sx)} ${T} ${f((br - 2.6) * sx)} ${T} H ${f((d.caseback === 'display' ? win : 0) * sx)} V ${backTop} Z`;
  if (d.caseback === 'display') {
    for (const sx of [-1, 1]) s += part(backRing(sx), url('m')) + part(backRing(sx), url('h'));
    s += rect(-win, backTop + backH * 0.2, win * 2, backH * 0.8, url('g'), 0.2, 'stroke="#dff4ff" stroke-width=".08"');
  } else {
    const solid = `M ${f(-br)} ${backTop} H ${f(br)} V ${f(T - backH * 0.55)} Q ${f(br - 1.2)} ${T} ${f(br - 2.6)} ${T} H ${f(-br + 2.6)} Q ${f(-br + 1.2)} ${T} ${f(-br)} ${f(T - backH * 0.55)} Z`;
    s += part(solid, url('m')) + part(solid, url('h'));
  }

  // movement: plates, bridges, jewels
  const mw = c.movementD, my = at0.movement;
  s += rect(-mw / 2, my, mw, c.height, '#2a241a');
  s += rect(-mw / 2, my, mw, c.height * 0.36, url('b'), 0.15, 'stroke="#f4ead3" stroke-opacity=".5" stroke-width=".08"');
  s += rect(-mw / 2 + 0.6, my + c.height * 0.44, mw * 0.38, c.height * 0.3, url('b'), 0.2);
  s += rect(mw * 0.08, my + c.height * 0.44, mw * 0.36, c.height * 0.3, url('b'), 0.2);
  for (const px of [-0.3, -0.12, 0.18, 0.34]) s += `<circle cx="${f(mw * px)}" cy="${f(my + c.height * 0.59)}" r="${f(Math.min(0.45, c.height * 0.11))}" fill="#c4294c" stroke="#f0d596" stroke-width=".14"/>`;
  if (c.type === 'automatic') s += part(`M ${f(-mw * 0.46)} ${f(my + c.height * 0.8)} H ${f(mw * 0.44)} Q ${f(mw * 0.38)} ${f(my + c.height)} ${f(mw * 0.22)} ${f(my + c.height)} H ${f(-mw * 0.4)} Z`, url('b'));
  else if (c.type === 'quartz') s += rect(-mw * 0.3, my + c.height * 0.42, mw * 0.3, c.height * 0.52, '#b9bcc4', 0.3);
  else s += rect(-mw * 0.44, my + c.height * 0.8, mw * 0.88, c.height * 0.18, url('b'), 0.15);

  // dial: an openworked movement keeps only a chapter ring; a multi-level dial steps down
  const dialFill = STONE_ART[d.dialArt] ?? d.dialColor;
  const slab = (x0, y0, w, h, fill) => rect(x0, y0, w, h, fill, 0, 'stroke="#f4ead3" stroke-width=".1"');
  if (d.dialFinish === 'skeleton') {
    if (d.chapterRing !== 'none') for (const sx of [-1, 1]) s += slab(sx < 0 ? -open - 0.3 : open * 0.7, at0.dial, open * 0.3 + 0.3, mm.dial, CHAPTER[d.chapterColor]);
    for (const px of [-0.55, -0.2, 0.15, 0.5]) s += rect(open * px, at0.dial + mm.dial * 0.3, open * 0.12, mm.dial * 0.7, BRIDGE[d.bridgeColor]);
  } else if (d.dialLayout === 'layered') {
    s += slab(-open - 0.3, at0.dial + mm.dial * 0.5, 2 * open + 0.6, mm.dial * 0.5, dialFill);
    for (const sx of [-1, 1]) s += slab(sx < 0 ? -open - 0.3 : open * 0.66, at0.dial, open * 0.34 + 0.3, mm.dial * 0.5, dialFill);
  } else s += slab(-open - 0.3, at0.dial, 2 * open + 0.6, mm.dial, dialFill);

  // hands on their stacked pinion
  const hy = at0.hands, hh = mm.hands;
  s += rect(-0.45, hy + hh * 0.25, 0.9, hh * 0.75, '#c9ccd2');
  const blade = d.handColor === 'black' ? '#55565e' : HANDS[d.handColor];
  [[0.82, 0.55], [0.55, 0.34], [0.86, 0.14]].forEach(([len, k], i) => {
    if (i === 1 && c.complications.includes('smallseconds')) return;
    const yy = f(hy + hh * k + (i === 2 ? 0.05 : 0));
    s += `<path d="M ${i === 2 ? -2.6 : -1.4} ${yy} H ${f(open * len)}" stroke="${blade}" stroke-width="${i === 2 ? 0.12 : 0.24}" stroke-linecap="round"/>`;
  });
  s += `<circle cy="${f(hy + hh * 0.2)}" r=".36" fill="#e8eaee"/>`;

  // rehaut and bezel ring
  for (const sx of [-1, 1]) {
    s += part(`M ${f(inside * sx)} ${bezelBottom} L ${f(open * sx)} ${bezelBottom} L ${f(inside * sx)} ${at0.dial} Z`, M.dark(0.35));
    const bo = (R - 0.45) * sx, bi = seat * sx;
    const ring = `M ${f(bi)} ${at0.bezel} H ${f(bo - 0.45 * sx)} L ${f(bo)} ${f(at0.bezel + Math.min(0.4, mm.bezel * 0.6))} V ${bezelBottom} H ${f(bi)} Z`;
    if (d.bezel === 'stepped') {
      const h = mm.bezel, w = (R - 0.45 - seat) / 3;
      s += part(`M ${f(bi)} ${at0.bezel} H ${f(bi + w * sx)} V ${f(at0.bezel + h * 0.25)} H ${f(bi + 2 * w * sx)} V ${f(at0.bezel + h * 0.5)} H ${f(bo)} V ${bezelBottom} H ${f(bi)} Z`, url('m'));
    } else s += part(ring, url('m'));
    if (d.bezel === 'coin') for (let k = 1; k < 4; k++) s += `<path d="M ${f(bo - 0.7 * sx)} ${f(at0.bezel + (mm.bezel * k) / 4)} H ${f(bo)}" stroke="${M.dark(0.9)}" stroke-width=".08"/>`;
    if (d.engravingMotif !== 'none' && d.engravingOn.includes('bezel')) s += `<path d="M ${f(bi + 0.5 * sx)} ${f(at0.bezel + 0.04)} H ${f(bo - 0.6 * sx)}" stroke="${M.dark(1)}" stroke-width=".16" stroke-dasharray=".22 .2"/>`;
    // gaskets
    s += `<circle cx="${f((seat - 0.05) * sx)}" cy="${f(bezelBottom - 0.05)}" r=".24" fill="#111" stroke="#777" stroke-width=".06"/><circle cx="${f((inside + 0.35) * sx)}" cy="${f(backTop)}" r=".28" fill="#111" stroke="#777" stroke-width=".06"/>`;
    if (x.gemCount) s += `<path d="M ${f(((R - 0.45 + seat) / 2 - 0.55) * sx)} ${at0.bezel} l ${f(0.55 * sx)} -.55 l ${f(0.55 * sx)} .55 Z" fill="${GEMS[d.gem].color}" stroke="#fff" stroke-width=".07"/>`;
  }

  // crystal, shaped as specified; its apex is the top of the watch
  const cb = bezelBottom, co = seat;
  const crystal = d.crystalShape === 'domed'
    ? `M ${f(-co)} ${cb} V ${f(Math.min(0.6, cb))} Q 0 ${f(-Math.min(0.6, cb))} ${f(co)} ${f(Math.min(0.6, cb))} V ${cb} Z`
    : d.crystalShape === 'box'
      ? `M ${f(-co)} ${cb} V .9 Q ${f(-co)} 0 ${f(-co + 1.1)} 0 H ${f(co - 1.1)} Q ${f(co)} 0 ${f(co)} .9 V ${cb} H ${f(co - 0.9)} V ${f(Math.min(1.5, cb * 0.7))} H ${f(-co + 0.9)} V ${cb} Z`
      : `M ${f(-co)} ${cb} V .2 Q ${f(-co)} 0 ${f(-co + 0.2)} 0 H ${f(co - 0.2)} Q ${f(co)} 0 ${f(co)} .2 V ${cb} Z`;
  s += `<path d="${crystal}" fill="${url('g')}" stroke="#dff4ff" stroke-width=".12"/><path d="M ${f(-co * 0.7)} ${f(Math.min(0.9, cb * 0.6))} Q ${f(-co * 0.35)} .35 ${f(co * 0.1)} .4" fill="none" stroke="#fff" stroke-width=".2" stroke-linecap="round" opacity=".8"/>`;

  // overall thickness
  s += `<g stroke="#c8a96a" stroke-width=".13" fill="none"><path d="M ${f(-R - 2.4)} 0 V ${T} M ${f(-R - 3.2)} 0 H ${f(-R - 1.2)} M ${f(-R - 3.2)} ${T} H ${f(-R - 1.2)} M ${f(-R - 2.95)} .9 L ${f(-R - 2.4)} 0 L ${f(-R - 1.85)} .9 M ${f(-R - 2.95)} ${f(T - 0.9)} L ${f(-R - 2.4)} ${T} L ${f(-R - 1.85)} ${f(T - 0.9)}"/></g>`;
  s += `<text x="${f(-R - 3.9)}" y="${f(T / 2)}" transform="rotate(-90 ${f(-R - 3.9)} ${f(T / 2)})" fill="#c8a96a" font-size="2" font-family="${SANS}" text-anchor="middle">${T} mm</text>`;

  // labelled leaders, one per layer of the stack
  const anchor = { crystal: [co * 0.82, 0.55], bezel: [(R - 0.45 + seat) / 2, at0.bezel + mm.bezel / 2], hands: [open * 0.7, hy + hh * 0.55], dial: [open - 0.4, at0.dial + mm.dial / 2], movement: [mw / 2 - 0.7, my + c.height * 0.2], back: [br - 2.4, backTop + backH / 2] };
  rows.forEach((layer, i) => {
    const ly = f(top + (H - rows.length * rowH) / 2 + rowH * (i + 0.5));
    const [px, py] = anchor[layer.key];
    s += `<path d="M ${f(px)} ${f(py)} L ${f(R + 6)} ${ly} H ${f(lx - 0.6)}" fill="none" stroke="#c8a96a" stroke-width=".09" opacity=".75"/><circle cx="${f(px)}" cy="${f(py)}" r=".22" fill="#c8a96a"/>`;
    s += `<text x="${f(lx)}" y="${ly}" fill="#d9d2c2" font-size="1.65" letter-spacing=".06" font-family="${SANS}" dominant-baseline="central">${layer.label} <tspan fill="#c8a96a">${layer.mm}</tspan></text>`;
  });
  return `${s}</svg>`;
}
