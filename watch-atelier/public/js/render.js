// SVG renderers. 1 SVG unit = 1 mm, so both views are true to scale.
import { CASE_MATERIALS, GEMS } from './catalog.js';
import { derive, normalize } from './engine.js';

const f = (n) => Math.round(n * 100) / 100;
const polar = (r, deg) => [f(r * Math.sin((deg * Math.PI) / 180)), f(-r * Math.cos((deg * Math.PI) / 180))];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const shade = (hex, amt) => {
  const n = parseInt(hex.slice(1), 16);
  const ch = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(amt > 0 ? v + (255 - v) * amt : v * (1 + amt)));
  return `#${ch.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
};
const luma = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
};

const HAND_COLORS = { silver: '#e4e6ea', gold: '#d9b45b', black: '#141416', blued: '#2b4f9e', white: '#f7f6f0' };
const BEZEL_COLORS = { black: '#121316', blue: '#173a73', green: '#17452f' };
const LUME = { none: null, c3: '#d9eebc', bgw9: '#d6f1f4' };

function caseColor(d) {
  if (d.coating === 'dlc-black') return '#2a2b2e';
  if (d.coating === 'pvd-gold') return '#cfaa55';
  return CASE_MATERIALS[d.caseMaterial].color;
}

function metalGradient(id, color, finish) {
  const k = { polished: 0.55, mixed: 0.38, brushed: 0.22, beadblast: 0.08 }[finish];
  return `<linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="${shade(color, k)}"/><stop offset=".38" stop-color="${color}"/>
    <stop offset=".62" stop-color="${shade(color, -k * 0.7)}"/><stop offset="1" stop-color="${shade(color, k * 0.6)}"/>
  </linearGradient>`;
}

function strap(d, x, color) {
  const w = d.lugWidth, start = x.lugToLug / 2 - 1.6, len = 30;
  const metal = d.strap === 'bracelet' || d.strap === 'milanese';
  const fill = metal ? 'url(#metal)' : d.strapColor;
  const one = (sign) => {
    let g = `<g transform="scale(1 ${sign})">`;
    g += `<path d="M ${-w / 2} ${start} L ${w / 2} ${start} L ${w * 0.43} ${start + len} L ${-w * 0.43} ${start + len} Z" fill="${fill}"/>`;
    if (d.strap === 'bracelet') {
      for (let y = start + 2.5; y < start + len; y += 3.4) g += `<path d="M ${-w / 2} ${f(y)} h ${w}" stroke="${shade(color, -0.45)}" stroke-width=".35"/>`;
      g += `<path d="M ${-w * 0.17} ${start} v ${len} M ${w * 0.17} ${start} v ${len}" stroke="${shade(color, -0.45)}" stroke-width=".35"/>`;
    } else if (d.strap === 'milanese') {
      for (let y = start + 1; y < start + len; y += 0.9) g += `<path d="M ${-w * 0.47} ${f(y)} h ${f(w * 0.94)}" stroke="${shade(color, -0.35)}" stroke-width=".25" stroke-dasharray=".7 .4"/>`;
    } else if (d.strap === 'nato') {
      g += `<path d="M ${-w * 0.2} ${start} v ${len} M ${w * 0.2} ${start} v ${len}" stroke="${shade(d.strapColor, 0.35)}" stroke-width="1.6"/>`;
    } else if (d.strap === 'rubber') {
      for (let y = start + 4; y < start + 16; y += 3) g += `<rect x="${-w * 0.32}" y="${f(y)}" width="${f(w * 0.64)}" height="1.3" rx=".6" fill="${shade(d.strapColor, -0.3)}"/>`;
    } else {
      if (d.strap === 'alligator') {
        for (let y = start + 2, row = 0; y < start + len - 2; y += 3.3, row++) {
          for (let i = 0; i < 3; i++) g += `<rect x="${f(-w * 0.34 + i * w * 0.24 + (row % 2) * 0.6)}" y="${f(y)}" width="${f(w * 0.2)}" height="2.8" rx="1" fill="${shade(d.strapColor, 0.08)}" stroke="${shade(d.strapColor, -0.35)}" stroke-width=".2"/>`;
        }
      }
      g += `<path d="M ${-w / 2 + 1.2} ${start} L ${-w * 0.43 + 1.2} ${start + len} M ${w / 2 - 1.2} ${start} L ${w * 0.43 - 1.2} ${start + len}" stroke="${shade(d.strapColor, 0.45)}" stroke-width=".25" stroke-dasharray="1.1 .8"/>`;
    }
    return `${g}</g>`;
  };
  return one(1) + one(-1);
}

function markers(d, r, ink, lume, c) {
  let out = '';
  const fill = lume || ink;
  const skip = new Set();
  if (c.datePos && d.dateWindow) skip.add(c.datePos);
  c.subdials.forEach((p) => skip.add(p));
  if (c.complications.includes('openheart')) skip.add(9);
  for (let i = 0; i < 60; i++) {
    const [x1, y1] = polar(r * 0.97, i * 6), [x2, y2] = polar(r * (i % 5 ? 0.94 : 0.92), i * 6);
    out += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${ink}" stroke-width="${i % 5 ? 0.12 : 0.28}" opacity=".8"/>`;
  }
  const roman = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
  for (let h = 0; h < 12; h++) {
    if (skip.has(h || 12)) continue;
    const a = h * 30;
    if (d.markers === 'arabic' || d.markers === 'roman') {
      const [x, y] = polar(r * 0.77, a);
      const label = d.markers === 'roman' ? roman[h] : h || 12;
      out += `<text x="${x}" y="${y}" fill="${ink}" font-size="${f(r * (d.markers === 'roman' ? 0.14 : 0.17))}" font-family="'Frank Ruhl Libre', Georgia, serif" text-anchor="middle" dominant-baseline="central">${label}</text>`;
    } else if (d.markers === 'dots') {
      const [x, y] = polar(r * 0.8, a);
      if (h === 0) out += `<path d="M ${-r * 0.09} ${-r * 0.88} h ${r * 0.18} l ${-r * 0.09} ${r * 0.17} Z" fill="${fill}" stroke="#aaa" stroke-width=".25"/>`;
      else if (h % 3 === 0) out += `<rect x="-.8" y="${f(-r * 0.89)}" width="1.6" height="${f(r * 0.19)}" transform="rotate(${a})" fill="${fill}" stroke="#aaa" stroke-width=".25"/>`;
      else out += `<circle cx="${x}" cy="${y}" r="${f(r * 0.062)}" fill="${fill}" stroke="#aaa" stroke-width=".25"/>`;
    } else {
      out += `<rect x="${h === 0 ? -1 : -0.45}" y="${f(-r * 0.89)}" width="${h === 0 ? 2 : 0.9}" height="${f(r * 0.17)}" rx=".2" transform="rotate(${a})" fill="${fill}" stroke="${shade(ink, 0.2)}" stroke-width=".15"/>`;
    }
  }
  return out;
}

