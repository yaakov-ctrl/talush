// The "Personalise" panel: the client's own words on the back, and their own marks (letters, a symbol, their logo)
// anywhere the watch can physically carry them. Everything typed here is drawn at once, exactly, in the Front, Back,
// Side and 3D views. The client's text only ever reaches the page as text nodes and input values.
import { MARK_OPTIONS, MARKS_MAX, MARK_IMAGE_MAX, SYMBOLS, TEXT_LIMITS, OPTIONS } from '../catalog.js';
import { normalize, derive, validate } from '../engine.js';
import { readMarks, writeMarks, choices, placeProblem, markName, cleanText, MIN_LETTER, isMarkImage } from '../personal.js';
import { el } from './dom.js';

const NS = 'http://www.w3.org/2000/svg';
const count = (t) => [...String(t ?? '')].length;
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const BLANK = { kind: 'text', text: '', symbol: 'star', place: 'auto', font: 'serif', technique: 'engraved', size: 'small', color: 'auto' };

// what the panel has open; kept between redraws
const ui = { open: null, draft: null, caret: null, logoOk: false, timer: 0 };
/** Open the panel on one job: 'back' (words on the back), 'side' (a line on the side of the case), 'dial' (a mark on the dial), or nothing. */
export function personaliseStart(job = null, design = null) {
  const marks = design ? readMarks(normalize(design).marks) : [];
  ui.focus = job === 'back' ? 'engraving' : null;
  if (job === 'side' || job === 'dial') {
    const place = job === 'side' ? 'flank' : 'auto', at = marks.findIndex((m) => (job === 'side' ? m.place === 'flank' : m.place.startsWith('dial') || m.place === 'plaque'));
    if (at >= 0) { ui.open = at; ui.draft = null; } else { ui.open = 'new'; ui.draft = { ...BLANK, place, technique: job === 'side' || normalize(design ?? {}).dialFinish === 'skeleton' ? 'engraved' : 'printed' }; }
    ui.focus = 'mark-text';
  } else if (!job) { ui.open = marks.length ? ui.open : null; ui.draft = null; }
}

