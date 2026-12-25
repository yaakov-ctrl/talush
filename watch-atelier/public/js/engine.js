// Deterministic manufacturability engine. Shared by browser and server.
// Geometry limits are hard errors; engineering rules of thumb are warnings.
import {
  CALIBERS, CASE_MATERIALS, WR, BEZELS, GEMS, OPTIONS, LUG_WIDTHS, GEM_SIZES,
  RANGES, DEFAULT_DESIGN, SHAPES, DIAL_ART,
} from './catalog.js';
import { normalizePersonal, derivePersonal, validatePersonal, useEngine } from './personal.js';
import { claspOf, dateHour, isElectric, METAL_BANDS, LEATHERS } from './catalog.js';
import { normalizeKnock, deriveKnock, knockIssues } from './consequences.js'; // knock-on effects: where one part meets another
import { buckleOf, buckleWidthOf } from './catalog.js';
import { normalizeDetails, deriveDetails, validateDetails } from './details.js'; // free design: any colour, placed details, editable texts
import { normalizeSubdials, subdialsOf, validateSubdials, readSubdials, serve, MODULE_MM } from './subdials.js'; // small dials: the dials inside the dial

const round1 = (n) => Math.round(n * 10) / 10;
const oneOf = (value, map, fallback) => (Object.hasOwn(map, value) ? value : fallback);
const inList = (value, list, fallback) => (list.includes(value) ? value : fallback);
const clampStep = (value, [min, max, step], fallback) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n / step) * step));
};

/** Names that may not be engraved on a watch. */
export const OTHER_HOUSES = /\b(rolex|patek ?philippe|audemars ?piguet|vacheron ?constantin|richard ?mille|jaeger[- ]?lecoultre|breitling|hublot)\b/i;

const PRIMITIVES = ['string', 'number', 'boolean'];

