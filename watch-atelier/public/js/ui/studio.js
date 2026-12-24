// The design studio: chat with reference photos, three proposals, refine, keep versions.
import { PRESETS, DEFAULT_DESIGN } from '../catalog.js';
import { normalize, autofix } from '../engine.js';
import { renderTop } from '../render.js';
import { buildPrompt, readReply, sketch, alternatives, applyLocks, undoReply, productionRoute, PARTS, LOCKS } from '../designer.js';
import { $, el, svg, storage, statusLine, busyWhile } from './dom.js';
import { session, ready, backend, signIn } from './session.js';
import { preparePhoto, imageFiles, toBlob } from './photos.js';
import { facts, checks, specLine } from './spec.js';

const MAX_PHOTOS = 2;
const PROMPTS = ['A thin rose gold dress watch with a midnight blue dial', 'A rectangular art-deco piece in yellow gold, hand-wound', 'A bronze diver with a green dial for weekends at sea', 'What is a tourbillon?'];
const blankMark = '<svg viewBox="-60 -60 120 120" aria-hidden="true" fill="none" stroke="#c8a96a" stroke-width=".5"><circle r="55"/><circle r="49" stroke-dasharray="1 4"/><circle r="34" opacity=".5"/><path d="M-60 0H60M0 -60V60" opacity=".35"/></svg>';

const fresh = () => ({ log: [], versions: [], at: -1, options: null, suggestions: [], locks: [], reference: null });
export let journey = { ...fresh(), ...storage.get('atelier.journey', {}) };
let pending = []; // photos waiting to be sent
let confirmed = false; // "no logos or copies", asked for each batch of photos
let busy = null;

export function save() {
  if (storage.set('atelier.journey', journey)) return;
  storage.set('atelier.journey', { ...journey, reference: null, log: journey.log.map(({ photos, ...m }) => m) }); // storage full: keep the design
}
export const currentVersion = () => journey.versions[journey.at] ?? null;
const current = () => currentVersion()?.design ?? null;
const say = (who, text, photos, proposed) => { journey.log.push({ who, text, ...(photos?.length && { photos }), ...(proposed && { proposed }) }); journey.log = journey.log.slice(-40); };
/** The conversation as the designer reads it: proposal names lead, so "the second one" has a meaning. */
const conversation = () => journey.log.map(({ who, text, proposed }) => ({ who, text: proposed ? `${proposed}\n${text}` : text }));

/** A new journey clears the conversation; kept versions are never thrown away. */
export function resetJourney() {
  busy?.abort();
  busy = null;
  pending = [];
  journey = { ...fresh(), versions: journey.versions };
  save();
}
/** On sign-out: photos are private, the drawings stay. */
export function forgetPhotos() {
  pending = [];
  journey.reference = null;
  journey.log = journey.log.map(({ photos, ...m }) => m);
  save();
}

export function keep(name, design, saved) {
  const version = { name, design, ...(session.user && { owner: session.user.id }), ...(saved && { saved: { ...saved, at: fingerprint({ name, design }) } }) };
  journey.versions = [...journey.versions.slice(-19), version];
  autoSave(version); // every kept version joins the client's own catalogue
  journey.at = journey.versions.length - 1;
  journey.options = null;
  say('house', `${name} it is. Tell me what to change, reconsider a single detail, or finalise it.`);
  save();
  drawStudio();
}

// ---------- the designer: server, Claude in the page, or the offline sketch ----------
let sample = null;
const sampleReady = window.claude?.use?.('sample').then((fn) => { sample = fn; }).catch(() => {});
const NO_PHOTO = 'Your reference photo is kept and can be shared with your maker.';

