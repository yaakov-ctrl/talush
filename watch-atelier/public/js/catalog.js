// Parts catalog. All lengths are millimetres, densities g/cm3.
// Caliber dimensions come from manufacturer/secondary listings and MUST be confirmed
// against the current manufacturer drawing before production (see README).

const cal = (o) => ({ complications: [], datePos: null, subdials: [], lowTorque: false, skeletonisable: false, rotatable: false, ...o });

export const CALIBERS = {
  'miyota-2035': cal({ name: 'Miyota 2035', type: 'quartz', movementD: 18.5, casingD: 20, height: 3.15, jewels: 0, vph: null, reserve: null, hands: '1.20 / 0.70 / 0.17', handStack: 1.5, lowTorque: true, note: 'Accurate, economical quartz' }),
  'tmi-nh35a': cal({ name: 'Seiko TMI NH35A', type: 'automatic', movementD: 27.4, casingD: 29.36, height: 5.32, jewels: 24, vph: 21600, reserve: 41, hands: '1.50 / 0.90 / 0.20', handStack: 1.9, complications: ['date'], datePos: 3, note: 'The dependable workhorse of independent makers' }),
  'tmi-nh38a': cal({ name: 'Seiko TMI NH38A', type: 'automatic', movementD: 27.4, casingD: 29.36, height: 5.32, jewels: 24, vph: 21600, reserve: 41, hands: '1.50 / 0.90 / 0.20', handStack: 1.9, complications: ['openheart'], note: 'Open heart at 9, no date' }),
  'tmi-nh34a': cal({ name: 'Seiko TMI NH34A (GMT)', type: 'automatic', movementD: 27.4, casingD: 29.36, height: 5.32, jewels: 24, vph: 21600, reserve: 41, hands: '1.50 / 0.90 / 0.20 + GMT', handStack: 2.2, complications: ['date', 'gmt'], datePos: 3, note: 'Second time zone on a 24-hour hand' }),
  'miyota-8215': cal({ name: 'Miyota 8215', type: 'automatic', movementD: 26, casingD: 26, height: 5.67, jewels: 21, vph: 21600, reserve: 42, hands: '1.50 / 1.00 / 0.17', handStack: 1.9, complications: ['date'], datePos: 3, note: 'Honest, economical automatic' }),
  'miyota-9015': cal({ name: 'Miyota 9015', type: 'automatic', movementD: 26, casingD: 26, height: 3.9, jewels: 24, vph: 28800, reserve: 42, hands: '1.50 / 1.00 / 0.17', handStack: 2.1, complications: ['date'], datePos: 3, note: 'Slim, high-beat automatic' }),
  'miyota-9039': cal({ name: 'Miyota 9039', type: 'automatic', movementD: 26, casingD: 26, height: 3.9, jewels: 24, vph: 28800, reserve: 42, hands: '1.50 / 1.00 / 0.17', handStack: 1.75, note: 'The 9015 without a date' }),
  'sellita-sw200-1': cal({ skeletonisable: true, name: 'Sellita SW200-1', type: 'automatic', movementD: 25.6, casingD: 25.6, height: 4.6, jewels: 26, vph: 28800, reserve: 41, hands: '1.50 / 0.90 / 0.25', handStack: 1.9, complications: ['date'], datePos: 3, note: 'The classic Swiss automatic' }),
  'sellita-sw300-1': cal({ skeletonisable: true, name: 'Sellita SW300-1', type: 'automatic', movementD: 25.6, casingD: 25.6, height: 3.6, jewels: 25, vph: 28800, reserve: 42, hands: '1.50 / 0.90 / 0.25', handStack: 1.9, complications: ['date'], datePos: 3, note: 'Slim Swiss automatic' }),
  'ljp-g100': cal({ skeletonisable: true, name: 'La Joux-Perret G100', type: 'automatic', movementD: 25.6, casingD: 25.6, height: 4.45, jewels: 24, vph: 28800, reserve: 68, hands: '1.50 / 0.90 / 0.25', handStack: 1.9, complications: ['date'], datePos: 3, note: 'Swiss, long power reserve' }),
  'eta-6497-1': cal({ skeletonisable: true, rotatable: true, name: 'ETA/Unitas 6497-1', type: 'manual', movementD: 36.6, casingD: 36.6, height: 4.5, jewels: 17, vph: 18000, reserve: 46, hands: 'per ETA drawing', handStack: 2.0, complications: ['smallseconds'], subdials: [9], note: 'Large hand-wound calibre of pocket-watch origin' }),
  'seagull-st1901': cal({ name: 'Seagull ST1901', type: 'manual', movementD: 31, casingD: 31, height: 7.0, jewels: 19, vph: 21600, reserve: 45, hands: 'per Seagull drawing', handStack: 2.4, complications: ['chrono'], subdials: [3, 9], note: 'Column-wheel mechanical chronograph' }),
};

CALIBERS['peseux-7001'] = cal({ skeletonisable: true, rotatable: true, name: 'ETA/Peseux 7001', type: 'manual', movementD: 23.3, casingD: 23.3, height: 2.5, jewels: 17, vph: 21600, reserve: 42, hands: 'per ETA drawing', handStack: 1.6, complications: ['smallseconds'], subdials: [6], note: 'Very thin hand-wound calibre for dress pieces' });

// More origins and types, so that every origin the client may ask for has an honest option.
Object.assign(CALIBERS, {
  'seagull-st2130': cal({ name: 'Seagull ST2130', type: 'automatic', movementD: 25.6, casingD: 25.6, height: 4.6, jewels: 28, vph: 28800, reserve: 40, hands: '1.50 / 0.90 / 0.25', handStack: 1.9, complications: ['date'], datePos: 3, note: 'Chinese high-beat automatic on the classic Swiss layout' }),
  'seagull-st3600': cal({ skeletonisable: true, rotatable: true, name: 'Seagull ST3600', type: 'manual', movementD: 36.6, casingD: 36.6, height: 4.5, jewels: 17, vph: 21600, reserve: 42, hands: 'per Seagull drawing', handStack: 2.0, complications: ['smallseconds'], subdials: [9], note: 'Large Chinese hand-wound calibre of pocket-watch layout' }),
  'ronda-715': cal({ name: 'Ronda 715', type: 'quartz', movementD: 25.6, casingD: 26, height: 3.0, jewels: 5, vph: null, reserve: null, hands: '1.20 / 0.70 / 0.20', handStack: 1.5, complications: ['date'], datePos: 3, lowTorque: true, note: 'Swiss quartz with a date, repairable rather than disposable' }),
});

