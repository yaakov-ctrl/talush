// The figure library: clean vector figures a watchmaker can print, engrave, apply in relief, paint in enamel or cut out.
// Every figure is drawn in a square from -1 to 1 (y down) as a SILHOUETTE made of overlapping simple shapes (`d`,
// non-zero fill, so shapes unite and a shape wound the other way is a hole) plus fine DETAIL lines (`s`).
// Two treatments come from the same drawing: a line engraving (the outline of the silhouette and its detail lines)
// and a filled relief (the silhouette as a raised body, lit from the upper left, with the detail lines cut into it).
// No imports: the engine, both renderers and the chat share it.

const n3 = (v) => { const r = Math.round(v * 1000) / 1000; return Object.is(r, -0) ? 0 : r; };
const P = (x, y) => `${n3(x)} ${n3(y)}`;
/** A circle; `hole` winds it the other way so it cuts through what it overlaps. */
const C = (cx, cy, r, hole = false) => `M${P(cx - r, cy)}a${n3(r)} ${n3(r)} 0 1 ${hole ? 0 : 1} ${n3(2 * r)} 0a${n3(r)} ${n3(r)} 0 1 ${hole ? 0 : 1} ${n3(-2 * r)} 0Z`;
/** An ellipse turned by `rot` degrees. */
const E = (cx, cy, rx, ry, rot = 0) => {
  const t = (rot * Math.PI) / 180, dx = rx * Math.cos(t), dy = rx * Math.sin(t);
  return `M${P(cx - dx, cy - dy)}A${n3(rx)} ${n3(ry)} ${n3(rot)} 1 1 ${P(cx + dx, cy + dy)}A${n3(rx)} ${n3(ry)} ${n3(rot)} 1 1 ${P(cx - dx, cy - dy)}Z`;
};
/** A closed polygon; `hole` reverses it. */
const G = (pts, hole = false) => {
  // every solid shape is wound clockwise (as the circles are) so overlapping shapes unite; a hole is wound the other way
  const area = pts.reduce((sum, [x, y], i) => { const [nx, ny] = pts[(i + 1) % pts.length]; return sum + x * ny - nx * y; }, 0);
  const cw = area >= 0 ? pts : [...pts].reverse();
  return `M${(hole ? [...cw].reverse() : cw).map(([x, y]) => P(x, y)).join('L')}Z`;
};
/** A limb: a tapered bar with round ends from one point to another. */
const L = (x0, y0, x1, y1, w0, w1 = w0) => {
  const a = Math.atan2(y1 - y0, x1 - x0), px = -Math.sin(a), py = Math.cos(a), h0 = w0 / 2, h1 = w1 / 2;
  return `${G([[x0 + px * h0, y0 + py * h0], [x0 - px * h0, y0 - py * h0], [x1 - px * h1, y1 - py * h1], [x1 + px * h1, y1 + py * h1]])}${C(x0, y0, h0)}${C(x1, y1, h1)}`;
};
/** A run of limbs through several points, tapering from w0 to w1. */
const R = (pts, w0, w1 = w0) => pts.slice(1).map((p, i) => { const k0 = i / (pts.length - 1), k1 = (i + 1) / (pts.length - 1); return L(pts[i][0], pts[i][1], p[0], p[1], w0 + (w1 - w0) * k0, w0 + (w1 - w0) * k1); }).join('');
/** A smooth closed outline through hand-placed points (a Catmull-Rom curve as cubic Béziers); `hole` winds it the other way. */
const B = (pts, hole = false) => {
  const area = pts.reduce((sum, [x, y], i) => { const [nx, ny] = pts[(i + 1) % pts.length]; return sum + x * ny - nx * y; }, 0);
  let p = area >= 0 ? pts : [...pts].reverse();
  if (hole) p = [...p].reverse();
  const n = p.length, at = (i) => p[((i % n) + n) % n];
  return `M${P(p[0][0], p[0][1])}${p.map((q, i) => { const a = at(i - 1), b = at(i + 1), c = at(i + 2); return `C${P(q[0] + (b[0] - a[0]) / 6, q[1] + (b[1] - a[1]) / 6)} ${P(b[0] - (c[0] - q[0]) / 6, b[1] - (c[1] - q[1]) / 6)} ${P(b[0], b[1])}`; }).join('')}Z`;
};
/** A leaf or petal: a pointed lens from a base point, `len` long and `w` wide, pointing at `deg` (0 = up, clockwise). */
const F = (x, y, len, w, deg) => {
  const t = (deg * Math.PI) / 180, ux = Math.sin(t), uy = -Math.cos(t), vx = uy, vy = -ux;
  const tip = [x + ux * len, y + uy * len], m = [x + ux * len * 0.5, y + uy * len * 0.5];
  return `M${P(x, y)}Q${P(m[0] + vx * w, m[1] + vy * w)} ${P(tip[0], tip[1])}Q${P(m[0] - vx * w, m[1] - vy * w)} ${P(x, y)}Z`;
};
/** A scalloped disc (a mane, a flower head): n lobes on a circle. */
const S = (cx, cy, r, n, lobe) => Array.from({ length: n }, (_, i) => { const t = (i * 2 * Math.PI) / n; return C(cx + Math.sin(t) * r, cy - Math.cos(t) * r, lobe); }).join('') + C(cx, cy, r);
const star = (cx, cy, r, pts = 5, inner = 0.42, hole = false) => G(Array.from({ length: pts * 2 }, (_, i) => { const rr = i % 2 ? r * inner : r, t = (i * Math.PI) / pts; return [cx + rr * Math.sin(t), cy - rr * Math.cos(t)]; }), hole);
const arc = (cx, cy, r, from, to, steps = 8) => Array.from({ length: steps + 1 }, (_, i) => { const t = ((from + ((to - from) * i) / steps) * Math.PI) / 180; return [cx + r * Math.sin(t), cy - r * Math.cos(t)]; });
const line = (pts) => `M${pts.map(([x, y]) => P(x, y)).join('L')}`;
const tri = (cx, cy, r, up, hole = false) => G([0, 120, 240].map((a) => { const t = ((a + (up ? 0 : 180)) * Math.PI) / 180; return [cx + r * Math.sin(t), cy - r * Math.cos(t)]; }), hole);

const FIG = {};
const add = (id, name, words, d, s = '', more = {}) => { FIG[id] = { name, words, d, s, ...more }; };

