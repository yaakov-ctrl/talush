// Where each hour numeral stands on the dial and how tall it is: ONE rule, read by the drawing (render.js) and by
// the 3D model (render3d.js), so the two views cannot disagree. Every numeral of a dial has the same height. On a
// shaped dial (rectangular, tonneau, square) the numerals follow the frame, each kept whole inside the minute track.
// When they would touch each other or an inner frame, ALL of them shrink together; a numeral that would still stand
// on a small dial, the date window or the open heart is left out whole, never cut.
import { CALIBERS, SHAPES, dateHour, markerMakeOf } from './catalog.js';
import { movementTurn } from './consequences.js';

const rad = (deg) => (deg * Math.PI) / 180;
const r2 = (n) => Math.round(n * 100) / 100;
export const NUMERAL_STYLES = ['arabic', 'arabic-raised', 'breguet', 'roman', 'hebrew'];
/** Height of a figure over the font size it is set in (Newsreader lining figures; the same ratio places the others). */
export const CAP = 0.73;
const ROMAN = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
const HEBREW = ['\u05d9\u05d1', '\u05d0', '\u05d1', '\u05d2', '\u05d3', '\u05d4', '\u05d5', '\u05d6', '\u05d7', '\u05d8', '\u05d9', '\u05d9\u05d0'];
/** What is written at an hour (0 is twelve). */
export const hourText = (style, h) => (style === 'roman' ? ROMAN[h] : style === 'hebrew' ? HEBREW[h] : String(h || 12));
/** Width of that text in figure heights. */
function widthOf(style, text) {
  if (style === 'roman') return [...text].reduce((s, ch) => s + (ch === 'I' ? 0.36 : 0.9), 0) + 0.12;
  if (style === 'hebrew') return [...text].reduce((s, ch) => s + (ch === '\u05d9' || ch === '\u05d5' || ch === '\u05d6' ? 0.5 : 0.95), 0);
  if (style === 'breguet') return [...text].reduce((s, ch) => s + (ch === '1' ? 0.56 : 0.74), 0);
  return [...text].reduce((s, ch) => s + (ch === '1' ? 0.7 : 0.9), 0);
}

/** Half the width of the dial at height y, and half its height at x: the true outline of each dial shape, in mm. */
export function dialHalfWidth(shape, a, b, y) {
  const v = Math.abs(y);
  if (shape === 'round') return v >= a ? 0 : Math.sqrt(a * a - v * v);
  if (v > b * 1.04) return 0;
  if (shape === 'tonneau') {
    // the side is one curve from the top corner, bulging to 1.005 a at the middle
    let lo = 0, hi = 0.5;
    const yOf = (t) => { const m = 1 - t; return -0.965 * m ** 3 - 1.5 * m * m * t + 1.5 * m * t * t + 0.965 * t ** 3; };
    if (v > b * 0.965) { const k = (b * 1.0 - v) / (b * 0.035); return k <= 0 ? 0 : a * 0.78 * Math.min(1, k * 1.2); }
    for (let i = 0; i < 30; i++) { const t = (lo + hi) / 2; if (-yOf(t) * b > v) lo = t; else hi = t; }
    const t = (lo + hi) / 2;
    return a * (0.78 + 0.9 * t * (1 - t));
  }
  const k = a * (shape === 'square' ? 0.2 : 0.13);
  if (v > b) return 0;
  if (v <= b - k) return a;
  const dy = v - (b - k);
  return a - k + Math.sqrt(Math.max(0, k * k - dy * dy));
}
export function dialHalfHeight(shape, a, b, x) {
  const u = Math.abs(x);
  if (shape === 'round') return u >= a ? 0 : Math.sqrt(a * a - u * u);
  if (shape === 'tonneau') { if (u > a * 1.005) return 0; let lo = 0, hi = b * 1.0; for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if (dialHalfWidth(shape, a, b, m) >= u) lo = m; else hi = m; } return lo; }
  const k = a * (shape === 'square' ? 0.2 : 0.13);
  if (u > a) return 0;
  if (u <= a - k) return b;
  const dx = u - (a - k);
  return b - k + Math.sqrt(Math.max(0, k * k - dx * dx));
}
/** Is the point inside the dial, at least `margin` from its edge. */
export const insideDial = (shape, a, b, px, py, margin = 0) => Math.abs(px) <= dialHalfWidth(shape, a, b, py) - margin && Math.abs(py) <= dialHalfHeight(shape, a, b, px) - margin;

