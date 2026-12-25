// "Photo view": an artist's impression of a design from Google's Gemini image API (generateContent).
// The prompt is built from normalised catalogue values only; free text such as the engraving never
// reaches it. The browser's PNG of our own technical drawing goes along as the structural reference.
// The key is sent in a header and never logged.
import { createHash } from 'node:crypto';
import { CALIBERS, CASE_MATERIALS, GEMS, OPTIONS, markerMakeOf } from '../public/js/catalog.js';
import { buckleOf, buckleWidthOf } from '../public/js/catalog.js';
import { derive, normalize } from '../public/js/engine.js';
import * as market from '../public/js/market.js';

const { MarketError } = market;
const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models';
export const DEFAULT_IMAGE_MODEL = 'gemini-3-pro-image';
/** Bump when the wording changes, so that stored pictures are made again. */
const PROMPT_VERSION = 1;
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
  return `one crown only, ${size} ${named(style, 'crownStyle', d.crownStyle)} crown ${at}`;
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
  return `a ${c} ${LEATHER[d.strap] ?? `${named({}, 'strap', d.strap)} strap`} ${sewn}, ${width}`;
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

/** @param {object} design @param {{reference?:boolean}} options */
export function buildImagePrompt(design, { reference = false } = {}) {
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
    `Crown: ${crown(d)}.${has('chrono') ? ' Two chronograph pushers, ' + (d.crownPosition === '9' ? 'at 8 and 10' : 'at 2 and 4') + ' o\'clock.' : ' No pushers.'}`,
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

  return [
    'Create a photorealistic studio product photograph of one bespoke wristwatch, seen straight on from the front, the whole head and a good length of both halves of the strap in frame, upright with 12 o\'clock at the top. Soft light from the upper left, dark neutral seamless background, true materials and reflections, no hands, wrist, box or props.',
    reference && 'The attached image is our own technical drawing of this watch. Use it as the structural reference: keep its proportions, case outline, dial layout, sub-dial and hand positions. Render it as a real photographed object, not as a drawing. The written list is authoritative: the drawing is schematic, so where it simplifies, omits or differs from a listed feature, follow the list. Add no feature that is not listed.',
    features.join('\n'),
    `Text on the watch: ${words.length ? `the only words on the dial are ${words.join(' and ')}, small and printed below the centre.` : 'no words at all on the dial.'} Functional numerals named above are allowed. No brand name, maker's name, logo, emblem, monogram, signature or lettering anywhere else (dial, crown, bezel, case, strap, background), no watermark text or caption. It must not imitate any existing watch brand.`,
  ].filter(Boolean).join('\n\n');
}

/** Everything that can change the picture. Engraving, wrist size and purpose cannot. */
export function designKey(design, { model = DEFAULT_IMAGE_MODEL, reference = false } = {}) {
  const { engraving, wrist, purpose, ...seen } = normalize(design);
  return createHash('sha256').update(JSON.stringify([PROMPT_VERSION, model, reference, seen])).digest('hex');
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

function httpFailure(status) {
  if (status === 429) return fail(503, 'The picture service is at its quota just now. Please try again later.', true);
  if (status === 401 || status === 403) return fail(502, 'The picture service did not accept the atelier’s key. The owner needs to check it.', true);
  if (status === 404) return fail(502, 'The configured picture model is not available. The owner needs to check IMAGE_MODEL.', true);
  // 400 covers a missing or invalid key as well as a request the model does not accept.
  if (status === 400) return fail(502, 'The picture service rejected the request. The owner needs to check its key and settings.', true);
  return fail(502, 'The picture service is unavailable just now. Please try again.', true);
}

/**
 * @param {{apiKey?:string, model?:string, fetch?:typeof fetch, timeoutMs?:number, log?:(...a:any[])=>void}} options
 * @returns a visualiser: `{model, generate(design, referenceDataUrl?) -> {mime, data:Buffer}}`
 */
export function createVisualiser({
  apiKey = process.env.GEMINI_API_KEY, model = process.env.IMAGE_MODEL || DEFAULT_IMAGE_MODEL,
  fetch: send = globalThis.fetch, timeoutMs = Number(process.env.IMAGE_TIMEOUT_MS) || 120_000, log = console.error,
} = {}) {
  const key = String(apiKey ?? '').trim();
  if (!key) throw new Error('GEMINI_API_KEY is not set');
  if (!/^[\w.-]+$/.test(model)) throw new Error('IMAGE_MODEL is not a model id');
  const clean = (v) => String(v ?? '').replaceAll(key, '[key]').slice(0, 300);

  async function generate(design, reference) {
    const parts = [{ text: buildImagePrompt(design, { reference: Boolean(reference) }) }];
    if (reference) {
      const { mime, base64 } = market.parseImage(reference);
      parts.unshift({ inlineData: { mimeType: mime, data: base64 } });
    }
    const imageConfig = { aspectRatio: '2:3', ...(!model.startsWith('gemini-2') && { imageSize: '1K' }) };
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
      throw httpFailure(res.status);
    }
    return readPicture(body);
  }

  return { model, generate };
}