// Where each calibre is made, a rough trade price for one loose movement in US dollars [low, high], and what
// ownership is like in plain words. The prices are wide on purpose: they feed a rough estimate, never a quote.
const JAPAN = 'Dependable and cheap to keep: any watchmaker services it, or simply fits a new one for little money.';
const SWISS = 'Regulated more closely in the better grades and serviced everywhere, every five to seven years, at a higher bill than a Japanese calibre.';
const CHINA = 'Honest value. Quality varies more from piece to piece, so your watchmaker checks and regulates it before casing; a failed one is usually replaced rather than repaired.';
const QUARTZ = 'A few seconds a month, far more accurate than any mechanical watch; a battery every two to three years.';
const TRADE = {
  'miyota-2035': ['Japan', [15, 60], `${QUARTZ} When it fails it is replaced, not repaired.`], 'ronda-715': ['Switzerland', [30, 110], `${QUARTZ} It can be repaired.`],
  'tmi-nh35a': ['Japan', [50, 150], JAPAN], 'tmi-nh38a': ['Japan', [50, 150], JAPAN], 'tmi-nh34a': ['Japan', [70, 200], JAPAN], 'miyota-8215': ['Japan', [50, 140], JAPAN],
  'miyota-9015': ['Japan', [130, 300], JAPAN], 'miyota-9039': ['Japan', [130, 300], JAPAN],
  'sellita-sw200-1': ['Switzerland', [250, 550], SWISS], 'sellita-sw300-1': ['Switzerland', [450, 950], SWISS], 'ljp-g100': ['Switzerland', [350, 750], SWISS],
  'eta-6497-1': ['Switzerland', [250, 600], SWISS], 'peseux-7001': ['Switzerland', [300, 750], SWISS],
  'seagull-st1901': ['China', [200, 500], CHINA], 'seagull-st2130': ['China', [60, 180], CHINA], 'seagull-st3600': ['China', [50, 160], CHINA],
};
for (const [id, [origin, cost, upkeep]] of Object.entries(TRADE)) Object.assign(CALIBERS[id], { origin, cost, upkeep });

/** Case shapes. length = width x ratio. maxWR reflects what shaped gaskets and crystals can reasonably seal. */
export const SHAPES = {
  round: { name: 'Round', ratio: 1, maxWR: 300 },
  cushion: { name: 'Cushion', ratio: 1, maxWR: 300 },
  tonneau: { name: 'Tonneau', ratio: 1.22, maxWR: 50, shapedDial: true },
  rectangular: { name: 'Rectangular', ratio: 1.38, maxWR: 50, shapedDial: true },
  square: { name: 'Square', ratio: 1, maxWR: 50, shapedDial: true },
};

export const CASE_MATERIALS = {
  'steel-316l': { name: '316L steel', density: 8.0, color: '#c9cbce', coatable: true, metal: true },
  'steel-904l': { name: '904L steel', density: 8.0, color: '#d4d6d9', coatable: true, metal: true },
  'titanium-2': { name: 'Grade 2 titanium', density: 4.51, color: '#9b9a96', coatable: true, metal: true },
  'titanium-5': { name: 'Grade 5 titanium', density: 4.43, color: '#a7a6a1', coatable: true, metal: true },
  bronze: { name: 'CuSn8 bronze', density: 8.8, color: '#b07f4f', metal: true },
  'gold-yellow': { name: '18K yellow gold', density: 15.5, color: '#d9b45b', metal: true, precious: true },
  'gold-rose': { name: '18K rose gold', density: 15.2, color: '#d49a7a', metal: true, precious: true },
  'gold-white': { name: '18K white gold', density: 15.7, color: '#d8d6cf', metal: true, precious: true },
  platinum: { name: '950 platinum', density: 20.1, color: '#dcdde0', metal: true, precious: true },
  ceramic: { name: 'ZrO2 ceramic', density: 6.0, color: '#26272a', specialist: true },
  'forged-carbon': { name: 'Forged carbon', density: 1.55, color: '#33343a', specialist: true },
};

export const DIVE_WR = [100, 200, 300];
export const WR = {
  30: { wall: 1.8, sapphire: 1.2, label: '30 m (rain, splashes)' },
  50: { wall: 2.0, sapphire: 1.5, label: '50 m (washing)' },
  100: { wall: 2.5, sapphire: 2.0, label: '100 m (swimming)' },
  200: { wall: 3.0, sapphire: 3.0, label: '200 m (diving)' },
  300: { wall: 3.5, sapphire: 4.0, label: '300 m (professional diving)' },
};

export const BEZELS = {
  smooth: { name: 'Polished smooth', width: 2.0, height: 0.3 },
  dive: { name: 'Unidirectional dive', width: 4.2, height: 0.8, rotating: true },
  gmt: { name: '24-hour GMT', width: 4.2, height: 0.8, rotating: true },
  tachymeter: { name: 'Tachymeter', width: 3.4, height: 0.5 },
  fluted: { name: 'Fluted', width: 2.6, height: 0.6, needsMetal: true },
  gemset: { name: 'Gem-set', width: null, height: 0.6, needsMetal: true },
  stepped: { name: 'Stepped', width: 2.6, height: 0.7 },
  coin: { name: 'Coin-edge', width: 2.4, height: 0.6 },
};

export const GEMS = {
  none: { name: 'No stones' },
  diamond: { name: 'Natural diamond', color: '#f4fbff' },
  'lab-diamond': { name: 'Laboratory diamond', color: '#eef8ff' },
  sapphire: { name: 'Blue sapphire', color: '#2f5fd0' },
  ruby: { name: 'Ruby', color: '#c0243f' },
};

