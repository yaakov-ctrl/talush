// SVG renderers. 1 unit = 1 mm, so proportions are true. Only normalized catalog values reach the markup.
import { CASE_MATERIALS, GEMS } from './catalog.js';
import { derive, normalize } from './engine.js';

let serial = 0; // gradient ids must be unique across many watches on one page
const f = (n) => Math.round(n * 100) / 100;
const rad = (deg) => (deg * Math.PI) / 180;
const shade = (hex, amt) => {
  const n = parseInt(hex.slice(1), 16);
  return `#${[n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(amt > 0 ? v + (255 - v) * amt : v * (1 + amt)).toString(16).padStart(2, '0')).join('')}`;
};
const luma = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
};
const HANDS = { silver: '#e9ebef', gold: '#dcb968', black: '#17171a', blued: '#2f55b0', white: '#f8f7f2' };
const BEZEL_INK = { black: '#0e0f12', blue: '#14305f', green: '#123d2b' };
const LUME = { none: null, c3: '#dcecc0', bgw9: '#d5f0f4' };

const caseColor = (d) => (d.coating === 'dlc-black' ? '#2a2b2f' : d.coating === 'pvd-gold' ? '#d2ad58' : CASE_MATERIALS[d.caseMaterial].color);

/** Outline of a case or dial: half width a, half height b. */
function outline(shape, a, b, attrs) {
  if (shape === 'round') return `<circle r="${f(a)}" ${attrs}/>`;
  let p;
  if (shape === 'cushion') p = `M ${-a * 0.62} ${-b} C ${-a * 0.2} ${-b * 1.04} ${a * 0.2} ${-b * 1.04} ${a * 0.62} ${-b} Q ${a} ${-b} ${a} ${-b * 0.62} C ${a * 1.04} ${-b * 0.2} ${a * 1.04} ${b * 0.2} ${a} ${b * 0.62} Q ${a} ${b} ${a * 0.62} ${b} C ${a * 0.2} ${b * 1.04} ${-a * 0.2} ${b * 1.04} ${-a * 0.62} ${b} Q ${-a} ${b} ${-a} ${b * 0.62} C ${-a * 1.04} ${b * 0.2} ${-a * 1.04} ${-b * 0.2} ${-a} ${-b * 0.62} Q ${-a} ${-b} ${-a * 0.62} ${-b} Z`;
  else if (shape === 'tonneau') p = `M ${-a * 0.78} ${-b} Q 0 ${-b * 1.08} ${a * 0.78} ${-b} C ${a * 1.08} ${-b * 0.5} ${a * 1.08} ${b * 0.5} ${a * 0.78} ${b} Q 0 ${b * 1.08} ${-a * 0.78} ${b} C ${-a * 1.08} ${b * 0.5} ${-a * 1.08} ${-b * 0.5} ${-a * 0.78} ${-b} Z`;
  else return `<rect x="${f(-a)}" y="${f(-b)}" width="${f(a * 2)}" height="${f(b * 2)}" rx="${f(a * 0.14)}" ${attrs}/>`;
  return `<path d="${p}" ${attrs}/>`;
}