/** The box a numeral fills: [x0, y0, x1, y1] in mm, y down. Romans turn with their hour, so their box is the turned one. */
export function markBox(m, pad = 0) {
  const t = rad(m.turn), cw = Math.abs(Math.cos(t)), sw = Math.abs(Math.sin(t));
  const hw = (m.w * cw + m.cap * sw) / 2 + pad, hh = (m.w * sw + m.cap * cw) / 2 + pad;
  return [m.x - hw, m.y - hh, m.x + hw, m.y + hh];
}
/** The four corners of a numeral as it really stands, turned with its hour when it is a Roman one. */
export function markCorners(m) {
  const t = rad(m.turn), c = Math.cos(t), s = Math.sin(t);
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([p, q]) => { const u = (p * m.w) / 2, v = (q * m.cap) / 2; return [m.x + u * c - v * s, m.y + u * s + v * c]; });
}
const boxesMeet = (p, q) => p[0] < q[2] && q[0] < p[2] && p[1] < q[3] && q[1] < p[3];
const boxMeetsCircle = (bx, c, pad = 0) => { const nx = Math.max(bx[0], Math.min(c.x, bx[2])), ny = Math.max(bx[1], Math.min(c.y, bx[3])); return Math.hypot(nx - c.x, ny - c.y) < c.r + pad; };

/**
 * What already stands on the dial and a numeral must keep clear of: { circles: [{x, y, r, what}], boxes: [[x0,y0,x1,y1,what]], hours: Set }.
 * `hours` are the hours given up to a feature of the movement (a small dial, the date, the moon, the gauge, the open heart),
 * as the minute track and the batons use them too.
 */
export function dialObstacles(d, x) {
  const c = x.caliber ?? CALIBERS[d.caliber], a = x.dialD / 2, shaped = Boolean(SHAPES[d.caseShape]?.shapedDial);
  const b = shaped ? a + (x.caseLength - d.caseDiameter) / 2 : a, skel = d.dialFinish === 'skeleton';
  const turned = (pos) => (movementTurn(d) ? ((pos + movementTurn(d) - 1) % 12) + 1 : pos);
  const at = (r, hour) => [r * Math.sin(rad(hour * 30)), -r * Math.cos(rad(hour * 30))];
  const inner = Math.min(c.movementD / 2, a) * 0.56;
  const circles = [], boxes = [], hours = new Set();
  for (const s of x.subdials?.list ?? []) {
    circles.push({ x: s.x, y: s.y, r: s.r + 0.3, what: 'subdial' });
    if (s.at && Number.isInteger(s.at)) hours.add(s.at);
    // a small dial between two hours takes the marker it reaches
    else for (let h = 1; h <= 12; h++) { const [mx, my] = at(a - 2.2, h); if (Math.hypot(mx - s.x, my - s.y) < s.r + 0.6) hours.add(h); }
  }
  if (!x.subdials?.own) {
    if (c.moon) { const [px, py] = at(shaped ? b * 0.5 : inner, turned(c.moon)), r = Math.min(a * 0.3, inner * 0.7); circles.push({ x: px, y: py + r * 0.2, r: r * 0.85, what: 'moon' }); hours.add(turned(c.moon)); }
    if (c.gauge) { const [px, py] = at(shaped ? b * 0.5 : inner, turned(c.gauge)), r = Math.min(a * 0.26, inner * 0.62); circles.push({ x: px, y: py, r, what: 'gauge' }); hours.add(turned(c.gauge)); }
  }
  if (c.complications.includes('openheart')) { const [px, py] = at(inner, turned(9)); circles.push({ x: px, y: py, r: a * 0.26 + 0.35, what: 'open heart' }); hours.add(turned(9)); }
  if (c.datePos && d.dateWindow && !skel) {
    const hr = dateHour(d), r0 = Math.min(c.movementD / 2 - 3.2, a - 3.2), [px, py] = hr === 3 ? [r0, 0] : at(r0, hr), k = d.datePosition === 'at-430' ? 0.5 : 0;
    boxes.push([px - 1.95 - k, py - 1.7 - k, px + 1.95 + k, py + 1.7 + k, 'date window']);
    if (Number.isInteger(hr)) hours.add(hr);
  }
  return { circles, boxes, hours };
}
/** The frame inside the dial that numerals stand outside of: the hobnail centre of an engine-turned dial. Null when there is none. */
export function innerFrame(d, x) {
  if (d.dialFinish !== 'guilloche' || d.dialArt !== 'classic') return null;
  const a = x.dialD / 2, shaped = Boolean(SHAPES[d.caseShape]?.shapedDial), b = shaped ? a + (x.caseLength - d.caseDiameter) / 2 : a;
  return shaped ? { a: a * 0.52 + 0.66, b: b * 0.52 + 0.66, round: false } : { a: a * 0.6 + 0.66, b: a * 0.6 + 0.66, round: true };
}

/**
 * The hour numerals of a dial: { cap, size, marks: [{ h, hour, text, x, y, r, deg, turn, w, cap }], left: [{ hour, why }] }.
 * `cap` is the height of every figure in mm (one value for the whole dial), `size` the font size that gives it, x and y
 * the centre of the figure (mm, y down), `turn` its rotation. `ring` ({ width }) puts them on a skeleton's chapter ring;
 * `skip` are hours a renderer leaves out for its own reasons (a client's mark at 12, a figure standing at an hour, the open lower arc).
 */