/** Coerce untrusted input into a complete design that only references catalog values. */
export function normalize(input = {}) {
  const source = input && typeof input === 'object' ? input : {};
  const def = DEFAULT_DESIGN;
  const out = {};
  // Objects and arrays are never a value: converting one to text or a number can throw.
  for (const key of Object.keys(def)) out[key] = Object.hasOwn(source, key) && PRIMITIVES.includes(typeof source[key]) ? source[key] : def[key];
  for (const [key, map] of Object.entries(OPTIONS)) out[key] = oneOf(out[key], map, def[key]);
  out.caliber = oneOf(out.caliber, CALIBERS, def.caliber);
  out.caseMaterial = oneOf(out.caseMaterial, CASE_MATERIALS, def.caseMaterial);
  out.bezel = oneOf(out.bezel, BEZELS, def.bezel);
  out.gem = oneOf(out.gem, GEMS, def.gem);
  out.waterResistance = Number(inList(String(out.waterResistance), Object.keys(WR), String(def.waterResistance)));
  out.lugWidth = inList(Number(out.lugWidth), LUG_WIDTHS, def.lugWidth);
  out.gemSize = inList(Number(out.gemSize), GEM_SIZES, def.gemSize);
  out.caseDiameter = clampStep(out.caseDiameter, RANGES.caseDiameter, def.caseDiameter);
  out.wrist = clampStep(out.wrist, RANGES.wrist, def.wrist);
  for (const key of ['dialColor', 'strapColor']) {
    if (!/^#[0-9a-f]{6}$/i.test(out[key])) out[key] = def[key];
  }
  out.crownPosition = String(out.crownPosition);
  // Sub-choices that do not belong to the chosen dial are dropped quietly.
  if (!DIAL_ART[out.dialFinish]?.includes(out.dialArt)) out.dialArt = 'classic';
  if (out.dialFinish === 'skeleton') out.dialLayout = 'standard';
  out.dateWindow = Boolean(out.dateWindow);
  // everything buyers ask for: a target of 0 is no target; choices that belong to another metal or dial are dropped quietly
  out.thicknessTarget = Number(out.thicknessTarget) > 0 ? clampStep(out.thicknessTarget, RANGES.thicknessTarget, 0) : 0;
  if (!CASE_MATERIALS[out.caseMaterial].precious) out.hallmark = def.hallmark;
  if (out.dialFinish !== 'guilloche' && out.dialArt !== 'flinque') out.patternMake = def.patternMake;
  out.engraving = String(out.engraving);
  if (OTHER_HOUSES.test(out.engraving)) out.engraving = '';
  out.engraving = out.engraving.slice(0, 60); // TEXT_LIMITS.engraving: a long line is fitted (smaller, then onto the next line), never cut
  out.customWork = String(out.customWork);
  if (OTHER_HOUSES.test(out.customWork)) out.customWork = '';
  out.customWork = out.customWork.slice(0, 600);
  normalizePersonal(out, OTHER_HOUSES, source); // the client's own words and marks
  normalizeKnock(out); // knock-on effects: choices that only mean something beside another are dropped quietly
  normalizeDetails(out, OTHER_HOUSES, source); // free design: colours as exact codes, the details list, the edited texts
  normalizeSubdials(out, source); // small dials: the list in its own form
  return out;
}

const bezelWidth = (d) => (d.bezel === 'gemset' ? round1(Math.max(2.2, d.gemSize + 1.0)) : BEZELS[d.bezel].width);

const crystalThickness = (d) => {
  const base = WR[d.waterResistance].sapphire;
  if (d.crystal === 'mineral') return base + 0.5;
  if (d.crystal === 'acrylic') return Math.max(2.0, base + 1.0);
  return base;
};

/** Everything that follows from the choices: thickness, dial size, weight... */
export function derive(design) {
  const d = normalize(design);
  const c = CALIBERS[d.caliber];
  const mat = CASE_MATERIALS[d.caseMaterial];
  const wall = WR[d.waterResistance].wall;
  const bw = bezelWidth(d);
  const dialD = round1(d.caseDiameter - 2 * Math.max(bw, wall));
  // The case must hold the movement inside its wall AND leave a dial opening that covers it.
  const minCaseD = Math.ceil(Math.max(c.casingD + 2 * wall, c.movementD + 0.5 + 2 * Math.max(bw, wall)) * 2) / 2;

  const dialT = ({ enamel: 0.8, meteorite: 0.6, stone: 0.6, marquetry: 0.6 }[d.dialFinish] ?? 0.4) + (d.dialLayout === 'layered' ? 0.5 : 0);
  const crystalT = crystalThickness(d);
  const stack = [
    { key: 'back', label: 'Back', mm: (d.caseback === 'display' ? 1.8 : 1.2) + (d.waterResistance >= 200 ? 0.4 : 0) },
    { key: 'movement', label: 'Movement', mm: c.height },
    // small dials: a layout no stock movement gives needs gearing under the dial, and that has a height
    ...(d.subdials !== '' && serve(readSubdials(d.subdials), c, d).custom ? [{ key: 'module', label: 'Module under the dial', mm: MODULE_MM }] : []),
    { key: 'dial', label: 'Dial', mm: dialT },
    { key: 'hands', label: 'Hands', mm: round1(c.handStack + 0.2) },
    { key: 'bezel', label: 'Bezel', mm: BEZELS[d.bezel].height },
    { key: 'crystal', label: 'Crystal', mm: crystalT + ({ flat: 0, domed: 0.6, box: 1.2 })[d.crystalShape] },
  ].map((s) => ({ ...s, mm: round1(s.mm) }));
  const thickness = round1(stack.reduce((sum, s) => sum + s.mm, 0));

  const lugExtra = { short: 6, regular: 8, long: 10 }[d.lugLength];
  const shape = SHAPES[d.caseShape];
  const caseLength = round1(d.caseDiameter * shape.ratio);
  const lugToLug = round1(caseLength + (shape.shapedDial ? lugExtra - 2 : lugExtra));
  // Wrist top is flatter than a circle; ~0.31 of circumference is a sizing rule of thumb.
  const wristWidth = round1(d.wrist * 10 * 0.31);

  // Weight estimate: case ring + back + lugs, plus movement, crystal and strap.
  const ro = d.caseDiameter / 2;
  const ri = Math.max(ro - wall - 0.5, 1);
  const caseVol = (Math.PI * (ro ** 2 - ri ** 2) * thickness * 0.7 + Math.PI * ro ** 2 * 1.0) * 1.15 * shape.ratio / 1000;
  const movementG = isElectric(c) ? 3 : (Math.PI * (c.movementD / 2) ** 2 * c.height / 1000) * 7;
  const crystalG = Math.PI * (dialD / 2) ** 2 * crystalT * 3.98 / 1000;
  const strapG = d.strap === 'bracelet' || d.strap === 'milanese' ? 9.5 * mat.density : d.strap === 'rubber' ? 25 : d.strap === 'silicone' ? 20 : 14;
  const caseWeight = Math.round(caseVol * mat.density);
  const weight = Math.round(caseVol * mat.density + movementG + crystalG + strapG);

  // gemCount is the stones on the bezel; dialStones those on the dial.
  const gemCount = d.bezel === 'gemset' && d.gem !== 'none'
    ? Math.floor((Math.PI * (d.caseDiameter - bw) * (1 + shape.ratio) / 2) / (d.gemSize + 0.1))
    : 0;
  const dialStones = d.gem === 'none' ? 0 : d.gemSetting === 'indices' ? 12
    : d.gemSetting === 'pave' ? Math.floor((Math.PI * (dialD / 2) ** 2 * shape.ratio) / (d.gemSize + 0.1) ** 2) : 0;

  const derived = { caliber: c, material: mat, wall, bezelWidth: bw, dialD, minCaseD, crystalT, stack, thickness, shape, caseLength, lugToLug, wristWidth, weight, caseWeight, gemCount, dialStones };
  // buckle and clasp: what it is really made of, and the width it is made to (the strap's width where the two meet)
  derived.buckle = buckleOf(d); derived.buckleWidth = buckleWidthOf(d);
  Object.assign(derived, deriveKnock(d, derived)); // knock-on effects: the crown, the pushers and the room they take (crown, topExtra, overallLength)
  derived.subdials = subdialsOf(d, derived); // small dials: each one measured on this watch, and whether the movement drives the layout
  derived.personal = derivePersonal(d, derived); // where the client's words and marks really go, and what fits
  derived.details = deriveDetails(d, derived); // free design: every placed detail, measured on this watch
  return derived;
}

/** @returns {{level:'error'|'warn'|'info', id:string, message:string, fix?:object, fixLabel?:string}[]} */
export function validate(design) {
  const d = normalize(design);
  const x = derive(d);
  const c = x.caliber;
  const issues = [];
  const add = (level, id, message, fix, fixLabel) => issues.push({ level, id, message, fix, fixLabel });
  const error = (...a) => add('error', ...a);
  const warn = (...a) => add('warn', ...a);
  const info = (...a) => add('info', ...a);
  const has = (k) => c.complications.includes(k);

  // --- geometry ---
  if (d.caseDiameter < x.minCaseD) {
    if (x.minCaseD <= RANGES.caseDiameter[1]) {
      error('movement-fit', `${c.name} (${c.casingD} mm), with walls for ${d.waterResistance} m and a ${x.bezelWidth} mm bezel, needs a case at least ${x.minCaseD} mm wide.`, { caseDiameter: x.minCaseD }, `Widen to ${x.minCaseD} mm`);
    } else {
      error('movement-fit', `${c.name} is too large for this combination.`, { caliber: 'miyota-9015' }, 'Use Miyota 9015');
    }
  }
  if (c.datePos && d.dateWindow && x.dialD / c.movementD > 1.35) {
    warn('date-position', 'The movement is small for this dial, so the date window will sit close to the centre.', { dateWindow: false }, 'Remove date window');
  }

  // --- complications exist only if the caliber has them ---
  if (d.dateWindow && !c.datePos) {
    error('no-date', `${c.name} has no date, so there can be no date window.`, { dateWindow: false }, 'Remove window');
  }
  if (!d.dateWindow && c.datePos) {
    info('ghost-date', 'The movement carries a hidden date, so the crown keeps an empty position.');
  }
  if (d.bezel === 'gmt' && !has('gmt')) {
    warn('gmt-bezel', 'Without a GMT hand, a 24-hour bezel shows no second time zone.', { caliber: 'tmi-nh34a' }, 'GMT movement');
  }
  if (d.bezel === 'tachymeter' && !has('chrono')) {
    warn('tachy', 'A tachymeter only measures speed with a chronograph. Here it is decoration.', { caliber: 'seagull-st1901' }, 'Chronograph movement');
  }
  if (isElectric(c) && d.caseback === 'display') {
    warn('quartz-back', 'A display back on quartz reveals a small module and a battery.', { caseback: 'solid' }, 'Solid back');
  }

  // --- skeleton (openworked movement) ---
  // Before the water rules, so that a required display back and the 300 m limit cannot undo each other.
  if (d.dialFinish === 'skeleton') {
    // Only a quartz module has nothing to openwork. Any mechanical calibre can be cut by a skilled hand.
    if (isElectric(c)) {
      error('skeleton-caliber', `${c.name} is a quartz module: a coil, a circuit and a battery, with no gear train or bridges to open up. A skeleton needs a mechanical movement.`, { caliber: 'sellita-sw200-1', dateWindow: false }, CALIBERS['sellita-sw200-1'].name);
    } else if (!c.skeletonisable) {
      warn('skeleton-specialist', `${c.name} is not usually openworked: its plate and bridges must be redrawn and cut for this one watch, so a specialist skeletoniser has to confirm it. The ${CALIBERS[c.type === 'manual' ? 'peseux-7001' : 'sellita-sw200-1'].name} is the well-trodden base.`, { caliber: c.type === 'manual' ? 'peseux-7001' : 'sellita-sw200-1', dateWindow: false }, CALIBERS[c.type === 'manual' ? 'peseux-7001' : 'sellita-sw200-1'].name);
    }
    if (d.dateWindow) error('skeleton-date', 'With the dial cut away there is no surface for a date window to sit in; a date on a skeleton is shown on an openworked date ring instead, which is custom work.', { dateWindow: false }, 'Remove window');
    if (d.waterResistance > 200) warn('skeleton-depth', 'A skeleton is seen through a sapphire back; beyond 200 m that back needs a thicker sapphire and a specialist case maker to pressure-test it.', { waterResistance: 200 }, '200 m');
    if (d.caseback !== 'display') error('skeleton-back', 'A skeleton movement is finished to be seen from both sides: it takes a display back.', { caseback: 'display' }, 'Display back');
    if (d.chapterRing === 'none' && ['arabic', 'roman', 'hebrew'].includes(d.markers)) warn('skeleton-markers', 'Numerals need a chapter ring to sit on.', { chapterRing: 'full' }, 'Chapter ring');
    if (x.dialD / c.movementD > 1.35) warn('skeleton-small', `The ${c.movementD} mm movement leaves a wide frame inside a ${x.dialD} mm opening; a narrower case or a larger calibre fills it better.`);
    info('skeleton', 'Skeletonising is specialist handwork: the plate and bridges are cut, bevelled and finished by hand. Expect a longer lead time and a higher price; each maker quotes both.');
  }

  // --- crown, lugs ---
  if (d.crownPosition === '12') {
    if (!c.rotatable) {
      const keeps = has('chrono') || has('gmt');
      error('crown-12', 'A crown at 12 needs a hand-wound base that can be turned a quarter inside the case.', keeps ? { crownPosition: '3' } : { caliber: 'peseux-7001', dateWindow: false }, keeps ? 'Crown at 3' : CALIBERS['peseux-7001'].name);
    }
    info('crown-12-note', 'A crown at 12 sits between the upper lugs, so the strap and crown must be drawn together. The movement is turned, which moves its small seconds and balance.');
  }
  if (['onion', 'cabochon'].includes(d.crownStyle) && d.waterResistance > 100) {
    warn('crown-style-depth', 'An onion or cabochon crown beyond 100 m must be made as a screw-down crown with its own gaskets: possible, but a special part your watchmaker has to source or turn.', { crownStyle: 'knurled' }, 'Knurled crown');
  }
  if (d.lugStyle === 'wire' && (d.strap === 'bracelet' || d.strap === 'milanese')) {
    warn('lug-bracelet', 'Wire lugs are made for a leather or textile strap; a metal bracelet needs end links shaped by hand around the wire.', { lugStyle: 'classic' }, 'Classic lugs');
  }
  if (d.lugStyle === 'wire' && d.waterResistance > 100) warn('lug-wire', 'Soldered wire lugs are delicate for a diving watch.', { lugStyle: 'classic' }, 'Classic lugs');
  if (d.lugStyle === 'integrated' && !['bracelet', 'rubber'].includes(d.strap)) info('lug-integrated', 'Integrated lugs need a strap cut specially to the case.');

  // --- decorative crafts ---
  if (d.engravingMotif !== 'none') {
    if (x.material.specialist) warn('engrave-material', `${x.material.name} is too hard and brittle for a hand graver: the motif is cut by laser instead, which a specialist must confirm.`, { engravingMotif: 'none' }, 'No engraving');
    if (d.engravingOn.includes('bezel') && ['dive', 'gmt', 'tachymeter', 'gemset'].includes(d.bezel)) {
      error('engrave-bezel', `A ${BEZELS[d.bezel].name.toLowerCase()} bezel is covered by its ${d.bezel === 'gemset' ? 'stones' : 'scale'}, so there is no free metal on it to engrave: the motif moves to the case.`, { engravingOn: 'case' }, 'Engrave the case');
    }
    if (d.engravingOn === 'movement' && d.caseback !== 'display') warn('engrave-hidden', 'Engraved bridges are hidden behind a solid back.', { caseback: 'display' }, 'Display back');
    if (d.coating !== 'none') warn('engrave-coating', 'A coating softens engraved detail.', { coating: 'none' }, 'Remove coating');
    info('engraving-work', 'Decorative engraving is cut by a specialist engraver by hand: it adds weeks and cost, which each maker quotes.');
  }
  if (d.gemSetting === 'pave' && d.gem !== 'none') {
    if (d.dialFinish === 'skeleton') error('pave-dial', 'With the dial cut away there is no surface left to pavé: the stones move to the hours.', { gemSetting: 'indices' }, 'Stones at the hours');
    else if (['enamel', 'stone', 'marquetry', 'meteorite', 'mop'].includes(d.dialFinish)) error('pave-dial', 'Pavé stones are held by beads of metal raised from the dial, and this dial material cannot be raised that way: pavé needs a metal dial.', { dialFinish: 'matte' }, 'Metal dial');
  }
  if (['stone', 'marquetry'].includes(d.dialFinish)) {
    if (d.dateWindow) warn('fragile-date', 'Cutting a date window into this material risks breaking it.', { dateWindow: false }, 'No date');
    info('dial-craft', `${d.dialFinish === 'stone' ? 'Hardstone is sliced very thin and breaks easily' : 'Marquetry is laid piece by piece'}: specialist work, with a longer lead time.`);
  }
  if (DIAL_ART.enamel.includes(d.dialArt)) info('enamel-art', 'This enamel technique is painted and fired by hand: specialist work, with a longer lead time.');

  // --- water resistance ---
  if (d.waterResistance >= 200 && d.crown !== 'screw-down') {
    error('crown-200', `${d.waterResistance} m requires a screw-down crown.`, { crown: 'screw-down' }, 'Screw-down crown');
  } else if (d.waterResistance === 100 && d.crown !== 'screw-down') {
    warn('crown-100', 'At 100 m a screw-down crown protects far better against mistakes.', { crown: 'screw-down' }, 'Screw-down crown');
  }
  if (d.crystal === 'acrylic' && d.waterResistance > 100) {
    error('acrylic-depth', 'Acrylic deforms under pressure; beyond 100 m use sapphire.', { crystal: 'sapphire' }, 'Sapphire');
  }
  if (d.caseback === 'display' && d.waterResistance >= 300) {
    warn('display-300', 'A sapphire back at 300 m needs a much thicker sapphire and a specialist case maker to pressure-test it. A solid back is the usual answer.', { caseback: 'solid' }, 'Solid back');
  }
  if (c.complications.includes('chrono') && d.waterResistance > 100) {
    warn('chrono-depth', 'Chronograph pushers are two more openings in the case: beyond 100 m they must be screw-down pushers, which a specialist case maker has to make and test.', { waterResistance: 100 }, '100 m');
  }
  if (d.gem !== 'none' && d.bezel === 'gemset' && d.waterResistance > 100) {
    warn('gem-depth', 'Set stones on a diving watch can work loose from knocks.');
  }
  info('wr-test', 'Water resistance is proven only by pressure-testing the finished watch (ISO 22810).');

  // --- case shape ---
  if (d.purpose === 'dive' && x.shape.maxWR < 100) {
    error('shape-dive', `A diving watch cannot be ${x.shape.name.toLowerCase()}: that shape does not seal deeply enough.`, { caseShape: 'cushion' }, 'Cushion case');
  } else if (d.waterResistance > x.shape.maxWR) {
    error('shape-depth', `A ${x.shape.name.toLowerCase()} case cannot reliably seal beyond ${x.shape.maxWR} m.`, { waterResistance: x.shape.maxWR }, `${x.shape.maxWR} m`);
  }
  if (x.shape.shapedDial && ['dive', 'gmt', 'tachymeter', 'fluted', 'coin'].includes(d.bezel)) {
    error('shape-bezel', `A ${BEZELS[d.bezel].name.toLowerCase()} bezel is turned on a lathe${BEZELS[d.bezel].rotating ? ' and has to rotate' : ''}, so it needs a round opening; this case is not round.`, { bezel: 'smooth', bezelColor: 'metal' }, 'Smooth bezel');
  }
  if (d.crystalShape === 'box' && d.waterResistance > 100) {
    warn('box-depth', 'A tall box crystal stands proud of the case and takes knocks: beyond 100 m it must be made thicker and pressure-tested by a specialist.', { crystalShape: 'domed' }, 'Domed crystal');
  }
  if (x.shape.shapedDial) info('shaped', 'Shaped crystals and gaskets are cut to order; expect a longer lead time.');

  // --- diver claim (in the spirit of ISO 6425) ---
  if (d.purpose === 'dive') {
    if (d.waterResistance < 100) error('dive-wr', 'A diving watch needs at least 100 m.', { waterResistance: 200 }, '200 m');
    if (d.lume === 'none') error('dive-lume', 'A diving watch must be legible in the dark.', { lume: 'bgw9' }, 'Add lume');
    if (d.bezel !== 'dive') warn('dive-bezel', 'Timing a dive needs a unidirectional bezel.', { bezel: 'dive', bezelColor: 'black' }, 'Dive bezel');
  }

  // --- materials ---
  if (d.coating !== 'none' && !x.material.coatable) {
    warn('coating', `${x.material.name} is rarely coated: the coating house must confirm that it bonds, and on a precious metal it hides the metal you are paying for.`, { coating: 'none' }, 'Remove coating');
  }
  if (d.caseMaterial === 'bronze' && d.caseback === 'solid') {
    info('bronze-back', 'The back will be made of steel or titanium so bronze does not stain the skin.');
  }
  if (d.caseMaterial === 'bronze') info('patina', 'Bronze develops a patina and changes colour with time.');
  if (x.material.specialist) {
    warn('specialist', `${x.material.name} needs a specialist maker: fewer bids and a higher single-piece price.`);
    if (d.caseFinish === 'brushed' || d.caseFinish === 'mixed') warn('finish-material', `${x.material.name} does not take a brushed grain the way metal does: the lines are ground with diamond by a specialist and read more softly.`, { caseFinish: 'beadblast' }, 'Matte finish');
    if (d.bezel === 'fluted') warn('fluted-material', `Flutes in ${x.material.name} cannot be cut like metal: they are moulded or ground by a specialist, or the bezel is made in metal on this case.`, { bezel: 'smooth' }, 'Smooth bezel');
  }
  if (x.material.precious) info('hallmark', 'Precious metal: legal hallmarking applies and the price follows the metal market.');

  // --- bezel, gems ---
  if (BEZELS[d.bezel].needsMetal && !x.material.metal && d.bezel === 'gemset') {
    error('gem-metal', `Stones are held by metal pushed over them, and ${x.material.name} cannot be pushed: it would crack. A metal bezel ring on this case can carry them, as custom work.`, { bezel: 'smooth', gem: 'none' }, 'Smooth bezel');
  }
  if (d.bezel === 'gemset' && d.gem === 'none' && !x.details.some((p) => p.kind === 'stones' && p.host === 'bezel')) warn('gem-missing', 'A gem-set bezel has been chosen without stones.', { gem: 'lab-diamond' }, 'Laboratory diamonds');
  const onBezel = d.gemSetting === 'bezel' || d.gemSetting === 'baguette';
  if (!onBezel && d.gem === 'none') warn('gem-missing', 'A stone setting has been chosen without stones.', { gem: 'lab-diamond' }, 'Laboratory diamonds');
  if (onBezel && d.gem !== 'none' && d.bezel !== 'gemset') error('gem-bezel', 'Stones require a gem-set bezel.', { bezel: 'gemset' }, 'Gem-set bezel');
  if (BEZELS[d.bezel].rotating && d.bezelColor === 'metal') info('insert', 'A metal rotating bezel is engraved rather than fitted with a ceramic insert.');

  // --- dial, hands ---
  if (d.dialFinish === 'enamel' && d.dateWindow) warn('enamel-date', 'Cutting a window into enamel risks cracking the dial.', { dateWindow: false }, 'No date');
  if (d.dialFinish === 'enamel') info('enamel', 'Grand feu enamel is kiln-fired; rejects are common and affect price and time.');
  if (c.lowTorque && d.caseDiameter > 40 && ['sword', 'mercedes', 'cathedral'].includes(d.handStyle)) {
    error('torque', 'A battery or light-powered movement is too weak to turn wide hands this long, so the hands become slim bars.', { handStyle: 'baton' }, 'Baton hands');
  }
  if (d.lume !== 'none' && d.handLume !== 'plain' && ['leaf', 'dauphine', 'breguet', 'openworked'].includes(d.handStyle)) {
    warn('lume-hands', `${OPTIONS.handStyle[d.handStyle]} hands are too slender to carry much lume.`, { handStyle: 'sword' }, 'Sword hands');
  }

  // --- wear and strap ---
  if (x.lugToLug > x.wristWidth) {
    warn('wrist', `Lug to lug (${x.lugToLug} mm) exceeds the estimated wrist width (${x.wristWidth} mm).`, d.lugLength !== 'short' ? { lugLength: 'short' } : undefined, 'Short lugs');
  }
  const ratio = d.lugWidth / d.caseDiameter;
  const best = LUG_WIDTHS.reduce((a, b) => (Math.abs(b - d.caseDiameter / 2) < Math.abs(a - d.caseDiameter / 2) ? b : a));
  if (ratio > 0.75) {
    error('lug-fit', `A ${d.lugWidth} mm strap leaves no metal for the lugs on a ${d.caseDiameter} mm case: the lugs would be wider than the case itself.`, { lugWidth: best }, `${best} mm`);
  } else if (ratio > 0.62 || ratio < 0.43) {
    warn('lug-width', `A ${d.lugWidth} mm strap is out of proportion with a ${d.caseDiameter} mm case.`, { lugWidth: best }, `${best} mm`);
  }
  if (['calf', 'alligator', 'cordovan', 'lizard', 'ostrich', 'suede'].includes(d.strap) && d.waterResistance >= 100) {
    warn('leather-water', 'Leather dislikes swimming. Rubber or metal serves better in water.', { strap: 'rubber' }, 'FKM rubber');
  }
  if ((d.strap === 'bracelet' || d.strap === 'milanese') && !x.material.metal) {
    warn('bracelet-material', `A metal bracelet will not match a ${x.material.name} case in colour or weight; a bracelet in the case material is specialist work.`, { strap: 'rubber' }, 'FKM rubber');
  }
  if (d.strap === 'alligator' || d.strap === 'lizard') info('cites', `${OPTIONS.strap[d.strap]} leather is subject to CITES rules on import and export.`);
  // Any size may be made: outside common practice the client is told, never stopped.
  if (d.caseDiameter > 46) info('size-large', `${d.caseDiameter} mm is larger than most wristwatches (few go beyond 46 mm): it can be made, and it will wear as a statement piece.`);
  if (d.caseDiameter < 30 && !x.shape.shapedDial) info('size-small', `${d.caseDiameter} mm is smaller than most wristwatches today: it can be made, in the manner of a cocktail or mid-century watch.`);
  if (x.thickness > 15) warn('thick', `At ${x.thickness} mm thick this will sit very tall on the wrist.`);
  everythingRules(d, x, { error, warn, info });

  validateSubdials(d, x, { error, warn, info }); // small dials: only physics refuses (overlaps, the centre, the edge, the date window, a dial too small to read)
  validatePersonal(d, x, add);
  validateDetails(d, x, add, (issue) => issues.push(issue)); // free design: only physics refuses (walls, sizes, what a material lets a setter do)
  issues.push(...knockIssues(d, x, { slimmest: slimTool })); // knock-on effects: every place two parts meet (consequences.js)

  return issues;
}

// ---------- everything buyers ask for (begin): the rules of the choices added from knowhow.js ----------
const OPAQUE_DIALS = ['enamel', 'stone', 'marquetry', 'meteorite', 'guilloche', 'skeleton'];
/**
 * The thinnest buildable version of this watch that keeps its kind of movement, its functions, its size and its
 * water resistance: the calibre, the crystal profile, the back and the dial levels are what may change.
 * Returns { patch, thickness } for the least change that meets `target`, or the thinnest there is when none does.
 */
export function slimmest(design, target = 0) {
  const d = { ...normalize(design), thicknessTarget: 0 }, c0 = CALIBERS[d.caliber];
  const keeps = (o) => o.type === c0.type && c0.complications.every((k) => k === 'date' || o.complications.includes(k)) && (!d.dateWindow || o.datePos) && o.subdials.length === c0.subdials.length;
  const ids = [d.caliber, ...Object.keys(CALIBERS).filter((id) => id !== d.caliber && keeps(CALIBERS[id])).sort((a, b) => CALIBERS[a].height - CALIBERS[b].height)];
  const steps = [{}, { crystalShape: 'flat' }, { crystalShape: 'flat', caseback: 'solid' }, { crystalShape: 'flat', caseback: 'solid', dialLayout: d.dialLayout === 'layered' ? 'standard' : d.dialLayout }];
  let best = null;
  for (const step of steps) for (const id of ids) {
    const wish = normalize({ ...d, ...step, caliber: id });
    if (validate(wish).some((i) => i.level === 'error')) continue;
    const thickness = derive(wish).thickness;
    const patch = Object.fromEntries(Object.keys(wish).filter((k) => wish[k] !== d[k]).map((k) => [k, wish[k]]));
    if (target && thickness <= target) return { patch, thickness, met: true };
    if (!best || thickness < best.thickness) best = { patch, thickness, met: false };
  }
  return best ?? { patch: {}, thickness: derive(d).thickness, met: false };
}
const changeWords = (patch) => Object.entries(patch).map(([k, v]) => (k === 'caliber' ? `the ${CALIBERS[v].name}` : k === 'crystalShape' ? 'a flat crystal' : k === 'caseback' ? 'a solid back' : k === 'dialLayout' ? 'a single-level dial' : null)).filter(Boolean).join(', ');

function everythingRules(d, x, { error, warn, info }) {
  const c = x.caliber, electric = isElectric(c), metalBand = METAL_BANDS.includes(d.strap);
  // --- thickness the client asked for ---
  if (d.thicknessTarget && x.thickness > d.thicknessTarget) {
    const s = slimmest(d, d.thicknessTarget);
    if (s.met) error('thickness-target', `You asked for ${d.thicknessTarget} mm or thinner and this watch is ${x.thickness} mm. With ${changeWords(s.patch) || 'a slimmer build'} it comes to ${s.thickness} mm.`, s.patch, `Slim to ${s.thickness} mm`);
    else {
      const least = Math.min(RANGES.thicknessTarget[1], Math.ceil(s.thickness * 2) / 2);
      error('thickness-target', `This watch cannot be made ${d.thicknessTarget} mm thin: with its ${c.type === 'manual' ? 'hand-wound' : c.type} movement, ${d.waterResistance} m of water resistance and this bezel, the thinnest it can be is ${s.thickness} mm (back, movement, dial, hands and crystal stacked). A thinner watch needs less water resistance or another kind of movement.`, { ...s.patch, thicknessTarget: least }, `${s.thickness} mm`);
    }
  }
  // --- movement: accuracy and decoration ---
  if (d.accuracy !== 'delivered' && electric) error('accuracy-quartz', `${c.name} keeps time with a quartz crystal, which is not adjusted on the bench: it already runs within a few seconds a month.`, { accuracy: 'delivered' }, 'As delivered');
  else if (d.accuracy === 'chronometer' && c.origin !== 'Switzerland') error('chronometer-origin', `A chronometer certificate comes from the Swiss testing office, which only accepts Swiss-made movements, and the ${c.name} is made in ${c.origin}. Your watchmaker can regulate it closely instead, or the watch takes a Swiss movement.`, { accuracy: 'regulated' }, 'Regulated');
  else if (d.accuracy === 'chronometer') info('chronometer', 'The bare movement spends about three weeks at the testing office before casing; the certificate comes with the watch.');
  if (d.movementDecor !== 'plain' && electric) error('decor-quartz', `${c.name} is a sealed module with no bridges or winding weight to decorate.`, { movementDecor: 'plain' }, 'Plain');
  else if (d.movementDecor === 'custom-rotor' && c.type !== 'automatic') error('rotor-manual', `${c.name} is wound by hand, so it has no winding weight to make your own; its bridges can be decorated instead.`, { movementDecor: 'decorated' }, 'Decorated');
  else if (d.movementDecor !== 'plain' && d.caseback !== 'display') warn('decor-hidden', 'A decorated movement is hidden behind a solid back.', { caseback: 'display' }, 'Display back');
  if (c.type === 'solar') {
    if (OPAQUE_DIALS.includes(d.dialFinish) && d.dialFinish !== 'skeleton') error('solar-dial', `A light-powered movement is charged through the dial, and a ${OPTIONS.dialFinish[d.dialFinish].toLowerCase()} dial lets no light through: it needs a thin printed dial.`, { dialFinish: 'matte', dialArt: 'classic' }, 'Matte dial');
    else if (d.lumeDial === 'full') error('solar-lume', 'A full coat of glowing paint blocks the light a light-powered movement needs.', { lumeDial: 'markers' }, 'Glow on markers only');
  }
  // --- origin ---
  if (d.assembly === 'switzerland' && c.origin !== 'Switzerland') warn('swiss-label', `Cased in Switzerland, but with a movement made in ${c.origin}: the watch may not be marked “Swiss made”, which needs a Swiss movement.`);
  if (x.material.hardened) {
    info('hardened', 'The surface is hardened after machining and finishing: it resists scratches about four times better, and cannot be re-polished or engraved afterwards.');
    if (d.engravingMotif !== 'none' && d.engravingOn !== 'movement') warn('hardened-engraving', 'The engraving must be cut before the steel is hardened; the engraver and the hardening house plan it together.');
  }
  if (d.hallmark === 'assay' && x.material.precious) info('assay', 'The case goes to an official assay office to be tested and stamped: a few days and a small fee.');
  // --- stones ---
  if (d.gem === 'emerald') info('emerald', 'Emerald is softer than diamond or sapphire and is usually oiled: it is set with a gentler hand and kept away from knocks and ultrasonic cleaning.');
  if (d.gem !== 'none' && d.gemCertificate === 'lab' && d.gemSize < 2) info('gem-parcel', 'Stones this small are certified together as a parcel, not one by one.');
  // --- dial ---
  if (d.dialLayout === 'sandwich') {
    if (['enamel', 'stone', 'marquetry', 'mop'].includes(d.dialFinish)) error('sandwich-material', `A sandwich dial has its markers sawn through the top plate, and ${OPTIONS.dialFinish[d.dialFinish].toLowerCase()} cracks when cut that finely: it needs a metal top plate.`, { dialLayout: 'standard' }, 'Single level');
    else if (d.lume === 'none') warn('sandwich-lume', 'The lower plate of a sandwich dial is there to glow through the cut-outs; without lume it is only a second colour.', { lume: 'bgw9' }, 'Add lume');
    if (d.markers === 'none') warn('sandwich-none', 'With no markers there is nothing to cut through to the lower plate.', { markers: 'batons' }, 'Bar markers');
  }
  const hour = dateHour(d);
  if (hour === 6 && d.subdials === '' && (c.subdials.includes(6) || c.moon === 6)) error('date-6', `The ${c.name} already has a display at 6, so the date cannot sit there.`, { datePosition: 'at-3' }, 'Date at 3');
  if (hour && (hour !== (c.dateAt ?? 3) || d.dateDisc === 'matched')) info('date-disc', 'The date disc is printed specially for this position and colour: a custom part your watchmaker orders with the dial.');
  // --- glow ---
  if (d.lumeDial === 'full') {
    if (d.lume === 'none') error('full-lume-none', 'A dial that glows all over needs a glow colour.', { lume: 'bgw9' }, 'Blue glow');
    else if (OPAQUE_DIALS.includes(d.dialFinish) || d.dialFinish === 'mop') error('full-lume-dial', `Glowing paint over the whole dial would cover the ${OPTIONS.dialFinish[d.dialFinish].toLowerCase()}: the glow stays on the markers and hands.`, { lumeDial: 'markers' }, 'Glow on markers only');
    else info('full-lume', 'Glowing paint is pale by day, so the whole dial takes the pale tone of the glow colour, whatever dial colour is chosen.');
  }
  if (d.lumeGrade === 'strong' && d.lume === 'cream') error('lume-grade-tone', 'The extra-strong grade is made in the green and blue-white tones only; the vintage cream tone is the standard grade.', { lumeGrade: 'standard' }, 'Standard grade');
  if (d.purpose === 'dive' && d.lume !== 'none' && d.handLume === 'plain') error('dive-hands', 'A diving watch must be legible in the dark, hands included.', { handLume: 'lumed' }, 'Glowing hands');
  // --- crown ---
  if (d.crownPosition === '9') info('crown-9', `A crown on the left means the movement is turned half a circle in the case${c.datePos ? ', so its date disc is printed the other way up' : ''}${c.complications.includes('chrono') ? ' and the pushers move to the left with it' : ''}.`);
  if (d.crownGuards === 'guards') {
    if (d.crownPosition === '12') error('guards-12', 'A crown at 12 sits between the lugs, which already shield it: there is no case flank there to raise guards from.', { crownGuards: 'none' }, 'No guards');
    else if (['onion', 'cabochon', 'conical'].includes(d.crownStyle)) warn('guards-style', 'Crown guards are shaped around a straight crown; a large onion, cone or cabochon crown stands out past them and is hard to grip between them.', { crownStyle: 'knurled' }, 'Knurled crown');
    if (!x.material.metal) info('guards-material', `Guards in ${x.material.name} are part of the case blank and cannot be reshaped later.`);
  }
  // --- strap, clasp and bars ---
  const clasp = claspOf(d);
  if (clasp === 'pin' && metalBand) error('clasp-pin', 'A pin buckle needs holes in the strap, and a metal band has none: it closes with a folding clasp.', { clasp: 'folding' }, 'Folding clasp');
  else if (d.strap === 'nato' && clasp !== 'pin') error('clasp-nato', 'A pull-through fabric strap is one piece with its own sewn-in buckle and keepers; a folding clasp has nothing to attach to.', { clasp: 'pin' }, 'Pin buckle');
  else if (clasp === 'dive' && !['bracelet', 'rubber', 'silicone'].includes(d.strap)) error('clasp-dive', 'A wetsuit extension folds out of a bracelet or rubber-strap clasp; this strap cannot carry one.', { clasp: metalBand ? 'folding' : 'pin' }, metalBand ? 'Folding clasp' : 'Pin buckle');
  else if (clasp === 'micro' && LEATHERS.includes(d.strap)) info('clasp-micro', 'A micro-adjusting clasp for a leather strap is a specialist part: your watchmaker confirms the model.');
  // buckle and clasp (begin)
  if (x.buckle.own && x.buckle.material.precious) info('buckle-precious', `A ${clasp === 'pin' ? 'buckle' : 'clasp'} in ${x.buckle.material.name} weighs about ${x.buckle.grams} g and is hallmarked like a case.`);
  if (x.buckle.own && x.buckle.coating !== 'none' && clasp !== 'pin') info('buckle-coating', 'A coated clasp rubs against itself where it folds: the colour wears first at the hinges.');
  if (d.strapTaper !== 'classic' && d.strap === 'nato') info('taper-nato', 'A pull-through fabric strap is woven at one width, so it stays as wide as the lugs all along.');
  // buckle and clasp (end)
  if (clasp === 'butterfly') info('clasp-butterfly', 'A butterfly clasp has no fine adjustment: the length is set once, by a link or by cutting the strap.');
  if (d.strapBars !== 'standard' && d.lugStyle === 'wire') error('bars-wire', 'Wire lugs are fixed loops with no spring bar to release or drill for: the strap is sewn or threaded on.', { strapBars: 'standard' }, 'Standard');
  else if (d.strapBars !== 'standard' && d.lugStyle === 'integrated') warn('bars-integrated', 'An integrated strap is fixed by its own screws or a maker’s own release, not by standard bars.', { strapBars: 'standard' }, 'Standard');
  else if (d.strapBars === 'quick' && d.strap === 'nato') info('bars-nato', 'A pull-through strap already comes off without tools: it threads under the fixed bars.');
}
// ---------- everything buyers ask for (end) ----------

/** Apply error fixes until the design is buildable (or no progress is made). */
export function autofix(design) {
  let d = normalize(design);
  const applied = [];
  for (let i = 0; i < 24; i++) {
    const issue = validate(d).find((e) => e.level === 'error' && e.fix);
    if (!issue) break;
    d = normalize({ ...d, ...issue.fix });
    applied.push(issue);
  }
  return { design: d, applied };
}

export const isBuildable = (design) => !validate(design).some((i) => i.level === 'error');

// ---------- knock-on effects (begin): interactions with more than one way out ----------
let slimming = false; // slimmest() validates, and a rule may ask for slimmest(): one level deep is enough
function slimTool(design, target) {
  if (slimming) return null;
  slimming = true;
  try { return slimmest(design, target); } finally { slimming = false; }
}
/** The interactions autofix() must not decide alone: errors with several ways out. Empty when the design is settled. */
export const openQuestions = (design) => validate(design).filter((i) => i.level === 'error' && !i.fix && i.ways?.length);
/**
 * The ways out of one interaction, each worked through to a design that can be built:
 * [{ id, name, why, also, patch, design, applied }]. A way that still leaves an error is left out.
 */
export function waysOf(design, issue) {
  const d = normalize(design);
  return (issue?.ways ?? []).flatMap((way) => {
    const fixed = autofix({ ...d, ...way.patch });
    if (validate(fixed.design).some((i) => i.level === 'error')) return [];
    return [{ ...way, design: fixed.design, applied: fixed.applied }];
  });
}
/**
 * Like autofix(), and where an interaction has several ways out it takes the one a watchmaker would recommend.
 * For designs nobody is there to be asked about (a gallery, a first sketch) and for "you choose".
 * Returns { design, applied, chosen: [{ issue, way }] }.
 */
export function settle(design) {
  let { design: d, applied } = autofix(design);
  const chosen = [];
  for (let i = 0; i < 6; i++) {
    const issue = openQuestions(d)[0];
    if (!issue) break;
    const way = waysOf(d, issue)[0];
    const next = autofix({ ...d, ...(way ? way.patch : issue.fallback) });
    chosen.push({ issue, way: way ?? { id: 'fallback', name: 'The nearest that works', why: '', also: '', patch: issue.fallback } });
    // said like any other adjustment, so whoever shows `applied` shows the choice that was made
    d = next.design; applied = [...applied, { id: issue.id, chosen: true, message: `${issue.message} Drawn as: ${chosen.at(-1).way.name.toLowerCase()}.` }, ...next.applied];
  }
  return { design: d, applied, chosen };
}
// ---------- knock-on effects (end) ----------

/**
 * The smallest or slimmest buildable watch this catalogue can make while keeping every value in
 * `hold`, on a calibre accepted by `movement`. Returns null when the catalogue has none.
 * @param {'thickness'|'caseDiameter'} metric
 */
export function closest(metric, { base, hold = {}, movement = () => true } = {}) {
  let best = null;
  const plain = { crystalShape: 'flat', caseback: 'solid', bezel: 'smooth', lugStyle: 'classic', crownStyle: 'knurled', engravingMotif: 'none', gemSetting: 'bezel', bezelColor: 'metal', gem: 'none', dialFinish: 'sunburst', dialLayout: 'standard', crownPosition: '3' };
  for (const [id, c] of Object.entries(CALIBERS)) {
    if (!movement(c)) continue;
    const wish = normalize({ ...DEFAULT_DESIGN, ...base, ...plain, ...hold, caliber: id, dateWindow: hold.dateWindow ?? false });
    const narrowest = Math.max(RANGES.caseDiameter[0], derive(wish).minCaseD);
    wish.caseDiameter = metric === 'caseDiameter' ? narrowest : Math.max(wish.caseDiameter, narrowest);
    const { design } = autofix(wish);
    if (!isBuildable(design) || design.caliber !== id || Object.keys(hold).some((k) => design[k] !== hold[k])) continue;
    const x = derive(design);
    const size = metric === 'thickness' ? x.thickness : design.caseDiameter;
    if (!best || size < best.size) best = { size, design, x };
  }
  return best;
}
useEngine(derive);
