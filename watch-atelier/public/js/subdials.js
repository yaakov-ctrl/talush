// Small dials: the dials inside the dial (stopwatch counters, small seconds, a second time zone, the day, a date
// pointer, the month, a power reserve, a moon phase). Each one is a part the client designs: what it shows, where it
// sits, how big it is, its colour and finish, its ring, its print and its hand.
//
// The design holds them in `subdials`: '' means "the movement's own small dials, drawn as they always were" (so a
// design saved before this field existed loads unchanged), 'none' means no small dial at all, and anything else is a
// list kept as JSON text. The engine measures every one on this watch (subdialsOf), refuses only what physics refuses
// (validateSubdials: two that overlap, one over the centre, the date window or the edge, one too small to read) and
// says truthfully which movement drives the layout, or that the watchmaker has to build the gearing under the dial.
import { CALIBERS, dateHour } from './catalog.js';
import { movementTurn } from './consequences.js';
import { isHex, nameOf, lumaOf } from './colours.js';

const r1 = (n) => Math.round(n * 10) / 10;
const rad = (deg) => (deg * Math.PI) / 180;

/** What a small dial can show. `chrono`: it belongs to the stopwatch and stands at zero until the stopwatch runs. */
export const SHOWS = {
  seconds: { name: 'Running seconds', short: 'running seconds', plain: 'the seconds of the time, always turning', does: 'shows the seconds ticking by, so you can see that the watch is running' },
  minutes30: { name: '30-minute counter', short: 'stopwatch minutes', plain: 'counts the stopwatch minutes, up to 30', does: 'counts the minutes of the stopwatch, up to 30', chrono: true },
  minutes60: { name: '60-minute counter', short: 'stopwatch minutes', plain: 'counts the stopwatch minutes, up to 60', does: 'counts the minutes of the stopwatch, up to 60', chrono: true },
  hours12: { name: '12-hour counter', short: 'stopwatch hours', plain: 'counts the stopwatch hours, up to 12', does: 'counts the hours of the stopwatch, up to 12', chrono: true },
  hours24: { name: '24-hour hand', short: 'the 24-hour time', plain: 'the same time on a 24-hour scale: day or night at a glance', does: 'shows the same time on a 24-hour scale, so you can tell morning from evening' },
  gmt: { name: 'Second time zone', short: 'a second time zone', plain: 'the hour in another country, on a 24-hour scale', does: 'shows the hour in another country, on a 24-hour scale' },
  day: { name: 'Day of the week', short: 'the day of the week', plain: 'a hand that points to the day', does: 'points to the day of the week' },
  date: { name: 'Date pointer', short: 'the date', plain: 'a hand that points to the date, 1 to 31', does: 'points to the date, from 1 to 31' },
  month: { name: 'Month', short: 'the month', plain: 'a hand that points to the month', does: 'points to the month' },
  reserve: { name: 'Power reserve', short: 'the power reserve', plain: 'how much running time is left before it needs winding', does: 'shows how much running time is left before the watch needs winding' },
  moon: { name: 'Moon phase', short: 'the moon phase', plain: 'the shape of the moon tonight', does: 'shows the shape of the moon tonight' },
  decor: { name: 'Decorative', short: 'decoration only', plain: 'printed for the look, with no hand', does: 'is there for the look only and shows nothing' },
};
export const SUBDIAL_FINISH = { snailed: 'Sunk, with fine circular grooves', sunk: 'Sunk, smooth', flat: 'Level with the dial, printed' };
export const SUBDIAL_HANDS = { needle: 'Needle', baton: 'Baton', leaf: 'Leaf', arrow: 'Arrow' };
export const SUBDIALS_MAX = 6;
/** The smallest a small dial may be across, in mm: under this its hand cannot be made straight or read. */
export const SUBDIAL_MIN = 4;
const FINISH_SAY = { snailed: 'sunk with circular grooves', sunk: 'sunk, smooth', flat: 'printed flat' };

