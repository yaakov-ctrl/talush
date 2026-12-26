// Buckles and clasps for the 3D model, made as the real ones are: a pin buckle milled from solid with chamfers, ears, a spring
// bar and a shaped tongue seated in its notch; folding clasps with a crowned cover, hinge knuckles, push buttons, blades,
// a safety catch, fine adjustment and a diver's extension where the option says so; a butterfly clasp with its bridge,
// buttons and two pairs of blades. render3d.js hands over its tools (`T`): mesh, onStrap, basis.
//
// Along a strap path everything is placed by `v` (mm along, from the place the clasp is measured from), `u` (across) and
// `n` (outward from the wrist).

const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const smooth = (t) => { const x = clamp(t, 0, 1); return x * x * (3 - 2 * x); };

/** Normals that are smooth over gentle curves and crisp at real edges (faces meeting at more than `deg`). */
function creased(THREE, geo, deg = 32) {
  const pos = geo.attributes.position, n = pos.count, cos = Math.cos((deg * Math.PI) / 180);
  const face = new Float32Array(n * 3), key = new Array(n), at = new Map();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < n; i += 3) {
    a.fromBufferAttribute(pos, i); b.fromBufferAttribute(pos, i + 1); c.fromBufferAttribute(pos, i + 2);
    b.sub(a); c.sub(a); b.cross(c); // area-weighted
    for (let k = 0; k < 3; k++) { face[(i + k) * 3] = b.x; face[(i + k) * 3 + 1] = b.y; face[(i + k) * 3 + 2] = b.z; }
  }
  for (let i = 0; i < n; i++) {
    key[i] = `${Math.round(pos.getX(i) * 400)},${Math.round(pos.getY(i) * 400)},${Math.round(pos.getZ(i) * 400)}`;
    if (!at.has(key[i])) at.set(key[i], []);
    at.get(key[i]).push(i);
  }
  const out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const fx = face[i * 3], fy = face[i * 3 + 1], fz = face[i * 3 + 2], fl = Math.hypot(fx, fy, fz) || 1;
    let x = 0, y = 0, z = 0;
    for (const j of at.get(key[i])) {
      const gx = face[j * 3], gy = face[j * 3 + 1], gz = face[j * 3 + 2], gl = Math.hypot(gx, gy, gz) || 1;
      if ((fx * gx + fy * gy + fz * gz) / (fl * gl) >= cos) { x += gx; y += gy; z += gz; }
    }
    const l = Math.hypot(x, y, z) || 1;
    out[i * 3] = x / l; out[i * 3 + 1] = y / l; out[i * 3 + 2] = z / l;
  }
  geo.setAttribute('normal', new THREE.BufferAttribute(out, 3));
  return geo;
}

/**
 * A solid swept along the path from v0 to v1. `profile(k, v)` gives its cross-section at share k as a closed ring of
 * [u, n, surface] (the same count everywhere); `surface` (0 or 1) names the material of the face that starts at that point.
 * Returns a geometry with two groups: 0 the worked faces, 1 the bright edges.
 */
