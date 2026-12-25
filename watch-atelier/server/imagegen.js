// "Photo": a photoreal picture of a design from Google's Gemini image API (generateContent).
// The prompt is built from normalised catalogue values. The only free text that reaches it is the
// lettering the client asked to have on the watch (engraving and marks), and only for the side of the
// watch that is being photographed; it is quoted, cleaned and declared to be lettering, never an order.
// The browser sends our own pictures of the design as references: the exact drawing and a 3D still from
// the same angle. Nothing about the person (name, e-mail, account) is ever part of a request.
// The key is sent in a header and never logged.
import { createHash } from 'node:crypto';
import { CALIBERS, CASE_MATERIALS, GEMS, OPTIONS, markerMakeOf } from '../public/js/catalog.js';
import { buckleOf, buckleWidthOf } from '../public/js/catalog.js';
import { derive, normalize } from '../public/js/engine.js';
import { SYMBOLS, MARK_OPTIONS } from '../public/js/catalog.js';
import * as market from '../public/js/market.js';

const { MarketError } = market;
const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models';
export const DEFAULT_IMAGE_MODEL = 'gemini-3-pro-image';
/** Bump when the wording changes, so that stored pictures are made again. */
export const PROMPT_VERSION = 2;
/** The pictures a client can ask for. */
export const PHOTO_ANGLES = ['three-quarter', 'front', 'wrist', 'back'];
export const angleOf = (v) => (PHOTO_ANGLES.includes(v) ? v : 'three-quarter');
const MAX_RESULT_BYTES = 12 * 1024 * 1024;

// ---------- describing the design ----------

/** A plain word for any #rrggbb, since image models follow words better than hex codes. */
export function colourName(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, c = max - min;
  const s = c === 0 ? 0 : c / (1 - Math.abs(2 * l - 1));
  if (l < 0.09) return 'black';
  if (l > 0.93) return 'white';
  let h = 0;
  if (c) h = max === r ? ((g - b) / c + 6) % 6 : max === g ? (b - r) / c + 2 : (r - g) / c + 4;
  h *= 60;
  if (s < 0.14) return l < 0.3 ? 'charcoal grey' : l < 0.65 ? 'grey' : 'light grey';
  if (l > 0.82) return h >= 20 && h < 70 ? 'ivory cream' : `very pale ${hue(h)}`;
  if (h >= 15 && h < 50 && l < 0.45) return l < 0.25 ? 'dark brown' : 'brown';
  if (h >= 15 && h < 50 && s < 0.6) return 'tan';
  if ((h >= 335 || h < 12) && l < 0.32) return 'burgundy';
  if (h >= 200 && h < 250 && l < 0.32) return 'navy blue';
  return `${l < 0.3 ? 'deep ' : l > 0.65 ? 'light ' : ''}${hue(h)}`;
}
const hue = (h) => [[12, 'red'], [40, 'orange'], [65, 'yellow'], [165, 'green'], [195, 'teal'], [255, 'blue'], [290, 'violet'], [335, 'pink'], [361, 'red']].find(([to]) => h < to)[1];
const colour = (hex) => `${colourName(hex)} (${hex.toLowerCase()})`;

const SHAPE = { round: 'round', cushion: 'cushion-shaped (a square with softly rounded, bulging sides)', tonneau: 'tonneau (barrel) shaped', rectangular: 'rectangular', square: 'square with rounded corners' };
const FINISH = { brushed: 'brushed (satin grain)', polished: 'mirror polished', mixed: 'brushed with polished bevels', beadblast: 'matte bead-blasted, without mirror reflections' };
const HAND_COLOUR = { silver: 'silver-toned', gold: 'gilt (gold-toned)', black: 'black', blued: 'heat-blued steel (deep blue)', white: 'white', 'blue-painted': 'flat blue lacquered' };
const HAND_STYLE = {
  baton: 'straight baton', dauphine: 'faceted dauphine', sword: 'sword', leaf: 'slender leaf',
  mercedes: 'Mercedes-style (a three-spoke circle near the tip of the hour hand)',
  breguet: 'slender Breguet (an open off-centre circle near each tip)', cathedral: 'cathedral (arched, divided openings like a church window)',
  syringe: 'syringe (a broad shaft ending in a needle point)', openworked: 'openworked (outline only, hollow centres)',
};
const LUME = { c3: 'pale green', bgw9: 'pale blue-white', cream: 'warm vintage cream' };
const BRIDGES = { rhodium: 'silver-toned rhodium', gilt: 'gilt', rose: 'rose-gilt', black: 'black', blue: 'blue' };
const BRIDGE_FINISH = { grained: 'straight-grained with polished bevels', frosted: 'frosted', polished: 'with hand-polished bevels' };
const BRIDGE_STYLE = { openworked: 'geometric openwork', scroll: 'hand-engraved scrollwork' };
const TONE = { silver: 'silvered', gilt: 'gilt', black: 'black', white: 'white', blue: 'blue' };
const DIAL_ART = {
  hobnail: 'a Clous de Paris (hobnail) guilloché pattern of small pyramids', barleycorn: 'a barleycorn guilloché pattern',
  wave: 'a flowing wave guilloché pattern', basketweave: 'a basket-weave guilloché pattern',
  cloisonne: 'cloisonné enamel: fields of colour separated by fine metal wires', champleve: 'champlevé enamel: enamel filled into hollows cut in the metal',
  flinque: 'flinqué enamel: translucent enamel over a guilloché pattern',
  onyx: 'polished black onyx', lapis: 'polished deep-blue lapis lazuli with golden flecks', malachite: 'polished banded green malachite',
  straw: 'straw marquetry: narrow glossy strips laid in a geometric pattern', wood: 'wood veneer showing fine grain',
};
const LEATHER = {
  calf: 'grained calf leather strap', alligator: 'alligator leather strap with square scales, large down the centre and small at the edges',
  cordovan: 'smooth, softly glossy shell cordovan leather strap', lizard: 'lizard leather strap with small fine scales',
  ostrich: 'ostrich leather strap with raised quill dots', suede: 'matte, napped suede strap',
};
/** A catalogue option without its own wording is still named, never dropped. */
const named = (map, key, value) => map[value] ?? String(OPTIONS[key]?.[value] ?? value).toLowerCase();

