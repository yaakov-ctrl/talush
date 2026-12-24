// The specification sheet, at-a-glance facts and buildability checks of one design.
import { CASE_MATERIALS, BEZELS, GEMS, OPTIONS } from '../catalog.js';
import { derive, validate, autofix } from '../engine.js';
import { renderSide } from '../render.js';
import { techPack, technicalDrawings } from '../techpack.js';
import { el, svg, date } from './dom.js';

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
/** In build text the screen value stays beside the name, as a reference for the maker. */
const namedColours = (text) => (typeof text === 'string' ? text.replace(/#[0-9a-fA-F]{6}\b/g, (hex) => `${colourName(hex)} (screen value ${hex.toLowerCase()})`) : text);

export const specLine = (d) => `${CASE_MATERIALS[d.caseMaterial].name} · ${OPTIONS.caseShape[d.caseShape]} ${d.caseDiameter} mm · ${derive(d).caliber.name}`;

export function facts(d) {
  const x = derive(d);
  return el('dl', { class: 'facts' }, [['Width', `${d.caseDiameter} mm`], ['Thickness', `${x.thickness} mm`], ['Lug to lug', `${x.lugToLug} mm`], ['Weight, est.', `${x.weight} g`], ['Jewels', x.caliber.jewels], ['Water', `${d.waterResistance} m`]]
    .map(([k, v]) => el('div', {}, el('dt', {}, k), el('dd', {}, String(v)))));
}

export function specList(d) {
  const x = derive(d);
  const rows = [
    ['Movement', `${x.caliber.name}, ${x.caliber.type}, ${x.caliber.jewels} jewels${x.caliber.reserve ? `, ${x.caliber.reserve} h reserve` : ''}`],
    ['Case', `${OPTIONS.caseShape[d.caseShape]}, ${CASE_MATERIALS[d.caseMaterial].name}, ${d.caseDiameter} × ${x.caseLength} × ${x.thickness} mm`],
    ['Finish', `${OPTIONS.caseFinish[d.caseFinish]}, ${OPTIONS.coating[d.coating]}`],
    ['Sealing', `${d.waterResistance} m, ${OPTIONS.crown[d.crown]}, ${OPTIONS.caseback[d.caseback]}`],
    ['Crystal', `${OPTIONS.crystalShape[d.crystalShape]} ${OPTIONS.crystal[d.crystal].toLowerCase()}, ${x.crystalT} mm, ${OPTIONS.arCoating[d.arCoating]}`],
    ['Bezel', `${BEZELS[d.bezel].name}, ${OPTIONS.bezelColor[d.bezelColor]}${x.gemCount ? `, about ${x.gemCount} × ${d.gemSize} mm ${GEMS[d.gem].name.toLowerCase()}` : ''}`],
    ['Dial', `${OPTIONS.dialFinish[d.dialFinish]}, ${colourName(d.dialColor)}, ${OPTIONS.markers[d.markers]}, ${d.dateWindow ? 'date window' : 'no date window'}`],
    ['Hands', `${OPTIONS.handStyle[d.handStyle]}, ${OPTIONS.handColor[d.handColor]}, pinions ${x.caliber.hands}; ${OPTIONS.lume[d.lume]}`],
    ['Strap', `${OPTIONS.strap[d.strap]}, ${d.lugWidth} mm, ${colourName(d.strapColor)}, for a ${d.wrist} cm wrist`],
    ['Grade', OPTIONS.quality[d.quality]],
    ...(d.engraving ? [['Engraving', d.engraving]] : []),
  ];
  return el('div', { class: 'spec-block' }, customWorkNote(d),
    el('dl', { class: 'spec' }, rows.flatMap(([k, v]) => [el('dt', {}, k), el('dd', {}, v)])));
}

/** What the client asked for beyond the catalogue, in their own words. Shown first, never buried in a table. */
export const customWorkNote = (d) => d.customWork && el('aside', { class: 'custom-work', role: 'note' },
  el('p', { class: 'eyebrow' }, 'Bespoke work, in the client’s own words'),
  el('p', { class: 'custom-work-text' }, d.customWork),
  el('p', { class: 'meta' }, 'The watchmaker confirms the method and the price for this in writing before any metal is cut.'));

export function checks(d, onFix) {
  const issues = validate(d).filter((i) => i.level !== 'info');
  return el('ul', { class: 'issues' },
    !issues.some((i) => i.level === 'error') && el('li', { class: 'ok' }, '✓ No physical contradictions. Your maker confirms the final drawing.'),
    issues.map((i) => el('li', { class: i.level }, el('span', {}, i.message), onFix && i.fix && el('button', { type: 'button', class: 'chip', onclick: () => onFix(autofix({ ...d, ...i.fix }).design) }, i.fixLabel))));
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
const drawingImage = (markup, alt) => el('img', { class: 'sheet-drawing', alt, src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}` });

export function printSheet(sheet) {
  for (const part of sheet.querySelectorAll('details')) part.open = true;
  window.print();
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
      el('p', { class: 'sheet-kicker' }, 'Bespoke work, in the client’s own words'),
      el('p', { class: 'sheet-custom-text' }, d.customWork),
      el('p', {}, 'Outside the catalogue. Confirm the method, materials and price in writing before any metal is cut.')),
    pack.summary.notes && el('aside', { class: 'sheet-note' }, el('p', { class: 'sheet-kicker' }, 'Client’s note'), el('p', {}, pack.summary.notes)),

    part('Summary', null, true,
      sheetTable(['Item', 'Specification', 'Source'], pack.summary.rows.map((r) => [r.label, r.value, sourceTag(r.source)]), 'sheet-table--summary')),
    part('Technical drawings', 'four views, in millimetres', true,
      el('div', { class: 'sheet-drawings' }, DRAWINGS.map(([key, name, about], i) => el('figure', { class: 'sheet-figure' },
        el('div', { class: 'sheet-figure-scroll', tabindex: 0, role: 'group', 'aria-label': `${name} drawing` }, drawingImage(drawings[key], `${name}: technical drawing of ${pack.title}`)),
        el('figcaption', {}, el('strong', {}, `Drawing ${i + 1}. ${name}`), ` ${about}`)))),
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
  sheet.append(
    el('div', { class: 'techsheet-bar' },
      el('div', { class: 'techsheet-intro' }, el('p', { class: 'eyebrow' }, 'The build document'), el('h3', {}, 'Watchmaker’s sheet'),
        el('p', { class: 'sub' }, intro ?? 'Everything a watchmaker needs to build this watch: parts, dimensions with tolerances, finishing, assembly steps, tests and four drawings.')),
      el('div', { class: 'techsheet-actions' }, openAll,
        el('button', { type: 'button', class: 'btn primary small techsheet-print', onclick: () => printSheet(sheet) }, 'Print or save as PDF'))),
    paper);
  return sheet;
}
