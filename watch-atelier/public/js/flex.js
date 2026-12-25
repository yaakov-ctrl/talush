// The offline reader for free design: any colour on any part, inlays, stones, figures, the printed texts.
// designer.js calls flexWish() before its own rules; what is read here is taken out of the words, so a colour meant
// for the hands never falls through to the dial, and "remove the quartz" never changes the movement.
// Everything said back is taken from the engine's own result for the watch, never from the request.
import { CALIBERS, GEMS, OPTIONS, LUG_WIDTHS as OPTIONS_LUG } from './catalog.js';
import { normalize, derive, autofix } from './engine.js';
import { coloursIn, ACCENTS, nameOf, lighter, darker, hexOf, rainbow } from './colours.js';
import { readDetails, writeDetails, readTexts, textsOf, standardTexts, describeDetail, TEXT_LABEL, TINTS, TINT_FIELDS, stoneOf } from './details.js';
import { figureIn, FIGURES } from './figures.js';
import { splash, flairOf, seedOf } from './ideas.js';
import { TONES } from './guide.js';

const esc = (t) => String(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const cap = (t) => `${String(t).charAt(0).toUpperCase()}${String(t).slice(1)}`;
const list = (items) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`);

// ---------- spelling, dictation and Hebrew ----------
const VOCAB = ('skeleton titanium sapphire bracelet leather automatic chronograph chronometer ceramic platinum bronze silver yellow purple orange turquoise burgundy diamond diamonds crystal crystals numerals numbers markers '
  + 'indices engrave engraving engraved caseback moonphase tourbillon mechanical quartz rubber alligator sunburst guilloche enamel meteorite cushion tonneau rectangle square watch hands strap bezel crown dial steel gold rose green white black '
  + 'brown lugs buckle clasp stitching movement rotor bridges display domed diver sporty elegant vintage classic minimal carbon forged copper winding wound thicker thinner slimmer bigger smaller lighter darker colour colours color colors remove delete erase change replace engrave bezel crown strap hands dial quartz manual lions teeth stones purple yellow orange white black green silver sapphires rubies emeralds polish polished brushed').split(' ');
// verbs and part words are put right from five letters up ("renove", "bezle", "hnads"); longer words of the vocabulary from six
const SHORT_FIX = new Set('remove delete erase change replace engrave bezel crown strap hands quartz manual lions teeth stones purple yellow orange white black green silver watch steel'.split(' '));
const NOT_TYPOS = new Set('strip scrap bands lands sands hangs chance charge blank steep steed steer clown crowd crows sliver whine remote witch stoves hinds blacks greed whites strop strapped market marked maker cooper carton stores stoned violent sports quarts handle bridle squire bolder golden facing purely crowns watches handy dials straps steal stole goal cold told sold bold hold rosy role grey great greet while whole write block slack brow brawn bezels hand strip scrap crowd brown diner river maker stone store'.split(' '));
const bones = (t) => t.replace(/[aeiouy]/g, '');
function near(a, b) { // true when one edit (a change, a missing or extra letter, two letters swapped) turns a into b
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++;
  const ra = a.slice(i), rb = b.slice(i);
  return ra.slice(1) === rb.slice(1) || ra.slice(1) === rb || ra === rb.slice(1) || (ra.length > 1 && rb.length > 1 && ra[0] === rb[1] && ra[1] === rb[0] && ra.slice(2) === rb.slice(2));
}
const he = (forms, to) => [new RegExp(`(?<![\\u0590-\\u05ff])[\u05d4\u05d1\u05dc]?(?:${forms})(?![\\u0590-\\u05ff])`, 'g'), ` ${to} `];
const HEBREW_PARTS = [
  he('הלוגו|לוגו', 'logo'), he('המחוגים|מחוגים', 'hands'), he('הכתר|כתר', 'crown'), he('הלוח|לוח השעון|לוח', 'dial'),
  he('זכוכית מינרלית', 'mineral crystal'), he('זכוכית ספיר', 'sapphire crystal'), he('זכוכית אקרילית|פרספקס', 'acrylic crystal'), he('ספרות רומיות|מספרים רומיים|ספרות רומיים', 'roman numerals'), he('ספרות ערביות|מספרים ערביים', 'arabic numerals'),
  he('סמני השעות|סימני השעות|סמני שעות|סימני שעות|סמנים|סימנים|אינדקסים', 'hour markers'), he('אבני אודם|אבני רובי|אודמים|אודם|רובי', 'rubies'), he('אבני ספיר|ספירים', 'sapphires'), he('אזמרגדים|אבני אזמרגד|אזמרגד', 'emeralds'),
  he('תלטש את|תלטש|ללטש את|ללטש|תבריק את', 'polish the'), he('תבריש את|תבריש|להבריש את', 'brush the'), he('תצפה את|תצפה|לצפות את|תצבע את|תצבע', 'coat the'), he('תחליף את|תחליף|להחליף את', 'change the'), he('תוסיף את|תוסיף|להוסיף', 'add'),
  he('במקום', 'instead of'), he('בלי|ללא', 'no'), he('תאריך|תאריכון', 'date'), he('מארז|גוף השעון', 'case'), he('לונטה|בזל', 'bezel'), he('אבזם', 'buckle'), he('זכוכית', 'glass'), he('גב', 'back'),
  he('שקוף|שקופה', 'transparent'), he('סגור|סגורה|אטום', 'solid'), he('פלדה|נירוסטה', 'steel'), he('ברונזה', 'bronze'), he('קרמי|קרמיקה', 'ceramic'), he('פלטינה', 'platinum'),
  he('מלוטש|מלוטשת|מבריק|מבריקה', 'polished'), he('מוברש|מוברשת', 'brushed'), he('מט', 'matte'), he('אדומה', 'red'), he('כתומה', 'orange'), he('רומיות|רומיים', 'roman'),
];
const HEBREW = [
  [/כמה (?:זה |השעון )?(?:עולה|יעלה)|מה המחיר/g, ' how much does it cost '], [/(^|\s)ו(?!רוד)(?=[\u0590-\u05ff]{2})/g, '$1 and '], ...HEBREW_PARTS,
  [/מחוגים|המחוגים|מחוג/g, ' hands '], [/סגול|סגולים/g, ' purple '], [/כחול|כחולים/g, ' blue '], [/אדום|אדומים/g, ' red '], [/לבן|לבנים|לבנה/g, ' white '], [/שחור|שחורים|שחורה/g, ' black '], [/ירוק|ירוקים|ירוקה/g, ' green '],
  [/צהוב|צהובים/g, ' yellow '], [/כתום|כתומים/g, ' orange '], [/ורוד|ורודים/g, ' pink '], [/זהב|מוזהב/g, ' gold '], [/כסף|כסוף/g, ' silver '], [/חום|חומה/g, ' brown '], [/רצועה|הרצועה/g, ' strap '], [/לוח השעון|הלוח|לוח|חוגה|החוגה/g, ' dial '],
  [/עבריות|עבריים|בעברית|עברית/g, ' hebrew '], [/מספרים|המספרים|ספרות/g, ' numbers '], [/אריות/g, ' lions '], [/אריה/g, ' lion '], [/כתר|הכתר/g, ' crown '], [/שעון|השעון/g, ' watch '], [/תעשה את|תעשה|תשנה את|תשנה|עשה/g, ' make the '], [/בצבע|צבע|ל־|ל-/g, ' '], [/יהלומים/g, ' diamonds '],
  [/קריסטלים|אבנים/g, ' crystals '], [/(?:תורידי|תוריד|להוריד|תסירי|תסיר|להסיר|הסירי|הסירו|הסר|הורד|מחק)(?: את)?/g, ' remove the '], [/גדול יותר/g, ' bigger '], [/קטן יותר/g, ' smaller '], [/שלד/g, ' skeleton '], [/עור/g, ' leather '], [/גומי/g, ' rubber '], [/טיטניום/g, ' titanium '],
  [/בהיר יותר/g, ' lighter '], [/כהה יותר/g, ' darker '], [/ואת|את|של|עם|על|ה(?= )/g, ' '],
];
/** The client's words with dictation slips, common misspellings and simple Hebrew put right. Returns { words, fixed: [[said, read]] }. */
// ---------- the client's own text is never an instruction ----------
const QUOTED = /"[^"]{1,80}"|\u201c[^\u201d]{1,80}\u201d|\u2018[^\u2019]{1,80}\u2019|(?<![\w])'[^']{1,80}'(?![\w])/g;
/**
 * Words inside quotation marks, and the words being engraved or printed, are text: "Gold 44 mm" on the back is neither gold nor a size.
 * They are swapped for a neutral token before any reader runs. `hide(s)` masks a sentence, `show(v)` puts the words back
 * in whatever a reader returns (strings, at any depth).
 */
export function maskSpoken(brief, texts = []) {
  const held = [];
  const token = (inner) => { let i = held.indexOf(inner); if (i < 0) i = held.push(inner) - 1; return `zq${String.fromCharCode(97 + (i % 26))}x`; };
  for (const m of String(brief ?? '').matchAll(QUOTED)) token(m[0].slice(1, -1));
  const loose = texts.map((t) => String(t ?? '').trim()).filter((t) => t.length > 1);
  const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const hide = (s) => {
    let out = String(s ?? '').replace(QUOTED, (m) => { const i = held.findIndex((h) => h.toLowerCase() === m.slice(1, -1).toLowerCase()); return i < 0 ? `"${token(m.slice(1, -1))}"` : `"${token(held[i])}"`; });
    for (const t of loose) out = out.replace(new RegExp(`(?<![\\w"])${esc(t)}(?![\\w"])`, 'gi'), () => `"${token(t)}"`);
    return out;
  };
  const one = (v) => v.replace(/zq([a-z])x/gi, (m, c) => { const inner = held[c.toLowerCase().charCodeAt(0) - 97]; return inner == null ? m : m === m.toUpperCase() && inner === inner.toLowerCase() ? inner.toUpperCase() : inner; });
  const show = (v) => (typeof v === 'string' ? one(v) : Array.isArray(v) ? v.map(show) : v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, show(x)])) : v);
  return { hide, show, any: held.length > 0 || loose.length > 0 };
}

// everyday slips too short or too scrambled for the near-word rule
const SLIPS = { mak: 'make', maek: 'make', dail: 'dial', dila: 'dial', bleu: 'blue', bule: 'blue', blu: 'blue', chnage: 'change', chagne: 'change', cahnge: 'change', rubbr: 'rubber', ruber: 'rubber', rubbre: 'rubber', starp: 'strap', srtap: 'strap', gren: 'green', grene: 'green', blak: 'black', balck: 'black', whit: 'white', wihte: 'white', sliver: 'silver', gol: 'gold', glod: 'gold', hadns: 'hands', hnads: 'hands', bezl: 'bezel', leathr: 'leather', lether: 'leather', remov: 'remove', biger: 'bigger', smaler: 'smaller', thiner: 'thinner', thiker: 'thicker', colr: 'colour', teh: 'the', hte: 'the', csae: 'case', caes: 'case', polsh: 'polish', plish: 'polish', poilsh: 'polish', brsh: 'brush', burhs: 'brush', glas: 'glass', galss: 'glass', markrs: 'markers', makers: 'markers', rubys: 'rubies', rubis: 'rubies', crwn: 'crown', bezle: 'bezel', bak: 'back', srtrap: 'strap' };
export function tidyWords(text) {
  // quoted words are the client's own text: never "corrected"
  const kept = []; let w = String(text ?? '').replace(QUOTED, (m) => `\u0001${kept.push(m) - 1}\u0001`);
  const fixed = [];
  if (/[\u0590-\u05ff]/.test(w)) { const before = w; for (const [re, to] of HEBREW) w = w.replace(re, to); w = w.replace(/[\u0590-\u05ff]+/g, ' ').replace(/\s+/g, ' ').trim(); if (w) fixed.push([before.trim(), w]); }
  w = w.replace(/\b[a-zA-Z]{3,}\b/g, (tok) => {
    const t = tok.toLowerCase();
    if (VOCAB.includes(t) || NOT_TYPOS.has(t)) return tok;
    let hit = null;
    if (!/[aeiouy]/.test(t)) hit = VOCAB.find((v) => bones(v) === t && v.length <= t.length + 3) ?? null; // "gld", "slvr", "wtch"
    else if (t.length >= 6) hit = VOCAB.find((v) => v[0] === t[0] && v.length >= 6 && near(t, v)) ?? [...SHORT_FIX].find((v) => v[0] === t[0] && near(t, v)) ?? null; // "skelaton", "titanum", "renove"
    else if (t.length === 5) hit = [...SHORT_FIX].find((v) => v[0] === t[0] && v.length >= 5 && near(t, v)) ?? null; // "bezle", "hnads", "crwn" is caught above

    else if (t === 'wach' || t === 'wacth' || t === 'watc') hit = 'watch';
    if (!hit && Object.hasOwn(SLIPS, t)) hit = SLIPS[t];
    else if (t === 'wnat' || t === 'wnt') hit = 'want';
    if (hit && hit !== t) { fixed.push([tok, hit]); return hit; }
    return tok;
  });
  return { words: w.replace(/\u0001(\d+)\u0001/g, (m, i) => kept[+i]), fixed };
}

// ---------- parts a colour can be meant for ----------
const PARTS = [
  ['tips', /\b(hand tips?|tips? of the hands|tips)\b/], ['secondsTint', /\b(seconds?[- ]hand|second hand|sweep hand)\b/], ['handLume', /\b(lume (in|on) the hands)\b/],
  ['handTint', /\bhands?\b/], ['markerTint', /\b(numerals?|numbers?|markers?|indices|index(es)?|hour marks?)\b/], ['lume', /\b(lume|glow|luminous)\b/], ['bezelTint', /\bbezel\b/], ['chapterTint', /\b(chapter ring|chapter|minute track|rehaut)\b/],
  ['crownTint', /\bcrown\b/], ['pusherTint', /\b(pushers?|buttons?)\b/], ['bridgeTint', /\b(bridges?|plates?)\b/], ['rotorTint', /\b(rotor|oscillating weight)\b/], ['stitchTint', /\b(stitch(ing|es)?|thread|seams?)\b/],
  ['liningTint', /\b(lining|underside of the strap|inside of the strap)\b/], ['buckleTint', /\b(buckle|clasp)\b/], ['accents', /\b(accents?|touch(es)?|highlights?|pops?|details|splash(es)?|hints?)\b/],
  ['stones', /\b(crystals|stones?|gems?|jewels?|diamonds?|rhinestones?)\b/], ['inlay', /\b(teeth|tooth|inlays?|studs?|fangs)\b/], ['case', /\b(case|watch|body|metal)\b/], ['dial', /\b(dial|face|background)\b/], ['strap', /\b(strap|band|bracelet|leather|rubber|nato)\b/],
];
const PART_ANY = new RegExp(PARTS.map(([, re]) => re.source).join('|'), 'g');
const partOf = (word) => PARTS.find(([, re]) => new RegExp(`^(?:${re.source})$`).test(word))?.[0] ?? null;
/** Which part a colour was said about: the one named right after it ("purple hands"), else the last one before it ("hands purple", "make the hands purple"). */
function partFor(c, prevEnd, words) {
  const after = c.after.match(/^\s*(?:colou?red |tone[d]? |-)?(?:[a-z-]+ ){0,2}?([a-z-]+(?: [a-z-]+){0,3})/);
  const nextSeg = c.after.split(/[,.;]| and | with | but /)[0];
  const a = [...nextSeg.matchAll(PART_ANY)][0];
  if (a && nextSeg.slice(0, a.index).trim().split(/\s+/).filter(Boolean).length <= 2) return partOf(a[0]);
  const before = words.slice(Math.max(prevEnd, c.index - 60), c.index);
  const seg = before.split(/[,.;]| and (?=[a-z ]*\b(?:the|a|an|my)\b)/).at(-1);
  const b = [...seg.matchAll(PART_ANY)].at(-1);
  void after;
  return b ? partOf(b[0]) : null;
}
const METAL_NAMES = /^(gold|rose gold|yellow gold|silver|steel|bronze|copper|black|grey|gray|gunmetal|platinum|titanium)$/;
const stoneColour = (c) => (/white|clear|ice/.test(c.name) && !/off|cream/.test(c.name) ? '#f4fbff' : c.hex);

// ---------- hosts ----------
const HOSTS = [
  ['flank', /\b(case[- ]?sides?|sides? of the (case|watch)|(the|its|both|each) sides?|on the side|flank|around the case|edge of the case|case band|case edge|round the case)\b/], ['bezel', /\bbezel\b/], ['lugs', /\blugs?\b/],
  ['crown', /\bcrown\b/], ['strap', /\b(strap|bracelet|band)\b/], ['markers', /\b(hour markers?|markers|hours|numbers|numerals|indices|at the hours|each hour)\b/], ['dial', /\b(dial|face)\b/], ['back', /\b(case ?back|back)\b/], ['rotor', /\brotor\b/], ['buckle', /\b(buckle|clasp)\b/],
];
const hostIn = (text, allowed) => HOSTS.find(([h, re]) => (!allowed || allowed.includes(h)) && re.test(text))?.[0] ?? null;

const STONE_WORD = /\b(crystals|rhinestones?|gem ?stones?|stones|gems|jewels|diamonds?|brilliants?|rubies|ruby|sapphires(?! (crystal|glass))|sapphire stones?|emeralds?|pearls?|opals?|amethysts?|topaz|garnets?|turquoise stones?|onyx|zirconias?|moissanites?|swarovski|strass|bling)\b/;
const CATALOGUE_STONE = /\b(diamonds?|brilliants?|rubies|ruby|sapphires?|stones|gems|jewels)\b/;
const SHAPES = [['teeth', /\b(teeth|tooth|fangs?|shark[- ]teeth)\b/], ['triangle', /\b(triangles?|spikes?|arrow ?heads?|chevrons?)\b/], ['stud', /\b(studs?|rivets?|pyramids?)\b/], ['scallop', /\b(scallops?|scalloped|half[- ]moons?)\b/],
  ['dot', /\b(dots?|spots?|polka)\b/], ['bar', /\b(bars?|dashes|slots?)\b/], ['square', /\b(squares?|checker\w*|blocks)\b/], ['diamond', /\b(lozenges?|rhomb\w*|diamond[- ]shapes?)\b/]];
const INLAY_WORD = /\b(inlays?|inlaid|insets?|applied shapes?|appliques?)\b/;
const MATERIAL = /\b(enamel|ceramic|mother[- ]of[- ]pearl|pearl|gold|silver|steel|platinum|bronze|copper|brass|lume|luminous|lacquer|wood|carbon|rubber|onyx|turquoise|lapis|malachite|jade|coral|opal|marble|bone)\b/;
const REMOVE = /\b(re[mn]o[vb]e|remvoe|rmove|remov|romove|removw|delete|delet|erase|drop|lose|hide|take (?:off|away|out)|get rid of|strip|clear|wipe)\b/; // with the usual slips of the finger
const ART_WORD = /\b(drawing|picture|image|illustration|figure|emblem|motif|symbol|engraving|silhouette|artwork|painting|sketch|icon|outline|relief|portrait)s?\b/;
const SURE_FIGURES = ['lion', 'lion-head', 'lion-rampant', 'eagle', 'horse', 'wolf', 'bear', 'dragon', 'skull', 'anchor', 'hamsa', 'menorah', 'starofdavid', 'pomegranate', 'olive', 'crescent'];
const NUM_WORDS = { 30: ['thirty'], 50: ['fifty'], 100: ['hundred', 'one hundred', 'a hundred'], 200: ['two hundred'], 300: ['three hundred'], 500: ['five hundred'], 600: ['six hundred'], 1000: ['thousand', 'one thousand', 'a thousand'] };

/** Which printed line a few words mean, matched loosely against what this watch really carries: an id from details.js TEXT_IDS, or null. */
export function textMeant(piece, d) {
  const p = piece.toLowerCase().replace(/["“”'’]/g, '').replace(/\b(the|word|words|text|line|writing|printed|print|lettering|that says|saying|figure|rating|mark)\b/g, ' ').replace(/\s+/g, ' ').trim();
  if (!p) return null;
  const std = standardTexts(d, CALIBERS[d.caliber]), wr = d.waterResistance;
  const back = /\b(back|case ?back|rear)\b/.test(piece);
  if (/\b(automatic|quartz|hand[- ]?wound|hand[- ]?winding|mechanical|movement( name| type)?)\b/.test(p)) return back ? 'backCalibre' : 'dialMovement';
  if (new RegExp(`\\b${wr} ?(m|meters?|metres?|atm|bar)?\\b`).test(p) || /\b(water[- ]?resist\w*|depth|water rating|wr|atm|bar)\b/.test(p) || /\b\d+ ?(m|meters?|metres?)\b/.test(p)) return back ? 'backWater' : 'dialWater';
  if ((NUM_WORDS[wr] ?? []).some((n) => p.includes(n))) return back ? 'backWater' : 'dialWater';
  // mis-heard dictation: "Honda m" for "hundred m": one odd word and a unit, or the bones of the number
  const m = p.match(/^([a-z]+)\s+(m|em|meters?|metres?)$/);
  if (m && (std.dialWater || back)) return back ? 'backWater' : 'dialWater';
  if ((NUM_WORDS[wr] ?? []).some((n) => { const a = bones(n.split(' ').at(-1)), b = bones(p.split(' ')[0]); return b.length >= 3 && (a.startsWith(b) || b.startsWith(a)); })) return back ? 'backWater' : 'dialWater';
  if (/\b(steel|gold|titanium|bronze|metal|material|ceramic|carbon|platinum|316l|904l)\b/.test(p) && (back || !/dial/.test(piece))) return 'backMetal';
  if (CALIBERS[d.caliber].name.toLowerCase().split(/\s+/).some((t) => t.length > 2 && p.includes(t)) || /\b(calib(re|er))\b/.test(p)) return 'backCalibre';
  return null;
}

/**
 * Read the free-design wishes in one message.
 * Returns null when there is none, else { patch, rest, briefRest, did, shorts, notes, ask, dislike, last }:
 *   patch: design fields to set; rest: the words left for the other readers; did: the one-line answer, from the engine's result;
 *   ask: { message, short, options: [{ name, concept, patch }] } when one thing must be chosen (WHERE the stones go), all options drawn.
 */
function flexWishOne({ brief, words: given, base, current = true, last = null }) {
  let words = ` ${String(given ?? '').toLowerCase().replace(/[“”]/g, '"').replace(/[’]/g, "'")} `;
  // a removal said with the verb split or at the end is the same removal: "take the quartz off", "get the 100 m off the dial", "quartz off", "no need for the quartz word"
  words = words
    .replace(/\b(?:take|get|pull|peel|rub|scrape) ((?:the |that |this |my )?[a-z0-9 .'-]{1,40}?) (?:off|away|out)(?: (?:of |from )?(?:the |my )?(dial|face|back|case ?back|watch))?(?=[\s.,;!]|$)/g, (m, x, where) => `remove ${x}${where && !/watch/.test(where) ? ` on the ${where}` : ''}`)
    .replace(/\b(?:(?:there is |i have |i see |we have )?no need (?:for|of)|i (?:do not|don'?t) need|lose|ditch|kill|scrap|skip) ((?:the |that |this )?[a-z0-9 .'-]{1,40}?)(?=[.,;!]|\s*$)/g, (m, x) => `remove ${x}`)
    .replace(/^(\s*(?:the |that )?[a-z0-9 .'-]{1,24}?) (?:off|away|gone|out)(?: please)?\s*$/, (m, x) => (/\b(turn|switch|power|day|far|go|went|come|far|log|sign)\b/.test(x) ? m : ` remove ${x} `));
  const original = words;
  const patch = {}, shorts = [], notes = [], dids = [];
  let ask = null, dislike = null, figureSaid = null, lastField = null;
  const take = (re) => { words = words.replace(re, (m) => ' '.repeat(m.length)); };
  const takeSpan = (i, n) => { words = `${words.slice(0, i)}${' '.repeat(n)}${words.slice(i + n)}`; };
  const details = readDetails(base.details);
  let touched = false;
  const x0 = derive(base);
  const A = x0.dialD / 2;

  // ----- 0. take a detail away: "remove the teeth", "no more crystals" -----
  if (details.length && (REMOVE.test(words) || /\b(no more|without the|no)\b/.test(words))) {
    const gone = [];
    for (let i = details.length - 1; i >= 0; i--) {
      const m = details[i];
      const named = m.kind === 'stones' ? STONE_WORD : m.kind === 'inlay' ? new RegExp(`${INLAY_WORD.source}|${SHAPES.find(([s]) => s === m.shape)?.[1].source ?? 'inlays?'}`) : m.kind === 'figure' ? new RegExp(`${ART_WORD.source}|${m.figure === 'custom' ? 'drawing' : FIGURES[m.figure].name.split(/[ ,]/)[0].toLowerCase()}s?\\b`) : m.kind === 'sector' ? /\b(colou?r blocks?|blocks?|sectors?|segments?)\b/ : m.kind === 'stripe' ? /\bstripes?\b/ : m.kind === 'custom' ? /\b(custom|label|note)\b/ : /\b(text|words)\b/;
      const hit = words.match(new RegExp(`(?:${REMOVE.source}|\\bno more|\\bwithout the|\\bno)\\b[^.;]{0,30}?(?:${named.source})`));
      if (hit) { gone.push(describeDetail({ ...m, n: 0 })); details.splice(i, 1); take(new RegExp(esc(hit[0]))); touched = true; }
    }
    if (gone.length) dids.push(`Removed: ${list(gone)}.`);
  }

  // ----- 1. the printed texts: remove, reword, put back -----
  {
    const printed = textsOf(base), texts = readTexts(base.texts);
    const removed = [], absent = [], reworded = [], back = [];
    const textObj = /\b(text|texts|writing|words?|lettering|letters|print(ing)?|inscriptions?)\b/;
    const swap = words.match(/\b(?:change|replace|swap|reword)\s+(?:the\s+)?(.{2,40}?)\s+(?:to|with|for|into|by)\s+["']?([^"'.;]{1,30}?)["']?\s*(?:[.;]|$)/);
    if (swap && textMeant(swap[1], base) && !/\b(strap|dial|hands?|case|crown|bezel|movement)\b/.test(swap[2])) {
      const id = textMeant(swap[1], base), at = original.indexOf(swap[2]), said = at >= 0 ? String(brief ?? '').slice(Math.max(0, at - 1), at - 1 + swap[2].length) : swap[2];
      const text = (said.toLowerCase() === swap[2] ? said : swap[2]).trim();
      if (printed.some((t) => t.id === id)) { texts[id] = /[a-z]/.test(text) && text === text.toLowerCase() ? text.toUpperCase() : text; reworded.push(`${TEXT_LABEL[id]} now reads “${texts[id]}”`); } else absent.push(TEXT_LABEL[id]);
      take(new RegExp(esc(swap[0])));
    }
    const restore = words.match(/\b(?:put|bring|add|restore|show)\b[^.;]{0,40}?\bback\b[^.;]{0,30}|\b(?:restore)\b[^.;]{0,40}/);
    if (restore) {
      const what = restore[0].replace(/\bback\b(?! of)/g, ' ');
      const ids = /\b(all|everything|text|writing|words)\b/.test(what) && !textMeant(what, base) ? Object.keys(texts) : [textMeant(what, base), textMeant(what, base)?.replace('dial', 'back')].filter(Boolean);
      for (const id of ids) if (Object.hasOwn(texts, id)) { delete texts[id]; back.push(TEXT_LABEL[id]); }
      if (back.length) take(new RegExp(esc(restore[0])));
    }
    const rm = words.match(new RegExp(`(?:${REMOVE.source}|\\b(?:no|without|don'?t (?:want|show|print|write|need))\\b)([^.;]{1,90})`));
    if (rm) {
      const obj = rm[2] ?? rm.at(-1), softVerb = !REMOVE.test(rm[0]);
      const onBack = /\b(back|case ?back)\b/.test(obj), all = /\b(all|every|any|everything)\b/.test(obj) && textObj.test(obj);
      const pieces = obj.replace(/\b(from|on|off|of) (the |my )?(dial|face|watch|back|case ?back)\b/g, ' ').replace(/\bdon'?t replace.*$|\b(and )?(do not|don'?t|never) (replace|put|add).*$|\bnothing (else|instead|in (its|their) place).*$/, ' ').split(/,| and | & | \+ |\bas well as\b|\bplus\b/).map((p) => p.trim()).filter(Boolean);
      const ids = new Set(), hitPieces = [];
      if (all || (textObj.test(obj) && !pieces.some((p) => textMeant(p, base)))) { if (!softVerb || textObj.test(obj)) for (const t of printed) if (onBack ? t.id.startsWith('back') : t.id.startsWith('dial')) ids.add(t.id); if (!ids.size && textObj.test(obj)) absent.push(onBack ? 'any standard text on the back' : 'any text on the dial'); }
      else for (const p of pieces) {
        // "no quartz" is about the movement; "remove the quartz", "no quartz text", "without the 100 m" are about the print
        const id = textMeant(onBack ? `${p} back` : p, base);
        if (!id) continue;
        if (softVerb && !textObj.test(obj) && id.endsWith('Movement')) continue;
        if (softVerb && !textObj.test(obj) && !/\b\d+ ?m\b|\bm\b/.test(p)) continue;
        ids.add(id); hitPieces.push(p);
      }
      for (const id of ids) {
        const t = printed.find((q) => q.id === id);
        if (!t) { absent.push(TEXT_LABEL[id]); continue; }
        if (t.removed) { absent.push(`${TEXT_LABEL[id]} (already removed)`); continue; }
        texts[id] = ''; removed.push(`${t.text}`);
      }
      // only the words about the print are used up: "remove the date and the word automatic" still removes the date
      if (ids.size || absent.length) {
        if (!hitPieces.length || hitPieces.length === pieces.length) take(new RegExp(esc(rm[0])));
        else { for (const p of hitPieces) take(new RegExp(esc(p))); take(/\b(and )?(do not|don'?t|never) (replace|put|add)[^.;]*|\bnothing (else|instead|in (its|their) place)[^.;]*/); }
      }
    }
    if (removed.length || reworded.length || back.length) {
      patch.texts = Object.keys(texts).length ? JSON.stringify(texts) : '';
      if (removed.length) dids.push(`Removed: ${list(removed)}. Nothing is put in ${removed.length > 1 ? 'their' : 'its'} place.`);
      if (reworded.length) dids.push(`Done: ${list(reworded)}.`);
      if (back.length) dids.push(`Back as standard: ${list(back)}.`);
    }
    if (absent.length) { const now = textsOf(base).filter((t) => t.text).map((t) => `“${t.text}”`); shorts.push(`Your watch does not carry ${list(absent)}${now.length ? `; what it prints is ${list(now)}` : '; it prints no standard text there'}.`); }
  }

  // ----- 2. figures: as the hour markers, as a drawing on the dial, the back, the bezel, the rotor -----
  {
    const fig = figureIn(words);
    const markerWord = '(?:numbers?|numerals?|markers?|indices|index(?:es)?|hours?|hour markers?|digits?)';
    const said = fig ? esc(fig.said) : null;
    const asMarkers = fig && (new RegExp(`\\b${markerWord}\\s+(?:all |each |every )?(?:a |an |little |small |tiny )*${said}`).test(words) || new RegExp(`\\b${markerWord}\\b[^.;]{0,40}\\b(?:to be|be|as|are|is|like|shaped like|in the shape of|into|with|replaced (?:by|with)|become|of|made of)\\b[^.;]{0,16}${said}`).test(words)
      || new RegExp(`${said}[^.;]{0,24}\\b(?:as|for|instead of|in place of|replac\\w+|at)\\b[^.;]{0,16}\\b(?:the |each |every )?${markerWord}\\b`).test(words) || new RegExp(`${said} ${markerWord}\\b`).test(words));
    const artCtx = words.match(new RegExp(`${ART_WORD.source}[^.;]{0,6}\\b(?:of|with|showing)\\b\\s+(?:a |an |the |my |some |two |three )?([a-z' -]{2,40}?)(?=\\s+(?:on|in|at|for|that|which|across|over|to|as|and)\\b|[.;,]|\\s*$)`));
    const placed = fig && new RegExp(`${said}[^.;]{0,30}\\b(?:on|in|across|onto|over)\\b (?:the |my )?(?:whole |entire |centre of the |center of the |middle of the )?(?:dial|face|back|case ?back|bezel|rotor)\\b|\\b(?:dial|face|back|case ?back|bezel|rotor)\\b[^.;]{0,24}\\b(?:with|to have|has|have|showing|shows|gets?)\\b[^.;]{0,20}${said}|\\b(?:engrave|draw|paint|print|emboss|stamp|carve)\\b[^.;]{0,16}${said}`).test(words);
    const sure = fig && fig.exact && SURE_FIGURES.includes(fig.id);
    // a making verb before the figure ("engrave a tree on the back") is a drawing wish even for an everyday word
    const madeVerb = fig && new RegExp(`\\b(?:engrave|draw|paint|emboss|stamp|carve)\\b[^.;]{0,16}${said}`).test(words);
    const wantsArt = Boolean(artCtx) || (placed && (sure || madeVerb || ART_WORD.test(words)));
    const question = /\b(change|move|make|turn|put|resize|shrink|enlarge)\b[^.;]{0,20}\b(the |my )?(lions?|figure|drawing|emblem|picture|artwork)\b/.test(words);
    const existing = details.findIndex((m) => m.kind === 'figure');
    if (fig && (asMarkers || (wantsArt && (fig.exact || artCtx)))) {
      const technique = /\b(print(ed)?|pad[- ]print)\b/.test(words) ? 'printed' : /\b(enamel|paint(ed|ing)?|miniature)\b/.test(words) ? 'enamel' : /\b(cut[- ]?out|pierced|open[- ]?work(ed)?|sawn)\b/.test(words) ? 'cutout' : /\b(engrav\w+|etched|carved)\b/.test(words) ? 'engraved' : /\b(applied|relief|raised|3d|sculpt\w+)\b/.test(words) ? 'applied' : null;
      const treatment = /\b(line|outline[d]?|line[- ]?art|contour|fine line)\b/.test(words) ? 'line' : /\b(filled|solid|silhouette|relief)\b/.test(words) ? 'relief' : null;
      const colour = coloursIn(words).find((c) => new RegExp(`^\\s*(?:[a-z-]+ )?${said}`).test(c.after) || new RegExp(`${said}[^.;,]{0,12}\\bin\\s*$`).test(c.before));
      const host = asMarkers ? 'markers' : hostIn(words, ['back', 'bezel', 'rotor']) ?? 'dial';
      const m = { kind: 'figure', host, figure: fig.id, subject: fig.exact ? '' : fig.said, technique: technique ?? (host === 'dial' || host === 'markers' ? 'applied' : 'engraved'), treatment: treatment ?? 'relief', colour: colour?.hex ?? '' };
      if (asMarkers) m.where = /\b(12,? ?3,? ?6 (and |& )?9|quarters?|cardinal|four (points|hours))\b/.test(words) ? 'quarters' : /\b(only |just )?at (the )?(12|twelve)\b|\b(12|twelve) o.?clock\b/.test(words) ? 'twelve' : 'all';
      if (host === 'dial') {
        const whole = /\b(fits? the (overall|whole|entire) (watch|dial)|whole dial|entire dial|full[- ]dial|across the (whole |entire )?dial|fill\w* the dial|big|large|huge|all over|overall)\b/.test(words);
        const small = /\b(small|little|tiny|discreet|subtle|emblem|logo[- ]size)\b/.test(words);
        if (whole) { m.size = Math.round(A * 1.5 * 10) / 10; if (!technique) m.technique = 'engraved'; }
        else if (small) m.size = Math.round(A * 0.36 * 10) / 10;
        const hr = words.match(/\bat (\d{1,2})(?: o.?clock)?\b/);
        const r = A * 0.48;
        if (hr && Number(hr[1]) >= 1 && Number(hr[1]) <= 12) { m.x = Math.round(r * Math.sin((Number(hr[1]) * Math.PI) / 6) * 10) / 10; m.y = Math.round(-r * Math.cos((Number(hr[1]) * Math.PI) / 6) * 10) / 10; }
        else if (/\b(top|upper|above the cent(re|er)|under 12|below 12)\b/.test(words)) m.y = -Math.round(r * 10) / 10;
        else if (/\b(bottom|lower|below the cent(re|er)|above 6|over 6)\b/.test(words)) m.y = Math.round(r * 10) / 10;
        else if (/\bleft\b/.test(words)) m.x = -Math.round(r * 10) / 10;
        else if (/\bright\b/.test(words)) m.x = Math.round(r * 10) / 10;
        else if (!whole && small) m.y = -Math.round(r * 10) / 10;
      }
      // one figure per host: asking again replaces it
      const at = details.findIndex((q) => q.kind === 'figure' && q.host === host);
      if (at >= 0) details[at] = m; else details.push(m);
      if (asMarkers) patch.markers = base.markers === 'none' ? 'none' : base.markers;
      touched = true; figureSaid = { fig, host, m };
      take(new RegExp(`${ART_WORD.source}[^.;]{0,6}\\b(?:of|with|showing)\\b`)); take(new RegExp(said, 'g')); take(new RegExp(`\\b${markerWord}\\b`, 'g')); take(/\b(whole|entire|overall|big|large|huge|small|little|tiny|top|bottom|upper|lower|left|right|engrav\w+|applied|relief|raised|printed|painted|outline[d]?|filled)\b/g); take(/\bat \d{1,2}( o.?clock)?\b/g); take(/\b(on|in|across) (the |my )?(dial|face|back|case ?back|bezel|rotor)\b/g);
      if (colour) takeSpan(colour.index, colour.len);
    } else if (artCtx && !fig) {
      // a subject the library does not hold: it is marked on the drawing where it goes, never swapped for something else
      const subject = artCtx.at(-1).trim(), host = hostIn(words, ['back', 'bezel', 'rotor', 'dial']) ?? 'dial';
      details.push({ kind: 'custom', host, text: `drawing of ${subject}`.slice(0, 80) });
      touched = true; figureSaid = { custom: subject, host };
      take(new RegExp(esc(artCtx[0]))); take(/\b(on|in|across) (the |my )?(dial|face|back|case ?back|bezel|rotor)\b/g);
    } else if (existing >= 0 && question && !fig) {
      const m = { ...details[existing] };
      if (/\b(bigger|larger|enlarge)\b/.test(words)) m.size = Math.round(((m.size || A * 0.62) * 1.3) * 10) / 10;
      if (/\b(smaller|shrink)\b/.test(words)) m.size = Math.round(((m.size || A * 0.62) * 0.75) * 10) / 10;
      if (/\b(whole dial|full[- ]dial|fill)\b/.test(words)) m.size = Math.round(A * 1.5 * 10) / 10;
      if (JSON.stringify(m) !== JSON.stringify(details[existing])) { details[existing] = m; touched = true; take(/\b(bigger|larger|enlarge|smaller|shrink|whole dial|full[- ]dial|fill\w*)\b/g); take(/\b(lions?|figure|drawing|emblem|picture|artwork)\b/g); }
    }
  }

  // ----- 3. stones, anywhere, in any colours and pattern -----
  const colours = () => coloursIn(words);
  {
    const stoneAt = details.findLastIndex((m) => m.kind === 'stones');
    const word = words.match(STONE_WORD);
    const pattern = /\bone ([a-z ]{2,20}?),? (?:and |then )?one [a-z]/.test(words) || /\b(alternat\w+|every other)\b/.test(words) ? 'alternate' : /\b(rainbow|multi[- ]?colou?r(ed)?|every colou?r|all (the )?colou?rs)\b/.test(words) ? 'rainbow' : /\b(gradient|fade|fading|ombre|graded|graduat\w+)\b/.test(words) ? 'gradient' : /\bevery (second|third|fourth|fifth|\d+)(st|nd|rd|th)?\b/.test(words) ? 'nth' : null;
    const answered = !word && last?.pending === 'stones' && Boolean(hostIn(words, ['flank', 'bezel', 'lugs', 'crown', 'strap', 'markers', 'dial'])) && words.trim().split(/\s+/).length <= 8; // "around the bezel", said in answer to WHERE
    const bare = answered || !word && (stoneAt >= 0 || last?.pending === 'stones') && pattern && !/\b(hands?|dial|strap|markers?|numerals?|case)\b/.test(words) && !details.some((m) => m.kind === 'inlay' && SHAPES.some(([, re]) => re.test(words)));
    const hostSaid = word || bare ? hostIn(words, ['flank', 'bezel', 'lugs', 'crown', 'strap', 'markers', 'dial']) : null;
    const cs = word || bare ? colours().filter((c) => { const p = partFor(c, 0, words); return !p || p === 'stones' || p === (hostSaid === 'bezel' ? 'bezelTint' : '') || /^\s*(one|ones|crystals?|stones?)?\b/.test(c.after) && (p === 'stones' || p == null); }) : [];
    const catalogueOn = base.gem !== 'none' && (base.bezel === 'gemset' || base.gemSetting !== 'bezel');
    const negated = word && new RegExp(`\\b(no|without|remove|drop|lose)\\b[^.,;]{0,20}${word[0]}`).test(words);
    const mine = !negated && (bare || (word && (!CATALOGUE_STONE.test(word[0]) || pattern || cs.length || stoneAt >= 0 || ['flank', 'lugs', 'crown', 'strap', 'markers'].includes(hostSaid) || (hostSaid === 'dial' && !/\bpav/.test(words)) || /\b(princess|baguette|\d+(\.\d+)? ?mm)\b/.test(words))));
    if (mine) {
      const uniq = [...new Map(cs.map((c) => [stoneColour(c), c])).values()];
      const cut = /\bbaguettes?\b/.test(words) ? 'baguette' : /\b(princess|square[- ]cut|squares?)\b/.test(words) ? 'princess' : /\b(round|brilliant)\b/.test(words) ? 'round' : null;
      const size = words.match(/\b(\d(?:\.\d+)?)\s*mm\b/), count = words.match(/\b(\d{1,3})\s+(?:[a-z]+ )?(?:crystals|stones|gems|diamonds|rubies|sapphires|emeralds|pearls)\b/);
      const named = word && !/^(crystals|stones|gems|jewels|bling)$/.test(word[0]) ? stoneOf(word[0]).name : null;
      const set = (m) => {
        if (named) m.material = named; else if (word && /crystal|rhinestone|swarovski|strass/.test(word[0])) m.material = 'glass crystal';
        if (cut) m.cut = cut; if (size) m.size = Number(size[1]); if (count) m.count = Number(count[1]);
        if (uniq.length) { m.colour = stoneColour(uniq[0]); m.colour2 = uniq[1] ? stoneColour(uniq[1]) : m.colour2 ?? ''; m.colours = uniq.length > 2 ? uniq.map(stoneColour) : []; }
        else if (named && !m.colour) m.colour = stoneOf(named).colour;
        if (pattern === 'nth') { const n = words.match(/\bevery (second|third|fourth|fifth|\d+)/)[1]; m.nth = { second: 2, third: 3, fourth: 4, fifth: 5 }[n] ?? Number(n); }
        m.pattern = pattern ?? (uniq.length > 2 ? 'sequence' : uniq.length === 2 ? 'alternate' : uniq.length === 1 && m.pattern !== 'rainbow' ? 'solid' : m.pattern ?? 'solid');
        if (m.pattern === 'gradient' && !m.colour2) m.colour2 = '#f4fbff';
        return m;
      };
      const fresh = () => set({ kind: 'stones', host: 'bezel', material: 'glass crystal', cut: 'round', colour: '', pattern: 'solid' });
      const target = hostSaid ? details.findIndex((m) => m.kind === 'stones' && m.host === hostSaid) : stoneAt;
      if (target >= 0) { details[target] = set({ ...details[target] }); touched = true; }
      else if (hostSaid) { details.push({ ...fresh(), host: hostSaid }); touched = true; }
      else if (catalogueOn) {
        // the catalogue's stones become a free run in the same place, so they can take any colours
        const host = base.gemSetting === 'indices' ? 'markers' : base.gemSetting === 'pave' ? 'dial' : 'bezel';
        details.push({ ...set({ kind: 'stones', host, material: GEMS[base.gem].name.toLowerCase(), cut: 'round', colour: GEMS[base.gem].color, pattern: 'solid', size: host === 'bezel' ? base.gemSize : 0 }) }); patch.gem = 'none'; touched = true;
      } else if (pattern || uniq.length || last?.pending === 'stones' || !current) {
        // colours were given but no place: the bezel is where a ring of stones is most at home, and the reply says so
        details.push(fresh()); touched = true; shorts.push('I set them around the bezel; say “on the case side”, “at the hours” or “on the lugs” to move them.');
      } else {
        const m = fresh();
        ask = { pending: 'stones', message: 'Where should the crystals go? Stones can be set in many places on a watch; the three most at home are drawn at the side: around the bezel, at the hours, and around the case side. Pick one, or name another place (the lugs, the crown, the strap, the dial).',
          short: ['Where should the crystals go? Three places are drawn at the side: the bezel, the hours, the case side.', 'Pick one, or tell me another place.'],
          options: [['Crystals around the bezel', 'A full ring of crystals set into the bezel.', { ...m, host: 'bezel' }], ['Crystals at the hours', 'One crystal at each hour in place of the markers.', { ...m, host: 'markers' }], ['Crystals around the case side', 'A band of crystals set into the side of the case.', { ...m, host: 'flank' }]]
            .map(([name, concept, d]) => ({ name, concept, patch: { details: writeDetails([...details, d]) } })),
          suggestions: ['Around the bezel', 'At the hours', 'On the case side'] };
      }
      if (word) take(new RegExp(`\\b(?:put on|add|set|with|some|the|want|make|turn)?\\s*${esc(word[0])}`));
      for (const c of cs) takeSpan(c.index, c.len);
      take(/\b(one|ones|alternat\w+|every other|rainbow|multi[- ]?colou?r(ed)?|gradient|fade|ombre|princess|baguettes?|every (second|third|fourth|fifth|\d+)(st|nd|rd|th)?)\b/g); take(/\b\d(\.\d+)?\s*mm\b/g);
      if (hostSaid) take(HOSTS.find(([h]) => h === hostSaid)[1]);
    }
  }

  // ----- 4. inlays and applied shapes -----
  {
    const shape = SHAPES.find(([, re]) => re.test(words));
    const inlayWord = INLAY_WORD.test(words);
    const hostSaid = hostIn(words, ['flank', 'bezel', 'lugs', 'crown', 'strap', 'dial', 'markers']);
    const at = details.findLastIndex((m) => m.kind === 'inlay');
    const strong = shape && ['teeth', 'triangle', 'stud', 'scallop'].includes(shape[0]);
    if (!ask && (inlayWord || strong || (shape && hostSaid && ['flank', 'bezel', 'lugs', 'crown'].includes(hostSaid) && !/\bmarkers?\b/.test(words)))) {
      const cs = colours().filter((c) => { const p = partFor(c, 0, words); return !p || p === 'inlay' || p === 'case' || /stuff|ones?|things?|shapes?/.test(c.after.split(/[,.;]/)[0]); });
      const uniq = [...new Map(cs.map((c) => [c.hex, c])).values()];
      const material = words.match(MATERIAL)?.[0], size = words.match(/\b(\d(?:\.\d+)?)\s*mm\b/), count = words.match(/\b(\d{1,3})\s+(?:[a-z-]+ ){0,2}?(?:teeth|inlays|studs|dots|bars|triangles|scallops|squares|lozenges|spikes)\b/);
      const pattern = /\b(alternat\w+|every other)\b|\bone [a-z ]{2,20}?,? (and |then )?one\b/.test(words) ? 'alternate' : /\brainbow|multi[- ]?colou?r/.test(words) ? 'rainbow' : /\bgradient|fade|ombre/.test(words) ? 'gradient' : null;
      const set = (m) => {
        if (shape) m.shape = shape[0]; if (material) m.material = material; if (size) m.size = Number(size[1]); if (count) m.count = Number(count[1]);
        if (uniq.length) { m.colour = uniq[0].hex; m.colour2 = uniq[1]?.hex ?? m.colour2 ?? ''; m.colours = uniq.length > 2 ? uniq.map((c) => c.hex) : []; }
        m.pattern = pattern ?? (uniq.length > 2 ? 'sequence' : uniq.length === 2 ? 'alternate' : m.pattern ?? 'solid');
        return m;
      };
      const target = hostSaid ? details.findIndex((m) => m.kind === 'inlay' && m.host === hostSaid) : at;
      const fresh = set({ kind: 'inlay', host: hostSaid ?? 'flank', shape: 'teeth', material: 'enamel', colour: '#f6f5f0', pattern: 'solid' });
      if (target >= 0) details[target] = set({ ...details[target] });
      else { details.push(fresh); if (!hostSaid) shorts.push('I set them around the case side; say “on the bezel” or “on the lugs” to move them.'); }
      touched = true;
      for (const c of cs) takeSpan(c.index, c.len);
      if (shape) take(new RegExp(shape[1].source, 'g')); take(new RegExp(INLAY_WORD.source, 'g')); take(/\b(like|stuff|shaped|tooth-shaped|things?)\b/g); take(/\b\d(\.\d+)?\s*mm\b/g); if (material) take(new RegExp(`\\b${esc(material)}\\b`));
      if (hostSaid) take(HOSTS.find(([h]) => h === hostSaid)[1]);
    }
  }

  // ----- 5. any colour on any part -----
  {
    // the part's own word is taken with its colour only when nothing else in the sentence is about that part ("gold breguet hands" keeps "breguet hands")
    const partWordFree = (part, c) => {
      const pw = PARTS.find(([p]) => p === part)?.[1];
      if (!pw) return false;
      const m = c.after.match(pw), between = m ? c.after.slice(0, m.index).trim() : '';
      if (between && !/^(colou?red|coloured|tone|toned|the|for the|on the)$/.test(between) && !/[,.;]/.test(between) && between.split(/\s+/).length <= 2) return false;
      return !new RegExp(`(?:${pw.source})[^.;,]{0,14}\\b(style|shape|longer|shorter|bigger|smaller|sword|leaf|baton|dauphine|onion|guards?)\\b`).test(words);
    };
    let prevEnd = 0;
    const tint = (field, hex) => { patch[field] = hex; };
    const found = colours();
    const named = [];
    // "take the purple off the hands", "remove the colour from the crown": the part goes back to its catalogue colour
    if (REMOVE.test(words) && (found.length || /\b(colou?rs?|tint|paint|lacquer)\b/.test(words))) {
      for (const [part, re] of PARTS) {
        const field = TINT_FIELDS.includes(part) ? part : part === 'tips' ? 'handTipTint' : part === 'case' ? 'caseTint' : null;
        if (!field || !base[field] || !re.test(words) || patch[field] !== undefined) continue;
        patch[field] = ''; named.push(`the ${TINTS[field].part} ${/s$/.test(TINTS[field].part) ? 'are' : 'is'} back to the catalogue colour`);
        take(new RegExp(REMOVE.source)); take(new RegExp(re.source)); take(/\b(colou?rs?|tint|paint|lacquer|from|off|on|the)\b/g); for (const c of found) takeSpan(c.index, c.len);
        found.length = 0; break;
      }
    }
    for (const c of found) {
      const part = partFor(c, prevEnd, words);
      prevEnd = c.index + c.len;
      if (!part || part === 'dial' || part === 'strap' || part === 'stones' || part === 'inlay') {
        // "the colour of the sea at night" is a colour for the part named, never a kind of watch
        if (/\b(sea|ocean|night|sky|forest|desert|sunset|fire|blood|snow)\b/.test(words.slice(c.index, c.index + c.len + 12))) {
          const hex = /\bat night\b|\bnight\b/.test(words.slice(c.index, c.index + c.len + 16)) ? darker(c.hex, 0.2) : c.hex;
          const field = part === 'strap' ? 'strapColor' : 'dialColor';
          patch[field] = hex; named.push(`the ${field === 'dialColor' ? 'dial' : 'strap'} is ${nameOf(hex)}`); takeSpan(c.index, c.len); take(/\b(at )?night\b/); take(/\b(dial|face|strap)\b/);
        }
        continue;
      }
      const catalogue = { handTint: 'handColor', markerTint: 'markerColor', chapterTint: 'chapterColor', bridgeTint: 'bridgeColor' }[part];
      if (catalogue && TONES[catalogue]) {
        // a colour the catalogue holds exactly is the catalogue's own (blued steel, gilt); any other is drawn as said
        const stock = ({ silver: ['silver', 'rhodium'], steel: ['silver', 'rhodium'], gold: ['gold', 'gilt'], gilt: ['gold', 'gilt'], black: ['black'], white: ['white'], blue: ['blued', 'blue'], rose: ['rose'], 'rose gold': ['rose'] }[c.name] ?? []).find((k) => Object.hasOwn(OPTIONS[catalogue] ?? {}, k));
        if (stock) { patch[catalogue] = stock; patch[part] = ''; named.push(`the ${TINTS[part].part} are ${OPTIONS[catalogue][stock].toLowerCase()}`); takeSpan(c.index, c.len); if (partWordFree(part, c)) take(new RegExp(PARTS.find(([q]) => q === part)[1].source)); continue; }
      }
      if (part === 'case') {
        if (METAL_NAMES.test(c.name) || /^\s*-?\s*gold\b/.test(c.after)) continue;
        // "a blue steel watch" is a steel watch with blue on it (the dial), not a blue-coated case: a named metal keeps the case that metal
        if (!/\b(case|coat\w*|cerakote|pvd|lacquer\w*|paint\w*|anodi[sz]\w*)\b/.test(words) && /\b(steel|titanium|gold|bronze|platinum|silver|brass|carbon|ceramic)\b/.test(words)) continue;
        tint('caseTint', c.hex); patch.caseTintKind = /\banodi[sz]/.test(words) ? 'anodised' : /\bpvd\b/.test(words) ? 'pvd' : /\b(lacquer|paint)/.test(words) ? 'lacquer' : 'cerakote';
        if (/\bwatch\b/.test(c.after.split(/[,.;]/)[0]) && !/\bcase\b/.test(c.after.split(/[,.;]/)[0])) { patch.dialColor = c.hex; if (!['bracelet', 'milanese'].includes(base.strap)) patch.strapColor = c.hex; named.push(`the case, dial and strap are ${c.name}`); } else named.push(`the case is ${c.name}`);
      } else if (part === 'tips') { tint('handTipTint', c.hex); named.push(`the hand tips are ${c.name}`); }
      else if (part === 'handLume') { tint('handLumeTint', c.hex); named.push(`the lume in the hands is ${c.name}`); }
      else if (part === 'lume') { tint('lumeTint', c.hex); tint('handLumeTint', c.hex); named.push(`the lume is ${c.name}`); }
      else if (part === 'accents') {
        tint('secondsTint', c.hex); tint('handTipTint', c.hex); tint('crownTint', c.hex);
        named.push(`the seconds hand, the hand tips and the crown are ${c.name}`);
      } else if (part === 'stitchTint') { tint('stitchTint', c.hex); patch.stitching = 'contrast'; named.push(`the stitching is ${c.name}`); }
      else { tint(part, c.hex); named.push(`the ${TINTS[part].part} ${/s$/.test(TINTS[part].part) && TINTS[part].part !== 'seconds hand' ? 'are' : 'is'} ${c.name}`); }
      takeSpan(c.index, c.len);
      // the part's own word goes too when nothing else in the sentence is about it
      if (partWordFree(part, c)) take(new RegExp(PARTS.find(([p]) => p === part)[1].source));
    }
    // lighter or darker, on a part that already has its own colour
    const rel = words.match(/\b(lighter|brighter|paler|darker|deeper)\b/);
    if (rel) for (const [part, re] of PARTS) {
      const field = TINT_FIELDS.includes(part) ? part : null;
      if (field && re.test(words) && base[field]) { patch[field] = /light|bright|pale/.test(rel[1]) ? lighter(base[field]) : darker(base[field]); named.push(`the ${TINTS[field].part} ${/s$/.test(TINTS[field].part) ? 'are' : 'is'} now ${nameOf(patch[field])}`); take(new RegExp(re.source)); take(new RegExp(rel[0])); break; }
    }
    // "back to normal hands", "catalogue colour again"
    const plain = words.match(/\b(normal|standard|original|plain|usual|catalogue|default)\b[^.;]{0,12}\b(hands?|markers?|crown|bezel|case|stitching|lume)\b|\b(hands?|markers?|crown|bezel|case|stitching|lume)\b[^.;]{0,16}\b(back to (normal|standard|steel|metal)|no colou?r|uncolou?red)\b/);
    if (plain) { const w = plain[2] ?? plain[3]; const p = partOf(w.replace(/s$/, '')) ?? partOf(w); const f = p === 'case' ? 'caseTint' : p === 'lume' ? 'lumeTint' : p; if (TINT_FIELDS.includes(f) && base[f]) { patch[f] = ''; named.push(`the ${TINTS[f].part} ${/s$/.test(TINTS[f].part) ? 'are' : 'is'} back to the catalogue colour`); take(new RegExp(esc(plain[0]))); } }
    if (named.length) dids.push(`Done: ${list(named)}.`);
  }

  // ----- 5b. colour with no colour named: "a wild touch of colours", "more colours", "colourful" -----
  let quiet = false;
  const soft = {};
  {
    const wild = words.match(/\b(?:(?:wild|crazy|loud|bold|fun|playful)\s+)?(?:touch(?:es)? of |splash(?:es)? of |pops? of |lots of |many |more |multi[- ]?)(?:wild |bright |crazy )?colou?r(?:s|ed|ful)?\b|\bcolou?rful\b|\bwild colou?rs?\b/);
    if (wild) {
      const level = current ? Math.min(3, flairOf(base) + 1) : /wild|crazy|loud/.test(words) ? 2 : 1;
      const made = splash({ ...base, ...patch, ...(touched && { details: writeDetails(details) }) }, level, seedOf(original));
      for (const [k, v] of Object.entries(made.patch)) if (k !== 'details' && patch[k] === undefined) patch[k] = v;
      if (made.patch.details) { details.length = 0; details.push(...readDetails(made.patch.details)); touched = true; quiet = true; }
      dids.push(`Done: ${list(made.said)}.`);
      take(new RegExp(esc(wild[0]))); take(/\b(with|and) a\s*$/);
    }
    // a theme said in one word is drawn as a watch of that theme, part by part, never ignored
    if (/\b(zombies?|undead|living dead)\b/.test(words)) {
      Object.assign(soft, { dialColor: '#7d9a3a', strapColor: '#2a2f22' });
      for (const [k, v] of Object.entries({ handTint: '#e8e2c8', secondsTint: '#b0161c', handTipTint: '#b0161c', lumeTint: '#8fd41e', handLumeTint: '#8fd41e' })) if (patch[k] === undefined) patch[k] = v;
      if (!details.some((m) => m.kind === 'figure')) { details.push({ kind: 'figure', host: 'markers', figure: 'skull', where: 'twelve', technique: 'applied', treatment: 'relief', colour: '#e8e2c8' }); touched = true; quiet = true; }
      dids.push('Done: a zombie watch: a sickly green dial, bone-white hands with blood-red tips, toxic-green lume and a skull at 12.');
      take(/\b(zombies?|undead|living dead)\b/);
    }
    // a sporty watch is worn in the water and on a strap that does not mind it
    if (/\bsport(y|s|ive)?\b/.test(words) && !/\b(leather|calf|alligator|bracelet|nato|milanese|suede)\b/.test(words)) { Object.assign(soft, { strap: 'rubber', waterResistance: Math.max(100, base.waterResistance), lume: base.lume === 'none' ? 'c3' : base.lume }); take(/\bsport(y|s|ive)?\b/); }
    // "with the balance showing": an open heart, the small window over the balance wheel
    if (/\b(balance( wheel)?[^.;]{0,12}(showing|visible|on show|exposed|in view)|open[- ]?heart|see the balance|show(ing)? the balance)\b/.test(words) && !CALIBERS[base.caliber].complications.includes('openheart') && base.dialFinish !== 'skeleton') {
      patch.caliber = 'tmi-nh38a'; patch.dateWindow = false; dids.push('Done: an open-heart dial, the balance wheel beating in a window at 9.');
      take(/\b(with )?(the )?balance( wheel)?[^.;]{0,12}(showing|visible|on show|exposed|in view)|open[- ]?heart|see the balance|show(ing)? the balance\b/);
    }
  }

  // ----- 5c. plain wishes with one clear meaning -----
  if (current) {
    // "lighter", "darker", "more" with no part named go on with the part whose colour was changed last
    const go = words.trim().match(/^(?:a (?:bit|little|touch) |even |much |make it |go )?(lighter|brighter|paler|darker|deeper|more|again|further)(?: still| please| again)?$/);
    if (go && last?.field && base[last.field]) {
      const up = /more|again|further/.test(go[1]) ? last.up : /light|bright|pale/.test(go[1]);
      patch[last.field] = up ? lighter(base[last.field]) : darker(base[last.field]);
      dids.push(`Done: the ${TINTS[last.field].part} ${/s$/.test(TINTS[last.field].part) ? 'are' : 'is'} now ${nameOf(patch[last.field])}, a step ${up ? 'lighter' : 'darker'}.`); take(/[a-z]+/g);
      lastField = { field: last.field, up };
    }
    if (/\bno (numbers|numerals|markers|indices|hour markers)\b|\bwithout (any )?(numbers|numerals|markers|indices)\b/.test(words) && base.markers !== 'none') {
      patch.markers = 'none'; dids.push('Done: the dial has no hour markers now.'); take(/\b(no|without)( any)? (numbers|numerals|markers|indices|hour markers)( at all)?\b/);
    }
    if (/\bglow(s|ing)? in the dark\b|\bglow at night\b/.test(words)) {
      if (base.lume === 'none') patch.lume = 'c3';
      patch.handLume = 'lumed'; if (!/\b(only|just) the hands\b/.test(words)) patch.lumeDial = 'full';
      dids.push(`Done: it glows in the dark: luminous paint on the hands, the markers and the whole dial.`); take(/\bglow(s|ing)? in the dark\b|\bglow at night\b/);
    }
    const noDate = words.match(new RegExp(`(?:${REMOVE.source}|\\bwithout|\\bno)\\b (?:the |a |any )?date(?: window| display)?\\b`));
    if (noDate && base.dateWindow) { patch.dateWindow = false; dids.push('Done: the date window is gone.'); take(new RegExp(esc(noDate[0]))); }
    const wider = words.match(/\b(thicker|wider|broader|chunkier|thinner|narrower|slimmer) (strap|band|bracelet)\b|\b(strap|band|bracelet)\b[^.;]{0,12}\b(thicker|wider|broader|thinner|narrower|slimmer)\b/);
    if (wider && !/\d\s*mm/.test(words)) {
      const up = /thick|wide|broad|chunk/.test(wider[0]), widths = OPTIONS_LUG.filter((w) => (up ? w > base.lugWidth : w < base.lugWidth));
      const tryW = (up ? widths : widths.reverse()).find((w) => autofix({ ...base, lugWidth: w }).design.lugWidth === w);
      if (tryW) { patch.lugWidth = tryW; dids.push(`Done: the strap is now ${tryW} mm wide (it was ${base.lugWidth} mm).`); }
      else dids.push(`The strap stays ${base.lugWidth} mm wide: the lugs of a ${base.caseDiameter} mm case leave no room for a ${up ? 'wider' : 'narrower'} one.`);
      take(new RegExp(esc(wider[0])));
    }
    const match = words.match(/\bmatch(?:es|ing)? the (strap|dial)\b[^.;]{0,6}\b(?:to|with) the (dial|strap)\b|\b(strap|dial)\b[^.;]{0,10}\b(?:to match|same colou?r as|like) the (dial|strap)\b/);
    if (match) {
      const what = match[1] ?? match[3], from = match[2] ?? match[4];
      if (what !== from) {
        if (what === 'strap' && ['bracelet', 'milanese'].includes(base.strap)) dids.push('The bracelet is metal, so it takes the colour of its metal; on a leather or rubber strap I match it to the dial.');
        else { const f = what === 'strap' ? 'strapColor' : 'dialColor'; patch[f] = base[from === 'dial' ? 'dialColor' : 'strapColor']; dids.push(`Done: the ${what} is now ${nameOf(patch[f])}, the colour of the ${from}.`); }
        take(new RegExp(esc(match[0])));
      }
    }
  }

  // ----- 6. the strap's own width: "make the strap 22 mm wide" is not the case -----
  {
    const m = words.match(/\b(?:strap|band|bracelet)\b[^.;]{0,24}?\b(\d{1,2})\s*mm\b(?: wide)?|\b(\d{1,2})\s*mm\b(?: wide)? (?:strap|band|bracelet)\b/);
    if (m) {
      const n = Number(m[1] ?? m[2]);
      const got = normalize({ ...base, lugWidth: n }).lugWidth, fixed = autofix({ ...base, lugWidth: got }).design.lugWidth;
      patch.lugWidth = fixed;
      if (fixed !== n) shorts.push(`A strap is cut in standard widths and must leave metal for the lugs: ${fixed} mm is the nearest to ${n} mm on a ${base.caseDiameter} mm case.`);
      dids.push(fixed === base.lugWidth ? `The strap stays ${fixed} mm wide.` : `Done: the strap is now ${fixed} mm wide (it was ${base.lugWidth} mm).`);
      take(new RegExp(esc(m[0])));
    }
  }

  // ----- 7. dislike: a human answer and two or three alternatives, not a note -----
  {
    const m = words.match(/\b(?:i )?(?:hate|(?:really )?(?:don'?t|do not) (?:like|love)|dislike|not a fan of|can'?t stand)\b\s*(?:the |this |that |my |it\b)?\s*([a-z]+)?|\b(?:it|this|that)(?: is|'s) (?:ugly|boring|awful|terrible|horrible)\b/);
    if (m && !touched && !Object.keys(patch).length) {
      const w = m[1] ?? '';
      dislike = { part: /strap|band|bracelet/.test(w) ? 'Strap' : /dial|face/.test(w) ? 'Dial' : /hands?/.test(w) ? 'Hands' : /case|shape/.test(w) ? 'Case' : /bezel/.test(w) ? 'Bezel' : /crown/.test(w) ? 'Crown' : /markers?|numerals?|numbers?/.test(w) ? 'Markers' : /metal|steel|gold/.test(w) ? 'Metal' : null };
      take(new RegExp(esc(m[0])));
    }
  }

  if (touched) patch.details = writeDetails(details);
  if (!Object.keys(patch).length && !Object.keys(soft).length && !ask && !dislike && !shorts.length) return null;

  // ----- what the engine made of it: every word of the answer comes from here -----
  let did = null;
  if (Object.keys(patch).length) {
    const fixed = autofix({ ...base, ...patch }), x = derive(fixed.design);
    const moved = fixed.applied.filter((a) => /^detail-|^tint-/.test(a.id ?? ''));
    if (touched) {
      for (const k of Object.keys(fixed.design)) if (fixed.design[k] !== base[k] && patch[k] === undefined && moved.some((a) => a.fix && Object.hasOwn(a.fix, k))) patch[k] = fixed.design[k];
      patch.details = fixed.design.details;
      const was = readDetails(base.details).map((m) => JSON.stringify(m));
      const fresh = x.details.filter((p) => !was.includes(JSON.stringify(readDetails(fixed.design.details)[p.index])));
      for (const p of quiet ? [] : fresh) {
        if (p.kind === 'custom') { dids.push(`Marked on the drawing: “${p.text}”.`); shorts.push('I have no drawing of that in my library: this is a limit of my drawing, not of watchmaking. Upload your own picture in Personalise and it is drawn exactly.'); continue; }
        dids.push(`Done: ${describeDetail(p)}.`);
      }
      for (const a of moved) shorts.unshift(a.message);
    }
    // the client's own picture ("my daughter's drawing of a bird") cannot be seen here: the library figure only holds its place, and that is said
    const own = figureSaid && /\b(my|our|his|her|their)\b[^.;]{0,28}\b(drawing|picture|photo(graph)?|logo|sketch|painting|artwork|signature|handwriting|doodle)\b/.test(original);
    if (own) {
      const what = figureSaid.fig ? `our ${FIGURES[figureSaid.fig.id].name.split(',')[0].toLowerCase()}` : 'a labelled outline';
      shorts.unshift(`I cannot see your own picture here, so ${what} holds its place on the drawing: upload yours in Personalise and it is drawn line for line.`);
      patch.customWork = [...new Set([...String(base.customWork ?? '').split('; '), String(brief ?? original).trim().slice(0, 200)])].filter(Boolean).join('; ').slice(0, 600);
    }
    if (figureSaid?.fig && !figureSaid.fig.exact) shorts.unshift(`My library has no ${figureSaid.fig.said}, so I drew the nearest figure I have, a ${FIGURES[figureSaid.fig.id].name.toLowerCase()}, and say so plainly: upload your own picture in Personalise to have exactly yours.`);
    did = dids.join(' ').replace(/Done: (.*?)\. Done: /g, 'Done: $1; ').replace(/\s+/g, ' ').trim() || null;
    if (did) did = `${did.charAt(0).toUpperCase()}${did.slice(1)}`;
  }
  if (!did && dids.length) did = dids.join(' ').replace(/\s+/g, ' ').trim(); // an answer with nothing to change ("the strap stays 20 mm wide")
  const rest = words.replace(/\s+/g, ' ').trim();
  // the same cuts made in the client's own text, for the reader of names and engravings
  let briefRest = String(brief ?? '');
  if (figureSaid) briefRest = briefRest.replace(new RegExp(`${ART_WORD.source}[^.;]{0,6}\\b(?:of|with)\\b[^.;]*`, 'i'), ' ').replace(figureSaid.fig ? new RegExp(esc(figureSaid.fig.said), 'ig') : /$^/, ' ');
  if (!lastField) { const f = TINT_FIELDS.filter((k) => patch[k]).at(-1); lastField = f ? { field: f, up: true } : last?.field && !Object.keys(patch).length ? null : last?.field ? { field: last.field, up: last.up } : null; }
  return { patch, soft, rest, briefRest, did, shorts, notes, ask, dislike, touched, figure: figureSaid, last: lastField };
}

/** A question about the free design, answered from the measured drawing: "is the text cut off?". Null when it is not one. */
export function flexAnswer(words, base) {
  if (!base) return null;
  const w = String(words).toLowerCase();
  if (/\b(cut ?off|cropped|truncated|fit|fits|all (of it )?(there|visible|showing)|complete|whole text|missing letters?)\b/.test(w) && /\b(text|engraving|words?|name|letters?|it|inscription|writing)\b/.test(w)) {
    const x = derive(base), lines = (x.personal?.back?.lines ?? x.personal?.lines ?? []).filter((l) => l && (l.text || l.words));
    const b = x.personal?.back;
    if (b && (b.text || lines.length)) {
      const text = b.text ?? lines.map((l) => l.text ?? l.words).join(' / '), n = [...String(text)].length;
      const size = b.size ?? b.letter ?? lines[0]?.size;
      return b.ok === false || b.fits === false ? `Not yet: “${text}” does not fit the back at a size that can be cut${b.why ? `: ${b.why}` : ''}.` : `No: all ${n} characters of “${text}” are on the back${size ? `, ${size} mm tall` : ''}, measured in the drawing itself and fitted inside the engraving field.`;
    }
    if (base.engraving) return `No: “${base.engraving}” is fitted inside its field on the back; the drawing shrinks or re-spaces the letters until the whole text is there.`;
    return 'There is no text engraved on your watch yet. Say “engrave … on the back” and I fit it, whole, inside the field.';
  }
  if (/\bwhat (does|is) (it|the dial|the back) (say|print|written)|what text\b/.test(w)) { const t = textsOf(base).filter((q) => q.text); return t.length ? `Your watch carries ${list(t.map((q) => `“${q.text}” (${TEXT_LABEL[q.id].replace(/^the /, '')})`))}. Each can be removed or reworded: say “remove the …”.` : 'Your watch prints no standard text now.'; }
  return null;
}

/** Colours for a run of stones or segments, by name, for the ideas. */
export const splashColours = (n) => rainbow(n);
void hexOf; void cap; void ACCENTS;

const STOP = new Set(('watch watches want wants would like love need make made with that this have has from very much some something thing things please just really also and the for but not into over under more less most kind sort look looks feel feels style styled design designed '
  + 'give show draw drawn create build built piece time wear wearing wrist good nice great beautiful pretty cool about around them they their there here what when which while your mine ours mean means maybe think little touch only keep keeps same still again then than does doing done could should shall will were been being wach bit lot one two three every each all any').split(' '));
/** The words of a brief that no reader used, so the reply can say plainly which ones were not understood. */
export function unreadWords(left) {
  return [...new Set(String(left ?? '').toLowerCase().replace(/[^a-z\u0590-\u05ff' -]/g, ' ').split(/\s+/).filter((t) => t.length >= 4 && !STOP.has(t) && !/^\d/.test(t)))].slice(0, 5);
}
/** A wish no reader could turn into a part: it is marked on the drawing where it belongs, as a labelled note, and never dropped. */
export function customFor(brief, words, base) {
  const host = hostIn(` ${String(words).toLowerCase()} `, null) ?? (/\b(hands?)\b/.test(words) ? 'dial' : /\bmovement|rotor\b/.test(words) ? 'movement' : 'dial');
  const list = readDetails(base.details).filter((m) => !(m.kind === 'custom' && m.host === host));
  return { details: writeDetails([...list, { kind: 'custom', host, text: String(brief ?? '').trim().slice(0, 80) }]) };
}


// ----- several wishes in one sentence: "make the hands purple and the numbers lions" -----
// The sentence is read whole first. When words about the watch are left over, it is read again clause by clause
// (the opening verb carried to each), and that reading is kept only when it understands more and asks nothing.
const FILLER = /\b(make|made|set|turn|give|put|add|change|have|want|would|like|please|i|we|it|its|the|a|an|and|to|be|of|in|on|with|my|me|them|they|are|is|that|this|also|too|then|all|for|can|you|let|lets|do|so|but|now|just)\b/g;
const left = (rest) => String(rest ?? '').replace(/[^a-z0-9' ]/gi, ' ').replace(FILLER, ' ').split(/\s+/).filter((w) => w.length > 1).length;
export function flexWish(args) {
  const whole = flexWishOne(args);
  const said = String(args.words ?? '');
  if (/["“”]/.test(said) || /\b(engrav|inscri|print|write|text|letter|initial|logo|remove|delete|without)\w*/i.test(said)) return whole;
  if (whole?.ask || (whole && !left(whole.rest))) return whole;
  const parts = said.split(/\s*(?:,|;|\band\b|&|\bplus\b|\balso\b)\s*/i).map((p) => p.trim()).filter(Boolean);
  if (parts.length < 2 || parts.length > 5) return whole;
  const lead = parts[0].match(/^(?:(?:i|we) (?:want|would like|need)(?: to (?:make|have|change|turn))?|(?:please )?(?:make|turn|change|give|set))\b/i)?.[0] ?? '';
  let base = args.base, lastSeen = args.last ?? null;
  const got = { patch: {}, rest: [], dids: [], shorts: [], notes: [], dislike: null };
  let any = false;
  for (let i = 0; i < parts.length; i++) {
    const t = i && lead && !/^(?:i|we|make|turn|change|give|set|please|put|add)\b/i.test(parts[i]) ? `${lead} ${parts[i]}` : parts[i];
    const r = flexWishOne({ ...args, brief: t, words: t, base, last: lastSeen });
    if (!r) { got.rest.push(parts[i]); continue; }
    if (r.ask) return whole;
    any = true;
    Object.assign(got.patch, r.patch); base = { ...base, ...r.patch };
    got.rest.push(r.rest ?? ''); if (r.did) got.dids.push(r.did);
    got.shorts.push(...(r.shorts ?? [])); got.notes.push(...(r.notes ?? []));
    got.dislike = r.dislike ?? got.dislike; lastSeen = r.last ?? lastSeen;
  }
  if (!any) return whole;
  const rest = got.rest.join(' ');
  if (whole && left(rest) >= left(whole.rest)) return whole;
  if (!whole && Object.keys(got.patch).length === 0) return whole;
  const did = got.dids.map((d, i) => (i ? d.replace(/^Done:\s*/, '') : d).replace(/\.$/, '')).join('; ');
  return { ...(whole ?? {}), patch: got.patch, rest, briefRest: rest, did: did ? `${did}.` : '', shorts: got.shorts, notes: got.notes, ask: null, dislike: got.dislike, last: lastSeen };
}
