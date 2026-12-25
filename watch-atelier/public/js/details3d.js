// Free design on the 3D watch (details.js holds the measures; this file only builds them).
// What lies in the dial (colour blocks, stripes, figures, words) is painted in millimetres on a clear skin just over
// the dial, under the hands; what is set into metal (stones, inlays) is real geometry, one small body per item,
// at the place the engine measured. Stripes on the strap follow the strap's own curve.
import * as THREE from '../vendor/three.module.js';
import { TECHNIQUES, figureArt } from './figures.js';
import { sectorPath, figureInk, inlayPath, stoneOf, inlayOf } from './details.js';
import { mixHex, lumaOf } from './colours.js';

const rad = (deg) => (deg * Math.PI) / 180;
/** The hours a figure or a stone stands at, so the model leaves the catalogue marker out there. */
export const detailHours = (x) => (x.details ?? []).filter((p) => p.host === 'markers').flatMap((p) => p.items.map((it) => it.hour));

function stoneGeometry(cut) {
  if (cut === 'round') { // a brilliant: table, crown facets, girdle, a short pavilion
    const g = new THREE.LatheGeometry([[0.001, 0.3], [0.3, 0.3], [0.5, 0.1], [0.5, 0.04], [0.001, -0.25]].map(([r, z]) => new THREE.Vector2(r, z)), 8);
    return g.rotateX(Math.PI / 2).toNonIndexed();
  }
  const w = cut === 'baguette' ? 0.34 : 0.5, g = new THREE.BufferGeometry(), t = 0.6;
  const v = [[-w, -0.5, 0.04], [w, -0.5, 0.04], [w, 0.5, 0.04], [-w, 0.5, 0.04], [-w * t, -0.5 * t, 0.28], [w * t, -0.5 * t, 0.28], [w * t, 0.5 * t, 0.28], [-w * t, 0.5 * t, 0.28]];
  const f = [[4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7]];
  g.setAttribute('position', new THREE.Float32BufferAttribute(f.flat().flatMap((i) => v[i]), 3));
  g.computeVertexNormals();
  return g;
}
function inlayGeometry(shape) {
  if (shape === 'stud') return new THREE.SphereGeometry(0.5, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2).scale(1, 1, 0.7);
  if (shape === 'dot') return new THREE.CylinderGeometry(0.5, 0.5, 0.1, 20).rotateX(Math.PI / 2);
  const s = new THREE.Shape(), pts = { teeth: [[-0.5, 0.5], [0.5, 0.5], [0.2, -0.42], [0, -0.55], [-0.2, -0.42]], triangle: [[-0.5, 0.5], [0.5, 0.5], [0, -0.5]], bar: [[-0.28, 0.5], [0.28, 0.5], [0.28, -0.5], [-0.28, -0.5]],
    scallop: [[-0.5, 0.5], [0.5, 0.5], [0.42, 0], [0.25, -0.35], [0, -0.45], [-0.25, -0.35], [-0.42, 0]], square: [[-0.5, 0.5], [0.5, 0.5], [0.5, -0.5], [-0.5, -0.5]], diamond: [[0, 0.5], [0.5, 0], [0, -0.5], [-0.5, 0]] }[shape] ?? [[-0.5, 0.5], [0.5, 0.5], [0.5, -0.5], [-0.5, -0.5]];
  pts.forEach(([px, py], i) => (i ? s.lineTo(px, py) : s.moveTo(px, py)));
  s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth: 0.1, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 2 });
}
void inlayPath;

