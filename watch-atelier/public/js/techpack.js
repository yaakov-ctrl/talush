// The watchmaker's manufacturing dossier. Pure functions, shared by browser, server and tests.
//
// Every value carries its source:
//   catalogue  listed in catalog.js
//   engine     calculated by engine.js (or arithmetic on its results)
//   proposed   a starting point for the maker to confirm; never a measured fact
//   drawing    not known here: it must come from the calibre's technical drawing
//   client     chosen by the client
//
// Outside references, read only as search summaries in December 2026 (direct page fetches were blocked),
// so every one is UNVERIFIED against the manufacturer's or standard body's own document:
//   Hand sizes 1.50/0.90/0.25 (SW200-1):  https://calibercorner.com/sellita-caliber-sw200-1
//                                         https://www.sellita.ch/images/documents/Catalogue2019_ENG.pdf
//   Miyota 9015 (3.90 high, 150/100/17):  https://miyotamovement.com/product/9015/
//   NH35A daily rate -20/+40 s:           https://calibercorner.com/seiko-nh35-vs-miyota-9015
//   Miyota 9015 daily rate -10/+30 s:     https://calibercorner.com/seiko-nh35-vs-miyota-9015
//   Water resistance test (ISO 22810):    https://www.iso.org/standard/45334.html
//   125 % overpressure for divers (6425): https://www.fratellowatches.com/the-dry-facts-about-the-iso-6425-divers-watch-standard/
// Stem thread references disagree between sellers, so no thread size is ever stated here.
import { BEZELS, GEMS, OPTIONS, WR, PRESETS } from './catalog.js';
import { normalize, derive, validate } from './engine.js';
import { personalRows } from './personal.js';
import { subdialRows, subdialNotes } from './subdials.js'; // small dials: one row each for the watchmaker
import { settingSaid } from './gems.js'; // gems: how a set stone is held, in the sheet's words
import { detailRows, stoneOf, inlayOf, stoneWord, textsOf, TINTS, CASE_TINT_KINDS, INLAY_SHAPES, STONE_CUTS, HOSTS, DETAIL_KINDS } from './details.js'; // free design: exact colours, placed details and text edits, for the watchmaker
import { colourLabel } from './colours.js';
import { CROWN_DEG, movementTurn } from './consequences.js'; // where the crown stands and how far the movement is turned for it: the same figures the drawing reads
import { buckleOf, buckleWidthOf, strapHolesOf, strapTailOf, MARK_OPTIONS, SYMBOLS } from './catalog.js';
import { CALIBERS as _CAL, claspOf, markerMakeOf, dateHour, isElectric, METAL_BANDS, LEATHERS, PART_ORIGIN } from './catalog.js';
import { movementWords, originLabel, originsOf, accuracyPromise, calibreFacts, buyerNotes, notShown, NOT_SHOWN } from './guide.js';

export const FROM_DRAWING = 'to be taken from the calibre\'s technical drawing';

export const SOURCE_LEGEND = {
  catalogue: 'Listed in the Trait catalogue. Confirm calibre data against the current manufacturer drawing.',
  engine: 'Calculated by the Trait engine from the chosen design.',
  proposed: 'Proposed starting point. The maker must confirm or replace it before cutting.',
  drawing: `Not held by Trait: ${FROM_DRAWING}.`,
  client: 'Chosen by the client.',
};

const r2 = (n) => Math.round(n * 100) / 100;
/** A catalogue label inside a sentence: its first letter small, unless it is an abbreviation or a trade name (NATO, FKM, Super-LumiNova). */
const lower = (s) => (/^([A-Z0-9]{2,}|Super-)/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1));
/** An hour as it is said: 3, or 4:30 for a place between two hours. */
const hourSay = (h) => (Number.isInteger(h) ? String(h) : `${Math.floor(h)}:30`);
const HOUR = (h) => `${hourSay(h)} o'clock (${(h % 12) * 30} deg)`;
/** A colour as the sheet gives it everywhere: its name and its exact code, "blue (#2456c8)". */
const col = (hex) => colourLabel(hex) || String(hex);
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** Chapter ring width, proposed. An unmapped ring takes the full width. */
const RING_WIDTH = { full: 2.6, slim: 1.4, arc: 2.6, none: 0 };
const LEATHER = ['calf', 'alligator', 'cordovan', 'lizard', 'ostrich', 'suede'];
const METAL_STRAP = ['bracelet', 'milanese'];
// Daily rate windows from secondary listings (see header). Other calibres get a proposal.
const RATE = { 'tmi-nh35a': '-20 to +40', 'tmi-nh38a': '-20 to +40', 'tmi-nh34a': '-20 to +40', 'miyota-9015': '-10 to +30', 'miyota-9039': '-10 to +30' };

