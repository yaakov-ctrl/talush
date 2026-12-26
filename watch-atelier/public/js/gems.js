// Gemstones, as a jeweller knows them (pure: no DOM, no three.js).
//  1. CUTS: every cut is a convex solid described by the planes of its facets; from the planes come the facet
//     polygons the Front drawing shades one by one and the mesh the 3D model builds (gems3d.js).
//  2. STONES: the optics of each stone (body colour, refractive index, fire, brilliance, transparency).
//  3. gemSvg(): one set stone for the Front drawing: facets lit one by one, the pavilion seen through the table,
//     fire, the girdle, a setting in metal (claws, rub-over, channel, flush, pavé beads) and a contact shadow.
//  4. LAYOUTS: harmonious sets for stones at the hours, and jewelWish(): the sentence that asks for them.
import { mixHex, lumaOf, toHsl, fromHsl, hexOf } from './colours.js';

const rad = (deg) => (deg * Math.PI) / 180;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const f = (n) => { const v = Math.round(n * 1000) / 1000; return Object.is(v, -0) ? '0' : String(v); };
/** A number in 0..1 that depends only on its two whole-number inputs: the same stone is the same every time it is drawn. */
export const hash = (a, b = 0) => {
  let h = (Math.imul((a | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((b | 0) + 0x165667b1, 0xc2b2ae35)) >>> 0;
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d) >>> 0; h ^= h >>> 12; h = Math.imul(h, 0x297a2d39) >>> 0; h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
};
/** A whole number from any text, for seeding. */
export const seedOf = (text) => { let h = 2166136261; for (const ch of String(text)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0; };

// ───────────────────────── 1. cuts ─────────────────────────

export const CUTS = {
  round: { name: 'Round brilliant', said: 'brilliant-cut', aspect: 1 },
  baguette: { name: 'Baguette', said: 'baguette-cut', aspect: 1.9, step: true },
  princess: { name: 'Princess (square)', said: 'princess-cut', aspect: 1 },
  emerald: { name: 'Emerald cut', said: 'emerald-cut', aspect: 1.4, step: true },
  oval: { name: 'Oval', said: 'oval', aspect: 1.35 },
  pear: { name: 'Pear', said: 'pear-shaped', aspect: 1.5 },
  marquise: { name: 'Marquise', said: 'marquise', aspect: 1.9 },
  cabochon: { name: 'Cabochon', said: 'cabochon', aspect: 1, dome: true },
};
export const CUT_IDS = Object.keys(CUTS);

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
/** A facet tilted `incl` degrees from the table, facing the direction (dx, dy) in plan, passing through a point: [nx, ny, nz, distance, kind]. */
const facet = (dx, dy, incl, through, kind) => {
  const l = Math.hypot(dx, dy) || 1, s = Math.sin(rad(incl)), n = [(s * dx) / l, (s * dy) / l, Math.cos(rad(incl))];
  return [...n, dot(n, through), kind];
};

/** The convex solid inside a set of planes: its facets as polygons, wound anticlockwise seen from outside. */
function solidOf(planes) {
  const facets = [];
  planes.forEach((P, i) => {
    const n = [P[0], P[1], P[2]], o = n.map((v) => v * P[3]);
    const u = norm(cross(n, Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])), v = cross(n, u);
    let poly = [[-4, -4], [4, -4], [4, 4], [-4, 4]].map(([a, b]) => o.map((c, k) => c + u[k] * a + v[k] * b));
    planes.forEach((Q, j) => {
      if (i === j || poly.length < 3) return;
      const out = [];
      poly.forEach((p, k) => {
        const q = poly[(k + 1) % poly.length], dp = dot(Q, p) - Q[3], dq = dot(Q, q) - Q[3];
        if (dp <= 1e-9) out.push(p);
        if ((dp > 1e-9) !== (dq > 1e-9)) { const t = dp / (dp - dq); out.push(p.map((c, m) => c + (q[m] - c) * t)); }
      });
      poly = out;
    });
    // drop points that fall on one another, and facets a neighbour has cut away to nothing
    poly = poly.filter((p, k) => { const q = poly[(k + poly.length - 1) % poly.length]; return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) > 1e-5; });
    if (poly.length < 3) return;
    let area = [0, 0, 0];
    for (let k = 1; k < poly.length - 1; k++) { const c = cross(poly[k].map((x, m) => x - poly[0][m]), poly[k + 1].map((x, m) => x - poly[0][m])); area = area.map((x, m) => x + c[m]); }
    if (Math.hypot(...area) < 2e-5) return;
    if (dot(area, n) < 0) poly.reverse();
    facets.push({ n, pts: poly, kind: P[4] ?? 'facet', plane: i });
  });
  return facets;
}
/** The outline of a set of points in plan (their convex hull), anticlockwise. */
function hull(points) {
  const pts = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]), turn = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list) => { const h = []; for (const p of list) { while (h.length >= 2 && turn(h[h.length - 2], h[h.length - 1], p) <= 1e-9) h.pop(); h.push(p); } h.pop(); return h; };
  return [...half(pts), ...half(pts.reverse())];
}

// The girdle outlines of the brilliant family, by a parameter s in 0..1 going once round, anticlockwise from +x. Width 1.
const OUTLINES = {
  round: (s) => [0.5 * Math.cos(2 * Math.PI * s), 0.5 * Math.sin(2 * Math.PI * s)],
  oval: (s) => [0.5 * Math.cos(2 * Math.PI * s), 0.5 * CUTS.oval.aspect * Math.sin(2 * Math.PI * s)],
  // a pear: round at the foot, a point at the head (+y)
  pear: (s) => { const t = 2 * Math.PI * (1 - s); return [(0.5 * Math.sin(t) * Math.sin(t / 2)) / 0.7698, 0.5 * CUTS.pear.aspect * Math.cos(t)]; },
  // a marquise: two arcs meeting in a point at each end
  marquise: (s) => {
    const a = 0.5, b = 0.5 * CUTS.marquise.aspect, R = (a * a + b * b) / (2 * a), half = Math.asin(b / R), t = ((s % 1) + 1) % 1;
    if (t < 0.25 || t >= 0.75) { const w = ((t < 0.25 ? t : t - 1) / 0.25) * half; return [R * Math.cos(w) - (R - a), R * Math.sin(w)]; }
    const w = ((t - 0.5) / 0.25) * half; return [-(R * Math.cos(w) - (R - a)), -R * Math.sin(w)];
  },
};
/** The brilliant facet scheme laid over any convex girdle outline: 1 table, 8 bezel mains, 8 stars, 16 upper girdle, 8 pavilion mains, 16 lower girdle (57). */
function brilliantPlanes(outline) {
  const at = (s) => { const p = outline(s), a = outline(s - 0.004), b = outline(s + 0.004); return { p, n: [b[1] - a[1], -(b[0] - a[0])] }; };
  const tz = 0.165, g = 0.0125, planes = [[0, 0, 1, tz, 'table']];
  for (let i = 0; i < 8; i++) {
    const m = at(i / 8), st = at((i + 0.5) / 8);
    planes.push(facet(...m.n, 34.5, [...m.p, g], 'bezel'));
    planes.push(facet(...st.n, 21, [st.p[0] * 0.535, st.p[1] * 0.535, tz], 'star'));
    planes.push(facet(...m.n, 180 - 40.8, [...m.p, -g], 'pavilion'));
  }
  for (let i = 0; i < 16; i++) {
    const h = at((i + 0.5) / 16);
    planes.push(facet(...h.n, 42, [h.p[0] * 0.992, h.p[1] * 0.992, g], 'upper'));
    planes.push(facet(...h.n, 180 - 42.6, [h.p[0] * 0.992, h.p[1] * 0.992, -g], 'lower'));
  }
  return planes;
}
/** A step cut: a rectangle `aspect` long, its corners cut by `corner`, `steps` rows of long facets on the crown and three below. */
function stepPlanes(aspect, corner, steps) {
  const a = 0.5, b = aspect / 2, planes = [[0, 0, 1, steps === 3 ? 0.17 : 0.2, 'table']];
  const crown = steps === 3 ? [[62, 0, 0], [46, 0.035, 0.066], [30, 0.1, 0.129]] : [[58, 0, 0], [36, 0.06, 0.096]];
  const pav = [[122, 0, 0], [136, 0.1, -0.16], [150, 0.25, -0.3]];
  const sides = [[1, 0, a], [0, 1, b], [-1, 0, a], [0, -1, b]];
  if (corner) for (const [sx, sy] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) sides.push([sx * Math.SQRT1_2, sy * Math.SQRT1_2, (a + b - corner) * Math.SQRT1_2, true]);
  for (const [dx, dy, far, cornerFacet] of sides) {
    const k = cornerFacet ? 0.8 : 1; // a corner facet steps in a little less, so the rows meet in clean mitres
    crown.forEach(([incl, inset, z], i) => planes.push(facet(dx, dy, incl, [dx * (far - inset * k), dy * (far - inset * k), z], i ? 'step' : 'girdle')));
    pav.forEach(([incl, inset, z]) => planes.push(facet(dx, dy, incl, [dx * (far - inset * k), dy * (far - inset * k), z], 'pavilion')));
  }
  return planes;
}
/** A princess: a square brilliant, with a broad table, corner and side facets on the crown and chevrons below. */
function princessPlanes() {
  const planes = [[0, 0, 1, 0.15, 'table']];
  for (let i = 0; i < 4; i++) {
    const az = i * 90, dx = Math.cos(rad(az)), dy = Math.sin(rad(az)), cx = Math.cos(rad(az + 45)), cy = Math.sin(rad(az + 45)), corner = [cx * Math.SQRT1_2, cy * Math.SQRT1_2, 0];
    planes.push(facet(dx, dy, 38, [dx * 0.5, dy * 0.5, 0], 'bezel'), facet(cx, cy, 24, corner, 'star'));
    planes.push(facet(dx, dy, 180 - 46, [dx * 0.5, dy * 0.5, 0], 'pavilion'), facet(cx, cy, 180 - 30, corner, 'lower'));
    // between each side and each corner, a facet that turns through the corner itself: the chevrons of a princess
    for (const s of [-1, 1]) {
      const ux = Math.cos(rad(az + 45 + s * 24)), uy = Math.sin(rad(az + 45 + s * 24));
      planes.push(facet(ux, uy, 29, corner, 'upper'), facet(ux, uy, 180 - 36, corner, 'lower'));
    }
  }
  return planes;
}
/** A cabochon: a polished dome, here as rings of small flat pieces (the 3D model smooths them). */
function domeFacets() {
  const facets = [], rings = 6, seg = 24, h = 0.3, P = (r, k) => { const t = (r / rings) * (Math.PI / 2), a = (k / seg) * 2 * Math.PI; return [0.5 * Math.cos(t) * Math.cos(a), 0.5 * Math.cos(t) * Math.sin(a), h * Math.sin(t)]; };
  for (let r = 0; r < rings; r++) for (let k = 0; k < seg; k++) {
    const pts = r === rings - 1 ? [P(r, k), P(r, k + 1), P(rings, 0)] : [P(r, k), P(r, k + 1), P(r + 1, k + 1), P(r + 1, k)];
    const c = pts.reduce((s, p) => s.map((v, m) => v + p[m] / pts.length), [0, 0, 0]);
    facets.push({ n: norm([c[0] / 0.25, c[1] / 0.25, c[2] / (h * h)]), pts, kind: 'dome', plane: facets.length });
  }
  facets.push({ n: [0, 0, -1], pts: Array.from({ length: seg }, (_, k) => P(0, seg - k)), kind: 'base', plane: facets.length });
  return facets;
}

