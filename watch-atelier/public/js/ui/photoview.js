// Photo view: a button and result panel for an artist's impression of a design.
// The browser draws our own technical render to PNG and sends it as the structural reference.
import { normalize } from '../engine.js';
import { renderTop } from '../render.js';
import { inlineUserText } from '../personalart.js';
import { el, statusLine } from './dom.js';
import { session, backend, signIn } from './session.js';
import { zoomView, zoomState } from './zoom.js';

export const PHOTO_LABEL = 'Artist\'s impression: the technical drawing is the build reference';
const MAX_REFERENCE_CHARS = 2.7 * 1024 * 1024; // a little under the server's 2 MB image limit

/** Pictures already asked for, so that a page redraw neither loses nor repeats one. */
const jobs = new Map();
const zooms = new Map(); // how far in the client is, per picture

/** The front technical drawing as a PNG data URL, 2:3 like the picture asked for. */
export async function drawingPng(design) {
  const markup = inlineUserText(renderTop(design)).replace('<svg ', '<svg width="800" height="1239" ');
  const url = URL.createObjectURL(new Blob([markup], { type: 'image/svg+xml' }));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    for (const height of [1200, 900, 700]) {
      const canvas = document.createElement('canvas');
      canvas.width = (height * 2) / 3;
      canvas.height = height;
      const pen = canvas.getContext('2d');
      pen.fillStyle = '#17171a';
      pen.fillRect(0, 0, canvas.width, canvas.height);
      const scale = Math.min(canvas.width / image.width, canvas.height / image.height);
      const w = image.width * scale, h = image.height * scale;
      pen.drawImage(image, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
      const png = canvas.toDataURL('image/png');
      if (png.length <= MAX_REFERENCE_CHARS) return png;
    }
    throw new Error('too large');
  } catch {
    throw new Error('Your browser could not prepare the drawing for the photo view.');
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Put the photo view at the end of `container`. Call it again after each redraw with the current design.
 * Stays empty where the server has no picture service (and in the browser demo).
 * @param {Element} container
 * @param {object} design
 * @param {{returnTo?:string}} options where to come back to after signing in
 * @returns {Element} the panel
 */
export function mountPhotoView(container, design, { returnTo = 'studio' } = {}) {
  const d = normalize(design);
  const panel = el('section', { class: 'photo-view' });
  container.append(panel);

  backend().then((api) => {
    if (!api.canVisualise) return;
    const id = `${session.user?.id}|${JSON.stringify({ ...d, engraving: '', wrist: 0, purpose: '' })}`;
    const status = statusLine();
    const label = el('p', { class: 'meta' }, PHOTO_LABEL);
    const result = el('figure', { class: 'photo-view-result' });
    const button = el('button', { type: 'button', class: 'btn small' }, session.user ? 'Photo view' : 'Sign in for a photo view');

    const show = async (job) => {
      button.disabled = true;
      button.textContent = 'Making the picture…';
      status.classList.remove('form-status--error');
      status.textContent = 'This can take up to two minutes.';
      try {
        const { url } = await job;
        const image = el('img', { src: url, alt: 'Artist\'s impression of your watch design' });
        image.addEventListener('error', () => {
          jobs.delete(id);
          result.replaceChildren();
          label.hidden = false;
          button.hidden = false;
          button.textContent = 'Photo view';
          status.textContent = 'The stored picture is no longer available. Please ask again.';
        });
        const state = zooms.get(id) ?? zoomState();
        zooms.set(id, state);
        const again = () => el('img', { src: url, alt: 'Artist\'s impression of your watch design' });
        result.replaceChildren(zoomView(image, { state, label: 'Artist\'s impression of your watch', key: `photo|${id}`, again }),
          el('figcaption', { class: 'meta' }, `${PHOTO_LABEL}. Click the picture, then scroll to zoom; double-click for a close look.`));
        label.hidden = true; // the caption now says it, beside the picture
        status.textContent = '';
        button.hidden = true;
      } catch (e) {
        jobs.delete(id);
        status.textContent = e.message || 'Something went wrong.';
        status.classList.add('form-status--error');
        button.textContent = 'Try the photo view again';
      }
      button.disabled = false;
    };

    button.addEventListener('click', () => {
      if (!session.user) return signIn(returnTo);
      if (!jobs.has(id)) jobs.set(id, (async () => api.visualise({ design: d, reference: await drawingPng(d) }))());
      return show(jobs.get(id));
    });

    panel.append(label, button, status, result);
    if (jobs.has(id)) show(jobs.get(id));
  }).catch(() => { /* no backend: no photo view */ });

  return panel;
}
