// Budget and preferences (public/js/budget.js): the best combination of parts and makes for one person,
// the look they chose preserved, the engine satisfied, and a reply that never contradicts its own numbers.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as B from '../public/js/budget.js';
import * as G from '../public/js/guide.js';
import { normalize, validate, autofix } from '../public/js/engine.js';
import { PRESETS, CALIBERS, CASE_MATERIALS, OPTIONS, isElectric } from '../public/js/catalog.js';
import { sketch } from '../public/js/designer.js';

const preset = (k, more = {}) => autofix(normalize({ ...normalize(), ...PRESETS[k].patch, ...more })).design;
const LOOKS = {
  steelDress: preset('dress', { caseMaterial: 'steel-316l', dialFinish: 'sunburst', dialColor: '#1c3a63', strap: 'calf', handColor: 'silver' }),
  goldDress: preset('dress'),
  diver: preset('dive'),
  chronograph: preset('chrono'),
  skeleton: autofix(normalize({ ...normalize(), dialFinish: 'skeleton', dateWindow: false, caliber: 'sellita-sw200-1', caseback: 'display', lume: 'none' })).design,
  jewellery: autofix(normalize({ ...normalize(), purpose: 'dress', caseDiameter: 32, caliber: 'peseux-7001', dateWindow: false, bezel: 'gemset', gem: 'diamond', gemSetting: 'bezel', dialFinish: 'mop', dialColor: '#f3efe4', lume: 'none', waterResistance: 30, crown: 'push-pull', strap: 'alligator', strapColor: '#6b2430', lugWidth: 16, caseMaterial: 'gold-white' })).design,
  rectangular: preset('salon'),
};
const errorsOf = (d) => validate(d).filter((i) => i.level === 'error').map((i) => i.id);
const person = (text) => B.readPerson(text);
const fitFor = (look, text) => { const p = person(text); return { p, r: B.optimise(LOOKS[look], { budget: p.budget, prefs: p.prefs }) }; };
const usd = (budget) => { const n = budget.about ?? budget.max ?? budget.min; return n * (G.USD_PER[budget.currency] ?? 1); };
const figures = (text) => [...String(text).matchAll(/[$€£₪]\s?([\d,]+)/g)].map((m) => Number(m[1].replace(/,/g, '')));

/** What every fit must satisfy, whatever the person and the look. */
function sound(look, text, { p, r }) {
  const base = LOOKS[look], where = `${look} | ${text}`;
  assert.ok(B.sameLook(base, r.design), `${where}: the look changed`);
  assert.deepEqual(errorsOf(r.design).filter((id) => !errorsOf(base).includes(id)), [], `${where}: the engine refuses it`);
  assert.equal(r.short.length, 3, `${where}: three short sentences`);
  for (const line of r.short) assert.ok(line.length <= 260, `${where}: a short sentence is long: ${line}`);
  assert.ok(r.detail.includes(`${G.money(r.estimate.low, r.estimate.currency)} to ${G.money(r.estimate.high, r.estimate.currency)}`), `${where}: the detail states the estimate`);
  const est = G.estimate(r.design);
  assert.deepEqual([r.usd.low, r.usd.high], [est.low, est.high], `${where}: the figures are the price model's own`);
  if (p.budget && !p.budget.unlimited && (p.budget.about ?? p.budget.max ?? p.budget.min) != null) {
    const aim = usd(p.budget), shown = p.budget.about ?? p.budget.max ?? p.budget.min;
    assert.equal(r.budget.amount, shown, `${where}: the budget is repeated as it was said`);
    if (p.budget.currency) assert.equal(r.estimate.currency, p.budget.currency, `${where}: the currency is kept as said`);
    const holds = est.low <= aim + 0.01 && est.high >= (p.budget.about ?? p.budget.min ?? p.budget.max) * (G.USD_PER[p.budget.currency] ?? 1) - 0.01;
    if (r.verdict === 'inside') { assert.ok(holds, `${where}: "inside" but the estimate does not hold the budget`); assert.ok(Math.sqrt(est.low * est.high) <= aim + 0.01, `${where}: the likely price is above the budget`); assert.equal(r.note, null); }
    else {
      assert.ok(r.note && r.short[0].includes(r.note) && r.detail.includes(r.note), `${where}: the reply must say plainly why the estimate does not sit on the budget`);
      assert.ok(r.note.includes(G.money(shown, r.estimate.currency)), `${where}: the plain sentence names the budget`);
    }
    if (r.verdict === 'tight') assert.ok(holds, `${where}: "tight" means the budget is still inside the estimate`);
    if (r.verdict === 'below') { assert.ok(est.low > aim, where); assert.ok(r.fullLookFrom > shown, `${where}: the full look cannot start below a budget it does not fit`); }
    if (r.verdict === 'above') assert.ok(est.high < aim, where);
    if (!holds) assert.ok(['below', 'above'].includes(r.verdict), `${where}: the estimate does not hold the budget and the verdict hides it`);
    // the promise "your full look starts at X" is kept: at X nothing has to give
    if (r.fullLookFrom != null) {
      assert.ok(r.detail.includes(G.money(r.fullLookFrom, r.estimate.currency)), `${where}: the full-look price is stated`);
      const again = B.optimise(base, { budget: { about: r.fullLookFrom, currency: r.estimate.currency }, prefs: p.prefs });
      assert.deepEqual(again.gave, [], `${where}: at the stated full-look price something still gives`);
      assert.notEqual(again.verdict, 'below', `${where}: at the stated full-look price it is still "cannot be made"`);
    }
    if (r.gave.length) assert.ok(r.fullLookFrom > shown, `${where}: something gave although the full look fits`);
    if (r.upgrade) { const e = G.estimate(r.upgrade.design); assert.ok(r.upgrade.add > 0 && Math.sqrt(e.low * e.high) <= aim + (r.upgrade.add * (G.USD_PER[r.estimate.currency] ?? 1)) + 0.01, `${where}: the upgrade costs more than the reply says`); }
  }
  if (r.saving) { const e = G.estimate(r.saving.design); assert.ok(r.saving.drop > 0 && e.low <= est.low && e.high <= est.high, `${where}: the saving saves nothing`); }
  return r;
}

