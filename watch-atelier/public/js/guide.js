// The atelier's guide: what a watch roughly costs, which level and size suit the client, and the
// component-by-component build. Everything here is computed from the catalogue and the engine, so the
// offline reader and the Claude prompt say the same things. No model is involved.
import { CALIBERS, CASE_MATERIALS, OPTIONS, LUG_WIDTHS, RANGES, GEMS, BEZELS } from './catalog.js';
import { normalize, derive, autofix } from './engine.js';
import { knockCosts } from './consequences.js';
import { personalCosts } from './personal.js';
import { detailCosts } from './details.js';
import { claspOf, isElectric, METAL_BANDS, LEATHERS, dateHour } from './catalog.js';

// ---------- notes for the watchmaker ----------
// Decisions with no catalogue value (a strap lining, a movement grade, a PVD tone) live in customWork
// as "Key: value" entries, so that they reach the watchmaker and the estimate can read them.
const NOTE_LIMIT = 600;
const entries = (custom) => String(custom ?? '').split('; ').map((s) => s.trim()).filter(Boolean);
export const getNote = (design, key) => entries(design?.customWork).find((e) => e.startsWith(`${key}: `))?.slice(key.length + 2) ?? null;
/** customWork with one "Key: value" entry set, replaced or (value null) removed. */
export function setNote(custom, key, value) {
  const rest = entries(custom).filter((e) => !e.startsWith(`${key}: `));
  return [...rest, ...(value ? [`${key}: ${value}`] : [])].join('; ').slice(0, NOTE_LIMIT);
}
const NOTE_KEYS = /^(Movement grade|Markers|Hands|Buckle|Strap lining|Strap length|Strap|PVD tone|Case length|Dial|[A-Z][a-z ]+ colour): /;

// ---------- a rough, transparent estimate ----------
// US dollars for ONE watch made to order by an independent workshop. Every figure is a wide range on
// purpose: this is an orientation for choosing a level, and watchmakers' real offers replace it.
const METAL_PER_GRAM = { 'gold-yellow': [75, 140], 'gold-rose': [75, 140], 'gold-white': [80, 150], platinum: [45, 95] }; // worked metal, not the spot price
const CASE_MAKING = {
  'steel-316l': [200, 700], 'steel-904l': [300, 900], 'titanium-2': [300, 900], 'titanium-5': [350, 1100], bronze: [300, 900],
  'gold-yellow': [1500, 4500], 'gold-rose': [1500, 4500], 'gold-white': [1500, 4500], platinum: [2500, 7000], ceramic: [1500, 5000], 'forged-carbon': [1200, 4000],
};
const DIAL = { matte: [80, 350], sunburst: [100, 400], lacquer: [150, 600], guilloche: [400, 3000], enamel: [800, 4500], meteorite: [300, 1500], mop: [150, 700], stone: [400, 2000], marquetry: [1200, 5000], skeleton: [1500, 9000] };
const STRAP = { calf: [40, 220], alligator: [180, 650], cordovan: [120, 380], lizard: [120, 380], ostrich: [140, 420], suede: [40, 200], rubber: [40, 220], nato: [15, 70] };
const STONE = { 'lab-diamond': [10, 35], diamond: [25, 90], sapphire: [12, 45], ruby: [12, 45] }; // one 1.3 mm stone, set
const ENGRAVING = { bezel: [600, 3000], case: [1200, 5000], 'case-bezel': [1800, 7000], movement: [1500, 7000] };
const FINISHING = { standard: [250, 700], fine: [600, 2000], haute: [2500, 10000] };
// Handwork follows the finish level: cut by machine at standard, by hand at haute.
const HANDWORK = { standard: [0.4, 0.5], fine: [1, 1], haute: [1.3, 1.6] };
const GRADE = { decorated: [150, 500], chronometer: [400, 1200] };
// everything buyers ask for: what each newer choice adds, in the same wide ranges
Object.assign(METAL_PER_GRAM, { 'gold-14k': [55, 105] });
Object.assign(CASE_MAKING, { 'gold-14k': [1400, 4200], 'steel-hardened': [320, 950] });
Object.assign(DIAL, { gradient: [130, 500] });
Object.assign(STRAP, { silicone: [15, 80], canvas: [30, 160] });
Object.assign(STONE, { emerald: [15, 60] });
const ACCURACY = { delivered: [0, 0], regulated: [60, 250], chronometer: [400, 1200] };
const DECOR = { plain: [0, 0], decorated: [150, 500], 'custom-rotor': [450, 1500] };
const INSERT = { ceramic: [0, 0], aluminium: [-25, -90], sapphire: [80, 300], steel: [-10, -40] };
const STONE_GRADE = { good: [0.6, 0.7], fine: [1, 1], top: [1.8, 2.6] };
// Labour and sourcing cost by place, against "wherever the watchmaker works".
const PLACE = { any: [1, 1], switzerland: [1.4, 2], germany: [1.3, 1.8], japan: [1.1, 1.4], asia: [0.7, 0.9], europe: [1.1, 1.5] };
const CLASP = { folding: [60, 300], butterfly: [70, 320], micro: [90, 380], dive: [90, 380] };

const sig2 = (n, up) => {
  if (n <= 0) return 0;
  const unit = 10 ** Math.max(0, Math.floor(Math.log10(n)) - 1);
  return (up ? Math.ceil(n / unit) : Math.floor(n / unit)) * unit;
};

/**
 * A rough price range for one watch: { low, high, currency: 'USD', drivers: [{ part, low, high, note }], excluded }.
 * `drivers` is every cost line, dearest first. `excluded` names custom work no figure can cover.
 */
export function estimate(design) {
  const d = normalize(design), x = derive(d), c = x.caliber, q = HANDWORK[d.quality];
  const lines = [];
  const add = (part, [low, high], note) => lines.push({ part, low: Math.round(low), high: Math.round(high), note });
  const times = ([low, high], [a, b]) => [low * a, high * b];
  const plus = (...ranges) => ranges.reduce(([a, b], [lo, hi]) => [a + lo, b + hi], [0, 0]);

  // Case: the making, the metal itself when it is precious, the shape, the depth, the coating.
  const perGram = METAL_PER_GRAM[d.caseMaterial];
  let making = CASE_MAKING[d.caseMaterial];
  if (d.caseShape !== 'round') making = times(making, [1.3, 1.7]);
  if (d.waterResistance >= 200) making = plus(making, [100, 400]);
  if (d.coating !== 'none') making = plus(making, [80, 350]);
  if (d.crownGuards === 'guards') making = plus(making, [40, 180]);
  if (d.strapBars === 'drilled') making = plus(making, [20, 80]);
  if (['dive', 'gmt', 'tachymeter'].includes(d.bezel) && d.bezelColor !== 'metal') making = plus(making, INSERT[d.bezelInsert]);
  if (d.hallmark === 'assay' && perGram) making = plus(making, [40, 150]);
  making = times(making, PLACE[d.caseOrigin]);
  add('Case', perGram ? plus(making, [x.caseWeight * perGram[0], x.caseWeight * perGram[1]]) : making,
    perGram ? `about ${x.caseWeight} g of ${x.material.name}, plus the making` : `${x.material.name}${d.coating !== 'none' ? `, ${OPTIONS.coating[d.coating].toLowerCase()}` : ''}`);

  const grade = getNote(d, 'Movement grade') ?? '';
  const gradeCost = /chronometer/i.test(grade) ? GRADE.chronometer : /decorat/i.test(grade) ? GRADE.decorated : [0, 0];
  add('Movement', plus(c.cost, gradeCost, ACCURACY[d.accuracy], DECOR[d.movementDecor]), `${c.name}, ${c.origin}${grade ? `, ${grade.split(',')[0].split('(')[0].trim()}` : ''}${d.accuracy !== 'delivered' ? `, ${OPTIONS.accuracy[d.accuracy].toLowerCase()}` : ''}${d.movementDecor !== 'plain' ? `, ${OPTIONS.movementDecor[d.movementDecor].toLowerCase()}` : ''}`);

  const crafted = ['guilloche', 'skeleton'].includes(d.dialFinish);
  const dialNote = getNote(d, 'Dial') ?? '';
  let dial = crafted ? times(DIAL[d.dialFinish], d.patternMake === 'stamped' || d.patternMake === 'cnc' || /stamped|cnc/i.test(dialNote) ? HANDWORK.standard : d.patternMake === 'hand' || /hand-turned/i.test(dialNote) ? HANDWORK.haute : q) : DIAL[d.dialFinish];
  if (d.dialArt !== 'classic' && d.dialFinish === 'enamel') dial = plus(dial, [800, 4000]);
  if (d.dialLayout === 'layered') dial = plus(dial, [150, 700]);
  if (d.dialLayout === 'sector') dial = plus(dial, [50, 250]);
  if (d.dialLayout === 'sandwich') dial = plus(dial, [80, 350]);
  if (dateHour(d) && (d.datePosition !== 'at-3' || d.dateDisc === 'matched')) dial = plus(dial, [30, 150]);
  if (d.lume !== 'none' && d.lumeDial === 'full') dial = plus(dial, [60, 250]);
  if (d.lume !== 'none' && d.lumeGrade === 'strong') dial = plus(dial, [15, 80]);
  const printed = d.markerMake === 'printed' || d.dialLayout === 'sandwich' || (d.markerMake === 'auto' && /print/i.test(getNote(d, 'Markers') ?? ''));
  if (d.markers !== 'none' && d.dialFinish !== 'skeleton') dial = plus(dial, printed ? [10, 60] : ['batons', 'dots'].includes(d.markers) ? [30, 200] : [60, 400]);
  add('Dial', times(dial, PLACE[d.dialOrigin]), `${OPTIONS.dialFinish[d.dialFinish]}${d.dialArt !== 'classic' ? `, ${OPTIONS.dialArt[d.dialArt]}` : ''}`);

  const handNote = getNote(d, 'Hands') ?? '';
  add('Hands', times(plus(d.handColor === 'blue-painted' || /stamped|lacquer/i.test(handNote) ? [20, 90] : /hand-polished|flame/i.test(handNote) ? [150, 600] : [40, 250], d.handColor === 'blued' && !/lacquer/i.test(handNote) ? [40, 300] : [0, 0]), PLACE[d.handsOrigin]), `${OPTIONS.handStyle[d.handStyle]}, ${OPTIONS.handColor[d.handColor]}`);

  let glass = d.crystal === 'sapphire' ? plus([40, 220], { flat: [0, 0], domed: [30, 150], box: [80, 300] }[d.crystalShape]) : [10, 50];
  if (d.arCoating === 'both') glass = plus(glass, [20, 100]);
  if (d.caseback === 'display') glass = plus(glass, [30, 150]);
  add('Crystal and back', glass, `${OPTIONS.crystal[d.crystal]}, ${OPTIONS.crystalShape[d.crystalShape].toLowerCase()}`);

  const metalStrap = d.strap === 'bracelet' || d.strap === 'milanese';
  let strap = metalStrap ? (d.strap === 'bracelet' ? [150, 700] : [80, 400]) : STRAP[d.strap];
  if (metalStrap && perGram) { const g = Math.round(9.5 * x.material.density); strap = plus([800, 3000], [g * perGram[0], g * perGram[1]]); }
  if (/deployant|folding/i.test(getNote(d, 'Buckle') ?? '')) strap = plus(strap, perGram ? [600, 2500] : [60, 300]);
  if (getNote(d, 'Strap lining')) strap = plus(strap, [20, 120]);
  if (getNote(d, 'Strap length')) strap = plus(strap, [20, 100]);
  // a clasp other than the one the strap usually has; on a precious case it is made in the same metal
  const clasp = claspOf(d), usual = claspOf({ ...d, clasp: 'auto' });
  if (clasp !== usual && CLASP[clasp]) strap = plus(strap, metalStrap ? [30, 150] : perGram ? [600, 2500] : CLASP[clasp]);
  // buckle and clasp (begin): a buckle in a metal of its own. Matched to the case it is priced as it always was.
  const buckle = x.buckle;
  if (buckle.own && (buckle.metal !== d.caseMaterial || buckle.coating !== d.coating)) {
    const own = METAL_PER_GRAM[buckle.metal];
    // a special clasp on a precious case was priced above in the case metal: take that back, and price the metal chosen
    if (clasp !== usual && CLASP[clasp] && perGram && !metalStrap) strap = plus(strap, [-600, -2500], CLASP[clasp]);
    if (own) strap = plus(strap, [120, 500], [buckle.grams * own[0], buckle.grams * own[1]]);
    else if (buckle.coating !== 'none') strap = plus(strap, [15, 70]);
    else if (buckle.metal !== 'steel-316l') strap = plus(strap, [15, 80]);
  }
  if (d.buckleShape !== 'classic' && !metalStrap) strap = plus(strap, [5, 40]);
  if (d.buckleFinish !== 'auto') strap = plus(strap, [5, 30]);
  // buckle and clasp (end)
  if (d.strap === 'bracelet') {
    if (d.braceletLinks === 'folded') strap = times(strap, [0.6, 0.75]);
    if (d.braceletFix === 'screws') strap = plus(strap, [20, 90]);
    if (d.braceletTaper === 'taper') strap = plus(strap, [30, 150]);
  }
  if (LEATHERS.includes(d.strap)) {
    if (d.leatherGrade === 'corrected') strap = times(strap, [0.5, 0.6]);
    if (d.strapLining === 'rubberised') strap = plus(strap, [20, 120]);
  }
  if ((LEATHERS.includes(d.strap) || d.strap === 'canvas') && d.strapMake === 'hand') strap = plus(strap, [80, 350]);
  if (d.strapBars === 'quick') strap = plus(strap, [5, 30]);
  strap = times(strap, PLACE[d.strapOrigin]);
  add('Strap', strap, `${OPTIONS.strap[d.strap]}${metalStrap && perGram ? ` in ${x.material.name}` : ''}`);

  const stones = x.gemCount + x.dialStones;
  if (d.gem !== 'none' && stones) {
    const scale = (d.gemSize / 1.3) ** 2 * (d.gemSetting === 'baguette' ? 4 : 1);
    const g = STONE_GRADE[d.gemGrade], cert = d.gemCertificate === 'lab' ? [80, 300] : [0, 0];
    add('Stones', [stones * STONE[d.gem][0] * scale * g[0] + cert[0], stones * STONE[d.gem][1] * scale * g[1] + cert[1]], `${stones} × ${GEMS[d.gem].name.toLowerCase()}, set by hand${d.gemGrade !== 'fine' ? `, ${OPTIONS.gemGrade[d.gemGrade].split(' (')[0].toLowerCase()} grade` : ''}`);
  }
  if (d.crownStyle === 'cabochon') add('Crown', [50, 300], 'cabochon-set');
  if (d.engravingMotif !== 'none') add('Engraving', times(ENGRAVING[d.engravingOn], q), `${OPTIONS.engravingMotif[d.engravingMotif]} on the ${OPTIONS.engravingOn[d.engravingOn].toLowerCase()}, ${d.quality === 'standard' ? 'cut by machine' : d.quality === 'haute' ? 'cut by hand' : 'machine-cut and finished by hand'}`);
  for (const [part, range, note] of personalCosts(d, derive(d))) add(part, range, note); // the client's own words and marks
  for (const [part, range, note] of detailCosts(d, derive(d))) add(part, range, note); // free design: colours, inlays, stones, figures
  for (const [part, range, note] of knockCosts(d)) add(part, range, note); // knock-on effects: a crown at 12, a sideways dial, a larger crown
  add('Finishing and assembly', times(FINISHING[d.quality], PLACE[d.assembly]), `${OPTIONS.quality[d.quality].toLowerCase()} level: assembly, regulation, testing and the hand-finishing hours${d.assembly !== 'any' ? `, in ${OPTIONS.assembly[d.assembly]}` : ''}`);

  const excluded = entries(d.customWork).filter((e) => !NOTE_KEYS.test(e));
  const drivers = lines.sort((a, b) => b.high - a.high);
  return { low: sig2(lines.reduce((s, l) => s + l.low, 0), false), high: sig2(lines.reduce((s, l) => s + l.high, 0), true), currency: 'USD', drivers, excluded };
}

