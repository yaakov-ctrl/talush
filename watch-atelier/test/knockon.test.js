// Knock-on effects: what a change does to the parts around it. The rule table, the crown-at-12 conversation,
// the guard that keeps words and design the same, and a geometric test that the crown never lies in the strap or a lug.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CALIBERS, CASE_MATERIALS, BEZELS, GEMS, OPTIONS, WR, DEFAULT_DESIGN, PRESETS, SHAPES } from '../public/js/catalog.js';
import { normalize, derive, validate, autofix, isBuildable, openQuestions, waysOf, settle } from '../public/js/engine.js';
import { RULES, crownGeo, movementTurn } from '../public/js/consequences.js';
import { consistent, knockWish } from '../public/js/knockon.js';
import { renderTop, renderSide } from '../public/js/render.js';
import { sketch, readReply, guidedReply, instructions } from '../public/js/designer.js';
import { INSPIRATION, inspirationDesign } from '../public/js/inspiration.js';
import * as G from '../public/js/guide.js';

const errors = (d) => validate(d).filter((i) => i.level === 'error').map((i) => i.id);
const rng = (seed) => () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const randomDesign = (rnd) => {
  const pick = (list) => list[Math.floor(rnd() * list.length)];
  return {
    ...Object.fromEntries(Object.entries(OPTIONS).map(([k, m]) => [k, pick(Object.keys(m))])),
    caliber: pick(Object.keys(CALIBERS)), caseMaterial: pick(Object.keys(CASE_MATERIALS)), bezel: pick(Object.keys(BEZELS)), gem: pick(Object.keys(GEMS)),
    waterResistance: pick(Object.keys(WR)), caseDiameter: 28 + Math.round(rnd() * 18), dateWindow: rnd() > 0.5,
  };
};

// one watch that sets each rule off; a rule without one here is looked for among seeded random watches
const TRIGGERS = {
  'crown-top': { crownPosition: '12' },
  'crown-top-lugs': { crownPosition: '12', crownTop: 'pocket', lugStyle: 'classic' },
  'crown-lug': { crownPosition: '1.5', crownSize: 'oversize', lugWidth: 24, caseDiameter: 34 },
  'pusher-lug': { caliber: 'sellita-sw500-1', crownPosition: '2', caseDiameter: 42 },
  'screw-small': { crown: 'screw-down', crownSize: 'small' },
  'integrated-nato': { lugStyle: 'integrated', strap: 'nato' },
  'crown-wrist': { crownStyle: 'onion', crownSize: 'large' },
  'bezel-stones': { ...PRESETS.dive.patch, gem: 'lab-diamond', gemSetting: 'bezel', bezel: 'gemset' },
  'bezel-crystal': { ...PRESETS.dive.patch, crystalShape: 'box' },
  'recessed-wind': { caliber: 'eta-6497-1', caseDiameter: 44, crownPosition: '12', crownTop: 'recessed', crown: 'push-pull', waterResistance: 30 },
  'dial-crowd': { markers: 'arabic', dateWindow: true },
  'strap-odd': { lugWidth: 19 },
  'back-words': { caseback: 'display', engraving: 'For M.' },
  'left-chrono': { caliber: 'sellita-sw500-1', crownPosition: '9', caseDiameter: 42 },
};

