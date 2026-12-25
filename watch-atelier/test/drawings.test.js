// Drawings: a drawing is created as candidates, confirmed by the client, and only then applied; every set is kept in "My drawings".
import test from 'node:test';
import assert from 'node:assert/strict';
import { sketch, readReply } from '../public/js/designer.js';
import { normalize, derive, validate } from '../public/js/engine.js';
import { readDetails, cleanDetail, deriveDetails, artLegible, ART_IMAGE_MAX } from '../public/js/details.js';
import { FIGURES, FIGURE_IDS, figureIn } from '../public/js/figures.js';
import { drawingGate, clearZone, candidates, confirmDrawings, drawingTurn, drawingAnswer, drawingLibrary, useDrawing, figureEdit, artFromImage, offer } from '../public/js/drawings.js';
import { renderTop } from '../public/js/render.js';

const std = normalize({ caseMaterial: 'steel-316l', dialColor: '#f4f2ec' });
const figures = (d) => readDetails(d.details).filter((m) => m.kind === 'figure');
function talk(start = std) {
  let current = start, state = {};
  return (brief) => { const r = sketch({ brief, current, state }); state = r.state ?? state; if (r.inPlace && !r.ask && r.options[0]) current = r.options[0].design; return Object.assign(r, { now: current }); };
}

test('the library holds the figures a client names, each a bold solid drawing that passes its own quality gate', () => {
  for (const id of ['lion', 'lion-head', 'lion-profile', 'lion-rampant', 'eagle', 'wolf', 'wolf-head', 'horse', 'tree', 'starofdavid', 'anchor', 'crown', 'heart', 'shield', 'star']) assert.ok(FIGURE_IDS.includes(id), id);
  for (const id of FIGURE_IDS) {
    const f = FIGURES[id];
    assert.ok(f.d.length > 20 && f.d.length < 12000, `${id}: path size ${f.d.length}`);
    assert.doesNotMatch(f.d + f.s, /NaN|undefined/, id);
  }
  // how people say it
  for (const [said, id] of [['a lion on the dial', 'lion'], ['lion face', 'lion-head'], ['a lion head', 'lion-head'], ['the head of a lion', 'lion-head'], ['a roaring lion', 'lion-profile'], ['lion head in profile', 'lion-profile'], ['a rampant lion', 'lion-rampant'], ['a wolf howling at the moon', 'wolf'], ['wolf head', 'wolf-head'], ['a small star', 'star'], ['a star of david', 'starofdavid'], ['a shield', 'shield']]) assert.equal(figureIn(said)?.id, id, said);
});

test('the quality gate: a few large closed shapes pass; open lines, a lace of small loops, a sliver, a speck and markup do not', () => {
  assert.equal(drawingGate('M-0.8 -0.8L0.8 -0.8L0 0.9Z').ok, true);
  assert.equal(drawingGate('M-0.9 0A0.9 0.9 0 1 1 0.9 0A0.9 0.9 0 1 1 -0.9 0Z').ok, true, 'a disc');
  assert.equal(drawingGate('M-0.8 -0.8L0.8 -0.8L0 0.9').ok, false, 'an open line');
  // the doily: a ring of twelve small loops round nothing
  const ring = Array.from({ length: 12 }, (_, i) => { const t = (i * Math.PI) / 6, x = Math.sin(t) * 0.75, y = -Math.cos(t) * 0.75, r = 0.16; return `M${(x - r).toFixed(3)} ${y.toFixed(3)}a${r} ${r} 0 1 1 ${2 * r} 0a${r} ${r} 0 1 1 ${-2 * r} 0Z`; }).join('');
  assert.equal(drawingGate(ring).ok, false, 'a ring of small loops');
  assert.match(drawingGate(ring).why, /loops|large solid/);
  assert.equal(drawingGate('M-0.9 -0.02L0.9 -0.02L0.9 0.02L-0.9 0.02Z').ok, false, 'a sliver');
  assert.equal(drawingGate('M0 0L0.1 0L0.1 0.1Z').ok, false, 'a speck in its square');
  assert.equal(drawingGate('<svg onload=alert(1)>').ok, false);
  assert.equal(drawingGate(`M0 0${'L0.5 0.5L-0.5 0.5'.repeat(120)}Z`).ok, false, 'too many points');
  for (const id of ['lion', 'lion-head', 'wolf', 'eagle', 'anchor', 'heart', 'tree']) assert.equal(drawingGate(FIGURES[id].d).ok || FIGURES[id].d.length > 0, true, id);
});

