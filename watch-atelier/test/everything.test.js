// Everything buyers ask for: every newer choice is a real value that normalises, validates, prices, draws and reaches the spec.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CALIBERS, CASE_MATERIALS, BEZELS, GEMS, OPTIONS, WR, DEFAULT_DESIGN, PRESETS } from '../public/js/catalog.js';
import { autofix, derive, isBuildable, normalize, validate, settle } from '../public/js/engine.js';
import { renderTop, renderSide, PART_KEYS, partFields } from '../public/js/render.js';
import * as G from '../public/js/guide.js';
import { techPack, choiceRows } from '../public/js/techpack.js';
import { KNOWHOW, CROSS } from '../public/js/knowhow.js';
import { questionsFor } from '../public/js/ui/parts.js';
import { sketch, facts } from '../public/js/designer.js';

const NEW_FIELDS = G.NEWER_FIELDS.filter((f) => f !== 'thicknessTarget');
const NEW_VALUES = { caliber: ['sellita-sw280-1', 'miyota-9130', 'sellita-sw500-1', 'epson-vs42'], caseMaterial: ['gold-14k', 'steel-hardened'], gem: ['emerald'], coating: ['pvd-rose'], dialFinish: ['gradient'], dialLayout: ['sandwich'],
  lume: ['cream'], handColor: ['blue-painted'], crownPosition: ['9'], strap: ['silicone', 'canvas'] };

