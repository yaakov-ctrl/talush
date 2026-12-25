// The strap and its buckle, laid flat: a small flat drawing, so the buckle, the holes, the loops and the tip of the strap
// are seen without turning the watch in 3D. It reads the same fields as the 3D model (catalog.js) and nothing else.
//   renderStrapFlat(design)                    both strap pieces (or the bracelet) with the buckle or clasp
//   renderStrapFlat(design, { only: 'buckle' }) the buckle or clasp alone, for the picture on a button
import { CASE_MATERIALS, LEATHERS, buckleOf, buckleWidthOf, strapHolesOf, strapTailOf } from './catalog.js';
import { normalize } from './engine.js';

const f = (n) => +Number(n).toFixed(2);
const HEX = /^#[0-9a-f]{6}$/i;
const mix = (a, b, t) => {
  const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [x, y] = [p(HEX.test(a) ? a : '#888888'), p(b)];
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
};
let serial = 0;

/** Where things sit, in millimetres, so the drawing and its tests agree. */
export function strapFlatPlan(design) {
  const d = normalize(design), band = d.strap === 'bracelet' || d.strap === 'milanese';
  const b = buckleOf(d), w0 = d.lugWidth, w1 = buckleWidthOf(d);
  const [count, gap] = band ? [0, 0] : strapHolesOf(d);
  const longLen = 112 + strapTailOf(d), tip = d.strapTip ?? 'pointed';
  const tipLen = tip === 'pointed' ? w1 * 0.7 : tip === 'round' ? w1 / 2 : 0;
  const end = 4 + longLen, lastHole = end - tipLen - 16;
  const holes = Array.from({ length: count }, (_, i) => f(lastHole - i * gap));
  const shift = b.type === 'pin' ? 0 : 12; // a clasp's cover takes the first centimetre of the strap
  const keepers = band ? [] : ({ fixed: [['fixed', 3]], sliding: [['sliding', 12]], two: [['sliding', 11], ['sliding', 19]] }[d.strapKeepers] ?? [['fixed', 3], ['sliding', 12]]).map(([kind, at]) => ({ kind, at: 44 + shift + at }));
  return { d, band, type: b.type, buckle: b, w0, w1, holes, gap, tip, tipLen, end, keepers, shape: d.buckleShape ?? 'rounded' };
}