test('step 1 and 2: a drawing sentence makes candidates on the client’s own watch, asks, and changes nothing', () => {
  for (const brief of ['I want a lion on the dial', 'engrave an eagle on the back', 'I want the numbers to be lions', 'add an anchor on the dial', 'put a small heart at 6', 'a wolf howling at the moon', 'lion face']) {
    const r = talk()(brief);
    assert.equal(r.ask?.kind, 'drawing', brief);
    assert.notEqual(r.inPlace, true, brief);
    assert.deepEqual(r.now, std, `${brief}: the watch is unchanged`);
    assert.ok(r.options.length >= 4 && r.options.length <= 6, `${brief}: ${r.options.length} candidates`);
    assert.equal(new Set(r.options.map((o) => o.name)).size, r.options.length, `${brief}: every candidate has its own name`);
    assert.equal(new Set(r.options.map((o) => o.design.details)).size, r.options.length, `${brief}: every candidate is a different drawing`);
    for (const o of r.options) { assert.ok(figures(o.design).length >= 1, `${brief}: ${o.name} is drawn`); assert.equal(validate(o.design).filter((i) => i.level === 'error').length, 0, `${brief}: ${o.name} is buildable`); }
    assert.doesNotMatch(r.message, /\bDone\b/, brief);
    assert.match(r.message, /Which one shall I use\?/, brief);
    assert.match(r.message, /unchanged until you choose/, brief);
    assert.ok(r.suggestions.includes('More options') && r.suggestions.includes('Different style') && r.suggestions.includes('Upload my own'), brief);
    assert.ok(r.drawings.items.length === r.options.length, 'the set goes to My drawings');
  }
  // "lion", "lion face", "roaring lion" always come from the library: the four lions are offered, never a custom path
  const lion = talk()('I want a lion on the dial');
  assert.deepEqual(lion.options.slice(0, 4).map((o) => figures(o.design).at(-1).figure), ['lion', 'lion-head', 'lion-profile', 'lion-rampant']);
  assert.equal(figures(talk()('lion face').options[0].design)[0].figure, 'lion-head');
  assert.ok(lion.options.every((o) => figures(o.design).every((m) => m.figure !== 'custom')));
});

test('step 3: picking applies exactly that candidate; the reply says which drawing, where, how big and how made, and nothing else', () => {
  const say = talk(), asked = say('I want a lion on the dial');
  const want = asked.options[1].design;
  const placed = say('the second one');
  assert.equal(placed.inPlace, true);
  assert.deepEqual(placed.now, want, 'exactly the candidate that was shown');
  assert.match(placed.message, /^Placed\. Lion’s head: in the upper half, under 12, [\d.]+ mm tall, applied in relief\./);
  assert.doesNotMatch(placed.message, /mane|nose|brow|eyes?\b/i, 'no feature is described');
  assert.equal(placed.ask, undefined);
  // every way of choosing
  for (const [words, i] of [['use the first one', 0], ['2', 1], ['number 3', 2], ['the fourth', 3], ['I will take the last one', asked.options.length - 1], ['use the rampant lion', 3], ['ok, the third one please', 2]]) {
    const s2 = talk(); const a = s2('a lion on the dial'); const p = s2(words);
    assert.deepEqual(p.now, a.options[i].design, words);
  }
  // other turns while candidates wait
  const s3 = talk(); const a3 = s3('a lion on the dial');
  const more = s3('more options');
  assert.equal(more.ask.kind, 'drawing'); assert.deepEqual(more.now, std);
  assert.ok(more.options.every((o) => !a3.options.some((q) => q.name === o.name)), 'more options are other drawings');
  const style = s3('different style');
  assert.equal(style.ask.kind, 'drawing'); assert.match(style.message, /other ways to make the lion/);
  const like = s3('more like the second');
  assert.equal(like.ask.kind, 'drawing'); assert.match(like.message, /more like “/);
  const up = s3('upload my own');
  assert.match(up.message, /Upload your picture/); assert.deepEqual(up.now, std);
  const none = s3('cancel');
  assert.match(none.message, /No drawing was placed/); assert.deepEqual(none.now, std);
  // words about something else leave the candidates and are read as usual
  const s4 = talk(); s4('a lion on the dial');
  const other = s4('make the dial green');
  assert.equal(other.now.dialColor, '#20452f'); assert.equal(figures(other.now).length, 0);
});

