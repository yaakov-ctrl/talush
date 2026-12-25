// Target resolution: WHICH PART a sentence is about, decided once, before any reader takes a word.
//
// The readers behind this one (plain.js, flex.js, the rules in designer.js) each look for "a value beside a part":
// "black case", "ruby bezel", "leather strap". People say the same thing in many other shapes:
//   make the case black · coat it black · change the back to glass · replace the hour markers with rubies ·
//   rubies instead of the markers · diamonds at the hours · polish it · the case in red · mirror polish everything
// Left alone, the word furthest from its part fell through to the oldest rule of all (a colour is the dial, a stone
// is the bezel, "it" is nothing). Here every clause is taken apart into a VERB, a TARGET and a VALUE, the target is
// resolved to one part, and the clause is said again in the one shape every reader understands: "<value> <part>".
// The part that was replaced ("replace the bracelet with…") is dropped, so it can never be read as a wish.
//
// What "it" means: the watch as a whole, and a whole-watch property belongs to the part that carries it for the
// watch: its finish, its metal and a coating are the case's. "Everything" is every part that carries the property.
// Pure: no DOM, no engine. designer.js calls it once, in open().
import { coloursIn } from './colours.js';
import { CASE_MATERIALS } from './catalog.js';

const PARTS = [
  ['smalldials', '(?:small|little|mini|sub)[ -]?(?:dials?|seconds)|sub-?dials?|registers?|counters?|totali[sz]ers?'],
  ['secondshand', '(?:seconds?|sweep)[ -]hand'],
  ['insert', 'bezel insert|insert'],
  ['back', 'case ?back|back of the (?:watch|case)|back'],
  ['markers', 'hour[ -]?markers?|hour[ -]?marks?|hour indices|markers?|indices|indexes'],
  ['hands', 'hands'], ['bezel', 'bezel'], ['dial', 'dial|face'], ['crown', 'crown'], ['crystal', 'crystal|glass'], ['buckle', 'buckle|clasp'],
  ['strap', 'strap|band|bracelet'], ['case', 'case|body|housing'], ['movement', 'movement|calib(?:er|re)|mechanism'],
];
const NOUN = { back: 'back', markers: 'hour markers', hands: 'hands', bezel: 'bezel', dial: 'dial', crown: 'crown', crystal: 'crystal', buckle: 'buckle', strap: 'strap', case: 'case', movement: 'movement' };
const PART_RE = PARTS.map(([, re]) => re).join('|');
const IT = 'it|this|that|the watch|my watch|this watch';
const ALL = 'everything|every part|all of it|all the parts|all parts|the whole (?:watch|thing)|the entire (?:watch|thing)|all the metal(?: parts)?';
const T = `(?:${ALL}|${IT}|(?:the |my |its |this |that )?(?:${PART_RE}))`;
const keyOf = (word) => PARTS.find(([, re]) => new RegExp(`^(?:the |my |its |this |that )?(?:${re})$`).test(word))?.[0] ?? (new RegExp(`^(?:${ALL})$`).test(word) ? 'all' : new RegExp(`^(?:${IT})$`).test(word) ? 'it' : null);
/** The part named in these words: { key, index, text } of the last one, or null. */
const partIn = (text) => { const m = [...String(text).matchAll(new RegExp(`\\b(?:${PART_RE})\\b`, 'g'))].at(-1); return m ? { key: keyOf(m[0]), index: m.index, text: m[0] } : null; };

