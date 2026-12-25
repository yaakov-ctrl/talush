// The client's own words and marks on the 3D watch. Each is painted, exactly as in the flat drawings
// (same letters, same place, same size in millimetres), onto a thin skin that LIES ON the surface it belongs to:
// flat on the dial, a plate or the flat end of the crown; wrapped over the bezel, the chapter ring, the side of
// the case and the back by measuring the model itself under every point of the skin.
// A cut reads as a cut: the same metal, darker in the cut, with the relief given by a height map (sunk for
// engraving, raised for applied metal). Nothing is extruded, nothing floats, nothing casts a shadow of its own.
import * as THREE from '../vendor/three.module.js';
import { SYMBOLS } from './catalog.js';
import { LETTERING, markLook, backItems, platePath, armSpans, visualOrder, stencilCuts, JOINED } from './personalart.js';

// ---------- the uploaded logo, decoded once ----------
const images = new Map();
function load(url) {
  if (!images.has(url)) { const img = new Image(); img.src = url; images.set(url, img); if (images.size > 8) images.delete(images.keys().next().value); }
  return images.get(url);
}
const ready = (img) => Boolean(img && img.complete && img.naturalWidth);
/** Call `then` once when a logo that was not yet decoded becomes ready (the model is then built again with it). */
export function whenLogo(url, then) {
  if (!url) return;
  const img = load(url);
  if (!ready(img)) img.addEventListener('load', then, { once: true });
}

