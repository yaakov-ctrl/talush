// Hour numerals: ONE rule (hourmarks.js) says where each numeral stands and how tall it is, on every dial shape,
// with small dials, the date window, the inner frame and the minute ring taken into account. The drawing and the
// 3D model both read it, so they cannot disagree. The sweep below runs every gallery watch in every numeral style
// on every case shape and holds the drawing's SVG and the built 3D scene to it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalize, derive, autofix } from '../public/js/engine.js';
import { DEFAULT_DESIGN, SHAPES } from '../public/js/catalog.js';
import { INSPIRATION, inspirationDesign } from '../public/js/inspiration.js';
import { hourLayout, layoutFaults, dialObstacles, insideDial, markCorners, numeralPaint, paintClass, NUMERAL_STYLES, CAP } from '../public/js/hourmarks.js';
import { traceOutline } from '../public/js/outline.js';
import { renderTop } from '../public/js/render.js';

// a stand-in for the browser's canvas, so the 3D model can be built and read without a screen
const fakeContext = () => new Proxy({}, { get: (t, k) => {
  if (k === 'getImageData' || k === 'createImageData') return (...a) => { const [w, h] = a.slice(-2); return { data: new Uint8ClampedArray(Math.max(4, w * h * 4)), width: w, height: h }; };
  if (k === 'measureText') return (s) => ({ width: String(s).length * 10, actualBoundingBoxAscent: 10, actualBoundingBoxDescent: 2, actualBoundingBoxLeft: 0, actualBoundingBoxRight: String(s).length * 10 });
  if (/^create(Linear|Radial|Conic)Gradient$|^createPattern$/.test(String(k))) return () => ({ addColorStop() {} });
  return k in t ? t[k] : () => {};
}, set: (t, k, v) => { t[k] = v; return true; } });
globalThis.document ??= { createElement: () => ({ width: 1, height: 1, style: {}, getContext: fakeContext, addEventListener() {} }), fonts: { check: () => true, ready: Promise.resolve() } };
globalThis.Image ??= class { addEventListener() {} };
globalThis.Path2D ??= class { addPath() {} moveTo() {} lineTo() {} bezierCurveTo() {} quadraticCurveTo() {} arc() {} closePath() {} rect() {} ellipse() {} };
const R3 = await import('../public/js/render3d.js');