function sweep(THREE, path, v0, v1, profile, { step = 0.5, crease = 32 } = {}) {
  const steps = Math.max(2, Math.ceil(Math.abs(v1 - v0) / step)), rings = [];
  for (let i = 0; i <= steps; i++) {
    const k = i / steps, f = path.at(lerp(v0, v1, k));
    rings.push(profile(k, lerp(v0, v1, k)).map(([u, n, m]) => ({ p: f.p.clone().addScaledVector(f.X, u).addScaledVector(f.N, n), m: m || 0 })));
  }
  const tris = [[], []], M = rings[0].length;
  const centre = (ring) => ring.reduce((s, q) => s.add(q.p), new THREE.Vector3()).multiplyScalar(1 / ring.length);
  // which way round the ring runs, so every face looks outward
  const c0 = centre(rings[0]), c1 = centre(rings[1]), along = c1.clone().sub(c0);
  let turn = 0;
  for (let j = 0; j < M; j++) { const a = rings[0][j].p.clone().sub(c0), b = rings[0][(j + 1) % M].p.clone().sub(c0); turn += a.cross(b).dot(along); }
  const flip = turn < 0;
  const tri = (m, a, b, c) => { if (flip) tris[m].push(a, c, b); else tris[m].push(a, b, c); };
  for (let i = 0; i < steps; i++) for (let j = 0; j < M; j++) {
    const a = rings[i][j], b = rings[i][(j + 1) % M], c = rings[i + 1][(j + 1) % M], e = rings[i + 1][j];
    tri(a.m, a.p, b.p, c.p); tri(a.m, a.p, c.p, e.p);
  }
  for (const [ring, back] of [[rings[0], true], [rings[steps], false]]) {
    const c = centre(ring);
    for (let j = 0; j < M; j++) { const a = ring[j].p, b = ring[(j + 1) % M].p; if (back) tri(1, c, b, a); else tri(1, c, a, b); }
  }
  const pos = [];
  const geo = new THREE.BufferGeometry();
  for (const list of tris) for (const p of list) pos.push(p.x, p.y, p.z);
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const uv = []; for (let i = 0; i < pos.length; i += 3) uv.push(pos[i] * 0.1, pos[i + 1] * 0.1);
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.addGroup(0, tris[0].length, 0); geo.addGroup(tris[0].length, tris[1].length, 1);
  return creased(THREE, geo, crease);
}

/**
 * The section of a plate: `w` wide, from n0 (inside) to n1 (outside), a chamfer `ch` on its outside edges, the outside face
 * crowned by `crown` mm in the middle. The outside face is surface 0, everything else 1.
 */
function plateSection(w, n0, n1, { ch = 0.3, crown = 0, u = 0, both = false } = {}) {
  const h = w / 2, c = Math.min(ch, h * 0.6, (n1 - n0) * 0.45), out = [];
  const N = crown ? 8 : 1;
  for (let i = 0; i <= N; i++) { const t = i / N, x = lerp(-h + c, h - c, t); out.push([u + x, n1 + crown * (1 - (2 * t - 1) ** 2), i < N ? 0 : 1]); }
  out.push([u + h, n1 - c, 1], [u + h, n0 + (both ? c : 0.08), 1], [u + h - (both ? c : 0.08), n0, both ? 0 : 1], [u - h + (both ? c : 0.08), n0, 1], [u - h, n0 + (both ? c : 0.08), 1], [u - h, n1 - c, 1]);
  return out;
}

/** A path through free points (Vector3), keeping `X` across: for a tongue that leaves the strap. s runs 0..length. */
function freePath(THREE, pts, X, N0) {
  const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.5), length = curve.getLength();
  return { length, at: (s) => { const k = clamp(s / length, 0, 1), T = curve.getTangentAt(k).normalize(); let N = new THREE.Vector3().crossVectors(X, T).normalize(); if (N.dot(N0) < 0) N.negate(); return { p: curve.getPointAt(k), T, X: X.clone(), N }; } };
}