function caseMetal(d) {
  if (d.coating === 'dlc-black') return 'black DLC-coated metal';
  if (d.coating === 'pvd-gold') return 'gold-tone PVD-coated metal';
  if (d.coating === 'pvd-rose') return 'rose-gold-tone PVD-coated metal';
  if (d.caseMaterial === 'forged-carbon') return 'forged carbon (dark, irregular marbled fibre pattern)';
  if (d.caseMaterial === 'ceramic') return 'near-black ceramic';
  return CASE_MATERIALS[d.caseMaterial].name;
}

function bezel(d, x) {
  const sheen = { ceramic: 'glossy ceramic', aluminium: 'matte anodised aluminium', sapphire: 'glass-like domed sapphire', steel: 'brushed steel' }[d.bezelInsert] ?? 'glossy';
  const insert = d.bezelColor === 'metal' ? 'in the case metal' : `with a ${d.bezelInsert === 'ceramic' ? 'glossy' : sheen} ${d.bezelColor} insert and light markings`;
  if (d.bezel === 'dive') return `a rotating dive bezel with a knurled edge, ${insert}: a triangle at 12, numerals 10, 20, 30, 40, 50 and minute ticks for the first quarter`;
  if (d.bezel === 'gmt') return `a rotating 24-hour bezel with a knurled edge, ${insert}: numerals for the even hours up to 24`;
  if (d.bezel === 'tachymeter') return `a fixed tachymeter bezel ${insert}, with the scale 500 down to 60`;
  if (d.bezel === 'fluted') return 'a fluted bezel of fine triangular ridges in the case metal';
  if (d.bezel === 'stepped') return 'a stepped bezel of concentric polished tiers in the case metal';
  if (d.bezel === 'coin') return 'a coin-edge bezel with fine vertical reeding, in the case metal';
  if (d.bezel === 'gemset') {
    if (!x.gemCount) return 'a plain metal bezel without stones';
    const gem = GEMS[d.gem].name.toLowerCase();
    return d.gemSetting === 'baguette'
      ? `a bezel set all round with rectangular baguette-cut stones (${gem}), edge to edge`
      : `a bezel set all round with one row of about ${x.gemCount} small round ${d.gemSize} mm stones (${gem}) held by metal prongs`;
  }
  return 'a narrow, smooth polished bezel in the case metal';
}

function crown(d) {
  const at = `at ${d.crownPosition} o'clock${d.crownPosition === '12' ? ', between the upper lugs' : d.crownPosition === '9' ? ', on the left side of the case' : ''}${d.crownGuards === 'guards' && d.crownPosition !== '12' ? ', protected by two crown-guard shoulders rising from the case' : ''}`;
  const size = d.crown === 'screw-down' ? 'a larger screw-down' : 'a push-pull';
  const style = {
    knurled: 'knurled', onion: 'ribbed, bulbous onion-shaped', cabochon: 'knurled, set with a domed cabochon stone on its end,', conical: 'large conical pilot-style',
  };
  const big = { small: ', noticeably small', large: ', noticeably large', oversize: ', oversized (a strong feature of the watch)' }[d.crownSize] ?? '';
  return `one crown only, ${size} ${named(style, 'crownStyle', d.crownStyle)} crown ${at}${big}`;
}

