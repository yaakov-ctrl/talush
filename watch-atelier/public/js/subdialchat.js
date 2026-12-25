// Small dials by chat: "add three small dials like a stopwatch", "remove the one at 9", "make them bigger",
// "silver subdials with black hands", "day of the week at 12". The words are read here and nowhere else, so "small"
// is never the size of the case. The reader proposes a list; the engine measures it, refuses only what physics
// refuses, and the reply is said from what the engine built: what is drawn, where, what each shows, and the one
// consequence that matters (the movement that drives it, or the gearing the watchmaker has to build).
import { CALIBERS } from './catalog.js';
import { normalize, derive, validate, autofix } from './engine.js';
import { SHOWS, readSubdials, writeSubdials, ownList, serve, layoutOf, listSay, whereOf, subdialWords as listWords, SUBDIAL_MIN, MODULE_MM, SUBDIALS_MAX } from './subdials.js';
import { coloursIn, nameOf, lumaOf } from './colours.js';

const r1 = (n) => Math.round(n * 10) / 10;
const NUM = { a: 1, an: 1, one: 1, single: 1, two: 2, couple: 2, pair: 2, three: 3, four: 4, five: 5, six: 6, 1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 6 };
const HOUR_WORD = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, top: 12, bottom: 6, left: 9, right: 3 };
const NOUN = '(?:sub[- ]?dials?|small(?:er)?,? (?:round )?dials?|mini[- ]?dials?|little dials?|tiny dials?|(?:small|little|mini|tiny) (?:watches|clocks|circles|counters|registers)|registers?|counters?|totali[sz]ers?)';
const HOUR = '(?:1[0-2]|[1-9])(?:[:.]30)?(?: ?o.?clock)?|three|six|nine|twelve|the top|the bottom|the left|the right';
const FUNCS = [
  ['seconds', /\b(?:small|sub|running|little|constant)[- ]?seconds?(?: (?:sub[- ]?)?dials?| counter| register| hand)?\b|\bseconds? (?:sub[- ]?dial|dial|counter|register)s?\b/],
  ['minutes30', /\b30[- ]?min(?:ute)?s?(?: counter| register| dial)?\b|\bminutes? (?:counter|register|dial)\b|\bstop ?watch minutes\b/],
  ['minutes60', /\b60[- ]?min(?:ute)?s?(?: counter| register| dial)?\b/],
  ['hours12', /\b12[- ]?hours?(?: counter| register| dial)?\b|\bhours? (?:counter|register)\b|\bstop ?watch hours\b/],
  ['gmt', /\b(?:second|2nd|other|another|home) time ?zones?(?: dial)?\b|\bdual[- ]?time\b|\bgmt(?: dial| sub[- ]?dial)?\b/],
  ['hours24', /\b24[- ]?h(?:ou)?rs?(?: hand| dial| indicator| counter)?\b|\bday[- ]?(?:and|\/|-)?[- ]?night(?: indicator| dial)?\b/],
  ['day', /\b(?:the )?days? of the week\b|\bweek ?days?\b|\bdays? (?:dial|display|indicator|sub[- ]?dial)\b|\bthe day\b/],
  ['date', /\bdate (?:pointer|hand|dial|sub[- ]?dial)\b|\bpointer date\b/],
  ['month', /\bmonths?(?: dial| display| indicator)?\b/],
  ['reserve', /\bpower[- ]?reserve(?: gauge| indicator| dial)?\b|\breserve (?:gauge|indicator)\b|\bfuel gauge\b/],
  ['moon', /\bmoon ?phases?(?: dial)?\b/],
];
const STOPWATCH = /\b(?:like|as on|as in|in the style of|kind of|sort of)?\s*(?:a |an |the )?(?:stop ?watch|chronograph|chrono|tri[- ]?compax|bi[- ]?compax|racing watch)(?: watch| style| look| layout)?\b/;
const ONE_WORD = [['seconds', /\bseconds?\b/], ['minutes30', /\bminutes?\b/], ['hours12', /\bhours?\b/], ['gmt', /\btime ?zone\b/], ['day', /\bday\b/], ['date', /\bdate\b/], ['month', /\bmonth\b/], ['reserve', /\breserve\b/], ['moon', /\bmoon\b/]];
const THE_ONE = /\bthe (seconds?|minutes?|hours?|day|date|month|moon|time ?zone|reserve|power reserve)(?: counter| sub[- ]?dial| dial)? (?:one|ones|dial|counter|sub[- ]?dial|register)\b|\bthe (seconds?|minutes?|hours?) (?:counter|register)\b/;
const OTHER_PART = /\b(case|strap|bracelet|band|bezel|crown|crystal|glass|lugs?|buckle|clasp|markers?|numerals|engrav\w*|movement|rotor|caseback|steel|golden?|titanium|bronze|leather|rubber|lume|water\w*|thick\w*|thin\w*|slim\w*|budget|cheaper|price)\b/;

/** Dictation slips and simple Hebrew about small dials, put right before any other reader sees the words. */
export function subdialTidy(brief) {
  let t = String(brief ?? '');
  if (/[\u0590-\u05ff]/.test(t) && /שעונים קטנים|שעון קטן|חוגות|חוגה קטנה|סטופר|כרונוגרף|שעוני משנה/.test(t)) {
    for (const [re, to] of [
      [/שלושה|שלוש/g, ' three '], [/שניים|שני|שתי/g, ' two '], [/ארבעה|ארבע/g, ' four '], [/שעונים קטנים|שעוני משנה|חוגות קטנות|חוגות משנה|חוגות/g, ' small dials '], [/שעון קטן|חוגה קטנה|חוגת משנה/g, ' small dial '],
      [/בתוך הלוח|על הלוח|בלוח|בחוגה|על החוגה/g, ' on the dial '], [/כמו סטופר|כמו בסטופר/g, ' like a stopwatch '], [/סטופר|כרונוגרף/g, ' stopwatch '], [/תוסיפו|תוסיף|להוסיף|הוסף|אני רוצה|רוצה/g, ' add '], [/תסיר|להסיר|הסר|תוריד|להוריד|בלי/g, ' remove '],
      [/שניות/g, ' small seconds '], [/גדולים יותר|יותר גדולים|להגדיל|תגדיל/g, ' bigger '], [/קטנים יותר|יותר קטנים|להקטין|תקטין/g, ' smaller '], [/ב-?\s?(\d{1,2})/g, ' at $1 '], [/ו-?\s?(\d{1,2})/g, ' and $1 '],
    ]) t = t.replace(re, to);
    t = t.replace(/\s+/g, ' ').trim();
    if (/^stopwatch$/.test(t)) t = 'three small dials like a stopwatch';
  }
  return t.replace(/\bsub[- ]?d(?:ai|ia|ail|ila|ial|al)ls\b/gi, 'subdials').replace(/\bsub[- ]?d(?:ai|ia|al|ail|ila)l\b/gi, 'subdial').replace(/\bsubdail\b/gi, 'subdial')
    .replace(/\bc(?:h)?ro[nm]ogra(?:gh|f|fh|hp|pg)(s?)\b/gi, 'chronograph$1').replace(/\bcronograph(s?)\b/gi, 'chronograph$1').replace(/\bstop ?wa(?:ch|cth|thc|tc)\b/gi, 'stopwatch').replace(/\bstop watch\b/gi, 'stopwatch');
}

