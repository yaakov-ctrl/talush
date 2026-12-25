// The watchmaker's sheet against the watch the client designed, swept over the whole gallery and a set of free designs.
// The rule: every single thing the client chose appears as its own row in the parts list (techPack().billOfMaterials)
// with the facts a watchmaker needs, and nothing in the sheet contradicts the drawing.
//
// How "chosen" is decided without a hand-kept list: a choice counts when putting it back to the catalogue default changes
// the client's drawing (render.js renderTop) or the summary of the sheet. Such a choice must change the parts list too, and
// the parts list must name it in the catalogue's own words.
//
// SWEEP_REPORT=1 node --test test/sheet-sweep.test.js   prints every failure, grouped by rule, instead of stopping at the first.
import test from 'node:test';
import assert from 'node:assert/strict';
import { INSPIRATION, inspirationDesign } from '../public/js/inspiration.js';
import { normalize, autofix, derive, validate } from '../public/js/engine.js';
import { techPack, technicalDrawings } from '../public/js/techpack.js';
import { renderTop as drawTop } from '../public/js/render.js';

/** The client's drawing, without the serial number each rendering puts into its own ids. */
const renderTop = (d) => drawTop(d).replace(/(["#(])w\d+/g, '$1w');
import { OPTIONS, DEFAULT_DESIGN, GEMS, BEZELS, CASE_MATERIALS, CALIBERS, WR, MARK_OPTIONS, SYMBOLS, buckleOf, buckleWidthOf, claspOf } from '../public/js/catalog.js';
import { TINTS, TINT_FIELDS, stoneOf, inlayOf, INLAY_SHAPES, readDetails } from '../public/js/details.js';
import { readMarks } from '../public/js/personal.js';
import { nameOf } from '../public/js/colours.js';

const LONG = 'To my dearest and most beloved husband Jonathan Alexander on our twenty-fifth wedding anniversary with all my love forever and always yours Elizabeth';
const details = (...list) => JSON.stringify(list);
const marks = (...list) => JSON.stringify(list.map((m) => ({ kind: 'text', text: '', symbol: 'star', place: 'dial12', font: 'serif', technique: 'printed', size: 'small', color: 'auto', ...m })));
const stones = (host, material, more = {}) => ({ kind: 'stones', host, material, ...more });
const inlay = (host, more = {}) => ({ kind: 'inlay', host, shape: 'teeth', material: 'enamel', colour: '#f6f5f0', ...more });

const DIVER = { purpose: 'dive', caliber: 'sellita-sw200-1', caseDiameter: 41, waterResistance: 300, bezel: 'dive', bezelColor: 'black', strap: 'bracelet', caseback: 'solid', handStyle: 'sword', markers: 'dots' };
const DRESS = { purpose: 'dress', caseDiameter: 37, waterResistance: 30, crown: 'push-pull', strap: 'calf', caseFinish: 'polished', dateWindow: false, markers: 'roman', lume: 'none', caseback: 'solid' };
const FIELD = { purpose: 'field', caliber: 'miyota-9039', caseMaterial: 'bronze', caseDiameter: 38, caseFinish: 'beadblast', caseback: 'solid', markers: 'arabic', handStyle: 'sword', handColor: 'white', strap: 'nato', strapColor: '#20452f', dialColor: '#efe8d6', dialFinish: 'matte', dateWindow: false };
const SMALL = { purpose: 'dress', caliber: 'ronda-715', caseDiameter: 28, waterResistance: 30, crown: 'push-pull', strap: 'milanese', lugWidth: 12, caseback: 'solid', wrist: 15 };

/** About forty free designs: the things the tester found the sheet losing, and their neighbours. */
const FREE = [
  ['blue dive bezel', DIVER, { bezelTint: '#2456c8' }],
  ['green dive bezel, aluminium insert', DIVER, { bezelTint: '#1f7a4d', bezelInsert: 'aluminium' }],
  ['catalogue blue bezel', DIVER, { bezelColor: 'blue' }],
  ['red GMT bezel', { ...DIVER, caliber: 'sellita-sw330-2', purpose: 'travel', bezel: 'gmt', waterResistance: 100 }, { bezelTint: '#c8102e' }],
  ['orange seconds hand', DIVER, { secondsTint: '#f07a1c' }],
  ['purple hands', DRESS, { handTint: '#7a3fc0' }],
  ['red hand tips and green lume', DIVER, { handTipTint: '#d2232a', handLumeTint: '#3fd17a', lumeTint: '#3fd17a' }],
  ['yellow markers', DIVER, { markerTint: '#f2c500' }],
  ['emerald crown', DRESS, { details: details(stones('crown', 'emerald')) }],
  ['red crown', DRESS, { crownTint: '#c8102e' }],
  ['sapphire cabochon crown', DRESS, { crownStyle: 'cabochon', gem: 'sapphire' }],
  ['olive case', FIELD, { caseMaterial: 'steel-316l', caseTint: '#5a6b3a', caseTintKind: 'cerakote' }],
  ['blue anodised titanium', { ...FIELD, caseMaterial: 'titanium-5' }, { caseTint: '#2456c8', caseTintKind: 'anodised' }],
  ['diamond hour markers (detail)', DRESS, { details: details(stones('markers', 'diamond', { where: 'all' })) }],
  ['ruby quarters', DRESS, { details: details(stones('markers', 'ruby', { where: 'quarters' })) }],
  ['diamond at twelve', DRESS, { details: details(stones('markers', 'lab diamond', { where: 'twelve', size: 2 })) }],
  ['diamond indices (catalogue)', DRESS, { gem: 'diamond', gemSetting: 'indices' }],
  ['gem-set bezel', DRESS, { bezel: 'gemset', gem: 'lab-diamond', gemSize: 1.5, gemGrade: 'top', gemCertificate: 'lab' }],
  ['baguette bezel', DRESS, { bezel: 'gemset', gem: 'sapphire', gemSetting: 'baguette', gemSize: 2 }],
  ['pave dial', { ...DRESS, markers: 'none' }, { gem: 'diamond', gemSetting: 'pave', gemSize: 1 }],
  ['ten rubies down the strap', DRESS, { details: details(stones('strap', 'ruby', { count: 10 })) }],
  ['one topaz on the crown, princess rubies on the lugs', DRESS, { details: details(stones('crown', 'topaz'), stones('lugs', 'ruby', { cut: 'princess', count: 8 })) }],
  ['rainbow bezel stones', DRESS, { details: details(stones('bezel', 'sapphire', { pattern: 'rainbow' })) }],
  ['pearls and onyx', DRESS, { details: details(stones('dial', 'pearl', { count: 12 }), stones('flank', 'onyx', { count: 20 })) }],
  ['white teeth on the side with words on the side', FIELD, { details: details(inlay('flank')), marks: marks({ text: 'Carpe Diem', place: 'flank', technique: 'engraved' }, { kind: 'symbol', symbol: 'star', place: 'crown', technique: 'engraved' }) }],
  ['two-colour bezel inlays', DRESS, { details: details(inlay('bezel', { shape: 'triangle', material: 'ceramic', colour: '#d2232a', colour2: '#1c3a63', pattern: 'alternate' })) }],
  ['gold studs on the lugs and strap', DRESS, { details: details(inlay('lugs', { shape: 'stud', material: 'gold', colour: '#d9b45b' }), inlay('strap', { shape: 'stud', material: 'steel', colour: '#c9ccd1', count: 8 })) }],
  ['lion on the dial', DRESS, { details: details({ kind: 'figure', host: 'dial', figure: 'lion', technique: 'applied', colour: '#d9b45b', size: 8, x: 0, y: 5 }) }],
  ['wolf engraved on the back', DRESS, { details: details({ kind: 'figure', host: 'back', figure: 'wolf', technique: 'engraved' }) }],
  ['crowns as the quarter markers', DRESS, { details: details({ kind: 'figure', host: 'markers', figure: 'crown', where: 'quarters', technique: 'applied' }) }],
  ['stripes and a colour block', DIVER, { strap: 'rubber', details: details({ kind: 'stripe', host: 'strap', colour: '#f07a1c', count: 2 }, { kind: 'stripe', host: 'dial', colour: '#f6f5f0' }, { kind: 'sector', host: 'dial', colour: '#d2232a', from: 0, to: 90 }) }],
  ['own words on the dial and a custom element', DRESS, { details: details({ kind: 'text', host: 'dial', text: 'Fait main', colour: '#d9b45b', y: 6 }, { kind: 'custom', host: 'buckle', text: 'a tiny compass set into the buckle' }) }],
  ['three lines on a solid back', DRESS, { engraving: 'For Dana', engraving2: '14.02.2026', engraving3: 'Always', engravingFont: 'script' }],
  ['block capitals round the edge', DRESS, { engraving: 'Per aspera ad astra', engravingFont: 'block', engravingLayout: 'arc' }],
  ['words round a glass back', { ...DRESS, caseback: 'display' }, { engraving: 'Yoav & Noam', engraving2: '2026' }],
  ['a long dedication', DRESS, { engraving: LONG.slice(0, 59).trim(), engraving2: LONG.slice(59, 112).trim(), engraving3: LONG.slice(112).trim() }],
  ['initials on the dial, a heart on the buckle', DRESS, { marks: marks({ text: 'YW', place: 'dial6', technique: 'applied', color: 'gilt' }, { kind: 'symbol', symbol: 'heart', place: 'buckle', technique: 'engraved' }) }],
  ['a name on the bezel and the rotor', { ...DRESS, caseback: 'display' }, { marks: marks({ text: 'Dana', place: 'bezel', technique: 'engraved' }, { text: 'D', place: 'rotor', technique: 'engraved' }) }],
  ['dial texts edited', DIVER, { texts: JSON.stringify({ dialWater: '1000 ft', dialMovement: '' }) }],
  ['16 mm tapering bracelet', { ...DIVER, caseDiameter: 38, waterResistance: 100, lugWidth: 18 }, { braceletTaper: 'taper', braceletFix: 'screws', clasp: 'micro' }],
  ['22 mm bracelet, butterfly clasp', { ...DIVER, caseDiameter: 43, lugWidth: 22 }, { clasp: 'butterfly', braceletLinks: 'folded' }],
  ['24 mm bracelet', { ...DIVER, caseDiameter: 45, lugWidth: 24 }, { clasp: 'dive' }],
  ['12 mm mesh on a small quartz', SMALL, {}],
  ['straight strap, gold square buckle', DRESS, { strapTaper: 'straight', buckleMetal: 'gold-yellow', buckleShape: 'square', buckleFinish: 'polished', strapHoles: 'eight', strapTail: 'long', strapTip: 'round', strapKeepers: 'two', stitching: 'contrast', stitchTint: '#d2232a', liningTint: '#c8102e' }],
  ['strong taper, folding clasp, coloured buckle', DRESS, { strap: 'alligator', strapTaper: 'strong', clasp: 'folding', buckleTint: '#1c3a63', strapBars: 'quick', leatherGrade: 'top-grain', strapMake: 'hand' }],
  ['skeleton with blue bridges', { ...DRESS, caliber: 'eta-6498-1', caseDiameter: 42, caseback: 'display' }, { dialFinish: 'skeleton', bridgeTint: '#2456c8', chapterTint: '#d9b45b', bridgeStyle: 'scroll', bridgeFinish: 'polished' }],
  ['decorated movement, coloured rotor, engraved case', { ...DRESS, caseback: 'display' }, { movementDecor: 'custom-rotor', rotorTint: '#d9b45b', engravingMotif: 'scroll', engravingOn: 'case-bezel' }],
  ['chronograph with coloured pushers and its own small dials', { purpose: 'chrono', caliber: 'sellita-sw510', caseDiameter: 42, bezel: 'tachymeter', bezelColor: 'black' }, { pusherTint: '#d2232a', subdials: JSON.stringify([{ shows: 'minutes30', at: 3, colour: '#101114' }, { shows: 'seconds', at: 9, colour: '#101114' }]) }],
  ['bespoke words', DRESS, { customWork: 'a hidden compartment under the caseback for a lock of hair' }],
];

const gallery = INSPIRATION.map((e) => ({ name: `gallery: ${e.name}`, design: autofix(inspirationDesign(e)).design }));
const free = FREE.map(([name, base, patch]) => ({ name: `free: ${name}`, asked: normalize({ ...DEFAULT_DESIGN, ...base, ...patch }), design: autofix({ ...DEFAULT_DESIGN, ...base, ...patch }).design }));
const ALL = [...gallery, ...free];

// ---------------------------------------------------------------- the rules
const BAD = /undefined|NaN|\bnull\b|Infinity|\[object/;
const low = (s) => String(s).toLowerCase();
const text = (rows) => low(rows.map((r) => `${r.group ?? ''} | ${r.part} | ${r.qty} | ${r.material} | ${r.spec}`).join('\n'));
const rowsOf = (tp, re) => tp.billOfMaterials.filter((r) => re.test(r.part));
const say = (rows) => low(rows.map((r) => `${r.part} | ${r.material} | ${r.spec}`).join(' || '));
const hexes = (s) => new Set(low(s).match(/#[0-9a-f]{6}/g) ?? []);

/** What the catalogue calls a value, as the parts list must name it. A list means any one of them will do. */
function labelOf(k, v) {
  if (k === 'caseMaterial') return [CASE_MATERIALS[v].name];
  if (k === 'caliber') return [CALIBERS[v].name];
  if (k === 'bezel') return [BEZELS[v].name];
  if (k === 'gem') return [GEMS[v].name];
  if (k === 'dialColor' || k === 'strapColor') return [v];
  if (k === 'caseDiameter' || k === 'lugWidth' || k === 'gemSize') return [`${v} mm`, `${v} x`];
  if (k === 'wrist') return [`${v} cm`];
  if (k === 'waterResistance') return [`${v} m`];
  if (k === 'thicknessTarget') return [`${v} mm`];
  if (k === 'dateWindow') return v ? ['date window'] : ['no date window'];
  if (k === 'bezelClicks') return [`${v} clicks`];
  return [OPTIONS[k][v]];
}
/** Choices that are not a part, a colour, a material or a size of the watch: what it is for. */
const NOT_A_PART = new Set(['purpose']);
/** Kept as text and checked by their own rules below. */
const OWN_RULE = new Set(['engraving', 'engraving2', 'engraving3', 'marks', 'markImage', 'details', 'texts', 'subdials', 'customWork', ...TINT_FIELDS]);

const summaryOf = (tp) => JSON.stringify(tp.summary.rows.map((r) => [r.label, r.value]));

/** Every failure of one design, as [rule, message]. */
function audit({ name, design, asked }) {
  const out = [], fail = (rule, message) => out.push([rule, `${name}: ${message}`]);
  const d = normalize(design), x = derive(d), tp = techPack(d), bomText = text(tp.billOfMaterials);
  const finishing = tp.finishing;

  // 1. no empty or broken cell anywhere
  for (const r of tp.billOfMaterials) for (const key of ['part', 'qty', 'material', 'spec', 'source', 'group']) { const v = String(r[key] ?? ''); if (!v.trim() || BAD.test(v)) fail('cells', `parts list row ${r.no} "${r.part}" has a bad ${key}: "${v}"`); }
  for (const r of finishing) for (const key of ['part', 'material', 'process']) { const v = String(r[key] ?? ''); if (!v.trim() || BAD.test(v)) fail('cells', `finishing row "${r.part}" has a bad ${key}: "${v}"`); }
  for (const r of tp.summary.rows) { if (!String(r.value ?? '').trim() || BAD.test(`${r.label}${r.value}`)) fail('cells', `summary row "${r.label}" is "${r.value}"`); }
  if (BAD.test(JSON.stringify([tp.dimensions, tp.assembly, tp.qualityTests, tp.risks, tp.openPoints]))) fail('cells', 'undefined, NaN or null somewhere in the sheet');
  for (const svg of Object.values(technicalDrawings(d))) if (BAD.test(svg)) fail('cells', 'undefined or NaN in a technical drawing');

  // 2. plurals
  const whole = JSON.stringify(tp);
  const ys = whole.match(/\b[a-z]*[b-df-hj-np-tv-z]ys\b/gi);
  if (ys) fail('plurals', `"${[...new Set(ys)].join('", "')}"`);
  const one = whole.match(/\b1 (rubies|emeralds|diamonds|sapphires|stones|pearls|inlays|teeth|studs|topazes|holes|screws|lines)\b/gi);
  if (one) fail('plurals', `"${[...new Set(one)].join('", "')}"`);

  // 3. every chosen value is in the parts list, in the catalogue's own words
  const drawn = renderTop(d), summary = summaryOf(tp);
  const mine = new Set(validate(d).filter((i) => i.level === 'error').map((i) => i.id));
  for (const k of Object.keys(DEFAULT_DESIGN)) {
    if (OWN_RULE.has(k) || NOT_A_PART.has(k) || d[k] === DEFAULT_DESIGN[k]) continue;
    const back = normalize({ ...d, [k]: DEFAULT_DESIGN[k] });
    if (back[k] === d[k]) continue; // the engine will not let it go back (another choice forces it)
    if (validate(back).some((i) => i.level === 'error' && !mine.has(i.id))) continue; // nor is the watch without it one that can be built, so it was not a free choice
    const tpBack = techPack(back);
    const active = renderTop(back) !== drawn || summaryOf(tpBack) !== summary;
    if (!active) continue;
    if (text(tpBack.billOfMaterials) === bomText) { fail('chosen', `${k} = ${d[k]} changes the watch but no row of the parts list`); continue; }
    if (TINT_FIELDS.some((t) => d[t] && TINTS[t].over === k)) continue; // a free colour stands in its place: naming the catalogue colour would be the contradiction (rule 4)
    const names = labelOf(k, d[k]).map(low);
    if (!names.some((n) => bomText.includes(n))) fail('chosen', `${k} = ${d[k]} is not named in the parts list ("${names[0]}")`);
  }

  // 4. colours: a freely coloured part says its colour in its own row, with the code, and no row or finishing step still says the catalogue colour it replaced
  const PART_ROW = {
    handTint: /^(hour|minute) hand/i, handTipTint: /^(hour|minute) hand/i, handLumeTint: /luminous/i, secondsTint: /seconds hand/i, markerTint: /^hour markers/i, lumeTint: /luminous/i,
    bezelTint: /^bezel/i, chapterTint: /^chapter ring$/i, caseTint: /^case middle/i, crownTint: /^crown$/i, pusherTint: /pushers/i, bridgeTint: /bridges/i, rotorTint: /rotor/i, stitchTint: /^(strap|.*leather|.*strap)$/i, liningTint: /^(strap|.*leather|.*strap)$/i, buckleTint: /^(buckle|clasp)$/i,
  };
  const FINISH_ROW = { handTint: /^hands$/i, secondsTint: /hand/i, bezelTint: /^bezel$/i, crownTint: /^crown$/i, caseTint: /^case middle/i, markerTint: /^markers$/i, chapterTint: /^chapter ring$/i, bridgeTint: /bridges/i };
  for (const k of TINT_FIELDS) {
    if (!d[k]) continue;
    const back = normalize({ ...d, [k]: '' });
    if (renderTop(back) === drawn && summaryOf(techPack(back)) === summary) continue; // a colour for a part this watch does not have
    const strapRow = k === 'stitchTint' || k === 'liningTint' ? tp.billOfMaterials.filter((r) => r.group === 'Strap' && !/spring bar|buckle|clasp/i.test(r.part)) : null;
    const rows = strapRow ?? rowsOf(tp, PART_ROW[k]);
    if (!rows.length) { fail('colours', `${TINTS[k].part} is ${d[k]} and has no row`); continue; }
    const said = say(rows);
    if (!said.includes(low(d[k]))) fail('colours', `${TINTS[k].part} is ${d[k]} (${nameOf(d[k])}); its row says: ${said.slice(0, 200)}`);
    else if (!said.includes(low(nameOf(d[k])))) fail('colours', `${TINTS[k].part} row gives the code ${d[k]} without the colour's name "${nameOf(d[k])}"`);
    const over = TINTS[k].over, old = over && OPTIONS[over]?.[d[over]];
    const clash = (s) => old && low(nameOf(d[k])) !== low(old) && new RegExp(`\\b${low(old).replace(/[^a-z ]/g, '.')}\\b`).test(s) && !/instead of|not the catalogue/.test(s);
    if (k !== 'bezelTint' || d.bezelColor !== 'metal') { if (clash(said)) fail('colours', `${TINTS[k].part} is ${nameOf(d[k])} but its row still says "${old}": ${said.slice(0, 200)}`); }
    if (FINISH_ROW[k]) {
      const f = low(finishing.filter((r) => FINISH_ROW[k].test(r.part)).map((r) => `${r.part} | ${r.material} | ${r.process}`).join(' || '));
      if (!f.includes(low(d[k]))) fail('colours', `finishing does not give ${TINTS[k].part} as ${d[k]}: ${f.slice(0, 200)}`);
      if ((k !== 'bezelTint' || d.bezelColor !== 'metal') && clash(f)) fail('colours', `finishing still says "${old}" for ${TINTS[k].part}: ${f.slice(0, 200)}`);
    }
  }
  // the dial and the strap carry their colour code in their own row, and no other colour code
  if (d.dialFinish !== 'skeleton') { const row = say(rowsOf(tp, /^dial$/i)); if (!row.includes(low(d.dialColor))) fail('colours', `the dial row does not give ${d.dialColor}`); }
  if (!['bracelet', 'milanese'].includes(d.strap)) { const row = say(tp.billOfMaterials.filter((r) => r.group === 'Strap' && !/spring bar|buckle|clasp/i.test(r.part))); if (!row.includes(low(d.strapColor))) fail('colours', `the strap row does not give ${d.strapColor}`); }
  // no colour code in the parts list that the design does not hold
  const held = hexes(JSON.stringify(d)), known = new Set([...held, ...x.details.flatMap((p) => (p.items ?? []).map((it) => low(it.colour ?? ''))), ...x.subdials.list.flatMap((p) => [p.colour, p.ring, p.print, p.hand].filter(Boolean).map(low))]);
  for (const h of hexes(bomText)) if (!known.has(h)) fail('colours', `the parts list names ${h}, which is nowhere in the design`);

  // 5. the buckle or clasp is as wide as the strap is where it meets it
  const clasp = rowsOf(tp, /^(buckle|clasp)$/i)[0];
  if (!clasp) fail('clasp', 'no buckle or clasp row');
  else {
    const w = buckleWidthOf(d), m = clasp.spec.match(/(\d+(?:\.\d+)?) mm inside width/);
    if (!m) fail('clasp', `the ${low(clasp.part)} row gives no inside width: ${clasp.spec}`);
    else if (Number(m[1]) !== w) fail('clasp', `the ${low(clasp.part)} is ${m[1]} mm inside but the strap arrives ${w} mm wide`);
    const band = tp.billOfMaterials.find((r) => r.group === 'Strap' && !/spring bar|buckle|clasp/i.test(r.part));
    const ends = band?.spec.match(/(\d+(?:\.\d+)?) mm at the (?:buckle|clasp)/);
    if (!ends) fail('clasp', `the strap row does not say how wide it is at the ${low(clasp.part)}: ${band?.spec}`);
    else if (Number(ends[1]) !== w) fail('clasp', `the strap row ends ${ends[1]} mm wide, the ${low(clasp.part)} is ${w} mm`);
    if (/same width to the clasp|same width all along/.test(low(band?.spec ?? '')) && w !== d.lugWidth) fail('clasp', `the strap row says one width all along, and the clasp is ${w} mm on a ${d.lugWidth} mm strap`);
    if (!clasp.spec.includes(`${buckleOf(d).grams} g`)) fail('clasp', `the ${low(clasp.part)} row does not give its weight (${buckleOf(d).grams} g)`);
    if (claspOf(d) !== 'pin' && /holes|pointed tip|round tip|square tip/.test(bomText.split('\n').filter((l) => l.startsWith('strap')).join(' ')) && ['bracelet', 'milanese'].includes(d.strap)) fail('clasp', 'a metal band is given pin holes or a strap tip');
    const dimW = tp.dimensions.find((v) => v.label === 'Width at buckle' || v.label === 'Width at clasp');
    if (dimW && dimW.value !== w) fail('clasp', `dimension "${dimW.label}" is ${dimW.value}, the strap arrives ${w} mm wide`);
  }

  // 6. the client's words, exactly
  const lines = [d.engraving, d.engraving2, d.engraving3].filter(Boolean);
  if (lines.length) {
    const rows = rowsOf(tp, /engraving/i).filter((r) => /back/i.test(r.part));
    if (!rows.length) fail('words', 'words on the back have no row in the parts list');
    for (const l of lines) if (!rows.some((r) => r.spec.includes(`\u201c${l}\u201d`))) fail('words', `the back engraving row does not carry \u201c${l}\u201d exactly`);
    if (rows.length && !rows.some((r) => low(r.spec).includes(low(OPTIONS.engravingFont[d.engravingFont])))) fail('words', `the back engraving row does not name the lettering (${OPTIONS.engravingFont[d.engravingFont]})`);
    if (rows.length && !rows.some((r) => /mm tall|does not fit/i.test(r.spec))) fail('words', 'the back engraving row gives no letter height');
    if (!x.personal.back.ok && !rows.some((r) => /does not fit/i.test(r.spec))) fail('words', 'the words do not fit the back and the row does not say so');
    if (!x.personal.back.ok && tp.buildable) fail('words', 'the words do not fit the back and the sheet reports nothing to solve');
  }
  x.personal.marks.forEach((p, i) => {
    const rows = rowsOf(tp, new RegExp(`^(client.s )?mark ${i + 1}\\b`, 'i'));
    if (!rows.length) return fail('words', `mark ${i + 1} has no row in the parts list`);
    const s = rows[0].spec;
    if (p.kind === 'text' && !s.includes(`\u201c${p.text}\u201d`)) fail('words', `mark ${i + 1} row does not carry \u201c${p.text}\u201d exactly: ${s}`);
    if (p.kind === 'symbol' && !low(s).includes(low(SYMBOLS[p.symbol].name))) fail('words', `mark ${i + 1} row does not name the ${SYMBOLS[p.symbol].name}`);
    if (p.ok && !/engraved|printed|applied|cut|enamel|glass/i.test(s)) fail('words', `mark ${i + 1} row does not say how it is made`);
    if (p.ok && !/mm/.test(s)) fail('words', `mark ${i + 1} row gives no size`);
    if (!p.ok && !/does not fit|cannot/i.test(s)) fail('words', `mark ${i + 1} cannot be placed and its row does not say so`);
  });
  if (d.customWork && !tp.billOfMaterials.some((r) => r.spec.includes(d.customWork))) fail('words', 'the bespoke request is not in the parts list word for word');
  for (const [id, said] of Object.entries(d.texts ? JSON.parse(d.texts) : {})) {
    const rows = rowsOf(tp, /printing|text|lettering/i);
    if (said && !rows.some((r) => r.spec.includes(`\u201c${said}\u201d`))) fail('words', `the edited line ${id} (\u201c${said}\u201d) is not in the parts list`);
    if (!said && !rows.some((r) => /left off/i.test(r.spec))) fail('words', `the line ${id} was removed and the parts list does not say so`);
  }

  // 7. every placed detail is a row with what a watchmaker needs to quote it
  for (const p of x.details) {
    const rows = rowsOf(tp, new RegExp(`\\bdetail ${p.index + 1}\\b`, 'i')); // its own row; stones or figures standing at the hours are the "Hour markers" row
    if (!rows.length) { fail('details', `detail ${p.index + 1} (${p.kind}, ${p.host}) has no row in the parts list`); continue; }
    const r = rows[0], s = low(`${r.part} | ${r.material} | ${r.spec}`);
    if (['inlay', 'stones'].includes(p.kind)) {
      if (p.n && String(r.qty) !== String(p.n)) fail('details', `detail ${p.index + 1}: ${p.n} are drawn, the row orders ${r.qty}`);
      if (p.sizeMm && !s.includes(`${p.sizeMm} mm`)) fail('details', `detail ${p.index + 1}: the row does not give the size (${p.sizeMm} mm)`);
      for (const h of new Set(p.items.map((it) => low(it.colour)).slice(0, 8))) if (!s.includes(h)) fail('details', `detail ${p.index + 1}: the row does not give the colour ${h}`);
    }
    if (p.kind === 'stones') {
      const st = stoneOf(p.material);
      if (!s.includes(low(st.free ? p.material : st.name))) fail('details', `detail ${p.index + 1}: the row does not name the stone (${st.name})`);
      if (!/round brilliant|baguette|princess/.test(s)) fail('details', `detail ${p.index + 1}: the row does not give the cut`);
      if (!/natural|laboratory|lab-grown|imitation|glass|cultured|to be agreed/.test(s)) fail('details', `detail ${p.index + 1}: the row does not say natural or laboratory-grown (or that it is still to be agreed)`);
    }
    if (p.kind === 'inlay') {
      if (!s.includes(low(inlayOf(p.material).said || 'enamel'))) fail('details', `detail ${p.index + 1}: the row does not name the inlay material`);
      if (!s.includes(low(INLAY_SHAPES[p.shape]))) fail('details', `detail ${p.index + 1}: the row does not name the shape (${INLAY_SHAPES[p.shape]})`);
    }
    if (p.kind === 'text' && !r.spec.includes(`\u201c${p.text}\u201d`)) fail('details', `detail ${p.index + 1}: the row does not carry \u201c${p.text}\u201d exactly`);
    if (p.kind === 'custom' && !r.spec.includes(p.text)) fail('details', `detail ${p.index + 1}: the row does not carry the client's words`);
    if (['figure', 'stripe', 'sector', 'text'].includes(p.kind) && p.colour && !s.includes(low(p.colour))) fail('details', `detail ${p.index + 1}: the row does not give the colour ${p.colour}`);
    if (!p.ok && !/does not fit|cannot/.test(s)) fail('details', `detail ${p.index + 1} cannot be made as placed and the row does not say so`);
  }
  // a stone or inlay set where another part is: that part's own row says so
  for (const p of x.details) {
    if (p.host === 'crown' && ['stones', 'inlay'].includes(p.kind)) {
      const crown = say(rowsOf(tp, /^crown$/i)), fin = low(finishing.filter((r) => r.part === 'Crown').map((r) => r.process).join(' '));
      const word = p.kind === 'stones' ? low(stoneOf(p.material).free ? p.material : stoneOf(p.material).name) : low(inlayOf(p.material).said || 'enamel');
      if (!crown.includes(word)) fail('details', `a ${word} is set in the crown and the crown row does not say so`);
      if (!fin.includes(word)) fail('details', `a ${word} is set in the crown and finishing describes a plain crown`);
    }
    if (p.host === 'markers' && p.n) {
      const taken = new Set(p.items.map((it) => it.hour));
      for (const r of rowsOf(tp, /^hour markers \(/i)) { const at = (r.spec.match(/at hours ([\d, ]+)/i)?.[1] ?? '').split(',').map((h) => Number(h.trim())).filter(Boolean); const both = at.filter((h) => taken.has(h)); if (both.length) fail('details', `hours ${both.join(', ')} carry a ${p.kind === 'stones' ? 'stone' : 'figure'} in the drawing and a catalogue marker in the parts list`); }
      if (p.kind === 'stones' && !/stone|diamond|ruby|sapphire|emerald/i.test(say(rowsOf(tp, /^hour markers/i)))) fail('details', 'stones stand at the hours and no "Hour markers" row names them');
    }
  }

  // 8. catalogue stones: the stone, how many, how big, the grade and the paper
  if (x.gemCount || (x.dialStones && ['indices', 'pave'].includes(d.gemSetting))) {
    const rows = tp.billOfMaterials.filter((r) => r.group === 'Stones' && !/^detail/i.test(r.part)), s = say(rows);
    if (!rows.length) fail('stones', 'stones are chosen and the parts list has no stone row');
    else {
      if (!s.includes(low(GEMS[d.gem].name))) fail('stones', `the stone rows do not name ${GEMS[d.gem].name}`);
      if (!s.includes(`${d.gemSize} mm`)) fail('stones', `the stone rows do not give ${d.gemSize} mm`);
      if (!s.includes(low(OPTIONS.gemGrade[d.gemGrade]))) fail('stones', `the stone rows do not give the grade (${OPTIONS.gemGrade[d.gemGrade]})`);
      if (!s.includes(low(OPTIONS.gemCertificate[d.gemCertificate]))) fail('stones', `the stone rows do not say "${OPTIONS.gemCertificate[d.gemCertificate]}"`);
      if (!/round|baguette/.test(s)) fail('stones', 'the stone rows do not give the cut');
    }
  }

  // 9. hour markers: twelve places, each taken once
  {
    const rows = rowsOf(tp, /^hour markers/i), seen = new Map();
    for (const r of rows) for (const h of (r.spec.match(/at hours? ([\d, ]+)/i)?.[1] ?? '').split(',').map((v) => Number(v.trim())).filter(Boolean)) { if (seen.has(h)) fail('markers', `hour ${h} is in two marker rows ("${seen.get(h)}" and "${r.part}")`); seen.set(h, r.part); }
    for (const r of rows) if (Number.isFinite(Number(r.qty)) && r.spec.match(/at hours? ([\d, ]+)/i) && Number(r.qty) !== r.spec.match(/at hours? ([\d, ]+)/i)[1].split(',').filter((v) => v.trim()).length) fail('markers', `"${r.part}" orders ${r.qty} and lists ${r.spec.match(/at hours? ([\d, ]+)/i)[1]}`);
  }

  // 10. every small dial is a row
  for (const p of x.subdials.list) if (!tp.billOfMaterials.some((r) => /^small dial/i.test(r.part) && r.spec.includes(`Diameter ${p.mm} mm`))) fail('small dials', `a ${p.mm} mm small dial has no row`);

  // 11. weight: stated, a sum of its parts, and said to be an estimate
  {
    const row = tp.summary.rows.find((r) => /weight/i.test(r.label)), v = row?.value ?? '';
    const total = Number(v.match(/about (\d+) g/i)?.[1]), parts = [...v.matchAll(/(head|strap|bracelet|mesh|band|buckle|clasp)[^.;:,]*? about (\d+) g/gi)].map((m) => Number(m[2]));
    if (!row || !Number.isFinite(total)) fail('weight', `no weight in the summary: ${v}`);
    else {
      if (parts.length < 2) fail('weight', `the weight is not broken down into head and band: ${v}`);
      else if (Math.abs(parts.reduce((a, b) => a + b, 0) - total) > 2) fail('weight', `the parts (${parts.join(' + ')}) do not add up to ${total} g`);
      if (!/estimate/i.test(v)) fail('weight', 'the weight is not marked as an estimate');
      if (total < 15 || total > 450) fail('weight', `${total} g is not a wristwatch`);
      if (/like a steel watch on leather \(about 80 g\)/.test(v) && total > 100) fail('weight', `${total} g is compared with an 80 g watch`);
    }
  }

  // 12. the sheet does not argue with itself
  if (tp.risks.some((r) => /no overlap beyond/.test(r.message))) fail('contradiction', 'the dial blank is smaller than the opening it must cover');
  if (/same width to the clasp/.test(bomText) && buckleWidthOf(d) !== d.lugWidth) fail('contradiction', 'bracelet "same width to the clasp" with a narrower clasp');
  if (/\(\w+ \(/.test(whole.match(/\b(\w+) \(\1 \(/)?.[0] ?? '')) fail('contradiction', 'a colour is named twice ("orange (orange (...")');
  if (claspOf(d) !== 'pin' && tp.summary.rows.some((r) => r.label === 'Strap details' && /holes/.test(r.value) && !/holes[^;]* for the clasp/.test(r.value))) fail('contradiction', `a ${low(OPTIONS.clasp[claspOf(d)])} with buckle holes in the strap and no word that they take the clasp's pin`);
  if (d.dialFinish === 'skeleton' && /fit feet through the dial/.test(low(JSON.stringify(finishing)))) fail('contradiction', 'markers fixed through a dial that a skeleton does not have');
  if (asked) {
    // what the engine had to change is not hidden: the words the client wrote are still all there
    const wrote = [asked.engraving, asked.engraving2, asked.engraving3].filter(Boolean).join(' '), kept = lines.join(' ');
    if (wrote && wrote !== kept) fail('words', `the engine shortened the client's words from \u201c${wrote}\u201d to \u201c${kept}\u201d`);
    if (readMarks(asked.marks).length !== readMarks(d.marks).length) fail('words', 'a mark the client placed was dropped');
    if (readDetails(asked.details).length !== readDetails(d.details).length) fail('details', 'a detail the client placed was dropped');
  }
  return out;
}

const failures = ALL.flatMap(audit);
const byRule = failures.reduce((m, [rule, msg]) => m.set(rule, [...(m.get(rule) ?? []), msg]), new Map());
if (process.env.SWEEP_REPORT) {
  console.log(`SWEEP: ${ALL.length} designs (${gallery.length} gallery, ${free.length} free), ${failures.length} failures in ${new Set(failures.map(([, m]) => m.split(':').slice(0, 2).join(':'))).size} designs`);
  for (const [rule, list] of byRule) { console.log(`  ${rule}: ${list.length}`); if (process.env.SWEEP_REPORT !== 'count') for (const m of list) console.log(`      ${m}`); }
}

test('sweep: the gallery is 52 designs and the free set about forty', () => {
  assert.equal(gallery.length, 52);
  assert.ok(free.length >= 40, `${free.length} free designs`);
});

for (const rule of ['cells', 'plurals', 'chosen', 'colours', 'clasp', 'words', 'details', 'stones', 'markers', 'small dials', 'weight', 'contradiction']) {
  test(`sweep: ${rule} (${ALL.length} designs)`, () => {
    const list = byRule.get(rule) ?? [];
    assert.equal(list.length, 0, `${list.length} failure${list.length === 1 ? '' : 's'}:\n${list.slice(0, 12).join('\n')}`);
  });
}

test('sweep: a band weighs what it is: narrow mesh on a small watch is light, a wide steel bracelet is not', () => {
  const grams = (d) => Number(techPack(d).summary.rows.find((r) => /weight/i.test(r.label)).value.match(/about (\d+) g/i)[1]);
  const small = grams(free.find((f) => /12 mm mesh/.test(f.name)).design), wide = grams(free.find((f) => /24 mm bracelet/.test(f.name)).design);
  assert.ok(small < 60, `a 28 mm quartz watch on 12 mm mesh: ${small} g`);
  assert.ok(wide > 120, `a 45 mm steel diver on a 24 mm bracelet: ${wide} g`);
  const gold = normalize({ ...DEFAULT_DESIGN, ...DRESS, buckleMetal: 'gold-yellow', clasp: 'folding' }), steel = normalize({ ...DEFAULT_DESIGN, ...DRESS, clasp: 'folding' });
  assert.equal(grams(gold) - grams(steel), buckleOf(gold).grams - buckleOf(steel).grams, 'a gold clasp adds its own weight');
});

test('sweep: the long dedication the tester wrote is on the sheet word for word, or the sheet says it does not fit', () => {
  for (const base of [DRESS, { ...DIVER, strap: 'rubber' }, SMALL]) {
    const asked = normalize({ ...DEFAULT_DESIGN, ...base, engraving: LONG.slice(0, 59).trim(), engraving2: LONG.slice(59, 112).trim(), engraving3: LONG.slice(112).trim() });
    const d = autofix(asked).design, tp = techPack(d), x = derive(d);
    const rows = tp.billOfMaterials.filter((r) => /engraving/i.test(r.part) && /back/i.test(r.part));
    const carried = rows.map((r) => r.spec).join(' ');
    for (const word of LONG.split(' ')) assert.ok(carried.includes(word), `${d.caseDiameter} mm: "${word}" is not on the sheet`);
    if (!x.personal.back.ok) { assert.match(carried, /does not fit/i); assert.equal(tp.buildable, false); }
  }
});