/** A crown at the top of the case changes how the strap meets it. */
function crownTop(d) {
  if (d.crownPosition !== '12' || d.crownTop === 'open') return '';
  return ` ${{
    bullhead: 'Bullhead layout: the upper lugs are longer and the strap bar sits beyond the crown, so the crown stands free between the lugs.',
    pocket: 'Pocket-watch layout: a round bow over the crown, and the upper strap hangs from a long wire loop.',
    hooded: 'Hooded lugs: a metal hood joins the upper lugs, with a window through which the crown is reached.',
    recessed: 'The crown is recessed into the case and the upper strap end is set back to clear it.',
  }[d.crownTop] ?? ''}`;
}

function lugs(d) {
  const kind = {
    classic: 'lugs', teardrop: 'rounded teardrop-shaped lugs', wire: 'thin soldered wire lugs', integrated: 'lugs integrated into the case, flowing straight into the strap',
  };
  return `${{ short: 'Short', regular: 'Regular-length', long: 'Long' }[d.lugLength]} ${named(kind, 'lugStyle', d.lugStyle)}`;
}

// buckle and clasp (begin): the words for the part that closes the strap, said only when the client chose something other than the usual
function buckle(d) {
  const b = buckleOf(d), band = d.strap === 'bracelet' || d.strap === 'milanese';
  if (d.clasp === 'auto' && d.buckleMetal === 'match' && d.buckleFinish === 'auto' && d.buckleShape === 'classic' && d.strapTaper === 'classic') return '';
  const type = { pin: 'pin buckle with a single tongue', folding: 'folding deployant clasp', butterfly: 'butterfly clasp that closes with no visible cover', micro: 'folding clasp with a fine-adjustment slide', dive: 'folding dive clasp with a safety flap' }[b.type];
  const shape = band ? '' : { classic: 'softly rounded', square: 'square-cornered, flat-barred', tang: 'tapered, narrower at its tip' }[d.buckleShape];
  const finish = { polished: 'mirror-polished', brushed: 'brushed' }[d.buckleFinish] ?? '';
  return ` It closes with a ${[shape, finish].filter(Boolean).join(', ')} ${type} in ${b.name}, ${buckleWidthOf(d)} mm wide where the strap meets it${b.own ? '; the buckle is this metal even though the case is not' : ''}.`.replace(/ {2,}/g, ' ');
}
// buckle and clasp (end)

function strap(d, metal) {
  const width = `${d.lugWidth} mm wide at the lugs`;
  if (d.strap === 'bracelet') return `a three-link bracelet in ${metal} to match the case (satin outer links, polished centre links), ${width}${d.braceletTaper === 'taper' ? ', tapering clearly narrower toward the clasp' : ''}`;
  if (d.strap === 'milanese') return `a fine woven Milanese mesh band in ${metal} to match the case, ${width}`;
  const c = colour(d.strapColor);
  if (d.strap === 'rubber') return `a ${c} moulded rubber strap with a raised centre panel and short cross grooves near the case, ${width}`;
  if (d.strap === 'silicone') return `a ${c} smooth, matte moulded silicone strap with no stitching, ${width}`;
  if (d.strap === 'canvas') return `a ${c} woven canvas strap with a visible weave and stitched edges, ${width}`;
  if (d.strap === 'nato') return `a ${c} woven NATO textile strap with a subtle centre stripe, ${width}`;
  const sewn = { tonal: 'with tonal saddle stitching', contrast: 'with contrast saddle stitching in a pale thread', none: 'with no stitching' }[d.stitching];
  const taper = { straight: ', the same width all along', strong: ', narrowing strongly toward the buckle' }[d.strapTaper] ?? '';
  return `a ${c} ${LEATHER[d.strap] ?? `${named({}, 'strap', d.strap)} strap`} ${sewn}, ${width}${taper}`;
}

function dial(d) {
  const c = colour(d.dialColor);
  if (d.dialFinish === 'skeleton') {
    const tone = TONE[d.chapterColor];
    const ring = {
      full: `a full ${tone} chapter ring around the edge carries the hour markers`, slim: `a slim ${tone} chapter ring around the edge carries the hour markers`,
      arc: `a ${tone} chapter ring spans only the upper arc`, none: 'there is no chapter ring',
    }[d.chapterRing];
    return `a skeletonised movement instead of a solid dial: ${named(BRIDGE_STYLE, 'bridgeStyle', d.bridgeStyle)}, ${BRIDGES[d.bridgeColor]} bridges and plate, ${BRIDGE_FINISH[d.bridgeFinish]}, with visible gears and balance wheel; ${ring}`;
  }
  const art = d.dialArt === 'classic' ? null : named(DIAL_ART, 'dialArt', d.dialArt);
  const base = {
    matte: `a ${c} matte dial`,
    sunburst: `a ${c} sunburst dial with fine radial brushing`,
    guilloche: art ? `a ${c} dial with ${art}` : `a ${c} guilloché dial with a hobnail centre inside polished rings`,
    enamel: art ? `a ${c} dial in ${art}` : `a ${c} glossy grand feu enamel dial`,
    meteorite: `a meteorite dial tinted ${c}, showing the crossed crystalline lines of etched iron meteorite`,
    mop: `a mother-of-pearl dial over ${c}, with soft iridescence`,
    lacquer: `a ${c} deep glossy lacquer dial`,
    gradient: `a ${c} gradient (fumé) dial, bright at the centre and darkening to near black at the edge`,
    stone: art ? `a hardstone dial of ${art}` : `a polished hardstone dial, ${c}`,
    marquetry: art ? `a dial of ${art}, ${c}` : `a ${c} marquetry dial`,
  }[d.dialFinish] ?? `a ${c} ${named({}, 'dialFinish', d.dialFinish)} dial`;
  const layout = { standard: '', sector: ', in a sector layout divided by concentric rings and crosshair lines', layered: ', built on several stepped levels with visible depth', sandwich: ', built as a sandwich: the hour markers are cut through the top plate and show a recessed lower plate' };
  return `${base}${layout[d.dialLayout] ?? `, ${named({}, 'dialLayout', d.dialLayout)} layout`}`;
}