const solids = new Map();
/**
 * A cut as a solid of width 1 (x from -0.5 to 0.5), `aspect` long in y, table up (+z), girdle at z = 0:
 * { cut, aspect, facets: [{ n, pts, kind }], planes: [[nx, ny, nz, d]], outline: [[x, y]] (the girdle in plan), table: [[x, y]], top, bottom }.
 */
export function cutSolid(cut) {
  const id = Object.hasOwn(CUTS, cut) ? cut : 'round';
  if (solids.has(id)) return solids.get(id);
  const C = CUTS[id];
  const planes = C.dome ? [] : id === 'baguette' ? stepPlanes(C.aspect, 0, 2) : id === 'emerald' ? stepPlanes(C.aspect, 0.2, 3) : id === 'princess' ? princessPlanes() : brilliantPlanes(OUTLINES[id]);
  const facets = C.dome ? domeFacets() : solidOf(planes);
  const all = facets.flatMap((q) => q.pts), outline = hull(all.map((p) => [p[0], p[1]]));
  const table = facets.find((q) => q.kind === 'table')?.pts.map((p) => [p[0], p[1]]) ?? [];
  const solid = { cut: id, aspect: C.aspect, dome: Boolean(C.dome), facets, planes: planes.map((P) => P.slice(0, 4)), outline, table, top: Math.max(...all.map((p) => p[2])), bottom: Math.min(...all.map((p) => p[2])) };
  solids.set(id, solid);
  return solid;
}
/** The triangles of a cut, for a mesh: [[ax, ay, az, bx, by, bz, cx, cy, cz, nx, ny, nz]]. */
export function cutTriangles(cut) {
  const out = [];
  for (const q of cutSolid(cut).facets) for (let k = 1; k < q.pts.length - 1; k++) out.push([...q.pts[0], ...q.pts[k], ...q.pts[k + 1], ...q.n]);
  return out;
}
/** How many facets a cut has above the girdle, below it, and in all. */
export function facetCount(cut) {
  const s = cutSolid(cut), crown = s.facets.filter((q) => q.n[2] > 1e-6).length;
  return { crown, pavilion: s.facets.length - crown, total: s.facets.length };
}

// ───────────────────────── 2. stones ─────────────────────────

/** Sapphire comes in every colour but red. */
export const SAPPHIRE_COLOURS = { blue: '#1f4fc4', royal: '#16379c', cornflower: '#4f7fe0', 'light blue': '#86aeea', ice: '#bcd4f3', pink: '#e5508f', yellow: '#f4c62c', orange: '#f28a1e', padparadscha: '#f58b6c', green: '#2e9a62', purple: '#7b47c4', violet: '#8f5fd6', teal: '#1f8f9a', white: '#f2f7fb' };
/**
 * Each stone: its body colour, refractive index, fire (dispersion, 0..1 of diamond's), brilliance (how much light it throws back),
 * transparency (1 clear, 0 opaque), and the cut it is usually given. `play` is opal's play of colour, `pearl` an iridescent skin.
 */