const hourOf = (s) => { const w = String(s).replace(/^the /, '').replace(/ ?o.?clock/, '').trim(); if (HOUR_WORD[w]) return HOUR_WORD[w]; const m = w.match(/^(\d{1,2})(?:[:.]30)?$/); return m ? Number(m[1]) + (/[:.]30/.test(w) ? 0.5 : 0) : 0; };
/** Are these words about the small dials at all. `last` is what the turn before was about. */
export function aboutSubdials(text, last = null, own = false) {
  const t = subdialTidy(text).toLowerCase();
  if (new RegExp(`\\b${NOUN}\\b`).test(t) && !/\bsmall(?:er)? dial (?:colou?r|size|opening|diameter)\b/.test(t)) return true;
  if (/\bstopwatch\b|\b(?:small|sub|running)[- ]seconds?\b|\b(?:tri|bi)[- ]?compax\b|\bpanda\b/.test(t)) return true;
  if (/\bchronograph\b/.test(t) && new RegExp(`\\bat (?:${HOUR})\\b|\\b(?:two|three|four) (?:of them|dials)\\b`).test(t)) return true;
  if (FUNCS.some(([k, re]) => !['moon', 'month'].includes(k) && re.test(t)) && new RegExp(`\\bat (?:${HOUR})\\b|\\b(?:dial|sub[- ]?dial)\\b`).test(t) && !/\bdate window\b/.test(t)) return true;
  if (THE_ONE.test(t) && !/\bdate window\b/.test(t)) return true;
  if (own && /\bmonths?\b/.test(t) && /\bdial\b/.test(t)) return true;
  if (own && new RegExp(`\\b(?:the|that) (?:ones?|dials?|counters?|registers?) (?:at|on) (?:${HOUR})\\b`).test(t) && !/\bdate\b/.test(t)) return true; // "the one at 3", "the dial at 9": one of the small dials
  if (own && /\bmoon ?phase\b|\bpower[- ]?reserve\b|\b(?:second|2nd) time ?zone\b/.test(t)) return true; // on a dial that already has small dials, one more display is one more small dial
  // "make them smaller" on a watch with several small dials, right after a turn about the case: a case is "it", never "them"
  if (own && /\b(?:them|they|those)\b/.test(t) && /\b(?:bigger|larger|smaller|tinier|enlarge|shrink)\b/.test(t) && !OTHER_PART.test(t) && !/\b(dial|hands?|numerals?|markers?|stones?)\b/.test(t) && (last?.fields ?? []).length > 0 && last.fields.every((f) => ['caseDiameter', 'lugWidth', 'subdials', 'caliber', 'datePosition', 'dateWindow', 'thicknessTarget'].includes(f))) return true;
  if (last?.kind === 'subdials' && /\b(them|they|those|these|the ones?|each|both|all (?:three|two|four|of them))\b/.test(t) && !OTHER_PART.test(t) && !/\b(dial|hands?)\b/.test(t.replace(/\bhands? (?:in|of) (?:them|those|each)\b/, ''))) return true;
  return false;
}

/** The functions a number of small dials take when nobody names them: the layout of a real movement first, the classic stopwatch order otherwise. */
function classic(places, type, taken = []) {
  const key = [...places].sort((p, q) => p - q).join();
  const stock = Object.values(CALIBERS).filter((c) => c.subdials.length && [...c.subdials].sort((p, q) => p - q).join() === key && !c.moon && !c.gauge).sort((p, q) => (p.type === type ? 0 : 1) - (q.type === type ? 0 : 1))[0];
  if (stock && !taken.length) return places.map((at) => ({ shows: stock.dials[at] ?? 'seconds', at }));
  if (places.length === 1 && !taken.length) return [{ shows: 'seconds', at: places[0] }];
  const order = ['minutes30', 'seconds', 'hours12', 'hours24', 'date', 'day', 'month'].filter((k) => !taken.includes(k) && !(k === 'minutes30' && taken.includes('minutes60')));
  const want = { minutes30: [3, 12], seconds: [9, 6], hours12: [6], hours24: [12, 9], date: [6, 12], day: [12, 9] };
  const free = [...places], out = [];
  for (const shows of order.slice(0, places.length)) {
    const at = (want[shows] ?? []).find((h) => free.includes(h)) ?? free[0];
    free.splice(free.indexOf(at), 1); out.push({ shows, at });
  }
  return out.sort((p, q) => places.indexOf(p.at) - places.indexOf(q.at));
}
const DEFAULT_PLACES = { 1: [6], 2: [3, 9], 3: [3, 6, 9], 4: [12, 3, 6, 9], 5: [2, 4, 6, 8, 10], 6: [12, 2, 4, 6, 8, 10] };
const SPARE = [6, 9, 3, 12, 2, 4, 8, 10, 1, 5, 7, 11];
const PREFER = { seconds: [6, 9], minutes30: [3, 12], minutes60: [9, 3], hours12: [6, 12], gmt: [9, 6, 12], hours24: [3, 9, 12], day: [9, 12, 3], date: [3, 6], month: [12, 3], reserve: [12, 6, 9], moon: [6, 12] };

/** The free hour where one more small dial is largest on this watch (the usual place for what it shows wins when it is as good), or 0 when none would be readable. */
function roomiest(base, list, shows) {
  const order = [...new Set((PREFER[shows] ?? []).concat(SPARE))].filter((h) => !list.some((p) => p.at === h));
  let best = 0, bestMm = 0;
  const floor = Math.min(...derive(base).subdials.list.map((p) => p.mm), 99);
  for (const h of order) {
    const got = derive(normalize({ ...base, subdials: writeSubdials([...list, { shows, at: h }]) })).subdials.list;
    const mine = got[got.length - 1]?.mm ?? 0, others = Math.min(...got.slice(0, -1).map((p) => p.mm), 99);
    if (others < Math.min(floor, 99) - 0.05) continue; // it may not shrink the ones already there
    const mm = Math.min(mine, 8);
    if (mm > bestMm + 0.4) { best = h; bestMm = mm; }
  }
  return bestMm >= SUBDIAL_MIN + 1 ? best : 0;
}

/**
 * The stock movement that drives this list of small dials on this watch, or the best base for a custom module:
 * { id, exact, custom }. A movement that already drives every dial where it is wins; then the one that leaves the
 * fewest of its own hands off, then the watch's own movement, its own kind (automatic, hand-wound, battery) and a case it fits.
 */