const hexOr = (v, also = []) => (isHex(v) ? String(v).toLowerCase() : also.includes(v) ? v : '');
const num = (v, lo, hi, step = 0.1) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n / step) * step)) : 0; };

/** One small dial with every field in its own form, or null when it says nothing usable. */
export function cleanSubdial(m) {
  if (!m || typeof m !== 'object') return null;
  const shows = Object.hasOwn(SHOWS, m.shows) ? m.shows : 'seconds';
  let at = num(m.at, 0, 12, 0.5); if (Number(m.at) > 0 && at < 0.5) at = 12;
  const x = at ? 0 : r1(num(m.x, -30, 30)), y = at ? 0 : r1(num(m.y, -30, 30));
  if (!at && Math.hypot(x, y) < 0.05) return null; // neither an hour nor a place
  return {
    shows, at, x, y, size: m.size ? r1(num(m.size, 2, 30)) : 0,
    colour: hexOr(m.colour ?? m.color), finish: Object.hasOwn(SUBDIAL_FINISH, m.finish) ? m.finish : 'snailed',
    ring: hexOr(m.ring, ['none']), print: hexOr(m.print), hand: hexOr(m.hand), handStyle: Object.hasOwn(SUBDIAL_HANDS, m.handStyle) ? m.handStyle : 'needle',
  };
}
/** The list a design holds: [] for '' and 'none'. */
export function readSubdials(value) {
  let list = value;
  if (typeof value === 'string') { if (!value || value === 'none') return []; try { list = JSON.parse(value); } catch { return []; } }
  return (Array.isArray(list) ? list : []).map(cleanSubdial).filter(Boolean).slice(0, SUBDIALS_MAX);
}
/** A list as the design keeps it: JSON text, or 'none' for an empty list. */
const BLANK = { x: 0, y: 0, size: 0, colour: '', finish: 'snailed', ring: '', print: '', hand: '', handStyle: 'needle' };
/** Only what was chosen is kept: a field at its usual value is left out of the text. */
const brief = (s) => Object.fromEntries(Object.entries(s).filter(([k, v]) => !(k in BLANK) || v !== BLANK[k]));
export const writeSubdials = (list) => { const l = readSubdials(list); return l.length ? JSON.stringify(l.map(brief)) : 'none'; };
const plainEntry = (s) => !s.size && !s.colour && s.finish === 'snailed' && !s.ring && !s.print && !s.hand && s.handStyle === 'needle';

/** Hour `pos` of the movement, where it lands on the dial once the movement is turned for the crown. */
export const turnedHour = (pos, d) => { const t = movementTurn(d); return t ? ((pos + t - 1) % 12) + 1 : pos; };
/**
 * Everything a stock movement shows away from the centre, where it lands on this dial: [{ at, shows, kind }].
 * kind 'subdial' is a small dial with a hand; 'moon' and 'gauge' are the calibre's own windows.
 */
export function layoutOf(c, d = null) {
  const to = (h) => (d ? turnedHour(h, d) : h);
  return [
    ...(c.subdials ?? []).map((h) => ({ at: to(h), shows: c.dials?.[h] ?? (c.complications.includes('chrono') ? (h === 3 ? 'minutes30' : 'seconds') : 'seconds'), kind: 'subdial' })),
    ...(c.moon ? [{ at: to(c.moon), shows: 'moon', kind: 'moon' }] : []), ...(c.gauge ? [{ at: to(c.gauge), shows: 'reserve', kind: 'gauge' }] : []),
  ];
}
/** The list this design would hold if its movement's own small dials were written out: what a first edit starts from. */
export const ownList = (d) => (d.subdials === '' ? layoutOf(CALIBERS[d.caliber], d).map((s) => cleanSubdial({ shows: s.shows, at: s.at })) : readSubdials(d.subdials));