export function renderTop(design, { crop = false } = {}) {
  const d = normalize(design), x = derive(d), c = x.caliber, u = `w${++serial}`;
  const url = (n) => `url(#${u}${n})`;
  const metal = caseColor(d), shape = d.caseShape, shaped = Boolean(x.shape.shapedDial);
  const A = d.caseDiameter / 2, B = x.caseLength / 2;
  const a = x.dialD / 2, b = shaped ? a + (B - A) : a;
  // distance from centre to the dial edge along a clock angle
  const edge = (deg) => (shaped ? Math.min(a / Math.abs(Math.sin(rad(deg)) || 1e-9), b / Math.abs(Math.cos(rad(deg)) || 1e-9)) : a);
  const at = (r, deg) => [f(r * Math.sin(rad(deg))), f(-r * Math.cos(rad(deg)))];
  const dark = luma(d.dialColor) <= 0.55;
  const ink = dark ? '#ece8dc' : '#1b1b1f';
  const lume = LUME[d.lume];
  const gloss = { polished: 0.72, mixed: 0.55, brushed: 0.3, beadblast: 0.12 }[d.caseFinish];
  const index = lume ?? (dark ? url('g') : '#232327');
  const lug = x.lugToLug / 2, lw = d.lugWidth / 2;

  const stops = (list) => list.map(([o, col, op]) => `<stop offset="${o}" stop-color="${col}"${op == null ? '' : ` stop-opacity="${op}"`}/>`).join('');
  let s = `<svg viewBox="${crop ? '-27 -31 54 62' : '-31 -48 62 96'}" role="img" aria-label="Watch design" xmlns="http://www.w3.org/2000/svg"><defs>
  <linearGradient id="${u}m" x1="0" y1="0" x2="1" y2="1">${stops([[0, shade(metal, gloss)], [0.22, metal], [0.4, shade(metal, -gloss * 0.62)], [0.55, shade(metal, gloss * 0.85)], [0.74, metal], [1, shade(metal, -gloss * 0.75)]])}</linearGradient>
  <linearGradient id="${u}r" x1="1" y1="0" x2="0" y2="1">${stops([[0, shade(metal, gloss)], [0.3, shade(metal, -0.35)], [0.6, shade(metal, gloss * 0.7)], [1, shade(metal, -0.2)]])}</linearGradient>
  <linearGradient id="${u}g" x1="0" y1="0" x2="1" y2="1">${stops([[0, '#fff8e4'], [0.45, d.handColor === 'gold' ? '#d9b869' : '#c7cad1'], [1, d.handColor === 'gold' ? '#8a6c2c' : '#6d7078']])}</linearGradient>
  <radialGradient id="${u}d" cx=".38" cy=".3" r=".9">${stops([[0, shade(d.dialColor, d.dialFinish === 'matte' ? 0.08 : 0.3)], [0.5, d.dialColor], [1, shade(d.dialColor, -0.5)]])}</radialGradient>
  <linearGradient id="${u}p" x1="0" y1="0" x2="1" y2="1">${stops([[0, '#fbf6f1'], [0.3, '#cfe6e8'], [0.55, '#f3dbe8'], [0.75, '#e6eed2'], [1, d.dialColor]])}</linearGradient>
  <linearGradient id="${u}s" x1="0" y1="0" x2="1" y2="0">${stops([[0, shade(d.strapColor, -0.5)], [0.3, shade(d.strapColor, 0.1)], [0.55, d.strapColor], [1, shade(d.strapColor, -0.55)]])}</linearGradient>
  <linearGradient id="${u}c" x1="0" y1="0" x2=".8" y2="1">${stops([[0, '#fff', d.arCoating === 'both' ? 0.14 : 0.3], [0.38, '#fff', 0.03], [1, '#fff', 0]])}</linearGradient>
  <clipPath id="${u}k">${outline(shaped ? shape : 'round', a, b, '')}</clipPath>
  </defs>`;

  // strap
  const metalStrap = d.strap === 'bracelet' || d.strap === 'milanese';
  const start = B - 1.2, len = 48 - start; // tucked under the case
  for (const sign of [1, -1]) {
    s += `<g transform="scale(1 ${sign})"><path d="M ${-lw} ${start} L ${lw} ${start} L ${lw * 0.84} 49 L ${-lw * 0.84} 49 Z" fill="${metalStrap ? url('m') : url('s')}"/>`;
    if (d.strap === 'bracelet') {
      for (let y = start + 2.4; y < 49; y += 3.2) s += `<path d="M ${-lw} ${f(y)} h ${lw * 2}" stroke="${shade(metal, -0.55)}" stroke-width=".3"/><path d="M ${-lw} ${f(y + 0.32)} h ${lw * 2}" stroke="${shade(metal, 0.6)}" stroke-width=".18"/>`;
      s += `<path d="M ${-lw * 0.36} ${start} V 49 M ${lw * 0.36} ${start} V 49" stroke="${shade(metal, -0.5)}" stroke-width=".3"/><rect x="${f(-lw * 0.34)}" y="${start}" width="${f(lw * 0.68)}" height="${len + 1}" fill="#fff" opacity=".18"/>`;
    } else if (d.strap === 'milanese') {
      for (let y = start + 0.6; y < 49; y += 0.7) s += `<path d="M ${f(-lw * 0.93)} ${f(y)} h ${f(lw * 1.86)}" stroke="${shade(metal, -0.45)}" stroke-width=".22" stroke-dasharray=".55 .3"/>`;
    } else if (d.strap === 'nato') {
      for (let y = start; y < 49; y += 0.55) s += `<path d="M ${-lw * 0.9} ${f(y)} h ${lw * 1.8}" stroke="#000" stroke-width=".16" opacity=".22"/>`;
    } else if (d.strap === 'rubber') {
      for (let y = start + 4; y < start + 16; y += 3) s += `<rect x="${f(-lw * 0.6)}" y="${f(y)}" width="${f(lw * 1.2)}" height="1.2" rx=".6" fill="#000" opacity=".3"/>`;
    } else {
      if (d.strap === 'alligator') for (let y = start + 1, row = 0; y < 47; y += 3.5, row++) for (let i = 0; i < 3; i++) s += `<rect x="${f(-lw * 0.72 + i * lw * 0.49 + (row % 2) * 0.5)}" y="${f(y)}" width="${f(lw * 0.45)}" height="3.1" rx="1.1" fill="#fff" fill-opacity=".045" stroke="#000" stroke-opacity=".45" stroke-width=".22"/>`;
      s += `<path d="M ${-lw + 1.3} ${start} L ${-lw * 0.84 + 1.2} 49 M ${lw - 1.3} ${start} L ${lw * 0.84 - 1.2} 49" stroke="${shade(d.strapColor, 0.5)}" stroke-width=".28" stroke-dasharray="1.2 .8" opacity=".8"/>`;
    }
    s += '</g>';
  }

  // lugs
  const root = shaped ? B * 0.8 : B * 0.45, outer = Math.min(A * (shaped ? 1 : 0.9), lw + 4.4);
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) s += `<path transform="scale(${sx} ${sy})" d="M ${lw + 0.1} ${f(root)} L ${lw + 0.1} ${f(lug - 0.4)} Q ${lw + 1.3} ${f(lug + 0.7)} ${lw + 2.4} ${f(lug - 0.6)} C ${f(outer)} ${f(lug - 4)} ${f(outer + 0.7)} ${f(B * 0.75)} ${f(Math.min(A, outer + 1.4))} ${f(B * 0.35)} Z" fill="${url('m')}" stroke="${shade(metal, -0.45)}" stroke-width=".12"/>`;

  // crown and pushers
  const cw = d.crown === 'screw-down' ? 6 : 5;
  s += `<rect x="${A - 0.5}" y="${-cw / 2}" width="3.4" height="${cw}" rx="1" fill="${url('r')}"/>`;
  for (let i = 1; i < 8; i++) s += `<path d="M ${A + 0.4} ${f(-cw / 2 + (i * cw) / 8)} h 2.3" stroke="${shade(metal, -0.5)}" stroke-width=".16"/>`;
  if (c.complications.includes('chrono')) for (const deg of [60, 120]) s += `<rect x="-1.5" y="${-A - 2.7}" width="3" height="3.4" rx=".7" transform="rotate(${deg})" fill="${url('r')}"/>`;

  // case body with a chamfer highlight
  s += outline(shape, A, B, `fill="${url('m')}" stroke="${shade(metal, -0.5)}" stroke-width=".22"`);
  s += outline(shape, A - 0.55, B - 0.55, `fill="none" stroke="${shade(metal, gloss)}" stroke-width=".16" opacity=".85"`);

  // bezel
  const bShape = shaped ? shape : 'round';
  const bA = Math.min(a + x.bezelWidth, A - 0.4), bB = shaped ? Math.min(b + x.bezelWidth, B - 0.4) : bA, mid = (bA + a) / 2;
  s += outline(bShape, bA, bB, `fill="${url('r')}" stroke="${shade(metal, -0.5)}" stroke-width=".18"`);
  if (BEZEL_INK[d.bezelColor] && ['dive', 'gmt', 'tachymeter'].includes(d.bezel)) s += `<circle r="${f(mid)}" fill="none" stroke="${BEZEL_INK[d.bezelColor]}" stroke-width="${f(Math.max(bA - a - 0.8, 0.5))}"/>`;
  const bInk = BEZEL_INK[d.bezelColor] ? '#e9e5d8' : shade(metal, -0.65);
  if (d.bezel === 'fluted') for (let i = 0; i < 96; i++) {
    const [p, q] = at(bA - 0.15, i * 3.75), [r, t] = at(a + 0.45, i * 3.75);
    s += `<path d="M ${p} ${q} L ${r} ${t}" stroke="${shade(metal, i % 2 ? 0.75 : -0.5)}" stroke-width=".42"/>`;
  }
  if (d.bezel === 'dive' || d.bezel === 'gmt') {
    for (let i = 0; i < 60; i++) if (i % 5) { const [p, q] = at(bA - 0.7, i * 6), [r, t] = at(bA - 1.5, i * 6); s += `<path d="M ${p} ${q} L ${r} ${t}" stroke="${bInk}" stroke-width=".18" opacity=".7"/>`; }
    for (let i = 0; i < 12; i++) {
      const [tx, ty] = at(mid, i * 30);
      s += i === 0 && d.bezel === 'dive' ? `<path d="M -1.3 ${f(-mid - 1.2)} h 2.6 l -1.3 2.4 Z" fill="${lume ?? bInk}"/>` : `<text x="${tx}" y="${ty}" fill="${bInk}" font-size="2" font-family="Jost, Futura, sans-serif" text-anchor="middle" dominant-baseline="central" transform="rotate(${i * 30} ${tx} ${ty})">${d.bezel === 'gmt' ? i * 2 || 24 : i * 5}</text>`;
    }
  }
  if (d.bezel === 'tachymeter') for (const [v, deg] of [[500, 43], [240, 90], [160, 135], [120, 180], [90, 240], [70, 309]]) { const [tx, ty] = at(mid, deg); s += `<text x="${tx}" y="${ty}" fill="${bInk}" font-size="1.6" font-family="Jost, Futura, sans-serif" text-anchor="middle" dominant-baseline="central">${v}</text>`; }
  if (x.gemCount) {
    const ga = a + x.bezelWidth / 2, gb = b + x.bezelWidth / 2, r = d.gemSize / 2, gem = GEMS[d.gem].color;
    for (let i = 0; i < x.gemCount; i++) {
      let gx, gy;
      if (!shaped) [gx, gy] = at(Math.min(ga, A - r - 0.2), (i * 360) / x.gemCount);
      else {
        let t = ((i + 0.5) / x.gemCount) * 4 * (ga + gb);
        if (t < 2 * ga) [gx, gy] = [-ga + t, -gb];
        else if ((t -= 2 * ga) < 2 * gb) [gx, gy] = [ga, -gb + t];
        else if ((t -= 2 * gb) < 2 * ga) [gx, gy] = [ga - t, gb];
        else [gx, gy] = [-ga, gb - (t - 2 * ga)];
      }
      s += `<g transform="translate(${f(gx)} ${f(gy)})"><circle r="${r}" fill="${gem}" stroke="${shade(metal, -0.45)}" stroke-width=".16"/><path d="M 0 ${-r} L ${r * 0.45} 0 L 0 ${r} L ${-r * 0.45} 0 Z M ${-r} 0 L 0 ${-r * 0.45} L ${r} 0 L 0 ${r * 0.45} Z" fill="#fff" opacity=".5"/><circle cx="${f(-r * 0.3)}" cy="${f(-r * 0.3)}" r="${f(r * 0.2)}" fill="#fff"/></g>`;
    }
  }

  // dial
  s += outline(bShape, a + 0.3, b + 0.3, `fill="${shade(metal, -0.6)}"`);
  s += `<g clip-path="url(#${u}k)"><rect x="${-a}" y="${-b}" width="${2 * a}" height="${2 * b}" fill="${d.dialFinish === 'mop' ? url('p') : url('d')}"/>`;
  const far = Math.hypot(a, b);
  if (d.dialFinish === 'sunburst') for (let i = 0; i < 180; i++) { const [p, q] = at(far, i * 2); s += `<path d="M 0 0 L ${p} ${q}" stroke="${Math.cos(rad(i * 4 - 80)) > 0 ? '#fff' : '#000'}" stroke-width=".3" opacity="${f(Math.abs(Math.cos(rad(i * 4 - 80))) * 0.11 + (i % 3) * 0.012)}"/>`; }
  if (d.dialFinish === 'guilloche') {
    for (let i = 0; i < 48; i++) { const [p, q] = at(a * 0.28, i * 7.5); s += `<circle cx="${p}" cy="${q}" r="${f(a * 0.44)}" fill="none" stroke="${ink}" stroke-width=".055" opacity=".36"/>`; }
    s += `<circle r="${f(a * 0.74)}" fill="none" stroke="${ink}" stroke-width=".18" opacity=".45"/>`;
  }
  if (d.dialFinish === 'meteorite') for (let i = -14; i <= 14; i++) for (const tilt of [34, -27, 78]) s += `<path d="M ${f(i * far * 0.075)} ${-far} v ${2 * far}" transform="rotate(${tilt})" stroke="${(i + tilt) % 3 ? '#fff' : '#000'}" stroke-width="${f(0.08 + Math.abs((i * 7 + tilt) % 5) * 0.07)}" opacity=".13"/>`;
  s += '</g>';

  // minute track and indices
  const occupied = new Set(c.subdials);
  if (c.datePos && d.dateWindow) occupied.add(c.datePos);
  if (c.complications.includes('openheart')) occupied.add(9);
  for (let i = 0; i < 60; i++) {
    const e = edge(i * 6), [p, q] = at(e - 0.5, i * 6), [r, t] = at(e - (i % 5 ? 1.1 : 1.6), i * 6);
    s += `<path d="M ${p} ${q} L ${r} ${t}" stroke="${ink}" stroke-width="${i % 5 ? 0.09 : 0.2}" opacity=".75"/>`;
  }
  const roman = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
  const numberInk = d.handColor === 'gold' && dark ? '#e0c27a' : ink;
  for (let h = 0; h < 12; h++) {
    if (d.markers === 'none' || occupied.has(h || 12)) continue;
    const deg = h * 30, e = edge(deg), corner = shaped ? Math.min(e, Math.hypot(a, b) * 0.78) : e;
    if (d.markers === 'arabic' || d.markers === 'roman') {
      const [tx, ty] = at(corner - (d.markers === 'roman' ? 3.1 : 3.4), deg);
      s += `<text x="${tx}" y="${ty}" fill="${numberInk}" font-size="${f(a * (d.markers === 'roman' ? 0.165 : 0.2))}" font-family="'Cormorant Garamond', Garamond, serif" font-weight="600" text-anchor="middle" dominant-baseline="central">${d.markers === 'roman' ? roman[h] : h || 12}</text>`;
    } else if (d.markers === 'dots' && h % 3) {
      const [tx, ty] = at(corner - 2.9, deg);
      s += `<circle cx="${tx}" cy="${ty}" r="${f(a * 0.065)}" fill="${lume ?? '#eee'}" stroke="${url('g')}" stroke-width=".28"/>`;
    } else {
      const length = d.markers === 'dots' ? a * 0.19 : a * 0.2, w = h === 0 ? 0.62 : 0.34, top = -(corner - 2);
      const bars = h === 0 ? [-0.8, 0.8] : [0];
      for (const off of bars) s += `<g transform="rotate(${deg})"><path d="M ${off - w} ${f(top)} h ${w * 2} v ${f(length)} l ${-w} .45 l ${-w} -.45 Z" fill="${url('g')}"/><path d="M ${off} ${f(top + 0.25)} v ${f(length - 0.35)}" stroke="${index}" stroke-width="${f(w * 0.75)}"/></g>`;
    }
  }

  // features fixed by the calibre
  const inner = Math.min(c.movementD / 2, a) * 0.56;
  for (const pos of c.subdials) {
    const [px, py] = at(shaped && pos === 6 ? b * 0.52 : inner, pos * 30), r = Math.min(a * 0.27, inner * 0.62);
    s += `<g transform="translate(${px} ${py})"><circle r="${f(r)}" fill="${shade(d.dialColor, dark ? 0.09 : -0.07)}" stroke="${url('g')}" stroke-width=".22"/>`;
    for (let i = 1; i < 10; i++) s += `<circle r="${f((r * i) / 10)}" fill="none" stroke="${ink}" stroke-width=".04" opacity=".22"/>`;
    for (let i = 0; i < 12; i++) s += `<path d="M 0 ${f(-r + 0.2)} v ${i % 3 ? 0.45 : 0.9}" transform="rotate(${i * 30})" stroke="${ink}" stroke-width=".12"/>`;
    s += `<path d="M 0 ${f(r * 0.22)} V ${f(-r * 0.8)}" transform="rotate(${pos * 40})" stroke="${HANDS[d.handColor]}" stroke-width=".28"/><circle r=".35" fill="${url('g')}"/></g>`;
  }
  if (c.complications.includes('openheart')) {
    const [px, py] = at(inner, 270), r = a * 0.25;
    s += `<g transform="translate(${px} ${py})"><circle r="${f(r)}" fill="#14120f" stroke="${url('g')}" stroke-width=".7"/><circle r="${f(r * 0.72)}" fill="none" stroke="#cfa94f" stroke-width=".55"/>${[0, 60, 120].map((t) => `<path d="M ${f(-r * 0.72)} 0 h ${f(r * 1.44)}" transform="rotate(${t})" stroke="#cfa94f" stroke-width=".22"/>`).join('')}<circle r="${f(r * 0.2)}" fill="#a3243c"/></g>`;
  }
  if (c.datePos && d.dateWindow) {
    const dx = f(Math.min(c.movementD / 2 - 3.2, a - 3.2));
    s += `<rect x="${f(dx - 1.7)}" y="-1.45" width="3.4" height="2.9" rx=".15" fill="#f7f4ec" stroke="${url('g')}" stroke-width=".38"/><text x="${dx}" y=".08" font-size="2.05" font-family="Jost, Futura, sans-serif" text-anchor="middle" dominant-baseline="central" fill="#17181b">24</text>`;
  }

  // hands at ten past ten
  const tone = HANDS[d.handColor], reach = Math.min(a, b);
  const hand = (deg, length, width, hour) => {
    let p;
    const st = d.handStyle;
    if (st === 'dauphine') p = `M 0 ${-length} L ${width} 0 L 0 ${length * 0.15} L ${-width} 0 Z`;
    else if (st === 'sword') p = `M ${-width * 0.45} 2 L ${-width * 0.95} ${-length * 0.74} L 0 ${-length} L ${width * 0.95} ${-length * 0.74} L ${width * 0.45} 2 Z`;
    else if (st === 'leaf') p = `M -.18 2.4 C ${-width * 0.3} ${-length * 0.18} ${-width * 1.7} ${-length * 0.45} 0 ${-length} C ${width * 1.7} ${-length * 0.45} ${width * 0.3} ${-length * 0.18} .18 2.4 Z`;
    else if (st === 'mercedes' && hour) p = `M -.45 2.4 V ${-length} h .9 V 2.4 Z`;
    else p = `M ${-width * 0.55} 2.6 L ${-width * 0.4} ${-length} h ${width * 0.8} L ${width * 0.55} 2.6 Z`;
    let g = `<g transform="rotate(${deg})"><path d="${p}" transform="translate(.35 .45)" fill="#000" opacity=".28"/><path d="${p}" fill="${tone}"/><path d="M 0 ${-length} V 1.6" stroke="${shade(tone, d.handColor === 'black' ? 0.35 : -0.3)}" stroke-width=".09"/><path d="M -.12 ${-length * 0.9} L ${-width * 0.35} 0" stroke="#fff" stroke-width=".14" opacity=".5"/>`;
    if (st === 'mercedes' && hour) g += `<circle cy="${-length * 0.66}" r="${width * 1.45}" fill="${lume ?? tone}" stroke="${tone}" stroke-width=".35"/>${[0, 120, 240].map((t) => `<path d="M 0 ${-length * 0.66} v ${-width * 1.45}" transform="rotate(${t} 0 ${-length * 0.66})" stroke="${tone}" stroke-width=".28"/>`).join('')}`;
    else if (lume && ['baton', 'sword', 'mercedes'].includes(st)) g += `<path d="M 0 ${-length * 0.82} v ${length * 0.52}" stroke="${lume}" stroke-width="${width * 0.55}"/>`;
    return `${g}</g>`;
  };
  if (c.complications.includes('gmt')) s += `<g transform="rotate(128)"><path d="M -.16 2 V ${-reach * 0.76} h .32 V 2 Z M -1 ${-reach * 0.72} h 2 L 0 ${-reach * 0.86} Z" fill="#d5572b"/></g>`;
  s += hand(-55, reach * 0.55, 0.95, true) + hand(60, reach * 0.82, 0.72, false);
  if (!c.complications.includes('smallseconds')) {
    const sc = c.complications.includes('chrono') ? '#c8452a' : tone;
    s += `<g transform="rotate(212)"><path d="M 0 4 V ${f(-reach * 0.88)}" stroke="${sc}" stroke-width=".17"/><circle cy="2.9" r=".55" fill="${sc}"/></g>`;
  }
  s += `<circle r="1.05" fill="${url('g')}"/><circle r=".38" fill="#2b2b2f"/>`;
  s += outline(bShape, a, b, `fill="${url('c')}" stroke="#000" stroke-opacity=".35" stroke-width=".25"`);
  if (d.crystalShape !== 'flat') s += outline(bShape, a - (d.crystalShape === 'box' ? 0.55 : 1.1), b - (d.crystalShape === 'box' ? 0.55 : 1.1), `fill="none" stroke="#fff" stroke-opacity="${d.crystalShape === 'box' ? 0.22 : 0.1}" stroke-width="${d.crystalShape === 'box' ? 0.5 : 0.9}"`);
  return `${s}</svg>`;
}

