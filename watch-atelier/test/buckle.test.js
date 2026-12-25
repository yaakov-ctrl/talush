// The buckle or clasp as a part of its own, and picking a part on the 3D model.
import test from 'node:test';
import assert from 'node:assert/strict';
import { OPTIONS, DEFAULT_DESIGN, PRESETS, CALIBERS, CASE_MATERIALS, BEZELS, GEMS, WR, buckleOf, buckleWidthOf, claspOf } from '../public/js/catalog.js';
import { normalize, derive, validate, autofix } from '../public/js/engine.js';
import { PART_KEYS, partFields, partAnchor, buckleLabel } from '../public/js/render.js';
import { estimate, notShown, shownAs } from '../public/js/guide.js';
import { choiceRows, techPack } from '../public/js/techpack.js';
import { KNOWHOW } from '../public/js/knowhow.js';
import { sketch, buckleWish, LOCKS } from '../public/js/designer.js';
import { buildImagePrompt as buildPrompt } from '../server/imagegen.js';

const BUCKLE_FIELDS = ['clasp', 'buckleShape', 'buckleMetal', 'buckleFinish'];
const gold = normalize({ ...DEFAULT_DESIGN, caseMaterial: 'gold-yellow', strap: 'alligator', strapColor: '#2f4a35', caliber: 'sellita-sw200-1' });

function designs(count, from = 7) {
  let seed = from;
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const pick = (list) => list[Math.floor(rnd() * list.length)];
  return Array.from({ length: count }, () => {
    const d = { ...DEFAULT_DESIGN };
    for (const [k, map] of Object.entries(OPTIONS)) d[k] = pick(Object.keys(map));
    Object.assign(d, { caliber: pick(Object.keys(CALIBERS)), caseMaterial: pick(Object.keys(CASE_MATERIALS)), bezel: pick(Object.keys(BEZELS)), gem: pick(Object.keys(GEMS)), waterResistance: Number(pick(Object.keys(WR))), caseDiameter: 36 + Math.floor(rnd() * 10), dateWindow: rnd() > 0.4 });
    return autofix(d).design;
  });
}

test('the buckle is a part of its own, with its fields, its words and its lock', () => {
  assert.ok(PART_KEYS.includes('buckle'));
  for (const f of BUCKLE_FIELDS) assert.ok(partFields('buckle').includes(f), f);
  assert.ok(!partFields('strap').includes('clasp') && partFields('strap').includes('strapTaper'));
  assert.deepEqual(LOCKS.Buckle, BUCKLE_FIELDS);
  assert.deepEqual(KNOWHOW.buckle.decisions.map((x) => x.key).sort(), [...BUCKLE_FIELDS].sort());
  for (const dec of KNOWHOW.buckle.decisions) assert.deepEqual(dec.options.map((o) => o.value).sort(), Object.keys(OPTIONS[dec.key]).sort(), dec.key);
  for (const options of [{}, { crop: true }]) { const at = partAnchor(gold, 'buckle', options); assert.ok([at.x, at.y, ...at.box].every(Number.isFinite)); }
  assert.equal(shownAs('clasp'), 'drawn');
  assert.equal(notShown(normalize({ ...gold, clasp: 'butterfly', buckleShape: 'square', buckleMetal: 'steel-316l' })).length, 0);
});

test('the defaults are the buckle the watch always had: nothing about an older design changes', () => {
  assert.deepEqual(BUCKLE_FIELDS.map((f) => DEFAULT_DESIGN[f]), ['auto', 'classic', 'match', 'auto']);
  assert.equal(DEFAULT_DESIGN.strapTaper, 'classic');
  for (const base of [DEFAULT_DESIGN, gold, ...Object.values(PRESETS).map((p) => ({ ...DEFAULT_DESIGN, ...p.patch }))]) {
    const old = Object.fromEntries(Object.entries(base).filter(([k]) => !k.startsWith('buckle') && k !== 'strapTaper'));
    const loaded = normalize(old);
    for (const f of [...BUCKLE_FIELDS.slice(1), 'strapTaper']) assert.equal(loaded[f], DEFAULT_DESIGN[f], f);
    const b = buckleOf(loaded);
    assert.equal(b.own, false);
    assert.equal(b.type, ['bracelet', 'milanese'].includes(loaded.strap) ? 'folding' : 'pin');
    // matched to the case, the price is what it was before the buckle could be chosen
    assert.deepEqual(estimate({ ...loaded, buckleMetal: loaded.caseMaterial }).low, estimate(loaded).low);
    assert.equal(buildPrompt(loaded).includes('It closes with'), false, 'the photograph is asked for in the same words as before');
  }
  assert.equal(buckleLabel(gold), 'Buckle: pin buckle, rounded, 18K yellow gold, 18 mm');
  assert.equal(derive(DEFAULT_DESIGN).buckleWidth, 18);
});