// ---------- animals ----------
// The animals are drawn as ONE bold outline each (a smooth closed curve through hand-placed points), with a few large
// holes for the eye and the features that name the animal. They are made to be named at a glance at 4 mm.
add('lion', 'Lion, walking', /\blions?\b(?! (head|face|rampant|profile|roar))/,
  // a spiked mane round a face cut clear of it, the muzzle forward, a long body narrow at the waist, four legs with paws, the tail up with its tuft
  star(-0.42, -0.28, 0.56, 13, 0.76) + C(-0.56, -0.3, 0.3, true) + C(-0.62, -0.3, 0.25) + E(-0.84, -0.2, 0.15, 0.12, 10) + C(-0.52, -0.58, 0.09)
  + C(-0.08, 0.0, 0.3) + E(0.3, -0.04, 0.46, 0.21) + C(0.6, 0.0, 0.26)
  + L(-0.22, 0.1, -0.36, 0.76, 0.2, 0.14) + E(-0.44, 0.84, 0.16, 0.08) + L(-0.02, 0.14, 0.02, 0.76, 0.18, 0.13) + E(-0.06, 0.84, 0.16, 0.08)
  + L(0.5, 0.1, 0.4, 0.76, 0.2, 0.13) + E(0.32, 0.84, 0.16, 0.08) + L(0.68, 0.08, 0.78, 0.76, 0.2, 0.14) + E(0.7, 0.84, 0.16, 0.08)
  + R([[0.8, -0.08], [0.96, -0.26], [0.94, -0.54], [0.78, -0.7]], 0.1, 0.08) + E(0.68, -0.76, 0.17, 0.11, 25)
  + C(-0.7, -0.36, 0.04, true),
  line([[-0.96, -0.16], [-0.84, -0.13]]) + line([[0.1, -0.2], [0.4, -0.22]]));
add('lion-head', 'Lion’s head, from the front', /\blions? (head|face)s?\b(?! (in |from the )?(profile|side))|\b(head|face) of (a|the) lion\b|\blion.?s (head|face)\b/,
  // a mane of sixteen pointed tufts, two round ears, a broad face; the eyes and the nose are cut through so it reads without any fine line
  star(0, 0.02, 1.0, 16, 0.8) + C(-0.56, -0.6, 0.24) + C(0.56, -0.6, 0.24)
  + B([[0, -0.6], [0.34, -0.56], [0.56, -0.3], [0.56, 0.08], [0.4, 0.46], [0.2, 0.7], [0, 0.78], [-0.2, 0.7], [-0.4, 0.46], [-0.56, 0.08], [-0.56, -0.3], [-0.34, -0.56]], true)
  + B([[0, -0.5], [0.3, -0.47], [0.47, -0.26], [0.47, 0.06], [0.33, 0.4], [0.16, 0.6], [0, 0.67], [-0.16, 0.6], [-0.33, 0.4], [-0.47, 0.06], [-0.47, -0.26], [-0.3, -0.47]])
  + C(-0.56, -0.6, 0.11, true) + C(0.56, -0.6, 0.11, true)
  + G([[-0.36, -0.2], [-0.1, -0.1], [-0.14, 0.0], [-0.34, -0.04]], true) + G([[0.36, -0.2], [0.1, -0.1], [0.14, 0.0], [0.34, -0.04]], true)
  + G([[-0.15, 0.2], [0.15, 0.2], [0.04, 0.36], [0.04, 0.44], [0.2, 0.5], [0.16, 0.56], [0, 0.5], [-0.16, 0.56], [-0.2, 0.5], [-0.04, 0.44], [-0.04, 0.36]], true),
  line([[-0.07, -0.1], [-0.1, 0.18]]) + line([[0.07, -0.1], [0.1, 0.18]]));
add('lion-profile', 'Lion’s head, roaring, in profile', /\blions? (head|face)s? (in |from the )?(profile|side)\b|\b(roaring|profile of a|side view of a) lions?\b|\blions? (roaring|roars?|profile)\b/,
  // a spiked mane behind, the face cut clear of it, the jaws open in a roar with two teeth
  star(0.32, 0.0, 0.68, 14, 0.76)
  + G([[0.04, -0.42], [0.14, -0.3], [0.2, 0.1], [0.1, 0.4], [0.0, 0.42], [0.06, 0.06], [0.02, -0.3]], true)
  + G([[-0.16, -0.6], [-0.44, -0.62], [-0.7, -0.46], [-0.98, -0.36], [-0.98, -0.16], [-0.86, -0.06], [-0.36, 0.0], [-0.8, 0.4], [-0.74, 0.6], [-0.5, 0.66], [-0.14, 0.62], [-0.02, 0.36], [0.06, 0.06], [0.02, -0.3]])
  + G([[-0.34, -0.6], [-0.2, -0.86], [-0.06, -0.6]])
  + G([[-0.56, -0.4], [-0.32, -0.36], [-0.4, -0.26]], true)
  + G([[-0.82, -0.08], [-0.74, 0.14], [-0.66, -0.06]]) + G([[-0.72, 0.36], [-0.64, 0.16], [-0.56, 0.24]]),
  '');
add('lion-rampant', 'Lion, rampant', /\b(rampant|rearing|heraldic|standing up) lions?\b|\blions? (rampant|rearing|on its hind legs)\b/,
  // upright: the same spiked mane and clear face, the body rising, both forepaws striking forward, one hind leg planted, the tail in an S behind
  star(-0.16, -0.5, 0.46, 12, 0.76) + C(-0.26, -0.54, 0.25, true) + C(-0.31, -0.54, 0.21) + E(-0.52, -0.5, 0.13, 0.1, 10) + C(-0.2, -0.8, 0.08)
  + E(0.08, -0.06, 0.26, 0.44, -18) + C(0.2, 0.3, 0.24)
  + L(-0.06, -0.2, -0.5, -0.12, 0.17, 0.12) + L(-0.5, -0.12, -0.74, -0.3, 0.12, 0.1) + E(-0.8, -0.34, 0.11, 0.08, 40)
  + L(0.0, 0.02, -0.4, 0.2, 0.17, 0.12) + L(-0.4, 0.2, -0.68, 0.1, 0.12, 0.1) + E(-0.74, 0.08, 0.11, 0.08, 20)
  + L(0.26, 0.36, 0.2, 0.84, 0.24, 0.14) + E(0.08, 0.9, 0.2, 0.08) + L(0.1, 0.36, -0.2, 0.52, 0.2, 0.14) + L(-0.2, 0.52, -0.42, 0.8, 0.14, 0.11) + E(-0.5, 0.86, 0.15, 0.07, -20)
  + R([[0.36, 0.34], [0.66, 0.4], [0.86, 0.18], [0.82, -0.16], [0.64, -0.34], [0.74, -0.58]], 0.1, 0.08) + E(0.8, -0.7, 0.11, 0.17, 20)
  + C(-0.38, -0.6, 0.035, true),
  '');
