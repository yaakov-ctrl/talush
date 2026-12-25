import test from 'node:test';
import assert from 'node:assert/strict';
import { createDesigner, imageBlocks, replySchema } from '../server/ai.js';
import { normalize, derive, isBuildable, autofix, validate } from '../public/js/engine.js';
import { CALIBERS } from '../public/js/catalog.js';
import { buildPrompt, readReply, sketch, undoReply, feasibility, applyLocks, instructions } from '../public/js/designer.js';

const answering = (reply, stop = 'end_turn') => {
  const calls = [];
  const stops = [stop].flat();
  const client = { beta: { messages: { create: async (request) => {
    calls.push(request);
    return { stop_reason: stops[Math.min(calls.length - 1, stops.length - 1)], content: [{ type: 'text', text: JSON.stringify(reply) }] };
  } } } };
  return { calls, design: createDesigner(client) };
};
const plain = { message: 'A tourbillon rotates the escapement.', options: [], suggestions: [] };
const userText = (call) => call.messages[0].content.at(-1).text;
const png = `data:image/png;base64,${Buffer.from('not really a png').toString('base64')}`;

test('a question is answered without proposals, and a missing options array is still rejected', async () => {
  const { design } = answering(plain);
  const out = await design('what is a tourbillon?', null, [], []);
  assert.deepEqual(out.options, []);
  assert.match(out.message, /tourbillon/);
  assert.throws(() => readReply({ message: 'x' }, normalize()));
  assert.throws(() => readReply({ message: ' ', options: [] }, normalize()));
});

test('the model is given engine figures for the current design, and client words only as data', async () => {
  const current = normalize({ waterResistance: 200 });
  const { design, calls } = answering(plain);
  await design('why is it "so" thick?', current, ['a diver', { who: 'house', text: 'Three directions.' }], ['Dial', 'nonsense']);
  const [call] = calls;
  const text = userText(call);
  assert.ok(text.includes(`"thicknessMm":${derive(current).thickness}`));
  assert.ok(text.includes(JSON.stringify('why is it "so" thick?')));
  assert.ok(text.includes('"from":"atelier"'));
  assert.ok(text.includes('Locked parts: Dial\n'));
  assert.equal(call.system[0].text.includes('why is it'), false);
});

test('photos travel as base64 image blocks; other attachments are left out and mentioned', async () => {
  const { design, calls } = answering(plain);
  const out = await design('like this', null, [], [], [png, 'https://example.com/a.jpg']);
  const [image, text] = calls[0].messages[0].content;
  assert.deepEqual([image.type, image.source.type, image.source.media_type], ['image', 'base64', 'image/png']);
  assert.match(text.text, /Reference photos attached: 1/);
  assert.match(out.message, /could not be read/);
  assert.equal(imageBlocks([png, png, png]).length, 2);
  assert.equal(imageBlocks(['data:image/svg+xml;base64,AAAA', `data:image/png;base64,${'A'.repeat(3_000_000)}`, 7]).length, 0);
});

test('"keep" values leave the design alone and the engine still corrects real changes', async () => {
  const current = normalize({ dialColor: '#0f4d3a', caseDiameter: 41, engraving: 'For M' });
  const keep = Object.fromEntries(Object.entries(replySchema().properties.options.items.properties.design.properties)
    .map(([k, s]) => [k, s.enum ? (s.enum.includes('keep') ? 'keep' : 0) : k === 'caseDiameter' ? 0 : k === 'engraving' ? 'keep' : '']));
  const option = (patch) => ({ name: 'n', story: 's', design: { ...keep, ...patch } });
  const { design } = answering({ message: 'm', options: [option({}), option({ engraving: '', dateWindow: 'no' }), option({ waterResistance: 200, crown: 'push-pull' })], suggestions: [] });
  const { options } = await design('subtle variations', current, [], []);
  assert.deepEqual(options[0].design, current);
  assert.deepEqual([options[1].design.engraving, options[1].design.dateWindow, options[1].design.dialColor], ['', false, '#0f4d3a']);
  assert.equal(options[2].design.crown, 'screw-down');
  assert.ok(options.every((o) => isBuildable(o.design)));
});

