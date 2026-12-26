// The movement behind a glass back, drawn flat for the Back view from the same description the 3D model is built
// from (movementspec.js), so the drawing and the model show the same calibre: the same bridges, wheels, jewels and screws
// in the same places, the same rotor, the same cell, coil and circuit on a battery movement.
import { movementSpec, rotorOutline, pol } from './movementspec.js';

const f = (n) => Math.round(n * 100) / 100;
const stops = (list) => list.map(([o, col, op]) => `<stop offset="${o}" stop-color="${col}"${op == null ? '' : ` stop-opacity="${op}"`}/>`).join('');
const mix = (a, b, t) => {
  const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), [x, y] = [p(a), p(b)];
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * Math.min(1, Math.max(0, t))).toString(16).padStart(2, '0')).join('')}`;
};

/**
 * { defs, svg } for a circle of radius `w` round the origin. `u` prefixes the ids; `decor` and `rotorTint` come from the design.
 */
export function movementArt(calibre, key, { u, w, decor = 'plain', rotorTint = '' }) {
  const spec = movementSpec(calibre, key, decor), rich = spec.rich, tone = spec.tone;
  const X = (x) => f(x * w), Y = (y) => f(-y * w);
  const path = (pts) => `M ${pts.map(([x, y]) => `${X(x)} ${Y(y)}`).join(' L ')} Z`;
  const line = (pts) => `M ${pts.map(([x, y]) => `${X(x)} ${Y(y)}`).join(' L ')}`;
  const hi = mix(tone, '#ffffff', 0.55), lo = mix(tone, '#3a3c44', 0.5), edge = mix(tone, '#202228', 0.62);
  let defs = `<linearGradient id="${u}vb" x1="0" y1="0" x2="1" y2="1">${stops(rich ? [[0, hi], [0.45, tone], [1, lo]] : [[0, mix(tone, '#8d9098', 0.15)], [0.5, mix(tone, '#8d9098', 0.35)], [1, mix(tone, '#55585f', 0.5)]])}</linearGradient>`
    + `<linearGradient id="${u}vt" x1="0" y1="0" x2="1" y2="1">${stops([[0, '#fbfcfe'], [0.5, '#c9ccd3'], [1, '#8a8d95']])}</linearGradient>`
    + `<radialGradient id="${u}vr" cx=".5" cy=".5" r=".5">${stops([[0, '#fafbfd'], [0.6, '#c6c9d0'], [1, '#8e9199']])}</radialGradient>`
    + `<radialGradient id="${u}vj" cx=".35" cy=".3" r=".8">${stops([[0, '#ff8aa2'], [0.45, '#b31941'], [1, '#4a0419']])}</radialGradient>`
    + `<linearGradient id="${u}vg" x1="0" y1="0" x2="1" y2="1">${stops([[0, '#fff0bd'], [0.5, '#d9b25c'], [1, '#8a6a26']])}</linearGradient>`;
  if (rich) {
    defs += `<pattern id="${u}vs" width="${f(w * 0.2)}" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(-28)"><rect width="${f(w * 0.1)}" height="4" fill="#fff" opacity=".36"/><rect x="${f(w * 0.1)}" width="${f(w * 0.1)}" height="4" fill="#000" opacity=".15"/><path d="M ${f(w * 0.1)} 0 V 4" stroke="#fff" stroke-width=".06" opacity=".75"/><path d="M 0 0 V 4" stroke="#000" stroke-width=".06" opacity=".35"/></pattern>`;
    const pr = Math.max(0.5, w * 0.07);
    defs += `<pattern id="${u}vp" width="${f(pr * 1.5)}" height="${f(pr * 1.5)}" patternUnits="userSpaceOnUse"><circle cx="${f(pr * 0.75)}" cy="${f(pr * 0.75)}" r="${f(pr)}" fill="#fff" fill-opacity=".1" stroke="#000" stroke-opacity=".3" stroke-width=".07"/><circle cx="0" cy="0" r="${f(pr)}" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width=".06"/><circle cx="${f(pr * 1.5)}" cy="${f(pr * 1.5)}" r="${f(pr)}" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width=".06"/></pattern>`;
  } else defs += `<pattern id="${u}vs" width=".5" height="4" patternUnits="userSpaceOnUse"><path d="M .12 0 V 4" stroke="#fff" stroke-width=".05" opacity=".22"/><path d="M .37 0 V 4" stroke="#000" stroke-width=".05" opacity=".14"/></pattern>`;
  const blue = spec.blued ? '#2545b0' : '#e3e5ea', blueEdge = spec.blued ? '#14246a' : '#6f7178';

  const gear = (x, y, r, teeth, fill, stroke, spokes) => {
    let p = '';
    const n = Math.min(teeth, 90), t = Math.min(0.34, r * w * 0.1);
    for (let i = 0; i < n; i++) for (const [k, rr] of [[0, r * w - t], [0.2, r * w], [0.5, r * w], [0.7, r * w - t]]) { const a = ((i + k) / n) * Math.PI * 2; p += `${p ? 'L' : 'M'} ${f(x * w + rr * Math.cos(a))} ${f(-y * w + rr * Math.sin(a))} `; }
    let s = `<path d="${p}Z" fill="${fill}" stroke="${stroke}" stroke-width=".07"/>`;
    if (spokes) {
      s += `<circle cx="${X(x)}" cy="${Y(y)}" r="${f(r * w * 0.76)}" fill="#17161a"/>`;
      for (let i = 0; i < spokes; i++) { const a = (i / spokes) * Math.PI * 2 + 0.4; s += `<path d="M ${X(x)} ${Y(y)} L ${f(x * w + r * w * 0.78 * Math.cos(a))} ${f(-y * w + r * w * 0.78 * Math.sin(a))}" stroke="${fill}" stroke-width="${f(Math.max(0.2, r * w * 0.12))}"/>`; }
      s += `<circle cx="${X(x)}" cy="${Y(y)}" r="${f(r * w * 0.22)}" fill="${fill}" stroke="${stroke}" stroke-width=".06"/><circle cx="${X(x)}" cy="${Y(y)}" r="${f(r * w * 0.09)}" fill="#e9ebef"/>`;
    }
    return s;
  };
  const jewel = (x, y, r) => (spec.chatons
    ? `<circle cx="${X(x)}" cy="${Y(y)}" r="${f(w * r * 1.8)}" fill="url(#${u}vg)" stroke="#7d6229" stroke-width=".07"/><circle cx="${X(x)}" cy="${Y(y)}" r="${f(w * r)}" fill="url(#${u}vj)"/><circle cx="${f(x * w - w * r * 0.3)}" cy="${f(-y * w - w * r * 0.3)}" r="${f(w * r * 0.3)}" fill="#fff" opacity=".75"/>`
    : `<circle cx="${X(x)}" cy="${Y(y)}" r="${f(w * r * 1.35)}" fill="${lo}" stroke="${edge}" stroke-width=".06"/><circle cx="${X(x)}" cy="${Y(y)}" r="${f(w * r * 0.9)}" fill="url(#${u}vj)"/>`);
  const screw = (x, y, r, turn) => `<circle cx="${f(x * w + 0.08)}" cy="${f(-y * w + 0.1)}" r="${f(w * r * 1.3)}" fill="#000" opacity=".35"/><circle cx="${X(x)}" cy="${Y(y)}" r="${f(w * r)}" fill="${blue}" stroke="${blueEdge}" stroke-width=".07"/><path d="M ${f(-w * r * 0.82)} 0 H ${f(w * r * 0.82)}" transform="translate(${X(x)} ${Y(y)}) rotate(${f(-turn)})" stroke="${spec.blued ? '#0b1440' : '#3c3d42'}" stroke-width="${f(Math.max(0.1, w * r * 0.3))}"/>${spec.blued ? `<circle cx="${f(x * w - w * r * 0.3)}" cy="${f(-y * w - w * r * 0.35)}" r="${f(w * r * 0.25)}" fill="#fff" opacity=".55"/>` : ''}`;
  const shadow = (d, k = 0.16) => `<path d="${d}" transform="translate(${f(k * 0.8)} ${f(k)})" fill="#000" fill-rule="evenodd" opacity=".42"/>`;
  const arcText = (text, r, mid, size, fill) => {
    const chars = [...text], step = (size * 0.66) / r; let a = -((chars.length - 1) * step) / 2, s = '';
    for (const ch of chars) { const deg = mid - 270 + (a * 180) / Math.PI; if (ch.trim()) s += `<text transform="rotate(${f(-deg)}) translate(0 ${f(r)})" font-size="${f(size)}" text-anchor="middle" dominant-baseline="central" fill="${fill}">${ch === '&' ? '&amp;' : ch}</text>`; a += step; }
    return `<g font-family="Helvetica, Arial, sans-serif" font-weight="600">${s}</g>`;
  };

  // ---- the main plate ----
  let s = `<circle r="${f(w * 0.985)}" fill="${spec.electric ? tone : rich ? mix(tone, '#8d9098', 0.18) : mix(tone, '#74777f', 0.42)}"/>${rich ? `<circle r="${f(w * 0.985)}" fill="url(#${u}vp)"/>` : ''}`;
  for (const p of spec.parts) {
    if (p.t === 'wheel') s += gear(p.x, p.y, p.r, p.teeth, p.mat === 'brass' ? `url(#${u}vg)` : `url(#${u}vt)`, p.mat === 'brass' ? '#7d6229' : '#5c5e66', p.spokes || 0);
    else if (p.t === 'disc') {
      s += `<circle cx="${f(p.x * w + 0.12)}" cy="${f(-p.y * w + 0.16)}" r="${f(p.r * w)}" fill="#000" opacity=".4"/>` + gear(p.x, p.y, p.r, p.teeth, `url(#${u}vr)`, '#5c5e66', 0) + `<circle cx="${X(p.x)}" cy="${Y(p.y)}" r="${f(p.r * w * 0.84)}" fill="url(#${u}vr)" stroke="#5c5e66" stroke-width=".06"/>`;
      for (let i = 0; i < 28; i++) { const a = (i / 28) * Math.PI * 2, b = a + (p.face === 'snail' ? 0.9 : 0); s += `<path d="M ${X(p.x)} ${Y(p.y)} L ${f(p.x * w + Math.cos(b) * p.r * w * 0.82)} ${f(-p.y * w + Math.sin(b) * p.r * w * 0.82)}" stroke="${i % 2 ? '#fff' : '#000'}" stroke-width=".06" opacity=".2"/>`; }
    } else if (p.t === 'bridge') {
      const d = path(p.pts) + (p.holes ?? []).map((h) => ` ${path(h)}`).join('');
      if (p.role === 'module') s += `<path d="${d}" fill="${tone}" stroke="${edge}" stroke-width=".1"/><path d="${d}" fill="url(#${u}vs)"/>`;
      else s += `${shadow(d)}<path d="${d}" fill="url(#${u}vb)" fill-rule="evenodd" stroke="${edge}" stroke-width=".1" stroke-linejoin="round"/><path d="${d}" fill="url(#${u}vs)" fill-rule="evenodd"/>${rich ? `<path d="${d}" fill="none" stroke="#fff" stroke-width=".22" stroke-linejoin="round" opacity=".85"/><path d="${d}" fill="none" stroke="${edge}" stroke-width=".06" stroke-linejoin="round"/>` : ''}`;
    } else if (p.t === 'lever') {
      const d = path(p.pts);
      s += `${shadow(d, 0.12)}<path d="${d}" fill="${p.gilt ? `url(#${u}vg)` : `url(#${u}vt)`}" stroke="${p.gilt ? '#7d6229' : '#55575e'}" stroke-width=".08" stroke-linejoin="round"/>`;
    } else if (p.t === 'spring') s += `<path d="${line(p.pts)}" fill="none" stroke="#3f4147" stroke-width="${f(Math.max(0.12, p.w * w * 1.6))}" stroke-linecap="round"/><path d="${line(p.pts)}" fill="none" stroke="#eceef2" stroke-width="${f(Math.max(0.07, p.w * w))}" stroke-linecap="round"/>`;
    else if (p.t === 'column') {
      s += gear(p.x, p.y, p.r * 1.22, p.n * 3, `url(#${u}vt)`, '#55575e', 0) + `<circle cx="${X(p.x)}" cy="${Y(p.y)}" r="${f(p.r * w)}" fill="${mix(blue, '#000000', 0.25)}" stroke="${blueEdge}" stroke-width=".07"/>`;
      for (let i = 0; i < p.n; i++) s += `<rect x="${f(-p.r * w * 0.2)}" y="${f(-p.r * w * 0.96)}" width="${f(p.r * w * 0.4)}" height="${f(p.r * w * 0.42)}" rx=".05" transform="translate(${X(p.x)} ${Y(p.y)}) rotate(${f((i / p.n) * 360)})" fill="${blue}" stroke="${blueEdge}" stroke-width=".05"/>`;
    } else if (p.t === 'cam') {
      const lobe = (r, turn, n, deep) => { const pts = []; for (let i = 0; i < 48; i++) { const a = (i / 48) * Math.PI * 2, k = 1 - deep * Math.max(0, Math.cos(n * a)) ** 3; pts.push([p.x + Math.cos(a + turn) * r * k, p.y + Math.sin(a + turn) * r * k]); } return path(pts); };
      s += `${shadow(lobe(p.r * 1.25, 0.3, 5, 0.3), 0.12)}<path d="${lobe(p.r * 1.25, 0.3, 5, 0.3)}" fill="url(#${u}vt)" stroke="#55575e" stroke-width=".07"/><path d="${lobe(p.r, 0, 3, 0.22)}" fill="url(#${u}vr)" stroke="#55575e" stroke-width=".07"/><path d="${lobe(p.r * 0.74, 1, 3, 0.22)}" fill="${blue}" stroke="${blueEdge}" stroke-width=".07"/>`;
    } else if (p.t === 'jewel') s += jewel(p.x, p.y, p.r);
    else if (p.t === 'screw') s += screw(p.x, p.y, p.r, p.turn);
    else if (p.t === 'balance') {
      const bx = p.x * w, by = -p.y * w, br = p.r * w;
      let spiral = '';
      for (let i = 0; i <= 200; i++) { const a = (i / 200) * Math.PI * 16, rr = br * (0.12 + 0.6 * (i / 200)); spiral += `${i ? 'L' : 'M'} ${f(bx + rr * Math.cos(a))} ${f(by + rr * Math.sin(a))} `; }
      s += `<circle cx="${f(bx)}" cy="${f(by)}" r="${f(br * 1.16)}" fill="#141310"/><path d="${spiral}" fill="none" stroke="#4b6fd8" stroke-width=".09"/>`;
      s += `<circle cx="${f(bx)}" cy="${f(by)}" r="${f(br * 0.95)}" fill="none" stroke="url(#${u}vg)" stroke-width="${f(br * 0.15)}"/><circle cx="${f(bx)}" cy="${f(by)}" r="${f(br * 1.02)}" fill="none" stroke="#7d6229" stroke-width=".06"/>`;
      for (const t of [30, 150, 270]) s += `<path d="M ${f(bx)} ${f(by)} L ${f(bx + br * 0.9 * Math.cos((t * Math.PI) / 180))} ${f(by + br * 0.9 * Math.sin((t * Math.PI) / 180))}" stroke="url(#${u}vg)" stroke-width="${f(br * 0.12)}"/>`;
      for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2 + 0.14; s += `<circle cx="${f(bx + br * 1.03 * Math.cos(a))}" cy="${f(by + br * 1.03 * Math.sin(a))}" r="${f(br * 0.055)}" fill="#f6e0a2" stroke="#5d4314" stroke-width=".05"/>`; }
    } else if (p.t === 'regulator') {
      const a = (p.turn * Math.PI) / 180, r = p.r * w, x1 = p.x * w + Math.cos(a) * r * 3.3, y1 = -p.y * w - Math.sin(a) * r * 3.3;
      s += `<path d="M ${X(p.x)} ${Y(p.y)} L ${f(x1)} ${f(y1)}" stroke="#55575e" stroke-width="${f(r * 0.5)}" stroke-linecap="round"/><path d="M ${X(p.x)} ${Y(p.y)} L ${f(x1)} ${f(y1)}" stroke="#eceef2" stroke-width="${f(r * 0.3)}" stroke-linecap="round"/><circle cx="${X(p.x)}" cy="${Y(p.y)}" r="${f(r * 1.25)}" fill="url(#${u}vt)" stroke="#55575e" stroke-width=".07"/><circle cx="${X(p.x)}" cy="${Y(p.y)}" r="${f(r * 0.8)}" fill="${spec.chatons ? `url(#${u}vg)` : lo}"/><circle cx="${X(p.x)}" cy="${Y(p.y)}" r="${f(r * 0.5)}" fill="url(#${u}vj)"/>`;
      if (p.swan) s += `<path d="M ${f(x1)} ${f(y1)} q ${f(r * 1.2)} ${f(-r * 1.6)} ${f(-r * 0.4)} ${f(-r * 2.4)} q ${f(-r * 1.6)} ${f(-r * 0.4)} ${f(-r * 1.9)} ${f(r * 0.9)}" fill="none" stroke="#eceef2" stroke-width=".14" stroke-linecap="round"/>`;
    } else if (p.t === 'holder') s += `<circle r="${f(((p.r0 + p.r1) / 2) * w)}" fill="none" stroke="#e7e2d4" stroke-width="${f((p.r1 - p.r0) * w)}"/><circle r="${f(p.r0 * w)}" fill="none" stroke="#a9a595" stroke-width=".1"/>`;
    else if (p.t === 'battery') {
      if (!defs.includes(`${u}qb`)) defs += `<radialGradient id="${u}qb" cx=".35" cy=".3" r=".8">${stops([[0, '#ffffff'], [0.45, '#d9dbe0'], [1, '#8f9299']])}</radialGradient>`;
      s += `<circle cx="${f(p.x * w + 0.15)}" cy="${f(-p.y * w + 0.2)}" r="${f(p.r * w)}" fill="#000" opacity=".4"/><circle cx="${X(p.x)}" cy="${Y(p.y)}" r="${f(p.r * w)}" fill="url(#${u}qb)" stroke="#55575e" stroke-width=".12"/><circle cx="${X(p.x)}" cy="${Y(p.y)}" r="${f(p.r * w * 0.8)}" fill="none" stroke="#fff" stroke-width=".08" opacity=".7"/>`;
      s += `<g font-family="Helvetica, Arial, sans-serif" font-weight="600" text-anchor="middle" fill="#5a5c62"><text x="${X(p.x)}" y="${f(-p.y * w - p.r * w * 0.22)}" font-size="${f(p.r * w * 0.5)}">+</text><text x="${X(p.x)}" y="${f(-p.y * w + p.r * w * 0.22)}" font-size="${f(p.r * w * 0.24)}">${p.text}</text></g>`;
    } else if (p.t === 'coil') {
      const cx = ((p.x0 + p.x1) / 2) * w, cy = (-(p.y0 + p.y1) / 2) * w, len = Math.hypot(p.x1 - p.x0, p.y1 - p.y0) * w, deg = (-Math.atan2(p.y1 - p.y0, p.x1 - p.x0) * 180) / Math.PI, h = p.w * w;
      defs += `<pattern id="${u}qc" width=".3" height="2" patternUnits="userSpaceOnUse"><path d="M .15 0 V 2" stroke="#6a3a12" stroke-width=".12"/></pattern>`;
      const r = `x="${f(-len * 0.39)}" y="${f(-h / 2)}" width="${f(len * 0.78)}" height="${f(h)}" rx="${f(h * 0.3)}"`;
      s += `<g transform="translate(${f(cx)} ${f(cy)}) rotate(${f(deg)})"><rect x="${f(-len / 2)}" y="${f(-h * 0.62)}" width="${f(len)}" height="${f(h * 1.24)}" rx=".2" fill="#ded8c6" stroke="#8d8877" stroke-width=".07"/><rect ${r} fill="#b9652c"/><rect ${r} fill="url(#${u}qc)"/><rect ${r} fill="none" stroke="#5a3513" stroke-width=".08"/></g>`;
    } else if (p.t === 'board') {
      s += `${shadow(path(p.pts), 0.1)}<path d="${path(p.pts)}" fill="#1d5139" stroke="#0e2c1e" stroke-width=".08"/>`;
      for (let i = 0; i < p.pads.length; i++) { const [x, y] = p.pads[i], [x2, y2] = p.pads[(i + 1) % p.pads.length]; s += `<path d="M ${X(x)} ${Y(y)} L ${X(x2)} ${Y(y)} L ${X(x2)} ${Y(y2)}" fill="none" stroke="#d9b558" stroke-width=".12" opacity=".8"/>`; }
      for (const [x, y] of p.pads) s += `<circle cx="${X(x)}" cy="${Y(y)}" r="${f(w * 0.036)}" fill="#f1e2b4" stroke="#7d6229" stroke-width=".05"/>`;
    } else if (p.t === 'chip') s += `<rect x="${f((-p.w * w) / 2)}" y="${f((-p.h * w) / 2)}" width="${f(p.w * w)}" height="${f(p.h * w)}" rx=".12" transform="translate(${X(p.x)} ${Y(p.y)}) rotate(${f(-p.turn)})" fill="#121215" stroke="#000" stroke-width=".06"/>`;
    else if (p.t === 'cell') s += `<path d="${path(p.pts)}" fill="url(#${u}vg)" stroke="#7d6229" stroke-width=".07"/>`;
    else if (p.t === 'text') s += arcText(p.text, p.r * w, p.mid, w * 0.058, p.ink);
  }

  // ---- the rotor: its plate, the heavy rim, the bearing ----
  if (spec.rotor) {
    const ro = spec.rotor, o = rotorOutline(ro), tint = rotorTint;
    defs += `<linearGradient id="${u}r" x1="0" y1="0" x2="1" y2="1">${stops(tint ? [[0, mix(tint, '#ffffff', 0.45)], [0.5, tint], [1, mix(tint, '#000000', 0.35)]] : rich ? [[0, hi], [0.5, tone], [1, lo]] : [[0, mix(tone, '#8d9098', 0.1)], [0.5, mix(tone, '#8d9098', 0.3)], [1, mix(tone, '#55585f', 0.45)]])}</linearGradient>`;
    const plate = path(o.plate) + o.holes.map((h) => ` ${path(h)}`).join('');
    s += `<path d="${plate}" transform="translate(.18 .26)" fill="#000" fill-rule="evenodd" opacity=".45"/><path data-rotor="${decor}" d="${plate}" fill="url(#${u}r)" fill-rule="evenodd" stroke="${edge}" stroke-width=".1"/>`;
    if (rich && !tint) {
      defs += `<clipPath id="${u}rc"><path d="${plate}" clip-rule="evenodd"/></clipPath>`;
      let rays = '';
      for (let i = 0; i <= 36; i++) rays += `<path d="M 0 0 L ${f(-Math.cos((i * 5 * Math.PI) / 180) * w)} ${f(Math.sin((i * 5 * Math.PI) / 180) * w)}" stroke="${i % 2 ? '#fff' : '#000'}" stroke-width="${f(w * 0.045)}" opacity="${i % 2 ? 0.3 : 0.13}"/>`;
      s += `<g clip-path="url(#${u}rc)">${rays}</g>`;
    }
    const goldRim = ro.gold || ro.style === 'own';
    s += `<path d="${path(o.weight)}" fill="${goldRim ? `url(#${u}vg)` : mix(tone, '#8d9098', 0.35)}" stroke="${goldRim ? '#7d6229' : edge}" stroke-width=".08"/>`;
    if (ro.text && ro.style !== 'spoke') s += arcText(ro.text, (ro.style === 'slot' ? 0.675 : ro.style === 'ring' ? 0.62 : 0.55) * w, 270, w * 0.06, rich ? '#8f6a1c' : '#4c4e55');
    const hb = ro.hub * w;
    s += `<circle r="${f(hb)}" fill="url(#${u}vt)" stroke="${edge}" stroke-width=".1"/><circle r="${f(hb * 0.68)}" fill="#1b1b1f"/>`;
    if (ro.style !== 'seiko') for (let i = 0; i < 7; i++) s += `<circle cx="${f(Math.cos((i / 7) * Math.PI * 2) * hb * 0.54)}" cy="${f(Math.sin((i / 7) * Math.PI * 2) * hb * 0.54)}" r="${f(hb * 0.13)}" fill="#e9ebef"/>`;
    s += `<circle r="${f(hb * (ro.style === 'seiko' ? 0.64 : 0.4))}" fill="url(#${u}vt)" stroke="#55575e" stroke-width=".06"/>${screw(0, 0, ro.hub * 0.28, 40)}`;
    if (ro.style === 'ring' || ro.style === 'slot') for (const a of [200, 270, 340]) s += screw(...pol(a, 0.3), 0.03, a);
  }
  return { defs, svg: s };
}
