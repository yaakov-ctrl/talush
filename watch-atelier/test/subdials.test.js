// Small dials (the "little watches inside the dial"): designed by chat and by clicking, drawn where they are,
// driven by a real movement or honestly marked as custom work, and written row by row on the watchmaker's sheet.
import test from 'node:test';
import assert from 'node:assert/strict';
import { normalize, derive, validate, autofix, isBuildable } from '../public/js/engine.js';
import { DEFAULT_DESIGN, CALIBERS, PRESETS } from '../public/js/catalog.js';
import { sketch, readReply, instructions } from '../public/js/designer.js';
import { readSubdials, writeSubdials, subdialRows, subdialNotes, withSubdial, ownList, SHOWS, SUBDIAL_MIN, SUBDIALS_MAX, MODULE_MM } from '../public/js/subdials.js';
import { subdialWish, subdialTidy, pickMovement, settleSubdials } from '../public/js/subdialchat.js';
import { subdialPatch } from '../public/js/ui/subdialpanel.js';
import { renderTop } from '../public/js/render.js';
import { techPack } from '../public/js/techpack.js';
import { replySchema, expandDesign, shortSchema } from '../server/ai.js';

const START = 'A steel sports watch with a black dial on a steel bracelet';
/** A conversation through the offline reader, as the page runs it: each reply's first option becomes the watch. */
function talk(lines) {
  let current = null, state = null;
  const history = [], turns = [];
  for (const brief of lines) {
    const r = sketch({ brief, current, history: [...history], state });
    state = r.state ?? state;
    const before = current;
    if (r.options?.[0]) current = normalize(r.options[0].design);
    history.push({ role: 'user', content: brief }, { role: 'assistant', content: r.message });
    turns.push({ brief, reply: r.short ? r.short.join(' ') : r.message, before, design: current, list: current ? derive(current).subdials.list : [], x: current ? derive(current) : null, options: r.options?.length ?? 0 });
  }
  return turns;
}
const said = (list) => list.map((p) => `${p.shows}@${p.at}`).join(' ');
const sentences = (text) => text.split(/(?<=[.?!])\s+/).filter(Boolean).length;
const drawn = (d) => [...renderTop(d).matchAll(/<g data-subdial="(\d+)" data-shows="([a-z0-9]+)"/g)].map((m) => m[2]);