function hand(style, len, width, color, lume, angle, isHour) {
  const tail = len * 0.16;
  let body;
  if (style === 'dauphine') body = `<path d="M 0 ${-len} L ${width} 0 L 0 ${tail} L ${-width} 0 Z"/><path d="M 0 ${-len} L ${width} 0 L 0 ${tail} Z" opacity=".25" fill="#000"/>`;
  else if (style === 'sword') body = `<path d="M ${-width * 0.45} ${tail} L ${-width} ${-len * 0.72} L 0 ${-len} L ${width} ${-len * 0.72} L ${width * 0.45} ${tail} Z"/>`;
  else if (style === 'leaf') body = `<path d="M -.2 ${tail} Q ${-width * 1.6} ${-len * 0.45} 0 ${-len} Q ${width * 1.6} ${-len * 0.45} .2 ${tail} Z"/>`;
  else if (style === 'mercedes' && isHour) body = `<path d="M -.5 ${tail} V ${-len} h 1 V ${tail} Z"/><circle cy="${-len * 0.68}" r="${width * 1.5}"/>`;
  else body = `<rect x="${-width * 0.6}" y="${-len}" width="${width * 1.2}" height="${len + tail}" rx=".3"/>`;
  let lumeMark = '';
  if (lume && ['baton', 'sword', 'mercedes'].includes(style)) {
    lumeMark = style === 'mercedes' && isHour
      ? `<circle cy="${-len * 0.68}" r="${width * 1.1}" fill="${lume}"/><path d="M 0 ${-len * 0.68} v ${-width * 1.1} M 0 ${-len * 0.68} l ${width} ${width * 0.6} M 0 ${-len * 0.68} l ${-width} ${width * 0.6}" stroke="${color}" stroke-width=".25"/>`
      : `<rect x="${-width * 0.3}" y="${-len * 0.82}" width="${width * 0.6}" height="${len * 0.55}" fill="${lume}"/>`;
  }
  return `<g transform="rotate(${angle})" fill="${color}">${body}${lumeMark}</g>`;
}