add('eagle', 'Eagle, wings spread', /\beagles?\b|\bhawks?\b|\bfalcons?\b/,
  // the heraldic eagle: head turned with a hooked beak, both wings raised with their feathers hanging, a fanned tail, two talons
  E(0, 0.08, 0.2, 0.4) + C(-0.02, -0.52, 0.17) + G([[-0.14, -0.62], [-0.46, -0.5], [-0.4, -0.36], [-0.3, -0.44], [-0.12, -0.4]])
  + G([[-0.12, -0.3], [-0.5, -0.86], [-0.98, -0.94], [-0.9, -0.66], [-1.0, -0.56], [-0.84, -0.4], [-0.92, -0.26], [-0.72, -0.16], [-0.78, 0.0], [-0.56, 0.02], [-0.58, 0.2], [-0.36, 0.14], [-0.14, 0.2]])
  + G([[0.12, -0.3], [0.5, -0.86], [0.98, -0.94], [0.9, -0.66], [1.0, -0.56], [0.84, -0.4], [0.92, -0.26], [0.72, -0.16], [0.78, 0.0], [0.56, 0.02], [0.58, 0.2], [0.36, 0.14], [0.14, 0.2]])
  + G([[-0.14, 0.4], [-0.36, 0.92], [-0.14, 0.82], [0, 0.98], [0.14, 0.82], [0.36, 0.92], [0.14, 0.4]])
  + L(-0.14, 0.36, -0.42, 0.56, 0.09, 0.07) + L(0.14, 0.36, 0.42, 0.56, 0.09, 0.07) + G([[-0.5, 0.48], [-0.36, 0.56], [-0.5, 0.7], [-0.44, 0.58]]) + G([[0.5, 0.48], [0.36, 0.56], [0.5, 0.7], [0.44, 0.58]])
  + C(-0.08, -0.56, 0.04, true),
  line([[-0.3, -0.36], [-0.74, -0.7]]) + line([[0.3, -0.36], [0.74, -0.7]]) + line([[0, 0.5], [0, 0.82]]));
add('horse', 'Horse', /\bhorses?\b|\bstallions?\b|\bmares?\b/,
  // an arched neck with its mane, a long head, a deep chest, slim legs in a trot and a flowing tail
  B([[-0.98, -0.42], [-0.9, -0.56], [-0.66, -0.74], [-0.56, -0.96], [-0.46, -0.76], [-0.28, -0.5], [-0.12, -0.3], [0.2, -0.3], [0.5, -0.32], [0.7, -0.2], [0.76, 0.04], [0.62, 0.2], [0.36, 0.16], [0.0, 0.2], [-0.2, 0.2], [-0.4, 0.06], [-0.5, -0.16], [-0.62, -0.36], [-0.76, -0.34], [-0.9, -0.28]])
  + G([[-0.5, -0.86], [-0.26, -0.72], [-0.36, -0.56]]) + G([[-0.36, -0.66], [-0.1, -0.5], [-0.22, -0.36]])
  + L(-0.3, 0.1, -0.5, 0.42, 0.16, 0.1) + L(-0.5, 0.42, -0.62, 0.8, 0.1, 0.09) + G([[-0.72, 0.8], [-0.54, 0.8], [-0.52, 0.92], [-0.76, 0.92]])
  + L(-0.12, 0.14, -0.08, 0.52, 0.16, 0.1) + L(-0.08, 0.52, -0.2, 0.84, 0.1, 0.09) + G([[-0.3, 0.84], [-0.12, 0.84], [-0.1, 0.96], [-0.34, 0.96]])
  + L(0.58, 0.08, 0.72, 0.46, 0.2, 0.1) + L(0.72, 0.46, 0.6, 0.84, 0.1, 0.09) + G([[0.5, 0.84], [0.68, 0.84], [0.7, 0.96], [0.46, 0.96]])
  + L(0.42, 0.12, 0.3, 0.5, 0.17, 0.1) + L(0.3, 0.5, 0.36, 0.84, 0.1, 0.09) + G([[0.26, 0.84], [0.44, 0.84], [0.46, 0.96], [0.22, 0.96]])
  + B([[0.68, -0.24], [0.9, -0.2], [1.0, 0.1], [0.94, 0.5], [0.8, 0.66], [0.84, 0.3], [0.76, 0.0]])
  + C(-0.78, -0.5, 0.035, true),
  line([[-0.94, -0.34], [-0.84, -0.32]]) + line([[-0.2, -0.1], [0.3, -0.12]]));
add('wolf', 'Wolf, howling', /\bwol(f|ves)\b(?! (head|face))|\bfox(es)?\b|\bdogs?\b/,
  // sitting, the head thrown back, the jaws open to the sky, one ear, a neck ruff, the tail along the ground
  G([[-0.62, -0.98], [-0.2, -0.72], [-0.1, -0.96], [0.02, -0.58], [0.2, -0.34], [0.14, -0.16], [0.42, 0.08], [0.58, 0.48], [0.62, 0.78], [0.98, 0.66], [0.92, 0.94], [-0.2, 0.94], [-0.2, 0.84], [0.02, 0.78], [-0.02, 0.5], [-0.12, 0.36], [-0.12, 0.94], [-0.46, 0.94], [-0.46, 0.86], [-0.32, 0.82], [-0.34, 0.1], [-0.42, -0.2], [-0.4, -0.42], [-0.7, -0.78], [-0.4, -0.62]])
  + C(-0.22, -0.6, 0.035, true),
  line([[0.3, 0.3], [0.36, 0.7]]));