async function compose(brief, photos, history, signal) {
  await ready;
  const locks = journey.locks, base = current();
  if (session.api?.ai) {
    const res = await fetch('api/design', {
      method: 'POST', signal, headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ prompt: brief, current: base, history, locks, ...(photos.length && { images: photos.map((p) => p.full) }) }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(data.error || 'The designer could not complete this request.'), { shown: true });
    return data;
  }
  const undone = !photos.length && undoReply(brief, base);
  if (undone) return undone;
  if (sampleReady) await Promise.race([sampleReady, new Promise((r) => setTimeout(r, 4000))]);
  const offline = (why) => {
    const reply = applyLocks(sketch({ brief, current: base, imageCount: photos.length }), base, locks);
    return { ...reply, note: [why, photos.length && NO_PHOTO].filter(Boolean).join(' ') };
  };
  if (!sample) return offline('Offline sketch mode: a simple reader that picks up materials, shapes, colours and styles, and answers common questions.');
  try {
    const sees = photos.length > 0 && Boolean((await sample.limits?.())?.images);
    const prompt = buildPrompt({ brief, current: base, history, locks, imageCount: sees ? photos.length : 0 });
    const reply = await sample.json(prompt, { cache: false, signal, ...(sees && { images: photos.map((p) => toBlob(p.full)) }) });
    const out = applyLocks(readReply(reply, base ?? normalize()), base, locks);
    return photos.length && !sees ? { ...out, note: `Photos cannot be read in this view. ${NO_PHOTO}` } : out;
  } catch (e) {
    if (e.code === 'cancelled' || e.name === 'AbortError') throw e;
    if (['not_granted', 'sampling_disabled', 'not_declared', 'capability_disabled', 'capability_removed'].includes(e.code)) sample = null;
    return offline(`${e.code === 'rate_limited' ? 'Claude is at its usage limit' : 'Claude is unavailable'}, so these come from the simple offline sketch reader.`);
  }
}

/** An answer to a question carries no options: whatever is on the canvas stays. */
function present(reply) {
  if (reply.options.length) journey.options = reply.options;
  journey.suggestions = reply.suggestions ?? [];
  const proposed = reply.options.length && `Proposals shown: ${reply.options.map((o, i) => `${i + 1}. ${o.name}`).join(', ')}.`;
  say('house', [reply.message, reply.note].filter(Boolean).join('\n\n'), null, proposed);
}

async function ask(brief, photos = []) {
  if (busy) return;
  const mine = (busy = new AbortController());
  if (photos.length) journey.reference = photos[0].full;
  const history = conversation(); // before the latest words, which travel separately
  say('me', brief, photos.map((p) => p.thumb));
  save();
  drawStudio();
  try {
    const reply = await compose(brief, photos, history, mine.signal);
    if (busy !== mine) return; // the client started over while we were drawing
    present(reply);
  } catch (e) {
    if (busy !== mine) return;
    const stopped = e.code === 'cancelled' || e.name === 'AbortError';
    say('house', stopped ? 'Stopped. Tell me when you are ready.' : `${e.shown ? e.message : 'I could not complete that.'} Your design is untouched; please try again.`);
    if (photos.length && !pending.length) pending = photos;
  }
  busy = null;
  save();
  drawStudio();
}

// ---------- saving to an account ----------
const queue = new WeakMap(); // one save at a time per version, so it is never created twice
const fingerprint = (d) => `${d.name}\n${JSON.stringify(normalize(d.design))}`;
const isSaved = (version) => version.saved?.by === session.user?.id && version.saved.at === fingerprint(version);

export function saveDesign(version) {
  const user = session.user?.id;
  const run = (queue.get(version) ?? Promise.resolve()).catch(() => {}).then(() => store(version, user));
  queue.set(version, run);
  return run;
}

async function store(version, user) {
  const api = await backend();
  if (!user || session.user?.id !== user || isSaved(version)) return; // signed out meanwhile, or nothing new
  const at = fingerprint(version);
  const body = { name: version.name, design: version.design };
  let id = version.saved?.by === user ? version.saved.id : undefined;
  // The same drawing kept twice (a signature, say) is one catalogue entry.
  if (!id) id = (await api.designs.list()).find((item) => fingerprint(item) === at)?.id;
  if (!id || version.saved) {
    let out;
    try { out = await api.designs.save({ ...(id && { id }), ...body }); } catch (e) {
      if (!id) throw e;
      out = await api.designs.save(body); // the saved copy was removed elsewhere
    }
    id = out?.id ?? id;
  }
  version.owner = user;
  version.saved = { id, by: user, at };
  save();
}

