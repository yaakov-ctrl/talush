import test from 'node:test';
import assert from 'node:assert/strict';
import { normalize, derive, validate, autofix, isBuildable, settle, openQuestions } from '../public/js/engine.js';
import { CALIBERS, CASE_MATERIALS, BEZELS, PRESETS, DEFAULT_DESIGN, OPTIONS, WR, GEMS } from '../public/js/catalog.js';
import { renderTop, renderSide } from '../public/js/render.js';
import { sketch, alternatives, readReply, PARTS, applyLocks, productionRoute } from '../public/js/designer.js';

const ids = (d) => validate(d).filter((i) => i.level === 'error').map((i) => i.id);

test('default and every preset are buildable', () => {
  assert.deepEqual(ids(DEFAULT_DESIGN), []);
  for (const [name, p] of Object.entries(PRESETS)) assert.deepEqual(ids({ ...DEFAULT_DESIGN, ...p.patch }), [], name);
});

test('impossible choices are rejected', () => {
  assert.ok(ids({ caliber: 'eta-6497-1', caseDiameter: 38, dateWindow: false }).includes('movement-fit'));
  assert.ok(ids({ caliber: 'miyota-9039', dateWindow: true }).includes('no-date'));
  assert.ok(ids({ waterResistance: 200, crown: 'push-pull' }).includes('crown-200'));
  assert.ok(ids({ crystal: 'acrylic', waterResistance: 200 }).includes('acrylic-depth'));
  // A coating on bronze is unusual, not impossible: flagged for the specialist, never undone.
  assert.equal(validate({ caseMaterial: 'bronze', coating: 'dlc-black' }).find((i) => i.id === 'coating').level, 'warn');
  assert.ok(ids({ caliber: 'miyota-2035', dateWindow: false, dialFinish: 'skeleton' }).includes('skeleton-caliber'));
  assert.ok(ids({ caseMaterial: 'ceramic', caseFinish: 'polished', bezel: 'gemset', gem: 'diamond' }).includes('gem-metal'));
  assert.ok(ids({ gem: 'diamond', bezel: 'smooth' }).includes('gem-bezel'));
});

test('autofix always ends buildable, across many random designs', () => {
  let seed = 1;
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const pick = (list) => list[Math.floor(rnd() * list.length)];
  for (let i = 0; i < 5000; i++) {
    const d = {
      ...Object.fromEntries(Object.entries(OPTIONS).map(([k, m]) => [k, pick(Object.keys(m))])),
      caliber: pick(Object.keys(CALIBERS)), caseMaterial: pick(Object.keys(CASE_MATERIALS)),
      bezel: pick(Object.keys(BEZELS)), gem: pick(Object.keys(GEMS)), waterResistance: pick(Object.keys(WR)),
      caseDiameter: 28 + rnd() * 18, dateWindow: rnd() > 0.5,
    };
    // what has one answer is fixed; where two parts meet and there are several ways out, the question stays open until someone chooses
    const open = autofix(d).design;
    assert.deepEqual(validate(open).filter((i) => i.level === 'error' && !i.ways).map((i) => i.id), [], JSON.stringify(d));
    assert.equal(isBuildable(open), openQuestions(open).length === 0);
    const { design } = settle(d);
    assert.ok(isBuildable(design), `${JSON.stringify(d)} -> ${ids(design)}`);
    const svg = renderTop(design) + renderSide(design);
    assert.ok(!/NaN|undefined/.test(svg), JSON.stringify(design));
  }
});

test('thickness is derived and grows with depth rating', () => {
  const shallow = derive({ waterResistance: 30 }).thickness;
  const deep = derive({ waterResistance: 200 }).thickness;
  assert.ok(deep > shallow);
});

test('normalize drops unknown values and unsafe strings', () => {
  const d = normalize({ caliber: '__proto__', dialColor: '"><script>', caseDiameter: 'x', extra: 1, lugWidth: 17 });
  assert.equal(d.caliber, DEFAULT_DESIGN.caliber);
  assert.equal(d.dialColor, DEFAULT_DESIGN.dialColor);
  assert.equal(d.caseDiameter, DEFAULT_DESIGN.caseDiameter);
  assert.equal(d.lugWidth, DEFAULT_DESIGN.lugWidth);
  assert.equal('extra' in d, false);
});

test('shaped cases are held to their sealing limits', () => {
  assert.ok(ids({ caseShape: 'rectangular', waterResistance: 200 }).includes('shape-depth'));
  assert.ok(ids({ caseShape: 'square', bezel: 'dive', waterResistance: 50 }).includes('shape-bezel'));
});

test('the offline sketch reader honours explicit wishes and always proposes buildable watches', () => {
  const { options } = sketch({ brief: 'a rectangular rose gold watch with a green dial' });
  assert.equal(options.length, 3);
  for (const o of options) {
    assert.ok(isBuildable(o.design));
    assert.equal(o.design.caseShape, 'rectangular');
    assert.equal(o.design.dialColor, '#20452f');
  }
  // "Rose gold" with no budget is the look: gold-tone on steel, with solid 18K rose gold as the top level when levels are asked for.
  assert.equal(options[0].design.caseMaterial, 'steel-316l');
  assert.equal(options[0].design.coating, 'pvd-rose'); // the dress watch is rose gold, so its gold look is the rose-tone coating
  // a first brief is three ideas, never three prices; the levels come when they are asked for
  assert.ok(options.every((o) => !o.tier && o.design.coating === 'pvd-rose'));
  assert.equal(sketch({ brief: 'a rectangular rose gold watch with a green dial at three levels' }).options.find((o) => o.tier.level === 3).design.caseMaterial, 'gold-rose');
});

test('part alternatives are buildable for every signature', () => {
  for (const p of Object.values(PRESETS)) for (const part of Object.keys(PARTS)) {
    for (const o of alternatives(part, { ...DEFAULT_DESIGN, ...p.patch }).options) assert.ok(isBuildable(o.design), `${p.label} ${part}`);
  }
});

test('a malformed model reply is rejected', () => {
  assert.throws(() => readReply({ message: 'x' }, DEFAULT_DESIGN));
});

test('locked parts survive a new round of proposals', () => {
  const base = normalize({ dialColor: '#0f4d3a', strap: 'alligator' });
  const out = applyLocks(sketch({ brief: 'make it black with a rubber strap', current: base }), base, ['Dial', 'Strap', '__proto__']);
  for (const o of out.options) { assert.equal(o.design.dialColor, '#0f4d3a'); assert.equal(o.design.strap, 'alligator'); assert.ok(isBuildable(o.design)); }
});

test('production route is honest about specialist work', () => {
  assert.equal(productionRoute({ caseMaterial: 'ceramic' }).name, 'Specialist crafts');
  assert.equal(productionRoute({}).name, 'Existing case, bespoke face');
  assert.equal(productionRoute({ caseShape: 'tonneau' }).name, 'Made-to-order case');
});