/** Called from normalize(): the list in its own form; a list that only repeats the movement's own layout is '' again. */
export function normalizeSubdials(out, source = {}) {
  const given = Array.isArray(source.subdials) ? source.subdials : out.subdials;
  if (given === '' || given == null) { out.subdials = ''; return; }
  const list = readSubdials(given);
  const stock = layoutOf(CALIBERS[out.caliber], out);
  const same = list.length === stock.length && list.every((s) => plainEntry(s) && stock.some((o) => o.at === s.at && o.shows === s.shows));
  out.subdials = same && list.length ? '' : list.length ? writeSubdials(list) : stock.length ? 'none' : '';
}

/** How a movement serves a list: which entries it drives where they are, which need work under the dial, which of its own hands are left off. */
export function serve(list, c, d = null) {
  const stock = layoutOf(c, d), used = new Set();
  const missing = [];
  for (const s of list) {
    if (s.shows === 'decor') continue;
    const i = stock.findIndex((o, k) => !used.has(k) && s.at && o.at === s.at && o.shows === s.shows);
    if (i >= 0) used.add(i); else missing.push(s);
  }
  // a function the movement has, only somewhere else: gearing under the dial moves it. One it lacks needs a module that adds it.
  const spare = stock.filter((o, k) => !used.has(k)).map((o) => o.shows);
  const moved = [], added = [];
  for (const s of missing) { const k = spare.indexOf(s.shows); if (k >= 0 || (SHOWS[s.shows].chrono && c.complications.includes('chrono')) || s.shows === 'seconds') { if (k >= 0) spare.splice(k, 1); moved.push(s); } else added.push(s); }
  return { stock, missing, moved, added, leftOff: stock.filter((o, k) => !used.has(k)), custom: missing.length > 0 };
}

const hourName = (h) => (h === Math.round(h) ? String(h) : `${Math.floor(h)}:30`);
/** "at 3", "between 4 and 5", "left of centre". */
export const whereOf = (s) => (s.at ? (s.at === Math.round(s.at) ? `at ${s.at}` : `between ${Math.floor(s.at)} and ${Math.floor(s.at) % 12 + 1}`) : `${Math.abs(s.x) > Math.abs(s.y) ? (s.x < 0 ? 'left' : 'right') : s.y < 0 ? 'above' : 'below'} of centre`);

/**
 * Every small dial of this watch, measured: { own, list, custom, moved, added, leftOff, module, centre }.
 * Each entry of `list` carries its place in mm from the centre (x to the right, y down), its radius `r`, the angle and
 * distance of its pivot, and `driven` (the movement drives it where it is).
 */
