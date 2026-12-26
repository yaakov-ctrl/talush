// Free design on the 3D watch (details.js holds the measures; this file only builds them).
// What lies in the dial (colour blocks, stripes, figures, words) is painted in millimetres on a clear skin just over
// the dial, under the hands; what is set into metal (stones, inlays) is real geometry, one small body per item,
// at the place the engine measured. Stripes on the strap follow the strap's own curve.
import * as THREE from '../vendor/three.module.js';
import { TECHNIQUES, figureArt } from './figures.js';
import { sectorPath, figureInk, inlayPath, stoneOf, inlayOf, readDetails } from './details.js';
import { mixHex, lumaOf } from './colours.js';
import { opticsOf, CUTS } from './gems.js';
import { gemGeometry, gemMaterial, gemFacetMaterial, gemLift, cutFor, settingGeometry, settingMaterial, settingMetal } from './gems3d.js'; // gems: faceted stones that light is followed through, in metal settings

const rad = (deg) => (deg * Math.PI) / 180;

// ---------- dial artwork (detail kind 'art'): any drawing or picture as a layer of the dial itself ----------
const pictures = new Map();
function pictureOf(url) {
  if (!pictures.has(url)) { const img = new Image(); img.src = url; pictures.set(url, img); if (pictures.size > 6) pictures.delete(pictures.keys().next().value); }
  return pictures.get(url);
}
const decoded = (img) => Boolean(img && img.complete && img.naturalWidth);
const artUrls = (design) => readDetails(design?.details).filter((m) => m.kind === 'art' && m.image).map((m) => m.image);
/** Resolves when every picture of this design's dial artwork is decoded (a still is made only then). */
export const artReady = (design) => Promise.all(artUrls(design).map((url) => { const img = pictureOf(url); return decoded(img) ? null : new Promise((done) => { img.addEventListener('load', done, { once: true }); img.addEventListener('error', done, { once: true }); }); }));
/** Call `then` once when a picture of the dial artwork that was not yet decoded becomes ready (the model is then built again with it). */
export function whenArt(design, then) { for (const url of artUrls(design)) { const img = pictureOf(url); if (!decoded(img)) img.addEventListener('load', then, { once: true }); } }
/** The dark line of a picture as a sheet of ink: white where the picture is dark, clear where it is light. Kept per picture. */
const lineSheets = new Map();
function lineSheet(img) {
  if (lineSheets.has(img)) return lineSheets.get(img);
  const side = Math.min(2048, Math.max(img.naturalWidth, img.naturalHeight)), k = side / Math.max(img.naturalWidth, img.naturalHeight);
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
  const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
  let sheet = c;
  try {
    const px = g.getImageData(0, 0, c.width, c.height), q = px.data;
    for (let i = 0; i < q.length; i += 4) { const l = (0.3 * q[i] + 0.59 * q[i + 1] + 0.11 * q[i + 2]) / 255; q[i] = q[i + 1] = q[i + 2] = 255; q[i + 3] = Math.max(0, Math.min(255, Math.round((1.22 - 1.3 * l) * 255))); }
    g.putImageData(px, 0, 0);
  } catch { sheet = null; } // a picture the page may not read is laid as it is
  lineSheets.set(img, sheet); if (lineSheets.size > 8) lineSheets.delete(lineSheets.keys().next().value);
  return sheet;
}
/** One layer of a line artwork, the size of its place: the ink in `fill`, moved as asked, with what it keeps clear cut out. `px` pixels per mm. */
function inkLayer(sheet, p, it, fill, px) {
  const c = document.createElement('canvas'); c.width = Math.max(2, Math.round(it.w * px)); c.height = Math.max(2, Math.round(it.h * px));
  const g = c.getContext('2d');
  g.setTransform(px, 0, 0, px, c.width / 2, c.height / 2); // mm, origin at the centre of the place
  g.save();
  const n = p.nudge; if (n) { g.translate(n.dx, n.dy); g.rotate(rad(n.turn)); g.scale(n.k, n.k); }
  const s = Math.max(it.w / sheet.width, it.h / sheet.height), w = sheet.width * s, h = sheet.height * s;
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  g.drawImage(sheet, -w / 2, -h / 2, w, h);
  g.restore();
  g.globalCompositeOperation = 'destination-out'; g.fillStyle = '#000';
  for (const q of p.keep ?? []) {
    g.beginPath();
    if (q.k === 'c') g.arc(q.x - it.x, q.y - it.y, q.r, 0, Math.PI * 2);
    else if (q.k === 'r') g.rect(q.x - it.x - q.w / 2, q.y - it.y - q.h / 2, q.w, q.h);
    else { g.rect(-it.x - 99, -it.y - 99, 198, 198); g.arc(-it.x, -it.y, q.r, 0, Math.PI * 2, true); }
    g.fill('evenodd');
  }
  if (fill) { g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = fill; g.fillRect(0, 0, c.width, c.height); }
  return c;
}
/**
 * Paint the dial artwork into the dial's own texture: over the base finish, under the printing, the markers and the hands.
 * `g` the colour sheet, `hx` the height sheet (or null) and `mx` the metal mask (or null), all scaled so 1 unit is 1 mm, y down.
 * Under a printed, lacquered or enamelled artwork the dial's pattern is covered (no guilloche shows through, the ink is not metal);
 * an engraved one is cut into the dial instead: its line is sunk in the height sheet (so the model's light catches the walls of
 * each cut) and darkened in the colour sheet (the shadow at the bottom of a cut); a relief is raised and left in the dial's own metal.
 */