test('the schema has no optional properties or unions', () => {
  const walk = (s) => {
    assert.equal(Array.isArray(s.type) || Boolean(s.anyOf), false);
    if (s.type === 'object') { assert.deepEqual(s.required, Object.keys(s.properties)); Object.values(s.properties).forEach(walk); }
    if (s.items) walk(s.items);
  };
  walk(replySchema());
});

test('a refusal becomes a polite answer, a schema failure is retried once, truncation is an error', async () => {
  assert.deepEqual((await answering(plain, 'refusal').design('x', null)).options, []);
  const retried = answering(plain, ['schema_enforcement_failed', 'end_turn']);
  await retried.design('x', null);
  assert.equal(retried.calls.length, 2);
  await assert.rejects(answering(plain, 'max_tokens').design('x', null), /max_tokens/);
});

test('a bare undo is answered without calling the model; a specific one goes to it', async () => {
  const { design, calls } = answering(plain);
  assert.match((await design('Undo that, please', normalize(), [], [])).message, /Your versions/);
  assert.equal(calls.length, 0);
  assert.equal(undoReply('go back to the blue dial', normalize()), null);
});

test('another house’s name is not engraved', () => {
  const [o] = readReply({ message: 'm', options: [{ design: { engraving: 'ROLEX' } }] }, normalize()).options;
  assert.equal(o.design.engraving, '');
  assert.ok(o.adjusted.length);
});

test('the browser prompt carries the photo count', () => {
  assert.match(buildPrompt({ brief: 'x', current: null, imageCount: 2 }), /Reference photos attached: 2/);
});

test('offline: questions get answers from the engine, not new drawings', () => {
  const current = normalize({ waterResistance: 200 });
  const thick = sketch({ brief: 'Why is it so thick?', current });
  assert.deepEqual(thick.options, []);
  assert.ok(thick.message.includes(`${derive(current).thickness} mm`));
  for (const brief of ['what is a tourbillon?', 'compare steel and titanium', 'how much does it cost?', 'can I swim with it?', 'what is the meaning of life?']) {
    const out = sketch({ brief, current });
    assert.deepEqual(out.options, [], brief);
    assert.ok(out.message.length > 20, brief);
  }
  assert.match(sketch({ brief: 'what is the meaning of life?' }).message, /cannot answer/);
});

test('offline: requests phrased as questions still draw', () => {
  for (const brief of ['can you make it thinner?', 'how about a green dial?', 'could it be in bronze?', 'Three subtle variations of this watch, keeping its character.']) {
    const out = sketch({ brief, current: normalize() });
    assert.ok(out.options.length >= 1, brief);
    // ideas on a watch that exists are drawn at the side: the watch on screen stays as it is
    assert.equal(Boolean(out.inPlace), true, brief);
    if (/variations/.test(brief)) { assert.deepEqual(differing(normalize(), out.options[0].design), [], brief); assert.equal(out.options.length, 4, brief); }
  }
  assert.equal(sketch({ brief: 'Three subtle variations of this watch, keeping its character.', current: normalize() }).options.length, 4); // the watch itself, unchanged, and three ideas at the side
});

test('offline: says it cannot see photos, refuses copies, asks when it cannot read a change', () => {
  assert.match(sketch({ brief: 'something like this', imageCount: 1 }).message, /cannot see photos/);
  const blue = sketch({ brief: 'a blue dial like in my photo' });
  assert.match(blue.message, /cannot see photos/);
  assert.equal(blue.options.length, 3);
  assert.match(sketch({ brief: 'make me a Rolex Submariner' }).message, /will not copy/);
  const unclear = sketch({ brief: 'make it better', current: normalize() });
  assert.deepEqual(unclear.options, []);
  assert.match(unclear.message, /\?$/);
  const gems = normalize({ bezel: 'gemset', gem: 'ruby', waterResistance: 50 });
  assert.equal(sketch({ brief: 'remove the rubies', current: gems }).options[0].design.gem, 'none');
});