export function renderStrapFlat(design, { only = null } = {}) {
  const P = strapFlatPlan(design), { d, band, type, w0, w1 } = P, u = `sf${++serial}`;
  const metal = P.buckle.color, edge = mix(metal, '#000000', 0.55), shine = mix(metal, '#ffffff', 0.45), shade = mix(metal, '#000000', 0.22);
  const leather = LEATHERS.includes(d.strap), strapCol = HEX.test(d.strapColor ?? '') ? d.strapColor : '#5a4632';
  const caseTone = { 'dlc-black': '#1b1c1f', 'pvd-gold': '#d9b45b', 'pvd-rose': '#d39c82' }[d.coating] ?? CASE_MATERIALS[d.caseMaterial]?.color ?? '#c9ccd0';
  const body = band ? caseTone : strapCol, bodyEdge = mix(body, '#000000', 0.5), bodyLight = mix(body, '#ffffff', 0.16);
  const M = `fill="url(#${u}m)" stroke="${edge}" stroke-width=".28" stroke-linejoin="round"`;
  const rect = (x, y, w, h, r, extra = M) => `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" rx="${f(r)}" ${extra}/>`;
  const plan = P.shape === 'square' ? 0.5 : P.shape === 'tapered' ? 1.2 : 2.4;
  let s = '';

  // one blade of a folding clasp, lying open: a slim curved plate with a long window and a knuckle at each end
  const blade = (x0, x1, y) => {
    const a = Math.min(x0, x1), len = Math.abs(x1 - x0), h = w1 * 0.6;
    return rect(a, y - h / 2, len, h, 1.1) + rect(a + 3, y - h / 2 + 1.6, len - 6, h - 3.2, 0.8, `fill="${shade}" stroke="${edge}" stroke-width=".2"`)
      + rect(x0 - 0.8, y - h / 2 - 0.5, 1.6, h + 1, 0.6) + rect(x1 - 0.8, y - h / 2 - 0.5, 1.6, h + 1, 0.6);
  };
  const buttons = (x, y, h) => rect(x - 1.6, y - h / 2 - 1, 3.2, 1.4, 0.5) + rect(x - 1.6, y + h / 2 - 0.4, 3.2, 1.4, 0.5);
  const ribs = (x, y, n = 4) => Array.from({ length: n }, (_, i) => `<path d="M ${f(x + i * 1.5)} ${f(y - 2.6)} V ${f(y + 2.6)}" stroke="${edge}" stroke-width=".35" stroke-linecap="round"/>`).join('');
  const dots = (x, y, n) => Array.from({ length: n }, (_, i) => `<circle cx="${f(x + i * 1.9)}" cy="${f(y)}" r=".5" fill="#111"/>`).join('');
  /** The closing part alone, from x (where the strap ends) towards the left, centred on y. Returns the svg. */
  const cover = (x, y, len, h) => {
    let c = rect(x, y - h / 2, len, h, plan) + `<path d="M ${f(x + 1.2)} ${f(y - h / 2 + 1.1)} H ${f(x + len - 1.2)}" stroke="${shine}" stroke-width=".5" stroke-linecap="round" opacity=".8"/>`;
    c += buttons(x + len * 0.5, y, h);
    if (type === 'micro') c += ribs(x + len * 0.5 - 2.2, y) + dots(x + 2.4, y + h / 2 - 1.5, 5); // the slide you press, and the steps it clicks through
    if (type === 'dive') c += rect(x + len - 9, y - h / 2 + 1.4, 7.6, h - 2.8, 0.7, `fill="${shine}" stroke="${edge}" stroke-width=".25"`) + `<path d="M ${f(x + len - 9)} ${f(y - h / 2 + 1.4)} V ${f(y + h / 2 - 1.4)}" stroke="${edge}" stroke-width=".5"/>` + dots(x + 2.4, y + h / 2 - 1.5, 3); // the flap that folds out over a wetsuit
    return c;
  };

  let box;
  if (band) {
    const y = 30, cx = 65, len = { folding: 22, micro: 26, dive: 30, butterfly: 7 }[type] ?? 22;
    const half = (sx) => `<path d="M ${f(cx + sx * 60)} ${f(y - w0 / 2)} L ${f(cx)} ${f(y - w1 / 2)} V ${f(y + w1 / 2)} L ${f(cx + sx * 60)} ${f(y + w0 / 2)} Z" fill="url(#${u}b)" stroke="${bodyEdge}" stroke-width=".25"/>`;
    s += half(-1) + half(1);
    if (d.strap === 'bracelet') for (let x = cx - 57.5; x < cx + 60; x += 5) s += `<path d="M ${f(x)} ${f(y - w0 / 2 + 0.3)} V ${f(y + w0 / 2 - 0.3)}" stroke="${bodyEdge}" stroke-width=".3" opacity=".7"/>`;
    else s += `<path d="M ${f(cx - 60)} ${f(y - w0 / 2)} L ${f(cx)} ${f(y - w1 / 2)} L ${f(cx + 60)} ${f(y - w0 / 2)} V ${f(y + w0 / 2)} L ${f(cx)} ${f(y + w1 / 2)} L ${f(cx - 60)} ${f(y + w0 / 2)} Z" fill="url(#${u}x)" opacity=".55"/>`;
    s += `<g data-flat="clasp" data-clasp="${type}">${cover(cx - len / 2, y, len, w1 + 1.6)}</g>`;
    box = only ? [cx - 20, y - 20, 40, 40] : [2, 12, 126, 36];
  } else {
    const yA = 16, yB = 46, x0 = 44, xA1 = 119; // the buckle piece runs from x0 (its buckle) to the case; the long piece from the case to its tip
    const stitch = leather && d.stitching !== 'none' ? (d.stitching === 'contrast' ? '#efe6d0' : mix(strapCol, '#ffffff', 0.3)) : null;
    // the buckle piece
    s += `<path data-flat="short" d="M ${x0} ${f(yA - w1 / 2)} L ${xA1} ${f(yA - w0 / 2)} V ${f(yA + w0 / 2)} L ${x0} ${f(yA + w1 / 2)} Z" fill="url(#${u}b)" stroke="${bodyEdge}" stroke-width=".25" stroke-linejoin="round"/>`;
    if (stitch) s += `<path d="M ${x0 + 1.5} ${f(yA - w1 / 2 + 1.3)} L ${xA1 - 1.5} ${f(yA - w0 / 2 + 1.3)} M ${x0 + 1.5} ${f(yA + w1 / 2 - 1.3)} L ${xA1 - 1.5} ${f(yA + w0 / 2 - 1.3)}" fill="none" stroke="${stitch}" stroke-width=".35" stroke-dasharray="1.3 .9"/>`;
    // the long piece and its tip
    const e = P.end, xt = e - P.tipLen, h = w1 / 2;
    const tipPath = P.tip === 'round' ? `A ${f(h)} ${f(h)} 0 0 1 ${f(xt)} ${f(yB + h)}`
      : P.tip === 'square' ? `H ${f(e - 1.2)} Q ${f(e)} ${f(yB - h)} ${f(e)} ${f(yB - h + 1.2)} V ${f(yB + h - 1.2)} Q ${f(e)} ${f(yB + h)} ${f(e - 1.2)} ${f(yB + h)} H ${f(xt)}`
        : `L ${f(e - 1.4)} ${f(yB - 1.3)} Q ${f(e)} ${f(yB)} ${f(e - 1.4)} ${f(yB + 1.3)} L ${f(xt)} ${f(yB + h)}`;
    s += `<path data-flat="long" data-tip="${P.tip}" d="M 4 ${f(yB - w0 / 2)} L ${f(xt)} ${f(yB - h)} ${tipPath} L 4 ${f(yB + w0 / 2)} Z" fill="url(#${u}b)" stroke="${bodyEdge}" stroke-width=".25" stroke-linejoin="round"/>`;
    if (stitch) s += `<path d="M 5.5 ${f(yB - w0 / 2 + 1.3)} L ${f(xt - 1)} ${f(yB - h + 1.3)} M 5.5 ${f(yB + w0 / 2 - 1.3)} L ${f(xt - 1)} ${f(yB + h - 1.3)}" fill="none" stroke="${stitch}" stroke-width=".35" stroke-dasharray="1.3 .9"/>`;
    for (const x of P.holes) s += `<circle data-flat="hole" cx="${x}" cy="${yB}" r="1" fill="#0d0d0d" stroke="${bodyLight}" stroke-width=".2"/>`;
    // the loops that hold the tail: the fixed one is sewn in, the sliding one moves
    for (const k of P.keepers) {
      const wk = w1 + (w0 - w1) * ((k.at - x0) / (xA1 - x0)) + 1.6;
      s += rect(k.at, yA - wk / 2, 4, wk, 0.9, `data-flat="loop" data-loop="${k.kind}" fill="${bodyLight}" stroke="${bodyEdge}" stroke-width=".3"${k.kind === 'sliding' ? ' stroke-dasharray="1 .6"' : ''}`);
    }
    // the buckle or clasp, at the end of the buckle piece
    let c = '';
    if (type === 'pin') {
      const L = w1 * 0.55 + 3.5, hw = w1 / 2 + 2.2, n = P.shape === 'tapered' ? hw - 2.2 : hw, r = P.shape === 'square' ? 0.6 : P.shape === 'tapered' ? 1.6 : Math.min(hw * 0.6, L * 0.6);
      const frame = `M ${x0} ${f(yA - hw)} L ${f(x0 - L + r)} ${f(yA - n)} Q ${f(x0 - L)} ${f(yA - n)} ${f(x0 - L)} ${f(yA - n + r)} V ${f(yA + n - r)} Q ${f(x0 - L)} ${f(yA + n)} ${f(x0 - L + r)} ${f(yA + n)} L ${x0} ${f(yA + hw)}`;
      c += `<path d="${frame}" fill="none" stroke="${edge}" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round"/><path d="${frame}" fill="none" stroke="url(#${u}m)" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>`;
      c += `<path d="M ${x0} ${f(yA - hw)} V ${f(yA + hw)}" stroke="${edge}" stroke-width="1.9" stroke-linecap="round"/><path d="M ${x0} ${f(yA - hw)} V ${f(yA + hw)}" stroke="${metal}" stroke-width="1.3" stroke-linecap="round"/>`; // the bar the strap is sewn round
      c += `<path data-flat="prong" d="M ${f(x0 + 0.6)} ${yA} H ${f(x0 - L - 0.3)}" stroke="${edge}" stroke-width="1.7" stroke-linecap="round"/><path d="M ${f(x0 + 0.6)} ${yA} H ${f(x0 - L - 0.3)}" stroke="${shine}" stroke-width="1.1" stroke-linecap="round"/>`; // one prong
      box = only ? [x0 - 26, yA - 18, 36, 36] : null;
    } else if (type === 'butterfly') {
      // lying open: a small bridge with its two buttons, and a blade folding out to each side
      const mid = 22;
      c += blade(mid - 2.5, 3, yA) + blade(mid + 2.5, x0 - 1, yA) + rect(mid - 3, yA - (w1 + 1.4) / 2, 6, w1 + 1.4, 1) + buttons(mid, yA, w1 + 1.4);
      box = only ? [0, yA - 24, 48, 48] : null;
    } else {
      // lying open: the cover over the strap end, and the blade that folds under it
      const len = { folding: 15, micro: 19, dive: 23 }[type] ?? 15;
      c += blade(x0 - 1, x0 - 32, yA) + `<circle cx="${f(x0 - 30)}" cy="${yA}" r="1.1" ${M}/>` + cover(x0 - 3, yA, len, w1 + 1.8);
      box = only ? [x0 - 36, yA - 29, 58, 58] : null;
    }
    s += `<g data-flat="${type === 'pin' ? 'buckle' : 'clasp'}" data-clasp="${type}" data-shape="${P.shape}">${c}</g>`;
    box ??= [0, 2, 124 + Math.max(0, P.end - 120), 58];
  }
  const defs = `<defs><linearGradient id="${u}m" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${shine}"/><stop offset=".45" stop-color="${metal}"/><stop offset="1" stop-color="${shade}"/></linearGradient>`
    + `<linearGradient id="${u}b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${bodyLight}"/><stop offset=".5" stop-color="${body}"/><stop offset="1" stop-color="${mix(body, '#000000', 0.22)}"/></linearGradient>`
    + `<pattern id="${u}x" width="1.2" height="1.2" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M 0 0 H 1.2 M 0 0 V 1.2" stroke="${bodyEdge}" stroke-width=".22"/></pattern></defs>`;
  const label = only ? 'The buckle' : band ? 'The bracelet and its clasp, laid flat' : 'The strap and its buckle, laid flat';
  return `<svg viewBox="${box.map(f).join(' ')}" role="img" aria-label="${label}" data-view="strap-flat" xmlns="http://www.w3.org/2000/svg">${defs}${s}</svg>`;
}
