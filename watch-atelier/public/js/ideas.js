// Ideas made from the client's own watch and words, not taken from a shelf of named designs.
//
// An idea is a CONCEPT, never a price level and never a recolour: a short name, a one-line story, the design itself (a patch
// laid over the client's watch), what makes it special in one plain sentence, and the one honest consequence of making it.
// A round is three ideas that differ in concept: one from this round's direction, one from the next, and one the client did
// not ask for but that fits who they seem to be (the surprise). Directions rotate, so three rounds on one brief feel different.
// Every idea is run through the engine before it is shown, scored for how far it is from the watch on screen and from the
// other two ("wow"), and a bland round is made again. Nothing here talks to a model: the same rules check a model's ideas.
import { harmony, toHsl, fromHsl, lumaOf, nameOf, lighter, darker, rainbow, mixHex } from './colours.js';
import { readDetails, writeDetails, readTexts, writeTexts, TINT_FIELDS } from './details.js';
import { figureIn, FIGURES } from './figures.js';
import { normalize, autofix, validate } from './engine.js';
import { CALIBERS } from './catalog.js';

const METAL_STRAPS = ['bracelet', 'milanese'];
const LEATHERS = ['calf', 'alligator', 'cordovan', 'suede', 'lizard', 'ostrich'];
const VIVID = ['#e0261e', '#f07a1c', '#f2c81e', '#1f9a4c', '#19b3a6', '#2456c8', '#7a3fc0', '#ee3f9a'];
const hash = (text) => { let h = 2166136261; for (const ch of String(text)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const vivid = (hex) => { const [h, , l] = toHsl(hex); return fromHsl([h, 0.86, Math.max(0.42, Math.min(0.56, l))]); };
const neutral = (hex) => toHsl(hex)[1] < 0.16;
const withDetails = (d, extra, keep = true) => writeDetails([...(keep ? readDetails(d.details) : []), ...extra]);
const strapFree = (d) => !METAL_STRAPS.includes(d.strap);
const leather = (d) => LEATHERS.includes(d.strap);
const solid = (d) => d.dialFinish !== 'skeleton';
const FIGS = ['lion', 'eagle', 'dragon', 'wave', 'mountain', 'tree', 'sun', 'anchor', 'horse', 'wolf'];
// the emblem follows who the client seems to be: nobody who spoke of sailing is offered a wolf
const TRAIT_FIGS = { sea: ['anchor', 'wave'], alpine: ['mountain', 'wolf', 'tree'], air: ['eagle', 'sun'], botanical: ['tree'], speed: ['horse'], night: ['sun', 'wolf'], heritage: ['lion', 'eagle'], keepsake: ['tree', 'sun'] };
const SCHEMES = ['triad', 'split', 'complementary', 'tetrad', 'analogous'];

/** The colours an idea plays with: the client's own colour first when there is one, then its harmony. */
export function paletteFor(d, seed = 0, bold = 0) {
  const s = Math.abs(Math.trunc(Number(seed) || 0)); // a seed is any number: it never indexes below zero
  const own = [d.dialColor, d.strapColor, d.caseTint, d.handTint].find((c) => c && !neutral(c));
  const main = vivid(own ?? VIVID[s % VIVID.length]);
  const scheme = SCHEMES[Math.floor(s / 8) % (bold ? 4 : 5)];
  const set = [main, ...harmony(main, scheme).filter((c) => c.toLowerCase() !== main.toLowerCase())].map((c) => (bold ? vivid(c) : c));
  while (set.length < 4) set.push(vivid(VIVID[(s + set.length * 3) % VIVID.length]));
  return { main, set, scheme, light: lumaOf(d.dialColor ?? '#ffffff') > 0.6 };
}

// ---------- dial artwork drawn here: path data in a square from -1 to 1 (y down), filled even-odd ----------
const n3 = (v) => { const r = Math.round(v * 1000) / 1000; return Object.is(r, -0) ? '0' : String(r); };
const rnd = (seed) => { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const poly = (pts) => `M${pts.map(([x, y]) => `${n3(x)} ${n3(y)}`).join('L')}Z`;
const disc = (cx, cy, r) => `M${n3(cx - r)} ${n3(cy)}A${n3(r)} ${n3(r)} 0 1 0 ${n3(cx + r)} ${n3(cy)}A${n3(r)} ${n3(r)} 0 1 0 ${n3(cx - r)} ${n3(cy)}Z`;
const oval = (cx, cy, rx, ry) => `M${n3(cx - rx)} ${n3(cy)}A${n3(rx)} ${n3(ry)} 0 1 0 ${n3(cx + rx)} ${n3(cy)}A${n3(rx)} ${n3(ry)} 0 1 0 ${n3(cx - rx)} ${n3(cy)}Z`;
const ring = (cx, cy, r, t) => disc(cx, cy, r + t / 2) + disc(cx, cy, Math.max(0.004, r - t / 2));
const bar = (x0, y0, x1, y1) => poly([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);
const line = (x0, y0, x1, y1, t) => { const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy) || 1, px = (-dy / l) * t / 2, py = (dx / l) * t / 2; return poly([[x0 + px, y0 + py], [x1 + px, y1 + py], [x1 - px, y1 - py], [x0 - px, y0 - py]]); };
const star4 = (x, y, r) => poly([[x, y - r], [x + r * 0.28, y - r * 0.28], [x + r, y], [x + r * 0.28, y + r * 0.28], [x, y + r], [x - r * 0.28, y + r * 0.28], [x - r, y], [x - r * 0.28, y - r * 0.28]]);
const ART = {
  /** Flecks of light in a dark ground: small lozenges and a few four-pointed stars. */
  stars(seed = 1, n = 40) { const r = rnd(seed); let d = ''; for (let i = 0; i < n; i++) { const a = r() * Math.PI * 2, q = Math.sqrt(r()) * 0.93, x = Math.cos(a) * q, y = Math.sin(a) * q, s = 0.012 + r() * 0.02; d += i % 9 === 0 ? star4(x, y, 0.05 + r() * 0.03) : poly([[x, y - s], [x + s * 0.6, y], [x, y + s], [x - s * 0.6, y]]); } return d; },
  /** The seven stars of the Plough, joined, the two pointers aimed at 12. */
  plough() { const p = [[-0.62, 0.3], [-0.42, 0.18], [-0.24, 0.2], [-0.05, 0.3], [0.02, 0.52], [0.3, 0.5], [0.3, 0.22]]; return p.map(([x, y], i) => star4(x, y, i > 4 ? 0.075 : 0.055)).join('') + p.slice(0, -1).map(([x, y], i) => line(x, y, p[i + 1][0], p[i + 1][1], 0.012)).join('') + line(0.02, 0.52, -0.05, 0.3, 0.012) + star4(0.3, -0.62, 0.09); },
  /** Rings spreading from one point off the centre. */
  ripples(cx = -0.34, cy = 0.3, n = 9, t = 0.016) { let d = ''; for (let i = 1; i <= n; i++) d += ring(cx, cy, 0.1 * i + 0.012 * i * i, t); return d; },
  /** Rays fanning from one point: every second wedge filled. */
  fan(cx = 0, cy = 0.98, n = 11, spread = 150) { let d = ''; for (let i = 0; i < n; i++) { const a0 = (-90 - spread / 2 + (spread / n) * i) * Math.PI / 180, a1 = a0 + (spread / n) * 0.5 * Math.PI / 180; d += poly([[cx, cy], [cx + Math.cos(a0) * 2.4, cy + Math.sin(a0) * 2.4], [cx + Math.cos(a1) * 2.4, cy + Math.sin(a1) * 2.4]]); } return d; },
  /** One jagged vein across the dial with two branches: a mended crack. */
  vein(seed = 3) { const r = rnd(seed); const run = (x, y, dx, dy, n, t) => { const pts = [[x, y]]; for (let i = 0; i < n; i++) { x += dx + (r() - 0.5) * 0.16; y += dy + (r() - 0.5) * 0.16; pts.push([x, y]); } return [...pts.map(([px, py], i) => [px + t * (1 - i / (n * 1.4)), py - t * 0.4]), ...pts.reverse().map(([px, py]) => [px - t * 0.5, py + t * 0.5])]; }; return poly(run(-1, -0.42, 0.25, 0.1, 8, 0.022)) + poly(run(-0.3, -0.16, 0.1, 0.24, 4, 0.014)) + poly(run(0.2, 0.05, 0.16, -0.2, 3, 0.012)); },
  /** Layers lying on one another, thicker toward the bottom: rock strata, or the sea toward the horizon. */
  strata(seed = 5, n = 7) { const r = rnd(seed); let d = '', y = -0.1; for (let i = 0; i < n; i++) { const h = 0.03 + i * 0.012, gap = 0.05 + r() * 0.04, w = (r() - 0.5) * 0.08; d += poly([[-1.1, y + w], [0, y - w * 0.6], [1.1, y + w * 0.4], [1.1, y + h + w * 0.4], [0, y + h - w * 0.6], [-1.1, y + h + w]]); y += h + gap; } return d; },
  /** Nested uneven loops round a summit off the centre: the contour lines of a map. */
  contours(seed = 7, n = 6) { const r = rnd(seed), wob = Array.from({ length: 14 }, () => 0.82 + r() * 0.36); const loop = (q) => poly(wob.map((w, i) => { const a = (i / wob.length) * Math.PI * 2; return [0.22 + Math.cos(a) * q * w * 1.15, -0.12 + Math.sin(a) * q * w]; })); let d = ''; for (let i = 1; i <= n; i++) d += loop(0.17 * i + 0.008) + loop(0.17 * i - 0.008); return d; },
  /** Two tides: slow waves across the lower dial. */
  tide(n = 3) { let d = ''; for (let k = 0; k < n; k++) { const y0 = 0.28 + k * 0.2, amp = 0.09 - k * 0.02, top = [], bot = []; for (let i = 0; i <= 24; i++) { const x = -1.05 + (2.1 * i) / 24, y = y0 + Math.sin((i / 24) * Math.PI * 4 + k) * amp; top.push([x, y - 0.011]); bot.unshift([x, y + 0.011]); } d += poly([...top, ...bot]); } return d; },
  /** Fine upright lines: a chalk stripe. */
  pinstripe(n = 13, t = 0.012) { let d = ''; for (let i = 0; i < n; i++) { const x = -0.96 + (1.92 * i) / (n - 1); d += bar(x - t / 2, -1.05, x + t / 2, 1.05); } return d; },
  /** Lines both ways: drawing paper, or the weave of linen. */
  grid(n = 9, t = 0.009) { let d = ''; for (let i = 0; i < n; i++) { const p = -0.96 + (1.92 * i) / (n - 1); d += bar(p - t / 2, -1.05, p + t / 2, 1.05) + bar(-1.05, p - t / 2, 1.05, p + t / 2); } return d; },
  /** Chips of stone set in a ground: terrazzo. */
  chips(seed = 9, n = 34) { const r = rnd(seed); let d = ''; for (let i = 0; i < n; i++) { const a = r() * Math.PI * 2, q = Math.sqrt(r()) * 0.92, x = Math.cos(a) * q, y = Math.sin(a) * q, s = 0.035 + r() * 0.06, k = 3 + Math.floor(r() * 3), t0 = r() * 6; d += poly(Array.from({ length: k }, (_, j) => { const t = t0 + (j / k) * Math.PI * 2; return [x + Math.cos(t) * s * (0.6 + r() * 0.5), y + Math.sin(t) * s * (0.6 + r() * 0.5)]; })); } return d; },
  /** The grooves of a record. */
  grooves(n = 12) { let d = ''; for (let i = 0; i < n; i++) d += ring(0, 0, 0.36 + i * 0.05, 0.008); return d; },
  /** A reticle: a fine cross and two range rings. */
  reticle() { return bar(-1.05, -0.006, -0.12, 0.006) + bar(0.12, -0.006, 1.05, 0.006) + bar(-0.006, -1.05, 0.006, -0.12) + bar(-0.006, 0.12, 0.006, 1.05) + ring(0, 0, 0.36, 0.01) + ring(0, 0, 0.68, 0.01); },
  /** A fern frond: a stem from 7 toward 1 with leaflets growing shorter. */
  fern() { let d = line(-0.55, 0.78, 0.5, -0.8, 0.02); for (let i = 0; i < 12; i++) { const t = 0.06 + i * 0.075, x = -0.55 + 1.05 * t, y = 0.78 - 1.58 * t, len = 0.42 * (1 - t * 0.78); for (const s of [-1, 1]) { const ex = x + s * len * 0.83 + 0.06, ey = y + s * len * 0.55 - 0.1; d += poly([[x, y], [(x + ex) / 2 + s * 0.02 - 0.03, (y + ey) / 2 - 0.05], [ex, ey], [(x + ex) / 2 + 0.03, (y + ey) / 2 + 0.04]]); } } return d; },
  /** A flower seen from above: two rings of petals. */
  petals(n = 12) { let d = ''; for (const [len, wide, turn] of [[0.92, 0.2, 0], [0.56, 0.16, 0.5]]) for (let i = 0; i < n; i++) { const a = ((i + turn) / n) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), q = (u, v) => `${n3(c * u - s * v)} ${n3(s * u + c * v)}`; d += `M${q(0.1, 0)}Q${q(len * 0.55, wide)} ${q(len, 0)}Q${q(len * 0.55, -wide)} ${q(0.1, 0)}Z`; } return d; },
  /** Boards of a shuttered wall: uneven horizontal slabs with fine joints. */
  boards(seed = 11) { const r = rnd(seed); let d = '', y = -1; while (y < 1) { const h = 0.12 + r() * 0.14; d += bar(-1.05, y + h - 0.012, 1.05, y + h); const x = -0.8 + r() * 1.6; d += bar(x, y, x + 0.012, y + h); y += h; } return d; },
  /** The lines of a globe: meridians and parallels. */
  globe() { let d = ring(0, 0, 0.94, 0.012); for (const rx of [0.3, 0.62]) d += oval(0, 0, rx + 0.006, 0.94) + oval(0, 0, rx - 0.006, 0.928); for (const y of [-0.5, 0, 0.5]) { const w = Math.sqrt(1 - (y / 0.94) ** 2) * 0.94; d += bar(-w, y - 0.006, w, y + 0.006); } return d + bar(-0.006, -0.94, 0.006, 0.94); },
};
const art = (path, subject, technique, tone, opacity = 0.9, more = {}) => ({ kind: 'art', host: 'dial', fit: 'full', art: path, subject, technique, tone, opacity, ...more });
const noDialText = (d) => writeTexts({ ...readTexts(d.texts), dialMovement: '', dialWater: '' });

// ---------- who the client seems to be: read from their watch and their words, for the idea they did not ask for ----------
const WORD_TRAITS = [
  ['sea', /\b(sail\w*|boats?|yachts?|sea|ocean|surf\w*|div(e|er|ing)|swim\w*|beach|harbou?r|navy)\b/, 'you spoke of the sea'],
  ['alpine', /\b(mountains?|hik\w+|climb\w*|ski\w*|alp\w*|summit|trek\w*|outdoors?)\b/, 'you spoke of the mountains'],
  ['speed', /\b(cars?|driv\w+|racing|race|motor\w*|rally|track day)\b/, 'you spoke of driving'],
  ['air', /\b(fly\w*|flew|flown|glid\w+|pilots?|aviat\w+|(?:air)?planes?|aircraft|cockpit|flights?|wings?)\b/, 'you spoke of flying'],
  ['music', /\b(music\w*|guitar|piano|vinyl|jazz|records?|studio)\b/, 'you spoke of music'],
  ['botanical', /\b(gardens?|flowers?|plants?|forest|nature|leaf|leaves|botan\w+)\b/, 'you spoke of things that grow'],
  ['arch', /\b(architect\w*|buildings?|bauhaus|modern\w*|minimal\w*|concrete|structure)\b/, 'you spoke of architecture'],
  ['night', /\b(night|stars?|moon|space|astro\w*|sky|midnight)\b/, 'you spoke of the night sky'],
  ['heritage', /\b(vintage|retro|heritage|classic\w*|old|antique|pocket watch)\b/, 'you asked for something with a past'],
  ['jewel', /\b(jewel\w*|diamonds?|gems?|elegant|cocktail|precious|luxur\w+)\b/, 'you asked for something precious'],
  ['colour', /\b(colou?r\w*|fun|playful|bold|wild|loud|bright|pop)\b/, 'you asked for colour'],
  ['craft', /\b(hand ?made|craft\w*|artisan\w*|engrav\w*|enamel\w*|japan\w*|zen|paint\w*|artists?|draw(?:s|ing|ings)?|sculpt\w*|potter\w*|carpent\w*|wood\w*)\b/, 'you asked for handwork'],
  ['tool', /\b(tough|rugged|military|field|tool|work|everyday|daily)\b/, 'you asked for a watch that works'],
  ['keepsake', /\b(wedding|anniversary|gift|father|mother|daughter|son|wife|husband|birth\w*|retire\w*|graduat\w*|memory|grand(father|mother|pa|ma))\b/, 'you said it marks someone, or a day'],
];
// what ties an idea to what the client gave away: the second half of a surprise's reason
const LINK = {
  sea: 'this one comes from the sea', alpine: 'this one comes from the mountains', speed: 'this one comes from the track', air: 'this one comes from the cockpit',
  music: 'this one comes from the studio', botanical: 'this one comes from a garden', arch: 'this one is an architect’s idea', night: 'this one is made for the dark',
  keepsake: 'this one is made to be kept', heritage: 'this one has a past', jewel: 'this one is a jeweller’s idea', colour: 'this one uses colour by a rule',
  craft: 'this one shows the hand that made it', tool: 'this one earns its keep', quiet: 'this one is a single unexpected thing',
};
/** How well an idea fits what the client gave away, 0 when nothing ties them. */
export function kinship(id, design, words = '') {
  const tags = CONCEPTS.find((c) => c.id === id)?.tags ?? [];
  return traitsOf(normalize(design), words).reduce((sum, t, i) => sum + (t.tag !== 'quiet' && tags.includes(t.tag) ? (i === 0 ? 8 : i === 1 ? 3 : 1) : 0), 0);
}
/** Why an idea that was not asked for is here: what the client said or chose, and what ties this idea to it. */
export function surpriseReason(id, design, words = '') {
  const tags = CONCEPTS.find((c) => c.id === id)?.tags ?? [], traits = traitsOf(normalize(design), words);
  const t = traits.find((x) => tags.includes(x.tag)) ?? traits.at(-1);
  return `You did not ask for this, but ${t.say}, and ${LINK[t.tag] ?? LINK.quiet}.`;
}
/** What the watch and the words say about the client: [{ tag, say }], strongest first. Never empty. */
export function traitsOf(d, words = '') {
  const out = [], add = (tag, say) => { if (!out.some((t) => t.say === say)) out.push({ tag, say }); };
  const low = String(words).toLowerCase();
  for (const [tag, re] of WORD_TRAITS) { const m = re.exec(low); if (m) add(tag, `you said “${m[0]}”`); } // their own word, given back
  const [h, s, l] = toHsl(d.dialColor ?? '#1c3a63');
  if (d.purpose === 'dive' || d.waterResistance >= 200) add('sea', 'your watch is built for water');
  if (d.purpose === 'field') add('alpine', 'you built it for the outdoors');
  if (d.purpose === 'chrono') add('speed', 'you chose a stopwatch');
  if (d.purpose === 'travel') add('air', 'you chose a traveller’s watch');
  if (d.purpose === 'dress') add('jewel', 'you chose a dress watch');
  if (solid(d) && l < 0.2) add('night', 'your dial is already as dark as night');
  if (solid(d) && s > 0.25 && h > 190 && h < 255) add('sea', `you chose ${nameOf(d.dialColor)} for the dial`);
  if (solid(d) && s > 0.25 && h > 80 && h < 170) add('botanical', `you chose ${nameOf(d.dialColor)} for the dial`);
  if (solid(d) && s > 0.4 && (h < 50 || h > 330)) add('colour', `you chose ${nameOf(d.dialColor)} for the dial`);
  if (/bronze|gold/.test(d.caseMaterial) || /pvd-(gold|rose)/.test(d.coating)) add('heritage', 'you chose warm metal');
  if (/titanium|hardened|carbon|ceramic/.test(d.caseMaterial) || d.caseFinish === 'beadblast') add('tool', 'you chose a metal for work, not for show');
  if (!solid(d)) add('craft', 'you chose to see the movement');
  if (leather(d)) add('craft', 'you chose leather over metal');
  if (d.caseDiameter <= 38) add('heritage', `you keep it small, at ${d.caseDiameter} mm`);
  if (solid(d) && l > 0.75) add('arch', 'your dial is pale and calm');
  add('quiet', 'your watch is quiet, so one unexpected thing reads clearly');
  return out;
}

// ---------- the directions: a lens for each round, with the concrete moves it makes ----------
// Each concept: [id, name, weight (1 keeps the watch's character, 2 is a marked step, 3 is a different watch), tags it fits,
//   story (one line), special (what makes it special, one plain sentence), cost (the one honest consequence), make(d, c) => patch | null].
const C = (id, name, w, tags, story, special, cost, make) => ({ id, name, w, tags: tags.split(' '), story, special, cost, make });
const say = (v, d, c) => (typeof v === 'function' ? v(d, c) : v);
const autoCal = (d, cal) => (CALIBERS[d.caliber].type === 'quartz' ? null : cal);
const GOLD = '#d4af37', IVORY = '#f3efe4', INK = '#101114';

export const DIRECTIONS = [
  { id: 'night-sky', name: 'Night sky', moves: 'a star dial in the manner of aventurine glass (flecks of pale gold in midnight lacquer, drawn as dial artwork), a constellation that points somewhere, meteorite, a moon-phase movement, lume that turns the dial into a sky after dark', concepts: [
    C('aventurine', 'Aventurine Night', 2, 'night sea quiet jewel', 'A dial like aventurine glass: flecks of pale gold scattered through midnight blue, no numerals to interrupt the sky.', 'No two of these dials are alike: the flecks are placed by hand.', 'Drawn as gold flecks in lacquer; true aventurine glass is brittle to cut, so no date window.', (d, c) => solid(d) && { dialFinish: 'lacquer', dialColor: '#0b1430', markers: 'dots', markerColor: 'gilt', handColor: 'gold', dateWindow: false, details: withDetails(d, [art(ART.stars(c.seed), 'Star field', 'lacquer', '#e9d9a6', 0.95)]) }),
    C('plough', 'The Plough', 2, 'night alpine air keepsake', 'Seven stars of the Plough across the lower dial, their two pointers aimed at a single star by 12, as they aim at north.', 'It is a compass you can read: follow the pointers and you have found the Pole Star.', 'The stars are printed in luminous paint, which costs a second printing pass.', (d) => solid(d) && { dialFinish: 'matte', dialColor: '#0d1326', markers: 'batons', markerColor: 'white', handColor: 'white', lume: 'bgw9', details: withDetails(d, [art(ART.plough(), 'The Plough', 'print', '#dfe9ff', 1)]) }),
    C('meteor-moon', 'Iron and Moon', 3, 'night heritage jewel craft', 'A slice of iron meteorite for the dial and, in it, a moon that waxes and wanes with the real one.', 'The dial is older than the Earth, and the moon on it is correct for 122 years.', 'Meteorite cannot be cut for a date, and the moon-phase movement is thicker than a plain one.', (d) => solid(d) && autoCal(d, 'sellita-sw280-1') && { dialFinish: 'meteorite', caliber: 'sellita-sw280-1', markers: 'batons', markerColor: 'silver', handStyle: 'leaf', handColor: 'blued' }),
    C('night-shift', 'Night Shift', 1, 'night tool quiet colour', 'By day nothing has changed. In the dark the hands glow ice blue and the hours violet, two colours nobody expects.', 'It is a second watch that only you see, after the lights go out.', 'Coloured lume glows a little less brightly than the standard green.', (d) => ({ lume: d.lume === 'none' ? 'bgw9' : d.lume, lumeTint: '#9a6bff', handLumeTint: '#8fe3ff' })),
  ] },
  { id: 'japanese-craft', name: 'Japanese craft', moves: 'urushi-style lacquer in black or vermilion, a kintsugi vein of gold across a dark dial, indigo with white sashiko stitching, a raked-garden dial, quiet asymmetry, no date', concepts: [
    C('urushi-works', 'Urushi Bridges', 3, 'craft heritage colour keepsake', 'The bridges lacquered deep vermilion with gilt edges, a black ring of hours, and an indigo strap.', 'Lacquer belongs on bowls and boxes; here it is on the parts that keep time.', 'Lacquer is laid in thin coats over weeks, so this is the slowest finish on the list.', (d) => !solid(d) && { bridgeTint: '#a8281c', bridgeFinish: 'polished', chapterRing: 'slim', chapterColor: 'black', handColor: 'gold', strapColor: '#1e2a4a' }),
    C('kintsugi', 'Kintsugi', 2, 'craft keepsake quiet night heritage', 'A black lacquer dial crossed by one vein of gold, as a broken bowl is mended and made more precious for it.', 'The crack is the design: it says the thing was worth repairing.', 'The vein is laid by hand in gold lacquer, so each dial differs and no date is cut.', (d, c) => solid(d) && { dialFinish: 'lacquer', dialColor: '#0c0c0e', markers: 'none', handColor: 'gold', dateWindow: false, texts: noDialText(d), details: withDetails(d, [art(ART.vein(c.seed % 7 + 2), 'Kintsugi vein', 'lacquer', GOLD, 1)]) }),
    C('sashiko', 'Indigo and Sashiko', 2, 'craft sea colour tool', 'A dial dyed from pale to deep indigo, on an indigo canvas strap sewn with heavy white sashiko stitching.', 'The dial and the strap are the same cloth, told in two materials.', 'Canvas softens and fades with wear, which is the point of indigo.', (d) => solid(d) && { dialFinish: 'gradient', dialColor: '#27408b', strap: 'canvas', strapColor: '#1f2f5c', stitching: 'contrast', stitchTint: '#f4f1e8', markerColor: 'white', handColor: 'white' }),
    C('urushi', 'Vermilion Bowl', 2, 'craft colour jewel heritage', 'Vermilion lacquer, deep as the inside of a soup bowl, with black hands and no numerals.', 'One colour, built up in many thin coats until it has depth instead of shine.', 'Lacquer in this red needs many coats and weeks of curing.', (d) => solid(d) && { dialFinish: 'lacquer', dialColor: '#a3231b', markers: 'dots', markerColor: 'black', handColor: 'black', dateWindow: false, ...(strapFree(d) && { strapColor: '#141416' }) }),
    C('raked', 'Raked Garden', 2, 'craft quiet arch botanical', 'Rings raked into pale sand around one point by 8 o’clock, the way a temple garden is raked around its stone.', 'Nothing on the dial is centred, and it is calmer for it.', 'The rings are engraved, so the hours shrink to four small dots.', (d) => solid(d) && { dialFinish: 'matte', dialColor: '#d9cfb8', markers: 'dots', markerColor: 'black', handColor: 'black', dateWindow: false, details: withDetails(d, [art(ART.ripples(), 'Raked rings', 'engraving', '#b3a78c', 1)]) }),
  ] },
  { id: 'tool-watch', name: 'Tool watch', moves: 'a sterile dial with every word removed, a whole dial that glows with black hands as silhouettes, bead-blasted hardened steel, drilled lugs, crown guards, a crown on the left, one orange hand for the minute that matters', concepts: [
    C('full-lume', 'Lantern', 2, 'tool sea night alpine air', 'The whole dial is luminous and the hands and hours are black, so at night you read silhouettes against light.', 'It is the reverse of every other watch after dark, and easier to read.', 'A fully luminous dial is pale green-white by day; that colour cannot be chosen.', (d) => solid(d) && { dialFinish: 'matte', dialColor: '#e4ecdf', lume: 'c3', lumeDial: 'full', markerColor: 'black', handColor: 'black' }),
    C('sterile', 'Issued, Not Sold', 2, 'tool quiet arch heritage', 'A sterile dial: every printed word gone, raised white numerals, a matte black ground, an olive pull-through strap.', 'Nothing on it advertises anything, which is why it looks official.', 'Without the words the dial no longer states its water resistance; the back still does.', (d) => solid(d) && { dialFinish: 'matte', dialColor: '#16181a', markers: 'arabic-raised', markerColor: 'white', handStyle: 'syringe', handColor: 'white', texts: noDialText(d), strap: 'nato', strapColor: '#4d5a3c', caseFinish: 'beadblast' }),
    C('destro', 'Left Crown', 2, 'tool speed alpine quiet', 'The crown moved to 9 o’clock with guards either side, so nothing digs into the back of your hand.', 'It is built around how a wrist bends, and almost nobody makes it.', 'The movement is turned half a circle, so the date moves to the other side.', (d) => ({ crownPosition: '9', crownGuards: 'guards', caseFinish: 'beadblast' })),
    C('first-quarter', 'First Fifteen', 1, 'tool sea speed colour', 'The first quarter of the bezel and the tips of the hands in signal orange: the fifteen minutes that matter are the only colour.', 'Colour used as information, not decoration.', 'Orange lacquer on a bezel fades a little in years of sun.', (d) => ({ handTipTint: '#f2681c', secondsTint: '#f2681c', details: withDetails(d, [{ kind: 'sector', host: 'bezel', colour: '#f2681c', from: 0, to: 90 }]) })),
    C('hardened', 'Scratch-Proof', 1, 'tool quiet alpine', 'The same watch in hardened steel, bead-blasted grey, with drilled lugs so the strap changes with a pin.', 'It will look in ten years the way it looks on the first day.', 'Hardened steel cannot be re-polished the usual way; it stays matte.', (d) => (/steel-316l|steel-904l|titanium/.test(d.caseMaterial) ? { caseMaterial: 'steel-hardened', caseFinish: 'beadblast', strapBars: 'drilled', coating: 'none' } : null)),
  ] },
  { id: 'jewel-like', name: 'Jewel-like', moves: 'one coloured stone where the eye lands, baguettes graded like a sunset round the bezel, hardstone or mother-of-pearl dials, stones standing as hours, a cabochon in the crown, stones hidden under the lugs', concepts: [
    C('ruby-works', 'Rubies in the Open', 2, 'jewel craft colour keepsake', 'Twelve rubies set round the open movement in place of the hours, and one more in the end of the crown.', 'A movement runs on rubies; here they come out where you can count them.', 'Thirteen stones are set by hand, and the ring of hours goes to make room for them.', (d) => !solid(d) && { chapterRing: 'none', details: withDetails(d, [{ kind: 'stones', host: 'markers', material: 'ruby', cut: 'round', colour: '#c0182b', where: 'all', size: 1.5 }, { kind: 'stones', host: 'crown', material: 'ruby', colour: '#c0182b' }]) }),
    C('ring-of-ice', 'Ring of Ice', 3, 'jewel keepsake night', 'Baguette stones all round the bezel, clear at twelve and deepening to blue at six, with the bridges blued to meet them.', 'The stones are the frame and the mechanism is the picture.', 'A set bezel cannot turn, and it adds more to the price than anything else here.', (d) => !solid(d) && { bridgeColor: 'blue', bridgeTint: '', bridgeFinish: 'polished', chapterRing: 'none', handColor: 'silver', details: withDetails(d, [{ kind: 'stones', host: 'bezel', material: 'sapphire', cut: 'baguette', pattern: 'gradient', colour: '#f4fbff', colour2: '#1f3f8f' }]) }),
    C('single-ruby', 'One Ruby', 1, 'jewel keepsake quiet heritage', 'A single ruby standing at 12 where the marker was, and a second one sunk in the end of the crown.', 'Two stones, and the second is seen only by the person winding it.', 'A stone at 12 is set by hand into the dial, which adds a setter’s day.', (d) => solid(d) && { details: withDetails(d, [{ kind: 'stones', host: 'markers', material: 'ruby', cut: 'round', colour: '#c0182b', where: 'twelve', size: 1.6 }, { kind: 'stones', host: 'crown', material: 'ruby', colour: '#c0182b' }]), secondsTint: '#c0182b' }),
    C('dusk-bezel', 'Dusk Bezel', 3, 'jewel colour night sea', 'Baguette sapphires round the bezel, graded from the orange of the horizon to violet overhead: a sunset, stone by stone.', 'The grading is the craft: finding forty stones that step evenly from one colour to the other.', 'A set bezel cannot turn, and matching graded stones takes a setter weeks.', (d) => ({ gem: 'none', details: withDetails(d, [{ kind: 'stones', host: 'bezel', material: 'sapphire', cut: 'baguette', pattern: 'gradient', colour: '#f2761c', colour2: '#5b2a86' }]), secondsTint: '#f2761c' })),
    C('lapis-gold', 'Lapis and Gold', 3, 'jewel night heritage sea', 'A dial cut from lapis lazuli, its gold flecks left as they were found, with gilt hands and no hours at all.', 'The stone was the sky in every painting for five centuries.', 'Stone dials are sliced thin and cannot take a date window.', (d) => solid(d) && { dialFinish: 'stone', dialArt: 'lapis', markers: 'none', handStyle: 'leaf', handColor: 'gold', dateWindow: false }),
    C('pearl-hours', 'Seed Pearls', 2, 'jewel keepsake sea craft', 'Mother-of-pearl for the dial and twelve seed pearls standing for the hours.', 'The dial and the hours are the same material, one flat and one round.', 'Pearls are soft: they are set last and must be kept from perfume and knocks.', (d) => solid(d) && { dialFinish: 'mop', dialColor: '#e9e4dc', markers: 'none', handStyle: 'leaf', handColor: 'blued', dateWindow: false, details: withDetails(d, [{ kind: 'stones', host: 'markers', material: 'pearl', cut: 'round', colour: '#f6f1e7', where: 'all', size: 1.4 }]) }),
    C('under-lugs', 'Under the Lugs', 1, 'jewel quiet keepsake craft', 'Four small diamonds set into the lugs, where only the wearer looks down and sees them.', 'Jewellery for yourself rather than for the room.', 'Stones in the lugs meet the strap, so the strap ends are cut a little narrower.', (d) => ({ details: withDetails(d, [{ kind: 'stones', host: 'lugs', material: 'laboratory diamond', cut: 'round', colour: '#f4fbff', size: 1.3 }]) })),
    C('emerald-onyx', 'Black and Green', 3, 'jewel heritage night arch', 'A black onyx dial with four emerald baguettes at the quarters: the jeweller’s palette of the 1920s.', 'Two stones only, and the black makes the green look lit from behind.', 'Onyx takes no date, and baguettes need a setter who cuts seats by hand.', (d) => solid(d) && { dialFinish: 'stone', dialArt: 'onyx', markers: 'none', handStyle: 'dauphine', handColor: 'silver', dateWindow: false, details: withDetails(d, [{ kind: 'stones', host: 'markers', material: 'emerald', cut: 'baguette', colour: '#1f8a4c', where: 'quarters', size: 2 }]) }),
  ] },
  { id: 'architectural', name: 'Architectural', moves: 'a dial drawn like a plan (construction lines on blueprint blue), stepped bezels and layered dials, one slab of colour hung off-centre, a glass-box skeleton, travertine and concrete tones', concepts: [
    C('scaffold', 'Scaffold', 2, 'arch tool quiet craft', 'White frosted bridges, no ring of hours, and four small studs on the lugs to mark the quarters.', 'The structure is all there is, and it is enough.', 'With no ring the time is read from the angle of the hands, as on a wall clock without numbers.', (d) => !solid(d) && { bridgeTint: '#e9e7e1', bridgeFinish: 'frosted', chapterRing: 'none', handStyle: 'baton', handColor: 'black', details: withDetails(d, [{ kind: 'inlay', host: 'lugs', shape: 'stud', material: 'steel', colour: '#101114' }]) }),
    C('blueprint', 'Section Drawing', 2, 'arch tool quiet craft', 'The dial as an architect’s sheet: fine white construction lines on blueprint blue, white hands, no words.', 'It looks like the drawing the watch was made from.', 'Lines this fine are pad-printed twice, so the dial takes longer to approve.', (d) => solid(d) && { dialFinish: 'matte', dialColor: '#1f4e8c', markers: 'batons', markerColor: 'white', handStyle: 'baton', handColor: 'white', texts: noDialText(d), details: withDetails(d, [art(ART.grid(), 'Construction grid', 'print', '#dfeaff', 0.55)]) }),
    C('cantilever', 'Cantilever', 2, 'arch colour quiet', 'One slab of concrete grey hung off the dial between 7 and 9, and the crown moved down to 4 to answer it.', 'Nothing is mirrored, the way a good building is balanced without being symmetrical.', 'A crown at 4 turns the movement, so the date window moves with it.', (d) => solid(d) && { crownPosition: '4', details: withDetails(d, [{ kind: 'sector', host: 'dial', colour: '#8b8f92', from: 205, to: 262 }, { kind: 'sector', host: 'dial', colour: '#e4572e', from: 262, to: 266 }]), secondsTint: '#e4572e' }),
    C('stair-hall', 'Stair Hall', 2, 'arch heritage jewel quiet', 'A stepped bezel over a dial built in two levels, in the warm grey of travertine.', 'The steps catch light like a staircase seen from above.', 'A layered dial adds a little under half a millimetre of height.', (d) => solid(d) && { bezel: 'stepped', dialLayout: 'layered', dialFinish: 'matte', dialColor: '#cfc4ae', markerColor: 'black', handColor: 'black' }),
    C('glass-house', 'Glass House', 3, 'arch craft tool', 'No dial at all: the movement openworked behind a slim ring of hours, glass front and back.', 'Nothing is hidden, so everything has to be finished.', 'Openworking is weeks of handwork and leaves no place for a date.', (d) => solid(d) && CALIBERS[d.caliber].type !== 'quartz' && { dialFinish: 'skeleton', bridgeStyle: 'openworked', bridgeColor: 'rhodium', bridgeFinish: 'grained', chapterRing: 'slim', chapterColor: 'silver', caseback: 'display', dateWindow: false }),
  ] },
  { id: 'botanical', name: 'Botanical', moves: 'a fern frond or a flower engraved across the whole dial tone on tone, malachite, deep green enamel, leaf hands, an olive branch hidden on the back, petals for hours', concepts: [
    C('fern', 'Fern House', 2, 'botanical craft quiet alpine', 'One fern frond engraved across the whole dial from 7 to 1, tone on tone in deep green, under gilt leaf hands.', 'You see a green dial first and the fern a second later.', 'Engraving the frond leaves no flat place for a date window.', (d) => solid(d) && { dialFinish: 'matte', dialColor: '#12402f', markers: 'dots', markerColor: 'gilt', handStyle: 'leaf', handColor: 'gold', dateWindow: false, details: withDetails(d, [art(ART.fern(), 'Fern frond', 'engraving', '#2c6e52', 1)]) }),
    C('dahlia', 'Dahlia', 2, 'botanical jewel colour craft', 'A dahlia seen from above, its two rings of petals engraved into a dusty rose dial.', 'The petals are cut like guilloché, so they move when the wrist turns.', 'The engraved petals replace the hour markers with four small dots.', (d) => solid(d) && { dialFinish: 'matte', dialColor: '#c98f8a', markers: 'dots', markerColor: 'white', handStyle: 'leaf', handColor: 'silver', dateWindow: false, details: withDetails(d, [art(ART.petals(), 'Dahlia', 'engraving', '#b57570', 1)]) }),
    C('malachite', 'Malachite Garden', 3, 'botanical jewel heritage', 'A dial of malachite, banded like a cut tree, in a bezel engraved with leaves, on green suede.', 'The bands in the stone are its own drawing; nobody designed them.', 'Malachite is soft and takes no date window.', (d) => solid(d) && { dialFinish: 'stone', dialArt: 'malachite', markers: 'batons', markerColor: 'gilt', handStyle: 'leaf', handColor: 'gold', dateWindow: false, engravingMotif: 'floral', engravingOn: 'bezel', ...(strapFree(d) && { strap: 'suede', strapColor: '#2f4a36' }) }),
    C('olive', 'Olive Branch', 1, 'botanical keepsake quiet craft', 'An olive branch engraved on the back, and its green carried to the seconds hand and the stitching.', 'The meaning is on the side that touches you.', 'An engraved back must be solid, so the movement is no longer on view.', (d) => ({ caseback: 'solid', details: withDetails(d, [{ kind: 'figure', host: 'back', figure: 'olive', technique: 'engraved', treatment: 'relief', size: 16 }]), secondsTint: '#6b7a3a', ...(leather(d) && { stitching: 'contrast', stitchTint: '#6b7a3a' }) })),
    C('pressed-flower', 'Pressed Flowers', 2, 'botanical jewel keepsake colour', 'Mother-of-pearl with four small applied flowers standing at 12, 3, 6 and 9 in place of numerals.', 'The hours are a garden: nothing on the dial is a number.', 'Applied figures this small are made one at a time.', (d) => solid(d) && { dialFinish: 'mop', dialColor: '#e8e2ea', markers: 'dots', markerColor: 'silver', dateWindow: false, details: withDetails(d, [{ kind: 'figure', host: 'markers', figure: 'flower', where: 'quarters', technique: 'applied', treatment: 'relief', colour: '#c97a93' }]) }),
  ] },
  { id: 'nautical-instrument', name: 'Nautical instrument', moves: 'the day’s tides drawn across the lower dial, a load-line mark, signal-flag quarters on the bezel, bronze that darkens with its owner, chart-paper cream with black print, an anchor hidden on the back', concepts: [
    C('verdigris', 'Verdigris', 3, 'heritage sea craft botanical', 'Bridges the green of weathered copper inside a bronze case, with a gilt ring of hours, on sailcloth.', 'The movement looks as if it had aged along with the case, on purpose.', 'Bronze darkens and can mark the skin in heat; the back is steel to stop it.', (d) => !solid(d) && !/bronze|gold/.test(d.caseMaterial) && { caseMaterial: 'bronze', coating: 'none', bridgeTint: '#3f8f7a', bridgeFinish: 'frosted', chapterRing: 'slim', chapterColor: 'gilt', handColor: 'gold', strap: 'canvas', strapColor: '#5a5347' }),
    C('tide-table', 'Tide Table', 2, 'sea tool craft keepsake', 'Chart-paper cream with the two tides of a day drawn as slow waves across the lower dial, under blued hands.', 'It is the page of a tide table, not a picture of the sea.', 'Fine printed waves need a pale dial; a dark one would swallow them.', (d) => solid(d) && { dialFinish: 'matte', dialColor: '#ece4cf', markers: 'batons', markerColor: 'black', handColor: 'blued', details: withDetails(d, [art(ART.tide(), 'Tide lines', 'print', '#27496d', 0.9)]) }),
    C('load-line', 'Load Line', 2, 'sea arch tool colour', 'The mark painted on every ship’s hull: a ring crossed by one level line, in white, low on the dial.', 'A symbol sailors read at a glance and almost nobody else knows.', 'The mark sits where a date window would, so the date goes.', (d) => solid(d) && { dateWindow: false, details: withDetails(d, [{ kind: 'sector', host: 'dial', colour: '#f3f1ea', from: 0, to: 360, r0: 0.3, r1: 0.36 }, { kind: 'stripe', host: 'dial', colour: '#f3f1ea', count: 1, angle: 90, x: 0 }]) }),
    C('signal-flags', 'Signal Flags', 2, 'sea colour speed', 'The bezel in four quarters of signal red, yellow, blue and white, with the same red down a pull-through strap.', 'The colours are a code, borrowed whole from the flag locker.', 'A painted bezel is fixed: it no longer turns to time a dive.', (d) => ({ details: withDetails(d, [...['#c8102e', '#f6c700', '#0b4ea2', '#f4f2ea'].map((colour, i) => ({ kind: 'sector', host: 'bezel', colour, from: i * 90, to: i * 90 + 90 })), ...(strapFree(d) ? [{ kind: 'stripe', host: 'strap', colour: '#c8102e', count: 1 }] : [])]), secondsTint: '#c8102e' })),
    C('ships-bronze', 'Ship’s Bronze', 3, 'sea heritage craft alpine', 'A bronze case that darkens with its owner, over a dial fading from sea green to black, on sailcloth.', 'It is the one metal that records where you have been.', 'Bronze leaves a green mark on the skin in heat; the back is steel to stop it.', (d) => (d.caseMaterial === 'bronze' ? null : { caseMaterial: 'bronze', coating: 'none', caseFinish: 'brushed', ...(solid(d) && { dialFinish: 'gradient', dialColor: '#2f6b5c' }), lume: 'cream', ...(strapFree(d) && { strap: 'canvas', strapColor: '#5c5a48' }) })),
    C('chart-room', 'Chart Room', 2, 'sea heritage keepsake tool', 'A sector dial ruled like a chart, and an anchor engraved on the back where only you see it.', 'The front is an instrument; the back is a promise to come home.', 'The engraved back is solid, so the movement is no longer on view.', (d) => solid(d) && { dialLayout: 'sector', dialFinish: 'matte', dialColor: '#e9e1cc', markers: 'arabic', markerColor: 'black', handStyle: 'syringe', handColor: 'blued', caseback: 'solid', details: withDetails(d, [{ kind: 'figure', host: 'back', figure: 'anchor', technique: 'engraved', treatment: 'relief', size: 16 }]) }),
  ] },
  { id: 'mid-century', name: 'Mid-century', moves: 'salmon and champagne dials, a crosshair, linen texture, dauphine hands, a box crystal that bends the light, fumé amber, a mesh bracelet', concepts: [
    C('salmon-sector', 'Salmon Sector', 2, 'heritage jewel quiet colour', 'A salmon dial divided into sectors, blued leaf hands, under a tall box crystal that bends the light at its edge.', 'Salmon is the colour collectors ask for and makers rarely offer.', 'A box crystal stands about a millimetre taller than a flat one.', (d) => solid(d) && { dialLayout: 'sector', dialFinish: 'matte', dialColor: '#e3a48c', markers: 'arabic', markerColor: 'black', handStyle: 'leaf', handColor: 'blued', crystalShape: 'box' }),
    C('linen', 'Linen Dial', 1, 'heritage craft quiet arch', 'A champagne dial woven like linen: fine threads crossing, seen only when the light is low.', 'Texture instead of colour, a finish of the 1960s that almost vanished.', 'The weave is engraved, so the dial costs a second operation.', (d) => solid(d) && { dialFinish: 'matte', dialColor: '#d8c491', markerColor: 'gilt', handStyle: 'dauphine', handColor: 'gold', details: withDetails(d, [art(ART.grid(17, 0.006), 'Linen weave', 'engraving', '#c2ad78', 1)]) }),
    C('crosshair', 'Crosshair', 1, 'heritage tool quiet arch', 'A fine crosshair and two range rings across a silvered dial, as chronometers were marked for testing.', 'Four quiet lines that make the whole dial look measured.', 'The crosshair runs through the date, so the date window goes.', (d) => solid(d) && { dialFinish: 'sunburst', dialColor: '#dcdfe2', markerColor: 'black', handColor: 'black', dateWindow: false, details: withDetails(d, [art(ART.reticle(), 'Crosshair', 'print', '#3a3d42', 0.8)]) }),
    C('cocktail-hour', 'Cocktail Hour', 2, 'heritage jewel colour night', 'A dial that fades from amber at the centre to near black at the edge, gilt hands, a domed crystal, brown lizard.', 'It is the colour of a drink held up to a lamp.', 'A fumé dial is sprayed by hand, so no two shade off the same way.', (d) => solid(d) && { dialFinish: 'gradient', dialColor: '#b0611c', markerColor: 'gilt', handStyle: 'dauphine', handColor: 'gold', crystalShape: 'domed', ...(leather(d) && { strap: 'lizard', strapColor: '#4a2a18' }) }),
    C('mesh', 'Mesh and Teal', 2, 'heritage sea colour quiet', 'A teal sunburst dial on a woven steel mesh bracelet, the way the sixties wore a watch to the beach.', 'A mesh breathes like cloth and shines like metal.', 'A mesh has no links to remove: it is cut to your wrist once.', (d) => solid(d) && d.strap !== 'milanese' && { dialFinish: 'sunburst', dialColor: '#1d6f73', strap: 'milanese', markerColor: 'silver', handStyle: 'dauphine', handColor: 'silver' }),
  ] },
  { id: 'brutalist', name: 'Brutalist', moves: 'a dial marked like board-shuttered concrete, one grey for case, dial and strap, no polish anywhere, screws left visible on the lugs, the rust of weathering steel, no words', concepts: [
    C('board-marked', 'Board-Marked', 2, 'arch tool quiet', 'A concrete-grey dial that carries the marks of the boards it was cast against, in a bead-blasted case, with no words.', 'It takes the most criticised building material and makes it precious.', 'The board marks are engraved; the dial stays matte and cannot be re-finished.', (d, c) => solid(d) && { dialFinish: 'matte', dialColor: '#8c8e8a', markers: 'batons', markerColor: 'black', handStyle: 'baton', handColor: 'black', caseFinish: 'beadblast', texts: noDialText(d), details: withDetails(d, [art(ART.boards(c.seed % 5 + 11), 'Board marks', 'engraving', '#74766f', 1)]) }),
    C('monolith', 'Monolith', 3, 'arch tool night quiet', 'One grey for the case, the dial and the strap, no hour markers, only two white hands.', 'It reads as a single block until the hands move.', 'A ceramic coating in grey is hard but shows a chip as bright metal.', (d) => solid(d) && { caseTint: '#6f7376', caseTintKind: 'cerakote', dialFinish: 'matte', dialColor: '#6f7376', markers: 'none', handStyle: 'baton', handColor: 'white', dateWindow: false, texts: noDialText(d), ...(strapFree(d) && { strap: 'rubber', strapColor: '#6f7376' }) }),
    C('exposed', 'Exposed Services', 2, 'arch tool colour speed', 'A two-layer dial cut through to orange lume beneath, and steel studs left visible on the lugs.', 'What other watches hide is the decoration here.', 'A sandwich dial is two plates, a little thicker than one.', (d) => solid(d) && { dialLayout: 'sandwich', dialFinish: 'matte', dialColor: '#2a2c2e', lume: d.lume === 'none' ? 'c3' : d.lume, lumeTint: '#f07a1c', handColor: 'white', details: withDetails(d, [{ kind: 'inlay', host: 'lugs', shape: 'stud', material: 'steel', colour: '#c9ccd0' }]) }),
    C('corten', 'Weathering Steel', 3, 'arch heritage colour alpine', 'The case coated the rust-brown of a weathering-steel wall, round a charcoal dial.', 'A colour that buildings earn in twenty years, here on the first day.', 'A ceramic coating in this colour is a spray finish: a deep scratch shows steel.', (d) => ({ caseTint: '#8a4b2a', caseTintKind: 'cerakote', ...(solid(d) && { dialFinish: 'matte', dialColor: '#34373a' }), handColor: 'white', ...(strapFree(d) && { strapColor: '#2b2c2e' }) })),
  ] },
  { id: 'cockpit', name: 'Cockpit', moves: 'the two fields of an attitude indicator (sky over earth) as the dial, a radar sweep in green, red lume for night flying, a conical crown for gloves, matte black, big numerals', concepts: [
    C('horizon', 'Artificial Horizon', 3, 'air speed colour tool', 'The dial of an attitude indicator: sky blue above, earth brown below, a white line where they meet.', 'Every pilot knows this dial; nobody has it on a wrist.', 'Two colour fields leave no clean place for a date window.', (d) => solid(d) && { dialFinish: 'matte', dialColor: '#6b4a2e', markers: 'batons', markerColor: 'white', handStyle: 'sword', handColor: 'white', dateWindow: false, details: withDetails(d, [{ kind: 'sector', host: 'dial', colour: '#3f8fd2', from: 270, to: 90 }, { kind: 'stripe', host: 'dial', colour: '#f6f4ee', count: 1, angle: 90, x: 0 }]) }),
    C('radar', 'Radar Sweep', 2, 'air night tool sea', 'Range rings in green on matte black and one bright wedge between 10 and 12, like a sweep caught mid-turn.', 'The wedge is lume, so the sweep is still there in the dark.', 'A lume wedge is laid by hand and glows unevenly at its edges.', (d) => solid(d) && { dialFinish: 'matte', dialColor: '#0e1210', markerColor: 'white', handColor: 'white', lume: 'c3', dateWindow: false, details: withDetails(d, [art(ART.grooves(5), 'Range rings', 'print', '#39d98a', 0.7), { kind: 'sector', host: 'dial', colour: '#39d98a', from: 300, to: 356, r0: 0.08, r1: 0.92, material: 'lume' }]) }),
    C('night-flight', 'Night Flight', 2, 'air night tool speed', 'All black by day. In the dark every marker and hand glows red, the colour cockpits use to keep night vision.', 'Red is the only light that does not blind you to the dark.', 'Red lume is the weakest of all: it glows for about an hour.', (d) => ({ lume: d.lume === 'none' ? 'c3' : d.lume, lumeTint: '#ff3b30', handLumeTint: '#ff3b30', ...(solid(d) && { dialFinish: 'matte', dialColor: '#0c0d0e' }), caseFinish: 'beadblast', secondsTint: '#ff3b30' })),
    C('gloves', 'Flying Gloves', 1, 'air tool heritage alpine', 'A large conical crown you can turn in gloves, big numerals, and a riveted look to the strap in contrast thread.', 'Everything is sized for a hand that cannot feel.', 'A large crown can press the wrist; the engine may suggest moving it to 4.', (d) => ({ crownStyle: 'conical', crownSize: 'large', ...(solid(d) && { markers: 'arabic', markerColor: 'white' }), ...(leather(d) && { stitching: 'contrast', stitchTint: '#efe6cf' }) })),
  ] },
  { id: 'secret-details', name: 'Secret details', moves: 'things only the wearer knows: a strap lining in a colour nobody sees, a figure engraved on the back, a stone sunk in the crown, a coloured rotor behind glass, a second colour that appears only in the dark', concepts: [
    C('secret-lining', 'Secret Lining', 1, 'quiet colour keepsake craft', 'The strap is lined in signal orange, with one orange stitch by the buckle: seen when it comes off your wrist, never on it.', 'A colour kept for the owner, like the lining of a good coat.', 'A dyed lining can mark a pale cuff when it is new and wet.', (d) => leather(d) && { liningTint: '#f2681c', stitching: 'contrast', stitchTint: '#f2681c' }),
    C('sunk-stone', 'Sunk Sapphire', 1, 'quiet jewel keepsake sea', 'A blue sapphire cabochon sunk in the end of the crown, and nothing else changed.', 'One detail, seen from the side, by someone standing close.', 'A cabochon crown is smooth: a little harder to grip when wet.', (d) => ({ crownStyle: 'cabochon', details: withDetails(d, [{ kind: 'stones', host: 'crown', material: 'sapphire', colour: '#1f4fb5' }]) })),
    C('blue-rotor', 'Blue Rotor', 1, 'quiet craft colour tool', 'Turn it over: behind glass, the winding rotor is deep blue with a star engraved on it.', 'The plain side faces the world and the decorated one faces you.', 'A glass back is a little thicker than a steel one.', (d) => CALIBERS[d.caliber].type === 'automatic' && { caseback: 'display', movementDecor: 'custom-rotor', rotorTint: '#1f3f8f', details: withDetails(d, [{ kind: 'figure', host: 'rotor', figure: 'star', technique: 'engraved', treatment: 'relief' }]) }),
    C('own-sign', 'Your Sign', 1, 'quiet keepsake craft heritage', (d, c) => `${FIGURES[c.figure].name.split(',')[0]} engraved on the solid back, large, where nobody else will ever look.`, 'It turns the back into the front, for one person.', 'An engraved back must be solid, so the movement is no longer on view.', (d, c) => ({ caseback: 'solid', details: withDetails(d, [{ kind: 'figure', host: 'back', figure: c.figure, technique: 'engraved', treatment: 'relief', size: 18 }]) })),
  ] },
  { id: 'colour-theory', name: 'Colour theory', moves: 'colour blocking in a named harmony taken from the client’s own colour, one off-centre field, the three primaries and nothing else, a bezel in four quarters, a different colour for every hour', concepts: [
    C('primary', 'Three Primaries', 2, 'colour arch quiet', 'A white dial with red seconds, yellow hand tips and blue hours: three primaries and nothing else.', 'It is a lesson in colour, and it cannot go out of fashion.', 'Three lacquer colours mean three printing passes on the dial.', (d) => solid(d) && { dialFinish: 'matte', dialColor: '#f4f3ee', handColor: 'black', secondsTint: '#d7261e', handTipTint: '#f2c21a', markerTint: '#1f4fb5' }),
    C('block', 'Colour Block', 2, 'colour arch speed', (d, c) => `The dial cut in two fields of ${nameOf(c.p.set[0])} and ${nameOf(c.p.set[1])}, with the bezel and the crown each taking one of them.`, 'The colours are a harmony worked out from your own, not picked from a chart.', 'Two lacquer fields meet in a line that must be masked by hand.', (d, c) => solid(d) && { details: withDetails(d, [{ kind: 'sector', host: 'dial', colour: c.p.set[0], from: 200, to: 20 }, { kind: 'sector', host: 'dial', colour: c.p.set[1], from: 20, to: 80, r0: 0.55, r1: 1 }]), bezelTint: c.p.set[1], crownTint: c.p.set[2], secondsTint: c.p.set[2] }),
    C('hours', 'Twelve Colours', 2, 'colour jewel keepsake', 'Every hour in its own colour: twelve enamel markers running through the whole spectrum.', 'You learn to tell the time by colour before you read the hands.', 'Twelve enamel colours are fired one by one.', (d, c) => ({ details: withDetails(d, [{ kind: 'inlay', host: 'markers', shape: 'bar', material: 'enamel', pattern: 'rainbow', colour: c.p.set[0], size: 1.5 }]), secondsTint: c.p.set[1] })),
    C('fauve', 'Coral and Teal', 2, 'colour sea jewel', 'A coral dial with teal hands and a teal seconds hand: two colours that fight, and win.', 'Opposites on the wheel make each other brighter.', 'Lacquered hands are a little thicker than plated ones.', (d) => solid(d) && { dialFinish: 'lacquer', dialColor: '#f26b5b', handTint: '#127a7a', secondsTint: '#127a7a', markerColor: 'white', ...(strapFree(d) && { strapColor: '#127a7a' }) }),
    C('offcentre', 'Off Centre', 1, 'colour arch quiet', (d, c) => `One ${nameOf(c.p.set[0])} quarter between 7 and 10 and a thin ${nameOf(c.p.set[1])} ring cutting across it: nothing mirrored.`, 'Asymmetry on a round dial is the rarest thing in watch design.', 'The colour field is lacquered after the dial is finished: one more step.', (d, c) => solid(d) && { details: withDetails(d, [{ kind: 'sector', host: 'dial', colour: c.p.set[0], from: 210, to: 300 }, { kind: 'sector', host: 'dial', colour: c.p.set[1], from: 300, to: 120, r0: 0.6, r1: 0.68 }]), handTipTint: c.p.set[1] }),
  ] },
  { id: 'alpine', name: 'Alpine', moves: 'the contour lines of a summit across a glacier-white dial, rescue orange, bead-blasted titanium, a mountain engraved on the back with room for a name and a height, alpenglow fading down the dial', concepts: [
    C('contour', 'Contour Lines', 2, 'alpine tool arch quiet', 'The contour lines of a summit drawn across a glacier-white dial, with one orange seconds hand.', 'It is a map, and the peak sits off-centre like a real one.', 'Fine blue lines need a white ground, so the dial colour is fixed.', (d, c) => solid(d) && { dialFinish: 'matte', dialColor: '#edf1f2', markerColor: 'black', handColor: 'black', secondsTint: '#f2681c', details: withDetails(d, [art(ART.contours(c.seed % 9 + 7), 'Contour lines', 'print', '#7fa6c4', 0.9)]) }),
    C('rescue', 'Rescue Orange', 2, 'alpine tool colour air', 'A dial in the orange of a rescue helicopter, white hands, in grey bead-blasted metal.', 'The one colour chosen because it can be seen from a kilometre away.', 'Bright orange lacquer needs a white undercoat, or it turns brown.', (d) => solid(d) && { dialFinish: 'matte', dialColor: '#f25c1a', markerColor: 'white', handColor: 'white', caseFinish: 'beadblast', ...(strapFree(d) && { strap: 'nato', strapColor: '#4a4d50' }) }),
    C('summit-back', 'Your Summit', 1, 'alpine keepsake quiet craft', 'A mountain engraved on the back, with room under it for the name and height of the one you climbed.', 'It waits for a line only you can write.', 'An engraved back must be solid, so the movement is no longer on view.', (d) => ({ caseback: 'solid', details: withDetails(d, [{ kind: 'figure', host: 'back', figure: 'mountain', technique: 'engraved', treatment: 'relief', size: 16, y: -3 }]) })),
    C('alpenglow', 'Alpenglow', 2, 'alpine colour jewel heritage', 'The dial fades from rose at the centre to dusk at the edge, with a small mountain standing at 6.', 'The colour lasts four minutes on a real peak; here it stays.', 'The mountain takes the place of the 6 o’clock marker.', (d) => solid(d) && { dialFinish: 'gradient', dialColor: '#d98087', markerColor: 'white', handColor: 'white', details: withDetails(d, [{ kind: 'figure', host: 'dial', figure: 'mountain', technique: 'applied', treatment: 'relief', size: 6, y: 8.5 }]) }),
  ] },
  { id: 'deco', name: 'Art Deco', moves: 'gilt rays fanning from 6 o’clock across black lacquer, a stepped bezel, geometric engraving on the case, roman numerals, baguettes at the quarters, deep green lacquer', concepts: [
    C('fan', 'Fan Vault', 2, 'heritage jewel arch night', 'Gilt rays fanning up from 6 o’clock across black lacquer, like the doors of a 1930 lift.', 'The rays start off-centre, so the dial has a floor and a ceiling.', 'Gilt rays on lacquer are laid by hand and leave no date window.', (d) => solid(d) && { dialFinish: 'lacquer', dialColor: '#0d0e10', markers: 'none', handStyle: 'dauphine', handColor: 'gold', dateWindow: false, details: withDetails(d, [art(ART.fan(), 'Fan of rays', 'lacquer', GOLD, 0.9)]) }),
    C('jazz', 'Jazz Age', 2, 'heritage jewel craft', 'Deep green lacquer, gilt roman numerals, and a geometric pattern engraved round the bezel and down the case.', 'One pattern runs from the dial to the side of the case, as on the buildings.', 'Engraving the case by hand is the slowest part of this watch.', (d) => solid(d) && { dialFinish: 'lacquer', dialColor: '#0f3d2e', markers: 'roman', markerColor: 'gilt', handStyle: 'dauphine', handColor: 'gold', engravingMotif: 'geometric', engravingOn: 'case-bezel' }),
    C('stepped', 'Ziggurat', 2, 'heritage arch jewel', 'A stepped bezel and a sector dial in silver and black, each ring a step lower than the last.', 'It is a skyscraper’s setback, seen from above.', 'A stepped bezel is taller and catches a cuff.', (d) => solid(d) && d.bezel !== 'stepped' && { bezel: 'stepped', dialLayout: 'sector', dialFinish: 'sunburst', dialColor: '#d9dadd', markers: 'roman', markerColor: 'black', handStyle: 'dauphine', handColor: 'black' }),
  ] },
  { id: 'material-study', name: 'Material study', moves: 'straw or walnut marquetry, forged carbon, an all-white ceramic watch, dark mother-of-pearl, terrazzo chips, meteorite: one material chosen and everything else made quiet around it', concepts: [
    C('copper-slate', 'Copper and Slate', 2, 'arch craft colour heritage', 'Bridges the colour of new copper against a slate ring of hours, on grey suede.', 'Two materials from a roof, on a mechanism.', 'A copper tone is a coating over the bridges, laid before they are bevelled.', (d) => !solid(d) && { bridgeTint: '#b5673b', bridgeFinish: 'grained', chapterRing: 'full', chapterTint: '#4a4f57', handColor: 'silver', strap: 'suede', strapColor: '#5d6168' }),
    C('straw', 'Straw Marquetry', 3, 'craft heritage botanical jewel', 'A dial of rye straw, split, flattened and laid in a fan by hand, in a warm bronze case.', 'The humblest material there is, and it shines like silk.', 'Straw takes no date and must be kept dry: the case is sealed for it.', (d) => solid(d) && { dialFinish: 'marquetry', dialArt: 'straw', markers: 'batons', markerColor: 'black', handColor: 'black', dateWindow: false }),
    C('walnut', 'Walnut', 3, 'craft botanical heritage alpine', 'A dial of walnut burl, with the suede strap dyed to the same brown.', 'It is the only dial that still smells faintly of its material.', 'Wood moves with humidity, so the dial is backed in brass and takes no date.', (d) => solid(d) && { dialFinish: 'marquetry', dialArt: 'wood', markers: 'batons', markerColor: 'gilt', handColor: 'gold', dateWindow: false, ...(strapFree(d) && { strap: 'suede', strapColor: '#5a3a26' }) }),
    C('snow-blind', 'Snow Blind', 3, 'arch alpine quiet jewel', 'White ceramic case, white dial, white rubber strap; only the hands are black.', 'An all-white watch is harder to make than an all-black one, and far rarer.', 'Ceramic cannot be scratched but it can shatter if dropped on stone.', (d) => solid(d) && { caseMaterial: 'ceramic', coating: 'none', caseTint: '#f2f2ef', caseTintKind: 'lacquer', dialFinish: 'lacquer', dialColor: '#f6f6f2', markerColor: 'black', handColor: 'black', strap: 'rubber', strapColor: '#f0f0ec' }),
    C('carbon', 'Forged Carbon', 3, 'tool speed night arch', 'A forged carbon case, marbled grey on black, with one acid-green seconds hand.', 'The marbling is random: your case is the only one with that pattern.', 'Carbon weighs almost nothing, which some people miss on the wrist.', (d) => d.caseMaterial !== 'forged-carbon' && { caseMaterial: 'forged-carbon', coating: 'none', ...(solid(d) && { dialFinish: 'matte', dialColor: '#121314' }), secondsTint: '#b6f23a', handTipTint: '#b6f23a', ...(strapFree(d) && { strap: 'rubber', strapColor: '#141416' }) }),
    C('terrazzo', 'Terrazzo', 2, 'arch colour craft botanical', 'A cream dial scattered with coral chips like a Venetian floor, and a mint seconds hand.', 'It looks poured, not printed: no two chips are the same shape.', 'The chips are lacquer inlays, set one at a time.', (d, c) => solid(d) && { dialFinish: 'matte', dialColor: '#efe7d8', markerColor: 'black', handColor: 'black', secondsTint: '#3fae8f', dateWindow: false, details: withDetails(d, [art(ART.chips(c.seed % 11 + 9), 'Terrazzo chips', 'lacquer', '#d9735a', 0.95)]) }),
    C('black-pearl', 'Black Pearl', 2, 'jewel night sea craft', 'Dark mother-of-pearl, grey shading to green and violet as it turns, with rhodium hands.', 'The colour is not in the shell: it is the light being split.', 'Mother-of-pearl is sliced under half a millimetre thin and takes no date.', (d) => solid(d) && { dialFinish: 'mop', dialColor: '#2b3038', markers: 'batons', markerColor: 'silver', handColor: 'silver', dateWindow: false }),
  ] },
  { id: 'motorsport', name: 'Motorsport', moves: 'the dial turned a quarter so it faces a driver’s eye, a chequered bezel, two racing stripes from strap to dial, powder blue and orange, a perforated strap, a tachymeter', concepts: [
    C('red-thread', 'Red Thread', 2, 'speed colour craft tool', 'Frosted grey bridges and one red line through the whole watch: the seconds hand, the stitching, and the lining under the strap.', 'One colour, used three times, ties the works to the wrist.', 'A frosted finish hides the bevels that a polisher would show off.', (d) => !solid(d) && leather(d) && { bridgeFinish: 'frosted', bridgeColor: 'rhodium', bridgeTint: '', secondsTint: '#c2330f', stitching: 'contrast', stitchTint: '#c2330f', liningTint: '#c2330f' }),
    C('drivers-angle', 'Driver’s Angle', 3, 'speed heritage tool air', 'The whole dial turned a quarter, so 12 points at you with both hands on the wheel.', 'It was made this way for racing drivers in the 1930s and almost never since.', 'Off the wheel it reads sideways; that is the price of it.', (d) => solid(d) && d.dialTurn !== 'sideways' && { dialTurn: 'sideways' }),
    C('stripes', 'Signal Stripes', 2, 'speed colour tool', (d, c) => `Two racing stripes in ${nameOf(c.p.set[0])} run down the strap and straight across the dial, picked up by the seconds hand.`, 'The strap and the dial are painted as one object.', 'Stripes across a dial must line up with the strap to a tenth of a millimetre.', (d, c) => solid(d) && { details: withDetails(d, [{ kind: 'stripe', host: 'dial', colour: c.p.set[0], count: 2, angle: 0, x: -3.2 }, ...(strapFree(d) ? [{ kind: 'stripe', host: 'strap', colour: c.p.set[0], count: 2 }] : [])]), secondsTint: c.p.set[0], handTipTint: c.p.set[0] }),
    C('chequered', 'Chequered Flag', 2, 'speed colour heritage', 'A bezel of black and white enamel squares all the way round, and a red seconds hand.', 'The finish line, worn where you can see it.', 'An inlaid bezel is fixed and cannot be turned.', (d) => ({ details: withDetails(d, [{ kind: 'inlay', host: 'bezel', shape: 'square', material: 'enamel', colour: '#111214', colour2: '#f4f3ee', pattern: 'alternate' }]), secondsTint: '#d7261e' })),
    C('pit-lane', 'Pit Lane', 2, 'speed colour heritage sea', 'Powder blue with one orange stripe off-centre, an orange seconds hand, on perforated-look black rubber.', 'Two colours every racing fan recognises without a logo.', 'Powder blue shows dust under the crystal more than a dark dial.', (d) => solid(d) && { dialFinish: 'matte', dialColor: '#9fcbe6', markerColor: 'black', handColor: 'black', secondsTint: '#f2681c', details: withDetails(d, [{ kind: 'stripe', host: 'dial', colour: '#f2681c', count: 1, angle: 0, x: 4 }]), ...(strapFree(d) && { strap: 'rubber', strapColor: '#17181a' }) }),
  ] },
  { id: 'heritage-revival', name: 'Heritage revival', moves: 'fired white enamel with Breguet numerals and blued hands, an onion crown and wire lugs, gilt print on gloss black, a sector dial of the 1930s with small seconds, translucent blue enamel over engine-turning', concepts: [
    C('gilt-engine', 'Gilt Engine', 2, 'heritage craft jewel keepsake', 'Every bridge gilded and polished, a black ring of hours, blued hands, and a star engraved on the rotor.', 'It looks like the inside of an 1890 pocket watch, running on your wrist.', 'Gilding shows every fingerprint, so the movement is assembled in gloves and takes longer.', (d) => !solid(d) && d.bridgeColor !== 'gilt' && { bridgeColor: 'gilt', bridgeTint: '', bridgeFinish: 'polished', chapterRing: 'slim', chapterColor: 'black', handColor: 'blued', handTint: '', details: withDetails(d, [{ kind: 'figure', host: 'rotor', figure: 'star', technique: 'engraved', treatment: 'relief' }]) }),
    C('officer', 'Officer’s Enamel', 3, 'heritage craft jewel keepsake', 'Fired white enamel, Breguet numerals, blued hands, an onion crown and wire lugs: a pocket watch made for a wrist in 1916.', 'Enamel does not fade: it will be this white in two hundred years.', 'Enamel is fired at 800 degrees and cannot be cut for a date.', (d) => solid(d) && { dialFinish: 'enamel', dialArt: 'classic', dialColor: '#f4f1e6', markers: 'breguet', markerColor: 'black', handStyle: 'breguet', handColor: 'blued', crownStyle: 'onion', lugStyle: 'wire', dateWindow: false, lume: 'none' }),
    C('gilt-gloss', 'Gilt on Gloss', 2, 'heritage sea night tool', 'A gloss black dial with every marking in gilt and cream lume, as the first diving watches were printed.', 'The gilt is not printed on: the black is printed round it.', 'Gloss lacquer shows every speck of dust, so more dials are rejected.', (d) => solid(d) && { dialFinish: 'lacquer', dialColor: '#0e0e10', markerColor: 'gilt', handColor: 'gold', lume: 'cream' }),
    C('sector-38', 'Scientific 1938', 2, 'heritage tool arch quiet', 'A two-tone sector dial with a railway track, blued syringe hands and a small seconds dial at 6.', 'It was drawn for doctors and engineers, to be read to the second.', 'Small seconds need a hand-wound movement: it must be wound each morning.', (d) => solid(d) && { dialLayout: 'sector', dialFinish: 'sunburst', dialColor: '#d8d3c6', markers: 'arabic', markerColor: 'black', handStyle: 'syringe', handColor: 'blued', ...(CALIBERS[d.caliber].type !== 'quartz' && !CALIBERS[d.caliber].complications.includes('smallseconds') && d.caseDiameter >= 35 && { caliber: 'peseux-7001', dateWindow: false }) }),
    C('flinque', 'Blue Flinqué', 3, 'heritage jewel craft sea', 'Translucent blue enamel fired over an engine-turned ground, so the pattern shows through like the bed of a stream.', 'Two crafts on one dial, and either can ruin the other.', 'Flinqué enamel takes no date window and many firings.', (d) => solid(d) && { dialFinish: 'enamel', dialArt: 'flinque', dialColor: '#1d4f9e', markers: 'roman', markerColor: 'silver', handStyle: 'leaf', handColor: 'silver', dateWindow: false }),
  ] },
  { id: 'studio-sound', name: 'Studio and sound', moves: 'the grooves of a record with a red label at the centre, the arc of a level meter with its red zone, piano-black lacquer with white keys for hours', concepts: [
    C('long-player', 'Long Player', 2, 'music night colour heritage', 'A black dial cut with the fine grooves of a record, a red label at its centre, and the hands as the arm.', 'The seconds hand sweeps the grooves like a stylus.', 'The grooves are engine-turned and leave no date window.', (d) => solid(d) && { dialFinish: 'lacquer', dialColor: '#0f0f11', markers: 'dots', markerColor: 'white', handColor: 'silver', dateWindow: false, details: withDetails(d, [art(ART.grooves(), 'Record grooves', 'engraving', '#3a3b40', 1), { kind: 'sector', host: 'dial', colour: '#c8202a', from: 0, to: 360, r0: 0, r1: 0.28 }]) }),
    C('vu', 'In the Red', 2, 'music colour heritage speed', 'The arc of a studio level meter across the top of a cream dial, with its last stretch in red.', 'Between 1 and 2 o’clock the hands are, briefly, too loud.', 'The arc is printed over the upper markers, which become dots.', (d) => solid(d) && { dialFinish: 'matte', dialColor: '#efe6cc', markers: 'dots', markerColor: 'black', handColor: 'black', secondsTint: '#c8202a', details: withDetails(d, [{ kind: 'sector', host: 'dial', colour: '#22201c', from: 300, to: 30, r0: 0.62, r1: 0.66 }, { kind: 'sector', host: 'dial', colour: '#c8202a', from: 30, to: 62, r0: 0.6, r1: 0.68 }]) }),
    C('piano', 'Piano Black', 2, 'music jewel night quiet', 'Lacquer polished like a piano lid, with twelve ivory bars for hours and nothing else on the dial.', 'The reflection is the decoration: it shows the room you are in.', 'Piano lacquer is polished for days and shows fingerprints at once.', (d) => solid(d) && { dialFinish: 'lacquer', dialColor: '#09090a', markers: 'batons', markerTint: '#f1ead8', handColor: 'silver', texts: noDialText(d), dateWindow: false }),
  ] },
  { id: 'open-mechanics', name: 'Open mechanics', moves: 'a window onto the beating balance, bridges in a colour (blue, rose, black), the movement turned so the crown sits at 12, engraved bridges, the whole dial removed', concepts: [
    C('open-heart', 'Open Heart', 2, 'craft tool quiet heritage', 'A round window at 9 o’clock onto the balance, so you can watch the thing that keeps the time.', 'The only moving part you can see is the one that matters.', 'The window takes the place of the date, and the movement changes to one built for it.', (d) => solid(d) && CALIBERS[d.caliber].type === 'automatic' && !CALIBERS[d.caliber].complications.includes('openheart') && { caliber: 'tmi-nh38a', dateWindow: false }),
    C('blue-bridges', 'Blue Bridges', 3, 'craft colour night arch', 'The dial removed and the bridges of the movement coloured deep blue, with rhodium wheels between them.', 'The mechanism is the colour scheme.', 'Coloured bridges are coated before assembly, so a service takes longer.', (d) => CALIBERS[d.caliber].type !== 'quartz' && d.bridgeTint !== '#1f3f8f' && { dialFinish: 'skeleton', bridgeStyle: 'openworked', bridgeTint: '#1f3f8f', bridgeFinish: 'polished', chapterRing: 'slim', chapterColor: 'silver', caseback: 'display', dateWindow: false, handColor: 'silver' }),
    C('power-gauge', 'Fuel Gauge', 2, 'tool speed air craft', 'A small gauge on the dial that shows how many hours of running are left in the spring.', 'A complication that is honestly useful every single day.', 'The movement with a gauge is a little thicker and moves the date.', (d) => solid(d) && CALIBERS[d.caliber].type === 'automatic' && !CALIBERS[d.caliber].complications.includes('powerreserve') && { caliber: 'miyota-9130' }),
    C('black-lattice', 'Black Lattice', 2, 'craft night arch tool', 'The bridges blackened and frosted, the ring of hours taken away, white openworked hands: structure and nothing else.', 'With no ring, the hands seem to float over the mechanism.', 'Without a ring of hours the time is read by the angle of the hands alone.', (d) => !solid(d) && { bridgeColor: 'black', bridgeTint: '', bridgeFinish: 'frosted', chapterRing: 'none', handStyle: 'openworked', handColor: 'white' }),
    C('green-engine', 'Racing Green Engine', 2, 'craft speed colour heritage', 'The bridges of the movement in deep racing green, under a gilt ring of hours.', 'A colour from a 1950s engine bay, where nobody expects colour at all.', 'Coloured bridges are coated before assembly, so a service takes longer.', (d) => !solid(d) && { bridgeTint: '#14573d', bridgeFinish: 'polished', chapterRing: 'slim', chapterColor: 'gilt', handColor: 'gold' }),
    C('violet-engine', 'Violet Hour', 2, 'craft colour night jewel', 'Violet bridges, rhodium wheels, and a seconds hand in pale gold.', 'Violet is the one colour the old watch houses never used.', 'A violet coating is thin: it is laid on before the bevels are polished.', (d) => !solid(d) && { bridgeTint: '#5b2a86', bridgeFinish: 'grained', secondsTint: '#e9d9a6', handColor: 'silver', chapterRing: 'slim', chapterColor: 'white' }),
    C('half-ring', 'Upper Arc', 1, 'craft quiet arch heritage', 'The ring of hours cut back to an arc from 10 to 2, leaving the lower half of the movement in the open.', 'You read the top and watch the bottom.', 'Only five hours are marked; the rest are judged by eye.', (d) => !solid(d) && d.chapterRing !== 'arc' && { chapterRing: 'arc', chapterColor: 'black', handStyle: 'openworked' }),
    C('engraved-bridges', 'Graver’s Movement', 2, 'craft heritage keepsake jewel', 'Scrollwork engraved by hand over the bridges themselves, so the decoration is the mechanism.', 'The graver works on parts that must still run to a hundredth of a millimetre.', 'Hand engraving the bridges is the longest job on any watch.', (d) => !solid(d) && d.engravingOn !== 'movement' && { engravingMotif: 'scroll', engravingOn: 'movement' }),
    C('ring-colour', 'Ring of Colour', 1, 'craft colour quiet', (d, c) => `The ring of hours lacquered ${nameOf(c.p.set[0])} round the open movement, and the seconds hand to match.`, 'One band of colour frames the mechanism like a mount round a picture.', 'A lacquered ring is printed after it is cut, one more step.', (d, c) => !solid(d) && { chapterRing: 'full', chapterTint: c.p.set[0], secondsTint: c.p.set[0] }),
    C('engraved-engine', 'Engraved Engine', 3, 'craft heritage jewel keepsake', 'The movement openworked and its bridges engraved in scrolls, gilded, under an arc of hours.', 'Every bridge is signed by the graver, though not in letters.', 'Hand engraving the bridges is the longest job on any watch.', (d) => CALIBERS[d.caliber].type !== 'quartz' && solid(d) && { dialFinish: 'skeleton', bridgeStyle: 'scroll', bridgeColor: 'gilt', bridgeFinish: 'polished', chapterRing: 'arc', chapterColor: 'black', caseback: 'display', dateWindow: false, handColor: 'blued' }),
  ] },
  { id: 'desert', name: 'Desert', moves: 'rock strata across a sand dial, turquoise set into warm metal, a sand ceramic coating, terracotta suede, a dial that shades from dune to dusk', concepts: [
    C('strata', 'Strata', 2, 'alpine arch heritage craft', 'Layers of terracotta lying across the lower half of a sand dial, like a canyon wall in section.', 'It is geology: the oldest layer is at the bottom.', 'The layers are lacquered one colour at a time and cover the date.', (d, c) => solid(d) && { dialFinish: 'matte', dialColor: '#dcc9a3', markerColor: 'black', handColor: 'black', dateWindow: false, details: withDetails(d, [art(ART.strata(c.seed % 6 + 5), 'Rock strata', 'lacquer', '#b5603c', 0.9)]) }),
    C('turquoise', 'Turquoise Trade', 2, 'jewel heritage colour craft', 'Twelve small turquoise cabochons for the hours on a tobacco dial.', 'Blue-green against brown is the oldest colour pairing in jewellery.', 'Turquoise is porous: it deepens in colour as it is worn.', (d) => solid(d) && { dialFinish: 'matte', dialColor: '#4a3122', markers: 'none', handColor: 'gold', details: withDetails(d, [{ kind: 'stones', host: 'markers', material: 'turquoise', cut: 'round', colour: '#2fb6ad', where: 'all', size: 1.5 }]) }),
    C('dune', 'Dune', 3, 'alpine tool quiet arch', 'Case, dial and canvas strap all the colour of sand, the dial shading darker toward its edge.', 'One colour in three materials, each taking the light differently.', 'A sand ceramic coating shows oil from the skin and wants wiping.', (d) => solid(d) && { caseTint: '#b9a682', caseTintKind: 'cerakote', dialFinish: 'gradient', dialColor: '#cdb98f', markerColor: 'black', handColor: 'black', ...(strapFree(d) && { strap: 'canvas', strapColor: '#a8966f' }) }),
  ] },
  { id: 'tailoring', name: 'Tailoring', moves: 'a chalk stripe on navy, selvedge denim with orange thread, a lining that shows only at the cuff, texture instead of colour', concepts: [
    C('chalk-stripe', 'Chalk Stripe', 2, 'heritage quiet arch jewel', 'Navy with a fine chalk stripe running top to bottom, straight through the dial and on down the strap.', 'The stripe on the dial lines up with the one on the strap, like a jacket at the seam.', 'The stripes must be aligned by hand when the dial is fitted.', (d) => solid(d) && { dialFinish: 'matte', dialColor: '#1a2340', markerColor: 'silver', handColor: 'silver', details: withDetails(d, [art(ART.pinstripe(), 'Chalk stripe', 'print', '#c9cfdd', 0.6), ...(strapFree(d) ? [{ kind: 'stripe', host: 'strap', colour: '#c9cfdd', count: 2 }] : [])]), ...(strapFree(d) && { strapColor: '#1a2340' }) }),
    C('selvedge', 'Selvedge', 2, 'craft colour tool heritage', 'An indigo dial and canvas strap, sewn in the orange thread of old work jeans, with a white line at its edge.', 'The detail denim people look for, on a watch.', 'Indigo canvas rubs off a little on a pale cuff at first.', (d) => solid(d) && { dialFinish: 'matte', dialColor: '#22325c', markerColor: 'white', handColor: 'white', secondsTint: '#e8791e', strap: 'canvas', strapColor: '#22325c', stitching: 'contrast', stitchTint: '#e8791e' }),
    C('ink', 'Ink', 2, 'quiet night arch jewel', 'Midnight blue everywhere: a coated case, the dial, the strap, even the hands, told apart only by their finish.', 'One colour, five textures.', 'A blue case coating is a PVD layer: hard, but a deep scratch shows steel.', (d) => solid(d) && { caseTint: '#16213f', caseTintKind: 'pvd', dialFinish: 'sunburst', dialColor: '#16213f', handTint: '#3d5aa8', markerTint: '#3d5aa8', ...(strapFree(d) && { strapColor: '#16213f', stitching: 'tonal' }) }),
  ] },
  { id: 'travel', name: 'Travel', moves: 'the meridians of a globe across the dial, a second time zone on a fourth hand, a bezel half night and half day, home marked in one colour', concepts: [
    C('meridian', 'Meridian', 2, 'air sea heritage arch', 'The lines of a globe, meridians and parallels, drawn fine across a sea-blue dial.', 'The centre of the dial is wherever you are standing.', 'The lines pass through the date, so the window goes.', (d) => solid(d) && { dialFinish: 'sunburst', dialColor: '#1f4b78', markerColor: 'white', handColor: 'white', dateWindow: false, details: withDetails(d, [art(ART.globe(), 'Globe lines', 'print', '#cfe1f2', 0.6)]) }),
    C('home-time', 'Day and Night', 3, 'air speed tool sea', 'A fourth hand for the time at home, read on a bezel that is cream for the day and navy for the night.', 'You see at a glance whether to call home or let them sleep.', 'The second time zone needs its own movement, a little thicker.', (d) => CALIBERS[d.caliber].type === 'automatic' && !CALIBERS[d.caliber].complications.includes('gmt') && d.caseShape === 'round' && { caliber: 'tmi-nh34a', bezel: 'gmt', details: withDetails(d, [{ kind: 'sector', host: 'bezel', colour: '#efe6cf', from: 270, to: 90 }, { kind: 'sector', host: 'bezel', colour: '#1a2a4f', from: 90, to: 270 }]), secondsTint: '#e8791e' }),
    C('departures', 'Departures', 2, 'air arch tool night', 'Matte black with the hours in yellow, the colour and plainness of an airport departure board.', 'It borrows the most legible signage ever designed.', 'Yellow print on black needs a white layer under it to stay yellow.', (d) => solid(d) && { dialFinish: 'matte', dialColor: '#121314', markers: 'arabic', markerTint: '#f2c21a', handColor: 'white', secondsTint: '#f2c21a' }),
  ] },
  { id: 'playful', name: 'Playful', moves: 'a ring of enamel teeth round the case, mismatched colours on purpose, a rainbow of dots on the case side, a strap in a colour the dial does not expect', concepts: [
    C('teeth', 'Tooth Ring', 2, 'colour speed craft', (d, c) => `A ring of enamel teeth set into the side of the case, one ${nameOf(c.p.set[0])}, one white, all the way round.`, 'The decoration is on the one part nobody decorates.', 'Inlays in the case side are cut one seat at a time.', (d, c) => ({ details: withDetails(d, [{ kind: 'inlay', host: 'flank', shape: 'teeth', material: 'enamel', colour: c.p.set[0], colour2: '#f6f5f0', pattern: 'alternate' }]), handTipTint: c.p.set[0] })),
    C('confetti', 'Confetti Side', 2, 'colour keepsake jewel', 'A rainbow of enamel dots round the side of the case, and a quiet face that gives nothing away.', 'Sober from the front, a party from the side.', 'Each dot is its own enamel colour, fired separately.', (d, c) => ({ details: withDetails(d, [{ kind: 'inlay', host: 'flank', shape: 'dot', material: 'enamel', pattern: 'rainbow', colour: c.p.set[0] }]) })),
    C('odd-strap', 'Wrong Strap', 1, 'colour quiet speed', (d, c) => `Your watch on a strap in ${nameOf(c.clash)}, the colour your dial least expects, with the seconds hand to match.`, 'A deliberate clash looks more considered than a match.', 'A bright strap dates faster than the watch; it is the cheapest part to change.', (d, c) => strapFree(d) && { strapColor: c.clash, secondsTint: c.clash, ...(leather(d) && { stitching: 'tonal' }) }),
    C('two-metals', 'Two Metals', 2, 'heritage jewel colour', 'A gold-toned bezel and crown on the case, gilt hands, and gold studs set into the lugs.', 'Two-tone done in details rather than in slabs.', 'Gold tone on steel is a coating: it can wear at the bezel edge in years.', (d) => !/gold|bronze/.test(d.caseMaterial) && d.coating === 'none' && { bezelTint: GOLD, crownTint: GOLD, handColor: 'gold', handTint: '', details: withDetails(d, [{ kind: 'inlay', host: 'lugs', shape: 'stud', material: 'gold', colour: GOLD }]) }),
    C('emblem', 'The Emblem', 2, 'keepsake craft heritage', (d, c) => `${FIGURES[c.figure].name.split(',')[0]} engraved across the whole dial, tone on tone so the hours stay easy to read, and again, small, at 12.`, 'The figure is the dial, not a picture placed on it.', 'A figure across the dial takes the place of the date window.', (d, c) => solid(d) && { dateWindow: false, details: withDetails(d, [{ kind: 'figure', host: 'dial', figure: c.figure, technique: 'engraved', treatment: 'relief', size: 24 }, { kind: 'figure', host: 'markers', figure: c.figure, where: 'twelve', technique: 'applied', treatment: 'relief' }]) }),
  ] },
  { id: 'night-instrument', name: 'After dark', moves: 'all black with one line of colour, a dial that is one thing by day and another at night, lume in a colour, black ceramic-coated case', concepts: [
    C('night-works', 'Works in the Dark', 2, 'night tool air', 'Bridges blackened to a shadow under a black ring of hours, with hands and numerals that glow ice blue.', 'By day you see the mechanism; at night only the time.', 'Black bridges show every speck of dust, so the movement is cased in a clean room.', (d) => !solid(d) && { bridgeColor: 'black', bridgeTint: '', bridgeFinish: 'frosted', chapterRing: 'full', chapterColor: 'black', lumeTint: '#8fd9ff', handLumeTint: '#8fd9ff', handColor: 'white', handTint: '' }),
    C('black-rose', 'Black Outside, Rose Inside', 3, 'night arch jewel tool', 'A black-coated case round rose-gilt bridges and rose hands, on a black strap.', 'All the warmth is inside the watch; the outside gives nothing away.', 'A black coating shows a bright line if the case meets a door frame.', (d) => !solid(d) && d.coating !== 'dlc-black' && !/gold|bronze|ceramic|carbon/.test(d.caseMaterial) && { coating: 'dlc-black', bridgeColor: 'rose', bridgeTint: '', bridgeFinish: 'polished', handColor: 'gold', chapterRing: 'slim', chapterColor: 'black', strapColor: '#1b1b1d' }),
    C('night-signal', 'Night Signal', 3, 'night tool speed colour', (d, c) => `All black, with one neon line: a black-coated case, ${nameOf(c.p.set[0])} lume on hands and markers, and a single stripe of it down the strap.`, 'One colour means more when everything else is black.', 'A black ceramic coating is hard, but a chip shows bright metal.', (d, c) => ({ caseTint: '#17181b', caseTintKind: 'cerakote', ...(solid(d) && { dialColor: INK, dialFinish: 'matte' }), lume: 'c3', lumeTint: c.p.set[0], handLumeTint: c.p.set[0], secondsTint: c.p.set[0], ...(strapFree(d) && { strapColor: '#141416' }), details: withDetails(d, strapFree(d) ? [{ kind: 'stripe', host: 'strap', colour: c.p.set[0], count: 1 }] : []) })),
    C('eclipse', 'Eclipse', 2, 'night arch quiet jewel', 'A black dial with a single thin ring of gold near its edge, like the sun behind the moon.', 'One line, and the whole dial becomes an event.', 'The ring is gilt lacquer and crosses the date, so the window goes.', (d) => solid(d) && { dialFinish: 'lacquer', dialColor: '#08080a', markers: 'none', handColor: 'gold', dateWindow: false, details: withDetails(d, [{ kind: 'sector', host: 'dial', colour: GOLD, from: 0, to: 360, r0: 0.84, r1: 0.88 }, { kind: 'sector', host: 'dial', colour: '#f3e6b0', from: 28, to: 46, r0: 0.82, r1: 0.9 }]) }),
    C('moonlit', 'Moonlit', 2, 'night keepsake jewel sea', 'A midnight dial fading to black, with a small silver moon standing at 12 and pale blue lume.', 'The moon is the only hour that is named.', 'The applied moon replaces the marker at 12.', (d) => solid(d) && { dialFinish: 'gradient', dialColor: '#1a2a55', markerColor: 'silver', handColor: 'silver', lume: 'bgw9', details: withDetails(d, [{ kind: 'figure', host: 'markers', figure: 'moon', where: 'twelve', technique: 'applied', treatment: 'relief', colour: '#e6e9ee' }]) }),
  ] },
];
const CONCEPTS = DIRECTIONS.flatMap((dir) => dir.concepts.map((c) => ({ ...c, lens: dir.id, lensName: dir.name })));
/** The directions as the model reads them: one line each, with the moves. */
export const directionsText = () => DIRECTIONS.map((d) => `${d.name}: ${d.moves}.`).join('\n');
/** The direction for a round of ideas: they rotate, so asking again brings another lens. */
export const directionFor = (round = 0, start = 0) => DIRECTIONS[(((Math.trunc(start) + Math.trunc(round) * 2) % DIRECTIONS.length) + DIRECTIONS.length) % DIRECTIONS.length];

// ---------- how far an idea is from the watch on screen, and from the other two ----------
const ELEMENT = {
  dialFinish: 'dial construction', dialArt: 'dial construction', dialLayout: 'dial construction', dialTurn: 'layout', crownPosition: 'layout', crownTop: 'layout',
  dialColor: 'colour', caseMaterial: 'material', coating: 'material', caseFinish: 'material', caseTint: 'material', caseShape: 'form', bezel: 'form', lugStyle: 'form', crystalShape: 'form',
  crownStyle: 'form', crownSize: 'form', crownGuards: 'form', strap: 'strap', strapColor: 'strap', stitching: 'strap', stitchTint: 'strap', liningTint: 'hidden', rotorTint: 'hidden', movementDecor: 'hidden',
  gem: 'stones', gemSetting: 'stones', engravingMotif: 'engraving', engravingOn: 'engraving', texts: 'text', caliber: 'mechanics', markers: 'hours', handStyle: 'hands',
  lumeDial: 'light', lumeTint: 'light', handLumeTint: 'light', bridgeStyle: 'bridges', bridgeTint: 'bridges', bridgeColor: 'bridges', bridgeFinish: 'bridges', chapterRing: 'ring of hours', chapterColor: 'ring of hours', chapterTint: 'ring of hours', subdials: 'mechanics',
};
const RARE = (b, a) => [
  a.dialFinish !== b.dialFinish && ['stone', 'meteorite', 'mop', 'marquetry', 'enamel', 'skeleton'].includes(a.dialFinish), a.dialTurn !== b.dialTurn, a.dialTurn !== b.dialTurn, a.crownPosition !== b.crownPosition,
  a.lumeDial !== b.lumeDial && a.lumeDial === 'full', a.texts !== b.texts, a.caseTint !== b.caseTint && Boolean(a.caseTint), a.caseMaterial !== b.caseMaterial && /carbon|ceramic|bronze/.test(a.caseMaterial),
  a.liningTint !== b.liningTint || a.rotorTint !== b.rotorTint, a.bridgeTint !== b.bridgeTint && Boolean(a.bridgeTint), a.bridgeColor !== b.bridgeColor && a.bridgeColor !== 'rhodium', a.chapterRing !== b.chapterRing && ['arc', 'none'].includes(a.chapterRing), a.engravingOn !== b.engravingOn && a.engravingOn === 'movement', (a.lumeTint !== b.lumeTint && Boolean(a.lumeTint)), a.caliber !== b.caliber && CALIBERS[a.caliber]?.complications.some((x) => !CALIBERS[b.caliber]?.complications.includes(x)),
].filter(Boolean).length;
const tokens = (list) => list.map((m) => `${m.kind}:${m.host}${m.kind === 'art' ? `:${m.subject}` : m.kind === 'figure' ? `:${m.figure}` : ''}`);
/** What differs between two designs, as a set of words: fields, and each new placed detail by kind and host. */
export function differences(before, after) {
  const b = normalize(before), a = normalize(after);
  const out = Object.keys(a).filter((k) => k !== 'details' && k !== 'customWork' && a[k] !== b[k]);
  const was = tokens(readDetails(b.details)), now = tokens(readDetails(a.details));
  for (const t of now) if (!was.includes(t)) out.push(`+${t}`);
  for (const t of was) if (!now.includes(t)) out.push(`-${t}`);
  return out;
}
/**
 * How much of a step an idea is from the watch on screen, 0 to 100: how many kinds of thing it combines (a dial construction
 * with a hidden detail and a strap is three), whether it uses something rare, and how much it changes. A recolour scores low.
 */
export function wowOf(before, after) {
  const b = normalize(before), a = normalize(after), diff = differences(b, a);
  if (!diff.length) return { score: 0, elements: [], changed: 0 };
  const elements = new Set();
  for (const k of diff) {
    if (k.startsWith('+')) { const [kind, host] = k.slice(1).split(':'); elements.add(host === 'back' || host === 'rotor' || host === 'crown' || host === 'lugs' ? 'hidden' : kind === 'stones' ? 'stones' : kind === 'figure' ? 'engraving' : kind === 'inlay' ? 'inlay' : 'artwork'); } else if (!k.startsWith('-')) elements.add(ELEMENT[k] ?? (TINT_FIELDS.includes(k) ? 'colour' : 'detail'));
  }
  elements.delete('detail');
  const placed = diff.filter((k) => k.startsWith('+')).length, rare = Math.min(3, RARE(b, a) + (diff.some((k) => k.startsWith('+art')) ? 1 : 0));
  const onlyColour = [...elements].every((e) => e === 'colour' || e === 'strap');
  const score = Math.round(Math.min(100, elements.size * 11 + Math.min(diff.length, 9) * 3 + placed * 7 + rare * 12) * (onlyColour ? 0.5 : 1));
  return { score, elements: [...elements], changed: diff.length, diff };
}
/** How unlike two ideas are, 0 (the same changes) to 1 (nothing in common), measured on what each changes about the same watch. */
export function apart(base, one, two) {
  const a = new Set(differences(base, one)), b = new Set(differences(base, two));
  const both = [...a].filter((k) => b.has(k) && normalize(one)[k] === normalize(two)[k] || (k.startsWith('+') && b.has(k))).length, all = new Set([...a, ...b]).size;
  return all ? 1 - both / all : 0;
}
// the same measure for ideas already made on one watch: their differences are known and their designs are in the engine's own form
const apartMade = (one, two) => {
  const b = new Set(two.diff), both = one.diff.filter((k) => b.has(k) && (k.startsWith('+') || one.design[k] === two.design[k])).length, all = new Set([...one.diff, ...two.diff]).size;
  return all ? 1 - both / all : 0;
};
const MADE = new Map(); // the concepts made on a watch, kept for the rounds that follow on the same watch
export const WOW_MIN = { similar: 14, open: 34, bolder: 44, surprise: 40 };
const BAD_TEXT = /undefined|NaN|\[object|null\b/;
const okText = (...texts) => texts.every((t) => typeof t === 'string' && t.trim().length > 3 && !BAD_TEXT.test(t));

/** One concept made on this watch: checked by the engine, with the one consequence of making it. Null when it cannot be built or adds nothing. */
function build(concept, d, ctx) {
  let patch;
  try { patch = concept.make(d, ctx); } catch { return null; }
  if (!patch) return null;
  const wanted = normalize({ ...d, ...patch }), fixed = autofix(wanted);
  if (validate(fixed.design).some((i) => i.level === 'error')) return null;
  // the idea itself must survive the engine: an idea whose point was corrected away is not offered
  const keys = Object.keys(patch).filter((k) => wanted[k] !== d[k]), kept = keys.filter((k) => fixed.design[k] === wanted[k]);
  if (!keys.length || kept.length < Math.ceil(keys.length * 0.75) || JSON.stringify(fixed.design) === JSON.stringify(d)) return null;
  const story = say(concept.story, d, ctx), special = say(concept.special, d, ctx);
  const moved = fixed.applied[0]?.message;
  const cost = moved && okText(moved) ? `${concept.cost} The engine also had to move one thing: ${moved}` : concept.cost;
  if (!okText(concept.name, story, special, cost)) return null;
  const wow = wowOf(d, fixed.design);
  return { id: concept.id, lens: concept.lens, lensName: concept.lensName, w: concept.w, tags: concept.tags, name: concept.name, story, special, cost, concept: `${story} ${special}`, patch, design: fixed.design, adjusted: fixed.applied.map((a) => a.message), wow: wow.score, elements: wow.elements, diff: wow.diff };
}

/**
 * A round of three ideas for this watch.
 * @param {object} design the watch on screen
 * @param {{words?:string, mode?:'open'|'similar'|'bolder'|'surprise', shown?:string[], round?:number, start?:number, n?:number, avoid?:object[]}} options
 *   `words`: everything the client has said (for who they seem to be); `shown`: ids already shown in this conversation;
 *   `round`: which round this is (the direction rotates with it); `start`: where this conversation's rotation began; `avoid`: designs already on the table.
 * @returns {{ideas:object[], direction:{id:string,name:string}, hero:number, bland:boolean}} `hero`: the index of the idea with the highest wow score
 */
export function ideaRound(design, { words = '', mode = 'open', shown = [], round = 0, start = null, n = 3, avoid = [] } = {}) {
  const d = normalize(design), traits = traitsOf(d, words), tagsOf = traits.map((t) => t.tag);
  const begin = start ?? hash(`${d.purpose}${d.caseMaterial}${d.caseShape}`) % DIRECTIONS.length;
  const said = figureIn(String(words)), own = hash(`${String(words).toLowerCase().slice(0, 400)}${d.dialColor}${d.caseMaterial}`), seed = hash(`${own}${round}`);
  const p = paletteFor(d, own, 1);
  const [h, s, l] = toHsl(d.dialColor ?? '#1c3a63');
  const ctx = { seed, p, words, figure: said?.exact ? said.id : (TRAIT_FIGS[tagsOf.find((t) => TRAIT_FIGS[t])] ?? FIGS)[own % (TRAIT_FIGS[tagsOf.find((t) => TRAIT_FIGS[t])] ?? FIGS).length], clash: fromHsl([(h + 150 + (own % 3) * 30) % 360, Math.max(0.6, s), Math.min(0.55, Math.max(0.42, l))]) };
  const seen = new Set(shown), table = [d, ...avoid.map((x) => normalize(x))].map((x) => JSON.stringify(x));
  const weight = (c) => (mode === 'similar' ? c.w === 1 : mode === 'bolder' ? c.w >= 2 : true);
  // every concept made on this watch, once: a round only chooses among them (each copy is the round's own, so a round can mark its surprise)
  const key = `${own}|${JSON.stringify(d)}|${String(words).slice(0, 400)}`;
  if (!MADE.has(key)) { if (MADE.size >= 6) MADE.delete(MADE.keys().next().value); MADE.set(key, CONCEPTS.map((c) => build(c, d, ctx)).filter(Boolean).map((o) => ({ ...o, sign: JSON.stringify(o.design) }))); }
  const all = MADE.get(key).filter((o) => !table.includes(o.sign)).map((o) => ({ ...o }));
  let made = all.filter((o) => !seen.has(o.id) && weight(o) && o.wow >= WOW_MIN[mode] * 0.6);
  // when the quiet ones (or the bold ones) have all been shown, the nearest of the rest come in before anything is repeated
  if (made.length < n * 2) made = [...made, ...all.filter((o) => !seen.has(o.id) && !made.includes(o)).sort((a, b) => (mode === 'similar' ? a.wow - b.wow : b.wow - a.wow)).slice(0, n * 3)];
  // everything has been shown once: the ones shown longest ago come round again
  if (made.length < n) made = [...made, ...shown.map((id) => all.find((o) => o.id === id)).filter((o) => o && !made.includes(o))];
  const fit = (o) => traits.reduce((sum, t, i) => sum + (o.tags.includes(t.tag) ? (t.tag === 'quiet' ? 0.5 : i === 0 ? 5 : i === 1 ? 2 : 1) : 0), 0);
  const reasonFor = (o, used) => { const t = traits.find((x) => o.tags.includes(x.tag) && !used.includes(x.say)) ?? traits.find((x) => o.tags.includes(x.tag)) ?? traits.at(-1); used.push(t.say); return `You did not ask for this, but ${t.say}, and ${LINK[t.tag] ?? LINK.quiet}.`; };
  const far = (o, picked) => picked.every((x) => x.id !== o.id && x.name !== o.name && apartMade(o, x) >= 0.5);
  let best = null;
  for (let attempt = 0; attempt < 10; attempt++) {
    const at = (i) => DIRECTIONS[(begin + round * 2 + attempt * 3 + i) % DIRECTIONS.length].id;
    const picked = [], usedTraits = [];
    const fresh = (x) => traits.some((t) => t.tag !== 'quiet' && x.tags.includes(t.tag) && !usedTraits.includes(t.say)) ? 14 : 0;
    const take = (pool, rank) => { const o = pool.filter((x) => far(x, picked)).sort((a, b) => rank(b) - rank(a) || a.id.localeCompare(b.id))[0]; if (o) picked.push(o); return o; };
    const jitter = (o) => (hash(`${o.id}${seed}${attempt}`) % 13);
    if (mode !== 'surprise') {
      // one from this round's direction, one from the next; when a direction has nothing for this watch, the nearest one that has
      for (let i = 0; i < n - 1; i++) for (let step = 0; step < DIRECTIONS.length && picked.length <= i; step++) take(made.filter((o) => o.lens === at(i + step * 2) && !picked.some((x) => x.lens === o.lens)), (o) => o.wow * 0.5 + fit(o) * 8 + jitter(o) * 3);
    }
    // the idea they did not ask for: from another direction, fitting who they seem to be, as far from the other two as it can be
    while (picked.length < n) {
      const open = made.filter((x) => !picked.some((y) => y.lens === x.lens) && (mode === 'surprise' || !picked.some((y) => y.elements.join() === x.elements.join())));
      const telling = open.filter((x) => traits.some((t) => t.tag !== 'quiet' && x.tags.includes(t.tag)) && x.wow >= WOW_MIN[mode] && far(x, picked));
      const o = take(telling.length ? telling : open, (x) => (x.wow >= WOW_MIN[mode] ? 60 : 0) + fit(x) * 22 + fresh(x) + x.wow * 0.15 + jitter(x) * 2.5)
        ?? take(made, (x) => x.wow + jitter(x));
      if (!o) break;
      o.surprise = true; o.reason = reasonFor(o, usedTraits);
    }
    if (!picked.length) continue;
    const low = Math.min(...picked.map((o) => o.wow)), combined = picked.some((o) => o.elements.length >= 2);
    const total = picked.reduce((sum, o) => sum + o.wow, 0) + (picked.length === n ? 200 : 0) + (combined ? 40 : 0) + (low >= WOW_MIN[mode] ? 100 : 0);
    if (!best || total > best.total) best = { picked, total, ok: picked.length === n && combined && low >= WOW_MIN[mode], lens: at(0) };
    if (best.ok && best.picked === picked) break;
  }
  const ideas = (best?.picked ?? []).map(({ w, tags, diff, sign, ...o }) => o);
  const hero = ideas.reduce((at, o, i) => (o.wow > ideas[at].wow || (o.wow === ideas[at].wow && o.surprise) ? i : at), 0);
  const lead = (best?.picked ?? []).find((o) => !o.surprise) ?? best?.picked?.[0];
  const dir = DIRECTIONS.find((x) => x.id === (lead?.lens ?? DIRECTIONS[begin].id));
  return { ideas, direction: { id: dir.id, name: dir.name }, hero: ideas.length ? hero : -1, bland: !best?.ok, start: begin };
}

/**
 * A touch of wild colour on this very watch, stronger at each level (1 to 3): what "a wild touch of colours", "more colours" and "bolder" add.
 * Returns { patch, said }: `said` names what was coloured, in plain words.
 */
export function splash(d, level = 1, seed = 0) {
  const p = paletteFor(d, seed, 1), has = (test) => readDetails(d.details).some(test);
  const extra = [], said = [];
  const patch = { secondsTint: p.set[0], crownTint: p.set[1], handTipTint: p.set[2] };
  said.push('the seconds hand, the crown and the hand tips each in a different colour');
  if (!has((m) => m.host === 'markers')) { extra.push({ kind: 'inlay', host: 'markers', shape: 'bar', material: 'enamel', pattern: 'rainbow', colour: p.set[0], size: 1.5 }); said.push('every hour marker in its own colour'); }
  if (strapFree(d) && leather(d)) { patch.stitchTint = p.set[0]; patch.stitching = 'contrast'; }
  if (level >= 2) {
    if (!has((m) => m.host === 'bezel')) { extra.push(...p.set.slice(0, 4).map((c, i) => ({ kind: 'sector', host: 'bezel', colour: c, from: i * 90, to: i * 90 + 90 }))); said.push('the bezel in four coloured quarters'); }
    if (strapFree(d) && !has((m) => m.host === 'strap')) { extra.push({ kind: 'stripe', host: 'strap', colour: p.set[0], count: 2 }); said.push('two stripes down the strap'); }
  }
  if (level >= 3) {
    if (!has((m) => m.host === 'flank')) { extra.push({ kind: 'inlay', host: 'flank', shape: 'dot', material: 'enamel', pattern: 'rainbow', colour: p.set[0] }); said.push('a rainbow of enamel dots around the case side'); }
    if (d.dialFinish !== 'skeleton' && !has((m) => m.kind === 'sector' && m.host === 'dial')) { extra.push({ kind: 'sector', host: 'dial', colour: p.set[3] ?? p.set[0], from: 210, to: 300 }); said.push('one bold colour field on the dial'); }
    patch.pusherTint = p.set[2]; patch.buckleTint = p.set[1];
  }
  if (extra.length) patch.details = withDetails(d, extra);
  return { patch, said };
}
/** How much free colour and decoration a watch already carries: 0 none, up to 3. */
export const flairOf = (d) => Math.min(3, Math.floor((TINT_FIELDS.filter((k) => d[k]).length + readDetails(d.details).length * 2) / 4));

/**
 * Ideas for this watch: `n` of them, each a different concept, as { id, name, concept, story, special, cost, patch }.
 * `bold` 0 for a first sketch, 1 and up for "bolder". `skip` holds the ids already shown, so asking again brings new ones.
 */
export function ideasFor(d, { words = '', n = 3, bold = 0, seed = hash(words), skip = [] } = {}) {
  const base = normalize(d), out = [], shown = [...skip];
  for (let round = 0; out.length < n && round < 12; round++) {
    const made = ideaRound(base, { words, mode: bold >= 1 ? 'bolder' : 'open', shown, round, start: seed % DIRECTIONS.length, n: Math.min(3, n - out.length), avoid: out.map((o) => o.design) });
    if (!made.ideas.length) break;
    for (const o of made.ideas) { out.push(o); shown.push(o.id); }
  }
  return out.slice(0, n);
}

/** Three quiet ideas that keep the character of the watch: each changes one thing, and one of them is hidden from everyone but the wearer. */
export function subtleIdeas(d, seed = 0, shown = []) {
  const made = ideaRound(d, { mode: 'similar', shown, round: Math.abs(Math.trunc(seed)) % 7, start: Math.abs(Math.trunc(seed)) % DIRECTIONS.length });
  return made.ideas;
}

/**
 * A model's round of ideas, checked the way our own are: each option gets its wow score; an option that repeats a name already
 * shown, repeats the watch, sits too close to another or is only a recolour is replaced by a concept made here; `hero` is the
 * index of the one with the highest score. `options` are { name, story, design, ... } with engine-checked designs.
 * @returns {{options:object[], hero:number, replaced:number}}
 */
export function judgeRound(options, base, { words = '', shownNames = [], shownIds = [], round = 0, mode = 'open', replace = true } = {}) {
  const d = normalize(base), names = new Set(shownNames.map((t) => String(t).toLowerCase().trim()));
  const kept = [], weak = [];
  options.forEach((o, i) => {
    const wow = wowOf(d, o.design), name = String(o.name ?? '').toLowerCase().trim();
    const bland = replace && (wow.score < WOW_MIN[mode] * 0.6 || names.has(name) || kept.some((k) => String(k.name ?? '').toLowerCase().trim() === name || apart(d, k.design, o.design) < 0.34) || !okText(o.name, o.story || o.concept || ''));
    (bland ? weak : kept).push({ ...o, wow: wow.score, at: i });
  });
  let replaced = 0;
  if (replace && weak.length) {
    const fresh = ideaRound(d, { words, mode: mode === 'similar' ? 'similar' : 'surprise', shown: shownIds, round, avoid: kept.map((k) => k.design) }).ideas.filter((o) => !names.has(o.name.toLowerCase()));
    for (const w of weak) { const o = fresh.shift(); if (o) { kept.push({ ...o, at: w.at, engine: true }); replaced++; } }
  }
  kept.sort((a, b) => a.at - b.at);
  const out = kept.map(({ at, ...o }) => o);
  const hero = out.reduce((best, o, i) => (o.wow > out[best].wow || (o.wow === out[best].wow && o.surprise && !out[best].surprise) ? i : best), 0);
  return { options: out, hero: out.length ? hero : -1, replaced };
}
export { hash as seedOf, rainbow as _rainbow, lighter as _lighter, darker as _darker, mixHex as _mixHex };