// Rough conversion, only so that a budget in another currency can be compared; the ranges are far wider than any rate moves.
export const USD_PER = { USD: 1, EUR: 1.1, GBP: 1.3, CHF: 1.15, ILS: 0.28 };
const SYMBOL = { USD: '$', EUR: '€', GBP: '£', CHF: 'CHF ', ILS: '₪' };
export const money = (n, currency = 'USD') => `${n < 0 ? '−' : ''}${SYMBOL[currency] ?? '$'}${Math.abs(Math.round(n)).toLocaleString('en-US')}`;
/** The estimate as { low, high, currency } in the client's currency. */
export function priced(est, currency = 'USD') {
  const rate = USD_PER[currency] ?? 1;
  return { low: sig2(est.low / rate, false), high: sig2(est.high / rate, true), currency: USD_PER[currency] ? currency : 'USD' };
}
export const rangeText = (est, currency) => { const p = priced(est, currency); return `${money(p.low, p.currency)} to ${money(p.high, p.currency)}`; };
/** { low, high, currency }: what a choice adds to (or takes off) the estimate. */
export function deltaOf(before, after, currency = 'USD') {
  const rate = USD_PER[currency] ?? 1;
  const [a, b] = [(after.low - before.low) / rate, (after.high - before.high) / rate].sort((m, n) => m - n);
  const r = (n) => Math.sign(n) * sig2(Math.abs(n), false);
  return { low: r(a), high: r(b), currency: USD_PER[currency] ? currency : 'USD' };
}
/** "about +$300 to +$600": the price impact of a choice, in words. */
export function deltaText({ low, high, currency }) {
  if (Math.abs(low) < 20 && Math.abs(high) < 20) return 'no real change in price';
  const s = (n) => `${n > 0 ? '+' : ''}${money(n, currency)}`;
  return low === high ? `about ${s(low)}` : `about ${s(low)} to ${s(high)}`;
}
const driversText = (est, n = 3) => est.drivers.slice(0, n).map((l) => `${l.part.toLowerCase()} (${l.note})`).join(', ');
/** One honest sentence: the range, that it is an estimate, and what drives it. */
export const estimateLine = (design, currency) => {
  const est = estimate(design);
  return `Rough estimate: ${rangeText(est, currency)} for one piece. This is an orientation only: the offers watchmakers send you replace it. What drives it most: ${driversText(est)}.${est.excluded.length ? ' The custom work in your notes is priced by the watchmaker and is not in this figure.' : ''}`;
};