// ---------- painting, in millimetres, y down ----------
function words(g, str, x, y, letter, font, arc, { outline = false, lone = false, w = 0, width = 0 } = {}) {
  const L = LETTERING[font] ?? LETTERING.serif, size = letter / 0.7, joined = JOINED.test(str), gap = joined ? 0 : size * L.spacing;
  // the letters are set at the face's own design size (16) and scaled to their true height, so they are the very shapes
  // and widths of the flat drawings (which switch optical sizing off) whatever the size of the skin
  const S = size / 16;
  g.font = `${L.style} ${L.weight} 16px ${L.family}`;
  g.textBaseline = 'alphabetic'; g.textAlign = 'center'; g.lineJoin = 'round';
  const wide = (t) => g.measureText(t).width * S;
  const put = (t, px, py, space = 0, sx = 1) => {
    g.save(); g.translate(px, py); g.scale(S * sx, S); g.lineWidth = (letter * 0.07) / S;
    if ('letterSpacing' in g) g.letterSpacing = `${space / S}px`;
    if (outline) g.strokeText(t, 0, 0); else g.fillText(t, 0, 0);
    if ('letterSpacing' in g) g.letterSpacing = '0px';
    g.restore();
  };
  if (arc) {
    const chars = visualOrder(str), own = chars.map((ch) => wide(ch) + gap), sum = own.reduce((s, v) => s + v, 0);
    // a fitted run takes exactly the width the engine gave it, as in the flat drawing
    const widths = width > 0 && sum > 0 ? own.map((v) => (v * width) / sum) : own, total = width > 0 && sum > 0 ? width : sum;
    const cx = arc.cx ?? 0, cy = arc.cy ?? 0, r = arc.r + (arc.top ? -letter / 2 : letter / 2);
    let at = -total / 2;
    chars.forEach((ch, i) => {
      const t = (at + widths[i] / 2) / r;
      at += widths[i];
      if (!ch.trim()) return;
      g.save();
      if (arc.top) { g.translate(cx + r * Math.sin(t), cy - r * Math.cos(t)); g.rotate(t); } else { g.translate(cx + r * Math.sin(t), cy + r * Math.cos(t)); g.rotate(-t); }
      put(ch, 0, 0);
      g.restore();
    });
    return;
  }
  const chars = [...str];
  if (L.stacked && !lone) {
    const step = letter * 1.22, y0 = y - ((chars.length - 1) * step) / 2;
    chars.forEach((ch, i) => put(ch, x, y0 + i * step + letter / 2));
    return;
  }
  g.save();
  if (L.stencil && !lone) {
    // a fine upright gap through each letter, as a stencil has: where the flat drawing cuts it
    const far = wide(str) + letter * 2 + Math.abs(width), bar = letter * 0.1, clip = new Path2D();
    let from = x - far;
    for (const c of stencilCuts(str, font, letter, width)) { clip.rect(from, y - letter * 1.5, x + c - bar / 2 - from, letter * 3); from = x + c + bar / 2; }
    clip.rect(from, y - letter * 1.5, x + far - from, letter * 3);
    g.clip(clip);
  }
  if (L.ringed && !lone) { g.lineWidth = letter * 0.1; g.beginPath(); g.arc(x, y, w / 2 - letter * 0.07, 0, Math.PI * 2); g.stroke(); }
  if (L.squeeze && !lone) { g.translate(x, 0); g.scale(L.squeeze, 1); g.translate(-x, 0); }
  const n = chars.length, natural = wide(str) + gap * n;
  if (joined && width > 0 && !lone && natural > 0) put(str, x, y + letter / 2, 0, width / natural); // joined letters are stretched as one piece, never pulled apart
  else {
    const space = width > 0 && !lone && n ? gap + (width - natural) / n : gap;
    put(str, x + (width > 0 && !lone ? 0 : space / 2), y + letter / 2, space); // the space after the last letter is not part of the word
  }
  g.restore();
}
function sign(g, name, x, y, k, outline) {
  const sym = SYMBOLS[name] ?? SYMBOLS.star;
  g.save(); g.translate(x, y); g.scale(k, k);
  if (sym.d) { if (outline) { g.lineWidth = 0.1; g.lineJoin = 'round'; g.stroke(new Path2D(sym.d)); } else g.fill(new Path2D(sym.d), 'evenodd'); }
  if (sym.s) { g.lineWidth = sym.w; g.lineCap = 'round'; g.lineJoin = 'round'; g.stroke(new Path2D(sym.s)); }
  g.restore();
}
function picture(g, image, colour, x, y, w, h) {
  const k = Math.min(w / image.naturalWidth, h / image.naturalHeight), iw = image.naturalWidth * k, ih = image.naturalHeight * k;
  const c = document.createElement('canvas'); c.width = image.naturalWidth; c.height = image.naturalHeight;
  const t = c.getContext('2d');
  t.drawImage(image, 0, 0); t.globalCompositeOperation = 'source-in'; t.fillStyle = colour; t.fillRect(0, 0, c.width, c.height);
  g.drawImage(c, x - iw / 2, y - ih / 2, iw, ih);
}
/** The mark itself, in one colour: no painted edge and no painted shadow (the height map gives the relief). */
function shape(g, p, colour, { x = 0, y = 0, arc = null, image = null, rot = 0, outline = false, alpha = 1, width = 0 } = {}) {
  g.save(); g.globalAlpha = alpha; g.fillStyle = g.strokeStyle = colour;
  if (rot) { g.translate(x, y); g.rotate((rot * Math.PI) / 180); g.translate(-x, -y); }
  if (p.kind === 'text') words(g, p.text, x, y, p.letter, p.font, arc, { outline, w: p.w, width });
  else if (p.kind === 'logo') { if (ready(image)) picture(g, image, colour, x, y, p.w, p.h); }
  else { sign(g, p.symbol, x, y, p.w / 2, outline); if (p.symbol === 'circle' && p.text) words(g, p.text, x, y, p.letter, ['stacked', 'ringed', 'stencil', 'condensed'].includes(p.font) ? 'serif' : p.font, null, { outline, lone: true }); }
  g.restore();
}
const shade = (hex, to, t) => `#${new THREE.Color(hex).lerp(new THREE.Color(to), t).getHexString()}`;
function plate(g, look, x, y, rot) {
  const { w, h, shape: kind } = look.plate, bridge = kind === 'bridge';
  g.save();
  if (rot) { g.translate(x, y); g.rotate((rot * Math.PI) / 180); g.translate(-x, -y); }
  const grad = g.createLinearGradient(x - w / 2, y - h / 2, x + w / 2, y + h / 2);
  grad.addColorStop(0, shade(look.tone, '#ffffff', 0.5)); grad.addColorStop(0.45, look.tone); grad.addColorStop(1, shade(look.tone, '#000000', 0.3));
  const outline = new Path2D(platePath(kind, x, y, w, h));
  g.fillStyle = grad; g.fill(outline);
  g.strokeStyle = shade(look.tone, bridge ? '#ffffff' : '#000000', bridge ? 0.6 : 0.4); g.lineWidth = 0.1; g.stroke(outline);
  if (bridge || kind === 'rounded') for (const sx of [-1, 1]) {
    const cx = x + sx * (bridge ? w / 2 - h * 0.42 : w / 2 - 0.7), sr = bridge ? Math.min(0.62, h * 0.24) : 0.34;
    g.fillStyle = bridge ? '#2b4aa0' : shade(look.tone, '#000000', 0.3); g.beginPath(); g.arc(cx, y, sr, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#0e1a44'; g.lineWidth = 0.1; g.beginPath(); g.moveTo(cx - sr * 0.7, y - sr * 0.45); g.lineTo(cx + sr * 0.7, y + sr * 0.45); g.stroke();
  }
  g.restore();
  return outline;
}
function arms(g, p, colour, dx) {
  const wide = p.arms.heavy ? 0.5 : 0.26;
  g.save(); g.strokeStyle = colour; g.fillStyle = colour; g.lineWidth = wide; g.lineCap = 'round';
  for (const [a0, a1] of armSpans(p)) {
    g.beginPath(); g.moveTo(a0 - dx, 0); g.lineTo(a1 - dx, 0); g.stroke();
    g.beginPath(); g.arc(a1 - Math.sign(a1) * 0.35 - dx, 0, 0.36, 0, Math.PI * 2); g.fill();
  }
  g.restore();
}

// ---------- measuring the model ----------
const ray = new THREE.Raycaster();
const solid = (o) => {
  const m = o.material;
  if (!m || Array.isArray(m) || m.transparent || m.opacity < 1 || m.transmission > 0 || m.visible === false) return false;
  for (let n = o; n; n = n.parent) if (n.userData.moving || n.userData.personal) return false;
  return true;
};
function strike(root, from, dir, accept = solid) {
  ray.set(new THREE.Vector3(...from), new THREE.Vector3(...dir).normalize());
  ray.far = 200;
  for (const h of ray.intersectObject(root, true)) if (accept(h.object, h)) return h;
  return null;
}
const touch = (root, from, dir) => strike(root, from, dir)?.point ?? null;
/**
 * The solid faces of the watch that lie under a patch (centre C, axes X and Y, seen along -Z, half-sizes hw and hh), gathered once.
 * Returns a function (x, y) -> how far along Z the first face met from 25 mm above stands from the patch plane, or null when there is
 * none: what a ray dropped on that point would say, without asking every face of the watch again for every point of the patch.
 */
function facing(root, C, X, Y, Z, hw, hh) {
  const tris = [], v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], m4 = new THREE.Matrix4(), box = new THREE.Box3(), ball = new THREE.Sphere();
  const reach = Math.hypot(hw, hh);
  const take = (o, matrix) => {
    const g = o.geometry, pos = g?.attributes?.position;
    if (!pos) return;
    if (!g.boundingSphere) g.computeBoundingSphere();
    ball.copy(g.boundingSphere).applyMatrix4(matrix);
    const rel = ball.center.clone().sub(C), along = rel.dot(Z);
    if (Math.hypot(rel.dot(X), rel.dot(Y)) > ball.radius + reach || along - ball.radius > 25 || along + ball.radius < -175) return; // nowhere near the column under the patch
    const side = o.material.side, flip = matrix.determinant() < 0 ? -1 : 1, index = g.index, n = index ? index.count : pos.count;
    for (let i = 0; i + 2 < n; i += 3) {
      const t = [];
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (let k = 0; k < 3; k++) {
        v[k].fromBufferAttribute(pos, index ? index.getX(i + k) : i + k).applyMatrix4(matrix).sub(C);
        const x = v[k].dot(X), y = v[k].dot(Y);
        t.push(x, y, v[k].dot(Z));
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
      if (x1 < -hw || x0 > hw || y1 < -hh || y0 > hh) continue;
      const area = (t[3] - t[0]) * (t[7] - t[1]) - (t[6] - t[0]) * (t[4] - t[1]); // twice the area seen from above: its sign says which way the face looks
      if (Math.abs(area) < 1e-12) continue;
      if (side === THREE.FrontSide && area * flip < 0) continue;
      if (side === THREE.BackSide && area * flip > 0) continue;
      tris.push([...t, area, x0, x1, y0, y1]);
    }
  };
  root.traverse((o) => {
    if (!o.isMesh || !solid(o)) return;
    if (o.isInstancedMesh) { for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m4); take(o, m4.premultiply(o.matrixWorld)); } } else take(o, o.matrixWorld);
  });
  return (x, y) => {
    let best = null;
    for (const t of tris) {
      if (x < t[10] || x > t[11] || y < t[12] || y > t[13]) continue;
      const a = ((t[3] - x) * (t[7] - y) - (t[6] - x) * (t[4] - y)) / t[9], b = ((t[6] - x) * (t[1] - y) - (t[0] - x) * (t[7] - y)) / t[9], c = 1 - a - b;
      if (a < 0 || b < 0 || c < 0) continue;
      const z = a * t[2] + b * t[5] + c * t[8];
      if (z <= 25 && z >= -175 && (best == null || z > best)) best = z;
    }
    return best;
  };
}
const partTag = (o) => { for (let n = o; n; n = n.parent) if (n.userData?.part) return n.userData.part; return null; };

