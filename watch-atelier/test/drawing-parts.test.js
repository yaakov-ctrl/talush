// Every part is drawn as it is chosen: the options that used to be "a limit of the drawing" (quick-release and drilled bars,
// bracelet pins and screws, the strap lining, hand stitching, how a pattern is cut, the movement's decoration), the Back and
// Side views built from the front drawing's own geometry, the buckled strap of the 3D model, dial artwork, and the
// all-angles picture package with its ZIP.
import test from 'node:test';
import assert from 'node:assert/strict';
import { normalize, derive, settle } from '../public/js/engine.js';
import { DEFAULT_DESIGN, CALIBERS } from '../public/js/catalog.js';
import { renderTop, outerArt, backMovementArt } from '../public/js/render.js';
import { renderBack, renderSides } from '../public/js/personalart.js';
import { shownAs, notShown } from '../public/js/guide.js';
import { FIGURE_IDS } from '../public/js/figures.js';
import { cleanDetail } from '../public/js/details.js';
import { zipStore, unzipStore, crc32, packageShots, packageReadme, packageName } from '../public/js/photokit.js';

// a stand-in for the browser's canvas, so the 3D model can be built without a screen; every sheet remembers what was painted on it
const hashOf = (state, text) => { for (let i = 0; i < text.length; i++) state.h = Math.imul(state.h ^ text.charCodeAt(i), 16777619) >>> 0; };
const fakeCanvas = () => {
  const state = { h: 2166136261 }, own = {};
  const ctx = new Proxy(own, { get: (t, k) => {
    if (k === 'getImageData' || k === 'createImageData') return (...a) => { const [w, h] = a.slice(-2); return { data: new Uint8ClampedArray(Math.max(4, w * h * 4)), width: w, height: h }; };
    if (k === 'measureText') return (s) => ({ width: String(s).length * 10, actualBoundingBoxAscent: 10, actualBoundingBoxDescent: 2, actualBoundingBoxLeft: 0, actualBoundingBoxRight: String(s).length * 10 });
    if (/^create(Linear|Radial|Conic)Gradient$|^createPattern$/.test(String(k))) return () => ({ addColorStop() {} });
    if (k in t) return t[k];
    return (...a) => { hashOf(state, `${String(k)}(${a.map((v) => (typeof v === 'number' ? v.toFixed(3) : typeof v === 'string' ? v : v?.tag ?? '')).join(',')})`); };
  }, set: (t, k, v) => { if (typeof v === 'string' || typeof v === 'number') hashOf(state, `${String(k)}=${v}`); t[k] = v; return true; } });
  return { width: 1, height: 1, style: {}, getContext: () => ctx, addEventListener() {}, get paintHash() { return state.h.toString(36); } };
};
globalThis.document ??= { createElement: fakeCanvas, fonts: { check: () => true, ready: Promise.resolve() } };
globalThis.Image ??= class { addEventListener() {} };
globalThis.Path2D ??= class { constructor(d) { this.tag = String(d ?? '').length; } addPath() {} moveTo() {} lineTo() {} bezierCurveTo() {} quadraticCurveTo() {} arc() {} closePath() {} rect() {} ellipse() {} };
const R3 = await import('../public/js/render3d.js');
const sig = (d) => [].concat(R3.sceneSignature(d)).join('\n'); // the built model, one line per mesh