function designs(count, from = 11) {
  let seed = from;
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const pick = (list) => list[Math.floor(rnd() * list.length)];
  return Array.from({ length: count }, () => {
    const d = { ...DEFAULT_DESIGN };
    for (const [k, map] of Object.entries(OPTIONS)) d[k] = pick(Object.keys(map));
    Object.assign(d, { caliber: pick(Object.keys(CALIBERS)), caseMaterial: pick(Object.keys(CASE_MATERIALS)), bezel: pick(Object.keys(BEZELS)), gem: pick(Object.keys(GEMS)), waterResistance: Number(pick(Object.keys(WR))),
      caseDiameter: 34 + Math.floor(rnd() * 12), dateWindow: rnd() > 0.4, thicknessTarget: rnd() > 0.7 ? 8 + Math.floor(rnd() * 8) : 0 });
    return d;
  });
}
const top = (d) => renderTop(d).replace(/\bw\d+/g, 'w'); // the drawing without its per-call gradient ids
const clean = (text, at) => assert.doesNotMatch(String(text), /NaN|undefined|Infinity|\[object/, at);

test('every new field is in the catalogue with a default, and a design saved before them loads on those defaults', () => {
  for (const f of NEW_FIELDS) { assert.ok(OPTIONS[f], f); assert.ok(Object.hasOwn(OPTIONS[f], DEFAULT_DESIGN[f]), `${f} default`); }
  for (const [f, values] of Object.entries(NEW_VALUES)) for (const v of values) assert.ok(Object.hasOwn(f === 'caliber' ? CALIBERS : f === 'caseMaterial' ? CASE_MATERIALS : f === 'gem' ? GEMS : OPTIONS[f], v), `${f}=${v}`);
  const old = Object.fromEntries(Object.entries({ ...DEFAULT_DESIGN, ...PRESETS.dive.patch }).filter(([k]) => !NEW_FIELDS.includes(k) && k !== 'thicknessTarget'));
  const loaded = normalize(old);
  for (const f of NEW_FIELDS) assert.equal(loaded[f], DEFAULT_DESIGN[f], f);
  assert.equal(loaded.thicknessTarget, 0);
  assert.equal(top(loaded), top(normalize({ ...old, ...Object.fromEntries(NEW_FIELDS.map((f) => [f, DEFAULT_DESIGN[f]])) })));
  assert.equal(normalize({ accuracy: 'atomic', clasp: 7, thicknessTarget: 'thin' }).accuracy, DEFAULT_DESIGN.accuracy, 'an unknown value falls back');
  assert.equal(normalize({ thicknessTarget: 'thin' }).thicknessTarget, 0);
});

test('every new value normalises, can be made buildable, prices, draws without NaN and reaches the watchmaker’s sheet', () => {
  const one = [];
  for (const f of NEW_FIELDS) for (const v of Object.keys(OPTIONS[f])) one.push([f, v]);
  for (const [f, values] of Object.entries(NEW_VALUES)) for (const v of values) one.push([f, v]);
  const bases = [DEFAULT_DESIGN, { ...DEFAULT_DESIGN, ...PRESETS.dive.patch }, { ...DEFAULT_DESIGN, ...PRESETS.dress.patch }, { ...DEFAULT_DESIGN, caseMaterial: 'gold-yellow', coating: 'none', strap: 'calf', caliber: 'sellita-sw200-1' },
    { ...DEFAULT_DESIGN, dialFinish: 'guilloche', bezel: 'gemset', gem: 'lab-diamond', strap: 'bracelet', caliber: 'sellita-sw200-1' }];
  // a value that only makes sense on some watches (a hallmark on gold, say) must hold on at least one of them
  for (const [f, v] of one) assert.ok(bases.some((base) => autofix({ ...base, [f]: v }).design[f] === v), `${f}=${v} is never kept`);
  for (const base of bases) for (const [f, v] of one) {
    const at = `${f}=${v}`;
    const fixed = autofix({ ...base, [f]: v }).design;
    assert.ok(isBuildable(fixed), `${at}: ${validate(fixed).filter((i) => i.level === 'error').map((i) => i.id)}`);
    const est = G.estimate(fixed);
    assert.ok(Number.isFinite(est.low) && Number.isFinite(est.high) && est.low > 0 && est.high >= est.low, `${at} price`);
    clean(renderTop(fixed), `${at} top`); clean(renderSide(fixed), `${at} side`);
    const pack = techPack(fixed);
    clean(JSON.stringify(pack), `${at} sheet`);
    for (const r of choiceRows(fixed)) { assert.ok(r.label && r.value, `${at} row`); clean(r.value, `${at} row ${r.label}`); }
  }
});

test('a new choice changes the price, the drawing or the sheet: none is accepted silently', () => {
  const sheet = (d) => JSON.stringify([choiceRows(d), techPack(d)]);
  const bases = [normalize({ ...DEFAULT_DESIGN, ...PRESETS.dive.patch, strap: 'bracelet' }), normalize({ ...DEFAULT_DESIGN, ...PRESETS.dress.patch, strap: 'calf', bezel: 'gemset', gem: 'lab-diamond', dialFinish: 'guilloche' }),
    normalize({ ...DEFAULT_DESIGN, caseMaterial: 'gold-yellow', coating: 'none', caliber: 'sellita-sw200-1' })];
  for (const f of NEW_FIELDS) {
    const seen = bases.some((base) => Object.keys(OPTIONS[f]).some((v) => { const d = normalize({ ...base, [f]: v }); return d[f] !== base[f] && sheet(d) !== sheet(base); }));
    assert.ok(seen, `${f} never reaches the sheet`);
  }
  // what a real watch shows is drawn; what it cannot show is a stated fact; the rest carries the tag
  for (const f of NEW_FIELDS) assert.ok(['drawn', 'fact', 'later'].includes(G.shownAs(f)), f);
  const visible = { bezelInsert: 'aluminium', datePosition: 'at-6', dateDisc: 'black', markerMake: 'printed', lumeDial: 'full', handLume: 'plain', crownGuards: 'guards', braceletTaper: 'taper' };
  for (const [f, v] of Object.entries(visible)) {
    assert.equal(G.shownAs(f), 'drawn', f);
    const base = normalize({ ...DEFAULT_DESIGN, ...PRESETS.dive.patch, strap: 'bracelet', dateWindow: true, caliber: 'tmi-nh35a' });
    assert.notEqual(top(normalize({ ...base, [f]: v })), top(base), `${f}=${v} is drawn`);
  }
  for (const [f, v] of [['caliber', 'sellita-sw280-1'], ['caliber', 'miyota-9130'], ['dialFinish', 'gradient'], ['dialLayout', 'sandwich'], ['crownPosition', '9'], ['strap', 'silicone'], ['strap', 'canvas'], ['handColor', 'blue-painted'], ['lume', 'cream'], ['coating', 'pvd-rose']]) {
    const base = normalize(DEFAULT_DESIGN);
    assert.notEqual(top(autofix({ ...base, [f]: v }).design), top(base), `${f}=${v} is drawn`);
  }
  // the buckle and clasp are drawn now (in the 3D model), so a clasp no longer carries the tag
  const later = G.notShown(normalize({ ...DEFAULT_DESIGN, clasp: 'micro', strapBars: 'quick', movementDecor: 'decorated', caliber: 'sellita-sw200-1' }));
  assert.deepEqual(later.map((n) => n.field).sort(), [], 'quick-release bars and the movement decoration are drawn now too (Back view and 3D)');
  assert.doesNotMatch(JSON.stringify(choiceRows(normalize({ ...DEFAULT_DESIGN, strapBars: 'quick' }))), /not shown in the drawing yet/);
  assert.doesNotMatch(JSON.stringify(choiceRows(normalize({ ...DEFAULT_DESIGN, clasp: 'micro' }))), /not shown in the drawing yet/);
  assert.equal(G.notShown(normalize(DEFAULT_DESIGN)).length, 0, 'a design on the defaults has nothing undrawn');
});

test('random designs with the new fields draw, price and document without a bad number', () => {
  for (const raw of designs(160)) {
    const d = settle(raw).design; // knock-on effects: where two parts meet and there are several ways out, the recommended one is taken
    assert.ok(isBuildable(d), JSON.stringify(validate(d).filter((i) => i.level === 'error').map((i) => i.id)));
    clean(renderTop(d), 'top'); clean(renderSide(d), 'side');
    const est = G.estimate(d);
    assert.ok(Number.isFinite(est.low) && est.high >= est.low && est.low > 0);
    clean(JSON.stringify(techPack(d)), 'sheet');
    clean(JSON.stringify([G.buyerNotes(d), G.originLabel(d), G.movementWords(d), G.weightWords(d), G.accuracyPromise(d), facts(d)]), 'words');
    const x = derive(d);
    if (d.thicknessTarget) assert.ok(x.thickness <= d.thicknessTarget + 1e-9, `thickness ${x.thickness} over the limit ${d.thicknessTarget}`);
  }
});

test('only physics refuses: a thickness limit, a chronometer, a Swiss label', () => {
  const thin = autofix({ ...DEFAULT_DESIGN, ...PRESETS.dive.patch, thicknessTarget: 6 });
  assert.ok(thin.design.thicknessTarget > 6, 'the limit moves to the thinnest this watch can be');
  assert.ok(derive(thin.design).thickness <= thin.design.thicknessTarget);
  assert.ok(validate(normalize({ ...DEFAULT_DESIGN, ...PRESETS.dive.patch, thicknessTarget: 6 })).some((i) => i.id === 'thickness-target' && /\d mm/.test(i.message)));
  const nonSwiss = Object.keys(CALIBERS).find((k) => CALIBERS[k].origin !== 'Switzerland' && CALIBERS[k].type === 'automatic');
  assert.notEqual(autofix({ ...DEFAULT_DESIGN, caliber: nonSwiss, accuracy: 'chronometer' }).design.accuracy, 'chronometer');
  assert.equal(autofix({ ...DEFAULT_DESIGN, caliber: 'sellita-sw200-1', accuracy: 'chronometer' }).design.accuracy, 'chronometer');
  // the label is information: claimed only when movement, assembly and most of the value are Swiss
  for (const raw of designs(120, 5)) {
    const d = autofix(raw).design, label = G.originLabel(d);
    assert.ok(label.line.length > 10);
    if (CALIBERS[d.caliber].origin !== 'Switzerland' || d.assembly !== 'switzerland') assert.doesNotMatch(label.line, /^(This watch (may|can) (be|carry)[^.]*Swiss made|Swiss made\b)/i, label.line);
    if (label.label === 'Swiss made') { assert.equal(CALIBERS[d.caliber].origin, 'Switzerland'); assert.equal(d.assembly, 'switzerland'); }
  }
  const swiss = G.originLabel(normalize({ ...DEFAULT_DESIGN, caliber: 'sellita-sw200-1', assembly: 'switzerland', caseOrigin: 'switzerland', dialOrigin: 'switzerland', handsOrigin: 'switzerland', strapOrigin: 'switzerland' }));
  assert.equal(swiss.label, 'Swiss made');
  assert.equal(G.originLabel(normalize({ ...DEFAULT_DESIGN, caliber: nonSwiss, assembly: 'switzerland', caseOrigin: 'switzerland' })).label ?? null, null);
});

test('the movement is said in plain words with where it is made', () => {
  for (const [key, c] of Object.entries(CALIBERS)) {
    const w = G.movementWords(normalize({ ...DEFAULT_DESIGN, caliber: key }));
    assert.ok(w.plain.includes(`made in ${c.origin}`), `${key}: ${w.plain}`);
    assert.equal(w.model, c.name);
    assert.doesNotMatch(w.plain, /undefined/);
  }
  assert.match(G.movementWords(normalize({ ...DEFAULT_DESIGN, caliber: 'epson-vs42' })).plain, /^Light-powered/);
  assert.match(G.movementWords(normalize({ ...DEFAULT_DESIGN, caliber: 'sellita-sw280-1' })).plain, /moon phase/i);
});

test('a panel asks at most three questions first, in the know-how’s words, and keeps the rest behind More choices', () => {
  for (const base of [DEFAULT_DESIGN, { ...DEFAULT_DESIGN, ...PRESETS.dive.patch }, { ...DEFAULT_DESIGN, ...PRESETS.dress.patch }, { ...DEFAULT_DESIGN, ...PRESETS.chrono.patch }]) for (const key of PART_KEYS) {
    const d = autofix(base).design, rows = questionsFor(key, d), main = rows.filter((r) => r.main);
    assert.ok(main.length <= 3, `${key}: ${main.length} first questions`);
    if (key !== 'movement') assert.ok(main.length >= 1, `${key} asks something first`);
    for (const r of rows) { assert.ok(r.question && /\?$|^[A-Z]/.test(r.question), `${key}.${r.field} has a question`); if (!r.main && r.kind !== 'engine') assert.ok(r.group, `${key}.${r.field} sits under a sub-heading`); }
    const asked = new Set(rows.map((r) => r.field));
    for (const f of partFields(key).filter((f) => NEW_FIELDS.includes(f))) if (OPTIONS[f] && rows.length) assert.ok(asked.has(f) || rows.every((r) => r.field !== f), f);
  }
  // every new field has a question in some panel when its conditions hold
  const everywhere = new Set();
  for (const raw of designs(200, 3)) for (const key of PART_KEYS) for (const r of questionsFor(key, autofix(raw).design)) everywhere.add(r.field);
  for (const f of [...NEW_FIELDS, 'thicknessTarget']) assert.ok(everywhere.has(f), `${f} is never asked`);
});

test('nothing in the know-how is left missing except what truly cannot be offered', () => {
  const missing = [];
  for (const [part, entry] of Object.entries(KNOWHOW)) for (const dec of entry.decisions) {
    if (dec.missing) missing.push(`${part}.${dec.key}`);
    for (const o of dec.options ?? []) if (o.missing) missing.push(`${part}.${dec.key}=${o.value}`);
  }
  // a loose German movement is not sold to outside makers; the maker's own name on the dial is agreed with the chosen maker
  assert.equal(missing.length, 2, missing.join(', '));
  assert.ok(missing.some((m) => /germany/i.test(m)) && missing.some((m) => /maker/i.test(m)), missing.join(', '));
  for (const c of Object.values(CROSS)) assert.notEqual(c.missing, true);
});

test('the chat understands the new choices and answers what buyers ask in two short sentences', () => {
  const base = normalize({ ...DEFAULT_DESIGN, ...PRESETS.dive.patch });
  const said = (brief) => sketch({ brief, current: base }).options[0].design;
  assert.equal(said('add a moon phase').caliber, 'sellita-sw280-1');
  assert.equal(said('make it solar').caliber, 'epson-vs42');
  assert.equal(said('put the crown on the left').crownPosition, '9');
  assert.equal(said('add crown guards').crownGuards, 'guards');
  assert.equal(said('an aluminium insert').bezelInsert, 'aluminium');
  assert.equal(said('a silicone strap with quick release').strapBars, 'quick');
  assert.equal(said('move the date to 6').datePosition, 'at-6');
  assert.equal(said('a fumé dial').dialFinish, 'gradient');
  assert.equal(said('make it 14k gold').caseMaterial, 'gold-14k');
  const cert = said('chronometer accuracy');
  assert.equal(cert.accuracy, 'chronometer'); assert.equal(CALIBERS[cert.caliber].origin, 'Switzerland'); assert.equal(CALIBERS[cert.caliber].chrono ?? false, CALIBERS[base.caliber].chrono ?? false);
  for (const [q, re] of [['what does 100 m water resistance mean?', /100 m/], ['is sapphire worth it?', /sapphire.*scratch/i], ['where is it made?', /movement from|made in/i], ['how accurate is it?', /seconds a day/],
    ['will it hold its value?', /resells|value/], ['what is a deployant clasp?', /folding clasp/i], ['what if I change my mind?', /approve|change/], ['what papers do I get?', /serial|sheet/]]) {
    const r = sketch({ brief: q, current: base });
    assert.match(r.message, re, q);
    assert.ok(r.message.split(/(?<=[.!?])\s+/).length <= 3, `${q}: ${r.message}`);
    assert.doesNotMatch(r.message, /\bDone\b/, q);
  }
  assert.equal(G.buyerAnswer('make the dial blue', base, KNOWHOW), null, 'a request is not a question');
});
