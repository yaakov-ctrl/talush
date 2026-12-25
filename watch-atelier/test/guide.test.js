import test from 'node:test';
import assert from 'node:assert/strict';
import { createDesigner, replySchema } from '../server/ai.js';
import { normalize, derive, isBuildable, validate } from '../public/js/engine.js';
import { CALIBERS, CASE_MATERIALS, PRESETS, RANGES, DEFAULT_DESIGN } from '../public/js/catalog.js';
import { buildPrompt, readReply, sketch, guidedReply, instructions, requestText, alternatives } from '../public/js/designer.js';
import { renderTop, PART_KEYS as DRAWN_PARTS } from '../public/js/render.js';
// the spoken build decides the buckle with the strap, so it has one step fewer than the drawing has parts
const PART_KEYS = DRAWN_PARTS.filter((k) => k !== 'buckle');
import * as G from '../public/js/guide.js';

const precious = (d) => Boolean(CASE_MATERIALS[d.caseMaterial].precious);
const sentences = (t) => t.split(/(?<=[.?!])\s+(?=[A-Z“])/).length;
/** Simple above all: a reply is a few short sentences, with no lists and no paragraphs. */
const short = (r, label = '') => {
  assert.ok(!/\n/.test(r.message), `${label}: one paragraph: ${r.message}`);
  assert.ok(sentences(r.message) <= 4 && r.message.length <= 340, `${label}: short: ${r.message}`);
  assert.doesNotMatch(r.message, /(^|\s)[1-3]\. [A-Z]/, `${label}: no numbered list`);
};
const answering = (reply) => {
  const calls = [];
  const client = { beta: { messages: { create: async (request) => { calls.push(request); return { stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(reply) }] }; } } } };
  return { calls, design: createDesigner(client) };
};
/** A conversation with the offline reader, the page passing back the state each reply returns. */
function talk(start = null) {
  let state = {}, current = start;
  return (brief) => {
    const reply = sketch({ brief, current, state });
    state = reply.state;
    if (reply.options[0]) current = reply.options[0].design;
    short(reply, brief);
    return reply;
  };
}

// ---------- level and cost ----------

test('level: no style word brings precious metal or the top level with it', () => {
  for (const brief of ['a dress watch', 'an elegant evening watch', 'an art deco watch', 'a warm vintage watch', 'a jewellery watch', 'a skeleton watch', 'a wedding watch', 'an avant-garde watch', 'a minimal watch', 'a diver']) {
    const { options } = sketch({ brief, state: {} });
    assert.equal(options.length, 3, brief);
    for (const o of options) {
      assert.ok(!precious(o.design), `${brief}: ${o.name} assumed ${o.design.caseMaterial}`);
      assert.notEqual(o.design.quality, 'haute', `${brief}: ${o.name}`);
    }
  }
  assert.ok(!precious(sketch({ brief: 'warmer, more vintage', current: normalize(), state: {} }).options[0].design));
  assert.ok(!precious(alternatives('Metal', normalize()).options[0].design), 'the first metal alternative is not precious');
});

test('level: with no signal the middle level is drawn and said in one sentence, with how to change it', () => {
  const r = sketch({ brief: 'a blue dress watch', state: {} });
  short(r);
  // consult.js: the one next step is the consultant's question, with its answers as the chips; here it is the budget
  assert.equal(r.question.id, 'budget');
  assert.match(r.question.text, /What budget should I fit it to\?/);
  assert.ok(r.suggestions.length >= 4 && r.suggestions.at(-2) === 'You choose for me' && r.suggestions.at(-1) === 'Skip');
  assert.doesNotMatch(r.message, /tell me a budget/, 'never two asks in one reply');
  assert.match(r.message, /about 37 mm wide/, 'the size is never assumed in silence');
  assert.equal(r.options[0].design.quality, 'fine');
  assert.equal(r.state.asked.level, true);
  assert.deepEqual(r.estimate, r.options[0].estimate);
  assert.match(r.detail, /estimate that watchmakers’ offers replace/);
});