export function renderTop(design) {
  const d = normalize(design), x = derive(d), c = x.caliber;
  const color = caseColor(d);
  const R = d.caseDiameter / 2, dialR = x.dialD / 2;
  const ink = luma(d.dialColor) > 0.55 ? '#17181b' : '#eeece6';
  const lume = LUME[d.lume];
  const lug = x.lugToLug / 2, lw = d.lugWidth / 2;
  const dialFill = d.dialFinish === 'mop' ? 'url(#mop)' : d.dialFinish === 'sunburst' ? 'url(#sun)' : d.dialColor;

  let s = `<svg viewBox="-31 -46 62 92" role="img" aria-label="תצוגה מלמעלה של השעון" xmlns="http://www.w3.org/2000/svg"><defs>
    ${metalGradient('metal', color, d.caseFinish)}
    <radialGradient id="sun" cx=".35" cy=".3" r=".85"><stop offset="0" stop-color="${shade(d.dialColor, 0.32)}"/><stop offset=".55" stop-color="${d.dialColor}"/><stop offset="1" stop-color="${shade(d.dialColor, -0.45)}"/></radialGradient>
    <linearGradient id="mop" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f7f2ee"/><stop offset=".35" stop-color="#d9ecec"/><stop offset=".65" stop-color="#f1dfe9"/><stop offset="1" stop-color="${d.dialColor}"/></linearGradient>
    <linearGradient id="glare" x1="0" y1="0" x2=".7" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".22"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/></linearGradient>
  </defs>`;
  s += strap(d, x, color);
  // lugs
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    s += `<path transform="scale(${sx} ${sy})" d="M ${lw} ${R * 0.45} L ${lw} ${lug} Q ${lw + 1.6} ${lug + 0.6} ${lw + 2.8} ${lug - 1} L ${Math.min(R * 0.9, lw + 5)} ${R * 0.5} Z" fill="url(#metal)"/>`;
  }
  // crown (and chrono pushers)
  s += `<rect x="${R - 0.6}" y="${d.crown === 'screw-down' ? -3.2 : -2.6}" width="3.6" height="${d.crown === 'screw-down' ? 6.4 : 5.2}" rx=".9" fill="url(#metal)" stroke="${shade(color, -0.4)}" stroke-width=".25"/>`;
  if (c.complications.includes('chrono')) for (const a of [60, 120]) s += `<rect x="-1.6" y="${-R - 2.6}" width="3.2" height="3.4" rx=".6" transform="rotate(${a})" fill="url(#metal)"/>`;
  s += `<circle r="${R}" fill="url(#metal)" stroke="${shade(color, -0.35)}" stroke-width=".3"/>`;

  // bezel
  const bOut = R - 0.45, bMid = (bOut + dialR) / 2;
  if (BEZEL_COLORS[d.bezelColor] && ['dive', 'gmt', 'tachymeter'].includes(d.bezel)) s += `<circle r="${f(bMid)}" fill="none" stroke="${BEZEL_COLORS[d.bezelColor]}" stroke-width="${f(Math.max(bOut - dialR - 0.7, 0.5))}"/>`;
  const bezelInk = BEZEL_COLORS[d.bezelColor] ? '#eceae2' : shade(color, -0.6);
  if (d.bezel === 'fluted') for (let i = 0; i < 90; i++) { const [a, b] = polar(bOut, i * 4), [cx, cy] = polar(dialR + 0.3, i * 4); s += `<line x1="${a}" y1="${b}" x2="${cx}" y2="${cy}" stroke="${shade(color, i % 2 ? 0.6 : -0.4)}" stroke-width=".5"/>`; }
  if (d.bezel === 'dive' || d.bezel === 'gmt') {
    for (let i = 0; i < 12; i++) {
      const [tx, ty] = polar(bMid, i * 30);
      const label = d.bezel === 'gmt' ? (i * 2 || 24) : i * 5;
      s += i === 0 && d.bezel === 'dive'
        ? `<path d="M -1.2 ${-bMid - 1.2} h 2.4 l -1.2 2.3 Z" fill="${lume || bezelInk}"/>`
        : `<text x="${tx}" y="${ty}" fill="${bezelInk}" font-size="2" font-weight="600" font-family="Heebo, Arial" text-anchor="middle" dominant-baseline="central">${label}</text>`;
    }
  }
  if (d.bezel === 'tachymeter') [[500, 43], [240, 90], [160, 135], [120, 180], [90, 240], [70, 309]].forEach(([v, a]) => { const [tx, ty] = polar(bMid, a); s += `<text x="${tx}" y="${ty}" fill="${bezelInk}" font-size="1.7" font-family="Heebo, Arial" text-anchor="middle" dominant-baseline="central">${v}</text>`; });
  if (x.gemCount) for (let i = 0; i < x.gemCount; i++) { const [gx, gy] = polar(R - x.bezelWidth / 2, (i * 360) / x.gemCount); s += `<circle cx="${gx}" cy="${gy}" r="${d.gemSize / 2}" fill="${GEMS[d.gem].color}" stroke="${shade(color, -0.4)}" stroke-width=".18"/><circle cx="${f(gx - d.gemSize * 0.12)}" cy="${f(gy - d.gemSize * 0.12)}" r="${d.gemSize * 0.13}" fill="#fff"/>`; }

  // dial
  s += `<circle r="${dialR}" fill="${dialFill}" stroke="${shade(color, -0.5)}" stroke-width=".4"/>`;
  if (d.dialFinish === 'guilloche') for (let i = 0; i < 36; i++) { const [cx, cy] = polar(dialR * 0.3, i * 10); s += `<circle cx="${cx}" cy="${cy}" r="${f(dialR * 0.42)}" fill="none" stroke="${ink}" stroke-width=".07" opacity=".3"/>`; }
  if (d.dialFinish === 'meteorite') for (let i = -8; i <= 8; i++) { const off = f(i * dialR * 0.13), h = f(Math.sqrt(Math.max(dialR * dialR - off * off, 0)) * 0.85); s += `<line x1="${off}" y1="${-h}" x2="${off}" y2="${h}" transform="rotate(${i % 2 ? 32 : -28})" stroke="${ink}" stroke-width="${i % 3 ? 0.12 : 0.3}" opacity=".22"/>`; }

  // movement outline, to show what sits under the dial
  s += `<circle r="${c.movementD / 2}" fill="none" stroke="${ink}" stroke-width=".12" stroke-dasharray=".5 .7" opacity=".28"/>`;
  s += markers(d, dialR, ink, lume, c);
  // positions fixed by the caliber
  const inner = Math.min(c.movementD / 2, dialR) * 0.52;
  for (const pos of c.subdials) {
    const [sx, sy] = polar(inner, pos * 30), sr = Math.min(dialR * 0.24, inner * 0.6);
    s += `<circle cx="${sx}" cy="${sy}" r="${f(sr)}" fill="${shade(d.dialColor, luma(d.dialColor) > 0.55 ? -0.07 : 0.1)}" stroke="${ink}" stroke-width=".2"/><line x1="${sx}" y1="${sy}" x2="${sx}" y2="${f(sy - sr * 0.85)}" stroke="${ink}" stroke-width=".3"/>`;
  }
  if (c.complications.includes('openheart')) {
    const [sx, sy] = polar(inner, 270);
    s += `<circle cx="${sx}" cy="${sy}" r="${f(dialR * 0.22)}" fill="#2a2620" stroke="url(#metal)" stroke-width=".8"/><circle cx="${sx}" cy="${sy}" r="${f(dialR * 0.14)}" fill="none" stroke="#d9b45b" stroke-width=".5"/><path d="M ${sx - dialR * 0.14} ${sy} h ${dialR * 0.28} M ${sx} ${sy - dialR * 0.14} v ${dialR * 0.28}" stroke="#d9b45b" stroke-width=".25"/>`;
  }
  if (c.datePos && d.dateWindow) {
    const dx = f(Math.min(c.movementD / 2 - 3.2, dialR - 3.2));
    s += `<rect x="${f(dx - 1.6)}" y="-1.5" width="3.4" height="3" fill="#f6f4ee" stroke="${shade(color, -0.2)}" stroke-width=".3"/><text x="${f(dx + 0.1)}" y=".1" font-size="2.1" font-family="Heebo, Arial" text-anchor="middle" dominant-baseline="central" fill="#17181b">24</text>`;
  }
  // hands at 10:10
  const hc = HAND_COLORS[d.handColor];
  if (c.complications.includes('gmt')) s += `<g transform="rotate(125)"><path d="M -.18 2 V ${-dialR * 0.78} h .36 V 2 Z" fill="#d9542c"/><path d="M -1.1 ${-dialR * 0.74} h 2.2 L 0 ${-dialR * 0.88} Z" fill="#d9542c"/></g>`;
  s += hand(d.handStyle, dialR * 0.55, 1.05, hc, lume, -55, true);
  s += hand(d.handStyle, dialR * 0.83, 0.8, hc, lume, 60, false);
  if (c.complications.includes('smallseconds')) s += '';
  else s += `<g transform="rotate(210)"><line y1="3" y2="${-dialR * 0.88}" stroke="${c.complications.includes('chrono') ? '#d9542c' : hc}" stroke-width=".22"/></g>`;
  s += `<circle r="1.1" fill="${hc}"/><circle r=".4" fill="#333"/>`;
  s += `<circle r="${dialR}" fill="url(#glare)" pointer-events="none"/></svg>`;
  return s;
}

