// Deterministic manufacturability engine. Shared by browser and server.
// Geometry limits are hard errors; engineering rules of thumb are warnings.
import {
  CALIBERS, CASE_MATERIALS, WR, BEZELS, GEMS, OPTIONS, LUG_WIDTHS, GEM_SIZES,
  RANGES, DEFAULT_DESIGN,
} from './catalog.js';

const round1 = (n) => Math.round(n * 10) / 10;
const oneOf = (value, map, fallback) => (Object.hasOwn(map, value) ? value : fallback);
const inList = (value, list, fallback) => (list.includes(value) ? value : fallback);
const clampStep = (value, [min, max, step], fallback) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n / step) * step));
};

/** Coerce untrusted input into a complete design that only references catalog values. */
export function normalize(input = {}) {
  const d = { ...DEFAULT_DESIGN, ...(input && typeof input === 'object' ? input : {}) };
  const def = DEFAULT_DESIGN;
  const out = {};
  for (const key of Object.keys(def)) out[key] = d[key];
  for (const [key, map] of Object.entries(OPTIONS)) out[key] = oneOf(out[key], map, def[key]);
  out.caliber = oneOf(out.caliber, CALIBERS, def.caliber);
  out.caseMaterial = oneOf(out.caseMaterial, CASE_MATERIALS, def.caseMaterial);
  out.bezel = oneOf(out.bezel, BEZELS, def.bezel);
  out.gem = oneOf(out.gem, GEMS, def.gem);
  out.waterResistance = Number(inList(String(out.waterResistance), Object.keys(WR), String(def.waterResistance)));
  out.lugWidth = inList(Number(out.lugWidth), LUG_WIDTHS, def.lugWidth);
  out.gemSize = inList(Number(out.gemSize), GEM_SIZES, def.gemSize);
  out.caseDiameter = clampStep(out.caseDiameter, RANGES.caseDiameter, def.caseDiameter);
  out.wrist = clampStep(out.wrist, RANGES.wrist, def.wrist);
  for (const key of ['dialColor', 'strapColor']) {
    if (!/^#[0-9a-f]{6}$/i.test(out[key])) out[key] = def[key];
  }
  out.dateWindow = Boolean(out.dateWindow);
  out.engraving = String(out.engraving ?? '').slice(0, 40);
  return out;
}

const bezelWidth = (d) => (d.bezel === 'gemset' ? round1(Math.max(2.2, d.gemSize + 1.0)) : BEZELS[d.bezel].width);

const crystalThickness = (d) => {
  const base = WR[d.waterResistance].sapphire;
  if (d.crystal === 'mineral') return base + 0.5;
  if (d.crystal === 'acrylic') return Math.max(2.0, base + 1.0);
  return base;
};

/** Everything that follows from the choices: thickness, dial size, weight... */
export function derive(design) {
  const d = normalize(design);
  const c = CALIBERS[d.caliber];
  const mat = CASE_MATERIALS[d.caseMaterial];
  const wall = WR[d.waterResistance].wall;
  const bw = bezelWidth(d);
  const dialD = round1(d.caseDiameter - 2 * Math.max(bw, wall));
  // The case must hold the movement inside its wall AND leave a dial opening that covers it.
  const minCaseD = Math.ceil(Math.max(c.casingD + 2 * wall, c.movementD + 0.5 + 2 * Math.max(bw, wall)) * 2) / 2;

  const dialT = d.dialFinish === 'enamel' ? 0.8 : d.dialFinish === 'meteorite' ? 0.6 : 0.4;
  const crystalT = crystalThickness(d);
  const stack = [
    { key: 'back', label: 'גב', mm: (d.caseback === 'display' ? 1.8 : 1.2) + (d.waterResistance >= 200 ? 0.4 : 0) },
    { key: 'movement', label: 'מנגנון', mm: c.height },
    { key: 'dial', label: 'לוח', mm: dialT },
    { key: 'hands', label: 'מחוגים ומרווח', mm: round1(c.handStack + 0.2) },
    { key: 'bezel', label: 'תושבת בזל', mm: BEZELS[d.bezel].height },
    { key: 'crystal', label: 'זכוכית', mm: crystalT + (d.crystalShape === 'domed' ? 0.6 : 0) },
  ].map((s) => ({ ...s, mm: round1(s.mm) }));
  const thickness = round1(stack.reduce((sum, s) => sum + s.mm, 0));

  const lugExtra = { short: 6, regular: 8, long: 10 }[d.lugLength];
  const lugToLug = round1(d.caseDiameter + lugExtra);
  // Wrist top is flatter than a circle; ~0.31 of circumference is a sizing rule of thumb.
  const wristWidth = round1(d.wrist * 10 * 0.31);

  // Weight estimate: case ring + back + lugs, plus movement, crystal and strap.
  const ro = d.caseDiameter / 2;
  const ri = Math.max(ro - wall - 0.5, 1);
  const caseVol = (Math.PI * (ro ** 2 - ri ** 2) * thickness * 0.7 + Math.PI * ro ** 2 * 1.0) * 1.15 / 1000;
  const movementG = c.type === 'quartz' ? 3 : (Math.PI * (c.movementD / 2) ** 2 * c.height / 1000) * 7;
  const crystalG = Math.PI * (dialD / 2) ** 2 * crystalT * 3.98 / 1000;
  const strapG = d.strap === 'bracelet' || d.strap === 'milanese' ? 9.5 * mat.density : d.strap === 'rubber' ? 25 : 14;
  const weight = Math.round(caseVol * mat.density + movementG + crystalG + strapG);

  const gemCount = d.bezel === 'gemset' && d.gem !== 'none'
    ? Math.floor((Math.PI * (d.caseDiameter - bw)) / (d.gemSize + 0.1))
    : 0;

  return { caliber: c, material: mat, wall, bezelWidth: bw, dialD, minCaseD, crystalT, stack, thickness, lugToLug, wristWidth, weight, gemCount };
}

/** @returns {{level:'error'|'warn'|'info', id:string, message:string, fix?:object, fixLabel?:string}[]} */
export function validate(design) {
  const d = normalize(design);
  const x = derive(d);
  const c = x.caliber;
  const issues = [];
  const add = (level, id, message, fix, fixLabel) => issues.push({ level, id, message, fix, fixLabel });
  const error = (...a) => add('error', ...a);
  const warn = (...a) => add('warn', ...a);
  const info = (...a) => add('info', ...a);
  const has = (k) => c.complications.includes(k);

  // --- geometry ---
  if (d.caseDiameter < x.minCaseD) {
    if (x.minCaseD <= RANGES.caseDiameter[1]) {
      error('movement-fit', `${c.name} (${c.casingD} מ״מ), עם דופן ל-${d.waterResistance} מ׳ ובזל ברוחב ${x.bezelWidth} מ״מ, צריך קייס של ${x.minCaseD} מ״מ לפחות.`, { caseDiameter: x.minCaseD }, `הגדלה ל-${x.minCaseD} מ״מ`);
    } else {
      error('movement-fit', `${c.name} גדול מדי לשילוב הזה בטווח הקטרים של הקטלוג.`, { caliber: 'miyota-9015' }, 'החלפה ל-Miyota 9015');
    }
  }
  if (c.datePos && d.dateWindow && x.dialD / c.movementD > 1.35) {
    warn('date-position', 'המנגנון קטן ביחס ללוח, אז חלון התאריך ייראה קרוב למרכז.', { dateWindow: false }, 'להסיר חלון תאריך');
  }

  // --- complications exist only if the caliber has them ---
  if (d.dateWindow && !c.datePos) {
    error('no-date', `ל-${c.name} אין תאריך, אז אי אפשר לפתוח חלון תאריך.`, { dateWindow: false }, 'להסיר את החלון');
  }
  if (!d.dateWindow && c.datePos) {
    info('ghost-date', 'למנגנון יש תאריך מוסתר, אז בכתר תישאר מדרגה ריקה.');
  }
  if (d.bezel === 'gmt' && !has('gmt')) {
    warn('gmt-bezel', 'בזל 24 שעות בלי מחוג GMT לא יציג אזור זמן נוסף.', { caliber: 'tmi-nh34a' }, 'מנגנון GMT');
  }
  if (d.bezel === 'tachymeter' && !has('chrono')) {
    warn('tachy', 'טכימטר מודד מהירות רק עם כרונוגרף. כאן הוא קישוט.', { caliber: 'seagull-st1901' }, 'מנגנון כרונוגרף');
  }
  if (c.type === 'quartz' && d.caseback === 'display') {
    warn('quartz-back', 'גב שקוף על קוורץ מראה מודול קטן מפלסטיק וסוללה.', { caseback: 'solid' }, 'גב אטום');
  }

  // --- water resistance ---
  if (d.waterResistance >= 200 && d.crown !== 'screw-down') {
    error('crown-200', `ל-${d.waterResistance} מ׳ נדרש כתר מוברג.`, { crown: 'screw-down' }, 'כתר מוברג');
  } else if (d.waterResistance === 100 && d.crown !== 'screw-down') {
    warn('crown-100', 'ב-100 מ׳ כתר מוברג מגן הרבה יותר מטעות.', { crown: 'screw-down' }, 'כתר מוברג');
  }
  if (d.crystal === 'acrylic' && d.waterResistance > 100) {
    error('acrylic-depth', 'אקריליק מתעוות בלחץ; מעל 100 מ׳ צריך ספיר.', { crystal: 'sapphire' }, 'ספיר');
  }
  if (d.caseback === 'display' && d.waterResistance >= 300) {
    error('display-300', 'גב שקוף ל-300 מ׳ דורש תכנון מיוחד שלא נתמך כאן.', { caseback: 'solid' }, 'גב אטום');
  }
  if (c.complications.includes('chrono') && d.waterResistance > 100) {
    error('chrono-depth', 'כרונוגרף עם לחצנים בקטלוג הזה מוגבל ל-100 מ׳.', { waterResistance: 100 }, '100 מ׳');
  }
  if (d.gem !== 'none' && d.bezel === 'gemset' && d.waterResistance > 100) {
    warn('gem-depth', 'שיבוץ אבנים בשעון צלילה: אבנים עלולות להשתחרר ממכות.');
  }
  info('wr-test', 'עמידות מים מוכחת רק בבדיקת לחץ של השעון המוגמר (ISO 22810).');

  // --- diver claim (in the spirit of ISO 6425) ---
  if (d.purpose === 'dive') {
    if (d.waterResistance < 100) error('dive-wr', 'שעון צלילה צריך לפחות 100 מ׳.', { waterResistance: 200 }, '200 מ׳');
    if (d.lume === 'none') error('dive-lume', 'שעון צלילה חייב להיות קריא בחושך.', { lume: 'bgw9' }, 'להוסיף לום');
    if (d.bezel !== 'dive') warn('dive-bezel', 'לתזמון צלילה צריך בזל חד-כיווני.', { bezel: 'dive', bezelColor: 'black' }, 'בזל צלילה');
  }

  // --- materials ---
  if (d.coating !== 'none' && !x.material.coatable) {
    error('coating', `ציפוי לא מתאים ל${x.material.name}.`, { coating: 'none' }, 'להסיר ציפוי');
  }
  if (d.caseMaterial === 'bronze' && d.caseback === 'solid') {
    info('bronze-back', 'הגב האטום ייוצר מפלדה או טיטניום, כדי שהברונזה לא תצבע את העור.');
  }
  if (d.caseMaterial === 'bronze') info('patina', 'ברונזה מפתחת פטינה ומשנה צבע עם הזמן.');
  if (x.material.specialist) {
    warn('specialist', `${x.material.name} דורש יצרן מתמחה; פחות הצעות ומחיר גבוה ליחידה אחת.`);
    if (d.caseFinish === 'brushed' || d.caseFinish === 'mixed') error('finish-material', `אין הברשה כמו במתכת על ${x.material.name}.`, { caseFinish: 'beadblast' }, 'גימור מט');
    if (d.bezel === 'fluted') error('fluted-material', 'חריצים מלוטשים מיוצרים במתכת בלבד.', { bezel: 'smooth' }, 'בזל חלק');
  }
  if (x.material.precious) info('hallmark', 'מתכת יקרה: נדרשת החתמה לפי החוק, והמחיר תלוי בשער המתכת.');

  // --- bezel, gems ---
  if (BEZELS[d.bezel].needsMetal && !x.material.metal && d.bezel === 'gemset') {
    error('gem-metal', 'שיבוץ דורש מושבים במתכת.', { bezel: 'smooth', gem: 'none' }, 'בזל חלק');
  }
  if (d.bezel === 'gemset' && d.gem === 'none') warn('gem-missing', 'נבחר בזל משובץ בלי אבנים.', { gem: 'lab-diamond' }, 'יהלומי מעבדה');
  if (d.gem !== 'none' && d.bezel !== 'gemset') error('gem-bezel', 'אבנים דורשות בזל משובץ.', { bezel: 'gemset' }, 'בזל משובץ');
  if (BEZELS[d.bezel].rotating && d.bezelColor === 'metal') info('insert', 'בזל מסתובב בגוון מתכת: הסימון ייחרט במקום תוסף קרמי.');

  // --- dial, hands ---
  if (d.dialFinish === 'enamel' && d.dateWindow) warn('enamel-date', 'חיתוך חלון באמייל מסכן את הלוח בסדקים.', { dateWindow: false }, 'בלי תאריך');
  if (d.dialFinish === 'enamel') info('enamel', 'אמייל גראן-פה נשרף בתנור; יש פסילות, וזה משפיע על מחיר וזמן.');
  if (c.lowTorque && d.caseDiameter > 40 && ['sword', 'mercedes'].includes(d.handStyle)) {
    error('torque', 'למנגנון הקוורץ הזה אין מומנט להזיז מחוגים רחבים באורך כזה.', { handStyle: 'baton' }, 'מחוגי מקל');
  }
  if (d.lume !== 'none' && ['leaf', 'dauphine'].includes(d.handStyle)) {
    warn('lume-hands', 'מחוגי עלה ודופין צרים מדי לכמות לום משמעותית.', { handStyle: 'sword' }, 'מחוגי חרב');
  }

  // --- wear and strap ---
  if (x.lugToLug > x.wristWidth) {
    warn('wrist', `האורך מאוזן לאוזן (${x.lugToLug} מ״מ) גדול מרוחב פרק היד המשוער (${x.wristWidth} מ״מ).`, d.lugLength !== 'short' ? { lugLength: 'short' } : undefined, 'אוזניים קצרות');
  }
  const ratio = d.lugWidth / d.caseDiameter;
  if (ratio > 0.62 || ratio < 0.43) {
    const best = LUG_WIDTHS.reduce((a, b) => (Math.abs(b - d.caseDiameter / 2) < Math.abs(a - d.caseDiameter / 2) ? b : a));
    warn('lug-width', `רצועה ברוחב ${d.lugWidth} מ״מ לא פרופורציונלית לקייס ${d.caseDiameter} מ״מ.`, { lugWidth: best }, `${best} מ״מ`);
  }
  if (['calf', 'alligator', 'cordovan'].includes(d.strap) && d.waterResistance >= 100) {
    warn('leather-water', 'עור לא אוהב שחייה. לשימוש במים עדיף גומי או מתכת.', { strap: 'rubber' }, 'גומי FKM');
  }
  if ((d.strap === 'bracelet' || d.strap === 'milanese') && !x.material.metal) {
    error('bracelet-material', `צמיד מתכת לא תואם קייס מ${x.material.name}.`, { strap: 'rubber' }, 'גומי FKM');
  }
  if (d.strap === 'alligator') info('cites', 'עור תנין כפוף לתקנות CITES ביבוא ויצוא.');
  if (x.thickness > 15) warn('thick', `עובי ${x.thickness} מ״מ: שעון גבוה מאוד על היד.`);

  return issues;
}

/** Apply error fixes until the design is buildable (or no progress is made). */
export function autofix(design) {
  let d = normalize(design);
  const applied = [];
  for (let i = 0; i < 12; i++) {
    const issue = validate(d).find((e) => e.level === 'error' && e.fix);
    if (!issue) break;
    d = normalize({ ...d, ...issue.fix });
    applied.push(issue);
  }
  return { design: d, applied };
}

export const isBuildable = (design) => !validate(design).some((i) => i.level === 'error');
