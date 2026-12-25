// The "Personalise" panel: the client's own words on the back, and their own marks (letters, a symbol, their logo)
// anywhere the watch can physically carry them. Everything typed here is drawn at once, exactly, in the Front, Back,
// Side and 3D views. The client's text only ever reaches the page as text nodes and input values.
import { MARK_OPTIONS, MARKS_MAX, MARK_IMAGE_MAX, SYMBOLS, TEXT_LIMITS, OPTIONS } from '../catalog.js';
import { normalize, derive, validate } from '../engine.js';
import { readMarks, writeMarks, choices, placeProblem, markName, backSentence, cleanText, MIN_LETTER, isMarkImage, fullMark, waysFor, markSentence, readPersonal, notesOf, withoutMarkNotes, upgradeNotes } from '../personal.js';
import { el } from './dom.js';

const NS = 'http://www.w3.org/2000/svg';
const count = (t) => [...String(t ?? '')].length;
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const FONT_NAME = { block: 'Block', serif: 'Serif', script: 'Italic', condensed: 'Narrow', stencil: 'Stencil', stacked: 'Stacked', ringed: 'In a circle', mono: 'Typewriter', hairline: 'Fine line', heavy: 'Heavy', roman: 'Wide Roman', bolditalic: 'Bold italic' };
const WAY_NAME = { printed: 'Printed', applied: 'Applied metal', engraved: 'Engraved', cutout: 'Cut through', enamel: 'Enamel-filled', glass: 'Under the glass' };
const BLANK = { kind: 'text', text: '', symbol: 'star', place: 'auto', font: 'serif', technique: 'engraved', size: 'small', color: 'auto' };

// what the panel has open; kept between redraws
const ui = { open: null, draft: null, caret: null, logoOk: false, timer: 0, said: null, more: false };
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
/**
 * A vector picture with everything that is not drawing taken out: scripts, embedded pages, pictures and links from elsewhere, and
 * every "on..." handler. (It is only ever shown as a flat picture and kept as a PNG, so none of that could run; what is taken out
 * here would otherwise make the browser refuse to read the picture back.)
 */
