// The ideas the site proposes: three different concepts per round, one of them a surprise with its
// reason, none of them a repeat, every one buildable and said in plain words. And what the model's
// own ideas are held to before they are shown.
import test from 'node:test';
import assert from 'node:assert/strict';
import { normalize, autofix, isBuildable } from '../public/js/engine.js';
import { DEFAULT_DESIGN, PRESETS } from '../public/js/catalog.js';
import { ideaRound, judgeRound, wowOf, apart, DIRECTIONS, directionsText, directionFor, paletteFor, traitsOf, WOW_MIN } from '../public/js/ideas.js';
import { sketch, localIdeas, readReply, requestText, ideaContext, instructions } from '../public/js/designer.js';
import { replySchema, shortSchema, expandDesign, createDesigner } from '../server/ai.js';

const BRIEFS = [
  ['a blue diver for sailing weekends', PRESETS.dive.patch],
  ['a slim dress watch for my wedding in June', PRESETS.dress?.patch ?? { purpose: 'dress', strap: 'alligator' }],
  ['a pilot watch, my father flew gliders', PRESETS.pilot?.patch ?? { dialColor: '#101114', strap: 'calf' }],
  ['something for hiking in the Alps, tough and light', PRESETS.field?.patch ?? { strap: 'nato' }],
  ['a rose gold skeleton I can watch working', { dialFinish: 'skeleton', caseMaterial: 'gold-rose' }],
  ['a watch for my daughter who paints, lots of colour', { caseDiameter: 34, dialColor: '#b3122a' }],
];
const BAD = /undefined|NaN|\[object|null\b/;
const sign = (d) => JSON.stringify(normalize(d));
const texts = (o) => [o.name, o.story, o.special, o.cost, ...(o.surprise ? [o.reason] : [])];

test('twelve rounds on six briefs: three concepts a round, no repeat, all buildable, nothing blank', () => {
  let ideas = 0, surprises = 0, combined = 0, bland = 0;
  const everywhere = new Map(); // name -> the briefs it was shown for
  const lenses = new Set();
  for (const [words, patch] of BRIEFS) {
    const base = autofix(normalize({ ...DEFAULT_DESIGN, ...patch })).design;
    const names = new Set(), designs = new Set([sign(base)]), shown = [];
    let start = null;
    for (let round = 0; round < 12; round++) {
      const mode = ['open', 'bolder', 'similar', 'surprise'][round % 4];
      const dealt = ideaRound(base, { words, mode, shown, round, start });
      start = dealt.start;
      lenses.add(dealt.direction.name);
      assert.equal(dealt.ideas.length, 3, `${words}, round ${round + 1}: three ideas`);
      // a round below the bar is marked as such (the page still shows it); it may only happen late, when a narrow watch has used up its boldest ideas
      if (dealt.bland) { bland += 1; assert.ok(round >= 8, `${words}: round ${round + 1} is bland`); }
      assert.ok(dealt.hero >= 0 && dealt.ideas[dealt.hero].wow === Math.max(...dealt.ideas.map((o) => o.wow)), 'the photo goes to the boldest');
      assert.ok(dealt.ideas.filter((o) => o.surprise).length >= 1, `${words}, round ${round + 1}: at least one surprise`);
      assert.ok(dealt.ideas.some((o) => o.elements.length >= 2), `${words}, round ${round + 1}: one idea combines two or more elements`);
      for (const o of dealt.ideas) {
        ideas += 1; surprises += o.surprise ? 1 : 0; combined += o.elements.length >= 2 ? 1 : 0;
        for (const t of texts(o)) { assert.ok(typeof t === 'string' && t.trim().length > 3, `${o.name}: a text is empty`); assert.doesNotMatch(t, BAD, o.name); }
        assert.ok(o.story.length <= 220 && o.special.length <= 200, `${o.name}: short`);
        if (o.surprise) assert.match(o.reason, /^You did not ask for this, but /);
        assert.ok(isBuildable(o.design), `${o.name} on “${words}” is buildable`);
        assert.ok(!names.has(o.name), `${o.name} came twice for “${words}” (round ${round + 1})`);
        assert.ok(!designs.has(sign(o.design)), `${o.name} repeats a design for “${words}”`);
        if (!dealt.bland) assert.ok(o.wow >= WOW_MIN[mode], `${o.name} (${o.wow}) is below what a ${mode} round asks`);
        names.add(o.name); designs.add(sign(o.design)); shown.push(o.id);
        everywhere.set(o.name, (everywhere.get(o.name) ?? new Set()).add(words));
      }
      // three concepts, not three prices and not three colours of one watch
      const [a, b, c] = dealt.ideas;
      for (const [x, y] of [[a, b], [a, c], [b, c]]) assert.ok(apart(base, x.design, y.design) >= 0.5, `${x.name} and ${y.name} are too alike`);
      assert.ok(new Set(dealt.ideas.map((o) => o.design.caseMaterial + o.design.caliber)).size >= 1);
    }
    assert.equal(names.size, 36, `${words}: thirty-six different ideas in twelve rounds`);
  }
  assert.equal(ideas, 216);
  assert.ok(bland <= 3, `${bland} of 72 rounds fell below the bar`);
  assert.ok(surprises >= 72);
  // the briefs do not all get the same ideas: no idea is shown for every brief, and most are particular to a few
  const shared = [...everywhere.values()].filter((s) => s.size === BRIEFS.length).length;
  assert.ok(everywhere.size >= 90, `only ${everywhere.size} different ideas over six briefs`);
  assert.ok(shared <= everywhere.size * 0.25, `${shared} of ${everywhere.size} ideas were shown for every brief`);
  assert.ok(lenses.size >= 18, `only ${lenses.size} directions were used`);
  console.log(`ideas: ${ideas} shown, ${everywhere.size} different, ${surprises} surprises, ${combined} combine two or more elements, ${shared} shown for all six briefs, ${lenses.size} of ${DIRECTIONS.length} directions used, ${bland} of 72 rounds below the bar`);
});

test('the first round differs by brief, and the surprise gives a reason from the client’s own words', () => {
  const first = BRIEFS.map(([words, patch]) => ideaRound(autofix(normalize({ ...DEFAULT_DESIGN, ...patch })).design, { words }).ideas.map((o) => o.name).join(' | '));
  assert.equal(new Set(first).size, BRIEFS.length, 'six briefs, six different first rounds');
  const sailing = ideaRound(normalize(PRESETS.dive.patch), { words: 'a blue diver for sailing weekends', mode: 'surprise' }).ideas;
  assert.ok(sailing.every((o) => o.surprise), 'asked to be surprised, all three are surprises');
  assert.ok(new Set(sailing.map((o) => o.reason)).size >= 2, 'from different reasons');
  assert.ok(sailing.some((o) => /sea|sail|water/.test(o.reason)), sailing.map((o) => o.reason).join(' / '));
  assert.deepEqual(traitsOf(normalize(), 'my father flew gliders').slice(0, 2).map((t) => t.say), ['you said “flew”', 'you said “father”'], 'their own words are given back');
});

test('there are more than twenty directions, each with its moves, and the round turns through them', () => {
  assert.ok(DIRECTIONS.length >= 20);
  assert.equal(new Set(DIRECTIONS.map((d) => d.name)).size, DIRECTIONS.length);
  for (const d of DIRECTIONS) { assert.ok(d.moves.length > 40, d.name); assert.ok(d.concepts.length >= 2, `${d.name} has concepts`); }
  for (const d of DIRECTIONS) assert.ok(directionsText().includes(d.name));
  assert.equal(new Set(Array.from({ length: 12 }, (_, i) => directionFor(i, 5).name)).size, 12, 'twelve rounds, twelve directions');
  // "Colour blocking in a undefined harmony" came from a seed that went negative
  for (const seed of [0, 7, 2 ** 31, 2 ** 32 - 1, -5, 123456789012]) for (const bold of [0, 1, 2]) {
    const p = paletteFor(normalize(), { seed, bold });
    assert.doesNotMatch(JSON.stringify(p), BAD, `seed ${seed}`);
  }
});

test('offline, the three buttons each give a round of their own kind, and the state remembers what was shown', () => {
  const base = normalize(PRESETS.dive.patch);
  let state = {};
  const seen = new Set();
  for (const mode of ['similar', 'bolder', 'surprise', 'bolder', 'surprise', 'similar']) {
    const r = localIdeas(base, mode, { state, words: 'I sail at weekends' });
    state = { ...state, ...r.state };
    assert.equal(r.options.length, 3, mode);
    assert.ok(Number.isInteger(r.hero) && r.options[r.hero], mode);
    assert.doesNotMatch(r.message, BAD);
    for (const o of r.options) {
      assert.ok(!seen.has(o.name), `${o.name} came twice`); seen.add(o.name);
      assert.ok(isBuildable(o.design) && o.special && o.cost && o.story, o.name);
      assert.notDeepEqual(o.design, base);
    }
    if (mode === 'surprise') assert.ok(r.options.every((o) => o.surprise && o.reason));
  }
  assert.equal(state.ideas.round, 6);
  assert.ok(JSON.stringify(state).length < 2500, 'small enough to travel with every request');
  // a first brief: three ideas, never three price levels, the boldest named for the photograph
  for (const [words] of BRIEFS) {
    const r = sketch({ brief: words });
    assert.equal(r.options.length, 3, words);
    assert.ok(r.options.every((o) => !o.tier), `${words}: no price levels`);
    assert.equal(new Set(r.options.map((o) => o.name)).size, 3);
    assert.doesNotMatch([r.message, ...r.options.flatMap((o) => [o.name, o.story, o.special ?? '', o.cost ?? ''])].join(' '), BAD, words);
  }
});

// ---------- the model's ideas ----------
const idea = (name, patch, more = {}) => ({ name, story: `${name} in one sentence.`, special: `${name} is unlike the rest.`, cost: 'It asks one thing of you.', surprise: false, concept: 'c', why: ['w'], level: 0, design: patch, ...more });
const said = (names) => `Ideas drawn: ${names.map((n, i) => `${i + 1}. ${n}`).join(', ')}. The watch on screen is now 1; the others wait at the side.`;

test('the model is told how to make ideas: concepts not prices, the surprise, the direction, what was shown', () => {
  const text = instructions();
  for (const phrase of ['three concepts, never three prices', 'A recolour is never a surprise', 'combines two or more elements', 'Never repeat', 'ONLY when the client asks for levels', '"special"', '"cost"', 'Night sky', 'Kintsugi']) assert.ok(text.includes(phrase), phrase);
  assert.equal(instructions(), text, 'the instructions are the same text every time, so the service can keep them ready');
  const history = [{ who: 'me', text: 'a blue diver for sailing weekends' }, { who: 'house', text: `${said(['Your Words', 'Issued, Not Sold', 'Tide Table'])}\nHere are three.` }, { who: 'me', text: 'bolder ideas' }, { who: 'house', text: `Ways drawn in Ideas: 1. Ship’s Bronze, 2. Lantern, 3. Kintsugi. The watch on screen is unchanged until one is chosen.` }];
  const known = ideaContext({ brief: 'Surprise me: three ideas for this watch that I did not ask for.', current: normalize(), history });
  assert.deepEqual(known.names, ['Your Words', 'Issued, Not Sold', 'Tide Table', 'Ship’s Bronze', 'Lantern', 'Kintsugi']);
  assert.deepEqual([known.round, known.mode, known.asks], [2, 'surprise', true]);
  assert.equal(known.used.length, 2);
  assert.ok(!known.used.includes(known.direction.name), 'the next round has a direction of its own');
  const line = requestText({ brief: 'Surprise me', current: normalize(), history }).split('\n').find((l) => l.startsWith('Idea round'));
  const round = JSON.parse(line.slice(line.indexOf('{')));
  assert.deepEqual(round.namesAlreadyShown, known.names);
  assert.equal(round.direction, known.direction.name);
  assert.equal(round.allThreeAreSurprises, true);
  assert.ok(round.whoTheClientSeemsToBe.some((t) => /sea|sail|diver/.test(t)));
  assert.equal(ideaContext({ brief: 'show it in three dial colours', current: normalize() }).asks, false);
});

test('a reply of ideas is judged: a recolour and a repeat give way, the boldest is named, the texts are kept', () => {
  const base = normalize(PRESETS.dive.patch);
  const turn = { words: 'bolder ideas', iterating: true, history: [{ who: 'me', text: 'a diver for sailing' }, { who: 'house', text: said(['Tide Table', 'Lantern', 'Old Idea']) }] };
  const strong = idea('Ember Reef', { caseMaterial: 'bronze', dialFinish: 'gradient', dialColor: '#7a2e12', strap: 'canvas', handTint: '#f2d16b', bezelTint: '#3a1a10' });
  const reply = { message: 'Three ideas.', applied: '', suggestions: [], options: [strong, idea('Classic Blue', { dialColor: '#1f3a5f' }), idea('Old Idea', { caseMaterial: 'titanium-g5', dialFinish: 'meteorite', strap: 'rubber', strapColor: '#d35b2c' }, { surprise: true })] };
  const out = readReply(structuredClone(reply), base, '', turn);
  assert.equal(out.inPlace, undefined);
  assert.equal(out.options.length, 3);
  const names = out.options.map((o) => o.name);
  assert.ok(names.includes('Ember Reef'), 'a real concept from the model is kept as it came');
  assert.ok(!names.includes('Classic Blue'), 'a recolour gives way to a concept');
  assert.ok(!names.includes('Old Idea') && !names.includes('Tide Table') && !names.includes('Lantern'), 'nothing that was already shown comes again');
  const kept = out.options.find((o) => o.name === 'Ember Reef');
  assert.deepEqual([kept.special, kept.cost], ['Ember Reef is unlike the rest.', 'It asks one thing of you.']);
  for (const o of out.options) {
    assert.ok(isBuildable(o.design), o.name);
    assert.ok(o.special && o.cost && o.story, `${o.name} says what makes it special and what it costs`);
    assert.doesNotMatch([o.name, o.story, o.special, o.cost].join(' '), BAD);
    assert.ok(wowOf(base, o.design).score >= WOW_MIN.bolder * 0.6, o.name);
    assert.equal(o.engine, undefined);
  }
  assert.ok(Number.isInteger(out.hero));
  assert.equal(wowOf(base, out.options[out.hero].design).score, Math.max(...out.options.map((o) => wowOf(base, o.design).score)), 'the photograph goes to the boldest');

  // what the client asked for by name is left alone: three colours stay three colours, and levels stay levels
  const colours = readReply({ message: 'Three colours.', applied: '', suggestions: [], options: [idea('Navy', { dialColor: '#1f3a5f' }), idea('Forest', { dialColor: '#20452f' }), idea('Wine', { dialColor: '#5a1a22' })] }, base, '', { words: 'show it in three dial colours', iterating: true, history: [] });
  assert.deepEqual(colours.options.map((o) => o.name), ['Navy', 'Forest', 'Wine']);
  // a change to the watch itself is not a round of ideas
  const change = readReply({ message: 'Done.', applied: 'The dial is green.', suggestions: [], options: [idea('Your watch', { dialColor: '#20452f' }), strong] }, base, '', { words: 'make the dial green', iterating: true, history: [] });
  assert.deepEqual([change.inPlace, change.hero], [true, undefined]);
  // on a blank page nothing is replaced (the first idea is the reading of the words), and the boldest of the others is named
  const blank = readReply({ message: 'Three ideas.', applied: '', suggestions: [], options: [idea('Plain Reading', {}), strong, idea('Quiet One', { dialColor: '#20452f' })] }, normalize(), '', { words: 'a diver', iterating: false, history: [] });
  assert.deepEqual(blank.options.map((o) => o.name), ['Plain Reading', 'Ember Reef', 'Quiet One']);
  assert.equal(blank.hero, 1);
  // text that is not text is dropped, never shown
  const odd = readReply({ message: 'x', applied: '', suggestions: [], options: [idea('A', { caseMaterial: 'bronze' }, { special: 42, cost: null, surprise: 'yes' }), idea('B', { dialFinish: 'enamel' })] }, normalize(), '', { words: 'a watch', history: [] });
  assert.deepEqual([odd.options[0].special, odd.options[0].cost, odd.options[0].surprise], [undefined, undefined, undefined]);
});

test('the short form of a design says only what changes, and is held to the full form’s own values', async () => {
  const full = replySchema(), short = shortSchema(full);
  const option = short.properties.options.items, shape = option.properties.design;
  for (const k of ['set', 'details', 'detailsAction', 'marks', 'marksAction', 'texts']) assert.ok(k in shape.properties, k); // lists and their switches stay as they are
  for (const k of ['dialFinish', 'caseMaterial', 'handTint', 'caseDiameter']) assert.ok(!(k in shape.properties), `${k} moved into the list`);
  assert.ok(Object.keys(shape.properties).length <= 10);
  assert.deepEqual(shape.required, Object.keys(shape.properties));
  assert.equal(shape.additionalProperties, false);
  for (const k of ['special', 'cost', 'surprise', 'level']) assert.ok(option.required.includes(k) && full.properties.options.items.required.includes(k), k);
  const fields = shape.properties.set.items.properties.field.enum;
  for (const k of ['dialFinish', 'caseMaterial', 'caseDiameter', 'handTint', 'engraving', 'dateWindow']) assert.ok(fields.includes(k), k);
  assert.ok(!fields.includes('marksAction') && !fields.includes('detailsAction') && !fields.includes('marks'));
  assert.ok(JSON.stringify(short).length < JSON.stringify(full).length * 0.5, 'less for the service to compile');
  // what the list says is checked: an unknown field, a value outside the catalogue, a number that is not one are left out; the last word on a field counts
  const made = expandDesign({ set: [{ field: 'dialFinish', value: 'enamel' }, { field: 'dialFinish', value: 'plaid' }, { field: 'caseDiameter', value: '38.5' }, { field: 'lugWidth', value: 'wide' }, { field: 'lugWidth', value: '20' }, { field: 'constructor', value: 'x' }, { field: 'handTint', value: '#C2330F' }, { field: 'engraving', value: '' }, { field: 'detailsAction', value: 'replace' }, { field: 'dateWindow', value: 'no' }, { field: 'waterResistance', value: 7 }], marks: [], details: [{ kind: 'stones', host: 'bezel' }], texts: {} });
  assert.deepEqual(made, { marks: [], details: [{ kind: 'stones', host: 'bezel' }], texts: {}, dialFinish: 'enamel', caseDiameter: 38.5, lugWidth: 20, handTint: '#C2330F', engraving: '', dateWindow: 'no' });
  assert.deepEqual(expandDesign({ dialFinish: 'enamel' }), { dialFinish: 'enamel' }, 'a design in the full form passes through');

  // the designer asks in the short form, reads it, and falls back to the full form if the service refuses the schema
  const { default: Anthropic } = await import('@anthropic-ai/sdk');
  const requests = [], logged = [];
  const answer = (design) => ({ stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 20 }, content: [{ type: 'text', text: JSON.stringify({ message: 'Done.', applied: 'The dial is enamel.', suggestions: [], options: [{ name: 'Yours', story: 's', special: '', cost: '', surprise: false, concept: 'c', why: ['w'], level: 0, design }] }) }] });
  const client = { beta: { messages: { create: async (req) => { requests.push(req); return answer(req.output_config.format.schema.properties.options.items.properties.design.properties.set ? { set: [{ field: 'dialFinish', value: 'enamel' }, { field: 'caseDiameter', value: '38' }], marksAction: 'keep', marks: [], detailsAction: 'keep', details: [], texts: {} } : { dialFinish: 'enamel', caseDiameter: 38 }); } } } };
  const design = createDesigner(client, { short: true, log: (m) => logged.push(m) });
  const out = await design('an enamel dial, 38 mm', normalize(), [], []);
  assert.deepEqual([out.options[0].design.dialFinish, out.options[0].design.caseDiameter], ['enamel', 38]);
  const sent = requests[0];
  assert.deepEqual([sent.model, sent.max_tokens, sent.fallbacks, sent.output_config.effort, sent.betas[0]], ['claude-opus-5-6', 16000, 'default', 'medium', 'server-side-fallback-2026-07-01'], 'the request settings are as they were');
  assert.equal(sent.system.length, 1);
  assert.deepEqual(sent.system[0].cache_control, { type: 'ephemeral' });
  assert.match(sent.system[0].text, /"set" lists ONLY the fields that differ/);
  assert.doesNotMatch(sent.system[0].text, /Everywhere else use "keep"/);
  assert.equal(sent.system[0].text, (await (async () => { await design('make it 39 mm', normalize(), [], []); return requests[1]; })()).system[0].text, 'the instructions are byte for byte the same on the next request');
  assert.deepEqual(Object.keys(logged[0]), ['ms', 'form', 'input', 'cached', 'written', 'output']);
  assert.equal(logged[0].form, 'short');

  let refused = 0;
  const strict = { beta: { messages: { create: async (req) => { if (req.output_config.format.schema.properties.options.items.properties.design.properties.set) { refused += 1; throw new Anthropic.BadRequestError(400, { type: 'error', error: { type: 'invalid_request_error', message: 'schema too complex' } }, 'schema', new Headers()); } requests.push(req); return answer({ dialFinish: 'enamel' }); } } } };
  const careful = createDesigner(strict, { short: true });
  assert.equal((await careful('an enamel dial', normalize(), [], [])).options[0].design.dialFinish, 'enamel');
  assert.match(requests.at(-1).system[0].text, /Everywhere else use "keep"/);
  await careful('an enamel dial again', normalize(), [], []);
  assert.equal(refused, 1, 'refused once, the full form is used from then on');
  const old = createDesigner(client, { short: false });
  await old('an enamel dial', normalize(), [], []);
  assert.equal(requests.at(-1).output_config.format.schema.properties.options.items.properties.design.properties.set, undefined);
});
