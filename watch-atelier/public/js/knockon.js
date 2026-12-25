// Knock-on effects in the conversation. The engine (consequences.js) knows where two parts meet; this module decides
// what the designer says about it, for the offline reader and for a model's reply alike:
//   - a request that runs into an interaction with several ways out is not "Done": the watch stays as it was, the reply
//     says in one sentence what the request runs into, the ways out are drawn as cards in Ideas, and one question is asked;
//   - "you choose" takes the way a watchmaker would recommend and says what moved;
//   - after any change, at most one soft interaction is mentioned, with one suggestion;
//   - the words of a reply never name a movement or a crown position that the resulting design does not have.
// designer.js passes its own helpers in as `T` ({ changesBetween, reasons, describeChanges }).
import { normalize, derive, validate, autofix, openQuestions, waysOf, settle } from './engine.js';
import { CALIBERS, OPTIONS } from './catalog.js';
import { turnNote, topPatch } from './consequences.js';
import * as G from './guide.js';

const cap = (t) => `${t.charAt(0).toUpperCase()}${t.slice(1)}`;
const low = (t) => (/^[A-Z][a-z]/.test(t) ? `${t.charAt(0).toLowerCase()}${t.slice(1)}` : t);
const NUMBER = ['no', 'one', 'two', 'three', 'four', 'five'];
const listed = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} or ${names.at(-1)}`);
const SHOWN = 4; // at most four ways are drawn at once
const same = (a, b) => JSON.stringify(normalize(a)) === JSON.stringify(normalize(b));

/** What the client's words ask of the crown and the dial turn, read against their watch: a patch, possibly empty. */
export function knockWish(words, base) {
  const w = String(words ?? '').toLowerCase(), d = normalize(base ?? {});
  if (/\b(no|not|without|remove|lose)\b[^.]{0,20}\b(bullhead|bow|hood|sideways)/.test(w)) return {};
  let p = {};
  if (/\bbullhead\b/.test(w)) p = topPatch('bullhead', d);
  else if (/pocket[- ]?watch (style|look|crown|way)|crown with (a|its) bow|\bonion crown (and|with) (a )?bow/.test(w)) p = topPatch('pocket', d);
  else if (/\bhooded (lugs?|crown|case)\b/.test(w)) p = topPatch('hooded', d);
  else if (/\b(recessed|flush|sunk(en)?|hidden) crown\b|crown (let|set|sunk) into/.test(w)) p = topPatch('recessed', d);
  else if (/sideways dial|driver.?s? (dial|watch|style)|driving watch|(turn|rotate) the (dial|whole dial)( and movement)? (a quarter|90|ninety|sideways)/.test(w)) p = { crownPosition: ['3', '9'].includes(d.crownPosition) ? d.crownPosition : '3', crownTop: 'open', dialTurn: 'sideways' };
  else if (/upright dial|dial (the )?right way up|turn the dial back/.test(w)) p = { dialTurn: 'upright' };
  else if (/crown (at|to|on) (1[:.]30|half past one|one[- ]thirty)/.test(w)) p = { crownPosition: '1.5' };
  else if (/crown (at|to|on) 10[:.]30/.test(w)) p = { crownPosition: '10.5' };
  else if (/crown (at|to|on) (2|two)\b(?![:.]\d)/.test(w)) p = { crownPosition: '2' };
  else if (/crown (at|to|on) (10|ten)\b(?![:.]\d)/.test(w)) p = { crownPosition: '10' };
  else if (/crown (back )?(at|to|on) (3|three)\b(?![:.]\d)|crown (back )?(on|to) the (right|side)\b|(keep|leave) the crown (where|as) it (is|was)/.test(w) && d.crownPosition !== '3') p = { crownPosition: '3', dialTurn: 'upright' };
  const sizes = Object.keys(OPTIONS.crownSize), at = sizes.indexOf(d.crownSize);
  if (/\boversi[sz]ed? crown|\b(huge|giant|enormous|massive) crown|crown (much|far|a lot) (bigger|larger)|(much|far|a lot) (bigger|larger) crown/.test(w)) p = { ...p, crownSize: 'oversize' };
  else if (/\b(bigger|larger|chunkier|fatter|beefier) crown|crown (is |should be |to be )?(a (bit|little|touch) |even |still |slightly )?(bigger|larger|chunkier)|(big|large) crown|crown bigger/.test(w)) p = { ...p, crownSize: sizes[Math.min(sizes.length - 1, at + 1)] };
  else if (/\b(smaller|slimmer|daintier|more discreet) crown|crown (is |should be |to be )?(a (bit|little|touch) |even |still |slightly )?smaller|small crown|crown smaller/.test(w)) p = { ...p, crownSize: sizes[Math.max(0, at - 1)] };
  return p;
}

const WAY_WORDS = {
  bullhead: /bull ?head|longer (upper |top )?lugs/, pocket: /pocket|\bbow\b|wire loop/, hooded: /\bhood/, recessed: /recess|flush|sunk|let into/, sideways: /sideways|driver|turn(ed)? (the )?dial|dial turn/,
  offset: /crown at (1[:.]30|2|10)\b|(1[:.]30|\b2\b|\btwo\b|\b10\b) o.?clock|clear of the lug|\boffset\b|nothing else chang/,
};
const CHOOSE = /\byou (choose|decide|pick)\b|\byour (choice|call|pick|recommendation)\b|\bwhat(ever)? (do )?you (recommend|think|suggest|prefer)|\b(the )?(recommended|best|usual) (one|way)\b|surprise me|i (do not|don.?t) (mind|know|care)|\beither\b|up to you|choose for me/;
const OTHERS = /other ways|more ways|what else|other (options|ideas|choices)|show (me )?(the )?(rest|others)|anything else/;
const LEAVE = /\b(never ?mind|forget it|leave it|keep it (as|where)|stay as|cancel|none of (them|these)|no change|as it (is|was))\b|(keep|leave) the crown/;
const ORDINAL = [/\b(first|1st|option (1|one)|number (1|one))\b|^(1|one)$/, /\b(second|2nd|option (2|two)|number (2|two))\b|^(2|two)$/, /\b(third|3rd|option (3|three)|number (3|three))\b|^(3|three)$/, /\b(fourth|4th|last|option (4|four)|number (4|four))\b|^(4|four)$/];

/** Which of the offered ways the words pick: { way, chose } or { others: true } or { leave: true } or null. */
function pickWay(words, ways, shown) {
  const w = String(words ?? '').toLowerCase().trim();
  if (!w) return null;
  const named = ways.find((way) => WAY_WORDS[way.id]?.test(w) || w.includes(way.name.toLowerCase()) || (w.length > 3 && way.name.toLowerCase().includes(w)));
  if (named) return { way: named };
  const nth = ORDINAL.findIndex((re) => re.test(w));
  if (nth >= 0 && shown[nth]) return { way: shown[nth] };
  if (CHOOSE.test(w)) return { way: ways[0], chose: true };
  if (OTHERS.test(w)) return { others: true };
  if (LEAVE.test(w)) return { leave: true };
  return null;
}

function card(way, base, wishKeys, currency, T) {
  const x = derive(way.design);
  const price = G.deltaText(G.deltaOf(G.estimate(base), G.estimate(way.design), currency));
  const longer = x.topExtra >= 1 ? `The upper lugs are ${x.topExtra} mm longer, so it measures ${x.overallLength} mm from tip to tip.` : '';
  const turn = turnNote(way.design, x.caliber);
  const keys = [...new Set([...wishKeys, ...Object.keys(way.patch)])];
  return {
    name: way.name, story: way.why, concept: [way.why, way.also].filter(Boolean).join(' '),
    why: [way.why, way.also, longer, turn, `Price: ${price}.`].filter(Boolean), design: way.design, adjusted: way.applied.map((a) => a.message),
    changes: T.changesBetween(base, way.design, keys, way.applied), estimate: G.priced(G.estimate(way.design), currency), fit: G.fitOf(way.design), way: way.id, price: `Price: ${price.replace(/ in price$/, '')}`,
  };
}

const MOVEMENT_WORDS = /movement|calib|automatic|self[- ]wind|hand[- ]w(ound|ind)|manual|quartz|battery|mechanical|chronograph|sellita|\beta\b|miyota|seiko|swiss|japan/;
/** Options nobody is there to be asked about (first sketches, side ideas) take the recommended way, and say so. */
export function settleOthers(out, ctx, T) {
  (out.options ?? []).forEach((o, i) => {
    if (out.inPlace && i === 0) return;
    if (!o?.design || !openQuestions(o.design).length) return;
    const s = settle(o.design);
    o.design = s.design;
    o.adjusted = [...(o.adjusted ?? []), ...s.chosen.map(({ issue, way }) => `${issue.message} I chose ${low(way.name)}: ${low(way.why)}`)];
    o.why = T.reasons(s.design);
    if (o.changes && ctx.base) o.changes = T.changesBetween(ctx.base, s.design, o.changes.filter((c) => c.asked).map((c) => c.field));
  });
  return out;
}

/** The question itself: what the request runs into, the ways drawn as cards, one short question. */
function question(issue, ways, { base, held, wish, st, currency, others = false, did = '' }, T) {
  const shown = ways.slice(0, SHOWN);
  const wishKeys = Object.keys(wish);
  const cards = shown.map((way) => card(way, held, wishKeys, currency, T));
  const names = shown.map((w) => low(w.name));
  const more = ways.length > shown.length;
  st.knock = { rule: issue.id, wish, shown: shown.map((w) => w.id), rest: ways.slice(SHOWN).map((w) => w.id) };
  const lead = others ? `${cap(NUMBER[shown.length])} more way${shown.length > 1 ? 's' : ''}, drawn in Ideas: ${listed(names)}.`
    : `${issue.message} ${cap(NUMBER[shown.length])} ways to do it are drawn in Ideas: ${listed(names)}.`;
  const message = [did, lead, issue.ask].filter(Boolean).join(' ');
  const detail = [issue.message, ...cards.map((c) => `${c.name}. ${c.why.join(' ')}`), `Nothing is changed until you choose: tap a card to try it on your watch, or tell me which. Say “you choose” and I take the first, ${low(shown[0].name)}.`].join('\n\n');
  return { message, detail, cards, suggestions: ['You choose', ...(more ? ['Show other ways'] : []), 'Leave it as it was'].slice(0, 3), ask: { rule: issue.id, question: issue.ask, ways: cards.map((c) => ({ id: c.way, name: c.name, price: c.price })) } };
}

/**
 * The last check on a reply, after everything else has been composed: called at the end of close().
 * Turns a "Done" that leaves two parts in the same space into a question, adds at most one soft hint, and removes any
 * sentence that names a movement or crown position the design does not have.
 */
export function askKnock(out, ctx, T) {
  const { st, base, currency } = ctx;
  const first = out.inPlace ? out.options?.[0] : null;
  delete out.knockKept;
  if (!first || !base) return consistent(out, base);
  const issue = openQuestions(first.design)[0];
  if (!issue) {
    // a pending question is over once the client's watch changes another way, or they tapped a card
    st.knock = null;
    return consistent(hint(out, ctx), base);
  }
  // the fields the request moved go back to their last valid values; everything else the client asked for stays done
  const wish = Object.fromEntries((issue.undo ?? []).filter((k) => first.design[k] !== base[k]).map((k) => [k, first.design[k]]));
  const back = Object.fromEntries(Object.keys(wish).map((k) => [k, base[k]]));
  // no way to place a crown needs another movement: one swapped in along with the request, unasked, goes back
  if (first.design.caliber !== base.caliber && !MOVEMENT_WORDS.test(String(ctx.words ?? ''))) back.caliber = base.caliber;
  let held = autofix({ ...first.design, ...back }).design;
  if (openQuestions(held).length) held = base;
  const origin = openQuestions(held).length ? first.design : normalize({ ...held, ...wish });
  const ways = waysOf(origin, openQuestions(origin).find((i) => i.id === issue.id) ?? issue);
  if (ways.length < 2) {
    // one way out, or none: it is taken, and said
    const s = settle(first.design);
    const made = { ...first, design: s.design, adjusted: [...(first.adjusted ?? []), ...s.chosen.map(({ issue: i, way }) => `${i.message} So: ${low(way.name)}. ${way.why}`)], why: T.reasons(s.design), changes: T.changesBetween(base, s.design, (first.changes ?? []).filter((c) => c.asked).map((c) => c.field)) };
    out.options = [made, ...out.options.slice(1)];
    const said = s.chosen.map(({ issue: i, way }) => `${i.message} The one way that works here: ${low(way.name)}. ${way.why}`).join(' ');
    out.message = said; out.detail = [said, T.describeChanges(made.changes)].filter(Boolean).join('\n\n');
    st.knock = null;
    return consistent(out, base);
  }
  const otherChanges = !same(held, base);
  const heldCard = otherChanges && { ...first, story: 'Everything else you asked for.', concept: 'Your own watch with everything else you asked for; the open question is at the side.', design: held, why: T.reasons(held), adjusted: [], changes: T.changesBetween(base, held, (first.changes ?? []).filter((c) => c.asked).map((c) => c.field)), estimate: G.priced(G.estimate(held), currency), fit: G.fitOf(held) };
  const did = heldCard ? `Done: ${low(T.describeChanges(heldCard.changes.filter((c) => c.asked)) || 'the rest of what you asked')}.` : '';
  const q = question(issue, ways, { base, held: otherChanges ? held : base, wish, st, currency, did }, T);
  delete out.short; delete out.show; delete out.kept;
  Object.assign(out, { message: q.message, detail: q.detail, options: heldCard ? [heldCard, ...q.cards] : q.cards, suggestions: q.suggestions, ask: q.ask, inPlace: Boolean(heldCard) });
  if (heldCard) out.applied = T.describeChanges(heldCard.changes.filter((c) => c.asked)) || 'Nothing had to change.'; else delete out.applied;
  out.estimate = G.priced(G.estimate(heldCard ? held : base), currency);
  if (Array.isArray(out.feasibility)) out.feasibility = out.feasibility.filter((f) => !/crown/i.test(String(f?.request ?? f?.what ?? f?.title ?? '')));
  return out;
}

/** After a change, at most one soft interaction the change brought with it, with one suggestion chip. */
function hint(out, ctx) {
  const { st, base } = ctx;
  const first = out.options?.[0];
  st.hint = null;
  if (!out.inPlace || !first || !base || out.component) return out;
  const was = new Set(validate(base).filter((i) => i.hint).map((i) => i.message)); // said once; said again only when it got worse
  const now = validate(first.design).find((i) => i.level === 'warn' && i.hint && i.fix && !was.has(i.message));
  if (!now) return out;
  out.message = `${String(out.message ?? '').trim()} ${now.hint}`.trim();
  if (typeof out.detail === 'string' && out.detail) out.detail = `${out.detail}\n\n${now.message} ${now.ways.map((w) => `${w.name}: ${low(w.why)}`).join(' ')}`;
  out.suggestions = [now.chip, ...(out.suggestions ?? []).filter((s) => s !== now.chip)].slice(0, 3);
  out.hint = { rule: now.id, line: now.hint, chip: now.chip };
  st.hint = { rule: now.id, chip: now.chip, patch: now.fix };
  return out;
}

const YES = /^(yes|yes please|ok(ay)?|sure|do it|do that|go on|go ahead|try it|please do|sounds good|good idea)[.! ]*$/;

/**
 * The client's answer to an open question, or to the one suggestion of the last turn: an in-place reply, or null when
 * the words are about something else. Engine-made, so no model is needed for it.
 */
export function answerKnock(ctx, T) {
  const { st, base, words, currency } = ctx;
  if (!base) { st.knock = null; st.hint = null; return null; }
  const w = String(words ?? '').toLowerCase().trim().replace(/[“”"]/g, '');
  const inPlace = (design, applied, name, lead, chose) => {
    const keys = Object.keys(design).filter((k) => design[k] !== base[k]);
    const first = { name: 'Your watch, revised', story: name, concept: lead, why: T.reasons(design), design, adjusted: applied.map((a) => a.message), changes: T.changesBetween(base, design, keys, applied) };
    const x = derive(design);
    const moved = first.changes.filter((c) => c.field !== 'crownTop').map((c) => `${c.label} ${c.from} → ${c.to}`).join('; '); // the way is already named
    const price = G.deltaText(G.deltaOf(G.estimate(base), G.estimate(design), currency));
    const longer = x.topExtra >= 1 ? `The upper lugs are ${x.topExtra} mm longer, so it measures ${x.overallLength} mm from tip to tip.` : '';
    const turn = base.crownPosition !== design.crownPosition || base.dialTurn !== design.dialTurn ? turnNote(design, x.caliber) : '';
    const short = [`${chose ? `I chose ${low(name)}: ${low(lead)}` : `Done: ${low(name)}.`}${moved ? ` What moved: ${moved}.` : ''}`, [longer, `${cap(price)}.`].filter(Boolean).join(' ')];
    const message = [chose ? `I chose ${low(name)}. ${lead}` : `Done, on your watch itself: ${low(name)}. ${lead}`, moved && `What moved: ${moved}.`, longer, turn, `Price: ${price}.`].filter(Boolean).join('\n\n');
    return { message, short, options: [first], suggestions: ['Undo', 'Show me three sizes', 'Break it down'], inPlace: true, applied: T.describeChanges(first.changes) || 'Nothing had to change.' };
  };
  const offered = st.hint;
  st.hint = null; // a suggestion lasts one turn
  if (offered && (w === String(offered.chip).toLowerCase() || YES.test(w))) {
    const { patch, chip } = offered;
    st.knock = null;
    const fixed = autofix({ ...base, ...patch });
    if (!same(fixed.design, base) && !openQuestions(fixed.design).length) return inPlace(fixed.design, fixed.applied, chip, '', false);
  }
  if (!st.knock) return null;
  const { rule, wish } = st.knock;
  const origin = normalize({ ...base, ...wish });
  const issue = openQuestions(origin).find((i) => i.id === rule);
  if (!issue) { st.knock = null; return null; }
  const ways = waysOf(origin, issue);
  const shown = (st.knock.shown ?? []).map((id) => ways.find((x) => x.id === id)).filter(Boolean);
  const picked = pickWay(w, ways, shown);
  if (!picked) { st.knock = null; return null; }
  if (picked.leave) { st.knock = null; return { message: 'Left as it was: nothing changed.', options: [], suggestions: ['Similar ideas', 'Break it down'] }; }
  if (picked.others) {
    const rest = ways.filter((x) => !shown.includes(x));
    if (!rest.length) return { message: `Those are all the ways that can be built on this watch: ${listed(shown.map((x) => low(x.name)))}. ${issue.ask}`, options: [], suggestions: ['You choose', 'Leave it as it was'], knockKept: true };
    const q = question(issue, rest, { base, held: base, wish, st, currency, others: true }, T);
    return { message: q.message, detail: q.detail, options: q.cards, suggestions: q.suggestions, ask: q.ask, knockKept: true };
  }
  st.knock = null;
  return inPlace(picked.way.design, picked.way.applied, picked.way.name, picked.way.why, Boolean(picked.chose));
}

// ---------- the words never contradict the design ----------
const names = Object.entries(CALIBERS).map(([id, c]) => [id, [c.name.replace(/ \(.*/, ''), ...(c.name.match(/[A-Z]{0,3}\d{3,4}[A-Z]?(-\d)?/g) ?? [])].map((n) => n.toLowerCase())]);
const mentioned = (s) => names.filter(([, list]) => list.some((n) => new RegExp(`(^|[^a-z0-9])${n.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}([^a-z0-9]|$)`).test(s))).map(([id]) => id);
const OFFER = /\b(can|could|would|if you|shall i|say so|or\b|instead|rather|might|may|option|alternativ|suggest)/;
const CLAIM_NOW = /\b(now|done|moved|changed|switched|swapped|is at|sits at|→|replaced|became|becomes)\b|→/;
const WAS = /→|\bfrom\b|instead of|replac|\bwas\b|no longer|in place of|it had\b/;
const CROWN_AT = /crown[^.;]{0,40}?\b(?:at|to) (\d{1,2}(?:[:.]30)?)(?: o.?clock)?/;
const crownLabel = (d) => OPTIONS.crownPosition[d.crownPosition].replace(/^Crown at /, '').replace(/ \(.*/, '');

/**
 * Removes from an in-place reply every sentence that states a movement or a crown position the resulting design does
 * not have. What the engine itself changed is then listed once, plainly, from the option's own `changes`.
 */
export function consistent(out, base) {
  const first = out?.inPlace ? out.options?.[0] : null;
  if (!first || !base) return out;
  const b = normalize(base), a = normalize(first.design);
  const facts = /^What (had to move|moved)/;
  const wrong = (sentence) => {
    const s = sentence.toLowerCase();
    if (facts.test(sentence.trim())) return false;
    const cal = mentioned(s);
    // speaks of the movement the watch had as if it still had it
    if (a.caliber !== b.caliber && cal.includes(b.caliber) && !cal.includes(a.caliber) && !WAS.test(s)) return true;
    // names a movement the watch does not have as if it now had it
    if (cal.some((id) => id !== a.caliber && !(id === b.caliber && WAS.test(s))) && !cal.includes(a.caliber) && CLAIM_NOW.test(s) && !OFFER.test(s)) return true;
    const m = s.match(CROWN_AT);
    if (m && !OFFER.test(s) && (CLAIM_NOW.test(s) || /^done\b/.test(s.trim())) && m[1].replace('.', ':') !== crownLabel(a) && !(m[1].replace('.', ':') === crownLabel(b) && /\bfrom\b/.test(s))) return true;
    return false;
  };
  let dropped = 0;
  const clean = (text) => String(text).split(/\n{2,}/).map((para) => {
    if (facts.test(para.trim())) return para; // the engine's own list of what moved
    return para.split(/(?<=[.!?])\s+(?=[A-Z“"(])/).filter((sentence) => { const bad = wrong(sentence); if (bad) dropped += 1; return !bad; }).join(' ');
  }).filter((p) => p.trim()).join('\n\n');
  for (const key of ['message', 'detail']) if (typeof out[key] === 'string' && out[key]) out[key] = clean(out[key]);
  if (dropped) {
    // what really changed, once, from the design itself
    const moved = (first.changes ?? []).filter((c) => !c.asked && c.label);
    const asked = (first.changes ?? []).filter((c) => c.asked && c.label);
    const line = [asked.length && `Changed as you asked: ${asked.map((c) => `${c.label} ${c.from} → ${c.to}`).join('; ')}.`, moved.length && !/What had to move/.test(out.message) && `What had to move with it: ${moved.map((c) => `${c.label} ${c.from} → ${c.to}`).join('; ')}.`].filter(Boolean).join(' ');
    if (line && !out.message.includes(line)) out.message = [out.message.trim(), line].filter(Boolean).join(out.message.trim() ? ' ' : '');
    if (!String(out.message).trim()) out.message = (first.changes ?? []).length ? `Here is what changed: ${(first.changes ?? []).map((c) => `${c.label} ${c.from} → ${c.to}`).join('; ')}.` : 'Nothing changed on your watch.';
    out.corrected = dropped;
  }
  return out;
}
