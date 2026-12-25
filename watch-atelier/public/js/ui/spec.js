// The specification sheet, at-a-glance facts and buildability checks of one design.
import { inlineArtNow } from '../artinline.js';
import { CASE_MATERIALS, BEZELS, GEMS, OPTIONS, DEFAULT_DESIGN } from '../catalog.js';
import { derive, validate, autofix } from '../engine.js';
import { renderSide } from '../render.js';
import { techPack, technicalDrawings, choiceRows } from '../techpack.js';
import { movementWords, runOf, NOT_SHOWN, NOT_SHOWN_CLIENT, NEWER_FIELDS } from '../guide.js';
import { el, svg, date } from './dom.js';
import { personalRows } from '../personal.js';
import { renderBack, renderSides, inlineUserText } from '../personalart.js';
import { renderTop } from '../render.js';

// Colours are stored as screen values. People read names, so every value is shown with the nearest plain name.
const COLOURS = {
  '#101114': 'black', '#f3efe4': 'ivory', '#1c3a63': 'midnight blue', '#20452f': 'forest green', '#6e1f28': 'burgundy', '#c98d6b': 'salmon',
  '#8a8d91': 'slate grey', '#e9c46a': 'champagne', '#7fb7b2': 'turquoise', '#1b1b1d': 'black', '#5a3a26': 'dark brown', '#9a6b43': 'tan',
  '#1f3150': 'navy', '#2f4a35': 'olive green', '#6b2430': 'oxblood', '#b9b2a3': 'stone', '#d35b2c': 'orange', '#ffffff': 'white', '#c0c0c0': 'silver',
  '#b3202a': 'red', '#f2d16b': 'yellow', '#7a4fa3': 'purple', '#e8a0b4': 'pink', '#3b7dd8': 'blue', '#3d8b4f': 'green', '#4a2c17': 'chocolate brown',
};
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
export function colourName(hex) {
  const key = String(hex).toLowerCase();
  if (!/^#[0-9a-f]{6}$/.test(key)) return String(hex);
  if (COLOURS[key]) return COLOURS[key];
  const [r, g, b] = rgb(key);
  let best = '', far = Infinity;
  for (const [h, name] of Object.entries(COLOURS)) {
    const [x, y, z] = rgb(h), d = (r - x) ** 2 + (g - y) ** 2 + (b - z) ** 2;
    if (d < far) { far = d; best = name; }
  }
  return best;
}
/** In build text the screen value stays beside the name, as a reference for the maker. A value the sheet already names ("orange (#f07a1c)") is left as written: one name per colour. */
const namedColours = (text) => (typeof text === 'string' ? text.replace(/(?<!\w \()#[0-9a-fA-F]{6}\b/g, (hex) => `${colourName(hex)} (screen value ${hex.toLowerCase()})`) : text);

/** A metal band takes the case's metal, never a leather colour left over from an earlier strap. */
const METAL_BANDS = ['bracelet', 'milanese'];
/** The strap in plain words: "black alligator", "metal bracelet in 316L steel". */
export const strapWords = (d) => (METAL_BANDS.includes(d.strap) ? `${OPTIONS.strap[d.strap].toLowerCase()} in ${CASE_MATERIALS[d.caseMaterial].name}` : `${colourName(d.strapColor)} ${OPTIONS.strap[d.strap].toLowerCase()}`);
/** What tells two watches apart at a glance: the dial and the strap. */
export const lookLine = (d) => { const dial = d.dialFinish === 'skeleton' ? 'Openworked dial' : `${colourName(d.dialColor)} dial`; return `${dial.charAt(0).toUpperCase()}${dial.slice(1)} · ${strapWords(d)}`; };

export const specLine = (d) => `${CASE_MATERIALS[d.caseMaterial].name} · ${OPTIONS.caseShape[d.caseShape]} ${d.caseDiameter} mm · ${movementWords(d).plain}`;

export function facts(d) {
  const x = derive(d);
  const list = el('dl', { class: 'facts' }, [['Width', `${d.caseDiameter} mm`], ['Thickness', `${x.thickness} mm`], ['Lug to lug', `${x.lugToLug} mm`], ['Weight, est.', `${x.weight} g`], ['Movement', `${runOf(x.caliber.type).name}, ${x.caliber.origin}`], ['Water', `${d.waterResistance} m`]]
    .map(([k, v]) => el('div', {}, el('dt', {}, k), el('dd', {}, String(v)))));
  // a wish kept only as a note is listed with the facts, and marked: nothing is implied to be on the drawing
  if (d.customWork) {
    // one calm line that opens into a short list; colour codes are for the watchmaker's sheet, not for reading here
    const notes = String(d.customWork).split(/;\s*/).map((t) => t.replace(/\s*\(#[0-9a-f]{3,8}\)/gi, '').trim()).filter(Boolean);
    list.append(el('details', { class: 'facts-note' },
      el('summary', {}, `${notes.length} ${notes.length === 1 ? 'note' : 'notes'} for the watchmaker`, el('span', { class: 'not-drawn' }, 'Not shown in the drawing')),
      el('ul', {}, notes.map((t) => el('li', {}, t)))));
  }
  return list;
}

/** The newer choices as spec rows. One the drawing cannot show yet carries the tag, so nothing is implied to be visible. */
function everyChoice(d) {
  const tagged = ` (${NOT_SHOWN.toLowerCase()})`;
  // only what the client chose away from the usual, plus what every buyer asks: the watchmaker's sheet below states every row
  const usual = new Map(choiceRows({ ...d, ...Object.fromEntries(NEWER_FIELDS.map((f) => [f, DEFAULT_DESIGN[f]])) }).map((r) => [r.label, String(r.value)]));
  const always = /^(Accuracy|Where it is made|Origin label|For the client: )/;
  return choiceRows(d).filter((r) => r.label !== 'Movement in plain words' && (always.test(r.label) || usual.get(r.label) !== String(r.value))).map((r) => [r.label.replace(/^For the client: /, 'Good to know: '),
    String(r.value).includes(tagged) ? el('span', {}, String(r.value).replace(tagged, ''), el('span', { class: 'not-drawn' }, NOT_SHOWN_CLIENT)) : r.value]);
}

/** The main rows of a specification, as [label, value]. */
export function specRows(d) {
  const x = derive(d);
  return [
    ['Movement', `${movementWords(d).plain} · ${x.caliber.name}, ${x.caliber.jewels} jewels${x.caliber.reserve ? `, ${x.caliber.reserve} h reserve` : ''}`],
    ['Case', `${OPTIONS.caseShape[d.caseShape]}, ${CASE_MATERIALS[d.caseMaterial].name}, ${d.caseDiameter} × ${x.caseLength} × ${x.thickness} mm`],
    ['Finish', `${OPTIONS.caseFinish[d.caseFinish]}, ${OPTIONS.coating[d.coating]}`],
    ['Sealing', `${d.waterResistance} m, ${OPTIONS.crown[d.crown]}, ${OPTIONS.caseback[d.caseback]}`],
    ['Crystal', `${OPTIONS.crystalShape[d.crystalShape]} ${OPTIONS.crystal[d.crystal].toLowerCase()}, ${x.crystalT} mm, ${OPTIONS.arCoating[d.arCoating]}`],
    ['Bezel', `${BEZELS[d.bezel].name}, ${OPTIONS.bezelColor[d.bezelColor]}${x.gemCount ? `, about ${x.gemCount} × ${d.gemSize} mm ${GEMS[d.gem].name.toLowerCase()}` : ''}`],
    ['Dial', `${OPTIONS.dialFinish[d.dialFinish]}, ${colourName(d.dialColor)}, ${OPTIONS.markers[d.markers]}, ${d.dateWindow ? 'date window' : 'no date window'}`],
    ['Hands', `${OPTIONS.handStyle[d.handStyle]}, ${OPTIONS.handColor[d.handColor]}, pinions ${x.caliber.hands}; ${OPTIONS.lume[d.lume]}`],
    ['Strap', `${OPTIONS.strap[d.strap]}, ${d.lugWidth} mm, ${METAL_BANDS.includes(d.strap) ? CASE_MATERIALS[d.caseMaterial].name : colourName(d.strapColor)}, for a ${d.wrist} cm wrist`],
    ['Grade', OPTIONS.quality[d.quality]],
    ...personalRows(d, x), // the client's own words and marks
  ];
}
/** What differs between two designs, row by row: [label, in a, in b]. */
export function specDiff(a, b) {
  const rowsB = new Map(specRows(b).filter(([, v]) => typeof v === 'string'));
  const out = specRows(a).filter(([k, v]) => typeof v === 'string' && rowsB.has(k) && rowsB.get(k) !== v).map(([k, v]) => [k, v, rowsB.get(k)]);
  const namesA = new Set(specRows(a).map(([k]) => k));
  for (const [k, v] of specRows(a)) if (typeof v === 'string' && !rowsB.has(k)) out.push([k, v, 'None']);
  for (const [k, v] of rowsB) if (!namesA.has(k)) out.push([k, 'None', v]);
  return out;
}

export function specList(d) {
  const rows = specRows(d);
  // every newer choice stated, and whether the drawing shows it; the plain-word explanations wait folded, so the specification stays short
  const more = everyChoice(d), GOOD = /^Good to know: /;
  const know = more.filter(([k]) => GOOD.test(k)).map(([k, v]) => [k.replace(GOOD, ''), v]);
  const list = (items) => el('dl', { class: 'spec' }, items.flatMap(([k, v]) => [el('dt', {}, k), el('dd', {}, v)]));
  return el('div', { class: 'spec-block' }, customWorkNote(d),
    list([...rows, ...more.filter(([k]) => !GOOD.test(k))]),
    know.length > 0 && el('details', { class: 'fold spec-know' }, el('summary', {}, `Good to know (${know.length})`), el('div', { class: 'fold-body' }, list(know))));
}

/** What the client asked for beyond the catalogue, in their own words. Shown first, never buried in a table. */
export const customWorkNote = (d) => d.customWork && el('aside', { class: 'custom-work', role: 'note' },
  el('p', { class: 'eyebrow' }, 'Bespoke work, in the client’s own words', el('span', { class: 'not-drawn' }, 'Not shown in the drawing')),
  el('p', { class: 'custom-work-text' }, d.customWork),
  el('p', { class: 'meta' }, 'The watchmaker confirms the method and the price for this in writing before any metal is cut.'));

/** What the checks look at, in plain words (engine.js validate). */
const CHECKED = [
  'The movement fits inside the case, with room for the dial, the hands and the crystal.',
  'The case, crown, crystal and back suit the water resistance.',
  'The date, the hands and an openworked dial work with this movement.',
  'The bezel and the stones suit the shape of the case.',
  'There is room and a suitable surface for the engraving.',
];
export function checks(d, onFix) {
  const issues = validate(d).filter((i) => i.level !== 'info');
  return el('ul', { class: 'issues' },
    !issues.some((i) => i.level === 'error') && el('li', { class: 'ok issues-ok' },
      el('span', {}, el('b', {}, '✓ Buildable. '), 'No physical contradictions. Your watchmaker confirms the final drawing.'),
      el('details', { class: 'issues-what' }, el('summary', {}, 'What was checked'),
        el('ul', {}, CHECKED.map((t) => el('li', {}, t))))),
    issues.map((i) => el('li', { class: i.level }, el('span', {}, i.message), onFix && i.fix && el('button', { type: 'button', class: 'chip', onclick: () => onFix(autofix({ ...d, ...i.fix }).design) }, i.fixLabel),
      // knock-on effects: an interaction with several ways out offers each of them
      ...(onFix && !i.fix && i.ways ? i.ways.slice(0, 4).map((w) => el('button', { type: 'button', class: 'chip', title: w.why, onclick: () => onFix(autofix({ ...d, ...w.patch }).design) }, w.name)) : []))));
}

/** The case cross-section on its own band, wide enough to read; it scrolls sideways on small screens. */
/** The cross-section is drawn with pale labels for a dark ground; on Trait's paper they take the page's own ink, line colour and typeface. */
function onPaper(markup) {
  const css = getComputedStyle(document.documentElement), v = (name, fallback) => css.getPropertyValue(name).trim() || fallback;
  return markup.replaceAll('#c8a96a', v('--main', '#0F4C3A')).replaceAll('#d9d2c2', v('--ink', '#12251E')).replace(/font-family="[^"]*"/g, 'font-family="Hanken Grotesk, Helvetica Neue, Arial, sans-serif"');
}
export const sectionView = (d) => el('figure', { class: 'section-band' }, el('figcaption', { class: 'eyebrow' }, 'Cross-section, to scale'),
  el('div', { class: 'section-scroll', tabindex: 0, role: 'group', 'aria-label': 'Cross-section drawing' }, svg(onPaper(renderSide(d)), 'section-view')));

export const referenceFigure = (url, caption = 'Reference photo (inspiration only)') => url && el('figure', { class: 'reference' },
  el('img', { class: 'reference-image', src: url, alt: 'Reference photo', width: 233, loading: 'lazy' }), el('figcaption', {}, caption));

// ---------- the watchmaker's sheet ----------
const SOURCE_NAME = { catalogue: 'Catalogue', engine: 'Calculated', proposed: 'Proposed', drawing: 'Calibre drawing', client: 'Client' };
const DRAWINGS = [
  ['front', 'Front view', 'Case outline, lugs, crown and bezel, with the main dimensions.'],
  ['side', 'Side view and height stack', 'Every layer from crystal to caseback, in order.'],
  ['caseback', 'Caseback', 'The back, its fixing and the engraving zone.'],
  ['dial', 'Dial layout', 'Marker, window and subdial positions, as angles clockwise from 12.'],
];
const RISK_NAME = { blocker: 'Must be solved', warning: 'Take care', note: 'Note' };

const sourceTag = (source) => el('span', { class: `source source--${source}` }, SOURCE_NAME[source] ?? source);
/** A real table on wide screens and paper; on a phone each row becomes a labelled card (see pages.css). */
function sheetTable(heads, rows, cls = '') {
  return el('table', { class: `sheet-table ${cls}` },
    el('thead', {}, el('tr', {}, heads.map((h) => el('th', { scope: 'col' }, h)))),
    el('tbody', {}, rows.map((cells) => el('tr', {}, cells.map((c, i) => el('td', { 'data-label': heads[i] }, namedColours(c) ?? ''))))));
}
const groupsOf = (items) => [...new Set(items.map((i) => i.group))].map((g) => [g, items.filter((i) => i.group === g)]);
/** A drawing is our own SVG text. It is shown as an image, so nothing in it can run or reach the page. */
/** The client's own words and marks as the client approved them on screen: front, back and sides, for the watchmaker to match. */
function personalFigures(d, title) {
  const P = derive(d).personal, marks = P.marks.filter((p) => p.ok);
  if (!marks.length && !P.back.on) return null;
  const sized = (markup, w, h) => inlineUserText(markup).replace('<svg ', `<svg width="${w}" height="${h}" `);
  const views = [marks.some((p) => p.view === 'front') && ['Front', sized(renderTop(d), 620, 960)], (P.back.on || marks.some((p) => p.view === 'back')) && ['Back', sized(renderBack(d), 620, 960)], marks.some((p) => p.view === 'side') && ['Sides', sized(renderSides(d), 620, 960)]].filter(Boolean);
  return el('figure', { class: 'sheet-figure sheet-figure--own' },
    el('div', { class: 'sheet-figure-scroll own-views', tabindex: 0, role: 'group', 'aria-label': 'The client’s words and marks' }, views.map(([name, markup]) => drawingImage(markup, `${name}: the client’s words and marks on ${title}`))),
    el('figcaption', {}, el('strong', {}, 'Drawing 5. The client’s words and marks.'), ' Exactly as the client approved them on screen. Sizes and positions in millimetres are in the summary above; the uploaded logo, if any, is supplied as a separate picture.'));
}
const svgSrc = (markup) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`;
const drawingImage = (markup, alt) => { const img = el('img', { class: 'sheet-drawing', alt }); img.src = svgSrc(inlineArtNow(markup, (full) => { img.src = svgSrc(full); })); return img; }; // a picture fetches nothing: the dial artwork is written in

export function printSheet(sheet) {
  for (const part of sheet.querySelectorAll('details')) part.open = true;
  window.print();
}
/** Where the page runs inside a preview frame, printing and plain downloads are blocked: files are saved through the preview itself. */
export const inPreview = () => typeof window !== 'undefined' && typeof window.claude?.use === 'function';
/**
 * The sheet as one file that opens anywhere: the page's own styles inside it, every section open, drawings as they are on screen.
 * @param {Element} sheet the `.techsheet` on the page
 * @returns {Promise<Blob>}
 */
export async function sheetHtmlBlob(sheet, title = 'Watch') {
  const paper = sheet.querySelector('.sheet-paper').cloneNode(true);
  for (const part of paper.querySelectorAll('details')) part.setAttribute('open', '');
  for (const node of paper.querySelectorAll('script, [hidden]')) node.remove();
  const css = (await Promise.all(['styles.css', 'pages.css'].map((file) => fetch(file).then((r) => (r.ok ? r.text() : '')).catch(() => '')))).join('\n')
    .replace(/@font-face\s*{[^}]*}/g, '').replace(/<\/style/gi, '');
  const safe = (text) => String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const html = `<!DOCTYPE html>
<html lang="en" data-theme="light">
<head>
<meta charset="utf-8">
<title>${safe(title)}: watchmaker’s sheet · Trait</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>${css}
html, body { height: auto !important; display: block !important; background: #fff; }
body { margin: 0; padding: 24px 16px 48px; }
.techsheet { max-width: 1040px; margin: 0 auto; }
.sheet-saved-note { max-width: 1040px; margin: 0 auto 16px; font: 400 13.5px/1.5 var(--sans); color: var(--soft); }
@media print { .sheet-saved-note { display: none; } body { padding: 0; } }
</style>
</head>
<body>
<p class="sheet-saved-note">Saved from Trait on ${safe(date(new Date().toISOString()))}. To make a PDF, print this page and choose “Save as PDF”.</p>
<div class="techsheet">${paper.outerHTML}</div>
</body>
</html>`;
  return new Blob([html], { type: 'text/html;charset=utf-8' });
}
/** Save the sheet as a file; says so in `status` only once it is really saved, and says why when it is not. */
export async function saveSheet(sheet, title, status, button) {
  if (button) button.disabled = true;
  status.classList.remove('form-status--error');
  status.textContent = 'Preparing the file…';
  try {
    const { saveBlob, fileName } = await import('../photokit.js');
    await saveBlob(await sheetHtmlBlob(sheet, title), fileName(title, 'sheet', 'html'));
    status.textContent = 'Saved. Open the file in any browser; print it from there to make a PDF.';
  } catch (e) {
    status.textContent = e?.message || 'The file could not be saved. Please try again.';
    status.classList.add('form-status--error');
  }
  if (button) button.disabled = false;
}
// Printing from the browser's own menu opens every part of the sheet too.
if (typeof window !== 'undefined' && window.addEventListener) {
  let closed = [];
  window.addEventListener('beforeprint', () => {
    closed = [...document.querySelectorAll('.techsheet details:not([open])')];
    for (const part of closed) part.open = true;
  });
  window.addEventListener('afterprint', () => { for (const part of closed) part.open = false; closed = []; });
}

/**
 * The build document: summary, parts, dimensions, finishing, assembly, tests, risks, open points and four drawings.
 * It must be a direct child of the page so that it prints alone.
 * @param {object} design
 * @param {{title?:string, notes?:string, issued?:string, expanded?:boolean, intro?:string}} options
 */
export function techSheet(design, { title, notes, issued, expanded = false, intro } = {}) {
  const pack = techPack(design, { title, notes });
  const drawings = technicalDrawings(design);
  const d = pack.design;
  let n = 0;
  const part = (heading, count, open, ...body) => {
    n += 1;
    return el('details', { class: 'sheet-part', open: open || expanded },
      el('summary', {}, el('span', { class: 'sheet-part-no' }, String(n).padStart(2, '0')), el('span', { class: 'sheet-part-title' }, heading), count && el('span', { class: 'sheet-part-count' }, count)),
      el('div', { class: 'sheet-part-body' }, body.flat(2)));
  };
  const blockers = pack.risks.filter((r) => r.level === 'blocker').length;
  const toFill = pack.dimensions.filter((x) => x.source === 'drawing').length;

  const paper = el('article', { class: 'sheet-paper' },
    el('header', { class: 'sheet-head' },
      el('p', { class: 'sheet-kicker' }, 'Trait · Watchmaker’s sheet'),
      el('h3', { class: 'sheet-title' }, pack.title),
      el('p', { class: 'sheet-lead' }, namedColours(pack.summary.description)),
      el('dl', { class: 'sheet-meta' }, [
        ['Issued', issued ? date(issued) : date(new Date().toISOString())],
        ['Status', blockers ? `${blockers} point${blockers === 1 ? '' : 's'} to solve before it can be built` : 'No physical contradictions found'],
        ['Still to confirm', `${pack.openPoints.length} open point${pack.openPoints.length === 1 ? '' : 's'}, ${toFill} value${toFill === 1 ? '' : 's'} from the calibre drawing`],
      ].map(([k, v]) => el('div', {}, el('dt', {}, k), el('dd', {}, v))))),
    d.customWork && el('aside', { class: 'sheet-custom', role: 'note' },
      el('p', { class: 'sheet-kicker' }, 'Bespoke work, in the client’s own words', el('span', { class: 'not-drawn' }, 'Not shown in the drawing')),
      el('p', { class: 'sheet-custom-text' }, d.customWork),
      el('p', {}, 'Outside the catalogue. Confirm the method, materials and price in writing before any metal is cut.')),
    pack.summary.notes && el('aside', { class: 'sheet-note' }, el('p', { class: 'sheet-kicker' }, 'Client’s note'), el('p', {}, pack.summary.notes)),

    part('Summary', null, true,
      sheetTable(['Item', 'Specification', 'Source'], pack.summary.rows.map((r) => [r.label, r.value, sourceTag(r.source)]), 'sheet-table--summary')),
    part('Technical drawings', 'four views, in millimetres', true,
      el('div', { class: 'sheet-drawings' }, DRAWINGS.map(([key, name, about], i) => el('figure', { class: 'sheet-figure' },
        el('div', { class: 'sheet-figure-scroll', tabindex: 0, role: 'group', 'aria-label': `${name} drawing` }, drawingImage(drawings[key], `${name}: technical drawing of ${pack.title}`)),
        el('figcaption', {}, el('strong', {}, `Drawing ${i + 1}. ${name}`), ` ${about}`)))),
      personalFigures(d, pack.title),
      el('p', { class: 'sheet-small' }, '(P) marks a proposed value and (D) one to take from the calibre’s own drawing. Do not scale from the page: use the written dimensions.')),
    part('Bill of materials', `${pack.billOfMaterials.length} parts`, false,
      sheetTable(['No.', 'Part', 'Qty', 'Material', 'Specification', 'Source'],
        [...pack.billOfMaterials].sort((x, y) => x.no - y.no).map((b) => [String(b.no), el('span', {}, el('span', { class: 'sheet-group' }, b.group), b.part), String(b.qty), b.material, b.spec, sourceTag(b.source)]), 'sheet-table--bom')),
    part('Dimensions and tolerances', `${pack.dimensions.length} values`, false,
      groupsOf(pack.dimensions).map(([group, items]) => el('section', { class: 'sheet-block' }, el('h4', {}, group),
        sheetTable(['Dimension', 'Value', 'Tolerance', 'Source'], items.map((x) => [x.label, `${x.value}${x.unit ? ` ${x.unit}` : ''}`, x.tolerance ?? 'Not toleranced', sourceTag(x.source)]), 'sheet-table--dims')))),
    part('Finishing', `${pack.finishing.length} surfaces`, false,
      sheetTable(['Part', 'Material', 'Process'], pack.finishing.map((f) => [f.part, f.material, f.process]), 'sheet-table--finish')),
    part('Assembly, step by step', `${pack.assembly.length} steps`, false,
      el('ol', { class: 'sheet-steps' }, pack.assembly.map((a) => el('li', {}, el('strong', {}, a.title), el('p', {}, namedColours(a.detail)))))),
    part('Quality tests', `${pack.qualityTests.length} tests`, false,
      sheetTable(['Test', 'Method', 'Pass when', 'Basis'], pack.qualityTests.map((q) => [q.test, q.method, q.pass, q.basis]), 'sheet-table--tests')),
    part('Risks', `${pack.risks.length}`, false,
      el('ul', { class: 'sheet-risks' }, pack.risks.map((r) => el('li', { class: `sheet-risk sheet-risk--${r.level}` }, el('span', { class: 'sheet-risk-level' }, RISK_NAME[r.level] ?? r.level), el('span', {}, namedColours(r.message)))))),
    part('Open points to settle before cutting', `${pack.openPoints.length}`, false,
      el('ul', { class: 'sheet-open' }, pack.openPoints.map((o) => el('li', {}, namedColours(o))))),
    part('Where each value comes from', null, false,
      el('dl', { class: 'sheet-legend' }, Object.entries(pack.sourceLegend).flatMap(([key, text]) => [el('dt', {}, sourceTag(key)), el('dd', {}, text)]))),
    el('footer', { class: 'sheet-foot' },
      el('p', {}, 'Dimensions are compiled from catalogue and secondary sources. The watchmaker checks every value against current manufacturer drawings, and the client approves the final drawing, before production.'),
      el('p', { class: 'sheet-sign' }, el('span', {}, 'Checked by'), el('span', {}, 'Date'), el('span', {}, 'Client approval'))));

  const sheet = el('section', { class: 'techsheet', 'aria-label': 'Watchmaker’s sheet' });
  const openAll = el('button', { type: 'button', class: 'btn small', onclick: () => {
    const parts = [...paper.querySelectorAll('details')], open = parts.some((p) => !p.open);
    for (const p of parts) p.open = open;
    sync();
  } });
  const sync = () => { openAll.textContent = [...paper.querySelectorAll('details')].some((p) => !p.open) ? 'Open every section' : 'Close the sections'; };
  paper.addEventListener('toggle', sync, true);
  sync();
  const saved = el('p', { class: 'form-status techsheet-status', role: 'status' });
  sheet.append(
    el('div', { class: 'techsheet-bar' },
      el('div', { class: 'techsheet-intro' }, el('p', { class: 'eyebrow' }, 'The build document'), el('h3', {}, 'Watchmaker’s sheet'),
        el('p', { class: 'sub' }, intro ?? 'Everything a watchmaker needs to build this watch: parts, dimensions with tolerances, finishing, assembly steps, tests and four drawings.')),
      el('div', { class: 'techsheet-actions' }, openAll,
        // inside a preview frame the browser's print is blocked, so only the file is offered there; the live site offers both
        !inPreview() && el('button', { type: 'button', class: 'btn primary small techsheet-print', onclick: () => printSheet(sheet) }, 'Print or save as PDF'),
        el('button', { type: 'button', class: `btn small techsheet-save${inPreview() ? ' primary' : ''}`, title: 'One file with the whole sheet and its drawings. It opens in any browser.', onclick: (e) => saveSheet(sheet, pack.title ?? title ?? 'Watch', saved, e.currentTarget) }, 'Download the sheet')),
      saved),
    paper);
  return sheet;
}
