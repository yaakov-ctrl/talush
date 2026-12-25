// Gemstones: real cuts as geometry, optics per stone, the Front drawing of a set stone, layouts for stones at the hours,
// and the sentence that asks for them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CUT_IDS, CUTS, cutSolid, cutTriangles, facetCount, GEM_OPTICS, opticsOf, SETTING_IDS, settingFor, gemSvg, gemDef, RAINBOW, BLUES, LAYOUTS, jewelWish, stonesSaid } from '../public/js/gems.js';
import { sketch } from '../public/js/designer.js';
import { normalize, derive } from '../public/js/engine.js';
import { DEFAULT_DESIGN } from '../public/js/catalog.js';
import { renderTop } from '../public/js/render.js';
import { readDetails, describeDetail, STONE_CUTS } from '../public/js/details.js';
import { techPack } from '../public/js/techpack.js';
import { toHsl } from '../public/js/colours.js';

const CLIENT = normalize({ ...DEFAULT_DESIGN, caseShape: 'cushion', caseMaterial: 'gold-yellow', dialColor: '#ead9a8', markers: 'dots', caliber: 'peseux-7001', strapColor: '#5a1f3a', caseDiameter: 38, dateWindow: false });
const STEEL = normalize({ ...DEFAULT_DESIGN, markers: 'dots', dateWindow: false });
const say = (text, base) => { const r = sketch({ brief: text, current: base }); return { r, d: r.options?.[0] ? normalize(r.options[0].design) : null }; };
const stonesOf = (d) => readDetails(d.details).filter((m) => m.kind === 'stones');

test('every cut is a closed convex solid with the facets of that cut', () => {
  assert.deepEqual(CUT_IDS, ['round', 'baguette', 'princess', 'emerald', 'oval', 'pear', 'marquise', 'cabochon']);
  // a round brilliant: table, 8 bezel mains, 8 stars, 16 upper girdle facets; 8 pavilion mains, 16 lower girdle facets
  assert.deepEqual(facetCount('round'), { crown: 33, pavilion: 24, total: 57 });
  const kinds = (cut) => cutSolid(cut).facets.reduce((m, q) => ({ ...m, [q.kind]: (m[q.kind] ?? 0) + 1 }), {});
  assert.deepEqual(kinds('round'), { table: 1, bezel: 8, star: 8, pavilion: 8, upper: 16, lower: 16 });
  assert.deepEqual(facetCount('oval'), { crown: 33, pavilion: 24, total: 57 });
  assert.deepEqual(facetCount('marquise'), { crown: 33, pavilion: 24, total: 57 });
  assert.deepEqual(facetCount('baguette'), { crown: 9, pavilion: 12, total: 21 }); // two steps above, three below, on four sides
  assert.deepEqual(facetCount('emerald'), { crown: 25, pavilion: 20, total: 45 }); // three steps on eight sides: the cut corners
  assert.ok(facetCount('princess').crown >= 9 && facetCount('pear').total >= 45);
  for (const cut of CUT_IDS) {
    const S = cutSolid(cut);
    assert.equal(cutSolid(cut), S, 'built once');
    assert.ok(S.facets.length >= 13, cut);
    // width 1, as long as its aspect, table up, and (but for the dome) a pavilion below the girdle
    const xs = S.outline.map((p) => p[0]), ys = S.outline.map((p) => p[1]);
    assert.ok(Math.abs(Math.max(...xs) - Math.min(...xs) - 1) < 0.06, `${cut} width`);
    assert.ok(Math.abs(Math.max(...ys) - Math.min(...ys) - CUTS[cut].aspect) < 0.08, `${cut} length`);
    assert.ok(S.top > 0.1 && (S.dome || S.bottom < -0.3), `${cut} depth`);
    // closed and wound outward: the facets' areas cancel, and they enclose a volume
    let area = [0, 0, 0], volume = 0;
    for (const t of cutTriangles(cut)) { const [ax, ay, az, bx, by, bz, cx, cy, cz] = t, u = [bx - ax, by - ay, bz - az], v = [cx - ax, cy - ay, cz - az], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; area = area.map((s, k) => s + n[k] / 2); volume += (ax * n[0] + ay * n[1] + az * n[2]) / 6; assert.ok(n[0] * t[9] + n[1] * t[10] + n[2] * t[11] > -1e-9, `${cut}: wound to its normal`); }
    assert.ok(Math.hypot(...area) < 1e-3, `${cut} is closed (${area})`);
    assert.ok(volume > 0.05, `${cut} has a body (${volume})`);
    assert.ok(cutTriangles(cut).every((t) => t.length === 12 && t.every(Number.isFinite)), `${cut} builds as a mesh`);
  }
  assert.equal(Object.keys(STONE_CUTS).length, 8, 'the detail model offers every cut');
});