function symbolIcon(name, size = 26) {
  const sym = SYMBOLS[name], svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '-1.2 -1.2 2.4 2.4'); svg.setAttribute('width', size); svg.setAttribute('height', size); svg.setAttribute('aria-hidden', 'true');
  if (sym.d) { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', sym.d); p.setAttribute('fill', 'currentColor'); p.setAttribute('fill-rule', 'evenodd'); svg.append(p); }
  if (sym.s) { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', sym.s); p.setAttribute('fill', 'none'); p.setAttribute('stroke', 'currentColor'); p.setAttribute('stroke-width', sym.w); p.setAttribute('stroke-linecap', 'round'); p.setAttribute('stroke-linejoin', 'round'); svg.append(p); }
  return svg;
}

// ---------- the client's logo: decoded here, made one colour, and kept small ----------
const LOGO_TYPES = /^image\/(png|jpeg|webp|svg\+xml)$/, LOGO_NAMES = /\.(png|jpe?g|webp|svg)$/i, LOGO_BYTES = 25 * 1024 * 1024;
async function decodeLogo(file) {
  const url = URL.createObjectURL(file);
  try { const image = new Image(); image.src = url; await image.decode(); return image; } finally { URL.revokeObjectURL(url); }
}
/**
 * A picture file to a single-colour PNG data URL: white where the logo is, clear elsewhere, at most 256 px and MARK_IMAGE_MAX characters.
 * A picture with a clear background keeps its shape; one on a plain background has that background removed.
 */
export async function logoFromFile(file) {
  if (!file || !(LOGO_TYPES.test(file.type) || (!file.type && LOGO_NAMES.test(file.name ?? '')))) throw new Error('Please choose a PNG, JPEG or SVG picture.');
  if (file.size > LOGO_BYTES) throw new Error('That file is larger than 25 MB. Please choose a smaller one.');
  let image;
  try { image = await decodeLogo(file); } catch { throw new Error('That picture could not be read. Please try a PNG, JPEG or SVG.'); }
  const w0 = image.naturalWidth || 256, h0 = image.naturalHeight || 256;
  for (const max of [256, 200, 160, 128, 96, 64, 48]) {
    const k = file.type === 'image/svg+xml' ? max / Math.max(w0, h0) : Math.min(1, max / Math.max(w0, h0)); // a vector logo is drawn at full size
    const w = Math.max(1, Math.round(w0 * k)), h = Math.max(1, Math.round(h0 * k));
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(image, 0, 0, w, h);
    const px = g.getImageData(0, 0, w, h), a = px.data;
    let clear = 0;
    for (let i = 3; i < a.length; i += 4) if (a[i] < 128) clear++;
    const cutout = clear > (w * h) / 50; // it already has a clear background: its own shape is the mark
    const lum = (i) => (0.299 * a[i] + 0.587 * a[i + 1] + 0.114 * a[i + 2]) / 255;
    const corners = [0, (w - 1) * 4, (h - 1) * w * 4, (h * w - 1) * 4].map(lum), darkGround = corners.reduce((s, v) => s + v, 0) / 4 < 0.5;
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4, ink = cutout ? a[i + 3] : Math.round(a[i + 3] * Math.min(1, Math.max(0, ((darkGround ? lum(i) : 1 - lum(i)) - 0.12) / 0.6)));
      a[i] = a[i + 1] = a[i + 2] = 255; a[i + 3] = ink;
      if (ink > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
    if (x1 < 0) throw new Error('Nothing could be seen in that picture. A dark logo on a plain light background works best.');
    g.putImageData(px, 0, 0);
    const out = document.createElement('canvas'); out.width = x1 - x0 + 1; out.height = y1 - y0 + 1;
    out.getContext('2d').drawImage(c, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
    const url = out.toDataURL('image/png');
    if (url.length <= MARK_IMAGE_MAX && isMarkImage(url)) return url;
  }
  throw new Error('That logo has too much fine detail to be made this small. A simpler version of it will work.');
}

/**
 * The panel.
 * ctx: { design, busy, onApply(patch, what, { merge, show }), onShow(target), onClose() }
 * `show` and `target` are a mark's number, or 'back'.
 */
export function personalisePanel(ctx) {
  const d = normalize(ctx.design), x = derive(d), P = x.personal, fr = P.frame, marks = readMarks(d.marks);
  const note = el('p', { class: 'panel-note', role: 'status' });
  const say = (text, refused = false) => { note.textContent = text; note.classList.toggle('panel-note--no', refused); };
  const skel = d.dialFinish === 'skeleton';
  if (ui.open !== 'new' && (ui.open == null || ui.open >= marks.length)) ui.open = null;

  /** A text field that draws as you type: a short pause after the last key, and the watch is drawn again. */
  function field(id, value, max, label, placeholder, commit) {
    const counter = el('span', { class: 'own-count', 'aria-hidden': 'true' }, `${count(value)}/${max}`);
    const input = el('input', { type: 'text', class: 'own-input', value, maxlength: max * 2, 'aria-label': `${label} (up to ${max} characters)`, placeholder, autocomplete: 'off', spellcheck: 'false', 'data-focus': id });
    const send = () => { clearTimeout(ui.timer); const v = cleanText(input.value, max); if (v !== value) commit(v); };
    input.addEventListener('input', () => {
      const v = [...input.value].slice(0, max).join('');
      if (v !== input.value) input.value = v;
      counter.textContent = `${count(v)}/${max}`;
      ui.caret = { id, at: input.selectionStart };
      clearTimeout(ui.timer); ui.timer = setTimeout(send, 450);
    });
    input.addEventListener('change', send);
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); send(); } });
    if (ui.caret?.id === id) queueMicrotask(() => { if (document.activeElement === input) try { input.setSelectionRange(ui.caret.at, ui.caret.at); } catch { /* not a text field any more */ } });
    return el('label', { class: 'own-field' }, input, counter);
  }
  const pills = (labelId, list) => el('div', { class: 'pick-options', role: 'radiogroup', 'aria-labelledby': labelId }, list);
  const pill = (id, label, on, act, { no = '', hint = '', icon = null } = {}) => {
    const b = el('button', { type: 'button', role: 'radio', class: `pill${icon ? ' own-sym' : ''}${no ? ' opt--no' : ''}`, 'aria-checked': String(on), 'aria-disabled': no ? 'true' : false, title: no || hint || label, 'aria-label': no ? `${label}, not possible` : label, 'data-focus': id,
      onclick: () => { if (no) return say(no, true); if (!on) act(); } }, icon ?? label);
    if (no) { b.addEventListener('pointerenter', () => say(no, true)); b.addEventListener('focus', () => say(no, true)); }
    return b;
  };
  const head = (id, title, now = '') => el('p', { class: 'pick-head', id }, el('b', {}, title), now && el('span', { class: 'pick-now' }, now));

  // ---------- 1. words on the back ----------
  const back = P.back, lines = [d.engraving, d.engraving2, d.engraving3];
  const backIssue = validate(d).find((i) => i.id === 'back-ring' || i.id === 'back-length');
  const setLine = (i, v) => {
    const next = [...lines]; next[i] = v;
    const kept = next.filter(Boolean); // an emptied line closes up
    ctx.onApply({ engraving: kept[0] ?? '', engraving2: kept[1] ?? '', engraving3: kept[2] ?? '' }, kept.length ? `Words on the back: ${kept.map((t) => `“${t}”`).join(' / ')}` : 'Words on the back removed', { merge: 'own:back', show: kept.length ? 'back' : null, quiet: true });
  };
  const shown = Math.min(3, Math.max(1, lines.filter(Boolean).length + (ui.moreLines ? 1 : 0)));
  const where = fr.display
    ? `This watch has a glass back, so the words run around the metal ring beside the glass (${back.ringW} mm wide): about ${back.fits} characters fit.${skel ? '' : ' A solid back gives the whole back to your words.'}`
    : `Cut into the solid back. About ${back.fits} characters fit on a line.`;
  const backSection = el('div', { class: 'pick own', 'data-field': 'engraving' },
    head('own-back', 'Words on the back', back.on ? `${back.h} mm letters` : ''),
    el('p', { class: 'pick-plain' }, `A name, a date, a few words. ${where}`),
    [...Array(shown).keys()].map((i) => field(i === 0 ? 'engraving' : `engraving${i + 1}`, lines[i] ?? '', TEXT_LIMITS.engraving, `Line ${i + 1}`, i === 0 ? 'For example: To David, 2026' : `Line ${i + 1}`, (v) => setLine(i, v))),
    shown < 3 && lines[shown - 1] && el('button', { type: 'button', class: 'more', 'data-focus': 'own:more-lines', onclick: () => { ui.moreLines = true; ui.focus = `engraving${shown + 1}`; ctx.onRedraw(); } }, 'Add another line'),
    backIssue && el('p', { class: 'own-warn' }, backIssue.message),
    back.on && el('div', { class: 'own-row' },
      el('p', { class: 'pick-sub', id: 'own-font' }, 'Lettering'),
      pills('own-font', Object.entries(OPTIONS.engravingFont).map(([k, name]) => pill(`font:${k}`, name.split(' ')[0], d.engravingFont === k, () => ctx.onApply({ engravingFont: k }, `Back lettering: ${name.toLowerCase()}`, { show: 'back' }), { hint: name }))),
      d.engravingFont === 'script' && el('p', { class: 'pick-plain own-script' }, 'Script is drawn here in italic serif letters, at the true size and place. Your engraver cuts it in a flowing hand and sends a proof first.'),
      !fr.display && el('p', { class: 'pick-sub', id: 'own-layout' }, 'Layout'),
      !fr.display && pills('own-layout', Object.entries(OPTIONS.engravingLayout).map(([k, name]) => pill(`layout:${k}`, name, d.engravingLayout === k, () => ctx.onApply({ engravingLayout: k }, `Back layout: ${name.toLowerCase()}`, { show: 'back' })))),
      fr.display && !skel && el('button', { type: 'button', class: 'more', 'data-focus': 'own:solid', onclick: () => ctx.onApply({ caseback: 'solid' }, 'Caseback: solid, for the engraving', { show: 'back' }) }, 'Use a solid back instead (more room)'),
      el('button', { type: 'button', class: 'more', 'data-focus': 'own:show-back', onclick: () => ctx.onShow('back') }, 'Show me the back')));

  // ---------- 2. marks ----------
  const editing = ui.open === 'new' ? ui.draft : ui.open != null ? marks[ui.open] : null;
  const index = ui.open === 'new' ? marks.length : ui.open;
  /** Store the mark being edited (a draft joins the list as soon as it has something to draw). */
  const put = (change, what, { show = true, merge = null } = {}) => {
    const next = { ...editing, ...change };
    const drawable = next.kind === 'text' ? next.text : next.kind === 'logo' ? d.markImage || change.__image : true;
    if (ui.open === 'new') {
      ui.draft = next;
      if (!drawable) return ctx.onRedraw();
      ui.open = marks.length; ui.draft = null;
    }
    const { __image, ...mark } = next;
    const list = [...marks]; list[index] = mark;
    const at = index;
    ctx.onApply({ marks: writeMarks(list), ...(__image && { markImage: __image }) }, what, { merge, show: show ? at : null });
  };
  const placement = editing && ui.open !== 'new' ? P.marks[ui.open] : null;
  // where it could go on this watch, tried with what is being edited
  const probe = editing ? { ...d, marks: writeMarks(Object.assign([...marks], { [index]: { ...editing, text: editing.text || 'A' } })) } : null;
  const probeX = probe ? derive(normalize(probe)) : null;
  const PLACES = skel ? ['auto', 'plaque', 'bridge', 'ring', 'bezel', 'flank', 'crown', 'back', 'rotor'] : ['auto', 'dial12', 'dial6', 'dialCentre', 'plaque', 'bezel', 'flank', 'crown', 'back', 'rotor'];
  const PLACE_NAME = { auto: 'Best place', dial12: 'Dial, under 12', dial6: 'Dial, above 6', dialCentre: 'Dial, centre line', bridge: 'A bridge', plaque: 'Small plaque', ring: 'Chapter ring', bezel: 'Bezel', flank: 'Side of the case', crown: 'End of the crown', back: 'Back', rotor: 'Rotor' };

  function editor() {
    const m = editing, kindRow = pills('own-kind', [
      pill('kind:text', 'Letters', m.kind === 'text', () => put({ kind: 'text' }, 'Mark: letters')),
      pill('kind:symbol', 'A symbol', m.kind === 'symbol', () => put({ kind: 'symbol', text: m.symbol === 'circle' ? [...m.text].slice(0, 3).join('') : m.text }, `Mark: ${SYMBOLS[m.symbol].name.toLowerCase()}`)),
      pill('kind:logo', 'Your own logo', m.kind === 'logo', () => { if (ui.open === 'new') { ui.draft = { ...m, kind: 'logo' }; ctx.onRedraw(); } else put({ kind: 'logo' }, 'Mark: your logo'); }),
    ]);
    const fits = placement?.fits ?? probeX?.personal.marks[index]?.fits;
    const what = m.kind === 'text' ? [
      field('mark-text', m.text, TEXT_LIMITS.mark, 'Your letters or word', 'For example: YW', (v) => { if (v || ui.open === 'new') put({ text: v }, `Mark: “${v}”`, { merge: `own:mark${index}`, show: ui.open === 'new' }); else say('A mark needs at least one letter. Use “Remove” to take it away.', true); }),
      fits != null && el('p', { class: 'pick-plain own-fits' }, `Up to ${Math.min(fits, TEXT_LIMITS.mark)} characters fit here: the smallest letters that stay readable are ${MIN_LETTER[placement?.technique ?? m.technique] ?? 0.8} mm tall.`),
      el('p', { class: 'pick-sub', id: 'own-mfont' }, 'Lettering'),
      pills('own-mfont', Object.entries(MARK_OPTIONS.font).map(([k, name]) => pill(`mfont:${k}`, name.split(' ')[0], m.font === k, () => put({ font: k }, `Mark lettering: ${name.toLowerCase()}`), { hint: name }))),
      m.font === 'script' && el('p', { class: 'pick-plain own-script' }, 'Script is drawn here in italic serif letters, at the true size and place. Your engraver cuts it in a flowing hand and sends a proof first.'),
    ] : m.kind === 'symbol' ? [
      el('div', { class: 'pick-options own-symbols', role: 'radiogroup', 'aria-label': 'Symbol' }, Object.entries(SYMBOLS).map(([k, s]) => pill(`sym:${k}`, s.name, m.symbol === k, () => put({ symbol: k }, `Mark: ${s.name.toLowerCase()}`), { icon: symbolIcon(k), hint: s.name }))),
      m.symbol === 'circle' && field('mark-text', m.text, 3, 'Initials in the circle', 'YW', (v) => put({ text: v }, `Initials in a circle: “${v}”`, { merge: `own:mark${index}`, show: false })),
    ] : logoPart(m);
    const places = PLACES.map((pl) => {
      let no = pl === 'auto' ? '' : placeProblem(probe, probeX, index, pl), technique = null;
      if (no && pl.startsWith('dial') && m.technique !== 'printed') {
        // a mark that was engraved on metal is printed when it moves to a dial that cannot be cut
        const printed = { ...d, marks: writeMarks(Object.assign([...marks], { [index]: { ...m, text: m.text || 'A', technique: 'printed' } })) };
        if (!placeProblem(printed, probeX, index, pl)) { no = ''; technique = 'printed'; }
      }
      let size = null;
      if (no && m.size !== 'small') {
        // too big for that place: it goes there at the small size
        const small = { ...d, marks: writeMarks(Object.assign([...marks], { [index]: { ...m, text: m.text || 'A', size: 'small' } })) };
        if (!placeProblem(small, probeX, index, pl)) { no = ''; size = 'small'; }
      }
      return pill(`place:${pl}`, PLACE_NAME[pl], m.place === pl, () => put({ place: pl, ...(technique && { technique }), ...(size && { size }) }, `Mark placed: ${PLACE_NAME[pl].toLowerCase()}${size ? ', at the small size that fits there' : ''}`), { no });
    });
    const sizeNow = placement ? (placement.kind === 'text' ? `${placement.letter} mm letters` : `${Math.round(Math.max(placement.w, placement.h) * 10) / 10} mm across`) : '';
    const dialPlace = placement ? placement.place.startsWith('dial') || placement.place === 'plaque' : !['flank', 'crown', 'back', 'bezel', 'bridge', 'rotor', 'ring'].includes(m.place);
    return el('div', { class: 'own-editor' },
      el('p', { class: 'pick-sub', id: 'own-kind' }, 'What'), kindRow, what,
      el('p', { class: 'pick-sub', id: 'own-place' }, 'Where'),
      placement && el('p', { class: 'pick-plain' }, `Now ${placement.where}. ${placement.auto ? 'This is the most noticeable place that works.' : ''}`),
      pills('own-place', places),
      el('p', { class: 'pick-sub', id: 'own-size' }, 'Size', sizeNow && el('span', { class: 'pick-now' }, ` ${sizeNow}`)),
      pills('own-size', Object.entries(MARK_OPTIONS.size).map(([k, name]) => pill(`size:${k}`, name, m.size === k, () => put({ size: k }, `Mark size: ${name.toLowerCase()}`)))),
      dialPlace && el('p', { class: 'pick-sub', id: 'own-tech' }, 'How it is made'),
      dialPlace && pills('own-tech', Object.entries(MARK_OPTIONS.technique).map(([k, name]) => pill(`tech:${k}`, name.split(' ')[0], (placement?.technique ?? m.technique) === k, () => put({ technique: k }, `Mark made: ${name.toLowerCase()}`), { hint: name }))),
      dialPlace && el('p', { class: 'pick-sub', id: 'own-colour' }, 'Colour'),
      dialPlace && pills('own-colour', Object.entries(MARK_OPTIONS.color).map(([k, name]) => pill(`colour:${k}`, name.split(' ')[0], m.color === k, () => put({ color: k }, `Mark colour: ${name.toLowerCase()}`), { hint: name }))),
      ui.open !== 'new' && el('div', { class: 'own-actions' },
        el('button', { type: 'button', class: 'btn small', 'data-focus': 'own:notice', title: 'Move it to the place and size where it is easiest to see', onclick: () => {
          const better = choices(d, x, ui.open, { bigger: true }).filter((c) => c.score > (placement?.score ?? 0) + 0.02)[0];
          if (!better) return say('It is already in the most noticeable place this watch has, at the largest size that fits.');
          put({ place: better.place, size: better.size, technique: better.technique }, `Mark moved to where it is easiest to see: ${better.where}`);
        } }, 'Make it more noticeable'),
        el('button', { type: 'button', class: 'more', 'data-focus': 'own:show', onclick: () => ctx.onShow(ui.open) }, 'Show me'),
        el('button', { type: 'button', class: 'more own-remove', 'data-focus': 'own:remove', onclick: () => { const list = marks.filter((_, i) => i !== ui.open); const gone = markName(marks[ui.open]); ui.open = null; ctx.onApply({ marks: writeMarks(list) }, `Mark removed: ${gone}`, {}); } }, 'Remove')));
  }

  function logoPart(m) {
    const input = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/svg+xml,image/webp', class: 'own-file', 'aria-label': 'Choose your logo picture', 'data-focus': 'own:file' });
    const ok = el('input', { type: 'checkbox', checked: ui.logoOk, 'data-focus': 'own:logo-ok', onchange: (e) => { ui.logoOk = e.target.checked; ctx.onRedraw(); } });
    input.disabled = !ui.logoOk;
    input.addEventListener('change', async () => {
      const file = input.files?.[0];
      if (!file) return;
      say('Reading your logo…');
      try {
        const url = await logoFromFile(file);
        put({ kind: 'logo', __image: url }, 'Mark: your own logo, in one colour');
      } catch (e) { say(e.message || 'That picture could not be used.', true); input.value = ''; }
    });
    return [
      el('p', { class: 'pick-plain' }, d.markImage ? 'Your logo is on the watch, in one colour. Choose another picture to replace it.' : 'Upload a picture of your logo (PNG, JPEG or SVG). It is made in one colour, so a simple, bold shape works best.'),
      el('label', { class: 'check own-check' }, ok, 'This is my own mark: no logos or copies of other brands.'),
      el('label', { class: `btn small own-upload${ui.logoOk ? '' : ' own-upload--off'}`, title: ui.logoOk ? 'Choose a picture' : 'Tick the box first' }, input, d.markImage ? 'Choose another picture' : 'Upload your logo'),
      d.markImage && m.kind === 'logo' && ui.open === 'new' && el('button', { type: 'button', class: 'more', 'data-focus': 'own:use-logo', onclick: () => put({ kind: 'logo' }, 'Mark: your own logo') }, 'Use the logo already uploaded'),
    ];
  }

  const row = (m, i) => {
    const p = P.marks[i], open = ui.open === i;
    return el('div', { class: `own-mark${open ? ' own-mark--open' : ''}` },
      el('button', { type: 'button', class: 'own-mark-head', 'aria-expanded': String(open), 'data-focus': `own:mark${i}`, onclick: () => { ui.open = open ? null : i; ui.draft = null; ctx.onRedraw(); if (!open) ctx.onShow(i, { quiet: true }); } },
        el('b', {}, cap(markName(m))), el('span', {}, p?.ok ? `${cap(p.where.replace(/^on /, ''))} · ${p.kind === 'text' ? `${p.letter} mm letters` : `${Math.round(Math.max(p.w, p.h) * 10) / 10} mm`}` : 'Not placed')),
      open && editor());
  };
  const adding = ui.open === 'new';
  const add = (preset, label, id) => el('button', { type: 'button', class: 'pill', 'data-focus': id, disabled: marks.length >= MARKS_MAX, onclick: () => { ui.open = 'new'; ui.draft = { ...BLANK, ...preset }; ui.focus = 'mark-text'; ctx.onRedraw(); } }, label);
  const markSection = el('div', { class: 'pick own', 'data-field': 'marks' },
    head('own-marks', 'Your mark', marks.length ? `${marks.length} of ${MARKS_MAX}` : ''),
    el('p', { class: 'pick-plain' }, skel
      ? 'Initials, a word, a symbol or your logo. This watch is openworked, so there is no solid dial: a mark goes on a small plaque, a bridge, the chapter ring, the bezel, the side, the crown or the back. You see it drawn at once.'
      : 'Initials, a word, a symbol or your logo: on the dial, the bezel, the side of the case, the end of the crown or the back. You see it drawn at once.'),
    marks.map(row),
    adding && el('div', { class: 'own-mark own-mark--open' }, el('p', { class: 'own-mark-head own-mark-head--new' }, el('b', {}, 'New mark'), el('button', { type: 'button', class: 'more', 'data-focus': 'own:cancel', onclick: () => { ui.open = null; ui.draft = null; ctx.onRedraw(); } }, 'Cancel')), editor()),
    !adding && marks.length < MARKS_MAX && el('div', { class: 'pick-options own-add' },
      add({ kind: 'text', technique: skel ? 'engraved' : 'printed' }, marks.length ? 'Add letters' : 'Add your letters', 'own:add-text'),
      add({ kind: 'symbol', technique: skel ? 'engraved' : 'printed' }, 'Add a symbol', 'own:add-symbol'),
      add({ kind: 'logo', technique: skel ? 'engraved' : 'printed', size: 'medium' }, 'Add your logo', 'own:add-logo')),
    !adding && marks.length >= MARKS_MAX && el('p', { class: 'pick-plain' }, `A watch carries up to ${MARKS_MAX} marks. Remove one to add another.`));

  const order = ui.focus === 'engraving' || (!marks.length && !adding && back.on) ? [backSection, markSection] : [markSection, backSection];
  const want = ui.focus; ui.focus = null;
  const inner = el('div', { class: 'panel-inner personalise', inert: Boolean(ctx.busy) },
    el('div', { class: 'panel-head' },
      el('div', {}, el('h3', { id: 'part-panel-title', tabindex: -1 }, 'Personalise'), el('p', { class: 'panel-now' }, 'Your words and your mark, drawn exactly as they will be made.')),
      el('button', { type: 'button', class: 'panel-close', 'aria-label': 'Close Personalise', title: 'Close (Esc)', 'data-focus': 'close', onclick: ctx.onClose }, '×')),
    note,
    el('div', { class: 'panel-body' }, order));
  if (want) queueMicrotask(() => inner.querySelector(`[data-focus="${want}"]`)?.focus({ preventScroll: false }));
  return inner;
}