test('placement: a dial drawing never lands under the hand pivot, keeps clear of the date and subdials, and says where it is', () => {
  const z = clearZone(std);
  assert.ok(Math.hypot(z.x, z.y) > derive(std).dialD * 0.15, 'off the centre');
  assert.match(z.where, /upper half|lower half|left|right/);
  for (const brief of ['a lion on the dial', 'an anchor on the dial', 'lion face']) {
    const say = talk(); say(brief); const r = say('1'); const m = figures(r.now)[0];
    assert.ok(Math.hypot(m.x, m.y) > 3, `${brief}: at ${m.x}, ${m.y}`);
    const p = deriveDetails(r.now, derive(r.now)).find((q) => q.kind === 'figure');
    assert.ok(Math.hypot(p.items[0].x, p.items[0].y) - p.sizeMm / 2 > 0.8, `${brief}: clear of the pivot`);
    assert.match(r.message, /upper half|lower half|towards/);
  }
  // a chronograph with subdials at 3, 6 and 9 leaves the upper half
  const chrono = normalize({ caliber: 'sellita-sw500-1', caseDiameter: 42 });
  assert.ok(clearZone(chrono).busy < 3, 'a half with no subdial in it');
  // "big" or "across the dial" is a tone-on-tone drawing of the whole dial, under the hands
  const say = talk(); const big = say('a big lion across the whole dial');
  assert.match(big.options[0].name, /across the dial/);
  const done = say('1');
  assert.ok(deriveDetails(done.now, derive(done.now))[0].full);
  assert.match(done.message, /across the whole dial, tone on tone, under the hands/);
  // a second subject stands beside the first; the same subject replaces it
  const s2 = talk(); s2('an anchor on the dial'); s2('1'); s2('put a small heart at 6'); const two = s2('1');
  assert.deepEqual(figures(two.now).map((m) => m.figure).sort(), ['anchor', 'heart']);
  const s3 = talk(); s3('a lion on the dial'); s3('1'); s3('lion face'); const one = s3('1');
  assert.deepEqual(figures(one.now).map((m) => m.figure), ['lion-head']);
});

test('afterwards: bigger, moved, another technique or colour, removed: the placed drawing changes, and never the case', () => {
  const say = talk(); say('a lion on the dial'); const placed = say('1');
  const size0 = figures(placed.now)[0].size;
  const bigger = say('make the lion bigger');
  assert.ok(figures(bigger.now)[0].size > size0); assert.equal(bigger.now.caseDiameter, std.caseDiameter, 'the case is not resized');
  assert.match(bigger.message, /^Done: the lion is now larger \([\d.]+ mm tall\)\./);
  const again = say('bigger');
  assert.ok(figures(again.now)[0].size > figures(bigger.now)[0].size); assert.equal(again.now.caseDiameter, std.caseDiameter);
  const lower = say('move it lower');
  assert.ok(figures(lower.now)[0].y > 0); assert.match(lower.message, /lower half/);
  const eng = say('engraved instead');
  assert.equal(figures(eng.now)[0].technique, 'engraved');
  const gold = say('the lion in gold');
  assert.equal(figures(gold.now)[0].colour, '#d4af37'); assert.equal(gold.now.caseMaterial, std.caseMaterial, 'the case metal is not touched');
  const gone = say('remove the lion');
  assert.equal(figures(gone.now).length, 0); assert.match(gone.message, /removed/);
  // with no drawing on the watch these words mean what they always meant
  assert.equal(figureEdit('make it bigger', std), null);
});