export const OPTIONS = {
  caseShape: Object.fromEntries(Object.entries(SHAPES).map(([k, v]) => [k, v.name])),
  caseFinish: { brushed: 'Brushed', polished: 'Mirror polished', mixed: 'Brushed and polished', beadblast: 'Matte, bead-blasted' },
  coating: { none: 'Uncoated', 'dlc-black': 'Black DLC', 'pvd-gold': 'Gold-tone PVD' },
  lugLength: { short: 'Short lugs', regular: 'Regular lugs', long: 'Long lugs' },
  crown: { 'push-pull': 'Push-pull crown', 'screw-down': 'Screw-down crown' },
  crystal: { sapphire: 'Sapphire', mineral: 'Mineral glass', acrylic: 'Acrylic' },
  crystalShape: { flat: 'Flat', domed: 'Domed', box: 'Box' },
  arCoating: { none: 'No anti-reflective', inside: 'Inner anti-reflective', both: 'Double anti-reflective' },
  caseback: { solid: 'Solid back', display: 'Sapphire display back' },
  bezelColor: { black: 'Black', blue: 'Blue', green: 'Green', metal: 'Case metal' },
  dialFinish: { matte: 'Matte', sunburst: 'Sunburst', guilloche: 'Guilloché', enamel: 'Grand feu enamel', meteorite: 'Meteorite', mop: 'Mother of pearl', skeleton: 'Skeleton (openworked)', lacquer: 'Lacquer', stone: 'Hardstone', marquetry: 'Marquetry' },
  // The pattern or technique within the dial finish; 'classic' is the finish's usual form. See DIAL_ART.
  dialArt: { classic: 'Classic', hobnail: 'Clous de Paris (hobnail)', barleycorn: 'Barleycorn', wave: 'Wave', basketweave: 'Basket weave', cloisonne: 'Cloisonné', champleve: 'Champlevé', flinque: 'Flinqué (enamel over guilloché)', onyx: 'Onyx', lapis: 'Lapis lazuli', malachite: 'Malachite', straw: 'Straw', wood: 'Wood veneer' },
  dialLayout: { standard: 'Single level', sector: 'Sector', layered: 'Multi-level' },
  bridgeStyle: { openworked: 'Geometric openwork', scroll: 'Engraved scrollwork' },
  // Read only when dialFinish is 'skeleton'.
  bridgeFinish: { grained: 'Straight-grained, bevelled', frosted: 'Frosted', polished: 'Hand-polished bevels' },
  bridgeColor: { rhodium: 'Rhodium', gilt: 'Gilt', rose: 'Rose gilt', black: 'Black', blue: 'Blue' },
  chapterRing: { full: 'Full chapter ring', slim: 'Slim chapter ring', arc: 'Upper arc only', none: 'No chapter ring' },
  chapterColor: { silver: 'Silvered', gilt: 'Gilt', black: 'Black', white: 'White', blue: 'Blue' },
  markerColor: { auto: 'Matched to the hands', silver: 'Silvered', gilt: 'Gilt', black: 'Black', white: 'White', blue: 'Blue' },
  crownStyle: { knurled: 'Knurled crown', onion: 'Ribbed onion crown', cabochon: 'Cabochon-set crown', conical: 'Conical pilot crown' },
  crownPosition: { 3: 'Crown at 3', 4: 'Crown at 4', 12: 'Crown at 12' },
  lugStyle: { classic: 'Classic lugs', teardrop: 'Teardrop lugs', wire: 'Wire lugs', integrated: 'Integrated lugs' },
  stitching: { tonal: 'Tonal stitching', contrast: 'Contrast stitching', none: 'No stitching' },
  gemSetting: { bezel: 'Brilliants on the bezel', baguette: 'Baguettes on the bezel', indices: 'Stones as hour markers', pave: 'Pavé dial' },
  engravingMotif: { none: 'No decorative engraving', scroll: 'Scrollwork', geometric: 'Geometric', floral: 'Floral', waves: 'Waves' },
  engravingOn: { bezel: 'Bezel', case: 'Case', 'case-bezel': 'Case and bezel', movement: 'Movement bridges' },
  markers: { batons: 'Applied batons', arabic: 'Arabic numerals', 'arabic-raised': 'Raised Arabic numerals', breguet: 'Breguet numerals', roman: 'Roman numerals', hebrew: 'Hebrew letter numerals (Aleph to Yod-Bet)', dots: 'Diver dots', none: 'Unmarked' },
  lume: { none: 'No lume', c3: 'Super-LumiNova C3', bgw9: 'Super-LumiNova BGW9' },
  handStyle: { baton: 'Baton', dauphine: 'Dauphine', sword: 'Sword', mercedes: 'Mercedes', leaf: 'Leaf', breguet: 'Breguet', cathedral: 'Cathedral', syringe: 'Syringe', openworked: 'Openworked' },
  handColor: { silver: 'Rhodium', gold: 'Gilt', black: 'Black', blued: 'Heat-blued steel', white: 'White' },
  strap: { calf: 'Calf leather', alligator: 'Alligator', cordovan: 'Shell cordovan', lizard: 'Lizard', ostrich: 'Ostrich', suede: 'Suede', rubber: 'FKM rubber', nato: 'NATO textile', bracelet: 'Metal bracelet', milanese: 'Milanese mesh' },
  quality: { standard: 'Standard', fine: 'Fine', haute: 'Haute' },
  purpose: { everyday: 'Everyday', dive: 'Diving', dress: 'Dress', field: 'Field', travel: 'Travel', chrono: 'Chronograph' },
};

/** Which dialArt values belong to which dialFinish, besides 'classic'. */
export const DIAL_ART = {
  guilloche: ['hobnail', 'barleycorn', 'wave', 'basketweave'], enamel: ['cloisonne', 'champleve', 'flinque'],
  stone: ['onyx', 'lapis', 'malachite'], marquetry: ['straw', 'wood'],
};

// Strap widths a strap maker stocks or cuts; wide enough for the smallest and the largest case.
export const LUG_WIDTHS = [12, 14, 16, 18, 19, 20, 21, 22, 24, 26];
export const GEM_SIZES = [1.0, 1.3, 1.5, 2.0];
export const DIAL_COLORS = ['#101114', '#f3efe4', '#1c3a63', '#20452f', '#6e1f28', '#c98d6b', '#8a8d91', '#e9c46a', '#7fb7b2'];
export const STRAP_COLORS = ['#1b1b1d', '#5a3a26', '#9a6b43', '#1f3150', '#2f4a35', '#6b2430', '#b9b2a3', '#d35b2c'];

// Any size is allowed: the range only keeps nonsense out. What is too small for a movement is refused by the engine, with the reason.
export const RANGES = { caseDiameter: [24, 60, 0.5], wrist: [11, 26, 0.5] };

export const DEFAULT_DESIGN = {
  purpose: 'everyday', wrist: 17, caseShape: 'round', caliber: 'miyota-9015',
  caseMaterial: 'steel-316l', caseDiameter: 39, lugLength: 'regular', caseFinish: 'mixed', coating: 'none',
  waterResistance: 100, caseback: 'display', crown: 'screw-down',
  crystal: 'sapphire', crystalShape: 'flat', arCoating: 'inside',
  bezel: 'smooth', bezelColor: 'metal', gem: 'none', gemSize: 1.3,
  dialColor: '#1c3a63', dialFinish: 'sunburst', markers: 'batons', lume: 'c3', dateWindow: true,
  handStyle: 'dauphine', handColor: 'silver',
  bridgeFinish: 'grained', bridgeColor: 'rhodium', chapterRing: 'full', chapterColor: 'silver', bridgeStyle: 'openworked',
  dialArt: 'classic', dialLayout: 'standard', markerColor: 'auto', crownStyle: 'knurled', crownPosition: '3', lugStyle: 'classic', stitching: 'tonal',
  gemSetting: 'bezel', engravingMotif: 'none', engravingOn: 'bezel',
  strap: 'calf', strapColor: '#5a3a26', lugWidth: 20,
  quality: 'fine', engraving: '', customWork: '',
};

