// The parts of a watch as the client meets them: what each part decides, which choices to show first,
// what the engine says about each choice, and the panel that lists them. No state lives here; the studio owns it.
import { CASE_MATERIALS, CALIBERS, BEZELS, GEMS, OPTIONS, WR, LUG_WIDTHS, GEM_SIZES, RANGES, DIAL_ART } from '../catalog.js';
import { normalize, autofix, validate, derive, settle } from '../engine.js';
import { readMarks } from '../personal.js';
import { renderTop, PART_KEYS, partFields, partAnchor } from '../render.js';
import { LOCKS, PARTS } from '../designer.js';
import { estimate, deltaOf, deltaText } from '../guide.js';
import { RUNS, EXTRAS, runOf, extraOf, movementWords, calibreFacts, buyerNotes, originLabel, shownAs, NOT_SHOWN_CLIENT } from '../guide.js';
import { markerMakeOf, dateHour, isElectric, LEATHERS } from '../catalog.js';
import { buckleOf, buckleWidthOf } from '../catalog.js';
import { renderStrapFlat } from '../buckleart.js';
import { buckleLabel } from '../render.js';
import { KNOWHOW } from '../knowhow.js';
export { movementWords };
import { el, svg } from './dom.js';
import { freeEntries } from './free.js';
import { subdialEntries } from './subdialpanel.js'; // small dials: listed, opened by a click on one, added and removed
import { colourName } from './spec.js';

export const PART_NAMES = { case: 'Case', bezel: 'Bezel', dial: 'Dial', markers: 'Markers', hands: 'Hands', crystal: 'Crystal', crown: 'Crown', strap: 'Strap', buckle: 'Buckle', movement: 'Movement' };
export const partName = (key) => PART_NAMES[key] ?? key;
/** "the hands", for a sentence. */
export const partNoun = (key) => `the ${partName(key).toLowerCase()}`;
const SHOWN = 5; // choices shown before "More"
const cap = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);

/** The lock names (designer.js LOCKS) that belong to a part, and the idea lists (PARTS) it has. */
export const lockNames = (key) => Object.keys(LOCKS).filter((name) => LOCKS[name].every((f) => partFields(key).includes(f)));
export const ideaNames = (key) => Object.keys(PARTS).filter((name) => partFields(key).includes(PARTS[name].key));
export const isKept = (key, locks) => { const names = lockNames(key); return names.length > 0 && names.every((n) => locks.includes(n)); };
const fieldKept = (field, locks) => locks.some((name) => LOCKS[name]?.includes(field));

