// Free design in the part panels: any colour on every coloured part of this part of the watch (a few suggestions and
// always an open input), the printed lines that can be removed or reworded, and the details placed on it.
// parts.js calls freeEntries(key, design, ctx) once; everything goes through ctx.onApply and ctx.onTell, as its own rows do.
import { el } from './dom.js';
import { partFields } from '../render.js';
import { derive } from '../engine.js';
import { TINTS, TINT_FIELDS, CASE_TINT_KINDS, textsOf, writeTexts, readTexts, TEXT_LABEL, TEXT_MAX, describeDetail, removeDetail } from '../details.js';
import { suggestionsFor, colourOf, nameOf, isHex } from '../colours.js';

const cap = (t) => `${String(t).charAt(0).toUpperCase()}${String(t).slice(1)}`;
const HOST_PART = { flank: 'case', lugs: 'case', back: 'case', bezel: 'bezel', dial: 'dial', markers: 'markers', crown: 'crown', strap: 'strap', buckle: 'buckle', rotor: 'movement', movement: 'movement' };
const TEXT_PART = { dialMovement: 'dial', dialWater: 'dial', backMetal: 'case', backWater: 'case', backCalibre: 'case' };
// what a tint starts its suggestions from when the part has no colour of its own yet
const seedFor = (d, field) => d[field] || (field === 'stitchTint' || field === 'liningTint' ? d.strapColor : d.dialColor) || '#2456c8';

function tintRow(field, d, ctx) {
  const now = d[field], part = TINTS[field].part;
  const dot = (hex, label, pressed) => {
    const face = el('span', { class: 'opt-dot', 'aria-hidden': 'true' });
    face.style.setProperty('--c', hex);
    return el('button', { type: 'button', class: 'free-dot', title: label, 'aria-label': `${cap(part)}: ${label}`, 'aria-pressed': String(Boolean(pressed)), 'data-tint': hex, onclick: () => ctx.onApply({ [field]: hex, ...(field === 'stitchTint' && { stitching: 'contrast' }) }, `${cap(part)}: ${label}`, []) }, face);
  };
  const input = el('input', { type: 'text', maxlength: 40, 'aria-label': `Any colour for the ${part}: a name or a hex code`, placeholder: 'Any colour: a name or #hex', autocomplete: 'off', 'data-focus': `tint:${field}` });
  const send = () => {
    const text = input.value.trim();
    if (!text) return input.focus();
    const hex = /^#?[0-9a-f]{6}$/i.test(text) ? `#${text.replace('#', '').toLowerCase()}` : colourOf(text);
    if (hex && isHex(hex)) ctx.onApply({ [field]: hex, ...(field === 'stitchTint' && { stitching: 'contrast' }) }, `${cap(part)}: ${nameOf(hex)}`, []);
    else ctx.onTell(`make the ${part} ${text}`);
  };
  return el('div', { class: 'free-row', 'data-field': field },
    el('p', { class: 'pick-sub' }, cap(part), now ? el('b', { class: 'free-now' }, ` ${nameOf(now)} (${now})`) : el('span', { class: 'free-now' }, ' catalogue colour')),
    el('div', { class: 'free-dots' },
      now && dot(now, nameOf(now), true),
      suggestionsFor(seedFor(d, field)).filter((s) => s.hex !== now).slice(0, 5).map((s) => dot(s.hex, s.name, false)),
      now && el('button', { type: 'button', class: 'pill free-clear', 'data-focus': `untint:${field}`, onclick: () => ctx.onApply({ [field]: '' }, `${cap(part)}: back to the catalogue colour`, []) }, 'Catalogue colour')),
    el('form', { class: 'any-colour', onsubmit: (e) => { e.preventDefault(); send(); } }, input, el('button', { class: 'btn small' }, 'Use')));
}