export const PRESETS = {
  dive: { label: 'The Abyss', line: 'Deep-water diver, black and steel', patch: { purpose: 'dive', caliber: 'tmi-nh35a', caseDiameter: 41, waterResistance: 200, caseback: 'solid', crown: 'screw-down', crystal: 'sapphire', crystalShape: 'domed', bezel: 'dive', bezelColor: 'black', gem: 'none', dialColor: '#101114', dialFinish: 'matte', markers: 'dots', lume: 'bgw9', handStyle: 'mercedes', handColor: 'silver', strap: 'bracelet', lugWidth: 20, caseMaterial: 'steel-316l', coating: 'none' } },
  dress: { label: 'The Sonata', line: 'Rose gold, enamel, blued hands', patch: { purpose: 'dress', caliber: 'sellita-sw300-1', caseDiameter: 37, waterResistance: 30, caseback: 'display', crown: 'push-pull', crystal: 'sapphire', crystalShape: 'domed', bezel: 'smooth', bezelColor: 'metal', gem: 'none', dialColor: '#f3efe4', dialFinish: 'enamel', markers: 'roman', lume: 'none', dateWindow: false, handStyle: 'leaf', handColor: 'blued', strap: 'alligator', strapColor: '#1b1b1d', lugWidth: 19, caseMaterial: 'gold-rose', coating: 'none', caseFinish: 'polished' } },
  field: { label: 'The Expedition', line: 'Matte titanium field watch', patch: { purpose: 'field', caliber: 'miyota-9039', caseDiameter: 38, waterResistance: 100, caseback: 'solid', crown: 'screw-down', crystal: 'sapphire', crystalShape: 'flat', bezel: 'smooth', bezelColor: 'metal', gem: 'none', dialColor: '#20452f', dialFinish: 'matte', markers: 'arabic', lume: 'c3', dateWindow: false, handStyle: 'sword', handColor: 'white', strap: 'nato', strapColor: '#2f4a35', lugWidth: 20, caseMaterial: 'titanium-2', coating: 'none', caseFinish: 'beadblast' } },
  travel: { label: 'The Meridian', line: 'Two time zones for the traveller', patch: { purpose: 'travel', caliber: 'tmi-nh34a', caseDiameter: 40, waterResistance: 100, caseback: 'solid', crown: 'screw-down', crystal: 'sapphire', crystalShape: 'flat', bezel: 'gmt', bezelColor: 'blue', gem: 'none', dialColor: '#101114', dialFinish: 'sunburst', markers: 'batons', lume: 'bgw9', dateWindow: true, handStyle: 'baton', handColor: 'silver', strap: 'bracelet', lugWidth: 20, caseMaterial: 'steel-316l', coating: 'none' } },
  chrono: { label: 'The Paddock', line: 'Column-wheel racing chronograph', patch: { purpose: 'chrono', caliber: 'seagull-st1901', caseDiameter: 40, waterResistance: 50, caseback: 'display', crown: 'push-pull', crystal: 'sapphire', crystalShape: 'domed', bezel: 'tachymeter', bezelColor: 'black', gem: 'none', dialColor: '#f3efe4', dialFinish: 'matte', markers: 'batons', lume: 'c3', dateWindow: false, handStyle: 'baton', handColor: 'black', strap: 'calf', strapColor: '#1b1b1d', lugWidth: 20, caseMaterial: 'steel-316l', coating: 'none' } },
  salon: { label: 'The Arcade', line: 'Art-deco rectangle, hand-wound', patch: { purpose: 'dress', caseShape: 'rectangular', caliber: 'peseux-7001', caseDiameter: 30, waterResistance: 30, caseback: 'display', crown: 'push-pull', crystal: 'sapphire', crystalShape: 'domed', bezel: 'smooth', bezelColor: 'metal', gem: 'none', dialColor: '#e8dcc0', dialFinish: 'guilloche', markers: 'roman', lume: 'none', dateWindow: false, handStyle: 'leaf', handColor: 'blued', strap: 'alligator', strapColor: '#3a2416', lugWidth: 20, caseMaterial: 'gold-yellow', coating: 'none', caseFinish: 'polished' } },
};

// ---------- personalisation (begin): the client's own words and marks on the back, the side and the dial ----------
// A symbol is drawn in a square from -1 to 1 (y down): `d` is filled (even-odd), `s` is stroked `w` wide with round ends.
const starPath = [...Array(10)].map((_, i) => { const r = i % 2 ? 0.42 : 1, t = (i * Math.PI) / 5; return `${i ? 'L' : 'M'}${(r * Math.sin(t)).toFixed(3)} ${(-r * Math.cos(t)).toFixed(3)}`; }).join('') + 'Z';
const dot = (x, y, r) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
export const SYMBOLS = {
  star: { name: 'Star', d: starPath },
  heart: { name: 'Heart', d: 'M0 .95C-.55 .5-1 .1-1-.35C-1-.72-.72-.95-.45-.95C-.25-.95-.08-.82 0-.62C.08-.82 .25-.95 .45-.95C.72-.95 1-.72 1-.35C1 .1 .55 .5 0 .95Z' },
  anchor: { name: 'Anchor', d: 'M-.95 .1L-.5 .22L-.78 .55ZM.95 .1L.5 .22L.78 .55Z', s: `M0-.5V.88M-.36-.22H.36M-.72 .3Q-.62 .86 0 .88Q.62 .86 .72 .3${dot(0, -0.72, 0.2)}`, w: 0.15 },
  crown: { name: 'Crown', d: `M-.82 .42L-.98-.3L-.46 .05L0-.62L.46 .05L.98-.3L.82 .42ZM-.82 .56H.82V.8H-.82Z${dot(-0.98, -0.46, 0.11)}${dot(0, -0.8, 0.12)}${dot(0.98, -0.46, 0.11)}` },
  circle: { name: 'Initials in a circle', s: dot(0, 0, 0.92), w: 0.1 },
  starofdavid: { name: 'Star of David', s: 'M0-.96L.83 .48H-.83ZM0 .96L.83-.48H-.83Z', w: 0.12 },
  cross: { name: 'Cross', d: 'M-.15-1H.15V-.42H.62V-.12H.15V1H-.15V-.12H-.62V-.42H-.15Z' },
  crescent: { name: 'Crescent', d: 'M.423-.906A1 1 0 1 0 .423 .906A.93 .93 0 1 1 .423-.906Z' },
  hamsa: { name: 'Hamsa', d: `M-.46-.2H.46V.4Q.46 .92 0 .96Q-.46 .92-.46 .4Z${dot(0, 0.36, 0.14)}`, s: 'M-.31-.3V-.72M0-.3V-.9M.31-.3V-.72M-.5 .3Q-.9 .2-.82-.22M.5 .3Q.9 .2 .82-.22', w: 0.24 },
  infinity: { name: 'Infinity', s: 'M0 0C.3-.5 1-.5 1 0C1 .5 .3 .5 0 0C-.3-.5-1-.5-1 0C-1 .5-.3 .5 0 0', w: 0.16 },
};
/** A logo is stored with the design as a small PNG data URL: at most this many characters, at most 256 px a side. */
export const MARK_IMAGE_MAX = 24000;
export const MARKS_MAX = 6;
export const TEXT_LIMITS = { engraving: 60, engraving2: 60, engraving3: 60, mark: 20 }; // a long line is never cut: it is made smaller, then continued on the next line (personal.js backOf)
/** The choices inside one mark (a letter, a word, a symbol or the client's logo, placed somewhere on the watch). */
export const MARK_OPTIONS = {
  kind: { text: 'Letters or a word', symbol: 'Symbol', logo: 'Your own logo' },
  symbol: Object.fromEntries(Object.entries(SYMBOLS).map(([k, v]) => [k, v.name])),
  place: { auto: 'Best place', dial12: 'Dial, under 12', dial6: 'Dial, above 6', dialCentre: 'Dial, centre line', bridge: 'On a bridge', plaque: 'On a small plaque', ring: 'Chapter ring, at 12', bezel: 'Bezel, at 6', flank: 'Side of the case', crown: 'End of the crown', buckle: 'Buckle or clasp', back: 'Back of the watch', rotor: 'On the rotor', free: 'Anywhere on the front', backFree: 'Anywhere on the back' },
  font: { block: 'Block capitals', serif: 'Serif', script: 'Italic (script is drawn as italic serif)', condensed: 'Condensed capitals', stencil: 'Stencil capitals', stacked: 'Stacked initials', ringed: 'Monogram in a circle',
    mono: 'Typewriter', hairline: 'Fine-line capitals', heavy: 'Heavy capitals', roman: 'Wide Roman capitals', bolditalic: 'Bold italic' },
  technique: { printed: 'Printed', applied: 'Applied metal', engraved: 'Engraved', cutout: 'Cut through', enamel: 'Enamel-filled', glass: 'Under the glass' },
  size: { small: 'Small', medium: 'Medium', bold: 'Bold' },
  color: { auto: 'Matched to the watch', silver: 'Polished steel', gilt: 'Gold tone', rose: 'Rose gold tone', blue: 'Blued steel', black: 'Black', white: 'White', contrast: 'Contrast with the case' },
  // what the mark stands on: nothing (the letter itself is the object), or a small plate of a chosen shape
  backing: { none: 'No plate', rounded: 'Rounded plate', oval: 'Oval plate', shield: 'Shield', round: 'Round plate' },
  turn: { flat: 'Straight', curve: 'Follows the curve', free: 'Free angle' },
  relief: { auto: 'As it is made', flush: 'Flush', raised: 'Raised', sunk: 'Sunk' },
};
Object.assign(OPTIONS, {
  engravingFont: { block: MARK_OPTIONS.font.block, serif: MARK_OPTIONS.font.serif, script: 'Script (drawn as italic serif)', roman: MARK_OPTIONS.font.roman, hairline: MARK_OPTIONS.font.hairline, heavy: MARK_OPTIONS.font.heavy, mono: MARK_OPTIONS.font.mono, bolditalic: MARK_OPTIONS.font.bolditalic }, engravingLayout: { straight: 'Straight lines', arc: 'On an arc' },
});
// `marks` is a list of up to MARKS_MAX marks, kept as JSON text so that every design value stays a plain value; `markImage` is the client's one logo.
Object.assign(DEFAULT_DESIGN, { engraving2: '', engraving3: '', engravingFont: 'serif', engravingLayout: 'straight', marks: '', markImage: '' });
// ---------- personalisation (end) ----------