add('wolf-head', 'Wolf’s head', /\bwol(f|ves) (head|face)s?\b|\b(head|face) of (a|the) wolf\b|\bwolf.?s (head|face)\b/,
  // two tall ears, cheek fur in two points each side, a long narrow muzzle: cut eyes, ears and nose
  G([[0, -0.4], [0.24, -0.52], [0.6, -1.0], [0.74, -0.36], [0.98, 0.02], [0.66, 0.16], [0.78, 0.42], [0.42, 0.46], [0.24, 0.84], [0, 1.0], [-0.24, 0.84], [-0.42, 0.46], [-0.78, 0.42], [-0.66, 0.16], [-0.98, 0.02], [-0.74, -0.36], [-0.6, -1.0], [-0.24, -0.52]])
  + G([[0.56, -0.74], [0.62, -0.4], [0.38, -0.5]], true) + G([[-0.56, -0.74], [-0.62, -0.4], [-0.38, -0.5]], true)
  + G([[0.16, -0.06], [0.5, -0.2], [0.44, 0.04], [0.26, 0.08]], true) + G([[-0.16, -0.06], [-0.5, -0.2], [-0.44, 0.04], [-0.26, 0.08]], true)
  + G([[-0.13, 0.66], [0.13, 0.66], [0.05, 0.82], [0, 0.9], [-0.05, 0.82]], true),
  line([[-0.12, 0.1], [-0.14, 0.6]]) + line([[0.12, 0.1], [0.14, 0.6]]));
add('bear', 'Bear', /\bbears?\b/,
  E(0.08, -0.06, 0.6, 0.36) + E(-0.2, -0.3, 0.32, 0.22) + C(-0.66, -0.12, 0.23) + E(-0.87, -0.04, 0.13, 0.1, 10) + C(-0.56, -0.36, 0.08) + C(-0.76, -0.34, 0.07)
  + L(-0.4, 0.1, -0.42, 0.72, 0.28, 0.24) + L(-0.1, 0.16, -0.1, 0.72, 0.26, 0.22) + L(0.36, 0.14, 0.32, 0.72, 0.28, 0.24) + L(0.6, 0.06, 0.62, 0.72, 0.28, 0.24)
  + E(-0.47, 0.82, 0.18, 0.08) + E(-0.14, 0.82, 0.17, 0.08) + E(0.28, 0.82, 0.18, 0.08) + E(0.58, 0.82, 0.18, 0.08) + C(0.68, -0.14, 0.07),
  C(-0.72, -0.18, 0.022) + C(-0.97, -0.06, 0.03) + line([[-0.1, -0.44], [0.3, -0.42]]));
add('dragon', 'Dragon', /\bdragons?\b|\bserpents?\b/,
  R([[-0.5, -0.46], [-0.28, -0.3], [-0.08, 0.0], [-0.18, 0.36], [0.12, 0.58], [0.46, 0.46], [0.66, 0.16], [0.86, 0.3]], 0.3, 0.06)
  + G([[-0.44, -0.64], [-0.98, -0.56], [-0.7, -0.46], [-0.96, -0.34], [-0.46, -0.3]]) + G([[-0.46, -0.62], [-0.22, -0.92], [-0.34, -0.5]]) + G([[-0.34, -0.5], [-0.06, -0.7], [-0.24, -0.38]])
  + G([[-0.06, -0.06], [0.16, -0.98], [0.36, -0.52], [0.58, -0.84], [0.66, -0.38], [0.9, -0.58], [0.84, -0.12], [0.3, 0.12]])
  + G([[0.78, 0.18], [1.0, 0.44], [0.76, 0.44]]) + R([[-0.16, 0.3], [-0.36, 0.56], [-0.3, 0.8]], 0.13, 0.08) + G([[-0.4, 0.78], [-0.2, 0.78], [-0.14, 0.94], [-0.3, 0.86], [-0.44, 0.94]])
  + R([[0.3, 0.54], [0.24, 0.76]], 0.13, 0.09) + G([[0.14, 0.74], [0.34, 0.74], [0.4, 0.92], [0.24, 0.84], [0.1, 0.92]]),
  C(-0.58, -0.54, 0.024) + line([[0.0, 0.0], [0.16, -0.9]]) + line([[0.12, 0.02], [0.58, -0.8]]) + line([[0.22, 0.06], [0.88, -0.54]]) + line(arc(-0.02, 0.22, 0.12, 200, 340, 5)) + line(arc(0.3, 0.44, 0.12, 300, 420, 5)));
add('fish', 'Fish', /\bfish(es)?\b|\bkoi\b|\bsharks?\b/,
  `M${P(-0.86, 0)}C${P(-0.46, -0.52)} ${P(0.26, -0.46)} ${P(0.54, 0)}C${P(0.26, 0.46)} ${P(-0.46, 0.52)} ${P(-0.86, 0)}Z` + G([[0.44, 0], [0.96, -0.44], [0.82, 0], [0.96, 0.44]])
  + G([[-0.3, -0.34], [0.02, -0.7], [0.22, -0.3]]) + G([[-0.2, 0.36], [-0.02, 0.62], [0.12, 0.34]]),
  C(-0.6, -0.08, 0.05) + line(arc(-0.72, 0, 0.36, 50, 130, 6)) + line(arc(-0.44, 0, 0.3, 60, 120, 5)) + line(arc(-0.2, 0, 0.3, 60, 120, 5)) + line(arc(0.04, 0, 0.26, 62, 118, 5)) + line([[0.6, 0], [0.86, -0.3]]) + line([[0.6, 0], [0.88, 0]]) + line([[0.6, 0], [0.86, 0.3]]));
add('bird', 'Bird in flight', /\bbirds?\b|\bswallows?\b|\bdoves?\b|\bsparrows?\b/,
  // a swallow: a slim body, two long curved wings swept back, a deeply forked tail
  B([[-0.86, 0.0], [-0.66, -0.12], [-0.36, -0.1], [0.0, -0.02], [0.4, 0.08], [0.6, 0.14], [0.4, 0.2], [0.0, 0.18], [-0.4, 0.14], [-0.7, 0.08]])
  + G([[-0.98, 0.04], [-0.82, -0.06], [-0.82, 0.06]])
  + B([[-0.4, -0.08], [-0.3, -0.5], [0.0, -0.84], [0.46, -0.98], [0.22, -0.6], [0.14, -0.2], [0.16, 0.04]])
  + B([[-0.28, 0.12], [-0.06, 0.46], [0.24, 0.7], [0.62, 0.8], [0.36, 0.5], [0.22, 0.26], [0.2, 0.12]])
  + G([[0.46, 0.06], [1.0, -0.26], [0.72, 0.13], [1.0, 0.5], [0.46, 0.2]])
  + C(-0.7, -0.02, 0.035, true),
  '');
