// Free design: full flexibility as long as a watchmaker can make it. The owner's own sentences, read offline,
// validated by the engine, DRAWN in the 2D views and built in the 3D model, priced and on the watchmaker's sheet.
import test from 'node:test';
import assert from 'node:assert/strict';
import { normalize, derive, validate, autofix, isBuildable } from '../public/js/engine.js';
import { DEFAULT_DESIGN, PRESETS } from '../public/js/catalog.js';
import { sketch, readReply, instructions } from '../public/js/designer.js';
import { replySchema } from '../server/ai.js';
import { renderTop } from '../public/js/render.js';
import { renderBack, renderSides } from '../public/js/personalart.js';
import { renderStrapFlat } from '../public/js/buckleart.js';
import { TINT_FIELDS, readDetails, readTexts, textsOf, cleanDetail, detailCosts, detailRows } from '../public/js/details.js';
import { flexWish, tidyWords } from '../public/js/flex.js';
import { ideasFor, splash, flairOf, ideaRound, WOW_MIN } from '../public/js/ideas.js';
import { cleanPath, FIGURE_IDS } from '../public/js/figures.js';
import { coloursIn, suggestionsFor } from '../public/js/colours.js';

// ---------- a stand-in for the browser's canvas that remembers what was painted, so the 3D model can be built and read without a screen ----------
const painted = { text: [], colours: new Set() };
const fakeContext = () => new Proxy({}, { get: (t, k) => {
  if (k === 'getImageData' || k === 'createImageData') return (...a) => { const [w, h] = a.slice(-2); return { data: new Uint8ClampedArray(Math.max(4, w * h * 4)), width: w, height: h }; };
  if (k === 'measureText') return (s) => ({ width: String(s).length * 10, actualBoundingBoxAscent: 10, actualBoundingBoxDescent: 2, actualBoundingBoxLeft: 0, actualBoundingBoxRight: String(s).length * 10 });
  if (/^create(Linear|Radial|Conic)Gradient$|^createPattern$/.test(String(k))) return () => ({ addColorStop() {} });
  if (k === 'fillText' || k === 'strokeText') return (s) => { painted.text.push(String(s)); };
  return k in t ? t[k] : () => {};
}, set: (t, k, v) => { if ((k === 'fillStyle' || k === 'strokeStyle') && typeof v === 'string') painted.colours.add(v.toLowerCase()); t[k] = v; return true; } });
globalThis.document ??= { createElement: () => ({ width: 1, height: 1, style: {}, getContext: fakeContext, addEventListener() {} }), fonts: { check: () => true, ready: Promise.resolve() } };
globalThis.Image ??= class { addEventListener() {} };
globalThis.Path2D ??= class { addPath() {} moveTo() {} lineTo() {} bezierCurveTo() {} quadraticCurveTo() {} arc() {} closePath() {} rect() {} ellipse() {} };
const R3 = await import('../public/js/render3d.js');
/** What the 3D model of a design carries: detail tags, every material colour, every colour and word painted on its textures. */
const model = (d) => { painted.text.length = 0; painted.colours.clear(); const c = R3.freeCensus(d); return { details: c.details, colours: new Set([...c.colours, ...painted.colours]), text: [...painted.text] }; };

const std = normalize({ quality: 'fine' }); // a watch that prints AUTOMATIC and 100 m on its dial
const hexT = (text) => [...String(text)].map((ch) => ch.codePointAt(0).toString(16)).join('-');
/** Whether the front drawing prints this line (as its own text, or as the client's reworded text). */
const on2d = (d, line) => renderTop(d).includes(`>${line}<`) || renderTop(d).includes(hexT(line));
const all2d = (d) => `${renderTop(d)}${renderBack(d)}${renderSides(d)}${renderStrapFlat(d)}`; // front, back, sides and the strap laid flat with its buckle
const sentences = (m) => (m.match(/[.!?](\s|$)/g) ?? []).length;
/** A conversation: each line is said to the watch the last one left. */
function talk(start) {
  let current = start, state = {};
  return (brief, pick = 0) => {
    const r = sketch({ brief, current, state });
    state = r.state ?? state;
    if (r.options[pick] && (r.inPlace || !current)) current = r.options[pick].design;
    return Object.assign(r, { now: current });
  };
}
const NOTE_ONLY = /cannot show it yet|noted for (the|your) watchmaker|nearest tone/i;

