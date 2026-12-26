// What each calibre shows through a glass back, as plain data: one description that both the flat Back drawing
// (movementart.js) and the 3D model (movement3d.js) are built from, so the two always agree.
//
// Units: the movement's radius is 1. x to the right and y up, as the viewer sees the back (the crown is on the left).
// Heights `z` are millimetres above the top of the main bridges (0); negative is deeper in the movement.

const D = Math.PI / 180;
/** A point at an angle (degrees, counter-clockwise from 3 o'clock as seen from the back) and a radius. */
export const pol = (deg, r) => [r * Math.cos(deg * D), r * Math.sin(deg * D)];
const arc = (cx, cy, r, a0, a1, step = 4) => {
  const n = Math.max(2, Math.ceil(Math.abs(a1 - a0) / step)), out = [];
  for (let i = 0; i <= n; i++) { const a = (a0 + ((a1 - a0) * i) / n) * D; out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); }
  return out;
};
/** A smooth open curve through the points (Catmull-Rom), ends included. */
function spline(pts, n = 7) {
  const out = [], P = (i) => pts[Math.max(0, Math.min(pts.length - 1, i))];
  for (let i = 0; i < pts.length - 1; i++) {
    const [p0, p1, p2, p3] = [P(i - 1), P(i), P(i + 1), P(i + 2)];
    for (let k = 0; k < n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t;
      out.push([0, 1].map((j) => 0.5 * (2 * p1[j] + (-p0[j] + p2[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t3)));
    }
  }
  out.push(pts.at(-1));
  return out;
}
/** A smooth closed outline through the points. */
function blob(pts, n = 6) {
  const m = pts.length, out = [], P = (i) => pts[((i % m) + m) % m];
  for (let i = 0; i < m; i++) {
    const [p0, p1, p2, p3] = [P(i - 1), P(i), P(i + 1), P(i + 2)];
    for (let k = 0; k < n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t;
      out.push([0, 1].map((j) => 0.5 * (2 * p1[j] + (-p0[j] + p2[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t3)));
    }
  }
  return out;
}
/** A bridge that follows the rim from a0 to a1 (degrees) and comes back along a free inner edge through `inner`. */
const sector = (a0, a1, inner, rOut = 0.955) => [...arc(0, 0, rOut, a0, a1), ...spline([pol(a1, rOut), ...inner, pol(a0, rOut)]).slice(1, -1)];
/** A rounded bar between two points, w0 wide at the first and w1 at the second. */
const bar = (x0, y0, x1, y1, w0, w1 = w0) => {
  const t = Math.atan2(y1 - y0, x1 - x0) / D;
  return [...arc(x0, y0, w0 / 2, t + 90, t + 270, 15), ...arc(x1, y1, w1 / 2, t - 90, t + 90, 15)];
};
/** A bar through several points, of one width, with round ends. */
const strip = (pts, w) => {
  const s = spline(pts, 6), left = [], right = [];
  s.forEach((p, i) => {
    const a = s[Math.max(0, i - 1)], b = s[Math.min(s.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l;
    left.push([p[0] + (nx * w) / 2, p[1] + (ny * w) / 2]); right.push([p[0] - (nx * w) / 2, p[1] - (ny * w) / 2]);
  });
  return [...left, ...right.reverse()];
};
const circle = (x, y, r) => arc(x, y, r, 0, 360, 10).slice(0, -1);

const NUMBER_WORDS = { 17: 'SEVENTEEN', 19: 'NINETEEN', 21: 'TWENTY-ONE', 24: 'TWENTY-FOUR', 25: 'TWENTY-FIVE', 26: 'TWENTY-SIX', 27: 'TWENTY-SEVEN', 28: 'TWENTY-EIGHT', 31: 'THIRTY-ONE' };

// ---------- the layouts ----------
// Each returns a list of parts, deepest first. Kinds:
//   wheel   {x, y, r, teeth, spokes, mat: 'brass' | 'steel', z, run}     a wheel of the train, seen between the bridges
//   disc    {x, y, r, teeth, z, face: 'sunray' | 'snail'}                 a solid steel wheel on top of a bridge (ratchet, crown wheel)
//   bridge  {pts, holes, z, h, finish: 'stripes' | 'grain', role}         z is its top face, h its thickness
//   lever   {pts, z, h}                                                   flat polished steel work
//   spring  {pts, w, z}                                                   a wire spring
//   column  {x, y, r, n, z}                                               column wheel of a chronograph
//   cam     {x, y, r, z}                                                  the stacked cam of a cam chronograph
//   jewel   {x, y, r, z}     screw {x, y, r, turn, z}
//   balance {x, y, r, z, screws}
//   regulator {x, y, r, z, turn, swan}
//   battery {x, y, r, z, text}   coil {x0, y0, x1, y1, w, z}   board {pts, z, pads, tracks}   chip {x, y, w, h, z}   holder {r0, r1}
//   cell    {pts, z}  (the light cell's store)   text {text, r, a0, a1, z}  (stamped round an arc)

const J = (x, y, r = 0.042, z = 0.03) => ({ t: 'jewel', x, y, r, z });
const S = (x, y, turn = 20, r = 0.05, z = 0.03) => ({ t: 'screw', x, y, r, turn, z });

function eta() {
  const bal = [0.5, 0.42];
  return [
    { t: 'wheel', x: -0.36, y: -0.34, r: 0.22, teeth: 60, spokes: 5, mat: 'brass', z: -1.0, run: 'third' },
    { t: 'wheel', x: 0.1, y: 0.56, r: 0.15, teeth: 40, spokes: 4, mat: 'steel', z: -0.7, run: 'wind' },
    { t: 'wheel', x: -0.1, y: 0.72, r: 0.12, teeth: 32, spokes: 4, mat: 'steel', z: -0.7, run: 'wind2' },
    { t: 'wheel', x: 0.3, y: 0.0, r: 0.11, teeth: 15, spokes: 4, mat: 'steel', z: -0.85, run: 'escape' },
    { t: 'bridge', role: 'barrel', finish: 'stripes', z: 0, h: 0.9, pts: sector(104, 207, [[-0.6, -0.3], [-0.34, -0.1], [-0.16, 0.16], [-0.2, 0.46], [-0.26, 0.72]]) },
    { t: 'bridge', role: 'train', finish: 'stripes', z: 0, h: 0.9, pts: sector(223, 352, [[0.72, -0.07], [0.5, 0.0], [0.34, 0.14], [0.16, 0.06], [0.0, -0.2], [-0.24, -0.36], [-0.5, -0.5]]) },
    { t: 'disc', x: -0.52, y: 0.28, r: 0.25, teeth: 54, z: 0.32, face: 'sunray' },
    { t: 'disc', x: -0.82, y: -0.03, r: 0.115, teeth: 22, z: 0.32, face: 'snail' },
    { t: 'bridge', role: 'auto', finish: 'stripes', z: 0.42, h: 0.42, pts: blob([[-0.3, 0.02], [-0.2, 0.22], [0.02, 0.3], [0.2, 0.2], [0.27, -0.04], [0.12, -0.24], [-0.12, -0.27], [-0.28, -0.16]]) },
    { t: 'balance', x: bal[0], y: bal[1], r: 0.27, z: -0.45 },
    { t: 'bridge', role: 'cock', finish: 'stripes', z: 0.38, h: 0.6, pts: bar(...pol(12, 0.9), ...bal, 0.25, 0.14) },
    { t: 'regulator', x: bal[0], y: bal[1], r: 0.085, z: 0.42, turn: 150 },
    J(-0.36, -0.34), J(0.12, -0.44), J(0.45, -0.34), J(0.3, 0.0, 0.036), J(-0.15, 0.1, 0.036, 0.45), J(0.1, 0.1, 0.036, 0.45),
    S(...pol(114, 0.84), 30), S(...pol(198, 0.84), 110), S(-0.3, 0.52, 75, 0.04), S(...pol(233, 0.84), 60), S(...pol(342, 0.84), 140), S(-0.02, -0.55, 15), S(...pol(12, 0.84), 95, 0.05, 0.4),
    S(-0.2, -0.13, 40, 0.036, 0.45), S(0.14, -0.14, 100, 0.036, 0.45), S(-0.52, 0.28, 55, 0.06, 0.66), S(-0.82, -0.03, 10, 0.04, 0.66),
  ];
}

/** One broad bridge over barrel and train, as the Japanese automatics are built. */
function plate34(o = {}) {
  const bal = [0.46, 0.46];
  return [
    { t: 'wheel', x: 0.06, y: 0.52, r: 0.2, teeth: 56, spokes: 5, mat: 'brass', z: -0.9, run: 'third' },
    { t: 'wheel', x: 0.36, y: 0.02, r: 0.105, teeth: 15, spokes: 4, mat: 'steel', z: -0.85, run: 'escape' },
    { t: 'wheel', x: -0.3, y: 0.12, r: 0.17, teeth: 44, spokes: 0, mat: 'steel', z: -0.3, run: 'wind' },
    { t: 'bridge', role: 'barrel', finish: 'stripes', z: 0, h: 0.9, holes: [circle(-0.3, 0.12, 0.2), circle(-0.02, -0.5, 0.1)],
      pts: sector(118, 352, [[0.7, -0.06], [0.5, 0.0], [0.36, -0.16], [0.14, -0.08], [-0.04, 0.16], [-0.14, 0.44], [-0.3, 0.62]]) },
    { t: 'disc', x: -0.6, y: 0.4, r: 0.22, teeth: 48, z: 0.3, face: o.snail ? 'snail' : 'sunray' },
    { t: 'bridge', role: 'auto', finish: 'stripes', z: 0.42, h: 0.42, pts: bar(-0.26, 0.2, 0.2, -0.12, 0.3, 0.3) },
    { t: 'lever', z: 0.5, h: 0.22, pts: strip([[-0.3, 0.12], [-0.42, -0.12], [-0.34, -0.36]], 0.07) },
    { t: 'balance', x: bal[0], y: bal[1], r: 0.26, z: -0.45 },
    { t: 'bridge', role: 'cock', finish: 'stripes', z: 0.38, h: 0.6, pts: bar(...pol(72, 0.9), ...bal, 0.26, 0.14) },
    { t: 'regulator', x: bal[0], y: bal[1], r: 0.085, z: 0.42, turn: 20 },
    J(0.06, 0.52), J(0.36, 0.02, 0.036), J(0.3, -0.42), J(-0.02, -0.5, 0.036, -0.4), J(-0.5, -0.4),
    S(...pol(128, 0.84), 30), S(...pol(200, 0.84), 110), S(...pol(262, 0.84), 60), S(...pol(342, 0.84), 140), S(...pol(72, 0.84), 95, 0.05, 0.4),
    S(-0.26, 0.2, 40, 0.04, 0.45), S(0.2, -0.12, 100, 0.04, 0.45), S(-0.6, 0.4, 55, 0.055, 0.62), S(-0.34, -0.36, 80, 0.035, 0.52),
  ];
}

/** Self-winding cam chronograph: the stopwatch work lies on the back, under the rotor. */
function valjoux() {
  const bal = [0.56, 0.3];
  return [
    { t: 'wheel', x: -0.18, y: 0.5, r: 0.2, teeth: 80, spokes: 4, mat: 'steel', z: -0.4, run: 'minute' },
    { t: 'wheel', x: 0.28, y: 0.56, r: 0.13, teeth: 30, spokes: 4, mat: 'brass', z: -0.8, run: 'wind' },
    { t: 'wheel', x: 0.4, y: -0.1, r: 0.11, teeth: 15, spokes: 4, mat: 'steel', z: -0.85, run: 'escape' },
    { t: 'wheel', x: -0.3, y: -0.4, r: 0.24, teeth: 64, spokes: 5, mat: 'brass', z: -1.0, run: 'third' },
    { t: 'bridge', role: 'chrono', finish: 'stripes', z: 0, h: 0.9, holes: [circle(-0.18, 0.5, 0.16)], pts: sector(66, 196, [[-0.62, -0.16], [-0.3, -0.06], [0.0, 0.06], [0.14, 0.3], [0.2, 0.56], [0.3, 0.76]]) },
    { t: 'bridge', role: 'train', finish: 'stripes', z: 0, h: 0.9, pts: sector(210, 338, [[0.6, -0.26], [0.34, -0.26], [0.12, -0.12], [-0.16, -0.2], [-0.5, -0.34]]) },
    { t: 'cam', x: -0.62, y: 0.3, r: 0.14, z: 0.5 },
    { t: 'lever', z: 0.36, h: 0.3, pts: strip([pol(196, 0.86), [-0.8, 0.02], [-0.7, 0.2]], 0.1) },
    { t: 'lever', z: 0.36, h: 0.3, pts: [[-0.5, 0.2], [-0.42, 0.34], [-0.16, 0.26], [0.0, 0.12], [-0.04, 0.03], [-0.14, 0.1], [-0.1, 0.0], [-0.2, -0.02], [-0.3, 0.14]] },
    { t: 'lever', z: 0.36, h: 0.3, pts: strip([[-0.52, 0.5], [-0.36, 0.74], [-0.1, 0.84], [0.1, 0.8]], 0.075) },
    { t: 'spring', w: 0.022, z: 0.4, pts: spline([[-0.74, 0.42], [-0.6, 0.6], [-0.4, 0.62]]) },
    { t: 'spring', w: 0.022, z: 0.4, pts: spline([pol(160, 0.86), [-0.72, 0.1], [-0.56, 0.12]]) },
    { t: 'balance', x: bal[0], y: bal[1], r: 0.25, z: -0.45 },
    { t: 'bridge', role: 'cock', finish: 'stripes', z: 0.38, h: 0.6, pts: bar(...pol(-4, 0.9), ...bal, 0.25, 0.14) },
    { t: 'regulator', x: bal[0], y: bal[1], r: 0.085, z: 0.42, turn: 110 },
    J(-0.18, 0.5, 0.034, -0.02), J(0.0, 0.0, 0.05), J(-0.3, -0.4), J(0.16, -0.5), J(0.4, -0.1, 0.036), J(-0.46, 0.02, 0.036),
    S(...pol(76, 0.84), 30), S(...pol(128, 0.84), 110), S(...pol(186, 0.84), 75), S(...pol(220, 0.84), 60), S(...pol(328, 0.84), 140), S(...pol(-4, 0.84), 95, 0.05, 0.4),
    S(-0.62, 0.3, 30, 0.05, 0.82), S(-0.7, 0.2, 80, 0.034, 0.4), S(-0.42, 0.26, 10, 0.034, 0.4), S(-0.52, 0.5, 120, 0.034, 0.4), S(0.1, 0.8, 50, 0.034, 0.4),
  ];
}

/** Large hand-wound calibre of pocket-watch origin: a broad barrel bridge with the winding wheels on it, a train bridge, a big balance. */
function unitas() {
  const bal = [0.47, 0.44];
  return [
    { t: 'wheel', x: 0.1, y: 0.0, r: 0.3, teeth: 72, spokes: 5, mat: 'brass', z: -0.95, run: 'centre' },
    { t: 'wheel', x: 0.42, y: -0.4, r: 0.22, teeth: 60, spokes: 5, mat: 'brass', z: -1.1, run: 'third' },
    { t: 'wheel', x: 0.72, y: -0.06, r: 0.1, teeth: 15, spokes: 4, mat: 'steel', z: -0.85, run: 'escape' },
    { t: 'bridge', role: 'barrel', finish: 'stripes', z: 0, h: 0.95, pts: sector(98, 264, [[-0.02, -0.66], [0.02, -0.36], [-0.14, -0.06], [-0.12, 0.3], [0.04, 0.52], [0.0, 0.78]]) },
    { t: 'bridge', role: 'train', finish: 'stripes', z: 0, h: 0.95, pts: sector(276, 352, [[0.72, -0.22], [0.5, -0.12], [0.3, -0.22], [0.18, -0.46], [0.16, -0.76]]) },
    { t: 'disc', x: -0.44, y: -0.12, r: 0.34, teeth: 66, z: 0.36, face: 'sunray' },
    { t: 'disc', x: -0.74, y: 0.36, r: 0.19, teeth: 34, z: 0.36, face: 'snail' },
    { t: 'lever', z: 0.3, h: 0.26, pts: [[-0.56, -0.62], [-0.44, -0.5], [-0.36, -0.52], [-0.34, -0.6], [-0.46, -0.7]] },
    { t: 'spring', w: 0.024, z: 0.22, pts: spline([[-0.36, -0.56], [-0.16, -0.7], [-0.1, -0.84]]) },
    { t: 'balance', x: bal[0], y: bal[1], r: 0.36, z: -0.5, screws: 16 },
    { t: 'bridge', role: 'cock', finish: 'stripes', z: 0.4, h: 0.65, pts: bar(...pol(70, 0.88), ...bal, 0.3, 0.16) },
    { t: 'regulator', x: bal[0], y: bal[1], r: 0.09, z: 0.44, turn: 215, swan: true },
    J(0.1, 0.0, 0.05), J(0.42, -0.4), J(0.66, -0.56), J(0.72, -0.06, 0.038), J(0.3, -0.72, 0.036),
    S(...pol(110, 0.85), 30), S(...pol(182, 0.87), 110), S(...pol(252, 0.85), 75), S(...pol(286, 0.85), 60), S(...pol(342, 0.85), 140), S(...pol(70, 0.84), 95, 0.055, 0.42),
    S(-0.44, -0.12, 55, 0.075, 0.72), S(-0.74, 0.36, 10, 0.055, 0.72), S(-0.5, -0.6, 40, 0.034, 0.32),
  ];
}

/** Small thin hand-wound calibre: a barrel bridge and two finger bridges fanned round the centre. */
function peseux() {
  const bal = [0.52, 0.2];
  return [
    { t: 'wheel', x: 0.02, y: -0.06, r: 0.28, teeth: 70, spokes: 5, mat: 'brass', z: -0.9, run: 'centre' },
    { t: 'wheel', x: 0.3, y: -0.52, r: 0.2, teeth: 56, spokes: 5, mat: 'brass', z: -1.0, run: 'third' },
    { t: 'wheel', x: 0.6, y: -0.2, r: 0.1, teeth: 15, spokes: 4, mat: 'steel', z: -0.85, run: 'escape' },
    { t: 'bridge', role: 'barrel', finish: 'stripes', z: 0, h: 0.8, pts: sector(62, 246, [[-0.26, -0.6], [-0.2, -0.3], [0.0, -0.3], [0.16, -0.1], [0.14, 0.2], [0.22, 0.5], [0.36, 0.7]]) },
    { t: 'bridge', role: 'train', finish: 'stripes', z: 0, h: 0.8, pts: bar(...pol(274, 0.86), 0.2, -0.34, 0.36, 0.22) },
    { t: 'bridge', role: 'train', finish: 'stripes', z: 0, h: 0.8, pts: bar(...pol(318, 0.86), 0.52, -0.22, 0.3, 0.17) },
    { t: 'disc', x: -0.3, y: 0.26, r: 0.31, teeth: 60, z: 0.32, face: 'sunray' },
    { t: 'disc', x: -0.74, y: -0.04, r: 0.16, teeth: 28, z: 0.32, face: 'snail' },
    { t: 'spring', w: 0.024, z: 0.2, pts: spline([[-0.6, 0.56], [-0.3, 0.7], [0.0, 0.66]]) },
    { t: 'balance', x: bal[0], y: bal[1], r: 0.26, z: -0.45 },
    { t: 'bridge', role: 'cock', finish: 'stripes', z: 0.36, h: 0.55, pts: bar(...pol(36, 0.9), ...bal, 0.26, 0.14) },
    { t: 'regulator', x: bal[0], y: bal[1], r: 0.085, z: 0.4, turn: 250 },
    J(0.02, -0.06, 0.05), J(0.2, -0.36), J(0.52, -0.22, 0.036), J(0.02, -0.66),
    S(...pol(74, 0.85), 30), S(...pol(170, 0.87), 110), S(...pol(236, 0.85), 75), S(...pol(274, 0.8), 60), S(...pol(318, 0.8), 140), S(...pol(36, 0.84), 95, 0.05, 0.4),
    S(-0.3, 0.26, 55, 0.07, 0.66), S(-0.74, -0.04, 10, 0.045, 0.66),
  ];
}

/** Hand-wound column-wheel chronograph: the whole stopwatch work is laid out on the back. */
function venus() {
  const bal = [0.3, -0.56];
  return [
    { t: 'wheel', x: 0.56, y: -0.14, r: 0.17, teeth: 48, spokes: 4, mat: 'brass', z: -0.9, run: 'third' },
    { t: 'wheel', x: -0.28, y: -0.5, r: 0.22, teeth: 60, spokes: 5, mat: 'brass', z: -1.0, run: 'centre' },
    { t: 'bridge', role: 'barrel', finish: 'stripes', z: 0, h: 0.9, pts: sector(128, 262, [[-0.14, -0.72], [-0.3, -0.46], [-0.3, -0.16], [-0.42, 0.12], [-0.46, 0.44]]) },
    { t: 'bridge', role: 'train', finish: 'stripes', z: 0, h: 0.9, pts: sector(-22, 62, [[0.34, 0.66], [0.5, 0.36], [0.5, 0.06], [0.7, -0.1]]) },
    { t: 'disc', x: -0.64, y: -0.14, r: 0.2, teeth: 40, z: 0.32, face: 'sunray' },
    { t: 'disc', x: -0.78, y: 0.22, r: 0.12, teeth: 22, z: 0.32, face: 'snail' },
    // the stopwatch: the fine-toothed centre wheel, the minute counter it advances, and the clutch wheel that feeds it
    { t: 'wheel', x: 0, y: 0, r: 0.34, teeth: 120, spokes: 4, mat: 'steel', z: 0.3, run: 'chrono', hub: 0.12 },
    { t: 'wheel', x: 0.34, y: 0.5, r: 0.17, teeth: 60, spokes: 4, mat: 'steel', z: 0.3, run: 'minute' },
    { t: 'wheel', x: 0.44, y: -0.02, r: 0.105, teeth: 40, spokes: 4, mat: 'brass', z: 0.3, run: 'clutch' },
    { t: 'column', x: -0.2, y: 0.66, r: 0.115, n: 6, z: 0.2 },
    { t: 'lever', z: 0.56, h: 0.3, pts: [...bar(0.78, -0.34, 0.44, -0.02, 0.2, 0.12)] }, // coupling clutch
    { t: 'lever', z: 0.56, h: 0.3, pts: strip([pol(150, 0.84), [-0.6, 0.62], [-0.34, 0.7]], 0.09) }, // operating lever, from the start pusher
    { t: 'lever', z: 0.56, h: 0.3, pts: [[-0.5, 0.3], [-0.4, 0.44], [-0.14, 0.4], [0.02, 0.22], [0.2, 0.36], [0.26, 0.3], [0.08, 0.1], [-0.02, 0.12], [-0.16, 0.26], [-0.34, 0.24]] }, // reset hammer, two faces
    { t: 'lever', z: 0.56, h: 0.3, pts: strip([[-0.44, -0.04], [-0.38, 0.08], [-0.3, 0.02]], 0.07) }, // brake
    { t: 'bridge', role: 'chrono', finish: 'stripes', z: 0.9, h: 0.4, pts: [...bar(...pol(58, 0.9), 0, 0, 0.2, 0.16)] },
    { t: 'spring', w: 0.022, z: 0.6, pts: spline([pol(100, 0.86), pol(118, 0.87), [-0.44, 0.62]]) },
    { t: 'spring', w: 0.022, z: 0.6, pts: spline([[-0.74, 0.44], [-0.6, 0.36], [-0.5, 0.36]]) },
    { t: 'spring', w: 0.022, z: 0.6, pts: spline([pol(-12, 0.86), pol(-26, 0.85), [0.72, -0.4]]) },
    { t: 'balance', x: bal[0], y: bal[1], r: 0.27, z: -0.45, screws: 14 },
    { t: 'bridge', role: 'cock', finish: 'stripes', z: 0.38, h: 0.6, pts: bar(...pol(-34, 0.9), ...bal, 0.25, 0.14) },
    { t: 'regulator', x: bal[0], y: bal[1], r: 0.085, z: 0.42, turn: 60 },
    J(0, 0, 0.045, 0.92), J(0.34, 0.5, 0.036, 0.92), J(0.44, -0.02, 0.034, 0.58), J(0.56, -0.14, 0.036), J(-0.28, -0.5), J(-0.02, -0.74, 0.036),
    S(...pol(138, 0.85), 30), S(...pol(196, 0.87), 110), S(...pol(252, 0.85), 75), S(...pol(-12, 0.86), 60), S(...pol(52, 0.86), 140), S(...pol(-34, 0.84), 95, 0.05, 0.4),
    S(...pol(58, 0.82), 15, 0.045, 0.92), S(-0.2, 0.66, 20, 0.05, 0.86), S(0.78, -0.34, 70, 0.04, 0.58), S(-0.5, 0.36, 100, 0.034, 0.58), S(-0.44, -0.04, 30, 0.034, 0.58),
    S(-0.64, -0.14, 55, 0.055, 0.66), S(-0.78, 0.22, 10, 0.04, 0.66),
  ];
}

/** A battery movement: a moulded holder, the cell under its clamp, the coil, the circuit. */
function quartz(c, kind) {
  const name = c.name.replace(/\s*\(.*\)/, '').toUpperCase();
  const solar = kind === 'solar', meca = kind === 'meca', small = kind === 'small';
  const cell = solar ? { x: 0.46, y: -0.34, r: 0.23 } : meca ? { x: -0.36, y: -0.34, r: 0.36 } : small ? { x: 0.26, y: -0.12, r: 0.5 } : { x: 0.3, y: -0.14, r: 0.44 };
  const parts = [
    { t: 'holder', r0: small ? 0.8 : 0.86, r1: 0.99, z: 0 },
    { t: 'bridge', role: 'module', finish: 'grain', z: -0.3, h: 0.5, pts: circle(0, 0, small ? 0.8 : 0.86) },
  ];
  if (meca) {
    // the stopwatch half is mechanical: a steel bridge, the hammer and its lever, the heart-cam wheels
    parts.push(
      { t: 'wheel', x: 0.14, y: 0.34, r: 0.2, teeth: 64, spokes: 4, mat: 'brass', z: -0.2, run: 'chrono' },
      { t: 'wheel', x: 0.56, y: 0.1, r: 0.14, teeth: 44, spokes: 4, mat: 'brass', z: -0.2, run: 'minute' },
      { t: 'bridge', role: 'chrono', finish: 'stripes', z: 0.3, h: 0.4, holes: [circle(0.14, 0.34, 0.12)], pts: sector(-18, 96, [[-0.1, 0.5], [-0.06, 0.2], [0.2, 0.06], [0.42, -0.1], [0.66, -0.16]], 0.84) },
      { t: 'lever', z: 0.62, h: 0.24, pts: [[0.72, 0.36], [0.62, 0.5], [0.34, 0.5], [0.2, 0.4], [0.24, 0.32], [0.36, 0.4], [0.5, 0.36], [0.6, 0.24], [0.68, 0.26]] },
      { t: 'lever', z: 0.62, h: 0.24, pts: strip([pol(64, 0.78), [0.2, 0.62], [-0.02, 0.56]], 0.07) },
      { t: 'spring', w: 0.022, z: 0.66, pts: spline([pol(20, 0.78), [0.66, 0.44], [0.5, 0.56]]) },
      S(0.14, 0.34, 20, 0.036, 0.34), S(0.56, 0.1, 80, 0.045, 0.34), S(...pol(84, 0.74), 40, 0.04, 0.34), S(...pol(-8, 0.74), 110, 0.04, 0.34), S(0.62, 0.5, 60, 0.03, 0.64),
    );
  }
  const boardPts = meca ? sector(104, 196, [[-0.5, -0.02], [-0.2, 0.1], [-0.16, 0.5]], 0.84) : solar ? sector(60, 215, [[-0.3, -0.3], [0.0, -0.06], [0.2, 0.3], [0.3, 0.6]], 0.84) : sector(86, 172, [[-0.5, 0.1], [-0.16, 0.2], [-0.04, 0.5]], small ? 0.78 : 0.84);
  const pads = meca ? [[-0.5, 0.44], [-0.32, 0.6], [-0.64, 0.22], [-0.3, 0.3]] : solar ? [[-0.5, 0.42], [-0.3, 0.62], [-0.62, 0.1], [-0.1, 0.6], [-0.2, 0.2], [0.14, 0.62], [-0.56, -0.2]] : [[-0.5, 0.42], [-0.3, 0.58], [-0.18, 0.4], [-0.62, 0.3]];
  parts.push({ t: 'board', z: 0.12, h: 0.22, pts: boardPts, pads });
  parts.push({ t: 'chip', x: meca ? -0.44 : solar ? -0.36 : -0.4, y: meca ? 0.36 : solar ? 0.3 : 0.44, w: solar ? 0.3 : 0.2, h: solar ? 0.24 : 0.16, turn: solar ? 30 : 40, z: 0.34 });
  if (solar) parts.push({ t: 'chip', x: 0.0, y: 0.36, w: 0.16, h: 0.12, turn: -20, z: 0.34 }, { t: 'cell', z: 0.1, pts: bar(-0.02, -0.66, 0.14, -0.6, 0.14) });
  // the coil: copper wire on a core, lugs at both ends
  const coil = meca ? [-0.84, 0.02, -0.3, 0.12] : solar ? [0.34, 0.5, 0.74, 0.0] : small ? [-0.66, 0.02, -0.34, -0.5] : [-0.76, 0.0, -0.34, -0.6];
  parts.push({ t: 'coil', x0: coil[0], y0: coil[1], x1: coil[2], y1: coil[3], w: small ? 0.2 : 0.17, z: 0.2 });
  parts.push({ t: 'wheel', x: meca ? 0.1 : -0.06, y: meca ? -0.56 : -0.64, r: 0.115, teeth: 24, spokes: 4, mat: 'brass', z: -0.05, run: 'third' });
  parts.push({ t: 'battery', ...cell, z: 0.5, text: solar ? 'MT920' : small ? 'SR626SW' : meca ? 'SR936SW' : 'SR1130W' });
  // the clamp that holds the cell and takes its current
  const k = cell.r;
  parts.push({ t: 'lever', gilt: true, z: 0.66, h: 0.12, pts: strip([[cell.x - k * 1.12, cell.y + k * 0.52], [cell.x - k * 0.5, cell.y + k * 0.62], [cell.x + k * 0.1, cell.y + k * 0.3]], k * 0.26) });
  parts.push(S(cell.x - k * 1.12, cell.y + k * 0.52, 30, 0.04, 0.68));
  parts.push(S(...pol(250, small ? 0.66 : 0.72), 70, 0.04, 0.22), S(...pol(small ? 60 : meca ? 220 : 30, small ? 0.66 : 0.72), 120, 0.04, meca ? 0.22 : 0.22));
  if (c.jewels) parts.push(J(-0.06, -0.64, 0.03, 0.02));
  parts.push({ t: 'text', text: `${name}  \u00b7  ${c.jewels ? `${c.jewels} JEWELS` : 'NO JEWELS'}  \u00b7  ${c.origin === 'Switzerland' ? 'SWISS PARTS' : (c.origin || 'JAPAN').toUpperCase()}`, r: small ? 0.89 : 0.925, mid: 270, z: 0.02, ink: '#3c3d42' });
  return parts;
}

// ---------- which calibre is which ----------
// tone: the plating of the bridges. turn / flip: the same architecture seen as that calibre lays it out.
const FAMILY = {
  'sellita-sw200-1': ['eta', { rotor: 'solid' }], 'seagull-st2130': ['eta', { rotor: 'solid', tone: '#c9c7c2', turn: 8 }],
  'sellita-sw260-1': ['eta', { rotor: 'solid', turn: -14 }], 'sellita-sw290-1': ['eta', { rotor: 'solid', turn: 14 }], 'sellita-sw280-1': ['eta', { rotor: 'solid', turn: -8 }],
  'sellita-sw300-1': ['eta', { rotor: 'ring', flip: true, turn: 6 }], 'ljp-g100': ['eta', { rotor: 'spoke', flip: true, turn: -18, tone: '#bfc2c9' }],
  'miyota-9015': ['plate34', { rotor: 'slot', tone: '#c6c8cd' }], 'miyota-9039': ['plate34', { rotor: 'slot', tone: '#c6c8cd' }], 'miyota-9130': ['plate34', { rotor: 'slot', tone: '#c6c8cd', turn: 10 }],
  'miyota-8215': ['plate34', { rotor: 'plainwide', tone: '#b9bbc0', flip: true, snail: true }],
  'tmi-nh35a': ['plate34', { rotor: 'seiko', tone: '#b4b6bb', turn: -24, snail: true }], 'tmi-nh38a': ['plate34', { rotor: 'seiko', tone: '#b4b6bb', turn: -24, snail: true }], 'tmi-nh34a': ['plate34', { rotor: 'seiko', tone: '#b4b6bb', turn: -24, snail: true }],
  'eta-7750': ['valjoux', { rotor: 'solid' }], 'eta-7753': ['valjoux', { rotor: 'solid' }], 'sellita-sw500-1': ['valjoux', { rotor: 'ring' }], 'sellita-sw510': ['valjoux', { rotor: 'ring', turn: 6 }], 'sellita-sw510-bh': ['valjoux', { rotor: 'ring', turn: 6 }],
  'eta-6497-1': ['unitas', {}], 'eta-6498-1': ['unitas', { flipY: true }], 'seagull-st3600': ['unitas', { tone: '#c9c7c2' }],
  'peseux-7001': ['peseux', {}], 'seagull-st1901': ['venus', { tone: '#d2d0ca', blued: true }],
  'miyota-2035': ['quartz', { kind: 'small', tone: '#c9b27a' }], 'ronda-715': ['quartz', { kind: 'plain', tone: '#d2b56e' }], 'epson-vs42': ['quartz', { kind: 'solar', tone: '#b9bcc4' }],
  'tmi-vk63': ['quartz', { kind: 'meca', tone: '#c4c6cb' }], 'tmi-vk64': ['quartz', { kind: 'meca', tone: '#c4c6cb', flip: true }],
};
const LAYOUT = { eta, plate34, valjoux, unitas, peseux, venus };

const turnPts = (pts, o) => pts.map(([x, y]) => {
  if (o.flip) x = -x;
  if (o.flipY) y = -y;
  const a = (o.turn || 0) * D, c = Math.cos(a), s = Math.sin(a);
  return [x * c - y * s, x * s + y * c];
});
function turned(part, o) {
  if (!o.flip && !o.flipY && !o.turn) return part;
  const q = { ...part }, sign = (o.flip ? -1 : 1) * (o.flipY ? -1 : 1);
  if (q.pts) { q.pts = turnPts(q.pts, o); if (sign < 0) q.pts.reverse(); }
  if (q.holes) q.holes = q.holes.map((h) => turnPts(h, o));
  if (q.pads) q.pads = turnPts(q.pads, o);
  if ('x' in q) [[q.x, q.y]] = turnPts([[q.x, q.y]], o);
  if ('x0' in q) { [[q.x0, q.y0]] = turnPts([[q.x0, q.y0]], o); [[q.x1, q.y1]] = turnPts([[q.x1, q.y1]], o); }
  if ('turn' in q && q.t !== 'screw') q.turn = sign * q.turn + (o.turn || 0) + (o.flip ? 180 : 0);
  return q;
}

/**
 * The movement of a calibre as it is seen from the back.
 * `calibre` is the catalogue entry (with its `key`); `decor` is 'plain' | 'decorated' | 'custom-rotor'.
 * Returns { family, electric, tone, rich, blued, chatons, parts, rotor } with parts deepest first.
 */
export function movementSpec(calibre, key, decor = 'plain') {
  const c = calibre, electric = c.type === 'quartz' || c.type === 'solar';
  const [family, o] = FAMILY[key] ?? (electric ? ['quartz', { kind: 'plain', tone: '#c9b27a' }] : c.type === 'manual' ? ['unitas', {}] : c.complications?.includes('chrono') ? ['valjoux', { rotor: 'solid' }] : ['eta', { rotor: 'solid' }]);
  const rich = !electric && decor !== 'plain';
  const parts = (electric ? quartz(c, o.kind) : LAYOUT[family](o)).map((p) => turned(p, o));
  for (const p of parts) if (p.t === 'bridge' && p.finish === 'stripes' && !rich) p.finish = 'grain';
  let rotor = null;
  if (c.type === 'automatic') {
    const own = decor === 'custom-rotor';
    const words = NUMBER_WORDS[c.jewels] ?? String(c.jewels);
    rotor = {
      style: own ? 'own' : o.rotor ?? 'solid', rim: own ? 0.7 : 0.76, hub: 0.2, gold: rich,
      text: own ? '' : `${c.name.replace(/\s*\(.*\)/, '').toUpperCase()}  \u00b7  ${words} JEWELS  \u00b7  ${c.origin === 'Switzerland' ? 'SWISS MADE' : (c.origin || '').toUpperCase()}`.replace(/\s+\u00b7\s+$/, ''),
    };
  }
  return { family, kind: o.kind ?? null, electric, tone: o.tone ?? '#cdd0d6', rich, blued: rich || Boolean(o.blued), chatons: rich, parts, rotor };
}

/** The outline of a rotor in unit radius, weight downward: { plate, holes, weight }. */
export function rotorOutline(rotor) {
  const R1 = 0.955, hub = rotor.hub, a0 = 184, a1 = 356;
  // the plate: the half disc below, closed round the top of the hub
  const body = [...arc(0, 0, R1, a0, a1, 3), ...arc(0, 0, hub, -4, 184, 12)];
  const holes = [];
  const window_ = (m0, m1, r0, r1) => [...arc(0, 0, r1, m0, m1, 3), ...arc(0, 0, r0, m1, m0, 3)];
  if (rotor.style === 'own' || rotor.style === 'spoke') for (const mid of [218, 270, 322]) holes.push(window_(mid - 19, mid + 19, 0.32, rotor.rim - 0.06));
  else if (rotor.style === 'slot') for (const mid of [226, 314]) holes.push(window_(mid - 22, mid + 22, 0.4, 0.56));
  else if (rotor.style === 'ring') for (const mid of [204, 270, 336]) holes.push(circle(...pol(mid, 0.46), 0.075));
  return { plate: body, holes, weight: [...arc(0, 0, R1, a0, a1, 3), ...arc(0, 0, rotor.rim, a1, a0, 3)], step: [...arc(0, 0, rotor.rim + 0.035, a0 + 1.5, a1 - 1.5, 3), ...arc(0, 0, rotor.rim - 0.05, a1 - 1.5, a0 + 1.5, 3)] };
}

export const MOVEMENT_FAMILIES = FAMILY;