/** Control characters and unpaired surrogates are not valid XML. */
const clean = (v) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '');
const esc = (v) => clean(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
/** Letter numerals Aleph to Yod-Bet: 12 is Yod-Bet, then Aleph (1) to Yod-Aleph (11). */
const HEBREW = ['', '\u05d0', '\u05d1', '\u05d2', '\u05d3', '\u05d4', '\u05d5', '\u05d6', '\u05d7', '\u05d8', '\u05d9', '\u05d9\u05d0', '\u05d9\u05d1'];
/** Character sets that must be spelled out hour by hour. */
const NUMERALS = { roman: ROMAN, hebrew: HEBREW };

/** All geometry used by both the dossier and the drawings, so they can never disagree. */
function geometry(design) {
  const d = normalize(design);
  d.customWork = clean(d.customWork).trim();
  const x = derive(d);
  const c = x.caliber;
  const D = d.caseDiameter;
  const L = x.caseLength;
  const shaped = Boolean(x.shape.shapedDial);
  const bw = x.bezelWidth;
  const inset = Math.max(bw, x.wall);
  const bore = r2(D - 2 * x.wall);
  const openW = x.dialD;
  const openH = r2(L - 2 * inset);
  // The dial is always half a millimetre larger than its opening all round, so its edge is never seen. Where the bezel is no wider
  // than the wall, the bore is the opening: the dial then sits in a seat turned into the wall under the bezel (dialSeat).
  const dialW = r2(openW + 1);
  const dialH = shaped ? r2(openH + 1) : dialW;
  const boreH = r2(L - 2 * x.wall);
  const dialSeat = dialW > bore - 0.1 || (shaped && dialH > boreH - 0.1) ? { w: r2(dialW + 0.1), h: r2(dialH + 0.1), wall: r2(Math.min((D - dialW - 0.1) / 2, shaped ? (L - dialH - 0.1) / 2 : Infinity)) } : null;
  const crystalW = r2(Math.min(openW + 1.2, D - 0.8));
  const crystalH = shaped ? r2(Math.min(openH + 1.2, L - 0.8)) : crystalW;
  const ringWidth = r2((bore - c.casingD) / 2);
  const stack = Object.fromEntries(x.stack.map((s) => [s.key, s.mm]));
  const chrono = c.complications.includes('chrono');
  const screwDown = d.crown === 'screw-down';
  const threadedBack = d.caseShape === 'round';
  const dome = r2(({ flat: 0, domed: 0.6, box: 1.2 })[d.crystalShape]);
  const backMetal = d.caseMaterial === 'bronze' && d.caseback === 'solid' ? 'Steel or titanium (not bronze, to protect the skin)'
    : x.material.name;
  const rad = openW / 2;
  const skeleton = d.dialFinish === 'skeleton';
  // Turning the movement moves everything it drives: subdials, open heart, moon. The engine turns it a quarter for a stem at 12
  // and half a circle for a crown on the left, and not at all for a crown at 2 or 4 (consequences.js movementTurn): the sheet reads the same.
  const turn = d.dialTurn === 'sideways' ? 0 : ({ 9: -3, 6: 6 })[movementTurn(d)] ?? 0;
  const at = (h) => ((h + turn + 11) % 12) + 1;
  const crownHour = (CROWN_DEG[d.crownPosition] ?? 90) / 30 || 12;
  // what stands at an hour instead of a catalogue marker: the client's own stones, inlays or figures placed "as the hour markers"
  const ownMarkers = (x.details ?? []).filter((p) => p.host === 'markers' && p.n);
  const takenHours = new Set(ownMarkers.flatMap((p) => p.items.map((it) => it.hour)));
  const hasDateWindow = Boolean(c.datePos && d.dateWindow && !skeleton);
  return {
    d, x, c, D, L, shaped, bw, bore, openW, openH, dialW, dialH, dialSeat, crystalW, crystalH, ringWidth, stack, chrono, screwDown, threadedBack, dome, backMetal,
    skeleton, turn, hasDateWindow, ownMarkers, takenHours,
    at12: d.crownPosition === '12',
    crownHour, crownAt: hourSay(crownHour),
    // the push-buttons stand where the engine drew them
    pushers: chrono ? (x.crown?.pushers?.length ? x.crown.pushers : [crownHour * 30 - 30, crownHour * 30 + 30]).map((deg) => ((deg % 360) + 360) % 360) : [],
    // the date keeps the place the client chose, as drawn; when the movement is turned that needs a disc printed for it
    datePos: c.datePos ? dateHour(d) ?? c.datePos : null,
    moonPos: c.moon && !skeleton ? at(c.moon) : null, gaugePos: c.gauge && !skeleton ? at(c.gauge) : null,
    subdials: skeleton && !x.subdials.own ? c.subdials.map(at) : x.subdials.list.map((p) => p.at).filter(Boolean), // small dials: the ones on this watch, where they really stand
    subList: x.subdials.list,
    heartPos: at(9),
    chapterW: skeleton ? (RING_WIDTH[d.chapterRing] ?? RING_WIDTH.full) : 0,
    stoneIndices: d.gemSetting === 'indices' && x.dialStones > 0,
    pave: d.gemSetting === 'pave' && x.dialStones > 0,
    lugLen: r2((x.lugToLug - L) / 2),
    // the crown as the engine sized and drew it (its size choice included)
    crownD: Math.round((x.crown?.dia ?? (screwDown ? 6 : 5)) * 10) / 10,
    crownT: Math.round((x.crown?.body ?? Math.min(screwDown ? 4 : 3.4, x.thickness * 0.55)) * 10) / 10,
    windowD: d.caseback === 'display' ? r2(Math.min(c.movementD - 2, D - 9, openH)) : 0,
    hourLen: r2(rad * 0.62), minuteLen: r2(rad * 0.9), secondLen: r2(rad * 0.93),
    subR: r2(rad * 0.48), // schematic only; the real centre distance comes from the drawing
    openHeart: c.complications.includes('openheart') && !skeleton,
    gmt: c.complications.includes('gmt'),
  };
}

/** Hour positions that can carry a marker or a stone. */
function hourPositions(g) {
  const set = new Set(g.subdials);
  if (g.hasDateWindow) set.add(g.datePos);
  if (g.openHeart) set.add(g.heartPos);
  for (const pos of [g.moonPos, g.gaugePos]) if (pos) set.add(pos);
  // An upper-arc chapter ring runs from 9 through 12 to 3 (proposed).
  const inArc = (h) => !(g.skeleton && g.d.chapterRing === 'arc') || h >= 9 || h <= 3;
  return Array.from({ length: 12 }, (_, i) => (i === 0 ? 12 : i)).filter((h) => !set.has(h) && inArc(h));
}

/** Applied or printed markers. Stones at the hours replace them. */
function markerList(g) {
  return g.d.markers === 'none' || g.stoneIndices ? [] : hourPositions(g).filter((h) => !g.takenHours.has(h));
}

const stoneHours = (g) => (g.stoneIndices ? hourPositions(g).filter((h) => !g.takenHours.has(h)) : []);


function handSizes(c) {
  const main = c.hands.split('+')[0].split('/').map((s) => s.trim());
  return main.length === 3 ? main : [null, null, null];
}

// ---------------------------------------------------------------- dimensions
function dimensionList(g) {
  const { d, x, c } = g;
  const out = [];
  const add = (group, label, value, unit, source, tolerance) => out.push({ group, label, value, unit, source, ...(tolerance && { tolerance: `${tolerance} (proposed)` }) });
  const dwg = (group, label) => add(group, label, FROM_DRAWING, '', 'drawing');

  add('Case', d.caseShape === 'round' ? 'Case diameter' : 'Case width', g.D, 'mm', 'client', '+/-0.05 mm');
  add('Case', 'Case length (without lugs)', g.L, 'mm', 'engine', '+/-0.05 mm');
  add('Case', 'Lug to lug', x.lugToLug, 'mm', 'engine', '+/-0.10 mm');
  add('Case', 'Total thickness', x.thickness, 'mm', 'engine', '+/-0.15 mm');
  add('Case', 'Case wall', x.wall, 'mm', 'engine');
  add('Case', 'Case bore (width minus two walls)', g.bore, 'mm', 'engine', '+0.05/-0 mm');
  add('Case', 'Smallest case width this combination allows', x.minCaseD, 'mm', 'engine');
  add('Case', 'Lug width (between lugs)', d.lugWidth, 'mm', 'client', '+0.10/-0 mm');
  add('Case', 'Lug projection beyond case, each end', g.lugLen, 'mm', 'engine');
  if (d.lugStyle === 'wire') add('Case', 'Lug wire diameter', 1.8, 'mm', 'proposed');
  else add('Case', 'Lug thickness (side wall of each lug)', 2.2, 'mm', 'proposed');
  if (g.at12) add('Case', 'Lug projection left beyond the crown at 12', r2(Math.max(0, g.lugLen - g.crownT)), 'mm', 'engine');
  add('Case', 'Spring bar hole diameter', d.waterResistance >= 200 ? 1.2 : 1.0, 'mm', 'proposed');

  for (const s of x.stack) add('Stack', `${s.label} layer height`, s.mm, 'mm', 'engine');

  add('Bezel', 'Bezel width', g.bw, 'mm', d.bezel === 'gemset' ? 'engine' : 'catalogue');
  add('Bezel', 'Bezel height', BEZELS[d.bezel].height, 'mm', 'catalogue');

  add('Crystal', 'Crystal thickness', x.crystalT, 'mm', 'engine', '+/-0.05 mm');
  add('Crystal', 'Rise above flat (dome or box)', g.dome, 'mm', 'engine');
  add('Crystal', g.shaped ? 'Crystal outline width' : 'Crystal diameter', g.crystalW, 'mm', 'proposed', '+0/-0.03 mm');
  if (g.shaped) add('Crystal', 'Crystal outline height', g.crystalH, 'mm', 'proposed', '+0/-0.03 mm');

  add('Dial', g.shaped ? 'Visible dial opening width' : 'Visible dial opening', g.openW, 'mm', 'engine');
  if (g.shaped) add('Dial', 'Visible dial opening height', g.openH, 'mm', 'engine');
  if (g.skeleton) {
    if (g.chapterW) {
      add('Dial', g.shaped ? 'Chapter ring outer width' : 'Chapter ring outer diameter', g.dialW, 'mm', 'proposed', '+0/-0.05 mm');
      if (g.shaped) add('Dial', 'Chapter ring outer height', g.dialH, 'mm', 'proposed', '+0/-0.05 mm');
      add('Dial', 'Chapter ring visible width', g.chapterW, 'mm', 'proposed', '+/-0.05 mm');
      add('Dial', 'Chapter ring thickness', g.stack.dial, 'mm', 'engine', '+/-0.03 mm');
      dwg('Dial', 'Chapter ring fixing points on the movement');
    }
    dwg('Dial', 'Openworking cut lines, jewel seats and minimum web left round each hole and screw');
  } else {
    add('Dial', g.shaped ? 'Dial blank width' : 'Dial blank diameter', g.dialW, 'mm', 'proposed', '+0/-0.05 mm');
    if (g.shaped) add('Dial', 'Dial blank height', g.dialH, 'mm', 'proposed', '+0/-0.05 mm');
    add('Dial', 'Dial thickness', g.stack.dial, 'mm', 'engine', '+/-0.03 mm');
    if (g.dialSeat) {
      add('Dial', g.shaped ? 'Dial seat in the case, width (turned into the wall under the bezel)' : 'Dial seat in the case, diameter (turned into the wall under the bezel)', g.dialSeat.w, 'mm', 'proposed', '+0.05/-0 mm');
      if (g.shaped) add('Dial', 'Dial seat in the case, height', g.dialSeat.h, 'mm', 'proposed', '+0.05/-0 mm');
      add('Dial', 'Case wall left at the dial seat', g.dialSeat.wall, 'mm', 'proposed');
    }
    dwg('Dial', 'Dial feet: number, position and diameter');
    dwg('Dial', 'Centre hole diameter');
  }
  if (g.hasDateWindow) {
    dwg('Dial', `Date window centre distance, at ${HOUR(g.datePos)}`);
    dwg('Dial', 'Date window width and height (match the date disc numerals)');
  }
  for (const pos of g.subdials) dwg('Dial', `Subdial axis distance from centre, at ${HOUR(pos)}`);
  if (g.openHeart) dwg('Dial', `Open-heart aperture centre and size, at ${HOUR(g.heartPos)}`);

  add('Movement', 'Movement diameter', c.movementD, 'mm', 'catalogue');
  add('Movement', 'Casing diameter', c.casingD, 'mm', 'catalogue');
  add('Movement', 'Movement height', c.height, 'mm', 'catalogue');
  add('Movement', 'Radial space between casing diameter and case bore', g.ringWidth, 'mm', 'engine');
  dwg('Movement', 'Stem height (crown tube axis)');
  dwg('Movement', 'Stem thread size');
  dwg('Movement', 'Casing clamps, screws and dial fixing');

  const [h, m, s] = handSizes(c);
  [['Hour', h], ['Minute', m], [c.subdials.length ? 'Centre (seconds or chronograph)' : 'Seconds', s]].forEach(([name, size]) => {
    if (size) add('Hands', `${name} hand fitting hole`, Number(size), 'mm', 'catalogue'); else dwg('Hands', `${name} hand fitting hole`);
  });
  if (g.gmt) dwg('Hands', 'GMT hand fitting hole');
  if (c.subdials.length) dwg('Hands', 'Subdial hand fitting holes and lengths');
  add('Hands', 'Hand stack height allowance of calibre', c.handStack, 'mm', 'catalogue');
  add('Hands', 'Hour hand length from axis', g.hourLen, 'mm', 'proposed');
  add('Hands', 'Minute hand length from axis', g.minuteLen, 'mm', 'proposed');
  add('Hands', 'Centre seconds hand length from axis', g.secondLen, 'mm', 'proposed');

  add('Crown', 'Crown head diameter', g.crownD, 'mm', 'proposed');
  add('Crown', 'Crown head length', g.crownT, 'mm', 'proposed');
  dwg('Crown', 'Stem cut length (after trial fit in the finished case)');

  if (d.caseback === 'display') add('Caseback', 'Display window diameter', g.windowD, 'mm', 'proposed');

  const flex = !['bracelet', 'milanese', 'nato'].includes(d.strap);
  add('Strap', 'Width at lugs', d.lugWidth, 'mm', 'client');
  add('Strap', claspOf(d) === 'pin' ? 'Width at buckle' : 'Width at clasp', buckleWidthOf(d), 'mm', d.strapTaper === 'classic' ? 'proposed' : 'client'); // buckle and clasp: the engine's width, which the buckle is made to
  add('Strap', 'Client wrist circumference', d.wrist, 'cm', 'client');
  if (flex) {
    add('Strap', 'Pin holes', strapHolesOf(d)[0], 'holes', d.strapHoles === 'six' ? 'proposed' : 'client'); // strap details
    add('Strap', 'Pin hole spacing', strapHolesOf(d)[1], 'mm', d.strapHoles === 'six' ? 'proposed' : 'client');
    add('Strap', 'Long piece length (holes)', r2(d.wrist * 10 * 0.68 + strapTailOf(d)), 'mm', d.strapTail === 'regular' ? 'proposed' : 'client');
    add('Strap', 'Short piece length (buckle)', r2(d.wrist * 10 * 0.44), 'mm', 'proposed');
  } else {
    add('Strap', d.strap === 'nato' ? 'One-piece strap length' : 'Finished inside length including case', d.strap === 'nato' ? 280 : d.wrist * 10 + 7, 'mm', 'proposed');
  }
  add('Strap', 'Spring bar length (nominal, between lugs)', d.lugWidth, 'mm', 'engine');
  if (d.strap === 'bracelet') add('Strap', 'Clasp spring bar length (nominal)', buckleWidthOf(d), 'mm', 'engine');
  add('Strap', 'Spring bar diameter', d.waterResistance >= 200 ? 1.8 : 1.5, 'mm', 'proposed');

  if (x.gemCount) {
    add('Stones', 'Stone diameter', d.gemSize, 'mm', 'client', '+/-0.02 mm');
    add('Stones', d.gemSetting === 'baguette' ? 'Stone count (round-stone estimate, baguette layout sets the real number)' : 'Stone count', x.gemCount, 'pcs', 'engine');
    add('Stones', 'Pitch along setting line', r2(d.gemSize + 0.1), 'mm', 'engine');
    add('Stones', g.shaped ? 'Setting line inset from case outline' : 'Setting line diameter', g.shaped ? r2(g.bw / 2) : r2(g.D - g.bw), 'mm', 'engine');
  }
  if (g.stoneIndices || g.pave) {
    if (!x.gemCount) add('Stones', 'Stone diameter', d.gemSize, 'mm', 'client', '+/-0.02 mm');
    add('Stones', g.pave ? 'Dial pav\u00e9 stone count (area estimate)' : 'Dial index stone count', g.pave ? x.dialStones : stoneHours(g).length, 'pcs', 'engine');
  }
  return out;
}

// ---------------------------------------------------------------- finishing
const CASE_FINISH = {
  brushed: 'Machine, deburr, then directional satin brushing: straight along the flanks and lugs, circular on the bezel face. Keep edges crisp.',
  polished: 'Machine, sand progressively, then mirror polish on hard wheels so edges stay sharp. No rounded lug tips.',
  mixed: 'Brush lug tops and main flats, mirror polish bevels and bezel. Mask between operations so the transition line is clean.',
  beadblast: 'Machine, deburr, then fine media bead-blast to an even matte surface. Mask gasket seats, threads and sealing faces.',
};
// Each table is keyed by a catalogue value. A value with no entry falls back to a generic
// instruction and an open point, so a new catalogue option can never stop the dossier.
const unwritten = (kind, value) => `No written process for ${kind} "${value}": agree material, method and checks with the maker before work starts (open point).`;

const DIALS = {
  matte: { material: 'Brass', process: 'Brass blank, surface preparation, matte lacquer or grained paint, cure, pad-print scale.' },
  gradient: { material: 'Brass', process: 'Brass blank, fine sunburst or matte ground, colour sprayed light at the centre and shaded to near black at the edge (fumé), clear coat, pad-print.', qc: 'Shading even all round and centred on the centre hole; no spray rings.', risk: 'Sprayed gradients vary between batches: the client approves a sample dial.' },
  sunburst: { material: 'Brass', process: 'Brass blank, radial sunburst brushing from the centre, plate or translucent lacquer to colour, clear coat, pad-print.' },
  guilloche: { material: 'Brass or silver', process: 'Brass or silver blank, engine-turned pattern, translucent lacquer or plating to colour, pad-print on a smooth reserved band.', qc: 'Grooves crisp and evenly spaced, pattern centred on the centre hole under 10x.' },
  enamel: { material: 'Vitreous enamel on copper or precious metal', process: 'Copper or precious-metal blank, counter-enamel on the back, sifted vitreous enamel fired in several passes, flatten, final fire, fired or printed scale. Make at least one spare blank.', qc: 'No cracks, pits, bubbles or chips under 10x; dial flat.', risk: 'Enamel cracks if the dial or its feet are flexed.' },
  meteorite: { material: 'Iron meteorite on brass', process: 'Slice iron meteorite, grind flat, etch to reveal the crystal pattern, seal and passivate against rust, mount on a brass backing.', qc: 'No rust spots or open inclusions; sealant complete.', risk: 'Meteorite is brittle and can rust: handle the slice with a backing plate and seal it.' },
  mop: { material: 'Mother of pearl on brass', process: 'Select mother-of-pearl slice, grind to thickness, bond to a brass backing with colour beneath, pad-print.', qc: 'No cracks or delamination under 10x.', risk: 'Mother of pearl cracks easily at dial feet and holes: use a brass backing.' },
  skeleton: { material: 'No dial plate: openworked movement and chapter ring', process: 'No dial plate. The movement is openworked and a separate chapter ring carries the scale.' },
  lacquer: { material: 'Lacquer on brass', process: 'Brass blank, degrease and prime, several thin lacquer coats cured between passes in a dust-controlled booth, flat and polish to depth, pad-print scale.', qc: 'No dust inclusions, orange peel or edge pull-back under 10x; adhesion checked on a test coupon.', risk: 'Lacquer chips at holes and edges: cut holes before the final coats or with a support.' },
  stone: { material: 'Hardstone slice on brass backing', process: 'Saw a thin slice wet, lap flat and polish, bond to a brass backing that carries the feet, drill the centre hole supported from behind. Make at least one spare slice.', qc: 'No cracks, chips or glue voids under 10x, viewed with raking light; surface flat.', risk: 'Hardstone is brittle: never press hands against an unsupported slice and do not clean it ultrasonically.' },
  marquetry: { material: 'Marquetry on brass', process: 'Cut pieces to the approved pattern, lay them one by one on a brass base plate with a stable adhesive, level, seal. Feet are on the base plate. Make at least one spare.', qc: 'No gaps, lifted pieces or adhesive show-through under 10x.', risk: 'Natural fibres move with humidity and fade in strong light: seal the surface and keep the humidity controlled during assembly.' },
};

const DIAL_ARTS = {
  classic: {},
  hobnail: { process: 'Pattern: Clous de Paris, two crossing sets of V grooves leaving rows of small pyramids, cut on a straight-line engine.' },
  barleycorn: { process: 'Pattern: barleycorn (grain d\'orge), cut on a rose engine, centred on the hand axis.' },
  wave: { process: 'Pattern: waves, cut on a rose or straight-line engine; agree amplitude and spacing on a test plate.' },
  basketweave: { process: 'Pattern: basket weave, short alternating groups of straight grooves cut on a straight-line engine.' },
  cloisonne: { process: 'Cloisonn\u00e9: bend fine gold or silver wire to the artwork, fix it to the base, fill each cell with enamel and fire in several passes, then flatten and polish.' },
  champleve: { process: 'Champlev\u00e9: engrave or cut the cells out of a metal base, leaving the outlines standing, fill with enamel, fire in several passes and flatten.' },
  flinque: { process: 'Flinqu\u00e9: engine-turn the metal base first, then fire translucent enamel over it so the pattern shows through.' },
  onyx: { material: 'Onyx slice on brass backing', process: 'Stone: onyx (black chalcedony).' },
  lapis: { material: 'Lapis lazuli slice on brass backing', process: 'Stone: lapis lazuli; choose the slice for colour and pyrite fleck, and avoid soft calcite patches. No solvents or acids.' },
  malachite: { material: 'Malachite slice on brass backing', process: 'Stone: malachite, soft and sensitive to acids and heat. Cut and lap wet with dust extraction and lay the banding as approved.' },
  straw: { material: 'Straw marquetry on brass', process: 'Straw: split, flatten and dye the stems, then lay the strips side by side following the grain pattern.' },
  wood: { material: 'Wood veneer on brass', process: 'Wood: use seasoned veneer from a documented source and orient the grain as approved.' },
};

const DIAL_LAYOUTS = {
  standard: '',
  sector: 'Sector layout: separate the central field, hour track and minute track with concentric and radial lines, each zone masked and finished in turn.',
  sandwich: 'Sandwich dial: cut the markers through the upper plate, coat the lower plate fully with luminous material, then join the two plates concentric. The engine allows extra height.',
  layered: 'Multi-level dial: make the lower plate and the upper ring or plate separately, finish each, then join them concentric with pins or bonding. The engine allows 0.5 mm extra height.',
};

const BRIDGE_STYLES = {
  openworked: 'Geometric openwork: straight and circular cuts to the approved drawing.',
  scroll: 'Engraved scrollwork: pierce the plate and bridges, then hand-engrave scrolls on the remaining webs.',
};
const BRIDGE_FINISHES = {
  grained: 'Straight-grain the flats in one direction, bevel and polish every edge.',
  frosted: 'Frost the flats evenly, keep bevels and jewel sinks clean.',
  polished: 'Hand-polish every bevel, including the inner angles, and finish the flats to match.',
};
const BRIDGE_COLORS = {
  rhodium: 'Rhodium plate.', gilt: 'Gilt (gold plate).', rose: 'Rose-gold plate.', black: 'Black galvanic or PVD coating.', blue: 'Blue galvanic or PVD coating.',
};
const CHAPTER_RINGS = {
  full: 'Full ring round the whole opening.', slim: 'Narrow ring round the whole opening.', arc: 'Upper arc only, from 9 through 12 to 3 (proposed).', none: 'No chapter ring.',
};

const CASE_STYLE_LUGS = {
  classic: 'Lugs machined with the case middle.',
  teardrop: 'Teardrop lugs: machine a swelling drop profile on each lug and blend it into the case by hand.',
  wire: 'Wire lugs: form each lug from wire, then solder or laser-weld to the case middle before final finishing; check alignment on a jig and pressure-test the case afterwards.',
  integrated: 'Integrated lugs: the case flows into the strap or bracelet; machine the case ends and the first links or strap ends as one design.',
};

const CROWNS = {
  knurled: 'Knurled or fluted grip',
  onion: 'Ribbed onion profile: turn the bulb, cut the ribs',
  cabochon: 'Turn the head with a collet seat, then set the cabochon in the outer face after finishing and coating',
  conical: 'Conical pilot profile with a deeply cut grip',
};

const BEZEL_WORK = {
  smooth: 'Mirror polish (or match the case finish if the client prefers).',
  dive: 'Grip edge machined; scale applied as below.',
  gmt: 'Grip edge machined; 24-hour scale applied as below.',
  tachymeter: 'Turn the bezel to profile.',
  fluted: 'Cut flutes, then mirror polish each facet.',
  gemset: 'Cut seats, set stones, then final polish.',
  stepped: 'Turn concentric steps, finish each step separately and keep the step edges sharp.',
  coin: 'Mill an even coin-edge reeding round the flank, deburr, polish the top face.',
};

const MARKERS = {
  batons: { material: 'Brass, applied', process: 'Cut, facet and plate each baton; fit feet through the dial and fix from behind.' },
  arabic: { material: 'Applied or printed (confirm)', process: 'Print or apply Arabic numerals from original artwork.' },
  'arabic-raised': { material: 'Brass, applied', process: 'Raised Arabic numerals: machine or stamp each numeral with feet, finish, fit and fix from behind.' },
  breguet: { material: 'Applied or printed (confirm)', process: 'Slanted, script-like Breguet numerals drawn as original artwork, then applied or printed.' },
  roman: { material: 'Applied or printed (confirm)', process: 'Print or apply Roman numerals from original artwork.' },
  hebrew: { material: 'Applied or printed (confirm)', process: `Hebrew letter numerals: 12 is ${HEBREW[12]}, then ${HEBREW[1]} to ${HEBREW[11]} for 1 to 11. The dial maker draws original artwork, then prints or applies the letters; the client approves a proof drawing before production.` },
  dots: { material: 'Applied or printed (confirm)', process: 'Large round lume plots in metal surrounds, larger at 12, 3, 6 and 9.' },
  none: { material: 'None', process: 'No hour markers.' },
};

const MARKER_TONES = { silver: 'silvered', gilt: 'gilt', black: 'black', white: 'white', blue: 'blue' };

const HAND_STYLES = {
  baton: 'Straight baton profile.',
  dauphine: 'Dauphine: faceted tapering profile with a central ridge; polish the two facets separately.',
  sword: 'Sword: broad blade with a pointed tip and a lume channel.',
  mercedes: 'Mercedes-style hour hand with a three-spoke circle; broad minute hand. Keep the artwork original.',
  leaf: 'Leaf: slim curved blade, rounded and polished.',
  breguet: 'Breguet: slim hands with an open ring near the tip.',
  cathedral: 'Cathedral: pierced, arched sections filled with lume between thin ribs.',
  syringe: 'Syringe: broad barrel with a fine needle tip.',
  openworked: 'Openworked: pierce the centre of each blade, bevel the edges, keep the boss full.',
};
const HAND_PROCESS = {
  silver: 'Brass or steel blanks, polished, rhodium plated.',
  gold: 'Brass or steel blanks, polished, gilt (gold plated).',
  black: 'Brass or steel blanks, black lacquer or black plating.',
  blued: 'Steel blanks, polished first, then heat-blued to one even colour as a matched set. Do not paint.',
  white: 'Brass blanks, white lacquer.',
  'blue-painted': 'Brass or steel blanks, blue lacquer in one even flat tone. Not heat-blued: say so on the papers.',
};
const STRAP_PROCESS = {
  calf: 'Cut, skive, line and seal edges.',
  alligator: 'Cut from documented CITES-compliant skin, line and seal edges.',
  cordovan: 'Cut from shell cordovan, line and burnish edges.',
  lizard: 'Cut from documented CITES-compliant skin, skive thin, line and seal edges.',
  ostrich: 'Cut from ostrich leather, matching the quill pattern on both pieces, line and seal edges.',
  suede: 'Cut from suede with the nap running the same way on both pieces, line, finish edges and apply a water repellent suited to the leather.',
  rubber: 'Mould or cut-to-length FKM, de-flash, check for tear lines.',
  nato: 'Woven textile, heat-sealed ends and holes, fitted with keepers.',
  silicone: 'Moulded silicone, de-flashed; check for tear lines at the holes and the bar tunnels.',
  canvas: 'Woven canvas or sailcloth over a padded core, lined, edges stitched and sealed.',
  bracelet: 'Links and end links machined to the case, finished to match the case, deburred so no hair is caught.',
  milanese: 'Woven metal mesh, finished to match the case, end pieces welded or clamped.',
};
const STITCHING = {
  tonal: 'Stitch in thread matched to the strap colour.',
  contrast: 'Stitch in a contrasting thread (colour to be agreed).',
  none: 'No visible stitching: bond and edge-finish so the layers cannot part.',
};

const GEM_SETTINGS = {
  bezel: 'Round brilliants on the bezel.',
  baguette: 'Baguettes on the bezel: cut tapered stones to the ring, set them in a channel with no gaps.',
  indices: 'Stones as hour markers: one collet per hour, pinned or screwed to the dial or ring from behind.',
  pave: 'Pav\u00e9 dial: drill seats in a metal dial thick enough for the stones, raise grains, set row by row, then plate or finish.',
};

const MOTIFS = {
  none: '', scroll: 'scrollwork', geometric: 'a geometric pattern', floral: 'a floral pattern', waves: 'a wave pattern',
};
const ENGRAVE_ON = { bezel: ['bezel'], case: ['case'], 'case-bezel': ['case', 'bezel'], movement: ['movement'] };

/** Entry for a catalogue value, or the generic instruction. `shape` builds it for object tables. */
const entry = (table, kind, value, shape = (text) => text) => (Object.hasOwn(table, value) ? table[value] : shape(unwritten(kind, value)));

/** Every table that applies to this design, for the open points. */
function unmapped(g) {
  const { d } = g;
  const used = [
    ['dial finish', DIALS, d.dialFinish], ['dial technique', DIAL_ARTS, d.dialArt], ['dial layout', DIAL_LAYOUTS, d.dialLayout],
    ['case finish', CASE_FINISH, d.caseFinish], ['lug style', CASE_STYLE_LUGS, d.lugStyle], ['crown style', CROWNS, d.crownStyle], ['crown position', CROWN_DEG, d.crownPosition],
    ['bezel', BEZEL_WORK, d.bezel], ['markers', MARKERS, d.markers], ['hand style', HAND_STYLES, d.handStyle], ['hand colour', HAND_PROCESS, d.handColor],
    ['strap', STRAP_PROCESS, d.strap],
    ...(LEATHER.includes(d.strap) ? [['stitching', STITCHING, d.stitching]] : []),
    ...(d.markerColor === 'auto' ? [] : [['marker colour', MARKER_TONES, d.markerColor]]),
    ...(d.gem === 'none' ? [] : [['stone setting', GEM_SETTINGS, d.gemSetting]]),
    ...(d.engravingMotif === 'none' ? [] : [['engraving motif', MOTIFS, d.engravingMotif], ['engraving place', ENGRAVE_ON, d.engravingOn]]),
    ...(g.skeleton ? [['bridge style', BRIDGE_STYLES, d.bridgeStyle], ['bridge finish', BRIDGE_FINISHES, d.bridgeFinish], ['bridge colour', BRIDGE_COLORS, d.bridgeColor], ['chapter ring', CHAPTER_RINGS, d.chapterRing]] : []),
  ];
  return used.filter(([, table, value]) => !Object.hasOwn(table, value)).map(([kind, , value]) => unwritten(kind, value));
}

/** Where the decorative engraving goes: any of 'case', 'bezel', 'movement'. */
const engraved = (g) => (g.d.engravingMotif === 'none' ? [] : ENGRAVE_ON[g.d.engravingOn] ?? [g.d.engravingOn]);
const motif = (g) => (Object.hasOwn(MOTIFS, g.d.engravingMotif) ? MOTIFS[g.d.engravingMotif] : `the "${g.d.engravingMotif}" motif`);
const decorate = (g, part) => (engraved(g).includes(part) ? ` Hand-engrave ${motif(g)} from approved original artwork after surface finishing${g.d.coating === 'none' || part === 'movement' ? '' : ' and before coating'}.` : '');

const markerTone = (d) => (d.markerTint ? `colour: ${col(d.markerTint)}, ${TINTS.markerTint.how}` : d.markerColor === 'auto' ? `${markerMakeOf(d) === 'applied' ? 'metal tone' : 'colour'} matched to the hands (${d.handTint ? col(d.handTint) : OPTIONS.handColor[d.handColor]})` : `colour: ${MARKER_TONES[d.markerColor] ?? d.markerColor}`);

// ---------- what the client chose, in one wording for the summary, the parts list and finishing (begin) ----------
// A free colour (details.js TINTS) replaces the catalogue colour of its part everywhere, never in a footnote only.
/** The colour of the main hands, and of the seconds hand, which may have its own. */
const handColour = (d) => `${d.handTint ? `${col(d.handTint)}, lacquered` : lower(OPTIONS.handColor[d.handColor])}${d.handTipTint ? `, tips ${col(d.handTipTint)}` : ''}`;
const secondsColour = (d) => (d.secondsTint ? `${col(d.secondsTint)}, lacquered` : d.handTint ? `${col(d.handTint)}, lacquered` : lower(OPTIONS.handColor[d.handColor]));
const handLumeWords = (d) => (d.lume === 'none' ? '' : d.handLume === 'plain' ? ', plain hands, no glow' : `, luminous fill${d.handLumeTint ? ` pigmented ${col(d.handLumeTint)}` : ''}`);
const SCALED = ['dive', 'gmt', 'tachymeter'];
/** The colour of a bezel insert; '' when the scale is cut into the metal itself. */
const bezelColour = (d) => (d.bezelColor === 'metal' && SCALED.includes(d.bezel) ? '' : d.bezelTint ? col(d.bezelTint) : d.bezelColor === 'metal' ? '' : OPTIONS.bezelColor[d.bezelColor]);
/** A free colour on a bezel that has no insert: the ring itself is coloured. */
const bezelRingTint = (d) => (d.bezelTint && !(SCALED.includes(d.bezel) && d.bezelColor !== 'metal') ? d.bezelTint : '');
/** The case coating: a free colour, a catalogue coating, or none. */
const caseCoat = (d) => (d.caseTint ? `coated ${col(d.caseTint)} (${lower(CASE_TINT_KINDS[d.caseTintKind] ?? 'coating')})` : lower(OPTIONS.coating[d.coating]));
const chapterColour = (d) => (d.chapterTint ? `${col(d.chapterTint)}, ${TINTS.chapterTint.how}` : lower(OPTIONS.chapterColor[d.chapterColor]));
const origin = (d, key) => (d[key] && d[key] !== 'any' ? ` Made in: ${PART_ORIGIN[d[key]]}.` : '');
/** A stone's own name, and whether it is natural or grown: said when the name says it, asked for when it does not. */
function stoneFacts(material) {
  const st = stoneOf(material), name = st.free ? String(material) : st.name;
  const nature = /natural|laboratory/.test(name) ? '' : /zirconia|moissanite|glass/.test(name) ? 'an imitation stone, to be invoiced as such' : /pearl$/.test(name) && !/mother/.test(name) ? 'natural or cultured: to be agreed with the client and written on the invoice' : 'natural or laboratory-grown: to be agreed with the client and written on the invoice';
  return { st, name, nature };
}
/** The client's own stones, inlays and figures that sit on another part: said in that part's own row too. */
const onPart = (g, host) => (g.x.details ?? []).filter((p) => p.host === host && ['stones', 'inlay'].includes(p.kind) && p.n);
const setWords = (p) => (p.kind === 'stones' ? `${p.n === 1 ? `one ${stoneWord(p.material, 1)}` : `${p.n} ${stoneWord(p.material, p.n)}`}, ${p.sizeMm} mm` : `${plural(p.n, `${inlayOf(p.material).said || 'enamel'} inlay`)}, ${p.sizeMm} mm`);
const marksAt = (g, place) => (g.x.personal?.marks ?? []).filter((p) => p.ok && p.place === place);
/** What the end of the crown carries besides its grip: the client's stone, inlay or mark. */
const crownExtras = (g) => [
  ...onPart(g, 'crown').map((p) => `the end set with ${setWords(p)} (detail ${p.index + 1})`),
  ...marksAt(g, 'crown').map((p) => `the end ${p.technique} with the client's mark (mark ${p.index + 1})`),
];
/** The watch weighed part by part. The head is the engine's figure; the band is worked out from its real width and length, the buckle from its metal. */
function weights(g) {
  const { d, x } = g, metal = METAL_STRAP.includes(d.strap);
  const engineBand = metal ? 9.5 * x.material.density : d.strap === 'rubber' ? 25 : d.strap === 'silicone' ? 20 : 14; // what engine.js adds for any band (kept in step with it)
  const head = Math.round(x.weight - engineBand), buckle = buckleOf(d).grams;
  const width = (d.lugWidth + buckleWidthOf(d)) / 2, length = Math.max(70, d.wrist * 10 + 7 - x.lugToLug);
  const band = Math.max(3, Math.round(d.strap === 'bracelet' ? (length * width * (d.braceletLinks === 'folded' ? 2.6 * 0.6 : 3.6 * 0.9) / 1000) * x.material.density
    : d.strap === 'milanese' ? (length * width * (1.4 + d.lugWidth * 0.06) * 0.7 / 1000) * x.material.density
      : engineBand * (width / 19) * (d.strap === 'nato' ? 1 : length / 130)));
  return { head, band, buckle, total: head + band + buckle };
}
function weightText(g) {
  const { d, x } = g, w = weights(g), pin = claspOf(d) === 'pin';
  const bandName = d.strap === 'bracelet' ? 'bracelet' : d.strap === 'milanese' ? 'mesh band' : `strap (${lower(OPTIONS.strap[d.strap])})`;
  return `About ${w.total} g on the wrist. This is an estimate worked out from volumes, not a weighed figure: allow a fifth either way. Watch head about ${w.head} g; ${bandName} about ${w.band} g; ${pin ? 'buckle' : 'clasp'} about ${w.buckle} g.${x.material.precious || buckleOf(d).material.precious ? ' Precious metal is weighed and recorded by the watchmaker: never quote metal from this estimate.' : ''}`;
}
/** The words on the back as the client wrote them, line by line, and how the engine set them. */
function backWords(g) {
  const { d, x } = g, back = x.personal?.back;
  const lines = [d.engraving, d.engraving2, d.engraving3].filter(Boolean).map(clean);
  if (!lines.length || !back) return null;
  const exact = lines.map((l, i) => `Line ${i + 1}: \u201c${l}\u201d`).join('; ');
  const caps = back.lines.some((l, i) => l !== lines[i]);
  const set = back.set.map((it) => it.text);
  const wrapped = back.ok && back.where !== 'ring' && set.length !== lines.length;
  const where = back.where === 'ring' ? `around the ${back.ringW} mm metal ring of the glass back${back.set.length > 1 ? `, as ${back.set.length} separate runs` : back.lines.length > 1 ? ', the lines following one another with a dot between them' : ''}`
    : back.layout === 'arc' ? `${lower(OPTIONS.engravingLayout?.arc ?? 'on an arc')}, around the edge of the solid back (line 1 over the top, line 2 under it, line 3 across the middle)` : `${lower(OPTIONS.engravingLayout?.straight ?? 'straight')}, in lines across the middle of the solid back`;
  const lettering = `${OPTIONS.engravingFont[back.font]}${caps ? ', cut in capitals' : ''}`;
  const fits = back.ok
    ? `Lettering: ${lettering}, letters ${back.h} mm tall, ${where}; cut about 0.2 mm deep.${wrapped ? ` Too long for ${plural(lines.length, 'line')} at a legible size, so it is set as ${set.length} lines, every word kept: ${set.map((t) => `\u201c${t}\u201d`).join(' / ')}.` : ''}`
    : `DOES NOT FIT: at the smallest letters an engraver can cut legibly (0.8 mm) about ${back.fits} characters fit on a line of this ${back.where === 'ring' ? 'ring' : 'back'}, and the longest line has ${Math.max(...lines.map((l) => [...l].length))}. Nothing has been shortened. Lettering asked for: ${lettering}, ${where}. Agree a shorter text with the client, or a larger or solid back, before engraving.`;
  return { lines, exact, fits, ok: back.ok, where: back.where };
}
/** Every mark the client placed, one entry each, with what a watchmaker needs; a mark that cannot be placed says so. */
function markEntries(g) {
  const { d, x } = g, rows = new Map(personalRows(d, x).filter(([label]) => /^Mark \d+$/.test(label)).map(([label, value]) => [label, clean(value)]));
  return (x.personal?.marks ?? []).map((p, i) => {
    const what = p.kind === 'text' ? `\u201c${clean(p.text)}\u201d` : p.kind === 'logo' ? 'the client\u2019s own logo' : `${SYMBOLS[p.symbol]?.name ?? 'symbol'}${p.symbol === 'circle' && p.text ? ` with \u201c${clean(p.text)}\u201d` : ''}`;
    const how = MARK_OPTIONS.technique[p.technique] ?? 'To be agreed';
    return { index: i, name: p.kind === 'text' ? 'lettering' : p.kind === 'logo' ? 'logo' : lower(SYMBOLS[p.symbol]?.name ?? 'symbol'), how,
      spec: p.ok ? `${rows.get(`Mark ${i + 1}`) ?? what}.` : `${what}, ${lower(how)}: DOES NOT FIT where it was asked (${lower(MARK_OPTIONS.place[p.mark?.place ?? p.place] ?? 'the place chosen')}). ${clean(p.why ?? '')} It cannot be made there as drawn: agree another place or size with the client.` };
  });
}
/** The dial artwork's own lines in its row: the file it is cut from, how, how deep, where, and what it stays off. */
export function artworkSpec(p) {
  const file = /^api\/artwork\/[a-f0-9]{32}$/.test(p.image ?? '') ? `Artwork file: ${p.image} (the master line drawing kept by Trait, black line on white; ask for it at full size).` : p.image ? 'Artwork file: the client’s own picture, supplied with the order.' : 'Artwork file: the vector drawing in this design.';
  const how = { engraving: 'hand engraving or guilloché', relief: 'relief engraving (bas-relief)', laser: 'laser etching', enamel: 'enamel miniature painting', lacquer: 'lacquer', print: 'pad print', marquetry: 'marquetry' }[p.technique] ?? 'as agreed';
  const tint = p.ink === 'dark' ? ' Line dark against the dial (filled or oxidised).' : p.ink === 'light' ? ' Line bright against the dial.' : p.ink === 'relief' ? ' Left in the dial’s own metal.' : '';
  const off = [...new Set((p.keep ?? []).map((q) => ({ centre: `the centre hole (${q.r} mm radius)`, markers: `the hour markers ring (beyond ${q.r} mm radius)`, subdials: 'each small dial with 0.5 mm round it', date: 'the date window' }[q.of])))];
  const cut = ['engraving', 'relief', 'laser'].includes(p.technique);
  return ` ${file} Technique: ${how}${p.depth ? `, depth about ${p.depth} mm` : ''}.${tint} Area: ${p.areaMm ?? 'as drawn'}.${off.length ? ` Clearances: clear of ${off.join('; ')}.` : ' Clearances: none asked; the hands’ hole is cut through it.'}${cut ? ` The final ${p.technique === 'laser' ? 'etching is cut by laser' : 'engraving is cut by hand or by laser'} from the supplied artwork: the engraver may simplify any line finer than the technique allows.` : ' Made from the supplied artwork.'}`;
}
/** One row of the parts list for each placed detail (details.js): { part, group, qty, material, spec }. */
function detailEntries(g) {
  const { d, x } = g, said = detailRows(d, x).filter(([label]) => /^Detail \d+$/.test(label)).map(([, value]) => clean(value));
  return (x.details ?? []).map((p, i) => {
    const base = said[i] ?? '', n = `detail ${p.index + 1}`, host = HOSTS[p.host] ?? p.host;
    const bad = p.ok === false || p.fitsBand === false ? ` DOES NOT FIT as placed${p.why ? `: ${clean(p.why)}` : p.band != null ? `: the band it sits in is ${p.band} mm wide` : ''}. Agree a smaller size or another place with the client.` : '';
    if (p.kind === 'stones') {
      const { st, name, nature } = stoneFacts(p.material), atHours = p.host === 'markers';
      const setting = { markers: 'each in its own collet (chaton), fixed to the dial from behind', dial: 'each in its own collet, fixed to the dial from behind', bezel: 'grain-set in seats cut into the bezel', flank: `set in seats cut ${p.seat ?? 0.6} mm into the ${p.wall ?? x.wall} mm case wall`, lugs: 'grain-set in seats cut into the lug tops', crown: 'bezel-set in the end of the crown, clear of the gaskets', strap: 'each in a metal cup riveted or screwed through the strap' }[p.host] ?? 'setting to be agreed';
      // gems.js: a mixed set names every stone; a setting the client chose (or a layout set for them) is written as it is drawn
      const sorts = p.mix ? 'a mixed set of stones' : stoneWord(p.material, p.n), born = p.origin ? (p.origin === 'natural' ? 'natural (mined) stones, as the client chose' : 'laboratory-grown stones, as drawn (the client may still choose natural ones)') : nature, held = p.layout || p.setting !== ({ markers: 'claw', dial: 'pave', bezel: 'pave', crown: 'bezel' }[p.host] ?? 'flush') ? `${settingSaid(p.setting, p.host, x.material?.name ? lower(x.material.name) : 'case-metal')}${atHours || p.host === 'dial' ? ', the collet fixed to the dial from behind' : ''}` : setting;
      return { group: 'Stones', part: atHours ? `Hour markers: ${sorts} (${n})` : `Detail ${p.index + 1}: ${sorts}, ${host}`, qty: p.n, material: p.mix ? `Mixed set: ${p.mix}${p.origin ? `, ${p.origin === 'natural' ? 'natural (mined)' : 'laboratory-grown'}` : ''}` : name.charAt(0).toUpperCase() + name.slice(1),
        spec: `${STONE_CUTS[p.cut] ?? 'Round brilliant'}, ${p.sizeMm} mm${atHours ? `, at hours ${p.items.map((it) => it.hour).join(', ')}` : ''}. ${base.charAt(0).toUpperCase() + base.slice(1)}. ${born ? `${born.charAt(0).toUpperCase() + born.slice(1)}. ` : ''}Hardness about ${st.mohs} Mohs${st.soft || st.porous ? ': a soft stone, set last, never cleaned ultrasonically' : ''}. Setting: ${held}. Calibrated and colour matched; order about 5 % spares (proposed).${p.clearOfWords ? ' None is set under the words engraved on the left side.' : ''}${bad}` };
    }
    if (p.kind === 'inlay') {
      const m = inlayOf(p.material), atHours = p.host === 'markers';
      return { group: 'Inlays', part: atHours ? `Hour markers: ${m.said || 'enamel'} inlays (${n})` : `Detail ${p.index + 1}: ${m.said || 'enamel'} inlays, ${host}`, qty: p.n, material: (m.said || 'enamel').replace(/^./, (ch) => ch.toUpperCase()),
        spec: `${INLAY_SHAPES[p.shape]}, ${p.sizeMm} mm${p.tall ? ` wide, ${p.tall} mm tall` : ''}${atHours ? `, at hours ${p.items.map((it) => it.hour).join(', ')}` : ''}. ${base.charAt(0).toUpperCase() + base.slice(1)}. Pockets milled to the drawing, each inlay fitted, bonded or fired, and levelled with the surface.${p.clearOfWords ? ' None is set under the words engraved on the left side: the row stops either side of them.' : ''}${bad}` };
    }
    const material = p.kind === 'figure' ? { printed: 'Print', engraved: 'Engraving', applied: 'Applied metal', enamel: 'Enamel', cutout: 'Cut through' }[p.technique] ?? 'To be agreed'
      : p.kind === 'art' ? 'Dial artwork' : p.kind === 'text' ? 'Print or engraving, as stated' : p.kind === 'custom' ? 'To be agreed' : 'Lacquer, print or coloured material, as stated';
    const atHours = p.kind === 'figure' && p.host === 'markers';
    return { group: p.kind === 'custom' ? 'Bespoke' : 'Decoration', part: atHours ? `Hour markers: figures (${n})` : `Detail ${p.index + 1}: ${lower(DETAIL_KINDS[p.kind] ?? p.kind)}, ${host}`, qty: p.n || 1, material,
      spec: `${base.charAt(0).toUpperCase() + base.slice(1)}${atHours ? `, at hours ${p.items.map((it) => it.hour).join(', ')}` : ''}.${p.kind === 'figure' && p.least ? ` Smallest size this way of making allows: ${p.least} mm.` : ''}${p.kind === 'custom' ? ' Outside the catalogue: the watchmaker confirms the method and the price in writing.' : ''}${p.kind === 'art' ? artworkSpec(p) : ''}${['figure', 'art', 'text'].includes(p.kind) ? ' The client approves a drawn proof before it is made.' : ''}${bad}` };
  });
}
// ---------- what the client chose (end) ----------

function dialParts(g) {
  const { d } = g;
  const base = entry(DIALS, 'dial finish', d.dialFinish, (process) => ({ material: 'To be agreed', process }));
  const art = entry(DIAL_ARTS, 'dial technique', d.dialArt, (process) => ({ process }));
  return {
    material: art.material ?? base.material,
    process: [base.process, art.process, entry(DIAL_LAYOUTS, 'dial layout', d.dialLayout)].filter(Boolean).join(' '),
    qc: base.qc, risk: base.risk,
  };
}

const colourNote = (g) => (['stone', 'marquetry', 'meteorite'].includes(g.d.dialFinish) ? ' Natural material: the client approves the actual piece.' : ` Colour reference ${col(g.d.dialColor)} (screen value: agree a physical sample).`);

const skeletonWork = (g) => {
  const { d } = g;
  return `${entry(BRIDGE_STYLES, 'bridge style', d.bridgeStyle)} ${OPTIONS.bridgeFinish[d.bridgeFinish] ?? 'Finish'}: ${lower(entry(BRIDGE_FINISHES, 'bridge finish', d.bridgeFinish))} ${d.bridgeTint ? `Colour ${col(d.bridgeTint)}: ${TINTS.bridgeTint.how}.` : `${OPTIONS.bridgeColor[d.bridgeColor] ?? ''}: ${lower(entry(BRIDGE_COLORS, 'bridge colour', d.bridgeColor))}`} Mask jewel seats, pivot holes, threads and reference faces before plating.`;
};

// ---------- everything buyers ask for (begin): the watchmaker's wording for the newer choices ----------
const CLASPS = { pin: 'Pin buckle', folding: 'Folding clasp with safety', butterfly: 'Butterfly clasp, two hinges, hidden when closed', micro: 'Folding clasp with tool-free fine adjustment', dive: 'Folding clasp with safety and a fold-out wetsuit extension' };
// buckle and clasp (begin): shape, metal, finish, width and weight, in the watchmaker's words
const buckleWords = (d) => {
  const b = buckleOf(d), band = METAL_STRAP.includes(d.strap);
  const finish = d.buckleFinish === 'auto' ? 'finish matched to the case' : lower(OPTIONS.buckleFinish[d.buckleFinish]);
  return `${band ? '' : `${lower(OPTIONS.buckleShape[d.buckleShape])} frame, `}${b.name}${b.tint ? ` in ${col(b.tint)}` : ''}${b.own ? '' : ' (matched to the case)'}, ${finish}, ${buckleWidthOf(d)} mm inside width to take the ${band ? 'band' : 'strap'}, about ${b.grams} g`;
};
// buckle and clasp (end)
/** How the strap or bracelet is built, for the bill of materials. */
const strapBuild = (d) => (d.strap === 'bracelet' ? `, ${lower(OPTIONS.braceletLinks[d.braceletLinks])}, ${lower(OPTIONS.braceletFix[d.braceletFix])}`
  : LEATHER.includes(d.strap) ? `, ${lower(OPTIONS.leatherGrade[d.leatherGrade])}, ${lower(OPTIONS.strapLining[d.strapLining])}${d.liningTint ? ` in ${col(d.liningTint)}` : ''}, ${lower(OPTIONS.strapMake[d.strapMake])}` : d.strap === 'canvas' && d.strapMake === 'hand' ? ', cut and sewn by hand' : '');
/** How wide the band is at each end, in millimetres, as the drawing has it (catalog.js buckleWidthOf). */
const strapWidths = (d) => {
  const w = buckleWidthOf(d), end = claspOf(d) === 'pin' ? 'buckle' : 'clasp';
  const how = d.strap === 'nato' ? 'one width all along, a pull-through strap' : d.strap === 'bracelet' ? (d.braceletTaper === 'taper' ? lower(OPTIONS.braceletTaper.taper) : w === d.lugWidth ? 'same width all along' : `links of one width, stepping in ${d.lugWidth - w} mm at the clasp`)
    : d.strap === 'milanese' ? (w === d.lugWidth ? 'same width all along' : `narrows by ${d.lugWidth - w} mm`) : lower(OPTIONS.strapTaper[d.strapTaper]);
  return `${d.lugWidth} mm at the lugs, ${w} mm at the ${end} (${how})`;
};
/** The loops, holes and loose end of a strap that has them. With a clasp the holes take the clasp's locating pin. */
const strapEnds = (d) => `${d.strap === 'nato' ? '' : `keeper loops: ${lower(OPTIONS.strapKeepers[d.strapKeepers])}; `}${lower(OPTIONS.strapHoles[d.strapHoles])}${claspOf(d) === 'pin' ? '' : ' for the clasp\u2019s locating pin'}; ${lower(OPTIONS.strapTail[d.strapTail])} loose end, ${lower(OPTIONS.strapTip[d.strapTip])} tip`;
const stitchWords = (d) => (LEATHER.includes(d.strap) ? `, ${lower(OPTIONS.stitching[d.stitching])}${d.stitchTint && d.stitching !== 'none' ? ` in ${col(d.stitchTint)} thread` : ''}` : d.stitchTint ? `, stitched in ${col(d.stitchTint)} thread` : '');
const place = (v) => (v === 'any' ? 'watchmaker to state the country' : PART_ORIGIN[v]);
/** Rows of the summary that state every newer choice, visible or not. A choice the client's drawing does not show yet says so. */
function everythingRows(g, row) {
  const { d, x, c } = g, rows = [], later = new Set(notShown(d).map((n) => n.field));
  const tag = (field, text) => (later.has(field) ? `${text} (${NOT_SHOWN.toLowerCase()})` : text);
  const scaled = SCALED.includes(d.bezel);
  rows.push(row('Movement in plain words', `${movementWords(d).plain}. ${calibreFacts(c).join(' ')}`, 'catalogue'));
  rows.push(row('Accuracy', `${OPTIONS.accuracy[d.accuracy]}. ${accuracyPromise(d)}`, 'client'));
  if (!isElectric(c)) rows.push(row('Movement decoration', tag('movementDecor', OPTIONS.movementDecor[d.movementDecor]), 'client'));
  rows.push(row('Where it is made', `${originsOf(d).map((o) => `${o.part}: ${o.place ?? 'watchmaker to state the country'}`).join('; ')}.`, 'client'));
  // a catalogue value newer than the price tables must not stop the sheet
  let label = 'To be worked out with the watchmaker once every part is priced.';
  try { label = originLabel(d).line; } catch { /* keep the fallback */ }
  rows.push(row('Origin label', label, 'engine'));
  if (d.thicknessTarget) rows.push(row('Thickness limit', `No thicker than ${d.thicknessTarget} mm (now ${x.thickness} mm)`, 'client'));
  if (x.material.precious) rows.push(row('Hallmark', OPTIONS.hallmark[d.hallmark], 'client'));
  if (scaled && bezelColour(d)) rows.push(row('Bezel insert', `${OPTIONS.bezelInsert[d.bezelInsert]}, ${lower(bezelColour(d))}`, 'client'));
  if (BEZELS[d.bezel].rotating) rows.push(row('Bezel action', `${d.bezelClicks} clicks a turn`, 'client'));
  if (d.gem !== 'none') rows.push(row('Stone quality', `${OPTIONS.gemGrade[d.gemGrade]}; ${lower(OPTIONS.gemCertificate[d.gemCertificate])}`, 'client'));
  if (['guilloche'].includes(d.dialFinish) || d.dialArt === 'flinque') rows.push(row('Dial pattern made', tag('patternMake', OPTIONS.patternMake[d.patternMake]), 'client'));
  if (g.hasDateWindow) rows.push(row('Date', `${OPTIONS.datePosition[d.datePosition]}, ${lower(OPTIONS.dateDisc[d.dateDisc])}`, 'client'));
  if (g.moonPos) rows.push(row('Moon phase', `Window at ${g.moonPos} o'clock; disc and correction as the calibre provides`, 'catalogue'));
  if (g.gaugePos) rows.push(row('Power-reserve gauge', `Scale and hand at ${g.gaugePos} o'clock`, 'catalogue'));
  if (d.markers !== 'none' && !g.stoneIndices) rows.push(row('Markers made', { applied: 'Raised metal, applied', printed: 'Printed flat', cutout: 'Cut through the upper dial plate (sandwich)' }[markerMakeOf(d)], d.markerMake === 'auto' ? 'proposed' : 'client'));
  if (d.lume !== 'none') rows.push(row('Glow', `${OPTIONS.lume[d.lume]}, ${lower(OPTIONS.lumeGrade[d.lumeGrade])}, ${d.lumeDial === 'full' ? 'whole dial coated' : 'on the markers'}, ${d.handLume === 'plain' ? 'hands left plain' : 'hands filled'}`, 'client'));
  if (d.crownGuards === 'guards') rows.push(row('Crown guards', 'Two shoulders machined from the case middle, one each side of the crown', 'client'));
  rows.push(row(claspOf(d) === 'pin' ? 'Buckle' : 'Clasp', tag('clasp', CLASPS[claspOf(d)] ?? OPTIONS.clasp[claspOf(d)]), d.clasp === 'auto' ? 'proposed' : 'client'));
  rows.push(row(claspOf(d) === 'pin' ? 'Buckle made' : 'Clasp made', buckleWords(d), d.buckleMetal === 'match' && d.buckleFinish === 'auto' && d.buckleShape === 'classic' ? 'proposed' : 'client')); // buckle and clasp
  if (!['bracelet', 'milanese'].includes(d.strap)) rows.push(row('Strap details', `${strapWidths(d)}; ${strapEnds(d)}`, d.strapKeepers === 'both' && d.strapHoles === 'six' && d.strapTail === 'regular' && d.strapTip === 'pointed' ? 'proposed' : 'client')); // strap details
  if (d.strap === 'bracelet') rows.push(row('Bracelet build', tag('braceletFix', `${OPTIONS.braceletLinks[d.braceletLinks]}; ${lower(OPTIONS.braceletFix[d.braceletFix])}; ${strapWidths(d)}`), 'client'));
  if (d.strap === 'milanese') rows.push(row('Mesh band', strapWidths(d), 'engine'));
  if (LEATHER.includes(d.strap)) rows.push(row('Leather', tag(later.has('strapLining') ? 'strapLining' : 'strapMake', `${OPTIONS.leatherGrade[d.leatherGrade]}; ${lower(OPTIONS.strapLining[d.strapLining])}; ${lower(OPTIONS.strapMake[d.strapMake])}`), 'client'));
  rows.push(row('Strap bars', tag('strapBars', OPTIONS.strapBars[d.strapBars]), 'client'));
  for (const n of buyerNotes(d).filter((b) => ['price', 'changes', 'papers', 'parts', 'resale', 'magnetism', 'exotic', 'allergy'].includes(b.key))) rows.push(row(`For the client: ${n.title.toLowerCase()}`, n.text, 'proposed'));
  return rows;
}
/** Every newer choice of a design as rows for a spec: [{ label, value, source }]. */
export const choiceRows = (design) => everythingRows(geometry(design), (label, value, source) => ({ label, value, source }));
// ---------- everything buyers ask for (end) ----------

const strapWork = (d) => `${entry(STRAP_PROCESS, 'strap', d.strap)}${LEATHER.includes(d.strap) ? ` ${d.stitchTint && d.stitching !== 'none' ? `Stitch in ${col(d.stitchTint)} thread.` : entry(STITCHING, 'stitching', d.stitching)}` : ''}${d.liningTint && LEATHER.includes(d.strap) ? ` Lining in ${col(d.liningTint)}.` : ''}${METAL_STRAP.includes(d.strap) ? '' : ` Colour reference ${col(d.strapColor)} (agree a swatch).`}${d.lugStyle === 'integrated' ? ' Shape the strap ends or end links to the integrated case ends.' : ''}`;

function finishingList(g) {
  const { d, x } = g;
  const material = x.material.name;
  const coat = d.caseTint ? ` Then ${lower(CASE_TINT_KINDS[d.caseTintKind] ?? 'coating')} in ${col(d.caseTint)} after all surface finishing; threads and sealing seats masked or allowed for. Match the colour to a physical sample.`
    : d.coating === 'dlc-black' ? ' Then black DLC coating after all surface finishing; threads and sealing seats masked or allowed for.'
    : d.coating === 'pvd-gold' ? ' Then gold-tone PVD after all surface finishing; threads and sealing seats masked or allowed for.'
    : d.coating === 'pvd-rose' ? ' Then rose-gold-tone PVD after all surface finishing; threads and sealing seats masked or allowed for. Agree the rose tone on a sample.'
      : d.coating === 'none' ? '' : ` Then coating: ${OPTIONS.coating[d.coating]} (confirm process).`;
  const special = d.caseMaterial === 'ceramic' ? ' Ceramic: form and sinter oversize, then diamond grind; allow for sintering shrinkage.'
    : d.caseMaterial === 'forged-carbon' ? ' Forged carbon: compression mould, CNC, seal the surface; use metal inserts for every thread and seat.'
      : d.caseMaterial === 'bronze' ? ' Leave bronze unsealed so it patinates, unless the client asks otherwise.' : '';
  const finish = entry(CASE_FINISH, 'case finish', d.caseFinish);
  const insertColour = bezelColour(d);
  const scale = BEZELS[d.bezel].rotating ? (!insertColour ? ' Scale engraved into the metal and filled.' : ` ${insertColour} ${lower(OPTIONS.bezelInsert[d.bezelInsert])} insert with ${d.bezelInsert === 'aluminium' ? 'anodised and printed' : d.bezelInsert === 'sapphire' ? 'scale printed beneath the sapphire' : 'engraved, filled'} scale (proposed).${d.bezelTint ? ' The colour is the client\u2019s own: match it to a physical sample before the insert is made.' : ''}`)
    : d.bezel === 'tachymeter' ? ` Tachymeter scale engraved or printed on ${!insertColour ? 'the metal' : `a ${lower(insertColour)} ${lower(OPTIONS.bezelInsert[d.bezelInsert])} insert`}.`
      : '';
  const ringTint = bezelRingTint(d) ? ` Colour ${col(bezelRingTint(d))}: ${TINTS.bezelTint.how}; match it to a physical sample.` : '';
  const bezelWork = d.bezel === 'gemset' && !x.gemCount ? 'Gem-set bezel with no stone chosen: do not cut seats until the stones are agreed.' : entry(BEZEL_WORK, 'bezel', d.bezel);
  const dial = dialParts(g);
  const list = [
    { part: 'Case middle and lugs', material, process: `${finish} ${entry(CASE_STYLE_LUGS, 'lug style', d.lugStyle)}${special}${decorate(g, 'case')}${coat}` },
    { part: 'Bezel', material, process: `${bezelWork}${scale}${ringTint}${decorate(g, 'bezel')}${ringTint ? '' : coat}` },
    { part: 'Caseback', material: g.backMetal, process: `${d.caseFinish === 'beadblast' ? 'Matte blasted' : 'Brushed with a polished chamfer (proposed)'}; engraving after finishing and before coating.${g.backMetal === material ? coat : ''}` },
    { part: 'Crown', material, process: `${entry(CROWNS, 'crown style', d.crownStyle)}, finish matched to the case.${d.crownTint ? ` Colour ${col(d.crownTint)}: ${TINTS.crownTint.how}.` : coat}${crownExtras(g).map((t) => ` ${t.charAt(0).toUpperCase() + t.slice(1)}: cut the seat or the mark in the flat end after finishing${d.crownTint || d.coating !== 'none' || d.caseTint ? ' and coating' : ''}, clear of the crown gaskets.`).join('')}` },
  ];
  if (g.chrono && d.pusherTint) list.push({ part: 'Chronograph pushers', material, process: `Finish matched to the case, then colour ${col(d.pusherTint)}: ${TINTS.pusherTint.how}.` });
  if (g.skeleton) {
    list.push({ part: 'Movement plate and bridges (openworked)', material: 'Calibre plate and bridges', process: `${skeletonWork(g)}${decorate(g, 'movement')}` });
    if (g.chapterW) list.push({ part: 'Chapter ring', material: 'Brass', process: `${entry(CHAPTER_RINGS, 'chapter ring', d.chapterRing)} Turn from brass, ${chapterColour(d)} finish, print or engrave the minute track.` });
  } else {
    list.push({ part: 'Dial', material: dial.material, process: `${dial.process}${colourNote(g)}` });
    if (engraved(g).includes('movement')) list.push({ part: 'Movement bridges', material: 'Calibre bridges', process: `${decorate(g, 'movement').trim()} Replate where the cut exposes base metal.` });
  }
  list.push(
    { part: 'Hands', material: d.handColor === 'blued' && !d.handTint ? 'Steel' : 'Brass or steel', process: `${entry(HAND_STYLES, 'hand style', d.handStyle)} ${d.handTint ? `Brass or steel blanks, lacquered ${col(d.handTint)} in one even tone: the client\u2019s own colour, matched to a physical sample.` : entry(HAND_PROCESS, 'hand colour', d.handColor)}${d.handTipTint ? ` Tips lacquered ${col(d.handTipTint)}.` : ''}${d.secondsTint ? ` Seconds hand lacquered ${col(d.secondsTint)}, not the colour of the other hands.` : ''}${d.lume !== 'none' && d.handLumeTint && d.handLume !== 'plain' ? ` Luminous fill pigmented ${col(d.handLumeTint)}.` : ''}` },
    { part: 'Crystal', material: OPTIONS.crystal[d.crystal], process: `${OPTIONS.crystalShape[d.crystalShape]}, ground and polished. ${OPTIONS.arCoating[d.arCoating]}.${d.crystal === 'sapphire' ? '' : ' Anti-reflective coating on this material must be confirmed with the supplier.'}` },
    { part: 'Strap', material: OPTIONS.strap[d.strap], process: strapWork(d) },
  );
  if (markerList(g).length) {
    const m = entry(MARKERS, 'markers', d.markers, (process) => ({ material: 'To be agreed', process }));
    list.push({ part: 'Markers', material: m.material, process: `${g.skeleton ? m.process.replace('through the dial', 'through the chapter ring') : m.process} ${OPTIONS.markers[d.markers]}; ${markerTone(d)}.${g.takenHours.size ? ` Only at hours ${markerList(g).join(', ')}: the client\u2019s own ${g.ownMarkers.some((p) => p.kind === 'stones') ? 'stones' : 'pieces'} stand at the others.` : ''}` });
  }
  if (g.stoneIndices || g.pave || x.gemCount) list.push({ part: 'Stone setting', material: GEMS[d.gem].name, process: entry(GEM_SETTINGS, 'stone setting', d.gemSetting) });
  for (const e of detailEntries(g)) if (/^(Stones|Inlays)$/.test(e.group)) list.push({ part: `${e.group === 'Stones' ? 'Stone setting' : 'Inlay work'}: ${e.part.replace(/^Detail \d+: /, '')}`, material: e.material, process: e.spec.split(' Setting: ').length > 1 ? `Setting: ${e.spec.split(' Setting: ')[1]}` : e.spec });
  const backText = backWords(g);
  if (backText) list.push({ part: 'Caseback engraving', material: g.backMetal, process: `${backText.exact}. ${backText.fits}` });
  for (const m of markEntries(g)) list.push({ part: `Mark ${m.index + 1} (${m.name})`, material: m.how, process: m.spec });
  if (d.customWork) list.unshift({ part: 'Bespoke work (client request)', material: 'To be agreed', process: `"${d.customWork}" Watchmaker to confirm method and price.` });
  if (d.lume !== 'none') list.push({ part: 'Luminous material', material: OPTIONS.lume[d.lume], process: `Apply to ${[d.lumeDial === 'full' ? 'the whole dial' : markerList(g).length ? 'markers' : '', d.handLume === 'plain' ? '' : 'hands'].filter(Boolean).join(' and ') || 'the dial as agreed'} in even layers; cure; same batch for all so the glow matches.${d.lumeTint ? ` Pigmented ${col(d.lumeTint)} on the markers.` : ''}${d.handLumeTint && d.handLume !== 'plain' ? ` Pigmented ${col(d.handLumeTint)} in the hands.` : ''}` });
  return list;
}

// ---------------------------------------------------------------- bill of materials
// The rule of this list: every single thing the client chose is a row of its own, or is named in the row of the part it belongs to,
// in the catalogue's own words and with the figures a watchmaker needs to quote and build. Nothing is left to the summary alone.
function bom(g) {
  const { d, x, c } = g;
  const rows = [];
  const add = (group, part, qty, material, spec, source) => rows.push({ no: rows.length + 1, group, part, qty, material, spec: group === 'Bespoke' ? spec : spec.charAt(0).toUpperCase() + spec.slice(1), source }); // the client's own words are never recased
  const caseMat = x.material.name;
  const sizes = handSizes(c);
  const fit = (s) => (s ? `fitting hole ${s} mm (catalogue)` : `fitting hole ${FROM_DRAWING}`);
  const pin = claspOf(d) === 'pin';

  add('Movement', `${c.name} movement`, 1, c.type, `${c.movementD} mm, casing ${c.casingD} mm, height ${c.height} mm${c.jewels ? `, ${c.jewels} jewels` : ''}${c.vph ? `, ${c.vph} vph` : ''}${c.reserve ? `, ${c.reserve} h reserve` : ''}. ${c.note}.`, 'catalogue');
  add('Movement', 'Regulation and timing', 1, 'Workshop work', `${OPTIONS.accuracy[d.accuracy]}. ${accuracyPromise(d)}`, 'client');
  if (isElectric(c)) add('Movement', c.type === 'solar' ? 'Rechargeable cell' : 'Battery', 1, 'Cell', `Cell reference ${FROM_DRAWING}.`, 'drawing');
  if (g.skeleton) add('Movement', 'Openworking, finishing and plating of the plate and bridges', 1, 'Specialist work', `${OPTIONS.dialFinish.skeleton}. ${skeletonWork(g)} Cut lines ${FROM_DRAWING}.${c.datePos ? ' No date window: a skeleton carries no date.' : ''}`, 'proposed');
  else if (engraved(g).includes('movement')) add('Movement', 'Engraving of the movement bridges', 1, 'Specialist work', `${OPTIONS.engravingMotif[d.engravingMotif]} on the ${lower(OPTIONS.engravingOn[d.engravingOn])}: ${motif(g)}, from approved original artwork.`, 'client');
  if (!isElectric(c) && d.movementDecor !== 'plain') add('Movement', 'Movement decoration', 1, 'Specialist work', `${OPTIONS.movementDecor[d.movementDecor]}: stripes or graining on the bridges, bevelled edges, heat-blued or polished screws, as agreed on a sample.`, 'client');
  if (d.movementDecor === 'custom-rotor' || d.rotorTint) {
    if (c.type === 'automatic') add('Movement', 'Winding rotor', 1, 'Rotor of the calibre, reworked or remade', `${d.movementDecor === 'custom-rotor' ? 'The client\u2019s own rotor: cut or engraved to approved artwork, same weight and balance as the original' : 'The calibre\u2019s rotor'}${d.rotorTint ? `, colour ${col(d.rotorTint)} (${TINTS.rotorTint.how})` : ''}. Check free rotation and clearance to the back after refitting.`, 'client');
    else add('Movement', 'Rotor colour (not applicable)', 0, 'None', `The client chose ${d.rotorTint ? `the colour ${col(d.rotorTint)} for a rotor` : 'a rotor of their own'}, and the ${c.name} has no winding rotor. Confirm with the client what was meant.`, 'client');
  }
  if (!g.skeleton && d.bridgeTint) add('Movement', 'Movement bridges, coloured', 1, 'Specialist work', `Colour ${col(d.bridgeTint)}: ${TINTS.bridgeTint.how}. Mask jewel seats, pivot holes, threads and reference faces.`, 'client');
  add('Movement', 'Movement holder / spacer ring', 1, 'POM or brass', g.ringWidth >= 0.3
    ? `Inner diameter ${c.casingD} mm, outer ${g.bore} mm, radial width ${g.ringWidth} mm; height to suit the drawing.`
    : g.ringWidth >= 0 ? `Only ${g.ringWidth} mm radial space: machine the movement seat into the case instead of a separate ring.`
      : `The movement does not fit this bore: the design must change before any part is ordered.`, 'proposed');
  add('Movement', 'Casing clamps and screws', 'per drawing', 'Steel', `Type and quantity ${FROM_DRAWING}.`, 'drawing');
  add('Movement', 'Stem', 1, 'Steel', `Supplied for ${c.name}; thread and height ${FROM_DRAWING}. Cut after trial fit.`, 'drawing');

  add('Case', 'Case middle with lugs', 1, caseMat, `${OPTIONS.caseShape[d.caseShape]}, ${g.D} x ${g.L} mm, ${x.thickness} mm thick${d.thicknessTarget ? ` (the client's limit: no thicker than ${d.thicknessTarget} mm)` : ''}, lug to lug ${x.lugToLug} mm, wall ${x.wall} mm, ${lower(OPTIONS.lugLength[d.lugLength])}, ${lower(OPTIONS.lugStyle[d.lugStyle])}, ${d.lugWidth} mm between lugs, ${lower(OPTIONS.crownPosition[d.crownPosition] ?? `crown at ${g.crownAt}`)}${d.crownGuards === 'guards' ? `, ${lower(OPTIONS.crownGuards.guards)} (two shoulders machined from the case middle)` : ''}. Rated ${WR[d.waterResistance].label}. Finish: ${lower(OPTIONS.caseFinish[d.caseFinish])}, ${caseCoat(d)}.${x.material.precious ? ` ${OPTIONS.hallmark[d.hallmark]}.` : ''}${origin(d, 'caseOrigin')}`, 'engine');
  if (d.lugStyle === 'wire') add('Case', 'Wire lugs', 4, caseMat, 'Wire diameter 1.8 mm (proposed), soldered or laser-welded to the case middle.', 'proposed');
  for (const part of engraved(g).filter((v) => v !== 'movement')) add('Case', `Decorative engraving on the ${part}`, 1, 'Hand engraving', `${OPTIONS.engravingMotif[d.engravingMotif]} (${OPTIONS.engravingOn[d.engravingOn]}): ${motif(g)} on the ${part}, from approved original artwork, after surface finishing${d.coating === 'none' && !d.caseTint ? '' : ' and before coating'}.`, 'client');
  const insertColour = bezelColour(d), scaled = SCALED.includes(d.bezel);
  add('Case', 'Bezel', 1, caseMat, `${BEZELS[d.bezel].name}, width ${g.bw} mm, height ${BEZELS[d.bezel].height} mm${bezelRingTint(d) ? `, colour ${col(bezelRingTint(d))} (${TINTS.bezelTint.how})` : ''}${onPart(g, 'bezel').map((p) => `, set with ${setWords(p)} (detail ${p.index + 1})`).join('')}.`, 'catalogue');
  if (scaled) {
    const scale = d.bezel === 'gmt' ? '24-hour' : d.bezel === 'tachymeter' ? 'tachymeter' : '60-minute';
    add('Case', 'Bezel insert', insertColour ? 1 : 0, insertColour ? OPTIONS.bezelInsert[d.bezelInsert] : 'None (engraved metal)', insertColour ? `${insertColour}, ${scale} scale${d.bezelTint ? `; the client's own colour, ${TINTS.bezelTint.how}: match to a physical sample` : ''}.` : `${OPTIONS.bezelColor.metal}: ${scale} scale engraved directly into the bezel.`, d.bezelTint ? 'client' : 'proposed');
  }
  if (BEZELS[d.bezel].rotating) {
    add('Case', d.bezel === 'dive' ? 'Unidirectional click spring' : 'Bezel click spring', 1, 'Steel', d.bezel === 'dive' ? `Ratchet permits anticlockwise rotation only; ${lower(OPTIONS.bezelClicks[d.bezelClicks] ?? `${d.bezelClicks} clicks`)} per turn. No back-play; the zero mark lines up with 12.` : `Detent spring turning both ways; ${lower(OPTIONS.bezelClicks[d.bezelClicks] ?? `${d.bezelClicks} clicks`)} per turn.`, 'proposed');
    add('Case', 'Bezel retaining gasket or ring', 1, 'Nylon or FKM', 'Profile to suit bezel and case groove.', 'proposed');
  }
  add('Glazing', 'Crystal', 1, OPTIONS.crystal[d.crystal], `${OPTIONS.crystalShape[d.crystalShape]}, ${g.shaped ? `${g.crystalW} x ${g.crystalH} mm outline` : `diameter ${g.crystalW} mm`} (proposed), thickness ${x.crystalT} mm (engine), ${lower(OPTIONS.arCoating[d.arCoating])}.`, 'proposed');
  add('Seals', 'Crystal gasket', 1, 'Hytrel or nylon I-profile', `${g.shaped ? 'Cut to the crystal outline' : `For ${g.crystalW} mm crystal`}; section per gasket supplier for ${d.waterResistance} m.`, 'proposed');
  add('Seals', 'Caseback gasket', 1, d.waterResistance >= 100 ? 'FKM 70 to 80 Shore A' : 'NBR or FKM', `${g.threadedBack ? 'O-ring' : 'Flat moulded seal following the case outline'}; cross-section 0.6 to 1.0 mm, groove designed for about 25 % compression.`, 'proposed');

  const crownMore = crownExtras(g);
  add('Crown', 'Crown', 1, x.material.name, `${OPTIONS.crown[d.crown]}, ${lower(OPTIONS.crownStyle[d.crownStyle])}${d.crownSize && d.crownSize !== 'regular' ? `, ${lower(OPTIONS.crownSize[d.crownSize])}` : ''}, at ${g.crownAt} o'clock${g.at12 && d.crownTop ? ` (${lower(OPTIONS.crownTop[d.crownTop])})` : ''}, head ${g.crownD} x ${g.crownT} mm (proposed)${d.crownTint ? `, colour ${col(d.crownTint)} (${TINTS.crownTint.how})` : ''}${crownMore.length ? `; ${crownMore.join('; ')}` : ''}. Thread to stem ${FROM_DRAWING}.`, 'proposed');
  if (d.crownStyle === 'cabochon') add('Crown', 'Crown cabochon stone', 1, d.gem === 'none' ? 'Stone to be agreed' : GEMS[d.gem].name, 'Domed cabochon; diameter to suit the crown head (set by the maker).', 'proposed');
  add('Crown', 'Crown tube', 1, 'Steel or case metal', `${g.screwDown ? 'Externally threaded for the screw-down crown' : 'Plain tube for push-pull crown'}; pressed or threaded and bonded into the case on the stem axis, height ${FROM_DRAWING}.`, 'proposed');
  add('Seals', 'Crown and tube gaskets', g.screwDown ? 3 : 2, 'FKM', g.screwDown ? 'Two inside the crown, one seating face gasket.' : 'Sealing the crown on the tube.', 'proposed');
  if (g.chrono) {
    add('Crown', 'Chronograph pushers with tubes', 2, caseMat, `At about ${g.pushers.map((deg) => hourSay(Math.round(deg / 15) / 2 || 12)).join(' and ')} o'clock; exact axes follow the calibre drawing.${d.pusherTint ? ` Colour ${col(d.pusherTint)} (${TINTS.pusherTint.how}).` : ''}`, 'drawing');
    add('Seals', 'Pusher gaskets', 4, 'FKM', 'Two per pusher.', 'proposed');
  }

  add('Caseback', d.caseback === 'display' ? 'Caseback ring' : 'Solid caseback', 1, g.backMetal, `${OPTIONS.caseback[d.caseback]}: ${g.threadedBack ? 'screw-down threaded back with key notches (thread size to be set by the maker)' : 'screwed plate following the case outline'}; layer height ${g.stack.back} mm (engine).`, 'proposed');
  if (d.caseback === 'display') add('Glazing', 'Caseback window', 1, 'Sapphire', `Diameter ${g.windowD} mm, thickness to suit ${d.waterResistance} m.`, 'proposed');
  if (d.caseback === 'display') add('Seals', 'Caseback window gasket or adhesive seal', 1, 'FKM or UV adhesive', 'Per window supplier.', 'proposed');
  if (!g.threadedBack) add('Caseback', 'Caseback screws', g.L > g.D ? 6 : 4, 'Steel', 'Thread and length set by the maker (M1.2 to M1.4 suggested).', 'proposed');

  // the lines every watch carries, as they will read on this one (an edited or removed line says so)
  const texts = textsOf(d, c), said = (t) => (t.removed ? `${t.id.startsWith('dial') ? 'on the dial' : 'on the back'}, ${TEXT_NAME[t.id]}: left off (the standard line is \u201c${t.standard}\u201d)` : t.edited ? `${TEXT_NAME[t.id]}: \u201c${clean(t.text)}\u201d, the client's own wording instead of the standard \u201c${t.standard}\u201d` : `${TEXT_NAME[t.id]}: \u201c${t.text}\u201d`);
  const backLines = texts.filter((t) => t.id.startsWith('back'));
  if (backLines.length) add('Caseback', 'Caseback lettering (standard lines)', backLines.filter((t) => !t.removed).length, 'Engraved or laser-marked', `${backLines.map(said).join('; ')}. Small capitals round the rim, clear of the client's own engraving.`, backLines.some((t) => t.edited || t.removed) ? 'client' : 'proposed');
  const back = backWords(g);
  if (back) add('Caseback', 'Caseback engraving (the client\u2019s own words)', back.lines.length, `Engraved into the ${back.where === 'ring' ? 'metal ring of the back' : 'solid back'}`, `Exact text, as the client wrote it, to be copied letter for letter: ${back.exact}. ${back.fits}`, 'client');

  if (d.customWork) add('Bespoke', 'Bespoke work (client request)', 1, 'To be agreed', d.customWork, 'client');

  const marks = markerList(g);
  const size = g.shaped ? `${g.dialW} x ${g.dialH} mm` : `diameter ${g.dialW} mm`;
  const noDate = c.datePos && !g.hasDateWindow ? ', no date window' : '';
  if (g.skeleton) {
    if (g.chapterW) {
      add('Dial', 'Chapter ring', 1, 'Brass', `${OPTIONS.chapterRing[d.chapterRing]}: ${lower(entry(CHAPTER_RINGS, 'chapter ring', d.chapterRing))} ${size} (proposed), visible width ${g.chapterW} mm, ${g.stack.dial} mm thick, ${chapterColour(d)}.${origin(d, 'dialOrigin')}`, 'proposed');
      add('Dial', 'Chapter ring screws or feet', 'per drawing', 'Steel or brass', `Fixing ${FROM_DRAWING}.`, 'drawing');
    } else add('Dial', 'Chapter ring', 0, 'None', `${OPTIONS.chapterRing[d.chapterRing]}: the openworked movement shows to the edge of the opening.`, 'client');
  } else {
    const dial = dialParts(g);
    add('Dial', 'Dial', 1, dial.material, `${size} (proposed), ${g.stack.dial} mm thick, ${lower(OPTIONS.dialFinish[d.dialFinish])}${d.dialArt === 'classic' ? '' : `, ${lower(OPTIONS.dialArt[d.dialArt])}`}${['guilloche'].includes(d.dialFinish) || d.dialArt === 'flinque' ? `, pattern: ${lower(OPTIONS.patternMake[d.patternMake])}` : ''}, ${lower(OPTIONS.dialLayout[d.dialLayout])}, colour ${col(d.dialColor)}${g.hasDateWindow ? `, date window: ${lower(OPTIONS.datePosition[d.datePosition])}, ${lower(OPTIONS.dateDisc[d.dateDisc])}` : noDate}${d.dialTurn === 'sideways' ? `, ${lower(OPTIONS.dialTurn.sideways)}` : ''}${g.dialSeat ? `; sits in a seat ${g.dialSeat.w} mm wide turned into the case wall under the bezel` : ''}.${origin(d, 'dialOrigin')}`, 'proposed');
    add('Dial', 'Dial feet', 'per drawing', 'Copper or brass', `Number, position and diameter ${FROM_DRAWING}.`, 'drawing');
    const dialLines = texts.filter((t) => t.id.startsWith('dial'));
    if (dialLines.length) add('Dial', 'Dial printing (standard lines)', dialLines.filter((t) => !t.removed).length, 'Pad print', `${dialLines.map(said).join('; ')}. Original lettering, in a colour that reads on the dial.`, dialLines.some((t) => t.edited || t.removed) ? 'client' : 'proposed');
  }
  const made = { applied: 'applied (raised metal)', printed: 'printed', cutout: 'cut through the upper dial plate (sandwich)' }[markerMakeOf(d)];
  const markerLume = d.lume === 'none' ? '' : `; luminous${d.lumeTint ? `, pigmented ${col(d.lumeTint)}` : ''}`;
  const markerMetal = entry(MARKERS, 'markers', d.markers, () => ({ material: 'To be agreed' })).material;
  if (marks.length) add('Dial', `Hour markers (${lower(OPTIONS.markers[d.markers])})`, marks.length, /confirm/.test(markerMetal) ? { applied: 'Brass, applied', printed: 'Pad print', cutout: 'Cut through the upper dial plate' }[markerMakeOf(d)] : markerMetal, `At hours ${marks.join(', ')}${NUMERALS[d.markers] ? ` (${marks.map((h) => NUMERALS[d.markers][h]).join(', ')})` : ''}; ${made}; ${markerTone(d)}${markerLume}.`, 'engine');
  else if (d.markers !== 'none' && !g.skeleton) add('Dial', 'Minute track', 1, 'Pad print', `Printed as on a dial with ${lower(OPTIONS.markers[d.markers])}: the track of that style stays, and the client's ${g.stoneIndices || g.ownMarkers.some((p) => p.kind === 'stones') ? 'stones' : 'pieces'} stand at the hours in place of the ${lower(OPTIONS.markers[d.markers])}.`, 'client');
  if (!marks.length && !g.stoneIndices && !g.ownMarkers.length) add('Dial', 'Hour markers', 0, 'None', d.markers === 'none' ? `${OPTIONS.markers.none}: no hour markers.` : `${OPTIONS.markers[d.markers]} chosen, and no hour is free to carry one.`, 'client');
  add('Dial', 'Luminous material', d.lume === 'none' ? 0 : 1, d.lume === 'none' ? 'None' : OPTIONS.lume[d.lume], d.lume === 'none' ? `${OPTIONS.lume.none}: nothing on this watch glows.`
    : `${OPTIONS.lumeGrade[d.lumeGrade]}; ${lower(OPTIONS.lumeDial[d.lumeDial])}; ${lower(OPTIONS.handLume[d.handLume])}${d.lumeTint ? `; on the markers pigmented ${col(d.lumeTint)}` : ''}${d.handLumeTint && d.handLume !== 'plain' ? `; in the hands pigmented ${col(d.handLumeTint)}` : ''}.`, 'client');

  const style = `${OPTIONS.handStyle[d.handStyle]}, ${handColour(d)}${handLumeWords(d)}`;
  add('Hands', 'Hour hand', 1, 'Steel or brass', `${style}; length ${g.hourLen} mm (proposed); ${fit(sizes[0])}.${origin(d, 'handsOrigin')}`, 'proposed');
  add('Hands', 'Minute hand', 1, 'Steel or brass', `${style}; length ${g.minuteLen} mm (proposed); ${fit(sizes[1])}.${origin(d, 'handsOrigin')}`, 'proposed');
  // small dials: one row for each, with what it shows, where its pivot is, its size, colour, finish and hand, and what drives it
  for (const r of subdialRows(d, x)) add('Dial', r.label, 1, 'Dial plate, sunk or printed as stated', `Shows ${r.function}. Position: ${r.position}. Diameter ${r.diameter} mm. Colour and finish: ${r.finish}. Hand: ${r.hand}. Driven by ${r.driven}.`, x.subdials.custom ? 'proposed' : 'engine');
  for (const note of subdialNotes(d, x)) add('Movement', /^Custom/.test(note) ? 'Module under the dial (custom)' : /^Left off/.test(note) ? 'Hands left off' : 'Figures to confirm with the supplier', 1, '-', note, /^To confirm/.test(note) ? 'catalogue' : 'proposed');
  const seconds = `colour: ${secondsColour(d)}`;
  if (x.subdials.list.length) {
    const centre = x.subdials.centre === 'chrono' || g.chrono, hands = x.subdials.list.filter((p) => p.shows !== 'moon' && p.shows !== 'decor');
    if (centre) add('Hands', 'Chronograph centre seconds hand', 1, 'Steel or brass', `${seconds}; length ${g.secondLen} mm (proposed), counterweighted; ${fit(sizes[2])}.`, 'proposed');
    if (hands.length) add('Hands', hands.length > 1 ? 'Small dial hands' : hands[0].shows === 'seconds' ? 'Small seconds hand' : 'Small dial hand', hands.length, 'Steel or brass', `Set ${hands.map((p) => (p.at ? `at ${p.at} o'clock (${Math.round(p.r * 8.2) / 10} mm long)` : `at the free position (${Math.round(p.r * 8.2) / 10} mm long)`)).join(', ')}; each as its small dial's row states; fitting holes ${FROM_DRAWING}.`, 'drawing');
  } else {
    add('Hands', 'Seconds hand', 1, 'Steel or brass', `${seconds}; length ${g.secondLen} mm (proposed), counterweighted; ${fit(sizes[2])}.`, 'proposed');
  }
  if (g.gmt) add('Hands', 'GMT (24-hour) hand', 1, 'Steel or brass', `Contrasting tip; length ${g.minuteLen} mm (proposed); fitting hole ${FROM_DRAWING}.`, 'proposed');

  const metalStrap = METAL_STRAP.includes(d.strap), holed = !metalStrap;
  add('Strap', OPTIONS.strap[d.strap], 1, metalStrap ? caseMat : OPTIONS.strap[d.strap], `${strapWidths(d)}, for a ${d.wrist} cm wrist${metalStrap ? '' : `, colour ${col(d.strapColor)}`}${stitchWords(d)}${strapBuild(d)}${holed ? `; ${strapEnds(d)}` : ''}.${origin(d, 'strapOrigin')}`, 'client');
  add('Strap', 'Spring bars', d.strap === 'bracelet' ? 3 : 2, 'Steel', `${lower(OPTIONS.strapBars[d.strapBars])}: ${d.lugWidth} mm between the lugs, diameter ${d.waterResistance >= 200 ? '1.8 mm, fat bar' : '1.5 mm'} (proposed)${d.strapBars === 'quick' ? '; a lever on the underside of each' : d.strapBars === 'drilled' ? '; lugs drilled through, bars pushed out from outside' : ''}${d.strap === 'bracelet' ? `; the third bar, ${buckleWidthOf(d)} mm, holds the clasp` : ''}${d.lugStyle === 'integrated' ? '; position follows the integrated end design' : ''}.`, 'proposed');
  add('Strap', pin ? 'Buckle' : 'Clasp', 1, buckleOf(d).name, `${CLASPS[claspOf(d)] && CLASPS[claspOf(d)].toLowerCase().startsWith((OPTIONS.clasp[claspOf(d)] ?? '\u0000').toLowerCase()) ? CLASPS[claspOf(d)] : `${OPTIONS.clasp[claspOf(d)] ?? 'Clasp'}${CLASPS[claspOf(d)] ? ` (${lower(CLASPS[claspOf(d)])})` : ''}`}, ${buckleWords(d)}, machined${marksAt(g, 'buckle').map((p) => `; ${p.technique} with the client's mark (mark ${p.index + 1})`).join('')}${onPart(g, 'strap').length || (x.details ?? []).some((p) => p.host === 'buckle') ? '; see the detail rows for what it and the strap carry' : ''}.`, d.clasp === 'auto' && d.buckleMetal === 'match' ? 'proposed' : 'client');

  const spares = 'calibrated and colour matched; order about 5 % spares (proposed)';
  const paper = d.gem === 'none' ? '' : ` Quality: ${OPTIONS.gemGrade[d.gemGrade]}. Paper: ${OPTIONS.gemCertificate[d.gemCertificate]}.`;
  if (x.gemCount) {
    const baguette = d.gemSetting === 'baguette';
    add('Stones', `${GEMS[d.gem].name}: ${lower(OPTIONS.gemSetting[d.gemSetting])}`, baguette ? 'per setting layout' : x.gemCount, GEMS[d.gem].name, `${baguette ? `Tapered baguettes, about ${d.gemSize} mm wide, ${spares}; the engine's round-stone estimate is ${x.gemCount}.` : `Round brilliant, ${d.gemSize} mm, ${spares}.`} Stones on the ${g.shaped ? 'bezel following the case outline' : `${r2(g.D - g.bw)} mm setting circle`}.${paper}`, 'engine');
  }
  if (g.stoneIndices) {
    const hours = stoneHours(g);
    add('Stones', `Hour markers: ${lower(GEMS[d.gem].name)} (${lower(OPTIONS.gemSetting.indices)})`, hours.length, GEMS[d.gem].name, `Round brilliant, ${d.gemSize} mm, in collets at hours ${hours.join(', ')}; ${spares}.${paper}`, 'engine');
  }
  if (g.pave) add('Stones', `${GEMS[d.gem].name}: ${lower(OPTIONS.gemSetting.pave)}`, x.dialStones, GEMS[d.gem].name, `Round brilliant, up to ${d.gemSize} mm, ${spares}. Count is an area estimate: holes, markers and subdials lower it.${paper}`, 'engine');

  // the client's own marks and placed details: one row each
  for (const m of markEntries(g)) add('Engraving and marks', `Mark ${m.index + 1}: ${m.name}`, 1, m.how, m.spec, 'client');
  for (const e of detailEntries(g)) add(e.group, e.part, e.qty, e.material, e.spec, 'client');

  add('General', 'Finish level of every part', 1, 'All parts', `${OPTIONS.quality[d.quality]}: ${{ standard: 'clean machine finish', fine: 'hand-finished details', haute: 'finished by hand throughout' }[d.quality] ?? 'as agreed'}.`, 'client');
  add('General', 'Assembly and final check', 1, 'Workshop work', `${d.assembly === 'any' ? OPTIONS.assembly.any : `In ${OPTIONS.assembly[d.assembly]}`}. Cased, regulated and pressure tested for ${WR[d.waterResistance].label}.`, 'client');
  return rows;
}
const TEXT_NAME = { dialMovement: 'movement word', dialWater: 'water-resistance figure', backMetal: 'metal', backWater: 'water resistance', backCalibre: 'movement name' };

// ---------------------------------------------------------------- assembly
function assemblySteps(g) {
  const { d, x, c } = g;
  const steps = [];
  const add = (title, detail) => steps.push({ step: steps.length + 1, title, detail });
  const dial = dialParts(g);

  if (d.customWork) add('Agree the bespoke work', `Client's own words: "${d.customWork}". The watchmaker confirms the method, materials and price in writing, adds it to the drawing and has the client approve a proof or sample before production.`);
  add('Freeze the specification', `Obtain the current technical drawing for ${c.name}. Fill every "${FROM_DRAWING}" item, check the proposed dimensions against it, and have the client approve the drawing before any metal is cut.`);
  add('Procure and inspect parts', `Order the movement, crystal, gaskets, stem, spring bars and strap${x.gemCount || g.stoneIndices || g.pave ? ', and the stones' : ''}. Check the movement runs and ${isElectric(c) ? 'the cell voltage is correct' : 'record its rate and amplitude'} before casing.${x.material.precious ? ' Record precious-metal weight and alloy certificate.' : ''}`);
  if (g.skeleton) {
    add('Openwork the movement', `With the drawing, mark the cut lines on the plate and bridges, keeping every jewel seat, pivot hole, screw boss and clamp seat. Dismantle completely, pierce, and check flatness. ${skeletonWork(g)}${decorate(g, 'movement')}`);
    add('Rebuild and regulate the bare movement', 'Clean every part, reassemble, lubricate, check end-shake and free running of the train, then regulate and record rate, amplitude and reserve before casing.');
  } else if (engraved(g).includes('movement')) {
    add('Engrave the movement bridges', `Dismantle the bridges to be decorated.${decorate(g, 'movement')} Replate as needed, clean, reassemble, lubricate and regulate.`);
  }
  add('Make the case', `Machine the ${lower(x.material.name)} case, bezel and caseback: bore ${g.bore} mm, crystal seat, ${g.threadedBack ? 'caseback thread' : 'caseback screw holes and seal groove'}, crown tube hole on the stem axis at ${g.crownAt} o'clock${g.at12 ? ' (between the upper lugs)' : ''}${g.chrono ? ', two pusher holes' : ''}, spring bar holes at ${d.lugWidth} mm. ${entry(CASE_STYLE_LUGS, 'lug style', d.lugStyle)}`);
  add('Finish and coat the case parts', `${entry(CASE_FINISH, 'case finish', d.caseFinish)}${decorate(g, 'case')}${decorate(g, 'bezel')}${d.coating === 'none' ? '' : ` Coat (${OPTIONS.coating[d.coating]}) now, before any gasket or stone goes in.`}`);
  if (d.engraving) add('Engrave the caseback', `Engrave the client's text letter for letter as the parts list gives it (row "Caseback engraving"), spelling checked against the approved drawing${d.coating === 'none' && !d.caseTint ? '' : ', before the coating cycle (or confirm post-coating laser marking)'}.${backWords(g)?.ok === false ? ' The text does not fit this back as written: do not engrave until the client has agreed a text that does.' : ''}`);
  const ownMarks = markEntries(g).filter((m) => x.personal.marks[m.index].ok);
  if (ownMarks.length) add('Make the client\u2019s marks', `${ownMarks.map((m) => `Mark ${m.index + 1} (${m.name}, ${lower(m.how)})`).join('; ')}: each to the size and place in its row of the parts list, from a proof the client has signed. Marks on the case, bezel, crown and buckle are cut after surface finishing and before any coating; marks on the dial go on with the dial printing.`);
  const ownSet = detailEntries(g).filter((e) => e.group === 'Stones' || e.group === 'Inlays');
  if (ownSet.length) add('Set the client\u2019s stones and inlays', `${ownSet.map((e) => `${e.part} (${e.qty})`).join('; ')}. Mill the seats and pockets before final finishing and coating, set afterwards; soft stones go in last. Check every piece under 10x for movement and level.`);
  const ownArt = detailEntries(g).filter((e) => e.group === 'Decoration' || e.group === 'Bespoke');
  if (ownArt.length) add('Make the client\u2019s decoration', `${ownArt.map((e) => e.part).join('; ')}: each as its row of the parts list states, from a proof the client has approved.`);
  if (x.gemCount) add('Set the stones', d.gemSetting === 'baguette'
    ? `Cut the channel, fit the ${lower(GEMS[d.gem].name)} baguettes in sequence with no gaps, close the channel, check every stone under 10x for movement, then final polish.`
    : `Drill and cut ${x.gemCount} seats evenly spaced (pitch ${r2(d.gemSize + 0.1)} mm), set the ${lower(GEMS[d.gem].name)} stones level, check every stone under 10x for movement, then final polish.`);
  if (d.crownStyle === 'cabochon') add('Set the crown cabochon', 'Set the cabochon in its collet in the crown head; check it is tight and centred. Do not heat the crown gaskets.');
  if (BEZELS[d.bezel].rotating) add('Fit the rotating bezel', `${d.bezelColor === 'metal' ? '' : 'Bond the insert with its zero marker exact at 12. '}Fit click spring and retaining gasket, press the bezel on, confirm ${d.bezel === 'dive' ? 'it turns anticlockwise only' : 'it clicks and holds position'}.`);
  else add('Fit the fixed bezel', `Press or screw the ${lower(BEZELS[d.bezel].name)} bezel onto the case${d.bezel === 'tachymeter' ? ' with the scale origin exact at 12' : ''}.`);
  add('Fit the crystal', `Seat the gasket, press the ${lower(OPTIONS.crystalShape[d.crystalShape])} ${lower(OPTIONS.crystal[d.crystal])} crystal squarely with the correct die. Inspect for chips and gasket pinch.`);
  if (d.caseback === 'display') add('Glaze the caseback', `Fit the ${g.windowD} mm window with its seal and cure fully.`);
  add('Fit the crown tube' + (g.chrono ? ' and pusher tubes' : ''), `Install at ${g.crownAt} o'clock on the drawing's stem height with the specified sealing compound; cure fully.${g.chrono ? ' Install both pushers with their gaskets; check free return.' : ''}`);
  const turned = g.turn ? ` The movement sits turned ${Math.abs(g.turn) * 30} degrees ${g.turn > 0 ? 'clockwise' : 'anticlockwise'} so the stem reaches ${g.crownAt} o'clock: set out every dial position to match.` : '';
  if (g.skeleton) {
    if (g.chapterW) add('Make and verify the chapter ring', `${entry(CHAPTER_RINGS, 'chapter ring', d.chapterRing)} Finish and print it, add the hour markers, then trial-fit on the movement: concentric with the hand axis.${turned}`);
  } else {
    add('Make and verify the dial', `${dial.process} Solder or bond feet at the drawing positions, then trial-fit on the movement: centre hole concentric${g.hasDateWindow ? ', date numeral centred in the window' : ''}.${turned}`);
  }
  if (g.stoneIndices) add('Set the hour stones', `Set each ${lower(GEMS[d.gem].name)} stone in its collet, then fix the collets to the ${g.skeleton ? 'chapter ring' : 'dial'} from behind at hours ${stoneHours(g).join(', ')}.`);
  if (g.pave) add('Set the dial pav\u00e9', `${entry(GEM_SETTINGS, 'stone setting', d.gemSetting)} Do this before the dial is mounted; confirm stone height clears the hands.`);
  if (c.datePos && !g.hasDateWindow && !g.skeleton) add('Deal with the hidden date', 'This calibre has a date mechanism but the dial has no window: remove or retain the date disc as the manufacturer permits, and tell the client the crown keeps a date position.');
  if (c.datePos && g.skeleton) add('Deal with the date works', 'A skeleton carries no date: remove the date disc and date parts only as the manufacturer permits, and tell the client if the crown keeps a date position.');
  if (!g.skeleton) add('Mount the dial', `In a movement holder, fit dial and feet, tighten the dial fixing per the drawing, apply the dial washer if specified. No fingerprints: finger cots and dust cover.`);
  else if (g.chapterW) add('Mount the chapter ring', 'In a movement holder, fix the chapter ring at the drawing points. No fingerprints on the open movement: finger cots and dust cover.');
  const order = g.gmt ? 'hour hand, GMT hand, minute hand and seconds hand in the stacking order shown on the calibre drawing' : g.chrono ? 'chronograph subdial hands, then hour, minute and chronograph seconds hands' : c.subdials.length ? 'hour and minute hands, then the small seconds hand' : 'hour, then minute, then seconds hand';
  add('Set the hands', `${g.hasDateWindow ? 'First turn the crown until the date just changes and set the hands at 12:00 midnight. ' : 'Set all hands to 12:00. '}Press ${order}. ${g.gmt ? 'GMT hand must read exactly 00 on the 24-hour scale at midnight. ' : ''}${g.chrono ? 'Chronograph hands must be at zero with the chronograph reset. ' : ''}${g.skeleton ? 'Support the arbors from below while pressing: the openworked bridges are weaker. ' : ''}Check parallel clearance through 24 hours.`);
  add('Fit holder and measure the stem', `Put the movement in its ${g.ringWidth >= 0.3 ? 'spacer ring' : 'case seat'}, measure to the crown tube and cut the stem in small increments until the crown ${g.screwDown ? 'screws fully home with the winding clutch still engaging' : 'seats flush in every position'}. Secure stem into crown with thread compound.`);
  add('Case the movement', `Blow out dust, lower the movement into the case dial first, insert stem and release per the drawing, tighten casing clamps. Check winding, setting and ${g.hasDateWindow ? 'date change' : 'hand movement'}.`);
  add('Close the caseback', `Grease the gasket lightly with silicone grease, ${g.threadedBack ? 'screw the back down with a case wrench to a torque the maker specifies' : 'tighten the caseback screws in a cross pattern'}.`);
  if (d.customWork) add('Carry out and check the bespoke work', `Make "${d.customWork}" by the agreed method, at the stage that method requires (before casing or sealing where it touches the dial, movement or seals), and compare it with the approved proof.`);
  add('Test and regulate', 'Run all quality-control tests below. Any pressure or condensation failure means opening, drying, replacing seals and repeating from the start.');
  add('Fit strap and hand over', `Fit the ${lower(OPTIONS.strap[d.strap])} with spring bars and ${METAL_STRAP.includes(d.strap) ? 'clasp; size to the wrist' : 'buckle'}.${g.at12 ? ' Check the strap or bracelet end at 12 clears the crown in every position.' : ''} Deliver with the measured dimensions, test record, calibre name and care notes.`);
  return steps;
}

// ---------------------------------------------------------------- tests
function qualityTests(g) {
  const { d, x, c } = g;
  const bar = d.waterResistance / 10;
  const t = (test, method, pass, basis = 'proposed') => ({ test, method, pass, basis });
  const list = [
    t('Dimensional inspection', 'Calipers, height gauge and optical measurement against the approved drawing.', 'All toleranced dimensions within the agreed limits; measured values recorded.'),
    t('Dial, hands and dust inspection', '10x loupe, hands turned through 24 hours.', `No dust, marks or touching hands${markerList(g).length || g.stoneIndices ? '; markers aligned to their angles' : ''}.`),
    t('Dry pressure pre-test', 'Vacuum or air pressure tester before the wet test.', 'No leak indicated.'),
    t('Water-resistance test', `Air overpressure to at least ${bar} bar, with a condensation test before and after (crystal warmed to 40 to 45 C, room-temperature water drop, wipe after about 1 minute).`, 'No water entry, no deformation, no condensation inside the crystal.', 'ISO 22810 (confirm procedure against the standard)'),
  ];
  if (d.purpose === 'dive') list.push(t('Diver\'s watch tests', `Overpressure at 125 % of rating (${r2(bar * 1.25)} bar) plus the standard's immersion, condensation, legibility, bezel, magnetism, shock and strap tests on this individual watch.`, 'All ISO 6425 requirements met; otherwise the watch must not be marked or sold as a diver\'s watch.', 'ISO 6425'));
  const qc = g.skeleton ? null : dialParts(g).qc;
  if (qc) list.push(t('Dial material and craft', '10x loupe in raking light, before mounting and again after casing.', qc));
  if (g.skeleton) list.push(t('Openworking inspection', '10x loupe on both sides before and after casing; check end-shakes and screw seating.', 'No burrs, chips or plating voids; bevels even; no cracked jewels; every wheel runs free.'));
  if (d.dialLayout === 'layered' || d.dialLayout === 'sector') list.push(t('Dial layout', 'Optical comparator against the approved artwork.', d.dialLayout === 'layered' ? 'Levels concentric, joint closed, hands clear the upper level.' : 'Zones concentric and dividing lines unbroken.'));
  if (engraved(g).length) list.push(t('Engraving', '10x comparison with the approved artwork.', 'Motif complete, even depth, no slips or burrs; sealing faces and threads untouched.'));
  if (isElectric(c)) list.push(t('Timekeeping and battery', 'Quartz analyser over several days; measure current draw.', `Rate and consumption within the figures on the ${c.name} data sheet.`, 'calibre data sheet'));
  else {
    // The published windows apply to the movement as supplied, not after it has been openworked.
    const published = g.skeleton ? null : RATE[d.caliber];
    list.push(t('Rate', 'Timing machine in at least 5 positions, then 24 h on the wrist simulator.', published ? `${published} s/day or better; aim much tighter after regulation.` : 'Proposed -15 to +15 s/day; confirm against the grade of movement supplied.', published ? 'published maker window (unverified secondary source)' : 'proposed'));
    list.push(t('Power reserve', `Fully wind, leave at rest and time until stop.`, `At least ${Math.round(c.reserve * 0.9)} h (90 % of the listed ${c.reserve} h).`));
    if (c.type === 'automatic') list.push(t('Self-winding', 'Run on a watch winder from a partly wound state.', 'Reserve increases; no rotor noise or contact with the caseback.'));
  }
  list.push(t('Crown and setting', 'Cycle every crown position 20 times.', `Positive clicks, winding and setting correct${g.screwDown ? ', crown threads start cleanly and seat fully' : ''}${g.at12 ? ', crown clear of the strap and usable between the lugs' : ''}.`));
  if (d.crownStyle === 'cabochon') list.push(t('Crown stone security', '10x inspection and a light probe after the crown cycles.', 'Cabochon tight, centred and undamaged.'));
  if (d.lugStyle === 'wire') list.push(t('Wire lug joints', '10x inspection and a pull test on each lug.', 'No cracks or voids; holds the strap pull load without movement.'));
  if (g.hasDateWindow) list.push(t('Date change', 'Advance through 31 days.', 'Date snaps over around midnight and each numeral sits centred in the window.'));
  if (g.gmt) list.push(t('GMT function', 'Set the second time zone and run 24 hours.', 'GMT hand tracks the 24-hour scale without drift or contact.'));
  if (g.chrono) list.push(t('Chronograph', '50 start, stop and reset cycles.', 'All chronograph hands return exactly to zero; pushers return freely.'));
  if (BEZELS[d.bezel].rotating) list.push(t('Bezel', 'Turn 10 full revolutions.', d.bezel === 'dive' ? 'Anticlockwise only, even clicks, zero marker aligns at 12.' : 'Even clicks, no play, markers align.'));
  if (d.lume !== 'none') list.push(t('Luminous check', 'Charge under daylight lamp, view in darkness after 10 minutes and 3 hours.', `Even glow on ${markerList(g).length ? 'hands and markers' : 'hands'}; time still legible.`));
  const stones = x.gemCount + (g.pave ? x.dialStones : stoneHours(g).length);
  if (stones) list.push(t('Stone security', '10x inspection and a soft brush and probe on each stone.', `All ${g.pave || (x.gemCount && d.gemSetting === 'baguette') ? 'set' : stones} stones tight, level and undamaged.`));
  if (LEATHER.includes(d.strap) && d.stitching !== 'none') list.push(t('Strap stitching and edges', 'Visual inspection and flexing.', 'Even stitch length, no loose ends, edges sealed.'));
  if (d.customWork) list.push(t('Bespoke work', 'Compare with the client-approved proof or sample.', `Matches the approved proof of: "${d.customWork}".`));
  list.push(t('Strap and spring bars', 'Pull test on each end and clasp.', 'Holds a 60 N pull without release (proposed load).'));
  return list;
}

// ---------------------------------------------------------------- risks and open points
function riskList(g) {
  const { d, x, c } = g;
  const risks = validate(d).map((i) => ({ level: ({ error: 'blocker', warn: 'warning', info: 'note' })[i.level], message: i.message }));
  const add = (level, message) => risks.push({ level, message });
  for (const note of subdialNotes(d, x)) add(/^Custom/.test(note) ? 'warning' : 'note', note); // small dials
  if (g.ringWidth < 0) add('blocker', `The movement casing (${c.casingD} mm) is larger than the case bore (${g.bore} mm).`);
  else if (g.ringWidth < 0.5) add('warning', `Only ${g.ringWidth} mm between movement and case wall: seat the movement directly and check clamp room on the drawing.`);
  if (!g.skeleton && g.dialSeat) add('note', `The dial blank (${g.dialW} mm) is wider than the case bore (${g.bore} mm), so that its edge is hidden all round the ${g.openW} mm opening: it sits in a seat turned into the wall under the bezel, which leaves ${g.dialSeat.wall} mm of wall at that level (proposed). The movement holder closes the bore below it.`);
  if (!g.skeleton && g.dialSeat && g.dialSeat.wall < 1.2) add('warning', `Only ${g.dialSeat.wall} mm of wall is left at the dial seat: confirm it holds the rated ${d.waterResistance} m, or narrow the opening with a rehaut ring.`);
  if (g.shaped) add('warning', `Shaped case: crystal, gasket and ${g.skeleton ? 'chapter ring' : 'dial'} are custom cut; a seal cannot be taken from stock.`);
  if (c.datePos && g.hasDateWindow && g.dialW / c.movementD > 1.35) add('note', 'Date disc radius is fixed by the movement, so the window cannot simply be moved outwards.');
  if (g.windowD && g.windowD > g.D - 2 * x.wall - 1) add('warning', 'Display window leaves very little caseback rim for the seal.');
  const risk = g.skeleton ? null : dialParts(g).risk;
  if (risk) add(['meteorite', 'stone', 'marquetry', 'enamel'].includes(d.dialFinish) ? 'warning' : 'note', risk);
  if (g.skeleton) add('warning', 'Openworking weakens the plate and bridges and normally ends the movement maker\'s warranty: order a spare movement or spare bridges (proposed).');
  if (g.skeleton && !g.chapterW && (markerList(g).length || g.stoneIndices)) add('warning', 'There is no chapter ring to carry the hour markers: mount them on a rehaut ring or omit them.');
  if (g.turn && g.hasDateWindow) add('warning', `The movement is turned ${Math.abs(g.turn) === 6 ? 'half a circle' : 'a quarter'} for a crown at ${g.crownAt}: the date stays at ${hourSay(g.datePos)}, as drawn, only with a date disc printed for the turned movement.`);
  if (!g.turn && ![3, 12].includes(g.crownHour) && d.dialTurn !== 'sideways') add('warning', `A crown at ${g.crownAt} is drawn with the dial as it stands for a crown at 3. A stock movement's stem leaves at its own 3 o'clock, so the movement is turned ${Math.abs(g.crownHour - 3) * 30} degrees in the case: the date disc and any small dial the movement drives must be made for that turn. Confirm before the dial is drawn.`);
  if (g.at12 && g.lugLen - g.crownT < 2) add('warning', `The crown head (${g.crownT} mm) reaches to within ${r2(Math.max(0, g.lugLen - g.crownT))} mm of the lug tips at 12: check that the spring bar and strap end clear it.`);
  if (g.pave || g.stoneIndices) add('warning', `Stones of ${d.gemSize} mm on the ${g.skeleton ? 'chapter ring' : 'dial'} add height that the ${g.stack.dial} mm dial layer does not include: check hand and crystal clearance.`);
  if (g.stoneIndices && stoneHours(g).length < x.dialStones) add('note', `Only ${stoneHours(g).length} hour positions are free for stones, fewer than the ${x.dialStones} allowed for in the engine's estimate.`);
  if (d.lugStyle === 'wire') add('note', 'Soldering heat can soften the case metal and mar finished faces: join before final finishing and coating.');
  if (d.caseMaterial === 'ceramic' || d.caseMaterial === 'forged-carbon') add('warning', `Threads and pressed tubes need metal inserts in this material${d.lugStyle === 'wire' ? '; wire lugs cannot be soldered to it' : ''}.`);
  if (['titanium-2', 'titanium-5'].includes(d.caseMaterial)) add('note', 'Titanium threads can gall: use a suitable grease on back and crown.');
  for (const p of x.details ?? []) if (p.clearOfWords) add('note', `Words are engraved on the left side of the case, where the ${p.kind === 'stones' ? 'stones' : 'inlays'} of detail ${p.index + 1} would run: the row stops either side of the words, leaving ${p.n} ${p.kind === 'stones' ? 'stones' : 'inlays'}. Confirm the gap with the client on the side-view proof.`);
  if (d.customWork) add('warning', 'The design includes bespoke work that the engine cannot check: method, price and feasibility are not yet confirmed.');
  add('note', `Thickness of ${x.thickness} mm is the engine's sum of layers; true height depends on the movement drawing, hand clearance and seal design.`);
  return risks;
}

function openPoints(g, dims) {
  const { d, x, c } = g;
  const list = dims.filter((v) => v.source === 'drawing').map((v) => `${v.group}: ${lower(v.label)} ${FROM_DRAWING}.`);
  if (d.customWork) list.unshift(`Bespoke work "${d.customWork}": watchmaker to confirm method and price.`);
  if (d.markers === 'hebrew' && markerList(g).length) list.push('Hebrew numerals: client approves the proof drawing (letter forms, orientation and size).');
  list.push(`Current revision of the ${c.name} drawing, including that movement diameter ${c.movementD} mm, casing ${c.casingD} mm and height ${c.height} mm still match.`);
  list.push('All tolerances are proposals: confirm them against the machine shop and gasket supplier.');
  list.push(`All values marked proposed (crystal, ${g.skeleton ? 'chapter ring' : 'dial blank'}, hand lengths, crown, gaskets, strap lengths) before cutting.`);
  list.push('Thread sizes and torques for crown tube and caseback.');
  const samples = [
    !g.skeleton && `dial ${d.dialColor}`,
    g.skeleton && `bridges (${lower(OPTIONS.bridgeColor[d.bridgeColor])})`,
    g.skeleton && g.chapterW && `chapter ring (${lower(OPTIONS.chapterColor[d.chapterColor])})`,
    d.markerColor !== 'auto' && markerList(g).length && `markers (${lower(OPTIONS.markerColor[d.markerColor])})`,
    !METAL_STRAP.includes(d.strap) && `strap ${d.strapColor}`,
    LEATHER.includes(d.strap) && d.stitching === 'contrast' && 'contrast stitching thread',
  ].filter(Boolean);
  if (samples.length) list.push(`Physical colour samples for ${samples.join(', ')}.`);
  list.push('Marker, numeral and scale artwork (original; no other house\'s logo or signature design).');
  if (d.engraving) list.push('Engraving: client signs off spelling, typeface and layout.');
  if (x.personal.marks.some((p) => p.ok)) list.push(`Client's own mark${x.personal.marks.length > 1 ? 's' : ''}: send a drawn proof at ten times life size (shape, size in mm, position) and have it signed before work starts.${x.personal.marks.some((p) => p.kind === 'logo') ? ' The client confirms the logo is their own.' : ''}`);
  if (engraved(g).length) list.push(`Decorative engraving: client approves original artwork for ${motif(g)} and the areas covered; name the engraver.`);
  if (g.skeleton) list.push('Skeleton: approve the openworking drawing, name the specialist, and agree rate and power-reserve limits after rework.');
  if (g.skeleton && !g.chapterW && (markerList(g).length || g.stoneIndices)) list.push('Skeleton without a chapter ring: decide where the hour markers are mounted.');
  if (d.dialFinish === 'stone') list.push(`${d.dialArt === 'classic' ? 'Which hardstone to use. ' : ''}Stone supplier, any dyeing or treatment to be disclosed, and approval of the actual slice.`);
  if (d.dialFinish === 'marquetry') list.push(`${d.dialArt === 'classic' ? 'Which marquetry material to use. ' : ''}Pattern drawing, material origin and adhesive.`);
  if (d.dialLayout !== 'standard') list.push('Dial layout drawing: zone or level diameters and step heights.');
  if (g.turn) list.push(`Movement turned for a crown at ${g.crownAt}: confirm casing clamps, dial feet and rotor or balance position allow it${g.hasDateWindow ? ', and whether a matching date disc exists' : ''}.`);
  if (g.at12) list.push('Strap or bracelet end design around the crown at 12.');
  if (d.crownStyle === 'cabochon') list.push('Crown cabochon: stone, size and origin documentation.');
  if (d.lugStyle === 'integrated') list.push('Integrated case-to-strap drawing and the maker of the strap or end links.');
  if (d.lugStyle === 'wire') list.push('Wire lug joining method, solder alloy and its effect on hallmarking.');
  if (x.material.precious) list.push('Alloy, hallmarking route and metal price basis.');
  if (x.gemCount || g.stoneIndices || g.pave) list.push('Stone grade, origin documentation and setting style.');
  if (x.gemCount && d.gemSetting === 'baguette') list.push('Baguette dimensions, taper and count from the setter\'s layout.');
  if (d.gem === 'none' && (d.bezel === 'gemset' || d.gemSetting === 'indices' || d.gemSetting === 'pave')) list.push('A stone setting is chosen but no stone: agree the stone or drop the setting.');
  if (d.strap === 'alligator' || d.strap === 'lizard') list.push('CITES paperwork for the leather and the destination country.');
  if (d.strap === 'ostrich') list.push('Ostrich leather origin and its CITES status for the source and destination countries.');
  if (d.purpose === 'dive') list.push('Whether the watch will be certified and marked to ISO 6425.');
  list.push(...unmapped(g));
  return list;
}

// ---------------------------------------------------------------- public: dossier
export function techPack(design, { title, notes } = {}) {
  const g = geometry(design);
  const { d, x, c } = g;
  const name = clean(title).trim().slice(0, 120) || (Object.values(PRESETS).find((p) => p.patch.purpose === d.purpose && p.patch.caliber === d.caliber)?.label) || 'Bespoke watch';
  const dimensions = dimensionList(g);
  const risks = riskList(g);
  const row = (label, value, source) => ({ label, value, source });
  const dialText = g.skeleton
    ? `${lower(OPTIONS.bridgeStyle[d.bridgeStyle])}, ${d.bridgeTint ? col(d.bridgeTint) : lower(OPTIONS.bridgeColor[d.bridgeColor])} bridges, ${lower(OPTIONS.bridgeFinish[d.bridgeFinish])}, ${lower(OPTIONS.chapterRing[d.chapterRing])}${g.chapterW ? ` (${d.chapterTint ? col(d.chapterTint) : lower(OPTIONS.chapterColor[d.chapterColor])})` : ''}`
    : `${OPTIONS.dialFinish[d.dialFinish]} ${col(d.dialColor)}${d.dialArt === 'classic' ? '' : `, ${lower(OPTIONS.dialArt[d.dialArt])}`}${d.dialLayout === 'standard' ? '' : `, ${lower(OPTIONS.dialLayout[d.dialLayout])}`}`;
  return {
    title: name,
    design: d,
    buildable: !risks.some((r) => r.level === 'blocker'),
    summary: {
      title: name,
      description: `${OPTIONS.caseShape[d.caseShape]} ${x.material.name} case${d.caseTint ? ` coated ${col(d.caseTint)}` : ''}, ${g.D} mm, ${x.thickness} mm thick, ${c.name} (${c.type}), ${g.skeleton ? 'openworked movement' : `${lower(OPTIONS.dialFinish[d.dialFinish])} dial`}, ${lower(OPTIONS.strap[d.strap])}.`,
      notes: clean(notes).slice(0, 2000),
      rows: [
        ...(d.customWork ? [row('Bespoke work (client\'s own words)', clean(d.customWork), 'client')] : []),
        row('Purpose', OPTIONS.purpose[d.purpose], 'client'),
        row('Case', `${OPTIONS.caseShape[d.caseShape]}, ${x.material.name}, ${lower(OPTIONS.caseFinish[d.caseFinish])}, ${caseCoat(d)}, ${lower(OPTIONS.lugStyle[d.lugStyle])}`, 'client'),
        row('Bezel', `${BEZELS[d.bezel].name}${SCALED.includes(d.bezel) && bezelColour(d) ? `, ${lower(bezelColour(d))} ${lower(OPTIONS.bezelInsert[d.bezelInsert])} insert` : bezelRingTint(d) ? `, ${col(bezelRingTint(d))}` : !SCALED.includes(d.bezel) && bezelColour(d) ? `, ${lower(bezelColour(d))}` : ''}${onPart(g, 'bezel').map((p) => `, set with ${setWords(p)}`).join('')}`, 'client'),
        row('Crown', `${OPTIONS.crown[d.crown]}, ${lower(OPTIONS.crownStyle[d.crownStyle])}, at ${g.crownAt} o'clock${d.crownTint ? `, ${col(d.crownTint)}` : ''}${crownExtras(g).map((t) => `, ${t}`).join('')}`, 'client'),
        row('Size', `${g.D} x ${g.L} x ${x.thickness} mm, lug to lug ${x.lugToLug} mm`, 'engine'),
        row('Movement', `${c.name}, ${lower(movementWords(d).plain)}${g.skeleton ? ', openworked' : ''}`, 'catalogue'),
        row('Water resistance', WR[d.waterResistance].label, 'client'),
        row('Crystal and back', `${OPTIONS.crystalShape[d.crystalShape]} ${lower(OPTIONS.crystal[d.crystal])}, ${lower(OPTIONS.caseback[d.caseback])}`, 'client'),
        row('Dial', `${dialText}, ${[g.stoneIndices ? 'stones at the hours' : '', ...g.ownMarkers.map((p) => `${p.kind === 'stones' ? stoneWord(p.material, p.n) : p.kind === 'inlay' ? 'inlays' : 'figures'} at ${p.n === 12 ? 'every hour' : `hours ${p.items.map((it) => it.hour).join(', ')}`}`), markerList(g).length ? `${lower(OPTIONS.markers[d.markers])}${g.takenHours.size ? ' at the other hours' : ''}` : !g.stoneIndices && !g.ownMarkers.length ? lower(OPTIONS.markers[d.markers]) : ''].filter(Boolean).join(', ')}${g.hasDateWindow ? ', date' : ''}`, 'client'),
        row('Hands', `${OPTIONS.handStyle[d.handStyle]}, ${handColour(d)}${d.secondsTint ? `; seconds hand ${col(d.secondsTint)}` : ''}`, 'client'),
        row('Strap', `${OPTIONS.strap[d.strap]}, ${d.lugWidth} mm, wrist ${d.wrist} cm${stitchWords(d)}`, 'client'),
        ...(x.gemCount || g.stoneIndices || g.pave ? [row('Stones', `${GEMS[d.gem].name}, ${lower(OPTIONS.gemSetting[d.gemSetting])}`, 'client')] : []),
        ...(engraved(g).length ? [row('Decorative engraving', `${OPTIONS.engravingMotif[d.engravingMotif]}, ${lower(OPTIONS.engravingOn[d.engravingOn])}`, 'client')] : []),
        row('Estimated weight', weightText(g), 'engine'),
        ...everythingRows(g, row),
        row('Quality level', OPTIONS.quality[d.quality], 'client'),
        // the client's own words and marks, exactly: the words on the back as they were written, never as the lettering renders them
        ...personalRows(d, x).filter(([label]) => !/^Back engraving/.test(label)).map(([label, value]) => row(label, clean(value), 'client')),
        ...(backWords(g) ? [row('Back engraving, exact text', backWords(g).exact, 'client'), row('Back engraving, lettering', backWords(g).fits, 'client')] : []),
        ...markEntries(g).filter((m) => !x.personal.marks[m.index].ok).map((m) => row(`Mark ${m.index + 1}`, m.spec, 'client')),
        ...detailRows(d, x).map(([label, value]) => row(label, clean(value), 'client')), // free design: every free colour with its code, every detail with its measures
      ],
    },
    billOfMaterials: bom(g),
    dimensions,
    finishing: finishingList(g),
    assembly: assemblySteps(g),
    qualityTests: qualityTests(g),
    risks,
    openPoints: openPoints(g, dimensions),
    sourceLegend: SOURCE_LEGEND,
  };
}

// ---------------------------------------------------------------- public: drawings
const FONT = 'Helvetica, Arial, sans-serif';
const num = (n) => String(r2(n));

/** A small drafting kit. One user unit is one millimetre of the watch. */
function sheet(title, [x0, y0, w, h]) {
  const out = [];
  const bottom = y0 + h;
  const k = {
    push: (s) => out.push(s),
    path: (d, extra = '') => out.push(`<path d="${d}" fill="none" stroke="#000" stroke-width="0.18"${extra}/>`),
    circle: (cx, cy, r, extra = '') => out.push(`<circle cx="${num(cx)}" cy="${num(cy)}" r="${num(r)}" fill="none" stroke="#000" stroke-width="0.18"${extra}/>`),
    rect: (x, y, rw, rh, extra = '') => out.push(`<rect x="${num(x)}" y="${num(y)}" width="${num(Math.max(0, rw))}" height="${num(Math.max(0, rh))}" fill="none" stroke="#000" stroke-width="0.18"${extra}/>`),
    line: (x1, y1, x2, y2, extra = '') => k.path(`M${num(x1)} ${num(y1)}L${num(x2)} ${num(y2)}`, extra),
    thin: (x1, y1, x2, y2) => k.line(x1, y1, x2, y2, ' style="stroke-width:0.08"'),
    text: (x, y, s, { anchor = 'middle', size = 1.4, rot, bold } = {}) => out.push(`<text x="${num(x)}" y="${num(y)}" font-size="${size}" text-anchor="${anchor}" fill="#000"${bold ? ' font-weight="bold"' : ''}${rot ? ` transform="rotate(${rot} ${num(x)} ${num(y)})"` : ''}>${esc(s)}</text>`),
    arrow: (x, y, dx, dy) => out.push(`<path d="M${num(x)} ${num(y)}L${num(x + dx * 1 + dy * 0.28)} ${num(y + dy * 1 + dx * 0.28)}L${num(x + dx * 1 - dy * 0.28)} ${num(y + dy * 1 - dx * 0.28)}Z" fill="#000"/>`),
    /** Horizontal dimension between x1 and x2 drawn at height y, with extension lines from fromY. */
    dimH(x1, x2, y, fromY, label) {
      for (const x of [x1, x2]) k.thin(x, fromY, x, y + Math.sign(y - fromY) * 0.8);
      k.thin(x1, y, x2, y); k.arrow(x1, y, 1, 0); k.arrow(x2, y, -1, 0);
      k.text((x1 + x2) / 2, y - 0.5, label);
    },
    dimV(y1, y2, x, fromX, label) {
      for (const y of [y1, y2]) k.thin(fromX, y, x + Math.sign(x - fromX) * 0.8, y);
      k.thin(x, y1, x, y2); k.arrow(x, y1, 0, 1); k.arrow(x, y2, 0, -1);
      k.text(x - 0.5, (y1 + y2) / 2, label, { rot: -90 });
    },
    centre(cx, cy, rx, ry = rx) {
      const extra = ' stroke-dasharray="3 0.6 0.6 0.6" style="stroke-width:0.07"';
      k.line(cx - rx, cy, cx + rx, cy, extra); k.line(cx, cy - ry, cx, cy + ry, extra);
    },
    done() {
      // Title, scale bar and notes on the lower edge.
      k.text(x0 + 2, y0 + 3.2, title, { anchor: 'start', size: 2, bold: true });
      k.line(x0 + 2, bottom - 3.4, x0 + 12, bottom - 3.4);
      for (const x of [x0 + 2, x0 + 7, x0 + 12]) k.line(x, bottom - 4.1, x, bottom - 2.7);
      k.text(x0 + 13, bottom - 2.9, '10 mm. Dimensions in mm, drawn to scale.', { anchor: 'start', size: 1.15 });
      k.text(x0 + 2, bottom - 0.9, '(P) = proposed, maker to confirm. (D) = to be taken from the calibre\'s technical drawing.', { anchor: 'start', size: 1.15 });
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${[x0, y0, w, h].map(num).join(' ')}" width="${Math.round(w * 10)}" height="${Math.round(h * 10)}" style="max-width:100%;height:auto" font-family="${FONT}" role="img" aria-label="${esc(title)}"><rect x="${num(x0)}" y="${num(y0)}" width="${num(w)}" height="${num(h)}" fill="#fff"/>${out.join('')}</svg>`;
    },
  };
  return k;
}

/** Outline of the case (or anything inset from it) as a path, centred on 0,0. */
function outline(shape, w, h) {
  const a = w / 2, b = h / 2, f = (x, y) => `${num(x * a)} ${num(y * b)}`;
  if (shape === 'round') return `M0 ${num(-b)}A${num(a)} ${num(b)} 0 1 1 0 ${num(b)}A${num(a)} ${num(b)} 0 1 1 0 ${num(-b)}Z`;
  if (shape === 'tonneau') return `M${f(-0.78, -0.97)}C${f(-0.26, -1.01)} ${f(0.26, -1.01)} ${f(0.78, -0.97)}C${f(1.08, -0.5)} ${f(1.08, 0.5)} ${f(0.78, 0.97)}C${f(0.26, 1.01)} ${f(-0.26, 1.01)} ${f(-0.78, 0.97)}C${f(-1.08, 0.5)} ${f(-1.08, -0.5)} ${f(-0.78, -0.97)}Z`;
  const r = Math.min(a, b) * (shape === 'cushion' ? 0.55 : 0.14);
  return `M${num(-a + r)} ${num(-b)}H${num(a - r)}Q${num(a)} ${num(-b)} ${num(a)} ${num(-b + r)}V${num(b - r)}Q${num(a)} ${num(b)} ${num(a - r)} ${num(b)}H${num(-a + r)}Q${num(-a)} ${num(b)} ${num(-a)} ${num(b - r)}V${num(-b + r)}Q${num(-a)} ${num(-b)} ${num(-a + r)} ${num(-b)}Z`;
}

const polar = (r, deg) => [r * Math.sin((deg * Math.PI) / 180), -r * Math.cos((deg * Math.PI) / 180)];
/** Distance from the centre to the edge of the dial opening at an angle (rectangle for shaped dials). */
const edge = (g, deg, w = g.openW, h = g.openH) => (g.shaped
  ? Math.min(w / 2 / Math.max(1e-6, Math.abs(Math.sin((deg * Math.PI) / 180))), h / 2 / Math.max(1e-6, Math.abs(Math.cos((deg * Math.PI) / 180))))
  : w / 2);
/** Half height of the lug root: where the lug meets the case outline. */
function lugs(g, k, mirrorLabel) {
  const { d, L, x } = g;
  const half = d.lugWidth / 2, thick = 2.2, top = x.lugToLug / 2;
  // Start lugs inside the outline at their inner x so they join curved cases.
  const rootAt = (px) => (d.caseShape === 'round' ? Math.sqrt(Math.max(0, (g.D / 2) ** 2 - px ** 2)) : L / 2);
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      const inner = sx * half, outer = sx * (half + thick);
      k.path(`M${num(inner)} ${num(sy * rootAt(half))}L${num(inner)} ${num(sy * top)}L${num(outer)} ${num(sy * top)}L${num(outer)} ${num(sy * rootAt(Math.min(half + thick, g.D / 2 - 0.2)))}`, mirrorLabel);
    }
  }
}

/** A point on the case outline (schematic for curved sides) at an angle. */
const caseEdge = (g, deg) => {
  const [px, py] = polar(1, deg);
  return g.d.caseShape === 'round' ? g.D / 2 : Math.min(g.D / 2 / Math.max(1e-6, Math.abs(px)), g.L / 2 / Math.max(1e-6, Math.abs(py)));
};

/** The crown head drawn from radius r outwards towards an angle. */
function crownArt(g, k, r, deg, cy = 0) {
  const { d, crownD: h, crownT: t } = g;
  const a = num(r), b = num(r + t), top = num(cy - h / 2), bottom = num(cy + h / 2);
  const ink = 'fill="none" stroke="#000" stroke-width="0.18"';
  let shape = `<rect x="${a}" y="${top}" width="${num(t)}" height="${num(h)}" rx="0.5" ${ink}/>`;
  if (d.crownStyle === 'onion') shape = `<ellipse cx="${num(r + t / 2)}" cy="${num(cy)}" rx="${num(t / 2)}" ry="${num(h / 2)}" ${ink}/>`;
  if (d.crownStyle === 'conical') shape = `<path d="M${a} ${num(cy - h * 0.3)}L${b} ${top}V${bottom}L${a} ${num(cy + h * 0.3)}Z" ${ink}/>`;
  if (d.crownStyle === 'cabochon') shape = `<rect x="${a}" y="${top}" width="${num(t - 0.8)}" height="${num(h)}" rx="0.5" ${ink}/><path d="M${num(r + t - 0.8)} ${num(cy - h / 4)}Q${num(r + t + 0.8)} ${num(cy)} ${num(r + t - 0.8)} ${num(cy + h / 4)}" ${ink}/>`;
  k.push(deg === 90 ? shape : `<g transform="rotate(${deg - 90})">${shape}</g>`);
}

/** Chapter ring and the openworked movement behind it, schematic. */
function skeletonArt(g, k) {
  const { d, c } = g;
  const mr = Math.min(c.movementD / 2, g.openW / 2);
  k.circle(0, 0, mr, ' stroke-dasharray="0.8 0.5"');
  for (let i = 0; i < 3; i += 1) {
    const [px, py] = polar(mr * 0.55, i * 120 + 60);
    k.circle(px, py, mr * 0.28, ' style="stroke-width:0.1"');
    const [qx, qy] = polar(mr, i * 120);
    k.line(0, 0, qx, qy, ' style="stroke-width:0.1"');
  }
  if (!g.chapterW) return;
  if (d.chapterRing === 'arc') {
    for (const r of [g.openW / 2, g.openW / 2 - g.chapterW]) k.path(`M${num(-r)} 0A${num(r)} ${num(r)} 0 0 1 ${num(r)} 0`);
    for (const s of [-1, 1]) k.line(s * (g.openW / 2 - g.chapterW), 0, s * g.openW / 2, 0);
  } else k.path(outline(g.shaped ? d.caseShape : 'round', g.openW - 2 * g.chapterW, g.openH - 2 * g.chapterW));
}

/** Sector lines or the step of a multi-level dial, schematic. */
function layoutArt(g, k) {
  const { d } = g;
  const r = Math.min(g.openW, g.openH) / 2;
  if (d.dialLayout === 'sector') {
    k.circle(0, 0, r * 0.82, ' style="stroke-width:0.08"');
    k.circle(0, 0, r * 0.5, ' style="stroke-width:0.08"');
    for (let i = 0; i < 4; i += 1) { const [a, b] = polar(r * 0.5, i * 90 + 45), [p, q] = polar(r * 0.82, i * 90 + 45); k.line(a, b, p, q, ' style="stroke-width:0.08"'); }
  }
  if (d.dialLayout === 'layered') for (const f of [0.66, 0.63]) k.circle(0, 0, r * f, ' style="stroke-width:0.1"');
}

/** Stones standing in for the hour markers. */
function stoneArt(g, k) {
  for (const h of stoneHours(g)) {
    const deg = (h % 12) * 30, [px, py] = polar(edge(g, deg) - 1.4, deg);
    k.circle(px, py, g.d.gemSize / 2);
  }
}

function markerArt(g, k, size) {
  const { d } = g;
  for (const h of markerList(g)) {
    const deg = (h % 12) * 30;
    const numeral = ['arabic', 'arabic-raised', 'breguet', 'roman', 'hebrew'].includes(d.markers);
    const r = edge(g, deg) - (g.chapterW ? g.chapterW / 2 : 1.4);
    const [px, py] = polar(r - (numeral && !g.chapterW ? 0.4 : 0), deg);
    if (numeral) k.text(px, py + size * 0.35, NUMERALS[d.markers]?.[h] ?? String(h), { size: g.chapterW ? Math.min(size, g.chapterW) : size });
    else if (d.markers === 'dots') k.circle(px, py, h % 3 ? 0.55 : 0.8);
    else k.push(`<rect x="-0.35" y="${num(-edge(g, deg) + 0.7)}" width="0.7" height="${h % 3 ? 1.8 : 2.6}" transform="rotate(${deg})" fill="none" stroke="#000" stroke-width="0.14"/>`);
  }
}

function dialFeatures(g, k, labelled) {
  const { c } = g;
  for (const sd of g.subList) { // small dials: drawn where they stand and as large as they are
    k.circle(sd.x, sd.y, sd.r, ' stroke-dasharray="0.8 0.4"');
    if (labelled) k.text(sd.x, sd.y + 0.4, `${sd.shows === 'seconds' ? 'sec' : 'sub'} ⌀${sd.mm}`, { size: 1 });
  }
  if (g.openHeart) {
    const [px, py] = polar(g.subR, g.heartPos * 30);
    k.circle(px, py, g.openW * 0.14, ' stroke-dasharray="0.8 0.4"');
    if (labelled) k.text(px, py + 0.4, 'open (D)', { size: 1 });
  }
  for (const [pos, word] of [[g.moonPos, 'moon'], [g.gaugePos, 'reserve']]) if (pos) {
    const [px, py] = polar(g.subR, pos * 30);
    k.circle(px, py, Math.min(g.openW * 0.13, 4), ' stroke-dasharray="0.8 0.4"');
    if (labelled) k.text(px, py + 0.4, `${word} (D)`, { size: 1 });
  }
  if (g.hasDateWindow) {
    const r = Math.min(edge(g, g.datePos * 30) - 3, c.movementD / 2 - 2);
    const [px, py] = polar(r, g.datePos * 30);
    k.rect(px - 1.5, py - 1.1, 3, 2.2, ' stroke-dasharray="0.8 0.4"');
    if (labelled) k.text(px, py + 2.4, 'date (D)', { size: 1 });
    else k.text(px, py + 0.4, '31', { size: 1.2 });
  }
}

function frontView(g) {
  const { d, x, D, L } = g;
  const hy = x.lugToLug / 2, hx = D / 2;
  const k = sheet('FRONT VIEW', [-hx - 13, -hy - 13, D + 28, x.lugToLug + 30]);
  k.centre(0, 0, hx + 2, hy + 1);
  lugs(g, k);
  k.path(outline(d.caseShape, D, L), ' style="stroke-width:0.3;fill:none"');
  const inner = D - 2 * g.bw, innerH = L - 2 * g.bw;
  k.path(outline(d.caseShape, inner, innerH));
  if (g.openW < inner - 0.05) k.path(outline(g.shaped ? d.caseShape : 'round', g.openW, g.openH), ' stroke-dasharray="1 0.4"');
  if (x.gemCount && !g.shaped) for (let i = 0; i < x.gemCount; i += 1) { const [px, py] = polar((D - g.bw) / 2, (i * 360) / x.gemCount); k.circle(px, py, d.gemSize / 2, ' style="stroke-width:0.08"'); }
  if (x.gemCount && g.shaped) {
    // Round dash caps along the setting line: a black ring of dots, hollowed by a white one.
    for (const [ink, w] of [['#000', d.gemSize], ['#fff', d.gemSize - 0.2]]) k.path(outline(d.caseShape, D - g.bw, L - g.bw), ` style="stroke:${ink};stroke-width:${num(w)};stroke-dasharray:0 ${num(d.gemSize + 0.1)};stroke-linecap:round"`);
  }
  if (g.skeleton) skeletonArt(g, k); else layoutArt(g, k);
  markerArt(g, k, 1.8);
  stoneArt(g, k);
  dialFeatures(g, k, false);
  if (g.skeleton) k.text(0, g.openH * 0.22, 'openworked (D)', { size: 1 });
  if (g.pave) k.text(0, g.openH * 0.22, 'pav\u00e9 dial', { size: 1 });
  // Hands at 10:08, proposed lengths.
  for (const [len, deg, w] of [[g.hourLen, 304, 0.5], [g.minuteLen, 48, 0.35], [g.secondLen, 210, 0.12]]) {
    const [px, py] = polar(Math.min(len, edge(g, deg)), deg);
    k.line(0, 0, px, py, ` style="stroke-width:${w}"`);
  }
  k.circle(0, 0, 0.6);
  // Crown and pushers.
  const crownDeg = (g.crownHour % 12) * 30;
  const cr = caseEdge(g, crownDeg);
  crownArt(g, k, cr, crownDeg);
  for (const deg of g.pushers) { k.push(`<rect x="${num(caseEdge(g, deg))}" y="-1.6" width="2.6" height="3.2" transform="rotate(${deg - 90})" fill="none" stroke="#000" stroke-width="0.18"/>`); }
  const [lx, ly] = g.at12 ? [d.lugWidth / 2 + 5, -L / 2 - 1.5] : [hx + g.crownT + 0.6, polar(cr + g.crownT, crownDeg)[1] + g.crownD / 2 + 2];
  k.text(lx, ly, `crown ${g.crownD} (P) at ${g.crownAt}`, { anchor: 'middle', size: 1.1 });

  k.dimH(-hx, hx, -hy - 3, 0, `${d.caseShape === 'round' ? '\u00d8 ' : ''}${num(D)}`);
  k.dimH(-g.openW / 2, g.openW / 2, -hy - 6.8, 0, `dial opening ${num(g.openW)}`);
  k.dimV(-hy, hy, -hx - 7, -d.lugWidth / 2 - 2.2, `lug to lug ${num(x.lugToLug)}`);
  k.dimV(-L / 2, L / 2, -hx - 3, 0, `case ${num(L)}`);
  k.dimH(-d.lugWidth / 2, d.lugWidth / 2, hy + 3.5, hy, `lug width ${num(d.lugWidth)}`);
  const bz = polar(hx - g.bw / 2, 135);
  k.line(bz[0], bz[1], hx + 2, hy - 1.5, ' style="stroke-width:0.08"');
  k.circle(bz[0], bz[1], 0.2);
  k.text(hx + 2.3, hy - 0.4, `bezel ${num(g.bw)} wide`, { anchor: 'middle', size: 1.1 });
  return k.done();
}

function sideView(g) {
  const { d, x, stack } = g;
  // A crown at 12 is cut through 12 and 6, so the case length takes the place of its width.
  const D = g.at12 ? g.L : g.D;
  const [crystalW, dialW, openW] = g.at12 ? [g.crystalH, g.dialH, g.openH] : [g.crystalW, g.dialW, g.openW];
  const T = x.thickness, hx = D / 2;
  // y grows downwards: 0 is the top of the crystal, T the underside of the back.
  const yc = stack.crystal, yb = yc + stack.bezel, yh = yb + stack.hands, yd = yh + stack.dial, ym = yd + stack.movement;
  const k = sheet(`SIDE SECTION through ${g.crownAt} o'clock (schematic internals)`, [-hx - 10, -15, D + 39, T + 32]);
  const hatch = ' style="fill:url(#tp-hatch)"';
  k.push('<defs><pattern id="tp-hatch" width="0.8" height="0.8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="0.8" stroke="#000" stroke-width="0.12"/></pattern></defs>');
  // Case walls, bezel, caseback.
  const wallTop = yb, wallBottom = ym;
  const bore = (D - 2 * x.wall) / 2;
  for (const s of [-1, 1]) {
    k.rect(s < 0 ? -hx : bore, wallTop, hx - bore, wallBottom - wallTop, hatch);
    k.rect(s < 0 ? -hx : hx - g.bw, yc, g.bw, stack.bezel, hatch);
  }
  // Back: rim, and either a plate or a window.
  const win = g.windowD / 2;
  if (win) {
    for (const s of [-1, 1]) k.rect(s < 0 ? -hx + 0.6 : win, ym, hx - 0.6 - win, stack.back, hatch);
    k.rect(-win, ym + stack.back - 1, 2 * win, 1);
    k.text(0, ym + stack.back - 0.2, `sapphire window \u00d8 ${num(g.windowD)} (P)`, { size: 0.9 });
  } else k.rect(-hx + 0.6, ym, D - 1.2, stack.back, hatch);
  // Movement, dial, hands, crystal.
  const mw = g.c.movementD / 2;
  k.rect(-mw, yd, 2 * mw, stack.movement);
  k.text(0, yd + stack.movement / 2 + 0.5, `${g.c.name}  \u00d8 ${num(g.c.movementD)}`, { size: 1.2 });
  if (g.ringWidth >= 0.3) for (const s of [-1, 1]) k.rect(s < 0 ? -bore : mw, yd + 0.3, bore - mw, Math.max(0.4, stack.movement - 0.6), ' stroke-dasharray="0.5 0.3"');
  if (!g.skeleton) k.rect(-dialW / 2, yh, dialW, stack.dial, ' style="fill:#000"');
  else {
    // No dial plate: only the chapter ring, cut twice (once for an upper arc through 12 and 6).
    if (g.chapterW) for (const s of g.at12 && d.chapterRing === 'arc' ? [-1] : [-1, 1]) k.rect(s < 0 ? -dialW / 2 : dialW / 2 - g.chapterW, yh, g.chapterW, stack.dial, ' style="fill:#000"');
    for (const f of [-0.55, -0.15, 0.3]) k.rect(f * mw, yd + 0.4, mw * 0.25, Math.max(0.4, stack.movement - 0.8), ' stroke-dasharray="0.4 0.3"');
    k.text(0, yd + stack.movement - 0.3, 'openworked (D)', { size: 0.8 });
  }
  const post = yb + 0.2;
  k.line(0, yh, 0, post, ' style="stroke-width:0.6"');
  k.line(-1, yh - stack.hands * 0.3, g.hourLen, yh - stack.hands * 0.3, ' style="stroke-width:0.22"');
  k.line(-2, yh - stack.hands * 0.55, g.minuteLen, yh - stack.hands * 0.55, ' style="stroke-width:0.18"');
  k.line(-3, yh - stack.hands * 0.8, g.secondLen, yh - stack.hands * 0.8, ' style="stroke-width:0.1"');
  const cw = crystalW / 2, t = x.crystalT, rise = g.dome;
  const slab = yc - t; // underside of a flat slab sits on top of the bezel layer
  if (d.crystalShape === 'flat') k.rect(-cw, slab, 2 * cw, t, hatch);
  else if (d.crystalShape === 'domed') k.path(`M${num(-cw)} ${num(yc)}V${num(yc - t)}Q0 ${num(yc - t - 2 * rise)} ${num(cw)} ${num(yc - t)}V${num(yc)}Z`, hatch);
  else k.path(`M${num(-cw)} ${num(yc)}V${num(0.8)}Q${num(-cw)} 0 ${num(-cw + 0.8)} 0H${num(cw - 0.8)}Q${num(cw)} 0 ${num(cw)} 0.8V${num(yc)}Z`, hatch);
  // Crown and tube on the 3 o'clock side. Stem height is schematic.
  const sy = yd + stack.movement / 2;
  crownArt(g, k, hx, 90, sy);
  k.line(mw, sy, hx + g.crownT, sy, ' stroke-dasharray="1.2 0.4"');
  k.text(hx + 1, T + 2.6, 'stem height (D)', { size: 1 });

  k.dimH(-hx, hx, -7.5, yc, `${num(D)}`);
  k.dimH(-cw, cw, -3.5, 0.2, `crystal ${num(crystalW)} (P)`);
  k.dimV(0, T, -hx - 4, -hx, `total ${num(T)}`);
  // Stack chain: exact engine layer boundaries, labels spread so none overlap.
  const bounds = [['Crystal', 0, yc], ['Bezel', yc, yb], ['Hands', yb, yh], ['Dial', yh, yd], ['Movement', yd, ym], ['Back', ym, T]];
  const lx = hx + g.crownT + 3, gap = 2.3;
  const first = T / 2 - (gap * (bounds.length - 1)) / 2;
  bounds.forEach(([label, a, b], i) => {
    const ly = first + i * gap, mid = (a + b) / 2;
    k.thin(hx + 0.2, a, hx + 1.4, a);
    k.thin(hx + 0.8, mid, lx - 0.4, ly);
    k.text(lx, ly + 0.45, `${label} ${num(stack[label.toLowerCase()])}`, { anchor: 'start', size: 1.25 });
  });
  k.thin(hx + 0.2, T, hx + 1.4, T);
  k.thin(hx + 0.8, 0, hx + 0.8, T);
  k.text(-hx - 6, T + 5, `wall ${num(x.wall)}   bore ${num(bore * 2)}   ${g.skeleton ? 'ring' : 'dial'} ${num(dialW)} (P)   dial opening ${num(openW)}`, { anchor: 'start', size: 1.2 });
  return k.done();
}

function backView(g) {
  const { d, x, D, L } = g;
  const hy = x.lugToLug / 2, hx = D / 2;
  const W = Math.max(D + 22, 60);
  const k = sheet('CASEBACK (seen from behind)', [-W / 2, -hy - 8, W, x.lugToLug + (d.engraving ? 27 : 22)]);
  k.centre(0, 0, hx + 2, hy + 1);
  lugs(g, k);
  k.path(outline(d.caseShape, D, L), ' style="stroke-width:0.3;fill:none"');
  const plateW = D - 3, plateH = L - 3;
  k.path(outline(d.caseShape, plateW, plateH));
  // Seen from behind, left and right are mirrored.
  const crownDeg = 360 - (g.crownHour % 12) * 30;
  crownArt(g, k, caseEdge(g, crownDeg), crownDeg % 360);
  if (g.threadedBack) for (let i = 0; i < 6; i += 1) k.push(`<rect x="-1" y="${num(-plateW / 2 + 0.2)}" width="2" height="0.8" transform="rotate(${i * 60 + 30})" fill="none" stroke="#000" stroke-width="0.15"/>`);
  else {
    const xs = plateW / 2 - 1.8, ys = plateH / 2 - 1.8;
    for (const sy of L > D ? [-1, 0, 1] : [-1, 1]) for (const sx of [-1, 1]) { k.circle(sx * xs, sy * ys, 0.8); k.line(sx * xs - 0.5, sy * ys, sx * xs + 0.5, sy * ys); }
  }
  const room = g.shaped ? plateH : plateW;
  if (g.windowD) {
    k.circle(0, 0, g.windowD / 2);
    k.circle(0, 0, g.c.movementD / 2, ' stroke-dasharray="0.8 0.5"');
    if (g.skeleton) k.text(0, 3.4, 'openworked movement (D)', { size: 1.1 });
    k.text(0, -1, `sapphire \u00d8 ${num(g.windowD)} (P)`, { size: 1.3 });
    k.text(0, 1.2, g.c.name, { size: 1.2 });
    k.dimH(-g.windowD / 2, g.windowD / 2, hy + 3.5, 3, `window ${num(g.windowD)} (P)`);
  } else {
    k.text(0, -room * 0.18, g.c.name, { size: 1.3 });
    k.text(0, -room * 0.18 + 2, `${x.material.name === g.backMetal ? x.material.name : 'steel or titanium'}  ${d.waterResistance} m`, { size: 1.2 });
    k.dimH(-plateW / 2, plateW / 2, hy + 3.5, plateH / 4, `back plate ${num(plateW)} (P)`);
  }
  if (d.engraving) {
    k.text(0, hy + 7, 'Engraving on the back (layout and lettering to be approved):', { size: 1.1 });
    k.text(0, hy + 9.4, [d.engraving, d.engraving2, d.engraving3].filter(Boolean).join('   /   '), { size: 1.4 });
  }
  k.text(0, -hy - 3, g.threadedBack ? 'screw-down back, 6 key notches (P)' : `screwed back, ${L > D ? 6 : 4} screws (P)`, { size: 1.2 });
  return k.done();
}

function dialView(g) {
  const { d, x } = g;
  const hw = g.dialW / 2, hh = g.dialH / 2;
  const k = sheet(`${g.skeleton ? 'CHAPTER RING AND OPENWORK' : 'DIAL'} LAYOUT (angles clockwise from 12)`, [-hw - 11, -hh - 11, g.dialW + 40, g.dialH + 24]);
  k.centre(0, 0, hw + 1, hh + 1);
  if (!g.skeleton || (g.chapterW && d.chapterRing !== 'arc')) k.path(outline(g.shaped ? d.caseShape : 'round', g.dialW, g.dialH), ' style="stroke-width:0.3;fill:none"');
  k.path(outline(g.shaped ? d.caseShape : 'round', g.openW, g.openH), ' stroke-dasharray="1 0.4"');
  if (g.skeleton) skeletonArt(g, k); else layoutArt(g, k);
  for (let i = 0; i < 60; i += 1) {
    if (g.skeleton && (!g.chapterW || (d.chapterRing === 'arc' && i > 15 && i < 45))) continue;
    const deg = i * 6, r = edge(g, deg), [a, b] = polar(r, deg), [p, q] = polar(r - (i % 5 ? 0.35 : 0.7), deg);
    k.line(a, b, p, q, ' style="stroke-width:0.07"');
  }
  for (let h = 0; h < 12; h += 1) {
    const deg = h * 30, [px, py] = polar(edge(g, deg, g.dialW, g.dialH) + 2, deg);
    k.text(px, py + 0.4, `${deg}\u00b0`, { size: 1.1 });
  }
  markerArt(g, k, 1.7);
  stoneArt(g, k);
  dialFeatures(g, k, true);
  k.circle(0, 0, 0.8);
  k.text(0, 2.4, g.skeleton ? 'hand axis' : 'centre hole (D)', { size: 0.9 });
  k.dimH(-hw, hw, -hh - 5, 0, `${g.skeleton ? (g.chapterW ? 'ring' : 'frame') : 'blank'} ${num(g.dialW)} (P)`);
  k.dimV(-g.openH / 2, g.openH / 2, -hw - 5.5, 0, `opening ${num(g.openH)}`);
  if (g.shaped) k.dimH(-g.openW / 2, g.openW / 2, hh + 5, 0, `opening ${num(g.openW)}`);
  // Table of positions.
  const tx = hw + 6;
  let ty = -hh + 1;
  const row = (s, bold) => { k.text(tx, ty, s, { anchor: 'start', size: 1.2, bold }); ty += 1.9; };
  row('POSITIONS', true);
  const marks = markerList(g);
  const stones = stoneHours(g);
  row(marks.length ? `${OPTIONS.markers[d.markers]} (${marks.length}):` : stones.length ? `Stones at the hours (${stones.length})` : 'No hour markers');
  for (let i = 0; i < marks.length; i += 4) row(marks.slice(i, i + 4).map((h) => `${(h % 12) * 30}\u00b0`).join('  '));
  if (g.hasDateWindow) row(`Date window: ${(g.datePos % 12) * 30}\u00b0`);
  for (const pos of g.subdials) row(`Subdial: ${(pos % 12) * 30}\u00b0`);
  if (g.openHeart) row(`Open heart: ${(g.heartPos % 12) * 30}\u00b0`);
  row(`Crown: ${(g.crownHour % 12) * 30}\u00b0`);
  if (g.pave) row('Pav\u00e9 dial');
  if (g.skeleton) row(g.chapterW ? `Chapter ring width: ${num(g.chapterW)} (P)` : 'No chapter ring');
  if (!g.skeleton || g.chapterW) row(`Thickness: ${num(g.stack.dial)}`);
  row(g.skeleton ? 'Fixing and cut lines: (D)' : 'Feet: (D)');
  row(`Outline: ${g.shaped ? `${num(g.dialW)} x ${num(g.dialH)}` : `\u00d8 ${num(g.dialW)}`} (P)`);
  if (x.shape.shapedDial) row('Corners per case (P)');
  return k.done();
}

/** Dimensioned black-on-white drawings, as SVG strings in millimetres. */
export function technicalDrawings(design) {
  const g = geometry(design);
  return { front: frontView(g), side: sideView(g), caseback: backView(g), dial: dialView(g) };
}
