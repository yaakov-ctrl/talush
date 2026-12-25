// The Inspiration gallery: original house designs a client can start from.
// Every patch passes engine.js untouched and uses only catalogue values (see test/inspiration.test.js).
import { CALIBERS, CASE_MATERIALS, DEFAULT_DESIGN, GEMS, OPTIONS, BEZELS } from './catalog.js';
import { normalize } from './engine.js';
import { movementWords } from './guide.js';

export const MOODS = {
  dress: 'Dress',
  deco: 'Art deco',
  diver: 'Diver',
  field: 'Field',
  travel: 'Pilot and travel',
  chronograph: 'Chronograph',
  jewellery: 'Jewellery',
  minimal: 'Minimal',
  vintage: 'Vintage',
  'avant-garde': 'Avant-garde',
};

// Catalogue swatches, by the names a client would search for.
const DIAL = { black: '#101114', ivory: '#f3efe4', navy: '#1c3a63', forest: '#20452f', burgundy: '#6e1f28', salmon: '#c98d6b', grey: '#8a8d91', champagne: '#e9c46a', aqua: '#7fb7b2' };
const BAND = { black: '#1b1b1d', brown: '#5a3a26', tan: '#9a6b43', navy: '#1f3150', green: '#2f4a35', wine: '#6b2430', stone: '#b9b2a3', orange: '#d35b2c' };
const nameOf = (swatches, hex) => Object.keys(swatches).find((k) => swatches[k] === hex) ?? '';

// A patch carries every choice except the client's own wrist and engraving,
// so it gives the same watch whatever design it is laid over.
const { wrist: _wrist, engraving: _engraving, ...BASE } = DEFAULT_DESIGN;

const item = (id, mood, name, story, tags, patch) => Object.freeze({
  id, mood, name, story,
  tags: Object.freeze(tags.split(' ')),
  patch: Object.freeze({ ...BASE, ...patch }),
});

