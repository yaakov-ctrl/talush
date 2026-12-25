// How one small dial is drawn on the Front view: a recess with its own colour and finish, a ring, the scale that fits
// what it shows (60 seconds, 30 minutes, 12 hours, 24 hours, the days, the date, the months, the power reserve, the moon)
// and its own small hand. Pure text out: the same call serves the browser and the tests.
const f = (n) => String(Math.round(n * 100) / 100);
const rad = (deg) => (deg * Math.PI) / 180;
const at = (r, deg) => [f(r * Math.sin(rad(deg))), f(-r * Math.cos(rad(deg)))];
const lumaOf = (hex) => { const m = /^#?([0-9a-f]{6})$/i.exec(String(hex)); if (!m) return 0.5; const n = parseInt(m[1], 16); return (0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255; };

/** The scale of each function: how many ticks, which are long, and the figures printed with where they stand (degrees). */
export const SCALES = {
  seconds: { ticks: 60, long: 5, figures: [[60, 0], [15, 90], [30, 180], [45, 270]] },
  minutes30: { ticks: 30, long: 5, figures: [[30, 0], [10, 120], [20, 240]] },
  minutes60: { ticks: 60, long: 5, figures: [[60, 0], [20, 120], [40, 240]] },
  hours12: { ticks: 24, long: 2, figures: [[12, 0], [3, 90], [6, 180], [9, 270]] },
  hours24: { ticks: 24, long: 2, figures: [[24, 0], [6, 90], [12, 180], [18, 270]] },
  gmt: { ticks: 24, long: 2, figures: [[24, 0], [6, 90], [12, 180], [18, 270]] },
  day: { ticks: 7, long: 1, figures: ['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((t, i) => [t, (i * 360) / 7]) },
  date: { ticks: 31, long: 31, figures: [[31, 0], [8, (8 * 360) / 31], [16, (16 * 360) / 31], [24, (24 * 360) / 31]] },
  month: { ticks: 12, long: 1, figures: ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'].map((t, i) => [t, i * 30]) },
};
/** Where the small hand points, so the drawing is believable: counters rest at zero, the rest agree with the main hands (ten past ten, the 24th). */
export const handAngle = (shows, at0 = 0) => ({ seconds: 215 + at0 * 7, minutes30: 0, minutes60: 0, hours12: 0, hours24: 152.5, gmt: 242.5, day: (2 * 360) / 7, date: (24 * 360) / 31, month: 90, reserve: 34, moon: 0, decor: 0 }[shows] ?? 0);
/**
 * The outline of a small hand pointing at 12, pivot at the origin, as points in mm (y down): the drawing fills it and
 * the 3D model extrudes the very same outline, so a needle, baton, leaf or arrow hand is the same shape in both.
 */
export function handPoints(style, r) {
  const L = r * 0.82, T = r * 0.25, w = Math.max(0.2, Math.min(0.3, r * 0.055));
  if (style === 'baton') return [[-w * 0.75, T], [-w * 0.75, -L], [w * 0.75, -L], [w * 0.75, T]];
  if (style === 'arrow') return [[-w * 0.6, T], [-w * 0.6, -L * 0.62], [-w * 2.2, -L * 0.62], [0, -L], [w * 2.2, -L * 0.62], [w * 0.6, -L * 0.62], [w * 0.6, T]];
  if (style === 'leaf') {
    const side = [];
    for (let i = 0; i <= 14; i++) { const t = i / 14, y = T - (T + L) * t; side.push([w * (0.25 + 2.0 * Math.sin(Math.PI * t ** 0.8) ** 1.2), y]); }
    return [...side.map(([px, py]) => [-px, py]), ...side.reverse()];
  }
  return [[-w, T], [-w * 0.25, -L], [w * 0.25, -L], [w, T]];
}
/** The colours one small dial is drawn in, the same in the drawing and in 3D: { fill, ink, hand, light, own }. */
export function subdialColours(s, look) {
  const own = Boolean(s.colour), fill = s.colour || look.shade(look.dialBase, lumaOf(look.dialBase) < 0.45 ? 0.06 : -0.06), light = lumaOf(fill) > 0.52;
  return { own, fill, light, ink: s.print || (own ? (light ? '#17181b' : '#f1efe8') : look.ink), hand: s.hand || (own ? (light ? '#17181b' : '#eeeade') : look.tone) };
}

/**
 * One small dial, centred on the origin (wrap it in a translate). `s` is an entry of derive().subdials.list;
 * `look` gives the dial around it: { dialBase, ink, tone, gold (paint for metal rims), skel, fine, shade(hex, k), uid, reserve }.
 */
export function subdialArt(s, look) {
  const { skel = false, fine = true, gold, uid = '' } = look, r = s.r;
  const { own, fill, light, ink, hand } = subdialColours(s, look);
  const flat = s.finish === 'flat', snailed = s.finish === 'snailed';
  const ringPaint = s.ring === 'none' ? null : s.ring || gold, ringW = s.ring && s.ring !== 'none' ? Math.max(0.42, r * 0.09) : skel ? 0.6 : 0.32;
  let o = `<g data-subdial="${s.index}" data-shows="${s.shows}">`;
  if (ringPaint) o += `<circle r="${f(r + ringW / 2 - 0.02)}" fill="none" stroke="${ringPaint}" stroke-width="${f(ringW)}"/>`;
  o += `<circle r="${f(r)}" fill="${fill}" opacity="${skel && !own ? 0.35 : 1}"/>`;
  if (snailed && !skel) for (let i = 3; i < 16; i++) o += `<circle r="${f((r * i) / 17)}" fill="none" stroke="${i % 2 ? '#fff' : '#000'}" stroke-width=".09" opacity=".13"/>`;
  // the recess: a soft shadow under the upper-left rim and a glint on the lower right, as a sunk surface takes the light
  if (!flat) o += `<circle r="${f(r - 0.25)}" fill="none" stroke="#000" stroke-width=".5" opacity="${light && own ? 0.16 : 0.22}"/><path d="M ${at(r - 0.1, -100).join(' ')} A ${f(r - 0.1)} ${f(r - 0.1)} 0 0 1 ${at(r - 0.1, 20).join(' ')}" fill="none" stroke="#000" stroke-width=".28" opacity=".28" stroke-linecap="round"/><path d="M ${at(r - 0.1, 80).join(' ')} A ${f(r - 0.1)} ${f(r - 0.1)} 0 0 1 ${at(r - 0.1, 200).join(' ')}" fill="none" stroke="#fff" stroke-width=".2" opacity=".22" stroke-linecap="round"/>`;
  else o += `<circle r="${f(r - 0.12)}" fill="none" stroke="${ink}" stroke-width=".1" opacity=".7"/>`;
  const text = (t, tr, deg, size) => { const [tx, ty] = at(tr, deg); return `<text x="${tx}" y="${ty}" fill="${ink}" font-size="${f(size)}" font-family="'Hanken Grotesk', 'Helvetica Neue', Arial, sans-serif" font-weight="500" text-anchor="middle" dominant-baseline="central" opacity=".9">${t}</text>`; };
  const tickInk = skel && !own ? '#eee6d2' : ink;
  if (s.shows === 'moon') {
    // the moon: a window with two shoulders over a night-blue disc, a gold moon and stars; no hand
    const m = r * 0.86, h = f(m / 2), win = `M ${f(-m)} 0 A ${f(m)} ${f(m)} 0 0 1 ${f(m)} 0 A ${h} ${h} 0 0 0 0 0 A ${h} ${h} 0 0 0 ${f(-m)} 0 Z`, id = `${uid}sm${s.index}`;
    o += `<g transform="translate(0 ${f(r * 0.3)})"><clipPath id="${id}"><path d="${win}"/></clipPath><path d="${win}" fill="#0f1b4d"/><g clip-path="url(#${id})"><circle cx="${f(-m * 0.22)}" cy="${f(-m * 0.5)}" r="${f(m * 0.36)}" fill="#f0d38a"/><circle cx="${f(-m * 0.3)}" cy="${f(-m * 0.58)}" r="${f(m * 0.09)}" fill="#d9b565" opacity=".6"/>`;
    for (const [sx, sy, sr] of [[0.45, -0.62, 0.05], [0.68, -0.3, 0.04], [0.2, -0.84, 0.035], [-0.72, -0.28, 0.04], [0.5, -0.16, 0.03]]) o += `<circle cx="${f(m * sx)}" cy="${f(m * sy)}" r="${f(m * sr)}" fill="#f6e7b8"/>`;
    o += `</g><path d="${win}" fill="none" stroke="${gold}" stroke-width=".3" stroke-linejoin="round"/></g>`;
    if (fine && r > 3) o += text('29\u00bd', r * 0.62, 180, r * 0.2);
    return `${o}</g>`;
  }
  if (s.shows === 'reserve') {
    // the power reserve: an arc from empty to full with the low end in red
    const arc = (r0, from, to) => `M ${at(r0, from).join(' ')} A ${f(r0)} ${f(r0)} 0 ${to - from > 180 ? 1 : 0} 1 ${at(r0, to).join(' ')}`;
    o += `<path d="${arc(r * 0.8, -120, 120)}" fill="none" stroke="${tickInk}" stroke-width=".14" opacity=".9"/><path d="${arc(r * 0.8, -120, -84)}" fill="none" stroke="#c8402a" stroke-width="${f(Math.max(0.3, r * 0.08))}"/>`;
    for (const t of [-120, -60, 0, 60, 120]) o += `<path d="M ${at(r * 0.8, t).join(' ')} L ${at(r * 0.66, t).join(' ')}" stroke="${tickInk}" stroke-width=".16"/>`;
    if (fine && r > 2.6) o += text('0', r * 0.5, -120, r * 0.22) + text(String(look.reserve ?? 40), r * 0.5, 120, r * 0.22);
  } else if (SCALES[s.shows]) {
    const sc = SCALES[s.shows], letters = typeof sc.figures[0][0] === 'string', n = r > 3 || sc.ticks <= 31 ? sc.ticks : sc.ticks / 5;
    for (let i = 0; i < n; i++) {
      const k = n === sc.ticks ? i : i * 5, long = k % sc.long === 0, quarter = sc.figures.some(([, deg]) => Math.abs(deg - (k * 360) / sc.ticks) < 0.01);
      if (letters) { const [cx, cy] = at(r - 0.55, ((i + 0.5) * 360) / n); o += `<circle cx="${cx}" cy="${cy}" r=".1" fill="${tickInk}" opacity=".8"/>`; continue; }
      o += `<path d="M 0 ${f(-r + 0.3)} v ${f(quarter ? Math.min(0.95, r * 0.2) : long ? Math.min(0.6, r * 0.13) : Math.min(0.32, r * 0.07))}" transform="rotate(${f((k * 360) / sc.ticks)})" stroke="${tickInk}" stroke-width="${long ? 0.11 : 0.05}" opacity=".85"/>`;
    }
    if (fine && r > 2.6 && (!skel || own)) for (const [t, deg] of sc.figures) o += text(t, r * (letters ? 0.66 : 0.56), deg, r * (letters ? (sc.ticks > 7 ? 0.19 : 0.23) : 0.23));
  }
  if (s.shows !== 'decor') {
    const turn = handAngle(s.shows, s.at);
    const shape = `M ${handPoints(s.handStyle, r).map(([px, py]) => `${f(px)} ${f(py)}`).join(' L ')} Z`;
    o += `<g data-subdial-hand="${s.index}"><g transform="translate(.22 .3) rotate(${f(turn)})"><path d="${shape}" fill="#000" opacity=".35"/></g><g transform="rotate(${f(turn)})"><path d="${shape}" fill="${hand}"/></g><circle r="${f(Math.min(0.55, r * 0.13))}" fill="${gold}"/><circle r="${f(Math.min(0.18, r * 0.045))}" fill="#222"/></g>`;
  }
  return `${o}</g>`;
}
