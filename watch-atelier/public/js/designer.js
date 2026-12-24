// The atelier's designer: turns words into three buildable proposals.
// The same prompt and validation serve the server (Claude API), the shared page (Claude in the page)
// and the offline sketch reader. Whatever proposes a design, the engine has the last word.
import { CALIBERS, CASE_MATERIALS, BEZELS, GEMS, OPTIONS, SHAPES, WR, LUG_WIDTHS, GEM_SIZES, RANGES, PRESETS } from './catalog.js';
import { normalize, autofix } from './engine.js';

/** Parts a client can lock while the rest is reconsidered. */
export const LOCKS = {
  Case: ['caseShape', 'caseDiameter', 'lugLength', 'caseFinish'], Metal: ['caseMaterial', 'coating'], Bezel: ['bezel', 'bezelColor', 'gem', 'gemSize'],
  Dial: ['dialColor', 'dialFinish', 'markers', 'dateWindow'], Hands: ['handStyle', 'handColor'], Movement: ['caliber'], Strap: ['strap', 'strapColor', 'lugWidth'],
};

export function applyLocks(reply, base, locks = []) {
  const held = locks.flatMap((part) => (Object.hasOwn(LOCKS, part) ? LOCKS[part] : []));
  if (!base || !held.length) return reply;
  const options = reply.options.map((o) => {
    const fixed = autofix({ ...o.design, ...Object.fromEntries(held.map((k) => [k, base[k]])) });
    const broken = held.filter((k) => fixed.design[k] !== base[k]);
    const adjusted = [...(o.adjusted ?? []), ...fixed.applied.map((a) => a.message), ...(broken.length ? ['A locked detail had to change to keep the watch buildable.'] : [])];
    return { ...o, design: fixed.design, adjusted: [...new Set(adjusted)] };
  });
  return { ...reply, options };
}

/** How a single piece would realistically be made. Cost rises sharply from the first to the last. */
export function productionRoute(design) {
  const d = normalize(design);
  if (['ceramic', 'forged-carbon', 'platinum'].includes(d.caseMaterial) || d.bezel === 'gemset' || ['enamel', 'meteorite'].includes(d.dialFinish)) {
    return { name: 'Specialist crafts', note: 'Needs specialist hands (stone setting, enamel, meteorite or a demanding case material). Expect the fewest offers, the longest wait and the highest price.' };
  }
  if (d.caseShape === 'round' && /^(steel|titanium)/.test(d.caseMaterial)) {
    return { name: 'Existing case, bespoke face', note: 'A maker may be able to use an existing case and personalise dial, hands and strap: usually the most accessible route for one piece.' };
  }
  return { name: 'Made-to-order case', note: 'The case is machined or cast for you. For a single piece this is a significant cost on its own.' };
}

export const SUGGESTIONS = ['Make the case slimmer', 'Warmer, more vintage', 'A deeper dial colour', 'Add diamonds, with restraint', 'Make it more architectural'];

const catalogText = () => JSON.stringify({
  choices: Object.fromEntries(Object.entries(OPTIONS).map(([k, v]) => [k, Object.keys(v)])),
  caliber: Object.fromEntries(Object.entries(CALIBERS).map(([k, c]) => [k, { type: c.type, width: c.casingD, height: c.height, complications: c.complications }])),
  caseMaterial: Object.keys(CASE_MATERIALS), bezel: Object.keys(BEZELS), gem: Object.keys(GEMS), gemSize: GEM_SIZES,
  lugWidth: LUG_WIDTHS, waterResistance: Object.keys(WR).map(Number), shapeLimits: SHAPES,
  caseDiameter: `case width in mm, ${RANGES.caseDiameter[0]}-${RANGES.caseDiameter[1]}`,
  dialColor: 'any #rrggbb', strapColor: 'any #rrggbb', dateWindow: 'boolean', engraving: 'string up to 40 chars',
});

