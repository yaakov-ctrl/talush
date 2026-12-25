// Photos of a design: the "Photo" tab of the studio, and the one Download and share menu.
//
// A photo is a photoreal picture of the design on screen, in the style of the home page. It is made only
// when the client asks ("Make photo"), kept per design and angle so it opens at once the next time, and
// marked when the design has changed since. Where photos cannot be made (the browser demo, a site without
// the picture key, a Google quota) the tab still gives the best picture this browser can make by itself:
// a studio still of the 3D model, and the drawing.
//
// What leaves the browser for a photo: the design, our own drawing of it and a still of our own 3D model.
// Nothing about the person.
import { normalize } from '../engine.js';
import { el, statusLine, storage } from './dom.js';
import { session, backend, signIn } from './session.js';
import { zoomView, zoomState } from './zoom.js';
import {
  ANGLES, angleOf, photoFingerprint, fileName, stillSize, dataUrlBytes,
  referenceDrawing, drawingPngBlob, drawingSvgBlob, pictureBlob, saveBlob, sharePicture, anglesPackage, drawingsPackage,
} from '../photokit.js';

export const PHOTO_LABEL = 'A photoreal picture made from your design. The drawing remains the build reference.';
const SHOTS = 'atelier.photos', MARK = 'atelier.photoMark';

// ---------- what has been made ----------

/** Photos already made, per watch and angle: { [watchKey]: { [angle]: { fp, url, id } } }. URLs are private to the signed-in user. */
const shots = new Map(Object.entries(storage.get(SHOTS, {})).filter(([, v]) => v && typeof v === 'object'));
const jobs = new Map(); // photos being made: `${fp}` -> promise
const asked = new Set(); // designs the server was already asked about
const stills = new Map(); // studio stills made in this browser: `${fp}|${view}` -> data URL
const zooms = new Map(); // how far in the client is, per picture
const chosen = new Map(); // the angle last looked at, per watch

const who = () => session.user?.id ?? 'guest';
const keyOf = (watch) => `${who()}|${watch || 'draft'}`;
const remember = () => storage.set(SHOTS, Object.fromEntries([...shots].slice(-12)));
function keepShot(watch, angle, shot) {
  const key = keyOf(watch), entry = { ...(shots.get(key) ?? {}), [angle]: shot };
  shots.delete(key); shots.set(key, entry); // newest last
  remember();
}
/** The photo of this watch from this angle: `{ fp, url, id, fresh }`, `fresh` false when the design has changed since. Null when there is none. */
export function photoOf(design, watch, angle) {
  const fp = photoFingerprint(design, angle);
  const own = shots.get(keyOf(watch))?.[angle];
  if (own?.fp === fp) return { ...own, fresh: true };
  // the same design kept under another name (a copy, or before it was saved)
  for (const [key, entry] of shots) if (key.startsWith(`${who()}|`) && entry[angle]?.fp === fp) return { ...entry[angle], fresh: true };
  return own ? { ...own, fresh: false } : null;
}
/** Any fresh photo of this design, the angle last looked at first. */
function bestPhoto(design, watch) {
  for (const angle of [chosen.get(keyOf(watch)), ...Object.keys(ANGLES)].filter(Boolean)) {
    const shot = photoOf(design, watch, angle);
    if (shot?.fresh) return { ...shot, angle };
  }
  return null;
}
const forget = (watch, angle) => { const entry = shots.get(keyOf(watch)); if (entry) { delete entry[angle]; remember(); } };

// ---------- pictures this browser makes by itself ----------

