// Budget and preferences: the best combination of parts and makes for THIS person.
//
// The look the person chose is fixed: shape, size, colours, layout, dial, hands, strap kind and every function stay.
// What may move is how the watch is made: the movement and its grade, the case alloy (coated or solid), the crystal,
// the finishing level, how the hands, strap and stones are made, and where it is assembled.
//
// How the search works (bounded, deterministic, no model):
//   1. Every such choice is a "knob" with a few options, each scored on what buyers care about (accuracy, toughness,
//      hand finishing, a movement worth looking at ...). The person's own words turn into weights on those scores.
//   2. Each option is priced once with the site's own price model (guide.js estimate), on the person's watch.
//   3. Start from the cheapest sound version of the look. Then take, again and again, the step that buys the most of
//      what this person cares about per dollar, as long as the likely price (the middle of the estimate) stays inside
//      the budget and the engine still passes the watch. Every accepted step is re-priced exactly, so the figures in a
//      reply are always the price model's own. This is the usual greedy answer to a multiple-choice knapsack: at most
//      a few hundred price calls, a few tens of milliseconds.
//   4. When even the simplest version is above the budget, parts of the wish itself give way, least harm to the stated
//      preferences first (natural stones to laboratory ones ... solid gold to a coating ... a mechanical movement to
//      quartz), and the reply says which, and from what price the full look is possible. What can be SEEN to be a
//      different watch (stones removed, another dial) is never changed here: it is only named as a further saving.
//   5. "The best of everything" skips the budget: every knob goes to its top option the engine allows.
import { CALIBERS, CASE_MATERIALS, OPTIONS, GEMS, LEATHERS, isElectric, markerMakeOf } from './catalog.js';
import { normalize, derive, validate } from './engine.js';
import * as G from './guide.js';

// ---------- 1. reading the person ----------
const SMALL = { a: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20, 'twenty five': 25, thirty: 30, forty: 40, fifty: 50, sixty: 60, eighty: 80, hundred: 100 };
const NUM_WORDS = new RegExp(`\\b(${Object.keys(SMALL).sort((a, b) => b.length - a.length).join('|')})(?:\\s+and\\s+a\\s+half)?\\s+(hundred|thousand|grand|million)\\b`, 'g');
/** "ten thousand dollars", "two grand", "fifteen hundred": number words before a sum become digits. */
export const sumWords = (text) => String(text ?? '').replace(NUM_WORDS, (m, n, unit) => `${(SMALL[n] + (/and a half/.test(m) ? 0.5 : 0)) * (unit === 'hundred' ? 100 : unit === 'million' ? 1e6 : 1000)}`);