export function paintArt(g, hx, mx, list, { a, b, shaped, dialBase }) {
  for (const p of list ?? []) {
    if (p.kind !== 'art' || p.ok === false || !p.items?.length) continue;
    const it = p.items[0], k = Math.max(it.w, it.h) / 2, engraved = p.technique === 'engraving' || p.technique === 'laser' || p.technique === 'relief';
    const img = p.image ? pictureOf(p.image) : null;
    if (p.image && !decoded(img)) continue;
    const body = p.image ? null : new Path2D(p.art);
    const tone = p.tone || mixHex(dialBase ?? '#888888', lumaOf(dialBase ?? '#888888') > 0.5 ? '#000000' : '#ffffff', 0.22);
    const lay = (ctx, paint) => {
      ctx.save();
      ctx.beginPath(); if (shaped) ctx.rect(-a, -b, 2 * a, 2 * b); else ctx.arc(0, 0, a, 0, Math.PI * 2); ctx.clip();
      ctx.translate(it.x, it.y); if (it.rot) ctx.rotate(rad(it.rot));
      ctx.beginPath(); if (p.round) ctx.arc(0, 0, it.w / 2, 0, Math.PI * 2); else ctx.rect(-it.w / 2, -it.h / 2, it.w, it.h); ctx.clip();
      paint(ctx);
      ctx.restore();
    };
    const sheet = img && (p.ink || p.keep?.length) ? lineSheet(img) : null;
    if (sheet && p.ink) {
      // a line artwork: pixels per mm of the sheet it is laid on, so the line is as fine as the dial texture can hold
      const pxOf = (ctx) => { const t = ctx.getTransform(); return Math.min(2048 / Math.max(it.w, it.h), Math.max(8, Math.hypot(t.a, t.b))); };
      const put = (ctx, fill, alpha, dx = 0, dy = 0) => { const layer = inkLayer(sheet, p, it, fill, pxOf(ctx)); lay(ctx, (c) => { c.globalAlpha = alpha; c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high'; c.drawImage(layer, -it.w / 2 + dx, -it.h / 2 + dy, it.w, it.h); }); };
      const ground = dialBase ?? '#888888', gl = lumaOf(ground), strength = p.opacity ?? 1, deep = Math.min(1, 0.55 + (p.depth ?? 0.08) * 2.2);
      if (p.ink === 'relief') {
        put(g, mixHex(ground, gl > 0.5 ? '#000000' : '#ffffff', 0.12), strength * 0.55);
        if (hx) put(hx, '#ffffff', deep); // stands proud of the dial
      } else {
        const lip = 0.02; // the lit lip of each cut, then the cut itself
        if (p.ink === 'dark') put(g, '#ffffff', (gl > 0.6 ? 0.5 : 0.22) * strength, lip, lip * 1.3);
        put(g, p.ink === 'light' ? p.tone || mixHex(ground, '#ffffff', 0.9) : p.tone || mixHex(ground, '#000000', 0.94), strength);
        if (hx) put(hx, engraved ? '#000000' : '#808080', engraved ? deep : Math.min(1, strength * 1.15)); // cut below the dial, or flat ink over its pattern
        // ink, lacquer and enamel are not metal; a dark engraved line is filled or oxidised, so it does not mirror the room either
        if (mx && (!engraved || p.ink === 'dark')) put(mx, '#000', engraved ? 0.85 * strength : Math.min(1, strength * 1.15));
      }
      continue;
    }
    const shape = (ctx, fill, alpha) => { ctx.globalAlpha = alpha; ctx.fillStyle = fill; if (img) ctx.fillRect(-it.w / 2, -it.h / 2, it.w, it.h); else { ctx.scale(k, k); ctx.fill(body, 'evenodd'); } };
    lay(g, (ctx) => {
      ctx.globalAlpha = p.opacity ?? 1;
      if (img) {
        // what it keeps clear is cut out of the place before the picture is laid
        if (p.keep?.length) { ctx.beginPath(); ctx.rect(-it.w / 2 - 1, -it.h / 2 - 1, it.w + 2, it.h + 2); for (const q of p.keep) { if (q.k === 'c') { ctx.moveTo(q.x - it.x + q.r, q.y - it.y); ctx.arc(q.x - it.x, q.y - it.y, q.r, 0, Math.PI * 2, true); } else if (q.k === 'r') ctx.rect(q.x - it.x + q.w / 2, q.y - it.y - q.h / 2, -q.w, q.h); } ctx.clip('evenodd'); for (const q of p.keep) if (q.k === 'ring') { ctx.beginPath(); ctx.arc(-it.x, -it.y, q.r, 0, Math.PI * 2); ctx.clip(); } }
        const n = p.nudge; if (n) { ctx.translate(n.dx, n.dy); ctx.rotate(rad(n.turn)); ctx.scale(n.k, n.k); }
        // cover the box, keeping the picture's own proportions; drawn at the sheet's full resolution
        const s = Math.max(it.w / img.naturalWidth, it.h / img.naturalHeight), w = img.naturalWidth * s, h = img.naturalHeight * s;
        ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, -w / 2, -h / 2, w, h);
      } else { ctx.fillStyle = tone; ctx.scale(k, k); ctx.fill(body, 'evenodd'); }
    });
    const cover = Math.min(1, (p.opacity ?? 1) * 1.15);
    if (hx) lay(hx, (ctx) => shape(ctx, engraved ? '#5c5c5c' : '#808080', engraved ? 1 : cover)); // flat ink over the pattern, or a cut below it
    if (mx && !engraved) lay(mx, (ctx) => shape(ctx, '#000', cover)); // ink, lacquer and enamel are not metal
  }
}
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
 * How each figure is made, as the light sees it: `h` takes its height (mid grey is the dial; lighter stands proud, darker is cut in),
 * `m` what it is made of (green: roughness, blue: metal). An applied figure is polished metal standing on the dial with a bevelled edge,
 * an engraved one is cut below it, enamel is flat and glassy, print is flat and matt. Same shapes as the colour sheet, in mm, y down.
 */
function paintRelief(h, m, list, mmToPx) {
  const SURFACE = { applied: [0.16, 1], engraved: [0.42, 0.55], enamel: [0.06, 0], printed: [0.6, 0], cutout: [0.3, 0.8] };
  const rgb = (rough, metal) => `rgb(0,${Math.round(rough * 255)},${Math.round(metal * 255)})`;
  for (const p of list) {
    if (p.kind !== 'figure' || !p.items?.length) { if (p.kind === 'text' || p.kind === 'sector' || p.kind === 'stripe') continue; continue; }
    const art = figureArt(p), s = p.sizeMm / 2, body = new Path2D(art.d), lines = art.s ? new Path2D(art.s) : null;
    const [rough, metal] = SURFACE[p.technique] ?? SURFACE.printed, w = Math.max(TECHNIQUES[p.technique].minLine, p.sizeMm * 0.028) / s;
    const raised = p.technique === 'applied', sunk = p.technique === 'engraved' || p.technique === 'cutout';
    for (const it of p.items) {
      for (const ctx of [h, m]) { ctx.save(); ctx.translate(it.x, it.y); ctx.rotate(rad(it.rot)); ctx.scale(s, s); ctx.lineJoin = 'round'; ctx.lineCap = 'round'; }
      m.fillStyle = m.strokeStyle = rgb(rough, metal);
      if (p.treatment === 'line') { m.lineWidth = w; m.stroke(body); if (lines) m.stroke(lines); h.strokeStyle = sunk ? '#3c3c3c' : raised ? '#d8d8d8' : '#808080'; h.lineWidth = w; if (raised || sunk) { h.stroke(body); if (lines) h.stroke(lines); } }
      else {
        m.fill(body, 'nonzero');
        if (raised || sunk) {
          // a soft shoulder first (the bevel), then the flat top or floor inside it
          const edge = Math.min(0.14, Math.max(0.05, p.sizeMm * 0.012)) * mmToPx;
          h.fillStyle = h.strokeStyle = raised ? '#e6e6e6' : '#363636';
          if ('filter' in h) h.filter = `blur(${edge.toFixed(2)}px)`;
          h.fill(body, 'nonzero');
          if ('filter' in h) h.filter = 'none';
          if (lines) { h.strokeStyle = raised ? '#9a9a9a' : '#242424'; h.lineWidth = w; h.stroke(lines); } // the drawn lines are cut into an applied figure, and deeper into an engraved one
        }
      }
      h.restore(); m.restore();
    }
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
    // sharp when the lens is right in: the sheet follows the model's own texture size (4096 for stills and close work), about 130 px to the millimetre
    const R = Math.max(o.a, o.b), size = Math.min(o.texSize ?? 2048, 4096);
    const sheetOf = (fill) => { const c = document.createElement('canvas'); c.width = c.height = size; const q = c.getContext('2d'), k = size / (2 * R); if (fill) { q.fillStyle = fill; q.fillRect(0, 0, size, size); } q.setTransform(k, 0, 0, k, size / 2, size / 2); q.beginPath(); if (o.shaped) q.rect(-o.a, -o.b, 2 * o.a, 2 * o.b); else q.arc(0, 0, o.a - 0.05, 0, Math.PI * 2); q.clip(); return [c, q]; };
    const [cv, g] = sheetOf(null); // only inside the dial's own outline
    paintDial(g, onDial, o);
    const map = keep(new THREE.CanvasTexture(cv)); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 16;
    const made = { map, transparent: true, alphaTest: 0.02, roughness: 0.45, metalness: 0.1, clearcoat: 0.3, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 };
    if (onDial.some((p) => p.kind === 'figure')) {
      // each figure as it is made: applied stands proud in polished metal with a bevel, engraved is cut in, enamel is flat glass, print is flat ink
      const [hc, h] = sheetOf('#808080'), [mc, m] = sheetOf('rgb(0,115,25)');
      paintRelief(h, m, onDial, size / (2 * R));
      const bump = keep(new THREE.CanvasTexture(hc)), pbr = keep(new THREE.CanvasTexture(mc));
      bump.anisotropy = pbr.anisotropy = 8;
      Object.assign(made, { bumpMap: bump, bumpScale: 2.2, roughnessMap: pbr, metalnessMap: pbr, roughness: 1, metalness: 1, clearcoat: onDial.some((p) => p.kind === 'figure' && p.technique === 'enamel') ? 0.9 : 0.25, clearcoatRoughness: 0.06, envMapIntensity: 1.15 });
    }
    const skin = new THREE.Mesh(keep(new THREE.PlaneGeometry(2 * R, 2 * R)), keep(new THREE.MeshPhysicalMaterial(made)));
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
    // gems.js: a stone is its real cut, facet by facet; an opaque one is a cabochon. Each sits in a setting of the case's metal.
    const optics0 = stone ? opticsOf(p.material) : null, gemCut = stone ? cutFor(p.cut, optics0) : '', setting = stone ? (optics0.opaque && p.setting === 'claw' ? 'bezel' : p.setting) : '', lift = stone ? gemLift(setting) : 0, aspect = stone ? CUTS[gemCut].aspect : 1;
    const holds = stone && p.host !== 'crown' ? settingGeometry(gemCut, setting) : null, holdMat = holds ? keep(settingMaterial(settingMetal(d))) : null;
    const geo = stone ? gemGeometry(gemCut) : keep(inlayGeometry(p.shape));
    const byColour = new Map();
    for (const it of p.items) { if (!byColour.has(it.colour)) byColour.set(it.colour, []); byColour.get(it.colour).push(it); }
    for (const [colour, items] of byColour) {
      const mat = keep(stone
        ? gemMaterial(gemCut, colour, opticsOf(items[0].stone ?? p.material, colour), settingMetal(d))
        : new THREE.MeshPhysicalMaterial({ color: colour, metalness: info.metal ? 1 : 0, roughness: info.metal ? 0.15 : 0.6 - (info.gloss ?? 0.4) * 0.7, clearcoat: info.metal ? 0 : 0.8, ...(info.pearl && { iridescence: 1, iridescenceIOR: 1.5 }) }));
      const inst = new THREE.InstancedMesh(geo, mat, items.length);
      items.forEach((it, i) => {
        const nx = Math.sin(rad(it.rot)), ny = Math.cos(rad(it.rot)); // outward on the ring, y up
        dummy.rotation.set(0, 0, 0); dummy.scale.set(it.w, it.w, it.w);
        if (p.host === 'flank') {
          // on the wall itself: the item faces outward and hangs from the top edge of the side
          dummy.position.set(it.x + nx * (0.6 + lift * it.w), -it.y + ny * (0.6 + lift * it.w), o.zFlank + (stone ? 0 : (o.flankTall - p.tall) / 2 - 0.1));
          dummy.up.set(0, 0, 1); dummy.lookAt(dummy.position.x + nx, dummy.position.y + ny, dummy.position.z);
          dummy.scale.set(it.w, stone ? it.w : p.tall, stone ? it.w : 1);
        } else if (p.host === 'bezel') {
          if (!bezelZ.has(p.index)) bezelZ.set(p.index, topAt(p.items[0].x, -p.items[0].y, o.zBezel));
          dummy.position.set(it.x, -it.y, bezelZ.get(p.index) + (stone ? it.w * lift : -0.02));
          dummy.rotation.z = -rad(it.rot);
          dummy.scale.set(it.w, stone ? (p.cut === 'baguette' ? Math.max(it.h, it.w) / aspect : it.w) : it.h, stone ? it.w : 1);
          if (!stone && !['dot', 'stud', 'square', 'diamond'].includes(p.shape)) dummy.rotation.z += Math.PI; // teeth point to the dial
        } else if (p.host === 'lugs') {
          const t = Math.min(1, Math.max(0, (Math.abs(it.y) - o.B * 0.6) / Math.max(1, o.lug - o.B * 0.6)));
          dummy.position.set(it.x, -it.y, o.lugTop(t) + 0.02 + lift * it.w);
        } else if (p.host === 'crown') {
          dummy.position.set(o.crownTip[0], o.crownTip[1], o.zCrown);
          dummy.up.set(0, 0, 1); dummy.lookAt(o.crownTip[0] * 2, o.crownTip[1] * 2, o.zCrown);
        } else {
          // dial and hour markers. gems.js: a long stone has the face of a round one of its size and points where the engine turned it
          const w = stone && aspect > 1.2 ? it.w / Math.sqrt(aspect) : it.w;
          dummy.position.set(it.x, -it.y, o.zDial + 0.03 + (stone ? lift * w : 0.02)); if (stone) { dummy.scale.set(w, w, w); dummy.rotation.z = aspect > 1.2 ? -rad(it.rot) : (it.i * 0.61) % (Math.PI / 4); } // a round stone is turned a little from its neighbour, so no two flash alike
        }
        dummy.updateMatrix(); inst.setMatrixAt(i, dummy.matrix);
      });
      inst.instanceMatrix.needsUpdate = true; inst.castShadow = stone; inst.receiveShadow = true; inst.userData.detail = p.index;
      root.add(inst);
      if (holds) { const set = new THREE.InstancedMesh(holds, holdMat, items.length); set.instanceMatrix.copy(inst.instanceMatrix); set.instanceMatrix.needsUpdate = true; set.castShadow = true; set.receiveShadow = true; set.userData.settingOf = p.index; root.add(set); } // the setting is part of the same detail, counted once with its stones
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
      // gems.js: a stone on the strap is its real cut in a rub-over collar riveted through the leather, turned to lie on the strap wherever it bends
      const stone = p.kind === 'stones', half = p.items.filter((it) => it.y > 0), optics = stone ? opticsOf(p.material) : null, cut = stone ? cutFor(p.cut, optics) : '';
      const geo = stone ? gemGeometry(cut) : keep(new THREE.SphereGeometry(0.5, 14, 10)), collar = stone ? settingGeometry(cut, 'bezel') : null, metal = collar ? keep(settingMaterial('#d9b25a')) : null;
      const mats = new Map(), matOf = (colour, name) => { if (!mats.has(colour)) { const m = keep(stone ? gemFacetMaterial(colour, opticsOf(name ?? p.material, colour)) : new THREE.MeshPhysicalMaterial({ color: colour, roughness: 0.4, clearcoat: 1, envMapIntensity: 2 })); m.userData.detail = p.index; mats.set(colour, m); } return mats.get(colour); };
      half.forEach((it, i) => {
        const s = ((i + 0.5) / half.length) * Math.min(length - 6, 34) + 3, q = point(s, 0, stone ? 0.3 * it.w : 0.12);
        const m = new THREE.Mesh(geo, matOf(it.colour, it.stone));
        m.position.copy(q); m.scale.setScalar(it.w); m.userData.detail = p.index;
        if (stone) {
          const along = point(s + 0.4, 0, 0.3 * it.w).sub(q), across = point(s, 0.4, 0.3 * it.w).sub(q), up = new THREE.Vector3().crossVectors(across, along).normalize();
          if (up.lengthSq() > 0.5) { if (up.dot(point(s, 0, 0.3 * it.w + 0.5).sub(q)) < 0) up.negate(); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), up); }
          const ring = new THREE.Mesh(collar, metal); ring.position.copy(m.position); ring.quaternion.copy(m.quaternion); ring.scale.copy(m.scale); root.add(ring);
        }
        root.add(m);
      });
    }
  }
}
