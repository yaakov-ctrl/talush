// Ideas made from the client's own watch and words, not taken from a shelf of named designs.
// Each idea is a different CONCEPT (colour blocking, stripes, a ring of teeth, a rainbow of stones, an emblem, an
// off-centre dial, a night watch, two metals) built with free colours and placed details, so every one is drawn in full.
// The caller lays the client's own wishes over each patch, so an idea never contradicts what was asked for.
import { harmony, toHsl, fromHsl, lumaOf, nameOf, lighter, darker, rainbow, mixHex } from './colours.js';
import { readDetails, writeDetails, TINT_FIELDS } from './details.js';
import { figureIn, FIGURES } from './figures.js';

const METAL_STRAPS = ['bracelet', 'milanese'];
const VIVID = ['#e0261e', '#f07a1c', '#f2c81e', '#1f9a4c', '#19b3a6', '#2456c8', '#7a3fc0', '#ee3f9a'];
const hash = (text) => { let h = 2166136261; for (const ch of String(text)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const vivid = (hex) => { const [h, , l] = toHsl(hex); return fromHsl([h, 0.86, Math.max(0.42, Math.min(0.56, l))]); };
const neutral = (hex) => toHsl(hex)[1] < 0.16;
const withDetails = (d, extra, keep = true) => writeDetails([...(keep ? readDetails(d.details) : []), ...extra]);
const strapFree = (d) => !METAL_STRAPS.includes(d.strap);
const FIGS = ['lion', 'eagle', 'dragon', 'wave', 'mountain', 'tree', 'sun', 'anchor', 'horse', 'wolf'];

/** The colours an idea plays with: the client's own colour first when there is one, then its harmony. */
export function paletteFor(d, seed = 0, bold = 0) {
  const own = [d.dialColor, d.strapColor, d.caseTint, d.handTint].find((c) => c && !neutral(c));
  const main = vivid(own ?? VIVID[seed % VIVID.length]);
  const scheme = ['triad', 'split', 'complementary', 'tetrad', 'analogous'][(seed >> 3) % (bold ? 4 : 5)];
  const set = [main, ...harmony(main, scheme).filter((c) => c.toLowerCase() !== main.toLowerCase())].map((c) => (bold ? vivid(c) : c));
  while (set.length < 4) set.push(vivid(VIVID[(seed + set.length * 3) % VIVID.length]));
  return { main, set, scheme, light: lumaOf(d.dialColor ?? '#ffffff') > 0.6 };
}

/**
 * The concepts. Each returns { name, concept, patch } for a design `d` and a palette, or null when it has nothing to add to this watch.
 * `group` keeps two ideas of one turn from being the same thought twice.
 */
const RECIPES = [
  { id: 'block', group: 'dial', make: (d, p) => (d.dialFinish === 'skeleton' ? null : {
    name: 'Colour Block', concept: `Colour blocking in a ${p.scheme === 'split' ? 'split-complementary' : p.scheme} harmony: the dial cut in two fields, the bezel, crown and strap each taking one colour of the same family.`,
    patch: { details: withDetails(d, [{ kind: 'sector', host: 'dial', colour: p.set[0], from: 200, to: 20 }, { kind: 'sector', host: 'dial', colour: p.set[1], from: 20, to: 80, r0: 0.55, r1: 1 }]), bezelTint: p.set[1], crownTint: p.set[2], secondsTint: p.set[2], ...(strapFree(d) && { strapColor: darker(p.set[0], 0.08), stitchTint: p.set[2] }) },
  }) },
  { id: 'stripes', group: 'strap', make: (d, p) => (d.dialFinish === 'skeleton' ? null : {
    name: 'Signal Stripes', concept: `Two racing stripes in ${nameOf(p.set[0])} run down the strap and straight across the dial, picked up by the seconds hand and the hand tips.`,
    patch: { details: withDetails(d, [{ kind: 'stripe', host: 'dial', colour: p.set[0], count: 2, angle: 0, x: -3.2 }, ...(strapFree(d) ? [{ kind: 'stripe', host: 'strap', colour: p.set[0], count: 2 }] : [])]), secondsTint: p.set[0], handTipTint: p.set[0], crownTint: p.set[0] },
  }) },
  { id: 'hours', group: 'markers', make: (d, p) => ({
    name: 'Twelve Colours', concept: 'Every hour in its own colour: twelve enamel markers running through the whole spectrum, with the crown and the seconds hand taking two of them.',
    patch: { details: withDetails(d, [{ kind: 'inlay', host: 'markers', shape: 'bar', material: 'enamel', pattern: 'rainbow', colour: p.set[0], size: 1.5 }]), crownTint: p.set[0], secondsTint: p.set[1] },
  }) },
  { id: 'teeth', group: 'case', make: (d, p) => ({
    name: 'Tooth Ring', concept: `A ring of enamel teeth set into the side of the case, one ${nameOf(p.set[0])}, one white, with the bezel in ${nameOf(darker(p.set[0], 0.12))}.`,
    patch: { details: withDetails(d, [{ kind: 'inlay', host: 'flank', shape: 'teeth', material: 'enamel', colour: p.set[0], colour2: '#f6f5f0', pattern: 'alternate' }]), bezelTint: darker(p.set[0], 0.12), handTipTint: p.set[0] },
  }) },
  { id: 'jewels', group: 'bezel', make: (d, p, bold) => ({
    name: bold ? 'Rainbow Bezel' : 'Two-Stone Bezel', concept: bold ? 'A full rainbow of baguette-cut stones around the bezel, graded colour by colour, the way the great jewellers set them.' : `Stones around the bezel, one ${nameOf(p.set[0])}, one clear, set one by one.`,
    patch: { details: withDetails(d, [bold ? { kind: 'stones', host: 'bezel', material: 'sapphire', cut: 'baguette', pattern: 'rainbow', colour: p.set[0] } : { kind: 'stones', host: 'bezel', material: 'laboratory sapphire', cut: 'round', pattern: 'alternate', colour: p.set[0], colour2: '#f4fbff' }]), gem: 'none', secondsTint: p.set[0] },
  }) },
  { id: 'emblem', group: 'art', make: (d, p, bold, seed, words) => {
    const said = figureIn(words ?? ''), id = said?.exact ? said.id : FIGS[seed % FIGS.length];
    if (d.dialFinish === 'skeleton') return null;
    return { name: `The ${FIGURES[id].name.split(',')[0]}`, concept: `A ${FIGURES[id].name.split(',')[0].toLowerCase()} engraved across the whole dial, tone on tone so the hours stay easy to read, with the same figure standing at 12.`,
      patch: { details: withDetails(d, [{ kind: 'figure', host: 'dial', figure: id, technique: 'engraved', treatment: 'relief', size: 24 }, { kind: 'figure', host: 'markers', figure: id, where: 'twelve', technique: 'applied', treatment: 'relief', colour: bold ? p.set[0] : '' }]), secondsTint: p.set[0] } };
  } },
  { id: 'offcentre', group: 'dial', make: (d, p) => (d.dialFinish === 'skeleton' ? null : {
    name: 'Off Centre', concept: `An asymmetric dial: one bold ${nameOf(p.set[0])} quarter between 7 and 10, a thin ${nameOf(p.set[1])} ring cutting across it, and nothing mirrored.`,
    patch: { details: withDetails(d, [{ kind: 'sector', host: 'dial', colour: p.set[0], from: 210, to: 300 }, { kind: 'sector', host: 'dial', colour: p.set[1], from: 300, to: 120, r0: 0.6, r1: 0.68 }]), handTipTint: p.set[1], crownTint: p.set[0] },
  }) },
  { id: 'night', group: 'case', make: (d, p) => ({
    name: 'Night Signal', concept: `All black, with one neon line: a black ceramic-coated case, ${nameOf(p.set[0])} lume on hands and markers, and a single stripe of it down the strap.`,
    patch: { caseTint: '#17181b', caseTintKind: 'cerakote', dialColor: '#101114', lume: 'c3', lumeTint: p.set[0], handLumeTint: p.set[0], secondsTint: p.set[0], crownTint: p.set[0], ...(strapFree(d) && { strapColor: '#141416' }), details: withDetails(d, strapFree(d) ? [{ kind: 'stripe', host: 'strap', colour: p.set[0], count: 1 }] : []) },
    dark: true,
  }) },
  { id: 'metals', group: 'bezel', make: (d, p) => ({
    name: 'Two Metals', concept: `Two-tone in metal and colour: a gold-toned bezel and crown on the case, gilt hands, and gold studs set into the lugs, against a ${nameOf(p.set[0])} seconds hand.`,
    patch: { bezelTint: '#d4af37', crownTint: '#d4af37', handColor: 'gold', handTint: '', secondsTint: p.set[0], details: withDetails(d, [{ kind: 'inlay', host: 'lugs', shape: 'stud', material: 'gold', colour: '#d4af37' }]) },
  }) },
  { id: 'segments', group: 'bezel', make: (d, p) => ({
    name: 'Segment Bezel', concept: `The bezel divided into four coloured quarters (${p.set.slice(0, 4).map(nameOf).join(', ')}), the way a regatta timer is, with the hand tips in the first of them.`,
    patch: { details: withDetails(d, p.set.slice(0, 4).map((c, i) => ({ kind: 'sector', host: 'bezel', colour: c, from: i * 90, to: i * 90 + 90 }))), handTipTint: p.set[0], secondsTint: p.set[2] },
  }) },
];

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
  if (strapFree(d) && ['calf', 'alligator', 'cordovan', 'suede', 'lizard', 'ostrich'].includes(d.strap)) { patch.stitchTint = p.set[0]; patch.stitching = 'contrast'; }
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
 * Ideas for this watch: `n` of them, each a different concept. `bold` 0 for a first sketch, 1 and up for "bolder".
 * `skip` holds the ids already shown, so asking again brings new ones.
 */
export function ideasFor(d, { words = '', n = 3, bold = 0, seed = hash(words), skip = [] } = {}) {
  const out = [], groups = new Set();
  const order = RECIPES.map((r, i) => [r, (hash(`${r.id}${seed}`) % 97) + (skip.includes(r.id) ? 1000 : 0) + (r.id === 'night' && lumaOf(d.dialColor) > 0.6 ? 500 : 0) + i / 100]).sort((a, b) => a[1] - b[1]).map(([r]) => r);
  for (const pass of [0, 1]) for (const r of order) {
    if (out.length >= n) break;
    if (out.some((o) => o.id === r.id) || (!pass && groups.has(r.group))) continue;
    const p = paletteFor(d, seed + out.length * 5 + (bold ? 11 * bold : 0), bold);
    const made = r.make(d, p, bold, seed + out.length, words);
    if (!made) continue;
    // bolder: the same concept with a second one laid over it, so the step is seen at a glance
    if (bold >= 1) {
      const more = splash({ ...d, ...made.patch }, Math.min(3, bold), seed + out.length);
      made.patch = { ...more.patch, ...made.patch, details: more.patch.details ?? made.patch.details };
      made.concept = `${made.concept} Pushed further: ${more.said.slice(0, 2).join(', ')}.`;
    }
    out.push({ id: r.id, ...made }); groups.add(r.group);
  }
  return out;
}

/** Three quiet variations that keep the character: a tone moved, one accent, one detail. */
export function subtleIdeas(d, seed = 0) {
  const p = paletteFor(d, seed, 0), dial = d.dialColor ?? '#1c3a63';
  return [
    { id: 'accent', name: 'One Accent', concept: `The same watch with a single accent: the seconds hand and the hand tips in ${nameOf(p.set[1])}.`, patch: { secondsTint: p.set[1], handTipTint: p.set[1] } },
    { id: 'tone', name: lumaOf(dial) > 0.5 ? 'A Shade Deeper' : 'A Shade Lighter', concept: `The dial a shade ${lumaOf(dial) > 0.5 ? 'deeper' : 'lighter'}, ${strapFree(d) ? 'the stitching picked up in the same colour' : 'the chapter ring in the same colour'}.`, patch: { dialColor: lumaOf(dial) > 0.5 ? darker(dial, 0.1) : lighter(dial, 0.1), ...(strapFree(d) ? { stitchTint: mixHex(dial, '#ffffff', 0.35), stitching: 'contrast' } : {}) } },
    { id: 'crown', name: 'Signed Crown', concept: `A ${nameOf(p.set[0])} cabochon in the end of the crown and the crown itself in the same colour: one detail, seen only from the side.`, patch: { crownTint: p.set[0], details: withDetails(d, [{ kind: 'stones', host: 'crown', material: 'sapphire', colour: p.set[0] }]) } },
  ];
}
export { hash as seedOf, rainbow as _rainbow };