// ---------- budget: what the client says about money ----------
const CURRENCY = [['USD', /\$|usd|dollars?|bucks/], ['EUR', /€|eur(os?)?\b/], ['GBP', /£|gbp|pounds?|quid/], ['CHF', /chf|francs?/], ['ILS', /₪|\bnis\b|\bils\b|shekels?|sheqels?/]];
const currencyOf = (t) => CURRENCY.find(([, re]) => re.test(t ?? ''))?.[0] ?? null;
const AMOUNT = /([$€£₪]\s*)?(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*(k\b|thousand\b|grand\b|million\b)?\s*(usd\b|dollars?\b|bucks\b|eur(?:os?)?\b|gbp\b|pounds?\b|quid\b|chf\b|francs?\b|nis\b|ils\b|shekels?\b|sheqels?\b|[$€£₪])?/g;
const NOT_MONEY = /^\s*(mm\b|millim|cm\b|m\b|met(er|re)s?\b|atm\b|bar\b|ft\b|feet\b|g\b|grams?\b|h\b|hours?\b|jewels?\b|%|["”″]|in\b|inch|o.?clock|years?\b|s\b|x\b|×|by \d|(solid |yellow |rose |white |red |pink )?(gold|karat|carat|kt\b|ct\b))/;
const MAX_CUE = /(under|below|less than|no more than|not more than|up to|at most|max(imum)?( of)?|within|not over|cap(ped)? at|not (go|going) (over|above)|spend more than|keep it (under|below|to))\s*$/;
const MIN_CUE = /(over|above|more than|at least|upwards of|minimum( of)?|starting (at|from))\s*$/;
const ABOUT_CUE = /(around|about|roughly|approx(imately)?|circa|~|budget( is| of|:| at)?|spend|to spend|have|afford|price( is| of)?|for|cost(ing)?)\s*$/;

const LEVEL_WORDS = [
  [3, /\b(high[ -]end|top[ -](tier|level|end|quality|grade)|top of the line|premium|no (budget )?limit|unlimited( budget)?|money (is )?no object|price (is )?no object|spare no expense|no expense spared|the (very )?(best|finest)|heirloom|haute|investment piece|luxury (level|version|tier))\b/],
  [1, /\b(affordable|cheap(?!er)|inexpensive|entry[ -]?level|on a budget|budget[ -]friendly|(tight|low|small|modest|limited) budget|low[ -]cost|economical|essential (level|version|tier)|as cheap as|cheapest|lowest (level|price|cost))\b/],
  [2, /\b(mid\b|mid[ -]?(range|level|tier|priced|market)|middle (level|tier|range|ground|one)|moderate(ly)?|reasonabl[ey]|signature (level|version|tier)|not (so|too|that|very|as|overly|crazy) (expensive|pricey|costly|dear)|(don[’']?t|do not) want (it |something |anything |to pay |to spend )?(so |too |that |very )?(expensive|pricey|much)|nothing (too|so) expensive)\b/],
];
const UNLIMITED = /\b(no (budget )?limit|unlimited( budget)?|money (is )?no object|price (is )?no object|spare no expense|no expense spared)\b/;
export const DIRECTION = {
  up: /\b(more (premium|luxurious|expensive|upmarket|high[ -]end|special|refined)|upgrade( it)?|step (it )?up|level up|(a|one|the next) (level|tier|step) (up|higher|above)|higher (level|tier|grade|end)|go up( a level)?|make it (finer|fancier|nicer)|better (finish|finishing|quality|materials))\b/,
  down: /\b(cheaper|less (expensive|costly|pricey|money)|more affordable|lower (the )?(price|cost|level|tier|budget)|bring (the )?(price|cost) down|reduce (the )?(price|cost)|save (some )?money|cut (the )?costs?|(a|one|the next) (level|tier|step) (down|lower|below)|too (expensive|pricey|costly|much money|much for me)|can(no|[’'])?t afford|downgrade|budget version|for less|go down( a level)?)\b/,
};
export const ASKS_LEVELS = /\b((three|3|two|different|various|all( the)?|several|each|every|the|other|my) (levels|tiers|price points|price levels|budgets|grades)|(levels|tiers|price points)\b[^.]{0,40}\b(same|this|that|my) (watch|look|design|one)|at (each|every|different|three|3) (level|price|budget)s?|good,? better,? best|show me (the )?(levels|tiers)|what (are|would be) (the|my) (levels|tiers)|in (three|different) (levels|tiers|budgets))\b/;
export const SOLID_GOLD = /\b(18 ?k(t|arat)?\b|18 ?ct\b|14 ?k(t)?\b|22 ?k\b|karat|carat gold|solid (\w+ )?gold|real gold|massive gold|full gold|gold all the way)/;
export const ASKS_COST = /\b(price|priced|cost|costs|how much|estimate|expensive|afford|budget)\b/;

export function mergeBudget(old, now) {
  if (!now) return old ?? null;
  const out = { ...(old ?? {}), ...Object.fromEntries(Object.entries(now).filter(([, v]) => v != null)) };
  // A new ceiling replaces an old range; "no limit" lifts the ceiling.
  if (now.max != null && now.min == null) delete out.min;
  if (now.max != null && now.about == null) delete out.about;
  if (now.max != null) { out.unlimited = false; if (now.level == null) delete out.level; }
  if (now.unlimited) { delete out.max; delete out.min; delete out.about; }
  if (now.level != null && now.max == null && !now.unlimited) { delete out.max; delete out.min; delete out.about; out.unlimited = false; }
  return out;
}
/** Words for a budget, for the client to recognise: "under $1,500", "the Essential level". */
export function budgetText(b) {
  if (!b) return '';
  const c = b.currency ?? 'USD';
  if (b.unlimited) return 'no fixed limit';
  if (b.about != null) return `around ${money(b.about, c)}`;
  if (b.min != null && b.max != null) return `${money(b.min, c)} to ${money(b.max, c)}`;
  if (b.max != null) return `under ${money(b.max, c)}`;
  if (b.min != null) return `from ${money(b.min, c)}`;
  return b.level ? `the ${LEVELS[b.level].label} level` : '';
}

/**
 * What these words say about money, or null: { min, max, about, currency, level, unlimited }.
 * Amounts in any common currency ("under 2,000", "around $5k", "5-10k", "₪8,000"), and words for a level.
 */
export function readBudget(text) {
  const words = String(text ?? '').toLowerCase();
  const all = [];
  const moneyTalk = /budget|spend|price|cost|afford|pay/.test(words);
  for (const m of words.matchAll(AMOUNT)) {
    const [whole, sym, digits, mult, unit] = m;
    const after = words.slice(m.index + whole.length), before = words.slice(0, m.index).replace(/\s*\b(of|is|at|a|an|the|us)?\s*$/, '').replace(/[:=]\s*$/, '');
    let n = Number(digits.replace(/,/g, ''));
    if (!Number.isFinite(n)) continue;
    // "18k gold" is a carat, not a sum.
    if (mult === 'k' && !sym && !unit && /^\s*(solid |yellow |rose |white |red |pink )?(gold|karat|carat|kt\b|ct\b)/.test(after)) continue;
    if (mult) n *= mult === 'million' ? 1e6 : 1e3;
    const marked = Boolean(sym || unit || mult);
    const unitless = marked || !NOT_MONEY.test(after);
    const cue = MAX_CUE.test(before) ? 'max' : MIN_CUE.test(before) ? 'min' : ABOUT_CUE.test(before) ? 'about' : null;
    all.push({ n, cue, currency: currencyOf(`${sym ?? ''} ${unit ?? ''}`), mult, index: m.index, end: m.index + whole.trimEnd().length, marked,
      sure: marked || (unitless && cue === 'max' && n >= 200) || (unitless && Boolean(cue) && moneyTalk && n >= 200) });
  }
  const at = all.findLastIndex((c) => c.sure), last = all[at];
  // "5-10k", "between 3,000 and 5,000": the figure just before, joined by a dash or a word, opens a range.
  const prev = last && all[at - 1] && /^\s*(-|–|—|to|and|or)\s*$/.test(words.slice(all[at - 1].end, last.index)) ? all[at - 1] : null;
  let out = null;
  if (last) {
    const currency = last.currency ?? prev?.currency ?? currencyOf(words);
    if (prev) {
      const lowN = !prev.mult && last.mult && prev.n * 1000 < last.n ? prev.n * 1000 : prev.n;
      out = { min: Math.min(lowN, last.n), max: Math.max(lowN, last.n), currency };
    } else if (last.cue === 'max') out = { max: last.n, currency };
    else if (last.cue === 'min') out = { min: last.n, currency };
    else out = { about: last.n, min: Math.round(last.n * 0.75), max: Math.round(last.n * 1.15), currency };
  }
  const level = !DIRECTION.up.test(words) && !DIRECTION.down.test(words) ? LEVEL_WORDS.find(([, re]) => re.test(words))?.[0] : null;
  if (UNLIMITED.test(words)) out = { unlimited: true, level: 3 };
  else if (level && !out) out = { level };
  if (out && !out.currency) delete out.currency;
  return out;
}

// ---------- levels: the same look, made three ways ----------
export const LEVELS = [null, { level: 1, label: 'Essential', line: 'the look, made soundly and simply' }, { level: 2, label: 'Signature', line: 'the look, on a better movement with fine hand finishing' }, { level: 3, label: 'Heirloom', line: 'the look in its noblest materials, finished by hand' }];
const EXOTIC = ['alligator', 'lizard', 'ostrich', 'cordovan'];
const plain = (c) => c.complications.every((k) => k === 'date');
const LADDER = { 1: ['tmi-nh35a', 'miyota-8215', 'seagull-st2130'], 2: ['sellita-sw200-1', 'miyota-9015'], 3: ['sellita-sw300-1', 'ljp-g100'] };
const an = (word) => (/^[aeio]/.test(word) ? 'an' : 'a');

/** The colour the case shows, whatever it is made of. */
export function hueOf(design) {
  const d = normalize(design);
  if (d.coating === 'dlc-black') return 'black';
  if (d.coating === 'pvd-rose') return 'rose';
  if (d.coating === 'pvd-gold') return /rose/i.test(getNote(d, 'PVD tone') ?? '') ? 'rose' : 'yellow';
  return { 'gold-yellow': 'yellow', 'gold-14k': 'yellow', 'gold-rose': 'rose', 'gold-white': 'white', platinum: 'white', bronze: 'bronze', ceramic: 'black', 'forged-carbon': 'carbon' }[d.caseMaterial] ?? (/titanium/.test(d.caseMaterial) ? 'titanium' : 'steel');
}
/** A gold-coloured case that is not solid gold: gold-tone PVD on steel, the tone noted for the watchmaker. */
export const goldLook = (hue, custom = '') => ({ caseMaterial: 'steel-316l', coating: hue === 'rose' ? 'pvd-rose' : 'pvd-gold', customWork: setNote(custom, 'PVD tone', null) });

function caseAt(d, level) {
  const hue = hueOf(d);
  if (hue === 'yellow' || hue === 'rose') return level === 3 ? { caseMaterial: `gold-${hue}`, coating: 'none', customWork: setNote(d.customWork, 'PVD tone', null) } : goldLook(hue, d.customWork);
  if (hue === 'white') return { caseMaterial: level === 3 ? d.caseMaterial : level === 2 ? 'steel-904l' : 'steel-316l', coating: 'none' };
  if (hue === 'steel') return { caseMaterial: level === 1 ? 'steel-316l' : level === 3 && d.purpose === 'dress' ? 'gold-white' : level === 3 ? 'steel-904l' : d.caseMaterial };
  if (hue === 'titanium') return { caseMaterial: level === 1 ? 'titanium-2' : 'titanium-5' };
  if (hue === 'black' && !(d.caseMaterial === 'ceramic' && level === 3)) return { caseMaterial: level === 1 ? 'steel-316l' : 'titanium-5', coating: 'dlc-black' };
  return {}; // bronze and forged carbon are their own look
}

function movementAt(d, level) {
  const c = CALIBERS[d.caliber];
  if (c.type !== 'automatic' || !plain(c)) return d.caliber; // a complication, a hand-wound or a quartz calibre is part of the watch: it stays
  const skeleton = d.dialFinish === 'skeleton';
  const list = skeleton ? (level === 3 ? ['ljp-g100', 'sellita-sw300-1'] : ['sellita-sw200-1']) : level === 3 && d.waterResistance > 50 ? [...LADDER[3]].reverse() : LADDER[level];
  return list.find((id) => (!d.dateWindow || CALIBERS[id].datePos) && derive({ ...d, caliber: id }).minCaseD <= d.caseDiameter) ?? d.caliber;
}

/**
 * The same watch to the eye at level 1 (Essential), 2 (Signature) or 3 (Heirloom): case colour, dial, hands,
 * markers and strap look are kept; what drives the cost changes. Returns a buildable design.
 */
export function atLevel(design, level) {
  const d = normalize(design);
  const next = { ...d, ...caseAt(d, level), quality: ['standard', 'fine', 'haute'][level - 1] };
  next.caliber = movementAt({ ...d, ...next }, level);
  next.crystal = level === 1 && d.waterResistance <= 100 && d.crystal !== 'acrylic' ? 'mineral' : d.crystal === 'mineral' ? 'sapphire' : d.crystal;
  next.arCoating = ['none', 'inside', 'both'][level - 1];
  // An exotic leather becomes calf embossed with its grain at the first level, and comes back above it.
  const embossed = getNote(next, 'Strap')?.match(/embossed with an? (\w+) grain/)?.[1];
  if (level === 1 && EXOTIC.includes(d.strap) && d.strap !== 'cordovan') Object.assign(next, { strap: 'calf', customWork: setNote(next.customWork, 'Strap', `calf embossed with ${an(d.strap)} ${d.strap} grain`) });
  else if (level > 1 && d.strap === 'calf' && embossed && OPTIONS.strap[embossed]) Object.assign(next, { strap: embossed, customWork: setNote(next.customWork, 'Strap', null) });
  if (d.gem === 'diamond' && level < 3) next.gem = 'lab-diamond';
  if (d.gem === 'lab-diamond' && level === 3) next.gem = 'diamond';
  if (d.dialFinish === 'enamel' && d.dialArt === 'classic' && level === 1) next.dialFinish = 'lacquer';
  if (d.dialFinish === 'lacquer' && level === 3 && !d.dateWindow) next.dialFinish = 'enamel';
  // the newer choices follow the level too: how closely it is timed, whether the movement is dressed, how the stones are graded, what is stamped and sewn by hand
  const cal = CALIBERS[next.caliber], mech = !isElectric(cal);
  next.accuracy = !mech || level === 1 ? 'delivered' : level === 3 && cal.origin === 'Switzerland' ? 'chronometer' : 'regulated';
  next.movementDecor = mech && level > 1 && next.caseback === 'display' ? (d.movementDecor === 'custom-rotor' && cal.type === 'automatic' ? 'custom-rotor' : 'decorated') : 'plain';
  if (d.gem !== 'none') next.gemGrade = ['good', 'fine', 'top'][level - 1];
  next.hallmark = level === 3 && CASE_MATERIALS[next.caseMaterial].precious ? 'assay' : 'maker';
  if (LEATHERS.includes(next.strap)) Object.assign(next, { strapMake: level === 3 ? 'hand' : 'workshop', leatherGrade: 'full-grain' });
  const fixed = autofix(next);
  // The look is the client's: a level never changes the size or shape to make itself fit.
  return fixed.design.caseDiameter === d.caseDiameter && fixed.design.caseShape === d.caseShape ? fixed.design : autofix({ ...next, caliber: d.caliber }).design;
}

/** Which level a design sits at now. */
export function levelOf(design) {
  const d = normalize(design);
  if (CASE_MATERIALS[d.caseMaterial].precious || d.quality === 'haute') return 3;
  return d.quality === 'standard' ? 1 : 2;
}
const middle = (est) => Math.sqrt(est.low * est.high);
/** The highest level of this look whose likely price sits inside the budget; 1 when none does. */
export function levelFor(design, budget) {
  if (!budget) return 2;
  if (budget.unlimited) return 3;
  if (budget.max == null) return budget.level ?? (budget.min != null ? 3 : 2);
  const max = budget.max * (USD_PER[budget.currency] ?? 1);
  return [3, 2, 1].find((l) => middle(estimate(atLevel(design, l))) <= max) ?? 1;
}
/** 'inside' | 'tight' | 'over' | 'far over': where an estimate sits against the most the client wants to spend; null with no ceiling. */
export function against(est, budget) {
  if (!budget || budget.max == null) return null;
  const max = budget.max * (USD_PER[budget.currency] ?? 1);
  return est.low > max * 1.5 ? 'far over' : est.low > max ? 'over' : middle(est) > max ? 'tight' : 'inside';
}

export const ACCURACY_WORDS = {
  delivered: 'As it leaves the factory: usually within 20 to 40 seconds a day, and you reset it about once a week.',
  regulated: 'Your watchmaker tunes it on a timing machine in several positions, to about 10 seconds a day, and gives you the test sheet.',
  chronometer: 'An independent Swiss office tests the bare movement for 15 days: it may lose 4 or gain 6 seconds a day, and the certificate comes with the watch.',
};
/** The seconds-a-day promise of a design, in one plain sentence. */
export const accuracyPromise = (design) => {
  const d = normalize(design), c = CALIBERS[d.caliber];
  return isElectric(c) ? 'It runs on a quartz crystal: within about 15 to 20 seconds a month, with nothing to adjust.' : ACCURACY_WORDS[d.accuracy];
};
export const sameDesign = (a, b) => JSON.stringify(normalize(a)) === JSON.stringify(normalize(b));
const low = (t) => `${t.charAt(0).toLowerCase()}${t.slice(1)}`;
const cap = (t) => `${t.charAt(0).toUpperCase()}${t.slice(1)}`;
export const caseName = (d) => (d.coating === 'pvd-gold' || d.coating === 'pvd-rose' ? `${hueOf(d) === 'rose' ? 'rose-gold' : 'gold'}-tone PVD on ${CASE_MATERIALS[d.caseMaterial].name}` : d.coating === 'dlc-black' ? `black DLC on ${CASE_MATERIALS[d.caseMaterial].name}` : CASE_MATERIALS[d.caseMaterial].name);

/** What differs between two versions of the same look, and what each difference buys. */
export function differences(from, to) {
  const a = normalize(from), b = normalize(to), xa = derive(a), xb = derive(b), out = [];
  if (a.caseMaterial !== b.caseMaterial || a.coating !== b.coating) {
    const solid = CASE_MATERIALS[b.caseMaterial].precious, was = CASE_MATERIALS[a.caseMaterial].precious;
    out.push(`Case: ${caseName(b)} instead of ${caseName(a)}. ${solid && !was ? `The colour goes right through the metal, so it can be polished and refinished for generations and never wears through; hallmarked, with real metal value, and about ${xb.weight} g on the wrist instead of ${xa.weight} g.`
      : was && !solid ? `The same colour to the eye at a fraction of the metal cost; ${b.coating !== 'none' ? 'the coating is a hard thin layer that can wear at sharp edges after years and cannot be re-polished like solid gold' : 'there is no precious metal in it'}; about ${xb.weight} g instead of ${xa.weight} g.`
        : b.coating !== a.coating && b.coating !== 'none' ? 'The colour is a hard coating over the metal: durable, though it cannot be re-polished.'
          : /904/.test(b.caseMaterial) ? 'A steel with more nickel and chromium: it resists corrosion better and takes a brighter polish; harder on the tools.'
            : /titanium-5/.test(b.caseMaterial) ? 'The harder titanium alloy: it scratches less and can be polished, where Grade 2 stays matte.'
              : `About ${xb.weight} g on the wrist instead of ${xa.weight} g.`}`);
  }
  if (a.caliber !== b.caliber) {
    const ca = xa.caliber, cb = xb.caliber;
    const facts = [cb.origin !== ca.origin && `made in ${cb.origin} rather than ${ca.origin}`, cb.vph && ca.vph && cb.vph !== ca.vph && `${cb.vph.toLocaleString('en-US')} beats an hour against ${ca.vph.toLocaleString('en-US')}, so the seconds hand ${cb.vph > ca.vph ? 'sweeps more smoothly' : 'steps a little more visibly'}`,
      cb.reserve && ca.reserve && Math.abs(cb.reserve - ca.reserve) >= 5 && `${cb.reserve} hours of reserve against ${ca.reserve}`, xb.thickness !== xa.thickness && `the watch is ${xb.thickness} mm thick instead of ${xa.thickness} mm`].filter(Boolean);
    out.push(`Movement: ${cb.name} instead of ${ca.name}${facts.length ? `: ${facts.join('; ')}` : ''}. ${cb.upkeep}`);
  }
  if (a.accuracy !== b.accuracy) out.push(`Accuracy: ${low(OPTIONS.accuracy[b.accuracy])} instead of ${low(OPTIONS.accuracy[a.accuracy])}. ${ACCURACY_WORDS[b.accuracy]}`);
  if (a.quality !== b.quality) out.push(`Finishing: ${low(OPTIONS.quality[b.quality])} instead of ${low(OPTIONS.quality[a.quality])}. ${{ standard: 'Clean machine finishing, checked and assembled by hand: nothing is wrong with it, it is simply fewer bench hours.', fine: 'Bevels, brushing and polish are finished by hand wherever they show: days of bench time rather than hours.', haute: 'Every surface, seen or unseen, is finished by hand (bevels, black polish, engraving cut with a graver rather than a machine): weeks of bench time, and the part of a watch that cannot be added later.' }[b.quality]}`);
  if (a.crystal !== b.crystal) out.push(`Crystal: ${low(OPTIONS.crystal[b.crystal])} instead of ${low(OPTIONS.crystal[a.crystal])}. ${b.crystal === 'sapphire' ? 'Sapphire is very hard to scratch; it will look new in twenty years.' : 'It scratches sooner than sapphire and is cheap to replace when it does.'}`);
  if (a.strap !== b.strap) out.push(`Strap: ${low(OPTIONS.strap[b.strap])}${getNote(b, 'Strap') ? ` (${getNote(b, 'Strap')})` : ''} instead of ${low(OPTIONS.strap[a.strap])}${getNote(a, 'Strap') ? ` (${getNote(a, 'Strap')})` : ''}. ${EXOTIC.includes(b.strap) ? 'The real skin: deeper scales, a longer life, and CITES papers where the law asks for them.' : 'The same look from a pace away, at a fraction of the price, and easy to replace.'}`);
  if (a.gem !== b.gem) out.push(`Stones: ${low(GEMS[b.gem].name)} instead of ${low(GEMS[a.gem].name)}. ${b.gem === 'diamond' ? 'Identical to the eye and under a loupe; what you pay for is rarity and resale.' : 'The same stone in every optical and physical respect, grown rather than mined, at a fraction of the price.'}`);
  if (a.dialFinish !== b.dialFinish) out.push(`Dial: ${low(OPTIONS.dialFinish[b.dialFinish])} instead of ${low(OPTIONS.dialFinish[a.dialFinish])}. ${b.dialFinish === 'enamel' ? 'Glass fired in a kiln: the colour has a depth lacquer cannot reach and never fades; failed firings are part of the price.' : 'The same colour and gloss; it lacks only the depth and permanence of fired enamel.'}`);
  return out;
}

/** The levels of one look, lowest first: [{ level, label, design, estimate, why, story }]. `why` says what differs from the level below, and what it buys. */
export function levels(design, currency) {
  const made = [1, 2, 3].map((l) => atLevel(design, l));
  return made.map((d, i) => {
    const est = estimate(d), below = made[i - 1], { label, line } = LEVELS[i + 1];
    const x = derive(d);
    const why = below ? differences(below, d) : [
      `Case: ${caseName(d)}, the same shape, size and colour as the levels above.`, `Movement: ${x.caliber.name}, made in ${x.caliber.origin}. ${x.caliber.upkeep}`,
      `Finishing: ${low(OPTIONS.quality[d.quality])}. Clean machine finishing, checked and assembled by hand.`, `${OPTIONS.crystal[d.crystal]} crystal and ${low(OPTIONS.strap[d.strap])} strap${getNote(d, 'Strap') ? ` (${getNote(d, 'Strap')})` : ''}.`,
    ];
    return { level: i + 1, label, design: d, estimate: priced(est, currency), why: why.slice(0, 5), story: `${cap(line)}. Roughly ${rangeText(est, currency)}.` };
  }).filter((t, i, all) => i === 0 || !sameDesign(t.design, all[i - 1].design));
}

// ---------- size and fit ----------
const half = (n) => Math.round(n * 2) / 2;
export const lugFor = (diameter) => LUG_WIDTHS.reduce((a, b) => (Math.abs(b - diameter / 2) < Math.abs(a - diameter / 2) ? b : a));
/** A design at another width, with the strap width moved along when it would fall out of proportion. */
export function resized(design, diameter) {
  const d = normalize({ ...design, caseDiameter: diameter });
  const ratio = d.lugWidth / d.caseDiameter;
  return ratio > 0.62 || ratio < 0.43 ? { ...d, lugWidth: lugFor(d.caseDiameter) } : d;
}
const STYLE_SIZE = { dress: 37, dive: 41, field: 38, travel: 40, chrono: 40, everyday: 39 };
const STYLE_SHIFT = { dress: -2, dive: 1, chrono: 1, travel: 1, field: 0, everyday: 0 };
export const usualSize = (purpose) => STYLE_SIZE[purpose] ?? 39;

/** { diameter, lugToLug, thickness, wristMin, wristMax }: the wrists (cm round) this watch suits, by rule of thumb. */
export function fitOf(design) {
  const d = normalize(design), x = derive(d);
  const wristMin = Math.ceil((x.lugToLug / 3.1) * 2) / 2;
  const wristMax = Math.max(wristMin, Math.floor((x.caseLength / (x.shape.ratio > 1 ? 2.6 : 2.05)) * 2) / 2);
  return { diameter: d.caseDiameter, lugToLug: x.lugToLug, thickness: x.thickness, wristMin, wristMax };
}
/** The width that suits a wrist for this design: { diameter, largest, wristWidth }. Never below what the movement needs. */
export function sizeFor(wristCm, design) {
  const d = normalize({ ...design, wrist: wristCm }), x = derive(d);
  const lugs = x.lugToLug - x.caseLength;
  const largest = Math.floor(((x.wristWidth - lugs) / x.shape.ratio) * 2) / 2;
  const ideal = (wristCm * 2.3 + (STYLE_SHIFT[d.purpose] ?? 0)) / x.shape.ratio - (d.caseShape === 'square' ? 3 : 0);
  const diameter = Math.min(RANGES.caseDiameter[1], Math.max(x.minCaseD, RANGES.caseDiameter[0], half(Math.min(ideal, largest))));
  return { diameter, largest, wristWidth: x.wristWidth };
}
/** One line on how a watch wears: on the wrist, under a cuff, and whether it looks larger or smaller than its figure. */
export function wearLine(design, wristKnown = true) {
  const d = normalize(design), x = derive(d);
  const over = Math.round((x.lugToLug - x.wristWidth) * 10) / 10;
  const wrist = !wristKnown ? '' : over > 0 ? `overhangs a ${d.wrist} cm wrist by ${over} mm, so the lugs stand off its edges`
    : over > -6 ? `fills a ${d.wrist} cm wrist to its edges, a present, modern fit` : `sits well inside a ${d.wrist} cm wrist, a classic fit`;
  const cuff = x.thickness <= 9.5 ? 'slides under a shirt cuff' : x.thickness <= 12.5 ? 'passes under most cuffs' : 'stands proud of a tight cuff';
  const open = x.dialD / d.caseDiameter;
  const eye = open > 0.86 ? '; the wide dial opening makes it look larger than its figure' : open < 0.76 ? '; the broad bezel makes it look smaller than its figure' : '';
  return `${[wrist, cuff].filter(Boolean).join('; ')}${eye}`;
}
/** In plain words why lug to lug matters, for a known wrist. */
export const lugRule = (wristCm) => `A ${wristCm} cm wrist is about ${Math.round(wristCm * 3.1 * 10) / 10} mm across the top, and a watch looks right when its length from lug tip to lug tip stays inside that: the lugs then rest on the wrist instead of hanging over its edges.`;
export const MEASURE = 'wrap a strip of paper round your wrist where the watch will sit, mark where it meets, and measure the strip';

/** The wrist the client names, in cm: "my wrist is 16.5 cm", "6.5 inch wrist", "a small wrist". Null when none. */
export function readWrist(text) {
  const words = String(text ?? '').toLowerCase();
  if (!/wrist/.test(words)) return null;
  const n = '(\\d{1,3}(?:[.,]\\d+)?)\\s*(cm\\b|centimet(?:re|er)s?|mm\\b|millimet(?:re|er)s?|in\\b|inch(?:es)?|["”″])';
  const m = words.match(new RegExp(`wrist[^\\d]{0,30}${n}`)) ?? words.match(new RegExp(`${n}[^\\d.]{0,12}wrist`));
  if (m) {
    const v = Number(m[1].replace(',', '.')), u = m[2];
    const cm = /^(in|["”″])/.test(u) ? v * 2.54 : /^m/.test(u) ? v / 10 : v;
    return cm >= 10 && cm <= 27 ? { cm: half(cm), exact: true, said: m[0] } : null;
  }
  const bare = words.match(/wrist (is |of |measures |: ?)?(about |around )?(\d{2}(?:[.,]\d)?)\b(?!\s*(mm|k\b|\$))/);
  if (bare) { const v = Number(bare[3].replace(',', '.')); if (v >= 11 && v <= 26) return { cm: half(v), exact: true, said: bare[0] }; }
  const small = words.match(/\b(small|slim|slender|thin|narrow|tiny|skinny)\b[^.]{0,12}wrists?/), big = words.match(/\b(big|large|thick|wide|broad)\b[^.]{0,12}wrists?/);
  if (small) return { cm: 15.5, exact: false, said: small[0] };
  if (big) return { cm: 19, exact: false, said: big[0] };
  return null;
}
export const ASKS_SIZES = /\b((three|3|two|different|various|a few|other|some|the|all the) sizes|show me (the )?sizes?|size (options|comparison|choices)|compare (the )?sizes|which size|what size (should|would|do|is (best|right))|in (three|different|a few) sizes|sizes? side by side)\b/;

/** Up to three widths of the same design around a centre, each buildable: smaller, centre, larger. */
export function sizes(design, centre) {
  const d = normalize(design), min = Math.max(derive(d).minCaseD, RANGES.caseDiameter[0]), max = RANGES.caseDiameter[1];
  const step = centre >= 34 ? 2 : 1.5;
  const mid = Math.min(max - step, Math.max(min + step, half(centre)));
  return [mid - step, mid, mid + step].filter((v) => v >= min && v <= max).map((v) => autofix(resized(d, v)).design).filter((v, i, all) => all.findIndex((o) => o.caseDiameter === v.caseDiameter) === i);
}

// ---------- movements by origin ----------
export const ORIGINS = [['Switzerland', /\bswiss\b|switzerland/, 'Swiss'], ['Japan', /\bjapan(ese)?\b/, 'Japanese'], ['China', /\bchin(a|ese)\b/, 'Chinese'], ['Germany', /\bgerman(y)?\b|glash[uü]tte/, 'German']];
/** The calibre of another origin (and optionally type) that keeps this watch's functions and fits its case; null when the catalogue has none. */
export function calibreOf(design, { origin, type } = {}) {
  const d = normalize(design), c = CALIBERS[d.caliber];
  const kind = type ?? c.type;
  const needs = c.complications.filter((k) => ['chrono', 'gmt'].includes(k));
  const list = Object.entries(CALIBERS).filter(([id, o]) => id !== d.caliber && (!origin || o.origin === origin) && o.type === kind
    && needs.every((k) => o.complications.includes(k)) && (!d.dateWindow || o.datePos) && (d.dialFinish !== 'skeleton' || o.type !== 'quartz')
    && derive({ ...d, caliber: id }).minCaseD <= d.caseDiameter);
  // Nearest in character first: the same sub-dials and functions, then the same height.
  const far = (o) => (JSON.stringify(o.subdials) === JSON.stringify(c.subdials) ? 0 : 10) + (o.complications.includes('openheart') !== c.complications.includes('openheart') ? 10 : 0)
    + (o.complications.includes('gmt') !== c.complications.includes('gmt') ? 10 : 0) + Math.abs(o.height - c.height)
    + 10 * o.complications.filter((k) => !c.complications.includes(k)).length; // never a moon phase or a gauge nobody asked for
  return list.sort((a, b) => far(a[1]) - far(b[1]))[0]?.[0] ?? null;
}
export const GERMAN = 'No German calibre is sold as a loose movement to independent workshops today. A German-made watch at this scale takes a Swiss base, then decorated and regulated in Germany (a three-quarter plate, a swan-neck regulator, blued screws)';

// ---------- the build: one component at a time ----------
export const PART_LABEL = { case: 'Case', bezel: 'Bezel and stones', dial: 'Dial', markers: 'Hour markers', hands: 'Hands', crystal: 'Crystal', crown: 'Crown', strap: 'Strap', movement: 'Movement' };
const note = (d, key, value) => ({ customWork: setNote(d.customWork, key, value) });

function rawChoices(key, d, state) {
  const x = derive(d), c = x.caliber, hue = hueOf(d);
  const out = [];
  const add = (label, patch, why, more = false) => out.push({ label, patch, note: why, more });
  const MORE = true; // asked only when the client wants more detail
  if (key === 'case') {
    if (hue === 'yellow' || hue === 'rose') {
      add(`${hue === 'rose' ? 'Rose-gold' : 'Gold'}-tone PVD on steel`, goldLook(hue, d.customWork), 'The colour of gold as a hard coating over steel: light, tough, and it cannot be re-polished if it wears at an edge.');
      add(`Solid 18K ${hue} gold`, { caseMaterial: `gold-${hue}`, coating: 'none', customWork: setNote(d.customWork, 'PVD tone', null) }, 'Gold all the way through: heavier on the wrist, hallmarked, re-polishable for generations.');
      add('Bronze', { caseMaterial: 'bronze', coating: 'none', customWork: setNote(d.customWork, 'PVD tone', null) }, 'A warm solid metal with no coating to wear; it darkens to its own patina, so it will not stay the colour of gold.');
    } else if (hue === 'black') {
      add('Black DLC on steel', { caseMaterial: 'steel-316l', coating: 'dlc-black' }, 'A very hard black coating over steel: the accessible way to a black watch.');
      add('Black DLC on Grade 5 titanium', { caseMaterial: 'titanium-5', coating: 'dlc-black' }, 'The same black, about 40% lighter on the wrist.');
      add('Black ceramic', { caseMaterial: 'ceramic', coating: 'none', caseFinish: 'polished' }, 'Black right through and almost impossible to scratch; it can shatter on a hard knock and needs a specialist maker.');
    } else {
      add('316L steel', { caseMaterial: 'steel-316l', coating: 'none' }, 'The standard of watchmaking: tough, easy to refinish, easy for any maker.');
      add('904L steel', { caseMaterial: 'steel-904l', coating: 'none' }, 'More corrosion-resistant, with a slightly brighter polish; harder on the tools.');
      add('Grade 5 titanium', { caseMaterial: 'titanium-5', coating: 'none' }, 'About 45% lighter and kind to the skin; a shade greyer than steel.');
      add(d.caseMaterial === 'gold-white' ? '950 platinum' : '18K white gold', { caseMaterial: d.caseMaterial === 'gold-white' ? 'platinum' : 'gold-white', coating: 'none' }, 'The white metal look in precious metal: roughly twice the weight, hallmarked, and the largest single cost in the watch.');
    }
  }
  if (key === 'bezel') {
    if (d.gem !== 'none') {
      add('Laboratory-grown diamonds', { gem: 'lab-diamond' }, 'The same stone in every optical and physical respect, grown rather than mined.');
      add('Natural diamonds', { gem: 'diamond' }, 'Identical to the eye; you pay for rarity and resale.');
      if (d.bezel === 'gemset') add(d.gemSetting === 'baguette' ? 'Brilliant-cut stones' : 'Baguette-cut stones', { gemSetting: d.gemSetting === 'baguette' ? 'bezel' : 'baguette' }, d.gemSetting === 'baguette' ? 'Round stones in a row: more sparkle, far less cutting work.' : 'Long step-cut stones set edge to edge: each is cut to its neighbour, so it is several times the work.', MORE);
      add('No stones', { gem: 'none', ...(d.bezel === 'gemset' && { bezel: 'smooth' }) }, 'The metal alone; it changes the look, and removes the setter’s hours.');
    } else if (!BEZELS[d.bezel].rotating && d.bezel !== 'tachymeter') {
      for (const [id, why] of [['smooth', 'A plain polished ring: the least work, and the quietest frame for the dial.'], ['stepped', 'Two polished steps: a little more depth for a little more turning.'], ['coin', 'A fine milled edge, cut on the lathe.'], ['fluted', 'Deep flutes that catch the light: more machining and hand polishing.']]) add(BEZELS[id].name, { bezel: id }, `${why} It changes the outline a little.`);
    } else {
      const colour = d.bezelColor === 'metal' ? 'black' : d.bezelColor;
      add(`Ceramic insert, ${colour}`, { bezelColor: colour, bezelInsert: 'ceramic' }, 'A ceramic scale ring: it does not fade or scratch.');
      add('Engraved metal scale', { bezelColor: 'metal' }, 'The scale cut straight into the metal: a tool-watch look that picks up wear honestly.');
      add(`Aluminium insert, ${colour}`, { bezelColor: colour, bezelInsert: 'aluminium' }, 'The traditional ring: it scratches and fades into a vintage look, and costs little to replace.');
      add(`Sapphire insert, ${colour}`, { bezelColor: colour, bezelInsert: 'sapphire' }, 'A glass-like ring with a deep shine; it can shatter from a sharp knock.');
      add('Ceramic insert, blue', { bezelColor: 'blue', bezelInsert: 'ceramic' }, 'The same ring in blue.', MORE);
      if (BEZELS[d.bezel].rotating) add('60 clicks instead of 120', { bezelClicks: '60' }, 'One click a minute: a firmer, simpler action.', MORE);
    }
  }
  if (key === 'dial') {
    if (d.dialFinish === 'skeleton') {
      add('Openworked by machine, finished by hand', { quality: 'fine' }, 'The bridges are cut by wire or laser, then bevelled by hand: the sensible way to a skeleton.');
      add('Sawn and bevelled entirely by hand', { quality: 'haute' }, 'A piercing saw and files, every inner angle polished: weeks of work, and it shows under a loupe.');
      add('Frosted bridges', { bridgeFinish: 'frosted' }, 'A matte, sparkling surface instead of a straight grain.');
    } else if (d.dialFinish === 'guilloche') {
      add('Guilloché, stamped or CNC-cut', { patternMake: 'cnc', customWork: setNote(d.customWork, 'Dial', null) }, 'The same pattern made by machine: crisp and regular, at a fraction of the hours.');
      add('Guilloché, hand-turned on a rose engine', { patternMake: 'hand', customWork: setNote(d.customWork, 'Dial', null) }, 'Cut line by line by a guillocheur: the light moves across it differently, and few workshops can do it.');
      add('Lacquer in the same colour', { dialFinish: 'lacquer' }, 'A smooth, deep gloss instead of the cut pattern.');
    } else {
      add('Lacquer', { dialFinish: 'lacquer' }, 'Layers of lacquer polished flat: deep gloss in your colour.');
      add('Grand feu enamel', { dialFinish: 'enamel', dialArt: 'classic', dateWindow: false }, 'Glass fired in a kiln: it never fades. No date window, because cutting one risks cracking it.');
      add('Sunburst', { dialFinish: 'sunburst' }, 'A brushed metal dial under coloured lacquer: it flares as the wrist turns.');
      add('Guilloché, engine-turned', { dialFinish: 'guilloche', dialArt: 'barleycorn' }, 'A cut pattern under your colour: more work, more life in the light.');
      add('Gradient (fumé)', { dialFinish: 'gradient' }, 'Your colour bright at the centre, falling to near black at the rim.', MORE);
      if (dateHour(d)) add('Date disc matched to the dial', { dateDisc: 'matched' }, 'The date wheel printed in the dial colour, so the window does not stand out.', MORE);
      if (dateHour(d) && d.datePosition !== 'at-6') add('Date at 6', { datePosition: 'at-6' }, 'The window moves to 6, which keeps the dial symmetrical.', MORE);
    }
  }
  if (key === 'markers') {
    if (d.markers !== 'none' && d.dialFinish !== 'skeleton') {
      add('Printed', { markerMake: 'printed', customWork: setNote(d.customWork, 'Markers', null) }, 'Pad-printed in lacquer: flat, crisp, and the least work.');
      add('Applied', { markerMake: 'applied', customWork: setNote(d.customWork, 'Markers', null) }, 'Separate polished pieces fixed through the dial: they catch the light and give the dial depth.');
    }
    if (d.lume === 'none') add('With lume', { lume: 'bgw9' }, 'Super-LumiNova on markers and hands, so the time reads in the dark.');
    else add('No lume', { lume: 'none' }, 'A cleaner, dressier dial that cannot be read in the dark.');
    if (d.markerColor !== 'gilt') add('Gilt markers', { markerColor: 'gilt' }, 'The markers in a gold tone; it changes the look a little.', MORE);
    if (d.lume !== 'none') {
      add('Extra-strong glow grade', { lumeGrade: 'strong' }, 'A premium grade of the same paint that stays readable much longer into the night.', MORE);
      add('Vintage cream glow', { lume: 'cream' }, 'A warm beige tone, like an old watch; a little dimmer.', MORE);
      add('Whole dial glows', { lumeDial: 'full' }, 'The whole face lights up at night; by day the dial is pale.', MORE);
    }
  }
  if (key === 'hands') {
    add('Stamped and plated', note(d, 'Hands', 'stamped and plated'), 'Cut by a press and plated: perfectly sound, flat under a loupe.');
    add('Diamond-cut and hand-polished', note(d, 'Hands', 'diamond-cut, bevelled and hand-polished'), 'Each hand cut with facets and polished: they flash as they turn.');
    if (d.handColor === 'blued') {
      add('Flame-blued steel', note(d, 'Hands', 'steel, flame-blued by hand, hand-polished'), 'Polished steel heated until it turns blue: the colour shifts from black to electric blue with the light.');
      add('Blue lacquer', { handColor: 'blue-painted', customWork: setNote(d.customWork, 'Hands', null) }, 'The colour of blued steel, painted: flat and even, without the play of light.');
    }
    if (d.handColor === 'blue-painted') add('Flame-blued steel', { handColor: 'blued' }, 'Polished steel heated until it turns blue: the colour shifts from black to electric blue with the light.');
    if (d.lume !== 'none') add(d.handLume === 'plain' ? 'Glowing hands' : 'Plain hands, no glow', { handLume: d.handLume === 'plain' ? 'lumed' : 'plain' }, d.handLume === 'plain' ? 'The hands are filled with the same glowing paint as the markers.' : 'Polished metal only: dressier, and unreadable in the dark.', MORE);
  }
  if (key === 'crystal') {
    add('Mineral glass', { crystal: 'mineral' }, 'Hardened glass: it scratches sooner and costs little to replace.');
    add('Sapphire', { crystal: 'sapphire', crystalShape: d.crystalShape === 'box' ? 'flat' : d.crystalShape }, 'Very hard to scratch; the standard of fine watchmaking.');
    add('Box sapphire', { crystal: 'sapphire', crystalShape: 'box' }, 'A tall vintage-profile sapphire: it bends the light at the edge and adds about a millimetre of height.');
    add('Double anti-reflective coating', { arCoating: 'both' }, 'Coated inside and out: the crystal all but disappears; the outer coat can show fine marks in time.');
  }
  if (key === 'crown') {
    add(d.crown === 'screw-down' ? 'Push-pull crown' : 'Screw-down crown', { crown: d.crown === 'screw-down' ? 'push-pull' : 'screw-down' }, d.crown === 'screw-down' ? 'Simpler to wind and set every day; sealed for rain and washing rather than swimming.' : 'It screws against a gasket: the safe choice near water, one more step when setting.');
    add('Cabochon-set crown', { crownStyle: 'cabochon' }, 'A small polished stone set in the crown: a jeweller’s touch.');
    add('Ribbed onion crown', { crownStyle: 'onion' }, 'Larger and easier to grip: a classical shape.');
    add(d.crownGuards === 'guards' ? 'No crown guards' : 'Crown guards', { crownGuards: d.crownGuards === 'guards' ? 'none' : 'guards' }, d.crownGuards === 'guards' ? 'A clean case side; the crown takes every knock.' : 'Case shoulders rise each side of the crown and take the knocks for it.', MORE);
    if (d.crownPosition !== '9') add('Crown on the left', { crownPosition: '9' }, 'Mirrored for wearing on the right wrist; the movement is turned half a circle.', MORE);
  }
  if (key === 'strap') {
    if (d.strap === 'bracelet' || d.strap === 'milanese') {
      add('On alligator instead', { strap: 'alligator' }, 'Lighter and dressier than metal; not for water.');
      add('On rubber instead', { strap: 'rubber' }, 'Light, waterproof and comfortable in heat.');
    } else {
      if (EXOTIC.includes(d.strap) && d.strap !== 'cordovan') add(`Calf embossed with ${an(d.strap)} ${d.strap} grain`, { strap: 'calf', customWork: setNote(d.customWork, 'Strap', `calf embossed with ${an(d.strap)} ${d.strap} grain`) }, 'The same look from a pace away; it wears like calf and is easy to replace.');
      else add('Genuine alligator', { strap: 'alligator', customWork: setNote(d.customWork, 'Strap', null) }, 'The real skin, with deep scales and a long life; CITES papers apply.');
      if (d.strap !== 'cordovan') add('Shell cordovan', { strap: 'cordovan', customWork: setNote(d.customWork, 'Strap', null) }, 'Dense, smooth horse leather that rolls rather than creases and lasts for decades.');
    }
    const metal = METAL_BANDS.includes(d.strap);
    if (metal) add('Clasp with quick adjustment', { clasp: 'micro' }, 'The clasp slides a few millimetres without tools, for hot days and swelling wrists; it is a little longer.');
    else add('Folding deployant clasp', { clasp: 'folding', customWork: setNote(d.customWork, 'Buckle', null) }, 'The strap is never bent sharply, so it lasts longer, and the watch cannot fall while you fasten it. On a gold watch the clasp is gold too.');
    if (state?.wrist) add(`Cut to your ${state.wrist} cm wrist`, note(d, 'Strap length', `cut for a ${state.wrist} cm wrist, buckle centred under the wrist`), 'Made to your length instead of a standard one, so the buckle sits centred and no long tail is left over.', MORE);
    else if (LEATHERS.includes(d.strap)) add('Lined in rubberised calf', { strapLining: 'rubberised', customWork: setNote(d.customWork, 'Strap lining', null) }, 'A lining that shrugs off sweat and water: the strap lasts years longer.', MORE);
    if (d.strap === 'bracelet') {
      add('Screwed links', { braceletFix: 'screws' }, 'Links held by small screws, easy to resize at home; check them once a year.', MORE);
      add('Tapered toward the clasp', { braceletTaper: 'taper' }, 'The bracelet slims toward the clasp: lighter under the wrist and more elegant.', MORE);
    }
    add('Quick-release bars', { strapBars: 'quick' }, 'A small lever frees the strap in seconds, so you can change straps without tools.', MORE);
  }
  if (key === 'movement') {
    for (const [origin, , adjective] of ORIGINS) {
      const id = origin !== c.origin && calibreOf(d, { origin });
      if (id) add(`${CALIBERS[id].name} (${adjective})`, { caliber: id, customWork: setNote(d.customWork, 'Movement grade', null) }, `${CALIBERS[id].note}. ${CALIBERS[id].upkeep}`);
    }
    if (c.type !== 'quartz') {
      const clear = setNote(d.customWork, 'Movement grade', null);
      add('Regulated by your watchmaker', { accuracy: 'regulated', customWork: clear }, 'Tuned on a timing machine to about 10 seconds a day: the best-value step in accuracy.', MORE);
      add('Decorated, regulated in five positions', { accuracy: 'regulated', movementDecor: 'decorated', customWork: clear }, 'The same calibre dressed with striped bridges and blued screws: nicer to see through the back and timed more closely.', MORE);
      add('Certified chronometer', { accuracy: 'chronometer', movementDecor: 'decorated', customWork: clear }, 'Tested for 15 days by the independent Swiss office, to between 4 seconds slow and 6 fast a day: proof on paper, for a Swiss movement.', MORE);
    }
  }
  return out;
}

/**
 * One step of the build: { key, label, step, of, current, choices: [{ label, patch, estimateDelta, note }], recommended, total }.
 * Every choice is buildable and differs from the watch as it is; "Keep as is" is always a valid answer.
 * `parts` is { keys, fields(key) } from the drawing's own part map.
 */
export function componentStep(design, key, state = {}, parts = {}) {
  const d = normalize(design), before = estimate(d), currency = state.budget?.currency;
  const fields = parts.fields?.(key) ?? [];
  const seen = [];
  const detail = state.build?.detail === key || state.detail === true;
  const choices = rawChoices(key, d, state).filter((ch) => detail || !ch.more).flatMap((ch) => {
    const wish = normalize({ ...d, ...ch.patch }), fixed = autofix(wish);
    if (sameDesign(fixed.design, d) || Object.keys(ch.patch).some((k) => fixed.design[k] !== wish[k])) return [];
    const id = JSON.stringify(fixed.design);
    if (seen.includes(id)) return [];
    seen.push(id);
    // The patch is everything that moves, so that applying it alone gives a buildable watch.
    const patch = Object.fromEntries(Object.keys(d).filter((k) => fixed.design[k] !== d[k]).map((k) => [k, fixed.design[k]]));
    return [{ label: ch.label, patch, estimateDelta: deltaOf(before, estimate(fixed.design), currency), note: ch.note }];
  }).slice(0, detail ? 6 : 4);
  // The recommendation follows the budget: the choice that the client's level of this look would take.
  let recommended = 'Keep as is';
  if (state.budget) {
    const target = atLevel(d, levelFor(d, state.budget));
    const real = (ch) => Object.keys(ch.patch).filter((k) => k !== 'customWork' && (!fields.length || fields.includes(k)));
    const want = choices.find((ch) => real(ch).length && real(ch).every((k) => target[k] === ch.patch[k]));
    if (want) recommended = want.label;
  }
  const list = parts.keys ?? Object.keys(PART_LABEL);
  return { key, label: PART_LABEL[key], step: list.indexOf(key) + 1, of: list.length, current: currentOf(key, d), choices, recommended, total: priced(before, currency), detail };
}

/** The component as it is now, in a few words. */
export function currentOf(key, design) {
  const d = normalize(design), x = derive(d);
  const n = (k) => getNote(d, k);
  return {
    case: `${caseName(d)}, ${x.shape.name.toLowerCase()}, ${d.caseDiameter} mm wide and ${x.thickness} mm thick, ${low(OPTIONS.caseFinish[d.caseFinish])}, ${d.waterResistance} m`,
    bezel: `${low(BEZELS[d.bezel].name)} bezel${d.gem !== 'none' ? `, ${x.gemCount + x.dialStones} × ${low(GEMS[d.gem].name)}` : ', no stones'}`,
    dial: d.dialFinish === 'skeleton' ? `openworked movement, ${low(OPTIONS.bridgeColor[d.bridgeColor])} bridges, ${low(OPTIONS.bridgeFinish[d.bridgeFinish])}` : `${low(OPTIONS.dialFinish[d.dialFinish])}${d.dialArt !== 'classic' ? ` (${low(OPTIONS.dialArt[d.dialArt])})` : ''}${n('Dial') ? `, ${n('Dial')}` : ''}${d.dateWindow ? ', with a date window' : ''}`,
    markers: `${low(OPTIONS.markers[d.markers])}${d.markerMake !== 'auto' ? `, ${low(OPTIONS.markerMake[d.markerMake])}` : n('Markers') ? `, ${n('Markers')}` : ''}, ${d.lume === 'none' ? 'no lume' : OPTIONS.lume[d.lume]}${d.lume !== 'none' && d.lumeGrade === 'strong' ? ', extra-strong grade' : ''}${d.lume !== 'none' && d.lumeDial === 'full' ? ', whole dial glows' : ''}`,
    hands: `${low(OPTIONS.handStyle[d.handStyle])} hands, ${low(OPTIONS.handColor[d.handColor])}${n('Hands') ? ` (${n('Hands')})` : ''}`,
    crystal: `${low(OPTIONS.crystal[d.crystal])}, ${low(OPTIONS.crystalShape[d.crystalShape])}, ${low(OPTIONS.arCoating[d.arCoating])}`,
    crown: `${low(OPTIONS.crown[d.crown])}, ${low(OPTIONS.crownStyle[d.crownStyle])}, at ${d.crownPosition} o’clock${d.crownGuards === 'guards' ? ', with crown guards' : ''}`,
    strap: `${low(OPTIONS.strap[d.strap])}${n('Strap') ? ` (${n('Strap')})` : ''}, ${d.lugWidth} mm wide${d.clasp !== 'auto' ? `, ${low(OPTIONS.clasp[d.clasp])}` : n('Buckle') ? `, ${n('Buckle')}` : METAL_BANDS.includes(d.strap) ? ', folding clasp' : ', pin buckle'}${d.strapLining === 'rubberised' && LEATHERS.includes(d.strap) ? ', sweat-proof lining' : n('Strap lining') ? `, lined in ${n('Strap lining')}` : ''}${n('Strap length') ? `, ${n('Strap length')}` : ''}`,
    movement: `${x.caliber.name}, ${x.caliber.type === 'manual' ? 'hand-wound' : x.caliber.type}, made in ${x.caliber.origin}${n('Movement grade') ? `, ${n('Movement grade')}` : d.accuracy !== 'delivered' || d.movementDecor !== 'plain' ? `, ${[d.accuracy !== 'delivered' && low(OPTIONS.accuracy[d.accuracy]), d.movementDecor !== 'plain' && low(OPTIONS.movementDecor[d.movementDecor])].filter(Boolean).join(', ')}` : ', standard grade'}`,
  }[key];
}

// What else belongs to each component, for the client to simply say.
const ALSO = {
  case: 'Also yours to decide here, just by saying it: the size (“make it 38”), the water resistance, the finish (brushed, polished, matte) and the case back.',
  bezel: 'Say the word for a different bezel, or for stones on it or at the hours.', dial: 'Colour, a sector or multi-level layout, and the date window are yours to change by saying so.',
  markers: 'Numerals of any kind (Roman, Arabic, Breguet, Hebrew) are a word away.', hands: 'Any hand shape or colour: just name it.',
  crystal: 'A flat, domed or box profile is yours to choose.', crown: 'The crown can also sit at 4 or, on a hand-wound calibre, at 12.',
  strap: 'Colour, stitching and width are yours to change by saying so, and so is the buckle: its type, shape and metal.',
  movement: 'Quartz, automatic or hand-wound is also your choice (“make it quartz”, “hand-wound”). For a German movement, say “German” and I explain how that is honestly done.',
};

/** The words for one build step. The first line is a fixed heading, so that the conversation itself records where the build stands. */
export function stepText(step, state = {}) {
  const lines = step.choices.map((ch, i) => `${i + 1}. ${ch.label}: ${ch.note} ${/^no real/.test(deltaText(ch.estimateDelta)) ? 'No real change in price' : `Price: ${deltaText(ch.estimateDelta)}`}.`);
  const why = step.recommended === 'Keep as is'
    ? (state.budget ? `For ${budgetText(state.budget)} I would keep it as it is.` : 'With no budget named I would keep it as it is: it is the sound middle choice.')
    : `For ${budgetText(state.budget)} I would take “${step.recommended}”.`;
  return [`Component ${step.step} of ${step.of}: ${step.label}.`, `Now: ${step.current}.`,
    lines.length ? `The real choices, each keeping the look:\n${lines.join('\n')}` : 'There is no other sound way to make this part of your watch as it stands.',
    `${why} ${ALSO[step.key]}`, `Running estimate for the whole watch: ${money(step.total.low, step.total.currency)} to ${money(step.total.high, step.total.currency)}, an orientation that watchmakers’ offers replace.`,
    `Give me the number or name of a choice, say “keep” to leave it as it is, or “skip” to come back to it later.${step.detail ? '' : ' Say “more detail” for the finer choices of this part.'}`].join('\n\n');
}

export const BUILD = {
  start: /\b(what(’|')?s next|what next|what now|next step|break (it|this|the watch) down|(choose|pick|decide|go through|walk( me)? through) (the |each |every |all the )?(components?|parts|materials)|component by component|part by part|how (is|will|would) it (be )?(made|built)|decide how it is made|start the build|let(’|')?s build|the details now|ask me everything|ask (me )?(about )?every (detail|part)|every question)/,
  happy: /\b(i (really |do )?(like|love) (it|this|that)\b|love it\b|(it(’|')?s|that(’|')?s|this is|looks?) (perfect|great|beautiful|good|lovely|amazing|wonderful|exactly (it|right|what i wanted))|happy with (it|this|that|the (design|look|watch))|that(’|')?s (it|the one)\b|i(’|')?m happy\b)|^(perfect|great|beautiful|lovely)\b/,
  keep: /^\s*(keep|keep (it|this|that)( as (it )?is)?|as (it )?is|leave it( as (it )?is)?|no change|fine as (it )?is|next|continue|go on|move on|carry on|ok(ay)?|yes|good|fine)[\s.!]*$/,
  skip: /^\s*(skip( it| this| that)?|later|pass|not now|come back to (it|this)( later)?|i don(’|')?t know( yet)?|not sure)[\s.!]*$/,
  stop: /\b(stop (the )?(build|walkthrough)|that(’|')?s enough|enough for now|back to the (look|design)|finish (the )?build|summary|sum(marise|marize)? (it )?up|where (do|does) (we|it|the build) stand)\b/,
  detail: /\b(more|further|finer|all the|every) (detail|details|choices|options)\b|\bin (more )?detail\b|\bgo deeper\b/,
  heading: /Component (\d) of \d+: /,
  summary: 'Where the build stands',
};
const PART_WORD = { case: /\bcase\b|\bmetal\b/, bezel: /\bbezel\b|\bstones\b/, dial: /\bdial\b/, markers: /\bmarkers?\b|\bnumerals?\b|\bindices\b/, hands: /\bhands\b/, crystal: /\bcrystal\b|\bglass\b/, crown: /\bcrown\b/, strap: /\bstrap\b|\bbracelet\b|\bbuckle\b/, movement: /\bmovement\b|\bcalib(re|er)\b|\bmechanism\b/ };
/** "go to the strap", "now the movement", "the crystal": the component a client jumps to, or null. */
export function jumpTo(text) {
  const words = String(text ?? '').toLowerCase().trim();
  const key = Object.keys(PART_WORD).find((k) => PART_WORD[k].test(words));
  if (!key || words.split(/\s+/).length > 7) return null;
  return /\b(go|jump|skip|move|back|on) to\b|^(now|next|then|and now|let(’|')?s do|do|start with|decide|choose)\b[^.]{0,8}\bthe\b|^(the )?[a-z]+( and stones)?[\s.!?]*$/.test(words) ? key : null;
}
/** The choice a client picked at a step, by number or by name; null when the words are not a pick. */
export function pick(text, step) {
  const words = String(text ?? '').toLowerCase().trim().replace(/[.!]+$/, '');
  const n = words.match(/^(?:option |choice |number |no\.? ?|#)?([1-6])$/)?.[1] ?? { first: 1, second: 2, third: 3, fourth: 4 }[words.match(/^(?:the )?(first|second|third|fourth)( one| option| choice)?$/)?.[1]];
  if (n) return step.choices[Number(n) - 1] ?? null;
  return step.choices.find((ch) => ch.label.toLowerCase() === words) ?? step.choices.find((ch) => words.length > 4 && ch.label.toLowerCase().includes(words)) ?? null;
}

/** Every component, what it is now and whether it has been decided, with the running total: the last word before Finalise. */
export function summary(design, state, keys = Object.keys(PART_LABEL)) {
  const done = state.build?.done ?? {};
  const row = (k) => `${PART_LABEL[k]}: ${currentOf(k, design)}.`;
  const decided = keys.filter((k) => done[k] === 'decided' || done[k] === 'kept'), open = keys.filter((k) => !decided.includes(k));
  return [`${BUILD.summary}.`, decided.length ? `Decided:\n${decided.map(row).join('\n')}` : 'Nothing has been decided component by component yet.',
    open.length ? `Still open (they stay as drawn unless you say otherwise):\n${open.map(row).join('\n')}` : 'Every component has been decided.',
    estimateLine(design, state.budget?.currency),
    open.length ? `Say “${PART_LABEL[open[0]].toLowerCase()}” to take up the next open one, change anything by naming it, or press Finalise when it is right.` : 'Change anything by naming it, or press Finalise to send it to the watchmakers.'].join('\n\n');
}

// ---------- what is known about the client, carried from turn to turn ----------
const blank = () => ({ budget: null, wrist: null, asked: { level: false, size: false, build: false }, build: { at: null, done: {} } });
let memo = blank();
const copy = (s) => ({ budget: s.budget && typeof s.budget === 'object' ? { ...s.budget } : null, ...(s.prefs && typeof s.prefs === 'object' && { prefs: Object.fromEntries(Object.entries(s.prefs).filter(([k, v]) => /^[a-zA-Z]{2,20}$/.test(k) && Number.isFinite(Number(v))).slice(0, 30).map(([k, v]) => [k, Number(v)])) }), ...(s.consult && typeof s.consult === 'object' && { consult: JSON.parse(JSON.stringify(s.consult)) }), ...(s.wish && typeof s.wish === 'object' && { wish: JSON.parse(JSON.stringify(s.wish)) }), wrist: Number(s.wrist) > 0 ? Number(s.wrist) : null, asked: { ...blank().asked, ...s.asked }, build: { at: Object.hasOwn(PART_LABEL, s.build?.at) ? s.build.at : null, done: { ...(s.build?.done ?? {}) }, ...(Object.hasOwn(PART_LABEL, s.build?.detail) && { detail: s.build.detail }) },
  // knock-on effects: an open question about two parts that meet, and the one suggestion of the last turn
  ...(s.knock && typeof s.knock === 'object' && { knock: JSON.parse(JSON.stringify(s.knock)) }), ...(s.hint && typeof s.hint === 'object' && { hint: JSON.parse(JSON.stringify(s.hint)) }),
  ...(s.flex && typeof s.flex === 'object' && { flex: JSON.parse(JSON.stringify(s.flex)) }),
  // ideas: which round this is and what has been shown, so no idea comes twice
  ...(s.ideas && typeof s.ideas === 'object' && !Array.isArray(s.ideas) && { ideas: { round: Number.isInteger(s.ideas.round) ? s.ideas.round : 0, ...(Number.isInteger(s.ideas.start) && { start: s.ideas.start }), shown: (Array.isArray(s.ideas.shown) ? s.ideas.shown : []).filter((x) => typeof x === 'string' && x.length < 40).slice(-72) } }),
  // plain words: what the last turn touched (for “more”, “no, silver”, “not that, the hands”), an open question (for “yes”), the next steps already offered
  ...(s.last && typeof s.last === 'object' && { last: JSON.parse(JSON.stringify(s.last)) }), ...(s.ask && typeof s.ask === 'object' && { ask: JSON.parse(JSON.stringify(s.ask)) }), ...(Array.isArray(s.next) && { next: s.next.slice(0, 6).map(String) }), ...(s.waiting && typeof s.waiting === 'object' && { waiting: JSON.parse(JSON.stringify(s.waiting)) }), ...(Number(s.turns) > 0 && { turns: Number(s.turns) }) }); // free design: a pending WHERE, the last colour moved, the ideas already shown
const clientSaid = (h) => (h && typeof h === 'object' ? (['me', 'client', 'user', 'you'].includes(h.who) || h.from === 'client' || h.role === 'user' ? String(h.text ?? h.content ?? '') : null) : String(h ?? ''));
// Words that only the atelier's own invitations contain: finding one in the conversation means it was asked.
export const INVITE = { level: 'at three levels', size: 'strip of paper', build: 'component by component' };

/**
 * What the conversation has established: { budget, wrist, asked, build }.
 * Taken from `state` when the page passes back what the last reply gave it; otherwise rebuilt from the
 * conversation itself; otherwise (the offline reader called with neither) from this page's own memory.
 */
export function recall({ state, history, fresh = false, keys = Object.keys(PART_LABEL) } = {}) {
  if (state && typeof state === 'object') return copy(state);
  if (!Array.isArray(history)) { if (fresh) memo = blank(); return copy(memo); }
  const s = blank();
  let leaving = null;
  for (const h of history) {
    const mine = clientSaid(h);
    if (mine != null) {
      s.budget = mergeBudget(s.budget, readBudget(mine));
      const w = readWrist(mine); if (w) s.wrist = w.cm;
      const said = mine.toLowerCase();
      if (s.build.at) leaving = BUILD.skip.test(said) ? 'skipped' : BUILD.keep.test(said) ? 'kept' : jumpTo(said) || BUILD.stop.test(said) ? null : 'decided';
      continue;
    }
    const text = String(h?.text ?? h?.content ?? '');
    for (const k of Object.keys(INVITE)) if (text.includes(INVITE[k])) s.asked[k] = true;
    const at = text.match(BUILD.heading);
    if (at || text.includes(BUILD.summary)) {
      if (s.build.at && leaving) s.build.done[s.build.at] = leaving;
      s.build.at = at ? keys[Number(at[1]) - 1] ?? null : null;
      leaving = null;
    }
  }
  return s;
}
/** Remember for the next turn, for a page that passes nothing back. */
export const remember = (state) => { memo = copy(state); };

/** The fields a reply echoes so that a page can show and store them. */
export function echo(state) {
  const b = state.budget;
  return {
    // `amount` (one figure) or `low` and `high` (a range) are there for a page that only wants to print the budget.
    ...(b && { budget: { min: b.min ?? null, max: b.max ?? null, currency: b.currency ?? 'USD', level: b.level ?? null, unlimited: Boolean(b.unlimited), text: budgetText(b),
      ...(b.about == null && b.min != null && b.max != null ? { low: b.min, high: b.max } : (b.about ?? b.max ?? b.min) != null ? { amount: b.about ?? b.max ?? b.min } : {}) } }),
    ...(state.wrist && { wrist: state.wrist }), state: copy(state),
  };
}

// ---------- colour: any colour, by name, by hex, or by a nudge on the one already there ----------
// The names the offline reader has always known keep their exact values.
export const COLOURS = {
  midnight: '#101a33', navy: '#1c3a63', blue: '#23508c', 'ice blue': '#a9c9da', emerald: '#0f4d3a', green: '#20452f', burgundy: '#5c1621', red: '#b01e28', salmon: '#d39a7c', champagne: '#d8c494', ivory: '#efe8d6', cream: '#efe8d6', white: '#f4f2ec', black: '#0d0e10', grey: '#6f7278', gray: '#6f7278', brown: '#4a2f20', turquoise: '#4fa9a5', purple: '#3d2a55',
  'british racing green': '#0f3b2a', 'racing green': '#0f3b2a', 'forest green': '#1f4a2c', 'bottle green': '#12402f', olive: '#5a5d2c', khaki: '#8a8458', sage: '#8a9a7b', mint: '#a8d5ba', pistachio: '#a9c58a', teal: '#1f6f6b', petrol: '#0f4c5c',
  'sky blue': '#7fb4dc', 'powder blue': '#b4cde0', 'baby blue': '#a9cbe8', 'royal blue': '#1f3fa0', cobalt: '#1d47a8', 'electric blue': '#1463d6', denim: '#3b5b7c', 'steel blue': '#4a6d8c', aqua: '#6fc6c0', cyan: '#3fb6c9', 'tiffany blue': '#7fd8cf', tiffany: '#7fd8cf', 'robin egg blue': '#7fd8cf',
  'burnt orange': '#b5541c', orange: '#d06a1f', tangerine: '#e2812b', terracotta: '#b0583c', rust: '#8f3f1f', copper: '#b0683c', coral: '#e0705a', peach: '#f0b99a', apricot: '#eaa56b',
  yellow: '#e3b83b', mustard: '#c1962f', lemon: '#ecd85a', gold: '#c9a24b', honey: '#c98f2e', sand: '#d6c19a', beige: '#d9cbb0', tan: '#b08b5e', taupe: '#8a7d6d', cognac: '#9a5b2e', caramel: '#a8703a', chocolate: '#3e2618', coffee: '#4f3524', tobacco: '#6b4a2b', mocha: '#6a4a3a',
  pink: '#d98aa0', 'dusty pink': '#c99a9d', blush: '#e8c4c0', rose: '#c9788a', fuchsia: '#b5306f', magenta: '#a8246b', lavender: '#a99cc9', lilac: '#bfa9d6', violet: '#5b3a8c', plum: '#4f2340', aubergine: '#35182f', wine: '#5a1a28', oxblood: '#4a1216', maroon: '#571b22', crimson: '#a3182c', scarlet: '#c22a1f', cherry: '#9c1c2b',
  anthracite: '#2f3136', charcoal: '#33363b', slate: '#4a5560', graphite: '#3c3f44', silver: '#c8cacd', pearl: '#e6e2d8', 'off-white': '#efece3', eggshell: '#ece6d4', snow: '#f7f6f2', jet: '#0a0a0c',
};
const NAMES = Object.keys(COLOURS).sort((a, b) => b.length - a.length);
const rgb = (hex) => hex.slice(1).match(/../g).map((h) => parseInt(h, 16));
const toHex = (c) => `#${c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`;
export const isHex = (v) => /^#[0-9a-f]{6}$/i.test(String(v));
function toHsl(hex) {
  const [r, g, b] = rgb(hex).map((v) => v / 255), max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60 + 360) % 360, s, l];
}
function fromHsl([h, s, l]) {
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return toHex([r, g, b].map((v) => (v + m) * 255));
}
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const far = (a, b) => { const x = rgb(a), y = rgb(b); return Math.sqrt(x.reduce((s, v, i) => s + (v - y[i]) ** 2, 0)); };
// Turn the hue towards orange (warmer) or towards blue (cooler) by the shorter way round.
const turn = (h, target, by) => { const d = ((target - h + 540) % 360) - 180; return (h + Math.sign(d) * Math.min(Math.abs(d), by) + 360) % 360; };

/** A plain name for any colour: the nearest named colour, with "dark" or "light" when it is clearly off it. */
export function colourName(hex) {
  if (!isHex(hex)) return String(hex);
  const h = hex.toLowerCase();
  const [name] = Object.entries(COLOURS).filter(([n]) => n !== 'gray' && n !== 'cream' && n !== 'racing green').map(([n, v]) => [n, far(h, v)]).sort((a, b) => a[1] - b[1])[0];
  const light = rgb(h).reduce((s, v) => s + v, 0) - rgb(COLOURS[name]).reduce((s, v) => s + v, 0);
  return `${light < -60 ? 'dark ' : light > 60 ? 'light ' : ''}${name}`;
}
/** One nudge on a colour: 'lighter' | 'deeper' | 'warmer' | 'cooler' | 'muted' | 'vivid', by a little (0.5), normally (1) or a lot (2). */
export function nudge(hex, kind, amount = 1) {
  const [h, s, l] = toHsl(hex);
  if (kind === 'lighter') return fromHsl([h, s, clamp(l + 0.12 * amount, 0.04, 0.96)]);
  if (kind === 'deeper') return fromHsl([h, clamp(s + 0.05 * amount), clamp(l * (1 - 0.3 * amount), 0.04, 0.96)]);
  if (kind === 'warmer') return s < 0.06 ? fromHsl([30, clamp(s + 0.12 * amount), l]) : fromHsl([turn(h, 30, 18 * amount), s, l]);
  if (kind === 'cooler') return s < 0.06 ? fromHsl([215, clamp(s + 0.12 * amount), l]) : fromHsl([turn(h, 215, 18 * amount), s, l]);
  if (kind === 'muted') return fromHsl([h, clamp(s * (1 - 0.4 * amount)), l]);
  if (kind === 'vivid') return fromHsl([h, clamp(s + 0.2 * amount, 0, 1), l]);
  return hex;
}
export const blend = (a, b, t = 0.5) => { const x = rgb(a), y = rgb(b); return toHex(x.map((v, i) => v + (y[i] - v) * t)); };

const NUDGES = [
  ['deeper', /\b(darker|deeper|richer|moodier)\b/], ['lighter', /\b(lighter|paler|brighter)\b/], ['warmer', /\bwarmer\b/], ['cooler', /\b(cooler|colder|icier)\b/],
  ['muted', /\b(less saturated|more muted|muted|softer|duller|greyer|grayer|dustier|more subtle|subtler|toned down|tone (it )?down|less (bright|loud|intense|vivid))\b/], ['vivid', /\b(more saturated|more vivid|punchier|bolder colou?r|more intense|more colou?r)\b/],
];
const AMOUNT_WORD = (w) => (/\b(a (little|bit|touch|shade|hair|tad)|slightly|just a)\b/.test(w) ? 0.5 : /\b(much|far|a lot|way)\b/.test(w) ? 2 : 1);
/** The colours named in these words, longest names first: [{ name, hex, index, after, before }]. A hex code counts as a name. */
export function coloursIn(text) {
  let rest = String(text ?? '').toLowerCase();
  const found = [];
  for (const m of [...rest.matchAll(/#([0-9a-f]{6}|[0-9a-f]{3})\b/g)]) {
    const hex = m[1].length === 3 ? `#${[...m[1]].map((ch) => ch + ch).join('')}` : m[0];
    found.push({ name: colourName(hex), hex, index: m.index, len: m[0].length });
  }
  for (const f of found) rest = `${rest.slice(0, f.index)}${' '.repeat(f.len)}${rest.slice(f.index + f.len)}`;
  for (const name of NAMES) {
    const re = new RegExp(`\\b${name}\\b(?![ -]?(gold|plat|pvd|tone))`);
    // every time it is said: "a blue dial and a blue strap" names two parts
    for (let m = rest.match(re); m; m = rest.match(re)) {
      // "gold" and "silver" are metals unless a coloured part follows; "rose" likewise.
      if (['gold', 'silver', 'rose', 'copper', 'pearl', 'steel blue'].includes(name) && !/^[ -]?(dial|face|strap|band|leather|stitch)/.test(rest.slice(m.index + name.length))) break;
      found.push({ name, hex: COLOURS[name], index: m.index, len: name.length });
      rest = `${rest.slice(0, m.index)}${' '.repeat(name.length)}${rest.slice(m.index + name.length)}`;
    }
  }
  const words = String(text ?? '').toLowerCase();
  return found.sort((a, b) => a.index - b.index).map((f) => ({ name: f.name, hex: f.hex, index: f.index, after: words.slice(f.index + f.len, f.index + f.len + 28).match(/^((?:[ -][a-z]+){0,2})/)?.[1] ?? '', before: words.slice(Math.max(0, f.index - 26), f.index) }));
}
/** Every nudge in these words, in the order of the table: [{ kind, amount }]. */
export const nudgesIn = (text) => { const words = String(text ?? '').toLowerCase(); return NUDGES.filter(([, re]) => re.test(words)).map(([kind]) => ({ kind, amount: AMOUNT_WORD(words) })); };
/** A nudge asked of the colour already there ("a bit darker", "warmer", "more like the strap"): { kind, amount } or null. */
export function nudgeIn(text) {
  const words = String(text ?? '').toLowerCase();
  if (/\b(more )?like the (strap|dial)\b|\bmatch(ing|es)? the (strap|dial)\b|closer to the (strap|dial)\b/.test(words)) return { kind: 'like', amount: 1, other: /(like|match\w*|closer to) the strap/.test(words) ? 'strapColor' : 'dialColor' };
  const hit = NUDGES.find(([, re]) => re.test(words));
  return hit ? { kind: hit[0], amount: AMOUNT_WORD(words) } : null;
}

// The catalogue's tone names for parts that are drawn in a fixed set of tones, as colours.
export const TONES = {
  handColor: { silver: '#d5d8de', gold: '#d8b566', black: '#0d0e10', blued: '#23408c', white: '#f4f2ec' },
  markerColor: { silver: '#d5d8de', gilt: '#d8b566', black: '#0d0e10', white: '#f4f2ec', blue: '#23508c' },
  chapterColor: { silver: '#d5d8de', gilt: '#d8b566', black: '#0d0e10', white: '#f4f2ec', blue: '#23508c' },
  bridgeColor: { rhodium: '#cfd2d6', gilt: '#d8b566', rose: '#d49a7a', black: '#0d0e10', blue: '#23508c' },
  bezelColor: { black: '#0d0e10', blue: '#23508c', green: '#20452f' },
};
export const TONE_PART = { handColor: 'Hands', markerColor: 'Markers', chapterColor: 'Chapter ring', bridgeColor: 'Bridges', bezelColor: 'Bezel insert', stitching: 'Stitching' };
/** The catalogue tone nearest a colour for a part drawn in fixed tones: { value, exact }. `exact` is false when the true colour must go to the watchmaker's notes. */
export function nearestTone(field, hex) {
  const [value, d] = Object.entries(TONES[field]).map(([k, v]) => [k, far(hex, v)]).sort((a, b) => a[1] - b[1])[0];
  return { value, exact: d < 30 };
}

/**
 * A small play on a colour just chosen: { field, label, current: { hex, name }, options: [{ hex, name, note }], pairings: [{ field, hex, name, why, value? }] }.
 * At most five shades (lighter, deeper, warmer, cooler, more muted) and three pairings that suit the rest of the watch.
 */
export function shadesFor(design, field = 'dialColor') {
  const d = normalize(design), hex = d[field];
  if (!isHex(hex)) return null;
  const [h, s, l] = toHsl(hex);
  const options = [['lighter', 'A step lighter: more open, and it reads larger on the wrist.'], ['deeper', 'A step deeper: richer in low light, more formal.'], ['warmer', 'Turned a little towards red and gold: friendlier against skin and leather.'],
    ['cooler', 'Turned a little towards blue: crisper against steel.'], ['muted', 'Less saturated: quieter, and it ages well.']]
    .map(([kind, why]) => ({ hex: nudge(hex, kind), name: colourName(nudge(hex, kind)), note: why })).filter((o, i, all) => o.hex !== hex.toLowerCase() && far(o.hex, hex) > 8 && all.findIndex((x) => x.hex === o.hex) === i).slice(0, 5);
  const dark = l < 0.45, warm = s > 0.08 && (h < 70 || h > 320);
  const pairings = [];
  if (field === 'dialColor') {
    const hand = dark ? (warm ? 'gold' : 'silver') : (warm ? 'blued' : 'black');
    if (d.handColor !== hand) pairings.push({ field: 'handColor', value: hand, hex: TONES.handColor[hand], name: OPTIONS.handColor[hand], why: dark ? `${OPTIONS.handColor[hand]} hands stand clear of a dark dial, so the time reads at a glance.` : `${OPTIONS.handColor[hand]} hands give a light dial the contrast it needs.` });
    if (!['bracelet', 'milanese'].includes(d.strap)) {
      const strap = dark ? nudge(hex, 'deeper', 1.2) : nudge(nudge(hex, 'deeper', 2), 'muted');
      if (far(strap, d.strapColor) > 30) pairings.push({ field: 'strapColor', hex: strap, name: colourName(strap), why: 'A strap in a deeper shade of the dial ties the watch together without matching it exactly.' });
      if (d.stitching !== 'contrast') pairings.push({ field: 'stitching', value: 'contrast', hex, name: `${colourName(hex)} stitching`, why: 'A stitch in the dial colour picks it up at the strap, a small detail that makes the watch look considered.' });
    } else if (d.markerColor === 'auto') pairings.push({ field: 'markerColor', value: dark ? 'silver' : 'black', hex: TONES.markerColor[dark ? 'silver' : 'black'], name: OPTIONS.markerColor[dark ? 'silver' : 'black'], why: 'Markers in the tone of the bracelet keep the dial and the metal in one family.' });
  } else if (field === 'strapColor') {
    pairings.push({ field: 'stitching', value: 'contrast', hex: d.dialColor, name: `${colourName(d.dialColor)} stitching`, why: 'A stitch in the dial colour links strap and dial.' });
    const dial = l < 0.45 ? nudge(hex, 'lighter', 2.5) : nudge(hex, 'deeper', 1.5);
    if (d.dialFinish !== 'skeleton' && far(dial, d.dialColor) > 30) pairings.push({ field: 'dialColor', hex: dial, name: colourName(dial), why: 'A dial in the same family as the strap, a few steps apart, makes the two read as a pair.' });
  }
  return { field, label: field === 'strapColor' ? 'Strap colour' : 'Dial colour', current: { hex: hex.toLowerCase(), name: colourName(hex) }, options, pairings: pairings.slice(0, 3) };
}
const pairingWords = (p) => ({ handColor: `${p.name.toLowerCase()} hands`, strapColor: `${/^[aeiou]/.test(p.name) ? 'an' : 'a'} ${p.name} strap`, dialColor: `${/^[aeiou]/.test(p.name) ? 'an' : 'a'} ${p.name} dial`, markerColor: `${p.name.toLowerCase()} markers`, stitching: p.name }[p.field] ?? p.name);
/** One short sentence that offers the play on a colour, not a list. */
/** The same play as one flat list a page can show as swatches: [{ field, kind: 'shade' | 'pairing', label, name, value, hex, note | why }]. */
export function shadesList(sh) {
  if (!sh) return undefined;
  const word = (note) => (/lighter/i.test(note) ? 'Lighter' : /deeper/i.test(note) ? 'Deeper' : /red and gold|warmer/i.test(note) ? 'Warmer' : /towards blue|cooler/i.test(note) ? 'Cooler' : /saturated|muted/i.test(note) ? 'More muted' : null);
  return [
    ...sh.options.map((o) => ({ field: sh.field, kind: 'shade', label: word(o.note) ?? o.name, name: o.name, value: o.hex, hex: o.hex, note: o.note })),
    ...sh.pairings.map((p) => ({ field: p.field, kind: 'pairing', label: p.name, name: p.name, value: p.value ?? p.hex, ...(p.hex && { hex: p.hex }), why: p.why })),
  ];
}
export const shadesLine = (sh) => (sh && sh.options.length ? `I can take this ${sh.label.toLowerCase()} lighter, deeper, warmer, cooler or more muted${sh.pairings[0] ? `, or pick it up with ${pairingWords(sh.pairings[0])}` : ''}: just say the word.` : '');

// ---------- everything buyers ask for (begin): plain words shared by the panel, the spec, the watchmaker's sheet and the chat ----------
export const RUNS = {
  quartz: { name: 'Battery', line: 'No winding. Most accurate. New battery every few years.' },
  solar: { name: 'Light-powered', line: 'Charges from any light. No battery changes for years.' },
  automatic: { name: 'Automatic', line: 'Winds itself as you wear it.' },
  manual: { name: 'Hand-wound', line: 'You wind it every day or two. Slimmer.' },
};
export const EXTRAS = {
  none: { name: 'None', line: 'Just the time.' },
  chrono: { name: 'Stopwatch', line: 'Start, stop and reset buttons.' },
  gmt: { name: 'Second time zone', line: 'An extra hand for another city.' },
  moonphase: { name: 'Moon phase', line: 'A small window shows the moon as it is tonight.' },
  powerreserve: { name: 'Power gauge', line: 'A small hand shows how much running time is left.' },
  openheart: { name: 'Open heart', line: 'See it beat through the dial.' },
};
export const runOf = (type) => RUNS[type] ?? { name: String(type).charAt(0).toUpperCase() + String(type).slice(1), line: '' };
export const extraOf = (c) => c.complications.find((k) => k !== 'none' && EXTRAS[k]) ?? 'none';
/** The movement of a watch as a person says it: { plain: "Automatic · made in Switzerland", model: "Sellita SW300-1" }. */
export function movementWords(design) {
  const c = CALIBERS[design?.caliber] ?? CALIBERS[normalize(design).caliber], extra = extraOf(c);
  return { plain: `${runOf(c.type).name}${extra !== 'none' ? `, ${EXTRAS[extra].name.toLowerCase()}` : ''}${c.origin ? ` · made in ${c.origin}` : ''}`, model: c.name };
}
/** Calibre facts a buyer asks about, as plain sentences. */
export function calibreFacts(c) {
  if (isElectric(c)) return [c.type === 'solar' ? 'Charges from daylight or a lamp; a full charge lasts for months in the dark.' : 'Runs on a battery; nothing to wind.'];
  return [
    c.hack === false ? 'The seconds hand keeps running while you set the time.' : 'The seconds hand stops when you pull the crown, so you can set it to the second.',
    c.type === 'manual' ? 'You wind it by the crown.' : c.handWind === false ? 'It winds only by wearing; the crown cannot wind it.' : 'It also winds by the crown, to start it after a rest.',
    c.reserve ? `Runs about ${c.reserve} hours off the wrist.` : null,
  ].filter(Boolean);
}

const PLACE_NAME = { any: null, switzerland: 'Switzerland', germany: 'Germany', japan: 'Japan', asia: 'China or Hong Kong', europe: 'Europe' };
/** Where each part comes from, as far as the design says: [{ part, place }] with place null where the watchmaker chooses. */
export function originsOf(design) {
  const d = normalize(design), c = CALIBERS[d.caliber];
  return [['Movement', c.origin], ['Case', PLACE_NAME[d.caseOrigin]], ['Dial', PLACE_NAME[d.dialOrigin]], ['Hands', PLACE_NAME[d.handsOrigin]], ['Strap', PLACE_NAME[d.strapOrigin]], ['Assembly and final check', PLACE_NAME[d.assembly]]]
    .map(([part, place]) => ({ part, place: place ?? null }));
}
/**
 * The origin words this design may carry on the dial or papers, by the rules as they stand, and what is missing if it may not.
 * "Swiss made": a Swiss movement, cased up and finally checked in Switzerland, with at least 60 % of the making cost Swiss.
 * Germany sets no percentage: the decisive making steps and the final assembly must be German.
 * @returns {{label:string|null, share:number, missing:string[], line:string}}
 */
export function originLabel(design) {
  const d = normalize(design), c = CALIBERS[d.caliber];
  let est = { drivers: [] };
  try { est = estimate(d); } catch { /* a value newer than the price tables: the share reads as unknown, never as met */ }
  const midOf = (part) => { const l = est.drivers.find((e) => e.part === part); return l ? (l.low + l.high) / 2 : 0; };
  // the making cost of the watch head; the strap, the stones and precious metal by weight are left out, as the rule leaves them out
  const head = ['Movement', 'Case', 'Dial', 'Hands', 'Crystal and back', 'Finishing and assembly'];
  const total = head.reduce((sum, p) => sum + midOf(p), 0) || 1;
  const swiss = (c.origin === 'Switzerland' ? midOf('Movement') : 0) + (d.caseOrigin === 'switzerland' ? midOf('Case') : 0) + (d.dialOrigin === 'switzerland' ? midOf('Dial') : 0)
    + (d.handsOrigin === 'switzerland' ? midOf('Hands') : 0) + (d.assembly === 'switzerland' ? midOf('Finishing and assembly') : 0);
  const share = Math.round((swiss / total) * 100);
  const missing = [];
  if (c.origin !== 'Switzerland') missing.push('a Swiss movement');
  if (d.assembly !== 'switzerland') missing.push('assembly and final check in Switzerland');
  if (share < 60) missing.push(`60% of the making cost in Switzerland (now about ${share}%)`);
  if (!missing.length) return { label: 'Swiss made', share, missing, line: `This watch may say “Swiss made”: Swiss movement, cased and checked in Switzerland, about ${share}% of the making cost Swiss.` };
  const german = d.assembly === 'germany' && d.caseOrigin === 'germany';
  if (german) return { label: 'Made in Germany', share, missing, line: 'This watch may say “Made in Germany”: the case is made and the watch assembled and checked there. The movement’s own country is stated beside it.' };
  const wanted = d.assembly === 'switzerland' || [d.caseOrigin, d.dialOrigin, d.handsOrigin].includes('switzerland');
  return { label: null, share, missing, line: wanted
    ? `This watch may not say “Swiss made” yet. It still needs ${missing.join(', and ')}.`
    : d.assembly === 'germany' ? 'This watch may say “Assembled in Germany”. “Made in Germany” also needs a German-made case.'
      : `No origin label is claimed. The papers list each part’s country: the movement is made in ${c.origin}.` };
}
/** Total weight on the wrist against a watch people know. */
export function weightWords(design) {
  const x = derive(normalize(design)), w = x.weight;
  return `About ${w} g with the strap: ${w < 70 ? 'light, easy to forget on the wrist' : w < 120 ? 'a normal weight, like a steel watch on leather (about 80 g)' : w < 170 ? 'solid, like a steel sports watch on a bracelet (about 150 g)' : 'heavy; you will feel it all day'}.`;
}
/**
 * How a choice shows in the picture: 'drawn', 'fact' (cannot be seen on the front of a real watch either, so it is stated) or 'later' (visible on the real watch, not in the drawing yet).
 */
const FACTS = ['accuracy', 'hallmark', 'assembly', 'caseOrigin', 'dialOrigin', 'handsOrigin', 'strapOrigin', 'thicknessTarget', 'bezelClicks', 'gemGrade', 'gemCertificate', 'lumeGrade', 'braceletLinks', 'leatherGrade'];
// Nothing is left here: quick-release and drilled bars, bracelet pins and screws, the strap lining, hand stitching, how a pattern is cut
// and the movement's decoration are all drawn now (Back and Side views, the strap from its lining, and the 3D model). A new choice that is
// not drawn yet goes here with its usual value, and is tagged for the client until it is.
const LATER = {};
export const NOT_SHOWN = 'Not shown in the drawing yet';
/** The same tag as the client reads it: it is the picture that stops here, not the watch. */
export const NOT_SHOWN_CLIENT = 'A limit of the drawing: the watchmaker makes it';
/** The newer choices of a design, each with a default that leaves an older design as it was. */
export const NEWER_FIELDS = ['accuracy', 'movementDecor', 'hallmark', 'assembly', 'caseOrigin', 'dialOrigin', 'handsOrigin', 'strapOrigin', 'thicknessTarget', 'bezelInsert', 'bezelClicks', 'gemGrade', 'gemCertificate', 'patternMake',
  'datePosition', 'dateDisc', 'markerMake', 'lumeGrade', 'lumeDial', 'handLume', 'crownGuards', 'clasp', 'braceletLinks', 'braceletFix', 'braceletTaper', 'strapBars', 'leatherGrade', 'strapLining', 'strapMake',
  'buckleShape', 'buckleMetal', 'buckleFinish', 'strapTaper', 'strapKeepers', 'strapHoles', 'strapTail', 'strapTip']; // buckle and clasp
export const shownAs = (field) => (FACTS.includes(field) ? 'fact' : Object.hasOwn(LATER, field) ? 'later' : 'drawn');
/** The chosen options of a design that a real watch would show and the drawing does not yet: [{ field, label }]. */
export function notShown(design) {
  const d = normalize(design);
  return Object.entries(LATER).filter(([k, usual]) => d[k] !== usual).map(([k]) => ({ field: k, label: OPTIONS[k][d[k]] }));
}

const SWIM = { 30: 'Rain and hand-washing only: no shower, no pool.', 50: 'Washing and a quick shower are fine; not for swimming.', 100: 'Yes for the pool and the sea; not for scuba diving.', 200: 'Yes for swimming and recreational scuba diving.', 300: 'Yes for everything, including deep diving.' };
/** Notes a buyer should read before ordering, each one plain sentence or two: [{ key, title, text }]. Only the ones this design raises. */
export function buyerNotes(design) {
  const d = normalize(design), x = derive(d), c = CALIBERS[d.caliber], out = [];
  const add = (key, title, text) => out.push({ key, title, text });
  add('weight', 'Weight', weightWords(d));
  add('accuracy', 'Accuracy', accuracyPromise(d));
  add('water', 'Water', `${d.waterResistance} m: ${SWIM[d.waterResistance] ?? ''} Every watch is pressure tested before it leaves.`);
  const placed = originsOf(d).filter((o) => o.place), open = originsOf(d).length - placed.length;
  add('origin', 'Where it is made', `${placed.map((o) => `${o.part} from ${o.place}`).join(', ')}${open ? `; the other ${open === 1 ? 'part comes' : 'parts come'} from wherever your watchmaker sources ${open === 1 ? 'it' : 'them'}, named in the offer` : ''}. ${originLabel(d).line}`);
  add('price', 'Full price', 'The estimate covers the watch only. Shipping, insurance, tax and import duty depend on your country: ask each watchmaker to state them in the offer before you accept.');
  add('changes', 'Changes and cancelling', 'Nothing is made until you approve the watchmaker’s drawing, so until then you can change anything. After that a custom watch usually cannot be returned: agree changes and refunds with your watchmaker before you accept.');
  add('papers', 'Papers', `It comes with this spec sheet, a serial number, the pressure-test result${isElectric(c) ? '' : ' and the timing sheet'}${d.accuracy === 'chronometer' ? ', the chronometer certificate' : ''}${x.material.precious ? `, the ${d.hallmark === 'assay' ? 'assay-office hallmark' : 'maker’s fineness stamp'}` : ''}${d.gem !== 'none' && d.gemCertificate === 'lab' ? ', the stone certificate' : ''}.`);
  add('parts', 'Repairs in twenty years', `The ${c.name} is a standard movement that any watchmaker can service or replace. The drawings of your custom parts stay on file.`);
  add('resale', 'Resale', 'Honestly: a one-off watch resells for much less than it costs. The metal, the stones and the movement keep some value.');
  if (!isElectric(c)) add('magnetism', 'Magnets', 'A phone case or speaker magnet can make it run fast. Any watchmaker fixes that in minutes, at little or no cost.');
  if (['alligator', 'lizard'].includes(d.strap)) add('exotic', 'Travelling with this strap', 'Reptile leather needs a permit to cross borders and can be seized without it. The watchmaker supplies the permit; an embossed calf strap looks alike and travels freely.');
  if (/steel/.test(d.caseMaterial) && d.coating === 'none') add('allergy', 'Sensitive skin', 'Steel contains a little nickel, which bothers some skin. Titanium is the safe choice.');
  if (d.caseMaterial === 'bronze') add('allergy', 'Sensitive skin', 'Bronze can leave green marks on skin, so the back is made in steel or titanium.');
  return out;
}

const FIRST_MEANING = ['crystal', 'caseMaterial', 'waterResistance', 'strap', 'caliber']; // a bare "sapphire" or "steel" means the glass and the case before a finer part
const QUESTIONS = [
  ['weight', /\b(how )?(heavy|weigh|weight|grams?)\b/], ['accuracy', /\b(accura|precis|seconds? (a|per) day|keep(s)? (good )?time|gain|lose)\w*/], ['water', /\b(swim|shower|dive|diving|pool|water ?(proof|resist))\w*/],
  ['origin', /\b(where|which country)\b.*\b(made|from|come|built|assembled)\b|\bswiss[- ]made\b|\bmade in\b/], ['price', /\b(full|total|final|landed) (price|cost)|\b(duty|duties|customs|import tax|vat|shipping)\b/],
  ['changes', /\b(cancel|refund|return it|change (it|my mind)( later)?|change later|send it back)\b/], ['papers', /\b(papers|certificate|documents|paperwork|serial number)\b/], ['parts', /\b(repair|spare parts|fix(ed)? in|twenty years|20 years|serviced? anywhere)\b/],
  ['resale', /\b(resale|resell|hold (its )?value|investment|worth later)\b/], ['magnetism', /\b(magnet|magnetic|magnetis|phone harm)\w*/], ['exotic', /\b(travel|border|customs|cites|permit)\b.*\b(strap|leather|alligator|lizard)\b|\b(alligator|lizard)\b.*\b(travel|border|permit|legal)\b/],
  ['allergy', /\b(allerg|nickel|sensitive skin|rash|green marks?)\w*/],
];
// the trade's words for a choice that carries a plainer name here
const ALIASES = [[/deployant|deployment clasp/, 'folding clasp'], [/butterfly clasp/, 'hidden two-sided clasp'], [/micro[- ]?adjust(ment)?/, 'clasp with quick adjustment'], [/\bcosc\b|chronometer/, 'certified chronometer'], [/screw[- ]?down( crown)?/, 'screws shut'], [/push[- ]?pull/, 'pull to set'], [/fum[eé]|gradient/, 'fading colour'], [/guilloch[eé]/, 'engraved pattern'], [/\bdestro\b/, 'on the left']];
const ASKING = /\?|^(what|is|are|does|do|can|will|how|where|why|which|should|may)\b|\bworth it\b|\bmean\b|\bdifference\b/;
/**
 * A buyer's question answered in two short sentences from this design and from the know-how, or null when the words are not such a question.
 * `knowhow` is the KNOWHOW table (passed in so this module stays free of it on the server path).
 */
export function buyerAnswer(words, design, knowhow) {
  const said = String(words ?? '').toLowerCase().trim();
  if (!said || !ASKING.test(said) || said.length > 160) return null;
  const w = ALIASES.reduce((t, [re, plain]) => t.replace(re, plain), said);
  const d = normalize(design ?? {});
  const depth = knowhow && /\b\d{2,3} ?m(etres?|eters?)?\b/.test(w) && /mean|what (is|does|are)/.test(w); // "what does 100 m mean" asks about that depth, not about this watch
  for (const [key, re] of QUESTIONS) {
    if (!re.test(w) || (depth && key === 'water')) continue;
    const note = buyerNotes(d).find((n) => n.key === key)
      ?? (key === 'exotic' ? { text: 'Calf, rubber, fabric and metal straps travel freely. Only reptile leather such as alligator or lizard needs a permit.' } : key === 'allergy' ? { text: 'This case is not known to bother skin. Titanium is the safest metal of all.' } : key === 'magnetism' ? { text: 'A battery watch is hardly affected by everyday magnets. It needs no care for that.' } : null);
    if (note) return { key, text: note.text.split(/(?<=[.!?])\s+/).slice(0, 2).join(' ') }; // two short sentences in the chat; the spec carries the whole note
  }
  if (!knowhow) return null;
  // "what does 100 m mean", "is sapphire worth it", "what is a deployant": the option's own plain line and its trade-off
  const m = w.match(/\b(\d{2,3}) ?m(etres?|eters?)?\b/);
  let best = null;
  for (const [part, entry] of Object.entries(knowhow)) for (const dec of entry.decisions ?? []) for (const o of dec.options ?? []) {
    const label = String(o.label).toLowerCase(), value = String(o.value).toLowerCase();
    const word = label.split(/[^a-z0-9-]+/).find((t) => t.length >= 6);
    const whole = label.length >= 4 && new RegExp(`\\b${label.replace(/[^a-z0-9 ]/g, '.')}\\b`).test(w);
    const hit = m && dec.key === 'waterResistance' ? value === m[1] : whole || (word && w.includes(word));
    // the whole name beats one word of it, and a first question of a part beats a finer one
    const len = (whole ? 1000 : 0) + (dec.askFirst ? 500 : 0) + (w.includes(part) ? 300 : 0) + (FIRST_MEANING.includes(dec.key) ? 100 : 0) + label.length;
    if (hit && (!best || len > best.len)) best = { part, dec, o, len };
  }
  if (!best) return null;
  const low = (t) => (/^(Swiss|Japan|Chin|German|Super|[A-Z]{2})/.test(t) ? t : t.charAt(0).toLowerCase() + t.slice(1));
  const { o, dec } = best, close = (t) => (/[.!?]$/.test(t) ? t : `${t}.`);
  const second = /worth|should|better|good/.test(w) && o.goodFor ? `Good for: ${close(low(o.goodFor))}${o.tradeOff ? ` The cost: ${close(low(o.tradeOff))}` : ''}` : o.tradeOff ? `The trade-off: ${close(low(o.tradeOff))}` : dec.why ?? '';
  return { key: dec.key, text: `${o.label}: ${close(low(o.plain))} ${second}`.trim() };
}
// ---------- everything buyers ask for (end) ----------
