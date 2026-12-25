// Personalisation: the client's own words, letters, symbols and logo, on every place of the watch that can carry them.
// Pure functions, shared by browser, server and tests. engine.js calls normalizePersonal, derivePersonal and
// validatePersonal; the drawings, the 3D model, the panels, the chat and the watchmaker's sheet all read
// derivePersonal, so what is shown, what is said and what is sent to the watchmaker can never disagree.
import { OPTIONS, SYMBOLS, MARK_OPTIONS, MARKS_MAX, MARK_IMAGE_MAX, TEXT_LIMITS, BEZELS, METAL_BANDS, claspOf, buckleWidthOf } from './catalog.js';

const round1 = (n) => Math.round(n * 10) / 10;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const rad = (deg) => (deg * Math.PI) / 180;
const count = (t) => [...String(t ?? '')].length;
const cut = (t, n) => [...String(t ?? '')].slice(0, Math.max(0, n)).join('').trim();
const low = (s) => s.charAt(0).toLowerCase() + s.slice(1);

/** The client's words are kept exactly as typed; only control and invisible characters go. Drawings never read them as markup (see personalart.js). */
const UNSAFE = /(?![\u200c\u200d])[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}]/gu; // the two joiners stay: family emoji and Persian words need them
const nfc = (t) => { try { return t.normalize('NFC'); } catch { return t; } };
export const cleanText = (value, max) => cut(nfc(String(value ?? '')).replace(/^[\u200c\u200d]+|[\u200c\u200d]+$/g, '').replace(/[\u2018\u02bc`\u00b4]/g, '\u2019').replace(/[\r\n\t]+/g, ' ').replace(UNSAFE, '').replace(/ {2,}/g, ' ').trim(), max);
// a PNG data URL whose bytes begin with the PNG signature (iVBORw0KGgo in base64): the server runs the same check on every design it stores
const PNG = /^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]+={0,2}$/;
export const isMarkImage = (v) => typeof v === 'string' && v.length <= MARK_IMAGE_MAX && v.length > 60 && PNG.test(v);

/** Width one character takes, as a share of the letter height (capital height), spacing included. Estimates, kept on the safe side. */
export const ADVANCE = { block: 1.0, serif: 0.75, script: 0.68, condensed: 0.7, stencil: 1.05, stacked: 0.85, ringed: 0.75, mono: 0.88, hairline: 1.02, heavy: 1.0, roman: 1.2, bolditalic: 0.82 };
// ---------- how wide the words really are: the site's own typefaces, measured once at the size they are drawn (one character per glyph, space to tilde: (code - 33) / 80 of the type size) ----------
const EM = { sans: "65>YN\\Y066AN5<5CNNNNNNNNNN55NNNKgVRZWPN\\X6NVIeX]N`ROPVWoVSQ8F8RF:MPKPM=KN44M7dNOPPCG>NL^LLG777N",
  serif: "37>OO`Z177DI4=4AOOOOOOOOOO56IIIDhZUY^TP]a<D\\Qo^_R_UMV^XnZXT:A;IBIELCMEFHM75L7bNJMLA?<KJ\\IJC:4:I",
  italic: "36>OObW177CI4<3AOOOOOOOUOO66IIIDiWSW\\SO[_<CYOl[]P]TLS\\VkWUR:?:IAIHF?H@?CI86H6^LEJFA<;JFVGFB:49I",
  thin: "618WM\\U,00?N4;4@NNNNNNNNNN44NNNHeQPYXPO[V3MQHbV]M^PMPUUlRPM4B4G@7LQJQL;IK22I5bKPQQ@F;KJ]IJG232N",
  black: "66@XN[Z1::AN4;4CNNNNNNNNNN44NNNJgYRZVOM\\Y7NXJfY]N`SPPVXqXTS;G;WM;MNKNL>KO66O8eOONNDG?OM^MMG:7:N",
  mono: "Q".repeat(95),
  bolditalic: "27BUUhZ288CI5=5AUUUUUUUUUU77IIIIh]XY^VR]b?F^Sq[^U^ZOW]Zs\\ZU9?9I@IPLDPF@IP=;P;gSKQMI@@QMaMKF838I" };
// Hebrew is always set in the one Hebrew face the site carries (Frank Ruhl Libre), whatever the lettering, so it is the same on every device: alef to tav, finals included
const HEB = [52, 46, 37, 44, 52, 32, 27, 52, 54, 30, 49, 47, 49, 52, 53, 27, 35, 50, 47, 49, 50, 47, 48, 51, 48, 62, 58];
const WIDE = /[\p{Extended_Pictographic}\p{Regional_Indicator}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u, NO_WIDTH = /[\p{M}\u200c\u200d\ufe0e\ufe0f\u{1f3fb}-\u{1f3ff}]/u;
/** The width of one character that is not plain Latin, as a share of the type size. Estimates on the safe side: such letters come from the reader's own device. */
function otherEm(ch, c, table, heavy) {
  if (NO_WIDTH.test(ch)) return 0; // accents and joiners sit on the letter before them
  if (c >= 0x5d0 && c <= 0x5ea) return (HEB[c - 0x5d0] / 100) * (heavy ? 1.12 : 1.04);
  if (WIDE.test(ch)) return 1.3;
  // an accented Latin letter is as wide as the letter under the accent
  const plain = ch.normalize('NFD').codePointAt(0);
  if (plain !== c && plain >= 32 && plain < 127) return (table.charCodeAt(plain - 32) - 33) / 80;
  if (c >= 0x600 && c <= 0x6ff) return 0.72; // Arabic letters join: narrower on average than a Latin capital
  return 0.86;
}
const FACE = { block: ['sans', 0.06, 1], serif: ['serif', 0.02, 1], script: ['italic', 0, 1], condensed: ['sans', 0.04, 0.7], stencil: ['sans', 0.08, 1.02], stacked: ['serif', 0, 1], ringed: ['serif', 0.02, 1],
  mono: ['mono', 0, 1], hairline: ['thin', 0.14, 1], heavy: ['black', 0.03, 1], roman: ['serif', 0.2, 1], bolditalic: ['bolditalic', 0, 1] };
/** The letterings that are capitals only. */
const CAPS = ['block', 'stencil', 'hairline', 'heavy', 'roman'];
/**
 * The width of a run of words, in mm, for letters `letter` mm tall (capital height), in one of the letterings.
 * The drawings set every run of the back to exactly this width, so what is measured here is what is drawn.
 */
export function textWidth(text, font, letter = 1) {
  const [face, gap, squeeze] = FACE[font] ?? FACE.serif, table = EM[face];
  let em = 0;
  for (const ch of String(text ?? '')) { const c = ch.codePointAt(0), w = c >= 32 && c < 127 ? (table.charCodeAt(c - 32) - 33) / 80 : otherEm(ch, c, table, face === 'black' || face === 'bolditalic'); em += w + (w ? gap : 0); }
  return (em * squeeze * letter) / 0.7;
}
/** The smallest letter (capital height, mm) each technique can make and an eye can read. */
export const MIN_LETTER = { engraved: 0.8, printed: 0.6, applied: 1.2, cutout: 2.0, enamel: 1.5, glass: 0.6 };
/** What a mark has when nothing else is said: no plate, straight, made as its technique gives. Only what differs is stored. */
export const MARK_DEFAULTS = { backing: 'none', turn: 'flat', relief: 'auto', outline: false, tint: '', x: 0, y: 0, mm: 0, angle: 0 };
export const fullMark = (m) => ({ ...MARK_DEFAULTS, ...m });
/** The box a mark takes for letters `letter` mm tall, before it is turned: [width, height] per millimetre of letter. */
const perLetter = (font, n, text = '') => {
  if (font === 'stacked') return [Math.max(ADVANCE.stacked * 1.1, ...[...text].map((ch) => textWidth(ch, 'stacked', 1) * 1.08)), Math.max(1, n) * 1.22]; // as wide as its widest letter (a W is twice an I)
  if (font === 'ringed') return Array(2).fill(Math.max(Math.hypot(textWidth(text, 'ringed', 1) * 1.06, 1) + 0.75, 2.15)); // the ring clears the corners of the word inside it
  return [n * (ADVANCE[font] ?? 0.75), 1.25];
};
/** Letter height asked for by each size, in mm, on a 35 mm dial; other dials scale it. */
export const SIZE_MM = { small: 1.0, medium: 1.6, bold: 2.4 };
export const PERSONAL_FIELDS = ['engraving', 'engraving2', 'engraving3', 'engravingFont', 'engravingLayout', 'marks', 'markImage'];
/** As cut or printed: block lettering is set in capitals. */
export const lettered = (text, font) => (CAPS.includes(font) ? String(text).toUpperCase() : String(text));

const VIEW = { dial12: 'front', dial6: 'front', dialCentre: 'front', bridge: 'front', plaque: 'front', ring: 'front', bezel: 'front', free: 'front', flank: 'side', crown: 'side', buckle: 'side', back: 'back', rotor: 'back', backFree: 'back' };
const ON_DIAL = ['printed', 'applied', 'engraved', 'cutout', 'enamel', 'glass'], ON_PLATE = ['engraved', 'applied', 'enamel'];
const TECH = { dial12: ON_DIAL, dial6: ON_DIAL, dialCentre: ON_DIAL, plaque: ON_PLATE, ring: ['printed', 'engraved'] };
/** The ways a mark can really be made in a place. A bare letter over an openworked movement has no dial to sit on: it is a cut-out letter on fine arms, a print under the glass, or a bridge of its own. */
export function waysFor(place, mark, skel) {
  const plated = place === 'plaque' || (fullMark(mark).backing !== 'none' && (place === 'free' || place.startsWith('dial')));
  if (plated) return ON_PLATE;
  if (place === 'free') return skel ? ['applied', 'glass', 'cutout'] : ON_DIAL;
  return TECH[place] ?? ['engraved'];
}
const PLACES = Object.keys(VIEW);
/** How much of the time a place is in view when the watch is worn: the dial always, the back never. */
const EXPOSURE = { dial12: 1, dial6: 0.95, free: 0.93, plaque: 0.9, bezel: 0.72, bridge: 0.7, dialCentre: 0.6, ring: 0.5, flank: 0.35, crown: 0.3, buckle: 0.12, back: 0.2, backFree: 0.2, rotor: 0.15 };
const WHERE = {
  dial12: 'on the dial, under 12', dial6: 'on the dial, above 6', dialCentre: 'on the dial, just below the centre', bridge: 'on a bridge of the movement', plaque: 'on a small plaque',
  ring: 'on the chapter ring at 12', bezel: 'on the bezel at 6', flank: 'on the left side of the case', crown: 'on the end of the crown', buckle: 'on the buckle', back: 'on the back of the watch', rotor: 'on the rotor, seen through the glass back',
  free: 'on the front', backFree: 'on the back',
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
  const out = { kind, text, symbol, place: one(m.place, MARK_OPTIONS.place, 'auto'), font: one(m.font, MARK_OPTIONS.font, 'serif'), technique: one(m.technique, MARK_OPTIONS.technique, 'engraved'), size: one(m.size, MARK_OPTIONS.size, 'small'), color: one(m.color, MARK_OPTIONS.color, 'auto') };
  // the rest is kept only when it differs from MARK_DEFAULTS, so a plain mark stays the short record it always was
  const num = (v, lo, hi) => (Number.isFinite(Number(v)) && typeof v !== 'boolean' && v !== '' && v != null ? clamp(Math.round(Number(v) * 100) / 100, lo, hi) : 0);
  const more = { backing: one(m.backing, MARK_OPTIONS.backing, 'none'), turn: one(m.turn, MARK_OPTIONS.turn, 'flat'), relief: one(m.relief, MARK_OPTIONS.relief, 'auto'), outline: m.outline === true,
    tint: typeof m.tint === 'string' && /^#[0-9a-f]{6}$/i.test(m.tint) ? m.tint.toLowerCase() : '', x: num(m.x, -30, 30), y: num(m.y, -30, 30), mm: num(m.mm, 0, 12), angle: num(m.angle, -180, 180) };
  if (more.mm && more.mm < 0.6) more.mm = 0.6;
  for (const [k, v] of Object.entries(more)) if (v !== MARK_DEFAULTS[k]) out[k] = v;
  return out;
}
/** The marks of a design as a list. Never throws; bad data is dropped. */
export function readMarks(value) {
  let list = value;
  if (typeof value === 'string') { if (!value || value.length > 6000) return []; try { list = JSON.parse(value); } catch { return []; } }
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
  return { subdials: x.subdials?.list ?? null, A, B, a, b, c, shaped, skel, least, mm, display, plateR, windowR, ringBack: plateR - (windowR + 0.5), rr: least - 3.6, bA, bB, band, flankLength, hasRing, ringW: hasRing ? ringWidth(d, a, b) : 0, pave, keep, scale: clamp(a / 17.5, 0.75, 1.3), crownR: x.crown?.dia ? x.crown.dia / 2 : crownRadius(d), crownStyle: x.crown?.style ?? d.crownStyle };
}

/** What stands on the dial already: sub-dials, an open heart, the date window and the hands' axis. */
function obstacles(d, f) {
  const { c, a, b, shaped, skel } = f, list = [{ x: 0, y: 0, r: 1.5, name: 'the centre of the hands' }];
  const turned = (pos) => (d.crownPosition === '12' && c.rotatable ? ((pos + 8) % 12) + 1 : pos);
  const inner = Math.min(c.movementD / 2, a) * 0.56;
  if (f.subdials) for (const q of f.subdials) list.push({ x: q.x, y: q.y, r: q.r + 0.25, name: q.shows === 'seconds' ? 'the small seconds dial' : 'a small dial' });
  else for (const pos of c.subdials) {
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
const BRITTLE = ['enamel', 'stone', 'mop', 'meteorite', 'marquetry', 'lacquer'];
const PLATE_NAME = { rounded: 'a small plaque', oval: 'a small oval plate', shield: 'a small shield', round: 'a small round plate' };
/** The plate under a mark `w` by `h` mm: its own width and height. */
function plateBox(shape, w, h, pad) {
  if (shape === 'oval') return { shape, w: (w + 2 * pad) * 1.32, h: (h + 2 * pad) * 1.38 };
  if (shape === 'round') { const s = Math.hypot(w, h) + 2 * pad * 0.8; return { shape, w: s, h: s }; }
  if (shape === 'shield') return { shape, w: w + 2 * pad + 0.8, h: (h + 2 * pad) * 1.5 };
  return { shape: 'rounded', w: w + 2 * pad + 2, h: h + 2 * pad };
}
/** Where a point of the dial is, in words. */
function posWords(px, py, a, b) {
  if (Math.hypot(px, py) < 0.12 * a) return 'at the centre';
  if (Math.abs(px) < 0.12 * a) return py < 0 ? (py < -0.3 * b ? 'under 12' : 'just above the centre') : py > 0.3 * b ? 'above 6' : 'just below the centre';
  if (Math.abs(py) < 0.12 * b) return px < 0 ? 'on the left, towards 9' : 'on the right, towards 3';
  if (Math.abs(px) < 0.05) return `on the centre line, ${round1(Math.abs(py))} mm ${py < 0 ? 'above' : 'below'} the centre`;
  if (Math.abs(py) < 0.05) return `level with the centre, ${round1(Math.abs(px))} mm to the ${px < 0 ? 'left' : 'right'} of it`;
  return `${round1(Math.abs(px))} mm ${px < 0 ? 'left' : 'right'} of the centre and ${round1(Math.abs(py))} mm ${py < 0 ? 'above' : 'below'} it`;
}
/** Letters that follow the curve stand on the radius through their place, and never hang upside down. */
const curveAngle = ([px, py]) => { if (Math.hypot(px, py) < 0.5) return 0; let t = Math.round((Math.atan2(px, -py) * 180) / Math.PI); if (t > 90) t -= 180; if (t < -90) t += 180; return t; };
/** The nearest point to `want` where `ok` holds: the point itself, then rings around it. */
function nearest(want, reach, ok) {
  if (ok(want)) return { at: want, moved: 0 };
  for (let r = 0.4; r <= reach; r += 0.4) for (let i = 0; i < 16; i++) {
    const t = (i / 8) * Math.PI, q = [want[0] + r * Math.sin(t), want[1] - r * Math.cos(t)];
    if (!ok(q)) continue;
    // straight above or below reads as "the same place", so it is preferred when it is almost as near
    if (i % 8) for (const more of [0, 0.4, 0.8, 1.2]) for (const sy of [-1, 1]) { const v = [want[0], want[1] + sy * (r + more)]; if (ok(v)) return { at: v, moved: r + more }; }
    return { at: q, moved: r };
  }
  return null;
}
/** How a mark is made, in the words of a sentence that starts "The letter W is ...". */
function madeOf(technique, kind, bare) {
  const thing = kind === 'text' ? 'letter' : kind === 'logo' ? 'logo' : 'shape';
  if (technique === 'glass') return 'printed on the underside of the glass,';
  if (technique === 'cutout') return bare ? `a small bridge cut in the shape of the ${thing},` : 'cut through';
  if (technique === 'enamel') return 'engraved and filled with enamel';
  if (technique === 'applied') return bare ? `a cut-out metal ${thing} held on two fine arms,` : 'applied in metal';
  return technique;
}

function tryPlace(d, x, f, m0, place, taken) {
  const m = fullMark(m0);
  const { a, b, A, skel } = f;
  const view = VIEW[place], ways = waysFor(place, m, skel), technique = ways.includes(m.technique) ? m.technique : ways[0];
  const circle = m.kind === 'symbol' && m.symbol === 'circle';
  // where the letters follow a curve (a round bezel, the chapter ring, the ring of a glass back, the rotor) they run along it: stacked letters and a monogram in a circle need a flat place, so there they are set as a plain row
  const curved = place === 'ring' || place === 'rotor' || (place === 'bezel' && !f.shaped) || (place === 'back' && f.display);
  const font = curved && ['stacked', 'ringed'].includes(m.font) && m.kind === 'text' ? 'serif' : m.font;
  const minH = MIN_LETTER[technique], adv = ADVANCE[font];
  const text = m.kind === 'text' || circle ? lettered(m.text, font) : '', n = count(text);
  const front = view === 'front', want = m.mm > 0 ? m.mm : SIZE_MM[m.size] * (front ? f.scale : 1);
  let [wPer, hPer] = perLetter(font, n, text);
  // letters in a row are as wide as they really are (a W is twice an I), with a little air at each end
  if (text && !['stacked', 'ringed'].includes(font)) wPer = textWidth(text, font, 1) * (['serif', 'script', 'roman', 'bolditalic'].includes(font) ? 1.1 : 1.06);
  const out = { place, view, technique, kind: m.kind, text, symbol: m.kind === 'symbol' ? m.symbol : null, font, size: m.size, color: m.color, tint: m.tint, outline: m.outline, relief: m.relief, backing: m.backing, rot: 0, made: madeOf(technique, m.kind, false), minH, ok: false, notes: [], where: WHERE[place], look: LOOK[view] };
  const no = (why) => ({ ...out, why });
  if (taken.places.has(place) && !place.startsWith('dial') && !place.endsWith('ree')) return no(`${WHERE[place][0].toUpperCase()}${WHERE[place].slice(1)} already carries one of your marks.`);

  /** Size the mark for a surface that allows letters `cap` mm tall, glyphs `glyphCap` mm, across `room` mm. */
  const fit = (cap, room, glyphCap = cap * 2.2) => {
    if (m.kind !== 'text') {
      const s = Math.min(want * (m.kind === 'logo' ? 3 : 2.2) * (circle ? 1.15 : 1), glyphCap, room);
      return { letter: circle ? s * (n > 2 ? 0.27 : 0.36) : 0, w: s, h: s, legible: s >= (m.kind === 'logo' ? 2.4 : 1.2), fits: 0, room, need: m.kind === 'logo' ? 2.4 : 1.2 };
    }
    let letter = Math.min(want, (cap * 1.25) / hPer);
    if (wPer * letter > room) letter = room / wPer;
    return { letter, w: wPer * letter, h: hPer * letter, legible: letter >= minH && cap >= minH, fits: cap >= minH ? Math.floor(room / (minH * adv)) : 0, room };
  };
  const tooSmall = (s, surface) => (m.kind === 'text'
    ? s.fits >= n ? `${surface} has ${round1(s.room)} mm of room, and \u201c${text}\u201d is ${round1(textWidth(text, font, minH))} mm wide even in the smallest ${technique} letters that can be read (${minH} mm): its letters are wide ones. Narrower letters (an I, an L, a J), one letter fewer, or condensed lettering fit.`
    : s.fits ? `${surface} has ${round1(s.room)} mm of room: ${s.fits} character${s.fits === 1 ? '' : 's'} fit${s.fits === 1 ? 's' : ''} in the smallest ${technique} letters that can be read (${minH} mm), and yours has ${n}.` : `${surface} is too narrow for letters: the smallest ${technique} letters that can be read are ${minH} mm tall.`
    : `${surface} is too small for a ${m.kind === 'logo' ? 'logo' : 'symbol'} to be read (it needs ${s.need} mm).`);
  const notes = [];
  if (font !== m.font) notes.push(`${m.font === 'stacked' ? 'Stacked letters need' : 'A monogram in a circle needs'} a flat place. Here the letters follow the curve, so they are set in a plain row.`);
  if (text && /[^\u0000-\u024f\u0590-\u05ff\u2000-\u206f]/u.test(text)) notes.push('Letters and signs outside the Latin and Hebrew alphabets are drawn here in your own device\u2019s typeface. Your watchmaker sends a proof of their exact shape before cutting.');
  out.notes = notes;
  const done = (s, px, py, extra = {}) => ({ ...out, notes: [...notes], ok: true, x: px, y: py, w: s.w, h: s.h, letter: Math.round(s.letter * 100) / 100, fits: s.fits, room: round1(s.room), ...extra });

  if (['dial12', 'dial6', 'dialCentre', 'bridge', 'plaque'].includes(place)) {
    const onDial = place.startsWith('dial');
    if (onDial && skel) return no('This watch is openworked: there is no solid dial to carry a mark. A bridge, a small plaque or the chapter ring can.');
    if (place === 'bridge' && !skel) return no('The bridges are only seen on an openworked (skeleton) watch.');
    if (f.pave && place !== 'bridge') return no('The stones cover the whole dial, so there is no free surface on it.');
    const plated = place === 'plaque' || (onDial && m.backing !== 'none');
    if (onDial && !plated && technique === 'engraved' && BRITTLE.includes(d.dialFinish)) return no(`${OPTIONS.dialFinish[d.dialFinish]} cannot be engraved: a graver would crack or tear it. Printed or applied metal works.`);
    const pad = plated ? 0.9 : place === 'bridge' ? 1.1 : 0;
    const spots = onDial ? { under12: [0, -0.44 * b], above6: [0, 0.44 * b], centre: [0, 0.2 * b], upper: [0, -0.3 * b], lower: [0, 0.32 * b], left: [-0.42 * a, 0], right: [0.42 * a, 0] }
      : { under12: [0, -0.46 * b], above6: [0, 0.46 * b], left: [-0.44 * a, 0], right: [0.44 * a, 0] };
    const wantSpot = { dial12: 'under12', dial6: 'above6', dialCentre: 'centre', bridge: 'above6', plaque: 'under12' }[place], p0 = spots[wantSpot];
    const keep = onDial ? f.keep : skel ? (f.hasRing ? 1 - f.ringW / Math.min(a, b) - 0.04 : 0.9) : f.keep;
    const roomAt = (y, h) => (f.shaped ? 2 * keep * a : 2 * Math.sqrt(Math.max(0, (keep * a) ** 2 - (Math.abs(y) + h / 2 + pad) ** 2))) - 2 * pad;
    const cap = place === 'dialCentre' ? Math.min(SIZE_MM.small * f.scale, a * 0.16) : m.mm > 0 && place !== 'bridge' ? a * 0.3 : a * 0.16;
    const s = fit(cap, Math.max(0, roomAt(p0[1], Math.min(want, cap) * 1.25)), a * 0.4);
    if (!s.legible) return no(tooSmall(s, `The dial ${SPOT_NAMES[wantSpot]}`));
    const pl = plated ? plateBox(m.backing === 'none' ? 'rounded' : m.backing, s.w, s.h, pad) : place === 'bridge' ? { shape: 'bridge', w: s.w + 2 * pad, h: s.h + 2 * pad } : null;
    const box = (p) => ({ x: p[0], y: p[1], w: pl?.w ?? s.w, h: pl?.h ?? s.h });
    const inside = (q) => (f.shaped ? Math.abs(q.x) + q.w / 2 <= keep * a + 0.01 && Math.abs(q.y) + q.h / 2 <= keep * b + 0.01
      : [[-1, -1], [1, -1], [-1, 1], [1, 1]].every(([sx, sy]) => Math.hypot(q.x + sx * q.w / 2, q.y + sy * q.h / 2) <= keep * a + 0.01));
    const obs = [...obstacles(d, f), ...taken.boxes.map((o) => ({ name: 'another of your marks', ...o }))];
    const order = Object.entries(spots).sort(([, p], [, q]) => Math.hypot(p[0] - p0[0], p[1] - p0[1]) - Math.hypot(q[0] - p0[0], q[1] - p0[1]));
    const blocker = obs.find((o) => hits(box(p0), o));
    const free = order.find(([, p]) => inside(box(p)) && !obs.some((o) => hits(box(p), o)));
    if (!free) return no(`${blocker ? `${blocker.name[0].toUpperCase()}${blocker.name.slice(1)} is in the way` : 'There is not enough clear room'} ${SPOT_NAMES[wantSpot]}, and no other clear place on the dial is large enough at this size.`);
    const [spot, p] = free, moved = spot !== wantSpot;
    const where = place === 'bridge' ? `on a bridge of the movement, ${SPOT_NAMES[spot]}` : plated ? `on ${PLATE_NAME[pl.shape]}, ${SPOT_NAMES[spot]}` : technique === 'glass' ? `floating over the dial, ${SPOT_NAMES[spot]}` : technique === 'cutout' ? `the dial, ${SPOT_NAMES[spot]}` : `on the dial, ${SPOT_NAMES[spot]}`;
    const res = done(s, p[0], p[1], { pad, spot, moved, where, plate: pl, maxLetter: round1(Math.min(cap, (cap * 1.25) / hPer)) });
    if (moved) res.short = `moved clear of ${blocker ? blocker.name : 'the edge'}`;
    if (moved) res.notes.push(`${blocker ? `${blocker.name[0].toUpperCase()}${blocker.name.slice(1)} sits ${SPOT_NAMES[wantSpot]}` : `There is not enough clear room ${SPOT_NAMES[wantSpot]}`}, so your mark is placed ${SPOT_NAMES[spot]} instead.`);
    if (place === 'dialCentre' && m.size !== 'small') res.notes.push('A line at the centre is always small, so the hands stay clear of it.');
    return res;
  }
  if (place === 'free' || place === 'backFree') {
    const onBack = place === 'backFree', plated = !onBack && m.backing !== 'none', glass = technique === 'glass', bare = skel && !onBack && !plated && !glass;
    if (onBack && f.display) return no('This watch has a glass back, so a mark there goes on the metal ring around the glass: choose \u201cBack\u201d.');
    if (!onBack && f.pave && !glass) return no('The stones cover the whole dial, so there is no free surface on it. A mark printed under the glass works.');
    if (!onBack && !skel && !plated && technique === 'engraved' && BRITTLE.includes(d.dialFinish)) return no(`${OPTIONS.dialFinish[d.dialFinish]} cannot be engraved: a graver would crack or tear it. Printed or applied metal works.`);
    const least = Math.min(a, b), pad = plated ? 0.9 : 0, k = m.kind === 'text' ? 0 : (m.kind === 'logo' ? 3 : 2.2) * (circle ? 1.15 : 1);
    const R = onBack ? f.rr * 0.72 : glass ? least * 0.95 : skel ? (f.hasRing ? least - f.ringW - 0.2 : least * 0.92) : f.keep * a;
    const boxed = !onBack && f.shaped && !glass;
    const floor = k ? (m.kind === 'logo' ? 2.4 : 1.2) / k : minH, top = onBack ? Math.min(3.2, f.rr * 0.3) : least * (k ? 0.22 : 0.5);
    const rotAt = (q) => (m.turn === 'free' ? m.angle : m.turn === 'curve' && !onBack ? curveAngle(q) : 0);
    const dims = (letter, q) => {
      const w = k ? letter * k : wPer * letter, h = k ? letter * k : hPer * letter, pl = plated ? plateBox(m.backing, w, h, pad) : null;
      const W = pl?.w ?? w, H = pl?.h ?? h, rot = rotAt(q), c = Math.abs(Math.cos(rad(rot))), si = Math.abs(Math.sin(rad(rot)));
      return { w, h, plate: pl, rot, bw: W * c + H * si, bh: W * si + H * c };
    };
    const words = onBack ? backOf(d, f) : null;
    const obs = onBack
      ? [...(words.on && words.layout === 'straight' ? words.set.map((it) => ({ x: 0, y: it.y, hw: it.width / 2, hh: it.h * 0.85, name: 'your words' })) : []), ...(taken.backBoxes ?? [])]
      : [...obstacles(d, f).filter((o) => !(glass && o.name === 'the centre of the hands')), ...taken.boxes.map((o) => ({ name: 'another of your marks', ...o }))];
    const inside = (q, D) => (boxed ? Math.abs(q[0]) + D.bw / 2 <= f.keep * a + 0.01 && Math.abs(q[1]) + D.bh / 2 <= f.keep * b + 0.01
      : [[-1, -1], [1, -1], [-1, 1], [1, 1]].every(([sx, sy]) => Math.hypot(q[0] + (sx * D.bw) / 2, q[1] + (sy * D.bh) / 2) <= R + 0.01));
    const clear = (q, D) => !obs.some((o) => hits({ x: q[0], y: q[1], w: D.bw, h: D.bh }, o));
    const asked = m.x || m.y ? [m.x, m.y] : onBack ? [0, -f.rr * 0.3] : [0, -0.46 * b];
    const start = clamp(want, floor, Math.max(floor, top));
    const sizes = []; for (let l = start; l > floor; l *= 0.86) sizes.push(l); sizes.push(floor);
    for (const letter of sizes) {
      const got = nearest(asked, 2 * least, (q) => { const D = dims(letter, q); return inside(q, D) && clear(q, D); });
      if (!got) continue;
      const D = dims(letter, got.at), D0 = dims(letter, asked), blocker = obs.find((o) => hits({ x: asked[0], y: asked[1], w: D0.bw, h: D0.bh }, o));
      const pos = onBack ? (Math.hypot(...got.at) < 0.8 ? 'in the middle' : `${round1(Math.abs(got.at[0]))} mm ${got.at[0] < 0 ? 'left' : 'right'} of the middle and ${round1(Math.abs(got.at[1]))} mm ${got.at[1] < 0 ? 'above' : 'below'} it`) : posWords(got.at[0], got.at[1], a, b);
      const where = onBack ? `on the back, ${pos}` : technique === 'cutout' && !skel && !plated ? `the dial, ${pos}` : glass ? `floating over the ${skel ? 'movement' : 'dial'}, ${pos}` : plated ? `on ${PLATE_NAME[D.plate.shape]}, ${pos}` : skel ? `across the movement, ${pos}` : `on the dial, ${pos}`;
      const shrunk = letter < start - 0.01, moved = got.moved > 0.05;
      const res = { ...out, ok: true, x: round1(got.at[0] * 10) / 10, y: round1(got.at[1] * 10) / 10, w: D.w, h: D.h, bw: D.bw, bh: D.bh, rot: D.rot, plate: D.plate, pad, letter: k ? 0 : Math.round(letter * 100) / 100, fits: Math.floor((2 * R * 0.8) / (minH * adv)), room: round1(2 * R),
        where, made: madeOf(technique, m.kind, bare), free: true, moved: moved || shrunk, range: [round1(floor), round1(Math.max(floor, top))], scale: k || 1,
        arms: bare ? { R: f.hasRing ? least - f.ringW : least * 0.96, heavy: technique === 'cutout' } : null };
      if (circle) res.letter = round1(D.w * (n > 2 ? 0.27 : 0.36));
      if (moved) { res.notes.push(blocker ? `${cap(blocker.name)} is in the way there, so your mark sits in the nearest clear place, ${round1(got.moved)} mm away.` : `That is past the edge of ${onBack ? 'the back plate' : glass ? 'the glass' : skel ? 'the opening' : 'the clear part of the dial'}, so your mark sits just inside it.`); res.short = blocker ? `moved clear of ${blocker.name}` : 'moved just inside the edge'; }
      if (shrunk) { res.notes.push(`It is ${k ? `${round1(D.w)} mm across` : `${round1(letter)} mm tall`} there: the largest that fits.`); res.short = res.short ? `${res.short}, at the largest size that fits` : 'the largest size that fits there'; }
      return res;
    }
    return no(`There is no clear room on ${onBack ? 'the back' : 'the front'} for it at a size that can be read.`);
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
    const across = round1(f.crownR * (f.crownStyle === 'onion' ? 1.1 : f.crownStyle === 'conical' ? 1.85 : 1.4)); // the flat end cap, as modelled
    if (m.kind === 'text' && n > 2) return no(`The end of the crown is ${across} mm across: one or two letters, or a symbol, fit there, and yours has ${n} characters.`);
    if (m.kind === 'logo') return no(`The end of the crown is ${across} mm across: too small for a logo to be read.`);
    if (x.crown?.top?.bow) return no('The bow of a pocket-watch crown passes over its end, so a mark there would be hidden. The side of the case or the back has room.');
    // at most six tenths of the end disc, counting every letter as wide as a W (1.35 times its height)
    const s = fit(across * (n > 1 ? 0.36 : 0.56), across * 0.6, across * 0.6);
    if (!s.legible) return no(`${tooSmall(s, `The end of the crown (${across} mm across)`)}${['large', 'oversize'].includes(d.crownSize) ? '' : ' A large crown has more room, and so does the side of the case.'}`);
    const res = done(s, 0, 0, { across });
    if (f.crownStyle === 'cabochon') res.notes.push('A cabochon crown carries a stone on its end. With a mark there, the stone gives way to a flat polished metal end that takes the engraving.');
    if (x.crown?.at === 0 && ['bullhead', 'hooded'].includes(x.crown?.top?.style)) res.notes.push('With the crown at 12 the strap end passes over it, so the mark is seen from above, between the lugs.');
    return res;
  }
  if (place === 'buckle') {
    const B = buckleField(d);
    if (B.why) return no(B.why);
    const s = fit(B.cap, B.room, Math.min(B.high * 0.8, B.room));
    if (!s.legible) return no(`${tooSmall(s, cap(B.name))}${B.type === 'pin' && B.shape !== 'square' ? ' A square buckle has a flat bar with more room, and a folding clasp has a whole cover.' : ''}`);
    const res = done(s, B.u, 0, { buckle: B, where: `on ${B.name}` });
    if (B.round) res.notes.push('The bar of this buckle is round, so the letters are small and follow its curve. A square buckle gives them a flat face.');
    return res;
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
    // the heavy outer rim of the rotor is the one unbroken band of metal on it: the mark follows its curve
    const band = f.windowR * 0.19, rm = f.windowR * 0.865, s = fit(Math.min(1.6, band * 0.62), rad(100) * rm, band * 0.72);
    return s.legible ? done(s, 0, rm, { arc: { r: rm, top: false }, where: 'on the weight of the rotor, seen through the glass back' }) : no(tooSmall(s, `The weight of the rotor (${round1(band)} mm wide)`));
  }
  return no('That place is not known.');
}

/**
 * The face of the buckle or clasp that can carry a mark, as the model builds it (render3d.js, buckle and clasp):
 * { type, band, shape, W, cap (tallest letter, mm), room (mm across), high (the height of the face), u (mm across from the middle), v (mm along, for the model), name } or { why }.
 */
export function buckleField(d) {
  const type = claspOf(d), band = METAL_BANDS.includes(d.strap), W = buckleWidthOf(d), shape = d.buckleShape, base = { type, band, shape, W };
  if (type === 'pin') {
    // the far bar of the frame, beside the tongue that rests on its middle
    const w = W / 2 + 1.7, clear = 0.9;
    if (shape === 'square') { const room = w + 0.35 - 0.6 - clear; return { ...base, cap: 1.3, high: 1.9, room, u: clear + room / 2, v: 7.45, name: 'the flat bar of the buckle, beside the tongue' }; }
    const room = Math.max(0, (shape === 'tang' ? w * 0.25 : w * 0.6) - clear);
    return { ...base, cap: 0.9, high: 1.5, room, u: clear + room / 2, v: 7.5, round: true, name: `the ${shape === 'tang' ? 'narrow tip' : 'rounded bar'} of the buckle, beside the tongue` };
  }
  if (type === 'butterfly') {
    if (!band) return { ...base, why: 'A butterfly clasp on a strap closes underneath it and shows no metal on the outside, so it has no face for a mark. A folding clasp has a cover that carries one.', fix: { clasp: 'folding' }, fixLabel: 'Folding clasp' };
    return { ...base, cap: 1.6, high: 4.2, room: W * 0.4 - 0.8, u: 0, v: 0, name: 'the small bridge of the clasp' };
  }
  if (band) return { ...base, cap: 2.2, high: 8, room: (W + 1.5) * 0.75, u: 0, v: { micro: -1.05, dive: -2.3 }[type] ?? 3.4, name: 'the cover of the clasp' };
  return { ...base, cap: 1.2, high: 2, room: (W + 2.6) * 0.7, u: 0, v: -0.45, name: 'the cover of the clasp' };
}

/** How noticeable a placement is, from 0 to 1: how often it is in view, how large it comes out, how it stands against its surface. */
function visibility(d, p) {
  if (!p.ok) return 0;
  const size = p.kind === 'text' ? p.letter / 2.4 : Math.max(p.w, p.h) / 5.5;
  const polished = d.caseFinish === 'polished';
  const contrast = p.place === 'buckle' ? 0.6 : p.place === 'free' ? (p.technique === 'glass' ? 0.9 : 1) : p.place.startsWith('dial') ? (p.technique === 'engraved' ? 0.75 : 1) : p.place === 'plaque' ? 1 : p.place === 'bridge' ? (d.bridgeFinish === 'polished' ? 0.55 : 0.75) : p.place === 'ring' ? 0.9 : polished ? 0.7 : 0.85;
  return Math.round(EXPOSURE[p.place] * Math.min(1, size) ** 0.5 * contrast * 1000) / 1000;
}

function placeAll(d, x, f) {
  const taken = { places: new Set(), boxes: [], backBoxes: [] }, out = [];
  readMarks(d.marks).forEach((m, index) => {
    let p;
    if (m.place === 'auto') p = ranked(d, x, f, m, taken)[0] ?? { ...tryPlace(d, x, f, m, 'back', taken), auto: true };
    else p = tryPlace(d, x, f, m, m.place, taken);
    p = { ...p, index, wanted: m.place, auto: m.place === 'auto', score: visibility(d, p), mark: m };
    if (p.ok) { taken.places.add(p.place); const own = { x: p.x, y: p.y, hw: (p.bw ?? p.plate?.w ?? p.w) / 2, hh: (p.bh ?? p.plate?.h ?? p.h) / 2, name: 'another of your marks' }; if (p.view === 'front' && p.place !== 'ring' && p.place !== 'bezel') taken.boxes.push(own); if (p.place === 'backFree') taken.backBoxes.push(own); }
    out.push(p);
  });
  return out;
}
/** Every place that can carry mark `m` on this watch, most noticeable first. */
function ranked(d, x, f, m, taken = { places: new Set(), boxes: [], backBoxes: [] }, sizes = [m.size]) {
  const list = [], plain = fullMark(m).backing === 'none';
  for (const place of PLACES) for (const size of sizes) {
    // no plate unless one was asked for; "anywhere on the front" is tried at its usual spot where no solid dial can carry the mark
    if (place === 'backFree' || (place === 'free' && !f.skel) || (place === 'plaque' && plain && m.place !== 'plaque')) continue;
    const { x: _x, y: _y, mm: _mm, ...bare } = m;
    const p = tryPlace(d, x, f, { ...bare, size }, place, taken);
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
  const boxOf = (p) => ({ x: p.x, y: p.y, hw: (p.bw ?? p.plate?.w ?? p.w) / 2, hh: (p.bh ?? p.plate?.h ?? p.h) / 2 });
  const taken = { places: new Set(others.filter((p) => p.ok).map((p) => p.place)), boxes: others.filter((p) => p.ok && p.view === 'front' && !['ring', 'bezel'].includes(p.place)).map(boxOf), backBoxes: others.filter((p) => p.ok && p.place === 'backFree').map(boxOf) };
  const order = Object.keys(SIZE_MM), sizes = bigger ? order.slice(order.indexOf(m.size)) : [m.size];
  return ranked(design, x, f, m, taken, sizes).map((p) => { const { x: _x, y: _y, mm: _mm, ...bare } = m; return { ...p, mark: { ...bare, place: p.place, size: p.size, technique: p.technique } }; });
}
/** Why a place cannot carry mark `index` on this watch, or '' when it can. */
export function placeProblem(design, x, index, place) {
  const m = readMarks(design.marks)[index] ?? { kind: 'text', text: 'A', symbol: 'star', font: 'serif', technique: 'engraved', size: 'small', color: 'auto' };
  if (place === 'auto') return '';
  const p = tryPlace(design, x, frame(design, x), m, place, { places: new Set(), boxes: [], backBoxes: [] });
  return p.ok ? '' : p.why;
}

/** Split a line in two at the space nearest its middle (by width); null when it has no space to break at. */
function halve(text, font) {
  const words = text.split(' ');
  if (words.length < 2) { const cs = [...text]; return cs.length < 8 ? null : [cs.slice(0, Math.ceil(cs.length / 2)).join(''), cs.slice(Math.ceil(cs.length / 2)).join('')]; } // one long unbroken word continues on the next line: no letter is dropped
  const whole = textWidth(text, font);
  let best = null;
  for (let i = 1; i < words.length; i++) { const head = words.slice(0, i).join(' '), off = Math.abs(textWidth(head, font) - whole / 2); if (!best || off < best.off) best = { off, parts: [head, words.slice(i).join(' ')] }; }
  return best.parts;
}
/** How many leading characters of `text` fit in `room` mm at the smallest letters an engraver can cut. */
function lead(text, font, room) {
  let n = 0, w = 0;
  for (const ch of text) { w += textWidth(ch, font, MIN_LETTER.engraved); if (w > room) break; n += 1; }
  return n;
}
/**
 * The client's words on the back, fitted: every run is given a field (a stretch of arc, or the width of the plate at its height)
 * and the letters are made as large as the field allows. A run too long for its field at the smallest legible letter
 * continues on the next line; only when that is not enough do the words not fit, and the reason is said.
 * `set` is what is drawn: one entry per run, { text, y, h, arc, width, room } in mm, width <= room always.
 */
function backOf(d, f, withMark = false) {
  const font = d.engravingFont, MIN = MIN_LETTER.engraved, adv = ADVANCE[font];
  const lines = [d.engraving, d.engraving2, d.engraving3].filter(Boolean).map((t) => lettered(t, font));
  const base = { on: lines.length > 0, lines, font, plateR: round1(f.plateR), windowR: round1(f.windowR), rr: f.rr, set: [], wrapped: false };
  const k = (t) => textWidth(t, font, 1);
  const item = (text, y, h, arc, room) => ({ text, y, h, arc, width: k(text) * h, room: room * 0.97 }); // a hair of air at each end: slanted letters lean past their own width
  if (f.display) {
    // only the metal ring around the glass can be cut. One line runs over the top, on at most 260 degrees of the ring.
    // Two or three lines are separate runs, each in its own stretch of the ring with clear metal between them
    // (over the top and under the glass; with a mark at the foot of the ring, side by side over the top).
    const ringW = f.ringBack, rm = f.windowR + 0.5 + ringW / 2, S = rad(260);
    const text = lines.join(' \u00b7 '), hMax = clamp(ringW - 0.7, 0, 1.6);
    const step = (h) => (h >= MIN ? Math.floor(h * 20 + 1e-9) / 20 : h);
    // letters stand on the inner side of a run over the top (their feet on radius rm - h/2), and on the outer side of a run under the glass
    const fitTop = (t, span) => Math.min(hMax, (0.97 * span * rm) / (k(t) + (0.97 * span) / 2)), fitFoot = (t, span) => (k(t) > (0.97 * span) / 2 ? Math.min(hMax, (0.97 * span * rm) / (k(t) - (0.97 * span) / 2)) : hMax);
    const length = S * rm;
    if (lines.length > 1 && hMax >= MIN) {
      const n = lines.length, spots = withMark ? (n === 2 ? [[-70, 120], [70, 120]] : [[-88, 80], [0, 80], [88, 80]]) : n === 2 ? [[0, 150], [180, 150]] : [[0, 100], [120, 100], [240, 100]];
      const foot = (deg) => Math.abs(((deg + 180) % 360) - 180) > 100;
      const h = step(Math.min(...lines.map((t, i) => (foot(spots[i][0]) ? fitFoot(t, rad(spots[i][1])) : fitTop(t, rad(spots[i][1]))))));
      if (h >= MIN - 1e-9) {
        const set = lines.map((t, i) => { const [deg, span] = spots[i], under = foot(deg); return { ...item(t, 0, h, { r: rm, top: !under }, rad(span) * (under ? rm + h / 2 : rm - h / 2)), turn: under ? deg - 180 : deg }; });
        return { ...base, where: 'ring', layout: 'arc', text, ringW: round1(ringW), rm, length: round1(length), h: Math.round(h * 100) / 100, fits: Math.floor(length / (MIN * adv)), ok: true, set, runs: n };
      }
    }
    const hFit = text ? fitTop(text, S) : hMax, h = step(hFit), room = S * (rm - h / 2);
    const ok = !base.on || (hMax >= MIN && h >= MIN - 1e-9);
    const fits = hMax < MIN ? 0 : !ok ? lead(lines[0], font, S * (rm - MIN / 2)) : Math.floor(length / (MIN * adv));
    return { ...base, where: 'ring', layout: 'arc', text, ringW: round1(ringW), rm, length: round1(length), h: Math.round(Math.max(h, 0) * 100) / 100, fits, ok, joined: base.on && ok && lines.length > 1, set: base.on && ok ? [item(text, 0, h, { r: rm, top: true }, room)] : [] };
  }
  const arc = d.engravingLayout === 'arc', rr = f.rr;
  const hMax = arc ? Math.min(rr * 0.15, 1.8) : Math.min(rr * 0.19, 2.2);
  const S = rad(150), r = rr * 0.57, Rf = rr * 0.74; // each arc keeps to 150 degrees, so the two never meet at 3 and 9; straight lines stay inside the small print of the rim
  const chord = (R, y, h) => 2 * Math.sqrt(Math.max(0, R * R - (Math.abs(y) + h / 2) ** 2)) - 0.3;
  /** Lay `runs` out at the largest letter that fits them all; { h, set } with h below MIN when they do not fit. */
  const lay = (runs) => {
    // letter heights are tried in steps of a twentieth of a millimetre, so the height that is said is the height that is drawn
    for (let h = Math.max(MIN, Math.floor(hMax * 20 + 1e-9) / 20); ; h = Math.max(Math.round((h - 0.05) * 100) / 100, MIN)) {
      let set;
      if (arc) {
        // first run over the top, second under, third straight across the middle (clear of the feet of the arcs)
        set = runs.map((t, i) => (i === 0 ? item(t, 0, h, { r, top: true }, S * (r - h / 2)) : i === 1 ? item(t, 0, h, { r, top: false }, S * (r + h / 2)) : item(t, withMark ? rr * 0.2 : 0, h, null, chord(r - h / 2 - 0.4, withMark ? rr * 0.2 : 0, h))));
      } else {
        const gap = h * 1.75, y0 = (withMark ? rr * 0.16 : 0) - ((runs.length - 1) * gap) / 2;
        set = runs.map((t, i) => item(t, y0 + i * gap, h, null, chord(Rf, y0 + i * gap, h)));
      }
      if (set.every((it) => it.width <= it.room)) return { h, set };
      if (h <= MIN) return { h: Math.min(...set.map((it) => (it.room / Math.max(it.width, 1e-6)) * h)), set };
    }
  };
  let runs = [...lines], got = lay(runs), wrapped = false, best = got;
  // too long at the smallest letter: the longest run that can be broken continues on the next line
  while (base.on && got.h < MIN && runs.length < (arc ? 3 : 7)) { // straight lines stack as far as the back is tall: a long dedication keeps every word
    const order = got.set.map((it, i) => [it.width / it.room, i]).sort((p, q) => q[0] - p[0]);
    const at = order.map(([, i]) => i).find((i) => halve(runs[i], font));
    if (at == null) break;
    runs = [...runs.slice(0, at), ...halve(runs[at], font), ...runs.slice(at + 1)];
    const next = lay(runs);
    if (arc && next.h <= got.h) break;
    if (next.h > best.h) best = next; // one more line can cost height before it gains it: every split is tried and the best kept
    got = next; wrapped = true;
  }
  got = best;
  const ok = !base.on || got.h >= MIN - 1e-9;
  // words too long to run round the edge are set in straight lines, which hold more: they are never shortened to keep the arc
  if (!ok && arc) { const flat = backOf({ ...d, engravingLayout: 'straight' }, f, withMark); if (flat.ok) return { ...flat, straightened: true }; }
  const width = arc ? S * r : chord(Rf, 0, MIN);
  const fits = !ok ? Math.max(1, Math.min(...got.set.filter((it) => it.width > it.room).map((it) => lead(it.text, font, it.room)))) : Math.floor(width / (MIN * adv));
  return { ...base, where: 'plate', layout: arc ? 'arc' : 'straight', text: lines.join(' \u00b7 '), length: round1(width), h: Math.round(got.h * 100) / 100, fits, ok, wrapped: wrapped && ok, set: base.on && ok ? got.set : [] };
}

/** Everything about the personalisation that follows from the watch: sizes, what fits, where each mark really goes. */
export function derivePersonal(d, x) {
  const f = frame(d, x);
  const marks = placeAll(d, x, f), back = backOf(d, f, marks.some((p) => p.ok && p.place === 'back'));
  // a mark on a solid back shares it with the words: alone it takes the middle, with them it stands above them (the drawing, the model and the sheet read this one place)
  for (const p of marks) if (p.ok && p.place === 'back' && !f.display) {
    p.y = 0;
    if (back.on && back.ok) {
      // the room the words leave: inside the lines that run round the edge, above the lines that run straight across
      const round = back.set.find((it) => it.arc), across = back.set.filter((it) => !it.arc);
      const R = round ? round.arc.r - round.h * 1.15 : f.rr * 0.76, floor = across.length ? Math.min(...across.map((it) => it.y - it.h * 0.85)) : null;
      const fitsAt = (k) => (floor == null ? Math.hypot(p.w, p.h) * k / 2 <= R : floor - p.h * k < 0 && Math.hypot((p.w * k) / 2, floor - p.h * k) <= R);
      let k = 1; while (k > 0.2 && !fitsAt(k)) k -= 0.02;
      const least = p.kind === 'text' ? p.minH / (p.letter || 1) : (p.kind === 'logo' ? 2.4 : 1.2) / Math.max(p.w, p.h);
      if (k <= 0.2 || k < least) { p.ok = false; p.crowded = true; p.why = `Your words fill this ${d.caseDiameter} mm back: what is left above them is too small for a mark that can still be read. A shorter text, one line fewer, or the mark on the dial or the side works.`; continue; }
      if (k < 1) { p.w *= k; p.h *= k; if (p.letter) p.letter = Math.round(p.letter * k * 100) / 100; p.notes = [...(p.notes ?? []), 'Made a little smaller than asked, so it shares the back with your words without touching them.']; }
      p.y = floor == null ? 0 : floor - p.h / 2;
    }
    p.where = Math.abs(p.y) < 0.3 ? 'on the back of the watch, in the middle' : `on the back of the watch, ${round1(Math.abs(p.y))} mm ${p.y < 0 ? 'above' : 'below'} the middle`;
  }
  return { back, marks, frame: f };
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
    add('error', 'back-length', `A line on the back of this ${d.caseDiameter} mm watch has ${back.length} mm of room: ${back.fits} characters fit at the smallest legible size (${MIN_LETTER.engraved} mm), and your longest line has ${Math.max(...back.lines.map(count))}. Nothing is cut off for you: every word stays on the sheet until you shorten the text or choose a larger watch.`); // no automatic fix: cutting a dedication at a character count loses words without a word to the client
  }
  if (back.on && back.ok && back.joined) add('info', 'back-joined', 'Your lines are too long to stand apart on the metal ring of the glass back, so they follow one another around it with a dot between them. Shorter lines stand apart, and a solid back stacks them.');
  if (back.on && back.ok && back.straightened) add('info', 'back-straightened', `Your words are too long to run round the edge of the back of this ${d.caseDiameter} mm watch, so they are set in straight lines across it: every letter is there, ${back.h} mm tall. Shorter words can follow the edge.`);
  if (back.on && back.ok && back.wrapped) add('info', 'back-wrapped', `Your words are long for the back of this ${d.caseDiameter} mm watch, so they continue on the next line: every letter is there, ${back.h} mm tall.`);
  if (back.on && d.caseMaterial === 'bronze' && d.caseback === 'solid') add('info', 'back-metal', 'The back of a bronze watch is steel or titanium, so your engraving is cut into that.');

  // a mark that cannot go where it was asked moves to the most noticeable place that works, and says why
  const bad = marks.find((p) => !p.ok);
  if (bad) {
    const list = readMarks(d.marks), best = choices(d, x, bad.index).filter((c) => !(bad.crowded && c.place === bad.place))[0]; // (crowded off the back by the words: any place but the back)
    const fix = best ? list.map((m, i) => (i === bad.index ? best.mark : m)) : list.filter((_, i) => i !== bad.index);
    add('error', 'mark-place', `${bad.why} ${best ? `Your mark moves ${best.where}.` : 'No place on this watch can carry it as it is: make it shorter, or choose a symbol.'}`, { marks: writeMarks(fix) }, best ? cap(best.where) : 'Remove the mark');
  }
  for (const p of marks) {
    if (!p.ok) continue;
    for (const note of p.notes) add('info', 'mark-placed', note);
    if (p.technique === 'applied' && p.place.startsWith('dial') && ['enamel', 'stone', 'mop'].includes(d.dialFinish)) add('warn', 'mark-applied-dial', `An applied mark stands on two fine feet that pass through the dial, and drilling ${OPTIONS.dialFinish[d.dialFinish].toLowerCase()} risks cracking it. Printed is the safe choice.`);
    if (p.place === 'bridge') add('info', 'mark-work', `A mark on a bridge is cut straight into it by hand, with no added plate, before the bridge is finished and plated. Letters up to ${p.maxLetter} mm fit there.`);
    else if (p.plate) add('info', 'mark-work', 'The plate is a small separate piece, fixed with two screws or feet.');
    else if (p.arms) add('info', 'mark-work', p.technique === 'cutout' ? 'A bridge in the shape of your mark is made specially for this watch: custom work, priced by the watchmaker. It is drawn here as it will sit.' : 'The cut-out letter is held over the movement by two fine arms fixed at the edge, so it needs no plate.');
    else if (p.technique === 'glass') add('info', 'mark-work', 'A mark under the glass floats over everything and casts no relief; the hands pass beneath it.');
    else if (p.technique === 'cutout') add('info', 'mark-work', 'The mark is cut through the dial, so the movement shows behind it.');
  }
  if (marks.some((p) => p.kind === 'logo')) add('info', 'mark-own', 'The logo must be your own mark. Your watchmaker receives the picture you uploaded and makes it in one colour.');
}
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// ---------- in words: for the chat, the specification, the watchmaker's sheet and the price ----------
/** "the letter W", "the word “Dana”", "a star", "your logo". */
export function markName(m) {
  if (m.kind === 'logo') return 'your logo';
  if (m.kind === 'symbol') return m.symbol === 'circle' && m.text ? `\u201c${m.text}\u201d in a circle` : `${/^[aeiou]/i.test(SYMBOLS[m.symbol].name) ? 'an' : 'a'} ${low(SYMBOLS[m.symbol].name)}`;
  return count(m.text) === 1 ? `the letter ${m.text}` : `\u201c${m.text}\u201d${m.font === 'ringed' ? ' in a circle' : ''}`;
}
/** One sentence for the client: where the mark is and how to see it. */
export function markSentence(p) {
  const size = p.kind === 'text' ? `in ${p.letter} mm letters` : `${round1(Math.max(p.w, p.h))} mm across`;
  return `${cap(markName(p.mark ?? p))} is ${p.made ?? p.technique} ${p.where}, ${size}${p.short ? ` (${p.short})` : ''}. Look at ${p.look}${p.view === 'front' ? '' : ' (the tabs above the watch)'}.`;
}

/** One or two sentences for the client about the words on the back, read from what the engine fitted: every run that is drawn, quoted in full, and its letter height. */
export function backSentence(back) {
  if (!back?.on) return '';
  if (!back.ok || !back.set.length) return `Your words do not fit the back at a size that can be read: ${back.fits} characters fit on a line.`;
  const q = (t) => `\u201c${t}\u201d`, runs = back.set.map((it) => q(it.text));
  const how = back.where === 'ring' ? (runs.length > 1 ? `around the metal ring of the glass back, in ${runs.length} separate runs: ${runs.join(', ')}` : `around the metal ring of the glass back: ${runs[0]}`)
    : back.layout === 'arc' ? `on the back: ${runs[0]} over the top${runs[1] ? `, ${runs[1]} under it` : ''}${runs[2] ? ` and ${runs[2]} across the middle` : ''}`
      : `on the back, ${runs.length === 1 ? `in one line: ${runs[0]}` : `in ${runs.length} lines: ${runs.join(', ')}`}`;
  return `Your words are engraved ${how}, every letter inside its field, ${back.h} mm tall.${back.wrapped ? ' They are long for this back, so they continue on the next line.' : ''} Look at the Back view (the tabs above the watch).`;
}

/**
 * How deep a mark is cut, or how far it stands proud, in the words of the watchmaker's sheet.
 * These are the usual workshop figures for each way of making, proposed for the watchmaker to confirm.
 */
export function markDepth(p) {
  const metal = ['bezel', 'flank', 'crown', 'buckle', 'back', 'backFree', 'rotor'].includes(p.place);
  if (p.arms) return p.technique === 'cutout' ? 'a bridge about 0.6 mm thick' : 'cut from sheet about 0.4 mm thick';
  if (p.relief === 'raised') return 'raised about 0.15 mm above the surface';
  if (p.relief === 'flush') return 'level with the surface, no relief';
  if (metal) return `cut about ${{ back: 0.2, backFree: 0.2, flank: 0.15, bezel: 0.15, buckle: 0.15, crown: 0.1, rotor: 0.1 }[p.place]} mm deep`;
  if (p.technique === 'printed' || p.technique === 'glass') return p.relief === 'sunk' ? 'in a recess about 0.05 mm deep' : 'about 0.02 mm of lacquer, no depth';
  if (p.technique === 'applied') return 'standing about 0.3 mm proud';
  if (p.technique === 'cutout') return 'cut right through (about 0.4 mm of dial)';
  if (p.technique === 'enamel') return 'cut about 0.2 mm deep and filled level with enamel';
  return `cut about ${p.place === 'ring' ? 0.05 : 0.1} mm deep`;
}
/** Where a mark is, exactly, for the places the front drawing does not dimension. */
function markSpot(p, fr) {
  if (p.place === 'flank') return ', centred on the flat of the left side (9 o\u2019clock), reading left to right with the dial up';
  if (p.place === 'crown') return `, centred on the flat end of the crown (${p.across} mm across), upright when the watch is worn`;
  if (p.place === 'bezel') return p.arc ? `, centred at 6 o\u2019clock, following the curve on a ${round1(p.arc.r)} mm radius` : ', centred at 6 o\u2019clock';
  if (p.place === 'ring') return `, centred at 12 o\u2019clock, following the curve on a ${round1(p.arc.r)} mm radius`;
  if (p.place === 'rotor') return `, on a ${round1(p.arc?.r ?? p.y)} mm radius, centred on the weight`;
  if (p.place === 'back') return fr.display ? `, centred at the foot of the ring (6 o\u2019clock), on a ${round1(p.arc?.r ?? p.y)} mm radius` : `, centred left to right, its middle ${Math.abs(p.y) < 0.05 ? 'on the centre of the back' : `${round1(Math.abs(p.y))} mm ${p.y < 0 ? 'above' : 'below'} the centre of the back`}`;
  if (p.place === 'buckle') return p.x ? `, its centre ${round1(Math.abs(p.x))} mm to one side of the tongue` : ', centred';
  return '';
}

/** What is personalised, as rows of [label, value]. Empty when nothing is. */
export function personalRows(d, x) {
  const { back, marks, frame: fr } = x.personal ?? derivePersonal(d, x), rows = [];
  if (back.on) {
    rows.push(['Back engraving, exact text', back.where === 'ring' && back.set.length < 2 ? `\u201c${back.text}\u201d` : back.lines.map((l, i) => `Line ${i + 1}: \u201c${l}\u201d`).join('  ')]);
    rows.push(['Back engraving, lettering', `${OPTIONS.engravingFont[back.font]}, letters about ${back.h} mm tall, ${back.where === 'ring' ? `around the ${back.ringW} mm metal ring of the glass back${back.set.length > 1 ? `, as ${back.set.length} separate runs` : ''}` : back.layout === 'arc' ? 'around the edge of the solid back (line 1 over the top, line 2 under, line 3 across the middle)' : 'in straight lines across the middle of the solid back'}; cut about 0.2 mm deep`]);
  }
  marks.forEach((p, i) => {
    if (!p.ok) return;
    const what = p.kind === 'text' ? `\u201c${p.text}\u201d, ${low(MARK_OPTIONS.font[p.font])} lettering, letters ${p.letter} mm tall (${round1(p.w)} mm wide)`
      : p.kind === 'logo' ? `the client\u2019s own logo (picture attached), in one colour, within ${round1(p.w)} \u00d7 ${round1(p.h)} mm`
        : `${SYMBOLS[p.symbol].name}${p.symbol === 'circle' && p.text ? ` with \u201c${p.text}\u201d` : ''}, ${round1(p.w)} mm across`;
    const side = (v, neg, posi) => `${round1(Math.abs(v))} mm ${v < 0 ? neg : posi}`;
    const from = (what) => (Math.hypot(p.x, p.y) < 0.05 ? `, its centre on the middle of ${what}` : Math.abs(p.x) < 0.05 ? `, its centre on the 12\u20136 line, ${side(p.y, 'above', 'below')} the middle of ${what}` : Math.abs(p.y) < 0.05 ? `, its centre on the 9\u20133 line, ${side(p.x, 'left of', 'right of')} the middle of ${what}` : `, its centre ${side(p.x, 'left', 'right')} and ${side(p.y, 'above', 'below')} the middle of ${what} (${round1(Math.hypot(p.x, p.y))} mm from it)`);
    const pos = p.free ? `${from(p.place === 'backFree' ? 'the back' : 'the dial')}${p.rot ? `, turned ${p.rot}\u00b0 clockwise` : ''}`
      : p.view === 'front' && p.place !== 'bezel' && p.place !== 'ring' ? from('the dial') : markSpot(p, fr);
    const plate = p.plate ? `; ${p.plate.shape === 'bridge' ? 'bridge area' : `${p.plate.shape} plate`} ${round1(p.plate.w)} \u00d7 ${round1(p.plate.h)} mm` : p.view === 'front' && !['bezel', 'ring'].includes(p.place) ? '; no plate' : '';
    const made = p.arms ? (p.technique === 'cutout' ? 'a bridge cut in the shape of the mark (custom work)' : 'a cut-out metal letter on two fine arms fixed at the edge') : p.technique === 'glass' ? 'printed on the underside of the glass' : p.technique === 'cutout' ? 'cut through the dial' : p.technique === 'enamel' ? 'engraved and enamel-filled' : p.technique;
    const colour = p.tint ? `, colour ${p.tint}` : p.color === 'auto' ? '' : `, ${low(MARK_OPTIONS.color[p.color])}`;
    const finish = `${p.outline ? ', outline only' : ''}${p.relief && p.relief !== 'auto' ? `, ${p.relief}` : ''}`;
    rows.push([`Mark ${i + 1}`, `${what}; ${made}${colour}${finish}, ${markDepth(p)}; ${p.where}${pos}${plate}`]);
  });
  return rows;
}

/** Rough extra cost in US dollars [low, high] for each personalisation, before the finish level is applied. */
export function personalCosts(d, x) {
  const { back, marks } = x.personal ?? derivePersonal(d, x), out = [];
  if (back.on) out.push(['Engraved text', [30 + 15 * (back.lines.length - 1), 150 + 40 * (back.lines.length - 1)], back.where === 'ring' ? 'around the glass back' : 'on the back']);
  for (const p of marks) {
    if (!p.ok) continue;
    const base = { printed: [60, 250], engraved: [50, 260], applied: [200, 700], cutout: [250, 900], enamel: [180, 650], glass: [80, 300] }[p.technique];
    const extra = (p.kind === 'logo' ? 60 : 0) + (p.plate && p.plate.shape !== 'bridge' ? 80 : 0) + (p.arms ? (p.technique === 'cutout' ? 300 : 120) : 0) + (p.place === 'bridge' || p.place === 'rotor' ? 60 : 0) + (p.place.startsWith('dial') && p.technique === 'engraved' ? 70 : 0);
    out.push([`Mark: ${markName(p.mark)}`, [base[0] + extra, base[1] + extra * 3], `${p.made ?? p.technique} ${p.where}`.replace(/, /, ' ')]);
  }
  return out;
}

// ---------- honesty: never "Done" for what the drawing does not show ----------
export const NOT_DRAWN = 'Noted for your watchmaker, not drawn';
/**
 * The guard run on every reply. `changed` is the list of design keys a reply really changed.
 * When the only thing that changed is the watchmaker's notes, any "Done" wording is replaced by the honest sentence.
 */
export function honestReply(message, changed) {
  const text = String(message ?? '');
  if (!changed.length || changed.some((k) => k !== 'customWork')) return text;
  const rest = text.replace(/^\s*(done|all done|sure|of course|certainly|absolutely)\b[^.!?:]*[.!?:]\s*/i, '').replace(/\b(done|it is done|that is done)\b[.:!]?\s*/gi, '');
  // said once: when the reply already carries the honest sentence, it is the reply
  if (rest.includes(NOT_DRAWN)) return rest.slice(rest.lastIndexOf(NOT_DRAWN)).split(/\n\n/)[0].trim();
  return `${NOT_DRAWN}. ${rest}`.trim();
}

// ---------- the chat and the "Describe your mark" box: what a sentence asks for ----------
const SYMBOL_WORDS = [[/\u2721|\u{1f52f}/u, 'starofdavid'], [/[\u2764\u2665\u2661\u{1f493}-\u{1f49f}\u{1f9e1}\u{1f90d}\u{1f90e}\u{1f5a4}]/u, 'heart'], [/[\u2605\u2606\u2b50\u{1f31f}\u2729-\u272f]/u, 'star'], [/\u2693/, 'anchor'], [/\u221e|\u267e/, 'infinity'], [/\u262a|\u{1f319}/u, 'crescent'], [/[\u271d\u271e\u271f\u2020]/, 'cross'], [/\u{1f451}/u, 'crown'], [/\u{1faac}/u, 'hamsa'],
  [/\bstar of david|magen david\b/, 'starofdavid'], [/\bstar\b/, 'star'], [/\bheart\b/, 'heart'], [/\banchor\b/, 'anchor'], [/\bcrown (symbol|shape|sign|mark|emblem)|\ba (small |little |tiny |big |large )?crown\b(?! (at|on the|end|to|position|guard))/, 'crown'], [/\bcross\b/, 'cross'], [/\bcrescent|half[- ]moon\b/, 'crescent'], [/\bhamsa|hand of (fatima|miriam)\b/, 'hamsa'], [/\binfinity\b/, 'infinity']];
const PLACE_WORDS = [
  [/\bcase ?back|on the back|back of the (watch|case)|\bthe back\b/, 'back'], [/\brotor\b/, 'rotor'], [/\bbezel\b/, 'bezel'],
  [/\b(on|onto|to|into) (the |my |its )?(buckle|clasp)\b|\b(buckle|clasp) (engraving|mark|logo|initials?)\b/, 'buckle'], [/\b(end|tip|top|face) of the crown|crown (end|tip|cap)|\b(on|onto|to) the crown\b/, 'crown'], [/\b(side|flank|edge) of the (case|watch)|on the (side|flank)|case (side|flank)\b/, 'flank'],
  [/\bbridges?\b(?! (shaped|in the shape|of its own))/, 'bridge'], [/\bchapter ring\b/, 'ring'],
  [/\b(under|below|beneath) (the )?12\b/, 'dial12'], [/\b(above|over) (the )?(6|six)\b/, 'dial6'], [/\b(centre|center|middle) (line|of the dial)|centred line|centered line\b/, 'dialCentre'],
];
const quoted = (brief) => brief.match(/["\u201c\u201d]([^"\u201c\u201d]{1,600})["\u201c\u201d]/)?.[1] ?? brief.match(/(?:^|[\s(])'([^']{1,600})'(?=$|[\s).,!?;:])/)?.[1] ?? brief.match(/\u2018([^\u2019]{1,600})\u2019/)?.[1] ?? null; // an apostrophe inside a word ("David's") is not a quotation mark
const PLATE_SIZE = /\b(small|little|tiny|big|large|bold)\s+(metal\s+)?(plate|plaque|shield|oval|badge)\b/g;
const SIZE_WORDS = [[/\b(small|little|tiny|discreet|subtle)\b/, 'small'], [/\b(bold|big|large|huge)\b/, 'bold'], [/\bmedium\b/, 'medium']];
const FONT_WORDS = [[/\btypewriter|monospace|mono\b/, 'mono'], [/\bbold italic\b/, 'bolditalic'], [/\bhair[- ]?line|fine[- ]line|thin (letters|capitals|lettering)|light capitals\b/, 'hairline'], [/\bheavy|black capitals|extra[- ]bold|chunky\b/, 'heavy'], [/\b(wide|spaced)[- ](out )?(roman|capitals|letters)|roman capitals\b/, 'roman'], [/\bstencil/, 'stencil'], [/\bcondensed|narrow letters?|tall and (thin|narrow)\b/, 'condensed'], [/\bstacked|one above the other|on top of each other\b/, 'stacked'], [/\bscript|cursive|handwrit|italic\b/, 'script'], [/\bblock|capitals|sans\b/, 'block'], [/\bserif\b/, 'serif']];
const TECH_WORDS = [[/\b(on|under|beneath|inside|behind) the (glass|crystal|sapphire)\b|\bfloat(ing|s)?\b/, 'glass'], [/\bcut[- ]?through|pierced|see[- ]?through|bridge (shaped|in the shape)|as a bridge|bridge of its own\b/, 'cutout'], [/\benamel/, 'enamel'], [/\bengrav|carv|incis|etch/, 'engraved'], [/\bapplied|appliqu|cut[- ]?out|in relief\b/, 'applied'], [/\bprint|paint/, 'printed']];
const COLOUR_WORDS = [[/\bblued?[- ]steel|\bblued\b|\bblue\b/, { color: 'blue' }], [/\brose([- ]gold)?\b|\bpink gold\b/, { color: 'rose' }], [/\bgold(en)?\b|\bgilt\b/, { color: 'gilt' }], [/\b(polished )?steel\b|\bsilver\b|\brhodium\b/, { color: 'silver' }],
  [/\bblack\b/, { color: 'black' }], [/\bwhite\b/, { color: 'white' }], [/\bcontrast/, { color: 'contrast' }], [/\bred\b/, { tint: '#b3202a' }], [/\bgreen\b/, { tint: '#1f6b45' }], [/\borange\b/, { tint: '#d9731a' }], [/\byellow\b/, { tint: '#e0b81f' }], [/\bpurple|violet\b/, { tint: '#5b3a8e' }], [/\bgr[ae]y\b/, { tint: '#7d8088' }], [/\bbrown\b/, { tint: '#6b4a2f' }]];
/** What the drawing cannot show on a mark: said honestly, and kept for the watchmaker. */
const BEYOND = [[/\b(glow\w*|lume\w*|luminous)\b/, 'a mark that glows in the dark'], [/\b(diamonds?|gems?|stones?|pav[e\u00e9])\b/, 'stones set in the mark'], [/\b(gradient|two[- ]tone|rainbow|multi[- ]?colou?red?)\b/, 'a mark in more than one colour'], [/\b(photo\w*|portrait)\b/, 'a photograph as the mark'], [/\b(hand[- ]?painted|miniature painting)\b/, 'a hand-painted mark']];
const first = (list, words, fallback = null) => list.find(([re]) => re.test(words))?.[1] ?? fallback;

/** The look and place a sentence asks for, as the keys of a mark. `p` is the mark's present placement, when it has one. */
function markAttrs(words, f, p = null) {
  const out = {}, a = f.a, b = f.b;
  if (/\b(no|without|remove|lose|drop|not (?:on|with|over|upon)|(?:do not|don[\u2019']t) (?:want|need|like)|get rid of|take (?:off|away))( a| the| any| that| its| this)? (?:small |little |metal )?(plates?|plaques?|backing|background|cartouche)\b|\b(plates?|plaques?)[- ]?(less|free)\b|\bbare\b|\bjust the (letter|symbol|logo)\b|\b(letter|symbol|logo) (itself|alone)\b|\bcut[- ]?out (metal )?(letter|symbol|logo)\b/.test(words)) out.backing = 'none';
  else if (/\boval\b/.test(words)) out.backing = 'oval';
  else if (/\bshield\b/.test(words)) out.backing = 'shield';
  else if (/\bround (plate|plaque|disc)\b|\bon a disc\b/.test(words)) out.backing = 'round';
  else if (/\b(on|with|add|put|want|like|have|make|give it|in|and) (a |the |its own |it on a )?(small |little |rounded |metal |steel |gold |brass |silver )*(plate|plaque|cartouche)\b|\brounded (plate|plaque)\b/.test(words)) out.backing = 'rounded';
  const tech = first(TECH_WORDS, words);
  if (tech) out.technique = tech;
  if (/\braised\b|\bin relief\b|\bproud\b|\bstands? (up|out)\b/.test(words)) { out.relief = 'raised'; if (!tech) out.technique = 'applied'; }
  else if (/\b(sunk|sunken|recessed|inset|sunk in)\b/.test(words)) out.relief = 'sunk';
  else if (/\bflush\b/.test(words)) out.relief = 'flush';
  if (/\boutlin|hollow\b/.test(words)) out.outline = true; else if (/\b(solid|filled)\b/.test(words)) out.outline = false;
  const font = first(FONT_WORDS, words);
  if (font) out.font = font;
  if (/\b(letters? |initials? |monogram )in a (circle|ring)\b|\bcircled\b/.test(words)) out.font = 'ringed';
  const hex = words.match(/#[0-9a-f]{6}\b/);
  const colour = hex ? { tint: hex[0] } : first(COLOUR_WORDS, words.replace(/\b(blue|black|white|green|red|gold|silver|rose)\s+(dial|strap|case|hands?|bezel|watch|bridges?)\b/g, ''));
  if (colour) Object.assign(out, colour.tint ? { tint: colour.tint, color: 'auto' } : { color: colour.color, tint: '' });
  const deg = words.match(/(-?\d{1,3}) ?(degrees?|deg\b|\u00b0)/);
  if (/\bfollow(s|ing)? the (curve|edge|dial|rim|circle)|\bcurved\b|\balong the (curve|edge|rim)\b/.test(words)) out.turn = 'curve';
  else if (deg) { out.turn = 'free'; out.angle = clamp(Number(deg[1]) * (/\b(anti|counter)[- ]?clockwise|to the left\b/.test(words) ? -1 : 1), -180, 180); }
  else if (/\b(tilted|slanted|at an angle|diagonal(ly)?|askew)\b/.test(words)) { out.turn = 'free'; out.angle = -20; }
  else if (/\b(straight|level|upright|horizontal|not tilted)\b/.test(words)) { out.turn = 'flat'; out.angle = 0; }
  const mm = words.match(/(\d+(?:\.\d+)?) ?(mm|millimet(re|er)s?)\b/);
  if (mm) out.mm = clamp(Number(mm[1]), 0.6, 12);
  else if (/\b(very|really|extra|super) (big|large|bold)|\bhuge\b|\bas (big|large) as\b/.test(words)) out.mm = round1(Math.min(a, b) * 0.34);
  else { const size = first(SIZE_WORDS, words.replace(PLATE_SIZE, ' ')); if (size) { out.size = size; out.mm = 0; } } // "a small plate" is about the plate
  // where: a named spot on the front, or a nudge from where it is
  const step = /\b(a (little |tiny )?bit|slightly|a touch|a hair)\b/.test(words) ? 0.8 : /\b(a lot|much|far|way)\b/.test(words) ? 3 : 1.5;
  const nudge = /\b(move|shift|nudge|slide|push|bring|a bit|slightly|more|further|higher|lower)\b/.test(words) && p?.ok && ['front', 'back'].includes(p.view);
  const dir = [/\b(to the |more )?left\b/.test(words) ? -1 : /\b(to the |more )?right\b/.test(words) ? 1 : 0, /\b(higher|up|upwards?|raise it)\b/.test(words) ? -1 : /\b(lower|down|downwards?)\b/.test(words) ? 1 : 0];
  if (/\b(in|at|to) the (very |dead )?(middle|centre|center)\b|\bcent(re|er)ed\b/.test(words) && !/\b(centre|center|middle) line\b/.test(words)) out.at = [0, 0.01];
  else if (nudge && (dir[0] || dir[1])) out.at = [p.x + dir[0] * step, p.y + dir[1] * step];
  else if (/\b(at|on|to|near) the top\b|\bupper (half|part)\b/.test(words)) out.at = [0, -0.46 * b];
  else if (/\b(at|on|to|near) the bottom\b|\blower (half|part)\b/.test(words)) out.at = [0, 0.46 * b];
  else if (/\b(on|to|at) the left\b|\b(at|near|towards?) 9\b/.test(words)) out.at = [-0.44 * a, 0];
  else if (/\b(on|to|at) the right\b|\b(at|near|towards?) 3\b/.test(words)) out.at = [0.44 * a, 0];
  return out;
}
/** A mark with what a sentence asked for. Where a wish needs it, the mark leaves its named place for a free one, at the spot it has now. */
function withAttrs(mark, attrs, p, f) {
  const { at, ...keys } = attrs, next = { ...mark, ...keys }, skel = f.skel;
  const here = p?.ok && p.view === 'front' && !['ring', 'bezel'].includes(p.place) ? [p.x, p.y] : null;
  const loose = (xy) => { next.place = next.place === 'backFree' || (p?.view === 'back' && mark.place !== 'auto' && !at) ? 'backFree' : 'free'; if (xy) [next.x, next.y] = xy.map((v) => Math.round(v * 100) / 100); };
  if (at) { if (p?.view === 'back' && ['back', 'backFree'].includes(mark.place)) { next.place = 'backFree'; [next.x, next.y] = at.map((v) => Math.round(v * 100) / 100); } else loose(at); }
  if (keys.backing === 'none' && mark.place === 'plaque') loose(here);
  if (keys.backing && keys.backing !== 'none' && !['free', 'plaque', 'dial12', 'dial6', 'dialCentre'].includes(next.place)) { if (['auto', 'bridge'].includes(next.place)) loose(here); }
  if ((keys.technique === 'glass' || keys.technique === 'cutout' || (keys.technique === 'applied' && skel)) && !['free', 'dial12', 'dial6', 'dialCentre'].includes(next.place) && ['auto', 'bridge', 'plaque', 'ring'].includes(next.place)) loose(here);
  if (skel && ['dial12', 'dial6', 'dialCentre'].includes(next.place)) loose({ dial12: [0, -0.46 * f.b], dial6: [0, 0.46 * f.b], dialCentre: [0, 0.2 * f.b] }[next.place]);
  if (next.place === 'free' && fullMark(next).backing === 'none' && skel && !['applied', 'glass', 'cutout'].includes(next.technique)) next.technique = 'applied';
  if (next.place === 'free' && fullMark(next).backing !== 'none' && !ON_PLATE.includes(next.technique)) next.technique = 'engraved';
  for (const [k, v] of Object.entries(MARK_DEFAULTS)) if (next[k] === v) delete next[k];
  return next;
}
/** One or two other ways to have the same mark, as words the reader understands. */
/** One or two next steps to offer after a mark is placed, as short phrases the reader understands. f: { skel }. */
export function alternates(p, f) {
  if (!p?.ok) return [];
  if (p.view !== 'front' || ['ring', 'bezel'].includes(p.place)) return ['Make it more noticeable', 'Make it bigger'];
  if (p.plate && p.plate.shape !== 'bridge') return ['No plate', 'Oval plate instead'];
  if (p.technique === 'glass') return [f.skel ? 'As a cut-out metal letter instead' : 'Applied metal instead', 'Make it bigger'];
  if (p.arms) return ['On the glass instead', 'Make it bigger'];
  if (p.place === 'bridge') return ['Make it more noticeable', 'As a cut-out metal letter instead'];
  return [p.technique === 'applied' ? 'Printed instead' : 'Applied metal instead', 'Make it bigger'];
}

// ---------- notes that describe a mark the drawing can show ----------
const noteParts = (text) => String(text ?? '').split(/\s*;\s*|(?<=[.!?])\s+(?=[A-Z\u201c"])/).map((t) => t.trim()).filter(Boolean);
const NOTE_MARK = /\b(engrav\w*|print\w*|appli\w*|inlaid|stamp\w*|etch\w*|carv\w*|monogram|initials?|hand[- ]cut)\b/i;
const NOTE_OTHER = /\b(tourbillon|calendar|repeater|moon ?phase|strap|buckle|clasp|lume|movement|rotor weight|dial colou?r|bridge colou?r|hands?|numerals?|scene|portrait|pattern|artwork|map|skyline|coat of arms)\b/i;
/**
 * One sentence of the watchmaker's notes read as a mark, or null when it is not confidently one.
 * Returns { mark, rest } where `rest` is whatever the sentence said besides the mark (kept as a note).
 */
export function noteToMark(sentence) {
  const raw = String(sentence ?? '').trim(), words = raw.toLowerCase();
  if (!raw || raw.length > 260 || !NOTE_MARK.test(raw)) return null;
  const clauses = raw.replace(/[.!]+$/, '').split(/\s*,\s*/), used = new Set();
  let text = null, symbol = null, place = null;
  clauses.forEach((c, i) => {
    const lc = c.toLowerCase();
    const t = quoted(c) ?? c.match(/\b(?:[Ll]etters?|[Ii]nitials?|[Mm]onogram|[Ww]ord|[Nn]ame)\s+(?:of\s+)?([A-Z][\w.&\u2019-]{0,19})\b/)?.[1]
      // bare initials: "engrave a small W on the bridge", "a small W engraved on a bridge"
      ?? c.match(/\b(?:[Ee]ngraved?|[Cc]ut|[Cc]arved?|[Ee]tch(?:ed)?|[Pp]ut|[Aa]dd)\s+(?:(?:an?|the|my)\s+)?(?:(?:small|little|tiny|large|big|bold|discreet|fine)\s+)?([A-Z][A-Z.&]{0,4})(?=\s+(?:on|onto|at|in|into|under|above|below|across|around)\b|$)/)?.[1]
      ?? c.match(/^(?:(?:[Aa]n?|[Tt]he|[Mm]y)\s+)?(?:(?:small|little|tiny|large|big|bold|discreet|fine)\s+)?([A-Z][A-Z.&]{0,4})\s+(?:engraved|cut|carved|etched|applied|printed)\b/)?.[1];
    if (t && !text && !symbol) { text = t; used.add(i); }
    const sym = !text && !symbol ? first(SYMBOL_WORDS, lc) : null;
    if (sym && NOTE_MARK.test(c)) { symbol = sym; used.add(i); }
    const pl = first(PLACE_WORDS, lc) ?? (/\bon the dial\b/.test(lc) ? 'dial12' : null);
    if (pl && !place && !/\b(framed|flanked|surrounded|bordered|scrollwork|pattern)\b/.test(lc)) { place = pl; used.add(i); }
    if (first(FONT_WORDS, lc) || first(SIZE_WORDS, lc) || /\b(style|size|hand[- ]cut)\b/.test(lc)) { if (!NOTE_OTHER.test(c.replace(/hand[- ]cut/i, '')) && !/\b(framed|flanked|surrounded|bordered)\b/.test(lc)) used.add(i); }
  });
  if ((!text && !symbol) || !place) return null;
  if (text && (count(text) > TEXT_LIMITS.mark || !cleanText(text, TEXT_LIMITS.mark))) return null;
  const mine = clauses.filter((_, i) => used.has(i)).join(', ').toLowerCase();
  if (NOTE_OTHER.test(mine.replace(/\bbridges?\b|hand[- ]cut/g, ''))) return null;
  const tech = /\bprint/.test(mine) ? 'printed' : /\bappli/.test(mine) ? 'applied' : 'engraved';
  const mark = { kind: text ? 'text' : 'symbol', text: text ? cleanText(text, TEXT_LIMITS.mark) : '', symbol: symbol ?? 'star', place, font: first(FONT_WORDS, mine) ?? 'serif', technique: tech, size: first(SIZE_WORDS, mine) ?? 'small', color: 'auto' };
  const rest = clauses.filter((_, i) => !used.has(i)).join(', ');
  return { mark, rest: rest ? `${rest[0].toUpperCase()}${rest.slice(1)}` : '' };
}
const sameMark = (m, n) => m.kind === n.kind && (m.kind === 'text' ? m.text.toLowerCase() === n.text.toLowerCase() : m.kind === 'logo' || m.symbol === n.symbol);
/** The notes without any sentence that only describes a mark the watch now carries. */
export function withoutMarkNotes(customWork, marks) {
  const parts = noteParts(customWork);
  const kept = parts.flatMap((part) => { const got = noteToMark(part); return got && marks.some((m) => sameMark(m, got.mark)) ? (got.rest ? [got.rest] : []) : [part]; });
  return kept.length === parts.length && kept.every((k, i) => k === parts[i]) ? String(customWork ?? '') : kept.join('; ');
}
/** The notes as a list: each with the mark it could be drawn as on this watch, when it can. */
export function notesOf(design, x) {
  const f = frame(design, x), marks = readMarks(design.marks);
  return noteParts(design.customWork).map((text) => {
    const got = marks.length < MARKS_MAX ? noteToMark(text) : null;
    const p = got ? tryPlace(design, x, f, got.mark, got.mark.place, { places: new Set(), boxes: [], backBoxes: [] }) : null;
    return { text, mark: p?.ok && !marks.some((m) => sameMark(m, got.mark)) ? got.mark : null, rest: got?.rest ?? '' };
  });
}
/**
 * A design made before marks could be drawn: every note that plainly describes a letter, a word, initials or a symbol
 * in a place the drawing can show becomes a real mark, and leaves the notes. Anything else is left exactly as it was.
 * Returns the keys to change ({} when there is nothing to do).
 */
export function upgradeNotes(design, x) {
  if (!design?.customWork) return {};
  const list = readMarks(design.marks), kept = [];
  let changed = false;
  for (const { text, mark, rest } of notesOf(design, x)) {
    const dup = noteToMark(text);
    if (dup && list.some((m) => sameMark(m, dup.mark))) { changed = true; if (dup.rest) kept.push(dup.rest); continue; }
    if (mark && list.length < MARKS_MAX) { list.push(mark); changed = true; if (rest) kept.push(rest); } else kept.push(text);
  }
  return changed ? { marks: writeMarks(list), customWork: kept.join('; ') } : {};
}

/**
 * Read one message for personalisation. Returns null when it asks for none; otherwise
 * { patch, focus, lead, alts, needsLogo } where `patch` is the design keys to set, `focus` the index of the mark to show,
 * `lead` an honest sentence about what was done, and `alts` one or two other ways, in words this reader understands.
 * `about`: the mark the "Describe your mark" box is open on (its number, or 'new'); the main chat gives none.
 */
export function readPersonal(brief, design, x, { about = null } = {}) {
  // what is being replaced is not a wish: "my initials instead of the logo" asks for initials, not for a logo
  const raw = String(brief ?? ''), words = raw.toLowerCase().replace(/\b(?:instead of|rather than|in place of|replacing|to replace) (?:the |a |my |our |any |its )?(?:logo|emblem|crest|brand(?: name)?|maker[’']?s name|name)\b/g, (m) => ' '.repeat(m.length)), box = about != null;
  const marks = readMarks(design?.marks), last = typeof about === 'number' && about < marks.length ? about : marks.length - 1;
  const f = x?.personal?.frame ?? frame(design, x);
  const place = first(PLACE_WORDS, words), size = first(SIZE_WORDS, words.replace(PLATE_SIZE, ' ')), font = first(FONT_WORDS, words), tech = first(TECH_WORDS, words);
  const placed = (d2, i) => (derivePersonalFor(d2, x).marks[i]);
  const beyond = BEYOND.filter(([re]) => re.test(words)).map(([, what]) => what);
  const done = (list, i, lead = '') => {
    let d2 = { ...design, marks: writeMarks(list) };
    const now = i >= 0 ? placed(d2, i) : null;
    if (now && !now.ok) {
      // it cannot go where asked at this size: a smaller size in the same place first, then the best place that works, and it says why
      const sizes = Object.keys(SIZE_MM), smaller = list[i].mm ? [] : sizes.slice(0, sizes.indexOf(list[i].size)).reverse();
      for (const size of smaller) {
        const d3 = { ...design, marks: writeMarks(list.map((m, j) => (j === i ? { ...m, size } : m))) };
        if (placed(d3, i)?.ok) return { patch: { marks: d3.marks }, focus: i, lead: `${lead} It is smaller there, because that is the room there is.`.trim(), design: d3, alts: alternates(placed(d3, i), f) };
      }
      // made another way in the same place (a lacquer dial cannot be cut, but it takes a printed or an applied mark), before any other place
      for (const technique of waysFor(list[i].place, fullMark(list[i]), design.dialFinish === 'skeleton').filter((t) => t !== list[i].technique && ['applied', 'printed', 'engraved'].includes(t))) {
        const d3 = { ...design, marks: writeMarks(list.map((m, j) => (j === i ? { ...m, technique } : m))) }, p3 = placed(d3, i);
        if (p3?.ok) { d2 = d3; lead = `${now.why.split(/(?<=\.)\s/)[0]} So it is ${p3.made ?? technique} instead.`; break; }
      }
      const fixed = placed(d2, i)?.ok;
      const best = fixed ? null : choices(d2, deriveFor ? deriveFor(d2) : x, i)[0];
      if (best) { d2 = { ...design, marks: writeMarks(list.map((m, j) => (j === i ? best.mark : m))) }; lead = `${now.why} So I put it in the nearest place that works.`; }
    }
    const patch = { marks: d2.marks };
    // a note that only said what is now drawn leaves the notes; what the drawing cannot show joins them, and is said
    let notes = withoutMarkNotes(design.customWork, readMarks(d2.marks));
    for (const what of beyond) if (!notes.toLowerCase().includes(what)) notes = [notes, `For the mark: ${what}`].filter(Boolean).join('; ');
    if (notes !== String(design.customWork ?? '')) patch.customWork = notes;
    if (beyond.length) lead = `${lead} ${NOT_DRAWN}: ${beyond.join(' and ')}.`.trim();
    return { patch, focus: i, lead, design: { ...d2, ...patch }, alts: i >= 0 ? alternates(placed(d2, i), f) : [] };
  };

  // "can I describe it?": yes, here
  if (/^\s*(can|may|could) i (just )?(describe|tell you|say|explain)\b[^.]{0,40}\??\s*$/.test(words)) return { patch: {}, focus: -1, answer: true, lead: 'Yes. Say it here in your own words: what it is, where it goes, how big, and what it is made of. For example: \u201ca big W in the middle, no plate, blued steel\u201d. It is drawn at once.' };
  // the words on the back: asked about, or laid out another way
  const backNow = x?.personal?.back ?? derivePersonalFor(design, x).back;
  if (backNow.on && /\b(cut[- ]?off|truncated|clipped|chopped|missing letters?|all (of it |the letters? )?(there|fit|fits)|does it (all )?fit|is it (all |complete)|whole (text|line|name))\b/.test(words)) {
    const n = backNow.set.reduce((sum, it) => sum + count(it.text.replace(/ /g, '')), 0);
    return { patch: {}, focus: 'back', answer: true, lead: backNow.ok ? `Nothing is cut off: all ${n} characters are drawn. ${backSentence(backNow)}` : backSentence(backNow) };
  }
  if (backNow.on && /\b(it|words?|text|engraving|inscription|dedication|names?|lines?)\b/.test(words) && !/\b(mark|letter|logo|monogram|symbol)\b/.test(words)) {
    const lay = /\b(on an? arc|arc(hed)?|around the (edge|rim|back)|curved?|in a (circle|curve))\b/.test(words) ? 'arc' : /\b(straight|in (straight )?lines?|across the middle|not curved)\b/.test(words) ? 'straight' : null;
    if (lay && !quoted(raw) && !design.marks) return lay === design.engravingLayout || design.caseback === 'display' ? { patch: {}, focus: 'back', answer: true, lead: design.caseback === 'display' ? 'With a glass back the words already run around the metal ring beside the glass.' : `The words on the back are already ${lay === 'arc' ? 'on an arc' : 'in straight lines'}.` } : { patch: { engravingLayout: lay }, focus: 'back', lead: '' };
  }
  const wantsLogo = /\b(my|our|own|the) (logo|emblem|crest|coat of arms|sign|signature mark)\b|\bupload\b[^.]{0,20}\b(logo|mark|sign)\b/.test(words) && !marks.some((m) => m.kind === 'logo');
  // remove
  const plateTalk = /\b(plates?|plaques?|backing|cartouche)\b/.test(words);
  if (!plateTalk && /\b(remove|delete|drop|no|without|take (off|away))\b[^.]{0,30}\b(mark|logo|monogram|initials?|letter|symbol|personali[sz]ation)\b/.test(words) && marks.length) {
    return { patch: { marks: writeMarks(marks.filter((_, i) => i !== last)) }, focus: -1, lead: `I removed ${markName(marks[last])}.` };
  }
  if (/\b(remove|delete|drop|no|without)\b[^.]{0,20}\b(back )?(engraving|inscription|dedication)\b/.test(words) && (design.engraving || design.engraving2)) {
    return { patch: { engraving: '', engraving2: '', engraving3: '' }, focus: -1, lead: 'I removed the words from the back.' };
  }

  // an existing mark: more noticeable, bigger, smaller, moved
  if (marks.length && !wantsLogo && /\b(more|better|easier)\b[^.]{0,30}\b(noticeable|visible|prominent|see|seen|find|stand out)|\bcan(not|'t| not) see\b|\bsomewhere (beautiful|better|nicer|more)|\b(better|nicer|beautiful|interesting) (place|spot|way)\b|\bstand out\b/.test(words)) {
    const now = placed(design, last), better = choices(design, x, last, { bigger: true }).filter((p) => p.score > (now?.score ?? 0) + 0.02);
    if (!better.length) return { patch: {}, focus: last, lead: `${cap(markName(marks[last]))} is already in the most noticeable place this watch has, at the largest size that fits.` };
    const pick = better[0];
    return done(marks.map((m, i) => (i === last ? pick.mark : m)), last, 'I moved it to the most noticeable place this watch can give it.');
  }
  // an existing mark, described again: no plate, on the glass, blued, raised, a little to the left, tilted ...
  let text = quoted(raw);
  if (!text) {
    const m = raw.match(/\b(?:initials?|monogram|letters?|word|name)\s+(?:of\s+)?([A-Z][\w.&'\u2019-]{0,19}(?:\s[A-Z][\w.&'\u2019-]{0,12}){0,2})/) ?? raw.match(/\b(?:engrave|inscribe|write|put|add|stamp|carve|etch|print|apply|place|want|like|have|with|get|see)\s+(?:to (?:have|get|see|add|put) )?(?:a |an |the |my |our )?(?:small |little |tiny |big |large |bold |medium |single |capital |letter |word |name |initials? )*([A-Z][A-Z0-9.&]{0,5})\b/);
    text = m?.[1] ?? null;
    if (!text && box) { const caps = [...raw.matchAll(/\b[A-Z][A-Z0-9.&]{0,5}\b/g)].map((t) => t[0]).filter((t, i, all) => !(i === 0 && all.length > 1 && /^(A|I)$/.test(t)) && !/^(A|I)$/.test(t) || all.length === 1); text = caps.find((t) => raw.indexOf(t) > 0 || caps.length === 1) ?? null; if (text && /^(A|I)$/.test(text) && raw.trim().split(/\s+/).length > 1 && raw.trim().startsWith(text)) text = null; }
  }
  // words for the back said without quotation marks: "engrave Yoav & Noam 2026 on the caseback", "my wedding date 12.06.2026 engraved around the back"
  if (!text && place === 'back') {
    const m = raw.match(/\b(?:engrave|inscribe|write|put|add|cut|carve|etch)\s+(?:the (?:words?|text|names?|line) )?(.{1,60}?)\s+(?:engraved\s+)?(?:on|onto|around|in|into|to|across)\s+(?:the\s+|my\s+)?(?:case ?back|back\b)/i);
    const said = m?.[1] && !/^(it|this|that|them|something|a (letter|word|name|date|symbol|mark)|an? \w+)$/i.test(m[1].trim()) && !(/^(?:my|our|his|her|their|the|both|some|your)\s/i.test(m[1].trim()) && UNSAID.test(m[1].trim())) && !first(SYMBOL_WORDS, m[1].toLowerCase()) ? m[1].trim() : null;
    text = said ?? raw.match(/\b\d{1,2}[./-]\d{1,2}[./-]\d{2,4}\b/)?.[0] ?? null;
  }
  // a date or a number said without quotation marks: "write 12.06.2026 on the clasp", "put 1948 on the dial"
  if (!text) text = raw.match(/\b(?:engrave|inscribe|write|put|add|stamp|carve|etch|print|apply|place)\s+(?:the\s+|my\s+|our\s+)?(?:(?:number|year|date|wedding date|numbers)\s+)?(\d[\d./-]{0,11}\d|\d)(?!\s*(?:mm|millimet|degrees?|deg\b|\u00b0|%|o.?clock))(?=\s|$)/i)?.[1] ?? null;
  // letters of another alphabet said without quotation marks: "engrave \u05d9\u05d5\u05d0\u05d1 on the side"
  if (!text) text = raw.match(/(?:^|\s)((?:[\p{L}\p{N}.&\u2019'-]*[^\u0000-\u024f\s\p{P}\p{S}][\p{L}\p{N}.&\u2019'-]*)(?:\s+[\p{L}\p{N}.&\u2019'-]*[^\u0000-\u024f\s\p{P}\p{S}][\p{L}\p{N}.&\u2019'-]*|\s+\d[\d./-]*)*)/u)?.[1] ?? null;
  if (text) text = cleanText(text, 600);
  const symbol = first(SYMBOL_WORDS, words);
  const again = marks.length && ((text && marks[last].kind === 'text' && marks[last].text.toLowerCase() === text.toLowerCase()) || (!text && symbol && marks[last].kind === 'symbol' && marks[last].symbol === symbol));
  // a description that names other letters or another symbol is another mark, unless it says to change this one
  const fresh = (text || symbol) && !again && (about === 'new' || !box || /\b(add|another|second|new|also)\b/.test(words) || !/\b(change|replace|swap|turn|make) (it|this|that|the (mark|letters?|symbol))\b|\binstead\b/.test(words));
  if (marks.length && about !== 'new' && !fresh && !wantsLogo) {
    const p = placed(design, last), attrs = markAttrs(words, f, p);
    if (place && /\b(move|put|place|shift|relocate|on|to)\b/.test(words) && !attrs.at) attrs.place = place;
    // "no plate" or "on the front" said of a mark that sits on a bridge or a plaque (both are plates): it leaves the plate and stands on its own
    if (!attrs.place && !attrs.at && ['bridge', 'plaque'].includes(marks[last].place) && /\b(no|without (a|any)) (plate|plaque|backing|bridge)\b|\bon the front\b/.test(words)) { attrs.place = 'free'; attrs.backing = 'none'; }
    const refers = box || again || plateTalk || /\b(it|mark|letters?|lettering|logo|monogram|initials?|symbol|instead|outlined?|stencil)\b/.test(words) || attrs.technique === 'glass';
    const relative = /\b(bigger|larger|bolder|smaller|more discreet|more subtle)\b/.test(words);
    const keys = Object.keys(attrs).filter((k) => !(relative && (k === 'size' || k === 'mm')));
    if (refers && keys.length && !(keys.length === 1 && keys[0] === 'place' && !/\b(move|put|place|shift|relocate) (it|the (mark|letter|logo|monogram|initials?|symbol|w))\b/.test(words) && !box)) {
      const next = withAttrs(marks[last], Object.fromEntries(keys.map((k) => [k, attrs[k]])), p, f);
      if (relative && p?.ok) next.mm = round1(clamp((p.letter || p.w / (p.scale || 1)) * (/smaller|discreet|subtle/.test(words) ? 0.77 : 1.3), 0.6, 12));
      if (JSON.stringify(next) === JSON.stringify(marks[last]) && !beyond.length) return { patch: {}, focus: last, lead: p?.ok ? `It is already so: ${low(markSentence({ ...p, mark: marks[last] })).replace(/ look at .*$/i, '')}` : `${cap(markName(marks[last]))} is already as you describe.`, alts: alternates(p, f) };
      return done(marks.map((m, i) => (i === last ? next : m)), last, '');
    }
    if (refers && beyond.length) return done(marks, last, '');
  }
  if (marks.length && !quoted(raw) && /\b(bigger|larger|bolder|smaller|more discreet|more subtle)\b/.test(words) && (box || /\b(it|mark|letter|logo|monogram|initials?|symbol|engraving|\bw\b)\b/.test(words))) {
    const up = !/smaller|discreet|subtle/.test(words), p = placed(design, last), m0 = marks[last];
    if (m0.mm || ['free', 'backFree'].includes(m0.place)) {
      const now = p?.ok ? p.letter || p.w / (p.scale || 1) : m0.mm || SIZE_MM[m0.size], next = { ...m0, mm: round1(clamp(now * (up ? 1.3 : 0.77), 0.6, 12)) };
      const got = placed({ ...design, marks: writeMarks(marks.map((m, i) => (i === last ? next : m))) }, last);
      if (got?.ok && Math.abs((got.letter || got.w) - (p.letter || p.w)) < 0.05) return { patch: {}, focus: last, lead: `${cap(markName(m0))} is already at the ${up ? 'largest size that fits there' : 'smallest size that can be read'}.` };
      return done(marks.map((m, i) => (i === last ? next : m)), last, '');
    }
    const order = Object.keys(SIZE_MM), at0 = order.indexOf(m0.size);
    const next = order[clamp(at0 + (up ? 1 : -1), 0, 2)];
    if (next === m0.size) return { patch: {}, focus: last, lead: `${cap(markName(m0))} is already at the ${up ? 'boldest' : 'smallest'} size.` };
    return done(marks.map((m, i) => (i === last ? { ...m, size: next } : m)), last, `I made it ${up ? 'bigger' : 'smaller'}.`);
  }
  if (marks.length && place && /\b(move|put|place|shift|relocate) (it|the (mark|letter|logo|monogram|initials?|symbol|w))\b/.test(words)) {
    return done(marks.map((m, i) => (i === last ? withAttrs({ ...m, place }, {}, null, f) : m)), last, '');
  }

  // a logo
  if (!design.markImage && /(תורידי?|תסירי?|הסר|הסירי|להסיר|להוריד|בלי|ללא)( את)? ?ה?לוגו/.test(String(brief ?? ''))) return { patch: {}, focus: -1, lead: 'There is no logo on your watch, so there is nothing to take off.' };
  if (wantsLogo || /\b(my|our|own|the) (logo|emblem|crest|coat of arms|signature mark)\b/.test(words)) {
    if (!design.markImage && (/\b(remove|delete|erase|drop|lose|take (?:off|away|out)|get rid of|without|no)\b[^.;]{0,16}\b(logo|emblem|crest)\b/.test(words) || /\btake (the|my) (logo|emblem|crest) (off|away|out)\b/.test(words))) return { patch: {}, focus: -1, lead: 'There is no logo on your watch, so there is nothing to take off.' };
    if (!design.markImage) return { patch: {}, focus: -1, needsLogo: true, wants: { kind: 'logo', place: place ?? 'auto', size: size ?? 'medium' }, lead: 'Yes. I need the picture of your logo first: press \u201cPersonalise\u201d under the watch, choose \u201cYour own logo\u201d and upload it (PNG, JPEG or SVG). It must be your own mark. As soon as it is uploaded it is drawn on the watch.' };
    return done([...marks, { kind: 'logo', text: '', symbol: 'star', place: place ?? 'auto', font: 'serif', technique: tech && tech !== 'glass' ? tech : 'printed', size: size ?? 'medium', color: 'auto' }].slice(-MARKS_MAX), Math.min(marks.length, MARKS_MAX - 1));
  }

  const frontTalk = /\b(front|face|dial|glass|plate|plaque|middle|centre|center)\b/.test(words);
  const asks = box || (Boolean(text || symbol) && (Boolean(place) || /\b(front|face|dial)\b/.test(words)) && /\b(put|add|place|write|print|apply|want|like|have|set|with)\b/.test(words)) || /\b(engrav|inscri|monogram|initials?|dedicat|personali[sz]e|emboss|stamp|carv|etch)\w*|\b(put|add|place|write|print|apply)\b[^.]{0,40}\b(letters?|word|name|text|date|symbol|sign|mark|star|heart|anchor|cross|crescent|hamsa|infinity)\b/.test(words) || (Boolean(text) && frontTalk && /\b(put|add|place|print|apply|want|like)\b/.test(words)) || (Boolean(quoted(raw)) && place === 'back' && /\b(write|put|add|place|print|cut|want|like)\b/.test(words)); // 'write "blue steel" on the back' is words for the back
  if (!asks) return null;
  // letters, a name or a date are asked for, and none was given: asked for once, plainly, and nothing is drawn or noted in their place
  // "engrave remove the date on the back": words that follow the verb at once are the text itself, not a request for a date
  const literal = /^(?:please\s+)?(?:engrave|write|inscribe)\s+(?!my\b|our\b|the\b|his\b|her\b|their\b|your\b|an?\b|some\b|both\b|initials|monogram|names?\b|date\b|dedication|message|inscription|engraving|text|words)\S+\s+\S+/i.test(words);
  if (!text && !symbol && !literal && UNSAID.test(words.replace(/[.!?]+$/, ''))) {
    const thing = /\binitials?|monogram\b/.test(words) ? 'initials' : /\bnames?\b/.test(words) ? 'names' : /\b(date|anniversary|birthday)\b/.test(words) ? 'date' : 'words';
    const eg = { initials: '\u201cYW\u201d', names: '\u201cYoav & Noam\u201d', date: '\u201c12.06.2026\u201d', words: '\u201cTo David, 2026\u201d' }[thing];
    const spot = place ? WHERE[place] : /\b(dial|front|face)\b/.test(words) ? 'on the dial' : thing === 'initials' ? 'on the dial' : 'on the back';
    const bare = markAttrs(words, f, null).backing === 'none' ? ', with no plate' : '';
    return { patch: {}, focus: -1, answer: true, lead: `Gladly. Which ${thing}? Write them here exactly as they should read, for example: put ${eg} ${spot}${bare}. They are drawn at once.` };
  }

  // words for the back: a dedication, a date, a sentence
  const long = text && (count(text) > TEXT_LIMITS.mark || (place === 'back' && (count(text) > 3 || /[ ,]/.test(text))));
  if (text && (long || (place === 'back' && !symbol && count(text) > 2) || (!place && /\b(dedicat|inscri)/.test(words)))) {
    // too long for a mark elsewhere: said, with the number that fits there, and it goes on the back where it all fits
    let moved = '';
    if (place && place !== 'back' && place !== 'rotor') {
      const probe = tryPlace(design, x, f, { kind: 'text', text: cut(text, 2), symbol: 'star', place, font: font ?? 'serif', technique: 'engraved', size: 'small', color: 'auto' }, place, { places: new Set(), boxes: [], backBoxes: [] });
      const holds = Math.max(0, Math.min(TEXT_LIMITS.mark, place === 'crown' ? 2 : probe.fits ?? TEXT_LIMITS.mark));
      moved = `${cap(WHERE[place].replace(/^on /, ''))} holds ${holds ? `up to ${holds} characters` : 'no lettering'} at a size that can be read, and yours has ${count(text)}. The back has room for all of it, so it is engraved there instead.`;
    }
    let lines = text.split(/\s*[/|]\s*/).slice(0, 3);
    // several quoted texts in one sentence are several lines: "Yoav & Noam 2026" ... and "Love Israel" on a second line
    const each = [...raw.matchAll(/["\u201c]([^"\u201c\u201d]{1,60})["\u201d]/g)].map((m) => cleanText(m[1], 60)).filter(Boolean);
    if (each.length > 1 && each[0] === text) lines = each.slice(0, 3);
    // "add ... under it", "a second line": the words already there stay, and these follow them
    const had = [design.engraving, design.engraving2, design.engraving3].filter(Boolean);
    if (had.length && had.length < 3 && /\b(add|also|too|as well|second line|third line|another line|under (it|that|them)|below (it|that|them)|next line)\b/.test(words)) lines = [...had, ...lines].slice(0, 3);
    // a line longer than a line may be is continued on the next, at a space; what three lines cannot hold is said, never cut
    const max = TEXT_LIMITS.engraving, all = [];
    for (let line of lines) { while (count(line) > max) { const head = cut(line, max), at = head.lastIndexOf(' '); const part = at > max * 0.4 ? head.slice(0, at) : head; all.push(part.trim()); line = line.slice(part.length).trim(); } if (line) all.push(line); }
    if (all.length > 3) return { patch: {}, focus: 'back', answer: true, lead: `That is ${count(text)} characters. The back takes three lines of up to ${max} characters each, and nothing is ever cut off, so nothing was engraved yet. Tell me a shorter version, or which part matters most.` };
    lines = all;
    return { patch: { engraving: lines[0] ?? '', engraving2: lines[1] ?? '', engraving3: lines[2] ?? '', ...(font && { engravingFont: Object.hasOwn(OPTIONS.engravingFont, font) ? font : 'block' }), ...(/around|arc|edge|circle/.test(words) && { engravingLayout: 'arc' }) }, focus: 'back', lead: moved, only: onlyMark(raw, text) };
  }
  if (!text && !symbol) return null;
  const skel = design.dialFinish === 'skeleton';
  const attrs = markAttrs(words, f, null);
  const engraveWord = tech === 'engraved', plain = attrs.backing === 'none' || ['glass', 'cutout', 'applied'].includes(attrs.technique) || Boolean(attrs.at);
  // on an openworked watch a mark "on the front" is the letter itself, with no plate, unless a bridge or a plate is asked for
  const spot = place ?? (attrs.backing && attrs.backing !== 'none' ? 'free' : skel && engraveWord && !plain ? 'bridge' : skel && (frontTalk || plain) ? 'free' : !skel && plain && attrs.technique !== 'applied' && (attrs.at || attrs.technique) ? 'free' : !skel && /\b(dial|front|face)\b/.test(words) ? 'dial12' : 'auto');
  const base = { kind: text && !(symbol && !quoted(raw) && count(text) > 6) ? 'text' : 'symbol', text: text ?? '', symbol: symbol ?? 'star', place: spot, font: font ?? 'serif', technique: tech ?? (spot.startsWith('dial') || spot === 'auto' || spot === 'free' ? 'printed' : 'engraved'), size: size ?? (spot === 'free' || spot.startsWith('dial') ? 'medium' : 'small'), color: 'auto' }; // on the front it is meant to be seen
  if (symbol && (!text || /\bin a circle\b/.test(words))) { base.kind = 'symbol'; if (/\bin a circle\b/.test(words) && text) { base.symbol = 'circle'; base.text = cut(text, 3); } else base.text = ''; }
  const { place: _p, ...look } = attrs;
  const mark = withAttrs(base, look, null, f);
  if (mark.font === 'ringed' && base.kind === 'symbol') mark.font = 'serif';
  return { ...done([...marks, mark].slice(-MARKS_MAX), Math.min(marks.length, MARKS_MAX - 1)), only: onlyMark(raw, text) };
}
/** Letters, a name or a date that are asked for without being given ("my initials", "our names", "the wedding date"). */
const UNSAID = /\b(my|our|his|her|their|the|both|some|your)\s+(own\s+|two\s+|full\s+|first\s+|family\s+)?(initials?|monogram|names?|wedding date|anniversary|birthday|birth date|date|dedication|message|inscription)\b(?!\s+(?:of\s+)?[A-Z\d\u0590-\u06ff"\u201c])|^(?:please\s+)?(?:add|put|engrave|write|i want|i would like|i\u2019d like|i'd like)\s+(?:an?\s+|some\s+)?(?:initials|monogram|name|date(?! window| display| wheel| complication| at \d)|dedication|message|inscription|engraving|text|words)\b(?!\s+(?:of\s+)?[A-Z\d\u0590-\u06ff"\u201c])/;
const MARK_TALK = new Set(`i we you please can could would like want wish need have get see to a an the my our your its this that it of on onto in into at with without for me us one letter letters initial initials monogram word words name names text symbol sign mark logo put add place write print engrave engraved engraving inscribe inscribed carve carved etch etched stamp stamped apply applied cut small little tiny big large bold medium huge discreet subtle very really capital single no plate plaque below under above over near top bottom left right middle centre center centred centered front face dial back caseback case side flank edge crown end tip bezel buckle clasp rotor bridge ring chapter watch glass crystal star heart anchor cross crescent hamsa infinity david moon half blue blued steel gold golden gilt rose pink silver black white red green purple orange yellow contrast colour color raised sunk flush relief outline outlined hollow solid filled stencil condensed narrow stacked script cursive italic block capitals serif sans typewriter heavy fine line roman wide straight curved tilted slanted mm there here around arc lines second third another new date wedding dedication metal printed painted enamel floating through pierced just only is be as it's metal in`.split(/\s+/));
/** Whether a sentence asks for a mark or words and for nothing else: every word of it belongs to the mark, its place or its look. */
function onlyMark(raw, text) {
  let rest = String(raw).replace(/["\u201c][^"\u201c\u201d]*["\u201d]|\u2018[^\u2019]*\u2019|(?:^|\s)'[^']*'(?=$|[\s).,!?;:])/g, ' ');
  if (text) rest = rest.split(text).join(' ');
  if (/\b(and|then|also|but|plus|make|change|turn|switch|swap|replace|remove|set|give)\b/i.test(rest)) return false;
  return (rest.toLowerCase().match(/[a-z\u00c0-\u024f][a-z\u00c0-\u024f'\u2019-]*/g) ?? []).every((w) => MARK_TALK.has(w));
}
let deriveFor = null;
/** engine.js hands over its own derive so this file never imports the engine (no import cycle). */
export function useEngine(derive) { deriveFor = derive; }
const derivePersonalFor = (d, x) => (deriveFor ? deriveFor(d).personal : derivePersonal(d, x));