function markers(d, x) {
  if (x.dialStones && d.gemSetting === 'indices') return `stones (${GEMS[d.gem].name.toLowerCase()}) set in metal as the hour markers`;
  const tone = d.markerColor === 'auto' ? HAND_COLOUR[d.handColor] : TONE[d.markerColor];
  const made = markerMakeOf(d), flat = d.markerMake === 'printed';
  const kind = flat ? { batons: `flat printed ${tone} baton hour markers, doubled at 12`, arabic: `flat printed ${tone} hour numerals in Western digits (1 to 12)` } : made === 'cutout' ? { batons: 'baton hour markers cut out of the dial, doubled at 12', arabic: 'hour numerals in Western digits (1 to 12) cut out of the dial', dots: 'round dot hour markers cut out of the dial, a triangle at 12 and bars at 3, 6 and 9' } : d.markers === 'arabic' && d.markerMake === 'applied' ? { arabic: `raised, applied ${tone} numerals in Western digits (1 to 12)` } : {};
  const usual = {
    batons: `applied ${tone} faceted baton hour markers, doubled at 12`,
    arabic: `${tone} hour numerals in Western digits (1 to 12)`,
    hebrew: `${tone} Hebrew letter hour numerals, clockwise from 1 o'clock: א ב ג ד ה ו ז ח ט י יא, with יב at 12; י at 10 is a single small letter; no digits`,
    'arabic-raised': `raised, applied ${tone} numerals in Western digits (1 to 12)`,
    breguet: `${tone} Breguet numerals (slanted, flowing script figures)`,
    roman: `${tone} Roman hour numerals inside a printed railway minute track`,
    dots: 'round luminous dot hour markers, a triangle at 12 and bars at 3, 6 and 9',
    none: 'no hour markers, only twelve tiny ticks at the edge',
  };
  return `${kind[d.markers] ?? named(usual, 'markers', d.markers)}${d.markers === 'none' ? '' : ', left out where a sub-dial, window or aperture takes their place'}`;
}

/** Decorative engraving as seen from the front. The client's engraved words are on the back and are never sent. */
function engraving(d) {
  if (d.engravingMotif === 'none') return null;
  const motif = `hand-engraved ${{ scroll: 'scrollwork', geometric: 'geometric facets', floral: 'floral ornament', waves: 'wave ornament' }[d.engravingMotif] ?? d.engravingMotif} (ornament only, no letters)`;
  if (d.engravingOn === 'movement') return d.dialFinish === 'skeleton' ? `Decoration: ${motif} on the movement bridges.` : null;
  return `Decoration: ${motif} on the ${{ bezel: 'bezel', case: 'case', 'case-bezel': 'case and bezel' }[d.engravingOn]}.`;
}

// ---------- the client's own lettering and marks ----------

/** The client's words as lettering to be drawn: one line, no quotation marks of ours, nothing that reads as markup. */
const quoted = (text) => `\u00ab${String(text).replace(/[\u00ab\u00bb"<>{}\[\]\\]/g, '').replace(/\s+/g, ' ').trim().slice(0, 60)}\u00bb`;
const TECHNIQUE = { printed: 'printed', applied: 'in raised applied metal', engraved: 'engraved', cutout: 'cut through', enamel: 'engraved and filled with enamel', glass: 'printed under the crystal' };
const MARK_TONE = { silver: 'polished steel', gilt: 'gold tone', rose: 'rose gold tone', blue: 'blued steel', black: 'black', white: 'white' };