// ---------- 1. the side: white teeth ----------
test('owner: "The side, I want white stuff, like white teeth" is an inlay of white teeth on the case side, drawn in every view and built in 3D', () => {
  const say = talk(std), r = say('The side, I want white stuff, like white teeth');
  const [m] = readDetails(r.now.details);
  assert.deepEqual([m.kind, m.host, m.shape, m.colour], ['inlay', 'flank', 'teeth', '#f6f5f0']);
  assert.match(r.message, /^Done: \d+ white enamel teeth, [\d.]+ mm, around the case side\./);
  assert.doesNotMatch(r.message, NOTE_ONLY);
  assert.ok(isBuildable(r.now));
  assert.match(renderTop(r.now), /data-detail="0"/, 'seen from the front');
  assert.match(renderSides(r.now), /data-detail="0"/, 'seen from the side');
  assert.deepEqual(model(r.now).details, [0], 'and built on the 3D case');
  // any shape, material, colour, count and place
  const more = say('make them 30 gold triangles on the bezel');
  const t = readDetails(more.now.details).find((q) => q.host === 'bezel');
  assert.deepEqual([t.shape, t.material, t.count], ['triangle', 'gold', 30]);
  assert.equal(derive(more.now).details.find((p) => p.host === 'bezel').items.length, 30);
  // priced roughly and written for the watchmaker
  assert.ok(detailCosts(more.now, derive(more.now)).length >= 1);
  assert.ok(detailRows(more.now, derive(more.now)).length >= 1);
  // and removable in plain words
  assert.equal(talk(r.now)('take the teeth off').now.details, '');
});