add('tree', 'Tree', /\btrees?\b|\boaks?\b|\btree of life\b/,
  C(0, -0.38, 0.46) + C(-0.42, -0.12, 0.34) + C(0.42, -0.12, 0.34) + C(-0.24, -0.6, 0.3) + C(0.26, -0.6, 0.3) + C(0, -0.02, 0.3)
  + G([[-0.1, 0.1], [0.1, 0.1], [0.15, 0.84], [0.46, 0.96], [-0.46, 0.96], [-0.15, 0.84]]),
  line([[0, 0.3], [0, -0.3]]) + line([[0, 0.06], [-0.3, -0.2]]) + line([[0, -0.06], [0.3, -0.3]]) + line([[0, -0.3], [-0.16, -0.56]]) + line([[0, -0.3], [0.14, -0.6]]));
add('olive', 'Olive branch', /\bolive( branch(es)?)?\b|\blaurels?\b|\bbranch(es)?\b/,
  R([[-0.82, 0.74], [-0.4, 0.44], [0.0, 0.04], [0.4, -0.4], [0.8, -0.78]], 0.07, 0.03)
  + F(-0.56, 0.56, 0.46, 0.13, -30) + F(-0.46, 0.5, 0.44, 0.13, 110) + F(-0.2, 0.24, 0.48, 0.13, -24) + F(-0.1, 0.16, 0.46, 0.13, 104) + F(0.18, -0.14, 0.46, 0.12, -18) + F(0.28, -0.26, 0.44, 0.12, 98) + F(0.54, -0.54, 0.4, 0.11, -10) + F(0.62, -0.62, 0.36, 0.1, 86) + F(0.8, -0.78, 0.2, 0.06, 45)
  + C(-0.02, 0.4, 0.09) + C(0.36, 0.02, 0.085),
  line([[-0.56, 0.56], [-0.78, 0.16]]) + line([[-0.2, 0.24], [-0.4, -0.2]]) + line([[0.18, -0.14], [0.04, -0.58]]) + line([[-0.46, 0.5], [-0.04, 0.34]]) + line([[-0.1, 0.16], [0.34, 0.04]]) + line([[0.28, -0.26], [0.7, -0.32]]));
add('pomegranate', 'Pomegranate', /\bpomegranates?\b|\brimon(im)?\b/,
  C(0, 0.2, 0.66) + G([[-0.22, -0.4], [-0.32, -0.96], [-0.12, -0.7], [0, -0.98], [0.12, -0.7], [0.32, -0.96], [0.22, -0.4]]),
  `M${P(-0.3, 0.1)}Q${P(0, -0.2)} ${P(0.3, 0.1)}Q${P(0.34, 0.5)} ${P(0, 0.62)}Q${P(-0.34, 0.5)} ${P(-0.3, 0.1)}Z` + C(-0.12, 0.16, 0.06) + C(0.1, 0.14, 0.06) + C(0, 0.32, 0.06) + C(-0.16, 0.38, 0.055) + C(0.17, 0.36, 0.055) + C(0, 0.5, 0.05) + line(arc(0, 0.2, 0.54, 200, 250, 5)));
add('flower', 'Flower', /\bflowers?\b|\broses?\b(?![ -]gold)|\blil(y|ies)\b|\bblossoms?\b|\bdais(y|ies)\b|\blotus\b|\btulips?\b/,
  Array.from({ length: 8 }, (_, i) => F(0, -0.36, 0.5, 0.2, i * 45)).join('') + C(0, -0.36, 0.2) + L(0, 0.1, 0.04, 0.96, 0.07, 0.06) + F(0.02, 0.6, 0.5, 0.16, -55) + F(0.03, 0.74, 0.44, 0.14, 60),
  C(0, -0.36, 0.13) + line([[0.02, 0.6], [-0.3, 0.38]]) + line([[0.03, 0.74], [0.34, 0.56]]));
// ---------- sky and land ----------
add('sun', 'Sun', /\bsuns?\b|\bsunburst figure\b|\bsunrise\b/,
  C(0, 0, 0.46) + Array.from({ length: 12 }, (_, i) => { const t = (i * 30 * Math.PI) / 180, r = i % 2 ? 0.78 : 0.98, w = 0.11; return G([[Math.sin(t) * 0.52 - Math.cos(t) * w, -Math.cos(t) * 0.52 - Math.sin(t) * w], [Math.sin(t) * r, -Math.cos(t) * r], [Math.sin(t) * 0.52 + Math.cos(t) * w, -Math.cos(t) * 0.52 + Math.sin(t) * w]]); }).join(''),
  C(0, 0, 0.34));
add('moon', 'Moon', /\bmoons?\b(?![ -]?phase)/, `M${P(0.36, 0.92)}A1 1 0 1 1 ${P(0.36, -0.92)}A0.86 0.86 0 1 0 ${P(0.36, 0.92)}Z`, C(-0.5, -0.2, 0.07) + C(-0.36, 0.34, 0.05) + C(-0.66, 0.2, 0.04));
add('star', 'Star', /\b(a|one|single|the|small|little|tiny|big|large|gold|silver|red|blue|white|black) star\b(?! of david)|^star$/, star(0, 0.06, 1.0, 5, 0.4), '');
add('stars', 'Stars', /\bstars?\b(?! of david)|\bconstellations?\b/, star(-0.1, 0.12, 0.7) + star(0.62, -0.6, 0.34) + star(-0.68, -0.64, 0.24) + star(0.7, 0.62, 0.2), '');
add('mountain', 'Mountain', /\bmountains?\b|\bpeaks?\b|\balps\b|\bhills?\b/,
  G([[-1, 0.72], [-0.36, -0.58], [-0.06, -0.08], [0.3, -0.86], [1, 0.72]]),
  line([[-0.56, -0.18], [-0.44, -0.06], [-0.34, -0.2], [-0.22, -0.08], [-0.16, -0.26]]) + line([[0.1, -0.44], [0.22, -0.3], [0.32, -0.46], [0.42, -0.3], [0.5, -0.42]]) + line([[-0.06, -0.08], [0.1, 0.5]]) + line([[-1, 0.72], [1, 0.72]]));