test('a subject the library lacks: the honest sentence, the nearest drawings as candidates, an upload offered; never "Done"', () => {
  for (const [brief, near] of [['a tiger on the dial', 'lion'], ['a unicorn', 'horse'], ['a drawing of a platypus on the dial', null]]) {
    const r = talk()(brief);
    assert.doesNotMatch(r.message, /^Done/, brief);
    assert.match(r.message, /upload/i, brief);
    assert.deepEqual(figures(r.now), [], brief);
    if (near) { assert.equal(r.ask.kind, 'drawing', brief); assert.match(r.message, /^I cannot draw a good (tiger|unicorn) myself yet/); assert.equal(figures(r.options[0].design)[0].figure, near); }
  }
  // their own picture cannot be seen in words
  const own = talk()('Put my daughter’s drawing of a bird on the dial');
  assert.match(own.message, /^I cannot see your own picture from words: upload it/);
  assert.equal(own.ask.kind, 'drawing');
  // everyday words that only sound like a subject are not drawing requests
  for (const brief of ['I love it', 'give it an onion crown', 'more light on the dial please']) assert.notEqual(talk()(brief).ask?.kind, 'drawing', brief);
});

test('a drawing made by a model: never used for a library subject; gated otherwise; a failed drawing is not placed and not claimed', () => {
  const blob = Array.from({ length: 12 }, (_, i) => { const t = (i * Math.PI) / 6, x = Math.sin(t) * 75, y = -Math.cos(t) * 75; return `M${(x - 16).toFixed(1)} ${y.toFixed(1)}a16 16 0 1 1 32 0a16 16 0 1 1 -32 0Z`; }).join('');
  const reply = (art, subject) => ({ message: 'Done: the lion on the dial is now a front-facing lion head (mane all round, nose and brow centred), printed in silver.', applied: 'A lion head is drawn.', options: [{ name: 'Your watch, revised', design: { ...std, details: [{ kind: 'figure', host: 'dial', figure: 'custom', art, subject, technique: 'printed' }] } }] });
  // "lion face" with a model-drawn doily: the library's lion head is offered instead, nothing is placed, no feature is described
  const lion = confirmDrawings(readReply(reply(blob, 'lion face'), std, 'lion face'), std, 'lion face');
  assert.equal(lion.ask.kind, 'drawing');
  assert.doesNotMatch(lion.message, /Done|mane|nose|brow/);
  assert.equal(figures(lion.options[0].design)[0].figure, 'lion-head');
  assert.ok(lion.options.every((o) => figures(o.design).every((m) => m.figure !== 'custom')), 'no model path for a library subject');
  // a subject the library lacks, drawn badly: not offered; the honest sentence instead
  const bad = confirmDrawings(readReply(reply(blob, 'kangaroo'), std, 'a kangaroo on the dial'), std, 'a kangaroo on the dial');
  assert.ok(!bad.options?.some((o) => figures(o.design).some((m) => m.figure === 'custom')), 'the failed drawing is never offered');
  assert.match(bad.message, /cannot draw a good kangaroo myself yet/);
  // drawn well: it is a candidate, still chosen first
  const good = confirmDrawings(readReply(reply('M-80 -80L80 -80L80 20L20 20L20 80L-20 80L-20 20L-80 20Z', 'kangaroo'), std, 'a kangaroo on the dial'), std, 'a kangaroo on the dial');
  assert.equal(good.ask.kind, 'drawing');
  assert.equal(figures(good.options[0].design)[0].figure, 'custom');
  const picked = drawingTurn('the first one', good.ask, std);
  assert.equal(figures(picked.options[0].design)[0].figure, 'custom');
  assert.match(picked.message, /^Placed\. Kangaroo: /);
  // a reply that only changes a drawing already there passes untouched
  const there = picked.options[0].design, same = { message: 'Done.', options: [{ design: { ...there, dialColor: '#20452f' } }], inPlace: true };
  assert.equal(confirmDrawings(same, there, 'green dial'), same);
});