export function subdialsOf(d, x) {
  const c = x.caliber, shaped = Boolean(x.shape.shapedDial), skel = d.dialFinish === 'skeleton';
  const a = x.dialD / 2, b = shaped ? a + (x.caseLength - d.caseDiameter) / 2 : a;
  const inner = Math.min(c.movementD / 2, a) * 0.56;
  const own = d.subdials !== '';
  const raw = own ? readSubdials(d.subdials) : layoutOf(c, d).filter((s) => s.kind === 'subdial').map((s) => cleanSubdial({ shows: s.shows, at: s.at }));
  const edge = (deg) => (shaped ? Math.min(a / Math.abs(Math.sin(rad(deg)) || 1e-9), b / Math.abs(Math.cos(rad(deg)) || 1e-9)) : a);
  const usual = Math.min(a * (skel ? 0.2 : 0.27), inner * 0.62);
  const placed = raw.map((s, index) => {
    let px, py;
    if (s.at) { const dist = shaped && (s.at === 6 || (own && s.at === 12)) ? b * 0.52 : skel ? inner * 0.95 : inner; px = dist * Math.sin(rad(s.at * 30)); py = -dist * Math.cos(rad(s.at * 30)); } else { px = s.x; py = s.y; }
    const dist = Math.hypot(px, py), deg = ((Math.atan2(px, -py) * 180) / Math.PI + 360) % 360;
    return { ...s, index, x: r1(px * 100) / 100, y: r1(py * 100) / 100, dist, deg, room: edge(deg) - dist };
  });
  // a size nobody chose is the usual one, made smaller where the neighbours, the edge or the centre leave less room
  for (const p of placed) {
    if (p.size) { p.r = p.size / 2; p.auto = false; continue; }
    let r = usual;
    if (own) {
      for (const q of placed) if (q !== p) r = Math.min(r, (Math.hypot(p.x - q.x, p.y - q.y) - 0.3) / (q.size ? 1 : 2) - (q.size ? q.size / 2 : 0));
      r = Math.max(Math.min(r, p.room - 0.35, p.dist - CENTRE), Math.min(usual, 1));
    }
    p.r = Math.round(r * 100) / 100; p.auto = true;
  }
  const s = own ? serve(raw, c, d) : { stock: layoutOf(c, d), missing: [], moved: [], added: [], leftOff: [], custom: false };
  const driven = new Set(raw.filter((m) => !s.missing.includes(m)));
  placed.forEach((p, i) => { p.driven = driven.has(raw[i]) && raw[i].shows !== 'decor'; p.mm = r1(p.r * 2); p.name = SHOWS[p.shows].name; });
  const chrono = c.complications.includes('chrono');
  // the hand at the centre: the stopwatch's own on a chronograph; the running seconds unless a small dial shows them
  const centre = chrono ? 'chrono' : c.complications.includes('smallseconds') || raw.some((m) => m.shows === 'seconds') ? null : 'seconds';
  // the calibre's own moon and gauge windows are drawn as they always were while the list is the movement's own
  return { own, list: placed, custom: s.custom, moved: s.moved, added: s.added, leftOff: own ? s.leftOff : [], module: s.custom ? MODULE_MM : 0, centre, a, b, edge };
}
/** Clearance kept round the centre for the hands' own pipe and cap, in mm. */
const CENTRE = 1.7;
/** What gearing or a module under the dial adds to the height of the watch, in mm: a working figure the watchmaker confirms. */
export const MODULE_MM = 1.2;

/** The date window as a box on this dial, or null. */
function dateBox(d, x) {
  const c = x.caliber, hr = dateHour(d);
  if (!hr || d.dialFinish === 'skeleton') return null;
  const r0 = Math.min(c.movementD / 2 - 3.2, x.dialD / 2 - 3.2);
  return { x: r0 * Math.sin(rad(hr * 30)), y: -r0 * Math.cos(rad(hr * 30)), hw: 2.15, hh: 1.9 };
}
const hitsBox = (p, bx) => { const dx = Math.max(Math.abs(p.x - bx.x) - bx.hw, 0), dy = Math.max(Math.abs(p.y - bx.y) - bx.hh, 0); return Math.hypot(dx, dy) < p.r + 0.15; };

/** The list with one entry changed (or removed when `patch` is null), as the design keeps it. */
export function withSubdial(d, index, patch) {
  const list = ownList(d);
  if (patch === null) list.splice(index, 1); else if (index >= 0 && index < list.length) list[index] = { ...list[index], ...patch }; else list.push(patch);
  return writeSubdials(list);
}

/**
 * Physics, and nothing else. Two small dials that overlap, one over the centre of the hands, over the date window or
 * past the edge of the dial, and one too small for its hand: each is refused with its reason and the nearest that works.
 */
