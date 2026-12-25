// Knock-on effects: what one choice does to the parts around it.
// A watch is a small space shared by many parts. This module holds (1) the geometry of the crown, the pushers and the
// lugs, measured the same way the drawings draw them, and (2) RULES, a table of the places where two parts want the
// same space or work against each other. Each rule says, in one plain sentence, what collides and why, and lists the
// real-world ways out ("ways"), each a named patch. The engine turns a rule with one way out into an ordinary fix, and a
// rule with several into a question for the client: nothing is "Done" while two parts occupy the same space.
//
// To add a rule: append an entry to RULES. `when` sees the design, what derives from it and the crown geometry; `ways`
// returns the patches in the order a watchmaker would recommend them. Nothing else needs to change.
import { OPTIONS, BEZELS, SHAPES, LUG_WIDTHS, LEATHERS, dateHour } from './catalog.js';

const rad = (deg) => (deg * Math.PI) / 180;
const deg = (r) => (r * 180) / Math.PI;
const round1 = (n) => Math.round(n * 10) / 10;

/** Clock angle of every crown position, in degrees from 12, clockwise. */
export const CROWN_DEG = { 3: 90, 4: 120, 9: 270, 12: 0, 2: 60, 10: 300, 1.5: 45, 10.5: 315 };
const CROWN_SCALE = { small: 0.72, regular: 1, large: 1.25, oversize: 1.5 };
export const TOP_STYLES = ['bullhead', 'pocket', 'hooded', 'recessed'];
const NUMERALS = ['arabic', 'arabic-raised', 'breguet', 'roman', 'hebrew'];
const ROUNDISH = (shape) => shape === 'round';

/** The dial and movement are turned a quarter so that the crown sits above the 12 (a crown at 12, or a sideways dial). */
export const stemAtTwelve = (d) => d.crownPosition === '12' || d.dialTurn === 'sideways';

/** Hours the movement is turned in the case, clockwise: 9 (a quarter back) with the stem at 12, 6 (half a circle) with the crown on the left, else 0. */
export const movementTurn = (d) => (stemAtTwelve(d) ? 9 : CROWN_DEG[d.crownPosition] > 180 ? 6 : 0);

/** Choices that only mean something beside another choice are dropped quietly. Called from normalize(). */
export function normalizeKnock(out) {
  if (out.crownPosition !== '12') out.crownTop = 'open';
  if (out.dialTurn === 'sideways' && (!['3', '9'].includes(out.crownPosition) || SHAPES[out.caseShape].ratio !== 1)) out.dialTurn = 'upright';
  // a straight flank has one place above the middle
  if (!ROUNDISH(out.caseShape)) out.crownPosition = { 1.5: '2', 10.5: '10' }[out.crownPosition] ?? out.crownPosition;
  return out;
}

/** Half the width of a lug where it leaves a round case, as the drawings draw it. `slender`: drawn slim to make room for a crown beside it. */
function lugRootHalf(d, A, slender) {
  const lw = d.lugWidth / 2, tipOut = lw + Math.max(2, Math.min(2.9, A * 0.13));
  if (d.lugStyle === 'teardrop') return lw + 3.3;
  if (d.lugStyle === 'wire') return lw + 2.6;
  if (d.lugStyle === 'integrated') return slender ? lw + 3.2 : Math.max(lw + 2.6, A * 0.82) + 0.3;
  return slender ? Math.min(tipOut + 1.4, A * 0.968) : Math.max(A * 0.854, tipOut + 1.4);
}

/**
 * Where the crown and the pushers are, and how much room they take, in millimetres. The drawings (render.js, render3d.js)
 * and the rules below read the same numbers, so what is checked is what is drawn.
 * x is derive(d) without this module's own additions (caseLength and lugToLug are all it reads).
 */