export function pickMovement(list, design) {
  const d = normalize(design), now = CALIBERS[d.caliber];
  const wantsChrono = list.some((s) => SHOWS[s.shows].chrono);
  const rank = Object.entries(CALIBERS).map(([id, c]) => {
    const s = serve(list, c, d), fits = derive(normalize({ ...d, caliber: id, subdials: writeSubdials(list) })).minCaseD <= d.caseDiameter;
    const extra = c.complications.filter((k) => !['date', 'smallseconds', 'chrono'].includes(k) && !now.complications.includes(k)).length + (c.complications.includes('chrono') && !wantsChrono ? 1 : 0) + (c.complications.includes('openheart') !== now.complications.includes('openheart') ? 1 : 0);
    const lost = now.complications.filter((k) => ['gmt', 'date'].includes(k) && !c.complications.includes(k) && !(k === 'date' && !d.dateWindow)).length;
    return { id, c, s, score: [s.custom ? 1 : 0, s.custom && c.type !== now.type ? 1 : 0, s.added.length, s.moved.length, extra + lost, s.custom ? 0 : s.leftOff.length, id === d.caliber ? 0 : 1, c.type === now.type ? 0 : 1, fits ? 0 : 1, c.confirm.some((n) => /^supply/.test(n)) ? 1 : 0, c.origin === now.origin ? 0 : 1, Math.abs(c.height - now.height)] };
  }).sort((p, q) => { for (let i = 0; i < p.score.length; i++) if (p.score[i] !== q.score[i]) return p.score[i] - q.score[i]; return 0; });
  const best = rank[0];
  return { id: best.id, exact: !best.s.custom && !best.s.leftOff.length, custom: best.s.custom };
}
/** A design with small dials, put on the movement that really drives them (the date follows where that movement has it). */
export function settleSubdials(design, { keep = false } = {}) {
  const d = normalize(design);
  if (d.subdials === '') return d;
  const list = readSubdials(d.subdials), c0 = CALIBERS[d.caliber];
  if (keep && !serve(list, c0, d).custom) return d;
  const pick = pickMovement(list, d);
  if (pick.id === d.caliber) return d;
  const c = CALIBERS[pick.id];
  return normalize({ ...d, caliber: pick.id, ...(c.datePos ? { datePosition: { 4.5: 'at-430', 6: 'at-6' }[c.dateAt] ?? 'at-3' } : { dateWindow: false }) });
}

const kindWords = (c) => (c.type === 'automatic' ? 'self-winding' : c.type === 'manual' ? 'hand-wound' : c.type === 'solar' ? 'light-powered' : /meca/.test(c.name) ? 'battery-driven, with a mechanical stopwatch' : 'battery-driven');
const subErrors = (d) => validate(d).filter((i) => i.level === 'error' && /^subdial-/.test(i.id) && i.id !== 'subdial-date');

/**
 * What a sentence asks of the small dials. Returns null when it is not about them, else
 * { patch, did, shorts, rest, only, refused, changed }: `patch` is the change to the design (the list, the movement that
 * drives it, and what had to follow), `did` and `shorts` say it in plain words, `rest` is the sentence with those words
 * taken out, and `only` says nothing else was asked.
 */