// ---------- colour: neighbours of the colour the watch already has ----------
const HEX = /^#[0-9a-f]{6}$/i;
const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const gam = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
function toLch(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => lin(parseInt(hex.slice(i, i + 2), 16) / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [L, Math.hypot(A, B), (Math.atan2(B, A) * 180 / Math.PI + 360) % 360];
}
function fromLch(L, C, H) {
  for (let c = C; ; c -= 0.01) { // bring the colour inside what a screen can show
    const a = c * Math.cos(H * Math.PI / 180), b = c * Math.sin(H * Math.PI / 180);
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
    const rgb = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
    if (c <= 0 || rgb.every((v) => v >= -0.002 && v <= 1.002)) return `#${rgb.map((v) => Math.round(Math.min(1, Math.max(0, gam(Math.min(1, Math.max(0, v))))) * 255).toString(16).padStart(2, '0')).join('')}`;
  }
}
/** A plain family name for a colour: "green", "navy", "cream". */
export function family(hex) {
  const [L, C, H] = toLch(hex);
  if (C < 0.035) return L > 0.9 ? 'white' : L > 0.78 ? 'silver' : L < 0.3 ? 'black' : 'grey';
  if (L > 0.88 && C < 0.08) return 'cream';
  if (H < 20 || H >= 345) return L < 0.45 ? 'burgundy' : C < 0.1 ? 'rose' : 'red';
  if (H < 75) return L < 0.62 ? 'brown' : C < 0.1 ? 'tan' : 'orange';
  if (H < 110) return L < 0.6 ? 'olive' : 'gold';
  if (H < 170) return 'green';
  if (H < 215) return 'teal';
  if (H < 285) return L < 0.4 ? 'navy' : 'blue';
  return 'purple';
}
const toward = (h, target, by) => { const d = ((target - h + 540) % 360) - 180; return (h + Math.sign(d) * Math.min(Math.abs(d), by) + 360) % 360; };
/** At most five neighbours of a colour, each a small step away, each with a plain name. */
export function neighbours(hex) {
  if (!HEX.test(hex)) return [];
  const [L, C, H] = toLch(hex), name = family(hex), grey = C < 0.035;
  const steps = [
    ['Lighter', Math.min(0.97, L + 0.09), C, H], ['Deeper', Math.max(0.12, L - 0.09), C, H],
    ['Warmer', L, Math.max(C, 0.035), grey ? 70 : toward(H, 60, 22)], ['Cooler', L, Math.max(C, 0.03), grey ? 250 : toward(H, 250, 22)],
    grey ? ['Richer', L, 0.07, 150] : ['Softer', L, C * 0.5, H],
  ];
  const out = [];
  for (const [word, l, c, h] of steps) {
    const value = fromLch(l, c, h);
    if (value === hex.toLowerCase() || out.some((o) => o.value === value)) continue;
    out.push({ value, color: value, name: `${word} ${name}` });
  }
  return out;
}
const HAND_TONES = { silver: '#dfe2e8', gold: '#d9b565', black: '#1d1d22', blued: '#27479c', white: '#f4f2ea', 'blue-painted': '#2f62c8' }; // as drawn by render.js
const INK = { silver: '#dfe2e8', gilt: '#d9b565', gold: '#d9b565', rose: '#d49a7a', rhodium: '#d5d7db', black: '#1d1d22', white: '#f4f2ea', blue: '#27479c', blued: '#27479c', green: '#0f4330' };
const BEZEL_INK = { black: '#0e0f12', blue: '#13306a', green: '#0f4330' };
const WARM = ['gold-yellow', 'gold-rose', 'bronze'];
const METAL_BAND = ['bracelet', 'milanese'];

/** At most three colours that suit the rest of this watch, each with the reason in its name. */
function goesWith(field, d) {
  const warm = WARM.includes(d.caseMaterial), metal = CASE_MATERIALS[d.caseMaterial].name.replace(/^\S+ /, '');
  const list = [];
  if (field === 'dialColor') {
    if (d.handColor === 'blued') list.push(['#f3efe4', 'Ivory, to show the blued hands']);
    if (d.handColor === 'gold') list.push(['#101a33', 'Midnight blue, behind gilt hands']);
    list.push(...(warm ? [['#20452f', `Deep green, with ${metal}`], ['#1c3a63', `Navy, against ${metal}`], ['#f3efe4', `Ivory, with ${metal}`]]
      : [['#101114', `Black, with ${metal}`], ['#1c3a63', `Navy, with ${metal}`], ['#7fb7b2', `Ice blue, with ${metal}`]]));
  } else if (field === 'strapColor') {
    const [L, C, H] = toLch(d.dialColor);
    if (C > 0.04) list.push([fromLch(Math.min(L, 0.34), Math.min(C, 0.09), H), `${cap(family(d.dialColor))}, to match the dial`]);
    list.push(...(warm ? [['#5a3a26', `Brown, with ${metal}`], ['#1b1b1d', 'Black, the classic']] : [['#1b1b1d', 'Black, the classic'], ['#1f3150', `Navy, with ${metal}`], ['#9a6b43', 'Tan, for contrast']]));
  }
  const seen = new Set([String(d[field]).toLowerCase()]);
  return list.filter(([value]) => !seen.has(value) && seen.add(value)).slice(0, 3).map(([value, name]) => ({ value, color: value, name }));
}

// ---------- what each part decides ----------
const opts = (field, color) => () => Object.entries(OPTIONS[field] ?? {}).map(([value, name]) => ({ value, name, ...(color && { color: color(value) }) }));
const metalFirst = ['steel-316l', 'gold-yellow', 'gold-rose', 'titanium-5', 'platinum', 'bronze'];
const sizes = () => { const [lo, hi] = RANGES.caseDiameter; return [34, 36, 38, 40, 42, 44, 46, 47, 48].filter((v) => v >= lo && v <= hi); };
const skeleton = (d) => d.dialFinish === 'skeleton';
const scaled = (d) => ['dive', 'gmt', 'tachymeter'].includes(d.bezel);
const leather = (d) => !METAL_BAND.includes(d.strap);
/** The same choices, each with a few plain words under its name. */
const hinted = (list, hints) => (d) => list(d).map((o) => ({ ...o, hint: hints[o.value] }));
const HINTS = {
  crystal: { sapphire: 'Hardest. Almost never scratches.', mineral: 'Tough, but can scratch.', acrylic: 'Vintage look. Scratches polish out.' },
  crystalShape: { flat: 'Level with the case.', domed: 'Gently curved.', box: 'Raised, vintage step.' },
  arCoating: { none: 'Shows reflections.', inside: 'Fewer reflections.', both: 'Clearest view. Can mark.' },
  crown: { 'push-pull': 'Simple. Pull to set.', 'screw-down': 'Screws shut. Better in water.' },
  crownStyle: { knurled: 'Fine grip lines.', onion: 'Round and ribbed.', cabochon: 'Tipped with a stone.', conical: 'Large, easy to grip.' },
  bezel: { smooth: 'Plain polished ring.', dive: 'Turns to time a dive.', gmt: 'Shows a second time zone.', tachymeter: 'A scale to measure speed.', fluted: 'Fine ridges that catch light.', gemset: 'A ring of stones.', stepped: 'A two-level ring.', coin: 'A fine notched edge.' },
  gemSetting: { bezel: 'Round stones on the ring.', baguette: 'Long cut stones on the ring.', indices: 'A stone at each hour.', pave: 'Stones cover the dial.' },
  coating: { none: 'The bare metal.', 'dlc-black': 'Hard black coating.', 'pvd-gold': 'Gold colour over the metal.' },
  caseFinish: { brushed: 'Soft, fine lines.', polished: 'Shines like a mirror.', mixed: 'Soft and shiny surfaces.', beadblast: 'Flat, no shine.' },
  lugStyle: { classic: 'Straight arms.', teardrop: 'Rounded, vintage arms.', wire: 'Thin wire loops.', integrated: 'Strap flows from the case.' },
  waterResistance: { 30: 'Rain and splashes.', 50: 'Washing hands.', 100: 'Swimming.', 200: 'Diving.', 300: 'Deep diving.' },
  caseback: { solid: 'Closed metal back.', display: 'Glass back. See inside.' },
  quality: { standard: 'Clean machine finish.', fine: 'Hand-finished details.', haute: 'Finished by hand throughout.' },
};

/**
 * kind: 'metal' and 'tone' are round colour choices from a finite list; 'colour' is a free colour (current, neighbours, suggestions, any);
 * 'look' is a round picture of the watch with that choice; 'text' a word; 'list' a word with a line under it; 'size' a stepper with common sizes.
 * `main` rows are shown at once, the others under "More details". `view` says what a picture shows: the face, the part, the strap or the whole watch.
 */
const DECISIONS = {
  case: [
    { field: 'caseShape', label: 'Shape', kind: 'look', view: 'whole', main: true, options: opts('caseShape') },
    { field: 'caseMaterial', label: 'Metal', kind: 'metal', main: true, options: () => [...metalFirst, ...Object.keys(CASE_MATERIALS).filter((k) => !metalFirst.includes(k))].filter((k) => CASE_MATERIALS[k]).map((value) => ({ value, name: CASE_MATERIALS[value].name, color: CASE_MATERIALS[value].color })) },
    { field: 'caseDiameter', label: 'Size', kind: 'size', main: true, unit: 'mm', range: () => RANGES.caseDiameter, common: sizes },
    { field: 'caseFinish', label: 'Finish', kind: 'text', options: hinted(opts('caseFinish'), HINTS.caseFinish) },
    { field: 'coating', label: 'Coating', kind: 'tone', options: hinted((d) => [{ value: 'none', name: 'Uncoated', color: CASE_MATERIALS[d.caseMaterial].color }, { value: 'dlc-black', name: 'Black DLC', color: '#1b1c1f' }, { value: 'pvd-gold', name: 'Gold-tone PVD', color: '#d9b45b' }, { value: 'pvd-rose', name: 'Rose-tone PVD', color: '#d39c82' }], HINTS.coating) },
    { field: 'lugStyle', label: 'Lugs', about: 'The arms that hold the strap.', kind: 'look', view: 'whole', options: hinted(opts('lugStyle'), HINTS.lugStyle) },
    { field: 'lugLength', label: 'Lug length', kind: 'text', options: opts('lugLength') },
    { field: 'waterResistance', label: 'Water resistance', kind: 'text', options: hinted(() => Object.keys(WR).map((value) => ({ value: Number(value), name: `${value} m` })), HINTS.waterResistance) },
    { field: 'caseback', label: 'Back', kind: 'text', options: hinted(opts('caseback'), HINTS.caseback) },
    { field: 'engravingMotif', label: 'Engraving', kind: 'text', options: opts('engravingMotif') },
    { field: 'engravingOn', label: 'Engraved on', kind: 'text', when: (d) => d.engravingMotif !== 'none', options: opts('engravingOn') },
  ],
  bezel: [
    { field: 'bezel', label: 'Style', kind: 'look', view: 'face', main: true, options: hinted(() => Object.entries(BEZELS).map(([value, b]) => ({ value, name: b.name })), HINTS.bezel) },
    { field: 'bezelColor', label: 'Insert colour', kind: 'tone', main: true, when: scaled, options: (d) => Object.entries(OPTIONS.bezelColor).map(([value, name]) => ({ value, name, color: BEZEL_INK[value] ?? CASE_MATERIALS[d.caseMaterial].color })) },
    { field: 'gem', label: 'Stones', kind: 'tone', main: true, options: () => Object.entries(GEMS).map(([value, g]) => ({ value, name: g.name, color: g.color ?? null })) },
    { field: 'gemSetting', label: 'Setting', kind: 'look', view: 'face', when: (d) => d.gem !== 'none', options: hinted(opts('gemSetting'), HINTS.gemSetting) },
    { field: 'gemSize', label: 'Stone size', kind: 'text', when: (d) => d.gem !== 'none', options: () => GEM_SIZES.map((value) => ({ value, name: `${value} mm` })) },
  ],
  dial: [
    { field: 'dialFinish', label: 'Finish', kind: 'look', view: 'face', main: true, options: opts('dialFinish') },
    { field: 'dialColor', label: 'Colour', kind: 'colour', main: true, when: (d) => !skeleton(d) },
    { field: 'bridgeColor', label: 'Bridges', kind: 'tone', main: true, when: skeleton, options: opts('bridgeColor', (v) => INK[v]) },
    { field: 'bridgeStyle', label: 'Bridge work', kind: 'look', view: 'face', main: true, when: skeleton, options: opts('bridgeStyle') },
    { field: 'dialArt', label: 'Pattern', kind: 'look', view: 'face', when: (d) => Boolean(DIAL_ART[d.dialFinish]), options: (d) => ['classic', ...(DIAL_ART[d.dialFinish] ?? [])].map((value) => ({ value, name: OPTIONS.dialArt[value] })) },
    { field: 'dialLayout', label: 'Layout', kind: 'look', view: 'face', when: (d) => !skeleton(d), options: opts('dialLayout') },
    { field: 'dateWindow', label: 'Date', kind: 'text', when: (d) => Boolean(CALIBERS[d.caliber]?.datePos), options: () => [{ value: true, name: 'Date window' }, { value: false, name: 'No date' }] },
    { field: 'bridgeFinish', label: 'Bridge finish', kind: 'text', when: skeleton, options: opts('bridgeFinish') },
    { field: 'chapterRing', label: 'Chapter ring', kind: 'look', view: 'face', when: skeleton, options: opts('chapterRing') },
    { field: 'chapterColor', label: 'Ring colour', kind: 'tone', when: (d) => skeleton(d) && d.chapterRing !== 'none', options: opts('chapterColor', (v) => INK[v]) },
  ],
  markers: [
    { field: 'markers', label: 'Style', kind: 'look', view: 'face', main: true, options: opts('markers') },
    { field: 'markerColor', label: 'Colour', kind: 'tone', main: true, options: (d) => Object.entries(OPTIONS.markerColor).map(([value, name]) => ({ value, name, color: value === 'auto' ? HAND_TONES[d.handColor] : INK[value] })) },
    { field: 'lume', label: 'Glow in the dark', kind: 'tone', options: () => [{ value: 'none', name: 'No lume', color: null }, { value: 'c3', name: 'Super-LumiNova C3 (green glow)', color: '#dcecc0' }, { value: 'bgw9', name: 'Super-LumiNova BGW9 (blue glow)', color: '#d5f0f4' }, { value: 'cream', name: OPTIONS.lume.cream, color: '#e7d3a1' }] },
  ],
  hands: [
    { field: 'handStyle', label: 'Style', kind: 'look', view: 'face', main: true, options: opts('handStyle') },
    { field: 'handColor', label: 'Colour', kind: 'tone', main: true, options: opts('handColor', (v) => HAND_TONES[v]) },
  ],
  crystal: [
    { field: 'crystal', label: 'Glass', kind: 'text', main: true, options: hinted(opts('crystal'), HINTS.crystal) },
    { field: 'crystalShape', label: 'Shape', kind: 'text', main: true, options: hinted(opts('crystalShape'), HINTS.crystalShape) },
    { field: 'arCoating', label: 'Anti-glare coating', kind: 'text', main: true, options: hinted(() => [{ value: 'none', name: 'None' }, { value: 'inside', name: 'Inside' }, { value: 'both', name: 'Both sides' }], HINTS.arCoating) },
  ],
  crown: [
    { field: 'crownStyle', label: 'Style', kind: 'look', view: 'part', main: true, options: hinted(() => Object.entries(OPTIONS.crownStyle).map(([value, name]) => ({ value, name: name.replace(/ crown$/, '') })), HINTS.crownStyle) },
    { field: 'crownPosition', label: 'Position', kind: 'look', view: 'whole', main: true, options: () => Object.keys(OPTIONS.crownPosition).map((value) => ({ value, name: OPTIONS.crownPosition[value].replace(/^Crown at /, 'At ').replace(/ \(.*/, '') })) },
    { field: 'crown', label: 'Type', kind: 'text', main: true, options: hinted(() => Object.entries(OPTIONS.crown).map(([value, name]) => ({ value, name: name.replace(/ crown$/, '') })), HINTS.crown) },
  ],
  strap: [
    { field: 'strap', label: 'Material', kind: 'look', view: 'strap', main: true, options: opts('strap') },
    { field: 'strapColor', label: 'Colour', kind: 'colour', main: true, when: leather },
    { field: 'stitching', label: 'Stitching', kind: 'text', when: (d) => leather(d) && d.strap !== 'rubber' && d.strap !== 'silicone', options: () => Object.entries(OPTIONS.stitching).map(([value, name]) => ({ value, name: name.replace(/ stitching$/, '').replace(/^No$/, 'None') })) },
    { field: 'lugWidth', label: 'Width at the case', kind: 'text', options: () => LUG_WIDTHS.map((value) => ({ value, name: `${value} mm` })) },
    { field: 'wrist', label: 'Your wrist', kind: 'size', unit: 'cm', range: () => RANGES.wrist },
  ],
  movement: [
    { field: 'caliber', label: 'Movement', kind: 'engine', main: true },
    // what the watch is made for and how finely it is finished are about the whole watch: they are asked under "Overall" on the facts strip (OVERALL below)
  ],
};
// ---------- everything buyers ask for (begin): the newer choices, each in the part where a client looks for it ----------
const precious = (d) => Boolean(CASE_MATERIALS[d.caseMaterial]?.precious);
const mech = (d) => !isElectric(CALIBERS[d.caliber]);
const hide = (d) => LEATHERS.includes(d.strap);
const glows = (d) => d.lume !== 'none';
const dated = (d) => dateHour(d) !== null && !skeleton(d);
const MORE_ROWS = {
  case: [
    { field: 'thicknessTarget', label: 'Thickness limit', kind: 'text', options: () => [0, 8, 9, 10, 11, 12, 13, 14].map((value) => ({ value, name: value ? `${value} mm or less` : 'No limit' })) },
    { field: 'hallmark', label: 'Hallmark', kind: 'text', when: precious, options: opts('hallmark') },
    { field: 'assembly', label: 'Put together in', kind: 'text', options: opts('assembly') },
    { field: 'caseOrigin', label: 'Case made in', kind: 'text', options: opts('caseOrigin') },
  ],
  bezel: [
    // an insert needs a coloured scale: choosing one on an engraved-metal scale gives it a black insert
    { field: 'bezelInsert', label: 'Scale ring', kind: 'look', view: 'face', when: scaled, options: opts('bezelInsert'), on: (d, v) => d.bezelColor !== 'metal' && d.bezelInsert === v, patch: (v, d) => ({ bezelInsert: v, ...(d.bezelColor === 'metal' && { bezelColor: 'black' }) }) },
    { field: 'bezelClicks', label: 'Clicks', kind: 'text', when: (d) => Boolean(BEZELS[d.bezel]?.rotating), options: opts('bezelClicks') },
    { field: 'gemGrade', label: 'Stone quality', kind: 'text', when: (d) => d.gem !== 'none', options: opts('gemGrade') },
    { field: 'gemCertificate', label: 'Stone certificate', kind: 'text', when: (d) => d.gem !== 'none', options: opts('gemCertificate') },
  ],
  dial: [
    { field: 'patternMake', label: 'Pattern made', kind: 'text', when: (d) => d.dialFinish === 'guilloche' || d.dialArt === 'flinque', options: opts('patternMake') },
    { field: 'datePosition', label: 'Date place', kind: 'look', view: 'face', when: dated, options: opts('datePosition') },
    { field: 'dateDisc', label: 'Date colour', kind: 'look', view: 'face', when: dated, options: opts('dateDisc') },
    { field: 'dialOrigin', label: 'Dial made in', kind: 'text', when: (d) => !skeleton(d), options: opts('dialOrigin') },
  ],
  markers: [
    { field: 'markerMake', label: 'Raised or printed', kind: 'look', view: 'face', when: (d) => d.markers !== 'none' && d.dialLayout !== 'sandwich' && !skeleton(d), options: opts('markerMake') },
    { field: 'lumeGrade', label: 'Glow strength', kind: 'text', when: glows, options: opts('lumeGrade') },
    { field: 'lumeDial', label: 'Glowing dial', kind: 'look', view: 'face', when: (d) => glows(d) && !skeleton(d), options: opts('lumeDial') },
  ],
  hands: [
    { field: 'handLume', label: 'Glow', kind: 'look', view: 'face', when: glows, options: opts('handLume') },
    { field: 'handsOrigin', label: 'Hands made in', kind: 'text', options: opts('handsOrigin') },
  ],
  crown: [
    { field: 'crownGuards', label: 'Guards', kind: 'look', view: 'part', when: (d) => d.crownPosition !== '12', options: opts('crownGuards') },
  ],
  strap: [
    ...['strapKeepers', 'strapHoles', 'strapTail', 'strapTip'].map((field) => ({ field, label: { strapKeepers: 'Loops', strapHoles: 'Holes', strapTail: 'Loose end', strapTip: 'Tip' }[field], kind: 'text', when: (d) => !METAL_BAND.includes(d.strap) && (d.strap !== 'nato' || field !== 'strapKeepers'), options: opts(field) })), // strap details, all drawn in 3D
    { field: 'strapTaper', label: 'Taper', kind: 'text', when: (d) => !METAL_BAND.includes(d.strap) && d.strap !== 'nato', options: (d) => Object.entries(OPTIONS.strapTaper).map(([value, name]) => ({ value, name, hint: `${buckleWidthOf({ ...d, strapTaper: value })} mm at the buckle.` })) },
    { field: 'braceletLinks', label: 'Links', kind: 'text', when: (d) => d.strap === 'bracelet', options: opts('braceletLinks') },
    { field: 'braceletFix', label: 'Link fixing', kind: 'text', when: (d) => d.strap === 'bracelet', options: opts('braceletFix') },
    { field: 'braceletTaper', label: 'Taper', kind: 'look', view: 'strap', when: (d) => d.strap === 'bracelet', options: opts('braceletTaper') },
    { field: 'strapBars', label: 'Strap bars', kind: 'text', options: opts('strapBars') },
    { field: 'leatherGrade', label: 'Leather', kind: 'text', when: hide, options: opts('leatherGrade') },
    { field: 'strapLining', label: 'Lining', kind: 'text', when: hide, options: opts('strapLining') },
    { field: 'strapMake', label: 'Made by', kind: 'text', when: (d) => hide(d) || d.strap === 'canvas', options: opts('strapMake') },
    { field: 'strapOrigin', label: 'Strap made in', kind: 'text', options: opts('strapOrigin') },
  ],
  movement: [
    { field: 'accuracy', label: 'Accuracy', kind: 'text', when: mech, options: opts('accuracy') },
    { field: 'movementDecor', label: 'Decoration', kind: 'text', when: mech, options: opts('movementDecor') },
  ],
};
// ---------- buckle and clasp (begin): the part that closes the strap ----------
/** The buckles and clasps this strap can physically take; the one it has is always listed. */
const claspsFor = (d) => Object.entries(OPTIONS.clasp).filter(([value]) => value === d.clasp || value === 'auto' || !candidate(d, { clasp: value }).refused).map(([value, name]) => ({ value, name }));
DECISIONS.buckle = [
  { field: 'clasp', label: 'Type', kind: 'look', view: 'buckle', main: true, options: claspsFor }, // each type carries its own small picture
  { field: 'buckleMetal', label: 'Metal', kind: 'tone', main: true, options: (d) => Object.entries(OPTIONS.buckleMetal).map(([value, name]) => ({ value, name, color: buckleOf({ ...d, buckleMetal: value }).color })) },
  { field: 'buckleShape', label: 'Shape', kind: 'text', main: true, when: (d) => !METAL_BAND.includes(d.strap), options: opts('buckleShape') },
  { field: 'buckleFinish', label: 'Finish', kind: 'text', options: opts('buckleFinish') },
];
/** Where the buckle can be seen, and the one thing about it that follows from the strap: its width. */
function buckleEntries(key, d, ctx) {
  const band = d.strap === 'bracelet' || d.strap === 'milanese';
  // the flat drawing: the buckle, the loops, the holes and the tip are seen here without turning the watch in 3D
  const flat = () => el('figure', { class: 'strap-flat', 'data-flat-for': key }, svg(renderStrapFlat(d)),
    el('figcaption', {}, band ? 'Your bracelet and its clasp, laid flat.' : key === 'strap' ? 'Your strap laid flat: the loops, the holes and the tip as chosen.' : 'Your buckle on the strap, laid flat and open.'));
  if (key === 'strap') return el('div', { class: 'pick buckle-see', 'data-field': 'strap-flat' }, flat());
  if (key !== 'buckle') return null;
  const b = buckleOf(d);
  return el('div', { class: 'pick buckle-see', 'data-field': 'buckle-see' },
    flat(),
    el('p', { class: 'panel-fact', 'data-fact': 'buckle-width' }, el('b', {}, 'Width'), ` ${buckleWidthOf(d)} mm. It follows the strap, which is ${d.lugWidth} mm at the case. About ${b.grams} g of ${b.material.name}.`),
    ctx.onSeeBuckle && el('p', { class: 'panel-fact' }, 'The buckle sits under the wrist: it is drawn flat here and in the Back view, and on the wrist in 3D.'),
    ctx.onSeeBuckle && el('button', { type: 'button', class: 'btn small', 'data-focus': 'see-buckle', onclick: ctx.onSeeBuckle }, 'Show the buckle in 3D'));
}
// ---------- buckle and clasp (end) ----------
for (const [part, rows] of Object.entries(MORE_ROWS)) DECISIONS[part].push(...rows);
// ---------- knock-on effects (begin): the ways a crown at 12 can be built, the crown's size, a dial turned a quarter ----------
DECISIONS.crown.splice(2, 0,
  { field: 'crownTop', label: 'At 12, how', kind: 'look', view: 'whole', main: true, when: (d) => d.crownPosition === '12', options: () => Object.entries(OPTIONS.crownTop).filter(([value]) => value !== 'open').map(([value, name]) => ({ value, name: name.replace(/[:,] .*| with .*/, '') })) },
  { field: 'crownSize', label: 'Size', kind: 'look', view: 'whole', options: () => Object.entries(OPTIONS.crownSize).map(([value, name]) => ({ value, name: name.replace(/ crown$/, '') })) });
DECISIONS.dial.push({ field: 'dialTurn', label: 'Dial turned', kind: 'look', view: 'whole', when: (d) => ['3', '9'].includes(d.crownPosition), options: opts('dialTurn') });
// ---------- knock-on effects (end) ----------

/**
 * The questions of a part, in the order and the words of knowhow.js: `main` are the two or three asked first, the others wait under "More choices", by `group`.
 * Each row keeps how it is drawn (pictures, colours, a stepper) and gains its question, why it matters, the expert note and a plain line for every choice.
 */
const PLAIN_ASK = {
  dialTurn: ['Which way up should the dial sit?', 'Turned a quarter, the dial reads at a glance with your hand on a wheel, and the crown moves to the top with it.'],
  crownSize: ['How big should the crown be?', 'A larger crown is easier to grip and wind; a smaller one digs into the wrist less.'],
  crownTop: ['Where should the crown sit?', 'A crown at 3 is the usual place; moved to 4 it clears the wrist, and on the left it suits a watch worn on the right hand.'],
  lugWidth: ['How wide should the strap be at the case?', 'About half the width of the case looks balanced; a narrower strap looks dressier, a wider one sportier.'],
};
// ---------- the "i" notes, written to the client (begin) ----------
/**
 * The small "i" note under a question. The know-how keeps a note per decision written for the workshop ("Give the exact alloy and grade");
 * the client reads these instead: the same knowledge, said to the person buying, promising nothing the panel does not offer.
 */
export const CLIENT_NOTE = {
  clasp: 'A good clasp is cut from solid metal, not folded from thin sheet: it closes with a firm click and lasts.',
  buckleMetal: 'On a gold watch, a gold buckle with its hallmark is what people expect to see.',
  caliber: 'A healthy wind-up or self-winding watch gains or loses 10 to 20 seconds a day; a well adjusted one, under 10.',
  accuracy: 'A battery watch already keeps time within seconds a month; these steps matter for wind-up and self-winding watches.',
  caseMaterial: 'Your papers name the exact metal, so you always know what you are wearing.',
  caseDiameter: 'How far the watch reaches across your wrist, from tip to tip, matters even more than its width.',
  waterResistance: 'Ask for the pressure test sheet with your watch: it is the proof behind the number.',
  thicknessTarget: 'Set a limit and the slimmest movement, glass and back that fit are chosen for you.',
  caseFinish: 'Sharp, even edges between the brushed and the polished faces are the sign of good work.',
  coating: 'A thin gold-colour coating wears through first, at the edges; a hard black coating lasts longest.',
  engraving: 'A serial number and the maker’s name on the back help if you ever sell the watch.',
  engravingMotif: 'Engraving cut by hand looks livelier and costs more than engraving by machine; the finish level decides which you get.',
  assembly: 'To be called Swiss made, 60% of the cost, the casing and the final check must be Swiss.',
  bezelInsert: 'The ring material is one of the first things people look at on a diving watch.',
  bezelClicks: 'Every diving ring also carries a glowing dot at zero.',
  gem: 'Ask for a certificate with your stones: how many, their total weight, their colour and clarity.',
  gemSetting: 'Even height, straight rows and smooth edges are how you tell stones set by hand.',
  dialColor: 'A colour looks different in daylight and in shade, and photos mislead: ask for a sample if the exact tone matters.',
  dialFinish: 'A pattern cut by hand costs about ten times one pressed by machine; from arm’s length both look fine.',
  dateDisc: 'A date wheel in the colour of the dial is one of the details people ask for most.',
  marks: 'Less writing on the dial is what most watch lovers prefer.',
  lume: 'How thickly the glow paint is laid on matters more than its colour.',
  handStyle: 'On a well-made watch the minute hand reaches the minute marks.',
  handColor: 'Flame-blued steel shifts from black to bright blue as the light moves; paint stays one flat blue.',
  arCoating: 'Some anti-glare coatings give the glass a faint blue tint; others are clear.',
  crownStyle: 'A crown too small to grip is a common complaint on watches you wind by hand.',
  strap: 'Many people own two: a bracelet for every day and a strap to change the look.',
  wrist: 'With your wrist size the strap is cut to fit you, not to one standard length.',
  braceletLinks: 'The shape of the links and how the bracelet narrows towards the clasp change how it wears.',
  lugWidth: 'Odd widths such as 19 or 21 mm make a replacement strap harder to find later.',
};
// ---------- the "i" notes, written to the client (end) ----------
export function questionsFor(key, d) {
  const have = decisionsFor(key, d), byField = new Map(have.map((r) => [r.field, r])), used = new Set(), out = [];
  for (const dec of KNOWHOW[key]?.decisions ?? []) {
    if (!dec.key || dec.missing || dec.owner || used.has(dec.key)) continue;
    const row = byField.get(dec.key);
    if (!row) continue;
    if (dec.key === 'caliber' && dec.attr !== 'type') continue; // the movement's steps carry origin and extras themselves
    used.add(dec.key);
    out.push({ ...row, question: dec.question, why: dec.why, expert: CLIENT_NOTE[dec.key] ?? '', main: Boolean(dec.askFirst), group: dec.group ?? 'Look and feel',
      words: dec.free || dec.attr ? null : new Map(dec.options.map((o) => [String(o.value), o])) });
  }
  for (const row of have) if (!used.has(row.field)) out.push({ ...row, question: PLAIN_ASK[row.field]?.[0] ?? row.label, why: PLAIN_ASK[row.field]?.[1] ?? '', expert: '', main: false, group: 'Other details', words: null });
  // the colour is the first thing a strap buyer picks: it is asked at once, with the stitching while there is room
  if (key === 'strap') for (const f of ['strapColor', 'stitching']) { const r = out.find((x) => x.field === f); if (r && out.filter((x) => x.main).length < 3) r.main = true; }
  // never more than three questions at first: a fourth waits with the others
  out.filter((r) => r.main).slice(3).forEach((r) => { r.main = false; });
  return out;
}
/** What a buyer should know about this part of this watch, each a plain sentence or two: [{ key, title, text }]. */
const FACTS_OF = { case: ['weight', 'water', 'allergy'], strap: ['exotic'], movement: ['accuracy', 'magnetism', 'parts'] };
export const partFacts = (key, d) => buyerNotes(d).filter((n) => (FACTS_OF[key] ?? []).includes(n.key));
// ---------- everything buyers ask for (end) ----------

/** The decisions of a part that apply to this watch. Fields the catalogue does not know (yet) are left out. */
export const decisionsFor = (key, d) => (DECISIONS[key] ?? []).filter((row) => Object.hasOwn(d, row.field) && partFields(key).includes(row.field) && (!row.when || row.when(d)));

/** One colour that stands for a part, for a dot; null when the part has none. */
export function partColour(d, key) {
  if (key === 'case') return d.coating === 'dlc-black' ? '#1b1c1f' : CASE_MATERIALS[d.caseMaterial].color;
  if (key === 'dial') return skeleton(d) ? INK[d.bridgeColor] : d.dialColor;
  if (key === 'hands') return HAND_TONES[d.handColor];
  if (key === 'strap') return leather(d) ? d.strapColor : CASE_MATERIALS[d.caseMaterial].color;
  if (key === 'bezel') return scaled(d) ? BEZEL_INK[d.bezelColor] ?? null : null;
  if (key === 'buckle') return buckleOf(d).color;
  return null;
}

// ---------- what the engine says about one choice ----------
/** The watch with `patch` made, made buildable: whether the choice survived, and what else had to move. */
export function candidate(d, patch) {
  const want = normalize({ ...d, ...patch });
  const fixed = settle(want); // knock-on effects: where two parts meet and there are several ways, the recommended one is drawn; the others are a row of their own
  const lost = Object.keys(patch).filter((k) => String(want[k]) !== String(patch[k]) || String(fixed.design[k]) !== String(patch[k]));
  const moved = fixed.applied.map((a) => a.message);
  const broken = validate(fixed.design).filter((i) => i.level === 'error').map((i) => i.message);
  const refused = lost.length > 0 || broken.length > 0;
  return { design: fixed.design, refused, moved, reason: refused ? [...new Set([...moved, ...broken])].join(' ') || 'It does not fit this watch as it stands.' : '' };
}

// ---------- the movement, in plain words ----------
const MADE = { China: 'Best value. Checked before fitting.', Japan: 'Reliable. Cheap to look after.', Switzerland: 'The prestige name. Costs more to service.' };
const mid = (c) => (c.cost ? (c.cost[0] + c.cost[1]) / 2 : 0);
/** How a calibre is looked after, in a few words; the catalogue's full sentence stays in the tooltip. */
function careOf(c) {
  if (c.type === 'solar') return 'Charges from light. The cell lasts ten years or more.';
  if (c.type === 'quartz') return `New battery every 2 to 3 years. ${/can be repaired/i.test(c.upkeep ?? '') ? 'Can be repaired.' : 'Replaced if it fails.'}`;
  return { Japan: 'Cheap to service, anywhere.', Switzerland: 'Service every 5 to 7 years, at a higher bill.', China: 'Checked before fitting. Replaced rather than repaired.' }[c.origin] ?? '';
}
/** One or two words for what sets a calibre apart. */
function characterOf(c) {
  if (isElectric(c)) return c.type === 'solar' ? 'Light-powered' : c.jewels ? 'Repairable' : 'Simple';
  if (c.movementD >= 36) return 'Large, pocket-watch style';
  if (c.height <= 4) return 'Thin';
  if (c.reserve >= 60) return 'Long-running';
  return c.height >= 5 ? 'Robust' : 'Classic';
}
// ---------- the whole watch (begin): two choices that belong to no single part ----------
/** What the watch is made for and how finely it is finished: asked once, for the whole watch, on the facts strip. */
export const OVERALL = [
  { field: 'purpose', label: 'Made for', what: 'what it is made for', options: () => Object.entries(OPTIONS.purpose).map(([value, name]) => ({ value, name })) },
  { field: 'quality', label: 'Finish', what: 'how finely it is finished', options: () => Object.entries(OPTIONS.quality).map(([value, name]) => ({ value, name: `${name === 'Haute' ? 'Finest' : name}: ${HINTS.quality[value].replace(/\.$/, '').toLowerCase()}` })) },
];
// ---------- the whole watch (end) ----------
// ---------- the current choice, in words ----------
const unesc = (t) => t.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&amp;/g, '&');
let labelled = null;
/** What each part of this watch is, in plain words ("Hands: leaf, heat-blued steel"), as the drawing labels it. */
export function partLabels(d) {
  const id = JSON.stringify(d);
  if (labelled?.id === id) return labelled.labels;
  const labels = {};
  for (const [, part, region, label] of renderTop(d, { crop: true, detail: 'thumb', parts: true }).matchAll(/data-part="([\w-]+)" data-region="([\w-]+)" data-label="([^"]*)"/g)) {
    if (part === region || !labels[part]) labels[part] = unesc(label);
  }
  labels.crystal = `Crystal: ${[OPTIONS.crystal[d.crystal], OPTIONS.crystalShape[d.crystalShape], OPTIONS.arCoating[d.arCoating]].filter(Boolean).join(', ').toLowerCase()}`;
  labels.buckle = buckleLabel(d);
  const m = movementWords(d);
  labels.movement = `Movement: ${m.plain} (${m.model})`;
  labelled = { id, labels };
  return labels;
}
// ---------- plain words on the client's side (begin): the panel header says what the button said, never the workshop's name for it ----------
let plainNames = null;
/** Catalogue name (lower case) to the name on the button the client pressed: "grade 2 titanium" to "pure titanium". */
function buttonNames() {
  if (plainNames) return plainNames;
  plainNames = new Map();
  for (const part of Object.values(KNOWHOW)) for (const dec of part.decisions ?? []) for (const o of dec.options ?? []) {
    const full = OPTIONS[dec.key]?.[o.value] ?? (dec.key === 'bezel' ? BEZELS[o.value]?.name : /Material$|Metal$/.test(dec.key ?? '') ? CASE_MATERIALS[o.value]?.name : null);
    const long = typeof full === 'string' ? full.toLowerCase().replace(/ crown$/, '') : null;
    if (long && o.label && !plainNames.has(long)) plainNames.set(long, String(o.label).toLowerCase());
  }
  // a few button names only make sense under their question ("None", "Inside only"): the header says the whole thing
  for (const [long, short] of [['no anti-reflective', 'no anti-glare coating'], ['inner anti-reflective', 'anti-glare coating inside'], ['double anti-reflective', 'anti-glare coating on both sides'], ['unidirectional dive', 'diving timer ring'],
    ['tonal', 'same-colour'], ['contrast', 'contrast'], ['rhodium bridges', 'silver-white bridges']]) plainNames.set(long, short);
  return plainNames;
}
/** One header, piece by piece, in the words of the buttons. Sizes, places and anything without a button stay as they are. */
export function plainWords(text) {
  const names = buttonNames();
  const one = (t) => {
    const over = /^(.*) over (.*)$/.exec(t.trim()); // "black DLC over 316L steel": both halves in button words
    if (over) return `${one(over[1])} over ${one(over[2])}`;
    const m = /^(.*?)( insert| stitching)?$/.exec(t.trim()), hit = names.get(m[1].toLowerCase());
    return hit ? `${hit}${m[2] ?? ''}` : t.trim();
  };
  return String(text ?? '').replace(/Matte, bead-blasted/i, 'matte').split(', ').map(one).join(', ');
}
// ---------- plain words on the client's side (end) ----------
/** The words after the colon, as the buttons say them: "Leaf, heat-blued steel". */
export const partNow = (d, key) => cap(plainWords((partLabels(d)[key] ?? '').replace(/^[^:]*:\s*/, '')));

