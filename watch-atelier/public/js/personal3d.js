// The client's own words and marks on the 3D watch. Each is painted, exactly as in the flat drawings
// (same letters, same place, same size in millimetres), onto a thin transparent skin laid on the real surface:
// the dial, a bridge plate or plaque, the chapter ring, the bezel, the side of the case, the end of the crown, the back.
// The surface under each mark is found by measuring the model itself, so the mark sits on it whatever the case shape.
import * as THREE from '../vendor/three.module.js';
import { SYMBOLS } from './catalog.js';
import { LETTERING, markLook, backItems, metalInk } from './personalart.js';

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
function words(g, str, x, y, letter, font, arc) {
  const L = LETTERING[font] ?? LETTERING.serif, size = letter / 0.7, gap = size * L.spacing;
  g.font = `${L.style} ${L.weight} ${size}px ${L.family}`;
  g.textBaseline = 'alphabetic'; g.textAlign = 'center';
  if (!arc) {
    if ('letterSpacing' in g) g.letterSpacing = `${gap}px`;
    g.fillText(str, x, y + letter / 2);
    if ('letterSpacing' in g) g.letterSpacing = '0px';
    return;
  }
  const chars = [...str], widths = chars.map((ch) => g.measureText(ch).width + gap), total = widths.reduce((s, w) => s + w, 0);
  const cx = arc.cx ?? 0, cy = arc.cy ?? 0, r = arc.r + (arc.top ? -letter / 2 : letter / 2);
  let at = -total / 2;
  chars.forEach((ch, i) => {
    const t = (at + widths[i] / 2) / r;
    at += widths[i];
    g.save();
    if (arc.top) { g.translate(cx + r * Math.sin(t), cy - r * Math.cos(t)); g.rotate(t); } else { g.translate(cx + r * Math.sin(t), cy + r * Math.cos(t)); g.rotate(-t); }
    g.fillText(ch, 0, 0);
    g.restore();
  });
}
function sign(g, name, x, y, k) {
  const sym = SYMBOLS[name] ?? SYMBOLS.star;
  g.save(); g.translate(x, y); g.scale(k, k);
  if (sym.d) g.fill(new Path2D(sym.d), 'evenodd');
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
const rounded = (g, x, y, w, h, r) => { g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h); };
function plate(g, look, x, y) {
  const { w, h, kind } = look.plate, r = kind === 'bridge' ? h / 2 : 0.5, tone = new THREE.Color(look.tone);
  const shade = (to, t) => `#${tone.clone().lerp(new THREE.Color(to), t).getHexString()}`;
  g.fillStyle = 'rgba(0,0,0,.45)'; rounded(g, x - w / 2 + 0.22, y - h / 2 + 0.3, w, h, r); g.fill();
  const grad = g.createLinearGradient(x - w / 2, y - h / 2, x + w / 2, y + h / 2);
  grad.addColorStop(0, shade('#ffffff', 0.6)); grad.addColorStop(0.45, look.tone); grad.addColorStop(1, shade('#000000', 0.36));
  g.fillStyle = grad; rounded(g, x - w / 2, y - h / 2, w, h, r); g.fill();
  g.strokeStyle = shade(kind === 'bridge' ? '#ffffff' : '#000000', kind === 'bridge' ? 0.7 : 0.45); g.lineWidth = 0.12; g.stroke();
  for (const sx of [-1, 1]) {
    const cx = x + sx * (kind === 'bridge' ? w / 2 - h * 0.42 : w / 2 - 0.7), sr = kind === 'bridge' ? Math.min(0.62, h * 0.24) : 0.34;
    g.fillStyle = kind === 'bridge' ? '#2b4aa0' : shade('#000000', 0.3); g.beginPath(); g.arc(cx, y, sr, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#0e1a44'; g.lineWidth = 0.1; g.beginPath(); g.moveTo(cx - sr * 0.7, y - sr * 0.45); g.lineTo(cx + sr * 0.7, y + sr * 0.45); g.stroke();
  }
}
/** One mark, with the light edge of cut metal or the shadow of applied metal, exactly as personalart.js draws it. */
function paint(g, p, look, { x = 0, y = 0, arc = null, image = null } = {}) {
  const layers = [[look.fill, 0, 0, 1]];
  if (p.kind !== 'logo') { if (look.shadow) layers.unshift(['#000000', 0.12, 0.16, 0.4]); if (look.lip) layers.unshift([look.lip, 0.07, 0.09, 0.9]); }
  for (const [colour, dx, dy, alpha] of layers) {
    g.save(); g.globalAlpha = alpha; g.translate(dx, dy); g.fillStyle = g.strokeStyle = colour;
    if (p.kind === 'text') words(g, p.text, x, y, p.letter, p.font, arc);
    else if (p.kind === 'logo') { if (ready(image)) picture(g, image, colour, x, y, p.w, p.h); }
    else { sign(g, p.symbol, x, y, p.w / 2); if (p.symbol === 'circle' && p.text) words(g, p.text, x, y, p.letter, p.font, null); }
    g.restore();
  }
}

// ---------- measuring the model ----------
const ray = new THREE.Raycaster();
const solid = (o) => {
  const m = o.material;
  if (!m || Array.isArray(m) || m.transparent || m.opacity < 1 || m.transmission > 0 || m.visible === false) return false;
  for (let n = o; n; n = n.parent) if (n.userData.moving || n.userData.personal) return false;
  return true;
};
function touch(root, from, dir) {
  ray.set(new THREE.Vector3(...from), new THREE.Vector3(...dir).normalize());
  ray.far = 200;
  for (const h of ray.intersectObject(root, true)) if (solid(h.object)) return h.point;
  return null;
}

/**
 * Lay every mark and the back engraving on the built watch.
 * env: { d, x, root, bag, texture, texSize, zBack, zCrown, zFlank, crownDeg, ctx } where ctx is the colour context of markLook.
 */
export function addPersonal(env) {
  const { d, x, root, bag, texture, texSize = 2048, zBack, zCrown, zFlank, crownDeg, ctx = {} } = env;
  const P = x.personal, fr = P.frame, image = d.markImage ? load(d.markImage) : null;
  const items = backItems(d, x);
  if (!P.marks.some((p) => p.ok) && !items.length) return;
  root.updateMatrixWorld(true);
  const group = new THREE.Group(); group.userData.personal = true; group.userData.moving = true; // kept as it is, never merged
  const density = texSize >= 4096 ? 110 : 60, cap = texSize >= 4096 ? 4096 : 2048;
  const skin = (wmm, hmm, draw) => {
    const k = Math.min(density, cap / Math.max(wmm, hmm)), cv = document.createElement('canvas');
    cv.width = Math.max(8, Math.ceil(wmm * k)); cv.height = Math.max(8, Math.ceil(hmm * k));
    const g = cv.getContext('2d');
    g.setTransform(k, 0, 0, k, cv.width / 2, cv.height / 2);
    draw(g);
    const map = texture(bag, cv, { wrap: false, srgb: true });
    const mat = new THREE.MeshStandardMaterial({ map, transparent: true, depthWrite: false, roughness: 0.42, metalness: 0.15, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    bag.push(mat);
    return mat;
  };
  const lay = (geometry, material, place, basis) => {
    const m = new THREE.Mesh(geometry, material);
    m.castShadow = false; m.receiveShadow = false; m.renderOrder = 2;
    if (basis) m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(...basis.map((v) => new THREE.Vector3(...v))));
    m.position.set(...place);
    group.add(m);
    return m;
  };
  const top = (px, py, fallback, highest) => { const hit = touch(root, [px, py, 40], [0, 0, -1]); return hit ? Math.min(hit.z, highest) : fallback; };

  for (const p of P.marks) {
    if (!p.ok) continue;
    const look = markLook(d, p, ctx);
    if (p.view === 'front') {
      const onDial = !['bezel', 'ring'].includes(p.place), arc = p.arc;
      const w = arc ? 2 * (arc.r + p.h + 0.6) : Math.max(p.w, look.plate?.w ?? 0) + 1.6, h = arc ? w : Math.max(p.h * 1.8, look.plate?.h ?? 0) + 1.4;
      const cx = arc ? 0 : p.x, cy = arc ? 0 : p.y;
      // the highest point of the surface under the mark, so no part of it is buried
      const reach = arc ? [[p.x, p.y]] : [[p.x, p.y], [p.x - p.w / 2, p.y], [p.x + p.w / 2, p.y]];
      const limit = onDial ? 0.22 : 20, zs = reach.map(([sx, sy]) => top(sx, -sy, onDial ? 0.02 : 0.4, limit));
      const z = Math.max(...zs) + (look.plate ? 0.06 : 0.035);
      const mat = skin(w, h, (g) => {
        if (p.place === 'bezel' && d.engravingMotif !== 'none' && d.engravingOn.includes('bezel')) {
          // a plain reserve, so the decorative engraving never runs under the mark
          g.strokeStyle = ctx.metal ?? '#c9ccd3'; g.lineWidth = p.h + 0.5; g.lineCap = 'round'; g.beginPath();
          if (arc) { const mid = arc.top ? -Math.PI / 2 : Math.PI / 2, half = p.w / arc.r / 2 + 0.09; g.arc(0, 0, arc.r, mid - half, mid + half); } else { g.moveTo(-p.w / 2 - 0.4, 0); g.lineTo(p.w / 2 + 0.4, 0); }
          g.stroke();
        }
        if (look.plate) plate(g, look, 0, 0);
        paint(g, p, look, { x: arc ? p.x : 0, y: arc ? p.y : 0, arc, image });
      });
      lay(new THREE.PlaneGeometry(w, h), mat, [cx, -cy, z]);
    } else if (p.place === 'flank') {
      const w = p.w + 1.2, h = Math.max(p.h * 1.8, 1.2) + 0.3;
      const mat = skin(w, h, (g) => paint(g, p, look, { image }));
      const outs = [-p.w / 2, 0, p.w / 2].map((py) => touch(root, [-80, py, zFlank], [1, 0, 0])?.x).filter((v) => v != null);
      if (d.caseShape === 'round' && outs.length) {
        const R = Math.abs(touch(root, [-80, 0, zFlank], [1, 0, 0])?.x ?? fr.A) + 0.035, sweep = w / R;
        const geo = new THREE.CylinderGeometry(R, R, h, 32, 1, true, Math.PI * 1.5 - sweep / 2, sweep).rotateX(Math.PI / 2);
        lay(geo, mat, [0, 0, zFlank]);
      } else {
        const xOut = (outs.length ? Math.min(...outs) : -fr.A) - 0.035;
        lay(new THREE.PlaneGeometry(w, h), mat, [xOut, 0, zFlank], [[0, -1, 0], [0, 0, 1], [-1, 0, 0]]);
      }
    } else if (p.place === 'crown') {
      const a = (crownDeg * Math.PI) / 180, u = [Math.sin(a), Math.cos(a), 0];
      // the crown is turned on its axis, so a ray dead on the axis slips through its centre: aim a little beside it
      const hit = touch(root, [u[0] * 80, u[1] * 80, zCrown + 0.4], [-u[0], -u[1], 0]);
      if (!hit) continue;
      const side = Math.max(p.w, p.h) * 1.8 + 0.6;
      const mat = skin(side, side, (g) => paint(g, p, look, { image }));
      lay(new THREE.PlaneGeometry(side, side), mat, [hit.x + u[0] * 0.12, hit.y + u[1] * 0.12, zCrown], [[-u[1], u[0], 0], [0, 0, 1], u]);
    }
  }

  if (items.length) {
    // the back: the words exactly as written, and any mark with them, on one skin (seen from behind, so x runs the other way)
    const side = 2 * (Math.min(fr.A, fr.B) - 3.1), ink = metalInk(d, true);
    const mat = skin(side, side, (g) => {
      for (const it of items) {
        if (it.p) paint(g, it.p, markLook(d, it.p, ctx), { x: 0, y: it.y, arc: it.arc, image });
        else paint(g, { kind: 'text', text: it.text, font: it.font, letter: it.h }, { fill: ink.fill, lip: ink.lip, shadow: false }, { x: 0, y: it.y, arc: it.arc });
      }
    });
    lay(new THREE.PlaneGeometry(side, side), mat, [0, 0, zBack - 0.045], [[-1, 0, 0], [0, 1, 0], [0, 0, -1]]);
  }
  root.add(group);
}