function kitOf(T, g, path, zero, metal, bright, dark) {
  const { THREE, mesh, onStrap, basis } = T;
  const shifted = { at: (v) => path.at(zero + v) };
  /** A plate along the strap: from v0 to v1, `w` wide (number or function of v), between n0 and n1. `round` eases the plan corners, `fall` lets the ends drop. */
  const plate = (v0, v1, n0, n1, w, o = {}) => {
    const len = Math.abs(v1 - v0), wide = typeof w === 'function' ? w : () => w;
    const section = (k, v) => {
      const e = Math.min(k, 1 - k) * len; let ww = wide(v) * lerp(1, o.narrow ?? 1, k), top = n1;
      if (o.round && e < o.round) ww -= 2 * o.round * (1 - Math.sqrt(Math.max(0, 1 - (1 - e / o.round) ** 2)));
      if (o.fall && e < o.fall) top = n1 - (n1 - n0) * 0.55 * (1 - Math.sqrt(Math.max(0, 1 - (1 - e / o.fall) ** 2)));
      return plateSection(Math.max(0.3, ww), n0, top, o);
    };
    return mesh(g, sweep(THREE, shifted, v0, v1, section, { step: o.round || o.fall ? 0.25 : 0.6 }), o.materials ?? [metal, bright]);
  };
  const put = (geo, v, n, u = 0, material = bright) => { const { f, p } = onStrap(path, zero + v, u, n); return basis(mesh(g, geo, material), f, p); };
  /** A round bar lying across the strap. */
  const rod = (v, n, len, r, u = 0, material = bright) => put(new THREE.CylinderGeometry(r, r, len, 28).rotateZ(Math.PI / 2), v, n, u, material);
  /** A hinge: knuckles side by side on one pin. */
  const hinge = (v, n, len, r, count = 3) => {
    const gap = 0.18, each = (len - gap * (count - 1)) / count;
    for (let i = 0; i < count; i++) rod(v, n, each, r, -len / 2 + each / 2 + i * (each + gap), i % 2 ? metal : bright);
    rod(v, n, len + 0.3, r * 0.42, 0, dark);
    for (const s of [-1, 1]) rod(v, n, 0.12, r * 0.5, s * (len / 2 + 0.07), bright);
  };
  /** A release button standing out of each side: a domed cap with a turned ring. */
  const buttons = (v, n, half, r = 1.25, out = 0.9) => {
    for (const s of [-1, 1]) {
      const cap = new THREE.LatheGeometry([[0, out + 0.16], [r * 0.5, out + 0.12], [r * 0.86, out], [r, out - 0.22], [r, -0.3]].map(([x, y]) => new THREE.Vector2(x, y)), 28).rotateZ(-s * Math.PI / 2);
      put(cap, v, n, s * half, bright);
      put(new THREE.TorusGeometry(r * 0.52, 0.06, 6, 28).rotateY(Math.PI / 2), v, n, s * (half + out + 0.1), dark);
      put(new THREE.TorusGeometry(r * 1.12, 0.14, 6, 28).rotateY(Math.PI / 2), v, n, s * (half + 0.02), dark); // the gap it slides in
    }
  };
  /** Holes drilled in a side wall for fine adjustment, a spring-bar end showing in one of them. */
  const holes = (v0, count, gap, n, half, taken = 1) => {
    for (const s of [-1, 1]) for (let k = 0; k < count; k++) {
      rod(v0 + k * gap, n, 0.12, 0.46, s * (half + 0.02), dark);
      if (k === taken) rod(v0 + k * gap, n, 0.2, 0.3, s * (half + 0.06), bright);
    }
  };
  /** Two blades folded flat on each other under the band, hinged at `far`; the lower one is slimmer and carries the catch. */
  const blades = (near, far, n, w) => {
    const dir = Math.sign(far - near), a = Math.min(near, far), b = Math.max(near, far);
    plate(a, b, n - 0.42, n + 0.42, w, { ch: 0.16, round: 1.2, both: true });
    plate(a + 1.2, b - 1.2, n - 1.36, n - 0.52, w - 3.4, { ch: 0.16, round: 1.0, both: true });
    plate(a + 4, b - 4, n + 0.42, n + 0.5, w * 0.34, { ch: 0.04, materials: [bright, bright] }); // the polished rib a blade is stiffened with
    hinge(far, n - 0.48, w + 0.6, 0.98);
    rod(near + dir * 0.2, n - 0.94, w - 3, 0.62);
  };
  return { plate, put, rod, hinge, buttons, holes, blades, shifted };
}

/**
 * A pin buckle at the end of the short piece of a strap. `frameAt(u, ds, n)` is render3d's own measure: across, along past the
 * strap end, outward. The frame pivots on the spring bar under the long piece and its far bar lies over it.
 */