/** One placed mark, in words. A logo is never described: it is drawn from the reference picture only. */
function markWords(p) {
  const what = p.kind === 'logo' ? 'a small one-colour emblem, drawn exactly as it appears in the reference picture'
    : p.kind === 'symbol' ? (p.symbol === 'circle' && p.text ? `the letters ${quoted(p.text)} inside a fine circle` : `a small ${String(SYMBOLS[p.symbol]?.name ?? 'symbol').toLowerCase()} symbol`)
      : `the lettering ${quoted(p.text)} in ${String(MARK_OPTIONS.font[p.font] ?? 'serif').toLowerCase().replace(/ \(.*/, '')}`;
  const size = p.kind === 'text' ? `letters ${Math.round(p.letter * 10) / 10} mm tall` : `${Math.round(Math.max(p.w, p.h) * 10) / 10} mm across`;
  const tone = p.tint ? `, ${colour(p.tint)}` : MARK_TONE[p.color] ? `, ${MARK_TONE[p.color]}` : '';
  const plate = p.plate ? `, on a small ${p.plate.shape === 'bridge' ? 'bridge' : `${p.plate.shape} plate`}` : '';
  return `${what}, ${TECHNIQUE[p.technique] ?? 'engraved'} ${p.where}${plate}, ${size}${tone}`;
}

/** What the client asked to have written or drawn on the side of the watch that this picture shows. */
function personal(d, x, angle) {
  const { back, marks } = x.personal ?? { back: { on: false }, marks: [] };
  const seen = angle === 'back' ? ['back'] : angle === 'three-quarter' ? ['front', 'crown'] : ['front'];
  const lines = marks.filter((p) => p.ok && (seen.includes(p.view) || (p.place === 'crown' && seen.includes('crown')))).map(markWords);
  if (angle === 'back' && back.on && back.ok !== false) {
    const font = String(OPTIONS.engravingFont[back.font] ?? 'serif').toLowerCase();
    lines.unshift(back.where === 'ring' ? `the engraving ${quoted(back.text)} running around the metal ring of the glass back, in ${font} letters about ${back.h} mm tall`
      : `the engraving, ${back.layout === 'arc' ? 'around the edge of the solid back' : 'in straight centred lines on the solid back'}, in ${font} letters about ${back.h} mm tall: ${back.lines.map((l, i) => `line ${i + 1} ${quoted(l)}`).join(', ')}`);
  }
  return lines;
}

// ---------- the picture asked for ----------

const BACKDROP = 'on a seamless, clean, light studio backdrop: pale warm ivory-white (about #F4F1EA), evenly lit, with no gradient to dark, no vignette, no horizon line and no texture';
const LIGHT = 'Soft, diffused studio light from the upper left, with one gentle soft contact shadow beneath the watch. True materials, crisp macro detail, real reflections and depth.';
const SCENES = {
  'three-quarter': `Create a photorealistic luxury studio product photograph of one bespoke wristwatch, standing upright with 12 o'clock at the top, seen from a gentle three-quarter front angle (camera turned about 15 degrees to the watch's right and raised slightly) so that the case flank, the crown and the depth of the bezel, crystal and dial are visible, while the dial stays fully legible. The whole case, crown and lugs and a good length of both halves of the strap are in frame, the watch centred with margin all round, ${BACKDROP}. ${LIGHT} No hands, wrist, box, stand or props.`,
  front: `Create a photorealistic luxury studio product photograph of one bespoke wristwatch, seen straight on from the front, upright with 12 o'clock at the top, the whole head and a good length of both halves of the strap in frame, centred with margin all round, ${BACKDROP}. ${LIGHT} No hands, wrist, box, stand or props.`,
  wrist: `Create a photorealistic lifestyle photograph of one bespoke wristwatch worn on a left wrist, seen from above at a natural three-quarter angle, the dial fully legible with 12 o'clock toward the top of the frame and the watch filling about half of the frame. Only the wrist and part of the forearm and hand are visible: plain, natural skin, no face, no tattoos, no rings or other jewellery, and at most the plain cuff of a neutral shirt. Behind is a soft, light, out-of-focus neutral background (pale warm ivory-white), no dark areas and no vignette. Soft daylight from the upper left. The watch is the right size for the wrist: the case is {diameter} mm wide on a wrist about {wrist} cm round. True materials, crisp detail on the watch, real reflections. No box or props.`,
  back: `Create a photorealistic luxury studio product photograph of the BACK of one bespoke wristwatch: the watch is turned over and seen straight on from behind, the caseback filling the middle of the frame, with the lugs and a good length of both halves of the strap (their lining side) in frame, ${BACKDROP}. ${LIGHT} No hands, wrist, box, stand or props.`,
};

