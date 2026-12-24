// Parts catalog. All lengths are millimetres, densities g/cm3.
// Caliber dimensions come from manufacturer/secondary listings and MUST be confirmed
// against the current manufacturer drawing before production (see README).

const cal = (o) => ({ complications: [], datePos: null, subdials: [], lowTorque: false, ...o });

export const CALIBERS = {
  'miyota-2035': cal({ name: 'Miyota 2035', type: 'quartz', movementD: 18.5, casingD: 20, height: 3.15, jewels: 0, vph: null, reserve: null, hands: '1.20 / 0.70 / 0.17', handStack: 1.5, lowTorque: true, note: 'קוורץ בסיסי, זול ומדויק' }),
  'tmi-nh35a': cal({ name: 'Seiko TMI NH35A', type: 'automatic', movementD: 27.4, casingD: 29.36, height: 5.32, jewels: 24, vph: 21600, reserve: 41, hands: '1.50 / 0.90 / 0.20', handStack: 1.9, complications: ['date'], datePos: 3, note: 'סוס העבודה של מיקרו-מותגים' }),
  'tmi-nh38a': cal({ name: 'Seiko TMI NH38A', type: 'automatic', movementD: 27.4, casingD: 29.36, height: 5.32, jewels: 24, vph: 21600, reserve: 41, hands: '1.50 / 0.90 / 0.20', handStack: 1.9, complications: ['openheart'], note: 'לב פתוח ב-9, בלי תאריך' }),
  'tmi-nh34a': cal({ name: 'Seiko TMI NH34A (GMT)', type: 'automatic', movementD: 27.4, casingD: 29.36, height: 5.32, jewels: 24, vph: 21600, reserve: 41, hands: '1.50 / 0.90 / 0.20 + GMT', handStack: 2.2, complications: ['date', 'gmt'], datePos: 3, note: 'אזור זמן נוסף עם מחוג 24 שעות' }),
  'miyota-8215': cal({ name: 'Miyota 8215', type: 'automatic', movementD: 26, casingD: 26, height: 5.67, jewels: 21, vph: 21600, reserve: 42, hands: '1.50 / 1.00 / 0.17', handStack: 1.9, complications: ['date'], datePos: 3, note: 'אוטומטי חסכוני ואמין' }),
  'miyota-9015': cal({ name: 'Miyota 9015', type: 'automatic', movementD: 26, casingD: 26, height: 3.9, jewels: 24, vph: 28800, reserve: 42, hands: '1.50 / 1.00 / 0.17', handStack: 2.1, complications: ['date'], datePos: 3, note: 'דק ובתדר גבוה' }),
  'miyota-9039': cal({ name: 'Miyota 9039', type: 'automatic', movementD: 26, casingD: 26, height: 3.9, jewels: 24, vph: 28800, reserve: 42, hands: '1.50 / 1.00 / 0.17', handStack: 1.75, note: 'כמו 9015 בלי תאריך' }),
  'sellita-sw200-1': cal({ name: 'Sellita SW200-1', type: 'automatic', movementD: 25.6, casingD: 25.6, height: 4.6, jewels: 26, vph: 28800, reserve: 41, hands: '1.50 / 0.90 / 0.25', handStack: 1.9, complications: ['date'], datePos: 3, note: 'שוויצרי קלאסי' }),
  'sellita-sw300-1': cal({ name: 'Sellita SW300-1', type: 'automatic', movementD: 25.6, casingD: 25.6, height: 3.6, jewels: 25, vph: 28800, reserve: 42, hands: '1.50 / 0.90 / 0.25', handStack: 1.9, complications: ['date'], datePos: 3, note: 'שוויצרי דק' }),
  'ljp-g100': cal({ name: 'La Joux-Perret G100', type: 'automatic', movementD: 25.6, casingD: 25.6, height: 4.45, jewels: 24, vph: 28800, reserve: 68, hands: '1.50 / 0.90 / 0.25', handStack: 1.9, complications: ['date'], datePos: 3, note: 'שוויצרי, רזרבה ארוכה' }),
  'eta-6497-1': cal({ name: 'ETA/Unitas 6497-1', type: 'manual', movementD: 36.6, casingD: 36.6, height: 4.5, jewels: 17, vph: 18000, reserve: 46, hands: 'לפי שרטוט ETA', handStack: 2.0, complications: ['smallseconds'], subdials: [9], note: 'גדול, ידני, מקור בשעון כיס' }),
  'seagull-st1901': cal({ name: 'Seagull ST1901', type: 'manual', movementD: 31, casingD: 31, height: 7.0, jewels: 19, vph: 21600, reserve: 45, hands: 'לפי שרטוט Seagull', handStack: 2.4, complications: ['chrono'], subdials: [3, 9], note: 'כרונוגרף מכני עם גלגל עמודים' }),
};