/**
 * Which way is up for a mark on the end of the crown: the letter reads upright when the watch is worn upright,
 * that is, its top points to 12 o'clock. A crown at 12 points to 12 itself, so there the top points to the front of the watch.
 * `axis` is the way the crown points, in the model's axes (x to 3 o'clock, y to 12, z out of the dial).
 */
export function crownUp(axis) {
  const u = new THREE.Vector3(...axis).normalize(), up = new THREE.Vector3(0, 1, 0).addScaledVector(u, -u.y);
  if (up.length() < 0.35) up.set(0, 0, 1).addScaledVector(u, -u.z);
  return up.normalize().toArray().map((v) => v + 0); // never a minus zero
}
/** The flat end of a crown: [radius of the end disc, how far it starts below the tip], per style, for a crown of radius r. */
export function crownCap(style, r) {
  if (style === 'onion') return [r * 0.55, 0.62];
  if (style === 'conical') return [r * 0.925, 0.14];
  return [r * 0.7, 0.38];
}

/** Where every mark of the last watch built was laid: for the geometric checks (test/personal.test.js). */
export const laid = [];
/** Where the lens should go to show each mark of the last watch built (its number, or 'back' for the words on the back): { centre, normal, r }. */
const aims = new Map();
/**
 * The view that shows one mark of the watch just built, for the model's setView: the lens turns until it faces the surface the
 * mark is on, a little off square so a cut shows its depth, and moves in until the mark and what carries it fill the picture.
 * `target` is a mark's number or 'back'. Returns null when that mark is not on the model.
 */
export function markAim(target) {
  const a = aims.get(target);
  if (!a) return null;
  if (a.place === 'buckle') return 'buckle';
  return { ...aimAngles(a.normal), ...(a.place === 'flank' && { roll: Math.PI / 2 }), zoom: 1, look: true, target: { at: a.centre, r: a.r } }; // (the side is read with the dial up: the watch is laid over so its lettering runs across the picture)
}
/** Yaw, pitch and roll that turn the watch so `normal` (model axes: x to 3, y to 12, z out of the dial) points at the lens, eased a little off square. */
export function aimAngles(normal) {
  const [nx, ny, nz] = normal, flat = Math.hypot(nx, nz);
  let yaw = Math.atan2(-nx, nz), pitch = Math.atan2(ny, flat);
  if (Math.abs(nz) > 0.8) { yaw += nz > 0 ? 0.22 : -0.22; pitch += -0.3 * Math.sign(nz); } // dial and back: from a little below and beside, as one tilts a watch to read an engraving
  else if (flat > 0.5) yaw += yaw < 0 ? 0.3 : -0.3; // the side and the crown: turned a little towards the dial, so the watch is still recognised
  return { yaw, pitch: Math.max(-1.3, Math.min(1.3, pitch)), roll: 0 };
}