// ----- what kind of thing a value is -----
const FILL = /\b(a|an|the|in|to|into|of|with|some|one|ones|colou?r(ed)?|tone[ds]?|finish(ed)?|please|now|too|also|all|fully|completely|entirely|new|made|out|from|be|look|looking)\b/g;
const COMPARE = /\b(bigger|larger|smaller|wider|narrower|thinner|thicker|slimmer|longer|shorter|darker|lighter|deeper|warmer|cooler|colder|paler|brighter|bolder|richer|softer|stronger|chunkier|fatter|heavier|simpler|cleaner|louder|quieter|more|less|bit|little|much|slightly|same|like|match\w*|different|another|other|not|no|without)\b|\d/;
const COATING = /\b(dlc|pvd|coat(ed|ing)?|plat(ed|ing)|cerakote|anodi[sz]ed|lacquer(ed)?|paint(ed)?)\b/g;
const SHADE = /\b(dark|light|deep|pale|bright|metallic|glossy|neon|vivid|pastel|very|really|super|soft|dusty|muted|hot|electric)\b/g;
const FINISH = /\b((?:mirror|high)[ -]?polish(?:ed)?|polish(?:ed)?|mirror|shiny|gloss(?:y)?|brushed|satin(?:ed)?|matte?|bead[ -]?blast(?:ed)?|sand[ -]?blast(?:ed)?)\b/g;
const STONE = /\b((?:lab(?:oratory)?[ -]?(?:grown )?)?diamonds?|brilliants?|rubies|ruby|sapphires?|emeralds?)\b/g;
const METAL = /\b((?:stainless )?steel|titanium|bronze|(?:(?:solid|yellow|rose|white|red|pink|18 ?k|14 ?k) )*gold|platinum|ceramic|(?:forged )?carbon(?: fib(?:er|re))?)\b/g;
const SEE = /\b(glass|display|see[ -]?through|transparent|clear|open|exhibition|sapphire|crystal|window(?:ed)?|showing the movement)\b/g;
const SHUT = /\b(solid|closed|steel|metal|plain|full|sealed|shut)\b/g;
const bare = (v, re) => !` ${v} `.replace(FILL, ' ').replace(re, ' ').trim();
/** 'finish' | 'stone' | 'metal' | 'colour' | 'other', or null for a value that is a measure or a comparison ("bigger", "22 mm"). */
function kindOf(v) {
  const t = ` ${v} `;
  if (COMPARE.test(t)) return null;
  if (bare(t, FINISH)) return 'finish';
  if (bare(t.replace(/\bstones?\b/g, ' '), STONE)) return 'stone';
  if (bare(t, METAL)) return 'metal';
  const cs = coloursIn(t);
  if (cs.length) { let u = t; for (const c of [...cs].sort((a, b) => b.index - a.index)) u = `${u.slice(0, c.index)} ${u.slice(c.index + c.len)}`; if (!u.replace(FILL, ' ').replace(COATING, ' ').replace(SHADE, ' ').trim()) return 'colour'; }
  return 'other';
}
const finishWord = (v) => (/blast|matte?/.test(v) ? 'matte' : /brush|satin/.test(v) ? 'brushed' : 'polished');
/** A bracelet is made in the metal of its case: the metal said beside it names the bracelet and is never a wish for another case. */
function bracelet(val, base) {
  const m = val.match(/\b((?:stainless[ -])?steel|titanium|bronze|(?:(?:yellow|rose|white) )?gold|platinum|ceramic|carbon|metal)\b/);
  if (!m) return val;
  const words = val.replace(m[0], ' ').replace(/\s+/g, ' ').trim(), metal = m[1].replace(/^stainless[ -]/, '').split(' ').at(-1);
  const same = metal === 'metal' || base.caseMaterial.includes(metal) || (metal === 'gold' && /pvd/.test(base.coating));
  if (same) return words;
  const mesh = /mesh|milanese/.test(val);
  return { words: '', patch: { strap: mesh ? 'milanese' : 'bracelet' }, did: `Done: the watch is on a ${mesh ? 'mesh' : 'metal'} bracelet, drawn in the metal of the case (${CASE_MATERIALS[base.caseMaterial].name}). ${m[1].replace(/^./, (ch) => ch.toUpperCase())} links on this case are not drawn.` };
}
const strip = (v) => String(v).replace(/^(?:(?:a|an|the|some|my)\s+)+/, '').trim();