export function buildPrompt({ brief, current, history = [], locks = [] }) {
  return `You are the master designer of a bespoke watch atelier. A client is designing their own watch with you, step by step.
Propose exactly three distinct directions that answer their latest words. The first follows them most literally; the other two interpret them with taste.
Use only catalog values. Respect physics: the movement fits inside the case walls, complications exist only if the calibre has them, shaped cases have low water resistance and no rotating bezel, diving watches need lume and a screw-down crown.
${current ? 'The client has a current design: keep everything they did not ask to change.' : 'The client starts from a blank page.'}
${locks.length ? `The client has locked these parts, leave them exactly as they are: ${locks.filter((l) => Object.hasOwn(LOCKS, l)).join(', ')}.` : ''}
If their words leave something important open, still propose three contrasting directions and end "message" with one short question.
If they ask for something not in the catalog or physically impossible (tourbillon, moon phase, a logo of an existing brand), say so plainly in "message" and offer the nearest real alternative. Never describe a feature the design does not have.

Catalog: ${catalogText()}
Current design: ${current ? JSON.stringify(current) : 'none'}
Earlier requests, oldest first: ${JSON.stringify(history.slice(-8))}
Client's latest words: ${JSON.stringify(brief)}

Reply with JSON only:
{"message": "2-3 sentences to the client, refined and concrete", "options": [{"name": "evocative 2-3 word name", "story": "one sentence", "design": {every field that differs from ${current ? 'the current design' : 'a plain steel three-hand watch'}}}], "suggestions": ["three short next refinements the client might ask for"]}`;
}

const text = (v, max, fallback = '') => String(v ?? fallback).slice(0, max);

/** Validate a model reply: coerce to catalog values, then let the engine correct it. */
export function readReply(reply, current) {
  const options = (Array.isArray(reply?.options) ? reply.options : []).slice(0, 3).map((o, i) => {
    const fixed = autofix(normalize({ ...current, ...o?.design }));
    return { name: text(o?.name, 40, `Direction ${i + 1}`), story: text(o?.story, 220), design: fixed.design, adjusted: fixed.applied.map((a) => a.message) };
  });
  if (!options.length) throw new Error('No proposals in reply');
  return { message: text(reply.message, 600), options, suggestions: (Array.isArray(reply.suggestions) ? reply.suggestions : []).slice(0, 3).map((s) => text(s, 60)) };
}

