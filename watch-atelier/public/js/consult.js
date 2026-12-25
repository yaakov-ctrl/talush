// The consultant: after the watch is drawn, ONE next question, the open decision that matters most for
// this watch and this person, with a few answers that each say what they cost or change.
// Pure functions, no DOM. The engine checks every answer before it is offered; budget.js decides whatever
// the person hands over ("you choose for me") or never gets round to.
//
// How it works, in short: DECISIONS is a list of the things a buyer really decides (metal, movement, size ...).
// Each one says whether it is still open for this watch (not said, not answered, not settled by the budget),
// how much it matters here (a gold look makes the metal the first question; stones make their origin the first),
// and what the answers are. `next` returns the open decision that matters most; `answer` reads a tap or a typed
// reply to the pending one. A question is asked once, kept in `state.consult`, and never repeated.
import * as G from './guide.js';
import * as B from './budget.js';
import { normalize, derive, validate, autofix } from './engine.js';
import { CALIBERS, CASE_MATERIALS, isElectric } from './catalog.js';

const HEBREW = /[\u0590-\u05ff]/;
export const CHOOSE = 'You choose for me', SKIP = 'Skip', CHOOSE_HE = 'תבחר בשבילי', SKIP_HE = 'דלג';
export const STOP = /\b(stop asking|no more questions|don(’|')?t ask|enough questions|just (design|draw|make|build|finish) it|you decide (the rest|everything)|decide the rest)\b|תפסיק לשאול|בלי שאלות|תחליט אתה/;
export const RESUME = /\b(what else (should|do|can|must) (i|we) (decide|choose)|what(’|')?s left to decide|ask me( again| more)?$|keep asking|next question)\b|מה עוד צריך להחליט|תמשיך לשאול/;
export const EVERYTHING = /\b(ask me everything|ask (me )?(about )?every(thing| detail| part)|every question)\b|תשאל אותי הכל|שאל אותי הכל/;
const CHOOSE_RE = /\b(you (choose|decide|pick)|choose for me|your (choice|call|pick)|whatever you (think|recommend)|what do you recommend|surprise me|i don(’|')?t (know|mind)|not sure|up to you)\b|תבחר (אתה|בשבילי)|מה שאתה ממליץ|לא יודע/;
const SKIP_RE = /^\s*(skip|skip( it| this)?|later|pass|not now|next)\s*[.!]?\s*$|^\s*(דלג|אחר כך)\s*$/;

const errorsOf = (d) => new Set(validate(d).filter((i) => i.level === 'error').map((i) => i.id));
/** The design with a change made, checked by the engine: null when physics says no. */
export function withChange(design, patch) {
  const base = normalize(design), was = errorsOf(base);
  let d = normalize({ ...base, ...patch });
  const fresh = (x) => [...errorsOf(x)].some((id) => !was.has(id));
  if (fresh(d)) { d = autofix(d).design; if (fresh(d)) return null; for (const k of Object.keys(patch)) if (d[k] !== normalize({ ...base, ...patch })[k]) return null; }
  return d;
}
const mid = (d) => { const e = G.estimate(d); return Math.sqrt(e.low * e.high); };
const round2 = (n) => { const a = Math.abs(n); if (a < 10) return Math.round(n); const unit = 10 ** (Math.floor(Math.log10(a)) - 1); return Math.round(n / unit) * unit; };
/** What an answer costs against the watch as it is, in a few words: "about +$1,200", "about −$300", "same price". */
export function step(from, to, cur = 'USD', he = false) {
  const diff = (mid(to) - mid(from)) / (G.USD_PER[cur] ?? 1);
  if (Math.abs(mid(to) - mid(from)) < mid(from) * 0.03) return he ? 'אותו מחיר' : 'same price';
  return `${he ? 'כ־' : 'about '}${diff > 0 ? '+' : '−'}${G.money(Math.abs(round2(diff)), cur)}`;
}
const grams = (d) => derive(d).weight, thick = (d) => derive(d).thickness;
const comps = (id) => CALIBERS[id].complications;
const kindOf = (c) => (c.type === 'solar' ? 'solar' : c.type === 'quartz' ? 'quartz' : c.type === 'manual' ? 'manual' : 'auto');
/** The movement of one kind that keeps this watch's functions, nearest in price to the one it has: its id, or null. */
function calibreOf(design, kind, wantComps = null) {
  const d = normalize(design), want = (wantComps ?? comps(d.caliber).filter((k) => k !== 'smallseconds' && k !== 'openheart')).slice().sort().join('+');
  const strict = (id) => comps(id).filter((k) => k !== 'smallseconds' && k !== 'openheart').slice().sort().join('+') === want;
  const pool = Object.keys(CALIBERS).filter((id) => (kind ? kindOf(CALIBERS[id]) === kind : true) && strict(id)).map((id) => ({ id, d: withChange(d, { caliber: id, ...(want.includes('date') ? {} : { dateWindow: false }), ...(want.includes('date') && !comps(d.caliber).includes('date') ? { dateWindow: true } : {}) }) })).filter((x) => x.d);
  if (!pool.length) return null;
  // the same maker's country first, then the nearest price
  const here = CALIBERS[d.caliber].origin, m = mid(d);
  pool.sort((a, b) => (CALIBERS[b.id].origin === here) - (CALIBERS[a.id].origin === here) || Math.abs(mid(a.d) - m) - Math.abs(mid(b.d) - m));
  return pool[0];
}
const goldLook = (d) => ['yellow', 'rose'].includes(G.hueOf(d));
const tone = (d) => (G.hueOf(d) === 'rose' ? 'rose' : 'yellow');

// ---- what the person has already said: a decision named in words is never asked about ----
const HEARD = {
  metal: /\b(solid|18\s?k|14\s?k|plated|coated|pvd|gold[- ]tone|steel|titanium|platinum|bronze|ceramic|carbon)\b|זהב מלא|מצופה|פלדה|טיטניום|פלטינה/,
  movement: /\b(automatic|self[- ]winding|quartz|battery|mechanical|hand[- ]?w(ound|inding)|manual|solar|light[- ]powered|skeleton|openwork(ed)?|tourbillon)\b|אוטומטי|קוורץ|סוללה|מכני|סולארי/,
  back: /\b(display back|glass back|see[- ]through|exhibition|solid back|see the movement|closed back)\b|גב שקוף|גב סגור|לראות את המנגנון/,
  functions: /\b(date|day|chrono(graph)?|stopwatch|gmt|time zones?|moon ?phase|moon|power reserve|time[- ]only|no date|sub-?dials?|small seconds)\b|תאריך|כרונוגרף|סטופר|אזור זמן|ירח/,
  water: /\b(\d{2,4}\s?m\b|\d+\s?atm|swim(ming)?|waterproof|water[- ]resist\w*|shower|rain|snorkel\w*)\b|שחייה|צלילה|עמיד במים/,
  glass: /\b(sapphire|mineral|acrylic|hesalite|plexi(glass)?)\b|ספיר/,
  size: /\b(\d{2}(\.\d)?\s?mm|\d{2}(\.\d)?\s?cm)\b|מ"מ|ס"מ/,
  strap: /\b(strap|bracelet|leather|rubber|nato|milanese|mesh|alligator|calf|suede|canvas|silicone|cordovan)\b|רצועה|צמיד|עור/,
  stones: /\b(natural|lab[- ]?grown|lab[- ]made|synthetic|mined|no stones|without stones)\b|טבעי|מעבדה/,
  lume: /\b(lume|glow\w*|luminous|in the dark)\b|זוהר/,
  finishing: /\b(hand[- ]finish\w*|finishing|haute)\b|גימור/,
  who: /\b(for (me|myself|my (wife|husband|son|daughter|father|mother|dad|mum|mom|girlfriend|boyfriend|partner|brother|sister|friend))|gift|present|birthday|wedding|anniversary|graduation|retirement|every ?day|daily|office|occasion)\b|מתנה|בשבילי|לאשתי|לבעלי|יום הולדת|חתונה|יום יום/,
};
/** The decisions these words already settle. */
export const heard = (text) => { const t = String(text ?? '').toLowerCase(); return Object.keys(HEARD).filter((k) => HEARD[k].test(t)); };
/** The decision a changed design field belongs to. */
const FIELD = { caseMaterial: 'metal', coating: 'metal', caliber: 'movement', caseback: 'back', dateWindow: 'functions', waterResistance: 'water', crystal: 'glass', caseDiameter: 'size', strap: 'strap', clasp: 'strap', gem: 'stones', lume: 'lume', quality: 'finishing' };
export const decisionOfField = (field) => FIELD[field] ?? null;

// ---- the decisions ----
// Each: weight(d, p) = how much it matters for this watch (higher is asked sooner; under 50 it is left to the
// optimiser unless the person asks for every question); open(d, p) = still worth asking; ask(d, p) = the question.
// p = { budget, prefs, wrist, cur, he }.
const T = (p, en, he) => (p.he ? he : en);
const A = (label, note, design, more = {}) => (design ? { label, note, design, ...more } : null);
const DECISIONS = [
  {
    id: 'metal', part: 'Case metal', partHe: 'מתכת הקייס',
    weight: (d) => (goldLook(d) ? 100 : 30),
    open: (d, p) => (goldLook(d) ? true : !p.budget && ['steel', 'titanium'].includes(G.hueOf(d))),
    ask(d, p) {
      if (goldLook(d)) {
        const t = tone(d), solid18 = withChange(d, { caseMaterial: t === 'rose' ? 'gold-rose' : 'gold-yellow', coating: 'none' });
        const solid14 = t === 'yellow' ? withChange(d, { caseMaterial: 'gold-14k', coating: 'none' }) : null;
        const plated = withChange(d, { caseMaterial: 'steel-316l', coating: t === 'rose' ? 'pvd-rose' : 'pvd-gold' });
        const now = CASE_MATERIALS[d.caseMaterial].precious ? (d.caseMaterial === 'gold-14k' ? 1 : 0) : 2;
        const n = (x, i, extra) => (i === now ? T(p, `as drawn${extra ? `, ${extra}` : ''}`, `כפי שמצויר${extra ? `, ${extra}` : ''}`) : `${step(d, x, p.cur, p.he)}${extra ? `, ${extra}` : ''}`);
        const answers = [
          A(T(p, 'Solid 18K gold', 'זהב 18 קראט מלא'), solid18 && n(solid18, 0, T(p, `heaviest, ${grams(solid18)} g`, `הכבד ביותר, ${grams(solid18)} גרם`)), solid18, { re: /\b(solid|18\s?k|real gold)\b|18 קראט|זהב מלא/ }),
          A(T(p, 'Solid 14K gold', 'זהב 14 קראט מלא'), solid14 && n(solid14, 1, T(p, 'harder, a little paler', 'קשה יותר, מעט בהיר יותר')), solid14, { re: /\b14\s?k\b|14 קראט/ }),
          A(T(p, 'Gold-coloured steel', 'פלדה בצבע זהב'), plated && n(plated, 2, T(p, 'looks the same, lighter; the coating can wear in 10 to 15 years', 'נראה אותו דבר, קל יותר; הציפוי עלול להישחק תוך 10 עד 15 שנה')), plated, { re: /\b(steel|coated|plated|pvd|colou?red|gold[- ]tone|cheap\w*)\b|פלדה|מצופה|ציפוי/ }),
        ].filter(Boolean);
        const count = answers.length === 3 ? T(p, 'three', 'שלושה') : T(p, 'two', 'שני');
        return { q: T(p, `Gold can mean ${count} things: solid 18K${solid14 ? ', solid 14K' : ''} or gold-coloured steel, which looks the same and costs far less. Which?`, `זהב יכול להיות ${count} דברים: 18 קראט מלא${solid14 ? ', 14 קראט מלא' : ''} או פלדה בצבע זהב, שנראית אותו דבר ועולה הרבה פחות. מה לבחור?`), answers,
          pick: () => { const r = p.budget && solid18 ? B.optimise(solid18, { budget: p.budget, prefs: p.prefs, keep: ['caseMaterial', 'coating'] }) : null, fits = Boolean(r) && !r.gave.length && ['inside', 'above', 'top'].includes(r.verdict);
            return fits || p.budget?.top ? { i: 0, why: T(p, p.budget?.top ? 'you asked for the best of everything' : 'your budget reaches it, and solid gold keeps its colour for generations', 'התקציב מספיק, וזהב מלא שומר על צבעו לדורות') } : { i: answers.length - 1, why: T(p, p.budget ? 'your budget does not reach solid gold without stripping the rest of the watch' : 'it looks the same on the wrist and leaves the money for the movement and the finishing', p.budget ? 'התקציב לא מגיע לזהב מלא בלי לפגוע בשאר השעון' : 'זה נראה אותו דבר על היד ומשאיר את הכסף למנגנון ולגימור') }; } };
      }
      const ti = withChange(d, { caseMaterial: 'titanium-5', coating: 'none' }), st = withChange(d, { caseMaterial: 'steel-316l', coating: 'none' }), pt = withChange(d, { caseMaterial: 'gold-white', coating: 'none' });
      const isTi = /titanium/.test(d.caseMaterial);
      const answers = [
        A(T(p, 'Steel', 'פלדה'), st && (isTi ? `${step(d, st, p.cur, p.he)}, ${grams(st)} g` : T(p, `as drawn, ${grams(d)} g`, `כפי שמצויר, ${grams(d)} גרם`)), st, { re: /\bsteel\b|פלדה/ }),
        A(T(p, 'Titanium', 'טיטניום'), ti && (isTi ? T(p, `as drawn, ${grams(d)} g`, `כפי שמצויר, ${grams(d)} גרם`) : `${step(d, ti, p.cur, p.he)}, ${T(p, `lighter: ${grams(ti)} g, kind to sensitive skin, slightly greyer`, `קל יותר: ${grams(ti)} גרם, ידידותי לעור רגיש, מעט אפור יותר`)}`), ti, { re: /\btitanium\b|טיטניום/ }),
        A(T(p, 'White gold', 'זהב לבן'), pt && `${step(d, pt, p.cur, p.he)}, ${T(p, `the same colour, precious, ${grams(pt)} g`, `אותו צבע, מתכת יקרה, ${grams(pt)} גרם`)}`, pt, { re: /\b(white gold|precious|platinum)\b|זהב לבן/ }),
      ].filter(Boolean);
      return { q: T(p, 'Which metal for the case? All three look white on the wrist.', 'איזו מתכת לקייס? שלושתן נראות לבנות על היד.'), answers, pick: () => ({ i: isTi ? 1 : p.prefs?.light > 0 || p.prefs?.hypoallergenic > 0 ? 1 : 0, why: T(p, p.prefs?.light > 0 || p.prefs?.hypoallergenic > 0 ? 'you asked for a light watch that is kind to the skin' : 'steel is the sound choice: tough, easy to re-polish, and the money goes where you see it', 'פלדה היא הבחירה הנכונה: חזקה, קלה לליטוש, והכסף הולך למה שרואים') }) };
    },
  },
  {
    id: 'stones', part: 'Stones', partHe: 'אבנים',
    weight: () => 95,
    open: (d) => d.gem !== 'none' && ['diamond', 'lab-diamond'].includes(d.gem),
    ask(d, p) {
      const nat = withChange(d, { gem: 'diamond' }), lab = withChange(d, { gem: 'lab-diamond' }), n = derive(d).gemCount ?? 0;
      const answers = [
        A(T(p, 'Natural diamonds', 'יהלומים טבעיים'), nat && (d.gem === 'diamond' ? T(p, 'as drawn, mined, hold their value best', 'כפי שמצויר, נכרו מהאדמה, שומרים על ערכם') : `${step(d, nat, p.cur, p.he)}, ${T(p, 'mined, hold their value best', 'נכרו מהאדמה, שומרים על ערכם')}`), nat, { re: /\b(natural|mined|real)\b|טבעי/ }),
        A(T(p, 'Lab-grown diamonds', 'יהלומי מעבדה'), lab && (d.gem === 'lab-diamond' ? T(p, 'as drawn, the same stone to the eye and to a tester', 'כפי שמצויר, אותה אבן לעין ולבודק') : `${step(d, lab, p.cur, p.he)}, ${T(p, 'the same stone to the eye and to a tester', 'אותה אבן לעין ולבודק')}`), lab, { re: /\b(lab|grown|synthetic|man[- ]made)\b|מעבדה/ }),
      ].filter(Boolean);
      return { q: T(p, `The ${n ? `${n} ` : ''}diamonds: natural or lab-grown? Nobody can tell them apart on the wrist; the difference is the price and where they come from.`, `${n ? `${n} ` : ''}היהלומים: טבעיים או מעבדה? על היד אי אפשר להבדיל; ההבדל הוא במחיר ובמקור.`), answers,
        pick: () => (p.budget?.top || p.prefs?.stones > 0 ? { i: 0, why: T(p, 'you said the stones matter, and natural ones keep their value', 'אמרת שהאבנים חשובות, וטבעיות שומרות על ערכן') } : { i: answers.length - 1, why: T(p, 'they are the same stone to the eye, and the saving is large', 'זו אותה אבן לעין, והחיסכון גדול') }) };
    },
  },
  {
    id: 'budget', part: 'Budget', partHe: 'תקציב',
    weight: () => 90,
    open: (d, p) => !p.budget,
    ask(d, p) {
      const levels = B.threeLevels(d, { prefs: p.prefs, currency: p.cur, keep: p.keep });
      const answers = levels.map((t, i) => ({ label: T(p, `About ${G.money(t.budget.amount, t.budget.currency)}`, `בערך ${G.money(t.budget.amount, t.budget.currency)}`), note: i === 0 ? T(p, 'made soundly and simply', 'עשוי היטב ובפשטות') : p.he ? (i === 1 ? 'מנגנון וגימור משובחים יותר' : 'הדרגה העליונה למראה הזה') : String(t.line).replace(/^Adds /, 'adds ').replace(/^A finer/, 'a finer').replace(/\.$/, ''), budget: { about: t.budget.amount, currency: t.budget.currency }, re: null }));
      answers.push({ label: T(p, 'The best of everything', 'הכי טוב מכל דבר'), note: T(p, 'every part at its top grade', 'כל חלק בדרגה הגבוהה ביותר'), budget: { top: true, unlimited: true }, re: null });
      return { q: T(p, 'What budget should I fit it to? The look stays the same; the money decides how it is made.', 'לאיזה תקציב להתאים אותו? המראה נשאר; הכסף קובע איך הוא עשוי.'), answers,
        pick: () => ({ i: -1, why: T(p, 'I keep it at a sound middle make; name a figure any time and I refit it', 'אני משאיר אותו ברמה בינונית ואיכותית; אפשר לנקוב בסכום בכל רגע') }) };
    },
  },
  {
    id: 'size', part: 'Size', partHe: 'גודל',
    weight: (d, p) => (p.prefs?.gift > 0 || p.prefs?.smallWrist > 0 ? 92 : 70), // a watch for someone else: the wrist comes first
    open: (d, p) => !p.wrist,
    ask(d, p) {
      const at = (cm) => { const s = G.sizeFor(cm, d); return withChange(d, { caseDiameter: s.diameter, wrist: cm }); };
      const sizes = [[15, T(p, 'Small wrist', 'פרק יד קטן'), T(p, 'under 16 cm', 'פחות מ־16 ס"מ'), /\b(small|slim|thin|tiny|petite|narrow)\b|קטן|דק/], [17, T(p, 'Medium wrist', 'פרק יד בינוני'), T(p, '16 to 18 cm', '16 עד 18 ס"מ'), /\b(medium|average|normal|regular|mid)\b|בינוני|רגיל/], [19, T(p, 'Large wrist', 'פרק יד גדול'), T(p, 'over 18 cm', 'מעל 18 ס"מ'), /\b(large|big|wide|thick)\b|גדול|רחב/]];
      const answers = sizes.map(([cm, label, range, re]) => { const x = at(cm); return A(label, x && `${range}: ${x.caseDiameter} mm${x.caseDiameter === d.caseDiameter ? T(p, ', as drawn', ', כפי שמצויר') : ''}`, x, { re, wrist: cm }); }).filter(Boolean);
      return { q: T(p, `How big is the wrist it is for? It is drawn ${d.caseDiameter} mm wide; a strip of paper round the wrist gives the exact figure.`, `מה גודל פרק היד? הוא מצויר ברוחב ${d.caseDiameter} מ"מ; רצועת נייר סביב היד תיתן את המידה המדויקת.`), answers,
        pick: () => ({ i: p.prefs?.smallWrist > 0 ? 0 : p.prefs?.largeWrist > 0 ? 2 : 1, why: T(p, p.prefs?.smallWrist > 0 ? 'you described a slim wrist' : 'this size suits most wrists and this kind of watch', 'המידה הזו מתאימה לרוב פרקי היד ולסוג השעון') }) };
    },
  },
  {
    id: 'movement', part: 'Movement', partHe: 'מנגנון',
    weight: () => 80,
    // not asked when the person's own words or the budget have settled it: accuracy or easy care (quartz), a movement to look at (mechanical), the best of everything, or a budget that only reaches quartz
    open: (d, p) => d.dialFinish !== 'skeleton' && !comps(d.caliber).includes('openheart') && !['accuracy', 'lowMaintenance', 'seeMovement', 'mechanical'].some((k) => p.prefs?.[k] > 0) && !p.budget?.top && !p.gaveMovement,
    ask(d, p) {
      const now = kindOf(CALIBERS[d.caliber]);
      const kinds = [
        ['auto', T(p, 'Winds itself', 'נמתח מעצמו'), T(p, 'mechanical, runs on your movement; a service every 5 to 7 years', 'מכני, פועל מתנועת היד; טיפול כל 5 עד 7 שנים'), /\b(automatic|self|winds? itself|itself)\b|אוטומטי|מעצמו/],
        ['manual', T(p, 'Wind it by hand', 'מתיחה ידנית'), T(p, 'mechanical and thinner; a few turns each morning', 'מכני ודק יותר; כמה סיבובים כל בוקר'), /\b(hand|manual|by hand)\b|ידני|ביד/],
        ['quartz', T(p, 'Battery', 'סוללה'), T(p, 'the most accurate; a battery every 3 years, nothing to see', 'המדויק ביותר; סוללה כל 3 שנים, אין מה לראות'), /\b(battery|quartz)\b|סוללה|קוורץ/],
        ['solar', T(p, 'Light-powered', 'מופעל באור'), T(p, 'as accurate as battery, charged by any light, no battery changes', 'מדויק כמו סוללה, נטען מכל אור, בלי החלפות'), /\b(solar|light)\b|סולארי|אור/],
      ];
      const answers = kinds.map(([k, label, text, re]) => { const c = k === now ? { id: d.caliber, d } : calibreOf(d, k); return c ? A(label, `${k === now ? T(p, 'as drawn', 'כפי שמצויר') : step(d, c.d, p.cur, p.he)}, ${text}`, c.d, { re }) : null; }).filter(Boolean);
      return { q: T(p, 'What should drive it? This decides the accuracy, the upkeep and what you see through the back.', 'מה יניע אותו? זה קובע את הדיוק, התחזוקה ומה רואים דרך הגב.'), answers,
        pick: () => { const want = p.prefs?.accuracy > 0 || p.prefs?.lowMaintenance > 0 ? 'quartz' : 'auto', i = Math.max(0, kinds.filter(([k]) => answers.some((a) => a.label === kinds.find((x) => x[0] === k)[1])).findIndex(([k]) => k === (p.prefs?.seeMovement > 0 || p.prefs?.mechanical > 0 ? 'auto' : want)));
          return { i, why: T(p, want === 'quartz' && !(p.prefs?.seeMovement > 0 || p.prefs?.mechanical > 0) ? 'you asked for accuracy and little upkeep' : 'a self-winding movement is what most people mean by a fine watch, and it needs nothing from you', 'מנגנון אוטומטי הוא מה שרוב האנשים מצפים משעון איכותי, והוא לא דורש ממך דבר') }; } };
    },
  },
  {
    id: 'functions', part: 'Functions', partHe: 'פונקציות',
    weight: () => 60,
    open: (d) => !comps(d.caliber).some((k) => ['chrono', 'gmt', 'moonphase', 'powerreserve'].includes(k)) && d.dialFinish !== 'skeleton',
    ask(d, p) {
      const kind = kindOf(CALIBERS[d.caliber]), has = comps(d.caliber).includes('date') && d.dateWindow;
      const to = (list) => { for (const k of [kind, 'auto', 'quartz', 'manual']) { const c = calibreOf(d, k, list); if (c) return c.d; } return null; };
      const plain = has ? withChange(d, { dateWindow: false }) : d, dated = has ? d : comps(d.caliber).includes('date') ? withChange(d, { dateWindow: true }) : to(['date']);
      const from = CALIBERS[d.caliber].origin, land = (x) => (x && CALIBERS[x.caliber].origin !== from ? T(p, `, a movement from ${CALIBERS[x.caliber].origin}`, `, מנגנון מ־${CALIBERS[x.caliber].origin}`) : '');
      const opt = (label, text, x, re, isNow) => A(label, x && `${isNow ? T(p, 'as drawn', 'כפי שמצויר') : step(d, x, p.cur, p.he)}${text ? `, ${text}` : ''}${land(x)}${x && !isNow && thick(x) - thick(d) >= 0.5 ? T(p, `, ${Math.round((thick(x) - thick(d)) * 10) / 10} mm thicker`, `, עבה ב־${Math.round((thick(x) - thick(d)) * 10) / 10} מ"מ`) : ''}`, x, { re });
      const answers = [
        opt(T(p, 'Time only', 'שעה בלבד'), T(p, 'the cleanest dial', 'הלוח הנקי ביותר'), plain, /\b(time only|nothing|none|no date|clean|simple|just (the )?time)\b|שעה בלבד|בלי/, !has),
        opt(T(p, 'Date', 'תאריך'), T(p, 'the most useful extra', 'התוספת השימושית ביותר'), dated, /\bdate\b|תאריך/, has),
        opt(T(p, 'Second time zone', 'אזור זמן שני'), T(p, 'a fourth hand for home time', 'מחוג רביעי לשעת הבית'), to(['date', 'gmt']), /\b(gmt|time ?zone|travel|second zone)\b|אזור זמן/, false),
        opt(T(p, 'Moon phase', 'מופע הירח'), T(p, 'a small moon on the dial', 'ירח קטן על הלוח'), to(['date', 'moonphase']), /\bmoon\b|ירח/, false),
        opt(T(p, 'Stopwatch', 'סטופר'), T(p, 'two pushers and small dials', 'שני לחצנים ולוחות קטנים'), to(['date', 'chrono']) ?? to(['chrono']), /\b(stopwatch|chrono\w*)\b|סטופר|כרונוגרף/, false),
      ].filter(Boolean);
      return { q: T(p, 'What should it do besides tell the time? Each extra adds a little to the dial and the price.', 'מה הוא יעשה מעבר להצגת השעה? כל תוספת מוסיפה מעט ללוח ולמחיר.'), answers,
        pick: () => ({ i: p.prefs?.dress > 0 || d.purpose === 'dress' ? 0 : Math.min(1, answers.length - 1), why: T(p, p.prefs?.dress > 0 || d.purpose === 'dress' ? 'a dress watch is at its best with nothing on the dial but the time' : 'the date is the one extra people use every day', 'התאריך הוא התוספת היחידה שמשתמשים בה כל יום') }) };
    },
  },
  {
    id: 'water', part: 'Water', partHe: 'מים',
    weight: (d) => (d.purpose === 'dive' ? 85 : 50),
    open: () => true,
    ask(d, p) {
      const dive = d.purpose === 'dive';
      const levels = dive ? [[200, T(p, 'Swimming and holiday diving', 'שחייה וצלילת חופשה'), '200 m', /\b(200|swim\w*|holiday|snorkel\w*|recreational|desk)\b|שחייה|200/], [300, T(p, 'Serious diving', 'צלילה רצינית'), '300 m', /\b(300|serious|deep|real|scuba|professional)\b|צלילה|300/]]
        : [[30, T(p, 'Rain and hand-washing', 'גשם ושטיפת ידיים'), '30 m', /\b(rain|splash\w*|hand|dry|30)\b|גשם|30/], [100, T(p, 'Swimming', 'שחייה'), '100 m', /\b(swim\w*|pool|sea|beach|shower|100)\b|שחייה|ים|100/], [200, T(p, 'Diving', 'צלילה'), '200 m', /\b(div\w*|scuba|200)\b|צלילה|200/]];
      const answers = levels.map(([wr, label, m, re]) => { const x = wr === d.waterResistance ? d : withChange(d, { waterResistance: wr, ...(wr >= 100 ? { crown: 'screw-down' } : {}), ...(wr >= 300 ? { caseback: 'solid' } : {}) }); if (!x) return null;
        const t = Math.round((thick(x) - thick(d)) * 10) / 10; return A(label, `${m}, ${wr === d.waterResistance ? T(p, 'as drawn', 'כפי שמצויר') : step(d, x, p.cur, p.he)}${t >= 0.3 ? T(p, `, ${t} mm thicker`, `, עבה ב־${t} מ"מ`) : t <= -0.3 ? T(p, `, ${-t} mm thinner`, `, דק ב־${-t} מ"מ`) : ''}${wr >= 100 && !['rubber', 'bracelet', 'nato', 'silicone', 'milanese', 'canvas'].includes(x.strap) ? T(p, '; leather dislikes water, so a second strap helps', '; עור לא אוהב מים, כדאי רצועה נוספת') : ''}`, x, { re }); }).filter(Boolean);
      return { q: T(p, dive ? 'How deep will it really go? More depth means a thicker case.' : 'How wet will it get? More water resistance means a slightly thicker case.', dive ? 'לאיזה עומק הוא באמת ירד? יותר עומק פירושו קייס עבה יותר.' : 'כמה מים הוא יפגוש? יותר עמידות פירושה קייס מעט עבה יותר.'), answers,
        pick: () => { const i = Math.max(0, answers.findIndex((a) => a.design.waterResistance === d.waterResistance)); return { i: i >= 0 && answers[i] ? i : 0, why: T(p, 'what is drawn suits this kind of watch', 'מה שמצויר מתאים לסוג השעון') }; } };
    },
  },
  {
    id: 'back', part: 'Back', partHe: 'גב',
    weight: (d, p) => (p.prefs?.seeMovement > 0 ? 75 : 45),
    open: (d, p) => !isElectric(CALIBERS[d.caliber]) && d.dialFinish !== 'skeleton' && d.waterResistance < 300 && !(p.prefs?.seeMovement > 0) && !p.budget?.top,
    ask(d, p) {
      const glass = d.caseback === 'display' ? d : withChange(d, { caseback: 'display' }), solid = d.caseback === 'solid' ? d : withChange(d, { caseback: 'solid' });
      const answers = [
        A(T(p, 'Glass back', 'גב שקוף'), glass && `${d.caseback === 'display' ? T(p, 'as drawn', 'כפי שמצויר') : step(d, glass, p.cur, p.he)}, ${T(p, 'you see the movement working', 'רואים את המנגנון פועל')}`, glass, { re: /\b(glass|display|see|open|sapphire|yes)\b|שקוף|לראות/ }),
        A(T(p, 'Solid back', 'גב סגור'), solid && `${d.caseback === 'solid' ? T(p, 'as drawn', 'כפי שמצויר') : step(d, solid, p.cur, p.he)}, ${T(p, 'room for an engraving, a little slimmer', 'מקום לחריטה, מעט דק יותר')}`, solid, { re: /\b(solid|closed|metal|engrav\w*|no)\b|סגור|חריטה/ }),
      ].filter(Boolean);
      return { q: T(p, 'Do you want to see the movement through the back?', 'רוצה לראות את המנגנון דרך הגב?'), answers, pick: () => ({ i: p.prefs?.gift > 0 || p.prefs?.wedding > 0 ? Math.min(1, answers.length - 1) : 0, why: T(p, p.prefs?.gift > 0 || p.prefs?.wedding > 0 ? 'a gift deserves a back you can engrave' : 'a mechanical movement is worth seeing', 'מנגנון מכני שווה לראות') }) };
    },
  },
  {
    id: 'strap', part: 'Strap', partHe: 'רצועה',
    weight: () => 45,
    open: () => true,
    ask(d, p) {
      const list = [['calf', T(p, 'Leather strap', 'רצועת עור'), T(p, 'light and classic; keep it dry', 'קלה וקלאסית; לשמור יבשה'), /\b(leather|calf|strap)\b|עור/], ['bracelet', T(p, 'Metal bracelet', 'צמיד מתכת'), T(p, 'lasts for decades, fine in water', 'מחזיק עשרות שנים, מתאים למים'), /\b(bracelet|metal|steel|links?)\b|צמיד|מתכת/], ['rubber', T(p, 'Rubber strap', 'רצועת גומי'), T(p, 'for water and sport', 'למים ולספורט'), /\b(rubber|sport|silicone)\b|גומי/]];
      const leather = ['calf', 'alligator', 'cordovan', 'lizard', 'ostrich', 'suede'].includes(d.strap);
      const answers = list.map(([k, label, text, re]) => { const isNow = k === d.strap || (k === 'calf' && leather); const x = isNow ? d : withChange(d, { strap: k }); if (!x) return null; const g = grams(x) - grams(d);
        return A(label, `${isNow ? T(p, 'as drawn', 'כפי שמצויר') : step(d, x, p.cur, p.he)}${!isNow && Math.abs(g) >= 8 ? T(p, `, ${g > 0 ? '+' : '−'}${Math.abs(g)} g`, `, ${g > 0 ? '+' : '−'}${Math.abs(g)} גרם`) : ''}, ${text}`, x, { re }); }).filter(Boolean);
      return { q: T(p, 'Strap or bracelet? It changes the weight and how the watch takes water.', 'רצועה או צמיד? זה משנה את המשקל ואת ההתנהגות במים.'), answers, pick: () => ({ i: Math.max(0, answers.findIndex((a) => a.design === d)), why: T(p, 'what is drawn suits the look', 'מה שמצויר מתאים למראה') }) };
    },
  },
  {
    id: 'glass', part: 'Glass', partHe: 'זכוכית',
    weight: () => 25,
    open: (d, p) => !p.budget,
    ask(d, p) {
      const list = [['sapphire', T(p, 'Sapphire', 'ספיר'), T(p, 'almost impossible to scratch', 'כמעט בלתי אפשרי לשרוט'), /\bsapphire\b|ספיר/], ['mineral', T(p, 'Mineral glass', 'זכוכית מינרלית'), T(p, 'scratches in time, cheap to replace', 'נשרטת עם הזמן, זולה להחלפה'), /\bmineral\b|מינרלית/], ['acrylic', T(p, 'Acrylic', 'אקריל'), T(p, 'the warm vintage dome; scratches polish out', 'הכיפה החמה של פעם; שריטות יורדות בליטוש'), /\b(acrylic|hesalite|vintage|plexi)\b|אקריל/]];
      const answers = list.map(([k, label, text, re]) => { const x = k === d.crystal ? d : withChange(d, { crystal: k }); return A(label, x && `${k === d.crystal ? T(p, 'as drawn', 'כפי שמצויר') : step(d, x, p.cur, p.he)}, ${text}`, x, { re }); }).filter(Boolean);
      return { q: T(p, 'Which glass over the dial?', 'איזו זכוכית מעל הלוח?'), answers, pick: () => ({ i: 0, why: T(p, 'sapphire stays clear for the life of the watch', 'ספיר נשאר צלול לכל חיי השעון') }) };
    },
  },
  {
    id: 'finishing', part: 'Finishing', partHe: 'גימור',
    weight: () => 22,
    open: (d, p) => !p.budget,
    ask(d, p) {
      const list = [['standard', T(p, 'Standard', 'רגיל'), T(p, 'clean machine finishing', 'גימור מכונה נקי'), /\b(standard|machine|simple|basic)\b|רגיל/], ['fine', T(p, 'Fine', 'משובח'), T(p, 'finished by hand wherever it shows', 'גימור יד בכל מקום שנראה'), /\bfine\b|משובח/], ['haute', T(p, 'Haute', 'עילי'), T(p, 'every surface by hand, weeks at the bench', 'כל משטח ביד, שבועות על שולחן העבודה'), /\b(haute|best|top|every)\b|עילי/]];
      const answers = list.map(([k, label, text, re]) => { const x = k === d.quality ? d : withChange(d, { quality: k }); return A(label, x && `${k === d.quality ? T(p, 'as drawn', 'כפי שמצויר') : step(d, x, p.cur, p.he)}, ${text}`, x, { re }); }).filter(Boolean);
      return { q: T(p, 'How far should the hand finishing go?', 'כמה רחוק ללכת בגימור היד?'), answers, pick: () => ({ i: Math.max(0, answers.findIndex((a) => a.design === d)), why: T(p, 'what is drawn is the sound middle', 'מה שמצויר הוא האמצע הנכון') }) };
    },
  },
  {
    id: 'lume', part: 'Glow', partHe: 'זוהר',
    weight: (d) => (d.purpose === 'dive' || d.purpose === 'field' ? 40 : 20),
    open: (d) => d.dialFinish !== 'skeleton',
    ask(d, p) {
      const list = [['c3', T(p, 'Green glow', 'זוהר ירוק'), T(p, 'the brightest', 'החזק ביותר'), /\b(green|bright\w*|yes|c3)\b|ירוק|כן/], ['bgw9', T(p, 'Blue-white glow', 'זוהר כחול־לבן'), T(p, 'white by day, blue at night', 'לבן ביום, כחול בלילה'), /\b(blue|white|bgw9)\b|כחול|לבן/], ['none', T(p, 'No glow', 'בלי זוהר'), T(p, 'the cleanest dial', 'הלוח הנקי ביותר'), /\b(none|no|without|clean)\b|בלי|לא/]];
      const answers = list.map(([k, label, text, re]) => { const x = k === d.lume ? d : withChange(d, { lume: k }); return A(label, x && `${k === d.lume ? T(p, 'as drawn', 'כפי שמצויר') : step(d, x, p.cur, p.he)}, ${text}`, x, { re }); }).filter(Boolean);
      return { q: T(p, 'Should it glow in the dark?', 'שיזהר בחושך?'), answers, pick: () => ({ i: Math.max(0, answers.findIndex((a) => a.design === d)), why: T(p, 'what is drawn suits this kind of watch', 'מה שמצויר מתאים לסוג השעון') }) };
    },
  },
  {
    id: 'who', part: 'Occasion', partHe: 'למי ולמה',
    weight: () => 35,
    open: (d, p) => !['gift', 'wedding', 'daily', 'diving', 'dress'].some((k) => p.prefs?.[k] > 0),
    ask(d, p) {
      const answers = [
        { label: T(p, 'For me, every day', 'בשבילי, ליום יום'), note: T(p, 'I favour toughness and easy care', 'אעדיף עמידות ותחזוקה קלה'), prefs: { daily: 3 }, re: /\b(every ?day|daily|me|myself|work|office)\b|יום יום|בשבילי/ },
        { label: T(p, 'For me, for occasions', 'בשבילי, לאירועים'), note: T(p, 'I favour slimness and finish', 'אעדיף דקות וגימור'), prefs: { dress: 3 }, re: /\b(occasions?|evening|dress|formal|special)\b|אירועים|ערב/ },
        { label: T(p, 'A gift', 'מתנה'), note: T(p, 'I keep a back that can be engraved', 'אשמור גב שאפשר לחרוט עליו'), prefs: { gift: 3 }, re: /\b(gift|present|birthday|wedding|anniversary|someone)\b|מתנה|יום הולדת/ },
      ];
      return { q: T(p, 'Who is it for, and when will it be worn? It tells me where the money matters.', 'למי הוא, ומתי יענדו אותו? זה אומר לי איפה הכסף חשוב.'), answers, pick: () => ({ i: -1, why: T(p, 'I keep a balanced make that suits most days', 'אני שומר על איזון שמתאים לרוב הימים') }) };
    },
  },
];
export const DECISION_IDS = DECISIONS.map((x) => x.id);
const ESSENTIAL = 50;

/** The consultant's memory, as kept in the guided state: { asked, said, picks, mine, pending, off, quiet, he }. */
const TIDY = new WeakSet();
export function memory(st) {
  if (st.consult && TIDY.has(st.consult)) return st.consult; // one object per state: every reader and writer shares it
  const c = st.consult && typeof st.consult === 'object' ? st.consult : {};
  st.consult = { asked: Array.isArray(c.asked) ? c.asked.filter((x) => DECISION_IDS.includes(x)) : [], said: Array.isArray(c.said) ? c.said.filter((x) => DECISION_IDS.includes(x)) : [], held: Array.isArray(c.held) ? c.held.filter((x) => DECISION_IDS.includes(x)) : [], picks: c.picks && typeof c.picks === 'object' ? c.picks : {}, mine: c.mine && typeof c.mine === 'object' ? c.mine : {},
    pending: DECISION_IDS.includes(c.pending) ? c.pending : null, off: Boolean(c.off), quiet: Number.isInteger(c.quiet) ? c.quiet : 0, all: Boolean(c.all), he: Boolean(c.he), done: Boolean(c.done) };
  TIDY.add(st.consult);
  return st.consult;
}
/** The design fields the person decided themselves: a later fit to a budget leaves them alone. */
export const keptFields = (st) => { const c = st.consult && typeof st.consult === 'object' ? st.consult : {}; const ids = new Set([...(Array.isArray(c.held) ? c.held : []), ...Object.keys(c.picks ?? {})]); return Object.keys(FIELD).filter((f) => ids.has(FIELD[f])); };
const personOf = (st, cur) => ({ keep: keptFields(st), gaveMovement: Boolean(st.wish?.to?.caliber), budget: st.budget ?? null, prefs: st.prefs ?? {}, wrist: st.wrist ?? null, cur: G.USD_PER[st.budget?.currency] ? st.budget.currency : G.USD_PER[cur] ? cur : 'USD', he: Boolean(st.consult?.he) });
/** The open decisions for this watch and person, most important first: [{ id, weight }]. */
export function openDecisions(design, st, { all = false, currency } = {}) {
  const d = normalize(design), c = memory(st), p = personOf(st, currency);
  return DECISIONS.filter((x) => !c.asked.includes(x.id) && !c.said.includes(x.id) && x.open(d, p)).map((x) => ({ id: x.id, weight: x.weight(d, p) }))
    .filter((x) => all || c.all || x.weight >= ESSENTIAL).sort((a, b) => b.weight - a.weight || DECISION_IDS.indexOf(a.id) - DECISION_IDS.indexOf(b.id));
}
/** The question for one decision: { id, part, question, answers: [{ label, note }], chips } or null when it has fewer than two real answers. */
export function questionFor(id, design, st, { currency } = {}) {
  const x = DECISIONS.find((k) => k.id === id); if (!x) return null;
  const d = normalize(design), p = personOf(st, currency), made = x.ask(d, p);
  const answers = made.answers.slice(0, 5);
  if (answers.length < 2) return null;
  return { id, part: p.he ? x.partHe : x.part, question: made.q, answers, pick: made.pick, he: p.he,
    chips: [...answers.map((a) => `${a.label} · ${a.note}`), p.he ? CHOOSE_HE : CHOOSE, p.he ? SKIP_HE : SKIP] };
}
/** The one next question: the open decision that matters most. Marks it asked and pending. Null when none is left, or the person asked for quiet. */
export function next(design, st, { currency, prefer = null } = {}) {
  const c = memory(st);
  if (c.off) { c.pending = null; return null; }
  const open = openDecisions(design, st, { currency });
  // a proposal (the model's) is taken only among the decisions that matter here, never ahead of one far more important
  if (prefer && open.some((o) => o.id === prefer) && open[0].weight - open.find((o) => o.id === prefer).weight <= 30) open.unshift(...open.splice(open.findIndex((o) => o.id === prefer), 1));
  for (const o of open) {
    const q = questionFor(o.id, design, st, { currency });
    c.asked.push(o.id);
    if (q) { c.pending = o.id; return q; }
  }
  c.pending = null;
  return null;
}
/** The label of a chip without its note: "Solid 18K gold · about +$9,000" → "Solid 18K gold". */
export const chipLabel = (text) => String(text ?? '').split(' · ')[0].trim();

/**
 * Reads a reply to the pending question: a tapped chip, a typed answer, "you choose for me", "skip".
 * Returns null when the words are not an answer (they are then read as any other request), else
 * { id, kind: 'answer' | 'chose' | 'skip', label, why?, design?, budget?, prefs?, wrist? }.
 */
export function answer(text, design, st, { currency } = {}) {
  const c = memory(st); if (!c.pending) return null;
  const raw = String(text ?? '').trim(), words = chipLabel(raw).toLowerCase();
  const q = questionFor(c.pending, design, st, { currency }); if (!q) return null;
  const id = c.pending, he = q.he;
  const done = (a, kind, why) => { c.pending = null; c.quiet = 0; if (kind === 'skip') c.mine[id] = he ? 'דילגת' : 'skipped'; else if (kind === 'chose') c.mine[id] = why; else { c.picks[id] = a.label; delete c.mine[id]; }
    return { id, part: q.part, kind, label: a?.label ?? null, why: why ?? null, design: a?.design ?? null, budget: a?.budget ?? null, prefs: a?.prefs ?? null, wrist: a?.wrist ?? null, he }; };
  if (SKIP_RE.test(raw) || raw === SKIP || raw === SKIP_HE) return done(null, 'skip');
  if (raw === CHOOSE || raw === CHOOSE_HE || (CHOOSE_RE.test(raw.toLowerCase()) && raw.split(/\s+/).length <= 8)) { const pk = q.pick(); return done(pk.i >= 0 ? q.answers[Math.min(pk.i, q.answers.length - 1)] : null, 'chose', pk.why); }
  const exact = q.answers.find((a) => a.label.toLowerCase() === words);
  if (exact) return done(exact, 'answer');
  if (raw.split(/\s+/).length > 6) return null; // a sentence is a request of its own
  const nth = words.match(/^(the )?(first|second|third|fourth|fifth|1st|2nd|3rd|[1-5])( one)?$/);
  if (nth) { const i = { first: 0, '1st': 0, 1: 0, second: 1, '2nd': 1, 2: 1, third: 2, '3rd': 2, 3: 2, fourth: 3, 4: 3, fifth: 4, 5: 4 }[nth[2]]; if (q.answers[i]) return done(q.answers[i], 'answer'); }
  const hits = q.answers.filter((a) => a.re && a.re.test(words));
  return hits.length === 1 ? done(hits[0], 'answer') : null;
}

/** True when these words would answer the pending question (nothing is changed). */
export const wouldAnswer = (text, design, st, opts) => Boolean(st?.consult?.pending && design && answer(text, design, JSON.parse(JSON.stringify({ budget: st.budget ?? null, prefs: st.prefs ?? {}, wrist: st.wrist ?? null, consult: st.consult })), opts));

/** "Your watch, decided": every spec in plain words, what is still the optimiser's choice, and the estimate. */
export function summary(design, st, { currency } = {}) {
  const d = normalize(design), x = derive(d), c = memory(st), p = personOf(st, currency), cal = CALIBERS[d.caliber], est = G.priced(G.estimate(d), p.cur);
  const kind = { auto: T(p, 'winds itself', 'נמתח מעצמו'), manual: T(p, 'wound by hand', 'מתיחה ידנית'), quartz: T(p, 'battery', 'סוללה'), solar: T(p, 'light-powered', 'מופעל באור') }[kindOf(cal)];
  const fn = comps(d.caliber).filter((k) => k !== 'date' || d.dateWindow).map((k) => ({ date: T(p, 'date', 'תאריך'), chrono: T(p, 'stopwatch', 'סטופר'), gmt: T(p, 'second time zone', 'אזור זמן שני'), moonphase: T(p, 'moon phase', 'מופע הירח'), powerreserve: T(p, 'power reserve', 'רזרבת כוח'), smallseconds: T(p, 'small seconds', 'שניות קטנות'), openheart: T(p, 'open heart', 'לב פתוח') }[k])).filter(Boolean);
  const low = (t) => `${String(t).charAt(0).toLowerCase()}${String(t).slice(1)}`;
  const rows = [
    ['metal', T(p, 'Case', 'קייס'), `${low(G.caseName(d))}, ${d.caseDiameter} mm, ${x.thickness} mm ${T(p, 'thick', 'עובי')}, ${x.weight} g`],
    ['movement', T(p, 'Movement', 'מנגנון'), `${cal.name} (${cal.origin}), ${kind}`],
    ['functions', T(p, 'Functions', 'פונקציות'), fn.length ? fn.join(', ') : T(p, 'time only', 'שעה בלבד')],
    ['back', T(p, 'Back', 'גב'), d.caseback === 'display' ? T(p, 'glass, the movement on show', 'שקוף, המנגנון נראה') : T(p, 'solid, room for an engraving', 'סגור, מקום לחריטה')],
    ['water', T(p, 'Water', 'מים'), `${d.waterResistance} m: ${d.waterResistance >= 200 ? T(p, 'diving', 'צלילה') : d.waterResistance >= 100 ? T(p, 'swimming', 'שחייה') : T(p, 'rain and hand-washing only', 'גשם ושטיפת ידיים בלבד')}`],
    ['glass', T(p, 'Glass', 'זכוכית'), { sapphire: T(p, 'sapphire', 'ספיר'), mineral: T(p, 'mineral glass', 'זכוכית מינרלית'), acrylic: T(p, 'acrylic', 'אקריל') }[d.crystal]],
    ['strap', T(p, 'Strap', 'רצועה'), `${d.strap === 'bracelet' ? T(p, 'metal bracelet', 'צמיד מתכת') : d.strap}${d.strapMake === 'hand' ? T(p, ', stitched by hand', ', תפירת יד') : ''}`],
    ...(d.gem !== 'none' ? [['stones', T(p, 'Stones', 'אבנים'), `${x.gemCount ?? ''} ${d.gem === 'lab-diamond' ? T(p, 'lab-grown diamonds', 'יהלומי מעבדה') : d.gem === 'diamond' ? T(p, 'natural diamonds', 'יהלומים טבעיים') : d.gem}`.trim()]] : []),
    ['finishing', T(p, 'Finishing', 'גימור'), { standard: T(p, 'standard', 'רגיל'), fine: T(p, 'fine, by hand where it shows', 'משובח, ביד היכן שנראה'), haute: T(p, 'haute, every surface by hand', 'עילי, כל משטח ביד') }[d.quality]],
    ['lume', T(p, 'Glow', 'זוהר'), d.lume === 'none' ? T(p, 'none', 'אין') : T(p, 'yes', 'יש')],
  ];
  const yours = (id) => c.picks[id] != null || c.said.includes(id) || c.held.includes(id);
  const lines = rows.map(([id, name, text]) => `- ${name}: ${text}${yours(id) ? '' : T(p, ' (my choice)', ' (בחירה שלי)')}`);
  const mine = rows.filter(([id]) => !yours(id)).map(([, name]) => low(name));
  const title = T(p, 'Your watch, decided', 'השעון שלך, סגור');
  const price = T(p, `Rough estimate: ${G.money(est.low, est.currency)} to ${G.money(est.high, est.currency)} for one piece; watchmakers’ offers replace it.`, `הערכה גסה: ${G.money(est.low, est.currency)} עד ${G.money(est.high, est.currency)} ליחידה אחת; הצעות השענים יחליפו אותה.`);
  const note = st.budget ? B.honestNote(d, st.budget, p.cur) : null;
  const still = mine.length ? T(p, `Still my choice, and yours to change by naming it: ${mine.join(', ')}.`, `עדיין בחירה שלי, ואפשר לשנות בכל רגע: ${mine.join(', ')}.`) : T(p, 'Every part is your own choice.', 'כל חלק הוא בחירה שלך.');
  const whys = Object.entries(c.mine).filter(([, w]) => w && w !== 'skipped' && w !== 'דילגת').map(([id, w]) => `- ${DECISIONS.find((k) => k.id === id)?.[p.he ? 'partHe' : 'part']}: ${w}.`);
  return { title, estimate: est, mine,
    short: [`${title}: ${low(G.caseName(d))}, ${d.caseDiameter} mm, ${cal.name}, ${fn.length ? fn.join(' + ') : T(p, 'time only', 'שעה בלבד')}, ${d.waterResistance} m.`, T(p, `Roughly ${G.money(est.low, est.currency)} to ${G.money(est.high, est.currency)}; the full list is under Details.`, `בערך ${G.money(est.low, est.currency)} עד ${G.money(est.high, est.currency)}; הרשימה המלאה בפרטים.`), note ?? (mine.length ? T(p, `Still my choice: ${mine.slice(0, 4).join(', ')}${mine.length > 4 ? ' and the rest' : ''}; name any to change it.`, `עדיין בחירה שלי: ${mine.slice(0, 4).join(', ')}; אפשר לשנות כל אחד.`) : T(p, 'Name anything to change it.', 'אפשר לשנות כל דבר.'))],
    detail: [`${title}.`, lines.join('\n'), still, whys.length ? `${T(p, 'Why I chose what you left to me', 'למה בחרתי במה שהשארת לי')}:\n${whys.join('\n')}` : null, price, note].filter(Boolean).join('\n\n') };
}
/** True when the person writes Hebrew. */
export const isHebrew = (text) => HEBREW.test(String(text ?? ''));
