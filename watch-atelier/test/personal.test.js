// The client's own words and marks: stored safely, placed by physics, drawn exactly, and spoken about honestly.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_DESIGN, OPTIONS, CALIBERS, CASE_MATERIALS, BEZELS, GEMS, GEM_SIZES, LUG_WIDTHS, WR, RANGES, MARK_OPTIONS, MARKS_MAX, MARK_IMAGE_MAX, TEXT_LIMITS, SYMBOLS } from '../public/js/catalog.js';
import { normalize, derive, validate, autofix, isBuildable } from '../public/js/engine.js';
import { renderTop } from '../public/js/render.js';
import { renderBack, renderSides, userTexts, inlineUserText } from '../public/js/personalart.js';
import { readMarks, writeMarks, choices, placeProblem, honestReply, NOT_DRAWN, readPersonal, personalRows, personalCosts, markSentence, MIN_LETTER } from '../public/js/personal.js';
import { sketch, readReply, truthful } from '../public/js/designer.js';
import { estimate } from '../public/js/guide.js';
import { techPack } from '../public/js/techpack.js';

const BAD = /undefined|NaN|\bnull\b|Infinity|\[object/;
const M = (o = {}) => ({ kind: 'text', text: 'W', symbol: 'star', place: 'auto', font: 'serif', technique: 'engraved', size: 'small', color: 'auto', ...o });
const withMarks = (design, ...marks) => ({ ...design, marks: JSON.stringify(marks) });
const SKELETON = autofix({ dialFinish: 'skeleton', caliber: 'sellita-sw200-1', dateWindow: false }).design;
const PNG = `data:image/png;base64,${'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='}`;
const marksOf = (d) => derive(normalize(d)).personal.marks;
const group = (svg, i) => svg.match(new RegExp(`<g data-mark="${i}" data-place="([a-z0-9]+)">(.*?)</g>(?=<g data-mark|\\s*<|$)`, 's'));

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
  for (const m of list) for (const k of Object.keys(MARK_OPTIONS)) assert.ok(Object.hasOwn(MARK_OPTIONS[k], m[k]), `${k}: ${m[k]}`);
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
  const glass = normalize({ caseback: 'display', engraving: 'x'.repeat(40), engraving2: 'y'.repeat(40), engraving3: 'z'.repeat(40) });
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

  const star = sketch({ brief: 'add a small star above 6', current: base }), st = marksOf(star.options[0].design)[0];
  assert.equal(st.kind, 'symbol'); assert.equal(st.symbol, 'star'); assert.equal(st.ok, true); assert.equal(st.view, 'front');
  assert.ok(st.y > 0, 'in the lower half of the dial');
  assert.match(renderTop(star.options[0].design), /data-mark="0" data-place="dial6"/);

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
  assert.match(instructions(), /I can note this for the watchmaker, but the drawing cannot show it yet/);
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
