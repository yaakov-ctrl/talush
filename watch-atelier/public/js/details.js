// Free design: everything a watchmaker can make that the fixed catalogue did not list.
//  1. FREE COLOUR on every coloured part: a field per part holding an exact '#rrggbb' ('' follows the catalogue).
//  2. DETAILS: an open list of placed decorative elements (inlays, stone runs, figures, stripes, colour sectors,
//     free text, and a last-resort labelled "custom" element), each on a host part, each measured and DRAWN.
//  3. TEXTS: every standard line printed on the dial or cut in the back, removable or replaceable one by one.
//  4. DIAL ART (detail kind 'art', host 'dial'): ANY artwork as a design layer of the whole dial, under the markers
//     and the hands: a scene, a pattern, a map, a portrait, a texture, the client's own picture. THE DATA SHAPE
//     (agreed here for the 2D drawing in detailLayers() below and for the 3D dial texture):
//       { kind: 'art', host: 'dial',
//         fit: 'full' | 'upper' | 'lower' | 'custom',   // the whole dial, its upper or lower half, or a free box
//         x, y, size, angle,                            // fit 'custom' only: centre in mm from the dial centre, height in mm, turn in degrees
//         art: 'M…Z',                                   // VECTOR: path data in a square from -1 to 1 (y down), even-odd fill, sanitised by cleanPath
//         image: 'data:image/png|jpeg|webp;base64,…',   // RASTER: re-encoded through a canvas before it is stored, at most ART_IMAGE_MAX characters
//         luma: 0..1,                                   // RASTER: mean lightness measured when it was re-encoded (for the legibility check)
//         subject: 'short name',                        // what it shows, in the client's words
//         technique: 'print' | 'lacquer' | 'enamel' | 'engraving' | 'marquetry',  // how a dial maker makes it (ART_TECHNIQUES)
//         tone: '' | '#rrggbb',                         // the ink of a vector artwork ('' = tone on tone, worked out from the dial colour)
//         opacity: 0.15..1,                             // how strongly it shows over the dial ground
//         outline: true | false }                       // legibility: markers and hands get a thin contrasting outline over busy art
//     Exactly one of `art` and `image` is set. It lies under the markers (layer dialUnder), clipped to the dial opening.
// Kept, like `marks`, as JSON text so every design value stays a plain value. Only physics refuses anything here:
// minimum sizes, wall thickness under a seat, what a material lets a setter do, legibility. No renderer imports.
import { CASE_MATERIALS, BEZELS, OPTIONS, CALIBERS, dateHour } from './catalog.js';
import { hexOf, isHex, nameOf, colourLabel, rainbow, gradient, lumaOf, mixHex, toHsl } from './colours.js';
import { FIGURES, FIGURE_IDS, TECHNIQUES, TREATMENTS, cleanPath, figureSvg, ART_MAX } from './figures.js';
import { CUTS, SETTING_IDS, opticsOf, settingFor, stoneAt, stonesSaid, gemSvg, gemDef, seedOf } from './gems.js'; // gems: real cuts, optics, settings and how a set stone is drawn

const r1 = (n) => Math.round(n * 10) / 10;
const f = (n) => { const r = Math.round(n * 100) / 100; return Object.is(r, -0) ? 0 : r; };
const rad = (deg) => (deg * Math.PI) / 180;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const num = (v, a, b, fallback = 0) => { const n = Number(v); return Number.isFinite(n) ? clamp(n, a, b) : fallback; };
const pick = (v, list, fallback) => (list.includes(v) ? v : fallback);
const UNSAFE = /[<>{}\\\u0000-\u001f\u007f]/g;
const clean = (v, max) => String(v ?? '').replace(/[\r\n\t]+/g, ' ').replace(UNSAFE, '').replace(/ {2,}/g, ' ').trim().slice(0, max);
const low = (t) => `${String(t).charAt(0).toLowerCase()}${String(t).slice(1)}`;
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// ---------- 1. free colour ----------
/** Every part that can take any colour: the field, what the part is called, how the colour is put on, and the catalogue field it overrides. */
export const TINTS = {
  handTint: { part: 'hands', how: 'lacquered', over: 'handColor' },
  handTipTint: { part: 'hand tips', how: 'lacquered tips' },
  handLumeTint: { part: 'lume in the hands', how: 'pigmented luminous fill' },
  secondsTint: { part: 'seconds hand', how: 'lacquered' },
  markerTint: { part: 'hour markers', how: 'lacquered or printed', over: 'markerColor' },
  lumeTint: { part: 'lume on the markers', how: 'pigmented luminous paint' },
  bezelTint: { part: 'bezel', how: 'coloured ceramic, lacquer or anodised ring', over: 'bezelColor' },
  chapterTint: { part: 'chapter ring', how: 'lacquered', over: 'chapterColor' },
  caseTint: { part: 'case', how: 'coating' },
  crownTint: { part: 'crown', how: 'coated or lacquered' },
  pusherTint: { part: 'pushers', how: 'coated or lacquered' },
  bridgeTint: { part: 'bridges', how: 'galvanic or PVD colour', over: 'bridgeColor' },
  rotorTint: { part: 'rotor', how: 'galvanic or PVD colour' },
  stitchTint: { part: 'stitching', how: 'thread colour' },
  liningTint: { part: 'strap lining', how: 'lining leather colour' },
  buckleTint: { part: 'buckle', how: 'coated' },
};
export const TINT_FIELDS = Object.keys(TINTS);
/** How a coloured case coating is made, and what each can honestly do. */
export const CASE_TINT_KINDS = {
  cerakote: 'Ceramic coating (Cerakote)', pvd: 'Coloured PVD', lacquer: 'Lacquer', anodised: 'Anodised',
};
/** Colours a vacuum (PVD) coating can really make: black, greys, golds, bronze-browns, blues, and little else. */
const pvdCan = (hex) => { const [h, s, l] = toHsl(hex); return s < 0.16 ? l < 0.75 : (h >= 20 && h <= 55 && l > 0.2) || (h >= 200 && h <= 250 && l < 0.6) || (h >= 15 && h < 40 && l < 0.45); };

// ---------- 3. standard texts ----------
/** The lines a watch carries as standard: where each is, and what it says on this watch. */
export const TEXT_IDS = ['dialMovement', 'dialWater', 'backMetal', 'backWater', 'backCalibre'];
export const TEXT_LABEL = { dialMovement: 'the movement word on the dial', dialWater: 'the water-resistance figure on the dial', backMetal: 'the metal on the back', backWater: 'the water resistance on the back', backCalibre: 'the movement name on the back' };
export const TEXT_MAX = 24;
export function readTexts(value) {
  if (!value) return {};
  let o = value;
  if (typeof value === 'string') { try { o = JSON.parse(value); } catch { return {}; } }
  if (!o || typeof o !== 'object' || Array.isArray(o)) return {};
  const out = {};
  for (const id of TEXT_IDS) if (typeof o[id] === 'string') out[id] = clean(o[id], TEXT_MAX);
  return out;
}
export const writeTexts = (map) => { const o = readTexts(map); return Object.keys(o).length ? JSON.stringify(o) : ''; };
/** What each standard line says on this watch before any edit; '' when the watch does not carry that line at all. */
export function standardTexts(d, c = CALIBERS[d.caliber]) {
  const skel = d.dialFinish === 'skeleton', pave = d.gemSetting === 'pave' && d.gem !== 'none';
  const word = { automatic: 'AUTOMATIC', manual: 'HAND WOUND', quartz: 'QUARTZ' }[c.type] ?? '';
  const onDial = !skel && !pave && word && d.quality !== 'standard';
  return {
    dialMovement: onDial ? word : '', dialWater: onDial && d.waterResistance >= 100 ? `${d.waterResistance} m` : '',
    backMetal: CASE_MATERIALS[d.caseMaterial].name.toUpperCase(), backWater: `WATER RESISTANT ${d.waterResistance} M`, backCalibre: d.caseback === 'display' ? '' : c.name.toUpperCase(),
  };
}
/** Every standard line as it will be made: [{ id, standard, text, edited, removed }]; lines the watch does not carry are left out. */
export function textsOf(d, c) {
  const std = standardTexts(d, c), own = readTexts(d.texts);
  return TEXT_IDS.filter((id) => std[id]).map((id) => ({ id, standard: std[id], text: Object.hasOwn(own, id) ? own[id] : std[id], edited: Object.hasOwn(own, id) && own[id] !== '', removed: own[id] === '' }));
}
export const textOf = (d, id, c) => textsOf(d, c).find((t) => t.id === id) ?? { id, standard: '', text: '', edited: false, removed: false };

// ---------- 2. details ----------
export const DETAILS_MAX = 24;
export const DETAIL_KINDS = { inlay: 'Inlay', stones: 'Stone run', figure: 'Figure', stripe: 'Stripe', sector: 'Colour block', text: 'Text', art: 'Dial artwork', custom: 'Custom element' };
/** How a dial maker makes a full-dial artwork: the name, and the finest line it holds in mm. */
export const ART_TECHNIQUES = { print: { name: 'Pad print', minLine: 0.08 }, lacquer: { name: 'Lacquer', minLine: 0.15 }, enamel: { name: 'Enamel miniature painting', minLine: 0.12 }, engraving: { name: 'Engraving or guilloché', minLine: 0.1, depth: 0.08 }, relief: { name: 'Relief engraving (bas-relief)', minLine: 0.2, depth: 0.25 }, laser: { name: 'Laser etching', minLine: 0.05, depth: 0.03 }, marquetry: { name: 'Marquetry', minLine: 0.6 } };
export const ART_FITS = { full: 'The whole dial', between: 'Inside the hour markers', medallion: 'A medallion at the centre', upper: 'The upper half', lower: 'The lower half', left: 'The left half', right: 'The right half', custom: 'A free place' };
/** How a line artwork drawn for the dial is laid on it: '' keeps the picture's own colours. */
export const ART_INKS = { dark: 'Dark line on the dial', light: 'Light line on the dial', relief: 'Relief in the dial’s own metal' };
/** What an artwork can be told to stay off. */
export const ART_CLEAR = { centre: 'the centre hole', markers: 'the hour markers ring', subdials: 'the small dials', date: 'the date window' };
export const ART_IMAGE_MAX = 160000; // characters of a data URL: about 120 kB of picture
const ART_IMAGE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
/** An artwork the server drew and keeps: a same-origin address and nothing else (never another host, never a path with dots). */
export const ART_STORED = /^api\/artwork\/[a-f0-9]{32}$/;
export const artStored = (v) => typeof v === 'string' && ART_STORED.test(v);
export const HOSTS = { flank: 'case side', bezel: 'bezel', lugs: 'lugs', dial: 'dial', markers: 'hour markers', crown: 'crown', strap: 'strap', back: 'back', rotor: 'rotor', buckle: 'buckle', movement: 'movement' };
const KIND_HOSTS = {
  inlay: ['flank', 'bezel', 'lugs', 'dial', 'markers', 'crown', 'strap'], stones: ['bezel', 'markers', 'dial', 'flank', 'lugs', 'crown', 'strap'],
  figure: ['dial', 'markers', 'bezel', 'back', 'rotor'], stripe: ['strap', 'dial'], sector: ['dial', 'bezel'], text: ['dial'], art: ['dial'], custom: Object.keys(HOSTS),
};
export const hostsFor = (kind) => [...(KIND_HOSTS[kind] ?? [])];
export const INLAY_SHAPES = { teeth: 'Teeth', triangle: 'Triangles', dot: 'Dots', bar: 'Bars', scallop: 'Scallops', stud: 'Studs', square: 'Squares', diamond: 'Lozenges' };
export const STONE_CUTS = Object.fromEntries(Object.entries(CUTS).map(([k, v]) => [k, v.name])); // gems.js: round brilliant, baguette, princess, emerald cut, oval, pear, marquise, cabochon
export const PATTERNS = { solid: 'All one colour', alternate: 'Alternating two colours', gradient: 'Graded from one colour to the other', rainbow: 'Rainbow', nth: 'Every nth in the second colour', sequence: 'A repeating sequence' };
export const WHERE = { all: 'All twelve hours', quarters: '12, 3, 6 and 9', twelve: 'At 12 only', others: 'Every hour but 12, 3, 6 and 9' };
export { TECHNIQUES, TREATMENTS, FIGURES, FIGURE_IDS };

