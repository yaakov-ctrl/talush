// SVG renderers. 1 unit = 1 mm, so proportions are true. Only normalized catalog values reach the markup.
// Light comes from the upper left. No filters and no external assets: depth is built from
// gradients, small patterns and facets, so a page of a dozen watches stays quick.
import { CASE_MATERIALS, GEMS } from './catalog.js';
import { derive, normalize } from './engine.js';

let serial = 0; // gradient ids must be unique across many watches on one page
const f = (n) => Math.round(n * 100) / 100;
const rad = (deg) => (deg * Math.PI) / 180;
const rgb = (hex) => { const n = parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const mix = (from, to, t) => {
  const a = rgb(from), b = rgb(to), k = Math.min(1, Math.max(0, t));
  return `#${a.map((v, i) => Math.round(v + (b[i] - v) * k).toString(16).padStart(2, '0')).join('')}`;
};
const shade = (hex, amt) => mix(hex, amt > 0 ? '#ffffff' : '#000000', Math.abs(amt));
const luma = (hex) => { const [r, g, b] = rgb(hex); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; };
/** Small repeatable random source, so a design always draws the same way. */
const noise = (seed) => () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const at = (r, deg) => [f(r * Math.sin(rad(deg))), f(-r * Math.cos(rad(deg)))];
const stops = (list) => list.map(([o, col, op]) => `<stop offset="${o}" stop-color="${col}"${op == null ? '' : ` stop-opacity="${op}"`}/>`).join('');

const HANDS = { silver: '#dfe2e8', gold: '#d9b565', black: '#1d1d22', blued: '#27479c', white: '#f4f2ea' };
const BEZEL_INK = { black: '#0e0f12', blue: '#13306a', green: '#0f4330' };
const LUME = { none: null, c3: '#dcecc0', bgw9: '#d5f0f4' };
const SANS = 'Jost, Futura, sans-serif';
const SERIF = "'Cormorant Garamond', Garamond, serif";

const caseColor = (d) => (d.coating === 'dlc-black' ? '#2c2d32' : d.coating === 'pvd-gold' ? '#d2ad58' : CASE_MATERIALS[d.caseMaterial].color);

/** How a metal answers the light: `hi`/`lo` are reflection tones at strength 0..1. */
function metalFor(d) {
  const base = caseColor(d);
  const warm = rgb(base)[0] - rgb(base)[2] > 40, dim = luma(base) < 0.3;
  const hiTo = warm ? '#fff6da' : dim ? '#c9ced8' : '#ffffff';
  const loTo = warm ? '#2a1804' : '#07080b';
  const [hi, lo] = { polished: [0.9, 0.7], mixed: [0.78, 0.55], brushed: [0.52, 0.36], beadblast: [0.2, 0.18] }[d.caseFinish];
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
  const points = shape === 'tonneau'
    ? [
      ...curve([-0.78, -0.965], [-0.26, -1.012], [0.26, -1.012], [0.78, -0.965]),
      ...curve([0.78, -0.965], [1.08, -0.5], [1.08, 0.5], [0.78, 0.965]),
      ...curve([0.78, 0.965], [0.26, 1.012], [-0.26, 1.012], [-0.78, 0.965]),
      ...curve([-0.78, 0.965], [-1.08, 0.5], [-1.08, -0.5], [-0.78, -0.965]),
    ]
    : [[-a, -b], [a, -b], [a, b], [-a, b]];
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

export function renderTop(design, { crop = false } = {}) {
  const d = normalize(design), x = derive(d), c = x.caliber, u = `w${++serial}`;
  const url = (n) => `url(#${u}${n})`;
  const M = metalFor(d), metal = M.base, shape = d.caseShape, shaped = Boolean(x.shape.shapedDial);
  const A = d.caseDiameter / 2, B = x.caseLength / 2;
  const a = x.dialD / 2, b = shaped ? a + (B - A) : a;
  const bShape = shaped ? shape : 'round';
  // distance from centre to the dial edge along a clock angle
  const edge = (deg) => (shaped ? Math.min(a / Math.abs(Math.sin(rad(deg)) || 1e-9), b / Math.abs(Math.cos(rad(deg)) || 1e-9)) : a);
  const mop = d.dialFinish === 'mop', meteorite = d.dialFinish === 'meteorite';
  const dialBase = mop ? mix(d.dialColor, '#f4f1ee', 0.3) : d.dialColor;
  const dark = luma(dialBase) <= 0.55;
  const ink = dark ? '#eeeade' : '#1b1b20';
  const lume = LUME[d.lume];
  const lug = x.lugToLug / 2, lw = d.lugWidth / 2;
  const tone = HANDS[d.handColor];
  const gilt = d.handColor === 'gold';
  const applied = gilt ? '#d8b566' : d.handColor === 'blued' && !dark ? '#3a5294' : d.handColor === 'black' && !dark ? '#2a2a30' : '#d5d8de';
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
  const texture = carbon ? url('cf') : matte ? url('gn') : brushed ? url('br') : null;

  // ---------- strap ----------
  const bracelet = d.strap === 'bracelet', mesh = d.strap === 'milanese';
  const leather = ['calf', 'alligator', 'cordovan'].includes(d.strap);
  const end = 49, top = Math.max(B - 5.5, 6), endW = lw * (d.strap === 'nato' ? 1 : d.strap === 'rubber' ? 0.9 : 0.84);
  const widthAt = (y) => (y <= lug ? lw : lw - ((lw - endW) * (y - lug)) / Math.max(end - lug, 1));
  const strapPath = (inset = 0) => `M ${f(-lw + inset)} ${f(top)} L ${f(lw - inset)} ${f(top)} L ${f(lw - inset)} ${f(lug)} C ${f(lw - inset)} ${f(lug + 6)} ${f(endW - inset)} ${f(end - 8)} ${f(endW - inset)} ${end} L ${f(-endW + inset)} ${end} C ${f(-endW + inset)} ${f(end - 8)} ${f(-lw + inset)} ${f(lug + 6)} ${f(-lw + inset)} ${f(lug)} Z`;

  if (!bracelet) {
    // cross-wise padding: rounded, lit from the left
    const gloss = { cordovan: 0.3, calf: 0.14, alligator: 0.17, rubber: 0.1, nato: 0.08, milanese: 0 }[d.strap];
    defs += mesh
      ? `<linearGradient id="${u}s" x1="0" y1="0" x2="1" y2="0">${stops([[0, '#000', 0.65], [0.14, '#fff', 0.28], [0.34, '#fff', 0.02], [0.52, '#fff', 0.34], [0.72, '#000', 0.1], [1, '#000', 0.68]])}</linearGradient>`
      : `<linearGradient id="${u}s" x1="0" y1="0" x2="1" y2="0">${stops([[0, '#000', 0.62], [0.1, '#000', 0.15], [0.3, '#fff', gloss], [0.5, '#fff', 0.02], [0.82, '#000', 0.22], [1, '#000', 0.66]])}</linearGradient>`;
  }
  if (mesh) defs += `<pattern id="${u}w" width="1.1" height=".9" patternUnits="userSpaceOnUse"><rect width="1.1" height=".9" fill="${M.dark(0.55)}"/><path d="M 0 .66 Q .275 -.06 .55 .24 T 1.1 .66" fill="none" stroke="${metal}" stroke-width=".34"/><path d="M .12 .42 Q .3 .08 .5 .18" fill="none" stroke="${M.light(1)}" stroke-width=".13"/><path d="M .55 .9 Q .8 .55 1.1 .9 M 0 .9 Q .2 .7 .3 .9" fill="none" stroke="${M.light(0.4)}" stroke-width=".18"/></pattern>`;
  if (d.strap === 'nato') defs += `<pattern id="${u}w" width=".9" height=".9" patternUnits="userSpaceOnUse"><path d="M 0 .22 H .45 M .45 .67 H .9" stroke="#fff" stroke-width=".3" opacity=".13"/><path d="M .22 .45 V .9 M .67 0 V .45" stroke="#000" stroke-width=".3" opacity=".3"/></pattern>`;
  if (d.strap === 'calf') {
    let grain = '';
    for (let i = 0; i < 60; i++) { const px = rnd() * 5, py = rnd() * 5; grain += `<circle cx="${f(px)}" cy="${f(py)}" r="${f(0.09 + rnd() * 0.16)}" fill="#000" opacity=".2"/><circle cx="${f(px - 0.09)}" cy="${f(py - 0.11)}" r=".09" fill="#fff" opacity=".13"/>`; }
    defs += `<pattern id="${u}w" width="5" height="5" patternUnits="userSpaceOnUse">${grain}</pattern>`;
  }
  defs += `<linearGradient id="${u}f" gradientUnits="userSpaceOnUse" x1="0" y1="${f(lug)}" x2="0" y2="${end}">${stops([[0, '#000', 0], [0.45, '#000', 0.04], [1, '#000', 0.62]])}</linearGradient>
  <linearGradient id="${u}n" gradientUnits="userSpaceOnUse" x1="0" y1="${f(B - 1)}" x2="0" y2="${f(lug + 1.6)}">${stops([[0, '#000', 0.55], [1, '#000', 0]])}</linearGradient>`;

  /** One half of the strap, drawn downwards; the other half is its mirror image. */
  const half = (lower) => {
    let s = '';
    if (bracelet) {
      // centre links polished, outer links satin
      const linkH = 3.7;
      s += `<path d="${strapPath(0.15)}" fill="${M.dark(0.85)}"/>`;
      for (let y = lug + 0.4; y < end; y += linkH) {
        const w = widthAt(y + linkH / 2), mid = w * 0.4;
        for (const sx of [-1, 1]) s += `<rect x="${f(sx < 0 ? -w : mid + 0.14)}" y="${f(y)}" width="${f(w - mid - 0.14)}" height="${linkH - 0.28}" rx=".55" fill="${url('h')}"/>${texture ? `<rect x="${f(sx < 0 ? -w : mid + 0.14)}" y="${f(y)}" width="${f(w - mid - 0.14)}" height="${linkH - 0.28}" rx=".55" fill="${texture}"/>` : ''}`;
        s += `<rect x="${f(-mid)}" y="${f(y + linkH * 0.42)}" width="${f(mid * 2)}" height="${linkH - 0.24}" rx="1" fill="${url(matte ? 'h' : 'v')}" stroke="${M.dark(1)}" stroke-width=".16"/>`;
      }
      // solid end link, fitted to the case
      s += `<path d="M ${f(-lw)} ${f(top)} H ${f(lw)} V ${f(lug + 0.6)} Q ${f(lw * 0.55)} ${f(lug + 0.1)} ${f(lw * 0.4)} ${f(lug + 1.4)} H ${f(-lw * 0.4)} Q ${f(-lw * 0.55)} ${f(lug + 0.1)} ${f(-lw)} ${f(lug + 0.6)} Z" fill="${url('h')}" stroke="${M.dark(0.9)}" stroke-width=".18"/>`;
      s += `<path d="M ${f(-lw * 0.4)} ${f(top)} V ${f(lug + 1.2)} M ${f(lw * 0.4)} ${f(top)} V ${f(lug + 1.2)}" stroke="${M.dark(0.8)}" stroke-width=".2"/>`;
      s += `<path d="M ${f(-lw * 0.36)} ${f(top)} V ${f(lug + 1)}" stroke="${M.light(1)}" stroke-width=".22" opacity=".7"/>`;
    } else if (mesh) {
      s += `<path d="${strapPath()}" fill="${url('w')}"/><path d="${strapPath()}" fill="${url('s')}"/>`;
      s += `<path d="${strapPath(0.3)}" fill="none" stroke="${M.light(0.5)}" stroke-width=".35" opacity=".6"/>`;
      s += `<rect x="${f(-lw - 0.1)}" y="${f(top)}" width="${f(lw * 2 + 0.2)}" height="${f(lug - top + 1)}" rx=".6" fill="${url('h')}"/>`;
    } else {
      s += `<path d="${strapPath()}" fill="${sc}"/>`;
      if (d.strap === 'calf' || d.strap === 'nato') s += `<path d="${strapPath()}" fill="${url('w')}"/>`;
      if (d.strap === 'alligator') {
        // rounded, irregular scales: broad down the centre, small and tight toward the edges
        const r = noise(lower ? 4243 : 1117);
        const scaleAt = (x0, x1, y0, h) => {
          const j = () => (r() - 0.5) * Math.min(h, x1 - x0) * 0.3;
          const c4 = [[x0 + j(), y0 + j()], [x1 + j(), y0 + j()], [x1 + j(), y0 + h + j()], [x0 + j(), y0 + h + j()]];
          const midpoint = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
          let dPath = `M ${midpoint(c4[3], c4[0]).map(f)}`;
          for (let k = 0; k < 4; k++) dPath += ` Q ${c4[k].map(f)} ${midpoint(c4[k], c4[(k + 1) % 4]).map(f)}`;
          return `<path d="${dPath} Z" fill="#fff" fill-opacity="${f(0.03 + r() * 0.08)}" stroke="#000" stroke-opacity=".42" stroke-width=".26"/>`;
        };
        let y = top + 0.3;
        while (y < end) {
          const h = 2.2 + r() * 2, w = widthAt(y + h / 2), split = (r() - 0.5) * w * 0.7;
          s += scaleAt(-w * 0.66, split, y + r() * 0.4, h) + scaleAt(split, w * 0.66, y + r() * 0.9, h);
          for (let k = 0; k < h; k += 1.3) s += scaleAt(-w * 0.98, -w * 0.66, y + k, 1.3) + scaleAt(w * 0.66, w * 0.98, y + k + 0.5, 1.3);
          y += h + 0.1;
        }
      }
      if (d.strap === 'nato') {
        // second layer of the pass-through strap and its stripe
        s += `<path d="M ${f(-lw * 0.34)} ${f(top)} V ${end} M ${f(lw * 0.34)} ${f(top)} V ${end}" stroke="#000" stroke-width=".2" opacity=".4"/><rect x="${f(-lw * 0.18)}" y="${f(top)}" width="${f(lw * 0.36)}" height="${f(end - top)}" fill="${luma(sc) > 0.45 ? '#000' : '#fff'}" opacity=".13"/>`;
      }
      s += `<path d="${strapPath()}" fill="${url('s')}"/>`;
      if (d.strap === 'rubber') {
        const w = lw * 0.55;
        s += `<path d="M ${f(-w)} ${f(lug + 2)} C ${f(-w)} ${f(lug + 9)} ${f(-w * 0.65)} ${end - 6} ${f(-w * 0.65)} ${end} H ${f(w * 0.65)} C ${f(w * 0.65)} ${end - 6} ${f(w)} ${f(lug + 9)} ${f(w)} ${f(lug + 2)} Z" fill="#000" opacity=".16" stroke="#fff" stroke-opacity=".16" stroke-width=".22"/>`;
        for (let y = lug + 4; y < lug + 15 && y < end - 2; y += 2.5) s += `<rect x="${f(-w * 0.72)}" y="${f(y)}" width="${f(w * 1.44)}" height="1.1" rx=".55" fill="#000" opacity=".48"/><path d="M ${f(-w * 0.62)} ${f(y + 1.22)} h ${f(w * 1.24)}" stroke="#fff" stroke-width=".18" opacity=".2"/>`;
      } else {
        // turned edge, then saddle stitching
        s += `<path d="${strapPath(0.28)}" fill="none" stroke="#000" stroke-width=".4" opacity=".5"/><path d="${strapPath(0.6)}" fill="none" stroke="#fff" stroke-width=".12" opacity=".14"/>`;
        const thread = d.strap === 'nato' ? shade(sc, -0.28) : mix(sc, '#f1e6cf', d.strap === 'calf' ? 0.55 : 0.32);
        const seam = strapPath(d.strap === 'nato' ? 0.75 : 1.25);
        s += `<path d="${seam}" transform="translate(.12 .16)" fill="none" stroke="#000" stroke-width=".32" opacity=".45" stroke-dasharray="1.25 .65"/><path d="${seam}" fill="none" stroke="${thread}" stroke-width=".3" stroke-linecap="round" stroke-dasharray="1.15 .75"/>`;
      }
      if (leather) s += `<path d="M ${f(-lw + 0.4)} ${f(lug - 1.6)} Q 0 ${f(lug - 1)} ${f(lw - 0.4)} ${f(lug - 1.6)}" fill="none" stroke="#000" stroke-width=".7" opacity=".28"/>`;
    }
    // strap curves away from the light, and dives under the case
    s += `<path d="${strapPath()}" fill="${url('f')}"/><path d="${strapPath()}" fill="${url('n')}"/>`;
    return s;
  };

  let s = `<g>${half(true)}</g><g transform="scale(1 -1)">${half(false)}</g>`;

  // ---------- soft shadow the head casts on the strap ----------
  for (const [grow, op] of [[1.5, 0.08], [0.9, 0.12], [0.4, 0.18]]) s += `<g transform="translate(${f(grow * 0.4)} ${f(grow * 0.55)})">${outline(shape, A + grow * 0.5, B + grow * 0.5, `fill="#000" opacity="${op}"`)}</g>`;

  // ---------- lugs ----------
  const tipOut = lw + Math.max(2, Math.min(2.9, A * 0.13));
  const lugPath = () => {
    let xr, yr, cx, cy;
    if (shape === 'round') {
      yr = Math.min(A * 0.52, Math.sqrt(Math.max(A * A - (tipOut + 1.4) ** 2, (A * 0.25) ** 2)));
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
    return {
      body: `M ${f(inner)} ${f(Math.min(yr, B * 0.5))} L ${f(xr)} ${f(yr)} C ${f(cx)} ${f(cy)} ${f(out + 0.9)} ${f(lug - 3.8)} ${f(out)} ${f(lug - 1)} Q ${f(out - 0.15)} ${f(lug + 0.1)} ${f((inner + out) / 2)} ${f(lug)} Q ${f(inner)} ${f(lug - 0.1)} ${f(inner)} ${f(lug - 1)} Z`,
      bevel: `M ${f(xr - 0.5)} ${f(yr + 0.1)} C ${f(cx - 0.55)} ${f(cy)} ${f(out + 0.3)} ${f(lug - 3.9)} ${f(out - 0.55)} ${f(lug - 1.1)}`,
    };
  };
  const lp = lugPath();
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    // one light for all four: the two on the lamp side are brighter
    const lit = (sx < 0 ? 0.5 : -0.3) + (sy < 0 ? 0.3 : -0.3);
    s += `<g transform="scale(${sx} ${sy})"><path d="${lp.body}" fill="${url('m')}" stroke="${M.dark(0.9)}" stroke-width=".2" stroke-linejoin="round"/>`;
    if (texture) s += `<path d="${lp.body}" fill="${texture}"/>`;
    s += `<path d="${lp.body}" fill="${lit > 0 ? '#fff' : '#000'}" opacity="${f(Math.abs(lit) * 0.3)}"/>`;
    s += `<path d="${lp.bevel}" fill="none" stroke="${M.tone(matte ? lit * 0.5 : lit > 0 ? 1 : 0.35)}" stroke-width="${M.finish === 'polished' ? 0.55 : 0.42}" stroke-linecap="round" opacity=".92"/>`;
    s += `<path d="M ${f(lw + 0.28)} ${f(B * 0.8)} V ${f(lug - 0.9)}" stroke="${M.dark(0.85)}" stroke-width=".25"/></g>`;
  }

  // ---------- crown and pushers ----------
  const cw = d.crown === 'screw-down' ? Math.max(5.2, A * 0.3) : Math.max(4.4, A * 0.26);
  const flank = shape === 'tonneau' ? A * 0.99 : A;
  const knurl = (x0, len, w) => {
    let g = `<path d="M ${f(x0)} ${f(-w / 2 + 0.25)} Q ${f(x0 + 0.25)} ${f(-w / 2)} ${f(x0 + 0.6)} ${f(-w / 2)} H ${f(x0 + len - 0.6)} Q ${f(x0 + len)} ${f(-w / 2)} ${f(x0 + len)} ${f(-w / 2 + 0.9)} V ${f(w / 2 - 0.9)} Q ${f(x0 + len)} ${f(w / 2)} ${f(x0 + len - 0.6)} ${f(w / 2)} H ${f(x0 + 0.6)} Q ${f(x0 + 0.25)} ${f(w / 2)} ${f(x0)} ${f(w / 2 - 0.25)} Z" fill="${url('h')}" stroke="${M.dark(0.9)}" stroke-width=".18"/>`;
    for (let i = 1; i < 9; i++) {
      const y = (-Math.cos((Math.PI * i) / 9) * w) / 2 * 0.98;
      g += `<path d="M ${f(x0 + 0.2)} ${f(y)} h ${f(len - 0.55)}" stroke="${M.dark(0.85)}" stroke-width=".22"/><path d="M ${f(x0 + 0.2)} ${f(y + 0.22)} h ${f(len - 0.55)}" stroke="${M.light(0.8)}" stroke-width=".12"/>`;
    }
    return g;
  };
  s += `<rect x="${f(flank - 0.6)}" y="${f(-cw * 0.3)}" width="1.5" height="${f(cw * 0.6)}" fill="${url('h')}" stroke="${M.dark(0.85)}" stroke-width=".15"/>`;
  s += knurl(flank + (d.crown === 'screw-down' ? 0.5 : 0.8), d.crown === 'screw-down' ? 2.9 : 2.5, cw);
  if (c.complications.includes('chrono')) for (const deg of [60, 120]) {
    s += `<g transform="rotate(${deg - 90})"><rect x="${f(flank - 0.8)}" y="-.95" width="2.4" height="1.9" fill="${url('h')}" stroke="${M.dark(0.85)}" stroke-width=".15"/><rect x="${f(flank + 1.5)}" y="-1.75" width="1.7" height="3.5" rx=".7" fill="${url('h')}" stroke="${M.dark(0.9)}" stroke-width=".18"/><path d="M ${f(flank + 1.9)} -1.35 v 2.7" stroke="${M.light(1)}" stroke-width=".25" opacity=".7"/></g>`;
  }

  // ---------- case middle ----------
  s += outline(shape, A, B, `fill="${url('m')}"`);
  if (texture) s += outline(shape, A, B, `fill="${texture}"`);
  s += outline(shape, A - 0.1, B - 0.1, `fill="none" stroke="${M.dark(0.95)}" stroke-width=".24"`);
  // polished chamfer
  s += outline(shape, A - 0.5, B - 0.5, `fill="none" stroke="${url('e')}" stroke-width="${matte ? 0.25 : 0.55}" opacity="${matte ? 0.6 : 1}"`);
  s += outline(shape, A - 0.9, B - 0.9, `fill="none" stroke="${M.dark(0.55)}" stroke-width=".12" opacity=".8"`);

  // ---------- bezel ----------
  const bA = Math.min(a + x.bezelWidth, A - 0.4), bB = shaped ? Math.min(b + x.bezelWidth, B - 0.4) : bA, mid = (bA + a) / 2;
  s += `<g transform="translate(.18 .28)">${outline(bShape, bA + 0.15, bB + 0.15, 'fill="#000" opacity=".4"')}</g>`;
  s += outline(bShape, bA, bB, `fill="${url('r')}"`);
  const inserted = BEZEL_INK[d.bezelColor] && ['dive', 'gmt', 'tachymeter'].includes(d.bezel);
  if (!shaped) {
    if (matte) s += sweep(a + 0.2, bA, (t) => `fill="${M.tone(glint(t) * 0.7)}"`, 72);
    else s += sweep(a + 0.2, bA, (t) => `fill="${M.tone(glint(t))}"`, 120);
    if (texture && (matte || carbon)) s += `<circle r="${f((bA + a + 0.2) / 2)}" fill="none" stroke="${texture}" stroke-width="${f(bA - a - 0.2)}"/>`;
    // inner step bevel
    s += sweep(a + 0.2, a + Math.min(0.85, (bA - a) * 0.4), (t) => `fill="${M.tone(glint(t + 90))}"`, 72);
  } else {
    if (texture) s += outline(bShape, bA, bB, `fill="${texture}"`);
    s += outline(bShape, a + 0.75, b + 0.75, `fill="none" stroke="${url('e')}" stroke-width=".8"`);
  }
  s += outline(bShape, bA - 0.06, bB - 0.06, `fill="none" stroke="${M.dark(0.95)}" stroke-width=".2"`);
  s += outline(bShape, bA - 0.34, bB - 0.34, `fill="none" stroke="${url('e')}" stroke-width=".28" opacity="${matte ? 0.4 : 0.95}"`);

  if (d.bezel === 'fluted') for (let i = 0; i < 90; i++) {
    const deg = i * 4, r0 = a + 0.75, r1 = bA - 0.1, g = glint(deg);
    const [ox, oy] = at(r1, deg - 1.9), [px, py] = at(r1, deg), [qx, qy] = at(r1, deg + 1.9), [ix, iy] = at(r0, deg);
    s += `<path d="M ${ix} ${iy} L ${ox} ${oy} L ${px} ${py} Z" fill="${M.tone(Math.max(-1, Math.min(1, g + 0.75)))}"/><path d="M ${ix} ${iy} L ${px} ${py} L ${qx} ${qy} Z" fill="${M.tone(Math.max(-1, g - 0.75))}"/>`;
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
    s += sweep(i0, i1, (t) => `fill="${mix(paint, glint(t) > 0 ? '#ffffff' : '#000000', Math.abs(glint(t)) * (glint(t) > 0 ? 0.2 : 0.4))}"`, 90);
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
  if (x.gemCount) {
    const ga = a + x.bezelWidth / 2, gb = b + x.bezelWidth / 2, gem = GEMS[d.gem].color;
    const room = shaped ? 3.9 * (ga + gb) : 2 * Math.PI * Math.min(ga, A - d.gemSize / 2 - 0.2);
    const r = Math.min(d.gemSize, room / x.gemCount - 0.04) / 2;
    const oct = (rr, turn) => Array.from({ length: 8 }, (_, k) => at(rr, k * 45 + turn));
    const outer = oct(r, 0), table = oct(r * 0.52, 22.5);
    let facets = `<circle r="${f(r * 1.12)}" fill="${M.dark(0.8)}"/><circle r="${f(r)}" fill="${gem}"/>`;
    for (let k = 0; k < 8; k++) {
      const next = (k + 1) % 8;
      const v = [0.75, -0.35, 0.3, -0.5, 0.1, -0.2, 0.55, -0.15][k];
      facets += `<path d="M ${outer[k]} L ${outer[next]} L ${table[k]} Z" fill="${v > 0 ? '#fff' : '#000'}" opacity="${Math.abs(v)}"/><path d="M ${table[k]} L ${outer[next]} L ${table[next]} Z" fill="${v > 0 ? '#000' : '#fff'}" opacity="${f(Math.abs(v) * 0.6)}"/>`;
    }
    facets += `<path d="M ${table.join(' L ')} Z" fill="${shade(gem, 0.15)}" opacity=".85"/><path d="M ${table[5]} L ${table[6]} L ${table[7]} L 0,0 Z" fill="#fff" opacity=".8"/><circle cx="${f(-r * 0.3)}" cy="${f(-r * 0.34)}" r="${f(r * 0.13)}" fill="#fff"/>`;
    defs += `<g id="${u}gem">${facets}</g>`;
    const sa = Math.min(ga, A - r - 0.25), sb = Math.min(gb, B - r - 0.25);
    const track = shaped ? walk(shape, sa, sb) : null;
    const spot = (i) => (shaped ? track(i / x.gemCount) : at(sa, (i * 360) / x.gemCount));
    let prongs = '';
    for (let i = 0; i < x.gemCount; i++) {
      const [gx, gy] = spot(i + 0.5);
      s += `<use href="#${u}gem" x="${gx}" y="${gy}"/>`;
      const [px, py] = spot(i + 1);
      for (const k of [0.62, -0.62]) {
        const len = Math.hypot(px, py) || 1;
        prongs += `<circle cx="${f(px + (px / len) * r * k)}" cy="${f(py + (py / len) * r * k)}" r="${f(r * 0.24)}" fill="${url('g')}" stroke="${M.dark(0.6)}" stroke-width=".06"/>`;
      }
    }
    s += prongs;
  }

  // ---------- dial ----------
  s += outline(bShape, a + 0.32, b + 0.32, `fill="#0b0b0d" stroke="${url('e')}" stroke-width=".3"`);
  const far = Math.hypot(a, b) + 1;
  s += `<g clip-path="${url('k')}">`;
  const box = (fill) => `<rect x="${f(-a)}" y="${f(-b)}" width="${f(2 * a)}" height="${f(2 * b)}" fill="${fill}"/>`;
  s += box(url('d'));
  if (d.dialFinish === 'matte') s += `<g opacity=".55">${box(url('gn'))}</g>`;
  if (d.dialFinish === 'sunburst') {
    const r = noise(31);
    for (let i = 0; i < 144; i++) { // two broad fans of light across a fine radial grain
      const t = i * 2.5, v = Math.cos(rad(2 * (t - 312)));
      const fan = v > 0 ? v ** 3 * 0.24 : -((-v) ** 1.5) * 0.24, grain = (r() - 0.5) * 0.055;
      const [p, q] = at(far, t), [m, n] = at(far, t + 2.62);
      s += `<path d="M 0 0 L ${p} ${q} L ${m} ${n} Z" fill="${fan + grain > 0 ? '#fff' : '#000'}" opacity="${f(Math.abs(fan + grain) * (dark ? 0.7 : 1.1))}"/>`;
    }
    s += `<circle r="${f(a * 0.2)}" fill="${dialBase}" opacity=".25"/>`;
  }
  if (d.dialFinish === 'guilloche') {
    // hobnail centre framed by polished rings
    defs += `<pattern id="${u}gp" width="1.5" height="1.5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M 0 0 L .75 .75 L 0 1.5 Z" fill="#fff" opacity=".22"/><path d="M 0 0 L 1.5 0 L .75 .75 Z" fill="#fff" opacity=".38"/><path d="M 1.5 0 L 1.5 1.5 L .75 .75 Z" fill="#000" opacity=".22"/><path d="M 0 1.5 L .75 .75 L 1.5 1.5 Z" fill="#000" opacity=".38"/></pattern>`;
    const ga = a * (shaped ? 0.52 : 0.6), gb = shaped ? b * 0.52 : ga;
    s += outline(bShape, ga, gb, `fill="${url('gp')}"`);
    for (let i = 0; i < 120; i++) { const [p, q] = at(far, i * 3), [m, n] = at(a * 0.86, i * 3); s += `<path d="M ${p} ${q} L ${m} ${n}" stroke="${i % 2 ? '#fff' : '#000'}" stroke-width=".22" opacity=".13"/>`; }
    for (const grow of [0, 0.55]) s += outline(bShape, ga + grow, gb + grow, `fill="none" stroke="${grow ? '#000' : '#fff'}" stroke-width=".22" opacity=".45"`);
  }
  if (meteorite) {
    // Widmanstätten lamellae: blades crossing in three directions
    const r = noise(977);
    const n = Math.round(a * b * 1.15);
    for (let i = 0; i < n; i++) {
      const cx = (r() * 2 - 1) * a, cy = (r() * 2 - 1) * b;
      const t = rad([18, 77, 134][i % 3] + (r() - 0.5) * 5), len = 2 + r() * a * 0.75, w = 0.12 + r() * 0.55;
      const dx = (Math.cos(t) * len) / 2, dy = (Math.sin(t) * len) / 2, nx = (-Math.sin(t) * w) / 2, ny = (Math.cos(t) * w) / 2;
      s += `<path d="M ${f(cx - dx)} ${f(cy - dy)} L ${f(cx + nx)} ${f(cy + ny)} L ${f(cx + dx)} ${f(cy + dy)} L ${f(cx - nx)} ${f(cy - ny)} Z" fill="${r() > 0.47 ? '#fff' : '#000'}" opacity="${f(0.08 + r() * (dark ? 0.2 : 0.25))}"/>`;
    }
    defs += `<linearGradient id="${u}mt" x1="0" y1="0" x2="1" y2="1">${stops([[0, '#fff', 0.28], [0.4, '#fff', 0], [0.7, '#000', 0.05], [1, '#000', 0.35]])}</linearGradient>`;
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
    for (let i = 0; i < 22; i++) { // growth lines of the shell
      const y = -b + (i + r()) * ((2 * b) / 22);
      s += `<path d="M ${f(-a)} ${f(y)} C ${f(-a * 0.4)} ${f(y - 1 - r() * 2)} ${f(a * 0.2)} ${f(y + r() * 2)} ${f(a)} ${f(y - r() * 3)}" fill="none" stroke="${i % 3 ? '#fff' : '#6d6480'}" stroke-width="${f(0.1 + r() * 0.35)}" opacity="${i % 3 ? 0.3 : 0.16}"/>`;
    }
  }
  if (d.dialFinish === 'enamel') {
    // glassy kiln-fired surface: meniscus at the edge and one soft window reflection
    s += outline(bShape, a - 0.45, b - 0.45, 'fill="none" stroke="#fff" stroke-width=".35" opacity=".4"');
    s += `<path d="M ${f(-a * 0.82)} ${f(b * 0.05)} C ${f(-a * 0.82)} ${f(-b * 0.55)} ${f(-a * 0.5)} ${f(-b * 0.82)} ${f(a * 0.05)} ${f(-b * 0.84)} C ${f(-a * 0.34)} ${f(-b * 0.66)} ${f(-a * 0.64)} ${f(-b * 0.4)} ${f(-a * 0.82)} ${f(b * 0.05)} Z" fill="#fff" opacity="${dark ? 0.1 : 0.45}"/>`;
  }
  // the rehaut casts its shadow onto the edge of the dial
  for (const [w, op] of [[2.6, 0.08], [1.5, 0.12], [0.7, 0.2]]) s += outline(bShape, a, b, `fill="none" stroke="#000" stroke-width="${w}" opacity="${op}"`);
  s += '</g>';

  // ---------- chapter ring ----------
  const occupied = new Set(c.subdials);
  if (c.datePos && d.dateWindow) occupied.add(c.datePos);
  if (c.complications.includes('openheart')) occupied.add(9);
  for (let i = 0; i < 240; i++) {
    const major = i % 20 === 0, minute = i % 4 === 0;
    if (!minute && (d.quality === 'standard' || d.markers === 'none')) continue;
    if (d.markers === 'none' && !major) continue;
    const e = edge(i * 1.5), [p, q] = at(e - 0.35, i * 1.5), [r, t] = at(e - (major ? 1.45 : minute ? 1.05 : 0.65), i * 1.5);
    s += `<path d="M ${p} ${q} L ${r} ${t}" stroke="${ink}" stroke-width="${major ? 0.19 : minute ? 0.1 : 0.055}" opacity="${minute ? 0.85 : 0.5}"/>`;
  }

  // ---------- indices: raised, faceted, casting shadows ----------
  const roman = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
  const reach = Math.min(a, b);
  const baton = (w, y0, len) => {
    const y1 = y0 + len;
    return `<path d="M ${f(-w)} ${f(y0)} h ${f(w * 2)} L ${f(w)} ${f(y1)} L ${f(-w)} ${f(y1)} Z" transform="translate(.28 .38)" fill="#000" opacity=".4"/><path d="M ${f(-w)} ${f(y0)} L 0 ${f(y0 + w * 0.7)} V ${f(y1 - w * 0.7)} L ${f(-w)} ${f(y1)} Z" fill="${mix(applied, '#ffffff', 0.7)}"/><path d="M ${f(w)} ${f(y0)} L 0 ${f(y0 + w * 0.7)} V ${f(y1 - w * 0.7)} L ${f(w)} ${f(y1)} Z" fill="${mix(applied, '#000000', 0.42)}"/><path d="M ${f(-w)} ${f(y0)} L 0 ${f(y0 + w * 0.7)} L ${f(w)} ${f(y0)} Z" fill="${applied}"/><path d="M ${f(-w)} ${f(y1)} L 0 ${f(y1 - w * 0.7)} L ${f(w)} ${f(y1)} Z" fill="${mix(applied, '#000000', 0.2)}"/><rect x="${f(-w)}" y="${f(y0)}" width="${f(w * 2)}" height="${f(len)}" fill="none" stroke="${mix(applied, '#000000', 0.55)}" stroke-width=".07"/>`;
  };
  const lumeDot = (r) => `<circle cx=".28" cy=".38" r="${f(r)}" fill="#000" opacity=".4"/><circle r="${f(r)}" fill="${url('g')}"/><circle r="${f(r * 0.74)}" fill="${lume ?? '#f1efe8'}"/><circle cx="${f(-r * 0.2)}" cy="${f(-r * 0.24)}" r="${f(r * 0.24)}" fill="#fff" opacity=".65"/>`;
  for (let h = 0; h < 12; h++) {
    if (d.markers === 'none' || occupied.has(h || 12)) continue;
    const deg = h * 30, e = edge(deg);
    // on shaped dials the indices follow an inner rectangle, clear of the corners
    const corner = shaped ? Math.min((a - 0.2) / Math.abs(Math.sin(rad(deg)) || 1e-9), (b - 0.9) / Math.abs(Math.cos(rad(deg)) || 1e-9), far * 0.74) : e;
    if (d.markers === 'arabic' || d.markers === 'roman') {
      const isRoman = d.markers === 'roman';
      const size = Math.min(reach * (isRoman ? 0.19 : 0.22), a * 0.22);
      const [tx, ty] = at(corner - 1.55 - size * 0.55, deg);
      const text = isRoman ? roman[h] : h || 12;
      const attrs = `font-size="${f(size)}" font-family="${SERIF}" font-weight="600" style="font-variant-numeric:lining-nums" text-anchor="middle" dominant-baseline="central"`;
      const turn = isRoman ? ` transform="rotate(${deg > 90 && deg < 270 ? deg - 180 : deg} ${tx} ${ty})"` : '';
      const metalNumeral = gilt || dark;
      s += `<g transform="translate(.2 .28)"><text x="${tx}" y="${ty}" fill="#000" opacity="${metalNumeral ? 0.5 : 0.18}" ${attrs}${turn}>${text}</text></g>`;
      s += `<text x="${tx}" y="${ty}" fill="${metalNumeral ? url('g') : ink}" ${attrs}${turn}>${text}</text>`;
      if (lume && !isRoman && !shaped) { const [p, q] = at(e - 1.9, deg); s += `<circle cx="${p}" cy="${q}" r=".26" fill="${lume}"/>`; }
    } else if (d.markers === 'dots') {
      s += `<g transform="rotate(${deg}) translate(0 ${f(-(corner - 1.9 - a * 0.075))})">`;
      if (h === 0) s += `<path d="M ${f(-a * 0.11)} ${f(-a * 0.075)} h ${f(a * 0.22)} L 0 ${f(a * 0.14)} Z" transform="translate(.28 .38)" fill="#000" opacity=".4"/><path d="M ${f(-a * 0.11)} ${f(-a * 0.075)} h ${f(a * 0.22)} L 0 ${f(a * 0.14)} Z" fill="${lume ?? '#f1efe8'}" stroke="${url('g')}" stroke-width=".34" stroke-linejoin="round"/>`;
      else if (h % 3 === 0) s += `<g transform="translate(0 ${f(-a * 0.075)})">${baton(a * 0.042, 0, a * 0.2)}<rect x="${f(-a * 0.022)}" y="${f(a * 0.022)}" width="${f(a * 0.044)}" height="${f(a * 0.156)}" rx=".1" fill="${lume ?? '#f1efe8'}"/></g>`;
      else s += lumeDot(a * 0.072);
      s += '</g>';
    } else {
      const len = Math.min(reach * 0.21, corner * 0.24), w = Math.max(0.34, a * 0.027), top0 = -(corner - 1.65);
      for (const off of h === 0 ? [-w * 1.45, w * 1.45] : [0]) {
        s += `<g transform="rotate(${deg}) translate(${f(off)} 0)">${baton(w, top0, len)}`;
        if (lume) s += `<rect x="${f(-w * 0.34)}" y="${f(top0 + len * 0.1)}" width="${f(w * 0.68)}" height="${f(len * 0.42)}" rx=".08" fill="${lume}"/>`;
        s += '</g>';
      }
    }
  }

  // ---------- printing: only what the specification states ----------
  const print = (y, text, size, spacing = 0.18) => `<text x="0" y="${f(y)}" fill="${ink}" font-size="${f(size)}" letter-spacing="${spacing}" font-family="${SANS}" font-weight="400" text-anchor="middle" dominant-baseline="central" opacity=".82">${text}</text>`;
  const movementWord = { automatic: 'AUTOMATIC', manual: 'HAND WOUND', quartz: 'QUARTZ' }[c.type] ?? '';
  if (!c.subdials.includes(6) && movementWord && d.quality !== 'standard') {
    const y = (shaped ? b : a) * 0.4;
    s += print(y, movementWord, Math.max(0.95, a * 0.068));
    if (d.waterResistance >= 100) s += print(y + a * 0.11, `${d.waterResistance} m`, Math.max(0.95, a * 0.07), 0.08);
  }

  // ---------- features fixed by the calibre ----------
  const inner = Math.min(c.movementD / 2, a) * 0.56;
  for (const pos of c.subdials) {
    const [px, py] = at(shaped && pos === 6 ? b * 0.52 : inner, pos * 30), r = Math.min(a * 0.27, inner * 0.62);
    s += `<g transform="translate(${px} ${py})"><circle r="${f(r + 0.25)}" fill="none" stroke="${url('g')}" stroke-width=".32"/><circle r="${f(r)}" fill="${shade(dialBase, dark ? 0.06 : -0.06)}"/>`;
    for (let i = 3; i < 16; i++) s += `<circle r="${f((r * i) / 17)}" fill="none" stroke="${i % 2 ? '#fff' : '#000'}" stroke-width=".09" opacity=".13"/>`;
    s += `<circle r="${f(r - 0.25)}" fill="none" stroke="#000" stroke-width=".5" opacity=".22"/>`;
    for (let i = 0; i < 60; i += r > 3 ? 1 : 5) s += `<path d="M 0 ${f(-r + 0.3)} v ${i % 15 ? (i % 5 ? 0.3 : 0.55) : 0.95}" transform="rotate(${i * 6})" stroke="${ink}" stroke-width="${i % 5 ? 0.05 : 0.11}" opacity=".85"/>`;
    const turn = pos * 40 + 15, hc = d.handColor === 'black' && dark ? '#eeeade' : tone;
    s += `<g transform="translate(.22 .3) rotate(${turn})"><path d="M -.2 ${f(r * 0.25)} L 0 ${f(-r * 0.82)} L .2 ${f(r * 0.25)} Z" fill="#000" opacity=".35"/></g><g transform="rotate(${turn})"><path d="M -.24 ${f(r * 0.25)} L -.06 ${f(-r * 0.82)} H .06 L .24 ${f(r * 0.25)} Z" fill="${hc}"/></g><circle r=".55" fill="${url('g')}"/><circle r=".18" fill="#222"/></g>`;
  }
  if (c.complications.includes('openheart')) {
    const [px, py] = at(inner, 270), r = a * 0.26;
    s += `<g transform="translate(${px} ${py})"><circle r="${f(r + 0.35)}" fill="#0d0b09" stroke="${url('g')}" stroke-width=".65"/><circle r="${f(r * 0.9)}" fill="#3a352c"/>`;
    for (const [gx, gy, gr] of [[-0.45, 0.4, 0.45], [0.5, 0.45, 0.32]]) s += `<circle cx="${f(r * gx)}" cy="${f(r * gy)}" r="${f(r * gr)}" fill="none" stroke="#9c9a93" stroke-width=".5" stroke-dasharray=".25 .2"/>`;
    let spiral = 'M 0 0';
    for (let i = 1; i <= 90; i++) { const [p, q] = at((r * 0.5 * i) / 90, i * 14); spiral += ` L ${p} ${q}`; }
    s += `<circle r="${f(r * 0.68)}" fill="none" stroke="#d9b565" stroke-width=".55"/><path d="${spiral}" fill="none" stroke="#b9c1d2" stroke-width=".08"/>`;
    for (const t of [20, 140, 260]) s += `<path d="M 0 0 V ${f(-r * 0.68)}" transform="rotate(${t})" stroke="#d9b565" stroke-width=".28"/>`;
    for (let t = 0; t < 360; t += 45) { const [p, q] = at(r * 0.68, t); s += `<circle cx="${p}" cy="${q}" r=".22" fill="#f0d596"/>`; }
    s += `<path d="M ${f(-r * 0.9)} ${f(-r * 0.15)} Q ${f(-r * 0.3)} ${f(-r * 0.4)} 0 ${f(-r * 0.1)} L 0 ${f(r * 0.12)} Q ${f(-r * 0.4)} ${f(-r * 0.1)} ${f(-r * 0.86)} ${f(r * 0.22)} Z" fill="#c7cad1" stroke="#55565c" stroke-width=".08"/><circle r="${f(r * 0.13)}" fill="#b02a4a" stroke="#e8cf8e" stroke-width=".18"/></g>`;
  }
  if (c.datePos && d.dateWindow) {
    const dx = f(Math.min(c.movementD / 2 - 3.2, a - 3.2));
    s += `<rect x="${f(dx - 1.95)}" y="-1.7" width="3.9" height="3.4" rx=".35" fill="${url('g')}"/><rect x="${f(dx - 1.5)}" y="-1.27" width="3" height="2.54" rx=".12" fill="#f8f6ef"/><path d="M ${f(dx - 1.5)} 1.27 V -1.27 H ${f(dx + 1.5)}" fill="none" stroke="#000" stroke-width=".3" opacity=".3"/><text x="${dx}" y=".1" font-size="2.05" font-family="${SANS}" font-weight="500" text-anchor="middle" dominant-baseline="central" fill="#17181b">24</text>`;
  }

  // ---------- hands at ten past ten ----------
  const st = d.handStyle;
  const hand = (deg, length, width, hour) => {
    const L = length, w = width;
    let p, core = 0.82; // half outline (x >= 0) from tail to tip
    if (st === 'dauphine') p = `M 0 ${f(L * 0.17)} L ${f(w * 0.5)} ${f(L * 0.1)} L ${f(w * 1.12)} ${f(-L * 0.04)} L 0 ${f(-L)} Z`;
    else if (st === 'sword') p = `M 0 2.6 L ${f(w * 0.5)} 2.4 L ${f(w * 0.58)} 0 L ${f(w * 1.02)} ${f(-L * 0.76)} L 0 ${f(-L)} Z`;
    else if (st === 'leaf') p = `M 0 2.8 C .5 2.6 .2 1.4 .22 .4 L .2 ${f(-L * 0.16)} C ${f(w * 0.5)} ${f(-L * 0.3)} ${f(w * 1.75)} ${f(-L * 0.52)} .14 ${f(-L * 0.88)} L 0 ${f(-L)} Z`;
    else if (st === 'mercedes' && hour) p = `M 0 2.6 H .55 L .42 ${f(-L * 0.8)} L ${f(w * 0.62)} ${f(-L * 0.83)} L 0 ${f(-L)} Z`;
    else if (st === 'mercedes') p = `M 0 3 L ${f(w * 0.55)} 2.8 L ${f(w * 0.75)} ${f(-L * 0.82)} L 0 ${f(-L)} Z`;
    else p = `M 0 3 H ${f(w * 0.62)} L ${f(w * 0.46)} ${f(-L + 0.25)} L ${f(w * 0.2)} ${f(-L)} H 0 Z`;
    const lit = -0.7 * Math.cos(rad(deg)) - 0.7 * Math.sin(rad(deg)) > 0; // is the right-hand facet toward the lamp
    const hi = mix(tone, '#ffffff', d.handColor === 'black' ? 0.3 : d.handColor === 'blued' ? 0.4 : 0.7);
    const lo = mix(tone, d.handColor === 'blued' ? '#05061a' : '#000000', d.handColor === 'white' ? 0.14 : 0.38);
    const both = (attrs, mirrorAttrs = attrs) => `<path d="${p}" ${attrs}/><path d="${p}" transform="scale(-1 1)" ${mirrorAttrs}/>`;
    const disc = st === 'mercedes' && hour ? `<circle cy="${f(-L * 0.64)}" r="${f(w * 1.5)}"` : null;
    let g = `<g transform="translate(.5 .7) rotate(${deg})" opacity=".3">${both('fill="#000"')}${disc ? `${disc} fill="#000"/>` : ''}</g><g transform="rotate(${deg})">`;
    g += both(`fill="${lit ? hi : lo}"`, `fill="${lit ? lo : hi}"`);
    g += both(`fill="none" stroke="${mix(tone, '#000000', 0.55)}" stroke-width=".07"`);
    if (disc) {
      g += `${disc} fill="${lume ?? (dark ? '#3a3b40' : '#e8e6df')}" stroke="${url('g')}" stroke-width=".48"/>`;
      for (const t of [0, 120, 240]) g += `<path d="M 0 ${f(-L * 0.64)} v ${f(-w * 1.5)}" transform="rotate(${t} 0 ${f(-L * 0.64)})" stroke="${url('g')}" stroke-width=".32"/>`;
    } else if (lume && ['baton', 'sword', 'mercedes'].includes(st)) {
      g += `<path d="M 0 ${f(-L * core)} V ${f(-L * 0.3)}" stroke="${lume}" stroke-width="${f(w * (st === 'sword' ? 0.72 : 0.56))}" stroke-linecap="round"/>`;
    }
    return `${g}</g>`;
  };
  if (c.complications.includes('gmt')) {
    const g = `M -.2 2.4 V ${f(-reach * 0.7)} L -1.25 ${f(-reach * 0.69)} L 0 ${f(-reach * 0.86)} L 1.25 ${f(-reach * 0.69)} L .2 ${f(-reach * 0.7)} V 2.4 Z`;
    s += `<g transform="translate(.45 .65) rotate(128)"><path d="${g}" fill="#000" opacity=".28"/></g><g transform="rotate(128)"><path d="${g}" fill="#dd5a2a" stroke="#8c2f10" stroke-width=".1"/></g>`;
  }
  s += hand(-55, reach * 0.55, Math.max(0.8, reach * 0.066), true) + hand(60, reach * 0.83, Math.max(0.62, reach * 0.05), false);
  if (!c.complications.includes('smallseconds')) {
    const sec = c.complications.includes('chrono') ? '#cf4527' : d.handColor === 'black' && dark ? '#eeeade' : tone;
    const needle = `<path d="M -.34 4.4 L -.2 1.4 L -.09 ${f(-reach * 0.9)} H .09 L .2 1.4 L .34 4.4 Z" fill="${sec}"/><circle cy="3.6" r=".72" fill="${sec}"/>`;
    s += `<g transform="translate(.6 .85) rotate(212)" opacity=".22"><path d="M -.2 4 L -.09 ${f(-reach * 0.9)} H .09 L .2 4 Z" fill="#000"/></g><g transform="rotate(212)">${needle}<circle r=".75" fill="${sec}"/></g>`;
  }
  s += `<circle cx=".2" cy=".3" r="1.2" fill="#000" opacity=".3"/><circle r="1.15" fill="${url('g')}"/><circle r=".5" fill="${mix(applied, '#000000', 0.55)}"/><circle cx="-.12" cy="-.14" r=".22" fill="#fff" opacity=".85"/>`;

  // ---------- crystal ----------
  const none = d.arCoating === 'none';
  const glare = none ? 0.2 : d.arCoating === 'inside' ? 0.11 : 0.055;
  defs += `<linearGradient id="${u}c" x1="0" y1="0" x2=".75" y2="1">${stops([[0, '#fff', f(glare * 1.3)], [0.55, '#fff', f(glare * 0.5)], [1, '#fff', 0]])}</linearGradient>
  <linearGradient id="${u}c2" x1="1" y1="1" x2=".3" y2=".3">${stops([[0, d.arCoating === 'both' ? '#8fa8ff' : '#fff', f(glare * 1.2)], [1, '#fff', 0]])}</linearGradient>`;
  s += `<g clip-path="${url('k')}" pointer-events="none">`;
  if (d.crystal === 'acrylic') s += box('#ffcf7a').replace('/>', ' opacity=".07"/>');
  // a studio softbox across the upper left, and its faint return lower right
  s += `<path d="M ${f(-a * 1.1)} ${f(-b * 1.1)} H ${f(a * 0.55)} C ${f(-a * 0.1)} ${f(-b * 0.55)} ${f(-a * 0.55)} ${f(b * 0.05)} ${f(-a * 1.1)} ${f(b * 0.5)} Z" fill="${url('c')}"/>`;
  s += `<path d="M ${f(a * 1.1)} ${f(-b * 0.1)} C ${f(a * 0.7)} ${f(b * 0.55)} ${f(a * 0.3)} ${f(b * 0.85)} ${f(-a * 0.25)} ${f(b * 1.1)} H ${f(a * 1.1)} Z" fill="${url('c2')}"/>`;
  s += '</g>';
  if (d.crystalShape !== 'flat') {
    const boxy = d.crystalShape === 'box', arc = shaped ? Math.min(a, b) - 0.9 : a - (boxy ? 0.55 : 0.95);
    if (boxy) s += outline(bShape, a - 0.95, b - 0.95, 'fill="none" stroke="#fff" stroke-opacity=".2" stroke-width=".18"');
    if (!shaped) {
      const [p, q] = at(arc, 285), [r, t] = at(arc, 352), [m, n] = at(arc, 115), [o, v] = at(arc, 158);
      s += `<path d="M ${p} ${q} A ${f(arc)} ${f(arc)} 0 0 1 ${r} ${t}" fill="none" stroke="#fff" stroke-width="${boxy ? 0.45 : 0.55}" stroke-linecap="round" opacity=".32"/><path d="M ${m} ${n} A ${f(arc)} ${f(arc)} 0 0 1 ${o} ${v}" fill="none" stroke="#fff" stroke-width=".35" stroke-linecap="round" opacity=".3"/>`;
    } else {
      s += `<path d="M ${f(-a + 0.8)} ${f(-b * 0.15)} V ${f(-b + 2)} Q ${f(-a + 0.8)} ${f(-b + 0.8)} ${f(-a + 2)} ${f(-b + 0.8)} H ${f(a * 0.2)}" fill="none" stroke="#fff" stroke-width="${boxy ? 0.45 : 0.65}" stroke-linecap="round" opacity=".45"/>`;
    }
    s += outline(bShape, a - 0.18, b - 0.18, `fill="none" stroke="#fff" stroke-opacity="${boxy ? 0.5 : 0.22}" stroke-width="${boxy ? 0.36 : 0.22}"`);
  }
  s += outline(bShape, a + 0.12, b + 0.12, 'fill="none" stroke="#000" stroke-opacity=".55" stroke-width=".22"');

  return `<svg viewBox="${crop ? '-27 -31 54 62' : '-31 -48 62 96'}" role="img" aria-label="Watch design" xmlns="http://www.w3.org/2000/svg" text-rendering="geometricPrecision"><defs>${defs}</defs>${s}</svg>`;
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
  s += rect(R + 0.5, cy - cw / 2, 2.8, cw, url('m'), 0.6, `stroke="${M.dark(0.9)}" stroke-width=".12"`);
  for (let i = 1; i < 6; i++) s += `<path d="M ${f(R + 0.7)} ${f(cy - cw / 2 + (cw * i) / 6)} h 2.4" stroke="${M.dark(0.8)}" stroke-width=".12"/>`;

  // case middle: walls from under the crystal to the back
  for (const sx of [-1, 1]) {
    const o = R * sx, i = inside * sx;
    const wallPath = `M ${f(i)} ${bezelBottom} H ${f(o - 0.5 * sx)} Q ${f(o)} ${bezelBottom} ${f(o)} ${f(bezelBottom + 0.7)} V ${f(backTop - 0.6)} L ${f(o - 0.9 * sx)} ${f(backTop + 0.3)} H ${f(i)} Z`;
    s += part(wallPath, url('m')) + part(wallPath, url('h'));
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

  // dial
  s += rect(-open - 0.3, at0.dial, 2 * open + 0.6, mm.dial, d.dialColor, 0, 'stroke="#f4ead3" stroke-width=".1"');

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
    s += part(ring, url('m'));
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
