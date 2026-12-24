import test from 'node:test';
import assert from 'node:assert/strict';
import { techPack, technicalDrawings, FROM_DRAWING, SOURCE_LEGEND } from '../public/js/techpack.js';
import { PRESETS, DEFAULT_DESIGN, OPTIONS, CALIBERS, CASE_MATERIALS, BEZELS, GEMS, GEM_SIZES, LUG_WIDTHS, WR, RANGES, DIAL_ART } from '../public/js/catalog.js';
import { autofix, derive, isBuildable } from '../public/js/engine.js';

const BAD = /undefined|NaN|\bnull\b|Infinity|\[object/;
const SECTIONS = ['billOfMaterials', 'dimensions', 'finishing', 'assembly', 'qualityTests', 'risks', 'openPoints'];

/** Seeded, so a failure can be reproduced. */
let seed = 12345;
const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const pick = (list) => list[Math.floor(rnd() * list.length)];
const step = ([min, max, s]) => min + s * Math.floor(rnd() * ((max - min) / s + 1));

function randomDesign() {
  const d = Object.fromEntries(Object.entries(OPTIONS).map(([k, v]) => [k, pick(Object.keys(v))]));
  return {
    ...DEFAULT_DESIGN, ...d,
    caliber: pick(Object.keys(CALIBERS)), caseMaterial: pick(Object.keys(CASE_MATERIALS)), bezel: pick(Object.keys(BEZELS)), gem: pick(Object.keys(GEMS)),
    gemSize: pick(GEM_SIZES), lugWidth: pick(LUG_WIDTHS), waterResistance: Number(pick(Object.keys(WR))),
    caseDiameter: step(RANGES.caseDiameter), wrist: step(RANGES.wrist), dateWindow: rnd() > 0.5, engraving: rnd() > 0.5 ? 'For A & B <3 "always"' : '',
    customWork: rnd() > 0.7 ? 'My own symbol at 6' : '',
  };
}

function check(design) {
  const pack = techPack(design, { title: 'Test', notes: 'Notes' });
  const drawings = technicalDrawings(design);
  assert.doesNotMatch(JSON.stringify(pack), BAD);
  for (const key of SECTIONS) assert.ok(pack[key].length > 0, key);
  for (const v of pack.dimensions) {
    assert.ok(Object.hasOwn(SOURCE_LEGEND, v.source), v.label);
    if (v.source === 'drawing') assert.equal(v.value, FROM_DRAWING);
    // Negative clearance is a real answer for a movement that does not fit, and must come with a blocker.
    else assert.ok(Number.isFinite(v.value) && (v.value >= 0 || (v.label.startsWith('Radial space') && !pack.buildable)), `${v.label}: ${v.value} ${JSON.stringify(design)}`);
  }
  assert.deepEqual(Object.keys(drawings), ['front', 'side', 'caseback', 'dial']);
  for (const svg of Object.values(drawings)) {
    assert.doesNotMatch(svg, BAD);
    assert.match(svg, /^<svg [^>]*viewBox=.*<\/svg>$/s);
    assert.doesNotMatch(svg, /(width|height|\br)="-/);
  }
  return pack;
}

test('every preset gives a complete dossier and drawings', () => {
  for (const preset of Object.values(PRESETS)) {
    const pack = check(autofix({ ...DEFAULT_DESIGN, ...preset.patch }).design);
    assert.equal(pack.buildable, true);
  }
});

test('random autofixed designs never produce undefined or NaN', () => {
  let built = 0;
  for (let i = 0; i < 600; i += 1) {
    const { design } = autofix(randomDesign());
    const pack = check(design);
    assert.equal(pack.buildable, isBuildable(design));
    if (pack.buildable) built += 1;
  }
  assert.ok(built > 300);
});

test('raw and junk input does not throw', () => {
  for (const input of [undefined, null, {}, 'x', { caliber: 'nope', caseDiameter: -5 }, { caseDiameter: 28, caliber: 'eta-6497-1' }]) check(input);
  assert.equal(techPack({ caseDiameter: 28, caliber: 'eta-6497-1' }).buildable, false);
});

test('dimensions agree with the engine and facts the catalogue lacks are not invented', () => {
  const design = autofix({ ...DEFAULT_DESIGN, ...PRESETS.travel.patch }).design;
  const pack = techPack(design);
  const dim = (label) => pack.dimensions.find((v) => v.label === label);
  assert.equal(dim('Total thickness').value, derive(design).thickness);
  assert.equal(dim('Total thickness').source, 'engine');
  for (const label of ['Stem height (crown tube axis)', 'Stem thread size', 'GMT hand fitting hole', 'Dial feet: number, position and diameter']) assert.equal(dim(label).value, FROM_DRAWING, label);
  assert.equal(dim('Hour hand fitting hole').value, 1.5);
  const eta = techPack(autofix({ ...DEFAULT_DESIGN, caliber: 'eta-6497-1', caseDiameter: 44, dateWindow: false }).design);
  assert.equal(eta.dimensions.find((v) => v.label === 'Minute hand fitting hole').source, 'drawing');
});

test('the bill of materials follows the design', () => {
  const parts = (patch) => techPack(autofix({ ...DEFAULT_DESIGN, ...patch }).design).billOfMaterials.map((r) => r.part).join('|');
  for (const part of ['movement', 'Case middle', 'Bezel', 'Crystal gasket', 'Caseback gasket', 'Crown tube', 'Stem', 'Dial feet', 'Hour hand', 'spacer ring', 'Spring bars', 'Buckle']) assert.match(parts(PRESETS.dress.patch), new RegExp(part, 'i'));
  assert.match(parts(PRESETS.chrono.patch), /pushers/);
  assert.match(parts({ caliber: 'miyota-2035', dateWindow: false }), /Battery/);
  assert.match(parts({ caseShape: 'square', waterResistance: 50 }), /Caseback screws/);
  const gem = techPack(autofix({ ...DEFAULT_DESIGN, bezel: 'gemset', gem: 'ruby' }).design);
  assert.equal(gem.billOfMaterials.find((r) => r.group === 'Stones').qty, derive(gem.design).gemCount);
});

test('user text is escaped in drawings and control characters are removed', () => {
  const svg = technicalDrawings({ ...DEFAULT_DESIGN, engraving: '<script>&"\u0001\ud800' }).caseback;
  assert.doesNotMatch(svg, /<script|\u0001|\ud800/);
  assert.match(svg, /&#60;script&#62;&#38;&#34;/);
  const pack = techPack(DEFAULT_DESIGN, { title: 'My\u0000 watch', notes: 'n'.repeat(9000) });
  assert.equal(pack.title, 'My watch');
  assert.equal(pack.summary.notes.length, 2000);
});

test('skeleton, crown position, Hebrew numerals and bespoke work reach the sheet and drawings', () => {
  const skeleton = autofix({ ...DEFAULT_DESIGN, caliber: 'peseux-7001', dialFinish: 'skeleton', crownPosition: '12', dateWindow: false }).design;
  const pack = check(skeleton);
  assert.match(pack.assembly.map((s) => s.title).join('|'), /Openwork the movement/);
  assert.doesNotMatch(pack.billOfMaterials.map((r) => r.part).join('|'), /Dial feet/);
  // Small seconds at 6 with the crown at 3 moves to 3 when the movement is turned for a crown at 12.
  assert.match(pack.billOfMaterials.find((r) => r.part === 'Small seconds hand').spec, /at 3 o'clock/);
  assert.match(technicalDrawings(skeleton).front, /crown [\d.]+ \(P\) at 12/);

  const bespoke = { ...DEFAULT_DESIGN, markers: 'hebrew', dateWindow: false, customWork: 'A <b>star</b> at 6' };
  const hebrew = check(bespoke);
  assert.match(hebrew.billOfMaterials.find((r) => r.part.startsWith('Hour markers')).spec, /\u05d9\u05d1, \u05d0, \u05d1/);
  assert.equal(hebrew.summary.rows[0].value, 'A <b>star</b> at 6');
  assert.ok(hebrew.openPoints[0].includes('confirm method and price'));
  assert.ok(hebrew.assembly.some((s) => s.detail.includes('<b>star</b>')));
  assert.match(technicalDrawings(bespoke).dial, /\u05d9\u05d1/);
});

test('a catalogue value with no written process cannot crash the sheet', () => {
  const keys = ['dialFinish', 'dialArt', 'dialLayout', 'caseFinish', 'coating', 'lugStyle', 'crownStyle', 'crownPosition', 'markers', 'markerColor', 'handStyle', 'handColor', 'strap', 'stitching', 'gemSetting', 'engravingMotif', 'engravingOn', 'bridgeStyle', 'bridgeFinish', 'bridgeColor', 'chapterRing', 'chapterColor'];
  for (const key of keys) {
    OPTIONS[key].zzz = 'Future option';
    if (key === 'dialArt') DIAL_ART.guilloche.push('zzz');
    try {
      const base = { ...DEFAULT_DESIGN, gem: 'ruby', engravingMotif: 'scroll', [key]: 'zzz' };
      if (key === 'dialArt') base.dialFinish = 'guilloche';
      if (key.startsWith('bridge') || key.startsWith('chapter')) Object.assign(base, { dialFinish: 'skeleton', caliber: 'peseux-7001', dateWindow: false });
      const pack = check(base);
      if (!['coating', 'chapterColor'].includes(key)) assert.ok(pack.openPoints.some((p) => p.startsWith('No written process')), key);
    } finally {
      delete OPTIONS[key].zzz;
      if (key === 'dialArt') DIAL_ART.guilloche.pop();
    }
  }
});