// ---------- small pictures ----------
const LOCK = '<svg class="lock-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="7" width="10" height="7" rx="1.6"/><path d="M5.2 7V4.9a2.8 2.8 0 0 1 5.6 0V7"/></svg>';
export const lockIcon = () => svg(LOCK);

/** A round picture of the watch with one choice made, framed on what that choice changes. */
function look(design, view, base, key) {
  if (view === 'buckle') { const pic = svg(renderStrapFlat(design, { only: 'buckle' })); pic.removeAttribute('role'); pic.removeAttribute('aria-label'); pic.setAttribute('aria-hidden', 'true'); return pic; }
  const node = svg(renderTop(design, { crop: true, detail: 'thumb' }));
  const { box } = partAnchor(base, key === 'crown' ? 'crown' : 'bezel', { crop: true });
  let cx = 0, cy = 0, half = 31;
  if (view === 'face') half = Math.max(box[2] - box[0], box[3] - box[1]) / 2 + 0.6;
  else if (view === 'part') { cx = (box[0] + box[2]) / 2; cy = (box[1] + box[3]) / 2; half = 6.5; }
  else if (view === 'strap') { cy = partAnchor(base, 'case', { crop: true }).box[3] + 5; half = 12; }
  node.setAttribute('viewBox', [cx - half, cy - half, half * 2, half * 2].map((n) => +n.toFixed(2)).join(' '));
  node.removeAttribute('role');
  node.removeAttribute('aria-label');
  node.setAttribute('aria-hidden', 'true');
  return node;
}