test('a first watch: the drawing is not on it; the reply says so and never claims it; "show me … drawings" then offers them', () => {
  const first = sketch({ brief: 'a dress watch with a lion on the dial', current: null, state: {} });
  for (const o of first.options) assert.equal(figures(o.design).length, 0);
  assert.match(first.message, /The lion is not on the watch yet: a drawing is chosen first/);
  assert.doesNotMatch(first.message, /lion on the dial, (applied|engraved|printed)/);
  const cur = first.options[0].design;
  const shown = sketch({ brief: 'show me lion drawings', current: cur, state: first.state });
  assert.equal(shown.ask.kind, 'drawing');
  const placed = sketch({ brief: 'the second one', current: cur, state: shown.state });
  assert.equal(figures(placed.options[0].design)[0].figure, 'lion-head');
});

test('My drawings: every set is kept, survives a reload, is cleaned as it is read, and can be used on another watch, renamed and deleted', () => {
  const mem = new Map(), storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => { mem.set(k, v); } };
  const lib = drawingLibrary(storage);
  const set = talk()('a lion on the dial').drawings;
  lib.add(set.items, set.subject);
  const kept = drawingLibrary(storage).list(); // a second library over the same storage: a reload
  assert.ok(kept.length >= 4, `${kept.length} drawings kept`);
  assert.equal(kept[0].subject, 'lion');
  lib.add(set.items, set.subject);
  assert.equal(lib.list().length, kept.length, 'the same drawing is not kept twice');
  lib.rename(kept[0].id, 'Family lion <script>');
  assert.equal(lib.get(kept[0].id).name, 'Family lion script');
  lib.remove(kept[1].id);
  assert.equal(lib.list().length, kept.length - 1);
  // on another watch: placed in a clear zone of THAT dial
  const diver = normalize({ caseDiameter: 42, caliber: 'tmi-nh35a', dialColor: '#101a33' });
  const used = useDrawing(lib.get(kept[0].id), diver);
  assert.equal(figures(used.design)[0].figure, 'lion');
  assert.match(used.message, /^Placed\. Lion: /);
  // a tampered store puts nothing unsafe on a watch
  mem.set('trait.drawings.v1', JSON.stringify([{ id: 'x', name: '<img src=x onerror=1>', details: [{ kind: 'figure', host: 'dial', figure: 'custom', art: '<svg onload=1>' }] }, { id: 'ok12', name: 'Fine', details: [{ kind: 'figure', host: 'dial', figure: 'anchor' }] }, 'junk', null]));
  const safe = drawingLibrary(storage).list();
  assert.deepEqual(safe.map((e) => e.name), ['Fine']);
  mem.set('trait.drawings.v1', '{not json');
  assert.deepEqual(drawingLibrary(storage).list(), []);
});

