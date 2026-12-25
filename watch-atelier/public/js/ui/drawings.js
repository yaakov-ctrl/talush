// My drawings: every set of drawings the designer made for this client, kept on this device and usable on any watch.
// The panel lists them with a small picture each; "Use" places one on the watch on screen, and each can be renamed or deleted.
import { el } from './dom.js';
import { drawingLibrary, LIBRARY_KEY, artFromImage } from '../drawings.js';
import { ART_IMAGE_MAX } from '../details.js';
import { figureArt } from '../figures.js';

const memory = (() => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { m.set(k, String(v)); } }; })();
const store = () => { try { localStorage.getItem(LIBRARY_KEY); return localStorage; } catch { return memory; } };
/** The client's library on this device (private mode keeps it for the visit only). */
export const myDrawings = () => drawingLibrary(store());

/** A small picture of one kept drawing: the figure alone, black on paper. Built with DOM calls only: nothing in it is markup from a string. */
function picture(entry) {
  const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '-1.15 -1.15 2.3 2.3'); svg.setAttribute('class', 'drawing-pic'); svg.setAttribute('aria-hidden', 'true');
  const m = entry.details[0];
  if (m.kind === 'art' && m.image) { const im = document.createElementNS(NS, 'image'); im.setAttribute('href', m.image); for (const [k, v] of [['x', -1.15], ['y', -1.15], ['width', 2.3], ['height', 2.3], ['preserveAspectRatio', 'xMidYMid slice']]) im.setAttribute(k, v); svg.append(im); return svg; }
  const art = m.kind === 'art' ? { d: m.art, s: '', evenodd: true } : figureArt(m);
  if (art.d) { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', art.d); if (art.evenodd) p.setAttribute('fill-rule', 'evenodd'); p.setAttribute('fill', m.treatment === 'line' ? 'none' : 'currentColor'); if (m.treatment === 'line') { p.setAttribute('stroke', 'currentColor'); p.setAttribute('stroke-width', '0.05'); } svg.append(p); }
  if (art.s) { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', art.s); p.setAttribute('fill', 'none'); p.setAttribute('stroke', m.treatment === 'line' ? 'currentColor' : 'var(--paper, #f4f1ea)'); p.setAttribute('stroke-width', '0.05'); p.setAttribute('stroke-linecap', 'round'); svg.append(p); }
  return svg;
}

/**
 * A client's file as a dial artwork: drawn onto a canvas and encoded again, so nothing of the file but its pixels is kept
 * (an SVG is rasterised by the browser as an image: its scripts never run). Smaller until it fits the size cap.
 */
export async function artFromFile(file) {
  if (!file || !/^image\/(png|jpeg|webp|gif|svg\+xml)$/.test(file.type) || file.size > 12e6) throw new Error('Choose a PNG, JPEG, WebP or SVG picture under 12 MB.');
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('This file could not be read as a picture.')); i.src = url; });
    for (const [side, q] of [[640, 0.82], [512, 0.78], [420, 0.72], [320, 0.7], [240, 0.65]]) {
      const k = Math.min(1, side / Math.max(img.naturalWidth || side, img.naturalHeight || side)), w = Math.max(8, Math.round((img.naturalWidth || side) * k)), h = Math.max(8, Math.round((img.naturalHeight || side) * k));
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const pen = c.getContext('2d'); pen.fillStyle = '#ffffff'; pen.fillRect(0, 0, w, h); pen.drawImage(img, 0, 0, w, h);
      const data = c.toDataURL('image/jpeg', q);
      if (data.length > ART_IMAGE_MAX) continue;
      const px = pen.getImageData(0, 0, w, h).data; let sum = 0; for (let i = 0; i < px.length; i += 16) sum += 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
      const detail = artFromImage(data, { subject: String(file.name ?? 'My picture').replace(/\.[a-z0-9]+$/i, '').slice(0, 40) || 'My picture', luma: sum / (px.length / 16) / 255 });
      if (detail) return detail;
    }
    throw new Error('This picture is too detailed to keep on the dial drawing. Try a smaller or simpler one.');
  } finally { URL.revokeObjectURL(url); }
}