function pinBuckle(T, { g, shape, metal, bright, dark, end, at, w }) {
  const { THREE, mesh, basis } = T;
  const reach = 7.8, tilt = 4.1;
  const arm = shape === 'tang' ? 1.9 : shape === 'square' ? 2.4 : 2.4, thick = shape === 'tang' ? 1.9 : shape === 'square' ? 2.0 : 2.3;
  const hi = w + 0.55, ho = hi + arm; // half widths inside and outside, at the ears
  const y0 = -2.0, y1 = reach + 1.7, bar = shape === 'tang' ? 2.1 : 2.6;
  const k = shape === 'tang' ? 0.72 : 1; // a tapered buckle narrows toward its tip
  const corner = shape === 'square' ? 0.5 : shape === 'tang' ? 1.6 : 2.6, inner = shape === 'square' ? 0.3 : 1.2;
  const half = (y, h) => h * lerp(1, k, smooth((y - y0) / (y1 - y0)));
  // the outline in plan, walked densely so the solid can be shaped afterwards
  const loop = (h, ya, yb, r) => {
    const pts = [], q = (x, y) => pts.push(new THREE.Vector2(x, y));
    const h1 = half(yb, h), h0 = half(ya, h), n = 10;
    for (let i = 0; i <= 14; i++) q(lerp(-h0 + 0.5, h0 - 0.5, i / 14), ya); // the rear edge
    for (let i = 1; i <= n; i++) { const a = -Math.PI / 2 + (i / n) * (Math.PI / 2); q(h0 - 0.5 + 0.5 * Math.cos(a), ya + 0.5 + 0.5 * Math.sin(a)); }
    for (let i = 1; i < 16; i++) { const y = lerp(ya + 0.5, yb - r, i / 16); q(half(y, h), y); }
    for (let i = 0; i <= n; i++) { const a = (i / n) * (Math.PI / 2); q(h1 - r + r * Math.cos(a), yb - r + r * Math.sin(a)); }
    for (let i = 1; i < 22; i++) q(lerp(h1 - r, -h1 + r, i / 22), yb); // the far bar
    for (let i = 0; i <= n; i++) { const a = Math.PI / 2 + (i / n) * (Math.PI / 2); q(-h1 + r + r * Math.cos(a), yb - r + r * Math.sin(a)); }
    for (let i = 1; i < 16; i++) { const y = lerp(yb - r, ya + 0.5, i / 16); q(-half(y, h), y); }
    for (let i = 0; i < n; i++) { const a = Math.PI + (i / n) * (Math.PI / 2); q(-h0 + 0.5 + 0.5 * Math.cos(a), ya + 0.5 + 0.5 * Math.sin(a)); }
    return pts;
  };
  // a U open at the back: the spring bar is its fourth side, and the ears stand free at each end of it
  const outer = loop(ho, y0, y1, corner).filter((p) => !(Math.abs(p.y - y0) < 1e-6 && Math.abs(p.x) < hi + 0.01));
  const first = outer.findIndex((p) => Math.abs(p.y - y0) < 1e-6 && p.x > 0);
  const inside = loop(hi, y0, y1 - bar, inner).filter((p) => p.y > y0 + 0.55).reverse();
  const outline = new THREE.Shape([...outer.slice(first), ...outer.slice(0, first), new THREE.Vector2(-hi, y0), ...inside, new THREE.Vector2(hi, y0)]);
  const bevel = shape === 'square' ? 0.24 : 0.42;
  const geo = new THREE.ExtrudeGeometry(outline, { depth: thick - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: shape === 'square' ? 1 : 3, curveSegments: 4 });
  geo.translate(0, 0, -thick / 2 + bevel);
  // shape the solid: the far bar is cut down in the middle where the tongue rests, the sides rise in a soft arch, the classic bar is rounded
  const pos = geo.attributes.position, notch = 1.25;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    if (y > y1 - bar - 0.3 && z > 0) z -= 0.5 * (1 - smooth((Math.abs(x) - notch * 0.7) / (notch * 0.6)));
    if (shape !== 'square') z += 0.55 * Math.sin(Math.PI * clamp((y - y0) / (y1 - y0), 0, 1)) - 0.2;
    if (shape === 'classic' && y > y1 - bar && z > 0) z -= 0.35 * smooth((y - (y1 - bar * 0.55)) / (bar * 0.55)); // the far edge rolls over
    pos.setXYZ(i, x, y, z);
  }
  const flat = geo.toNonIndexed(); geo.dispose();
  const frame = new THREE.Group(); g.add(frame);
  basis(frame, end, at(0, 0, 0.1)); frame.rotateX(Math.atan2(tilt, reach));
  const faces = [metal, bright];
  mesh(frame, creased(THREE, flat, shape === 'square' ? 24 : 40), faces);
  // the ears the spring bar passes through, and the bar's ends showing in them
  const yBar = -1.0;
  for (const s of [-1, 1]) {
    const x = s * (hi + arm / 2);
    mesh(frame, new THREE.CylinderGeometry(thick * 0.56, thick * 0.56, arm - 0.5, 28).rotateZ(Math.PI / 2), bright, { position: [x, yBar, shape === 'square' ? 0 : -0.2] });
    mesh(frame, new THREE.CylinderGeometry(0.42, 0.42, 0.1, 20).rotateZ(Math.PI / 2), dark, { position: [s * (ho - 0.19), yBar, shape === 'square' ? 0 : -0.2], cast: false });
    mesh(frame, new THREE.SphereGeometry(0.3, 14, 10), bright, { position: [s * (ho - 0.24), yBar, shape === 'square' ? 0 : -0.2], cast: false });
  }
  mesh(frame, new THREE.CylinderGeometry(0.62, 0.62, hi * 2 + 0.6, 20).rotateZ(Math.PI / 2), bright, { position: [0, yBar, shape === 'square' ? 0 : -0.2] });
  // the tongue: an eye curled round the bar, up through the hole in the strap, then flat along it to rest in the notch
  const curl = new THREE.TorusGeometry(0.95, 0.36, 10, 28, Math.PI * 1.5).rotateY(Math.PI / 2).rotateX(-0.4);
  basis(mesh(g, curl, bright), end, at(0, -1.0, 0.0));
  const tip = at(0, reach + 0.95, tilt + (shape === 'square' ? 0.95 : 1.15)), tongue = freePath(THREE, [at(0, -0.6, 0.85), at(0, 0.5, 2.3), at(0, 1.9, 3.75), at(0, 4.6, 4.55), tip], end.X, end.N);
  const section = (kk) => {
    const e = (1 - kk) * tongue.length, ww = lerp(1.9, 1.25, smooth(kk * 1.4)) * (e < 0.7 ? Math.sqrt(Math.max(0.05, 1 - (1 - e / 0.7) ** 2)) : 1), t = lerp(1.15, 0.8, kk);
    return plateSection(ww, -t / 2, t / 2, { ch: 0.24, crown: 0.14 });
  };
  mesh(g, sweep(THREE, tongue, 0, tongue.length, section, { step: 0.3, crease: 38 }), [bright, bright]);
  return { reach: 22 };
}

