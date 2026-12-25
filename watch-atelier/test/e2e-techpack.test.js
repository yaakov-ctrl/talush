// Whole-site findings pinned down for the watchmaker's sheet (public/js/techpack.js `techPack`).
// Eight very different finished designs were read line by line against their drawings; these are the contradictions
// a watchmaker would hit. A failing test here is an open finding, not a broken test.
import test from 'node:test';
import assert from 'node:assert/strict';
import { normalize } from '../public/js/engine.js';
import { sketch } from '../public/js/designer.js';
import { techPack } from '../public/js/techpack.js';

const build = (...lines) => { let d = normalize(sketch({ brief: lines[0] }).options[0].design); for (const l of lines.slice(1)) { const o = sketch({ brief: l, current: d }); if (o.options?.[0]?.design) d = normalize(o.options[0].design); } return d; };
const flat = (x) => (Array.isArray(x) ? x : x && typeof x === 'object' ? Object.values(x).flatMap(flat) : []);
const bom = (tp, re) => tp.billOfMaterials.filter((r) => re.test(r.part));
const everything = (tp) => JSON.stringify([tp.summary, tp.billOfMaterials, tp.finishing, tp.dimensions, tp.risks]);

test('e2e sheet: a blue dive bezel is a blue insert in the parts list and in finishing, not "Black"', () => {
  const tp = techPack(build('steel diver 300 m', 'make the bezel blue'));
  const insert = bom(tp, /^Bezel insert/)[0];
  assert.ok(insert, 'a dive bezel has an insert row');
  assert.doesNotMatch(insert.spec, /black/i, `parts list says: ${insert.spec}`);
  const finish = flat(tp.finishing).find((r) => r.part === 'Bezel');
  assert.doesNotMatch(finish.process, /black ceramic insert/i, `finishing says: ${finish.process}`);
});

test('e2e sheet: an orange seconds hand is in the hands rows, not only in a colour footnote', () => {
  const tp = techPack(build('steel diver 300 m', 'orange seconds hand'));
  const hands = JSON.stringify([bom(tp, /hand/i), flat(tp.finishing).filter((r) => /hand/i.test(r.part))]);
  assert.match(hands, /orange/i);
});

test('e2e sheet: a stone in the crown is in the crown part and in finishing', () => {
  const tp = techPack(build('steel dress watch', 'an emerald on the crown'));
  const crown = JSON.stringify([bom(tp, /^Crown$/), flat(tp.finishing).filter((r) => r.part === 'Crown')]);
  assert.match(crown, /emerald/i, 'the crown rows still describe a plain knurled crown');
});

test('e2e sheet: diamonds as the hour markers replace the printed or applied markers in the parts list', () => {
  const tp = techPack(build('steel dress watch', 'diamonds at the hours'));
  const markers = bom(tp, /^Hour markers/);
  assert.match(JSON.stringify(markers), /diamond/i, `parts list still says: ${markers.map((r) => `${r.part}: ${r.material}`).join('; ')}`);
});

test('e2e sheet: plurals are spelled ("rubies", never "rubys")', () => {
  const d = build('steel dress watch', 'ten rubies down the strap');
  assert.doesNotMatch(everything(techPack(d)), /rubys/);
  assert.doesNotMatch(sketch({ brief: 'ten rubies down the strap', current: normalize(sketch({ brief: 'steel dress watch' }).options[0].design) }).message, /rubys/);
});

test('e2e sheet: a straight 20 mm bracelet does not end in an 18 mm clasp', () => {
  const tp = techPack(build('steel diver 300 m'));
  const bracelet = bom(tp, /bracelet/i)[0], clasp = bom(tp, /^Clasp/)[0];
  if (/same width to the clasp/.test(bracelet.spec)) assert.match(clasp.spec, /20 mm inside width/, `bracelet: ${bracelet.spec} | clasp: ${clasp.spec}`);
});

test('e2e sheet: a sheet that lists a dial with no overlap under the opening does not also say nothing contradicts', () => {
  for (const brief of ['bronze field watch with a cream dial', 'rectangular rose gold dress watch, hand-wound']) {
    const tp = techPack(build(brief));
    const gap = flat(tp.risks).some((r) => /no overlap beyond/.test(r.message));
    assert.ok(!gap, `${brief}: the engine sizes the dial blank smaller than the opening and leaves it to the maker as "Take care"`);
  }
});

test('e2e sheet: one name per colour ("orange (#…)", not "orange (orange (screen value #…))")', () => {
  const tp = techPack(build('steel diver 300 m', 'orange seconds hand'));
  assert.doesNotMatch(everything(tp), /(\b\w+\b) \(\1 \(/);
});