/** Stones and stone-like materials by name: default colour, Mohs hardness, rough price per 1.3 mm stone set [low, high] in US dollars. Any other name is taken as written. */
export const STONES = [
  [/lab[- ]?(grown |created )?diamonds?|laboratory diamonds?/, { name: 'laboratory diamond', colour: '#eef8ff', mohs: 10, price: [6, 16] }],
  [/diamonds?|brilliants?/, { name: 'natural diamond', colour: '#f4fbff', mohs: 10, price: [15, 40] }],
  [/moissanite/, { name: 'moissanite', colour: '#f1f8fb', mohs: 9.25, price: [3, 9] }],
  [/sapphires?/, { name: 'sapphire', colour: '#2f5fd0', mohs: 9, price: [8, 28] }], [/rub(y|ies)/, { name: 'ruby', colour: '#c0243f', mohs: 9, price: [10, 32] }],
  [/emeralds?/, { name: 'emerald', colour: '#1f9d63', mohs: 7.5, price: [14, 45], soft: true }], [/spinels?/, { name: 'spinel', colour: '#d8364f', mohs: 8, price: [5, 18] }],
  [/tsavorites?/, { name: 'tsavorite garnet', colour: '#1fa857', mohs: 7, price: [10, 30] }], [/garnets?/, { name: 'garnet', colour: '#8f1d2a', mohs: 7, price: [2, 8] }],
  [/amethysts?/, { name: 'amethyst', colour: '#8a4fc8', mohs: 7, price: [1.5, 6] }], [/topaz/, { name: 'topaz', colour: '#5fb4e8', mohs: 8, price: [1.5, 6] }], [/aquamarines?/, { name: 'aquamarine', colour: '#9fdcec', mohs: 7.5, price: [3, 10] }],
  [/citrines?/, { name: 'citrine', colour: '#f0b02e', mohs: 7, price: [1.5, 6] }], [/peridots?/, { name: 'peridot', colour: '#9fc83a', mohs: 6.5, price: [2, 7] }], [/tanzanites?/, { name: 'tanzanite', colour: '#4a4fc0', mohs: 6.5, price: [6, 20], soft: true }],
  [/onyx/, { name: 'onyx', colour: '#0c0c0f', mohs: 7, price: [1, 5], opaque: true }], [/turquoise/, { name: 'turquoise', colour: '#2fc4b8', mohs: 5.5, price: [2, 8], opaque: true, soft: true, porous: true }],
  [/pearls?/, { name: 'pearl', colour: '#f1ece2', mohs: 3, price: [3, 12], opaque: true, soft: true, porous: true }], [/opals?/, { name: 'opal', colour: '#cfe8ee', mohs: 6, price: [6, 22], opaque: true, soft: true, porous: true }],
  [/malachite/, { name: 'malachite', colour: '#0f6b4a', mohs: 4, price: [2, 7], opaque: true, soft: true, porous: true }], [/lapis( lazuli)?/, { name: 'lapis lazuli', colour: '#1d3a86', mohs: 5.5, price: [2, 7], opaque: true, soft: true, porous: true }],
  [/coral/, { name: 'coral', colour: '#f0705a', mohs: 3.5, price: [3, 10], opaque: true, soft: true, porous: true }], [/amber/, { name: 'amber', colour: '#d9982e', mohs: 2.5, price: [2, 8], soft: true }], [/jade/, { name: 'jade', colour: '#1fa87a', mohs: 6.5, price: [3, 12], opaque: true }],
  [/mother[- ]of[- ]pearl|\bmop\b/, { name: 'mother-of-pearl', colour: '#e9eef0', mohs: 3.5, price: [2, 8], opaque: true, soft: true }],
  [/zircon(ia)?s?|\bcz\b/, { name: 'cubic zirconia', colour: '#f2f8fb', mohs: 8.3, price: [0.5, 2.5] }],
  [/glass crystals?|crystals?|rhinestones?|swarovski|strass|glass stones?/, { name: 'glass crystal', colour: '#eef6fb', mohs: 6.5, price: [0.4, 2] }],
  [/stones?|gems?|jewels?/, { name: 'laboratory diamond', colour: '#eef8ff', mohs: 10, price: [6, 16] }],
];
export function stoneOf(material) {
  const m = String(material ?? '').toLowerCase();
  const hit = STONES.find(([re]) => new RegExp(`\\b(?:${re.source})`).test(m));
  return hit ? hit[1] : { name: m || 'stone', colour: '#eef6fb', mohs: 7, price: [3, 15], free: true };
}
/** Inlay materials by name: how each is made and what it costs per inlay [low, high]. Any other name is taken as written. */
export const INLAYS = [
  [/enamel/, { name: 'enamel', price: [8, 30], gloss: 0.5 }], [/ceramic/, { name: 'ceramic', price: [6, 22], gloss: 0.4 }], [/mother[- ]of[- ]pearl|\bmop\b|pearl/, { name: 'mother-of-pearl', price: [6, 24], gloss: 0.6, pearl: true, soft: true }],
  [/gold|steel|silver|platinum|titanium|bronze|brass|copper|metal/, { name: 'metal', price: [5, 40], gloss: 0.7, metal: true }], [/lume|luminous|glow/, { name: 'luminous ceramic', price: [6, 20], gloss: 0.2 }],
  [/lacquer|paint|resin/, { name: 'lacquer', price: [3, 12], gloss: 0.5 }], [/wood/, { name: 'wood', price: [5, 18], gloss: 0.1, soft: true }], [/carbon/, { name: 'forged carbon', price: [6, 20], gloss: 0.2 }], [/rubber/, { name: 'rubber', price: [2, 8], gloss: 0.05, soft: true }],
  [/onyx|turquoise|lapis|malachite|jade|coral|opal|stone|marble|bone|ivory/, { name: 'hardstone', price: [8, 30], gloss: 0.4 }],
];
export function inlayOf(material) {
  const m = String(material ?? '').toLowerCase();
  const hit = INLAYS.find(([re]) => re.test(m));
  return hit ? { ...hit[1], said: m } : { name: m || 'enamel', price: [6, 25], gloss: 0.4, free: true, said: m };
}

const DEF = { kind: 'inlay', host: 'flank', shape: 'teeth', cut: 'round', material: '', colour: '', colour2: '', colours: [], pattern: 'solid', nth: 3, count: 0, size: 0, figure: 'crown', art: '', artLine: '', subject: '', treatment: 'relief', technique: 'applied', where: 'all', x: 0, y: 0, angle: 0, from: 0, to: 180, r0: 0, r1: 1, text: '' };
/** One detail, coerced: only the fields its kind reads are kept, every value inside what can be stored. */
export function cleanDetail(m, houses = null) {
  if (!m || typeof m !== 'object' || Array.isArray(m)) return null;
  const kind = pick(m.kind, Object.keys(DETAIL_KINDS), null);
  if (!kind) return null;
  const host = pick(m.host, KIND_HOSTS[kind], KIND_HOSTS[kind][0]);
  const out = { kind, host };
  const text = (v, max) => { const t = clean(v, max); return houses && houses.test(t) ? '' : t; };
  const colour = () => { out.colour = hexOf(m.colour); };
  if (kind === 'inlay') {
    out.shape = pick(m.shape, Object.keys(INLAY_SHAPES), 'teeth'); out.material = text(m.material, 30) || 'enamel'; colour(); out.colour ||= '#f6f5f0';
  } else if (kind === 'stones') {
    out.cut = pick(m.cut, Object.keys(STONE_CUTS), 'round'); out.material = text(m.material, 30) || 'laboratory diamond'; colour(); out.colour ||= stoneOf(out.material).colour;
    if (host === 'markers') out.where = pick(m.where, Object.keys(WHERE), 'all');
    // gems.js: how it is held, the stones of a mixed set in their order, larger stones at the quarters, the layout it belongs to, mined or grown
    if (SETTING_IDS.includes(m.setting)) out.setting = m.setting;
    const mixed = (Array.isArray(m.stones) ? m.stones : []).map((v) => text(v, 30).toLowerCase()).filter(Boolean).slice(0, 12);
    if (mixed.length) out.stones = mixed;
    if (m.graded === true) out.graded = true;
    if (typeof m.layout === 'string' && /^[a-z]{2,12}$/.test(m.layout)) out.layout = m.layout;
    if (m.origin === 'natural' || m.origin === 'lab') out.origin = m.origin;
  } else if (kind === 'figure') {
    out.figure = m.figure === 'custom' ? 'custom' : pick(m.figure, FIGURE_IDS, 'crown');
    if (out.figure === 'custom') { out.art = cleanPath(m.art, 1); out.artLine = cleanPath(m.artLine, 1); if ((out.art + out.artLine).length > ART_MAX || !(out.art + out.artLine)) return null; }
    out.subject = text(m.subject, 40); out.treatment = pick(m.treatment, Object.keys(TREATMENTS), 'relief'); out.technique = pick(m.technique, Object.keys(TECHNIQUES), host === 'back' || host === 'rotor' || host === 'bezel' ? 'engraved' : 'applied'); colour();
    if (host === 'markers') out.where = pick(m.where, Object.keys(WHERE), 'all');
    if (host === 'dial' || host === 'back') { out.x = f(num(m.x, -30, 30)); out.y = f(num(m.y, -30, 30)); out.angle = f(num(m.angle, -180, 180)); }
  } else if (kind === 'stripe') {
    colour(); out.colour ||= '#f6f5f0'; out.angle = host === 'dial' ? f(num(m.angle, -180, 180)) : 0; if (host === 'dial') { out.x = f(num(m.x, -30, 30)); }
  } else if (kind === 'sector') {
    colour(); out.colour ||= '#d2232a'; out.from = f(num(m.from, 0, 360, 0)); out.to = f(num(m.to, 0, 360, 180)); out.r0 = f(num(m.r0, 0, 1, 0)); out.r1 = f(num(m.r1, 0, 1, 1));
    if (out.r1 - out.r0 < 0.05) { out.r0 = 0; out.r1 = 1; }
    out.material = text(m.material, 30);
  } else if (kind === 'text') {
    out.text = text(m.text, 40); if (!out.text) return null; colour(); out.x = f(num(m.x, -30, 30)); out.y = f(num(m.y, -30, 30)); out.angle = f(num(m.angle, -180, 180)); out.technique = pick(m.technique, Object.keys(TECHNIQUES), 'printed');
  } else if (kind === 'art') {
    // a picture is a data URL of a re-encoded raster and nothing else (no SVG, no remote address); a drawing is path data and nothing else
    const image = artStored(m.image) ? m.image : typeof m.image === 'string' && m.image.length <= ART_IMAGE_MAX && ART_IMAGE.test(m.image) ? m.image : '';
    const art = image ? '' : cleanPath(m.art, 1);
    if (!image && !art) return null;
    if (image) { out.image = image; out.luma = f(num(m.luma, 0, 1, 0.5)); } else out.art = art;
    out.fit = pick(m.fit, Object.keys(ART_FITS), 'full'); out.subject = text(m.subject, 40); out.technique = pick(m.technique, Object.keys(ART_TECHNIQUES), image ? 'print' : 'engraving');
    out.tone = hexOf(m.tone); out.opacity = f(num(m.opacity, 0.15, 1, image ? 1 : 0.9)); out.outline = Boolean(m.outline);
    if (out.fit === 'custom') { out.x = f(num(m.x, -30, 30)); out.y = f(num(m.y, -30, 30)); out.size = f(num(m.size, 2, 60, 12)); out.angle = f(num(m.angle, -180, 180)); }
    // a line artwork (drawn for the dial by the picture service, or any picture laid as a line): its ink, its depth, what it stays off, and a nudge inside its place
    const ink = pick(m.ink, Object.keys(ART_INKS), '');
    if (ink || artStored(image)) {
      if (ink) out.ink = ink;
      if (ART_TECHNIQUES[out.technique].depth) out.depth = f(num(m.depth, 0.02, 0.5, ART_TECHNIQUES[out.technique].depth));
      out.clear = [...new Set((Array.isArray(m.clear) ? m.clear : ['centre']).filter((k) => Object.hasOwn(ART_CLEAR, k)))];
      if (out.fit !== 'custom') { const dx = f(num(m.x, -30, 30)), dy = f(num(m.y, -30, 30)), turn = f(num(m.angle, -180, 180)), sc = f(num(m.scale, 0.4, 2, 1)); if (dx) out.x = dx; if (dy) out.y = dy; if (turn) out.angle = turn; if (sc !== 1) out.scale = sc; }
    }
    return out;
  } else if (kind === 'custom') {
    out.text = text(m.text, 80); if (!out.text) return null; colour(); out.x = f(num(m.x, -30, 30)); out.y = f(num(m.y, -30, 30));
  }
  if (['inlay', 'stones'].includes(kind)) {
    out.colour2 = hexOf(m.colour2);
    out.colours = (Array.isArray(m.colours) ? m.colours : []).map(hexOf).filter(Boolean).slice(0, kind === 'stones' ? 12 : 8);
    out.pattern = pick(m.pattern, Object.keys(PATTERNS), 'solid');
    if (out.pattern === 'sequence' && out.colours.length < 2) out.pattern = out.colour2 ? 'alternate' : 'solid';
    if (['alternate', 'gradient', 'nth'].includes(out.pattern) && !out.colour2) out.pattern = 'solid';
    out.nth = Math.round(num(m.nth, 2, 12, 3));
  }
  if (['inlay', 'stones', 'figure', 'stripe', 'text'].includes(kind)) out.size = f(num(m.size, 0, 60, 0));
  if (['inlay', 'stones', 'stripe'].includes(kind) || (kind === 'figure' && host === 'bezel')) out.count = Math.round(num(m.count, 0, 600, 0));
  return out;
}
export function readDetails(value) {
  if (!value) return [];
  let list = value;
  if (typeof value === 'string') { try { list = JSON.parse(value); } catch { return []; } }
  return Array.isArray(list) ? list.map((m) => cleanDetail(m)).filter(Boolean).slice(0, DETAILS_MAX) : [];
}
export const writeDetails = (list) => { const l = (Array.isArray(list) ? list : []).map((m) => cleanDetail(m)).filter(Boolean).slice(0, DETAILS_MAX); return l.length ? JSON.stringify(l) : ''; };
/** The design's details with one more (`at` < 0), or with the one at `at` replaced (a null `detail` removes it). */
export function withDetail(design, detail, at = -1) {
  const list = readDetails(design?.details);
  if (at >= 0 && at < list.length) { if (detail) list[at] = detail; else list.splice(at, 1); } else if (detail) list.push(detail);
  return writeDetails(list);
}