export function hourLayout(d, x, { ring = null, skip = [], pave = false, clear = false } = {}) {
  const style = d.markers;
  if (!NUMERAL_STYLES.includes(style)) return { cap: 0, size: 0, marks: [], left: [] };
  const a = x.dialD / 2, shaped = Boolean(SHAPES[d.caseShape]?.shapedDial), b = shaped ? a + (x.caseLength - d.caseDiameter) / 2 : a;
  const shape = shaped ? d.caseShape : 'round', reach = Math.min(a, b);
  const raised = style === 'arabic-raised' || (style === 'arabic' && d.markerMake === 'applied');
  const obstacles = clear ? { circles: [], boxes: [], hours: new Set() } : dialObstacles(d, x), frame = ring ? null : innerFrame(d, x), given = new Set(skip);
  const gap = pave ? 1.2 : 1.75; // the minute track and a breath of dial
  // the height the style asks for; on a ring, the height the ring gives
  let cap = Math.min(reach * ({ roman: 0.19, hebrew: 0.245, breguet: 0.24 }[style] ?? (raised ? 0.25 : 0.22)), a * 0.25) * CAP;
  if (ring) cap = Math.min(ring.width * (raised ? 0.86 : style === 'hebrew' ? 0.82 : 0.76), style === 'roman' ? a * 0.17 : a * 0.21) * CAP;
  const ringMid = ring ? (ring.width + 0.35) / 2 : 0;
  const place = (cap0) => Array.from({ length: 12 }, (_, h) => {
    const deg = h * 30, hour = h || 12, text = hourText(style, h), w = widthOf(style, text) * cap0;
    const turn = style === 'roman' ? (deg > 90 && deg < 270 ? deg - 180 : deg) : 0;
    const m = { h, hour, text, deg, turn, w, cap: cap0 };
    const sin = Math.sin(rad(deg)), cos = Math.cos(rad(deg));
    let r;
    if (ring) r = (shaped ? Math.min((a - ringMid) / Math.abs(sin || 1e-9), (b - ringMid) / Math.abs(cos || 1e-9)) : a - ringMid) - 0.1;
    else if (!shaped) r = a - gap + 0.2 - cap0 * 0.75;
    else {
      // follow the frame: the figure's own box against the inside of the minute track, then drawn in until all of it is on the dial
      const [bx0, by0, bx1, by1] = markBox({ ...m, x: 0, y: 0 }), hw = (bx1 - bx0) / 2, hh = (by1 - by0) / 2;
      r = Math.min((a - gap - hw) / Math.abs(sin || 1e-9), (b - gap - hh) / Math.abs(cos || 1e-9));
      for (let i = 0; i < 80; i++) {
        const cx = r * sin, cy = -r * cos;
        if (markCorners({ ...m, x: cx, y: cy }).every(([px, py]) => insideDial(shape, a, b, px, py, gap - 0.35))) break;
        r -= 0.1;
      }
    }
    return { ...m, r: r2(r), x: r2(r * sin), y: r2(-r * cos) };
  });
  const clash = (marks) => {
    const shown = marks.filter((m) => !given.has(m.hour) && !obstacles.hours.has(m.hour));
    for (let i = 0; i < shown.length; i++) {
      const bi = markBox(shown[i], 0.12);
      for (let j = i + 1; j < shown.length; j++) if (boxesMeet(bi, markBox(shown[j], 0.12))) return true;
      if (frame && (frame.round ? boxMeetsCircle(markBox(shown[i]), { x: 0, y: 0, r: frame.a }) : boxesMeet(markBox(shown[i]), [-frame.a, -frame.b, frame.a, frame.b]))) return true;
    }
    return false;
  };
  // all together: the same height for every figure, reduced until none touches another or the inner frame
  let marks = place(cap);
  const floor = cap * 0.5;
  while (!ring && clash(marks) && cap > floor) { cap = Math.max(floor, cap * 0.96); marks = place(cap); }
  const left = [];
  marks = marks.filter((m) => {
    if (given.has(m.hour)) return false;
    if (obstacles.hours.has(m.hour)) { left.push({ hour: m.hour, why: 'a feature of the movement stands at this hour' }); return false; }
    const bx = markBox(m, 0.15);
    const hit = obstacles.circles.find((c) => boxMeetsCircle(bx, c)) ?? (obstacles.boxes.find((q) => boxesMeet(bx, q)) && { what: 'date window' });
    if (hit) { left.push({ hour: m.hour, why: `it would stand on the ${hit.what}` }); return false; }
    return true;
  });
  return { cap: r2(cap), size: r2(cap / CAP), marks, left, frame, shape, a, b, onRing: Boolean(ring), clear };
}

