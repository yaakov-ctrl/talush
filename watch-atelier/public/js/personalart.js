// Drawings of the client's own words and marks: on the front drawing, and the Back and Side views.
// One user unit is one millimetre. The client's text never enters the markup as text: it is carried as
// hexadecimal code points in a data-t attribute and set as a text node by fillUserText (ui/dom.js calls it),
// unless `inline` is asked for a drawing that is shown as an image (then it is escaped).
import { CASE_MATERIALS, SYMBOLS, buckleOf } from './catalog.js';
import { normalize, derive } from './engine.js';
import { textWidth } from './personal.js';
import { textOf, backDetails, sideDetails } from './details.js'; // free design: editable standard texts, figures on the back, inlays on the side

const f = (n) => Math.round(n * 100) / 100;
const rad = (deg) => (deg * Math.PI) / 180;
const rgb = (hex) => { const n = parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const mix = (from, to, t) => { const a = rgb(from), b = rgb(to); return `#${a.map((v, i) => Math.round(v + (b[i] - v) * t).toString(16).padStart(2, '0')).join('')}`; };
const luma = (hex) => { const [r, g, b] = rgb(hex); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; };
const stops = (list) => list.map(([o, col, op]) => `<stop offset="${o}" stop-color="${col}"${op == null ? '' : ` stop-opacity="${op}"`}/>`).join('');
const SANS = "'Hanken Grotesk', Futura, sans-serif";
const SERIF = "Newsreader, 'Frank Ruhl Libre', Garamond, serif";
/**
 * The letterings. There is no script typeface on the site, so "script" is the italic of the house serif.
 * squeeze: the letters are drawn narrower; stencil: each letter is bridged by a fine gap; stacked: one letter above the other;
 * ringed: the letters stand in a circle.
 */
export const LETTERING = {
  block: { family: SANS, weight: 600, style: 'normal', spacing: 0.06 },
  serif: { family: SERIF, weight: 500, style: 'normal', spacing: 0.02 },
  script: { family: SERIF, weight: 500, style: 'italic', spacing: 0 },
  condensed: { family: SANS, weight: 600, style: 'normal', spacing: 0.04, squeeze: 0.7 },
  stencil: { family: SANS, weight: 700, style: 'normal', spacing: 0.08, stencil: true },
  stacked: { family: SERIF, weight: 500, style: 'normal', spacing: 0, stacked: true },
  ringed: { family: SERIF, weight: 500, style: 'normal', spacing: 0.02, ringed: true },
};
const TONE = { silver: '#d5d8de', gilt: '#d8b566', rose: '#d49a7a', black: '#1c1c22', white: '#f4f2ea', blue: '#27479c' };
const BRIDGE = { rhodium: '#bfc3ca', gilt: '#cfa95a', rose: '#d0957a', black: '#3a3c44', blue: '#2a4a98' };
const caseColor = (d) => d.caseTint || (d.coating === 'dlc-black' ? '#2c2d32' : d.coating === 'pvd-gold' ? '#d2ad58' : d.coating === 'pvd-rose' ? '#d49a7a' : CASE_MATERIALS[d.caseMaterial].color);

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
export const userTexts = (markup) => [...String(markup).matchAll(/data-(?:t|run)="([0-9a-f-]+)"/g)].map((m) => String.fromCodePoint(...m[1].split('-').map((h) => parseInt(h, 16))));

const RTL = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/;
/**
 * The characters of a run in the order they are seen, left to right. Letters set one by one along a curve are placed
 * by hand, so Hebrew is turned here: its letters run right to left, while numbers and Latin words inside it keep their own way.
 */
export function visualOrder(text) {
  const chars = [...String(text)];
  if (!RTL.test(text)) return chars;
  const kinds = chars.map((ch) => (RTL.test(ch) ? 'R' : /[\p{L}\p{N}]/u.test(ch) ? 'L' : 'N')), base = kinds.find((k) => k !== 'N') ?? 'L';
  // a space or a sign between two runs of the same direction belongs to them; otherwise it follows the line
  kinds.forEach((k, i) => { if (k !== 'N') return; let a = i, b = i; while (a >= 0 && kinds[a] === 'N') a--; while (b < kinds.length && kinds[b] === 'N') b++; kinds[i] = a >= 0 && b < kinds.length && kinds[a] === kinds[b] ? `n${kinds[a]}` : `n${base}`; });
  const runs = [];
  chars.forEach((ch, i) => { const dir = kinds[i].slice(-1); if (runs.length && runs[runs.length - 1].dir === dir) runs[runs.length - 1].chars.push(ch); else runs.push({ dir, chars: [ch] }); });
  for (const r of runs) if (r.dir === 'R') r.chars.reverse();
  if (base === 'R') runs.reverse();
  return runs.flatMap((r) => r.chars);
}

/** The layers one mark is painted in, back to front: [colour, dx, dy, opacity]. Shared with the 3D skins (personal3d.js). */
export function markLayers(look, size) {
  const k = Math.min(1, size / 1.6), out = [];
  if (look.float) out.push(['#000000', 0.45, 0.6, 0.16]); // on the glass: its shadow falls well below it
  if (look.lip) out.push([look.lip, 0.06 * k, 0.075 * k, look.lipAlpha ?? 0.6]); // the lit far edge of a cut
  if (look.lip && look.relief === 'sunk' && !look.through) out.push(['#000000', -0.035 * k, -0.045 * k, 0.4]); // and the near wall of the cut, in its own shadow
  if (look.shadow) out.push(['#000000', 0.1 * k, 0.13 * k, 0.38]); // low relief: a short shadow
  out.push([look.fill, 0, 0, look.opacity ?? 1]);
  return out;
}

let serial = 0;
/**
 * One mark as markup, centred on (x, y).
 * @param p a placement from derive(d).personal.marks (kind, text, symbol, font, letter, w, h)
 * @param o { x, y, fill, lip, lipAlpha, shadow, float, opacity, outline, rot, arc: {r, top, cx, cy}, image, inline, id }
 */
export function glyph(p, o) {
  const { x, y, arc = null, inline = false, rot = 0 } = o;
  const id = o.id ?? `pm${++serial}`;
  let defs = '', body = '';
  const size = p.kind === 'text' ? p.letter : Math.max(p.w, p.h) / 2.2;
  const layers = (make) => markLayers(o, size).map(([col, dx, dy, op]) => make(col, dx, dy, op)).join('');
  const paint = (col, width) => (o.outline ? `fill="none" stroke="${col}" stroke-width="${f(width)}" stroke-linejoin="round"` : `fill="${col}"`);
  const textAt = (text, tx, ty, letter, font, lone = false) => {
    const L = LETTERING[font] ?? LETTERING.serif, px = f(letter / 0.7);
    const attrs = `font-size="${px}" font-family="${L.family}" font-weight="${L.weight}" font-style="${L.style}" letter-spacing="${f(px * L.spacing)}" text-anchor="middle"${o.width > 0 && !lone ? ` textLength="${f(o.width)}" lengthAdjust="spacing" style="font-optical-sizing:none"` : ''}`;
    const say = (t) => (inline ? `>${esc(t)}<` : ` data-t="${hex(t)}"><`);
    if (arc && o.width > 0 && !lone) {
      // a fitted run: every letter is set on the curve by hand, at the width the engine measured, so the run is exactly as long as its field allows and never falls off its path
      const r = arc.r + (arc.top ? -letter / 2 : letter / 2), cx = arc.cx ?? 0, cy = arc.cy ?? 0, seen = visualOrder(text);
      const own = seen.map((ch) => textWidth(ch, font, letter)), sum = own.reduce((a, v) => a + v, 0) || 1, k = o.width / sum;
      const one = `font-size="${px}" font-family="${L.family}" font-weight="${L.weight}" font-style="${L.style}" text-anchor="middle" style="font-optical-sizing:none"`;
      let at = -o.width / 2;
      const spots = seen.map((ch, i) => { const t = (at + (own[i] * k) / 2) / r; at += own[i] * k; return [ch, arc.top ? cx + r * Math.sin(t) : cx + r * Math.sin(t), arc.top ? cy - r * Math.cos(t) : cy + r * Math.cos(t), ((arc.top ? t : -t) * 180) / Math.PI]; });
      return `<g data-run="${hex(text)}">${layers((col, dx, dy, op) => `<g ${paint(col, letter * 0.07)} opacity="${op}"${dx ? ` transform="translate(${f(dx)} ${f(dy)})"` : ''}>${spots.map(([ch, px0, py0, deg]) => (ch === ' ' ? '' : `<text transform="translate(${f(px0)} ${f(py0)}) rotate(${f(deg)})" ${one}${say(ch)}/text>`)).join('')}</g>`)}</g>`;
    }
    if (arc) {
      // the baseline is offset so the letters sit centred on the arc's radius
      const cx = arc.cx ?? 0, cy = arc.cy ?? 0, r = arc.r + (arc.top ? -letter / 2 : letter / 2);
      // the whole circle, begun opposite the middle of the run: however long the run is, none of it falls off the end of its path
      const y0 = arc.top ? cy + r : cy - r, y1 = arc.top ? cy - r : cy + r, sw = arc.top ? 1 : 0;
      defs += `<path id="${id}a" d="M ${f(cx)} ${f(y0)} A ${f(r)} ${f(r)} 0 1 ${sw} ${f(cx)} ${f(y1)} A ${f(r)} ${f(r)} 0 1 ${sw} ${f(cx)} ${f(y0)}" fill="none"/>`;
      return layers((col, dx, dy, op) => `<text ${attrs} ${paint(col, letter * 0.07)} opacity="${op}"${dx ? ` transform="translate(${f(dx)} ${f(dy)})"` : ''}><textPath href="#${id}a" startOffset="50%"${say(text)}/textPath></text>`);
    }
    const chars = [...text];
    if (L.stacked && !lone) {
      const step = letter * 1.22, y0 = ty - ((chars.length - 1) * step) / 2;
      return layers((col, dx, dy, op) => chars.map((ch, i) => `<text x="${f(tx + dx)}" y="${f(y0 + i * step + dy + letter / 2)}" ${attrs} ${paint(col, letter * 0.07)} opacity="${op}"${say(ch)}/text>`).join(''));
    }
    let mask = '', ring = '';
    if (L.stencil && !lone) {
      // a fine upright gap through each letter, as a stencil has
      const w = chars.length * 1.05 * letter, bar = letter * 0.1, top = ty - letter * 1.5, tall = letter * 3;
      const cuts = chars.map((_, i) => tx - w / 2 + (i + 0.5) * 1.05 * letter), edges = [tx - w, ...cuts.flatMap((c) => [c - bar / 2, c + bar / 2]), tx + w];
      let strips = '';
      for (let k = 0; k < edges.length; k += 2) strips += `<rect x="${f(edges[k])}" y="${f(top)}" width="${f(edges[k + 1] - edges[k])}" height="${f(tall)}"/>`;
      defs += `<clipPath id="${id}s" clipPathUnits="userSpaceOnUse">${strips}</clipPath>`;
      mask = ` clip-path="url(#${id}s)"`;
    }
    if (L.ringed && !lone) ring = layers((col, dx, dy, op) => `<circle cx="${f(tx + dx)}" cy="${f(ty + dy)}" r="${f(p.w / 2 - letter * 0.07)}" fill="none" stroke="${col}" stroke-width="${f(letter * 0.1)}" opacity="${op}"/>`);
    const squeeze = L.squeeze && !lone ? [`<g transform="translate(${f(tx)} 0) scale(${L.squeeze} 1) translate(${f(-tx)} 0)">`, '</g>'] : ['', ''];
    return ring + squeeze[0] + layers((col, dx, dy, op) => `<text x="${f(tx + dx)}" y="${f(ty + dy + letter / 2)}" ${attrs} ${paint(col, letter * 0.07)} opacity="${op}"${mask}${say(text)}/text>`) + squeeze[1];
  };
  if (p.kind === 'text') body = textAt(p.text, x, y, p.letter, p.font);
  else if (p.kind === 'logo') {
    const img = o.image;
    if (img) {
      defs += `<mask id="${id}m" maskUnits="userSpaceOnUse" x="${f(x - p.w / 2)}" y="${f(y - p.h / 2)}" width="${f(p.w)}" height="${f(p.h)}"><image href="${img}" x="${f(x - p.w / 2)}" y="${f(y - p.h / 2)}" width="${f(p.w)}" height="${f(p.h)}" preserveAspectRatio="xMidYMid meet"/></mask>`;
      body = `<rect x="${f(x - p.w / 2)}" y="${f(y - p.h / 2)}" width="${f(p.w)}" height="${f(p.h)}" fill="${o.fill}" opacity="${o.opacity ?? 1}" mask="url(#${id}m)"/>`;
    }
  } else {
    const sym = SYMBOLS[p.symbol] ?? SYMBOLS.star, k = p.w / 2;
    const shape = (col, dx, dy, op) => `<g transform="translate(${f(x + dx)} ${f(y + dy)}) scale(${f(k)})" opacity="${op}">${sym.d ? `<path d="${sym.d}" ${o.outline ? `fill="none" stroke="${col}" stroke-width=".1" stroke-linejoin="round"` : `fill="${col}" fill-rule="evenodd"`}/>` : ''}${sym.s ? `<path d="${sym.s}" fill="none" stroke="${col}" stroke-width="${sym.w}" stroke-linecap="round" stroke-linejoin="round"/>` : ''}</g>`;
    body = layers(shape);
    if (p.symbol === 'circle' && p.text) body += textAt(p.text, x, y, p.letter, ['stacked', 'ringed', 'stencil', 'condensed'].includes(p.font) ? 'serif' : p.font, true);
  }
  if (rot) body = `<g transform="rotate(${f(rot)} ${f(x)} ${f(y)})">${body}</g>`;
  return { defs, svg: body };
}

/**
 * How one mark looks where it sits: the colour it is filled with, the lit edge of a cut (lip), whether it stands in
 * low relief and casts a short shadow, and the plate under it, if any. Shared by the flat drawing and the 3D model.
 * A cut is always the metal it is cut in, darker in the cut: never a colour of its own unless one was chosen.
 * ctx: { ink, printInk, applied, dialBase, metal }.
 */
export function markLook(d, p, ctx = {}) {
  const metal = ctx.metal ?? caseColor(d), skel = d.dialFinish === 'skeleton';
  // a mark cut into the metal of the watch itself (bezel, side, crown, buckle, back, rotor) is that metal, darker in the cut: a colour chosen for another place does not follow it there
  const bare = ['bezel', 'flank', 'crown', 'buckle', 'back', 'backFree', 'rotor'].includes(p.place) && !p.plate;
  const chosen = bare ? null : p.tint || (p.color === 'contrast' ? (luma(metal) > 0.45 ? '#1c1c22' : '#e8e9ee') : TONE[p.color]) || null;
  const cutIn = (host) => (luma(host) < 0.3 ? { fill: chosen ?? mix(host, '#ffffff', 0.5), lip: '#000000', lipAlpha: 0.5 } : { fill: chosen ?? mix(host, '#000000', 0.62), lip: mix(host, '#ffffff', 0.55), lipAlpha: 0.55 });
  let look, plate = null, host = ctx.dialBase ?? d.dialColor, sunk = true;
  if (p.place === 'bridge') { host = BRIDGE[d.bridgeColor] ?? BRIDGE.rhodium; plate = { shape: 'bridge', w: p.plate.w + 3.2, h: p.plate.h }; }
  else if (p.plate) { const warm = skel && ['gilt', 'rose'].includes(d.bridgeColor); host = skel ? (warm ? '#e2e4e9' : '#d8b566') : ctx.applied ?? '#d5d8de'; plate = { ...p.plate }; }
  else if (p.place === 'bezel' || p.place === 'flank' || p.place === 'crown') host = metal;
  else if (p.place === 'buckle') host = ctx.buckle ?? buckleOf(d).color;
  else if (p.place === 'back' || p.place === 'backFree') host = d.caseMaterial === 'bronze' ? '#c4c6c8' : metal;
  else if (p.place === 'rotor') host = '#c2c5cc';
  const onMetal = plate || ['bezel', 'flank', 'crown', 'buckle', 'back', 'backFree', 'rotor'].includes(p.place);
  const t = onMetal && !plate ? 'engraved' : p.technique;
  if (p.place === 'ring') { const fill = chosen ?? ctx.printInk ?? ctx.ink ?? '#17171c'; look = { fill, lip: p.technique === 'engraved' ? (luma(fill) > 0.5 ? '#000000' : '#ffffff') : null, lipAlpha: 0.5 }; sunk = p.technique === 'engraved'; }
  // a bare letter over an openworked movement: a bridge in its shape is the bridges' own metal; a cut-out letter is the other metal, so it stands out (steel over gilt bridges, gold over the rest)
  else if (p.arms) { look = { fill: chosen ?? (p.technique === 'cutout' ? BRIDGE[d.bridgeColor] ?? BRIDGE.rhodium : ['gilt', 'rose'].includes(d.bridgeColor) ? '#e6e8ec' : '#d8b566'), shadow: true }; sunk = false; }
  else if (t === 'glass') { look = { fill: chosen ?? (skel || luma(host) < 0.45 ? '#f4f2ea' : '#17171c'), float: true, opacity: 0.94 }; sunk = false; }
  else if (t === 'applied') { look = { fill: chosen ?? (plate ? mix(host, '#000000', 0.5) : ctx.applied ?? '#d5d8de'), shadow: true }; sunk = false; }
  else if (t === 'cutout') look = { fill: '#15130f', lip: mix(host, '#ffffff', 0.5), lipAlpha: 0.6, through: true };
  else if (t === 'enamel') look = { fill: chosen ?? (luma(host) > 0.5 ? '#1d2c6b' : '#f1eee4'), lip: mix(host, '#ffffff', 0.5), lipAlpha: 0.5 };
  else if (t === 'engraved') look = cutIn(host);
  else { look = { fill: chosen ?? ctx.ink ?? '#17171c' }; sunk = false; }
  // relief, when the client chose it: raised casts a short shadow, sunk shows the lit edge of the cut, flush shows neither
  if (p.relief === 'raised') { look.shadow = true; look.lip = null; sunk = false; }
  else if (p.relief === 'sunk') { look.shadow = false; look.lip ??= mix(host, '#ffffff', 0.55); sunk = true; }
  else if (p.relief === 'flush') { look.shadow = false; look.lip = null; sunk = false; }
  return { lip: null, shadow: false, float: false, ...look, outline: Boolean(p.outline), plate, tone: host, host, metalHost: Boolean(onMetal || p.arms), relief: look.shadow ? 'raised' : sunk && look.lip ? 'sunk' : 'flush' };
}

/** A plate under a mark: its outline as a path, centred on (x, y). */
export function platePath(shape, x, y, w, h) {
  const l = x - w / 2, r = x + w / 2, t = y - h / 2, b = y + h / 2;
  if (shape === 'oval' || shape === 'round') return `M ${f(l)} ${f(y)} A ${f(w / 2)} ${f(h / 2)} 0 1 1 ${f(r)} ${f(y)} A ${f(w / 2)} ${f(h / 2)} 0 1 1 ${f(l)} ${f(y)} Z`;
  if (shape === 'shield') return `M ${f(l)} ${f(t)} H ${f(r)} V ${f(y + h * 0.08)} Q ${f(r)} ${f(b - h * 0.18)} ${f(x)} ${f(b)} Q ${f(l)} ${f(b - h * 0.18)} ${f(l)} ${f(y + h * 0.08)} Z`;
  const q = shape === 'bridge' ? h / 2 : 0.5;
  return `M ${f(l + q)} ${f(t)} H ${f(r - q)} A ${f(q)} ${f(q)} 0 0 1 ${f(r)} ${f(t + q)} V ${f(b - q)} A ${f(q)} ${f(q)} 0 0 1 ${f(r - q)} ${f(b)} H ${f(l + q)} A ${f(q)} ${f(q)} 0 0 1 ${f(l)} ${f(b - q)} V ${f(t + q)} A ${f(q)} ${f(q)} 0 0 1 ${f(l + q)} ${f(t)} Z`;
}
/** The two fine arms that hold a bare letter over an openworked movement: from its sides to the edge, [from, to] for each side. */
export function armSpans(p) {
  const reach = Math.sqrt(Math.max(0, p.arms.R ** 2 - p.y ** 2)), half = p.bw / 2 - Math.min(0.25, p.bw * 0.1);
  return [[p.x - half, -reach], [p.x + half, reach]].filter(([a, b]) => Math.abs(b - a) > 0.4);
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
    const id = `${ctx.u}pm${p.index}`, look = markLook(d, p, ctx);
    let g = '';
    if (look.plate) {
      const tone = look.tone, { shape, w, h } = look.plate, bridge = shape === 'bridge', turn = p.rot ? ` transform="rotate(${f(p.rot)} ${f(p.x)} ${f(p.y)})"` : '';
      defs += `<linearGradient id="${id}b" x1="0" y1="0" x2="1" y2="1">${stops(bridge ? [[0, mix(tone, '#ffffff', 0.55)], [0.45, tone], [1, mix(tone, '#000000', 0.38)]] : [[0, '#ffffff'], [0.3, mix(tone, '#ffffff', 0.35)], [0.6, tone], [1, mix(tone, '#000000', 0.35)]])}</linearGradient>`;
      g += `<g${turn}><path d="${platePath(shape, p.x + 0.22, p.y + 0.3, w, h)}" fill="#000" opacity=".45"/>`;
      g += `<path d="${platePath(shape, p.x, p.y, w, h)}" fill="url(#${id}b)" stroke="${mix(tone, bridge ? '#ffffff' : '#000000', bridge ? 0.7 : 0.45)}" stroke-width=".12"/>`;
      if (bridge && d.bridgeFinish !== 'polished') for (let i = 1; i < 7; i++) g += `<path d="M ${f(p.x - w / 2 + h / 2)} ${f(p.y - h / 2 + (h * i) / 7)} H ${f(p.x + w / 2 - h / 2)}" stroke="${i % 2 ? '#fff' : '#000'}" stroke-width=".05" opacity=".16"/>`;
      if (!bridge && shape !== 'shield') g += `<path d="${platePath(shape, p.x, p.y, w - 0.56, h - 0.56)}" fill="none" stroke="${mix(tone, '#000000', 0.5)}" stroke-width=".06" opacity=".7"/>`;
      if (bridge) for (const sx of [-1, 1]) { const cx = p.x + sx * (w / 2 - h * 0.42), r = Math.min(0.62, h * 0.24); g += `<circle cx="${f(cx)}" cy="${f(p.y)}" r="${f(r)}" fill="#2b4aa0" stroke="#e8eaf0" stroke-width=".1"/><path d="M ${f(cx - r * 0.7)} ${f(p.y - r * 0.5)} L ${f(cx + r * 0.7)} ${f(p.y + r * 0.5)}" stroke="#0e1a44" stroke-width=".12"/>`; }
      else if (shape === 'rounded') for (const sx of [-1, 1]) { const cx = p.x + sx * (w / 2 - 0.7); g += `<circle cx="${f(cx)}" cy="${f(p.y)}" r=".34" fill="${mix(tone, '#000000', 0.3)}" stroke="#fff" stroke-width=".05"/><path d="M ${f(cx - 0.24)} ${f(p.y - 0.14)} L ${f(cx + 0.24)} ${f(p.y + 0.14)}" stroke="#000" stroke-width=".08" opacity=".7"/>`; }
      g += '</g>';
    }
    if (p.arms) {
      // the letter is the object: two fine arms carry it to the edge, and nothing lies under it
      const wide = p.arms.heavy ? 0.5 : 0.26;
      for (const [a0, a1] of armSpans(p)) {
        g += `<path d="M ${f(a0)} ${f(p.y + 0.14)} H ${f(a1)}" stroke="#000" stroke-width="${wide}" opacity=".35" transform="translate(.1 .1)"/><path d="M ${f(a0)} ${f(p.y)} H ${f(a1)}" stroke="${look.fill}" stroke-width="${wide}" stroke-linecap="round"/><path d="M ${f(a0)} ${f(p.y - wide * 0.28)} H ${f(a1)}" stroke="#fff" stroke-width="${f(wide * 0.25)}" opacity=".5"/>`;
        g += `<circle cx="${f(a1 - Math.sign(a1) * 0.35)}" cy="${f(p.y)}" r=".36" fill="${mix(look.fill, '#000000', 0.25)}" stroke="#fff" stroke-opacity=".6" stroke-width=".06"/>`;
      }
    }
    if (p.place === 'bezel' && d.engravingMotif !== 'none' && d.engravingOn.includes('bezel')) {
      // a plain reserve first, so a decorative motif never runs under the mark
      const flat = p.h + 0.5;
      if (p.arc) { const half = (p.w / p.arc.r / 2) * (180 / Math.PI) + 5, a0 = rad(180 - half), a1 = rad(180 + half); g += `<path d="M ${f(p.arc.r * Math.sin(a0))} ${f(-p.arc.r * Math.cos(a0))} A ${f(p.arc.r)} ${f(p.arc.r)} 0 0 1 ${f(p.arc.r * Math.sin(a1))} ${f(-p.arc.r * Math.cos(a1))}" fill="none" stroke="${metal}" stroke-width="${f(flat)}" stroke-linecap="round"/>`; } else g += `<rect x="${f(p.x - p.w / 2 - 0.8)}" y="${f(p.y - flat / 2)}" width="${f(p.w + 1.6)}" height="${f(flat)}" rx="${f(flat / 2)}" fill="${metal}"/>`;
    }
    const made = glyph(p, { ...look, x: p.x, y: p.y, inline, id, image: d.markImage, arc: p.arc, rot: p.rot });
    defs += made.defs;
    // data-drag: where the mark itself is (mm, with its plate), so it can be picked up and moved by hand
    const box = [p.x, p.y, Math.max(p.bw ?? p.w, look.plate?.w ?? 0), Math.max(p.bh ?? p.h, look.plate?.h ?? 0)].map((v) => f(v)).join(' ');
    svg += `<g data-mark="${p.index}" data-place="${p.place}"${p.free || ['dial12', 'dial6', 'dialCentre', 'plaque'].includes(p.place) ? ` data-drag="${box}"` : ''}>${g}${made.svg}</g>`;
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
  // the words, as the engine fitted them (personal.js backOf): each run with its own field, letter height and exact width
  for (const it of back.set) out.push({ text: it.text, y: it.y, h: it.h, font: back.font, arc: it.arc, width: it.width, room: it.room });
  for (const p of P.marks) if (p.ok && p.place === 'backFree') out.push({ p, x: p.x, y: p.y, rot: p.rot, arc: null });
  for (const p of marks) {
    const y = fr.display ? p.y : !(back.on && back.ok) ? 0 : back.layout === 'arc' ? (back.set[2] ? -rr * 0.14 : 0) : Math.min(...back.set.map((it) => it.y)) - p.h / 2 - back.h * 1.4;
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
  const ink = { ...inkOn(backMetal), relief: 'sunk' };
  const lug = x.lugToLug / 2, lw = d.lugWidth / 2;
  let defs = metalDefs(u, metal, d) + `<radialGradient id="${u}q" cx=".38" cy=".32" r=".9">${stops([[0, mix(backMetal, '#ffffff', 0.45)], [0.5, backMetal], [1, mix(backMetal, '#000000', 0.32)]])}</radialGradient>`;
  let s = '';
  // strap, seen from its lining
  const lining = d.liningTint || mix(d.strapColor, '#000000', 0.35), metalBand = ['bracelet', 'milanese'].includes(d.strap);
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
  // free design: each standard line of the back can be removed or reworded on its own (details.js texts)
  const facts = [textOf(d, 'backMetal', c).text, textOf(d, 'backWater', c).text].filter(Boolean).join(' \u00b7 '), calName = textOf(d, 'backCalibre', c).text;
  /** The small print of the rim, never longer than 150 degrees of its circle: [letter height, width]. */
  const rim = (text, r, h, top) => { const room = rad(150) * (top ? r - h / 2 : r + h / 2), w = textWidth(text, 'block', h); return w <= room ? [h, w] : [(h * room) / w * 0.98, room * 0.98]; };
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
        defs += `<linearGradient id="${u}r" x1="0" y1="0" x2="1" y2="1">${stops(d.rotorTint ? [[0, mix(d.rotorTint, '#ffffff', 0.45)], [0.5, d.rotorTint], [1, mix(d.rotorTint, '#000000', 0.35)]] : [[0, '#f4f5f8'], [0.5, '#c2c5cc'], [1, '#8e9199']])}</linearGradient>`;
        s += `<path d="M ${f(-w * 0.95)} 0 A ${f(w * 0.95)} ${f(w * 0.95)} 0 0 0 ${f(w * 0.95)} 0 L ${f(w * 0.2)} 0 A ${f(w * 0.2)} ${f(w * 0.2)} 0 0 0 ${f(-w * 0.2)} 0 Z" fill="url(#${u}r)" stroke="#5c5e66" stroke-width=".1"/><path d="M ${f(-w * 0.95)} 0 A ${f(w * 0.95)} ${f(w * 0.95)} 0 0 0 ${f(w * 0.95)} 0 L ${f(w * 0.78)} 0 A ${f(w * 0.78)} ${f(w * 0.78)} 0 0 1 ${f(-w * 0.78)} 0 Z" fill="#d7b46a" opacity=".85"/><circle r="${f(w * 0.2)}" fill="url(#${u}r)" stroke="#5c5e66" stroke-width=".1"/><circle r="${f(w * 0.07)}" fill="#44464d"/>`;
      }
    }
    for (const p of P.marks) if (p.ok && p.place === 'rotor') s += `<g data-mark="${p.index}" data-place="rotor">${own(p, { ...markLook(d, p), x: 0, y: p.y, arc: p.kind === 'text' ? p.arc : null, image: d.markImage })}</g>`;
    s += `</g><circle r="${f(w)}" fill="url(#${u}g)" pointer-events="none"/><circle r="${f(w)}" fill="none" stroke="#fff" stroke-opacity=".4" stroke-width=".12"/>`;
    { const fig = backDetails(d, x, { u, ink: '#3a3c44', lip: '#ffffff' }, 'rotor'); if (fig.svg) { defs += fig.defs; s = s.replace(/<\/g>(<circle r="[^"]+" fill="url\(#[^)]+g\)" pointer-events="none"\/>)(?![\s\S]*<\/g><circle r="[^"]+" fill="url\()/, `${fig.svg}</g>$1`); } } // free design: a figure cut in the rotor
    if (facts && !back.on && fr.ringBack > 1.5) { const r = fr.windowR + 0.5 + fr.ringBack / 2, [h, width] = rim(facts, r, Math.min(small, fr.ringBack - 0.8), true); s += line(facts, 0, h, 'block', { arc: { r, top: true }, width }); }
  } else {
    const rr = fr.rr;
    for (const q of [rr, rr * 0.92]) s += `<circle r="${f(q)}" fill="none" stroke="${ink.fill}" stroke-opacity=".5" stroke-width=".08"/>`;
    // what the watch is, in small letters around the rim; the client's own words take the middle
    if (facts) { const [h, width] = rim(facts, rr * 0.8, small, false); s += line(facts, 0, h, 'block', { arc: { r: rr * 0.8, top: false }, width }); }
    if (calName) { const [h, width] = rim(calName, rr * 0.8, small, true); s += line(calName, 0, h, 'block', { arc: { r: rr * 0.8, top: true }, width }); }
  }
  // the client's own words and marks, laid out once for this drawing and for the 3D back (backItems)
  const items = backItems(d, x), words = items.filter((it) => it.text);
  if (words.length) s += `<g data-back="text">${words.map((it, i) => `<g data-line="${i}">${line(it.text, it.y, it.h, it.font, { arc: it.arc, width: it.width, id: `${u}l${i}` })}</g>`).join('')}</g>`;
  for (const it of items) if (it.p) s += `<g data-mark="${it.p.index}" data-place="${it.p.place}"${fr.display ? '' : ` data-drag="${[it.x ?? 0, it.y, it.p.bw ?? it.p.w, it.p.bh ?? it.p.h].map((v) => f(v)).join(' ')}"`}>${own(it.p, { ...markLook(d, it.p), x: it.x ?? 0, y: it.y, rot: it.rot ?? 0, arc: it.arc, image: d.markImage })}</g>`;
  { const fig = backDetails(d, x, { u, ink: ink.fill, lip: ink.lip ?? '#ffffff' }, 'back'); defs += fig.defs; s += fig.svg; } // free design: a figure cut in the back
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
    { const side = sideDetails(d, x, { u: `${u}${lugs ? 'l' : 'c'}${Math.round(cy)}`, half, y0: yFlat0, y1: yFlat1, skip: cy > 0 ? [[d.crownPosition === '4' ? fr.B * 0.5 : 0, fr.crownR * 1.4]] : [] }); defs += side.defs; g += side.svg; } // free design: inlays and stones set into the side
    g += paint(r);
    g += `<text x="0" y="${f(T + 4.6)}" class="art-caption" font-size="1.7" font-family="${SANS}" fill="currentColor" text-anchor="middle" opacity=".75">${title}</text></g>`;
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
      g += `<g data-mark="${p.index}" data-place="flank">${own(p, { ...markLook(d, p), x: 0, y: yMid })}</g>`;
    }
    return g;
  });
  // 2. the crown side, the crown seen end-on
  const cr = fr.crownR * (fr.crownStyle === 'onion' ? 1.1 : fr.crownStyle === 'conical' ? 1.4 : 1), cyCrown = T - mm.back - fr.c.height * 0.5;
  s += elevation(16, top12 ? fr.A : fr.B, !top12, top12 ? 'Crown side (seen from 12)' : `Crown side (seen from ${d.crownPosition})`, () => {
    const cx = d.crownPosition === '4' ? fr.B * 0.5 : 0;
    let g = `<circle cx="${f(cx)}" cy="${f(cyCrown)}" r="${f(cr)}" fill="url(#${u}p)" stroke="#000" stroke-opacity=".6" stroke-width=".12"/>`;
    for (let i = 0; i < 30; i++) g += `<path d="M 0 ${f(-cr)} v ${f(Math.min(0.5, cr * 0.16))}" transform="translate(${f(cx)} ${f(cyCrown)}) rotate(${i * 12})" stroke="#000" stroke-opacity=".45" stroke-width=".1"/>`;
    g += `<circle cx="${f(cx)}" cy="${f(cyCrown)}" r="${f(cr * 0.74)}" fill="url(#${u}p)" stroke="#fff" stroke-opacity=".5" stroke-width=".08"/>`;
    if (fr.crownStyle === 'cabochon' && !P.marks.some((p) => p.ok && p.place === 'crown')) g += `<circle cx="${f(cx)}" cy="${f(cyCrown)}" r="${f(cr * 0.5)}" fill="#1d3fa6" stroke="#fff" stroke-opacity=".6" stroke-width=".08"/>`;
    for (const p of P.marks) if (p.ok && p.place === 'crown') g += `<g data-mark="${p.index}" data-place="crown">${own(p, { ...markLook(d, p), x: cx, y: cyCrown })}</g>`;
    return g;
  });
  // 3. the buckle or clasp from above, to scale, when it carries a mark: the strap runs up to the watch
  for (const p of P.marks) if (p.ok && p.place === 'buckle') {
    const B = p.buckle, tone = buckleOf(d).color, bInk = inkOn(tone), cy = 39.5, w = B.W / 2, band = B.band;
    const strapFill = band ? `url(#${u}v)` : d.strapColor;
    defs += `<linearGradient id="${u}k" x1="0" y1="0" x2="1" y2="1">${stops([[0, mix(tone, '#ffffff', 0.55)], [0.4, tone], [0.7, mix(tone, '#000000', 0.3)], [1, mix(tone, '#ffffff', 0.25)]])}</linearGradient>`;
    const metalFill = `fill="url(#${u}k)" stroke="#000" stroke-opacity=".55" stroke-width=".1"`;
    let g = `<g transform="translate(0 ${f(cy)})">`, my = 0;
    if (B.type === 'pin') {
      // the short piece comes down from the watch into the frame; the tongue lies on the far bar
      const hw = w + 1.7 + (B.shape === 'square' ? 0.35 : 0), y0 = -5.6, y1 = B.shape === 'square' ? 2.8 : 2.4, bar = B.shape === 'square' ? 1.9 : 2.0;
      g += `<rect x="${f(-w)}" y="-8" width="${f(2 * w)}" height="${f(8 + y0 + 3.2)}" fill="${strapFill}" stroke="#000" stroke-opacity=".4" stroke-width=".1"/>`;
      const outer = B.shape === 'square' ? `M ${f(-hw)} ${f(y0)} H ${f(hw)} V ${f(y1)} H ${f(-hw)} Z`
        : B.shape === 'tang' ? `M ${f(-hw)} ${f(y0)} H ${f(hw)} C ${f(hw)} ${f(y0 + 4)} ${f(hw * 0.5)} ${f(y1)} ${f(hw * 0.3)} ${f(y1)} H ${f(-hw * 0.3)} C ${f(-hw * 0.5)} ${f(y1)} ${f(-hw)} ${f(y0 + 4)} ${f(-hw)} ${f(y0)} Z`
          : `M ${f(-hw)} ${f(y0)} H ${f(hw)} V ${f(y1 - 3)} Q ${f(hw)} ${f(y1)} ${f(hw - 3)} ${f(y1)} H ${f(-hw + 3)} Q ${f(-hw)} ${f(y1)} ${f(-hw)} ${f(y1 - 3)} Z`;
      const k = (hw - bar) / hw, ky = (y1 - y0 - 2 * bar) / (y1 - y0), mid = (y0 + y1) / 2;
      g += `<path d="${outer} M ${f(-hw * k)} ${f(mid - (mid - y0) * ky)} V ${f(mid + (y1 - mid) * ky)} H ${f(hw * k)} V ${f(mid - (mid - y0) * ky)} Z" fill-rule="evenodd" ${metalFill}/>`;
      g += `<rect x="-.55" y="${f(y0 + 0.3)}" width="1.1" height="${f(y1 - y0 - 0.5)}" rx=".5" ${metalFill}/>`;
      my = y1 - bar / 2;
    } else {
      // the cover of the clasp, the strap or bracelet running under it
      const long = band ? (B.type === 'butterfly' ? 5.2 : 13) : 9.5, cw = B.type === 'butterfly' ? B.W * 0.4 : B.W + (band ? 1.5 : 2.6);
      g += `<rect x="${f(-w)}" y="-8" width="${f(2 * w)}" height="16" fill="${strapFill}" stroke="#000" stroke-opacity=".4" stroke-width=".1"/>`;
      if (band) for (let i = -7; i < 8; i += 2) g += `<path d="M ${f(-w)} ${i} H ${f(w)}" stroke="#000" stroke-opacity=".3" stroke-width=".08"/>`;
      g += `<rect x="${f(-cw / 2)}" y="${f(-long / 2)}" width="${f(cw)}" height="${f(long)}" rx="${f(B.shape === 'square' ? 0.35 : 1.3)}" ${metalFill}/>`;
      if (!band) { g += `<circle cx="0" cy="${f(-long / 2 + 2.2)}" r="1" ${metalFill}/>`; my = long / 2 - 2.4; }
    }
    g += `<g data-mark="${p.index}" data-place="buckle">${own(p, { ...markLook(d, p), ...(markLook(d, p).fill ? {} : bInk), x: p.x, y: my })}</g>`;
    g += `<text x="0" y="${f(8.2)}" class="art-caption" font-size="1.7" font-family="${SANS}" fill="currentColor" text-anchor="middle" opacity=".75">${B.type === 'pin' ? 'Buckle, from above' : 'Clasp, from above'}</text></g>`;
    s += g;
  }
  return `<svg viewBox="-31 -48 62 96" role="img" aria-label="The sides of the watch" xmlns="http://www.w3.org/2000/svg" text-rendering="geometricPrecision"><defs>${defs}</defs>${s}</svg>`;
}

/** Which view shows mark number `index` ('front', 'back' or 'side'), or null. */
export const markView = (design, index) => { const p = derive(normalize(design)).personal.marks[index]; return p?.ok ? p.view : null; };