add('wave', 'Wave', /\bwaves?\b(?! (pattern|guilloch))|\bocean\b|\btsunami\b/,
  `M${P(-1, 0.74)}L${P(-1, 0.22)}C${P(-0.6, 0.22)} ${P(-0.52, -0.62)} ${P(0.1, -0.72)}C${P(0.62, -0.78)} ${P(0.9, -0.36)} ${P(0.72, -0.02)}C${P(0.62, -0.36)} ${P(0.3, -0.46)} ${P(0.1, -0.24)}C${P(-0.1, 0.02)} ${P(0.3, 0.28)} ${P(1, 0.22)}L${P(1, 0.74)}Z`,
  `M${P(-0.7, 0.34)}C${P(-0.4, 0.2)} ${P(-0.3, -0.4)} ${P(0.12, -0.52)}M${P(-0.4, 0.46)}C${P(-0.2, 0.3)} ${P(-0.2, -0.1)} ${P(-0.02, -0.26)}M${P(-1, 0.56)}Q${P(-0.5, 0.42)} ${P(0, 0.56)}T${P(1, 0.56)}` + C(0.84, -0.36, 0.04) + C(0.94, -0.16, 0.03));
// ---------- signs and objects ----------
add('anchor', 'Anchor', /\banchors?\b/,
  L(0, -0.5, 0, 0.82, 0.15) + C(0, -0.72, 0.24) + C(0, -0.72, 0.11, true) + L(-0.4, -0.3, 0.4, -0.3, 0.13) + R(arc(0, 0.1, 0.72, 250, 110, 12), 0.14)
  + G([[-0.9, 0.14], [-0.52, 0.2], [-0.74, 0.56]]) + G([[0.9, 0.14], [0.52, 0.2], [0.74, 0.56]]), '');
add('skull', 'Skull', /\bskulls?\b|\bzombies?\b|\bskeleton face\b|\bmemento mori\b/,
  C(0, -0.2, 0.7) + G([[-0.44, 0.2], [0.44, 0.2], [0.36, 0.9], [-0.36, 0.9]]) + C(-0.29, -0.1, 0.2, true) + C(0.29, -0.1, 0.2, true) + G([[0, 0.14], [-0.11, 0.42], [0.11, 0.42]], true),
  line([[-0.3, 0.6], [0.3, 0.6]]) + line([[-0.2, 0.52], [-0.2, 0.9]]) + line([[-0.07, 0.52], [-0.07, 0.9]]) + line([[0.07, 0.52], [0.07, 0.9]]) + line([[0.2, 0.52], [0.2, 0.9]]) + line(arc(0, -0.2, 0.56, 300, 350, 5)));
add('heart', 'Heart', /\bhearts?\b/, 'M0 .95C-.55 .5-1 .1-1-.35C-1-.72-.72-.95-.45-.95C-.25-.95-.08-.82 0-.62C.08-.82 .25-.95 .45-.95C.72-.95 1-.72 1-.35C1 .1 .55 .5 0 .95Z', line(arc(-0.45, -0.38, 0.36, 270, 350, 5)));
add('crown', 'Crown', /\bcrowns?\b(?! (at|on the|guard|position|style|size))/,
  G([[-0.84, 0.44], [-0.98, -0.34], [-0.48, 0.04], [0, -0.66], [0.48, 0.04], [0.98, -0.34], [0.84, 0.44]]) + G([[-0.84, 0.54], [0.84, 0.54], [0.84, 0.82], [-0.84, 0.82]]) + C(-0.98, -0.48, 0.11) + C(0, -0.82, 0.13) + C(0.98, -0.48, 0.11) + C(-0.5, -0.1, 0.08) + C(0.5, -0.1, 0.08),
  C(0, 0.68, 0.07) + C(-0.44, 0.68, 0.055) + C(0.44, 0.68, 0.055) + line([[-0.8, 0.44], [0.8, 0.44]]));
add('key', 'Key', /\bkeys?\b/,
  C(-0.56, 0, 0.4) + C(-0.56, 0, 0.19, true) + L(-0.2, 0, 0.9, 0, 0.13) + G([[0.5, 0.04], [0.62, 0.04], [0.62, 0.38], [0.5, 0.38]]) + G([[0.74, 0.04], [0.88, 0.04], [0.88, 0.3], [0.74, 0.3]]), line(arc(-0.56, 0, 0.3, 280, 350, 4)));
add('note', 'Music note', /\b(music(al)?|musical) notes?\b|\bnotes? of music\b|\bquavers?\b|\bmusic\b|\btreble\b/,
  E(-0.48, 0.66, 0.3, 0.21, -20) + E(0.5, 0.46, 0.3, 0.21, -20) + L(-0.22, 0.6, -0.22, -0.66, 0.09) + L(0.76, 0.4, 0.76, -0.86, 0.09) + G([[-0.265, -0.7], [0.805, -0.9], [0.805, -0.56], [-0.265, -0.36]]), '');
add('starofdavid', 'Star of David', /\bstar of david\b|\bmagen david\b|\bjewish star\b/,
  tri(0, 0, 0.98, true) + tri(0, 0, 0.72, true, true) + tri(0, 0, 0.98, false) + tri(0, 0, 0.72, false, true), '');
add('hamsa', 'Hamsa', /\bhamsas?\b|\bhand of (fatima|miriam)\b|\bkhamsa\b/,
  `M${P(0.46, -0.1)}L${P(0.46, 0.46)}Q${P(0.42, 0.96)} ${P(0, 0.96)}Q${P(-0.42, 0.96)} ${P(-0.46, 0.46)}L${P(-0.46, -0.1)}Z` + L(-0.31, 0, -0.31, -0.68, 0.26) + L(0, 0, 0, -0.84, 0.28) + L(0.31, 0, 0.31, -0.68, 0.26)
  + R([[-0.4, 0.4], [-0.76, 0.14], [-0.82, -0.16]], 0.26, 0.18) + R([[0.4, 0.4], [0.76, 0.14], [0.82, -0.16]], 0.26, 0.18),
  `M${P(-0.26, 0.38)}Q${P(0, 0.14)} ${P(0.26, 0.38)}Q${P(0, 0.62)} ${P(-0.26, 0.38)}Z` + C(0, 0.38, 0.09) + line([[-0.16, -0.06], [-0.16, -0.5]]) + line([[0.16, -0.06], [0.16, -0.5]]));
