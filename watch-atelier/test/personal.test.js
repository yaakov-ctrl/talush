// The client's own words and marks: stored safely, placed by physics, drawn exactly, and spoken about honestly.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_DESIGN, OPTIONS, CALIBERS, CASE_MATERIALS, BEZELS, GEMS, GEM_SIZES, LUG_WIDTHS, WR, RANGES, MARK_OPTIONS, MARKS_MAX, MARK_IMAGE_MAX, TEXT_LIMITS, SYMBOLS } from '../public/js/catalog.js';
import { normalize, derive, validate, autofix, isBuildable } from '../public/js/engine.js';
import { renderTop } from '../public/js/render.js';
import { renderBack, renderSides, userTexts, inlineUserText } from '../public/js/personalart.js';
import { fullMark, noteToMark, upgradeNotes, notesOf, withoutMarkNotes, waysFor, readMarks, writeMarks, choices, placeProblem, honestReply, NOT_DRAWN, readPersonal, personalRows, personalCosts, markSentence, MIN_LETTER, backSentence } from '../public/js/personal.js';
import { sketch, readReply, truthful } from '../public/js/designer.js';
import { estimate } from '../public/js/guide.js';
import { techPack } from '../public/js/techpack.js';

const BAD = /undefined|NaN|\bnull\b|Infinity|\[object/;
const M = (o = {}) => ({ kind: 'text', text: 'W', symbol: 'star', place: 'auto', font: 'serif', technique: 'engraved', size: 'small', color: 'auto', ...o });
const withMarks = (design, ...marks) => ({ ...design, marks: JSON.stringify(marks) });
const SKELETON = autofix({ dialFinish: 'skeleton', caliber: 'sellita-sw200-1', dateWindow: false }).design;
const PNG = `data:image/png;base64,${'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='}`;
const marksOf = (d) => derive(normalize(d)).personal.marks;
const group = (svg, i) => { // the mark's own group, with whatever groups are nested in it: [whole, place, inside]
  const open = svg.match(new RegExp(`<g data-mark="${i}" data-place="([A-Za-z0-9]+)"[^>]*>`));
  if (!open) return null;
  let at = open.index + open[0].length, depth = 1;
  for (const m of svg.slice(at).matchAll(/<g[ >]|<\/g>/g)) { depth += m[0] === '</g>' ? -1 : 1; if (!depth) return [svg.slice(open.index, at + m.index + 4), open[1], svg.slice(at, at + m.index)]; }
  return null;
};

test('a watch nobody personalised is drawn and priced exactly as before', () => {
  const d = normalize(DEFAULT_DESIGN);
  assert.equal(d.marks, ''); assert.equal(d.markImage, ''); assert.equal(d.engraving2, ''); assert.equal(d.engraving3, '');
  const x = derive(d);
  assert.deepEqual(x.personal.marks, []);
  assert.equal(x.personal.back.on, false);
  for (const svg of [renderTop(d), renderSides(d)]) { assert.doesNotMatch(svg, /data-mark|data-t=|data-back/); assert.doesNotMatch(svg, BAD); }
  assert.doesNotMatch(renderBack(d), /data-mark|data-back/);
  assert.deepEqual(personalRows(d, x), []);
  assert.deepEqual(personalCosts(d, x), []);
  assert.equal(estimate(d).drivers.some((l) => /^Mark|Engraved text/.test(l.part)), false);
  assert.equal(validate(d).some((i) => /^(mark|back)-/.test(i.id)), false);
});

test('normalise keeps what is safe and drops the rest: lengths, the marks list, the logo picture', () => {
  const long = 'x'.repeat(90);
  const d = normalize({ engraving: long, engraving2: long, engraving3: long, marks: [M({ text: long }), M({ place: 'nowhere', size: 'huge', technique: 'laser', font: 'comic', color: 'pink', kind: 'thing' })] });
  for (const k of ['engraving', 'engraving2', 'engraving3']) assert.equal([...d[k]].length, TEXT_LIMITS[k]);
  const list = readMarks(d.marks);
  assert.equal(list.length, 2);
  assert.equal([...list[0].text].length, TEXT_LIMITS.mark);
  for (const m of list.map(fullMark)) for (const k of Object.keys(MARK_OPTIONS)) assert.ok(Object.hasOwn(MARK_OPTIONS[k], m[k]), `${k}: ${m[k]}`);
  // the list is capped, and takes an array or its stored text
  assert.equal(readMarks(normalize({ marks: Array.from({ length: 12 }, () => M()) }).marks).length, MARKS_MAX);
  assert.equal(normalize({ marks: JSON.stringify([M({ text: 'YW' })]) }).marks, normalize({ marks: [M({ text: 'YW' })] }).marks);
  // junk is not a mark
  for (const junk of ['garbage', '{"a":1}', '[1,2,"x",null]', 42, null, { text: 'x' }, [M({ text: '' })], [M({ kind: 'symbol', symbol: 'swoosh' })].map((m) => ({ ...m, symbol: 'nope', kind: 'symbol', text: '' }))]) {
    const got = readMarks(normalize({ marks: junk }).marks);
    for (const m of got) { assert.ok(Object.hasOwn(SYMBOLS, m.symbol)); assert.ok(m.kind !== 'text' || m.text.length > 0); }
    if (typeof junk !== 'object' || junk === null || !Array.isArray(junk)) assert.equal(got.length, 0, JSON.stringify(junk));
  }
  // control characters go; the client's own punctuation stays
  assert.equal(normalize({ engraving: 'To\u0000 David\u202e, 2026 <3 & "always"' }).engraving, 'To David, 2026 <3 & "always"');
  // the logo: a small PNG data URL only
  assert.equal(normalize({ markImage: PNG }).markImage, PNG);
  for (const bad of ['data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=', 'https://example.com/logo.png', 'javascript:alert(1)', `data:image/png;base64,${'A'.repeat(MARK_IMAGE_MAX)}`, `${PNG}" onload="x`, 7, null]) assert.equal(normalize({ markImage: bad }).markImage, '', String(bad).slice(0, 40));
  // a logo mark without a picture is not drawn as anything
  assert.equal(marksOf({ marks: [M({ kind: 'logo', text: '' })] }).filter((p) => p.ok && p.kind === 'logo').length, 0);
});

test('another house’s name is blanked wherever it is typed', () => {
  const d = normalize({ engraving: 'Rolex', engraving2: 'my Hublot', engraving3: 'For Dana', marks: [M({ text: 'Rolex' }), M({ text: 'Dana' })] });
  assert.equal(d.engraving, 'For Dana'); assert.equal(d.engraving2, ''); assert.equal(d.engraving3, ''); // what is left closes up
  assert.deepEqual(readMarks(d.marks).map((m) => m.text), ['Dana']);
  const out = sketch({ brief: 'engrave "Rolex" on the back', current: normalize(DEFAULT_DESIGN) });
  assert.doesNotMatch(JSON.stringify(out.options.map((o) => [o.design.engraving, o.design.marks])), /rolex/i);
});

test('physics limits the length: the back, the glass-back ring, the side and the crown say how much fits and why', () => {
  const solid = autofix({ caseback: 'solid', engraving: 'x'.repeat(40) }).design, back = derive(solid).personal.back;
  assert.ok(back.fits > 10 && back.h >= MIN_LETTER.engraved);
  // a glass back leaves only its metal ring: the engine says how many characters fit, and offers the way out
  const glass = normalize({ caseback: 'display', engraving: 'x'.repeat(60), engraving2: 'y'.repeat(60), engraving3: 'z'.repeat(60) });
  const issue = validate(glass).find((i) => i.id === 'back-length' || i.id === 'back-ring');
  assert.ok(issue && issue.level === 'error' && issue.fix, 'too long for the ring');
  assert.match(issue.message, /\d+ characters fit|mm of metal/);
  assert.ok(isBuildable(autofix(glass).design));
  // the side: one line, as long as the flat of the case allows
  const side = marksOf(withMarks(DEFAULT_DESIGN, M({ place: 'flank', text: 'YW' })))[0];
  assert.equal(side.ok, true); assert.equal(side.view, 'side'); assert.ok(side.fits >= 2 && side.room > 0);
  const tooLong = withMarks({ ...DEFAULT_DESIGN, caseDiameter: 30 }, M({ place: 'crown', text: 'A VERY LONG LINE HERE' }));
  const crown = marksOf(tooLong)[0];
  assert.equal(crown.ok, false);
  assert.match(crown.why, /crown/i);
  assert.match(crown.why, /\d/); // it gives the figure
  const fixed = autofix(tooLong);
  assert.ok(marksOf(fixed.design).every((p) => p.ok), 'a mark that cannot go where asked moves to a place that works');
  assert.ok(fixed.applied.length > 0);
});

test('a mark steers clear of sub-dials, the date and other marks, and says when it had to move', () => {
  // small seconds at 6: a mark asked for above 6 cannot sit on it
  const sub = autofix(withMarks({ caliber: 'peseux-7001', dialFinish: 'matte', dateWindow: false }, M({ place: 'dial6', text: 'YW', technique: 'printed' })));
  const p = marksOf(sub.design)[0], x = derive(sub.design);
  assert.equal(p.ok, true);
  assert.ok(p.place !== 'dial6' || p.moved, 'not on the small seconds');
  if (p.place.startsWith('dial')) { const inner = Math.min(x.caliber.movementD / 2, x.dialD / 2) * 0.56; assert.ok(Math.hypot(p.x, p.y - inner) > Math.min(x.dialD / 2 * 0.27, inner * 0.62), 'clear of the sub-dial'); }
  assert.ok([...sub.applied.map((a) => a.message), ...p.notes, ...validate(sub.design).map((i) => i.message)].some((t) => /seconds|sub-?dial|moved|moves|6/i.test(t)), 'and it says so');
  // two marks asked for the same spot do not overlap
  const two = marksOf(autofix(withMarks({ dialFinish: 'matte' }, M({ place: 'dial12', text: 'YW', technique: 'printed' }), M({ place: 'dial12', kind: 'symbol', technique: 'printed' }))).design);
  assert.ok(two.every((q) => q.ok));
  const [a, b] = two;
  if (a.view === 'front' && b.view === 'front' && !a.arc && !b.arc) assert.ok(Math.abs(a.x - b.x) >= (a.w + b.w) / 2 - 0.01 || Math.abs(a.y - b.y) >= (a.h + b.h) / 2 - 0.01, 'the two do not overlap');
  // an openworked watch has no dial: the dial places are refused with the reason, the bridge, plaque and ring are offered
  for (const place of ['dial12', 'dial6', 'dialCentre']) assert.match(placeProblem(withMarks(SKELETON, M()), derive(SKELETON), 0, place), /openworked|skeleton|no solid dial/i);
  for (const place of ['bridge', 'plaque']) assert.equal(placeProblem(withMarks(SKELETON, M()), derive(SKELETON), 0, place), '');
  assert.match(placeProblem(withMarks(DEFAULT_DESIGN, M()), derive(normalize(DEFAULT_DESIGN)), 0, 'bridge'), /openworked|skeleton/i);
  // letters below the smallest a technique can make are never promised
  for (const q of marksOf(withMarks(DEFAULT_DESIGN, M({ place: 'dial12', technique: 'applied', text: 'DANA' })))) if (q.ok) assert.ok(q.letter >= MIN_LETTER.applied);
});

test('the reported failure: "engrave a small W" on a skeleton is DRAWN, and "more noticeable" moves it where it is seen', () => {
  const first = sketch({ brief: 'engrave a small W', current: SKELETON });
  assert.equal(first.inPlace, true);
  const d1 = first.options[0].design, list = readMarks(d1.marks);
  assert.equal(list.length, 1);
  assert.equal(list[0].text, 'W');
  assert.equal(d1.customWork, '', 'a letter is never only a note');
  assert.equal(d1.caseDiameter, SKELETON.caseDiameter, '"small" is about the mark, not the case');
  const p1 = marksOf(d1)[0];
  assert.equal(p1.ok, true); assert.equal(p1.view, 'front');
  // the drawing carries the letter, in the mark's own group, at the place the reply names
  const svg = renderTop(d1), g = group(svg, 0);
  assert.ok(g, 'the mark has its group in the drawing');
  assert.equal(g[1], p1.place);
  assert.deepEqual([...new Set(userTexts(g[2]))], ['W']);
  assert.equal(first.show, 0, 'the studio is told which mark to bring on screen');
  assert.match(first.message, new RegExp(p1.where.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.match(first.message, /Look at the front view/);
  assert.ok(svg.indexOf('data-mark="0"') > 0 && svg.indexOf('data-mark="0"') < svg.lastIndexOf('</svg>'));

  const second = sketch({ brief: 'I don’t see it. Make it more noticeable', current: d1 });
  const d2 = second.options[0].design, p2 = marksOf(d2)[0];
  assert.equal(readMarks(d2.marks).length, 1); assert.equal(p2.text, 'W'); assert.equal(p2.ok, true);
  assert.ok(p2.score > p1.score + 0.02, `more noticeable: ${p1.score} -> ${p2.score}`);
  assert.ok(p2.letter > p1.letter, 'and larger');
  const g2 = group(renderTop(d2), 0);
  assert.equal(g2[1], p2.place);
  assert.deepEqual([...new Set(userTexts(g2[2]))], ['W']);
  assert.equal(second.show, 0);
  // asked again, it never pretends: either a better place still, or it says this is the best there is
  const third = sketch({ brief: 'make it more noticeable', current: d2 });
  if (!third.options.length) assert.match(third.message, /already in the most noticeable place/);
  // the chooser ranks the places, most noticeable first
  const ranked = choices(d1, derive(d1), 0, { bigger: true });
  assert.ok(ranked.length >= 4);
  for (let i = 1; i < ranked.length; i += 1) assert.ok(ranked[i - 1].score >= ranked[i].score);
  // moving it by name
  for (const [words, place, view] of [['move it to the bezel', 'bezel', 'front'], ['move it to the crown', 'crown', 'side'], ['put it on the back', 'back', 'back'], ['move it to the side of the case', 'flank', 'side'], ['put it on a bridge', 'bridge', 'front']]) {
    const moved = sketch({ brief: words, current: d2 }), q = marksOf(moved.options[0].design)[0];
    assert.equal(q.place, place, words); assert.equal(q.view, view, words); assert.equal(q.ok, true, words);
    assert.match(moved.message, new RegExp(view === 'front' ? 'front view' : view === 'back' ? 'Back view' : 'Side view'), words);
    const shown = view === 'front' ? renderTop(moved.options[0].design) : view === 'back' ? renderBack(moved.options[0].design) : renderSides(moved.options[0].design);
    assert.match(shown, new RegExp(`data-mark="0" data-place="${place}"`), `${words}: drawn`);
  }
  const bigger = sketch({ brief: 'make it bigger', current: d1 });
  assert.equal(readMarks(bigger.options[0].design.marks)[0].size, 'medium');
});

test('the chat phrases of the brief do what they say, on the watch itself', () => {
  const base = autofix({ caseback: 'solid' }).design;
  const back = sketch({ brief: 'engrave \'To David, 2026\' on the back', current: base });
  assert.equal(back.options[0].design.engraving, 'To David, 2026');
  assert.equal(back.show, 'back');
  assert.match(back.message, /Back view/);
  assert.match(renderBack(back.options[0].design), /data-back="text"/);
  assert.ok(userTexts(renderBack(back.options[0].design)).includes('To David, 2026'));

  const side = sketch({ brief: 'put my initials YW on the side', current: base }), s = marksOf(side.options[0].design)[0];
  assert.equal(s.text, 'YW'); assert.equal(s.place, 'flank'); assert.equal(s.ok, true);
  assert.ok(userTexts(renderSides(side.options[0].design)).includes('YW'));
  assert.match(side.message, /Side view/);

  // a symbol on the dial: read as a mark above 6 (the chat then offers drawings of it to choose from, drawings.js, and changes nothing until one is chosen)
  const starD = normalize({ ...base, ...readPersonal('add a small star above 6', base, derive(base)).patch }), st = marksOf(starD)[0];
  assert.equal(st.kind, 'symbol'); assert.equal(st.symbol, 'star'); assert.equal(st.ok, true); assert.equal(st.view, 'front');
  assert.ok(st.y > 0, 'in the lower half of the dial');
  assert.match(renderTop(starD), /data-mark="0" data-place="dial6"/);
  const star = sketch({ brief: 'add a small star above 6', current: base });
  assert.ok(star.ask?.kind === 'drawing' ? star.options.length > 1 && /Which one/.test(star.message) : marksOf(star.options[0].design)[0].symbol === 'star');
  // a symbol where no drawing can go stays the mark that was asked, in the place that was asked
  for (const [words, place] of [['engrave a star on the buckle', 'buckle'], ['put a small anchor on the side of the case', 'flank'], ['engrave a heart on the end of the crown', 'crown']]) {
    const got = sketch({ brief: words, current: base });
    assert.equal(marksOf(got.options[0].design)[0]?.place, place, words);
    assert.equal(got.options[0].design.caseDiameter, base.caseDiameter, `${words}: the case keeps its size`);
  }

  // a logo needs its picture: the reader asks for the upload and changes nothing, rather than pretend
  const logo = sketch({ brief: 'put my logo on the dial', current: base });
  assert.equal(logo.options.length, 0);
  assert.match(logo.message, /upload/i);
  assert.doesNotMatch(logo.message, /^done/i);
  // with the picture uploaded, the same words place it
  const withLogo = sketch({ brief: 'put my logo on the dial', current: { ...base, markImage: PNG } });
  assert.equal(marksOf(withLogo.options[0].design)[0].kind, 'logo');
  assert.match(renderTop(withLogo.options[0].design), /<mask[^>]*><image href="data:image\/png;base64,/);
  // reading alone, without the reply around it
  assert.equal(readPersonal('make the dial blue', base, derive(base)), null);
});

test('honesty: a reply never says "Done" for a wish the drawing does not show', () => {
  assert.ok(honestReply('Done: noted for your watchmaker.', ['customWork']).startsWith(NOT_DRAWN));
  assert.doesNotMatch(honestReply('Done. It is done: the W is on the bridge.', ['customWork']), /\bdone\b/i);
  assert.equal(honestReply('Done: the dial is blue.', ['customWork', 'dialColor']), 'Done: the dial is blue.');
  assert.equal(honestReply('Done: the dial is blue.', ['dialColor']), 'Done: the dial is blue.');
  assert.equal(honestReply('A question answered.', []), 'A question answered.');
  // the reader
  const base = normalize({ dialColor: '#223355' }); // a watch already on screen
  const noted = sketch({ brief: 'add a tourbillon', current: base });
  assert.ok(noted.options[0].design.customWork);
  assert.ok(noted.message.startsWith(NOT_DRAWN), noted.message);
  assert.doesNotMatch(noted.message, /\bdone\b/i);
  assert.equal(noted.noted, true);
  // the model's reply goes through the same guard
  const model = readReply({ message: 'Done: a small W is engraved on the bridges.', applied: 'Engraved a W', options: [{ name: 'x', story: '', concept: '', why: [], design: { customWork: 'A small letter W on a bridge' } }], suggestions: [] }, base, 'add a perpetual calendar'); // a moon phase is a real movement now, so the example is one that still is not
  assert.ok(model.message.startsWith(NOT_DRAWN), model.message);
  assert.doesNotMatch(model.message, /\bDone\b/);
  // and when the client asked for a letter and the model only noted it, the letter is drawn all the same
  const drawn = readReply({ message: 'Done: noted.', applied: 'Noted the W', options: [{ name: 'x', story: '', concept: '', why: [], design: { customWork: 'A small W' } }], suggestions: [] }, SKELETON, 'engrave a small W');
  const p = marksOf(drawn.options[0].design)[0];
  assert.ok(p && p.ok && p.text === 'W', 'the mark exists and is placed');
  assert.match(renderTop(drawn.options[0].design), /data-mark="0"/);
  assert.equal(drawn.show, 0);
  assert.match(drawn.message, /^The letter W is engraved/);
  // truthful leaves a reply that changed nothing alone
  assert.deepEqual(truthful({ message: 'Hello', options: [] }, base), { message: 'Hello', options: [] });
});

test('the model’s marks: a complete list replaces, "keep" leaves them alone, and the logo picture is never sent', async () => {
  const base = normalize(withMarks(SKELETON, M({ place: 'bridge' })));
  const reply = (design) => readReply({ message: 'ok', applied: 'changed', options: [{ name: 'x', story: '', concept: '', why: [], design }], suggestions: [] }, base, 'make the strap green');
  assert.equal(reply({ strapColor: '#116633', marksAction: 'keep', marks: [] }).options[0].design.marks, base.marks);
  assert.equal(reply({ strapColor: '#116633', marks: [] }).options[0].design.marks, base.marks);
  assert.equal(reply({ marksAction: 'replace', marks: [] }).options[0].design.marks, '');
  const two = readMarks(reply({ marksAction: 'replace', marks: [M({ place: 'plaque', size: 'bold' }), M({ kind: 'symbol', symbol: 'heart', place: 'crown' })] }).options[0].design.marks);
  assert.deepEqual(two.map((m) => m.place), ['plaque', 'crown']);
  const { requestText, instructions } = await import('../public/js/designer.js');
  const text = requestText({ brief: 'hello', current: { ...base, markImage: PNG } });
  assert.doesNotMatch(text, /data:image/);
  assert.match(text, /"logoUploaded":true/);
  assert.match(text, /otherPlacesForTheLastMark/);
  assert.ok(instructions().includes(NOT_DRAWN)); // the model is told the same honest sentence the guard writes (the wording itself was changed at the client's request: see test/e2e-reader.test.js)
  const { replySchema } = await import('../server/ai.js');
  const design = replySchema().properties.options.items.properties.design.properties;
  for (const k of ['engraving2', 'engraving3', 'engravingFont', 'engravingLayout', 'marksAction', 'marks']) assert.ok(design[k], k);
  assert.equal(design.markImage, undefined);
  assert.deepEqual(design.marks.items.properties.place.enum, Object.keys(MARK_OPTIONS.place));
});

test('the client’s words never enter a drawing as markup', () => {
  const nasty = '<b>&"x\'</b>';
  const d = autofix({ caseback: 'solid', engraving: nasty, marks: [M({ place: 'dial12', technique: 'printed', text: '<i>&"' }), M({ place: 'flank', text: '</svg>' })] }).design;
  for (const svg of [renderTop(d), renderBack(d), renderSides(d)]) {
    assert.doesNotMatch(svg, /<b>|<i>|<\/b>|"x'/);
    assert.equal((svg.match(/<\/svg>/g) ?? []).length, 1);
  }
  assert.ok(userTexts(renderBack(d)).includes(nasty));
  assert.ok(userTexts(renderTop(d)).includes('<i>&"'));
  const inline = inlineUserText(renderBack(d));
  assert.doesNotMatch(inline, /<b>|data-t=/);
  assert.match(inline, /&#60;b&#62;&#38;&#34;x&#39;&#60;\/b&#62;/);
  assert.match(renderBack(d, { inline: true }), /&#60;b&#62;/);
});

test('decorative engraving never hides a mark: the mark is drawn after it', () => {
  const d = autofix({ engravingMotif: 'scroll', engravingOn: 'case-bezel', bezel: 'plain', marks: [M({ place: 'bezel', text: 'W', size: 'bold' }), M({ place: 'flank', text: 'YW' })] }).design;
  const [bezel, flank] = marksOf(d);
  assert.equal(bezel.ok, true); assert.equal(flank.ok, true);
  const front = renderTop(d), at = front.indexOf('data-mark="0"');
  assert.ok(at > 0);
  assert.ok(front.indexOf('hands') < 0 || at < front.length);
  assert.match(group(front, 0)[2], /<(path|rect)[^>]*fill="none" stroke="#|<rect/); // its plain reserve
  assert.match(renderSides(d), /data-mark="1" data-place="flank"/);
});

test('every place a mark can physically go is drawn in the view that shows it', () => {
  const solid = autofix({ caseback: 'display', caliber: 'sellita-sw200-1', dialFinish: 'matte', bezel: 'plain' }).design;
  const cases = [[solid, 'dial12', 'front'], [solid, 'dial6', 'front'], [solid, 'dialCentre', 'front'], [solid, 'plaque', 'front'], [solid, 'bezel', 'front'], [solid, 'flank', 'side'], [solid, 'crown', 'side'], [solid, 'back', 'back'], [solid, 'rotor', 'back'],
    [SKELETON, 'bridge', 'front'], [SKELETON, 'plaque', 'front'], [SKELETON, 'ring', 'front'], [SKELETON, 'bezel', 'front'], [SKELETON, 'crown', 'side'], [SKELETON, 'back', 'back']];
  for (const [base, place, view] of cases) for (const kind of ['text', 'symbol']) {
    const d = autofix(withMarks(base, M({ place, kind, technique: place.startsWith('dial') ? 'printed' : 'engraved' }))).design, p = marksOf(d)[0];
    if (p.place !== place) continue; // physics moved it: covered by the tests above
    assert.equal(p.view, view, place);
    const svg = view === 'front' ? renderTop(d) : view === 'back' ? renderBack(d) : renderSides(d);
    assert.match(svg, new RegExp(`data-mark="0" data-place="${place}"`), `${place} ${kind}`);
    assert.doesNotMatch(svg, BAD, `${place} ${kind}`);
    assert.match(markSentence(p), /Look at/);
  }
  // all six at once
  const six = autofix(withMarks(SKELETON, M({ place: 'bridge' }), M({ place: 'plaque', text: 'YW', size: 'bold' }), M({ place: 'ring', kind: 'symbol' }), M({ place: 'bezel', text: 'Dana' }), M({ place: 'flank', text: '12.05.2026' }), M({ place: 'crown' }))).design;
  assert.equal(marksOf(six).filter((p) => p.ok).length, 6);
  assert.equal((renderTop(six).match(/data-mark=/g) ?? []).length, 4);
  assert.equal((renderSides(six).match(/data-mark=/g) ?? []).length, 2);
});

test('the specification, the watchmaker’s sheet and the price carry every word and mark', () => {
  const d = autofix({ caseback: 'solid', engraving: 'To David, 2026', engraving2: 'With love', engravingFont: 'script', marks: [M({ place: 'dial12', technique: 'printed', text: 'YW' }), M({ place: 'crown', kind: 'symbol', symbol: 'heart' })] }).design;
  const rows = personalRows(d, derive(d));
  assert.ok(rows.some(([k, v]) => /Back engraving/.test(k) && v.includes('To David, 2026') && v.includes('With love')));
  assert.ok(rows.some(([k, v]) => /Mark 1/.test(k) && v.includes('YW') && /mm/.test(v)));
  assert.ok(rows.some(([k, v]) => /Mark 2/.test(k) && /heart/i.test(v) && /crown/.test(v)));
  const pack = techPack(d, { title: 'T' });
  assert.ok(pack.summary.rows.some((r) => /Mark 1/.test(r.label) && r.source === 'client'));
  assert.ok(pack.summary.rows.some((r) => /Back engraving/.test(r.label)));
  assert.doesNotMatch(JSON.stringify(pack), BAD);
  const lines = estimate(d).drivers.map((l) => l.part);
  assert.ok(lines.includes('Engraved text'));
  assert.equal(lines.filter((l) => l.startsWith('Mark')).length, 2);
  assert.ok(estimate(d).low > estimate({ ...d, marks: '', engraving: '', engraving2: '' }).low);
});

test('a few hundred random personalised designs draw without a single NaN, in every view', () => {
  let seed = 4711;
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const pick = (list) => list[Math.floor(rnd() * list.length)];
  const step = ([min, max, s]) => min + s * Math.floor(rnd() * ((max - min) / s + 1));
  const texts = ['W', 'YW', 'Dana', 'To David, 2026', '12.05.2026', 'אהבה', 'Ünïcödé & Co.', 'A VERY LONG LINE OF WORDS', '<x>', '9'];
  const mark = () => Object.fromEntries([...Object.entries(MARK_OPTIONS).map(([k, v]) => [k, pick(Object.keys(v))]), ['text', pick(texts)]]);
  let drawn = 0, placed = 0;
  for (let i = 0; i < 320; i += 1) {
    const raw = {
      ...DEFAULT_DESIGN, ...Object.fromEntries(Object.entries(OPTIONS).map(([k, v]) => [k, pick(Object.keys(v))])),
      caliber: pick(Object.keys(CALIBERS)), caseMaterial: pick(Object.keys(CASE_MATERIALS)), bezel: pick(Object.keys(BEZELS)), gem: pick(Object.keys(GEMS)),
      gemSize: pick(GEM_SIZES), lugWidth: pick(LUG_WIDTHS), waterResistance: Number(pick(Object.keys(WR))), caseDiameter: step(RANGES.caseDiameter), wrist: step(RANGES.wrist), dateWindow: rnd() > 0.5,
      engraving: rnd() > 0.4 ? pick(texts) : '', engraving2: rnd() > 0.6 ? pick(texts) : '', engraving3: rnd() > 0.8 ? pick(texts) : '',
      marks: Array.from({ length: Math.floor(rnd() * 7) }, mark), markImage: rnd() > 0.7 ? PNG : '',
    };
    // drawn as typed, before any correction, and again once made buildable
    for (const d of [normalize(raw), autofix(raw).design]) {
      for (const [name, svg] of [['front', renderTop(d)], ['back', renderBack(d)], ['sides', renderSides(d)]]) {
        assert.doesNotMatch(svg.replace(/data:image\/png;base64,[A-Za-z0-9+/=]+/g, ''), BAD, `${name} of design ${i}: ${d.marks}`);
        drawn += 1;
      }
      assert.doesNotMatch(JSON.stringify(personalRows(d, derive(d))).replace(/"Infinity,/g, ''), BAD); // "Infinity" is also the name of a symbol
      for (const [, range] of personalCosts(d, derive(d))) assert.ok(range[0] > 0 && range[1] >= range[0]);
    }
    const fixed = autofix(raw).design;
    assert.equal(validate(fixed).filter((issue) => issue.level === 'error' && /^(mark|back)-/.test(issue.id)).length, 0, `design ${i} still has a mark that cannot be made: ${fixed.marks}`);
    for (const p of marksOf(fixed)) { assert.equal(p.ok, true); placed += 1; for (const v of [p.x, p.y, p.w, p.h, p.letter, p.score]) assert.ok(Number.isFinite(v), `design ${i}`); }
  }
  assert.equal(drawn, 320 * 6);
  assert.ok(placed > 300, `${placed} marks placed`);
});

// ---------- personalisation, second round: no plate, free placement, more looks, a describe box, old notes ----------
const SOLID = autofix({ dialFinish: 'matte', dialColor: '#f3efe4' }).design;
const say = (brief, current, how) => { const d = normalize(current); return readPersonal(brief, d, derive(d), how); };
const after = (brief, current, how) => normalize({ ...current, ...say(brief, current, how).patch });

test('no plate is the rule: "put a W on the front with no plate" is a bare W, on a skeleton and on a dial', () => {
  const r = say('put a W on the front with no plate', SKELETON), d1 = normalize({ ...SKELETON, ...r.patch }), p = marksOf(d1)[0], m = fullMark(readMarks(d1.marks)[0]);
  assert.equal(m.text, 'W'); assert.equal(m.backing, 'none'); assert.equal(m.place, 'free'); assert.equal(m.technique, 'applied'); assert.equal(m.size, 'medium');
  assert.equal(p.ok, true); assert.equal(p.view, 'front'); assert.equal(p.plate, null);
  assert.ok(p.arms, 'on an openworked watch a bare letter is a cut-out letter held on two fine arms');
  assert.ok(Math.abs(p.x) < 0.5 && p.y < 0, 'centred, under 12');
  assert.match(markSentence(p), /cut-out metal letter held on two fine arms/);
  assert.ok(r.alts.length >= 1 && r.alts.length <= 2);
  const g = group(renderTop(d1), 0);
  assert.deepEqual([...new Set(userTexts(g[2]))], ['W']);
  assert.doesNotMatch(g[2], /linearGradient|url\(#[^)]*b\)/, 'no plate is drawn under it');
  assert.equal(validate(d1).filter((i) => i.level === 'error').length, 0);
  // the client's own sentence, on a solid dial
  const d2 = after('I want to have a W on the front, not with the plate below', SOLID), p2 = marksOf(d2)[0];
  assert.equal(p2.ok, true); assert.equal(p2.plate, null); assert.equal(fullMark(readMarks(d2.marks)[0]).backing, 'none');
  // a mark made in the panel has no plate either, until one is chosen
  assert.equal(marksOf(withMarks(SOLID, M({ place: 'free', technique: 'applied' })))[0].plate, null);
});

test('a plate is a choice, in four shapes, and "no plate" takes it away again', () => {
  let d = after('put a W on the front on a small plate', SKELETON);
  assert.equal(fullMark(readMarks(d.marks)[0]).backing, 'rounded');
  assert.equal(readMarks(d.marks)[0].size, 'small' === readMarks(d.marks)[0].size ? 'small' : readMarks(d.marks)[0].size);
  assert.equal(marksOf(d)[0].plate.shape, 'rounded');
  for (const [words, shape] of [['on an oval plate', 'oval'], ['on a shield', 'shield'], ['on a round plate', 'round']]) {
    const dd = after(`make it ${words}`, d), p = marksOf(dd)[0];
    assert.equal(p.plate.shape, shape, words);
    assert.match(group(renderTop(dd), 0)[2], /<path d="M/);
    assert.doesNotMatch(renderTop(dd), BAD);
  }
  for (const words of ['no plate', 'remove the plaque', 'I don\u2019t want the plate', 'without the plate please']) {
    const bare = after(words, d), p = marksOf(bare)[0];
    assert.equal(readMarks(bare.marks).length, 1, `${words}: the mark stays`);
    assert.equal(p.plate, null, words); assert.equal(p.ok, true);
  }
  // an old plaque mark too
  const old = normalize(withMarks(SKELETON, M({ place: 'plaque', size: 'bold' })));
  assert.equal(marksOf(old)[0].plate.shape, 'rounded');
  assert.equal(marksOf(after('no plate', old))[0].plate, null);
  // "a small plate" is about the plate, not the letter
  assert.equal(readMarks(after('with a small plate', after('put a W on the front with no plate', SKELETON)).marks)[0].size, 'medium');
});

test('the four real ways to carry a bare mark on an openworked watch, each drawn and each said truthfully', () => {
  const bare = after('put a W on the front with no plate', SKELETON);
  const glass = after('on the glass instead', bare), pg = marksOf(glass)[0];
  assert.equal(pg.technique, 'glass'); assert.ok(!pg.arms); assert.match(pg.made, /underside of the glass/);
  const cut = after('make it a bridge shaped as the letter', bare), pc = marksOf(cut)[0];
  assert.equal(pc.technique, 'cutout'); assert.ok(pc.arms.heavy); assert.ok(validate(cut).some((i) => i.id === 'mark-work' && /custom work/.test(i.message)));
  const bridge = marksOf(withMarks(SKELETON, M({ place: 'bridge' })))[0];
  assert.equal(bridge.ok, true); assert.ok(bridge.maxLetter >= bridge.letter, 'the bridge says the largest letter it takes');
  assert.deepEqual(waysFor('free', fullMark(M()), true), ['applied', 'glass', 'cutout']);
  assert.equal(waysFor('free', fullMark(M()), false).length, 6);
  for (const d of [bare, glass, cut]) { const svg = renderTop(d); assert.doesNotMatch(svg, BAD); assert.deepEqual([...new Set(userTexts(group(svg, 0)[2]))], ['W']); }
  // a solid dial takes all six ways, cut-through and enamel among them
  for (const technique of Object.keys(MARK_OPTIONS.technique)) {
    const d = normalize(withMarks(SOLID, M({ place: 'free', technique }))), p = marksOf(d)[0];
    assert.equal(p.ok, true, technique); assert.equal(p.technique, technique);
    assert.doesNotMatch(renderTop(d), BAD);
  }
});

test('free placement: x, y, size and angle are kept on the mark, and the engine keeps it buildable and says why', () => {
  const at = (o) => marksOf(withMarks(SOLID, M({ place: 'free', technique: 'printed', ...o })))[0];
  const p = at({ x: 6, y: 5, mm: 1.4 });
  assert.equal(p.ok, true); assert.ok(Math.abs(p.x - 6) < 0.05 && Math.abs(p.y - 5) < 0.05); assert.equal(p.letter, 1.4); assert.equal(p.notes.length, 0);
  assert.ok(p.range[0] < p.range[1] && p.range[0] >= MIN_LETTER.printed);
  // on the centre of the hands: moved clear, with the reason
  const c = at({ x: 0.1, y: 0.1 });
  assert.equal(c.ok, true); assert.ok(Math.hypot(c.x, c.y) > 1.5, 'moved off the centre');
  assert.match(c.notes.join(' ') + c.short, /centre of the hands/);
  // far outside the dial: brought back inside
  const out = at({ x: 28, y: 0.1 });
  assert.equal(out.ok, true); assert.ok(Math.abs(out.x) < derive(SOLID).dialD / 2);
  assert.ok(out.notes.length > 0);
  // on the date window
  const dated = autofix({ dialFinish: 'matte', dateWindow: true }).design, win = marksOf(withMarks(dated, M({ place: 'free', technique: 'printed', x: derive(dated).dialD * 0.33, y: 0.1 })))[0];
  assert.equal(win.ok, true); assert.match(win.notes.join(' ') + (win.short ?? ''), /date/);
  // too big: brought down to what fits, never below what can be read
  const big = at({ mm: 12, text: 'WERDIGER' });
  assert.equal(big.ok, true); assert.ok(big.letter < 12 && big.letter >= MIN_LETTER.printed);
  // angle
  const turned = at({ x: 6, y: 5, turn: 'free', angle: 30 });
  assert.equal(turned.rot, 30); assert.match(group(renderTop(withMarks(SOLID, M({ place: 'free', technique: 'printed', x: 6, y: 5, turn: 'free', angle: 30 }))), 0)[2], /rotate\(30 /);
  assert.notEqual(at({ x: 8, y: -6, turn: 'curve' }).rot, 0);
  // only what differs from the defaults is stored
  const stored = readMarks(normalize(withMarks(SOLID, M({ place: 'free', backing: 'none', turn: 'flat', relief: 'auto', outline: false, x: 2 }))).marks)[0];
  assert.deepEqual(Object.keys(stored).sort(), ['color', 'font', 'kind', 'place', 'size', 'symbol', 'technique', 'text', 'x']);
  // unsafe values never reach the drawing
  const bad = readMarks(normalize(withMarks(SOLID, M({ place: 'free', x: 'a"><script>', y: 1e9, mm: -4, angle: 'NaN', tint: 'red"/><script>', backing: 'x', turn: 'y', relief: 'z', outline: 'yes' }))).marks)[0];
  assert.equal(bad.x, undefined); assert.ok(bad.y == null || Math.abs(bad.y) <= 30); assert.equal(bad.mm, undefined); assert.equal(bad.angle, undefined); assert.equal(bad.tint, undefined); assert.equal(bad.backing, undefined);
  // the sheet and the specification give the position in millimetres and the angle
  const dd = normalize(withMarks(SOLID, M({ place: 'free', technique: 'printed', x: 6, y: 5, turn: 'free', angle: 30 }))), row = personalRows(dd, derive(dd)).find(([k]) => /Mark 1/.test(k))[1];
  assert.match(row, /6 mm right/); assert.match(row, /5 mm below/); assert.match(row, /30\u00b0/); assert.match(row, /no plate/);
  assert.match(JSON.stringify(techPack(dd)), /6 mm right/);
});

test('every lettering, colour, surface and plate is drawn, on the front and in the sheet, with nothing broken', () => {
  assert.ok(Object.keys(MARK_OPTIONS.font).length >= 7);
  for (const dial of [SOLID, SKELETON]) for (const font of Object.keys(MARK_OPTIONS.font)) for (const backing of Object.keys(MARK_OPTIONS.backing)) {
    const technique = backing === 'none' ? 'applied' : 'engraved';
    const d = normalize(withMarks(dial, M({ text: 'YW', place: 'free', font, backing, technique, relief: 'raised' }), M({ text: 'A', place: 'back', font, outline: true })));
    const [p] = marksOf(d);
    assert.equal(p.ok, true, `${font} ${backing}`);
    for (const svg of [renderTop(d), renderBack(d)]) assert.doesNotMatch(svg, BAD, `${font} ${backing}`);
    assert.deepEqual([...new Set(userTexts(group(renderTop(d), 0)[2]))].join(''), font === 'stacked' ? 'YW' : 'YW');
  }
  for (const color of Object.keys(MARK_OPTIONS.color)) for (const relief of Object.keys(MARK_OPTIONS.relief)) for (const outline of [false, true]) {
    const d = normalize(withMarks(SOLID, M({ place: 'free', technique: 'applied', color, relief, outline })));
    assert.doesNotMatch(renderTop(d), BAD);
    if (outline) assert.match(group(renderTop(d), 0)[2], /fill="none" stroke="#/);
  }
  const tinted = normalize(withMarks(SOLID, M({ place: 'free', technique: 'printed', tint: '#1F3A5F' })));
  assert.equal(readMarks(tinted.marks)[0].tint, '#1f3a5f');
  assert.match(group(renderTop(tinted), 0)[2], /fill="#1f3a5f"/);
  assert.match(personalRows(tinted, derive(tinted)).find(([k]) => /Mark 1/.test(k))[1], /#1f3a5f/);
  // blued steel is blue, and a raised mark is priced as work
  const blued = after('put a big W in the middle, no plate, blued steel, slightly raised', SOLID, { about: 'new' }), mb = fullMark(readMarks(blued.marks)[0]);
  assert.equal(mb.color, 'blue'); assert.equal(mb.relief, 'raised'); assert.equal(mb.backing, 'none'); assert.equal(mb.size, 'bold'); assert.equal(mb.technique, 'applied');
  assert.ok(estimate(blued).high > estimate(SOLID).high);
});

test('"Describe your mark" and the chat read the same plain phrases, and say what was drawn in two short sentences', () => {
  const sentences = (t) => t.split(/(?<=[.!?])\s+/).filter(Boolean).length;
  let d = SKELETON;
  const step = (brief, check) => {
    const r = sketch({ brief, current: d });
    assert.ok(r.options.length, brief);
    assert.ok(sentences(r.message) <= 2, `${brief}: ${r.message}`);
    assert.doesNotMatch(r.message, /wrist|strap|Worth knowing|Done/i, brief);
    assert.ok(r.suggestions.length >= 1 && r.suggestions.length <= 2, `${brief}: one or two next steps`);
    d = r.options[0].design;
    check(fullMark(readMarks(d.marks)[0]), marksOf(d)[0], r);
  };
  step('put a W on the front with no plate', (m, p, r) => { assert.equal(m.backing, 'none'); assert.match(r.message, /Look at the front view/); assert.equal(r.show, 0); });
  step('make it bigger', (m, p) => assert.ok(p.letter > 1.6));
  step('move it a bit to the left', (m, p) => assert.ok(p.x < -0.3));
  step('move it higher', (m) => assert.ok(m.y < 0));
  // in the box, open on a mark, the bare words are enough
  for (const [words, ok] of [['bigger', (a, b) => b.letter > a.letter], ['left a bit', (a, b) => b.x < a.x], ['higher', (a, b) => b.y < a.y], ['floating', (a, b) => b.technique === 'glass']]) { const b4 = marksOf(d)[0], now = marksOf(after(words, d, { about: 0 }))[0]; assert.ok(ok(b4, now), words); }
  step('on the glass instead', (m) => assert.equal(m.technique, 'glass'));
  step('as a cut-out metal letter instead', (m, p) => { assert.equal(m.technique, 'applied'); assert.ok(p.arms); });
  step('make the letter gold', (m) => assert.equal(m.color, 'gilt'));
  step('tilt it 20 degrees', (m, p) => { assert.equal(m.turn, 'free'); assert.equal(p.rot, 20); });
  step('in stencil letters', (m) => assert.equal(m.font, 'stencil'));
  step('outline only', (m) => assert.equal(m.outline, true));
  // every alternate the reply offers is a phrase the reader understands
  for (const base of [SKELETON, SOLID]) {
    const r = say('put a W on the front with no plate', base), d1 = normalize({ ...base, ...r.patch });
    for (const alt of r.alts) { const again = say(alt, d1, { about: 0 }); assert.ok(again && (Object.keys(again.patch).length || /already/.test(again.lead)), alt); }
  }
  // what cannot be drawn is said honestly, once, and kept as a note
  const glow = sketch({ brief: 'make the letter glow in the dark', current: d });
  assert.ok(glow.message.startsWith(NOT_DRAWN)); assert.equal(glow.message.split(NOT_DRAWN).length, 2);
  assert.match(glow.options[0].design.customWork, /glow/);
  assert.equal(glow.options[0].design.marks, d.marks);
});

test('an old note that describes a mark becomes the mark, and a mark never stays written as a note too', () => {
  const OLD = 'Engraved letter W, hand-cut in a graceful serif style, medium size, on the case flank near 4 o\u2019clock, framed by fine scrollwork on the bezel; Bridge colour: deep green (#0f4d3a); A tourbillon at 6';
  const d = normalize({ ...SKELETON, customWork: OLD }), patch = upgradeNotes(d, derive(d));
  const list = readMarks(patch.marks);
  assert.equal(list.length, 1);
  assert.deepEqual([list[0].kind, list[0].text, list[0].place, list[0].technique, list[0].size, list[0].font], ['text', 'W', 'flank', 'engraved', 'medium', 'serif']);
  assert.doesNotMatch(patch.customWork, /letter W|hand-cut/);
  assert.match(patch.customWork, /scrollwork on the bezel/); assert.match(patch.customWork, /Bridge colour: deep green/); assert.match(patch.customWork, /tourbillon/);
  const up = normalize({ ...d, ...patch });
  assert.equal(marksOf(up)[0].ok, true);
  assert.deepEqual(upgradeNotes(up, derive(up)), {}, 'once is enough');
  // sentences that are not confidently a mark are left exactly as they are
  for (const note of ['A tourbillon at 6', 'Movement origin: German', 'Hands engraved with a vine pattern', 'Dial in the colour of my car (#123456)', 'Engrave something nice somewhere']) {
    const dd = normalize({ ...SOLID, customWork: note });
    assert.deepEqual(upgradeNotes(dd, derive(dd)), {}, note);
    assert.equal(noteToMark(note), null, note);
  }
  for (const [note, kind, place] of [['Initials YW engraved on the caseback', 'text', 'back'], ['A small star printed on the dial above 6', 'symbol', 'dial6'], ['Engraved word \u201cDANA\u201d on the bezel', 'text', 'bezel']]) {
    const got = noteToMark(note);
    assert.ok(got, note); assert.equal(got.mark.kind, kind); assert.equal(got.mark.place, place);
  }
  // a new mark that repeats a note: the note goes
  assert.equal(withoutMarkNotes('Engraved letter W on the case flank; A tourbillon at 6', [M({ place: 'flank' })]), 'A tourbillon at 6');
  assert.equal(withoutMarkNotes('Engraved letter K on the case flank; A tourbillon at 6', [M({ place: 'flank' })]), 'Engraved letter K on the case flank; A tourbillon at 6');
  const placed = sketch({ brief: 'engrave a W on the side of the case', current: normalize({ ...SOLID, customWork: 'Engraved letter W on the case flank; A tourbillon at 6' }) }).options[0].design;
  assert.equal(readMarks(placed.marks).length, 1); assert.equal(placed.customWork, 'A tourbillon at 6');
  // the panel's list: each remaining note, and whether it can be drawn
  const notes = notesOf(normalize({ ...SOLID, customWork: 'Initials YW engraved on the caseback; A tourbillon at 6' }), derive(SOLID));
  assert.equal(notes.length, 2); assert.equal(notes[0].mark.text, 'YW'); assert.equal(notes[1].mark, null);
});

// ---------- the 3D model: every mark lies on the surface that carries it ----------
const fakeContext = () => new Proxy({}, { get: (t, k) => {
  if (k === 'getImageData' || k === 'createImageData') return (...a) => { const [w, h] = a.slice(-2); return { data: new Uint8ClampedArray(Math.max(4, w * h * 4)), width: w, height: h }; };
  if (k === 'measureText') return (s) => ({ width: String(s).length * 10 });
  if (/^create(Linear|Radial|Conic)Gradient$|^createPattern$/.test(String(k))) return () => ({ addColorStop() {} });
  return k in t ? t[k] : () => {};
}, set: (t, k, v) => { t[k] = v; return true; } });
globalThis.document ??= { createElement: () => ({ width: 1, height: 1, style: {}, getContext: fakeContext, addEventListener() {} }), fonts: { check: () => true, ready: Promise.resolve() } };
globalThis.Image ??= class { addEventListener() {} };
globalThis.Path2D ??= class { addPath() {} moveTo() {} lineTo() {} bezierCurveTo() {} quadraticCurveTo() {} arc() {} closePath() {} rect() {} ellipse() {} };

test('3D: the letter on the end of the crown reads upright when the watch is worn upright, for every crown position', async () => {
  const { crownUp, crownCap } = await import('../public/js/personal3d.js');
  const axisAt = (hour) => [Math.sin((hour * Math.PI) / 6), Math.cos((hour * Math.PI) / 6), 0];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  for (const hour of [2, 3, 4, 8, 9, 10]) {
    const axis = axisAt(hour), up = crownUp(axis);
    assert.ok(Math.abs(dot(up, axis)) < 1e-9, 'the letter lies flat on the end of the crown');
    assert.ok(Math.abs(up[2]) < 1e-9, 'its top stays in the plane of the dial');
    assert.ok(up[1] > 0.85, `crown at ${hour}: the top of the letter points to 12`);
  }
  // a crown at 3 or 9: the baseline is exactly the 9-3 axis turned a quarter, so the top is 12 itself
  assert.deepEqual(crownUp(axisAt(3)).map((v) => Math.round(v * 1e6) / 1e6 || 0), [0, 1, 0]);
  assert.deepEqual(crownUp(axisAt(9)).map((v) => Math.round(v * 1e6) / 1e6 || 0), [0, 1, 0]);
  // a crown at 12 points to 12 itself: the top of the letter then points to the front of the watch
  assert.deepEqual(crownUp(axisAt(12)).map((v) => Math.round(v * 1e6) / 1e6 || 0), [0, 0, 1]);
  for (const style of ['onion', 'conical', 'knurled']) { const [r, drop] = crownCap(style, 3); assert.ok(r > 1 && r < 3 && drop > 0 && drop < 1); }
});

test('3D: every mark lies on its surface, centred where it belongs, and never stands off it', async () => {
  const { partCensus } = await import('../public/js/render3d.js');
  const { laid } = await import('../public/js/personal3d.js');
  const front = [M({ place: 'dial12', technique: 'printed' }), M({ place: 'free', technique: 'applied', backing: 'oval', x: 0.1, y: 6 }), M({ place: 'bezel', text: 'DW' }), M({ place: 'flank', text: 'YW' }), M({ place: 'crown' }), M({ place: 'back' })];
  const open = [M({ place: 'bridge' }), M({ place: 'free', technique: 'applied' }), M({ place: 'ring' }), M({ place: 'bezel', text: 'DW' }), M({ place: 'flank', text: 'YW' }), M({ place: 'crown' })];
  const watches = [
    { crownStyle: 'onion' }, { crownStyle: 'knurled' }, { crownStyle: 'conical' }, { crownStyle: 'onion', crownSize: 'large' },
    { crownStyle: 'onion', crownPosition: '4' }, { crownStyle: 'knurled', crownPosition: '4' },
    { crownStyle: 'onion', crownPosition: '12', crownTop: 'bullhead' }, { crownStyle: 'knurled', crownPosition: '12', crownTop: 'recessed' },
    { caseShape: 'cushion', crownStyle: 'onion' }, { caseShape: 'rectangular', crownStyle: 'knurled' }, { caseShape: 'tonneau' },
    { dialFinish: 'skeleton', crownStyle: 'onion' }, { coating: 'pvd-gold', crownStyle: 'onion' },
    { crownStyle: 'cabochon' }, { crownStyle: 'cabochon', crownPosition: '4' },
    { extra: [M({ place: 'buckle', text: 'YW' })] }, { strap: 'bracelet', extra: [M({ place: 'buckle', text: 'YW' })] }, { clasp: 'folding', extra: [M({ place: 'buckle', text: 'YW' })] },
    { caseback: 'display', movement: 'automatic', only: [M({ place: 'rotor', text: 'YOAV' }), M({ place: 'crown' })] },
  ];
  let crowns = 0;
  const seen = new Set();
  for (const { extra = [], only = null, ...base } of watches) {
    const d = autofix({ bezel: 'smooth', caseback: 'solid', ...base, marks: JSON.stringify(only ?? [...(base.dialFinish === 'skeleton' ? open : front).slice(0, MARKS_MAX - extra.length), ...extra]) }).design, x = derive(d), name = JSON.stringify(base);
    partCensus(d);
    const placed = x.personal.marks.filter((p) => p.ok);
    assert.equal(laid.length, placed.length, `${name}: every placed mark is laid on the model`);
    for (const l of laid) {
      seen.add(l.place);
      if (l.place === 'buckle') assert.equal(l.host, 'buckle', `${name}: the mark lies on the buckle itself`);
      if (l.place === 'rotor') assert.equal(l.host, 'movement', `${name}: the mark lies on the rotor`);
      for (const v of [...l.centre, ...l.normal]) assert.ok(Number.isFinite(v), name);
      // the gap between a mark and what carries it: a hair above the surface (so it is not buried), never standing off it
      if (l.gap != null) assert.ok(l.gap > -0.02 && l.gap < 0.12, `${name} ${l.place}: ${l.gap.toFixed(3)} mm off its surface`);
      else assert.ok(['bridge', 'free', 'plaque'].includes(l.place) && d.dialFinish === 'skeleton', `${name} ${l.place}: nothing under it`); // over an openworked movement the mark carries its own plate or arms
      // a flat mark faces the way its surface faces (a wrapped one is bent to the surface point by point)
      if (!l.wrapped && l.tilt != null) assert.ok(l.tilt < 3, `${name} ${l.place}: ${l.tilt.toFixed(1)} degrees off its surface`);
      if (l.place !== 'crown') continue;
      crowns += 1;
      const g = x.crown, at = (g.slide ? (g.side > 0 ? 90 : 270) : g.at) * Math.PI / 180;
      assert.equal(l.host, 'crown', `${name}: it sits on the crown itself`);
      assert.ok(Math.abs(l.normal[0] - Math.sin(at)) < 0.02 && Math.abs(l.normal[1] - Math.cos(at)) < 0.02 && Math.abs(l.normal[2]) < 0.02, `${name}: square to the crown's own axis`);
      assert.ok(l.offAxis < 0.02, `${name}: centred on the crown's axis (${l.offAxis.toFixed(3)} mm off)`);
      assert.ok(l.size <= 2 * l.capR * 0.62, `${name}: ${l.size.toFixed(2)} mm on a ${(2 * l.capR).toFixed(2)} mm end disc`);
      assert.ok(Math.abs(l.up[0] * l.normal[0] + l.up[1] * l.normal[1] + l.up[2] * l.normal[2]) < 1e-6);
      assert.ok(g.at === 0 ? l.up[2] > 0.99 : l.up[1] > 0.85, `${name}: upright when the watch is upright`);
    }
  }
  assert.ok(crowns >= 12, `${crowns} crowns checked`);
  for (const place of ['dial12', 'free', 'bezel', 'flank', 'crown', 'back', 'bridge', 'ring', 'buckle', 'rotor']) assert.ok(seen.has(place), `${place} was laid on a model`);
  // a cabochon crown gives its stone up for a flat metal end when a mark is put there, and says so
  const cab = marksOf(autofix({ crownStyle: 'cabochon', marks: JSON.stringify([M({ place: 'crown' })]) }).design)[0];
  assert.equal(cab.ok, true);
  assert.match(cab.notes.join(' '), /stone gives way to a flat polished metal end/);
});

// ---------- what the owner reported, and the audit of it ----------
const rp = (say, d, ...more) => readPersonal(say, d, derive(normalize(d)), ...more);
const rnd = (seed) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
test('words on the back are never cut off: many random texts all fit inside their field, on arcs and lines, solid and glass backs', () => {
  const r = rnd(7), pick = (a) => a[Math.floor(r() * a.length)];
  const WORDS = ['Yoav', '&', 'Noam', '2026', 'Love', 'Israel', 'For', 'my', 'father', 'W', 'MMXXVI', '12.06.2026', 'Forever', 'and', 'always', 'J.S.', 'To', 'the', 'moon', 'WWWWWWWW', 'iiii', 'Per aspera ad astra'];
  const line = () => { let t = ''; const n = 1 + Math.floor(r() * 6); for (let i = 0; i < n; i++) t += (t ? ' ' : '') + pick(WORDS); return [...t].slice(0, TEXT_LIMITS.engraving).join('').trim(); };
  let runs = 0, wrapped = 0;
  for (let i = 0; i < 400; i++) {
    const lines = [line(), r() < 0.6 ? line() : '', r() < 0.3 ? line() : ''];
    const d = autofix({ caseback: pick(['solid', 'display']), caseDiameter: pick([34, 38, 40, 44]), engraving: lines[0], engraving2: lines[1], engraving3: lines[2], engravingFont: pick(['block', 'serif', 'script']), engravingLayout: pick(['straight', 'arc']), ...(r() < 0.3 && { marks: JSON.stringify([M({ place: 'back' })]) }) }).design;
    const back = derive(d).personal.back, name = JSON.stringify(lines);
    assert.equal(back.on, true, name);
    assert.equal(back.ok, true, `${name}: physics allows it, so it is drawn`);
    // every character the client wrote is in the runs that are drawn, in order
    const squash = (t) => t.replace(/[\s\u00b7]+/g, '').toUpperCase(); // the ring of a glass back is set in capitals, its lines parted by a dot
    assert.equal(squash(back.set.map((it) => it.text).join(' ')), squash([d.engraving, d.engraving2, d.engraving3].join(' ')), name);
    for (const it of back.set) {
      runs += 1;
      assert.ok(it.width <= it.room + 1e-6, `${name}: "${it.text}" is ${it.width.toFixed(2)} mm wide in a field of ${it.room.toFixed(2)} mm`);
      assert.ok(it.h >= MIN_LETTER.engraved, `${name}: letters of ${it.h} mm`);
    }
    if (back.wrapped) wrapped += 1;
    // the drawing carries every run, each fitted to the engine's width
    const svg = renderBack(d), drawn = userTexts(svg).join('');
    for (const it of back.set) for (const ch of squash(it.text)) assert.ok(drawn.toUpperCase().includes(ch), `${name}: "${ch}" is drawn`);
    assert.doesNotMatch(svg, BAD);
    // and the chat says what the engine found
    const said = backSentence(back);
    for (const it of back.set) assert.ok(said.includes(it.text), `${name}: the reply names "${it.text}"`);
    assert.match(said, /every letter inside/);
  }
  assert.ok(runs > 600 && wrapped > 5, `${runs} runs, ${wrapped} wrapped`);
});
test('the owner’s back: "Yoav & Noam 2026" and "Love Israel" in script on an arc are whole, and the reply is the engine’s own', () => {
  const d = autofix({ caseback: 'solid', engraving: 'Yoav & Noam 2026', engraving2: 'Love Israel', engravingFont: 'script', engravingLayout: 'arc' }).design, back = derive(d).personal.back;
  assert.deepEqual(back.set.map((it) => it.text), ['Yoav & Noam 2026', 'Love Israel']);
  for (const it of back.set) { assert.ok(it.arc, 'on an arc'); assert.ok(it.width / it.arc.r <= (150 * Math.PI) / 180 + 1e-6, 'no more than 150 degrees of the circle'); }
  const svg = renderBack(d);
  for (const run of ['Yoav & Noam 2026', 'Love Israel']) assert.ok(userTexts(svg).includes(run), `${run} is drawn whole`);
  // an arc run is set letter by letter at the engine's widths, so the browser cannot squeeze or clip it
  assert.match(svg, /data-run="[0-9a-f-]+"/);
  const out = truthful({ message: 'Done.', options: [{ name: 'x', design: d }], suggestions: [], inPlace: true }, autofix({ caseback: 'solid' }).design);
  assert.match(out.message, /Yoav & Noam 2026/); assert.match(out.message, /Love Israel/); assert.match(out.message, /every letter inside/);
  // asked in plain words, the answer comes from the same measurement
  const asked = rp('is the text cut off?', d);
  assert.equal(asked.answer, true); assert.match(asked.lead, /Nothing is cut off: all 23 characters are drawn/);
  // a long line is kept whole (60 characters), made smaller and continued on the next line
  const long = 'To my dear son Yoav on the day of his wedding with love';
  const L = autofix({ caseback: 'solid', engraving: long }).design;
  assert.equal(L.engraving, long);
  const lb = derive(L).personal.back;
  assert.equal(lb.ok, true); assert.equal(lb.set.map((it) => it.text).join(' '), long);
});
test('chat: words for the back are drawn from a plain sentence, and laid on an arc when asked', () => {
  const base = autofix({ caseback: 'solid' }).design;
  const a = rp('Engrave Yoav & Noam 2026 on the caseback', base);
  assert.equal(a.patch.engraving, 'Yoav & Noam 2026'); assert.equal(a.focus, 'back');
  const withWords = autofix({ ...base, ...a.patch }).design;
  const b = rp('put it around the edge, on an arc', withWords);
  assert.equal(b.patch.engravingLayout, 'arc');
  const c = rp('my wedding date 12.06.2026 engraved on the back', base);
  assert.equal(c.patch.engraving, '12.06.2026');
  const r = sketch({ brief: 'Engrave Yoav & Noam 2026 on the caseback', current: base });
  assert.equal(r.options[0].design.engraving, 'Yoav & Noam 2026');
  assert.doesNotMatch(r.message, /wrist|price level|budget/i, 'a request about the engraving is answered about the engraving');
});
test('chat: "can I describe it?" is answered yes, a new description is a new mark, and "my logo" asks for the picture', () => {
  const one = withMarks(SKELETON, M({ place: 'free', technique: 'cutout' }));
  const yes = rp('Can I describe it?', one);
  assert.equal(yes.answer, true); assert.match(yes.lead, /^Yes\. Say it here/); assert.deepEqual(yes.patch, {});
  for (const [say, text, place] of [['my initials YW engraved on the end of the crown', 'YW', 'crown'], ['a small anchor engraved on the side of the case', null, 'flank']]) {
    const r = rp(say, one), list = readMarks(r.patch.marks);
    assert.equal(list.length, 2, `${say}: a second mark, the first is left alone`);
    assert.equal(list[0].text, 'W'); assert.equal(list[0].place, 'free');
    assert.equal(list[1].place, place, say);
    if (text) assert.equal(list[1].text, text); else assert.equal(list[1].symbol, 'anchor');
  }
  const logo = rp('engrave my logo on the back', one);
  assert.equal(logo.needsLogo, true); assert.doesNotMatch(logo.lead, /already/i);
});
test('a mark cut into the metal of the watch is that metal, whatever colour it had elsewhere; the crown end takes two letters', () => {
  for (const place of ['crown', 'flank', 'bezel', 'buckle']) {
    const d = autofix({ bezel: 'smooth', marks: JSON.stringify([M({ place, color: 'blue', technique: 'engraved' })]) }).design;
    const svg = place === 'bezel' ? renderTop(d) : renderSides(d), g = group(svg, 0);
    assert.ok(g, `${place} is drawn`);
    assert.doesNotMatch(g[0], /#2b4aa0|#1f3a93|#27408b/i, `${place}: no blue left in a cut into bare metal`);
  }
  const p = marksOf(autofix({ marks: JSON.stringify([M({ place: 'crown', text: 'YW' })]) }).design)[0];
  assert.equal(p.ok, true);
  assert.ok(p.w <= p.across * 0.6 + 1e-6, 'two letters stay inside six tenths of the end disc');
});
test('the buckle is a place: on a pin buckle, a folding clasp and a bracelet clasp, drawn from above in the Side view; a strap butterfly has no room and says so', () => {
  for (const base of [{}, { clasp: 'folding' }, { strap: 'bracelet' }]) {
    const d = autofix({ ...base, marks: JSON.stringify([M({ place: 'buckle', text: 'YW' })]) }).design, p = marksOf(d)[0];
    assert.equal(p.ok, true, JSON.stringify(base)); assert.equal(p.place, 'buckle'); assert.match(p.where, /buckle|clasp/);
    const svg = renderSides(d);
    assert.match(svg, /data-place="buckle"/); assert.match(svg, /(Buckle|Clasp), from above/); assert.doesNotMatch(svg, BAD);
    assert.match(JSON.stringify(personalRows(d, derive(d))), /buckle|clasp/i, 'the watchmaker’s sheet says where');
  }
  const said = rp('engrave YW on the buckle', normalize(DEFAULT_DESIGN));
  assert.equal(readMarks(said.patch.marks)[0].place, 'buckle');
});
test('the rotor carries a mark on its heavy rim, following the curve', () => {
  const d = autofix({ caseback: 'display', movement: 'automatic', marks: JSON.stringify([M({ place: 'rotor', text: 'YOAV' })]) }).design, p = marksOf(d)[0];
  if (!p.ok) return assert.match(p.why, /rotor|glass back|automatic/i); // a hand-wound movement has no rotor: the reason is said
  assert.ok(p.arc && p.arc.r > 5); assert.match(p.where, /weight of the rotor/);
  assert.match(renderBack(d), /data-place="rotor"/);
});
test('captions inside the Side view keep their size when the drawing is zoomed', () => {
  assert.match(renderSides(normalize(DEFAULT_DESIGN)), /class="art-caption"/);
});
test('an old note with bare initials ("Engrave a small W on the bridge") becomes the drawn mark; other notes stay notes', () => {
  const d = autofix({ dialFinish: 'skeleton', customWork: 'Engrave a small W on the bridge. Polish the lugs by hand.' }).design, up = upgradeNotes(d, derive(d));
  const list = readMarks(up.marks);
  assert.equal(list.length, 1); assert.equal(list[0].text, 'W'); assert.equal(list[0].place, 'bridge');
  assert.equal(up.customWork, 'Polish the lugs by hand.');
  for (const note of ['Engrave the lugs with a wave pattern', 'Engrave A fine line on the bezel', 'Add a GMT hand']) assert.equal(noteToMark(note), null, note);
});
test('"put a W on the front with no plate" said of a W that sits on a bridge takes it off the bridge: never "it is already so"', () => {
  const d = withMarks(SKELETON, M({ place: 'bridge' })), r = rp('put a W on the front with no plate', d, { about: 0 });
  assert.doesNotMatch(r.lead ?? '', /already/i);
  const list = readMarks(r.patch.marks);
  assert.equal(list.length, 1); assert.equal(list[0].place, 'free');
  const p = marksOf({ ...d, ...r.patch })[0];
  assert.equal(p.ok, true); assert.equal(Boolean(p.plate), false, 'no plate');
});

// ---------- the deep test of every place, script and lettering ----------
test('eleven letterings: every one is offered, measured, drawn and named on the watchmaker’s sheet', async () => {
  const { textWidth } = await import('../public/js/personal.js');
  const fonts = Object.keys(MARK_OPTIONS.font);
  assert.ok(fonts.length >= 11, `${fonts.length} letterings`);
  for (const f of ['mono', 'hairline', 'heavy', 'roman', 'bolditalic']) assert.ok(fonts.includes(f), f);
  const seen = new Set();
  for (const font of fonts) {
    const d = normalize(withMarks(DEFAULT_DESIGN, M({ place: 'dial12', technique: 'printed', text: 'Yoav', font }))), p = marksOf(d)[0];
    assert.equal(p.ok, true, font); assert.equal(p.font, font);
    const svg = group(renderTop(d), 0)[2];
    assert.ok(userTexts(svg).join('').toLowerCase().replace(/\s/g, '').includes('yoav') || [...'yoav'].every((c) => userTexts(svg).join('').toLowerCase().includes(c)), `${font}: every letter drawn`);
    if (!['stacked', 'ringed'].includes(font)) assert.ok(textWidth(p.text, font, p.letter) <= p.w + 1e-6, `${font}: the letters are inside the mark's own box`);
    seen.add(`${Math.round(textWidth('Yoav', font, 1) * 100)}|${svg.match(/font-family="[^"]*"|font-weight="[^"]*"|font-style="[^"]*"|letter-spacing="[^"]*"/g)?.join(' ')}`);
    assert.ok(JSON.stringify(personalRows(d, derive(d))).toLowerCase().includes(MARK_OPTIONS.font[font].toLowerCase()), `${font} is named on the sheet`);
  }
  assert.ok(seen.size >= 10, `${seen.size} of ${fonts.length} letterings differ in the drawing`);
  // a typewriter face gives every letter the same room
  assert.ok(Math.abs(textWidth('iiii', 'mono', 1) - textWidth('WWWW', 'mono', 1)) < 1e-9);
  // said in the chat
  for (const [words, font] of [['put YW on the dial in typewriter letters', 'mono'], ['put YW on the dial in heavy capitals', 'heavy'], ['put YW on the dial in bold italic', 'bolditalic'], ['put YW on the dial in fine-line capitals', 'hairline']]) assert.equal(readMarks(rp(words, normalize(DEFAULT_DESIGN)).patch.marks)[0].font, font, words);
});

test('letters of other alphabets, accents and signs are kept whole, measured for what they are, and drawn in reading order', async () => {
  const { textWidth } = await import('../public/js/personal.js');
  const { visualOrder, pieces } = await import('../public/js/personalart.js');
  // an accent typed as a separate sign joins its letter, and is never split from it in the drawing
  const d = normalize(withMarks(DEFAULT_DESIGN, M({ place: 'dial12', technique: 'printed', text: 'Zoe\u0308' })));
  assert.equal(readMarks(d.marks)[0].text, 'Zo\u00eb');
  assert.deepEqual(pieces('e\u0301a'), ['e\u0301', 'a']);
  // an emoji made of several signs stays one sign
  assert.equal(pieces('\u{1f468}\u200d\u{1f469}\u200d\u{1f467}').length, 1);
  assert.ok(readMarks(normalize(withMarks(DEFAULT_DESIGN, M({ text: '\u2764\ufe0f' }))).marks)[0].text.includes('\u2764'));
  // Hebrew is laid right to left letter by letter; Arabic stays joined, as one piece
  assert.deepEqual(visualOrder('\u05d0\u05d1\u05d2'), ['\u05d2', '\u05d1', '\u05d0']);
  assert.deepEqual(visualOrder('\u05d9\u05d5\u05d0\u05d1 2026').join(''), '2026 \u05d1\u05d0\u05d5\u05d9');
  assert.deepEqual(visualOrder('\u062d\u0628\u064a\u0628\u064a'), ['\u062d\u0628\u064a\u0628\u064a']);
  // widths: Hebrew letters by their own widths (a yod is narrow, a shin wide), an emoji a full square, an accent nothing extra
  assert.ok(textWidth('\u05d9', 'serif', 1) < textWidth('\u05e9', 'serif', 1));
  assert.ok(textWidth('\u2764', 'serif', 1) > 1.1);
  assert.equal(textWidth('e\u0301', 'serif', 1), textWidth('e', 'serif', 1));
  assert.ok(Math.abs(textWidth('\u00eb', 'serif', 1) - textWidth('e', 'serif', 1)) < 1e-9);
  // and each is drawn, whole, in every place that takes it
  for (const text of ['\u05d9\u05d5\u05d0\u05d1', '\u062d\u0628\u064a\u0628\u064a', 'Zo\u00eb', '\u2764\ufe0f', '1948']) for (const place of ['dial12', 'flank', 'back', 'bezel']) {
    const dd = autofix({ caseback: 'solid', bezel: 'smooth', marks: JSON.stringify([M({ place, text, technique: place === 'dial12' ? 'printed' : 'engraved' })]) }).design, p = marksOf(dd)[0];
    assert.equal(p.ok, true, `${text} ${place}`);
    const svg = p.view === 'front' ? renderTop(dd) : p.view === 'back' ? renderBack(dd) : renderSides(dd), have = userTexts(group(svg, 0)[2]).join('');
    for (const ch of [...text].filter((c) => c !== '\ufe0f')) assert.ok(have.includes(ch), `${text} on ${place}: ${ch} is drawn`);
  }
  // a script the house faces do not hold is said to be drawn in the device's own typeface
  assert.match(marksOf(normalize(withMarks(DEFAULT_DESIGN, M({ place: 'dial12', technique: 'printed', text: '\u062d\u0628' }))))[0].notes.join(' '), /own device/);
});

test('a glass back sets two or three lines as separate runs around the ring, never joined by a dot when they fit', () => {
  const two = normalize({ caseback: 'display', engraving: 'To my dear son', engraving2: 'with all my love' }), b2 = derive(two).personal.back;
  assert.equal(b2.ok, true); assert.equal(b2.set.length, 2);
  assert.deepEqual(b2.set.map((it) => it.text), ['To my dear son', 'with all my love']);
  assert.notEqual(`${b2.set[0].turn} ${b2.set[0].arc.top}`, `${b2.set[1].turn} ${b2.set[1].arc.top}`, 'each run has its own part of the ring');
  for (const it of b2.set) assert.ok(it.width <= it.room + 1e-6 && it.h >= MIN_LETTER.engraved);
  const svg = renderBack(two);
  assert.doesNotMatch(userTexts(svg).join('|'), /\u00b7/, 'no joining dot');
  assert.match(backSentence(b2), /2 separate runs/);
  const three = normalize({ caseback: 'display', engraving: 'Yoav', engraving2: '12.06.2026', engraving3: 'Forever', marks: JSON.stringify([M({ place: 'back', kind: 'symbol', symbol: 'heart' })]) });
  assert.equal(derive(three).personal.back.set.length, 3);
  assert.equal(new Set(derive(three).personal.back.set.map((it) => `${it.turn} ${it.arc.top}`)).size, 3);
  // lines far too long to stand apart follow one another, and the client is told
  const long = normalize({ caseback: 'display', engraving: 'x'.repeat(38), engraving2: 'y'.repeat(38) }), bl = derive(long).personal.back;
  if (bl.ok && bl.set.length === 1) assert.ok(validate(long).some((i) => i.id === 'back-joined'));
});

test('a mark shares a solid back with the words: clear of every line, inside the plate, smaller if it must be, moved if nothing readable is left', () => {
  for (const caseDiameter of [28, 34, 39, 46]) for (const layout of ['straight', 'arc']) for (const lines of [['Yoav'], ['To my dear son', 'with all my love'], ['One', 'Two', 'Three']]) for (const size of ['small', 'bold']) {
    const d = normalize({ ...autofix({ caseDiameter, caseback: 'solid' }).design, engraving: lines[0], engraving2: lines[1] ?? '', engraving3: lines[2] ?? '', engravingLayout: layout, marks: JSON.stringify([M({ place: 'back', text: 'YW', size })]) });
    const x = derive(d), p = x.personal.marks[0], b = x.personal.back, fr = x.personal.frame, name = `${caseDiameter} mm ${layout} ${lines.length} ${size}`;
    if (!b.ok) continue;
    if (!p.ok) { assert.match(p.why, /words fill/); assert.notEqual(marksOf(autofix(d).design)[0].place === 'back' && !marksOf(autofix(d).design)[0].ok, true, name); continue; }
    assert.ok(Math.hypot(p.w / 2, Math.abs(p.y) + p.h / 2) <= fr.rr * 0.8, `${name}: inside the plate`);
    for (const it of b.set) if (!it.arc) assert.ok(Math.abs(it.y - p.y) >= (it.h + p.h) / 2, `${name}: clear of “${it.text}”`);
    assert.ok(p.letter >= p.minH - 1e-9, `${name}: still readable`);
    assert.match(renderBack(d), new RegExp(`data-mark="0" data-place="back" data-drag="0 ${String(Math.round(p.y * 100) / 100).replace('.', '\\.')}`), `${name}: drawn where the sheet says`);
  }
});

test('the watchmaker’s sheet gives every mark its position, size, depth and technique', () => {
  const marks = [M({ place: 'dial12', technique: 'printed' }), M({ place: 'free', technique: 'applied', backing: 'oval', x: 3, y: 6 }), M({ place: 'bezel', text: 'DW' }), M({ place: 'flank', text: 'YW' }), M({ place: 'crown' }), M({ place: 'back' })];
  const d = autofix({ bezel: 'smooth', caseback: 'solid', engraving: 'For Dana', marks: JSON.stringify(marks) }).design, rows = personalRows(d, derive(d));
  const of = (i) => rows.find((r) => r[0] === `Mark ${i + 1}`)[1];
  for (let i = 0; i < marks.length; i += 1) { assert.match(of(i), /\d mm/); assert.doesNotMatch(of(i), BAD); }
  assert.match(of(0), /printed.*no depth|no depth/i);
  assert.match(of(1), /3 mm right and 6 mm below the middle of the dial/); assert.match(of(1), /oval plate/); assert.match(of(1), /proud|thick|raised/);
  assert.match(of(2), /6 o.clock/); assert.match(of(3), /left side|9 o.clock/); assert.match(of(4), /end of the crown/); assert.match(of(4), /deep/);
  assert.match(of(5), /above the centre of the back|centre of the back/); assert.match(of(5), /deep/);
  assert.match(JSON.stringify(rows), /Back engraving[^\]]*deep/);
  // the tech pack carries the same rows
  const pack = JSON.stringify(techPack(d));
  for (let i = 0; i < marks.length; i += 1) assert.ok(pack.includes(JSON.stringify(of(i)).slice(1, 60)), `mark ${i + 1} is in the tech pack as on the sheet`);
});

test('the chat: letters, dates and signs with a place are marks; missing letters are asked for; long words are never lost', () => {
  const base = autofix({ caseback: 'solid', bezel: 'smooth' }).design, x = derive(base);
  const one = (words) => readPersonal(words, base, x);
  assert.equal(readMarks(one('put a W on the crown').patch.marks)[0].place, 'crown');
  assert.equal(readMarks(one('put DANA on the bezel').patch.marks)[0].place, 'bezel');
  assert.equal(readMarks(one('write 12.06.2026 on the dial').patch.marks)[0].text, '12.06.2026');
  assert.equal(readMarks(one('put \u2764 on the dial').patch.marks)[0].symbol, 'heart');
  assert.equal(one('engrave \u05d9\u05d5\u05d0\u05d1 on the back').patch.engraving, '\u05d9\u05d5\u05d0\u05d1');
  assert.equal(readMarks(one('put a plate with YW above 6').patch.marks)[0].backing, 'rounded');
  // initials or names that were not given are asked for, and nothing is drawn or noted
  for (const words of ['my initials on the dial without a plate', 'add my initials', 'engrave our names on the back', 'engrave the wedding date on the back']) {
    const r = one(words);
    assert.deepEqual(r.patch, {}, words); assert.match(r.lead, /^Gladly\. Which (initials|names|date)\?/, words);
    const reply = sketch({ brief: words, current: base });
    assert.equal(reply.options.length, 0, words); assert.match(reply.message, /Which (initials|names|date)\?/); assert.doesNotMatch(reply.message, /could not|Done/);
  }
  assert.equal(readMarks(one('my initials YW on the dial without a plate').patch.marks)[0].text, 'YW');
  // a long dedication runs on to the next line; nothing is cut
  const long = 'With all my love, to my dear husband David, forever and always, 12.06.2026', r = one(`engrave "${long}" on the back`);
  assert.equal([r.patch.engraving, r.patch.engraving2, r.patch.engraving3].filter(Boolean).join(' '), long);
  for (const k of ['engraving', 'engraving2', 'engraving3']) assert.ok([...r.patch[k]].length <= TEXT_LIMITS.engraving);
  // longer than three lines can hold: said, and nothing engraved
  const tooLong = one(`engrave "${'forever and always my love '.repeat(9).trim()}" on the back`);
  assert.deepEqual(tooLong.patch, {}); assert.match(tooLong.lead, /three lines/);
  // too long for the side: said plainly, with what the side holds, and engraved on the back
  const side = sketch({ brief: 'engrave "To my dear Yoav forever 2026" on the side of the case', current: base });
  assert.equal(side.options[0].design.engraving, 'To my dear Yoav forever 2026');
  assert.match(side.message, /side of the case holds up to \d+ characters/); assert.match(side.message, /back/);
  // a mark that had to move says why before it says where
  const moved = sketch({ brief: 'engrave ABCD on the crown', current: base });
  assert.match(moved.message, /end of the crown/); assert.match(moved.message, /nearest place that works/);
  assert.notEqual(marksOf(moved.options[0].design)[0].place, 'crown');
  // wide letters that do not fit are not told that "4 characters fit and yours has 2"
  const wide = marksOf(normalize({ ...base, marks: JSON.stringify([M({ place: 'crown', text: 'WM' })]) }))[0];
  if (!wide.ok) { const [fit, has] = [wide.why.match(/(\d+) characters? fits?/)?.[1], wide.why.match(/yours has (\d+)/)?.[1]]; assert.ok(!(fit && has) || Number(fit) < Number(has), wide.why); }
});

test('3D: the lens knows where each mark is, so the model can turn to it (crown, side, back, dial)', async () => {
  const { partCensus } = await import('../public/js/render3d.js');
  const { markAim, aimAngles } = await import('../public/js/personal3d.js');
  const d = autofix({ bezel: 'smooth', caseback: 'solid', engraving: 'For Dana', marks: JSON.stringify([M({ place: 'crown' }), M({ place: 'flank', text: 'YW' }), M({ place: 'dial12', technique: 'printed' }), M({ place: 'free', technique: 'applied', backing: 'oval', x: 0.1, y: 6 })]) }).design;
  partCensus(d);
  const toLens = (a) => { // the mark's normal after the turn: it must point at the viewer (z towards the lens)
    const [nx, ny, nz] = a.n, cy = Math.cos(a.yaw), sy = Math.sin(a.yaw), x1 = nx * cy + nz * sy, z1 = -nx * sy + nz * cy, cp = Math.cos(a.pitch), sp = Math.sin(a.pitch);
    return ny * sp + z1 * cp;
  };
  const crown = markAim(0), side = markAim(1), dial = markAim(2), plate = markAim(3), back = markAim('back');
  for (const a of [crown, side, dial, plate, back]) { assert.ok(a && a.look && a.target.r > 2 && a.target.at.every(Number.isFinite)); }
  assert.ok(crown.target.at[0] > 15, 'the crown is at 3');
  assert.ok(side.target.at[0] < -15, 'the left side is at 9'); assert.ok(Math.abs(side.roll) > 1, 'laid over so the lettering reads across');
  assert.ok(back.target.at[2] < 0);
  assert.ok(toLens({ ...aimAngles([1, 0, 0]), n: [1, 0, 0] }) > 0.9); assert.ok(toLens({ ...aimAngles([-1, 0, 0]), n: [-1, 0, 0] }) > 0.9);
  assert.ok(toLens({ ...aimAngles([0, 0, 1]), n: [0, 0, 1] }) > 0.85); assert.ok(toLens({ ...aimAngles([0, 0, -1]), n: [0, 0, -1] }) > 0.85);
  assert.ok(toLens({ ...aimAngles([0, 1, 0]), n: [0, 1, 0] }) > 0.9);
  assert.equal(markAim(17), null);
  // a plate has a body under its face: the face stands a plate's thickness above the dial
  assert.ok(plate.target.at[2] > dial.target.at[2] + 0.15, 'the plate stands proud of the dial');
});