// ---------- reading the person ----------
test('budget: amounts, ranges, ceilings, currencies and words are read as said', () => {
  const cases = [
    ['$300', { about: 300, currency: 'USD' }], ['under 2,000', { max: 2000 }], ['around 5k', { about: 5000 }], ['between 3 and 4 thousand', { min: 3000, max: 4000 }],
    ['₪10,000', { about: 10000, currency: 'ILS' }], ['€1500', { about: 1500, currency: 'EUR' }], ['£900', { about: 900, currency: 'GBP' }], ['my budget is 800', { about: 800 }],
    ['ten thousand dollars', { about: 10000, currency: 'USD' }], ['two grand', { about: 2000 }], ['fifteen hundred euros', { about: 1500, currency: 'EUR' }], ['a 40mm diver for 1200', { about: 1200 }],
    ['up to 12k', { max: 12000 }], ['not more than 900 pounds', { max: 900, currency: 'GBP' }], ['budget 2500 chf', { about: 2500, currency: 'CHF' }], ['i can spend 4000 shekels', { about: 4000, currency: 'ILS' }],
    ['150,000 dollars', { about: 150000, currency: 'USD' }], ['3-4k', { min: 3000, max: 4000 }],
  ];
  for (const [text, want] of cases) { const got = B.readBudget(text); assert.ok(got, text); for (const [k, v] of Object.entries(want)) assert.equal(got[k], v, `${text}: ${k}`); }
  assert.equal(B.readBudget('cheap').level, 1);
  for (const text of ['no limit', 'the best', 'the most expensive', 'top of the line', 'money is no object', 'highest quality everything', 'I want the best of everything', 'הכי יקר', 'הכי טוב', 'בלי הגבלת תקציב']) assert.equal(B.readBudget(text)?.top, true, text);
  assert.equal(B.readBudget('a 40 mm watch with a blue dial'), null);
  assert.equal(B.readBudget('18k gold case'), null);
  assert.equal(B.readBudget('what is the best strap for swimming?')?.top, undefined, 'a question about the best strap is not a wish for the best of everything');
  // a new amount ends "the best of everything", and picking a level card never replaces a budget
  assert.equal(B.mergeBudget(B.readBudget('the best of everything'), B.readBudget('under 3000')).top, undefined);
  assert.equal(B.readBudget('take the Heirloom level'), null);
});

