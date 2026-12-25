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