export function autoSave(version) {
  if (session.user?.role !== 'client') return;
  saveDesign(version).catch((e) => console.error('Not saved yet:', e.message)); // the button and My designs try again
}

/** Versions this browser holds that never reached the account, say kept before signing in. Another person's are left alone. */
export async function syncDesigns() {
  const mine = journey.versions.filter((v) => !v.saved && (!v.owner || v.owner === session.user?.id));
  for (const version of mine) await saveDesign(version);
}

export function saveButton(version, returnTo) {
  if (session.user?.role === 'maker') return null;
  const status = statusLine();
  const row = el('div', { class: 'save-row' });
  const done = () => row.replaceChildren(el('a', { class: 'save-done', href: '#designs' }, '✓ In My designs'));
  const button = el('button', {
    type: 'button', class: 'btn small save-design', onclick: () => {
      if (!session.user) return signIn(returnTo);
      busyWhile(button, status, async () => { await saveDesign(version); done(); });
    },
  }, session.user ? 'Save to my designs' : 'Sign in to save');
  row.append(button, status);
  if (session.user && isSaved(version)) done();
  else if (session.user && queue.has(version)) queue.get(version).then(() => { if (isSaved(version)) done(); }, (e) => { status.textContent = e.message; status.classList.add('form-status--error'); });
  return row;
}

// ---------- drawing ----------
function proposals() {
  return el('div', {},
    el('div', { class: 'head' }, el('h2', {}, 'Choose a direction'), current() && el('button', { class: 'quiet', onclick: () => { journey.options = null; save(); drawStudio(); } }, 'Keep what I had')),
    el('div', { class: 'proposals' }, journey.options.map((o) => el('article', { class: 'proposal' },
      svg(renderTop(o.design)), el('h3', {}, o.name), el('p', {}, o.story), el('p', { class: 'spec-line' }, specLine(o.design)),
      el('p', { class: 'route' }, productionRoute(o.design).name),
      o.adjusted?.length > 0 && el('details', { class: 'adjusted' }, el('summary', {}, 'Adjusted to be buildable'), o.adjusted.map((t) => el('p', {}, t))),
      el('button', { class: 'btn small', onclick: () => keep(o.name, o.design) }, 'Continue with this')))));
}

let locksOpen = false; // the redraw after ticking a box must not fold the list away

/** The controls under the watch, each under a plain heading that says what pressing it does. */
const refine = (title, help, ...body) => el('section', { class: 'refine' }, el('h3', {}, title), el('p', { class: 'refine-help' }, help), body);