export const GEM_OPTICS = {
  diamond: { name: 'diamond', colour: '#f4fbff', ior: 2.42, fire: 1, brilliance: 1, transparency: 1 },
  moissanite: { name: 'moissanite', colour: '#f3f9fb', ior: 2.65, fire: 1, brilliance: 1, transparency: 1 },
  'cubic zirconia': { name: 'cubic zirconia', colour: '#f2f8fb', ior: 2.16, fire: 0.9, brilliance: 0.9, transparency: 1 },
  'glass crystal': { name: 'glass crystal', colour: '#eef6fb', ior: 1.6, fire: 0.4, brilliance: 0.6, transparency: 1 },
  ruby: { name: 'ruby', colour: '#c4163c', ior: 1.77, fire: 0.4, brilliance: 0.8, transparency: 0.9 },
  sapphire: { name: 'sapphire', colour: SAPPHIRE_COLOURS.blue, ior: 1.77, fire: 0.4, brilliance: 0.8, transparency: 0.9 },
  emerald: { name: 'emerald', colour: '#0f9960', ior: 1.58, fire: 0.3, brilliance: 0.6, transparency: 0.8 },
  tsavorite: { name: 'tsavorite', colour: '#22b455', ior: 1.74, fire: 0.6, brilliance: 0.85, transparency: 0.95 },
  amethyst: { name: 'amethyst', colour: '#8f4fd0', ior: 1.55, fire: 0.3, brilliance: 0.7, transparency: 0.95 },
  citrine: { name: 'citrine', colour: '#f2a81d', ior: 1.55, fire: 0.3, brilliance: 0.7, transparency: 0.95 },
  topaz: { name: 'topaz', colour: '#4fb2ec', ior: 1.62, fire: 0.3, brilliance: 0.75, transparency: 0.97 },
  aquamarine: { name: 'aquamarine', colour: '#93dbe9', ior: 1.58, fire: 0.3, brilliance: 0.7, transparency: 0.97 },
  garnet: { name: 'garnet', colour: '#93182a', ior: 1.76, fire: 0.5, brilliance: 0.7, transparency: 0.85 },
  spinel: { name: 'spinel', colour: '#e03a5c', ior: 1.72, fire: 0.45, brilliance: 0.8, transparency: 0.95 },
  peridot: { name: 'peridot', colour: '#9fc83a', ior: 1.67, fire: 0.45, brilliance: 0.75, transparency: 0.95 },
  tanzanite: { name: 'tanzanite', colour: '#4f4fc8', ior: 1.69, fire: 0.5, brilliance: 0.75, transparency: 0.95 },
  amber: { name: 'amber', colour: '#d9982e', ior: 1.54, fire: 0.1, brilliance: 0.4, transparency: 0.6, cut: 'cabochon' },
  opal: { name: 'opal', colour: '#dfeef0', ior: 1.45, fire: 0, brilliance: 0.3, transparency: 0.25, cut: 'cabochon', play: true },
  onyx: { name: 'onyx', colour: '#0c0c0f', ior: 1.54, fire: 0, brilliance: 0.5, transparency: 0, cut: 'cabochon' },
  'mother-of-pearl': { name: 'mother-of-pearl', colour: '#eef0ee', ior: 1.53, fire: 0, brilliance: 0.3, transparency: 0, cut: 'cabochon', pearl: true },
  pearl: { name: 'pearl', colour: '#f3eee4', ior: 1.53, fire: 0, brilliance: 0.3, transparency: 0, cut: 'cabochon', pearl: true },
  turquoise: { name: 'turquoise', colour: '#2fc4b8', ior: 1.61, fire: 0, brilliance: 0.25, transparency: 0, cut: 'cabochon', veined: true },
  'lapis lazuli': { name: 'lapis lazuli', colour: '#1d3a86', ior: 1.5, fire: 0, brilliance: 0.25, transparency: 0, cut: 'cabochon', flecked: true },
  malachite: { name: 'malachite', colour: '#0f6b4a', ior: 1.65, fire: 0, brilliance: 0.3, transparency: 0, cut: 'cabochon', veined: true },
  jade: { name: 'jade', colour: '#1fa87a', ior: 1.66, fire: 0, brilliance: 0.3, transparency: 0.15, cut: 'cabochon' },
  coral: { name: 'coral', colour: '#f0705a', ior: 1.49, fire: 0, brilliance: 0.25, transparency: 0, cut: 'cabochon' },
};
const STONE_WORDS = [
  ['diamond', /diamonds?|brilliants?/], ['moissanite', /moissanites?/], ['cubic zirconia', /zircon(ia)?s?|\bcz\b/], ['glass crystal', /crystals?|rhinestones?|swarovski|strass/],
  ['ruby', /rub(y|ies)/], ['sapphire', /sapphires?/], ['emerald', /emeralds?/], ['tsavorite', /tsavorites?/], ['amethyst', /amethysts?/], ['citrine', /citrines?/], ['topaz', /topaz(es)?/],
  ['aquamarine', /aquamarines?/], ['garnet', /garnets?/], ['spinel', /spinels?/], ['peridot', /peridots?/], ['tanzanite', /tanzanites?/], ['amber', /amber/], ['opal', /opals?/], ['onyx', /onyx/],
  ['mother-of-pearl', /mother[- ]of[- ]pearl|\bmop\b|nacre/], ['pearl', /pearls?/], ['turquoise', /turquoise/], ['lapis lazuli', /lapis( lazuli)?/], ['malachite', /malachite/], ['jade', /jade/], ['coral', /coral/],
];
const LAB = /\blab(oratory)?[- ]?(grown|created|made)?\b|\bsynthetic\b|\bcreated\b/;
/**
 * The optics of a stone named in words ("pink sapphire", "lab-grown ruby", "natural diamond"), in an optional colour of its own.
 * Returns { key, name, said, colour, ior, fire, brilliance, transparency, lab, opaque, cut }.
 */
export function opticsOf(material, colour = '') {
  const m = String(material ?? '').toLowerCase();
  const key = STONE_WORDS.find(([, re]) => new RegExp(`\\b(?:${re.source})\\b`).test(m))?.[0] ?? null;
  const o = { ...(key ? GEM_OPTICS[key] : { name: m || 'stone', colour: '#eef6fb', ior: 1.6, fire: 0.4, brilliance: 0.6, transparency: 1 }) };
  const lab = LAB.test(m) && !/\bnatural\b/.test(m);
  let tone = '';
  if (key === 'sapphire') { tone = Object.keys(SAPPHIRE_COLOURS).find((c) => new RegExp(`\\b${c}\\b`).test(m)) ?? ''; if (tone) o.colour = SAPPHIRE_COLOURS[tone]; }
  if (key === 'topaz' && /\b(golden|imperial|yellow)\b/.test(m)) { o.colour = '#f0a63a'; tone = 'golden'; }
  if (key === 'diamond' && /\b(black)\b/.test(m)) { o.colour = '#17171b'; o.transparency = 0.1; tone = 'black'; }
  if (hexOf(colour)) o.colour = hexOf(colour);
  return { key: key ?? 'stone', ...o, said: `${tone && tone !== 'blue' ? `${tone} ` : ''}${o.name}`, lab, opaque: o.transparency < 0.2, cut: o.cut ?? 'round' };
}
/** The colours a stone is drawn in: deep (the dark facets), body, light (the lit facets), flash (a facet throwing the lamp back). */
function tones(o) {
  const c = o.colour, [h, s, l] = toHsl(c), ch = [1, 3, 5].map((k) => parseInt(c.slice(k, k + 2), 16)), white = lumaOf(c) > 0.8 && Math.max(...ch) - Math.min(...ch) < 40;
  if (white) return { white, deep: '#55626f', body: '#dfe8ef', light: '#ffffff', flash: '#ffffff', rim: '#7d8a96' };
  if (o.transparency < 0.2) return { white, deep: mixHex(c, '#000000', 0.38), body: c, light: mixHex(c, '#ffffff', 0.2 + 0.25 * o.brilliance), flash: mixHex(c, '#ffffff', 0.7), rim: mixHex(c, '#000000', 0.5) };
  const deep = fromHsl([h, Math.min(1, s * 1.1 + 0.05), Math.max(0.06, l * 0.34)]);
  return { white, deep, body: fromHsl([h, Math.min(1, s * 1.05), clamp(l, 0.2, 0.6)]), light: fromHsl([h, Math.min(1, s * 0.9 + 0.1), clamp(l + 0.3, 0.55, 0.86)]), flash: mixHex(c, '#ffffff', 0.86), rim: mixHex(deep, '#000000', 0.35) };
}
const toneAt = (T, b) => (b < 0.5 ? mixHex(T.deep, T.body, clamp(b * 2, 0, 1)) : b < 0.85 ? mixHex(T.body, T.light, (b - 0.5) / 0.35) : mixHex(T.light, T.flash, clamp((b - 0.85) / 0.15, 0, 1)));

// ───────────────────────── 3. the Front drawing ─────────────────────────

export const SETTINGS = { claw: 'Claw setting', bezel: 'Rub-over (bezel) setting', channel: 'Channel setting', flush: 'Flush (gypsy) setting', pave: 'Pavé, held by raised beads', none: 'No setting drawn' };
export const SETTING_IDS = Object.keys(SETTINGS);
/** The setting a stone takes when none was named, by where it sits and how it is cut. */
export function settingFor(host, cut, opaque = false) {
  if (cut === 'cabochon' || opaque) return 'bezel';
  if (host === 'markers') return CUTS[cut]?.step ? 'bezel' : 'claw';
  if (host === 'bezel') return CUTS[cut]?.step ? 'channel' : 'pave';
  if (host === 'dial') return 'pave';
  if (host === 'crown') return 'bezel';
  return 'flush'; // case side, lugs, strap, buckle
}
/** How it is said on the sheet and in the reply. */
export const settingSaid = (setting, host, metal = 'metal') => ({
  claw: `each held by four ${metal} claws over its own collet`, bezel: `each in a rub-over ${metal} collet`, channel: `channel-set edge to edge between two ${metal} rails`,
  flush: `flush-set into the ${host === 'lugs' ? 'lug tops' : host === 'flank' ? 'case wall' : 'metal'}, tables level with it`, pave: `pavé-set, each held by raised ${metal} beads`, none: 'setting to be agreed',
})[setting] ?? 'setting to be agreed';

const L = norm([-0.55, -0.65, 0.52]); // the lamp: up and to the left of the drawing, as everywhere else on it
const SPECTRUM = ['#ff5f6b', '#ffab45', '#fff27a', '#7dffa6', '#6fd2ff', '#b592ff'];
const pathOf = (pts) => `M${pts.map((p) => `${f(p[0])} ${f(p[1])}`).join('L')}Z`;
/** One convex polygon cut to the inside of another (both anticlockwise or both clockwise). */
function clipTo(poly, by) {
  let out = poly;
  const sign = by.reduce((s, p, i) => { const q = by[(i + 1) % by.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) >= 0 ? 1 : -1;
  for (let i = 0; i < by.length && out.length >= 3; i++) {
    const a = by[i], b = by[(i + 1) % by.length], side = (p) => sign * ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])), next = [];
    out.forEach((p, k) => { const q = out[(k + 1) % out.length], dp = side(p), dq = side(q); if (dp >= 0) next.push(p); if ((dp >= 0) !== (dq >= 0)) { const t = dp / (dp - dq); next.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); } });
    out = next;
  }
  return out;
}
const metalOf = (m) => { const base = hexOf(m?.base) || '#c9ccd2'; return { base, light: hexOf(m?.light) || mixHex(base, '#ffffff', 0.55), dark: hexOf(m?.dark) || mixHex(base, '#000000', 0.5) }; };