test('every rule of the table can be set off, says what collides in one plain sentence, and each way out gives a watch that can be built', () => {
  const rnd = rng(7);
  const pool = Array.from({ length: 4000 }, () => normalize(randomDesign(rnd)));
  assert.ok(RULES.length >= 18);
  assert.equal(new Set(RULES.map((r) => r.id)).size, RULES.length, 'rule ids are unique');
  for (const rule of RULES) {
    assert.ok(['error', 'warn', 'info'].includes(rule.level), rule.id);
    const fixture = TRIGGERS[rule.id] && normalize({ ...DEFAULT_DESIGN, ...TRIGGERS[rule.id] });
    const d = [fixture, ...pool].find((c) => c && validate(c).some((i) => i.id === rule.id));
    assert.ok(d, `${rule.id} is never set off`);
    const issue = validate(d).find((i) => i.id === rule.id);
    assert.equal(issue.level, rule.level);
    assert.ok(issue.message.length > 20 && issue.message.length < 330 && /[.]$/.test(issue.message) && !/undefined|NaN|\[object/.test(issue.message), `${rule.id}: ${issue.message}`);
    if (rule.level === 'error') assert.ok(issue.fix || issue.ways?.length >= 2, `${rule.id} must offer one fix or several ways`);
    if (rule.level === 'warn') assert.ok(issue.fix && issue.chip && issue.hint && issue.hint.length < 170, `${rule.id} must carry one suggestion`);
    for (const way of issue.ways ?? []) {
      assert.ok(way.name && way.why && way.patch && Object.keys(way.patch).length, `${rule.id}/${way.id}`);
      assert.ok(!/undefined|NaN/.test(`${way.name} ${way.why} ${way.also}`), `${rule.id}/${way.id}`);
      // each way is priced through the guide
      const est = G.estimate(settle({ ...d, ...way.patch }).design);
      assert.ok(Number.isFinite(est.low) && est.high >= est.low);
    }
    if (rule.level === 'error') {
      // the fix, or every way the engine offers, ends in a watch that can be built and no longer has this collision
      const outs = issue.fix ? [settle({ ...d, ...issue.fix }).design] : waysOf(d, issue).map((w) => w.design);
      assert.ok(outs.length >= 1, `${rule.id}: no way out can be built`);
      for (const out of outs) { assert.ok(isBuildable(out), `${rule.id} -> ${errors(out)}`); assert.ok(!errors(out).includes(rule.id)); }
      assert.ok(isBuildable(settle(d).design), rule.id);
    } else if (issue.fix) {
      const out = settle({ ...d, ...issue.fix }).design;
      assert.ok(!validate(out).some((i) => i.id === rule.id), `${rule.id}: the suggestion does not settle it`);
    }
  }
});

test('a crown at 12 is an open question: validate flags it, autofix does not decide it, and all six ways can be built', () => {
  const asked = normalize({ ...DEFAULT_DESIGN, crownPosition: '12' });
  const issue = validate(asked).find((i) => i.id === 'crown-top');
  assert.equal(issue.level, 'error');
  assert.match(issue.message, /sits exactly where the strap joins the case/);
  assert.ok(!issue.fix, 'no single default');
  assert.deepEqual(issue.ways.map((w) => w.id).sort(), ['bullhead', 'hooded', 'offset', 'pocket', 'recessed', 'sideways']);
  const left = autofix(asked);
  assert.ok(!isBuildable(left.design) && openQuestions(left.design)[0].id === 'crown-top', 'autofix leaves the question open');
  const ways = waysOf(asked, issue);
  assert.equal(ways.length, 6);
  for (const way of ways) {
    assert.ok(isBuildable(way.design), way.id);
    assert.equal(way.design.caliber, asked.caliber, `${way.id} keeps the movement: any round calibre can be turned`);
    const x = derive(way.design), g = x.crown;
    if (way.design.crownPosition === '12') {
      assert.ok(g.top && g.top.fits, way.id);
      assert.ok(g.top.strapStart >= x.caseLength / 2 + g.top.out + 0.99 - (way.id === 'hooded' ? 2 : 0), `${way.id}: the strap bar sits beyond the crown`);
      assert.ok(g.dia <= way.design.lugWidth - 3, `${way.id}: the crown fits between the lugs`);
      assert.equal(movementTurn(way.design), 9, 'the movement is turned a quarter');
    } else assert.equal(g.top, null);
  }
  assert.deepEqual(ways.find((w) => w.id === 'pocket').design.lugStyle, 'wire');
  assert.equal(ways.find((w) => w.id === 'pocket').design.crownStyle, 'onion');
  assert.equal(ways.find((w) => w.id === 'sideways').design.dialTurn, 'sideways');
  assert.equal(ways.find((w) => w.id === 'sideways').design.crownPosition, '3');
  assert.ok(['1.5', '2'].includes(ways.find((w) => w.id === 'offset').design.crownPosition));
  // the engine says truthfully where the small dials go when the movement turns
  const chrono = settle({ ...DEFAULT_DESIGN, caliber: 'sellita-sw500-1', caseDiameter: 42, crownPosition: '12', crownTop: 'bullhead' }).design;
  assert.ok(isBuildable(chrono));
  assert.equal(derive(chrono).crown.pushers.length, 2);
  assert.ok(derive(chrono).crown.pushers.every((deg) => deg < 60 || deg > 300), 'bullhead pushers stand either side of the crown at the top');
  // "you choose": the recommended way
  const chosen = settle(asked);
  assert.equal(chosen.chosen[0].issue.id, 'crown-top');
  assert.ok(isBuildable(chosen.design) && chosen.design.crownTop !== 'open');
});

test('existing designs are unchanged: defaults, presets and the gallery have no question, no new warning and the same crown', () => {
  const d = normalize();
  assert.deepEqual([d.crownTop, d.crownSize, d.dialTurn, d.crownPosition], ['open', 'regular', 'upright', '3']);
  assert.deepEqual(validate(d).filter((i) => i.rule).map((i) => i.id), []);
  const g = derive(d).crown;
  assert.ok(g.top === null && g.sink === 0 && g.slide === 0 && g.at === 90 && derive(d).topExtra === 0);
  assert.equal(derive(d).overallLength, derive(d).lugToLug);
  for (const [id, p] of Object.entries(PRESETS)) {
    const design = autofix({ ...DEFAULT_DESIGN, ...p.patch }).design;
    assert.ok(isBuildable(design), id);
    assert.deepEqual(validate(design).filter((i) => i.rule && i.level !== 'info').map((i) => i.id), [], id);
  }
  for (const e of INSPIRATION) assert.deepEqual(validate(inspirationDesign(e)).filter((i) => i.rule && i.level !== 'info').map((i) => i.id), [], e.id);
  // a crown that leaves 12 forgets how it sat there; a sideways dial needs a crown at the side and a case as wide as it is long
  assert.equal(normalize({ crownPosition: '4', crownTop: 'bullhead' }).crownTop, 'open');
  assert.equal(normalize({ crownPosition: '12', crownTop: 'bullhead', dialTurn: 'sideways' }).dialTurn, 'upright');
  assert.equal(normalize({ caseShape: 'rectangular', dialTurn: 'sideways' }).dialTurn, 'upright');
});

// ---------- the drawing: crown and pushers never lie in the strap or the lugs ----------
const layerShapes = (svg) => [...svg.matchAll(/<polygon points="([^"]+)"[^>]*data-region="([^"]+)"[^>]*\/>/g)].map(([, pts, region]) => ({ region, pts: pts.trim().split(/\s+/).map((p) => p.split(',').map(Number)) }));
const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
const segmentsCross = (a, b, c, d) => cross(a, b, c) * cross(a, b, d) < -1e-9 && cross(c, d, a) * cross(c, d, b) < -1e-9;
const inside = (p, poly) => { let hit = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) hit = !hit; } return hit; };
const shrink = (poly, by = 0.3) => { const cx = poly.reduce((s, p) => s + p[0], 0) / poly.length, cy = poly.reduce((s, p) => s + p[1], 0) / poly.length; return poly.map(([px, py]) => { const l = Math.hypot(px - cx, py - cy) || 1; return [px - ((px - cx) / l) * by, py - ((py - cy) / l) * by]; }); };
const overlap = (a, b) => a.some((p, i) => b.some((q, j) => segmentsCross(p, a[(i + 1) % a.length], q, b[(j + 1) % b.length]))) || inside(a[0], b) || inside(b[0], a);
/** Crown and pusher boxes against the lug and strap boxes of the same drawing; the touch regions carry a little padding, taken off again here. */
function collisions(d) {
  const shapes = layerShapes(renderTop(d, { parts: true }));
  const moving = shapes.filter((s) => s.region === 'crown' || s.region === 'pushers'), fixed = shapes.filter((s) => s.region === 'strap' || s.region === 'lugs');
  assert.ok(moving.length >= 1 && fixed.length >= 2, 'the drawing has a crown, lugs and a strap');
  return moving.flatMap((m) => fixed.filter((f) => overlap(shrink(m.pts), shrink(f.pts, 0.15))).map((f) => `${m.region} in ${f.region}`));
}