/**
 * The faults of a layout, for the tests and for anyone who wants proof: an empty list means every figure has one height,
 * none touches another, the frame, a small dial or the date, and none leaves the dial.
 */
export function layoutFaults(d, x, layout) {
  const out = [], { marks, frame, shape, a, b } = layout, obstacles = layout.clear ? { circles: [], boxes: [] } : dialObstacles(d, x);
  if (new Set(marks.map((m) => m.cap)).size > 1) out.push('figures of different heights');
  marks.forEach((m, i) => {
    const bx = markBox(m);
    if (!layout.onRing && !markCorners(m).every(([px, py]) => insideDial(shape, a, b, px, py, 0.3))) out.push(`${m.hour} leaves the dial`);
    for (const o of marks.slice(i + 1)) if (boxesMeet(bx, markBox(o))) out.push(`${m.hour} touches ${o.hour}`);
    if (frame && (frame.round ? boxMeetsCircle(bx, { x: 0, y: 0, r: frame.a - 0.1 }) : boxesMeet(bx, [-frame.a + 0.1, -frame.b + 0.1, frame.a - 0.1, frame.b - 0.1]))) out.push(`${m.hour} touches the inner frame`);
    for (const c of obstacles.circles) if (boxMeetsCircle(bx, c)) out.push(`${m.hour} stands on the ${c.what}`);
    for (const q of obstacles.boxes) if (boxesMeet(bx, q)) out.push(`${m.hour} stands on the date window`);
  });
  return out;
}

const LUME_DAY = { c3: '#dcecc0', bgw9: '#d5f0f4', cream: '#e7d3a1' };
/** The named marker colours, as the drawing paints them; any '#rrggbb' is itself. */
const MARKER_TONE = { silver: '#d5d8de', gilt: '#d8b566', black: '#1c1c22', white: '#f4f2ea', blue: '#27479c' };
/**
 * The colour of the hour numerals: ONE rule for the drawing and the 3D model, so they cannot disagree.
 * `ground` says what the numerals stand on: { dark, skel, paleGround, pave, ink (the print colour on that ground), cutInk (a sandwich dial's slot colour) }.
 * Returns { metal, hex, raised, flat }: `metal` numerals are applied metal in `hex`; the others are printed in `hex`.
 * Applied metal is used where the specification or the dial calls for it (raised numerals, a gilt or silver choice, a dark
 * dial, gold hands, stones); on a light dial with no such call the numerals are printed in the dial's ink.
 */
export function numeralPaint(d, { dark = false, skel = false, paleGround = !dark, pave = false, ink = dark ? '#eeeade' : '#1b1b20', cutInk = null } = {}) {
  const own = MARKER_TONE[d.markerColor] ?? (/^#[0-9a-f]{6}$/i.test(String(d.markerColor)) ? d.markerColor : null);
  const flat = d.markerMake === 'printed' || markerMakeOf(d) === 'cutout';
  const gilt = d.handColor === 'gold';
  const raised = (d.markers === 'arabic-raised' || (d.markers === 'arabic' && d.markerMake === 'applied')) && !flat;
  const applied = own ?? (skel ? (d.chapterColor === 'gilt' || paleGround ? '#1b1a1f' : '#dcbc72') : gilt ? '#d8b566' : d.handColor === 'blued' && !dark ? '#3a5294' : d.handColor === 'black' && !dark ? '#2a2a30' : '#d5d8de');
  const metal = !flat && (raised || d.markerColor === 'gilt' || d.markerColor === 'silver' || (d.markerColor === 'auto' && (skel ? !paleGround && d.chapterColor !== 'gilt' : gilt || dark || pave)));
  // a sandwich dial shows the luminous plate through its slots: that colour in daylight, whichever view draws it
  const slot = markerMakeOf(d) === 'cutout' ? LUME_DAY[d.lume] ?? (/^#[0-9a-f]{6}$/i.test(String(d.lume)) ? d.lume : cutInk) : null;
  return { metal, hex: (metal ? applied : slot ?? own ?? (skel ? applied : ink)).toLowerCase(), raised, flat };
}
/** A colour as the eye files it: 'gold', 'blue', 'dark', 'light' or 'mid'. The sweep holds the 3D material to the drawing's fill by this. */
export function paintClass(hex) {
  const n = parseInt(String(hex).replace('#', ''), 16), r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, sat = max === min ? 0 : (max - min) / (1 - Math.abs(2 * l - 1));
  if (sat > 0.28 && b > r * 1.25 && b > g) return 'blue';
  if (sat > 0.3 && r > b * 1.25 && g > b * 1.1 && l > 0.3) return 'gold';
  return l < 0.3 ? 'dark' : l > 0.62 ? 'light' : 'mid';
}
