// Drawings of the client's own words and marks: on the front drawing, and the Back and Side views.
// One user unit is one millimetre. The client's text never enters the markup as text: it is carried as
// hexadecimal code points in a data-t attribute and set as a text node by fillUserText (ui/dom.js calls it),
// unless `inline` is asked for a drawing that is shown as an image (then it is escaped).
import { CASE_MATERIALS, SYMBOLS } from './catalog.js';
import { normalize, derive } from './engine.js';

const f = (n) => Math.round(n * 100) / 100;
const rad = (deg) => (deg * Math.PI) / 180;
const rgb = (hex) => { const n = parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const mix = (from, to, t) => { const a = rgb(from), b = rgb(to); return `#${a.map((v, i) => Math.round(v + (b[i] - v) * t).toString(16).padStart(2, '0')).join('')}`; };
const luma = (hex) => { const [r, g, b] = rgb(hex); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; };
const stops = (list) => list.map(([o, col, op]) => `<stop offset="${o}" stop-color="${col}"${op == null ? '' : ` stop-opacity="${op}"`}/>`).join('');
const SANS = "'Hanken Grotesk', Futura, sans-serif";
const SERIF = "Newsreader, 'Frank Ruhl Libre', Garamond, serif";
/** The three letterings. There is no script typeface on the site, so "script" is the italic of the house serif. */
export const LETTERING = {
  block: { family: SANS, weight: 600, style: 'normal', spacing: 0.06 },
  serif: { family: SERIF, weight: 500, style: 'normal', spacing: 0.02 },
  script: { family: SERIF, weight: 500, style: 'italic', spacing: 0 },
};
const TONE = { silver: '#d5d8de', gilt: '#d8b566', black: '#1c1c22', white: '#f4f2ea', blue: '#27479c' };
const BRIDGE = { rhodium: '#bfc3ca', gilt: '#cfa95a', rose: '#d0957a', black: '#3a3c44', blue: '#2a4a98' };
const caseColor = (d) => (d.coating === 'dlc-black' ? '#2c2d32' : d.coating === 'pvd-gold' ? '#d2ad58' : d.coating === 'pvd-rose' ? '#d49a7a' : CASE_MATERIALS[d.caseMaterial].color);

const hex = (text) => [...String(text)].map((ch) => ch.codePointAt(0).toString(16)).join('-');
const esc = (text) => String(text).replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
/** Put the client's words into a drawing as text nodes. Safe to call on any element. */
export function fillUserText(root) {
  for (const node of root?.querySelectorAll?.('[data-t]') ?? []) {
    node.textContent = String.fromCodePoint(...node.getAttribute('data-t').split('-').map((h) => { const n = parseInt(h, 16); return n > 31 && n < 0x110000 ? n : 32; }));
  }
  return root;
}
/** The same drawing with the client's words written in (escaped), for a drawing that is shown as an image and never parsed into the page. */
export const inlineUserText = (markup) => String(markup).replace(/ data-t="([0-9a-f-]+)">/g, (_, h) => `>${esc(String.fromCodePoint(...h.split('-').map((c) => parseInt(c, 16))))}`);
/** The client's words of a drawing made by this file, read back from the markup (for tests and for the sheet). */
export const userTexts = (markup) => [...String(markup).matchAll(/data-t="([0-9a-f-]+)"/g)].map((m) => String.fromCodePoint(...m[1].split('-').map((h) => parseInt(h, 16))));

let serial = 0;
/**
 * One mark as markup, centred on (x, y).
 * @param p a placement from derive(d).personal.marks (kind, text, symbol, font, letter, w, h)
 * @param o { x, y, fill, lip (a light edge for cut metal, or null), shadow (for applied metal), arc: {r, top, cx, cy}, image, inline, id }
 */
export function glyph(p, o) {
  const { x, y, fill, lip = null, shadow = false, arc = null, inline = false } = o;
  const id = o.id ?? `pm${++serial}`;
  let defs = '', body = '';
  const layers = (make) => (lip ? make(lip, 0.07, 0.09, 0.9) : '') + (shadow ? make('#000', 0.12, 0.16, 0.4) : '') + make(fill, 0, 0, 1);
  const textAt = (text, tx, ty, letter, font) => {
    const L = LETTERING[font] ?? LETTERING.serif, size = f(letter / 0.7);
    const attrs = `font-size="${size}" font-family="${L.family}" font-weight="${L.weight}" font-style="${L.style}" letter-spacing="${f(size * L.spacing)}" text-anchor="middle"`;
    const say = inline ? `>${esc(text)}<` : ` data-t="${hex(text)}"><`;
    if (arc) {
      // the baseline is offset so the letters sit centred on the arc's radius
      const cx = arc.cx ?? 0, cy = arc.cy ?? 0, r = arc.r + (arc.top ? -letter / 2 : letter / 2);
      defs += `<path id="${id}a" d="M ${f(cx - r)} ${f(cy)} A ${f(r)} ${f(r)} 0 0 ${arc.top ? 1 : 0} ${f(cx + r)} ${f(cy)}" fill="none"/>`;
      return layers((col, dx, dy, op) => `<text ${attrs} fill="${col}" opacity="${op}"${dx ? ` transform="translate(${dx} ${dy})"` : ''}><textPath href="#${id}a" startOffset="50%"${say}/textPath></text>`);
    }
    return layers((col, dx, dy, op) => `<text x="${f(tx + dx)}" y="${f(ty + dy + letter / 2)}" ${attrs} fill="${col}" opacity="${op}"${say}/text>`);
  };
  if (p.kind === 'text') body = textAt(p.text, x, y, p.letter, p.font);
  else if (p.kind === 'logo') {
    const img = o.image;
    if (img) {
      defs += `<mask id="${id}m" maskUnits="userSpaceOnUse" x="${f(x - p.w / 2)}" y="${f(y - p.h / 2)}" width="${f(p.w)}" height="${f(p.h)}"><image href="${img}" x="${f(x - p.w / 2)}" y="${f(y - p.h / 2)}" width="${f(p.w)}" height="${f(p.h)}" preserveAspectRatio="xMidYMid meet"/></mask>`;
      body = layers((col, dx, dy, op) => `<rect x="${f(x - p.w / 2 + dx)}" y="${f(y - p.h / 2 + dy)}" width="${f(p.w)}" height="${f(p.h)}" fill="${col}" opacity="${op}" mask="url(#${id}m)"${dx ? ` transform="translate(${dx} ${dy})"` : ''}/>`);
      if (lip || shadow) body = `<rect x="${f(x - p.w / 2)}" y="${f(y - p.h / 2)}" width="${f(p.w)}" height="${f(p.h)}" fill="${fill}" mask="url(#${id}m)"/>`;
    }
  } else {
    const sym = SYMBOLS[p.symbol] ?? SYMBOLS.star, k = p.w / 2;
    const shape = (col, dx, dy, op) => `<g transform="translate(${f(x + dx)} ${f(y + dy)}) scale(${f(k)})" opacity="${op}">${sym.d ? `<path d="${sym.d}" fill="${col}" fill-rule="evenodd"/>` : ''}${sym.s ? `<path d="${sym.s}" fill="none" stroke="${col}" stroke-width="${sym.w}" stroke-linecap="round" stroke-linejoin="round"/>` : ''}</g>`;
    body = layers(shape);
    if (p.symbol === 'circle' && p.text) body += textAt(p.text, x, y, p.letter, p.font);
  }
  return { defs, svg: body };
}

/**
 * How one mark looks where it sits: the colour it is filled with, the light edge of cut metal (lip), whether it
 * casts a shadow (applied metal), and the plate under it, if any. Shared by the flat drawing and the 3D model.
 * ctx: { ink, printInk, applied, dialBase, metal }.
 */
export function markLook(d, p, ctx = {}) {
  const metal = ctx.metal ?? caseColor(d), chosen = TONE[p.color], cut = (tone) => ({ fill: chosen ?? mix(tone, '#000000', 0.82), lip: mix(tone, '#ffffff', 0.75), shadow: false });
  if (p.place === 'bridge') { const tone = BRIDGE[d.bridgeColor] ?? BRIDGE.rhodium; return { tone, plate: { kind: 'bridge', w: p.plate.w + 3.2, h: p.plate.h }, ...cut(tone) }; }
  if (p.place === 'plaque') {
    const skel = d.dialFinish === 'skeleton', warm = skel && ['gilt', 'rose'].includes(d.bridgeColor);
    const tone = skel ? (warm ? '#e2e4e9' : '#d8b566') : ctx.applied ?? '#d5d8de';
    return { tone, plate: { kind: 'plaque', w: p.plate.w, h: p.plate.h }, ...(p.technique === 'applied' ? { fill: chosen ?? mix(tone, '#000000', 0.55), lip: null, shadow: true } : { fill: chosen ?? '#17161a', lip: '#ffffff', shadow: false }) };
  }
  if (p.place === 'ring') { const fill = chosen ?? ctx.printInk ?? ctx.ink ?? '#17171c'; return { fill, lip: p.technique === 'engraved' ? (luma(fill) > 0.5 ? '#000000' : '#ffffff') : null, shadow: false }; }
  if (p.place === 'bezel') return { fill: chosen ?? mix(metal, '#000000', 0.78), lip: mix(metal, '#ffffff', 0.8), shadow: false };
  if (['flank', 'crown', 'back', 'rotor'].includes(p.place)) { const ink = p.place === 'rotor' ? { fill: '#33353c', lip: '#ffffff' } : metalInk(d, p.place === 'back'); return { fill: chosen ?? ink.fill, lip: ink.lip, shadow: false }; }
  const ground = ctx.dialBase ?? d.dialColor, applied = ctx.applied ?? '#d5d8de';
  if (p.technique === 'applied') return { fill: chosen ?? applied, lip: null, shadow: true };
  if (p.technique === 'engraved') return { fill: chosen ?? mix(ground, '#000000', luma(ground) > 0.4 ? 0.55 : 0.6), lip: mix(ground, '#ffffff', 0.55), shadow: false };
  return { fill: chosen ?? ctx.ink ?? '#17171c', lip: null, shadow: false };
}

/**
 * The marks that are seen from the front, to be drawn under the hands. `ctx` comes from render.js:
 * { u, ink, printInk, applied (the colour of applied metal on this dial), dialBase, metal, dark, light }.
 */
export function frontMarks(d, x, ctx, { inline = false } = {}) {
  let defs = '', svg = '';
  const metal = ctx.metal ?? caseColor(d);
  for (const p of x.personal.marks) {
    if (!p.ok || p.view !== 'front') continue;
    const id = `${ctx.u}pm${p.index}`, chosen = TONE[p.color], look = markLook(d, p, ctx);
    let g = '', o = { x: p.x, y: p.y, inline, id, image: d.markImage, arc: p.arc };
    if (p.place === 'bridge') {
      const tone = look.tone, w = look.plate.w, h = look.plate.h;
      defs += `<linearGradient id="${id}b" x1="0" y1="0" x2="1" y2="1">${stops([[0, mix(tone, '#ffffff', 0.55)], [0.45, tone], [1, mix(tone, '#000000', 0.38)]])}</linearGradient>`;
      g += `<rect x="${f(p.x - w / 2 + 0.2)}" y="${f(p.y - h / 2 + 0.28)}" width="${f(w)}" height="${f(h)}" rx="${f(h / 2)}" fill="#000" opacity=".45"/>`;
      g += `<rect x="${f(p.x - w / 2)}" y="${f(p.y - h / 2)}" width="${f(w)}" height="${f(h)}" rx="${f(h / 2)}" fill="url(#${id}b)" stroke="${mix(tone, '#ffffff', 0.7)}" stroke-width=".14"/>`;
      if (d.bridgeFinish !== 'polished') for (let i = 1; i < 7; i++) g += `<path d="M ${f(p.x - w / 2 + h / 2)} ${f(p.y - h / 2 + (h * i) / 7)} H ${f(p.x + w / 2 - h / 2)}" stroke="${i % 2 ? '#fff' : '#000'}" stroke-width=".05" opacity=".16"/>`;
      for (const sx of [-1, 1]) { const cx = p.x + sx * (w / 2 - h * 0.42), r = Math.min(0.62, h * 0.24); g += `<circle cx="${f(cx)}" cy="${f(p.y)}" r="${f(r)}" fill="#2b4aa0" stroke="#e8eaf0" stroke-width=".1"/><path d="M ${f(cx - r * 0.7)} ${f(p.y - r * 0.5)} L ${f(cx + r * 0.7)} ${f(p.y + r * 0.5)}" stroke="#0e1a44" stroke-width=".12"/>`; }
      o = { ...o, fill: chosen ?? mix(tone, '#000000', 0.82), lip: mix(tone, '#ffffff', 0.75) };
    } else if (p.place === 'plaque') {
      const tone = look.tone, w = p.plate.w, h = p.plate.h;
      defs += `<linearGradient id="${id}b" x1="0" y1="0" x2="1" y2="1">${stops([[0, '#ffffff'], [0.3, mix(tone, '#ffffff', 0.35)], [0.6, tone], [1, mix(tone, '#000000', 0.35)]])}</linearGradient>`;
      g += `<rect x="${f(p.x - w / 2 + 0.25)}" y="${f(p.y - h / 2 + 0.35)}" width="${f(w)}" height="${f(h)}" rx=".5" fill="#000" opacity=".5"/>`;
      g += `<rect x="${f(p.x - w / 2)}" y="${f(p.y - h / 2)}" width="${f(w)}" height="${f(h)}" rx=".5" fill="url(#${id}b)" stroke="${mix(tone, '#000000', 0.45)}" stroke-width=".1"/>`;
      g += `<rect x="${f(p.x - w / 2 + 0.28)}" y="${f(p.y - h / 2 + 0.28)}" width="${f(w - 0.56)}" height="${f(h - 0.56)}" rx=".3" fill="none" stroke="${mix(tone, '#000000', 0.5)}" stroke-width=".06" opacity=".7"/>`;
      for (const sx of [-1, 1]) { const cx = p.x + sx * (w / 2 - 0.7); g += `<circle cx="${f(cx)}" cy="${f(p.y)}" r=".34" fill="${mix(tone, '#000000', 0.3)}" stroke="#fff" stroke-width=".05"/><path d="M ${f(cx - 0.24)} ${f(p.y - 0.14)} L ${f(cx + 0.24)} ${f(p.y + 0.14)}" stroke="#000" stroke-width=".08" opacity=".7"/>`; }
      o = p.technique === 'applied' ? { ...o, fill: chosen ?? mix(tone, '#000000', 0.55), shadow: true } : { ...o, fill: chosen ?? '#17161a', lip: '#ffffff' };
    } else if (p.place === 'ring') {
      o = { ...o, fill: chosen ?? ctx.printInk ?? ctx.ink };
      if (p.technique === 'engraved') o.lip = luma(o.fill) > 0.5 ? '#000000' : '#ffffff';
    } else if (p.place === 'bezel') {
      // a plain reserve first, so a decorative motif never runs under the mark
      const flat = p.h + 0.5;
      if (d.engravingMotif !== 'none' && d.engravingOn.includes('bezel')) {
        if (p.arc) { const half = (p.w / p.arc.r / 2) * (180 / Math.PI) + 5, a0 = rad(180 - half), a1 = rad(180 + half); g += `<path d="M ${f(p.arc.r * Math.sin(a0))} ${f(-p.arc.r * Math.cos(a0))} A ${f(p.arc.r)} ${f(p.arc.r)} 0 0 1 ${f(p.arc.r * Math.sin(a1))} ${f(-p.arc.r * Math.cos(a1))}" fill="none" stroke="${metal}" stroke-width="${f(flat)}" stroke-linecap="round"/>`; } else g += `<rect x="${f(p.x - p.w / 2 - 0.8)}" y="${f(p.y - flat / 2)}" width="${f(p.w + 1.6)}" height="${f(flat)}" rx="${f(flat / 2)}" fill="${metal}"/>`;
      }
      o = { ...o, fill: chosen ?? mix(metal, '#000000', 0.78), lip: mix(metal, '#ffffff', 0.8) };
    } else {
      // on the dial itself
      const ground = ctx.dialBase ?? d.dialColor, auto = p.technique === 'applied' ? ctx.applied ?? '#d5d8de' : ctx.ink;
      if (p.technique === 'applied') o = { ...o, fill: chosen ?? auto, shadow: true, lip: null };
      else if (p.technique === 'engraved') o = { ...o, fill: chosen ?? mix(ground, '#000000', luma(ground) > 0.4 ? 0.55 : 0.6), lip: mix(ground, '#ffffff', 0.55) };
      else o = { ...o, fill: chosen ?? auto };
    }
    o = { ...o, fill: look.fill, lip: look.lip, shadow: look.shadow };
    const made = glyph(p, o);
    defs += made.defs;
    svg += `<g data-mark="${p.index}" data-place="${p.place}">${g}${made.svg}</g>`;
  }
  return { defs, svg };
}

// ---------- the case, simply, for the Back and Side views ----------
function outlinePath(shape, a, b) {
  if (shape === 'round') return `M 0 ${f(-b)} A ${f(a)} ${f(b)} 0 1 1 0 ${f(b)} A ${f(a)} ${f(b)} 0 1 1 0 ${f(-b)} Z`;
  if (shape === 'tonneau') { const p = (px, py) => `${f(px * a)} ${f(py * b)}`; return `M ${p(-0.78, -0.97)} C ${p(-0.26, -1.01)} ${p(0.26, -1.01)} ${p(0.78, -0.97)} C ${p(1.08, -0.5)} ${p(1.08, 0.5)} ${p(0.78, 0.97)} C ${p(0.26, 1.01)} ${p(-0.26, 1.01)} ${p(-0.78, 0.97)} C ${p(-1.08, -0.5)} ${p(-1.08, 0.5)} ${p(-0.78, -0.97)} Z`; }
  const r = Math.max(0.3, Math.min(a, b) * ({ cushion: 0.42, square: 0.2, rectangular: 0.14 }[shape] ?? 0.2));
  return `M ${f(-a + r)} ${f(-b)} H ${f(a - r)} Q ${f(a)} ${f(-b)} ${f(a)} ${f(-b + r)} V ${f(b - r)} Q ${f(a)} ${f(b)} ${f(a - r)} ${f(b)} H ${f(-a + r)} Q ${f(-a)} ${f(b)} ${f(-a)} ${f(b - r)} V ${f(-b + r)} Q ${f(-a)} ${f(-b)} ${f(-a + r)} ${f(-b)} Z`;
}
const metalDefs = (u, metal, d) => {
  const hi = mix(metal, '#ffffff', 0.6), lo = mix(metal, '#000000', 0.45), flat = d.caseFinish === 'beadblast';
  return `<linearGradient id="${u}m" x1="0" y1="0" x2="1" y2="1">${stops(flat ? [[0, mix(metal, '#ffffff', 0.25)], [1, mix(metal, '#000000', 0.3)]] : [[0, hi], [0.3, metal], [0.55, lo], [0.72, mix(metal, '#ffffff', 0.4)], [1, lo]])}</linearGradient>
  <linearGradient id="${u}v" x1="0" y1="0" x2="0" y2="1">${stops([[0, hi], [0.25, metal], [0.6, lo], [0.82, mix(metal, '#ffffff', 0.3)], [1, mix(metal, '#000000', 0.6)]])}</linearGradient>
  <radialGradient id="${u}p" cx=".38" cy=".32" r=".9">${stops([[0, mix(metal, '#ffffff', 0.5)], [0.5, metal], [1, mix(metal, '#000000', 0.35)]])}</radialGradient>`;
};
const cutInk = (metal) => ({ fill: mix(metal, '#000000', luma(metal) < 0.3 ? -0 : 0.8), lip: mix(metal, '#ffffff', 0.85) });
const inkOn = (metal) => (luma(metal) < 0.3 ? { fill: '#c9ccd4', lip: '#000000' } : cutInk(metal));

/** Where each of the client's words and marks sits on the back, in mm from its centre (y down, seen from behind). */
export function backItems(d, x) {
  const P = x.personal, fr = P.frame, back = P.back, rr = fr.rr, out = [];
  const marks = P.marks.filter((p) => p.ok && p.place === 'back');
  if (back.on && back.ok) {
    if (fr.display) out.push({ text: back.text, y: 0, h: back.h, font: back.font, arc: { r: back.rm, top: true } });
    else if (back.layout === 'arc') {
      const r = rr * 0.57;
      out.push({ text: back.lines[0], y: 0, h: back.h, font: back.font, arc: { r, top: true } });
      if (back.lines[1]) out.push({ text: back.lines[1], y: 0, h: back.h, font: back.font, arc: { r, top: false } });
      if (back.lines[2]) out.push({ text: back.lines[2], y: marks.length ? rr * 0.2 : 0, h: back.h, font: back.font, arc: null });
    } else {
      const gap = back.h * 1.75, y0 = (marks.length ? rr * 0.16 : 0) - ((back.lines.length - 1) * gap) / 2;
      back.lines.forEach((t, i) => out.push({ text: t, y: y0 + i * gap, h: back.h, font: back.font, arc: null }));
    }
  }
  for (const p of marks) {
    const y = fr.display ? p.y : !(back.on && back.ok) ? 0 : back.layout === 'arc' ? (back.lines[2] ? -rr * 0.14 : 0) : -(back.lines.length - 1) * back.h * 0.875 - p.h / 2 - back.h * 1.4 + rr * 0.16;
    out.push({ p, y, arc: p.kind === 'text' ? p.arc : null });
  }
  return out;
}
/** The colours of the metal the case and back are cut in, for a mark drawn on them. */
export const metalInk = (d, back = false) => inkOn(back && d.caseMaterial === 'bronze' ? '#c4c6c8' : caseColor(d));
/** The watch from behind: the caseback, its fixing, and every word and mark that is on it, exactly as written. */
export function renderBack(design, { inline = false } = {}) {
  const d = normalize(design), x = derive(d), P = x.personal, fr = P.frame, c = x.caliber, u = `b${++serial}`;
  const A = fr.A, B = fr.B, metal = caseColor(d);
  const backMetal = d.caseMaterial === 'bronze' ? '#c4c6c8' : metal;
  const ink = inkOn(backMetal);
  const lug = x.lugToLug / 2, lw = d.lugWidth / 2;
  let defs = metalDefs(u, metal, d) + `<radialGradient id="${u}q" cx=".38" cy=".32" r=".9">${stops([[0, mix(backMetal, '#ffffff', 0.45)], [0.5, backMetal], [1, mix(backMetal, '#000000', 0.32)]])}</radialGradient>`;
  let s = '';
  // strap, seen from its lining
  const lining = mix(d.strapColor, '#000000', 0.35), metalBand = ['bracelet', 'milanese'].includes(d.strap);
  for (const up of [-1, 1]) s += `<rect x="${f(-lw)}" y="${f(up < 0 ? -48 : B - 4)}" width="${f(2 * lw)}" height="${f(48 - B + 4)}" fill="${metalBand ? `url(#${u}m)` : lining}" stroke="#000" stroke-opacity=".4" stroke-width=".15"/>`;
  // lugs
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) s += `<path d="M ${f(sx * (lw + 0.2))} ${f(sy * B * 0.55)} L ${f(sx * (lw + 0.2))} ${f(sy * lug)} Q ${f(sx * (lw + 1.4))} ${f(sy * (lug + 0.7))} ${f(sx * (lw + 2.5))} ${f(sy * lug)} L ${f(sx * Math.min(A * 0.86, lw + 4.2))} ${f(sy * B * 0.5)} Z" fill="url(#${u}m)" stroke="#000" stroke-opacity=".45" stroke-width=".12"/>`;
  // crown, mirrored: from behind, 3 o'clock is on the left
  const cr = fr.crownR, crownAt = d.crownPosition;
  const crown = (tx, ty, rot) => `<g transform="translate(${f(tx)} ${f(ty)}) rotate(${rot})"><rect x="-.3" y="${f(-cr * 0.5)}" width="1.2" height="${f(cr)}" fill="${mix(metal, '#000000', 0.4)}"/><rect x=".8" y="${f(-cr)}" width="3" height="${f(2 * cr)}" rx=".7" fill="url(#${u}v)" stroke="#000" stroke-opacity=".5" stroke-width=".1"/>${[...Array(7)].map((_, i) => `<path d="M 1.1 ${f(-cr + (2 * cr * (i + 0.5)) / 7)} h 2.4" stroke="#000" stroke-opacity=".35" stroke-width=".1"/>`).join('')}</g>`;
  s += crownAt === '12' ? crown(0, -B, -90) : crownAt === '4' ? crown(-A * Math.cos(rad(30)), A * Math.sin(rad(30)), 150) : crown(-A, 0, 180);
  // case and back plate
  s += `<path d="${outlinePath(d.caseShape, A, B)}" fill="url(#${u}m)" stroke="#000" stroke-opacity=".55" stroke-width=".16"/>`;
  s += `<path d="${outlinePath(d.caseShape, A - 1.6, B - 1.6)}" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width=".12"/>`;
  const pA = A - 3.1, pB = B - 3.1, round = d.caseShape === 'round';
  s += `<path d="${outlinePath(d.caseShape, pA + 1.1, pB + 1.1)}" fill="${mix(backMetal, '#000000', 0.25)}" stroke="#000" stroke-opacity=".5" stroke-width=".1"/>`;
  s += `<path d="${outlinePath(d.caseShape, pA, pB)}" fill="url(#${u}q)" stroke="#000" stroke-opacity=".4" stroke-width=".1"/>`;
  // fixing: six key notches on a round screw-down back, screws on a shaped one
  if (round) for (let i = 0; i < 6; i++) s += `<rect x="-1" y="${f(-pA - 0.95)}" width="2" height=".8" rx=".15" transform="rotate(${i * 60 + 30})" fill="${mix(backMetal, '#000000', 0.6)}"/>`;
  else for (const sy of B > A * 1.1 ? [-1, 0, 1] : [-1, 1]) for (const sx of [-1, 1]) { const px = sx * (pA - 1.5), py = sy * (pB - 1.5); s += `<circle cx="${f(px)}" cy="${f(py)}" r=".8" fill="${mix(backMetal, '#000000', 0.3)}" stroke="#fff" stroke-opacity=".5" stroke-width=".08"/><path d="M ${f(px - 0.55)} ${f(py - 0.2)} L ${f(px + 0.55)} ${f(py + 0.2)}" stroke="#000" stroke-width=".16"/>`; }

  const back = P.back, small = Math.min(1.0, fr.rr * 0.085);
  const facts = `${x.material.name.toUpperCase()} \u00b7 WATER RESISTANT ${d.waterResistance} M`;
  const own = (p, o) => { const made = glyph(p, { inline, ...o }); defs += made.defs; return made.svg; };
  const line = (text, y, h, font, extra = {}) => own({ kind: 'text', text, font, letter: h }, { x: 0, y, ...ink, ...extra });
  if (fr.display) {
    // the glass, the movement behind it, and the metal ring that carries the words
    const w = fr.windowR, auto = c.type === 'automatic', gold = '#cfa95a', steel = '#c9ccd3';
    defs += `<clipPath id="${u}w"><circle r="${f(w)}"/></clipPath><radialGradient id="${u}g" cx=".35" cy=".3" r=".8">${stops([[0, '#fff', 0.28], [0.5, '#fff', 0.05], [1, '#fff', 0]])}</radialGradient>`;
    s += `<circle r="${f(w + 0.5)}" fill="${mix(backMetal, '#000000', 0.45)}"/><circle r="${f(w)}" fill="#15130f"/><g clip-path="url(#${u}w)">`;
    if (c.type === 'quartz') s += `<circle r="${f(w * 0.8)}" fill="#b9bcc4"/><circle cx="${f(w * 0.2)}" cy="${f(w * 0.1)}" r="${f(w * 0.36)}" fill="#d9dbe0" stroke="#777" stroke-width=".12"/>`;
    else {
      s += `<circle r="${f(w * 0.97)}" fill="${steel}"/>`;
      for (let i = 0; i < 26; i++) s += `<path d="M ${f(-w)} ${f(-w + i * w * 0.085)} L ${f(w)} ${f(-w * 0.45 + i * w * 0.085)}" stroke="${i % 2 ? '#fff' : '#000'}" stroke-width="${f(w * 0.03)}" opacity=".1"/>`;
      s += `<circle cx="${f(w * 0.36)}" cy="${f(-w * 0.34)}" r="${f(w * 0.3)}" fill="${gold}" stroke="#7d6229" stroke-width=".1"/><circle cx="${f(-w * 0.42)}" cy="${f(-w * 0.3)}" r="${f(w * 0.24)}" fill="none" stroke="${gold}" stroke-width=".35"/><path d="M ${f(-w * 0.66)} ${f(-w * 0.3)} H ${f(-w * 0.18)} M ${f(-w * 0.42)} ${f(-w * 0.54)} V ${f(-w * 0.06)}" stroke="${gold}" stroke-width=".22"/>`;
      for (const [jx, jy] of [[0, 0], [0.36, -0.34], [-0.42, -0.3], [-0.1, -0.62], [0.55, 0.1]]) s += `<circle cx="${f(w * jx)}" cy="${f(w * jy)}" r="${f(Math.max(0.28, w * 0.04))}" fill="#c4294c" stroke="#f0d596" stroke-width=".1"/>`;
      if (auto) {
        defs += `<linearGradient id="${u}r" x1="0" y1="0" x2="1" y2="1">${stops([[0, '#f4f5f8'], [0.5, '#c2c5cc'], [1, '#8e9199']])}</linearGradient>`;
        s += `<path d="M ${f(-w * 0.95)} 0 A ${f(w * 0.95)} ${f(w * 0.95)} 0 0 0 ${f(w * 0.95)} 0 L ${f(w * 0.2)} 0 A ${f(w * 0.2)} ${f(w * 0.2)} 0 0 0 ${f(-w * 0.2)} 0 Z" fill="url(#${u}r)" stroke="#5c5e66" stroke-width=".1"/><path d="M ${f(-w * 0.95)} 0 A ${f(w * 0.95)} ${f(w * 0.95)} 0 0 0 ${f(w * 0.95)} 0 L ${f(w * 0.78)} 0 A ${f(w * 0.78)} ${f(w * 0.78)} 0 0 1 ${f(-w * 0.78)} 0 Z" fill="#d7b46a" opacity=".85"/><circle r="${f(w * 0.2)}" fill="url(#${u}r)" stroke="#5c5e66" stroke-width=".1"/><circle r="${f(w * 0.07)}" fill="#44464d"/>`;
      }
    }
    for (const p of P.marks) if (p.ok && p.place === 'rotor') s += `<g data-mark="${p.index}" data-place="rotor">${own(p, { x: 0, y: p.y, fill: TONE[p.color] ?? '#33353c', lip: '#ffffff', image: d.markImage })}</g>`;
    s += `</g><circle r="${f(w)}" fill="url(#${u}g)" pointer-events="none"/><circle r="${f(w)}" fill="none" stroke="#fff" stroke-opacity=".4" stroke-width=".12"/>`;
    if (!back.on && fr.ringBack > 1.5) s += line(facts, 0, Math.min(small, fr.ringBack - 0.8), 'block', { arc: { r: fr.windowR + 0.5 + fr.ringBack / 2, top: true } });
  } else {
    const rr = fr.rr;
    for (const q of [rr, rr * 0.92]) s += `<circle r="${f(q)}" fill="none" stroke="${ink.fill}" stroke-opacity=".5" stroke-width=".08"/>`;
    // what the watch is, in small letters around the rim; the client's own words take the middle
    s += line(facts, 0, small, 'block', { arc: { r: rr * 0.8, top: false } });
    s += line(c.name.toUpperCase(), 0, small, 'block', { arc: { r: rr * 0.8, top: true } });
  }
  // the client's own words and marks, laid out once for this drawing and for the 3D back (backItems)
  const items = backItems(d, x), words = items.filter((it) => it.text);
  if (words.length) s += `<g data-back="text">${words.map((it, i) => line(it.text, it.y, it.h, it.font, { arc: it.arc, id: `${u}l${i}` })).join('')}</g>`;
  for (const it of items) if (it.p) s += `<g data-mark="${it.p.index}" data-place="back">${own(it.p, { x: 0, y: it.y, ...ink, arc: it.arc, image: d.markImage })}</g>`;
  return `<svg viewBox="-31 -48 62 96" role="img" aria-label="The back of the watch" xmlns="http://www.w3.org/2000/svg" text-rendering="geometricPrecision"><defs>${defs}</defs>${s}</svg>`;
}

/** The watch from its two sides, to scale: the left flank, and the crown seen end-on. */
export function renderSides(design, { inline = false } = {}) {
  const d = normalize(design), x = derive(d), P = x.personal, fr = P.frame, u = `e${++serial}`;
  const metal = caseColor(d), ink = inkOn(metal), T = x.thickness, mm = fr.mm;
  let defs = metalDefs(u, metal, d), s = '';
  const top12 = d.crownPosition === '12';
  // heights, measured down from the top of the crystal
  const yBezel = mm.crystal, yCase = yBezel + mm.bezel, yLow = T - mm.back - 0.15, yFlat0 = yCase + 0.62, yFlat1 = yFlat0 + fr.band;
  const elevation = (cy, half, lugs, title, paint) => {
    let g = `<g transform="translate(0 ${f(cy - T / 2)})">`;
    const lugLen = x.lugToLug / 2;
    if (lugs) for (const sx of [-1, 1]) {
      g += `<path d="M ${f(sx * half * 0.5)} ${f(yCase + 0.4)} L ${f(sx * (lugLen - 1))} ${f(yCase + 2.6)} Q ${f(sx * (lugLen + 0.2))} ${f(yCase + 3.4)} ${f(sx * (lugLen - 0.2))} ${f(yCase + 4.8)} L ${f(sx * half * 0.6)} ${f(yLow + 0.6)} Z" fill="url(#${u}v)" stroke="#000" stroke-opacity=".5" stroke-width=".1"/>`;
      g += `<path d="M ${f(sx * (lugLen - 1.6))} ${f(yCase + 3.3)} Q ${f(sx * (lugLen + 3))} ${f(yCase + 5)} ${f(sx * (lugLen + 5))} ${f(T + 3)}" fill="none" stroke="${['bracelet', 'milanese'].includes(d.strap) ? metal : d.strapColor}" stroke-width="2.2" stroke-linecap="round" opacity=".9"/>`;
    }
    const r = lugs && d.caseShape !== 'round' ? 0.8 : 1.4;
    // crystal, bezel, case band with its two chamfers, back
    const dome = { flat: 0.15, domed: mm.crystal * 0.5, box: mm.crystal * 0.75 }[d.crystalShape] ?? 0.15, open = Math.min(fr.a + 0.3, half - 1.2);
    g += `<path d="M ${f(-open)} ${f(yBezel)} V ${f(dome)} Q 0 ${f(-dome * 0.6)} ${f(open)} ${f(dome)} V ${f(yBezel)} Z" fill="#cfe6f2" fill-opacity=".55" stroke="#fff" stroke-opacity=".7" stroke-width=".1"/>`;
    const bez = Math.min(half - 0.45, open + x.bezelWidth);
    g += `<path d="M ${f(-open - 0.2)} ${f(yBezel)} H ${f(open + 0.2)} L ${f(bez)} ${f(yCase)} H ${f(-bez)} Z" fill="url(#${u}v)" stroke="#000" stroke-opacity=".5" stroke-width=".1"/>`;
    g += `<path d="M ${f(-half + 0.55)} ${f(yCase)} H ${f(half - 0.55)} L ${f(half)} ${f(yFlat0)} V ${f(yFlat1)} L ${f(half - 0.7)} ${f(yLow)} H ${f(-half + 0.7)} L ${f(-half)} ${f(yFlat1)} V ${f(yFlat0)} Z" fill="url(#${u}v)" stroke="#000" stroke-opacity=".55" stroke-width=".12" stroke-linejoin="round"/>`;
    g += `<path d="M ${f(-half)} ${f(yFlat0)} H ${f(half)} M ${f(-half)} ${f(yFlat1)} H ${f(half)}" stroke="#fff" stroke-opacity=".45" stroke-width=".08"/>`;
    g += `<path d="M ${f(-half + 2.2)} ${f(yLow)} H ${f(half - 2.2)} L ${f(half - 3.4)} ${f(T)} H ${f(-half + 3.4)} Z" fill="url(#${u}v)" stroke="#000" stroke-opacity=".5" stroke-width=".1"/>`;
    if (d.engravingMotif !== 'none' && d.engravingOn.startsWith('case')) for (let i = 0; i < Math.floor(half / 1.1); i++) for (const sx of [-1, 1]) g += `<circle cx="${f(sx * (half - 1.2 - i * 2.1))}" cy="${f((yFlat0 + yFlat1) / 2)}" r="${f(Math.min(0.7, fr.band * 0.22))}" fill="none" stroke="${ink.fill}" stroke-opacity=".5" stroke-width=".1"/>`;
    g += paint(r);
    g += `<text x="0" y="${f(T + 4.6)}" font-size="1.7" font-family="${SANS}" fill="currentColor" text-anchor="middle" opacity=".75">${title}</text></g>`;
    return g;
  };
  const yMid = (yFlat0 + yFlat1) / 2;
  const own = (p, o) => { const made = glyph(p, { inline, image: d.markImage, ...o }); defs += made.defs; return made.svg; };
  // 1. the left flank (9 o'clock): the strap runs left and right
  s += elevation(-16, fr.B, true, 'Left side of the case', () => {
    let g = '';
    for (const p of P.marks) if (p.ok && p.place === 'flank') {
      // a plain reserve, so decorative engraving never runs under the mark
      if (d.engravingMotif !== 'none' && d.engravingOn.startsWith('case')) g += `<rect x="${f(-p.w / 2 - 1)}" y="${f(yMid - p.h / 2 - 0.3)}" width="${f(p.w + 2)}" height="${f(p.h + 0.6)}" rx="${f(p.h / 2)}" fill="${metal}"/>`;
      g += `<g data-mark="${p.index}" data-place="flank">${own(p, { x: 0, y: yMid, ...ink })}</g>`;
    }
    return g;
  });
  // 2. the crown side, the crown seen end-on
  const cr = fr.crownR * (d.crownStyle === 'onion' ? 1.1 : d.crownStyle === 'conical' ? 1.4 : 1), cyCrown = T - mm.back - fr.c.height * 0.5;
  s += elevation(16, top12 ? fr.A : fr.B, !top12, top12 ? 'Crown side (seen from 12)' : `Crown side (seen from ${d.crownPosition})`, () => {
    const cx = d.crownPosition === '4' ? fr.B * 0.5 : 0;
    let g = `<circle cx="${f(cx)}" cy="${f(cyCrown)}" r="${f(cr)}" fill="url(#${u}p)" stroke="#000" stroke-opacity=".6" stroke-width=".12"/>`;
    for (let i = 0; i < 30; i++) g += `<path d="M 0 ${f(-cr)} v ${f(Math.min(0.5, cr * 0.16))}" transform="translate(${f(cx)} ${f(cyCrown)}) rotate(${i * 12})" stroke="#000" stroke-opacity=".45" stroke-width=".1"/>`;
    g += `<circle cx="${f(cx)}" cy="${f(cyCrown)}" r="${f(cr * 0.74)}" fill="url(#${u}p)" stroke="#fff" stroke-opacity=".5" stroke-width=".08"/>`;
    if (d.crownStyle === 'cabochon') g += `<circle cx="${f(cx)}" cy="${f(cyCrown)}" r="${f(cr * 0.5)}" fill="#1d3fa6" stroke="#fff" stroke-opacity=".6" stroke-width=".08"/>`;
    for (const p of P.marks) if (p.ok && p.place === 'crown') g += `<g data-mark="${p.index}" data-place="crown">${own(p, { x: cx, y: cyCrown, ...ink })}</g>`;
    return g;
  });
  return `<svg viewBox="-31 -48 62 96" role="img" aria-label="The sides of the watch" xmlns="http://www.w3.org/2000/svg" text-rendering="geometricPrecision"><defs>${defs}</defs>${s}</svg>`;
}

/** Which view shows mark number `index` ('front', 'back' or 'side'), or null. */
export const markView = (design, index) => { const p = derive(normalize(design)).personal.marks[index]; return p?.ok ? p.view : null; };
