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
import { detailRows } from './details.js'; // free design: exact colours, placed details and text edits, for the watchmaker
import { buckleOf, buckleWidthOf, strapHolesOf, strapTailOf } from './catalog.js';
import { CALIBERS as _CAL, claspOf, markerMakeOf, dateHour, isElectric, METAL_BANDS, LEATHERS, PART_ORIGIN } from './catalog.js';
import { movementWords, originLabel, originsOf, accuracyPromise, calibreFacts, buyerNotes, notShown, NOT_SHOWN, weightWords } from './guide.js';

export const FROM_DRAWING = 'to be taken from the calibre\'s technical drawing';

export const SOURCE_LEGEND = {
  catalogue: 'Listed in the Trait catalogue. Confirm calibre data against the current manufacturer drawing.',
  engine: 'Calculated by the Trait engine from the chosen design.',
  proposed: 'Proposed starting point. The maker must confirm or replace it before cutting.',
  drawing: `Not held by Trait: ${FROM_DRAWING}.`,
  client: 'Chosen by the client.',
};

const r2 = (n) => Math.round(n * 100) / 100;
const lower = (s) => s.charAt(0).toLowerCase() + s.slice(1);
const HOUR = (h) => `${h} o'clock (${(h % 12) * 30} deg)`;
/** Hours the movement is turned in the case to bring the crown from 3 to each position. */
const TURN = { 3: 0, 4: 1, 12: -3, 9: 6 };
/** Chapter ring width, proposed. An unmapped ring takes the full width. */
const RING_WIDTH = { full: 2.6, slim: 1.4, arc: 2.6, none: 0 };
/** Crown head size against the knurled crown, proposed: [extra diameter, extra length]. */
const CROWN_SIZE = { knurled: [0, 0], onion: [1, 0.6], cabochon: [0.4, 0.8], conical: [1.2, 0.4] };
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
  const dialW = r2(Math.max(openW - 0.1, Math.min(openW + 1, bore - 0.1)));
  const dialH = shaped ? r2(Math.max(openH - 0.1, Math.min(openH + 1, L - 2 * x.wall - 0.1))) : dialW;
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
  // Turning the movement moves everything it drives: date, subdials, open heart, pushers.
  const turn = TURN[d.crownPosition] ?? 0;
  const at = (h) => ((h + turn + 11) % 12) + 1;
  const [extraD, extraT] = CROWN_SIZE[d.crownStyle] ?? [0, 0];
  const hasDateWindow = Boolean(c.datePos && d.dateWindow && !skeleton);
  return {
    d, x, c, D, L, shaped, bw, bore, openW, openH, dialW, dialH, crystalW, crystalH, ringWidth, stack, chrono, screwDown, threadedBack, dome, backMetal,
    skeleton, turn, hasDateWindow,
    at12: d.crownPosition === '12',
    crownHour: at(3),
    // with the crown on the left the date keeps the place the client chose, on a disc printed for the turned movement
    datePos: c.datePos ? (d.crownPosition === '9' ? dateHour(d) ?? c.datePos : at(dateHour(d) ?? c.datePos)) : null,
    moonPos: c.moon && !skeleton ? at(c.moon) : null, gaugePos: c.gauge && !skeleton ? at(c.gauge) : null,
    subdials: skeleton && !x.subdials.own ? c.subdials.map(at) : x.subdials.list.map((p) => p.at).filter(Boolean), // small dials: the ones on this watch, where they really stand
    subList: x.subdials.list,
    heartPos: at(9),
    chapterW: skeleton ? (RING_WIDTH[d.chapterRing] ?? RING_WIDTH.full) : 0,
    stoneIndices: d.gemSetting === 'indices' && x.dialStones > 0,
    pave: d.gemSetting === 'pave' && x.dialStones > 0,
    lugLen: r2((x.lugToLug - L) / 2),
    crownD: (screwDown ? 6 : 5) + extraD,
    crownT: r2(Math.min(screwDown ? 4 : 3.4, x.thickness * 0.55) + extraT),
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
  return g.d.markers === 'none' || g.stoneIndices ? [] : hourPositions(g);
}

const stoneHours = (g) => (g.stoneIndices ? hourPositions(g) : []);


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
  add('Strap', 'Width at buckle', buckleWidthOf(d), 'mm', d.strapTaper === 'classic' ? 'proposed' : 'client'); // buckle and clasp: the engine's width, which the buckle is made to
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
    ['case finish', CASE_FINISH, d.caseFinish], ['lug style', CASE_STYLE_LUGS, d.lugStyle], ['crown style', CROWNS, d.crownStyle], ['crown position', TURN, d.crownPosition],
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

const markerTone = (d) => (d.markerColor === 'auto' ? `metal tone matched to the hands (${OPTIONS.handColor[d.handColor]})` : `colour: ${MARKER_TONES[d.markerColor] ?? d.markerColor}`);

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

const colourNote = (g) => (['stone', 'marquetry', 'meteorite'].includes(g.d.dialFinish) ? ' Natural material: the client approves the actual piece.' : ` Colour reference ${g.d.dialColor} (screen value: agree a physical sample).`);

const skeletonWork = (g) => {
  const { d } = g;
  return `${entry(BRIDGE_STYLES, 'bridge style', d.bridgeStyle)} ${entry(BRIDGE_FINISHES, 'bridge finish', d.bridgeFinish)} ${entry(BRIDGE_COLORS, 'bridge colour', d.bridgeColor)} Mask jewel seats, pivot holes, threads and reference faces before plating.`;
};