/** Cross-section: the stack that produces the case thickness. */
export function renderSide(design) {
  const d = normalize(design), x = derive(d), c = x.caliber;
  const R = d.caseDiameter / 2, T = x.thickness;
  const fills = { back: '#8d8f94', movement: '#d9b45b', dial: d.dialColor, hands: 'none', bezel: caseColor(d), crystal: '#bfe0ee' };
  let y = T, s = `<svg viewBox="${-R - 3} -1.5 ${2 * R + 17} ${f(T + 3)}" role="img" aria-label="חתך צד בקנה מידה" xmlns="http://www.w3.org/2000/svg">`;
  for (const layer of x.stack) {
    y -= layer.mm;
    const w = layer.key === 'movement' ? c.movementD : layer.key === 'back' ? d.caseDiameter - 1 : layer.key === 'bezel' ? d.caseDiameter - 0.9 : x.dialD;
    s += `<rect x="${f(-w / 2)}" y="${f(y)}" width="${f(w)}" height="${layer.mm}" fill="${fills[layer.key]}" opacity="${layer.key === 'crystal' ? 0.55 : 1}" stroke="#ffffff55" stroke-width=".08"/>`;
    if (layer.key === 'movement' || layer.key === 'crystal') s += `<text x="0" y="${f(y + layer.mm / 2)}" font-size="${Math.min(1.5, layer.mm * 0.7)}" text-anchor="middle" dominant-baseline="central" fill="#111" font-family="Heebo, Arial">${esc(layer.label)} ${layer.mm}</text>`;
  }
  const wallTop = x.stack.at(-1).mm; // walls stop where the crystal begins
  for (const sx of [-1, 1]) s += `<rect x="${f(sx === 1 ? R - x.wall : -R)}" y="${f(wallTop)}" width="${x.wall}" height="${f(T - wallTop - 0.4)}" rx=".4" fill="${caseColor(d)}"/>`;
  s += `<g stroke="#c9a45c" stroke-width=".18" fill="#e8e2d4"><path d="M ${R + 2.5} 0 v ${T} M ${R + 1.5} 0 h 2 M ${R + 1.5} ${T} h 2"/><text x="${R + 4}" y="${T / 2}" stroke="none" font-size="2" font-family="Heebo, Arial" dominant-baseline="central" direction="ltr">${T} mm</text></g></svg>`;
  return s;
}