const near = (p, q, by = 0.02) => Math.abs(p - q) <= by;
/** The numerals the drawing really prints: one entry per hour, from the SVG itself. */
function drawnHours(svg) {
  const seen = new Map();
  for (const m of svg.matchAll(/<text ([^>]*data-hour="(\d+)"[^>]*)>/g)) {
    const at = (name) => Number(m[1].match(new RegExp(`(?:^| )${name}="(-?[\\d.]+)"`))?.[1]);
    const turn = m[1].match(/rotate\((-?[\d.]+)/);
    if (m[1].includes('opacity="0.18"')) continue; // the soft shadow under a raised numeral
    seen.set(Number(m[2]), { hour: Number(m[2]), x: at('x'), y: at('y'), size: at('font-size'), turn: turn ? Number(turn[1]) : 0, paint: m[1].match(/data-paint="(#[0-9a-f]{6})"/)?.[1], metal: m[1].includes('data-metal="1"') });
  }
  // Breguet figures are drawn as strokes: the group says its hour, its height and its place
  for (const m of svg.matchAll(/<g data-hour="(\d+)" data-cap="([\d.]+)" data-at="(-?[\d.]+) (-?[\d.]+)" data-paint="(#[0-9a-f]{6})" data-metal="(\d)"/g)) seen.set(Number(m[1]), { hour: Number(m[1]), x: Number(m[3]), y: Number(m[4]), size: Number(m[2]) / CAP, turn: 0, paint: m[5], metal: m[6] === '1' });
  return [...seen.values()];
}
/** Every check on one watch: the rule itself, the drawing, and the built 3D model. Returns the faults found. */
function faultsOf(d, { scene = true } = {}) {
  const x = derive(d), L = hourLayout(d, x), out = layoutFaults(d, x, L).map((f) => `rule: ${f}`);
  if (new Set(L.marks.map((m) => m.cap)).size > 1) out.push('rule: numerals of different heights');
  // the drawing
  const drawn = drawnHours(renderTop(d));
  if (new Set(drawn.map((m) => `${m.paint} ${m.metal}`)).size > 1 || drawn.some((m) => !m.paint)) out.push('2D: numerals of different colours, or one with no colour');
  if (new Set(drawn.map((m) => m.size)).size > 1) out.push(`2D: numerals of different sizes (${[...new Set(drawn.map((m) => m.size))].join(', ')})`);
  for (const m of drawn) {
    const want = L.marks.find((q) => q.hour === m.hour);
    if (!want) { out.push(`2D: ${m.hour} is drawn where the rule leaves it out`); continue; }
    if (!near(m.size * CAP, L.cap, 0.03)) out.push(`2D: ${m.hour} is ${m.size * CAP} mm tall, the rule says ${L.cap}`);
    const box = { ...want, x: m.x, y: want.turn ? m.y : m.y }; // (a turned Roman numeral is turned about its own middle)
    if (!want.turn && !(near(m.x, want.x, 0.03) && near(m.y, want.y, 0.03))) out.push(`2D: ${m.hour} stands at ${m.x}, ${m.y}, the rule says ${want.x}, ${want.y}`);
    for (const [px, py] of markCorners(want.turn ? want : box)) if (!insideDial(L.shape, L.a, L.b, px, py, -0.05)) { out.push(`2D: ${m.hour} leaves the dial`); break; }
  }
  // the 3D model: the numerals as they stand in the built scene
  if (scene) {
    const built = R3.hourCensus(d).hours;
    if (new Set(built.map((m) => m.cap)).size > 1) out.push('3D: numerals of different heights');
    if (built.some((m) => !near(m.scale, 1, 1e-6))) out.push('3D: a numeral is squeezed');
    for (const m of built) {
      const want = drawn.find((q) => q.hour === m.hour), rule = L.marks.find((q) => q.hour === m.hour);
      if (!want || !rule) { out.push(`3D: ${m.hour} is built but not drawn`); continue; }
      if (!near(m.cap, want.size * CAP, 0.03)) out.push(`3D: ${m.hour} is ${m.cap} mm tall, the drawing has ${want.size * CAP}`);
      if (!(near(m.x, rule.x, 0.03) && near(m.y, rule.y, 0.03))) out.push(`3D: ${m.hour} stands at ${m.x}, ${m.y}, the drawing has ${rule.x}, ${rule.y}`);
      // colour: the same paint and the same make (applied metal or print) as the drawing, and the material really built is that colour to the eye
      if (m.paint !== want.paint || m.metal !== want.metal) out.push(`3D: ${m.hour} is ${m.metal ? 'metal' : 'printed'} ${m.paint}, the drawing has ${want.metal ? 'metal' : 'printed'} ${want.paint}`);
      else if (paintClass(m.shown) !== paintClass(want.paint) && !['light mid', 'mid light'].includes(`${paintClass(m.shown)} ${paintClass(want.paint)}`)) out.push(`3D: ${m.hour} is built ${m.shown} (${paintClass(m.shown)}), the drawing paints ${want.paint} (${paintClass(want.paint)})`);
    }
    if (built.length !== drawn.length) out.push(`3D: ${built.length} numerals built, ${drawn.length} drawn`);
  }
  return out;
}

test('the sweep: every gallery watch, in every numeral style, on every case shape: one height, nothing overlapping, nothing off the dial, drawing and 3D model agree', () => {
  assert.ok(INSPIRATION.length >= 50);
  let n = 0;
  const bad = [];
  for (const [i, it] of INSPIRATION.entries()) for (const markers of NUMERAL_STYLES) for (const caseShape of Object.keys(SHAPES)) {
    const d = autofix(normalize({ ...inspirationDesign(it), markers, caseShape })).design;
    if (d.markers !== markers || d.caseShape !== caseShape || d.dialFinish === 'skeleton') continue;
    n += 1;
    // the rule and the drawing on every one; the 3D model is built for a third of them (every watch in every shape, the style rotating), which keeps the sweep fast
    const f = faultsOf(d, { scene: process.env.HOUR_SWEEP === 'all' || (i + NUMERAL_STYLES.indexOf(markers)) % 3 === 0 }); // HOUR_SWEEP=all builds the 3D model for every one
    if (f.length) bad.push(`${it.id} / ${markers} / ${caseShape}: ${f.slice(0, 3).join('; ')}`);
  }
  assert.ok(n >= 1000, `${n} combinations`);
  assert.deepEqual(bad.slice(0, 12), [], `${bad.length} of ${n} combinations have a fault`);
});

test('with small dials, a date window, a moon and an inner frame in the way: the numerals still share one height, and one that has no room is left out whole', () => {
  const lists = ['', JSON.stringify([{ shows: 'minutes30', at: 3 }, { shows: 'hours12', at: 6 }, { shows: 'seconds', at: 9 }]), JSON.stringify([{ shows: 'seconds', at: 6 }]), JSON.stringify([{ shows: 'day', at: 12 }, { shows: 'seconds', at: 6 }]),
    JSON.stringify([{ shows: 'seconds', at: 2 }, { shows: 'minutes30', at: 5 }, { shows: 'hours24', at: 10 }]), JSON.stringify([{ shows: 'minutes30', at: 3, size: 12 }, { shows: 'seconds', at: 9, size: 12 }])];
  let n = 0;
  for (const caliber of ['sellita-sw510', 'sellita-sw510-bh', 'eta-7753', 'sellita-sw260-1', 'sellita-sw280-1', 'miyota-9130', 'sellita-sw200-1']) for (const subdials of lists) for (const markers of NUMERAL_STYLES) for (const caseShape of Object.keys(SHAPES)) for (const dialArt of ['none', 'guilloche-hobnail']) {
    const d = autofix(normalize({ ...DEFAULT_DESIGN, caliber, subdials, markers, caseShape, ...(dialArt !== 'none' && { dialFinish: 'guilloche', dialArt }) })).design;
    if (d.markers !== markers || d.caseShape !== caseShape) continue;
    n += 1;
    const f = faultsOf(d, { scene: n % 7 === 0 });
    assert.deepEqual(f, [], `${caliber} / ${subdials || 'own'} / ${markers} / ${caseShape} / ${dialArt}`);
    // a numeral under a small dial is not drawn at all, never drawn smaller
    const x = derive(d), L = hourLayout(d, x), taken = dialObstacles(d, x).hours;
    for (const m of L.marks) assert.ok(!taken.has(m.hour) && !taken.has(m.h), `${m.hour} is drawn under a feature`);
  }
  assert.ok(n > 800, `${n}`);
});

test('The Gilded Lift (the watch the client sent): twelve whole numerals of one height that follow the rectangular frame, the same in the drawing and in 3D', () => {
  const it = INSPIRATION.find((q) => /gilded lift/i.test(`${q.name ?? ''} ${q.title ?? ''} ${q.id}`));
  assert.ok(it, 'the gallery still has The Gilded Lift');
  const d = normalize(inspirationDesign(it)), x = derive(d), L = hourLayout(d, x);
  assert.deepEqual(faultsOf(d), []);
  assert.equal(d.caseShape, 'rectangular');
  const drawn = drawnHours(renderTop(d)), sizes = new Set(drawn.map((m) => m.size));
  assert.equal(sizes.size, 1, 'one size for all');
  assert.ok(drawn.length >= 10, `${drawn.length} numerals`); // the small seconds takes the 6
  assert.ok(!drawn.some((m) => m.hour === 6) || !dialObstacles(d, x).hours.has(6));
  // 3 and 9 are as tall as 12, and stand at the side frame, not crushed toward the centre
  const [three, nine, twelve] = [3, 9, 12].map((h) => L.marks.find((m) => m.hour === h));
  assert.equal(three.cap, twelve.cap); assert.equal(nine.cap, twelve.cap);
  assert.ok(three.x > L.a * 0.6 && nine.x < -L.a * 0.6);
  assert.ok(L.cap >= Math.min(L.a, L.b) * 0.1, `numerals ${L.cap} mm tall on a dial ${2 * L.a} mm wide`);
});

test('both views read the one rule, and the glyph tracer never returns a broken outline', () => {
  for (const file of ['render.js', 'render3d.js']) {
    const src = readFileSync(new URL(`../public/js/${file}`, import.meta.url), 'utf8');
    assert.match(src, /import \{[^}]*hourLayout[^}]*\} from '\.\/hourmarks\.js'/, `${file} reads the shared rule`);
    assert.match(src, /HL\.marks\.find/, `${file} places its numerals from the rule`);
  }
  assert.match(readFileSync(new URL('../public/js/render3d.js', import.meta.url), 'utf8'), /traceOutline\(/);
  // the bug that crushed the 9 and the 3: a pixel covered exactly half put a crossing on a grid corner and the outline was lost.
  // A ring (a "0") whose edge is full of such pixels must come back as two closed loops, outer and inner.
  const W = 120, H = 120, alpha = (i, j) => { const r = Math.hypot(i - 60, j - 60); return r < 22 || r > 44 ? 0 : Math.abs(r - 22) < 1 || Math.abs(r - 44) < 1 ? 128 / 255 : 1; };
  const loops = traceOutline(alpha, W, H, { step: 2 });
  assert.equal(loops.length, 2);
  for (const loop of loops) { assert.ok(loop.length > 20); for (const [px, py] of loop) assert.ok(Number.isFinite(px) && Number.isFinite(py)); }
  const area = (l) => Math.abs(l.reduce((s, [px, py], i) => { const [qx, qy] = l[(i + 1) % l.length]; return s + px * qy - qx * py; }, 0)) / 2;
  const [big, small] = loops.map(area).sort((p, q) => q - p);
  assert.ok(Math.abs(big - Math.PI * 44 * 44) / (Math.PI * 44 * 44) < 0.08 && Math.abs(small - Math.PI * 22 * 22) / (Math.PI * 22 * 22) < 0.12, `${big}, ${small}`);
  // every digit-like blob, at every half-pixel offset, closes
  for (let k = 0; k < 40; k += 1) {
    const ox = 30 + k * 0.137, oy = 30 + k * 0.211, blob = (i, j) => Math.max(0, Math.min(1, 12 - Math.hypot((i - ox) * 0.8, j - oy)));
    const got = traceOutline((i, j) => Math.round(blob(i, j) * 2) / 2, 64, 64, { step: 2 });
    assert.equal(got.length, 1, `offset ${k}`);
  }
});

