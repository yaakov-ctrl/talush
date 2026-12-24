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
import { renderTop } from './render.js';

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
const SANS = 'Jost, Futura, "Century Gothic", sans-serif';
const SERIF = '"Cormorant Garamond", "EB Garamond", Garamond, "Times New Roman", serif';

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
  t.anisotropy = 8;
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
/** Alligator: large squarish scales down the middle, small ones at the flanks. u = across, v = along. */
function scaleHeight() {
  const W = 512, H = 1024, c = canvas(W, H), x = c.getContext('2d'), r = noise(41);
  x.fillStyle = '#101010'; x.fillRect(0, 0, W, H);
  const pill = (x0, y0, w, h) => {
    const m = Math.min(w, h), j = () => (r() - 0.5) * m * 0.16;
    const c4 = [[x0 + j(), y0 + j()], [x0 + w + j(), y0 + j()], [x0 + w + j(), y0 + h + j()], [x0 + j(), y0 + h + j()]];
    const cx = x0 + w / 2, cy = y0 + h / 2;
    const path = (inset) => {
      const q = c4.map(([px, py]) => [px - Math.sign(px - cx) * inset, py - Math.sign(py - cy) * inset]);
      const mid = (p, o) => [(p[0] + o[0]) / 2, (p[1] + o[1]) / 2];
      x.beginPath(); x.moveTo(...mid(q[3], q[0]));
      for (let i = 0; i < 4; i++) x.arcTo(...q[i], ...mid(q[i], q[(i + 1) % 4]), Math.max(2, m * 0.3 - inset * 0.3));
      x.closePath();
    };
    for (let k = 0; k < 9; k++) {
      const v = Math.round(64 + 150 * Math.sin(((k + 1) / 9) * Math.PI * 0.5) ** 0.7);
      x.fillStyle = `rgb(${v},${v},${v})`; path(2 + k * 1.5); x.fill();
    }
    for (let k = 0; k < (w * h) / 260; k++) { x.fillStyle = 'rgba(60,60,60,.35)'; x.beginPath(); x.arc(x0 + 6 + r() * (w - 12), y0 + 6 + r() * (h - 12), 0.8 + r() * 1.6, 0, TAU); x.fill(); }
  };
  const column = (x0, w, mean) => {
    const rows = Math.max(1, Math.round(H / mean)), hs = Array.from({ length: rows }, () => 0.7 + r() * 0.6), total = hs.reduce((a, b) => a + b, 0);
    let y = 0;
    for (const share of hs) { const h = (share / total) * H; pill(x0 + (r() - 0.5) * 6, y, w, h); y += h; }
  };
  column(0, 48, 42); column(48, 66, 64); column(114, 142, 112); column(256, 142, 96); column(398, 66, 68); column(464, 48, 40);
  // the fine pore grain of the skin over every scale
  x.globalAlpha = 0.2; x.globalCompositeOperation = 'multiply';
  for (let y = 0; y < H; y += 256) for (let px = 0; px < W; px += 256) x.drawImage(pebbleHeight(22, 9), px, y, 256, 256);
  x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
  return c;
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
function meshHeight() {
  const S = 256, c = canvas(S), x = c.getContext('2d');
  x.fillStyle = '#000'; x.fillRect(0, 0, S, S);
  const n = 8, w = S / n;
  x.lineCap = 'round';
  for (let pass = 0; pass < 3; pass++) {
    x.lineWidth = w * [0.62, 0.42, 0.2][pass]; x.strokeStyle = ['#555', '#aaa', '#f4f4f4'][pass];
    for (let j = -1; j <= n; j++) {
      x.beginPath();
      for (let i = -2; i <= n * 2 + 2; i++) {
        const px = (i * w) / 2, py = j * w + (((i % 4) + 4) % 4 < 2 ? 0 : w * 0.5);
        if (i === -2) x.moveTo(px, py); else x.lineTo(px, py);
      }
      x.stroke();
    }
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

/** Hand engraving: cut lines and shaded leaves on a seamless tile. White is the untouched surface. */
const engraveHeight = (motif) => cached(`engrave-${motif}`, () => {
  const S = 1024, c = canvas(S), x = c.getContext('2d'), r = noise(motif.length * 977 + 3);
  x.fillStyle = '#b8b8b8'; x.fillRect(0, 0, S, S);
  x.lineCap = 'round'; x.lineJoin = 'round';
  const cut = (path, width) => {
    x.strokeStyle = 'rgba(40,40,40,.55)'; x.lineWidth = width * 1.9; path(); x.stroke();
    x.strokeStyle = '#161616'; x.lineWidth = width; path(); x.stroke();
    x.save(); x.translate(width * 0.9, width * 0.9); x.strokeStyle = 'rgba(255,255,255,.75)'; x.lineWidth = width * 0.7; path(); x.stroke(); x.restore();
  };
  if (motif === 'geometric') {
    const n = 8, s = S / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      for (const k of [1, 0.62, 0.26]) cut(() => { x.beginPath(); x.moveTo(i * s + s / 2, j * s + s / 2 - (s / 2) * k); x.lineTo(i * s + s / 2 + (s / 2) * k, j * s + s / 2); x.lineTo(i * s + s / 2, j * s + s / 2 + (s / 2) * k); x.lineTo(i * s + s / 2 - (s / 2) * k, j * s + s / 2); x.closePath(); }, 5);
    }
  } else if (motif === 'waves') {
    for (let j = 0; j < 20; j++) cut(() => { x.beginPath(); for (let i = 0; i <= 128; i++) { const px = (i / 128) * S, py = ((j + 0.5) / 20) * S + Math.sin((i / 128) * TAU * 4 + j * 0.45) * 24; if (i) x.lineTo(px, py); else x.moveTo(px, py); } }, 7);
  } else if (motif === 'scroll') {
    x.fillStyle = '#4a4a4a'; x.fillRect(0, 0, S, S);
    for (let i = 0; i < 26000; i++) { x.fillStyle = r() > 0.5 ? 'rgba(20,20,20,.5)' : 'rgba(120,120,120,.5)'; x.beginPath(); x.arc(r() * S, r() * S, 1.8, 0, TAU); x.fill(); }
    // a dab is a small domed bead; strings of them model stems and leaves in relief
    const dab = canvas(64), dx = dab.getContext('2d'), grad = dx.createRadialGradient(32, 32, 0, 32, 32, 31);
    for (const [at, v, o] of [[0, 244, 1], [0.55, 214, 1], [0.82, 160, 1], [0.93, 40, 1], [1, 30, 0]]) grad.addColorStop(at, `rgba(${v},${v},${v},${o})`);
    dx.fillStyle = grad; dx.fillRect(0, 0, 64, 64);
    const bead = (px, py, rr) => wrapped(x, S, px, py, rr, () => x.drawImage(dab, -rr, -rr, rr * 2, rr * 2));
    const vein = (pts) => wrapped(x, S, pts[0][0], pts[0][1], S * 0.4, () => {
      for (const [style, width, off] of [['rgba(25,25,25,.9)', 4.5, 0], ['rgba(255,255,255,.7)', 2.5, 3.5]]) {
        x.strokeStyle = style; x.lineWidth = width; x.beginPath();
        pts.forEach(([u, v], i) => (i ? x.lineTo(u - pts[0][0] + off, v - pts[0][1] + off) : x.moveTo(off, off)));
        x.stroke();
      }
    });
    const volute = (cx, cy, R, from, spin, fat) => {
      const line = [];
      for (let i = 0; i <= 90; i++) {
        const t = i / 90, a = from + spin * t * TAU * 1.45, rr = R * (1 - 0.82 * t);
        const px = cx + rr * Math.cos(a), py = cy + rr * Math.sin(a), w = fat * (1 - 0.62 * t);
        bead(px, py, w);
        // lobes of the leaf break out of the back of the stem
        if (i % 13 === 4 && t < 0.62) for (let k = 0; k < 9; k++) { const u = k / 8, la = a + spin * u * 0.75; bead(cx + (rr + u * fat * 2.6) * Math.cos(la), cy + (rr + u * fat * 2.6) * Math.sin(la), w * (0.95 - u * 0.75)); }
        if (t < 0.9) line.push([px, py]);
      }
      vein(line);
      bead(cx + R * 0.16 * Math.cos(from), cy + R * 0.16 * Math.sin(from), fat * 0.75);
    };
    const n = 3, s = S / n;
    for (let j = 0; j < n; j++) {
      const y0 = (j + 0.5) * s, wave = [];
      for (let i = 0; i <= 240; i++) { const px = (i / 240) * S, py = y0 + Math.sin((i / 240) * TAU * 3 + j * 2.1) * s * 0.2; bead(px, py, 17); wave.push([px, py]); }
      vein(wave);
      for (let i = 0; i < 6; i++) {
        const px = (i + 0.5) * (S / 6), up = i % 2 ? 1 : -1;
        const py = y0 + Math.sin((px / S) * TAU * 3 + j * 2.1) * s * 0.2;
        volute(px + (r() - 0.5) * 20, py + up * s * 0.2, s * (0.24 + r() * 0.05), -up * Math.PI / 2, up * (j % 2 ? 1 : -1), 19 + r() * 5);
      }
    }
  } else {
    const floral = motif === 'floral';
    const n = 4, s = S / n;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const px = (i + 0.5) * s + (j % 2) * s * 0.5 + (r() - 0.5) * s * 0.15, py = (j + 0.5) * s + (r() - 0.5) * s * 0.15;
      const spin = (i + j) % 2 ? 1 : -1, t0 = r() * TAU;
      wrapped(x, S, px, py, s * 1.3, () => {
        x.rotate(t0);
        const spiral = (R, turns, from) => () => { x.beginPath(); for (let k = 0; k <= 90; k++) { const t = k / 90, a = from + spin * t * turns * TAU, rr = R * (1 - t * 0.86); if (k) x.lineTo(rr * Math.cos(a), rr * Math.sin(a)); else x.moveTo(rr * Math.cos(a), rr * Math.sin(a)); } };
        if (floral) {
          for (let k = 0; k < 6; k++) { const a = (k / 6) * TAU; cut(() => { x.beginPath(); x.moveTo(0, 0); x.quadraticCurveTo(Math.cos(a - 0.6) * s * 0.34, Math.sin(a - 0.6) * s * 0.34, Math.cos(a) * s * 0.4, Math.sin(a) * s * 0.4); x.quadraticCurveTo(Math.cos(a + 0.6) * s * 0.34, Math.sin(a + 0.6) * s * 0.34, 0, 0); }, 6); cut(() => { x.beginPath(); x.moveTo(0, 0); x.lineTo(Math.cos(a) * s * 0.27, Math.sin(a) * s * 0.27); }, 3); }
          cut(() => { x.beginPath(); x.arc(0, 0, s * 0.08, 0, TAU); }, 6);
        } else {
          cut(spiral(s * 0.47, 1.9, 0), 8);
        }
        // leaves curling off the stem, each with its hatching
        for (let k = 0; k < (floral ? 4 : 7); k++) {
          const a = (k / (floral ? 4 : 7)) * TAU + 0.4, r0 = s * 0.45;
          const bx = Math.cos(a) * r0, by = Math.sin(a) * r0, tx = Math.cos(a + 0.75 * spin) * r0 * 1.5, ty = Math.sin(a + 0.75 * spin) * r0 * 1.5;
          cut(() => { x.beginPath(); x.moveTo(bx, by); x.quadraticCurveTo(Math.cos(a + 0.1 * spin) * r0 * 1.55, Math.sin(a + 0.1 * spin) * r0 * 1.55, tx, ty); x.quadraticCurveTo(Math.cos(a + 0.55 * spin) * r0 * 1.02, Math.sin(a + 0.55 * spin) * r0 * 1.02, bx, by); }, 4.5);
          for (let h = 1; h < 4; h++) cut(() => { x.beginPath(); x.moveTo(lerp(bx, tx, h * 0.2), lerp(by, ty, h * 0.2)); x.lineTo(Math.cos(a + 0.28 * spin) * r0 * (1.14 + h * 0.07), Math.sin(a + 0.28 * spin) * r0 * (1.14 + h * 0.07)); }, 2);
        }
      });
    }
    // stippled ground
    for (let i = 0; i < 9000; i++) { x.fillStyle = 'rgba(30,30,30,.35)'; x.beginPath(); x.arc(r() * S, r() * S, 1.6, 0, TAU); x.fill(); }
  }
  return c;
});
const engraveNormal = (motif) => cached(`engrave-n-${motif}`, () => normalsFrom(engraveHeight(motif), 4.2));
const engraveTint = (motif) => cached(`engrave-c-${motif}`, () => {
  const c = canvas(1024), x = c.getContext('2d');
  x.drawImage(engraveHeight(motif), 0, 0); x.globalCompositeOperation = 'screen'; x.fillStyle = '#767676'; x.fillRect(0, 0, 1024, 1024);
  return c;
});
/** Turns a metal into its engraved version. UVs are in centimetres; one tile covers `tile` mm. */
function engrave(bag, material, motif, tile = 9) {
  const m = material.clone(); bag.push(m);
  m.map = texture(bag, engraveTint(motif), { repeat: 10 / tile, srgb: true });
  m.normalMap = texture(bag, engraveNormal(motif), { repeat: 10 / tile });
  m.normalScale = new Vector2(1.15, 1.15);
  m.roughnessMap = null; m.anisotropy = 0; m.roughness = Math.max(0.2, material.roughness * 0.6);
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
function loft(shape, A, B, profile, { planar = true, corner } = {}) {
  const rc = corner ?? A * ({ cushion: 0.42, square: 0.2, rectangular: 0.14 }[shape] ?? 0);
  const rings = profile.map(([inset, z]) => ({ z, pts: outline(shape, A - inset, B - inset, rc - inset) }));
  const n = rings[0].pts.length, pos = [], uv = [], idx = [];
  let v = 0;
  rings.forEach((ring, k) => {
    if (k) v += Math.hypot(profile[k][0] - profile[k - 1][0], profile[k][1] - profile[k - 1][1]);
    let u = 0;
    for (let i = 0; i <= n; i++) {
      const p = ring.pts[i % n];
      if (i) u += p.distanceTo(ring.pts[i - 1]);
      pos.push(p.x, p.y, ring.z);
      uv.push(planar ? p.x * 0.1 : u * 0.1, planar ? p.y * 0.1 : v * 0.1);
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
    const at = (i, j) => (i < 0 || j < 0 || i >= W || j >= Ht ? 0 : data[(j * W + i) * 4 + 3] / 255);
    const segs = new Map();
    const cross = (i0, j0, i1, j1) => { const a = at(i0, j0), b = at(i1, j1), t = (0.5 - a) / (b - a); return [i0 + (i1 - i0) * t, j0 + (j1 - j0) * t]; };
    for (let j = -1; j < Ht; j++) {
      for (let i = -1; i < W; i++) {
        const k = (at(i, j) > 0.5 ? 1 : 0) | (at(i + 1, j) > 0.5 ? 2 : 0) | (at(i + 1, j + 1) > 0.5 ? 4 : 0) | (at(i, j + 1) > 0.5 ? 8 : 0);
        if (k === 0 || k === 15) continue;
        const T = () => cross(i, j, i + 1, j), R = () => cross(i + 1, j, i + 1, j + 1), B = () => cross(i, j + 1, i + 1, j + 1), L = () => cross(i, j, i, j + 1);
        // edges are directed so that the inside stays on the same side
        const table = { 1: [[L, T]], 2: [[T, R]], 3: [[L, R]], 4: [[R, B]], 5: [[L, T], [R, B]], 6: [[T, B]], 7: [[L, B]], 8: [[B, L]], 9: [[B, T]], 10: [[T, R], [B, L]], 11: [[B, R]], 12: [[R, L]], 13: [[R, T]], 14: [[T, L]] };
        for (const [from, to] of table[k]) { const p = from(), q = to(); segs.set(`${p[0].toFixed(2)},${p[1].toFixed(2)}`, { p, q }); }
      }
    }
    const loops = [];
    while (segs.size) {
      const [key, first] = segs.entries().next().value;
      segs.delete(key);
      const loop = [first.p];
      let q = first.q;
      for (;;) {
        const k = `${q[0].toFixed(2)},${q[1].toFixed(2)}`, next = segs.get(k);
        if (!next) break;
        segs.delete(k); loop.push(next.p); q = next.q;
      }
      if (loop.length <= 8) continue;
      // evenly spaced points only: near-duplicates make bevels shoot out spikes
      const even = [loop[0]];
      for (const p of loop) { const q = even.at(-1); if (Math.hypot(p[0] - q[0], p[1] - q[1]) >= 2.2) even.push(p); }
      while (even.length > 3 && Math.hypot(even.at(-1)[0] - even[0][0], even.at(-1)[1] - even[0][1]) < 2.2) even.pop();
      loops.push(even.map(([px, py]) => new Vector2((px - W / 2) / cap, (Ht / 2 - py) / cap)));
    }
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

/** Brilliant-cut stone of radius 1, flat facets, table up (+Z). */
function brilliant() {
  return cached('brilliant', () => {
    const ring = (r, z, off) => Array.from({ length: 8 }, (_, i) => [r * Math.cos(((i + off) / 8) * TAU), r * Math.sin(((i + off) / 8) * TAU), z]);
    const table = ring(0.54, 0.46, 0), star = ring(0.8, 0.3, 0.5), girdle = Array.from({ length: 16 }, (_, i) => [Math.cos((i / 16) * TAU), Math.sin((i / 16) * TAU), 0.08]);
    const tris = [];
    for (let i = 0; i < 8; i++) {
      const j = (i + 1) % 8, g0 = girdle[i * 2], g1 = girdle[i * 2 + 1], g2 = girdle[(i * 2 + 2) % 16];
      tris.push([[0, 0, 0.46], table[i], table[j]], [table[i], star[i], table[j]], [table[i], g0, star[i]], [star[i], g0, g1], [star[i], g1, g2], [table[j], star[i], g2]);
      for (const [p, q] of [[g0, g1], [g1, g2]]) tris.push([p, [0, 0, -0.75], q]);
    }
    return kept(facets(tris));
  });
}
/** Step-cut baguette spanning 1 x 1, table up. */
function baguette() {
  return cached('baguette', () => {
    const rect = (w, h, z) => [[-w, -h, z], [w, -h, z], [w, h, z], [-w, h, z]];
    const rings = [rect(0.5, 0.5, 0), rect(0.4, 0.43, 0.18), rect(0.28, 0.33, 0.3)];
    const tris = [];
    for (let k = 0; k < 2; k++) for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; tris.push([rings[k][i], rings[k][j], rings[k + 1][j]], [rings[k][i], rings[k + 1][j], rings[k + 1][i]]); }
    const [a, b, c, d] = rings[2];
    tris.push([a, b, c], [a, c, d]);
    for (let i = 0; i < 4; i++) tris.push([rings[0][(i + 1) % 4], rings[0][i], [0, 0, -0.35]]);
    return kept(facets(tris));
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
        float v = mix(0.045, 0.16, smoothstep(-0.8, 0.0, d.y));
        v = mix(v, 0.4, smoothstep(0.0, 0.9, d.y));
        // the sweep behind the camera: bright upper left, falling off to lower right
        float front = smoothstep(0.35, 1.0, d.z);
        v = mix(v, clamp(0.36 - 0.8 * d.x + 0.95 * d.y, 0.06, 0.95), front);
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

const GOLD = /gold-yellow|gold-rose|gold-red|bronze/;
const caseColor = (d) => {
  if (d.coating === 'dlc-black') return '#34363b';
  if (d.coating === 'pvd-gold') return '#e8be62';
  return { 'steel-316l': '#cbcdd0', 'steel-904l': '#d8dadd', 'titanium-2': '#9d9b95', 'titanium-5': '#aaa8a2', bronze: '#c08a55', 'gold-yellow': '#f3bd5c', 'gold-rose': '#ebad8a', 'gold-red': '#d98f6c', 'gold-white': '#dedad0', platinum: '#e1e3e8', ceramic: '#1d1e22', 'forged-carbon': '#3b3d44' }[d.caseMaterial] ?? '#cbcdd0';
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
    if (finish === 'brushed' || finish === 'brushed-round') {
      const tex = brushCanvas(finish === 'brushed' ? 'v' : 'h');
      m = physical({ color: hex, metalness: 1, roughness: 0.42, roughnessMap: texture(bag, tex, { repeat: 1.2 }), anisotropy: 0.55, anisotropyRotation: finish === 'brushed' ? 0 : Math.PI / 2, ...opts });
    } else if (finish === 'bead') m = physical({ color: hex, metalness: 1, roughness: 0.55, normalMap: texture(bag, speckNormal(), { repeat: 3 }), normalScale: new Vector2(0.45, 0.45), ...opts });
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
    polished: ['polished', 'polished', 'polished'], mixed: ['brushed', 'polished', 'polished'],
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
  m.castShadow = cast; m.receiveShadow = receive;
  if (position) m.position.set(...position);
  parent.add(m);
  return m;
};
/** A group whose own contents move: merged by itself, never into its parent. */
const moving = (parent) => { const g = new THREE.Group(); g.userData.moving = true; parent.add(g); return g; };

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
          buckets.get(id).parts.push([g, part.start, part.count]);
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
  }
  for (const child of inner) if (!child.isMesh) mergeStill(child);
}

/* ───────────────────────── movement ───────────────────────── */

const RUBY = { color: '#b80f42', metalness: 0.3, roughness: 0.04, clearcoat: 1, emissive: '#3a0010' };

function jeweller(kit) {
  const ruby = kit.physical(RUBY), chaton = kit.metal('#f2cc7a', 'polished'), blued = kit.metal('#2448b8', 'polished', { roughness: 0.13 }), seat = kit.metal('#d9dbe0', 'polished');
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
function backMovement(kit, bag, { R, depth, gilt, auto, vph, engraved }) {
  const g = new THREE.Group();
  const geneva = texture(bag, stripesCanvas(), { repeat: 0.85 });
  geneva.rotation = 0.62;
  const tone = gilt ? '#e6c27a' : '#cdd0d6';
  let bridge = kit.physical({ color: tone, metalness: 1, roughness: 0.44, roughnessMap: geneva, anisotropy: 0.5, anisotropyRotation: 0.62 });
  if (engraved) bridge = engrave(bag, bridge, engraved, 7);
  const plate = kit.physical({ color: tone, metalness: 1, roughness: 0.5, roughnessMap: texture(bag, perlageCanvas(), { repeat: 1.7 }) });
  const anglage = kit.metal(gilt ? '#ffe0a0' : '#eef0f4', 'polished');
  const brass = kit.metal('#e0b765', 'satin');
  const jewels = jeweller(kit), wheel = wheelMaker(kit, g);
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
    rotor = moving(g); rotor.position.z = 0.75;
    const sector = (r1, r0) => { const s = new THREE.Shape(); s.absarc(0, 0, r1, Math.PI * 1.03, Math.PI * 1.97, false); s.absarc(0, 0, r0, Math.PI * 1.97, Math.PI * 1.03, true); s.closePath(); return s; };
    const half = sector(R * 0.96, R * 0.17);
    for (let k = 0; k < 3; k++) { const t0 = Math.PI * (1.12 + k * 0.265), t1 = t0 + Math.PI * 0.21, h = new THREE.Path(); h.absarc(0, 0, R * 0.66, t0, t1, false); h.absarc(0, 0, R * 0.32, t1, t0, true); h.closePath(); half.holes.push(h); }
    mesh(rotor, slab(half, 0.55, 0.16, 64), [bridge, anglage]);
    mesh(rotor, slab(sector(R * 0.96, R * 0.77), 0.55, 0.2, 64), [kit.metal(tone, 'brushed-round'), anglage], { position: [0, 0, 0.35] });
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

/**
 * The openworked movement seen from the front: the dial of a skeleton watch. Radius R is the
 * opening, faces descend from z = 0: scrollwork or bridges, then wheels, then the main plate.
 */
function skeletonMovement(kit, bag, { R, d, vph, engraved, closed, seed = 11 }) {
  const g = new THREE.Group();
  const palette = { rhodium: ['#c4c8d0', '#f1f3f7'], gilt: ['#e9ae4e', '#ffdc94'], rose: ['#e09c76', '#ffcdb0'], black: ['#3a3c42', '#8d9098'], blue: ['#1f3f9a', '#6f93e8'] };
  const [tone, bright] = palette[d.bridgeColor] ?? palette.rhodium;
  const scroll = d.bridgeStyle === 'scroll';
  const finish = { grained: { roughness: 0.4, anisotropy: 0.6 }, frosted: { roughness: 0.55 }, polished: { roughness: 0.14 } }[d.bridgeFinish] ?? { roughness: 0.4 };
  let face = kit.physical({
    color: tone, metalness: 1, ...finish,
    roughnessMap: d.bridgeFinish === 'grained' ? texture(bag, brushCanvas('h'), { repeat: 1.4 }) : null,
    normalMap: d.bridgeFinish === 'frosted' ? texture(bag, speckNormal(), { repeat: 3.4 }) : null,
  });
  if (engraved || scroll) face = engrave(bag, face, engraved || 'scroll', 4.2);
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
    curls.forEach(({ pts, w0, w1 }, i) => {
      const z = -0.32 - (i % 4) * 0.09 - (i >= stems.length ? 0.14 : 0);
      part(ribbon(pts, (t) => lerp(w0, w1, t)), z, 0.62, [face, anglage], Math.min(0.28, w1 * 0.42));
      const eye = pts.at(-1);
      part(circleShape(eye.x, eye.y, w1 * 0.95), z + 0.06, 0.6, [face, anglage], Math.min(0.2, w1 * 0.4));
      // the raised bead an engraver leaves along the spine of each curl
      const spine = new THREE.CatmullRomCurve3(pts.map((p) => new Vector3(p.x, p.y, z - 0.015)));
      mesh(g, new THREE.TubeGeometry(spine, pts.length * 2, Math.max(0.07, w1 * 0.19), 8), anglage);
      if (i >= stems.length && i % 5 === 0) jewels.jewel(g, eye.x, eye.y, z + 0.12, Math.max(0.3, w1 * 0.4));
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

const dialBaseColor = (d) => (d.dialFinish === 'mop' ? mixHex(d.dialColor, '#f6f3f0', 0.42)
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
    needHeight(d.dialFinish === 'enamel' ? 1.2 : 3.2);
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

  // darkening under the rehaut, where the light cannot reach
  if (!skeleton && !shaped) {
    const g = x.createRadialGradient(0, 0, a * 0.72, 0, 0, a * 1.02);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.3)');
    all(g);
  }

  // printing. Mirrored into a metalness mask: ink is not metal.
  const [mask, mx] = make();
  mx.fillStyle = '#fff'; mx.fillRect(-R, -R, 2 * R, 2 * R);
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
    const word = { automatic: 'AUTOMATIC', manual: 'HAND WOUND', quartz: 'QUARTZ' }[c.type] ?? '';
    if (!occupiedPrint && word && d.quality !== 'standard' && !/cloisonne|champleve/.test(d.dialFinish === 'enamel' ? d.dialArt : '')) {
      const y = (shaped ? b : a) * 0.39;
      print(y, word, Math.max(0.95, a * 0.068));
      if (d.waterResistance >= 100) print(y + a * 0.11, `${d.waterResistance} m`, Math.max(0.95, a * 0.072), 0.08, 400);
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

const RING_TONES = { silver: '#dcd7c8', gilt: '#d4ad5c', black: '#0b0b0d', white: '#f1e8d2', blue: '#10286a', green: '#0b4a31', red: '#6d1020', burgundy: '#5a0f22' };
const INK_TONES = { silver: '#e4e6ea', gilt: '#f0c468', black: '#121215', white: '#f4f1e8', blue: '#2547b0' };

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
  const { d, c, a, b, shaped, edge, root, kit, mats, subs, date, oh, ring, dark } = o;
  const gemIndices = d.gemSetting === 'indices' && d.gem !== 'none';
  if (d.markers === 'none' && !gemIndices) return;
  const occupied = new Set(subs.map((s) => s.pos));
  if (date) occupied.add(c.datePos);
  if (oh) occupied.add(9);
  const lumeMat = d.lume !== 'none' ? kit.physical({ color: d.lume === 'c3' ? '#e2eec2' : '#d8f1f4', roughness: 0.6, emissive: d.lume === 'c3' ? '#161d06' : '#081e22' }) : null;
  const paint = lumeMat ?? kit.physical({ color: '#f2efe6', roughness: 0.4, clearcoat: 1 });
  const lightGround = ring ? ring.light : !dark;
  const tone = d.markerColor === 'auto' ? null : d.markerColor;
  const painted = (hex) => kit.physical({ color: hex, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.05 });
  const metalMat = tone === 'silver' ? kit.metal('#e4e7ee', 'polished')
    : tone === 'gilt' ? kit.metal('#f0c668', 'polished')
      : tone ? painted(INK_TONES[tone])
        : lightGround ? (d.handColor === 'gold' ? kit.metal('#e0ad4c', 'polished') : d.handColor === 'blued' && !ring ? mats.base : painted('#141418'))
          : d.handColor === 'gold' || GOLD.test(d.caseMaterial) ? kit.metal('#f0c668', 'polished') : kit.metal('#e4e7ee', 'polished');
  const reach = Math.min(a, b);
  const z = ring ? o.z : 0.02;
  const group = (px, py, turn) => { const g = new THREE.Group(); g.position.set(px, py, z); g.rotation.z = -rad(turn); root.add(g); return g; };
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
  const gem = gemIndices ? gemMaterial(d, kit) : null;
  for (let h = 0; h < 12; h++) {
    if (occupied.has(h || 12)) continue;
    const deg = h * 30;
    if (ring?.arc && h >= 4 && h <= 8) continue;
    const corner = shaped ? Math.min((a - 0.2) / Math.abs(Math.sin(rad(deg)) || 1e-9), (b - 0.9) / Math.abs(Math.cos(rad(deg)) || 1e-9), a * 1.45) : edge(deg);
    if (gemIndices) {
      const size = Math.max(0.5, d.gemSize / 2);
      const [px, py] = clock(corner - (ring ? ring.width * 0.6 : 2.2), deg);
      mesh(root, lathe([[size * 1.35, 0], [size * 1.25, 0.35], [size * 1.02, 0.42], [size * 0.95, 0.25]], 40), kit.metal(GOLD.test(d.caseMaterial) ? kit.color : '#e4e7ee', 'polished'), { position: [px, py, z] });
      const s = mesh(root, brilliant().clone(), gem, { position: [px, py, z + 0.34] }); s.scale.setScalar(size);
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
      const size = ring ? ringSpace * (isRoman ? 0.78 : hebrew ? 0.72 : 0.74) : Math.min(reach * (isRoman ? 0.17 : d.markers === 'arabic-raised' ? 0.22 : hebrew ? 0.17 : 0.175), a * 0.22);
      const at = ring ? corner - Math.min(1.15, ring.width * 0.28) - ringSpace * 0.5 - 0.1 : corner - 1.7 - size * 0.55;
      const [px, py] = clock(at, deg);
      if (isRoman) romanNumeral(group(px, py, deg > 90 && deg < 270 ? deg - 180 : deg), roman[h], size, metalMat);
      else {
        // letters and figures stand upright, never turned with the hour
        const font = hebrew ? HEBREW_SERIF : d.markers === 'breguet' ? 'breguet' : SERIF;
        const m = numeral(group(px, py, 0), hebrew ? HEBREW[h] : String(h || 12), size, metalMat, font);
        if (d.markers === 'arabic-raised') m.scale.z = 2.2;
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
        if (lumeMat) mesh(g, new THREE.BoxGeometry(w * 0.6, len * 0.42, 0.14), lumeMat, { position: [off, -len * 0.08, Math.min(0.55, w * 1.1) + 0.02] });
      }
      if (lumeMat) { const [u, v] = clock(edge(deg) - 0.75, deg); mesh(root, new THREE.SphereGeometry(0.2, 12, 8), lumeMat, { position: [u, v, z] }); }
    }
  }
}

/* ───────────────────────── hands ───────────────────────── */

function handMaterial(d, kit) {
  const tone = { silver: '#e4e7ee', gold: '#f0c672', black: '#1b1c22', blued: '#1f49c8', white: '#f4f2ea' }[d.handColor];
  const base = d.handColor === 'white' ? kit.physical({ color: tone, metalness: 0.1, roughness: 0.3, clearcoat: 1 })
    : d.handColor === 'black' ? kit.physical({ color: tone, metalness: 0.85, roughness: 0.18, clearcoat: 1 })
      : d.handColor === 'blued' ? kit.physical({ color: tone, metalness: 1, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.05 })
        : kit.metal(tone, 'polished', { roughness: 0.1 });
  const applied = d.handColor === 'gold' ? kit.metal('#f0c672', 'polished', { roughness: 0.08 })
    : GOLD.test(d.caseMaterial) && d.coating === 'none' ? kit.metal(kit.color, 'polished')
      : kit.metal('#e4e7ee', 'polished', { roughness: 0.08 });
  return { base, applied };
}

/** A hand pointing at 12, pivot at the origin: two polished facets meeting on a ridge. */
function makeHand({ kit, mats, style, length: L, width: w, hour, lume, tail }) {
  const g = new THREE.Group(); g.userData.moving = true;
  const lumeMat = lume && lume !== 'none' ? kit.physical({ color: lume === 'c3' ? '#e3efc4' : '#d9f2f4', roughness: 0.55, emissive: lume === 'c3' ? '#1b2208' : '#0a2225' }) : null;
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
  else if (style === 'mercedes') st = [[-3, w * 0.55], [0, w * 0.55], [L * (hour ? 0.5 : 0.76), w * (hour ? 0.48 : 0.8)], [L * (hour ? 0.8 : 0.86), w * (hour ? 0.45 : 0.62)], [L * (hour ? 0.84 : 0.9), w * 0.6], [L, 0.03]];
  else if (style === 'needle') st = [[-tail, w * 1.1], [-tail * 0.5, w * 0.55], [0, w * 0.75], [L, 0.03]];
  else if (style === 'seconds') st = [[-tail, w * 2.1], [-tail * 0.62, w * 1.9], [-tail * 0.55, w * 0.9], [0, w], [L * 0.96, w * 0.45], [L, 0.02]];
  else if (style === 'gmt') st = [[-2.2, w * 0.8], [L * 0.8, w * 0.6], [L * 0.8, w * 3.6], [L, 0.03]];
  else st = [[-3, w * 0.68], [0, w * 0.64], [L - 0.5, w * 0.45], [L, w * 0.2]];
  const thin = style === 'needle' || style === 'seconds';
  const h = thin ? 0.11 : style === 'baton' ? 0.2 : Math.min(0.34, w * 0.34);
  const tris = [], sides = [];
  for (let i = 0; i < st.length - 1; i++) {
    const [y0, w0] = st[i], [y1, w1] = st[i + 1];
    for (const s of [-1, 1]) {
      const l0 = [s * w0, y0, 0.1], l1 = [s * w1, y1, 0.1], c0 = [0, y0, 0.1 + h], c1 = [0, y1, 0.1 + h];
      tris.push([l0, l1, c1], [l0, c1, c0]);
      sides.push([l0, [s * w0, y0, -0.06], [s * w1, y1, -0.06]], [l0, [s * w1, y1, -0.06], l1]);
    }
  }
  const [y0, w0] = st[0];
  tris.push([[-w0, y0, 0.1], [0, y0, 0.1 + h], [w0, y0, 0.1]]);
  mesh(g, facets([...tris, ...sides]), mats.base);
  if (style === 'mercedes' && hour) {
    const cy = L * 0.66, rr = w * 1.75;
    ring(cy, rr, 0.26);
    if (lumeMat) mesh(g, new THREE.CircleGeometry(rr, 48), lumeMat, { position: [0, cy, 0.16] });
    for (const t of [0, 120, 240]) mesh(g, slab(capsule(0, cy, clock(rr, t)[0], cy + clock(rr, t)[1], 0.28), 0.3, 0.08), mats.base, { position: [0, 0, 0.14] });
  }
  if (style === 'seconds') mesh(g, lathe([[w * 3.6, -0.05], [w * 3.4, 0.2], [w * 1.6, 0.26], [0.01, 0.27]], 32), mats.base, { position: [0, -tail * 0.82, 0] });
  if (lumeMat && ['baton', 'sword', 'mercedes'].includes(style)) {
    const from = L * 0.26, to = L * (style === 'sword' ? 0.76 : style === 'mercedes' && hour ? 0.46 : 0.78);
    const widthAt = (y) => { for (let i = 1; i < st.length; i++) if (y <= st[i][0]) return lerp(st[i - 1][1], st[i][1], (y - st[i - 1][0]) / (st[i][0] - st[i - 1][0])); return 0; };
    mesh(g, slab(shapeFrom([[-widthAt(from) * 0.6, from], [widthAt(from) * 0.6, from], [widthAt(to) * 0.6, to], [-widthAt(to) * 0.6, to]]), 0.16, 0.05), lumeMat, { position: [0, 0, 0.1 + h - 0.04] });
  }
  return g;
}

/* ───────────────────────── bezel, stones ───────────────────────── */

function gemMaterial(d, kit) {
  const diamond = d.gem.includes('diamond');
  const color = d.gem === 'sapphire' ? '#2b62e8' : d.gem === 'ruby' ? '#e0173f' : '#ffffff';
  return kit.physical({ color, metalness: 1, roughness: 0.0, flatShading: true, envMapIntensity: diamond ? 1.9 : 2.2, iridescence: diamond ? 0.35 : 0, emissive: diamond ? new Color('#20242a') : new Color(color).multiplyScalar(0.12) });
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
  const carve = (m) => (engraved ? engrave(bag, m, engraved, 8) : m);
  const lp = (profile, mat, planar = true) => mesh(root, loft(shape, bA, bB, profile, { planar, corner }), mat);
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
    lp([[s + 0.22, zCase + height * 0.88], [s * 2, zCase + height * 0.9]], carve(kit.polished));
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
    const paint = d.bezelColor === 'metal' ? null : { black: '#0b0c0f', blue: '#0d2766', green: '#0c3f2b' }[d.bezelColor];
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
      ? kit.physical({ map, metalness: 0.15, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 0.9 })
      : kit.metal(kit.color, 'brushed-round', { map });
    const insert = loft('round', r1, r1, [[0, zBezel - 0.02], [iw * 0.5, zBezel + 0.07], [iw, zBezel - 0.06]]);
    planarUV(insert, bA);
    mesh(root, insert, mat);
    lp([[bA - r0, zBezel - 0.06], [bA - r0 + 0.12, zBezel + 0.02], [inner + 0.14, zBezel - 0.3]], kit.polished);
    if (d.bezel === 'dive' && d.lume !== 'none') {
      mesh(root, new THREE.TorusGeometry(0.55, 0.14, 12, 32), kit.metal('#e4e7ee', 'polished'), { position: [0, im + iw * 0.12, zBezel + 0.08] });
      mesh(root, new THREE.SphereGeometry(0.52, 24, 10, 0, TAU, 0, Math.PI / 2).rotateX(Math.PI / 2).scale(1, 1, 0.6), kit.physical({ color: d.lume === 'c3' ? '#e2eec2' : '#d8f1f4', roughness: 0.15, clearcoat: 1 }), { position: [0, im + iw * 0.12, zBezel + 0.05] });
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
    const stones = new THREE.InstancedMesh(baguettes ? baguette() : brilliant(), gemMaterial(d, kit), n);
    const prongs = baguettes ? null : new THREE.InstancedMesh(new THREE.SphereGeometry(1, 16, 10), kit.metal(GOLD.test(d.caseMaterial) ? kit.color : '#e4e7ee', 'polished'), n * 2);
    const o = new THREE.Object3D(), rr = noise(61);
    for (let i = 0; i < n; i++) {
      const p = track.at((i + 0.5) / n), t = track.tangent((i + 0.5) / n);
      o.position.set(p.x, p.y, zBezel - 0.08);
      if (baguettes) { o.rotation.set(0, 0, Math.atan2(t.y, t.x)); o.scale.set(track.total / n - 0.09, W - 0.75, 1); }
      else { o.scale.setScalar(r); o.rotation.set((rr() - 0.5) * 0.12, (rr() - 0.5) * 0.12, rr() * TAU); }
      o.updateMatrix();
      stones.setMatrixAt(i, o.matrix);
      if (!prongs) continue;
      const q = track.at((i + 1) / n), u = track.tangent((i + 1) / n);
      [1, -1].forEach((s, j) => {
        o.position.set(q.x - u.y * s * r * 0.72, q.y + u.x * s * r * 0.72, zBezel + r * 0.14); o.scale.setScalar(r * 0.27); o.rotation.set(0, 0, 0); o.updateMatrix();
        prongs.setMatrixAt(i * 2 + j, o.matrix);
      });
    }
    for (const m of [stones, prongs]) if (m) { m.castShadow = true; root.add(m); }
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

function buildCrown({ d, g, kit, bag, r, engraved }) {
  const carve = (m) => (engraved ? engrave(bag, m, engraved, 5) : m);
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
    mesh(g, new THREE.SphereGeometry(r * 0.56, 48, 24, 0, TAU, 0, Math.PI / 2).rotateX(Math.PI / 2).scale(1, 1, 0.95), kit.physical({ color: d.gem === 'ruby' ? '#a80c32' : '#0a1c7a', roughness: 0.02, metalness: 0.25, clearcoat: 1 }), { position: [0, 0, gap + len + 0.1] });
    return gap + len + r * 0.6;
  }
  mesh(g, lathe([[r * 0.72, gap + len - 0.12], [r * 0.62, gap + len - 0.24], [r * 0.55, gap + len], [r * 0.3, gap + len + 0.18], [0.01, gap + len + 0.24]], 64), carve(kit.top));
  return gap + len + 0.24;
}

/* ───────────────────────── the watch ───────────────────────── */

function buildWatch(design, { texSize = 2048, motion = true } = {}) {
  const raw = design && typeof design === 'object' ? design : {};
  const d = normalize(raw), x = derive(d), c = x.caliber;
  // Values the catalogue may not list yet are still honoured.
  const skeleton = [raw.dialFinish, d.dialFinish, raw.dialStyle].includes('skeleton') || raw.skeleton === true;
  if (skeleton) d.dialFinish = 'skeleton';
  if (typeof raw.chapterColor === 'string' && (RING_TONES[raw.chapterColor] || /^#[0-9a-f]{6}$/i.test(raw.chapterColor))) d.chapterColor = raw.chapterColor;
  const bag = [], root = new THREE.Group(), tickers = [], uniforms = { sun: { value: 0.9 } };
  const kit = materialKit(d, bag);
  kit.caseKey = d.coating === 'pvd-gold' ? 'gold-yellow' : d.caseMaterial;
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
  const carved = (m) => (carveOn.case ? engrave(bag, m, engraved, 9) : m);
  const crownAt = Number(d.crownPosition) || 3;

  // bezel footprint
  const bA = Math.min(a + x.bezelWidth, A - 0.45), bB = shaped ? Math.min(b + x.bezelWidth, B - 0.45) : bA;
  const rimIn = Math.max(0.35, A - bA);

  /* case middle: polished chamfers, flank and top are separate surfaces so their edges stay crisp */
  const zLow = zMove + 0.15;
  const band = (profile, mat, opts) => mesh(root, loft(shape, A, B, profile, opts), mat);
  const flankTop = zCase - 0.62;
  band([[2.1, zLow - 1.0], [0.75, zLow - 0.35]], kit.top);
  band([[0.75, zLow - 0.35], [0.22, zLow + 0.3], [0.04, zLow + 0.9]], kit.bevel, { planar: false });
  band([[0.04, zLow + 0.9], [-0.03, lerp(zLow, zCase, 0.45)], [0, flankTop]], carved(kit.side), { planar: false });
  band([[0, flankTop], [0.55, zCase - 0.04]], kit.bevel, { planar: false });
  const roundInSquare = !shaped && shape !== 'round';
  band([[0.55, zCase - 0.04], [0.62, zCase], [roundInSquare ? 0.66 : Math.max(0.7, rimIn + 0.05), zCase + 0.02]], carved(kit.top));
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
  const tipOut = lw + clamp(A * 0.13, 2.0, 2.9);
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
  const topExtra = crownAt === 12 ? Math.max(0, B + (d.crownStyle === 'onion' ? onionLength : 5.2) - lug + 1.2) : 0;
  const wire = d.lugStyle === 'wire' || crownAt === 12;
  const bars = [];
  // on a shaped watch the bezel fills the case, so the lugs begin where it ends
  const yStart = shaped ? bB - 0.6 : shape === 'round' ? A * 0.5 : B * 0.55;
  const lugTop = (t) => lerp(zCase - 0.28, zTipTop, Math.max(0, (t - 0.18) / 0.82) ** 1.9);
  const lugH = (t) => lerp(Math.min(4.6, (zCase - zLow) * 0.8), 2.0, smooth(t));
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
      const ch = Math.min(teardrop ? 1.2 : 0.75, (xo - xi) * 0.34, h * 0.3), ci = 0.18;
      // cross section, clockwise from the inner top corner
      const sec = [[xi, zt - ci], [xi + ci, zt], [xo - ch, zt], [xo, zt - ch], [xo, zt - h + 0.35], [xo - 0.35, zt - h], [xi + ci, zt - h], [xi, zt - h + ci]];
      st.push(sec.map(([px, pz]) => [px * side, y * up, pz]));
    }
    return st;
  };
  const faceMats = [kit.bevel, carved(kit.top), kit.bevel, carved(kit.side), kit.bevel, kit.top, kit.dark, kit.side];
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
        mesh(root, new THREE.TubeGeometry(curve, 48, 1.55, 24), carved(kit.polished));
        const cap = new THREE.Group(); cap.position.set(side * xs, up * barY, zBar); cap.rotation.y = side * Math.PI / 2; root.add(cap);
        mesh(cap, lathe([[1.2, -1.4], [1.7, -1.3], [1.85, -0.9], [1.85, 0.9], [1.6, 1.1]], 64), kit.polished);
        mesh(cap, lathe([[1.6, 1.1], [1.75, 1.35], [1.7, 1.7], [1.05, 1.95], [1.0, 2.15], [0.6, 2.4], [0.01, 2.46]], 64), kit.polished);
        mesh(cap, new THREE.TorusGeometry(1.86, 0.13, 10, 48), kit.bevel, { position: [0, 0, -0.55] });
        mesh(cap, new THREE.TorusGeometry(1.86, 0.13, 10, 48), kit.bevel, { position: [0, 0, 0.55] });
      }
      const rod = mesh(root, new THREE.CylinderGeometry(0.95, 0.95, xs * 2, 32), kit.polished, { position: [0, up * barY, zBar] });
      rod.rotation.z = Math.PI / 2;
      // a hinged yoke ties the bar back to the case
      const from = up === 1 && crownAt === 12 ? null : B - 1.2;
      if (from && barY - from > 1.4) {
        const w = lw * 0.62, yoke = shapeFrom([[-w, up * from], [w, up * from], [w * 0.92, up * (barY - 0.4)], [-w * 0.92, up * (barY - 0.4)]]);
        mesh(root, slab(yoke, 2.4, 0.6, 24, 3), carved(kit.polished), { position: [0, 0, zBar - 0.4] });
      }
      if (up === 1 && crownAt === 12) {
        // collar round the crown's neck
        mesh(root, lathe([[2.5, 0], [2.9, 0.25], [2.9, 0.8], [2.3, 1.15], [1.6, 1.25]], 64), carved(kit.polished), { position: [0, B - 0.55, lerp(zMove, 0, 0.55)] }).rotation.x = -Math.PI / 2;
      }
      bars.push({ y: barY, z: zBar });
      continue;
    }
    for (const side of [1, -1]) {
      const st = lugStations(side, up, end);
      for (let f = 0; f < 8; f++) {
        const pos = [], uv = [], idx = [];
        st.forEach((sec, i) => {
          for (const p of [sec[f], sec[(f + 1) % 8]]) { pos.push(...p); uv.push(f === 3 ? p[1] * 0.1 : p[0] * 0.1, f === 3 ? p[2] * 0.1 : p[1] * 0.1); }
          if (i) { const k = i * 2; idx.push(k - 2, k - 1, k + 1, k - 2, k + 1, k); }
        });
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        g.setIndex(idx); g.computeVertexNormals();
        mesh(root, g, faceMats[f]);
      }
      const last = st.at(-1);
      mesh(root, facets([1, 2, 3, 4, 5, 6].map((i) => [last[0], last[i], last[i + 1]])), kit.side);
    }
  }

  /* bezel */
  buildBezel({ d, x, root, kit, bag, shape: dialShape, shaped, a, b, bA, bB, zCase, zBezel, texSize, engraved: carveOn.bezel ? engraved : null });

  /* crown, guards and pushers */
  const crownR = (d.crown === 'screw-down' ? clamp(A * 0.3, 5.4, 6.8) : clamp(A * 0.26, 4.4, 5.8)) / 2;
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
  const crownDeg = crownAt === 12 ? 0 : crownAt === 4 ? 120 : 90;
  buildCrown({ d, g: along(crownDeg, flankR(crownDeg) - 0.3), kit, bag, r: crownR, engraved: carveOn.case ? engraved : null });
  if (d.bezel === 'dive' && shape === 'round' && crownAt !== 12) {
    const guards = new THREE.Group(); guards.rotation.z = -rad(crownDeg - 90); root.add(guards);
    for (const s of [1, -1]) {
      const sh = new THREE.Shape(), y0 = crownR + 0.55;
      sh.moveTo(A - 1.6, y0 * s); sh.lineTo(A + 2.0, y0 * s); sh.quadraticCurveTo(A + 2.1, (y0 + 1.1) * s, A + 1.2, (y0 + 1.6) * s); sh.quadraticCurveTo(A - 0.3, (y0 + 3.4) * s, A * Math.cos(0.62) - 0.3, A * Math.sin(0.62) * s); sh.lineTo(A - 2.2, y0 * s); sh.closePath();
      const h = Math.min(4.2, (zCase - zLow) * 0.65);
      mesh(guards, slab(sh, h, 0.6), [kit.top, kit.bevel], { position: [0, 0, zCrown - h / 2] });
    }
  }
  if (c.complications.includes('chrono')) for (const deg of [60, 120]) {
    const g = along(deg, flankR(deg) - 0.4);
    mesh(g, lathe([[1.25, 0], [1.25, 1.3], [1.05, 1.45], [0.7, 1.5]], 48), kit.side);
    mesh(g, lathe([[0.72, 1.3], [0.72, 2.4]], 32), kit.polished);
    mesh(g, lathe([[1.35, 2.35], [1.75, 2.55], [1.75, 3.9], [1.45, 4.3], [0.01, 4.38]], 64), kit.polished);
  }

  /* caseback */
  const br = Math.min(A, B) - 1.7, zb = zLow - 1.0;
  const window_ = d.caseback === 'display' ? Math.min(br - 2.4, c.movementD / 2 - 0.6) : 0;
  const mR = c.movementD / 2;
  const mech = c.type !== 'quartz';
  band([[2.05, zb], [2.7, zBack + 0.35], [3.1, zBack]], kit.side, { planar: false });
  if (window_) {
    const flat = shapeFrom(outline(shape, A - 3.1, B - 3.1));
    flat.holes.push(circlePath(0, 0, window_ + 0.5));
    mesh(root, new THREE.ShapeGeometry(flat, 64), kit.top, { position: [0, 0, zBack] });
    mesh(root, lathe([[window_ + 0.5, zBack], [window_ + 0.15, zBack - 0.12], [window_, zBack + 0.2], [window_, zBack + 0.8]], 128), kit.polished);
    if (mech && !skeleton) {
      const back = backMovement(kit, bag, { R: Math.min(mR, br - 1), depth: Math.min(2.2, c.height * 0.5), gilt, auto: c.type === 'automatic', vph: c.vph, engraved: carveOn.movement ? engraved : null });
      back.rotation.y = Math.PI;
      back.position.z = zBack + 1.75;
      back.userData.moving = true;
      root.add(back); if (motion) tickers.push(back.userData.tick);
    } else if (!mech) {
      mesh(root, new THREE.CircleGeometry(mR, 64).rotateY(Math.PI), kit.metal('#b9bcc4', 'brushed'), { position: [0, 0, zBack + 1.2] });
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
    [...`${x.material.name.toUpperCase()}  •  WATER RESISTANT ${d.waterResistance} M  •  ${c.name.toUpperCase()}  •  `].forEach((ch, i, all) => { g2.save(); g2.rotate((TAU * (i + 0.5)) / all.length); g2.fillText(ch, 0, -rr * 0.85); g2.restore(); });
    if (d.engraving) {
      g2.font = `italic 600 ${rr * 0.22}px ${SERIF}`;
      g2.fillText(d.engraving, 0, 0, rr * 1.25);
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

  /* dial */
  const handMat = handMaterial(d, kit);
  const ink = lumaOf(dialBaseColor(d)) <= 0.55 ? '#efece2' : '#17171c';
  const dark = ink === '#efece2';
  const edge = (deg) => (shaped ? Math.min(a / Math.abs(Math.sin(rad(deg)) || 1e-9), b / Math.abs(Math.cos(rad(deg)) || 1e-9)) : a);
  const inner = Math.min(mR, a) * 0.56;
  const subs = skeleton ? [] : c.subdials.map((pos) => {
    const [px, py] = clock(shaped && pos === 6 ? b * 0.5 : inner, pos * 30);
    return { pos, x: px, y: py, r: Math.min(a * 0.27, inner * 0.62) };
  });
  const oh = openHeart ? { x: -Math.min(inner, a * 0.45), y: 0, r: a * 0.29 } : null;
  const date = c.datePos && d.dateWindow && !skeleton ? { x: Math.min(mR - 3.2, a - 3.2), y: 0, w: 3.3, h: 2.6 } : null;
  const ownRing = !skeleton && d.dialLayout === 'layered';
  const R = Math.max(a, b);
  let ring = null;

  if (!skeleton) {
    const info = { d, a, b, ink, c, shaped, edge, occupiedPrint: c.subdials.includes(6), skeleton, ownRing };
    const dialOutline = shapeFrom(outline(dialShape, a + 0.1, b + 0.1, a * 0.13));
    for (const s of subs) dialOutline.holes.push(circlePath(s.x, s.y, s.r));
    if (oh) dialOutline.holes.push(circlePath(oh.x, oh.y, oh.r));
    if (date) { const h = new THREE.Path(); h.moveTo(date.x - date.w / 2, -date.h / 2); h.lineTo(date.x - date.w / 2, date.h / 2); h.lineTo(date.x + date.w / 2, date.h / 2); h.lineTo(date.x + date.w / 2, -date.h / 2); h.closePath(); dialOutline.holes.push(h); }
    const tx = dialTextures(info, bag, texSize);
    const finish = {
      matte: { metalness: 0.05, roughness: 0.68, envMapIntensity: 0.8 },
      sunburst: { metalness: 0.72, roughness: 0.34, envMapIntensity: 1.15 },
      guilloche: { metalness: 0.6, roughness: 0.3 },
      enamel: { metalness: 0, roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 0.85 },
      meteorite: { metalness: 0.9, roughness: 0.4, envMapIntensity: 1.1 },
      mop: { metalness: 0.25, roughness: 0.16, clearcoat: 1, iridescence: 1, iridescenceIOR: 1.6, iridescenceThicknessMinimum: 180, iridescenceThicknessMaximum: 520 },
      lacquer: { metalness: 0, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 0.9 },
      stone: { metalness: 0.05, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 0.8 },
      marquetry: { metalness: d.dialArt === 'straw' ? 0.35 : 0.05, roughness: 0.36, clearcoat: 0.5 },
    }[d.dialFinish] ?? { metalness: 0.3, roughness: 0.35 };
    const dialMat = kit.physical({ map: tx.map, side: THREE.FrontSide, ...finish });
    if (finish.metalness > 0.3) dialMat.metalnessMap = tx.mask;
    if (tx.normal) dialMat.normalMap = tx.normal;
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
    ring = { width, arc, z, ...chapterRing({ root, kit, bag, shape: dialShape, a, b, width, tone, z, thickness: arc ? 1.0 : skeleton ? 0.45 : 0.42, arc, texSize: Math.min(2048, texSize) }) };
  }

  /* subdials */
  const subHands = [];
  for (const s of subs) {
    const size = 512, cv = canvas(size), g2 = cv.getContext('2d'), k = size / (2 * s.r);
    g2.setTransform(k, 0, 0, k, size / 2, size / 2);
    g2.fillStyle = mixHex(dialBaseColor(d), dark ? '#ffffff' : '#000000', 0.06); g2.fillRect(-s.r, -s.r, 2 * s.r, 2 * s.r);
    for (let q = 0.12; q < s.r * 0.72; q += 0.14) { g2.strokeStyle = Math.round(q / 0.14) % 2 ? 'rgba(255,255,255,.13)' : 'rgba(0,0,0,.2)'; g2.lineWidth = 0.07; g2.beginPath(); g2.arc(0, 0, q, 0, TAU); g2.stroke(); }
    g2.strokeStyle = ink; g2.fillStyle = ink; g2.textAlign = 'center'; g2.textBaseline = 'middle';
    for (let i = 0; i < 60; i += s.r > 3 ? 1 : 5) { const [p, q] = clock(s.r - 0.45, i * 6), [u, v] = clock(s.r - (i % 5 ? 0.75 : 1.05), i * 6); g2.lineWidth = i % 5 ? 0.05 : 0.11; g2.beginPath(); g2.moveTo(p, -q); g2.lineTo(u, -v); g2.stroke(); }
    if (s.r > 2.5) {
      const marks = c.complications.includes('chrono') && s.pos === 3 ? [30, 10, 20] : c.complications.includes('chrono') ? [60, 20, 40] : [60, 15, 30, 45];
      g2.font = `500 ${s.r * 0.22}px ${SANS}`;
      marks.forEach((v, i) => { const [p, q] = clock(s.r - 1.7, (i * 360) / marks.length); g2.fillText(String(v), p, -q); });
    }
    const disc = kit.physical({ map: texture(bag, cv, { srgb: true, wrap: false }), metalness: d.dialFinish === 'matte' || d.dialFinish === 'enamel' ? 0 : 0.45, roughness: 0.4 });
    mesh(root, planarUV(new THREE.CircleGeometry(s.r, 96), s.r), disc, { position: [s.x, s.y, -0.3] });
    recessWall(s.x, s.y, s.r + 0.02, 0.3);
    torus(s.x, s.y, 0.02, s.r + 0.06, 0.09, handMat.applied);
    const h = makeHand({ kit, mats: handMat, style: 'needle', length: s.r * 0.82, width: 0.24, tail: s.r * 0.28 });
    h.position.set(s.x, s.y, 0.12); root.add(h);
    const running = !(c.complications.includes('chrono') && s.pos === 3);
    h.rotation.z = -rad(running ? 60 + s.pos * 10 : 0);
    if (running) subHands.push(h);
    mesh(root, lathe([[0.55, 0], [0.5, 0.28], [0.01, 0.34]], 32), handMat.applied, { position: [s.x, s.y, 0.1] });
  }

  /* date window */
  if (date) {
    const cv = canvas(256, 200), g2 = cv.getContext('2d');
    g2.fillStyle = '#f6f3ea'; g2.fillRect(0, 0, 256, 200);
    g2.fillStyle = '#121317'; g2.font = `600 150px ${SANS}`; g2.textAlign = 'center'; g2.textBaseline = 'middle'; g2.fillText('24', 128, 108);
    mesh(root, new THREE.PlaneGeometry(date.w, date.h), kit.physical({ map: texture(bag, cv, { srgb: true, wrap: false }), roughness: 0.55 }), { position: [date.x, 0, -0.34] });
    const rect = (w, h) => [[date.x - w, -h], [date.x + w, -h], [date.x + w, h], [date.x - w, h]];
    const frame = shapeFrom(rect(date.w / 2 + 0.34, date.h / 2 + 0.34));
    frame.holes.push(new THREE.Path(rect(date.w / 2 - 0.05, date.h / 2 - 0.05).reverse().map((p) => new Vector2(...p))));
    mesh(root, slab(frame, 0.34, 0.14), handMat.applied);
  }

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
      if (!ring) mesh(root, slab(plate, 0.6, 0.18), [engrave(bag, kit.top, engraved || 'geometric', 7), kit.polished], { position: [0, 0, -1.0] });
    }
  }

  /* indices */
  buildIndices({ d, c, a, b, shaped, edge, root, kit, mats: handMat, subs, date, oh, ring, dark, z: ring ? ring.z : 0.02 });
  if (d.gemSetting === 'pave' && d.gem !== 'none' && !skeleton) {
    const step = d.gemSize + 0.08, spots = [];
    for (let row = -Math.ceil(b / step) - 1; row <= b / step + 1; row++) for (let col = -Math.ceil(a / step) - 1; col <= a / step + 1; col++) {
      const px = col * step + (row % 2 ? step / 2 : 0), py = row * step * 0.87;
      if (shaped ? Math.abs(px) > a - step * 0.7 || Math.abs(py) > b - step * 0.7 : Math.hypot(px, py) > a - step * 0.7) continue;
      if (Math.hypot(px, py) < 1.8) continue;
      spots.push([px, py]);
    }
    const stones = new THREE.InstancedMesh(brilliant(), gemMaterial(d, kit), spots.length), o = new THREE.Object3D(), rr = noise(13);
    spots.forEach(([px, py], i) => { o.position.set(px, py, -0.05); o.scale.setScalar(d.gemSize / 2); o.rotation.set((rr() - 0.5) * 0.3, (rr() - 0.5) * 0.3, rr() * TAU); o.updateMatrix(); stones.setMatrixAt(i, o.matrix); });
    stones.receiveShadow = true; root.add(stones);
  }

  /* hands */
  const reach = Math.min(a, b);
  const hub = (z, r, mat) => mesh(root, lathe([[r, z - 0.35], [r, z - 0.05], [r * 0.82, z + 0.05], [0.01, z + 0.08]], 48), mat);
  const place = (h, deg, z) => { h.position.z = z; h.rotation.z = -rad(deg); root.add(h); return h; };
  const top = mm.hands - 0.3;
  const zHour = skeleton ? Math.max(0.75, top * 0.42) : top * 0.34, zMin = Math.max(zHour + 0.42, top * 0.62), zSec = zMin + 0.42;
  place(makeHand({ kit, mats: handMat, style: d.handStyle, length: reach * (ring && !ring.arc ? 0.56 : 0.57), width: Math.max(0.95, reach * 0.078), hour: true, lume: d.lume }), -55, zHour);
  hub(zHour + 0.25, 1.45, handMat.base);
  place(makeHand({ kit, mats: handMat, style: d.handStyle, length: reach * 0.86, width: Math.max(0.72, reach * 0.058), hour: false, lume: d.lume }), 60, zMin);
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
  const beats = c.type === 'quartz' ? 1 : (c.vph || 21600) / 3600;
  if (motion) {
    tickers.push((t) => {
      const stepped = Math.floor(t * beats) / beats;
      if (seconds) seconds.rotation.z = -rad(212 + stepped * 6);
      for (const h of subHands) h.rotation.z = -rad(120 + stepped * 6);
    });
  }

  /* crystal */
  {
    const ar = d.arCoating;
    const glass = kit.physical({
      color: '#000000', metalness: 0, roughness: 0.015, ior: d.crystal === 'sapphire' ? 1.76 : d.crystal === 'mineral' ? 1.52 : 1.49,
      specularColor: new Color(ar === 'both' ? '#9fb4ff' : ar === 'inside' ? '#e4ebff' : '#ffffff'),
      envMapIntensity: { none: 0.85, inside: 0.5, both: 0.28 }[ar], side: THREE.FrontSide,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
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
    // the ground edge of the glass catches a thin line of light
    const rimMat = kit.physical({ color: '#aab8c8', metalness: 1, roughness: 0.04, transparent: true, opacity: 0.5, depthWrite: false });
    mesh(root, loft(dialShape, ca, cb, [[0.0, z0], [0.0, z0 + 0.22], [0.16, z0 + 0.3]], { planar: false, corner: shaped ? a * 0.2 : undefined }), rimMat, { cast: false });
  }

  /* strap or bracelet */
  const strapPoints = buildStrap({ d, root, kit, bag, lw, B, lug, zStrap, bars });

  // what the camera has to hold: the head's extremes, crown and pushers included
  const head = [];
  for (let i = 0; i < 16; i++) {
    const p = caseOutline[Math.floor((i / 16) * caseOutline.length)];
    for (const z of [zBack, zCase + mm.bezel]) head.push(new Vector3(p.x, p.y, z));
  }
  for (const s of [1, -1]) for (const t of [1, -1]) head.push(new Vector3(s * (lw + 3), t * (lug + (t > 0 ? topExtra : 0)), zTipTop));
  if (crownAt !== 12) head.push(new Vector3(...clock(flankR(crownDeg) + 5.5, crownDeg), zCrown));

  mergeStill(root);

  return {
    root, uniforms, tickers,
    meta: { A, B, lug, zBack, head, strap: strapPoints },
    dispose() {
      root.traverse((o) => { if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); });
      for (const item of bag) item.dispose();
    },
  };
}

/* ───────────────────────── strap ───────────────────────── */

/** The strap's line on one side of the case: a wrist-shaped arc leaving from between the lugs. */
function wristPath(yStart, z0, length, sign, wrist) {
  const R = (wrist * 10) / TAU; // circumference in cm to radius in mm
  const n = 240, pts = [];
  let y = yStart, z = z0, th = -0.16, meets = length;
  const ds = length / n;
  for (let i = 0; i <= n; i++) {
    pts.push({ y: y * sign, z, th });
    // once turned right round, the band runs flat along the underside of the wrist
    const k = th <= -Math.PI ? 0 : lerp(1 / (R * 2.3), 1 / (R * 0.82), smooth(clamp((i * ds - 8) / 28, 0, 1)));
    y += Math.cos(th) * ds; z += Math.sin(th) * ds; th = Math.max(-Math.PI, th - k * ds);
    if (y <= 0.6 && th < -Math.PI / 2) meets = Math.min(meets, i * ds);
  }
  const at = (s) => {
    const f = clamp(s / ds, 0, n - 0.001), i = Math.floor(f), t = f - i, p = pts[i], q = pts[i + 1], back = Math.min(0, s);
    const th2 = lerp(p.th, q.th, t);
    // the tail passes outside the buckle half where the two overlap
    const under = path.tuck ? 3.2 * smooth(clamp((s - path.tuck) / 14, 0, 1)) : 0;
    return {
      p: new Vector3(0, lerp(p.y, q.y, t) + Math.cos(th2) * back * sign, lerp(p.z, q.z, t) + Math.sin(th2) * back - under),
      T: new Vector3(0, Math.cos(th2) * sign, Math.sin(th2)),
      N: new Vector3(0, -Math.sin(th2) * sign, Math.cos(th2)),
      X: new Vector3(sign, 0, 0),
    };
  };
  const path = { at, length, meets, tuck: 0 };
  return path;
}

/** A padded strap swept along the path. section(s) -> {w, t, pad}. */
function sweepStrap(path, from, to, section, { grow = 0, steps = 160, ridges = 0, vScale = 1 } = {}) {
  const M = 48, pos = [], uv = [], idx = [];
  for (let i = 0; i <= steps; i++) {
    const s = lerp(from, to, i / steps), f = path.at(s), { w, t, pad } = section(s);
    const hw = w / 2 + grow;
    for (let j = 0; j <= M; j++) {
      const top = j <= M / 2;
      const q = top ? j / (M / 2) : (j - M / 2) / (M / 2);
      const u = top ? 1 - 2 * q : 2 * q - 1;
      const uu = Math.sin((u * Math.PI) / 2); // denser toward the edges
      const roll = Math.sqrt(Math.max(0, 1 - Math.abs(uu) ** 8));
      let n = top ? (t / 2) * roll + pad * Math.max(0, 1 - (uu / 0.86) ** 2) : -(t / 2) * roll;
      if (top && ridges) n += ridges * Math.exp(-(((Math.abs(uu) - 0.42) / 0.1) ** 2));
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

function buildStrap({ d, root, kit, bag, lw, B, lug, zStrap, bars }) {
  const metalBand = d.strap === 'bracelet' || d.strap === 'milanese';
  const wire = bars.length === 2;
  const y0 = d.strap === 'bracelet' ? B - 1.6 : Math.min(B - 1.2, lug - 2.6);
  const circumference = d.wrist * 10 + 18;
  const sides = [
    { sign: 1, length: metalBand ? circumference / 2 : clamp(d.wrist * 4.2, 62, 80) },
    { sign: -1, length: metalBand ? circumference / 2 : clamp(d.wrist * 4.9, 76, 94) },
  ];
  sides.forEach((side, i) => {
    side.start = wire ? bars[i].y : y0;
    side.path = wristPath(side.start, wire ? bars[i].z : zStrap, circumference * 0.75, side.sign, d.wrist);
    // a metal band closes exactly; a leather tail may run a little past the buckle side
    side.length = metalBand ? side.path.meets : Math.min(side.length, side.path.meets + (side.sign < 0 ? 14 : 0));
    if (!metalBand && side.sign < 0) side.path.tuck = side.path.meets - 22;
  });
  // sample points the framing should keep in the picture: most of each half
  const sample = (shares) => sides.flatMap((side) => shares.flatMap((share) => [-lw, lw].map((x) => { const f = side.path.at(side.length * share); return new Vector3(x, f.p.y, f.p.z); })));
  const extent = { near: sample([0.2, 0.3]), loop: sample([0.36, 0.55, 0.75, 1]) };
  const width = (s, len) => (d.strap === 'nato' ? lw * 2 - 0.15 : lerp(lw * 2 - 0.15, lw * 2 * (d.strap === 'rubber' ? 0.88 : 0.82), smooth(clamp(s / (len * 0.8), 0, 1))));

  if (d.strap === 'bracelet') {
    const polishedLink = d.caseFinish === 'beadblast' ? kit.top : d.caseFinish === 'brushed' ? kit.bevel : kit.polished;
    const shared = new Map();
    const linkGeo = (w, l, t) => {
      const id = `${w.toFixed(2)}-${l.toFixed(2)}-${t.toFixed(2)}`;
      if (shared.has(id)) return shared.get(id);
      const s = new THREE.Shape(), r = Math.min(0.7, w * 0.2, l * 0.3), hw = w / 2, hl = l / 2;
      s.moveTo(-hw + r, -hl); s.lineTo(hw - r, -hl); s.quadraticCurveTo(hw, -hl, hw, -hl + r); s.lineTo(hw, hl - r); s.quadraticCurveTo(hw, hl, hw - r, hl); s.lineTo(-hw + r, hl); s.quadraticCurveTo(-hw, hl, -hw, hl - r); s.lineTo(-hw, -hl + r); s.quadraticCurveTo(-hw, -hl, -hw + r, -hl);
      const g = new THREE.ExtrudeGeometry(s, { depth: t - 1.24, bevelEnabled: true, bevelThickness: 0.62, bevelSize: 0.55, bevelOffset: -0.55, bevelSegments: 5, curveSegments: 8 });
      g.translate(0, 0, -(t - 1.24) / 2);
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.1, uv.getY(i) * 0.1);
      shared.set(id, g);
      return g;
    };
    const pitch = 3.9;
    for (const { path, length, start } of sides) {
      const add = (s, offsetX, w, l, t, lift, material) => {
        const { f, p } = onStrap(path, s, offsetX, lift);
        basis(mesh(root, linkGeo(w, l, t).clone(), material), f, p);
      };
      // solid end link that meets the case between the lugs
      const end = wire ? 3.6 : Math.max(4.4, lug - start + 0.2);
      for (let k = 0; k < 3; k++) add(end / 2, [-lw * 0.67, 0, lw * 0.67][k], k === 1 ? lw * 0.68 - 0.1 : lw * 0.66 - 0.06, end, 3.0, k === 1 ? 0.3 : 0.05, k === 1 ? polishedLink : kit.top);
      for (let s = end + pitch / 2 + 0.12; s < length - pitch * 0.4; s += pitch) {
        const w = width(s, length), t = lerp(2.9, 2.4, s / length);
        const centre = w * 0.38, outer = (w - centre) / 2;
        for (const sx of [-1, 1]) add(s, sx * (centre / 2 + outer / 2), outer - 0.1, pitch - 0.16, t, 0, kit.top);
        add(s + pitch * 0.42, 0, centre - 0.08, pitch - 0.22, t * 0.96, 0.32, polishedLink);
        add(s, 0, centre * 0.6, pitch * 0.9, t * 0.55, -0.2, kit.side);
      }
    }
    for (const g of shared.values()) g.dispose();
    // clasp where the two halves meet behind the wrist
    const { f, p } = onStrap(sides[1].path, sides[1].length - 1.5, 0, 0.6);
    basis(mesh(root, linkGeo(width(sides[1].length, sides[1].length) + 0.8, 19, 3.6).clone(), kit.top), f, p);
    return extent;
  }

  const color = new Color(d.strapColor);
  const kind = d.strap;
  const leather = ['calf', 'alligator', 'cordovan', 'lizard', 'ostrich', 'suede'].includes(kind);
  let mat, section, extra = {}, edgeMat = null;
  if (kind === 'milanese') {
    const n = texture(bag, cached('mesh-n', () => normalsFrom(meshHeight(), 5)), { repeat: [lw * 2 / 6, 1 / 6] });
    const ao = texture(bag, cached('mesh-c', () => { const c = canvas(256), g = c.getContext('2d'); g.drawImage(meshHeight(), 0, 0); g.globalCompositeOperation = 'screen'; g.fillStyle = '#4a4a4a'; g.fillRect(0, 0, 256, 256); return c; }), { repeat: [lw * 2 / 6, 1 / 6], srgb: true });
    mat = kit.physical({ color: kit.color, map: ao, metalness: 1, roughness: 0.26, normalMap: n, normalScale: new Vector2(1.1, 1.1) });
    section = (s) => ({ w: width(s, sides[0].length), t: 2.0, pad: 0 });
  } else if (kind === 'rubber') {
    mat = kit.physical({ color, roughness: 0.62, metalness: 0, normalMap: texture(bag, speckNormal(), { repeat: [2, 0.12] }), normalScale: new Vector2(0.35, 0.35), sheen: 0.4, sheenRoughness: 0.6, sheenColor: color.clone().offsetHSL(0, 0, 0.18) });
    section = (s) => ({ w: width(s, sides[0].length), t: lerp(4.0, 2.6, clamp(s / 45, 0, 1)), pad: lerp(0.7, 0.15, clamp(s / 40, 0, 1)) });
    extra = { ridges: 0.45 };
  } else if (kind === 'nato') {
    const n = texture(bag, cached('weave-n', () => normalsFrom(weaveHeight(), 2.5)), { repeat: [lw * 2 / 6, 1 / 6] });
    const stripes = canvas(256, 64), g = stripes.getContext('2d');
    g.fillStyle = d.strapColor; g.fillRect(0, 0, 256, 64);
    g.fillStyle = mixHex(d.strapColor, lumaOf(d.strapColor) > 0.45 ? '#000000' : '#ffffff', 0.22); g.fillRect(84, 0, 88, 64);
    g.fillStyle = mixHex(d.strapColor, '#000000', 0.45); for (const px of [76, 172]) g.fillRect(px, 0, 8, 64);
    g.globalAlpha = 0.45; g.drawImage(weaveHeight(), 0, 0, 256, 64);
    mat = kit.physical({ map: texture(bag, stripes, { srgb: true, repeat: [1, 0.2] }), color: '#e8e8e8', roughness: 0.75, normalMap: n, normalScale: new Vector2(0.9, 0.9), sheen: 0.5, sheenColor: color.clone().offsetHSL(0, 0, 0.2), sheenRoughness: 0.5 });
    section = () => ({ w: lw * 2 - 0.2, t: 1.35, pad: 0 });
  } else {
    const spec = {
      alligator: { height: () => cached('scales', scaleHeight), repeat: [1, 1 / (lw * 4.2)], depth: 3.2, roughness: 0.47, clearcoat: 0.22, floor: '#909090' },
      calf: { height: () => cached('pebble', () => pebbleHeight()), repeat: [lw / 5, 1 / 10], depth: 2.6, roughness: 0.52, clearcoat: 0.12, floor: '#8a8a8a' },
      cordovan: { height: () => cached('pebble', () => pebbleHeight()), repeat: [lw / 5, 1 / 10], depth: 0.6, roughness: 0.3, clearcoat: 0.8, floor: '#ddd' },
      lizard: { height: () => cached('lizard', () => pebbleHeight(26, 31)), repeat: [lw / 5, 1 / 10], depth: 4, roughness: 0.3, clearcoat: 0.55, floor: '#707070' },
      ostrich: { height: () => cached('ostrich', ostrichHeight), repeat: [lw / 8, 1 / 16], depth: 3.4, roughness: 0.46, clearcoat: 0.15, floor: '#909090' },
      suede: { height: speckCanvas, repeat: [lw / 3, 1 / 6], depth: 1.4, roughness: 0.95, clearcoat: 0, floor: '#999' },
    }[kind] ?? { height: () => cached('pebble', () => pebbleHeight()), repeat: [lw / 5, 1 / 10], depth: 2, roughness: 0.5, clearcoat: 0.1, floor: '#888' };
    const height = spec.height();
    const normal = texture(bag, cached(`${kind}-n`, () => normalsFrom(height, spec.depth)), { repeat: spec.repeat });
    // creases are darker than the crowns of the grain
    const tint = cached(`${kind}-c`, () => { const c = canvas(height.width, height.height), g = c.getContext('2d'); g.drawImage(height, 0, 0); g.globalCompositeOperation = 'screen'; g.fillStyle = spec.floor; g.fillRect(0, 0, c.width, c.height); return c; });
    mat = kit.physical({
      color, map: texture(bag, tint, { srgb: true, repeat: spec.repeat }), normalMap: normal, metalness: 0, envMapIntensity: 1.25,
      roughness: spec.roughness, clearcoat: spec.clearcoat, clearcoatRoughness: 0.24,
      ...(kind === 'suede' && { sheen: 1, sheenRoughness: 0.45, sheenColor: color.clone().offsetHSL(0, -0.05, 0.22) }),
    });
    section = (s) => ({ w: width(s, sides[0].length), t: lerp(3.2, 1.9, clamp(s / 40, 0, 1)), pad: lerp(1.25, 0.25, smooth(clamp(s / 40, 0, 1))) });
    edgeMat = kit.physical({ color: color.clone().multiplyScalar(0.45), roughness: 0.35, clearcoat: 0.6 });
  }

  const threadColor = d.stitching === 'contrast' ? (lumaOf(d.strapColor) > 0.45 ? '#2a1c12' : '#e9dcb6') : mixHex(d.strapColor, kind === 'nato' ? '#000000' : '#ffffff', kind === 'nato' ? 0.25 : 0.08);
  const thread = kit.physical({ color: threadColor, roughness: 0.65, envMapIntensity: 0.7 });
  const [twelve, six] = sides;
  for (const side of sides) {
    const { path, length, sign } = side;
    const tip = sign < 0 && kind !== 'milanese';
    const sec = (s) => {
      const q = section(s);
      if (tip && s > length - 11) { const t = (s - (length - 11)) / 11; q.w *= Math.max(0.06, Math.sqrt(Math.max(0, 1 - t ** 2.2))); }
      return q;
    };
    // the end rounds over where it folds round the spring bar
    const wrapped_ = (s) => { const q = sec(Math.max(0, s)); if (s < 0) { const k = Math.sqrt(Math.max(0.04, 1 - (s / -1.9) ** 2)); q.t *= k; q.pad *= k; } return q; };
    mesh(root, sweepStrap(path, leather ? -1.9 : 0, length, wrapped_, { ...extra, steps: 200 }), mat);
    if (edgeMat) {
      for (const s of [1, -1]) {
        const curve = [];
        for (let i = 0; i <= 120; i++) { const at = (length - (tip ? 1.5 : 0)) * (i / 120), q = sec(at); curve.push(onStrap(path, at, s * (q.w / 2) * 0.975, -0.05).p); }
        mesh(root, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(curve), 160, 0.46, 8), edgeMat);
      }
    }
    if ((leather || kind === 'nato') && d.stitching !== 'none') {
      const pitch = 2.3, end = length - (tip ? 8 : 2.5);
      const stitches = [];
      for (const sx of [-1, 1]) for (let s = 2.5; s < end; s += pitch) stitches.push([s, sx]);
      if (!tip) for (let k = -3; k <= 3; k++) stitches.push([end + 0.8, k / 3.6, true]);
      const inst = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.24, 1.15, 6, 10), thread, stitches.length);
      const o = new THREE.Object3D(), slant = new THREE.Quaternion();
      stitches.forEach(([s, sx, cross], i) => {
        const q = sec(s), hw = Math.max(0, q.w / 2 - 1.45);
        const uu = (sx * hw) / (q.w / 2);
        const n = (q.t / 2) * Math.sqrt(1 - Math.abs(uu) ** 8) + q.pad * Math.max(0, 1 - (uu / 0.86) ** 2) + 0.04;
        const { f, p } = onStrap(path, s, sx * hw, n);
        basis(o, f, p);
        slant.setFromAxisAngle(f.N, cross ? Math.PI / 2 : sign * 0.3 * Math.sign(sx));
        o.quaternion.premultiply(slant);
        o.updateMatrix();
        inst.setMatrixAt(i, o.matrix);
      });
      inst.castShadow = inst.receiveShadow = true;
      root.add(inst);
    }
  }

  // hardware: spring bars, buckle, keepers, holes
  if (!wire) for (const { path, start } of sides) {
    const f = path.at(Math.max(0, lug - 1.6 - start));
    mesh(root, new THREE.CylinderGeometry(0.75, 0.75, lw * 2 + 0.5, 20), kit.metal('#cfd2d8', 'satin'), { position: [0, f.p.y, f.p.z] }).rotation.z = Math.PI / 2;
  }
  const hardware = d.caseFinish === 'beadblast' ? kit.top : kit.polished;
  if (kind !== 'milanese') {
    for (let k = 0; k < 6; k++) {
      const s = six.length - 18 - k * 6, q = section(s);
      const { f, p } = onStrap(six.path, s, 0, q.t / 2 + q.pad + 0.04);
      basis(mesh(root, new THREE.CircleGeometry(0.85, 24).scale(1, 1.35, 1), kit.dark, { cast: false }), f, p);
      basis(mesh(root, new THREE.TorusGeometry(0.9, 0.16, 8, 24).scale(1, 1.35, 1), edgeMat ?? mat), f, p);
    }
    for (const s of kind === 'nato' ? [16, 30] : [twelve.length - 12, twelve.length - 22]) {
      mesh(root, sweepStrap(twelve.path, s, s + 4.2, section, { grow: 0.9, steps: 12 }), kind === 'nato' ? kit.metal(kit.color, 'satin') : mat);
    }
  }
  const s = twelve.length + 0.5, w = section(twelve.length).w / 2 + 1.7;
  const at = (x2, ds, n = 0) => onStrap(twelve.path, Math.min(twelve.length - 0.01, s), x2, n).p.addScaledVector(twelve.path.at(twelve.length).T, ds);
  const curve = new THREE.CatmullRomCurve3([at(-w, -1), at(-w, 4), at(-w * 0.8, 7.2), at(0, 7.8), at(w * 0.8, 7.2), at(w, 4), at(w, -1), at(0, -1.4)], true, 'catmullrom', 0.25);
  mesh(root, new THREE.TubeGeometry(curve, 160, 1.05, 16, true), hardware);
  mesh(root, new THREE.TubeGeometry(new THREE.CatmullRomCurve3([at(0, -1.2, 0.3), at(0, 3, 2.1), at(0, 8.2, 0.9)]), 32, 0.55, 10), hardware);
  return extent;
}

/* ───────────────────────── stage ───────────────────────── */

const VIEWS = {
  front: { yaw: 0, pitch: 0 },
  angle: { yaw: 0.6, pitch: -0.52, roll: 0.16 },
  side: { yaw: -Math.PI / 2, pitch: 0 },
  back: { yaw: Math.PI, pitch: 0 },
};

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

/** One renderer with its studio, lights and camera. */
function createStage(target, { shadow = true } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas: target, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(16, 1, 20, 1500);
  let env = studio(renderer);
  scene.environment = env.texture;
  const key = new THREE.DirectionalLight('#ffedd4', 1.5);
  key.position.set(-34, 42, 62);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -30, right: 30, top: 34, bottom: -34, near: 20, far: 180 });
  key.shadow.bias = -0.0005;
  key.shadow.normalBias = 0.14;
  key.shadow.radius = 3;
  const rim = new THREE.DirectionalLight('#ffd9a8', 0.55);
  rim.position.set(50, -10, 20);
  const holder = new THREE.Group(), pivot = new THREE.Group();
  holder.add(pivot);
  const fill = new THREE.DirectionalLight('#fff2e2', 0.8);
  fill.position.set(18, -30, 60);
  scene.add(key, rim, fill, holder);
  let watch = null, backdrop = null;
  const view = { yaw: 0, pitch: 0, roll: 0, zoom: 1 };
  const dropBackdrop = () => { if (!backdrop) return; scene.remove(backdrop); backdrop.material.map.dispose(); backdrop.material.dispose(); backdrop.geometry.dispose(); backdrop = null; };

  return {
    renderer, view,
    get watch() { return watch; },
    set(design, options) {
      const next = buildWatch(design, options);
      if (watch) { pivot.remove(watch.root); watch.dispose(); }
      watch = next;
      pivot.add(watch.root);
      watch.root.position.z = 2;
      dropBackdrop();
      if (shadow) { backdrop = backdropShadow(watch.meta); scene.add(backdrop); }
    },
    resize(w, h, ratio) {
      renderer.setPixelRatio(ratio);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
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
      const seen = [[head, 1.08], [side > 0.5 ? strap.loop : strap.near, side > 0.5 ? 1.14 : 1.02]].flatMap(([points, margin]) => points.map((p) => [v.copy(p).add(watch.root.position).applyMatrix4(pivot.matrixWorld).clone(), margin]));
      const ys = seen.slice(0, head.length).map(([p]) => p.y);
      const lookY = ((Math.min(...ys) + Math.max(...ys)) / 2) * (1 - side);
      let fit = 0;
      for (const [p, margin] of seen) fit = Math.max(fit, p.z + (margin * Math.abs(p.y - lookY)) / t, p.z + (margin * Math.abs(p.x)) / (t * camera.aspect));
      const dist = fit / view.zoom;
      camera.position.set(0, lookY, dist);
      camera.lookAt(0, lookY, 0);
      camera.updateProjectionMatrix();
      if (backdrop) {
        const facing = Math.max(0, Math.cos(view.yaw) * Math.cos(view.pitch));
        backdrop.material.opacity = 0.48 * facing ** 3;
        backdrop.visible = facing > 0.05;
      }
      // the sunray fans swing as the dial turns under the lamp
      watch.uniforms.sun.value = 2.15 + view.yaw * 1.5 - view.pitch * 1.1 - view.roll;
      if (time != null) for (const tick of watch.tickers) tick(time);
      renderer.render(scene, camera);
    },
    rebuildEnvironment() { env.dispose(); env = studio(renderer); scene.environment = env.texture; },
    dispose(lose = true) {
      watch?.dispose();
      dropBackdrop();
      env.dispose();
      key.shadow.map?.dispose();
      renderer.dispose();
      if (lose) renderer.forceContextLoss();
    },
  };
}

/* ───────────────────────── public API ───────────────────────── */

const fontsReady = () => {
  if (!document.fonts?.load) return Promise.resolve();
  const loads = Promise.all([document.fonts.load('700 40px "Cormorant Garamond"'), document.fonts.load('500 40px Jost')]).catch(() => {});
  return Promise.race([loads, new Promise((done) => setTimeout(done, 1200))]);
};
const clearGlyphs = () => { for (const k of cache.keys()) if (String(k).startsWith('glyph-')) cache.delete(k); };
const fallbackMarkup = (design) => renderTop(design);
const fallbackUrl = (design) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(fallbackMarkup(design))}`;

export function mountWatch(container, design, { interactive = true, autoRotate = false, view = 'angle', shadow = true } = {}) {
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
    snapshot: () => fallbackUrl(current),
    dispose() { host.remove(); },
  });
  if (!support()) { flat(); return flatApi(); }

  const el = document.createElement('canvas');
  el.style.cssText = `display:block;position:absolute;inset:0;width:100%;height:100%;outline-offset:-2px;${interactive ? 'cursor:grab;touch-action:pan-y' : ''}`;
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', interactive ? 'Three-dimensional view of the watch design. Drag or use the arrow keys to turn it.' : 'Three-dimensional view of the watch design');
  host.append(el);
  try { stage = createStage(el, { shadow }); } catch { el.remove(); flat(); return flatApi(); }

  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const still = () => Boolean(reduced?.matches);
  Object.assign(stage.view, { roll: 0 }, VIEWS[view] ?? VIEWS.angle);
  let goal = null, velocity = 0, dirty = true, visible = true, lost = false, raf = 0, last = 0, spinPaused = 0, lostTimer = 0;
  const started = performance.now();
  const now_ = () => (still() ? null : (performance.now() - started) / 1000);

  const texSize = () => (Math.max(host.clientWidth, host.clientHeight) * (window.devicePixelRatio || 1) > 700 ? 2048 : 1024);
  const build = () => { stage.set(current, { texSize: texSize(), motion: !still() }); dirty = true; };
  const size = () => {
    const w = host.clientWidth || container.clientWidth || 360, h = host.clientHeight || container.clientHeight || Math.round(w * 1.25);
    if (!host.clientHeight) host.style.height = `${h}px`;
    stage.resize(w, h, Math.min(2, window.devicePixelRatio || 1));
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
      for (const key of ['yaw', 'pitch', 'roll', 'zoom']) v[key] = lerp(v[key], goal[key], k);
      if (['yaw', 'pitch', 'roll', 'zoom'].every((key) => Math.abs(v[key] - goal[key]) < 0.002)) { Object.assign(v, goal); goal = null; }
      moving_ = true;
    }
    if (Math.abs(velocity) > 0.001) { v.yaw += velocity * dt; velocity *= Math.exp(-dt * 4); moving_ = true; }
    if (autoRotate && !still() && !goal && now > spinPaused) { v.yaw += dt * 0.28; moving_ = true; }
    // at rest only the hands and balance move: half rate is enough
    if (!moving_ && !dirty && (still() || now - last < 31)) return;
    last = now;
    dirty = false;
    stage.render(still() ? null : (now - started) / 1000);
  };

  const wrap = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle));
  const setView = (name) => {
    const t = VIEWS[name];
    if (!t || disposed) return;
    stage.view.yaw = wrap(stage.view.yaw);
    goal = { yaw: t.yaw, pitch: t.pitch, roll: t.roll ?? 0, zoom: 1 };
    velocity = 0; spinPaused = performance.now() + 6000; dirty = true;
  };

  const listeners = [];
  const on = (target, type, fn, opts) => { target.addEventListener(type, fn, opts); listeners.push(() => target.removeEventListener(type, fn, opts)); };
  if (interactive) {
    el.tabIndex = 0;
    const touches = new Map();
    let pinch = 0;
    on(el, 'pointerdown', (e) => { touches.set(e.pointerId, [e.clientX, e.clientY, e.timeStamp]); el.setPointerCapture?.(e.pointerId); el.style.cursor = 'grabbing'; goal = null; velocity = 0; });
    on(el, 'pointermove', (e) => {
      const p = touches.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p[0], dy = e.clientY - p[1], dt = Math.max(8, e.timeStamp - p[2]) / 1000;
      touches.set(e.pointerId, [e.clientX, e.clientY, e.timeStamp]);
      const v = stage.view;
      if (touches.size === 2) {
        const [a, b] = [...touches.values()], dist = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (pinch) v.zoom = clamp(v.zoom * (dist / pinch), 0.6, 3);
        pinch = dist;
      } else {
        const k = 4 / Math.max(240, el.clientWidth);
        v.yaw += dx * k;
        v.pitch = clamp(v.pitch + dy * k, -1.4, 1.4);
        velocity = still() ? 0 : clamp((dx * k) / dt, -5, 5) * 0.6;
      }
      spinPaused = performance.now() + 4000; dirty = true;
    });
    const up = (e) => { const p = touches.get(e.pointerId); if (p && e.timeStamp - p[2] > 90) velocity = 0; touches.delete(e.pointerId); pinch = 0; el.style.cursor = 'grab'; };
    on(el, 'pointerup', up);
    on(el, 'pointercancel', up);
    on(el, 'wheel', (e) => {
      const z = clamp(stage.view.zoom * Math.exp(-e.deltaY * 0.0012), 0.6, 3);
      if (z === stage.view.zoom) return;
      e.preventDefault(); stage.view.zoom = z; dirty = true;
    }, { passive: false });
    on(el, 'dblclick', () => setView(view));
    on(el, 'keydown', (e) => {
      const step = { ArrowLeft: [-0.2, 0], ArrowRight: [0.2, 0], ArrowUp: [0, -0.15], ArrowDown: [0, 0.15] }[e.key];
      if (step) { stage.view.yaw += step[0]; stage.view.pitch = clamp(stage.view.pitch + step[1], -1.4, 1.4); }
      else if (e.key === '+' || e.key === '=') stage.view.zoom = clamp(stage.view.zoom * 1.15, 0.6, 3);
      else if (e.key === '-') stage.view.zoom = clamp(stage.view.zoom / 1.15, 0.6, 3);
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
  stage.render(still() ? null : 0);
  raf = requestAnimationFrame(frame);
  // print again once the page's typefaces have arrived
  const unloaded = document.fonts && !document.fonts.check('700 40px "Cormorant Garamond"');
  const ready = fontsReady().then(() => {
    if (!disposed && !lost && unloaded && document.fonts.check('700 40px "Cormorant Garamond"')) { clearGlyphs(); build(); }
  });

  return {
    ready,
    update(next) {
      if (disposed) return;
      current = next;
      if (!lost) { build(); stage.render(now_()); }
    },
    setView,
    snapshot() {
      if (disposed) return '';
      if (lost) return fallbackUrl(current);
      if (goal) { Object.assign(stage.view, goal); goal = null; }
      stage.render(now_());
      return el.toDataURL('image/png');
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(raf);
      clearTimeout(lostTimer);
      listeners.forEach((off) => off());
      resizer.disconnect();
      watcher?.disconnect();
      stage.dispose();
      host.remove();
    },
  };
}

let shared = null, queue = Promise.resolve(), idle = 0;

/** A picture of a design. All stills share one WebGL context and are rendered one after another. */
export function renderStill(design, { width = 600, height = 750, view = 'angle', background = null } = {}) {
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
      const scale = big <= 1200 ? 2 : 1; // supersampled, then reduced: clean edges and fine lines
      stage.resize(width * scale, height * scale, 1);
      stage.set(design, { texSize: big > 500 ? 2048 : 1024, motion: false });
      const t = VIEWS[view] ?? VIEWS.angle;
      Object.assign(stage.view, { yaw: t.yaw, pitch: t.pitch, roll: t.roll ?? 0, zoom: 1 });
      stage.render(null);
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