// ---------- offline sketch reader ----------
const COLOURS = { midnight: '#101a33', navy: '#1c3a63', blue: '#23508c', 'ice blue': '#a9c9da', emerald: '#0f4d3a', green: '#20452f', burgundy: '#5c1621', red: '#8c2027', salmon: '#d39a7c', champagne: '#d8c494', ivory: '#efe8d6', cream: '#efe8d6', white: '#f4f2ec', black: '#0d0e10', grey: '#6f7278', gray: '#6f7278', brown: '#4a2f20', turquoise: '#4fa9a5', purple: '#3d2a55' };
const RULES = [
  [/\b(div(e|er|ing)|ocean|sea|swim)/, PRESETS.dive.patch], [/\b(dress|elegant|formal|wedding|evening)/, PRESETS.dress.patch],
  [/\b(field|military|expedition|hik|outdoor)/, PRESETS.field.patch], [/\b(gmt|travel|time ?zone|pilot)/, PRESETS.travel.patch],
  [/\b(chrono|racing|motorsport)/, PRESETS.chrono.patch], [/\b(deco|gatsby|1920|tank)/, PRESETS.salon.patch],
  [/\byellow[ -]?gold|\bgold(en)? (case|watch)|\bsolid gold/, { caseMaterial: 'gold-yellow' }], [/\brose[ -]?gold/, { caseMaterial: 'gold-rose' }],
  [/\bwhite[ -]?gold/, { caseMaterial: 'gold-white' }], [/\bplatinum/, { caseMaterial: 'platinum' }], [/\btitanium/, { caseMaterial: 'titanium-5' }],
  [/\bbronze/, { caseMaterial: 'bronze', coating: 'none' }], [/\bceramic/, { caseMaterial: 'ceramic', caseFinish: 'polished', coating: 'none' }], [/\bcarbon/, { caseMaterial: 'forged-carbon', caseFinish: 'beadblast', coating: 'none' }],
  [/\bsteel/, { caseMaterial: 'steel-316l' }], [/\bblacked[ -]?out|\bstealth|\bdlc/, { coating: 'dlc-black' }],
  [/\brectang/, { caseShape: 'rectangular' }], [/\bsquare/, { caseShape: 'square' }], [/\bcushion/, { caseShape: 'cushion' }], [/\btonneau|\bbarrel/, { caseShape: 'tonneau' }], [/\bround\b/, { caseShape: 'round' }],
  [/\bdiamond/, { gem: 'lab-diamond', bezel: 'gemset' }], [/\bruby|rubies/, { gem: 'ruby', bezel: 'gemset' }], [/\bsapphires|sapphire stones/, { gem: 'sapphire', bezel: 'gemset' }],
  [/\broman/, { markers: 'roman' }], [/\barabic|numerals/, { markers: 'arabic' }], [/\bminimal|clean|simple/, { markers: 'batons', bezel: 'smooth', dateWindow: false }],
  [/\bguilloch/, { dialFinish: 'guilloche' }], [/\benamel/, { dialFinish: 'enamel' }], [/\bmeteorite/, { dialFinish: 'meteorite' }], [/\b(mother of pearl|pearl)/, { dialFinish: 'mop' }], [/\bsunburst/, { dialFinish: 'sunburst' }],
  [/\bfluted/, { bezel: 'fluted' }], [/\balligator|croc/, { strap: 'alligator' }], [/\bleather/, { strap: 'calf' }], [/\brubber/, { strap: 'rubber' }], [/\bbracelet/, { strap: 'bracelet' }], [/\bmesh|milanese/, { strap: 'milanese' }], [/\bnato/, { strap: 'nato' }],
  [/\bskeleton|open[ -]?heart/, { caliber: 'tmi-nh38a', dateWindow: false }], [/\bswiss/, { caliber: 'sellita-sw200-1' }], [/\bhand[ -]?wound|manual/, { caliber: 'peseux-7001', dateWindow: false }], [/\bquartz/, { caliber: 'miyota-2035', dateWindow: false }],
  [/\bno date/, { dateWindow: false }], [/\bvintage|retro|heritage/, { crystalShape: 'box', handColor: 'gold', lume: 'c3' }],
  [/\b(thin|slim)/, { caliber: 'peseux-7001', dateWindow: false, waterResistance: 30, crystalShape: 'flat', caseback: 'solid', crown: 'push-pull', bezel: 'smooth' }],
];
const UNAVAILABLE = /tourbillon|moon ?phase|perpetual|minute repeater|rolex|omega|patek|cartier|audemars/;

