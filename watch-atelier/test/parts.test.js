import test from 'node:test';
import assert from 'node:assert/strict';
import { CALIBERS, CASE_MATERIALS, BEZELS, GEMS, OPTIONS, WR, DEFAULT_DESIGN, PRESETS } from '../public/js/catalog.js';
import { autofix, derive, normalize } from '../public/js/engine.js';
import { renderTop, PART_KEYS, partFields, partAnchor } from '../public/js/render.js';
import { LOCKS, PARTS, upgradeLocks, applyLocks, sketch, alternatives } from '../public/js/designer.js';

// the same generator the engine's render test draws from
function designs(count, from = 1) {
  let seed = from;
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const pick = (list) => list[Math.floor(rnd() * list.length)];
  return Array.from({ length: count }, (_, i) => {
    const d = {
      ...Object.fromEntries(Object.entries(OPTIONS).map(([k, m]) => [k, pick(Object.keys(m))])),
      caliber: pick(Object.keys(CALIBERS)), caseMaterial: pick(Object.keys(CASE_MATERIALS)),
      bezel: pick(Object.keys(BEZELS)), gem: pick(Object.keys(GEMS)), waterResistance: pick(Object.keys(WR)),
      caseDiameter: 28 + rnd() * 18, dateWindow: rnd() > 0.5,
    };
    // two in three are made buildable, the rest stay as raw as a careless caller could send them
    return i % 3 ? autofix(d).design : normalize(d);
  });
}

const layerOf = (svg) => svg.match(/<g data-parts=""[^>]*>(.*)<\/g><\/svg>$/s)?.[1];
const attr = (tag, name) => tag.match(new RegExp(` ${name}="([^"]*)"`))?.[1];
const shapesOf = (svg) => [...layerOf(svg).matchAll(/<(circle|polygon|path) [^>]*\/>/g)].map(([tag, kind]) => ({ tag, kind, part: attr(tag, 'data-part'), region: attr(tag, 'data-region'), label: attr(tag, 'data-label'), box: attr(tag, 'data-box').split(' ').map(Number) }));