add('menorah', 'Menorah', /\bmenorahs?\b|\bhanukk?iah?\b|\bcandelabra\b/,
  G([[-0.34, 0.96], [0.34, 0.96], [0.2, 0.8], [-0.2, 0.8]]) + L(0, 0.84, 0, -0.58, 0.1) + [0.27, 0.54, 0.81].map((r) => R(arc(0, -0.22, r, 270, 90, 12), 0.09) + L(-r, -0.22, -r, -0.58, 0.09) + L(r, -0.22, r, -0.58, 0.09)).join('')
  + [-0.81, -0.54, -0.27, 0, 0.27, 0.54, 0.81].map((x) => F(x, -0.66, 0.3, 0.09, 0)).join(''), '');
add('shield', 'Shield', /\bshields?\b|\bcrests?\b|\bcoat of arms\b|\bescutcheons?\b/,
  // a heater shield with a broad border and a clear field for initials
  'M-.82-.9H.82V-.1C.82 .5 .4 .84 0 1C-.4 .84-.82 .5-.82-.1Z' + 'M-.62-.7V-.1C-.62 .36-.32 .62 0 .76C.32 .62 .62 .36 .62-.1V-.7Z', '');
add('cross', 'Cross', /\bcross(es)?\b|\bcrucifix\b/, G([[-0.16, -1], [0.16, -1], [0.16, -0.44], [0.64, -0.44], [0.64, -0.12], [0.16, -0.12], [0.16, 1], [-0.16, 1], [-0.16, -0.12], [-0.64, -0.12], [-0.64, -0.44], [-0.16, -0.44]]), '');
add('crescent', 'Crescent and star', /\bcrescents?\b|\bhilal\b/, `M${P(0.2, 0.92)}A0.96 0.96 0 1 1 ${P(0.2, -0.92)}A0.8 0.8 0 1 0 ${P(0.2, 0.92)}Z` + star(0.5, 0, 0.36), '');

/** The library: id -> { name, words (how people ask for it), d (silhouette), s (detail lines) }. */
export const FIGURES = FIG;
export const FIGURE_IDS = Object.keys(FIG);
export const TREATMENTS = { line: 'Line engraving', relief: 'Filled relief' };
/** How a figure is made on a dial or case. `minLine` is the finest line (mm) the technique holds; `raised` its height in mm. */
export const TECHNIQUES = {
  printed: { name: 'Printed', minLine: 0.08, raised: 0 },
  engraved: { name: 'Engraved', minLine: 0.1, raised: 0 },
  applied: { name: 'Applied relief', minLine: 0.25, raised: 0.35 },
  enamel: { name: 'Enamel painting', minLine: 0.15, raised: 0 },
  cutout: { name: 'Cut-out', minLine: 0.3, raised: 0 },
};

/** Close words for subjects the library does not hold: what the nearest figure is. */
const NEAREST = [
  [/\b(tigers?|panthers?|leopards?|cats?|cheetahs?|jaguars?|pumas?|cougars?|lioness(es)?)\b/, 'lion'], [/\b(owls?|ravens?|crows?|phoenix|parrots?|pigeons?|seagulls?|hummingbirds?|peacocks?|swans?|ducks?)\b/, 'bird'],
  [/\b(unicorns?|pegasus|zebras?|deer|stags?|donkeys?|camels?|bulls?|cows?|goats?|rams?|gazelles?|elephants?|giraffes?)\b/, 'horse'], [/\b(coyotes?|jackals?|hyenas?|hounds?|pupp(y|ies))\b/, 'wolf'],
  [/\b(pandas?|gorillas?|monkeys?|apes?)\b/, 'bear'], [/\b(snakes?|lizards?|crocodiles?|dinosaurs?|cobras?|scorpions?)\b/, 'dragon'], [/\b(whales?|dolphins?|turtles?|octopus|seahorses?|mermaids?)\b/, 'fish'],
  [/\b(palms?|cedars?|cypress|pines?|forests?|bonsai)\b/, 'tree'], [/\b(vines?|grapes?|wheat|ferns?|lea(f|ves)|wreaths?)\b/, 'olive'], [/\b(fruits?|apples?|figs?|cherr(y|ies))\b/, 'pomegranate'],
  [/\b(ships?|boats?|sail(ing|s)?|nautical|compass)\b/, 'anchor'], [/\b(planets?|galax(y|ies)|comets?|space|rockets?|astronauts?)\b/, 'stars'], [/\b(sea|beach|surf|rivers?|water)\b/, 'wave'],
  [/\b(guitars?|pianos?|violins?|songs?)\b/, 'note'], [/\b(ghosts?|monsters?|demons?|devils?|bones?|pirates?|vampires?)\b/, 'skull'], [/\b(love|valentine)\b/, 'heart'], [/\b(kings?|queens?|royal|princes?|princess(es)?)\b/, 'crown'],
  [/\b(volcano(es)?|rocks?|cliffs?|deserts?|pyramids?)\b/, 'mountain'], [/\b(fire|flames?|light|day)\b/, 'sun'], [/\b(night|lunar)\b/, 'moon'],
];
/**
 * The figure these words ask for: { id, exact } where `exact` is false when the library holds nothing by that name and
 * the nearest figure was taken instead (the caller must say so and offer an upload). Null when no figure is named.
 */
export function figureIn(words) {
  const w = String(words ?? '').toLowerCase();
  for (const id of ['lion-rampant', 'lion-profile', 'lion-head', 'wolf-head', 'starofdavid', 'star', ...FIGURE_IDS]) if (FIG[id].words.test(w)) return { id, exact: true, said: w.match(FIG[id].words)[0] };
  for (const [re, id] of NEAREST) { const m = w.match(re); if (m) return { id, exact: false, said: m[0] }; }
  return null;
}

// ---------- the client's own or the model's drawing, strictly sanitised ----------
export const ART_MAX = 3600; // characters of path data
const ARGS = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 };
/**
 * Path data and nothing else, redrawn into the -1..1 square. `box` is the size of the square the source was drawn in
 * (the model is asked for -100..100). Returns '' for anything that is not plain path data: no letters but the path
 * commands, no markup, no references, at most 400 commands.
 */