// ---------- everything buyers ask for (begin): the choices knowhow.js listed as missing, as real catalogue values ----------
// Every default below is what the watch was before the field existed, so a design saved earlier loads unchanged.
Object.assign(CALIBERS, {
  'sellita-sw280-1': cal({ name: 'Sellita SW280-1 (moon phase)', type: 'automatic', movementD: 25.6, casingD: 25.6, height: 5.4, jewels: 26, vph: 28800, reserve: 41, hands: '1.50 / 0.90 / 0.25', handStack: 2.0, complications: ['date', 'moonphase'], datePos: 3, moon: 6, note: 'Swiss automatic with a moon phase at 6' }),
  'miyota-9130': cal({ name: 'Miyota 9130 (power reserve)', type: 'automatic', movementD: 26, casingD: 26, height: 5.52, jewels: 26, vph: 28800, reserve: 40, hands: '1.50 / 1.00 / 0.17', handStack: 2.1, complications: ['date', 'powerreserve'], datePos: 3, gauge: 12, note: 'High-beat automatic with a power-reserve gauge at 12' }),
  'sellita-sw500-1': cal({ name: 'Sellita SW500-1 (automatic chronograph)', type: 'automatic', movementD: 30, casingD: 30, height: 7.9, jewels: 25, vph: 28800, reserve: 62, hands: 'per Sellita drawing', handStack: 2.6, complications: ['date', 'chrono'], datePos: 3, subdials: [6, 9, 12], note: 'Swiss self-winding chronograph, three counters' }),
  'epson-vs42': cal({ name: 'Epson VS42 (solar)', type: 'solar', movementD: 24, casingD: 24.6, height: 3.6, jewels: 2, vph: null, reserve: null, hands: 'per Epson drawing', handStack: 1.5, complications: ['date'], datePos: 3, lowTorque: true, note: 'Light-powered quartz: a cell under the dial charges it, about six months of running in the dark' }),
});
for (const [id, [origin, cost, upkeep]] of Object.entries({
  'sellita-sw280-1': ['Switzerland', [550, 1200], SWISS], 'miyota-9130': ['Japan', [200, 450], JAPAN],
  'sellita-sw500-1': ['Switzerland', [900, 1900], `${SWISS} A chronograph has about twice the parts, so its service costs roughly double.`],
  'epson-vs42': ['Japan', [40, 130], 'A few seconds a month, with no battery to change; the storage cell lasts ten years or more and is then replaced like a battery.'],
})) Object.assign(CALIBERS[id], { origin, cost, upkeep });
// Calibre facts buyers check: do the seconds stop when the crown is pulled (hack), and can a self-winding one be wound by the crown.
const NO_HACK = ['miyota-8215', 'eta-6497-1', 'peseux-7001', 'seagull-st1901', 'seagull-st3600'];
for (const [id, c] of Object.entries(CALIBERS)) Object.assign(c, { hack: !NO_HACK.includes(id), handWind: c.type === 'automatic' || c.type === 'manual' });

Object.assign(CASE_MATERIALS, {
  'gold-14k': { name: '14K yellow gold', density: 13.1, color: '#d6b970', metal: true, precious: true },
  'steel-hardened': { name: 'Surface-hardened 316L steel', density: 8.0, color: '#c3c5c9', coatable: true, metal: true, hardened: true },
});
GEMS.emerald = { name: 'Emerald', color: '#1f9d63' };