/** Coerce the free-design fields of a design in place. `source` is the untrusted input (it may hold lists). */
export function normalizeDetails(out, houses, source = {}) {
  for (const k of TINT_FIELDS) out[k] = hexOf(out[k]);
  // a coloured coating replaces the stock ones
  if (out.caseTint) out.coating = 'none';
  const texts = readTexts(typeof source.texts === 'object' && source.texts ? source.texts : out.texts);
  for (const id of Object.keys(texts)) if (houses.test(texts[id])) delete texts[id];
  out.texts = Object.keys(texts).length ? JSON.stringify(texts) : '';
  const raw = Array.isArray(source.details) ? source.details : (() => { try { return JSON.parse(String(out.details || '[]')); } catch { return []; } })();
  const list = (Array.isArray(raw) ? raw : []).map((m) => cleanDetail(m, houses)).filter(Boolean).slice(0, DETAILS_MAX);
  out.details = list.length ? JSON.stringify(list) : '';
}

// ---------- geometry: where things sit, in millimetres from the centre of the dial (y down) ----------
const at = (r, deg) => [r * Math.sin(rad(deg)), -r * Math.cos(rad(deg))];
/** Points and outward directions along a case or dial outline: `(share 0..1) => [x, y, clock angle of the outward normal]`, starting at 12 and going clockwise. */
export function tracer(shape, a, b) {
  if (shape === 'round') return Object.assign((share) => { const deg = (((share % 1) + 1) % 1) * 360; return [...at(a, deg), deg]; }, { len: 2 * Math.PI * a });
  const bez = (p0, p1, p2, p3, n = 16) => Array.from({ length: n }, (_, i) => { const t = i / n, m = 1 - t; return [0, 1].map((k) => (m ** 3 * p0[k] + 3 * m * m * t * p1[k] + 3 * m * t * t * p2[k] + t ** 3 * p3[k]) * (k ? b : a)); });
  const quad = (p0, p1, p2, n = 8) => Array.from({ length: n }, (_, i) => { const t = i / n, m = 1 - t; return [0, 1].map((k) => (m * m * p0[k] + 2 * m * t * p1[k] + t * t * p2[k]) * (k ? b : a)); });
  let pts;
  if (shape === 'cushion') {
    pts = [...bez([0, -1.03], [0.2, -1.035], [0.42, -1.02], [0.62, -1], 6), ...quad([0.62, -1], [1, -1], [1, -0.62]), ...bez([1, -0.62], [1.04, -0.2], [1.04, 0.2], [1, 0.62]), ...quad([1, 0.62], [1, 1], [0.62, 1]), ...bez([0.62, 1], [0.2, 1.04], [-0.2, 1.04], [-0.62, 1]), ...quad([-0.62, 1], [-1, 1], [-1, 0.62]), ...bez([-1, 0.62], [-1.04, 0.2], [-1.04, -0.2], [-1, -0.62]), ...quad([-1, -0.62], [-1, -1], [-0.62, -1]), ...bez([-0.62, -1], [-0.42, -1.02], [-0.2, -1.035], [0, -1.03], 6)];
  } else if (shape === 'tonneau') {
    pts = [...quad([0, -1], [0.39, -1], [0.78, -0.965]), ...bez([0.78, -0.965], [1.08, -0.5], [1.08, 0.5], [0.78, 0.965], 24), ...quad([0.78, 0.965], [0, 1.035], [-0.78, 0.965], 12), ...bez([-0.78, 0.965], [-1.08, 0.5], [-1.08, -0.5], [-0.78, -0.965], 24), ...quad([-0.78, -0.965], [-0.39, -1], [0, -1])];
  } else {
    const k = a * (shape === 'square' ? 0.2 : 0.13);
    const corner = (cx, cy, from) => Array.from({ length: 7 }, (_, i) => [cx + k * Math.cos(from + (i * Math.PI) / 12), cy + k * Math.sin(from + (i * Math.PI) / 12)]);
    pts = [[0, -b], ...corner(a - k, k - b, -Math.PI / 2), ...corner(a - k, b - k, 0), ...corner(k - a, b - k, Math.PI / 2), ...corner(k - a, k - b, Math.PI)];
  }
  pts.push(pts[0]);
  const lens = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]));
  const total = lens.reduce((s, l) => s + l, 0);
  return Object.assign((share) => {
    let left = ((((share % 1) + 1) % 1)) * total, i = 0;
    while (i < lens.length - 1 && left > lens[i]) left -= lens[i++];
    const t = lens[i] ? left / lens[i] : 0, dx = pts[i + 1][0] - pts[i][0], dy = pts[i + 1][1] - pts[i][1];
    return [pts[i][0] + dx * t, pts[i][1] + dy * t, ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360];
  }, { len: total });
}

/** The colour of the i-th of n items in a run, by its pattern. */
export function colourAt(m, i, n) {
  const base = m.colour || '#f6f5f0';
  if (m.pattern === 'alternate') return i % 2 ? m.colour2 : base;
  if (m.pattern === 'nth') return (i + 1) % m.nth === 0 ? m.colour2 : base;
  if (m.pattern === 'gradient') { const steps = Math.min(n, 24), k = Math.round((i / Math.max(1, n - 1)) * (steps - 1)); return gradient(base, m.colour2, steps)[k]; }
  if (m.pattern === 'rainbow') { const steps = Math.min(n, 24); return rainbow(steps)[Math.floor((i / Math.max(1, n)) * steps) % steps]; }
  if (m.pattern === 'sequence') return m.colours[i % m.colours.length];
  return base;
}

/**
 * Can the time still be read over this artwork? The markers and hands need contrast against what lies under them.
 * Returns { ok, why, fix } where `fix` is a patch for the artwork (a calmer tone, or an outline round markers and hands).
 */
export function artLegible(m, d) {
  const ground = hexOf(d?.dialColor) || '#888888', gl = lumaOf(ground);
  const strength = Number(m.opacity ?? 1);
  // how far the artwork pulls the ground away from its own lightness
  const line = Boolean(m.ink); // a line artwork covers about a third of its ground with its ink
  const artL = line ? (m.ink === 'dark' ? 0.1 : m.ink === 'light' ? 0.92 : gl) : m.image ? Number(m.luma ?? 0.5) : lumaOf(m.tone || mixHex(ground, gl > 0.5 ? '#000000' : '#ffffff', 0.22));
  const under = gl + (artL - gl) * strength * (line ? 0.35 : 1); // the mean lightness under the hands
  const handL = /black|dark|blued|blue/.test(String(d?.handColor ?? '')) ? 0.12 : 0.82;
  const busy = line ? false : m.image ? strength > 0.6 : Math.abs(artL - gl) * strength > 0.45;
  const contrast = Math.abs(handL - under), bare = Math.abs(handL - gl);
  // only what the artwork itself takes away is its fault: pale hands on a pale dial were pale before
  if (m.outline || ((contrast >= 0.3 || contrast >= bare - 0.05) && !busy)) return { ok: true, why: '', fix: null };
  return { ok: false, why: contrast < 0.3 ? 'The hands and markers are close in lightness to the artwork under them.' : 'A strong picture under the hands makes the time hard to read.', fix: m.image ? { outline: true, opacity: Math.min(strength, 0.7) } : { outline: true } };
}
const MIN_STONE = 0.8, MIN_INLAY = 0.6;
/** The smallest a figure can be made and still be read, by treatment and technique, in mm. */
export const minFigure = (m) => r1(Math.max(2.2, TECHNIQUES[m.technique].minLine / (m.treatment === 'line' ? 0.045 : 0.07)));

/**
 * Every detail measured on this watch: [{ ...detail, index, ok, why, n, sizeMm, band, items: [{ x, y, rot, w, h, colour }], ... }].
 * `items` are in mm from the centre, `rot` the clock angle the item is turned to (its outward direction on a ring).
 * A detail that physics cannot place keeps `ok: false` and the reason; validateDetails() turns that into an error with a fix.
 */