test('budget: preferences are read from the person’s own words, with weights', () => {
  const has = (text, keys) => { const p = B.readPrefs(text); for (const k of keys) assert.ok(p[k] > 0, `${text}: ${k}`); return p; };
  has('I care about accuracy', ['accuracy']); has('I want to see the movement', ['seeMovement']); has('it must be thin, to go under a cuff', ['thin']);
  has('tough and water resistant, I swim with it', ['tough']); has('solid 18k gold', ['precious']); has('with diamonds', ['stones']); has('a good Swiss movement', ['grade', 'swiss']);
  has('hand finishing matters to me', ['handFinish']); has('low maintenance please', ['lowMaintenance']); has('lightweight', ['light']); has('I am allergic to nickel', ['hypoallergenic']);
  has('made in Japan', ['japan']); has('made in Germany', ['german']); has('a vintage look', ['vintage']); has('for a small wrist', ['smallWrist']); has('a wedding gift for my wife', ['wedding', 'gift', 'smallWrist']);
  has('for daily wear', ['daily']); has('for diving', ['diving']); has('a dress watch', ['dress']);
  assert.ok(B.readPrefs('accuracy is the most important thing').accuracy > B.readPrefs('I care about accuracy').accuracy, 'stress weighs more');
  assert.equal(B.readPrefs('I don’t care about accuracy').accuracy, 0, 'a dismissed preference weighs nothing');
  assert.equal(B.readPrefs('a light blue dial').light, undefined, 'a light blue dial is a colour');
  assert.deepEqual(B.readPrefs('make the hands red'), {});
  // unknown preferences are balanced: nothing precious is assumed
  const { W } = B.weightsOf({});
  assert.equal(W.precious, 0); assert.ok(W.overall > 0 && W.tough > 0 && W.grade > 0);
  assert.deepEqual(B.mergePrefs({ accuracy: 4 }, { accuracy: 0, thin: 4 }), { accuracy: 0, thin: 4 });
});

// ---------- the optimiser: 7 looks x 14 budgets, every one sound ----------
const BUDGETS = ['$150', '$300', 'my budget is 800', 'under 1,500 dollars', 'around 2500', '€3,000', '£4,500', '₪10,000', 'between 5 and 7 thousand', 'up to 12k', 'around $25,000', '60000 euros', '$150,000', 'budget 2000 chf'];
for (const look of Object.keys(LOOKS)) {
  test(`budget: ${look} is fitted soundly to ${BUDGETS.length} budgets from $150 to $150,000`, () => {
    let last = 0;
    for (const text of BUDGETS) sound(look, text, fitFor(look, text));
    // more money never buys a worse watch
    for (const n of [600, 1200, 2500, 5000, 10000, 40000]) { const r = B.optimise(LOOKS[look], { budget: { max: n } }); const m = Math.sqrt(r.usd.low * r.usd.high); assert.ok(m >= last - 0.01, `${look}: $${n} is fitted cheaper than a smaller budget`); last = m; }
  });
}

