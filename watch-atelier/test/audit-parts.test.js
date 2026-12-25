// Findings of the part-panel audit (items 36, 37, 40, 42 and its defects), one test for each thing fixed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_DESIGN, PRESETS, CALIBERS } from '../public/js/catalog.js';
import { autofix, validate } from '../public/js/engine.js';
import { sketch } from '../public/js/designer.js';
import { calibreOf } from '../public/js/guide.js';

globalThis.document ??= { createElement: () => ({ style: {}, getContext: () => null, addEventListener() {} }) };
const { questionsFor } = await import('../public/js/ui/parts.js');

const diver = autofix({ ...DEFAULT_DESIGN, ...PRESETS.dive.patch }).design;
const ask = (brief, current = diver) => sketch({ brief, current });
const after = (brief, current = diver) => ask(brief, current).options[0]?.design;

test('42: "change the buckle" in the owner’s own words opens the Buckle panel and says what there is to pick', () => {
  for (const words of ['change the buckle', 'The buckle must be changeable', 'different buckle', 'I want another clasp', 'About the case: change the buckle']) {
    const r = ask(words);
    assert.equal(r.openPart, 'buckle', words);
    assert.equal(r.options.length, 0, 'the watch stays as it is until one is picked');
    assert.match(r.message, /pin buckle, a folding clasp, a hidden two-sided clasp/);
    assert.doesNotMatch(r.message, /cannot show|note this for the watchmaker/);
  }
});

test('42: a question about changing the buckle later is answered', () => {
  assert.match(ask('can I change the buckle later?').message, /^Yes\. The buckle comes off with the strap/);
});

test('42: "swap the buckle for a rose gold one" changes the buckle and leaves the case alone', () => {
  const d = after('swap the buckle for a rose gold one');
  assert.deepEqual([d.buckleMetal, d.caseMaterial, d.coating], ['gold-rose', diver.caseMaterial, diver.coating]);
  const steel = after('replace the clasp with a steel one', { ...diver, buckleMetal: 'gold-yellow' });
  assert.deepEqual([steel.buckleMetal, steel.caseMaterial], ['steel-316l', diver.caseMaterial]);
});

test('42 / 40: a word meant for the buckle never leaks onto the case: "a leather strap with a square black buckle"', () => {
  const r = ask('a leather strap with a square black buckle'), d = r.options[0].design;
  assert.deepEqual([d.caseShape, d.buckleShape, d.buckleMetal, d.coating], [diver.caseShape, 'square', 'dlc-black', diver.coating]);
  assert.notEqual(d.strap, 'bracelet');
  assert.doesNotMatch(JSON.stringify(r.feasibility ?? '') + (d.customWork ?? ''), /square case/i, 'no custom-work card about a square case');
});

