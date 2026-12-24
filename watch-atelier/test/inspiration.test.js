import { test } from 'node:test';
import assert from 'node:assert/strict';
import { INSPIRATION, MOODS, filterInspiration, inspirationDesign } from '../public/js/inspiration.js';
import { CALIBERS, CASE_MATERIALS, BEZELS, GEMS, WR, OPTIONS, SHAPES, DIAL_COLORS, STRAP_COLORS, LUG_WIDTHS, GEM_SIZES, DEFAULT_DESIGN, PRESETS } from '../public/js/catalog.js';
import { validate, autofix, normalize, OTHER_HOUSES } from '../public/js/engine.js';
import { renderTop, renderSide } from '../public/js/render.js';

test('forty or more entries with unique ids, names, stories and watches', () => {
  assert.ok(INSPIRATION.length >= 40);
  for (const key of ['id', 'name', 'story']) assert.equal(new Set(INSPIRATION.map((e) => e[key])).size, INSPIRATION.length, key);
  assert.equal(new Set(INSPIRATION.map((e) => JSON.stringify(e.patch))).size, INSPIRATION.length);
  for (const e of INSPIRATION) {
    assert.match(e.id, /^[a-z0-9-]+$/);
    assert.ok(Object.hasOwn(MOODS, e.mood), e.id);
    assert.ok(e.tags.length >= 3, e.id);
    assert.doesNotMatch(`${e.name} ${e.story} ${e.tags.join(' ')}`, OTHER_HOUSES);
  }
});

test('any two entries differ in at least four visible choices', () => {
  const seen = ['caseShape', 'caseMaterial', 'coating', 'caseDiameter', 'bezel', 'bezelColor', 'gem', 'dialColor', 'dialFinish', 'markers', 'handStyle', 'handColor', 'strap', 'strapColor'];
  INSPIRATION.forEach((a, i) => INSPIRATION.slice(i + 1).forEach((b) => {
    assert.ok(seen.filter((k) => a.patch[k] !== b.patch[k]).length >= 4, `${a.id} is too close to ${b.id}`);
  }));
});

test('every mood, shape and case material is represented', () => {
  const used = (pick) => new Set(INSPIRATION.map(pick));
  for (const mood of Object.keys(MOODS)) assert.ok(filterInspiration({ mood }).length >= 4, mood);
  assert.equal(used((e) => e.patch.caseShape).size, Object.keys(SHAPES).length);
  assert.equal(used((e) => e.patch.caseMaterial).size, Object.keys(CASE_MATERIALS).length);
  assert.equal(used((e) => e.patch.dialColor).size, DIAL_COLORS.length);
  assert.equal(used((e) => e.patch.strapColor).size, STRAP_COLORS.length);
});

test('patches use only catalogue values', () => {
  const maps = { ...OPTIONS, caliber: CALIBERS, caseMaterial: CASE_MATERIALS, bezel: BEZELS, gem: GEMS };
  for (const e of INSPIRATION) {
    const d = e.patch;
    for (const key of Object.keys(d)) assert.ok(Object.hasOwn(DEFAULT_DESIGN, key), `${e.id} ${key}`);
    for (const [key, map] of Object.entries(maps)) assert.ok(Object.hasOwn(map, d[key]), `${e.id} ${key}=${d[key]}`);
    assert.ok(Object.hasOwn(WR, d.waterResistance), e.id);
    assert.ok(DIAL_COLORS.includes(d.dialColor), e.id);
    assert.ok(STRAP_COLORS.includes(d.strapColor), e.id);
    assert.ok(LUG_WIDTHS.includes(d.lugWidth), e.id);
    assert.ok(GEM_SIZES.includes(d.gemSize), e.id);
  }
});

test('every entry is buildable as drawn: no errors, nothing for autofix or normalize to change', () => {
  for (const e of INSPIRATION) {
    const design = inspirationDesign(e);
    assert.deepEqual(design, { ...DEFAULT_DESIGN, ...e.patch }, e.id);
    assert.deepEqual(validate(design).filter((i) => i.level === 'error'), [], e.id);
    const fixed = autofix(design);
    assert.deepEqual(fixed.applied, [], e.id);
    assert.deepEqual(fixed.design, design, e.id);
    // the only warning allowed is the unavoidable one for specialist materials
    assert.deepEqual(validate(design).filter((i) => i.level === 'warn' && i.id !== 'specialist').map((i) => i.id), [], e.id);
    assert.ok(!/NaN|undefined/.test(renderTop(design) + renderSide(design)), e.id);
  }
});

test('an entry gives the same watch over any design, keeping wrist and engraving', () => {
  const base = normalize({ ...DEFAULT_DESIGN, ...PRESETS.dive.patch, wrist: 18, engraving: 'For A.' });
  for (const e of INSPIRATION) {
    const d = inspirationDesign(e, base);
    assert.deepEqual(d, { ...inspirationDesign(e), wrist: 18, engraving: 'For A.' }, e.id);
  }
});

test('filter and search', () => {
  assert.equal(filterInspiration().length, INSPIRATION.length);
  assert.equal(filterInspiration({ query: '  ', mood: 'all', shape: '' }).length, INSPIRATION.length);
  assert.ok(filterInspiration({ query: 'BRONZE green' }).some((e) => e.id === 'kelp-cathedral'));
  assert.ok(filterInspiration({ query: 'guilloche' }).length > 0, 'accents are optional');
  assert.ok(filterInspiration({ query: 'ruby' }).every((e) => e.patch.gem === 'ruby'));
  assert.ok(filterInspiration({ shape: 'tonneau', mood: 'deco' }).every((e) => e.patch.caseShape === 'tonneau' && e.mood === 'deco'));
  assert.ok(filterInspiration({ material: 'platinum' }).length >= 2);
  assert.deepEqual(filterInspiration({ query: 'zzzz' }), []);
  assert.deepEqual(filterInspiration({ query: '<script>' }), []);
});