// ---------- everything buyers ask for (begin): the watchmaker's wording for the newer choices ----------
const CLASPS = { pin: 'Pin buckle', folding: 'Folding clasp with safety', butterfly: 'Butterfly clasp, two hinges, hidden when closed', micro: 'Folding clasp with tool-free fine adjustment', dive: 'Folding clasp with safety and a fold-out wetsuit extension' };
// buckle and clasp (begin): shape, metal, finish, width and weight, in the watchmaker's words
const buckleWords = (d) => {
  const b = buckleOf(d), band = METAL_STRAP.includes(d.strap);
  const finish = d.buckleFinish === 'auto' ? 'finish matched to the case' : lower(OPTIONS.buckleFinish[d.buckleFinish]);
  return `${band ? '' : `${lower(OPTIONS.buckleShape[d.buckleShape])} frame, `}${b.name}${b.own ? '' : ' (matched to the case)'}, ${finish}, ${buckleWidthOf(d)} mm inside width to take the strap, about ${b.grams} g`;
};
// buckle and clasp (end)
/** How the strap or bracelet is built, for the bill of materials. */
const strapBuild = (d) => (d.strap === 'bracelet' ? `, ${d.braceletLinks === 'folded' ? 'folded links' : 'solid links and solid end links'}, links held by ${d.braceletFix}, ${d.braceletTaper === 'taper' ? `tapering to ${d.lugWidth - 4} mm at the clasp` : 'same width to the clasp'}`
  : LEATHER.includes(d.strap) ? `, ${lower(OPTIONS.leatherGrade[d.leatherGrade])}, ${lower(OPTIONS.strapLining[d.strapLining])}, ${lower(OPTIONS.strapMake[d.strapMake])}` : d.strap === 'canvas' && d.strapMake === 'hand' ? ', cut and sewn by hand' : '');
const place = (v) => (v === 'any' ? 'watchmaker to state the country' : PART_ORIGIN[v]);
/** Rows of the summary that state every newer choice, visible or not. A choice the client's drawing does not show yet says so. */
function everythingRows(g, row) {
  const { d, x, c } = g, rows = [], later = new Set(notShown(d).map((n) => n.field));
  const tag = (field, text) => (later.has(field) ? `${text} (${NOT_SHOWN.toLowerCase()})` : text);
  const scaled = ['dive', 'gmt', 'tachymeter'].includes(d.bezel);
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
  if (scaled && d.bezelColor !== 'metal') rows.push(row('Bezel insert', OPTIONS.bezelInsert[d.bezelInsert], 'client'));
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
  if (!['bracelet', 'milanese'].includes(d.strap)) rows.push(row('Strap details', `${d.strap === 'nato' ? '' : `${lower(OPTIONS.strapKeepers[d.strapKeepers])}; `}${lower(OPTIONS.strapHoles[d.strapHoles])}; ${lower(OPTIONS.strapTail[d.strapTail])} loose end, ${lower(OPTIONS.strapTip[d.strapTip])} tip`, d.strapKeepers === 'both' && d.strapHoles === 'six' && d.strapTail === 'regular' && d.strapTip === 'pointed' ? 'proposed' : 'client')); // strap details
  if (d.strap === 'bracelet') rows.push(row('Bracelet build', tag('braceletFix', `${OPTIONS.braceletLinks[d.braceletLinks]}; ${lower(OPTIONS.braceletFix[d.braceletFix])}; ${lower(OPTIONS.braceletTaper[d.braceletTaper])}`), 'client'));
  if (LEATHER.includes(d.strap)) rows.push(row('Leather', tag(later.has('strapLining') ? 'strapLining' : 'strapMake', `${OPTIONS.leatherGrade[d.leatherGrade]}; ${lower(OPTIONS.strapLining[d.strapLining])}; ${lower(OPTIONS.strapMake[d.strapMake])}`), 'client'));
  rows.push(row('Strap bars', tag('strapBars', OPTIONS.strapBars[d.strapBars]), 'client'));
  for (const n of buyerNotes(d).filter((b) => ['price', 'changes', 'papers', 'parts', 'resale', 'magnetism', 'exotic', 'allergy'].includes(b.key))) rows.push(row(`For the client: ${n.title.toLowerCase()}`, n.text, 'proposed'));
  return rows;
}
/** Every newer choice of a design as rows for a spec: [{ label, value, source }]. */
export const choiceRows = (design) => everythingRows(geometry(design), (label, value, source) => ({ label, value, source }));
// ---------- everything buyers ask for (end) ----------

const strapWork = (d) => `${entry(STRAP_PROCESS, 'strap', d.strap)}${LEATHER.includes(d.strap) ? ` ${entry(STITCHING, 'stitching', d.stitching)}` : ''}${METAL_STRAP.includes(d.strap) ? '' : ` Colour reference ${d.strapColor} (agree a swatch).`}${d.lugStyle === 'integrated' ? ' Shape the strap ends or end links to the integrated case ends.' : ''}`;