export function deriveDetails(d, x) {
  const list = readDetails(d.details);
  if (!list.length) return [];
  const A = d.caseDiameter / 2, B = x.caseLength / 2, shaped = Boolean(x.shape.shapedDial);
  const a = x.dialD / 2, b = shaped ? a + (B - A) : a, bw = x.bezelWidth, lw = d.lugWidth / 2, lug = x.lugToLug / 2;
  const bShape = shaped ? d.caseShape : 'round';
  const bA = Math.min(a + bw, A - 0.4), bB = shaped ? Math.min(b + bw, B - 0.4) : bA;
  const crown = x.crown, skel = d.dialFinish === 'skeleton';
  const occupied = new Set((x.subdials?.list ?? []).map((q) => Math.round(q.at)).filter(Boolean)); // small dials: the ones on this watch
  { const h = dateHour(d); if (h) occupied.add(Math.round(h)); for (const k of [x.caliber.moon, x.caliber.gauge]) if (k) occupied.add(k); if (x.caliber.complications.includes('openheart')) occupied.add(9); }
  return list.map((m, index) => {
    const p = { ...m, index, ok: true, why: '', items: [], n: 0, sizeMm: 0 };
    const run = m.kind === 'inlay' || m.kind === 'stones';
    const stone = m.kind === 'stones' ? stoneOf(m.material) : null;
    const want = m.size || 0;
    // a ring of items along a track, skipping what `skip` says is taken
    const ring = (track, width, radial, { skip = () => false, pitchK = 1.12, turnIn = false } = {}) => {
      const pitch = width * pitchK, max = Math.max(1, Math.floor(track.len / pitch));
      const n = m.count ? Math.min(m.count, max) : max;
      p.max = max;
      let k = 0;
      for (let i = 0; i < n; i++) {
        const [px, py, deg] = track((i + 0.5) / n);
        if (skip(px, py, deg)) continue;
        p.items.push({ x: f(px), y: f(py), rot: f(turnIn ? deg + 180 : deg), w: f(width), h: f(radial), i: k++ });
      }
      p.n = p.items.length;
      p.items.forEach((it) => { it.colour = colourAt(m, it.i, p.n); });
    };
    if (run && m.host === 'bezel') {
      const band = Math.max(0, Math.min(bA - a, bw) - 0.5);
      const size = clamp(want || Math.min(band, m.kind === 'stones' ? 1.3 : 1.6), m.kind === 'stones' ? MIN_STONE : MIN_INLAY, Math.max(band, 0.3));
      p.band = r1(band); p.sizeMm = r1(size); p.fitsBand = (want || size) <= band + 0.01 && band >= (m.kind === 'stones' ? MIN_STONE : MIN_INLAY);
      const ra = (a + bA) / 2, rb = (b + bB) / 2;
      ring(tracer(bShape, ra, rb), size, m.kind === 'stones' && m.cut !== 'baguette' ? size : Math.max(size, band), { pitchK: m.kind === 'stones' ? (m.cut === 'round' ? 1.08 : 1.04) : m.shape === 'teeth' || m.shape === 'triangle' || m.shape === 'scallop' ? 1.18 : 1.7 });
    } else if (run && m.host === 'flank') {
      // the side wall: seen from above as the inlays' upper ends on the shoulder; seen whole in the side view and the model
      const wall = x.wall, depth = m.kind === 'stones' ? 0.6 : 0.35;
      const tall = Math.max(1.2, x.thickness - x.stack.find((s) => s.key === 'crystal').mm - 2.2);
      const size = clamp(want || (m.kind === 'stones' ? 2 : 1.8), m.kind === 'stones' ? MIN_STONE : MIN_INLAY, 6); // gems.js: a stone on the case side is large enough to read as a stone
      p.sizeMm = r1(size); p.wall = wall; p.seat = r1(m.kind === 'stones' ? size * depth : depth); p.tall = r1(Math.min(tall, m.kind === 'stones' ? size : size * 1.5));
      const underLug = (px, py) => Math.abs(px) < lw + 3.0 && Math.abs(py) > B * 0.5;
      const cr = crown ? at(A, crown.at) : null;
      const nearCrown = (px, py) => (cr && Math.hypot(px - cr[0], py - cr[1]) < (crown.dia ?? 6) / 2 + 1.3) || (crown?.pushers ?? []).some((deg) => { const q = at(A, deg); return Math.hypot(px - q[0], py - q[1]) < 2.2; });
      // words engraved on the left side keep their stretch of the flat clear: no inlay or stone is set under them
      const words = (x.personal?.marks ?? []).filter((q) => q.ok && q.place === 'flank').map((q) => q.w / 2 + size / 2 + 0.6);
      const underWords = (px, py) => px < 0 && words.some((half) => Math.abs(py) < half);
      p.clearOfWords = words.length > 0;
      ring(tracer(d.caseShape, A - 0.62, B - 0.62), size, Math.min(1.1, size * 1.3), { skip: (px, py) => underLug(px, py) || nearCrown(px, py) || underWords(px, py), pitchK: m.kind === 'stones' ? 1.15 : m.shape === 'teeth' || m.shape === 'triangle' || m.shape === 'scallop' ? 1.2 : 1.8, turnIn: false });
    } else if (run && m.host === 'lugs') {
      const size = clamp(want || (m.kind === 'stones' ? 1.8 : 1.4), m.kind === 'stones' ? MIN_STONE : MIN_INLAY, 2.6);
      p.sizeMm = r1(size);
      const per = m.count ? clamp(Math.round(m.count / 4), 1, 5) : Math.max(1, Math.min(3, Math.floor((lug - B * 0.78) / (size * 1.25))));
      let k = 0;
      for (const sy of [-1, 1]) for (const sx of [-1, 1]) for (let i = 0; i < per; i++) {
        const y0 = B * 0.8 + 0.8, y1 = lug - 1.2 + (sy < 0 ? x.topExtra ?? 0 : 0), t = per === 1 ? 0.5 : i / (per - 1);
        p.items.push({ x: f(sx * (lw + 1.55)), y: f(sy * (y0 + (y1 - y0) * (per === 1 ? 0.5 : t * 0.9 + 0.05))), rot: sy < 0 ? 0 : 180, w: f(size), h: f(size), i: k++ });
      }
      p.n = p.items.length; p.items.forEach((it) => { it.colour = colourAt(m, it.i, p.n); });
    } else if (run && m.host === 'crown') {
      const dia = crown?.dia ?? 6, size = clamp(want || dia * 0.5, 0.8, dia - 1);
      p.sizeMm = r1(size);
      const reach = (crown?.at === 0 ? B : A) - (crown?.sink ?? 0) + (crown?.gap ?? 0.4) + (crown?.body ?? 2.6);
      const [cx, cy] = at(reach + 0.1, crown?.at ?? 90);
      p.items.push({ x: f(cx + (crown?.slide ? 0 : 0)), y: f(cy + (crown?.slide ?? 0)), rot: crown?.at ?? 90, w: f(size), h: f(size), i: 0, colour: colourAt(m, 0, 1), end: true });
      p.n = 1;
    } else if (run && m.host === 'strap') {
      const size = clamp(want || (m.kind === 'stones' ? 1.6 : 2), 0.8, d.lugWidth * 0.4), pitch = size * (m.kind === 'stones' ? 2.4 : 2.6);
      p.sizeMm = r1(size);
      const y0 = lug + 3, y1 = 46, per = m.count ? clamp(Math.round(m.count / 2), 1, 40) : Math.max(1, Math.floor((y1 - y0) / pitch));
      let k = 0;
      for (const sy of [1, -1]) for (let i = 0; i < per; i++) p.items.push({ x: 0, y: f(sy * (y0 + ((y1 - y0) * (i + 0.5)) / per + (sy < 0 ? x.topExtra ?? 0 : 0))), rot: sy < 0 ? 0 : 180, w: f(size), h: f(size), i: k++ });
      p.n = p.items.length; p.items.forEach((it) => { it.colour = colourAt(m, it.i, p.n); });
    } else if ((run || m.kind === 'figure') && m.host === 'markers') {
      const hours = m.where === 'quarters' ? [0, 3, 6, 9] : m.where === 'twelve' ? [0] : m.where === 'others' ? [1, 2, 4, 5, 7, 8, 10, 11] : [...Array(12).keys()];
      const least = m.kind === 'figure' ? minFigure(m) : MIN_STONE;
      const size = clamp(want || (m.kind === 'figure' ? clamp(a * 0.27, 3.6, 6) : clamp(a * 0.1, 1.2, 2)), 0.5, a * 0.5);
      p.sizeMm = r1(size); p.least = least; p.hours = hours.map((h) => h || 12);
      let k = 0;
      for (const h of hours) {
        if (!skel && occupied.has(h || 12)) continue;
        const deg = h * 30, e = shaped ? Math.min((a - 0.2) / Math.abs(Math.sin(rad(deg)) || 1e-9), (b - 0.9) / Math.abs(Math.cos(rad(deg)) || 1e-9), Math.hypot(a, b) * 0.74) : a;
        const [px, py] = at(e - 1.2 - size / 2, deg);
        p.items.push({ x: f(px), y: f(py), rot: 0, w: f(size), h: f(size), i: k++, hour: h || 12 });
        // gems.js: a long stone points to the centre; a graded set is larger at 12, 3, 6 and 9, and steps inward by what it grew
        if (stone) { const it = p.items[p.items.length - 1], long = (CUTS[m.cut]?.aspect ?? 1) > 1.2, big = m.graded && h % 3 === 0 ? Math.min(1.22, Math.max(1, 2.6 / size)) : 1; if (long) it.rot = deg; if (big > 1) { const [qx, qy] = at(e - 1.2 - (size * big) / 2, deg); Object.assign(it, { x: f(qx), y: f(qy), w: f(size * big), h: f(size * big) }); } }
      }
      p.n = p.items.length; p.items.forEach((it) => { it.colour = colourAt(m, it.i, p.n); });
    } else if (run && m.host === 'dial') {
      // a ring of stones or inlays on the dial, between the centre and the hour markers
      const size = clamp(want || (m.kind === 'stones' ? 1.2 : 1.4), 0.6, 3.5), r = Math.min(a, b) * 0.62;
      p.sizeMm = r1(size); p.ringR = r1(r);
      ring(tracer('round', r, r), size, size, { pitchK: m.kind === 'stones' ? 1.1 : 1.8 });
    } else if (m.kind === 'figure' && m.host === 'dial') {
      const least = minFigure(m), full = Math.min(a, b) * 1.72;
      const size = clamp(want || Math.min(a, b) * 0.62, 1, full);
      p.sizeMm = r1(size); p.least = least; p.full = size > Math.min(a, b) * 1.15;
      const reach = Math.max(0, Math.min(a, b) - size / 2 - 0.3);
      const dist = Math.hypot(m.x, m.y), k = dist > reach && dist > 0 ? reach / dist : 1;
      p.items.push({ x: f(m.x * k), y: f(m.y * k), rot: m.angle, w: f(size), h: f(size), i: 0 });
      p.n = 1; p.moved = k < 1;
    } else if (m.kind === 'figure' && m.host === 'bezel') {
      const band = Math.max(0, Math.min(bA - a, bw) - 0.4), least = minFigure(m);
      const size = clamp(want || band, 0.5, Math.max(band, 0.5));
      p.band = r1(band); p.sizeMm = r1(size); p.least = least; p.fitsBand = band >= least;
      const track = tracer(bShape, (a + bA) / 2, (b + bB) / 2), n = clamp(m.count || 12, 1, Math.max(1, Math.floor(track.len / (size * 1.2))));
      for (let i = 0; i < n; i++) { const [px, py, deg] = track(i / n); p.items.push({ x: f(px), y: f(py), rot: f(deg), w: f(size), h: f(size), i }); }
      p.n = n;
    } else if (m.kind === 'figure' && (m.host === 'back' || m.host === 'rotor')) {
      const fr = x.personal?.frame, room = m.host === 'rotor' ? (fr?.windowR ?? A * 0.6) * 0.8 : fr?.display ? Math.max(0, (fr?.ringBack ?? 2) - 0.6) : (fr?.rr ?? A * 0.7) * 1.2;
      const size = clamp(want || room, 0.5, Math.max(room, 0.5));
      p.sizeMm = r1(size); p.least = minFigure(m); p.room = r1(room);
      p.items.push({ x: m.host === 'back' ? m.x : 0, y: m.host === 'back' ? m.y : 0, rot: m.angle ?? 0, w: f(size), h: f(size), i: 0 });
      p.n = 1;
    } else if (m.kind === 'art') {
      // the box the artwork fills, in mm from the dial centre
      const R = Math.min(a, b), ring = R * 0.78, side = m.fit === 'left' || m.fit === 'right';
      const box = m.fit === 'upper' ? [0, -R / 2, R] : m.fit === 'lower' ? [0, R / 2, R] : m.fit === 'left' ? [-R / 2, 0, 2 * R] : m.fit === 'right' ? [R / 2, 0, 2 * R] : m.fit === 'medallion' ? [0, 0, R * 1.1] : m.fit === 'between' ? [0, 0, 2 * ring] : m.fit === 'custom' ? [m.x, m.y, clamp(m.size, 2, 2 * R)] : [0, 0, 2 * Math.max(a, b)];
      p.sizeMm = r1(box[2]); p.n = 1; p.full = m.fit === 'full';
      if (m.fit === 'medallion' || m.fit === 'between') p.round = true; // its place is a circle, not a box
      // a line artwork may be nudged, turned and scaled inside its place: the place itself does not move
      const nudge = m.fit === 'custom' ? null : { dx: m.x ?? 0, dy: m.y ?? 0, turn: m.angle ?? 0, k: m.scale ?? 1 };
      if (nudge && (nudge.dx || nudge.dy || nudge.turn || nudge.k !== 1)) p.nudge = nudge;
      p.items.push({ x: f(box[0]), y: f(box[1]), rot: m.fit === 'custom' ? m.angle ?? 0 : 0, w: f(m.fit === 'upper' || m.fit === 'lower' ? 2 * R : side ? R : box[2]), h: f(box[2]), i: 0 });
      p.areaMm = m.fit === 'full' ? `the whole dial, ${r1(2 * a)} mm${Math.abs(a - b) > 0.05 ? ` by ${r1(2 * b)} mm` : ' across'}` : p.round ? `a circle ${r1(box[2])} mm across at the centre` : m.fit === 'custom' ? `${r1(box[2])} mm tall, ${r1(Math.hypot(m.x, m.y))} mm from the centre` : `the ${m.fit} half of the dial, ${r1(side ? R : 2 * R)} by ${r1(side ? 2 * R : R)} mm`;
      // what it stays off, in mm from the dial centre: the renderers cut these out of the artwork
      if (m.clear?.length) {
        p.keep = [];
        if (m.clear.includes('centre')) p.keep.push({ k: 'c', x: 0, y: 0, r: f(Math.max(1.5, R * 0.085)), of: 'centre' });
        if (m.clear.includes('markers')) p.keep.push({ k: 'ring', r: f(ring), of: 'markers' });
        if (m.clear.includes('subdials')) for (const q of x.subdials?.list ?? []) p.keep.push({ k: 'c', x: f(q.x), y: f(q.y), r: f(q.r + 0.5), of: 'subdials' });
        if (m.clear.includes('date')) { const h = dateHour(d); if (h) { const dist = Math.min((x.caliber?.movementD ?? 2 * a) / 2 - 3.2, a - 3.2), t = (h * 30 * Math.PI) / 180; p.keep.push({ k: 'r', x: f(dist * Math.sin(t)), y: f(-dist * Math.cos(t)), w: 5.6, h: 4.9, of: 'date' }); } }
      }
      p.legible = artLegible(m, d);
    } else if (m.kind === 'sector') {
      p.n = 1; p.sizeMm = 0;
    } else if (m.kind === 'stripe') {
      const width = m.host === 'strap' ? clamp(want || d.lugWidth * 0.22, 0.8, d.lugWidth * 0.8) : clamp(want || a * 0.24, 0.4, a * 2);
      p.sizeMm = r1(width); p.n = m.host === 'strap' ? clamp(m.count || 1, 1, 5) : clamp(m.count || 1, 1, 7);
    } else if (m.kind === 'text') {
      const size = clamp(want || 1.2, 0.6, 6); p.sizeMm = r1(size); p.n = 1;
      p.items.push({ x: m.x, y: m.y, rot: m.angle, w: f(size * 0.62 * [...m.text].length), h: f(size), i: 0 });
    } else if (m.kind === 'custom') {
      const spot = { flank: at(A - 0.4, 315), bezel: at((a + bA) / 2, 315), lugs: [lw + 1.5, -(B + lug) / 2], crown: at(A + 2.5, crown?.at ?? 90), strap: [0, lug + 8], buckle: [0, 44], dial: [0, a * 0.4], markers: at(a - 3, 60), back: [0, 0], rotor: [0, 0], movement: [0, 0] }[m.host] ?? [0, 0];
      p.items.push({ x: f(m.x || spot[0]), y: f(m.y || spot[1]), rot: 0, w: 2.4, h: 2.4, i: 0 });
      p.n = 1; p.schematic = true;
    }
    if (stone) {
      p.stone = stone;
      // gems.js: how the stones are held, and in a mixed set which stone each one is (round the dial by the hour, round a ring by its place)
      p.setting = m.setting || settingFor(m.host, m.cut, Boolean(stone.opaque));
      if (m.stones?.length) { p.items.forEach((it) => { const q = stoneAt(m, m.host === 'markers' ? (it.hour ?? 0) % 12 : it.i, p.n); if (q) { it.stone = q.name; it.colour = q.colour; } }); p.mix = stonesSaid(p.items); }
    }
    return p;
  });
}