/** A studio still of the 3D model: a PNG data URL. `view` is a named angle or the lens as the 3D view has it now. */
export async function studioStill(design, { view = 'photo', width = 900, height = 1200, scale = 0, texSize = 0, look = 'studio' } = {}) {
  const { renderStill, support } = await import('../render3d.js');
  if (!support()) throw new Error('3D is not available in this browser, so there is no studio still. The drawing can still be downloaded.');
  const url = await renderStill(design, { width, height, view, scale, texSize, studio: { white: { backdrop: '#ffffff', vignette: 0 }, clear: { backdrop: null, vignette: 0 } }[look] ?? true });
  if (!url.startsWith('data:image/png')) throw new Error('3D is not available in this browser, so there is no studio still. The drawing can still be downloaded.');
  return url;
}
const VIEW_FOR = { front: 'photo-front', back: 'photo-back' };
const viewFor = (angle) => VIEW_FOR[angle] ?? 'photo';
/** The still shown in the Photo tab while there is no photo, made once per design and angle. */
function previewStill(design, angle) {
  const id = `${photoFingerprint(design, angle)}|${viewFor(angle)}`;
  if (!stills.has(id)) {
    if (stills.size > 5) stills.delete(stills.keys().next().value);
    stills.set(id, studioStill(design, { view: viewFor(angle), look: 'clear' })); // no ground of its own: it stands on the tab's light backdrop
    stills.get(id).catch(() => stills.delete(id));
  }
  return stills.get(id);
}
/** The 3D still that goes to the picture service with the drawing: small, on plain white, as a JPEG. */
async function referenceStill(design, angle) {
  try {
    const png = await studioStill(design, { view: viewFor(angle), width: 768, height: 1024, look: 'white' });
    const image = new Image(); image.src = png; await image.decode();
    const canvas = document.createElement('canvas'); canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
    const pen = canvas.getContext('2d'); pen.fillStyle = '#fff'; pen.fillRect(0, 0, canvas.width, canvas.height); pen.drawImage(image, 0, 0);
    return canvas.toDataURL('image/jpeg', 0.88);
  } catch {
    return null; // no 3D here: the drawing alone is the reference
  }
}

// ---------- the photographs that already exist ----------

let stock = null;
/**
 * The home page's own photograph of a starting design, while the design is still exactly that watch:
 * `{ url, alt }` or null. So a watch never looks poorer on its own page than on the card that led there.
 */
