// The 3D model must show the strap and the dial in the colours the Front drawing shows. render3d.js builds those materials
// from public/js/colour3d.js; this test holds every dial colour and every strap material and colour to the Front palette:
// the ground colour is the chosen colour, and the white light laid over it (what washed colours to pastel, grey or rust) stays low.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { OPTIONS, DIAL_COLORS, STRAP_COLORS, DEFAULT_DESIGN } from '../public/js/catalog.js';
import { normalize } from '../public/js/engine.js';
import { strapSurface, dialSurface, dialGround, veilOf, hslOf, mixColour } from '../public/js/colour3d.js';
import { AR_LOOK } from '../public/js/crystal3d.js';

const design = (patch) => normalize({ ...DEFAULT_DESIGN, ...patch });
const hueGap = (a, b) => { const g = Math.abs(hslOf(a).h - hslOf(b).h); return Math.min(g, 360 - g); };
const dist = (a, b) => { const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); const A = p(a), B = p(b); return Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]); };
// colours beyond the swatches: free design allows any
const EXTRA = ['#8a1c22', '#6b2fb3', '#ff7a00', '#c9b79c', '#2f4a35', '#1c3a63'];
const STRAPS = [...Object.keys(OPTIONS.strap), 'silicone', 'canvas'];

test('3D strap: every material is dyed the chosen colour, as the Front draws it', () => {
  for (const strap of STRAPS) for (const strapColor of [...STRAP_COLORS, ...EXTRA]) {
    const d = { ...design({ strapColor }), strap, strapColor }, s = strapSurface(d);
    if (strap === 'bracelet' || strap === 'milanese') { assert.equal(s, null, `${strap} is metal`); continue; }
    assert.equal(s.ground, strapColor, `${strap} ${strapColor}: ground colour`);
    // the bloom of a nap or weave is the strap's own colour, a little lifted: never white, never another hue
    if (hslOf(strapColor).s > 0.15) assert.ok(hueGap(s.sheenColor, strapColor) < 6, `${strap} ${strapColor}: sheen hue ${s.sheenColor}`);
    assert.ok(dist(s.sheenColor, strapColor) < 70, `${strap} ${strapColor}: sheen ${s.sheenColor} strays from the colour`);
    assert.ok(s.sheen <= 0.4, `${strap}: sheen ${s.sheen}`);
    assert.ok(veilOf(s) < (s.coat > 0.1 ? 0.016 : 0.01), `${strap}: mirrors too much white light (${veilOf(s).toFixed(4)})`); // a glazed leather is allowed its tight highlight
  }
});

test('3D strap: matt materials are matt (suede, rubber, silicone, canvas, NATO carry no gloss)', () => {
  for (const strap of ['suede', 'rubber', 'silicone', 'canvas', 'nato']) {
    const s = strapSurface({ ...design({}), strap, strapColor: '#5a3a26' });
    assert.ok(s.roughness >= 0.7 && s.coat === 0 && s.specular <= 0.3, `${strap}: ${JSON.stringify(s)}`);
  }
  assert.ok(strapSurface({ ...design({}), strap: 'cordovan', strapColor: '#5a3a26' }).coat > 0.3, 'cordovan keeps its glaze');
});

test('3D dial: every colour and finish keeps the Front colour as its ground', () => {
  for (const dialFinish of Object.keys(OPTIONS.dialFinish)) for (const dialColor of [...DIAL_COLORS, ...EXTRA]) {
    const d = { ...design({ dialColor, dialFinish, lumeDial: 'none' }), dialColor, dialFinish }, ground = dialGround(d);
    if (dialFinish === 'stone' || dialFinish === 'marquetry') { assert.equal(ground, null); continue; } // a material with its own colour, on the Front too
    if (dialFinish === 'mop') { assert.equal(ground, mixColour(dialColor, '#f6f3f0', 0.42)); continue; } // the shell lifts it, on the Front too
    assert.ok(dist(ground, dialColor) < 45, `${dialFinish} ${dialColor}: ground ${ground}`); // meteorite: the colour, not grey iron
    if (hslOf(dialColor).s > 0.2 && hslOf(dialColor).l < 0.8) assert.ok(hueGap(ground, dialColor) < 8 && hslOf(ground).s > hslOf(dialColor).s * 0.7, `${dialFinish} ${dialColor}: ground ${ground} lost its colour`);
    if (dialFinish !== 'meteorite') assert.equal(ground, dialColor);
  }
});

test('3D dial: a lacquer, enamel or matte dial lays next to no white light over its colour; a black dial stays black under the glass', () => {
  for (const dialFinish of ['matte', 'lacquer', 'enamel', 'stone']) {
    const s = dialSurface({ dialFinish });
    assert.ok(s.metalness <= 0.05, `${dialFinish}: not a metal`);
    assert.ok(veilOf({ ...s, clearcoat: 0 }) < 0.007, `${dialFinish}: the colour under the coat mirrors ${veilOf({ ...s, clearcoat: 0 }).toFixed(4)}`);
    assert.ok(veilOf(s) < 0.02, `${dialFinish}: veil ${veilOf(s).toFixed(4)}`);
  }
  assert.ok(dialSurface({ dialFinish: 'lacquer' }).clearcoat === 1 && dialSurface({ dialFinish: 'lacquer' }).clearcoatRoughness < 0.05, 'lacquer keeps its gloss in a tight clear coat');
  // the glass drops the dim room from its reflection for every coating, and each coating mirrors less than the one before
  for (const k of ['none', 'inside', 'both']) assert.ok(AR_LOOK[k].floor > 0.015, `${k}: the room's veil is dropped`);
  assert.ok(AR_LOOK.none.env > AR_LOOK.inside.env * 1.5 && AR_LOOK.inside.env >= AR_LOOK.both.env, 'coatings differ in reflection strength');
  assert.ok(hslOf(AR_LOOK.both.tint).s > 0.5 && hslOf(AR_LOOK.both.tint).h > 220 && hslOf(AR_LOOK.both.tint).h < 290, 'double coating is blue-violet');
});

test('render3d.js builds its strap, dial and glass from these numbers', () => {
  const src = readFileSync(new URL('../public/js/render3d.js', import.meta.url), 'utf8');
  for (const call of ['strapSurface(d)', 'dialSurface(d)', 'dialGround(d)', 'crystalGlass(THREE, kit, d)']) assert.ok(src.includes(call), call);
});
