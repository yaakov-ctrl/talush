import test from 'node:test';
import assert from 'node:assert/strict';
import { normalize, derive, validate, autofix, isBuildable } from '../public/js/engine.js';
import { CALIBERS, CASE_MATERIALS, BEZELS, PRESETS, DEFAULT_DESIGN, OPTIONS, WR, GEMS } from '../public/js/catalog.js';
import { renderTop, renderSide } from '../public/js/render.js';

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
  assert.ok(ids({ caseMaterial: 'bronze', coating: 'dlc-black' }).includes('coating'));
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
    const { design } = autofix(d);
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
