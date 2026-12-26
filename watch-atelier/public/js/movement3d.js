// The movement behind a glass back, built for the 3D model from the same description the flat Back drawing uses
// (movementspec.js): bridges with stripes and polished bevels, the winding wheels, jewels, screws, balance and regulator,
// the stopwatch work of a chronograph, the rotor with its weight, bearing and engraving, and the cell, coil and
// circuit of a battery movement. render3d.js hands over its own tools (`T`) so every surface matches the rest of the watch.
import { movementSpec, rotorOutline, pol } from './movementspec.js';

const TAU = Math.PI * 2;

/** Height field of Geneva stripes: shallow scallops side by side, with the fine arcs the wheel leaves. */
function stripeHeight(T) {
  return T.cached('mv-stripe-h', () => {
    const S = 512, c = T.canvas(S), x = c.getContext('2d'), n = 5, w = S / n, r = T.noise(31);
    for (let i = 0; i < n; i++) {
      const g = x.createLinearGradient(i * w, 0, (i + 1) * w, 0);
      g.addColorStop(0, '#fff'); g.addColorStop(0.5, '#555'); g.addColorStop(0.97, '#f4f4f4'); g.addColorStop(1, '#fff');
      x.fillStyle = g; x.fillRect(i * w, 0, w, S);
    }
    x.globalAlpha = 0.045; x.lineWidth = 1;
    for (let i = 0; i < n; i++) for (let k = 0; k < 150; k++) {
      const y = r() * S * 1.4 - S * 0.2; x.strokeStyle = r() > 0.5 ? '#fff' : '#000';
      x.beginPath(); x.ellipse((i + 0.5) * w, y, w * 0.5, w * 0.34, 0, Math.PI, TAU); x.stroke();
    }
    return c;
  });
}
/** Roughness of the same stripes: each band a little brighter in its middle, hairlines across. */
function stripeRough(T) {
  return T.cached('mv-stripe-r', () => {
    const S = 512, c = T.canvas(S), x = c.getContext('2d'), n = 5, w = S / n, r = T.noise(57);
    for (let i = 0; i < n; i++) {
      const g = x.createLinearGradient(i * w, 0, (i + 1) * w, 0);
      g.addColorStop(0, '#8a8a8a'); g.addColorStop(0.5, '#5a5a5a'); g.addColorStop(1, '#9a9a9a');
      x.fillStyle = g; x.fillRect(i * w, 0, w, S);
    }
    for (let k = 0; k < 2200; k++) { x.fillStyle = `rgba(${r() > 0.5 ? '255,255,255' : '0,0,0'},.1)`; x.fillRect(r() * S, r() * S, 30 + r() * 70, 1); }
    return c;
  });
}
/** A steel wheel's face: fine lines running out from the middle ('sunray') or turned round it ('snail'). */
function faceCanvas(T, kind) {
  return T.cached(`mv-face-${kind}`, () => {
    const S = 256, c = T.canvas(S), x = c.getContext('2d'), r = T.noise(kind === 'snail' ? 71 : 13);
    x.fillStyle = '#777'; x.fillRect(0, 0, S, S); x.translate(S / 2, S / 2);
    if (kind === 'sunray') for (let i = 0; i < 520; i++) { const a = r() * TAU, v = r() > 0.5 ? 255 : 0; x.strokeStyle = `rgba(${v},${v},${v},${0.1 + r() * 0.22})`; x.lineWidth = 0.6 + r() * 1.6; x.beginPath(); x.moveTo(0, 0); x.lineTo(Math.cos(a) * S, Math.sin(a) * S); x.stroke(); }
    else for (let i = 0; i < 46; i++) { const a = (i / 46) * TAU, v = i % 2 ? 255 : 0; x.strokeStyle = `rgba(${v},${v},${v},.3)`; x.lineWidth = 3; x.beginPath(); for (let k = 0; k <= 40; k++) { const t = k / 40, rr = t * S * 0.5, b = a + t * 1.5; x[k ? 'lineTo' : 'moveTo'](Math.cos(b) * rr, Math.sin(b) * rr); } x.stroke(); }
    return c;
  });
}
/** A printed circuit: solder mask, gold tracks and vias. */
function boardCanvas(T) {
  return T.cached('mv-board', () => {
    const S = 256, c = T.canvas(S), x = c.getContext('2d'), r = T.noise(404);
    x.fillStyle = '#1d5139'; x.fillRect(0, 0, S, S);
    x.strokeStyle = '#d9b558'; x.lineCap = 'round';
    for (let i = 0; i < 26; i++) {
      let px = r() * S, py = r() * S; x.lineWidth = 2 + r() * 3; x.beginPath(); x.moveTo(px, py);
      for (let k = 0; k < 3; k++) { if (k % 2) px += (r() - 0.5) * 120; else py += (r() - 0.5) * 120; x.lineTo(px, py); }
      x.stroke(); x.fillStyle = '#ecd28a'; x.beginPath(); x.arc(px, py, 4.5, 0, TAU); x.fill();
    }
    return c;
  });
}