/** A stone by its name, one or many: "ruby" and "rubies", "topaz" and "topazes"; a material that is not counted in English ("jade", "mother-of-pearl") takes "stones". */
export function stoneWord(material, n) {
  const st = stoneOf(material), name = st.free ? String(material) : st.name;
  if (n === 1) return name;
  if (/(jade|coral|amber|turquoise|malachite|lazuli|onyx|pearl|zirconia|moissanite|topaz|garnet)$/i.test(name) && !/^pearl$/i.test(name)) return /(onyx|topaz)$/i.test(name) ? `${name}es` : /(garnet)$/i.test(name) ? `${name}s` : `${name} stones`;
  return /[^aeiou]y$/i.test(name) ? `${name.slice(0, -1)}ies` : /(s|x|z|ch|sh)$/i.test(name) ? (st.free ? `${name} stones` : `${name}es`) : `${name}s`;
}
/** In plain words, what one detail is: "a ring of 44 white enamel teeth around the case side". */
export function describeDetail(p) {
  const host = { flank: 'around the case side', bezel: 'around the bezel', lugs: 'on the lugs', dial: 'on the dial', markers: 'as the hour markers', crown: 'in the end of the crown', strap: 'down the strap', back: 'on the back', rotor: 'on the rotor', buckle: 'on the buckle', movement: 'on the movement' }[p.host];
  const colours = p.pattern === 'rainbow' ? 'rainbow' : p.pattern === 'alternate' ? `one ${nameOf(p.colour)}, one ${nameOf(p.colour2)}` : p.pattern === 'gradient' ? `graded from ${nameOf(p.colour)} to ${nameOf(p.colour2)}` : p.pattern === 'nth' ? `${nameOf(p.colour)}, every ${p.nth}${p.nth === 2 ? 'nd' : p.nth === 3 ? 'rd' : 'th'} one ${nameOf(p.colour2)}` : p.pattern === 'sequence' ? p.colours.map(nameOf).join(', ') : nameOf(p.colour);
  const count = p.n ?? p.count ?? 0;
  if (p.kind === 'inlay') return `${count ? `${count} ` : ''}${colours} ${inlayOf(p.material).said || 'enamel'} ${low(INLAY_SHAPES[p.shape])}${p.sizeMm ? `, ${p.sizeMm} mm` : ''}, ${host}`;
  if (p.kind === 'stones' && p.mix) return `${count} ${p.cut === 'round' ? 'brilliant-cut' : `${p.cut}-cut`} stones (${p.mix})${p.sizeMm ? `, ${p.sizeMm} mm` : ''}, ${p.host === 'markers' ? 'as the hour markers' : host}`;
  if (p.kind === 'stones') return `${count ? `${count} ` : ''}${p.cut === 'round' ? '' : `${p.cut}-cut `}${stoneWord(p.material, count)} (${colours})${p.sizeMm ? `, ${p.sizeMm} mm` : ''}, ${p.host === 'markers' ? (p.where === 'quarters' ? 'at 12, 3, 6 and 9' : p.where === 'twelve' ? 'at 12' : 'as the hour markers') : host}`;
  if (p.kind === 'figure') {
    const name = p.figure === 'custom' ? (p.subject || 'your own drawing') : ({ lion: 'lion', 'lion-head': 'lion’s head', 'lion-profile': 'roaring lion’s head', 'lion-rampant': 'rampant lion', wolf: 'howling wolf', 'wolf-head': 'wolf’s head' })[p.figure] ?? low(FIGURES[p.figure].name).split(',')[0];
    const many = /s$/.test(name) ? name : `${name}s`;
    const how = `${{ printed: 'printed', engraved: 'engraved', applied: 'applied in relief', enamel: 'painted in enamel', cutout: 'cut out' }[p.technique]}${p.treatment === 'line' ? ' as a line drawing' : ''}`;
    const tail = `, ${how}${p.colour ? `, ${nameOf(p.colour)}` : ''}${p.sizeMm ? `, ${p.sizeMm} mm tall` : ''}`;
    if (p.host === 'markers') return `${many} ${p.where === 'quarters' ? 'at 12, 3, 6 and 9' : p.where === 'twelve' ? 'at 12' : 'as the hour markers'}${count && p.where === 'all' && count < 12 ? ` (${count}, the others give way to the date or a subdial)` : ''}${tail}`;
    if (p.host === 'bezel') return `${count} ${many} around the bezel${tail}`;
    return `${/^[aeiou]/.test(name) ? 'an' : 'a'} ${name} ${host}${tail}`;
  }
  if (p.kind === 'sector') return `a ${nameOf(p.colour)} ${p.host === 'bezel' ? 'section of the bezel' : p.r0 > 0 || p.r1 < 1 ? 'ring on the dial' : 'block on the dial'}${Math.abs(((p.to - p.from + 360) % 360) - 0) < 0.5 ? '' : `, from ${Math.round(p.from / 30) || 12} to ${Math.round(p.to / 30) || 12} o’clock`}`;
  if (p.kind === 'stripe') return `${p.n > 1 ? `${p.n} ${nameOf(p.colour)} stripes` : `a ${nameOf(p.colour)} stripe`} ${p.host === 'strap' ? 'down the strap' : 'across the dial'}${p.sizeMm ? `, ${p.sizeMm} mm wide` : ''}`;
  if (p.kind === 'art') return `${p.subject ? `“${p.subject}”` : artStored(p.image) ? 'the artwork drawn for you' : p.image ? 'your picture' : 'an artwork'} ${p.fit === 'full' ? 'across the whole dial' : p.fit === 'between' ? 'inside the hour markers' : p.fit === 'medallion' ? 'as a medallion at the centre of the dial' : ['upper', 'lower', 'left', 'right'].includes(p.fit) ? `in the ${p.fit} half of the dial` : 'on the dial'}, ${low(ART_TECHNIQUES[p.technique]?.name ?? 'pad print')}${p.depth ? ` about ${p.depth} mm deep` : ''}${p.ink ? `, ${p.ink === 'relief' ? 'in the dial’s own metal' : `as a ${p.ink} line`}` : ''}, under the markers and hands${p.keep?.length ? `, clear of ${[...new Set(p.keep.map((q) => ART_CLEAR[q.of]))].join(', ').replace(/, ([^,]*)$/, ' and $1')}` : ''}`;
  if (p.kind === 'text') return `the words “${p.text}” ${host}`;
  return `custom element ${host}: ${p.text}`;
}
export const detailName = (p) => (p.kind === 'art' ? p.subject || 'Dial artwork' : p.kind === 'figure' ? (p.figure === 'custom' ? p.subject || 'Your drawing' : FIGURES[p.figure].name) : p.kind === 'custom' ? 'Custom element' : `${DETAIL_KINDS[p.kind]}, ${HOSTS[p.host]}`);

