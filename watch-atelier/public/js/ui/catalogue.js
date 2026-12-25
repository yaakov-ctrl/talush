// What a watch is called and how it is kept: plain names made from the watch itself, close and bolder variations of it,
// and what stays in the browser when someone signs out. No page code here, so every rule can be tested.
import { CASE_MATERIALS, OPTIONS } from '../catalog.js';
import { normalize, autofix, validate } from '../engine.js';
import { colourName, strapWords } from './spec.js';

const METAL = {
  'steel-316l': 'steel', 'steel-904l': 'steel', 'steel-hardened': 'steel', 'titanium-2': 'titanium', 'titanium-5': 'titanium', bronze: 'bronze',
  'gold-yellow': 'gold', 'gold-14k': 'gold', 'gold-rose': 'rose gold', 'gold-white': 'white gold', platinum: 'platinum', ceramic: 'ceramic', 'forged-carbon': 'carbon',
};
const KIND = { dive: 'diver', dress: 'dress watch', field: 'field watch', travel: 'travel watch', chrono: 'chronograph' };
const an = (word) => `${/^[aeiou]/i.test(word) ? 'An' : 'A'} ${word}`;
const cap = (text) => text.charAt(0).toUpperCase() + text.slice(1);

/** A name made from the watch itself, for a watch nobody has named: "Turquoise steel diver", "Rose gold skeleton watch". */
export function watchName(design) {
  const d = normalize(design);
  const metal = METAL[d.caseMaterial] ?? String(CASE_MATERIALS[d.caseMaterial]?.name ?? 'steel').toLowerCase();
  const shape = d.caseShape === 'round' ? '' : `${String(OPTIONS.caseShape[d.caseShape] ?? '').toLowerCase()} `;
  const kind = KIND[d.purpose] ?? `${shape}watch`;
  const face = d.dialFinish === 'skeleton' ? '' : colourName(d.dialColor);
  const words = d.dialFinish === 'skeleton' ? `${metal} skeleton ${KIND[d.purpose] ?? 'watch'}` : `${face} ${metal} ${kind}`;
  return cap(words.replace(/\s+/g, ' ').trim()).slice(0, 60);
}

// Names the sketch reader gives when it has none of its own. They say nothing about the watch, so they are replaced.
const PLACEHOLDER = /^(your words|signature|essential|heirloom|idea \d+|untitled piece|)$/i;
/** The name to show for a drawing: its own, unless that is only a placeholder. */
export const properName = (name, design) => (PLACEHOLDER.test(String(name ?? '').trim()) ? watchName(design) : String(name).trim());
/** After a change: a name that was made from the watch follows the watch; a name somebody chose stays. */
export const followName = (name, before, after) => (PLACEHOLDER.test(String(name ?? '').trim()) || (before && name === watchName(before)) ? watchName(after) : name);

/** The drawings left in this browser when `userId` signs out: theirs go with them (they are in the catalogue); nobody's stay. */
export const leavingVersions = (versions, userId) => (userId ? versions.filter((v) => v.owner !== userId && v.saved?.by !== userId) : versions);

/** A long line cut at a word, with an ellipsis; never mid-word. */
export function clip(text, max = 140) {
  const t = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), Math.floor(max * 0.6))).replace(/[\s,;:.]+$/, '')}…`;
}
/**
 * The line kept with a saved version, for the client to read later: their own words when they asked in words,
 * else what was changed. A watch saved as a new card says so instead of repeating the last change of the card it came from.
 */
export function versionNote(v) {
  if (v.fresh) return 'Saved as a new watch';
  if (v.said) return clip(`“${String(v.said).replace(/^About [^:]{1,40}: /, '')}”`);
  return clip(v.applied || (v.changes ?? []).filter((c) => c.label).slice(0, 2).map((c) => `${c.label}: ${c.to}`).join(', '));
}

// ---------- variations: the watch on screen, changed a little or a lot. Every one is checked before it is offered. ----------
const shade = (hex, k) => `#${[1, 3, 5].map((i) => Math.max(0, Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) * k + (k > 1 ? 40 : 0)))).toString(16).padStart(2, '0')).join('')}`;
const luma = (hex) => [1, 3, 5].reduce((sum, i, n) => sum + parseInt(hex.slice(i, i + 2), 16) * [0.3, 0.59, 0.11][n], 0);
const LEATHER = ['calf', 'alligator', 'cordovan', 'lizard', 'ostrich', 'suede'];

function offer(base, candidates) {
  const out = [];
  for (const [name, story, patch] of candidates) {
    const fixed = autofix({ ...base, ...patch });
    const kept = Object.keys(patch).every((k) => fixed.design[k] === normalize({ ...base, ...patch })[k]); // the change itself survived the checks
    const same = JSON.stringify(fixed.design) === JSON.stringify(base);
    if (!kept || same || validate(fixed.design).some((i) => i.level === 'error')) continue;
    if (out.some((o) => JSON.stringify(o.design) === JSON.stringify(fixed.design))) continue;
    out.push({ name, story, concept: story, design: fixed.design, adjusted: fixed.applied.map((a) => a.message) });
    if (out.length === 3) break;
  }
  return out;
}