export function crownGeo(d, x) {
  const A = d.caseDiameter / 2, B = x.caseLength / 2, lw = d.lugWidth / 2, lug = x.lugToLug / 2;
  const round = ROUNDISH(d.caseShape), screw = d.crown === 'screw-down';
  const at = CROWN_DEG[d.crownPosition] ?? 90;
  const top = d.crownPosition === '12' ? d.crownTop : null;
  const recessed = top === 'recessed';
  let dia = (screw ? Math.max(5.2, A * 0.3) : Math.max(4.4, A * 0.26)) * (CROWN_SCALE[d.crownSize] ?? 1);
  if (recessed) dia = Math.min(dia, 5);
  const style = recessed ? 'knurled' : d.crownStyle; // a crown let into the case is a plain knurled disc
  const body = style === 'onion' ? dia * 0.78 + 0.5 : style === 'cabochon' ? (screw ? 2.3 : 2) + 2.6 : style === 'conical' ? dia * 0.72 : screw ? 2.9 : 2.5;
  const sink = recessed ? Math.max(0, body - 1.2) : 0; // how far the crown sits inside the case edge
  const gap = recessed ? 0 : screw ? 0.5 : 0.8;
  const half = dia * (style === 'onion' ? 0.68 : style === 'conical' ? 0.56 : 0.5); // half its widest width, as drawn
  const guards = d.crownGuards === 'guards' && at !== 0;
  const reach = gap + body - sink; // how far it stands out from the case edge
  const offAxis = ![0, 90, 270].includes(at);
  // on a case with straight flanks an off-axis crown slides along the flank instead of turning round the case
  const slide = offAxis && !round ? (at < 90 || at > 270 ? -1 : 1) * B * 0.4 : 0;
  const side = at > 180 ? -1 : 1;
  const chrono = x.caliber.complications.includes('chrono');

  // room beside the lugs
  const slender = offAxis || guards || chrono;
  const lugAngle = round ? deg(Math.asin(Math.min(0.98, lugRootHalf(d, A, slender) / A))) : 0;
  const spread = half + (guards ? 3 : 0);
  let clear = true;
  if (at !== 0) {
    if (round) clear = Math.min(at % 180, 180 - (at % 180)) - deg(Math.asin(Math.min(1, spread / A))) - 1.5 >= lugAngle;
    else clear = Math.abs(slide) + spread + 0.5 <= B * ({ cushion: 0.66, tonneau: 0.7 }[d.caseShape] ?? 0.72);
  }

  // pushers: either side of the crown, set by the case maker
  let pushers = [];
  let pusherAngle = 30, pushersFit = true;
  if (chrono) {
    if (at === 0) {
      // between the upper lugs: close to the crown, inside the lugs
      // a pusher is 3.5 mm across and stands 3.4 mm out along its own radius: its inner edge must clear the crown, its outer corner the lug
      const R = (p) => (round ? A : B / Math.cos(p * Math.PI / 180)), sin = (p) => Math.sin(p * Math.PI / 180), cos = (p) => Math.cos(p * Math.PI / 180);
      const steps = Array.from({ length: 100 }, (_, i) => 4 + i * 0.5);
      const least = steps.find((p) => R(p) * sin(p) - 1.75 * cos(p) >= half + 0.6) ?? 90;
      const most = steps.filter((p) => (R(p) + 3.4) * sin(p) + 1.95 * cos(p) <= lw - 0.5).at(-1) ?? 0;
      pushersFit = !top || top === 'open' || (least <= most && top !== 'hooded'); // a hood has a window for the crown, none for pushers
      pusherAngle = Math.round(pushersFit && top && top !== 'open' ? (least + Math.min(most, least + 6)) / 2 : 30);
      pushers = [360 - pusherAngle, pusherAngle];
    } else if (at === 120) pushers = [55, 90];
    else {
      // 30 degrees either side of the crown, as always; a little closer where the lug's shoulder would otherwise be in the way
      const spreadBy = (round ? 60 - deg(Math.asin(Math.min(1, 2.4 / A))) >= lugAngle : d.caseShape !== 'cushion') ? 30 : 26;
      pushers = [at - spreadBy, at + spreadBy];
    }
    // beside a crown at 3, 4 or 9 the pushers stand where they always have; anywhere else one of them may meet a lug
    if (at !== 0 && round && ![90, 120, 270].includes(at)) pushersFit = pushers.every((p) => Math.min(p % 180, 180 - (p % 180)) - deg(Math.asin(2.2 / A)) >= lugAngle);
    else if (at !== 0 && !round && ![90, 270].includes(at)) pushersFit = false; // on a straight flank the upper pusher of a crown at 4 would stand on the lug's shoulder
  }

  // a crown at 12: the strap bar has to sit beyond it
  let topGeo = null;
  if (top && top !== 'open') {
    const bow = top === 'pocket' ? dia * 0.55 : 0;
    const out = Math.max(reach + bow, chrono ? 4.2 : 0);
    const strapStart = B + out + 1.0; // where the strap end is, clear of the crown
    const lugTip = strapStart + 2.4;
    topGeo = { style: top, bow, out, strapStart, extra: round1(Math.max(0, lugTip - lug)), room: lw - 0.9, fits: half <= lw - 0.9 };
  }
  return { A, B, at, dia, style, body, gap, sink, half, reach, guards, slide, side, offAxis, slender, lugAngle, clear, chrono, pushers, pusherAngle, pushersFit, top: topGeo };
}

/** What follows from the knock-on choices; added to derive(). */
export function deriveKnock(d, x) {
  const crown = crownGeo(d, x);
  const topExtra = crown.top?.extra ?? 0;
  return { crown, topExtra, overallLength: round1(x.lugToLug + topExtra) };
}

/** Where the small dials and the date go when the movement is turned, in plain words; '' when nothing moves. */
export function turnNote(d, c) {
  const quarter = stemAtTwelve(d), halfTurn = d.crownPosition === '9' || d.crownPosition === '10' || d.crownPosition === '10.5';
  if (!quarter && !halfTurn) return '';
  if (d.dialTurn === 'sideways') return 'The whole dial and movement turn a quarter together, so nothing moves on the dial itself: the 12 simply sits under the crown.';
  const to = (pos) => (quarter ? ((pos + 8) % 12) + 1 : ((pos + 5) % 12) + 1);
  // small dials: the movement's own turn with it; ones the client placed stay where the client put them, and that is said
  const SAYS = { seconds: 'running seconds', minutes30: 'stopwatch minutes', minutes60: 'stopwatch minutes', hours12: 'stopwatch hours', hours24: '24-hour', gmt: 'second time zone', day: 'day', date: 'date', month: 'month', reserve: 'power reserve', moon: 'moon phase' };
  let own = null;
  if (d.subdials === 'none') own = []; else if (d.subdials) { try { const l = JSON.parse(d.subdials); if (Array.isArray(l)) own = l; } catch { own = null; } }
  const moved = own ? (own.length ? [`your ${own.length === 1 ? 'small dial stays' : `${own.length} small dials stay`} where you placed ${own.length === 1 ? 'it' : 'them'} (${own.map((p) => (p.at ? `${SAYS[p.shows] ?? 'small dial'} at ${p.at}` : SAYS[p.shows] ?? 'small dial')).join(', ')})`] : [])
    : c.subdials.map((pos) => `the ${SAYS[c.dials?.[pos]] ? `${SAYS[c.dials[pos]]} dial` : 'small dial'} at ${pos} moves to ${to(pos)}`);
  if (c.complications.includes('openheart')) moved.push(`the open heart moves from 9 to ${to(9)}`);
  const date = c.datePos && d.dateWindow ? 'the date keeps its place, on a disc printed for it' : '';
  const all = [...moved, date].filter(Boolean);
  return `The movement is turned ${quarter ? 'a quarter' : 'half a circle'} in the case${all.length ? `: ${all.join(', ')}` : ', and nothing on this dial has to move'}.`;
}