function finishingList(g) {
  const { d, x } = g;
  const material = x.material.name;
  const coat = d.coating === 'dlc-black' ? ' Then black DLC coating after all surface finishing; threads and sealing seats masked or allowed for.'
    : d.coating === 'pvd-gold' ? ' Then gold-tone PVD after all surface finishing; threads and sealing seats masked or allowed for.'
    : d.coating === 'pvd-rose' ? ' Then rose-gold-tone PVD after all surface finishing; threads and sealing seats masked or allowed for. Agree the rose tone on a sample.'
      : d.coating === 'none' ? '' : ` Then coating: ${OPTIONS.coating[d.coating]} (confirm process).`;
  const special = d.caseMaterial === 'ceramic' ? ' Ceramic: form and sinter oversize, then diamond grind; allow for sintering shrinkage.'
    : d.caseMaterial === 'forged-carbon' ? ' Forged carbon: compression mould, CNC, seal the surface; use metal inserts for every thread and seat.'
      : d.caseMaterial === 'bronze' ? ' Leave bronze unsealed so it patinates, unless the client asks otherwise.' : '';
  const finish = entry(CASE_FINISH, 'case finish', d.caseFinish);
  const scale = BEZELS[d.bezel].rotating ? (d.bezelColor === 'metal' ? ' Scale engraved into the metal and filled.' : ` ${OPTIONS.bezelColor[d.bezelColor]} ${lower(OPTIONS.bezelInsert[d.bezelInsert])} insert with ${d.bezelInsert === 'aluminium' ? 'anodised and printed' : d.bezelInsert === 'sapphire' ? 'scale printed beneath the sapphire' : 'engraved, filled'} scale (proposed).`)
    : d.bezel === 'tachymeter' ? ` Tachymeter scale engraved or printed on ${d.bezelColor === 'metal' ? 'the metal' : `a ${d.bezelColor} ${lower(OPTIONS.bezelInsert[d.bezelInsert])} insert`}.` : '';
  const bezelWork = d.bezel === 'gemset' && !x.gemCount ? 'Gem-set bezel with no stone chosen: do not cut seats until the stones are agreed.' : entry(BEZEL_WORK, 'bezel', d.bezel);
  const dial = dialParts(g);
  const list = [
    { part: 'Case middle and lugs', material, process: `${finish} ${entry(CASE_STYLE_LUGS, 'lug style', d.lugStyle)}${special}${decorate(g, 'case')}${coat}` },
    { part: 'Bezel', material, process: `${bezelWork}${scale}${decorate(g, 'bezel')}${coat}` },
    { part: 'Caseback', material: g.backMetal, process: `${d.caseFinish === 'beadblast' ? 'Matte blasted' : 'Brushed with a polished chamfer (proposed)'}; engraving after finishing and before coating.${g.backMetal === material ? coat : ''}` },
    { part: 'Crown', material, process: `${entry(CROWNS, 'crown style', d.crownStyle)}, finish matched to the case.${coat}` },
  ];
  if (g.skeleton) {
    list.push({ part: 'Movement plate and bridges (openworked)', material: 'Calibre plate and bridges', process: `${skeletonWork(g)}${decorate(g, 'movement')}` });
    if (g.chapterW) list.push({ part: 'Chapter ring', material: 'Brass', process: `${entry(CHAPTER_RINGS, 'chapter ring', d.chapterRing)} Turn from brass, ${lower(OPTIONS.chapterColor[d.chapterColor])} finish, print or engrave the minute track.` });
  } else {
    list.push({ part: 'Dial', material: dial.material, process: `${dial.process}${colourNote(g)}` });
    if (engraved(g).includes('movement')) list.push({ part: 'Movement bridges', material: 'Calibre bridges', process: `${decorate(g, 'movement').trim()} Replate where the cut exposes base metal.` });
  }
  list.push(
    { part: 'Hands', material: d.handColor === 'blued' ? 'Steel' : 'Brass or steel', process: `${entry(HAND_STYLES, 'hand style', d.handStyle)} ${entry(HAND_PROCESS, 'hand colour', d.handColor)}` },
    { part: 'Crystal', material: OPTIONS.crystal[d.crystal], process: `${OPTIONS.crystalShape[d.crystalShape]}, ground and polished. ${OPTIONS.arCoating[d.arCoating]}.${d.crystal === 'sapphire' ? '' : ' Anti-reflective coating on this material must be confirmed with the supplier.'}` },
    { part: 'Strap', material: OPTIONS.strap[d.strap], process: strapWork(d) },
  );
  if (markerList(g).length) {
    const m = entry(MARKERS, 'markers', d.markers, (process) => ({ material: 'To be agreed', process }));
    list.push({ part: 'Markers', material: m.material, process: `${m.process} ${OPTIONS.markers[d.markers]}; ${markerTone(d)}.` });
  }
  if (g.stoneIndices || g.pave || x.gemCount) list.push({ part: 'Stone setting', material: GEMS[d.gem].name, process: entry(GEM_SETTINGS, 'stone setting', d.gemSetting) });
  if (d.customWork) list.unshift({ part: 'Bespoke work (client request)', material: 'To be agreed', process: `"${d.customWork}" Watchmaker to confirm method and price.` });
  if (d.lume !== 'none') list.push({ part: 'Luminous material', material: OPTIONS.lume[d.lume], process: `Apply to ${markerList(g).length ? 'markers and hands' : 'hands'} in even layers; cure; same batch for all so the glow matches.` });
  return list;
}