// ---------- the panel ----------
const money = (n, currency) => { try { return new Intl.NumberFormat('en-US', { style: 'currency', currency: currency || 'USD', maximumFractionDigits: 0 }).format(n); } catch { return `${n} ${currency ?? ''}`.trim(); } };
/** "$4,000 to $6,000", or "+$300 to +$500" for a difference. */
export function priceRange(range, signed = false) {
  if (!range || typeof range !== 'object') return '';
  const low = Number(range.low), high = Number(range.high);
  if (!Number.isFinite(low) && !Number.isFinite(high)) return '';
  const one = (n) => `${signed && n > 0 ? '+' : ''}${money(n, range.currency)}`;
  const a = Number.isFinite(low) ? low : high, b = Number.isFinite(high) ? high : low;
  if (signed && a === 0 && b === 0) return 'Same price';
  return a === b ? one(a) : `${one(a)} to ${one(b)}`;
}

/** The designer's choices for one component, as buttons: label, what it does to the price, a note, and which one is recommended. */
export function choiceButtons(component, { onChoose, disabled = false }) {
  const best = component.recommended;
  return el('div', { class: 'choices', role: 'group', 'aria-label': `${component.label}: the designer's choices` },
    el('p', { class: 'choices-title' }, component.of ? `${component.label} · ${component.step} of ${component.of}` : component.label),
    component.choices.map((c, i) => {
      const top = best === i || best === c.label, price = priceRange(c.estimateDelta, true);
      return el('button', { type: 'button', class: `choice${top ? ' choice--best' : ''}`, disabled, 'data-focus': `choice:${i}`, onclick: () => onChoose(c) },
        el('span', {}, c.label, top && el('span', { class: 'choice-best' }, 'Recommended')), price && el('span', { class: 'choice-price' }, price),
        c.note && el('span', { class: 'choice-note' }, c.note));
    }));
}