const verdicts = (brief, current) => feasibility(brief, current).map((f) => [f.asked, f.verdict]);

test('feasibility tells what physics forbids from what takes custom work', () => {
  assert.deepEqual(verdicts('a 3 mm thick automatic diver'), [['3 mm thick', 'not possible']]);
  for (const brief of ['a 1000 m rectangular watch', 'a tourbillon', 'a perpetual calendar', 'a 20 mm case', 'a 3 mm thin dress watch']) {
    const found = feasibility(brief);
    assert.ok(found.length, brief);
    for (const f of found) {
      assert.equal(f.verdict, 'custom work', brief);
      assert.ok(f.asked && f.why && f.instead, brief);
    }
  }
  assert.deepEqual(verdicts('a completely waterproof watch'), [['Waterproof at any depth', 'not possible']]);
  assert.deepEqual(verdicts('a push-pull crown diver at 200 m'), [['Push-pull crown', 'possible with changes']]);
  for (const brief of ['what is a tourbillon?', 'no tourbillon please', 'a 40 mm watch on a 20 mm strap', 'a blue dial diver']) assert.deepEqual(feasibility(brief), [], brief);
});

test('feasibility quotes the engine, and the offline reader draws what it offers instead', () => {
  const [f] = feasibility('a 3 mm thick automatic diver');
  const out = sketch({ brief: 'a 3 mm thick automatic diver' });
  assert.deepEqual(out.feasibility[0], f);
  for (const o of out.options) {
    assert.ok(f.instead.includes(`${derive(o.design).thickness} mm thick`));
    assert.equal(o.design.purpose, 'dive');
  }
  assert.equal(sketch({ brief: 'a blue dial' }).feasibility, undefined);
});

test('skeleton is a real openworked watch on a suitable movement, without a date', () => {
  for (const brief of ['a skeleton watch', 'a skeleton watch with a crown at 12', 'an openworked diver']) {
    for (const { design, why, concept } of sketch({ brief }).options) {
      assert.ok(isBuildable(design), brief);
      assert.deepEqual([design.dialFinish, design.dateWindow, design.caseback], ['skeleton', false, 'display']);
      assert.ok(CALIBERS[design.caliber].skeletonisable);
      assert.ok(why.length >= 2 && concept);
    }
  }
  // A client's own mechanical movement is kept, GMT hand and all: any of them can be openworked by a skilled hand.
  assert.deepEqual(feasibility('make it a skeleton', normalize({ caliber: 'tmi-nh34a' })), []);
  assert.equal(sketch({ brief: 'make it a skeleton', current: normalize({ caliber: 'tmi-nh34a' }) }).options[0].design.caliber, 'tmi-nh34a');
  assert.equal(autofix({ dialFinish: 'skeleton', caliber: 'miyota-2035', caseback: 'solid', waterResistance: 300 }).applied.length > 0, true);
});

test('each kind of request gets three distinct, buildable concepts', () => {
  for (const kind of ['dress', 'diver', 'art deco', 'field', 'pilot', 'chronograph', 'jewellery', 'minimal', 'vintage', 'avant-garde', 'skeleton']) {
    const { options, message, detail } = sketch({ brief: `a ${kind} watch` });
    assert.equal(options.length, 3, kind);
    assert.equal(new Set(options.map((o) => o.concept)).size, 3, kind);
    assert.ok(options.every((o) => isBuildable(o.design) && !o.adjusted.length), kind);
    // the reply itself is three short sentences; the watchmaker's fuller reading is kept in `detail`
    assert.ok(message.length < 330 && !/\n/.test(message), kind);
    assert.match(detail, /trade-off/, kind);
  }
});

test('a model reply keeps its reasons, unless the engine had to change the design', () => {
  const why = ['one reason', 'another reason'];
  const [kept, changed] = readReply({ message: 'm', options: [{ concept: 'c', why, design: {} }, { why, design: { waterResistance: 200, crown: 'push-pull' } }] }, normalize(), '').options;
  assert.deepEqual([kept.why, kept.concept], [why, 'c']);
  assert.notDeepEqual(changed.why, why);
  buildPrompt({ brief: 'a tourbillon', current: null });
  assert.equal(readReply({ message: 'No.', options: [] }, normalize()).feasibility[0].verdict, 'custom work');
});