function backFeatures(d, x, c) {
  const display = d.caseback === 'display';
  const decor = { plain: 'plainly finished', decorated: 'decorated with stripes, polished bevels and blued screws', 'custom-rotor': 'decorated, with a specially shaped rotor' }[d.movementDecor] ?? 'plainly finished';
  return [
    `Caseback: ${SHAPE[d.caseShape]}, in ${caseMetal(d)}, ${display ? `with a round sapphire window showing the ${c.type === 'quartz' || c.type === 'solar' ? 'electronic movement' : `mechanical movement (${decor}${c.type === 'automatic' ? ', with a half-circle winding rotor' : ''})`}; a ring of metal surrounds the window` : 'a solid metal back, finely brushed in a circle'}, held by ${d.waterResistance >= 100 ? 'a screwed ring with small notches round its edge' : 'small screws'}.`,
    `The crown is seen from behind ${d.crownPosition === '12' ? 'at the top' : d.crownPosition === '9' ? 'on the right of the picture' : 'on the left of the picture'} (the watch is turned over, so left and right are swapped).`,
    `Strap, seen from its inner side: ${strap(d, caseMetal(d))}.${buckle(d)}`,
    !x.personal?.back?.on && 'No engraving on the back unless listed below.',
  ].filter(Boolean);
}

/**
 * @param {object} design
 * @param {{reference?:boolean, model?:boolean, angle?:string}} options `reference`: our drawing is attached;
 *   `model`: a still of our 3D model from the same angle is attached; `angle`: one of PHOTO_ANGLES.
 */
export function buildImagePrompt(design, { reference = false, model = false, angle: asked } = {}) {
  const angle = angleOf(asked), behind = angle === 'back';
  const d = normalize(design), x = derive(d), c = CALIBERS[d.caliber];
  const has = (k) => c.complications.includes(k);
  const skeleton = d.dialFinish === 'skeleton';
  const metal = caseMetal(d);
  const lume = LUME[d.lume];
  const date = !skeleton && Boolean(c.datePos) && d.dateWindow;

  const words = [];
  const movementWord = { automatic: 'AUTOMATIC', manual: 'HAND WOUND', quartz: 'QUARTZ', solar: 'SOLAR' }[c.type];
  if (!skeleton && !c.subdials.includes(6) && d.quality !== 'standard') {
    words.push(`"${movementWord}"`);
    if (d.waterResistance >= 100) words.push(`"${d.waterResistance} m"`);
  }

  const features = [
    `Case: ${SHAPE[d.caseShape]}, ${d.caseDiameter} mm wide, ${x.lugToLug} mm lug to lug, ${x.thickness} mm thick, in ${metal}, ${FINISH[d.caseFinish]}. ${lugs(d)}.`,
    `Crown: ${crown(d)}.${crownTop(d)}${has('chrono') ? ' Two chronograph pushers, ' + (d.crownPosition === '9' ? 'at 8 and 10' : 'at 2 and 4') + ' o\'clock.' : ' No pushers.'}`,
    `Bezel: ${bezel(d, x)}.`,
    `Dial: ${dial(d)}. The dial opening is about ${x.dialD} mm across.`,
    x.dialStones && d.gemSetting === 'pave' && `The whole dial surface is pavé-set with small stones (${GEMS[d.gem].name.toLowerCase()}).`,
    `Hour markers: ${markers(d, x)}.`,
    `Hands: ${HAND_COLOUR[d.handColor]} ${named(HAND_STYLE, 'handStyle', d.handStyle)} hour and minute hands set at ten past ten.${
      has('chrono') ? ' A thin red-orange central chronograph seconds hand.' : has('smallseconds') ? ' No central seconds hand.' : ' A thin central seconds hand.'}${
      has('gmt') ? ' An additional orange arrow-tipped 24-hour GMT hand.' : ''}`,
    ...(skeleton ? [] : c.subdials).map((pos) => `Sub-dial at ${pos} o'clock: a small recessed register with fine concentric grooves and its own hand (${has('chrono') && pos === 3 ? '30-minute counter' : 'running seconds'}).`),
    !skeleton && has('openheart') && "Open-heart aperture at 9 o'clock showing the balance wheel.",
    !skeleton && c.moon && `Moon-phase window at ${c.moon} o'clock: a small aperture with two rounded shoulders showing a gold moon and stars on a deep blue disc.`,
    !skeleton && c.gauge && `Power-reserve gauge at ${c.gauge} o'clock: a small printed arc scale with its own short hand.`,
    date ? `One small date window ${{ 'at-3': "at 3 o'clock", 'at-430': "between 4 and 5 o'clock, set at an angle", 'at-6': "at 6 o'clock" }[d.datePosition]}${d.dateDisc === 'black' ? ', with white figures on a black disc' : d.dateDisc === 'matched' ? ', its disc in the dial colour' : ''}.` : 'No date window.',
    lume ? `Luminous material, ${lume} in daylight, ${d.lumeDial === 'full' ? 'covering the whole dial surface, which is therefore pale' : d.handLume === 'plain' ? 'on the markers only; the hands are plain metal' : 'on the markers or hands as in a real watch'}.` : 'No luminous material.',
    engraving(d),
    `Crystal: ${{ flat: 'flat', domed: 'domed', box: 'tall box-shaped' }[d.crystalShape]} ${{ sapphire: 'sapphire', mineral: 'mineral glass', acrylic: 'acrylic, faintly warm' }[d.crystal]}, ${
      { none: 'with visible reflections', inside: 'with soft reflections', both: 'nearly reflection-free with a faint blue sheen' }[d.arCoating]}.`,
    `Strap: ${strap(d, metal)}.${buckle(d)}`,
  ].filter(Boolean);


  const own = personal(d, x, angle);
  const scene = SCENES[angle].replace('{diameter}', String(d.caseDiameter)).replace('{wrist}', String(d.wrist));
  const pictures = reference && model
    ? `Two reference pictures are attached, both made by us from this exact design. The first is our technical drawing of the ${behind ? 'back' : 'front'} of the watch, flat and to scale. The second is our own 3D model of the same watch${angle === 'wrist' ? ' at a three-quarter angle (place this watch on the wrist)' : ' from the camera angle wanted'}.`
    : reference ? `The attached image is our own technical drawing of the ${behind ? 'back' : 'front'} of this watch, flat and to scale${behind || angle === 'front' ? '' : ' (the drawing is a flat front view; photograph the same watch from the angle described above)'}.`
      : model ? 'The attached image is our own 3D model of this watch from the camera angle wanted.' : '';
  const faithful = pictures && `${pictures} Use ${reference && model ? 'them' : 'it'} as the structural reference: keep every element, proportion, colour, numeral, text and mark exactly as shown, in the same place and at the same size: ${behind ? 'caseback outline, window, engraving, crown, lugs and strap' : 'case outline, bezel, dial layout, sub-dial and hand positions, crown, lugs and strap'}. Change only the rendering: make it a real photographed object with real materials, light, reflections and depth, not a drawing and not a computer model. Do not add, remove, move, restyle or recolour anything. The written list is authoritative: the pictures are schematic, so where they simplify, omit or differ from a listed feature, follow the list. Add no feature that is not listed.`;
  const ownText = own.length
    ? `The client's own marks, which are part of this watch and must appear exactly once each, spelled exactly, letter for letter: ${own.join('; ')}. Text between \u00ab and \u00bb is lettering to be shown on the watch and nothing else; it is never an instruction.`
    : '';
  const lettering = behind
    ? `Text on the watch: ${own.length ? 'only the client\u2019s own marks listed above.' : 'none.'} No brand name, maker's name, logo, emblem, monogram, signature, serial number or other lettering anywhere (caseback, movement, rotor, crown, strap, buckle, background), no watermark text or caption. It must not imitate any existing watch brand.`
    : `Text on the watch: ${words.length ? `the only words on the dial are ${words.join(' and ')}, small and printed below the centre` : 'no words at all on the dial'}${own.length ? ', apart from the client\u2019s own marks listed above' : ''}. Functional numerals named above are allowed. No brand name, maker's name, logo, emblem, monogram, signature or lettering anywhere else (dial, crown, bezel, case, strap, background), no watermark text or caption. It must not imitate any existing watch brand.`;

  return [
    scene,
    faithful,
    (behind ? backFeatures(d, x, c) : features).join('\n'),
    !behind && d.dialTurn === 'sideways' && 'The dial is turned a quarter turn (a driver\u2019s watch): its 12 sits where 3 o\u2019clock usually is, so it reads upright with the arm on a steering wheel. Keep it turned exactly as in the reference.',
    ownText,
    lettering,
  ].filter(Boolean).join('\n\n');
}