test('in no buildable watch does the crown or a pusher lie in the strap or a lug: every crown position, case shape and way of placing it', () => {
  // the hit test itself can tell: the old drawing (a crown at 12 on classic lugs with the strap where it always was) is caught by the engine
  assert.ok(errors(normalize({ ...DEFAULT_DESIGN, crownPosition: '12' })).includes('crown-top'));
  let drawn = 0;
  const check = (d, note) => {
    const svg = renderTop(d) + renderSide(d);
    assert.ok(!/NaN|undefined/.test(svg), note);
    assert.deepEqual(collisions(d), [], `${note} ${JSON.stringify(Object.fromEntries(['caseShape', 'caseDiameter', 'lugWidth', 'lugStyle', 'crownPosition', 'crownTop', 'crownSize', 'crownStyle', 'crownGuards', 'caliber', 'dialTurn', 'strap'].map((k) => [k, d[k]])))}`);
    drawn += 1;
  };
  for (const caseShape of Object.keys(SHAPES)) for (const crownPosition of Object.keys(OPTIONS.crownPosition)) for (const crownSize of Object.keys(OPTIONS.crownSize)) for (const caliber of ['miyota-9015', 'sellita-sw500-1']) {
    const start = { ...DEFAULT_DESIGN, caseShape, crownPosition, crownSize, caliber, caseDiameter: caliber === 'miyota-9015' ? 38 : 42 };
    const open = autofix(start).design, questions = openQuestions(open);
    if (!questions.length) { assert.ok(isBuildable(open)); check(open, 'as asked'); continue; }
    // every way out of every question is drawn and checked, not only the recommended one
    for (const way of waysOf(open, questions[0])) check(settle(way.design).design, `${questions[0].id}/${way.id}`);
  }
  for (const crownTop of ['bullhead', 'pocket', 'hooded', 'recessed']) for (const crownStyle of Object.keys(OPTIONS.crownStyle)) for (const lugWidth of [16, 18, 20, 22, 24]) for (const strap of ['alligator', 'bracelet', 'nato']) {
    check(settle({ ...DEFAULT_DESIGN, crownPosition: '12', crownTop, crownStyle, lugWidth, strap, caseDiameter: 30 + lugWidth * 0.5 }).design, crownTop);
  }
  for (const crownPosition of ['3', '9']) check(settle({ ...DEFAULT_DESIGN, crownPosition, dialTurn: 'sideways' }).design, 'sideways');
  for (const crownGuards of Object.keys(OPTIONS.crownGuards ?? {})) for (const crownPosition of Object.keys(OPTIONS.crownPosition)) check(settle({ ...DEFAULT_DESIGN, ...PRESETS.dive.patch, crownGuards, crownPosition }).design, 'guards');
  const rnd = rng(11);
  for (let i = 0; i < 1500; i++) check(settle(randomDesign(rnd)).design, `random ${i}`);
  assert.ok(drawn > 1800);
});