/**
 * One set stone for the Front drawing, centred on (0, 0), `w` wide (and `l` long when it is stretched to fill a band).
 * o: { id (unique in the drawing: its gradients carry it), cut, colour, stone (a name, or optics from opticsOf), w, l, rot (clock degrees the stone is
 *      turned by: the light stays where it is), seed, setting, metal: { base, light, dark }, shadow (false on a stone that is one of a packed field) }.
 * Returns SVG markup (a <g>). The same input always gives the same stone; another seed gives its neighbour.
 */
export function gemSvg(o) {
  const optics = typeof o.stone === 'object' && o.stone ? { ...o.stone, ...(hexOf(o.colour) && { colour: hexOf(o.colour) }) } : opticsOf(o.stone ?? 'diamond', o.colour);
  const cutId = optics.opaque && !CUTS[o.cut]?.step && o.cut !== 'princess' ? 'cabochon' : Object.hasOwn(CUTS, o.cut) ? o.cut : 'round';
  const S = cutSolid(cutId), T = tones(optics), M = metalOf(o.metal), id = String(o.id ?? 'gem'), seed = (o.seed ?? 0) | 0;
  const w = o.w ?? 1, sy = (o.l ? o.l / S.aspect : w), rot = o.rot ?? 0, cs = Math.cos(rad(rot)), sn = Math.sin(rad(rot));
  const setting = Object.hasOwn(SETTINGS, o.setting) ? o.setting : 'claw';
  // plan coordinates of the drawing: x right, y down (the solid's y is up), already turned
  const P = (p) => { const x = p[0] * w, y = -p[1] * sy; return [x * cs - y * sn, x * sn + y * cs]; };
  const N = (n) => { const x = n[0], y = -n[1]; return [x * cs - y * sn, x * sn + y * cs, n[2]]; };
  const grow = (pts, k, dx = 0, dy = 0) => pts.map((p) => [p[0] * k + dx, p[1] * k + dy]);
  const outline = S.outline.map(P), half = Math.max(w, sy * S.aspect) / 2, lean = Math.min(w, sy * S.aspect);
  let s = '', defs = '';
  const grad = (name, x1, y1, x2, y2, stops) => { defs += `<linearGradient id="${id}${name}" gradientUnits="userSpaceOnUse" x1="${f(x1)}" y1="${f(y1)}" x2="${f(x2)}" y2="${f(y2)}">${stops.map(([at, c, a]) => `<stop offset="${at}" stop-color="${c}"${a == null ? '' : ` stop-opacity="${a}"`}/>`).join('')}</linearGradient>`; return `url(#${id}${name})`; };
  const metalFill = () => grad('m', -half * 1.1, -half * 1.2, half * 1.1, half * 1.2, [[0, M.light], [0.42, M.base], [0.62, mixHex(M.base, M.dark, 0.45)], [1, M.dark]]);
  // the shadow the stone and its setting throw on what they stand on
  if (o.shadow !== false && setting !== 'flush' && setting !== 'channel') {
    defs += `<radialGradient id="${id}s"><stop offset=".55" stop-color="#000" stop-opacity=".42"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>`;
    s += `<path d="${pathOf(grow(outline, setting === 'bezel' ? 1.5 : 1.34, lean * 0.07, lean * 0.1))}" fill="url(#${id}s)"/>`;
  }
  // the metal under and around the stone
  const edge = `stroke="${M.dark}" stroke-width="${f(lean * 0.022)}" stroke-linejoin="round"`;
  if (setting === 'bezel') {
    const mf = metalFill();
    s += `<path d="${pathOf(grow(outline, 1.27))}" fill="${mf}" ${edge}/><path d="${pathOf(grow(outline, 1.17))}" fill="none" stroke="${M.light}" stroke-width="${f(lean * 0.03)}" opacity=".7" stroke-linejoin="round"/><path d="${pathOf(grow(outline, 1.05))}" fill="${M.dark}"/>`;
  } else if (setting === 'flush') {
    // a seat cut into the metal: its far wall catches the light, its near wall is in shadow
    s += `<path d="${pathOf(grow(outline, 1.2))}" fill="${grad('m', half, half * 1.1, -half, -half * 1.1, [[0, M.light], [0.5, M.base], [1, M.dark]])}"/><path d="${pathOf(grow(outline, 1.07))}" fill="${mixHex(M.dark, '#000000', 0.45)}"/>`;
  } else if (setting === 'channel') {
    const mf = metalFill(), e = S.aspect / 2;
    for (const side of [-1, 1]) s += `<path d="${pathOf([[-0.56, side * e - 0.02 * side], [0.56, side * e - 0.02 * side], [0.56, side * (e + 0.2)], [-0.56, side * (e + 0.2)]].map((p) => P([p[0], p[1]])))}" fill="${mf}" ${edge}/>`;
    s += `<path d="${pathOf(grow(outline, 1.04))}" fill="${mixHex(M.dark, '#000000', 0.5)}"/>`;
  } else if (setting === 'pave') {
    s += `<path d="${pathOf(grow(outline, 1.1))}" fill="${mixHex(M.dark, '#000000', 0.3)}"/>`;
  } else if (setting === 'claw') {
    s += `<path d="${pathOf(grow(outline, 1.12))}" fill="${metalFill()}" ${edge}/><path d="${pathOf(grow(outline, 1.035))}" fill="${mixHex(M.dark, '#000000', 0.4)}"/>`;
  }
  // ---- the stone ----
  if (S.dome) {
    const r = w / 2, hl = [-r * 0.36, -r * 0.4];
    defs += `<radialGradient id="${id}d" cx="${f(r * 0.24)}" cy="${f(r * 0.3)}" r="${f(r * 1.25)}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="${optics.transparency > 0.2 ? T.light : mixHex(T.body, T.light, 0.5)}"/><stop offset=".5" stop-color="${T.body}"/><stop offset="1" stop-color="${T.deep}"/></radialGradient>`;
    s += `<circle r="${f(r)}" fill="url(#${id}d)" stroke="${T.rim}" stroke-width="${f(w * 0.03)}"/>`;
    if (optics.play) for (let k = 0; k < 9; k++) { const a = hash(seed, k) * 6.283, d = Math.sqrt(hash(seed, k + 40)) * r * 0.72; s += `<ellipse cx="${f(Math.cos(a) * d)}" cy="${f(Math.sin(a) * d)}" rx="${f(r * (0.16 + 0.2 * hash(seed, k + 80)))}" ry="${f(r * (0.08 + 0.1 * hash(seed, k + 90)))}" transform="rotate(${Math.round(hash(seed, k + 60) * 180)} ${f(Math.cos(a) * d)} ${f(Math.sin(a) * d)})" fill="${SPECTRUM[Math.floor(hash(seed, k + 20) * 6)]}" opacity="${f(0.3 + 0.3 * hash(seed, k + 30))}"/>`; }
    if (optics.pearl) s += `<ellipse cx="${f(r * 0.2)}" cy="${f(r * 0.28)}" rx="${f(r * 0.55)}" ry="${f(r * 0.3)}" transform="rotate(-38)" fill="#f7b8d8" opacity=".3"/><ellipse cx="${f(-r * 0.25)}" cy="${f(r * 0.1)}" rx="${f(r * 0.4)}" ry="${f(r * 0.2)}" transform="rotate(-38)" fill="#9fe8e0" opacity=".28"/>`;
    if (optics.veined) for (let k = 0; k < 3; k++) { const a = hash(seed, k + 5) * 6.283, b2 = a + 2 + hash(seed, k + 9) * 2; s += `<path d="M${f(Math.cos(a) * r * 0.9)} ${f(Math.sin(a) * r * 0.9)}Q${f((hash(seed, k + 13) - 0.5) * r)} ${f((hash(seed, k + 17) - 0.5) * r)} ${f(Math.cos(b2) * r * 0.9)} ${f(Math.sin(b2) * r * 0.9)}" fill="none" stroke="${T.deep}" stroke-width="${f(w * 0.022)}" opacity=".55"/>`; }
    if (optics.flecked) for (let k = 0; k < 7; k++) { const a = hash(seed, k) * 6.283, d = Math.sqrt(hash(seed, k + 40)) * r * 0.8; s += `<circle cx="${f(Math.cos(a) * d)}" cy="${f(Math.sin(a) * d)}" r="${f(w * 0.022)}" fill="#e7c765" opacity=".85"/>`; }
    // the lamp on the dome, and the light that comes round the far edge
    s += `<path d="M${f(r * 0.3)} ${f(r * 0.86)}A${f(r * 0.9)} ${f(r * 0.9)} 0 0 0 ${f(r * 0.86)} ${f(r * 0.3)}" fill="none" stroke="#fff" stroke-width="${f(w * 0.05)}" stroke-linecap="round" opacity="${optics.transparency > 0.2 ? 0.5 : 0.22}"/>`
      + `<ellipse cx="${f(hl[0])}" cy="${f(hl[1])}" rx="${f(r * 0.34)}" ry="${f(r * 0.17)}" transform="rotate(-40 ${f(hl[0])} ${f(hl[1])})" fill="#fff" opacity=".82"/><circle cx="${f(-r * 0.05)}" cy="${f(-r * 0.62)}" r="${f(r * 0.06)}" fill="#fff" opacity=".7"/>`;
  } else {
    const contrast = 0.35 + 0.55 * optics.brilliance, clear = optics.transparency;
    s += `<path d="${pathOf(outline)}" fill="${T.body}" stroke="${T.rim}" stroke-width="${f(lean * 0.03)}" stroke-linejoin="round"/>`;
    const table = S.table.map(P), flashes = [];
    // the crown: every facet is its own small mirror
    S.facets.forEach((q, i) => {
      if (q.n[2] <= 1e-6 || q.kind === 'table') return;
      const n = N(q.n), lit = n[0] * L[0] + n[1] * L[1], r = hash(seed, i);
      let b = 0.5 + lit * 0.95 * contrast + (r - 0.5) * 0.62 * contrast + (q.kind === 'star' ? 0.08 : q.kind === 'upper' ? (i % 2 ? 0.1 : -0.12) * contrast : q.kind === 'step' ? 0.05 : 0);
      if (r > 0.9 && lit > -0.2) b = 0.97; // a facet that throws the lamp straight back
      if (r < 0.1 && clear > 0.5) b = Math.min(b, 0.12); // and one that shows the dark of the room
      const pts = q.pts.map(P);
      s += `<path d="${pathOf(pts)}" fill="${toneAt(T, clamp(b, 0, 1))}"/>`;
      if (optics.fire > 0.25 && hash(seed, i + 500) > 1 - 0.1 * optics.fire - (T.white ? 0.08 : 0)) flashes.push([pts, hash(seed, i + 900)]);
    });
    // the table: a window onto the pavilion, whose facets stand as a star of light and dark
    s += `<path d="${pathOf(table)}" fill="${toneAt(T, 0.56)}"/>`;
    if (clear > 0.2) {
      const k = S.cut === 'round' || S.cut === 'oval' || S.cut === 'pear' || S.cut === 'marquise' ? 0.7 : 0.82;
      S.facets.forEach((q, i) => {
        if (q.n[2] >= -1e-6) return;
        const r = hash(seed + 7, i), b = q.kind === 'pavilion' ? (T.white ? 0.1 + 0.5 * r : 0.16 + 0.5 * r) : 0.42 + 0.56 * r;
        const pts = clipTo(q.pts.map((p) => P([p[0] * k, p[1] * k])), table);
        if (pts.length >= 3) s += `<path d="${pathOf(pts)}" fill="${toneAt(T, clamp(0.5 + (b - 0.5) * (0.6 + 0.4 * clear) * (0.7 + 0.5 * optics.brilliance), 0, 1))}"/>`;
      });
    }
    // the lamp lying across the table
    const [tx, ty] = [L[0], L[1]].map((v) => v / Math.hypot(L[0], L[1])), tr = Math.max(...table.map((p) => Math.hypot(p[0], p[1])));
    s += `<path d="${pathOf(table)}" fill="${grad('t', tx * tr, ty * tr, -tx * tr * 0.4, -ty * tr * 0.4, [[0, '#fff', clear > 0.2 ? 0.62 : 0.4], [0.45, '#fff', 0.1], [1, '#fff', 0]])}"/>`;
    s += `<path d="${pathOf(table)}" fill="none" stroke="${T.flash}" stroke-width="${f(lean * 0.012)}" opacity=".55" stroke-linejoin="round"/>`;
    // fire: a few facets throw a colour of the spectrum
    for (const [pts, r] of flashes.slice(0, 4)) s += `<path d="${pathOf(pts)}" fill="${T.white ? SPECTRUM[Math.floor(r * 6)] : mixHex(T.flash, SPECTRUM[Math.floor(r * 6)], 0.35)}" opacity="${f(T.white ? 0.5 : 0.6)}"/>`;
    // the girdle: a dark line where the stone meets its seat, a bright one where it faces the lamp
    const litEdge = outline.filter((p) => (p[0] * L[0] + p[1] * L[1]) / (Math.hypot(p[0], p[1]) || 1) > 0.45);
    if (litEdge.length > 1 && !CUTS[S.cut].step) s += `<path d="M${litEdge.map((p) => `${f(p[0] * 0.985)} ${f(p[1] * 0.985)}`).join('L')}" fill="none" stroke="#fff" stroke-width="${f(lean * 0.022)}" opacity=".6" stroke-linecap="round"/>`;
    // a glint: the one point of pure light that makes a stone look alive
    const corners = table.map((p, i) => [p, p[0] * L[0] + p[1] * L[1] + 0.25 * tr * hash(seed, i + 300)]).sort((a, b) => b[1] - a[1]);
    const glint = (p, r) => `<path d="M${f(p[0])} ${f(p[1] - r)}Q${f(p[0])} ${f(p[1])} ${f(p[0] + r)} ${f(p[1])}Q${f(p[0])} ${f(p[1])} ${f(p[0])} ${f(p[1] + r)}Q${f(p[0])} ${f(p[1])} ${f(p[0] - r)} ${f(p[1])}Q${f(p[0])} ${f(p[1])} ${f(p[0])} ${f(p[1] - r)}Z" fill="#fff"/>`;
    if (corners.length && optics.brilliance > 0.4) { s += glint(corners[0][0], lean * (0.1 + 0.06 * optics.brilliance)); if (T.white || optics.fire > 0.55) { const far = outline[Math.floor(hash(seed, 77) * outline.length)]; s += glint([far[0] * 0.72, far[1] * 0.72], lean * 0.07); } }
  }
  // ---- what holds it, over the girdle ----
  const support = (deg) => { const d = [Math.sin(rad(deg + rot)), -Math.cos(rad(deg + rot))]; return outline.reduce((best, p) => (p[0] * d[0] + p[1] * d[1] > best[0] * d[0] + best[1] * d[1] ? p : best), outline[0]); };
  const bead = (p, r, k = 1) => `<circle cx="${f(p[0])}" cy="${f(p[1])}" r="${f(r)}" fill="${M.base}" stroke="${M.dark}" stroke-width="${f(r * 0.22)}"/><circle cx="${f(p[0] - r * 0.3)}" cy="${f(p[1] - r * 0.34)}" r="${f(r * 0.42 * k)}" fill="${M.light}"/>`;
  if (setting === 'claw') {
    const at = { pear: [0, 125, 235], marquise: [0, 180, 62, 118, 242, 298] }[S.cut] ?? (S.cut === 'oval' ? [38, 142, 218, 322] : [45, 135, 225, 315]);
    for (const deg of at) {
      const p = support(deg), d = Math.hypot(p[0], p[1]) || 1, u = [p[0] / d, p[1] / d], r = lean * 0.12;
      const tip = [p[0] - u[0] * r * 1.9, p[1] - u[1] * r * 1.9], c = [p[0] + u[0] * r * 0.25, p[1] + u[1] * r * 0.25], v = [-u[1], u[0]];
      // a claw: a round shoulder outside the girdle, drawn to a point over the crown
      s += `<path d="${pathOf([[c[0] + v[0] * r * 0.9, c[1] + v[1] * r * 0.9], tip, [c[0] - v[0] * r * 0.9, c[1] - v[1] * r * 0.9]])}" fill="${mixHex(M.base, M.dark, 0.25)}" stroke="${M.dark}" stroke-width="${f(r * 0.18)}" stroke-linejoin="round"/>${bead(c, r)}`;
    }
  } else if (setting === 'pave') {
    for (const deg of [45, 135, 225, 315]) { const p = support(deg), d = Math.hypot(p[0], p[1]) || 1; s += bead([p[0] * (1 + (lean * 0.07) / d), p[1] * (1 + (lean * 0.07) / d)], lean * 0.1); }
  } else if (setting === 'bezel') {
    s += `<path d="${pathOf(grow(outline, 1.02))}" fill="none" stroke="${M.dark}" stroke-width="${f(lean * 0.02)}" opacity=".7" stroke-linejoin="round"/>`;
  }
  return `<g${o.attrs ? ` ${o.attrs}` : ''} data-stone="${optics.said ?? optics.name ?? ''}" data-colour="${optics.colour}">${defs}${s}</g>`; // the stone's own colour is written on it: every facet is a shade of it
}
/** The same, as a definition for <use>: drawn at width 1, unturned. */
export const gemDef = (id, o) => gemSvg({ ...o, id, w: 1, l: 0, rot: 0, attrs: `id="${id}"` });