export function cleanSvg(text) {
  const doc = new DOMParser().parseFromString(String(text ?? ''), 'image/svg+xml'), root = doc.documentElement;
  if (!root || root.localName !== 'svg' || doc.getElementsByTagName('parsererror').length) throw new Error('not a picture');
  for (const n of [...root.querySelectorAll('*')]) {
    const name = n.localName.toLowerCase();
    if (['script', 'foreignobject', 'iframe', 'object', 'embed', 'audio', 'video', 'handler', 'listener', 'set', 'animate', 'animatetransform', 'animatemotion'].includes(name)) { n.remove(); continue; }
    for (const at of [...n.attributes]) {
      const k = at.name.toLowerCase(), v = at.value.trim();
      if (k.startsWith('on')) n.removeAttribute(at.name);
      else if ((k === 'href' || k.endsWith(':href') || k === 'src') && !v.startsWith('#') && !/^data:image\/(png|jpeg|webp|gif);/i.test(v)) n.removeAttribute(at.name);
      else if (/url\(\s*['"]?\s*(?!#)/i.test(v) || /javascript:/i.test(v)) n.removeAttribute(at.name);
    }
    if (name === 'style') n.textContent = n.textContent.replace(/@import[^;]*;?/gi, '').replace(/url\(\s*['"]?\s*(?!#)[^)]*\)/gi, 'none');
  }
  for (const at of [...root.attributes]) if (at.name.toLowerCase().startsWith('on')) root.removeAttribute(at.name);
  return new XMLSerializer().serializeToString(root);
}
async function safeSvg(file) { return new Blob([cleanSvg(await file.text())], { type: 'image/svg+xml' }); }
export async function logoFromFile(file) {
  if (!file || !(LOGO_TYPES.test(file.type) || (!file.type && LOGO_NAMES.test(file.name ?? '')))) throw new Error('Please choose a PNG, JPEG or SVG picture.');
  if (file.size > LOGO_BYTES) throw new Error('That file is larger than 25 MB. Please choose a smaller one.');
  let image;
  const vector = file.type === 'image/svg+xml' || (!file.type && /\.svg$/i.test(file.name ?? ''));
  try { image = await decodeLogo(vector ? await safeSvg(file) : file); } catch { throw new Error('That picture could not be read. Please try a PNG, JPEG or SVG.'); }
  const w0 = image.naturalWidth || 256, h0 = image.naturalHeight || 256;
  for (const max of [256, 200, 160, 128, 96, 64, 48]) {
    const k = vector ? max / Math.max(w0, h0) : Math.min(1, max / Math.max(w0, h0)); // a vector logo is drawn at full size
    const w = Math.max(1, Math.round(w0 * k)), h = Math.max(1, Math.round(h0 * k));
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(image, 0, 0, w, h);
    let px; try { px = g.getImageData(0, 0, w, h); } catch { throw new Error('That picture holds something from another place on the internet, so it cannot be read here. Save it as a plain PNG and choose that.'); }
    const a = px.data;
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

const round1 = (v) => Math.round(v * 10) / 10;
/**
 * A mark moved by hand to (x, y), in mm from the centre of the drawing it is seen in (y down).
 * It becomes a freely placed mark there, keeps its size and its plate, and the engine keeps it buildable:
 * the answer says where it went and why, when it had to give way.
 * Returns { patch, what } or null when this mark cannot be moved by hand.
 */
export function moveMark(design, index, x, y) {
  const d = normalize(design), marks = readMarks(d.marks), m = marks[index], was = derive(d).personal.marks[index];
  if (!m || !was?.ok) return null;
  const onBack = was.view === 'back';
  if (!(was.free || ['dial12', 'dial6', 'dialCentre', 'plaque'].includes(was.place) || (onBack && ['back', 'backFree'].includes(was.place) && !derive(d).personal.frame.display))) return null;
  const next = { ...m, place: onBack ? 'backFree' : 'free', technique: was.technique ?? m.technique, x: round1(x) || 0.1, y: round1(y) || 0.1 };
  if (was.place === 'plaque' && !m.backing) next.backing = 'rounded';
  if (was.kind === 'text' && !m.mm) next.mm = was.letter; // it keeps the size it had
  const list = [...marks]; list[index] = next;
  const patch = { marks: writeMarks(list) }, now = derive(normalize({ ...d, ...patch })).personal.marks[index];
  if (!now?.ok) return null;
  return { patch, what: `Mark moved: ${now.where}${now.short ? ` (${now.short})` : ''}`, note: now.notes.join(' ') };
}
/**
 * Let the client drag their marks on a flat drawing (front or back).
 * stage: the element that receives the pointer; picture: the drawing's <svg>;
 * done(index, at): at is { x, y } in mm after a drag, or null after a plain click on the mark.
 */
export function wireMarkDrag(stage, picture, done) {
  if (!picture) return;
  let drag = null;
  const nodes = () => [...picture.querySelectorAll('[data-mark][data-drag]')];
  const local = (node, e) => { const m = node.getScreenCTM?.(); if (!m) return null; const q = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse()); return [q.x, q.y]; };
  const boxOf = (node) => node.getAttribute('data-drag').split(' ').map(Number); // x, y, width, height of the mark itself, in mm
  // the mark under the pointer: the mark itself (not the arms that hold it), with a little room for a finger
  const under = (e) => nodes().find((n) => { const q = local(n, e), [x, y, w, h] = boxOf(n), pad = e.pointerType === 'mouse' ? 0.5 : 1.6; return q && Math.abs(q[0] - x) <= Math.max(w / 2, 1) + pad && Math.abs(q[1] - y) <= Math.max(h / 2, 1) + pad; });
  for (const n of nodes()) n.style.cursor = 'grab';
  stage.addEventListener('pointerdown', (e) => {
    if ((e.pointerType === 'mouse' && e.button !== 0) || drag) return;
    const node = under(e), from = node && local(node, e);
    if (!from) return;
    const mid = boxOf(node);
    drag = { node, id: e.pointerId, from, mid, sx: e.clientX, sy: e.clientY, moved: false, had: node.getAttribute('transform') };
    e.stopPropagation(); // the drawing itself does not pan, and no part is picked
    try { stage.setPointerCapture(e.pointerId); } catch { /* gone */ }
  }, true);
  stage.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    e.stopPropagation();
    if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 5) return;
    drag.moved = true;
    drag.node.removeAttribute('transform');
    const at = local(drag.node, e);
    if (!at) return;
    drag.by = [at[0] - drag.from[0], at[1] - drag.from[1]];
    drag.node.setAttribute('transform', `translate(${drag.by[0].toFixed(2)} ${drag.by[1].toFixed(2)})`);
    drag.node.style.cursor = 'grabbing';
  }, true);
  const end = (e, cancelled) => {
    if (!drag || e.pointerId !== drag.id) return;
    const { node, moved, by, mid, had } = drag;
    drag = null;
    e.stopPropagation();
    try { stage.releasePointerCapture(e.pointerId); } catch { /* gone */ }
    const swallow = (c) => { c.stopPropagation(); c.preventDefault(); };
    stage.addEventListener('click', swallow, { capture: true, once: true });
    setTimeout(() => stage.removeEventListener('click', swallow, true), 350);
    const index = Number(node.getAttribute('data-mark'));
    if (cancelled || !moved || !by) { if (had) node.setAttribute('transform', had); else node.removeAttribute('transform'); if (!cancelled && !moved) done(index, null); return; }
    done(index, { x: mid[0] + by[0], y: mid[1] + by[1] });
  };
  stage.addEventListener('pointerup', (e) => end(e, false), true);
  stage.addEventListener('pointercancel', (e) => end(e, true), true);
}
/** Open the panel on one mark (its number). */
export function personaliseOpen(index) { ui.open = index; ui.draft = null; ui.focus = null; }
/** Notes written before marks could be drawn ("Engraved letter W on the case flank ...") become real marks, once. Returns a patch, or {}. */
export const upgradeOldNotes = (design) => { const d = normalize(design); return upgradeNotes(d, derive(d)); };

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
    ctx.onApply({ engraving: kept[0] ?? '', engraving2: kept[1] ?? '', engraving3: kept[2] ?? '' }, kept.length ? `Words on the back: ${kept.map((t) => `“${t}”`).join(' / ')}` : 'Words on the back removed', { merge: 'own:back', show: kept.length ? 'back' : null, quiet: true, thread: 'own:back' });
  };
  const shown = Math.min(3, Math.max(1, lines.filter(Boolean).length + (ui.moreLines ? 1 : 0)));
  const where = fr.display
    ? `This watch has a glass back, so the words run around the metal ring beside the glass (${back.ringW} mm wide): about ${back.fits} characters fit.${skel ? '' : ' A solid back gives the whole back to your words.'}`
    : 'Cut into the solid back. Write as much as you like on a line: long words are made smaller, then continue on the next line, and nothing is ever cut off.';
  const backSection = el('div', { class: 'pick own', 'data-field': 'engraving' },
    head('own-back', 'Words on the back', back.on ? `${back.h} mm letters` : ''),
    el('p', { class: 'pick-plain' }, `A name, a date, a few words. ${where}`),
    [...Array(shown).keys()].map((i) => field(i === 0 ? 'engraving' : `engraving${i + 1}`, lines[i] ?? '', TEXT_LIMITS.engraving, `Line ${i + 1}`, i === 0 ? 'For example: To David, 2026' : `Line ${i + 1}`, (v) => setLine(i, v))),
    shown < 3 && lines[shown - 1] && el('button', { type: 'button', class: 'more', 'data-focus': 'own:more-lines', onclick: () => { ui.moreLines = true; ui.focus = `engraving${shown + 1}`; ctx.onRedraw(); } }, 'Add another line'),
    backIssue && el('p', { class: 'own-warn' }, backIssue.message),
    back.on && back.ok && el('p', { class: 'pick-plain own-fitted', role: 'status' }, backSentence(back).replace(/ Look at the Back view[^.]*\.$/, '')),
    back.on && el('div', { class: 'own-row' },
      el('p', { class: 'pick-sub', id: 'own-font' }, 'Lettering'),
      pills('own-font', Object.entries(OPTIONS.engravingFont).map(([k, name]) => pill(`font:${k}`, k === 'script' ? 'Script' : FONT_NAME[k] ?? name.split(' ')[0], d.engravingFont === k, () => ctx.onApply({ engravingFont: k }, `Back lettering: ${name.toLowerCase()}`, { show: 'back', thread: 'own:back' }), { hint: name }))),
      d.engravingFont === 'script' && el('p', { class: 'pick-plain own-script' }, 'Script is drawn here in italic serif letters, at the true size and place. Your engraver cuts it in a flowing hand and sends a proof first.'),
      !fr.display && el('p', { class: 'pick-sub', id: 'own-layout' }, 'Layout'),
      !fr.display && pills('own-layout', Object.entries(OPTIONS.engravingLayout).map(([k, name]) => pill(`layout:${k}`, name, d.engravingLayout === k, () => ctx.onApply({ engravingLayout: k }, `Back layout: ${name.toLowerCase()}`, { show: 'back', thread: 'own:back' })))),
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
    const notes = d.customWork ? withoutMarkNotes(d.customWork, list) : d.customWork; // a note that only describes this mark is no longer needed
    ctx.onApply({ marks: writeMarks(list), ...(__image && { markImage: __image }), ...(notes !== d.customWork && { customWork: notes }) }, what, { merge, show: show ? at : null, thread: `own:mark${at}` });
  };
  const placement = editing && ui.open !== 'new' ? P.marks[ui.open] : null;
  // where it could go on this watch, tried with what is being edited
  const probe = editing ? { ...d, marks: writeMarks(Object.assign([...marks], { [index]: { ...editing, text: editing.text || 'A' } })) } : null;
  const probeX = probe ? derive(normalize(probe)) : null;
  const PLACES = (skel ? ['auto', 'free', 'bridge', 'ring', 'bezel', 'flank', 'crown', 'back', 'rotor', 'buckle'] : ['auto', 'dial12', 'dial6', 'dialCentre', 'free', 'bezel', 'flank', 'crown', 'back', 'backFree', 'rotor', 'buckle']).concat(editing?.place === 'plaque' ? ['plaque'] : []);
  const PLACE_NAME = { free: 'Anywhere on the front', backFree: 'Anywhere on the back', auto: 'Best place', dial12: 'Dial, under 12', dial6: 'Dial, above 6', dialCentre: 'Dial, centre line', bridge: 'A bridge', plaque: 'Small plaque', ring: 'Chapter ring', bezel: 'Bezel', flank: 'Side of the case', crown: 'End of the crown', back: 'Back', rotor: 'Rotor', buckle: 'Buckle or clasp' };

  function editor() {
    const m = editing, kindRow = pills('own-kind', [
      pill('kind:text', 'Letters', m.kind === 'text', () => put({ kind: 'text' }, 'Mark: letters')),
      pill('kind:symbol', 'A symbol', m.kind === 'symbol', () => put({ kind: 'symbol', text: m.symbol === 'circle' ? [...m.text].slice(0, 3).join('') : m.text }, `Mark: ${SYMBOLS[m.symbol].name.toLowerCase()}`)),
      pill('kind:logo', 'Your own logo', m.kind === 'logo', () => { if (ui.open === 'new') { ui.draft = { ...m, kind: 'logo' }; ctx.onRedraw(); } else put({ kind: 'logo' }, 'Mark: your logo'); }),
    ]);
    const fits = placement?.fits ?? probeX?.personal.marks[index]?.fits;
    const what = m.kind === 'text' ? [
      field('mark-text', m.text, Math.max(count(m.text), Math.min(TEXT_LIMITS.mark, (placement?.place ?? m.place) === 'crown' ? 2 : fits > 0 ? fits : TEXT_LIMITS.mark)), 'Your letters or word', 'For example: YW', (v) => { if (v || ui.open === 'new') put({ text: v }, `Mark: “${v}”`, { merge: `own:mark${index}`, show: ui.open === 'new' }); else say('A mark needs at least one letter. Use “Remove” to take it away.', true); }),
      fits != null && el('p', { class: 'pick-plain own-fits' }, `Up to ${Math.min(fits, TEXT_LIMITS.mark, (placement?.place ?? m.place) === 'crown' ? 2 : 99)} characters fit here: the smallest letters that stay readable are ${MIN_LETTER[placement?.technique ?? m.technique] ?? 0.8} mm tall.`),
      el('p', { class: 'pick-sub', id: 'own-mfont' }, 'Lettering'),
      pills('own-mfont', Object.entries(MARK_OPTIONS.font).map(([k, name]) => pill(`mfont:${k}`, FONT_NAME[k] ?? name.split(' ')[0], m.font === k, () => put({ font: k }, `Mark lettering: ${name.toLowerCase()}`), { hint: name }))),
      m.font === 'script' && el('p', { class: 'pick-plain own-script' }, 'Script is drawn here in italic serif letters, at the true size and place. Your engraver cuts it in a flowing hand and sends a proof first.'),
    ] : m.kind === 'symbol' ? [
      el('div', { class: 'pick-options own-symbols', role: 'radiogroup', 'aria-label': 'Symbol' }, Object.entries(SYMBOLS).map(([k, s]) => pill(`sym:${k}`, s.name, m.symbol === k, () => put({ symbol: k }, `Mark: ${s.name.toLowerCase()}`), { icon: symbolIcon(k), hint: s.name }))),
      m.symbol === 'circle' && field('mark-text', m.text, 3, 'Initials in the circle', 'YW', (v) => put({ text: v }, `Initials in a circle: “${v}”`, { merge: `own:mark${index}`, show: false })),
    ] : logoPart(m);
    const refused = [];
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
      if (no) refused.push([PLACE_NAME[pl], no]);
      return pill(`place:${pl}`, PLACE_NAME[pl], m.place === pl, () => put({ place: pl, ...(technique && { technique }), ...(size && { size }) }, `Mark placed: ${PLACE_NAME[pl].toLowerCase()}${size ? ', at the small size that fits there' : ''}`), { no });
    });
    const sizeNow = placement ? (placement.kind === 'text' ? `${placement.letter} mm letters` : `${Math.round(Math.max(placement.w, placement.h) * 10) / 10} mm across`) : '';
    const M = fullMark(m), nowPlace = placement?.place ?? m.place;
    const frontFree = ['free', 'plaque', 'dial12', 'dial6', 'dialCentre', 'auto'].includes(nowPlace) && (placement ? placement.view === 'front' : true);
    const movable = Boolean(placement?.ok && (placement.free && placement.view === 'front' || ['dial12', 'dial6', 'dialCentre', 'plaque'].includes(placement.place)));
    const ways = placement?.ok ? waysFor(placement.place, M, skel) : frontFree ? waysFor('free', M, skel) : [];
    const coloured = frontFree || nowPlace === 'ring';
    const range = placement?.ok && placement.kind === 'text' && placement.range ? placement.range.map(round1) : null;
    const slider = (id, label, min, max, step, value, show, commit) => {
      const out = el('span', { class: 'own-count' }, show(value));
      const input = el('input', { type: 'range', min, max, step, value, class: 'own-range', 'aria-label': label, 'data-focus': id });
      input.addEventListener('input', () => { out.textContent = show(Number(input.value)); });
      input.addEventListener('change', () => { const v = Number(input.value); if (v !== value) commit(v); });
      return el('label', { class: 'own-slider' }, input, out);
    };
    return el('div', { class: 'own-editor' },
      el('p', { class: 'pick-sub', id: 'own-kind' }, 'What'), kindRow, what,
      el('p', { class: 'pick-sub', id: 'own-place' }, 'Where'),
      placement && el('p', { class: 'pick-plain' }, `Now ${placement.where}. ${placement.auto ? 'This is the most noticeable place that works.' : ''}`),
      pills('own-place', places),
      // why a place is not offered, in words on the page (not only when the pointer rests on it)
      refused.length > 0 && el('details', { class: 'own-refused' }, el('summary', {}, `Why ${refused.length === 1 ? `${refused[0][0].toLowerCase()} is` : `${refused.length} places are`} not possible on this watch`), refused.map(([name, why]) => el('p', { class: 'pick-plain' }, el('b', {}, `${name}: `), why))),
      placement?.ok && !frontFree && nowPlace !== 'ring' && el('p', { class: 'pick-plain own-metal' }, `${cap(placement.where)} the mark is cut into the metal itself, so it has the colour of that metal, darker in the cut, and needs no plate. Colour, plate and surface are choices for a mark on the front.`),
      placement?.notes.length > 0 && el('p', { class: 'pick-plain own-why' }, placement.notes.join(' ')),
      movable && el('p', { class: 'pick-plain own-drag' }, 'Drag it on the drawing to move it, or use the arrows.'),
      movable && el('div', { class: 'own-nudge', role: 'group', 'aria-label': 'Move the mark' }, [['\u2190', 'left', -0.5, 0], ['\u2191', 'up', 0, -0.5], ['\u2193', 'down', 0, 0.5], ['\u2192', 'right', 0.5, 0]].map(([sign, word, dx, dy]) =>
        el('button', { type: 'button', class: 'pill own-arrow', 'aria-label': `Move ${word} half a millimetre`, title: `Move ${word}`, 'data-focus': `nudge:${word}`, onclick: () => { const mv = moveMark(d, ui.open, placement.x + dx, placement.y + dy); if (mv) ctx.onApply(mv.patch, mv.what, { merge: `own:move${ui.open}`, show: null, thread: `own:mark${ui.open}` }); else say('It cannot go further that way.', true); } }, sign))),
      el('p', { class: 'pick-sub', id: 'own-size' }, 'Size', sizeNow && el('span', { class: 'pick-now' }, ` ${sizeNow}`)),
      pills('own-size', Object.entries(MARK_OPTIONS.size).map(([k, name]) => pill(`size:${k}`, name, m.size === k && !M.mm, () => put({ size: k, mm: 0 }, `Mark size: ${name.toLowerCase()}`)))),
      range && range[1] > range[0] + 0.15 && slider('own:mm', 'Letter height', range[0], range[1], 0.1, placement.letter, (v) => `${v} mm`, (v) => put({ mm: v }, `Mark size: ${v} mm letters`, { merge: `own:mm${index}`, show: false })),
      frontFree && el('p', { class: 'pick-sub', id: 'own-plate' }, 'Plate under it'),
      frontFree && pills('own-plate', Object.entries(MARK_OPTIONS.backing).map(([k, name]) => pill(`plate:${k}`, name.split(':')[0], M.backing === k, () => put({ backing: k, ...(m.place !== 'free' && m.place !== 'plaque' && { place: 'free' }), ...(k !== 'none' && !['engraved', 'applied', 'enamel'].includes(m.technique) && { technique: 'engraved' }), ...(k === 'none' && skel && !['applied', 'glass', 'cutout'].includes(m.technique) && { technique: 'applied' }) }, k === 'none' ? 'Mark: no plate' : `Mark on ${name.toLowerCase().split(':')[0]}`), { hint: name }))),
      ways.length > 1 && el('p', { class: 'pick-sub', id: 'own-tech' }, 'How it is made'),
      ways.length > 1 && pills('own-tech', ways.map((k) => pill(`tech:${k}`, skel && !M.backing.replace('none', '') && k === 'applied' ? 'Cut-out metal letter' : skel && k === 'cutout' && M.backing === 'none' ? 'A bridge in its shape' : WAY_NAME[k], (placement?.technique ?? m.technique) === k, () => put({ technique: k }, `Mark made: ${WAY_NAME[k].toLowerCase()}`), { hint: MARK_OPTIONS.technique[k] }))),
      placement?.place === 'bridge' && el('p', { class: 'pick-plain' }, `Cut straight into the bridge, with no plate added. The largest letter this bridge takes is ${placement.maxLetter ?? placement.letter} mm.`),
      (movable || placement?.place === 'backFree') && el('p', { class: 'pick-sub', id: 'own-turn' }, 'Angle'),
      (movable || placement?.place === 'backFree') && pills('own-turn', Object.entries(MARK_OPTIONS.turn).map(([k, name]) => pill(`turn:${k}`, name.split(':')[0], M.turn === k, () => put({ turn: k, ...(k === 'free' && !M.angle && { angle: 15 }) }, `Mark angle: ${name.toLowerCase().split(':')[0]}`), { hint: name }))),
      (movable || placement?.place === 'backFree') && M.turn === 'free' && slider('own:angle', 'Angle', -90, 90, 1, M.angle, (v) => `${v}\u00b0`, (v) => put({ angle: v }, `Mark turned ${v}\u00b0`, { merge: `own:angle${index}`, show: false })),
      coloured && el('p', { class: 'pick-sub', id: 'own-colour' }, 'Colour'),
      coloured && pills('own-colour', Object.entries(MARK_OPTIONS.color).map(([k, name]) => pill(`colour:${k}`, name.split(' (')[0], m.color === k && !M.tint, () => put({ color: k, tint: '' }, `Mark colour: ${name.toLowerCase()}`), { hint: name }))),
      coloured && el('label', { class: 'own-tint' }, el('span', {}, 'Any colour'),
        el('input', { type: 'color', value: M.tint || '#27479c', 'aria-label': 'Pick any colour for the mark', 'data-focus': 'own:tint', onchange: (e) => put({ tint: e.target.value.toLowerCase() }, `Mark colour: ${e.target.value.toLowerCase()}`, { show: false }) }),
        el('input', { type: 'text', class: 'own-hex', value: M.tint, maxlength: 7, placeholder: '#1f3a5f', 'aria-label': 'Or type a colour as # and six characters', spellcheck: 'false', autocomplete: 'off', 'data-focus': 'own:hex', onchange: (e) => { const v = e.target.value.trim().toLowerCase(); if (!v) return put({ tint: '' }, 'Mark colour: as made', { show: false }); if (/^#[0-9a-f]{6}$/.test(v)) put({ tint: v }, `Mark colour: ${v}`, { show: false }); else say('A colour is written as # and six characters, for example #1f3a5f.', true); } })),
      coloured && el('p', { class: 'pick-sub', id: 'own-relief' }, 'Surface'),
      coloured && pills('own-relief', [...Object.entries(MARK_OPTIONS.relief).map(([k, name]) => pill(`relief:${k}`, name.split(':')[0].split(' (')[0], M.relief === k, () => put({ relief: k }, `Mark surface: ${name.toLowerCase().split(':')[0]}`), { hint: name })),
        el('button', { type: 'button', class: 'pill', role: 'switch', 'aria-checked': String(M.outline), 'data-focus': 'own:outline', title: 'Only the outline of the letters, not filled', onclick: () => put({ outline: !M.outline }, M.outline ? 'Mark: filled' : 'Mark: outline only') }, 'Outline only')]),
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
      ? 'Initials, a word, a symbol or your logo. This watch is openworked, so your mark can be a cut-out metal letter across the movement, printed under the glass, cut into a bridge, or set on the chapter ring, the bezel, the side, the crown or the back. No plate, unless you want one. You see it drawn at once.'
      : 'Initials, a word, a symbol or your logo: anywhere on the dial, on the bezel, the side of the case, the end of the crown or the back. No plate, unless you want one. You see it drawn at once.'),
    marks.map(row),
    adding && el('div', { class: 'own-mark own-mark--open' }, el('p', { class: 'own-mark-head own-mark-head--new' }, el('b', {}, 'New mark'), el('button', { type: 'button', class: 'more', 'data-focus': 'own:cancel', onclick: () => { ui.open = null; ui.draft = null; ctx.onRedraw(); } }, 'Cancel')), editor()),
    !adding && marks.length < MARKS_MAX && el('div', { class: 'pick-options own-add' },
      add({ kind: 'text', technique: skel ? 'engraved' : 'printed' }, marks.length ? 'Add letters' : 'Add your letters', 'own:add-text'),
      add({ kind: 'symbol', technique: skel ? 'engraved' : 'printed' }, 'Add a symbol', 'own:add-symbol'),
      add({ kind: 'logo', technique: skel ? 'engraved' : 'printed', size: 'medium' }, 'Add your logo', 'own:add-logo')),
    !adding && marks.length >= MARKS_MAX && el('p', { class: 'pick-plain' }, `A watch carries up to ${MARKS_MAX} marks. Remove one to add another.`));

  // ---------- 0. say it in your own words ----------
  const describe = (text) => {
    const t = cleanText(text, 240);
    if (!t) return;
    // the mark that is open; or, with none open, the mark these words name again (its own letters), so it is changed and not doubled
    const named = marks.findIndex((m) => m.kind === 'text' && m.text && new RegExp(`(^|[^\\p{L}\\p{N}])${m.text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\p{L}\\p{N}])`, 'u').test(t));
    const open = typeof ui.open === 'number' ? ui.open : named >= 0 && !/\b(add|another|second|also|new)\b/i.test(t) ? named : 'new';
    const r = readPersonal(t, d, x, { about: open }) ?? (open === 'new' && marks.length ? readPersonal(t, d, x, { about: marks.length - 1 }) : null);
    if (!r) { ui.said = { lead: 'I could not read a mark in that. Say what it is and where, for example: \u201ca big W in the middle, no plate, blued steel, slightly raised\u201d.', alts: [], no: true }; return ctx.onRedraw(); }
    // what was drawn, in the engine's own words: where it is, how it is made, how big
    const now = r.focus >= 0 && Object.keys(r.patch).length ? derive(normalize({ ...d, ...r.patch })).personal.marks[r.focus] : null;
    const drawn = now?.ok ? markSentence(now).replace(/ Look at the front view\.$/, '') : '';
    // words for the back: said from what the engine fitted (every run, its height, whether it had to be continued on another line)
    const backNow = r.focus === 'back' && Object.keys(r.patch).length ? derive(normalize({ ...d, ...r.patch })).personal.back : null;
    const backSaid = backNow?.on ? backSentence(backNow) : '';
    ui.said = { lead: [drawn || backSaid, r.lead && !drawn.includes(r.lead) ? r.lead : ''].filter(Boolean).join(' ') || 'Nothing changed.', alts: r.alts ?? [], no: Boolean(r.needsLogo) };
    if (!Object.keys(r.patch).length) return ctx.onRedraw();
    if (r.focus >= 0) { ui.open = r.focus; ui.draft = null; }
    ctx.onApply(r.patch, `${r.focus === 'back' ? 'Words for the back' : 'Mark'} described: \u201c${t}\u201d`, { show: r.focus === 'back' ? 'back' : r.focus >= 0 ? r.focus : null });
  };
  const wish = el('input', { type: 'text', class: 'own-input', maxlength: 240, placeholder: 'A big W in the middle, no plate, blued steel', 'aria-label': 'Describe your mark in your own words', autocomplete: 'off', 'data-focus': 'own:describe' });
  wish.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); describe(wish.value); } });
  const said = el('p', { class: `pick-plain own-said${ui.said?.no ? ' own-said--no' : ''}`, role: 'status' }); // the reply holds the client's own letters: text only
  if (ui.said) said.textContent = ui.said.lead;
  const describeSection = el('div', { class: 'pick own own-describe', 'data-field': 'describe' },
    head('own-describe', 'Describe your mark'),
    el('p', { class: 'pick-plain' }, 'Say it in your own words: what, where, how big, what it is made of. It is drawn at once, and you can then drag it.'),
    el('div', { class: 'own-wish' }, el('label', { class: 'own-field' }, wish), el('button', { type: 'button', class: 'btn small', 'data-focus': 'own:describe-go', onclick: () => describe(wish.value) }, 'Draw it')),
    ui.said && said,
    ui.said?.alts.length > 0 && el('div', { class: 'pick-options own-alts' }, ui.said.alts.map((a, i) => el('button', { type: 'button', class: 'pill', 'data-focus': `own:alt${i}`, onclick: () => describe(a) }, a))));

  // ---------- 3. notes for the watchmaker that the drawing does not show ----------
  const notes = notesOf(d, x);
  const dropNote = (i) => notes.filter((_, j) => j !== i).map((n) => n.text).join('; ');
  const notesSection = notes.length > 0 && el('div', { class: 'pick own own-notes', 'data-field': 'notes' },
    head('own-notes', 'Notes for the watchmaker', `${notes.length}`),
    el('p', { class: 'pick-plain' }, 'Written for the watchmaker to read and price. The drawing does not show them.'),
    notes.map((n, i) => {
      const line = el('span', { class: 'own-note-text' }); line.textContent = n.text.replace(/\s*\(#[0-9a-f]{3,8}\)/gi, '');
      return el('div', { class: 'own-note' }, line,
        n.mark && marks.length < MARKS_MAX && el('button', { type: 'button', class: 'more', 'data-focus': `own:draw-note${i}`, title: 'Turn this note into a mark that is drawn on the watch', onclick: () => { ui.open = marks.length; ui.draft = null; ctx.onApply({ marks: writeMarks([...marks, n.mark]), customWork: [...notes.slice(0, i).map((o) => o.text), n.rest, ...notes.slice(i + 1).map((o) => o.text)].filter(Boolean).join('; ') }, `Note drawn as a mark: ${markName(n.mark)}`, { show: marks.length }); } }, 'Draw this'),
        el('button', { type: 'button', class: 'more own-remove', 'data-focus': `own:drop-note${i}`, 'aria-label': 'Remove this note', onclick: () => ctx.onApply({ customWork: dropNote(i) }, 'Note for the watchmaker removed', {}) }, 'Remove'));
    }));

  const order = ui.focus === 'engraving' || (!marks.length && !adding && back.on) ? [backSection, markSection] : [markSection, backSection];
  const want = ui.focus; ui.focus = null;
  const inner = el('div', { class: 'panel-inner personalise', inert: Boolean(ctx.busy) },
    el('div', { class: 'panel-head' },
      el('div', {}, el('h3', { id: 'part-panel-title', tabindex: -1 }, 'Personalise'), el('p', { class: 'panel-now' }, 'Your words and your mark, drawn exactly as they will be made.')),
      el('button', { type: 'button', class: 'panel-close', 'aria-label': 'Close Personalise', title: 'Close (Esc)', 'data-focus': 'close', onclick: ctx.onClose }, '×')),
    note,
    el('div', { class: 'panel-body' }, describeSection, order, notesSection));
  if (want) queueMicrotask(() => inner.querySelector(`[data-focus="${want}"]`)?.focus({ preventScroll: false }));
  return inner;
}
