// Whole-site findings pinned down for the offline reader (public/js/designer.js `sketch`).
// Written by the end-to-end tester: each test names a customer sentence that was typed into the live studio
// and what went wrong. A failing test here is an open finding, not a broken test.
import test from 'node:test';
import assert from 'node:assert/strict';
import { normalize } from '../public/js/engine.js';
import { sketch } from '../public/js/designer.js';

const start = (brief) => normalize(sketch({ brief }).options[0].design);
const say = (current, brief) => { const out = sketch({ brief, current }); return { out, design: out.options?.[0]?.design ? normalize(out.options[0].design) : current }; };
const changed = (a, b) => Object.keys(b).filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]));
const marksAndDetails = (d) => JSON.stringify([d.details, d.marks, d.engraving, d.engraving2, d.engraving3, d.engraving4, d.customWork]);

test('e2e: "make the strap 24 mm wide" widens the strap only, the case keeps its size', () => {
  const before = start('steel field watch 38 mm');
  const { design } = say(before, 'make the strap 24 mm wide');
  assert.equal(design.lugWidth, 24);
  assert.equal(design.caseDiameter, before.caseDiameter);
});

test('e2e: on a diver, "make the strap 24 mm wide" does not shrink the case (seen on the live site: 41 mm became 36.5 mm)', () => {
  const before = start('steel diver with green dial');
  const { design } = say(before, 'make the strap 24 mm wide');
  assert.ok(design.caseDiameter >= before.caseDiameter, `case went from ${before.caseDiameter} to ${design.caseDiameter} mm`);
});

test('e2e: "a big date" never changes the case width', () => {
  const before = start('steel dress watch, 39 mm');
  const { design } = say(before, 'make the date much bigger, a big date');
  assert.equal(design.caseDiameter, before.caseDiameter);
});

test('e2e: "coat it black" on a watch coats the case, it does not repaint the dial', () => {
  const before = start('gold dress watch');
  const { design } = say(before, 'coat it black');
  assert.equal(design.dialColor, before.dialColor, 'the dial colour must stay');
  assert.notEqual(design.coating, before.coating, 'the case coating should change');
});

test('e2e: "change to a glass back" gives a display back, not a custom note', () => {
  const before = { ...start('steel dress watch'), caseback: 'solid' };
  const { design } = say(normalize(before), 'change to a glass back');
  assert.equal(design.caseback, 'display');
  assert.equal(design.customWork, '');
});

test('e2e: "replace the hour markers with rubies" puts the rubies at the hours and leaves the dive bezel alone', () => {
  const before = start('steel diver with green dial');
  const { design } = say(before, 'replace the hour markers with rubies');
  assert.equal(design.bezel, before.bezel, 'the bezel was not mentioned');
  assert.match(marksAndDetails(design) + design.markers, /ruby|gem/i);
});

test('e2e: "make the teal a bit deeper and warmer" changes the dial colour instead of answering "already teal"', () => {
  const before = start('steel watch with a teal dial');
  const { out, design } = say(before, 'make the teal a bit deeper and warmer');
  assert.doesNotMatch(out.message, /Nothing changed/);
  assert.notEqual(design.dialColor, before.dialColor);
});

test('e2e: "mirror polish everything" and "more classic please" are understood', () => {
  for (const words of ['mirror polish everything', 'more classic please']) {
    const before = start('steel dress watch with a brushed case');
    const { out } = say(before, words);
    assert.doesNotMatch(out.message, /did not understand|could not read/i, words);
  }
});

test('e2e: initials on the dial are lettering, not a request to upload a logo', () => {
  const before = start('steel dress watch');
  const { out, design } = say(before, 'put my initials YW on the dial instead of the logo');
  assert.doesNotMatch(out.message, /upload/i);
  assert.match(marksAndDetails(design), /YW/);
});