test('the shared geometry keeps its promises: a gap between crown and strap, a crown that fits between the lugs, longer upper lugs said in millimetres', () => {
  for (const top of ['bullhead', 'pocket', 'hooded', 'recessed']) {
    const d = settle({ ...DEFAULT_DESIGN, crownPosition: '12', crownTop: top }).design, x = derive(d), g = crownGeo(d, x);
    assert.equal(g.top.style, top);
    assert.ok(g.top.room >= g.dia + 2, `${top}: at least a millimetre either side of the crown`);
    assert.ok(x.topExtra >= 0 && x.overallLength === Math.round((x.lugToLug + x.topExtra) * 10) / 10, top);
    if (top !== 'recessed') assert.ok(x.topExtra >= 2, `${top}: the upper lugs are longer`);
    if (top === 'recessed') assert.ok(g.sink > 0 && g.dia <= 5, 'a recessed crown is small and let into the case');
    if (top === 'pocket') assert.ok(g.top.bow > 0 && d.lugStyle === 'wire');
  }
  // off the axis the lug root is slender, and the engine checks the crown clears it
  const two = settle({ ...DEFAULT_DESIGN, crownPosition: '2' }).design;
  assert.ok(derive(two).crown.clear && derive(two).crown.slender && derive(two).crown.at === 60);
});