export const CASE_MATERIALS = {
  'steel-316l': { name: 'פלדה 316L', density: 8.0, color: '#c9cbce', coatable: true, metal: true },
  'steel-904l': { name: 'פלדה 904L', density: 8.0, color: '#d4d6d9', coatable: true, metal: true },
  'titanium-2': { name: 'טיטניום Grade 2', density: 4.51, color: '#9b9a96', coatable: true, metal: true },
  'titanium-5': { name: 'טיטניום Grade 5', density: 4.43, color: '#a7a6a1', coatable: true, metal: true },
  bronze: { name: 'ברונזה CuSn8', density: 8.8, color: '#b07f4f', metal: true },
  'gold-yellow': { name: 'זהב צהוב 18K', density: 15.5, color: '#d9b45b', metal: true, precious: true },
  'gold-rose': { name: 'זהב ורוד 18K', density: 15.2, color: '#d49a7a', metal: true, precious: true },
  'gold-white': { name: 'זהב לבן 18K', density: 15.7, color: '#d8d6cf', metal: true, precious: true },
  platinum: { name: 'פלטינה 950', density: 20.1, color: '#dcdde0', metal: true, precious: true },
  ceramic: { name: 'קרמיקה ZrO2', density: 6.0, color: '#26272a', specialist: true },
  'forged-carbon': { name: 'קרבון מחושל', density: 1.55, color: '#33343a', specialist: true },
};

export const DIVE_WR = [100, 200, 300];
export const WR = {
  30: { wall: 1.8, sapphire: 1.2, label: '30 מ׳ (גשם והתזות)' },
  50: { wall: 2.0, sapphire: 1.5, label: '50 מ׳ (רחצה)' },
  100: { wall: 2.5, sapphire: 2.0, label: '100 מ׳ (שחייה)' },
  200: { wall: 3.0, sapphire: 3.0, label: '200 מ׳ (צלילה)' },
  300: { wall: 3.5, sapphire: 4.0, label: '300 מ׳ (צלילה מקצועית)' },
};

export const BEZELS = {
  smooth: { name: 'חלק', width: 2.0, height: 0.3 },
  dive: { name: 'צלילה חד-כיווני', width: 4.2, height: 0.8, rotating: true },
  gmt: { name: 'GMT ‏24 שעות', width: 4.2, height: 0.8, rotating: true },
  tachymeter: { name: 'טכימטר', width: 3.4, height: 0.5 },
  fluted: { name: 'מחורץ', width: 2.6, height: 0.6, needsMetal: true },
  gemset: { name: 'משובץ אבנים', width: null, height: 0.6, needsMetal: true },
};

export const GEMS = {
  none: { name: 'ללא' },
  diamond: { name: 'יהלום טבעי', color: '#f4fbff' },
  'lab-diamond': { name: 'יהלום מעבדה', color: '#eef8ff' },
  sapphire: { name: 'ספיר כחול', color: '#2f5fd0' },
  ruby: { name: 'אודם', color: '#c0243f' },
};

// label maps for simple choices
export const OPTIONS = {
  caseFinish: { brushed: 'מוברש', polished: 'מלוטש', mixed: 'מוברש + מלוטש', beadblast: 'מט (חול)' },
  coating: { none: 'ללא ציפוי', 'dlc-black': 'DLC שחור', 'pvd-gold': 'PVD זהוב' },
  lugLength: { short: 'קצרות', regular: 'רגילות', long: 'ארוכות' },
  crown: { 'push-pull': 'לחיצה', 'screw-down': 'מוברג' },
  crystal: { sapphire: 'ספיר', mineral: 'מינרלי', acrylic: 'אקריליק (וינטג׳)' },
  crystalShape: { flat: 'שטוחה', domed: 'קמורה' },
  arCoating: { none: 'ללא', inside: 'אנטי-רפלקטיבי פנימי', both: 'אנטי-רפלקטיבי דו-צדדי' },
  caseback: { solid: 'אטום', display: 'שקוף (ספיר)' },
  bezelColor: { black: 'שחור', blue: 'כחול', green: 'ירוק', metal: 'מתכת' },
  dialFinish: { matte: 'מט', sunburst: 'קרני שמש', guilloche: 'גיושה', enamel: 'אמייל גראן-פה', meteorite: 'מטאוריט', mop: 'אם הפנינה' },
  markers: { batons: 'קווים', arabic: 'ספרות ערביות', roman: 'ספרות רומיות', dots: 'נקודות צלילה' },
  lume: { none: 'ללא', c3: 'Super-LumiNova C3 (ירוק)', bgw9: 'Super-LumiNova BGW9 (כחול)' },
  handStyle: { baton: 'מקל', dauphine: 'דופין', sword: 'חרב', mercedes: 'מרצדס', leaf: 'עלה' },
  handColor: { silver: 'כסוף', gold: 'זהוב', black: 'שחור', blued: 'פלדה מוכחלת', white: 'לבן' },
  strap: { calf: 'עור עגל', alligator: 'עור תנין', cordovan: 'קורדובן', rubber: 'גומי FKM', nato: 'בד NATO', bracelet: 'צמיד מתכת', milanese: 'מילנזה' },
  quality: { standard: 'סטנדרט', fine: 'מעולה', haute: 'אוט' },
  purpose: { everyday: 'יומיומי', dive: 'צלילה', dress: 'אלגנטי', field: 'שדה', travel: 'טיולים', chrono: 'כרונוגרף' },
};