// ---------- the client's notes, section B ----------
const theirs = normalize({ caseMaterial: 'gold-rose', caliber: 'tmi-nh38a', dateWindow: false, dialFinish: 'enamel', dialColor: '#efe8d6', handStyle: 'sword', handColor: 'blued', strap: 'alligator', waterResistance: 50, crown: 'push-pull' });
const differing = (a, b) => Object.keys(a).filter((k) => a[k] !== b[k]);

test('B6/B8/B9 the transcript: "make it a complete skeleton" changes the watch on screen, with no question', () => {
  for (const brief of ['Make it complete skeleton case', 'make it a complete skeleton', 'Skeletonise the movement and dial', 'Movement skeleton.']) {
    const out = sketch({ brief, current: theirs });
    const [first] = out.options;
    assert.equal(out.inPlace, true, brief);
    assert.equal(first.design.dialFinish, 'skeleton', brief);
    // exactly that change: same metal, same movement, same hands, same strap
    assert.deepEqual(differing(theirs, first.design), ['dialFinish'], brief);
    assert.ok(isBuildable(first.design) && !first.adjusted.length, brief);
    assert.match(out.applied, /Dial changed from Grand feu enamel to Skeleton/, brief);
    assert.equal(/\?/.test(out.message.split('\n\n')[0]), false, brief);
    assert.doesNotMatch(out.message, /cannot show|catalog(ue)? cannot|not offered|unavailable|locked/i, brief);
    // the other ideas are the same watch, still a skeleton, and optional
    for (const o of out.options.slice(1)) assert.deepEqual([o.design.dialFinish, o.design.caseMaterial, o.design.caliber, o.design.handStyle], ['skeleton', 'gold-rose', 'tmi-nh38a', 'sword'], brief);
  }
  // the other reading is mentioned in one sentence, not asked about
  assert.match(sketch({ brief: 'Make it complete skeleton case', current: theirs }).message, /If you also meant the case metal itself/);
});

test('B6 every kind of change is applied to the current design and nothing else moves', () => {
  const cases = [
    ['put the aleph bet in hebrew', { markers: 'hebrew' }], ['hebrew numerals please', { markers: 'hebrew' }], ['roman numerals', { markers: 'roman' }],
    ['make the dial green', { dialColor: '#20452f' }], ['a platinum case', { caseMaterial: 'platinum' }], ['put it on a suede strap', { strap: 'suede' }],
    ['gold breguet hands', { handStyle: 'breguet', handColor: 'gold' }], ['a green dial and a black strap', { dialColor: '#20452f', strapColor: '#0d0e10' }], ['make the strap burgundy', { strapColor: '#5c1621' }], ['blued steel hands on a navy dial', { handColor: 'blued', dialColor: '#1c3a63' }], ['an onion crown', { crownStyle: 'onion' }], ['wire lugs', { lugStyle: 'wire' }],
    ['hand-engraved scrollwork on the case', { engravingMotif: 'scroll', engravingOn: 'case-bezel' }], ['a fluted bezel', { bezel: 'fluted' }], ['a meteorite dial', { dialFinish: 'meteorite' }],
  ];
  for (const [brief, want] of cases) {
    const out = sketch({ brief, current: theirs });
    const d = out.options[0].design;
    assert.equal(out.inPlace, true, brief);
    for (const [k, v] of Object.entries(want)) assert.equal(d[k], v, `${brief}: ${k}`);
    assert.deepEqual(differing(theirs, d).filter((k) => !(k in want) && !out.options[0].changes.some((c) => c.field === k && !c.asked)), [], brief);
    assert.ok(out.options.length <= 3 && out.applied && isBuildable(d), brief);
    for (const o of out.options.slice(1)) for (const [k, v] of Object.entries(want)) assert.equal(o.design[k], v, `${brief}: side idea keeps ${k}`);
    for (const c of out.options[0].changes) assert.ok(c.label && c.from !== c.to && (c.asked || c.why), brief);
  }
});