export function subdialWish(text, baseDesign, { last = null, fresh = false } = {}) {
  let t = ` ${subdialTidy(text).toLowerCase().replace(/[“”"]/g, ' ')} `;
  const base = normalize(baseDesign ?? {}), c0 = CALIBERS[base.caliber];
  if (!aboutSubdials(t, last, !fresh && ownList(base).length > 0)) return null;
  const start = fresh ? [] : ownList(base);
  let list = start.map((s) => ({ ...s }));
  t = t.replace(/\b(?:stop ?watch|chronograph|chrono|central|centre|center|sweep|long|big)(?: seconds?)? (?:hand|needle)\b/g, 'centrehand');
  const take = (re) => { const m = t.match(re); if (m) t = `${t.slice(0, m.index)} ${t.slice(m.index + m[0].length)}`; return m; };
  const takeAll = (re) => { const out = []; let m; while ((m = take(re))) out.push(m); return out; };
  const notes = [], extra = {};
  let verb = '', touched = [], refused = null, madeLayout = false;
  t = t.replace(new RegExp(`\\b((?:${HOUR})(?:\\s*(?:,|and|&|-|\\/|then)\\s*(?:${HOUR}))+)\\b`, 'g'), (m) => m.replace(/\s*(?:,\s*and|,|and|&|-|\/|then)\s*/g, '+')); // "3, 6 and 9" is one list of places
  const places = (s) => String(s).split('+').map(hourOf).filter(Boolean);

  // ---- what each one is called, so "the seconds one" and "the dial at 9" find it ----
  const funcIn = (s) => FUNCS.find(([, re]) => re.test(s))?.[0] ?? (THE_ONE.test(s) || /\bthe [a-z ]{3,14}$/.test(s.trim()) ? ONE_WORD.find(([, re]) => re.test(s))?.[0] : null) ?? null;
  const pickOnes = (s) => {
    const at = s.match(new RegExp(`\\b(?:at|on|from) (${HOUR})\\b`)), f = funcIn(s);
    if (at) return list.map((p, i) => (p.at === hourOf(at[1]) ? i : -1)).filter((i) => i >= 0);
    if (f) return list.map((p, i) => (p.shows === f || (f === 'minutes30' && p.shows === 'minutes60') ? i : -1)).filter((i) => i >= 0);
    return null;
  };

  // ---- removal ----
  const gone = take(new RegExp(`\\b(?:no|without|remove|delete|drop|lose|take (?:away|off|out)|get rid of|kill|hide)\\b((?:(?!\\b(?:and|but|then)\\b)[^.;,]){0,60})`));
  if (gone && !/\b(?:hands?|rings?|border|grooves|numbers|print)\b/.test(gone[1])) {
    const who = pickOnes(gone[1]);
    verb = 'remove';
    if (who?.length) { notes.push(`the small dial ${listWords(who.map((i) => whereOf(list[i])))} is gone`); list = list.filter((_, i) => !who.includes(i)); } else if (who) refused = `There is no small dial ${gone[1].match(/\bat \S+/)?.[0] ?? 'like that'} to remove: your watch has ${listSay(list)}.`;
    else if (/\bone\b/.test(gone[1]) && !/\bones\b/.test(gone[1]) && list.length) { const p = list.pop(); notes.push(`the small dial ${whereOf(p)} is gone`); } else { if (list.length) notes.push('the small dials are gone'); else refused = 'Your watch has no small dials to remove.'; list = []; }
  } else if (gone) t += ` ${gone[0]} `;

  // ---- moving one ----
  const move = !gone && take(new RegExp(`\\b(?:move|shift|slide|bring)\\b([^.;,]{0,40}?)\\b(?:to|onto) (${HOUR})(?: instead)?\\b(?=[^+]|$)`));
  if (move && (pickOnes(move[1]) || /\b(?:it|one|dial|that)\b/.test(move[1])) && list.length && !new RegExp(`\\b(?:a|an|another|new|two|three) (?:${NOUN}|small seconds)`).test(move[1])) {
    const who = pickOnes(move[1]) ?? (list.length === 1 ? [0] : []), to = hourOf(move[2]);
    if (who.length === 1 && to) {
      verb = 'move';
      if (list.some((p, i) => i !== who[0] && p.at === to)) refused = `There is already a small dial at ${to}: two cannot share one place. Say which of them moves away, or pick a free place.`;
      else { notes.push(`the ${SHOWS[list[who[0]].shows].short} moved from ${list[who[0]].at || 'its place'} to ${to}`); list[who[0]] = { ...list[who[0]], at: to, x: 0, y: 0 }; touched = [who[0]]; }
    } else if (!who.length) refused = `I could not tell which small dial to move: your watch has ${listSay(list)}. Say “move the one at 9 to 12”.`;
  } else if (move) t += ` ${move[0]} `;

  // ---- the dials named by what they show: "small seconds at 6", "the day of the week at 12" ----
  const adds = /\b(add|another|one more|also|plus|extra|additional|too)\b/.test(t), only = /\b(only|just|instead|replace|change (?:it|them) to|switch to)\b/.test(t);
  const named = [];
  let addedCount = 0;
  if (!gone && !move) for (const [shows, re] of FUNCS) {
    const m = t.match(re);
    if (!m) continue;
    // a word about one that is already there ("make the seconds one larger") is not a wish for another
    const ahead = t.slice(m.index + m[0].length, m.index + m[0].length + 60), behind = t.slice(Math.max(0, m.index - 30), m.index);
    const at = ahead.match(new RegExp(`^(?:[^.;,]{0,26}?)\\b(?:at|on) (${HOUR})\\b(?!\\+)`)) ?? behind.match(new RegExp(`\\bat (${HOUR})\\b[^.;,]{0,14}$`));
    const exists = list.some((p) => p.shows === shows);
    const edit = exists && !at && /\b(?:the|that|this|my)\s*$/.test(`${behind.replace(/\b(?:small|little|running|sub)\s*$/, '').trimEnd()} `.replace(/ $/, '')) && /^\s*(?:one|ones|dial|sub[- ]?dial|counter|register)?\s*(?:bigger|larger|smaller|wider|tinier|in |to |is |with |a bit|much|slightly|sunk|flat|\d)/.test(ahead);
    if (edit) continue;
    t = `${t.slice(0, m.index)} ${t.slice(m.index + m[0].length)}`;
    if (at) take(new RegExp(`\\b(?:at|on) ${at[1]}\\b`));
    named.push({ shows, at: at ? hourOf(at[1]) : 0 });
  }
  for (const n of named) {
    let at = n.at;
    const same = list.findIndex((p) => p.shows === n.shows);
    if (!at && same >= 0) at = list[same].at;
    if (!at) {
      // nobody said where: the usual place for this display if it has room, else the free place that leaves the largest dial; none left is said, never squeezed in
      const spot = roomiest(base, list, n.shows);
      if (!spot) { refused = `There is no clear room left on the dial for another small dial large enough to read: ${list.length} already share it. Make them smaller or remove one, and I add it.`; continue; }
      at = spot;
    }
    const here = list.findIndex((p) => p.at === at);
    verb ||= 'add';
    if (here >= 0) {
      // the place is taken: that dial now shows this, and the one that showed it before (elsewhere) goes
      if (list[here].shows !== n.shows) notes.push(`the small dial at ${at} now shows ${SHOWS[n.shows].short}`);
      list[here] = { ...list[here], shows: n.shows }; touched.push(here);
      if (same >= 0 && same !== here) { list.splice(same, 1); touched = touched.map((i) => (i > same ? i - 1 : i)); }
    } else if (same >= 0 && n.at && !adds) { notes.push(`the ${SHOWS[n.shows].short} moved from ${list[same].at} to ${at}`); list[same] = { ...list[same], at, x: 0, y: 0 }; touched.push(same); } else if (list.length >= SUBDIALS_MAX) refused = `A dial has room for ${SUBDIALS_MAX} small dials at most; yours already has ${list.length}.`;
    else {
      // a watch has one running seconds: the dial that showed them takes the next stopwatch function, or goes when there is none
      if (same >= 0 && n.shows === 'seconds') {
        const next = c0.complications.includes('chrono') || list.some((p) => SHOWS[p.shows].chrono) ? ['hours12', 'minutes30'].find((k) => !list.some((p) => p.shows === k)) : null;
        if (next) { list[same] = { ...list[same], shows: next }; notes.push(`the one at ${list[same].at} now shows ${SHOWS[next].short}, since a watch has one running seconds`); } else { notes.push(`the running seconds moved from ${list[same].at} to ${at}`); list[same] = { ...list[same], at }; touched.push(same); continue; }
      }
      // one more among dials that all look alike looks like them (colour, finish, ring, hand), and is as large as they are when that fits
      const kin = list.length && ['colour', 'finish', 'ring', 'print', 'hand', 'handStyle'].every((k) => list.every((p) => p[k] === list[0][k])) ? Object.fromEntries(['colour', 'finish', 'ring', 'print', 'hand', 'handStyle'].map((k) => [k, list[0][k]])) : {};
      const size = list.length && list[0].size && list.every((p) => p.size === list[0].size) ? list[0].size : 0;
      const fits = size && !validate(normalize({ ...base, subdials: writeSubdials([...list, { ...kin, shows: n.shows, at, size }]) })).some((i) => i.level === 'error' && /^subdial-/.test(i.id));
      list.push({ ...kin, shows: n.shows, at, ...(fits && { size }) }); touched.push(list.length - 1); addedCount++; notes.unshift(`a small dial at ${at} for ${SHOWS[n.shows].short}`);
    }
  }

  // ---- so many of them, here and there ----
  // "the one at 6", "the small dial at 3": one that is already there, never a new one
  let aboutFirst = null;
  {
    const oneThere = new RegExp(`\\b(?:the|that|my) (?:hands? (?:of|in|on) (?:the |that )?)?(?:ones?|dials?|counters?|registers?|${NOUN}) (?:at|on) ((?:${HOUR})(?:\\+(?:${HOUR}))*)\\b`);
    const m = !adds && !only && !gone && !move ? t.match(oneThere) : null;
    const hs = m ? places(m[1]) : [], ix = list.map((p, i) => (hs.includes(p.at) ? i : -1)).filter((i) => i >= 0);
    if (m && ix.length === hs.length && ix.length) { aboutFirst = ix; t = `${t.slice(0, m.index)} ${/hands?/.test(m[0]) ? 'the hand of ' : ''}subdialz ${t.slice(m.index + m[0].length)}`; }
  }
  const style = takeAll(STOPWATCH).length > 0;
  const count = take(new RegExp(`\\b(a|an|one|single|two|a couple of|a pair of|three|four|five|six|[1-6])\\s+(?:more |extra |new |additional |other |round |separate )*(?:small |little |mini |tiny )?${NOUN}`)) ?? take(new RegExp(`\\b${NOUN}\\b`));
  const where = takeAll(new RegExp(`\\b(?:one |the (?:first|second|third|other) |another )?(?:at|on|in|positions?) ((?:${HOUR})(?:\\+(?:${HOUR}))*)\\b`)).flatMap((m) => places(m[1]));
  const nounAt = count ? count.index : -1;
  takeAll(new RegExp(`\\b${NOUN}\\b`));
  if (nounAt >= 0) t = `${t.slice(0, nounAt)} subdialz ${t.slice(nounAt)}`;
  const n = count?.[1] ? NUM[count[1].replace(/ of$/, '').replace(/^a /, '')] ?? 0 : 0;
  const wantsNew = !gone && !move && (where.length > 0 || n > 1 || (n === 1 && !named.length && /\b(add|put|give|want|with|have|need|another)\b/.test(t)) || (style && !named.length && !list.length) || (!list.length && !named.length && Boolean(count) && !refused));
  const sizeWord = /\b(bigger|larger|wider|smaller|tinier|narrower|as (?:big|large) as)\b/.test(t);
  if (wantsNew && !((sizeWord || /\b(?:the|those|these|my)\s*$/.test(t.slice(0, count?.index ?? 0).trimEnd())) && !where.length && n <= 1 && list.length)) {
    // "add three like a stopwatch" on a watch that has some is the classic layout, not three more
    const replace = only || !list.length || (!adds && (n > 1 || where.length > 1)) || (adds && (style || n >= 3 || n + list.length > 4) && !where.some((h) => list.some((p) => p.at === h)));
    const keepList = replace ? [] : list;
    let spots = where.length ? [...new Set(where)] : [];
    const total = Math.min(SUBDIALS_MAX, Math.max(spots.length, n || (style || !count?.[1] ? 3 : 1)));
    if (!spots.length) spots = replace ? [...(DEFAULT_PLACES[total] ?? DEFAULT_PLACES[3])] : SPARE.filter((h) => !keepList.some((p) => p.at === h)).slice(0, total);
    else if (spots.length < total && n > spots.length) spots.push(...SPARE.filter((h) => !spots.includes(h) && !keepList.some((p) => p.at === h)).slice(0, total - spots.length));
    const taken = spots.filter((h) => keepList.some((p) => p.at === h));
    if (taken.length && !replace) refused = `There is already a small dial at ${listWords(taken.map(String))}: two cannot share one place.`;
    spots = spots.filter((h) => !taken.includes(h) || replace);
    if (keepList.length + spots.length > SUBDIALS_MAX) { refused = `A dial has room for ${SUBDIALS_MAX} small dials at most.`; spots = spots.slice(0, SUBDIALS_MAX - keepList.length); }
    const fresh2 = classic(spots, c0.type, keepList.map((p) => p.shows));
    // a dial named in the same breath keeps its function where it stands
    const kept = replace ? named.filter((q) => q.at) : [];
    const made = fresh2.map((p) => { const k = kept.find((q) => q.at === p.at); return k ? { ...p, shows: k.shows } : p; });
    // the look chosen for the ones that were there carries over to the ones that take their place
    const look = start[0] ? { colour: start[0].colour, finish: start[0].finish, ring: start[0].ring, print: start[0].print, hand: start[0].hand, handStyle: start[0].handStyle } : {};
    list = [...keepList, ...made.map((p) => ({ ...look, ...p }))];
    for (const k of kept) if (!list.some((p) => p.at === k.at)) list.push(k);
    touched = replace ? [] : made.map((p) => list.findIndex((q) => q.at === p.at));
    madeLayout = replace; verb = replace ? 'set' : 'add';
    if (replace) notes.length = 0; else { for (const p of made) notes.push(`a small dial at ${p.at} for ${SHOWS[p.shows].short}`); addedCount += made.length; }
  }
  take(/\b(?:on|in|inside|within|into) (?:the |my )?(?:main |big )?(?:dial|face|background|watch face)\b(?! (?:colou?r|is|to|in)\b)/);

  // ---- which ones the rest of the sentence is about ----
  const oneAt = new RegExp(`\\bthe (?:one|ones|dial|sub[- ]?dial|small dial|counter|register) (?:at|on) (?:${HOUR})\\b`);
  const about = aboutFirst ?? pickOnes(t.match(oneAt)?.[0] ?? '') ?? (THE_ONE.test(t) ? pickOnes(t.match(THE_ONE)[0]) : FUNCS.some(([, re]) => re.test(t)) ? pickOnes(t) : null);
  takeAll(oneAt); takeAll(THE_ONE);
  for (const [, re] of FUNCS) take(new RegExp(`(?:\\bthe )?(?:${re.source})(?: ones?| dials?)?`));
  const who = () => (about?.length ? about : touched.length && !madeLayout ? touched : list.map((_, i) => i));
  const set = (patch) => { for (const i of who()) if (list[i]) list[i] = { ...list[i], ...patch }; };

  // ---- size ----
  let sized = null;
  const mmAt = t.match(/\b(\d{1,2}(?:\.\d)?)\s*(?:mm|millimet(?:re|er)s?)\b(?: (?:wide|across|in diameter|diameter))?/);
  const mmSaid = mmAt && Number(mmAt[1]) <= 20 && !/\b(?:case|watch|lugs?|strap|thick|crown|bezel)\b[^.;,]{0,24}$/.test(t.slice(0, mmAt.index)) && !/^\s*(?:case|watch|thick|strap|lugs?)\b/.test(t.slice(mmAt.index + mmAt[0].length)) ? take(/\b(\d{1,2}(?:\.\d)?)\s*(?:mm|millimet(?:re|er)s?)\b(?: (?:wide|across|in diameter|diameter))?/) : null;
  const grow = take(/\b(much |a lot |far |way |a bit |a little |a touch |slightly |even |still )?(bigger|larger|wider|smaller|tinier|narrower)\b/) ?? take(/\bas (?:big|large) as (?:possible|you can|they can be|it can be|fits|they go|it goes)\b/);
  if (mmSaid || grow) {
    const idx = who().filter((i) => list[i]);
    const measure = (l) => derive(settleSubdials({ ...base, subdials: writeSubdials(l) }, { keep: true })).subdials.list;
    const before = measure(start), curList = measure(list);
    const max = /^as /.test(grow?.[0] ?? '');
    const factor = !grow || max ? 1 : (/bigger|larger|wider/.test(grow[2]) ? 1 : -1) * (/much|a lot|far|way/.test(grow[1] ?? '') ? 0.3 : /bit|little|touch|slightly/.test(grow[1] ?? '') ? 0.08 : 0.15);
    const want = idx.map((i) => (mmSaid ? Number(mmSaid[1]) : max ? 30 : r1((curList[i]?.mm ?? 8) * (1 + factor))));
    const tryAt = (k) => { const l = list.map((p) => ({ ...p })); idx.forEach((i, j) => { l[i].size = Math.max(2, r1(want[j] - k)); }); return l; };
    const errsOf = (l) => subErrors(settleSubdials({ ...base, subdials: writeSubdials(l) }, { keep: true }));
    // the size asked for, or the nearest below it that physics allows: nothing overlaps, covers the centre or leaves the dial
    let k = 0, ok = null;
    for (; k <= 300; k++) { const l = tryAt(k * 0.1); if (!errsOf(l).length) { ok = l; break; } if (Math.max(...want) - k * 0.1 < SUBDIAL_MIN) break; }
    const first = errsOf(tryAt(0))[0];
    const wasOf = (i) => { const j = start.findIndex((p) => p.at === list[i].at && p.shows === list[i].shows); return j >= 0 ? before[j]?.mm ?? null : null; };
    const was = idx.map(wasOf);
    const wantUp = max || (grow && factor > 0) || (mmSaid && was[0] != null && Number(mmSaid[1]) > was[0]);
    if (ok) {
      const now = ok[idx[0]].size, grew = was[0] == null || now > was[0] + 0.05, shrank = was[0] != null && now < was[0] - 0.05;
      if (was[0] != null && ((wantUp && !grew) || (!wantUp && !shrank))) refused = wantUp ? `${idx.length > 1 ? 'They are' : 'It is'} already as large as fits: ${was[0]} mm across. ${first ? first.message.split(/(?<=[.])\s/)[0].replace(/^At [\d.]+ mm across, /, 'Any larger and ').replace(/^The small dials (.*) would overlap.*$/, 'Any larger and the small dials $1 would overlap.') : 'Any larger and it would touch its neighbour, the centre or the edge of the dial.'}` : `${idx.length > 1 ? 'They are' : 'It is'} already ${was[0]} mm across, and ${SUBDIAL_MIN} mm is the smallest a small dial can be and still be read.`;
      else { list = ok; sized = { now, was: was[0], held: k > 0 && wantUp ? first?.message ?? '' : '', floor: k > 0 && !wantUp, n: idx.length, at: list[idx[0]].at }; verb ||= 'size'; }
    } else refused = first?.message ?? 'That size does not fit on this dial.';
  }

  // ---- colours, ring, print, hands ----
  const are = [], have = [], also = [];
  let fill = null;
  const mixed = fresh || OTHER_PART.test(t) || /\b(?:watch|dial|face)\b/.test(t.replace(/\b(?:on|in|inside) (?:the |a |my )?(?:\w+ )?(?:dial|face)\b/g, ' '));
  for (const c of coloursIn(t)) {
    const aft = c.after, bef = c.before;
    // in a sentence about more than the small dials, a colour is theirs only when it stands beside them
    const beside = /^\s*(?:colou?red )?subdialz\b/.test(aft) || /\bsubdialz\s+(?:in|to|are|is|be|all)?\s*$/.test(bef) || /\bsubdialz\b[^.;,]{0,30}$/.test(bef) && /^\s*(?:colou?red )?(?:hands?|rings?|borders?|print|numbers|numerals)\b/.test(aft) || /^\s*(?:hands?|rings?) (?:in|on|of|round|around) (?:the |each )?subdialz\b/.test(aft) || /centrehand/.test(`${bef.slice(-24)}${aft.slice(0, 14)}`);
    if (mixed && !beside) continue;
    const handAfter = /^\s*(?:colou?red )?(?:hands?|needles?|pointers?|centrehand)\b/.test(aft), handBefore = /\b(?:hands?|needles?|pointers?|centrehand)\s+(?:(?:of|in|on|for)\s+(?:(?:the\s+|all\s+|all the\s+|each of the\s+)?(?:it|them|each|that one|subdialz)\s+)?)?(?:in|to|are|is|be|should be|painted|turn)?\s*$/.test(bef);
    let role = 'fill';
    if (handAfter || handBefore) {
      const ctx = handAfter ? `${bef.slice(-34)} ${aft.slice(0, 44)}` : bef.slice(-44);
      if (/\b(?:main|hour|minute|big hands|large hands)\b/.test(ctx)) continue;
      role = /centrehand/.test(ctx) || /\bhands?\b[^.;,]{0,8}\b(?:of the )?(?:stop ?watch|chronograph)\b/.test(ctx) ? 'centre' : 'hand';
    } else if (/^\s*(?:colou?red )?(?:rings?|borders?|rims?|outlines?|edges?|circles?|surrounds?)\b/.test(aft) || /\b(?:rings?|borders?|rims?|outlines?|edges?|surrounds?)\s+(?:in|of|to|are|is|be)?\s*$/.test(bef)) role = 'ring';
    else if (/^\s*(?:numbers|numerals|print|printing|scales?|markings?|figures|text|ticks|lettering)\b/.test(aft) || /\b(?:numbers|numerals|print|printing|scales?|markings|ticks)\s+(?:in|to|are|is|be)?\s*$/.test(bef)) role = 'print';
    else if (/^\s*(?:main |big )?(?:dial|face|background)\b(?!s)/.test(aft) || /\b(?:dial|face|background) (?:in|to|is|be|should be)?\s*$/.test(bef)) role = 'dial';
    const name = nameOf(c.hex);
    if (role === 'dial') { if (c.hex.toLowerCase() !== base.dialColor.toLowerCase() && base.dialFinish !== 'skeleton') { extra.dialColor = c.hex; also.push(`the dial is ${name}`); } } else if (role === 'centre') { extra.secondsTint = c.hex; also.push(`the long stopwatch hand at the centre is ${name}`); } else if (role === 'fill') { fill = c.hex; set({ colour: c.hex }); } else if (role === 'hand') { set({ hand: c.hex }); have.push(who().length > 1 ? `${name} hands` : `${/^[aeiou]/.test(name) ? 'an' : 'a'} ${name} hand`); } else if (role === 'ring') { set({ ring: c.hex }); have.push(`${/^[aeiou]/.test(name) ? 'an' : 'a'} ${name} ring round ${who().length > 1 ? 'each' : 'it'}`); } else { set({ print: c.hex }); have.push(`${name} print`); }
    const tail = role === 'dial' ? (aft.match(/^\s*(?:main |big )?(?:dial|face|background)/)?.[0].length ?? 0) : (aft.match(/^\s*(?:colou?red )?(?:hands?|needles?|pointers?|centrehand|rings?|borders?|rims?|outlines?|edges?|circles?|surrounds?|numbers|numerals|print|printing|scales?|markings?|figures|ticks)\b/)?.[0].length ?? 0);
    t = `${t.slice(0, c.index)}${' '.repeat(c.len + tail)}${t.slice(c.index + c.len + tail)}`;
  }
  const reverse = take(/\breverse[- ]?panda\b/), panda = !reverse && take(/\bpanda\b/);
  if ((reverse || panda) && !fill) {
    const light = '#f3efe4', darkC = '#101114';
    fill = reverse ? light : darkC; set({ colour: fill });
    const dialNow = extra.dialColor ?? base.dialColor;
    if ((lumaOf(dialNow) > 0.6) === Boolean(reverse) && base.dialFinish !== 'skeleton') { extra.dialColor = reverse ? darkC : light; also.push(`the dial is ${reverse ? 'black' : 'white'} (${reverse ? 'a reverse panda is a dark dial with light' : 'a panda is a light dial with dark'} small dials)`); }
  }
  if (fill) are.unshift(nameOf(fill));
  if (take(/\b(?:same (?:colou?r )?as|match(?:es|ing)?|like) the (?:main )?dial\b/)) { set({ colour: '' }); are.push('in the dial’s own colour'); }
  if (take(/\b(?:no|without|remove (?:the )?) ?(?:rings?|borders?|rims?)\b/)) { set({ ring: 'none' }); have.push('no ring'); }
  const fin = take(/\b(?:circular|concentric|round) (?:grooves|rings|circles|lines|pattern)\b|\bsnail(?:ed|ing)\b|\bazur(?:age|e|é)\b|\brecord[- ]grooves?\b|\bgrooved\b/) ? 'snailed' : take(/\b(?:flat|flush|printed only|not sunk|level with the dial)\b/) ? 'flat' : take(/\b(?:sunk(?:en)?|recessed|sink|deeper|deep|stepped down|lowered)\b/) ? (take(/\b(?:smooth|plain)\b/) ? 'sunk' : 'deep') : take(/\b(?:smooth|plain|no grooves|without grooves)\b/) ? 'sunk' : null;
  if (fin) { for (const i of who()) if (list[i]) list[i] = { ...list[i], finish: fin === 'deep' ? (list[i].finish === 'flat' ? 'sunk' : list[i].finish) : fin }; are.push(fin === 'snailed' ? 'sunk, with fine circular grooves' : fin === 'flat' ? 'printed flat on the dial' : fin === 'sunk' ? 'sunk and smooth' : 'sunk below the dial'); }
  const hs = take(/\b(arrow|leaf|baton|stick|needle)[- ]?(?:shaped |style )?(?:hands?|pointers?)\b/);
  if (hs) { const st = hs[1] === 'stick' ? 'baton' : hs[1]; set({ handStyle: st }); have.push(`${st} hands`); }
  if (are.length || have.length || also.length) verb ||= 'style';
  const subject = () => { const w = who(); return w.length === list.length || !w.length ? (list.length === 1 ? 'the small dial' : 'the small dials') : w.length === 1 ? `the small dial ${whereOf(list[w[0]])}` : `the small dials ${listWords(w.map((i) => whereOf(list[i]))).replace(/ and at /, ' and ').replace(/, at /g, ', ')}`; };
  const looks = (subj) => { const many = /dials|^they/.test(subj); return [are.length || have.length ? `${subj} ${[are.length && `${many ? 'are' : 'is'} ${listWords(are)}`, have.length && `${many ? 'have' : 'has'} ${listWords(have)}`].filter(Boolean).join(' and ')}` : '', ...also].filter(Boolean); };

  // ---- nothing read: say what is there and what can be asked ----
  const rest = t.replace(/[+]/g, ' ').replace(/\bsubdialz\b/g, ' ').replace(/\bcentrehand\b/g, 'stopwatch hand').replace(/\s+/g, ' ').trim();
  const leftover = rest.replace(/[^a-z0-9' ]/g, ' ').replace(/\b(make|made|set|turn|give|put|add|change|have|want|would|like|please|i|we|it|its|the|a|an|and|to|be|of|in|on|with|my|me|them|they|are|is|that|this|also|too|then|all|for|can|you|could|let|lets|do|so|but|now|just|watch|instead|one|ones|bit|more|maybe|shows?|showing|which|each|every|around|round|style|styled|kind|sort|some|only|at|as|there|here|should|inside|into|background|small|little|tiny|mini|new|another|extra|dial|dials|face|both|these|those|well|hands?|place|placed|position|positions|o'clock|look|looks|looking|show|display|displays|i'd|id|need|by|have|has|get|from|up|out|away|off|rid|no|without|remove|delete|drop|lose|take|move|shift|slide|three|two|four|five|six|colou?r|colou?red|size|sized|across|wide|diameter|know|centrehand|subdialz)\b/g, ' ').replace(/\s+/g, ' ').trim();
  const onlyThis = !OTHER_PART.test(rest) && leftover.split(' ').filter(Boolean).length <= 3;
  if (!verb && !refused) {
    if (!onlyThis) return null;
    const have0 = derive(base).subdials.list;
    return { patch: {}, did: have0.length ? `Your watch has ${listSay(have0)}. Tell me what to change: where one sits, its size, its colour, its hand, what it shows, or say “remove the one ${whereOf(have0[0])}”.` : 'Your watch has no small dials yet. Say “add three small dials like a stopwatch” or “small seconds at 6” and I draw them.', shorts: [], rest, only: true, refused: true, changed: false };
  }
  const same = (l) => JSON.stringify(readSubdials(writeSubdials(l))) === JSON.stringify(readSubdials(writeSubdials(start)));
  if (refused && same(list) && !Object.keys(extra).length) return { patch: {}, did: refused, shorts: ['Your watch is unchanged.'], rest, only: onlyThis, refused: true, changed: false };

  // ---- the watch with the list on it: the movement that drives it, and what the engine had to move ----
  const stays = verb === 'size' || verb === 'style';
  const wish = settleSubdials({ ...base, ...extra, subdials: list.length || layoutOf(c0, base).length ? writeSubdials(list) : '' }, { keep: stays });
  // with no small dial left, the watch goes back to a plain movement of its own kind
  const plainNow = !list.length && CALIBERS[wish.caliber].subdials.length === 0 ? normalize({ ...wish, subdials: '' }) : wish;
  const fixed = autofix(plainNow), made = fixed.design, xb = derive(base), xm = derive(made), cm = xm.caliber;
  const patch = Object.fromEntries(Object.keys(made).filter((k) => made[k] !== base[k]).map((k) => [k, made[k]]));
  const S = xm.subdials, now = S.list;
  const count2 = ['no', 'one', 'two', 'three', 'four', 'five', 'six'];

  // ---- said plainly: what is drawn, then the one consequence that matters ----
  const shrunk = fixed.applied.find((i) => /^subdial-(overlap|edge|centre|small|place)/.test(i.id));
  const lookSaid = looks(madeLayout ? (now.length === 1 ? 'it' : 'they') : subject());
  let did;
  if (!Object.keys(patch).length) did = verb === 'set' || verb === 'add' ? `Your watch already has ${listSay(now)}, so nothing changed.` : `Nothing to change: ${looks(subject()).join('; ') || `your watch has ${listSay(now)}`} already.`;
  else if (verb === 'set') did = `Done: ${listSay(now)}.${lookSaid.length ? ` ${lookSaid.join('; ').replace(/^./, (ch) => ch.toUpperCase())}.` : ''}`;
  else if (verb === 'size') did = `Done: ${sized.n > 1 ? 'the small dials are' : `the small dial ${whereOf({ at: sized.at })} is`} now ${sized.now} mm across${sized.was != null ? ` (${sized.n > 1 ? 'they were' : 'it was'} ${sized.was} mm)` : ''}${lookSaid.length ? `; ${lookSaid.join('; ')}` : ''}.`;
  else if (verb === 'style') did = `Done: ${lookSaid.join('; ')}.`;
  else did = `Done: ${listWords(notes)}${verb === 'remove' && now.length ? `; ${now.length === 1 ? 'one remains' : `${count2[now.length]} remain`}, at ${listWords(now.map((p) => whereOf(p).replace(/^at /, '')))}` : addedCount && now.length > addedCount ? `; you now have ${count2[now.length]}` : ''}.${lookSaid.length ? ` ${lookSaid.join('; ').replace(/^./, (ch) => ch.toUpperCase())}.` : ''}${sized && verb !== 'size' ? ` ${sized.n > 1 ? 'They are' : 'It is'} ${sized.now} mm across.` : ''}`;
  const shorts = [];
  if (refused) shorts.push(refused);
  if (sized?.held) shorts.push(`That is the largest that fits: ${sized.held.split(/(?<=[.])\s/)[0].replace(/^At [\d.]+ mm across, /, 'any larger and ').replace(/^The small dials/, 'any larger and the small dials')}`.replace(/\.?$/, '.'));
  if (sized?.floor) shorts.push(`${SUBDIAL_MIN} mm is the smallest that can be read, so that is where I stopped.`);
  if (shrunk) shorts.push(`${shrunk.message.split(/(?<=[.])\s/).slice(0, 2).join(' ')}`);
  const tight = !shrunk && !sized && (verb === 'set' || verb === 'add') && now.filter((p) => p.auto && p.mm < 6.5);
  if (tight?.length) shorts.push(`They sit close together, so ${tight.length === now.length ? 'each' : `the one${tight.length > 1 ? 's' : ''} ${listWords(tight.map(whereOf)).replace(/ and at /, ' and ')}`} can only be ${Math.min(...tight.map((p) => p.mm))} mm across: any larger and two dials would overlap. Further apart they can be bigger.`);
  const pushersNow = xm.crown.pushers.length, pushersWas = xb.crown.pushers.length;
  if (made.caliber !== base.caliber) {
    const thick = xm.thickness !== xb.thickness ? `; the watch is now ${xm.thickness} mm thick (it was ${xb.thickness} mm)` : '';
    shorts.push(`${S.custom ? 'The nearest movement is' : 'It now runs on'} the ${cm.name} (${kindWords(cm)})${pushersNow && !pushersWas ? ', with two push-buttons beside the crown to start, stop and reset it and a long stopwatch hand at the centre' : !pushersNow && pushersWas ? ', so the two push-buttons are gone' : ''}${thick}.`);
  }
  const wasCustom = xb.subdials.custom;
  if (S.custom && (!wasCustom || !stays)) shorts.push(`No ready movement ${S.added.length ? `shows ${listWords(S.added.map((p) => SHOWS[p.shows].short), 'or')} on a small dial` : `has small dials at ${listWords(S.moved.map((p) => whereOf(p).replace(/^at /, '')))}`}, so your watchmaker builds the gearing under the dial: about ${MODULE_MM} mm thicker, a clearly higher price and a longer wait. It is written on the watchmaker’s sheet.`);
  else if (S.leftOff.length && made.caliber !== base.caliber) shorts.push(`This movement also has ${listWords(S.leftOff.map((o) => `${SHOWS[o.shows].short} at ${o.at}`))}: that hand is simply left off.`);
  else if (S.leftOff.length && verb === 'remove') shorts.push('The movement stays as it is: that hand is simply left off, which needs no extra work.');
  if (base.dateWindow && !made.dateWindow) shorts.push(cm.datePos ? 'The date window had no free place left, so it is gone.' : `The ${cm.name} has no date, so the date window is gone.`);
  else if (made.dateWindow && made.datePosition !== base.datePosition) shorts.push(now.length ? `The date window moved ${made.datePosition === 'at-430' ? 'to between 4 and 5' : `to ${made.datePosition.slice(3)}`}, clear of the small dials.` : 'The date window is back at 3.');
  if (made.caseDiameter !== base.caseDiameter) shorts.push(`The case had to grow to ${made.caseDiameter} mm to hold this movement (it was ${base.caseDiameter} mm).`);
  const covered = now.filter((p) => p.at === Math.round(p.at) && p.at && !start.some((q) => q.at === p.at)).map((p) => p.at);
  if (covered.length && made.markers !== 'none' && made.dialFinish !== 'skeleton' && shorts.length < 2) shorts.push(`The hour marker${covered.length > 1 ? 's' : ''} at ${listWords(covered.map(String))} ${covered.length > 1 ? 'make' : 'makes'} way for ${covered.length > 1 ? 'them' : 'it'}.`);
  return { patch, did, shorts, rest, only: onlyThis, refused: false, changed: Object.keys(patch).length > 0, design: made, adjusted: fixed.applied, wish: { subdials: list.length ? writeSubdials(list) : '', ...extra }, verb, count: now.length };
}

/** A plain answer to a question about the small dials, or null when the question is about something else. */
export function subdialAnswer(words, baseDesign) {
  const t = subdialTidy(words).toLowerCase();
  if (!new RegExp(`\\b${NOUN}\\b`).test(t) && !/\bstopwatch\b|\bsmall seconds\b/.test(t)) return null;
  if (!baseDesign) return 'A small dial is a little dial inside the main one with its own hand. It can show the running seconds, the minutes and hours of a stopwatch, a second time zone, the day, the date or how much winding is left. Say “three small dials like a stopwatch” and I draw them.';
  const d = normalize(baseDesign), x = derive(d), S = x.subdials, c = x.caliber;
  const all = [...S.list.map((p) => ({ at: p.at, shows: p.shows, where: whereOf(p) })), ...(S.own ? [] : layoutOf(c, d).filter((o) => o.kind !== 'subdial').map((o) => ({ ...o, where: `at ${o.at}` })))];
  if (!all.length) return 'Your watch has no small dials now. A small dial can show the running seconds, the minutes and hours of a stopwatch, a second time zone, the day or the power reserve: say “add three small dials like a stopwatch” and I draw them.';
  const each = `${all.map((p, i) => `${i ? 'the' : 'The'} one ${p.where} ${SHOWS[p.shows].does}`).join('; ')}.`;
  const centre = S.centre === 'chrono' ? ' The long hand at the centre is the stopwatch’s seconds hand: the upper button starts and stops it, the lower one sends everything back to zero.' : '';
  const drive = S.custom ? ` They need gearing your watchmaker builds under the dial, on the ${c.name}.` : ` They are driven by the ${c.name}.`;
  return `${each}${centre}${drive}`;
}
