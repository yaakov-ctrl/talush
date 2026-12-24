import test from 'node:test';
import assert from 'node:assert/strict';
import { createDesigner, imageBlocks, replySchema } from '../server/ai.js';
import { normalize, derive, isBuildable, autofix } from '../public/js/engine.js';
import { CALIBERS } from '../public/js/catalog.js';
import { buildPrompt, readReply, sketch, undoReply, feasibility } from '../public/js/designer.js';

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
    assert.equal(sketch({ brief, current: normalize() }).options.length, 3, brief);
  }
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
  for (const brief of ['a 1000 m rectangular watch', 'a tourbillon', 'a moon phase', 'a 20 mm case', 'a 3 mm thin dress watch']) {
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
  const lost = feasibility('make it a skeleton', normalize({ caliber: 'tmi-nh34a' }));
  assert.equal(lost[0].verdict, 'possible with changes');
  assert.equal(autofix({ dialFinish: 'skeleton', caliber: 'miyota-2035', caseback: 'solid', waterResistance: 300 }).applied.length > 0, true);
});

test('each kind of request gets three distinct, buildable concepts', () => {
  for (const kind of ['dress', 'diver', 'art deco', 'field', 'pilot', 'chronograph', 'jewellery', 'minimal', 'vintage', 'avant-garde', 'skeleton']) {
    const { options, message } = sketch({ brief: `a ${kind} watch` });
    assert.equal(options.length, 3, kind);
    assert.equal(new Set(options.map((o) => o.concept)).size, 3, kind);
    assert.ok(options.every((o) => isBuildable(o.design) && !o.adjusted.length), kind);
    assert.match(message, /trade-off[\s\S]*\?$/, kind);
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