/** Words that ask for the top of everything, in English and simple Hebrew. */
export const TOP_WORDS = /\b(most expensive|best of everything|the (very |absolute )?best\b|top of the (line|range)|top[- ](quality|grade|spec|notch)|(highest|best|finest|top) (possible )?(quality|grade|spec|specification)s?( (of|in|for|on) )?(everything|every part|all (the )?parts)?|highest (quality|grade)|no (budget )?limit|unlimited( budget)?|money (is )?no object|price (is )?no object|cost (is )?no (object|issue)|spare no expense|no expense spared|sky(’|')?s the limit|whatever it costs|the finest|everything (top|the best))\b|הכי יקר|הכי טוב|הכי איכותי|הכי משובח|בלי הגבלת תקציב|ללא הגבלת תקציב|אין הגבלת תקציב|בלי הגבלה|בלי מגבלת תקציב|ללא מגבלת תקציב|כסף לא (משחק|בעיה)/i;
const BARE_SUM = /\bfor (?:about |around |roughly |only |just )?(\d{1,3}(?:,\d{3})+|\d{3,6})(?!\s*(?:mm|cm|m\b|atm|bar|g\b|years?|hours?|h\b|%|people|days?))\b/;

/**
 * What these words say about money, or null: guide.js readBudget, plus sums said in words, a bare "for 1200",
 * and `top: true` when the person asks for the best of everything.
 */
export function readBudget(text) {
  const words = sumWords(String(text ?? '').toLowerCase());
  let out = G.readBudget(words);
  if (!out && sumWords(String(text ?? '').toLowerCase()) !== String(text ?? '').toLowerCase()) { NUM_WORDS.lastIndex = 0; const m = NUM_WORDS.exec(String(text ?? '').toLowerCase()); NUM_WORDS.lastIndex = 0; const n = m ? Number(sumWords(m[0])) : 0; if (n >= 150) out = { about: n, min: Math.round(n * 0.75), max: Math.round(n * 1.15) }; } // "two grand"
  if (!out) { const m = words.match(BARE_SUM); const n = m ? Number(m[1].replace(/,/g, '')) : 0; if (n >= 150) out = { about: n, min: Math.round(n * 0.75), max: Math.round(n * 1.15) }; }
  const question = /^\s*(what|which|who|is|are|does|do|how|why|can)\b.*\?\s*$/.test(words);
  // "take the Heirloom level" picks a card: it does not replace the budget the person gave
  if (out && out.max == null && !out.unlimited && /\b(take|choose|go with|i(’|')?ll have|make it) the (essential|signature|heirloom)\b/.test(words)) out = null;
  if (TOP_WORDS.test(words) && !question && out?.max == null) out = { ...(out ?? {}), unlimited: true, level: 3, top: true };
  return out;
}
/** guide.js mergeBudget; a new amount ends "the best of everything", and that wish ends an old amount. */
export function mergeBudget(old, now) {
  const out = G.mergeBudget(old, now);
  if (out && now && !now.top && (now.max != null || now.level != null)) delete out.top;
  return out;
}

// What a person may care about. Each entry: the key, how they say it, the line that names it back to them.
export const PREFERENCES = {
  accuracy: [/\baccura|\bprecis|keeps? (good |perfect |exact )?time|\bpunctual|on time\b|מדויק|דיוק/, 'accuracy'],
  seeMovement: [/see (the |its |it |that )?(movement|mechanism|works|gears|insides?|heart)|(display|glass|open|exhibition|see[- ]through|sapphire|transparent) (case ?)?back|watch (it|the movement) (work|tick|beat)|לראות את המנגנון|גב שקוף/, 'a movement you can see'],
  mechanical: [/\bmechanical\b|\bautomatic\b|self[- ]winding|hand[- ]w(ound|inding)|no batter(y|ies)|not (a )?quartz|מכני|אוטומטי/, 'a mechanical movement'],
  thin: [/\b(thin|thinner|slim|slimmer|flat|low[- ]profile|slender)\b|under (the|a|my) (cuff|sleeve|shirt)|דק\b|דקיק/, 'thinness'],
  tough: [/\btough|\brugged|\brobust|\bdurable|hard[- ]wearing|scratch|\bbeater\b|water[- ]?(proof|resist)|\bswim|\bshower|indestruct|\bknocks?\b|עמיד|חזק/, 'toughness and water resistance'],
  precious: [/solid (\w+ )?gold|real gold|\b(18|14|22) ?k(t|arat)?\b|\bplatinum\b|precious metal|זהב אמיתי|זהב מלא|פלטינה/, 'precious metal'],
  stones: [/\bdiamonds?\b|\bgem(s|stones?)?\b|\bjewel(le)?ry\b|\bsparkl|\bbling\b|\bbrilliants?\b|יהלומ|תכשיט|אבני חן/, 'stones'],
  grade: [/(swiss|good|quality|fine|serious|proper|high[- ]grade|top[- ]grade|famous|respected|best) (movement|calib(re|er)|mechanism)|\bchronometer\b|\bcosc\b|\bsellita\b|\beta\b|מנגנון (טוב|שוויצרי|איכותי)/, 'a high-grade movement'],
  handFinish: [/hand[- ]?(finish|made|craft|engrav|polish|stitch|work)|\bcraftsmanship\b|\bartisan|\bfinishing\b|עבודת יד|גימור/, 'hand finishing'],
  lowMaintenance: [/low[- ]maintenance|no (fuss|servic\w*|upkeep)|easy to (own|keep|service|live with)|cheap to (service|maintain|run|keep)|(never|not|don[’']?t want to) (have to )?(service|wind|set)|set and forget|\breliab|hassle|תחזוקה/, 'low maintenance'],
  light: [/\blightweight\b|\b(light|lighter)\b(?! (blue|green|grey|gray|brown|pink|dial|colou?r|powered|touch|cream))|not (too )?heavy|קל משקל/, 'light weight'],
  hypoallergenic: [/hypoallergenic|\ballerg|\bnickel\b|sensitive skin|אלרג/, 'kind to sensitive skin'],
  swiss: [/swiss[- ]made|made in switzerland|\bswiss\b|שוויצרי|שווייץ/, 'made in Switzerland'],
  japan: [/made in japan|\bjapanese\b|\bjapan\b|יפני|יפן/, 'made in Japan'],
  german: [/made in germany|\bgerman\b|\bgermany\b|glash[uü]tte|גרמני/, 'made in Germany'],
  vintage: [/\bvintage\b|\bretro\b|old[- ]school|\bheritage\b|mid[- ]century|וינטג/, 'a vintage look'],
  smallWrist: [/(small|slim|thin|tiny|narrow|slender) wrist|\b(tiny|small|petite|dainty|little) (\w+ )?watch\b|\bpetite\b|for (my wife|her|a woman|a lady|my mother|my daughter|my girlfriend)|\bladies\b|\bwomen[’']?s\b|יד קטנה|לאשתי|לאישה/, 'a small wrist'],
  largeWrist: [/(big|large|thick|wide) wrist|יד גדולה/, 'a large wrist'],
  gift: [/\bgift\b|\bpresent\b|\bbirthday\b|\banniversary\b|\bretirement\b|\bgraduation\b|for my (wife|husband|father|dad|mother|mum|mom|son|daughter|brother|sister|friend|boss|girlfriend|boyfriend|partner|grandfather|grandmother)|מתנה|יום הולדת/, 'a gift'],
  wedding: [/\bwedding\b|\bbride\b|\bgroom\b|\bengagement\b|חתונה/, 'a wedding'],
  daily: [/\bdaily\b|every ?day\b|all day|\boffice\b|work watch|only watch|one watch|יומיומי|כל יום/, 'daily wear'],
  diving: [/\bdiv(e|ing|er)\b|\bsnorkel|\bscuba\b|\bsurf|\bsail|צלילה/, 'diving'],
  dress: [/\bdress\b|\bformal\b|\bsuit\b|black tie|\belegant\b|\bevening\b|אלגנטי/, 'dress wear'],
};
const DISMISS = /(don[’']?t|do not|doesn[’']?t|not|no need|never) (really )?(care|mind|matter|need|bothered?|important|fussed)|not important|doesn[’']?t matter|whatever|לא חשוב|לא אכפת/;
const STRESS = /most important|above all|more than anything|must\b|main thing|matters? most|priority|absolutely|really care|care most|הכי חשוב/;
const STATED = 4, STRESSED = 6;

/** The preferences in these words, with weights: { key: weight }. 0 means "does not matter to me". */
export function readPrefs(text) {
  const words = String(text ?? '').toLowerCase(), out = {};
  for (const clause of words.split(/[.;!?]| but | though |,(?= (?:but|and i|i ))/)) {
    const off = DISMISS.test(clause), hard = STRESS.test(clause);
    for (const [key, [re]] of Object.entries(PREFERENCES)) if (re.test(clause)) out[key] = off ? 0 : Math.max(out[key] ?? 0, hard ? STRESSED : STATED);
  }
  if (out.swiss && /swiss (army|cheese)/.test(words)) delete out.swiss;
  return out;
}
/** Later words add to and overrule earlier ones. */
export function mergePrefs(old, now) {
  const out = { ...(old && typeof old === 'object' ? old : {}) };
  for (const [k, v] of Object.entries(now ?? {})) if (Object.hasOwn(PREFERENCES, k) && Number.isFinite(Number(v))) out[k] = Math.max(0, Math.min(STRESSED, Number(v)));
  return out;
}
export const cleanPrefs = (p) => mergePrefs({}, p);
export const hasPrefs = (p) => Boolean(p) && Object.values(p).some((v) => v > 0);
/** True when the person named a quality they care about (accuracy, toughness ...), not only an occasion or a wrist. */
export const hasWishes = (p) => Boolean(p) && Object.keys(DIM).some((k) => p[k] > 0);
/** { budget, prefs, said }: everything one sentence says about money and what matters. */
export function readPerson(text) {
  const prefs = readPrefs(text);
  return { budget: readBudget(text), prefs, said: Object.keys(prefs).filter((k) => prefs[k] > 0).map((k) => PREFERENCES[k][1]) };
}
/** Preferences rebuilt from a conversation, for a page that passes no state. */
export function prefsFrom(history) {
  let out = {};
  for (const h of Array.isArray(history) ? history : []) {
    const mine = typeof h === 'string' ? h : h && (['me', 'client', 'user', 'you'].includes(h.who) || h.from === 'client' || h.role === 'user') ? String(h.text ?? h.content ?? '') : null;
    if (mine) out = mergePrefs(out, readPrefs(mine));
  }
  return out;
}

const DIM = { accuracy: 'accuracy', seeMovement: 'see', mechanical: 'mech', thin: 'thin', tough: 'tough', precious: 'precious', stones: 'stones', grade: 'grade', handFinish: 'hand', lowMaintenance: 'lowMaint', light: 'light', hypoallergenic: 'hypo', swiss: 'swiss', japan: 'japan', german: 'german', vintage: 'vintage' };
// Unknown preferences are balanced: sound all round, nothing precious assumed.
const BALANCED = { overall: 1, accuracy: 0.6, see: 0.5, tough: 0.7, precious: 0, stones: 0.3, grade: 0.8, hand: 0.6, lowMaint: 0.4, hypo: 0, swiss: 0, japan: 0, german: 0, vintage: 0, thin: 0, light: 0, mech: 0, legible: 0.5 };
// What an occasion implies, more gently than a stated wish.
const IMPLIES = { daily: { tough: 2.5, lowMaint: 2, accuracy: 1.5, legible: 1.5 }, diving: { tough: 4, legible: 2.5 }, dress: { thin: 2.5, hand: 2 }, wedding: { hand: 2.5 }, gift: { hand: 1.5 }, seeMovement: { mech: 4, hand: 1.5 }, swiss: { grade: 1.5 }, grade: { mech: 2 } };
const OCCASION = { daily: 'it is for every day', diving: 'it is for diving', dress: 'it is a dress watch', wedding: 'it is for a wedding', gift: 'it is a gift' };
const SAID = { accuracy: 'you care about accuracy', see: 'you want to see the movement', mech: 'you want a mechanical movement', thin: 'you want it thin', tough: 'you want it tough', precious: 'you asked for precious metal', stones: 'the stones matter to you', grade: 'you want a high-grade movement', hand: 'you care about hand finishing', lowMaint: 'you want low maintenance', light: 'you want it light', hypo: 'you have sensitive skin', swiss: 'you want it Swiss', japan: 'you want it Japanese', german: 'you want it German', vintage: 'you want a vintage feel', legible: 'you need to read it at a glance' };

/** The weights this person puts on each quality, and which of them they stated themselves. */
export function weightsOf(prefs = {}) {
  const W = { ...BALANCED }, stated = new Map(), p = cleanPrefs(prefs);
  for (const [k, v] of Object.entries(p)) if (DIM[k]) { W[DIM[k]] = v; if (v > 0) stated.set(DIM[k], SAID[DIM[k]]); }
  // what an occasion implies counts too, more gently, and is named by the occasion; a stated wish is never lowered by it
  for (const [k, v] of Object.entries(p)) if (v > 0) for (const [dim, w] of Object.entries(IMPLIES[k] ?? {})) {
    if (p[Object.keys(DIM).find((key) => DIM[key] === dim)] != null) continue;
    W[dim] = Math.max(W[dim], w);
    if (!stated.has(dim) && OCCASION[k]) stated.set(dim, OCCASION[k]);
  }
  return { W, stated };
}

// ---------- 2. the knobs: every choice that changes cost and quality without changing the look ----------
// How each calibre stands on what buyers ask about. 0 to 1; a judgement of the catalogue, not a measurement.
const CAL_Q = {
  'miyota-2035': { grade: 0.05, accuracy: 1, see: 0, lowMaint: 0.9 }, 'ronda-715': { grade: 0.2, accuracy: 1, see: 0, lowMaint: 1 }, 'epson-vs42': { grade: 0.2, accuracy: 1, see: 0, lowMaint: 1 },
  'tmi-nh35a': { grade: 0.3, accuracy: 0.2, see: 0.3, lowMaint: 0.8 }, 'tmi-nh38a': { grade: 0.3, accuracy: 0.2, see: 0.4, lowMaint: 0.8 }, 'tmi-nh34a': { grade: 0.35, accuracy: 0.2, see: 0.3, lowMaint: 0.8 },
  'miyota-8215': { grade: 0.22, accuracy: 0.15, see: 0.2, lowMaint: 0.8 }, 'miyota-9015': { grade: 0.5, accuracy: 0.4, see: 0.45, lowMaint: 0.7 }, 'miyota-9039': { grade: 0.5, accuracy: 0.4, see: 0.45, lowMaint: 0.7 }, 'miyota-9130': { grade: 0.55, accuracy: 0.4, see: 0.45, lowMaint: 0.7 },
  'seagull-st2130': { grade: 0.28, accuracy: 0.3, see: 0.35, lowMaint: 0.4 }, 'seagull-st3600': { grade: 0.28, accuracy: 0.2, see: 0.6, lowMaint: 0.4 }, 'seagull-st1901': { grade: 0.45, accuracy: 0.25, see: 0.85, lowMaint: 0.3 },
  'sellita-sw200-1': { grade: 0.7, accuracy: 0.5, see: 0.6, lowMaint: 0.5 }, 'ljp-g100': { grade: 0.85, accuracy: 0.55, see: 0.7, lowMaint: 0.5 }, 'sellita-sw300-1': { grade: 0.9, accuracy: 0.55, see: 0.7, lowMaint: 0.5 },
  'eta-6497-1': { grade: 0.7, accuracy: 0.35, see: 0.9, lowMaint: 0.55 }, 'peseux-7001': { grade: 0.75, accuracy: 0.4, see: 0.7, lowMaint: 0.55 },
  'sellita-sw280-1': { grade: 0.85, accuracy: 0.5, see: 0.6, lowMaint: 0.45 }, 'sellita-sw500-1': { grade: 0.9, accuracy: 0.5, see: 0.7, lowMaint: 0.3 },
};
const calQ = (id) => CAL_Q[id] ?? { grade: 0.4, accuracy: 0.3, see: 0.4, lowMaint: 0.5 };
const EXOTIC = ['alligator', 'lizard', 'ostrich'];
const CRAFT_DIALS = ['guilloche', 'meteorite', 'stone', 'marquetry', 'mop'];
const low = (t) => `${String(t).charAt(0).toLowerCase()}${String(t).slice(1)}`;
const cap = (t) => `${String(t).charAt(0).toUpperCase()}${String(t).slice(1)}`;
const an = (word) => (/^[aeio]/.test(word) ? 'an' : 'a');
const mid = (est) => Math.sqrt(est.low * est.high);
const EPS = 0.01; // sums that went through a currency rate and back
/** A sum rounded to two figures, upward or downward, so that a promise made with it holds. */
const nice = (n, up = true) => { if (n <= 0) return 0; const unit = 10 ** Math.max(0, Math.floor(Math.log10(n)) - 1); return (up ? Math.ceil(n / unit - 1e-9) : Math.floor(n / unit + 1e-9)) * unit; };
const functionsOf = (c) => c.complications.filter((k) => k !== 'date').sort().join('+');

function movementKnob(d, ctx) {
  const c = CALIBERS[d.caliber], skeleton = d.dialFinish === 'skeleton';
  const same = (o) => functionsOf(o) === functionsOf(c) && JSON.stringify(o.subdials) === JSON.stringify(c.subdials) && (o.moon ?? 0) === (c.moon ?? 0) && (o.gauge ?? 0) === (c.gauge ?? 0);
  const kind = (o) => (ctx.gave.has('quartz') ? isElectric(o) : o.type === c.type || (ctx.electricOK && isElectric(o) && !isElectric(c)));
  const ids = Object.keys(CALIBERS).filter((id) => {
    const o = CALIBERS[id];
    if (id === d.caliber && !ctx.gave.has('quartz')) return true;
    if (ctx.keep.has('caliber') || (d.subdials ?? '') !== '') return false;
    return same(o) && kind(o) && (!d.dateWindow || o.datePos) && (!skeleton || (!isElectric(o) && (o.skeletonisable || !c.skeletonisable))) && derive({ ...d, caliber: id }).minCaseD <= d.caseDiameter;
  });
  // the best calibre of this kind that the case cannot hold: said, never silently passed over
  const tooBig = Object.keys(CALIBERS).filter((id) => !ids.includes(id) && same(CALIBERS[id]) && CALIBERS[id].type === c.type && (!d.dateWindow || CALIBERS[id].datePos) && derive({ ...d, caliber: id }).minCaseD > d.caseDiameter).sort((a, b) => calQ(b).grade - calQ(a).grade)[0];
  return {
    id: 'movement', part: 'Movement', is: (x) => x.caliber,
    held: tooBig && calQ(tooBig).grade > Math.max(...ids.map((id) => calQ(id).grade)) ? `the ${CALIBERS[tooBig].name} is graded higher, and needs a case at least ${derive({ ...d, caliber: tooBig }).minCaseD} mm wide` : null,
    opts: ids.sort((a, b) => calQ(a).grade - calQ(b).grade || CALIBERS[a].cost[1] - CALIBERS[b].cost[1]).map((id) => {
      const o = CALIBERS[id], q = calQ(id), el = isElectric(o);
      return {
        id, patch: el ? { caliber: id, accuracy: 'delivered', movementDecor: 'plain' } : { caliber: id }, name: `${o.name} (${o.origin})`, rank: q.grade,
        q: { grade: q.grade, overall: q.grade * 0.9, accuracy: q.accuracy, see: q.see * 0.5, lowMaint: q.lowMaint, mech: el ? 0 : 1, swiss: o.origin === 'Switzerland' ? 1 : 0, japan: o.origin === 'Japan' ? 1 : 0, german: o.origin === 'Switzerland' ? 0.4 : 0 },
        why: { default: el ? 'a few seconds a month, nothing to wind or regulate' : `${o.note.charAt(0).toLowerCase()}${o.note.slice(1)}${o.vph >= 28800 ? ', with a smooth-sweeping seconds hand' : ''}`,
          accuracy: el ? 'within a few seconds a month: far closer than any mechanical watch' : o.vph >= 28800 ? 'a high-beat movement holds its rate better through the day' : null,
          grade: o.origin === 'Switzerland' ? 'a Swiss calibre watchmakers everywhere know and respect' : null, see: !el && q.see >= 0.6 ? 'worth looking at through the back' : null,
          lowMaint: el ? 'a battery every few years and nothing else' : q.lowMaint >= 0.7 ? 'cheap to service anywhere, or simply replaced' : null, swiss: o.origin === 'Switzerland' ? 'made in Switzerland' : null, japan: o.origin === 'Japan' ? 'made in Japan' : null },
        ok: el ? 'quartz is the accurate, carefree choice; it only lacks a mechanism to watch' : o.origin === 'Japan' ? 'a Japanese workhorse: it keeps honest time and any watchmaker services it cheaply' : o.origin === 'China' ? 'honest value once your watchmaker has checked and regulated it' : 'a sound Swiss movement',
      };
    }),
  };
}

function caseKnob(d, ctx) {
  const hue = G.hueOf(d), cur = CASE_MATERIALS[d.caseMaterial], wish = cur.precious && !ctx.gave.has('metal');
  const m = (id, coating, name, rank, q, why, ok, more = {}) => ({ id: `${id}/${coating}`, patch: { caseMaterial: id, coating, ...more }, name, rank, q: { overall: 0, ...q }, why: typeof why === 'string' ? { default: why } : why, ok });
  const steel = [m('steel-316l', 'none', '316L steel', 0, {}, 'the standard watch steel', 'the steel most good watches are made of: nothing is lost to the eye'),
    m('steel-904l', 'none', '904L steel', 1, { overall: 0.25, tough: 0.15 }, 'resists corrosion better and takes a brighter polish', 'a fine steel'),
    ...(ctx.W.tough >= 2 || d.caseMaterial === 'steel-hardened' ? [m('steel-hardened', 'none', 'surface-hardened steel', 2, { overall: 0.2, tough: 0.9 }, { default: 'resists scratches about four times better', tough: 'about four times harder to scratch than plain steel' }, 'hardened steel')] : [])];
  const white = [m('gold-white', 'none', '18K white gold', 5, { precious: 0.85, overall: 0.3, hypo: -0.3 }, { default: 'solid white gold: hallmarked, with real metal value', precious: 'solid 18K white gold, hallmarked' }, 'white gold is the same colour as platinum, a third lighter on the wrist'),
    m('platinum', 'none', '950 platinum', 6, { precious: 1, overall: 0.4, hypo: 0.3 }, { default: 'the noblest white metal: dense, pure, and it never loses its colour', precious: 'solid platinum, the noblest white metal' }, 'platinum')];
  const lists = {
    steel: [...steel, ...(ctx.preciousOK ? white : [])], white: [...steel.slice(0, 2), ...white],
    yellow: [m('steel-316l', 'pvd-gold', 'gold-tone coating on steel', 0, {}, 'the gold colour over steel', 'the same gold colour to the eye; the coating is hard, and can wear at sharp edges after years'),
      m('gold-14k', 'none', '14K yellow gold', 4, { precious: 0.7, overall: 0.25 }, { default: 'solid gold: the colour goes right through and can be re-polished for generations', precious: 'solid 14K gold, hallmarked' }, '14K is solid gold, a little paler and harder than 18K, at about two thirds of the metal cost'),
      m('gold-yellow', 'none', '18K yellow gold', 5, { precious: 1, overall: 0.35 }, { default: 'solid 18K gold: the colour goes right through and can be re-polished for generations', precious: 'solid 18K gold, hallmarked' }, '18K yellow gold')],
    rose: [m('steel-316l', 'pvd-rose', 'rose-gold-tone coating on steel', 0, {}, 'the rose-gold colour over steel', 'the same rose colour to the eye; the coating is hard, and can wear at sharp edges after years'),
      m('gold-rose', 'none', '18K rose gold', 5, { precious: 1, overall: 0.35 }, { default: 'solid 18K rose gold: the colour goes right through and can be re-polished for generations', precious: 'solid 18K rose gold, hallmarked' }, '18K rose gold')],
    titanium: [m('titanium-2', 'none', 'Grade 2 titanium', 0, { hypo: 1, light: 0 }, 'light and kind to the skin', 'pure titanium: just as light, it only stays matte and marks a little sooner'),
      m('titanium-5', 'none', 'Grade 5 titanium', 1, { overall: 0.3, tough: 0.4, hypo: 1 }, { default: 'the harder titanium alloy: it scratches less and can be polished', tough: 'the hard titanium alloy, which scratches far less' }, 'Grade 5 titanium')],
    black: d.caseMaterial === 'ceramic' ? [] : [m('steel-316l', 'dlc-black', 'black DLC on steel', 0, {}, 'a hard black coating over steel', 'the same black to the eye, on steel'),
      m('titanium-5', 'dlc-black', 'black DLC on Grade 5 titanium', 1, { overall: 0.3, tough: 0.3, hypo: 0.8 }, 'the same black on titanium: lighter, and grey rather than bright where it ever wears', 'black-coated titanium')],
  };
  let opts = lists[hue] ?? [];
  const precious = (o) => Boolean(CASE_MATERIALS[o.patch.caseMaterial].precious);
  if (wish) opts = opts.filter((o) => precious(o) && (ctx.top || o.id === `${d.caseMaterial}/${d.coating}`)); // solid metal they chose stays their metal: only “the best” raises it, only the budget lowers it
  else if (!ctx.preciousOK) opts = opts.filter((o) => !precious(o));
  if (hue === 'yellow' || hue === 'rose') for (const o of opts) if (precious(o)) o.apply = (x) => ({ ...o.patch, customWork: G.setNote(x.customWork, 'PVD tone', null) });
  // the case as it is always remains a choice; a coated case the person already has keeps its own tone note
  const mine = `${d.caseMaterial}/${d.coating}`;
  if (!opts.some((o) => o.id === mine) && !(cur.precious && ctx.gave.has('metal'))) opts.push(m(d.caseMaterial, d.coating, G.caseName(d), 0.5, {}, 'as you have it', 'the case as you have it'));
  if (ctx.keep.has('caseMaterial')) opts = opts.filter((o) => o.id === mine);
  const reason = { titanium: 'titanium is the look: grey, matte and light. A white precious metal would change its colour and triple its weight', black: 'the black is a hard carbon coating: no precious metal is black, so titanium under it is the top choice', bronze: 'bronze is the look, and there is no finer grade of it', carbon: 'forged carbon is the look: nothing is graded above it' };
  return { id: 'case', part: 'Case', is: (x) => `${x.caseMaterial}/${x.coating}`, opts: opts.sort((a, b) => a.rank - b.rank), held: ctx.top && (reason[hue] ?? (d.caseMaterial === 'ceramic' ? 'ceramic is the look: it is already the hardest case there is' : null)) };
}

/** Every knob of this watch, each with its options from plain to best. */
function knobsOf(d, ctx) {
  const c = CALIBERS[d.caliber], x = derive(d), W = ctx.W, out = [];
  const knob = (id, part, is, opts, held = null) => { if (opts.length) out.push({ id, part, is, opts: opts.map((o, i) => ({ rank: i, ...o, q: { overall: 0, ...o.q }, why: typeof o.why === 'string' ? { default: o.why } : o.why })), held }); };
  const fixed = (...fields) => fields.some((f) => ctx.keep.has(f));
  out.push(movementKnob(d, ctx));
  const mech = !isElectric(c) && !ctx.gave.has('quartz');
  if (!fixed('accuracy')) knob('accuracy', 'Accuracy', (v) => v.accuracy, [
    { id: 'delivered', patch: { accuracy: 'delivered' }, name: 'timed as it leaves the factory', q: {}, why: 'as supplied', ok: 'as supplied it is usually within 20 to 40 seconds a day: you reset it about once a week' },
    { id: 'regulated', patch: { accuracy: 'regulated' }, name: 'regulated by your watchmaker', q: { accuracy: 0.55, overall: 0.3 }, why: { default: 'tuned on a timing machine to about 10 seconds a day, with the test sheet', accuracy: 'tuned to about 10 seconds a day instead of 20 to 40' }, ok: 'regulated to about 10 seconds a day: the certificate adds a paper, not a better day on the wrist' },
    { id: 'chronometer', patch: { accuracy: 'chronometer' }, name: 'certified chronometer', q: { accuracy: 0.85, grade: 0.35, overall: 0.35 }, why: { default: 'tested for 15 days by the Swiss office: −4 to +6 seconds a day, with the certificate', accuracy: 'independently certified to −4/+6 seconds a day' }, ok: '' },
  ]);
  if (!fixed('movementDecor')) knob('decor', 'Movement finish', (v) => v.movementDecor, [
    { id: 'plain', patch: { movementDecor: 'plain' }, name: 'movement left plain', q: {}, why: 'as supplied', ok: 'a plain movement runs exactly as well; decoration is only for looking at' },
    { id: 'decorated', patch: { movementDecor: 'decorated' }, name: 'decorated movement', q: { see: 0.8, hand: 0.3, overall: 0.2 }, why: { default: 'striped bridges, polished screw heads and a finished rotor, seen through the back', see: 'striping, polished screws and a finished rotor: what you will be looking at' }, ok: '' },
    ...(d.movementDecor === 'custom-rotor' ? [{ id: 'custom-rotor', patch: { movementDecor: 'custom-rotor' }, name: 'decorated, with your own rotor', q: { see: 1, hand: 0.4, overall: 0.25 }, why: 'your own rotor, as you asked', ok: '' }] : []),
  ]);
  if (!fixed('caseback')) {
    const skeleton = d.dialFinish === 'skeleton';
    knob('back', 'Back', (v) => v.caseback, [
      ...(skeleton ? [] : [{ id: 'solid', patch: { caseback: 'solid' }, name: 'solid back', q: { tough: 0.15 }, why: 'a plain steel back: thinner, and room for a long engraving', ok: isElectric(c) ? 'a quartz module is nothing to look at, so the back is solid' : 'a solid back is thinner, seals well and leaves room to engrave' }]),
      { id: 'display', patch: { caseback: 'display' }, name: 'sapphire display back', q: { see: 1, overall: mech ? 0.15 : 0 }, why: { default: 'the movement shows through a sapphire back', see: 'a sapphire back, so you see the movement working' }, ok: '' },
    ]);
  }
  out.push(caseKnob(d, ctx));
  if (d.crystal !== 'acrylic' && !fixed('crystal')) knob('crystal', 'Crystal', (v) => v.crystal, [
    { id: 'mineral', patch: { crystal: 'mineral' }, name: 'mineral glass', q: {}, why: 'hardened glass', ok: 'mineral glass scratches sooner than sapphire, and costs little to replace when it does' },
    { id: 'sapphire', patch: { crystal: 'sapphire' }, name: 'sapphire crystal', q: { tough: 0.8, overall: 0.6 }, why: { default: 'very hard to scratch: it looks new in twenty years', tough: 'almost impossible to scratch in daily wear' }, ok: '' },
  ], d.crystal === 'acrylic' ? null : null);
  if (!fixed('arCoating')) knob('ar', 'Anti-reflection', (v) => v.arCoating, [
    { id: 'none', patch: { arCoating: 'none' }, name: 'no anti-reflective coating', q: {}, why: 'uncoated', ok: 'without the coating the glass only reflects a little more in bright light' },
    { id: 'inside', patch: { arCoating: 'inside' }, name: 'anti-reflective coating inside', q: { overall: 0.25, legible: 0.6 }, why: { default: 'cuts reflections where it cannot be scratched', legible: 'cuts reflections, so the dial reads at a glance' }, ok: 'the inner coating does most of the work, and cannot be scratched off' },
    { id: 'both', patch: { arCoating: 'both' }, name: 'anti-reflective coating on both sides', q: { overall: 0.33, legible: 1 }, why: { default: 'the glass almost disappears over the dial', legible: 'the glass almost disappears: the easiest dial to read' }, ok: '' },
  ]);
  if (!fixed('quality')) knob('finish', 'Finishing', (v) => v.quality, [
    { id: 'standard', patch: { quality: 'standard' }, name: 'standard finishing', q: {}, why: 'clean machine finishing, assembled and checked by hand', ok: 'clean machine finishing, checked and assembled by hand: nothing is wrong with it, it is simply fewer bench hours' },
    { id: 'fine', patch: { quality: 'fine' }, name: 'fine hand finishing', q: { hand: 0.55, overall: 0.55 }, why: { default: 'bevels, brushing and polish finished by hand wherever they show', hand: 'bevels and polish finished by hand wherever they show: days at the bench, not hours' }, ok: 'fine finishing is hand work wherever it shows; the level above adds the surfaces nobody sees' },
    { id: 'haute', patch: { quality: 'haute' }, name: 'haute hand finishing', q: { hand: 1, overall: 0.7 }, why: { default: 'every surface, seen or unseen, finished by hand: the part of a watch that cannot be added later', hand: 'every surface finished by hand, seen or unseen: weeks at the bench' }, ok: '' },
  ]);
  const handNote = G.getNote(d, 'Hands');
  if (d.handColor !== 'blue-painted' && (handNote == null || /^(stamped|hand-polished)$/.test(handNote)) && !fixed('customWork')) {
    const note = (v) => (v2) => ({ customWork: G.setNote(v2.customWork, 'Hands', v) });
    knob('hands', 'Hands', (v) => G.getNote(v, 'Hands') ?? 'usual', [
      { id: 'stamped', apply: note('stamped'), name: 'stamped hands', q: {}, why: 'pressed from sheet', ok: 'stamped hands have the same shape and colour; only the edges are less crisp under a loupe' },
      { id: 'usual', apply: note(null), name: 'cut and finished hands', q: { overall: 0.15 }, why: 'cut and finished: crisp edges', ok: 'cut and finished hands: crisp to the eye' },
      { id: 'hand-polished', apply: note('hand-polished'), name: 'hand-polished hands', q: { hand: 0.5, overall: 0.25 }, why: { default: 'polished by hand: they catch the light like a blade', hand: 'polished by hand, the first thing a watchmaker looks at' }, ok: '' },
    ]);
  }
  if (d.lume !== 'none' && d.lume !== 'cream' && !fixed('lumeGrade')) knob('lume', 'Glow', (v) => v.lumeGrade, [
    { id: 'standard', patch: { lumeGrade: 'standard' }, name: 'standard glow', q: {}, why: 'the standard grade', ok: 'the standard glow reads well for the first hours of the night' },
    { id: 'strong', patch: { lumeGrade: 'strong' }, name: 'extra-strong glow', q: { legible: 0.8, tough: 0.15, overall: 0.12 }, why: { default: 'glows brighter and through the whole night', legible: 'readable in the dark through the whole night' }, ok: '' },
  ]);
  const insert = ['dive', 'gmt', 'tachymeter'].includes(d.bezel) && d.bezelColor !== 'metal';
  if (insert && ['ceramic', 'aluminium'].includes(d.bezelInsert) && !fixed('bezelInsert')) knob('insert', 'Bezel insert', (v) => v.bezelInsert, [
    { id: 'aluminium', patch: { bezelInsert: 'aluminium' }, name: 'anodised aluminium insert', q: {}, why: 'the traditional insert', ok: 'aluminium is the traditional insert: it marks and fades gently with age, which many like' },
    { id: 'ceramic', patch: { bezelInsert: 'ceramic' }, name: 'ceramic insert', q: { tough: 0.5, overall: 0.3 }, why: { default: 'does not scratch or fade', tough: 'a bezel that does not scratch or fade' }, ok: '' },
  ]);
  if ((d.dialFinish === 'guilloche' || d.dialArt === 'flinque') && !fixed('patternMake')) knob('pattern', 'Dial pattern', (v) => (v.patternMake === 'auto' ? { standard: 'stamped', fine: 'cnc', haute: 'hand' }[v.quality] : v.patternMake), [
    { id: 'stamped', patch: { patternMake: 'stamped' }, name: 'pressed pattern', q: {}, why: 'pressed from a die', ok: 'a pressed pattern is the same design; only a loupe shows the softer edges' },
    { id: 'cnc', patch: { patternMake: 'cnc' }, name: 'machine-cut pattern', q: { overall: 0.3 }, why: 'cut by machine: sharp and even', ok: 'a machine-cut pattern is sharp and even; the hand-turned one adds the life of small irregularities' },
    { id: 'hand', patch: { patternMake: 'hand' }, name: 'pattern hand-turned on a rose engine', q: { hand: 1, overall: 0.45 }, why: { default: 'turned line by line on a rose engine: the light moves across it', hand: 'turned by hand on a rose engine, line by line' }, ok: '' },
  ]);
  if ((LEATHERS.includes(d.strap) || d.strap === 'canvas') && !fixed('strapMake', 'leatherGrade')) knob('strap', 'Strap', (v) => `${LEATHERS.includes(v.strap) ? v.leatherGrade : 'full-grain'}/${v.strapMake}`, [
    ...(LEATHERS.includes(d.strap) ? [{ id: 'corrected/workshop', patch: { leatherGrade: 'corrected', strapMake: 'workshop' }, name: 'corrected-grain leather', q: {}, why: 'sanded and embossed leather', ok: 'corrected-grain leather looks the same new; it ages less well, and a strap is replaced every few years anyway' }] : []),
    { id: 'full-grain/workshop', patch: { leatherGrade: 'full-grain', strapMake: 'workshop' }, name: d.strap === 'canvas' ? 'machine-stitched canvas' : 'full-grain leather, machine-stitched', q: { overall: 0.3 }, why: 'the whole hide: it softens and gains colour with wear', ok: 'machine stitching is even and strong; hand stitching is for the pleasure of it' },
    { id: 'full-grain/hand', patch: { leatherGrade: 'full-grain', strapMake: 'hand' }, name: d.strap === 'canvas' ? 'hand-stitched canvas' : 'full-grain leather, cut and stitched by hand', q: { hand: 0.6, overall: 0.4 }, why: { default: 'cut and saddle-stitched by hand: a seam that cannot run', hand: 'saddle-stitched by hand, like the case it holds' }, ok: '' },
  ]);
  if (d.strap === 'bracelet' && !fixed('braceletLinks', 'braceletFix')) knob('bracelet', 'Bracelet', (v) => `${v.braceletLinks}/${v.braceletFix}`, [
    { id: 'folded/pins', patch: { braceletLinks: 'folded', braceletFix: 'pins' }, name: 'folded-link bracelet', q: {}, why: 'folded links', ok: 'folded links look the same on the wrist; they are lighter and rattle a little' },
    { id: 'solid/pins', patch: { braceletLinks: 'solid', braceletFix: 'pins' }, name: 'solid-link bracelet', q: { overall: 0.4, tough: 0.35 }, why: { default: 'solid links and end links: no rattle, no stretch', tough: 'solid links that do not stretch or rattle' }, ok: 'pinned links hold as well as screwed ones; screws only make resizing easier' },
    { id: 'solid/screws', patch: { braceletLinks: 'solid', braceletFix: 'screws' }, name: 'solid-link bracelet with screwed links', q: { overall: 0.5, tough: 0.4, lowMaint: 0.3 }, why: 'solid links held by screws: resized at home with a screwdriver', ok: '' },
  ]);
  if (d.strap === 'bracelet' && ['auto', 'folding', 'micro'].includes(d.clasp) && !fixed('clasp')) knob('clasp', 'Clasp', (v) => (v.clasp === 'micro' ? 'micro' : 'folding'), [
    { id: 'folding', patch: { clasp: d.clasp === 'micro' ? 'auto' : d.clasp }, name: 'plain folding clasp', q: {}, why: 'a folding clasp', ok: 'a plain folding clasp holds just as well; you resize by a link instead of a click' },
    { id: 'micro', patch: { clasp: 'micro' }, name: 'clasp with micro-adjustment', q: { overall: 0.25, lowMaint: 0.2 }, why: 'adjusts by a few millimetres on the wrist, for a hot day', ok: '' },
  ]);
  const diamond = d.gem === 'diamond' || d.gem === 'lab-diamond';
  const stones = d.gem !== 'none' && x.gemCount + x.dialStones > 0;
  if (stones && diamond && !fixed('gem')) {
    const natural = { id: 'diamond', patch: { gem: 'diamond' }, name: 'natural diamonds', q: { stones: 1, precious: 0.2, overall: 0.1 }, why: { default: 'mined stones: rarity and resale, with the same fire', stones: 'natural diamonds: what a jeweller would value' }, ok: '' };
    const lab = { id: 'lab-diamond', patch: { gem: 'lab-diamond' }, name: 'laboratory diamonds', q: {}, why: 'grown diamonds: the same stone in every optical respect', ok: 'laboratory diamonds are identical to the eye and under a loupe; only rarity and resale differ' };
    knob('stoneKind', 'Stones', (v) => v.gem, d.gem === 'diamond' && !ctx.gave.has('lab') ? [...(ctx.top ? [] : []), natural] : ctx.gave.has('lab') || !ctx.naturalOK ? [lab] : [lab, natural]);
  }
  if (stones && !fixed('gemGrade')) knob('stoneGrade', 'Stone grade', (v) => v.gemGrade, [
    { id: 'good', patch: { gemGrade: 'good' }, name: 'stones clean to the eye', q: {}, why: 'clean to the eye', ok: 'stones this small show their grade only under a loupe: clean to the eye is what you see' },
    { id: 'fine', patch: { gemGrade: 'fine' }, name: 'fine stones (F-G colour, VS clarity)', q: { stones: 0.55, overall: 0.2 }, why: { default: 'whiter and cleaner, matched stone to stone', stones: 'whiter, cleaner stones, matched one to another' }, ok: 'fine grade is already white and clean; the top grade differs only under magnification' },
    { id: 'top', patch: { gemGrade: 'top' }, name: 'top-grade stones (D-F colour, VVS clarity)', q: { stones: 1, overall: 0.25 }, why: { default: 'the whitest, cleanest stones there are', stones: 'the whitest and cleanest stones there are' }, ok: '' },
  ]);
  if (stones && (ctx.top || W.stones >= 2 || d.gemCertificate === 'lab') && !fixed('gemCertificate')) knob('stoneCert', 'Stone papers', (v) => v.gemCertificate, [
    { id: 'none', patch: { gemCertificate: 'none' }, name: 'maker’s written statement for the stones', q: {}, why: 'the maker’s statement', ok: 'the maker’s written statement is the usual paper for small stones' },
    { id: 'lab', patch: { gemCertificate: 'lab' }, name: 'independent laboratory report for the stones', q: { stones: 0.4, overall: 0.08 }, why: 'an independent report of what the stones are', ok: '' },
  ]);
  if ((CASE_MATERIALS[d.caseMaterial].precious && !ctx.gave.has('metal')) || (ctx.preciousOK && ['steel', 'white', 'yellow', 'rose'].includes(G.hueOf(d)))) knob('hallmark', 'Hallmark', (v) => v.hallmark, [
    { id: 'maker', patch: { hallmark: 'maker' }, name: 'maker’s fineness stamp', q: {}, why: 'the maker’s stamp', ok: 'the maker’s stamp states the same fineness; the assay office only adds its own proof' },
    { id: 'assay', patch: { hallmark: 'assay' }, name: 'official assay-office hallmark', q: { precious: 0.3, overall: 0.05 }, why: 'tested and stamped by an official assay office', ok: '' },
  ]);
  if ((W.tough >= 2 || W.swim) && !ctx.top && !fixed('waterResistance') && d.waterResistance < 200) {
    const steps = [d.waterResistance, ...[100, 200].filter((w) => w > d.waterResistance && (w < 200 || ctx.diving) && w <= x.shape.maxWR)];
    if (steps.length > 1) knob('water', 'Water resistance', (v) => String(v.waterResistance), steps.map((w, i) => ({ id: String(w), patch: i ? { waterResistance: w, crown: 'screw-down' } : { waterResistance: w, crown: d.crown }, name: `${w} m water resistance${i ? ', screw-down crown' : ''}`, q: { tough: i * 0.5 }, why: { default: w >= 200 ? 'safe for diving' : 'safe for swimming', tough: w >= 200 ? 'sealed for diving, with a crown that screws shut' : 'sealed for swimming, with a crown that screws shut' }, ok: `${w} m is enough for rain and washing hands` })));
  }
  if (d.assembly === 'any' && !ctx.gave.has('asia') && (W.swiss > 0 || W.german > 0) && !fixed('assembly')) knob('assembly', 'Assembly', (v) => v.assembly, [
    { id: 'any', patch: { assembly: 'any' }, name: 'assembled where your watchmaker works', q: {}, why: 'wherever the chosen watchmaker works', ok: 'the watchmaker’s own bench, wherever it is, does the same work' },
    ...(W.swiss > 0 ? [{ id: 'switzerland', patch: { assembly: 'switzerland' }, name: 'cased and regulated in Switzerland', q: { swiss: 1 }, why: { default: 'cased, regulated and tested in Switzerland', swiss: 'cased and tested in Switzerland, as you asked' }, ok: '' }] : []),
    ...(W.german > 0 ? [{ id: 'germany', patch: { assembly: 'germany' }, name: 'cased and regulated in Germany', q: { german: 1 }, why: { default: 'cased, regulated and tested in Germany', german: 'cased and tested in Germany, as you asked' }, ok: '' }] : []),
  ]);
  return out.filter((k) => k.opts.length);
}

// What of the wish itself can give way, least harm first. `look: true` would make it a different watch to the eye: never done here, only named.
function givesOf(d, W) {
  const c = CALIBERS[d.caliber], x = derive(d), plain = functionsOf(c) === '' && !c.subdials.length && (d.subdials ?? '') === '';
  const list = [
    d.gem === 'diamond' && x.gemCount + x.dialStones > 0 && { id: 'lab', short: 'laboratory diamonds', harm: 0.4 + W.stones * 0.5, patch: () => ({}), text: 'Laboratory diamonds instead of natural ones: identical to the eye and under a loupe.' },
    d.handColor === 'blued' && { id: 'bluepaint', short: 'lacquered hands', harm: 0.5 + W.hand * 0.3, patch: () => ({ handColor: 'blue-painted' }), text: 'Blue-lacquered hands instead of heat-blued steel: the same blue, without its shifting depth.' },
    d.dialFinish === 'enamel' && d.dialArt === 'classic' && { id: 'lacquer', short: 'a lacquer dial', harm: 0.9 + W.hand * 0.4, patch: () => ({ dialFinish: 'lacquer' }), text: 'A lacquer dial instead of fired enamel: the same colour and gloss, without the depth of glass.' },
    EXOTIC.includes(d.strap) && { id: 'embossed', short: 'an embossed calf strap', harm: 1 + W.hand * 0.2, patch: (v) => ({ strap: 'calf', customWork: G.setNote(v.customWork, 'Strap', `calf embossed with ${an(d.strap)} ${d.strap} grain`) }), text: `Calf leather embossed with ${an(d.strap)} ${d.strap} grain instead of real ${d.strap}: the same look from a pace away.` },
    markerMakeOf(d) === 'applied' && d.markers !== 'none' && d.dialFinish !== 'skeleton' && { id: 'printed', short: 'printed markers', harm: 1.2 + W.hand * 0.3, patch: () => ({ markerMake: 'printed' }), text: 'Printed hour markers instead of applied metal ones: the same shapes, flat rather than raised.' },
    CASE_MATERIALS[d.caseMaterial].precious && ['yellow', 'rose', 'white'].includes(G.hueOf(d)) && { id: 'metal', short: 'a coated steel case', harm: 1.5 + W.precious * 1.2, patch: () => ({}), text: null },
    d.assembly === 'any' && ['caseOrigin', 'dialOrigin', 'handsOrigin', 'strapOrigin'].every((k) => d[k] === 'any') && { id: 'asia', short: 'making it in Asia', harm: 1.6 + (W.swiss + W.german + W.japan) * 1.5 + W.grade * 0.3, patch: () => ({ assembly: 'asia', caseOrigin: 'asia', dialOrigin: 'asia', handsOrigin: 'asia', strapOrigin: 'asia' }), text: 'The case, dial, hands and strap made, and the watch assembled, in China or Hong Kong: sound work at the lowest labour cost, and no European origin on the papers.' },
    !isElectric(c) && plain && d.dialFinish !== 'skeleton' && d.engravingOn !== 'movement' && { id: 'quartz', short: 'a quartz movement', harm: 2 + W.mech * 1.2 + W.see * 1.2 + W.grade * 0.6 - (W.accuracy >= 2 ? 1.6 : 0) - (W.lowMaint >= 2 ? 1 : 0), patch: () => ({ caseback: 'solid', accuracy: 'delivered', movementDecor: 'plain' }), text: null },
    d.engravingMotif !== 'none' && { id: 'engraving', look: true, text: 'leaving out the decorative engraving' },
    d.gem !== 'none' && x.gemCount + x.dialStones > 0 && { id: 'stones', look: true, text: 'leaving out the stones' },
    (CRAFT_DIALS.includes(d.dialFinish) || (d.dialFinish === 'enamel' && d.dialArt !== 'classic')) && { id: 'dial', look: true, text: `a plain sunburst dial instead of ${low(OPTIONS.dialFinish[d.dialFinish])}` },
    d.caseShape !== 'round' && { id: 'shape', look: true, text: 'a round case, which is far simpler to make than a shaped one' },
    !plain && !isElectric(c) && { id: 'functions', look: true, text: 'a plain three-hand movement instead of the complication' },
  ].filter(Boolean);
  return { soft: list.filter((g) => !g.look).sort((a, b) => a.harm - b.harm), look: list.filter((g) => g.look) };
}

// ---------- 3. the optimiser ----------
const LOOK_KEEP = ['caseShape', 'caseDiameter', 'dialColor', 'dialArt', 'dialLayout', 'markers', 'handStyle', 'strapColor', 'bezel', 'bezelColor', 'lugStyle', 'lugWidth', 'crownStyle', 'crystalShape', 'caseFinish', 'dateWindow', 'purpose', 'subdials', 'marks', 'details', 'engraving', 'engravingMotif'];
/** True when two designs are the same watch to the eye: shape, size, colours, layout, functions. */
export function sameLook(a, b) {
  const x = normalize(a), y = normalize(b);
  const hue = (v) => (G.hueOf(v) === 'white' ? 'steel' : G.hueOf(v)); // steel, white gold and platinum are one white metal to the eye
  const dial = (v) => (v.dialFinish === 'enamel' && v.dialArt === 'classic' ? 'lacquer' : v.dialFinish); // fired enamel and lacquer are one colour and gloss
  return LOOK_KEEP.every((k) => x[k] === y[k]) && dial(x) === dial(y) && hue(x) === hue(y) && functionsOf(CALIBERS[x.caliber]) === functionsOf(CALIBERS[y.caliber]);
}
const issueIds = (d, level) => new Set(validate(d).filter((i) => i.level === level).map((i) => i.id));

function context(design, { prefs = {}, budget = null, keep = [] } = {}) {
  const { W, stated } = weightsOf(prefs), p = cleanPrefs(prefs), top = Boolean(budget?.top);
  const d = normalize(design);
  return {
    W, stated, top, keep: new Set(keep), gave: new Set(), diving: p.diving > 0 || d.purpose === 'dive',
    preciousOK: top || W.precious >= 2, naturalOK: top || W.stones >= 2 || W.precious >= 2,
    // a movement that runs on a battery is offered only to someone who asked for accuracy or an easy life and did not ask for a mechanism
    electricOK: !top && (W.accuracy >= 2 || W.lowMaint >= 3) && W.mech < 2 && W.see < 2 && W.grade < 2,
  };
}

/** One watch being fitted: its knobs, a price for every option, and what is buildable. */
function workbench(base, ctx) {
  let d0 = normalize(base);
  for (const g of ctx.gives ?? []) d0 = normalize({ ...d0, ...g.patch(d0) });
  const knobs = knobsOf(d0, ctx);
  const cache = new Map();
  const make = (state) => { let d = { ...d0 }; knobs.forEach((k, i) => { const o = k.opts[state[i]]; Object.assign(d, o.apply ? o.apply(d) : o.patch); }); return normalize(d); };
  const priced = (state) => { const key = state.join(); let v = cache.get(key); if (!v) { const design = make(state), est = G.estimate(design); cache.set(key, v = { design, est, mid: mid(est) }); } return v; };
  const errors0 = issueIds(ctx.reference, 'error'), warns0 = issueIds(ctx.reference, 'warn');
  const okCache = new Map();
  // a watch the person asked to be thin is never made thicker by a fit
  const thin0 = d0.thicknessTarget > 0 || ctx.W.thin >= STATED ? derive(normalize(ctx.reference)).thickness : 0;
  const valid = (state) => { const key = state.join(); let v = okCache.get(key); if (v == null) { const issues = validate(priced(state).design); v = !issues.some((i) => (i.level === 'error' && !errors0.has(i.id)) || (i.level === 'warn' && !warns0.has(i.id) && !ALLOWED_WARN.has(i.id))) && (!thin0 || derive(priced(state).design).thickness <= thin0 + 1e-9); okCache.set(key, v); } return v; };
  // the watch as it stands, option by option (the nearest option when a knob no longer offers the current one)
  const current = knobs.map((k) => { const at = k.opts.findIndex((o) => o.id === k.is(d0)); return at >= 0 ? at : 0; });
  // what each option costs, and what it does to thickness and weight, measured alone on the watch as it stands
  const x0 = derive(priced(current).design);
  const cost = knobs.map((k, i) => k.opts.map((o, j) => { const s = [...current]; s[i] = j; const p = priced(s), x = j === current[i] ? x0 : derive(p.design); return { usd: p.mid - priced(current).mid, thick: x.thickness - x0.thickness, grams: x.weight - x0.weight }; }));
  const worth = (i, j) => { const q = knobs[i].opts[j].q, W = ctx.W; let v = 0; for (const [dim, s] of Object.entries(q)) v += (W[dim] ?? 0) * s; return v - (W.thin > 0 ? W.thin * cost[i][j].thick * 0.8 : 0) - (W.light > 0 ? W.light * cost[i][j].grams * 0.02 : 0); };
  const value = (state) => state.reduce((sum, j, i) => sum + worth(i, j), 0);
  return { d0, knobs, make, priced, valid, current, cost, worth, value };
}
// Notes the engine attaches that are true and harmless for a fitted watch.
const ALLOWED_WARN = new Set(['swiss-label', 'leather-water', 'crown-100']);

/** The cheapest sound state: every knob at its cheapest option, repaired toward the watch as it stands until the engine passes it. */
function floorOf(bench) {
  const { knobs, cost, valid, current } = bench;
  // the cheapest option of each knob; among options within a few dollars of it, the better one (a saving nobody would notice is no reason for the lesser part)
  const state = knobs.map((k, i) => { const least = Math.min(...cost[i].map((c) => c.usd)); return k.opts.reduce((best, o, j) => (cost[i][j].usd <= least + 15 && (best < 0 || o.rank > k.opts[best].rank) ? j : best), -1); });
  if (valid(state)) return state;
  for (let i = 0; i < knobs.length && !valid(state); i++) {
    if (state[i] === current[i]) continue;
    const was = state[i];
    // the cheapest option of this knob that makes the watch buildable, else the current one
    const order = knobs[i].opts.map((_, j) => j).sort((a, b) => cost[i][a].usd - cost[i][b].usd);
    const fix = order.find((j) => { state[i] = j; return valid(state); });
    state[i] = fix ?? current[i];
    if (fix == null && was === state[i]) continue;
  }
  return valid(state) ? state : [...current];
}

/** From `state`, the steps that buy the most of what matters per dollar, while the likely price stays within `limit` US dollars. */
function climb(bench, state, limit, guard = () => true, only = null) {
  const { knobs, cost, worth, priced, valid } = bench;
  let left = [];
  for (let round = 0; round < 80; round++) {
    const here = priced(state).mid, moves = [];
    knobs.forEach((k, i) => k.opts.forEach((o, j) => {
      const gain = worth(i, j) - worth(i, state[i]);
      if (j === state[i] || gain <= 1e-9 || (only && !only(i, j, state[i]))) return;
      const extra = cost[i][j].usd - cost[i][state[i]].usd;
      moves.push({ i, j, gain, extra, ratio: extra <= 1 ? Infinity : gain / extra });
    }));
    moves.sort((a, b) => b.ratio - a.ratio || b.gain - a.gain || a.i - b.i || a.j - b.j);
    let took = false; left = [];
    for (const m of moves) {
      const next = [...state]; next[m.i] = m.j;
      if (!valid(next)) continue;
      if (here + m.extra > limit * 1.25 + 30 || priced(next).mid > limit + EPS || !guard(priced(next))) { left.push({ ...m, state: next }); continue; }
      state = next; took = true; break;
    }
    if (!took) break;
  }
  return { state, left };
}

// a hallmark exists only on a precious case: on any other it is no choice at all
const real = (k, o, design) => k.id !== 'hallmark' || CASE_MATERIALS[design.caseMaterial].precious;
/** The figures a budget states, in US dollars: { aim, floor, shown, currency } or null when no amount was said. */
function amountOf(budget, fallback) {
  if (!budget || budget.unlimited || budget.top) return null;
  const shown = budget.about ?? budget.max ?? budget.min;
  if (shown == null) return null;
  const currency = G.USD_PER[budget.currency] ? budget.currency : fallback && G.USD_PER[fallback] ? fallback : 'USD';
  const rate = G.USD_PER[currency];
  return { aim: shown * rate, least: (budget.about ?? budget.min ?? budget.max) * rate, shown, currency, text: G.budgetText({ ...budget, currency }) };
}

const whyFor = (o, ctx) => { const dims = Object.keys(o.q).filter((k) => o.why[k] && (ctx.W[k] ?? 0) * o.q[k] > 0).sort((a, b) => ctx.W[b] * o.q[b] - ctx.W[a] * o.q[a]); const dim = dims.find((k) => ctx.stated.has(k)); return dim ? `${o.why[dim]} (${ctx.stated.get(dim)})` : o.why[dims[0]] ?? o.why.default; };

/**
 * The best combination of parts and makes for this person, for this look.
 *
 * optimise(design, { budget, prefs, currency, keep }) returns
 *   design     the fitted watch (always passes the engine wherever the watch given did)
 *   estimate   { low, high, currency } in the person's currency; `usd` holds the price model's own figures
 *   verdict    'inside' | 'tight' | 'below' | 'above' | 'top' | 'open' (no amount was stated)
 *   money      3 to 5 lines: where the money goes, and why that matters to this person
 *   saved      up to 4 lines: what was kept modest, and why that does not hurt them
 *   gave       what of the wish itself had to give way, least harm first ([] when the full look fits)
 *   fullLookFrom  the lowest budget (their currency) at which nothing has to give, when something did
 *   upgrade    { add, text, design } the single best step if they add `add`; null when nothing is left to buy
 *   saving     { drop, text, design } the single step down that costs them least; null at the floor
 *   offers     when the budget is far above the look: what the rest could buy, as choices, never assumed
 *   parts      (top) every part, its choice and the one reason
 *   short, detail   the reply: three short sentences, and the long text for "Details"
 */
export function optimise(design, { budget = null, prefs = {}, currency, keep = [], wish = null } = {}) {
  // what an earlier, smaller budget made give way comes back first, wherever the person has not changed it since: a fit is never a one-way street
  const given = normalize(design), back = {};
  if (wish && typeof wish === 'object' && wish.from && wish.to) for (const k of Object.keys(wish.to)) if (Object.hasOwn(given, k) && Object.hasOwn(wish.from, k) && given[k] === wish.to[k]) back[k] = wish.from[k];
  const base = normalize({ ...given, ...back });
  const ctx = context(base, { prefs, budget, keep });
  ctx.reference = base;
  const amount = amountOf(budget, currency);
  const cur = amount?.currency ?? (G.USD_PER[budget?.currency] ? budget.currency : G.USD_PER[currency] ? currency : 'USD');
  const money = (usd, up = true) => G.money(nice(usd / G.USD_PER[cur], up), cur);
  if (ctx.top) { const t = topOf(base, ctx, cur); return { ...t, changed: !G.sameDesign(t.design, given), wish: null }; }

  // the full look at its simplest; when even that is above the budget, the wish gives way, least harm first
  let bench = workbench(base, ctx), floor = floorOf(bench);
  const fullFloor = bench.priced(floor);
  const limit = amount ? amount.aim : budget?.level === 1 ? fullFloor.mid : null;
  const gave = [], gives = givesOf(base, ctx.W);
  if (amount && fullFloor.est.low > amount.aim + EPS) {
    const fits = (list) => { const c2 = { ...ctx, gave: new Set(list.map((g) => g.id)), gives: list }; const b = workbench(base, c2), f = floorOf(b); return { bench: b, floor: f, ok: b.valid(f), low: b.priced(f).est.low }; };
    let taken = [], best = { bench, floor, low: fullFloor.est.low };
    for (const g of gives.soft) {
      const tried = fits([...taken, g]);
      if (!tried.ok || tried.low >= best.low) continue; // a give that saves nothing, or that the engine refuses, is not taken
      taken.push(g); best = tried;
      if (best.low <= amount.aim + EPS) break;
    }
    // nothing given for nothing: whatever can come back while the budget is still inside the estimate comes back, most harmful first
    if (best.low <= amount.aim + EPS) for (const g of [...taken].reverse()) {
      const without = taken.filter((t) => t !== g);
      const tried = without.length ? fits(without) : { ok: false };
      if (tried.ok && tried.low <= amount.aim + EPS) { taken = without; best = tried; }
    }
    if (taken.length) { bench = best.bench; floor = best.floor; gave.push(...taken); ctx.gave = new Set(taken.map((g) => g.id)); }
  }

  // from the floor, buy what matters most to this person until the likely price meets the budget
  const open = limit == null;
  const ceiling = open ? (budget?.level === 3 || budget?.unlimited ? Infinity : budget?.level === 2 ? null : mid(G.estimate(base))) : limit;
  let result;
  if (ceiling === null) { // "middle": halfway, in money, between the simplest and the richest version of the look
    const rich = climb(bench, [...floor], Infinity).state;
    result = climb(bench, [...floor], Math.sqrt(bench.priced(floor).mid * bench.priced(rich).mid));
  } else if (amount && bench.priced(floor).mid > ceiling) {
    // tight: nothing is left over, but what this person named may still take a tenth more, as long as the estimate still holds their budget
    const named = (i, j, was) => [...ctx.stated.keys()].some((dim) => (bench.knobs[i].opts[j].q[dim] ?? 0) > (bench.knobs[i].opts[was].q[dim] ?? 0));
    result = climb(bench, [...floor], bench.priced(floor).mid * 1.1, (p) => p.est.low <= amount.aim + EPS, named);
  } else result = climb(bench, [...floor], Math.max(ceiling, bench.priced(floor).mid));
  const state = result.state, made = bench.priced(state), est = made.est;
  const verdict = !amount ? 'open' : est.low > amount.aim + EPS ? 'below' : made.mid > amount.aim + EPS ? 'tight' : est.high < amount.least - EPS ? 'above' : 'inside';

  // where the money goes: what was raised above the floor, by how much it is worth to this person
  const raised = bench.knobs.map((k, i) => ({ k, i, o: k.opts[state[i]], gain: bench.worth(i, state[i]) - bench.worth(i, floor[i]) })).filter((r) => state[r.i] !== floor[r.i] && r.gain > 0 && real(r.k, r.o, made.design)).sort((a, b) => b.gain - a.gain);
  const moneyLines = raised.slice(0, 5).map((r) => `${cap(r.o.name)}: ${whyFor(r.o, ctx)}.`);
  // where we saved: what stays below its best, where the difference matters least to this person
  const held = bench.knobs.map((k, i) => { const j = k.opts.reduce((b, o, n) => (o.rank > k.opts[state[i]].rank && (b === state[i] || o.rank < k.opts[b].rank) ? n : b), state[i]); return { k, i, o: k.opts[state[i]], best: k.opts[j], lost: bench.worth(i, j) - bench.worth(i, state[i]), usd: bench.cost[i][j].usd - bench.cost[i][state[i]].usd }; })
    .filter((h) => h.best !== h.o && h.usd > 15 && h.o.ok && real(h.k, h.o, made.design)).sort((a, b) => b.usd / (b.lost + 0.2) - a.usd / (a.lost + 0.2));
  const savedLines = held.slice(0, 4).map((h) => `${cap(h.o.name)}, not ${h.best.name}: ${h.o.ok} (about ${money(h.usd, false)} saved).`);
  const gaveLines = gave.map((g) => g.text ?? (g.id === 'metal' ? `${cap(bench.knobs.find((k) => k.id === 'case').opts[state[bench.knobs.findIndex((k) => k.id === 'case')]].name)} instead of solid ${CASE_MATERIALS[base.caseMaterial].name}: the same colour to the eye, without the metal’s weight and value.`
    : `${cap(CALIBERS[made.design.caliber].name)}, a quartz movement, instead of the mechanical ${CALIBERS[base.caliber].name}: more accurate and far cheaper, with no mechanism to watch${base.caseback === 'display' ? ', so the back is solid' : ''}.`));

  // the single best step up, and the single step down that costs least
  const next = result.left.sort((a, b) => b.ratio - a.ratio || b.gain - a.gain)[0];
  const upgrade = next && amount && verdict !== 'below' ? (() => { const p = bench.priced(next.state), add = Math.max(p.mid - amount.aim, 1), o = bench.knobs[next.i].opts[next.j]; const shown = nice(add / G.USD_PER[cur]); return { add: shown, currency: cur, design: p.design, name: o.name, text: `For about ${G.money(shown, cur)} more: ${o.name}. ${cap(whyFor(o, ctx))}.` }; })() : null;
  const down = raised.map((r) => { const s = [...state]; s[r.i] = floor[r.i]; return { ...r, s, save: made.mid - bench.priced(s).mid }; }).filter((r) => r.save > 15 && bench.valid(r.s)).sort((a, b) => a.gain / a.save - b.gain / b.save)[0];
  const saving = down ? (() => { const shown = nice(down.save / G.USD_PER[cur], false), f = down.k.opts[floor[down.i]]; return { drop: shown, currency: cur, design: bench.priced(down.s).design, name: down.o.name, text: `To spend about ${G.money(shown, cur)} less: ${f.name} instead of ${down.o.name}. ${cap(f.ok || 'It is the plainer make of the same part')}.` }; })() : null;

  // far above: what the rest could buy, as choices
  const offers = verdict === 'above' || (open && budget?.unlimited) ? offersOf(made.design, ctx, cur) : [];
  const fullLookFrom = gave.length || verdict === 'below' ? nice(fullFloor.est.low / G.USD_PER[cur]) : null;
  const comfortable = verdict === 'tight' || verdict === 'below' ? nice(bench.priced(floor).mid / G.USD_PER[cur]) : null;
  const out = { design: made.design, estimate: G.priced(est, cur), usd: { low: est.low, high: est.high, likely: Math.round(made.mid) }, verdict, budget: amount ? { amount: amount.shown, currency: cur, text: amount.text } : null,
    gaveShort: gave.map((g) => g.short), made: madeAs(made.design), money: moneyLines, saved: savedLines, spent: raised.map((r) => r.o.name), kept: held.map((h) => h.o.name), gave: gaveLines, further: verdict === 'below' ? gives.look.map((g) => g.text) : [], fullLookFrom, comfortable, upgrade, saving, offers, score: Math.round(bench.value(state) * 100) / 100, changed: !G.sameDesign(made.design, given), wish: wishOf(base, made.design, gave), unmet: unmetOf(made.design, ctx),
    switched: !gave.some((g) => g.id === 'quartz') && isElectric(CALIBERS[made.design.caliber]) && !isElectric(CALIBERS[base.caliber]) ? `For ${ctx.W.accuracy >= 2 ? 'accuracy' : 'an easy life'} I chose a ${CALIBERS[made.design.caliber].type === 'solar' ? 'light-powered' : 'quartz'} movement, the ${CALIBERS[made.design.caliber].name}: within a few seconds a month, where a mechanical one drifts that much in a day. Say “keep it mechanical” and I go back.` : null };
  return { ...out, ...wording(out, base, ctx, cur) };
}

const glassOf = (d) => ({ sapphire: 'sapphire glass', mineral: 'mineral glass', acrylic: 'acrylic glass' }[d.crystal]);
/** What the gives changed, so that a later, larger budget can bring it back: { from, to } or null. */
function wishOf(base, made, gave) {
  const switched = isElectric(CALIBERS[made.caliber]) !== isElectric(CALIBERS[base.caliber]);
  if (!gave.length && !switched) return null;
  const keys = (gave.length ? ['caseMaterial', 'coating', 'caliber', 'gem', 'handColor', 'dialFinish', 'strap', 'markerMake', 'assembly', 'caseOrigin', 'dialOrigin', 'handsOrigin', 'strapOrigin', 'caseback', 'hallmark', 'customWork'] : ['caliber', 'caseback', 'accuracy', 'movementDecor']).filter((k) => base[k] !== made[k]);
  return keys.length ? { from: Object.fromEntries(keys.map((k) => [k, base[k]])), to: Object.fromEntries(keys.map((k) => [k, made[k]])) } : null;
}
/** What the person named and this version cannot give them, said plainly. */
function unmetOf(d, ctx) {
  const c = CALIBERS[d.caliber], has = (k) => ctx.stated.has(k) && ctx.W[k] >= STATED, out = [];
  if (has('see') && (d.caseback !== 'display' || isElectric(c))) out.push(isElectric(c) ? 'You asked to see the movement: at this budget the movement is quartz, which has nothing to show.' : 'You asked to see the movement: a glass back does not fit this version.');
  if (has('swiss') && c.origin !== 'Switzerland') out.push(`You asked for Swiss: the ${c.name} is made in ${c.origin}, ${functionsOf(c) ? 'and no Swiss movement with these functions keeps this layout' : 'and a Swiss movement does not fit this budget'}, so the watch cannot be marked “Swiss made”.`);
  if (has('mech') && isElectric(c)) out.push('You asked for a mechanical movement: this budget only reaches quartz.');
  if (has('precious') && !CASE_MATERIALS[d.caseMaterial].precious) out.push('You asked for precious metal: this budget does not reach a solid case, so it is the same colour over steel.');
  if (has('tough') && d.crystal === 'mineral') out.push('You asked for toughness: this budget does not reach a sapphire crystal.');
  return out;
}
/** The make of a watch in one line. */
const madeAs = (d) => `${cap(G.caseName(d))} case, ${CALIBERS[d.caliber].name} (${isElectric(CALIBERS[d.caliber]) ? (CALIBERS[d.caliber].type === 'solar' ? 'light-powered' : 'quartz') : CALIBERS[d.caliber].type === 'manual' ? 'hand-wound' : 'automatic'}, ${CALIBERS[d.caliber].origin}), ${glassOf(d)}, ${low(OPTIONS.quality[d.quality])} finishing, ${d.caseback === 'display' ? 'glass back' : 'solid back'}.`;

/** What a budget far above the look could still buy: each a choice with its price step, none assumed. */
function offersOf(d, ctx, cur) {
  const before = G.estimate(d), hue = G.hueOf(d), out = [];
  const step = (patch) => { const next = normalize({ ...d, ...patch }); return validate(next).some((i) => i.level === 'error') ? null : G.deltaText(G.deltaOf(before, G.estimate(next), cur)); };
  const metal = { steel: ['platinum', 'a platinum case: the same white colour, solid and hallmarked'], white: null, yellow: ['gold-yellow', 'a solid 18K yellow gold case instead of the gold-tone coating'], rose: ['gold-rose', 'a solid 18K rose gold case instead of the coating'] }[hue];
  if (metal && !CASE_MATERIALS[d.caseMaterial].precious) { const t = step({ caseMaterial: metal[0], coating: 'none' }); if (t) out.push(`${cap(metal[1])} (${t}).`); }
  if (d.gem === 'none') { const t = step({ gem: 'diamond', gemSetting: 'indices', gemGrade: 'top' }); if (t) out.push(`Natural diamonds at the hours (${t}).`); }
  if (d.dialFinish === 'lacquer' || d.dialFinish === 'sunburst' || d.dialFinish === 'matte') { const t = step({ dialFinish: 'enamel', dateWindow: false }); if (t) out.push(`A grand feu enamel dial in the same colour${d.dateWindow ? ', without the date window' : ''} (${t}).`); }
  if (d.engravingMotif === 'none' && !['dive', 'gmt', 'tachymeter', 'gemset'].includes(d.bezel) && CASE_MATERIALS[d.caseMaterial].metal && d.coating === 'none') { const t = step({ engravingMotif: 'scroll', engravingOn: 'case' }); if (t) out.push(`Hand engraving on the case (${t}).`); }
  if (CALIBERS[d.caliber].origin !== 'Switzerland' && !isElectric(CALIBERS[d.caliber])) out.push('A Swiss movement with a chronometer certificate: say “Swiss movement”.');
  return out.slice(0, 4);
}

/** "The best of everything": every part at the top grade the look and the engine allow. */
function topOf(base, ctx, cur) {
  const bench = workbench(base, ctx), { knobs } = bench;
  const state = [...bench.current], held = {};
  knobs.forEach((k, i) => {
    const order = k.opts.map((_, j) => j).sort((a, b) => k.opts[b].rank - k.opts[a].rank);
    const best = order.find((j) => { const s = [...state]; s[i] = j; return bench.valid(s); });
    if (best != null) state[i] = best;
    if (best !== order[0]) held[k.id] = refusal(bench, state, i, order[0]);
    else if (k.held) held[k.id] = k.held;
  });
  // a second pass: an option refused before a later knob moved (a certificate before the movement was Swiss) may now pass
  knobs.forEach((k, i) => { const order = k.opts.map((_, j) => j).sort((a, b) => k.opts[b].rank - k.opts[a].rank); const best = order.find((j) => { const s = [...state]; s[i] = j; return bench.valid(s); }); if (best != null && k.opts[best].rank > k.opts[state[i]].rank) { state[i] = best; if (best === order[0]) { delete held[k.id]; if (k.held) held[k.id] = k.held; } } });
  const made = bench.priced(state), est = made.est, x = derive(made.design), x0 = derive(base);
  const topCtx = { ...ctx, stated: new Map() };
  const parts = knobs.filter((k) => real(k, null, made.design)).map((k) => [k, knobs.indexOf(k)]).map(([k, i]) => ({ part: k.part, choice: k.opts[state[i]].name, reason: k.opts[state[i]].why.default && k.opts[state[i]].why.default !== 'as supplied' ? whyFor(k.opts[state[i]], topCtx) : k.opts[state[i]].ok, top: !held[k.id] || k.opts.length === 1 || state[i] === k.opts.map((_, j) => j).sort((a, b) => k.opts[b].rank - k.opts[a].rank)[0], ...(held[k.id] && { held: held[k.id] }) }));
  // what is the look itself and has no grade to raise is said too, so nothing is left unexplained
  const fixedParts = [
    base.crystal === 'acrylic' && { part: 'Crystal', choice: 'acrylic', reason: 'the warm domed plastic crystal is part of the look you chose', top: false, held: 'sapphire would change the look; say “sapphire” and I change it' },
    base.lume === 'cream' && { part: 'Glow', choice: 'vintage cream lume', reason: 'the cream tone is the look', top: false, held: 'the extra-strong grade is not made in the cream tone' },
    ['bracelet', 'milanese'].includes(base.strap) ? null : { part: 'Buckle', choice: `${made.design.buckleMetal === 'match' ? `in ${x.buckle.name}, matched to the case` : x.buckle.name}`, reason: 'the buckle is made in the case’s own metal', top: true },
  ].filter(Boolean);
  // where a sensible person might step down without losing anything they can see
  const steps = [];
  const tryDown = (id, optId, text) => { const i = knobs.findIndex((k) => k.id === id); if (i < 0) return; const j = knobs[i].opts.findIndex((o) => o.id === optId); if (j < 0 || j === state[i]) return; const s = [...state]; s[i] = j; if (!bench.valid(s)) return; const save = made.mid - bench.priced(s).mid; if (save > 20) steps.push({ save, design: bench.priced(s).design, text: text(G.money(nice(save / G.USD_PER[cur], false), cur), derive(bench.priced(s).design)) }); };
  tryDown('case', 'gold-white/none', (m, y) => `18K white gold instead of platinum: the same colour, about ${x.weight - y.weight} g lighter, about ${m} less`);
  tryDown('stoneKind', 'lab-diamond', (m) => `laboratory diamonds instead of natural: identical to the eye and under a loupe, about ${m} less`);
  tryDown('accuracy', 'regulated', (m) => `regulated by your watchmaker instead of the chronometer certificate: the same movement and nearly the same rate, about ${m} less`);
  tryDown('stoneGrade', 'fine', (m) => `fine-grade stones instead of top grade: the difference shows only under magnification, about ${m} less`);
  tryDown('case', 'gold-14k/none', (m) => `14K gold instead of 18K: solid gold all the same, a little paler, about ${m} less`);
  tryDown('finish', 'fine', (m) => `fine instead of haute finishing: hand work wherever it shows, without the unseen surfaces, about ${m} less`);
  steps.forEach((st, i) => { st.seen = /finishing|14K/.test(st.text) ? 1 : 0; st.i = i; });
  steps.sort((a, b) => a.seen - b.seen || b.save - a.save);
  const stepDowns = steps.slice(0, 2);
  const heavy = x.weight - x0.weight >= 15 || x.thickness !== x0.thickness;
  const weightLine = heavy ? `It weighs about ${x.weight} g on the wrist${x.weight !== x0.weight ? ` (it was ${x0.weight} g)` : ''}${x.thickness !== x0.thickness ? ` and is ${x.thickness} mm thick (it was ${x0.thickness} mm)` : ''}: ${CASE_MATERIALS[made.design.caseMaterial].precious ? `${low(CASE_MATERIALS[made.design.caseMaterial].name)} is dense` : 'the better parts are a little larger'}.` : null;
  const range = G.rangeText(est, cur);
  const all = [...parts, ...fixedParts];
  const out = {
    design: made.design, estimate: G.priced(est, cur), usd: { low: est.low, high: est.high, likely: Math.round(made.mid) }, verdict: 'top', budget: null, parts: all, stepDowns, money: all.filter((p) => p.top).slice(0, 5).map((p) => `${p.part}: ${p.choice}. ${cap(p.reason)}.`), saved: [], gave: [], further: [], fullLookFrom: null, comfortable: null,
    upgrade: null, saving: stepDowns[0] ? { drop: nice(stepDowns[0].save / G.USD_PER[cur], false), currency: cur, design: stepDowns[0].design, text: `${cap(stepDowns[0].text)}.` } : null, offers: [], score: Math.round(bench.value(state) * 100) / 100, maxed: all.every((p) => p.top || p.held), changed: !G.sameDesign(made.design, base),
  };
  const short = [`Top grade of every part, the same look: roughly ${range}.`, weightLine ?? `${all.length} parts chosen at their best: the list is under Details.`, stepDowns.length ? `A sensible step down that nobody would see: ${stepDowns[0].text.split(':')[0]}.` : 'Nothing here can be stepped down without it showing.'];
  const detail = [`Every part at the top grade this look allows, with the look itself unchanged. Rough estimate: ${range} for one piece; watchmakers’ offers replace it.`,
    `Part by part:\n${all.map((p) => `- ${p.part}: ${p.choice}. ${cap(p.reason)}.${p.held ? ` Not higher because ${p.held}.` : ''}`).join('\n')}`,
    weightLine,
    stepDowns.length ? `Where a sensible person might step down without losing anything they can see:\n${stepDowns.map((s) => `- ${cap(s.text)}.`).join('\n')}` : null].filter(Boolean).join('\n\n');
  return { ...out, short, detail, note: null, line: `Top grade of every part: roughly ${range}.` };
}
/** Why the best option of a knob was not taken: the engine's own words. */
function refusal(bench, state, i, j) {
  const s = [...state]; s[i] = j;
  const issue = validate(bench.priced(s).design).find((x) => (x.level === 'error' || x.level === 'warn') && !validate(bench.priced(state).design).some((y) => y.id === x.id));
  return issue ? low(issue.message.replace(/[.]$/, '')) : 'the engine does not pass it on this watch';
}

/** The reply in words: three short sentences, the long text, and the one line that must be said when the estimate does not hold the budget. */
function wording(r, base, ctx, cur) {
  const range = `${G.money(r.estimate.low, cur)} to ${G.money(r.estimate.high, cur)}`, b = r.budget;
  const said = [...new Set(ctx.stated.values())].slice(0, 3);
  const spent = r.spent.slice(0, 2).join(' and '), kept = r.kept.find((k) => !r.spent.slice(0, 2).includes(k)) ?? '';
  const gaveWords = r.gaveShort.length <= 2 ? r.gaveShort.join(' and ') : `${r.gaveShort.length} things (listed under Details)`;
  let short, note = null;
  if (r.verdict === 'inside') short = [`Fitted to ${b.text}: roughly ${range}.`, r.switched ?? r.unmet[0] ?? (spent ? `The money goes to: ${spent}${kept ? `. I saved with: ${kept}` : ''}.` : 'It is made as simply as this look allows.'), r.upgrade ? `${r.upgrade.text.split('.')[0]}.` : 'The reasons are under Details.'];
  else if (r.verdict === 'tight') { note = `${G.money(b.amount, cur)} is at the bottom of what this look costs (roughly ${range}): possible, but most offers will come in above it.`; short = [note, r.switched ?? (r.gave.length ? `To get there I changed ${gaveWords}.` : 'Everything is made as simply as the look allows.'), `${r.fullLookFrom ? `Your full look starts at about ${G.money(r.fullLookFrom, cur)}; this` : 'This'} version is comfortable from about ${G.money(r.comfortable, cur)}.`]; }
  else if (r.verdict === 'below') { note = `This look cannot be made for ${G.money(b.amount, cur)}: at its simplest it is roughly ${range}.`; short = [note, r.gave.length ? `To get this close I changed ${gaveWords}.` : 'It is already made as simply as the look allows.', `Your full look starts at about ${G.money(r.fullLookFrom, cur)}.`]; }
  else if (r.verdict === 'above') { note = `The best version of this look is roughly ${range}, well under your ${G.money(b.amount, cur)}: the rest would buy nothing you can see.`; short = [note, r.offers.length ? `What it could buy instead: ${r.offers.slice(0, 2).map((o) => low(o.split(' (')[0])).join(', or ')}.` : 'Every part is already at its best.', 'Say which you want, or keep the difference.']; }
  else short = [`Fitted to what you told me${said.length ? ` (${said.join(', ')})` : ''}: roughly ${range}.`, spent ? `The money goes to: ${spent}${kept ? `. I saved with: ${kept}` : ''}.` : 'It is made as simply as this look allows.', 'Tell me a budget and I fit it exactly.'];
  const detail = [
    r.verdict === 'open' ? `Rough estimate: ${range} for one piece. Watchmakers’ offers replace it.` : `Your budget: ${b.text}. Rough estimate for this version: ${range} for one piece. ${r.verdict === 'inside' ? 'Your budget sits inside it.' : note} Watchmakers’ offers replace the estimate.`,
    `This version: ${r.made}`,
    said.length ? `What I optimised for: ${said.join(', ')}.` : 'You named no preferences, so I kept it balanced: sound all round, nothing precious assumed.',
    r.switched,
    r.unmet.length ? r.unmet.join(' ') : null,
    r.gave.length ? `What had to give, least harm first:\n${r.gave.map((g) => `- ${g}`).join('\n')}` : null,
    r.fullLookFrom ? `Your full look, with nothing given up, starts at about ${G.money(r.fullLookFrom, cur)}.` : null,
    r.further.length ? `What would lower it further changes the watch you see, so I have not done it: ${r.further.join('; ')}.` : null,
    r.money.length ? `Where your money goes:\n${r.money.map((m, i) => `${i + 1}. ${m}`).join('\n')}` : null,
    r.saved.length ? `Where we saved:\n${r.saved.map((m) => `- ${m}`).join('\n')}` : null,
    r.upgrade ? `If you add money: ${r.upgrade.text}` : null,
    r.saving ? `If you want to spend less: ${r.saving.text}` : null,
    r.offers.length ? `What the rest of your budget could buy, as choices (none is assumed):\n${r.offers.map((o) => `- ${o}`).join('\n')}` : null,
    'The look is unchanged: shape, size, colours, dial, hands and strap are as you chose them.',
  ].filter(Boolean).join('\n\n');
  return { short, detail, note, line: short[0] };
}

/** The fitted design alone, for a caller that only needs the watch. */
export const fit = (design, options) => optimise(design, options);

/**
 * One plain sentence when an estimate does not hold the stated budget, else null. For any reply that shows
 * an estimate beside a budget: "$300" next to "starts at $750" is never left unexplained.
 */
export function honestNote(design, budget, currency) {
  const amount = amountOf(budget, currency);
  if (!amount) return null;
  const est = G.estimate(design), cur = amount.currency, range = G.rangeText(est, cur), m = Math.sqrt(est.low * est.high);
  if (est.low > amount.aim) return `Your budget is ${amount.text}; this watch is roughly ${range}, above it. Say “fit it to my budget” and I bring it as close as the look allows.`;
  if (est.high < amount.least) return `Your budget is ${amount.text}; this watch is roughly ${range}, well under it. Say “use my budget” and I raise what matters most to you.`;
  if (m > amount.aim) return `Your budget (${amount.text}) is at the low end of the estimate (${range}): possible, but most offers will come in above it.`;
  return null;
}
/** True when the estimate range of a design holds the stated amount. */
export function holds(design, budget, currency) {
  const amount = amountOf(budget, currency);
  if (!amount) return true;
  const est = G.estimate(design);
  return est.low <= amount.aim && est.high >= amount.least;
}

// ---------- 4. three levels of the same look ----------
const LEVEL_NAMES = ['Essential', 'Signature', 'Heirloom'];
/**
 * The same look fitted to three budgets chosen around the person's own (or, with none, spread from the simplest
 * to the richest version): [{ level, label, budget, design, estimate, line, why, result }], lowest first.
 * Never three different watches: every one passes sameLook with the watch given.
 */
export function threeLevels(design, { budget = null, prefs = {}, currency, keep = [] } = {}) {
  const base = normalize(design), ctx = context(base, { prefs, keep }); ctx.reference = base;
  const cur = G.USD_PER[budget?.currency] ? budget.currency : G.USD_PER[currency] ? currency : 'USD', rate = G.USD_PER[cur];
  const bench = workbench(base, ctx), floor = floorOf(bench);
  const lowest = bench.priced(floor).mid, highest = bench.priced(climb(bench, [...floor], Infinity).state).mid;
  const amount = amountOf(budget, currency);
  const centre = Math.min(Math.max(amount ? amount.aim : Math.sqrt(lowest * highest), lowest), highest);
  let sums = centre <= lowest * 1.15 ? [centre, centre * 1.6, centre * 2.6] : centre >= highest / 1.15 ? [centre / 2.6, centre / 1.6, centre] : [Math.max(lowest, centre * 0.6), centre, Math.min(highest, centre * 1.7)];
  sums = sums.map((s) => Math.min(Math.max(s, lowest), highest));
  const mine = amount ? sums.reduce((b, s, i) => (Math.abs(s - centre) < Math.abs(sums[b] - centre) ? i : b), 0) : -1;
  const rounded = sums.map((s, i) => (i === mine && amount && Math.abs(amount.aim - s) < 1 ? amount.shown : nice(s / rate, i > 0 || s <= lowest)));
  const made = rounded.map((shown, i) => optimise(base, { budget: { max: Math.max(shown, i === 0 ? nice(lowest / rate) : 0), currency: cur }, prefs, currency: cur, keep }));
  // a gold-coloured look with no budget named: the upper level is the same look in solid gold, offered and never assumed
  const hue = G.hueOf(base);
  if (!amount && ['yellow', 'rose'].includes(hue) && !CASE_MATERIALS[base.caseMaterial].precious && made.length === 3 && !keep.includes('caseMaterial')) {
    for (const times of [2, 3, 5, 8]) {
      const r = optimise(base, { budget: { max: nice((highest * times) / rate), currency: cur }, prefs: { ...prefs, precious: 6 }, currency: cur, keep });
      if (CASE_MATERIALS[r.design.caseMaterial].precious) { made[2] = r; rounded[2] = nice((highest * times) / rate); break; }
    }
  }
  const out = [];
  made.forEach((r, i) => {
    const below = out.at(-1);
    if (below && G.sameDesign(below.design, r.design)) return;
    const diffs = below ? G.differences(below.design, r.design) : [];
    const names = below ? [...(CASE_MATERIALS[r.design.caseMaterial].precious && !CASE_MATERIALS[below.design.caseMaterial].precious ? [`a solid ${low(CASE_MATERIALS[r.design.caseMaterial].name)} case`] : []), ...changedNames(below.result, r, bench, ctx).filter((n) => !(CASE_MATERIALS[r.design.caseMaterial].precious && !CASE_MATERIALS[below.design.caseMaterial].precious && /gold|platinum/i.test(n)))] : [];
    const line = below ? (names.length ? `Adds ${names.slice(0, 3).join(', ')}.` : 'A finer make of the same parts.') : `The look made soundly and simply: ${low(G.caseName(r.design))}, ${CALIBERS[r.design.caliber].name}, ${glassOf(r.design)}.`;
    out.push({ level: i + 1, label: LEVEL_NAMES[i], budget: { amount: rounded[i], currency: cur, text: `about ${G.money(rounded[i], cur)}` }, yours: i === mine, design: r.design, estimate: r.estimate, line, why: [line, ...(diffs.length ? diffs : r.money).slice(0, 4)], result: r });
  });
  return out;
}
function changedNames(a, b) {
  const x = normalize(a.design), y = normalize(b.design), names = [];
  if (x.caliber !== y.caliber) names.push(`the ${CALIBERS[y.caliber].name} (${CALIBERS[y.caliber].origin})`);
  if (x.caseMaterial !== y.caseMaterial || x.coating !== y.coating) names.push(low(G.caseName(y)));
  if (x.crystal !== y.crystal) names.push(glassOf(y));
  if (x.quality !== y.quality) names.push(`${low(OPTIONS.quality[y.quality])} hand finishing`);
  if (x.accuracy !== y.accuracy) names.push(low(OPTIONS.accuracy[y.accuracy]));
  if (x.movementDecor !== y.movementDecor && y.movementDecor !== 'plain') names.push('a decorated movement');
  if (x.caseback !== y.caseback && y.caseback === 'display') names.push('a sapphire back');
  if (x.gem !== y.gem) names.push(low(GEMS[y.gem].name));
  if (x.gemGrade !== y.gemGrade) names.push('finer stones');
  if (x.strapMake !== y.strapMake && y.strapMake === 'hand') names.push('a hand-stitched strap');
  if (x.arCoating !== y.arCoating && y.arCoating !== 'none') names.push('anti-reflective glass');
  if (x.braceletLinks !== y.braceletLinks && y.braceletLinks === 'solid') names.push('solid bracelet links');
  return names;
}