test('transcript “I want a gold dress watch”: gold is read as the look, said plainly, with solid gold as the upper level', () => {
  // A first brief is answered with three ideas, never with three prices: the levels come when they are asked for.
  const ideas = sketch({ brief: 'I want a gold dress watch', state: {} });
  assert.equal(ideas.options.length, 3);
  assert.ok(ideas.options.every((o) => !o.tier && o.design.coating === 'pvd-gold' && o.design.caseMaterial === 'steel-316l'), 'three ideas in the gold look, none of them a price level');
  assert.equal(new Set(ideas.options.map((o) => o.name)).size, 3);
  assert.match(ideas.message, /I read “gold” as the colour, so the case is gold-coated steel; say “solid gold” for 18K\./);
  const r = sketch({ brief: 'I want a gold dress watch at three levels', state: {} });
  short(r);
  assert.match(r.message, /^I read “gold” as the colour, not solid gold\. Here is the same watch at three price levels/);
  assert.deepEqual(r.options.map((o) => o.tier.label), ['Signature', 'Essential', 'Heirloom']);
  const [signature, essential, heirloom] = r.options;
  assert.deepEqual([signature.design.caseMaterial, signature.design.coating], ['steel-316l', 'pvd-gold']);
  assert.equal(essential.design.coating, 'pvd-gold');
  assert.equal(heirloom.design.caseMaterial, 'gold-yellow');
  // The same look: what the eye sees is identical across the levels.
  for (const k of ['caseShape', 'caseDiameter', 'dialColor', 'handStyle', 'handColor', 'markers', 'markerColor', 'strapColor', 'bezel']) assert.equal(new Set(r.options.map((o) => o.design[k])).size, 1, k);
  assert.ok(essential.tier.estimate.low < signature.tier.estimate.low && signature.tier.estimate.low < heirloom.tier.estimate.low);
  for (const o of r.options) {
    assert.ok(isBuildable(o.design));
    assert.deepEqual(Object.keys(o.tier), ['level', 'label', 'estimate']);
    assert.deepEqual(Object.keys(o.tier.estimate), ['low', 'high', 'currency']);
    assert.ok(o.tier.estimate.high >= o.tier.estimate.low * 2, 'ranges are wide');
  }
  // Each level's reasons say exactly what differs from the level below and what it buys.
  assert.match(heirloom.why.join(' '), /18K yellow gold/);
  assert.match(signature.why.join(' '), /Sellita SW\d+-1 instead of /);
  // Solid gold or platinum is drawn when it is asked for as such.
  assert.equal(sketch({ brief: 'a solid 18k gold dress watch', state: {} }).options[0].design.caseMaterial, 'gold-yellow');
  assert.equal(sketch({ brief: 'a platinum dress watch', state: {} }).options[0].design.caseMaterial, 'platinum');
  // On a watch that exists, "gold" changes the case colour in place and offers solid gold at the side.
  const on = sketch({ brief: 'make it rose gold', current: normalize(), state: {} });
  short(on);
  assert.equal(on.inPlace, true);
  assert.equal(on.options[0].design.coating, 'pvd-rose'); // a real rose-tone coating, drawn in rose, with no note needed
  assert.doesNotMatch(on.options[0].design.customWork, /PVD tone/);
  assert.equal(on.options[1].design.caseMaterial, 'gold-rose');
  assert.equal(on.options[1].tier.level, 3);
  assert.match(on.message, /I read “gold” as the colour, so the case is gold-coated steel; solid 18K gold is in Ideas/);
});

test('level: budgets are read in amounts, currencies, words and ranges', () => {
  const pick = (b) => ({ min: b.min ?? null, max: b.max ?? null, ...(b.about != null && { about: b.about }) });
  assert.deepEqual(pick(G.readBudget('under 2,000')), { min: null, max: 2000 });
  assert.equal(G.readBudget('around $5k').about, 5000);
  assert.deepEqual(pick(G.readBudget('5-10k')), { min: 5000, max: 10000 });
  assert.equal(G.readBudget('under 1500 dollars').currency, 'USD');
  assert.equal(G.readBudget('up to 3000 euros').currency, 'EUR');
  assert.equal(G.readBudget('max £2500').currency, 'GBP');
  assert.equal(G.readBudget('something affordable').level, 1);
  assert.equal(G.readBudget('not so expensive please').level, 2);
  assert.equal(G.readBudget('high-end').level, 3);
  assert.equal(G.readBudget('no limit').unlimited, true);
  assert.equal(G.readBudget('an heirloom piece').level, 3);
  for (const not of ['make it 47', 'an 18k gold case', 'a 1950s dress watch around 38', '27 x 45', 'my wrist is 16 cm', '200 m water resistance']) assert.equal(G.readBudget(not), null, not);
});