// ---------- the conversation ----------
const talk = (first) => {
  let current = first, state, history = [];
  return (brief) => {
    const r = sketch({ brief, current, history, state });
    history = [...history, { who: 'me', text: brief }, { who: 'house', text: r.message }];
    state = r.state;
    if (r.inPlace && r.options[0]) current = r.options[0].design;
    return { ...r, current };
  };
};
const goldSkeleton = () => autofix({ ...DEFAULT_DESIGN, caseMaterial: 'steel-316l', coating: 'pvd-gold', dialFinish: 'skeleton', caliber: 'miyota-8215', dateWindow: false, strap: 'alligator', strapColor: '#2f4a35' }).design;

test('“put the crown on the top”: not Done but one sentence, two to four ways drawn, one question; the watch stays; choosing applies', () => {
  const base = goldSkeleton(), say = talk(base);
  const r = say('put the crown on the top');
  assert.match(r.message, /^A crown at 12 sits exactly where the strap joins the case\./);
  assert.match(r.message, /Which way do you want it\?$/);
  assert.ok(!/\bdone\b/i.test(r.message), 'never Done for something that is not built');
  assert.equal((r.message.match(/\?/g) ?? []).length, 1, 'one question');
  assert.ok(r.message.length < 260, 'short');
  assert.deepEqual(r.current, base, 'the watch stays on its last valid state');
  assert.ok(!r.inPlace);
  assert.ok(r.options.length >= 2 && r.options.length <= 4);
  assert.equal(r.ask.rule, 'crown-top');
  for (const o of r.options) {
    assert.ok(isBuildable(o.design), o.name);
    assert.ok(o.name && o.story && o.story.length < 160 && /\$|no real change/.test(o.price), `${o.name}: one line of why, and the price effect: ${o.story} / ${o.price}`);
    assert.ok(/<svg/.test(renderTop(o.design)) && collisions(o.design).length === 0, `${o.name} is drawn, crown clear of strap and lugs`);
    assert.equal(o.design.caliber, base.caliber, 'no way swaps the movement');
    assert.ok(r.message.toLowerCase().includes(o.name.toLowerCase()), `${o.name} is named in the reply`);
  }
  assert.equal(r.suggestions[0], 'You choose');
  // answering by name applies that way, in place, and the words match the design
  const picked = talk(base); picked('put the crown on the top');
  const b = picked('the bullhead');
  assert.ok(b.inPlace && b.current.crownPosition === '12' && b.current.crownTop === 'bullhead' && isBuildable(b.current));
  assert.match(b.message, /bullhead/i);
  assert.match(b.message, /Crown at 3 → Crown at 12/);
  assert.equal(b.current.caliber, base.caliber);
  // "you choose" takes the recommended way and says what moved
  const c = say('you choose');
  assert.ok(c.inPlace && isBuildable(c.current) && c.current.crownPosition === '12' && c.current.crownTop !== 'open');
  assert.match(c.message, /^I chose /);
  assert.match(c.message, /What moved: /);
  assert.equal(c.current.crownTop, r.options[0].design.crownTop, 'the first card is the recommended one');
  // the other ways on request, then leaving it
  const more = talk(base); more('crown at 12');
  const rest = more('show other ways');
  assert.ok(rest.options.length >= 1 && rest.options.every((o) => isBuildable(o.design)) && rest.ask.rule === 'crown-top');
  assert.ok(rest.options.every((o) => !r.options.some((p) => p.name === o.name)), 'the others, not the same again');
  const hooded = more('hooded lugs');
  assert.equal(hooded.current.crownTop, 'hooded');
  const leave = talk(base); leave('crown on top');
  const left = leave('leave it as it was');
  assert.deepEqual(left.current, base);
  assert.deepEqual(left.options, []);
});

test('what else was asked in the same breath is done; only the crown waits for the answer', () => {
  const base = goldSkeleton(), say = talk(base);
  const r = say('put the crown on top and make the strap black');
  assert.match(r.message, /^Done: strap colour changed from green to black\. A crown at 12 sits exactly/);
  assert.ok(r.inPlace && r.current.crownPosition === '3' && r.current.strapColor !== base.strapColor && isBuildable(r.current));
  assert.ok(r.options.length <= 5 && r.options.slice(1).every((o) => isBuildable(o.design) && o.design.strapColor === r.current.strapColor));
  assert.equal(say('pocket watch style').current.crownTop, 'pocket');
});