// ---------- physics ----------
const SCALE_BEZELS = ['dive', 'gmt', 'tachymeter'];
const replace = (d, index, patch) => { const list = readDetails(d.details); list[index] = { ...list[index], ...patch }; return { details: writeDetails(list) }; };
const without = (d, index) => { const list = readDetails(d.details); list.splice(index, 1); return { details: writeDetails(list) }; };
/** Physics only. `add(level, id, message, fix, fixLabel)` as in engine.validate; `push(issue)` takes an issue with several ways out. */
export function validateDetails(d, x, add, push = () => {}) {
  const mat = x.material, list = x.details ?? deriveDetails(d, x);
  // --- free colour ---
  if (d.caseTint) {
    if (d.caseTintKind === 'anodised' && !/^titanium/.test(d.caseMaterial)) add('error', 'tint-anodise', `Anodising grows a coloured oxide on titanium or aluminium; ${mat.name} does not take it. The same colour is made as a ceramic coating.`, { caseTintKind: 'cerakote' }, 'Ceramic coating');
    else if (d.caseTintKind === 'pvd' && !pvdCan(d.caseTint)) add('error', 'tint-pvd', `A vacuum (PVD) coating makes blacks, greys, golds, browns and blues only; ${nameOf(d.caseTint)} is made as a ceramic coating instead.`, { caseTintKind: 'cerakote' }, 'Ceramic coating');
    else if (d.caseTintKind === 'anodised') add('info', 'tint-anodise-note', 'Anodised colour is a thin oxide film: it does not chip, but it marks at the edges and cannot be re-polished; the exact shade varies a little from piece to piece.');
    else if (d.caseTintKind === 'lacquer') add('warn', 'tint-lacquer', 'Lacquer on a case is the least hard-wearing colour: it chips at the edges with daily wear. A ceramic coating keeps the same colour far longer.', { caseTintKind: 'cerakote' }, 'Ceramic coating');
    else if (d.caseTintKind === 'cerakote') add('info', 'tint-cerakote', `The case is coated in a ceramic-polymer colour about 25 µm thick, ${nameOf(d.caseTint)}: hard-wearing and matte, though sharp edges and the clasp polish through after some years of daily wear, and it can be coated again.`);
    if (mat.precious) add('warn', 'tint-precious', `A coloured coating hides the ${mat.name} you are paying for.`, { caseTint: '' }, 'Remove the colour');
    if (!mat.metal && d.caseTintKind !== 'lacquer') add('info', 'tint-ceramic', `${mat.name} is coloured through its whole body rather than coated: the colour is chosen when the blank is made.`);
  }
  if (d.lumeTint && d.lume !== 'none' && lumaOf(d.lumeTint) < 0.45) add('info', 'tint-lume', 'A strongly coloured luminous paint glows more weakly than the pale standard tones: the darker the day colour, the shorter the glow.');
  if (d.handLumeTint && d.lume === 'none') add('info', 'tint-handlume', 'With no lume on this watch the fill in the hands is a plain lacquer in that colour.');
  // --- details ---
  for (const p of list) {
    const what = describeDetail(p), id = `detail-${p.index}`;
    const setting = p.kind === 'stones', run = setting || p.kind === 'inlay';
    if (run && ['bezel', 'flank', 'lugs', 'crown'].includes(p.host) && !mat.metal && p.host !== 'crown') {
      if (setting) { add('error', `${id}-metal`, `Stones are held by metal pushed over them, and ${mat.name} cannot be pushed: it would crack. They move to the hour markers, where the dial’s metal holds them.`, replace(d, p.index, { host: 'markers', size: 0, count: 0, where: 'all' }), 'Stones at the hours'); continue; }
      add('warn', `${id}-pocket`, `Pockets for inlays cannot be milled in ${mat.name}; they are cut by laser before the last firing, by a specialist.`);
    }
    if (run && p.host === 'bezel') {
      if (SCALE_BEZELS.includes(d.bezel)) {
        push({ level: 'error', id: `${id}-scale`, message: `The ${low(BEZELS[d.bezel].name)} bezel is covered by its scale, so there is no free band on it for ${setting ? 'stones' : 'inlays'}.`, ask: 'Which matters more?', undo: ['details'], fallback: replace(d, p.index, { host: 'flank', size: 0, count: 0 }), ways: [
          { id: 'side', name: 'Keep the scale, move them to the case side', why: 'The bezel keeps its job; the decoration runs around the flank.', also: '', patch: replace(d, p.index, { host: 'flank', size: 0, count: 0 }) },
          { id: 'plain', name: `Give the bezel to the ${setting ? 'stones' : 'inlays'}`, why: 'The scale goes; the bezel becomes a plain ring that carries them.', also: '', patch: { bezel: setting ? 'gemset' : 'stepped', bezelColor: 'metal', gem: 'none', ...(setting && { gemSize: clamp(Math.round((p.sizeMm || 1.3) * 10) / 10, 1, 2) >= 1.75 ? 2 : (p.sizeMm || 1.3) >= 1.4 ? 1.5 : (p.sizeMm || 1.3) >= 1.15 ? 1.3 : 1 }) } },
        ] });
        continue;
      }
      if (!p.fitsBand) {
        const need = Math.max(setting ? MIN_STONE : MIN_INLAY, p.size || 0);
        if (p.band >= (setting ? MIN_STONE : MIN_INLAY)) add('error', `${id}-band`, `The bezel leaves a band ${p.band} mm wide, so ${setting ? 'stones' : 'inlays'} of ${p.size} mm do not fit on it: ${p.band} mm is the largest.`, replace(d, p.index, { size: Math.floor(p.band * 10) / 10 }), `${Math.floor(p.band * 10) / 10} mm`);
        else add('error', `${id}-band`, `This bezel is too narrow to carry ${setting ? 'stones' : 'inlays'} (${p.band} mm free); a wider bezel ring carries them.`, { bezel: setting ? 'gemset' : 'stepped', gem: 'none', ...(setting && { gemSize: need >= 1.75 ? 2 : need >= 1.4 ? 1.5 : need >= 1.15 ? 1.3 : 1 }) }, 'A wider bezel');
        continue;
      }
    }
    if (run && p.host === 'flank') {
      const floor = d.waterResistance >= 100 ? 1.3 : 0.9, left = r1(p.wall - p.seat);
      if (left < floor) {
        const largest = setting ? Math.floor(((p.wall - floor) / 0.6) * 10) / 10 : 0;
        if (setting && largest >= MIN_STONE) add('error', `${id}-wall`, `The case wall is ${p.wall} mm for ${d.waterResistance} m. A ${p.sizeMm} mm stone needs a seat ${p.seat} mm deep, which would leave ${left} mm of metal where ${floor} mm is the least that seals: ${largest} mm stones are the largest this wall takes.`, replace(d, p.index, { size: largest }), `${largest} mm stones`);
        else add('error', `${id}-wall`, `The case wall is only ${p.wall} mm, too thin to cut seats into and still seal at ${d.waterResistance} m: the ${setting ? 'stones' : 'inlays'} move to the bezel.`, replace(d, p.index, { host: 'bezel', size: 0, count: 0 }), 'On the bezel');
        continue;
      }
      if (d.waterResistance >= 200) add('warn', `${id}-depth`, `Seats cut into the side of a ${d.waterResistance} m case are places a knock can open: the case maker must pressure-test it after setting.`);
    }
    if (run && p.max && p.count > p.max) add('error', `${id}-count`, `${p.count} of them at ${p.sizeMm} mm do not fit ${HOSTS[p.host] === 'case side' ? 'around the case side' : `on the ${HOSTS[p.host]}`}: ${p.max} is the most.`, replace(d, p.index, { count: p.max }), `${p.max}`);
    if (setting) {
      if (p.size && p.size < MIN_STONE) add('error', `${id}-small`, `A stone under ${MIN_STONE} mm cannot be held by a setter’s grains: ${MIN_STONE} mm is the smallest.`, replace(d, p.index, { size: MIN_STONE }), `${MIN_STONE} mm`);
      if ((p.host === 'dial' || p.host === 'markers') && p.sizeMm > 2.5) add('error', `${id}-tall`, `A ${p.sizeMm} mm stone stands about ${r1(p.sizeMm * 0.45)} mm above the dial, into the path of the hour hand: 2.5 mm is the largest that clears it.`, replace(d, p.index, { size: 2.5 }), '2.5 mm');
      if ((p.host === 'dial' || p.host === 'markers') && ['enamel', 'stone', 'marquetry', 'mop', 'meteorite'].includes(d.dialFinish)) add('info', `${id}-chaton`, `Stones on a ${low(OPTIONS.dialFinish[d.dialFinish])} dial sit in small gold collars (chatons) fixed through the dial, since this material cannot be raised into grains.`);
      if (p.stone?.soft && ['bezel', 'flank', 'lugs', 'strap', 'crown'].includes(p.host)) add('warn', `${id}-soft`, `${p.stone.name.charAt(0).toUpperCase()}${p.stone.name.slice(1)} is soft (about ${p.stone.mohs} on the hardness scale, where steel is 6): on the outside of a watch it scratches and dulls with wear${p.stone.porous ? ', and it is porous, so it dislikes water, soap and perfume' : ''}.`);
      if (p.stone?.porous && d.waterResistance >= 100 && ['bezel', 'flank', 'lugs', 'strap', 'crown'].includes(p.host)) add('info', `${id}-porous`, `The watch is sealed to ${d.waterResistance} m, but the ${p.stone.name} itself should be kept out of the water.`);
      if (p.stone?.name === 'pearl') add('info', `${id}-pearl`, 'Pearls are not held by grains: each is drilled and fixed on a small post with adhesive.');
    }
    if (p.kind === 'inlay' && /enamel/.test(p.material) && !mat.precious && p.host !== 'dial') add('info', `${id}-enamel`, `Fired enamel needs gold, silver or copper under it; on ${mat.name} the inlays are cold enamel (a hard resin lacquer) or small ceramic pieces set into milled pockets.`);
    if (p.kind === 'inlay' && p.size && p.size < MIN_INLAY) add('error', `${id}-small`, `An inlay under ${MIN_INLAY} mm cannot be cut or set: ${MIN_INLAY} mm is the smallest.`, replace(d, p.index, { size: MIN_INLAY }), `${MIN_INLAY} mm`);
    if (p.kind === 'art' && p.legible && !p.legible.ok) add('warn', `${id}-read`, `${p.legible.why} A thin outline round the markers and hands${p.image ? ' and a calmer picture' : ''} keeps the time readable.`, replace(d, p.index, p.legible.fix), 'Outline the markers and hands');
    if (p.kind === 'figure') {
      if (p.host === 'bezel' && !p.fitsBand) { add('error', `${id}-band`, `The bezel leaves a band ${p.band} mm wide and this figure needs ${p.least} mm to be read: it moves to the dial.`, replace(d, p.index, { host: 'dial', size: 0, count: 0 }), 'On the dial'); continue; }
      if ((p.host === 'back' || p.host === 'rotor') && p.room < p.least) { add('error', `${id}-room`, `There are only ${p.room} mm of free metal ${p.host === 'rotor' ? 'on the rotor' : 'around the glass of this back'}, and the figure needs ${p.least} mm: it moves to the dial.`, replace(d, p.index, { host: 'dial', size: 0, technique: 'applied' }), 'On the dial'); continue; }
      if (p.host === 'rotor' && (x.caliber.type !== 'automatic' || d.caseback !== 'display')) { add('error', `${id}-rotor`, x.caliber.type !== 'automatic' ? `${x.caliber.name} has no rotor: the figure goes on the back.` : 'The rotor is hidden behind a solid back: the figure goes on the back itself.', replace(d, p.index, { host: 'back', size: 0 }), 'On the back'); continue; }
      if (p.size && p.sizeMm < p.least) add('error', `${id}-small`, `At ${p.sizeMm} mm a ${low(TECHNIQUES[p.technique].name)} figure in ${p.treatment === 'line' ? 'line' : 'relief'} loses its finest parts (the technique holds ${TECHNIQUES[p.technique].minLine} mm): ${p.least} mm is the smallest that still reads.`, replace(d, p.index, { size: p.least }), `${p.least} mm`);
      if (p.technique === 'cutout' && ['enamel', 'stone', 'marquetry', 'mop', 'meteorite'].includes(d.dialFinish) && (p.host === 'dial' || p.host === 'markers')) add('error', `${id}-cut`, `A ${low(OPTIONS.dialFinish[d.dialFinish])} dial cracks when a figure is sawn through it: the figure is applied in relief instead.`, replace(d, p.index, { technique: 'applied' }), 'Applied relief');
      if (p.technique === 'applied' && p.host === 'dial' && p.full) add('info', `${id}-clear`, `Applied relief stands ${TECHNIQUES.applied.raised} mm above the dial; the hands are raised to clear it, which is already inside the height drawn.`);
      if (p.host === 'dial' && p.full && p.treatment === 'relief' && d.markers !== 'none') add('warn', `${id}-legible`, 'A relief the size of the whole dial competes with the hour markers for the eye; in line engraving it stays quiet behind them.', replace(d, p.index, { treatment: 'line', technique: p.technique === 'applied' ? 'engraved' : p.technique }), 'Line engraving');
      if ((p.host === 'dial' || p.host === 'markers') && d.dialFinish === 'skeleton') add('info', `${id}-sapphire`, 'With the dial cut away, the figure is carried on a clear sapphire disc over the movement.');
      if (p.figure === 'custom') add('info', `${id}-own`, 'This figure is drawn for this watch: the maker receives the drawing itself as a vector file.');
    }
    if (p.kind === 'sector' && p.host === 'bezel' && !mat.metal && !SCALE_BEZELS.includes(d.bezel)) add('info', `${id}-twotone`, `A two-colour ${mat.name} bezel is made of two pieces joined, or coloured in two firings.`);
    if (p.kind === 'custom') add('info', `${id}-custom`, `“${p.text}” is marked on the drawing where it goes and written out for the watchmaker, who confirms how it is made and what it costs.`);
    void what;
  }
}
/** Remove a detail, as a patch (for a panel or the chat). */
export const removeDetail = (d, index) => without(d, index);

// ---------- cost and the watchmaker's sheet ----------
/** Rough extra cost in US dollars [low, high] for the free-design work, before the finish level is applied: [part, [low, high], note]. */
export function detailCosts(d, x) {
  const out = [];
  if (d.caseTint) out.push(['Case colour', { cerakote: [60, 220], pvd: [120, 400], lacquer: [50, 200], anodised: [60, 250] }[d.caseTintKind] ?? [60, 220], `${low(CASE_TINT_KINDS[d.caseTintKind] ?? 'coating')}, ${nameOf(d.caseTint)}`]);
  const small = [['handTint', 'handTipTint', 'handLumeTint', 'secondsTint'], ['markerTint', 'lumeTint'], ['bezelTint'], ['chapterTint'], ['crownTint', 'pusherTint'], ['bridgeTint', 'rotorTint'], ['stitchTint', 'liningTint'], ['buckleTint']];
  const names = ['Hand colour', 'Marker colour', 'Bezel colour', 'Chapter ring colour', 'Crown colour', 'Movement colour', 'Strap colour work', 'Buckle colour'];
  const cost = [[20, 90], [30, 140], [60, 260], [30, 120], [30, 120], [120, 480], [10, 60], [30, 120]];
  small.forEach((keys, i) => { const on = keys.filter((k) => d[k]); if (on.length) out.push([names[i], cost[i], on.map((k) => `${TINTS[k].part} in ${nameOf(d[k])}`).join(', ')]); });
  for (const p of x.details ?? deriveDetails(d, x)) {
    if (p.kind === 'stones') { const s = p.stone ?? stoneOf(p.material), k = (p.sizeMm / 1.3) ** 2 * (p.cut === 'baguette' ? 4 : p.cut === 'princess' ? 1.6 : 1); out.push([`Stones, ${HOSTS[p.host]}`, [Math.round(p.n * s.price[0] * k + p.n * 4), Math.round(p.n * s.price[1] * k + p.n * 14)], `${p.n} × ${s.free ? p.material : s.name}, ${p.sizeMm} mm, set by hand`]); }
    else if (p.kind === 'inlay') { const s = inlayOf(p.material); out.push([`Inlays, ${HOSTS[p.host]}`, [Math.round(80 + p.n * s.price[0]), Math.round(300 + p.n * s.price[1])], `${p.n} × ${s.said || s.name} ${low(INLAY_SHAPES[p.shape])}, pockets milled and set`]); }
    else if (p.kind === 'figure') { const base = { printed: [60, 260], engraved: [90, 420], applied: [180, 800], enamel: [350, 1800], cutout: [220, 900] }[p.technique], k = (p.host === 'markers' ? 1 + p.n * 0.35 : p.host === 'bezel' ? 1 + p.n * 0.2 : p.full ? 2.2 : 1) * (p.figure === 'custom' ? 1.3 : 1); out.push([`Figure: ${detailName(p)}`, [Math.round(base[0] * k), Math.round(base[1] * k)], `${low(TECHNIQUES[p.technique].name)}, ${HOSTS[p.host]}`]); }
    else if (p.kind === 'sector') out.push([`Colour block, ${HOSTS[p.host]}`, p.host === 'bezel' ? [80, 350] : [40, 220], `${nameOf(p.colour)}`]);
    else if (p.kind === 'stripe') out.push([`Stripe, ${HOSTS[p.host]}`, p.host === 'strap' ? [25, 140] : [30, 160], `${nameOf(p.colour)}`]);
    else if (p.kind === 'art') out.push(['Dial artwork', { print: [120, 480], lacquer: [200, 900], enamel: [900, 4500], engraving: [300, 1600], relief: [600, 2800], laser: [150, 600], marquetry: [1200, 5000] }[p.technique] ?? [120, 480], `${ART_TECHNIQUES[p.technique]?.name ?? 'Pad print'}${p.subject ? `, “${p.subject}”` : ''}`]);
    else if (p.kind === 'text') out.push(['Dial text', [30, 140], `“${p.text}”`]);
    else if (p.kind === 'custom') out.push(['Custom element', [100, 900], `${p.text} (the watchmaker confirms the price)`]);
  }
  return out;
}
/** Rows for the watchmaker's sheet: [label, value]. Every free colour with its exact code, every detail with its measures, every text edit. */
export function detailRows(d, x) {
  const rows = [];
  for (const k of TINT_FIELDS) if (d[k]) rows.push([`Colour: ${TINTS[k].part}`, `${colourLabel(d[k])}, ${k === 'caseTint' ? low(CASE_TINT_KINDS[d.caseTintKind] ?? '') : TINTS[k].how}`]);
  for (const p of x.details ?? deriveDetails(d, x)) {
    const colours = p.items?.length && ['inlay', 'stones'].includes(p.kind) ? `; colours ${[...new Set(p.items.map((it) => it.colour))].slice(0, 8).map((h) => colourLabel(h)).join(', ')}` : p.colour ? `; colour ${colourLabel(p.colour)}` : '';
    const extra = p.host === 'flank' && p.seat ? `; seat ${p.seat} mm deep in a ${p.wall} mm wall` : p.kind === 'figure' && p.host === 'dial' ? `; centre ${Math.abs(p.items[0].x)} mm ${p.items[0].x < 0 ? 'left' : 'right'} and ${Math.abs(p.items[0].y)} mm ${p.items[0].y < 0 ? 'above' : 'below'} the dial centre` : '';
    rows.push([`Detail ${p.index + 1}`, `${describeDetail(p)}${colours}${extra}${p.figure === 'custom' ? '; vector drawing supplied' : ''}`]);
  }
  for (const t of textsOf(d)) if (t.removed || t.edited) rows.push([`Text: ${TEXT_LABEL[t.id].replace(/^the /, '')}`, t.removed ? `left off (standard: “${t.standard}”)` : `“${t.text}” instead of “${t.standard}”`]);
  return rows;
}