test('transcripts “same look but cheaper”, “under 1500 dollars”, “make it more premium”: the budget persists across turns', () => {
  const say = talk();
  const before = say('a blue dress watch').options[0].design;
  const cheaper = say('same look but cheaper');
  assert.equal(cheaper.inPlace, true);
  assert.ok(cheaper.options[0].estimate.low < G.estimate(before).low);
  for (const k of ['caseShape', 'caseDiameter', 'dialColor', 'dialFinish', 'handStyle', 'markers', 'strapColor', 'caseMaterial']) assert.equal(cheaper.options[0].design[k], before[k], k);
  assert.match(cheaper.message, /^Done: the same look, made more simply, now roughly \$[\d,]+ to \$[\d,]+ \(it was /);
  assert.match(cheaper.options[0].why.join(' '), / instead of Sellita SW300-1/);
  assert.match(cheaper.detail, /Where I saved, and why it does not hurt/);

  const budget = say('under 1500 dollars');
  assert.deepEqual({ max: budget.budget.max, currency: budget.budget.currency }, { max: 1500, currency: 'USD' });
  assert.match(budget.message, /\$1,500/); // budget.js: the same look is refitted to the budget, and the reply says how it sits
  assert.equal(budget.state.budget.max, 1500);
  assert.equal(budget.budget.amount, 1500);
  assert.ok(budget.options.length <= 1 && budget.options.every((o) => o.estimate.low <= 1500), 'a budget refits the make of the same look, never above it');

  const premium = say('make it more premium');
  assert.equal(premium.inPlace, true);
  assert.match(premium.message, /made more richly/);
  assert.match(premium.message, /[Yy]our budget \(under \$1,500\)/, 'a turn later the budget is still respected');
  assert.equal(premium.budget.max, 1500);

  // A request far over the budget is applied all the same, the cost is said before anything else about it, and the closest version inside is offered.
  const platinum = say('a platinum case');
  assert.equal(platinum.options[0].design.caseMaterial, 'platinum');
  assert.match(platinum.message, /This brings it to roughly \$[\d,]+ to \$[\d,]+, far above your budget \(under \$1,500\); a version inside it is in Ideas/);
  assert.match(platinum.detail, /only physics says no/);
  const inside = platinum.options.at(-1);
  assert.match(inside.name, /^Inside \$1,500/);
  assert.ok(!precious(inside.design));

  const steel = say('what would this cost in steel?');
  assert.equal(steel.options.length, 0);
  assert.match(steel.message, /In 316L steel it would be roughly \$/);
  assert.equal(steel.budget.max, 1500);
});

test('level: the budget also persists through the conversation history alone, and in the reader’s own memory', () => {
  const history = [{ role: 'user', text: 'a diver under 1500 dollars' }, { role: 'assistant', text: 'Three directions.' }];
  const viaHistory = sketch({ brief: 'make it rose gold', current: normalize(PRESETS.dive.patch), history });
  assert.equal(viaHistory.budget.max, 1500);
  assert.equal(viaHistory.options[0].design.coating, 'pvd-rose', 'a modest budget keeps gold as a coating');
  // A page that passes neither state nor history: the reader remembers on its own.
  const first = sketch({ brief: 'a field watch, no limit on budget' });
  assert.equal(first.budget.unlimited, true);
  const later = sketch({ brief: 'make it yellow gold', current: first.options[0].design });
  assert.equal(later.budget.unlimited, true);
  assert.equal(later.options[0].design.caseMaterial, 'gold-yellow', 'with no limit, gold is the metal');
  assert.equal(sketch({ brief: 'a field watch' }).budget, undefined, 'a blank page starts a new conversation');
});

test('level: a first brief with a budget is drawn at the level that fits it, says so, and does not ask for it again', () => {
  const r = sketch({ brief: 'a diver under 1500 dollars', state: {} });
  short(r);
  for (const o of r.options) { assert.equal(o.design.caliber, 'tmi-nh35a'); assert.equal(o.design.quality, 'standard'); assert.ok(isBuildable(o.design)); assert.ok(o.estimate.low <= 1500, 'every idea is fitted to the budget (budget.js)'); }
  assert.match(r.message, /\$1,500/, 'the reply says how the watch sits against the budget');
  assert.doesNotMatch(r.message, /tell me a budget/, 'an answered question is never asked');
  assert.equal(sketch({ brief: 'a gold dress watch, money is no object', state: {} }).options[0].design.caseMaterial, 'gold-yellow');
});

test('level: “the same watch at three levels” keeps the watch on screen and puts the other levels at the side', () => {
  const base = normalize();
  const r = sketch({ brief: 'show me the same watch at three levels', current: base, state: {} });
  short(r);
  assert.equal(r.inPlace, true);
  assert.deepEqual(r.options[0].design, base);
  // budget.js: the levels are the same look fitted to three budgets; the one that is the watch on screen is not repeated
  assert.ok(r.options.length >= 2 && r.options.slice(1).every((o) => ['Essential', 'Signature', 'Heirloom'].includes(o.tier.label)));
  for (const o of r.options.slice(1)) for (const k of ['caseShape', 'caseDiameter', 'dialColor', 'dialFinish', 'handStyle', 'markers', 'strapColor']) assert.equal(o.design[k], base[k], k);
  assert.ok(r.options.at(-1).why.length >= 1);
  assert.match(r.message, /yours stays on screen/);
  const pick = r.options.at(-1), taken = sketch({ brief: `take the ${pick.tier.label} level`, current: base, state: r.state });
  assert.equal(taken.options[0].design.caliber, pick.design.caliber);
  assert.equal(taken.inPlace, true);
});

test('level: the estimator is a wide range with its drivers, never a single price', () => {
  for (const p of Object.values(PRESETS)) {
    const e = G.estimate({ ...DEFAULT_DESIGN, ...p.patch });
    assert.ok(e.low > 0 && e.high >= e.low * 2, p.label);
    assert.ok(e.drivers.length >= 3, p.label);
  }
  const steel = G.estimate(normalize()), gold = G.estimate(normalize({ caseMaterial: 'gold-yellow' })), plated = G.estimate(normalize({ coating: 'pvd-gold' }));
  assert.ok(gold.low > steel.low * 3 && plated.low < steel.low * 1.5);
  assert.equal(G.priced(steel, 'EUR').currency, 'EUR');
  const cost = sketch({ brief: 'how much does it cost?', current: normalize(), state: {} });
  short(cost);
  assert.equal(cost.options.length, 0);
  assert.match(cost.message, /^Roughly \$[\d,]+ to \$[\d,]+ for one piece; real offers from watchmakers replace this\./);
  assert.match(cost.detail, /What drives it most/);
});

// ---------- size and fit ----------

test('size: any size in half millimetres is accepted, and only physics limits it', () => {
  assert.deepEqual(RANGES.caseDiameter, [24, 60, 0.5]);
  for (const d of [24, 33.5, 47, 52, 60]) {
    const design = normalize({ caseDiameter: d, caliber: d < 32 ? 'miyota-2035' : 'miyota-9015', lugWidth: G.lugFor(d) });
    assert.equal(design.caseDiameter, d);
    assert.match(renderTop(design), /<svg/);
  }
  assert.ok(validate(normalize({ caseDiameter: 50, lugWidth: 24 })).some((i) => i.id === 'size-large' && i.level !== 'error'));
  assert.ok(validate(normalize({ caseDiameter: 26, lugWidth: 24, caliber: 'miyota-2035' })).some((i) => i.id === 'lug-fit' && i.level === 'error'), 'lugs wider than the case can carry');
});

test('size transcripts: “make it 47”, “38”, “a bit smaller”, “2 mm bigger”, inches', () => {
  const base = normalize();
  const on = (brief) => { const r = sketch({ brief, current: base, state: {} }); short(r, brief); return r; };
  const big = on('make it 47');
  assert.equal(big.inPlace, true);
  assert.equal(big.options[0].design.caseDiameter, 47);
  assert.equal(big.options[0].design.lugWidth, 24);
  assert.match(big.message, /^Done: case width changed from 39 mm to 47 mm\. To make it work: Strap width: 20 mm → 24 mm\./, 'what else moved, and why');
  assert.match(big.detail, /Lug tip to lug tip it measures 55 mm \(it was 47 mm\)/);
  assert.match(big.detail, /it can be made/);
  assert.deepEqual(big.options[0].fit, G.fitOf(big.options[0].design));
  assert.equal(on('38').options[0].design.caseDiameter, 38);
  assert.equal(on('a bit smaller').options[0].design.caseDiameter, 38);
  assert.equal(on('bigger').options[0].design.caseDiameter, 41);
  assert.equal(on('2 mm bigger').options[0].design.caseDiameter, 41);
  assert.equal(on('make it 40.5mm').options[0].design.caseDiameter, 40.5);
  assert.equal(on('make it 1.5 inches').options[0].design.caseDiameter, 38);
  const wears = on('like a 36 but wears bigger');
  assert.deepEqual([wears.options[0].design.caseDiameter, wears.options[0].design.lugLength], [36, 'long']);
  const women = on("a women's size");
  assert.equal(women.options[0].design.caseDiameter, 36);
  assert.match(women.message, /I took that as 36 mm, the usual today; any size can be made/);
  const thin = on('as thin as possible');
  assert.ok(derive(thin.options[0].design).thickness < derive(base).thickness - 1);
  assert.equal(thin.options[0].design.caseDiameter, base.caseDiameter);
  // A small wrist is not a request for a smaller case.
  assert.equal(on('I have a small wrist').options[0].design.caseDiameter, 39);
});

test('size: below what the movement allows, physics is explained, the nearest size is drawn and a smaller calibre is offered', () => {
  const base = normalize();
  const r = sketch({ brief: 'make it 30', current: base, state: {} });
  short(r);
  const min = derive(base).minCaseD;
  assert.equal(r.options[0].design.caseDiameter, min);
  assert.equal(r.options[0].design.caliber, base.caliber);
  assert.match(r.message, new RegExp(`This movement needs a case of at least ${min} mm, so I made it ${min} mm; 30 mm works with a smaller movement, shown in Ideas`));
  assert.match(r.detail, /Miyota 9015 is 26 mm across/);
  assert.match(r.detail, new RegExp(`cannot be narrower than ${min} mm`));
  assert.equal(r.options[1].design.caseDiameter, 30);
  assert.ok(CALIBERS[r.options[1].design.caliber].casingD < CALIBERS[base.caliber].casingD);
  assert.ok(r.options.every((o) => isBuildable(o.design)));
  assert.ok(r.feasibility.some((i) => /cannot be narrower/.test(i.why)));
});

test('size: a rectangular “27 x 45” is a shaped case, width first', () => {
  const r = sketch({ brief: 'make it 27 x 45', current: normalize({ caliber: 'miyota-2035', dateWindow: false }), state: {} });
  const d = r.options[0].design;
  assert.deepEqual([d.caseShape, d.caseDiameter], ['rectangular', 27]);
  assert.match(d.customWork, /27 × 45 mm case/);
  assert.match(r.detail, /exactly 45 mm long is made to order/);
  assert.ok(isBuildable(d));
});

test('size transcript “my wrist is 16 cm”: a fitter’s answer, remembered across turns', () => {
  const say = talk();
  say('a steel field watch');
  const r = say('my wrist is 16 cm');
  assert.equal(r.wrist, 16);
  assert.equal(r.options[0].design.wrist, 16);
  assert.match(r.message, /^Noted: a 16 cm wrist\. For it I would pick \d+(\.5)? mm/);
  assert.match(r.detail, /A 16 cm wrist is about 49\.6 mm across the top/);
  assert.match(r.detail, /lug tip to lug tip stays inside/);
  const later = say('a teal dial');
  assert.equal(later.wrist, 16);
  assert.doesNotMatch(later.message, /strip of paper/, 'the wrist is known: it is not asked for again');
  assert.match(say('show me sizes').message, /For your 16 cm wrist I would pick/);
  assert.equal(G.readWrist('my wrist is 6.5 in').cm, 16.5);
  assert.equal(G.readWrist('I have a small wrist').exact, false);
  // A first brief that names the wrist is sized for it.
  const first = sketch({ brief: 'a dress watch for my 15 cm wrist', state: {} });
  assert.ok(first.options.every((o) => derive(o.design).lugToLug <= G.sizeFor(15, o.design).wristWidth + 0.01), 'no lug overhang');
  assert.equal(first.wrist, 15);
});

test('size transcript “show me sizes”: the same design at three sizes, each with its fit', () => {
  const base = normalize();
  const r = sketch({ brief: 'show me sizes', current: base, state: {} });
  short(r);
  assert.equal(r.inPlace, true);
  assert.deepEqual(r.options[0].design, base);
  assert.equal(new Set(r.options.map((o) => o.design.caseDiameter)).size, 3);
  for (const o of r.options) {
    assert.deepEqual(Object.keys(o.fit), ['diameter', 'lugToLug', 'thickness', 'wristMin', 'wristMax']);
    assert.match(o.story, /mm wide, [\d.]+ mm lug to lug, [\d.]+ mm thick, about \d+ g: it /);
    assert.equal(o.design.dialColor, base.dialColor);
  }
  assert.match(r.message, /strip of paper/);
  const blank = sketch({ brief: 'a pilot watch, show me three sizes', state: {} });
  const ds = blank.options.map((o) => o.design.caseDiameter);
  assert.equal(ds.length, 3);
  assert.ok(ds[0] > Math.min(...ds) && ds[0] < Math.max(...ds), 'the middle size is on screen');
});

test('one next step at most: the invitation rotates from level to size and is never repeated', () => {
  const say = talk();
  const a = say('a green field watch');
  assert.equal(a.question.id, 'budget'); // consult.js: the first drawing comes with the one question that matters most
  assert.doesNotMatch(a.message, /strip of paper|tell me a budget/);
  // a change that is not about size is answered about itself: the wrist is asked about only on a turn about size
  const b = say('a black dial');
  assert.doesNotMatch(b.message, /strip of paper|tell me a budget/);
  const b2 = say('make it 41 mm');
  assert.match(b2.message, /strip of paper/);
  assert.equal(b2.suggestions[0], 'Show me three sizes');
  const c = say('a brown strap');
  assert.doesNotMatch(c.message, /strip of paper|tell me a budget/);
  for (const r of [a, b, b2, c]) assert.ok((r.message.match(/\?/g) ?? []).length <= 1);
});

// ---------- the build, component by component ----------

test('catalogue: every calibre has an origin, a cost and upkeep, and each origin offers good choices', () => {
  for (const [id, c] of Object.entries(CALIBERS)) {
    assert.ok(['Japan', 'Switzerland', 'China'].includes(c.origin), id);
    assert.ok(c.cost[0] > 0 && c.cost[1] > c.cost[0], id);
    assert.ok(c.upkeep.length > 20, id);
  }
  const has = (origin, type) => Object.values(CALIBERS).some((c) => c.origin === origin && c.type === type);
  for (const [origin, type] of [['Japan', 'automatic'], ['Japan', 'quartz'], ['Switzerland', 'automatic'], ['Switzerland', 'manual'], ['Switzerland', 'quartz'], ['China', 'automatic'], ['China', 'manual']]) assert.ok(has(origin, type), `${origin} ${type}`);
  for (const id of ['seagull-st2130', 'seagull-st3600', 'ronda-715']) assert.match(renderTop(normalize({ caliber: id, caseDiameter: 44, dateWindow: false })), /<svg/, id);
});

test('build: offered once when the client is happy, never forced', () => {
  const say = talk();
  say('a steel dress watch');
  const happy = say('I love it');
  assert.equal(happy.options.length, 0);
  assert.match(happy.message, /component by component: say “break it down”/);
  assert.ok(happy.suggestions.includes('Break it down'));
  assert.equal(happy.component, undefined);
  assert.equal(happy.state.asked.build, true);
});

test('build: the walkthrough goes in the order of the parts, one per turn, with choices, price impact, a recommendation and a running total', () => {
  const say = talk();
  say('a steel dress watch');
  const seen = [];
  let r = say('break it down');
  for (let i = 0; i < PART_KEYS.length; i++) {
    const c = r.component;
    seen.push(c.key);
    assert.deepEqual([c.step, c.of], [i + 1, 9]);
    assert.ok(c.current && c.label);
    assert.ok(c.choices.length >= 2 && c.choices.length <= 4, `${c.key}: ${c.choices.length} choices`);
    for (const ch of c.choices) {
      assert.ok(ch.label && ch.note && typeof ch.patch === 'object');
      assert.deepEqual(Object.keys(ch.estimateDelta), ['low', 'high', 'currency']);
    }
    assert.ok(c.recommended);
    assert.deepEqual(Object.keys(c.total), ['low', 'high', 'currency']);
    assert.deepEqual(r.total, c.total);
    assert.match(r.message, new RegExp(`Component ${i + 1} of 9: ${c.label}\\.`));
    assert.match(r.message, /pick below, or say “keep” or “skip”/);
    assert.match(r.detail, /Running estimate for the whole watch: \$[\d,]+ to \$[\d,]+/);
    assert.equal((r.message.match(/\?/g) ?? []).length, 0);
    r = say('keep');
  }
  assert.deepEqual(seen, PART_KEYS);
  assert.match(r.message, /Where the build stands: 9 of 9 parts decided, roughly \$/);
  assert.match(r.message, /Finalise/);
  assert.equal(r.component, undefined);
  assert.deepEqual(Object.values(r.state.build.done), Array(9).fill('kept'));
});

test('build: picking a choice applies its patch in place; skip, jump and summary work; a direct request is applied at once', () => {
  const say = talk();
  const first = say('a steel dress watch');
  let r = say('break it down');
  assert.equal(r.component.key, 'case');
  const choice = r.component.choices.find((c) => c.patch.caseMaterial === 'titanium-5');
  r = say(String(r.component.choices.indexOf(choice) + 1));
  assert.equal(r.inPlace, true);
  assert.equal(r.options[0].design.caseMaterial, 'titanium-5');
  assert.match(r.message, /^Done: Grade 5 titanium for the case \(about \+\$/);
  assert.equal(r.component.key, 'bezel', 'and the next component follows in the same reply');
  assert.equal(r.state.build.done.case, 'decided');
  assert.notDeepEqual(r.total, G.priced(G.estimate(first.options[0].design)), 'the running total moved with the choice');
  r = say('skip');
  assert.equal(r.state.build.done.bezel, 'skipped');
  assert.equal(r.component.key, 'dial');
  r = say('go to the movement');
  assert.deepEqual([r.component.key, r.component.step], ['movement', 9]);
  assert.match(r.message, /made in Switzerland/);
  assert.ok(r.component.choices.some((c) => /Japanese/.test(c.label)) && r.component.choices.some((c) => /Chinese/.test(c.label)));
  // A direct request in the middle of the walkthrough is simply done, and the build waits.
  r = say('make the movement Chinese');
  assert.equal(r.inPlace, true);
  assert.equal(CALIBERS[r.options[0].design.caliber].origin, 'China');
  assert.equal(r.component, undefined);
  assert.equal(r.state.build.done.movement, 'decided');
  assert.match(r.message, /It is made in China: honest value\./, 'no snobbery about an affordable movement');
  assert.match(r.message, /The build waits at the/);
  r = say('summary');
  assert.match(r.message, /Where the build stands: 2 of 9 parts decided/);
  assert.match(r.message, /Still open: bezel and stones, dial/);
  assert.match(r.detail, /Decided:[\s\S]*Case: Grade 5 titanium[\s\S]*Movement: Seagull/);
  assert.equal(say('go to the strap').component.key, 'strap');
});

test('movement origin: Swiss, Japanese, Chinese and German are understood at any time', () => {
  const base = normalize();
  assert.equal(CALIBERS[base.caliber].origin, 'Japan');
  const swiss = sketch({ brief: 'make the movement Swiss', current: base, state: {} });
  assert.equal(CALIBERS[swiss.options[0].design.caliber].origin, 'Switzerland');
  assert.equal(CALIBERS[swiss.options[0].design.caliber].type, 'automatic');
  assert.equal(CALIBERS[sketch({ brief: 'a Chinese movement', current: base, state: {} }).options[0].design.caliber].origin, 'China');
  const already = sketch({ brief: 'make the movement Japanese', current: base, state: {} });
  assert.equal(already.options.length, 0);
  assert.match(already.message, /already Japanese/);
  const german = sketch({ brief: 'a German movement', current: base, state: {} });
  short(german);
  assert.equal(german.options[0].design.caliber, base.caliber);
  assert.match(german.options[0].design.customWork, /Movement origin: German/);
  assert.match(german.message, /No German movement is sold on its own/);
});

test('build: with a budget known, the recommendation follows it', () => {
  const r = sketch({ brief: 'go to the movement', current: normalize({ caliber: 'sellita-sw300-1' }), state: { budget: { max: 1500, currency: 'USD' }, build: { at: 'case', done: {} } } });
  assert.equal(r.component.key, 'movement');
  assert.match(r.detail, /under \$1,500/);
  assert.equal(r.budget.max, 1500);
});

test('state: the build survives through explicit state, through history alone, and through the server', async () => {
  const base = normalize();
  const one = guidedReply({ brief: 'break it down', current: base, state: {} });
  assert.equal(one.state.build.at, 'case');
  assert.equal(guidedReply({ brief: 'keep', current: base, state: one.state }).component.key, 'bezel');
  // History only: the house's own headings say where the build stands.
  const history = [{ role: 'user', text: 'break it down' }, { role: 'assistant', text: one.message }];
  const viaHistory = guidedReply({ brief: 'keep', current: base, history });
  assert.equal(viaHistory.component.key, 'bezel');
  assert.equal(viaHistory.state.build.done.case, 'kept');
  assert.equal(guidedReply({ brief: 'a teal dial', current: base, history }), null, 'anything else goes to the designer');
  // The server answers build turns itself, with no model call.
  const { design, calls } = answering({ message: 'unused', options: [], suggestions: [] });
  const viaServer = await design('keep', base, history, []);
  assert.equal(calls.length, 0);
  assert.equal(viaServer.component.key, 'bezel');
  assert.equal((await design('go to the strap', base, [], [], [], one.state)).component.key, 'strap');
});

// ---------- colour ----------

test('colour: any named colour, a hex code or a nudge on the present colour', () => {
  const base = normalize();
  const on = (brief) => { const r = sketch({ brief, current: base, state: {} }); short(r, brief); return r; };
  assert.equal(on('a teal dial').options[0].design.dialColor, '#1f6f6b');
  assert.equal(on('a burnt orange strap').options[0].design.strapColor, '#b5541c');
  const brg = on('a British racing green dial');
  assert.equal(brg.options[0].design.dialColor, '#0f3b2a');
  assert.equal(brg.options[0].design.purpose, base.purpose, 'a colour’s name is not a style');
  assert.match(on('a salmon dial').options[0].design.dialColor, /^#[0-9a-f]{6}$/);
  assert.equal(on('make the dial #7A1F3D').options[0].design.dialColor, '#7a1f3d');
  const lum = (hex) => hex.slice(1).match(/../g).reduce((t, h) => t + parseInt(h, 16), 0);
  const darker = on('a bit darker');
  assert.ok(lum(darker.options[0].design.dialColor) < lum(base.dialColor));
  assert.match(darker.message, /^Done: the dial is now deeper\./);
  const lighter = on('make the strap lighter');
  assert.ok(lum(lighter.options[0].design.strapColor) > lum(base.strapColor));
  assert.equal(lighter.options[0].design.dialColor, base.dialColor);
  const warmer = on('warmer');
  assert.notEqual(warmer.options[0].design.dialColor, base.dialColor);
  assert.equal(warmer.options[0].design.caseMaterial, base.caseMaterial, '“warmer” is a colour, not a gold case');
  assert.notEqual(on('less saturated').options[0].design.dialColor, base.dialColor);
  assert.equal(on('more like the strap').options[0].design.dialColor, G.blend(base.dialColor, base.strapColor, 0.5));
  // Parts drawn in fixed tones take the nearest tone, and the exact colour goes to the watchmaker.
  const hands = on('teal hands');
  assert.match(hands.options[0].design.handTint, /^#[0-9a-f]{6}$/, 'any colour on the hands is stored exactly');
  assert.ok(renderTop(hands.options[0].design).includes(hands.options[0].design.handTint), 'and drawn exactly');
  assert.match(hands.message, /^Done: the hands are teal\./);
  assert.doesNotMatch(hands.message, /nearest tone|noted for the watchmaker/);
  // Two colours in one sentence each go to their own part.
  const both = on('a teal dial and a cognac strap');
  assert.equal(both.options[0].design.dialColor, '#1f6f6b');
  assert.notEqual(both.options[0].design.strapColor, base.strapColor);
});

test('colour: after a colour change a small play is returned: at most five shades and three pairings, never a list in the text', () => {
  const r = sketch({ brief: 'a teal dial', current: normalize(), state: {} });
  const shades = r.shades.filter((x) => x.kind === 'shade'), pairings = r.shades.filter((x) => x.kind === 'pairing');
  assert.ok(shades.length >= 3 && shades.length <= 5);
  for (const o of shades) { assert.equal(o.field, 'dialColor'); assert.match(o.value, /^#[0-9a-f]{6}$/); assert.equal(o.hex, o.value); assert.ok(o.label && o.name && o.note); assert.notEqual(o.hex, '#1f6f6b'); }
  assert.deepEqual(shades.map((o) => o.label), ['Lighter', 'Deeper', 'Warmer', 'Cooler', 'More muted']);
  assert.ok(pairings.length >= 1 && pairings.length <= 3);
  for (const p of pairings) assert.ok(p.field && p.name && p.why && p.value);
  assert.doesNotMatch(r.message, /#[0-9a-f]{6}/, 'no colour codes in the message');
  assert.equal((r.detail.match(/lighter, deeper, warmer, cooler or more muted/g) ?? []).length, 1, 'said once, in one sentence');
  assert.equal(sketch({ brief: 'a burnt orange strap', current: normalize(), state: {} }).shades[0].field, 'strapColor');
  assert.equal(sketch({ brief: 'make it 40', current: normalize(), state: {} }).shades, undefined);
});

// ---------- the Claude prompt, schema and reply ----------

test('prompt and schema carry the same guidance, and the reply tolerates missing or present level fields', async () => {
  const text = instructions();
  for (const phrase of ['"message" is at most three short sentences', 'No lists in "message"', 'Plain everyday words', 'Never assume precious metal', 'are first a colour', 'Essential (level 1), Signature (level 2), Heirloom (level 3)', 'only physics refuses; a budget only advises', 'One question at most', 'the same watch at three levels', 'strip of paper', 'component by component', 'Any case width in half millimetres', 'Never list colours', 'without snobbery']) assert.ok(text.includes(phrase), phrase);
  assert.doesNotMatch(text, /You have no price or lead-time data|120 to 220 words|short paragraphs/);
  const option = replySchema().properties.options.items;
  assert.deepEqual(option.properties.level, { type: 'integer', enum: [0, 1, 2, 3] });
  assert.ok(option.required.includes('level'));
  assert.equal(option.additionalProperties, false);

  const req = requestText({ brief: 'make it rose gold', current: normalize(), history: [{ role: 'user', text: 'under 1500 dollars, my wrist is 16 cm' }], locks: [] });
  assert.match(req, /Known about the client: \{"budget":"under \$1,500","wristCm":16/);
  assert.match(req, /Levels of the current look/);
  assert.match(req, /Fit for a 16 cm wrist/);

  // The server: a per-option level becomes a tier with the engine's estimate; every option gets an estimate and a fit.
  const base = normalize();
  const levelled = { message: 'Three levels of the same look.', options: [1, 2, 3].map((level) => ({ name: G.LEVELS[level].label, story: 's', concept: 'c', why: ['w'], level, design: G.atLevel(base, level) })), suggestions: ['a'], applied: '' };
  const { design, calls } = answering(levelled);
  const out = await design('a steel watch at three levels, under 3000 euros', null, [], []);
  assert.equal(calls.length, 1);
  assert.deepEqual(out.options.map((o) => o.tier.label), ['Essential', 'Signature', 'Heirloom']);
  for (const o of out.options) { assert.equal(o.tier.estimate.currency, 'EUR'); assert.ok(o.estimate.low > 0); assert.ok(o.fit.lugToLug > 0); }
  assert.equal(out.message, 'Three levels of the same look.', 'the model’s own words are not rewritten');
  assert.equal(out.budget.max, 3000);
  assert.equal(out.state.budget.currency, 'EUR');
  assert.match(calls[0].messages[0].content.at(-1).text, /Known about the client: \{"budget":"under €3,000"/);

  // Missing level fields, as older replies and the in-page path may give them, are tolerated.
  const older = await answering({ message: 'Done.', options: [{ name: 'n', story: 's', concept: 'c', why: ['w'], design: { ...base, dialColor: '#1f6f6b' } }], suggestions: [], applied: 'Dial colour changed.' }).design('a teal dial', base, [], []);
  assert.equal(older.options[0].tier, undefined);
  assert.ok(older.options[0].estimate.low > 0);
  assert.equal(older.shades[0].field, 'dialColor');

  // In the page: the same fields, and a build turn is answered by the engine whatever the model wrote.
  buildPrompt({ brief: 'a teal dial', current: base, history: [], locks: [], state: { budget: { max: 2000, currency: 'USD' } } });
  const paged = readReply({ message: 'Done.', options: [{ name: 'n', concept: 'c', why: ['w'], level: 0, design: { ...base, dialColor: '#1f6f6b' } }], suggestions: [] }, base);
  assert.equal(paged.budget.max, 2000);
  assert.equal(paged.options[0].tier, undefined);
  assert.equal(paged.shades[0].kind, 'shade');
  buildPrompt({ brief: 'break it down', current: base, history: [], locks: [], state: {} });
  assert.equal(readReply({ message: 'Something else entirely.', options: [], suggestions: [] }, base).component.key, 'case');
});