test('B7 what had to move for a physical reason is said in the message, with the reason', () => {
  const dated = normalize({ caliber: 'sellita-sw200-1', dateWindow: true });
  const out = sketch({ brief: 'make it a skeleton', current: dated });
  const date = out.options[0].changes.find((c) => c.field === 'dateWindow');
  assert.equal(date.asked, false);
  assert.match(out.detail, /What had to move with it, and why\. Date window: shown → none\./);
  assert.match(out.message, /To make it work: Date window: shown → none\./);
  assert.ok(out.message.includes(date.why));
  // a quartz module is the one movement that cannot be openworked: said, with the reason
  const quartz = sketch({ brief: 'make it a skeleton', current: normalize({ caliber: 'miyota-2035', dateWindow: false }) });
  assert.match(quartz.detail ?? quartz.message, /quartz module[\s\S]*no gear train/);
  assert.equal(quartz.options[0].design.dialFinish, 'skeleton');
});

test('B7 only physics refuses: nothing is "not offered", and a wish with no ready value becomes custom work', () => {
  const briefs = ['a tourbillon', 'a smartwatch with gps', 'a 1000 m rectangular watch', 'a 20 mm case', 'a 60 mm case', 'a wooden case', 'a moon phase skeleton with a date',
    'a hand-wound automatic chronograph gmt', 'a fluted bezel on a square case', 'diamonds on a ceramic case', 'a 2 mm thin dress watch', 'a skeleton chronograph at 300 m'];
  for (const brief of briefs) for (const current of [null, theirs]) {
    const out = sketch({ brief, current });
    for (const f of out.feasibility ?? []) {
      assert.ok(['custom work', 'possible with changes', 'not possible'].includes(f.verdict), `${brief}: ${f.verdict}`);
      assert.doesNotMatch(`${f.why} ${f.instead}`, /not offered|does not offer|not among|unavailable/i, brief);
    }
    assert.ok(out.options.length >= 1 && out.options.every((o) => isBuildable(o.design)), brief);
    // the one honest sentence about a note the drawing does not show is allowed; a refusal never is
    assert.doesNotMatch(out.message.replace('I can note this for the watchmaker, but the drawing cannot show it yet', ''), /not offered|unavailable|cannot show/i, brief);
    if ((out.feasibility ?? []).some((f) => f.verdict === 'custom work')) assert.ok(out.options[0].design.customWork, brief);
  }
  assert.deepEqual(feasibility('a smartwatch with gps').map((f) => f.verdict), ['custom work']);
  // a wish the simple reader cannot translate is kept word for word instead of being turned away
  const odd = sketch({ brief: 'Put my daughter’s drawing of a bird on the dial', current: theirs });
  // their own picture cannot be seen here: a figure holds its place ON THE DRAWING, the reply says so and offers the upload, and the words go to the watchmaker
  // drawings: nothing is placed from the sentence; the library's birds are offered on their watch and the upload is asked for
  assert.equal(odd.ask.kind, 'drawing');
  assert.notEqual(odd.inPlace, true);
  assert.ok(odd.options.length >= 2 && odd.options.every((o) => JSON.parse(o.design.details).some((m) => m.kind === 'figure')));
  assert.equal(JSON.parse(odd.options[0].design.details).at(-1).figure, 'bird');
  assert.match(odd.message, /cannot see your own picture.*upload/i);
});