/**
 * The movement as seen through a display back: a group whose face is at z = 0 and which looks along +z.
 * `R` is the movement's radius in mm, `depth` how far the main plate lies below the bridges.
 * The group carries `userData.tick(t)` (running parts) and, on a self-winding calibre, a rotor group marked `userData.rotor = R`.
 */
export function buildBackMovement(T, { kit, bag, c, key, R, depth, decor = 'plain', engraved = null, rotorTint = '', texSize = 2048 }) {
  const { THREE, mesh, slab, lathe, moving, texture, mixHex } = T;
  const V2 = THREE.Vector2, V3 = THREE.Vector3;
  const spec = movementSpec(c, key, decor), rich = spec.rich, tone = spec.tone;
  const g = new THREE.Group();
  const shapeOf = (pts, holes) => {
    const s = new THREE.Shape(pts.map(([x, y]) => new V2(x * R, y * R)));
    for (const h of holes ?? []) s.holes.push(new THREE.Path(h.map(([x, y]) => new V2(x * R, y * R))));
    return s;
  };

  // ---- surfaces ----
  const polished = kit.metal(mixHex(tone, '#ffffff', 0.35), 'polished');
  const stripeN = texture(bag, T.cached('mv-stripe-n', () => T.normalsFrom(stripeHeight(T), 2.6)), { repeat: 0.95 });
  const stripeR = texture(bag, stripeRough(T), { repeat: 0.95 });
  stripeN.rotation = stripeR.rotation = 0.5;
  let striped = kit.physical({ color: tone, metalness: 1, roughness: 0.62, roughnessMap: stripeR, normalMap: stripeN, normalScale: new V2(0.55, 0.55) });
  let grained = kit.physical({ color: mixHex(tone, '#7f828a', 0.3), metalness: 1, roughness: 0.5, roughnessMap: texture(bag, T.brushCanvas('h'), { repeat: 2.2 }), anisotropy: 0.4 });
  if (engraved) { striped = T.engrave(bag, striped, engraved, 'tile', 6.5); grained = T.engrave(bag, grained, engraved, 'tile', 6.5); }
  const plateMat = spec.electric ? kit.physical({ color: tone, metalness: 1, roughness: 0.42, roughnessMap: texture(bag, T.brushCanvas('v'), { repeat: 1.6 }), anisotropy: 0.4 })
    : rich ? kit.physical({ color: mixHex(tone, '#8d9098', 0.12), metalness: 1, roughness: 0.5, roughnessMap: texture(bag, T.perlageCanvas(), { repeat: 1.9 }) })
      : kit.physical({ color: mixHex(tone, '#74777f', 0.4), metalness: 1, roughness: 0.55, normalMap: texture(bag, T.speckNormal(), { repeat: 3 }), normalScale: new V2(0.3, 0.3) });
  const edge = rich ? polished : kit.metal(mixHex(tone, '#8d9098', 0.2), 'satin'); // polished bevels only on a decorated movement
  const steel = kit.metal('#dfe1e6', 'polished'), steelFace = kit.physical({ color: '#d5d8de', metalness: 1, roughness: 0.3, roughnessMap: texture(bag, T.brushCanvas('h'), { repeat: 3 }), anisotropy: 0.5 });
  const brass = kit.metal('#e0b765', 'satin'), gold = kit.metal('#f0cb78', 'polished', { roughness: 0.12 });
  const blued = spec.blued ? kit.metal('#2448b8', 'polished', { roughness: 0.13 }) : steel;
  const faceMat = (kind) => kit.physical({ color: '#dcdfe5', metalness: 1, roughness: 0.42, roughnessMap: texture(bag, faceCanvas(T, kind), { wrap: false }) });
  const faces = {};
  const jewels = T.jeweller(kit, spec.chatons), screws = T.jeweller(kit, spec.blued);
  const wheelOf = T.wheelMaker(kit, g);

  // ---- the main plate, and the wall of the case ring round it ----
  const zPlate = -depth - 0.3;
  mesh(g, slab(shapeOf(Array.from({ length: 96 }, (_, i) => pol((i / 96) * 360, 1))), 0.8, 0.2), [plateMat, edge], { position: [0, 0, zPlate - 0.5] });
  if (!spec.electric) mesh(g, lathe([[R * 0.99, zPlate + 0.3], [R * 0.99, -0.75], [R * 0.955, -0.6], [R * 0.955, zPlate + 0.3]], 96), [plateMat][0]);

  const running = {}; let balance = null, escapeAt = null;
  const spin = (fn) => (t) => fn(t);
  for (const p of spec.parts) {
    if (p.t === 'wheel') {
      const w = wheelOf(p.x * R, p.y * R, p.z, p.r * R, p.teeth, p.spokes, p.mat === 'brass' ? brass : steel);
      running[p.run] = w; if (p.run === 'escape') escapeAt = p;
    } else if (p.t === 'disc') {
      const d = moving(g); d.position.set(p.x * R, p.y * R, p.z);
      mesh(d, slab(T.gearShape(p.r * R, p.teeth, 0), 0.36, 0.06, 12), [steelFace, steel], { position: [0, 0, -0.36] });
      faces[p.face] ??= faceMat(p.face);
      mesh(d, new THREE.CircleGeometry(p.r * R * 0.84, 64), faces[p.face], { position: [0, 0, 0.012] });
      mesh(d, lathe([[p.r * R * 0.86, 0.0], [p.r * R * 0.84, 0.05], [p.r * R * 0.82, 0.012]], 64), steel);
    } else if (p.t === 'bridge') {
      const face = p.finish === 'stripes' ? striped : p.role === 'module' ? plateMat : grained;
      mesh(g, slab(shapeOf(p.pts, p.holes), p.h, rich ? 0.17 : 0.09, 12, rich ? 2 : 1), [face, edge], { position: [0, 0, p.z - p.h] });
    } else if (p.t === 'lever') {
      mesh(g, slab(shapeOf(p.pts), p.h, 0.07, 12), p.gilt ? [gold, gold] : [steelFace, steel], { position: [0, 0, p.z - p.h] });
    } else if (p.t === 'spring') {
      const pts = p.pts.map(([x, y]) => new V3(x * R, y * R, p.z - 0.1));
      mesh(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), pts.length * 3, Math.max(0.05, p.w * R * 0.5), 6), steel, { cast: false });
    } else if (p.t === 'column') {
      const col = new THREE.Group(); col.position.set(p.x * R, p.y * R, p.z); g.add(col);
      const r = p.r * R;
      mesh(col, slab(T.gearShape(r * 1.22, p.n * 3, 0), 0.26, 0.04, 8), steel, { position: [0, 0, -0.1] });
      mesh(col, lathe([[r * 0.98, 0.16], [r * 0.98, 0.3], [r * 0.5, 0.3]], 48), blued);
      for (let i = 0; i < p.n; i++) {
        const a = (i / p.n) * TAU, pillar = mesh(col, new THREE.BoxGeometry(r * 0.42, r * 0.36, 0.62), blued, { position: [Math.cos(a) * r * 0.76, Math.sin(a) * r * 0.76, 0.56] });
        pillar.rotation.z = a;
      }
      mesh(col, lathe([[r * 0.46, 0.3], [r * 0.44, 0.84], [r * 0.3, 0.9], [0.01, 0.9]], 32), steel);
    } else if (p.t === 'cam') {
      const lobe = (r, turn, n = 3, deep = 0.22) => { const pts = []; for (let i = 0; i < 72; i++) { const a = (i / 72) * TAU; const k = 1 - deep * Math.max(0, Math.cos(n * a)) ** 3; pts.push(new V2(Math.cos(a + turn) * r * k, Math.sin(a + turn) * r * k)); } return new THREE.Shape(pts); };
      const r = p.r * R, cam = new THREE.Group(); cam.position.set(p.x * R, p.y * R, p.z); g.add(cam);
      mesh(cam, slab(lobe(r * 1.25, 0.3, 5, 0.3), 0.22, 0.04, 8), steel, { position: [0, 0, -0.34] });
      mesh(cam, slab(lobe(r, 0), 0.3, 0.06, 8), [steelFace, steel], { position: [0, 0, -0.12] });
      mesh(cam, slab(lobe(r * 0.74, 1.0), 0.26, 0.06, 8), [blued, blued], { position: [0, 0, 0.18] });
    } else if (p.t === 'jewel') jewels.jewel(g, p.x * R, p.y * R, p.z, p.r * R);
    else if (p.t === 'screw') screws.screw(g, p.x * R, p.y * R, p.z, p.r * R, (p.turn * Math.PI) / 180);
    else if (p.t === 'balance') {
      balance = T.balanceAssembly(kit, g, p.r * R); balance.at = p;
      balance.group.position.set(p.x * R, p.y * R, p.z);
      mesh(g, new THREE.CircleGeometry(p.r * R * 1.16, 48), kit.dark, { position: [p.x * R, p.y * R, zPlate + 0.32], cast: false }); // the well the balance swings in
    } else if (p.t === 'regulator') {
      const r = p.r * R, reg = new THREE.Group(); reg.position.set(p.x * R, p.y * R, p.z); reg.rotation.z = (p.turn * Math.PI) / 180; g.add(reg);
      const index = new THREE.Shape(); index.absarc(0, 0, r * 1.25, 0.24, TAU - 0.24, false); index.lineTo(r * 3.3, -r * 0.14); index.lineTo(r * 3.3, r * 0.14); index.closePath();
      const hole = new THREE.Path(); hole.absarc(0, 0, r * 0.8, 0, TAU, true); index.holes.push(hole);
      mesh(reg, slab(index, 0.2, 0.05, 20), [steelFace, steel]);
      mesh(reg, lathe([[r * 0.8, 0], [r * 0.78, 0.2], [r * 0.56, 0.26], [r * 0.5, 0.12]], 32), spec.chatons ? gold : steel); // shock setting
      mesh(reg, lathe([[r * 0.5, 0.1], [r * 0.4, 0.24], [r * 0.2, 0.28], [0.01, 0.26]], 24), jewels.ruby);
      if (p.swan) {
        const pts = []; for (let i = 0; i <= 24; i++) { const t = i / 24, a = 0.5 + t * 3.6, rr = r * (3.3 - t * 1.1); pts.push(new V3(Math.cos(a) * rr * (1 - t * 0.25) + r * 2.2 * (1 - t), Math.sin(a) * rr * 0.62, 0.14)); }
        mesh(reg, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, 0.07, 6), steel, { cast: false });
      }
    } else if (p.t === 'holder') {
      mesh(g, lathe([[p.r0 * R, -0.5], [p.r0 * R, 0.25], [p.r0 * R + 0.2, 0.4], [p.r1 * R - 0.15, 0.4], [p.r1 * R, 0.2], [p.r1 * R, -1.2]], 96), kit.physical({ color: '#e9e4d6', metalness: 0, roughness: 0.55, clearcoat: 0.2, clearcoatRoughness: 0.5 }));
    } else if (p.t === 'battery') {
      const r = p.r * R, cell = new THREE.Group(); cell.position.set(p.x * R, p.y * R, p.z); g.add(cell);
      const can = kit.metal('#d9dbdf', 'satin');
      mesh(cell, lathe([[r * 0.78, 0], [r * 0.86, -0.04], [r * 0.9, -0.2], [r * 0.9, -0.34], [r, -0.42], [r, -1.3]], 72), can);
      const label = T.canvas(256), x = label.getContext('2d');
      x.fillStyle = '#d6d8dc'; x.fillRect(0, 0, 256, 256); x.strokeStyle = 'rgba(0,0,0,.05)';
      for (let i = 0; i < 60; i++) { x.beginPath(); x.arc(128, 128, 4 + i * 2.1, 0, TAU); x.stroke(); }
      x.fillStyle = '#5a5c62'; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.font = `600 46px ${T.SANS}`; x.fillText('+', 128, 84); x.font = `600 25px ${T.SANS}`; x.fillText(p.text, 128, 136); x.font = `500 15px ${T.SANS}`; x.fillText('1.55 V', 128, 168);
      mesh(cell, new THREE.CircleGeometry(r * 0.78, 64), kit.physical({ color: '#ffffff', map: texture(bag, label, { srgb: true, wrap: false }), metalness: 1, roughness: 0.3 }), { position: [0, 0, 0.004] });
    } else if (p.t === 'coil') {
      const a = new V3(p.x0 * R, p.y0 * R, p.z), b = new V3(p.x1 * R, p.y1 * R, p.z), len = a.distanceTo(b), r = (p.w * R) / 2;
      const coil = new THREE.Group(); coil.position.copy(a.clone().add(b).multiplyScalar(0.5)); coil.rotation.z = Math.atan2(b.y - a.y, b.x - a.x); g.add(coil);
      const wind = texture(bag, T.cached('mv-wind', () => { const cv = T.canvas(64), x = cv.getContext('2d'); for (let i = 0; i < 64; i += 4) { x.fillStyle = '#fff'; x.fillRect(i, 0, 2, 64); x.fillStyle = '#555'; x.fillRect(i + 2, 0, 2, 64); } return T.normalsFrom(cv, 1.6); }), { repeat: [1, Math.max(4, len * 3)] });
      const copper = kit.physical({ color: '#b5612a', metalness: 0.9, roughness: 0.34, normalMap: wind, normalScale: new V2(0.7, 0.7), clearcoat: 0.5, clearcoatRoughness: 0.25 });
      mesh(coil, new THREE.CylinderGeometry(r, r, len * 0.78, 32, 1).rotateZ(Math.PI / 2), copper);
      const plastic = kit.physical({ color: '#ded8c6', metalness: 0, roughness: 0.6 });
      for (const s of [-1, 1]) { mesh(coil, new THREE.BoxGeometry(len * 0.1, r * 2.5, r * 1.5), plastic, { position: [s * len * 0.44, 0, -r * 0.2] }); mesh(coil, new THREE.CylinderGeometry(r * 0.24, r * 0.24, 0.16, 16).rotateX(Math.PI / 2), gold, { position: [s * len * 0.44, r * 0.7, r * 0.6] }); }
    } else if (p.t === 'board') {
      const mat = kit.physical({ color: '#ffffff', map: texture(bag, boardCanvas(T), { srgb: true, repeat: 2.2 }), metalness: 0.25, roughness: 0.4, clearcoat: 0.5, clearcoatRoughness: 0.3 });
      mesh(g, slab(shapeOf(p.pts), p.h, 0.03, 12), [mat, kit.physical({ color: '#c9b98a', roughness: 0.6, metalness: 0 })], { position: [0, 0, p.z - p.h] });
      for (const [x, y] of p.pads) mesh(g, lathe([[R * 0.036, 0], [R * 0.03, 0.07], [0.01, 0.09]], 20), gold, { position: [x * R, y * R, p.z] });
    } else if (p.t === 'chip') {
      const s = new THREE.Shape([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => new V2((x * p.w * R) / 2, (y * p.h * R) / 2)));
      const chip = mesh(g, slab(s, 0.3, 0.08, 4), kit.physical({ color: '#0d0d10', metalness: 0, roughness: 0.42, clearcoat: 0.3 }), { position: [p.x * R, p.y * R, p.z - 0.3] });
      chip.rotation.z = (p.turn * Math.PI) / 180;
    } else if (p.t === 'cell') {
      mesh(g, slab(shapeOf(p.pts), 0.5, 0.14, 12, 2), gold, { position: [0, 0, p.z - 0.1] });
    } else if (p.t === 'text') {
      const S = Math.min(1024, texSize), cv = T.canvas(S), x = cv.getContext('2d'), k = S / (2 * R), h = R * 0.06;
      x.fillStyle = p.ink; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `600 ${h * k}px ${T.SANS}`;
      const chars = [...p.text], wide = chars.map((ch) => (x.measureText(ch).width + h * k * 0.16) / (p.r * R * k)); let a = ((p.mid - 270) * Math.PI) / 180 - wide.reduce((q, v) => q + v, 0) / 2;
      for (const [i, ch] of chars.entries()) { a += wide[i] / 2; x.save(); x.translate(S / 2, S / 2); x.rotate(-a); x.translate(0, p.r * R * k); x.fillText(ch, 0, 0); x.restore(); a += wide[i] / 2; }
      const m = new THREE.MeshStandardMaterial({ map: texture(bag, cv, { srgb: true, wrap: false }), alphaTest: 0.35, roughness: 0.7, metalness: 0 }); bag.push(m);
      mesh(g, new THREE.PlaneGeometry(2 * R, 2 * R), m, { position: [0, 0, 0.42], cast: false });
    }
  }
  let pallet = null;
  if (balance && escapeAt) pallet = T.palletFork(kit, g, [escapeAt.x * R, escapeAt.y * R], [balance.at.x * R, balance.at.y * R], escapeAt.z + 0.2, R, jewels);

  // ---- the rotor ----
  let rotor = null;
  if (spec.rotor) {
    const ro = spec.rotor, o = rotorOutline(ro);
    rotor = moving(g); rotor.position.z = 0.75; rotor.userData.rotor = R; // personal3d.js lays a mark on the weight of the rotor
    const base = rotorTint || tone;
    // one picture for the face of the plate: the sunray cut, and the engraving filled with gold (decorated) or left dark (plain)
    const S = Math.min(1024, texSize), cv = T.canvas(S), x = cv.getContext('2d'), k = S / (2 * R);
    x.fillStyle = base; x.fillRect(0, 0, S, S); x.translate(S / 2, S / 2);
    if (rich) for (let i = 0; i < 72; i++) { const a0 = (i / 72) * TAU, a1 = ((i + 1) / 72) * TAU; x.fillStyle = i % 2 ? 'rgba(255,255,255,.2)' : 'rgba(0,0,0,.2)'; x.beginPath(); x.moveTo(0, 0); x.arc(0, 0, S, a0, a1); x.fill(); }
    if (ro.text) {
      const rr = (ro.style === 'slot' ? 0.675 : ro.style === 'ring' ? 0.62 : ro.style === 'spoke' ? 0.0 : 0.55) * R;
      if (rr) {
        const h = R * 0.058, chars = [...ro.text];
        x.font = `600 ${h * k}px ${T.SANS}`; x.textAlign = 'center'; x.textBaseline = 'middle';
        const wide = chars.map((ch) => (x.measureText(ch).width + h * k * 0.16) / (rr * k)), total = wide.reduce((p, q) => p + q, 0), fit = Math.min(1, 2.5 / total); let a = (-total * fit) / 2;
        for (const [i, ch] of chars.entries()) { a += (wide[i] * fit) / 2; x.save(); x.rotate(-a); x.translate(0, rr * k); x.fillStyle = rich ? 'rgba(60,40,0,.55)' : 'rgba(0,0,0,.35)'; x.fillText(ch, 1, 1.5); x.fillStyle = rich ? '#c08a1e' : '#4c4e55'; x.fillText(ch, 0, 0); x.restore(); a += (wide[i] * fit) / 2; }
      }
    }
    const map = texture(bag, cv, { srgb: true, wrap: false, repeat: 5 / R }); map.offset.set(0.5, 0.5);
    const face = kit.physical({ color: '#ffffff', map, metalness: rotorTint ? 0.85 : 1, roughness: rich ? 0.3 : 0.46 });
    mesh(rotor, slab(shapeOf(o.plate, o.holes), 0.4, 0.1, 12), [face, edge]);
    const weight = ro.style === 'own' ? kit.metal('#ecc66e', 'brushed-round') : ro.gold ? kit.metal('#dcb869', 'brushed-round') : kit.metal(mixHex(tone, '#8d9098', 0.3), 'brushed-round');
    const bright = ro.gold || ro.style === 'own' ? kit.metal('#f6d58a', 'polished') : polished;
    mesh(rotor, slab(shapeOf(o.weight), 1.25, 0.26, 12, 2), [weight, bright], { position: [0, 0, -0.35] }); // the heavy segment: thicker than the plate, hanging below it
    mesh(rotor, slab(shapeOf(o.step), 0.08, 0.03, 12), [bright, bright], { position: [0, 0, 0.86] });
    // the bearing: outer race, the balls in their groove, the hub and its screw
    const hb = ro.hub * R;
    mesh(rotor, lathe([[hb * 1.02, 0.36], [hb, 0.6], [hb * 0.86, 0.68], [hb * 0.7, 0.62], [hb * 0.66, 0.5]], 64), polished);
    mesh(rotor, new THREE.RingGeometry(hb * 0.4, hb * 0.68, 48), kit.dark, { position: [0, 0, 0.5] });
    if (ro.style !== 'seiko') for (let i = 0; i < 7; i++) mesh(rotor, new THREE.SphereGeometry(hb * 0.13, 12, 8), steel, { position: [Math.cos((i / 7) * TAU) * hb * 0.54, Math.sin((i / 7) * TAU) * hb * 0.54, 0.52] });
    mesh(rotor, lathe([[hb * (ro.style === 'seiko' ? 0.66 : 0.42), 0.4], [hb * (ro.style === 'seiko' ? 0.64 : 0.4), 0.7], [hb * 0.3, 0.76], [0.01, 0.76]], 40), steel);
    screws.screw(rotor, 0, 0, 0.8, hb * 0.28, 0.9);
    if (ro.style === 'ring' || ro.style === 'slot') for (const a of [200, 270, 340]) screws.screw(rotor, ...pol(a, 0.3).map((v) => v * R), 0.42, R * 0.03, a * 0.03);
  }

  g.userData.tick = (t) => {
    const beats = (c.vph || 21600) / 3600, step = Math.floor(t * beats);
    balance?.tick(t, beats);
    if (running.escape) running.escape.rotation.z = -step * (TAU / 30);
    if (pallet) pallet.fork.rotation.z = pallet.aim + (step % 2 ? 0.13 : -0.13);
    if (running.third) running.third.rotation.z = (t * TAU) / 450;
    if (running.centre) running.centre.rotation.z = (-t * TAU) / 3600;
    if (rotor) rotor.rotation.z = Math.sin(t * 0.55) * 0.9 + 0.3;
  };
  g.userData.spec = spec; void spin;
  return g;
}