export const LUG_WIDTHS = [18, 19, 20, 21, 22, 24];
export const GEM_SIZES = [1.0, 1.3, 1.5, 2.0];
export const DIAL_COLORS = ['#101114', '#f3efe4', '#1c3a63', '#20452f', '#6e1f28', '#c98d6b', '#8a8d91', '#e9c46a', '#7fb7b2'];
export const STRAP_COLORS = ['#1b1b1d', '#5a3a26', '#9a6b43', '#1f3150', '#2f4a35', '#6b2430', '#b9b2a3', '#d35b2c'];

export const RANGES = { caseDiameter: [28, 46, 0.5], wrist: [13, 23, 0.5] };

export const DEFAULT_DESIGN = {
  purpose: 'everyday', wrist: 17, caliber: 'miyota-9015',
  caseMaterial: 'steel-316l', caseDiameter: 39, lugLength: 'regular', caseFinish: 'mixed', coating: 'none',
  waterResistance: 100, caseback: 'display', crown: 'screw-down',
  crystal: 'sapphire', crystalShape: 'flat', arCoating: 'inside',
  bezel: 'smooth', bezelColor: 'metal', gem: 'none', gemSize: 1.3,
  dialColor: '#1c3a63', dialFinish: 'sunburst', markers: 'batons', lume: 'c3', dateWindow: true,
  handStyle: 'dauphine', handColor: 'silver',
  strap: 'calf', strapColor: '#5a3a26', lugWidth: 20,
  quality: 'fine', engraving: '',
};

export const PRESETS = {
  dive: { label: 'צולל', patch: { purpose: 'dive', caliber: 'tmi-nh35a', caseDiameter: 41, waterResistance: 200, caseback: 'solid', crown: 'screw-down', crystal: 'sapphire', crystalShape: 'domed', bezel: 'dive', bezelColor: 'black', gem: 'none', dialColor: '#101114', dialFinish: 'matte', markers: 'dots', lume: 'bgw9', handStyle: 'mercedes', handColor: 'silver', strap: 'bracelet', lugWidth: 20, caseMaterial: 'steel-316l', coating: 'none' } },
  dress: { label: 'אלגנטי', patch: { purpose: 'dress', caliber: 'sellita-sw300-1', caseDiameter: 37, waterResistance: 30, caseback: 'display', crown: 'push-pull', crystal: 'sapphire', crystalShape: 'domed', bezel: 'smooth', bezelColor: 'metal', gem: 'none', dialColor: '#f3efe4', dialFinish: 'enamel', markers: 'roman', lume: 'none', dateWindow: false, handStyle: 'leaf', handColor: 'blued', strap: 'alligator', strapColor: '#1b1b1d', lugWidth: 19, caseMaterial: 'gold-rose', coating: 'none', caseFinish: 'polished' } },
  field: { label: 'שדה', patch: { purpose: 'field', caliber: 'miyota-9039', caseDiameter: 38, waterResistance: 100, caseback: 'solid', crown: 'screw-down', crystal: 'sapphire', crystalShape: 'flat', bezel: 'smooth', bezelColor: 'metal', gem: 'none', dialColor: '#20452f', dialFinish: 'matte', markers: 'arabic', lume: 'c3', dateWindow: false, handStyle: 'sword', handColor: 'white', strap: 'nato', strapColor: '#2f4a35', lugWidth: 20, caseMaterial: 'titanium-2', coating: 'none', caseFinish: 'beadblast' } },
  travel: { label: 'GMT', patch: { purpose: 'travel', caliber: 'tmi-nh34a', caseDiameter: 40, waterResistance: 100, caseback: 'solid', crown: 'screw-down', crystal: 'sapphire', crystalShape: 'flat', bezel: 'gmt', bezelColor: 'blue', gem: 'none', dialColor: '#101114', dialFinish: 'sunburst', markers: 'batons', lume: 'bgw9', dateWindow: true, handStyle: 'baton', handColor: 'silver', strap: 'bracelet', lugWidth: 20, caseMaterial: 'steel-316l', coating: 'none' } },
  chrono: { label: 'כרונוגרף', patch: { purpose: 'chrono', caliber: 'seagull-st1901', caseDiameter: 40, waterResistance: 50, caseback: 'display', crown: 'push-pull', crystal: 'sapphire', crystalShape: 'domed', bezel: 'tachymeter', bezelColor: 'black', gem: 'none', dialColor: '#f3efe4', dialFinish: 'matte', markers: 'batons', lume: 'c3', dateWindow: false, handStyle: 'baton', handColor: 'black', strap: 'calf', strapColor: '#1b1b1d', lugWidth: 20, caseMaterial: 'steel-316l', coating: 'none' } },
};