/**
 * One clause, said again as "<value> <part>". Returns a string (the clause as the readers should see it), or
 * { patch, did, short } when the part and the value are settled here, or null to leave the clause as it was said.
 */
function settle(key, value, base, verb = '') {
  const v = strip(value), kind = kindOf(v);
  if (!key || key === 'smalldials' || key === 'secondshand' || kind == null) return null;
  // "replace the back with a glass one": "one" is the part
  const val = v.replace(/\b(ones?)$/, '').trim();
  const said = partIn(val);
  if (key === 'back') {
    const rest = val.replace(/\b(case ?back|back)\b/g, ' ');
    if (bare(rest, SEE)) return 'display back';
    if (bare(rest, SHUT)) return 'solid back';
    return said ? val : null;
  }
  if (key === 'movement') return kind === 'other' && val.split(/\s+/).length <= 3 && !/^(out|from|of|like|with|for|at|on|by|as)\b/.test(val) ? (said ? val : `${val} movement`) : null; // "change the movement to quartz" is a quartz movement, never a word printed on the dial
  if (key === 'insert') return /alumin/.test(val) ? 'aluminium bezel insert' : /ceramic/.test(val) ? 'ceramic bezel insert' : /sapphire/.test(val) ? 'sapphire bezel insert' : /steel/.test(val) ? 'steel insert' : null;
  if (key === 'markers' && kind === 'stone') return `${val.replace(/\bstones?\b/g, ' ').trim()} as the hour markers`; // flex.js sets them at the hours, one stone an hour; the bezel is not touched
  if (key === 'crown' && kind === 'stone') return `${/^sapphire$/.test(val) ? 'a sapphire stone' : /s$/.test(val) ? val : `a ${val}`} in the crown`;
  if (key === 'it' || key === 'all') {
    if (kind === 'finish') return key === 'all' ? { words: `${finishWord(val)} case`, patch: finishWord(val) === 'matte' ? {} : { buckleFinish: finishWord(val) }, short: 'That is the case and the buckle: the dial, hands and crystal keep their own finish.' } : `${finishWord(val)} case`;
    if (kind === 'metal') return `${val} case`;
    if (kind === 'colour') {
      const tone = val.replace(COATING, ' ').replace(/\b(in|a|an|the)\b/g, ' ').replace(/\s+/g, ' ').trim();
      if (key === 'all') { const hex = coloursIn(tone)[0].hex, strap = !['bracelet', 'milanese'].includes(base.strap); return { words: `${tone} case`, patch: { dialColor: hex, ...(strap && { strapColor: hex }) }, short: `The dial ${strap ? 'and the strap are' : 'is'} ${tone} too.` }; } // every part that carries a colour of its own
      // a coating is the case's; so is black, the one colour a whole watch is called by its case ("a black watch")
      if (/^(coat|plate|pvd|dlc|anodi[sz]e|cerakote|blacken)/.test(verb) || /^(?:all[ -])?black$/.test(tone)) return `${tone} case`;
    }
    return null;
  }
  if (said && said.key === key) return key === 'strap' && /bracelet/.test(val) ? bracelet(val, base) : val; // the value already names its part: "an onion crown"
  if (said) return null; // it names another part: left to the readers
  if (kind === 'other' && (verb === '' || /^(out|from|of|like|with|for|at|on|by|as|so|that|when|where|which|until|after|before)\b/.test(val) || val.split(/\s+/).length > 4)) return null; // a phrase, not a value: not turned round on a guess
  if (key === 'case' && kind === 'finish') return `${finishWord(val)} case`;
  if (key === 'buckle' && kind === 'finish') return `${finishWord(val)} buckle`;
  if (kind === 'finish' && !['dial'].includes(key)) return null; // no such finish in the drawing: the honest note stands
  if (kind === 'colour') return `${val.replace(COATING, ' ').replace(/^\s*in\b/, ' ').replace(/\s+/g, ' ').trim()} ${NOUN[key]}`;
  if (key === 'markers' && /^batons?$/.test(val)) return 'baton markers';
  return `${val} ${NOUN[key]}`;
}

