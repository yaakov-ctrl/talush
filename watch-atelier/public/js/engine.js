// Deterministic manufacturability engine. Shared by browser and server.
// Geometry limits are hard errors; engineering rules of thumb are warnings.
import {
  CALIBERS, CASE_MATERIALS, WR, BEZELS, GEMS, OPTIONS, LUG_WIDTHS, GEM_SIZES,
  RANGES, DEFAULT_DESIGN, SHAPES,
} from './catalog.js';

const round1 = (n) => Math.round(n * 10) / 10;
const oneOf = (value, map, fallback) => (Object.hasOwn(map, value) ? value : fallback);
const inList = (value, list, fallback) => (list.includes(value) ? value : fallback);
const clampStep = (value, [min, max, step], fallback) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n / step) * step));
};

/** Coerce untrusted input into a complete design that only references catalog values. */
export function normalize(input = {}) {
  const d = { ...DEFAULT_DESIGN, ...(input && typeof input === 'object' ? input : {}) };
  const def = DEFAULT_DESIGN;
  const out = {};
  for (const key of Object.keys(def)) out[key] = d[key];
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
  out.dateWindow = Boolean(out.dateWindow);
  out.engraving = String(out.engraving ?? '').slice(0, 40);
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

  const dialT = d.dialFinish === 'enamel' ? 0.8 : d.dialFinish === 'meteorite' ? 0.6 : 0.4;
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
  const weight = Math.round(caseVol * mat.density + movementG + crystalG + strapG);

  const gemCount = d.bezel === 'gemset' && d.gem !== 'none'
    ? Math.floor((Math.PI * (d.caseDiameter - bw) * (1 + shape.ratio) / 2) / (d.gemSize + 0.1))
    : 0;

  return { caliber: c, material: mat, wall, bezelWidth: bw, dialD, minCaseD, crystalT, stack, thickness, shape, caseLength, lugToLug, wristWidth, weight, gemCount };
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
    error('display-300', 'A display back at 300 m needs special engineering not offered here.', { caseback: 'solid' }, 'Solid back');
  }
  if (c.complications.includes('chrono') && d.waterResistance > 100) {
    error('chrono-depth', 'Chronograph pushers in this atelier are limited to 100 m.', { waterResistance: 100 }, '100 m');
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
  if (x.shape.shapedDial && ['dive', 'gmt', 'tachymeter', 'fluted'].includes(d.bezel)) {
    error('shape-bezel', `A ${BEZELS[d.bezel].name.toLowerCase()} bezel needs a round opening.`, { bezel: 'smooth', bezelColor: 'metal' }, 'Smooth bezel');
  }
  if (d.crystalShape === 'box' && d.waterResistance > 100) {
    error('box-depth', 'A tall box crystal is limited to 100 m in this atelier.', { crystalShape: 'domed' }, 'Domed crystal');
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
    error('coating', `${x.material.name} does not take this coating.`, { coating: 'none' }, 'Remove coating');
  }
  if (d.caseMaterial === 'bronze' && d.caseback === 'solid') {
    info('bronze-back', 'The back will be made of steel or titanium so bronze does not stain the skin.');
  }
  if (d.caseMaterial === 'bronze') info('patina', 'Bronze develops a patina and changes colour with time.');
  if (x.material.specialist) {
    warn('specialist', `${x.material.name} needs a specialist maker: fewer bids and a higher single-piece price.`);
    if (d.caseFinish === 'brushed' || d.caseFinish === 'mixed') error('finish-material', `${x.material.name} cannot be brushed like metal.`, { caseFinish: 'beadblast' }, 'Matte finish');
    if (d.bezel === 'fluted') error('fluted-material', 'Polished flutes are made in metal only.', { bezel: 'smooth' }, 'Smooth bezel');
  }
  if (x.material.precious) info('hallmark', 'Precious metal: legal hallmarking applies and the price follows the metal market.');

  // --- bezel, gems ---
  if (BEZELS[d.bezel].needsMetal && !x.material.metal && d.bezel === 'gemset') {
    error('gem-metal', 'Stone setting needs metal seats.', { bezel: 'smooth', gem: 'none' }, 'Smooth bezel');
  }
  if (d.bezel === 'gemset' && d.gem === 'none') warn('gem-missing', 'A gem-set bezel has been chosen without stones.', { gem: 'lab-diamond' }, 'Laboratory diamonds');
  if (d.gem !== 'none' && d.bezel !== 'gemset') error('gem-bezel', 'Stones require a gem-set bezel.', { bezel: 'gemset' }, 'Gem-set bezel');
  if (BEZELS[d.bezel].rotating && d.bezelColor === 'metal') info('insert', 'A metal rotating bezel is engraved rather than fitted with a ceramic insert.');

  // --- dial, hands ---
  if (d.dialFinish === 'enamel' && d.dateWindow) warn('enamel-date', 'Cutting a window into enamel risks cracking the dial.', { dateWindow: false }, 'No date');
  if (d.dialFinish === 'enamel') info('enamel', 'Grand feu enamel is kiln-fired; rejects are common and affect price and time.');
  if (c.lowTorque && d.caseDiameter > 40 && ['sword', 'mercedes'].includes(d.handStyle)) {
    error('torque', 'This quartz movement lacks the torque to drive broad hands of this length.', { handStyle: 'baton' }, 'Baton hands');
  }
  if (d.lume !== 'none' && ['leaf', 'dauphine'].includes(d.handStyle)) {
    warn('lume-hands', 'Leaf and dauphine hands are too slender to carry much lume.', { handStyle: 'sword' }, 'Sword hands');
  }

  // --- wear and strap ---
  if (x.lugToLug > x.wristWidth) {
    warn('wrist', `Lug to lug (${x.lugToLug} mm) exceeds the estimated wrist width (${x.wristWidth} mm).`, d.lugLength !== 'short' ? { lugLength: 'short' } : undefined, 'Short lugs');
  }
  const ratio = d.lugWidth / d.caseDiameter;
  if (ratio > 0.62 || ratio < 0.43) {
    const best = LUG_WIDTHS.reduce((a, b) => (Math.abs(b - d.caseDiameter / 2) < Math.abs(a - d.caseDiameter / 2) ? b : a));
    warn('lug-width', `A ${d.lugWidth} mm strap is out of proportion with a ${d.caseDiameter} mm case.`, { lugWidth: best }, `${best} mm`);
  }
  if (['calf', 'alligator', 'cordovan'].includes(d.strap) && d.waterResistance >= 100) {
    warn('leather-water', 'Leather dislikes swimming. Rubber or metal serves better in water.', { strap: 'rubber' }, 'FKM rubber');
  }
  if ((d.strap === 'bracelet' || d.strap === 'milanese') && !x.material.metal) {
    error('bracelet-material', `A metal bracelet cannot match a ${x.material.name} case.`, { strap: 'rubber' }, 'FKM rubber');
  }
  if (d.strap === 'alligator') info('cites', 'Alligator leather is subject to CITES rules on import and export.');
  if (x.thickness > 15) warn('thick', `At ${x.thickness} mm thick this will sit very tall on the wrist.`);

  return issues;
}

/** Apply error fixes until the design is buildable (or no progress is made). */
export function autofix(design) {
  let d = normalize(design);
  const applied = [];
  for (let i = 0; i < 12; i++) {
    const issue = validate(d).find((e) => e.level === 'error' && e.fix);
    if (!issue) break;
    d = normalize({ ...d, ...issue.fix });
    applied.push(issue);
  }
  return { design: d, applied };
}

export const isBuildable = (design) => !validate(design).some((i) => i.level === 'error');
