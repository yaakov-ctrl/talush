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

export const LUG_WIDTHS = [18, 19, 20, 21, 22, 24];
export const GEM_SIZES = [1.0, 1.3, 1.5, 2.0];
export const DIAL_COLORS = ['#101114', '#f3efe4', '#1c3a63', '#20452f', '#6e1f28', '#c98d6b', '#8a8d91', '#e9c46a', '#7fb7b2'];
export const STRAP_COLORS = ['#1b1b1d', '#5a3a26', '#9a6b43', '#1f3150', '#2f4a35', '#6b2430', '#b9b2a3', '#d35b2c'];

export const RANGES = { caseDiameter: [28, 46, 0.5], wrist: [13, 23, 0.5] };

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