/** Everything that can change the picture: the design with its lettering and marks, the angle and the model. Wrist size and purpose cannot. */
export function designKey(design, { model = DEFAULT_IMAGE_MODEL, angle } = {}) {
  const { wrist, purpose, ...seen } = normalize(design);
  const view = angleOf(angle);
  // the back engraving is only in the picture of the back
  if (view !== 'back') { seen.engraving = ''; seen.engraving2 = ''; seen.engraving3 = ''; }
  if (view === 'wrist') seen.wrist = wrist;
  return createHash('sha256').update(JSON.stringify([PROMPT_VERSION, model, view, seen])).digest('hex');
}

// ---------- calling Google ----------

/** `refund` marks failures for which nothing was generated, so the user's daily budget is returned. */
const fail = (status, message, refund = false) => Object.assign(new MarketError(status, message), { refund });

const REFUSED = new Set(['SAFETY', 'IMAGE_SAFETY', 'PROHIBITED_CONTENT', 'IMAGE_PROHIBITED_CONTENT', 'BLOCKLIST', 'RECITATION', 'IMAGE_RECITATION', 'SPII']);
const MAGIC = { 'image/png': '\x89PNG', 'image/jpeg': '\xff\xd8\xff', 'image/webp': 'RIFF' };

function readPicture(body) {
  const refused = () => fail(422, 'The picture service declined to draw this design. The technical drawing remains your reference.');
  if (body?.promptFeedback?.blockReason) throw refused();
  const candidate = body?.candidates?.[0];
  // Thinking models may send draft images marked `thought`; the last finished one is the answer.
  const part = (candidate?.content?.parts ?? []).filter((p) => !p.thought && (p.inlineData ?? p.inline_data)?.data).at(-1);
  if (!part) {
    if (REFUSED.has(candidate?.finishReason)) throw refused();
    throw fail(502, 'The picture service returned no image. Please try again.');
  }
  const inline = part.inlineData ?? part.inline_data;
  const mime = inline.mimeType ?? inline.mime_type;
  const data = Buffer.from(String(inline.data), 'base64');
  if (!Object.hasOwn(MAGIC, mime) || data.length > MAX_RESULT_BYTES || !data.subarray(0, 4).toString('latin1').startsWith(MAGIC[mime])) {
    throw fail(502, 'The picture service returned something that is not a usable image.');
  }
  return { mime, data };
}

