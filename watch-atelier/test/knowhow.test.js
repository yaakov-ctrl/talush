import test from 'node:test';
import assert from 'node:assert/strict';
import { statSync } from 'node:fs';
import { CALIBERS, CASE_MATERIALS, BEZELS, GEMS, OPTIONS, WR, DEFAULT_DESIGN } from '../public/js/catalog.js';
import { PART_KEYS } from '../public/js/render.js';
import { KNOWHOW, CROSS } from '../public/js/knowhow.js';

const words = (s) => String(s).trim().split(/\s+/).filter(Boolean).length;
const sentences = (s) => String(s).split(/(?<=[.!?])\s+/).filter(Boolean);
const DOMAIN = { caseMaterial: CASE_MATERIALS, bezel: BEZELS, gem: GEMS, waterResistance: WR, dateWindow: { true: 1, false: 1 } };
const decisions = () => PART_KEYS.flatMap((part) => KNOWHOW[part].decisions.map((d) => ({ part, d })));

test('knowhow covers every part and has the agreed shape', () => {
  assert.ok(statSync(new URL('../public/js/knowhow.js', import.meta.url)).size < 60000);
  for (const part of PART_KEYS) {
    const k = KNOWHOW[part];
    assert.ok(k?.title && k.oneLine && k.decisions.length, part);
    const first = k.decisions.filter((d) => d.askFirst).length;
    assert.ok(first >= 2 && first <= 3, `${part}: ${first} askFirst`);
  }
  for (const { part, d } of decisions()) {
    const at = `${part}/${d.key ?? d.question}`;
    assert.equal(typeof d.askFirst, 'boolean', at);
    assert.ok(words(d.question) <= 8, `${at}: question too long`);
    assert.ok(d.why && d.options.length >= 2, at);
    if (d.key === null) assert.equal(d.missing, true, `${at}: a decision without a field must be marked missing`);
    for (const o of d.options) {
      for (const f of ['label', 'plain', 'goodFor', 'tradeOff']) assert.ok(o[f], `${at}/${o.value}: ${f}`);
      assert.ok([1, 2, 3, 4].includes(o.costLevel), `${at}/${o.value}: costLevel`);
    }
  }
  for (const c of CROSS) assert.ok(c.key && c.question && c.why && c.answer && words(c.question) <= 8, c.key);
});

test('every non-missing key and value exists in the catalogue', () => {
  for (const { part, d } of decisions()) {
    if (d.missing) continue;
    const at = `${part}/${d.key}`;
    if (d.attr) {
      assert.equal(d.key, 'caliber', at);
      if (d.free) { assert.ok(Object.values(CALIBERS).some((c) => d.attr in c), at); continue; }
      for (const o of d.options.filter((x) => !x.missing)) {
        const hit = Object.values(CALIBERS).some((c) => (Array.isArray(c[d.attr]) ? (o.value === 'none' ? c[d.attr].length === 0 : c[d.attr].includes(o.value)) : c[d.attr] === o.value));
        assert.ok(hit, `${at}.${d.attr}: no calibre offers ${o.value}`);
      }
      continue;
    }
    assert.ok(Object.hasOwn(DEFAULT_DESIGN, d.key), `${at}: unknown design field`);
    if (d.free) continue;
    const domain = DOMAIN[d.key] ?? OPTIONS[d.key];
    assert.ok(domain, `${at}: no catalogue options`);
    for (const o of d.options.filter((x) => !x.missing)) assert.ok(Object.hasOwn(domain, String(o.value)), `${at}: ${o.value} is not in the catalogue`);
    for (const o of d.options.filter((x) => x.missing)) assert.ok(!Object.hasOwn(domain, String(o.value)), `${at}: ${o.value} exists, so it is not missing`);
  }
});

test('plain wording: short sentences and no brand names', () => {
  const brands = new RegExp(`\\b(${[...new Set(Object.values(CALIBERS).flatMap((c) => c.name.split(/[\s/]+/).slice(0, 1)))].join('|')}|TMI|Unitas|Peseux|Perret|Rolex|Omega|LumiNova|COSC)\\b`, 'i');
  const check = (text, at) => {
    assert.ok(!brands.test(text), `${at}: brand name in "${text}"`);
    for (const s of sentences(text)) assert.ok(words(s) < 18, `${at}: ${words(s)} words in "${s}"`);
  };
  for (const part of PART_KEYS) check(KNOWHOW[part].oneLine, part);
  for (const { part, d } of decisions()) {
    for (const f of ['question', 'why', 'enthusiastNote']) if (d[f]) check(d[f], `${part}/${f}`);
    for (const o of d.options) for (const f of ['label', 'plain', 'goodFor', 'tradeOff']) check(o[f], `${part}/${o.value}/${f}`);
  }
  for (const c of CROSS) for (const f of ['question', 'why', 'answer']) check(c[f], `cross/${c.key}/${f}`);
});