function piece() {
  const version = currentVersion(), d = version.design;
  const reconsider = (part) => { present(applyLocks(alternatives(part, d), d, journey.locks)); save(); drawStudio(); };
  const lock = (part) => {
    journey.locks = journey.locks.includes(part) ? journey.locks.filter((l) => l !== part) : [...journey.locks, part];
    save();
    const top = $('canvas').scrollTop;
    drawStudio();
    $('canvas').scrollTop = top;
  };
  const kept = journey.locks.length;
  return el('div', {},
    el('div', { class: 'head' }, el('div', {}, el('p', { class: 'eyebrow' }, `Version ${journey.at + 1}`), el('h2', {}, version.name)),
      el('div', { class: 'head-actions' }, saveButton(version, 'studio'), el('a', { class: 'btn gold', href: '#dossier' }, 'Finalise'))),
    el('div', { class: 'piece' }, svg(renderTop(d), 'portrait'), el('div', {}, facts(d), checks(d, (next) => keep(version.name, next)))),
    refine('Change one part', kept ? 'Pick a part to see three other choices for it. Greyed parts are the ones you are keeping.' : 'Pick a part to see three other choices for it.',
      el('div', { class: 'chips' }, Object.keys(PARTS).map((p) => el('button', { type: 'button', class: 'chip', disabled: journey.locks.includes(p), onclick: () => reconsider(p) }, p)))),
    refine('Or see new ideas for the whole watch', 'Three new drawings to choose from. This one is not lost.',
      el('div', { class: 'refine-actions' },
        el('button', { type: 'button', class: 'btn small', onclick: () => ask('Three subtle variations of this watch, keeping its character.') }, 'Three similar'),
        el('button', { type: 'button', class: 'btn small', onclick: () => ask('A bolder, more daring take on this watch.') }, 'Three bolder'))),
    el('details', { class: 'refine keep-parts', open: locksOpen, ontoggle: (e) => { locksOpen = e.target.open; } },
      el('summary', {}, kept ? `Keep a part from ever changing (${kept} kept)` : 'Keep a part from ever changing'),
      el('p', { class: 'refine-help' }, 'Tick what you love. New ideas will leave it exactly as it is.'),
      el('div', { class: 'keep-list' }, Object.keys(LOCKS).map((p) => el('label', { class: 'check' },
        el('input', { type: 'checkbox', 'data-part': p, checked: journey.locks.includes(p), onchange: () => lock(p) }), p)))),
    journey.versions.length > 1 && refine('Go back to an earlier one', 'Newest first. Tap a drawing to show it.',
      el('div', { class: 'versions' }, journey.versions.map((v, i) =>
        el('button', { type: 'button', 'aria-label': `Version ${i + 1}: ${v.name}${i === journey.at ? ', showing now' : ''}`, 'aria-pressed': String(i === journey.at), onclick: () => { journey.at = i; save(); drawStudio(); } },
          svg(renderTop(v.design, { crop: true })), el('span', {}, i === journey.at ? 'Showing now' : `Version ${i + 1}`))).reverse())));
}

function drawPhotos(message = '') {
  if (!pending.length) confirmed = false;
  $('photo-confirm').hidden = !pending.length;
  $('photo-ok').checked = confirmed;
  $('photo-preview').replaceChildren(...pending.map((p, i) => el('figure', { class: 'photo-thumb' },
    el('img', { src: p.thumb, alt: p.name, width: 72 }),
    el('button', { type: 'button', class: 'photo-remove', 'aria-label': `Remove photo ${i + 1}`, onclick: () => { pending = pending.filter((x) => x !== p); drawPhotos(); } }, '×'))));
  $('photo-preview').hidden = !pending.length;
  $('photo-status').textContent = message || (pending.length ? 'Photos are inspiration only; other houses’ logos and signature designs are never copied.' : '');
  $('attach').disabled = pending.length >= MAX_PHOTOS;
}

async function addPhotos(files) {
  const images = imageFiles(files);
  if (!images.length) return drawPhotos('Please use a JPEG, PNG, WebP or GIF photo.');
  let message = '';
  drawPhotos('Preparing your photo…');
  for (const file of images) {
    if (pending.length >= MAX_PHOTOS) { message = `Up to ${MAX_PHOTOS} photos per message.`; break; }
    try {
      const photo = await preparePhoto(file);
      if (pending.length < MAX_PHOTOS) pending.push(photo);
    } catch (e) { message = e.message; }
  }
  drawPhotos(message);
}