function textRow(t, d, ctx) {
  const set = (value, what) => { const map = readTexts(d.texts); if (value === null) delete map[t.id]; else map[t.id] = value; ctx.onApply({ texts: writeTexts(map) }, what, []); };
  const input = el('input', { type: 'text', maxlength: TEXT_MAX, 'aria-label': `New wording for ${TEXT_LABEL[t.id]}`, placeholder: t.standard, autocomplete: 'off', 'data-focus': `text:${t.id}` });
  input.value = t.removed ? '' : t.text;
  return el('div', { class: 'free-row', 'data-text': t.id },
    el('p', { class: 'pick-sub' }, cap(TEXT_LABEL[t.id]), el('b', { class: 'free-now' }, t.removed ? ' removed' : ` ${t.text}`)),
    el('form', { class: 'any-colour', onsubmit: (e) => { e.preventDefault(); const v = input.value.trim(); if (!v) set('', `Removed: ${TEXT_LABEL[t.id]}`); else if (v === t.standard) set(null, `${cap(TEXT_LABEL[t.id])}: as standard`); else set(v, `${cap(TEXT_LABEL[t.id])}: ${v}`); } }, input, el('button', { class: 'btn small' }, 'Use'),
      t.removed || t.edited ? el('button', { type: 'button', class: 'btn small', 'data-focus': `text-back:${t.id}`, onclick: () => set(null, `${cap(TEXT_LABEL[t.id])}: put back`) }, 'Put back')
        : el('button', { type: 'button', class: 'btn small', 'data-focus': `text-off:${t.id}`, onclick: () => set('', `Removed: ${TEXT_LABEL[t.id]}`) }, 'Remove')));
}

/** The free-design block of one part's panel, or null when the part has nothing of the kind. */
export function freeEntries(key, d, ctx) {
  if (!ctx.onApply || ctx.walk) return null;
  const fields = TINT_FIELDS.filter((f) => partFields(key).includes(f) && !(f === 'pusherTint' && !derive(d).caliber.complications?.includes('chrono')) && !(['bridgeTint', 'chapterTint'].includes(f) && d.dialFinish !== 'skeleton') && !(f === 'rotorTint' && (d.caseback !== 'display' || derive(d).caliber.type !== 'automatic')));
  const texts = textsOf(d).filter((t) => TEXT_PART[t.id] === key);
  const placed = (derive(d).details?.list ?? derive(d).details ?? []).map((p, i) => [p, i]).filter(([p]) => HOST_PART[p.host] === key);
  if (!fields.length && !texts.length && !placed.length) return null;
  const openKey = `free:${key}`, open = ctx.open?.has(openKey) || fields.some((f) => d[f]) || placed.length > 0;
  return el('details', { class: 'pick free', 'data-field': 'free', open, ontoggle: (e) => { if (ctx.onOpen && e.target.open !== open) ctx.onOpen(openKey, e.target.open); } },
    el('summary', { 'data-focus': openKey }, el('b', {}, 'Any colour, any detail')),
    fields.map((f) => tintRow(f, d, ctx)),
    key === 'case' && d.caseTint && el('div', { class: 'free-row' }, el('p', { class: 'pick-sub' }, 'How the case colour is made'),
      el('div', { class: 'pick-options' }, Object.entries(CASE_TINT_KINDS).map(([k, label]) => el('button', { type: 'button', class: 'pill', 'aria-pressed': String(d.caseTintKind === k), onclick: () => ctx.onApply({ caseTintKind: k }, `Case colour: ${label}`, []) }, label)))),
    texts.length > 0 && el('p', { class: 'pick-head' }, el('b', {}, 'Printed lines')),
    texts.map((t) => textRow(t, d, ctx)),
    placed.length > 0 && el('p', { class: 'pick-head' }, el('b', {}, 'Added details')),
    placed.map(([p, i]) => el('div', { class: 'free-row free-detail', 'data-detail': String(i) }, el('span', {}, cap(describeDetail(p))),
      el('button', { type: 'button', class: 'btn small', 'data-focus': `detail-off:${i}`, onclick: () => ctx.onApply({ details: removeDetail(d, p.index ?? i).details }, 'Detail removed', []) }, 'Remove'))),
    el('p', { class: 'free-hint' }, 'Anything else (teeth, stones, a figure, stripes): tell me in words below and it is drawn.'));
}
