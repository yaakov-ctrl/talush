// Personalisation: the client's own words, letters, symbols and logo, on every place of the watch that can carry them.
// Pure functions, shared by browser, server and tests. engine.js calls normalizePersonal, derivePersonal and
// validatePersonal; the drawings, the 3D model, the panels, the chat and the watchmaker's sheet all read
// derivePersonal, so what is shown, what is said and what is sent to the watchmaker can never disagree.
import { OPTIONS, SYMBOLS, MARK_OPTIONS, MARKS_MAX, MARK_IMAGE_MAX, TEXT_LIMITS, BEZELS } from './catalog.js';

const round1 = (n) => Math.round(n * 10) / 10;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const rad = (deg) => (deg * Math.PI) / 180;
const count = (t) => [...String(t ?? '')].length;
const cut = (t, n) => [...String(t ?? '')].slice(0, Math.max(0, n)).join('').trim();
const low = (s) => s.charAt(0).toLowerCase() + s.slice(1);

/** The client's words are kept exactly as typed; only control and invisible characters go. Drawings never read them as markup (see personalart.js). */
const UNSAFE = /[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}]/gu;
export const cleanText = (value, max) => cut(String(value ?? '').replace(/[\u2018\u02bc`\u00b4]/g, '\u2019').replace(/[\r\n\t]+/g, ' ').replace(UNSAFE, '').replace(/ {2,}/g, ' ').trim(), max);
const PNG = /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/;
export const isMarkImage = (v) => typeof v === 'string' && v.length <= MARK_IMAGE_MAX && v.length > 60 && PNG.test(v);

/** Width one character takes, as a share of the letter height (capital height), spacing included. Estimates, kept on the safe side. */
export const ADVANCE = { block: 1.0, serif: 0.75, script: 0.68 };
/** The smallest letter (capital height, mm) each technique can make and an eye can read. */
export const MIN_LETTER = { engraved: 0.8, printed: 0.6, applied: 1.2 };
/** Letter height asked for by each size, in mm, on a 35 mm dial; other dials scale it. */
export const SIZE_MM = { small: 1.0, medium: 1.6, bold: 2.4 };
export const PERSONAL_FIELDS = ['engraving', 'engraving2', 'engraving3', 'engravingFont', 'engravingLayout', 'marks', 'markImage'];
/** As cut or printed: block lettering is set in capitals. */
export const lettered = (text, font) => (font === 'block' ? String(text).toUpperCase() : String(text));

const VIEW = { dial12: 'front', dial6: 'front', dialCentre: 'front', bridge: 'front', plaque: 'front', ring: 'front', bezel: 'front', flank: 'side', crown: 'side', back: 'back', rotor: 'back' };
const TECH = { dial12: ['printed', 'applied', 'engraved'], dial6: ['printed', 'applied', 'engraved'], dialCentre: ['printed', 'applied', 'engraved'], plaque: ['engraved', 'applied'], ring: ['printed', 'engraved'] };
const PLACES = Object.keys(VIEW);
/** How much of the time a place is in view when the watch is worn: the dial always, the back never. */
const EXPOSURE = { dial12: 1, dial6: 0.95, plaque: 0.9, bezel: 0.72, bridge: 0.7, dialCentre: 0.6, ring: 0.5, flank: 0.35, crown: 0.3, back: 0.2, rotor: 0.15 };
const WHERE = {
  dial12: 'on the dial, under 12', dial6: 'on the dial, above 6', dialCentre: 'on the dial, just below the centre', bridge: 'on a bridge of the movement', plaque: 'on a small plaque',
  ring: 'on the chapter ring at 12', bezel: 'on the bezel at 6', flank: 'on the left side of the case', crown: 'on the end of the crown', back: 'on the back of the watch', rotor: 'on the rotor, seen through the glass back',
};
const LOOK = { front: 'the front view', back: 'the Back view', side: 'the Side view' };

// ---------- the list of marks, kept as JSON text ----------
const one = (v, map, fallback) => (Object.hasOwn(map, v) ? v : fallback);
function cleanMark(m, houses) {
  if (!m || typeof m !== 'object' || Array.isArray(m)) return null;
  const kind = one(m.kind, MARK_OPTIONS.kind, m.symbol && !m.text ? 'symbol' : 'text');
  const symbol = one(m.symbol, MARK_OPTIONS.symbol, 'star');
  let text = kind === 'logo' ? '' : cleanText(m.text, kind === 'symbol' ? 3 : TEXT_LIMITS.mark);
  if (houses.test(text)) text = ''; // another house's name is never carried
  if (kind === 'symbol' && symbol !== 'circle') text = '';
  if (kind === 'text' && !text) return null;
  return { kind, text, symbol, place: one(m.place, MARK_OPTIONS.place, 'auto'), font: one(m.font, MARK_OPTIONS.font, 'serif'), technique: one(m.technique, MARK_OPTIONS.technique, 'engraved'), size: one(m.size, MARK_OPTIONS.size, 'small'), color: one(m.color, MARK_OPTIONS.color, 'auto') };
}
/** The marks of a design as a list. Never throws; bad data is dropped. */
export function readMarks(value) {
  let list = value;
  if (typeof value === 'string') { if (!value || value.length > 4000) return []; try { list = JSON.parse(value); } catch { return []; } }
  return Array.isArray(list) ? list.slice(0, 24) : [];
}
export const writeMarks = (list) => (list.length ? JSON.stringify(list) : '');
/** A design's marks with one added, changed (`at` given) or removed (`mark` null), as the text to store. */
export function withMark(design, mark, at = -1) {
  const list = readMarks(design?.marks);
  if (at >= 0 && at < list.length) { if (mark) list[at] = { ...list[at], ...mark }; else list.splice(at, 1); } else if (mark) list.push(mark);
  return writeMarks(list.slice(-MARKS_MAX));
}

/** Called at the end of engine.normalize. `out` holds a primitive for every key; `source` is the raw input (marks may arrive as a list). */
export function normalizePersonal(out, houses, source = {}) {
  for (const key of ['engraving', 'engraving2', 'engraving3']) {
    const text = cleanText(out[key], TEXT_LIMITS[key]);
    out[key] = houses.test(text) ? '' : text;
  }
  // lines close up: an empty first line is never followed by a second
  [out.engraving, out.engraving2, out.engraving3] = [...[out.engraving, out.engraving2, out.engraving3].filter(Boolean), '', '', ''];
  out.markImage = isMarkImage(out.markImage) ? out.markImage : '';
  const raw = Array.isArray(source?.marks) ? source.marks : readMarks(out.marks);
  const list = raw.map((m) => cleanMark(m, houses)).filter((m) => m && (m.kind !== 'logo' || out.markImage)).slice(0, MARKS_MAX);
  out.marks = writeMarks(list);
  return out;
}

// ---------- geometry ----------
const ringWidth = (d, a, b) => (d.chapterRing === 'slim' ? Math.max(2.3, Math.min(a, b) * 0.17) : Math.max(3.6, Math.min(a, b) * 0.29));
const at = (r, deg) => [r * Math.sin(rad(deg)), -r * Math.cos(rad(deg))];
export const crownRadius = (d) => (d.crown === 'screw-down' ? clamp(d.caseDiameter * 0.15, 5.4, 6.8) : clamp(d.caseDiameter * 0.13, 4.4, 5.8)) / 2;

/** The measurements every placement reads, once per design. */
function frame(d, x) {
  const A = d.caseDiameter / 2, B = x.caseLength / 2, a = x.dialD / 2, shaped = Boolean(x.shape.shapedDial), b = shaped ? a + (B - A) : a;
  const c = x.caliber, skel = d.dialFinish === 'skeleton', least = Math.min(A, B);
  const mm = Object.fromEntries(x.stack.map((s) => [s.key, s.mm]));
  const display = d.caseback === 'display';
  const plateR = least - 3.1, windowR = display ? Math.max(0, Math.min(least - 4.1, c.movementD / 2 - 0.6)) : 0;
  const bA = Math.min(a + x.bezelWidth, A - 0.45), bB = shaped ? Math.min(b + x.bezelWidth, B - 0.45) : bA;
  const band = round1(mm.movement + mm.dial + mm.hands - 1.57); // the flat of the flank, between its chamfers
  const flankLength = round1(d.caseShape === 'round' ? Math.PI * d.caseDiameter * 50 / 360 : ['cushion', 'square'].includes(d.caseShape) ? d.caseDiameter * 0.47 : x.caseLength * 0.55);
  const hasRing = skel && d.chapterRing !== 'none';
  const pave = d.gemSetting === 'pave' && d.gem !== 'none' && !skel;
  const numerals = ['arabic', 'arabic-raised', 'breguet', 'roman', 'hebrew'].includes(d.markers);
  const keep = d.markers === 'none' ? 0.9 : numerals ? 0.66 : 0.78; // the share of the dial inside the hour markers
  return { A, B, a, b, c, shaped, skel, least, mm, display, plateR, windowR, ringBack: plateR - (windowR + 0.5), rr: least - 3.6, bA, bB, band, flankLength, hasRing, ringW: hasRing ? ringWidth(d, a, b) : 0, pave, keep, scale: clamp(a / 17.5, 0.75, 1.3), crownR: crownRadius(d) };
}

/** What stands on the dial already: sub-dials, an open heart, the date window and the hands' axis. */
function obstacles(d, f) {
  const { c, a, b, shaped, skel } = f, list = [{ x: 0, y: 0, r: 1.5, name: 'the centre of the hands' }];
  const turned = (pos) => (d.crownPosition === '12' && c.rotatable ? ((pos + 8) % 12) + 1 : pos);
  const inner = Math.min(c.movementD / 2, a) * 0.56;
  for (const pos of c.subdials) {
    const spot = turned(pos), [px, py] = at(shaped && spot === 6 ? b * 0.52 : skel ? inner * 0.95 : inner, spot * 30);
    list.push({ x: px, y: py, r: Math.min(a * (skel ? 0.2 : 0.27), inner * 0.62) + 0.25, name: c.complications.includes('chrono') ? 'a chronograph counter' : 'the small seconds dial' });
  }
  if (c.complications.includes('openheart') && !skel) { const [px, py] = at(inner, 270); list.push({ x: px, y: py, r: a * 0.26 + 0.35, name: 'the open heart' }); }
  if (c.datePos && d.dateWindow) list.push({ x: Math.min(c.movementD / 2 - 3.2, a - 3.2), y: 0, hw: 1.95, hh: 1.7, name: 'the date window' });
  return list;
}
const hits = (m, o, gap = 0.35) => {
  if (o.r) { const dx = Math.max(Math.abs(m.x - o.x) - m.w / 2, 0), dy = Math.max(Math.abs(m.y - o.y) - m.h / 2, 0); return Math.hypot(dx, dy) < o.r + gap; }
  return Math.abs(m.x - o.x) < m.w / 2 + o.hw + gap && Math.abs(m.y - o.y) < m.h / 2 + o.hh + gap;
};

const SPOT_NAMES = { under12: 'under 12', above6: 'above 6', centre: 'just below the centre', upper: 'above the centre', lower: 'below the centre', left: 'on the left, towards 9', right: 'on the right, towards 3' };

/**
 * One mark tried in one place. Returns where it sits, how tall its letters really come out, and whether the
 * place can physically carry it; when it cannot, `why` says so in plain words.
 * `taken`: places and dial boxes already used by earlier marks.
 */
function tryPlace(d, x, f, m, place, taken) {
  const { a, b, A, skel } = f;
  const view = VIEW[place], technique = (TECH[place] ?? ['engraved']).includes(m.technique) ? m.technique : (TECH[place] ?? ['engraved'])[0];
  const minH = MIN_LETTER[technique], adv = ADVANCE[m.font];
  const circle = m.kind === 'symbol' && m.symbol === 'circle';
  const text = m.kind === 'text' || circle ? lettered(m.text, m.font) : '', n = count(text);
  const front = view === 'front', want = SIZE_MM[m.size] * (front ? f.scale : 1);
  const out = { place, view, technique, kind: m.kind, text, symbol: m.kind === 'symbol' ? m.symbol : null, font: m.font, size: m.size, color: m.color, minH, ok: false, notes: [], where: WHERE[place], look: LOOK[view] };
  const no = (why) => ({ ...out, why });
  if (taken.places.has(place) && !place.startsWith('dial')) return no(`${WHERE[place][0].toUpperCase()}${WHERE[place].slice(1)} already carries one of your marks.`);

  /** Size the mark for a surface that allows letters `cap` mm tall, glyphs `glyphCap` mm, across `room` mm. */
  const fit = (cap, room, glyphCap = cap * 2.2) => {
    if (m.kind !== 'text') {
      const s = Math.min(want * (m.kind === 'logo' ? 3 : 2.2) * (circle ? 1.15 : 1), glyphCap, room);
      return { letter: circle ? s * (n > 2 ? 0.27 : 0.36) : 0, w: s, h: s, legible: s >= (m.kind === 'logo' ? 2.4 : 1.2), fits: 0, room, need: m.kind === 'logo' ? 2.4 : 1.2 };
    }
    let letter = Math.min(want, cap);
    if (n * adv * letter > room) letter = room / (n * adv);
    return { letter, w: n * adv * letter, h: letter * 1.25, legible: letter >= minH && cap >= minH, fits: cap >= minH ? Math.floor(room / (minH * adv)) : 0, room };
  };
  const tooSmall = (s, surface) => (m.kind === 'text'
    ? s.fits ? `${surface} has ${round1(s.room)} mm of room: ${s.fits} character${s.fits === 1 ? '' : 's'} fit${s.fits === 1 ? 's' : ''} in the smallest ${technique} letters that can be read (${minH} mm), and yours has ${n}.` : `${surface} is too narrow for letters: the smallest ${technique} letters that can be read are ${minH} mm tall.`
    : `${surface} is too small for a ${m.kind === 'logo' ? 'logo' : 'symbol'} to be read (it needs ${s.need} mm).`);
  const done = (s, px, py, extra = {}) => ({ ...out, ok: true, x: px, y: py, w: s.w, h: s.h, letter: round1(s.letter), fits: s.fits, room: round1(s.room), ...extra });

  if (['dial12', 'dial6', 'dialCentre', 'bridge', 'plaque'].includes(place)) {
    const onDial = place.startsWith('dial');
    if (onDial && skel) return no('This watch is openworked: there is no solid dial to carry a mark. A bridge, a small plaque or the chapter ring can.');
    if (place === 'bridge' && !skel) return no('The bridges are only seen on an openworked (skeleton) watch.');
    if (f.pave && place !== 'bridge') return no('The stones cover the whole dial, so there is no free surface on it.');
    if (onDial && technique === 'engraved' && ['enamel', 'stone', 'mop', 'meteorite', 'marquetry', 'lacquer'].includes(d.dialFinish)) return no(`${OPTIONS.dialFinish[d.dialFinish]} cannot be engraved: a graver would crack or tear it. Printed or applied metal works.`);
    const pad = place === 'plaque' ? 0.9 : place === 'bridge' ? 1.1 : 0;
    const spots = onDial ? { under12: [0, -0.44 * b], above6: [0, 0.44 * b], centre: [0, 0.2 * b], upper: [0, -0.3 * b], lower: [0, 0.32 * b], left: [-0.42 * a, 0], right: [0.42 * a, 0] }
      : { under12: [0, -0.46 * b], above6: [0, 0.46 * b], left: [-0.44 * a, 0], right: [0.44 * a, 0] };
    const wantSpot = { dial12: 'under12', dial6: 'above6', dialCentre: 'centre', bridge: 'above6', plaque: 'under12' }[place], p0 = spots[wantSpot];
    const keep = onDial ? f.keep : skel ? (f.hasRing ? 1 - f.ringW / Math.min(a, b) - 0.04 : 0.9) : f.keep;
    const roomAt = (y, h) => (f.shaped ? 2 * keep * a : 2 * Math.sqrt(Math.max(0, (keep * a) ** 2 - (Math.abs(y) + h / 2 + pad) ** 2))) - 2 * pad;
    const cap = place === 'dialCentre' ? Math.min(SIZE_MM.small * f.scale, a * 0.16) : a * 0.16;
    const s = fit(cap, Math.max(0, roomAt(p0[1], Math.min(want, cap) * 1.25)), a * 0.4);
    if (!s.legible) return no(tooSmall(s, `The dial ${SPOT_NAMES[wantSpot]}`));
    const box = (p) => ({ x: p[0], y: p[1], w: s.w + 2 * pad + (place === 'plaque' ? 2 : 0), h: s.h + 2 * pad });
    const inside = (q) => (f.shaped ? Math.abs(q.x) + q.w / 2 <= keep * a + 0.01 && Math.abs(q.y) + q.h / 2 <= keep * b + 0.01
      : [[-1, -1], [1, -1], [-1, 1], [1, 1]].every(([sx, sy]) => Math.hypot(q.x + sx * q.w / 2, q.y + sy * q.h / 2) <= keep * a + 0.01));
    const obs = [...obstacles(d, f), ...taken.boxes.map((o) => ({ name: 'another of your marks', ...o }))];
    const order = Object.entries(spots).sort(([, p], [, q]) => Math.hypot(p[0] - p0[0], p[1] - p0[1]) - Math.hypot(q[0] - p0[0], q[1] - p0[1]));
    const blocker = obs.find((o) => hits(box(p0), o));
    const free = order.find(([, p]) => inside(box(p)) && !obs.some((o) => hits(box(p), o)));
    if (!free) return no(`${blocker ? `${blocker.name[0].toUpperCase()}${blocker.name.slice(1)} is in the way` : 'There is not enough clear room'} ${SPOT_NAMES[wantSpot]}, and no other clear place on the dial is large enough at this size.`);
    const [spot, p] = free, moved = spot !== wantSpot;
    const where = onDial ? `on the dial, ${SPOT_NAMES[spot]}` : `${place === 'bridge' ? 'on a bridge of the movement' : 'on a small plaque'}, ${SPOT_NAMES[spot]}`;
    const res = done(s, p[0], p[1], { pad, spot, moved, where, plate: pad ? { w: box(p).w, h: box(p).h } : null });
    if (moved) res.notes.push(`${blocker ? `${blocker.name[0].toUpperCase()}${blocker.name.slice(1)} sits ${SPOT_NAMES[wantSpot]}` : `There is not enough clear room ${SPOT_NAMES[wantSpot]}`}, so your mark is placed ${SPOT_NAMES[spot]} instead.`);
    if (place === 'dialCentre' && m.size !== 'small') res.notes.push('A line at the centre is always small, so the hands stay clear of it.');
    return res;
  }
  if (place === 'ring') {
    if (!f.hasRing) return no(skel ? 'This skeleton has no chapter ring.' : 'A solid dial has no separate chapter ring: the mark goes on the dial itself.');
    if (m.kind === 'logo') return no(`A logo on the ${round1(f.ringW)} mm chapter ring would be too small to read.`);
    const rm = b - f.ringW / 2, s = fit(f.ringW * 0.45, 2 * Math.sin(rad(24)) * rm, f.ringW * 0.72);
    if (!s.legible) return no(tooSmall(s, `The chapter ring at 12 (${round1(f.ringW)} mm wide)`));
    return done(s, 0, -rm, { arc: { r: rm, top: true }, replaces12: true });
  }
  if (place === 'bezel') {
    if (!['smooth', 'stepped'].includes(d.bezel)) return no(`A ${BEZELS[d.bezel].name.toLowerCase()} bezel is covered by its ${d.bezel === 'gemset' ? 'stones' : ['fluted', 'coin'].includes(d.bezel) ? 'ridges' : 'scale'}, so there is no plain metal on it for a mark.`);
    const width = f.bA - a - 0.25, flat = d.bezel === 'stepped' ? width / 2 : width, rb = f.shaped ? (b + 0.25 + f.bB) / 2 : (a + 0.25 + f.bA) / 2 + (d.bezel === 'stepped' ? width / 4 : 0) - 0.15;
    const s = fit(flat - 0.5, f.shaped ? a * 1.3 : rad(100) * rb, flat - 0.3);
    if (!s.legible) return no(tooSmall(s, `The bezel (${round1(flat)} mm of flat metal)`));
    return done(s, 0, rb, { arc: f.shaped ? null : { r: rb, top: false } });
  }
  if (place === 'flank') {
    const s = fit(Math.min(f.band * 0.5, 2.2), f.flankLength, f.band * 0.62);
    if (!s.legible) return no(tooSmall(s, `The side of this ${d.caseDiameter} mm ${OPTIONS.caseShape[d.caseShape].toLowerCase()} case`));
    const res = done(s, 0, 0, { band: f.band, length: f.flankLength });
    if (x.material.specialist) res.notes.push(`${x.material.name} is too hard for a graver, so the side is marked by laser.`);
    return res;
  }
  if (place === 'crown') {
    if (d.crownStyle === 'cabochon') return no('The end of a cabochon crown is set with a stone, so there is no metal there to engrave.');
    const across = round1(f.crownR * (d.crownStyle === 'onion' ? 1.1 : d.crownStyle === 'conical' ? 2.0 : 1.4));
    if (m.kind === 'text' && n > 2) return no(`The end of the crown is ${across} mm across: one or two letters, or a symbol, fit there, and yours has ${n} characters.`);
    if (m.kind === 'logo') return no(`The end of the crown is ${across} mm across: too small for a logo to be read.`);
    const s = fit(across * (n > 1 ? 0.42 : 0.62), across * 0.8, across * 0.78);
    if (!s.legible) return no(tooSmall(s, `The end of the crown (${across} mm across)`));
    return done(s, 0, 0, { across });
  }
  if (place === 'back') {
    if (f.display) {
      const s = fit(f.ringBack - 0.7, rad(60) * (f.windowR + 0.5 + f.ringBack / 2), f.ringBack - 0.5);
      if (!s.legible || f.ringBack - 0.7 < 0.8) return no(`The glass takes almost the whole back: only ${round1(Math.max(0, f.ringBack))} mm of metal is left around it, too little for a mark.`);
      return done(s, 0, f.windowR + 0.5 + f.ringBack / 2, { arc: { r: f.windowR + 0.5 + f.ringBack / 2, top: false }, where: 'on the back, on the metal ring under the glass' });
    }
    const s = fit(3.2, f.rr * 1.2, f.rr * 0.5);
    return s.legible ? done(s, 0, -f.rr * 0.34) : no(tooSmall(s, 'The back'));
  }
  if (place === 'rotor') {
    if (!f.display) return no('The rotor is hidden behind a solid back: it is seen only through a glass back.');
    if (f.c.type !== 'automatic') return no(`${f.c.name} has no rotor: only an automatic movement has one.`);
    const s = fit(Math.min(2.4, f.windowR * 0.2), f.windowR * 0.95, f.windowR * 0.36);
    return s.legible ? done(s, 0, f.windowR * 0.5) : no(tooSmall(s, 'The rotor'));
  }
  return no('That place is not known.');
}

/** How noticeable a placement is, from 0 to 1: how often it is in view, how large it comes out, how it stands against its surface. */
function visibility(d, p) {
  if (!p.ok) return 0;
  const size = p.kind === 'text' ? p.letter / 2.4 : Math.max(p.w, p.h) / 5.5;
  const polished = d.caseFinish === 'polished';
  const contrast = p.place.startsWith('dial') ? (p.technique === 'engraved' ? 0.75 : 1) : p.place === 'plaque' ? 1 : p.place === 'bridge' ? (d.bridgeFinish === 'polished' ? 0.55 : 0.75) : p.place === 'ring' ? 0.9 : polished ? 0.7 : 0.85;
  return Math.round(EXPOSURE[p.place] * Math.min(1, size) ** 0.5 * contrast * 1000) / 1000;
}

function placeAll(d, x, f) {
  const taken = { places: new Set(), boxes: [] }, out = [];
  readMarks(d.marks).forEach((m, index) => {
    let p;
    if (m.place === 'auto') p = ranked(d, x, f, m, taken)[0] ?? { ...tryPlace(d, x, f, m, 'back', taken), auto: true };
    else p = tryPlace(d, x, f, m, m.place, taken);
    p = { ...p, index, wanted: m.place, auto: m.place === 'auto', score: visibility(d, p), mark: m };
    if (p.ok) { taken.places.add(p.place); if (p.view === 'front' && p.place !== 'ring' && p.place !== 'bezel') taken.boxes.push({ x: p.x, y: p.y, hw: (p.plate?.w ?? p.w) / 2, hh: (p.plate?.h ?? p.h) / 2, name: 'another of your marks' }); }
    out.push(p);
  });
  return out;
}
/** Every place that can carry mark `m` on this watch, most noticeable first. */
function ranked(d, x, f, m, taken = { places: new Set(), boxes: [] }, sizes = [m.size]) {
  const list = [];
  for (const place of PLACES) for (const size of sizes) {
    const p = tryPlace(d, x, f, { ...m, size }, place, taken);
    if (p.ok && !p.moved) list.push({ ...p, score: visibility(d, p) });
  }
  return list.sort((p, q) => q.score - p.score);
}
/**
 * The places mark number `index` could go on this watch, most noticeable first. `bigger: true` also tries larger sizes.
 * Each entry is a placement with `score`; `mark` is what to store to get it.
 */
export function choices(design, x, index, { bigger = false } = {}) {
  const f = frame(design, x), marks = readMarks(design.marks), m = marks[index];
  if (!m) return [];
  const others = placeAll({ ...design, marks: writeMarks(marks.filter((_, i) => i !== index)) }, x, f);
  const taken = { places: new Set(others.filter((p) => p.ok).map((p) => p.place)), boxes: others.filter((p) => p.ok && p.view === 'front' && !['ring', 'bezel'].includes(p.place)).map((p) => ({ x: p.x, y: p.y, hw: (p.plate?.w ?? p.w) / 2, hh: (p.plate?.h ?? p.h) / 2 })) };
  const order = Object.keys(SIZE_MM), sizes = bigger ? order.slice(order.indexOf(m.size)) : [m.size];
  return ranked(design, x, f, m, taken, sizes).map((p) => ({ ...p, mark: { ...m, place: p.place, size: p.size, technique: p.technique } }));
}
/** Why a place cannot carry mark `index` on this watch, or '' when it can. */
export function placeProblem(design, x, index, place) {
  const m = readMarks(design.marks)[index] ?? { kind: 'text', text: 'A', symbol: 'star', font: 'serif', technique: 'engraved', size: 'small', color: 'auto' };
  if (place === 'auto') return '';
  const p = tryPlace(design, x, frame(design, x), m, place, { places: new Set(), boxes: [] });
  return p.ok ? '' : p.why;
}

function backOf(d, f) {
  const lines = [d.engraving, d.engraving2, d.engraving3].filter(Boolean).map((t) => lettered(t, d.engravingFont));
  const adv = ADVANCE[d.engravingFont], longest = Math.max(0, ...lines.map(count));
  const base = { on: lines.length > 0, lines, font: d.engravingFont, plateR: round1(f.plateR), windowR: round1(f.windowR), rr: f.rr };
  if (f.display) {
    // only the metal ring around the glass can be cut: one run of words over the top
    const ringW = f.ringBack, rm = f.windowR + 0.5 + ringW / 2;
    const text = lines.join(' \u00b7 '), n = count(text), length = 2 * Math.PI * rm * 260 / 360;
    const hMax = clamp(ringW - 0.7, 0, 1.6), h = n ? Math.min(hMax, length / (n * adv)) : hMax;
    return { ...base, where: 'ring', layout: 'arc', text, ringW: round1(ringW), rm, length: round1(length), h: round1(Math.max(h, 0)), fits: hMax >= MIN_LETTER.engraved ? Math.floor(length / (MIN_LETTER.engraved * adv)) : 0, ok: !base.on || (hMax >= MIN_LETTER.engraved && h >= MIN_LETTER.engraved) };
  }
  const arc = d.engravingLayout === 'arc';
  // straight: every line across the middle; around the edge: first line over the top, second under, third across the middle
  const width = arc ? rad(170) * f.rr * 0.62 : f.rr * 1.5;
  const hMax = arc ? Math.min(f.rr * 0.15, 1.8) : Math.min(f.rr * 0.19, 2.2);
  const h = longest ? Math.min(hMax, width / (longest * adv)) : hMax;
  return { ...base, where: 'plate', layout: arc ? 'arc' : 'straight', text: lines.join(' \u00b7 '), length: round1(width), h: round1(h), fits: Math.floor(width / (MIN_LETTER.engraved * adv)), ok: !base.on || h >= MIN_LETTER.engraved };
}

/** Everything about the personalisation that follows from the watch: sizes, what fits, where each mark really goes. */
export function derivePersonal(d, x) {
  const f = frame(d, x);
  return { back: backOf(d, f), marks: placeAll(d, x, f), frame: f };
}

/** Physics only. `add(level, id, message, fix, fixLabel)` as in engine.validate. */
export function validatePersonal(d, x, add) {
  const { back, marks } = x.personal ?? derivePersonal(d, x);
  const skel = d.dialFinish === 'skeleton';
  if (back.on && back.where === 'ring') {
    if (back.ringW - 0.7 < MIN_LETTER.engraved) {
      add('error', 'back-ring', `The glass takes almost the whole back of this watch: only ${Math.max(0, back.ringW)} mm of metal is left around it, and the smallest letters an engraver can cut (${MIN_LETTER.engraved} mm) need ${round1(MIN_LETTER.engraved + 0.7)} mm. ${skel ? 'A skeleton needs its glass back, so the words cannot go there.' : 'A solid back gives the whole back to your words.'}`, skel ? { engraving: '', engraving2: '', engraving3: '' } : { caseback: 'solid' }, skel ? 'Remove the back engraving' : 'Solid back');
    } else if (!back.ok) {
      add('error', 'back-length', `With a glass back the words run around the ${back.ringW} mm metal ring: ${back.fits} characters fit at the smallest legible size, and yours come to ${count(back.text)}. ${skel ? 'Shorter words fit.' : 'A solid back has room for all of it.'}`, skel ? { engraving: cut(d.engraving, back.fits), engraving2: '', engraving3: '' } : { caseback: 'solid' }, skel ? `Shorten to ${back.fits} characters` : 'Solid back');
    } else add('info', 'back-ring-note', `With a glass back, your words are engraved on the metal ring around the glass, in ${back.h} mm letters.`);
  } else if (back.on && !back.ok) {
    add('error', 'back-length', `A line on the back of this ${d.caseDiameter} mm watch has ${back.length} mm of room: ${back.fits} characters fit at the smallest legible size (${MIN_LETTER.engraved} mm), and your longest line has ${Math.max(...back.lines.map(count))}.`, Object.fromEntries(['engraving', 'engraving2', 'engraving3'].map((k) => [k, cut(d[k], back.fits)])), `Shorten to ${back.fits} characters`);
  }
  if (back.on && d.caseMaterial === 'bronze' && d.caseback === 'solid') add('info', 'back-metal', 'The back of a bronze watch is steel or titanium, so your engraving is cut into that.');

  // a mark that cannot go where it was asked moves to the most noticeable place that works, and says why
  const bad = marks.find((p) => !p.ok);
  if (bad) {
    const list = readMarks(d.marks), best = choices(d, x, bad.index)[0];
    const fix = best ? list.map((m, i) => (i === bad.index ? best.mark : m)) : list.filter((_, i) => i !== bad.index);
    add('error', 'mark-place', `${bad.why} ${best ? `Your mark moves ${best.where}.` : 'No place on this watch can carry it as it is: make it shorter, or choose a symbol.'}`, { marks: writeMarks(fix) }, best ? cap(best.where) : 'Remove the mark');
  }
  for (const p of marks) {
    if (!p.ok) continue;
    for (const note of p.notes) add('info', 'mark-placed', note);
    if (p.technique === 'applied' && p.place.startsWith('dial') && ['enamel', 'stone', 'mop'].includes(d.dialFinish)) add('warn', 'mark-applied-dial', `An applied mark stands on two fine feet that pass through the dial, and drilling ${OPTIONS.dialFinish[d.dialFinish].toLowerCase()} risks cracking it. Printed is the safe choice.`);
    if (p.place === 'bridge' || p.place === 'plaque') add('info', 'mark-work', p.place === 'bridge' ? 'A mark on a bridge is cut by hand before the bridge is finished and plated.' : 'The plaque is a small separate plate, engraved and then fixed with two screws.');
  }
  if (marks.some((p) => p.kind === 'logo')) add('info', 'mark-own', 'The logo must be your own mark. Your watchmaker receives the picture you uploaded and makes it in one colour.');
}
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// ---------- in words: for the chat, the specification, the watchmaker's sheet and the price ----------
/** "the letter W", "the word “Dana”", "a star", "your logo". */
export function markName(m) {
  if (m.kind === 'logo') return 'your logo';
  if (m.kind === 'symbol') return m.symbol === 'circle' && m.text ? `\u201c${m.text}\u201d in a circle` : `${/^[aeiou]/i.test(SYMBOLS[m.symbol].name) ? 'an' : 'a'} ${low(SYMBOLS[m.symbol].name)}`;
  return count(m.text) === 1 ? `the letter ${m.text}` : `\u201c${m.text}\u201d`;
}
/** One sentence for the client: where the mark is and how to see it. */
export function markSentence(p) {
  const size = p.kind === 'text' ? `in ${p.letter} mm letters` : `${round1(Math.max(p.w, p.h))} mm across`;
  return `${cap(markName(p.mark ?? p))} is ${p.technique} ${p.where}, ${size}. Look at ${p.look}${p.view === 'front' ? '' : ' (the tabs above the watch)'}.`;
}

/** What is personalised, as rows of [label, value]. Empty when nothing is. */
export function personalRows(d, x) {
  const { back, marks } = x.personal ?? derivePersonal(d, x), rows = [];
  if (back.on) {
    rows.push(['Back engraving, exact text', back.where === 'ring' ? `\u201c${back.text}\u201d` : back.lines.map((l, i) => `Line ${i + 1}: \u201c${l}\u201d`).join('  ')]);
    rows.push(['Back engraving, lettering', `${OPTIONS.engravingFont[back.font]}, letters about ${back.h} mm tall, ${back.where === 'ring' ? `around the ${back.ringW} mm metal ring of the glass back` : back.layout === 'arc' ? 'around the edge of the solid back (line 1 over the top, line 2 under, line 3 across the middle)' : 'in straight lines across the middle of the solid back'}`]);
  }
  marks.forEach((p, i) => {
    if (!p.ok) return;
    const what = p.kind === 'text' ? `\u201c${p.text}\u201d, ${low(MARK_OPTIONS.font[p.font])} lettering, letters ${p.letter} mm tall (${round1(p.w)} mm wide)`
      : p.kind === 'logo' ? `the client\u2019s own logo (picture attached), in one colour, ${round1(Math.max(p.w, p.h))} mm across`
        : `${SYMBOLS[p.symbol].name}${p.symbol === 'circle' && p.text ? ` with \u201c${p.text}\u201d` : ''}, ${round1(p.w)} mm across`;
    const pos = p.view === 'front' && p.place !== 'bezel' && p.place !== 'ring' ? `, its centre ${round1(Math.hypot(p.x, p.y))} mm from the middle of the dial` : '';
    const plate = p.plate ? `; ${p.place === 'bridge' ? 'bridge area' : 'plaque'} ${round1(p.plate.w)} \u00d7 ${round1(p.plate.h)} mm` : '';
    rows.push([`Mark ${i + 1}`, `${what}; ${p.technique}${p.color === 'auto' ? '' : `, ${low(MARK_OPTIONS.color[p.color])}`}; ${p.where}${pos}${plate}`]);
  });
  return rows;
}

/** Rough extra cost in US dollars [low, high] for each personalisation, before the finish level is applied. */
export function personalCosts(d, x) {
  const { back, marks } = x.personal ?? derivePersonal(d, x), out = [];
  if (back.on) out.push(['Engraved text', [30 + 15 * (back.lines.length - 1), 150 + 40 * (back.lines.length - 1)], back.where === 'ring' ? 'around the glass back' : 'on the back']);
  for (const p of marks) {
    if (!p.ok) continue;
    const base = { printed: [60, 250], engraved: [50, 260], applied: [200, 700] }[p.technique];
    const extra = (p.kind === 'logo' ? 60 : 0) + (p.place === 'plaque' ? 80 : 0) + (p.place === 'bridge' || p.place === 'rotor' ? 60 : 0) + (p.place.startsWith('dial') && p.technique === 'engraved' ? 70 : 0);
    out.push([`Mark: ${markName(p.mark)}`, [base[0] + extra, base[1] + extra * 3], `${p.technique} ${p.where}`]);
  }
  return out;
}

// ---------- honesty: never "Done" for what the drawing does not show ----------
export const NOT_DRAWN = 'I can note this for the watchmaker, but the drawing cannot show it yet';
/**
 * The guard run on every reply. `changed` is the list of design keys a reply really changed.
 * When the only thing that changed is the watchmaker's notes, any "Done" wording is replaced by the honest sentence.
 */
export function honestReply(message, changed) {
  const text = String(message ?? '');
  if (!changed.length || changed.some((k) => k !== 'customWork')) return text;
  const rest = text.replace(/^\s*(done|all done|sure|of course|certainly|absolutely)\b[^.!?:]*[.!?:]\s*/i, '').replace(/\b(done|it is done|that is done)\b[.:!]?\s*/gi, '');
  return rest.startsWith(NOT_DRAWN) ? rest : `${NOT_DRAWN}. ${rest}`.trim();
}

// ---------- the chat: what a sentence asks for ----------
const SYMBOL_WORDS = [[/\bstar of david|magen david\b/, 'starofdavid'], [/\bstar\b/, 'star'], [/\bheart\b/, 'heart'], [/\banchor\b/, 'anchor'], [/\bcrown (symbol|shape|sign|mark|emblem)|\ba (small |little |tiny |big |large )?crown\b(?! (at|on the|end|to|position|guard))/, 'crown'], [/\bcross\b/, 'cross'], [/\bcrescent|half[- ]moon\b/, 'crescent'], [/\bhamsa|hand of (fatima|miriam)\b/, 'hamsa'], [/\binfinity\b/, 'infinity']];
const PLACE_WORDS = [
  [/\bcase ?back|on the back|back of the (watch|case)|\bthe back\b/, 'back'], [/\brotor\b/, 'rotor'], [/\bbezel\b/, 'bezel'],
  [/\b(end|tip|top|face) of the crown|crown (end|tip|cap)|\b(on|onto|to) the crown\b/, 'crown'], [/\b(side|flank|edge) of the (case|watch)|on the (side|flank)|case (side|flank)\b/, 'flank'],
  [/\bbridges?\b/, 'bridge'], [/\bplaque|plate|cartouche\b/, 'plaque'], [/\bchapter ring\b/, 'ring'],
  [/\b(under|below|beneath) (the )?12\b/, 'dial12'], [/\b(above|over) (the )?(6|six)\b/, 'dial6'], [/\b(centre|center|middle) (line|of the dial)|centred line|centered line\b/, 'dialCentre'],
];
const quoted = (brief) => brief.match(/["\u201c\u201d']([^"\u201c\u201d']{1,60})["\u201c\u201d']/)?.[1] ?? brief.match(/\u2018([^\u2019]{1,60})\u2019/)?.[1] ?? null;
const SIZE_WORDS = [[/\b(small|little|tiny|discreet|subtle)\b/, 'small'], [/\b(bold|big|large|huge)\b/, 'bold'], [/\bmedium\b/, 'medium']];
const FONT_WORDS = [[/\bscript|cursive|handwrit|italic\b/, 'script'], [/\bblock|capitals|sans\b/, 'block'], [/\bserif\b/, 'serif']];
const TECH_WORDS = [[/\bengrav|carv|incis|etch/, 'engraved'], [/\bapplied|raised|in relief\b/, 'applied'], [/\bprint|paint/, 'printed']];
const first = (list, words, fallback = null) => list.find(([re]) => re.test(words))?.[1] ?? fallback;

/**
 * Read one message for personalisation. Returns null when it asks for none; otherwise
 * { patch, focus, say, needsLogo } where `patch` is the design keys to set, `focus` the index of the mark to show,
 * and `say` one or two honest sentences about what was done and where to look.
 */
export function readPersonal(brief, design, x) {
  const raw = String(brief ?? ''), words = raw.toLowerCase();
  const marks = readMarks(design?.marks), last = marks.length - 1;
  const place = first(PLACE_WORDS, words), size = first(SIZE_WORDS, words), font = first(FONT_WORDS, words), tech = first(TECH_WORDS, words);
  const placed = (d2, i) => (derivePersonalFor(d2, x).marks[i]);
  const done = (list, i, lead = '') => {
    let d2 = { ...design, marks: writeMarks(list) };
    const now = i >= 0 ? placed(d2, i) : null;
    if (now && !now.ok) {
      // it cannot go where asked at this size: a smaller size in the same place first, then the best place that works, and it says why
      const sizes = Object.keys(SIZE_MM), smaller = sizes.slice(0, sizes.indexOf(list[i].size)).reverse();
      for (const size of smaller) {
        const d3 = { ...design, marks: writeMarks(list.map((m, j) => (j === i ? { ...m, size } : m))) };
        if (placed(d3, i)?.ok) return { patch: { marks: d3.marks }, focus: i, lead: `${lead} It is smaller there, because that is the room there is.`.trim(), design: d3 };
      }
      const best = choices(d2, deriveFor ? deriveFor(d2) : x, i)[0];
      if (best) { d2 = { ...design, marks: writeMarks(list.map((m, j) => (j === i ? best.mark : m))) }; lead = `${now.why} So I put it in the nearest place that works.`; }
    }
    return { patch: { marks: d2.marks }, focus: i, lead, design: d2 };
  };

  // remove
  if (/\b(remove|delete|drop|no|without|take (off|away))\b[^.]{0,30}\b(mark|logo|monogram|initials?|letter|symbol|personali[sz]ation)\b/.test(words) && marks.length) {
    return { patch: { marks: writeMarks(marks.slice(0, -1)) }, focus: -1, lead: `I removed ${markName(marks[last])}.` };
  }
  if (/\b(remove|delete|drop|no|without)\b[^.]{0,20}\b(back )?(engraving|inscription|dedication)\b/.test(words) && (design.engraving || design.engraving2)) {
    return { patch: { engraving: '', engraving2: '', engraving3: '' }, focus: -1, lead: 'I removed the words from the back.' };
  }

  // an existing mark: more noticeable, bigger, smaller, moved
  if (marks.length && /\b(more|better|easier)\b[^.]{0,30}\b(noticeable|visible|prominent|see|seen|find|stand out)|\bcan(not|'t| not) see\b|\bsomewhere (beautiful|better|nicer|more)|\b(better|nicer|beautiful|interesting) (place|spot|way)\b|\bstand out\b/.test(words)) {
    const now = placed(design, last), better = choices(design, x, last, { bigger: true }).filter((p) => p.score > (now?.score ?? 0) + 0.02);
    if (!better.length) return { patch: {}, focus: last, lead: `${cap(markName(marks[last]))} is already in the most noticeable place this watch has, at the largest size that fits.` };
    const pick = better[0];
    return done(marks.map((m, i) => (i === last ? pick.mark : m)), last, 'I moved it to the most noticeable place this watch can give it.');
  }
  if (marks.length && !quoted(raw) && /\b(bigger|larger|bolder|smaller|more discreet|more subtle)\b/.test(words) && /\b(it|mark|letter|logo|monogram|initials?|symbol|engraving|\bw\b)\b/.test(words)) {
    const order = Object.keys(SIZE_MM), at0 = order.indexOf(marks[last].size), up = !/smaller|discreet|subtle/.test(words);
    const next = order[clamp(at0 + (up ? 1 : -1), 0, 2)];
    if (next === marks[last].size) return { patch: {}, focus: last, lead: `${cap(markName(marks[last]))} is already at the ${up ? 'boldest' : 'smallest'} size.` };
    return done(marks.map((m, i) => (i === last ? { ...m, size: next } : m)), last, `I made it ${up ? 'bigger' : 'smaller'}.`);
  }
  if (marks.length && place && /\b(move|put|place|shift|relocate) (it|the (mark|letter|logo|monogram|initials?|symbol|w))\b/.test(words)) {
    return done(marks.map((m, i) => (i === last ? { ...m, place } : m)), last, '');
  }

  // a logo
  if (/\b(my|our|own|the) (logo|emblem|crest|coat of arms|sign|signature mark)\b|\bupload\b[^.]{0,20}\b(logo|mark|sign)\b/.test(words)) {
    if (!design.markImage) return { patch: {}, focus: -1, needsLogo: true, wants: { kind: 'logo', place: place ?? 'auto', size: size ?? 'medium' }, lead: 'Yes. I need the picture of your logo first: press \u201cPersonalise\u201d under the watch, choose \u201cYour own logo\u201d and upload it (PNG, JPEG or SVG). It must be your own mark. As soon as it is uploaded it is drawn on the watch.' };
    return done([...marks, { kind: 'logo', text: '', symbol: 'star', place: place ?? 'auto', font: 'serif', technique: tech ?? 'printed', size: size ?? 'medium', color: 'auto' }].slice(-MARKS_MAX), Math.min(marks.length, MARKS_MAX - 1));
  }

  const asks = /\b(engrav|inscri|monogram|initials?|dedicat|personali[sz]e|emboss|stamp|carv|etch)\w*|\b(put|add|place|write|print|apply)\b[^.]{0,40}\b(letters?|word|name|text|date|symbol|sign|mark|star|heart|anchor|cross|crescent|hamsa|infinity)\b/.test(words);
  if (!asks) return null;
  const symbol = first(SYMBOL_WORDS, words);
  let text = quoted(raw);
  if (!text) {
    const m = raw.match(/\b(?:initials?|monogram|letters?|word|name)\s+(?:of\s+)?([A-Z][\w.&'\u2019-]{0,19}(?:\s[A-Z][\w.&'\u2019-]{0,12}){0,2})/) ?? raw.match(/\b(?:engrave|inscribe|write|put|add|stamp|carve|etch)\s+(?:a |an |the |my |our )?(?:small |little |tiny |big |large |bold |medium |single |capital |letter |word |name |initials? )*([A-Z][A-Z0-9.&]{0,5})\b/);
    text = m?.[1] ?? null;
  }
  if (text) text = cleanText(text, 40);

  // words for the back: a dedication, a date, a sentence
  const long = text && (count(text) > TEXT_LIMITS.mark || (place === 'back' && (count(text) > 3 || /[ ,]/.test(text))));
  if (text && (long || (place === 'back' && !symbol && count(text) > 2) || (!place && /\b(dedicat|inscri)/.test(words)))) {
    const lines = text.split(/\s*[/|]\s*/).slice(0, 3);
    return { patch: { engraving: lines[0] ?? '', engraving2: lines[1] ?? '', engraving3: lines[2] ?? '', ...(font && { engravingFont: font }), ...(/around|arc|edge|circle/.test(words) && { engravingLayout: 'arc' }) }, focus: 'back', lead: '' };
  }
  if (!text && !symbol) return null;
  const skel = design.dialFinish === 'skeleton';
  const engraveWord = tech === 'engraved';
  const spot = place ?? (skel && engraveWord ? 'bridge' : !skel && /\bdial\b/.test(words) ? 'dial12' : /\bdial\b/.test(words) && skel ? 'plaque' : 'auto');
  const mark = { kind: text && !(symbol && !quoted(raw) && count(text) > 6) ? 'text' : 'symbol', text: text ?? '', symbol: symbol ?? 'star', place: spot, font: font ?? 'serif', technique: tech ?? (spot.startsWith('dial') || spot === 'auto' ? 'printed' : 'engraved'), size: size ?? 'small', color: 'auto' };
  if (symbol && (!text || /\bin a circle\b/.test(words))) { mark.kind = 'symbol'; if (/\bin a circle\b/.test(words) && text) { mark.symbol = 'circle'; mark.text = cut(text, 3); } else mark.text = ''; }
  return done([...marks, mark].slice(-MARKS_MAX), Math.min(marks.length, MARKS_MAX - 1));
}
let deriveFor = null;
/** engine.js hands over its own derive so this file never imports the engine (no import cycle). */
export function useEngine(derive) { deriveFor = derive; }
const derivePersonalFor = (d, x) => (deriveFor ? deriveFor(d).personal : derivePersonal(d, x));