export function cleanPath(value, box = 1) {
  const src = String(value ?? '');
  if (!src || src.length > 20000 || /[^MLHVCSQTAZmlhvcsqtaz0-9eE\s,.+-]/.test(src)) return '';
  const tokens = src.match(/[MLHVCSQTAZmlhvcsqtaz]|[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g) ?? [];
  let out = '', i = 0, count = 0;
  if (!tokens.length || !/^[Mm]$/.test(tokens[0])) return '';
  while (i < tokens.length) {
    const cmd = tokens[i++];
    if (!/^[A-Za-z]$/.test(cmd)) return '';
    const n = ARGS[cmd.toUpperCase()];
    if (n === 0) { out += 'Z'; count++; continue; }
    let sets = 0;
    while (i < tokens.length && !/^[A-Za-z]$/.test(tokens[i])) {
      const args = tokens.slice(i, i + n).map(Number);
      if (args.length < n || args.some((v) => !Number.isFinite(v))) return '';
      i += n;
      const scaled = cmd.toUpperCase() === 'A' ? [args[0] / box, args[1] / box, args[2], args[3] ? 1 : 0, args[4] ? 1 : 0, args[5] / box, args[6] / box] : args.map((v) => v / box);
      if (scaled.some((v, k) => !(cmd.toUpperCase() === 'A' && k === 2) && Math.abs(v) > 4)) return '';
      // after the first pair, a moveto's further pairs are linetos
      const letter = sets && cmd === 'M' ? 'L' : sets && cmd === 'm' ? 'l' : cmd;
      out += `${letter}${scaled.map(n3).join(' ')}`;
      sets++; count++;
      if (count > 400) return '';
    }
    if (!sets) return '';
  }
  return out.length <= ART_MAX ? out : '';
}
/**
 * A simple drawing given as shapes (what the model returns, or what an importer makes of a client's file):
 * [{ t: 'path', d } | { t: 'circle', cx, cy, r } | { t: 'rect', x, y, w, h } | { t: 'polygon', points: [x, y, ...] }], each with
 * an optional `line: true` (a detail line, stroked) instead of a filled silhouette. Returns { d, s } of clean path data, or null.
 */
export function cleanArt(shapes, box = 100) {
  if (!Array.isArray(shapes) || !shapes.length || shapes.length > 60) return null;
  let d = '', s = '';
  const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : NaN);
  for (const sh of shapes) {
    if (!sh || typeof sh !== 'object') return null;
    let p = '';
    if (sh.t === 'path') p = cleanPath(sh.d, box);
    else if (sh.t === 'circle') { const [cx, cy, r] = [num(sh.cx), num(sh.cy), num(sh.r)]; if ([cx, cy, r].some(Number.isNaN) || r <= 0) return null; p = cleanPath(C(cx, cy, r), box); }
    else if (sh.t === 'rect') { const [x, y, w, h] = [num(sh.x), num(sh.y), num(sh.w), num(sh.h)]; if ([x, y, w, h].some(Number.isNaN) || w <= 0 || h <= 0) return null; p = cleanPath(G([[x, y], [x + w, y], [x + w, y + h], [x, y + h]]), box); }
    else if (sh.t === 'polygon') { const pts = (Array.isArray(sh.points) ? sh.points : []).map(num); if (pts.length < 6 || pts.length % 2 || pts.some(Number.isNaN)) return null; p = cleanPath(G(pts.reduce((a, v, k) => (k % 2 ? (a.at(-1).push(v), a) : [...a, [v]]), [])), box); }
    else return null;
    if (!p) return null;
    if (sh.line) s += p; else d += p;
  }
  if ((d + s).length > ART_MAX || !(d + s)) return null;
  return { d, s };
}

/** The drawing of a detail's figure: the library's, or the detail's own sanitised art. */
export function figureArt(detail) {
  if (detail?.figure === 'custom' && (detail.art || detail.artLine)) return { name: detail.subject || 'Your own drawing', d: detail.art || '', s: detail.artLine || '', evenodd: true };
  return FIG[detail?.figure] ?? FIG.crown;
}

/**
 * One figure as SVG, centred on 0,0 and `size` mm tall, in the chosen treatment.
 *  line:   the outline of the silhouette and its detail lines in `ink`, `w` mm wide (a mask keeps only the outer edge);
 *  relief: the silhouette filled with `ink`, a lit edge upper left, a shadow lower right, detail lines cut darker.
 * `id` must be unique in the document. Returns { defs, svg } so many copies can `use` one definition.
 */
export function figureSvg(detail, { id, size, ink, treatment = 'relief', w = 0.12, light = '#ffffff', shadow = '#000000', flat = false }) {
  const art = figureArt(detail), k = size / 2, sw = n3(Math.max(w, 0.05) / k), rule = art.evenodd ? ' fill-rule="evenodd"' : '';
  const sil = art.d ? `<path d="${art.d}"${rule}/>` : '';
  const lines = art.s ? `<path d="${art.s}" fill="none" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/>` : '';
  let defs = '', body = '';
  if (treatment === 'line') {
    defs = `<mask id="${id}m" maskUnits="userSpaceOnUse" x="-1.3" y="-1.3" width="2.6" height="2.6"><g fill="none" stroke="#fff" stroke-width="${n3(sw * 2)}" stroke-linejoin="round">${sil}</g><g fill="#000">${sil}</g><g stroke="#fff">${lines}</g></mask>`;
    body = `<rect x="-1.3" y="-1.3" width="2.6" height="2.6" fill="${ink}" mask="url(#${id}m)"/>`;
  } else {
    const off = n3(0.11 / k);
    body = (flat ? '' : `<g transform="translate(${n3(off * 1.6)} ${n3(off * 2.2)})" fill="${shadow}" opacity=".34">${sil}</g><g transform="translate(${n3(-off * 0.5)} ${n3(-off * 0.7)})" fill="${light}" opacity=".7">${sil}</g>`)
      + `<g fill="${ink}">${sil}</g><g stroke="${shadow}" opacity=".62">${lines}</g>`;
  }
  return { defs: `${defs}<g id="${id}">${body}</g>`, svg: (x, y, turn = 0, scale = 1) => `<use href="#${id}" transform="translate(${n3(x)} ${n3(y)})${turn ? ` rotate(${n3(turn)})` : ''} scale(${n3(k * scale)})"/>` };
}