// ---------------------------------------------------------------- bill of materials
function bom(g) {
  const { d, x, c } = g;
  const rows = [];
  const add = (group, part, qty, material, spec, source) => rows.push({ no: rows.length + 1, group, part, qty, material, spec, source });
  const caseMat = x.material.name;
  const sizes = handSizes(c);
  const fit = (s) => (s ? `fitting hole ${s} mm (catalogue)` : `fitting hole ${FROM_DRAWING}`);

  add('Movement', `${c.name} movement`, 1, c.type, `${c.movementD} mm, casing ${c.casingD} mm, height ${c.height} mm${c.jewels ? `, ${c.jewels} jewels` : ''}${c.vph ? `, ${c.vph} vph` : ''}${c.reserve ? `, ${c.reserve} h reserve` : ''}. ${c.note}.`, 'catalogue');
  if (isElectric(c)) add('Movement', c.type === 'solar' ? 'Rechargeable cell' : 'Battery', 1, 'Cell', `Cell reference ${FROM_DRAWING}.`, 'drawing');
  if (g.skeleton) add('Movement', 'Openworking, finishing and plating of the plate and bridges', 1, 'Specialist work', `${skeletonWork(g)} Cut lines ${FROM_DRAWING}.`, 'proposed');
  else if (engraved(g).includes('movement')) add('Movement', 'Engraving of the movement bridges', 1, 'Specialist work', `Motif: ${motif(g)}.`, 'client');
  add('Movement', 'Movement holder / spacer ring', 1, 'POM or brass', g.ringWidth >= 0.3
    ? `Inner diameter ${c.casingD} mm, outer ${g.bore} mm, radial width ${g.ringWidth} mm; height to suit the drawing.`
    : g.ringWidth >= 0 ? `Only ${g.ringWidth} mm radial space: machine the movement seat into the case instead of a separate ring.`
      : `The movement does not fit this bore: the design must change before any part is ordered.`, 'proposed');
  add('Movement', 'Casing clamps and screws', 'per drawing', 'Steel', `Type and quantity ${FROM_DRAWING}.`, 'drawing');
  add('Movement', 'Stem', 1, 'Steel', `Supplied for ${c.name}; thread and height ${FROM_DRAWING}. Cut after trial fit.`, 'drawing');

  add('Case', 'Case middle with lugs', 1, caseMat, `${OPTIONS.caseShape[d.caseShape]}, ${g.D} x ${g.L} mm, lug to lug ${x.lugToLug} mm, wall ${x.wall} mm, ${lower(OPTIONS.lugLength[d.lugLength])}, ${lower(OPTIONS.lugStyle[d.lugStyle])}, ${d.lugWidth} mm between lugs, ${lower(OPTIONS.crownPosition[d.crownPosition])}.`, 'engine');
  if (d.lugStyle === 'wire') add('Case', 'Wire lugs', 4, caseMat, 'Wire diameter 1.8 mm (proposed), soldered or laser-welded to the case middle.', 'proposed');
  add('Case', 'Bezel', 1, caseMat, `${BEZELS[d.bezel].name}, width ${g.bw} mm, height ${BEZELS[d.bezel].height} mm.`, 'catalogue');
  if (BEZELS[d.bezel].rotating) {
    add('Case', 'Bezel insert', d.bezelColor === 'metal' ? 0 : 1, d.bezelColor === 'metal' ? 'None (engraved metal)' : OPTIONS.bezelInsert[d.bezelInsert], d.bezelColor === 'metal' ? 'Scale engraved directly into the bezel.' : `${OPTIONS.bezelColor[d.bezelColor]}, ${d.bezel === 'gmt' ? '24-hour' : '60-minute'} scale.`, 'proposed');
    add('Case', d.bezel === 'dive' ? 'Unidirectional click spring' : 'Bezel click spring', 1, 'Steel', d.bezel === 'dive' ? `Ratchet permits anticlockwise rotation only; click count ${d.bezelClicks} per turn. No back-play; the zero mark lines up with 12.` : 'Detent spring; 24 or 48 clicks per turn (confirm).', 'proposed');
    add('Case', 'Bezel retaining gasket or ring', 1, 'Nylon or FKM', 'Profile to suit bezel and case groove.', 'proposed');
  }
  add('Glazing', 'Crystal', 1, OPTIONS.crystal[d.crystal], `${OPTIONS.crystalShape[d.crystalShape]}, ${g.shaped ? `${g.crystalW} x ${g.crystalH} mm outline` : `diameter ${g.crystalW} mm`} (proposed), thickness ${x.crystalT} mm (engine), ${lower(OPTIONS.arCoating[d.arCoating])}.`, 'proposed');
  add('Seals', 'Crystal gasket', 1, 'Hytrel or nylon I-profile', `${g.shaped ? 'Cut to the crystal outline' : `For ${g.crystalW} mm crystal`}; section per gasket supplier for ${d.waterResistance} m.`, 'proposed');
  add('Seals', 'Caseback gasket', 1, d.waterResistance >= 100 ? 'FKM 70 to 80 Shore A' : 'NBR or FKM', `${g.threadedBack ? 'O-ring' : 'Flat moulded seal following the case outline'}; cross-section 0.6 to 1.0 mm, groove designed for about 25 % compression.`, 'proposed');

  add('Crown', 'Crown', 1, x.material.name, `${OPTIONS.crown[d.crown]}, ${lower(OPTIONS.crownStyle[d.crownStyle])}, at ${g.crownHour} o'clock, head ${g.crownD} x ${g.crownT} mm (proposed). Thread to stem ${FROM_DRAWING}.`, 'proposed');
  if (d.crownStyle === 'cabochon') add('Crown', 'Crown cabochon stone', 1, d.gem === 'none' ? 'Stone to be agreed' : GEMS[d.gem].name, 'Domed cabochon; diameter to suit the crown head (set by the maker).', 'proposed');
  add('Crown', 'Crown tube', 1, 'Steel or case metal', `${g.screwDown ? 'Externally threaded for the screw-down crown' : 'Plain tube for push-pull crown'}; pressed or threaded and bonded into the case on the stem axis, height ${FROM_DRAWING}.`, 'proposed');
  add('Seals', 'Crown and tube gaskets', g.screwDown ? 3 : 2, 'FKM', g.screwDown ? 'Two inside the crown, one seating face gasket.' : 'Sealing the crown on the tube.', 'proposed');
  if (g.chrono) {
    add('Crown', 'Chronograph pushers with tubes', 2, caseMat, `At about ${g.crownHour - 1} and ${g.crownHour + 1} o'clock; exact axes follow the calibre drawing.`, 'drawing');
    add('Seals', 'Pusher gaskets', 4, 'FKM', 'Two per pusher.', 'proposed');
  }

  add('Caseback', d.caseback === 'display' ? 'Caseback ring' : 'Solid caseback', 1, g.backMetal, `${g.threadedBack ? 'Screw-down threaded back with key notches (thread size to be set by the maker)' : 'Screwed plate following the case outline'}; layer height ${g.stack.back} mm (engine).`, 'proposed');
  if (d.caseback === 'display') add('Glazing', 'Caseback window', 1, 'Sapphire', `Diameter ${g.windowD} mm, thickness to suit ${d.waterResistance} m.`, 'proposed');
  if (d.caseback === 'display') add('Seals', 'Caseback window gasket or adhesive seal', 1, 'FKM or UV adhesive', 'Per window supplier.', 'proposed');
  if (!g.threadedBack) add('Caseback', 'Caseback screws', g.L > g.D ? 6 : 4, 'Steel', 'Thread and length set by the maker (M1.2 to M1.4 suggested).', 'proposed');

  if (d.customWork) add('Bespoke', 'Bespoke work (client request)', 1, 'To be agreed', d.customWork, 'client');

  const marks = markerList(g);
  const size = g.shaped ? `${g.dialW} x ${g.dialH} mm` : `diameter ${g.dialW} mm`;
  if (g.skeleton) {
    if (g.chapterW) {
      add('Dial', 'Chapter ring', 1, 'Brass', `${entry(CHAPTER_RINGS, 'chapter ring', d.chapterRing)} ${size} (proposed), visible width ${g.chapterW} mm, ${g.stack.dial} mm thick, ${lower(OPTIONS.chapterColor[d.chapterColor])}.`, 'proposed');
      add('Dial', 'Chapter ring screws or feet', 'per drawing', 'Steel or brass', `Fixing ${FROM_DRAWING}.`, 'drawing');
    }
  } else {
    const dial = dialParts(g);
    add('Dial', 'Dial', 1, dial.material, `${size} (proposed), ${g.stack.dial} mm thick, ${lower(OPTIONS.dialFinish[d.dialFinish])}${d.dialArt === 'classic' ? '' : `, ${lower(OPTIONS.dialArt[d.dialArt])}`}, ${lower(OPTIONS.dialLayout[d.dialLayout])}, colour ${d.dialColor}${g.hasDateWindow ? `, date window at ${g.datePos} o'clock` : ''}.`, 'proposed');
    add('Dial', 'Dial feet', 'per drawing', 'Copper or brass', `Number, position and diameter ${FROM_DRAWING}.`, 'drawing');
  }
  if (marks.length) add('Dial', `Hour markers (${lower(OPTIONS.markers[d.markers])})`, marks.length, entry(MARKERS, 'markers', d.markers, () => ({ material: 'To be agreed' })).material, `At hours ${marks.join(', ')}${NUMERALS[d.markers] ? ` (${marks.map((h) => NUMERALS[d.markers][h]).join(', ')})` : ''}; ${markerTone(d)}.`, 'engine');
  if (d.lume !== 'none') add('Dial', 'Luminous material', 1, OPTIONS.lume[d.lume], marks.length ? 'For markers and hands.' : 'For the hands.', 'client');

  const style = `${OPTIONS.handStyle[d.handStyle]}, ${lower(OPTIONS.handColor[d.handColor])}`;
  add('Hands', 'Hour hand', 1, 'Steel or brass', `${style}; length ${g.hourLen} mm (proposed); ${fit(sizes[0])}.`, 'proposed');
  add('Hands', 'Minute hand', 1, 'Steel or brass', `${style}; length ${g.minuteLen} mm (proposed); ${fit(sizes[1])}.`, 'proposed');
  // small dials: one row for each, with what it shows, where its pivot is, its size, colour, finish and hand, and what drives it
  for (const r of subdialRows(d, x)) add('Dial', r.label, 1, 'Dial plate, sunk or printed as stated', `Shows ${r.function}. Position: ${r.position}. Diameter ${r.diameter} mm. Colour and finish: ${r.finish}. Hand: ${r.hand}. Driven by ${r.driven}.`, x.subdials.custom ? 'proposed' : 'engine');
  for (const note of subdialNotes(d, x)) add('Movement', /^Custom/.test(note) ? 'Module under the dial (custom)' : /^Left off/.test(note) ? 'Hands left off' : 'Figures to confirm with the supplier', 1, '-', note, /^To confirm/.test(note) ? 'catalogue' : 'proposed');
  if (x.subdials.list.length) {
    const centre = x.subdials.centre === 'chrono' || g.chrono, hands = x.subdials.list.filter((p) => p.shows !== 'moon' && p.shows !== 'decor');
    if (centre) add('Hands', 'Chronograph centre seconds hand', 1, 'Steel or brass', `Length ${g.secondLen} mm (proposed), counterweighted; ${fit(sizes[2])}.`, 'proposed');
    if (hands.length) add('Hands', hands.length > 1 ? 'Small dial hands' : hands[0].shows === 'seconds' ? 'Small seconds hand' : 'Small dial hand', hands.length, 'Steel or brass', `Set ${hands.map((p) => (p.at ? `at ${p.at} o'clock (${Math.round(p.r * 8.2) / 10} mm long)` : `at the free position (${Math.round(p.r * 8.2) / 10} mm long)`)).join(', ')}; fitting holes ${FROM_DRAWING}.`, 'drawing');
  } else {
    add('Hands', 'Seconds hand', 1, 'Steel or brass', `Length ${g.secondLen} mm (proposed), counterweighted; ${fit(sizes[2])}.`, 'proposed');
  }
  if (g.gmt) add('Hands', 'GMT (24-hour) hand', 1, 'Steel or brass', `Contrasting tip; length ${g.minuteLen} mm (proposed); fitting hole ${FROM_DRAWING}.`, 'proposed');

  const metalStrap = METAL_STRAP.includes(d.strap);
  add('Strap', OPTIONS.strap[d.strap], 1, metalStrap ? caseMat : OPTIONS.strap[d.strap], `${d.lugWidth} mm at lugs for a ${d.wrist} cm wrist${metalStrap ? '' : `, colour ${d.strapColor}`}${LEATHER.includes(d.strap) ? `, ${lower(OPTIONS.stitching[d.stitching])}` : ''}${strapBuild(d)}.`, 'client');
  add('Strap', 'Spring bars', d.strap === 'bracelet' ? 3 : 2, 'Steel', `${d.lugWidth} mm, diameter ${d.waterResistance >= 200 ? '1.8 mm, fat bar' : '1.5 mm'} (proposed)${d.strapBars === 'quick' ? '; quick-release bars with a lever on the underside' : d.strapBars === 'drilled' ? '; lugs drilled through, bars pushed out from outside' : ''}${d.strap === 'bracelet' ? '; third bar for the clasp' : ''}${d.lugStyle === 'integrated' ? '; position follows the integrated end design' : ''}.`, 'proposed');
  add('Strap', claspOf(d) === 'pin' ? 'Buckle' : 'Clasp', 1, buckleOf(d).name, `${CLASPS[claspOf(d)] ?? OPTIONS.clasp[claspOf(d)]}, ${buckleWords(d)}, machined.`, d.clasp === 'auto' && d.buckleMetal === 'match' ? 'proposed' : 'client');

  const spares = 'calibrated and colour matched; order about 5 % spares (proposed)';
  if (x.gemCount) {
    const baguette = d.gemSetting === 'baguette';
    add('Stones', GEMS[d.gem].name, baguette ? 'per setting layout' : x.gemCount, GEMS[d.gem].name, `${baguette ? `Tapered baguettes, about ${d.gemSize} mm wide, ${spares}; the engine's round-stone estimate is ${x.gemCount}.` : `Round, ${d.gemSize} mm, ${spares}.`} Stones on the ${g.shaped ? 'bezel following the case outline' : `${r2(g.D - g.bw)} mm setting circle`}.`, 'engine');
  }
  if (g.stoneIndices) {
    const hours = stoneHours(g);
    add('Stones', `${GEMS[d.gem].name} hour markers`, hours.length, GEMS[d.gem].name, `Round, ${d.gemSize} mm, in collets at hours ${hours.join(', ')}; ${spares}.`, 'engine');
  }
  if (g.pave) add('Stones', `${GEMS[d.gem].name} dial pav\u00e9`, x.dialStones, GEMS[d.gem].name, `Round, up to ${d.gemSize} mm, ${spares}. Count is an area estimate: holes, markers and subdials lower it.`, 'engine');
  return rows;
}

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
  add('Make the case', `Machine the ${lower(x.material.name)} case, bezel and caseback: bore ${g.bore} mm, crystal seat, ${g.threadedBack ? 'caseback thread' : 'caseback screw holes and seal groove'}, crown tube hole on the stem axis at ${g.crownHour} o'clock${g.at12 ? ' (between the upper lugs)' : ''}${g.chrono ? ', two pusher holes' : ''}, spring bar holes at ${d.lugWidth} mm. ${entry(CASE_STYLE_LUGS, 'lug style', d.lugStyle)}`);
  add('Finish and coat the case parts', `${entry(CASE_FINISH, 'case finish', d.caseFinish)}${decorate(g, 'case')}${decorate(g, 'bezel')}${d.coating === 'none' ? '' : ` Coat (${OPTIONS.coating[d.coating]}) now, before any gasket or stone goes in.`}`);
  if (d.engraving) add('Engrave the caseback', `Engrave the client's text exactly as written in the summary, spelling checked against the approved drawing${d.coating === 'none' ? '' : ', before the coating cycle (or confirm post-coating laser marking)'}.`);
  if (x.gemCount) add('Set the stones', d.gemSetting === 'baguette'
    ? `Cut the channel, fit the ${lower(GEMS[d.gem].name)} baguettes in sequence with no gaps, close the channel, check every stone under 10x for movement, then final polish.`
    : `Drill and cut ${x.gemCount} seats evenly spaced (pitch ${r2(d.gemSize + 0.1)} mm), set the ${lower(GEMS[d.gem].name)} stones level, check every stone under 10x for movement, then final polish.`);
  if (d.crownStyle === 'cabochon') add('Set the crown cabochon', 'Set the cabochon in its collet in the crown head; check it is tight and centred. Do not heat the crown gaskets.');
  if (BEZELS[d.bezel].rotating) add('Fit the rotating bezel', `${d.bezelColor === 'metal' ? '' : 'Bond the insert with its zero marker exact at 12. '}Fit click spring and retaining gasket, press the bezel on, confirm ${d.bezel === 'dive' ? 'it turns anticlockwise only' : 'it clicks and holds position'}.`);
  else add('Fit the fixed bezel', `Press or screw the ${lower(BEZELS[d.bezel].name)} bezel onto the case${d.bezel === 'tachymeter' ? ' with the scale origin exact at 12' : ''}.`);
  add('Fit the crystal', `Seat the gasket, press the ${lower(OPTIONS.crystalShape[d.crystalShape])} ${lower(OPTIONS.crystal[d.crystal])} crystal squarely with the correct die. Inspect for chips and gasket pinch.`);
  if (d.caseback === 'display') add('Glaze the caseback', `Fit the ${g.windowD} mm window with its seal and cure fully.`);
  add('Fit the crown tube' + (g.chrono ? ' and pusher tubes' : ''), `Install at ${g.crownHour} o'clock on the drawing's stem height with the specified sealing compound; cure fully.${g.chrono ? ' Install both pushers with their gaskets; check free return.' : ''}`);
  const turned = g.turn ? ` The movement sits turned ${Math.abs(g.turn) * 30} degrees ${g.turn > 0 ? 'clockwise' : 'anticlockwise'} so the stem reaches ${g.crownHour} o'clock: set out every dial position to match.` : '';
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
  if (!g.skeleton && g.dialW < g.openW + 0.4) add('warning', `The dial blank (${g.dialW} mm) has no overlap beyond the ${g.openW} mm opening: add a rehaut ring to hide the edge, which will narrow the visible dial.`);
  if (g.shaped) add('warning', `Shaped case: crystal, gasket and ${g.skeleton ? 'chapter ring' : 'dial'} are custom cut; a seal cannot be taken from stock.`);
  if (c.datePos && g.hasDateWindow && g.dialW / c.movementD > 1.35) add('note', 'Date disc radius is fixed by the movement, so the window cannot simply be moved outwards.');
  if (g.windowD && g.windowD > g.D - 2 * x.wall - 1) add('warning', 'Display window leaves very little caseback rim for the seal.');
  const risk = g.skeleton ? null : dialParts(g).risk;
  if (risk) add(['meteorite', 'stone', 'marquetry', 'enamel'].includes(d.dialFinish) ? 'warning' : 'note', risk);
  if (g.skeleton) add('warning', 'Openworking weakens the plate and bridges and normally ends the movement maker\'s warranty: order a spare movement or spare bridges (proposed).');
  if (g.skeleton && !g.chapterW && (markerList(g).length || g.stoneIndices)) add('warning', 'There is no chapter ring to carry the hour markers: mount them on a rehaut ring or omit them.');
  if (g.turn && g.hasDateWindow) add('warning', g.d.crownPosition === '9' ? `The movement is turned half a circle for a crown at 9: the date stays at ${g.datePos} only with a date disc printed for a left-hand crown.` : `The movement is turned for a crown at ${g.crownHour}: the date window moves to ${g.datePos} and the numerals on the standard disc will sit tilted unless a matching disc is sourced.`);
  if (g.at12 && g.lugLen - g.crownT < 2) add('warning', `The crown head (${g.crownT} mm) reaches to within ${r2(Math.max(0, g.lugLen - g.crownT))} mm of the lug tips at 12: check that the spring bar and strap end clear it.`);
  if (g.pave || g.stoneIndices) add('warning', `Stones of ${d.gemSize} mm on the ${g.skeleton ? 'chapter ring' : 'dial'} add height that the ${g.stack.dial} mm dial layer does not include: check hand and crystal clearance.`);
  if (g.stoneIndices && stoneHours(g).length < x.dialStones) add('note', `Only ${stoneHours(g).length} hour positions are free for stones, fewer than the ${x.dialStones} allowed for in the engine's estimate.`);
  if (d.lugStyle === 'wire') add('note', 'Soldering heat can soften the case metal and mar finished faces: join before final finishing and coating.');
  if (d.caseMaterial === 'ceramic' || d.caseMaterial === 'forged-carbon') add('warning', `Threads and pressed tubes need metal inserts in this material${d.lugStyle === 'wire' ? '; wire lugs cannot be soldered to it' : ''}.`);
  if (['titanium-2', 'titanium-5'].includes(d.caseMaterial)) add('note', 'Titanium threads can gall: use a suitable grease on back and crown.');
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
  if (g.turn) list.push(`Movement turned for a crown at ${g.crownHour}: confirm casing clamps, dial feet and rotor or balance position allow it${g.hasDateWindow ? ', and whether a matching date disc exists' : ''}.`);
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
    ? `${lower(OPTIONS.bridgeStyle[d.bridgeStyle])}, ${lower(OPTIONS.bridgeColor[d.bridgeColor])} bridges, ${lower(OPTIONS.bridgeFinish[d.bridgeFinish])}, ${lower(OPTIONS.chapterRing[d.chapterRing])}${g.chapterW ? ` (${lower(OPTIONS.chapterColor[d.chapterColor])})` : ''}`
    : `${OPTIONS.dialFinish[d.dialFinish]} ${d.dialColor}${d.dialArt === 'classic' ? '' : `, ${lower(OPTIONS.dialArt[d.dialArt])}`}${d.dialLayout === 'standard' ? '' : `, ${lower(OPTIONS.dialLayout[d.dialLayout])}`}`;
  return {
    title: name,
    design: d,
    buildable: !risks.some((r) => r.level === 'blocker'),
    summary: {
      title: name,
      description: `${OPTIONS.caseShape[d.caseShape]} ${x.material.name} case, ${g.D} mm, ${x.thickness} mm thick, ${c.name} (${c.type}), ${g.skeleton ? 'openworked movement' : `${lower(OPTIONS.dialFinish[d.dialFinish])} dial`}, ${lower(OPTIONS.strap[d.strap])}.`,
      notes: clean(notes).slice(0, 2000),
      rows: [
        ...(d.customWork ? [row('Bespoke work (client\'s own words)', clean(d.customWork), 'client')] : []),
        row('Purpose', OPTIONS.purpose[d.purpose], 'client'),
        row('Case', `${OPTIONS.caseShape[d.caseShape]}, ${x.material.name}, ${lower(OPTIONS.caseFinish[d.caseFinish])}, ${lower(OPTIONS.coating[d.coating])}, ${lower(OPTIONS.lugStyle[d.lugStyle])}`, 'client'),
        row('Crown', `${OPTIONS.crown[d.crown]}, ${lower(OPTIONS.crownStyle[d.crownStyle])}, at ${g.crownHour} o'clock`, 'client'),
        row('Size', `${g.D} x ${g.L} x ${x.thickness} mm, lug to lug ${x.lugToLug} mm`, 'engine'),
        row('Movement', `${c.name}, ${lower(movementWords(d).plain)}${g.skeleton ? ', openworked' : ''}`, 'catalogue'),
        row('Water resistance', WR[d.waterResistance].label, 'client'),
        row('Crystal and back', `${OPTIONS.crystalShape[d.crystalShape]} ${lower(OPTIONS.crystal[d.crystal])}, ${lower(OPTIONS.caseback[d.caseback])}`, 'client'),
        row('Dial', `${dialText}, ${g.stoneIndices ? 'stones at the hours' : lower(OPTIONS.markers[d.markers])}${g.hasDateWindow ? ', date' : ''}`, 'client'),
        row('Hands', `${OPTIONS.handStyle[d.handStyle]}, ${lower(OPTIONS.handColor[d.handColor])}`, 'client'),
        row('Strap', `${OPTIONS.strap[d.strap]}, ${d.lugWidth} mm, wrist ${d.wrist} cm${LEATHER.includes(d.strap) ? `, ${lower(OPTIONS.stitching[d.stitching])}` : ''}`, 'client'),
        ...(x.gemCount || g.stoneIndices || g.pave ? [row('Stones', `${GEMS[d.gem].name}, ${lower(OPTIONS.gemSetting[d.gemSetting])}`, 'client')] : []),
        ...(engraved(g).length ? [row('Decorative engraving', `${OPTIONS.engravingMotif[d.engravingMotif]}, ${lower(OPTIONS.engravingOn[d.engravingOn])}`, 'client')] : []),
        row('Estimated weight', `${x.weight} g. ${weightWords(d)}`, 'engine'),
        ...everythingRows(g, row),
        row('Quality level', OPTIONS.quality[d.quality], 'client'),
        ...personalRows(d, x).map(([label, value]) => row(label, clean(value), 'client')), // the client's own words and marks, exactly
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
  if (g.chrono) for (const off of [-30, 30]) { const deg = crownDeg + off; k.push(`<rect x="${num(caseEdge(g, deg))}" y="-1.6" width="2.6" height="3.2" transform="rotate(${deg - 90})" fill="none" stroke="#000" stroke-width="0.18"/>`); }
  const [lx, ly] = g.at12 ? [d.lugWidth / 2 + 5, -L / 2 - 1.5] : [hx + g.crownT + 0.6, polar(cr + g.crownT, crownDeg)[1] + g.crownD / 2 + 2];
  k.text(lx, ly, `crown ${g.crownD} (P) at ${g.crownHour}`, { anchor: 'middle', size: 1.1 });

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
  const k = sheet(`SIDE SECTION through ${g.crownHour} o'clock (schematic internals)`, [-hx - 10, -15, D + 39, T + 32]);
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