export function drawStudio() {
  $('log').replaceChildren(...(journey.log.length ? journey.log : [{ who: 'house', text: 'Welcome. Tell me about the watch you have in mind: how it should feel, when you will wear it, a metal, a colour, a memory. You may attach a photo for inspiration.' }])
    .map((m) => el('div', { class: `say ${m.who}` }, m.photos?.length && el('div', { class: 'say-photos' }, m.photos.map((src) => el('img', { src, alt: 'Attached reference photo', width: 72 }))), m.text)),
    ...(busy ? [el('div', { class: 'say house say--pending', role: 'status' }, 'Considering your words…')] : []));
  $('log').scrollTop = $('log').scrollHeight;

  const chips = busy ? [] : journey.suggestions.length ? journey.suggestions : current() ? ['Make the case slimmer', 'A warmer metal', 'Something more vintage'] : PROMPTS;
  $('suggestions').replaceChildren(...chips.map((t) => el('button', { class: 'chip', type: 'button', onclick: () => ask(t) }, t)));
  $('send').disabled = Boolean(busy);
  $('stop').hidden = !busy;
  drawPhotos();

  let body;
  if (busy) body = el('div', { class: 'blank thinking', role: 'status' }, svg(blankMark), el('p', {}, 'At the drawing board…'));
  else if (journey.options) body = proposals();
  else if (current()) body = piece();
  else body = el('div', { class: 'blank' }, svg(blankMark), el('p', {}, 'A blank page. Your first words draw the first lines.'),
    journey.versions.length > 0 && el('button', { class: 'quiet', onclick: () => { journey.at = journey.versions.length - 1; save(); drawStudio(); } }, 'Return to your last design'));
  $('canvas').replaceChildren(body);
  $('canvas').scrollTop = 0;
}

/** Wire the static studio and home markup once. */
export function initStudio() {
  const open = () => { if (location.hash === '#studio') drawStudio(); else location.hash = 'studio'; };
  $('blank').addEventListener('click', () => { resetJourney(); open(); });
  $('to-signatures').addEventListener('click', (e) => { e.preventDefault(); $('signatures').scrollIntoView({ behavior: 'smooth' }); });
  $('templates').replaceChildren(...Object.values(PRESETS).map((p) => {
    const design = autofix({ ...DEFAULT_DESIGN, ...p.patch }).design;
    return el('button', { class: 'tile', onclick: () => { resetJourney(); keep(p.label, design); open(); } }, svg(renderTop(design)), el('strong', {}, p.label), el('span', {}, p.line));
  }));
  $('restart').addEventListener('click', () => { resetJourney(); drawStudio(); });
  $('stop').addEventListener('click', () => busy?.abort());
  $('brief-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const photos = pending;
    const brief = $('brief').value.trim() || (photos.length ? 'Take inspiration from this photo.' : '');
    if (!brief || busy) return;
    if (photos.length && !confirmed) return drawPhotos('Please confirm “no logos or copies” before sending a photo.');
    $('brief').value = '';
    pending = [];
    ask(brief, photos);
  });
  $('brief').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('brief-form').requestSubmit(); } });

  $('photo-ok').addEventListener('change', (e) => { confirmed = e.target.checked; drawPhotos(); });
  $('attach').addEventListener('click', () => $('photo-input').click());
  $('photo-input').addEventListener('change', async (e) => { await addPhotos(e.target.files); e.target.value = ''; });

  const zone = $('view-studio');
  const hasFiles = (e) => [...(e.dataTransfer?.types ?? [])].includes('Files');
  zone.addEventListener('dragover', (e) => { if (hasFiles(e)) { e.preventDefault(); zone.classList.add('studio--dragging'); } });
  zone.addEventListener('dragleave', (e) => { if (!zone.contains(e.relatedTarget)) zone.classList.remove('studio--dragging'); });
  zone.addEventListener('drop', (e) => { if (hasFiles(e)) { e.preventDefault(); zone.classList.remove('studio--dragging'); addPhotos(e.dataTransfer.files); } });
  // A file dropped beside the studio must not navigate the page away.
  for (const type of ['dragover', 'drop']) addEventListener(type, (e) => { if (hasFiles(e)) e.preventDefault(); });
  document.addEventListener('paste', (e) => {
    if (zone.hidden) return;
    const files = imageFiles(e.clipboardData?.files);
    if (files.length) { e.preventDefault(); addPhotos(files); }
  });
}