// ---------- 2. any colour on any part ----------
test('owner: "purple hands" are purple hands; any colour goes on every coloured part, stored as a hex and drawn exactly', () => {
  const r = talk(std)('purple hands');
  assert.equal(r.now.handTint, '#7a3fc0');
  assert.equal(r.message, 'Done: the hands are purple.');
  assert.ok(renderTop(r.now).includes('#7a3fc0'));
  assert.ok(model(r.now).colours.has('#7a3fc0'), 'the 3D hands are that purple');
  // names, a hex code, "like X", lighter and darker, and back again
  const say = talk(std);
  assert.equal(say('make the crown #12ab34').now.crownTint, '#12ab34');
  assert.match(say('a bezel the colour of a lemon').now.bezelTint, /^#[0-9a-f]{6}$/);
  const first = say('purple hands').now.handTint, lighter = say('lighter').now.handTint, again = say('more').now.handTint;
  assert.ok(first !== lighter && lighter !== again, '“lighter” and “more” go on with the part coloured last');
  assert.equal(say('take the purple off the hands').now.handTint, '');
  // the catalogue's own tones stay the catalogue's
  assert.deepEqual([talk(std)('gold hands').now.handColor, talk(std)('gold hands').now.handTint], ['gold', '']);
  const both = talk(std)('gold breguet hands');
  assert.deepEqual([both.now.handColor, both.now.handStyle], ['gold', 'breguet']);
  assert.match(both.message, /gilt.*Breguet/);
  // a bezel insert is not an inlay
  assert.equal(talk(normalize({ ...DEFAULT_DESIGN, ...PRESETS.dive.patch }))('an aluminium insert').now.details, '');
  assert.ok(suggestionsFor('#7a3fc0').length >= 5 && suggestionsFor('#7a3fc0').length <= 7, 'short, smart suggestions');
  assert.equal(coloursIn('burnt orange and #ABCDEF').length, 2);
});

test('every free colour is drawn in 2D and carried by the 3D model', () => {
  const hex = '#12ab34';
  const needs = { pusherTint: { caliber: 'sellita-sw500-1' }, bridgeTint: { dialFinish: 'skeleton', caliber: 'sellita-sw200-1', dateWindow: false }, rotorTint: { caseback: 'display' }, stitchTint: { stitching: 'contrast' }, chapterTint: { dialFinish: 'skeleton', caliber: 'sellita-sw200-1', dateWindow: false, chapterRing: 'full' }, handLumeTint: { lume: 'c3', handLume: 'lumed', handStyle: 'sword' }, lumeTint: { lume: 'c3' }, handTipTint: { handStyle: 'sword' } };
  for (const f of TINT_FIELDS) {
    const d = autofix(normalize({ quality: 'fine', ...needs[f], [f]: hex })).design;
    assert.equal(d[f], hex, `${f} is kept by the engine`);
    assert.ok(all2d(d).includes(hex), `${f} is drawn in 2D`);
    // the strap's lining faces the wrist: it is drawn in the Back view and is not a separate body in the model
    if (f !== 'liningTint') assert.ok(model(d).colours.has(hex), `${f} is on the 3D model`);
  }
  assert.equal(normalize({ handTint: 'javascript:alert(1)' }).handTint, '', 'only a colour is a colour');
  // a coloured case coating is honest about what each process can do
  const pink = validate(normalize({ caseTint: '#ee3f9a', caseTintKind: 'pvd' }));
  assert.ok(pink.some((i) => /pvd/i.test(i.message)), 'PVD cannot make pink, and says so');
});

// ---------- 3. figures ----------
test('owner: "I want the numbers to be lions" puts lions at the hours; "a drawing of a lion that fits the overall watch" engraves one across the dial; never a stand-in', () => {
  // drawings: the sentence makes candidates and changes nothing; the choice places exactly that one
  const say = talk(std), asked = say('I want the numbers to be lions');
  assert.equal(asked.ask.kind, 'drawing');
  assert.equal(asked.now.details, std.details, 'nothing is placed before a drawing is chosen');
  assert.doesNotMatch(asked.message, /\bDone\b/);
  assert.ok(asked.options.length >= 4 && asked.options.every((o) => readDetails(o.design.details).some((q) => q.kind === 'figure')));
  const a = say('use the first one');
  const m = readDetails(a.now.details)[0];
  assert.deepEqual([m.kind, m.host, m.figure, m.where], ['figure', 'markers', 'lion', 'all']);
  assert.match(a.message, /^Placed\. Lion: at every hour, [\d.]+ mm tall, applied in relief\./);
  const hours = derive(a.now).details[0].items.length;
  assert.ok(hours >= 10, 'a lion at every hour that is free');
  assert.equal((renderTop(a.now).match(/data-detail="0"/g) ?? []).length >= 1, true);
  assert.ok(model(a.now).details.includes('dial'), 'the lions are painted on the 3D dial');
  assert.equal(say('I want the dial to have a drawing of a lion that fits the overall watch').ask.kind, 'drawing');
  const b = say('the first one');
  const big = derive(b.now).details.find((p) => p.host === 'dial');
  assert.equal(big.figure, 'lion');
  assert.ok(big.sizeMm > 18, `across the whole dial: ${big.sizeMm} mm`);
  assert.match(b.message, /^Placed\. Lion: across the whole dial, tone on tone, under the hands, [\d.]+ mm tall, engraved/);
  for (const r of [a, b]) { assert.doesNotMatch(r.message, NOTE_ONLY); assert.doesNotMatch(JSON.stringify(readDetails(r.now.details)), /"figure":"crown"/); }
  assert.ok(FIGURE_IDS.length >= 30, 'a library of thirty figures');
  // other places: the back, the bezel, the rotor
  const sayBack = talk(std); sayBack('engrave an eagle on the back');
  const back = sayBack('1');
  assert.equal(readDetails(back.now.details)[0].host, 'back');
  assert.match(renderBack(back.now), /data-detail="0"/);
  assert.ok(model(back.now).details.includes('back'));
  // a subject the library does not hold is said, never swapped in silence
  const odd = talk(std)('a drawing of a platypus on the dial');
  assert.match(odd.message, /Personalise|upload/i);
  assert.doesNotMatch(odd.message, /^Done/);
});

test('a figure drawn by the model is path data and nothing else, checked by the server filter and by the engine', () => {
  assert.equal(cleanPath('M -80 -80 L 80 -80 L 0 90 Z', 100), 'M-0.8 -0.8L0.8 -0.8L0 0.9Z');
  for (const bad of ['<script>alert(1)</script>', 'M 0 0 url(#x)', 'javascript:1', 'M 0 0 L 99999 0', '']) assert.equal(cleanPath(bad, 100), '', bad);
  assert.equal(cleanDetail({ kind: 'figure', host: 'dial', figure: 'custom', art: '<svg onload=1>' }), null);
  const design = replySchema().properties.options.items.properties.design.properties;
  for (const k of [...TINT_FIELDS, 'details', 'detailsAction', 'texts', 'caseTintKind']) assert.ok(design[k], `the schema carries ${k}`);
  assert.match(instructions(), /Free design/);
  assert.match(instructions(), /handTint "#7a3fc0"/);
  const mine = normalize({ ...std, dialColor: '#123456' }); // a watch that is theirs already
  const r = readReply({ message: 'Done.', applied: 'art', suggestions: [], options: [{ name: 'x', story: 's', concept: 'c', why: [], level: 0, design: {
    handTint: '#7A3FC0', crownTint: 'javascript:1', detailsAction: 'replace',
    details: [{ kind: 'figure', host: 'dial', figure: 'custom', art: 'M -80 -80 L 80 -80 L 0 90 Z', subject: 'my shape' }, { kind: 'figure', host: 'back', figure: 'custom', art: '<script>alert(1)</script>' }, { kind: 'inlay', host: 'flank', shape: 'teeth', colour: '#ffffff' }],
    texts: { dialMovement: '', dialWater: 'keep', backMetal: 'keep', backWater: 'keep', backCalibre: 'keep' } } }] }, mine, 'draw my shape');
  const d = r.options[0].design;
  assert.equal(d.handTint, '#7a3fc0');
  assert.equal(d.crownTint, '');
  assert.deepEqual(readDetails(d.details).map((m) => [m.kind, m.host]), [['figure', 'dial'], ['inlay', 'flank']], 'the unsafe figure is dropped, the rest kept');
  assert.equal(readDetails(d.details)[0].art, 'M-0.8 -0.8L0.8 -0.8L0 0.9Z');
  assert.deepEqual(readTexts(d.texts), { dialMovement: '' });
  // what the client named outright is drawn even when the model only wrote a note
  const lazy = readReply({ message: 'Noted.', applied: 'noted', suggestions: [], options: [{ name: 'x', story: '', concept: '', why: [], level: 0, design: { customWork: 'Hands colour: purple' } }] }, mine, 'purple hands');
  assert.equal(lazy.options[0].design.handTint, '#7a3fc0');
});

// ---------- 4. stones ----------
test('owner: "I want to put on crystals now" asks WHERE with three drawn options; "one blue one white" alternates them stone by stone', () => {
  const say = talk(std), ask = say('I want to put on crystals now');
  assert.match(ask.message, /^Where should the crystals go\?/);
  assert.equal(ask.options.length, 4, 'the watch as it is, and three places drawn');
  assert.equal(ask.now.details, '', 'nothing changes until a place is chosen');
  for (const o of ask.options.slice(1)) assert.match(renderTop(o.design), /data-detail="0"/, `${o.name} is drawn`);
  const put = say('Around the bezel');
  assert.equal(readDetails(put.now.details)[0].host, 'bezel');
  assert.match(put.message, /^Done: \d+ glass crystals \(white\), [\d.]+ mm, around the bezel\./);
  const two = say('Make the crystals blue, one blue one white');
  const m = readDetails(two.now.details)[0], items = derive(two.now).details[0].items;
  assert.deepEqual([m.pattern, m.colour, m.colour2], ['alternate', '#2456c8', '#f4fbff']);
  assert.ok(items.length > 40 && items.every((it, i) => it.colour === (i % 2 ? m.colour2 : m.colour)), 'each stone has its own colour, in turn');
  const svg = renderTop(two.now);
  assert.ok(svg.includes('#2456c8') && svg.includes('#f4fbff'));
  assert.deepEqual(model(two.now).details.filter((t) => t === 0).length, 2, 'two colours of stones in the 3D bezel');
  // answered in other words, and in other places
  assert.equal(readDetails((() => { const s = talk(std); s('add crystals'); return s('at the hours'); })().now.details)[0].host, 'markers');
  assert.equal(readDetails((() => { const s = talk(std); s('put crystals on'); return s('on the side'); })().now.details)[0].host, 'flank');
  assert.equal(readDetails(talk(std)('emeralds on the lugs').now.details)[0].host, 'lugs');
  // physics stays real: a dive bezel is covered by its scale, and the conflict has more than one way out
  const dive = normalize({ ...DEFAULT_DESIGN, ...PRESETS.dive.patch, details: JSON.stringify([{ kind: 'stones', host: 'bezel' }]) });
  const issue = validate(dive).find((i) => /scale/.test(i.message));
  assert.ok(issue && (issue.ways?.length ?? 0) >= 2, 'a conflict with several fixes is asked, not decided in silence');
  // hundreds of stones still draw fast
  const many = normalize({ ...std, details: JSON.stringify([{ kind: 'stones', host: 'bezel', size: 0.8 }, { kind: 'stones', host: 'dial', size: 0.8 }, { kind: 'stones', host: 'flank', size: 0.8 }]) });
  const t0 = performance.now(); renderTop(many); const ms = performance.now() - t0;
  assert.ok(derive(many).details.reduce((n, p) => n + p.items.length, 0) > 150);
  assert.ok(ms < 1500, `drawn in ${Math.round(ms)} ms`);
});

// ---------- 5. the printed lines ----------
test('owner: "Remove the quartz and 100 m" removes the printed words, in 2D and in 3D, and never touches the movement; mis-heard and mistyped words are understood', () => {
  const word = textsOf(std).find((t) => t.id === 'dialMovement').standard, water = textsOf(std).find((t) => t.id === 'dialWater').standard;
  assert.ok(on2d(std, word) && on2d(std, water), 'the standard watch prints both');
  assert.ok(model(std).text.includes(word) && model(std).text.includes(water), 'in 3D too');
  const r = talk(std)('Remove the quartz and 100 m');
  assert.deepEqual(readTexts(r.now.texts), { dialMovement: '', dialWater: '' });
  assert.deepEqual([r.now.caliber, r.now.waterResistance], [std.caliber, std.waterResistance], 'the movement and the seals are as they were');
  assert.match(r.message, /^Removed: .*100 m/);
  assert.ok(!on2d(r.now, word) && !on2d(r.now, water), 'gone from the drawing');
  const m3 = model(r.now).text;
  assert.ok(!m3.includes(word) && !m3.includes(water), 'gone from the 3D dial');
  // the owner's screenshot: "renove Quartz"
  const typo = talk(std)('renove Quartz');
  assert.deepEqual(readTexts(typo.now.texts), { dialMovement: '' });
  assert.ok(!on2d(typo.now, word) && on2d(typo.now, water), '2D');
  assert.ok(!model(typo.now).text.includes(word), '3D');
  assert.ok(model(typo.now).text.includes(water), 'the line that was not named stays');
  // the verb split around the object, or at the end
  for (const brief of ['take the quartz off', 'take quartz away', 'quartz off', 'no need for the quartz word', 'remov the quartz', 'delete the word automatic', 'get rid of the automatic'])
    assert.deepEqual(readTexts(talk(std)(brief).now.texts), { dialMovement: '' }, brief);
  for (const brief of ['get the 100 m off the dial', 'Remove the Honda m', 'remove the hundred meters', 'take the 100m off'])
    assert.deepEqual(readTexts(talk(std)(brief).now.texts), { dialWater: '' }, brief);
  // reworded, and put back
  const say = talk(std);
  assert.equal(readTexts(say('change the word automatic to SELF WINDING').now.texts).dialMovement, 'SELF WINDING');
  say('remove the 100 m');
  assert.equal(readTexts(say('put the 100 m back').now.texts).dialWater, undefined);
  // the back
  const back = normalize({ ...std, texts: JSON.stringify({ backWater: '' }) });
  assert.notEqual(renderBack(back), renderBack(std));
});

test('the reader forgives a slip of the finger on verbs, parts and colours, dictation and simple Hebrew', () => {
  for (const [said, want] of [['renove', 'remove'], ['bezle', 'bezel'], ['hnads', 'hands'], ['purpel', 'purple'], ['skelaton', 'skeleton'], ['titanum', 'titanium'], ['chnage', 'change'], ['yelow', 'yellow']])
    assert.match(tidyWords(`${said} it`).words, new RegExp(`^${want} `), said);
  for (const ok of ['bold', 'gold', 'market', 'while', 'black', 'steel', 'store']) assert.equal(tidyWords(ok).words, ok, `${ok} is left alone`);
  assert.equal(talk(std)('chnage the hnads to purpel').now.handTint, '#7a3fc0');
  const two = talk(std)('make the bezle red and the crwon yelow').now;
  assert.ok(two.bezelTint && two.crownTint);
  assert.equal(talk(std)('מחוגים סגולים').now.handTint, '#7a3fc0');
});

// ---------- every placed detail has a body in 3D ----------
test('each free-design element drawn in 2D has its counterpart on the 3D model', () => {
  const pairs = [['inlay', 'flank'], ['inlay', 'bezel'], ['inlay', 'lugs'], ['inlay', 'crown'], ['inlay', 'strap'], ['inlay', 'dial'], ['inlay', 'markers'], ['stones', 'bezel'], ['stones', 'markers'], ['stones', 'flank'], ['stones', 'lugs'], ['stones', 'crown'], ['stones', 'dial'], ['stones', 'strap'],
    ['figure', 'markers'], ['figure', 'dial'], ['figure', 'back'], ['figure', 'bezel'], ['figure', 'rotor'], ['stripe', 'dial'], ['stripe', 'strap'], ['sector', 'dial'], ['sector', 'bezel'], ['text', 'dial'], ['custom', 'dial'], ['custom', 'flank'], ['custom', 'strap'], ['custom', 'back']];
  for (const [kind, host] of pairs) {
    const d = normalize({ quality: 'fine', ...(host === 'rotor' && { caseback: 'display' }), details: JSON.stringify([{ kind, host, figure: 'lion', text: 'HELLO' }]) });
    const p = derive(d).details[0];
    assert.equal(p.host, host, `${kind} on ${host} is kept`);
    assert.match(all2d(d), /data-detail="0"/, `${kind} on ${host} is drawn in 2D`);
    const tags = model(d).details;
    assert.ok(tags.length > 0, `${kind} on ${host} is on the 3D model`);
  }
});

// ---------- 7. chat quality ----------
test('chat: never a note in place of a drawing, no unrelated lines, at most three sentences, and never a state the watch does not have', () => {
  const say = talk(std);
  const turns = ['The side, I want white stuff, like white teeth', 'purple hands', 'a red crown', 'no numbers at all', 'glow in the dark', 'thicker strap', 'match the strap to the dial', 'without a date window'].map((b) => [b, say(b)]);
  for (const [brief, r] of turns) {
    assert.equal(r.inPlace, true, brief);
    assert.match(r.message, /^Done: /, brief);
    assert.ok(sentences(r.message) <= 3, `${brief}: ${r.message}`);
    assert.doesNotMatch(r.message, NOTE_ONLY, brief);
    assert.doesNotMatch(r.message, /wrist|strip of paper|budget/i, `${brief}: no unrelated line`);
  }
  // the wrist is spoken of on a turn about size
  assert.match(talk(std)('make it bigger').message, /wrist/);
  const big = talk(std)('make it 47');
  assert.match(big.message, /To make it work: Strap width: 20 mm → 24 mm\. 47 mm is far wider/);
  // "already" only about a value that was checked, and named
  const same = talk(std)('purple hands'); void same;
  const again = sketch({ brief: 'a navy dial', current: normalize({ ...std, dialColor: '#1c3a63' }) });
  assert.doesNotMatch(again.message, /already has that/);
  // a wish no reader can place is DRAWN as a labelled element where it goes, and the limit is called a limit of the reader
  const odd = talk(std)('make the case out of reclaimed driftwood');
  assert.match(odd.message, /limit of this reader, not of watchmaking/);
  assert.match(renderTop(odd.now), /data-schematic="1"/);
  assert.ok(model(odd.now).details.length > 0, 'the label is on the 3D watch too');
  // a dislike gets alternatives, drawn; the watch stays
  const hate = talk(std)('I hate it');
  assert.match(hate.message, /^Understood/);
  assert.ok(hate.options.length >= 3);
  assert.deepEqual(hate.options[0].design, std);
  // their own picture: a figure holds its place, the reply says so and offers the upload
  const own = talk(std)('Put my daughter’s drawing of a bird on the dial');
  assert.match(own.message, /cannot see your own picture.*upload/i);
  assert.equal(own.ask.kind, 'drawing');
  assert.deepEqual(own.now, std, 'the watch waits for the choice');
  // a metal bracelet has no leather colour: the wish is answered, and the way to it is drawn at the side
  const steel = normalize({ ...std, strap: 'bracelet' });
  const strap = sketch({ brief: 'an orange strap', current: steel });
  assert.equal(strap.options[0].design.strapColor, steel.strapColor, 'no leftover colour on the bracelet');
  assert.ok(strap.options.length >= 2 && strap.options.slice(1).some((o) => o.design.strap !== 'bracelet'), 'an orange strap is drawn at the side');
  // the home page's example sentences draw what they say
  const carbon = sketch({ brief: 'Forged carbon, with the balance showing' }).options[0];
  assert.equal(carbon.design.caseMaterial, 'forged-carbon');
  assert.equal(derive(carbon.design).caliber.openHeart ?? carbon.design.caliber, derive(carbon.design).caliber.openHeart ?? 'tmi-nh38a');
  assert.match(carbon.concept, /exactly as you described/);
  const white = sketch({ brief: 'A white sporty watch with a wild touch of colours' }).options[0];
  assert.equal(white.design.dialColor, '#f6f5f0');
  assert.ok(TINT_FIELDS.filter((k) => white.design[k]).length >= 3 && readDetails(white.design.details).length >= 1, 'the wild colours are on the watch');
  // and "exactly as you described" is never said over words that were not used
  const partly = sketch({ brief: 'a blue diver with flibbertigibbet' }).options[0];
  assert.doesNotMatch(partly.concept, /exactly as you described/);
  assert.match(partly.concept, /could not use “flibbertigibbet”/);
});

// ---------- 8. ideas ----------
test('ideas: three different concepts made from the client’s own watch, each fully drawn; "bolder" is visibly bolder; the watch itself stays', () => {
  for (const base of [std, normalize({ ...DEFAULT_DESIGN, ...PRESETS.dive.patch }), normalize({ ...std, dialColor: '#b3122a', strap: 'rubber' })]) {
    const ideas = ideasFor(base, { words: 'ideas', n: 3 });
    assert.equal(new Set(ideas.map((o) => o.id)).size, 3, 'three different concepts');
    assert.equal(new Set(ideas.map((o) => o.name)).size, 3);
    for (const o of ideas) {
      const d = autofix({ ...base, ...o.patch }).design;
      assert.ok(isBuildable(d), o.name);
      assert.notEqual(renderTop(d), renderTop(base), `${o.name} is seen on the drawing`);
      assert.ok(o.wow >= 14 && o.special && o.cost && o.story, `${o.name} is a concept with its reason and its one consequence, not a recolour`);
    }
    const loud = ideasFor(base, { words: 'ideas', n: 3, bold: 2 }), quiet = ideaRound(base, { words: 'ideas', mode: 'similar' }).ideas;
    const least = (list) => Math.min(...list.map((o) => o.wow)), most = (list) => Math.max(...list.map((o) => o.wow));
    assert.ok(least(loud) >= WOW_MIN.bolder && least(loud) > least(quiet) && most(loud) >= most(quiet), 'bolder ideas carry more than quiet ones');
    const next = ideasFor(base, { words: 'ideas', n: 3, skip: ideas.map((o) => o.id) });
    assert.ok(next.some((o) => !ideas.map((i) => i.id).includes(o.id)), 'asking again brings new ones');
  }
  const more = [1, 2, 3].map((level) => splash(std, level, 7));
  assert.ok(more[0].said.length < more[1].said.length && more[1].said.length < more[2].said.length, 'each level of colour adds something that is named');
  // in the chat
  const say = talk(), first = say('A white sporty watch with a wild touch of colours');
  assert.equal(first.options.length, 3);
  assert.equal(new Set(first.options.map((o) => o.name)).size, 3);
  const before = first.now, colours = say('more colors');
  assert.notDeepEqual(colours.now, before, '“more colors” adds colour to the watch itself');
  assert.match(colours.message, /^Done: /);
  const held = colours.now, bolder = say('Bolder ideas');
  assert.deepEqual(bolder.options[0].design, held, 'the Bolder ideas button leaves the watch on screen alone');
  assert.equal(bolder.options.length, 4);
  assert.equal(new Set(bolder.options.slice(1).map((o) => o.name)).size, 3);
  for (const o of bolder.options.slice(1)) assert.notEqual(renderTop(o.design), renderTop(held), o.name);
  const zombie = talk()('a zombie watch');
  assert.match(zombie.message, /zombie/i);
  // the skull of a zombie watch is a drawing too: it is chosen first, never placed straight from the sentence
  assert.ok(!readDetails(zombie.now.details).some((m) => m.kind === 'figure'));
  assert.match(zombie.message, /skull is not on the watch yet/);
});

// ---------- old designs ----------
test('a design made before free design loads and draws exactly as before', () => {
  const fresh = normalize();
  for (const k of [...TINT_FIELDS, 'details', 'texts']) assert.equal(fresh[k], '', k);
  const old = Object.fromEntries(Object.entries({ ...DEFAULT_DESIGN, ...PRESETS.dive.patch }).filter(([k]) => !TINT_FIELDS.includes(k) && !['details', 'texts', 'caseTintKind'].includes(k)));
  const full = normalize({ ...DEFAULT_DESIGN, ...PRESETS.dive.patch });
  assert.deepEqual(normalize(old), full);
  const ids = (svg) => svg.replace(/\bw\d+/g, 'w'); // each drawing numbers its own gradients
  assert.equal(ids(renderTop(old)), ids(renderTop(full)));
  assert.doesNotMatch(renderTop(full), /data-detail|data-schematic/);
  assert.deepEqual(model(full).details, []);
  // junk in the new fields never breaks a watch
  const junk = normalize({ details: '{not json', texts: '[1,2]', handTint: 'red', caseTintKind: 'magic' });
  assert.deepEqual([junk.details, junk.texts, junk.handTint, junk.caseTintKind], ['', '', '', 'cerakote']);
  assert.equal(readDetails(normalize({ details: JSON.stringify(Array.from({ length: 60 }, () => ({ kind: 'stones', host: 'bezel' }))) }).details).length, 24, 'at most 24 details');
  assert.ok(flexWish({ brief: 'a bigger case', words: 'a bigger case', base: std }) === null || Object.keys(flexWish({ brief: 'a bigger case', words: 'a bigger case', base: std }).patch).length === 0, 'the free-design reader leaves other requests alone');
});

// ---------- the client's own text is never an instruction ----------
test('quoted and engraved text is only text: no size, colour, metal or part is read from it; a second quoted line is drawn; the reply stays short', async () => {
  const { readFileSync } = await import('node:fs');
  const base = normalize({ ...DEFAULT_DESIGN, caseDiameter: 37, lugWidth: 19, purpose: 'dress' });
  const personal = ['engraving', 'engraving2', 'engraving3', 'engravingFont', 'engravingLayout', 'marks', 'customWork'];
  const say = (brief) => { const r = sketch({ brief, current: base }); const d = normalize(r.options[0]?.design ?? base); return { r, d, changed: Object.keys(d).filter((k) => d[k] !== base[k]) }; };
  // the owner's sentence
  const a = say('engrave "Yoav & Noam 2026" on the back in script on an arc, and "Love Israel" on a second line');
  assert.equal(a.d.caseDiameter, 37, 'the year in the engraving is not a case width');
  assert.equal(a.d.lugWidth, 19);
  assert.equal(a.d.engraving, 'Yoav & Noam 2026');
  assert.equal(a.d.engraving2, 'Love Israel', 'the second quoted text is the second line');
  assert.ok(a.changed.every((k) => personal.includes(k)), `only the engraving changed: ${a.changed}`);
  const back = renderBack(a.d);
  const cut = [...back.matchAll(/data-t="([0-9a-f]+)"/g)].map((m) => String.fromCodePoint(parseInt(m[1], 16))).join(''); // the ring is cut letter by letter
  assert.ok(cut.includes('Yoav&Noam2026') && cut.includes('LoveIsrael'), `both lines are drawn on the back, whole: ${cut}`);
  assert.ok(sentences(a.r.message) <= 3, a.r.message);
  assert.ok(!/changed from|To make it work/.test(a.r.message), `no field-by-field list in the bubble: ${a.r.message}`);
  assert.ok(/changed from/i.test(a.r.detail ?? ''), 'the list of changes waits under Details');
  // numbers, colours, materials and part words inside the text
  for (const text of ['Gold 44 mm', 'blue 2026', 'steel', 'titanium bezel 2026', 'red hands 50 mm', 'remove the date']) {
    for (const brief of [`engrave "${text}" on the back`, `write "${text}" on the back`, `engrave ${text} on the back`]) {
      const t = say(brief);
      assert.ok(t.changed.length && t.changed.every((k) => personal.includes(k)), `${brief}: changed ${t.changed}`);
      assert.equal(t.d.engraving.toLowerCase(), text.toLowerCase(), brief);
      assert.ok(sentences(t.r.message) <= 3, t.r.message);
    }
    const dial = say(`put "${text}" on the dial`);
    assert.ok(dial.changed.every((k) => personal.includes(k) || k === 'details' || k === 'texts'), `put "${text}" on the dial: changed ${dial.changed}`);
  }
  // a wish beside the text is still read, the text still untouched
  const both = say('engrave "titanium bezel 2026" on the back and make the hands red');
  assert.equal(both.d.engraving, 'titanium bezel 2026');
  assert.ok(both.d.handTint && both.d.caseMaterial === base.caseMaterial && both.d.caseDiameter === 37);
  assert.ok(sentences(both.r.message) <= 3, both.r.message);
  // quoted text given to a printed line keeps its own spelling and case, and typos are not "corrected" inside it
  assert.equal(JSON.parse(say('change automatic to "Noa 1984"').d.texts).dialMovement, 'Noa 1984');
  assert.equal(tidyWords('engrave "Renove bezle" on the back').words, 'engrave "Renove bezle" on the back');
  // the flat buckle never lies over the case back: it is a chip that opens
  const studio = readFileSync(new URL('../public/js/ui/studio.js', import.meta.url), 'utf8'), css = readFileSync(new URL('../public/styles.css', import.meta.url), 'utf8');
  assert.match(studio, /el\('details', \{ class: 'strap-chip'/);
  assert.match(css, /\.viewer \.strap-chip > summary/);
});

test('two wishes in one sentence are both done: purple hands and lion numbers', async () => {
  const { flexWish } = await import('../public/js/flex.js');
  const { DEFAULT_DESIGN } = await import('../public/js/catalog.js');
  for (const t of ['make the hands purple and the numbers lions', 'make the numbers lions and the hands purple', 'make the numbers lions']) {
    const r = flexWish({ brief: t, words: t, base: { ...DEFAULT_DESIGN } });
    assert.ok(r && /"figure":"lion"/.test(r.patch.details ?? ''), `${t}: lions drawn`);
    if (/purple/.test(t)) assert.ok(r.patch.handTint, `${t}: hands tinted`);
  }
});

test('everyday wording is read: numbers said in words, short misspellings, simple Hebrew, a colour of two words, and a date window is not a date to engrave', () => {
  const base = normalize({ caseMaterial: 'steel-316l', caseDiameter: 38, dialColor: '#f4f2ec', strap: 'calf', dateWindow: false });
  const one = (brief, from = base) => { const r = sketch({ brief, current: from, state: {} }); return { r, d: r.inPlace && r.options?.[0] ? normalize(r.options[0].design) : from }; };
  assert.equal(one('forty millimetres wide').d.caseDiameter, 40);
  assert.equal(one('mak the dail bleu').d.dialColor, '#23508c');
  assert.equal(one('chnage the strp to rubbr').d.strap, 'rubber');
  assert.equal(one('tiffany blue dial').d.dialColor, '#7fd8cf');
  const he = one('מחוגים זהב ולוח ירוק').d;
  assert.equal(he.dialColor, '#20452f'); assert.notEqual(he.handColor, base.handColor);
  assert.match(one('כמה זה עולה?').r.message, /\$/);
  const date = one('add a date window');
  assert.ok(!/which date/i.test(date.r.message), date.r.message); assert.equal(date.d.dateWindow, true);
  // words that follow "engrave" at once are the text itself, whatever they say
  const eng = one('engrave remove the date on the back', normalize({ ...base, dateWindow: true })).d;
  assert.equal(eng.engraving, 'remove the date'); assert.equal(eng.dateWindow, true);
});