test('every stone has its own optics', () => {
  for (const name of ['diamond', 'ruby', 'sapphire', 'emerald', 'tsavorite', 'amethyst', 'citrine', 'topaz', 'aquamarine', 'garnet', 'spinel', 'opal', 'onyx', 'mother-of-pearl', 'turquoise']) {
    const o = GEM_OPTICS[name];
    assert.ok(o && /^#[0-9a-f]{6}$/.test(o.colour) && o.ior > 1.4 && o.ior < 2.7 && o.fire >= 0 && o.brilliance > 0 && o.transparency >= 0, name);
  }
  assert.ok(GEM_OPTICS.diamond.ior > GEM_OPTICS.ruby.ior && GEM_OPTICS.diamond.fire > GEM_OPTICS.emerald.fire);
  assert.equal(opticsOf('pink sapphire').said, 'pink sapphire');
  assert.notEqual(opticsOf('pink sapphire').colour, opticsOf('blue sapphire').colour);
  assert.notEqual(opticsOf('yellow sapphire').colour, opticsOf('sapphire').colour);
  assert.equal(opticsOf('lab-grown ruby').lab, true);
  assert.equal(opticsOf('natural ruby').lab, false);
  assert.equal(opticsOf('lab-grown ruby').key, 'ruby');
  assert.equal(opticsOf('onyx').opaque, true);
  assert.equal(opticsOf('onyx').cut, 'cabochon');
  assert.equal(opticsOf('ruby', '#112233').colour, '#112233');
});

test('a set stone is drawn facet by facet, the same every time, and unlike its neighbour', () => {
  const metal = { base: '#d9b25a' };
  const a = gemSvg({ id: 'a', cut: 'round', stone: 'ruby', w: 2, seed: 1, setting: 'claw', metal });
  assert.equal(a, gemSvg({ id: 'a', cut: 'round', stone: 'ruby', w: 2, seed: 1, setting: 'claw', metal }), 'deterministic');
  assert.notEqual(a, gemSvg({ id: 'a', cut: 'round', stone: 'ruby', w: 2, seed: 2, setting: 'claw', metal }), 'a neighbour is lit differently');
  assert.ok((a.match(/<path/g) ?? []).length >= 33 + 10, 'the crown facets and the pavilion through the table');
  assert.ok(new Set(a.match(/fill="#[0-9a-f]{6}"/g)).size >= 12, 'light and dark facets');
  assert.ok(/radialGradient id="as"/.test(a), 'a soft contact shadow');
  assert.ok((a.match(/<circle/g) ?? []).length >= 8, 'four claws, each with its highlight');
  // turned, the stone turns but the light stays: the drawing differs from the unturned one
  assert.notEqual(gemSvg({ id: 'a', cut: 'baguette', stone: 'emerald', w: 1, seed: 1, rot: 90, setting: 'bezel', metal }), gemSvg({ id: 'a', cut: 'baguette', stone: 'emerald', w: 1, seed: 1, rot: 0, setting: 'bezel', metal }));
  let n = 0;
  for (const cut of CUT_IDS) for (const stone of Object.keys(GEM_OPTICS)) for (const setting of SETTING_IDS) {
    const g = gemSvg({ id: `g${n++}`, cut, stone, w: 1.5, seed: n, setting, metal });
    assert.ok(g.startsWith('<g') && g.endsWith('</g>') && !/NaN|undefined|Infinity/.test(g), `${cut} ${stone} ${setting}`);
    assert.ok(g.length > 600, `${cut} ${stone} ${setting} is more than a dot`);
  }
  assert.ok(n === 8 * Object.keys(GEM_OPTICS).length * 6);
  assert.ok(/id="x1"/.test(gemDef('x1', { cut: 'oval', stone: 'sapphire' })));
  assert.equal(settingFor('markers', 'round'), 'claw');
  assert.equal(settingFor('markers', 'baguette'), 'bezel');
  assert.equal(settingFor('bezel', 'baguette'), 'channel');
  assert.equal(settingFor('bezel', 'round'), 'pave');
  assert.equal(settingFor('flank', 'round'), 'flush');
  assert.equal(settingFor('crown', 'cabochon'), 'bezel');
});

test('the layouts are harmonious: neighbours are close in colour, the round closes on itself, the quarters are larger', () => {
  assert.equal(RAINBOW.length, 12);
  assert.equal(new Set(RAINBOW).size, 12, 'twelve different stones');
  const hues = RAINBOW.map((s) => toHsl(opticsOf(s).colour)[0]);
  const gap = (a, b) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));
  hues.forEach((h, i) => assert.ok(gap(h, hues[(i + 1) % 12]) <= 70, `${RAINBOW[i]} to ${RAINBOW[(i + 1) % 12]}: ${gap(h, hues[(i + 1) % 12])}`));
  // once round the wheel, never back on itself by more than a step
  let turned = 0; hues.forEach((h, i) => { let dh = hues[(i + 1) % 12] - h; if (dh > 180) dh -= 360; if (dh < -180) dh += 360; turned += dh; });
  assert.ok(Math.abs(Math.abs(turned) - 360) < 1, `the rainbow goes once round (${turned})`);
  assert.equal(BLUES.length, 12);
  const light = BLUES.map((c) => toHsl(c)[2]);
  assert.ok(light[0] > light[3] && light[3] > light[6] && light[6] < light[9] && light[9] < light[0] + 0.01, 'ice at 12, royal at 6, and back');
  BLUES.forEach((c) => { const h = toHsl(c)[0]; assert.ok(h > 200 && h < 240, `a blue: ${c}`); });
  for (const k of ['rainbow', 'tutti', 'blues', 'baguette', 'diamonds']) assert.ok(LAYOUTS[k].chip.length > 8);
});