test('named outright, a way is simply made: bullhead, pocket-watch style, sideways dial, crown at 2', () => {
  for (const [words, check] of [
    ['make it a bullhead', (d) => d.crownPosition === '12' && d.crownTop === 'bullhead'],
    ['pocket-watch style crown please', (d) => d.crownTop === 'pocket' && d.lugStyle === 'wire' && d.crownStyle === 'onion'],
    ['give it a sideways dial', (d) => d.dialTurn === 'sideways' && d.crownPosition === '3'],
    ['move the crown to 2', (d) => d.crownPosition === '2'],
    ['a recessed crown at 12', (d) => d.crownTop === 'recessed'],
  ]) {
    const r = talk(normalize({ ...DEFAULT_DESIGN, crown: 'push-pull', waterResistance: 50 }))(words);
    assert.ok(r.inPlace && isBuildable(r.current) && check(r.current), `${words}: ${r.message}`);
    assert.ok(!r.ask, words);
  }
  assert.deepEqual(knockWish('make the crown bigger', normalize()), { crownSize: 'large' });
  assert.deepEqual(knockWish('a smaller crown', normalize()), { crownSize: 'small' });
  assert.deepEqual(knockWish('a blue dial', normalize()), {});
});

test('after a change, at most one soft interaction is mentioned, with one suggestion that works', () => {
  const say = talk(normalize({ ...DEFAULT_DESIGN, crownStyle: 'onion', caseDiameter: 42 }));
  const r = say('make the crown bigger');
  assert.equal(r.current.crownSize, 'large');
  assert.equal(r.current.caseDiameter, 42, '“bigger crown” is about the crown, not the watch');
  assert.match(r.message, /The big onion crown at 3 may dig into the wrist: try it at 4\?$/);
  assert.equal(r.hint.rule, 'crown-wrist');
  assert.equal(r.suggestions[0], r.hint.chip);
  assert.equal((r.message.match(/\?/g) ?? []).length, 1, 'never more than one per turn');
  const taken = say(r.hint.chip);
  assert.ok(taken.inPlace && taken.current.crownPosition === '4' && isBuildable(taken.current), taken.message);
  assert.ok(!validate(taken.current).some((i) => i.id === 'crown-wrist'));
  // a warning the watch already had is not repeated on the next change
  const again = talk(normalize({ ...DEFAULT_DESIGN, crownStyle: 'onion', crownSize: 'large' }))('make the dial blue');
  assert.ok(!again.hint && !/dig into the wrist/.test(again.message));
  // several soft interactions at once: still one line
  const many = talk(normalize({ ...DEFAULT_DESIGN, ...PRESETS.dive.patch }))('a box crystal and an oversized onion crown');
  assert.ok(!many.hint || (many.message.match(/\?/g) ?? []).length <= 1);
});