/** A folding clasp on a strap: the cover the long piece passes under, its cheeks and buttons, the base under the strap, and the blades. */
function strapClasp(T, { g, shape, type, metal, bright, dark, path, L, W, t0 }) {
  const k = kitOf(T, g, path, L, metal, bright, dark);
  const under = -(t0 / 2 + 0.15), bladeW = Math.max(9, W * 0.82), n1 = under - 1.35;
  if (type === 'butterfly') {
    // a small bridge holds the long piece by its stud; under the strap two pairs of blades meet at a catch with a button each side
    const top = t0 / 2 + 3.0, cw = W + 2.4;
    k.plate(-4.6, 1.6, top, top + 1.25, cw, { ch: 0.32, crown: shape === 'square' ? 0 : 0.3, round: shape === 'square' ? 0.3 : 1.4, fall: shape === 'square' ? 0 : 0.8 });
    for (const s of [-1, 1]) k.plate(-4.2, 1.2, under - 0.5, top + 0.4, 1.0, { u: s * (cw / 2 - 0.5), ch: 0.2, round: 0.5 });
    k.plate(-4.4, 1.4, under - 1.3, under - 0.1, cw - 0.3, { ch: 0.2, round: 0.6 });
    k.put(new T.THREE.CylinderGeometry(1.0, 1.0, 0.45, 24).rotateX(Math.PI / 2), -1.5, top + 1.45, 0, bright);
    k.buttons(-1.5, (top + under) / 2, cw / 2, 1.15, 0.8);
    k.blades(-5, -22, n1, bladeW);
    k.blades(2, 19, n1, bladeW);
    return { centre: -1.5, reach: 24 };
  }
  const cl = { micro: 16, dive: 18 }[type] ?? 11, bl = { micro: 34, dive: 36 }[type] ?? 32;
  const cw = W + 2.8, top = t0 / 2 + 3.0, v0 = -cl + 2, v1 = 2.4;
  const plan = { round: shape === 'square' ? 0.35 : shape === 'tang' ? 1.2 : 2.0, narrow: shape === 'tang' ? 0.86 : 1 };
  // the cover: a crowned plate with a bright chamfer all round, falling away at both ends
  k.plate(v0, v1, top, top + 1.45, cw, { ch: 0.42, crown: shape === 'square' ? 0.05 : 0.5, ...plan, fall: shape === 'square' ? 0.5 : 1.6 });
  for (const s of [-1, 1]) k.plate(v0 + 0.6, v1 - 1.0, under - 0.4, top + 0.5, 1.1, { u: s * (cw / 2 - 0.55), ch: 0.22, round: 0.8 }); // cheeks
  k.plate(v0 + 0.4, v1 - 0.6, under - 1.35, under - 0.1, cw - 0.2, { ch: 0.22, round: 0.6 }); // base, under the strap
  k.hinge(v0 + 0.2, top + 0.35, cw - 0.4, 0.95, 3); // the knuckles the cover swings on
  k.buttons(v0 + (v1 - v0) * 0.55, (top + under) / 2 - 0.1, cw / 2, 1.3, 0.85);
  k.put(new T.THREE.CylinderGeometry(1.05, 1.05, 0.5, 24).rotateX(Math.PI / 2), v0 + (v1 - v0) * 0.55 + (type === 'folding' ? 0 : 3), top + 1.95, 0, bright); // the stud through the strap hole
  k.blades(v0 + 0.4, -bl, n1, bladeW);
  if (type === 'micro') {
    // the slide of the fine adjustment: a ribbed thumb piece on the cover, the row of steps it clicks through on each side
    k.plate(v0 + 1.6, v0 + 7.2, top + 1.5, top + 2.2, cw * 0.5, { ch: 0.2, round: 0.7, materials: [bright, bright] });
    for (let i = 0; i < 5; i++) k.plate(v0 + 2.3 + i * 0.95, v0 + 2.7 + i * 0.95, top + 2.2, top + 2.5, cw * 0.38, { ch: 0.08 });
    k.holes(v0 + 2.2, 6, 1.5, top - 1.3, cw / 2, 2);
  } else if (type === 'dive') {
    // the safety flap folded over the cover with its lip, and the holes of the wetsuit extension
    k.plate(v0 - 0.4, v0 + 8, top + 1.5, top + 2.35, cw * 0.66, { ch: 0.25, round: 1.0, crown: 0.15, materials: [bright, bright] });
    k.hinge(v0 - 0.1, top + 1.3, cw * 0.9, 0.85, 3);
    k.rod(v0 + 8, top + 1.95, cw * 0.42, 0.55);
    for (let i = 0; i < 5; i++) k.plate(v1 - 6 + i * 0.9, v1 - 5.6 + i * 0.9, top + 1.45, top + 1.7, cw * 0.72, { ch: 0.08 });
    k.holes(-3.4, 4, 1.6, top - 1.3, cw / 2, 1);
  }
  return { centre: -bl * 0.3, reach: bl * 0.62 };
}