/** Paint the dial's own details, in mm with y down, on a 2D context already scaled so 1 unit is 1 mm. */
function paintDial(g, list, ctx) {
  const figure = (p, it, ink) => {
    const art = figureArt(p), s = p.sizeMm / 2, flat = ['printed', 'enamel', 'cutout'].includes(p.technique), sunk = p.technique === 'engraved';
    g.save(); g.translate(it.x, it.y); g.rotate(rad(it.rot)); g.scale(s, s);
    const body = new Path2D(art.d), lines = art.s ? new Path2D(art.s) : null, w = Math.max(TECHNIQUES[p.technique].minLine, p.sizeMm * 0.028) / s;
    g.lineJoin = 'round'; g.lineCap = 'round';
    if (p.treatment === 'line') { g.strokeStyle = ink; g.lineWidth = w; g.stroke(body); if (lines) g.stroke(lines); }
    else {
      if (!flat) { g.save(); g.translate(0.035, 0.05); g.fillStyle = sunk ? 'rgba(255,255,255,.28)' : 'rgba(0,0,0,.45)'; g.fill(body, 'nonzero'); g.restore(); g.save(); g.translate(-0.02, -0.028); g.fillStyle = sunk ? 'rgba(0,0,0,.4)' : 'rgba(255,255,255,.55)'; g.fill(body, 'nonzero'); g.restore(); }
      g.fillStyle = ink; g.fill(body, 'nonzero');
      if (lines) { g.strokeStyle = mixHex(ink, lumaOf(ink) > 0.45 ? '#000000' : '#ffffff', 0.45); g.lineWidth = w; g.stroke(lines); }
    }
    g.restore();
  };
  const inkOf = (p) => figureInk(p, { applied: ctx.applied, ink: ctx.ink, ground: ctx.dialBase, under: '#0d0d10' });
  const under = list.filter((p) => p.kind === 'sector' || p.kind === 'stripe' || (p.kind === 'figure' && p.host === 'dial' && p.full));
  const over = list.filter((p) => !under.includes(p));
  for (const p of [...under, ...over]) {
    if (p.host === 'dial' && p.kind === 'sector') { g.fillStyle = p.colour; g.fill(new Path2D(sectorPath(p, Math.hypot(ctx.a, ctx.b) + 1)), 'evenodd'); }
    else if (p.host === 'dial' && p.kind === 'stripe') { const far = Math.hypot(ctx.a, ctx.b) + 2, w = p.sizeMm, gap = w * 1.6; g.save(); g.rotate(rad(p.angle)); g.fillStyle = p.colour; for (let i = 0; i < p.n; i++) g.fillRect((p.x ?? 0) + (i - (p.n - 1) / 2) * gap - w / 2, -far, w, 2 * far); g.restore(); }
    else if (p.kind === 'sector' && p.host === 'bezel') { g.globalAlpha = 0.94; g.fillStyle = p.colour; g.fill(new Path2D(sectorPath(p, ctx.bA, ctx.a + 0.32)), 'evenodd'); g.globalAlpha = 1; }
    else if (p.kind === 'figure') for (const it of p.items) figure(p, it, inkOf(p));
    else if (p.kind === 'text') { const it = p.items[0]; g.save(); g.translate(it.x, it.y); g.rotate(rad(it.rot)); g.fillStyle = p.colour || ctx.ink; g.font = `500 ${p.sizeMm / 0.7}px 'Hanken Grotesk', Futura, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(p.text, 0, 0); g.restore(); }
    else if (p.kind === 'custom') { const it = p.items[0]; g.save(); g.strokeStyle = '#f2c81e'; g.lineWidth = 0.22; g.setLineDash([0.6, 0.4]); g.beginPath(); g.arc(it.x, it.y, 1.5, 0, Math.PI * 2); g.stroke(); g.fillStyle = '#f2c81e'; g.font = "1.3px 'Hanken Grotesk', sans-serif"; g.textAlign = 'center'; g.fillText(`Custom: ${p.text}`.slice(0, 40), it.x, it.y + 3.2); g.restore(); }
  }
}

/**
 * Build every detail of the watch into `root`.
 * o: { d, x, root, bag, a, b, A, B, zDial, zCase, zBezel, zFlank, flankTall, lugTop(t), lug, zCrown, crownDeg, crownTip, metal, applied, ink, dialBase, texSize }.
 */
export function addDetails(o) {
  const { d, x, root, bag } = o, list = x.details ?? [];
  if (!list.length) return;
  const keep = (m) => { bag.push(m); return m; };
  // ----- painted on the dial -----
  const onDial = list.filter((p) => ['dial', 'markers'].includes(p.host) && ['sector', 'stripe', 'figure', 'text', 'custom'].includes(p.kind));
  if (onDial.length) {
    const R = Math.max(o.a, o.b), size = Math.min(o.texSize ?? 2048, 2048), cv = document.createElement('canvas');
    cv.width = cv.height = size;
    const g = cv.getContext('2d'), k = size / (2 * R);
    g.setTransform(k, 0, 0, k, size / 2, size / 2);
    // only inside the dial's own outline
    g.beginPath(); if (o.shaped) g.rect(-o.a, -o.b, 2 * o.a, 2 * o.b); else g.arc(0, 0, o.a - 0.05, 0, Math.PI * 2); g.clip();
    paintDial(g, onDial, o);
    const map = keep(new THREE.CanvasTexture(cv)); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
    const skin = new THREE.Mesh(keep(new THREE.PlaneGeometry(2 * R, 2 * R)), keep(new THREE.MeshPhysicalMaterial({ map, transparent: true, alphaTest: 0.02, roughness: 0.45, metalness: 0.1, clearcoat: 0.3, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })));
    skin.position.z = o.zDial + 0.028; skin.renderOrder = 2; skin.userData.detail = 'dial';
    root.add(skin);
  }
  // where the top of the bezel really is under a stone: one ray from above, through the glass, onto the first solid surface (a domed or stepped bezel is not at one nominal height)
  const topAt = (px, py, fallback) => {
    try {
      root.updateMatrixWorld(true);
      const local = new THREE.Vector3(px, py, o.zBezel + 30), ray = new THREE.Raycaster(root.localToWorld(local.clone()), root.localToWorld(new THREE.Vector3(px, py, o.zBezel - 30)).sub(root.localToWorld(local.clone())).normalize(), 0, 200);
      const hit = ray.intersectObjects(root.children, true).find((h) => !h.object.userData.detail && ![].concat(h.object.material).some((m) => m?.transparent || m?.transmission > 0));
      const z = hit ? root.worldToLocal(hit.point.clone()).z : NaN;
      return Number.isFinite(z) && Math.abs(z - fallback) < 3 ? z : fallback;
    } catch { return fallback; }
  };
  // ----- painted on the bezel (colour sections, figures) and labelled elements anywhere on the front: a clear skin level with the top of the bezel -----
  // ----- and what the back carries (a figure, a word, a labelled element): a clear skin just under the back, read from behind -----
  const skinOf = (items, R, z, back, tag) => {
    const size = Math.min(o.texSize ?? 2048, 2048), cv = document.createElement('canvas');
    cv.width = cv.height = size;
    const g = cv.getContext('2d'), k = size / (2 * R);
    g.setTransform(k, 0, 0, k, size / 2, size / 2);
    paintDial(g, items, { ...o, bA: Math.min(o.a + (x.bezelWidth ?? 0), o.A - 0.4), ink: back ? '#2a2a2e' : o.ink });
    const map = keep(new THREE.CanvasTexture(cv)); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
    const skin = new THREE.Mesh(keep(new THREE.PlaneGeometry(2 * R, 2 * R)), keep(new THREE.MeshPhysicalMaterial({ map, transparent: true, alphaTest: 0.02, roughness: 0.4, metalness: 0.15, clearcoat: 0.4, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })));
    skin.position.z = z; if (back) skin.rotation.y = Math.PI; skin.renderOrder = 3; skin.userData.detail = tag;
    root.add(skin);
  };
  const onTop = list.filter((p) => p.items?.length && ((p.host === 'bezel' && ['sector', 'figure', 'text'].includes(p.kind)) || (p.kind === 'custom' && !['dial', 'markers', 'back', 'rotor', 'movement'].includes(p.host))));
  if (onTop.length || list.some((p) => p.host === 'bezel' && p.kind === 'sector')) skinOf(list.filter((p) => onTop.includes(p) || (p.host === 'bezel' && p.kind === 'sector')), Math.max(o.A, o.B, ...onTop.flatMap((p) => p.items.map((it) => Math.hypot(it.x, it.y)))) + 3, Math.max(o.zBezel, ...[0.15, 0.5, 0.85].map((t) => { const r = (o.a + 0.32 + (Math.min(o.a + (x.bezelWidth ?? 0), o.A - 0.4) - o.a - 0.32) * t) * Math.SQRT1_2; return topAt(r, r, o.zBezel); })) + 0.04, false, 'top'); // just over the highest point of the bezel's own profile
  const onBack = list.filter((p) => ['back', 'rotor', 'movement'].includes(p.host) && ['figure', 'text', 'custom'].includes(p.kind) && p.items?.length);
  if (onBack.length && o.zBack != null) skinOf(onBack, Math.max(o.A, o.B), o.zBack - 0.06, true, 'back');
  // ----- set into the watch: one small body per stone or inlay -----
  const bezelZ = new Map();
  const dummy = new THREE.Object3D();
  for (const p of list) {
    if (!['stones', 'inlay'].includes(p.kind) || !p.items.length || p.host === 'strap') continue;
    const stone = p.kind === 'stones', info = stone ? (p.stone ?? stoneOf(p.material)) : inlayOf(p.material);
    const geo = keep(stone ? (info.opaque ? new THREE.SphereGeometry(0.5, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2).scale(1, 1, 0.6) : stoneGeometry(p.cut)) : inlayGeometry(p.shape));
    const byColour = new Map();
    for (const it of p.items) { if (!byColour.has(it.colour)) byColour.set(it.colour, []); byColour.get(it.colour).push(it); }
    for (const [colour, items] of byColour) {
      const mat = keep(stone && !info.opaque
        ? new THREE.MeshPhysicalMaterial({ color: colour, metalness: 0, roughness: 0.1, clearcoat: 0.6, clearcoatRoughness: 0.05, envMapIntensity: 1.3, flatShading: true, emissive: colour, emissiveIntensity: 0.42, ior: 2.4, reflectivity: 0.8 }) // a stone reads by its own colour first, its sparkle second
        : new THREE.MeshPhysicalMaterial({ color: colour, metalness: info.metal ? 1 : 0, roughness: info.metal ? 0.15 : 0.6 - (info.gloss ?? 0.4) * 0.7, clearcoat: info.metal ? 0 : 0.8, ...(info.pearl && { iridescence: 1, iridescenceIOR: 1.5 }) }));
      const inst = new THREE.InstancedMesh(geo, mat, items.length);
      items.forEach((it, i) => {
        const nx = Math.sin(rad(it.rot)), ny = Math.cos(rad(it.rot)); // outward on the ring, y up
        dummy.rotation.set(0, 0, 0); dummy.scale.set(it.w, it.w, it.w);
        if (p.host === 'flank') {
          // on the wall itself: the item faces outward and hangs from the top edge of the side
          dummy.position.set(it.x + nx * 0.6, -it.y + ny * 0.6, o.zFlank + (stone ? 0 : (o.flankTall - p.tall) / 2 - 0.1));
          dummy.up.set(0, 0, 1); dummy.lookAt(dummy.position.x + nx, dummy.position.y + ny, dummy.position.z);
          dummy.scale.set(it.w, stone ? it.w : p.tall, stone ? it.w : 1);
        } else if (p.host === 'bezel') {
          if (!bezelZ.has(p.index)) bezelZ.set(p.index, topAt(p.items[0].x, -p.items[0].y, o.zBezel));
          dummy.position.set(it.x, -it.y, bezelZ.get(p.index) + (stone ? it.w * 0.12 : -0.02));
          dummy.rotation.z = -rad(it.rot);
          dummy.scale.set(it.w, stone ? (p.cut === 'baguette' ? Math.max(it.h, it.w) : it.w) : it.h, stone ? it.w : 1);
          if (!stone && !['dot', 'stud', 'square', 'diamond'].includes(p.shape)) dummy.rotation.z += Math.PI; // teeth point to the dial
        } else if (p.host === 'lugs') {
          const t = Math.min(1, Math.max(0, (Math.abs(it.y) - o.B * 0.6) / Math.max(1, o.lug - o.B * 0.6)));
          dummy.position.set(it.x, -it.y, o.lugTop(t) + 0.02);
        } else if (p.host === 'crown') {
          dummy.position.set(o.crownTip[0], o.crownTip[1], o.zCrown);
          dummy.up.set(0, 0, 1); dummy.lookAt(o.crownTip[0] * 2, o.crownTip[1] * 2, o.zCrown);
        } else dummy.position.set(it.x, -it.y, o.zDial + 0.05); // dial and hour markers
        dummy.updateMatrix(); inst.setMatrixAt(i, dummy.matrix);
      });
      inst.instanceMatrix.needsUpdate = true; inst.castShadow = false; inst.receiveShadow = true; inst.userData.detail = p.index;
      root.add(inst);
    }
  }
}

/**
 * What the strap carries, built while the strap itself is built. `sweep(width, lift)` makes a band of that width
 * following the strap, `point(s, across, lift)` a point on it; `length` is the length of this half.
 */
export function strapDetails({ x, root, bag, sweep, point, length, base }) {
  const keep = (m) => { bag.push(m); return m; };
  for (const p of x.details ?? []) {
    if (p.host !== 'strap') continue;
    if (p.kind === 'stripe') {
      // n stripes as nested bands: the widest in the stripe's colour, the gap in the strap's own colour over it, and so on inward
      const w = p.sizeMm, gap = w * 0.7, paint = keep(new THREE.MeshPhysicalMaterial({ color: p.colour, roughness: 0.6, metalness: 0, side: THREE.DoubleSide })); paint.userData.detail = p.index; // the strap is merged by material later, so the tag rides on the material
      let k = 0;
      for (let width = p.n * w + (p.n - 1) * gap; width > 0.05; k++) { root.add(new THREE.Mesh(keep(sweep(width, 0.08 + k * 0.04)), k % 2 ? base : paint)); width -= k % 2 ? 2 * gap : 2 * w; if (p.n % 2 === 0 && width <= gap + 0.01 && k % 2 === 0) { root.add(new THREE.Mesh(keep(sweep(gap, 0.08 + (k + 1) * 0.04)), base)); break; } }
    } else if (p.kind === 'stones' || p.kind === 'inlay') {
      const half = p.items.filter((it) => it.y > 0), geo = keep(new THREE.SphereGeometry(0.5, 14, 10));
      half.forEach((it, i) => {
        const s = ((i + 0.5) / half.length) * Math.min(length - 6, 34) + 3, q = point(s, 0, 0.12);
        const m = new THREE.Mesh(geo, keep(new THREE.MeshPhysicalMaterial({ color: it.colour, roughness: p.kind === 'stones' ? 0.05 : 0.4, clearcoat: 1, envMapIntensity: 2 }))); m.material.userData.detail = p.index;
        m.position.copy(q); m.scale.setScalar(it.w); m.userData.detail = p.index; root.add(m);
      });
    }
  }
}