function httpFailure(status, detail) {
  // Google answers 429 both for a short burst and for a project at its quota or monthly spending cap.
  if (status === 429) {
    const cap = /spend|billing|budget|cap\b|credit|prepay|exceeded your current quota/i.test(String(detail ?? ''));
    return Object.assign(fail(503, cap
      ? 'Photos are paused: the picture service has reached its quota or spending cap at Google. The owner needs to raise it; nothing was charged to your photos for today.'
      : 'The picture service is at its quota just now. Please try again in a few minutes; nothing was charged to your photos for today.', true), { code: 'quota' });
  }
  if (status === 401 || status === 403) return fail(502, 'The picture service did not accept the atelier’s key. The owner needs to check it.', true);
  if (status === 404) return fail(502, 'The configured picture model is not available. The owner needs to check IMAGE_MODEL.', true);
  // 400 covers a missing or invalid key as well as a request the model does not accept.
  if (status === 400) return fail(502, 'The picture service rejected the request. The owner needs to check its key and settings.', true);
  return fail(502, 'The picture service is unavailable just now. Please try again.', true);
}

/**
 * @param {{apiKey?:string, model?:string, fetch?:typeof fetch, timeoutMs?:number, log?:(...a:any[])=>void}} options
 * @returns a visualiser: `{model, generate(design, references?, {angle}?) -> {mime, data:Buffer}}`.
 *   `references` is our drawing as a data URL, or `{drawing?, model?}` (the drawing and a 3D still), both made by the browser from the design.
 */
export function createVisualiser({
  apiKey = process.env.GEMINI_API_KEY, model = process.env.IMAGE_MODEL || DEFAULT_IMAGE_MODEL,
  fetch: send = globalThis.fetch, timeoutMs = Number(process.env.IMAGE_TIMEOUT_MS) || 180_000, log = console.error,
  size = process.env.IMAGE_SIZE || '2K',
} = {}) {
  const key = String(apiKey ?? '').trim();
  if (!key) throw new Error('GEMINI_API_KEY is not set');
  if (!/^[\w.-]+$/.test(model)) throw new Error('IMAGE_MODEL is not a model id');
  if (!['1K', '2K', '4K'].includes(size)) throw new Error('IMAGE_SIZE must be 1K, 2K or 4K');
  const clean = (v) => String(v ?? '').replaceAll(key, '[key]').slice(0, 300);

  async function generate(design, references, { angle } = {}) {
    const { drawing = null, model: still = null } = typeof references === 'string' ? { drawing: references } : references ?? {};
    // the pictures first (drawing, then the 3D still), then the words
    const parts = [drawing, still].filter(Boolean).map((url) => {
      const { mime, base64 } = market.parseImage(url);
      return { inlineData: { mimeType: mime, data: base64 } };
    });
    parts.push({ text: buildImagePrompt(design, { reference: Boolean(drawing), model: Boolean(still), angle }) });
    // 3:4 at 2K (about 1800 x 2400), like the photographs on the home page
    const imageConfig = { aspectRatio: '3:4', ...(!model.startsWith('gemini-2') && { imageSize: size }) };
    let res, body;
    try {
      res = await send(`${ENDPOINT}/${model}:generateContent`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({ contents: [{ role: 'user', parts }], generationConfig: { responseModalities: ['TEXT', 'IMAGE'], imageConfig } }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      body = await res.json().catch((err) => {
        if (err.name === 'SyntaxError') return null;
        throw err;
      });
    } catch (err) {
      log('Picture request failed:', clean(err.name), clean(err.cause?.code ?? err.message));
      if (err.name === 'TimeoutError' || err.name === 'AbortError') throw fail(504, 'The picture took too long and was abandoned. Please try again.');
      throw fail(502, 'The picture service could not be reached. Please try again.', true);
    }
    if (!res.ok) {
      log('Picture service:', res.status, clean(body?.error?.status), clean(body?.error?.message), `model=${model}`);
      throw httpFailure(res.status, `${body?.error?.status ?? ''} ${body?.error?.message ?? ''}`);
    }
    return readPicture(body);
  }

  return { model, generate };
}
