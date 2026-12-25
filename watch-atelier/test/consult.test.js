// The consultant (public/js/consult.js): the watch is drawn first, then ONE next question, the open decision
// that matters most for this watch and person, with tappable answers that each say what they cost or change.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../public/js/consult.js';
import * as B from '../public/js/budget.js';
import { sketch, guidedReply, instructions } from '../public/js/designer.js';
import { normalize, validate } from '../public/js/engine.js';
import { CALIBERS, CASE_MATERIALS, isElectric } from '../public/js/catalog.js';

const errorsOf = (d) => validate(d).filter((i) => i.level === 'error').map((i) => i.id);
/** A conversation: say(text) or say(n) to tap the n-th chip (0-based; -2 is "You choose for me", -1 is "Skip"). */
function conversation() {
  let state, current = null, last = null;
  const say = (what) => {
    const brief = typeof what === 'number' ? last.suggestions.at(what) : what;
    const before = current;
    const r = sketch({ brief, current, state, history: state ? undefined : [] });
    state = r.state;
    if (r.options?.[0] && (r.inPlace || !current)) current = r.options[0].design;
    last = r;
    return { r, brief, before, after: current };
  };
  return { say, get current() { return current; }, get state() { return state; } };
}
const changed = (a, b) => { const x = normalize(a), y = normalize(b); return Object.keys(x).filter((k) => JSON.stringify(x[k]) !== JSON.stringify(y[k])); };
// the fields each decision may touch: its own, and what physics drags along (a thicker case, a crown that screws down ...)
const MAY = {
  metal: ['caseMaterial', 'coating', 'customWork', 'hallmark', 'buckleMetal'], stones: ['gem', 'gemCertificate', 'gemGrade'], budget: null, who: [],
  size: ['caseDiameter', 'wrist', 'lugWidth', 'lugLength', 'gemSize'], movement: ['caliber', 'dateWindow', 'accuracy', 'movementDecor', 'caseback', 'datePosition', 'handStyle', 'handLume'],
  functions: ['caliber', 'dateWindow', 'datePosition', 'accuracy', 'movementDecor', 'dialLayout', 'caseDiameter'], water: ['waterResistance', 'crown', 'caseback', 'crownGuards'], back: ['caseback', 'movementDecor'],
  strap: ['strap', 'clasp', 'strapMake', 'leatherGrade', 'strapLining', 'stitching'], glass: ['crystal', 'arCoating', 'crystalShape'], finishing: ['quality'], lume: ['lume', 'lumeGrade', 'handLume', 'lumeDial'],
};

const BRIEFS = [
  ['a gold dress watch', 'metal'], ['a diver', 'budget'], ['a watch for my wife', 'size'], ['a chronograph', 'budget'], ['a skeleton watch', 'budget'], ['a $500 daily watch', 'movement'],
  ['the best of everything', 'size'], ['a gift for a 60th birthday', 'size'], ['a tiny jewellery watch with diamonds', 'stones'], ['a rectangular art-deco watch', 'budget'], ["a pilot's watch", 'budget'], ['surprise me', 'budget'],
];