test('B7 what a skilled maker can do is no longer undone by the engine; it is drawn and flagged for a specialist', () => {
  const kept = [
    [{ caseMaterial: 'ceramic', caseFinish: 'polished', engravingMotif: 'scroll', engravingOn: 'case' }, 'engravingMotif', 'engrave-material'],
    [{ caseMaterial: 'gold-rose', coating: 'dlc-black' }, 'coating', 'coating'], [{ caseMaterial: 'ceramic', caseFinish: 'brushed' }, 'caseFinish', 'finish-material'],
    [{ caseMaterial: 'ceramic', caseFinish: 'polished', bezel: 'fluted' }, 'bezel', 'fluted-material'], [{ caseMaterial: 'ceramic', caseFinish: 'polished', strap: 'bracelet' }, 'strap', 'bracelet-material'],
    [{ waterResistance: 200, crownStyle: 'onion' }, 'crownStyle', 'crown-style-depth'], [{ lugStyle: 'wire', strap: 'bracelet' }, 'lugStyle', 'lug-bracelet'],
    [{ waterResistance: 300, caseback: 'display', dateWindow: false }, 'caseback', 'display-300'], [{ waterResistance: 200, crystalShape: 'box' }, 'crystalShape', 'box-depth'],
    [{ caliber: 'seagull-st1901', dateWindow: false, waterResistance: 200 }, 'waterResistance', 'chrono-depth'],
    [{ caliber: 'tmi-nh38a', dateWindow: false, dialFinish: 'skeleton' }, 'caliber', 'skeleton-specialist'], [{ caliber: 'sellita-sw200-1', dateWindow: false, dialFinish: 'skeleton', waterResistance: 300 }, 'waterResistance', 'skeleton-depth'],
  ];
  for (const [patch, key, id] of kept) {
    const wish = normalize(patch), { design } = autofix(wish);
    assert.equal(design[key], wish[key], id);
    const issue = validate(design).find((i) => i.id === id);
    assert.equal(issue?.level, 'warn', id);
    assert.doesNotMatch(issue.message, /not offered|in this atelier|limited to .* here/i, id);
  }
  // what stays an error is geometry, and says why
  for (const i of validate(normalize({ caliber: 'miyota-2035', dialFinish: 'skeleton', dateWindow: false })).filter((e) => e.level === 'error')) assert.match(i.message, /quartz module/);
});

test('B6/B9 a model reply is read as a change in place; a named catalogue value is drawn even if the model left it out', async () => {
  const lazy = { message: 'Skeletonising is skilled hand work.', applied: 'Noted skeleton work for the watchmaker', options: [{ name: 'n', story: 's', concept: 'c', why: ['a', 'b'], design: { customWork: 'skeletonised movement and dial' } }], suggestions: [] };
  const { design, calls } = answering(lazy);
  const out = await design('Skeletonise the movement and dial', theirs, [], ['Hands']);
  assert.equal(out.inPlace, true);
  assert.equal(out.options[0].design.dialFinish, 'skeleton');
  assert.deepEqual([out.options[0].design.handStyle, out.options[0].design.caseMaterial, out.options[0].design.caliber], ['sword', 'gold-rose', 'tmi-nh38a']);
  assert.ok(out.options[0].changes.some((c) => c.field === 'dialFinish' && c.to === 'Skeleton (openworked)'));
  assert.equal(out.kept, undefined); // the locked hands were never touched, so the lock is not mentioned
  assert.doesNotMatch(out.message, /locked/i);
  assert.ok(calls[0].output_config.format.schema.properties.applied);
  // hebrew numerals the same way; a question is not turned into a change
  assert.equal(readReply({ message: 'm', options: [{ design: {} }] }, theirs, '', { words: 'Hebrew aleph-bet numerals', iterating: true }).options[0].design.markers, 'hebrew');
  assert.equal(readReply({ message: 'm', options: [{ design: {} }] }, theirs, '', { words: 'no hebrew numerals', iterating: true }).options[0].design.markers, theirs.markers);
  const ideas = readReply({ message: 'm', applied: '', options: [{ design: { dialColor: '#101a33' } }] }, theirs, '', { words: 'surprise me', iterating: true });
  assert.equal(ideas.inPlace, undefined);
  assert.equal(readReply({ message: 'm', options: [{ design: {} }] }, normalize(), '', { words: 'a skeleton', iterating: false }).inPlace, undefined);
});