export const INSPIRATION = Object.freeze([
  // ---------------------------------------------------------------- dress
  item('candlewick', 'dress', 'Candlewick', 'Warm ivory enamel and rose gold, made to be read by one flame across a long dinner.', 'evening wedding classic warm thin', {
    purpose: 'dress', caliber: 'sellita-sw300-1', caseMaterial: 'gold-rose', caseDiameter: 37, caseFinish: 'polished', waterResistance: 30, crown: 'push-pull', crystalShape: 'domed', arCoating: 'both',
    dialColor: DIAL.ivory, dialFinish: 'enamel', markers: 'roman', lume: 'none', dateWindow: false, handStyle: 'leaf', handColor: 'blued', strap: 'alligator', strapColor: BAND.brown, lugWidth: 19 }),
  item('midnight-sonnet', 'dress', 'Midnight Sonnet', 'A navy sunburst in white gold: fourteen lines, no wasted word.', 'evening elegant blue formal', {
    purpose: 'dress', caliber: 'peseux-7001', caseMaterial: 'gold-white', caseDiameter: 36, lugLength: 'long', caseFinish: 'polished', waterResistance: 30, crown: 'push-pull', crystalShape: 'domed',
    dialColor: DIAL.navy, dialFinish: 'sunburst', markers: 'batons', lume: 'none', dateWindow: false, handStyle: 'dauphine', handColor: 'silver', strap: 'alligator', strapColor: BAND.navy, lugWidth: 18 }),
  item('claret-hour', 'dress', 'The Claret Hour', 'Deep burgundy and yellow gold for the hour when the decanter comes out.', 'evening red gold rich', {
    purpose: 'dress', caliber: 'ljp-g100', caseMaterial: 'gold-yellow', caseDiameter: 38, caseFinish: 'polished', waterResistance: 50, crown: 'push-pull', crystalShape: 'domed',
    bezel: 'fluted', dialColor: DIAL.burgundy, dialFinish: 'sunburst', markers: 'batons', lume: 'none', dateWindow: false, handStyle: 'dauphine', handColor: 'gold', strap: 'alligator', strapColor: BAND.wine, lugWidth: 20 }),
  item('the-hush', 'dress', 'The Hush', 'Platinum and silver-grey guilloché: the most expensive thing in the room, and the quietest.', 'platinum discreet formal grey understated', {
    purpose: 'dress', caliber: 'peseux-7001', caseMaterial: 'platinum', caseDiameter: 37, caseFinish: 'polished', waterResistance: 30, crown: 'push-pull',
    dialColor: DIAL.grey, dialFinish: 'guilloche', markers: 'roman', lume: 'none', dateWindow: false, handStyle: 'leaf', handColor: 'silver', strap: 'cordovan', strapColor: BAND.black, lugWidth: 18 }),
  item('orchard-vow', 'dress', 'Orchard Vow', 'Salmon sunburst and rose gold, the colour of late light through apple trees.', 'wedding anniversary salmon romantic', {
    purpose: 'dress', caliber: 'sellita-sw300-1', caseMaterial: 'gold-rose', caseDiameter: 35.5, lugLength: 'short', caseFinish: 'mixed', waterResistance: 30, crown: 'push-pull', crystalShape: 'box',
    dialColor: DIAL.salmon, dialFinish: 'sunburst', markers: 'arabic', lume: 'none', dateWindow: false, handStyle: 'leaf', handColor: 'gold', strap: 'calf', strapColor: BAND.stone, lugWidth: 18 }),

  // ---------------------------------------------------------------- art deco
  item('gilded-lift', 'deco', 'The Gilded Lift', 'Brass gates, a mirrored lobby, one floor still lit: a tall gold rectangle with engine-turned heart.', 'rectangle gatsby architecture 1920s', {
    purpose: 'dress', caseShape: 'rectangular', caliber: 'peseux-7001', caseMaterial: 'gold-yellow', caseDiameter: 30, caseFinish: 'polished', waterResistance: 30, crown: 'push-pull', crystalShape: 'domed',
    dialColor: DIAL.champagne, dialFinish: 'guilloche', markers: 'arabic', lume: 'none', dateWindow: false, handStyle: 'baton', handColor: 'black', strap: 'alligator', strapColor: BAND.brown, lugWidth: 18 }),
  item('lacquer-screen', 'deco', 'Lacquer Screen', 'A black enamel square with gilt numerals, like the folding screen in an old collector’s study.', 'square black gold graphic', {
    purpose: 'dress', caseShape: 'square', caliber: 'sellita-sw300-1', caseMaterial: 'gold-yellow', caseDiameter: 33, lugLength: 'short', caseFinish: 'polished', waterResistance: 30, crown: 'push-pull',
    dialColor: DIAL.black, dialFinish: 'enamel', markers: 'arabic', lume: 'none', dateWindow: false, handStyle: 'dauphine', handColor: 'gold', strap: 'calf', strapColor: BAND.black, lugWidth: 20 }),
  item('jade-foyer', 'deco', 'Jade Foyer', 'Forest-green sunburst in a white-gold tonneau, cool as a marble entrance hall.', 'tonneau green emerald curved', {
    purpose: 'dress', caseShape: 'tonneau', caliber: 'peseux-7001', caseMaterial: 'gold-white', caseDiameter: 33, caseFinish: 'polished', waterResistance: 30, crown: 'push-pull', crystalShape: 'domed',
    dialColor: DIAL.forest, dialFinish: 'sunburst', markers: 'arabic', lume: 'none', dateWindow: false, handStyle: 'leaf', handColor: 'silver', strap: 'alligator', strapColor: BAND.green, lugWidth: 18 }),
  item('opera-glass', 'deco', 'Opera Glass', 'Mother of pearl behind a steel rectangle, the shimmer of a box seat before the lights fall.', 'rectangle pearl theatre silver', {
    purpose: 'dress', caseShape: 'rectangular', caliber: 'miyota-2035', caseMaterial: 'steel-904l', caseDiameter: 29.5, lugLength: 'short', caseFinish: 'polished', waterResistance: 30, crown: 'push-pull', caseback: 'solid',
    dialColor: DIAL.grey, dialFinish: 'mop', markers: 'none', lume: 'none', dateWindow: false, handStyle: 'leaf', handColor: 'black', strap: 'milanese', lugWidth: 18 }),
  item('copper-terminus', 'deco', 'Copper Terminus', 'A salmon guilloché cushion with the confidence of a great railway concourse.', 'cushion salmon station engine-turned', {
    purpose: 'everyday', caseShape: 'cushion', caliber: 'ljp-g100', caseMaterial: 'steel-316l', caseDiameter: 37, caseFinish: 'polished', waterResistance: 50, crown: 'push-pull', crystalShape: 'box',
    dialColor: DIAL.salmon, dialFinish: 'guilloche', markers: 'arabic', lume: 'none', dateWindow: false, handStyle: 'leaf', handColor: 'blued', strap: 'cordovan', strapColor: BAND.wine, lugWidth: 20 }),

  // ---------------------------------------------------------------- divers
  item('kelp-cathedral', 'diver', 'Kelp Cathedral', 'Green light falling in columns through a forest under the sea, caught in bronze.', 'bronze green patina adventure ocean', {
    purpose: 'dive', caliber: 'tmi-nh35a', caseMaterial: 'bronze', caseDiameter: 42, caseFinish: 'brushed', waterResistance: 300, caseback: 'solid', crystalShape: 'domed',
    bezel: 'dive', bezelColor: 'green', dialColor: DIAL.forest, dialFinish: 'sunburst', markers: 'dots', lume: 'c3', dateWindow: false, handStyle: 'sword', handColor: 'gold', strap: 'rubber', strapColor: BAND.green, lugWidth: 22 }),
  item('signal-buoy', 'diver', 'Signal Buoy', 'Matte titanium and an orange strap you can find on the deck in any weather.', 'tool orange titanium bright sport', {
    purpose: 'dive', caliber: 'ljp-g100', caseMaterial: 'titanium-5', caseDiameter: 43, caseFinish: 'beadblast', waterResistance: 300, caseback: 'solid', crystalShape: 'domed', arCoating: 'both',
    bezel: 'dive', bezelColor: 'black', dialColor: DIAL.ivory, dialFinish: 'matte', markers: 'dots', lume: 'bgw9', dateWindow: false, handStyle: 'sword', handColor: 'black', strap: 'rubber', strapColor: BAND.orange, lugWidth: 22 }),
  item('lagoon-noon', 'diver', 'Lagoon at Noon', 'Clear turquoise shallows and a blue ring around them, for holidays that start in the water.', 'turquoise summer beach holiday steel', {
    purpose: 'dive', caliber: 'miyota-9015', caseMaterial: 'steel-316l', caseDiameter: 39, caseFinish: 'mixed', waterResistance: 200, caseback: 'display',
    bezel: 'dive', bezelColor: 'blue', dialColor: DIAL.aqua, dialFinish: 'sunburst', markers: 'batons', lume: 'bgw9', handStyle: 'mercedes', handColor: 'silver', strap: 'bracelet', lugWidth: 20 }),
  item('trench-lantern', 'diver', 'Trench Lantern', 'A black cushion of DLC steel that goes dark until only the lume is left.', 'black stealth cushion night professional', {
    purpose: 'dive', caseShape: 'cushion', caliber: 'sellita-sw200-1', caseMaterial: 'steel-904l', coating: 'dlc-black', caseDiameter: 42, lugLength: 'short', caseFinish: 'beadblast', waterResistance: 300, caseback: 'solid', crystalShape: 'domed',
    bezel: 'dive', bezelColor: 'black', dialColor: DIAL.black, dialFinish: 'matte', markers: 'arabic', lume: 'c3', dateWindow: false, handStyle: 'mercedes', handColor: 'white', strap: 'rubber', strapColor: BAND.black, lugWidth: 22 }),
  item('harbour-lamp', 'diver', 'Harbour Lamp', 'Wine-dark dial in a steel cushion, a small warm lamp left on for boats coming home.', 'burgundy cushion nautical vintage-diver red', {
    purpose: 'dive', caseShape: 'cushion', caliber: 'miyota-9039', caseMaterial: 'steel-316l', caseDiameter: 40, lugLength: 'short', caseFinish: 'brushed', waterResistance: 200, caseback: 'solid', crystalShape: 'domed',
    bezel: 'dive', bezelColor: 'metal', dialColor: DIAL.burgundy, dialFinish: 'sunburst', markers: 'dots', lume: 'c3', dateWindow: false, handStyle: 'sword', handColor: 'silver', strap: 'milanese', lugWidth: 20 }),

  // ---------------------------------------------------------------- field
  item('moss-and-flint', 'field', 'Moss and Flint', 'Bead-blasted titanium and green canvas tones, made to disappear into a hillside.', 'outdoor hiking green titanium rugged', {
    purpose: 'field', caliber: 'miyota-9039', caseMaterial: 'titanium-2', caseDiameter: 38, caseFinish: 'beadblast', waterResistance: 100, caseback: 'solid',
    dialColor: DIAL.forest, dialFinish: 'matte', markers: 'arabic', lume: 'c3', dateWindow: false, handStyle: 'sword', handColor: 'white', strap: 'nato', strapColor: BAND.green, lugWidth: 20 }),
  item('dune-surveyor', 'field', 'Dune Surveyor', 'A sand-coloured strap, a pale dial and large numerals that read at a glance in hard sun.', 'desert sand light expedition', {
    purpose: 'field', caliber: 'tmi-nh35a', caseMaterial: 'titanium-5', caseDiameter: 39, caseFinish: 'brushed', waterResistance: 100, caseback: 'solid',
    dialColor: DIAL.ivory, dialFinish: 'matte', markers: 'arabic', lume: 'c3', dateWindow: true, handStyle: 'sword', handColor: 'black', strap: 'nato', strapColor: BAND.stone, lugWidth: 20 }),
  item('foxglove-trail', 'field', 'Foxglove Trail', 'Bronze that will weather with you and a tan strap that already looks walked in.', 'bronze brown patina walking warm', {
    purpose: 'field', caliber: 'miyota-8215', caseMaterial: 'bronze', caseDiameter: 40, caseFinish: 'brushed', waterResistance: 50, caseback: 'display', crown: 'push-pull', crystalShape: 'domed',
    dialColor: DIAL.champagne, dialFinish: 'matte', markers: 'arabic', lume: 'c3', dateWindow: false, handStyle: 'sword', handColor: 'black', strap: 'calf', strapColor: BAND.tan, lugWidth: 20 }),
  item('night-picket', 'field', 'Night Picket', 'Black on black, with pale lume for the watch before dawn.', 'military stealth black tactical dawn', {
    purpose: 'field', caliber: 'miyota-9039', caseMaterial: 'titanium-5', coating: 'dlc-black', caseDiameter: 39, lugLength: 'short', caseFinish: 'beadblast', waterResistance: 100, caseback: 'solid',
    dialColor: DIAL.black, dialFinish: 'matte', markers: 'arabic', lume: 'bgw9', dateWindow: false, handStyle: 'sword', handColor: 'white', strap: 'nato', strapColor: BAND.black, lugWidth: 20 }),
  item('quiet-ridge', 'field', 'Quiet Ridge', 'A small grey companion on a battery, light enough to forget and ready every morning.', 'small quartz everyday grey affordable light', {
    purpose: 'field', caliber: 'miyota-2035', caseMaterial: 'titanium-2', caseDiameter: 34, lugLength: 'short', caseFinish: 'brushed', waterResistance: 100, caseback: 'solid',
    dialColor: DIAL.grey, dialFinish: 'matte', markers: 'dots', lume: 'c3', dateWindow: false, handStyle: 'baton', handColor: 'white', strap: 'nato', strapColor: BAND.navy, lugWidth: 18 }),

  // ---------------------------------------------------------------- pilot and travel
  item('two-harbours', 'travel', 'Two Harbours', 'One hand for where you are, one for who you left there. A blue ring keeps count.', 'gmt dual-time blue bracelet', {
    purpose: 'travel', caliber: 'tmi-nh34a', caseMaterial: 'steel-316l', caseDiameter: 40, caseFinish: 'mixed', waterResistance: 100, caseback: 'solid',
    bezel: 'gmt', bezelColor: 'blue', dialColor: DIAL.ivory, dialFinish: 'matte', markers: 'batons', lume: 'bgw9', handStyle: 'baton', handColor: 'blued', strap: 'bracelet', lugWidth: 20 }),
  item('night-mail', 'travel', 'Night Mail', 'For the last flight of the evening: vast numerals, gilt hands, nothing to squint at.', 'pilot aviation large legible manual', {
    purpose: 'travel', caliber: 'eta-6497-1', caseMaterial: 'steel-316l', caseDiameter: 44, lugLength: 'short', caseFinish: 'brushed', waterResistance: 50, caseback: 'display', crown: 'push-pull',
    dialColor: DIAL.black, dialFinish: 'matte', markers: 'arabic', lume: 'c3', dateWindow: false, handStyle: 'sword', handColor: 'gold', strap: 'calf', strapColor: BAND.brown, lugWidth: 22 }),
  item('spice-route', 'travel', 'Spice Route', 'Saffron dial, green 24-hour ring and a bronze case for journeys that go overland.', 'gmt bronze yellow green adventure', {
    purpose: 'travel', caliber: 'tmi-nh34a', caseMaterial: 'bronze', caseDiameter: 41, caseFinish: 'brushed', waterResistance: 100, caseback: 'solid', crystalShape: 'domed',
    bezel: 'gmt', bezelColor: 'green', dialColor: DIAL.champagne, dialFinish: 'sunburst', markers: 'arabic', lume: 'c3', handStyle: 'sword', handColor: 'black', strap: 'nato', strapColor: BAND.green, lugWidth: 22 }),
  item('jetstream', 'travel', 'Jetstream', 'Grey titanium and a metal 24-hour ring, the colours of a wing above cloud.', 'gmt titanium grey light long-haul', {
    purpose: 'travel', caliber: 'tmi-nh34a', caseMaterial: 'titanium-5', caseDiameter: 42, caseFinish: 'mixed', waterResistance: 200, caseback: 'solid',
    bezel: 'gmt', bezelColor: 'metal', dialColor: DIAL.grey, dialFinish: 'sunburst', markers: 'batons', lume: 'bgw9', handStyle: 'sword', handColor: 'white', strap: 'bracelet', lugWidth: 22 }),
  item('winter-bearing', 'travel', 'Winter Bearing', 'Meteorite from far outside any map, under a second time zone for the one you keep on it.', 'meteorite gmt space silver navigator', {
    purpose: 'travel', caliber: 'tmi-nh34a', caseMaterial: 'steel-904l', caseDiameter: 40.5, caseFinish: 'polished', waterResistance: 50, caseback: 'display',
    bezel: 'gmt', bezelColor: 'black', dialColor: DIAL.grey, dialFinish: 'meteorite', markers: 'batons', lume: 'bgw9', handStyle: 'baton', handColor: 'blued', strap: 'calf', strapColor: BAND.black, lugWidth: 20 }),

  // ---------------------------------------------------------------- chronograph
  item('ember-lap', 'chronograph', 'Ember Lap', 'Black dial, black DLC and a flash of orange: the last lap after the sun has gone.', 'racing black orange sport motorsport', {
    purpose: 'chrono', caliber: 'seagull-st1901', caseMaterial: 'steel-316l', coating: 'dlc-black', caseDiameter: 41.5, caseFinish: 'mixed', waterResistance: 100, caseback: 'display',
    bezel: 'tachymeter', bezelColor: 'black', dialColor: DIAL.black, dialFinish: 'sunburst', markers: 'batons', lume: 'c3', dateWindow: false, handStyle: 'baton', handColor: 'white', strap: 'rubber', strapColor: BAND.orange, lugWidth: 22 }),
  item('couriers-stopwatch', 'chronograph', 'Courier’s Stopwatch', 'A salmon dial with numerals and heat-blued hands, timing things that still matter in seconds.', 'salmon manual column-wheel retro', {
    purpose: 'chrono', caliber: 'seagull-st1901', caseMaterial: 'steel-316l', caseDiameter: 39, caseFinish: 'polished', waterResistance: 50, crown: 'push-pull', crystalShape: 'domed',
    dialColor: DIAL.salmon, dialFinish: 'matte', markers: 'arabic', lume: 'none', dateWindow: false, handStyle: 'leaf', handColor: 'blued', strap: 'calf', strapColor: BAND.navy, lugWidth: 20 }),
  item('hedgerow-sprint', 'chronograph', 'Hedgerow Sprint', 'British-lane green, a pale tan strap and a tachymeter for the long straight past the farm.', 'green racing tachymeter countryside', {
    purpose: 'chrono', caliber: 'seagull-st1901', caseMaterial: 'steel-904l', caseDiameter: 40, caseFinish: 'mixed', waterResistance: 50, crown: 'push-pull', crystalShape: 'domed',
    bezel: 'tachymeter', bezelColor: 'metal', dialColor: DIAL.forest, dialFinish: 'sunburst', markers: 'batons', lume: 'none', dateWindow: false, handStyle: 'dauphine', handColor: 'gold', strap: 'calf', strapColor: BAND.tan, lugWidth: 20 }),
  item('golden-furlong', 'chronograph', 'Golden Furlong', 'Rose gold and ivory for the members’ enclosure, with pushers under the thumb.', 'gold horse-racing formal ivory luxury', {
    purpose: 'chrono', caliber: 'seagull-st1901', caseMaterial: 'gold-rose', caseDiameter: 40, caseFinish: 'polished', waterResistance: 30, crown: 'push-pull', crystalShape: 'box',
    dialColor: DIAL.ivory, dialFinish: 'sunburst', markers: 'roman', lume: 'none', dateWindow: false, handStyle: 'dauphine', handColor: 'black', strap: 'cordovan', strapColor: BAND.brown, lugWidth: 20 }),
  item('blue-interval', 'chronograph', 'Blue Interval', 'A square chronograph in brushed titanium: architecture that happens to count seconds.', 'square blue titanium modern unusual', {
    purpose: 'chrono', caseShape: 'square', caliber: 'seagull-st1901', caseMaterial: 'titanium-5', caseDiameter: 39, lugLength: 'short', caseFinish: 'brushed', waterResistance: 50, crown: 'push-pull',
    dialColor: DIAL.navy, dialFinish: 'matte', markers: 'batons', lume: 'bgw9', dateWindow: false, handStyle: 'baton', handColor: 'white', strap: 'rubber', strapColor: BAND.navy, lugWidth: 22 }),

  // ---------------------------------------------------------------- jewellery
  item('first-frost', 'jewellery', 'First Frost', 'White gold ringed with diamonds over mother of pearl, like a garden on the first cold morning.', 'diamond pearl white bridal sparkle', {
    purpose: 'dress', caliber: 'miyota-2035', caseMaterial: 'gold-white', caseDiameter: 32, lugLength: 'short', caseFinish: 'polished', waterResistance: 30, crown: 'push-pull', caseback: 'solid',
    bezel: 'gemset', gem: 'diamond', gemSize: 1.5, dialColor: DIAL.ivory, dialFinish: 'mop', markers: 'roman', lume: 'none', dateWindow: false, handStyle: 'leaf', handColor: 'silver', strap: 'milanese', lugWidth: 18 }),
  item('pomegranate', 'jewellery', 'Pomegranate Seed', 'A circle of rubies on rose gold, split open around a dark red heart.', 'ruby red rose-gold gift romantic', {
    purpose: 'dress', caliber: 'sellita-sw300-1', caseMaterial: 'gold-rose', caseDiameter: 36, caseFinish: 'polished', waterResistance: 30, crown: 'push-pull', crystalShape: 'domed',
    bezel: 'gemset', gem: 'ruby', gemSize: 2.0, dialColor: DIAL.burgundy, dialFinish: 'mop', markers: 'none', lume: 'none', dateWindow: false, handStyle: 'dauphine', handColor: 'gold', strap: 'alligator', strapColor: BAND.wine, lugWidth: 18 }),
  item('river-of-night', 'jewellery', 'River of Night', 'Blue sapphires set in platinum around a sky-dark enamel.', 'sapphire blue platinum evening precious', {
    purpose: 'dress', caliber: 'peseux-7001', caseMaterial: 'platinum', caseDiameter: 36, caseFinish: 'polished', waterResistance: 30, crown: 'push-pull', crystalShape: 'domed',
    bezel: 'gemset', gem: 'sapphire', gemSize: 1.5, dialColor: DIAL.navy, dialFinish: 'enamel', markers: 'none', lume: 'none', dateWindow: false, handStyle: 'leaf', handColor: 'silver', strap: 'alligator', strapColor: BAND.navy, lugWidth: 18 }),
  item('sunlit-reliquary', 'jewellery', 'Sunlit Reliquary', 'A yellow-gold tonneau bordered in laboratory diamonds, bright without a mine behind it.', 'tonneau lab-diamond gold ethical', {
    purpose: 'dress', caseShape: 'tonneau', caliber: 'miyota-2035', caseMaterial: 'gold-yellow', caseDiameter: 32, lugLength: 'short', caseFinish: 'polished', waterResistance: 30, crown: 'push-pull', caseback: 'solid', crystalShape: 'domed',
    bezel: 'gemset', gem: 'lab-diamond', gemSize: 1.3, dialColor: DIAL.champagne, dialFinish: 'sunburst', markers: 'roman', lume: 'none', dateWindow: false, handStyle: 'dauphine', handColor: 'black', strap: 'calf', strapColor: BAND.black, lugWidth: 18 }),
  item('glacier-veil', 'jewellery', 'Glacier Veil', 'A square frame of diamonds around pale aqua pearl, worn on fine steel mesh.', 'square diamond aqua pearl steel mesh', {
    purpose: 'dress', caseShape: 'square', caliber: 'miyota-2035', caseMaterial: 'steel-904l', caseDiameter: 30, lugLength: 'short', caseFinish: 'polished', waterResistance: 30, crown: 'push-pull', caseback: 'solid',
    bezel: 'gemset', gem: 'diamond', gemSize: 1.0, dialColor: DIAL.aqua, dialFinish: 'mop', markers: 'batons', lume: 'none', dateWindow: false, handStyle: 'baton', handColor: 'silver', strap: 'milanese', lugWidth: 18 }),

  // ---------------------------------------------------------------- minimal
  item('paper-moon', 'minimal', 'Paper Moon', 'An unmarked ivory face and two black hands. You already know where twelve is.', 'clean white quiet simple unmarked', {
    purpose: 'everyday', caliber: 'miyota-9039', caseMaterial: 'steel-316l', caseDiameter: 38, lugLength: 'long', caseFinish: 'brushed', waterResistance: 50, crown: 'push-pull',
    dialColor: DIAL.ivory, dialFinish: 'matte', markers: 'none', lume: 'none', dateWindow: false, handStyle: 'baton', handColor: 'black', strap: 'calf', strapColor: BAND.black, lugWidth: 20 }),
  item('still-water', 'minimal', 'Still Water', 'Aqua without a single index, held in pale titanium on a stone strap.', 'calm aqua titanium pastel simple', {
    purpose: 'everyday', caliber: 'miyota-9039', caseMaterial: 'titanium-2', caseDiameter: 36, lugLength: 'short', caseFinish: 'brushed', waterResistance: 50, crown: 'push-pull', caseback: 'solid',
    dialColor: DIAL.aqua, dialFinish: 'matte', markers: 'none', lume: 'none', dateWindow: false, handStyle: 'baton', handColor: 'white', strap: 'calf', strapColor: BAND.stone, lugWidth: 18 }),
  item('charcoal-study', 'minimal', 'Charcoal Study', 'A grey square sketch: slender batons, matte steel, nothing else.', 'square grey architect monochrome', {
    purpose: 'everyday', caseShape: 'square', caliber: 'miyota-2035', caseMaterial: 'steel-316l', caseDiameter: 35, lugLength: 'short', caseFinish: 'beadblast', waterResistance: 50, crown: 'push-pull', caseback: 'solid',
    dialColor: DIAL.grey, dialFinish: 'matte', markers: 'batons', lume: 'none', dateWindow: false, handStyle: 'baton', handColor: 'black', strap: 'calf', strapColor: BAND.black, lugWidth: 20 }),
  item('one-ink-line', 'minimal', 'One Ink Line', 'A thin rose-gold circle drawn around black, with nothing inside but time.', 'thin black rose-gold evening simple', {
    purpose: 'dress', caliber: 'peseux-7001', caseMaterial: 'gold-rose', caseDiameter: 34, caseFinish: 'polished', waterResistance: 30, crown: 'push-pull',
    dialColor: DIAL.black, dialFinish: 'matte', markers: 'none', lume: 'none', dateWindow: false, handStyle: 'dauphine', handColor: 'gold', strap: 'calf', strapColor: BAND.black, lugWidth: 18 }),
  item('terracotta-noon', 'minimal', 'Terracotta Noon', 'A salmon cushion with four quiet hours of shade: warm, soft, unhurried.', 'cushion salmon soft warm mesh', {
    purpose: 'everyday', caseShape: 'cushion', caliber: 'miyota-9039', caseMaterial: 'steel-316l', caseDiameter: 36, lugLength: 'short', caseFinish: 'brushed', waterResistance: 50, crown: 'push-pull', caseback: 'solid',
    dialColor: DIAL.salmon, dialFinish: 'matte', markers: 'none', lume: 'none', dateWindow: false, handStyle: 'baton', handColor: 'white', strap: 'milanese', lugWidth: 20 }),

  // ---------------------------------------------------------------- vintage
  item('walnut-study', 'vintage', 'The Walnut Study', 'Champagne dial, domed acrylic and brown cordovan, as if it had waited in a desk drawer since 1954.', '1950s heirloom warm acrylic retro', {
    purpose: 'everyday', caliber: 'miyota-8215', caseMaterial: 'steel-316l', caseDiameter: 36, lugLength: 'long', caseFinish: 'polished', waterResistance: 30, crown: 'push-pull', crystal: 'acrylic', crystalShape: 'box', arCoating: 'none',
    dialColor: DIAL.champagne, dialFinish: 'sunburst', markers: 'arabic', lume: 'none', handStyle: 'dauphine', handColor: 'blued', strap: 'cordovan', strapColor: BAND.brown, lugWidth: 18 }),
  item('wireless-hour', 'vintage', 'Wireless Hour', 'A cushion case and cream enamel from the age when the family gathered round the set.', '1930s cushion cream officer', {
    purpose: 'dress', caseShape: 'cushion', caliber: 'eta-6497-1', caseMaterial: 'steel-316l', caseDiameter: 42, lugLength: 'short', caseFinish: 'polished', waterResistance: 30, crown: 'push-pull', crystalShape: 'domed',
    dialColor: DIAL.ivory, dialFinish: 'enamel', markers: 'arabic', lume: 'none', dateWindow: false, handStyle: 'leaf', handColor: 'blued', strap: 'calf', strapColor: BAND.tan, lugWidth: 22 }),
  item('postcard-summer', 'vintage', 'Postcard Summer', 'A faded aqua dial under a tall crystal: a seaside holiday, slightly sun-bleached.', '1960s pastel aqua holiday acrylic', {
    purpose: 'everyday', caliber: 'miyota-8215', caseMaterial: 'steel-316l', caseDiameter: 35, caseFinish: 'mixed', waterResistance: 30, crown: 'push-pull', crystal: 'acrylic', crystalShape: 'domed', arCoating: 'none',
    dialColor: DIAL.aqua, dialFinish: 'sunburst', markers: 'batons', lume: 'c3', handStyle: 'baton', handColor: 'silver', strap: 'calf', strapColor: BAND.orange, lugWidth: 18 }),
  item('projection-room', 'vintage', 'Projection Room', 'A black tonneau dial with gilt numerals, lit like the beam above a matinée audience.', '1940s tonneau cinema black gilt', {
    purpose: 'dress', caseShape: 'tonneau', caliber: 'peseux-7001', caseMaterial: 'gold-rose', caseDiameter: 32, caseFinish: 'polished', waterResistance: 30, crown: 'push-pull', crystal: 'acrylic', crystalShape: 'domed', arCoating: 'none',
    dialColor: DIAL.black, dialFinish: 'sunburst', markers: 'arabic', lume: 'none', dateWindow: false, handStyle: 'leaf', handColor: 'gold', strap: 'calf', strapColor: BAND.brown, lugWidth: 18 }),
  item('long-way-home', 'vintage', 'Long Way Home', 'A gilt cushion, an oxblood dial and a tan strap broken in over many long drives.', '1970s cushion oxblood gold-tone road', {
    purpose: 'everyday', caseShape: 'cushion', caliber: 'miyota-8215', caseMaterial: 'steel-316l', coating: 'pvd-gold', caseDiameter: 37, lugLength: 'short', caseFinish: 'brushed', waterResistance: 50, crown: 'push-pull', crystal: 'mineral', crystalShape: 'domed',
    dialColor: DIAL.burgundy, dialFinish: 'matte', markers: 'batons', lume: 'c3', handStyle: 'sword', handColor: 'gold', strap: 'calf', strapColor: BAND.tan, lugWidth: 20 }),

  // ---------------------------------------------------------------- avant-garde
  item('obsidian-monolith', 'avant-garde', 'Obsidian Monolith', 'A square of black ceramic with no numbers and no apology.', 'ceramic black square stealth futuristic', {
    purpose: 'everyday', caseShape: 'square', caliber: 'miyota-9039', caseMaterial: 'ceramic', caseDiameter: 38, lugLength: 'short', caseFinish: 'polished', waterResistance: 50, crown: 'push-pull', caseback: 'solid',
    dialColor: DIAL.black, dialFinish: 'sunburst', markers: 'none', lume: 'c3', dateWindow: false, handStyle: 'sword', handColor: 'white', strap: 'rubber', strapColor: BAND.black, lugWidth: 20 }),
  item('open-lantern', 'avant-garde', 'Open Lantern', 'Forged carbon like frozen smoke, with the balance wheel beating in the open at nine.', 'carbon open-heart skeleton light technical', {
    purpose: 'everyday', caliber: 'tmi-nh38a', caseMaterial: 'forged-carbon', caseDiameter: 42, lugLength: 'short', caseFinish: 'beadblast', waterResistance: 100,
    dialColor: DIAL.grey, dialFinish: 'matte', markers: 'batons', lume: 'bgw9', dateWindow: false, handStyle: 'sword', handColor: 'white', strap: 'rubber', strapColor: BAND.stone, lugWidth: 22 }),
  item('comet-shard', 'avant-garde', 'Comet Shard', 'A tonneau of grade 5 titanium holding a slice of iron that fell from the sky.', 'meteorite tonneau titanium space', {
    purpose: 'everyday', caseShape: 'tonneau', caliber: 'sellita-sw300-1', caseMaterial: 'titanium-5', caseDiameter: 36, lugLength: 'short', caseFinish: 'mixed', waterResistance: 50, crown: 'push-pull', crystalShape: 'domed',
    dialColor: DIAL.navy, dialFinish: 'meteorite', markers: 'none', lume: 'bgw9', dateWindow: false, handStyle: 'sword', handColor: 'silver', strap: 'rubber', strapColor: BAND.navy, lugWidth: 20 }),
  item('solar-flare', 'avant-garde', 'Solar Flare', 'A yellow sunburst held inside black ceramic, an eclipse seen the other way round.', 'ceramic yellow orange bold contrast', {
    purpose: 'everyday', caliber: 'tmi-nh38a', caseMaterial: 'ceramic', caseDiameter: 41, lugLength: 'short', caseFinish: 'beadblast', waterResistance: 100,
    dialColor: DIAL.champagne, dialFinish: 'sunburst', markers: 'dots', lume: 'c3', dateWindow: false, handStyle: 'baton', handColor: 'black', strap: 'nato', strapColor: BAND.orange, lugWidth: 22 }),
  item('red-room', 'avant-garde', 'The Red Room', 'A rectangle of black DLC steel around a lacquer-red dial: severe outside, theatrical within.', 'rectangle black red dramatic modern', {
    purpose: 'everyday', caseShape: 'rectangular', caliber: 'peseux-7001', caseMaterial: 'steel-316l', coating: 'dlc-black', caseDiameter: 32, lugLength: 'short', caseFinish: 'brushed', waterResistance: 50, crown: 'push-pull',
    dialColor: DIAL.burgundy, dialFinish: 'matte', markers: 'none', lume: 'none', dateWindow: false, handStyle: 'sword', handColor: 'white', strap: 'rubber', strapColor: BAND.wine, lugWidth: 19 }),
  // ---------------------------------------------------------------- everything buyers ask for: the newer choices, shown at work
  item('harvest-moon', 'dress', 'Harvest Moon', 'Fourteen-carat gold around a smoky green dial, with tonight’s moon rising at six.', 'moon-phase moon gold green gradient fume evening', {
    purpose: 'dress', caliber: 'sellita-sw280-1', caseMaterial: 'gold-14k', caseDiameter: 38, caseFinish: 'polished', waterResistance: 30, crown: 'push-pull', crownStyle: 'onion', crystalShape: 'domed', caseback: 'display',
    dialColor: DIAL.forest, dialFinish: 'gradient', markers: 'batons', markerColor: 'gilt', lume: 'none', dateWindow: false, handStyle: 'dauphine', handColor: 'gold', strap: 'suede', strapColor: BAND.green, lugWidth: 20,
    accuracy: 'regulated', movementDecor: 'decorated' }),
  item('tide-table', 'diver', 'Tide Table', 'Scratch-proof hardened steel, a faded aluminium ring and a dial that glows through its own cut-out numerals.', 'hardened steel sandwich aluminium silicone crown-guards tool', {
    purpose: 'dive', caliber: 'miyota-9039', caseMaterial: 'steel-hardened', caseDiameter: 40, caseFinish: 'beadblast', waterResistance: 200, crown: 'screw-down', crownGuards: 'guards', crystal: 'sapphire', arCoating: 'inside',
    bezel: 'dive', bezelColor: 'blue', bezelInsert: 'aluminium', dialColor: DIAL.navy, dialFinish: 'matte', dialLayout: 'sandwich', markers: 'arabic', lume: 'cream', dateWindow: false, handStyle: 'syringe', handColor: 'white',
    strap: 'silicone', strapColor: BAND.stone, lugWidth: 20, strapBars: 'quick' }),
]);