for (const [brief, firstId] of BRIEFS) {
  test(`consult: “${brief}” is drawn first, then one question at a time, to “Your watch, decided”`, () => {
    const c = conversation();
    let { r } = c.say(brief);
    // the watch is drawn on the first turn, and exactly one question with choices follows
    assert.ok(r.options.length >= 1 && r.options.every((o) => errorsOf(o.design).length === 0), 'the watch is drawn at once');
    assert.ok(r.question, 'a question follows the drawing');
    assert.equal(r.question.id, firstId, 'the most important open decision for this watch comes first');
    assert.equal((r.question.text.match(/\?/g) ?? []).length, 1, 'one question');
    assert.ok(!/\?/.test(r.message), 'the reply itself asks nothing more');
    // it is the most important open decision by the consultant's own ordering
    const fresh = { budget: r.state.budget, prefs: r.state.prefs, wrist: r.state.wrist, consult: { ...r.state.consult, asked: [], pending: null } };
    assert.equal(C.openDecisions(r.options[0].design, fresh)[0].id, r.question.id);
    const asked = [];
    let turns = 1;
    while (r.question) {
      const q = r.question;
      assert.ok(!asked.includes(q.id), `“${q.id}” is asked twice`);
      asked.push(q.id);
      assert.ok(q.answers.length >= 2 && q.answers.length <= 5, `${q.id}: two to five answers`);
      assert.deepEqual(r.suggestions.slice(-2), ['You choose for me', 'Skip']);
      assert.equal(r.suggestions.length, q.answers.length + 2);
      for (const a of q.answers) assert.ok(a.label.length <= 40 && a.note && a.note.length <= 120, `${q.id}: “${a.label}” says its consequence in a few words: ${a.note}`);
      // tap the answer that changes most: the last real one
      const pick = q.answers.length - 1, step = c.say(pick);
      turns += 1;
      assert.deepEqual(errorsOf(step.after), [], `${q.id}: the answer builds`);
      if (MAY[q.id]) { const stray = changed(step.before, step.after).filter((k) => !MAY[q.id].includes(k)); assert.deepEqual(stray, [], `${q.id}: the answer “${step.brief}” changed something else`); }
      else assert.ok(B.sameLook(step.before, step.after), 'a budget answer keeps the look');
      assert.ok((step.r.message.match(/[.!?](\s|$)/g) ?? []).length <= 4, `short: ${step.r.message}`);
      r = step.r;
      assert.ok(turns <= 8, 'the questions end');
    }
    assert.ok(r.decided, 'after the last open decision: “Your watch, decided”');
    assert.match(r.message, /Your watch, decided: /);
    assert.match(r.detail, /- Case: .*\n- Movement: .*\n- Functions: /);
    assert.match(r.detail, /Rough estimate: \$[\d,]+ to \$[\d,]+/);
    assert.match(r.detail, /Still my choice|Every part is your own choice/);
    assert.ok(turns <= 7, `${turns} turns to decided`);
    assert.ok(asked.length >= 3, 'the decisions that matter were asked');
    // nothing is asked again afterwards
    const later = c.say('make the dial green').r;
    assert.equal(later.question, undefined);
  });
}