test('numeral colour: one rule; the dress watch the client saw (light dial, blued hands) has dark printed numerals in the drawing and in 3D', () => {
  const d = normalize({ ...DEFAULT_DESIGN, caliber: 'sellita-sw260-1', caseMaterial: 'steel-316l', coating: 'pvd-gold', dialColor: '#f4f2ec', dialFinish: 'lacquer', markers: 'roman', handColor: 'blued', markerColor: 'auto' });
  const rule = numeralPaint(d, { dark: false });
  assert.equal(rule.metal, false); assert.equal(paintClass(rule.hex), 'dark');
  const built = R3.hourCensus(d).hours, drawn = drawnHours(renderTop(d));
  assert.ok(built.length >= 10 && drawn.length === built.length);
  for (const m of built) { assert.equal(paintClass(m.shown), 'dark', `3D ${m.hour} is ${m.shown}`); assert.equal(m.metal, false); }
  for (const m of drawn) { assert.equal(m.paint, rule.hex); assert.equal(m.metal, false); }
  // a gilt choice, a dark dial, a named colour and gold hands are the same in both too
  for (const [patch, cls] of [[{ markerColor: 'gilt' }, 'gold'], [{ dialColor: '#101114' }, 'light'], [{ markerColor: 'blue' }, 'blue'], [{ handColor: 'gold' }, 'gold']]) {
    const w = normalize({ ...d, ...patch });
    assert.deepEqual(faultsOf(w), [], JSON.stringify(patch));
    assert.equal(paintClass(R3.hourCensus(w).hours[0].shown), cls, JSON.stringify(patch));
  }
  for (const file of ['render.js', 'render3d.js']) assert.match(readFileSync(new URL(`../public/js/${file}`, import.meta.url), 'utf8'), /numeralPaint\(d, /, `${file} reads the shared colour rule`);
});

test('small dials in the 3D model: each one stands where the drawing has it, on an openworked watch too, with a hand of the chosen shape and colour', async () => {
  const { writeSubdials } = await import('../public/js/subdials.js');
  const { handAngle } = await import('../public/js/subdialart.js');
  const list = [{ shows: 'minutes30', at: 3, colour: '#101114', hand: '#d2232a', handStyle: 'arrow' }, { shows: 'hours12', at: 6, colour: '#f6f5f0', handStyle: 'leaf' }, { shows: 'seconds', at: 9, handStyle: 'baton' }];
  for (const dialFinish of ['sunburst', 'skeleton']) for (const caseShape of ['round', 'rectangular']) {
    const d = autofix(normalize({ ...DEFAULT_DESIGN, caliber: 'sellita-sw510', subdials: writeSubdials(list), dialFinish, caseShape })).design, x = derive(d);
    const c = R3.hourCensus(d), note = `${dialFinish} ${caseShape}`;
    assert.equal(c.subdials.length, x.subdials.list.length, note);
    assert.equal(c.subdials.length, 3, note);
    for (const p of x.subdials.list) {
      const built = c.subdials.find((q) => q.index === p.index), hand = c.hands.find((q) => q.index === p.index);
      assert.ok(built && near(built.x, p.x, 0.02) && near(built.y, p.y, 0.02) && near(built.r, p.r, 0.02), `${note}: dial ${p.at} stands at ${built?.x}, ${built?.y}, the drawing has ${p.x}, ${p.y}`);
      assert.equal(built.shows, p.shows);
      assert.ok(hand && near(hand.x, p.x, 0.02) && near(hand.y, p.y, 0.02), `${note}: the hand of dial ${p.at}`);
      assert.equal(hand.style, p.handStyle, note);
      assert.ok(near(((hand.turn % 360) + 360) % 360, handAngle(p.shows, p.at) % 360, 0.2), `${note}: it points where the drawing points it`);
      if (p.hand) assert.equal(paintClass(hand.shown), paintClass(p.hand), `${note}: hand colour`);
    }
    // the drawing shows the same three
    assert.equal([...renderTop(d).matchAll(/<g data-subdial="\d+" data-shows/g)].length, 3, note);
  }
});