let renaming = null;
/**
 * @param {{ onUse:(entry:object)=>void, onAsk:(text:string)=>void, onClose:()=>void, onRedraw:()=>void, busy?:boolean }} ctx
 */
export function drawingsPanel(ctx) {
  const lib = myDrawings(), list = lib.list();
  const row = (e) => {
    const name = renaming === e.id
      ? el('input', { type: 'text', class: 'own-input', value: e.name, maxlength: 48, 'aria-label': 'Name of this drawing', 'data-focus': `name:${e.id}`,
        onkeydown: (ev) => { if (ev.key === 'Enter') { lib.rename(e.id, ev.target.value); renaming = null; ctx.onRedraw(); } if (ev.key === 'Escape') { renaming = null; ctx.onRedraw(); } },
        onchange: (ev) => { lib.rename(e.id, ev.target.value); renaming = null; ctx.onRedraw(); } })
      : el('strong', {}, e.name);
    return el('li', { class: 'drawing-row', 'data-drawing': e.id },
      picture(e),
      el('div', { class: 'drawing-text' }, name, e.subject && el('span', { class: 'pill-note' }, `Made for “${e.subject}”`)),
      el('div', { class: 'drawing-acts' },
        el('button', { type: 'button', class: 'btn small', 'data-focus': `use:${e.id}`, title: 'Place this drawing on the watch on screen', onclick: () => ctx.onUse(e) }, 'Use'),
        el('button', { type: 'button', class: 'quiet', title: 'Rename', onclick: () => { renaming = e.id; ctx.onRedraw(); } }, 'Rename'),
        el('button', { type: 'button', class: 'quiet', title: 'Delete from My drawings', onclick: () => { lib.remove(e.id); ctx.onRedraw(); } }, 'Delete')));
  };
  const body = list.length
    ? el('ul', { class: 'drawing-list' }, list.map(row))
    : el('p', { class: 'panel-now' }, 'No drawings yet. Ask for one in the chat, for example “a lion on the dial”: the options I draw are kept here.');
  const inner = el('div', { class: 'panel-inner drawings', inert: Boolean(ctx.busy) },
    el('div', { class: 'panel-head' },
      el('div', {}, el('h3', { id: 'part-panel-title', tabindex: -1 }, 'My drawings'), el('p', { class: 'panel-now' }, 'Every drawing made for you. Use one on this watch or on any other.')),
      el('button', { type: 'button', class: 'panel-close', 'aria-label': 'Close My drawings', title: 'Close (Esc)', 'data-focus': 'close', onclick: ctx.onClose }, '×')),
    el('p', { class: 'panel-note', role: 'status' }),
    el('div', { class: 'panel-body' },
      el('div', { class: 'pick-options' },
        el('button', { type: 'button', class: 'pill', onclick: () => ctx.onAsk('') }, 'Ask for a new drawing'),
        (() => {
          const input = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/svg+xml', hidden: true, 'aria-label': 'Upload a picture for the dial' });
          input.addEventListener('change', async () => {
            const note = inner.querySelector('.panel-note');
            try { const detail = await artFromFile(input.files?.[0]); lib.add([{ name: detail.subject, details: [detail] }], 'upload'); note.textContent = 'Your picture is kept in My drawings. Press “Use” to place it across the dial.'; ctx.onRedraw(); }
            catch (e) { note.textContent = e.message; note.classList.add('panel-note--no'); }
          });
          return el('span', {}, input, el('button', { type: 'button', class: 'pill', 'data-focus': 'upload', onclick: () => input.click() }, 'Upload my own picture'));
        })()),
      body));
  if (renaming) queueMicrotask(() => inner.querySelector(`[data-focus="name:${renaming}"]`)?.focus());
  return inner;
}