test('the client\'s sentences, one after another: each is done as said, drawn, buildable, and the case width never moves', () => {
  const t = talk([START,
    'add three small dials on the dial like a stopwatch',
    'make the small dials silver with black hands',
    'remove the small dial at 9',
    'put only two small dials, one at 3 and one at 9',
    'add a small seconds dial at 6',
    'make the small dials bigger',
    'I want a small dial that shows the day of the week at 12',
    'three subdials at 3, 6 and 9 in white on the black dial, panda style',
    'the stopwatch hand in orange',
    'move the one at 6 to 12',
    'make the hand of the seconds one red',
    'make them smaller',
    'no subdials']);
  const width = t[0].design.caseDiameter;
  for (const turn of t.slice(1)) {
    assert.equal(turn.design.caseDiameter, width, `"${turn.brief}" changed the case width`);
    assert.ok(isBuildable(turn.design), `"${turn.brief}": ${validate(turn.design).filter((i) => i.level === 'error').map((i) => i.id)}`);
    assert.ok(sentences(turn.reply) <= 4, `"${turn.brief}" is answered in ${sentences(turn.reply)} sentences: ${turn.reply}`);
    assert.doesNotMatch(turn.reply, /undefined|NaN|\[object|subdial\b|register|tri-?compax|calib(?:er|re)\b/i, turn.reply);
    // what the design holds is what the drawing shows
    assert.deepEqual(drawn(turn.design), turn.list.map((p) => p.shows), `"${turn.brief}" is drawn as the design has it`);
  }
  const [, three, silver, gone9, two, sec6, bigger, day, panda, orange, moved, redHand, smaller, none] = t;
  // three like a stopwatch: the classic layout on a real movement, with its push-buttons and central stopwatch hand
  assert.equal(said(three.list), 'minutes30@3 hours12@6 seconds@9');
  assert.equal(three.design.caliber, 'sellita-sw510');
  assert.equal(three.x.subdials.custom, false);
  assert.equal(three.x.crown.pushers.length, 2, 'push-buttons');
  assert.equal(three.x.subdials.centre, 'chrono');
  assert.match(three.reply, /push-buttons/); assert.match(three.reply, /thick/); assert.match(three.reply, /date window/i);
  assert.equal(three.design.datePosition, 'at-430');
  // colour and hands
  for (const p of silver.list) { assert.equal(p.colour, '#c8cacd'); assert.equal(p.hand, '#101114'); }
  assert.equal(silver.design.dialColor, three.design.dialColor, 'the main dial keeps its colour');
  assert.equal(silver.design.handColor, three.design.handColor, 'the main hands keep theirs');
  // removal: the movement stays, the hand is left off, and it is said
  assert.equal(said(gone9.list), 'minutes30@3 hours12@6');
  assert.equal(gone9.design.caliber, 'sellita-sw510');
  assert.match(gone9.reply, /left off/);
  // two at 3 and 9: a real two-counter movement
  assert.equal(said(two.list), 'minutes30@3 seconds@9');
  assert.equal(two.x.subdials.custom, false);
  assert.equal(two.design.caliber, 'sellita-sw510-bh');
  // small seconds at 6 beside two others: drawn, and honestly custom
  assert.ok(sec6.list.some((p) => p.shows === 'seconds' && p.at === 6));
  assert.equal(sec6.list.filter((p) => p.shows === 'seconds').length, 1, 'a watch has one running seconds');
  assert.equal(sec6.x.subdials.custom, true);
  assert.match(sec6.reply, /watchmaker builds/); assert.match(sec6.reply, /thicker/);
  // bigger: the small dials, in millimetres, never the case
  assert.ok(bigger.list.every((p, i) => p.mm > sec6.list[i].mm));
  assert.match(bigger.reply, /\d mm across \(they were/);
  // the day at 12
  assert.ok(day.list.some((p) => p.shows === 'day' && p.at === 12));
  // panda
  assert.equal(said(panda.list), 'minutes30@3 hours12@6 seconds@9');
  for (const p of panda.list) assert.equal(p.colour, '#f6f5f0');
  assert.equal(panda.design.dialColor, '#101114');
  assert.equal(panda.design.caliber, 'sellita-sw510');
  // the stopwatch hand is the long one at the centre, not the small ones
  assert.match(orange.design.secondsTint, /^#[0-9a-f]{6}$/); assert.notEqual(orange.design.secondsTint, panda.design.secondsTint);
  assert.match(orange.reply, /long stopwatch hand at the centre is orange/);
  assert.deepEqual(orange.list.map((p) => p.hand), panda.list.map((p) => p.hand));
  // moving one
  assert.equal(said(moved.list), 'minutes30@3 hours12@12 seconds@9');
  // one hand
  assert.equal(redHand.list.find((p) => p.shows === 'seconds').hand, '#d2232a');
  assert.ok(redHand.list.filter((p) => p.shows !== 'seconds').every((p) => p.hand !== '#d2232a'));
  // "them" are the small dials
  assert.ok(smaller.list.every((p, i) => p.mm < redHand.list[i].mm));
  // none: back to a plain movement, the push-buttons go, and it is said
  assert.equal(none.list.length, 0);
  assert.equal(none.x.crown.pushers.length, 0);
  assert.ok(!CALIBERS[none.design.caliber].complications.includes('chrono'));
  assert.match(none.reply, /push-buttons are gone/);
});

test('questions, typos, Hebrew and a first brief', () => {
  const [, , ask] = talk([START, 'add three small dials like a stopwatch', 'what do the three small dials do?']);
  assert.equal(ask.options, 0, 'a question changes nothing');
  assert.match(ask.reply, /minutes of the stopwatch/); assert.match(ask.reply, /seconds ticking/); assert.match(ask.reply, /Sellita SW510/);
  // typos
  assert.match(subdialTidy('two subdails like a chronogragh'), /small dials|subdials/);
  const typo = talk([START, 'add three subdails like a chronogragh'])[1];
  assert.equal(said(typo.list), 'minutes30@3 hours12@6 seconds@9');
  // Hebrew
  const he = talk([START, 'שלושה שעונים קטנים בלוח'])[1];
  assert.equal(said(he.list), 'minutes30@3 hours12@6 seconds@9');
  assert.equal(he.design.caseDiameter, talk([START])[0].design.caseDiameter);
  assert.equal(said(talk([START, 'סטופר'])[1].list), 'minutes30@3 hours12@6 seconds@9');
  // "two small dials" with no places: the classic 3 and 9
  assert.equal(said(talk([START, 'add two small dials'])[1].list), 'minutes30@3 seconds@9');
  // a first brief
  const first = talk(['A steel chronograph with three small dials, a black dial and a leather strap'])[0];
  assert.equal(said(first.list), 'minutes30@3 hours12@6 seconds@9');
  assert.match(first.reply, /three small dials/);
  const dress = talk(['a dress watch in gold with a white dial and small seconds at 6'])[0];
  assert.equal(said(dress.list), 'seconds@6');
  assert.equal(dress.x.subdials.custom, false);
  assert.equal(dress.x.crown.pushers.length, 0);
  // a case size in the same sentence goes to the case, the colour to the small dials
  const [, , both] = talk([START, 'add three small dials like a stopwatch', 'make the case 41 mm and the small dials blue']);
  assert.equal(both.design.caseDiameter, 41);
  assert.ok(both.list.every((p) => p.colour === '#2456c8'));
});

test('movement truth: a layout a real movement has runs on that movement; one that none has is drawn, called custom, and written on the sheet', () => {
  const base = normalize(DEFAULT_DESIGN);
  const on = (list) => settleSubdials({ ...base, subdials: writeSubdials(list) });
  const cases = [
    [[{ shows: 'minutes30', at: 3 }, { shows: 'hours12', at: 6 }, { shows: 'seconds', at: 9 }], ['sellita-sw510', 'eta-7753', 'tmi-vk63'], false],
    [[{ shows: 'minutes30', at: 12 }, { shows: 'hours12', at: 6 }, { shows: 'seconds', at: 9 }], ['eta-7750', 'sellita-sw500-1'], false],
    [[{ shows: 'minutes30', at: 3 }, { shows: 'seconds', at: 9 }], ['sellita-sw510-bh'], false],
    [[{ shows: 'seconds', at: 6 }], ['sellita-sw260-1', 'eta-6498-1', 'peseux-7001', 'sellita-sw290-1'], false],
    [[{ shows: 'day', at: 12 }, { shows: 'seconds', at: 6 }], null, true],
    [[{ shows: 'seconds', at: 2 }, { shows: 'minutes30', at: 5 }, { shows: 'hours24', at: 10 }], null, true],
  ];
  for (const [list, ids, custom] of cases) {
    const d = on(list), x = derive(d);
    assert.equal(x.subdials.custom, custom, said(x.subdials.list));
    if (ids) assert.ok(ids.includes(d.caliber), `${said(x.subdials.list)} runs on ${d.caliber}`);
    assert.ok(isBuildable(autofix(d).design));
    if (custom) {
      // drawn all the same, thicker by the module, and said on the sheet in so many words
      assert.equal(x.subdials.module, MODULE_MM);
      assert.ok(x.stack.some((s) => /module/i.test(s.label)));
      assert.match(subdialNotes(d, x).join(' '), /Custom/);
      assert.ok(validate(d).some((i) => i.id === 'subdial-custom' && i.level === 'info'), 'custom work is information, never a refusal');
      assert.equal(drawn(d).length, list.length);
    }
  }
  // every catalogue movement with small dials says what each shows, and its unsure numbers are marked
  for (const [id, c] of Object.entries(CALIBERS)) for (const at of c.subdials) assert.ok(SHOWS[c.dials?.[at] ?? 'seconds'], `${id} at ${at}`);
  for (const id of ['eta-7750', 'eta-7753', 'sellita-sw510', 'sellita-sw510-bh', 'tmi-vk63', 'tmi-vk64', 'sellita-sw290-1']) {
    assert.ok(CALIBERS[id].confirm?.length, `${id} lists what to confirm`);
    const d = normalize({ ...DEFAULT_DESIGN, caliber: id });
    assert.match(subdialNotes(d, derive(d)).join(' '), /To confirm with the supplier/);
  }
  // pickMovement prefers the watch's own movement when it already drives the layout
  assert.equal(pickMovement(ownList(normalize({ ...DEFAULT_DESIGN, caliber: 'eta-7753' })), normalize({ ...DEFAULT_DESIGN, caliber: 'eta-7753' })).id, 'eta-7753');
});

test('only physics refuses: overlap, the centre, the edge and a dial too small to read; each says why, with figures, and the nearest that works is drawn', () => {
  const base = normalize({ ...DEFAULT_DESIGN, caliber: 'sellita-sw510' });
  const bad = {
    'subdial-overlap': [{ shows: 'minutes30', at: 3, size: 12 }, { shows: 'seconds', at: 4, size: 12 }],
    'subdial-centre': [{ shows: 'seconds', x: 4, y: 0, size: 7 }],
    'subdial-edge': [{ shows: 'seconds', x: 0, y: -13.5, size: 8 }],
    'subdial-small': [{ shows: 'seconds', at: 6, size: 2.5 }],
  };
  for (const [id, list] of Object.entries(bad)) {
    const d = normalize({ ...base, subdials: writeSubdials(list) });
    const issue = validate(d).find((i) => i.id === id);
    assert.ok(issue, `${id} is caught`);
    assert.equal(issue.level, 'error');
    assert.match(issue.message, /\d/, `${id} gives its figures: ${issue.message}`);
    const fixed = autofix(d).design;
    assert.ok(isBuildable(fixed), id);
    assert.ok(derive(fixed).subdials.list.length >= 1, `${id}: the nearest that works is kept, not thrown away`);
    assert.ok(derive(fixed).subdials.list.every((p) => p.mm >= SUBDIAL_MIN));
  }
  // by chat: two cannot share one place, more than fit are not squeezed in, and the watch is left as it was
  const tri = { ...base, subdials: '' };
  const clash = subdialWish('move the one at 9 to 3', tri, {});
  assert.equal(clash.refused, true); assert.match(clash.did, /already a small dial at 3/);
  let full = normalize({ ...base, subdials: writeSubdials([3, 6, 9, 12].map((at, i) => ({ shows: ['minutes30', 'hours12', 'seconds', 'day'][i], at, size: 10 }))) });
  full = autofix(full).design;
  const more = subdialWish('add a moon phase', full, {});
  assert.equal(more.refused, true);
  assert.match(more.did, /no clear room/);
  assert.equal(more.changed, false);
  // a size that cannot fit gives the largest that does, and says it
  const big = subdialWish('make the small dials 20 mm', tri, {});
  assert.match(`${big.did} ${big.shorts.join(' ')}`, /largest that fits/);
  assert.ok(derive(normalize({ ...tri, ...big.patch })).subdials.list.every((p) => p.mm < 20));
  assert.ok(readSubdials(writeSubdials(Array.from({ length: 9 }, (_, i) => ({ shows: 'decor', at: i + 1 })))).length <= SUBDIALS_MAX);
});

test('knock-on effects are said in the reply: the movement, the thickness, the push-buttons, the date window, the hour markers', () => {
  const t = talk([START, 'add three small dials like a stopwatch']);
  const r = t[1].reply;
  assert.match(r, /It now runs on the Sellita SW510/);
  assert.match(r, /\d+(\.\d)? mm thick \(it was \d+(\.\d)? mm\)/);
  assert.match(r, /two push-buttons/);
  assert.match(r, /date window moved/i);
  assert.ok(t[1].x.thickness > t[0].x.thickness);
  // numerals under a small dial are left out whole, and the layout says which
  const d = normalize({ ...t[1].design, markers: 'arabic' });
  const svg = renderTop(d), hours = new Set([...svg.matchAll(/data-hour="(\d+)"/g)].map((m) => Number(m[1])));
  for (const h of [3, 6, 9]) assert.ok(!hours.has(h), `no numeral under the small dial at ${h}`);
  assert.ok(hours.has(12) && hours.has(1));
});

test('the watchmaker\'s sheet: one row per small dial with what it shows, where, how large, its colour, finish and hand, and what drives it', () => {
  const list = [{ shows: 'minutes30', at: 3, colour: '#f6f5f0', hand: '#d2232a', handStyle: 'arrow' }, { shows: 'hours12', at: 6, finish: 'flat', ring: 'none' }, { shows: 'seconds', at: 9, size: 8 }];
  const d = normalize({ ...DEFAULT_DESIGN, caliber: 'sellita-sw510', subdials: writeSubdials(list) }), x = derive(d);
  const rows = subdialRows(d, x);
  assert.equal(rows.length, 3);
  for (const r of rows) for (const k of ['label', 'function', 'position', 'diameter', 'finish', 'hand', 'driven']) assert.ok(String(r[k]).length > 0 && !/undefined|NaN/.test(String(r[k])), `${k}: ${r[k]}`);
  assert.equal(rows[2].diameter, 8);
  assert.match(rows[0].hand, /red/i); assert.match(rows[0].hand, /arrow/i);
  assert.match(rows[1].finish, /printed|level/i);
  const pack = techPack(d), bom = pack.billOfMaterials;
  const dialRows = bom.filter((r) => r.group === 'Dial' && /Diameter [\d.]+ mm/.test(r.spec) && /^Shows /.test(r.spec));
  assert.equal(dialRows.length, 3, 'one row each in the bill of materials');
  assert.match(dialRows[0].spec, /Position: .*3/); assert.match(dialRows[0].spec, /Driven by/);
  assert.ok(bom.some((r) => r.part === 'Small dial hands' && r.qty === 3));
  assert.ok(bom.some((r) => r.part === 'Chronograph centre seconds hand'));
  assert.ok(bom.some((r) => /to confirm with the supplier/i.test(`${r.part} ${r.spec}`)), 'unsure numbers are marked');
  // a custom layout is a line of its own on the sheet and among the risks
  const c = normalize({ ...DEFAULT_DESIGN, subdials: writeSubdials([{ shows: 'day', at: 12 }, { shows: 'seconds', at: 6 }]) });
  const cp = techPack(settleSubdials(c));
  assert.ok(cp.billOfMaterials.some((r) => /Module under the dial \(custom\)/.test(r.part)));
  assert.ok(cp.risks.some((r) => /Custom/.test(r.message)));
  // a hand left off is written too
  const off = normalize({ ...DEFAULT_DESIGN, caliber: 'sellita-sw510', subdials: writeSubdials([{ shows: 'minutes30', at: 3 }, { shows: 'hours12', at: 6 }]) });
  assert.match(subdialNotes(off, derive(off)).join(' '), /Left off/);
});

test('the drawing: every small dial is in the 2D view at its place and size, with its own hand, and can be clicked', () => {
  const list = [{ shows: 'minutes30', at: 3, colour: '#f6f5f0' }, { shows: 'hours12', at: 6 }, { shows: 'seconds', at: 9, hand: '#d2232a' }];
  const d = normalize({ ...DEFAULT_DESIGN, caliber: 'sellita-sw510', subdials: writeSubdials(list) }), x = derive(d), svg = renderTop(d, { parts: true });
  assert.deepEqual(drawn(d), ['minutes30', 'hours12', 'seconds']);
  for (const p of x.subdials.list) {
    assert.ok(svg.includes(`translate(${p.x} ${p.y})`), `the dial ${p.at} is drawn at ${p.x}, ${p.y}`);
    assert.ok(new RegExp(`<g data-subdial-hand="${p.index}"`).test(svg), 'its own hand');
    assert.ok(new RegExp(`data-subdial="${p.index}"[^>]*data-part="dial"|data-part="dial"[^>]*data-subdial="${p.index}"`).test(svg), 'a click target for it, in the Dial part');
  }
  assert.ok(svg.includes('#f6f5f0') && svg.includes('#d2232a'));
  assert.doesNotMatch(svg, /NaN|undefined/);
  // on every case shape, and on a skeleton, nothing breaks
  for (const caseShape of ['round', 'cushion', 'tonneau', 'rectangular', 'square']) for (const dialFinish of ['sunburst', 'skeleton']) {
    const w = autofix({ ...d, caseShape, dialFinish }).design;
    assert.doesNotMatch(renderTop(w), /NaN|undefined/, `${caseShape} ${dialFinish}`);
    for (const p of derive(w).subdials.list) assert.ok(p.mm >= SUBDIAL_MIN && Number.isFinite(p.x) && Number.isFinite(p.y));
  }
});

test('clicking: the panel\'s changes go through the engine, pick the real movement, say what else moves, and refuse only what cannot fit', () => {
  const base = normalize({ ...DEFAULT_DESIGN, caliber: 'miyota-9015' });
  const three = subdialPatch(base, [{ shows: 'minutes30', at: 3 }, { shows: 'hours12', at: 6 }, { shows: 'seconds', at: 9 }]);
  assert.equal(three.refused, false);
  assert.equal(three.patch.caliber, 'sellita-sw510');
  assert.equal(three.patch.caseDiameter, undefined, 'the case is not resized');
  assert.match(three.moved.join(' '), /movement becomes the Sellita SW510/);
  const made = normalize({ ...base, ...three.patch });
  assert.ok(isBuildable(made));
  // one changed, one removed, all removed
  const list = ownList(made);
  const blue = subdialPatch(made, list.map((s, i) => (i === 0 ? { ...s, colour: '#1f3a6e' } : s)));
  assert.equal(readSubdials(normalize({ ...made, ...blue.patch }).subdials)[0].colour, '#1f3a6e');
  assert.equal(blue.patch.caliber, undefined);
  assert.equal(readSubdials(withSubdial(made, 2, null)).length, 2);
  const none = subdialPatch(made, []);
  const plain = normalize({ ...made, ...none.patch });
  assert.equal(derive(plain).subdials.list.length, 0);
  assert.equal(derive(plain).crown.pushers.length, 0);
  // a free layout is accepted and said to be custom work
  const free = subdialPatch(made, [...list, { shows: 'day', at: 12 }]);
  assert.equal(free.refused, false);
  assert.match(free.moved.join(' '), /watchmaker builds/);
});

test('the smart path: the model can set small dials, only clean entries pass, the engine picks the movement, and what the client said about them is never lost', () => {
  const text = instructions();
  assert.match(text, /subdialsAction/); assert.match(text, /NEVER change caseDiameter for a wish about small dials/);
  const schema = replySchema().properties.options.items.properties.design;
  assert.ok(schema.properties.subdials && schema.properties.subdialsAction);
  assert.deepEqual(schema.properties.subdials.items.properties.shows.enum, Object.keys(SHOWS));
  const current = normalize({ ...DEFAULT_DESIGN, caliber: 'miyota-9015', dialColor: '#101114', caseDiameter: 40 });
  const reply = (design, brief = 'three small dials like a stopwatch') => readReply({ message: 'Done.', applied: 'three small dials', options: [{ name: 'Your watch, revised', story: 's', design }], suggestions: [] }, current, brief);
  // a clean list from the model: on the design, on the movement that drives it, case untouched
  const good = reply({ subdialsAction: 'replace', subdials: [{ shows: 'minutes30', at: 3, colour: '#F6F5F0' }, { shows: 'hours12', at: 6 }, { shows: 'seconds', at: 9, hand: 'javascript:alert(1)', finish: 'nonsense' }, { shows: 'time-machine', at: 0, x: 0, y: 0 }] });
  const g = normalize(good.options[0].design), gl = derive(g).subdials.list;
  assert.equal(said(gl), 'minutes30@3 hours12@6 seconds@9');
  assert.equal(g.caliber, 'sellita-sw510');
  assert.equal(gl[0].colour, '#f6f5f0'); assert.equal(gl[2].hand, ''); assert.equal(gl[2].finish, 'snailed');
  assert.equal(g.caseDiameter, current.caseDiameter);
  assert.ok(isBuildable(g));
  // the model forgot the list, or resized the case instead: the client's words still win
  const forgot = reply({ caseDiameter: 36 }, 'add three small dials on the dial like a stopwatch');
  const f = normalize(forgot.options[0].design);
  assert.equal(said(derive(f).subdials.list), 'minutes30@3 hours12@6 seconds@9');
  assert.equal(f.caseDiameter, current.caseDiameter, '"small" was about the dials, not the case');
  // [] with "replace" removes them; "keep" leaves them
  const tri = normalize({ ...DEFAULT_DESIGN, caliber: 'sellita-sw510' });
  const gone = readReply({ message: 'Done.', applied: 'x', options: [{ name: 'Your watch, revised', story: 's', design: { subdialsAction: 'replace', subdials: [] } }], suggestions: [] }, tri, 'a cleaner look please');
  assert.equal(derive(normalize(gone.options[0].design)).subdials.list.length, 0);
  const kept = readReply({ message: 'Done.', applied: 'x', options: [{ name: 'Your watch, revised', story: 's', design: { dialColor: '#1f3150' } }], suggestions: [] }, tri, 'a blue dial');
  assert.equal(said(derive(normalize(kept.options[0].design)).subdials.list), 'minutes30@3 hours12@6 seconds@9');
  // the short reply form carries the list too
  const short = shortSchema();
  assert.ok(JSON.stringify(short).includes('subdials'));
});

test('old saved designs: without the new field they load, look and build exactly as before', () => {
  for (const [name, preset] of Object.entries(PRESETS)) {
    const { subdials, ...old } = { ...DEFAULT_DESIGN, ...(preset.design ?? preset) };
    const d = normalize(old);
    assert.equal(d.subdials, '', name);
    const same = (svg) => svg.replace(/\bw\d+(?=[a-z])/g, 'w'); // (each drawing numbers its own gradients)
    assert.equal(same(renderTop(d)), same(renderTop(normalize({ ...old, subdials: '' }))), name);
  }
  for (const [id, c] of Object.entries(CALIBERS)) {
    const { subdials, ...old } = { ...DEFAULT_DESIGN, caliber: id };
    const d = normalize(old), x = derive(d);
    assert.equal(d.subdials, '');
    assert.equal(x.subdials.own, false);
    assert.equal(x.subdials.custom, false, `${id} is never custom by itself`);
    assert.equal(x.subdials.list.length, c.subdials.length, `${id}: the movement's own small dials, no more, no fewer`);
    assert.equal(x.subdials.module, 0);
    assert.deepEqual(drawn(d).length, d.dialFinish === 'skeleton' ? 0 : c.subdials.length);
  }
  // a list that only repeats the movement's own layout is stored as nothing at all
  assert.equal(normalize({ ...DEFAULT_DESIGN, caliber: 'sellita-sw510', subdials: writeSubdials(ownList(normalize({ ...DEFAULT_DESIGN, caliber: 'sellita-sw510' }))) }).subdials, '');
  // rubbish in the field does no harm
  for (const junk of ['{', '[1,2]', 'null', '[{"shows":"<script>","at":99}]', 42]) assert.ok(isBuildable(autofix({ ...DEFAULT_DESIGN, subdials: junk }).design), String(junk));
});

test('what was not right yet: undo in chat, the turn note, the sheet row to confirm, one hand outline and one click target for both views', async () => {
  // undo, go back and the Hebrew for it put the watch back as it was before the last change to the small dials
  for (const word of ['undo', 'go back', 'בטל', 'תחזיר אחורה']) {
    const t = talk([START, 'add three small dials like a stopwatch', 'make them white', word]);
    assert.equal(t[3].design.subdials, t[1].design.subdials, word);
    assert.equal(t[3].design.caliber, t[1].design.caliber);
    assert.match(t[3].reply, /undone/);
    const gone = talk([START, 'add three small dials like a stopwatch', 'no subdials', word]);
    assert.equal(said(gone[3].list), 'minutes30@3 hours12@6 seconds@9', word);
    assert.equal(gone[3].design.caliber, 'sellita-sw510');
  }
  // the turn note speaks of the dials this watch really has
  const { turnNote } = await import('../public/js/consequences.js');
  const stock = normalize({ ...DEFAULT_DESIGN, caliber: 'sellita-sw510', crownPosition: '9' });
  assert.match(turnNote(stock, CALIBERS[stock.caliber]), /the stopwatch minutes dial at 3 moves to 9/);
  const own = normalize({ ...stock, subdials: writeSubdials([{ shows: 'day', at: 12 }, { shows: 'seconds', at: 6 }]) });
  const note = turnNote(own, CALIBERS[own.caliber]);
  assert.match(note, /your 2 small dials stay where you placed them \(day at 12, running seconds at 6\)/);
  assert.doesNotMatch(note, /moves to/);
  assert.doesNotMatch(turnNote(normalize({ ...stock, subdials: 'none' }), CALIBERS[stock.caliber]), /small dial/);
  // every movement with an unsure figure has its own row to confirm on the watchmaker's sheet, naming the figure
  for (const [id, c] of Object.entries(CALIBERS)) if (c.confirm.length && c.subdials.length) {
    const pack = techPack(normalize({ ...DEFAULT_DESIGN, caliber: id, caseDiameter: 42 }));
    const row = pack.billOfMaterials.find((r) => r.part === 'Figures to confirm with the supplier');
    assert.ok(row, `${id} has a row to confirm`);
    for (const what of c.confirm) assert.ok(row.spec.includes(what), `${id}: ${what}`);
    assert.ok(pack.risks.some((r) => /To confirm with the supplier/.test(r.message)), id);
  }
  // the small hand is one outline for the drawing and the 3D model
  const { handPoints } = await import('../public/js/subdialart.js');
  for (const style of ['needle', 'baton', 'leaf', 'arrow']) {
    const pts = handPoints(style, 4.6);
    assert.ok(pts.length >= 4 && pts.every(([px, py]) => Number.isFinite(px) && Number.isFinite(py)), style);
    assert.ok(Math.min(...pts.map((p) => p[1])) < -3.5, `${style} reaches the scale`);
  }
  assert.ok(Math.max(...handPoints('arrow', 4.6).map((p) => p[0])) > Math.max(...handPoints('needle', 4.6).map((p) => p[0])) * 1.8, 'an arrow is wider than a needle');
  const src3 = (await import('node:fs')).readFileSync(new URL('../public/js/render3d.js', import.meta.url), 'utf8');
  assert.match(src3, /handPoints\(sd\.handStyle, r\)/, 'the 3D model raises the same outline');
  assert.match(src3, /subdial: spot\.index/, 'a click in 3D names the small dial');
  assert.doesNotMatch(src3, /const subs = skeleton \? \[\]/, 'an openworked watch shows its small dials in 3D too');
  assert.match((await import('node:fs')).readFileSync(new URL('../public/js/ui/studio.js', import.meta.url), 'utf8'), /at\?\.subdial != null/);
});