/** Bounds of a hit shape, read from its own geometry, curves walked point by point. */
function extent(tag, kind) {
  const xs = [], ys = [];
  const add = (x, y) => { xs.push(x); ys.push(y); };
  if (kind === 'circle') {
    const [cx, cy, r] = ['cx', 'cy', 'r'].map((n) => Number(attr(tag, n)));
    add(cx - r, cy - r); add(cx + r, cy + r);
  } else if (kind === 'polygon') {
    for (const p of attr(tag, 'points').split(' ')) add(...p.split(',').map(Number));
  } else {
    let x = 0, y = 0;
    for (const [, cmd, rest] of attr(tag, 'd').matchAll(/([A-Za-z])([^A-Za-z]*)/g)) {
      const n = rest.trim() ? rest.trim().split(/[\s,]+/).map(Number) : [];
      assert.ok('MLHVCQAZ'.includes(cmd), `absolute commands only, not ${cmd}`);
      if (cmd === 'H') for (const v of n) add(x = v, y);
      else if (cmd === 'V') for (const v of n) add(x, y = v);
      else if (cmd === 'A') {
        // the layer only ever draws half circles
        const [rx, ry, , , , ex, ey] = n;
        assert.equal(n.length, 7);
        const cx = (x + ex) / 2, cy = (y + ey) / 2;
        assert.ok(Math.abs(Math.hypot(ex - x, ey - y) - 2 * rx) < 0.02 && rx === ry, 'a half circle');
        add(cx - rx, cy - ry); add(cx + rx, cy + ry);
        [x, y] = [ex, ey];
      } else if (cmd === 'C' || cmd === 'Q') {
        const k = cmd === 'C' ? 6 : 4;
        assert.equal(n.length % k, 0);
        for (let i = 0; i < n.length; i += k) {
          const p = [[x, y], ...Array.from({ length: k / 2 }, (_, j) => [n[i + 2 * j], n[i + 2 * j + 1]])];
          for (let t = 0; t <= 1.0001; t += 0.02) {
            // de Casteljau
            let q = p;
            while (q.length > 1) q = q.slice(1).map((b, j) => [q[j][0] + (b[0] - q[j][0]) * t, q[j][1] + (b[1] - q[j][1]) * t]);
            add(...q[0]);
          }
          [x, y] = p.at(-1);
        }
      } else for (let i = 0; i + 1 < n.length; i += 2) add(x = n[i], y = n[i + 1]);
    }
  }
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

test('every catalogue field belongs to exactly one part', () => {
  assert.deepEqual(PART_KEYS, ['case', 'bezel', 'dial', 'markers', 'hands', 'crystal', 'crown', 'strap', 'buckle', 'movement']);
  const all = PART_KEYS.flatMap(partFields);
  assert.equal(new Set(all).size, all.length, 'no field in two parts');
  assert.deepEqual([...all].sort(), Object.keys(DEFAULT_DESIGN).sort());
  for (const field of Object.keys(OPTIONS)) assert.ok(all.includes(field), field);
  assert.deepEqual(partFields('__proto__'), []);
  assert.deepEqual(partFields('nonsense'), []);
  // a caller may not reach the table through the copy it is handed
  partFields('hands').push('caliber');
  assert.deepEqual(partFields('hands'), ['handStyle', 'handColor', 'handLume', 'handsOrigin', 'handTint', 'handTipTint', 'handLumeTint', 'secondsTint']);
});

test('without the option the drawing is what it was, and the layer is the last group', () => {
  const ids = (svg) => svg.replace(/\bw\d+/g, 'w');
  for (const d of [...designs(60, 5), ...Object.values(PRESETS).map((p) => ({ ...DEFAULT_DESIGN, ...p.patch }))]) for (const options of [{}, { crop: true }, { detail: 'thumb' }]) {
    const plain = renderTop(d, options), off = renderTop(d, { ...options, parts: false }), on = renderTop(d, { ...options, parts: true });
    assert.ok(!plain.includes('data-part'));
    assert.equal(ids(off), ids(plain));
    const layer = on.match(/<g data-parts=""[^>]*>.*<\/g>(?=<\/svg>$)/s);
    assert.ok(layer, 'the layer closes the drawing');
    assert.equal(ids(on.replace(layer[0], '')), ids(plain));
  }
});

test('the hit layer names every part, in order, inside the viewBox, over many random designs', () => {
  const seen = new Set();
  for (const d of designs(400)) {
    const x = derive(d), c = x.caliber, skel = d.dialFinish === 'skeleton';
    for (const [options, vb] of [[{}, [-31, -48, 31, 48]], [{ crop: true }, [-27, -31, 27, 31]]]) {
      const svg = renderTop(d, { ...options, parts: true }), layer = layerOf(svg), shapes = shapesOf(svg), note = JSON.stringify(d);
      assert.ok(!/NaN|undefined|Infinity/.test(layer), note);
      assert.equal(shapes.length, layer.match(/<[a-z]/g).length, 'nothing in the layer but hit shapes');
      for (const s of shapes) {
        assert.ok(PART_KEYS.includes(s.part), s.part);
        assert.match(s.tag, / fill="transparent"/);
        assert.ok(s.label && !/undefined|null|false|\[object/.test(s.label), `${s.region}: ${s.label}`);
        const [x0, y0, x1, y1] = extent(s.tag, s.kind);
        assert.ok(x0 >= vb[0] && y0 >= vb[1] && x1 <= vb[2] && y1 <= vb[3], `${s.region} [${[x0, y0, x1, y1]}] leaves the viewBox: ${note}`);
        // the stated box holds the shape, and is not empty
        assert.ok(s.box[0] <= x0 + 0.02 && s.box[1] <= y0 + 0.02 && s.box[2] >= x1 - 0.02 && s.box[3] >= Math.min(y1, s.tag.includes('clip-path') ? 3 : y1) - 0.02, `${s.region} box ${s.box} against [${[x0, y0, x1, y1]}]`);
        assert.ok(s.box[2] - s.box[0] >= 0.3 && s.box[3] - s.box[1] >= 0.3, s.region);
        seen.add(s.region);
      }
      const count = (region) => shapes.filter((s) => s.region === region).length;
      const partOf = (region) => shapes.find((s) => s.region === region)?.part;
      // large under small
      const order = shapes.map((s) => s.region).filter((r, i, all) => all.indexOf(r) === i);
      const expected = ['strap', 'lugs', 'case', 'crown', 'pushers', 'bezel', 'gems', 'dial', 'chapter-ring', 'markers', 'subdial', 'open-heart', 'date', 'hands'].filter((r) => order.includes(r));
      assert.deepEqual(order, expected, note);
      for (const [region, part] of [['case', 'case'], ['bezel', 'bezel'], ['dial', 'dial'], ['markers', 'markers'], ['hands', 'hands']]) { assert.ok(count(region) >= 1, `${region}: ${note}`); assert.equal(partOf(region), part); }
      assert.ok(count('hands') >= 3, 'hour, minute and centre');
      if (!options.crop) {
        // everything outside the head is whole in the full view
        assert.equal(count('strap'), 2, note);
        assert.equal(count('lugs'), d.lugStyle === 'integrated' ? 2 : 4, note);
        assert.equal(count('crown'), 1, note);
        assert.equal(count('pushers'), c.complications.includes('chrono') ? 2 : 0, note);
        for (const [region, part] of [['strap', 'strap'], ['lugs', 'case'], ['crown', 'crown']]) assert.equal(partOf(region), part);
      }
      assert.equal(count('gems'), x.gemCount ? 1 : 0, note);
      assert.equal(count('chapter-ring'), skel && d.chapterRing !== 'none' ? 1 : 0, note);
      assert.equal(count('subdial'), c.subdials.length, note);
      assert.equal(count('open-heart'), c.complications.includes('openheart') ? 1 : 0, note);
      assert.equal(count('date'), c.datePos && d.dateWindow ? 1 : 0, note);
      for (const [region, part] of [['gems', 'bezel'], ['chapter-ring', 'dial'], ['subdial', 'movement'], ['open-heart', 'movement'], ['date', 'dial'], ['pushers', 'crown']]) if (count(region)) assert.equal(partOf(region), part);

      // an anchor for every part, inside the viewBox and inside its own box
      for (const key of PART_KEYS) {
        const at = partAnchor(d, key, options);
        assert.ok([at.x, at.y, ...at.box].every(Number.isFinite), `${key}: ${note}`);
        assert.ok(at.x >= vb[0] && at.x <= vb[2] && at.y >= vb[1] && at.y <= vb[3], `${key} anchor ${at.x},${at.y}: ${note}`);
        assert.ok(at.box[0] >= vb[0] && at.box[1] >= vb[1] && at.box[2] <= vb[2] && at.box[3] <= vb[3], key);
        assert.ok(at.x >= at.box[0] - 0.01 && at.x <= at.box[2] + 0.01 && at.y >= at.box[1] - 0.01 && at.y <= at.box[3] + 0.01, `${key} anchor ${at.x},${at.y} outside its box ${at.box}: ${note}`);
      }
    }
  }
  for (const region of ['strap', 'lugs', 'case', 'crown', 'pushers', 'bezel', 'gems', 'dial', 'chapter-ring', 'markers', 'subdial', 'open-heart', 'date', 'hands']) assert.ok(seen.has(region), `${region} never drawn`);
  assert.equal(partAnchor(DEFAULT_DESIGN, 'nonsense'), null);
});

test('labels say the current choice in catalogue words', () => {
  const label = (d, region) => shapesOf(renderTop(d, { parts: true })).find((s) => s.region === region)?.label;
  const dress = { ...DEFAULT_DESIGN, ...PRESETS.dress.patch };
  assert.equal(label(dress, 'hands'), 'Hands: leaf, heat-blued steel');
  assert.equal(label(dress, 'markers'), 'Markers: Roman numerals, no lume');
  assert.equal(label(dress, 'case'), 'Case: round, 37 mm, 18K rose gold, mirror polished');
  assert.equal(label(dress, 'strap'), 'Strap: alligator, tonal stitching, 19 mm');
  assert.equal(label(DEFAULT_DESIGN, 'crown'), 'Crown: knurled, screw-down, at 3');
  assert.equal(label(DEFAULT_DESIGN, 'lugs'), 'Lugs: classic, regular');
  assert.equal(label(DEFAULT_DESIGN, 'dial'), 'Dial: sunburst');
  assert.equal(label(DEFAULT_DESIGN, 'date'), 'Date window: set by the Miyota 9015');
  assert.equal(label({ ...DEFAULT_DESIGN, ...PRESETS.dive.patch }, 'bezel'), 'Bezel: unidirectional dive, black');
  assert.equal(label({ ...DEFAULT_DESIGN, ...PRESETS.chrono.patch }, 'pushers'), 'Chronograph pushers: set by the Seagull ST1901');
  const skeleton = autofix({ ...dress, dialFinish: 'skeleton', chapterRing: 'slim', chapterColor: 'gilt' }).design;
  assert.equal(label(skeleton, 'chapter-ring'), 'Chapter ring: slim, gilt');
  assert.match(label(skeleton, 'dial'), /^Dial: skeleton \(openworked\), geometric openwork, rhodium bridges$/);
  const set = autofix({ ...dress, bezel: 'gemset', gem: 'diamond', gemSetting: 'bezel' }).design;
  assert.equal(label(set, 'gems'), `Stones: natural diamond, brilliants on the bezel, ${set.gemSize} mm`);
});

test('the regions sit where the drawing puts the parts', () => {
  const shapes = (d) => shapesOf(renderTop(d, { parts: true }));
  const box = (d, region) => shapes(d).find((s) => s.region === region).box;
  const at3 = box(DEFAULT_DESIGN, 'crown'), at12 = box({ ...DEFAULT_DESIGN, crownPosition: '12' }, 'crown'), at4 = box({ ...DEFAULT_DESIGN, crownPosition: '4' }, 'crown');
  const A = DEFAULT_DESIGN.caseDiameter / 2;
  assert.ok(at3[2] > A + 2 && at3[1] < 0 && at3[3] > 0, 'crown at 3 stands out to the right, on the axis');
  assert.ok(at12[1] < -A - 2 && at12[0] < 0 && at12[2] > 0, 'crown at 12 stands out above');
  assert.ok(at4[2] > A * 0.8 && (at4[1] + at4[3]) / 2 > A * 0.3, 'crown at 4 sits below the axis');
  // the slid crown of a straight-sided case
  const rect = autofix({ ...DEFAULT_DESIGN, ...PRESETS.salon.patch, crownPosition: '4' }).design;
  const slid = box(rect, 'crown');
  assert.ok(slid[0] > 0 && (slid[1] + slid[3]) / 2 > 2);
  // the case box is the case, the dial inside the bezel inside the case
  const [c, bz, dl] = ['case', 'bezel', 'dial'].map((r) => box(rect, r));
  assert.deepEqual(c, [-rect.caseDiameter / 2, -derive(rect).caseLength / 2, rect.caseDiameter / 2, derive(rect).caseLength / 2]);
  assert.ok(bz[0] > c[0] && bz[1] > c[1] && dl[0] > bz[0] && dl[1] > bz[1]);
  // a crown anchor is on the crown, a strap anchor on the lower strap
  const crown = partAnchor(DEFAULT_DESIGN, 'crown'), strap = partAnchor(DEFAULT_DESIGN, 'strap');
  assert.ok(crown.x > A && Math.abs(crown.y) < 0.01);
  assert.ok(strap.x === 0 && strap.y > derive(DEFAULT_DESIGN).lugToLug / 2);
  assert.deepEqual(partAnchor(DEFAULT_DESIGN, 'movement').box, partAnchor(DEFAULT_DESIGN, 'dial').box);
});

test('markers and crown are parts of their own, locked on their own', () => {
  for (const part of ['Markers', 'Crown']) { assert.ok(Object.hasOwn(LOCKS, part), part); assert.ok(Object.hasOwn(PARTS, part), part); }
  // every lock holds fields of one part of the drawing, and no field is held twice
  const held = Object.values(LOCKS).flat();
  assert.equal(new Set(held).size, held.length);
  for (const [part, fields] of Object.entries(LOCKS)) assert.equal(PART_KEYS.filter((key) => fields.some((k) => partFields(key).includes(k))).length, 1, part);
  for (const [lock, key] of [['Markers', 'markers'], ['Crown', 'crown'], ['Dial', 'dial'], ['Hands', 'hands'], ['Bezel', 'bezel'], ['Strap', 'strap'], ['Movement', 'movement'], ['Case', 'case'], ['Metal', 'case']]) for (const k of LOCKS[lock]) assert.ok(partFields(key).includes(k), `${lock}.${k}`);
  assert.ok(PARTS.Markers.key === 'markers' && PARTS.Crown.key === 'crownStyle');
  // a lock saved when Dial held the markers and Case the crown still holds them
  assert.deepEqual(upgradeLocks(['Dial', 'Strap']), ['Dial', 'Markers', 'Strap']);
  assert.deepEqual(upgradeLocks(['Case', 'Crown', 'Hands']), ['Case', 'Crown', 'Hands']);
  assert.deepEqual(upgradeLocks(upgradeLocks(['Case', 'Dial'])), ['Case', 'Crown', 'Dial', 'Markers']);
  assert.deepEqual(upgradeLocks(), []);

  const base = normalize({ ...DEFAULT_DESIGN, markers: 'batons', crownStyle: 'knurled' });
  // markers locked: the numerals asked for are refused in words, the dial colour goes through
  const kept = applyLocks(sketch({ brief: 'roman numerals and a green dial', current: base, locks: ['Markers'] }), base, ['Markers']);
  assert.equal(kept.options[0].design.markers, 'batons');
  assert.equal(kept.options[0].design.dialColor, '#20452f');
  assert.equal(kept.kept[0].part, 'Markers');
  assert.match(kept.message, /^The markers are locked, so I kept them exactly as they are[\s\S]*Release the lock on Markers and ask again/);
  // dial locked alone: the markers are now free to change
  const free = applyLocks(sketch({ brief: 'roman numerals', current: base, locks: ['Dial'] }), base, ['Dial']);
  assert.equal(free.options[0].design.markers, 'roman');
  assert.equal(free.kept, undefined);
  // crown locked: an onion crown is refused; case locked alone lets it through
  const crown = applyLocks(sketch({ brief: 'give it an onion crown', current: base, locks: ['Crown'] }), base, ['Crown']);
  assert.equal(crown.options[0].design.crownStyle, 'knurled');
  assert.match(crown.message, /^The crown is locked/);
  assert.equal(applyLocks(sketch({ brief: 'give it an onion crown', current: base, locks: ['Case'] }), base, ['Case']).options[0].design.crownStyle, 'onion');
  // alternatives for the new parts change only what they name
  for (const [part, key] of [['Markers', 'markers'], ['Crown', 'crownStyle']]) {
    const { options } = alternatives(part, base);
    assert.equal(options.length, 3, part);
    for (const o of options) assert.notEqual(o.design[key], base[key]);
  }
});