/**
 * Lay every mark and the back engraving on the built watch.
 * env: { d, x, root, bag, texture, texSize, zBack, zCrown, zFlank, crownDeg, crown: { group, length, r, style, metal }, ctx }
 * where ctx is the colour context of markLook.
 */
export function addPersonal(env) {
  const { d, x, root, bag, texture, texSize = 2048, zBack, zFlank, ctx = {} } = env;
  const P = x.personal, fr = P.frame, image = d.markImage ? load(d.markImage) : null;
  const items = backItems(d, x);
  laid.length = 0; aims.clear();
  if (!P.marks.some((p) => p.ok) && !items.length) return;
  root.updateMatrixWorld(true);
  const group = new THREE.Group(); group.userData.personal = true; group.userData.moving = true; // kept as it is, never merged
  const density = texSize >= 4096 ? 110 : 60, cap = texSize >= 4096 ? 4096 : 2048;
  /**
   * A skin `wmm` by `hmm`: `draw(g, tone)` paints it twice with the same shapes, once in colour and once as heights
   * (tone(look) gives the colour to use: the real one, or how high the surface stands there).
   */
  const skin = (wmm, hmm, draw, { metal = false, rough = 0.42, solid = false } = {}) => {
    const k = Math.min(Math.max(density, 900 / Math.max(wmm, hmm)), cap / Math.max(wmm, hmm)); // a small skin is still sharp when looked at closely
    const sheet = () => { const cv = document.createElement('canvas'); cv.width = Math.max(8, Math.ceil(wmm * k)); cv.height = Math.max(8, Math.ceil(hmm * k)); const g = cv.getContext('2d'); return [cv, g]; };
    const [cv, g] = sheet(); g.setTransform(k, 0, 0, k, cv.width / 2, cv.height / 2);
    draw(g, false);
    const [bv, b] = sheet();
    b.fillStyle = '#808080'; b.fillRect(0, 0, bv.width, bv.height);
    b.setTransform(k, 0, 0, k, bv.width / 2, bv.height / 2);
    try { b.filter = `blur(${Math.max(0.6, 0.03 * k).toFixed(2)}px)`; } catch { /* no soft edge then */ }
    draw(b, true);
    const map = texture(bag, cv, { wrap: false, srgb: true }), bumpMap = texture(bag, bv, { wrap: false, srgb: false });
    const mat = new THREE.MeshStandardMaterial({ map, bumpMap, bumpScale: 1.6, transparent: true, depthWrite: false, roughness: rough, metalness: metal ? 0.8 : 0.12, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    // under the glass a mark is a solid thing like the dial itself: drawn with the solid parts, so the glass shows it at full strength
    // (a see-through skin there is left out of what the glass shows, and a plate looked like tracing paper)
    if (solid) { mat.transparent = false; mat.alphaTest = 0.5; mat.depthWrite = true; }
    bag.push(mat);
    return mat;
  };
  /** The colours of one mark: its real colour, or its height (dark is sunk, light is raised, mid grey is level). */
  const tones = (look, heights) => (heights ? (look.relief === 'sunk' ? '#101010' : look.relief === 'raised' ? '#f0f0f0' : '#808080') : look.fill);
  /**
   * One mark painted as it is made. A cut shows the far wall of the cut catching the light as a hair-fine bright edge
   * inside its outline, so it reads as sunk from straight on as well; a raised mark has no painted edge at all.
   */
  const cut = (g, p, look, heights, o = {}) => {
    const size = p.kind === 'text' ? p.letter : Math.max(p.w, p.h) / 2.2, e = Math.min(0.022, size * 0.014);
    const sunk = !heights && look.relief === 'sunk' && look.lip && !o.outline, at = (k) => ({ ...o, x: (o.x ?? 0) + e * k, y: (o.y ?? 0) + e * k });
    if (sunk) shape(g, p, look.lip, { ...at(1), alpha: look.lipAlpha ?? 0.55 });
    const m = sunk ? g.getTransform?.() : null, w = g.canvas?.width, h = g.canvas?.height;
    if (!m || !(w > 1) || !(h > 1)) return shape(g, p, tones(look, heights), o);
    // the near wall of the cut lies in its own shadow: the floor is the cut's colour, the band under the near edge is darker
    const own = document.createElement('canvas'); own.width = w; own.height = h;
    const t = own.getContext('2d');
    t.setTransform(m);
    shape(t, p, shade(look.fill, '#000000', 0.5), o);
    t.globalCompositeOperation = 'source-atop';
    shape(t, p, look.fill, at(1.6));
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(own, 0, 0); g.restore();
  };
  const add = (mesh, part) => { mesh.castShadow = false; mesh.receiveShadow = false; mesh.renderOrder = 2; if (part) mesh.userData.part = part; group.add(mesh); return mesh; };
  const flat = (w, h, material, at, basis, part) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
    if (basis) m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(...basis.map((v) => new THREE.Vector3(...v))));
    m.position.set(...at);
    return add(m, part);
  };
  /**
   * A skin wrapped over the model: a grid whose every point is dropped along -Z of `basis` onto the surface under it.
   * A point with nothing near under it (more than `reach` away from the flat sheet) stays on the sheet.
   */
  const drape = (w, h, material, at, basis, { cols = 14, rows = 6, reach = 1.5, lift = 0.03 } = {}, part) => {
    const [X, Y, Z] = basis.map((v) => new THREE.Vector3(...v)), C = new THREE.Vector3(...at);
    const geo = new THREE.PlaneGeometry(w, h, cols, rows), pos = geo.attributes.position, q = new THREE.Vector3();
    const under = facing(root, C, X, Y, Z, w / 2 + 0.05, h / 2 + 0.05); // the faces under the patch, found once: every point of it then asks only those
    for (let i = 0; i < pos.count; i++) {
      q.copy(C).addScaledVector(X, pos.getX(i)).addScaledVector(Y, pos.getY(i));
      const off = under(pos.getX(i), pos.getY(i)), hit = off != null;
      if (hit && Math.abs(off) <= reach) q.addScaledVector(Z, off);
      q.addScaledVector(Z, lift);
      pos.setXYZ(i, q.x, q.y, q.z);
    }
    geo.computeVertexNormals();
    return add(new THREE.Mesh(geo, material), part);
  };
  /** Note where a mark was laid, and how it sits on what carries it: the gap to the surface under its centre, and the angle to that surface. */
  const note = (p, centre, normal, extra = {}) => {
    const n = new THREE.Vector3(...normal).normalize(), c = new THREE.Vector3(...centre);
    let hit = strike(root, c.clone().addScaledVector(n, extra.from ?? 6).toArray(), n.clone().negate().toArray());
    let gap = null, tilt = null;
    if (hit && c.distanceTo(hit.point) > 9) hit = null; // far beyond the mark: another part of the watch seen through an opening, not what carries it
    if (hit) {
      gap = c.clone().sub(hit.point).dot(n) - (extra.thick ?? 0); // a plate or a raised letter stands on the surface by its own thickness
      const fn = hit.face?.normal?.clone().transformDirection(hit.object.matrixWorld);
      if (fn) tilt = (Math.acos(Math.min(1, Math.abs(fn.dot(n)))) * 180) / Math.PI;
    }
    laid.push({ index: p.index, place: p.place, centre: c.toArray(), normal: n.toArray(), gap, tilt, host: hit ? partTag(hit.object) ?? env.partAt?.(hit) ?? null : null, ...extra });
  };
  const top = (px, py, fallback, highest) => { const hit = touch(root, [px, py, 40], [0, 0, -1]); return hit && hit.z > -1.5 ? Math.min(hit.z, highest) : fallback; }; // (through an open movement the ray can go on to the strap under the watch: that is not the surface the mark stands on)

  for (const p of P.marks) {
    if (!p.ok) continue;
    const look = markLook(d, p, ctx);
    if (p.view === 'front' && p.arc) {
      // the bezel and the chapter ring: a patch wrapped over the ring where the letters run
      const r = p.arc.r, half = Math.min(1.4, p.w / r / 2 + 0.18), out = r + p.h, inn = (r - p.h) * Math.cos(half);
      const w = 2 * out * Math.sin(Math.min(half, Math.PI / 2)) + 0.6, h = out - inn + 0.6, mid = (out + inn) / 2, sy = p.arc.top ? -1 : 1; // the patch centre, in the drawing's y (down)
      const reserve = p.place === 'bezel' && d.engravingMotif !== 'none' && d.engravingOn.includes('bezel');
      const arc = { ...p.arc, cx: 0, cy: -sy * mid };
      const mat = skin(w, h, (g, heights) => {
        if (reserve) { // a plain reserve, so the decorative engraving never runs under the mark
          g.strokeStyle = heights ? '#808080' : ctx.metal ?? '#c9ccd3'; g.lineWidth = p.h + 0.5; g.lineCap = 'round'; g.beginPath();
          const at = p.arc.top ? -Math.PI / 2 : Math.PI / 2, span = p.w / r / 2 + 0.09; g.arc(0, arc.cy, r, at - span, at + span); g.stroke();
        }
        cut(g, p, look, heights, { arc, image, outline: look.outline });
      }, { metal: p.place === 'bezel', solid: p.place !== 'bezel' });
      const z0 = top(0, -sy * r, 0.4, 20);
      drape(w, h, mat, [0, -sy * mid, z0], [[1, 0, 0], [0, 1, 0], [0, 0, 1]], p.place === 'bezel' ? { cols: 30, rows: 16, reach: 2, lift: 0.04 } : { cols: 18, rows: 5, reach: 2 }, p.place === 'bezel' ? 'bezel' : 'dial'); // a rounded bezel needs a fine net, or the flat facets of the skin sink under the curve and letters lose their tops
      note(p, [0, -sy * r, top(0, -sy * r, z0, 20) + 0.03], [0, 0, 1], { wrapped: true });
    } else if (p.place === 'bezel') {
      // a straight run on the bezel of a shaped case: wrapped over the metal under it
      const w = p.w + 1, h = p.h * 1.5 + 0.5, z0 = top(p.x, -p.y, 0.4, 20);
      const mat = skin(w, h, (g, heights) => cut(g, p, look, heights, { image, outline: look.outline }), { metal: true });
      drape(w, h, mat, [p.x, -p.y, z0], [[1, 0, 0], [0, 1, 0], [0, 0, 1]], { cols: 24, rows: 14, reach: 1.2, lift: 0.04 }, 'bezel');
      note(p, [p.x, -p.y, z0 + 0.03], [0, 0, 1], { wrapped: true });
    } else if (p.view === 'front') {
      const glass = p.technique === 'glass';
      const cx = p.arms ? 0 : p.x, w = p.arms ? 2 * p.arms.R + 1 : Math.max(p.bw ?? p.w, look.plate?.w ?? 0) + 1.6, h = Math.max(p.bh ?? p.h * 1.5, look.plate?.h ?? 0, p.h * 1.5) + 1.4;
      // the highest point of the surface under the mark, so no part of it is buried
      const reach = [[p.x, p.y], [p.x - p.w / 2, p.y], [p.x + p.w / 2, p.y]];
      if (look.plate) for (const fx of [-0.45, -0.22, 0, 0.22, 0.45]) for (const fy of [-0.4, 0, 0.4]) reach.push([p.x + fx * look.plate.w, p.y + fy * look.plate.h]); // a plate rests on the highest thing under any part of it
      let z = Math.max(...reach.map(([sx, sy]) => top(sx, -sy, 0.02, look.plate ? 0.9 : 0.22))) + (look.plate ? 0.05 : 0.03);
      if (look.plate && fr.skel) {
        // over the open movement a plate is a bridge: it stands over everything of the movement under it, turning wheels and jewels too
        const ofMovement = (o, h) => { for (let n = o; n; n = n.parent) if (n.userData.personal) return false; return o.isMesh && o.material?.visible !== false && ['movement', 'dial'].includes(partTag(o) ?? env.partAt?.(h)); };
        for (const [sx, sy] of reach) { const h = strike(root, [sx, -sy, 40], [0, 0, -1], ofMovement); if (h) z = Math.max(z, Math.min(h.point.z, 1.1) + 0.05); }
        z += 0.42; // and clears the jewels and screw heads, which stand a little proud of the bridges
      }
      if (glass) {
        // under the glass: just beneath the crystal, above the hands
        const lid = strike(root, [p.x, -p.y, 0.2], [0, 0, 1], (o) => partTag(o) === 'crystal');
        z = lid ? lid.point.z - 0.05 : 1.4;
      }
      const mat = skin(w, h, (g, heights) => {
        if (look.plate) { const outline = plate(g, look, p.x - cx, 0, p.rot); if (heights) { g.save(); if (p.rot) g.rotate((p.rot * Math.PI) / 180); g.fillStyle = '#b8b8b8'; g.fill(outline); g.restore(); } }
        if (p.arms) arms(g, p, heights ? '#e0e0e0' : look.fill, cx);
        cut(g, p, look, heights, { x: p.x - cx, y: 0, image, rot: p.rot, outline: look.outline, alpha: heights ? 1 : look.opacity ?? 1 });
      }, { metal: look.metalHost || p.technique === 'applied', rough: glass ? 0.6 : 0.4, solid: !glass && (look.opacity ?? 1) >= 1 });
      // a plate, a bridge and a raised letter are things with a thickness: a plate gets a body of its own metal under its face,
      // a raised letter (applied metal, a cut-out letter on its arms) is built up in fine layers, so both show their sides when the watch is turned
      const part = glass ? 'crystal' : fr.skel ? 'movement' : 'dial';
      const thick = glass ? 0 : look.plate ? (fr.skel ? 0.45 : 0.25) : p.arms ? 0.4 : look.relief === 'raised' && (look.opacity ?? 1) >= 1 ? 0.22 : 0;
      if (thick && !(look.plate && fr.skel)) z += thick; // (over the open movement the plate already stands at its full height: the body fills what was air)
      if (look.plate) {
        const body = new THREE.Mesh(plateBody(look.plate, thick - 0.02), new THREE.MeshStandardMaterial({ color: new THREE.Color(look.tone).multiplyScalar(0.82), metalness: 0.85, roughness: 0.32 }));
        bag.push(body.material, body.geometry);
        body.position.set(p.x, -p.y, z - thick); body.rotation.z = (-(p.rot || 0) * Math.PI) / 180;
        body.castShadow = true; body.receiveShadow = true; body.userData.part = part; group.add(body);
      } else if (thick) for (let i = 1; i <= 5; i++) flat(w, h, mat, [cx, -p.y, z - (thick * i) / 5], null, part);
      flat(w, h, mat, [cx, -p.y, z], null, part);
      if (!glass) note(p, [p.x, -p.y, z], [0, 0, 1], { flat: true, thick });
      else laid.push({ index: p.index, place: p.place, centre: [p.x, -p.y, z], normal: [0, 0, 1], gap: 0, tilt: 0, host: 'crystal' });
    } else if (p.place === 'flank') {
      const w = p.w + 1.2, h = Math.max(p.h * 1.8, 1.2) + 0.3;
      const reserve = d.engravingMotif !== 'none' && d.engravingOn.startsWith('case');
      const mat = skin(w, h, (g, heights) => {
        if (reserve) { g.fillStyle = heights ? '#808080' : ctx.metal ?? '#c9ccd3'; g.beginPath(); if (g.roundRect) g.roundRect(-p.w / 2 - 0.4, -p.h / 2 - 0.2, p.w + 0.8, p.h + 0.4, p.h / 2); else g.rect(-p.w / 2 - 0.4, -p.h / 2 - 0.2, p.w + 0.8, p.h + 0.4); g.fill(); }
        cut(g, p, look, heights, { image, outline: look.outline });
      }, { metal: true });
      const edge = touch(root, [-80, 0, zFlank], [1, 0, 0]);
      if (d.caseShape === 'round' && edge) {
        const R = Math.abs(edge.x) + 0.03, sweep = w / R;
        add(new THREE.Mesh(new THREE.CylinderGeometry(R, R, h, 32, 1, true, Math.PI * 1.5 - sweep / 2, sweep).rotateX(Math.PI / 2), mat), 'case').position.set(0, 0, zFlank);
        note(p, [-R, 0, zFlank], [-1, 0, 0]);
      } else {
        const xOut = edge ? edge.x : -fr.A;
        drape(w, h, mat, [xOut, 0, zFlank], [[0, -1, 0], [0, 0, 1], [-1, 0, 0]], { cols: 18, rows: 2, reach: 2.5 }, 'case');
        note(p, [xOut - 0.03, 0, zFlank], [-1, 0, 0], { wrapped: true });
      }
    } else if (p.place === 'rotor') {
      // the rotor: cut into its heavy rim, and carried by the rotor itself, so the mark swings with it behind the glass
      let rotor = null;
      root.traverse((o) => { if (o.userData.rotor) rotor = o; });
      if (rotor) {
        const R = rotor.userData.rotor, rm = R * 0.865, w = p.w + 1.2, h = Math.max(p.h * 1.7, 1.2) + 0.5;
        const mat = skin(w, h, (g, heights) => cut(g, p, { ...look, relief: 'sunk' }, heights, { arc: p.kind === 'text' ? { r: rm, top: false, cx: 0, cy: -rm } : null, image, outline: look.outline }), { metal: true, rough: 0.45, solid: true });
        const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
        m.position.set(0, -rm, 0.9 + 0.02); m.castShadow = false; m.receiveShadow = false; m.renderOrder = 2; m.userData.personal = true;
        rotor.add(m); rotor.updateMatrixWorld(true);
        const c = m.getWorldPosition(new THREE.Vector3()), n = new THREE.Vector3(0, 0, 1).transformDirection(rotor.matrixWorld);
        const under = (o) => { if (o === m || !o.isMesh) return false; for (let q = o; q; q = q.parent) if (q === rotor) return true; return false; };
        const hit = strike(root, c.clone().addScaledVector(n, 3).toArray(), n.clone().negate().toArray(), under);
        laid.push({ index: p.index, place: 'rotor', centre: c.toArray(), normal: n.toArray(), gap: hit ? c.clone().sub(hit.point).dot(n) : null, tilt: hit?.face ? (Math.acos(Math.min(1, Math.abs(hit.face.normal.clone().transformDirection(hit.object.matrixWorld).dot(n)))) * 180) / Math.PI : null, host: hit ? 'movement' : null });
      }
    } else if (p.place === 'buckle' && env.buckle?.frame) {
      // the buckle or clasp: cut into the face the engine named (personal.js buckleField), wrapped over it where the bar is round.
      // It reads upright with the watch turned over and 12 o'clock up, as the words on the back do.
      const B = p.buckle, side = env.buckle.side;
      side.updateMatrixWorld(true);
      const toRoot = (v) => v.clone().applyMatrix4(side.matrixWorld), dirRoot = (v) => v.clone().transformDirection(side.matrixWorld);
      const onBuckle = (o, h) => solid(o) && (env.partAt?.(h) ?? partTag(o)) === 'buckle';
      let best = null;
      // a pin buckle's bar is found by feeling along the strap for the highest metal; a cover is flat where the engine says
      for (const dv of B.type === 'pin' ? [0, -0.15, 0.15, -0.3, 0.3, -0.45, 0.45, -0.6, 0.6, -0.8, 0.8, -1, 1, -1.2, 1.2] : [0]) {
        const q = env.buckle.frame(B.v + dv, B.u, 8), N = dirRoot(q.f.N), hit = strike(root, toRoot(q.p).toArray(), N.clone().negate().toArray(), onBuckle);
        if (hit && (!best || hit.distance < best.hit.distance - 0.03)) best = { hit, q, N };
      }
      if (best) {
        const { hit, q, N } = best, T = dirRoot(q.f.T);
        const up = T.clone().multiplyScalar(T.y < -0.15 ? -1 : T.y > 0.15 ? 1 : -1), X = up.clone().cross(N).normalize();
        const w = p.w + 0.8, h = Math.max(p.h * 1.5, 0.9) + 0.3;
        const mat = skin(w, h, (g, heights) => cut(g, p, { ...look, relief: 'sunk' }, heights, { image, outline: look.outline }), { metal: true, rough: 0.45 });
        drape(w, h, mat, hit.point.toArray(), [X.toArray(), up.toArray(), N.toArray()], { cols: 12, rows: B.round ? 8 : 3, reach: B.round ? 0.7 : 0.4, lift: 0.025 }, 'buckle');
        note(p, hit.point.clone().addScaledVector(N, 0.025).toArray(), N.toArray(), { wrapped: true, from: 3, up: up.toArray() });
      }
    } else if (p.place === 'crown' && env.crown?.group) {
      // the end of the crown: a small flat polished disc, as a signed crown has, and the mark cut into it, centred on the crown's own axis
      const { group: cg, length, r, style, metal } = env.crown;
      cg.updateMatrixWorld(true);
      const [capR, drop] = crownCap(style, r);
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(capR, capR, drop + 0.04, 48).rotateX(Math.PI / 2), metal);
      disc.position.set(0, 0, length - drop / 2 + 0.02); disc.userData.part = 'crown'; disc.userData.crownCap = true; disc.castShadow = true;
      disc.applyMatrix4(cg.matrixWorld); // the crown's own group may have been merged away: the disc is set in the watch's axes
      root.add(disc); disc.updateMatrixWorld(true);
      const axis = new THREE.Vector3(0, 0, 1).transformDirection(cg.matrixWorld), tip = new THREE.Vector3(0, 0, length + 0.04).applyMatrix4(cg.matrixWorld);
      const up = new THREE.Vector3(...crownUp(axis.toArray())), right = up.clone().cross(axis).normalize();
      const side = 2 * capR;
      const mat = skin(side, side, (g, heights) => cut(g, p, { ...look, relief: 'sunk' }, heights, { image, outline: look.outline }), { metal: true, rough: 0.5 });
      const at = tip.clone().addScaledVector(axis, 0.012);
      flat(side, side, mat, at.toArray(), [right.toArray(), up.toArray(), axis.toArray()], 'crown');
      note(p, at.toArray(), axis.toArray(), { from: 0.4, up: up.toArray(), axis: axis.toArray(), capR, size: Math.max(p.w, p.h), offAxis: at.clone().sub(cg.getWorldPosition(new THREE.Vector3())).cross(axis).length() });
    }
  }

  if (items.length) {
    // the back: the words exactly as written, and any mark with them, on one skin wrapped over the back (seen from behind, so x runs the other way)
    const side = 2 * (Math.min(fr.A, fr.B) - 3.1);
    const words = { fill: markLook(d, { place: 'back', technique: 'engraved', color: 'auto' }, ctx).fill, relief: 'sunk' };
    const mat = skin(side, side, (g, heights) => {
      for (const it of items) {
        if (it.p) { const look = markLook(d, it.p, ctx); cut(g, it.p, look, heights, { x: it.x ?? 0, y: it.y, arc: it.arc, image, rot: it.rot ?? 0, outline: look.outline }); }
        else shape(g, { kind: 'text', text: it.text, font: it.font, letter: it.h }, tones(words, heights), { x: 0, y: it.y, arc: it.arc, width: it.width, rot: it.turn ?? 0 });
      }
    }, { metal: true, rough: 0.5 });
    drape(side, side, mat, [0, 0, zBack], [[-1, 0, 0], [0, 1, 0], [0, 0, -1]], { cols: 20, rows: 20, reach: 0.7, lift: 0.035 }, 'case');
    for (const it of items) if (it.p) { const px = -(it.x ?? 0), py = -it.y, hit = touch(root, [px, py, zBack - 20], [0, 0, 1]); note(it.p, [px, py, (hit && Math.abs(hit.z - zBack) < 0.7 ? hit.z : zBack) - 0.035], [0, 0, -1], { wrapped: true }); }
  }
  for (const l of laid) { const p = P.marks[l.index]; aims.set(l.index, { centre: l.centre, normal: l.normal, place: l.place, r: Math.max(Math.max(p.bw ?? p.w, p.bh ?? p.h, p.plate?.w ?? 0) * 1.5, l.place === 'crown' ? 3.4 : 4.5) }); }
  if (items.some((it) => it.text)) aims.set('back', { centre: [0, 0, zBack], normal: [0, 0, -1], place: 'back', r: Math.min(fr.A, fr.B) });
  root.add(group);
}
/** The body of a plate: its outline (as the flat drawing has it, personalart.js platePath) with a thickness, lying on z = 0 and rising to `depth`. */
function plateBody({ shape: kind, w, h }, depth) {
  const sh = new THREE.Shape(), a = w / 2, b = h / 2;
  if (kind === 'oval' || kind === 'round') sh.absellipse(0, 0, a, b, 0, Math.PI * 2, false, 0);
  else if (kind === 'shield') { sh.moveTo(-a, b); sh.lineTo(a, b); sh.lineTo(a, -0.08 * h); sh.quadraticCurveTo(a, -0.32 * h, 0, -b); sh.quadraticCurveTo(-a, -0.32 * h, -a, -0.08 * h); sh.closePath(); }
  else {
    const q = Math.min(kind === 'bridge' ? b : 0.5, a, b);
    sh.moveTo(-a + q, b); sh.lineTo(a - q, b); sh.absarc(a - q, b - q, q, Math.PI / 2, 0, true); sh.lineTo(a, -b + q); sh.absarc(a - q, -b + q, q, 0, -Math.PI / 2, true);
    sh.lineTo(-a + q, -b); sh.absarc(-a + q, -b + q, q, -Math.PI / 2, -Math.PI, true); sh.lineTo(-a, b - q); sh.absarc(-a + q, b - q, q, Math.PI, Math.PI / 2, true);
  }
  return new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: false, curveSegments: 20 });
}