/** Arrow keys move between the choices of one row, as in a group of radio buttons. */
function roving(group) {
  group.addEventListener('keydown', (e) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    const all = [...group.querySelectorAll('[role=radio]')], at = all.indexOf(document.activeElement);
    if (at < 0) return;
    e.preventDefault();
    all[(at + step + all.length) % all.length].focus();
  });
  return group;
}

/**
 * The panel for one part: its name and current choice, a row for each decision, and what can be done with the part as a whole.
 * @param {object} ctx { key, design, locks, busy, open:Set (rows and sections opened), shades, component, walk,
 *   onApply(patch, what, moved), onKeep(), onIdeas(name), onTell(text), onChoose(choice), onClose(), onOpen(id, open), onWalk:{go, keepAsIs, next} }
 */
// ---------- Personalise entries (the client's own words and marks): begin ----------
// One short row at the end of the Case and Dial panels that opens the Personalise panel on the right job.
// Kept in its own function so the panels around it can be rearranged freely: call personaliseEntries(key, design, ctx).
function personaliseEntries(key, d, ctx) {
  if (!ctx.onPersonalise || ctx.walk || !['case', 'dial'].includes(key)) return null;
  const marks = readMarks(d.marks), has = (test) => marks.some(test);
  const jobs = key === 'dial'
    ? [['dial', has((m) => m.place.startsWith('dial') || ['plaque', 'bridge', 'ring', 'auto'].includes(m.place)) ? 'Change your mark' : 'Add your mark', 'Initials, a symbol or your logo'], ['drawings', 'Drawings', 'Choose from the drawings made for you']]
    : [['side', has((m) => m.place === 'flank') ? 'Change the side engraving' : 'Engrave the side', 'One short line on the side of the case'],
      ['back', d.engraving ? 'Change the back engraving' : 'Engrave the back', 'A name, a date, a few words']];
  return el('div', { class: 'pick own-entries', 'data-field': 'personalise' },
    el('p', { class: 'pick-head' }, el('b', {}, 'Personalise')),
    el('div', { class: 'pick-options' }, jobs.map(([job, label, hint]) => el('button', { type: 'button', class: 'pill pill--card', 'data-focus': `own:${job}`, onclick: () => ctx.onPersonalise(job) }, label, el('span', { class: 'pill-note' }, hint)))));
}
// ---------- Personalise entries: end ----------