// ---------- preferences are visibly honoured ----------
test('budget: "I care about accuracy, $800" does not spend on a decorated mechanical movement', () => {
  const r = sound('steelDress', 'I care about accuracy, $800', fitFor('steelDress', 'I care about accuracy, $800'));
  assert.equal(r.design.movementDecor, 'plain');
  assert.ok(isElectric(CALIBERS[r.design.caliber]), 'the accurate, cheap answer is quartz');
  assert.match(r.short.join(' '), /quartz/);
  // with money to spare and a mechanical wish, accuracy is bought by regulation instead
  const rich = fitFor('steelDress', 'accuracy matters, but it must be mechanical, $4,000').r;
  assert.ok(!isElectric(CALIBERS[rich.design.caliber]) && rich.design.accuracy !== 'delivered');
});
test('budget: "I want to see the movement, $2,500" gets a display back and a decent-looking movement before any precious case', () => {
  for (const look of ['steelDress', 'diver']) {
    const { r } = fitFor(look, 'I want to see the movement, $2,500');
    if (look === 'steelDress') sound(look, 'I want to see the movement, $2,500', { p: person('I want to see the movement, $2,500'), r });
    if (look === 'steelDress') { assert.equal(r.design.caseback, 'display'); assert.equal(r.design.movementDecor, 'decorated'); assert.ok(!isElectric(CALIBERS[r.design.caliber])); assert.match(r.money.join(' '), /see the movement/); }
    assert.ok(!CASE_MATERIALS[r.design.caseMaterial].precious, 'no precious case was assumed');
  }
});
test('budget: each preference moves the money to its own part', () => {
  const at = (look, text) => fitFor(look, text).r;
  const plain = at('steelDress', '$3,000');
  assert.ok(!CASE_MATERIALS[plain.design.caseMaterial].precious, 'balanced never assumes precious metal');
  assert.match(plain.detail, /named no preferences/);
  // toughness: sapphire first, even on a small budget
  assert.equal(at('steelDress', 'tough, I am hard on my watches, $1,600').design.crystal, 'sapphire');
  assert.equal(at('diver', 'for daily wear, tough, $2,500').design.crystal, 'sapphire');
  // a high-grade Swiss movement before hand finishing
  const swiss = at('steelDress', 'a good Swiss movement matters most, $3,500');
  assert.equal(CALIBERS[swiss.design.caliber].origin, 'Switzerland'); assert.match(swiss.money[0], /Swiss|Sellita|Joux/);
  // hand finishing
  assert.notEqual(at('steelDress', 'I care about hand finishing, $4,000').design.quality, 'standard');
  // thin: the slim calibre, no thicker than the watch was
  const thin = at('steelDress', 'as thin as possible, $4,000');
  assert.ok(CALIBERS[thin.design.caliber].height <= CALIBERS[LOOKS.steelDress.caliber].height);
  // low maintenance keeps the cheap-to-service Japanese or quartz movement
  const easy = at('diver', 'low maintenance, $2,500');
  assert.ok(['Japan'].includes(CALIBERS[easy.design.caliber].origin) || isElectric(CALIBERS[easy.design.caliber]));
  // precious metal only when asked, and then in the look's own colour
  const gold = at('steelDress', 'solid precious metal, around $30,000');
  assert.ok(CASE_MATERIALS[gold.design.caseMaterial].precious && G.hueOf(gold.design) !== 'yellow');
  // stones: the grade of the stones rises before the rest
  const stones = at('jewellery', 'the diamonds matter most to me, $20,000');
  assert.equal(stones.design.gem, 'diamond'); assert.notEqual(stones.design.gemGrade, 'good');
  // Swiss made: a Swiss movement and Swiss casing where the look allows; said plainly where it does not
  const sw = at('steelDress', 'Swiss made, $6,000');
  assert.equal(CALIBERS[sw.design.caliber].origin, 'Switzerland'); assert.equal(sw.design.assembly, 'switzerland');
  const chrono = at('chronograph', 'Swiss made, $5,000');
  assert.equal(chrono.design.caliber, LOOKS.chronograph.caliber, 'the chronograph layout keeps its movement');
  assert.match(chrono.detail, /cannot be marked “Swiss made”/);
  // Japan
  assert.equal(CALIBERS[at('steelDress', 'made in Japan, $3,000').design.caliber].origin, 'Japan');
});
test('budget: a look that cannot be built for the budget is brought as close as it goes, and the reply says what gave and from what price it is whole', () => {
  const { r } = fitFor('goldDress', 'under $2,000');
  sound('goldDress', 'under $2,000', { p: person('under $2,000'), r });
  assert.ok(!CASE_MATERIALS[r.design.caseMaterial].precious && G.hueOf(r.design) === 'rose', 'the gold becomes its own colour over steel');
  assert.ok(r.gave.length >= 1 && /instead of solid 18K rose gold/.test(r.gave.join(' ')));
  assert.ok(r.fullLookFrom > 2000);
  // the person who asked for precious metal keeps it longest
  const kept = fitFor('goldDress', 'solid gold matters most, $9,000').r;
  assert.ok(CASE_MATERIALS[kept.design.caseMaterial].precious, 'stated precious metal is the last thing to give');
  // far below everything: never refused, never silent
  const tiny = fitFor('rectangular', '$150').r;
  assert.equal(tiny.verdict, 'below'); assert.match(tiny.short[0], /cannot be made for \$150/); assert.ok(tiny.further.length, 'what would lower it further is named, not done');
  assert.equal(tiny.design.caseShape, 'rectangular'); assert.equal(tiny.design.dialFinish, 'guilloche');
  // what gave comes back when the budget grows
  const back = B.optimise(tiny.design, { budget: { about: 40000 }, wish: tiny.wish });
  assert.ok(CASE_MATERIALS[back.design.caseMaterial].precious && !isElectric(CALIBERS[back.design.caliber]), 'a larger budget restores the gold and the mechanical movement');
});
test('budget: a budget far above the look says the rest buys nothing visible, and offers choices without assuming them', () => {
  const { r } = fitFor('steelDress', '$150,000');
  assert.equal(r.verdict, 'above'); assert.match(r.short[0], /would buy nothing you can see/);
  assert.ok(!CASE_MATERIALS[r.design.caseMaterial].precious && r.design.gem === 'none', 'nothing precious was assumed');
  assert.ok(r.offers.length >= 2 && /platinum/.test(r.offers.join(' ')) && /about \+\$/.test(r.offers[0]));
});