export function validateSubdials(d, x, { error, warn, info }) {
  const S = x.subdials, c = x.caliber;
  if (!S) return;
  const list = S.list, say = (p) => `the small dial ${whereOf(p)}`;
  const fixSize = (p, mm) => ({ subdials: withSubdial(d, p.index, { size: Math.max(SUBDIAL_MIN, Math.floor(mm * 10) / 10) }) });
  if (S.own) {
    for (const p of list) {
      const most = r1(Math.min(p.room - 0.35, p.dist - CENTRE) * 2);
      if (p.mm < SUBDIAL_MIN && most >= SUBDIAL_MIN) { error('subdial-small', `A small dial ${p.mm} mm across is too small: its hand would be under 2 mm long, too fine to make straight or to read. The smallest that works is ${SUBDIAL_MIN} mm.`, fixSize(p, SUBDIAL_MIN), `${SUBDIAL_MIN} mm`); return; }
      if (p.room - p.r < 0.3 && most >= SUBDIAL_MIN) { error('subdial-edge', `At ${p.mm} mm across, ${say(p)} would run past the edge of the dial. The largest that fits there is ${Math.floor(most * 10) / 10} mm.`, fixSize(p, most), `${Math.floor(most * 10) / 10} mm`); return; }
      if (p.dist - p.r < CENTRE - 0.05 && most >= SUBDIAL_MIN) { error('subdial-centre', `At ${p.mm} mm across, ${say(p)} would cover the centre, where the main hands turn. The largest that fits there is ${Math.floor(most * 10) / 10} mm.`, fixSize(p, most), `${Math.floor(most * 10) / 10} mm`); return; }
      if (most < SUBDIAL_MIN) { error('subdial-place', `There is no room for a readable small dial ${whereOf(p)}: between the centre and the edge of this dial only ${Math.max(0, most)} mm is free, and the smallest that can be read is ${SUBDIAL_MIN} mm.`, { subdials: withSubdial(d, p.index, null) }, 'Remove it'); return; }
    }
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const p = list[i], q = list[j], gap = Math.hypot(p.x - q.x, p.y - q.y);
      if (gap >= p.r + q.r + 0.25) continue;
      // each keeps its share of the room between the two pivots; when even the smallest readable dials would touch, the later one goes
      const each = Math.floor((gap - 0.3) * 10) / 10;
      if (each >= SUBDIAL_MIN) {
        const list2 = ownList(d); const big = p.r >= q.r ? p : q, small = big === p ? q : p;
        const smallMm = Math.min(small.mm, each); const bigMm = Math.floor(Math.min(big.mm, (gap - 0.3 - smallMm / 2) * 2) * 10) / 10;
        list2[big.index] = { ...list2[big.index], size: Math.max(SUBDIAL_MIN, bigMm) }; if (small.mm > smallMm) list2[small.index] = { ...list2[small.index], size: smallMm };
        error('subdial-overlap', `The small dials ${whereOf(p)} and ${whereOf(q)} would overlap: their centres are ${r1(gap)} mm apart and together they need ${r1(p.r + q.r + 0.3)} mm. Two dials cannot share one piece of the dial, so the larger one is made ${Math.max(SUBDIAL_MIN, bigMm)} mm.`, { subdials: writeSubdials(list2) }, 'Make them fit');
      } else error('subdial-overlap', `The small dials ${whereOf(p)} and ${whereOf(q)} sit only ${r1(gap)} mm apart, too close for two dials that can be read (each needs ${SUBDIAL_MIN} mm). One of them has to move or go.`, { subdials: withSubdial(d, q.index, null) }, `Remove the one ${whereOf(q)}`);
      return;
    }
  }
  const box = dateBox(d, x);
  const under = box && list.find((p) => hitsBox(p, box));
  if (under) {
    const clear = ['at-3', 'at-430', 'at-6'].find((pos) => { const b2 = dateBox({ ...d, datePosition: pos }, x); return b2 && !list.some((p) => hitsBox(p, b2)); });
    const free = clear && !(clear === 'at-6' && c.moon === 6);
    error(d.datePosition === 'at-6' && !S.own ? 'date-6' : 'subdial-date', `The date window would sit inside ${say(under)}: a window cut there leaves no room for the small hand to turn.`, free ? { datePosition: clear } : { dateWindow: false }, free ? `Date ${clear === 'at-430' ? 'between 4 and 5' : `at ${clear.slice(3)}`}` : 'Remove the date window');
  }
  if (S.custom) {
    const what = [S.moved.length && `${listWords(S.moved.map((p) => `${SHOWS[p.shows].short} ${whereOf(p)}`))} ${S.moved.length === 1 ? 'is' : 'are'} not where the ${c.name} has ${S.moved.length === 1 ? 'it' : 'them'}`, S.added.length && `the ${c.name} has no ${listWords(S.added.map((p) => SHOWS[p.shows].name.toLowerCase()), 'or')}`].filter(Boolean).join(', and ');
    info('subdial-custom', `No ready movement gives this layout of small dials (${what}). It can be made: your watchmaker builds a module (extra gearing) under the dial for it. Expect about ${MODULE_MM} mm more thickness, a clearly higher price and a longer wait; each maker quotes both.`);
  }
  if (S.own && S.leftOff.length && !S.custom) info('subdial-left-off', `The ${c.name} also drives ${listWords(S.leftOff.map((o) => `${SHOWS[o.shows].short} at ${hourName(o.at)}`))}: ${S.leftOff.length === 1 ? 'that hand is' : 'those hands are'} simply left off, which needs no extra work.`);
  for (const p of list) if (S.own && p.print && p.colour && Math.abs(lumaOf(p.print) - lumaOf(p.colour)) < 0.18) warn('subdial-print', `The print of ${say(p)} is close to its background, so it will be hard to read.`, { subdials: withSubdial(d, p.index, { print: '' }) }, 'Contrasting print');
}
const listWords = (items, and = 'and') => (items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} ${and} ${items.at(-1)}`);
export { listWords as subdialWords };

/** "black", "the dial's own colour". */
const colourSay = (hex, fallback) => (hex ? `${nameOf(hex)} (${hex})` : fallback);
/**
 * One row per small dial for the watchmaker's sheet: { label, function, position, diameter, finish, hand, driven }.
 * `diameter` is in mm; `driven` names the movement or the module that turns its hand.
 */
export function subdialRows(d, x) {
  const S = x.subdials, c = x.caliber;
  return S.list.map((p) => ({
    label: `Small dial ${whereOf(p)}`,
    function: `${SHOWS[p.shows].name} (${SHOWS[p.shows].plain})`,
    position: p.at ? `${hourName(p.at)} o'clock, pivot ${r1(p.dist)} mm from the centre${p.driven ? ' (exact axis from the calibre drawing)' : ''}` : `pivot ${r1(p.x)} mm right, ${r1(p.y)} mm down from the centre`,
    diameter: p.mm,
    finish: `${colourSay(p.colour, 'the dial’s own colour, a shade apart')}, ${FINISH_SAY[p.finish]}; ring ${p.ring === 'none' ? 'none' : colourSay(p.ring, 'polished metal, as the hands')}; print ${colourSay(p.print, 'contrasting with its ground')}`,
    hand: p.shows === 'decor' || p.shows === 'moon' ? 'none' : `${SUBDIAL_HANDS[p.handStyle].toLowerCase()}, ${colourSay(p.hand, 'as the main hands')}, about ${r1(p.r * 0.82)} mm long`,
    driven: p.shows === 'decor' ? 'nothing: printed only' : p.driven ? `the ${c.name}, as supplied` : `a custom module under the dial (${S.added.some((q) => q.at === p.at && q.shows === p.shows) ? `the ${c.name} has no such function` : `the ${c.name} has it elsewhere`}): to be designed and priced by the watchmaker`,
  }));
}
/** The lines about the movement that the sheet must carry beside the rows: the module, hands left off, figures to confirm. */
export function subdialNotes(d, x) {
  const S = x.subdials, c = x.caliber, out = [];
  if (S.custom) out.push(`Custom module: no stock movement gives this layout of small dials. Extra gearing under the dial, about ${MODULE_MM} mm high (working figure), designed and made for this watch; base movement ${c.name}.`);
  if (S.leftOff.length) out.push(`Left off: the ${c.name} also drives ${listWords(S.leftOff.map((o) => `${SHOWS[o.shows].name.toLowerCase()} at ${hourName(o.at)}`))}; no hand is fitted there and the dial is not pierced.`);
  if (c.confirm?.length) out.push(`To confirm with the supplier before production (${c.name}): ${c.confirm.join('; ')}.`);
  return out;
}
/** A small dial in a few plain words: "stopwatch minutes at 3". */
export const subdialSay = (p) => `${SHOWS[p.shows].short} ${whereOf(p)}`;
/** One short phrase for a list: "three small dials: stopwatch minutes at 3, stopwatch hours at 6 and running seconds at 9". */
export function listSay(list) {
  const n = ['no', 'one', 'two', 'three', 'four', 'five', 'six'][list.length] ?? list.length;
  return list.length ? `${n} small dial${list.length === 1 ? '' : 's'}: ${listWords(list.map(subdialSay))}` : 'no small dials';
}
/** How a list reads in a label or a change line. */
export const subdialsValue = (v, d) => (v === '' ? 'as the movement has them' : v === 'none' ? 'none' : readSubdials(v).map((s) => `${SHOWS[s.shows].name.toLowerCase()} ${whereOf(s)}${s.size ? `, ${s.size} mm` : ''}${s.colour ? `, ${nameOf(s.colour)}` : ''}${s.hand ? `, ${nameOf(s.hand)} hand` : ''}${s.ring && s.ring !== 'none' ? `, ${nameOf(s.ring)} ring` : ''}${s.finish !== 'snailed' ? `, ${FINISH_SAY[s.finish]}` : ''}`).join('; '));