test('every value normalises, and an unknown one falls back', () => {
  for (const f of [...BUCKLE_FIELDS, 'strapTaper']) {
    for (const v of Object.keys(OPTIONS[f])) assert.equal(normalize({ ...gold, [f]: v })[f], v, `${f}=${v}`);
    for (const bad of ['plastic', 7, null, {}, ['pin']]) assert.equal(normalize({ ...gold, [f]: bad })[f], DEFAULT_DESIGN[f], `${f} ${JSON.stringify(bad)}`);
  }
});

test('the buckle is made in the metal chosen: real metal, coating, colour and weight', () => {
  assert.deepEqual([buckleOf(gold).metal, buckleOf(gold).coating, buckleOf(gold).name], ['gold-yellow', 'none', '18K yellow gold']);
  const steel = buckleOf({ ...gold, buckleMetal: 'steel-316l' });
  assert.deepEqual([steel.metal, steel.own, steel.name], ['steel-316l', true, '316L steel']);
  const black = buckleOf({ ...gold, buckleMetal: 'dlc-black' });
  assert.deepEqual([black.metal, black.coating, black.color], ['steel-316l', 'dlc-black', '#1b1c1f']);
  assert.match(black.name, /^black dlc over 316L steel$/);
  // a coated case passes its coating to a matched buckle; a ceramic case gets a black steel buckle
  assert.equal(buckleOf(normalize({ ...DEFAULT_DESIGN, coating: 'pvd-gold' })).coating, 'pvd-gold');
  const ceramic = buckleOf(normalize({ ...DEFAULT_DESIGN, caseMaterial: 'ceramic' }));
  assert.deepEqual([ceramic.metal, ceramic.coating], ['steel-316l', 'dlc-black']);
  // gold is about twice as heavy as steel, and a folding clasp heavier than a pin buckle
  assert.ok(buckleOf(gold).grams > steel.grams * 1.7);
  assert.ok(buckleOf({ ...gold, clasp: 'folding' }).grams > buckleOf(gold).grams * 2);
  for (const d of designs(120)) { const b = buckleOf(d); assert.ok(b.grams >= 1 && b.grams < 60 && /^#[0-9a-f]{6}$/i.test(b.color) && b.name && b.material, JSON.stringify(d)); }
});

test('the buckle is as wide as the strap where the two meet', () => {
  const calf = normalize({ ...DEFAULT_DESIGN, lugWidth: 20 });
  assert.equal(buckleWidthOf(calf), 18);
  assert.equal(buckleWidthOf({ ...calf, strapTaper: 'straight' }), 20);
  assert.equal(buckleWidthOf({ ...calf, strapTaper: 'strong' }), 16);
  assert.equal(buckleWidthOf({ ...calf, strap: 'nato', strapTaper: 'strong' }), 20, 'a pull-through strap is woven at one width');
  assert.equal(buckleWidthOf({ ...calf, strap: 'bracelet', braceletTaper: 'taper' }), 16);
  assert.equal(buckleWidthOf({ ...calf, strap: 'bracelet', braceletTaper: 'none' }), 18);
  for (const d of designs(120)) assert.equal(derive(d).buckleWidth, buckleWidthOf(d));
  const dims = (d) => techPack(d).dimensions.find((x) => x.label === 'Width at buckle').value;
  assert.equal(dims(calf), 18);
  assert.equal(dims({ ...calf, strapTaper: 'strong' }), 16);
  assert.match(validate({ ...calf, strap: 'nato', strapTaper: 'strong' }).map((i) => i.message).join(' '), /woven at one width/);
});

test('only physics refuses: a bracelet cannot take a pin buckle, and the reason is plain', () => {
  const bracelet = normalize({ ...DEFAULT_DESIGN, strap: 'bracelet', clasp: 'pin' });
  const issue = validate(bracelet).find((i) => i.id === 'clasp-pin');
  assert.equal(issue.level, 'error');
  assert.equal(issue.message, 'A pin buckle needs holes in the strap, and a metal band has none: it closes with a folding clasp.');
  assert.equal(autofix(bracelet).design.clasp, 'folding');
  assert.equal(claspOf(normalize({ ...DEFAULT_DESIGN, strap: 'bracelet' })), 'folding');
  // every metal, shape and finish can be built on every strap and every clasp that fits it
  for (const strap of Object.keys(OPTIONS.strap)) for (const clasp of Object.keys(OPTIONS.clasp)) {
    const fits = autofix({ ...gold, strap, clasp }).design;
    for (const f of BUCKLE_FIELDS.slice(1)) for (const v of Object.keys(OPTIONS[f])) {
      const d = normalize({ ...fits, [f]: v });
      assert.deepEqual(validate(d).filter((i) => i.level === 'error').map((i) => i.id), [], `${strap} ${fits.clasp} ${f}=${v}`);
      assert.equal(autofix(d).design[f], v);
    }
  }
});

test('the price follows the buckle: precious metal by weight, steel under a gold watch for less', () => {
  const mid = (d) => { const e = estimate(d); return (e.low + e.high) / 2; };
  const steelWatch = normalize({ ...DEFAULT_DESIGN, strap: 'calf' });
  assert.ok(mid({ ...steelWatch, buckleMetal: 'gold-yellow' }) > mid(steelWatch) + 400, 'a gold buckle on a steel watch costs its gold');
  assert.ok(mid({ ...steelWatch, buckleMetal: 'platinum' }) > mid(steelWatch) + 300);
  assert.ok(mid({ ...steelWatch, buckleMetal: 'dlc-black' }) > mid(steelWatch));
  assert.ok(mid({ ...steelWatch, buckleMetal: 'gold-yellow', clasp: 'folding' }) > mid({ ...steelWatch, buckleMetal: 'gold-yellow' }), 'a clasp holds more gold than a buckle');
  // on a gold watch a folding clasp is priced in gold; chosen in steel it is priced as steel
  assert.ok(mid({ ...gold, clasp: 'folding', buckleMetal: 'steel-316l' }) < mid({ ...gold, clasp: 'folding' }) - 500);
  assert.equal(mid({ ...gold, buckleMetal: 'gold-yellow' }), mid(gold), 'naming the case metal is the same as matching it');
  for (const d of designs(150)) { const e = estimate(d); assert.ok(Number.isFinite(e.low) && Number.isFinite(e.high) && e.low > 0 && e.high >= e.low, JSON.stringify(d)); }
  assert.match(validate({ ...steelWatch, buckleMetal: 'gold-rose' }).map((i) => i.message).join(' '), /buckle in 18K rose gold weighs about \d+ g/);
});

test('the watchmaker’s sheet, the label and the photograph say what was chosen', () => {
  const d = normalize({ ...gold, clasp: 'folding', buckleShape: 'square', buckleMetal: 'steel-316l', buckleFinish: 'brushed' });
  const rows = Object.fromEntries(choiceRows(d).map((r) => [r.label, r]));
  assert.equal(rows.Clasp.value, 'Folding clasp with safety');
  assert.equal(rows['Clasp made'].value, 'square frame, 316L steel, brushed, 18 mm inside width to take the strap, about 9 g');
  assert.equal(rows['Clasp made'].source, 'client');
  assert.equal(Object.fromEntries(choiceRows(gold).map((r) => [r.label, r]))['Buckle made'].source, 'proposed');
  const bom = techPack(d).billOfMaterials.find((b) => b.part === 'Clasp');
  assert.equal(bom.material, '316L steel');
  assert.match(bom.spec, /square frame, 316L steel, brushed, 18 mm/);
  assert.equal(techPack(gold).billOfMaterials.find((b) => b.part === 'Buckle').material, '18K yellow gold');
  assert.equal(buckleLabel(d), 'Clasp: folding clasp, square, 316L steel, brushed, 18 mm');
  assert.match(buildPrompt(d), /It closes with a square-cornered, flat-barred, brushed folding deployant clasp in 316L steel, 18 mm wide/);
  // every choice reaches the sheet
  for (const f of [...BUCKLE_FIELDS, 'strapTaper']) for (const v of Object.keys(OPTIONS[f])) {
    const other = normalize({ ...gold, [f]: v });
    if (other[f] !== gold[f]) assert.notEqual(JSON.stringify([choiceRows(other), techPack(other).dimensions]), JSON.stringify([choiceRows(gold), techPack(gold).dimensions]), `${f}=${v}`);
  }
  for (const x of designs(60)) for (const r of choiceRows(x)) assert.doesNotMatch(String(r.value), /NaN|undefined|\[object/);
});

test('the designer understands the buckle in plain words, and never mistakes it for the case', () => {
  const ask = (brief, from = gold) => sketch({ brief, current: from }).options[0].design;
  const steel = ask('change the buckle to steel');
  assert.deepEqual([steel.buckleMetal, steel.caseMaterial, steel.coating], ['steel-316l', 'gold-yellow', 'none']);
  assert.equal(ask('a folding clasp').clasp, 'folding');
  const square = ask('square buckle');
  assert.deepEqual([square.buckleShape, square.caseShape], ['square', 'round']);
  const back = ask('make the buckle match the case', normalize({ ...gold, buckleMetal: 'titanium-5', buckleFinish: 'brushed' }));
  assert.deepEqual([back.buckleMetal, back.buckleFinish], ['match', 'auto']);
  const two = ask('give it a rose gold tapered buckle and a black dial');
  assert.deepEqual([two.buckleMetal, two.buckleShape, two.caseMaterial], ['gold-rose', 'tang', 'gold-yellow']);
  assert.notEqual(two.dialColor, gold.dialColor);
  assert.deepEqual(buckleWish('a black brushed butterfly clasp').patch, { buckleMetal: 'dlc-black', buckleFinish: 'brushed', clasp: 'butterfly' });
  assert.equal(buckleWish('a steel case with a blue dial'), null);
  assert.deepEqual(buckleWish('a folding clasp in steel').patch, { clasp: 'folding', buckleMetal: 'steel-316l' }, 'words on both sides of the clasp');
  assert.deepEqual(buckleWish('butterfly clasp in white gold').patch, { clasp: 'butterfly', buckleMetal: 'gold-white' });
  assert.equal(buckleWish('make it bigger'), null);
  assert.match(sketch({ brief: 'change the buckle to steel', current: gold }).message, /buckle metal changed from Matched to the case to Steel/i);
  // a bracelet cannot take a pin buckle: the designer keeps the folding clasp and says why
  const refused = sketch({ brief: 'make it a pin buckle', current: normalize({ ...DEFAULT_DESIGN, strap: 'bracelet' }) });
  assert.notEqual(refused.options[0]?.design.clasp, 'pin');
  assert.match(JSON.stringify(refused), /pin buckle needs holes/i);
});

// ---------- picking on the 3D model, without a screen ----------
// A stand-in for the browser's canvas: enough for the model to be built, so its parts can be counted.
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
const THREE = await import('../public/vendor/three.module.js');

test('3D picking: every triangle of the model belongs to a part, and every part can be found, over random designs', () => {
  assert.deepEqual([...R3.PICK_PARTS].sort(), [...PART_KEYS].sort(), 'the model and the drawing know the same parts');
  const always = ['case', 'bezel', 'dial', 'markers', 'hands', 'crystal', 'crown', 'strap', 'buckle'];
  const seen = new Set();
  const all = [gold, normalize({ ...gold, clasp: 'butterfly', buckleShape: 'square' }), normalize({ ...DEFAULT_DESIGN, ...PRESETS.dive.patch, strap: 'bracelet', clasp: 'dive' }), ...designs(14, 23)];
  for (const d of all) {
    const census = R3.partCensus(d), note = JSON.stringify(d);
    assert.equal(census[''] ?? 0, 0, `triangles of no part: ${note}`);
    for (const key of Object.keys(census)) { assert.ok(PART_KEYS.includes(key), key); seen.add(key); }
    // numerals are traced from letters painted on a canvas, which this stand-in cannot paint: only batons and dots are counted here
    for (const key of always) if (key !== 'markers' || (['batons', 'dots'].includes(d.markers) && d.dialFinish !== 'skeleton')) assert.ok(census[key] > 0, `${key} cannot be picked: ${note}`);
    for (const n of Object.values(census)) assert.ok(Number.isFinite(n) && n >= 0);
  }
  for (const key of PART_KEYS) assert.ok(seen.has(key), `${key} never tagged`);
});

test('3D picking: the buckle is drawn differently for every type and shape', () => {
  const tris = (patch) => R3.partCensus(normalize({ ...gold, ...patch })).buckle;
  const types = ['pin', 'folding', 'butterfly', 'micro', 'dive'].map((clasp) => tris({ clasp, strap: 'rubber' }));
  assert.equal(new Set(types).size, types.length, `one drawing per type: ${types}`);
  const shapes = Object.keys(OPTIONS.buckleShape).map((buckleShape) => tris({ buckleShape }));
  assert.ok(shapes[1] !== shapes[0], 'the square buckle is its own shape');
  const clasps = ['folding', 'butterfly', 'micro', 'dive'].map((clasp) => tris({ clasp, strap: 'bracelet' }));
  assert.equal(new Set(clasps).size, clasps.length, `one bracelet clasp per type: ${clasps}`);
});

test('3D picking: a ray finds the part, through merged meshes and through glass', () => {
  const root = new THREE.Group(), mark = R3.partMarker(root);
  const steel = new THREE.MeshBasicMaterial(), glass = new THREE.MeshBasicMaterial({ transparent: true });
  const box = (x, z, material, size = 2) => { const m = new THREE.Mesh(new THREE.BoxGeometry(size, size, 0.2), material); m.position.set(x, 0, z); root.add(m); return m; };
  mark('case'); box(-6, 0, steel);
  mark('dial'); box(0, 0, steel, 4);
  mark('hands'); box(0, 1, steel, 0.6);
  mark('crystal'); box(0, 3, glass, 6);
  mark('buckle'); box(6, 0, steel);
  const stray = box(12, 0, steel);
  mark(null);
  assert.equal(stray.userData.part, 'buckle');
  assert.equal(R3.partOf(stray), 'buckle');
  assert.equal(R3.partOf(new THREE.Object3D()), null);
  root.updateMatrixWorld(true);
  const ray = new THREE.Raycaster(), down = new THREE.Vector3(0, 0, -1);
  const at = (x, y = 0) => { ray.set(new THREE.Vector3(x, y, 50), down); return R3.pickPart(ray.intersectObject(root, true), down)?.key ?? null; };
  assert.equal(at(-6), 'case');
  assert.equal(at(6), 'buckle');
  assert.equal(at(0), 'hands', 'through the glass, the nearest thing under it');
  assert.equal(at(1.5), 'dial', 'through the glass, to the dial');
  assert.equal(at(2.6), 'crystal', 'where nothing lies under the glass, the glass itself');
  assert.equal(at(30), null, 'off the watch');
  assert.equal(R3.pickPart([], down), null);
  // a hit on a merged mesh is found by its run of vertices
  const merged = { object: { userData: { merged: true, parts: [[0, 30, 'case'], [30, 60, 'strap'], [90, 12, 'buckle']] }, material: steel }, faceIndex: 0 };
  assert.equal(R3.partAtHit(merged), 'case');
  assert.equal(R3.partAtHit({ ...merged, faceIndex: 10 }), 'strap');
  assert.equal(R3.partAtHit({ ...merged, faceIndex: 29 }), 'strap');
  assert.equal(R3.partAtHit({ ...merged, faceIndex: 30 }), 'buckle');
  assert.equal(R3.partAtHit({ ...merged, faceIndex: 99 }), null);
  assert.equal(R3.partAtHit(null), null);
});

// ---------- strap details: loops, holes, loose end and tip ----------
test('strap details are real choices: they normalise, default to the usual strap, reach the sheet and change the 3D strap', async () => {
  const { strapHolesOf, strapTailOf } = await import('../public/js/catalog.js');
  const FIELDS = ['strapKeepers', 'strapHoles', 'strapTail', 'strapTip'];
  assert.deepEqual(FIELDS.map((f) => DEFAULT_DESIGN[f]), ['both', 'six', 'regular', 'pointed']);
  for (const f of FIELDS) {
    assert.ok(partFields('strap').includes(f), f);
    assert.equal(shownAs(f), 'drawn');
    assert.deepEqual(KNOWHOW.strap.decisions.find((x) => x.key === f).options.map((o) => o.value).sort(), Object.keys(OPTIONS[f]).sort(), f);
    assert.equal(normalize({ ...gold, [f]: 'nonsense' })[f], DEFAULT_DESIGN[f]);
    for (const v of Object.keys(OPTIONS[f])) {
      const d = normalize({ ...gold, [f]: v });
      assert.equal(d[f], v);
      assert.deepEqual(validate(d).filter((i) => i.level === 'error'), [], `${f}=${v}`);
      if (v !== DEFAULT_DESIGN[f]) {
        assert.notEqual(JSON.stringify([choiceRows(d), techPack(d).dimensions]), JSON.stringify([choiceRows(gold), techPack(gold).dimensions]), `${f}=${v} reaches the sheet`);
        // a loop or a hole more or less changes what the model is made of; a longer end or another tip only moves it
        if (f === 'strapHoles' || (f === 'strapKeepers' && v !== 'two')) assert.notEqual(JSON.stringify(R3.partCensus(d)), JSON.stringify(R3.partCensus(gold)), `${f}=${v} is drawn`);
        else assert.ok(R3.partCensus(d).strap > 0);
      }
    }
  }
  assert.deepEqual(strapHolesOf(gold), [6, 6]);
  assert.deepEqual(strapHolesOf({ strapHoles: 'ten' }), [10, 4]);
  assert.deepEqual([strapTailOf({ strapTail: 'short' }), strapTailOf(gold), strapTailOf({ strapTail: 'long' })], [-8, 0, 10]);
  const dim = (d, label) => techPack(d).dimensions.find((x) => x.label === label).value;
  assert.equal(dim(normalize({ ...gold, strapHoles: 'eight' }), 'Pin holes'), 8);
  assert.equal(dim(normalize({ ...gold, strapTail: 'long' }), 'Long piece length (holes)'), dim(gold, 'Long piece length (holes)') + 10);
  assert.match(choiceRows(normalize({ ...gold, strapTip: 'square', strapKeepers: 'two' })).find((r) => r.label === 'Strap details').value, /two sliding loops; 6 holes, 6 mm apart; regular loose end, square tip/);
  // a metal band has none of these
  assert.equal(choiceRows(normalize({ ...DEFAULT_DESIGN, strap: 'bracelet' })).some((r) => r.label === 'Strap details'), false);
});

test('a bracelet in 3D narrows to the width the engine gives its clasp, and every clasp frames itself for the close view', () => {
  for (const patch of [{ strap: 'bracelet', braceletTaper: 'taper' }, { strap: 'bracelet', braceletTaper: 'none' }, { strap: 'calf', clasp: 'folding' }, { strap: 'rubber', clasp: 'butterfly' }, { strap: 'calf' }]) {
    const d = autofix({ ...DEFAULT_DESIGN, ...patch }).design;
    const spot = R3.claspSpot(d);
    assert.ok(spot && [spot.at.x, spot.at.y, spot.at.z, spot.r].every(Number.isFinite) && spot.r > 10 && spot.r < 45, JSON.stringify(patch));
    assert.ok(spot.at.z < -20, 'the clasp is behind the wrist, never against the case back');
    if (d.strap === 'bracelet') assert.equal(spot.width, buckleWidthOf(d));
  }
});
