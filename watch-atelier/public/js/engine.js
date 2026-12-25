// Deterministic manufacturability engine. Shared by browser and server.
// Geometry limits are hard errors; engineering rules of thumb are warnings.
import {
  CALIBERS, CASE_MATERIALS, WR, BEZELS, GEMS, OPTIONS, LUG_WIDTHS, GEM_SIZES,
  RANGES, DEFAULT_DESIGN, SHAPES, DIAL_ART,
} from './catalog.js';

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
  out.engraving = String(out.engraving);
  if (OTHER_HOUSES.test(out.engraving)) out.engraving = '';
  out.engraving = out.engraving.slice(0, 40);
  out.customWork = String(out.customWork);
  if (OTHER_HOUSES.test(out.customWork)) out.customWork = '';
  out.customWork = out.customWork.slice(0, 600);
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
  const movementG = c.type === 'quartz' ? 3 : (Math.PI * (c.movementD / 2) ** 2 * c.height / 1000) * 7;
  const crystalG = Math.PI * (dialD / 2) ** 2 * crystalT * 3.98 / 1000;
  const strapG = d.strap === 'bracelet' || d.strap === 'milanese' ? 9.5 * mat.density : d.strap === 'rubber' ? 25 : 14;
  const caseWeight = Math.round(caseVol * mat.density);
  const weight = Math.round(caseVol * mat.density + movementG + crystalG + strapG);

  // gemCount is the stones on the bezel; dialStones those on the dial.
  const gemCount = d.bezel === 'gemset' && d.gem !== 'none'
    ? Math.floor((Math.PI * (d.caseDiameter - bw) * (1 + shape.ratio) / 2) / (d.gemSize + 0.1))
    : 0;
  const dialStones = d.gem === 'none' ? 0 : d.gemSetting === 'indices' ? 12
    : d.gemSetting === 'pave' ? Math.floor((Math.PI * (dialD / 2) ** 2 * shape.ratio) / (d.gemSize + 0.1) ** 2) : 0;

  return { caliber: c, material: mat, wall, bezelWidth: bw, dialD, minCaseD, crystalT, stack, thickness, shape, caseLength, lugToLug, wristWidth, weight, caseWeight, gemCount, dialStones };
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
  if (c.type === 'quartz' && d.caseback === 'display') {
    warn('quartz-back', 'A display back on quartz reveals a small module and a battery.', { caseback: 'solid' }, 'Solid back');
  }

  // --- skeleton (openworked movement) ---
  // Before the water rules, so that a required display back and the 300 m limit cannot undo each other.
  if (d.dialFinish === 'skeleton') {
    // Only a quartz module has nothing to openwork. Any mechanical calibre can be cut by a skilled hand.
    if (c.type === 'quartz') {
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
  if (d.bezel === 'gemset' && d.gem === 'none') warn('gem-missing', 'A gem-set bezel has been chosen without stones.', { gem: 'lab-diamond' }, 'Laboratory diamonds');
  const onBezel = d.gemSetting === 'bezel' || d.gemSetting === 'baguette';
  if (!onBezel && d.gem === 'none') warn('gem-missing', 'A stone setting has been chosen without stones.', { gem: 'lab-diamond' }, 'Laboratory diamonds');
  if (onBezel && d.gem !== 'none' && d.bezel !== 'gemset') error('gem-bezel', 'Stones require a gem-set bezel.', { bezel: 'gemset' }, 'Gem-set bezel');
  if (BEZELS[d.bezel].rotating && d.bezelColor === 'metal') info('insert', 'A metal rotating bezel is engraved rather than fitted with a ceramic insert.');

  // --- dial, hands ---
  if (d.dialFinish === 'enamel' && d.dateWindow) warn('enamel-date', 'Cutting a window into enamel risks cracking the dial.', { dateWindow: false }, 'No date');
  if (d.dialFinish === 'enamel') info('enamel', 'Grand feu enamel is kiln-fired; rejects are common and affect price and time.');
  if (c.lowTorque && d.caseDiameter > 40 && ['sword', 'mercedes', 'cathedral'].includes(d.handStyle)) {
    error('torque', 'This quartz movement lacks the torque to drive broad hands of this length.', { handStyle: 'baton' }, 'Baton hands');
  }
  if (d.lume !== 'none' && ['leaf', 'dauphine', 'breguet', 'openworked'].includes(d.handStyle)) {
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

  return issues;
}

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