/** Three close variations: one small change each, everything else exactly as it is. */
export function similarIdeas(current) {
  const d = normalize(current);
  const dark = luma(d.dialColor) < 110;
  const hands = ['blued', 'gold', 'silver', 'black', 'white'].filter((h) => h !== d.handColor);
  const strap = d.strap === 'bracelet' || d.strap === 'milanese' ? (d.purpose === 'dive' ? ['rubber', 'rubber'] : ['calf', 'calf leather'])
    : LEATHER.includes(d.strap) ? (d.strap === 'alligator' ? ['calf', 'calf leather'] : ['alligator', 'alligator']) : ['bracelet', 'a metal bracelet'];
  const finish = d.dialFinish === 'matte' ? ['sunburst', 'a sunburst dial'] : ['matte', 'a matte dial'];
  const options = offer(d, [
    [dark ? 'A lighter dial' : 'A deeper dial', `Your watch with the dial a shade ${dark ? 'lighter' : 'deeper'}. Nothing else changes.`, { dialColor: shade(d.dialColor, dark ? 1.35 : 0.68) }],
    [`${OPTIONS.handColor[hands[0]]} hands`, `Your watch with ${OPTIONS.handColor[hands[0]].toLowerCase()} hands. Nothing else changes.`, { handColor: hands[0] }],
    [`On ${strap[1]}`, `Your watch on ${strap[1]}. Nothing else changes.`, { strap: strap[0], ...(strap[0] !== 'bracelet' && { strapColor: dark || d.strap !== 'bracelet' ? d.strapColor : '#1b1b1d' }) }],
    [cap(finish[1]), `Your watch with ${finish[1]}. Nothing else changes.`, { dialFinish: finish[0] }],
    [`${OPTIONS.handColor[hands[1]]} hands`, `Your watch with ${OPTIONS.handColor[hands[1]].toLowerCase()} hands. Nothing else changes.`, { handColor: hands[1] }],
    [d.caseDiameter > 36 ? 'One size smaller' : 'One size larger', `Your watch ${d.caseDiameter > 36 ? '1 mm smaller' : '1 mm larger'}. Nothing else changes.`, { caseDiameter: d.caseDiameter + (d.caseDiameter > 36 ? -1 : 1) }],
  ]);
  return {
    options, suggestions: [],
    message: options.length ? `${options.length === 3 ? 'Three' : options.length === 2 ? 'Two' : 'One'} close ${options.length === 1 ? 'variation is' : 'variations are'} at the side, one small change each. Your watch is unchanged: tap one to try it, Undo brings yours back.`
      : 'I found no close variation of this watch that can be built. Tell me what to vary and I will try it.',
  };
}

/** Three bolder takes: a strong colour, a dark version, a change of material. The shape and the size stay. */
export function bolderIdeas(current) {
  const d = normalize(current);
  const vivid = [['#d35b2c', 'orange'], ['#f2d16b', 'yellow'], ['#b3202a', 'red'], ['#7a4fa3', 'purple'], ['#3b7dd8', 'blue']].filter(([hex]) => colourName(hex) !== colourName(d.dialColor));
  const soft = d.strap === 'bracelet' || d.strap === 'milanese' ? 'rubber' : d.strap;
  const options = offer(d, [
    [`${cap(vivid[0][1])}, all the way`, `${an(vivid[0][1])} dial with the strap to match. Loud on purpose.`, { dialColor: vivid[0][0], strap: soft, strapColor: vivid[0][0], handColor: 'white' }],
    ['Blacked out', 'Black case coating, black dial, black strap. Only the hands catch the light.', { coating: 'dlc-black', dialColor: '#101114', strap: soft, strapColor: '#1b1b1d', handColor: 'white', bezelColor: d.bezelColor === 'metal' ? 'metal' : 'black' }],
    [d.caseMaterial === 'bronze' ? 'Gold tone and green' : 'Bronze and green', `${d.caseMaterial === 'bronze' ? 'A gold-tone case' : 'A bronze case'} with a forest green dial and gilt hands.`, d.caseMaterial === 'bronze' ? { coating: 'pvd-gold', dialColor: '#20452f', handColor: 'gold' } : { caseMaterial: 'bronze', coating: 'none', dialColor: '#20452f', handColor: 'gold' }],
    [`${cap(vivid[1][1])} dial, black case`, `${an(vivid[1][1])} dial in a black-coated case.`, { coating: 'dlc-black', dialColor: vivid[1][0], handColor: 'black' }],
    [`${cap(vivid[2][1])} and gilt`, `${an(vivid[2][1])} dial with gilt hands.`, { dialColor: vivid[2][0], handColor: 'gold' }],
  ]);
  return {
    options, suggestions: [],
    message: options.length ? `${options.length === 3 ? 'Three' : options.length === 2 ? 'Two' : 'One'} bolder ${options.length === 1 ? 'take is' : 'takes are'} at the side. Your watch is unchanged: tap one to try it, Undo brings yours back.`
      : 'I found no bolder version of this watch that can be built. Tell me how far to go and I will try it.',
  };
}

/** Every word a search of the catalogue looks through for one design: what it is made of and what it looks like, in plain words. */
export function searchWords(design) {
  const d = normalize(design);
  return [CASE_MATERIALS[d.caseMaterial]?.name, METAL[d.caseMaterial], OPTIONS.caseShape[d.caseShape], `${d.caseDiameter} mm`, OPTIONS.purpose[d.purpose], KIND[d.purpose],
    `${colourName(d.dialColor)} dial`, OPTIONS.dialFinish[d.dialFinish], OPTIONS.markers[d.markers], `${OPTIONS.handColor[d.handColor]} hands`, OPTIONS.handStyle[d.handStyle], strapWords(d)]
    .filter(Boolean).join(' ').toLowerCase();
}