Object.assign(OPTIONS.coating, { 'pvd-rose': 'Rose-gold-tone PVD' });
Object.assign(OPTIONS.dialFinish, { gradient: 'Gradient (fumé)' });
Object.assign(OPTIONS.dialLayout, { sandwich: 'Sandwich (cut-out markers over a glowing plate)' });
Object.assign(OPTIONS.lume, { cream: 'Vintage cream lume' });
Object.assign(OPTIONS.handColor, { 'blue-painted': 'Blue lacquer' });
Object.assign(OPTIONS.crownPosition, { 9: 'Crown at 9 (left side)' });
Object.assign(OPTIONS.strap, { silicone: 'Silicone', canvas: 'Canvas (sailcloth)' });
/** Where a part may be made. 'any' leaves it to the watchmaker, who states it in the offer. */
export const PART_ORIGIN = { any: 'Wherever the watchmaker sources it', switzerland: 'Switzerland', germany: 'Germany', japan: 'Japan', asia: 'China or Hong Kong', europe: 'Elsewhere in Europe' };
Object.assign(OPTIONS, {
  // movement
  accuracy: { delivered: 'As delivered', regulated: 'Regulated by your watchmaker', chronometer: 'Certified chronometer' },
  movementDecor: { plain: 'Plain, as supplied', decorated: 'Decorated', 'custom-rotor': 'Decorated, with your own rotor' },
  // case
  hallmark: { maker: 'Maker’s fineness stamp', assay: 'Official assay-office hallmark' },
  assembly: { any: 'Wherever the chosen watchmaker works', switzerland: 'Switzerland', germany: 'Germany', asia: 'China or Hong Kong' },
  caseOrigin: { ...PART_ORIGIN }, dialOrigin: { ...PART_ORIGIN }, handsOrigin: { ...PART_ORIGIN }, strapOrigin: { ...PART_ORIGIN },
  // bezel and stones
  bezelInsert: { ceramic: 'Ceramic', aluminium: 'Anodised aluminium', sapphire: 'Sapphire', steel: 'Engraved steel' },
  bezelClicks: { 120: '120 clicks', 60: '60 clicks' },
  gemGrade: { good: 'Good (clean to the eye)', fine: 'Fine (F-G colour, VS clarity)', top: 'Top (D-F colour, VVS clarity)' },
  gemCertificate: { none: 'Maker’s written statement', lab: 'Independent laboratory report' },
  // dial
  patternMake: { auto: 'As the finish level decides', stamped: 'Pressed', cnc: 'Machine-cut', hand: 'Hand-turned on a rose engine' },
  datePosition: { 'at-3': 'Date at 3', 'at-430': 'Date between 4 and 5', 'at-6': 'Date at 6' },
  dateDisc: { white: 'White date disc', black: 'Black date disc', matched: 'Date disc matched to the dial' },
  // markers and hands
  markerMake: { auto: 'Usual for the style', applied: 'Applied (raised metal)', printed: 'Printed' },
  lumeGrade: { standard: 'Standard grade', strong: 'Extra-strong grade (X1)' },
  lumeDial: { markers: 'Markers and hands only', full: 'Whole dial glows' },
  handLume: { lumed: 'Hands glow with the markers', plain: 'Plain hands, no glow' },
  // crown
  crownGuards: { none: 'No crown guards', guards: 'Crown guards' },
  // strap
  clasp: { auto: 'Usual for the strap', pin: 'Pin buckle', folding: 'Folding clasp', butterfly: 'Butterfly clasp', micro: 'Folding clasp with micro-adjustment', dive: 'Folding clasp with wetsuit extension' },
  braceletLinks: { solid: 'Solid links and end links', folded: 'Folded links, hollow end links' },
  braceletFix: { pins: 'Pinned links', screws: 'Screwed links' },
  braceletTaper: { none: 'Straight', taper: 'Tapers toward the clasp' },
  strapBars: { standard: 'Standard spring bars', quick: 'Quick-release bars', drilled: 'Drilled lugs' },
  leatherGrade: { 'full-grain': 'Full-grain leather', corrected: 'Corrected-grain leather' },
  strapLining: { leather: 'Leather lining', rubberised: 'Sweat-proof rubberised lining' },
  strapMake: { workshop: 'Machine-stitched', hand: 'Cut and saddle-stitched by hand' },
});
RANGES.thicknessTarget = [5, 25, 0.5]; // 0 means no target
Object.assign(DEFAULT_DESIGN, {
  accuracy: 'delivered', movementDecor: 'plain', hallmark: 'maker', assembly: 'any', caseOrigin: 'any', dialOrigin: 'any', handsOrigin: 'any', strapOrigin: 'any', thicknessTarget: 0,
  bezelInsert: 'ceramic', bezelClicks: '120', gemGrade: 'fine', gemCertificate: 'none',
  patternMake: 'auto', datePosition: 'at-3', dateDisc: 'white', markerMake: 'auto', lumeGrade: 'standard', lumeDial: 'markers', handLume: 'lumed',
  crownGuards: 'none', clasp: 'auto', braceletLinks: 'solid', braceletFix: 'pins', braceletTaper: 'none', strapBars: 'standard', leatherGrade: 'full-grain', strapLining: 'leather', strapMake: 'workshop',
});
/** What 'auto' stands for, so a panel can show the real answer. */
export const METAL_BANDS = ['bracelet', 'milanese'];
export const LEATHERS = ['calf', 'alligator', 'cordovan', 'lizard', 'ostrich', 'suede'];
export const claspOf = (d) => (d.clasp !== 'auto' ? d.clasp : METAL_BANDS.includes(d.strap) ? 'folding' : 'pin');
export const markerMakeOf = (d) => (d.dialLayout === 'sandwich' ? 'cutout' : d.markerMake !== 'auto' ? d.markerMake : d.markers === 'arabic' ? 'printed' : 'applied');
/** The hour the date window sits at, or null when there is none; 4.5 is between 4 and 5. */
export const dateHour = (d) => (d.dateWindow && CALIBERS[d.caliber]?.datePos ? { 'at-3': 3, 'at-430': 4.5, 'at-6': 6 }[d.datePosition] ?? 3 : null);
/** A battery or light runs it: no gear train to see, wind or regulate. */
export const isElectric = (c) => c.type === 'quartz' || c.type === 'solar';
// ---------- everything buyers ask for (end) ----------

// ---------- knock-on effects (begin): the choices that settle where one part meets another (rules in consequences.js) ----------
// Every default below is what the watch was before the field existed.
// Any round calibre can be turned in its case when the dial is redrawn for it: what it drives moves with it, and the engine says where to.
for (const c of Object.values(CALIBERS)) c.rotatable = true;
Object.assign(OPTIONS.crownPosition, { 2: 'Crown at 2', 10: 'Crown at 10', 1.5: 'Crown at 1:30', 10.5: 'Crown at 10:30' });
Object.assign(OPTIONS, {
  /** How a crown at 12 lives with the strap. Read only when crownPosition is '12'; 'open' means nobody has decided yet, which cannot be built. */
  crownTop: { open: 'Not decided yet', bullhead: 'Bullhead: longer upper lugs, strap bar beyond the crown', pocket: 'Pocket-watch style: bow and long wire loop', hooded: 'Hooded lugs with a window for the crown', recessed: 'Recessed crown, strap end set back' },
  crownSize: { small: 'Small crown', regular: 'Regular crown', large: 'Large crown', oversize: 'Oversized crown' },
  /** 'sideways': the dial and movement are turned a quarter, so the crown at the side sits above the 12. */
  dialTurn: { upright: 'Upright dial', sideways: 'Sideways (driver’s) dial' },
});
Object.assign(DEFAULT_DESIGN, { crownTop: 'open', crownSize: 'regular', dialTurn: 'upright' });
// ---------- knock-on effects (end) ----------