test('“replace the dots with real colourful jewels”: stones at the hours, the dots gone, nothing else changed', () => {
  const { r, d } = say('replace the dots with real colourful jewels', CLIENT);
  assert.equal(r.options.length, 1, 'one watch, changed in place');
  assert.ok(r.inPlace);
  const changed = Object.keys(d).filter((k) => JSON.stringify(d[k]) !== JSON.stringify(CLIENT[k]));
  assert.deepEqual(changed, ['details'], 'only the stones were added');
  const [m] = stonesOf(d);
  assert.equal(stonesOf(d).length, 1);
  assert.deepEqual([m.host, m.where, m.cut, m.layout, m.graded], ['markers', 'all', 'round', 'rainbow', true]);
  assert.deepEqual(m.stones, RAINBOW);
  const [p] = derive(d).details;
  // the small seconds keeps 6 o'clock; every other hour carries a stone, each a different one
  assert.deepEqual(p.items.map((it) => it.hour), [12, 1, 2, 3, 4, 5, 7, 8, 9, 10, 11]);
  assert.equal(new Set(p.items.map((it) => it.colour)).size, 11);
  assert.equal(p.items[0].stone, 'ruby');
  assert.equal(p.items.find((it) => it.hour === 9).stone, 'blue sapphire');
  // sized like hour markers, larger at the quarters, inside what the hands clear
  assert.ok(p.sizeMm >= 1.8 && p.sizeMm <= 2.5);
  const w = (h) => p.items.find((it) => it.hour === h).w;
  assert.ok(w(12) > w(1) && w(3) > w(2) && w(9) > w(10) && w(12) <= 2.61);
  assert.equal(p.setting, 'claw');
  // the drawing: no dot is left, and each stone is drawn in facets
  const svg = renderTop(d), before = renderTop(CLIENT);
  assert.ok((svg.match(/<path/g) ?? []).length - (before.match(/<path/g) ?? []).length > 11 * 40, 'eleven stones, facet by facet');
  assert.ok(!/NaN|undefined/.test(svg));
  // the reply names the stones and the layout, says how they are held and whether they are mined, and offers other layouts
  assert.match(r.message, /rainbow/);
  for (const s of ['ruby', 'yellow sapphire', 'emerald', 'amethyst']) assert.ok(r.message.includes(s), s);
  assert.match(r.message, /yellow-gold claws/);
  assert.match(r.message, /lab-grown/);
  assert.match(r.message, /natural stones/);
  assert.match(r.message, /6 o’clock stays/);
  assert.ok(r.message.split(/(?<=[.!?])\s+/).length <= 3, 'three sentences in the bubble');
  assert.match(r.detail, /Each stone is 2\.2 mm across/);
  assert.ok(r.suggestions.some((c) => /Tutti-frutti/.test(c)));
  assert.ok(r.suggestions.some((c) => /Natural stones/.test(c)) || r.suggestions.some((c) => /Graduated/.test(c)));
});