test('B7 when the engine corrects a model reply, the message itself says what moved and why', () => {
  const out = readReply({ message: 'Here is your skeleton.', applied: 'Skeleton', options: [{ design: { dialFinish: 'skeleton', dateWindow: true } }] }, normalize({ caliber: 'sellita-sw200-1' }), '', { words: 'skeleton with the date', iterating: true });
  assert.equal(out.options[0].design.dateWindow, false);
  assert.match(out.message, /What had to move with it, and why\.[\s\S]*no surface for a date window/);
});

test('B the standing brief tells the model each rule', () => {
  const brief = instructions();
  for (const re of [/options"\[0\] MUST be the current design with exactly that change applied and nothing else altered/, /"applied" says in plain words/, /FIRST look for a real catalog value/, /dialFinish "skeleton"/, /markers "hebrew"/,
    /NEVER say the picture cannot show it/, /"customWork" is only for what truly has no catalog value/, /Ask BEFORE drawing only when two readings would give very different watches AND nothing/, /mention the other reading in one sentence/,
    /Refuse only what cannot physically be built/, /Mention a lock only when the request touches a locked part/, /releasing the lock/, /diver, dress, deco, field, pilot, chronograph, jewellery, minimal, vintage, avant-garde, skeleton/, /three different ideas/]) assert.match(brief, re);
  assert.doesNotMatch(brief, /The picture cannot show custom work|Choose a direction"?\.? page|could mean two quite different things: ask/);
  assert.match(buildPrompt({ brief: 'x', current: theirs }), /"applied": /);
});

test('B10/B11 a first brief in every style: three different ideas, in a watchmaker’s voice', () => {
  const openings = new Set();
  for (const kind of ['diver', 'dress', 'art deco', 'field', 'pilot', 'chronograph', 'jewellery', 'minimal', 'vintage', 'avant-garde', 'skeleton']) {
    const { options, detail: message, inPlace } = sketch({ brief: `a ${kind} watch` });
    assert.equal(inPlace, undefined, kind);
    assert.equal(options.length, 3, kind);
    // three ideas differ in at least three of: shape, size, movement, dial construction, metal, strap
    for (const [a, b] of [[0, 1], [0, 2], [1, 2]]) {
      const n = Object.keys(options[a].design).filter((k) => JSON.stringify(options[a].design[k]) !== JSON.stringify(options[b].design[k])).length; // ideas differ in concept: any part of the watch may carry it
      assert.ok(n >= 3, `${kind}: directions ${a + 1} and ${b + 1} differ in only ${n}`);
    }
    openings.add(message.split('.')[0]);
    assert.ok(message.length > 500, kind);
  }
  assert.equal(openings.size, 11);
});

test('B locks: a lock the request touches is kept and said, with how to release it; one it does not touch is silent', () => {
  const touched = applyLocks(sketch({ brief: 'gold breguet hands and a green dial', current: theirs }), theirs, ['Hands']);
  assert.deepEqual([touched.options[0].design.handStyle, touched.options[0].design.handColor, touched.options[0].design.dialColor], ['sword', 'blued', '#20452f']);
  assert.equal(touched.kept[0].part, 'Hands');
  assert.match(touched.message, /^The hands are locked, so I kept them exactly as they are[\s\S]*Release the lock on Hands and ask again/);
  assert.doesNotMatch(touched.applied, /Hands/);
  const silent = applyLocks(sketch({ brief: 'make it a skeleton', current: theirs }), theirs, ['Hands', 'Strap', 'Metal']);
  assert.equal(silent.kept, undefined);
  assert.doesNotMatch(silent.message, /lock/i);
  assert.equal(silent.options[0].design.dialFinish, 'skeleton');
  // a request that cannot be built around the lock leaves the watch alone and says so
  const quartz = normalize({ caliber: 'miyota-2035', dateWindow: false, caseback: 'solid' });
  const blocked = applyLocks(sketch({ brief: 'make it a skeleton', current: quartz }), quartz, ['Movement']);
  assert.deepEqual(blocked.options[0].design, quartz);
  assert.match(blocked.message, /^The movement is locked, and this change cannot be built without changing it[\s\S]*Release the lock on Movement/);
});