// ---------- buckle and clasp (begin): the part that closes the strap, as a part of its own ----------
// Every default below is the buckle the watch was drawn with before the field existed.
Object.assign(OPTIONS, {
  buckleShape: { classic: 'Rounded', square: 'Square', tang: 'Tapered' },
  /** 'match' follows the case, coating included; a coated tone is always over steel. */
  buckleMetal: {
    match: 'Matched to the case', 'steel-316l': 'Steel', 'titanium-5': 'Titanium', 'gold-yellow': '18K yellow gold', 'gold-rose': '18K rose gold', 'gold-white': '18K white gold', platinum: 'Platinum', bronze: 'Bronze',
    'dlc-black': 'Black-coated steel', 'pvd-gold': 'Gold-tone steel', 'pvd-rose': 'Rose-gold-tone steel',
  },
  buckleFinish: { auto: 'Matched to the case', polished: 'Mirror polished', brushed: 'Brushed' },
  /** How much a strap narrows from the case to the buckle. A pull-through fabric strap never narrows. */
  strapTaper: { classic: 'Narrows by 2 mm', straight: 'Same width all along', strong: 'Narrows by 4 mm' },
  /** The loops that hold the loose end of a strap: one sewn in place by the buckle, one free to slide. */
  strapKeepers: { both: 'One fixed, one sliding', fixed: 'One fixed loop', sliding: 'One sliding loop', two: 'Two sliding loops' },
  /** The holes the buckle's pin goes through: how many, and how far apart. */
  strapHoles: { six: '6 holes, 6 mm apart', five: '5 holes, 7 mm apart', eight: '8 holes, 5 mm apart', ten: '10 holes, 4 mm apart' },
  /** How far the loose end runs past the buckle, and how the end is cut. */
  strapTail: { regular: 'Regular', short: 'Short', long: 'Long' },
  strapTip: { pointed: 'Pointed', round: 'Round', square: 'Square' },
});
Object.assign(DEFAULT_DESIGN, { buckleShape: 'classic', buckleMetal: 'match', buckleFinish: 'auto', strapTaper: 'classic', strapKeepers: 'both', strapHoles: 'six', strapTail: 'regular', strapTip: 'pointed' });
/** The pin holes of a strap: [count, millimetres apart]. */
export const strapHolesOf = (d) => ({ five: [5, 7], eight: [8, 5], ten: [10, 4] }[d.strapHoles] ?? [6, 6]);
/** How far the loose end runs past the buckle, in millimetres more or less than the usual cut. */
export const strapTailOf = (d) => ({ short: -8, long: 10 }[d.strapTail] ?? 0);
/** Buckle volume in cubic centimetres: a pin buckle is a small frame, a folding clasp carries two blades and a cover. */
const BUCKLE_CC = { pin: 0.4, folding: 1.1, butterfly: 1.2, micro: 1.4, dive: 1.6 };
/**
 * The buckle or clasp as it will be made: its type, the metal it is really in (a CASE_MATERIALS key), any coating over it,
 * its colour for a swatch, whether that metal was chosen apart from the case, and its weight in grams.
 */
export function buckleOf(d) {
  const type = claspOf(d), own = d.buckleMetal && d.buckleMetal !== 'match';
  const coating = own ? (Object.hasOwn(OPTIONS.coating, d.buckleMetal) ? d.buckleMetal : 'none') : d.coating;
  // a ceramic or carbon case cannot be bent into a buckle: its buckle is steel, coated black to match
  const caseMetal = CASE_MATERIALS[d.caseMaterial]?.metal ? d.caseMaterial : 'steel-316l';
  const metal = !own ? caseMetal : coating !== 'none' ? 'steel-316l' : d.buckleMetal;
  const material = CASE_MATERIALS[metal] ?? CASE_MATERIALS['steel-316l'];
  const tone = !own && !CASE_MATERIALS[d.caseMaterial]?.metal ? 'dlc-black' : coating;
  const tint = /^#[0-9a-f]{6}$/i.test(d.buckleTint ?? '') ? d.buckleTint : !own && /^#[0-9a-f]{6}$/i.test(d.caseTint ?? '') ? d.caseTint : ''; // free design: any colour, or the case's own
  const color = tint || ({ 'dlc-black': '#1b1c1f', 'pvd-gold': '#d9b45b', 'pvd-rose': '#d39c82' }[tone] ?? material.color);
  const name = tint ? `coloured coating over ${material.name}` : tone === 'none' ? material.name : `${OPTIONS.coating[tone].toLowerCase()} over ${material.name}`;
  const finish = d.buckleFinish && d.buckleFinish !== 'auto' ? d.buckleFinish : 'auto';
  return { type, metal, material, coating: tone, color, name, tint, own: Boolean(own), finish, grams: Math.max(1, Math.round((BUCKLE_CC[type] ?? 0.4) * material.density)) };
}
/** The strap's width where it meets the buckle, in millimetres: the buckle is made to this width. */
export function buckleWidthOf(d) {
  if (d.strap === 'nato') return d.lugWidth;
  if (d.strap === 'bracelet') return d.lugWidth - (d.braceletTaper === 'taper' ? 4 : 2);
  if (d.strap === 'milanese') return d.lugWidth - 2;
  return d.lugWidth - ({ straight: 0, strong: 4 }[d.strapTaper] ?? 2);
}
// ---------- buckle and clasp (end) ----------

// ---------- free design (begin): any colour on any part, placed details, editable standard texts (rules and drawing in details.js) ----------
// Every default below is the watch as it was before the field existed: '' follows the catalogue.
Object.assign(OPTIONS, {
  /** How a freely coloured case is coated. Read only when caseTint holds a colour. */
  caseTintKind: { cerakote: 'Ceramic coating (Cerakote)', pvd: 'Coloured PVD', lacquer: 'Lacquer', anodised: 'Anodised' },
});
/** Free colours, each an exact '#rrggbb' or '' (details.js TINTS says what each one colours). */
export const TINT_DEFAULTS = { handTint: '', handTipTint: '', handLumeTint: '', secondsTint: '', markerTint: '', lumeTint: '', bezelTint: '', chapterTint: '', caseTint: '', crownTint: '', pusherTint: '', bridgeTint: '', rotorTint: '', stitchTint: '', liningTint: '', buckleTint: '' };
// `details` is a list of placed decorative elements and `texts` a map of edited standard lines, both kept as JSON text.
Object.assign(DEFAULT_DESIGN, { ...TINT_DEFAULTS, caseTintKind: 'cerakote', details: '', texts: '' });
// ---------- free design (end) ----------