/** The clasp of a metal band, where its two halves meet behind the wrist; the band's own thickness is `t`. */
function bandClasp(T, { g, type, metal, bright, dark, path, L, W, mesh: woven }) {
  const k = kitOf(T, g, path, L, metal, bright, dark);
  const bladeW = Math.max(8, W * 0.7), top = woven ? 0.8 : 1.05, low = woven ? -0.9 : -1.6;
  if (type === 'butterfly') {
    // hidden clasp: from outside only a centre piece the width of the band, its seam and the two buttons; the blades fold away under both halves
    k.plate(-3.4, 3.4, low, top + 0.25, W + 0.2, { ch: 0.4, crown: 0.35, round: 0.5, fall: 1.2 });
    k.plate(-0.07, 0.07, low - 0.02, top + 0.66, W + 0.26, { ch: 0.02, materials: [dark, dark] }); // the seam where the halves part
    k.buttons(1.5, (top + low) / 2, (W + 0.2) / 2, 1.05, 0.7);
    k.blades(-2.2, -21, low - 0.75, bladeW);
    k.blades(2.2, 21, low - 0.75, bladeW);
    return {};
  }
  const len = { micro: 27, dive: 31 }[type] ?? 23, h = len / 2, cw = W + 0.9;
  // the body: as wide as the band and flush with it, a crowned cover with bright chamfers over closed sides
  k.plate(-h, h, low, top + 0.3, cw, { ch: 0.5, crown: 0.45, round: 1.0, fall: 1.5 });
  k.hinge(h + 0.2, 0.2, cw - 1.2, 1.05, 3); // the knuckles that take the band at each end
  k.hinge(-h - 0.2, 0.2, cw - 1.2, 1.05, 3);
  k.blades(h - 2, -h + 2, low - 0.75, bladeW);
  k.buttons(h * 0.36, (top + low) / 2 + 0.1, cw / 2, 1.25, 0.75);
  k.holes(h - 3.4 - (type === 'micro' ? 5 : 2) * 1.6, type === 'micro' ? 6 : 3, 1.6, 0.25, cw / 2, 1); // fine adjustment, drilled in the sides
  // the fold-over safety catch: a flap hinged at the end of the cover, with a lip to lift it by
  k.plate(-h - 0.5, -h + 8.2, top + 0.72, top + 1.4, cw * 0.8, { ch: 0.25, crown: 0.15, round: 1.2 });
  k.hinge(-h - 0.25, top + 0.7, cw * 0.86, 0.8, 3);
  k.rod(-h + 8.2, top + 1.15, cw * 0.36, 0.5);
  if (type === 'micro') {
    // the slide that lets the band out a few millimetres: a ribbed thumb piece on the cover, its track beside it
    k.plate(h - 10.5, h - 3.2, top + 0.72, top + 1.35, cw * 0.46, { ch: 0.2, round: 0.7, materials: [bright, bright] });
    for (let i = 0; i < 5; i++) k.plate(h - 9.6 + i * 1.15, h - 9.1 + i * 1.15, top + 1.35, top + 1.65, cw * 0.36, { ch: 0.08 });
  } else if (type === 'dive') {
    // the stepped extension that opens over a wetsuit: its ribs across the cover, and the folded link it lets out at the end
    for (let i = 0; i < 6; i++) k.plate(h - 12.6 + i * 1.75, h - 11.8 + i * 1.75, top + 0.7, top + 1.02, cw * 0.82, { ch: 0.1 });
    k.plate(h - 0.4, h + 5.6, low + 0.2, top - 0.2, cw * 0.74, { ch: 0.3, round: 0.8, crown: 0.2 });
  }
  return {};
}

/**
 * The buckle or clasp of a strap. Returns { centre, reach } along the short piece (pin: null centre).
 * `at(u, ds, n)` and `end` are the pin buckle's own frame (see render3d.js buildBuckle).
 */
export function buildStrapClosure(T, o) {
  return o.type === 'pin' ? pinBuckle(T, o) : strapClasp(T, o);
}
export function buildBandClosure(T, o) { return bandClasp(T, o); }