// ---------- drawing, flat (SVG, 1 unit = 1 mm) ----------
const hexT = (text) => [...String(text)].map((ch) => ch.codePointAt(0).toString(16)).join('-');
/** The attribute that carries a client's own words into a drawing as a text node (personalart.js fillUserText writes them in). */
export const userAttr = (text) => ` data-t="${hexT(text)}"`;
const INLAY_PATH = {
  teeth: 'M-.5-.5H.5L.2 .42Q0 .6-.2 .42Z', triangle: 'M-.5-.5H.5L0 .5Z', dot: 'M-.5 0a.5 .5 0 1 0 1 0a.5 .5 0 1 0-1 0Z', stud: 'M-.5 0a.5 .5 0 1 0 1 0a.5 .5 0 1 0-1 0Z', bar: 'M-.28-.5H.28V.5H-.28Z',
  scallop: 'M-.5-.5H.5A.5 .95 0 0 1-.5-.5Z', square: 'M-.5-.5H.5V.5H-.5Z', diamond: 'M0-.5L.5 0L0 .5L-.5 0Z',
};
export const inlayPath = (shape) => INLAY_PATH[shape] ?? INLAY_PATH.dot;
/** One stone as a definition for <use>, drawn by gems.js: every facet lit, in its setting. `metal` is { base, light, dark }. */
function stoneDef(id, cut, colour, seat, opaque, more = {}) {
  return gemDef(id, { cut, colour, stone: more.stone ?? (opaque ? 'onyx' : 'sapphire'), setting: more.setting ?? 'flush', seed: more.seed ?? seedOf(id), metal: more.metal ?? { base: mixHex(seat, '#ffffff', 0.45), dark: seat }, shadow: more.shadow });
}
function inlayDef(id, shape, colour, info, edge) {
  const path = inlayPath(shape), pearl = info.pearl ? `<path d="${path}" fill="#f7b8d8" opacity=".22"/><path d="${path}" fill="#9fe8e0" opacity=".16" transform="translate(.06 .08) scale(.8)"/>` : '';
  const fill = info.metal ? mixHex(colour, '#ffffff', 0.12) : colour;
  return `<g id="${id}"><path d="${path}" fill="${edge}" transform="scale(1.14)"/><path d="${path}" fill="${fill}"/>${pearl}<path d="${path}" fill="none" stroke="#fff" stroke-width=".07" opacity="${f(0.25 + info.gloss * 0.6)}" transform="translate(-.03 -.04) scale(.84)"/>${shape === 'stud' ? '<circle cx="-.14" cy="-.16" r=".14" fill="#fff" opacity=".7"/>' : ''}</g>`;
}
const useAt = (id, it, sx, sy) => `<use href="#${id}" transform="translate(${it.x} ${it.y}) rotate(${it.rot}) scale(${f(sx)} ${f(sy)})"/>`;
const arcPath = (r0, r1, from, to) => {
  const span = ((to - from + 360) % 360) || 360;
  if (span >= 359.9) return `M${f(-r1)} 0A${f(r1)} ${f(r1)} 0 1 1 ${f(r1)} 0A${f(r1)} ${f(r1)} 0 1 1 ${f(-r1)} 0Z${r0 > 0.01 ? `M${f(-r0)} 0A${f(r0)} ${f(r0)} 0 1 0 ${f(r0)} 0A${f(r0)} ${f(r0)} 0 1 0 ${f(-r0)} 0Z` : ''}`;
  const [ax, ay] = at(r1, from), [bx, by] = at(r1, from + span), [cx, cy] = at(r0, from + span), [dx, dy] = at(r0, from), big = span > 180 ? 1 : 0;
  return `M${f(ax)} ${f(ay)}A${f(r1)} ${f(r1)} 0 ${big} 1 ${f(bx)} ${f(by)}L${f(cx)} ${f(cy)}${r0 > 0.01 ? `A${f(r0)} ${f(r0)} 0 ${big} 0 ${f(dx)} ${f(dy)}` : ''}Z`;
};
/** The outline of a colour sector in mm, for either renderer. `R` is the radius its fractions are of. */
export const sectorPath = (p, R, R0 = 0) => arcPath(R0 + (R - R0) * p.r0, R0 + (R - R0) * p.r1, p.from, p.to === p.from ? p.from + 360 : p.to);
/** The colour a figure is made in when none was chosen: the marker metal for applied work, ink for print, the ground cut darker for engraving. */
export function figureInk(p, ctx) {
  if (p.colour) return p.colour;
  if (p.technique === 'applied') return ctx.applied ?? '#d5d8de';
  if (p.technique === 'engraved') return mixHex(ctx.ground ?? '#888888', lumaOf(ctx.ground ?? '#888888') > 0.5 ? '#000000' : '#ffffff', 0.55);
  if (p.technique === 'cutout') return ctx.under ?? '#17140f';
  return ctx.ink ?? '#eeeade';
}

/**
 * The details of this watch as SVG, one string per layer of the front drawing, in the order render.js lays them down:
 *  strap, case (flank, lugs, crown), bezel, dialUnder (colour blocks, stripes, full-dial art: under the markers),
 *  dialOver (figures, stones, text: over the markers, under the hands), top (schematic labels for custom elements).
 * ctx: { u (unique id prefix), metal: { base, light, dark }, applied, ink, dialBase, a, b, A, B, bA, bB, shape, bShape,
 *        strap: { lw, endW, lug, end, colour, topExtra }, clip (id of the dial clip path), fine }.
 */
export function detailLayers(d, x, ctx) {
  const out = { defs: '', strap: '', caseTop: '', bezel: '', dialUnder: '', dialOver: '', top: '', hours: new Set(), count: 0 };
  const list = x.details ?? [];
  if (!list.length) return out;
  const { u, a, b, A, bA } = ctx, seat = ctx.metal?.dark ?? '#333', made = new Map();
  const def = (key, make) => { if (!made.has(key)) { const id = `${u}x${made.size}`; made.set(key, id); out.defs += make(id); } return made.get(key); };
  for (const p of list) {
    if (!p.n && p.kind !== 'sector') continue;
    out.count += p.items.length;
    const layer = p.host === 'strap' ? 'strap' : ['flank', 'lugs', 'crown'].includes(p.host) ? 'caseTop' : p.host === 'bezel' ? 'bezel' : 'dialOver';
    let s = '';
    if (p.kind === 'stones') {
      const st = p.stone ?? stoneOf(p.material);
      // gems.js: each stone drawn facet by facet in its setting. Few stones are each their own; a long run of brilliants shares a handful of drawings.
      const hostMetal = ctx.metal ?? { base: seat }, shared = p.items.length > 36 && !CUTS[p.cut]?.step, aspect = CUTS[p.cut]?.aspect ?? 1, packed = p.host === 'bezel' || p.host === 'dial' || p.host === 'flank';
      // gems.js: seen from above, a stone on the case side shows on the shoulder of the case: drawn wholly inside the metal, never hanging over its edge
      const inward = (it) => { if (p.host !== 'flank') return [it.x, it.y]; const k = Math.max(0, it.w * 0.62 + 0.3 - 0.62), r = (it.rot * Math.PI) / 180; return [f(it.x - Math.sin(r) * k), f(it.y + Math.cos(r) * k)]; };
      for (const it0 of p.items) {
        const [ix, iy] = inward(it0), it = ix === it0.x && iy === it0.y ? it0 : { ...it0, x: ix, y: iy };
        const stone = it.stone ? opticsOf(it.stone, it.colour) : opticsOf(p.material, it.colour), seed = seedOf(`${p.index}:${it.i}:${it.colour}`);
        const long = p.cut === 'baguette' && p.host !== 'markers' ? Math.max(it.h, it.w) : 0; // a baguette on a ring fills the band it sits in
        const w = aspect > 1.2 && !long ? it.w / Math.sqrt(aspect) : it.w; // a long stone of "2 mm" has the face of a 2 mm round one
        if (shared) { const id = def(`g${p.cut}${it.colour}${p.setting}${seed % 3}`, (i) => stoneDef(i, p.cut, it.colour, seat, false, { stone, setting: p.setting, seed, metal: hostMetal, shadow: !packed })); s += `<use href="#${id}" transform="translate(${it.x} ${it.y})${aspect > 1.2 ? ` rotate(${it.rot})` : ''} scale(${f(w)})"/>`; }
        else s += gemSvg({ id: `${u}g${p.index}_${it.i}`, cut: p.cut, colour: it.colour, stone, w, l: long, rot: it.rot, seed, setting: p.setting, metal: hostMetal, shadow: !packed, attrs: `transform="translate(${it.x} ${it.y})"` });
      }
      if (p.host === 'markers') for (const it of p.items) out.hours.add(it.hour);
    } else if (p.kind === 'inlay') {
      const info = inlayOf(p.material);
      for (const it of p.items) {
        const id = def(`i${p.shape}${it.colour}${info.name}`, (i) => inlayDef(i, p.shape, it.colour, info, seat));
        s += useAt(id, it, it.w, ['dot', 'stud', 'square', 'diamond'].includes(p.shape) ? it.w : it.h);
      }
    } else if (p.kind === 'figure' && ['dial', 'markers', 'bezel'].includes(p.host)) {
      const ground = p.host === 'bezel' ? ctx.metal?.base : ctx.dialBase;
      const ink = figureInk(p, { applied: ctx.applied, ink: ctx.ink, ground, under: ctx.skel ? '#17140f' : '#0d0d10' });
      const lineW = clamp(p.sizeMm * 0.028, TECHNIQUES[p.technique].minLine, 0.5);
      const flat = p.technique === 'printed' || p.technique === 'enamel' || p.technique === 'cutout';
      const g = figureSvg(p, { id: `${u}f${p.index}`, size: p.sizeMm, ink, treatment: p.treatment, w: lineW, flat, light: p.technique === 'engraved' ? '#000000' : '#ffffff', shadow: p.technique === 'engraved' ? '#ffffff' : '#000000' });
      out.defs += g.defs;
      const body = p.items.map((it) => g.svg(it.x, it.y, it.rot)).join('');
      // a full-dial artwork lies under the markers; an emblem or a marker figure over them
      if (p.host === 'dial' && p.full) { out.dialUnder += `<g data-detail="${p.index}" opacity="${p.treatment === 'line' ? 0.9 : 0.96}">${body}</g>`; continue; }
      s += body;
      if (p.host === 'markers') for (const it of p.items) out.hours.add(it.hour);
    } else if (p.kind === 'art') {
      const it = p.items[0], k = Math.max(it.w, it.h) / 2, clipId = `${u}a${p.index}`;
      out.defs += `<clipPath id="${clipId}">${p.round ? `<circle cx="${it.x}" cy="${it.y}" r="${f(it.w / 2)}"/>` : `<rect x="${f(it.x - it.w / 2)}" y="${f(it.y - it.h / 2)}" width="${it.w}" height="${it.h}"/>`}</clipPath>`;
      const turn = it.rot ? ` transform="rotate(${it.rot} ${it.x} ${it.y})"` : '';
      const tone = p.tone || mixHex(ctx.dialBase ?? '#888888', lumaOf(ctx.dialBase ?? '#888888') > 0.5 ? '#000000' : '#ffffff', 0.22);
      // an <image> may only carry a checked data URL or the server's own artwork address (cleanDetail), a <path> only checked path data
      const n = p.nudge, moved = n ? ` transform="translate(${f(it.x + n.dx)} ${f(it.y + n.dy)}) rotate(${n.turn}) scale(${n.k}) translate(${f(-it.x)} ${f(-it.y)})"` : '';
      const picture = p.image ? `<image href="${p.image}" x="${f(it.x - it.w / 2)}" y="${f(it.y - it.h / 2)}" width="${it.w}" height="${it.h}" preserveAspectRatio="xMidYMid slice"${moved}/>` : '';
      // what the artwork stays off is cut out of it, in mm
      const far = f(2 * Math.max(a, b) + 4);
      const holes = (p.keep ?? []).map((q) => (q.k === 'c' ? `<circle cx="${q.x}" cy="${q.y}" r="${q.r}"/>` : q.k === 'r' ? `<rect x="${f(q.x - q.w / 2)}" y="${f(q.y - q.h / 2)}" width="${q.w}" height="${q.h}" rx=".5"/>` : `<path fill-rule="evenodd" d="M${-far} ${-far}H${far}V${far}H${-far}ZM${q.r} 0A${q.r} ${q.r} 0 1 0 ${-q.r} 0A${q.r} ${q.r} 0 1 0 ${q.r} 0Z"/>`)).join('');
      if (p.image && p.ink) {
        // a line artwork: the picture's dark line becomes a mask, and the dial is cut with it. The lit lip of each cut is the same line a hair lower and to the right.
        const mask = `${u}am${p.index}`, inv = `${u}ai${p.index}`;
        out.defs += `<filter id="${inv}" x="0" y="0" width="1" height="1" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="-.39 -.76 -.15 0 1.22 -.39 -.76 -.15 0 1.22 -.39 -.76 -.15 0 1.22 0 0 0 1 0"/></filter>`
          + `<mask id="${mask}" maskUnits="userSpaceOnUse" x="${-far}" y="${-far}" width="${f(2 * far)}" height="${f(2 * far)}" mask-type="luminance"><g filter="url(#${inv})">${picture}</g><g fill="#000">${holes}</g></mask>`;
        const ground = ctx.dialBase ?? '#888888', gl = lumaOf(ground), step = clamp((p.depth ?? 0.08) * 0.55, 0.025, 0.12);
        const sheet = (fill, alpha, dx = 0, dy = 0) => `<rect x="${-far}" y="${-far}" width="${f(2 * far)}" height="${f(2 * far)}" fill="${fill}" opacity="${f(alpha)}" mask="url(#${mask})"${dx || dy ? ` transform="translate(${f(dx)} ${f(dy)})"` : ''}/>`;
        const cut = p.ink === 'relief'
          ? sheet('#000000', 0.5, step, step * 1.2) + sheet('#ffffff', gl > 0.6 ? 0.9 : 0.6, -step, -step * 1.2) + sheet(mixHex(ground, gl > 0.5 ? '#000000' : '#ffffff', 0.1), 1)
          : p.ink === 'light' ? sheet('#000000', 0.55, step, step * 1.2) + sheet(p.tone || mixHex(ground, '#ffffff', 0.86), 1)
            : sheet('#ffffff', gl > 0.6 ? 0.85 : 0.4, step, step * 1.2) + sheet(p.tone || mixHex(ground, '#000000', 0.84), 1);
        out.dialUnder += `<g data-detail="${p.index}" data-art="1" data-ink="${p.ink}" clip-path="url(#${clipId})" opacity="${p.opacity}"${turn}>${cut}</g>`;
        if (p.outline || p.legible?.ok === false) out.legibility = true;
        continue;
      }
      let own = picture;
      if (p.image && holes) { const mask = `${u}am${p.index}`; out.defs += `<mask id="${mask}" maskUnits="userSpaceOnUse" x="${-far}" y="${-far}" width="${f(2 * far)}" height="${f(2 * far)}"><rect x="${-far}" y="${-far}" width="${f(2 * far)}" height="${f(2 * far)}" fill="#fff"/><g fill="#000">${holes}</g></mask>`; own = `<g mask="url(#${mask})">${picture}</g>`; }
      const body = p.image ? own
        : `<path d="${p.art}" fill="${tone}" fill-rule="evenodd" transform="translate(${it.x} ${it.y}) scale(${f(k)})"/>`;
      out.dialUnder += `<g data-detail="${p.index}" data-art="1" clip-path="url(#${clipId})" opacity="${p.opacity}"${turn}>${body}</g>`;
      if (p.outline || p.legible?.ok === false) out.legibility = true; // render.js may outline markers and hands when this is set
      continue;
    } else if (p.kind === 'sector') {
      const path = p.host === 'bezel' ? sectorPath(p, bA, a + 0.32) : sectorPath(p, Math.hypot(a, b) + 1);
      const paint = `<path d="${path}" fill="${p.colour}" fill-rule="evenodd"${p.host === 'bezel' ? ' opacity=".94"' : ''}/><path d="${path}" fill="none" stroke="#000" stroke-width=".08" opacity=".35" fill-rule="evenodd"/>`;
      if (p.host === 'bezel') out.bezel += `<g data-detail="${p.index}">${paint}<path d="${sectorPath({ ...p, r0: 0.15, r1: 0.3 }, bA, a + 0.32)}" fill="#fff" opacity=".16"/></g>`;
      else out.dialUnder += `<g data-detail="${p.index}">${paint}</g>`;
      continue;
    } else if (p.kind === 'stripe' && p.host === 'dial') {
      const far = Math.hypot(a, b) + 2, w = p.sizeMm, gap = w * 1.6;
      let bars = '';
      for (let i = 0; i < p.n; i++) bars += `<rect x="${f((p.x ?? 0) + (i - (p.n - 1) / 2) * gap - w / 2)}" y="${f(-far)}" width="${f(w)}" height="${f(2 * far)}" fill="${p.colour}"/>`;
      out.dialUnder += `<g data-detail="${p.index}" transform="rotate(${p.angle})">${bars}</g>`;
      continue;
    } else if (p.kind === 'stripe' && p.host === 'strap') {
      const S = ctx.strap, w = p.sizeMm, gap = w * 1.7;
      let bars = '';
      for (let i = 0; i < p.n; i++) bars += `<rect x="${f((i - (p.n - 1) / 2) * gap - w / 2)}" y="-60" width="${f(w)}" height="120" fill="${p.colour}"/>`;
      out.strap += `<g data-detail="${p.index}" clip-path="url(#${u}xs)" opacity=".93">${bars}</g>`;
      if (!out.defs.includes(`${u}xs"`)) out.defs += `<clipPath id="${u}xs"><path d="${S.path}"/><path d="${S.path}" transform="translate(0 ${f(-(S.topExtra ?? 0))}) scale(1 -1)"/></clipPath>`;
      continue;
    } else if (p.kind === 'text') {
      const it = p.items[0], ink = p.colour || ctx.ink;
      s += `<text x="${it.x}" y="${it.y}" transform="rotate(${it.rot} ${it.x} ${it.y})" fill="${ink}" font-size="${f(p.sizeMm / 0.7)}" font-family="'Hanken Grotesk', Futura, sans-serif" font-weight="500" letter-spacing=".08" text-anchor="middle" dominant-baseline="central" data-t="${hexT(p.text)}"></text>`;
    } else if (p.kind === 'custom') {
      const it = p.items[0], side = it.x >= 0 ? 1 : -1, lx = f(it.x + side * 5), ly = f(it.y - 4);
      out.top += `<g data-detail="${p.index}" data-schematic="1"><circle cx="${it.x}" cy="${it.y}" r="1.5" fill="#f2c81e" fill-opacity=".25" stroke="#f2c81e" stroke-width=".22" stroke-dasharray=".6 .4"/><path d="M${it.x} ${it.y}L${lx} ${ly}" stroke="#f2c81e" stroke-width=".16"/><rect x="${f(side > 0 ? lx : lx - 20)}" y="${f(ly - 1.5)}" width="20" height="3" rx=".5" fill="#17140f" fill-opacity=".86" stroke="#f2c81e" stroke-width=".12"/><text x="${f(side > 0 ? lx + 0.7 : lx - 19.3)}" y="${f(ly + 0.48)}" fill="#f6efe0" font-size="1.35" font-family="'Hanken Grotesk', Futura, sans-serif" textLength="18.6" lengthAdjust="spacingAndGlyphs" data-t="${hexT(`Custom: ${p.text}`.slice(0, 44))}"></text></g>`;
      continue;
    } else continue;
    out[layer] += `<g data-detail="${p.index}">${s}</g>`;
  }
  return out;
}