test('a model that says Done, or names another movement, is overruled by the engine', () => {
  const base = goldSkeleton();
  const ctx = (words) => ({ words, iterating: true, history: [], state: undefined });
  // the reply that started all this: "Done", the crown at 12 in the strap, and a movement swapped
  const r = readReply({
    message: 'Done: the crown is now at 12 o\'clock, on top of the case. The Miyota 8215 is not a hand-wound calibre that turns for a 12 o\'clock crown, so the watchmaker must confirm.',
    options: [{ name: 'Your watch, revised', concept: 'Crown on top.', design: { ...base, crownPosition: '12', caliber: 'eta-7001' } }], suggestions: [],
  }, base, '', ctx('put the crown on the top'));
  assert.match(r.message, /^A crown at 12 sits exactly where the strap joins the case\./);
  assert.ok(!/\bdone\b/i.test(r.message) && !/7001|8215/.test(r.message));
  assert.equal(r.ask.rule, 'crown-top');
  assert.ok(r.options.length >= 2 && r.options.length <= 4 && r.options.every((o) => isBuildable(o.design) && o.design.caliber === base.caliber));
  // the answer is the engine's own: no model needed
  const g = guidedReply({ brief: 'you choose', current: base, history: [], state: r.state });
  assert.ok(g && g.inPlace && isBuildable(g.options[0].design) && g.options[0].design.crownPosition === '12');
  assert.match(g.message, /^I chose /);
  // words that name a movement the design does not have are taken out; an offer may stay
  const wrong = readReply({ message: 'Done: the crown is now at 4. The movement is now an ETA/Peseux 7001. Would you like a Sellita SW200-1 instead?', options: [{ name: 'Your watch, revised', concept: 'x', design: { ...base, crownPosition: '4' } }], suggestions: [] }, base, '', ctx('crown at 4'));
  assert.ok(!/7001/.test(wrong.message), wrong.message);
  assert.match(wrong.message, /Sellita SW200-1 instead\?/);
  assert.equal(wrong.options[0].design.caliber, base.caliber);
  // "it stays" about a movement that went
  const stays = readReply({ message: 'Done: hand-wound now. The Miyota 8215 stays, so nothing else moves.', options: [{ name: 'Your watch, revised', concept: 'x', design: { ...base, caliber: 'eta-6497-1' } }], suggestions: [] }, base, '', ctx('make it hand-wound'));
  assert.ok(!/8215 stays/.test(stays.message), stays.message);
  assert.match(stays.message, /Miyota 8215 → ETA\/Unitas 6497-1/);
  // a crown position the design does not have
  const place = readReply({ message: 'Done: the crown is now at 4 o\'clock.', options: [{ name: 'Your watch, revised', concept: 'x', design: { ...base, crownPosition: '2' } }], suggestions: [] }, base, '', ctx('crown at 2'));
  assert.ok(!/now at 4/.test(place.message), place.message);
  assert.match(place.message, /Crown at 3 → Crown at 2/);
  // and a true reply is left alone
  const fine = readReply({ message: 'Done: the crown is now at 4, where it stays clear of the wrist.', options: [{ name: 'Your watch, revised', concept: 'x', design: { ...base, crownPosition: '4' } }], suggestions: [] }, base, '', ctx('crown at 4'));
  assert.match(fine.message, /^Done: the crown is now at 4, where it stays clear of the wrist\./);
  assert.ok(!fine.corrected);
});

test('the guard itself: sentences that contradict the design go, the engine’s list of what moved stays, once', () => {
  const base = normalize({ ...DEFAULT_DESIGN, caliber: 'miyota-8215' });
  const made = autofix({ ...base, caliber: 'eta-7001', caseDiameter: 36 }).design;
  const changes = [{ field: 'caliber', label: 'movement', from: 'Miyota 8215', to: 'ETA/Peseux 7001', asked: false }];
  const out = consistent({ inPlace: true, message: 'Done. The Miyota 8215 stays as it is.\n\nWhat had to move with it, and why. Movement: Miyota 8215 → ETA/Peseux 7001. Reason.', options: [{ design: made, changes }] }, base);
  assert.ok(!/stays as it is/.test(out.message));
  assert.equal((out.message.match(/Miyota 8215 → ETA\/Peseux 7001/g) ?? []).length, 1, 'listed once');
  const same = consistent({ inPlace: true, message: 'Done: a blue dial. The Miyota 8215 stays.', options: [{ design: { ...base, dialColor: '#1d3557' }, changes: [] }] }, base);
  assert.equal(same.message, 'Done: a blue dial. The Miyota 8215 stays.');
  // ideas at the side (not in place) are not touched
  const ideas = { message: 'Three ideas, one on a Sellita SW200-1.', options: [{ design: base }] };
  assert.equal(consistent(ideas, base).message, 'Three ideas, one on a Sellita SW200-1.');
});

test('a first sketch or a side idea never carries an open question: the recommended way is drawn and said', () => {
  const r = sketch({ brief: 'a steel watch with the crown at 12' });
  assert.ok(r.options.length >= 1);
  for (const o of r.options) assert.ok(isBuildable(o.design), `${o.name}: ${errors(o.design)}`);
  assert.ok(r.options.some((o) => o.design.crownPosition === '12' && o.design.crownTop !== 'open'));
  assert.ok(r.options.filter((o) => o.design.crownPosition === '12').every((o) => collisions(o.design).length === 0));
});

test('the model is told the same rules', () => {
  const text = instructions();
  assert.match(text, /crown at 12 sits exactly where the strap joins the case/i);
  for (const word of ['bullhead', 'pocket', 'hooded', 'recessed', 'sideways', 'crownTop', 'never change the movement']) assert.ok(text.includes(word), word);
});