/** The complete design for an entry, keeping the client's own wrist and engraving from `base`. */
export function inspirationDesign(entry, base = DEFAULT_DESIGN) {
  return normalize({ ...base, ...entry.patch });
}

const fold = (text) => String(text).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const words = (text) => fold(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

const INDEX = new Map(INSPIRATION.map((e) => {
  const d = e.patch;
  return [e, words([
    e.name, e.story, MOODS[e.mood], e.mood, ...e.tags,
    OPTIONS.caseShape[d.caseShape], CASE_MATERIALS[d.caseMaterial].name, CALIBERS[d.caliber].type, movementWords(d).plain,
    OPTIONS.dialFinish[d.dialFinish], nameOf(DIAL, d.dialColor), OPTIONS.strap[d.strap],
    d.bezel === 'smooth' ? '' : BEZELS[d.bezel].name, d.gem === 'none' ? '' : GEMS[d.gem].name,
  ].join(' '))];
}));

/**
 * Narrow the gallery. Every filter is optional and they all combine; '' or 'all' means any.
 * `query`: free text, every word must begin some word of the entry (name, story, tags, materials, colours).
 * The other keys are catalogue values: mood (MOODS), shape, material, purpose, strap, dialFinish, dialColor (hex).
 * @returns entries in gallery order.
 */
export function filterInspiration({ query = '', mood, shape, material, purpose, strap, dialFinish, dialColor } = {}) {
  const wanted = words(query);
  const is = (choice, value) => !choice || choice === 'all' || choice === value;
  return INSPIRATION.filter((e) => {
    const d = e.patch;
    return is(mood, e.mood) && is(shape, d.caseShape) && is(material, d.caseMaterial) && is(purpose, d.purpose)
      && is(strap, d.strap) && is(dialFinish, d.dialFinish) && is(dialColor, d.dialColor)
      && wanted.every((w) => INDEX.get(e).some((have) => have.startsWith(w)));
  });
}
