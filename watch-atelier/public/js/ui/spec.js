// The specification sheet, at-a-glance facts and buildability checks of one design.
import { CASE_MATERIALS, BEZELS, GEMS, OPTIONS } from '../catalog.js';
import { derive, validate, autofix } from '../engine.js';
import { renderSide } from '../render.js';
import { el, svg } from './dom.js';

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
    ['Dial', `${OPTIONS.dialFinish[d.dialFinish]} ${d.dialColor}, ${OPTIONS.markers[d.markers]}, ${d.dateWindow ? 'date window' : 'no date window'}`],
    ['Hands', `${OPTIONS.handStyle[d.handStyle]}, ${OPTIONS.handColor[d.handColor]}, pinions ${x.caliber.hands}; ${OPTIONS.lume[d.lume]}`],
    ['Strap', `${OPTIONS.strap[d.strap]}, ${d.lugWidth} mm, ${d.strapColor}, for a ${d.wrist} cm wrist`],
    ['Grade', OPTIONS.quality[d.quality]],
    ...(d.engraving ? [['Engraving', d.engraving]] : []),
    ...(d.customWork ? [['Custom work, for your watchmaker to confirm', d.customWork]] : []),
  ];
  return el('dl', { class: 'spec' }, rows.flatMap(([k, v]) => [el('dt', {}, k), el('dd', {}, v)]));
}

export function checks(d, onFix) {
  const issues = validate(d).filter((i) => i.level !== 'info');
  return el('ul', { class: 'issues' },
    !issues.some((i) => i.level === 'error') && el('li', { class: 'ok' }, '✓ No physical contradictions. Your maker confirms the final drawing.'),
    issues.map((i) => el('li', { class: i.level }, el('span', {}, i.message), onFix && i.fix && el('button', { type: 'button', class: 'chip', onclick: () => onFix(autofix({ ...d, ...i.fix }).design) }, i.fixLabel))));
}

/** The case cross-section on its own band, wide enough to read; it scrolls sideways on small screens. */
export const sectionView = (d) => el('figure', { class: 'section-band' }, el('figcaption', { class: 'eyebrow' }, 'Cross-section, to scale'),
  el('div', { class: 'section-scroll', tabindex: 0, role: 'group', 'aria-label': 'Cross-section drawing' }, svg(renderSide(d), 'section-view')));

export const referenceFigure = (url, caption = 'Reference photo (inspiration only)') => url && el('figure', { class: 'reference' },
  el('img', { class: 'reference-image', src: url, alt: 'Reference photo', width: 233, loading: 'lazy' }), el('figcaption', {}, caption));