/** One small dial described for a photograph: where it is, how large beside the dial, its colour, finish, ring, scale and hand. */
export function subdialPrompt(p, x) {
  const where = p.at ? (Number.isInteger(p.at) ? `at ${p.at} o'clock` : `between ${Math.floor(p.at)} and ${Math.floor(p.at) + 1} o'clock`) : `${Math.abs(p.x) < 1 ? '' : p.x > 0 ? 'right of' : 'left of'}${Math.abs(p.y) < 1 ? '' : `${Math.abs(p.x) < 1 ? '' : ' and '}${p.y > 0 ? 'below' : 'above'}`} the centre`;
  const share = Math.round((p.mm / x.dialD) * 100);
  const scale = { seconds: 'a 60-second scale with 60, 15, 30, 45', minutes30: 'a 30-minute scale with 30, 10, 20', minutes60: 'a 60-minute scale with 60, 20, 40', hours12: 'a 12-hour scale with 12, 3, 6, 9', hours24: 'a 24-hour scale with 24, 6, 12, 18', gmt: 'a 24-hour scale with 24, 6, 12, 18', day: 'the seven days of the week as letters round the edge', date: 'a 31-day date scale round the edge', month: 'the twelve months as letters round the edge', reserve: 'an arc from empty to full with a red low end', moon: 'a moon-phase window with a gold moon and stars on a deep blue disc', decor: 'no scale' }[p.shows];
  const ground = p.colour ? `solid ${nameOf(p.colour)} (${p.colour})` : 'the dial colour, a shade apart';
  const finish = p.finish === 'snailed' ? 'sunk below the dial with fine concentric grooves' : p.finish === 'sunk' ? 'sunk below the dial, smooth' : 'printed flat on the dial';
  const ring = p.ring === 'none' ? 'no ring round it' : p.ring ? `a ${nameOf(p.ring)} (${p.ring}) ring round it` : 'a thin polished metal ring round it';
  const hand = p.shows === 'moon' || p.shows === 'decor' ? 'no hand' : `its own small ${p.handStyle} hand${p.hand ? ` in ${nameOf(p.hand)} (${p.hand})` : ''}`;
  return `Sub-dial ${where} (${SHOWS[p.shows].name.toLowerCase()}): a small round register about ${share}% of the dial's width, ${ground}, ${finish}, ${ring}, ${scale}${p.print ? ` printed in ${nameOf(p.print)}` : ''}, and ${hand}.`;
}