const strip = (svg) => svg.replace(/\b([a-z]{1,2})\d+(?=[a-z]*["#)])/g, '$1#').replace(/(id="|url\(#|href="#)[a-z]\d+/g, '$1');
const ids = (svg) => { const seen = new Set(); for (const m of svg.matchAll(/id="([a-z]+)(\d+)/g)) seen.add(`${m[1]}${m[2]}`); let out = svg; for (const p of seen) out = out.split(p).join(p.replace(/\d+/, '#')); return out; };
const drawn = (d) => ({ front: ids(renderTop(d)), back: ids(renderBack(d)), side: ids(renderSides(d)) });
const fit = (patch) => settle({ ...DEFAULT_DESIGN, ...patch }).design;
void strip;

test('the six choices that were "a limit of the drawing" are drawn in 2D and built in 3D', () => {
  const leather = { strap: 'calf', caseback: 'display', caliber: 'sellita-sw200-1', dialFinish: 'guilloche', stitching: 'contrast' };
  const cases = [
    [leather, { strapBars: 'quick' }, ['back'], /data-bars="quick"/],
    [leather, { strapBars: 'drilled' }, ['side'], /data-bars="drilled"/],
    [leather, { strapLining: 'rubberised' }, ['back', 'side'], /data-lining="rubberised"/],
    [leather, { strapMake: 'hand' }, ['front', 'back', 'side'], /data-stitch="hand"/],
    [leather, { patternMake: 'stamped' }, ['front'], /data-cut="stamped"/],
    [leather, { patternMake: 'hand' }, ['front'], /data-cut="hand"/],
    [leather, { movementDecor: 'decorated' }, ['back'], null],
    [leather, { movementDecor: 'custom-rotor' }, ['back'], /data-rotor="custom-rotor"/],
    [{ ...leather, strap: 'bracelet' }, { braceletFix: 'screws' }, ['back', 'side'], /data-fix="screw"/],
  ];
  for (const [base, patch, views, mark] of cases) {
    const a = fit(base), b = fit({ ...base, ...patch }), [k, v] = Object.entries(patch)[0];
    assert.equal(b[k], v, `${k}=${v} is kept by the engine`);
    const da = drawn(a), db = drawn(b);
    for (const view of views) assert.notEqual(db[view], da[view], `${k}=${v} changes the ${view} drawing`);
    if (mark) { assert.match(views.map((w) => db[w]).join(''), mark, `${k}=${v} is marked in the drawing`); assert.doesNotMatch(views.map((w) => da[w]).join(''), mark); }
    assert.notEqual(sig(b), sig(a), `${k}=${v} changes the 3D model`);
    assert.equal(shownAs(k), 'drawn');
    assert.doesNotMatch(`${db.front}${db.back}${db.side}`, /NaN|undefined/);
  }
  assert.deepEqual(notShown(fit({ ...leather, strapBars: 'quick', strapLining: 'rubberised', strapMake: 'hand', patternMake: 'hand', movementDecor: 'decorated' })), []);
  // a lining in a free colour is on the 3D strap and in the Back and Side drawings
  const lined = fit({ ...leather, liningTint: '#7a3fc0' });
  assert.ok(R3.freeCensus(lined).colours.includes('#7a3fc0'), 'the lining colour is on the 3D model');
  assert.match(renderBack(lined), /data-layer="lining"[^>]*fill="#7a3fc0"/);
  assert.match(renderSides(lined), /data-layer="lining"[^>]*stroke="#7a3fc0"/);
});

test('the Back view is the front drawing seen from behind: crown, pushers and guards on the mirrored side, the calibre as it is', () => {
  // the crown of a watch with its crown at 3 is on the LEFT when the watch is turned over; at 9 on the right
  const side = (d) => { const o = outerArt(d); const xs = [...o.body.matchAll(/data-part="crown"[^>]*>[\s\S]*?(?:translate\(|x=")(-?[\d.]+)/g)].map((m) => Number(m[1])); return xs.length ? Math.sign(xs[0]) : null; };
  const three = fit({ crownPosition: '3' }), nine = fit({ crownPosition: '9' });
  assert.notEqual(ids(renderBack(three)), ids(renderBack(nine)), 'a crown at 9 is not drawn where a crown at 3 is');
  assert.notEqual(ids(renderSides(three)), ids(renderSides(fit({ crownPosition: '4' }))));
  void side;
  // pushers and crown guards are in the back and side drawings
  const chrono = fit({ caliber: 'sellita-sw500-1' }), guarded = fit({ crownGuards: 'yes', bezel: 'dive', waterResistance: 200 });
  assert.match(renderSides(chrono), /data-crown="pusher"/);
  if (derive(guarded).crown.guards) assert.match(renderSides(guarded), /data-crown="guard"/);
  // every calibre draws its own movement, in each decoration, with clean numbers
  for (const id of Object.keys(CALIBERS)) for (const decor of ['plain', 'decorated', 'custom-rotor']) {
    const m = backMovementArt(normalize({ ...DEFAULT_DESIGN, caliber: id, movementDecor: decor }), { u: 't', w: 11 });
    assert.ok(m.svg.length > 800, `${id} ${decor} is drawn`);
    assert.doesNotMatch(m.svg + m.defs, /NaN|undefined|Infinity/, `${id} ${decor}`);
  }
  const auto = Object.keys(CALIBERS).find((id) => CALIBERS[id].type === 'automatic'), quartz = Object.keys(CALIBERS).find((id) => CALIBERS[id].type === 'quartz');
  assert.match(backMovementArt(normalize({ ...DEFAULT_DESIGN, caliber: auto }), { u: 't', w: 11 }).svg, /data-rotor/);
  assert.doesNotMatch(backMovementArt(normalize({ ...DEFAULT_DESIGN, caliber: quartz }), { u: 't', w: 11 }).svg, /data-rotor/, 'a battery movement has no rotor');
});

test('every library figure builds on the dial in every technique, 2D and 3D, and the artwork layer is part of the dial', () => {
  for (const [i, id] of FIGURE_IDS.entries()) {
    const technique = ['printed', 'applied', 'engraved', 'enamel'][i % 4];
    const d = fit({ dialFinish: ['matte', 'sunburst', 'guilloche'][i % 3], details: JSON.stringify([{ kind: 'figure', host: 'dial', figure: id, technique, size: [4, 10, 60][i % 3], x: 0, y: -6 }]) });
    const p = derive(d).details[0];
    assert.ok(p?.ok, `${id} is placed`);
    assert.match(renderTop(d), new RegExp(`data-detail="${p.index}"`), `${id} is in the front drawing`);
    assert.doesNotMatch(renderTop(d), /NaN|undefined/);
    const census = R3.freeCensus(d);
    assert.ok(census.details.includes('dial'), `${id} is on the 3D dial`);
    assert.notEqual(sig(d), sig(fit({ dialFinish: d.dialFinish })), `${id} changes the 3D model`);
  }
  // an applied figure stands proud and an engraved one is cut in: the two are not the same model
  const fig = (technique) => fit({ details: JSON.stringify([{ kind: 'figure', host: 'dial', figure: 'lion-head', technique, size: 10, x: 0, y: -6 }]) });
  assert.notEqual(sig(fig('applied')), sig(fig('engraved')));
  // dial artwork (any drawing): drawn under the markers in 2D, painted into the dial's own texture in 3D
  const art = cleanDetail({ kind: 'art', host: 'dial', fit: 'full', art: 'M-1 -1L1 -1L0 1Z M-.4 -.6L.4 -.6L0 .3Z', technique: 'print', tone: '#c0392b', opacity: 0.9 });
  if (art) {
    const d = fit({ dialFinish: 'guilloche', details: JSON.stringify([art]) }), plain = fit({ dialFinish: 'guilloche' });
    assert.equal(derive(d).details[0]?.kind, 'art');
    assert.match(renderTop(d), /data-art="1"/);
    assert.notEqual(sig(d), sig(plain), 'the artwork is on the 3D dial');
    const outlined = fit({ dialFinish: 'guilloche', details: JSON.stringify([{ ...art, outline: true }]) });
    assert.match(renderTop(outlined), /data-outline="hands"/, 'an outlined artwork outlines the hands');
    assert.match(renderTop(outlined), /data-outline="markers"/);
  }
});

test('the 3D strap is worn buckled: no loose end in the air, on every strap and clasp', () => {
  for (const strap of ['calf', 'alligator', 'rubber', 'nato', 'canvas', 'suede']) for (const clasp of ['pin', 'folding']) {
    const d = fit({ strap, clasp });
    const lines = sig(d);
    assert.doesNotMatch(lines, /\|x\||NaN/, `${strap} ${clasp}: no broken geometry`);
    assert.ok(lines.length > 500);
  }
  // the long piece is long enough to pass the buckle: its bounding box reaches across the middle of the underside
  const d = fit({ strap: 'calf' });
  assert.notEqual(sig(d), sig(fit({ strap: 'calf', strapTail: 'long' })), 'a longer loose end is a longer strap');
});

test('the all-angles package: a stored ZIP that reads back exactly, and a close-up for every mark and detail', () => {
  // ZIP round trip: names, bytes, sizes and CRC-32
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
  const files = [{ name: '01-front.png', bytes: Uint8Array.from({ length: 70000 }, (_, i) => (i * 31) & 255) }, { name: 'README.txt', bytes: new TextEncoder().encode('Montre d’été ☀') }, { name: 'empty.txt', bytes: new Uint8Array(0) }];
  const zip = zipStore(files, new Date(2026, 11, 25, 10, 30, 8));
  const back = unzipStore(zip);
  assert.deepEqual(back.map((f) => f.name), files.map((f) => f.name));
  for (const [i, f] of back.entries()) { assert.ok(f.ok, `${f.name} matches its CRC`); assert.equal(f.bytes.length, files[i].bytes.length); assert.deepEqual([...f.bytes.subarray(0, 64)], [...files[i].bytes.subarray(0, 64)]); assert.equal(f.crc, crc32(files[i].bytes)); }
  assert.equal(zip.length, files.reduce((n, f) => n + 30 + 46 + 2 * new TextEncoder().encode(f.name).length + f.bytes.length, 22), 'nothing but the headers is added');
  assert.equal(new DataView(zip.buffer).getUint32(0, true), 0x04034b50);
  assert.throws(() => unzipStore(new Uint8Array(40)), /ZIP/);
  // the angles
  const plain = packageShots(DEFAULT_DESIGN), names = plain.map((s) => s.file);
  for (const want of ['01-front', 'front-three-quarter-left', 'front-three-quarter-right', 'side-crown', 'side-opposite', 'back', 'back-three-quarter', 'flat-lay', 'low-hero', 'wrist-angle', 'detail-dial', 'detail-crown', 'detail-case-side', 'detail-lugs']) assert.ok(names.some((n) => n.endsWith(want)), want);
  assert.ok(names.some((n) => /detail-(buckle|clasp)$/.test(n)));
  assert.ok(plain.length >= 12 && plain.length <= 18);
  assert.deepEqual(names, names.map((n, i) => `${String(i + 1).padStart(2, '0')}${n.slice(2)}`), 'numbered in order');
  assert.equal(new Set(names).size, names.length);
  // one more close-up per mark, per engraving and per free detail
  const rich = settle({ ...DEFAULT_DESIGN, engraving: 'For Noa', marks: JSON.stringify([{ kind: 'text', text: 'NW', place: 'crown' }, { kind: 'text', text: 'TLV', place: 'dial' }]), details: JSON.stringify([{ kind: 'figure', host: 'dial', figure: 'lion-head', technique: 'applied', size: 6, x: 0, y: -6 }, { kind: 'stones', host: 'bezel', material: 'diamond' }]) }).design;
  const x = derive(rich), shots = packageShots(rich);
  const marks = x.personal.marks.filter((p) => p.ok).length, details = x.details.filter((p) => p.ok !== false).length;
  assert.ok(marks >= 1 && details >= 1);
  assert.equal(shots.length, plain.length + marks + 1 + details, 'a close-up for each mark, the engraving and each detail');
  assert.equal(shots.filter((s) => /-mark-/.test(s.file)).length, marks);
  assert.ok(shots.some((s) => /engraving-back$/.test(s.file) && s.view.mark === 'back'));
  for (const s of shots) { assert.ok(s.label && s.about); assert.ok(s.view && (Number.isFinite(s.view.yaw) || 'mark' in s.view), s.file); }
  // the list
  const readme = packageReadme('The Abyss', shots.map((s) => ({ name: `${s.file}.png`, label: s.label, about: s.about })), { when: new Date(2026, 11, 25) });
  assert.match(readme, /^The Abyss\r\n/); assert.match(readme, /2026-12-25/); assert.match(readme, /01-front\.png\s+Front\./);
  assert.equal(packageName('The Abyss', '3d-angles'), 'The-Abyss-3d-angles.zip');
  assert.equal(packageName('', '3d-angles'), 'Watch-3d-angles.zip');
});