export async function stockPhoto(design) {
  stock ??= (async () => {
    const [index, { INSPIRATION, inspirationDesign }, { PRESETS, DEFAULT_DESIGN }, { autofix }] = await Promise.all([
      fetch('img/watches/index.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({})),
      import('../inspiration.js'), import('../catalog.js'), import('../engine.js'),
    ]);
    const known = new Map();
    for (const [id, entry] of Object.entries(index && typeof index === 'object' ? index : {})) {
      if (!entry?.file || !/^[\w.-]+$/.test(entry.file)) continue;
      const found = INSPIRATION.find((e) => e.id === id);
      const raw = found ? inspirationDesign(found) : PRESETS[id] ? { ...DEFAULT_DESIGN, ...PRESETS[id].patch } : null;
      if (!raw) continue;
      for (const d of [raw, autofix(normalize(raw)).design]) known.set(photoFingerprint(d, 'three-quarter'), { url: `img/watches/${entry.file}`, alt: String(entry.alt ?? '') });
    }
    return known;
  })().catch(() => new Map());
  return (await stock).get(photoFingerprint(design, 'three-quarter')) ?? null;
}

// ---------- making a photo ----------

/** Ask for the photo of a design from an angle. The same request twice is one request. */
function makePhoto(api, design, watch, angle) {
  const fp = photoFingerprint(design, angle);
  if (!jobs.has(fp)) {
    const job = (async () => {
      try {
        const [reference, model] = await Promise.all([referenceDrawing(design, angle === 'back' ? 'back' : 'front'), referenceStill(design, angle)]);
        const made = await api.visualise({ design, reference, ...(model && { model }), angle });
        keepShot(watch, angle, { fp, url: made.url, id: made.id });
        return made;
      } finally { jobs.delete(fp); } // gone before anyone waiting on it draws again
    })();
    jobs.set(fp, job);
    job.catch(() => {});
  }
  return jobs.get(fp);
}

/**
 * The photo the boldest idea of a round gets by itself. It never throws and never speaks: the picture `{fp, url, id}`, or null and the card stays a drawing.
 * Only on the real site, for a signed-in client, with the server's ticket for exactly this idea: the server checks all of it again and counts the photo.
 */
export async function heroPhoto(api, design, ticket) {
  if (!api?.canVisualise || api.mode !== 'server' || !session.user || !ticket) return null;
  const angle = 'three-quarter', fp = photoFingerprint(design, angle), watch = `idea-${fp}`.slice(0, 40);
  const have = photoOf(design, watch, angle);
  if (have?.fresh) return have; // already made, on this browser: nothing is asked and nothing is paid
  try {
    await new Promise((r) => setTimeout(r, 500)); // the cards are drawn first: making our own pictures of the idea must not hold them back
    const [reference, model] = await Promise.all([referenceDrawing(design, 'front'), referenceStill(design, angle)]);
    const made = await api.visualise({ design, reference, ...(model && { model }), angle, auto: ticket });
    if (!made?.made || !made.url) return null;
    const shot = { fp, url: made.url, id: made.id };
    keepShot(watch, angle, shot);
    return shot;
  } catch { return null; }
}

/** What the server already holds of this design (made on another device, or before this browser's memory was cleared). */
async function recall(api, design, watch) {
  const id = `${who()}|${photoFingerprint(design, 'three-quarter')}|${photoFingerprint(design, 'back')}`;
  if (asked.has(id) || !api.canVisualise || !session.user || !api.photos) return null;
  asked.add(id);
  try {
    const { photos = [], left } = await api.photos(design);
    for (const p of photos) keepShot(watch, angleOf(p.angle), { fp: photoFingerprint(design, p.angle), url: p.url, id: p.id });
    return { found: photos.length, left };
  } catch { asked.delete(id); return null; }
}

// ---------- the Photo tab ----------

const WHY = {
  demo: 'Photoreal pictures are made on the live site. Here is the best picture this preview can make: a studio still of your 3D model.',
  off: 'Photoreal pictures are not switched on for this site yet. Here is a studio still of your 3D model.',
};

/**
 * The Photo tab: a photoreal picture of the design, or the way to make one.
 * @param {object} design
 * @param {{name?:string, watch?:string, returnTo?:string, compact?:boolean}} options `watch`: what the photos are kept under (a watch's id)
 * @returns {Element}
 */
export function photoPanel(design, { name = 'Watch', watch = '', returnTo = 'studio', compact = false } = {}) {
  const d = normalize(design);
  const key = keyOf(watch);
  let angle = angleOf(chosen.get(key) ?? (bestPhoto(d, watch)?.angle));
  let api = null, left = null, problem = null;

  const frame = el('div', { class: 'photo-frame' });
  const note = el('p', { class: 'photo-note', role: 'status' });
  const actions = el('div', { class: 'photo-actions' });
  const angles = el('div', { class: 'photo-angles', role: 'group', 'aria-label': 'Which picture' });
  const panel = el('section', { class: `photo-tab${compact ? ' photo-tab--compact' : ''}`, 'aria-label': 'Photo of your watch' }, frame, el('div', { class: 'photo-bar' }, note, angles, actions));
  const alive = () => panel.isConnected;
  const kind = () => (!api ? 'wait' : api.mode === 'demo' ? 'demo' : !api.canVisualise ? 'off' : !session.user ? 'guest' : 'ready');

  const showPicture = (url, alt, { photo = false, stale = false, ours = false } = {}) => {
    const id = `${photo ? 'photo' : 'still'}|${url.slice(0, 80)}|${url.length}`;
    const image = el('img', { src: url, alt, class: photo ? 'photo-img' : 'photo-img photo-img--still', decoding: 'async' });
    if (photo && !ours) image.addEventListener('error', () => { forget(watch, angle); problem = 'The stored photo is no longer available. Please make it again.'; draw(); }, { once: true });
    const state = zooms.get(id) ?? zoomState();
    zooms.set(id, state);
    frame.replaceChildren(...[zoomView(image, { state, label: alt, key: `photo|${id}`, again: () => el('img', { src: url, alt }) }),
      stale && el('p', { class: 'photo-stale', role: 'status' }, 'Your design has changed since this photo.'),
      ours && el('p', { class: 'photo-kind' }, 'Photograph of this starting design'),
      !photo && el('p', { class: 'photo-kind' }, 'Studio still of the 3D model')].filter(Boolean));
  };
  let house = null; // the home page's photograph of this watch, while the design is unchanged
  const showStill = () => {
    if (house && angle === 'three-quarter') return showPicture(house.url, house.alt || `Photograph of ${name}`, { photo: true, ours: true });
    frame.replaceChildren(el('p', { class: 'photo-wait', role: 'status' }, 'Preparing a studio still…'));
    const asked = angle;
    previewStill(d, angle).then((url) => { if (alive() && asked === angle && !(house && angle === 'three-quarter') && !photoOf(d, watch, angle) && !jobs.has(photoFingerprint(d, angle))) showPicture(url, `Studio still of ${name}`); })
      .catch((e) => { if (alive()) frame.replaceChildren(el('p', { class: 'photo-wait' }, e.message)); });
  };
  const button = (label, onclick, cls = 'btn small', more = {}) => el('button', { type: 'button', class: cls, onclick, ...more }, label);

  function progress() {
    const started = Date.now();
    const time = el('span', { class: 'photo-time' }, '0 s');
    const line = el('p', { class: 'photo-progress', role: 'status' }, 'Making your photo. This takes about a minute, sometimes two. ', time, el('span', { class: 'photo-progress-bar', 'aria-hidden': 'true' }));
    const tick = setInterval(() => { if (!line.isConnected) return clearInterval(tick); time.textContent = `${Math.round((Date.now() - started) / 1000)} s`; }, 1000);
    return line;
  }

  async function make() {
    if (kind() === 'guest') return signIn(returnTo);
    problem = null;
    const job = makePhoto(api, d, watch, angle);
    draw();
    try { const made = await job; if (typeof made.left === 'number') left = made.left; } catch (e) {
      problem = e.message || 'The photo could not be made. Please try again.';
      if (e.code === 'photo_budget') left = 0;
    }
    if (alive()) draw();
  }

  function draw() {
    const state = kind(), fp = photoFingerprint(d, angle), shot = photoOf(d, watch, angle), busy = jobs.has(fp);
    chosen.set(key, angle);
    angles.replaceChildren(...Object.entries(ANGLES).map(([id, label]) => {
      const has = photoOf(d, watch, id)?.fresh;
      return el('button', { type: 'button', class: 'chip photo-angle', 'aria-pressed': String(id === angle), title: has ? `${label}: photo made` : `${label}: no photo yet`, onclick: () => { if (id !== angle) { angle = id; problem = null; draw(); } } }, label, has && el('span', { class: 'photo-dot', 'aria-label': ', photo made' }));
    }));
    note.classList.toggle('form-status--error', Boolean(problem));
    actions.replaceChildren();
    if (shot) showPicture(shot.url, `Photo of ${name}, ${ANGLES[angle].toLowerCase()}`, { photo: true, stale: !shot.fresh }); else showStill();

    if (busy) { note.replaceChildren(progress()); return; }
    const download = downloadMenu(d, { name, watch, getAngle: () => angle, label: shot?.fresh ? 'Download photo' : 'Download', up: true });
    if (state === 'wait') { note.textContent = ''; return; }
    const stocked = house && !shot && angle === 'three-quarter';
    if (state === 'demo' || state === 'off') {
      note.textContent = problem ?? (stocked ? 'This is the photograph of this starting design. Once you change the watch, a photoreal picture of your own version is made on the live site; meanwhile the 3D picture and the drawing can be downloaded.' : WHY[state]);
      actions.append(download);
      return;
    }
    const canMake = left == null || left > 0;
    const leftLine = left == null ? '' : left > 0 ? ` You can make ${left} more ${left === 1 ? 'photo' : 'photos'} today.` : ' Today’s photos are used; more tomorrow.';
    if (problem) note.textContent = `${problem} The studio still and the drawing can be downloaded meanwhile.`;
    else if (state === 'guest') note.textContent = 'Sign in to make a photoreal picture of this watch, like the ones on the home page.';
    else if (shot?.fresh) note.textContent = `${PHOTO_LABEL}${leftLine}`;
    else if (shot) note.textContent = `This photo shows the watch as it was.${leftLine}`;
    else if (stocked) note.textContent = `This is the photograph of this starting design. Change the watch, then make a photo of your own version.${leftLine}`;
    else note.textContent = `A photoreal picture of this exact design, like the ones on the home page. It is made only when you ask.${leftLine}`;
    if (!shot?.fresh) {
      actions.append(button(state === 'guest' ? 'Sign in to make a photo' : shot ? 'Update photo' : 'Make photo', make, 'btn small primary', { disabled: state === 'ready' && !canMake, 'data-act': 'make' }));
    }
    actions.append(download);
    if (shot?.fresh) actions.append(button('Share', async (e) => {
      const b = e.currentTarget; b.disabled = true;
      try { note.textContent = SAID[await sharePicture(await pictureBlob(shot.url, { mark: storage.get(MARK, true) }), fileName(name, `photo-${angle}`, 'png'), name)]; } catch (err) { note.textContent = err.message; }
      b.disabled = false;
    }, 'btn small', { 'data-act': 'share' }));
  }

  draw();
  stockPhoto(d).then((found) => { if (found) { house = found; if (alive() || !panel.parentNode) draw(); } });
  backend().then(async (found) => {
    api = found;
    draw();
    const known = await recall(api, d, watch);
    if (known) { if (typeof known.left === 'number') left = known.left; if (alive()) draw(); }
  }).catch(() => { api = { mode: 'demo', canVisualise: false }; draw(); });
  return panel;
}

const SAID = {
  shared: 'Shared.', cancelled: '', saved: 'Saved to your downloads: attach it to a message to share it.',
  copied: 'Copied. Paste it into a message or an e-mail to share it.',
};

// ---------- Download and share: one menu ----------

/**
 * One button that opens the list of pictures to keep or send.
 * @param {object} design
 * @param {{name?:string, watch?:string, label?:string, cls?:string, up?:boolean, face?:() => string, getView?:() => object|null, getSize?:() => [number, number]|null,
 *   getAngle?:() => string, onMakePhoto?:() => void}} options `getView`: the 3D lens as it is now (null when the model is not on screen);
 *   `face`: which drawing is on screen ('front', 'back' or 'side'); `onMakePhoto`: where "Make a photo" leads
 */
export function downloadMenu(design, { name = 'Watch', watch = '', label = 'Download', cls = 'btn small', up = false, face = () => 'front', getView = () => null, getSize = () => null, getAngle = null, onMakePhoto = null } = {}) {
  const d = normalize(design);
  const box = el('div', { class: `dl${up ? ' dl--up' : ''}` });
  const opener = el('button', { type: 'button', class: `${cls} dl-open`, 'aria-haspopup': 'menu', 'aria-expanded': 'false', title: 'Download or share pictures of this watch' }, label);
  const list = el('div', { class: 'dl-menu', role: 'menu', hidden: true, 'aria-label': 'Download or share' });
  const status = statusLine();
  status.classList.add('dl-status');
  box.append(opener, list);

  const close = () => { if (list.hidden) return; list.hidden = true; opener.setAttribute('aria-expanded', 'false'); document.removeEventListener('pointerdown', outside, true); document.removeEventListener('keydown', keys, true); };
  const outside = (e) => { if (!box.contains(e.target) && !packing) close(); }; // while a package is being made the list stays open: its progress line and Cancel are in it
  const keys = (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); close(); opener.focus(); return; }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const items = [...list.querySelectorAll('button:not(:disabled), input')]; if (!items.length) return;
    e.preventDefault();
    items[(items.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length].focus();
  };
  const run = (work) => async (e) => {
    const b = e.currentTarget; b.disabled = true;
    status.classList.remove('form-status--error');
    status.textContent = 'Preparing…';
    try { status.textContent = (await work()) || 'Saved to your downloads.'; } catch (err) { status.textContent = err.message || 'That did not work. Please try again.'; status.classList.add('form-status--error'); }
    b.disabled = false;
  };
  const item = (text, hint, work, act) => el('button', { type: 'button', class: 'dl-item', role: 'menuitem', 'data-act': act, onclick: run(work) }, el('span', { class: 'dl-name' }, text), hint && el('span', { class: 'dl-hint' }, hint));
  const head = (text) => el('p', { class: 'dl-head' }, text);

  /** The 3D picture: from the angle on screen when the model is, otherwise from the photographs' angle. */
  const still = async () => {
    const view = getView(), [w, h] = getSize() ?? [900, 1200];
    const size = stillSize(w, h, 3);
    return studioStill(d, { view: view ?? 'photo', width: size.width, height: size.height, scale: 1, texSize: 4096 });
  };
  const toBlob = (url) => { const { mime, bytes } = dataUrlBytes(url); return new Blob([bytes], { type: mime }); };

  /**
   * "Download 3D pictures (all angles)": one ZIP of studio stills from every side, close-ups, a contact sheet and a README.
   * The pictures are made one after another; the line under the list says which, and Cancel stops it.
   */
  let packing = null;
  function packItem() {
    const button = el('button', { type: 'button', class: 'dl-item', role: 'menuitem', 'data-act': 'angles-zip' }, el('span', { class: 'dl-name' }, 'Download 3D pictures (all angles)'), el('span', { class: 'dl-hint' }, 'ZIP: front, sides, back, close-ups, contact sheet'));
    const cancel = el('button', { type: 'button', class: 'quiet dl-cancel', 'data-act': 'angles-cancel', hidden: true, onclick: () => packing?.abort() }, 'Cancel');
    button.addEventListener('click', async () => {
      if (packing) return;
      packing = new AbortController();
      const { signal } = packing;
      button.disabled = true; cancel.hidden = false;
      status.classList.remove('form-status--error');
      const say = (text) => { status.textContent = text; };
      say('Preparing…');
      let release = null;
      try {
        const three = await import('../render3d.js');
        let made;
        if (three.support()) {
          release = three.releaseStills;
          made = await anglesPackage(d, { name, signal, onProgress: (i, n, shot) => say(shot ? `Making picture ${i} of ${n}… (${shot.label})` : 'Packing the pictures…'),
            still: (view) => studioStill(d, { view, width: 1500, height: 2000, scale: 1, texSize: 2048 }) });
        } else {
          say('This browser has no 3D, so the drawings are packed instead…');
          made = await drawingsPackage(d, { name, signal, onProgress: (i, n, shot) => say(`This browser has no 3D. Making drawing ${i} of ${n}… (${shot.label})`) });
        }
        if (signal.aborted) throw Object.assign(new Error('Cancelled. Nothing was saved.'), { cancelled: true });
        say('Saving…');
        await saveBlob(made.blob, made.name);
        say(three.support() ? `Saved: ${made.name} (${made.count} pictures, a contact sheet and a list).` : `Saved: ${made.name}. This browser has no 3D, so it holds the drawings (front, back and sides, PNG and SVG).`);
      } catch (err) {
        say(err?.message || 'That did not work. Please try again.');
        if (!err?.cancelled) status.classList.add('form-status--error');
      } finally {
        release?.(); // the pictures' own 3D context and its textures are given back
        packing = null; button.disabled = false; cancel.hidden = true;
      }
    });
    return el('div', { class: 'dl-pack' }, button, cancel);
  }

  function fill() {
    const angle = getAngle ? angleOf(getAngle()) : null;
    const pick = angle ? photoOf(d, watch, angle) : bestPhoto(d, watch);
    const shot = pick?.fresh ? { ...pick, angle: pick.angle ?? angle } : null;
    const mark = el('input', { type: 'checkbox', checked: storage.get(MARK, true), onchange: (e) => storage.set(MARK, e.target.checked) });
    const marked = () => mark.checked;
    const which = face();
    const faceName = { front: 'front', back: 'back', side: 'sides' }[which] ?? 'front';
    list.replaceChildren(
      head('Photo'),
      ...(shot ? [
        item('Download photo', 'PNG, full size', async () => saveBlob(await pictureBlob(shot.url, { mark: marked() }), fileName(name, `photo-${shot.angle}`, 'png')), 'photo-png'),
        item('Download photo, smaller file', 'JPEG, full size', async () => saveBlob(await pictureBlob(shot.url, { mark: marked(), type: 'image/jpeg' }), fileName(name, `photo-${shot.angle}`, 'jpg')), 'photo-jpg'),
        el('label', { class: 'dl-check' }, mark, 'Add a small “Trait” mark in the corner'),
      ] : [el('p', { class: 'dl-none' }, 'No photo of this design yet.', onMakePhoto && el('button', { type: 'button', class: 'quiet', 'data-act': 'to-photo', onclick: () => { close(); onMakePhoto(); } }, 'Make a photo'))]),
      head('Drawing'),
      item(`Download drawing (${faceName})`, 'PNG, 3000 px', async () => saveBlob(await drawingPngBlob(d, { face: which }), fileName(name, `drawing-${which}`, 'png')), 'drawing-png'),
      item(`Download drawing (${faceName})`, 'SVG, any size', async () => saveBlob(await drawingSvgBlob(d, which), fileName(name, `drawing-${which}`, 'svg')), 'drawing-svg'),
      head('3D'),
      packItem(),
      item('Download this view', getView() ? 'One PNG, high resolution, from the angle on screen' : 'One PNG, high resolution, the studio still', async () => { await saveBlob(toBlob(await still()), fileName(name, '3d', 'png')); }, 'still-png'),
      head('Share'),
      item('Share…', shot ? 'the photo' : 'the 3D picture', async () => {
        const blob = shot ? await pictureBlob(shot.url, { mark: marked() }) : toBlob(await still());
        return SAID[await sharePicture(blob, fileName(name, shot ? `photo-${shot.angle}` : '3d', 'png'), name)];
      }, 'share'),
      status,
    );
    status.textContent = '';
  }

  opener.addEventListener('click', () => {
    if (!list.hidden) return close();
    if (!packing) fill(); // a package being made keeps its progress line
    list.hidden = false;
    opener.setAttribute('aria-expanded', 'true');
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', keys, true);
    // keep the list inside the window, whichever edge the button is near
    list.classList.remove('dl-menu--left');
    const r = list.getBoundingClientRect();
    if (r.left < 8) list.classList.add('dl-menu--left');
  });
  return box;
}

// ---------- the dossier's photo section ----------

/**
 * Put the photo section at the end of `container` (the finalise page). Call it again after each redraw.
 * @returns {Element} the section
 */
export function mountPhotoView(container, design, { returnTo = 'studio', name = 'Watch', watch = '' } = {}) {
  const section = el('section', { class: 'photo-view' }, el('h3', { class: 'photo-view-title' }, 'Photo'), photoPanel(design, { name, watch, returnTo, compact: true }));
  container.append(section);
  return section;
}