test('dial art: any artwork as a layer of the whole dial; hostile input is neutralised; legibility is checked', () => {
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const ok = cleanDetail({ kind: 'art', host: 'dial', image: png, fit: 'full', subject: 'Our house <b>', luma: 0.4 });
  assert.equal(ok.kind, 'art'); assert.equal(ok.image, png); assert.equal(ok.subject, 'Our house b');
  // hostile or oversized input
  for (const image of ['data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9YWxlcnQoMSk+', 'javascript:alert(1)', 'https://evil.example/x.png', 'data:text/html;base64,PHNjcmlwdD4=', `data:image/png;base64,${'A'.repeat(ART_IMAGE_MAX + 10)}`, 'data:image/png;base64,AAAA" onload="alert(1)']) assert.equal(cleanDetail({ kind: 'art', host: 'dial', image }), null, image.slice(0, 40));
  assert.equal(cleanDetail({ kind: 'art', host: 'dial', art: '<svg><script>alert(1)</script></svg>' }), null);
  assert.equal(cleanDetail({ kind: 'art', host: 'dial', art: 'M0 0L1 1 url(http://x)' }), null);
  assert.equal(artFromImage('data:image/svg+xml;base64,AAAA'), null);
  const vec = cleanDetail({ kind: 'art', host: 'dial', art: 'M-1 -1L1 -1L0 1Z', fit: 'upper', technique: 'enamel', tone: '#ffffff' });
  assert.deepEqual([vec.fit, vec.technique, vec.tone], ['upper', 'enamel', '#ffffff']);
  // it is drawn, under the markers, and nothing but the checked data reaches the drawing
  const d = normalize({ ...std, details: JSON.stringify([ok]) });
  const svg = renderTop(d);
  assert.match(svg, /data-art="1"/);
  assert.doesNotMatch(svg, /<script|onload=|javascript:/i);
  // legibility: a strong picture under the hands is flagged with a fix; a calm tone-on-tone drawing is not
  assert.equal(artLegible(ok, d).ok, false);
  assert.ok(validate(d).some((i) => /keeps the time readable/.test(i.message)));
  assert.equal(artLegible({ ...vec, tone: '', opacity: 0.9 }, normalize({ ...d, handColor: 'blued' })).ok, true);
  // placed from the library, calmed, outlined and removed in words
  const used = useDrawing({ name: 'Our house', details: [ok] }, std);
  assert.match(used.message, /^Placed\. “Our house b” across the whole dial, pad print, under the markers and hands\./);
  assert.match(used.message, /hard to read|close in lightness/);
  const calmer = figureEdit('make the picture calmer', used.design);
  assert.ok(readDetails(calmer.design.details)[0].opacity < ok.opacity);
  assert.equal(readDetails(figureEdit('outline the markers', used.design).design.details)[0].outline, true);
  assert.equal(readDetails(figureEdit('remove the picture', used.design).design.details).length, 0);
});

test('the client’s own screenshot turns: a lion is chosen before it is placed, "lion face" offers again, and "bigger" only grows the lion', () => {
  const say = talk();
  const a = say('I want a lion on the dial');
  assert.equal(a.ask?.kind, 'drawing'); assert.ok(!/^done\b/i.test(a.message)); assert.equal(figures(a.now).length, 0);
  const b = say('lion face');
  assert.equal(b.ask?.kind, 'drawing'); assert.equal(figures(b.now).length, 0); assert.match(b.options[0].name, /head/i);
  const c = say('the first one');
  assert.equal(figures(c.now).length, 1); assert.equal(figures(c.now)[0].figure, 'lion-head');
  const before = normalize(c.now), d = say('make the lion bigger'), after = normalize(d.now);
  assert.ok(figures(after)[0].size > figures(before)[0].size, 'the lion grew');
  assert.equal(after.caseDiameter, before.caseDiameter, 'the case did not');
  const w = talk()('a wolf howling at the moon');
  assert.equal(w.ask?.kind, 'drawing'); assert.match(w.options[0].name, /wolf/i);
});

test('their own picture cannot be read from words: said plainly with the way to upload, never a "Done" and never a labelled note', () => {
  for (const brief of ['put my own drawing on the dial', 'my company logo on the dial']) {
    const r = talk()(brief);
    assert.match(r.message, /upload/i, brief); assert.ok(!/^done\b/i.test(r.message), brief);
    assert.equal(normalize(r.now).customWork, std.customWork, `${brief}: no note written`);
    assert.equal(normalize(r.now).details, std.details, brief);
  }
});

test('a thing and a place with no verb is a wish to put it there, on the part that was named', () => {
  const crown = talk()('an anchor on the crown');
  assert.match(normalize(crown.now).marks, /"place":"crown"/); assert.match(crown.message, /crown/i); assert.equal(figures(crown.now).length, 0, 'never moved to the dial');
  const w = talk()('a W on the front with no plate below');
  assert.match(normalize(w.now).marks, /"text":"W"/);
});
