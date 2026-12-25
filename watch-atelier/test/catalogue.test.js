// The catalogue's small rules: a watch's name, what leaves the browser on sign-out, a version's note,
// the Similar and Bolder ideas, search words, and the Strap line of a metal bracelet.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_DESIGN } from '../public/js/catalog.js';
import { normalize, isBuildable } from '../public/js/engine.js';
import { watchName, properName, followName, leavingVersions, clip, versionNote, similarIdeas, bolderIdeas, searchWords } from '../public/js/ui/catalogue.js';
import { specRows, specDiff, strapWords, lookLine } from '../public/js/ui/spec.js';

const base = normalize(DEFAULT_DESIGN);
const same = (a, b) => JSON.stringify(normalize(a)) === JSON.stringify(normalize(b));

test('a placeholder name becomes a name made from the watch; a real name is kept', () => {
  const made = watchName(base);
  assert.ok(made.length > 3 && !/your words|idea \d/i.test(made));
  for (const p of ['Your Words', 'Idea 2', 'Signature', '', 'Untitled piece']) assert.equal(properName(p, base), made);
  assert.equal(properName('  Dad’s diver ', base), 'Dad’s diver');
});

test('a name made from the watch follows the watch; a name the client gave does not', () => {
  const next = bolderIdeas(base).options[0].design;
  assert.equal(followName(watchName(base), base, next), watchName(next));
  assert.equal(followName('Dad’s diver', base, next), 'Dad’s diver');
});

test('signing out takes that account’s drawings with it and leaves the rest', () => {
  const versions = [{ id: 1, owner: 'u1' }, { id: 2, saved: { by: 'u1' } }, { id: 3, owner: 'u2' }, { id: 4 }];
  assert.deepEqual(leavingVersions(versions, 'u1').map((v) => v.id), [3, 4]);
  assert.equal(leavingVersions(versions, undefined), versions);
});

test('a version’s note is the client’s words, never cut mid-word, never over 140', () => {
  assert.match(versionNote({ said: 'make the dial purple' }), /make the dial purple/);
  const long = clip('word '.repeat(60), 140);
  assert.ok(long.length <= 140);
  assert.match(long, /word…?$/, 'ends on a whole word');
  assert.ok(versionNote({ fresh: true }).length > 0);
});

for (const [label, make] of [['Similar', similarIdeas], ['Bolder', bolderIdeas]]) {
  test(`${label} ideas: buildable, each different from the watch and from each other`, () => {
    const reply = make(base);
    assert.ok(reply.options.length >= 2 && reply.options.length <= 3);
    assert.ok(reply.message);
    reply.options.forEach((o, i) => {
      assert.ok(o.name, 'named');
      assert.ok(isBuildable(normalize(o.design)), `${o.name} is buildable`);
      assert.ok(!same(o.design, base), `${o.name} differs from the watch`);
      assert.equal(reply.options.findIndex((x) => same(x.design, o.design)), i);
    });
  });
}

test('search words carry the colour, the strap and the metal in plain words', () => {
  const words = searchWords(normalize({ ...base, strap: 'alligator', dialColor: '#6B3FA0' })).toLowerCase();
  assert.match(words, /alligator/);
  assert.match(words, /purple|violet/);
});

test('a metal bracelet never shows a leftover leather colour', () => {
  const d = normalize({ ...base, strap: 'bracelet', strapColor: '#7A4A2A' });
  const strap = specRows(d).find(([k]) => k === 'Strap')?.[1] ?? '';
  assert.doesNotMatch(`${strap} ${strapWords(d)} ${lookLine(d)}`, /brown|tan|#7A4A2A/i);
});

test('comparing two versions lists only what differs', () => {
  assert.deepEqual(specDiff(base, base), []);
  const other = bolderIdeas(base).options[0].design;
  const rows = specDiff(base, normalize(other));
  assert.ok(rows.length > 0);
  for (const [k, a, b] of rows) { assert.ok(k); assert.notEqual(a, b); }
});