export function sketch({ brief, current }) {
  const words = brief.toLowerCase();
  let wanted = {};
  for (const [re, patch] of RULES) if (re.test(words)) wanted = { ...wanted, ...patch };
  const colour = Object.keys(COLOURS).find((c) => new RegExp(`\\b${c}\\b(?![ -]?gold)`).test(words));
  if (colour) wanted[/strap/.test(words) ? 'strapColor' : 'dialColor'] = COLOURS[colour];
  const base = normalize(current);
  if (/\b(bigger|larger|large|oversize)/.test(words)) wanted.caseDiameter = base.caseDiameter + 2;
  if (/\b(smaller|small|petite)/.test(words)) wanted.caseDiameter = base.caseDiameter - 2;
  const engraved = brief.match(/engrav\w*[^"“]*["“]([^"”]{1,40})["”]/i);
  if (engraved) wanted.engraving = engraved[1];

  // Interpretations may only vary what the client did not specify.
  const flavours = [
    ['Your Words', 'Drawn exactly as you described it.', {}],
    ['The Heritage', 'A warmer reading with a mid-century accent.', { crystalShape: 'box', handStyle: 'leaf', handColor: 'gold', markers: 'arabic', strap: 'cordovan', strapColor: '#5a3a26', dialFinish: 'guilloche' }],
    ['The Nocturne', 'A darker, sharper, contemporary reading.', { dialColor: '#0d0e10', dialFinish: 'sunburst', handStyle: 'dauphine', handColor: 'silver', markers: 'batons', strap: 'alligator', strapColor: '#141416' }],
  ];
  const note = UNAVAILABLE.test(words) ? 'Tourbillons, moon phases and other houses’ names are outside this atelier; I have drawn the nearest honest alternative. ' : '';
  return readReply({
    message: `${note}${Object.keys(wanted).length ? 'Three directions from your words.' : 'I could not read a specific wish there, so here are three starting points. Try a material, shape, colour or purpose.'}`,
    options: flavours.map(([name, story, extra]) => ({ name, story, design: { ...extra, ...wanted } })),
    suggestions: SUGGESTIONS.slice(0, 3),
  }, base);
}

// ---------- instant alternatives for one part ----------
const variants = (key, values) => values.map((v) => ({ [key]: v }));
export const PARTS = {
  Case: { key: 'caseShape', list: () => variants('caseShape', Object.keys(SHAPES)) },
  Metal: { key: 'caseMaterial', list: () => variants('caseMaterial', ['gold-rose', 'platinum', 'titanium-5', 'steel-904l', 'gold-yellow', 'bronze', 'steel-316l']) },
  Crystal: { key: 'crystalShape', list: () => variants('crystalShape', ['domed', 'box', 'flat']) },
  Bezel: { key: 'bezel', list: () => [{ bezel: 'fluted' }, { bezel: 'gemset', gem: 'lab-diamond' }, { bezel: 'smooth', gem: 'none' }, { bezel: 'dive', gem: 'none', bezelColor: 'black' }] },
  Dial: { key: 'dialFinish', list: () => [{ dialFinish: 'enamel', dialColor: '#efe8d6', dateWindow: false }, { dialFinish: 'meteorite', dialColor: '#6f7278' }, { dialFinish: 'guilloche', dialColor: '#0f4d3a' }, { dialFinish: 'mop', dialColor: '#a9c9da' }, { dialFinish: 'sunburst', dialColor: '#5c1621' }, { dialFinish: 'sunburst', dialColor: '#101a33' }] },
  Hands: { key: 'handStyle', list: () => [{ handStyle: 'leaf', handColor: 'blued' }, { handStyle: 'dauphine', handColor: 'silver' }, { handStyle: 'sword', handColor: 'gold' }, { handStyle: 'baton', handColor: 'silver' }] },
  Movement: { key: 'caliber', list: () => variants('caliber', ['sellita-sw300-1', 'ljp-g100', 'peseux-7001', 'miyota-9015', 'tmi-nh38a', 'seagull-st1901', 'tmi-nh34a']).map((p) => ({ ...p, dateWindow: Boolean(CALIBERS[p.caliber].datePos) })) },
  Strap: { key: 'strap', list: () => [{ strap: 'alligator', strapColor: '#3a2416' }, { strap: 'milanese' }, { strap: 'cordovan', strapColor: '#5c1621' }, { strap: 'bracelet' }, { strap: 'rubber', strapColor: '#141416' }, { strap: 'calf', strapColor: '#9a6b43' }] },
};

const label = (key, v) => OPTIONS[key]?.[v] ?? CALIBERS[v]?.name ?? CASE_MATERIALS[v]?.name ?? BEZELS[v]?.name ?? v;

export function alternatives(part, current) {
  const { key, list } = PARTS[part];
  const base = normalize(current);
  const options = [];
  for (const patch of list()) {
    const fixed = autofix({ ...base, ...patch });
    const value = fixed.design[key];
    if (value !== patch[key] || (value === base[key] && key !== 'dialFinish') || options.some((o) => o.design[key] === value && key !== 'dialFinish')) continue;
    options.push({ name: label(key, value), story: `The same watch, ${part.toLowerCase()} reconsidered.`, design: fixed.design, adjusted: fixed.applied.map((a) => a.message) });
    if (options.length === 3) break;
  }
  return { message: options.length ? `Three alternatives for the ${part.toLowerCase()}. Everything else stays as you had it wherever physics allows.` : `This design leaves no other buildable choice for the ${part.toLowerCase()}.`, options, suggestions: [] };
}