// ---------- the ways a crown at 12 can live with the strap ----------
const TOP_WAYS = {
  bullhead: {
    name: 'Bullhead', why: 'The crown stands between longer upper lugs, and the strap bar sits beyond it.',
    also: 'The upper lugs grow, so the watch wears a little longer; crown guards go.',
    patch: (d) => ({ crownPosition: '12', crownTop: 'bullhead', crownGuards: 'none', dialTurn: 'upright', ...(d.lugStyle !== 'classic' && d.lugStyle !== 'teardrop' && { lugStyle: 'classic' }) }),
  },
  pocket: {
    name: 'Pocket-watch style', why: 'An onion crown with a bow at 12, inside a long wire loop that carries the strap beyond it.',
    also: 'The lugs become soldered wire loops, longer at the top; the crown becomes an onion with a bow.',
    patch: () => ({ crownPosition: '12', crownTop: 'pocket', lugStyle: 'wire', crownStyle: 'onion', crownGuards: 'none', strapBars: 'standard', dialTurn: 'upright' }),
  },
  hooded: {
    name: 'Hooded lugs', why: 'Broad shoulders run past the crown and a bridge joins them: the crown sits protected in the window, the strap fixed beyond.',
    also: 'The lugs become broad shoulders with a fixed bar, and the strap is cut to them.',
    patch: () => ({ crownPosition: '12', crownTop: 'hooded', lugStyle: 'integrated', crownGuards: 'none', strapBars: 'standard', dialTurn: 'upright' }),
  },
  recessed: {
    name: 'Recessed crown', why: 'A small crown let into the top of the case, almost flush, with the strap end set just clear of it.',
    also: 'The crown becomes small and plain, harder to grip; the upper lugs grow slightly.',
    patch: (d) => ({ crownPosition: '12', crownTop: 'recessed', crownStyle: 'knurled', crownGuards: 'none', dialTurn: 'upright', ...(d.lugLength === 'short' && { lugLength: 'regular' }), ...(d.crown === 'screw-down' && d.waterResistance < 200 && { crown: 'push-pull' }) }),
  },
};
/** The patch that gives a watch this crown-at-12 arrangement. */
export const topPatch = (id, d) => TOP_WAYS[id].patch(d);
const topWay = (id, d) => ({ id, name: TOP_WAYS[id].name, why: TOP_WAYS[id].why, also: TOP_WAYS[id].also, patch: TOP_WAYS[id].patch(d) });