test('e2e: a long caseback dedication keeps every word, or says plainly which words do not fit', () => {
  const words = 'To my dearest and most beloved husband Jonathan Alexander on our twenty-fifth wedding anniversary with all my love forever and always yours Elizabeth';
  const before = start('steel dress watch');
  const { out, design } = say(before, `engrave '${words}' on the back`);
  const kept = marksAndDetails(design);
  const lost = ['Jonathan', 'Alexander', 'all my love'].filter((w) => !kept.includes(w));
  assert.ok(lost.length === 0 || /too long|does not fit|shorten|left out|could not fit/i.test(out.message), `silently dropped: ${lost.join(', ')}; the reply was: ${out.message.slice(0, 160)}`);
});

test('e2e: a long dedication on a diver is still an engraving, not a change of purpose (seen on the live site)', () => {
  const before = start('steel diver with green dial');
  const { design } = say(before, "engrave 'To my dearest and most beloved husband Jonathan Alexander on our twenty-fifth wedding anniversary with all my love forever and always yours Elizabeth' on the back");
  assert.equal(design.purpose, before.purpose);
  assert.match(marksAndDetails(design), /dearest/);
});

test('e2e: Hebrew "remove the date" is understood, and the reply never quotes half-translated scraps', () => {
  for (const words of ['תוריד את התאריך', 'בלי תאריך']) {
    const before = normalize({ ...start('steel dress watch'), dateWindow: true });
    const { out, design } = say(before, words);
    assert.doesNotMatch(out.message, /“remove the”/, 'the reply quotes its own partial translation back at the client');
    assert.equal(design.dateWindow, false, words);
  }
});

test('e2e: an alligator strap on a 300 m diver comes with a word about water', () => {
  const before = start('steel diver 300 m');
  const { out } = say(before, 'alligator strap');
  assert.match(out.message + JSON.stringify(out.detail ?? ''), /water|wet|swim|dive|sea|salt/i);
});

test('e2e: adding a second time zone to a hand-wound watch says that the movement changes', () => {
  const before = start('hand-wound dress watch');
  const { out, design } = say(before, 'add a second time zone');
  if (design.caliber !== before.caliber) assert.match(out.message, /automatic|hand-wound|no longer|instead of|because|needs/i, `silent movement swap: ${out.message}`);
});

test('e2e: "make the dial red" is called by the colour that is drawn', () => {
  const { design } = say(start('steel dress watch'), 'make the dial red');
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(design.dialColor.slice(i, i + 2), 16));
  assert.ok(r >= 170 && g < 80 && b < 80, `asked for red, drawn ${design.dialColor} (burgundy)`);
});

test('e2e: no reply uses the sentence the client banned ("the drawing cannot show it yet")', () => {
  for (const words of ['add a tourbillon', 'sapphire case', 'a perpetual calendar', 'a minute repeater']) {
    const { out } = say(start('steel dress watch'), words);
    assert.doesNotMatch(out.message, /cannot show it yet|can note this for the watchmaker/i, words);
  }
});

test('e2e: "a small jewellery watch for my wife" is small and carries stones', () => {
  const d = start('a small jewellery watch for my wife');
  assert.ok(d.caseDiameter <= 34, `drawn ${d.caseDiameter} mm`);
  assert.ok(d.gem !== 'none' || /stones/.test(String(d.details)), 'no stones anywhere');
});

test('e2e: wishes that physics forbids are refused as impossible, and wishes the reader cannot read never raise the price', () => {
  const before = start('steel diver');
  const { out, design } = say(before, 'make it float in the air and tell time by smell');
  assert.equal(design.customWork, before.customWork, 'nonsense must not be passed to the watchmaker as bespoke work');
  assert.match(out.message, /not possible|cannot be made|impossible|no watch/i);
});

test('e2e: idea cards never print "undefined"', () => {
  for (const brief of ['white sporty watch with a wild touch of colours', 'steel diver', 'gold dress watch', 'something nice for my dad']) {
    for (const o of sketch({ brief }).options) assert.doesNotMatch(`${o.name} ${o.story} ${o.concept} ${o.why}`, /undefined|NaN/, brief);
  }
});