/** The figure cut in the back or the rotor, for the Back view. ctx: { u, ink, lip }. Returns { defs, svg }. */
export function backDetails(d, x, ctx, host = 'back') {
  let defs = '', svg = '';
  for (const p of x.details ?? []) {
    if (p.host !== host || !p.n) continue;
    if (p.kind === 'figure') {
      const g = figureSvg(p, { id: `${ctx.u}bf${p.index}`, size: p.sizeMm, ink: p.colour || ctx.ink, treatment: p.treatment, w: clamp(p.sizeMm * 0.028, 0.1, 0.5), light: ctx.lip ?? '#ffffff', shadow: '#000000', flat: p.technique !== 'applied' });
      defs += g.defs; svg += `<g data-detail="${p.index}">${g.svg(p.items[0].x, p.items[0].y, p.items[0].rot)}</g>`;
    } else if (p.kind === 'custom') {
      svg += `<g data-detail="${p.index}" data-schematic="1"><circle r="1.6" fill="none" stroke="#f2c81e" stroke-width=".22" stroke-dasharray=".6 .4"/><text y="3.4" fill="#f2c81e" font-size="1.3" text-anchor="middle" font-family="'Hanken Grotesk', Futura, sans-serif" data-t="${hexT(`Custom: ${p.text}`.slice(0, 40))}"></text></g>`;
    }
  }
  return { defs, svg };
}

/** The design as the drawings read it: every free colour written over the catalogue tone it replaces. The engine never sees this copy. */
export function drawnView(d) {
  const v = { ...d };
  if (d.handTint) v.handColor = d.handTint;
  if (d.markerTint) v.markerColor = d.markerTint;
  if (d.chapterTint) v.chapterColor = d.chapterTint;
  if (d.bridgeTint) v.bridgeColor = d.bridgeTint;
  if (d.lumeTint && d.lume !== 'none') v.lume = d.lumeTint;
  if (d.bezelTint && ['dive', 'gmt', 'tachymeter'].includes(d.bezel)) v.bezelColor = d.bezelTint;
  return v;
}
/** A table of catalogue tones that also answers a '#rrggbb' key with that colour itself. */
export const openTones = (table) => new Proxy(table, { get: (t, k) => (typeof k === 'string' && isHex(k) ? k : t[k]), has: (t, k) => (typeof k === 'string' && isHex(k)) || k in t });

/** Field names in plain words, for "what changed". */
export const FLEX_LABELS = {
  details: 'details', texts: 'printed texts', caseTintKind: 'case colour coating',
  ...Object.fromEntries(TINT_FIELDS.map((k) => [k, `${TINTS[k].part} colour`])),
};
/** A free-design value in plain words, or null when the field is not one of these. */
export function flexValue(key, v, d) {
  if (TINT_FIELDS.includes(key)) return v ? nameOf(v) : 'as the catalogue has it';
  if (key === 'caseTintKind') return CASE_TINT_KINDS[v] ?? String(v);
  if (key === 'details') { const list = readDetails(v); return list.length ? list.map((m) => describeDetail({ ...m, n: m.count })).join('; ') : 'none'; }
  if (key === 'texts') { const o = readTexts(v), ids = Object.keys(o); return ids.length ? ids.map((id) => (o[id] ? `${TEXT_LABEL[id]} reads “${o[id]}”` : `${TEXT_LABEL[id]} removed`)).join('; ') : 'all standard'; }
  void d;
  return null;
}
/** What differs between two details lists, in plain words: { from, to }. */
export function detailsDiff(before, after, xAfter) {
  const was = readDetails(before), now = xAfter?.details ?? readDetails(after).map((m) => ({ ...m, n: m.count }));
  const key = (m) => JSON.stringify(cleanDetail(m));
  const gone = was.filter((m) => !now.some((n) => key(n) === key(m))), come = now.filter((n) => !was.some((m) => key(m) === key(n)));
  return { from: gone.map((m) => describeDetail({ ...m, n: m.count })).join('; ') || 'none', to: come.map((p) => describeDetail(p)).join('; ') || (gone.length ? 'removed' : 'none') };
}

/**
 * What the side of the case carries, for the side elevations (personalart.js renderSides): a row of inlays or stones
 * hanging from the top edge of the flat band. ctx: { u, half (half the length of this elevation), y0, y1 (the band), skip: [[x, r]] }.
 */
export function sideDetails(d, x, ctx) {
  let defs = '', svg = '';
  const seat = '#2a2b30';
  // the left side is the one elevation that is asked for with nothing to skip: words engraved there (drawn at its middle) keep their stretch clear
  const skips = [...(ctx.skip ?? []), ...((ctx.skip ?? []).length ? [] : (x.personal?.marks ?? []).filter((q) => q.ok && q.place === 'flank').map((q) => [0, q.w / 2 + 0.3]))];
  for (const p of x.details ?? []) {
    if (p.host !== 'flank' || !p.n || !['inlay', 'stones'].includes(p.kind)) continue;
    const w = p.sizeMm, band = ctx.y1 - ctx.y0, stone = p.kind === 'stones';
    const tall = stone ? Math.min(w, band - 0.2) : Math.min(p.tall ?? w * 1.4, band - 0.15), wide = stone ? tall : w;
    const pitch = wide * (stone ? 1.15 : ['teeth', 'triangle', 'scallop'].includes(p.shape) ? 1.2 : 1.8), room = 2 * (ctx.half - 1.6);
    const n = Math.max(1, Math.floor(room / pitch)), made = new Map();
    let k = 0, row = '';
    for (let i = 0; i < n; i++) {
      const px = -room / 2 + (i + 0.5) * (room / n);
      if (skips.some(([sx, r]) => Math.abs(px - sx) < r + wide / 2 + 0.3)) continue;
      const colour = colourAt(p, k++, n), key = `${colour}`;
      if (!made.has(key)) { const id = `${ctx.u}sd${p.index}_${made.size}`; made.set(key, id); defs += stone ? stoneDef(id, p.cut, colour, seat, (p.stone ?? stoneOf(p.material)).opaque, { stone: opticsOf(p.material, colour), setting: 'flush', shadow: false }) : inlayDef(id, p.shape, colour, inlayOf(p.material), seat); }
      row += `<use href="#${made.get(key)}" transform="translate(${f(px)} ${f(ctx.y0 + (stone ? band / 2 : tall / 2 + 0.08))}) scale(${f(wide)} ${f(tall)})"/>`;
    }
    svg += `<g data-detail="${p.index}">${row}</g>`;
  }
  return { defs, svg };
}