test('36: the chat says the movement as the panel does: how it runs and where it is made, the model in brackets, no jargon', () => {
  const said = ask('What movement is in it?').message;
  assert.match(said, /^Automatic · made in Japan \(Seiko/);
  assert.doesNotMatch(said, /jewels|beats per hour|hours of reserve/);
  assert.match(ask('Explain the movement to me in plain words', autofix({ ...diver, caliber: 'miyota-2035' }).design).message, /^Battery|^Quartz/);
  for (const q of ['is a Chinese movement any good?', 'which movement is the cheapest to look after?']) assert.match(ask(q).message, /China: best value.*Japan: reliable.*Switzerland: the prestige name/);
});

test('36: the panel’s own words are understood: battery, battery powered, runs on a battery, light-powered', () => {
  for (const words of ['I want a battery one', 'make it battery', 'make it battery powered', 'I want one that runs on a battery']) {
    assert.equal(CALIBERS[after(words).caliber].type, 'quartz', words);
  }
  assert.equal(CALIBERS[after('make it light-powered').caliber].type, 'solar');
});

test('36: "make the movement Swiss" keeps the watch’s functions: never a moon phase nobody asked for', () => {
  const d = after('make the movement Swiss');
  assert.equal(CALIBERS[d.caliber].origin, 'Switzerland');
  assert.deepEqual(CALIBERS[d.caliber].complications.filter((k) => !CALIBERS[diver.caliber].complications.includes(k)), []);
  for (const origin of ['Switzerland', 'Japan', 'China']) {
    const id = calibreOf(diver, { origin });
    if (id) assert.deepEqual(CALIBERS[id].complications.filter((k) => !CALIBERS[diver.caliber].complications.includes(k)), [], origin);
  }
});

test('36: asking for solar fits the light-powered movement without a false custom-work card', () => {
  const r = ask('make it solar'), d = r.options[0].design;
  assert.equal(CALIBERS[d.caliber].type, 'solar');
  assert.doesNotMatch(String(d.customWork ?? '') + JSON.stringify(r.feasibility ?? ''), /solar/i);
});

test('36 / 40: why a battery movement changes the hands is said in plain words', () => {
  const issue = validate({ ...diver, caliber: 'miyota-2035', dateWindow: false }).find((i) => i.id === 'torque');
  assert.ok(issue, 'wide hands on a battery movement are still caught');
  assert.match(issue.message, /too weak to turn wide hands.*slim bars/);
  assert.doesNotMatch(issue.message, /torque/);
});

test('37: the strap’s colour is asked on the first screen, and no question is a bare label', () => {
  const calf = autofix({ ...DEFAULT_DESIGN, strap: 'calf' }).design;
  const first = questionsFor('strap', calf).filter((r) => r.main).map((r) => r.field);
  assert.ok(first.includes('strapColor'), first.join(','));
  assert.ok(first.length <= 3);
  for (const [part, field] of [['dial', 'dialTurn'], ['crown', 'crownSize']]) {
    const row = questionsFor(part, calf).find((r) => r.field === field);
    if (!row) continue;
    assert.match(row.question, /\?$/, `${field} is asked as a question`);
    assert.ok(row.why.length > 20, `${field} says why it matters`);
  }
  for (const part of ['case', 'bezel', 'dial', 'markers', 'hands', 'crystal', 'crown', 'strap', 'buckle']) for (const row of questionsFor(part, calf)) assert.ok(row.why, `${part}.${row.field} says why it matters`);
});

// ---------- second pass (begin) ----------
test('second pass: headers use the button words, notes speak to the client, Overall, Crystal kept, flat strap drawing', async () => {
  const P = await import('../public/js/ui/parts.js');
  const { renderStrapFlat, strapFlatPlan } = await import('../public/js/buckleart.js');
  const G = await import('../public/js/guide.js');
  const C = await import('../public/js/catalog.js');
  const E = await import('../public/js/engine.js');
  const base = E.normalize({ ...C.DEFAULT_DESIGN });
  // 37-1: the header says what the button said
  assert.match(P.partNow({ ...base, caseMaterial: 'titanium-2' }, 'case'), /pure titanium/);
  for (const [patch, key] of [[{ caseMaterial: 'bronze' }, 'case'], [{ caseMaterial: 'platinum' }, 'case'], [{ coating: 'dlc-black' }, 'case'], [{ caseFinish: 'beadblast' }, 'case'], [{ strap: 'rubber' }, 'strap'], [{ strap: 'nato' }, 'strap'], [{}, 'markers'], [{}, 'crystal'], [{}, 'crown'], [{ strap: 'calf', buckleMetal: 'titanium-5' }, 'buckle']]) {
    assert.doesNotMatch(P.partNow(E.normalize({ ...base, ...patch }), key), /316L|904L|Grade \d|CuSn8|ZrO2|\b950\b|DLC|PVD|LumiNova|FKM|NATO|bead-blasted|anti-reflective|Knurled|screw-down/i, `${key} ${JSON.stringify(patch)}`);
  }
  // 37-2: no note tells the workshop what to do
  for (const [k, t] of Object.entries(P.CLIENT_NOTE)) assert.doesNotMatch(t, /^(Give|Offer|Say|State|Show|Name|Always)\b|buyers/, k);
  for (const key of ['case', 'strap', 'crystal']) for (const row of P.questionsFor(key, base)) if (row.expert) assert.equal(row.expert, P.CLIENT_NOTE[row.field]);
  // 37-5: purpose and finish level are asked for the whole watch, not inside Movement
  assert.deepEqual(P.OVERALL.map((r) => r.field), ['purpose', 'quality']);
  assert.ok(!P.questionsFor('movement', base).some((r) => r.field === 'purpose' || r.field === 'quality'));
  // 37-6: the crystal can be kept like every other part
  assert.deepEqual(P.lockNames('crystal'), ['Crystal']);
  assert.ok(P.isKept('crystal', ['Crystal']));
  // 37-8: the client's tag blames the drawing, not the watch
  assert.match(G.NOT_SHOWN_CLIENT, /limit of the drawing/i);
  // 42-6 and the strap details: buckle, loops, holes and tip are in a flat drawing
  const strap = { ...base, strap: 'calf' };
  assert.equal((renderStrapFlat({ ...strap, strapHoles: 'ten' }).match(/data-flat="hole"/g) ?? []).length, 10);
  assert.equal((renderStrapFlat({ ...strap, strapKeepers: 'two' }).match(/data-flat="loop"/g) ?? []).length, 2);
  assert.match(renderStrapFlat({ ...strap, strapTip: 'round' }), /data-tip="round"/);
  assert.equal((renderStrapFlat(strap).match(/data-flat="prong"/g) ?? []).length, 1); // one prong
  assert.ok(strapFlatPlan({ ...strap, strapTail: 'long' }).end > strapFlatPlan({ ...strap, strapTail: 'short' }).end);
  const pics = ['auto', 'folding', 'butterfly', 'micro', 'dive'].map((clasp) => renderStrapFlat({ ...strap, clasp }, { only: 'buckle' }).replace(/sf\d+/g, ''));
  assert.equal(new Set(pics).size, 5); // each clasp type has its own picture
  assert.match(renderStrapFlat({ ...base, strap: 'bracelet' }), /data-flat="clasp"/);
});
// ---------- second pass (end) ----------