// ---------- the best of everything ----------
test('budget: "the best of everything" takes every part to its top grade, keeps the look, and explains whatever is not at the top', () => {
  for (const look of Object.keys(LOOKS)) {
    for (const text of ['the best of everything', 'I want the most expensive', 'הכי יקר']) {
      const p = person(text), r = B.optimise(LOOKS[look], { budget: p.budget, prefs: p.prefs });
      assert.equal(r.verdict, 'top', `${look}: ${text}`);
      assert.ok(B.sameLook(LOOKS[look], r.design), `${look}: the look changed`);
      assert.deepEqual(errorsOf(r.design).filter((id) => !errorsOf(LOOKS[look]).includes(id)), [], `${look}: the engine refuses it`);
      assert.ok(r.maxed, `${look}: a part is below its top grade without a reason`);
      for (const part of r.parts) assert.ok(part.top || (part.held && part.held.length > 10), `${look}: ${part.part} (${part.choice}) is not at the top and no reason is given`);
      // the highest quality score this look allows: no budget, however large, scores higher
      const rich = B.optimise(LOOKS[look], { budget: { max: 1e7 } });
      assert.ok(r.score >= rich.score - 1e-6, `${look}: top scores ${r.score}, a rich fit ${rich.score}`);
      const d = r.design, mech = !isElectric(CALIBERS[d.caliber]);
      assert.equal(d.quality, 'haute'); assert.equal(d.arCoating, 'both');
      if (LOOKS[look].crystal !== 'acrylic') assert.equal(d.crystal, 'sapphire');
      if (mech && CALIBERS[d.caliber].origin === 'Switzerland') assert.equal(d.accuracy, 'chronometer');
      if (['steel', 'white', 'yellow', 'rose'].includes(G.hueOf(LOOKS[look]))) { assert.ok(CASE_MATERIALS[d.caseMaterial].precious, `${look}: precious metal in the look's colour`); assert.equal(G.hueOf(d) === 'white' || G.hueOf(d) === G.hueOf(LOOKS[look]), true); assert.equal(d.hallmark, 'assay'); }
      if (d.gem !== 'none') { assert.equal(d.gem, 'diamond'); assert.equal(d.gemGrade, 'top'); }
      assert.match(r.detail, /Part by part:/); assert.ok(r.stepDowns.length <= 2);
    }
  }
  const steel = B.optimise(LOOKS.steelDress, { budget: B.readBudget('money is no object') });
  assert.equal(steel.design.caseMaterial, 'platinum'); assert.match(steel.short.join(' '), /platinum is dense/, 'the heavier case is said');
  assert.equal(steel.design.caseback, 'display'); assert.equal(steel.design.strapMake, 'hand');
  // a titanium field watch stays titanium, with the reason
  const field = B.optimise(preset('field'), { budget: { top: true, unlimited: true } });
  assert.equal(field.design.caseMaterial, 'titanium-5'); assert.match(field.detail, /titanium is the look/);
  // a diver keeps its solid back, with the reason
  // a 300 m diver keeps its solid back, and the reason is the engine's own
  const diver = B.optimise(preset('dive', { waterResistance: 300 }), { budget: { top: true, unlimited: true } });
  assert.equal(diver.design.caseback, 'solid'); assert.match(diver.detail, /Back: solid back\..*Not higher because a sapphire back at 300 m/);
});