/** Cross-section: the stack that produces the case thickness. */
export function renderSide(design) {
  const d = normalize(design), x = derive(d), c = x.caliber;
  const R = d.caseDiameter / 2, T = x.thickness, metal = caseColor(d);
  const fills = { back: '#77797f', movement: '#c9a75d', dial: d.dialColor, hands: 'none', bezel: metal, crystal: '#a9d3e6' };
  let y = T;
  let s = `<svg viewBox="${-R - 3} -2 ${2 * R + 22} ${f(T + 4)}" role="img" aria-label="Cross-section to scale" xmlns="http://www.w3.org/2000/svg">`;
  for (const layer of x.stack) {
    y -= layer.mm;
    const w = layer.key === 'movement' ? c.movementD : layer.key === 'back' ? d.caseDiameter - 1 : layer.key === 'bezel' ? d.caseDiameter - 0.9 : x.dialD;
    s += `<rect x="${f(-w / 2)}" y="${f(y)}" width="${f(w)}" height="${layer.mm}" fill="${fills[layer.key]}" opacity="${layer.key === 'crystal' ? 0.45 : 1}" stroke="#ffffff55" stroke-width=".07"/>`;
  }
  const wallTop = x.stack.at(-1).mm; // walls stop where the crystal begins
  for (const sx of [-1, 1]) s += `<rect x="${f(sx === 1 ? R - x.wall : -R)}" y="${wallTop}" width="${x.wall}" height="${f(T - wallTop - 0.4)}" rx=".4" fill="${metal}"/>`;
  s += `<g stroke="#c8a96a" stroke-width=".16" fill="#d9d2c2"><path d="M ${R + 2.5} 0 v ${T} M ${R + 1.5} 0 h 2 M ${R + 1.5} ${T} h 2"/><text x="${R + 4.5}" y="${T / 2}" stroke="none" font-size="2.4" font-family="Jost, Futura, sans-serif" dominant-baseline="central">${T} mm</text></g></svg>`;
  return s;
}