// ───────────────────────── 4. layouts, and the sentence that asks for them ─────────────────────────

/** Twelve stones whose colours run once round the spectrum and close on themselves, from 12 o'clock clockwise. */
export const RAINBOW = ['ruby', 'orange sapphire', 'citrine', 'yellow sapphire', 'peridot', 'tsavorite', 'emerald', 'aquamarine', 'topaz', 'blue sapphire', 'amethyst', 'pink sapphire'];
/** Sapphire blues from ice at 12 to royal at 6 and back: a graduated dial. */
export const BLUES = Array.from({ length: 12 }, (_, h) => { const t = 0.5 - 0.5 * Math.cos((h / 12) * 2 * Math.PI), stops = [SAPPHIRE_COLOURS.ice, SAPPHIRE_COLOURS.cornflower, SAPPHIRE_COLOURS.blue, SAPPHIRE_COLOURS.royal], k = Math.min(2.999, t * 3); return mixHex(stops[Math.floor(k)], stops[Math.floor(k) + 1], k % 1); });
export const LAYOUTS = {
  rainbow: { name: 'Rainbow', chip: 'A rainbow of stones at the hours', said: 'a rainbow that runs clockwise from 12' },
  tutti: { name: 'Tutti-frutti', chip: 'Tutti-frutti: rubies, emeralds and sapphires', said: 'tutti-frutti: rubies at 12, 3, 6 and 9, an emerald and a sapphire between each pair' },
  blues: { name: 'Graduated sapphires', chip: 'Graduated blue sapphires', said: 'sapphires graduated from ice blue at 12 to royal blue at 6 and back' },
  baguette: { name: 'Baguettes and brilliants', chip: 'Baguette diamonds, brilliants at the quarters', said: 'baguette diamonds pointing to the centre, with a larger brilliant at 12, 3, 6 and 9' },
  diamonds: { name: 'Diamonds', chip: 'Diamonds at every hour', said: 'a brilliant-cut diamond at every hour' },
  hero: { name: 'A single stone at 12', chip: 'A single ruby at 12', said: 'one stone at 12' },
  solid: { name: 'One stone throughout', chip: '', said: '' },
  sequence: { name: 'Your stones in turn', chip: '', said: '' },
};
/** The stone and colour of the item at `index` of `count` (for hour markers: the hour, 0 for 12, of 12), from a detail's lists. */
export function stoneAt(m, index, count) {
  const names = Array.isArray(m.stones) ? m.stones : [], cols = Array.isArray(m.colours) ? m.colours : [];
  const len = Math.max(names.length, cols.length);
  if (!len) return null;
  const k = m.host === 'markers' ? (len >= 12 ? index % len : index % len) : Math.min(len - 1, Math.floor((index / Math.max(1, count)) * len));
  const name = names.length ? names[k % names.length] : m.material;
  const lone = names.length === len ? '' : cols[k % cols.length];
  return { name, colour: lone || opticsOf(name, names.length === cols.length ? cols[k] : '').colour };
}
const plural = (name, n) => (n === 1 ? name : /[^aeiou]y$/.test(name) ? `${name.slice(0, -1)}ies` : /(z|x|s|ch|sh)$/.test(name) ? `${name}es` : `${name}s`);
const listed = (items) => (items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`);
const COUNT = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
/** In words, the stones of a mixed run: "4 rubies, 4 emeralds and 4 sapphires". `items` carry `stone`. */
export function stonesSaid(items) {
  const tally = new Map();
  for (const it of items) if (it.stone) tally.set(it.stone, (tally.get(it.stone) ?? 0) + 1);
  return listed([...tally].map(([name, n]) => `${n} ${plural(opticsOf(name).said, n)}`));
}
const metalWord = (design) => { const m = String(design?.caseMaterial ?? ''); if (design?.coating === 'pvd-gold') return 'gold-tone'; if (design?.coating === 'pvd-rose') return 'rose-gold-tone'; if (design?.coating === 'dlc-black') return 'black'; return /rose/.test(m) ? 'rose-gold' : /white/.test(m) ? 'white-gold' : /gold/.test(m) ? 'yellow-gold' : /platinum/.test(m) ? 'platinum' : /titanium/.test(m) ? 'titanium' : /bronze/.test(m) ? 'bronze' : /ceramic|carbon/.test(m) ? 'white-metal' : 'steel'; };

const HOURS_WORD = /\b(hour[- ]?markers?|markers?|indices|index(?:es)?|hours?|dots?|batons?|numerals?|numbers|o[’']?clock|quarters?)\b|\bat (?:the )?(?:12|twelve)\b/;
const GENERIC = /\b(jewels?|jewell?ery|gem ?stones?|gems?|precious stones?|stones?)\b/g;
const COLOURFUL = /\b(colou?rful|multi[- ]?colou?r(?:ed)?|colou?red|(?:different|many|mixed|various|all the) colou?rs?|rainbow|tutti[- ]?frutti)\b/;
const CUT_WORDS = [['emerald', /\bemerald[- ]cut\b/], ['baguette', /\bbaguettes?(?:[- ]cut)?\b/], ['princess', /\bprincess(?:[- ]cut)?\b|\bsquare[- ]cut\b/], ['oval', /\bovals?\b/], ['pear', /\bpear(?:[- ]shaped?)?\b|\bteardrops?\b/], ['marquise', /\bmarquises?\b|\bnavettes?\b/], ['cabochon', /\bcabochons?\b/], ['round', /\bbrilliant[- ]cut\b|\bround\b/]];
const SETTING_WORDS = [['claw', /\b(?:claws?|prongs?)(?:[- ]set(?:ting)?)?\b/], ['bezel', /\brub[- ]?over\b|\bbezel[- ]set(?:ting)?\b|\bcollets?\b|\bchatons?\b/], ['flush', /\bflush(?:[- ]set(?:ting)?)?\b|\bgypsy\b/], ['channel', /\bchannel(?:[- ]set(?:ting)?)?\b/], ['pave', /\bpav[eé](?:[- ]set(?:ting)?)?\b/]];
const NATURAL = /\b(natural|mined|earth[- ]mined)\b/;
const FILLER = new Set(('replace swap change turn make set put add give use have want would like love please instead rather the a an and or of with by to in on at as for into it its them these those this that each every all my our me i id we can could you be is are was were so but not just only also too now then again more still please kindly real proper genuine actual true beautiful lovely nice some few ones one hour hours marker markers place position positions dial watch face around round along clockwise settings setting set stones stone size sized mm big bigger larger large small smaller tiny little different instead keep them back other others rest where there here up out from than no dont do does want wants look looks looking like liked it’s its thats that’s let lets us go for try show see give put get got need needs very really quite much many lot lots bit new way ways').split(' '));

/** Read a detail list from a design (stored as JSON text or as a list). */
const detailsOf = (design) => { const v = design?.details; if (Array.isArray(v)) return v; try { const l = JSON.parse(String(v || '[]')); return Array.isArray(l) ? l : []; } catch { return []; } };

/**
 * A sentence that asks for stones at the hours ("replace the dots with real colourful jewels", "rubies, sapphires and emeralds as the hour markers",
 * "a ruby at 12", "rainbow bezel"), or that changes the stones this reader set last time ("natural stones", "in rub-over settings", a chip).
 * Returns null when the sentence is not only that (another reader then takes it), else
 * { patch: { details, gem? }, layout, did, message, short, chips }. Nothing but the stones (and what they replace) is in the patch.
 * `opts.place(patch)` may return the measured details of the patched design, so the reply can count what was really set.
 */
export function jewelWish(brief, base, opts = {}) {
  const w = String(brief ?? '').toLowerCase().replace(/[’`]/g, "'").replace(/\s+/g, ' ').trim();
  if (!w || !base || w.length > 200 || /["“”]/.test(w)) return null;
  const all = detailsOf(base);
  const mineAt = all.findIndex((m) => m?.kind === 'stones' && m.layout && (m.host === 'markers' || m.host === 'bezel'));
  const mine = mineAt >= 0 ? all[mineAt] : null;
  // what the sentence names
  let rest = ` ${w} `;
  const take = (re) => { const m = rest.match(re); if (m) rest = rest.replace(re, ' '); return m; };
  let cut = ''; for (const [id, re] of CUT_WORDS) if (take(new RegExp(re.source, 'g'))) cut ||= id;
  let setting = ''; for (const [id, re] of SETTING_WORDS) if (id !== 'bezel' || !/\bbezel\b(?![- ]set)/.test(rest) || /rub|collet|chaton|bezel[- ]set/.test(rest)) { if (take(new RegExp(re.source, 'g'))) setting ||= id; }
  const natural = Boolean(take(new RegExp(NATURAL.source, 'g'))), lab = Boolean(take(new RegExp(`${LAB.source}|\\bman[- ]made\\b`, 'g')));
  const named = [];
  for (const [key, re] of STONE_WORDS) {
    const each = new RegExp(`\\b((?:${Object.keys(SAPPHIRE_COLOURS).join('|')}|golden|black)\\s+)?(?:${re.source})\\b`, 'g');
    for (const m of rest.matchAll(each)) named.push([m.index, key === 'sapphire' || key === 'topaz' || key === 'diamond' ? `${(m[1] ?? '').trim()} ${key}`.trim() : key]);
    rest = rest.replace(each, ' ');
  }
  named.sort((a, b) => a[0] - b[0]);
  const stones = [...new Set(named.map(([, n]) => n))];
  const colourful = Boolean(take(new RegExp(COLOURFUL.source, 'g'))), tutti = /tutti/.test(w), rainbow = /rainbow/.test(w);
  const graduated = Boolean(take(/\b(graduated|graded|gradient|ombr[eé]|shades of(?: blue)?|light to dark|blues)\b/g));
  const generic = Boolean(take(GENERIC));
  const onBezel = /\bbezel\b/.test(rest) && Boolean(take(/\b(?:around |round |on |along )?(?:the )?bezel\b/g));
  const twelve = /\bat (?:the )?(?:12|twelve)\b(?!\s*,|\s*and|\s*3)/.test(rest), quarters = /\bquarters?\b|12, ?3, ?6,? ?(?:and )?9/.test(rest);
  const atHours = Boolean(take(new RegExp(HOURS_WORD.source, 'g'))) || twelve || quarters;
  take(/\b(?:12|twelve|3|6|9|three|six|nine)\b/g); take(/\bat\b/g);
  const bigger = /\b(bigger|larger)\b/.test(w), smaller = /\b(smaller|tinier)\b/.test(w), hero = /\b(single|hero|solitaire|just one|only one)\b/.test(w); take(/\b(single|hero|solitaire)\b/g);
  // anything else in the sentence belongs to another reader
  const left = rest.replace(/[^a-z'’\- ]/g, ' ').split(/\s+/).filter((t) => t.length > 1 && !FILLER.has(t.replace(/'/g, '')));
  if (left.length) return null;
  const tweak = Boolean(mine) && !stones.length && !colourful && !graduated && !atHours && !onBezel && (natural || lab || Boolean(cut) || Boolean(setting) || bigger || smaller) && w.split(' ').length <= 8; // the stones already set, changed
  const about = !tweak && (stones.length || generic || colourful || graduated);
  const chipSaid = Object.entries(LAYOUTS).find(([, l]) => l.chip && l.chip.toLowerCase() === w)?.[0];
  if (!chipSaid && !(about && (atHours || onBezel || (mine && !/\b(lugs?|crown|strap|buckle|case|side|hands?)\b/.test(w)))) && !tweak) return null;
  const host = onBezel ? 'bezel' : chipSaid ? 'markers' : atHours ? 'markers' : mine?.host ?? 'markers';
  const origin = natural ? 'natural' : lab ? 'lab' : mine?.origin ?? 'lab', assumed = !natural && !lab && !mine?.origin;
  const withOrigin = (name) => (opticsOf(name).opaque || /crystal|zirconia|moissanite/.test(name) ? name : `${origin === 'natural' ? 'natural' : 'lab-grown'} ${name}`).slice(0, 30);
  // which layout
  const onlyDiamond = stones.length === 1 && /diamond/.test(stones[0]);
  let layout = chipSaid ?? (tutti ? 'tutti' : rainbow || (colourful && !stones.length) ? 'rainbow' : graduated && (!stones.length || /sapphire/.test(stones[0])) ? 'blues'
    : cut === 'baguette' && host === 'markers' && (!stones.length || onlyDiamond) && !twelve ? 'baguette' : stones.length >= 2 ? 'sequence' : stones.length === 1 ? (twelve || hero ? 'hero' : 'solid') : generic ? (twelve || hero ? 'hero' : 'diamonds') : null);
  if (tweak && !chipSaid) layout = mine.layout; // only the origin, the cut, the setting or the size was said
  if (!layout || !Object.hasOwn(LAYOUTS, layout)) return null;
  if (host === 'bezel' && layout !== 'rainbow') return null; // on the bezel only the rainbow is this reader's; any other run of stones there is the free-design reader's
  if (stones.length === 3 && ['ruby', 'emerald', 'sapphire'].every((n) => stones.some((s) => s.endsWith(n))) && layout === 'sequence') layout = 'tutti';
  const D = Number(base.caseDiameter) || 40, keepSize = mine && mine.host === host && mine.size ? mine.size : 0;
  let size = keepSize || Math.round(clamp(D * 0.063, 2.0, 2.5) * 10) / 10;
  if (bigger) size = Math.min(2.5, Math.round(size * 1.15 * 10) / 10); if (smaller) size = Math.max(1.2, Math.round(size * 0.87 * 10) / 10);
  const one = (o) => ({ kind: 'stones', host, cut: cut || 'round', pattern: 'solid', size, graded: host === 'markers', layout, origin, ...(setting && { setting }), ...(host === 'markers' && { where: 'all' }), ...o });
  const again = tweak && !chipSaid;
  let made;
  if (again) made = all.filter((m) => m?.kind === 'stones' && m.layout === mine.layout && m.host === mine.host).map((m) => ({ ...m, origin, size: m.cut === 'baguette' ? m.size : size, ...(cut && m.cut !== 'baguette' && { cut }), ...(setting && { setting }), material: withOrigin(String(m.material).replace(/^(natural|lab-grown|laboratory)\s+/, '')) }));
  else if (layout === 'rainbow') made = [one({ material: withOrigin('sapphire'), stones: RAINBOW, colour: opticsOf('ruby').colour, ...(host === 'bezel' && { cut: cut || 'baguette', size: 0, count: 0 }) })];
  else if (layout === 'tutti') made = [one({ material: withOrigin('ruby'), stones: ['ruby', 'emerald', 'blue sapphire'], colour: opticsOf('ruby').colour })];
  else if (layout === 'blues') made = [one({ material: withOrigin('sapphire'), stones: Array(12).fill('sapphire'), colours: BLUES, colour: BLUES[0], pattern: 'sequence' })];
  else if (layout === 'baguette') made = [one({ material: withOrigin('diamond'), cut: 'baguette', where: 'others', colour: GEM_OPTICS.diamond.colour, size: Math.round(size * 1.25 * 10) / 10, graded: false }), one({ material: withOrigin('diamond'), cut: 'round', where: 'quarters', colour: GEM_OPTICS.diamond.colour, size: Math.min(2.5, Math.round(size * 1.2 * 10) / 10), graded: false })];
  else if (layout === 'diamonds') made = [one({ material: withOrigin('diamond'), colour: GEM_OPTICS.diamond.colour })];
  else if (layout === 'hero') { const name = stones[0] ?? 'ruby'; made = [one({ material: withOrigin(name), colour: opticsOf(name).colour, where: 'twelve', size: Math.min(2.5, Math.round(size * 1.25 * 10) / 10), graded: false, ...(opticsOf(name).opaque && { cut: 'cabochon' }) })]; }
  else if (layout === 'solid') { const name = stones[0]; made = [one({ material: withOrigin(name), colour: opticsOf(name).colour, ...(quarters && { where: 'quarters' }), ...(opticsOf(name).opaque && { cut: 'cabochon' }) })]; }
  else made = [one({ material: withOrigin(stones[0]), stones, colour: opticsOf(stones[0]).colour })];
  // what gives way: stones and inlays that stood in the same place (a single stone at 12 only displaces one that stood at 12)
  const partial = made.every((m) => m.where === 'twelve' || m.where === 'quarters');
  const kept = all.filter((m) => !(m && (m.kind === 'stones' || m.kind === 'inlay') && m.host === host && (!partial || (m.kind === 'stones' && m.where === made[0].where) || m.layout)));
  const patch = { details: JSON.stringify([...kept, ...made]) };
  if (host === 'markers' && base.gem && base.gem !== 'none' && base.gemSetting === 'indices' && !partial) patch.gem = 'none';
  if (host === 'bezel' && ['dive', 'gmt', 'tachymeter', 'fluted', 'coin'].includes(base.bezel)) patch.bezel = 'gemset';
  if (host === 'bezel' && base.gem && base.gem !== 'none' && base.gemSetting !== 'indices' && base.gemSetting !== 'pave') patch.gem = 'none';
  // ---- the reply ----
  const measured = (() => { try { return opts.place?.(patch) ?? null; } catch { return null; } })();
  const placed = measured ? measured.filter((p) => p.kind === 'stones' && p.layout === layout && p.host === host) : null;
  const n = placed ? placed.reduce((s, p) => s + (p.n ?? 0), 0) : null, hoursSet = placed ? placed.flatMap((p) => p.items.map((it) => it.hour)).filter(Boolean) : [];
  const missing = host === 'markers' && placed && !partial ? [...Array(12).keys()].map((h) => h || 12).filter((h) => !hoursSet.includes(h)) : [];
  const first = made[0], metal = metalWord(base), usedSetting = first.setting || settingFor(host, first.cut, opticsOf(first.material).opaque);
  const was = { dots: 'dots', batons: 'batons', arabic: 'numerals', roman: 'numerals', none: '' }[base.markers] ?? 'hour markers';
  const names = layout === 'rainbow' ? RAINBOW : layout === 'tutti' ? ['ruby', 'emerald', 'blue sapphire'] : first.stones?.length && layout !== 'blues' ? first.stones : null;
  const what = host === 'bezel' && layout === 'rainbow' ? `${first.cut === 'baguette' ? 'baguette-cut' : 'brilliant-cut'} stones right round the bezel, their colours running once through the rainbow (${listed(RAINBOW)})`
    : host === 'bezel' ? `${first.cut === 'baguette' ? 'baguette-cut' : 'brilliant-cut'} ${names ? `stones (${listed(names)})` : opticsOf(first.material).said.replace(/y$/, 'ie').concat('s')} right round the bezel` // the stones that are set, by name: a diamond bezel is never called a rainbow
    : layout === 'rainbow' ? `a rainbow of real stones at the hours, clockwise from 12: ${listed(names)}`
      : layout === 'tutti' ? `tutti-frutti at the hours: a ruby at 12, 3, 6 and 9, with an emerald and a blue sapphire between each pair`
        : layout === 'blues' ? 'sapphires at the hours, graduated from ice blue at 12 to royal blue at 6 and back'
          : layout === 'baguette' ? 'baguette-cut diamonds at the hours, each pointing to the centre, with a larger brilliant at 12, 3, 6 and 9'
            : layout === 'diamonds' ? 'a brilliant-cut diamond at every hour'
              : layout === 'hero' ? `one ${CUTS[first.cut].said} ${opticsOf(first.material).said} at 12, ${first.size} mm`
                : layout === 'solid' ? `${first.where === 'quarters' ? `${CUTS[first.cut].said} ${plural(opticsOf(first.material).said, 2)} at 12, 3, 6 and 9` : `a ${CUTS[first.cut].said} ${opticsOf(first.material).said} at every hour`}`
                  : `${listed(names.map((s) => plural(opticsOf(s).said, 2)))} in turn at the hours, starting with a ${opticsOf(names[0]).said} at 12`;
  const big = Math.round(Math.min(size * 1.22, Math.max(size, 2.6)) * 10) / 10;
  const sizes = layout === 'hero' || host === 'bezel' || layout === 'baguette' ? '' : first.graded && !partial ? ` Each stone is ${size} mm across, and ${big} mm at 12, 3, 6 and 9 so the quarters read first.` : ` Each stone is ${size} mm across.`;
  const it = layout === 'hero';
  const held = ` ${{ claw: `${it ? 'It' : 'Each'} is held by four ${metal} claws over its own collet`, bezel: `${it ? 'It' : 'Each'} sits in its own rub-over ${metal} collet`, channel: `They are channel-set edge to edge between two ${metal} rails`, flush: `${it ? 'It is' : 'They are'} flush-set, the table level with the metal`, pave: `They are pavé-set, each held by raised ${metal} beads`, none: 'The setting is to be agreed' }[usedSetting]}.`;
  const gave = host === 'markers' && was && !partial ? ` The ${was} give way to them${missing.length ? `; ${listed(missing.map(String))} o’clock ${missing.length === 1 ? 'stays' : 'stay'} with what already stands there, so ${COUNT[n] ?? n} stones are set` : ''}.` : host === 'markers' && partial && was ? ` The other hours keep their ${was}.` : '';
  const born = opticsOf(first.material).opaque ? '' : assumed ? ' I drew them as lab-grown stones, which are the same stones to the eye and to a tester; say “natural stones” for mined ones.'.replace('them as lab-grown stones', layout === 'hero' ? 'it as a lab-grown stone' : 'them as lab-grown stones').replace('are the same stones', layout === 'hero' ? 'is the same stone' : 'are the same stones').replace('mined ones', layout === 'hero' ? 'a mined one' : 'mined ones') : ` ${layout === 'hero' ? 'It is' : 'They are'} ${origin === 'natural' ? 'natural, mined' : 'lab-grown'} ${layout === 'hero' ? 'stone' : 'stones'}${natural || lab ? ', as you asked' : ', as before'}.`;
  const changed = [natural && 'natural, mined stones', lab && 'lab-grown stones', cut && `${CUTS[cut].said}`, setting && { claw: 'held by claws', bezel: 'in rub-over collets', channel: 'channel-set', flush: 'flush-set', pave: 'pavé-set' }[setting], (bigger || smaller) && `${size} mm across`].filter(Boolean);
  const did = again ? `Done: the same stones, now ${listed(changed)}.` : `Done: ${what}.`;
  const others = ['rainbow', 'tutti', 'blues', 'baguette', 'diamonds'].filter((k) => k !== layout).slice(0, layout === 'hero' ? 2 : 2).map((k) => LAYOUTS[k].chip);
  const chips = host === 'bezel' ? ['Brilliants instead of baguettes', origin === 'natural' ? 'Lab-grown stones instead' : 'Natural stones instead', 'Undo']
    : [others[0], origin === 'natural' ? 'Lab-grown stones instead' : 'Natural stones instead', others[1]];
  const message = again ? `${did}${natural || lab ? '' : held}${bigger || smaller ? sizes : ''} Nothing else on the watch changed.` : `${did}${sizes}${held}${gave}${born}${host === 'markers' ? ' Other ways to jewel the hours are on the buttons below.' : ''}`;
  // the bubble holds three sentences: what was set, how (size, setting, what gave way), and what was assumed with the way to change it
  const holdShort = { claw: `held by four ${metal} claws`, bezel: `in ${it ? 'a' : 'its own'} rub-over ${metal} collet`, channel: `channel-set between two ${metal} rails`, flush: 'flush-set, level with the metal', pave: `pavé-set under raised ${metal} beads`, none: 'setting to be agreed' }[usedSetting];
  const sizeShort = it || host === 'bezel' ? '' : layout === 'baguette' ? '' : first.graded && !partial ? `${size} mm across (${big} mm at the quarters), ` : `${size} mm across, `;
  const gaveShort = host === 'markers' && was && !partial ? `; the ${was} give way${missing.length ? `, and ${listed(missing.map(String))} o’clock ${missing.length === 1 ? 'stays' : 'stay'} as ${missing.length === 1 ? 'it is' : 'they are'}` : ''}` : host === 'markers' && partial && was ? `; the other hours keep their ${was}` : '';
  const two = `${it ? 'It is' : 'Each is'} ${sizeShort}${holdShort}${gaveShort}.`;
  const three = opticsOf(first.material).opaque ? (host === 'markers' ? 'Other ways to jewel the hours are on the buttons below.' : '') : assumed ? `I drew ${it ? 'it' : 'them'} lab-grown, the same to the eye and to a tester: say “natural stones” for mined ones${host === 'markers' ? ', or pick another layout below' : ''}.` : `${it ? 'It is a' : 'They are'} ${origin === 'natural' ? 'natural, mined' : 'lab-grown'} ${it ? 'stone' : 'stones'}${host === 'markers' ? '; other layouts are on the buttons below' : ''}.`;
  return { patch, layout, host, origin, assumed, did, message, short: Object.assign(again ? [did, 'Nothing else on the watch changed.'] : [did, two, three].filter(Boolean), { firm: true }), chips, count: n };
}