// ---------- three levels ----------
test('budget: three levels are the same look fitted to three budgets around the person’s own, never three watches', () => {
  for (const look of Object.keys(LOOKS)) for (const budget of [null, { about: 2500 }, { max: 900, currency: 'EUR' }, { about: 20000 }]) {
    const levels = B.threeLevels(LOOKS[look], { budget });
    assert.ok(levels.length >= 2 && levels.length <= 3, `${look}: ${levels.length} levels`);
    for (const [i, t] of levels.entries()) {
      assert.ok(B.sameLook(LOOKS[look], t.design), `${look}: level ${t.label} is another watch`);
      assert.deepEqual(errorsOf(t.design).filter((id) => !errorsOf(LOOKS[look]).includes(id)), []);
      assert.ok(t.line.length > 10 && t.line.length < 200, 'each level has its one-line difference');
      if (i) { assert.ok(t.estimate.low >= levels[i - 1].estimate.low && t.estimate.high >= levels[i - 1].estimate.high, `${look}: levels rise in price`); assert.ok(!G.sameDesign(t.design, levels[i - 1].design)); }
      if (budget?.currency) assert.equal(t.estimate.currency, budget.currency);
    }
    if (budget?.about === 2500 && look === 'steelDress') { const mine = levels.find((t) => t.yours); assert.ok(mine, 'one level is the person’s own budget'); assert.equal(mine.budget.amount, 2500); assert.ok(mine.estimate.low <= 2500 && mine.estimate.high >= 2500); }
  }
});

// ---------- honesty: 200 random budget/design pairs ----------
function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; }; }
test('budget: for 200 random budget and design pairs the reply never contradicts its own numbers', () => {
  const rand = rng(20261225), pick = (list) => list[Math.floor(rand() * list.length)];
  const phrase = [(n, c) => `${c}${n}`, (n, c) => `under ${c}${n.toLocaleString('en-US')}`, (n, c) => `around ${c}${n}`, (n, c) => `my budget is ${c}${n}`, (n, c) => `between ${c}${Math.round(n * 0.7)} and ${c}${n}`, (n, c) => `no more than ${c}${n}`];
  const prefsList = ['', '', 'I care about accuracy', 'I want to see the movement', 'tough, for daily wear', 'hand finishing matters', 'Swiss made', 'solid gold', 'low maintenance', 'as thin as possible', 'the diamonds matter', 'made in Japan, lightweight'];
  let checked = 0, verdicts = {};
  for (let i = 0; i < 200; i++) {
    const wild = { caseShape: pick(Object.keys(OPTIONS.caseShape)), caseDiameter: 30 + Math.floor(rand() * 16), caliber: pick(Object.keys(CALIBERS)), caseMaterial: pick(Object.keys(CASE_MATERIALS)), dialFinish: pick(Object.keys(OPTIONS.dialFinish)), strap: pick(Object.keys(OPTIONS.strap)),
      quality: pick(['standard', 'fine', 'haute']), crystal: pick(['sapphire', 'mineral', 'acrylic']), caseback: pick(['solid', 'display']), waterResistance: pick([30, 50, 100, 200]), gem: pick(['none', 'none', 'diamond', 'lab-diamond', 'ruby']), bezel: pick(['smooth', 'smooth', 'gemset', 'dive', 'fluted']),
      handColor: pick(['silver', 'blued', 'gold']), coating: pick(['none', 'none', 'pvd-gold', 'dlc-black']), engravingMotif: pick(['none', 'none', 'scroll']), dateWindow: rand() < 0.5, purpose: pick(['everyday', 'dress', 'field']) };
    const design = autofix(normalize({ ...normalize(), ...wild })).design;
    if (errorsOf(design).length) continue;
    const sym = pick(['$', '$', '€', '£', '₪']), amount = Math.round(Math.exp(Math.log(150) + rand() * Math.log(1000)) / 10) * 10 * (sym === '₪' ? 3 : 1);
    const text = `${pick(phrase)(amount, sym)}. ${pick(prefsList)}`;
    LOOKS.random = design;
    const out = fitFor('random', text);
    const r = sound('random', `#${i} ${text}`, out);
    verdicts[r.verdict] = (verdicts[r.verdict] ?? 0) + 1; checked++;
    // every sum of money in the three short sentences is one the result itself holds
    const known = new Set([r.estimate.low, r.estimate.high, r.budget.amount, r.fullLookFrom, r.comfortable, r.upgrade?.add, r.saving?.drop, out.p.budget.min, out.p.budget.max].filter((n) => n != null));
    for (const n of figures(r.short.join(' '))) assert.ok(known.has(n), `#${i} ${text}: the reply names ${n}, which is none of its own figures (${[...known].join(', ')})`);
    // "starts at" is never a price at or below the budget the reply calls too small
    if (/cannot be made for/.test(r.short[0])) assert.ok(r.fullLookFrom > r.budget.amount && r.estimate.low > r.budget.amount);
    if (/sits inside/.test(r.detail)) assert.ok(r.estimate.low <= r.budget.amount && r.estimate.high >= (out.p.budget.about ?? out.p.budget.min ?? r.budget.amount), `#${i}: says inside, and is not`);
  }
  delete LOOKS.random;
  assert.ok(checked >= 180, `only ${checked} pairs were buildable`);
  assert.ok(verdicts.inside > 20 && verdicts.below > 5 && (verdicts.above ?? 0) + (verdicts.tight ?? 0) > 5, `the pairs cover the edges: ${JSON.stringify(verdicts)}`);
});