const POLITE = /^(?:(?:please|kindly|now|and|also|ok|okay|so|then|just|hey|hi|well|actually|can you|could you|would you|will you|i want you to|i(?: would|[’']d) like you to|i want to|i(?: would|[’']d) like to|let[’']?s|go ahead and|try to)\s+)+/;
const TAIL = /(?:\s+(?:please|thanks|thank you|now|too|as well|for me|if you can|if possible))+$/;
const WANT = /^(?:(?:i (?:want|need|wish|prefer)|i(?: would|[’']d) (?:like|love|prefer)|give me|can i (?:have|get)|i(?: will|[’']ll) (?:have|take)|let[’']?s (?:have|do|go with))\s+)/;

/** One clause through every frame. Returns what settle() returns. */
function clause(text, base) {
  let c = text.trim().replace(POLITE, '').replace(TAIL, '').trim();
  const wanted = WANT.test(c); c = c.replace(WANT, '');
  // "the colour of the case", "the dial colour": the part is what is meant
  c = c.replace(new RegExp(`\\b(?:the )?colou?r of (the |my )?(${PART_RE})\\b`), 'the $2').replace(new RegExp(`\\b(${PART_RE}) colou?r\\b`), '$1');
  let m;
  // "all black", "make it all black": every part that carries a colour
  if ((m = c.match(/^(?:(?:make|turn|paint|coat) (?:it|the watch) |go |it should be |the watch )?(?:all|fully|completely|totally)[ -]([a-z]+)(?: everything)?$/)) && kindOf(m[1]) === 'colour') return settle('all', m[1], base, 'make');
  // "rubies instead of the hour markers", "a rubber strap instead of the bracelet"
  if ((m = c.match(/^(.+?) (?:instead of|rather than|in place of) (.+)$/))) {
    const b = m[1].replace(/^(?:(?:add|put|use|fit|make it|have|with)\s+)+/, ''), a = partIn(m[2]);
    if (a) return settle(a.key, b, base, 'replace');
    if (['colour', 'metal', 'finish', 'stone'].includes(kindOf(strip(m[2]))) && partIn(b)) return strip(b);
    return null;
  }
  // "replace A with B", "change A to B", "swap A for B": A names the part and then leaves the sentence
  if ((m = c.match(/^(replace|swap|switch|exchange|trade|substitute|change|convert|turn) (?:out )?(.+?) (?:with|for|to|into|by) (.+)$/))) {
    const a = partIn(m[2]), b = m[3];
    if (a) return settle(a.key, b, base, 'replace');
    const ka = kindOf(strip(m[2])), kb = kindOf(strip(b));
    if (ka === 'metal' && kb === 'metal') return `${strip(b)} case`;
    if (/^(?:the |my )?(?:leather|rubber|nato|mesh|canvas|suede|alligator|fabric|nylon)$/.test(m[2]) && kb != null) return partIn(b) ? strip(b) : `${strip(b)} strap`;
    if (/\b(numerals|numbers|batons?|dots)\b/.test(m[2]) && kb != null && !partIn(b)) return /^batons?$/.test(strip(b)) ? 'baton markers' : strip(b);
    return null;
  }
  // "change to a glass back", "switch to a rubber strap"
  if ((m = c.match(/^(?:change|switch|convert)(?: it)?(?: over)? to (.+)$/))) { const p = partIn(m[1]); return p && p.index + p.text.length === m[1].length && m[1].slice(0, p.index).trim() ? settle(p.key, m[1].slice(0, p.index), base, 'replace') : null; }
  // "polish the case", "brush it", "mirror polish everything"
  if ((m = c.match(new RegExp(`^((?:mirror|high)[ -]?)?(polish|brush|satin|bead[ -]?blast|sand[ -]?blast|buff|shine)(?: up)? (${T})$`)))) return settle(keyOf(m[3]), /polish|buff|shine/.test(m[2]) ? 'polished' : /brush|satin/.test(m[2]) ? 'brushed' : 'matte', base, 'finish');
  if ((m = c.match(new RegExp(`^open(?: up)? (?:the |my )?(?:case ?back|back)$`)))) return 'display back';
  // "set the bezel with rubies", "stud the markers with diamonds"
  if ((m = c.match(new RegExp(`^(?:set|stud|pave|decorate|cover|fill) (${T}) with (.+)$`))) && kindOf(strip(m[2])) === 'stone') { const k = keyOf(m[1]); return k === 'markers' || k === 'crown' ? settle(k, m[2], base, 'set') : NOUN[k] ? `${strip(m[2])} on the ${NOUN[k]}` : null; }
  // "make the case black", "coat it black", "paint the dial yellow", "give the case a brushed finish"
  if ((m = c.match(new RegExp(`^(make|turn|paint|coat|colou?r|plate|dye|tint|finish|do|get|have|render|give|blacken) (?:me )?(${T})(?: (?:in|to|into|look|be|as))* (.+)$`)))) return settle(keyOf(m[2]), m[3], base, m[1]);
  // "diamonds at the hours", "add rubies to the markers", "a sapphire in the crown"
  if ((m = c.match(new RegExp(`^(?:(?:add|put|set|place|mount|use|have|with|fit)\\s+)?(.+?) (?:on|at|in|to|into|for|around|as|onto) (?:each |every |all (?:the )?)?(${T}|(?:the |each |every )?hours?(?: positions?)?)$`))) && kindOf(strip(m[1])) === 'stone') {
    const k = /hours?/.test(m[2]) && !/hour[ -]?m/.test(m[2]) ? 'markers' : keyOf(m[2]);
    return k === 'markers' || k === 'crown' ? settle(k, m[1], base, 'set') : null;
  }
  // "remove the bezel": a watch keeps its bezel ring; what can go is the scale on it
  if ((m = c.match(/^(?:remove|delete|drop|lose|take off|take away|get rid of|no|without) (?:the |my )?bezel$/))) return { words: 'make the bezel smooth', short: 'The ring itself stays: it is what holds the crystal.' };
  if (/^(?:remove|delete|drop|lose|take off|take away|get rid of) (?:the |my |all the )?(?:stitching|stitches|stitch)$/.test(c)) return 'no stitching';
  if (/^(?:remove|delete|drop|lose|take off|take away|take out|get rid of|hide) (?:the |my )?date(?: window| display)?$|^take (?:the |my )?date(?: window)? (?:off|away|out)$/.test(c)) return 'no date';
  // "a steel bracelet", "put it on a titanium bracelet"
  if ((m = c.match(/^(?:(?:a|an|the|with|add|fit|use|on|put it on|put on|wear it on)\s+)*((?:[a-z-]+ ){1,3}?(?:mesh |milanese )?bracelet)$/)) && typeof bracelet(m[1], base) !== 'string' || (m && bracelet(m[1], base) !== m[1])) return bracelet(m[1], base);
  // "the case in red", "the back glass": a part and then its value
  if ((m = c.match(new RegExp(`^(${T})(?: (?:in|to|is|be|should be|must be|as|of))? (.+)$`))) && keyOf(m[1]) && keyOf(m[1]) !== 'it' && (keyOf(m[1]) === 'back' || kindOf(strip(m[2])) !== 'other')) return settle(keyOf(m[1]), m[2], base, wanted ? 'want' : '');
  // "ruby hour markers", "a glass back", "brushed everything": already value then part; only the settled cells are taken
  if ((m = c.match(new RegExp(`^(?:(?:a|an|the|some|with|add|use|fit|put)\\s+)*(.+?) (${ALL}|${PART_RE})$`)))) {
    const k = keyOf(m[2]), kind = kindOf(strip(m[1]));
    if (k === 'back' || (k === 'markers' && kind === 'stone') || (k === 'all' && (kind === 'finish' || kind === 'colour')) || (k === 'insert')) return settle(k, m[1], base, 'want');
  }
  return null;
}

/** "make the case and the bracelet black", "polish the case and the buckle": one value for several parts, read before the sentence is cut at its "and". */
function several(text, base) {
  const c = text.trim().replace(POLITE, '').replace(TAIL, '').trim();
  const list = `((?:${T})(?:(?:,| and|, and) (?:${T}))+)`;
  let m = c.match(new RegExp(`^(make|turn|paint|coat|colou?r|plate|dye|tint|finish|change|do|have|get) ${list}(?: (?:in|to|into|look|be|as))* (.+)$`)), value = m?.[3];
  if (!m && (m = c.match(new RegExp(`^(?:(?:mirror|high)[ -]?)?(polish|brush|satin|bead[ -]?blast|sand[ -]?blast|buff|shine)(?: up)? ${list}$`)))) value = /polish|buff|shine/.test(m[1]) ? 'polished' : /brush|satin/.test(m[1]) ? 'brushed' : 'matte';
  if (!m || partIn(value)) return null;
  const keys = m[2].split(/,? and |, /).map((t) => keyOf(t.trim())), kind = kindOf(strip(value));
  const metalBand = keys.includes('case') && keys.includes('strap') && ['bracelet', 'milanese'].includes(base.strap) && kind === 'colour'; // a bracelet takes the colour of its case
  const each = keys.filter((k) => !(metalBand && k === 'strap')).map((k) => settle(k, value, base, m[1]));
  if (!keys.every(Boolean) || !each.every((r) => typeof r === 'string')) return null;
  return metalBand ? { words: each.join(' and '), short: 'The bracelet is made in the metal of the case, so it takes the same colour.' } : each.join(' and ');
}

const SPLIT = /(\s*(?:[,;]|\.(?=\s|$)|\band\b(?=\s+(?:the|my|a|an|make|change|replace|swap|coat|paint|polish|brush|remove|add|put|set|give|turn|no|with|please|also)\b)|\bbut\b|\bthen\b)\s*)/;

/**
 * The client's words with every clause's target resolved. Returns null when nothing needed saying again, else
 * { words, patch, dids, shorts }: `words` for the readers behind, `patch` and `dids` for what was settled here.
 */
export function targetWish(words, base) {
  const w = String(words ?? '').toLowerCase();
  if (!w.trim() || !base || /["“”‘]|\bengrav|\b(write|text|words?|letters?|initials?|name|logo|monogram|says?|reads?)\b|\?/.test(w)) return null; // the client's own text is never taken apart
  const whole = several(w, base);
  if (whole) return typeof whole === 'string' ? { words: whole, patch: {}, dids: [], shorts: [] } : { words: whole.words, patch: {}, dids: [], shorts: [whole.short] };
  const pieces = w.split(SPLIT), patch = {}, dids = [], shorts = [];
  let any = false, verb = '';
  const out = pieces.map((piece, i) => {
    if (i % 2 || !piece.trim()) return piece;
    const r = clause(piece, base);
    // the opening verb belongs to every clause after it: "make the case black and the numbers lions"
    const lead = piece.trim().replace(POLITE, '').match(/^(make|change|turn|paint|coat)\b/);
    if (lead) verb = lead[1];
    if (r == null) return any && verb && !lead && /^\s*(the|my|its)\b/.test(piece) ? `${verb} ${piece.trim()}` : piece;
    any = true;
    if (typeof r === 'string') return r;
    Object.assign(patch, r.patch ?? {}); if (r.did) dids.push(r.did); if (r.short) shorts.push(r.short);
    return r.words ?? '';
  });
  if (!any) return null;
  return { words: out.join('').replace(/^[\s,;]+|[\s,;]+$/g, '').replace(/\s+/g, ' '), patch, dids, shorts };
}
