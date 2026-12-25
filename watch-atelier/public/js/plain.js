// Plain words: the everyday requests a customer types ("acrylic crystal", "screw-down crown", "make the strap 22 mm wide",
// "more", "not that, the hands", "My backpack is 400"), read before the other readers so that nothing is ignored,
// nothing unrelated changes, and an unclear message gets one clear question.
// Pure: no DOM. designer.js calls it; flex.js, guide.js and the engine do the drawing and the checking.
import { CALIBERS, CASE_MATERIALS, LUG_WIDTHS, OPTIONS } from './catalog.js';
import { normalize, derive, validate, autofix } from './engine.js';
import { readDetails, writeDetails, TINTS, DETAILS_MAX } from './details.js';
import { coloursIn, nameOf, isHex } from './colours.js';
import * as G from './guide.js';

const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const cap = (t) => `${t.charAt(0).toUpperCase()}${t.slice(1)}`;
const r1 = (n) => Math.round(n * 10) / 10;
const NEG = /\b(no|not|without|remove|drop|lose|delete|get rid of|take off|don[’']?t (want|need|add))\b[^.,;!?]{0,18}$/;

// ---------- numbers said in words ----------
const UNITS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9 };
const TENS = { twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60 };
/** "forty two millimetres" becomes "42 mm": only before a unit, so "one blue crystal" stays words. */
export function numberWords(words) {
  return String(words).replace(/\b(twenty|thirty|fou?rty|fifty|sixty)(?:[ -](one|two|three|four|five|six|seven|eight|nine))?(?: and a half| point five)? ?(mm|millimet(?:re|er)s?|mil\b|cm|centimet(?:re|er)s?)/g,
    (m, t, u, unit) => `${TENS[t] + (u ? UNITS[u] : 0) + (/half|point five/.test(m) ? 0.5 : 0)} ${/^c/.test(unit) ? 'cm' : 'mm'}`);
}

// ---------- hour numerals in other scripts: drawn as twelve printed figures, since any dial printer prints them ----------
const SCRIPTS = {
  'Eastern Arabic': { re: /\b(eastern[ -]arabic|arabic[ -]indic|hindi[ -]arabic|indo[ -]arabic)\b|\barabic[ -]script\b|\b(numbers?|numerals?|digits?) in arabic( script| letters)?\b|[\u0660-\u0669]/, glyphs: ['١٢', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩', '١٠', '١١'] },
  Persian: { re: /\b(persian|farsi)\b[^.;]{0,12}\b(numbers?|numerals?|digits?)\b|\b(numbers?|numerals?|digits?) in (persian|farsi)\b|[\u06f0-\u06f9]/, glyphs: ['۱۲', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹', '۱۰', '۱۱'] },
  Chinese: { re: /\b(chinese|kanji|japanese)\b[^.;]{0,12}\b(numbers?|numerals?|digits?|characters?)\b|\b(numbers?|numerals?|digits?) in (chinese|kanji|japanese)\b/, glyphs: ['十二', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一'] },
  Devanagari: { re: /\b(devanagari|hindi|sanskrit|indian)\b[^.;]{0,12}\b(numbers?|numerals?|digits?)\b|\b(numbers?|numerals?|digits?) in (hindi|devanagari|sanskrit)\b/, glyphs: ['१२', '१', '२', '३', '४', '५', '६', '७', '८', '९', '१०', '११'] },
  Thai: { re: /\bthai\b[^.;]{0,12}\b(numbers?|numerals?|digits?)\b|\b(numbers?|numerals?|digits?) in thai\b/, glyphs: ['๑๒', '๑', '๒', '๓', '๔', '๕', '๖', '๗', '๘', '๙', '๑๐', '๑๑'] },
};
const SCRIPT_GLYPH = /^[\u0660-\u0669\u06f0-\u06f9\u0966-\u096f\u0e50-\u0e59一二三四五六七八九十]{1,2}$/;
/** The details without hour numerals of another script (they leave when another kind of marker is chosen). */
export function stripScript(details) {
  const list = readDetails(details), kept = list.filter((m) => !(m.kind === 'text' && SCRIPT_GLYPH.test(m.text)));
  return kept.length === list.length ? null : writeDetails(kept);
}
export const hasScript = (details) => readDetails(details).some((m) => m.kind === 'text' && SCRIPT_GLYPH.test(m.text));
function scriptNumerals(name, base) {
  const x = derive(base), R = x.dialD / 2, r = R * 0.8, size = r1(Math.max(1.4, Math.min(3.2, x.dialD * 0.085)));
  const busy = new Set([...(x.caliber.subdials ?? []).filter(() => false), ...(base.dateWindow && x.caliber.datePos ? [x.caliber.datePos] : [])]);
  const kept = readDetails(base.details).filter((m) => !(m.kind === 'text' && SCRIPT_GLYPH.test(m.text)));
  const room = DETAILS_MAX - kept.length;
  const hours = room >= 12 ? [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] : [12, 3, 6, 9];
  const made = hours.filter((h) => !busy.has(h)).slice(0, Math.max(0, room)).map((h) => ({ kind: 'text', host: 'dial', text: SCRIPTS[name].glyphs[h % 12], x: r1(r * Math.sin((h * Math.PI) / 6)), y: r1(-r * Math.cos((h * Math.PI) / 6)), size, technique: 'printed' }));
  return { patch: { markers: 'none', details: writeDetails([...kept, ...made]) }, n: made.length, all: hours.length === 12 && made.length === 12 };
}

// ---------- two-colour bezels by their nicknames ----------
const BEZEL_NICKS = [[/\bpepsi\b/, 'Pepsi', '#1d3f8f', '#c8202f'], [/\bcoke\b/, 'Coke', '#101114', '#c8202f'], [/\bbatman\b/, 'Batman', '#101114', '#1d3f8f'], [/\broot ?beer\b/, 'Root Beer', '#101114', '#6b4226'], [/\bsprite\b/, 'Sprite', '#101114', '#1f8f4c']];

const HEBREW_WORDS = { trait: 'טרייט' };

const PART_OF_FIELD = { dialColor: 'dial', strapColor: 'strap', handColor: 'hands', markerColor: 'markers', bezelColor: 'bezel', chapterColor: 'chapter ring', bridgeColor: 'bridges', coating: 'case', caseMaterial: 'case', ...Object.fromEntries(Object.entries(TINTS).map(([k, v]) => [k, v.part])) };
const partWord = (field) => PART_OF_FIELD[field] ?? null;
const COLOUR_FIELDS = ['dialColor', 'strapColor', ...Object.keys(TINTS)];
const PART_NAMES = '(seconds hand|hands?|dial|face|strap|band|bezel|case|crown|markers?|numbers|numerals|stitching|lume|buckle|rotor|bridges|chapter ring|lining|pushers)';

/**
 * What this turn leaves for the next one to refer to: the last part and colour touched, the last nudge, the last thing added.
 * `changes` is the reply's own list ({ field, from, to }), `before` and `after` the designs.
 */
export function lastOf(before, after, nudge = null) {
  if (!before || !after) return null;
  const b = normalize(before), a = normalize(after);
  const changed = Object.keys(a).filter((k) => a[k] !== b[k]);
  if (!changed.length) return null;
  const colour = changed.filter((k) => COLOUR_FIELDS.includes(k) && isHex(a[k])).at(-1) ?? null;
  const toned = !colour ? changed.find((k) => ['handColor', 'markerColor', 'bezelColor'].includes(k)) ?? null : null;
  const added = changed.includes('dateWindow') && a.dateWindow ? 'date' : changed.includes('details') && readDetails(a.details).length > readDetails(b.details).length ? 'detail' : changed.includes('engraving') && a.engraving ? 'engraving' : null;
  return { ...(colour && { field: colour, from: b[colour], to: a[colour] }), ...(toned && { field: toned, from: b[toned], to: a[toned], tone: true }), ...(nudge && { nudge }), ...(added && { added }), fields: changed.slice(0, 8) };
}

const NUDGE_WORDS = '(lighter|paler|brighter|darker|deeper|warmer|cooler|colder|softer|more muted|more vivid|more saturated|less saturated|stronger|richer)';
const YES = /^(yes|yeah|yep|yup|correct|right|exactly|that.?s (right|it|correct)|sure|ok|okay|indeed)\b[ ,.!]*(please|i did|i do|that is what i meant)?[ .!]*$/;

/**
 * A short reply that only makes sense after the turn before it ("more", "no, silver", "not that, the hands", "same for the strap",
 * "remove it", "yes") is turned into the full sentence it stands for. Returns { words, patch, note } or null when it is not one.
 */
export function followUp(words, st = {}, base = null) {
  const w = String(words ?? '').toLowerCase().replace(/[.!]+$/, '').trim();
  const last = st?.last ?? null, ask = st?.ask ?? null;
  if (ask?.kind === 'budget' && YES.test(w)) return { words: `my budget is ${ask.value} ${ask.currency ?? 'dollars'}`, patch: {} };
  if (ask?.kind === 'budget' && /^(no|nope|not (a |my )?budget)\b[ ,.!]*$/.test(w)) return { say: `Then tell me what ${ask.value} is: a size in millimetres (“make it ${Math.min(60, Math.max(24, ask.value))} mm”), a depth in metres, or something else?`, patch: {} };
  if (!base || !last) return null;
  const part = last.field ? partWord(last.field) : null;
  // "more", "a bit more", "keep going"
  if (/^(a (bit|little|touch) |even |much |still |some )?(more|further|again|keep going|more of that|more of the same|go on)( please)?$/.test(w)) {
    if (last.nudge && part && ['dialColor', 'strapColor'].includes(last.field)) return { words: `${/^(a (bit|little|touch))/.test(w) ? 'a bit ' : ''}${last.nudge} ${part}`, patch: {} };
    if (last.bold) return { words: 'bolder', patch: {} };
    return null;
  }
  // "darker", "a bit lighter": the colour last touched, when it is the dial or the strap (free colours on other parts are flex.js's own follow-up)
  const nudge = w.match(new RegExp(`^(?:make it |a (?:bit|little|touch|shade) |slightly |much |a lot |far |even |go |just )*${NUDGE_WORDS}(?: please)?$`));
  if (nudge && part && ['dialColor', 'strapColor'].includes(last.field)) return { words: `${w.replace(/ please$/, '')} ${part}`, patch: {} };
  if (!last.field || (!isHex(last.to) && !last.tone)) {
    // "remove it", "take it off"
    if (/^(remove|delete|erase|drop|lose|take|get rid of) (it|that|this)( off| away| out| again)?( please)?$/.test(w) && last.added) return removeLast(last, base);
    return null;
  }
  // "not that, the hands" / "no, the strap" / "I meant the hands": the colour goes back where it was and onto the part meant
  const other = w.match(new RegExp(`^(?:no|nope|not that|not the [a-z]+|not there|sorry|oops|wrong|i meant|i mean|no i meant|i said)[, ]*(?:i meant |i mean |but |on |only |just )*(?:the |my )?${PART_NAMES}(?: not the [a-z]+)?$`));
  if (other && isHex(last.to)) return { words: `${last.to} ${other[1]}`, patch: { [last.field]: last.from }, note: `I put the ${part} back as it was.` };
  // "same for the strap", "and the hands too", "the bezel as well"
  const same = w.match(new RegExp(`^(?:and |also |now )?(?:do |make )?(?:the )?same (?:colou?r )?(?:for|on|with|to|as) (?:the |my )?${PART_NAMES}(?: too| as well| also)?$`))
    ?? w.match(new RegExp(`^(?:and |also |now )+(?:the |my )?${PART_NAMES}(?: too| as well| also)?$`)) ?? w.match(new RegExp(`^(?:the |my )?${PART_NAMES} (?:too|as well|also)$`));
  if (same && isHex(last.to)) return { words: `${last.to} ${same[1]}`, patch: {} };
  // "no, silver" / "actually green" / "make it red instead": another colour for the part just coloured
  const bare = w.match(/^(?:no|nope|not [a-z]+|actually|rather|instead|hmm|or|maybe|try|i prefer|i(?:’|')?d prefer|better|make it|change it to|go with)?[, ]*(?:make it |try |in )?(.+?)(?: instead| please| rather)*$/);
  if (bare && part && /^(no|nope|not|actually|rather|instead|hmm|or|maybe|try|i prefer|i.?d prefer|better|make it|change it to|go with)\b/.test(w)) {
    const cs = coloursIn(bare[1]);
    if (cs.length === 1 && cs[0].index === 0 && cs[0].len >= bare[1].trim().length) return { words: `${bare[1].trim()} ${part}`, patch: {} };
    if (/^(silver|gold|gilt|black|white|blued|rhodium)$/.test(bare[1].trim())) return { words: `${bare[1].trim()} ${part}`, patch: {} };
  }
  if (/^(remove|delete|erase|drop|lose|take|get rid of) (it|that|this)( off| away| out| again)?( please)?$/.test(w)) return removeLast(last, base);
  return null;
}
function removeLast(last, base) {
  if (last.added === 'date') return { words: 'remove the date', patch: {} };
  if (last.added === 'detail') { const list = readDetails(base.details); return { words: '', patch: { details: writeDetails(list.slice(0, -1)) }, did: 'Done: I took off what was added last.' }; }
  if (last.added === 'engraving') return { words: 'remove the engraving', patch: {} };
  if (last.field && isHex(last.to)) return { words: '', patch: { [last.field]: last.from }, did: `Done: the ${partWord(last.field)} ${/s$/.test(partWord(last.field)) ? 'are' : 'is'} back as ${/s$/.test(partWord(last.field)) ? 'they were' : 'it was'}.` };
  return null;
}

// ---------- the everyday vocabulary ----------
const lugsFor = (base) => LUG_WIDTHS.filter((w) => !validate(normalize({ ...base, lugWidth: w })).some((i) => i.id === 'lug-fit'));
const slimHand = { leaf: 'baton', sword: 'baton', mercedes: 'sword', cathedral: 'sword', dauphine: 'baton', breguet: 'leaf', syringe: 'baton', openworked: 'baton', baton: 'baton' };
const boldHand = { baton: 'sword', leaf: 'dauphine', dauphine: 'sword', breguet: 'dauphine', syringe: 'sword', sword: 'sword', mercedes: 'mercedes', cathedral: 'cathedral', openworked: 'sword' };

/**
 * The everyday requests, read on a watch that exists. Returns
 * { words, brief, patch, dids, shorts, notes, ask, keep } : `words` and `brief` with what was read taken out (so no later
 * reader takes "22 mm strap" for a case size), `patch` the design values, `dids` one true sentence per thing done,
 * `ask` a question that must be answered before anything is drawn.
 */
export function plainWish({ words, brief, base, current }) {
  let w = ` ${numberWords(String(words ?? '').toLowerCase())} `, b = String(brief ?? '');
  // interjections never split a request: "make the hands, please, red"
  w = w.replace(/,? ?\b(please|pls|plz|kindly|if you can|if possible|thanks|thank you)\b,? ?/g, ' ').replace(/\b(um+|uh+|er+m?|hmm+|like,|so like|you know)\b/g, ' ').replace(/\s+/g, ' ').replace(/^(?! )/, ' ');
  // one stone is still a stone: "one blue crystal, one white"
  w = w.replace(/\b(one|each|every other|a single|every second) ((?:[a-z#0-9-]+ )?)crystal\b(?! (glass|shape))/g, '$1 $2crystals');
  const patch = {}, dids = [], shorts = [], notes = [];
  let ask = null;
  const d = base;
  const take = (re) => { const m = w.match(re); if (m) w = w.replace(m[0], ' '); return m; };
  const has = (re) => { const m = w.match(re); return m && !NEG.test(w.slice(0, m.index)) ? m : null; };
  const negated = (re) => { const m = w.match(re); return m && NEG.test(w.slice(0, m.index)) ? m : null; };
  if (!current) return { words: w.replace(/\s+/g, ' ').trim(), brief: b, patch, dids, shorts, notes, ask };
  // words to be engraved or written are text, never a request: the readers of text take the sentence whole
  if ((/["“”]/.test(b) || /\b(engrav\w*|inscri\w+)\b/.test(w)) && !/\bin (hebrew|arabic|chinese|persian|hindi|thai)\b|\bnumerals?\b/.test(w)) return { words: String(words ?? ''), brief: b, patch, dids, shorts, notes, ask };
  const x = derive(d), cal = CALIBERS[d.caliber];

  // ----- strap width: the strap sits between the lugs, so its width is never the width of the case -----
  const sw = w.match(/\b(\d{1,2}(?:\.\d)?) ?mm (?:wide |width )?(?:strap|band|bracelet|lugs?|lug width)\b/) ?? w.match(/\b(?:strap|band|bracelet|lug width|lugs)\b[^.;\d]{0,24}?(\d{1,2}(?:\.\d)?) ?mm\b(?: wide)?/);
  if (sw && !/\b(case|watch|dial)\b[^.;]{0,12}\d/.test(w.replace(sw[0], ' '))) {
    const n = Number(sw[1]), fits = lugsFor(d), near = fits.reduce((a, c) => (Math.abs(c - n) < Math.abs(a - n) ? c : a), fits[0] ?? d.lugWidth);
    if (near === n && n !== d.lugWidth) { patch.lugWidth = n; dids.push(`Done: the strap is now ${n} mm wide (it was ${d.lugWidth} mm).`); }
    else if (n === d.lugWidth) dids.push(`The strap is already ${n} mm wide.`);
    else {
      const widest = Math.max(...fits);
      if (near !== d.lugWidth) patch.lugWidth = near;
      dids.push(n > widest
        ? `A ${n} mm strap cannot be fitted to a ${d.caseDiameter} mm case: the strap sits between the lugs, and ${n > d.caseDiameter ? 'it would be wider than the watch itself' : 'no metal would be left for them'}. ${near !== d.lugWidth ? `I made it ${near} mm, the widest that works` : `It stays ${d.lugWidth} mm, the widest that works`}; a wider strap needs a wider case.`
        : `Straps are cut in standard widths, so ${n} mm becomes ${near} mm${near === d.lugWidth ? ', which is what your watch has' : ` (it was ${d.lugWidth} mm)`}.`);
    }
    w = w.replace(sw[0], ' ');
  }

  // ----- hour numerals in another script, drawn figure by figure -----
  const script = Object.keys(SCRIPTS).find((k) => SCRIPTS[k].re.test(w) && !/\b(movement|calib\w+|made in|strap|leather)\b/.test(w));
  if (script) {
    const made = scriptNumerals(script, d);
    Object.assign(patch, made.patch);
    dids.push(`Done: the hours are ${script} numerals now (${SCRIPTS[script].glyphs.slice(1, 4).join(' ')} …), printed ${made.all ? 'at all twelve hours' : `at ${made.n} hours`}.`);
    if (!made.all) shorts.push('The other hours are left free for the date window and the details already on the dial.');
    w = w.replace(new RegExp(SCRIPTS[script].re.source, 'g'), ' ').replace(/\b(numbers?|numerals?|digits?|like|on the dial|script)\b|[\u0660-\u0669\u06f0-\u06f9]+/g, ' ');
  }
  // ----- "write Trait in Hebrew": the word itself in Hebrew letters, never Hebrew hour numerals -----
  const heb = /\b(aleph|alef|numerals?|numbers?|letters as|hours?)\b/.test(w) ? null : w.match(/\b(?:write|print|put|spell|engrave|add)\b[^.;]{0,6}?\b([a-z0-9"“”' -]{1,40}?)\s+in hebrew(?: letters| script)?\b/);
  if (heb) {
    const said = heb[1].replace(/^(the (word|name|text|brand) |my (name|brand) )/, '').replace(/["“”']/g, '').trim();
    const known = HEBREW_WORDS[said] ?? (/[\u0590-\u05ff]/.test(b) ? b.match(/[\u0590-\u05ff][\u0590-\u05ff "'־-]*/)?.[0].trim() : null);
    if (known) {
      const where = /\b(case ?back|on the back|back of)\b/.test(w) ? 'back' : 'dial';
      if (where === 'dial') {
        const list = readDetails(d.details).filter((m) => !(m.kind === 'text' && m.text === known));
        patch.details = writeDetails([...list, { kind: 'text', host: 'dial', text: known, x: 0, y: r1(-(x.dialD / 2) * 0.42), size: r1(Math.max(1.2, x.dialD * 0.06)), technique: 'printed' }]);
        dids.push(`Done: “${known}” is printed on the dial, under 12.`);
        shorts.push(`That is “${cap(said)}” in Hebrew letters; type it yourself in Hebrew if you spell it differently.`);
      } else { patch.engraving = known; dids.push(`Done: “${known}” is engraved on the back.`); }
    } else ask = { message: `How is “${said}” written in Hebrew? Type it in Hebrew letters and I print exactly that on the ${/\bback\b/.test(w) ? 'back' : 'dial'}.`, suggestions: ['Hebrew numerals', 'Print it in English instead'] };
    w = w.replace(heb[0], ' ').replace(/\bon the (dial|back|case ?back)\b/, ' ');
  }

  // ----- hands -----
  if (take(/\b(skeleton(i[sz]ed)?|open[ -]?work(ed)?|pierced|hollow|see[ -]through) hands\b/)) { if (d.handStyle !== 'openworked') { patch.handStyle = 'openworked'; dids.push('Done: the hands are openworked (pierced along their length).'); } else dids.push('The hands are already openworked.'); }
  const handW = take(/\b(thinner|slimmer|finer|narrower|more delicate|thicker|bolder|wider|fatter|chunkier|bigger|larger|smaller) hands\b|\bhands\b[^.;]{0,10}\b(thinner|slimmer|finer|narrower|thicker|bolder|wider|fatter|chunkier)\b/);
  if (handW) {
    const slim = /thin|slim|fine|narrow|delicate|smaller/.test(handW[0]), to = (slim ? slimHand : boldHand)[d.handStyle] ?? d.handStyle;
    if (to !== d.handStyle) { patch.handStyle = to; dids.push(`Done: the hands are now ${OPTIONS.handStyle[to].toLowerCase()} hands, ${slim ? 'the slimmest shape' : 'a broader shape'} (they were ${OPTIONS.handStyle[d.handStyle].toLowerCase()}).`); }
    else dids.push(`The ${OPTIONS.handStyle[d.handStyle].toLowerCase()} hands are already the ${slim ? 'slimmest' : 'broadest'} shape drawn; a ${slim ? 'finer' : 'heavier'} cut is the watchmaker’s to make, and I can note it.`);
  }
  if (take(/\b(pencil|stick) hands\b/)) { patch.handStyle = 'baton'; dids.push('Done: baton hands.'); }
  const noHands = take(/\b(no hands|without (any )?hands|remove the hands|hands[- ]?less|handless)\b/);
  if (noHands) {
    const list = readDetails(d.details).filter((m) => !(m.kind === 'custom' && /no hands/.test(m.text)));
    patch.details = writeDetails([...list, { kind: 'custom', host: 'dial', text: 'No hands: the time on turning discs' }]);
    patch.customWork = G.setNote(d.customWork, 'Display', 'no hands: hours and minutes on turning discs read at a fixed mark (custom work)');
    dids.push('A watch without hands can be made: the hours and minutes turn on discs and are read at a fixed mark, which is custom work for a specialist.');
    shorts.push('This drawing cannot take the hands away yet (its limit, not the watchmaker’s), so it is marked on the dial as a labelled note.');
  }

  // ----- crystal -----
  const glass = /\b(crystal|glass)\b/.test(w);
  if (has(/\b(acrylic|plexi(glass)?|hesalite|perspex)\b/)) { patch.crystal = 'acrylic'; take(/\b(acrylic|plexi(glass)?|hesalite|perspex)( crystal| glass)?\b/); }
  else if (has(/\bmineral( glass| crystal)?\b/)) { patch.crystal = 'mineral'; take(/\bmineral( glass| crystal)?\b/); }
  else if (has(/\bsapphire (crystal|glass)\b/) && !/\bback\b/.test(w)) { patch.crystal = 'sapphire'; w = w.replace(/\bsapphire (crystal|glass)\b/, ' crystal '); }
  if (has(/\b(double[ -])?domed?\b/) && (glass || !/\b(dial|back|case)\b/.test(w))) { patch.crystalShape = 'domed'; take(/\b(double[ -])?domed?( crystal| glass| sapphire)?\b/); }
  else if (has(/\bbox(ed)?[ -]?(shaped )?(crystal|glass|sapphire)\b|\b(crystal|glass)\b[^.;]{0,10}\bbox(ed)?\b/)) { patch.crystalShape = 'box'; take(/\bbox(ed)?[ -]?(shaped )?(crystal|glass|sapphire)?\b/); }
  else if (has(/\bflat (crystal|glass|sapphire)\b|\b(crystal|glass)\b[^.;]{0,10}\bflat\b/)) { patch.crystalShape = 'flat'; take(/\bflat( crystal| glass| sapphire)?\b/); }
  const ar = w.match(/\b(anti[ -]?reflecti(ve|on)|anti[ -]?glare|non[ -]?reflective|\bar\b)( coating| coat| treatment)?\b/);
  if (ar) {
    patch.arCoating = NEG.test(w.slice(0, ar.index)) ? 'none' : /\b(both|two|double|each) (sides?|faces?)\b|\bdouble\b|\binside and out/.test(w) ? 'both' : /\b(inside|inner|one side|underside)\b/.test(w) ? 'inside' : d.arCoating === 'none' ? 'inside' : 'both';
    w = w.replace(ar[0], ' ').replace(/\b(no|without|remove the|on|both|two|double|each|inside|inner|one) ?(sides?|faces?)?\b/g, ' ');
  }
  if (glass && Object.keys(patch).some((k) => ['crystal', 'crystalShape', 'arCoating'].includes(k))) w = w.replace(/\b(crystal|glass)\b/g, ' ');

  // ----- crown -----
  if (has(/\bscrew(ed)?[ -]?(down|in)( crown)?\b|\bscrewed crown\b/)) { patch.crown = 'screw-down'; take(/\bscrew(ed)?[ -]?(down|in)?( crown)?\b/); }
  else if (has(/\bpush[ -]?pull( crown)?\b/)) { patch.crown = 'push-pull'; take(/\bpush[ -]?pull( crown)?\b/); }
  if (has(/\b(conical|pilot|diamond[- ]shaped) crown\b/)) { patch.crownStyle = 'conical'; take(/\b(conical|pilot|diamond[- ]shaped) crown\b/); }
  if (has(/\bknurled crown\b/)) { patch.crownStyle = 'knurled'; take(/\bknurled crown\b/); }
  // a colour said of the cabochon is the stone in the crown, never the dial
  const cab = w.match(/\b([a-z]+ )?cabochon\b/);
  if (cab && coloursIn(cab[0]).length) { const c = coloursIn(cab[0])[0]; patch.crownStyle = 'cabochon'; shorts.push(`The cabochon is drawn in the catalogue’s blue; your ${c.name} stone is noted for the watchmaker.`); if (!/blue|sapphire/.test(c.name)) patch.customWork = G.setNote(patch.customWork ?? d.customWork, 'Crown cabochon', `${c.name} (${c.hex})`); else shorts.pop(); w = w.replace(cab[0], ' cabochon '); }

  // ----- case -----
  const blackCase = take(/\b(all[ -])?black(ened)? (case|watch|metal)\b|\b(case|watch)\b (in|to|be) black\b|\bblacken the case\b/);
  if (blackCase) { if (CASE_MATERIALS[d.caseMaterial].coatable !== false && /steel|titanium/.test(d.caseMaterial)) patch.coating = 'dlc-black'; else Object.assign(patch, { caseTint: '#101114', caseTintKind: 'cerakote' }); }
  if (has(/\b(mirror[ -]?)?polish(ed)?\b[^.;]{0,12}\b(case|watch|finish)\b|\bshiny (case|watch)\b|\bcase\b[^.;]{0,10}\b(polished|shiny|mirror)\b/) && !/\bbuckle|clasp|bezel\b/.test(w)) { patch.caseFinish = /brushed and polished|polished and brushed/.test(w) ? 'mixed' : 'polished'; take(/\b(mirror[ -]?)?polish(ed)?( finish)?\b|\bshiny\b|\bmirror\b/); }
  else if (has(/\b(bead[ -]?blast(ed)?|sand[ -]?blast(ed)?|matte?) (case|finish on the case)\b|\bcase\b[^.;]{0,10}\b(matte?|bead[ -]?blasted)\b/)) { patch.caseFinish = 'beadblast'; take(/\b(bead[ -]?blast(ed)?|sand[ -]?blast(ed)?|matte?)\b/); }
  else if (has(/\bbrush(ed)?\b[^.;]{0,12}\b(case|watch)\b|\bcase\b[^.;]{0,10}\bbrushed\b|\bsatin (case|finish)\b/) && !/\bbuckle|clasp\b/.test(w)) { patch.caseFinish = 'brushed'; take(/\bbrush(ed)?( finish)?\b|\bsatin( finish)?\b/); }
  const lugs = w.match(/\b(longer|long|shorter|short|stubby|regular|normal) lugs\b|\blugs\b[^.;]{0,8}\b(longer|shorter)\b/);
  if (lugs) { patch.lugLength = /long/.test(lugs[0]) ? 'long' : /short|stubby/.test(lugs[0]) ? 'short' : 'regular'; w = w.replace(lugs[0], ' '); }
  const wood = take(/\bwood(en)? (case|watch)\b|\bcase\b[^.;]{0,12}\b(of|in|from|out of) wood\b|\bwood(en)?\b(?=[^.;]{0,6}\bcase\b)/);
  if (wood) {
    Object.assign(patch, { caseTint: '#7a5230', caseTintKind: 'lacquer', customWork: G.setNote(patch.customWork ?? d.customWork, 'Case', 'wood: stabilised hardwood over a steel inner case, 30 m at most') });
    dids.push('Drawn: the case in a wood brown. A wooden case is made as stabilised hardwood over a steel inner case, sealed to 30 m at most.');
    shorts.push('The grain itself is not drawn (a limit of the drawing); the wood is written for your watchmaker.');
    w = w.replace(/\b(make|made|out of|of|from)\b/g, ' ');
  }

  // ----- bezel -----
  if (take(/\b(remove|get rid of|lose|drop|delete|no|without)\b[^.;]{0,12}\bbezel (numbers|numerals|markings?|scale|insert)\b|\b(plain|smooth|clean|polished|simple|unmarked) bezel\b|\bbezel\b[^.;]{0,10}\b(plain|smooth|clean|unmarked)\b/)) patch.bezel = 'smooth';
  else if (has(/\b(dive|diving|diver.?s?|rotating|unidirectional|count[- ]?up|timing) bezel\b/)) { patch.bezel = 'dive'; take(/\b(dive|diving|diver.?s?|rotating|unidirectional|count[- ]?up|timing) bezel\b/); }
  else if (has(/\btachy(meter|metre)?( bezel| scale)?\b/)) { patch.bezel = 'tachymeter'; take(/\btachy(meter|metre)?( bezel| scale)?\b/); }
  else if (has(/\b(gmt|24[ -]?hour|24h) bezel\b/)) { patch.bezel = 'gmt'; take(/\b(gmt|24[ -]?hour|24h) bezel\b/); }
  const nick = BEZEL_NICKS.find(([re]) => re.test(w));
  if (nick) {
    const [, name, top, low] = nick;
    const list = readDetails(d.details).filter((m) => !(m.kind === 'sector' && m.host === 'bezel'));
    Object.assign(patch, { bezelTint: top, details: writeDetails([...list, { kind: 'sector', host: 'bezel', colour: low, from: 90, to: 270, r0: 0, r1: 1 }]) });
    if (!['dive', 'gmt'].includes(patch.bezel ?? d.bezel)) patch.bezel = 'gmt';
    dids.push(`Done: a “${name}” bezel, ${nameOf(top)} above and ${nameOf(low)} below.`);
    w = w.replace(nick[0], ' ').replace(/\bbezel\b/, ' ');
  }

  // ----- dial -----
  if (take(/\bmother[ -]of[ -]pearl\b(?= ?(dial|face|$))|\bmop (dial|face)\b|\bpearl (dial|face)\b/)) { patch.dialFinish = 'mop'; w = w.replace(/\b(dial|face)\b/, ' '); }
  if (take(/\b(less|not so|not too|not|no longer|a little less|a bit less) (shiny|glossy|reflective|bright)\b|\bless shine\b|\bno shine\b/) && /\bdial|face\b/.test(w)) { patch.dialFinish = 'matte'; w = w.replace(/\b(dial|face)\b/, ' '); }
  else if (has(/\bmatte?\b[^.;]{0,14}\b(dial|face)\b|\b(dial|face)\b[^.;]{0,10}\bmatte?\b/)) { patch.dialFinish = 'matte'; take(/\bmatte?\b/); }
  else if (has(/\b(glossy|shiny|gloss|lacquered) (dial|face)\b/)) { patch.dialFinish = 'lacquer'; take(/\b(glossy|shiny|gloss|lacquered)\b/); }
  const dateOn = w.match(/\b(add|with|want|show|have|put|include|bring back)\b[^.;]{0,14}\bdate( window| display)?\b|^ ?(a )?date( window| display)? ?$/);
  if (dateOn && !NEG.test(w.slice(0, dateOn.index)) && !/\bdate (at|to|disc|wheel)\b/.test(w)) {
    if (d.dateWindow) dids.push('Your watch already shows the date.');
    else if (d.dialFinish === 'skeleton') dids.push('An openworked dial has nothing for a printed date disc to hide behind, so a skeleton carries no date window; a date ring made for the watch is custom work.');
    else {
      patch.dateWindow = true;
      if (!cal.datePos) {
        const id = Object.entries(CALIBERS).filter(([, o]) => o.type === cal.type && o.datePos && ['chrono', 'gmt'].every((k) => !cal.complications.includes(k) || o.complications.includes(k)) && !o.complications.some((k) => ['moonphase', 'powerreserve', 'openheart'].includes(k) && !cal.complications.includes(k)))
          .filter(([id2]) => derive(normalize({ ...d, caliber: id2 })).minCaseD <= d.caseDiameter)
          .sort((p, q) => (p[1].origin === cal.origin ? 0 : 1) - (q[1].origin === cal.origin ? 0 : 1) || Math.abs(p[1].height - cal.height) - Math.abs(q[1].height - cal.height))[0];
        if (id) { patch.caliber = id[0]; shorts.push(`The ${cal.name} has no date, so the movement is now the ${id[1].name}, which does.`); }
        else { delete patch.dateWindow; dids.push(`The ${cal.name} has no date mechanism, and no ${cal.type === 'manual' ? 'hand-wound' : cal.type} movement with one fits this case; say “automatic with a date” and I change the movement.`); }
      }
    }
    w = w.replace(dateOn[0], ' ');
  }

  // ----- markers and lume -----
  if (has(/\bdots?\b[^.;]{0,16}\b(instead|markers?|indices|hours?|numbers|numerals)\b|\b(markers?|indices|numbers|numerals)\b[^.;]{0,12}\b(to|as|into) dots\b/) && !/\binlay|stud|stone/.test(w)) { patch.markers = 'dots'; take(/\bdots?\b[^.;]{0,16}\b(instead of (the )?(numbers|numerals|markers)|markers?|indices|hours?)\b|\b(markers?|indices|numbers|numerals)\b[^.;]{0,12}\b(to|as|into) dots\b/); w = w.replace(/\b(numbers|numerals)\b/, ' '); }
  else if (has(/\b(batons?|sticks?|bars?|lines?|indices)\b[^.;]{0,16}\b(instead of (the )?(numbers|numerals)|markers?|as the hours)\b|\b(baton|stick|bar) (markers?|indices)\b/)) { patch.markers = 'batons'; take(/\b(batons?|sticks?|bars?|lines?|indices)\b[^.;]{0,16}\b(instead of (the )?(numbers|numerals)|markers?|as the hours)\b|\b(baton|stick|bar) (markers?|indices)\b/); }
  if (take(/\b(no|without|remove the|remove|lose the|drop the|delete the) (lume|glow|luminous( paint)?)\b|\bno glow\b|\bnot glow\b/)) patch.lume = 'none';

  // ----- one stone at one hour -----
  const one = w.match(/\b(?:a |one )(?:single |small |little )?(ruby|diamond|sapphire|emerald|pearl|stone|gem)\b[^.;]{0,12}\bat (?:the )?(12|twelve)\b/);
  if (one) {
    const list = readDetails(d.details).filter((m) => !(m.kind === 'stones' && m.host === 'markers' && m.where === 'twelve'));
    const material = { ruby: 'ruby', diamond: 'laboratory diamond', sapphire: 'blue sapphire', emerald: 'emerald', pearl: 'pearl', stone: 'laboratory diamond', gem: 'laboratory diamond' }[one[1]];
    patch.details = writeDetails([...(patch.details ? readDetails(patch.details) : list), { kind: 'stones', host: 'markers', where: 'twelve', material, cut: 'round' }]);
    dids.push(`Done: one ${material} set at 12.`);
    w = w.replace(one[0], ' ');
  }
  // ----- a stripe is a stripe, not the whole dial -----
  const stripe = w.match(/\b(?:(a|one|two|three|2|3) )?(?:(racing|centre|center|vertical|horizontal|diagonal|thin|thick|wide|narrow) )*(?:([a-z#0-9-]+(?: [a-z]+)?) )?(?:racing |centre |center )?stripes?\b[^.;]{0,24}\b(dial|face|strap)\b/);
  if (stripe && !NEG.test(w.slice(0, stripe.index))) {
    const c = coloursIn(stripe[0])[0], host = stripe[4] === 'strap' ? 'strap' : 'dial', n = { two: 2, three: 3, 2: 2, 3: 3 }[stripe[1]] ?? 1;
    const list = readDetails(patch.details ?? d.details).filter((m) => !(m.kind === 'stripe' && m.host === host));
    const angle = /\bhorizontal|across\b/.test(stripe[0]) ? 90 : /\bdiagonal\b/.test(stripe[0]) ? 45 : 0;
    patch.details = writeDetails([...list, { kind: 'stripe', host, colour: c?.hex ?? '#f6f5f0', count: n, angle, ...(/\bthin|narrow\b/.test(stripe[0]) && { size: host === 'dial' ? r1(x.dialD * 0.05) : 1.5 }) }]);
    dids.push(`Done: ${n === 1 ? 'a' : n} ${c ? `${c.name} ` : ''}stripe${n > 1 ? 's' : ''} ${angle === 90 ? 'across' : angle ? 'diagonally across' : 'down'} the ${host}.`);
    w = w.replace(stripe[0], ' ');
  }

  // ----- strap -----
  if (take(/\bvegan\b|\b(no|without|not) (animal )?leather\b|\bleather[- ]free\b|\banimal[- ]free\b/)) {
    if (['calf', 'alligator', 'cordovan', 'lizard', 'ostrich', 'suede'].includes(d.strap)) { patch.strap = /\brubber\b/.test(w) ? 'rubber' : 'canvas'; dids.push(`Done: the leather strap is now ${patch.strap === 'rubber' ? 'rubber' : 'sailcloth canvas'}, with no animal material.`); shorts.push('Rubber, NATO textile and a metal bracelet are the other leather-free choices.'); }
    else dids.push(`Your ${OPTIONS.strap[d.strap].toLowerCase()} is already free of leather.`);
    w = w.replace(/\bstrap\b/, ' ');
  }
  if (take(/\bpadded (strap|band)\b|\b(strap|band)\b[^.;]{0,8}\bpadd(ed|ing)\b/)) { patch.customWork = G.setNote(patch.customWork ?? d.customWork, 'Strap', 'padded'); dids.push('A padded strap is noted for your watchmaker: padding is not drawn (a limit of the drawing).'); }

  // ----- the movement: how it runs, and what it does -----
  const both = /\bmoon[ -]?phase\b/.test(w) && /\bchrono(graph)?\b|\bstopwatch\b/.test(w) && !NEG.test(w.slice(0, w.search(/moon|chrono|stopwatch/)));
  if (both) {
    ask = { message: 'No ready movement carries both a moon phase and a chronograph: together they are custom work on a specialist calibre. Which one shall I draw now: the moon phase or the chronograph? The other is written for your watchmaker.', suggestions: ['Add a moon phase', 'Add a chronograph'] };
    w = w.replace(/\b(add |with )?(a )?moon[ -]?phase\b|\b(add |with )?(a )?(chrono(graph)?|stopwatch)\b|\band\b/g, ' ');
  }
  const offChrono = !both && w.match(/\b(remove|no|without|drop|lose|delete|get rid of|take (off|out|away))\b[^.;]{0,14}\b(chrono(graph)?|stopwatch|sub[ -]?dials?)\b/);
  if (offChrono) {
    if (cal.complications.includes('chrono')) {
      const id = Object.entries(CALIBERS).filter(([, o]) => o.type === cal.type && !o.complications.includes('chrono') && !o.complications.some((k) => ['moonphase', 'powerreserve', 'gmt', 'openheart'].includes(k)))
        .map(([id2, o]) => [id2, o]).filter(([id2]) => derive(normalize({ ...d, caliber: id2 })).minCaseD <= d.caseDiameter).sort((p, q) => (p[1].origin === cal.origin ? 0 : 1) - (q[1].origin === cal.origin ? 0 : 1))[0];
      if (id) { patch.caliber = id[0]; if (d.purpose === 'chrono') patch.purpose = 'everyday'; if (d.bezel === 'tachymeter') patch.bezel = 'smooth'; dids.push(`Done: the chronograph is gone. The movement is now the ${id[1].name}, a plain ${id[1].type === 'manual' ? 'hand-wound' : id[1].type} one${d.bezel === 'tachymeter' ? ', and the tachymeter scale, which only works with a stopwatch, left with it' : ''}.`); }
    } else dids.push('Your watch has no chronograph.');
    w = w.replace(offChrono[0], ' ');
  }
  const onChrono = !both && !offChrono && w.match(/\b(add|with|want|make it|give it|put|include|fit)\b[^.;]{0,12}\b(a )?(chrono(graph)?|stopwatch)\b|^ ?(a )?(chrono(graph)?|stopwatch)( function)? ?$/);
  if (onChrono && !/\b(racing|motorsport|style|look)\b/.test(w)) {
    if (cal.complications.includes('chrono')) dids.push('Your watch already has a chronograph.');
    else {
      const want = /\b(automatic|self[ -]?winding)\b/.test(w) || cal.type === 'automatic' ? ['sellita-sw500-1', 'seagull-st1901'] : ['seagull-st1901', 'sellita-sw500-1'];
      const id = want.find((c) => derive(normalize({ ...d, caliber: c })).minCaseD <= d.caseDiameter) ?? want[0];
      patch.caliber = id;
      const grow = derive(normalize({ ...d, caliber: id })).minCaseD;
      if (grow > d.caseDiameter) { patch.caseDiameter = Math.ceil(grow * 2) / 2; shorts.push(`A chronograph movement is wider, so the case grew to ${patch.caseDiameter} mm (it was ${d.caseDiameter} mm).`); }
      dids.push(`Done: a chronograph, on the ${CALIBERS[id].name}: ${CALIBERS[id].subdials.length} counters on the dial and two pushers beside the crown.`);
      if (!CALIBERS[id].datePos && d.dateWindow) shorts.push('This movement has no date, so the date window is gone.');
    }
    w = w.replace(onChrono[0], ' ');
  }
  // how it runs, said on its own or with "movement": the calibre of that kind that keeps the watch's date and functions
  const origin = G.ORIGINS.some(([, re]) => re.test(w));
  // a word printed on the dial is not the movement: "take the quartz off", "remove the word automatic", "change automatic to …"
  const aboutText = /["“”]/.test(b) || /\b(remove|delete|erase|take (?:off|away|out)|get rid of|drop|hide|lose|no more)\b|\b(?:take|get) [a-z ]{0,24}\b(?:off|away|out)\b|\b(?:quartz|automatic|battery|hand[ -]?wound|mechanical) (?:off|away|out|gone)\b|\b(words?|text|lettering|letters|printed|print|writing|says?|reads?|engrav\w*|writ\w+|inscri\w+)\b|\b(?:change|replace|swap|turn)\b[^.;]{0,24}\b(?:to|with|for|into)\b/.test(w);
  const kind = aboutText || /\b(skelet|open[ -]?work|thin|slim)\w*/.test(w) || origin || patch.caliber ? null : has(/\b(automatic|self[ -]?winding)\b(?! chrono)/) ? 'automatic' : has(/\bquartz\b|\bbattery\b/) ? 'quartz' : has(/\bhand[ -]?w(ou|i)nd(ing)?\b|\bmanual(ly)?[ -]?(wind|wound|winding)?\b|\bwind(ing)? by hand\b/) ? 'manual' : has(/\bmechanical\b/) && cal.type === 'quartz' ? 'automatic' : null;
  if (kind) {
    const name = { automatic: 'automatic', quartz: 'quartz', manual: 'hand-wound' }[kind];
    if (cal.type === kind) dids.push(`Your movement is already ${name}: the ${cal.name}.`);
    else {
      // the calibre of that kind that adds no function nobody asked for (never a chronograph for "hand wound"), keeps the date if it can, and fits
      const extra = (c) => (c.complications ?? []).filter((k) => !['date', 'smallseconds'].includes(k) && !(cal.complications ?? []).includes(k)).length;
      const fits = (cid, date, exact = true) => { const fixed = autofix(normalize({ ...d, caliber: cid, dateWindow: date })); return fixed.design.caliber === cid && (!exact || (fixed.design.caseDiameter === d.caseDiameter && fixed.design.caseShape === d.caseShape)); };
      const ranked = Object.entries(CALIBERS).filter(([, c]) => c.type === kind && !extra(c)).sort(([, p], [, q]) => (Boolean(q.datePos) === Boolean(d.dateWindow)) - (Boolean(p.datePos) === Boolean(d.dateWindow)) || (q.origin === cal.origin) - (p.origin === cal.origin));
      let id = ranked.map(([cid]) => cid).find((cid) => fits(cid, Boolean(d.dateWindow && CALIBERS[cid].datePos))) ?? ranked.map(([cid]) => cid).find((cid) => fits(cid, Boolean(d.dateWindow && CALIBERS[cid].datePos), false)) ?? null;
      let lostDate = Boolean(id && d.dateWindow && !CALIBERS[id].datePos);
      if (!id) { id = G.calibreOf(d, { type: kind }); if (!id && d.dateWindow) { id = G.calibreOf({ ...d, dateWindow: false }, { type: kind }); lostDate = Boolean(id); } }
      if (id) {
        patch.caliber = id; if (lostDate || !CALIBERS[id].datePos) patch.dateWindow = false;
        dids.push(`Done: the movement is now ${name}, the ${CALIBERS[id].name} (it was the ${cal.name}).`);
        if (d.dateWindow && patch.dateWindow === false) shorts.push(`No ${name} movement with a date fits this case, so the date window is gone.`);
        w = w.replace(/\b(automatic|self[ -]?winding|quartz|battery|hand[ -]?w(ou|i)nd(ing)?|manual(ly)?[ -]?(wind|wound|winding)?|wind(ing)? by hand|mechanical)\b/g, ' ').replace(/\b(movement|calibre|caliber|instead|one|version)\b/g, ' ');
      }
    }
    if (cal.type === kind) w = w.replace(/\b(automatic|self[ -]?winding|quartz|battery|hand[ -]?w(ou|i)nd(ing)?|manual|mechanical)\b/g, ' ').replace(/\b(movement|calibre|caliber)\b/g, ' ');
  }

  // sentences for what the table changed without one of its own
  const SAY = {
    crystal: (v) => `the crystal is now ${OPTIONS.crystal[v].toLowerCase()}`, crystalShape: (v) => `the crystal is now ${OPTIONS.crystalShape[v].toLowerCase()}`,
    arCoating: (v) => (v === 'none' ? 'the crystal has no anti-reflective coating now' : v === 'both' ? 'the crystal is anti-reflective on both sides' : 'the crystal is anti-reflective on the inside'),
    crown: (v) => `the crown is now ${v === 'screw-down' ? 'screw-down' : 'push-pull'}`, crownStyle: (v) => `a ${OPTIONS.crownStyle[v].toLowerCase()}`,
    coating: () => 'the case is black (a hard DLC coating)', caseTint: () => null, caseFinish: (v) => `the case is now ${OPTIONS.caseFinish[v].toLowerCase()}`, lugLength: (v) => `${OPTIONS.lugLength[v].toLowerCase()}`,
    bezel: (v) => (v === 'smooth' ? 'the bezel is plain and smooth now, with no scale' : `a ${v === 'dive' ? 'turning dive' : v === 'gmt' ? '24-hour' : v} bezel`), dialFinish: (v) => `the dial is now ${OPTIONS.dialFinish[v].toLowerCase()}`,
    dateWindow: (v) => (v ? 'a date window' : null), markers: (v) => (v === 'dots' ? 'dots at the hours' : v === 'batons' ? 'baton markers at the hours' : null), lume: (v) => (v === 'none' ? 'no luminous paint' : null),
  };
  const have = [], fresh = [];
  for (const k of Object.keys(SAY)) {
    if (!(k in patch)) continue;
    if (patch[k] === d[k]) { have.push(k); delete patch[k]; continue; }
    if (dids.some((t) => /^Done|^Drawn/.test(t)) && ['bezel', 'markers', 'caseTint', 'dateWindow', 'caliber'].includes(k) && (nick || script || wood)) continue;
    const s = SAY[k](patch[k]); if (s) fresh.push(s);
  }
  if (blackCase && patch.caseTint) fresh.push('the case is black');
  if (fresh.length) dids.unshift(`Done: ${fresh.join('; ')}.`);
  const ALREADY = { crystal: (v) => `the crystal is already ${OPTIONS.crystal[v].toLowerCase()}`, crystalShape: (v) => `the crystal is already ${OPTIONS.crystalShape[v].toLowerCase()}`, crown: (v) => `the crown is already ${v}`, caseFinish: (v) => `the case is already ${OPTIONS.caseFinish[v].toLowerCase()}`, bezel: (v) => `the bezel is already ${v === 'smooth' ? 'plain' : `a ${v} bezel`}`, dialFinish: (v) => `the dial is already ${OPTIONS.dialFinish[v].toLowerCase()}`, lume: () => 'there is already no luminous paint', markers: (v) => `the hours are already ${v}`, arCoating: () => 'the anti-reflective coating is already like that', coating: () => 'the case is already black', lugLength: (v) => `the lugs are already ${v}`, crownStyle: (v) => `the crown is already a ${OPTIONS.crownStyle[v].toLowerCase()}` };
  if (have.length && !fresh.length && !dids.length) dids.push(`${cap(have.slice(0, 2).map((k) => ALREADY[k]?.(d[k]) ?? `the ${k} is already so`).join(', and '))}.`);
  return { words: w.replace(/\s+/g, ' ').trim(), brief: b, patch, dids, shorts, notes, ask };
}

// ---------- what physics refuses, said with its reason and the nearest thing that can be built ----------
/** A request no material can meet. Returns { message, detail, suggestions } or null. Budget, taste and catalogue never appear here: only physics. */
export function physicsNo(words, base) {
  const w = ` ${String(words ?? '').toLowerCase()} `;
  const d = base ? normalize(base) : null, x = d ? derive(d) : null;
  if (/\bperpetual motion\b|\bnever needs? (any )?(energy|winding|power|to be wound|a battery or winding)\b|\b(without|no|zero) (any )?energy\b|\bruns? (forever|for ever)\b|\bnever stops?\b/.test(w)) {
    return { message: 'That cannot be built: every watch spends energy at each tick, and it must come from somewhere (your wrist, the crown, a battery or light). The nearest thing that works is an automatic, wound by wearing it, or a light-powered movement that runs about six months in the dark. Shall I fit one of them?', suggestions: ['Automatic', 'Solar movement'] };
  }
  if (/\b(crystal|glass)\b[^.;]{0,24}\b(steel|metal|gold|titanium|bronze|platinum)\b[^.;]{0,40}\bsee\b|\b(transparent|see[ -]through|clear) (steel|metal|gold|titanium|bronze|platinum)\b|\b(steel|metal|gold|titanium)\b[^.;]{0,16}\b(i can|you can|to) see through\b/.test(w)) {
    return { message: `That cannot be built: metal is opaque, so no light passes through it at any thickness a watch could carry. The clear material nearest to metal in hardness is sapphire${d ? `, which ${d.crystal === 'sapphire' ? 'your crystal already is' : 'I can fit as the crystal'}` : ''}. A sapphire back shows the movement too.`, suggestions: d?.crystal === 'sapphire' ? ['See-through back', 'Domed sapphire crystal'] : ['Sapphire crystal', 'See-through back'] };
  }
  // what no watch can do, whatever it is made of: said as impossible, never passed to a watchmaker as bespoke work
  const never = [
    [/\b(float|floats|floating|hover|hovers|hovering|levitat\w+|fly|flies|flying)\b(?! (?:tourbillon|bridge|lugs?|dial|hour|markers?|numerals?))|\banti[- ]?gravity\b/, 'float in the air: every material has weight, and nothing a wrist can carry cancels gravity'],
    [/\b(?:tell|tells|show|shows|read|reads|give|gives|know|knows)(?: me)?(?: the)? time (?:by|with|through|from) (?:smell|scent|taste|telepathy|thought|magic)\b|\bsmell the time\b/, 'tell the time by smell: a watch shows the time to the eye (hands and numerals), to the ear (a chime) or to a fingertip (a dial made to be touched)'],
    [/\b(?:stop|stops|freeze|freezes|reverse|reverses|turn back|turns back) (?:the )?time\b|\btime[- ]?travel\w*\b|\bgo(?:es)? back in time\b/, 'stop or turn back time: it only counts the time that passes'],
    [/\binvisible (?:watch|case)\b|\b(?:watch|case|it) (?:that is |to be |be |is )?(?:completely |fully |totally )?invisible\b|\bmake (?:it|the watch|the case) invisible\b/, 'be invisible: every material a case can be made of reflects or bends light'],
    [/\bindestructible\b|\bunbreakable\b|\bcan(?:not|[’']t) (?:ever )?(?:break|scratch)\b|\bnever (?:breaks?|scratch(?:es)?)\b/, 'be unbreakable: sapphire and hardened steel resist scratches, but every material gives way at some force'],
  ].filter(([re]) => re.test(w)).map(([, why]) => why);
  if (never.length) return { message: `That is not possible: no watch can ${never.join('; and no watch can ')}.${d ? ' Your watch is unchanged.' : ''}`, suggestions: d ? ['How heavy is it?', 'Bolder ideas'] : [] };
  const grams = w.match(/\b(?:weigh(?:s|ing)?|weight)\b[^.;\d]{0,24}(\d{1,3}(?:\.\d)?) ?(?:g|grams?|gr)\b|\b(\d{1,3}(?:\.\d)?) ?(?:g|grams?)\b/);
  const nothing = /\bweigh(s|ing)? (nothing|zero|0)\b|\bweightless\b|\bno weight\b|\bzero grams?\b/.test(w);
  if (d && (nothing || (grams && /\bweigh|weight|gram|light\b/.test(w)))) {
    const want = nothing ? 0 : Number(grams[1] ?? grams[2]);
    const gold = /\bgold\b/.test(w) || CASE_MATERIALS[d.caseMaterial].precious;
    const as = (m) => derive(autofix({ ...d, caseMaterial: m, coating: 'none' }).design).weight;
    const here = /\bgold\b/.test(w) && !CASE_MATERIALS[d.caseMaterial].precious ? as('gold-yellow') : x.weight;
    const light = Math.min(as('titanium-5'), as('forged-carbon')), lightName = as('forged-carbon') < as('titanium-5') ? 'forged carbon' : 'titanium';
    if (want < light) {
      return { message: `That cannot be built: ${nothing ? 'every material has weight' : `${want} g is less than the movement, crystal and strap weigh on their own`}${gold && !nothing ? `, and 18K gold is about 15.5 g per cubic centimetre, so this case in gold comes to about ${here} g` : ''}. The lightest this watch can be is about ${light} g, in ${lightName}. Shall I make the case ${lightName}?`, suggestions: [`${cap(lightName === 'titanium' ? 'titanium' : 'carbon')} case`, 'Make it thinner', 'How heavy is it?'] };
    }
  }
  return null;
}

// ---------- a message nobody could read: one clear question, never silence and never a note ----------
const GREET = /^(hi|hello|hey|shalom|good (morning|evening|afternoon)|hiya|yo)\b[ !.,]*$/;
const THANKS = /^(thanks?( you)?( so much| a lot| very much)?|perfect|great|lovely|love it|i love it|beautiful|amazing|wonderful|awesome|nice|cool|ok|okay|good|super|exactly|that.?s (it|perfect|great|right)|looks? (great|good|perfect|amazing))\b[ ,!.]*(thanks?( you)?)?[ !.]*$/;
/**
 * The reply to words that name no change. Always says what was not understood and asks ONE question that can be answered in a word.
 * Returns { message, suggestions, ask? } : `ask` is remembered so that "yes" answers it.
 */
export function unclear(brief, words, base) {
  const said = String(brief ?? '').trim().replace(/\s+/g, ' ').slice(0, 60), w = String(words ?? '').toLowerCase().trim();
  const d = base ? normalize(base) : null;
  if (GREET.test(w)) return { message: 'Hello. Tell me what to change on the watch, in your own words: a colour, a size, a material, a drawing on the dial. Or ask me anything about it.', suggestions: null };
  if (THANKS.test(w)) return { message: 'A pleasure. When you are happy with it, press “Get offers” and verified watchmakers will send proposals; or keep changing anything you like.', suggestions: null };
  // a bare figure, or a figure tied to a word that is not a watch part: most often a budget said aloud
  const num = w.match(/^(?:[a-z' ]{0,30}?\b(?:is|are|was|of|at|about|around|=)\s+)?[$€£₪]?(\d{2,6})(?:[.,]\d+)?\s*(k|dollars?|usd|euros?|eur|shekels?|nis|pounds?)?[ .!?]*$/);
  if (num && !/\b(mm|cm|metres?|meters?|wrist|case|strap|thick)\b/.test(w)) {
    const n = Number(num[1]) * (num[2] === 'k' ? 1000 : 1);
    const size = n >= 24 && n <= 60;
    return { message: `I did not understand “${said}”. Did you mean a budget of about ${G.money(n)}${size ? `, or a case ${n} mm wide` : ''}? Say “yes” for the budget${size ? `, or “${n} mm”` : ''}, or tell me what ${n} refers to.`, suggestions: ['Yes', size ? `${n} mm` : 'How much is it now?'], ask: { kind: 'budget', value: n } };
  }
  // a style named without a part: the three things that carry that style on a watch, each one word away, and nothing changed on a guess
  const STYLE = [
    [/\b(classic|classical|classier|traditional|timeless|old[- ]school)\b/, 'classic', [['Roman numerals', d?.markers !== 'roman' && d?.markers !== 'breguet'], ['Leaf hands', d?.handStyle !== 'leaf' && d?.handStyle !== 'breguet'], ['A polished case', d?.caseFinish !== 'polished'], ['A leather strap', d && !['calf', 'alligator', 'cordovan', 'lizard', 'ostrich'].includes(d.strap)], ['A domed crystal', d?.crystalShape === 'flat']]],
    [/\b(sporty|sportier|sportive|rugged|tougher|more robust)\b/, 'sporty', [['A rubber strap', d?.strap !== 'rubber'], ['A brushed case', d?.caseFinish !== 'brushed'], ['Sword hands', d?.handStyle !== 'sword'], ['A dive bezel', d?.bezel !== 'dive'], ['Baton markers', d?.markers !== 'batons']]],
    [/\b(modern|contemporary|more current|up to date)\b/, 'modern', [['Baton markers', d?.markers !== 'batons'], ['Baton hands', d?.handStyle !== 'baton'], ['A matte dial', d?.dialFinish !== 'matte'], ['No date', d?.dateWindow === true], ['A brushed case', d?.caseFinish !== 'brushed']]],
  ].find(([re]) => re.test(w));
  if (STYLE && d && !/\b(dial|case|hands?|strap|bracelet|crown|bezel|back|markers?|numerals?|crystal)\b/.test(w)) {
    const ways = STYLE[2].filter(([, open]) => open).map(([name]) => name).slice(0, 3);
    if (!ways.length) return { message: `Your watch already carries what makes a watch ${STYLE[1]} in this drawing. Tell me which part still feels wrong and I change just that.`, suggestions: ['Change the dial colour', 'A different strap'] };
    return { message: `More ${STYLE[1]}, gladly. What makes a watch ${STYLE[1]} is mostly ${ways.map((n) => n.replace(/^A /, 'a ').replace(/^(Roman|Leaf|Sword|Baton|No)/, (t) => (t === 'Roman' ? t : t.toLowerCase()))).join(', ').replace(/, ([^,]*)$/, ' or $1')}. Which shall I change first?`, suggestions: ways };
  }
  if (/\b(better|nicer|improve|improved|upgrade|more special|more interesting|cooler|prettier|more beautiful)\b/.test(w)) return { message: 'Gladly. Better in which way: finer materials and finishing (one price level up), a bolder look, or a slimmer, lighter watch?', suggestions: ['One level up', 'Bolder', 'Make it thinner'] };
  if (/\bchang(e|ed) my mind\b|\bnot sure\b|\bdifferent colou?r\b|\banother colou?r\b|\bthe colou?r\b/.test(w)) return { message: `Of course. Which colour would you like, and on which part: the dial (now ${d ? G.colourName(d.dialColor) : 'as drawn'}), the strap, the hands or the case?`, suggestions: ['A blue dial', 'Black strap', 'Gold hands'] };
  if (/\b(wife|husband|girlfriend|boyfriend|mother|father|mom|mum|dad|son|daughter|friend|gift|present|birthday|anniversary|wedding|him|her)\b/.test(w)) return { message: `A gift: lovely. What is ${/\b(wife|girlfriend|mother|mom|mum|daughter|her)\b/.test(w) ? 'her' : /\b(husband|boyfriend|father|dad|son|him)\b/.test(w) ? 'his' : 'their'} wrist size, roughly (small, medium, large, or in cm)? I size the watch to it${d ? ` (it is ${d.caseDiameter} mm now)` : ''}, and you can add a name or a date on the back.`, suggestions: ['A small wrist', 'My wrist is 16 cm', 'Engrave a date on the back'] };
  if (/\b(rolex|omega|patek|cartier|audemars|submariner|daytona|nautilus|royal oak|speedmaster|breitling|hublot|richard mille|seiko|tudor|casio)\b/.test(w)) return { message: 'I will not copy another house’s design, name or logo, but I can give your watch the same spirit. Which of its traits do you want here: the bezel, the dial colour, the bracelet or the size?', suggestions: ['A dive bezel', 'Black dial', 'Steel bracelet'] };
  const parts = d ? `the case, the dial (${G.colourName(d.dialColor)}), the hands, the strap or the movement` : 'the case, the dial, the hands, the strap or the movement';
  return { message: `I did not understand “${said}”. Which part of the watch should change: ${parts}?`, suggestions: ['Change the dial colour', 'A different strap', 'Bolder ideas'] };
}

// ---------- questions the other answerers do not cover ----------
export function plainAnswer(words, base) {
  const w = String(words ?? '').toLowerCase();
  if (!base) return null;
  const d = normalize(base), x = derive(d), c = CALIBERS[d.caliber];
  if (/\bcan (it|this|that|the watch|my watch|my design) (really |actually )?be (made|built|produced|manufactured)\b|\bis (it|this) (really )?(buildable|possible to (make|build)|manufacturable|realistic|feasible)\b|\bwill (it|this) work\b|\bcan (you|a watchmaker|someone|they) (really |actually )?(make|build|produce) (it|this)\b/.test(w)) {
    const issues = validate(d), errors = issues.filter((i) => i.level === 'error'), custom = [d.customWork && 'the custom work in your notes', readDetails(d.details).some((m) => m.kind === 'custom') && 'the notes marked on the drawing'].filter(Boolean);
    return errors.length ? `Not yet as drawn: ${errors[0].message} Say “fix it” and I make the nearest version that works.`
      : `Yes. Every part is checked against the others (the ${c.name} fits the ${d.caseDiameter} mm case, the crystal and back hold ${d.waterResistance} m, the ${d.lugWidth} mm strap fits the lugs), and it can be built as drawn.${custom.length ? ` A watchmaker confirms and prices ${custom.join(' and ')}.` : ''}`;
  }
  if (/\bbattery\b/.test(w) && /\b(how long|last|life|change|replace|often)\b/.test(w)) {
    return c.type === 'quartz' ? `About two to three years on the ${c.name}; a new battery is fitted in minutes by any watchmaker, who checks the seals at the same time.`
      : c.type === 'solar' ? `There is no battery to change: the ${c.name} charges from light and runs about six months in the dark; its storage cell lasts ten years or more.`
        : `Your watch has no battery: the ${c.name} is ${c.type === 'manual' ? 'wound by the crown' : 'wound by the movement of your wrist'} and runs about ${c.reserve} hours off the wrist. Say “quartz” if you want a battery movement.`;
  }
  if (/\bwho (makes|builds|produces|will make|is making|manufactures) (it|this|the watch|my watch)\b|\bwho is the (watch)?maker\b/.test(w)) {
    return 'An independent watchmaker you choose. When the design is final, verified watchmakers send offers with a price and a finish level; you pick one, and you can say which countries the offers may come from.';
  }
  const fit = w.match(/\b(\d{2}(?:\.\d)?) ?cm\b/);
  if (fit && /\bfit|suit|too (big|small|large)|wrist\b/.test(w)) {
    const cm = Number(fit[1]), rec = G.sizeFor(cm, d), across = r1(cm * 3.1);
    const ok = x.lugToLug <= across;
    return `${ok ? 'Yes' : 'It will overhang'}: a ${cm} cm wrist is about ${across} mm across the top, and your watch measures ${x.lugToLug} mm from lug tip to lug tip${ok ? ', so it stays inside the wrist' : ', so the lugs would hang over the edges'}. For that wrist I would choose ${rec.diameter} mm${rec.diameter === d.caseDiameter ? ', which is what it is' : ` (it is ${d.caseDiameter} mm now): say “make it ${rec.diameter} mm”`}.`;
  }
  return null;
}

/** The currency a question names, if any ("in euros", "in shekels"). */
export const currencyIn = (words) => { const w = String(words ?? '').toLowerCase(); return /\beuros?\b|\beur\b|€/.test(w) ? 'EUR' : /\bpounds?\b|\bgbp\b|\bsterling\b|£/.test(w) ? 'GBP' : /\bshekels?\b|\bnis\b|\bils\b|₪/.test(w) ? 'ILS' : /\bswiss francs?\b|\bchf\b/.test(w) ? 'CHF' : /\bdollars?\b|\busd\b|\$/.test(w) ? 'USD' : null; };

// ---------- what to try next: three short requests about the part just changed, each one the reader itself understands ----------
const sewn = (d) => ['calf', 'alligator', 'cordovan', 'suede', 'lizard', 'ostrich'].includes(d.strap);
const metal = (d) => ['bracelet', 'milanese'].includes(d.strap);
const NEXT = {
  dial: [['A bit darker dial', (d) => d.dialFinish !== 'skeleton'], ['A bit lighter dial', (d) => d.dialFinish !== 'skeleton'], ['Match the strap to the dial', (d) => !metal(d) && d.strapColor !== d.dialColor], ['Sunburst dial', (d) => !['sunburst', 'skeleton'].includes(d.dialFinish)], ['Matte dial', (d) => !['matte', 'skeleton'].includes(d.dialFinish)], ['Remove the date', (d) => d.dateWindow], ['A sector dial', (d) => d.dialLayout === 'standard' && d.dialFinish !== 'skeleton'], ['Gilt bridges', (d) => d.dialFinish === 'skeleton' && d.bridgeColor !== 'gilt']],
  hands: [['Sword hands', (d) => d.handStyle !== 'sword'], ['Dauphine hands', (d) => d.handStyle !== 'dauphine'], ['Red seconds hand', (d) => !d.secondsTint], ['Blued hands', (d) => d.handColor !== 'blued' || d.handTint], ['Gold hands', (d) => d.handColor !== 'gold' || d.handTint], ['Orange hand tips', (d) => !d.handTipTint]],
  markers: [['Roman numerals', (d) => d.markers !== 'roman'], ['Breguet numerals', (d) => d.markers !== 'breguet'], ['Dots instead of numbers', (d) => d.markers !== 'dots'], ['Gold markers', (d) => d.markerColor !== 'gilt'], ['Green lume', (d) => !d.lumeTint], ['Hebrew numerals', (d) => d.markers !== 'hebrew']],
  strap: [['Contrast stitching', (d) => sewn(d) && d.stitching !== 'contrast'], ['Folding clasp', (d) => !metal(d) && d.clasp !== 'folding'], ['A bit darker strap', (d) => !metal(d)], ['Suede strap', (d) => sewn(d) && d.strap !== 'suede'], ['Rubber strap', (d) => d.strap !== 'rubber'], ['Steel bracelet', (d) => !metal(d)], ['Tapered bracelet', (d) => d.strap === 'bracelet' && d.braceletTaper !== 'taper'], ['Butterfly clasp', (d) => metal(d) && d.clasp !== 'butterfly'], ['Milanese mesh', (d) => d.strap === 'bracelet']],
  buckle: [['Folding clasp', (d) => d.clasp !== 'folding'], ['A square buckle', (d) => !metal(d) && d.buckleShape !== 'square'], ['Polished buckle', (d) => d.buckleFinish !== 'polished'], ['Black buckle', (d) => d.buckleMetal !== 'dlc-black']],
  case: [['Polish the case', (d) => d.caseFinish !== 'polished'], ['Brushed case', (d) => d.caseFinish !== 'brushed'], ['Show me three sizes', () => true], ['Longer lugs', (d) => d.lugLength !== 'long'], ['A fluted bezel', (d) => d.bezel === 'smooth'], ['Make it thinner', () => true]],
  bezel: [['A fluted bezel', (d) => d.bezel !== 'fluted'], ['Coin edge bezel', (d) => d.bezel !== 'coin'], ['Plain smooth bezel', (d) => d.bezel !== 'smooth'], ['Green bezel', (d) => ['dive', 'gmt', 'tachymeter'].includes(d.bezel) && !d.bezelTint], ['Diamonds on the bezel', (d) => d.gem === 'none' && d.bezel === 'smooth']],
  crystal: [['Domed sapphire crystal', (d) => d.crystalShape !== 'domed'], ['Box crystal', (d) => d.crystalShape !== 'box'], ['Anti-reflective on both sides', (d) => d.arCoating !== 'both'], ['See-through back', (d) => d.caseback !== 'display']],
  crown: [['Onion crown', (d) => d.crownStyle !== 'onion'], ['Screw-down crown', (d) => d.crown !== 'screw-down'], ['Crown at 4', (d) => d.crownPosition === '3'], ['Add crown guards', (d) => d.crownGuards === 'none']],
  movement: [['Swiss movement', (d) => CALIBERS[d.caliber].origin !== 'Switzerland'], ['Japanese movement', (d) => CALIBERS[d.caliber].origin !== 'Japan'], ['Decorate the movement', (d) => d.movementDecor === 'plain'], ['See-through back', (d) => d.caseback !== 'display'], ['Hand wound', (d) => CALIBERS[d.caliber].type !== 'manual'], ['What movement is this?', () => true]],
  art: [['Make it bigger', () => true], ['Engrave a date on the back', (d) => !d.engraving], ['A red stripe down the dial', (d) => !readDetails(d.details).some((m) => m.kind === 'stripe')], ['Bolder ideas', () => true]],
  size: [['Show me three sizes', () => true], ['Make it thinner', () => true], ['My wrist is 17 cm', () => true], ['Longer lugs', (d) => d.lugLength !== 'long']],
  money: [['The same watch at three levels', () => true], ['Break it down', () => true], ['Mineral glass', (d) => d.crystal === 'sapphire'], ['Japanese movement', (d) => CALIBERS[d.caliber].origin === 'Switzerland']],
};
const FIELD_PART = [
  [/^(dialColor|dialFinish|dialArt|dialLayout|dateWindow|datePosition|dateDisc|texts|chapter|bridge)/, 'dial'], [/^(hand|seconds)/, 'hands'], [/^(markers|marker|lume)/, 'markers'], [/^(strap|stitch|lining|lugWidth|bracelet|leather)/, 'strap'],
  [/^(buckle|clasp)/, 'buckle'], [/^(bezel|gem)/, 'bezel'], [/^(crystal|arCoating)/, 'crystal'], [/^crown/, 'crown'], [/^(caliber|movementDecor|accuracy|rotor|caseback)/, 'movement'], [/^(caseDiameter|lugLength|wrist|thicknessTarget)/, 'size'],
  [/^(case|coating|lugStyle|waterResistance)/, 'case'], [/^(details|marks|engraving)/, 'art'], [/^(quality)/, 'money'],
];
const WORD_PART = [[/\b(price|cost|budget|cheap|expensive|level|afford|\$|€)\b/, 'money'], [/\b(size|mm|wrist|bigger|smaller|thick|thin)\b/, 'size'], [/\bhands?\b/, 'hands'], [/\b(strap|bracelet|band|leather|rubber)\b/, 'strap'], [/\b(buckle|clasp)\b/, 'buckle'], [/\bbezel\b/, 'bezel'], [/\b(crystal|glass)\b/, 'crystal'], [/\bcrown\b/, 'crown'], [/\b(movement|automatic|quartz|swiss|japanese)\b/, 'movement'], [/\b(numbers|numerals|markers|lume)\b/, 'markers'], [/\b(dial|face|colou?r)\b/, 'dial'], [/\bcase\b/, 'case'], [/\b(engrav|logo|initial|drawing|lion|star)\w*/, 'art']];
const ROUND = ['dial', 'hands', 'strap', 'case', 'markers', 'bezel', 'crown', 'crystal', 'movement'];
/**
 * Three next steps for this watch: first about the part just changed (or asked about), then one from a neighbouring part,
 * never one that is already true, never the same three twice running (`seed` turns the list).
 */
export function nextSteps(design, { changed = [], words = '', seed = 0, skip = [] } = {}) {
  if (!design) return [];
  const d = normalize(design);
  const part = changed.map((k) => FIELD_PART.find(([re]) => re.test(k))?.[1]).filter(Boolean).at(-1) ?? WORD_PART.find(([re]) => re.test(String(words).toLowerCase()))?.[1] ?? null;
  const from = (p) => (NEXT[p] ?? []).filter(([t, ok]) => ok(d) && !skip.includes(t)).map(([t]) => t);
  const turn = (list, n) => (list.length ? [...list.slice(n % list.length), ...list.slice(0, n % list.length)] : list);
  const out = [];
  if (part) out.push(...turn(from(part), seed).slice(0, 2));
  const others = turn(ROUND.filter((p) => p !== part), seed);
  for (const p of others) { if (out.length >= 3) break; const t = turn(from(p), seed).find((s) => !out.includes(s)); if (t) out.push(t); }
  return out.slice(0, 3);
}