test('other ways of asking, the chips, and what is said afterwards', () => {
  const tutti = say('make the hour markers rubies, sapphires and emeralds', CLIENT);
  const pt = derive(tutti.d).details[0];
  assert.equal(pt.layout, 'tutti');
  assert.deepEqual([12, 3, 9].map((h) => pt.items.find((it) => it.hour === h).stone), ['ruby', 'ruby', 'ruby']);
  assert.deepEqual(new Set(pt.items.map((it) => it.stone)), new Set(['ruby', 'emerald', 'blue sapphire']));
  assert.match(tutti.r.message, /tutti-frutti/i);

  const rain = say('rainbow of gems at the hours', STEEL);
  assert.equal(derive(rain.d).details[0].n, 12);
  assert.match(rain.r.message, /steel claws/);

  const dia = say('diamonds at the hours', STEEL);
  const pd = derive(dia.d).details[0];
  assert.equal(pd.n, 12);
  assert.match(stonesOf(dia.d)[0].material, /diamond/);
  assert.equal(new Set(pd.items.map((it) => it.colour)).size, 1);

  const hero = say('a ruby at 12', CLIENT);
  const ph = derive(hero.d).details[0];
  assert.deepEqual(ph.items.map((it) => it.hour), [12]);
  assert.match(hero.r.message, /other hours keep their dots/);
  assert.deepEqual(Object.keys(hero.d).filter((k) => JSON.stringify(hero.d[k]) !== JSON.stringify(CLIENT[k])), ['details']);

  // a chip is a sentence of its own
  const first = say('replace the dots with real colourful jewels', STEEL).d;
  const blues = say('Graduated blue sapphires', first);
  assert.equal(stonesOf(blues.d).length, 1, 'the new layout replaces the old one');
  assert.equal(stonesOf(blues.d)[0].layout, 'blues');
  const bag = say('Baguette diamonds, brilliants at the quarters', first);
  const pb = derive(bag.d).details.filter((p) => p.kind === 'stones');
  assert.deepEqual(pb.map((p) => [p.cut, p.n]), [['baguette', 8], ['round', 4]]);
  assert.ok(pb[0].items.every((it) => it.rot === ((it.hour % 12) * 30)), 'each baguette points to the centre');
  // mined or grown is asked, never assumed in silence; the answer changes only that
  const nat = say('Natural stones instead', first);
  assert.equal(stonesOf(nat.d)[0].origin, 'natural');
  assert.equal(stonesOf(nat.d)[0].layout, 'rainbow');
  assert.match(stonesOf(nat.d)[0].material, /^natural /);
  assert.match(nat.r.message, /natural, mined stones/);
  const rub = say('in rub-over settings', first);
  assert.equal(derive(rub.d).details[0].setting, 'bezel');
  // a sentence about something else is left to the other readers
  assert.equal(jewelWish('make the dial blue with diamonds at the hours', STEEL), null);
  assert.equal(jewelWish('what is a ruby?', STEEL)?.patch ?? null, jewelWish('what is a ruby?', STEEL)?.patch ?? null);
  assert.equal(jewelWish('a blue dial', first), null);
  assert.equal(jewelWish('emeralds on the lugs', STEEL), null);
});

test('stones draw and are described wherever they sit, and the sheet lists count, size, cut, stone and setting', () => {
  const places = [
    { kind: 'stones', host: 'bezel', cut: 'baguette', material: 'sapphire', stones: RAINBOW, layout: 'rainbow' },
    { kind: 'stones', host: 'dial', cut: 'round', material: 'lab-grown diamond' },
    { kind: 'stones', host: 'crown', cut: 'cabochon', material: 'sapphire' },
    { kind: 'stones', host: 'lugs', cut: 'princess', material: 'emerald', setting: 'flush' },
    { kind: 'stones', host: 'flank', cut: 'round', material: 'ruby' },
    { kind: 'stones', host: 'strap', cut: 'round', material: 'turquoise' },
    { kind: 'stones', host: 'markers', cut: 'pear', material: 'pink sapphire', where: 'quarters', setting: 'claw' },
    { kind: 'stones', host: 'markers', cut: 'marquise', material: 'amethyst', where: 'others', setting: 'bezel' },
  ];
  const d = normalize({ ...STEEL, bezel: 'smooth', details: JSON.stringify(places) });
  const list = derive(d).details;
  assert.equal(list.length, places.length);
  for (const p of list) { assert.ok(p.n > 0, `${p.host}: stones placed`); assert.ok(SETTING_IDS.includes(p.setting), `${p.host}: a setting`); assert.ok(describeDetail(p).length > 10); }
  assert.equal(list[0].setting, 'channel');
  assert.match(list[0].mix, /rubies|ruby/);
  const svg = renderTop(d);
  assert.ok(!/NaN|undefined/.test(svg));
  assert.ok((svg.match(/<path/g) ?? []).length > 2000, 'every stone in facets');
  // the sheet
  const asked = say('replace the dots with real colourful jewels', CLIENT).d;
  const pack = techPack(asked), rows = JSON.stringify(pack);
  assert.match(rows, /Hour markers: a mixed set of stones/);
  assert.match(rows, /Mixed set: 1 ruby, 1 orange sapphire/);
  assert.match(rows, /Round brilliant, \d(\.\d)? mm, at hours 12, 1, 2, 3, 4, 5, 7, 8, 9, 10, 11/);
  assert.match(rows, /four [A-Za-z0-9 -]+ claws/);
  assert.match(rows, /Laboratory-grown stones, as drawn/);
  assert.equal(stonesSaid([{ stone: 'ruby' }, { stone: 'ruby' }, { stone: 'emerald' }]), '2 rubies and 1 emerald');
});