test('consult: gold is never assumed solid; the question says what each gold means and what it costs', () => {
  const c = conversation(), { r } = c.say('a gold dress watch');
  assert.ok(!CASE_MATERIALS[r.options[0].design.caseMaterial].precious, 'drawn as the colour, not as solid gold');
  assert.match(r.question.text, /^Gold can mean (two|three) things: solid 18K.* or gold-coloured steel, which looks the same and costs far less\. Which\?$/);
  const [solid, , steel] = r.question.answers;
  assert.match(solid.note, /^about \+\$[\d,]+, heaviest, \d+ g$/);
  assert.match(steel.note, /^as drawn/);
  const a = c.say(0);
  assert.equal(a.after.caseMaterial, 'gold-yellow'); assert.equal(a.after.coating, 'none');
  assert.match(a.r.message, /^Done: solid 18K gold\. Now roughly \$[\d,]+ to \$[\d,]+ \(it was /);
  // a later budget never takes the person's own gold away without saying so
  assert.equal(a.r.question.id, 'budget');
  const b = c.say(0);
  assert.ok(CASE_MATERIALS[b.after.caseMaterial].precious, 'their own choice of metal is kept through the fit');
});

test('consult: “you choose for me” hands the decision to the optimiser with a one-line reason; “skip” leaves it open as my choice', () => {
  const c = conversation(); c.say('a gold dress watch');
  const chose = c.say(-2);
  assert.match(chose.r.message, /^My choice: gold-coloured steel, because it looks the same on the wrist and leaves the money for the movement and the finishing\./);
  assert.deepEqual(changed(chose.before, chose.after), []);
  const skipped = c.say('skip');
  assert.match(skipped.r.message, /^Skipped: the budget stays as drawn, and stays my choice\./);
  assert.equal(skipped.r.state.budget ?? null, null);
  assert.ok(skipped.r.question && !['metal', 'budget'].includes(skipped.r.question.id));
  // with a budget that reaches it, the optimiser chooses solid gold, and says why
  const rich = conversation(); rich.say('a gold dress watch, my budget is $40,000');
  const pick = rich.say('you choose');
  assert.match(pick.r.message, /^My choice: solid 18k gold, because your budget reaches it/);
  assert.equal(pick.after.caseMaterial, 'gold-yellow');
});

test('consult: free text answers as well as a tap, and an answer in the person’s own words keeps the questions coming', () => {
  const c = conversation(); c.say('a gold dress watch');
  const typed = c.say('14k');
  assert.equal(typed.after.caseMaterial, 'gold-14k');
  assert.equal(typed.r.question.id, 'budget');
  const budget = c.say('around $9,000');
  assert.equal(budget.r.state.budget.about, 9000);
  assert.ok(budget.r.question && budget.r.question.id !== 'budget', 'a budget in their own words answers the budget question');
  const m = c.say('battery');
  assert.ok(isElectric(CALIBERS[m.after.caliber]));
  const s = c.say('the first one');
  assert.equal(s.r.state.wrist, 15);
  // a tapped chip carries its price note: the note is never read as a budget
  const d = conversation(); d.say('a gold dress watch');
  const tap = d.say(0);
  assert.equal(tap.r.state.budget ?? null, null, '“about +$7,500” on a chip is not a budget');
});

test('consult: another request breaks the chain without nagging; “what else should I decide?” takes it up; “stop asking” ends it', () => {
  const c = conversation(); c.say('a diver');
  const other = c.say('make the dial green');
  assert.equal(other.r.question, undefined, 'no question after an unrelated request');
  assert.equal(other.r.suggestions[0], 'What else should I decide?');
  const again = c.say('make the hands orange');
  assert.ok(!again.r.suggestions.includes('What else should I decide?'), 'offered once');
  const back = c.say('What else should I decide?');
  assert.ok(back.r.question && back.r.question.id !== 'budget', 'the next open decision, never the one already asked');
  const stop = c.say('stop asking');
  assert.equal(stop.r.question, undefined);
  assert.match(stop.r.message, /^No more questions: I decide the rest\. Your watch, decided: /);
  assert.match(stop.r.detail, /\(my choice\)/);
  for (const text of [0, 'a brown strap', 'my budget is $3,000']) assert.equal(c.say(text).r.question, undefined, 'stopped means stopped');
  // “just design it” on the first brief: the watch is drawn and nothing is asked
  const d = conversation(); d.say('a diver');
  assert.equal(d.say('just design it').r.question, undefined);
});

test('consult: what the person already said is never asked; the budget settles what it can', () => {
  const said = conversation().say('an automatic steel diver with a date for swimming, 40 mm, under $2,000').r;
  assert.ok(!said.question || !['metal', 'movement', 'functions', 'size', 'budget', 'water'].includes(said.question.id), `asked “${said.question?.id}” although it was said`);
  // with a budget, glass, finishing and plain-metal questions are the optimiser's
  const st = { budget: { about: 3000 }, prefs: {}, consult: { all: true } };
  const open = C.openDecisions(normalize(), st).map((o) => o.id);
  for (const id of ['glass', 'finishing', 'budget']) assert.ok(!open.includes(id), id);
  // stones are asked about only when the watch carries them, and first
  assert.ok(!C.openDecisions(normalize(), { consult: {} }).some((o) => o.id === 'stones'));
  assert.equal(C.openDecisions(normalize({ bezel: 'gemset', gem: 'diamond' }), { consult: {} })[0].id, 'stones');
  // every answer offered is one the engine accepts
  for (const id of C.DECISION_IDS) { const q = C.questionFor(id, normalize(), { consult: {} }); for (const a of q?.answers ?? []) if (a.design) assert.deepEqual(errorsOf(a.design), [], `${id}: ${a.label}`); }
});

test('consult: “ask me everything” starts the full walkthrough, part by part, and the one-question chain steps aside', () => {
  const c = conversation(); c.say('a diver');
  const all = c.say('ask me everything').r;
  assert.ok(all.component || /part 1 of|Step 1|first/i.test(`${all.message} ${all.detail ?? ''}`), `the build walkthrough starts: ${all.message}`);
  assert.equal(all.question, undefined);
});

test('consult: Hebrew in, Hebrew questions and answers out', () => {
  const c = conversation(), { r } = c.say('שעון זהב אלגנטי');
  assert.equal(r.question.id, 'metal');
  assert.match(r.question.text, /^זהב יכול להיות/);
  assert.deepEqual(r.suggestions.slice(-2), ['תבחר בשבילי', 'דלג']);
  const a = c.say(0);
  assert.equal(a.after.caseMaterial, 'gold-yellow');
  assert.match(a.r.message, /^בוצע: זהב 18 קראט מלא\./);
  assert.match(a.r.question.text, /תקציב/);
  assert.equal(c.say('תבחר בשבילי').r.question.id !== 'budget', true);
});

test('consult: the server path answers the consultant’s question with the engine, and the model is told who owns what', () => {
  const first = sketch({ brief: 'a gold dress watch', history: [] });
  const out = guidedReply({ brief: first.suggestions[0], current: first.options[0].design, state: first.state });
  assert.ok(out, 'no model call is needed for an answer');
  assert.equal(out.options[0].design.caseMaterial, 'gold-yellow');
  assert.equal(out.question.id, 'budget');
  assert.equal(guidedReply({ brief: 'make the dial green', current: first.options[0].design, state: first.state }), null, 'any other request goes to the model');
  assert.match(instructions(), /You propose the look; the site decides the make\./);
  assert.match(instructions(), /"nextQuestion"/);
});