/** The first place above the middle of the flank where the crown clears the lug, or null. */
function clearOffset(d, x, places = ['1.5', '2']) {
  for (const p of places) {
    const wish = normalizeKnock({ ...d, crownPosition: p, crownTop: 'open', dialTurn: 'upright' });
    const g = crownGeo(wish, x);
    if (g.clear && g.pushersFit) return wish.crownPosition;
  }
  return null;
}
const placeName = (p) => OPTIONS.crownPosition[p].replace(/^Crown at /, '').replace(/ \(.*/, '');

function crownTopWays(d, x) {
  const c = x.caliber, chrono = c.complications.includes('chrono');
  const ways = [];
  const offset = clearOffset(d, x);
  const sideways = SHAPES[d.caseShape].ratio === 1 && {
    id: 'sideways', name: 'Sideways dial', why: 'The dial and movement turn a quarter, so the crown at the side sits above the 12: on top when your hand is on the wheel.',
    also: 'The crown stays on the side of the case; the dial is read a quarter turn round.',
    patch: { crownPosition: '3', crownTop: 'open', dialTurn: 'sideways' },
  };
  const off = offset && { id: 'offset', name: `Crown at ${placeName(offset)}`, why: `As near the top as the lug allows: at ${placeName(offset)}, just clear of it, with nothing else changed.`, also: 'Nothing else changes.', patch: { crownPosition: offset, crownTop: 'open', dialTurn: 'upright' } };
  // the order a watchmaker would suggest them in: what suits this watch first
  const order = chrono ? ['bullhead', 'sideways', 'hooded', 'offset', 'pocket', 'recessed']
    : c.type === 'manual' || d.dialFinish === 'skeleton' || d.crownStyle === 'onion' || d.lugStyle === 'wire' ? ['pocket', 'bullhead', 'sideways', 'offset', 'hooded', 'recessed']
      : ['bullhead', 'sideways', 'offset', 'pocket', 'hooded', 'recessed'];
  for (const id of order) {
    if (id === 'sideways') { if (sideways) ways.push(sideways); } else if (id === 'offset') { if (off) ways.push(off); } else if (!(id === 'recessed' && (d.waterResistance >= 200 || chrono))) ways.push(topWay(id, d));
  }
  return ways;
}

const sizesBelow = (size) => Object.keys(CROWN_SCALE).slice(0, Object.keys(CROWN_SCALE).indexOf(size)).reverse();
const widthsNear = (d, wider) => LUG_WIDTHS.filter((w) => (wider ? w > d.lugWidth : w < d.lugWidth) && w / d.caseDiameter <= 0.62 && w / d.caseDiameter >= 0.43).sort((a, b) => (wider ? a - b : b - a));
const even = (d) => LUG_WIDTHS.filter((w) => w % 2 === 0 && Math.abs(w - d.lugWidth) === 1 && w / d.caseDiameter <= 0.62 && w / d.caseDiameter >= 0.43);

/**
 * The table. Each rule:
 *   id      a stable name
 *   level   'error' (two parts want the same space: never buildable as it stands), 'warn' (it works against itself) or 'info'
 *   when    (d, x, g) => true when the interaction is present; x is derive(d), g is crownGeo
 *   what    (d, x, g) => one plain sentence: what collides and why
 *   ask     the short question put to the client when there is more than one way out
 *   undo    the fields that go back to their last valid value while the question is open
 *   ways    (d, x, g, tools) => [{ id, name, why, also, patch }] in the order a watchmaker would recommend them
 *   chip    (way) => the suggestion offered after a warning, at most one a turn
 */
export const RULES = [
  {
    id: 'crown-top', level: 'error', undo: ['crownPosition', 'crownTop'], ask: 'Which way do you want it?',
    when: (d) => d.crownPosition === '12' && d.crownTop === 'open',
    what: () => 'A crown at 12 sits exactly where the strap joins the case.',
    ways: (d, x) => crownTopWays(d, x),
    fallback: { crownPosition: '3', crownTop: 'open' },
  },
  {
    id: 'crown-top-lugs', level: 'error', undo: ['lugStyle', 'lugLength'],
    when: (d) => (d.crownTop === 'pocket' && d.lugStyle !== 'wire') || (d.crownTop === 'hooded' && d.lugStyle !== 'integrated') || (d.crownTop === 'bullhead' && ['wire', 'integrated'].includes(d.lugStyle)) || (d.crownTop === 'recessed' && (d.lugLength === 'short' || d.lugStyle === 'integrated')),
    what: (d) => ({ pocket: 'A pocket-watch crown and bow sit inside a wire loop: other lugs would close the space the bow needs.', hooded: 'A hooded crown at 12 needs the broad shoulders that form its window.', bullhead: 'A bullhead carries its strap on solid horn lugs that reach past the crown.', recessed: d.lugStyle === 'integrated' ? 'Integrated shoulders run across the top of the case, over the place where the crown is let in.' : 'With short lugs the strap end would press on the crown let into the case top.' })[d.crownTop],
    ways: (d) => [{ pocket: { id: 'wire', name: 'Wire lugs', why: 'The loop the bow sits in.', also: '', patch: { lugStyle: 'wire', strapBars: 'standard' } }, hooded: { id: 'hood', name: 'Hooded lugs', why: 'The shoulders that frame the crown.', also: '', patch: { lugStyle: 'integrated', strapBars: 'standard' } }, bullhead: { id: 'horns', name: 'Classic lugs', why: 'Solid horns reach past the crown.', also: '', patch: { lugStyle: 'classic' } }, recessed: { id: 'regular', name: d.lugStyle === 'integrated' ? 'Classic lugs' : 'Regular lugs', why: 'Room for the strap end beyond the crown.', also: '', patch: { ...(d.lugLength === 'short' && { lugLength: 'regular' }), ...(d.lugStyle === 'integrated' && { lugStyle: 'classic' }) } } }[d.crownTop]],
  },
  {
    id: 'crown-top-room', level: 'error', undo: ['crownSize', 'crownStyle', 'lugWidth'], ask: 'Which would you rather change?',
    when: (d, x, g) => Boolean(g.top) && (!g.top.fits || !g.pushersFit),
    what: (d, x, g) => (!g.top.fits ? `The crown is ${round1(g.half * 2)} mm across and has to turn between upper lugs ${d.lugWidth} mm apart: there is no room for fingers either side of it.` : `The crown and both pushers have to stand side by side between upper lugs ${d.lugWidth} mm apart, and they do not fit.`),
    ways: (d, x, g) => {
      const tryOut = (patch) => { const w = { ...d, ...patch }, q = crownGeo(w, x); return q.top?.fits && q.pushersFit; };
      const ways = [];
      const size = sizesBelow(d.crownSize).find((s) => tryOut({ crownSize: s }));
      if (size) ways.push({ id: 'smaller', name: OPTIONS.crownSize[size], why: 'A smaller crown leaves room to grip it between the lugs.', also: 'Only the crown changes.', patch: { crownSize: size } });
      if (d.crownStyle !== 'knurled' && tryOut({ crownStyle: 'knurled' })) ways.push({ id: 'knurled', name: 'Knurled crown', why: 'A straight knurled crown is narrower than a bulb or a cone.', also: 'The crown shape changes.', patch: { crownStyle: 'knurled' } });
      const wider = widthsNear(d, true).find((w) => tryOut({ lugWidth: w }));
      if (wider) ways.push({ id: 'wider', name: `${wider} mm strap`, why: 'A wider strap moves the upper lugs apart.', also: 'The strap and both pairs of lugs get wider.', patch: { lugWidth: wider } });
      // a hood has a window for the crown and none for pushers: a chronograph on top is a bullhead
      if (g.chrono && g.top.style !== 'bullhead' && tryOut(topPatch('bullhead', d))) ways.unshift({ ...topWay('bullhead', d), why: 'Crown and both pushers stand free between longer upper lugs.' });
      if (!ways.length) ways.push({ id: 'side', name: 'Crown at 3', why: 'On the flank there is room for the crown and what stands beside it.', also: 'The crown leaves the top.', patch: { crownPosition: '3', crownTop: 'open' } });
      return ways;
    },
    fallback: { crownSize: 'small', crownStyle: 'knurled' },
  },
  {
    id: 'crown-lug', level: 'error', undo: ['crownPosition', 'crownSize', 'crownStyle', 'crownGuards', 'lugStyle', 'lugWidth', 'caseDiameter'], ask: 'Which way do you want it?',
    when: (d, x, g) => g.at !== 0 && !g.clear,
    what: (d, x, g) => `A crown at ${placeName(d.crownPosition)}${g.guards ? ' with its guards' : ''} runs into the ${g.at < 90 || g.at > 270 ? 'upper' : 'lower'} lug: on this ${d.caseDiameter} mm case with a ${d.lugWidth} mm strap the lug leaves the case right there.`,
    ways: (d, x, g) => {
      const fits = (patch) => { const w = normalizeKnock({ ...d, ...patch }), q = crownGeo(w, x); return q.at !== 0 && q.clear; };
      const ways = [];
      const upper = g.at < 90 || g.at > 270, left = g.at > 180;
      const next = (upper ? (left ? ['10', '9'] : ['2', '3']) : (left ? ['9'] : ['3'])).find((p) => p !== d.crownPosition && fits({ crownPosition: p }));
      if (next) ways.push({ id: 'move', name: `Crown at ${placeName(next)}`, why: 'The nearest place where the crown clears the lug.', also: 'Only the crown moves.', patch: { crownPosition: next } });
      if (g.guards && fits({ crownGuards: 'none' })) ways.push({ id: 'no-guards', name: 'No crown guards', why: 'Without its guards the crown clears the lug.', also: 'The crown is less protected from knocks.', patch: { crownGuards: 'none' } });
      const size = sizesBelow(d.crownSize).find((s) => fits({ crownSize: s }));
      if (size) ways.push({ id: 'smaller', name: OPTIONS.crownSize[size], why: 'A smaller crown clears the lug where it is.', also: 'Only the crown changes.', patch: { crownSize: size } });
      const narrow = widthsNear(d, false).find((w) => fits({ lugWidth: w }));
      if (narrow) ways.push({ id: 'narrower', name: `${narrow} mm strap`, why: 'A narrower strap pulls the lugs in, away from the crown.', also: 'The strap and lugs get narrower.', patch: { lugWidth: narrow } });
      return ways;
    },
    fallback: { crownPosition: '3', crownGuards: 'none', crownSize: 'regular' },
  },
  {
    id: 'pusher-lug', level: 'error', undo: ['crownPosition', 'caliber'], ask: 'Which way do you want it?',
    when: (d, x, g) => g.chrono && g.at !== 0 && g.clear && !g.pushersFit,
    what: (d) => `A chronograph has a pusher either side of its crown, and with the crown at ${placeName(d.crownPosition)} one of them lands on a lug.`,
    ways: (d) => {
      const left = CROWN_DEG[d.crownPosition] > 180;
      return [
        { id: 'side', name: left ? 'Crown at 9' : 'Crown at 3', why: 'On the middle of the flank the crown and both pushers clear the lugs.', also: 'Only the crown and pushers move.', patch: { crownPosition: left ? '9' : '3' } },
        { ...topWay('bullhead', d), why: 'Crown and both pushers on top, between longer upper lugs: the classic racing layout.' },
      ];
    },
    fallback: { crownPosition: '3' },
  },
  {
    id: 'screw-small', level: 'error', undo: ['crownSize', 'crown', 'crownTop'], ask: 'Which would you rather have?',
    when: (d, x, g) => d.crown === 'screw-down' && (g.dia < 4.6 || g.top?.style === 'recessed'),
    what: (d, x, g) => (g.top?.style === 'recessed' ? 'A screw-down crown has to be gripped and unscrewed, and a crown let into the case cannot be gripped that way.' : `A screw-down crown needs a threaded tube and a seal inside it, and enough grip to unscrew it: at ${round1(g.dia)} mm across this one is too small for both.`),
    ways: (d, x, g) => {
      const ways = [];
      if (g.top?.style !== 'recessed') { const s = ['regular', 'large'].find((k) => crownGeo({ ...d, crownSize: k }, x).dia >= 4.6); if (s && s !== d.crownSize) ways.push({ id: 'bigger', name: OPTIONS.crownSize[s], why: 'Room for the thread, the seal and your fingers.', also: 'Only the crown grows.', patch: { crownSize: s } }); }
      if (d.waterResistance < 200) ways.push({ id: 'push-pull', name: 'Push-pull crown', why: `A plain crown sealed by gaskets can be this small${d.waterResistance >= 100 ? '; at 100 m it forgives mistakes less' : ''}.`, also: 'The crown no longer screws down.', patch: { crown: 'push-pull' } });
      if (g.top?.style === 'recessed') ways.push({ ...topWay('bullhead', d), why: 'A full crown between longer upper lugs can screw down.' });
      return ways;
    },
    fallback: { crownSize: 'regular', crownTop: 'bullhead' },
  },
  {
    // the engine itself turns a bezel carrying stones into a fixed gem-set ring; on a watch made to time something, that is worth one line
    id: 'bezel-stones', level: 'warn',
    when: (d) => d.gem !== 'none' && ['bezel', 'baguette'].includes(d.gemSetting) && d.bezel === 'gemset' && ['dive', 'travel'].includes(d.purpose),
    what: (d) => `Stones on the bezel and a turning bezel want the same ring, so the bezel is a fixed ring of stones and cannot ${d.purpose === 'dive' ? 'time a dive' : 'show a second time zone'}.`,
    ways: (d) => [{ id: 'hours', name: 'Stones at the hours', why: 'The bezel turns again and carries its scale; the stones mark the hours on the dial.', also: 'The stones move from the bezel to the dial.', patch: { gemSetting: 'indices', bezel: d.purpose === 'dive' ? 'dive' : 'gmt' } }],
    chip: () => 'Stones at the hours instead',
    hint: (d) => `With stones on it the bezel no longer turns, so it cannot ${d.purpose === 'dive' ? 'time a dive' : 'show a second time zone'}: stones at the hours instead?`,
  },
  {
    id: 'integrated-nato', level: 'error', undo: ['strap', 'lugStyle'], ask: 'Which would you rather keep?',
    when: (d) => d.lugStyle === 'integrated' && d.strap === 'nato' && d.crownTop !== 'hooded',
    what: () => 'A pull-through fabric strap threads under two open bars, and an integrated case has none: its strap is cut to the case and fixed.',
    ways: () => [
      { id: 'lugs', name: 'Classic lugs', why: 'Ordinary lugs and bars, so the fabric strap threads through.', also: 'The case loses its integrated shoulders.', patch: { lugStyle: 'classic' } },
      { id: 'rubber', name: 'Fitted rubber strap', why: 'A strap moulded to the integrated case.', also: 'The fabric strap goes.', patch: { strap: 'rubber', clasp: 'auto' } },
      { id: 'bracelet', name: 'Integrated bracelet', why: 'The bracelet the case shape was drawn for.', also: 'The fabric strap goes.', patch: { strap: 'bracelet', clasp: 'auto' } },
    ],
    fallback: { lugStyle: 'classic' },
  },
  // ----- it works, but against itself: warnings, each with a way out -----
  {
    id: 'crown-wrist', level: 'warn',
    when: (d, x, g) => g.at === 90 && !g.top && d.dialTurn !== 'sideways' && (d.crownSize === 'oversize' || (d.crownSize === 'large' && ['onion', 'cabochon', 'conical'].includes(d.crownStyle))),
    what: (d, x, g) => `A ${OPTIONS.crownSize[d.crownSize].toLowerCase().replace(' crown', '')} ${OPTIONS.crownStyle[d.crownStyle].toLowerCase()} at 3 stands ${round1(g.reach)} mm out of the case, where the back of the hand bends: it may dig into the wrist.`,
    ways: (d, x) => {
      const ways = [];
      if (crownGeo({ ...d, crownPosition: '4' }, x).clear && !x.caliber.complications.includes('chrono')) ways.push({ id: 'at-4', name: 'Crown at 4', why: 'Lower on the flank it clears the back of the hand.', also: 'Only the crown moves.', patch: { crownPosition: '4' } });
      ways.push({ id: 'smaller', name: OPTIONS.crownSize[sizesBelow(d.crownSize)[0]], why: 'One size down sits clear of the hand.', also: 'Only the crown changes.', patch: { crownSize: sizesBelow(d.crownSize)[0] } });
      return ways;
    },
    chip: (way) => (way.id === 'at-4' ? 'Move the crown to 4' : 'Make the crown smaller'),
    hint: (d, x) => `The big ${d.crownStyle === 'knurled' ? '' : `${d.crownStyle} `}crown at 3 may dig into the wrist: ${crownGeo({ ...d, crownPosition: '4' }, x).clear && !x.caliber.complications.includes('chrono') ? 'try it at 4' : 'one size smaller'}?`,
  },
  {
    id: 'bezel-crystal', level: 'warn',
    when: (d) => Boolean(BEZELS[d.bezel].rotating) && d.crystalShape === 'box',
    what: () => 'A tall box crystal stands above the turning bezel: fingers catch the glass before the bezel edge, and the glass takes the knocks the bezel should.',
    ways: () => [{ id: 'domed', name: 'Domed crystal', why: 'A low dome keeps the vintage look and leaves the bezel edge free to grip.', also: 'The watch gets 0.6 mm thinner.', patch: { crystalShape: 'domed' } }, { id: 'flat', name: 'Flat crystal', why: 'Level with the bezel, the tool-watch answer.', also: 'The watch gets 1.2 mm thinner.', patch: { crystalShape: 'flat' } }],
    chip: () => 'Use a domed crystal',
    hint: () => 'The tall box crystal gets in the way of the turning bezel: a low dome instead?',
  },
  {
    id: 'recessed-wind', level: 'warn',
    when: (d, x, g) => g.top?.style === 'recessed' && x.caliber.type === 'manual',
    what: () => 'A hand-wound watch is wound at the crown every day, and a crown let into the case is hard to grip.',
    ways: (d) => [{ ...topWay('pocket', d), why: 'An onion crown made for daily winding, inside a wire loop.' }, { ...topWay('bullhead', d), why: 'A full crown between longer upper lugs.' }],
    chip: () => 'Pocket-watch style crown',
    hint: () => 'A flush crown is a chore to wind every day: an onion crown with a bow instead?',
  },
  {
    id: 'thick-dress', level: 'warn',
    when: (d, x) => d.purpose === 'dress' && !d.thicknessTarget && x.thickness > 12 && x.caliber.height < 7.5, // a stopwatch movement of 7.9 mm cannot be slimmed under a cuff: nothing to suggest there
    what: (d, x) => `A dress watch is meant to slip under a shirt cuff, and at ${x.thickness} mm this one will catch on it: the ${x.caliber.name} alone is ${x.caliber.height} mm tall.`,
    ways: (d, x, g, tools) => {
      const ways = [], s = tools?.slimmest?.(d, 11);
      if (s && Object.keys(s.patch).length && s.thickness < x.thickness) ways.push({ id: 'slim', name: `Slim it to ${s.thickness} mm`, why: 'The least change that gets it under a cuff.', also: 'A slimmer movement, crystal or back, whichever is needed.', patch: s.patch });
      if (d.crystalShape !== 'flat') ways.push({ id: 'flat', name: 'Flat crystal', why: 'The quickest millimetre to save.', also: 'The crystal loses its dome.', patch: { crystalShape: 'flat' } });
      return ways;
    },
    chip: (way) => (way.id === 'slim' ? 'Make it slimmer' : 'Use a flat crystal'),
    hint: (d, x) => `At ${x.thickness} mm it will catch on a shirt cuff: shall I slim it?`,
  },
  {
    id: 'dial-crowd', level: 'info', // a date in place of one numeral is everyday watchmaking: said, with the ways round it, never a warning
    when: (d, x) => d.dialFinish !== 'skeleton' && NUMERALS.includes(d.markers) && Number.isInteger(dateHour(d)) && d.datePosition !== 'at-430',
    what: (d) => `The date window sits where the numeral at ${dateHour(d)} would be, so that numeral is left out.`,
    ways: (d, x) => [
      ...(!x.caliber.subdials.length ? [{ id: 'date-430', name: 'Date between 4 and 5', why: 'Tucked between two numerals, so all twelve stay.', also: 'The date disc is printed for the new place.', patch: { datePosition: 'at-430' } }] : []),
      { id: 'no-date', name: 'No date window', why: 'All twelve numerals, and a calmer dial.', also: 'The date is no longer shown.', patch: { dateWindow: false } },
      { id: 'batons', name: 'Bar markers', why: 'Bars lose nothing when one gives way to the date.', also: 'The numerals go.', patch: { markers: 'batons' } },
    ],
    chip: (way) => (way.id === 'date-430' ? 'Move the date between 4 and 5' : 'Remove the date window'),
    hint: (d) => `The date takes the place of the numeral at ${dateHour(d)}: move the date between 4 and 5?`,
  },
  {
    id: 'hand-clearance', level: 'warn',
    when: (d, x) => d.crystalShape === 'flat' && x.caliber.handStack < 1.8 && (d.markers === 'arabic-raised' || (d.gemSetting === 'indices' && d.gem !== 'none')) && d.markerMake !== 'printed' && d.dialLayout !== 'sandwich',
    what: (d, x) => `The minute hand sweeps over the ${d.markers === 'arabic-raised' ? 'raised numerals' : 'stones at the hours'}, and under a flat crystal the ${x.caliber.name} leaves only ${round1(x.caliber.handStack + 0.2)} mm for the hands to share with them: the tips must be kept short or set high.`,
    ways: (d) => [
      { id: 'domed', name: 'Domed crystal', why: 'The dome gives the hands 0.6 mm more to pass over the markers.', also: 'The watch gets 0.6 mm thicker.', patch: { crystalShape: 'domed' } },
      ...(d.markers === 'arabic-raised' ? [{ id: 'flat-markers', name: 'Printed numerals', why: 'Flat numerals leave the hands their full height.', also: 'The numerals are no longer raised.', patch: { markerMake: 'printed' } }] : []),
    ],
    chip: () => 'Use a domed crystal',
    hint: () => 'The hands have little room over the raised markers under a flat crystal: a low dome?',
  },
  {
    id: 'strap-odd', level: 'info', // 19 and 21 mm are common on fine watches: worth knowing, not worth a warning
    when: (d) => d.lugWidth % 2 === 1 && even(d).length > 0,
    what: (d) => `Straps and buckles are stocked in even widths. At ${d.lugWidth} mm every strap, and the buckle with it, is cut to order for this watch.`,
    ways: (d) => even(d).map((w) => ({ id: `w${w}`, name: `${w} mm strap`, why: 'A stock width: any strap maker has it, and so will the next one.', also: 'The lugs move with the strap.', patch: { lugWidth: w } })),
    chip: (way) => `Use a ${way.patch.lugWidth} mm strap`,
    hint: (d) => `A ${d.lugWidth} mm strap is always cut to order: ${even(d)[0]} mm is a stock width.`,
  },
  {
    id: 'left-chrono', level: 'warn',
    when: (d, x, g) => g.chrono && g.at === 270,
    what: () => 'With the crown on the left, both chronograph pushers sit on the left too: worked by the fingers of the other hand, not by the thumb.',
    ways: (d) => [{ id: 'right', name: 'Crown at 3', why: 'Crown and pushers under the thumb of the right hand.', also: 'Crown and pushers change side.', patch: { crownPosition: '3' } }, { ...topWay('bullhead', d), why: 'Crown and pushers on top: the same for either hand.' }],
    chip: () => 'Crown and pushers on top',
    hint: () => 'The pushers moved to the left with the crown: put them on top instead, the same for either hand?',
  },
  {
    id: 'water-weak', level: 'warn',
    when: (d) => d.waterResistance === 100 && d.crown !== 'screw-down' && LEATHERS.includes(d.strap),
    what: () => 'Rated to swim, but with two weak points for water: a crown that does not screw down, and a leather strap.',
    ways: (d) => [{ id: 'swim', name: 'Make it swim-proof', why: 'A screw-down crown and a rubber strap.', also: 'The leather strap goes.', patch: { crown: 'screw-down', strap: 'rubber', clasp: 'auto' } }, { id: 'splash', name: 'Rate it 50 m', why: 'An honest rating for a leather-strap watch: washing and rain.', also: 'Not for swimming.', patch: { waterResistance: 50 } }],
    chip: (way) => (way.id === 'swim' ? 'Make it swim-proof' : 'Rate it 50 m'),
    hint: () => 'It is rated to swim, but the crown and the leather strap are not: make it swim-proof?',
  },
  {
    id: 'top-length', level: 'warn',
    when: (d, x, g) => Boolean(g.top) && d.lugLength !== 'short' && x.lugToLug + g.top.extra > x.wristWidth && x.lugToLug <= x.wristWidth,
    what: (d, x, g) => `With the strap bar set beyond the crown the watch is ${round1(x.lugToLug + g.top.extra)} mm long, more than the estimated ${x.wristWidth} mm across the wrist.`,
    ways: (d, x) => { const off = clearOffset(d, x); return [...(d.lugLength !== 'short' && d.crownTop !== 'recessed' ? [{ id: 'short', name: 'Short lower lugs', why: 'Shorter lugs at 6 take back some of the length.', also: 'The lower lugs get shorter.', patch: { lugLength: 'short' } }] : []), ...(off ? [{ id: 'offset', name: `Crown at ${placeName(off)}`, why: 'Clear of the lug, with ordinary lugs.', also: 'The crown leaves the top.', patch: { crownPosition: off, crownTop: 'open' } }] : [])]; },
    chip: (way) => way.name,
    hint: () => 'With the crown on top the watch wears long for this wrist: shorter lower lugs?',
  },
  // ----- worth knowing, with another way if the client prefers it -----
  {
    id: 'back-words', level: 'info',
    when: (d) => d.caseback === 'display' && Boolean(d.engraving) && d.dialFinish !== 'skeleton',
    what: () => 'A glass back leaves only its metal ring for your words; a solid back gives them the whole back, deeper and larger, and hides the movement.',
    ways: () => [{ id: 'solid', name: 'Solid back', why: 'The whole back for the engraving.', also: 'The movement is no longer seen.', patch: { caseback: 'solid' } }],
  },
];

/** Every interaction present in this design, as engine issues. `tools` carries engine helpers a rule may need. */
export function knockIssues(d, x, tools = {}) {
  const g = x.crown ?? crownGeo(d, x);
  const issues = [];
  for (const rule of RULES) {
    if (!rule.when(d, x, g)) continue;
    const ways = rule.ways(d, x, g, tools).filter((w) => w && Object.keys(w.patch).some((k) => String(w.patch[k]) !== String(d[k])));
    const message = rule.what(d, x, g);
    const issue = { level: rule.level, id: rule.id, message, rule: rule.id };
    if (rule.level === 'error') {
      if (ways.length === 1) Object.assign(issue, { fix: ways[0].patch, fixLabel: ways[0].name });
      else if (!ways.length) Object.assign(issue, { fix: rule.fallback, fixLabel: 'The nearest that works' });
      else Object.assign(issue, { ways, ask: rule.ask ?? 'Which way do you want it?', undo: rule.undo ?? [], fallback: rule.fallback });
    } else if (ways.length) {
      Object.assign(issue, { ways, ...(rule.level === 'warn' && { fix: ways[0].patch, fixLabel: ways[0].name, chip: rule.chip?.(ways[0]) ?? ways[0].name, hint: rule.hint?.(d, x, g) ?? message }) });
    }
    issues.push(issue);
  }
  return issues;
}

/** Rough cost lines for the knock-on choices: [part, [low, high], note], in US dollars. */
export function knockCosts(d) {
  const lines = [];
  const top = d.crownPosition === '12' ? d.crownTop : 'open';
  const TOP_COST = { bullhead: [[150, 600], 'longer upper lugs and a crown tube at 12'], pocket: [[200, 800], 'soldered wire loops, an onion crown and its bow'], hooded: [[250, 900], 'hooded shoulders with a window for the crown'], recessed: [[120, 450], 'a crown let into the case top'] };
  if (TOP_COST[top]) lines.push(['Crown at 12', ...TOP_COST[top]]);
  if (d.dialTurn === 'sideways') lines.push(['Sideways dial', [40, 200], 'dial printed a quarter turn round, movement cased to match']);
  if (d.crownSize === 'large' || d.crownSize === 'oversize') lines.push(['Crown size', d.crownSize === 'oversize' ? [40, 160] : [20, 90], `${OPTIONS.crownSize[d.crownSize].toLowerCase()}, turned to order`]);
  return lines;
}