export function partPanel(ctx) {
  const { key, design: d, locks } = ctx;
  const name = partName(key), kept = isKept(key, locks), rows = decisionsFor(key, d);
  const note = el('p', { class: 'panel-note', role: 'status' });
  const say = (text, refused = false) => { note.textContent = text; note.classList.toggle('panel-note--no', refused); };
  const KEPT = `You are keeping ${partNoun(key)}. Press “Kept” to let it change.`;

  /** One choice as a button: what it is, whether the watch can take it, and what else moves if it does. */
  function option(row, o, shape) {
    const know = row.words?.get(String(o.value));
    if (know) o = { ...o, name: know.label, hint: know.plain };
    const on = row.on ? row.on(d, o.value) : String(d[row.field]).toLowerCase() === String(o.value).toLowerCase();
    const held = fieldKept(row.field, locks);
    const patch = row.patch ? row.patch(o.value, d) : { [row.field]: o.value };
    const c = on ? { refused: false, moved: [], design: d } : candidate(d, patch);
    const blocked = !on && (held || c.refused);
    const why = on ? '' : held ? KEPT : c.refused ? `${o.name} is not possible here. ${c.reason}` : c.moved.length ? `${o.name} also changes: ${c.moved.join(' ')}` : '';
    const face = shape === 'dot' ? el('span', { class: `opt-dot${o.color ? '' : ' opt-dot--none'}`, 'aria-hidden': 'true' })
      : shape === 'look' ? el('span', { class: 'opt-look' }, look(c.refused ? normalize({ ...d, [row.field]: o.value }) : c.design, row.view, d, key))
        : shape === 'ask' && (row.kind === 'metal' || row.kind === 'tone') ? el('span', { class: `opt-dot${o.color ? '' : ' opt-dot--none'}`, 'aria-hidden': 'true' })
          : shape === 'ask' && row.kind === 'look' ? el('span', { class: 'opt-look' }, look(c.refused ? normalize({ ...d, ...patch }) : c.design, row.view, d, key)) : null;
    if (face && o.color && HEX.test(o.color)) face.style.setProperty('--c', o.color);
    if (shape === 'ask') {
      // one choice of a question: its name, what it is in plain words, what it does to the price, and the reason when the watch cannot take it
      const price = on || blocked ? '' : deltaText(deltaOf(before(), estimate(c.design), ctx.currency ?? 'USD'));
      const card = el('button', {
        type: 'button', role: 'radio', class: `big ask${face ? ' ask--face' : ''}${blocked ? ' big--no' : ''}`, 'aria-checked': String(on), 'aria-disabled': blocked ? 'true' : false, title: why || o.name, tabindex: on ? 0 : -1, 'data-focus': `${row.field}:${o.value}`,
        onclick: () => {
          if (on) return say(''); // the choice already made: an old "not possible here" note has nothing left to say
          if (blocked) return say(why, true);
          ctx.onApply(patch, `${name} ${row.label.toLowerCase()}: ${String(o.name).toLowerCase()}`, c.moved);
        },
      }, face, el('span', { class: 'ask-text' }, el('b', {}, o.name),
        o.hint && el('span', { class: 'big-line' }, o.hint),
        price && el('span', { class: 'big-line big-price' }, cap(price)),
        !on && !blocked && c.moved.length > 0 && el('span', { class: 'big-line big-moves' }, `Also changes: ${c.moved.join(' ')}`),
        blocked && !held && el('span', { class: 'big-line big-why' }, `Does not fit: ${c.reason}`),
        blocked && held && el('span', { class: 'big-line big-why' }, KEPT)));
      const tellAsk = () => { if (why) say(why, blocked); };
      card.addEventListener('pointerenter', tellAsk);
      card.addEventListener('focus', tellAsk);
      return card;
    }
    const cls = shape === 'dot' ? 'opt' : shape === 'look' ? 'opt opt--look' : `pill${shape === 'row' ? ' pill--row' : shape === 'card' ? ' pill--card' : ''}`;
    const button = el('button', {
      type: 'button', role: 'radio', class: `${cls}${blocked ? ' opt--no' : ''}${!blocked && c.moved.length ? ' opt--moves' : ''}`, 'aria-checked': String(on), 'aria-disabled': blocked ? 'true' : false,
      'aria-label': `${o.name}${blocked ? ', not possible' : c.moved.length ? ', changes other details too' : ''}`, title: why || [o.name, o.hint].filter(Boolean).join(': '), tabindex: on ? 0 : -1, 'data-focus': `${row.field}:${o.value}`,
      onclick: () => {
        if (on) return;
        if (blocked) return say(why, true);
        ctx.onApply(patch, `${name} ${row.label.toLowerCase()}: ${String(o.name).toLowerCase()}`, c.moved);
      },
    }, face, shape === 'look' ? el('span', {}, o.name) : shape === 'dot' ? el('span', {}, String(o.name).split(',')[0]) : [o.name, o.note && shape === 'row' && el('span', { class: 'pill-note' }, o.note), o.hint && shape === 'card' && el('span', { class: 'pill-note' }, o.hint)]);
    const tell = () => say(why || (shape === 'dot' || shape === 'look' ? [o.name, o.hint].filter(Boolean).join(': ') : ''), blocked);
    button.addEventListener('pointerenter', tell);
    button.addEventListener('focus', tell);
    return button;
  }
  let priced = null;
  const before = () => (priced ??= estimate(d));
  const shows = (row) => (shownAs(row.field) === 'later' ? el('span', { class: 'not-drawn' }, NOT_SHOWN_CLIENT) : shownAs(row.field) === 'fact' ? el('span', { class: 'not-drawn fact-tag' }, 'A fact on your papers') : null);
  const heading = (row, now) => [
    el('p', { class: `pick-head${row.question ? ' pick-head--ask' : ''}`, id: `pick-${row.field}` }, el('b', {}, row.question ?? row.label), now && el('span', { class: 'pick-now' }, now), row.question && shows(row)),
    (row.why || row.expert) && el('div', { class: 'ask-notes' },
      row.why && el('details', { class: 'ask-why' }, el('summary', { 'data-focus': `why:${row.field}` }, 'Why it matters'), el('p', {}, row.why)),
      row.expert && el('details', { class: 'ask-why ask-expert' }, el('summary', { 'aria-label': 'A note for enthusiasts', title: 'A note for enthusiasts', 'data-focus': `i:${row.field}` }, 'i'), el('p', {}, row.expert))),
  ];
  /** One question with its choices as cards: at most five at first, in the order of the know-how, the chosen one always among them. */
  function askRow(row) {
    const all = row.options(d), isOn = (o) => (row.on ? row.on(d, o.value) : String(o.value).toLowerCase() === String(d[row.field]).toLowerCase());
    const rank = (o) => { const i = row.words ? [...row.words.keys()].indexOf(String(o.value)) : -1; return i < 0 ? 99 : i; };
    const ordered = [...all].sort((a, b) => rank(a) - rank(b));
    const open = ctx.open.has(row.field) || ordered.length <= SHOWN;
    const shown = open ? ordered : ordered.slice(0, SHOWN);
    const now = ordered.find(isOn);
    if (now && !shown.includes(now)) shown[shown.length - 1] = now;
    return el('div', { class: 'pick pick--ask', 'data-field': row.field }, heading(row, ''),
      group(row, shown.map((o) => option(row, o, 'ask'))),
      !open && el('button', { type: 'button', class: 'more', 'data-focus': `more:${row.field}`, onclick: () => ctx.onOpen(row.field, true) }, `More (${ordered.length - shown.length})`));
  }
  const group = (row, children) => { const g = roving(el('div', { class: 'pick-options', role: 'radiogroup', 'aria-labelledby': `pick-${row.field}` }, children)); if (!g.querySelector('[tabindex="0"]')) g.querySelector('[role=radio]')?.setAttribute('tabindex', '0'); return g; };

  /** A finite list: the current choice first, a handful shown, the rest behind "More". */
  function listRow(row, shape) {
    const all = row.options(d), now = all.find((o) => String(o.value).toLowerCase() === String(d[row.field]).toLowerCase());
    const ordered = now ? [now, ...all.filter((o) => o !== now)] : all;
    const open = ctx.open.has(row.field) || ordered.length <= SHOWN + 1;
    const shown = open ? ordered : ordered.slice(0, shape === 'row' ? 3 : SHOWN);
    if (shape === 'pill' && all.some((o) => o.hint)) shape = 'card';
    const plain = shape === 'card' ? row.about : [row.about, now?.hint].filter(Boolean).join(' ');
    return el('div', { class: 'pick', 'data-field': row.field }, heading(row, shape === 'row' || shape === 'card' ? '' : now?.name),
      plain && el('p', { class: 'pick-plain' }, plain),
      group(row, (shape === 'card' ? all : shown).map((o) => option(row, o, shape))),
      !open && shape !== 'card' && el('button', { type: 'button', class: 'more', 'data-focus': `more:${row.field}`, onclick: () => ctx.onOpen(row.field, true) }, `More (${ordered.length - shown.length})`));
  }

  /** A free colour: the one it has, a few steps away from it, a few that suit the watch, and any colour in words. */
  function colourRow(row) {
    const value = String(d[row.field]).toLowerCase(), current = { value, color: value, name: cap(colourName(value)) };
    const given = (ctx.shades?.[row.field] ?? []).filter((o) => HEX.test(o.value) && o.value.toLowerCase() !== value).slice(0, 5);
    const near = given.length ? given : neighbours(value), suits = goesWith(row.field, d);
    const input = el('input', { type: 'text', maxlength: 60, 'aria-label': `Any colour for ${partNoun(key)}: a name or a hex code`, placeholder: 'Any colour: type it', autocomplete: 'off', 'data-focus': `any:${row.field}` });
    const send = () => {
      const text = input.value.trim();
      if (!text) return input.focus();
      const hex = /^#?[0-9a-f]{6}$/i.test(text) ? `#${text.replace('#', '').toLowerCase()}` : null;
      if (hex) ctx.onApply({ [row.field]: hex }, `${name} colour: ${colourName(hex)}`, []);
      else ctx.onTell(`make the colour ${text}`);
    };
    return el('div', { class: 'pick', 'data-field': row.field }, heading(row, current.name),
      el('p', { class: 'pick-sub', id: `near-${row.field}` }, 'Play with it'),
      roving(el('div', { class: 'pick-options', role: 'radiogroup', 'aria-labelledby': `near-${row.field}` }, [option(row, current, 'dot'), ...near.map((o) => option(row, o, 'dot'))])),
      suits.length > 0 && el('p', { class: 'pick-sub', id: `suits-${row.field}` }, 'Goes well with this watch'),
      suits.length > 0 && roving(el('div', { class: 'pick-options', role: 'radiogroup', 'aria-labelledby': `suits-${row.field}` }, suits.map((o, i) => { const b = option(row, o, 'dot'); if (i === 0) b.setAttribute('tabindex', '0'); return b; }))),
      el('form', { class: 'any-colour', onsubmit: (e) => { e.preventDefault(); send(); } }, input, el('button', { class: 'btn small' }, 'Use')));
  }

  /** A measurement: one step at a time, with the common sizes a tap away. */
  function sizeRow(row) {
    const [lo, hi, step] = row.range(), value = Number(d[row.field]), held = fieldKept(row.field, locks);
    const move = (to) => {
      if (held) return say(KEPT, true);
      const c = candidate(d, { [row.field]: to });
      if (c.refused) return say(`${to} ${row.unit} is not possible here. ${c.reason}`, true);
      ctx.onApply({ [row.field]: to }, `${name} ${row.label.toLowerCase()}: ${to} ${row.unit}`, c.moved);
    };
    const nudge = (sign, label) => el('button', { type: 'button', 'aria-label': `${label} (${step} ${row.unit})`, title: label, disabled: sign < 0 ? value <= lo : value >= hi, 'data-focus': `${row.field}:step${sign}`, onclick: () => move(Math.round((value + sign * step) * 10) / 10) }, sign < 0 ? '−' : '+');
    const common = row.common?.() ?? [];
    return el('div', { class: 'pick', 'data-field': row.field }, heading(row, ''),
      el('div', { class: 'stepper', role: 'group', 'aria-labelledby': `pick-${row.field}` }, nudge(-1, 'Smaller'), el('output', { 'aria-live': 'polite' }, `${value} ${row.unit}`), nudge(1, 'Larger')),
      common.length > 0 && group(row, common.map((v) => option(row, { value: v, name: `${v}` }, 'pill'))));
  }
  /**
   * The movement as three plain steps: how it runs, where it is made, which one. A choice in the first two
   * puts in the best calibre that matches, so the watch stays buildable at every press.
   */
  function engineRows(row, part = 'all') {
    const now = CALIBERS[d.caliber], held = fieldKept('caliber', locks), before = estimate(d);
    const pool = Object.entries(CALIBERS).filter(([, c]) => c.origin).map(([id]) => id);
    const tried = new Map();
    const tryOn = (id) => { if (!tried.has(id)) tried.set(id, id === d.caliber ? { design: d, refused: false, moved: [], reason: '' } : candidate(d, { caliber: id })); return tried.get(id); };
    const slim = d.purpose === 'dress' || d.caseDiameter <= 38;
    // What suits this case: thin for a dress or small watch, otherwise sound value; a date where the dial shows one.
    const suits = (id) => { const c = CALIBERS[id]; return (d.dateWindow && !c.datePos ? 50 : 0) + (slim ? c.height * 10 : Math.round(mid(c) / 50) * 5 - c.jewels / 10); };
    /** The ids, best first: the engine accepts it, it keeps what the watch has, it moves the least, it suits the case. */
    const ranked = (ids, keep = {}) => {
      const far = (id) => { const c = CALIBERS[id], t = tryOn(id); return (t.refused ? 1e6 : 0) + (keep.type && c.type !== now.type ? 2000 : 0) + (keep.origin && c.origin !== now.origin ? 1000 : 0) + (keep.extra && extraOf(c) !== extraOf(now) ? 1500 : 0) + t.moved.length * 1200 + suits(id); };
      return [...ids].sort((a, b) => far(a) - far(b));
    };
    const price = (id) => deltaText(deltaOf(before, estimate(tryOn(id).design), ctx.currency ?? 'USD'));
    const words = (id) => { const c = CALIBERS[id]; return `${runOf(c.type).name.toLowerCase()}${extraOf(c) !== 'none' ? `, ${EXTRAS[extraOf(c)].name.toLowerCase()}` : ''}, made in ${c.origin}`; };

    /** One big choice. `id` is the calibre it puts in; null when the catalogue has none. */
    function big(focus, on, id, title, lines, { best = false, model = '', tip = '' } = {}) {
      const t = id ? tryOn(id) : { refused: true, moved: [], reason: 'Nothing in the catalogue matches.' };
      const blocked = !on && (held || t.refused);
      const why = on ? '' : held ? KEPT : t.refused ? `${title} is not possible here. ${t.reason}` : t.moved.length ? `${title} also changes: ${t.moved.join(' ')}` : '';
      const button = el('button', {
        type: 'button', role: 'radio', class: `big${blocked ? ' big--no' : ''}`, 'aria-checked': String(on), 'aria-disabled': blocked ? 'true' : false, title: why || tip || title, tabindex: on ? 0 : -1, 'data-focus': focus, 'data-caliber': id ?? '',
        onclick: () => {
          if (on) return;
          if (blocked) return say(why, true);
          ctx.onApply({ caliber: id }, `Movement: ${words(id)} (${CALIBERS[id].name})`, t.moved);
        },
      }, el('b', {}, title, best && el('span', { class: 'choice-best' }, 'Recommended')),
      lines.filter(Boolean).map((line) => el('span', { class: 'big-line' }, line)),
      !on && !blocked && t.moved.length > 0 && el('span', { class: 'big-line big-moves' }, `Also changes: ${t.moved.join(' ')}`),
      blocked && !held && el('span', { class: 'big-line big-why' }, `Does not fit: ${t.reason}`),
      model && el('span', { class: 'big-model' }, model));
      const tell = () => { if (why) say(why, blocked); };
      button.addEventListener('pointerenter', tell);
      button.addEventListener('focus', tell);
      return button;
    }
    const step = (n, id, label, hint, cls, children) => {
      const g = roving(el('div', { class: `bigs ${cls}`, role: 'radiogroup', 'aria-labelledby': `pick-${id}` }, children));
      if (!g.querySelector('[tabindex="0"]')) g.querySelector('[role=radio]')?.setAttribute('tabindex', '0');
      return el('div', { class: 'pick pick--step', 'data-step': id }, el('p', { class: 'pick-head', id: `pick-${id}` }, n && el('span', { class: 'step-n', 'aria-hidden': 'true' }, n), el('b', {}, label), hint && el('span', { class: 'pick-now' }, hint)), g);
    };

    const types = [...new Set([...Object.keys(RUNS), ...pool.map((id) => CALIBERS[id].type)])].filter((t) => pool.some((id) => CALIBERS[id].type === t));
    const ofType = pool.filter((id) => CALIBERS[id].type === now.type);
    const at = (o) => (Object.keys(MADE).indexOf(o) + 1 || 99);
    const origins = [...new Set(ofType.map((id) => CALIBERS[id].origin))].sort((a, b) => at(a) - at(b));
    // Which one: the calibres of this kind from this country. Twins that differ only by the date show once.
    const same = ofType.filter((id) => CALIBERS[id].origin === now.origin && extraOf(CALIBERS[id]) === extraOf(now));
    const twin = (a, b) => a !== b && CALIBERS[a].height === CALIBERS[b].height && CALIBERS[a].movementD === CALIBERS[b].movementD && CALIBERS[a].reserve === CALIBERS[b].reserve;
    const order = ranked(same);
    const shown = order.filter((id, i) => id === d.caliber || !order.some((o, j) => twin(id, o) && (o === d.caliber || j < i))).slice(0, 3);
    if (!shown.includes(d.caliber)) shown[shown.length - 1] = d.caliber;
    const best = shown.find((id) => !tryOn(id).refused);
    const names = shown.map((id) => characterOf(CALIBERS[id]));
    const title = (id, i) => (names.indexOf(names[i]) !== names.lastIndexOf(names[i]) && mid(CALIBERS[id]) === Math.min(...shown.filter((o, j) => names[j] === names[i]).map((o) => mid(CALIBERS[o]))) ? 'Economical' : names[i]);
    const days = (c) => { const n = Math.round(c.reserve / 24); return `Runs about ${n} day${n === 1 ? '' : 's'} ${c.type === 'manual' ? 'per wind' : 'off the wrist'}.`; };
    const extras = Object.keys(EXTRAS).filter((k) => k === 'none' || pool.some((id) => extraOf(CALIBERS[id]) === k));

    if (part === 'extras') return extras.length > 1 ? step('', 'extras', 'Anything beyond the time?', 'optional', 'bigs--row', extras.map((k) => {
      const id = ranked(pool.filter((i) => extraOf(CALIBERS[i]) === k), { type: true, origin: true })[0], c = CALIBERS[id], on = extraOf(now) === k;
      const comes = !on && (c.type !== now.type || c.origin !== now.origin) ? `Comes ${runOf(c.type).name.toLowerCase()}, from ${c.origin}.` : '';
      return big(`extra:${k}`, on, id, EXTRAS[k].name, [EXTRAS[k].line, comes, !on && !tryOn(id).refused && el('span', { class: 'big-price' }, price(id))]);
    })) : null;
    return el('div', { class: 'engine', 'data-field': row.field },
      step('1', 'runs', 'How it runs', '', 'bigs--col', types.map((t) => big(`run:${t}`, now.type === t, ranked(pool.filter((id) => CALIBERS[id].type === t), { origin: true, extra: true })[0], runOf(t).name, [runOf(t).line]))),
      step('2', 'made', 'Where it is made', '', 'bigs--row', origins.map((o) => {
        const id = ranked(ofType.filter((i) => CALIBERS[i].origin === o), { extra: true })[0], on = now.origin === o;
        return big(`made:${o}`, on, id, o, [MADE[o] ?? '', !on && !tryOn(id).refused && el('span', { class: 'big-price' }, price(id))], { tip: CALIBERS[id].upkeep });
      })),
      step('3', 'which', 'Which one', '', 'bigs--col', shown.map((id, i) => {
        const c = CALIBERS[id], on = id === d.caliber, t = tryOn(id);
        return big(`which:${id}`, on, id, title(id, i), [
          [`Watch ${derive(t.design).thickness} mm thick.`, c.reserve ? days(c) : ''].filter(Boolean).join(' '), careOf(c), isElectric(c) ? '' : calibreFacts(c).slice(0, 2).join(' '),
          !on && !t.refused && el('span', { class: 'big-price' }, price(id))], { best: id === best && shown.length > 1, model: c.name, tip: c.upkeep });
      })),
      part === 'all' && extras.length > 1 && step('', 'extras', 'Extras', 'optional', 'bigs--row', extras.map((k) => {
        const id = ranked(pool.filter((i) => extraOf(CALIBERS[i]) === k), { type: true, origin: true })[0], c = CALIBERS[id], on = extraOf(now) === k;
        const comes = !on && (c.type !== now.type || c.origin !== now.origin) ? `Comes ${runOf(c.type).name.toLowerCase()}, from ${c.origin}.` : '';
        return big(`extra:${k}`, on, id, EXTRAS[k].name, [EXTRAS[k].line, comes]);
      })));
  }
  const drawAsk = (row) => (row.kind === 'engine' ? engineRows(row, 'main') : row.kind === 'colour' ? colourRow(row) : row.kind === 'size' ? sizeRow(row) : askRow(row));
  const draw = (row) => (row.kind === 'engine' ? engineRows(row) : row.kind === 'colour' ? colourRow(row) : row.kind === 'size' ? sizeRow(row) : listRow(row, { metal: 'dot', tone: 'dot', look: 'look', list: 'row' }[row.kind] ?? 'pill'));

  // the questions of this part in the words of the know-how: two or three at first, the others one at a time under "More choices"
  const asks = questionsFor(key, d);
  const main = asks.filter((r) => r.main), rest = asks.filter((r) => !r.main);
  const moreOpen = ctx.open.has(`more:${key}`);
  const groups = [...new Set(rest.map((r) => r.group))];
  const nowOf = (row) => {
    if (row.kind === 'engine') return '';
    if (row.kind === 'colour') return cap(colourName(String(d[row.field])));
    if (row.kind === 'size') return `${d[row.field]} ${row.unit}`;
    const o = row.options(d).find((x) => (row.on ? row.on(d, x.value) : String(x.value).toLowerCase() === String(d[row.field]).toLowerCase()));
    return o ? row.words?.get(String(o.value))?.label ?? o.name : '';
  };
  /** A question under "More choices": closed it is one line with the present answer; opening it closes the one that was open. */
  const fold = (row) => {
    const id = `q:${row.field}`, open = ctx.open.has(id);
    const toggle = () => { for (const other of [...ctx.open]) if (String(other).startsWith('q:')) ctx.open.delete(other); ctx.onOpen(id, !open); };
    return el('div', { class: `ask-fold${open ? ' ask-fold--open' : ''}`, 'data-ask': row.field },
      el('button', { type: 'button', class: 'ask-head', 'aria-expanded': String(open), 'data-focus': id, onclick: toggle }, el('span', { class: 'ask-q' }, row.question), el('span', { class: 'ask-now' }, nowOf(row))),
      open && drawAsk(row));
  };
  const extrasOpen = ctx.open.has('q:extras');
  const facts = partFacts(key, d), label = key === 'case' ? originLabel(d) : null;
  const tell = el('input', { type: 'text', maxlength: 300, 'aria-label': `Tell the designer what you want for ${partNoun(key)}`, placeholder: 'Or tell the designer what you want here…', autocomplete: 'off', 'data-focus': 'tell' });
  const walk = ctx.walk;
  const own = ctx.component?.key === key ? ctx.component : null;

  return el('div', { class: 'panel-inner', inert: Boolean(ctx.busy) },
    walk && el('div', { class: 'walk' },
      el('span', { class: 'walk-count' }, `${walk.step + 1} of ${PART_KEYS.length}`),
      el('div', { class: 'walk-dots', role: 'group', 'aria-label': 'Steps of the walk-through' }, PART_KEYS.map((k, i) => {
        const state = walk.done[k], colour = state ? partColour(d, k) : null;
        const dot = el('button', { type: 'button', class: `walk-dot${state ? ' walk-dot--done' : ''}${state && !colour ? ' walk-dot--tick' : ''}`, 'aria-current': i === walk.step ? 'step' : false, 'aria-label': `Step ${i + 1} of ${PART_KEYS.length}: ${partName(k)}${state ? ', decided' : ''}`, title: partName(k), 'data-focus': `dot:${i}`, onclick: () => ctx.onWalk.go(i) });
        if (colour && HEX.test(colour)) dot.style.setProperty('--c', colour);
        return dot;
      }))),
    el('div', { class: 'panel-head' },
      el('div', {}, el('h3', { id: 'part-panel-title', tabindex: -1 }, name), key === 'movement' ? el('p', { class: 'panel-now panel-now--plain' }, movementWords(d).plain, el('span', { class: 'panel-model' }, movementWords(d).model)) : el('p', { class: 'panel-now' }, partNow(d, key))),
      el('button', { type: 'button', class: 'panel-close', 'aria-label': walk ? 'Leave the walk-through' : `Close ${name}`, title: walk ? 'Leave the walk-through (Esc)' : 'Close (Esc)', 'data-focus': 'close', onclick: ctx.onClose }, '×')),
    note,
    el('div', { class: 'panel-body' },
      own && choiceButtons(own, { onChoose: ctx.onChoose }),
      main.map(drawAsk),
      (rest.length > 0 || key === 'movement') && el('details', { class: 'panel-more', open: moreOpen, ontoggle: (e) => { if (e.target.open !== moreOpen) ctx.onOpen(`more:${key}`, e.target.open); } },
        el('summary', { 'data-focus': 'details' }, 'More choices'),
        moreOpen && key === 'movement' && el('div', { class: `ask-fold${extrasOpen ? ' ask-fold--open' : ''}`, 'data-ask': 'extras' },
          el('button', { type: 'button', class: 'ask-head', 'aria-expanded': String(extrasOpen), 'data-focus': 'q:extras', onclick: () => { for (const other of [...ctx.open]) if (String(other).startsWith('q:')) ctx.open.delete(other); ctx.onOpen('q:extras', !extrasOpen); } },
            el('span', { class: 'ask-q' }, 'Anything beyond the time?'), el('span', { class: 'ask-now' }, EXTRAS[extraOf(CALIBERS[d.caliber])].name)),
          extrasOpen && engineRows(rows.find((r) => r.kind === 'engine'), 'extras')),
        moreOpen && groups.map((g) => el('div', { class: 'ask-group' }, el('h4', { class: 'ask-group-title' }, g), rest.filter((r) => r.group === g).map(fold))),
        moreOpen && label && el('p', { class: 'panel-fact', 'data-fact': 'origin-label' }, el('b', {}, 'Origin label'), ' ', label.line)),
      facts.length > 0 && el('ul', { class: 'panel-facts' }, facts.map((f) => el('li', { 'data-fact': f.key }, el('b', {}, f.title), ' ', f.text))),
      subdialEntries(key, d, ctx), // small dials
      freeEntries(key, d, ctx), // free design: any colour on any part, the printed lines, placed details (ui/free.js)
      buckleEntries(key, d, ctx),
      personaliseEntries(key, d, ctx)),
    el('div', { class: 'panel-foot' },
      el('form', { class: 'panel-tell', onsubmit: (e) => { e.preventDefault(); const text = tell.value.trim(); if (text) ctx.onTell(text); else tell.focus(); } }, tell, el('button', { class: 'btn small' }, 'Ask')),
      el('div', { class: 'panel-foot-row' },
        lockNames(key).length > 0 && el('button', { type: 'button', class: 'keep', 'aria-pressed': String(kept), title: kept ? 'New ideas leave this part as it is. Press to let it change again.' : 'New ideas will leave this part exactly as it is', 'data-focus': 'keep', onclick: ctx.onKeep }, lockIcon(), kept ? 'Kept' : 'Keep this part'),
        ideaNames(key).map((idea, i, all) => el('button', { type: 'button', class: 'quiet', disabled: locks.includes(idea) || (all.length === 1 && kept), 'data-focus': `ideas:${idea}`, onclick: () => ctx.onIdeas(idea) }, all.length > 1 ? `More ideas: ${idea.toLowerCase()}` : 'More ideas for this part'))),
      walk && el('div', { class: 'panel-foot-row' },
        walk.step > 0 && el('button', { type: 'button', class: 'quiet', 'data-focus': 'back', onclick: () => ctx.onWalk.go(walk.step - 1) }, 'Back'),
        el('span', { class: 'grow' }),
        !walk.changed && el('button', { type: 'button', class: 'btn small', 'data-focus': 'asis', onclick: ctx.onWalk.keepAsIs }, 'Keep as is'),
        el('button', { type: 'button', class: 'btn small primary', 'data-focus': 'next', onclick: ctx.onWalk.next }, walk.step === PART_KEYS.length - 1 ? 'Finish' : 'Next'))));
}

/** On a touch screen the dial, its markers and its hands lie under one finger: ask which. */
export function whichPanel({ design, keys, onPick, onClose }) {
  return el('div', { class: 'panel-inner' },
    el('div', { class: 'panel-head' }, el('div', {}, el('h3', { id: 'part-panel-title', tabindex: -1 }, 'Which part?')),
      el('button', { type: 'button', class: 'panel-close', 'aria-label': 'Close', 'data-focus': 'close', onclick: onClose }, '×')),
    el('div', { class: 'panel-body which' }, keys.map((k) => el('button', { type: 'button', 'data-focus': `which:${k}`, onclick: () => onPick(k) }, partName(k), el('span', {}, partNow(design, k))))));
}
