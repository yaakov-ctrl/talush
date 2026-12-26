// Real-time 3D renderer. Every part is built procedurally from the design, 1 unit = 1 mm, so
// proportions are those of engine.derive(). No external assets and no eval (CSP: script-src 'self').
//
// Axes: dial faces +Z, 12 o'clock is +Y, the crown is normally at +X, z = 0 is the dial surface.
//
//   support() -> boolean
//   mountWatch(container, design, { interactive, autoRotate, view, shadow }) ->
//     { update(design), setView('front'|'angle'|'side'|'back'), snapshot() -> dataURL, dispose(), ready }
//   renderStill(design, { width, height, view, background }) -> Promise<dataURL>
import * as THREE from '../vendor/three.module.js';
import { derive, normalize } from './engine.js';
import { movementTurn } from './consequences.js'; // knock-on effects: how far the movement is turned for the crown
import { markerMakeOf, dateHour, isElectric } from './catalog.js';
import { hourLayout, dialObstacles, numeralPaint } from './hourmarks.js'; // hour numerals: the same layout the drawing uses
import { traceOutline } from './outline.js';
import { SCALES, handAngle, subdialColours, handPoints } from './subdialart.js'; // small dials: the same scales, colours and hand positions as the drawing
import { claspOf, buckleOf, buckleWidthOf, strapHolesOf, strapTailOf } from './catalog.js';
import { renderTop } from './render.js';
import { addPersonal, whenLogo, markAim } from './personal3d.js';
import { addDetails, paintArt, artReady, whenArt, strapDetails, detailHours } from './details3d.js'; // free design: placed details, built
import { drawnView, openTones, textOf } from './details.js'; // free design: any colour on any part
import { inlineUserText } from './personalart.js';
import { lightStudio, TONE, LAMPS, PHOTO_VIEWS, finishStill, GLOW as STUDIO_GLOW } from './studio3d.js'; // studio light: the hooks are marked "studio light" below
import { buildStrapClosure, buildBandClosure } from './clasps3d.js'; // buckles and clasps as they are made
import { crystalGlass, crystalEdge } from './crystal3d.js'; // the glass: coatings and the edge of each shape
import { strapSurface, dialSurface, dialGround, mixColour } from './colour3d.js'; // strap and dial colours as on the Front
import { buildBackMovement } from './movement3d.js'; // the movement behind a glass back, per calibre (movementspec.js is shared with the flat Back drawing)

const { Vector2, Vector3, Color } = THREE;
const TAU = Math.PI * 2;
const rad = (deg) => (deg * Math.PI) / 180;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);
const noise = (seed) => () => (seed = (seed * 48271) % 2147483647) / 2147483647;
/** Point at radius r, clock angle deg (0 = 12 o'clock, clockwise). */
const clock = (r, deg) => [r * Math.sin(rad(deg)), r * Math.cos(rad(deg))];
const lumaOf = (hex) => { const n = parseInt(hex.slice(1), 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; };
const mixHex = (a, b, t) => `#${new Color(a).lerp(new Color(b), clamp(t, 0, 1)).getHexString()}`;
const SANS = '"Hanken Grotesk", Futura, "Century Gothic", sans-serif';
const SERIF = 'Newsreader, Garamond, "Times New Roman", serif';

let supported = null;
export function support() {
  if (supported === null) {
    try {
      const gl = document.createElement('canvas').getContext('webgl2');
      supported = Boolean(gl);
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
    } catch { supported = false; }
  }
  return supported;
}

/* ───────────────────────── canvas textures ───────────────────────── */

const canvas = (w, h = w) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const cache = new Map();
const cached = (key, make) => { if (!cache.has(key)) cache.set(key, make()); return cache.get(key); };
/** Geometry kept for the life of the page: builds must not dispose of it. */
const kept = (geometry) => { geometry.userData.shared = true; return geometry; };

/** Tangent-space normal map from a grey height canvas (wrapping at the edges). */
function normalsFrom(src, strength) {
  const { width: w, height: h } = src;
  const data = src.getContext('2d').getImageData(0, 0, w, h).data;
  const out = canvas(w, h), ctx = out.getContext('2d'), img = ctx.createImageData(w, h);
  const at = (x, y) => data[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (at(x - 1, y) - at(x + 1, y)) * strength, dy = (at(x, y + 1) - at(x, y - 1)) * strength;
      const l = Math.hypot(dx, dy, 1), i = (y * w + x) * 4;
      img.data[i] = ((dx / l) * 0.5 + 0.5) * 255;
      img.data[i + 1] = ((dy / l) * 0.5 + 0.5) * 255;
      img.data[i + 2] = ((1 / l) * 0.5 + 0.5) * 255;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return out;
}

function texture(bag, source, { repeat, srgb = false, wrap = true } = {}) {
  const t = new THREE.CanvasTexture(source);
  if (wrap) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (repeat) t.repeat.set(...[].concat(repeat, repeat).slice(0, 2));
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 16;
  bag.push(t);
  return t;
}

/** Fine parallel streaks, for brushed metal. */
const brushCanvas = (dir) => cached(`brush-${dir}`, () => {
  const c = canvas(512), x = c.getContext('2d'), r = noise(77);
  x.fillStyle = '#c4c4c4'; x.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 2600; i++) {
    const v = Math.floor(110 + r() * 145), p = r() * 512, q = r() * 512, len = 60 + r() * 300;
    x.fillStyle = `rgba(${v},${v},${v},.55)`;
    for (const o of [0, -512]) if (dir === 'h') x.fillRect(q + o, p, len, 0.6 + r() * 1.2); else x.fillRect(p, q + o, 0.6 + r() * 1.2, len);
  }
  return c;
});
const speckCanvas = () => cached('speck', () => {
  const c = canvas(256), x = c.getContext('2d'), img = x.createImageData(256, 256), r = noise(1234);
  for (let i = 0; i < img.data.length; i += 4) { const v = 90 + r() * 165; img.data.set([v, v, v, 255], i); }
  x.putImageData(img, 0, 0);
  return c;
});
const speckNormal = () => cached('speck-n', () => normalsFrom(speckCanvas(), 0.9));

/** Draws `paint` at every wrapped position that can touch the tile, so it has no seams. */
const wrapped = (x, size, px, py, reach, paint) => {
  for (const dx of [-size, 0, size]) for (const dy of [-size, 0, size]) {
    if (px + dx < -reach || px + dx > size + reach || py + dy < -reach || py + dy > size + reach) continue;
    x.save(); x.translate(px + dx, py + dy); paint(); x.restore();
  }
};

function pebbleHeight(cells = 17, seed = 5) {
  const S = 512, c = canvas(S), x = c.getContext('2d'), r = noise(seed);
  x.fillStyle = '#303030'; x.fillRect(0, 0, S, S);
  const cell = S / cells;
  for (let i = 0; i < cells; i++) {
    for (let j = 0; j < cells; j++) {
      const px = (i + 0.2 + r() * 0.6) * cell, py = (j + 0.2 + r() * 0.6) * cell, rr = cell * (0.55 + r() * 0.25), turn = r() * TAU, sq = 0.65 + r() * 0.35;
      wrapped(x, S, px, py, cell, () => {
        x.rotate(turn); x.scale(1, sq);
        const g = x.createRadialGradient(0, 0, 0, 0, 0, rr);
        g.addColorStop(0, 'rgba(235,235,235,.95)'); g.addColorStop(0.65, 'rgba(180,180,180,.8)'); g.addColorStop(1, 'rgba(60,60,60,0)');
        x.fillStyle = g; x.beginPath(); x.arc(0, 0, rr, 0, TAU); x.fill();
      });
    }
  }
  for (let i = 0; i < 1500; i++) { x.fillStyle = 'rgba(20,20,20,.5)'; x.beginPath(); x.arc(r() * S, r() * S, 0.6 + r() * 1.4, 0, TAU); x.fill(); }
  return c;
}
/**
 * Reptile hide as a field of scales: each scale is a cell round a seed, measured with a squarish
 * metric so big belly scales come out as rounded rectangles and small flank scales as pebbles.
 * Returns height, colour and roughness; u runs across the strap, v along it (seamless).
 */
function hideMaps(kind, fine = false) {
  return cached(`hide-${kind}-${fine}`, () => {
    const K = fine ? 2 : 1, W = 384 * K, H = 1152 * K, r = noise(kind === 'alligator' ? 41 : 67);
    const seeds = [];
    // columns across the strap as [share of width, scale height in px, squareness]
    const columns = kind === 'alligator'
      ? [[0.075, 30, 0], [0.09, 40, 0.3], [0.115, 58, 0.7], [0.225, 108, 0.8], [0.215, 92, 0.84], [0.115, 60, 0.7], [0.09, 42, 0.3], [0.075, 30, 0]].map(([w, h, q]) => [w, h * K, q])
      : Array.from({ length: 13 }, (_, i) => [1 / 13, (26 + (i % 2) * 3) * K, 0.15]);
    let x0 = 0;
    for (const [share, mean, square] of columns) {
      const w = share * W, rows = Math.max(1, Math.round(H / mean)), hs = Array.from({ length: rows }, () => 0.55 + r() * 0.9) /* studio light: scales of uneven length, as on a real hide */, total = hs.reduce((a, b) => a + b, 0);
      let y = r() * mean;
      for (const part of hs) {
        const h = (part / total) * H, j = (1 - square) * 0.3 + 0.13;
        seeds.push({ x: x0 + w / 2 + (r() - 0.5) * w * j, y: y + h / 2 + (r() - 0.5) * h * j, ax: w / 2, ay: h / 2, p: square, tone: r() });
        y += h;
      }
      x0 += w;
    }
    for (const sd of [...seeds]) for (const dy of [-H, H]) seeds.push({ ...sd, y: sd.y + dy });
    // seeds by band of rows, so each pixel meets only its neighbours
    const BAND = 64 * K, bands = Array.from({ length: Math.ceil(H / BAND) }, () => []);
    for (const sd of seeds) for (let b = Math.floor((sd.y - sd.ay * 2.4) / BAND); b <= Math.floor((sd.y + sd.ay * 2.4) / BAND); b++) if (b >= 0 && b < bands.length) bands[b].push(sd);
    const make = () => { const c = canvas(W, H), g = c.getContext('2d'); return [c, g, g.createImageData(W, H)]; };
    const [height, hx, hi] = make(), [tint, tx, ti] = make(), [rough, rx, ri] = make();
    const grain = new Float32Array(W * H);
    for (let i = 0; i < grain.length; i++) grain[i] = r();
    for (let y = 0; y < H; y++) {
      const near = bands[Math.floor(y / BAND)];
      for (let px = 0; px < W; px++) {
        let d1 = 1e9, d2 = 1e9, best = null;
        for (const sd of near) {
          const dx = Math.abs(px - sd.x) / sd.ax, dy = Math.abs(y - sd.y) / sd.ay;
          // between a circle and a square, by how rectangular this kind of scale is
          const round = dx * dx + dy * dy, sq = Math.sqrt(dx * dx * dx * dx + dy * dy * dy * dy);
          const d = Math.sqrt(lerp(round, sq, sd.p));
          if (d < d1) { d2 = d1; d1 = d; best = sd; } else if (d < d2) d2 = d;
        }
        const gap = d2 - d1, i = (y * W + px) * 4;
        // a domed crown falling into a soft crease, with a wrinkle or two across the big scales
        const crown = smooth(clamp(gap / 0.24, 0, 1)) ** 0.75; // (a fine crease: the scales lie close)
        const dome = 1 - 0.3 * Math.min(1, d1 * d1);
        const fold = best.p > 0.6 ? 0.05 * Math.sin((y - best.y) / best.ay * 5.2 + best.tone * 9) * Math.exp(-(((px - best.x) / best.ax) ** 2) * 2) : 0;
        const pore = (grain[y * W + px] - 0.5) * 0.07 + (grain[(y >> 1) * W + (px >> 1)] - 0.5) * 0.06 + (fine ? (grain[(y >> 2) * W + (px >> 2)] - 0.5) * 0.05 : 0);
        const v = clamp(0.1 + 0.8 * crown * dome + (fold + pore) * crown, 0, 1);
        hi.data[i] = hi.data[i + 1] = hi.data[i + 2] = v * 255; hi.data[i + 3] = 255;
        // dye pools dark in the creases; the crowns are burnished a shade lighter, each scale its own
        const c = lerp(0.5, 0.88 + best.tone * 0.12 + (dome - 0.85) * 0.5, crown) * 255;
        ti.data[i] = ti.data[i + 1] = ti.data[i + 2] = clamp(c, 0, 255); ti.data[i + 3] = 255;
        const q = lerp(0.8, 0.4 + pore * 1.2, crown) * 255;
        ri.data[i] = ri.data[i + 1] = ri.data[i + 2] = q; ri.data[i + 3] = 255;
      }
    }
    hx.putImageData(hi, 0, 0); tx.putImageData(ti, 0, 0); rx.putImageData(ri, 0, 0);
    return { height, tint, rough };
  });
}
function ostrichHeight() {
  const S = 512, c = canvas(S), x = c.getContext('2d'), r = noise(71);
  x.drawImage(pebbleHeight(30, 12), 0, 0); x.fillStyle = 'rgba(70,70,70,.65)'; x.fillRect(0, 0, S, S);
  for (let i = 0; i < 46; i++) {
    const px = r() * S, py = r() * S, rr = 11 + r() * 9;
    wrapped(x, S, px, py, rr * 2, () => {
      const g = x.createRadialGradient(0, 0, 0, 0, 0, rr * 1.7);
      g.addColorStop(0, '#fff'); g.addColorStop(0.5, '#c8c8c8'); g.addColorStop(0.68, '#222'); g.addColorStop(1, 'rgba(90,90,90,0)');
      x.fillStyle = g; x.beginPath(); x.arc(0, 0, rr * 1.7, 0, TAU); x.fill();
      x.fillStyle = '#333'; x.beginPath(); x.arc(0, 0, rr * 0.16, 0, TAU); x.fill();
    });
  }
  return c;
}
function weaveHeight() {
  const S = 256, c = canvas(S), x = c.getContext('2d'), n = 16, s = S / n;
  x.fillStyle = '#222'; x.fillRect(0, 0, S, S);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const across = (i + j) % 2 === 0;
    const g = across ? x.createLinearGradient(0, j * s, 0, (j + 1) * s) : x.createLinearGradient(i * s, 0, (i + 1) * s, 0);
    g.addColorStop(0, '#333'); g.addColorStop(0.5, across ? '#eee' : '#c8c8c8'); g.addColorStop(1, '#333');
    x.fillStyle = g; x.fillRect(i * s + (across ? 0 : 1), j * s + (across ? 1 : 0), s - (across ? 0 : 2), s - (across ? 2 : 0));
  }
  return c;
}
/** Milanese mesh: rows of flattened wire coils, each row leaning against the next. */
function meshHeight() {
  const S = 256, c = canvas(S), x = c.getContext('2d');
  x.fillStyle = '#080808'; x.fillRect(0, 0, S, S);
  const tool = reliefTool(x, S, S, true, true), n = 8, w = S / n;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const lean = j % 2 ? 1 : -1, cx = (i + 0.5 + (j % 2) * 0.5) * w, cy = (j + 0.5) * w, loop = [];
    for (let k = 0; k <= 8; k++) { const t = k / 8 - 0.5; loop.push([cx + lean * t * w * 0.62, cy + t * w * 1.25, w * (0.2 + 0.08 * Math.cos(t * Math.PI))]); }
    tool.tube(loop, 'dome');
  }
  return c;
}
const stripesCanvas = () => cached('geneva', () => {
  const S = 512, c = canvas(S), x = c.getContext('2d');
  const n = 4, w = S / n;
  for (let i = 0; i < n; i++) {
    const g = x.createLinearGradient(i * w, 0, (i + 1) * w, 0);
    g.addColorStop(0, '#777'); g.addColorStop(0.18, '#d8d8d8'); g.addColorStop(0.5, '#fff'); g.addColorStop(0.82, '#b4b4b4'); g.addColorStop(1, '#666');
    x.fillStyle = g; x.fillRect(i * w, 0, w, S);
  }
  const r = noise(9);
  for (let i = 0; i < 1400; i++) { x.fillStyle = `rgba(${r() > 0.5 ? '255,255,255' : '0,0,0'},.12)`; x.fillRect(r() * S, r() * S, 40 + r() * 100, 1); }
  return c;
});
const perlageCanvas = () => cached('perlage', () => {
  const S = 512, c = canvas(S), x = c.getContext('2d'), r = noise(3);
  x.fillStyle = '#aaa'; x.fillRect(0, 0, S, S);
  const n = 10, s = S / n;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    wrapped(x, S, i * s + (j % 2) * s * 0.5, j * s, s, () => {
      x.fillStyle = '#b4b4b4'; x.beginPath(); x.arc(0, 0, s * 0.68, 0, TAU); x.fill();
      for (let k = 0; k < 34; k++) {
        const a = r() * TAU, v = r() > 0.5 ? 255 : 70;
        x.strokeStyle = `rgba(${v},${v},${v},.4)`; x.lineWidth = 1; x.beginPath(); x.arc(0, 0, r() * s * 0.66, a, a + 0.5 + r()); x.stroke();
      }
    });
  }
  return c;
});

/* ───────────────────────── relief engraving ───────────────────────── */

const GROUND = 58;
/**
 * A chaser's tools for a grey height canvas. Raised work is laid with `lighten`, so overlapping
 * strokes merge into one modelled surface instead of piling up; cuts are struck into it afterwards.
 */
function reliefTool(x, W, H, wrapX, wrapY) {
  const sprite = (stops) => {
    const c = canvas(64), g = c.getContext('2d'), grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    for (const [at, v] of stops) grad.addColorStop(at, `rgb(${v},${v},${v})`);
    g.fillStyle = grad; g.beginPath(); g.arc(32, 32, 32, 0, TAU); g.fill();
    return c;
  };
  const sprites = cached('relief-sprites', () => ({
    dome: sprite([[0, 250], [0.45, 236], [0.75, 196], [0.92, 128], [1, GROUND]]),
    flat: sprite([[0, 226], [0.6, 214], [0.78, 172], [0.92, 112], [1, GROUND]]),
    low: sprite([[0, 178], [0.6, 168], [0.82, 132], [1, GROUND]]),
  }));
  const each = (px, py, reach, paint) => {
    for (const dx of wrapX ? [-W, 0, W] : [0]) for (const dy of wrapY ? [-H, 0, H] : [0]) {
      if (px + dx < -reach || px + dx > W + reach || py + dy < -reach || py + dy > H + reach) continue;
      paint(px + dx, py + dy);
    }
  };
  const tool = {
    /** Raised stroke through [x, y, radius] stations. */
    tube(pts, profile = 'flat') {
      const img = sprites[profile];
      x.globalCompositeOperation = 'lighten';
      for (let i = 0; i < pts.length - 1; i++) {
        const [x0, y0, r0] = pts[i], [x1, y1, r1] = pts[i + 1];
        const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / Math.max(0.7, Math.min(r0, r1) * 0.16)));
        for (let k = 0; k < n; k++) {
          const t = k / n, r = lerp(r0, r1, t);
          if (r > 0.4) each(lerp(x0, x1, t), lerp(y0, y1, t), r, (u, v) => x.drawImage(img, u - r, v - r, r * 2, r * 2));
        }
      }
      x.globalCompositeOperation = 'source-over';
    },
    /** A graver's cut: a dark V with the bright burr it throws up on one side. */
    cut(pts, w, burr = 1) {
      x.lineCap = 'round'; x.lineJoin = 'round';
      each(pts[0][0], pts[0][1], Math.max(W, H), (u, v) => {
        const path = (ox, oy) => { x.beginPath(); pts.forEach(([px, py], i) => (i ? x.lineTo(px - pts[0][0] + u + ox, py - pts[0][1] + v + oy) : x.moveTo(u + ox, v + oy))); };
        x.strokeStyle = 'rgba(30,30,30,.5)'; x.lineWidth = w * 1.8; path(0, 0); x.stroke();
        x.strokeStyle = '#141414'; x.lineWidth = w; path(0, 0); x.stroke();
        if (burr) { x.strokeStyle = `rgba(255,255,255,${0.75 * burr})`; x.lineWidth = w * 0.55; path(w * 0.75, w * 0.75); x.stroke(); }
      });
    },
    /** A leaf: a swelling blade on a curved midrib, veined and nicked along its back. */
    leaf(px, py, dir, len, wide, curl = 0.5, profile = 'flat') {
      const mid = [], blade = [];
      for (let i = 0; i <= 14; i++) {
        const t = i / 14, a = dir + curl * t * t * 1.4;
        const q = i ? mid[i - 1] : [px, py];
        mid.push(i ? [q[0] + Math.cos(a) * len / 14, q[1] + Math.sin(a) * len / 14] : [px, py]);
        blade.push([...mid[i], wide * (0.25 + 0.75 * Math.sin(Math.PI * Math.min(1, t * 1.08)) ** 0.75) * (1 - 0.55 * t)]);
      }
      tool.tube(blade, profile);
      tool.cut(mid.slice(1, 11), Math.max(1.1, wide * 0.14), 0.8);
      for (const k of [4, 7, 10]) {
        const [ax, ay] = mid[k], a = dir + curl * (k / 14) ** 2 * 1.4 - Math.sign(curl || 1) * 1.05;
        tool.cut([[ax, ay], [ax + Math.cos(a) * wide * 0.62, ay + Math.sin(a) * wide * 0.62]], Math.max(0.9, wide * 0.09), 0.6);
      }
      return mid;
    },
    /** A volute: a stem that winds in on itself, throwing leaves from its back, closed by a bead. */
    volute(cx, cy, R, from, spin, fat, r, { turns = 1.5, leaves = 3, profile = 'flat' } = {}) {
      const stem = [], line = [];
      const N = 80;
      for (let i = 0; i <= N; i++) {
        const t = i / N, a = from + spin * t * turns * TAU, rr = R * (1 - 0.82 * t ** 0.85);
        stem.push([cx + rr * Math.cos(a), cy + rr * Math.sin(a), fat * (1 - 0.6 * t)]);
        if (i > 4 && t < 0.93) line.push([stem[i][0], stem[i][1]]);
      }
      for (let k = 0; k < leaves; k++) {
        const t = 0.1 + (k / leaves) * 0.52 + r() * 0.03, i = Math.round(t * N), a = from + spin * t * turns * TAU;
        const rr = R * (1 - 0.82 * t ** 0.85);
        tool.leaf(cx + (rr + fat * 0.3) * Math.cos(a), cy + (rr + fat * 0.3) * Math.sin(a), a + spin * (Math.PI / 2 - 0.8), R * (0.72 - 0.4 * t), fat * (1.55 - 0.6 * t), spin * 1.0, profile);
        void i;
      }
      tool.tube(stem, profile);
      tool.cut(line, Math.max(1.2, fat * 0.16), 0.9);
      const last = stem.at(-1);
      tool.tube([[last[0], last[1], fat * 0.72], [last[0] + 0.01, last[1], fat * 0.72]], 'dome');
    },
    /** The matted ground between the raised work: punched all over, darker than any metal above it. */
    ground(r, density = 0.11) {
      x.fillStyle = `rgb(${GROUND},${GROUND},${GROUND})`; x.fillRect(0, 0, W, H);
      for (let i = 0; i < W * H * density; i++) {
        const v = 26 + Math.floor(r() * 78), px = r() * W, py = r() * H, rr = 0.9 + r() * 1.3;
        x.fillStyle = `rgba(${v},${v},${v},.8)`; x.beginPath(); x.arc(px, py, rr, 0, TAU); x.fill();
      }
    },
    /** A flat pyramid-cut facet: a polygon whose height falls from its apex to its far edge. */
    facet(poly, apex, far, top = 236, bottom = 84) {
      const g = x.createLinearGradient(...apex, ...far);
      g.addColorStop(0, `rgb(${top},${top},${top})`); g.addColorStop(1, `rgb(${bottom},${bottom},${bottom})`);
      x.fillStyle = g; x.beginPath(); poly.forEach(([px, py], i) => (i ? x.lineTo(px, py) : x.moveTo(px, py))); x.closePath(); x.fill();
    },
    rails(inset, w) {
      // the polished margins of a band and the bright-cut line that fences the pattern in
      x.fillStyle = 'rgb(214,214,214)'; x.fillRect(0, 0, W, inset); x.fillRect(0, H - inset, W, inset);
      for (const y of [inset, H - inset]) { x.fillStyle = '#161616'; x.fillRect(0, y - w / 2, W, w); x.fillStyle = 'rgba(255,255,255,.85)'; x.fillRect(0, y + (y < H / 2 ? w / 2 : -w), W, w / 2); }
    },
  };
  return tool;
}

/**
 * The pattern composed for the part it will sit on.
 *   strip: a running border, six times as long as it is wide, repeating along its length
 *   panel: a single composition inside its own frame, three times as long as wide (lugs)
 *   tile:  an all-over field for flat plates and bridges
 */
const reliefHeight = (motif, layout) => cached(`relief-${motif}-${layout}`, () => {
  const H = layout === 'tile' ? 1024 : 256, W = layout === 'strip' ? 1536 : layout === 'panel' ? 768 : 1024;
  const c = canvas(W, H), x = c.getContext('2d'), r = noise(motif.length * 977 + layout.length * 31 + 3);
  const tool = reliefTool(x, W, H, layout !== 'panel', layout === 'tile');
  const banded = layout !== 'tile';
  // the size of one motif, and where each sits
  const s = banded ? H : 256;
  const cells = [];
  if (layout === 'tile') for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) cells.push([(i + 0.5) * s + (j % 2) * s * 0.5, (j + 0.5) * s, (i + j) % 2 ? 1 : -1]);
  else { const n = W / s; for (let i = 0; i < n; i++) cells.push([(i + 0.5) * s, H / 2, i % 2 ? 1 : -1]); }
  tool.ground(r);
  if (motif === 'geometric') {
    // lozenges cut as low pyramids, with a bead between each pair
    const w = s / 2;
    for (const [cx, cy] of cells.flatMap(([px, py]) => [[px - w / 2, py], [px + w / 2, py]])) {
      const a = w * 0.47, b = banded ? H * 0.34 : w * 0.47;
      for (const k of [1, 0.52]) {
        const top = [cx, cy - b * k], right = [cx + a * k, cy], bottom = [cx, cy + b * k], left = [cx - a * k, cy], mid = [cx, cy];
        const hi = k === 1 ? 236 : 250, lo = k === 1 ? 120 : 150;
        for (const [p, q] of [[top, right], [right, bottom], [bottom, left], [left, top]]) tool.facet([p, q, mid], mid, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], hi, lo);
      }
      for (const sy of banded ? [-1, 1] : [0]) tool.tube([[cx + w / 2, cy + sy * H * 0.24, w * 0.1], [cx + w / 2 + 0.01, cy + sy * H * 0.24, w * 0.1]], 'dome');
      if (!banded) tool.tube([[cx + w / 2, cy + w / 2, w * 0.12], [cx + w / 2 + 0.01, cy + w / 2, w * 0.12]], 'dome');
    }
  } else if (motif === 'waves') {
    // breaking waves running one after another over engraved swell lines
    for (const [cx, cy] of cells) {
      for (const off of [-s / 4, s / 4]) {
        const px = cx + off, crest = [];
        for (let i = 0; i <= 40; i++) { const t = i / 40; crest.push([px - s * 0.3 + t * s * 0.46, cy + s * 0.3 - Math.sin(t * Math.PI * 0.62) * s * 0.5, s * (0.035 + 0.06 * Math.sin(t * Math.PI) ** 0.7)]); }
        tool.tube(crest, 'flat');
        tool.volute(px + s * 0.1, cy - s * 0.02, s * 0.17, -Math.PI / 2, 1, s * 0.055, r, { turns: 1.15, leaves: 0 });
        tool.cut(crest.slice(3, 34).map(([u, v]) => [u, v]), 2.2);
      }
      for (const k of [0.3, 0.38]) { const line = []; for (let i = 0; i <= 48; i++) { const u = cx - s / 2 + (i / 48) * s; line.push([u, cy + s * k + Math.sin((u / s) * TAU * 2) * s * 0.022]); } tool.cut(line, 2.4); }
    }
  } else {
    const floral = motif === 'floral';
    // rows of a running stem: one on a band, four interlocking on an all-over field
    const big = banded ? 1 : 1.24, q = s * big, swing = floral ? 0.2 : 0.29, rows = banded ? 1 : 4;
    for (let j = 0; j < rows; j++) {
      const cy = (j + 0.5) * s, shift = (j % 2) * s * 0.5, stem = [];
      for (let i = 0; i <= W / 4; i++) { const u = i * 4; stem.push([u, cy + Math.sin(((u - shift) / s) * Math.PI) * q * swing, q * 0.058]); }
      tool.tube(stem, 'flat');
      tool.cut(stem.map(([u, v]) => [u, v]), 2.2, 0.8);
      for (let i = 0; i < W / s; i++) {
        const cx = (i + 0.5) * s + shift, R = q * 0.34, fat = q * 0.07;
        // the stem's crest lies toward `crest`; the volute springs from it and winds into the hollow
        const crest = i % 2 ? -1 : 1;
        if (floral && i % 2 === 0) {
          // a six-petalled flower with a beaded heart
          const turn = r() * TAU, fy = cy - crest * q * 0.06;
          for (let k = 0; k < 6; k++) {
            const a = turn + (k / 6) * TAU, petal = [];
            for (let q = 0; q <= 10; q++) { const t = q / 10; petal.push([cx + Math.cos(a) * R * 0.95 * t, fy + Math.sin(a) * R * 0.95 * t, R * (0.1 + 0.3 * Math.sin(Math.PI * t ** 0.8))]); }
            tool.tube(petal, 'dome');
            tool.cut([[cx + Math.cos(a) * R * 0.3, fy + Math.sin(a) * R * 0.3], [cx + Math.cos(a) * R * 0.8, fy + Math.sin(a) * R * 0.8]], 1.6, 0.7);
          }
          tool.tube([[cx, fy, R * 0.26], [cx + 0.01, fy, R * 0.26]], 'dome');
          for (let k = 0; k < 8; k++) tool.cut([[cx + Math.cos(k * 0.785) * R * 0.14, fy + Math.sin(k * 0.785) * R * 0.14], [cx + Math.cos(k * 0.785) * R * 0.15, fy + Math.sin(k * 0.785) * R * 0.15]], 2.2, 0);
        } else tool.volute(cx, cy - crest * q * 0.045, R, crest * Math.PI / 2, -crest, fat, r, { turns: 1.5 + r() * 0.12, leaves: floral ? 2 : 3 });
        // where the stem crosses the middle, a pair of leaves reaches into the two empty corners
        const bx = cx + s * 0.5, slope = -crest;
        tool.leaf(bx - s * 0.04, cy - slope * s * 0.02, slope > 0 ? -2.2 : 2.2, q * 0.4, fat * 1.75, slope * 1.0);
        tool.leaf(bx + s * 0.04, cy + slope * s * 0.02, slope > 0 ? 0.95 : -0.95, q * 0.4, fat * 1.75, slope * 1.0);
        for (const [dx, dy] of [[-0.3, -0.33], [0.3, 0.33]]) tool.tube([[bx + dx * s, cy + dy * q * slope, q * 0.03], [bx + dx * s + 0.01, cy + dy * q * slope, q * 0.03]], 'dome');
      }
    }
  }
  if (layout === 'strip') tool.rails(H * 0.055, 3);
  if (layout === 'panel') {
    tool.rails(H * 0.08, 3.2);
    const m = H * 0.08;
    x.fillStyle = 'rgb(214,214,214)'; x.fillRect(0, 0, m, H); x.fillRect(W - m, 0, m, H);
    for (const u of [m, W - m]) { x.fillStyle = '#161616'; x.fillRect(u - 1.6, m, 3.2, H - 2 * m); }
  }
  return c;
});

/** Normal, colour and roughness of a relief: polished high metal, a dark matted ground. */
const reliefMaps = (motif, layout) => cached(`relief-maps-${motif}-${layout}`, () => {
  const src = reliefHeight(motif, layout), { width: w, height: h } = src;
  const data = src.getContext('2d').getImageData(0, 0, w, h).data;
  const make = () => { const c = canvas(w, h), g = c.getContext('2d'); return [c, g, g.createImageData(w, h)]; };
  const [normal, nx, ni] = make(), [tint, tx, ti] = make(), [rough, rx, ri] = make();
  const wrapY = layout === 'tile', strength = layout === 'tile' ? 5.5 : 4.6;
  const at = (px, py) => data[((wrapY ? (py + h) % h : clamp(py, 0, h - 1)) * w + ((px + w) % w)) * 4] / 255;
  for (let y = 0; y < h; y++) {
    for (let px = 0; px < w; px++) {
      const i = (y * w + px) * 4, v = data[i] / 255;
      const dx = (at(px - 1, y) - at(px + 1, y)) * strength, dy = (at(px, y + 1) - at(px, y - 1)) * strength, l = Math.hypot(dx, dy, 1);
      ni.data[i] = ((dx / l) * 0.5 + 0.5) * 255; ni.data[i + 1] = ((dy / l) * 0.5 + 0.5) * 255; ni.data[i + 2] = ((1 / l) * 0.5 + 0.5) * 255; ni.data[i + 3] = 255;
      const up = smooth(clamp((v - 0.3) / 0.34, 0, 1));
      // the ground sits in shadow and keeps the dulled colour metal has at the bottom of a cut
      const shade = lerp(0.62, 1, up) * (0.9 + 0.1 * v) * 255;
      ti.data[i] = shade; ti.data[i + 1] = shade * lerp(0.95, 1, up); ti.data[i + 2] = shade * lerp(0.88, 1, up); ti.data[i + 3] = 255;
      const q = lerp(0.55, 0.14, up) * 255;
      ri.data[i] = q; ri.data[i + 1] = q; ri.data[i + 2] = q; ri.data[i + 3] = 255;
    }
  }
  nx.putImageData(ni, 0, 0); tx.putImageData(ti, 0, 0); rx.putImageData(ri, 0, 0);
  return { normal, tint, rough };
});

/**
 * Turns a metal into its engraved version. `layout` says how the part is unwrapped: strips and
 * panels carry their own 0..1 coordinates; a tile covers `tile` mm of a surface mapped in centimetres.
 */
const engravedOnce = new WeakMap();
function engrave(bag, material, motif, layout = 'tile', tile = 7, repeat) {
  if (!engravedOnce.has(bag)) engravedOnce.set(bag, new Map());
  const id = `${material.uuid}-${motif}-${layout}-${tile}-${repeat}`, seen = engravedOnce.get(bag);
  if (seen.has(id)) return seen.get(id);
  const maps = reliefMaps(motif, layout), m = material.clone(); bag.push(m);
  seen.set(id, m);
  const opts = (srgb) => ({ repeat: repeat ?? (layout === 'tile' ? 10 / tile : 1), srgb });
  m.map = texture(bag, maps.tint, opts(true));
  m.normalMap = texture(bag, maps.normal, opts(false));
  m.roughnessMap = texture(bag, maps.rough, opts(false));
  m.normalScale = new Vector2(1.25, 1.25);
  m.anisotropy = 0; m.roughness = 1;
  return m;
}

/* ───────────────────────── geometry ───────────────────────── */

/**
 * Closed outline of a case or dial (half width a, half height b), counter-clockwise, always with
 * the same number of points for a shape so that two outlines can be lofted into a surface.
 */
function outline(shape, a, b, corner) {
  const pts = [];
  if (shape === 'round') { for (let i = 0; i < 256; i++) { const t = Math.PI / 2 + (i / 256) * TAU; pts.push(new Vector2(a * Math.cos(t), a * Math.sin(t))); } return pts; }
  const bez = (p0, p1, p2, p3, n) => {
    for (let i = 0; i < n; i++) {
      const t = i / n, m = 1 - t;
      pts.push(new Vector2(a * (m ** 3 * p0[0] + 3 * m * m * t * p1[0] + 3 * m * t * t * p2[0] + t ** 3 * p3[0]), b * (m ** 3 * p0[1] + 3 * m * m * t * p1[1] + 3 * m * t * t * p2[1] + t ** 3 * p3[1])));
    }
  };
  if (shape === 'tonneau') {
    bez([0.78, 0.965], [0.26, 1.012], [-0.26, 1.012], [-0.78, 0.965], 48);
    bez([-0.78, 0.965], [-1.08, 0.5], [-1.08, -0.5], [-0.78, -0.965], 80);
    bez([-0.78, -0.965], [-0.26, -1.012], [0.26, -1.012], [0.78, -0.965], 48);
    bez([0.78, -0.965], [1.08, -0.5], [1.08, 0.5], [0.78, 0.965], 80);
    return pts;
  }
  const r = Math.max(0.25, Math.min(corner ?? a * ({ cushion: 0.42, square: 0.2, rectangular: 0.14 }[shape] ?? 0.2), a * 0.9, b * 0.9));
  const bulge = shape === 'cushion' ? 0.022 : 0;
  const arc = (cx, cy, from) => { for (let i = 0; i < 28; i++) { const t = from + (i / 28) * (Math.PI / 2); pts.push(new Vector2(cx + r * Math.cos(t), cy + r * Math.sin(t))); } };
  const edge = (x0, y0, x1, y1, nx, ny) => { for (let i = 0; i < 36; i++) { const t = i / 36, s = Math.sin(t * Math.PI) * bulge * a; pts.push(new Vector2(lerp(x0, x1, t) + nx * s, lerp(y0, y1, t) + ny * s)); } };
  arc(a - r, b - r, 0);
  edge(a - r, b, r - a, b, 0, 1);
  arc(r - a, b - r, Math.PI / 2);
  edge(-a, b - r, -a, r - b, -1, 0);
  arc(r - a, r - b, Math.PI);
  edge(r - a, -b, a - r, -b, 0, -1);
  arc(a - r, r - b, Math.PI * 1.5);
  edge(a, r - b, a, b - r, 1, 0);
  return pts;
}

/** Rings of the outline joined into a surface: profile is [[inset, z], ...] from half sizes A, B. */
function loft(shape, A, B, profile, { planar = true, corner, strip = false } = {}) {
  const rc = corner ?? A * ({ cushion: 0.42, square: 0.2, rectangular: 0.14 }[shape] ?? 0);
  const rings = profile.map(([inset, z]) => ({ z, pts: outline(shape, A - inset, B - inset, rc - inset) }));
  const n = rings[0].pts.length, pos = [], uv = [], idx = [];
  let v = 0;
  // a strip is unwrapped for a running border: a whole number of repeats round, 0..1 across
  const across = profile.reduce((sum, q, k) => sum + (k ? Math.hypot(q[0] - profile[k - 1][0], q[1] - profile[k - 1][1]) : 0), 0) || 1;
  const round_ = rings[0].pts.reduce((sum, q, i) => sum + q.distanceTo(rings[0].pts[(i + 1) % n]), 0);
  const repeats = Math.max(2, Math.round(round_ / (across * (across < 3 ? 9 : 6))));
  rings.forEach((ring, k) => {
    if (k) v += Math.hypot(profile[k][0] - profile[k - 1][0], profile[k][1] - profile[k - 1][1]);
    const own = strip ? ring.pts.reduce((sum, q, i) => sum + q.distanceTo(ring.pts[(i + 1) % n]), 0) : 1;
    let u = 0;
    for (let i = 0; i <= n; i++) {
      const p = ring.pts[i % n];
      if (i) u += p.distanceTo(ring.pts[i - 1]);
      pos.push(p.x, p.y, ring.z);
      if (strip) uv.push((u / own) * repeats, 1 - v / across);
      else uv.push(planar ? p.x * 0.1 : u * 0.1, planar ? p.y * 0.1 : v * 0.1);
    }
  });
  for (let k = 0; k < rings.length - 1; k++) {
    for (let i = 0; i < n; i++) {
      const a = k * (n + 1) + i, b = a + n + 1;
      idx.push(a, a + 1, b + 1, a, b + 1, b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  // weld the normals across the uv seam
  const nrm = g.attributes.normal;
  for (let k = 0; k < rings.length; k++) {
    const a = k * (n + 1), b = a + n;
    const m = new Vector3().fromBufferAttribute(nrm, a).add(new Vector3().fromBufferAttribute(nrm, b)).normalize();
    nrm.setXYZ(a, m.x, m.y, m.z); nrm.setXYZ(b, m.x, m.y, m.z);
  }
  return g;
}

/** Triangles with flat facets. */
function facets(tris) {
  const pos = [], uv = [];
  for (const t of tris) for (const p of t) { pos.push(...p); uv.push(p[0] * 0.1, p[1] * 0.1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

const shapeFrom = (pts) => new THREE.Shape(pts.map((p) => (p.isVector2 ? p : new Vector2(p[0], p[1]))));
const circlePath = (x, y, r) => { const p = new THREE.Path(); p.absarc(x, y, r, 0, TAU, true); return p; };
const circleShape = (x, y, r) => { const s = new THREE.Shape(); s.absarc(x, y, r, 0, TAU, false); return s; };
const annulus = (r0, r1, x = 0, y = 0) => { const s = circleShape(x, y, r1); s.holes.push(circlePath(x, y, r0)); return s; };
/** Extrusion with a polished chamfer; the top face ends at z = depth. Groups: 0 faces, 1 sides. */
function slab(shape, depth, bevel = 0.12, curveSegments = 40, bevelSegments = 1) {
  const b = Math.min(bevel, depth * 0.45);
  const g = new THREE.ExtrudeGeometry(shape, { depth: Math.max(0.01, depth - 2 * b), bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments, curveSegments });
  g.translate(0, 0, b);
  // extrusion uvs are in mm; the rest of the watch works in centimetres
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.1, uv.getY(i) * 0.1);
  return g;
}

/** Surface of revolution around +Z from [[radius, z, toothed], ...]. */
function lathe(profile, segments = 96, teeth) {
  const pos = [], uv = [], idx = [];
  let v = 0;
  profile.forEach(([r, z, knurl], k) => {
    if (k) v += Math.hypot(r - profile[k - 1][0], z - profile[k - 1][1]);
    for (let i = 0; i <= segments; i++) {
      const t = (i / segments) * TAU;
      const rr = knurl && teeth ? r - teeth.depth * (1 - Math.abs(Math.sin((t * teeth.count) / 2)) ** (teeth.round ?? 0.5)) * (knurl === true ? 1 : knurl) : r;
      pos.push(rr * Math.cos(t), rr * Math.sin(t), z);
      uv.push((t * r) * 0.1, v * 0.1);
    }
  });
  for (let k = 0; k < profile.length - 1; k++) {
    for (let i = 0; i < segments; i++) {
      const a = k * (segments + 1) + i, b = a + segments + 1;
      idx.push(a, a + 1, b + 1, a, b + 1, b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const HEBREW_SERIF = "'Frank Ruhl Libre', 'David Libre', David, 'Noto Serif Hebrew', 'Noto Sans Hebrew', 'Times New Roman', serif";
/** Hours in Hebrew letters, index 0 = twelve: yod-bet, aleph ... yod, yod-aleph. */
const HEBREW = ['\u05d9\u05d1', '\u05d0', '\u05d1', '\u05d2', '\u05d3', '\u05d4', '\u05d5', '\u05d6', '\u05d7', '\u05d8', '\u05d9', '\u05d9\u05d0'];
/** Breguet figures as pen strokes in a 10 x 16 cell: [hairlines, swelled strokes]. */
const BREGUET = {
  0: ['M 5 1 C 0 1 0 15 5 15 C 10 15 10 1 5 1', 'M 2 4.8 C 1 7 1 10 2.1 11.8 M 8 4.2 C 9 6 9 9 7.9 11.2'],
  1: ['M 2.2 4.6 Q 4.8 3.4 6 1 M 3.2 15 H 8.4', 'M 5.9 1.6 C 5.6 6 5.6 10 5.8 14.6'],
  2: ['M 1.9 4.4 C 2 .2 8.9 -.2 8.8 4.6 C 8.8 8 3.6 10.4 1.6 14.8', 'M 7.7 2.4 C 9.3 4.6 8 7.2 5.6 9.4 M 2.4 14.2 C 4.6 12.6 6 16.4 9 13.6'],
  3: ['M 2 3 C 3.8 0 8.8 .4 8.4 4.2 C 8.2 6.8 6 7.6 4 7.8 C 10.4 7.4 10.2 15.6 4.8 15.2 C 3 15.2 1.8 14.2 2 13', 'M 7.6 2.2 C 8.8 4 8 6 6.6 7 M 7.4 8.8 C 9.4 10.4 9 13.6 6.8 14.8'],
  4: ['M 7 1 L 1 11 H 9.6 M 4.6 15 H 9', 'M 7 2 V 14.6'],
  5: ['M 8.6 1.4 C 6 2.8 4.6 1.2 3 1.4 L 2.2 7.6 C 4.6 5.4 9 6.6 8.9 10.8 C 8.8 15.4 3.6 16.4 1.8 13.6', 'M 7.6 8 C 9.4 10 8.8 13.4 6.6 14.6 M 3.4 1.8 C 5 2.6 6.6 2.4 8 1.8'],
  6: ['M 8.4 1.6 C 3.4 2.6 1.4 7 1.6 10.6 C 2 17 9.2 16.4 8.9 11 C 8.6 6.6 3.4 6.4 2 9.6', 'M 4.6 3.6 C 2.6 5.8 1.6 8.4 1.8 11.4 M 7.8 9 C 9 10.6 8.8 12.8 7.6 14'],
  7: ['M 1.6 4.6 L 1.8 1.4 M 9 1.4 C 6 6 4.2 10 4.6 15', 'M 1.8 2.8 C 3.6 .4 6 3.8 8.6 1.6'],
  8: ['M 5 1 C 1 1 1 7 5 8 C 10 9.4 9.6 15 5 15 C .4 15 0 9.4 5 8 C 9 7 9 1 5 1', 'M 2.8 3.4 C 2.8 6.6 7.8 9.4 7.8 12.4'],
};
BREGUET[9] = BREGUET[6];
function drawBreguet(x, text, cap) {
  const chars = [...text], adv = chars.map((ch) => (ch === '1' ? 7.6 : 10)), k = cap / 14;
  let left = -adv.reduce((s, v) => s + v, 0) / 2;
  x.strokeStyle = '#fff'; x.lineCap = x.lineJoin = 'round';
  chars.forEach((ch, i) => {
    x.save(); x.scale(k, k); x.transform(1, 0, -0.16, 1, 0, 0); x.translate(left + (ch === '1' ? -1.2 : 0), -8);
    if (ch === '9') { x.translate(5, 8); x.rotate(Math.PI); x.translate(-5, -8); }
    BREGUET[ch].forEach((d, j) => { x.lineWidth = j ? 2.5 : 1.35; x.stroke(new Path2D(d)); });
    x.restore();
    left += adv[i];
  });
}

/** Contours of a text glyph as THREE shapes, 1 unit = cap height, centred (marching squares). */
function glyphShapes(text, font, weight = '600') {
  return cached(`glyph-${weight}-${font}-${text}`, () => {
    const W = 640, Ht = 256, H = 160, c = canvas(W, Ht), x = c.getContext('2d', { willReadFrequently: true });
    x.font = `${weight} ${H}px ${font}`; x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.fillStyle = '#fff';
    if ('fontVariantNumeric' in x) x.fontVariantNumeric = 'lining-nums';
    // the height of a full letter of the script sets the scale, so a small yod stays small
    const hebrew = /[\u0590-\u05ff]/.test(text);
    const cap = x.measureText(hebrew ? '\u05d4' : '0').actualBoundingBoxAscent || H * 0.65;
    x.translate(W / 2, Ht / 2 + cap / 2);
    if (font === 'breguet') { x.translate(0, -cap / 2); drawBreguet(x, text, cap); } else x.fillText(text, 0, 0);
    const data = x.getImageData(0, 0, W, Ht).data;
    // the outline is traced by outline.js (pure, tested): every loop comes back whole, so no figure is ever a fragment
    const loops = traceOutline((i, j) => data[(j * W + i) * 4 + 3] / 255, W, Ht).map((loop) => loop.map(([px, py]) => new Vector2((px - W / 2) / cap, (Ht / 2 - py) / cap)));
    const inside = (p, poly) => { let r = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) if ((poly[i].y > p.y) !== (poly[j].y > p.y) && p.x < ((poly[j].x - poly[i].x) * (p.y - poly[i].y)) / (poly[j].y - poly[i].y) + poly[i].x) r = !r; return r; };
    const depth = loops.map((l, i) => loops.filter((o, j) => i !== j && inside(l[0], o)).length);
    return loops.map((l, i) => {
      if (depth[i] % 2) return null;
      const s = new THREE.Shape(l);
      loops.forEach((h, j) => { if (depth[j] === depth[i] + 1 && inside(h[0], l)) s.holes.push(new THREE.Path(h)); });
      return s;
    }).filter(Boolean);
  });
}

function gearShape(r, teeth, spokes = 5, hub = 0.16) {
  const pts = [], tooth = Math.min(0.34, r * 0.1);
  for (let i = 0; i < teeth; i++) {
    const t = (i / teeth) * TAU, s = TAU / teeth;
    for (const [f, rr] of [[0, r - tooth], [0.16, r], [0.42, r], [0.58, r - tooth], [0.8, r - tooth]]) pts.push(new Vector2(rr * Math.cos(t + f * s), rr * Math.sin(t + f * s)));
  }
  const shape = new THREE.Shape(pts);
  if (spokes) {
    const outer = r * 0.76, inner = Math.max(r * hub, 0.35), half = Math.max(r * 0.05, 0.13);
    for (let k = 0; k < spokes; k++) {
      const t0 = (k / spokes) * TAU, t1 = ((k + 1) / spokes) * TAU;
      const h = new THREE.Path();
      h.absarc(0, 0, outer, t0 + half / outer, t1 - half / outer, false);
      h.absarc(0, 0, inner, t1 - half / inner, t0 + half / inner, true);
      h.closePath();
      shape.holes.push(h);
    }
  }
  return shape;
}

/** A rounded bar between two points, as a shape. */
function capsule(x0, y0, x1, y1, w0, w1 = w0) {
  const t = Math.atan2(y1 - y0, x1 - x0), s = new THREE.Shape();
  s.absarc(x0, y0, w0 / 2, t + Math.PI / 2, t + Math.PI * 1.5, false);
  s.absarc(x1, y1, w1 / 2, t - Math.PI / 2, t + Math.PI / 2, false);
  s.closePath();
  return s;
}

/** A ribbon of varying width along a list of points. */
function ribbon(pts, width) {
  const left = [], right = [], n = pts.length;
  for (let i = 0; i < n; i++) {
    const p = pts[i], a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    const tx = b.x - a.x, ty = b.y - a.y, l = Math.hypot(tx, ty) || 1, w = width(i / (n - 1)) / 2;
    left.push(new Vector2(p.x - (ty / l) * w, p.y + (tx / l) * w)); right.push(new Vector2(p.x + (ty / l) * w, p.y - (tx / l) * w));
  }
  return new THREE.Shape([...left, ...right.reverse()]);
}

/**
 * A bridge worked like a leaf: a ribbon along `pts` with lobes swelling from the outside of its
 * curve, a crowned face for the graver and a wide polished bevel down each edge.
 * Returns the face, bevel and wall as separate surfaces so their edges stay crisp.
 */
function carvedRibbon(pts, widthAt, z, h, bevelMax = 0.28, lobes = 3) {
  const n = pts.length, st = [];
  let length = 0, bend = 0;
  for (let i = 1; i < n - 1; i++) bend += (pts[i].x - pts[i - 1].x) * (pts[i + 1].y - pts[i].y) - (pts[i].y - pts[i - 1].y) * (pts[i + 1].x - pts[i].x);
  const outer = bend > 0 ? -1 : 1; // the side away from the centre of the curl
  for (let i = 0; i < n; i++) {
    const p = pts[i], a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], t = i / (n - 1);
    const tx = b.x - a.x, ty = b.y - a.y, l = Math.hypot(tx, ty) || 1, w = widthAt(t) / 2;
    if (i) length += p.distanceTo(pts[i - 1]);
    // scalloped lobes, each a little smaller than the last, dying out before the tip
    const lobe = lobes ? Math.max(0, Math.sin(Math.PI * lobes * clamp((t - 0.1) / 0.66, 0, 1))) ** 0.7 * (1 - t) * 0.62 : 0;
    st.push({ p, nx: ty / l, ny: -tx / l, w, grow: w * lobe, u: length });
  }
  const mean = st.reduce((sum, q) => sum + q.w * 2, 0) / n;
  const face = { pos: [], uv: [], idx: [] }, edge = { pos: [], uv: [], idx: [] }, wall = { pos: [], uv: [], idx: [] };
  const quad = (o, cols, i) => { if (!i) return; const k = i * cols; for (let c = 0; c < cols - 1; c++) o.idx.push(k - cols + c, k + c, k + c + 1, k - cols + c, k + c + 1, k - cols + c + 1); };
  st.forEach((q, i) => {
    const wr = q.w + (outer > 0 ? q.grow : 0), wl = q.w + (outer < 0 ? q.grow : 0), bev = Math.min(bevelMax, q.w * 0.42);
    const at = (off, zz) => [q.p.x + q.nx * off, q.p.y + q.ny * off, zz];
    const u = q.u / (mean * 6);
    // face: from bevel line to bevel line over a low crown
    [[-(wl - bev), 0, 0], [-(wl - bev) * 0.5, 0.05, 0.25], [0, 0.075, 0.5], [(wr - bev) * 0.5, 0.05, 0.75], [wr - bev, 0, 1]].forEach(([off, lift, v]) => { face.pos.push(...at(off, z + lift * Math.min(1, q.w))); face.uv.push(u, v); });
    quad(face, 5, i);
    for (const [sgn, wd] of [[-1, wl], [1, wr]]) {
      edge.pos.push(...at(sgn * (wd - bev), z), ...at(sgn * wd, z - bev)); edge.uv.push(u, 0, u, 1);
      wall.pos.push(...at(sgn * wd, z - bev), ...at(sgn * wd, z - h)); wall.uv.push(u, 0, u, 1);
    }
    if (i) for (const o of [edge, wall]) { const k = i * 4; o.idx.push(k - 4, k - 3, k + 1, k - 4, k + 1, k, k - 2, k + 2, k + 3, k - 2, k + 3, k - 1); }
  });
  return [face, edge, wall].map((o) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(o.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(o.uv, 2));
    g.setIndex(o.idx); g.computeVertexNormals();
    return g;
  });
}

/**
 * Acanthus scrollwork inside a disc: strong stems first, then volutes budding from metal already
 * there, each kept only if it finds open space. `keep` are circles that must stay clear.
 */
function scrollwork(r, stems, keep, seed, { clip } = {}) {
  const rnd = noise(seed), G = 110, cell = (2 * r) / G, used = new Uint8Array(G * G);
  const key = (x, y) => clamp(Math.floor((x + r) / cell), 0, G - 1) + G * clamp(Math.floor((y + r) / cell), 0, G - 1);
  const mark = (x, y, w) => { for (let dx = -w; dx <= w; dx += cell * 0.7) for (let dy = -w; dy <= w; dy += cell * 0.7) if (dx * dx + dy * dy <= w * w) used[key(x + dx, y + dy)] = 1; };
  const out = [], seeds = [];
  const allowed = (x, y, w) => Math.hypot(x, y) < r * 0.97 - w * 0.5 && keep.every(([kx, ky, kr]) => Math.hypot(x - kx, y - ky) > kr + w * 0.5) && (!clip || clip(x, y));
  const add = (pts, w0, w1) => {
    out.push({ pts, w0, w1 });
    pts.forEach((p, i) => { const t = i / (pts.length - 1); mark(p.x, p.y, lerp(w0, w1, t) / 2); if (i % 3 === 1 && t > 0.1 && t < 0.75) { const q = pts[Math.min(pts.length - 1, i + 1)]; seeds.push([p.x, p.y, Math.atan2(q.y - p.y, q.x - p.x)]); } });
  };
  for (const [points, w0, w1] of stems) add(new THREE.SplineCurve(points.map((p) => new Vector2(...p))).getPoints(48), w0 * r, w1 * r);
  for (let i = 0; i < 40; i++) { const t = (i / 40) * TAU; seeds.push([r * 0.93 * Math.cos(t), r * 0.93 * Math.sin(t), t + Math.PI / 2]); }
  let made = 0;
  for (let attempt = 0; attempt < 2600 && made < 54; attempt++) {
    const [sx, sy, heading] = seeds[Math.floor(rnd() * seeds.length)];
    const stage = attempt / 2600, side = rnd() > 0.5 ? 1 : -1;
    const length = r * lerp(0.82, 0.24, stage) * (0.75 + rnd() * 0.5), turn = 4.3 + rnd() * 2.2;
    const w0 = r * lerp(0.075, 0.042, stage), w1 = w0 * 0.42;
    let x = sx, y = sy, dir = heading + side * (0.35 + rnd() * 0.9);
    const pts = [new Vector2(x, y)], N = 40;
    let ok = true;
    for (let i = 1; i <= N && ok; i++) {
      const t = i / N;
      dir = heading + side * 0.8 + side * turn * t ** 1.8;
      if (i < 6) dir = lerp(heading + side * 0.25, dir, i / 6);
      x += (Math.cos(dir) * length) / N; y += (Math.sin(dir) * length) / N;
      pts.push(new Vector2(x, y));
      if (t > 0.22) {
        const w = lerp(w0, w1, t);
        const nx = -Math.sin(dir), ny = Math.cos(dir);
        ok = allowed(x, y, w) && !used[key(x, y)] && !used[key(x + nx * w * 0.9, y + ny * w * 0.9)] && !used[key(x - nx * w * 0.9, y - ny * w * 0.9)];
      } else ok = allowed(x, y, w0 * 0.3);
    }
    if (ok) { add(pts, w0, w1); made++; }
  }
  return out;
}

/**
 * A cut stone is a convex solid, so it is fully described by the planes of its facets,
 * [nx, ny, nz, distance]. From them come both the mesh and the list the shader traces light through.
 */
function cutStone(planes) {
  const tris = [];
  planes.forEach((P, i) => {
    const n = new Vector3(P[0], P[1], P[2]), o = n.clone().multiplyScalar(P[3]);
    const u = new Vector3().crossVectors(n, Math.abs(n.z) < 0.9 ? new Vector3(0, 0, 1) : new Vector3(1, 0, 0)).normalize(), v = new Vector3().crossVectors(n, u);
    let poly = [[-4, -4], [4, -4], [4, 4], [-4, 4]].map(([a, b]) => o.clone().addScaledVector(u, a).addScaledVector(v, b));
    planes.forEach((Q, j) => {
      if (i === j || poly.length < 3) return;
      const m = new Vector3(Q[0], Q[1], Q[2]), out = [];
      poly.forEach((p, k) => {
        const q = poly[(k + 1) % poly.length], dp = m.dot(p) - Q[3], dq = m.dot(q) - Q[3];
        if (dp <= 0) out.push(p);
        if (dp * dq < 0) out.push(p.clone().lerp(q, dp / (dp - dq)));
      });
      poly = out;
    });
    for (let k = 1; k < poly.length - 1; k++) tris.push([poly[0], poly[k], poly[k + 1]].map((p) => [p.x, p.y, p.z]));
  });
  const geometry = kept(facets(tris));
  geometry.userData.planes = planes.map((P) => new THREE.Vector4(...P));
  return geometry;
}
/** A facet tilted `incl` degrees from the table, facing azimuth `az`, passing through a point. */
const facetPlane = (az, incl, through) => {
  const n = [Math.sin(rad(incl)) * Math.cos(rad(az)), Math.sin(rad(incl)) * Math.sin(rad(az)), Math.cos(rad(incl))];
  return [...n, n[0] * through[0] + n[1] * through[1] + n[2] * through[2]];
};
/** Round brilliant of girdle radius 1, table up (+Z): the classic 57 facets, at their proper angles. */
function brilliant() {
  return cached('brilliant', () => {
    const planes = [[0, 0, 1, 0.33]], on = (az, k, z) => [k * Math.cos(rad(az)), k * Math.sin(rad(az)), z];
    for (let i = 0; i < 8; i++) {
      planes.push(facetPlane(i * 45, 34.5, on(i * 45, 1, 0.025)));           // bezel mains
      planes.push(facetPlane(i * 45 + 22.5, 21, on(i * 45 + 22.5, 0.535, 0.33))); // stars
      planes.push(facetPlane(i * 45, 180 - 40.8, on(i * 45, 1, -0.025)));    // pavilion mains
    }
    for (let i = 0; i < 16; i++) {
      planes.push(facetPlane(i * 22.5 + 11.25, 42, on(i * 22.5 + 11.25, 0.992, 0.025)));        // upper girdle
      planes.push(facetPlane(i * 22.5 + 11.25, 180 - 42.6, on(i * 22.5 + 11.25, 0.992, -0.025))); // lower girdle
    }
    return cutStone(planes);
  });
}
/** Step-cut baguette spanning 1 x 1, table up: two steps on the crown, three below. */
function baguette() {
  return cached('baguette', () => {
    const planes = [[0, 0, 1, 0.26]];
    for (let i = 0; i < 4; i++) {
      const az = i * 90, on = (k, z) => [k * Math.cos(rad(az)), k * Math.sin(rad(az)), z];
      planes.push(facetPlane(az, 58, on(0.5, 0)), facetPlane(az, 36, on(0.44, 0.1)));
      planes.push(facetPlane(az, 180 - 58, on(0.5, 0)), facetPlane(az, 180 - 44, on(0.4, -0.16)), facetPlane(az, 180 - 30, on(0.25, -0.3)));
    }
    return cutStone(planes);
  });
}

/* ───────────────────────── environment ───────────────────────── */

/** A dark photographer's studio drawn with light only: dome gradient, softboxes, strips and black flags. */
function studio(renderer) {
  const scene = new THREE.Scene();
  const dome = new THREE.Mesh(new THREE.SphereGeometry(60, 64, 32), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: `varying vec3 vP;
      void main(){
        vec3 d = normalize(vP);
        float v = mix(0.05, 0.2, smoothstep(-0.8, 0.0, d.y));
        v = mix(v, 0.55, smoothstep(0.0, 0.9, d.y));
        // the light tent behind the camera: a broad glow, brightest upper left, dying away lower right,
        // so polished metal turned to the lens runs from white through its own colour into shadow
        float front = smoothstep(0.2, 0.95, d.z);
        float tent = clamp(0.8 - 1.15 * d.x + 1.35 * d.y, 0.07, 2.6);
        tent *= 0.82 + 0.18 * sin(d.x * 9.0 + d.y * 4.0);
        v = mix(v, tent, front);
        gl_FragColor = vec4(v * vec3(1.04, 0.99, 0.93), 1.0);
      }`,
  }));
  scene.add(dome);
  const panel = (dir, w, h, power, tint = '#ffffff', soft = 0.25, roll = 0) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.ShaderMaterial({
      transparent: true, side: THREE.DoubleSide, depthWrite: false,
      uniforms: { c: { value: new Color(tint).multiplyScalar(power) }, s: { value: soft } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: `uniform vec3 c; uniform float s; varying vec2 vUv;
        void main(){ vec2 e = smoothstep(vec2(0.0), vec2(s), vUv) * smoothstep(vec2(0.0), vec2(s), 1.0 - vUv);
          float hot = 1.0 - 0.35 * length(vUv - vec2(0.4, 0.62));
          gl_FragColor = vec4(c * hot, e.x * e.y); }`,
    }));
    m.position.set(...dir).normalize().multiplyScalar(30);
    m.lookAt(0, 0, 0);
    m.rotateZ(roll);
    scene.add(m);
  };
  panel([-0.85, 0.55, 0.45], 24, 18, 3.8, '#fff4e4', 0.3);   // key softbox
  panel([0.95, 0.12, 0.3], 6, 34, 2.8, '#ffe9cc', 0.35);     // warm rim strip
  panel([-1, -0.15, -0.05], 4, 30, 1.7, '#f4f7ff', 0.4);     // cool left kicker
  panel([0.05, 1, 0.15], 30, 12, 2.5, '#fff8ee', 0.45);      // top
  panel([0.35, -0.9, 0.35], 26, 8, 1.1, '#ffd9a8', 0.5);     // warm bounce
  panel([0.55, 0.5, 0.75], 5, 18, 1.6, '#ffffff', 0.4, -0.7); // thin accent
  panel([-0.6, 0.45, -0.65], 18, 14, 2.8, '#fff0da', 0.35);  // for the caseback
  panel([0.75, -0.2, -0.65], 8, 28, 2.0, '#eef3ff', 0.35);
  panel([0.62, -0.42, 0.66], 10, 14, 0.012, '#000000', 0.5); // black flags give metal its contrast
  panel([-0.95, 0.02, 0.28], 4, 22, 0.015, '#000000', 0.5);
  panel([0.88, -0.05, -0.1], 5, 24, 0.015, '#000000', 0.5);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const target = pmrem.fromScene(scene, 0.012, 1, 100);
  pmrem.dispose();
  scene.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
  return target;
}

/* ───────────────────────── materials ───────────────────────── */

const GOLD = /gold-yellow|gold-rose|gold-red|gold-14k|bronze/;
// everything buyers ask for: the glow tones, by day and as they light
const GLOW = { c3: ['#e2eec2', '#161d06'], bgw9: ['#d8f1f4', '#081e22'], cream: ['#ecd9a8', '#1e1707'] };
const glowOf = (lume) => (/^#[0-9a-f]{6}$/i.test(lume ?? '') ? [lume, lume] : GLOW[lume] ?? GLOW.bgw9); // free design: lume pigmented in any colour
const caseColor = (d) => {
  if (d.caseTint) return d.caseTint; // free design: a coloured coating
  if (d.coating === 'dlc-black') return '#34363b';
  if (d.coating === 'pvd-gold') return '#e8be62';
  if (d.coating === 'pvd-rose') return '#eeb497';
  // measured normal-incidence reflectance of each metal, as sRGB
  return { 'steel-316l': '#c8c9cb', 'steel-904l': '#d3d5d8', 'titanium-2': '#a39f98', 'titanium-5': '#b0aca5', bronze: '#c9905a', 'gold-yellow': '#ffd27d', 'gold-rose': '#f6bd9c', 'gold-red': '#ea9f7c', 'gold-14k': '#f4d491', 'steel-hardened': '#bcbec2', 'gold-white': '#e9e6dc', platinum: '#dcd8d0', ceramic: '#1d1e22', 'forged-carbon': '#3b3d44' }[d.caseMaterial] ?? '#c8c9cb';
};

function materialKit(d, bag) {
  const keep = (m) => { bag.push(m); return m; };
  const physical = (o) => keep(new THREE.MeshPhysicalMaterial({ side: THREE.DoubleSide, ...o }));
  const color = caseColor(d);
  const ceramic = d.caseMaterial === 'ceramic' && d.coating === 'none';
  const carbon = d.caseMaterial === 'forged-carbon' && d.coating === 'none';
  const made = new Map();
  const metal = (hex, finish, opts) => {
    const id = !opts && `${hex}-${finish}`;
    if (id && made.has(id)) return made.get(id);
    let m;
    if (d.caseTint && hex === color) { // free design: a coloured coating is not bare metal: ceramic coat and lacquer are near-matte colour, PVD and anodising keep a metal sheen
      const sheen = d.caseTintKind === 'pvd' || d.caseTintKind === 'anodised';
      m = physical({ color: hex, metalness: sheen ? 0.85 : 0.04, roughness: sheen ? 0.3 : d.caseTintKind === 'lacquer' ? 0.22 : 0.5, clearcoat: d.caseTintKind === 'lacquer' ? 1 : 0.15, ...(opts && { ...opts, metalness: sheen ? 0.85 : 0.04 }) });
      if (id) made.set(id, m);
      return m;
    }
    if (finish === 'brushed' || finish === 'brushed-round') {
      const tex = brushCanvas(finish === 'brushed' ? 'v' : 'h');
      m = physical({ color: hex, metalness: 1, roughness: 0.42, roughnessMap: texture(bag, tex, { repeat: 1.2 }), anisotropy: 0.55, anisotropyRotation: finish === 'brushed' ? 0 : Math.PI / 2, ...opts });
    } else if (finish === 'bead') m = physical({ color: mixHex(hex, '#000000', 0.38), metalness: 1, roughness: 0.66, envMapIntensity: 0.8, normalMap: texture(bag, speckNormal(), { repeat: 5 }), normalScale: new Vector2(0.6, 0.6), ...opts }); // (blasted metal is a matt mid-grey that swallows the lamps: at the metal's own lightness it read as chalk)
    else if (finish === 'satin') m = physical({ color: hex, metalness: 1, roughness: 0.24, ...opts });
    else m = physical({ color: hex, metalness: 1, roughness: 0.06, ...opts });
    if (id) made.set(id, m);
    return m;
  };
  const caseMat = (finish) => {
    if (ceramic) return physical({ color, metalness: 0.15, roughness: finish === 'polished' ? 0.06 : finish === 'bead' ? 0.6 : 0.3, clearcoat: finish === 'bead' ? 0 : 0.6, clearcoatRoughness: 0.08 });
    if (carbon) {
      const flakes = cached('carbon', () => {
        const c = canvas(512), x = c.getContext('2d'), r = noise(99);
        x.fillStyle = '#4a4c53'; x.fillRect(0, 0, 512, 512);
        for (let i = 0; i < 900; i++) {
          const t = r() * TAU, l = 20 + r() * 80, w = 5 + r() * 22, v = Math.floor(20 + r() ** 2 * 190);
          wrapped(x, 512, r() * 512, r() * 512, 100, () => { x.rotate(t); x.fillStyle = `rgba(${v},${v},${v + 8},.75)`; x.beginPath(); x.moveTo(-l / 2, 0); x.lineTo(0, -w / 2); x.lineTo(l / 2, w * 0.2); x.lineTo(0, w / 2); x.fill(); });
        }
        return c;
      });
      return physical({ color: '#ffffff', map: texture(bag, flakes, { repeat: 0.55, srgb: true }), metalness: 0.35, roughness: 0.55, clearcoat: finish === 'bead' ? 0.15 : 0.5, clearcoatRoughness: 0.2 });
    }
    return metal(color, finish);
  };
  const [top, side, bevel] = {
    polished: ['polished', 'polished', 'polished'], mixed: ['brushed', 'brushed-round', 'polished'], // mixed: brushed faces and flanks, the chamfers and the bezel left bright
    brushed: ['brushed', 'brushed-round', 'satin'], beadblast: ['bead', 'bead', 'bead'],
  }[d.caseFinish];
  return {
    keep, physical, metal, color, ceramic, carbon,
    top: caseMat(top), side: caseMat(side), bevel: caseMat(bevel), polished: caseMat(d.caseFinish === 'beadblast' ? 'bead' : 'polished'),
    dark: physical({ color: '#070708', roughness: 0.8, metalness: 0 }),
  };
}

const mesh = (parent, geometry, material, { cast = true, receive = true, position } = {}) => {
  const m = new THREE.Mesh(geometry, material);
  if (partNow) m.userData.part = partNow; // picking: every mesh knows the part it was built for
  m.castShadow = cast; m.receiveShadow = receive;
  if (position) m.position.set(...position);
  parent.add(m);
  return m;
};
/** A group whose own contents move: merged by itself, never into its parent. */
const moving = (parent) => { const g = new THREE.Group(); g.userData.moving = true; parent.add(g); return g; };

// ---------- picking (begin): which part of the watch a point of the model belongs to ----------
/** The parts a click on the model can open: the same keys as the flat drawing (render.js PART_KEYS). */
export const PICK_PARTS = ['case', 'bezel', 'dial', 'markers', 'hands', 'crystal', 'crown', 'strap', 'buckle', 'movement'];
/** While a watch is built, whatever is added to `root` belongs to the part named last: call with the next part's key, and with null at the end. */
export function partMarker(root) {
  let from = 0, key = null;
  return (next) => { for (let i = from; i < root.children.length; i++) root.children[i].userData.part ??= key ?? undefined; from = root.children.length; key = next; partNow = next; };
}
/** The part being built right now: `mesh()` stamps it on what it makes, wherever that is added. */
let partNow = null;
const asPart = (key, build) => { const was = partNow; partNow = key; try { return build(); } finally { partNow = was; } };
/** The part an object belongs to: its own tag, or the nearest tagged parent's; null when none. */
export function partOf(object) {
  for (let o = object; o; o = o.parent) if (o.userData?.part) return o.userData.part;
  return null;
}
/** The part under one hit of a raycaster. A merged mesh holds many parts: it carries the run of vertices of each (`userData.parts`). */
export function partAtHit(hit) {
  const runs = hit?.object?.userData?.parts;
  if (runs && hit.faceIndex != null) {
    const v = hit.faceIndex * 3;
    for (const [start, count, key] of runs) if (v >= start && v < start + count) return key;
    return null;
  }
  return hit?.object ? partOf(hit.object) : null;
}
const SEEN_THROUGH = ['dial', 'markers', 'hands', 'movement'];
/**
 * The part a pointer means, from the raycaster's hits (nearest first). Glass is looked through to what lies under it:
 * the crystal answers only at its edge, seen from the side, or where nothing of the dial lies behind it.
 */
export function pickPart(hits, direction) {
  for (let i = 0; i < hits.length; i++) {
    const hit = hits[i], key = partAtHit(hit);
    if (!key) continue; // an engraving or a mark painted on a surface: the surface under it answers
    if (!hit.object.material?.transparent || hit.object.userData?.merged) return { key, hit };
    const grazing = hit.face && direction ? Math.abs(hit.face.normal.clone().transformDirection(hit.object.matrixWorld).dot(direction)) < 0.3 : false;
    const under = hits.slice(i + 1).find((h) => { const k = partAtHit(h); return k && !(h.object.material?.transparent && !h.object.userData?.merged); });
    const inner = under && partAtHit(under);
    if (!grazing && inner && (SEEN_THROUGH.includes(inner) || key !== 'crystal')) return { key: inner, hit: under };
    return { key, hit };
  }
  return null;
}
/** A faint light laid over one part of the built watch, for the pointer resting on it. Returns the meshes added. */
function glowPart(root, key, material) {
  const added = [];
  const lay = (like, glow) => { glow.userData.glow = true; glow.raycast = () => {}; glow.renderOrder = 5; glow.castShadow = glow.receiveShadow = false; like.parent.add(glow); added.push(glow); };
  const all = [];
  root.traverse((o) => { if (o.isMesh && !o.userData.glow) all.push(o); });
  for (const o of all) {
    const runs = o.userData.parts;
    if (runs) {
      const mine = runs.filter((r) => r[2] === key), total = mine.reduce((n, r) => n + r[1], 0);
      if (!total) continue;
      const src = o.geometry.attributes.position.array, array = new Float32Array(total * 3);
      let at = 0;
      for (const [start, count] of mine) { array.set(src.subarray(start * 3, (start + count) * 3), at); at += count * 3; }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(array, 3));
      lay(o, new THREE.Mesh(g, material));
    } else if (partOf(o) === key) {
      const glow = o.isInstancedMesh ? new THREE.InstancedMesh(o.geometry, material, o.count) : new THREE.Mesh(o.geometry, material);
      if (o.isInstancedMesh) glow.instanceMatrix = o.instanceMatrix;
      glow.position.copy(o.position); glow.quaternion.copy(o.quaternion); glow.scale.copy(o.scale);
      glow.userData.borrowed = true; // the geometry belongs to the part itself
      lay(o, glow);
    }
  }
  return added;
}
/** How many triangles of the built watch belong to each part ('' holds those of no part): a check that every part can be picked. */
export function partCensus(design, options = { texSize: 1024, motion: false }) {
  const watch = buildWatch(design, options), count = {};
  const add = (key, n) => { count[key ?? ''] = (count[key ?? ''] ?? 0) + n; };
  watch.root.traverse((o) => {
    if (!o.isMesh) return;
    const runs = o.userData.parts, tris = (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1);
    if (runs) for (const [, n, key] of runs) add(key, n / 3); else add(partOf(o), tris);
  });
  watch.dispose();
  return count;
}
/** The hour numerals and the small dials as they stand in the built model, in dial millimetres (y down, as in the drawing): the test holds them to the drawing. */
export function hourCensus(design, options = { texSize: 1024, motion: false }) {
  const watch = buildWatch(design, options), hours = [], subdials = [], hands = [];
  watch.root.updateMatrixWorld(true);
  const inv = watch.root.matrixWorld.clone().invert(), v = new THREE.Vector3();
  watch.root.traverse((o) => {
    const at = () => { v.setFromMatrixPosition(o.matrixWorld).applyMatrix4(inv); return { x: Math.round(v.x * 1000) / 1000, y: Math.round(-v.y * 1000) / 1000 }; };
    if (o.userData.hour) hours.push({ ...o.userData.hour, ...at(), scale: o.scale.x });
    if (o.userData.subdial) subdials.push({ ...o.userData.subdial, ...at() });
    if (o.userData.subdialHand) hands.push({ ...o.userData.subdialHand, ...at(), turn: Math.round((-o.rotation.z * 180) / Math.PI * 10) / 10, shown: o.children[0]?.material?.color ? `#${o.children[0].material.color.getHexString()}` : '' });
  });
  watch.dispose();
  return { hours, subdials, hands };
}
/** Free design, counted on the built model: which placed details have a body or a painted skin, and every colour a material carries (details.js, details3d.js). */
export function freeCensus(design, options = { texSize: 1024, motion: false }) {
  const watch = buildWatch(design, options), details = [], colours = new Set();
  watch.root.traverse((o) => {
    if (!o.isMesh) return;
    if (o.userData.detail !== undefined) details.push(o.userData.detail);
    else for (const m of [].concat(o.material)) if (m?.userData?.detail !== undefined && !details.includes(m.userData.detail)) details.push(m.userData.detail);
    for (const m of [].concat(o.material)) { if (m?.color) colours.add(`#${m.color.getHexString()}`); if (m?.emissive && m.emissiveIntensity > 0) colours.add(`#${m.emissive.getHexString()}`); }
  });
  watch.dispose();
  return { details, colours: [...colours] };
}
/**
 * A fingerprint of the built model, for tests: one line per mesh with its part, where it is, how big, how many corners and what it is made of.
 * Two designs that build the same model give the same lines; a choice that is really modelled changes at least one.
 */
export function sceneSignature(design, options = { texSize: 1024, motion: false }) {
  const watch = buildWatch(design, options), lines = [], box = new THREE.Box3(), r = (n) => (Number.isFinite(n) ? Math.round(n * 50) / 50 : 'x');
  watch.root.updateMatrixWorld(true);
  watch.root.traverse((o) => {
    if (!o.isMesh || !o.geometry?.attributes?.position) return;
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    box.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld);
    const mats = [].concat(o.material).map((m) => (m ? `${m.color ? m.color.getHexString() : ''}/${r(m.metalness ?? 0)}/${r(m.roughness ?? 0)}/${m.emissive ? m.emissive.getHexString() : ''}/${r(m.opacity ?? 1)}${m.normalMap && m.normalScale ? `n${r(m.normalScale.x)}` : ''}/${['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'alphaMap', 'bumpMap', 'clearcoatNormalMap'].map((k) => (m[k] ? `${k[0]}${m[k].image?.paintHash ?? ''}@${r(m[k].repeat.x)}x${r(m[k].repeat.y)}r${r(m[k].rotation)}` : '')).join('')}/${r(m.clearcoat ?? 0)}/${r(m.transmission ?? 0)}/${m.userData?.detail ?? ''}` : '')).join('+');
    // where every corner is, in one number: a part merged into a larger body (a crown in the case metal) still shows when it changes size
    const at = o.geometry.attributes.position.array; let sum = 0;
    for (let i = 0; i < at.length; i += 3) sum += Math.abs(at[i]) + 2 * Math.abs(at[i + 1]) + 3 * Math.abs(at[i + 2]);
    let spread = 0;
    if (o.isInstancedMesh && o.instanceMatrix) { const m = o.instanceMatrix.array; for (let i = 0; i < o.count * 16; i++) spread += Math.abs(m[i]) * ((i % 16) + 1); }
    lines.push(`${partOf(o) ?? ''}|${o.userData.detail ?? ''}|${o.geometry.attributes.position.count}|${o.isInstancedMesh ? o.count : 1}|${[box.min.x, box.min.y, box.min.z, box.max.x, box.max.y, box.max.z].map(r).join(',')}|c${Math.round(sum * 4) / 4}${spread ? `i${Math.round(spread * 4) / 4}` : ''}|${mats}`);
  });
  watch.dispose();
  return lines.sort();
}
// ---------- picking (end) ----------

/** Joins still meshes that share a material, so a few hundred parts cost a few dozen draw calls. */
function mergeStill(group) {
  group.updateMatrixWorld(true);
  const inverse = group.matrixWorld.clone().invert();
  const buckets = new Map(), inner = [];
  const visit = (o) => {
    for (const child of [...o.children]) {
      if (child.userData.moving) { inner.push(child); continue; }
      if (child.isMesh && !child.isInstancedMesh && !child.material.transparent) {
        const g = child.geometry.index ? child.geometry.toNonIndexed() : child.geometry.clone();
        g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inverse, child.matrixWorld));
        const materials = [].concat(child.material);
        const groups = Array.isArray(child.material) && g.groups.length ? g.groups : [{ start: 0, count: g.attributes.position.count, materialIndex: 0 }];
        for (const part of groups) {
          const material = materials[part.materialIndex] ?? materials[0];
          const id = `${material.uuid}-${child.castShadow}-${child.receiveShadow}`;
          if (!buckets.has(id)) buckets.set(id, { material, cast: child.castShadow, receive: child.receiveShadow, parts: [] });
          buckets.get(id).parts.push([g, part.start, part.count, partOf(child)]);
        }
        if (!child.geometry.userData.shared) child.geometry.dispose();
        child.parent.remove(child);
      }
      visit(child);
    }
  };
  visit(group);
  for (const { material, cast, receive, parts } of buckets.values()) {
    const total = parts.reduce((s, p) => s + p[2], 0);
    const merged = new THREE.BufferGeometry();
    for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2]]) {
      const array = new Float32Array(total * size);
      let at = 0;
      for (const [g, start, count] of parts) {
        const attr = g.attributes[name];
        if (attr) array.set(attr.array.subarray(start * size, (start + count) * size), at);
        at += count * size;
      }
      merged.setAttribute(name, new THREE.BufferAttribute(array, size));
    }
    const m = mesh(group, merged, material, { cast, receive });
    m.userData.merged = true;
    // picking: which run of vertices is which part
    const runs = []; let v0 = 0;
    for (const [, , count, key] of parts) { const last = runs.at(-1); if (last && last[2] === key) last[1] += count; else runs.push([v0, count, key]); v0 += count; }
    m.userData.parts = runs;
  }
  for (const child of inner) if (!child.isMesh) mergeStill(child);
}

/* ───────────────────────── movement ───────────────────────── */

const RUBY = { color: '#b80f42', metalness: 0.3, roughness: 0.04, clearcoat: 1, emissive: '#3a0010' };

function jeweller(kit, rich = true) {
  // a plain movement: steel screws, jewels pressed into the bridge with no gold setting
  const ruby = kit.physical(RUBY), chaton = rich ? kit.metal('#f2cc7a', 'polished') : kit.metal('#b9bcc4', 'satin'), blued = rich ? kit.metal('#2448b8', 'polished', { roughness: 0.13 }) : kit.metal('#dfe1e6', 'polished'), seat = kit.metal('#d9dbe0', rich ? 'polished' : 'satin');
  return {
    ruby, chaton, blued,
    jewel(parent, x, y, z, r, gold = chaton) {
      // a polished sink around the chaton, a shadowed gap around the stone
      mesh(parent, lathe([[r * 2.45, -0.02], [r * 2.3, 0.1], [r * 2.05, -0.06], [r * 1.9, -0.2]], 40), seat, { position: [x, y, z] });
      mesh(parent, lathe([[r * 1.9, -0.25], [r * 1.86, 0.1], [r * 1.6, 0.27], [r * 1.28, 0.2], [r * 1.2, 0.0]], 40), gold, { position: [x, y, z] });
      mesh(parent, new THREE.RingGeometry(r * 0.98, r * 1.22, 40), kit.dark, { position: [x, y, z + 0.015] });
      mesh(parent, lathe([[r * 1.08, 0], [r * 0.95, 0.19], [r * 0.62, 0.27], [r * 0.3, 0.17], [0.01, 0.1]], 40), ruby, { position: [x, y, z] });
    },
    screw(parent, x, y, z, r, turn = 0) {
      mesh(parent, lathe([[r * 1.42, -0.2], [r * 1.36, 0.03], [r * 1.12, 0.06], [r * 1.02, -0.02]], 32), seat, { position: [x, y, z] });
      const head = new THREE.Group(); head.position.set(x, y, z); head.rotation.z = turn; parent.add(head);
      const half = (s) => { const h = new THREE.Shape(); const w = r * 0.14, a = Math.asin(w / r); h.absarc(0, 0, r, s > 0 ? a : Math.PI + a, s > 0 ? Math.PI - a : TAU - a, false); h.closePath(); return h; };
      for (const s of [1, -1]) mesh(head, slab(half(s), r * 0.6, r * 0.22, 24, 2), blued);
      mesh(head, new THREE.CircleGeometry(r * 0.95, 24), kit.dark, { position: [0, 0, 0.02] });
    },
  };
}

function wheelMaker(kit, parent) {
  const steel = kit.metal('#d7d9de', 'polished');
  return (x, y, z, r, teeth, spokes, mat) => {
    const w = moving(parent); w.position.set(x, y, z);
    mesh(w, slab(gearShape(r, teeth, spokes), 0.3, 0.05, 20), mat, { position: [0, 0, -0.3] });
    mesh(w, lathe([[r * 0.8, 0.005], [r * 0.83, 0.06], [r * 0.86, 0.005]], 96), mat);
    mesh(w, slab(gearShape(Math.max(0.55, r * 0.2), 10, 0), 0.6, 0.06), steel, { position: [0, 0, -0.1] });
    mesh(w, lathe([[0.34, 0], [0.3, 0.75], [0.12, 0.85], [0.01, 0.86]], 20), steel);
    return w;
  };
}

/** Mainspring barrel with its open lid, so the coiled spring shows. */
function barrel(kit, parent, x, y, z, R, mats, jewels) {
  const g = moving(parent); g.position.set(x, y, z);
  mesh(g, slab(gearShape(R, Math.round(R * 14), 0), 0.35, 0.05, 20), mats.wheel, { position: [0, 0, -0.7] });
  mesh(g, slab(annulus(R * 0.82, R * 0.91), 0.9, 0.1), mats.wheel, { position: [0, 0, -0.45] });
  mesh(g, new THREE.CircleGeometry(R * 0.82, 64), kit.dark, { position: [0, 0, -0.34] });
  const spiral = [];
  for (let i = 0; i <= 620; i++) { const t = (i / 620) * TAU * 10, r = R * (0.18 + 0.62 * (i / 620) ** 1.2); spiral.push(new Vector3(r * Math.cos(t), r * Math.sin(t), 0)); }
  mesh(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(spiral), 900, 0.07, 5), kit.metal('#a7adbd', 'satin'), { position: [0, 0, -0.18] });
  const lid = circleShape(0, 0, R * 0.9);
  for (let k = 0; k < 4; k++) {
    const t0 = (k / 4) * TAU + 0.11, t1 = t0 + TAU / 4 - 0.22, h = new THREE.Path();
    h.absarc(0, 0, R * 0.74, t0, t1, false); h.quadraticCurveTo(R * 0.16 * Math.cos((t0 + t1) / 2 + 0.6), R * 0.16 * Math.sin((t0 + t1) / 2 + 0.6), R * 0.74 * Math.cos(t0), R * 0.74 * Math.sin(t0));
    lid.holes.push(h);
  }
  mesh(g, slab(lid, 0.3, 0.09), mats.lid, { position: [0, 0, 0.35] });
  mesh(g, slab(gearShape(R * 0.26, 24, 0), 0.3, 0.06), mats.lid, { position: [0, 0, 0.62] });
  jewels.screw(g, 0, 0, 0.98, R * 0.1, 0.7);
  return g;
}

function balanceAssembly(kit, parent, r) {
  const group = moving(parent), wheel = moving(group);
  const gold = kit.metal('#ecc574', 'polished', { roughness: 0.1 });
  mesh(wheel, new THREE.TorusGeometry(r, r * 0.07, 12, 96), gold);
  for (let k = 0; k < 3; k++) mesh(wheel, slab(capsule(0, 0, ...clock(r, k * 120 + 30), r * 0.13, r * 0.085), 0.22, 0.05), gold, { position: [0, 0, -0.11] });
  for (let k = 0; k < 16; k++) mesh(wheel, new THREE.SphereGeometry(r * 0.055, 12, 8), gold, { position: [...clock(r * 1.05, k * 22.5 + 8), 0] });
  const pts = [];
  for (let i = 0; i <= 520; i++) { const t = (i / 520) * TAU * 8, rr = r * (0.13 + 0.62 * (i / 520)); pts.push(new Vector3(rr * Math.cos(t), rr * Math.sin(t), 0)); }
  const spring = mesh(group, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 800, 0.028, 5), kit.metal('#5878d0', 'satin'), { cast: false, position: [0, 0, 0.28] });
  spring.userData.moving = true;
  mesh(wheel, lathe([[r * 0.14, 0], [r * 0.13, 0.45], [r * 0.05, 0.55], [0.01, 0.56]], 24), kit.metal('#dfe2e8', 'polished'));
  wheel.rotation.z = 0.8;
  return {
    group,
    tick(t, beats) {
      const a = Math.sin(t * Math.PI * beats) * 3.6;
      wheel.rotation.z = 0.8 + a;
      spring.rotation.z = a * 0.14;
      spring.scale.set(1 + a * 0.016, 1 + a * 0.016, 1);
    },
  };
}

function palletFork(kit, parent, escape, balance, z, size, jewels) {
  const pallet = new THREE.Group();
  const px = lerp(escape[0], balance[0], 0.42), py = lerp(escape[1], balance[1], 0.42);
  pallet.position.set(px, py, z); parent.add(pallet);
  const aim = Math.atan2(balance[1] - py, balance[0] - px);
  const fork = moving(pallet); fork.rotation.z = aim;
  const steel = kit.metal('#d7d9de', 'polished');
  for (const [x1, y1, w] of [[size * 0.17, 0, 0.42], [-size * 0.08, size * 0.085, 0.34], [-size * 0.08, -size * 0.085, 0.34]]) mesh(fork, slab(capsule(0, 0, x1, y1, w, w * 0.6), 0.22, 0.05), steel);
  for (const s of [1, -1]) mesh(fork, new THREE.BoxGeometry(0.55, 0.22, 0.3), jewels.ruby, { position: [-size * 0.09, s * size * 0.092, 0.1] });
  jewels.jewel(parent, px, py, z + 0.35, size * 0.028);
  return { fork, aim };
}

/**
 * The finished back of a mechanical movement, seen through a display back. Face at z = 0.
 */
function backMovement(kit, bag, { R, depth, gilt, auto, vph, engraved, rotorTint = '', decor = 'decorated' }) {
  const rich = decor !== 'plain'; // plain: as the factory supplies it, brushed bridges, steel screws, jewels pressed straight in; decorated: stripes, pearling, blued screws, gold settings
  const g = new THREE.Group();
  const geneva = texture(bag, stripesCanvas(), { repeat: 0.85 });
  geneva.rotation = 0.62;
  const tone = gilt ? '#e6c27a' : '#cdd0d6';
  let bridge = rich ? kit.physical({ color: tone, metalness: 1, roughness: 0.44, roughnessMap: geneva, anisotropy: 0.5, anisotropyRotation: 0.62 }) : kit.metal(mixHex(tone, '#8d9098', 0.3), 'bead');
  if (engraved) bridge = engrave(bag, bridge, engraved, 'tile', 6.5);
  const plate = rich ? kit.physical({ color: tone, metalness: 1, roughness: 0.5, roughnessMap: texture(bag, perlageCanvas(), { repeat: 1.7 }) }) : kit.metal(mixHex(tone, '#8d9098', 0.42), 'bead');
  const anglage = rich ? kit.metal(gilt ? '#ffe0a0' : '#eef0f4', 'polished') : bridge; // no polished bevels on a plain movement
  const brass = kit.metal('#e0b765', 'satin');
  const jewels = jeweller(kit, rich), wheel = wheelMaker(kit, g);
  const P = (x, y) => [x * R, y * R];
  const bar = P(0.1, 0.5), centre = P(0, 0), third = P(0.45, -0.05), fourth = P(0.28, -0.46), escape = P(-0.04, -0.6), balance = P(-0.45, -0.3);
  const zWheel = -Math.min(1.5, depth * 0.45), zBridge = -0.15;
  mesh(g, slab(circleShape(0, 0, R), 0.8, 0.2, 96), [plate, anglage], { position: [0, 0, -depth - 0.3] });
  mesh(g, slab(annulus(R * 0.91, R * 0.99), 0.6, 0.14, 96), [plate, anglage], { position: [0, 0, -1.2] });
  barrel(kit, g, ...bar, zWheel - 0.2, R * 0.38, { wheel: brass, lid: bridge }, jewels);
  const w3 = wheel(...third, zWheel + 0.1, R * 0.27, 60, 5, brass);
  const w4 = wheel(...fourth, zWheel - 0.2, R * 0.25, 56, 5, brass);
  const we = wheel(...escape, zWheel + 0.25, R * 0.135, 15, 4, anglage);
  const pallet = palletFork(kit, g, escape, balance, zWheel + 0.45, R, jewels);
  const part = (shape, z, h) => mesh(g, slab(shape, h, 0.16, 40, 2), [bridge, anglage], { position: [0, 0, z - h] });
  const plateShape = (points, z) => { const s = new THREE.Shape(); s.moveTo(points[0][0] * R, points[0][1] * R); for (let i = 1; i < points.length; i += 2) s.quadraticCurveTo(points[i][0] * R, points[i][1] * R, points[i + 1][0] * R, points[i + 1][1] * R); part(s, z, 0.9); };
  plateShape([[-0.9, 0.3], [-0.72, 0.9], [0, 0.95], [0.72, 0.9], [0.9, 0.3], [0.5, 0.2], [0.05, 0.2], [-0.45, 0.16], [-0.9, 0.3]], zBridge);
  plateShape([[0.93, 0.21], [1.02, -0.25], [0.72, -0.62], [0.45, -0.5], [0.3, -0.18], [0.12, 0.06], [-0.14, 0.04], [0.3, 0.3], [0.93, 0.21]], zBridge - 0.1);
  plateShape([[0.66, -0.68], [0.3, -1.0], [-0.14, -0.93], [-0.14, -0.68], [0.02, -0.52], [0.2, -0.32], [0.38, -0.46], [0.5, -0.62], [0.66, -0.68]], zBridge - 0.05);
  const jz = zBridge + 0.03;
  for (const p of [third, centre, fourth, escape]) jewels.jewel(g, ...p, jz, R * 0.042);
  jewels.jewel(g, ...bar, jz, R * 0.07);
  [[-0.82, 0.46], [0.68, 0.64], [0.9, 0.12], [0.62, -0.65], [-0.55, 0.55]].forEach(([x, y], i) => jewels.screw(g, x * R, y * R, jz, R * 0.052, i * 1.3 + 0.4));
  const bal = balanceAssembly(kit, g, R * 0.34);
  bal.group.position.set(...balance, zWheel + 0.55);
  const cockFrom = P(-0.92, 0.06);
  part(capsule(...cockFrom, ...balance, R * 0.19, R * 0.11), zBridge + 0.3, 0.6);
  jewels.jewel(g, ...balance, zBridge + 0.36, R * 0.036);
  jewels.screw(g, ...cockFrom, zBridge + 0.36, R * 0.055, 0.2);
  let rotor = null;
  if (auto) {
    rotor = moving(g); rotor.position.z = 0.75; rotor.userData.rotor = R; // personal3d.js lays a mark on the weight of the rotor
    const sector = (r1, r0) => { const s = new THREE.Shape(); s.absarc(0, 0, r1, Math.PI * 1.03, Math.PI * 1.97, false); s.absarc(0, 0, r0, Math.PI * 1.97, Math.PI * 1.03, true); s.closePath(); return s; };
    const half = sector(R * 0.96, R * 0.17);
    const own = decor === 'custom-rotor', rim = own ? 0.7 : 0.77; // the client's own rotor: openworked into three arms, a broad weight in gold
    if (own) for (let k = 0; k < 3; k++) { const t0 = Math.PI * (1.12 + k * 0.265), t1 = t0 + Math.PI * 0.21, h = new THREE.Path(); h.absarc(0, 0, R * 0.64, t0, t1, false); h.absarc(0, 0, R * 0.32, t1, t0, true); h.closePath(); half.holes.push(h); }
    mesh(rotor, slab(half, 0.55, 0.16, 64), [rotorTint ? kit.physical({ color: rotorTint, metalness: 0.85, roughness: 0.35 }) : bridge, anglage]); // free design: the rotor in any colour
    mesh(rotor, slab(sector(R * 0.96, R * rim), 0.55, 0.2, 64), [kit.metal(rich ? '#dcb869' : mixHex(tone, '#8d9098', 0.35), rich ? 'brushed-round' : 'bead'), anglage], { position: [0, 0, 0.35] });
    mesh(rotor, slab(circleShape(0, 0, R * 0.19), 0.6, 0.18), [bridge, anglage], { position: [0, 0, 0.15] });
    jewels.screw(rotor, 0, 0, 0.8, R * 0.075, 0.9);
  }
  g.userData.tick = (t) => {
    const beats = (vph || 21600) / 3600, step = Math.floor(t * beats);
    bal.tick(t, beats);
    we.rotation.z = -step * (TAU / 30);
    pallet.fork.rotation.z = pallet.aim + (step % 2 ? 0.13 : -0.13);
    w4.rotation.z = (-t * TAU) / 60;
    w3.rotation.z = (t * TAU) / 450;
    if (rotor) rotor.rotation.z = Math.sin(t * 0.55) * 0.9 + 0.3;
  };
  return g;
}

/** The tools of this file that movement3d.js builds with, so its surfaces are the watch's own. */
const movementTools = () => ({ THREE, mesh, slab, lathe, moving, texture, normalsFrom, canvas, cached, noise, gearShape, mixHex, engrave, jeweller, wheelMaker, balanceAssembly, palletFork, perlageCanvas, brushCanvas, speckNormal, SANS });

/**
 * The openworked movement seen from the front: the dial of a skeleton watch. Radius R is the
 * opening, faces descend from z = 0: scrollwork or bridges, then wheels, then the main plate.
 */
function skeletonMovement(kit, bag, { R, d, vph, engraved, closed, seed = 11 }) {
  const g = new THREE.Group();
  const palette = { rhodium: ['#c4c8d0', '#f1f3f7'], gilt: ['#e9ae4e', '#ffdc94'], rose: ['#e09c76', '#ffcdb0'], black: ['#3a3c42', '#8d9098'], blue: ['#1f3f9a', '#6f93e8'] };
  const [tone, bright] = palette[d.bridgeColor] ?? (/^#[0-9a-f]{6}$/i.test(d.bridgeColor ?? '') ? [d.bridgeColor, mixHex(d.bridgeColor, '#ffffff', 0.45)] : palette.rhodium); // free design: bridges in any colour
  const scroll = d.bridgeStyle === 'scroll';
  const finish = { grained: { roughness: 0.4, anisotropy: 0.6 }, frosted: { roughness: 0.55 }, polished: { roughness: 0.14 } }[d.bridgeFinish] ?? { roughness: 0.4 };
  let face = kit.physical({
    color: tone, metalness: 1, ...finish,
    roughnessMap: d.bridgeFinish === 'grained' ? texture(bag, brushCanvas('h'), { repeat: 1.4 }) : null,
    normalMap: d.bridgeFinish === 'frosted' ? texture(bag, speckNormal(), { repeat: 3.4 }) : null,
  });
  const plain = face;
  if (engraved || scroll) face = engrave(bag, face, engraved || 'scroll', 'tile', 5);
  const anglage = kit.metal(bright, 'polished', { roughness: 0.09 });
  const plate = kit.physical({ color: mixHex(tone, '#24262c', 0.62), metalness: 1, roughness: 0.45, roughnessMap: texture(bag, perlageCanvas(), { repeat: 1.9 }) });
  const plateEdge = kit.metal(mixHex(tone, '#50525a', 0.3), 'satin');
  const brass = kit.metal('#dca94e', 'satin', { roughness: 0.28 }), steel = kit.metal('#c9ccd4', 'satin');
  const jewels = jeweller(kit), wheel = wheelMaker(kit, g);
  const P = (x, y) => [x * R, y * R];
  const bar = P(-0.47, 0.19), centre = P(0, 0), third = P(0.45, 0.1), fourth = P(0.52, -0.34), escape = P(0.33, -0.55), balance = P(-0.04, -0.54);
  const bR = R * 0.33;
  const part = (shape, z, h, mats = [face, anglage], bevel = 0.27) => mesh(g, slab(shape, h, bevel, 40, 2), mats, { position: [0, 0, z - h] });

  // under a solid back a dark floor closes the depth; with a sapphire back one sees right through
  if (closed) mesh(g, new THREE.CircleGeometry(R * 1.01, 128), kit.physical({ color: '#0b0a09', metalness: 0.6, roughness: 0.6 }), { position: [0, 0, -4.4] });
  // main plate: rim and struts
  part(annulus(R * 0.9, R * 1.02), -2.6, 0.9, [plate, plateEdge]);
  for (const [from, to, w] of [[centre, bar, 0.16], [bar, P(-0.8, 0.55), 0.1], [bar, P(-0.9, -0.25), 0.1], [centre, third, 0.12], [third, P(0.95, 0.15), 0.1], [centre, P(0.35, 0.86), 0.09], [centre, P(-0.3, 0.9), 0.08], [third, fourth, 0.09], [fourth, P(0.82, -0.52), 0.1], [escape, P(0.5, -0.84), 0.09], [centre, P(-0.66, -0.68), 0.09], [bar, centre, 0.1]]) part(capsule(...from, ...to, w * R, w * R * 0.8), -3.0, 0.7, [plate, plateEdge]);
  for (const [p, r] of [[centre, 0.17], [third, 0.11], [fourth, 0.11], [escape, 0.09]]) { part(circleShape(...p, r * R), -2.9, 0.8, [plate, plateEdge]); jewels.jewel(g, ...p, -2.85, R * 0.028); }
  // a deeper layer of fine wheels gives the eye something behind the front train
  for (const [p, r, teeth, mat] of [[P(0.2, 0.52), 0.25, 64, steel], [P(-0.22, -0.2), 0.2, 48, brass], [P(0.72, -0.1), 0.18, 40, steel], [P(-0.66, -0.42), 0.2, 44, steel]]) wheel(...p, -2.35, r * R, teeth, 6, mat);

  // the train
  barrel(kit, g, ...bar, -1.55, bR, { wheel: steel, lid: kit.metal('#d4d6db', 'brushed-round') }, jewels);
  wheel(bar[0] + bR * 0.98, bar[1] + bR * 0.55, -1.0, R * 0.11, 28, 4, steel);
  const wc = wheel(...centre, -1.95, R * 0.34, 80, 5, brass);
  const w3 = wheel(...third, -1.55, R * 0.27, 66, 5, brass);
  const w4 = wheel(...fourth, -1.85, R * 0.22, 54, 5, brass);
  const we = wheel(...escape, -1.35, R * 0.13, 15, 4, steel);
  const pallet = palletFork(kit, g, escape, balance, -1.25, R, jewels);
  // the balance, at six and fully open
  const bal = balanceAssembly(kit, g, R * 0.29);
  bal.group.position.set(...balance, -0.95);
  mesh(g, slab(annulus(R * 0.33, R * 0.37, ...balance), 0.7, 0.2, 96, 2), [face, anglage], { position: [0, 0, -1.55] });

  if (scroll) {
    const stems = [
      [[P(-0.93, 0.18), P(-0.72, 0.5), bar, P(-0.3, -0.06), centre], 0.085, 0.07],
      [[P(0.93, 0.22), P(0.66, 0.12), third, P(0.2, -0.04), centre], 0.085, 0.07],
      [[P(0.05, 0.95), P(-0.1, 0.66), P(0.12, 0.4), P(0.02, 0.18), centre], 0.07, 0.065],
      [[P(0.82, -0.52), fourth, P(0.3, -0.26), centre], 0.075, 0.055],
      [[P(0.24, -0.94), P(0.44, -0.72), escape, fourth], 0.065, 0.05],
      [[P(-0.82, -0.47), P(-0.55, -0.34), P(-0.3, -0.18), centre], 0.075, 0.06],
    ];
    const keep = [[balance[0], balance[1], R * 0.36], [bar[0], bar[1], R * 0.2]];
    const curls = scrollwork(R, stems, keep, seed);
    const chased = engrave(bag, plain, engraved || 'scroll', 'strip');
    const wallMat = kit.metal(mixHex(tone, '#3a2c18', 0.35), 'satin');
    curls.forEach(({ pts, w0, w1 }, i) => {
      const z = -0.32 - (i % 4) * 0.09 - (i >= stems.length ? 0.14 : 0), stem = i < stems.length;
      const [top, bevel, wall] = carvedRibbon(pts, (t) => lerp(w0, w1, t), z, 0.62, 0.3, stem ? 0 : 3);
      mesh(g, top, chased); mesh(g, bevel, anglage); mesh(g, wall, wallMat);
      // each curl closes on a polished bead, as a chaser leaves it
      const eye = pts.at(-1), er = w1 * (stem ? 0.75 : 0.98);
      mesh(g, lathe([[er, z - 0.62], [er, z - 0.12], [er * 0.86, z + 0.06], [er * 0.5, z + 0.2], [0.01, z + 0.24]], 28), anglage, { position: [eye.x, eye.y, 0] });
      if (i >= stems.length && i % 5 === 0) jewels.jewel(g, eye.x, eye.y, z + 0.2, Math.max(0.3, w1 * 0.4));
    });
    part(annulus(R * 0.93, R * 1.01), -0.3, 0.7);
  } else {
    // architectural openwork: tapered bridges joined by circular arcs
    const arm = (points, widths, z = -0.25, h = 0.75) => {
      const curve = new THREE.SplineCurve(points.map((p) => new Vector2(...p)));
      part(ribbon(curve.getPoints(48), (t) => { const k = t * (widths.length - 1); return lerp(widths[Math.floor(k)], widths[Math.min(widths.length - 1, Math.floor(k) + 1)], k % 1) * R; }), z, h);
      for (const [p, w] of [[points[0], widths[0]], [points.at(-1), widths.at(-1)]]) part(circleShape(...p, (w * R) / 2 * 1.15), z + 0.02, h);
    };
    arm([P(-0.86, 0.42), P(-0.62, 0.4), bar, P(-0.2, 0.06), centre], [0.17, 0.08, 0.2, 0.08, 0.2]);
    arm([P(0.92, 0.26), P(0.66, 0.2), third, P(0.2, 0.0), centre], [0.17, 0.08, 0.13, 0.08, 0.2], -0.3);
    arm([P(0.84, -0.46), fourth, P(0.42, -0.44), escape], [0.16, 0.11, 0.06, 0.1], -0.4);
    arm([P(0.3, 0.9), P(0.12, 0.55), P(0.02, 0.25), centre], [0.13, 0.06, 0.06, 0.12], -0.45);
    arm([P(-0.42, 0.85), P(-0.2, 0.6), P(0.12, 0.55), P(0.55, 0.72)], [0.11, 0.05, 0.05, 0.11], -0.55, 0.6);
    for (const [p, r] of [[bar, 0.37], [third, 0.2]]) part(annulus(r * R * 0.9, r * R, ...p), -0.55, 0.5, [face, anglage], 0.12);
  }
  // cock holding the balance, with rubies and blued screws where the eye expects them
  const cockFrom = P(-0.74, -0.6);
  part(ribbon(new THREE.SplineCurve([new Vector2(...cockFrom), new Vector2(...P(-0.38, -0.66)), new Vector2(...balance)]).getPoints(30), (t) => lerp(0.17, 0.08, t) * R), 0.02, 0.55);
  part(circleShape(...balance, R * 0.075), 0.06, 0.55);
  jewels.jewel(g, ...balance, 0.12, R * 0.034);
  jewels.screw(g, ...cockFrom, 0.08, R * 0.052, 0.3);
  for (const [x, y] of [bar, third, fourth]) if (!(x === bar[0] && y === bar[1])) { part(circleShape(x, y, R * 0.085), 0.02, 0.6); jewels.jewel(g, x, y, 0.08, R * 0.038); }
  [[-0.82, 0.45], [0.86, 0.3], [0.8, -0.46], [0.3, 0.86], [-0.4, 0.83]].forEach(([x, y], i) => { part(circleShape(x * R, y * R, R * 0.075), -0.05, 0.6); jewels.screw(g, x * R, y * R, 0.02, R * 0.043, i * 1.7 + 0.5); });
  // centre pinion boss
  part(gearShape(R * 0.14, 40, 0), 0.05, 0.4, [brass, anglage], 0.06);

  g.userData.tick = (t) => {
    const beats = (vph || 21600) / 3600, step = Math.floor(t * beats);
    bal.tick(t, beats);
    we.rotation.z = -step * (TAU / 30);
    pallet.fork.rotation.z = pallet.aim + (step % 2 ? 0.13 : -0.13);
    w4.rotation.z = (-t * TAU) / 60;
    w3.rotation.z = (t * TAU) / 450;
    wc.rotation.z = (-t * TAU) / 3600;
  };
  return g;
}

/* ───────────────────────── dial ───────────────────────── */

/** How strongly the dial's height sheet is read when only an engraved artwork needs one: a relief stands higher than a cut is deep. */
const p3dArtStrength = (list) => (list.some((p) => p.kind === 'art' && p.technique === 'relief') ? 3.4 : list.some((p) => p.kind === 'art' && p.ink) ? 2.6 : 1.6);

const dialBaseColor = (d) => dialGround(d) ?? (d.dialFinish === 'mop' ? mixHex(d.dialColor, '#f6f3f0', 0.42)
  : d.lume !== 'none' && d.lumeDial === 'full' && d.dialFinish !== 'skeleton' ? glowOf(d.lume)[0]
  : d.dialFinish === 'meteorite' ? mixHex(d.dialColor, '#a7a9ad', 0.55)
    : d.dialFinish === 'stone' ? { onyx: '#08080a', lapis: '#14307e', malachite: '#0f6b48' }[d.dialArt] ?? d.dialColor
      : d.dialFinish === 'marquetry' ? { straw: mixHex(d.dialColor, '#e6c173', 0.55), wood: '#6b3d1f' }[d.dialArt] ?? mixHex(d.dialColor, '#7a4a24', 0.6)
        : d.dialColor);

/** Paints the dial face. Drawing units are mm, origin at the centre, y down. */
function dialTextures(info, bag, size) {
  const { d, a, b, ink, c, shaped, edge, occupiedPrint, skeleton, ownRing } = info;
  const R = Math.max(a, b), k = size / (2 * R);
  const make = () => { const cv = canvas(size), x = cv.getContext('2d'); x.setTransform(k, 0, 0, k, size / 2, size / 2); return [cv, x]; };
  const [color, x] = make();
  const all = (fill) => { x.fillStyle = fill; x.fillRect(-R, -R, 2 * R, 2 * R); };
  const base = dialBaseColor(d);
  all(base);
  let height = null, hx = null, rough = null, strength = 0;
  const needHeight = (s) => { [height, hx] = make(); hx.fillStyle = '#808080'; hx.fillRect(-R, -R, 2 * R, 2 * R); strength = s; };
  const r = noise(2024);
  const field = a * 0.64;
  const clipField = (ctx, outside) => { ctx.beginPath(); if (outside) ctx.rect(-R, -R, 2 * R, 2 * R); if (shaped) ctx.rect(-field, -b * 0.62, field * 2, b * 1.24); else ctx.arc(0, 0, field, 0, TAU); ctx.clip('evenodd'); };
  const relief = (paint) => { paint(hx, 'height'); paint(x, 'color'); };
  const pyramids = (step, turn) => {
    const n = Math.ceil((R * 1.5) / step);
    relief((ctx, kind) => {
      ctx.save(); clipField(ctx, false); ctx.rotate(turn);
      for (let i = -n; i < n; i++) for (let j = -n; j < n; j++) {
        const x0 = i * step, y0 = j * step, m = [x0 + step / 2, y0 + step / 2];
        [[[x0, y0], [x0 + step, y0], 190, 0.13], [[x0 + step, y0], [x0 + step, y0 + step], 150, -0.1], [[x0 + step, y0 + step], [x0, y0 + step], 80, -0.16], [[x0, y0 + step], [x0, y0], 120, 0.06]].forEach(([p, q, v, l]) => {
          ctx.fillStyle = kind === 'height' ? `rgb(${v},${v},${v})` : l > 0 ? `rgba(255,255,255,${l})` : `rgba(0,0,0,${-l})`;
          ctx.beginPath(); ctx.moveTo(...p); ctx.lineTo(...q); ctx.lineTo(...m); ctx.fill();
        });
      }
      ctx.restore();
    });
  };
  const flutes = (inside, count, wobble) => relief((ctx, kind) => {
    ctx.save(); if (!inside) clipField(ctx, true);
    for (let i = 0; i < count; i++) {
      const t = (i / count) * TAU;
      for (const [style, off] of kind === 'height' ? [['#d0d0d0', 0], ['#404040', 0.5]] : [['rgba(255,255,255,.14)', 0], ['rgba(0,0,0,.2)', 0.5]]) {
        ctx.strokeStyle = style; ctx.lineWidth = 0.19; ctx.beginPath();
        for (let q = 0; q <= 60; q++) { const rr = (inside ? 0.4 : field * 0.9) + (q / 60) * R * 1.4, tt = t + off * (TAU / count) + Math.sin(q * wobble) * 0.014; if (q) ctx.lineTo(rr * Math.cos(tt), rr * Math.sin(tt)); else ctx.moveTo(rr * Math.cos(tt), rr * Math.sin(tt)); }
        ctx.stroke();
      }
    }
    ctx.restore();
  });
  const waves = () => relief((ctx, kind) => {
    for (let y = -R; y < R; y += 0.55) for (const [style, off] of kind === 'height' ? [['#d8d8d8', 0], ['#383838', 0.27]] : [['rgba(255,255,255,.16)', 0], ['rgba(0,0,0,.22)', 0.27]]) {
      ctx.strokeStyle = style; ctx.lineWidth = 0.22; ctx.beginPath();
      for (let px = -R; px <= R; px += 0.25) { const py = y + off + Math.sin(px * 1.15) * 0.55; if (px === -R) ctx.moveTo(px, py); else ctx.lineTo(px, py); }
      ctx.stroke();
    }
  });
  const basket = () => relief((ctx, kind) => {
    const s = 1.5;
    for (let i = -R; i < R; i += s) for (let j = -R; j < R; j += s) {
      const across = (Math.round((i + R) / s) + Math.round((j + R) / s)) % 2;
      for (let q = 0; q < 3; q++) {
        const o = (q * s) / 3, w = s / 3 - 0.07;
        const g = across ? ctx.createLinearGradient(0, j + o, 0, j + o + w) : ctx.createLinearGradient(i + o, 0, i + o + w, 0);
        const stops = kind === 'height' ? ['#333', '#eee', '#333'] : ['rgba(0,0,0,.25)', 'rgba(255,255,255,.2)', 'rgba(0,0,0,.25)'];
        g.addColorStop(0, stops[0]); g.addColorStop(0.5, stops[1]); g.addColorStop(1, stops[2]);
        ctx.fillStyle = g; if (across) ctx.fillRect(i, j + o, s - 0.05, w); else ctx.fillRect(i + o, j, w, s - 0.05);
      }
    }
  });
  const ringLine = (rr, w) => relief((ctx, kind) => { ctx.strokeStyle = kind === 'height' ? '#ffffff' : 'rgba(255,255,255,.5)'; ctx.lineWidth = w; ctx.beginPath(); if (shaped) ctx.rect(-field - 0.2, -b * 0.62 - 0.2, field * 2 + 0.4, b * 1.24 + 0.4); else ctx.arc(0, 0, rr, 0, TAU); ctx.stroke(); });

  if (d.dialFinish === 'gradient') {
    // fumé: bright at the centre, falling to near black at the rim
    const fume = x.createRadialGradient(0, 0, 0, 0, 0, R * 1.04);
    fume.addColorStop(0, mixHex(base, '#ffffff', 0.22)); fume.addColorStop(0.38, base); fume.addColorStop(0.72, mixHex(base, '#000000', 0.5)); fume.addColorStop(1, mixHex(base, '#000000', 0.9));
    all(fume);
  }
  if (d.dialFinish === 'sunburst') {
    const gain = 0.35 + 0.65 * lumaOf(base);
    for (let i = 0; i < 5200; i++) {
      const t = r() * TAU, v = r() > 0.5;
      x.strokeStyle = v ? `rgba(255,255,255,${(0.015 + r() * 0.05) * gain})` : `rgba(0,0,0,${0.02 + r() * 0.08})`;
      x.lineWidth = 0.015 + r() * 0.05;
      x.beginPath(); x.moveTo(0, 0); x.lineTo(Math.cos(t) * R * 1.5, Math.sin(t) * R * 1.5); x.stroke();
    }
  }
  const art = d.dialFinish === 'guilloche' || (d.dialFinish === 'enamel' && d.dialArt === 'flinque') ? d.dialArt : null;
  if (art) {
    // how the pattern is cut: pressed is shallow, machine-cut crisp, hand-turned on a rose engine deeper (the drawing shows the same three)
    const cutBy = d.patternMake !== 'auto' ? d.patternMake : { standard: 'stamped', haute: 'hand' }[d.quality] ?? 'cnc';
    needHeight(d.dialFinish === 'enamel' ? 1.2 : 3.2);
    info.cut = { stamped: 0.45, hand: 1.6 }[cutBy] ?? 1;
    const step = Math.max(0.62, a * 0.05);
    if (art === 'barleycorn') flutes(true, 120, 1.25);
    else if (art === 'wave') waves();
    else if (art === 'basketweave') basket();
    else if (art === 'flinque') flutes(true, 90, 0.0001);
    else { pyramids(step, Math.PI / 4); flutes(false, 150, 1.9); ringLine(field * 1.02, 0.34); }
  }
  if (d.dialFinish === 'meteorite') {
    needHeight(2.0);
    // Widmanstätten lamellae: interlocking bands in three crystal directions
    const count = Math.round(R * R * 2.6);
    for (let i = 0; i < count; i++) {
      const t = rad([14, 71, 128][Math.floor(r() * 3)] + (r() - 0.5) * 5), len = 1.2 + r() ** 2 * R * 0.95, w = 0.09 + r() ** 2 * 0.7;
      const cx = (r() * 2 - 1) * R, cy = (r() * 2 - 1) * R, v = r();
      const paint = (ctx, style, edgeStyle) => {
        ctx.save(); ctx.translate(cx, cy); ctx.rotate(t);
        ctx.beginPath(); ctx.moveTo(-len / 2, 0); ctx.lineTo(-len * 0.3, -w / 2); ctx.lineTo(len * 0.42, -w * 0.42); ctx.lineTo(len / 2, w * 0.15); ctx.lineTo(len * 0.2, w / 2); ctx.lineTo(-len * 0.35, w * 0.45); ctx.closePath();
        ctx.fillStyle = style; ctx.fill(); ctx.lineWidth = 0.055; ctx.strokeStyle = edgeStyle; ctx.stroke(); ctx.restore();
      };
      paint(x, v > 0.55 ? `rgba(245,246,250,${0.1 + r() * 0.38})` : `rgba(30,32,40,${0.08 + r() * 0.32})`, 'rgba(20,22,28,.3)');
      const h = Math.floor(96 + r() * 70);
      paint(hx, `rgb(${h},${h},${h})`, '#555');
    }
    rough = height;
  }
  if (d.dialFinish === 'matte') {
    needHeight(1.2);
    const speck = speckCanvas();
    hx.globalAlpha = 0.5; for (let i = -R; i < R; i += 7) for (let j = -R; j < R; j += 7) hx.drawImage(speck, i, j, 7, 7);
    x.globalAlpha = 0.05; for (let i = -R; i < R; i += 9) for (let j = -R; j < R; j += 9) x.drawImage(speck, i, j, 9, 9);
    x.globalAlpha = 1;
  }
  if (d.dialFinish === 'mop') {
    const hues = ['255,170,205', '150,232,232', '255,238,175', '190,180,255', '185,245,205', '255,255,255'];
    for (let i = 0; i < 420; i++) {
      const cx = (r() * 2 - 1) * R, cy = (r() * 2 - 1) * R, rx = 0.4 + r() ** 2 * R * 0.55, hue = hues[Math.floor(r() * hues.length)];
      x.save(); x.translate(cx, cy); x.rotate(-0.55 + Math.sin(cx * 0.21 + cy * 0.13) * 0.7 + r() * 0.3); x.scale(1, 0.16 + r() * 0.25);
      const g = x.createRadialGradient(0, 0, 0, 0, 0, rx);
      g.addColorStop(0, `rgba(${hue},${0.2 + r() * 0.42})`); g.addColorStop(1, `rgba(${hue},0)`);
      x.fillStyle = g; x.beginPath(); x.arc(0, 0, rx, 0, TAU); x.fill(); x.restore();
    }
    for (let i = 0; i < 60; i++) {
      const y = -R + r() * 2 * R, x0 = -R + r() * R * 1.4, len = R * (0.2 + r() * 0.9);
      x.strokeStyle = r() > 0.35 ? `rgba(255,255,255,${0.08 + r() * 0.22})` : `rgba(90,80,130,${0.05 + r() * 0.1})`; x.lineWidth = 0.08 + r() * 0.4; x.lineCap = 'round';
      x.beginPath(); x.moveTo(x0, y); x.bezierCurveTo(x0 + len * 0.3, y - 1 - r() * 1.6, x0 + len * 0.6, y + r() * 1.6 - 0.4, x0 + len, y - r() * 1.2); x.stroke();
    }
  }
  const blob = (rgba, n, size0, squash = 0.5) => { for (let i = 0; i < n; i++) { const px = (r() * 2 - 1) * R, py = (r() * 2 - 1) * R, rr = size0 * (0.2 + r()); x.save(); x.translate(px, py); x.rotate(r() * TAU); x.scale(1, squash); const g = x.createRadialGradient(0, 0, 0, 0, 0, rr); g.addColorStop(0, `rgba(${rgba},${0.15 + r() * 0.5})`); g.addColorStop(1, `rgba(${rgba},0)`); x.fillStyle = g; x.beginPath(); x.arc(0, 0, rr, 0, TAU); x.fill(); x.restore(); } };
  if (d.dialFinish === 'stone') {
    if (d.dialArt === 'lapis') { blob('4,8,40', 260, a * 0.25); blob('70,120,220', 160, a * 0.2); blob('200,210,235', 40, a * 0.07); for (let i = 0; i < 1400; i++) { x.fillStyle = `rgba(222,180,90,${r()})`; x.beginPath(); x.arc((r() * 2 - 1) * R, (r() * 2 - 1) * R, r() ** 3 * 0.17 + 0.02, 0, TAU); x.fill(); } }
    else if (d.dialArt === 'malachite') {
      for (let n = 0; n < 9; n++) {
        const cx = (r() * 2 - 1) * R * 1.3, cy = (r() * 2 - 1) * R * 1.3, phase = r() * TAU;
        for (let q = 0.3; q < R * 1.2; q += 0.18 + r() * 0.5) { x.strokeStyle = r() > 0.5 ? `rgba(140,225,170,${0.12 + r() * 0.4})` : `rgba(0,35,22,${0.2 + r() * 0.5})`; x.lineWidth = 0.08 + r() * 0.45; x.beginPath(); for (let i = 0; i <= 80; i++) { const t = (i / 80) * TAU, rr = q * (1 + 0.12 * Math.sin(3 * t + phase) + 0.05 * Math.sin(7 * t)); if (i) x.lineTo(cx + rr * Math.cos(t), cy + rr * Math.sin(t)); else x.moveTo(cx + rr, cy); } x.stroke(); }
      }
    } else if (d.dialArt === 'onyx') { blob('40,40,48', 50, a * 0.4, 0.2); }
    else { blob('255,255,255', 90, a * 0.3, 0.25); blob('0,0,0', 90, a * 0.3, 0.25); }
  }
  if (d.dialFinish === 'marquetry') {
    needHeight(1.0);
    if (d.dialArt === 'wood') {
      for (let i = 0; i < 520; i++) { const y = -R + r() * 2 * R, amp = r() * 0.8, f = 0.12 + r() * 0.2; x.strokeStyle = r() > 0.5 ? `rgba(30,12,2,${0.1 + r() * 0.45})` : `rgba(230,170,100,${0.05 + r() * 0.25})`; x.lineWidth = 0.04 + r() ** 2 * 0.4; x.beginPath(); for (let px = -R; px <= R; px += 0.6) { const py = y + Math.sin(px * f + y * 0.4) * amp; if (px === -R) x.moveTo(px, py); else x.lineTo(px, py); } x.stroke(); }
    } else {
      // straw: a star of strips, each catching the light its own way
      for (let k2 = 0; k2 < 12; k2++) {
        x.save(); hx.save();
        for (const ctx of [x, hx]) { ctx.rotate((k2 / 12) * TAU); ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, R * 1.5, -Math.PI / 12, Math.PI / 12); ctx.closePath(); ctx.clip(); }
        for (let y = -R; y < R; y += 0.42) { const l = (r() - 0.5) * 0.55 + (k2 % 2 ? 0.12 : -0.08); x.fillStyle = l > 0 ? `rgba(255,244,200,${l})` : `rgba(70,40,0,${-l})`; x.fillRect(0, y, R * 1.5, 0.4); const gg = hx.createLinearGradient(0, y, 0, y + 0.42); gg.addColorStop(0, '#444'); gg.addColorStop(0.5, '#ccc'); gg.addColorStop(1, '#444'); hx.fillStyle = gg; hx.fillRect(0, y, R * 1.5, 0.42); }
        x.restore(); hx.restore();
      }
    }
  }
  if (d.dialFinish === 'enamel' && (d.dialArt === 'cloisonne' || d.dialArt === 'champleve')) {
    needHeight(2.4);
    const fields = ['#0d4f7a', '#0f6a50', '#7a1430', '#c7912f', '#1b2a70', '#3f8fa0'];
    const curls = scrollwork(a * 0.66, [[[[-a * 0.5, -a * 0.2], [-a * 0.2, a * 0.1], [a * 0.1, -a * 0.05], [a * 0.5, a * 0.25]], 0.05, 0.03]], [], 23);
    curls.forEach(({ pts, w0 }, i) => {
      const path = (ctx) => { ctx.beginPath(); pts.forEach((p, j) => (j ? ctx.lineTo(p.x, -p.y) : ctx.moveTo(p.x, -p.y))); };
      x.fillStyle = fields[i % fields.length]; path(x); x.closePath(); x.fill();
      for (const [ctx, style] of [[x, d.dialArt === 'champleve' ? '#d9b568' : '#f0cf80'], [hx, '#ffffff']]) { ctx.strokeStyle = style; ctx.lineWidth = d.dialArt === 'champleve' ? w0 * 0.55 : 0.2; ctx.lineCap = 'round'; path(ctx); ctx.stroke(); }
    });
  }

  // free design: the dial artwork (any drawing or picture) is part of the dial itself: over the finish, under everything printed or applied
  if (info.free?.some((p) => p.kind === 'art')) {
    if (!height && info.free.some((p) => p.kind === 'art' && ['engraving', 'relief', 'laser'].includes(p.technique))) needHeight(p3dArtStrength(info.free));
    paintArt(x, hx, null, info.free, { a, b, shaped, dialBase: base });
    info.art = true;
  }
  // darkening under the rehaut, where the light cannot reach
  if (!skeleton && !shaped) {
    const g = x.createRadialGradient(0, 0, a * 0.72, 0, 0, a * 1.02);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.3)');
    all(g);
  }

  // printing. Mirrored into a metalness mask: ink is not metal.
  const [mask, mx] = make();
  mx.fillStyle = '#fff'; mx.fillRect(-R, -R, 2 * R, 2 * R);
  if (info.art) paintArt(canvas(4).getContext('2d'), null, mx, info.free, { a, b, shaped, dialBase: base });
  const both = (paint) => { for (const [ctx, style] of [[x, ink], [mx, '#000']]) { ctx.save(); ctx.fillStyle = style; ctx.strokeStyle = style; paint(ctx); ctx.restore(); } };
  both((ctx) => {
    if (!ownRing) for (let i = 0; i < 300; i++) {
      const deg = i * 1.2, major = i % 25 === 0, minute = i % 5 === 0;
      if (!minute && (d.quality === 'standard' || d.markers === 'none')) continue;
      if (d.markers === 'none' && !major) continue;
      const e = edge(deg) - 0.3, len = major ? 1.15 : minute ? 0.85 : 0.45;
      const [p, q] = clock(e, deg), [s, t] = clock(e - len, deg);
      ctx.lineWidth = major ? 0.16 : minute ? 0.09 : 0.05; ctx.globalAlpha = ctx === mx ? 1 : minute ? 0.92 : 0.6;
      ctx.beginPath(); ctx.moveTo(p, -q); ctx.lineTo(s, -t); ctx.stroke();
    }
    const circle = (inset, w) => { ctx.lineWidth = w; ctx.beginPath(); if (shaped) ctx.roundRect(-a + inset, -b + inset, 2 * (a - inset), 2 * (b - inset), Math.max(0.2, a * 0.14 - inset)); else ctx.arc(0, 0, a - inset, 0, TAU); ctx.stroke(); };
    if (/roman|breguet/.test(d.markers) && !ownRing) for (const inset of [0.3, 1.2]) circle(inset, 0.055);
    if (d.dialLayout === 'sector') {
      circle(a * 0.22, 0.09); circle(a * 0.52, 0.09);
      for (let i = 0; i < 12; i++) { const [p, q] = clock(a - 1.3, i * 30), [s, t] = clock(a * 0.48, i * 30); ctx.lineWidth = i % 3 ? 0.05 : 0.14; ctx.beginPath(); ctx.moveTo(p, -q); ctx.lineTo(s, -t); ctx.stroke(); }
    }
    ctx.globalAlpha = ctx === mx ? 1 : 0.9; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const print = (y, text, sizeMm, spacing = 0.16, weight = 500) => {
      ctx.font = `${weight} ${sizeMm}px ${SANS}`;
      if ('letterSpacing' in ctx) ctx.letterSpacing = `${spacing}px`;
      ctx.fillText(text, spacing / 2, y);
    };
    const word = { automatic: 'AUTOMATIC', manual: 'HAND WOUND', quartz: 'QUARTZ', solar: 'SOLAR' }[c.type] ?? '';
    const ownAt6 = derive(d).personal.marks.some((p) => p.ok && p.view === 'front' && p.y > 0 && p.place !== 'bezel'); // the client's mark takes the place of the house print
    if (!occupiedPrint && !ownAt6 && word && d.quality !== 'standard' && !/cloisonne|champleve/.test(d.dialFinish === 'enamel' ? d.dialArt : '')) {
      const y = (shaped ? b : a) * 0.39;
      // free design: each printed line can be removed or reworded (details.js texts), exactly as in the flat drawing
      const mv = textOf(d, 'dialMovement', c), wr = textOf(d, 'dialWater', c);
      const line1 = mv.standard ? mv.text : word, line2 = wr.standard ? wr.text : (d.waterResistance >= 100 ? `${d.waterResistance} m` : '');
      if (line1) print(y, line1, Math.max(0.95, a * 0.068));
      if (line2) print(y + a * 0.11, line2, Math.max(0.95, a * 0.072), 0.08, 400);
    }
  });
  const out = { map: texture(bag, color, { srgb: true, wrap: false }), mask: texture(bag, mask, { wrap: false }) };
  if (height) out.normal = texture(bag, normalsFrom(height, strength * (size / 2048)), { wrap: false });
  if (rough && out.normal) out.rough = texture(bag, rough, { wrap: false });
  return out;
}

/** Maps flat geometry (x, y in mm) onto a square texture spanning [-R, R]. */
function planarUV(geometry, R) {
  const p = geometry.attributes.position, uv = geometry.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / (2 * R) + 0.5, p.getY(i) / (2 * R) + 0.5);
  uv.needsUpdate = true;
  return geometry;
}

/** The two travelling fans of light that only a sunray-brushed dial has. */
function sunray(material, uniform) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSun = uniform;
    shader.fragmentShader = `uniform float uSun;\n${shader.fragmentShader}`.replace('#include <map_fragment>', `#include <map_fragment>
      {
        vec2 q = vMapUv - 0.5;
        float ang = atan(q.y, q.x) - uSun;
        float fan = pow(abs(cos(ang)), 7.0);
        float wide = pow(abs(cos(ang)), 2.0);
        float rr = smoothstep(0.0, 0.09, length(q));
        float grain = 1.0 + 0.09 * sin(ang * 733.0) * sin(ang * 291.0);
        float k = mix(1.0, (0.42 + 0.55 * wide + 1.55 * fan) * grain, rr);
        diffuseColor.rgb *= k;
        diffuseColor.rgb += vec3(0.022) * fan * rr;
      }`);
  };
  material.customProgramCacheKey = () => 'sunray';
}

/* ───────────────────────── chapter ring and indices ───────────────────────── */

const RING_TONES = openTones({ silver: '#dcd7c8', gilt: '#d4ad5c', black: '#0b0b0d', white: '#f1e8d2', blue: '#10286a', green: '#0b4a31', red: '#6d1020', burgundy: '#5a0f22' }); // free design: a '#rrggbb' key is that colour itself
const INK_TONES = openTones({ silver: '#e4e6ea', gilt: '#f0c468', black: '#121215', white: '#f4f1e8', blue: '#2547b0' });

/** A raised ring carrying the hours, printed minute track and gilded edges. Returns its ink colour. */
function chapterRing({ root, kit, bag, shape, a, b, width, tone, z, thickness, arc, texSize }) {
  const hex = RING_TONES[tone] ?? (/^#[0-9a-f]{6}$/i.test(tone) ? tone : RING_TONES.silver);
  const R = Math.max(a, b), cv = canvas(texSize), x = cv.getContext('2d'), k = texSize / (2 * R);
  x.setTransform(k, 0, 0, k, texSize / 2, texSize / 2);
  x.fillStyle = hex; x.fillRect(-R, -R, 2 * R, 2 * R);
  const light = lumaOf(hex) > 0.5;
  const ink = light ? '#141417' : '#e9c878';
  x.strokeStyle = ink;
  const inner = a - width;
  const shaped = shape !== 'round';
  const edgeAt = (deg) => (shaped ? Math.min(a / Math.abs(Math.sin(rad(deg)) || 1e-9), b / Math.abs(Math.cos(rad(deg)) || 1e-9)) : a);
  // a railway minute track round the outside
  for (const inset of [0.35, Math.min(1.15, width * 0.28)]) { x.lineWidth = 0.08; x.beginPath(); if (shaped) x.roundRect(-a + inset, -b + inset, 2 * (a - inset), 2 * (b - inset), Math.max(0.2, a * 0.14 - inset)); else x.arc(0, 0, a - inset, 0, TAU); x.stroke(); }
  for (let i = 0; i < 60; i++) {
    const deg = i * 6, e = edgeAt(deg), [p, q] = clock(e - 0.35, deg), [s, t] = clock(e - Math.min(1.15, width * 0.28), deg);
    x.lineWidth = i % 5 ? 0.09 : 0.28; x.beginPath(); x.moveTo(p, -q); x.lineTo(s, -t); x.stroke();
  }
  const dullMetal = tone === 'silver' || tone === 'gilt';
  const material = kit.physical({ map: texture(bag, cv, { srgb: true, wrap: false }), metalness: dullMetal ? 0.55 : 0, roughness: dullMetal ? 0.36 : 0.3, clearcoat: dullMetal ? 0.2 : 0.9, clearcoatRoughness: 0.08, envMapIntensity: light ? 0.75 : 0.6 });
  const edge = kit.metal(GOLD.test(kit.caseKey) ? kit.color : '#e4e7ee', 'polished');
  const ringShape = () => {
    const from = rad(90 - 100), to = rad(90 + 100); // the arc spans a little past nine and three
    if (arc) { const s = new THREE.Shape(); s.absarc(0, 0, a, from, to, false); s.absarc(0, 0, inner, to, from, true); s.closePath(); return s; }
    const s = shapeFrom(outline(shape, a, b, a * 0.14));
    s.holes.push(new THREE.Path(outline(shape, inner, b - width, Math.max(0.5, a * 0.14 - width)).reverse()));
    return s;
  };
  const g = new THREE.ExtrudeGeometry(ringShape(), { depth: thickness, bevelEnabled: false, curveSegments: 128 });
  planarUV(g, R);
  mesh(root, g, [material, edge], { position: [0, 0, z - thickness] });
  const rim = (rx, ry, tube) => {
    if (arc) { mesh(root, new THREE.TorusGeometry(rx, tube, 12, 160, rad(200)), edge, { position: [0, 0, z] }).rotation.z = rad(-10); return; }
    const pts = outline(shape, rx, ry, a * 0.14).map((p) => new Vector3(p.x, p.y, z));
    mesh(root, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 256, tube, 10, true), edge);
  };
  rim(inner, b - width, 0.2);
  rim(a - 0.06, b - 0.06, 0.12);
  if (arc) for (const s of [1, -1]) mesh(root, slab(capsule(s * inner * Math.sin(rad(100)), inner * Math.cos(rad(100)), s * a * Math.sin(rad(100)), a * Math.cos(rad(100)), 0.45), 0.45, 0.15), edge, { position: [0, 0, z - 0.25] });
  return { ink, light };
}

/** Applied roman numerals built from tapered bars with serifs. */
function romanNumeral(g, text, height, material) {
  const H = height, thick = H * 0.15, thin = H * 0.065, adv = { I: H * 0.24, V: H * 0.62, X: H * 0.62 };
  const total = [...text].reduce((s, ch) => s + adv[ch], 0);
  let x = -total / 2;
  const bar = (x0, x1, w) => mesh(g, slab(shapeFrom([[x0 - w / 2, H / 2], [x0 + w / 2, H / 2], [x1 + w / 2, -H / 2], [x1 - w / 2, -H / 2]]), 0.34, 0.08), material);
  const serif = (cx, cy, w) => mesh(g, new THREE.BoxGeometry(w, H * 0.055, 0.34), material, { position: [cx, cy, 0.17] });
  for (const ch of text) {
    const c = x + adv[ch] / 2, half = adv[ch] * 0.37;
    if (ch === 'I') { bar(c, c, thick); for (const s of [1, -1]) serif(c, (s * H) / 2, H * 0.25); }
    else if (ch === 'V') { bar(c - half, c, thick); bar(c + half, c, thin); serif(c - half, H / 2, H * 0.25); serif(c + half, H / 2, H * 0.19); }
    else { bar(c - half, c + half, thick); bar(c + half, c - half, thin); for (const [p, q] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) serif(c + p * half, (q * H) / 2, H * 0.22); }
    x += adv[ch];
  }
}

/** Raised numeral from a typeface outline, `size` mm tall. */
function numeral(g, text, size, material, font = SERIF, weight = '700') {
  const geo = new THREE.ExtrudeGeometry(glyphShapes(text, font, weight), { depth: 0.2 / size, bevelEnabled: true, bevelThickness: 0.11 / size, bevelSize: 0.045 / size, bevelOffset: -0.02 / size, bevelSegments: 2 });
  geo.scale(size, size, size);
  return mesh(g, geo, material, { position: [0, 0, 0.1] });
}

function buildIndices(o) {
  const { d, x, c, a, b, shaped, edge, root, kit, mats, subs, date, oh, ring, dark } = o;
  const gemIndices = d.gemSetting === 'indices' && d.gem !== 'none';
  if (d.markers === 'none' && !gemIndices) return;
  const occupied = new Set(subs.map((s) => s.pos));
  if (date) occupied.add(dateHour(d) ?? c.datePos);
  if (oh) occupied.add(d.crownPosition === '9' ? 3 : 9);
  for (const spot of o.spots ?? []) occupied.add(spot);
  const lumeMat = d.lume !== 'none' ? kit.physical({ color: glowOf(d.lume)[0], roughness: 0.6, emissive: glowOf(d.lume)[1] }) : null;
  const paint = lumeMat ?? kit.physical({ color: '#f2efe6', roughness: 0.4, clearcoat: 1 });
  const lightGround = ring ? ring.light : !dark;
  const tone = d.markerColor === 'auto' ? null : d.markerColor;
  const painted = (hex) => kit.physical({ color: hex, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.05 });
  const solidMat = tone === 'silver' ? kit.metal('#e4e7ee', 'polished')
    : tone === 'gilt' ? kit.metal('#f0c668', 'polished')
      : tone ? painted(INK_TONES[tone])
        : lightGround ? (d.handColor === 'gold' ? kit.metal('#e0ad4c', 'polished') : d.handColor === 'blued' && !ring ? mats.base : painted('#141418'))
          : d.handColor === 'gold' || GOLD.test(d.caseMaterial) ? kit.metal('#f0c668', 'polished') : kit.metal('#e4e7ee', 'polished');
  // printed markers lie flat in ink; on a sandwich dial they are slots showing the plate below
  const cut = markerMakeOf(d) === 'cutout', flat = (d.markerMake === 'printed' || cut) && !ring && !gemIndices;
  const flatMat = !flat ? null : cut ? (lumeMat ?? painted(dark ? '#e9e4d2' : '#17181b')) : tone === 'silver' ? painted('#d9dce2') : tone === 'gilt' ? painted('#d9b565') : tone ? painted(INK_TONES[tone]) : painted(lightGround ? '#141418' : '#f1efe8');
  const reach = Math.min(a, b);
  const z = ring ? o.z : 0.02;
  const metalMat = flatMat ?? solidMat;
  // hour numerals: the colour rule of the drawing (hourmarks.js numeralPaint), so a numeral is never one colour in Front and another in 3D
  const skelDial = d.dialFinish === 'skeleton', pale = skelDial ? Boolean(ring?.light) : lightGround;
  const NP = numeralPaint(d, { dark: !pale, skel: skelDial, paleGround: pale, pave: d.gemSetting === 'pave' && d.gem !== 'none' && !skelDial, ink: pale ? '#1b1b20' : '#eeeade', cutInk: cut ? mixHex(dialBaseColor(d), lumaOf(dialBaseColor(d)) <= 0.55 ? '#ffffff' : '#000000', lumaOf(dialBaseColor(d)) <= 0.55 ? 0.35 : 0.5) : null });
  const numMat = !NP.metal ? (cut && lumeMat ? lumeMat : painted(NP.hex))
    : NP.hex === '#d8b566' || NP.hex === '#dcbc72' ? kit.metal('#f0c668', 'polished') : NP.hex === '#d5d8de' ? kit.metal('#e4e7ee', 'polished') : NP.hex === '#3a5294' && d.handColor === 'blued' ? mats.base : painted(NP.hex);
  const group = (px, py, turn) => { const g = new THREE.Group(); g.position.set(px, py, flat ? z - (cut ? 0.02 : 0) : z); g.rotation.z = -rad(turn); if (flat) g.scale.z = 0.06; root.add(g); return g; };
  /** Faceted applied baton, long axis y, centred. */
  const baton = (g, w, len, x0 = 0) => {
    const h = Math.min(0.55, w * 1.1), hl = len / 2, t = Math.min(w * 0.75, len * 0.2);
    const base = [[x0 - w, -hl, 0], [x0 + w, -hl, 0], [x0 + w, hl, 0], [x0 - w, hl, 0]];
    const up = base.map(([px, py]) => [px, py, h * 0.55]);
    const r0 = [x0, -hl + t, h], r1 = [x0, hl - t, h];
    const tris = [];
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; tris.push([base[i], base[j], up[j]], [base[i], up[j], up[i]]); }
    tris.push([up[0], up[1], r0], [up[1], up[2], r1], [up[1], r1, r0], [up[2], up[3], r1], [up[3], up[0], r0], [up[3], r0, r1]);
    mesh(g, facets(tris), metalMat);
  };
  const roman = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
  const hourStones = [];
  // hour numerals: where each stands and the one height they share come from hourmarks.js, exactly as in the drawing
  const HL = hourLayout(d, x, { ring: ring ? { width: ring.width } : null, pave: d.gemSetting === 'pave' && d.gem !== 'none' && d.dialFinish !== 'skeleton', clear: d.dialFinish === 'skeleton',
    skip: [...(o.spots ?? []), ...(o.skip12 ? [12] : []), ...(ring?.arc ? [4, 5, 6, 7, 8] : [])] });
  for (let h = 0; h < 12; h++) {
    if (occupied.has(h || 12)) continue;
    if (h === 0 && o.skip12) continue; // the client's mark stands at 12
    const deg = h * 30;
    if (ring?.arc && h >= 4 && h <= 8) continue;
    const corner = shaped ? Math.min((a - 0.2) / Math.abs(Math.sin(rad(deg)) || 1e-9), (b - 0.9) / Math.abs(Math.cos(rad(deg)) || 1e-9), a * 1.45) : edge(deg);
    if (gemIndices) {
      const size = Math.max(0.5, d.gemSize / 2);
      const [px, py] = clock(corner - (ring ? ring.width * 0.6 : 2.2), deg);
      // a polished collet with four claws over the girdle
      const collet = kit.metal(GOLD.test(d.caseMaterial) ? kit.color : '#e4e7ee', 'polished');
      mesh(root, lathe([[size * 1.3, 0], [size * 1.22, 0.3], [size * 1.04, 0.38], [size * 0.98, 0.2]], 40), collet, { position: [px, py, z] });
      for (let k = 0; k < 4; k++) mesh(root, new THREE.SphereGeometry(size * 0.2, 12, 8), collet, { position: [px + size * 0.98 * Math.cos(k * Math.PI / 2 + rad(deg) + 0.785), py + size * 0.98 * Math.sin(k * Math.PI / 2 + rad(deg) + 0.785), z + 0.42] });
      hourStones.push({ p: [px, py, z + 0.36], s: size });
      continue;
    }
    if (/arabic|breguet|roman|hebrew/.test(d.markers) || ring) {
      const isRoman = d.markers === 'roman', hebrew = d.markers === 'hebrew';
      const ringSpace = ring ? ring.width - Math.min(1.15, ring.width * 0.28) - 0.35 : 0;
      if (ring && (d.markers === 'batons' || d.markers === 'dots')) {
        const [px, py] = clock(corner - Math.min(1.15, ring.width * 0.28) - ringSpace * 0.5 - 0.1, deg);
        const g = group(px, py, deg);
        if (d.markers === 'dots') mesh(g, lathe([[ringSpace * 0.26, 0], [ringSpace * 0.22, 0.3], [0.01, 0.42]], 32), metalMat);
        else for (const off of h === 0 ? [-0.55, 0.55] : [0]) baton(g, 0.34, ringSpace * 0.72, off);
        continue;
      }
      const hm = HL.marks.find((q) => q.h === h);
      if (!hm) continue; // left out whole, as in the drawing
      const size = HL.cap, px = hm.x, py = -hm.y;
      const tag = (g) => { g.userData.hour = { hour: hm.hour, cap: size, w: hm.w, turn: hm.turn, paint: NP.hex, metal: NP.metal, shown: `#${numMat.color.getHexString()}` }; return g; }; // read back by hourCensus: the scene itself says where each numeral stands
      if (isRoman) romanNumeral(tag(group(px, py, deg > 90 && deg < 270 ? deg - 180 : deg)), roman[h], size, numMat);
      else {
        // letters and figures stand upright, never turned with the hour
        const font = hebrew ? HEBREW_SERIF : d.markers === 'breguet' ? 'breguet' : SERIF;
        const m = numeral(tag(group(px, py, 0)), hebrew ? HEBREW[h] : String(h || 12), size, numMat, font);
        if (d.markers === 'arabic-raised' || (d.markers === 'arabic' && d.markerMake === 'applied' && !flat)) m.scale.z = 2.2;
        if (lumeMat && !shaped && !ring) { const [u, v] = clock(edge(deg) - 1.7, deg); mesh(root, new THREE.SphereGeometry(0.27, 16, 8, 0, TAU, 0, Math.PI / 2).rotateX(Math.PI / 2), lumeMat, { position: [u, v, z] }); }
      }
    } else if (d.markers === 'dots') {
      const [px, py] = clock(corner - 1.55 - a * 0.082, deg);
      const g = group(px, py, deg);
      const plot = (shape) => {
        mesh(g, slab(shapeFrom(shape.getPoints(48)), 0.45, 0.14), metalMat);
        mesh(g, slab(shapeFrom(shape.getPoints(48).map((p) => p.clone().multiplyScalar(0.76))), 0.2, 0.06), paint, { position: [0, 0, 0.34] });
      };
      if (h === 0) plot(shapeFrom([[-a * 0.11, a * 0.085], [a * 0.11, a * 0.085], [0, -a * 0.13]]));
      else if (h % 3 === 0) plot(shapeFrom([[-a * 0.048, -a * 0.1], [a * 0.048, -a * 0.1], [a * 0.048, a * 0.1], [-a * 0.048, a * 0.1]]));
      else plot(circleShape(0, 0, a * 0.077));
    } else {
      const len = Math.min(reach * 0.2, corner * 0.23), w = Math.max(0.42, a * 0.032);
      const [px, py] = clock(corner - 1.75 - len / 2, deg);
      const g = group(px, py, deg);
      for (const off of h === 0 ? [-w * 1.35, w * 1.35] : [0]) {
        baton(g, w, len, off);
        if (lumeMat && !cut) mesh(g, new THREE.BoxGeometry(w * 0.6, len * 0.42, 0.14), lumeMat, { position: [off, -len * 0.08, Math.min(0.55, w * 1.1) + 0.02] });
      }
      if (lumeMat) { const [u, v] = clock(edge(deg) - 0.75, deg); mesh(root, new THREE.SphereGeometry(0.2, 12, 8), lumeMat, { position: [u, v, z] }); }
    }
  }
  if (hourStones.length) setStones(root, brilliant(), gemMaterial(d, kit), hourStones);
}

/* ───────────────────────── hands ───────────────────────── */

function handMaterial(d, kit) {
  const tone = { silver: '#e4e7ee', gold: '#f0c672', black: '#1b1c22', blued: '#1f49c8', white: '#f4f2ea', 'blue-painted': '#2f62c8' }[d.handColor] ?? d.handColor; // free design: a '#rrggbb' is that colour itself
  const base = /^#/.test(d.handColor) ? kit.physical({ color: tone, metalness: 0.05, roughness: 0.34, clearcoat: 0.8 }) // any colour: lacquered hands
    : d.handColor === 'blue-painted' ? kit.physical({ color: tone, metalness: 0, roughness: 0.38, clearcoat: 0.6 }) // lacquer: one flat blue, no play of light
    : d.handColor === 'white' ? kit.physical({ color: tone, metalness: 0.1, roughness: 0.3, clearcoat: 1 })
    : d.handColor === 'black' ? kit.physical({ color: tone, metalness: 0.85, roughness: 0.18, clearcoat: 1 })
      : d.handColor === 'blued' ? kit.physical({ color: tone, metalness: 1, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.05 })
        : kit.metal(tone, 'polished', { roughness: 0.1 });
  const applied = d.handColor === 'gold' ? kit.metal('#f0c672', 'polished', { roughness: 0.08 })
    : GOLD.test(d.caseMaterial) && d.coating === 'none' ? kit.metal(kit.color, 'polished')
      : kit.metal('#e4e7ee', 'polished', { roughness: 0.08 });
  return { base, applied };
}

/** A hand pointing at 12, pivot at the origin: two polished facets meeting on a ridge. */
function makeHand({ kit, mats, style, length: L, width: w, hour, lume, tail, lumeHex = '', tipHex = '' }) {
  const g = new THREE.Group(); g.userData.moving = true;
  const lumeMat = lume && lume !== 'none' ? kit.physical({ color: lumeHex || glowOf(lume)[0], roughness: 0.55, emissive: lumeHex || glowOf(lume)[1] }) : null; // free design: the luminous fill in any colour
  if (tipHex) mesh(g, new THREE.BoxGeometry(Math.max(0.22, w * 0.34), L * 0.2, 0.06), kit.physical({ color: tipHex, metalness: 0.05, roughness: 0.4, clearcoat: 0.6 }), { position: [0, L * 0.87, 0.5] }); // free design: the lacquered tip
  const ring = (cy, rr, tube) => mesh(g, new THREE.TorusGeometry(rr, tube, 14, 64), mats.base, { position: [0, cy, 0.2] });
  const flat = (pts, holes = [], h = 0.32) => { const s = shapeFrom(pts); for (const q of holes) s.holes.push(new THREE.Path(q.map((p) => new Vector2(...p)))); mesh(g, slab(s, h, 0.12, 32, 2), mats.base); };
  if (style === 'breguet') {
    // the pomme hand: a slim blade through an off-centre ring near the tip
    const rr = w * (hour ? 1.55 : 1.45), cy = L * (hour ? 0.7 : 0.76);
    flat([[-w * 0.5, -2.8], [w * 0.5, -2.8], [w * 0.42, 0], [w * 0.2, cy - rr], [-w * 0.2, cy - rr], [-w * 0.42, 0]]);
    ring(cy, rr, w * 0.34);
    mesh(g, new THREE.CircleGeometry(rr * 0.34, 24), mats.base, { position: [rr * 0.32, cy, 0.2] });
    flat([[-w * 0.26, cy + rr * 0.9], [w * 0.26, cy + rr * 0.9], [0.02, L], [-0.02, L]]);
    return g;
  }
  if (style === 'cathedral') {
    const y0 = L * 0.16, y1 = L * (hour ? 0.78 : 0.72), hw = w * (hour ? 1.55 : 1.25);
    const lancet = (k) => [[0, y0 + (1 - k) * 1.4], [hw * k * 0.62, lerp(y0, y1, 0.28)], [hw * k, lerp(y0, y1, 0.62)], [hw * k * 0.6, lerp(y0, y1, 0.88)], [0, y1 - (1 - k) * 1.2], [-hw * k * 0.6, lerp(y0, y1, 0.88)], [-hw * k, lerp(y0, y1, 0.62)], [-hw * k * 0.62, lerp(y0, y1, 0.28)]];
    flat([[-w * 0.45, -2.8], [w * 0.45, -2.8], [w * 0.3, y0 + 0.3], [-w * 0.3, y0 + 0.3]]);
    flat(lancet(1), [lancet(0.7).reverse()]);
    if (lumeMat) mesh(g, new THREE.ShapeGeometry(shapeFrom(lancet(0.72))), lumeMat, { position: [0, 0, 0.08] });
    for (const t of [0.4, 0.66]) flat([[-hw * 0.9, lerp(y0, y1, t)], [hw * 0.9, lerp(y0, y1, t)], [hw * 0.9, lerp(y0, y1, t) + 0.22], [-hw * 0.9, lerp(y0, y1, t) + 0.22]]);
    flat([[-w * 0.3, y1 - 0.3], [w * 0.3, y1 - 0.3], [0.02, L], [-0.02, L]]);
    return g;
  }
  if (style === 'syringe') {
    const y1 = L * 0.74, hw = w * 0.82;
    flat([[-w * 0.4, -3], [w * 0.4, -3], [w * 0.32, L * 0.2], [-w * 0.32, L * 0.2]]);
    flat([[-hw, L * 0.2], [hw, L * 0.2], [hw, y1], [hw * 0.3, y1 + 0.9], [-hw * 0.3, y1 + 0.9], [-hw, y1]], [], 0.4);
    if (lumeMat) mesh(g, new THREE.BoxGeometry(hw * 1.1, y1 - L * 0.24, 0.1), lumeMat, { position: [0, (y1 + L * 0.2) / 2, 0.42] });
    flat([[-w * 0.16, y1 + 0.6], [w * 0.16, y1 + 0.6], [0.02, L], [-0.02, L]]);
    return g;
  }
  if (style === 'openworked') {
    const hw = w * 1.25;
    flat([[-w * 0.6, -3], [w * 0.6, -3], [hw, L * 0.72], [0, L], [-hw, L * 0.72]], [[[-w * 0.22, L * 0.14], [-hw * 0.66, L * 0.7], [0, L * 0.84], [hw * 0.66, L * 0.7], [w * 0.22, L * 0.14]]]);
    return g;
  }
  // [y, half width] stations from tail to tip
  let st;
  if (style === 'dauphine') st = [[-L * 0.18, w * 0.18], [-L * 0.1, w * 0.55], [L * 0.06, w * 1.15], [L * 0.5, w * 0.65], [L, 0.03]];
  else if (style === 'sword') st = [[-2.6, w * 0.45], [-1.2, w * 0.5], [0, w * 0.55], [L * 0.74, w * 1.08], [L * 0.78, w * 1.05], [L, 0.03]];
  else if (style === 'leaf') { st = [[-3, 0.45], [-2.3, 0.55], [-1.2, 0.2], [0, 0.34], [L * 0.14, 0.24]]; for (let i = 1; i <= 16; i++) { const t = i / 16; st.push([lerp(L * 0.14, L * 0.92, t), 0.14 + w * 0.68 * Math.sin(Math.PI * t ** 0.85) ** 1.3]); } st.push([L, 0.03]); }
  else if (style === 'mercedes') st = hour ? [[-3, w * 0.5], [0, w * 0.58], [L * 0.6 - w * 1.5, w * 0.62]] // studio light: the stem ends at the circle; the tip is built with it below
    : [[-3, w * 0.55], [0, w * 0.55], [L * 0.76, w * 0.8], [L * 0.86, w * 0.62], [L * 0.9, w * 0.6], [L, 0.03]];
  else if (style === 'needle') st = [[-tail, w * 1.1], [-tail * 0.5, w * 0.55], [0, w * 0.75], [L, 0.03]];
  else if (style === 'seconds') st = [[-tail, w * 2.1], [-tail * 0.62, w * 1.9], [-tail * 0.55, w * 0.9], [0, w], [L * 0.96, w * 0.45], [L, 0.02]];
  else if (style === 'gmt') st = [[-2.2, w * 0.8], [L * 0.8, w * 0.6], [L * 0.8, w * 3.6], [L, 0.03]];
  else st = [[-3, w * 0.68], [0, w * 0.64], [L - 0.5, w * 0.45], [L, w * 0.2]];
  const thin = style === 'needle' || style === 'seconds';
  const h = thin ? 0.11 : style === 'baton' ? 0.2 : Math.min(0.34, w * 0.34);
  // studio light (begin): the two facets of a hand never catch the same light, so one is a shade deeper; a hand that
  // carries lume is flat on top between two polished chamfers, and the lume lies in that channel
  const lumed = lumeMat && ['baton', 'sword', 'mercedes'].includes(style);
  const flatK = lumed ? 0.66 : 0;
  if (!mats.shade) { mats.shade = mats.base.clone(); mats.shade.color.multiplyScalar(0.55); kit.keep(mats.shade); }
  const tris = [], dim = [], sides = [];
  for (let i = 0; i < st.length - 1; i++) {
    const [y0, w0] = st[i], [y1, w1] = st[i + 1];
    for (const s of [-1, 1]) {
      const l0 = [s * w0, y0, 0.1], l1 = [s * w1, y1, 0.1], c0 = [s * w0 * flatK, y0, 0.1 + h], c1 = [s * w1 * flatK, y1, 0.1 + h];
      (s < 0 ? tris : dim).push([l0, l1, c1], [l0, c1, c0]);
      sides.push([l0, [s * w0, y0, -0.06], [s * w1, y1, -0.06]], [l0, [s * w1, y1, -0.06], l1]);
    }
    if (flatK) sides.push([[-w0 * flatK, y0, 0.1 + h], [w0 * flatK, y0, 0.1 + h], [w1 * flatK, y1, 0.1 + h]], [[-w0 * flatK, y0, 0.1 + h], [w1 * flatK, y1, 0.1 + h], [-w1 * flatK, y1, 0.1 + h]]);
  }
  const [y0, w0] = st[0];
  sides.push([[-w0, y0, 0.1], [0, y0, 0.1 + h], [w0, y0, 0.1]]);
  // along a curved hand each facet is one smooth surface: corners that meet share a normal
  const smoothed = (geo) => {
    const p = geo.attributes.position, nm = geo.attributes.normal, sum = new Map();
    const id = (i) => `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
    for (let i = 0; i < p.count; i++) { const k = id(i), a = sum.get(k) ?? [0, 0, 0]; a[0] += nm.getX(i); a[1] += nm.getY(i); a[2] += nm.getZ(i); sum.set(k, a); }
    for (let i = 0; i < p.count; i++) { const a = sum.get(id(i)), l = Math.hypot(...a) || 1; nm.setXYZ(i, a[0] / l, a[1] / l, a[2] / l); }
    return geo;
  };
  mesh(g, smoothed(facets(tris)), mats.base);
  mesh(g, facets(sides), mats.base);
  mesh(g, smoothed(facets(dim)), mats.shade);
  if (style === 'mercedes' && hour) {
    // one hand: stem, a circle divided in three, and a short pointed tip beyond it
    const rr = w * 1.5, cy = L * 0.6, rim = 0.3;
    mesh(g, slab(annulus(rr - rim, rr, 0, cy), 0.1 + h + 0.06, 0.08, 56, 2), mats.base, { position: [0, 0, -0.06] });
    if (lumeMat) mesh(g, new THREE.CircleGeometry(rr - rim * 0.6, 48), lumeMat, { position: [0, cy, 0.1 + h - 0.05] });
    for (const t of [60, 180, 300]) mesh(g, slab(capsule(0, cy, clock(rr - rim * 0.5, t)[0], cy + clock(rr - rim * 0.5, t)[1], 0.22), 0.1 + h + 0.04, 0.06), mats.base, { position: [0, 0, -0.06] });
    const tipFrom = cy + rr - 0.08, hw = w * 0.62;
    const tip = [[-hw, tipFrom], [hw, tipFrom], [hw * 0.9, lerp(tipFrom, L, 0.35)], [0, L], [-hw * 0.9, lerp(tipFrom, L, 0.35)]];
    mesh(g, slab(shapeFrom(tip), 0.1 + h + 0.06, 0.1, 8, 2), mats.base, { position: [0, 0, -0.06] });
    if (lumeMat) mesh(g, new THREE.ShapeGeometry(shapeFrom(tip.map(([x, y]) => [x * 0.6, lerp(y, (tipFrom + L) / 2, 0.3)]))), lumeMat, { position: [0, 0, 0.1 + h + 0.005] });
  }
  // studio light (end)
  if (style === 'seconds') mesh(g, lathe([[w * 3.6, -0.05], [w * 3.4, 0.2], [w * 1.6, 0.26], [0.01, 0.27]], 32), mats.base, { position: [0, -tail * 0.82, 0] });
  if (lumeMat && ['baton', 'sword', 'mercedes'].includes(style)) {
    const from = L * 0.26, to = style === 'mercedes' && hour ? L * 0.6 - w * 1.5 - 0.25 : L * (style === 'sword' ? 0.76 : 0.78);
    const widthAt = (y) => { for (let i = 1; i < st.length; i++) if (y <= st[i][0]) return lerp(st[i - 1][1], st[i][1], (y - st[i - 1][0]) / (st[i][0] - st[i - 1][0])); return 0; };
    mesh(g, slab(shapeFrom([[-widthAt(from) * 0.56, from], [widthAt(from) * 0.56, from], [widthAt(to) * 0.56, to], [-widthAt(to) * 0.56, to]]), 0.05, 0.02), lumeMat, { position: [0, 0, 0.1 + h - 0.035] }); // studio light: level with the chamfers' top edge, not a block laid on the hand
  }
  return g;
}

/* ───────────────────────── bezel, stones ───────────────────────── */

/**
 * Light is followed through the stone itself: it bends in at the facet it meets, bounces inside
 * off the pavilion wherever it strikes beyond the critical angle, and leaves split into colours.
 * What it carries out is the studio it finally escapes toward, so each facet is its own small
 * window, bright or black: the scintillation of a cut stone.
 */
function gemMaterial(d, kit, geometry = brilliant()) {
  const diamond = d.gem.includes('diamond');
  const planes = geometry.userData.planes;
  // absorption per unit of path, the colour the stone keeps back
  const soak = d.gem === 'sapphire' ? new Vector3(2.6, 1.5, 0.12) : d.gem === 'emerald' ? new Vector3(3.2, 0.22, 2.1) : d.gem === 'ruby' ? new Vector3(0.1, 3.4, 2.6) : new Vector3(0.012, 0.008, 0.004);
  const m = kit.physical({ color: '#ffffff', metalness: 1, roughness: 0, flatShading: true, side: THREE.FrontSide, envMapIntensity: diamond ? 3.8 : 3.4 });
  m.defines = { ...m.defines, GEM_N: planes.length };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uGemPlanes: { value: planes }, uGemSoak: { value: soak }, uGemSeat: { value: new Color(GOLD.test(kit.caseKey) ? kit.color : '#eceef2').multiplyScalar(0.85) }, uGemIor: { value: diamond ? 2.42 : 1.77 }, uGemFire: { value: diamond ? 0.05 : 0.02 } });
    shader.vertexShader = `varying vec3 vGemP; varying vec3 vGemEye; varying mat3 vGemM;\n${shader.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>
      {
        mat4 gm = modelMatrix;
        #ifdef USE_INSTANCING
          gm = modelMatrix * instanceMatrix;
        #endif
        vGemP = position; vGemEye = (inverse(gm) * vec4(cameraPosition, 1.0)).xyz; vGemM = mat3(gm);
      }`);
    shader.fragmentShader = shader.fragmentShader.replace('void main() {', `
      uniform vec4 uGemPlanes[GEM_N]; uniform vec3 uGemSoak, uGemSeat; uniform float uGemIor, uGemFire;
      varying vec3 vGemP; varying vec3 vGemEye; varying mat3 vGemM;
      #ifdef ENVMAP_TYPE_PMREM
      // light leaving through the underside meets the polished seat of the setting and is thrown back up
      vec3 gemSky(vec3 dir) {
        float under = smoothstep(0.05, -0.25, dir.z);
        vec3 up = vec3(dir.xy, abs(dir.z));
        vec3 sky = textureLod(envMap, envMapRotation * normalize(vGemM * up), roughnessToMip(mix(0.0, 0.35, under))).rgb;
        return (sky * mix(vec3(1.0), uGemSeat, under) + 0.035) * envMapIntensity;
      }
      float gemFresnel(float c, float ior) { float r = (ior - 1.0) / (ior + 1.0); r *= r; return r + (1.0 - r) * pow(1.0 - clamp(c, 0.0, 1.0), 5.0); }
      vec3 gemTrace() {
        vec3 rd = normalize(vGemP - vGemEye), n = vec3(0.0, 0.0, 1.0);
        float best = -1e9;
        for (int i = 0; i < GEM_N; i++) { float h = dot(uGemPlanes[i].xyz, vGemP) - uGemPlanes[i].w; if (h > best) { best = h; n = uGemPlanes[i].xyz; } }
        if (dot(n, rd) > 0.0) n = -n;
        float F = gemFresnel(dot(-rd, n), uGemIor);
        vec3 col = F * gemSky(reflect(rd, n));
        vec3 dir = refract(rd, n, 1.0 / uGemIor), pos = vGemP;
        float carry = 1.0 - F, path = 0.0;
        for (int b = 0; b < 6; b++) {
          float t = 1e9; vec3 m = n;
          for (int i = 0; i < GEM_N; i++) {
            float dn = dot(uGemPlanes[i].xyz, dir);
            if (dn > 1e-4) { float ti = (uGemPlanes[i].w - dot(uGemPlanes[i].xyz, pos)) / dn; if (ti < t) { t = ti; m = uGemPlanes[i].xyz; } }
          }
          t = max(t, 0.0); pos += dir * t; path += t;
          vec3 leave = refract(dir, -m, uGemIor);
          if (dot(leave, leave) > 0.5) {
            float Fb = gemFresnel(dot(leave, m), uGemIor);
            vec3 red = refract(dir, -m, uGemIor - uGemFire), blue = refract(dir, -m, uGemIor + uGemFire);
            vec3 sky = vec3(gemSky(dot(red, red) > 0.5 ? red : leave).r, gemSky(leave).g, gemSky(dot(blue, blue) > 0.5 ? blue : leave).b);
            col += carry * (1.0 - Fb) * exp(-uGemSoak * path) * sky;
            carry *= Fb;
          }
          if (carry < 0.02) break;
          dir = reflect(dir, m);
        }
        return col + carry * exp(-uGemSoak * path) * gemSky(dir);
      }
      #endif
      void main() {`).replace('#include <opaque_fragment>', `#include <opaque_fragment>
      #ifdef ENVMAP_TYPE_PMREM
        gl_FragColor.rgb = gemTrace();
      #endif`);
  };
  m.customProgramCacheKey = () => `gem-${planes.length}`;
  return m;
}

/** Stones as one instanced mesh, each set from { p: [x, y, z], s: scale or [sx, sy, sz], turn, tilt }. */
function setStones(root, geometry, material, list, seed = 13) {
  const stones = new THREE.InstancedMesh(geometry, material, list.length), o = new THREE.Object3D(), rr = noise(seed);
  if (partNow) stones.userData.part = partNow; // picking
  list.forEach(({ p, s, turn = rr() * TAU, tilt = 0.1 }, i) => {
    o.position.set(...p); o.scale.set(...[].concat(s, s, s).slice(0, 3)); o.rotation.set((rr() - 0.5) * tilt, (rr() - 0.5) * tilt, turn);
    o.updateMatrix(); stones.setMatrixAt(i, o.matrix);
  });
  stones.castShadow = true; stones.receiveShadow = true;
  root.add(stones);
  return stones;
}

/** Points by arc length round an outline. */
function trackOf(pts) {
  const lengths = pts.map((p, i) => p.distanceTo(pts[(i + 1) % pts.length]));
  const total = lengths.reduce((s, l) => s + l, 0);
  return {
    total,
    at(share) {
      let left = (((share % 1) + 1) % 1) * total, i = 0;
      while (left > lengths[i]) left -= lengths[i++];
      return pts[i].clone().lerp(pts[(i + 1) % pts.length], left / lengths[i]);
    },
    tangent(share) { return this.at(share + 0.002).sub(this.at(share - 0.002)).normalize(); },
  };
}

function buildBezel({ d, x, root, kit, bag, shape, shaped, a, b, bA, bB, zCase, zBezel, texSize, engraved }) {
  const W = bA - a, height = zBezel - zCase;
  const corner = shaped ? a * 0.13 + x.bezelWidth : undefined;
  const carve = (m) => (engraved ? engrave(bag, m, engraved, 'strip') : m);
  const lp = (profile, mat, planar = true) => mesh(root, loft(shape, bA, bB, profile, { planar, corner, strip: Boolean(engraved) && mat !== kit.polished && mat !== kit.bevel && mat !== kit.side && mat !== kit.top }), mat);
  const inner = Math.max(0.25, W - (shaped ? 0.35 : 0.3));
  const seatR = Math.min(a + 0.75, bA - 0.2);
  const bead = (inset, z, tube, mat = kit.polished) => mesh(root, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(outline(shape, bA - inset, bB - inset, corner && corner - inset).map((p) => new Vector3(p.x, p.y, z)), true), 320, tube, 12, true), mat);
  const inset = ['dive', 'gmt', 'tachymeter'].includes(d.bezel);
  if (d.bezel === 'fluted') {
    lp([[0.05, zCase], [0.05, zCase + 0.15]], kit.bevel, false);
    const outer = outline(shape, bA - 0.05, bB - 0.05, corner), inr = outline(shape, a + 0.85, b + 0.85, corner && corner - (bA - a - 0.85));
    const tris = [];
    const flutes = shaped ? outer.length / 4 : 76;
    const to = trackOf(outer), ti = trackOf(inr);
    const P = (t, u, z) => { const p = t.at(u); return [p.x, p.y, z]; };
    for (let i = 0; i < flutes; i++) {
      const o0 = P(to, i / flutes, zCase + 0.12), om = P(to, (i + 0.5) / flutes, zCase + height * 0.8), o1 = P(to, (i + 1) / flutes, zCase + 0.12);
      const i0 = P(ti, i / flutes, zBezel - 0.05), im = P(ti, (i + 0.5) / flutes, zBezel + 0.38), i1 = P(ti, (i + 1) / flutes, zBezel - 0.05);
      tris.push([o0, om, im], [o0, im, i0], [om, o1, i1], [om, i1, im]);
    }
    mesh(root, facets(tris), kit.metal(kit.color, 'polished', { flatShading: true }));
    lp([[bA - a - 0.85, zBezel - 0.05], [inner + 0.1, zBezel - 0.25]], kit.polished);
    return;
  }
  if (d.bezel === 'coin') {
    if (shaped) { lp([[0, zCase], [0.05, zBezel - 0.3]], kit.side, false); }
    else mesh(root, lathe([[bA - 0.2, zCase], [bA + 0.05, zCase + 0.1, 1], [bA + 0.05, zBezel - 0.15, 1], [bA - 0.25, zBezel]], 1080, { count: 150, depth: 0.32 }), kit.polished);
    lp([[0.25, zBezel], [0.55, zBezel + 0.1]], kit.bevel);
    lp([[0.55, zBezel + 0.1], [inner - 0.25, zBezel + 0.14]], carve(kit.top));
    lp([[inner - 0.25, zBezel + 0.14], [inner + 0.1, zBezel - 0.3]], kit.polished);
    return;
  }
  if (d.bezel === 'stepped') {
    const s = Math.max(0.5, inner / 3);
    lp([[0, zCase], [0, zCase + height * 0.35], [0.18, zCase + height * 0.45]], kit.side, false);
    lp([[0.18, zCase + height * 0.45], [s, zCase + height * 0.5]], carve(kit.top));
    lp([[s, zCase + height * 0.5], [s + 0.05, zCase + height * 0.8], [s + 0.22, zCase + height * 0.88]], kit.polished, false);
    lp([[s + 0.22, zCase + height * 0.88], [s * 2, zCase + height * 0.9]], carve(kit.bevel));
    lp([[s * 2, zCase + height * 0.9], [s * 2 + 0.05, zBezel + 0.15], [s * 2 + 0.25, zBezel + 0.28]], kit.polished, false);
    lp([[s * 2 + 0.25, zBezel + 0.28], [inner, zBezel + 0.2], [inner + 0.15, zBezel - 0.3]], kit.polished);
    return;
  }
  if (inset) {
    const rotating = d.bezel !== 'tachymeter';
    if (rotating) mesh(root, lathe([[bA - 0.25, zCase + 0.08], [bA + 0.12, zCase + 0.2, 1], [bA + 0.12, zBezel - 0.3, 1], [bA - 0.3, zBezel - 0.12]], 720, { count: 90, depth: 0.42 }), kit.polished);
    else lp([[0, zCase], [0.05, zBezel - 0.35]], kit.side, false);
    lp([[rotating ? 0.32 : 0.05, zBezel - 0.33], [0.48, zBezel]], kit.bevel);
    lp([[0.48, zBezel], [0.68, zBezel - 0.02]], kit.top);
    const r1 = bA - 0.68, r0 = seatR;
    const ins = d.bezelInsert, tint = d.bezelColor === 'metal' ? null : { black: '#0b0c0f', blue: '#0d2766', green: '#0c3f2b' }[d.bezelColor] ?? (/^#[0-9a-f]{6}$/i.test(d.bezelColor) ? d.bezelColor : undefined);
    // aluminium is a little faded and matte, steel a touch greyer; ceramic and sapphire keep the full colour
    const paint = !tint ? null : ins === 'aluminium' ? mixHex(tint, '#8f96a0', 0.26) : ins === 'steel' ? mixHex(tint, '#8e9299', 0.14) : tint;
    const S = texSize, cv = canvas(S), g = cv.getContext('2d'), k = S / (2 * bA);
    g.setTransform(k, 0, 0, k, S / 2, S / 2);
    g.fillStyle = paint ?? '#ffffff'; g.fillRect(-bA, -bA, 2 * bA, 2 * bA);
    const inkTone = paint ? '#e9e7de' : '#26272b';
    g.fillStyle = inkTone; g.strokeStyle = inkTone; g.textAlign = 'center'; g.textBaseline = 'middle';
    const im = (r0 + r1) / 2, iw = r1 - r0;
    const label = (r, deg, text, size) => {
      g.save(); g.rotate(rad(deg)); g.translate(0, -r); if (deg > 90 && deg < 270) g.rotate(Math.PI);
      g.font = `600 ${size}px ${SANS}`; g.fillText(String(text), 0, size * 0.04); g.restore();
    };
    const tick = (deg, from, to, w) => { g.save(); g.rotate(rad(deg)); g.fillRect(-w / 2, -to, w, to - from); g.restore(); };
    if (rotating) {
      for (let i = 0; i < 60; i++) if (i % 5 && (d.bezel === 'gmt' || i < 16)) tick(i * 6, im - iw * 0.02, im + iw * 0.32, 0.2);
      for (let i = 0; i < 12; i++) {
        const deg = i * 30;
        if (i === 0 && d.bezel === 'dive') { g.beginPath(); g.moveTo(-1.5, -r1 + 0.3); g.lineTo(1.5, -r1 + 0.3); g.lineTo(0, -r0 - 0.25); g.fill(); }
        else if (i % 2) tick(deg, im - iw * 0.3, im + iw * 0.3, 0.6);
        else label(im, deg, d.bezel === 'gmt' ? i * 2 || 24 : i * 5, iw * 0.68);
      }
    } else {
      for (const [v, deg] of [[500, 43], [300, 72], [240, 90], [180, 120], [160, 135], [140, 154], [120, 180], [100, 216], [90, 240], [80, 270], [70, 309], [60, 360]]) label(im, deg, v, Math.min(1.5, iw * 0.6));
      for (const deg of [14, 56, 81, 105, 127, 145, 167, 198, 228, 255, 290, 335]) { const [p, q] = clock(im, deg); g.beginPath(); g.arc(p, -q, 0.19, 0, TAU); g.fill(); }
      for (let i = 0; i < 300; i++) tick(i * 1.2, r1 - (i % 5 ? 0.28 : 0.55), r1, 0.07);
    }
    const map = texture(bag, cv, { srgb: true, wrap: false });
    const mat = paint
      ? kit.physical(ins === 'aluminium' ? { map, metalness: 0.2, roughness: 0.6, specularIntensity: 0.5, envMapIntensity: 0.3 } : ins === 'steel' ? { map, metalness: 0.9, roughness: 0.42, envMapIntensity: 0.8 } : ins === 'sapphire' ? { map, metalness: 0.05, roughness: 0.04, clearcoat: 1, clearcoatRoughness: 0, envMapIntensity: 0.8 } : { map, metalness: 0, roughness: 0.34, specularIntensity: 0.4, clearcoat: 0.3, clearcoatRoughness: 0.1, envMapIntensity: 0.45 }) // studio light: a slight gloss; in the white tent a full mirror coat turned a black insert pale
      : kit.metal(kit.color, 'brushed-round', { map });
    const insert = loft('round', r1, r1, [[0, zBezel - 0.02], [iw * 0.5, zBezel + 0.07], [iw, zBezel - 0.06]]);
    planarUV(insert, bA);
    mesh(root, insert, mat);
    lp([[bA - r0, zBezel - 0.06], [bA - r0 + 0.12, zBezel + 0.02], [inner + 0.14, zBezel - 0.3]], kit.polished);
    if (d.bezel === 'dive' && d.lume !== 'none') {
      mesh(root, new THREE.TorusGeometry(0.55, 0.14, 12, 32), kit.metal('#e4e7ee', 'polished'), { position: [0, im + iw * 0.12, zBezel + 0.08] });
      mesh(root, new THREE.SphereGeometry(0.52, 24, 10, 0, TAU, 0, Math.PI / 2).rotateX(Math.PI / 2).scale(1, 1, 0.6), kit.physical({ color: glowOf(d.lume)[0], roughness: 0.15, clearcoat: 1 }), { position: [0, im + iw * 0.12, zBezel + 0.05] });
    }
    return;
  }
  if (d.bezel === 'gemset' && x.gemCount) {
    lp([[0, zCase], [0, zBezel - 0.25], [0.22, zBezel - 0.05]], kit.bevel, false);
    lp([[0.22, zBezel - 0.05], [0.45, zBezel - 0.28], [inner - 0.15, zBezel - 0.28], [inner + 0.05, zBezel - 0.05], [W - 0.1, zBezel - 0.4]], kit.polished);
    const track = trackOf(outline(shape, bA - W / 2 + 0.05, bB - W / 2 + 0.05, corner && corner - W / 2));
    const baguettes = d.gemSetting === 'baguette';
    const n = baguettes ? Math.round(track.total / 1.55) : x.gemCount;
    const r = Math.min(d.gemSize, track.total / n - 0.04, W - 0.55) / 2;
    const cut = baguettes ? baguette() : brilliant(), list = [], beads = [];
    const setting = kit.metal(GOLD.test(kit.caseKey) ? kit.color : '#eceef2', 'polished');
    for (let i = 0; i < n; i++) {
      const p = track.at((i + 0.5) / n), t = track.tangent((i + 0.5) / n);
      if (baguettes) list.push({ p: [p.x, p.y, zBezel - 0.3], s: [track.total / n - 0.07, W - 0.72, 0.95], turn: Math.atan2(t.y, t.x), tilt: 0.02 });
      else {
        list.push({ p: [p.x, p.y, zBezel - 0.05 - r * 0.33], s: r, tilt: 0.09 });
        // two grains raised from the rail on each side hold neighbouring stones between them
        const q = track.at((i + 1) / n), u = track.tangent((i + 1) / n);
        for (const sgn of [1, -1]) beads.push({ p: [q.x - u.y * sgn * r * 0.74, q.y + u.x * sgn * r * 0.74, zBezel - 0.02], s: r * 0.3 });
      }
    }
    setStones(root, cut, gemMaterial(d, kit, cut), list, 61);
    if (!baguettes) {
      // millegrain: a row of tiny beads rolled along both edges of the setting
      for (const inset of [0.3, inner - 0.02]) {
        const edge = trackOf(outline(shape, bA - inset, bB - inset, corner && corner - inset)), count = Math.round(edge.total / 0.34);
        for (let i = 0; i < count; i++) { const q = edge.at(i / count); beads.push({ p: [q.x, q.y, zBezel], s: 0.14 }); }
      }
      setStones(root, cached('bead', () => kept(new THREE.SphereGeometry(1, 12, 8))), setting, beads);
    }
    return;
  }
  // smooth: stepped mouldings round a gently crowned, polished ring
  lp([[0, zCase], [-0.02, zCase + height * 0.3]], kit.side, false);
  const profile = [];
  const from = engraved ? 0.34 : -0.02, to = engraved ? inner - 0.3 : inner;
  for (let i = 0; i <= 14; i++) {
    const t = i / 14;
    profile.push([lerp(from, to, t), zCase + height * 0.3 + (height * 0.7 + 0.28) * Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.55) * (engraved ? 0.75 : 1) + (engraved ? 0.12 : 0)]);
  }
  if (engraved) {
    lp([[-0.02, zCase + height * 0.3], [0.05, zCase + height * 0.3 + 0.3], [from, zCase + height * 0.3 + 0.12]], kit.polished, false);
    lp(profile, carve(kit.polished));
    const last = profile.at(-1);
    lp([last, [to + 0.12, last[1] + 0.24], [inner + 0.02, last[1] + 0.02], [inner + 0.14, zBezel - 0.3]], kit.polished, false);
    bead(from, profile[0][1] + 0.02, 0.13);
  } else {
    lp(profile, d.caseFinish === 'brushed' ? kit.bevel : kit.polished);
    const last = profile.at(-1);
    lp([last, [inner + 0.12, zBezel - 0.3]], kit.bevel, false);
  }
}

/* ───────────────────────── crown ───────────────────────── */

/** How far the modelled crown stands out from where it is mounted (what buildCrown returns), known before it is built. */
const crownLength = (d, r) => (d.crownStyle === 'onion' ? 1.3 + r * 1.1 * 1.4 + 0.9 : d.crownStyle === 'conical' ? 4.8
  : (d.crown === 'screw-down' ? 0.85 + 3.6 : 0.7 + 3.1) + (d.crownStyle === 'cabochon' ? r * 0.6 : 0.24));

function buildCrown({ d, g, kit, bag, r, engraved }) {
  const carve = (m) => (engraved ? engrave(bag, m, engraved, 'tile', 4.5) : m);
  const stem = (rr, len) => mesh(g, lathe([[rr, 0], [rr, len]], 48), kit.polished);
  if (d.crownStyle === 'onion') {
    // a ribbed bulb on a moulded neck
    const R = r * 1.1, len = R * 1.4;
    stem(R * 0.5, 1.2);
    mesh(g, lathe([[R * 0.5, 0.45], [R * 0.78, 0.6], [R * 0.8, 0.95], [R * 0.62, 1.1], [R * 0.66, 1.3]], 96), kit.polished);
    const bulb = [];
    for (let i = 0; i <= 26; i++) { const t = i / 26; bulb.push([R * (0.62 + 0.4 * Math.sin(Math.PI * (0.06 + 0.82 * t)) - 0.12 * t * t), 1.3 + len * t, Math.sin(Math.PI * t) ** 0.35]); }
    mesh(g, lathe(bulb, 360, { count: 24, depth: R * 0.11, round: 0.55 }), kit.polished);
    mesh(g, lathe([[bulb.at(-1)[0], 1.3 + len], [R * 0.5, 1.3 + len + 0.35], [R * 0.3, 1.3 + len + 0.3], [R * 0.3, 1.3 + len + 0.6], [R * 0.16, 1.3 + len + 0.85], [0.01, 1.3 + len + 0.9]], 64), kit.polished);
    return 1.3 + len + 0.9;
  }
  if (d.crownStyle === 'conical') {
    const R = r * 1.35;
    stem(R * 0.45, 1);
    mesh(g, lathe([[R * 0.55, 0.7], [R * 0.72, 0.85]], 96), kit.bevel);
    mesh(g, lathe([[R * 0.72, 0.85, 1], [R * 1.05, 4.0, 1]], 360, { count: 30, depth: R * 0.09 }), kit.polished);
    mesh(g, lathe([[R * 1.05, 4.0], [R * 1.02, 4.45], [R * 0.7, 4.7], [0.01, 4.8]], 96), kit.top);
    return 4.8;
  }
  const len = d.crown === 'screw-down' ? 3.6 : 3.1, gap = d.crown === 'screw-down' ? 0.85 : 0.7;
  stem(r * 0.56, gap + 0.5);
  mesh(g, lathe([[r * 0.7, gap], [r * 0.92, gap + 0.05], [r, gap + 0.3]], 128), kit.bevel);
  mesh(g, lathe([[r, gap + 0.3, 1], [r, gap + len - 0.75, 1]], 320, { count: 34, depth: r * 0.085 }), kit.polished);
  mesh(g, lathe([[r, gap + len - 0.75], [r * 0.93, gap + len - 0.35], [r * 0.72, gap + len - 0.12]], 128), kit.bevel);
  if (d.crownStyle === 'cabochon') {
    mesh(g, lathe([[r * 0.72, gap + len - 0.12], [r * 0.66, gap + len + 0.2], [r * 0.56, gap + len + 0.16]], 64), kit.polished);
    mesh(g, new THREE.SphereGeometry(r * 0.56, 48, 24, 0, TAU, 0, Math.PI / 2).rotateX(Math.PI / 2).scale(1, 1, 0.95), kit.physical({ color: d.gem === 'ruby' ? '#a80c32' : d.gem === 'emerald' ? '#0b6b3f' : '#0a1c7a', roughness: 0.02, metalness: 0.25, clearcoat: 1 }), { position: [0, 0, gap + len + 0.1] });
    return gap + len + r * 0.6;
  }
  mesh(g, lathe([[r * 0.72, gap + len - 0.12], [r * 0.62, gap + len - 0.24], [r * 0.55, gap + len], [r * 0.3, gap + len + 0.18], [0.01, gap + len + 0.24]], 64), carve(kit.top));
  return gap + len + 0.24;
}

/* ───────────────────────── the watch ───────────────────────── */

function buildWatch(design, { texSize = 2048, motion = true } = {}) {
  const raw = design && typeof design === 'object' ? design : {};
  const d = normalize(raw), x = derive(d), c = x.caliber;
  Object.assign(d, drawnView(d)); // free design: every free colour written over the catalogue tone it replaces (the engine has already measured the watch)
  const tintAll = (from, hex, o = {}) => { const m = kit.physical({ color: hex, metalness: 0.05, roughness: 0.4, clearcoat: 0.6, ...o }); for (const child of from) child.traverse((n) => { if (n.isMesh) n.material = m; }); };
  // Values the catalogue may not list yet are still honoured.
  const skeleton = [raw.dialFinish, d.dialFinish, raw.dialStyle].includes('skeleton') || raw.skeleton === true;
  if (skeleton) d.dialFinish = 'skeleton';
  if (!d.chapterTint && typeof raw.chapterColor === 'string' && (RING_TONES[raw.chapterColor] || /^#[0-9a-f]{6}$/i.test(raw.chapterColor))) d.chapterColor = raw.chapterColor;
  const bag = [], root = new THREE.Group(), tickers = [], uniforms = { sun: { value: 0.9 } };
  const part = partMarker(root); // picking: each section below names the part it builds
  const kit = materialKit(d, bag);
  kit.caseKey = d.coating === 'pvd-gold' ? 'gold-yellow' : d.coating === 'pvd-rose' ? 'gold-rose' : d.caseMaterial;
  const shape = d.caseShape, shaped = Boolean(x.shape.shapedDial);
  const A = d.caseDiameter / 2, B = x.caseLength / 2;
  const a = x.dialD / 2, b = shaped ? a + (B - A) : a;
  const dialShape = shaped ? shape : 'round';
  const mm = Object.fromEntries(x.stack.map((l) => [l.key, l.mm]));
  const zMove = -mm.dial - c.height, zBack = zMove - mm.back;
  const zCase = mm.hands + 0.1, zBezel = zCase + mm.bezel;
  const crystalTop = mm.hands + mm.bezel + mm.crystal;
  const lug = x.lugToLug / 2, lw = d.lugWidth / 2;
  const openHeart = c.complications.includes('openheart') && !skeleton;
  const gilt = d.handColor === 'gold' || GOLD.test(kit.caseKey);
  const engraved = d.engravingMotif !== 'none' ? d.engravingMotif : null;
  const carveOn = {
    case: engraved && (d.engravingOn === 'case' || d.engravingOn === 'case-bezel'),
    bezel: engraved && (d.engravingOn === 'bezel' || d.engravingOn === 'case-bezel'),
    movement: engraved && d.engravingOn === 'movement',
  };
  const carved = (m, layout = 'tile', repeat) => (carveOn.case ? engrave(bag, m, engraved, layout, 7, repeat) : m);
  const crownAt = Number(d.crownPosition) || 3;
  // knock-on effects: the crown, the pushers and the room they take, as the engine measured them (consequences.js)
  const G = x.crown, sideways = d.dialTurn === 'sideways';
  // a sideways dial: the dial, movement and crown are built a quarter turn back and the whole head turned forward again, so lugs and strap (in `strapSide`) stay put
  const strapSide = sideways ? new THREE.Group() : root;
  if (sideways) { strapSide.rotation.z = Math.PI / 2; root.add(strapSide); }
  const inRoot = (deg) => (sideways ? (deg + 270) % 360 : deg);

  // bezel footprint
  const bA = Math.min(a + x.bezelWidth, A - 0.45), bB = shaped ? Math.min(b + x.bezelWidth, B - 0.45) : bA;
  const rimIn = Math.max(0.35, A - bA);

  part('case');
  /* case middle: polished chamfers, flank and top are separate surfaces so their edges stay crisp */
  const zLow = zMove + 0.15;
  const band = (profile, mat, opts) => mesh(root, loft(shape, A, B, profile, opts), mat);
  const flankTop = zCase - 0.62;
  band([[2.1, zLow - 1.0], [0.75, zLow - 0.35]], kit.top);
  band([[0.75, zLow - 0.35], [0.22, zLow + 0.3], [0.04, zLow + 0.9]], kit.bevel, { planar: false });
  band([[0.04, zLow + 0.9], [-0.03, lerp(zLow, zCase, 0.45)], [0, flankTop]], carved(kit.side, 'strip'), { planar: false, strip: carveOn.case });
  band([[0, flankTop], [0.55, zCase - 0.04]], kit.bevel, { planar: false });
  const roundInSquare = !shaped && shape !== 'round';
  band([[0.55, zCase - 0.04], [0.62, zCase], [roundInSquare ? 0.66 : Math.max(0.7, rimIn + 0.05), zCase + 0.02]], kit.top);
  if (roundInSquare) {
    const plate = shapeFrom(outline(shape, A - 0.65, B - 0.65, A * ({ cushion: 0.42, square: 0.2, rectangular: 0.14 }[shape] ?? 0) - 0.65));
    plate.holes.push(circlePath(0, 0, bA - 0.15));
    const geo = new THREE.ExtrudeGeometry(plate, { depth: 0.3, bevelEnabled: false, curveSegments: 160 });
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.1, uv.getY(i) * 0.1);
    mesh(root, geo, [carved(kit.top), kit.bevel], { position: [0, 0, zCase - 0.28] });
  }
  if (carveOn.case && shape === 'round') for (const z of [zLow + 1.0, flankTop - 0.1]) mesh(root, new THREE.TorusGeometry(A + 0.02, 0.16, 12, 256), kit.polished, { position: [0, 0, z] });
  // inner wall down to the dial
  if (!roundInSquare) mesh(root, loft(shape, A, B, [[Math.max(0.7, rimIn + 0.05), zCase + 0.02], [Math.max(0.75, rimIn + 0.1), zCase - 0.3]], { planar: false }), kit.dark);

  /* lugs */
  const tipOut = lw + clamp(A * 0.15, 2.4, 3.3); // (a lug is a solid horn, near 3 mm wide)
  const caseOutline = outline(shape, A, B);
  const caseXAt = (y) => {
    let best = 0;
    for (let i = 0; i < caseOutline.length; i++) {
      const p = caseOutline[i], q = caseOutline[(i + 1) % caseOutline.length];
      if ((p.y - y) * (q.y - y) <= 0 && p.y !== q.y) best = Math.max(best, lerp(p.x, q.x, (y - p.y) / (q.y - p.y)));
    }
    return best;
  };
  const zTipTop = zCase - clamp((lug - B * 0.6) * 0.42, 2.6, 4.4);
  const zStrap = zTipTop - 1.15;
  const onionLength = clamp(A * 0.3, 5.4, 6.8) / 2 * 1.1 * 1.4 + 2.1;
  // with a crown at 12 the strap bar sits beyond the crown: the upper lugs grow by what the modelled crown needs
  const crownR = G.dia / 2;
  const crownStands = G.top ? crownLength({ ...d, crownStyle: G.style }, crownR) - 0.3 - G.sink + (G.top.bow ? crownR * 1.1 : 0) : 0;
  const strapStartTop = G.top ? B + Math.max(crownStands, G.chrono ? 4.2 : 0) + 1.0 : 0;
  const topExtra = G.top ? Math.max(0, strapStartTop + 2.4 - lug) : crownAt === 12 ? Math.max(0, B + (d.crownStyle === 'onion' ? onionLength : 5.2) - lug + 1.2) : 0;
  const wire = d.lugStyle === 'wire';
  const bars = [];
  // on a shaped watch the bezel fills the case, so the lugs begin where it ends
  const yStart = shaped ? bB - 0.6 : shape === 'round' ? (G.slender ? Math.max(A * 0.5, Math.min(A * 0.97, Math.sqrt(Math.max(A * A - (tipOut + 1.4) ** 2, 0)))) : A * 0.5) : B * 0.55; // slender where a crown or pusher stands beside the lug
  const lugTop = (t) => lerp(zCase - 0.28, zTipTop, Math.max(0, (t - 0.18) / 0.82) ** 1.9);
  const lugH = (t) => lerp(Math.min(4.8, (zCase - zLow) * 0.85), 2.8, smooth(t));
  const lugStations = (side, up, end) => {
    const N = 28, st = [], teardrop = d.lugStyle === 'teardrop', integrated = d.lugStyle === 'integrated';
    for (let i = 0; i <= N; i++) {
      const t = i / N, y = lerp(yStart, end, t);
      const caseX = caseXAt(Math.min(y, B * 0.93)) - 0.08;
      const outer = integrated ? lerp(Math.max(caseX, lw + 3.4), lw + 2.6, t) : lerp(Math.max(caseX, tipOut), tipOut, smooth(clamp((y - yStart) / (end - yStart - 0.5), 0, 1)) ** 0.8);
      let xo = Math.max(integrated ? lw + 2.6 : tipOut, y < B * 0.93 ? lerp(caseX, outer, t) : outer), xi = lw + 0.08;
      if (teardrop) xo += Math.sin(Math.PI * clamp((t - 0.45) / 0.55, 0, 1)) * 0.9;
      let zt = lugTop(t), h = lugH(t);
      const round = t > 0.9 && !integrated ? Math.sqrt(Math.max(0, 1 - ((t - 0.9) / 0.1) ** 2)) : 1; // rounded tip
      const shrink = (1 - round) * 0.5;
      // never across the glass: beside the bezel the lug starts outside its footprint
      const clear = !shaped && y < bA ? Math.sqrt(bA * bA - y * y) - 0.25 : 0;
      xi = Math.max(xi, clear); xo = Math.max(xo, xi + 0.35);
      xo -= (xo - xi) * shrink * 0.8; xi += 0.25 * shrink;
      zt -= h * shrink * 0.55; h *= 1 - shrink * 1.1;
      // studio light: where it leaves the case the lug's shoulder slopes like the case's own chamfer and its top sinks into the case, so it grows out of the case and is not a post stood on it
      const leaves = Math.sqrt(Math.max(B * B * 0.94 - (lw + 1.4) ** 2, 0)); // about where the lug comes out of the case
      const root = integrated ? 0 : 1 - smooth(clamp((y - leaves + 1.2) / 5.5, 0, 1));
      zt -= root * 0.35; h += root * 2.4; xo += 4 * root * (1 - root) * 0.35; // its walls run down into the case and its foot spreads
      const ch = lerp(Math.min(teardrop ? 1.2 : 0.95, (xo - xi) * 0.36, h * 0.32), Math.min(1.7, (xo - xi) * 0.5, h * 0.4), root), ci = 0.18;
      // cross section, clockwise from the inner top corner
      const sec = [[xi, zt - ci], [xi + ci, zt], [xo - ch, zt], [xo, zt - ch], [xo, zt - h + 0.35], [xo - 0.35, zt - h], [xi + ci, zt - h], [xi, zt - h + ci]];
      st.push(sec.map(([px, pz]) => [px * side, y * up, pz]));
    }
    return st;
  };
  const faceMats = [kit.bevel, carved(kit.top, 'panel'), kit.bevel, carved(kit.side, 'panel'), kit.bevel, kit.top, kit.dark, kit.side];
  for (const up of [1, -1]) {
    const end = lug + (up === 1 ? topExtra : 0);
    if (wire) {
      // slim round horns and a bar with turned end caps that carries the strap
      const barY = end - 1.1, zBar = zStrap + 0.15, xs = lw + 1.35;
      for (const side of [1, -1]) {
        const x0 = Math.min(xs + 0.6, A * 0.8);
        let y0 = B;
        while (y0 > B * 0.3 && caseXAt(y0) < x0) y0 -= 0.2;
        const curve = new THREE.CatmullRomCurve3([
          new Vector3(side * x0, up * (y0 - 0.4), lerp(zLow, zCase, 0.45)),
          new Vector3(side * (xs + 0.2), up * lerp(y0, barY, 0.55), lerp(zLow, zCase, 0.5)),
          new Vector3(side * xs, up * barY, zBar),
        ]);
        mesh(strapSide, new THREE.TubeGeometry(curve, 48, 1.55, 24), carved(kit.polished, 'tile', [2, 1]));
        const cap = new THREE.Group(); cap.position.set(side * xs, up * barY, zBar); cap.rotation.y = side * Math.PI / 2; strapSide.add(cap);
        mesh(cap, lathe([[1.2, -1.4], [1.7, -1.3], [1.85, -0.9], [1.85, 0.9], [1.6, 1.1]], 64), kit.polished);
        mesh(cap, lathe([[1.6, 1.1], [1.75, 1.35], [1.7, 1.7], [1.05, 1.95], [1.0, 2.15], [0.6, 2.4], [0.01, 2.46]], 64), kit.polished);
        mesh(cap, new THREE.TorusGeometry(1.86, 0.13, 10, 48), kit.bevel, { position: [0, 0, -0.55] });
        mesh(cap, new THREE.TorusGeometry(1.86, 0.13, 10, 48), kit.bevel, { position: [0, 0, 0.55] });
      }
      const rod = mesh(strapSide, new THREE.CylinderGeometry(0.95, 0.95, xs * 2, 32), kit.polished, { position: [0, up * barY, zBar] });
      rod.rotation.z = Math.PI / 2;
      // a hinged yoke ties the bar back to the case
      const from = up === 1 && crownAt === 12 ? null : B - 1.2;
      if (from && barY - from > 1.4) {
        const w = lw * 0.62, yoke = shapeFrom([[-w, up * from], [w, up * from], [w * 0.92, up * (barY - 0.4)], [-w * 0.92, up * (barY - 0.4)]]);
        mesh(strapSide, slab(yoke, 2.4, 0.6, 24, 3), carved(kit.polished), { position: [0, 0, zBar - 0.4] });
      }
      bars.push({ y: barY, z: zBar });
      continue;
    }
    for (const side of [1, -1]) {
      const st = lugStations(side, up, end);
      for (let f = 0; f < 8; f++) {
        const pos = [], uv = [], idx = [];
        st.forEach((sec, i) => {
          [sec[f], sec[(f + 1) % 8]].forEach((p, e) => {
            pos.push(...p);
            if (carveOn.case && (f === 1 || f === 3)) uv.push(lerp(0.04, 0.9, i / (st.length - 1)), e);
            else uv.push(f === 3 ? p[1] * 0.1 : p[0] * 0.1, f === 3 ? p[2] * 0.1 : p[1] * 0.1);
          });
          if (i) { const k = i * 2; idx.push(k - 2, k - 1, k + 1, k - 2, k + 1, k); }
        });
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        g.setIndex(idx); g.computeVertexNormals();
        mesh(strapSide, g, faceMats[f]);
      }
      const last = st.at(-1);
      mesh(strapSide, facets([1, 2, 3, 4, 5, 6].map((i) => [last[0], last[i], last[i + 1]])), kit.side);
    }
  }

  // knock-on effects: the bridge of a hooded lug, which closes the window the crown at 12 sits in
  if (G.top?.style === 'hooded') {
    const y0 = strapStartTop - 0.4, y1 = lug + topExtra + 0.2;
    mesh(strapSide, slab(shapeFrom([[-lw - 0.3, y0], [lw + 0.3, y0], [lw + 0.3, y1], [-lw - 0.3, y1]]), 1.7, 0.25, 8, 2), [carved(kit.top), kit.bevel], { position: [0, 0, zTipTop - 1.55] });
  }
  // collar round the neck of a crown at twelve
  if (crownAt === 12 && G.top?.style !== 'recessed') mesh(root, lathe([[2.5, 0], [2.9, 0.25], [2.9, 0.8], [2.3, 1.15], [1.6, 1.25]], 64), kit.polished, { position: [0, B - 0.55, lerp(zMove, 0, 0.55)] }).rotation.x = -Math.PI / 2;

  part('bezel');
  /* bezel */
  const beforeBezel = root.children.length;
  buildBezel({ d, x, root, kit, bag, shape: dialShape, shaped, a, b, bA, bB, zCase, zBezel, texSize, engraved: carveOn.bezel ? engraved : null });
  if (d.bezelTint && !['dive', 'gmt', 'tachymeter', 'gemset'].includes(d.bezel)) tintAll(root.children.slice(beforeBezel), d.bezelTint, { roughness: 0.25, clearcoat: 1 }); // free design: a bezel ring in any colour

  part('crown');
  /* crown, guards and pushers */
  const zCrown = lerp(zMove, 0, 0.55);
  const flankR = (deg) => {
    if (shape === 'round') return A;
    if (deg === 0) return B;
    if (shape === 'tonneau' && deg === 90) return A * 0.995;
    return Math.min(A / Math.abs(Math.sin(rad(deg)) || 1e-9), B / Math.abs(Math.cos(rad(deg)) || 1e-9)) * (deg === 90 ? 1 : 0.95);
  };
  const along = (angleDeg, dist) => {
    const g = new THREE.Group();
    const [px, py] = clock(dist, angleDeg);
    g.position.set(px, py, zCrown);
    g.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), new Vector3(Math.sin(rad(angleDeg)), Math.cos(rad(angleDeg)), 0));
    root.add(g);
    return g;
  };
  const crownDeg = inRoot(G.slide ? (G.side > 0 ? 90 : 270) : G.at);
  const crownGroup = along(crownDeg, flankR(crownDeg) - 0.3 - G.sink);
  if (G.slide) crownGroup.position.y = -G.slide; // on a straight flank the crown slides along it
  const crownMarked = x.personal.marks.some((p) => p.ok && p.place === 'crown'); // a signed cabochon crown gives its stone up for a flat metal end
  const crownLen = buildCrown({ d: { ...d, crownStyle: crownMarked && G.style === 'cabochon' ? 'knurled' : G.style }, g: crownGroup, kit, bag, r: crownR, engraved: carveOn.case ? engraved : null });
  if (d.crownTint) tintAll([crownGroup], d.crownTint); // free design: the crown in its own colour
  // the bow of a pocket-watch crown: a ring through the tip of the crown, lying in the plane of the dial
  if (G.top?.bow) mesh(crownGroup, new THREE.TorusGeometry(crownR * 0.62, 0.42, 16, 64), kit.polished, { position: [0, 0, crownLen + crownR * 0.42] }).rotation.y = Math.PI / 2;
  if (((d.bezel === 'dive' && shape === 'round') || d.crownGuards === 'guards') && crownAt !== 12) {
    const guards = new THREE.Group(); guards.rotation.z = -rad(crownDeg - 90); root.add(guards);
    for (const s of [1, -1]) {
      const sh = new THREE.Shape(), y0 = crownR + 0.55;
      sh.moveTo(A - 1.6, y0 * s); sh.lineTo(A + 2.0, y0 * s); sh.quadraticCurveTo(A + 2.1, (y0 + 1.1) * s, A + 1.2, (y0 + 1.6) * s); sh.quadraticCurveTo(A - 0.3, (y0 + 3.4) * s, A * Math.cos(0.62) - 0.3, A * Math.sin(0.62) * s); sh.lineTo(A - 2.2, y0 * s); sh.closePath();
      const h = Math.min(4.2, (zCase - zLow) * 0.65);
      mesh(guards, slab(sh, h, 0.6), [kit.top, kit.bevel], { position: [0, 0, zCrown - h / 2] });
    }
  }
  for (const at of G.pushers) {
    const deg = inRoot(at);
    const g = along(deg, flankR(deg) - 0.4);
    mesh(g, lathe([[1.25, 0], [1.25, 1.3], [1.05, 1.45], [0.7, 1.5]], 48), kit.side);
    mesh(g, lathe([[0.72, 1.3], [0.72, 2.4]], 32), kit.polished);
    mesh(g, lathe([[1.35, 2.35], [1.75, 2.55], [1.75, 3.9], [1.45, 4.3], [0.01, 4.38]], 64), d.pusherTint ? kit.physical({ color: d.pusherTint, metalness: 0.05, roughness: 0.4, clearcoat: 0.6 }) : kit.polished); // free design: pushers in any colour
  }

  part('case');
  /* caseback */
  const br = Math.min(A, B) - 1.7, zb = zLow - 1.0;
  const window_ = d.caseback === 'display' ? Math.min(br - 2.4, c.movementD / 2 - 0.6) : 0;
  const mR = c.movementD / 2;
  const mech = !isElectric(c);
  band([[2.05, zb], [2.7, zBack + 0.35], [3.1, zBack]], kit.side, { planar: false });
  if (window_) {
    const flat = shapeFrom(outline(shape, A - 3.1, B - 3.1));
    flat.holes.push(circlePath(0, 0, window_ + 0.5));
    mesh(root, new THREE.ShapeGeometry(flat, 64), kit.top, { position: [0, 0, zBack] });
    mesh(root, lathe([[window_ + 0.5, zBack], [window_ + 0.15, zBack - 0.12], [window_, zBack + 0.2], [window_, zBack + 0.8]], 128), kit.polished);
    if (mech && !skeleton) {
      const back = buildBackMovement(movementTools(), { kit, bag, c, key: d.caliber, R: Math.min(mR, br - 1), depth: Math.min(2.2, c.height * 0.5), engraved: carveOn.movement ? engraved : null, rotorTint: d.rotorTint, decor: d.movementDecor, texSize }); // movement3d.js
      back.rotation.y = Math.PI;
      back.position.z = zBack + 1.75;
      back.userData.moving = true;
      root.add(back); if (motion) tickers.push(back.userData.tick);
      back.traverse((o) => { o.userData.part = 'movement'; }); // picking: seen through the glass back
    } else if (!mech) {
      // a battery movement: holder, cell, coil and circuit (movement3d.js)
      const back = buildBackMovement(movementTools(), { kit, bag, c, key: d.caliber, R: Math.min(mR, br - 1), depth: 1.0, decor: 'plain', texSize });
      back.rotation.y = Math.PI; back.position.z = zBack + 1.75; back.userData.moving = true;
      root.add(back);
      back.traverse((o) => { o.userData.part = 'movement'; });
    }
    const glass = kit.physical({ color: '#000000', roughness: 0.02, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, envMapIntensity: 0.45, side: THREE.FrontSide });
    mesh(root, new THREE.CircleGeometry(window_, 96).rotateY(Math.PI), glass, { cast: false, receive: false, position: [0, 0, zBack + 0.05] });
  } else {
    // engraved solid back
    const size = Math.round(texSize / 2), R = Math.max(A, B) - 3.1, cv = canvas(size), g2 = cv.getContext('2d'), k = size / (2 * R);
    g2.fillStyle = '#c0c0c0'; g2.fillRect(0, 0, size, size);
    g2.setTransform(k, 0, 0, k, size / 2, size / 2);
    g2.strokeStyle = '#333'; g2.fillStyle = '#222'; g2.lineWidth = 0.14;
    const rr = Math.min(A, B) - 3.6;
    for (const q of [rr, rr * 0.7]) { g2.beginPath(); g2.arc(0, 0, q, 0, TAU); g2.stroke(); }
    g2.font = `500 ${Math.min(1.25, rr * 0.11)}px ${SANS}`; g2.textAlign = 'center'; g2.textBaseline = 'middle';
    [...((t) => (t.length ? t.join('  •  ') + '  •  ' : ''))([textOf(d, 'backMetal', c).text || '', textOf(d, 'backWater', c).text || '', d.caseback === 'display' ? c.name.toUpperCase() : textOf(d, 'backCalibre', c).text || ''].filter(Boolean))].forEach((ch, i, all) => { g2.save(); g2.rotate((TAU * (i + 0.5)) / all.length); g2.fillText(ch, 0, -rr * 0.85); g2.restore(); });
    if (x.personal.back.on || x.personal.marks.some((p) => p.ok && p.place === 'back')) {
      // the client's own words and marks are laid on by personal3d.js, exactly as the Back view draws them
    } else { g2.lineWidth = 0.09; for (let i = 0; i < 48; i++) { g2.beginPath(); g2.moveTo(0, 0); g2.lineTo(...clock(rr * 0.66, i * 7.5)); g2.stroke(); } }
    const backMat = kit.metal(d.caseMaterial === 'bronze' ? '#c4c6c8' : kit.color, 'satin', { normalMap: texture(bag, normalsFrom(cv, 3.2), { wrap: false }), map: texture(bag, cv, { wrap: false, srgb: true }) });
    const geo = planarUV(new THREE.ShapeGeometry(shapeFrom(outline(shape, A - 3.1, B - 3.1)), 64), R);
    geo.rotateY(Math.PI);
    mesh(root, geo, backMat, { position: [0, 0, zBack] });
    for (let i = 0; i < 6; i++) {
      const [px, py] = clock(Math.min(A, B) - 3.35, i * 60 + 30);
      mesh(root, new THREE.CircleGeometry(0.55, 24).rotateY(Math.PI), kit.dark, { position: [px, py, zBack - 0.03] });
      mesh(root, new THREE.BoxGeometry(0.8, 0.14, 0.06), kit.polished, { position: [px, py, zBack - 0.06] });
    }
  }

  part('dial');
  /* dial */
  const handMat = handMaterial(d, kit);
  const ink = lumaOf(dialBaseColor(d)) <= 0.55 ? '#efece2' : '#17171c';
  const dark = ink === '#efece2';
  const edge = (deg) => (shaped ? Math.min(a / Math.abs(Math.sin(rad(deg)) || 1e-9), b / Math.abs(Math.cos(rad(deg)) || 1e-9)) : a);
  const inner = Math.min(mR, a) * 0.56;
  // a crown on the left: the movement is turned half a circle, and what it drives changes side
  const turned = (pos) => (movementTurn(d) ? ((pos + movementTurn(d) - 1) % 12) + 1 : pos); // knock-on effects: turned with the crown
  // small dials: where each stands and how large comes from the engine (subdials.js), the same as in the drawing
  const subs = x.subdials.list.map((sd) => ({ pos: sd.at, x: sd.x, y: -sd.y, r: sd.r, sd }));
  const oh = openHeart ? { x: (crownAt === 9 ? 1 : -1) * Math.min(inner, a * 0.45), y: 0, r: a * 0.29 } : null;
  // the date where the client put it: 3, between 4 and 5, or 6
  const dateXY = clock(Math.min(mR - 3.2, a - 3.2), (dateHour(d) ?? 3) * 30);
  const date = c.datePos && d.dateWindow && !skeleton ? { x: d.datePosition === 'at-3' ? Math.min(mR - 3.2, a - 3.2) : dateXY[0], y: d.datePosition === 'at-3' ? 0 : dateXY[1], w: 3.3, h: 2.6 } : null;
  const spots = skeleton || x.subdials.own ? [] : [c.moon, c.gauge].filter(Boolean).map(turned);
  const ownRing = !skeleton && d.dialLayout === 'layered';
  const R = Math.max(a, b);
  let ring = null;

  if (!skeleton) {
    const info = { d, a, b, ink, c, shaped, edge, occupiedPrint: (date && Math.round(dateHour(d) ?? 0) === 6) || subs.some((q) => q.pos === 6 || (-q.y + q.r > (shaped ? b : a) * 0.4 - 1.2 && -q.y - q.r < (shaped ? b : a) * 0.4 + a * 0.11 + 1.2 && Math.abs(q.x) - q.r < a * 0.34)), skeleton, ownRing, free: x.details };
    const dialOutline = shapeFrom(outline(dialShape, a + 0.1, b + 0.1, a * 0.13));
    for (const s of subs) dialOutline.holes.push(circlePath(s.x, s.y, s.r));
    if (oh) dialOutline.holes.push(circlePath(oh.x, oh.y, oh.r));
    if (date) { const h = new THREE.Path(); h.moveTo(date.x - date.w / 2, date.y - date.h / 2); h.lineTo(date.x - date.w / 2, date.y + date.h / 2); h.lineTo(date.x + date.w / 2, date.y + date.h / 2); h.lineTo(date.x + date.w / 2, date.y - date.h / 2); h.closePath(); dialOutline.holes.push(h); }
    const tx = dialTextures(info, bag, texSize);
    const finish = dialSurface(d); // colour3d.js: how each finish takes the light, held to the Front's colours by test/colour3d.test.js
    const dialMat = kit.physical({ map: tx.map, side: THREE.FrontSide, ...finish });
    if (finish.metalness > 0.3) dialMat.metalnessMap = tx.mask;
    if (tx.normal) { dialMat.normalMap = tx.normal; if (info.cut) dialMat.normalScale = new Vector2(info.cut, info.cut); }
    if (d.dialFinish === 'sunburst') sunray(dialMat, uniforms.sun);
    mesh(root, planarUV(new THREE.ShapeGeometry(dialOutline, 96), R), dialMat);
  }

  const recessWall = (cx, cy, r, depth, mat = kit.metal(mixHex(d.dialColor, '#d0d0d0', 0.35), 'satin')) => mesh(root, lathe([[r, 0], [r - depth * 0.8, -depth]], 96), mat, { position: [cx, cy, 0] });
  const torus = (cx, cy, z, r, tube, mat) => mesh(root, new THREE.TorusGeometry(r, tube, 16, 160), mat, { position: [cx, cy, z] });

  /* rehaut / chapter wall up to the crystal */
  mesh(root, loft(dialShape, a, b, [[-0.02, skeleton ? -3.6 : -0.02], [-0.05, 0.35], [-Math.min(0.55, Math.max(0.2, bA - a - 0.1)), zCase - 0.3]], { planar: false, corner: a * 0.13 }), kit.metal(kit.color, d.caseFinish === 'beadblast' ? 'bead' : 'satin'));
  if (!shaped && !skeleton && !ownRing) {
    for (let i = 0; i < 60; i += 1) {
      if (i % 5 === 0) continue;
      const [px, py] = clock(a + 0.14, i * 6);
      mesh(root, new THREE.BoxGeometry(0.07, 0.07, 0.7), kit.dark, { position: [px, py, 0.55], cast: false }).rotation.z = -rad(i * 6);
    }
  }

  /* chapter ring */
  const style = d.chapterRing;
  if ((skeleton && style !== 'none') || ownRing) {
    const width = clamp(a * (style === 'slim' ? 0.17 : 0.27), 2.2, style === 'slim' ? 2.8 : 5.0);
    const arc = skeleton && style === 'arc' && !shaped;
    const z = skeleton ? (arc ? 0.75 : 0.12) : 0.42;
    const tone = d.chapterColor;
    ring = { width, arc, z, ...chapterRing({ root, kit, bag, shape: dialShape, a, b, width, tone, z, thickness: arc ? 1.0 : skeleton ? 0.45 : 0.42, arc, texSize }) };
  }

  /* subdials */
  const subHands = [];
  root.userData.subdialSpots = subs.map((q) => ({ index: q.sd.index, x: q.x, y: q.y, r: q.r })); // picking: which small dial a click on the dial lands in
  for (const s of subs) {
    const sd = s.sd, size = 512, cv = canvas(size), g2 = cv.getContext('2d'), k = size / (2 * s.r), r = s.r;
    const tint = subdialColours(sd, { dialBase: dialBaseColor(d), ink, tone: null, shade: (hex, amt) => mixHex(hex, amt > 0 ? '#ffffff' : '#000000', Math.abs(amt)) });
    const flat = sd.finish === 'flat';
    g2.setTransform(k, 0, 0, k, size / 2, size / 2);
    const open = skeleton && !tint.own; // on an openworked watch a small dial is an open ring over the movement, as in the drawing
    if (open) { tint.ink = '#eee6d2'; g2.clearRect(-r, -r, 2 * r, 2 * r); g2.globalAlpha = 0.35; g2.fillStyle = tint.fill; g2.beginPath(); g2.arc(0, 0, r, 0, TAU); g2.fill(); g2.globalAlpha = 1; } else { g2.fillStyle = tint.fill; g2.fillRect(-r, -r, 2 * r, 2 * r); }
    if (sd.finish === 'snailed' && !skeleton) for (let q = 0.12; q < r * 0.72; q += 0.14) { g2.strokeStyle = Math.round(q / 0.14) % 2 ? 'rgba(255,255,255,.13)' : 'rgba(0,0,0,.2)'; g2.lineWidth = 0.07; g2.beginPath(); g2.arc(0, 0, q, 0, TAU); g2.stroke(); }
    g2.strokeStyle = tint.ink; g2.fillStyle = tint.ink; g2.textAlign = 'center'; g2.textBaseline = 'middle';
    const word = (t, tr, deg, px) => { const [p, q] = clock(tr, deg); g2.font = `500 ${px}px ${SANS}`; g2.fillText(String(t), p, -q + px * 0.04); };
    if (sd.shows === 'moon') {
      // the window: a half disc with two shoulders, night blue behind, a gold moon and stars
      const m = r * 0.86, win = () => { g2.beginPath(); g2.arc(0, r * 0.3, m, Math.PI, 0); g2.arc(m / 2, r * 0.3, m / 2, 0, Math.PI, true); g2.arc(-m / 2, r * 0.3, m / 2, 0, Math.PI, true); g2.closePath(); };
      g2.save(); win(); g2.clip(); g2.fillStyle = '#0f1b4d'; g2.fillRect(-r, -r, 2 * r, 2 * r);
      g2.fillStyle = '#f0d38a'; g2.beginPath(); g2.arc(-m * 0.22, r * 0.3 - m * 0.5, m * 0.36, 0, TAU); g2.fill();
      g2.fillStyle = '#f6e7b8'; for (const [sx, sy, sr] of [[0.45, -0.62, 0.05], [0.68, -0.3, 0.04], [0.2, -0.84, 0.035], [-0.72, -0.28, 0.04]]) { g2.beginPath(); g2.arc(m * sx, r * 0.3 + m * sy, m * sr, 0, TAU); g2.fill(); }
      g2.restore(); g2.strokeStyle = '#d9b565'; g2.lineWidth = 0.14; win(); g2.stroke();
    } else if (sd.shows === 'reserve') {
      g2.lineWidth = 0.14; g2.beginPath(); g2.arc(0, 0, r * 0.8, rad(-210), rad(30)); g2.stroke();
      g2.strokeStyle = '#c8402a'; g2.lineWidth = Math.max(0.3, r * 0.08); g2.beginPath(); g2.arc(0, 0, r * 0.8, rad(-210), rad(-174)); g2.stroke();
      g2.strokeStyle = tint.ink; g2.lineWidth = 0.16; for (const t of [-120, -60, 0, 60, 120]) { const [p, q] = clock(r * 0.8, t), [u, v] = clock(r * 0.66, t); g2.beginPath(); g2.moveTo(p, -q); g2.lineTo(u, -v); g2.stroke(); }
      if (r > 2.5) { word('0', r * 0.5, -120, r * 0.22); word(c.reserve ?? 40, r * 0.5, 120, r * 0.22); }
    } else if (SCALES[sd.shows]) {
      const sc = SCALES[sd.shows], letters = typeof sc.figures[0][0] === 'string', n = r > 3 || sc.ticks <= 31 ? sc.ticks : sc.ticks / 5;
      for (let i = 0; i < n; i++) {
        const kk = n === sc.ticks ? i : i * 5, long = kk % sc.long === 0, deg = (kk * 360) / sc.ticks, quarter = sc.figures.some(([, at0]) => Math.abs(at0 - deg) < 0.01);
        if (letters) { const [p, q] = clock(r - 0.55, ((i + 0.5) * 360) / n); g2.beginPath(); g2.arc(p, -q, 0.1, 0, TAU); g2.fill(); continue; }
        const [p, q] = clock(r - 0.3, deg), [u, v] = clock(r - 0.3 - (quarter ? Math.min(0.95, r * 0.2) : long ? Math.min(0.6, r * 0.13) : Math.min(0.32, r * 0.07)), deg);
        g2.lineWidth = (long ? 0.11 : 0.05) * (open ? 2 : 1); g2.beginPath(); g2.moveTo(p, -q); g2.lineTo(u, -v); g2.stroke();
      }
      if (r > 2.5 && !open) for (const [t, deg] of sc.figures) word(t, r * (letters ? 0.66 : 0.56), deg, r * (letters ? (sc.ticks > 7 ? 0.19 : 0.23) : 0.23));
    }
    if (flat) { g2.strokeStyle = tint.ink; g2.lineWidth = 0.1; g2.beginPath(); g2.arc(0, 0, r - 0.12, 0, TAU); g2.stroke(); }
    // a colour of its own is lacquer: it takes almost nothing from the room, so black stays black and white stays white under the glass
    const disc = kit.physical({ map: texture(bag, cv, { srgb: true, wrap: false }), metalness: tint.own || d.dialFinish === 'matte' || d.dialFinish === 'enamel' ? 0 : 0.45, roughness: tint.own ? 0.92 : 0.4, ...(tint.own && { envMapIntensity: 0.12, specularIntensity: 0.15 }), ...(open && { transparent: true, depthWrite: false }) });
    const sunk = !flat && !skeleton;
    mesh(root, planarUV(new THREE.CircleGeometry(r, 96), r), disc, { position: [s.x, s.y, skeleton ? 0.03 : flat ? -0.005 : -0.3] });
    { const mark = new THREE.Group(); mark.position.set(s.x, s.y, 0); mark.userData.subdial = { index: sd.index, shows: sd.shows, r }; root.add(mark); } // read back by hourCensus
    if (sunk) recessWall(s.x, s.y, r + 0.02, 0.3);
    // the ring round it: polished metal as the indices, the colour asked for, or none
    if (sd.ring !== 'none') torus(s.x, s.y, skeleton ? 0.06 : 0.02, r + 0.06, sd.ring ? Math.max(0.14, r * 0.035) : skeleton ? 0.26 : 0.09, sd.ring ? kit.physical({ color: sd.ring, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.08 }) : handMat.applied);
    if (sd.shows === 'moon' || sd.shows === 'decor') continue;
    // its own small hand, in its own colour and shape, pointing where the drawing points it
    const tone = sd.hand || (tint.own ? tint.hand : null), painted = tone ? kit.physical({ color: tone, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.08 }) : null;
    // the very outline the drawing fills (subdialart.js handPoints), raised into a small hand
    const h = new THREE.Group(); h.userData.moving = true;
    mesh(h, slab(shapeFrom(handPoints(sd.handStyle, r).map(([px, py]) => [px, -py])), 0.1, 0.03), painted ?? handMat.base, { position: [0, 0, 0.02] });
    h.userData.subdialHand = { index: sd.index, style: sd.handStyle, colour: tone || '' };
    h.position.set(s.x, s.y, 0.12); root.add(h);
    h.rotation.z = -rad(handAngle(sd.shows, sd.at));
    if (sd.shows === 'seconds') subHands.push(h);
    mesh(root, lathe([[0.55, 0], [0.5, 0.28], [0.01, 0.34]], 32), handMat.applied, { position: [s.x, s.y, 0.1] });
  }

  /* moon phase and power-reserve gauge: small displays the calibre drives */
  for (const [hour, kindOf] of skeleton || x.subdials.own ? [] : [[c.moon, 'moon'], [c.gauge, 'gauge']]) if (hour) {
    const pos = turned(hour), [px, py] = clock(shaped && pos === 6 ? b * 0.5 : inner, pos * 30), r = Math.min(a * 0.27, inner * 0.62) * (kindOf === 'moon' ? 0.92 : 0.86);
    const size = 512, cv = canvas(size), g2 = cv.getContext('2d'), k = size / (2 * r);
    g2.setTransform(k, 0, 0, k, size / 2, size / 2);
    if (kindOf === 'moon') {
      g2.fillStyle = dialBaseColor(d); g2.fillRect(-r, -r, 2 * r, 2 * r);
      // the window: a half disc with two shoulders, night blue behind, a gold moon and stars
      g2.save(); g2.beginPath(); g2.arc(0, r * 0.3, r * 0.92, Math.PI, 0); g2.arc(r * 0.46, r * 0.3, r * 0.46, 0, Math.PI, true); g2.arc(-r * 0.46, r * 0.3, r * 0.46, 0, Math.PI, true); g2.closePath(); g2.clip();
      g2.fillStyle = '#0f1b4d'; g2.fillRect(-r, -r, 2 * r, 2 * r);
      g2.fillStyle = '#f0d38a'; g2.beginPath(); g2.arc(-r * 0.2, -r * 0.2, r * 0.34, 0, TAU); g2.fill();
      g2.fillStyle = '#f6e7b8'; for (const [sx, sy, sr] of [[0.45, -0.3, 0.05], [0.66, 0, 0.04], [0.2, -0.52, 0.035], [-0.7, 0.02, 0.04]]) { g2.beginPath(); g2.arc(r * sx, r * sy, r * sr, 0, TAU); g2.fill(); }
      g2.restore();
      g2.strokeStyle = '#d9b565'; g2.lineWidth = 0.14; g2.beginPath(); g2.arc(0, r * 0.3, r * 0.92, Math.PI, 0); g2.arc(r * 0.46, r * 0.3, r * 0.46, 0, Math.PI, true); g2.arc(-r * 0.46, r * 0.3, r * 0.46, 0, Math.PI, true); g2.closePath(); g2.stroke();
    } else {
      g2.fillStyle = mixHex(dialBaseColor(d), dark ? '#ffffff' : '#000000', 0.05); g2.fillRect(-r, -r, 2 * r, 2 * r);
      g2.strokeStyle = ink; g2.fillStyle = ink; g2.lineWidth = 0.12; g2.beginPath(); g2.arc(0, r * 0.25, r * 0.8, rad(-152), rad(-28)); g2.stroke();
      g2.strokeStyle = '#c8402a'; g2.lineWidth = 0.34; g2.beginPath(); g2.arc(0, r * 0.25, r * 0.8, rad(-152), rad(-128)); g2.stroke();
      g2.font = `500 ${r * 0.22}px ${SANS}`; g2.textAlign = 'center'; g2.textBaseline = 'middle'; g2.fillText('0', -r * 0.5, r * 0.3); g2.fillText('40', r * 0.5, r * 0.3);
    }
    mesh(root, planarUV(new THREE.CircleGeometry(r, 96), r), kit.physical({ map: texture(bag, cv, { srgb: true, wrap: false }), metalness: 0.1, roughness: 0.45 }), { position: [px, py, 0.012] });
    if (kindOf === 'gauge') { const h = makeHand({ kit, mats: handMat, style: 'needle', length: r * 0.7, width: 0.22, tail: r * 0.15 }); h.position.set(px, py - r * 0.25, 0.14); h.rotation.z = -rad(34); root.add(h); }
  }

  /* date window */
  if (date) {
    const cv = canvas(256, 200), g2 = cv.getContext('2d');
    const discTone = d.dateDisc === 'black' ? '#15161a' : d.dateDisc === 'matched' ? dialBaseColor(d) : '#f6f3ea';
    g2.fillStyle = discTone; g2.fillRect(0, 0, 256, 200);
    g2.fillStyle = lumaOf(discTone) > 0.55 ? '#121317' : '#f1efe8'; g2.font = `600 150px ${SANS}`; g2.textAlign = 'center'; g2.textBaseline = 'middle'; g2.fillText('24', 128, 108);
    mesh(root, new THREE.PlaneGeometry(date.w, date.h), kit.physical({ map: texture(bag, cv, { srgb: true, wrap: false }), roughness: 0.55 }), { position: [date.x, date.y, -0.34] });
    const rect = (w, h) => [[date.x - w, date.y - h], [date.x + w, date.y - h], [date.x + w, date.y + h], [date.x - w, date.y + h]];
    const frame = shapeFrom(rect(date.w / 2 + 0.34, date.h / 2 + 0.34));
    frame.holes.push(new THREE.Path(rect(date.w / 2 - 0.05, date.h / 2 - 0.05).reverse().map((p) => new Vector2(...p))));
    mesh(root, slab(frame, 0.34, 0.14), handMat.applied);
  }

  part('movement');
  /* open heart */
  if (oh) {
    mesh(root, new THREE.CircleGeometry(oh.r + 0.5, 96), kit.physical({ color: '#8b8f96', metalness: 1, roughness: 0.55, roughnessMap: texture(bag, perlageCanvas(), { repeat: 0.2 }) }), { position: [oh.x, oh.y, -Math.min(3, c.height * 0.6)] });
    recessWall(oh.x, oh.y, oh.r + 0.1, 1.4);
    const bal = balanceAssembly(kit, root, oh.r * 0.72);
    bal.group.position.set(oh.x, oh.y, -1.25);
    if (motion) tickers.push((t) => bal.tick(t, (c.vph || 21600) / 3600));
    const jewels = jeweller(kit);
    mesh(root, slab(capsule(oh.x - oh.r * 1.05, oh.y - oh.r * 0.45, oh.x, oh.y, oh.r * 0.4, oh.r * 0.2), 0.45, 0.14), [kit.metal('#cdd0d6', 'brushed'), kit.metal('#eef0f4', 'polished')], { position: [0, 0, -0.75] });
    jewels.jewel(root, oh.x, oh.y, -0.26, 0.42);
    torus(oh.x, oh.y, 0.06, oh.r + 0.2, 0.26, handMat.applied);
  }

  part('dial');
  /* skeleton: the movement is the dial */
  if (skeleton) {
    const arc = ring?.arc;
    const open = Math.min(a, b) - (ring && !arc ? ring.width - 0.15 : 0.05);
    const move = skeletonMovement(kit, bag, { R: open, closed: !window_, d, vph: c.vph, engraved: carveOn.movement ? engraved : null });
    move.userData.moving = true;
    root.add(move); if (motion) tickers.push(move.userData.tick);
    if (!ring) torus(0, 0, 0.0, open, 0.22, handMat.applied);
    if (window_ && !shaped) mesh(root, slab(annulus(open - 0.2, a + 0.2), 0.6, 0.18, 128), [kit.physical({ color: '#8f929a', metalness: 1, roughness: 0.42, roughnessMap: texture(bag, perlageCanvas(), { repeat: 1.9 }) }), kit.polished], { position: [0, 0, -3.3] });
    if (shaped) {
      const plate = shapeFrom(outline(dialShape, a + 0.1, b + 0.1, a * 0.13));
      plate.holes.push(circlePath(0, 0, open));
      if (!ring) mesh(root, slab(plate, 0.6, 0.18), [engrave(bag, kit.top, engraved || 'geometric', 'tile', 7), kit.polished], { position: [0, 0, -1.0] });
    }
  }

  part('markers');
  /* indices */
  buildIndices({ d, x, c, a, b, shaped, edge, root, kit, mats: handMat, subs, date, oh, ring, dark, spots, z: ring ? ring.z : 0.02, skip12: x.personal.marks.some((p) => p.ok && p.replaces12) || detailHours(x).includes(12), spots: [...(spots ?? []), ...detailHours(x)] }); // free design: a figure or a stone stands in for the marker at its hour
  if (d.gemSetting === 'pave' && d.gem !== 'none' && !skeleton) {
    const step = d.gemSize + 0.08, spots = [];
    for (let row = -Math.ceil(b / step / 0.87) - 1; row <= b / step / 0.87 + 1; row++) for (let col = -Math.ceil(a / step) - 1; col <= a / step + 1; col++) {
      const px = col * step + (row % 2 ? step / 2 : 0), py = row * step * 0.87;
      if (shaped ? Math.abs(px) > a - step * 0.7 || Math.abs(py) > b - step * 0.7 : Math.hypot(px, py) > a - step * 0.7) continue;
      if (Math.hypot(px, py) < 1.8) continue;
      spots.push([px, py]);
    }
    setStones(root, brilliant(), gemMaterial(d, kit), spots.map(([px, py]) => ({ p: [px, py, 0.04], s: d.gemSize / 2, tilt: 0.2 })));
    // a grain of metal in every gap between three stones
    const grains = [];
    for (const [px, py] of spots) for (const sgn of [1, -1]) grains.push({ p: [px + step / 2, py + sgn * step * 0.29, 0.1], s: d.gemSize * 0.13 });
    setStones(root, cached('bead', () => kept(new THREE.SphereGeometry(1, 12, 8))), kit.metal(GOLD.test(kit.caseKey) ? kit.color : '#eceef2', 'polished'), grains);
  }

  part('hands');
  /* hands */
  const reach = Math.min(a, b);
  const hub = (z, r, mat) => mesh(root, lathe([[r, z - 0.35], [r, z - 0.05], [r * 0.82, z + 0.05], [0.01, z + 0.08]], 48), mat);
  const place = (h, deg, z) => { h.position.z = z; h.rotation.z = -rad(deg); root.add(h); return h; };
  const top = mm.hands - 0.3;
  const zHour = skeleton ? Math.max(0.75, top * 0.42) : top * 0.34, zMin = Math.max(zHour + 0.42, top * 0.62), zSec = zMin + 0.42;
  place(makeHand({ kit, mats: handMat, style: d.handStyle, length: reach * (ring && !ring.arc ? 0.56 : 0.57), width: Math.max(0.95, reach * 0.078), hour: true, lume: d.handLume === 'plain' ? 'none' : d.lume, lumeHex: d.handLumeTint, tipHex: d.handTipTint }), -55, zHour);
  hub(zHour + 0.25, 1.45, handMat.base);
  place(makeHand({ kit, mats: handMat, style: d.handStyle, length: reach * 0.86, width: Math.max(0.72, reach * 0.058), hour: false, lume: d.handLume === 'plain' ? 'none' : d.lume, lumeHex: d.handLumeTint, tipHex: d.handTipTint }), 60, zMin);
  hub(zMin + 0.25, 1.15, handMat.base);
  if (c.complications.includes('gmt')) {
    const orange = kit.physical({ color: '#e2571f', metalness: 0.4, roughness: 0.25, clearcoat: 1 });
    place(makeHand({ kit, mats: { base: orange, applied: orange }, style: 'gmt', length: reach * 0.82, width: 0.3 }), 128, zHour * 0.6);
  }
  let seconds = null;
  if (!c.complications.includes('smallseconds') && !skeleton) {
    const chrono = c.complications.includes('chrono');
    const red = kit.physical({ color: '#cf3f22', metalness: 0.4, roughness: 0.25, clearcoat: 1 });
    const h = makeHand({ kit, mats: chrono ? { base: red, applied: red } : handMat, style: 'seconds', length: reach * 0.92, width: 0.17, tail: reach * 0.24 });
    if (d.secondsTint) tintAll([h], d.secondsTint); // free design: the seconds hand in any colour
    place(h, chrono ? 0 : 212, zSec);
    hub(zSec + 0.2, 0.75, chrono ? red : handMat.base);
    if (!chrono) seconds = h;
  } else if (skeleton && !c.complications.includes('smallseconds')) {
    // on an openworked dial the running second stays slender
    const h = makeHand({ kit, mats: handMat, style: 'seconds', length: reach * 0.68, width: 0.12, tail: reach * 0.2 });
    place(h, 212, zSec); seconds = h;
  }
  mesh(root, new THREE.SphereGeometry(0.36, 24, 12), kit.metal('#e8eaee', 'polished'), { position: [0, 0, zSec + 0.28] });

  /* running seconds */
  const beats = isElectric(c) ? 1 : (c.vph || 21600) / 3600;
  if (motion) {
    tickers.push((t) => {
      const stepped = Math.floor(t * beats) / beats;
      if (seconds) seconds.rotation.z = -rad(212 + stepped * 6);
      for (const h of subHands) h.rotation.z = -rad(120 + stepped * 6);
    });
  }

  part('crystal');
  /* crystal */
  {
    const ar = d.arCoating;
    const glass = crystalGlass(THREE, kit, d); // crystal3d.js: the coating decides how much of the room the glass mirrors, and in which colour
    const ca = shaped ? a + 0.55 : Math.min(a + 0.75, bA - 0.2), cb = shaped ? b + 0.55 : ca;
    const rise = { flat: 0.12, domed: Math.max(1.2, mm.crystal - 0.4), box: mm.crystal }[d.crystalShape];
    const z0 = zBezel - 0.15;
    const edgeZ = d.crystalShape === 'box' ? z0 + rise * 0.72 : d.crystalShape === 'domed' ? z0 + 0.25 : z0;
    const topZ = Math.max(crystalTop, z0 + rise);
    const profile = [];
    const full = Math.min(ca, cb);
    if (d.crystalShape === 'box') {
      profile.push([0, z0]);
      for (let i = 0; i <= 8; i++) { const t = (i / 8) * (Math.PI / 2); profile.push([1.1 * (1 - Math.cos(t)), edgeZ - 0.2 + (topZ - edgeZ) * 0.85 * Math.sin(t)]); }
      for (let i = 1; i <= 8; i++) { const t = i / 8; profile.push([lerp(1.1, full * 0.97, t), lerp(edgeZ - 0.2 + (topZ - edgeZ) * 0.85, topZ, 1 - (1 - t) ** 2)]); }
    } else {
      for (let i = 0; i <= 26; i++) {
        const t = i / 26;
        const h = d.crystalShape === 'domed' ? 1 - (1 - t) ** 2.6 : Math.min(1, t * 14) ** 0.5;
        profile.push([full * 0.985 * t ** (d.crystalShape === 'domed' ? 1.15 : 1), edgeZ + (topZ - edgeZ) * h]);
      }
    }
    const last = profile.at(-1);
    mesh(root, new THREE.ShapeGeometry(shapeFrom(outline(dialShape, ca - last[0], cb - last[0], 0.3)), 48), glass, { cast: false, receive: false, position: [0, 0, last[1]] });
    mesh(root, loft(dialShape, ca, cb, profile, { corner: shaped ? a * 0.2 : undefined }), glass, { cast: false, receive: false }).renderOrder = 10;
    // studio light (begin): a soft band of the lamp lies across the glass, so the glass is felt and the dial stays readable
    {
      // (the lamp is seen in the glass where a coated sapphire shows it: a soft crescent along the upper-left edge and a fainter one
      // opposite, outside the ring where small dials sit; nothing lies across the middle, so black small dials stay equally black)
      const streak = cached(`glass-sheen-${shaped ? 'shaped' : 'round'}`, () => {
        const S = 256, c = canvas(S), x = c.getContext('2d'), img = x.createImageData(S, S), p = shaped ? 5 : 2;
        for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
          const px = (i + 0.5) / S * 2 - 1, py = 1 - (j + 0.5) / S * 2;
          const r = (Math.abs(px) ** p + Math.abs(py) ** p) ** (1 / p), th = Math.atan2(py, px);
          const lit = Math.max(0, Math.cos(th - 2.3)), back = Math.max(0, Math.cos(th - 2.3 - Math.PI));
          const v = 0.62 * Math.exp(-(((r - 0.85) / 0.05) ** 2)) * lit ** 2.2 + 0.2 * Math.exp(-(((r - 0.875) / 0.03) ** 2)) * back ** 3;
          img.data.set([255, 255, 255, clamp(v, 0, 1) * 255], (j * S + i) * 4);
        }
        x.putImageData(img, 0, 0);
        return c;
      });
      const R = Math.min(ca, cb) * 0.93;
      const band = new THREE.MeshBasicMaterial({ map: texture(bag, streak, { srgb: true, wrap: false }), transparent: true, opacity: { none: 0.34, inside: 0.24, both: 0.15 }[ar], blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
      bag.push(band);
      const g = new THREE.ShapeGeometry(shapeFrom(outline(dialShape, R * (ca / Math.min(ca, cb)), R * (cb / Math.min(ca, cb)), 0.3)), 48);
      const uv = g.attributes.uv, pos = g.attributes.position;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5 + pos.getX(i) / (2 * ca), 0.5 + pos.getY(i) / (2 * cb));
      mesh(root, g, band, { cast: false, receive: false, position: [0, 0, topZ + 0.02] }).renderOrder = 11;
    }
    // studio light (end)
    // the ground edge of the glass catches a thin line of light
    const rimMat = kit.physical({ color: '#aab8c8', metalness: 1, roughness: 0.04, transparent: true, opacity: 0.5, depthWrite: false });
    mesh(root, loft(dialShape, ca, cb, [[0.0, z0], [0.0, z0 + 0.22], [0.16, z0 + 0.3]], { planar: false, corner: shaped ? a * 0.2 : undefined }), rimMat, { cast: false });
    crystalEdge({ THREE, mesh, loft, kit }, { root, d, dialShape, ca, cb, profile, z0, corner: shaped ? a * 0.2 : undefined }); // crystal3d.js: the edge tells flat, domed and box apart
  }

  part('strap');
  /* strap or bracelet */
  const strapPoints = buildStrap({ d, root: strapSide, kit, bag, lw, B, lug, zStrap, bars, extra: [topExtra, 0], startTop: G.top ? strapStartTop : null, fine: texSize > 2048, free: x.details.some((p) => p.host === 'strap') ? x : null, lugOut: tipOut });

  // what the camera has to hold: the head's extremes, crown and pushers included
  const head = [];
  for (let i = 0; i < 16; i++) {
    const p = caseOutline[Math.floor((i / 16) * caseOutline.length)];
    for (const z of [zBack, zCase + mm.bezel]) head.push(new Vector3(p.x, p.y, z));
  }
  for (const s of [1, -1]) for (const t of [1, -1]) head.push(new Vector3(s * (lw + 3), t * (lug + (t > 0 ? topExtra : 0)), zTipTop));
  if (crownAt !== 12) head.push(new Vector3(...clock(flankR(crownDeg) + 5.5, crownDeg), zCrown));
  // a sideways dial: turn the head forward again; the lugs and strap in `strapSide` end where they always are
  let whole = root;
  if (sideways) {
    root.rotation.z = -Math.PI / 2;
    whole = new THREE.Group(); whole.add(root);
    for (const p of head) if (Math.abs(p.z - zTipTop) > 1e-6) p.set(p.y, -p.x, p.z);
  }

  part(null);
  mergeStill(root);
  addDetails({ d, x, root, bag, a, b, A, B, shaped, zDial: 0, zCase, zBezel, zBack, zFlank: (zLow + 0.9 + flankTop) / 2, flankTall: flankTop - (zLow + 0.9), lugTop, lug, zCrown, crownTip: clock(flankR(crownDeg) - 0.3 - G.sink + crownLen + 0.05, crownDeg), applied: `#${handMat.applied.color.getHexString()}`, ink, dialBase: dialBaseColor(d), texSize }); // free design: stones, inlays and what is painted in the dial (details3d.js)
  // the client's own words and marks, on the surfaces just built
  addPersonal({ d, x, root, bag, texture, texSize, zBack, zCrown, zFlank: (zLow + 0.9 + flankTop) / 2, crownDeg, crown: { group: crownGroup, length: crownLen, r: crownR, style: crownMarked && G.style === 'cabochon' ? 'knurled' : G.style, metal: kit.polished }, buckle: strapPoints?.clasp?.frame ? { frame: strapPoints.clasp.frame, side: strapSide } : null, partAt: partAtHit, ctx: { ink, printInk: ring ? (ring.light ? '#17171c' : '#efece2') : ink, applied: gilt ? '#e0ad4c' : '#d5d8de', dialBase: dialBaseColor(d), metal: kit.color } });

  return {
    root: whole, uniforms, tickers,
    meta: { A, B, lug, zBack, head, strap: strapPoints },
    dispose() {
      root.traverse((o) => { if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); });
      for (const item of bag) item.dispose();
    },
  };
}

/* ───────────────────────── strap ───────────────────────── */

/**
 * How tightly the band turns round the side of the wrist, as a radius in mm: the one that makes the closed band
 * (both halves and the head between them) as long round as the wrist it is made for. Both halves share it, so they
 * meet at one depth under the wrist whatever their own starting points.
 */
function wristTurn(perimeter, starts) {
  const y0 = (starts[0] + starts[1]) / 2, want = perimeter / 2 - y0;
  const run = (r) => { // the length of one half that leaves at y0, turns at radius r, and runs back under the wrist to the middle
    let y = y0, th = -0.16, s = 0;
    const ds = 0.25;
    while (th > -Math.PI && s < 400) { th = Math.max(-Math.PI, th - (smooth(clamp((s - 1) / 7, 0, 1)) / r) * ds); y += Math.cos(th) * ds; s += ds; }
    return s + Math.max(0, y);
  };
  let lo = 9, hi = 45;
  for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2; if (run(mid) < want) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}

/**
 * The strap's line on one side of the case: it leaves from between the lugs, turns down round the side of the wrist
 * at radius `turn`, and runs flat along the underside to the middle, where the two halves meet.
 */
function wristPath(yStart, z0, length, sign, turn) {
  const n = 320, pts = [];
  let y = yStart, z = z0, th = -0.16, meets = length;
  const ds = length / n;
  for (let i = 0; i <= n; i++) {
    pts.push({ y: y * sign, z, th });
    // once turned right round, the band runs flat along the underside of the wrist
    const k = th <= -Math.PI ? 0 : smooth(clamp((i * ds - 1) / 7, 0, 1)) / turn;
    th = Math.max(-Math.PI, th - k * ds); y += Math.cos(th) * ds; z += Math.sin(th) * ds;
    if (y <= 0.6 && th < -Math.PI / 2) meets = Math.min(meets, i * ds);
  }
  const at = (s) => {
    const f = clamp(s / ds, 0, n - 0.001), i = Math.floor(f), t = f - i, p = pts[i], q = pts[i + 1], back = Math.min(0, s);
    const th2 = lerp(p.th, q.th, t);
    // a buckled strap: past the place where the two halves meet, the long piece lies on the short one, through its buckle and loops
    const over = path.over;
    if (over && s > path.meets) {
      const o = over.path.at(Math.max(0, over.path.meets - (s - path.meets)));
      return { p: o.p.addScaledVector(o.N, over.lift), T: o.T.negate(), N: o.N, X: new Vector3(sign, 0, 0) };
    }
    const N = new Vector3(0, -Math.sin(th2) * sign, Math.cos(th2));
    const rise = over ? over.lift * smooth(clamp((s - (path.meets - over.from)) / Math.max(1, over.from - 6), 0, 1)) : 0; // it rises to pass over the buckle
    return {
      p: new Vector3(0, lerp(p.y, q.y, t) + Math.cos(th2) * back * sign, lerp(p.z, q.z, t) + Math.sin(th2) * back).addScaledVector(N, rise),
      T: new Vector3(0, Math.cos(th2) * sign, Math.sin(th2)),
      N,
      X: new Vector3(sign, 0, 0),
    };
  };
  const path = { at, length, meets, over: null };
  return path;
}

/** How the padding lies across a strap (u: -1 and 1 are the edges): full over the middle, falling to a flat border where the stitching runs. */
const padAcross = (u) => 1 - smooth(clamp((Math.abs(u) - 0.4) / 0.38, 0, 1));
/** Where the line of stitching runs, as a share of the half width. */
const STITCH_AT = 0.86;

/**
 * A padded strap swept along the path. section(s) -> {w, t, pad}.
 * `relief(u, s)`: extra height moulded into the top face; `stations`: the places along the path to cut it at (closer where there is detail).
 */
function sweepStrap(path, from, to, section, { grow = 0, steps = 160, ridges = 0, vScale = 1, relief = null, stations = null } = {}) {
  const M = 48, pos = [], uv = [], idx = [];
  if (stations) steps = stations.length - 1;
  for (let i = 0; i <= steps; i++) {
    const s = stations ? stations[i] : lerp(from, to, i / steps), f = path.at(s), { w, t, pad } = section(s);
    const hw = w / 2 + grow;
    for (let j = 0; j <= M; j++) {
      const top = j <= M / 2;
      const q = top ? j / (M / 2) : (j - M / 2) / (M / 2);
      const u = top ? 1 - 2 * q : 2 * q - 1;
      const uu = Math.sin((u * Math.PI) / 2); // denser toward the edges
      const roll = Math.sqrt(Math.max(0, 1 - Math.abs(uu) ** 8));
      let n = top ? (t / 2) * roll + pad * padAcross(uu) : -(t / 2) * roll;
      if (top && ridges) n += ridges * Math.exp(-(((Math.abs(uu) - 0.42) / 0.1) ** 2));
      if (top && relief) n += relief(uu, s);
      n += top ? grow : -grow;
      const v = f.p.clone().addScaledVector(f.X, uu * hw).addScaledVector(f.N, n);
      pos.push(v.x, v.y, v.z);
      uv.push(uu * 0.5 + 0.5, s * vScale);
    }
  }
  for (let i = 0; i < steps; i++) for (let j = 0; j < M; j++) {
    const a = i * (M + 1) + j, b = a + M + 1;
    idx.push(a, a + 1, b + 1, a, b + 1, b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function onStrap(path, s, x, n) {
  const f = path.at(s);
  return { f, p: f.p.clone().addScaledVector(f.X, x).addScaledVector(f.N, n) };
}
const basis = (obj, f, p) => { obj.position.copy(p); obj.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(f.X, f.T, f.N)); return obj; };

// ---------- buckle and clasp (begin): every type, shape, metal and finish the catalogue offers, drawn as it is made ----------
/** The buckle's metal as the model shows it: the case's own surfaces when it is matched, else the chosen metal in the chosen finish. */
function buckleMetal3d(d, kit, usual) {
  const b = buckleOf(d);
  if (b.tint) return kit.physical({ color: b.tint, metalness: 0.25, roughness: 0.38, clearcoat: 0.6 }); // free design: a coloured buckle (its own colour, or the coloured case's)
  if (!b.own && b.finish === 'auto') return usual;
  const hex = b.own ? caseColor({ caseMaterial: b.metal, coating: b.coating }) : kit.color;
  if (!b.own && (kit.ceramic || kit.carbon)) return usual;
  return kit.metal(hex, b.finish === 'brushed' ? 'brushed' : b.finish === 'polished' ? 'polished' : d.caseFinish === 'beadblast' ? 'bead' : d.caseFinish === 'brushed' ? 'satin' : 'polished');
}
/** A path that runs `off` millimetres inside the strap (toward the wrist), for the blades of a folding clasp. */
const insidePath = (path, off) => ({ at: (s) => { const f = path.at(s); f.p.addScaledVector(f.N, -off); return f; } });
/**
 * The buckle or clasp of a strap, at the end of the short (12 o'clock) piece.
 * A pin buckle is a frame and a tongue. A folding clasp keeps a smaller frame on top and adds the hinged blades under the strap;
 * a butterfly clasp has two short blades that meet in the middle; the adjusting and diving clasps carry a longer cover.
 */
function buildBuckle({ d, root, kit, twelve, six, section, usual }) {
  const type = claspOf(d), shape = d.buckleShape, metal = buckleMetal3d(d, kit, usual);
  const g = new THREE.Group(); g.userData.part = 'buckle'; root.add(g);
  const s = twelve.length + 0.5, w = section(twelve.length).w / 2 + 1.7;
  const end = twelve.path.at(twelve.length);
  const at = (x2, ds, n = 0) => onStrap(twelve.path, Math.min(twelve.length - 0.01, s), x2, n).p.addScaledVector(end.T, ds);
  { // clasps3d.js: the buckle and the clasps as they are made (what follows is the earlier, simpler build, kept for reference)
    const b = buckleOf(d), plain = !b.tint && !b.own && b.finish === 'auto' && !kit.ceramic && !kit.carbon;
    const face = plain ? (d.caseFinish === 'polished' ? kit.polished : kit.top) : metal;
    const bright = d.caseFinish === 'beadblast' && b.finish === 'auto' ? face : buckleMetal3d({ ...d, buckleFinish: 'polished' }, kit, kit.polished);
    const q = section(twelve.length);
    const made = buildStrapClosure({ THREE, mesh, onStrap, basis }, { g, shape, type, metal: face, bright, dark: kit.dark, end, at, w: q.w / 2, path: twelve.path, L: twelve.length, W: q.w, t0: q.t });
    return type === 'pin' ? { at: twelve.path.at(twelve.length).p, r: 22, frame: (v, u, n) => ({ f: end, p: at(u, v, n) }) } : { at: twelve.path.at(twelve.length + made.centre).p, r: made.reach, frame: (v, u, n) => onStrap(twelve.path, twelve.length + v, u, n) };
  }
  const pin = type === 'pin', reach = 7.8, tilt = 4.1;
  if (!pin) {
    const q = section(twelve.length), made = strapClasp({ d, g, kit, path: twelve.path, L: twelve.length, W: q.w, t0: q.t, type, metal });
    return { at: twelve.path.at(twelve.length + made.centre).p, r: made.reach, frame: (v, u, n) => onStrap(twelve.path, twelve.length + v, u, n) }; // frame: a point on the clasp, for a mark laid on it (personal3d.js)
  }
  if (shape === 'square') {
    // flat bars with crisp corners, cut from plate
    const bar = 1.9, hw = w + 0.35, frame = new THREE.Shape();
    const r = 0.45, y0 = -1.9, y1 = reach + 0.6;
    frame.moveTo(-hw + r, y0); frame.lineTo(hw - r, y0); frame.quadraticCurveTo(hw, y0, hw, y0 + r); frame.lineTo(hw, y1 - r); frame.quadraticCurveTo(hw, y1, hw - r, y1);
    frame.lineTo(-hw + r, y1); frame.quadraticCurveTo(-hw, y1, -hw, y1 - r); frame.lineTo(-hw, y0 + r); frame.quadraticCurveTo(-hw, y0, -hw + r, y0);
    const hole = new THREE.Path();
    hole.moveTo(-hw + bar, y0 + bar); hole.lineTo(-hw + bar, y1 - bar); hole.lineTo(hw - bar, y1 - bar); hole.lineTo(hw - bar, y0 + bar); hole.closePath();
    frame.holes.push(hole);
    const geo = new THREE.ExtrudeGeometry(frame, { depth: 1.3, bevelEnabled: true, bevelThickness: 0.22, bevelSize: 0.22, bevelSegments: 2, curveSegments: 8 });
    geo.translate(0, 0, -0.65);
    basis(mesh(g, geo, metal), end, at(0, 0, 0.15)).rotateX(Math.atan2(tilt, reach)); // the frame stands up over the strap that passes through it
  } else {
    // a round bar bent into a frame: the classic is full and rounded, the tapered one narrows toward its tip
    const k = shape === 'tang' ? 0.62 : 1, soft = shape === 'tang' ? 0.5 : 0.8;
    const pts = [at(-w, -1), at(-lerp(w, w * k, 0.5), reach * 0.5, tilt * 0.5), at(-w * k * soft, reach * 0.93, tilt * 0.93), at(0, reach, tilt), at(w * k * soft, reach * 0.93, tilt * 0.93), at(lerp(w, w * k, 0.5), reach * 0.5, tilt * 0.5), at(w, -1), at(0, -1.4)]; // the frame stands up over the strap that passes through it
    mesh(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true, 'catmullrom', shape === 'tang' ? 0.12 : 0.25), 160, shape === 'tang' ? 0.95 : 1.05, 16, true), metal);
  }
  if (pin) {
    mesh(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3([at(0, -1.2, 0.3), at(0, 0.6, 2.6), at(0, 2.6, 4.05), at(0, reach + 0.5, tilt + 1.55)]), 32, 0.55, 10), metal); // up through the strap's hole, then along the top of the strap to rest over the far bar
  }
  return { at: twelve.path.at(twelve.length).p, r: 22, frame: (v, u, n) => ({ f: end, p: at(u, v, n) }) }; // frame: a point on the buckle, for a mark laid on it (personal3d.js)
}
/** A path shifted `n` millimetres outward (negative: toward the wrist). */
const offsetPath = (path, n) => ({ at: (s) => { const f = path.at(s); f.p.addScaledVector(f.N, n); return f; } });
/**
 * A solid metal plate bent along the path from `from` to `to`: `w` wide (a number, or a function of the place), `t` thick,
 * its middle `n` outside the path and `u` to one side. `round` eases its corners as seen from above; `narrow` tapers the far end.
 */
function plateAlong(path, from, to, n, w, t, { u = 0, round = 0, narrow = 1, step = 0.6 } = {}) {
  const steps = Math.max(2, Math.ceil(Math.abs(to - from) / (round ? Math.min(step, 0.3) : step)));
  const base = typeof w === 'function' ? w : () => w, len = Math.abs(to - from), c = Math.min(0.2, t * 0.3), pos = [], idx = [];
  const wide = (k) => {
    let x = base(lerp(from, to, k)) * lerp(1, narrow, k);
    const e = Math.min(k, 1 - k) * len; // how far from the nearer end
    if (round && e < round) x -= 2 * round * (1 - Math.sqrt(Math.max(0, 1 - (1 - e / round) ** 2)));
    return Math.max(0.3, x);
  };
  const ring = (k) => {
    const f = path.at(lerp(from, to, k)), hw = wide(k) / 2, h = t / 2, cc = Math.min(c, hw * 0.5);
    return [[-hw + cc, h], [hw - cc, h], [hw, h - c], [hw, -h + c], [hw - cc, -h], [-hw + cc, -h], [-hw, -h + c], [-hw, h - c]].map(([x, z]) => f.p.clone().addScaledVector(f.X, u + x).addScaledVector(f.N, n + z));
  };
  const push = (pts) => { const at = pos.length / 3; for (const v of pts) pos.push(v.x, v.y, v.z); return at; };
  for (let i = 0; i <= steps; i++) push(ring(i / steps));
  for (let i = 0; i < steps; i++) for (let j = 0; j < 8; j++) { const a = i * 8 + j, b = i * 8 + ((j + 1) % 8); idx.push(a, a + 8, b + 8, a, b + 8, b); }
  // the faces must look outward whichever way the path runs: test one against the path's own outside
  const v3 = (i) => new Vector3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
  const faces = (a, b, c2) => v3(b).sub(v3(a)).cross(v3(c2).sub(v3(a)));
  if (faces(idx[0], idx[1], idx[2]).dot(path.at(from).N) < 0) for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
  const T0 = path.at(from).T.multiplyScalar(Math.sign(to - from) || 1);
  for (const [k, dir] of [[0, -1], [1, 1]]) {
    const at = push(ring(k)), tri = [];
    for (let j = 1; j < 7; j++) tri.push(at, at + j, at + j + 1);
    const want = (k ? path.at(to).T.multiplyScalar(Math.sign(to - from) || 1) : T0).multiplyScalar(dir);
    if (faces(tri[0], tri[1], tri[2]).dot(want) < 0) for (let i = 0; i < tri.length; i += 3) [tri[i + 1], tri[i + 2]] = [tri[i + 2], tri[i + 1]];
    idx.push(...tri);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(Array.from({ length: (pos.length / 3) * 2 }, (_, i) => (pos[Math.floor(i / 2) * 3 + (i % 2)] ?? 0) * 0.1), 2));
  g.setIndex(idx);
  const flat = g.toNonIndexed(); // crisp edges: a clasp is cut and folded from plate
  g.dispose();
  flat.computeVertexNormals();
  return flat;
}
/** The pieces every clasp is built from, laid along one path and measured from one place on it (`zero`): `v` along, `n` outward, `u` across. */
function claspKit(g, path, zero, metal, dark) {
  const plate = (v0, v1, n, w, t, o = {}) => mesh(g, plateAlong(path, zero + v0, zero + v1, n, w, t, o), o.material ?? metal);
  const put = (geo, v, n, u = 0, material = metal) => { const { f, p } = onStrap(path, zero + v, u, n); return basis(mesh(g, geo, material), f, p); };
  /** A round bar lying across the strap. */
  const rod = (v, n, len, r, u = 0, material = metal) => put(new THREE.CylinderGeometry(r, r, len, 24).rotateZ(Math.PI / 2), v, n, u, material);
  /** A round stud standing out of the strap. */
  const stud = (v, n, r, h, u = 0, material = metal) => put(new THREE.CylinderGeometry(r, r, h, 24).rotateX(Math.PI / 2), v, n, u, material);
  /** The two release buttons, one each side. */
  const buttons = (v, n, half, r = 1.15) => { for (const sx of [-1, 1]) { rod(v, n, 1.3, r, sx * (half + 0.6)); rod(v, n, 0.25, r * 0.62, sx * (half + 1.3), dark); } };
  /** Small holes drilled in a side wall, for fine adjustment. */
  const holes = (v0, count, gap, n, half) => { for (const sx of [-1, 1]) for (let k = 0; k < count; k++) rod(v0 + k * gap, n, 0.16, 0.42, sx * (half + 0.03), dark); };
  /** Two blades folded flat on each other under the strap, hinged at `far`. */
  const blades = (near, far, n, w) => {
    const dir = Math.sign(far - near);
    plate(near, far, n, w, 0.8);
    plate(near + dir * 1.6, far - dir * 0.6, n - 0.95, w - 3.2, 0.8);
    rod(far, n - 0.48, w + 1.0, 1.15);
    rod(near, n, w - 2.2, 0.9);
  };
  return { plate, put, rod, stud, buttons, holes, blades };
}
/**
 * A folding clasp on a strap, at the end of the short (12 o'clock) piece, closed and folded flat.
 * The strap end goes into a sleeve: a cover outside, a body inside, walls at the sides with the release buttons, and the open
 * slot the long piece is threaded through. The blades lie under the strap against the wrist, two layers hinged at the far end.
 * A butterfly clasp has no cover: two pairs of blades meet under a small bridge in the middle.
 */
function strapClasp({ d, g, kit, path, L, W, t0, type, metal }) {
  const k = claspKit(g, path, L, metal, kit.dark);
  const shape = d.buckleShape, under = -(t0 / 2 + 0.2); // the inside face of the strap
  const bladeW = Math.max(8, W * 0.74), n1 = under - 1.2 - 0.15 - 0.4;
  if (type === 'butterfly') {
    // folded shut under the strap: the bridge the two halves close into sits mid-way, its buttons showing at the strap's edges,
    // and a pair of blades lies flat each side of it; the leather runs unbroken over the top and nothing passes the strap end
    const mid = -21;
    k.plate(mid - 2.4, mid + 2.4, under - 0.95, W + 1.4, 1.9, { round: shape === 'square' ? 0.3 : 1.2 });
    k.buttons(mid, under - 0.95, (W + 1.4) / 2, 0.9);
    k.blades(mid - 2.6, mid - 19.5, n1, bladeW);
    k.blades(mid + 2.6, mid + 19.5, n1, bladeW);
    return { centre: mid, reach: 26 };
  }
  const cl = { micro: 15, dive: 17 }[type] ?? 9.5, bl = { micro: 34, dive: 36 }[type] ?? 32;
  const cw = W + 2.6, slot = t0 + 2.3, top = t0 / 2 + slot - t0 + 0.6; // the cover's middle: the long piece passes between it and this strap
  const plan = { round: shape === 'square' ? 0.35 : shape === 'tang' ? 1.1 : 2.2, narrow: shape === 'tang' ? 0.84 : 1 };
  k.plate(-cl + 2, 2, top, cw, 1.2, plan); // cover
  k.rod(-cl + 2.1, top - 0.1, cw - 1.2, 0.85); // the knuckle the cover swings on
  k.plate(-1.2, -0.7, top + 0.55, cw * 0.7, 0.25); // a fine step across the cover, where the thumb lifts it
  k.plate(-cl + 2.3, 1.7, under - 0.6, cw - 0.2, 1.2, { round: 0.5 }); // body, under the strap
  for (const sx of [-1, 1]) k.plate(-cl + 3, 1, (top + under - 0.6) / 2, 0.9, top - under + 1.0, { u: sx * (cw / 2 - 0.5) }); // side walls
  k.buttons(-cl / 2 + 2, (top + under - 0.6) / 2, cw / 2 - 0.05);
  k.stud(-cl / 2 + 2 + (type === 'folding' ? 0 : 3), top + 0.6, 1.0, 0.5); // the head of the pin that goes through the strap hole
  k.blades(-cl + 2.4, -bl, n1, bladeW);
  if (type === 'micro') {
    // the slide: a ribbed thumb piece on the cover, and the row of steps it clicks through on each side
    k.plate(-cl + 3.2, -cl + 8.4, top + 0.85, cw * 0.46, 0.7, { round: 0.6 });
    for (let i = 0; i < 4; i++) k.plate(-cl + 4 + i * 1.15, -cl + 4.45 + i * 1.15, top + 1.3, cw * 0.36, 0.3);
    k.holes(-cl + 4, 6, 1.5, top - 1.2, cw / 2);
  } else if (type === 'dive') {
    // the safety flap folded over the cover, its hinge and its lip
    k.plate(-cl + 1.2, -cl + 8.6, top + 1.05, cw * 0.62, 0.8, { round: 0.8 });
    k.rod(-cl + 1.6, top + 0.75, cw, 0.8);
    k.rod(-cl + 8.6, top + 1.15, cw * 0.4, 0.5);
    k.holes(-2.5, 3, 1.7, top - 1.2, cw / 2);
  }
  return { centre: -bl * 0.3, reach: bl * 0.62 };
}
/** The clasp of a metal bracelet, where the two halves meet behind the wrist: cover, fold-over safety, adjusting holes, buttons and blades. */
function buildClasp({ d, root, kit, last, width }) {
  const type = claspOf(d), metal = buckleMetal3d(d, kit, kit.top), bright = buckleMetal3d({ ...d, buckleFinish: d.buckleFinish === 'brushed' ? 'brushed' : 'polished' }, kit, kit.polished);
  const g = new THREE.Group(); g.userData.part = 'buckle'; root.add(g);
  { // clasps3d.js: the clasp of a metal band as it is made (what follows is the earlier, simpler build, kept for reference)
    buildBandClosure({ THREE, mesh, onStrap, basis }, { g, type, metal, bright, dark: kit.dark, path: last.path, L: last.length, W: width });
    return { at: last.path.at(last.length).p, r: 30, width, frame: (v, u, n) => onStrap(last.path, last.length + v, u, n) };
  }
  const k = claspKit(g, last.path, last.length, metal, kit.dark);
  const W = width, top = 1.2, under = -1.3, bladeW = Math.max(8, W * 0.62);
  if (type === 'butterfly') {
    // nothing shows from outside but the seam, a small bridge and the two buttons; the blades fold away under both halves
    k.plate(-2.6, 2.6, 0, W, 2.5, { round: 0.5 });
    k.plate(-2.1, 2.1, 0.5, W * 0.4, 2.6, { round: 0.6, material: bright });
    k.buttons(0, 0, W / 2, 0.95);
    k.blades(-1.6, -20, under - 0.6, bladeW);
    k.blades(1.6, 20, under - 0.6, bladeW);
    return { at: last.path.at(last.length).p, r: 30, width, frame: (v, u, n) => onStrap(last.path, last.length + v, u, n) };
  }
  const len = { micro: 27, dive: 31 }[type] ?? 22, h = len / 2, cw = W + 1.5;
  k.plate(-h, h, top + 0.75, cw, 1.5, { round: 1.3 }); // cover
  for (const sx of [-1, 1]) k.plate(-h + 0.9, h - 0.9, 0.35, 0.8, 3.3, { u: sx * (cw / 2 - 0.4) }); // side walls
  k.blades(h - 1.5, -h + 1.5, under - 0.6, bladeW);
  k.buttons(-h * 0.42, 0.3, cw / 2);
  k.holes(h - 3.2 - (type === 'micro' ? 5 : 2) * 1.6, type === 'micro' ? 6 : 3, 1.6, 0.9, cw / 2); // fine adjustment, drilled in the sides
  // the fold-over safety: a flap hinged at the end of the cover, with a lip to lift it by
  k.plate(-h - 0.6, -h + 7.4, top + 1.9, cw * 0.62, 0.8, { round: 0.9, material: bright });
  k.rod(-h - 0.3, top + 1.2, cw, 0.9);
  k.rod(-h + 7.4, top + 2.0, cw * 0.38, 0.5, 0, bright);
  if (type === 'micro') {
    // the slide that lets the bracelet out a few millimetres: a ribbed thumb piece on the cover
    k.plate(h - 9.5, h - 3, top + 1.8, cw * 0.44, 0.7, { round: 0.6, material: bright });
    for (let i = 0; i < 4; i++) k.plate(h - 8.6 + i * 1.25, h - 8.1 + i * 1.25, top + 2.25, cw * 0.34, 0.3);
  } else if (type === 'dive') {
    // the stepped extension that opens over a wetsuit: its ribs show on the cover
    for (let i = 0; i < 5; i++) k.plate(h - 12 + i * 2.1, h - 11.3 + i * 2.1, top + 1.6, cw * 0.8, 0.3);
  }
  return { at: last.path.at(last.length).p, r: 30, width, frame: (v, u, n) => onStrap(last.path, last.length + v, u, n) };
}
/** Where the buckle or clasp of a design sits on the model, how far it reaches and how wide its band is there: for the close view, and for tests. */
export function claspSpot(design, options = { texSize: 1024, motion: false }) {
  const watch = buildWatch(design, options), spot = watch.meta?.strap?.clasp ?? null;
  watch.dispose();
  return spot;
}
// ---------- buckle and clasp (end) ----------

/** Soft lines pressed along a strap's map, mirrored on both sides: [share of the half width, half width in px, colour]. */
function pressLines(g, W, H, lines) {
  for (const [u, half, ink] of lines) for (const side of [-1, 1]) {
    const x = (0.5 + side * u / 2) * W, wash = g.createLinearGradient(x - half, 0, x + half, 0);
    wash.addColorStop(0, 'rgba(0,0,0,0)'); wash.addColorStop(0.5, ink); wash.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = wash; g.fillRect(x - half, 0, half * 2, H);
  }
}
/** The dye of a made strap: burnished darker toward the edges, and never quite even along its length. */
function burnish(g, W, H, edge = 0.72, seed = 9, blots = 12) {
  g.globalCompositeOperation = 'multiply';
  const across = g.createLinearGradient(0, 0, W, 0), dark = Math.round(255 * edge), mid = Math.round(255 * (edge + (1 - edge) * 0.7));
  for (const [at, v] of [[0, dark], [0.07, mid], [0.2, 255], [0.8, 255], [0.93, mid], [1, dark]]) across.addColorStop(at, `rgb(${v},${v},${v})`);
  g.fillStyle = across; g.fillRect(0, 0, W, H);
  const r = noise(seed);
  for (let i = 0; i < blots; i++) {
    const px = r() * W, py = r() * H, rr = W * (0.18 + r() * 0.3), light = i % 2 === 0;
    g.globalCompositeOperation = light ? 'screen' : 'multiply';
    for (const dy of [-H, 0, H]) {
      const blot = g.createRadialGradient(px, py + dy, 0, px, py + dy, rr);
      blot.addColorStop(0, light ? 'rgba(255,255,255,.06)' : 'rgba(0,0,0,.06)'); blot.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = blot; g.fillRect(px - rr, py + dy - rr, rr * 2, rr * 2);
    }
  }
  g.globalCompositeOperation = 'source-over';
}
/**
 * A leather strap's own maps: u runs across its whole width, v wraps along it. The grain is laid at its true size; the
 * channel the stitching lies in and the creased line beside the edge are pressed into it; the dye is burnished.
 * @returns {{ tint, height, along }} `along`: the length in mm the maps cover
 */
function leatherSkin(key, grain, { wide, tile, floor, stitched, crease = true, edge = 0.72, size = 512, nap = false }) {
  return cached(`skin-${key}-${wide.toFixed(1)}-${stitched}-${size}`, () => {
    const W = size, T = Math.max(8, Math.round((tile / wide) * W)), H = T * 2, per = W / wide;
    const height = canvas(W, H), h = height.getContext('2d');
    for (let x = 0; x < W; x += T) for (let y = 0; y < H; y += T) h.drawImage(grain, x, y, T, T);
    const tint = canvas(W, H), g = tint.getContext('2d');
    g.drawImage(height, 0, 0); g.globalCompositeOperation = 'screen'; g.fillStyle = floor; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'source-over';
    const lines = [...(stitched ? [[STITCH_AT, 0.62 * per, 'rgba(0,0,0,.8)']] : []), ...(crease ? [[0.945, 0.26 * per, 'rgba(0,0,0,.6)']] : [])];
    pressLines(h, W, H, lines);
    pressLines(g, W, H, lines.map(([u, half]) => [u, half * 1.25, 'rgba(0,0,0,.34)']));
    burnish(g, W, H, edge);
    if (nap) { // suede: the nap lies this way and that, in soft strokes along the strap
      const r = noise(57);
      for (let i = 0; i < 240; i++) {
        const px = r() * W, py = r() * H, rr = W * (0.05 + r() * 0.12), light = r() > 0.5;
        g.globalCompositeOperation = light ? 'screen' : 'multiply';
        for (const dy of [-H, 0, H]) {
          g.save(); g.translate(px, py + dy); g.scale(0.3, 1);
          const stroke = g.createRadialGradient(0, 0, 0, 0, 0, rr);
          stroke.addColorStop(0, light ? 'rgba(255,255,255,.075)' : 'rgba(0,0,0,.11)'); stroke.addColorStop(1, 'rgba(0,0,0,0)');
          g.fillStyle = stroke; g.fillRect(-rr, -rr, rr * 2, rr * 2); g.restore();
        }
      }
      g.globalCompositeOperation = 'source-over';
    }
    return { tint, height, along: tile * 2, scale: T / grain.width }; // `scale`: how much smaller the grain is drawn than its own tile (the relief is cut by the same share)
  });
}
/** A reptile hide made up as a strap: the same hide, with the stitching channel pressed in and the edges burnished. */
function hideSkin(kind, fine, stitched) {
  return cached(`hide-skin-${kind}-${fine}-${stitched}`, () => {
    const hide = hideMaps(kind, fine), W = hide.height.width, H = hide.height.height, per = W / 20;
    const height = canvas(W, H), h = height.getContext('2d'), tint = canvas(W, H), g = tint.getContext('2d');
    h.drawImage(hide.height, 0, 0); g.drawImage(hide.tint, 0, 0);
    const lines = stitched ? [[STITCH_AT, 0.62 * per, 'rgba(0,0,0,.8)']] : [];
    pressLines(h, W, H, lines);
    pressLines(g, W, H, lines.map(([u, half]) => [u, half * 1.25, 'rgba(0,0,0,.3)']));
    burnish(g, W, H, 0.74, 23);
    return { tint, height, rough: hide.rough };
  });
}
/** Moulded rubber: a fine soft-touch surface, and (not on plain silicone) a groove moulded along each side. */
function rubberSkin(wide, grooved) {
  return cached(`rubber-skin-${wide.toFixed(1)}-${grooved}`, () => {
    const S = 512, per = S / wide, height = canvas(S), h = height.getContext('2d'), img = h.createImageData(S, S), r = noise(311);
    for (let i = 0; i < img.data.length; i += 4) { const v = 168 + r() * 34; img.data.set([v, v, v, 255], i); }
    h.putImageData(img, 0, 0);
    const lines = grooved ? [[0.7, 0.55 * per, 'rgba(0,0,0,.9)']] : [];
    pressLines(h, S, S, lines);
    const tint = canvas(S), g = tint.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, S, S);
    pressLines(g, S, S, lines.map(([u, half]) => [u, half * 1.3, 'rgba(0,0,0,.42)']));
    burnish(g, S, S, 0.9, 5, 0);
    return { tint, height, along: wide };
  });
}

function buildStrap({ d, root, kit, bag, lw, B, lug, zStrap, bars, extra: reach = [0, 0], startTop = null, fine = false, free = null, lugOut = lw + 2.4 }) {
  const metalBand = d.strap === 'bracelet' || d.strap === 'milanese';
  const wire = bars.length === 2;
  const y0 = d.strap === 'bracelet' ? B - 1.6 : Math.min(B - 1.2, lug - 2.6);
  const circumference = d.wrist * 10 + 18;
  const sides = [
    { sign: 1, length: metalBand ? circumference / 2 : clamp(d.wrist * 4.2, 62, 80) },
    { sign: -1, length: metalBand ? circumference / 2 : clamp(d.wrist * 4.9, 76, 94) + strapTailOf(d) }, // strap details: the loose end, as long as chosen
  ];
  sides.forEach((side, i) => {
    side.start = wire ? bars[i].y : i === 0 && startTop != null ? startTop + (metalBand ? 0.2 : 1.9) : y0 + reach[i]; // with a crown at 12 the strap end sits beyond the crown
    side.lug = lug + reach[i];
  });
  // the closed band is as long round as the wrist: both halves turn at the radius that makes it so
  const turn = wristTurn(circumference, sides.map((side) => side.start));
  sides.forEach((side, i) => {
    side.path = wristPath(side.start, wire ? bars[i].z : zStrap, circumference * 0.75, side.sign, turn);
    // a metal band closes exactly; a leather tail may run a little past the buckle side
    side.length = metalBand ? side.path.meets : side.length;
  });
  if (!metalBand) {
    // a strap is worn buckled: the short piece ends at its buckle just short of the middle of the underside; the long piece comes round,
    // passes through the buckle at its third hole and on through the loops, lying on the short piece (never a loose flap in the air)
    const [short, long] = sides, gapToMiddle = 5;
    short.length = short.path.meets - gapToMiddle;
    long.path.over = { path: short.path, lift: 2.5, from: 15 };
    long.buckleAt = long.path.meets + gapToMiddle;
    long.length = long.buckleAt + 18 + 2 * strapHolesOf(d)[1] + strapTailOf(d);
  }
  // sample points the framing should keep in the picture: most of each half
  const sample = (shares) => sides.flatMap((side) => shares.flatMap((share) => [-lw, lw].map((x) => { const f = side.path.at(side.length * share); return new Vector3(x, f.p.y, f.p.z); })));
  const extent = { near: sample([0.2, 0.3]), loop: sample([0.36, 0.55, 0.75, 1]) };
  // the whole band, its outside face included: what the interactive view keeps in the picture
  extent.whole = sides.flatMap((side) => Array.from({ length: 21 }, (_, i) => side.path.at(side.length * (i / 20))).flatMap((f) => [-lw - 1.5, lw + 1.5].map((x) => new Vector3(x, f.p.y, f.p.z).addScaledVector(f.N, 4))));
  const taperTo = buckleWidthOf(d) / d.lugWidth; // buckle and clasp: a strap ends at the width the buckle is made to
  const width = (s, len) => (d.strap === 'nato' ? lw * 2 - 0.15 : lerp(lw * 2 - 0.15, lw * 2 * taperTo, smooth(clamp(s / (len * 0.8), 0, 1))));

  if (d.strap === 'bracelet') {
    // studio light: every link has the finish of the case top, as the drawing shows it; a mirror centre row read as a dark stripe
    const polishedLink = kit.top;
    const shared = new Map();
    const linkGeo = (w, l, t) => {
      const id = `${w.toFixed(2)}-${l.toFixed(2)}-${t.toFixed(2)}`;
      if (shared.has(id)) return shared.get(id);
      // a link is a rounded bar lying across the band: its section is a soft pillow, its ends chamfered
      const sec = new THREE.Shape(), N = 28, ch = Math.min(0.5, w * 0.12);
      for (let i = 0; i < N; i++) {
        const a = (i / N) * TAU, cs = Math.cos(a), sn = Math.sin(a);
        const px = Math.sign(cs) * Math.abs(cs) ** 0.62 * (l / 2), py = Math.sign(sn) * Math.abs(sn) ** (sn > 0 ? 0.8 : 0.5) * (t / 2);
        if (i) sec.lineTo(px, py); else sec.moveTo(px, py);
      }
      sec.closePath();
      const g = new THREE.ExtrudeGeometry(sec, { depth: w - 2 * ch, bevelEnabled: true, bevelThickness: ch, bevelSize: ch, bevelOffset: -ch, bevelSegments: 3, curveSegments: 8 });
      // extruded along z: lay it across the band (x), section in (y along, z through)
      g.translate(0, 0, -(w - 2 * ch) / 2);
      g.applyMatrix4(new THREE.Matrix4().set(0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1));
      const pos = g.attributes.position, uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) * 0.1, pos.getY(i) * 0.1);
      g.computeVertexNormals();
      shared.set(id, g);
      return g;
    };
    const pitch = 4.3, pins = kit.metal(mixHex(kit.color, '#000000', 0.32), 'satin'); // studio light: the shadow between links, not a black bar
    for (const { path, length, start, lug: tip } of sides) {
      const add = (s, offsetX, w, l, t, lift, material) => {
        const { f, p } = onStrap(path, s, offsetX, lift);
        basis(mesh(root, linkGeo(w, l, t).clone(), material), f, p);
      };
      // solid end link that meets the case between the lugs
      const end = wire ? 3.6 : Math.max(4.4, tip - start + 0.2);
      for (let k = 0; k < 3; k++) add(end / 2, [-lw * 0.67, 0, lw * 0.67][k], k === 1 ? lw * 0.68 - 0.1 : lw * 0.66 - 0.06, end, 3.0, k === 1 ? 0.3 : 0.05, k === 1 ? polishedLink : kit.top);
      for (let s = end + pitch / 2 + 0.12; s < length - pitch * 0.4; s += pitch) {
        const w = width(s, length), t = lerp(2.9, 2.4, s / length);
        const centre = w * 0.38, outer = (w - centre) / 2;
        for (const sx of [-1, 1]) add(s, sx * (centre / 2 + outer / 2), outer - 0.14, pitch - 0.3, t, 0, kit.top);
        add(s + pitch * 0.5, 0, centre - 0.14, pitch - 0.34, t * 0.98, 0.22, polishedLink);
        add(s, 0, w * 0.86, pitch * 1.02, t * 0.5, -0.45, pins);
      }
    }
    // how the links are held: a slotted screw head at each joint on the edge of the band, or the plain end of a pushed pin
    {
      const screws = d.braceletFix === 'screws', spots = [];
      for (const { path, length, start, lug: tip } of sides) {
        const end = wire ? 3.6 : Math.max(4.4, tip - start + 0.2);
        for (let s = end + pitch / 2 + 0.12; s < length - pitch * 0.4; s += pitch) for (const sx of [-1, 1]) spots.push([path, s, sx * (width(s, length) / 2 - 0.02)]);
      }
      const o = new THREE.Object3D(), headMat = screws ? kit.metal(mixHex(kit.color, '#ffffff', 0.25), 'polished') : pins;
      const heads = new THREE.InstancedMesh(new THREE.CylinderGeometry(screws ? 0.56 : 0.3, screws ? 0.56 : 0.3, 0.14, 18).rotateZ(Math.PI / 2), headMat, spots.length);
      const slots = screws ? new THREE.InstancedMesh(new THREE.BoxGeometry(0.16, 0.2, 1.0), kit.dark, spots.length) : null;
      spots.forEach(([path, s, x2], i) => {
        const { f, p } = onStrap(path, s, x2, 0.1);
        basis(o, f, p); o.updateMatrix(); heads.setMatrixAt(i, o.matrix);
        if (slots) { o.rotateX(0.5 + i * 1.7); o.updateMatrix(); slots.setMatrixAt(i, o.matrix); }
      });
      for (const inst of [heads, slots]) if (inst) { if (partNow) inst.userData.part = partNow; inst.userData.fix = d.braceletFix; root.add(inst); }
    }
    for (const g of shared.values()) g.dispose();
    // clasp where the two halves meet behind the wrist
    extent.clasp = asPart('buckle', () => buildClasp({ d, root, kit, last: sides[1], width: width(sides[1].length, sides[1].length) })); // buckle and clasp
    extent.clasp.half = buckleWidthOf(d) / 2 + 3.2;
    return extent;
  }

  const color = new Color(d.strapColor);
  const kind = { silicone: 'rubber', canvas: 'nato' }[d.strap] ?? d.strap; // drawn on the nearest strap, then told apart below
  const leather = ['calf', 'alligator', 'cordovan', 'lizard', 'ostrich', 'suede'].includes(kind);
  let mat, section, extra = {}, edgeMat = null;
  if (kind === 'milanese') {
    const woven = cached('mesh-h', meshHeight);
    const n = texture(bag, cached('mesh-n', () => normalsFrom(woven, 3.4)), { repeat: [lw * 2 / 6, 1 / 6] });
    const ao = texture(bag, cached('mesh-c', () => { const c = canvas(256), g = c.getContext('2d'); g.drawImage(woven, 0, 0); g.globalCompositeOperation = 'screen'; g.fillStyle = '#2c2c2c'; g.fillRect(0, 0, 256, 256); return c; }), { repeat: [lw * 2 / 6, 1 / 6], srgb: true });
    mat = kit.physical({ color: kit.color, map: ao, metalness: 1, roughness: 0.22, normalMap: n, normalScale: new Vector2(1.3, 1.3) });
    section = (s) => ({ w: width(s, sides[0].length), t: 2.0, pad: 0 });
  } else if (kind === 'rubber') {
    // a matt, soft-touch moulding: no gloss, a soft bloom at a slant; grooves along the sides and ribs by the lugs (silicone is moulded smooth)
    const moulded = d.strap !== 'silicone', skin = rubberSkin(lw * 2, moulded), repeat = [1, 1 / skin.along];
    mat = kit.physical({
      color, map: texture(bag, skin.tint, { srgb: true, repeat }), roughness: moulded ? 0.8 : 0.66, metalness: 0, envMapIntensity: 0.85, specularIntensity: 0.6,
      normalMap: texture(bag, cached(`rubber-n-${lw.toFixed(1)}-${moulded}`, () => normalsFrom(skin.height, 2.2)), { repeat }), normalScale: new Vector2(0.8, 0.8),
      sheen: 0.55, sheenRoughness: 0.7, sheenColor: color.clone().offsetHSL(0, -0.1, 0.16),
    });
    section = (s) => ({ w: width(s, sides[0].length), t: lerp(4.0, 2.5, smooth(clamp(s / 42, 0, 1))), pad: lerp(0.75, 0.12, smooth(clamp(s / 34, 0, 1))) });
    if (moulded) {
      const from = 3.2, pitch = 2.5, count = 5, to = from + pitch * count;
      extra = {
        relief: (u, s) => { // five ribs across the strap where it leaves the case
          if (s < from || s > to) return 0;
          const at = (s - from) % pitch, rib = smooth(clamp(Math.min(at, 1.5 - at) / 0.24, 0, 1));
          return 0.42 * rib * (1 - smooth(clamp((Math.abs(u) - 0.46) / 0.12, 0, 1)));
        },
        ribs: [from - 0.4, to + 0.4],
      };
    }
  } else if (kind === 'nato') {
    const n = texture(bag, cached('weave-n', () => normalsFrom(weaveHeight(), 2.5)), { repeat: [lw * 2 / 6, 1 / 6] });
    const stripes = canvas(256, 64), g = stripes.getContext('2d');
    g.fillStyle = d.strapColor; g.fillRect(0, 0, 256, 64);
    if (d.strap !== 'canvas') { // canvas is one plain colour; the stripe belongs to the NATO
      g.fillStyle = mixColour(d.strapColor, lumaOf(d.strapColor) > 0.45 ? '#000000' : '#ffffff', 0.13); g.fillRect(84, 0, 88, 64); // (mixed as the Front mixes it: in linear light a fifth of white turned every colour to pale grey)
      g.fillStyle = mixHex(d.strapColor, '#000000', 0.45); for (const px of [76, 172]) g.fillRect(px, 0, 8, 64);
    }
    g.globalCompositeOperation = 'multiply'; g.globalAlpha = 0.5; g.drawImage(weaveHeight(), 0, 0, 256, 64); g.globalCompositeOperation = 'source-over'; // (the weave shades the colour; laid over it in grey it washed every colour out)
    g.globalAlpha = 1; pressLines(g, 256, 64, [[0.965, 7, 'rgba(0,0,0,.3)']]); // the selvedge: the edge is woven tighter and reads a shade darker
    mat = kit.physical({ map: texture(bag, stripes, { srgb: true, repeat: [1, 0.2] }), color: '#e8e8e8', roughness: 0.75, normalMap: n, normalScale: new Vector2(0.9, 0.9), sheen: 0.5, sheenColor: color.clone().offsetHSL(0, 0, 0.2), sheenRoughness: 0.5 });
    section = () => ({ w: lw * 2 - 0.2, t: 1.35, pad: 0 });
  } else {
    const spec = {
      calf: { height: () => cached('pebble', () => pebbleHeight()), repeat: [lw / 3.75, 1 / 7.5], depth: 1.35, roughness: 0.52, clearcoat: 0.1, floor: '#a6a6a6' }, // (a fine, even grain: deep pebbles read as noise at a distance)
      cordovan: { height: () => cached('pebble', () => pebbleHeight()), repeat: [lw / 5, 1 / 10], depth: 0.35, roughness: 0.3, clearcoat: 0.8, floor: '#ddd' },
      ostrich: { height: () => cached('ostrich', ostrichHeight), repeat: [lw / 8, 1 / 16], depth: 3.4, roughness: 0.5, clearcoat: 0.1, floor: '#909090' },
      suede: { height: speckCanvas, repeat: [lw / 3, 1 / 6], depth: 1.4, roughness: 0.95, clearcoat: 0, floor: '#999' },
    }[kind] ?? { height: () => cached('pebble', () => pebbleHeight()), repeat: [lw / 5, 1 / 10], depth: 2, roughness: 0.5, clearcoat: 0.1, floor: '#888' };
    const sheenTone = color.clone().lerp(new Color('#ffffff'), 0.35);
    const stitched = d.stitching !== 'none';
    if (kind === 'alligator' || kind === 'lizard') {
      // one hide, as long as three strap widths, so no scale repeats within sight
      const hide = hideSkin(kind, fine, stitched), repeat = [1, 1 / (lw * 6)];
      mat = kit.physical({
        color, map: texture(bag, hide.tint, { srgb: true, repeat }), metalness: 0, envMapIntensity: 1.1,
        normalMap: texture(bag, cached(`hide-n-${kind}-${fine}-${stitched}`, () => normalsFrom(hide.height, (kind === 'alligator' ? 3.4 : 3.0) * (fine ? 2 : 1))), { repeat }), normalScale: new Vector2(0.9, 0.9),
        roughness: kind === 'alligator' ? 1 : 0.72, roughnessMap: texture(bag, hide.rough, { repeat }),
        clearcoat: kind === 'alligator' ? 0.22 : 0.35, clearcoatRoughness: 0.35,
        sheen: 0.55, sheenRoughness: 0.5, sheenColor: sheenTone,
      });
    } else {
      // the grain at its own size across the whole strap, creases darker than the crowns; the stitching channel and the creased edge line pressed in
      const size = fine ? 1024 : 512;
      const skin = leatherSkin(kind, spec.height(), { wide: lw * 2, tile: 1 / spec.repeat[1], floor: spec.floor, stitched, crease: kind !== 'suede', edge: kind === 'suede' ? 0.88 : 0.8, size, nap: kind === 'suede' });
      const repeat = [1, 1 / skin.along];
      const normal = texture(bag, cached(`skin-n-${kind}-${lw.toFixed(1)}-${stitched}-${size}`, () => normalsFrom(skin.height, spec.depth * skin.scale)), { repeat });
      mat = kit.physical({
        color, map: texture(bag, skin.tint, { srgb: true, repeat }), normalMap: normal, metalness: 0, envMapIntensity: 1.1,
        roughness: spec.roughness, clearcoat: spec.clearcoat, clearcoatRoughness: 0.3,
        sheen: kind === 'suede' ? 1 : 0.4, sheenRoughness: kind === 'suede' ? 0.85 : 0.5, ...(kind === 'suede' && { specularIntensity: 0.25, envMapIntensity: 0.7 }), sheenColor: kind === 'suede' ? color.clone().offsetHSL(0, -0.05, 0.22) : sheenTone,
      });
    }
    section = (s) => ({ w: width(s, sides[0].length), t: lerp(3.2, 1.9, clamp(s / 40, 0, 1)), pad: lerp(1.25, 0.25, smooth(clamp(s / 40, 0, 1))) });
    edgeMat = kit.physical({ color: color.clone().multiplyScalar(0.45), roughness: 0.35, clearcoat: 0.6 });
  }

  { // colour3d.js: the strap keeps the colour of the Front; what it mirrors on top is held low (test/colour3d.test.js)
    const look = strapSurface(d);
    if (look && mat.sheenColor) {
      Object.assign(mat, { roughness: look.roughness, specularIntensity: look.specular, envMapIntensity: look.env, sheen: look.sheen, sheenRoughness: look.sheenRoughness, clearcoat: look.coat, clearcoatRoughness: look.coatRoughness });
      mat.sheenColor.set(look.sheenColor);
      if (kind === 'nato') mat.color.set('#ffffff'); else mat.color.set(look.ground);
    }
  }
  const threadColor = d.stitchTint ? d.stitchTint : d.stitching === 'contrast' ? (lumaOf(d.strapColor) > 0.45 ? '#2a1c12' : '#e9dcb6') : mixHex(d.strapColor, kind === 'nato' ? '#000000' : '#ffffff', kind === 'nato' ? 0.25 : 0.08);
  const thread = kit.physical({ color: threadColor, roughness: 0.65, envMapIntensity: 0.7 });
  const [twelve, six] = sides;
  for (const side of sides) {
    const { path, length, sign } = side;
    const tip = sign < 0 && kind !== 'milanese';
    const sec = (s) => {
      const q = section(s);
      const cut = d.strapTip === 'round' ? q.w / 2 : d.strapTip === 'square' ? 1.6 : 11; // strap details: how the end is cut
      if (tip && s > length - cut) { const t = (s - (length - cut)) / cut; q.w *= Math.max(0.06, Math.sqrt(Math.max(0, 1 - t ** (d.strapTip === 'round' ? 2 : d.strapTip === 'square' ? 7 : 2.2)))); }
      return q;
    };
    // the end rounds over where it folds round the spring bar
    const wrapped_ = (s) => { const q = sec(Math.max(0, s)); if (s < 0) { const k = Math.sqrt(Math.max(0.04, 1 - (s / -1.9) ** 2)); q.t *= k; q.pad *= k; } return q; };
    const { ribs, ...shaping } = extra;
    let stations = null;
    if (ribs) { // cut close where the ribs are moulded, as far apart as before elsewhere
      stations = [];
      for (let s = 0; s < ribs[0]; s += 0.6) stations.push(s);
      for (let s = ribs[0]; s < ribs[1]; s += 0.16) stations.push(s);
      for (let i = 0, n = Math.ceil((length - ribs[1]) / (length / 170)); i <= n; i++) stations.push(lerp(ribs[1], length, i / n));
    }
    mesh(root, sweepStrap(path, leather ? -1.9 : 0, length, wrapped_, { ...shaping, steps: 200, stations }), mat);
    if (free) strapDetails({ x: free, root, bag, length, base: mat, point: (s, across, lift) => { const q = sec(s); return onStrap(path, s, across, q.t / 2 + (q.pad ?? 0) + lift).p; }, // free design: stripes and studs follow the strap's own curve
      sweep: (width, lift) => sweepStrap(path, 1.2, length - (tip ? 12 : 1.5), (s) => { const q = sec(s); return { ...q, w: Math.min(width, q.w * 0.94), t: q.t + 2 * lift, pad: (q.pad ?? 0) + 0.06 }; }, { steps: 120 }) });
    if (leather || d.strap === 'canvas') {
      // the lining, on the side that lies on the wrist: soft leather in the strap's darker tone, or a rubberised layer; a free colour is that colour
      const rubberised = d.strapLining === 'rubberised';
      const liningHex = d.liningTint || (rubberised ? mixHex(d.strapColor, '#17181b', 0.82) : mixHex(d.strapColor, '#000000', 0.35));
      const liningMat = rubberised
        ? kit.physical({ color: liningHex, roughness: 0.5, metalness: 0, normalMap: texture(bag, cached('weave-n', () => normalsFrom(weaveHeight(), 2.5)), { repeat: [lw * 2 / 3, 1 / 3] }), normalScale: new Vector2(1.1, 1.1), clearcoat: 0.25, clearcoatRoughness: 0.5 })
        : kit.physical({ color: liningHex, roughness: 0.92, metalness: 0, sheen: 0.8, sheenRoughness: 0.5, sheenColor: new Color(liningHex).offsetHSL(0, 0, 0.16) });
      liningMat.userData.lining = d.strapLining;
      const under = { at: (s) => { const f = path.at(s); f.p.addScaledVector(f.N, -(sec(Math.max(0, s)).t / 2) - 0.02); return f; } };
      mesh(root, sweepStrap(under, 1.5, length - (tip ? 6 : 1.5), (s) => ({ w: sec(s).w * 0.9, t: 0.16, pad: 0 }), { steps: 160 }), liningMat);
    }
    if (edgeMat) {
      for (const s of [1, -1]) {
        const curve = [];
        for (let i = 0; i <= 120; i++) { const at = (length - (tip ? 1.5 : 0)) * (i / 120), q = sec(at); curve.push(onStrap(path, at, s * (q.w / 2) * 0.975, -0.05).p); }
        mesh(root, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(curve), 160, 0.46, 8), edgeMat);
      }
    }
    if ((leather || kind === 'nato') && d.stitching !== 'none') {
      const byHand = d.strapMake === 'hand' && (leather || d.strap === 'canvas'); // saddle stitch: longer, fatter, leaning stitches, further apart
      const pitch = byHand ? 3.1 : 2.3, end = length - (tip ? (d.strapTip === 'square' ? 3 : 8) : 2.5);
      const stitches = [];
      for (const sx of [-1, 1]) for (let s = 2.5; s < end; s += pitch) stitches.push([s, sx]);
      if (!tip) for (let k = -3; k <= 3; k++) stitches.push([end + 0.8, k / 3.6, true]);
      // a stitch is a short length of thread pulled down into its channel: half of it shows, its ends dive into the leather
      const inst = new THREE.InstancedMesh(byHand ? new THREE.CapsuleGeometry(0.27, 1.95, 6, 10) : new THREE.CapsuleGeometry(0.2, 1.4, 6, 10), thread, stitches.length);
      if (partNow) inst.userData.part = partNow; // picking
      const o = new THREE.Object3D(), slant = new THREE.Quaternion();
      stitches.forEach(([s, sx, cross], i) => {
        const q = sec(s), uu = sx * STITCH_AT;
        const n = (q.t / 2) * Math.sqrt(1 - Math.abs(uu) ** 8) + q.pad * padAcross(uu) + (leather ? (byHand ? 0 : -0.03) : 0.05);
        const { f, p } = onStrap(path, s, uu * (q.w / 2), n);
        basis(o, f, p);
        slant.setFromAxisAngle(f.N, cross ? Math.PI / 2 : sign * (byHand ? 0.62 : 0.3) * Math.sign(sx));
        o.quaternion.premultiply(slant);
        o.updateMatrix();
        inst.setMatrixAt(i, o.matrix);
      });
      inst.castShadow = inst.receiveShadow = true;
      root.add(inst);
    }
  }

  // hardware: spring bars, buckle, keepers, holes
  if (!wire) for (const { path, start, lug: tip } of sides) {
    const f = path.at(Math.max(0, tip - 1.6 - start));
    mesh(root, new THREE.CylinderGeometry(0.75, 0.75, lw * 2 + 0.5, 20), kit.metal('#cfd2d8', 'satin'), { position: [0, f.p.y, f.p.z] }).rotation.z = Math.PI / 2;
    if (d.strapBars === 'drilled' && d.lugStyle !== 'integrated') {
      // drilled lugs: the bar's ends show in a hole through each lug
      for (const sx of [-1, 1]) {
        mesh(root, new THREE.CylinderGeometry(0.62, 0.62, 0.1, 20), kit.dark, { position: [sx * (lugOut + 0.03), f.p.y, f.p.z], cast: false }).rotation.z = Math.PI / 2;
        mesh(root, new THREE.CylinderGeometry(0.4, 0.4, 0.16, 16), kit.metal('#cfd2d8', 'polished'), { position: [sx * (lugOut + 0.03), f.p.y, f.p.z], cast: false }).rotation.z = Math.PI / 2;
      }
    } else if (d.strapBars === 'quick') {
      // a quick-release bar: its small lever stands in a slot on the underside of the strap, beside the lug
      const at = Math.max(0, tip - 1.6 - start) + 0.2, q = path.at(at), below = q.p.clone().addScaledVector(q.N, -1.75);
      basis(mesh(root, new THREE.BoxGeometry(lw * 0.95, 1.3, 0.24), kit.dark, { cast: false }), q, below.clone().addScaledVector(q.X, -lw * 0.3));
      basis(mesh(root, new THREE.CylinderGeometry(0.72, 0.72, 0.7, 18).rotateX(Math.PI / 2), kit.metal('#d9dbe0', 'polished')), q, below.clone().addScaledVector(q.X, -lw * 0.55).addScaledVector(q.N, -0.25));
    }
  }
  const hardware = d.caseFinish === 'beadblast' ? kit.top : kit.polished;
  if (kind !== 'milanese') {
    const [holeCount, holeGap] = strapHolesOf(d); // strap details
    for (let k = 0; k < holeCount; k++) {
      const s = six.length - strapTailOf(d) - 18 - k * holeGap, q = section(s);
      const { f, p } = onStrap(six.path, s, 0, q.t / 2 + q.pad + 0.04);
      basis(mesh(root, new THREE.CircleGeometry(0.85, 24).scale(1, 1.35, 1), kit.dark, { cast: false }), f, p);
      basis(mesh(root, new THREE.TorusGeometry(0.9, 0.16, 8, 24).scale(1, 1.35, 1), edgeMat ?? mat), f, p);
    }
    const clear = { pin: 0, butterfly: 0, micro: 6, dive: 8 }[claspOf(d)] ?? 2; // strap details: the loops, clear of a clasp's cover
    for (const s of d.strap === 'nato' ? [16, 30] : { fixed: [twelve.length - 10 - clear], sliding: [twelve.length - 22 - clear], two: [twelve.length - 17 - clear, twelve.length - 27 - clear] }[d.strapKeepers] ?? [twelve.length - 10 - clear, twelve.length - 22 - clear]) { // a canvas strap is two pieces with its own keepers, not a pass-through with steel ones
      const far = six.buckleAt + (twelve.length - s) < six.length - 1; // the loose end reaches this loop: it holds both layers
      mesh(root, sweepStrap(far ? offsetPath(twelve.path, 1.25) : twelve.path, s, s + 4.2, far ? (at) => { const q = section(at); return { ...q, t: q.t + 2.5 }; } : section, { grow: 0.9, steps: 12 }), d.strap === 'nato' ? kit.metal(kit.color, 'satin') : mat);
    }
  }
  extent.clasp = asPart('buckle', () => buildBuckle({ d, root, kit, twelve, six, section, usual: hardware })); // buckle and clasp
  extent.clasp.half = buckleWidthOf(d) / 2 + 3.2; // how far it reaches to each side, for the opening pose
  return extent;
}

/* ───────────────────────── stage ───────────────────────── */

const VIEWS = {
  front: { yaw: 0, pitch: 0 },
  angle: { yaw: 0.6, pitch: -0.52, roll: 0.16 },
  side: { yaw: -Math.PI / 2, pitch: 0 },
  back: { yaw: Math.PI, pitch: 0 },
  buckle: { yaw: Math.PI - 0.6, pitch: 0.5, zoom: 1, look: true }, // from behind, above and a little to one side: the whole buckle or clasp, close
};

Object.assign(VIEWS, PHOTO_VIEWS); // studio light: the angles of the photographs

function backdropShadow(meta) {
  const S = 256, c = canvas(S), g = c.getContext('2d');
  const span = 110, k = S / span;
  g.shadowColor = 'rgba(0,0,0,.85)'; g.shadowBlur = 24; g.shadowOffsetX = S;
  g.fillStyle = '#000';
  g.translate(S / 2 - S, S / 2);
  g.beginPath(); g.ellipse(0, 0, meta.A * k * 1.02, meta.B * k * 1.02, 0, 0, TAU); g.fill();
  g.globalAlpha = 0.55; g.fillRect(-meta.A * k * 0.45, -meta.lug * k * 1.45, meta.A * k * 0.9, meta.lug * k * 2.9);
  const t = new THREE.CanvasTexture(c);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(span, span), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, opacity: 0.5, toneMapped: false }));
  m.position.set(3.2, -4.2, meta.zBack - 16);
  m.renderOrder = -1;
  return m;
}

/**
 * The soft shadow a standing watch leaves on the table: the model is looked at once from underneath, each point
 * weighted by how near it is to the table, and that picture is blurred twice (close and dark where the band
 * touches, wide and faint for the shadow the lamp throws). It is made again only when the watch changes.
 */
function createGround(renderer) {
  const SIZE = 256;
  const target = (depth) => new THREE.WebGLRenderTarget(SIZE, SIZE, { depthBuffer: depth });
  const shot = target(true), close = target(false), wide = target(false), spare = target(false);
  const eye = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
  const height = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: { uY: { value: 0 }, uReach: { value: 45 } },
    vertexShader: `#include <common>
      uniform float uY; varying float vH;
      void main(){
        #include <begin_vertex>
        #include <project_vertex>
        vec4 wp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          wp = instanceMatrix * wp;
        #endif
        vH = (modelMatrix * wp).y - uY;
      }`,
    fragmentShader: 'uniform float uReach; varying float vH; void main(){ float k = clamp(1.0 - vH / uReach, 0.0, 1.0); gl_FragColor = vec4(vec3(k * k), 1.0); }',
  });
  const blur = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, uniforms: { tColor: { value: null }, uStep: { value: new Vector2() } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `uniform sampler2D tColor; uniform vec2 uStep; varying vec2 vUv;
      void main(){
        float c = texture2D(tColor, vUv).r * 0.19648;
        c += (texture2D(tColor, vUv + uStep * 1.4117).r + texture2D(tColor, vUv - uStep * 1.4117).r) * 0.29690;
        c += (texture2D(tColor, vUv + uStep * 3.2941).r + texture2D(tColor, vUv - uStep * 3.2941).r) * 0.09447;
        c += (texture2D(tColor, vUv + uStep * 5.1765).r + texture2D(tColor, vUv - uStep * 5.1765).r) * 0.01038;
        gl_FragColor = vec4(vec3(c), 1.0);
      }`,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), blur), flat = new THREE.Scene(), ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  quad.frustumCulled = false; flat.add(quad);
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, toneMapped: false, side: THREE.FrontSide,
    uniforms: { tClose: { value: close.texture }, tWide: { value: wide.texture }, uBake: { value: new THREE.Matrix4() }, uCast: { value: new Vector3() }, uOpacity: { value: 1 } },
    vertexShader: `uniform mat4 uBake; uniform vec3 uCast; varying vec2 vUv, vFar;
      void main(){
        vUv = (uBake * vec4(position, 1.0)).xy * 0.5 + 0.5;
        vFar = ((uBake * vec4(position - uCast, 1.0)).xy * 0.5) / 1.45 + 0.5;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `uniform sampler2D tClose, tWide; uniform float uOpacity; varying vec2 vUv, vFar;
      float inside(vec2 uv){ vec2 e = smoothstep(vec2(0.0), vec2(0.08), uv) * smoothstep(vec2(0.0), vec2(0.08), 1.0 - uv); return e.x * e.y; }
      void main(){
        float touch = texture2D(tClose, vUv).r * inside(vUv);
        float thrown = texture2D(tWide, vFar).r * inside(vFar);
        float a = clamp(touch * touch * 1.5 + thrown * 0.5, 0.0, 0.78) * uOpacity;
        gl_FragColor = vec4(0.006, 0.005, 0.004, a); // (near black: on a dark stage a lighter shadow would glow)
      }`,
  });
  const mesh_ = new THREE.Mesh(new THREE.BufferGeometry(), material);
  mesh_.frustumCulled = false; mesh_.renderOrder = -1; mesh_.userData.glow = true; // (never picked, never framed)
  mesh_.raycast = () => {};
  const run = (from, to, dx, dy) => { blur.uniforms.tColor.value = from.texture; blur.uniforms.uStep.value.set(dx / SIZE, dy / SIZE); renderer.setRenderTarget(to); renderer.render(flat, ortho); };
  return {
    mesh: mesh_, material,
    /** Look at `root` (standing in `scene`, unturned) from under the table and keep its shadow. `box`: its bounds in the scene. */
    bake(scene, box) {
      const y = box.min.y - 0.15, cx = (box.min.x + box.max.x) / 2, cz = (box.min.z + box.max.z) / 2;
      const half = Math.max(box.max.x - box.min.x, box.max.z - box.min.z) / 2 + 42;
      Object.assign(eye, { left: -half, right: half, top: half, bottom: -half });
      eye.position.set(cx, y - 1, cz); eye.up.set(0, 0, -1); eye.lookAt(cx, y + 1, cz);
      eye.updateProjectionMatrix(); eye.updateMatrixWorld(true);
      height.uniforms.uY.value = y;
      const keep = { target: renderer.getRenderTarget(), shadows: renderer.shadowMap.autoUpdate, override: scene.overrideMaterial, planes: renderer.clippingPlanes, color: renderer.getClearColor(new Color()), alpha: renderer.getClearAlpha(), hidden: mesh_.visible };
      renderer.shadowMap.autoUpdate = false; renderer.clippingPlanes = []; scene.overrideMaterial = height; mesh_.visible = false;
      renderer.setRenderTarget(shot); renderer.setClearColor(0x000000, 1); renderer.clear(); renderer.render(scene, eye);
      scene.overrideMaterial = keep.override; mesh_.visible = keep.hidden;
      run(shot, spare, 1.1, 0); run(spare, close, 0, 1.1);          // where the band touches
      run(close, spare, 3.2, 0); run(spare, wide, 0, 3.2);          // the shadow the lamp throws: wider and softer
      run(wide, spare, 3.2, 0); run(spare, wide, 0, 3.2);
      renderer.setRenderTarget(keep.target); renderer.setClearColor(keep.color, keep.alpha); renderer.shadowMap.autoUpdate = keep.shadows; renderer.clippingPlanes = keep.planes;
      material.uniforms.uBake.value.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse);
      const reach = half * 1.5, g = mesh_.geometry;
      g.setAttribute('position', new THREE.Float32BufferAttribute([cx - reach, y, cz - reach, cx - reach, y, cz + reach, cx + reach, y, cz + reach, cx + reach, y, cz - reach], 3));
      g.setIndex([0, 1, 2, 0, 2, 3]);
      return y;
    },
    dispose() { for (const t of [shot, close, wide, spare]) t.dispose(); for (const m of [height, blur, material]) m.dispose(); quad.geometry.dispose(); mesh_.geometry.dispose(); },
  };
}

/**
 * The picture is rendered in linear light to a floating-point target, then finished like a
 * photograph: ambient occlusion from the depth buffer darkens recesses and contact lines, the
 * brightest glints bloom a little, and only then is the tone curve applied.
 */
function createPost(renderer) {
  if (!renderer.extensions.has('EXT_color_buffer_float') && !renderer.extensions.has('EXT_color_buffer_half_float')) return null;
  const depth = new THREE.DepthTexture(4, 4);
  depth.type = THREE.UnsignedIntType;
  const hdr = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4, depthTexture: depth });
  const small = (type = THREE.HalfFloatType) => new THREE.WebGLRenderTarget(4, 4, { type, depthBuffer: false });
  const ao = small(THREE.UnsignedByteType), glowA = small(), glowB = small(), wideA = small(), wideB = small();
  const vertexShader = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
  const pass = (fragmentShader, uniforms, extra = {}) => new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...extra });
  const occlusion = pass(`
    uniform sampler2D tDepth; uniform vec2 uRes, uProj; uniform float uNear, uFar, uRadius;
    varying vec2 vUv;
    vec3 posAt(vec2 uv){ float d = texture2D(tDepth, uv).x; float z = (uNear * uFar) / ((uFar - uNear) * d - uFar); return vec3((uv * 2.0 - 1.0) * uProj * -z, z); }
    void main(){
      if (texture2D(tDepth, vUv).x >= 1.0) { gl_FragColor = vec4(1.0); return; }
      vec2 px = 1.0 / uRes;
      vec3 p = posAt(vUv);
      vec3 l = posAt(vUv - vec2(px.x, 0.0)), r = posAt(vUv + vec2(px.x, 0.0)), u = posAt(vUv + vec2(0.0, px.y)), d = posAt(vUv - vec2(0.0, px.y));
      vec3 dx = abs(r.z - p.z) < abs(p.z - l.z) ? r - p : p - l;
      vec3 dy = abs(u.z - p.z) < abs(p.z - d.z) ? u - p : p - d;
      vec3 n = normalize(cross(dx, dy));
      float pixels = uRes.y / (2.0 * uProj.y * -p.z);
      float spin = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853;
      float fine = 0.0, broad = 0.0;
      for (int i = 0; i < 20; i++) {
        float t = (float(i) + 0.5) / 20.0, a = spin + float(i) * 2.399963;
        // two scales: creases a fraction of a millimetre wide, and the shade parts throw on each other
        float reach = (i < 10 ? 0.28 : 1.0) * uRadius * sqrt(fract(t * 2.0) * 0.92 + 0.08);
        vec3 v = posAt(vUv + vec2(cos(a), sin(a)) * reach * pixels * px) - p;
        float vv = dot(v, v), lim = (i < 10 ? 0.28 : 1.0) * uRadius;
        float o = max(0.0, dot(v, n) - 0.01 * lim - 0.00005 * -p.z) * inversesqrt(vv + 0.0004) * (1.0 - smoothstep(lim * lim * 0.1, lim * lim * 1.5, vv));
        if (i < 10) fine += o; else broad += o;
      }
      gl_FragColor = vec4(clamp(1.0 - fine * 0.55, 0.0, 1.0), clamp(1.0 - broad * 0.5, 0.0, 1.0), 0.0, 1.0);
    }`, { tDepth: { value: depth }, uRes: { value: new Vector2() }, uProj: { value: new Vector2() }, uNear: { value: 1 }, uFar: { value: 2 }, uRadius: { value: 3.2 } });
  const bright = pass(`
    uniform sampler2D tColor; uniform vec2 uPx; varying vec2 vUv;
    void main(){
      vec3 c = vec3(0.0);
      for (int i = 0; i < 4; i++) { vec2 o = vec2(i == 0 || i == 2 ? -1.0 : 1.0, i < 2 ? -1.0 : 1.0) * uPx; vec3 s = min(texture2D(tColor, vUv + o).rgb, vec3(24.0)); c += s * smoothstep(7.0, 18.0, max(s.r, max(s.g, s.b))); }
      gl_FragColor = vec4(c * 0.25, 1.0);
    }`, { tColor: { value: hdr.texture }, uPx: { value: new Vector2() } });
  const blur = pass(`
    uniform sampler2D tColor; uniform vec2 uStep; varying vec2 vUv;
    void main(){
      vec3 c = texture2D(tColor, vUv).rgb * 0.19648;
      c += (texture2D(tColor, vUv + uStep * 1.4117).rgb + texture2D(tColor, vUv - uStep * 1.4117).rgb) * 0.29690;
      c += (texture2D(tColor, vUv + uStep * 3.2941).rgb + texture2D(tColor, vUv - uStep * 3.2941).rgb) * 0.09447;
      c += (texture2D(tColor, vUv + uStep * 5.1765).rgb + texture2D(tColor, vUv - uStep * 5.1765).rgb) * 0.01038;
      gl_FragColor = vec4(c, 1.0);
    }`, { tColor: { value: null }, uStep: { value: new Vector2() } });
  const finish = pass(`
    uniform sampler2D tColor, tAO, tGlow, tWide; uniform vec2 uRes; varying vec2 vUv;
    void main(){
      vec4 c = texture2D(tColor, vUv);
      vec2 px = 1.0 / uRes, o = vec2(0.0);
      for (int i = 0; i < 16; i++) o += texture2D(tAO, vUv + (vec2(float(i - (i / 4) * 4), float(i / 4)) - 1.5) * px).rg;
      o /= 16.0;
      float shade = mix(0.35, 1.0, o.x) * mix(0.3, 1.0, o.y);
      // bright metal keeps a little of its own bounce inside a crease
      vec3 lit = c.rgb * mix(shade, 1.0, 0.12 * clamp(max(c.r, max(c.g, c.b)) - 1.0, 0.0, 1.0));
      vec3 glow = (texture2D(tGlow, vUv).rgb * 0.13 + texture2D(tWide, vUv).rgb * 0.05) * ${STUDIO_GLOW.toFixed(3)}; // studio light: a restrained glow
      gl_FragColor = vec4(lit + glow, clamp(c.a + dot(glow, vec3(0.3)), 0.0, 1.0));
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`, { tColor: { value: hdr.texture }, tAO: { value: ao.texture }, tGlow: { value: glowA.texture }, tWide: { value: wideA.texture }, uRes: { value: new Vector2() } }, { toneMapped: true, transparent: true, blending: THREE.NoBlending });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), occlusion), flat = new THREE.Scene(), ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  quad.frustumCulled = false;
  flat.add(quad);
  const run = (material, target) => { quad.material = material; renderer.setRenderTarget(target); renderer.render(flat, ortho); };
  const size = new Vector2();
  return {
    resize() {
      renderer.getDrawingBufferSize(size);
      const w = Math.max(4, size.x), h = Math.max(4, size.y);
      hdr.setSize(w, h); ao.setSize(w, h);
      for (const t of [glowA, glowB]) t.setSize(Math.ceil(w / 4), Math.ceil(h / 4));
      for (const t of [wideA, wideB]) t.setSize(Math.ceil(w / 12), Math.ceil(h / 12));
    },
    render(scene, camera) {
      const w = hdr.width, h = hdr.height, shadows = renderer.shadowMap.autoUpdate;
      renderer.setRenderTarget(hdr);
      renderer.setClearColor(0x000000, 0);
      renderer.clear();
      renderer.render(scene, camera);
      renderer.shadowMap.autoUpdate = false;
      const tan = Math.tan(rad(camera.fov) / 2);
      occlusion.uniforms.uRes.value.set(w, h); occlusion.uniforms.uProj.value.set(tan * camera.aspect, tan);
      occlusion.uniforms.uNear.value = camera.near; occlusion.uniforms.uFar.value = camera.far;
      run(occlusion, ao);
      bright.uniforms.uPx.value.set(1 / w, 1 / h);
      run(bright, glowA);
      const soften = (from, a, b, k) => {
        blur.uniforms.tColor.value = from.texture; blur.uniforms.uStep.value.set(k / b.width, 0); run(blur, b);
        blur.uniforms.tColor.value = b.texture; blur.uniforms.uStep.value.set(0, k / a.height); run(blur, a);
      };
      soften(glowA, glowA, glowB, 1);
      soften(glowA, wideA, wideB, 1.2);
      finish.uniforms.uRes.value.set(w, h);
      run(finish, null);
      renderer.shadowMap.autoUpdate = shadows;
    },
    dispose() {
      for (const t of [hdr, ao, glowA, glowB, wideA, wideB]) t.dispose();
      depth.dispose(); quad.geometry.dispose();
      for (const m of [occlusion, bright, blur, finish]) m.dispose();
    },
  };
}

/** One renderer with its studio, lights and camera. */
function createStage(target, { shadow = true, hero = false, light = false } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas: target, antialias: true, alpha: true, powerPreference: 'high-performance' });
  // studio light (begin): the tone curve and the room come from studio3d.js
  renderer.toneMapping = TONE.mapping;
  renderer.toneMappingExposure = TONE.exposure;
  // studio light (end)
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(16, 1, 20, 1500);
  let post = null;
  try { post = createPost(renderer); } catch { post = null; }
  let env = lightStudio(renderer, { size: light ? 256 : 512 }); // studio light: a photographer's set with separate lamps (studio3d.js; studio() above is the earlier dark room)
  scene.environment = env.texture;
  scene.environmentIntensity = LAMPS.envIntensity;
  const key = new THREE.DirectionalLight('#ffedd4', 1.5 * LAMPS.key);
  key.position.set(-34, 42, 62);
  key.castShadow = true;
  key.shadow.mapSize.set(light ? 1024 : 2048, light ? 1024 : 2048); // a weak device: a smaller shadow map
  Object.assign(key.shadow.camera, { left: -30, right: 30, top: 34, bottom: -34, near: 20, far: 180 });
  key.shadow.bias = -0.0005;
  key.shadow.normalBias = 0.14;
  key.shadow.radius = 3;
  const rim = new THREE.DirectionalLight('#ffd9a8', 0.55 * LAMPS.rim);
  rim.position.set(50, -10, 20);
  const holder = new THREE.Group(), pivot = new THREE.Group();
  holder.add(pivot);
  const fill = new THREE.DirectionalLight('#fff2e2', 0.8 * LAMPS.fill);
  fill.position.set(18, -30, 60);
  scene.add(key, rim, fill, holder);
  let watch = null, backdrop = null;
  // the interactive view (`hero`): the watch stands on a table and leaves its shadow there; a still keeps the shadow on the wall behind it
  let ground = null, groundY = 0;
  if (hero && shadow) { try { ground = createGround(renderer); pivot.add(ground.mesh); } catch { ground = null; } }
  const castFrom = new Vector3(), unturn = new THREE.Quaternion();
  const view = { yaw: 0, pitch: 0, roll: 0, zoom: 1, panX: 0, panY: 0, lookK: 0 };
  const lens = { tan: Math.tan(rad(16) / 2), dist: 300, fit: 300, maxZoom: 3, reachX: 20, reachY: 25 };
  // picking: the ray under the pointer, and the faint light on the part it rests on
  const caster = new THREE.Raycaster();
  const glowMaterial = new THREE.MeshBasicMaterial({ color: '#fff3d8', transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, toneMapped: false });
  const lit = { key: null, meshes: [], again: null };
  const dropGlow = () => { for (const m of lit.meshes) { m.parent?.remove(m); if (!m.userData.borrowed) m.geometry.dispose(); } lit.meshes = []; lit.key = null; };
  const dropBackdrop = () => { if (!backdrop) return; scene.remove(backdrop); backdrop.material.map.dispose(); backdrop.material.dispose(); backdrop.geometry.dispose(); backdrop = null; };

  return {
    renderer, view,
    get watch() { return watch; },
    // picking (begin)
    /** The part under a point of the picture (-1..1 across and up), or null: `{ key, point }`. */
    pickAt(nx, ny) {
      if (!watch) return null;
      scene.updateMatrixWorld(true);
      caster.setFromCamera(new Vector2(nx, ny), camera);
      const found = pickPart(caster.intersectObject(watch.root, true), caster.ray.direction);
      if (!found) return null;
      // a click that lands inside a small dial names it, so its own panel opens (as in the Front view)
      const local = watch.root.worldToLocal(found.hit.point.clone());
      const spot = ['dial', 'hands', 'markers', 'crystal', 'movement'].includes(found.key) ? (watch.root.userData.subdialSpots ?? []).find((q) => Math.hypot(local.x - q.x, local.y - q.y) <= q.r + 0.35) : null;
      return { key: spot ? 'dial' : found.key, point: found.hit.point, ...(spot && { subdial: spot.index }) };
    },
    /** Light one part faintly (null: none). */
    glow(key) {
      if (key === lit.key) return false;
      dropGlow();
      lit.key = key;
      if (key && watch) lit.meshes = glowPart(watch.root, key, glowMaterial);
      return true;
    },
    // picking (end)
    /**
     * Where a part or a free detail is on the built watch, for a close-up: `{ at, r }` in the model's own axes, or null.
     * `spec`: a part key ('crown', 'dial', 'buckle', ...), `{ detail: index }`, or `{ part, side }` (side 'left'/'right'/'top'/'bottom': that end of the part only).
     */
    aimOf(spec) {
      if (!watch) return null;
      const want = typeof spec === 'string' ? { part: spec } : spec;
      const keep = pivot.rotation.clone(), keepZ = pivot.position.z;
      pivot.rotation.set(0, 0, 0); pivot.position.set(0, 0, 0); holder.rotation.z = 0; holder.updateMatrixWorld(true);
      const box = new THREE.Box3(), one = new THREE.Box3(), v = new Vector3();
      watch.root.traverse((o) => {
        if (!o.isMesh || o.userData.glow) return;
        if (want.detail !== undefined) {
          if (o.userData.detail === want.detail || [].concat(o.material).some((m) => m?.userData?.detail === want.detail)) box.union(one.setFromObject(o));
          return;
        }
        const runs = o.userData.parts;
        if (runs) {
          const pos = o.geometry.attributes.position;
          for (const [start, count, key] of runs) if (key === want.part) for (let i = start; i < start + count; i += 3) box.expandByPoint(v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld));
        } else {
          let at = o, key = null;
          while (at && !key) { key = at.userData?.part ?? null; at = at.parent; }
          if (key === want.part) box.union(one.setFromObject(o));
        }
      });
      pivot.rotation.copy(keep); pivot.position.z = keepZ;
      if (box.isEmpty()) return null;
      const c = box.getCenter(new Vector3()), size = box.getSize(new Vector3());
      if (want.side) { const k = { left: [-1, 0], right: [1, 0], top: [0, 1], bottom: [0, -1] }[want.side] ?? [0, 0]; c.x += k[0] * size.x * 0.42; c.y += k[1] * size.y * 0.42; return { at: c.sub(watch.root.position), r: Math.max(5, Math.min(size.x, size.y) * 0.3) }; }
      return { at: c.sub(watch.root.position), r: Math.max(3.2, Math.hypot(size.x, size.y, size.z) / 2) * (want.pad ?? 1) };
    },
    set(design, options) {
      const next = buildWatch(design, options);
      { const key = lit.key; dropGlow(); lit.again = key; } // picking: the light belongs to the model that is leaving
      if (watch) { pivot.remove(watch.root); watch.dispose(); }
      watch = next;
      pivot.add(watch.root);
      watch.root.position.z = 2;
      dropBackdrop();
      if (shadow && !ground) { backdrop = backdropShadow(watch.meta); scene.add(backdrop); }
      if (ground) {
        // the table's shadow is made with the watch standing straight
        const turned = pivot.rotation.clone(), at = pivot.position.clone(), roll = holder.rotation.z;
        pivot.rotation.set(0, 0, 0); pivot.position.set(0, 0, 0); holder.rotation.z = 0; holder.updateMatrixWorld(true);
        try { groundY = ground.bake(scene, new THREE.Box3().setFromObject(watch.root)); ground.mesh.visible = true; } catch (err) { console.warn('3D table shadow unavailable', err); ground.mesh.visible = false; }
        pivot.rotation.copy(turned); pivot.position.copy(at); holder.rotation.z = roll;
      }
      if (lit.again) { lit.key = lit.again; lit.meshes = glowPart(watch.root, lit.key, glowMaterial); } lit.again = null; // picking
    },
    resize(w, h, ratio) {
      renderer.setPixelRatio(ratio);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      post?.resize();
    },
    render(time) {
      if (!watch) return;
      const { head, strap } = watch.meta;
      pivot.rotation.set(view.pitch, view.yaw, 0, 'XYZ');
      holder.rotation.z = view.roll;
      const side = Math.abs(Math.sin(view.yaw)) ** 4;
      pivot.position.set(0, 0, 18 * side);
      holder.updateMatrixWorld(true);
      // fit the whole head with a margin, and most of the strap, at any shape of stage
      const t = Math.tan(rad(camera.fov) / 2), v = new Vector3();
      // (the interactive view holds the whole band, buckle and all: nothing runs out of the picture)
      const whole = hero || view.whole === true;
      const seen = (whole ? [[head, 1.08], [strap.whole ?? strap.loop, 1.09]] : [[head, 1.08], [side > 0.5 ? strap.loop : strap.near, side > 0.5 ? 1.14 : 1.02]]).flatMap(([points, margin]) => points.map((p) => [v.copy(p).add(watch.root.position).applyMatrix4(pivot.matrixWorld).clone(), margin]));
      const ys = seen.slice(0, head.length).map(([p]) => p.y);
      const lookY = ((Math.min(...ys) + Math.max(...ys)) / 2) * (1 - side);
      let fit = 0;
      for (const [p, margin] of seen) fit = Math.max(fit, p.z + (margin * Math.abs(p.y - lookY)) / t, p.z + (margin * Math.abs(p.x)) / (t * camera.aspect));
      // close-up: the lens may come down to a centimetre or so above the highest point of the watch
      let nearest = 0;
      for (let i = 0; i < head.length; i++) nearest = Math.max(nearest, seen[i][0].z);
      lens.fit = fit; lens.tan = t;
      lens.maxZoom = Math.max(3, Math.min(40, fit / (nearest + 11)));
      view.zoom = clamp(view.zoom, 0.6, lens.maxZoom);
      let dist = fit / view.zoom;
      lens.dist = dist;
      // panning opens up as one moves in, and closes again on the way out
      const free = clamp(1.45 - 1 / view.zoom, 0.45, 1); // studio light: the watch can be slid a good way at 100% too, so Move always answers
      const xs = seen.slice(0, head.length).map(([p]) => Math.abs(p.x));
      lens.reachX = Math.max(...xs) * 1.15 * free; lens.reachY = (Math.max(...ys) - Math.min(...ys)) * 0.75 * free;
      view.panX = clamp(view.panX, -lens.reachX, lens.reachX); view.panY = clamp(view.panY, -lens.reachY, lens.reachY);
      let eyeX = view.panX, eyeY = lookY + view.panY, eyeZ = dist;
      const aim = view.target ?? strap.clasp; // the client's own mark (personal3d.js markAim), or the buckle
      if (view.lookK > 0 && aim) { // buckle and clasp, and a mark: the lens moves to it and frames the whole of it
        const c = v.copy(aim.at).add(watch.root.position).applyMatrix4(pivot.matrixWorld);
        const near = c.z + (aim.r * 1.25) / (t * Math.min(1, camera.aspect)) / view.zoom;
        eyeX = lerp(eyeX, c.x + view.panX, view.lookK); eyeY = lerp(eyeY, c.y + view.panY, view.lookK); eyeZ = lerp(dist, near, view.lookK);
        lens.dist = dist = eyeZ; // the clipping planes and the ground follow the lens in
      }
      camera.position.set(eyeX, eyeY, eyeZ);
      camera.lookAt(eyeX, eyeY, 0);
      if (ground?.mesh.visible) {
        // the lamp stays where it is while the watch turns: its shadow falls to the right and behind, whichever way the watch faces
        unturn.copy(pivot.getWorldQuaternion(unturn)).invert();
        castFrom.set(15, 0, -24).applyQuaternion(unturn); castFrom.y = 0;
        ground.material.uniforms.uCast.value.copy(castFrom);
        // seen almost edge-on the table is a line: the shadow fades out before it becomes one
        const above = new Vector3(0, 1, 0).transformDirection(pivot.matrixWorld).z;
        ground.material.uniforms.uOpacity.value = smooth(clamp((above - 0.02) / 0.1, 0, 1));
      }
      if (backdrop) {
        const facing = Math.max(0, Math.cos(view.yaw) * Math.cos(view.pitch));
        backdrop.material.opacity = 0.48 * facing ** 3;
        backdrop.visible = facing > 0.05;
      }
      // the sunray fans swing as the dial turns under the lamp
      watch.uniforms.sun.value = 2.15 + view.yaw * 1.5 - view.pitch * 1.1 - view.roll;
      if (time != null) for (const tick of watch.tickers) tick(time);
      // hold the planes close round the watch: the depth buffer feeds the occlusion pass
      camera.near = Math.max(2, dist - 160); camera.far = dist + 260;
      camera.updateProjectionMatrix();
      // studio light: in a studio still seen from the front, the far half of the band (and the buckle on it) is left out,
      // as a watch is photographed on a stand: the strap runs out of the picture and nothing hangs beside the case
      // seen square from behind, a buckled strap would cover the case back: there the half of the band under the wrist is left out too,
      // so the back, its engraving and the movement are always in view (from any other angle the band is whole and closed)
      const behind = Math.cos(view.yaw) * Math.cos(view.pitch) < (whole ? -0.93 : -0.86) && !(view.lookK > 0 && !view.target); // (the interactive view keeps the band whole until the back is nearly square on)
      const clip = view.clip ?? (behind ? 7 : null);
      if (clip != null) {
        const n = new Vector3(0, 0, 1).transformDirection(pivot.matrixWorld);
        const at = new Vector3(0, 0, watch.meta.zBack - clip + watch.root.position.z).applyMatrix4(pivot.matrixWorld);
        renderer.clippingPlanes = [new THREE.Plane().setFromNormalAndCoplanarPoint(n, at)];
      } else if (renderer.clippingPlanes.length) renderer.clippingPlanes = [];
      if (post) {
        try { post.render(scene, camera); return; } catch (err) { console.warn('3D finishing pass unavailable', err); post.dispose(); post = null; renderer.setRenderTarget(null); }
      }
      renderer.render(scene, camera);
    },
    lens,
    /** Dolly by `factor`, holding still the point under (nx, ny) in -1..1 across the picture. */
    zoomAt(factor, nx = 0, ny = 0) {
      const before = lens.fit / view.zoom;
      view.zoom = clamp(view.zoom * factor, 0.6, lens.maxZoom);
      const moved = before - lens.fit / view.zoom;
      view.panX += nx * lens.tan * camera.aspect * moved; view.panY += ny * lens.tan * moved;
    },
    /** Slide the picture by a share of its width and height. */
    panBy(dx, dy) {
      view.panX -= dx * 2 * lens.tan * camera.aspect * lens.dist; view.panY += dy * 2 * lens.tan * lens.dist;
    },
    rebuildEnvironment() { env.dispose(); env = lightStudio(renderer, { size: light ? 256 : 512 }); scene.environment = env.texture; },
    /**
     * The opening pose of the interactive view: three-quarter, from a little above, the whole watch standing in the picture.
     * The watch is turned only as far as keeps the buckle (behind the wrist) hidden by the head, so nothing pokes out beside the case.
     */
    heroView() {
      const base = { ...VIEWS.photo, zoom: 1 }, clasp = watch?.meta.strap?.clasp;
      if (!clasp?.at) return base;
      const room = watch.meta.A * 0.97 - (clasp.half ?? 11), deep = Math.max(8, -clasp.at.z);
      return { ...base, yaw: -clamp(Math.asin(clamp(room / deep, 0, 1)), 0.17, 0.3), pitch: 0.15 };
    },
    dispose(lose = true) {
      dropGlow(); glowMaterial.dispose();
      watch?.dispose();
      dropBackdrop();
      if (ground) { pivot.remove(ground.mesh); ground.dispose(); ground = null; }
      env.dispose();
      post?.dispose();
      key.shadow.map?.dispose();
      renderer.dispose();
      if (lose) renderer.forceContextLoss();
    },
  };
}

/* ───────────────────────── public API ───────────────────────── */

const fontsReady = () => {
  if (!document.fonts?.load) return Promise.resolve();
  const loads = Promise.all([document.fonts.load('700 40px Newsreader'), document.fonts.load('500 40px "Hanken Grotesk"'), document.fonts.load('700 40px "Frank Ruhl Libre"', '\u05d0')]).catch(() => {});
  return Promise.race([loads, new Promise((done) => setTimeout(done, 1200))]);
};
const fontsPrinted = () => document.fonts.check('700 40px Newsreader') && document.fonts.check('500 40px "Hanken Grotesk"') && document.fonts.check('700 40px "Frank Ruhl Libre"', '\u05d0');
const clearGlyphs = () => { for (const k of cache.keys()) if (String(k).startsWith('glyph-')) cache.delete(k); };
const fallbackMarkup = (design) => inlineUserText(renderTop(design));
const fallbackUrl = (design) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(fallbackMarkup(design))}`;

export function mountWatch(container, design, { interactive = true, autoRotate = false, view = 'angle', shadow = true, pick = null, hover = null } = {}) {
  let current = design, disposed = false, stage = null;
  const host = document.createElement('div');
  host.style.cssText = 'position:relative;width:100%;height:100%;min-height:inherit;overflow:hidden';
  container.append(host);

  const flat = () => {
    host.innerHTML = fallbackMarkup(current); // markup is built from normalized catalog values only
    const svg = host.querySelector('svg');
    if (svg) svg.style.cssText = 'display:block;width:100%;height:100%';
  };
  const flatApi = () => ({
    ready: Promise.resolve(),
    update(next) { current = next; flat(); },
    setView() {},
    zoomBy() {}, resetView() {}, getZoom: () => 1, setDrag() {}, onPick() {}, setPicking() {}, onHover() {}, partAt: () => null,
    snapshot: () => fallbackUrl(current),
    dispose() { host.remove(); },
  });
  if (!support()) { flat(); return flatApi(); }

  const el = document.createElement('canvas');
  el.style.cssText = `display:block;position:absolute;inset:0;width:100%;height:100%;outline-offset:-2px;${interactive ? 'cursor:grab;touch-action:none' : ''}`;
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', interactive ? 'Three-dimensional view of the watch design. Drag or use the arrow keys to turn it.' : 'Three-dimensional view of the watch design');
  host.append(el);
  // a weak device (little memory, few cores, or a phone): a smaller shadow map and one screen pixel per pixel and a half at most
  const weak = (navigator.deviceMemory ?? 8) <= 4 || (navigator.hardwareConcurrency ?? 8) <= 4;
  const maxRatio = weak ? 1.5 : 2;
  try { stage = createStage(el, { shadow, hero: interactive, light: weak }); } catch { el.remove(); flat(); return flatApi(); }

  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const still = () => Boolean(reduced?.matches);
  Object.assign(stage.view, { roll: 0 }, VIEWS[view] ?? VIEWS.angle);
  let goal = null, velocity = 0, dirty = true, visible = true, lost = false, raf = 0, last = 0, spinPaused = 0, lostTimer = 0;
  // zooming is eased: `reach` is where the lens is heading, `anchor` the point it closes in on
  let reach = null, anchor = [0, 0], fine = false, refine = 0;
  const COARSE = 0.5; let coarse = false, slowFrames = 0, activeAt = 0, handled = 0; // studio light: see frame()
  const started = performance.now();
  const now_ = () => (still() ? null : (performance.now() - started) / 1000);

  const texSize = () => (Math.max(host.clientWidth, host.clientHeight) * (window.devicePixelRatio || 1) > 700 ? 2048 : 1024);
  const build = () => { stage.set(current, { texSize: fine ? 4096 : texSize(), motion: !still() }); dirty = true; whenLogo(normalize(current).markImage, () => { if (!disposed) build(); }); whenArt(normalize(current), () => { if (!disposed) build(); }); };
  // close in, and the surfaces are drawn again at macro resolution; back out, and the lighter set returns
  const detail = () => {
    const want = stage.view.zoom > 2.6 ? true : stage.view.zoom < 1.6 ? false : fine;
    if (want === fine || disposed || lost) return;
    clearTimeout(refine);
    refine = setTimeout(() => { if (disposed || lost) return; fine = want; build(); }, 260);
  };
  const zoomTo = (target, at = [0, 0]) => { reach = clamp(target, 0.6, stage.lens.maxZoom); anchor = at; goal = null; spinPaused = performance.now() + 6000; dirty = true; };
  const pointAt = (e) => { const r = el.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2]; };
  const size = () => {
    const w = host.clientWidth || container.clientWidth || 360, h = host.clientHeight || container.clientHeight || Math.round(w * 1.25);
    if (!host.clientHeight) host.style.height = `${h}px`;
    stage.resize(w, h, Math.min(maxRatio, window.devicePixelRatio || 1) * (coarse ? COARSE : 1)); // studio light: coarser while it moves on a slow device
    dirty = true;
  };
  const frame = (now) => {
    raf = requestAnimationFrame(frame);
    if (lost || !visible || document.hidden) { last = now; return; }
    const dt = Math.min(0.1, (now - (last || now)) / 1000);
    const v = stage.view;
    let moving_ = false;
    if (goal) {
      const k = still() ? 1 : 1 - Math.exp(-dt * 7);
      for (const key of ['yaw', 'pitch', 'roll', 'zoom', 'panX', 'panY', 'lookK']) v[key] = lerp(v[key], goal[key], k);
      if (['yaw', 'pitch', 'roll', 'zoom', 'panX', 'panY', 'lookK'].every((key) => Math.abs(v[key] - goal[key]) < 0.002)) { Object.assign(v, goal); goal = null; }
      moving_ = true;
    }
    if (reach) {
      const k = still() ? 1 : 1 - Math.exp(-dt * 11);
      stage.zoomAt((reach / v.zoom) ** k, anchor[0], anchor[1]);
      if (Math.abs(Math.log(reach / v.zoom)) < 0.004 || v.zoom >= stage.lens.maxZoom && reach >= v.zoom) reach = null;
      moving_ = true;
    }
    if (interactive) { detail(); }
    if (Math.abs(velocity) > 0.001) { v.yaw += velocity * dt; velocity *= Math.exp(-dt * 4); moving_ = true; }
    if (autoRotate && !still() && !goal && now > spinPaused) { v.yaw += dt * 0.28; moving_ = true; }
    // studio light (begin): a device that cannot keep up draws the moving watch coarser, and sharp again the moment it rests
    if (interactive && (moving_ || dirty)) {
      slowFrames = now - (last || now) > 55 ? slowFrames + 1 : 0;
      activeAt = now;
      if (!coarse && slowFrames >= 3 && (moving_ || handled)) { coarse = true; size(); }
    } else if (coarse && now - activeAt > 320) { coarse = false; slowFrames = 0; size(); }
    handled = 0;
    // studio light (end)
    // at rest only the hands and balance move: half rate is enough
    if (!moving_ && !dirty && (still() || now - last < 31)) return;
    last = now;
    dirty = false;
    stage.render(still() ? null : (now - started) / 1000);
  };

  const wrap = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle));
  const setView = (name) => {
    if (name && typeof name === 'object' && 'mark' in name) name = markAim(name.mark); // the client's own mark: the lens turns to the surface that carries it
    const t = typeof name === 'object' ? name : name === 'photo' && interactive ? stage.heroView() : VIEWS[name];
    if (!t || disposed) return;
    if (t.target) stage.view.target = { at: new Vector3(...t.target.at), r: t.target.r }; else if (t.look) stage.view.target = null; // (a plain view keeps the last target while the lens eases away from it)
    stage.view.yaw = wrap(stage.view.yaw);
    goal = { yaw: t.yaw, pitch: t.pitch, roll: t.roll ?? 0, zoom: t.zoom ?? 1, panX: 0, panY: 0, lookK: t.look ? 1 : 0 };
    reach = null;
    velocity = 0; spinPaused = performance.now() + 6000; dirty = true;
  };

  const listeners = [];
  let onPick_ = typeof pick === 'function' ? pick : null, onHover_ = typeof hover === 'function' ? hover : null, pickUnder = () => null, picking_ = true, coolPick = () => {}; // picking (picking_ off: the model is only looked at)
  let dragMove = false; // true: dragging slides the watch instead of turning it
  const on = (target, type, fn, opts) => { target.addEventListener(type, fn, opts); listeners.push(() => target.removeEventListener(type, fn, opts)); };
  if (interactive) {
    el.tabIndex = 0;
    const touches = new Map();
    let pinch = 0, middle = null;
    // picking (begin): a press that neither moved nor lingered is a click on a part; a resting mouse lights the part under it
    let press = null, hot = null, hoverTimer = 0, lastHover = null;
    const partUnder = (e) => (lost || disposed ? null : stage.pickAt(...pointAt(e))?.key ?? null); // the picture on screen is the last frame drawn, and the ray is cast into that
    pickUnder = partUnder;
    coolPick = () => { clearTimeout(hoverTimer); lastHover = null; if (hot) setHot(null, null); };
    const setHot = (key, e) => {
      if (key !== hot) { hot = key; if (stage.glow(key)) dirty = true; }
      if (!touches.size) el.style.cursor = key ? 'pointer' : dragMove ? 'move' : 'grab';
      onHover_?.(key, e ? { clientX: e.clientX, clientY: e.clientY } : null);
    };
    on(el, 'pointerdown', (e) => {
      clearTimeout(hoverTimer);
      press = touches.size === 0 && e.button === 0 ? { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), far: 0 } : null;
      if (hot) setHot(null);
    });
    on(el, 'pointermove', (e) => {
      if (press && e.pointerId === press.id) press.far = Math.max(press.far, Math.hypot(e.clientX - press.x, e.clientY - press.y));
      if (!picking_ || touches.size || e.pointerType !== 'mouse' || e.buttons || !(onHover_ || onPick_)) return;
      // the ray is cast when the pointer rests a moment, so turning and sliding stay smooth
      lastHover = e; clearTimeout(hoverTimer);
      hoverTimer = setTimeout(() => { if (!touches.size && lastHover) setHot(partUnder(lastHover), lastHover); }, hot ? 30 : 70);
    });
    on(el, 'pointerleave', () => { clearTimeout(hoverTimer); lastHover = null; if (hot) setHot(null); });
    on(el, 'pointerup', (e) => {
      const p = press; press = null;
      if (!p || e.pointerId !== p.id || touches.size > 1 || p.far > 5 || performance.now() - p.t > 400 || !onPick_ || !picking_) return;
      const under = lost || disposed ? null : stage.pickAt(...pointAt(e)), key = under?.key ?? null;
      onPick_(key, { clientX: e.clientX, clientY: e.clientY, touch: e.pointerType !== 'mouse', ...(under?.subdial != null && { subdial: under.subdial }) });
    });
    on(el, 'pointercancel', () => { press = null; });
    // picking (end)
    on(el, 'pointerdown', (e) => { touches.set(e.pointerId, [e.clientX, e.clientY, e.timeStamp, e.button === 2 || e.button === 1 || e.shiftKey || dragMove]); el.setPointerCapture?.(e.pointerId); el.style.cursor = 'grabbing'; goal = null; reach = null; velocity = 0; });
    on(el, 'pointermove', (e) => {
      const p = touches.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p[0], dy = e.clientY - p[1], dt = Math.max(8, e.timeStamp - p[2]) / 1000;
      touches.set(e.pointerId, [e.clientX, e.clientY, e.timeStamp, p[3]]);
      const v = stage.view, w = Math.max(1, el.clientWidth), h = Math.max(1, el.clientHeight);
      if (touches.size === 2) {
        // two fingers: spread to close in on the point between them, move together to slide the picture
        const [a, b] = [...touches.values()], dist = Math.hypot(a[0] - b[0], a[1] - b[1]), mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        if (pinch) stage.zoomAt(dist / pinch, ...pointAt({ clientX: mid[0], clientY: mid[1] }));
        if (middle) stage.panBy((mid[0] - middle[0]) / w, (mid[1] - middle[1]) / h);
        pinch = dist; middle = mid; velocity = 0;
      } else if (p[3]) {
        stage.panBy(dx / w, dy / h);
      } else {
        // the closer the lens, the finer the turn
        const k = 4 / Math.max(240, w) / Math.max(1, v.zoom) ** 0.6;
        v.yaw += dx * k;
        v.pitch = clamp(v.pitch + dy * k, -1.55, 1.55);
        velocity = still() ? 0 : clamp((dx * k) / dt, -5, 5) * 0.6;
      }
      spinPaused = performance.now() + 4000; dirty = true; handled = 1; // studio light: a finger or the mouse is moving the watch
    });
    const up = (e) => { const p = touches.get(e.pointerId); if (p && e.timeStamp - p[2] > 90) velocity = 0; touches.delete(e.pointerId); pinch = 0; middle = null; el.style.cursor = 'grab'; };
    on(el, 'pointerup', up);
    on(el, 'pointercancel', up);
    on(el, 'contextmenu', (e) => e.preventDefault());
    on(el, 'wheel', (e) => {
      // a trackpad pinch arrives as a wheel with ctrl held, in much smaller steps
      const from = reach ?? stage.view.zoom, z = clamp(from * Math.exp(-e.deltaY * (e.ctrlKey ? 0.012 : 0.0016) * (e.deltaMode === 1 ? 18 : 1)), 0.6, stage.lens.maxZoom);
      if (Math.abs(z - from) < 1e-4) return;
      e.preventDefault(); zoomTo(z, pointAt(e));
    }, { passive: false });
    on(el, 'dblclick', () => setView(view));
    on(el, 'keydown', (e) => {
      const step = { ArrowLeft: [-0.2, 0], ArrowRight: [0.2, 0], ArrowUp: [0, -0.15], ArrowDown: [0, 0.15] }[e.key];
      if (step) { stage.view.yaw += step[0]; stage.view.pitch = clamp(stage.view.pitch + step[1], -1.4, 1.4); }
      else if (e.key === '+' || e.key === '=') { e.preventDefault(); zoomTo((reach ?? stage.view.zoom) * 1.3); return; }
      else if (e.key === '-') { e.preventDefault(); zoomTo((reach ?? stage.view.zoom) / 1.3); return; }
      else if (e.key === '0' || e.key === 'Home') { e.preventDefault(); setView(view); return; }
      else return;
      e.preventDefault(); goal = null; dirty = true; spinPaused = performance.now() + 4000;
    });
  }
  on(el, 'webglcontextlost', (e) => {
    e.preventDefault(); lost = true;
    lostTimer = setTimeout(() => {
      el.style.display = 'none';
      const box = document.createElement('div');
      box.dataset.fallback = ''; box.style.cssText = 'position:absolute;inset:0';
      box.innerHTML = fallbackMarkup(current); box.firstElementChild.style.cssText = 'width:100%;height:100%';
      host.append(box);
    }, 2500);
  });
  on(el, 'webglcontextrestored', () => {
    clearTimeout(lostTimer);
    host.querySelector('[data-fallback]')?.remove();
    el.style.display = 'block';
    lost = false;
    stage.rebuildEnvironment();
    build();
  });
  if (reduced?.addEventListener) on(reduced, 'change', build);

  const resizer = new ResizeObserver(() => size());
  resizer.observe(host);
  const watcher = typeof IntersectionObserver === 'function' ? new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; dirty = true; }) : null;
  watcher?.observe(host);

  size();
  build();
  if (view === 'photo' && interactive) Object.assign(stage.view, { roll: 0, panX: 0, panY: 0, lookK: 0 }, stage.heroView()); // the opening pose is fitted to this watch
  stage.render(still() ? null : 0);
  raf = requestAnimationFrame(frame);
  // print again once the page's typefaces have arrived
  const unloaded = document.fonts && !fontsPrinted();
  const ready = fontsReady().then(() => {
    if (!disposed && !lost && unloaded && fontsPrinted()) { clearGlyphs(); build(); }
  });

  return {
    ready,
    update(next) {
      if (disposed) return;
      current = next;
      if (!lost) { build(); stage.render(now_()); }
    },
    setView,
    /** Move the lens in (factor > 1) or out, toward the middle of the picture. */
    zoomBy(factor) { if (!disposed && !lost && factor > 0) zoomTo((reach ?? stage.view.zoom) * factor); },
    /** Back to the opening view: distance, position and angle. */
    resetView() { setView(view); },
    /** 1 is the whole watch; the upper limit depends on the watch and the angle. */
    getZoom() { return disposed ? 1 : stage.view.zoom; },
    /** studio light: where the lens is now ({ yaw, pitch, roll, zoom, panX, panY, lookK }), to make a still of exactly this view with renderStill({ view, studio }). */
    getView() { return disposed ? null : { ...(goal ?? stage.view), ...(interactive && { whole: true }) }; }, // (`whole`: framed on the whole band, as this view is)
    /** 'move': a drag slides the watch; 'turn' (the default): a drag turns it. */
    setDrag(mode) { dragMove = mode === 'move'; if (interactive) el.style.cursor = dragMove ? 'move' : 'grab'; },
    /** fn(key | null, { clientX, clientY, touch }): a click or tap on the model that was not a drag; key is a PICK_PARTS key, null off the watch. */
    onPick(fn) { onPick_ = typeof fn === 'function' ? fn : null; },
    /** Off: nothing lights up, nothing is named and a click chooses nothing; the model is only turned and zoomed. */
    setPicking(on) { picking_ = Boolean(on); if (!picking_) coolPick(); },
    /** fn(key | null, { clientX, clientY } | null): the part a resting mouse is over. */
    onHover(fn) { onHover_ = typeof fn === 'function' ? fn : null; },
    /** The part at a point of the page, or null. */
    partAt(clientX, clientY) { return disposed ? null : pickUnder({ clientX, clientY }); },
    snapshot() {
      if (disposed) return '';
      if (lost) return fallbackUrl(current);
      if (goal) { Object.assign(stage.view, goal); goal = null; }
      if (reach) { stage.zoomAt(reach / stage.view.zoom, anchor[0], anchor[1]); reach = null; }
      stage.render(now_());
      return el.toDataURL('image/png');
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(raf);
      clearTimeout(lostTimer); clearTimeout(refine);
      listeners.forEach((off) => off());
      resizer.disconnect();
      watcher?.disconnect();
      stage.dispose();
      host.remove();
    },
  };
}

let shared = null, queue = Promise.resolve(), idle = 0;
/** Give back the stills' WebGL context and every texture now (after a set of pictures), once what is queued has been made. */
export function releaseStills() { clearTimeout(idle); queue = queue.then(() => { shared?.stage.dispose(); shared = null; }).catch(() => {}); return queue; }

/** A picture of a design. All stills share one WebGL context and are rendered one after another. */
export function renderStill(design, { width = 600, height = 750, view = 'angle', background = null, studio = false, scale: wanted = 0, texSize = 0 } = {}) {
  if (!support()) return Promise.resolve(fallbackUrl(design));
  const job = queue.then(async () => {
    await fontsReady();
    await new Promise((done) => setTimeout(done)); // let the page breathe between thumbnails
    clearTimeout(idle);
    try {
      if (shared?.lost) { shared.stage.dispose(false); shared = null; }
      if (!shared) {
        const el = document.createElement('canvas');
        shared = { el, stage: createStage(el, { shadow: true }), lost: false };
        el.addEventListener('webglcontextlost', () => { if (shared?.el === el) shared.lost = true; });
      }
      const { stage, el } = shared;
      const big = Math.max(width, height);
      const scale = wanted || (big <= 1200 ? 2 : 1); // supersampled, then reduced: clean edges and fine lines
      stage.resize(width * scale, height * scale, 1);
      await artReady(design); // the picture of a dial artwork is decoded before the model is built
      // a set of pictures of one watch (the all-angles package) builds the model once
      const built = `${texSize || (big > 500 ? 2048 : 1024)}|${JSON.stringify(design)}`;
      if (shared.built !== built) { shared.built = null; stage.set(design, { texSize: texSize || (big > 500 ? 2048 : 1024), motion: false }); shared.built = built; }
      if (view && typeof view === 'object' && 'mark' in view) view = { ...markAim(view.mark), ...(view.zoom && { zoom: view.zoom }) }; // a close-up of the client's own mark
      if (view === 'buckle' && studio) view = { ...VIEWS.buckle };
      if (view === 'photo' && studio) view = { ...stage.heroView(), zoom: VIEWS.photo.zoom }; // the photographs' angle, fitted to this watch as the interactive view is
      const t = (typeof view === 'object' ? view : VIEWS[view]) ?? VIEWS.angle;
      // a close-up of a part or of a free detail: the lens goes to where it really is on this watch
      const aimed = t.aim ? stage.aimOf(t.aim) : null;
      stage.view.target = t.target ? { at: new Vector3(...t.target.at), r: t.target.r } : aimed;
      if (aimed) t.look = true;
      Object.assign(stage.view, { yaw: t.yaw, pitch: t.pitch, roll: t.roll ?? 0, zoom: t.look ? t.zoom ?? 1 : 1, panX: 0, panY: 0, lookK: t.look ? 1 : 0 });
      if (studio) Object.assign(stage.view, { zoom: t.zoom ?? 1, panX: t.panX ?? 0, panY: t.panY ?? 0, lookK: t.lookK ?? (t.look ? 1 : 0) }); // studio light: the lens exactly as getView() gave it
      // a studio still from the front shows the watch standing whole, band and all, as the interactive view does (the band is as long as the wrist now,
      // so it no longer runs out of the picture); only a view that asks for it (`clip: true`, the close-ups) leaves the far half of the band out
      stage.view.whole = t.whole === true || Boolean(studio && t.clip === undefined && !stage.view.lookK && Math.cos(t.yaw) * Math.cos(t.pitch) > 0.55);
      stage.view.clip = t.clip === true ? 15 : null; // studio light: see render()
      stage.render(null);
      if (studio) return finishStill(el, { width, height, ...(typeof studio === 'object' ? studio : {}), ...(background && { backdrop: background }) }).toDataURL('image/png'); // studio light: the finished picture
      const out = canvas(width, height), g = out.getContext('2d');
      if (background) { g.fillStyle = background; g.fillRect(0, 0, width, height); }
      g.imageSmoothingQuality = 'high';
      g.drawImage(el, 0, 0, width, height);
      return out.toDataURL('image/png');
    } catch (err) {
      console.warn('3D still failed, using the drawing', err);
      shared?.stage.dispose();
      shared = null;
      return fallbackUrl(design);
    } finally {
      // give the context back once the grid is done
      idle = setTimeout(() => { queue = queue.then(() => { shared?.stage.dispose(); shared = null; }); }, 20000);
    }
  });
  queue = job.catch(() => {});
  return job;
}