// ---------- the conversation: the offline reader ends with the optimiser deciding the parts ----------
function talk(lines) {
  let state, current = null; const out = [];
  for (const brief of lines) {
    const r = sketch({ brief, current, state, history: state ? undefined : [] });
    state = r.state;
    if (r.options?.[0] && (r.inPlace || !current)) current = r.options[0].design;
    out.push({ brief, r, current });
  }
  return out;
}
const holdsOrSays = (turn) => {
  const { r } = turn, b = r.state.budget;
  if (!b || !r.estimate || (b.about ?? b.max ?? b.min) == null) return true;
  const n = b.about ?? b.max ?? b.min, inside = r.estimate.low <= n && r.estimate.high >= (b.about ?? b.min ?? b.max);
  return inside || /budget|cannot be made for|well under|bottom of what/i.test(`${r.message} ${r.detail ?? ''}`);
};
test('budget: in conversation a stated budget is echoed as said, and the estimate holds it or the reply says why', () => {
  const t = talk(['a steel dress watch with a blue dial', 'my budget is $300']);
  assert.equal(t[1].r.budget.amount, 300, '"$300" is shown as $300, never as "$225 to $345"');
  assert.equal(t[1].r.budget.low, undefined);
  assert.match(t[1].r.message, /cannot be made for \$300/);
  const from = Number(t[1].r.message.match(/starts at about \$([\d,]+)/)[1].replace(/,/g, ''));
  assert.ok(from > 300 && t[1].r.estimate.low > 300, 'the reply does not promise a version at a price above the budget without saying so');
  assert.match(t[1].r.detail, /What had to give/);
  // every turn of several conversations
  const convs = [
    ['a diver, under $1,500', 'make the dial green', 'add a date', 'cheaper'],
    ['a gold dress watch for €2,000', 'solid gold', 'my budget is 30000 euros'],
    ['a chronograph', 'my budget is ₪6,000', 'I want to see the movement', 'show it at three levels'],
    ['a skeleton watch around 4k', 'more premium', 'under 2000'],
    ['a rectangular art deco watch, £900', 'I care about accuracy'],
    ['a field watch', 'the best of everything', 'under $3,000'],
  ];
  for (const lines of convs) for (const turn of talk(lines)) {
    assert.ok(holdsOrSays(turn), `“${turn.brief}”: estimate ${JSON.stringify(turn.r.estimate)} beside budget ${JSON.stringify(turn.r.budget)} with no word about it: ${turn.r.message}`);
    assert.ok((turn.r.message.match(/[.!?](\s|$)/g) ?? []).length <= 4, `“${turn.brief}”: the reply is long: ${turn.r.message}`);
  }
});
test('budget: in conversation the look is kept, the reasons are under Details, and what gave comes back', () => {
  const t = talk(['a steel dress watch with a blue dial', 'my budget is $300', 'my budget is $4,000', 'I want to see the movement', 'the best of everything']);
  const first = t[0].current;
  for (const turn of t.slice(1)) assert.ok(B.sameLook(first, turn.current), `“${turn.brief}” changed the look`);
  assert.match(t[2].r.detail, /Where your money goes:/);
  assert.ok(!isElectric(CALIBERS[t[2].current.caliber]), 'the mechanical movement is back at $4,000');
  assert.equal(t[3].current.caseback, 'display');
  assert.match(t[4].r.message, /Top grade of every part/); assert.equal(t[4].current.quality, 'haute');
  // three levels: the same look, three budgets
  const lv = talk(['a steel dress watch with a blue dial', 'my budget is 2500 dollars', 'show it at three levels'])[2].r;
  assert.ok(lv.options.length >= 2); for (const o of lv.options) assert.ok(B.sameLook(first, o.design), 'a level is another watch');
  // a first brief with a budget: every idea is fitted, and the reply says so
  const brief = talk(['a diver for daily wear, under $1,500'])[0].r;
  assert.match(`${brief.message} ${brief.detail}`, /\$1,500/);
});