// ---------- small dials (begin): the dials inside the dial, each a part the client designs (rules in subdials.js) ----------
// What each movement's own small dial shows, by the hour it sits at (before the movement is turned for the crown).
// 'seconds' running seconds, 'minutes30' / 'minutes60' / 'hours12' the stopwatch counters, 'hours24' a 24-hour hand.
// `confirm` lists the figures taken from secondary listings that the supplier's drawing must confirm before production;
// `dateAt` is where the movement's own date window sits when it is not at 3.
const SWISS_CHRONO = `${SWISS} A chronograph has about twice the parts, so its service costs roughly double.`;
Object.assign(CALIBERS, {
  'eta-7750': cal({ name: 'ETA/Valjoux 7750', type: 'automatic', movementD: 30, casingD: 30, height: 7.9, jewels: 25, vph: 28800, reserve: 42, hands: 'per ETA drawing', handStack: 2.6, complications: ['date', 'chrono'], datePos: 3, subdials: [6, 9, 12], confirm: ['power reserve (42 or 48 hours by version)', 'supply: ETA delivers few movements to independent workshops'], note: 'The classic Swiss self-winding chronograph: counters at 12 and 6, running seconds at 9, date at 3' }),
  'eta-7753': cal({ name: 'ETA/Valjoux 7753', type: 'automatic', movementD: 30, casingD: 30, height: 7.9, jewels: 27, vph: 28800, reserve: 42, hands: 'per ETA drawing', handStack: 2.6, complications: ['date', 'chrono'], datePos: 3, dateAt: 4.5, subdials: [3, 6, 9], confirm: ['power reserve (42 or 48 hours by version)', 'date window position and its corrector button at 10', 'supply: ETA delivers few movements to independent workshops'], note: 'Swiss self-winding chronograph with three counters at 3, 6 and 9' }),
  'sellita-sw510': cal({ name: 'Sellita SW510', type: 'automatic', movementD: 30, casingD: 30, height: 7.9, jewels: 27, vph: 28800, reserve: 62, hands: 'per Sellita drawing', handStack: 2.6, complications: ['date', 'chrono'], datePos: 3, dateAt: 4.5, subdials: [3, 6, 9], confirm: ['power reserve (48 or 62 hours by version)', 'date window position (between 4 and 5, or at 6, by version)'], note: 'Swiss self-winding chronograph, three counters at 3, 6 and 9' }),
  'sellita-sw510-bh': cal({ name: 'Sellita SW510 BH', type: 'automatic', movementD: 30, casingD: 30, height: 7.9, jewels: 27, vph: 28800, reserve: 62, hands: 'per Sellita drawing', handStack: 2.6, complications: ['date', 'chrono'], datePos: 3, dateAt: 6, subdials: [3, 9], confirm: ['exact version name for two counters', 'power reserve (48 or 62 hours by version)', 'date window position'], note: 'Swiss self-winding chronograph, two counters at 3 and 9' }),
  'tmi-vk63': cal({ name: 'Seiko TMI VK63 (meca-quartz)', type: 'quartz', movementD: 30.8, casingD: 30.8, height: 5.1, jewels: 0, vph: null, reserve: null, hands: 'per TMI drawing', handStack: 2.3, complications: ['chrono'], subdials: [3, 6, 9], lowTorque: true, confirm: ['movement diameter and height', 'whether this version carries a date'], note: 'Battery timekeeping with a mechanical stopwatch feel: 60-minute counter at 9, 24-hour hand at 3, running seconds at 6' }),
  'tmi-vk64': cal({ name: 'Seiko TMI VK64 (meca-quartz)', type: 'quartz', movementD: 30.8, casingD: 30.8, height: 5.1, jewels: 0, vph: null, reserve: null, hands: 'per TMI drawing', handStack: 2.3, complications: ['chrono'], subdials: [3, 9], lowTorque: true, confirm: ['movement diameter and height', 'whether this version carries a date'], note: 'Battery timekeeping with a mechanical stopwatch feel: 60-minute counter at 9, 24-hour hand at 3' }),
  'eta-6498-1': cal({ skeletonisable: true, name: 'ETA/Unitas 6498-1', type: 'manual', movementD: 36.6, casingD: 36.6, height: 4.5, jewels: 17, vph: 18000, reserve: 46, hands: 'per ETA drawing', handStack: 2.0, complications: ['smallseconds'], subdials: [6], note: 'Large hand-wound calibre with its small seconds at 6' }),
  'sellita-sw260-1': cal({ skeletonisable: true, name: 'Sellita SW260-1', type: 'automatic', movementD: 25.6, casingD: 25.6, height: 5.6, jewels: 31, vph: 28800, reserve: 38, hands: 'per Sellita drawing', handStack: 1.9, complications: ['date', 'smallseconds'], datePos: 3, subdials: [6], note: 'Swiss automatic with its small seconds at 6' }),
  'sellita-sw290-1': cal({ skeletonisable: true, name: 'Sellita SW290-1', type: 'automatic', movementD: 25.6, casingD: 25.6, height: 5.6, jewels: 31, vph: 28800, reserve: 38, hands: 'per Sellita drawing', handStack: 1.9, complications: ['date', 'smallseconds'], datePos: 3, subdials: [9], confirm: ['height'], note: 'Swiss automatic with its small seconds at 9' }),
});
for (const [id, [origin, cost, upkeep]] of Object.entries({
  'eta-7750': ['Switzerland', [900, 2000], SWISS_CHRONO], 'eta-7753': ['Switzerland', [1000, 2200], SWISS_CHRONO], 'sellita-sw510': ['Switzerland', [950, 2000], SWISS_CHRONO], 'sellita-sw510-bh': ['Switzerland', [950, 2000], SWISS_CHRONO],
  'tmi-vk63': ['Japan', [40, 120], `${QUARTZ} The stopwatch part is mechanical, so its hand snaps back to zero; the whole movement is replaced rather than repaired.`],
  'tmi-vk64': ['Japan', [40, 120], `${QUARTZ} The stopwatch part is mechanical, so its hand snaps back to zero; the whole movement is replaced rather than repaired.`],
  'eta-6498-1': ['Switzerland', [250, 600], SWISS], 'sellita-sw260-1': ['Switzerland', [350, 750], SWISS], 'sellita-sw290-1': ['Switzerland', [350, 750], SWISS],
})) Object.assign(CALIBERS[id], { origin, cost, upkeep, rotatable: true, hack: !['eta-6498-1'].includes(id), handWind: CALIBERS[id].type === 'automatic' || CALIBERS[id].type === 'manual' });
/** What each stock movement's small dials show, by hour. */
const DIALS = {
  'eta-6497-1': { 9: 'seconds' }, 'seagull-st3600': { 9: 'seconds' }, 'peseux-7001': { 6: 'seconds' }, 'eta-6498-1': { 6: 'seconds' }, 'sellita-sw260-1': { 6: 'seconds' }, 'sellita-sw290-1': { 9: 'seconds' },
  'seagull-st1901': { 3: 'minutes30', 9: 'seconds' }, 'sellita-sw510-bh': { 3: 'minutes30', 9: 'seconds' },
  'sellita-sw500-1': { 12: 'minutes30', 6: 'hours12', 9: 'seconds' }, 'eta-7750': { 12: 'minutes30', 6: 'hours12', 9: 'seconds' },
  'eta-7753': { 3: 'minutes30', 6: 'hours12', 9: 'seconds' }, 'sellita-sw510': { 3: 'minutes30', 6: 'hours12', 9: 'seconds' },
  'tmi-vk63': { 3: 'hours24', 6: 'seconds', 9: 'minutes60' }, 'tmi-vk64': { 3: 'hours24', 9: 'minutes60' },
};
for (const c of Object.values(CALIBERS)) { c.dials = {}; c.confirm ??= []; }
for (const [id, map] of Object.entries(DIALS)) CALIBERS[id].dials = map;
// `subdials` is '' (the movement's own small dials, as the watch always was), 'none', or a list kept as JSON text.
Object.assign(DEFAULT_DESIGN, { subdials: '' });
// ---------- small dials (end) ----------
