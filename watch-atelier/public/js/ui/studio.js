// The design studio: a conversation that changes the watch on screen, with other ideas at the side.
import { PRESETS, DEFAULT_DESIGN, CASE_MATERIALS, OPTIONS } from '../catalog.js';
import { normalize, autofix } from '../engine.js';
import { renderTop } from '../render.js';
import { buildPrompt, readReply, sketch, alternatives, applyLocks, undoReply, PARTS, LOCKS } from '../designer.js';
import { MOODS, INSPIRATION, inspirationDesign, filterInspiration } from '../inspiration.js';
import { $, el, svg, storage, statusLine, busyWhile, pageHead, titled, swatch, swatchRow } from './dom.js';
import { session, ready, backend, signIn } from './session.js';
import { preparePhoto, isPhoto, toBlob, PHOTO_TYPES } from './photos.js';
import { facts, checks, specLine, colourName } from './spec.js';
import { mountPhotoView } from './photoview.js';
import { zoomView, zoomState, resetZoom, refreshFull, closeFull } from './zoom.js';

const MAX_PHOTOS = 2;
const MAX_VERSIONS = 20;
const PROMPTS = ['A thin rose gold dress watch with a midnight blue dial', 'A skeleton watch with gilt bridges and blued hands', 'A bronze diver with a green dial for weekends at sea', 'What is a tourbillon?'];
const NEXT = ['Make the case slimmer', 'A warmer metal', 'Something more vintage'];
const blankMark = '<svg viewBox="-60 -60 120 120" aria-hidden="true" fill="none" stroke="currentColor" stroke-width=".5"><circle r="55"/><circle r="49" stroke-dasharray="1 4"/><circle r="34" opacity=".5"/><path d="M-60 0H60M0 -60V60" opacity=".35"/></svg>';
/** A small picture of a design, for every grid and list. */
const thumb = (design) => svg(renderTop(design, { crop: true, detail: 'thumb' }));

const fresh = () => ({ log: [], versions: [], at: -1, ideas: null, trail: [], suggestions: [], locks: [], reference: null });
const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
/** Journeys stored by earlier editions: proposals become ideas, every version gets an id. */
function upgrade(stored) {
  const { options, ...rest } = stored ?? {};
  const out = { ...fresh(), ...rest };
  if (!Array.isArray(out.versions)) out.versions = [];
  if (!Array.isArray(out.log)) out.log = [];
  if (!Array.isArray(out.trail)) out.trail = [];
  if (!Array.isArray(out.locks)) out.locks = [];
  if (!Array.isArray(out.suggestions)) out.suggestions = [];
  for (const v of out.versions) v.id ??= newId();
  if (!Array.isArray(out.ideas)) out.ideas = Array.isArray(options) && options.length ? options : null;
  if (!(out.at >= -1 && out.at < out.versions.length)) out.at = out.versions.length - 1;
  return out;
}
export let journey = upgrade(storage.get('atelier.journey', {}));
let pending = []; // photos waiting to be sent
let noted = ['', '']; // the last thing said about photos, kept until the next photo action
let confirmed = false; // "no logos or copies", asked for each batch of photos
let busy = null;

export function save() {
  if (storage.set('atelier.journey', journey)) return;
  storage.set('atelier.journey', { ...journey, reference: null, log: journey.log.map(({ photos, ...m }) => m) }); // storage full: keep the design
}
export const currentVersion = () => journey.versions[journey.at] ?? null;
const current = () => currentVersion()?.design ?? null;
const same = (a, b) => Boolean(a && b) && JSON.stringify(normalize(a)) === JSON.stringify(normalize(b));

/** One line of the conversation. `extra`: photos, proposed (for the designer only), feasibility, note, signin. */
function say(who, text, extra = {}) {
  const kept = Object.fromEntries(Object.entries(extra).filter(([, v]) => (Array.isArray(v) ? v.length : v)));
  journey.log.push({ who, text, ...kept });
  journey.log = journey.log.slice(-40);
}
/** The conversation as the designer reads it: idea names lead, so "the second one" has a meaning. */
const conversation = () => journey.log.map(({ who, text, proposed }) => ({ who, text: proposed ? `${proposed}\n${text}` : text }));

/** A new journey clears the conversation; kept versions are never thrown away. */
export function resetJourney() {
  busy?.abort();
  busy = null;
  pending = [];
  noted = ['', ''];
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

// ---------- versions: every watch that was on screen, and the way back ----------
/** Show the version at `index`; the one it replaces can be brought back with Undo. */
function goTo(index) {
  const from = currentVersion();
  if (from && index !== journey.at) journey.trail = [...journey.trail.filter((id) => id !== from.id), from.id].slice(-MAX_VERSIONS);
  journey.at = index;
}
function addVersion(version) {
  const from = currentVersion();
  journey.versions = [...journey.versions.slice(-(MAX_VERSIONS - 1)), { id: newId(), ...(session.user && { owner: session.user.id }), ...version }];
  journey.at = from ? journey.versions.indexOf(from) : -1; // the list may have shifted
  goTo(journey.versions.length - 1);
  autoSave(currentVersion()); // every version joins the client's own catalogue
}
/** Put an idea on the screen as a version (the same drawing is never listed twice). */
function show(idea) {
  const at = journey.versions.findIndex((v) => same(v.design, idea.design));
  if (at >= 0) goTo(at);
  else {
    const { design, concept, why, adjusted, changes, applied } = idea;
    addVersion({ name: idea.watch ?? idea.name, design, ...(concept && { concept }), ...(why?.length && { why }), ...(adjusted?.length && { adjusted }), ...(changes?.length && { changes }), ...(applied && { applied }) });
  }
}
const undoTarget = () => journey.trail.findLast((id) => id !== currentVersion()?.id && journey.versions.some((v) => v.id === id));
/** Back to the watch that was on screen before the last change. */
function undo() {
  const id = undoTarget();
  if (!id) return false;
  journey.trail = journey.trail.slice(0, journey.trail.lastIndexOf(id));
  journey.at = journey.versions.findIndex((v) => v.id === id);
  return true;
}

/** Start from a finished design: a signature, an inspiration, or one of the client's own. */
export function keep(name, design, saved, concept) {
  addVersion({ name, design, ...(concept && { concept }), ...(saved && { saved: { ...saved, at: fingerprint({ name, design }) } }) });
  journey.ideas = null;
  say('house', `${name} is on the page. Tell me what to change, as plainly as you like: “make it thinner”, “a green dial”, “show the movement”. The watch changes as we talk.`);
  save();
  drawStudio();
}

// ---------- the designer: server, Claude in the page, or the offline sketch ----------
let sample = null;
const sampleReady = window.claude?.use?.('sample').then((fn) => { sample = fn; }).catch(() => {});
const NO_PHOTO = 'Your reference photo is kept and can be shared with your maker.';
const OFFLINE = 'Offline sketch mode: a simple reader that picks up materials, shapes, colours and styles, and answers common questions.';
const SIGNED_OUT = 'Sign in to design with Claude. Until then a simple offline reader answers: it picks up materials, shapes, colours and styles, and cannot see photos.';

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
    if (!Array.isArray(data.options)) throw new Error('unreadable reply');
    return data;
  }
  if (sampleReady) await Promise.race([sampleReady, new Promise((r) => setTimeout(r, 4000))]);
  const offline = (why, signin) => {
    const reply = applyLocks(sketch({ brief, current: base, imageCount: photos.length, locks }), base, locks);
    return { ...reply, note: [why, photos.length && NO_PHOTO].filter(Boolean).join(' '), signin };
  };
  if (!sample) {
    // The server has Claude, but only for people who are signed in.
    const signedOut = Boolean(session.api?.serverAi) && !session.user;
    return offline(signedOut ? SIGNED_OUT : OFFLINE, signedOut);
  }
  try {
    const sees = photos.length > 0 && Boolean((await sample.limits?.())?.images);
    const prompt = buildPrompt({ brief, current: base, history, locks, imageCount: sees ? photos.length : 0 });
    const reply = await sample.json(prompt, { cache: false, signal, ...(sees && { images: photos.map((p) => toBlob(p.full)) }) });
    const out = applyLocks(readReply(reply, base ?? normalize()), base, locks);
    return photos.length && !sees ? { ...out, note: `Photos cannot be read in this view. ${NO_PHOTO}` } : out;
  } catch (e) {
    if (e.code === 'cancelled' || e.name === 'AbortError') throw e;
    if (['not_granted', 'sampling_disabled', 'not_declared', 'capability_disabled', 'capability_removed'].includes(e.code)) sample = null;
    return offline(`${e.code === 'rate_limited' ? 'Claude is at its usage limit' : 'Claude is unavailable'}, so this comes from the simple offline sketch reader.`);
  }
}

const list = (value, max) => (Array.isArray(value) ? value : []).filter((t) => typeof t === 'string' && t.trim()).slice(0, max);
const changesOf = (o) => (Array.isArray(o.changes) ? o.changes : []).filter((c) => c && typeof c === 'object').slice(0, 16)
  .map((c) => ({ label: String(c.label ?? ''), from: String(c.from ?? ''), to: String(c.to ?? ''), why: String(c.why ?? ''), asked: Boolean(c.asked) }));
const verdictsOf = (reply) => (Array.isArray(reply.feasibility) ? reply.feasibility : []).filter((f) => f && typeof f === 'object').slice(0, 8)
  .map((f) => ({ asked: String(f.asked ?? ''), verdict: String(f.verdict ?? ''), why: String(f.why ?? ''), instead: String(f.instead ?? '') }));

/**
 * A reply changes the watch at once: its first idea goes on screen (when the designer revised the client's own watch,
 * `inPlace`, that is their watch with the change made) and the others wait at the side.
 * An answer to a question carries no ideas, and the watch stays as it is.
 */
function present(reply, { fresh = false, part = false } = {}) {
  const revised = reply.inPlace === true && currentVersion();
  const applied = revised && typeof reply.applied === 'string' ? reply.applied.trim() : '';
  const ideas = (Array.isArray(reply.options) ? reply.options : []).filter((o) => o?.design).slice(0, 3).map((o, i) => ({
    name: String(o.name || `Idea ${i + 1}`), story: String(o.story ?? ''), concept: String(o.concept || o.story || ''),
    why: list(o.why, 5), adjusted: list(o.adjusted, 6), changes: changesOf(o), design: normalize(o.design),
    ...(i === 0 && applied && { applied }),
  })).filter((o, i, all) => all.findIndex((x) => same(x.design, o.design)) === i); // the same drawing twice is one idea
  // Their own watch keeps its name when only a detail changed.
  if (revised && ideas[0]) ideas[0].name = revised.name;
  if (part && currentVersion()) for (const idea of ideas) idea.watch = currentVersion().name;
  journey.suggestions = list(reply.suggestions, 3);
  // Asked for new ideas, the client must see one: an idea that repeats the watch already on screen is passed over.
  const differs = ideas.findIndex((o) => !same(o.design, current()));
  const chosen = (fresh || !revised) && differs > 0 ? differs : 0;
  const proposed = ideas.length && `Ideas drawn: ${ideas.map((o, i) => `${i + 1}. ${o.name}`).join(', ')}. The watch on screen is now ${chosen + 1}${ideas.length > 1 ? '; the others wait at the side' : ''}.`;
  say('house', String(reply.message ?? ''), { proposed, applied, feasibility: verdictsOf(reply), note: reply.note, signin: reply.signin });
  if (!ideas.length) return;
  journey.ideas = ideas;
  show(ideas[chosen]);
}

/** "undo" typed into the chat does what the Undo button does. */
function typedUndo(brief) {
  if (!undoReply(brief, current())) return false;
  say('me', brief);
  if (/start (over|again)|reset/i.test(brief)) say('house', 'To clear the page, press “Start over” under the message box. Your earlier versions are kept.');
  else if (undo()) say('house', `Done. ${currentVersion().name} is back on screen.`);
  else say('house', current() ? 'There is nothing to undo yet: this is the first watch on the page.' : 'There is no watch on the page yet. Tell me about the one you have in mind.');
  save();
  drawStudio();
  return true;
}

async function ask(brief, photos = [], options = {}) {
  if (busy) return;
  if (!photos.length && typedUndo(brief)) return;
  const mine = (busy = new AbortController());
  if (photos.length) journey.reference = photos[0].full;
  const history = conversation(); // before the latest words, which travel separately
  say('me', brief, { photos: photos.map((p) => p.thumb) });
  save();
  drawStudio();
  try {
    const reply = await compose(brief, photos, history, mine.signal);
    if (busy !== mine) return; // the client started over while we were drawing
    present(reply, options);
  } catch (e) {
    if (busy !== mine) return;
    const stopped = e.code === 'cancelled' || e.name === 'AbortError';
    say('house', stopped ? 'Stopped. Your watch is as it was. Tell me when you are ready.' : `${e.shown ? String(e.message).replace(/([^.!?])$/, '$1.') : 'I could not complete that.'} Your design is untouched; please try again.`);
    if (photos.length && !pending.length) { pending = photos; confirmed = true; }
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

// ---------- the watch on the page ----------
const VERDICTS = {
  'not possible': ['no', 'Cannot be built'],
  'custom work': ['custom', 'Custom work for your watchmaker'],
  'possible with changes': ['changed', 'Possible, with a change'],
};
/** What was asked and what physics allows, each with its reason and the closest version that works. */
function verdicts(items) {
  return el('ul', { class: 'verdicts' }, items.map((f) => {
    const [kind, label] = VERDICTS[f.verdict] ?? ['changed', f.verdict || 'Note'];
    return el('li', { class: `verdict verdict--${kind}` },
      el('span', { class: 'verdict-label' }, label), el('strong', {}, f.asked),
      f.why && el('p', {}, f.why),
      f.instead && el('p', { class: 'verdict-instead' }, kind === 'custom' ? f.instead : `Closest that works: ${f.instead}`));
  }));
}

/** The controls under the watch, each under a plain heading that says what pressing it does. */
const refine = (title, help, ...body) => el('section', { class: 'refine' }, el('h3', {}, title), el('p', { class: 'refine-help' }, help), body);

const stageZoom = zoomState(); // how far into the drawing the client is; kept while the watch changes, so a detail can be watched changing
let viewer = null; // the mounted 3D watch: { api, node, design }
let mounting = 0;
function dropViewer() {
  mounting += 1;
  try { viewer?.api.dispose(); } catch { /* already gone */ }
  viewer?.node.remove();
  viewer = null;
}
/** Leaving the studio frees the 3D view. */
export function leaveStudio() { dropViewer(); closeFull('studio'); }

/** The large watch, as the front drawing or a 3D model to turn. The choice is remembered. */
function watchView(d) {
  const wants3d = storage.get('atelier.view3d', false) === true;
  const box = el('div', { class: 'viewer' });
  const hint = el('p', { class: 'view-hint', role: 'status' });
  const drawing = () => svg(renderTop(d), 'portrait');
  const pick = (on) => { if (on !== wants3d) { storage.set('atelier.view3d', on); drawStudio(); } };
  const tab = (label, on, title) => el('button', { type: 'button', class: 'chip view-tab', 'aria-pressed': String(wants3d === on), title, onclick: () => pick(on) }, label);

  // The front drawing can be zoomed deep: it is vector, so it stays sharp. The 3D view keeps its own wheel, pinch and drag.
  const zoomable = () => zoomView(drawing(), { state: stageZoom, label: 'The front drawing of your watch', key: 'studio', again: drawing });
  const HINT_FRONT = 'The front drawing, to scale. Click the watch, then scroll to zoom in up to 12×; drag to move, double-click for a close look.';
  const HINT_3D = 'Drag to turn the watch. Scroll or pinch to zoom, double-click to reset.';
  if (!wants3d) {
    dropViewer();
    box.append(zoomable());
    refreshFull('studio', drawing);
    hint.textContent = HINT_FRONT;
  } else if (viewer) {
    closeFull('studio');
    if (!same(viewer.design, d)) { viewer.api.update(d); viewer.design = d; }
    box.append(viewer.node);
    hint.textContent = HINT_3D;
  } else {
    closeFull('studio');
    box.append(drawing()); // the drawing stays until the model is ready, and if it never is
    hint.textContent = 'Building the 3D view…';
    const mine = ++mounting;
    const fallBack = () => { if (mine === mounting) hint.textContent = 'The 3D view is not available in this browser, so this is the front drawing.'; };
    import('../render3d.js').then(({ mountWatch, support }) => {
      if (mine !== mounting || !box.isConnected) return;
      if (!support()) return fallBack();
      const node = el('div', { class: 'stage3d' });
      box.replaceChildren(node);
      viewer = { api: mountWatch(node, d), node, design: d };
      hint.textContent = HINT_3D;
    }).catch((e) => { console.error('3D view:', e); if (mine === mounting && box.isConnected) box.replaceChildren(drawing()); fallBack(); });
  }
  if (busy) box.append(el('p', { class: 'working', role: 'status' }, 'At the drawing board…'));
  return el('div', { class: 'stage' },
    el('div', { class: 'view-switch', role: 'group', 'aria-label': 'How the watch is shown' },
      tab('Front view', false, 'The flat front drawing, to scale'), tab('3D view', true, 'A model you can turn and zoom')),
    box, hint);
}

/** The other ideas from the last reply, beside the watch. Tapping one puts it on screen; Undo brings the last one back. */
function ideasColumn() {
  const ideas = journey.ideas ?? [];
  const others = ideas.filter((o) => !same(o.design, current()));
  return el('aside', { class: `ideas${ideas.length ? '' : ' ideas--empty'}`, 'aria-label': 'Other ideas' },
    el('h3', {}, 'Other ideas'),
    el('p', { class: 'refine-help' }, !ideas.length ? 'Optional. When you ask for a change, other ways to do it appear here to try.'
      : others.length ? 'Optional. Tap one to try it on the big watch. Undo brings this one back.' : 'This is the only idea for that request.'),
    ideas.map((o) => {
      const on = same(o.design, current());
      return el('button', { type: 'button', class: 'idea', 'aria-pressed': String(on), title: o.concept || o.story, onclick: () => { if (!on) { show(o); save(); drawStudio(); } } },
        thumb(o.design), el('span', { class: 'idea-text' }, el('strong', {}, o.name), o.story && el('span', { class: 'idea-story' }, o.story), el('span', { class: 'idea-state' }, on ? 'On screen' : 'Tap to try')));
    }));
}

// ---------- one part, changed directly ----------
// The colours and metals offered as round swatches. Each row belongs to one lockable part and sets one key of the design.
const HAND_TONES = { silver: '#dfe2e8', gold: '#d9b565', black: '#1d1d22', blued: '#27479c', white: '#f4f2ea' }; // as drawn by render.js
const DIAL_COLOURS = ['#101114', '#f3efe4', '#1c3a63', '#20452f', '#6e1f28', '#c98d6b', '#8a8d91', '#e9c46a', '#7fb7b2', '#ffffff'];
const STRAP_COLOURS = ['#1b1b1d', '#5a3a26', '#9a6b43', '#1f3150', '#2f4a35', '#6b2430', '#b9b2a3'];
const METAL_BANDS = ['bracelet', 'milanese']; // these take the colour of the case, not a dye
const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const PICKERS = [
  { part: 'Metal', label: 'Case metal', key: 'caseMaterial', options: () => Object.entries(CASE_MATERIALS).map(([value, m]) => ({ value, color: m.color, name: m.name })) },
  { part: 'Dial', label: 'Dial colour', key: 'dialColor', options: () => DIAL_COLOURS.map((value) => ({ value, color: value, name: cap(colourName(value)) })) },
  { part: 'Hands', label: 'Hands', key: 'handColor', options: () => Object.entries(OPTIONS.handColor).map(([value, name]) => ({ value, color: HAND_TONES[value], name })) },
  { part: 'Strap', label: 'Strap colour', key: 'strapColor', when: (d) => !METAL_BANDS.includes(d.strap), options: () => STRAP_COLOURS.map((value) => ({ value, color: value, name: cap(colourName(value)) })) },
];

/**
 * Apply one direct change to one part of the watch on screen: THE single place such a change goes through.
 * `patch` is the design keys to set (e.g. { strapColor: '#6b2430' }); `what` names it for the conversation ("Strap colour: oxblood").
 * The result is made buildable, becomes a new version (so Undo brings the earlier watch back) and is drawn at once.
 * @returns {boolean} whether the watch changed
 */
export function applyPart(patch, what) {
  const version = currentVersion();
  if (!version || busy) return false;
  const fixed = autofix({ ...version.design, ...patch });
  const refused = Object.keys(patch).filter((k) => fixed.design[k] !== normalize({ ...version.design, ...patch })[k]);
  const moved = fixed.applied.map((a) => a.message);
  if (same(fixed.design, version.design)) {
    if (refused.length) { say('house', `${what} cannot be built on this watch as it stands. ${moved.join(' ')}`.trim()); save(); drawStudio(); }
    return false;
  }
  addVersion({ name: version.name, design: fixed.design, applied: what, ...(moved.length && { adjusted: moved }) });
  say('house', `${what}. ${moved.length ? `To keep it buildable: ${moved.join(' ')} ` : ''}Undo brings the earlier watch back.`, { applied: what });
  save();
  drawStudio();
  return true;
}

/** Round swatches for every colour and metal that can be chosen directly. A kept (locked) part shows its swatches greyed. */
function colourPickers(d) {
  return PICKERS.filter((p) => !p.when || p.when(d)).map((p) => {
    const locked = journey.locks.includes(p.part);
    return swatchRow(locked ? `${p.label} (kept)` : p.label, p.options().map((o) => swatch({
      color: o.color, name: o.name, on: String(d[p.key]).toLowerCase() === String(o.value).toLowerCase(), disabled: locked,
      title: locked ? `You are keeping the ${p.part.toLowerCase()}. Untick it below to change it.` : `${p.label}: ${o.name}`,
      onclick: () => applyPart({ [p.key]: o.value }, `${p.label}: ${o.name.toLowerCase()}`),
    })));
  });
}

let locksOpen = false; // the redraw after ticking a box must not fold the list away

function piece() {
  const version = currentVersion(), d = version.design;
  const revise = (name, next, line) => { addVersion({ name, design: next }); say('house', line); save(); drawStudio(); };
  const reconsider = (part) => {
    say('me', `Show me other choices for the ${part.toLowerCase()}.`);
    present(applyLocks(alternatives(part, d), d, journey.locks), { part: true });
    save();
    drawStudio();
  };
  const lock = (part) => {
    journey.locks = journey.locks.includes(part) ? journey.locks.filter((l) => l !== part) : [...journey.locks, part];
    save();
    drawStudio();
  };
  const kept = journey.locks.length;
  const canUndo = Boolean(undoTarget());
  const changes = (version.changes ?? []).filter((c) => c.label);
  const asked = changes.filter((c) => c.asked), moved = changes.filter((c) => !c.asked);
  const changeList = (items) => el('ul', {}, items.map((c) => el('li', {}, el('strong', {}, c.label), `: ${c.from} → ${c.to}`, c.why && el('span', { class: 'about-reason' }, ` ${c.why}`))));
  const photo = el('div', { class: 'photo-slot' });
  mountPhotoView(photo, d, { returnTo: 'studio' });

  return el('div', { class: 'bench', inert: Boolean(busy), 'aria-busy': String(Boolean(busy)) },
    el('div', { class: 'head' },
      el('div', { class: 'head-title' }, el('p', { class: 'eyebrow' }, `Version ${journey.at + 1} of ${journey.versions.length}`), el('h2', {}, titled(version.name))),
      el('div', { class: 'head-actions' },
        el('button', { type: 'button', class: 'btn small', id: 'undo', disabled: !canUndo, title: canUndo ? 'Bring back the watch you had before the last change' : 'Nothing to undo yet', onclick: () => { if (undo()) { save(); drawStudio(); } } }, '↶ Undo'),
        saveButton(version, 'studio'),
        el('a', { class: 'btn small primary', href: '#dossier', title: 'See the full specification and invite watchmakers to quote' }, 'Finalise'))),
    el('div', { class: 'workbench' }, watchView(d), ideasColumn()),
    el('div', { class: 'glance', role: 'group', 'aria-label': 'This watch at a glance' }, facts(d)),
    (version.applied || version.concept || version.why?.length > 0 || changes.length > 0 || version.adjusted?.length > 0) && el('section', { class: 'refine about' },
      el('h3', {}, 'About this version'),
      version.applied && el('p', { class: 'about-applied' }, el('span', { class: 'eyebrow' }, 'What changed'), version.applied),
      version.concept && el('p', { class: 'about-concept' }, version.concept),
      version.why?.length > 0 && el('ul', { class: 'about-why' }, version.why.map((t) => el('li', {}, t))),
      moved.length > 0 && el('div', { class: 'about-moved' }, el('h4', {}, 'What had to move with it, and why'), changeList(moved)),
      asked.length > 0 && el('details', { class: 'about-changes' }, el('summary', {}, `What you asked for, detail by detail (${asked.length})`), changeList(asked)),
      version.adjusted?.length > 0 && el('details', { class: 'about-changes' }, el('summary', {}, 'Adjusted so it can be built'), el('ul', {}, version.adjusted.map((t) => el('li', {}, t))))),
    checks(d, (next) => revise(version.name, next, 'Fixed. The watch on the page is the corrected one; Undo brings the earlier one back.')),
    photo,
    refine('Colours and metals', 'Tap a colour and the watch changes at once. The ring marks what it wears now; Undo brings the earlier one back.', ...colourPickers(d)),
    refine('Change one part', kept ? 'Tap a part: the watch changes at once and other choices for that part appear beside it. Greyed parts are the ones you are keeping.' : 'Tap a part: the watch changes at once and other choices for that part appear beside it. Undo brings this one back.',
      el('div', { class: 'chips' }, Object.keys(PARTS).map((p) => el('button', { type: 'button', class: 'chip', disabled: journey.locks.includes(p), title: journey.locks.includes(p) ? `You are keeping the ${p.toLowerCase()}. Untick it below to change it.` : `Try other choices for the ${p.toLowerCase()}`, onclick: () => reconsider(p) }, p)))),
    refine('New ideas for the whole watch', 'The first idea is drawn at once and the others wait beside it. This watch is not lost: Undo brings it back.',
      el('div', { class: 'refine-actions' },
        el('button', { type: 'button', class: 'btn small', onclick: () => ask('Three subtle variations of this watch, keeping its character.', [], { fresh: true }) }, 'Similar ideas'),
        el('button', { type: 'button', class: 'btn small', onclick: () => ask('A bolder, more daring take on this watch.', [], { fresh: true }) }, 'Bolder ideas'))),
    el('details', { class: 'refine keep-parts', open: locksOpen, ontoggle: (e) => { locksOpen = e.target.open; } },
      el('summary', {}, kept ? `Keep a part from changing (${kept} kept)` : 'Keep a part from changing'),
      el('p', { class: 'refine-help' }, 'Tick what you love. New ideas will leave it exactly as it is, until you untick it.'),
      el('div', { class: 'keep-list' }, Object.keys(LOCKS).map((p) => el('label', { class: 'check' },
        el('input', { type: 'checkbox', 'data-part': p, checked: journey.locks.includes(p), onchange: () => lock(p) }), p)))),
    journey.versions.length > 1 && refine('Earlier versions', 'Every watch that has been on this page, newest first. Tap one to put it back on screen.',
      el('div', { class: 'versions' }, journey.versions.map((v, i) =>
        el('button', { type: 'button', 'aria-label': `Version ${i + 1}: ${v.name}${i === journey.at ? ', on screen now' : ''}`, 'aria-pressed': String(i === journey.at), onclick: () => { if (i !== journey.at) { goTo(i); save(); drawStudio(); } } },
          thumb(v.design), el('span', {}, i === journey.at ? 'On screen now' : `Version ${i + 1}`))).reverse())));
}

function blankPage() {
  return el('div', { class: 'blank' }, svg(blankMark),
    el('p', {}, 'A blank page. Your first words draw the first lines.'),
    el('p', { class: 'blank-how' }, 'Describe the watch you imagine in the chat, tap one of the examples there, or begin from a finished design.'),
    el('div', { class: 'actions' },
      el('a', { class: 'btn small', href: '#inspiration' }, 'Browse the inspiration gallery'),
      journey.versions.length > 0 && el('button', { type: 'button', class: 'btn small', onclick: () => { goTo(journey.versions.length - 1); save(); drawStudio(); } }, 'Return to your last design')));
}

// ---------- the conversation ----------
function bubble(m) {
  const paragraphs = String(m.text ?? '').split(/\n{2,}/).filter((t) => t.trim());
  return el('div', { class: `say ${m.who}` },
    m.photos?.length && el('div', { class: 'say-photos' }, m.photos.map((src) => el('img', { src, alt: 'Attached reference photo', width: 72 }))),
    m.applied && el('p', { class: 'say-applied' }, el('span', { class: 'eyebrow' }, 'Changed on your watch'), m.applied),
    paragraphs.map((t) => el('p', {}, t)),
    m.feasibility?.length && verdicts(m.feasibility),
    m.note && el('p', { class: 'say-note' }, m.note),
    m.signin && !session.user && el('button', { type: 'button', class: 'btn small', onclick: () => signIn('studio') }, 'Sign in'));
}
const WELCOME = { who: 'house', text: 'Welcome. Tell me about the watch you have in mind: how it should feel, when you will wear it, a metal, a colour, a memory.\n\nI draw it at once, and every request after that changes the watch on screen. You may add a photo for inspiration.' };

let drawnLog = -1;
function drawLog() {
  const log = $('log'), away = log.scrollHeight - log.scrollTop - log.clientHeight;
  log.replaceChildren(...(journey.log.length ? journey.log : [WELCOME]).map(bubble),
    ...(busy ? [el('div', { class: 'say house say--pending', role: 'status' }, 'Considering your words…')] : []));
  const marks = journey.log.length * 2 + (busy ? 1 : 0);
  // New words scroll into view; a redraw for any other reason leaves the reader where they were.
  const last = log.lastElementChild;
  if (marks === drawnLog) log.scrollTop = log.scrollHeight - log.clientHeight - away;
  else if (!busy && journey.log.at(-1)?.who === 'house' && last) log.scrollTop = last.offsetTop - log.offsetTop - 8; // a reply is read from its first line
  else log.scrollTop = log.scrollHeight;
  drawnLog = marks;
}

// ---------- reference photos: button, drag and paste ----------
function photoNote(text = '', kind = '') {
  const note = $('photo-status');
  note.textContent = text || (pending.length ? 'Photos are inspiration only; other houses’ logos and signature designs are never copied.' : `To add a photo, press “Add photo”, drag it onto this page, or paste it. Up to ${MAX_PHOTOS}.`);
  note.className = `photo-status${text && kind ? ` photo-status--${kind}` : ''}`;
}
function drawPhotos(text, kind = '') {
  if (text !== undefined) noted = [text, kind];
  if (!pending.length) confirmed = false;
  $('photo-confirm').hidden = !pending.length;
  $('photo-confirm').classList.remove('photo-confirm--needed');
  $('photo-ok').checked = confirmed;
  $('photo-preview').replaceChildren(...pending.map((p, i) => el('figure', { class: 'photo-thumb' },
    el('img', { src: p.thumb, alt: `Photo ${i + 1}: ${p.name}`, width: 84, height: 84 }),
    el('button', { type: 'button', class: 'photo-remove', 'aria-label': `Remove photo ${i + 1}`, title: 'Remove this photo', onclick: () => { pending = pending.filter((x) => x !== p); drawPhotos('Photo removed.', 'ok'); } }, '×'))));
  $('photo-preview').hidden = !pending.length;
  $('attach').disabled = pending.length >= MAX_PHOTOS;
  $('attach').textContent = pending.length ? `Add photo (${pending.length} of ${MAX_PHOTOS})` : 'Add photo';
  photoNote(...noted);
}

let adding = Promise.resolve();
/** Take files from the button, a drop or a paste. Always answers: what was added, or exactly why not. */
function addPhotos(files) {
  const all = [...(files ?? [])];
  if (!all.length) return adding;
  setChat({ closed: false }); // the preview lives in the chat
  adding = adding.then(async () => {
    const problems = [];
    let added = 0;
    photoNote(all.length > 1 ? 'Preparing your photos…' : 'Preparing your photo…', 'busy');
    for (const file of all) {
      const name = file.name ? `“${file.name}”` : 'That file';
      if (!isPhoto(file)) { problems.push(`${name} is not a photo this page can read. Please use a ${PHOTO_TYPES}.`); continue; }
      if (pending.length >= MAX_PHOTOS) { problems.push(`Only ${MAX_PHOTOS} photos fit in one message, so ${name} was left out. Remove one to swap it.`); continue; }
      try { pending.push(await preparePhoto(file)); added += 1; } catch (e) { problems.push(`${name}: ${e.message}`); }
    }
    const done = added ? `${added === 1 ? 'Photo' : `${added} photos`} added. ${confirmed ? 'Press Send when you are ready.' : 'Tick the box above, then press Send.'}` : '';
    drawPhotos([done, ...new Set(problems)].filter(Boolean).join(' '), problems.length ? 'error' : 'ok');
  });
  return adding;
}

// ---------- the chat panel: narrow by default, resized by dragging its edge, closed and opened; all remembered ----------
const CHAT = { width: 300, log: 104, closed: false };
const chat = { ...CHAT, ...storage.get('atelier.chat', {}) };
const stacked = () => matchMedia('(max-width: 987px)').matches; // on phones and small tablets the chat sits under the watch
function setChat(patch, remember = true) {
  Object.assign(chat, patch);
  const studio = $('view-studio');
  chat.width = Math.min(560, Math.max(260, Math.round(Number(chat.width) || CHAT.width)));
  chat.log = Math.min(Math.round(innerHeight * 0.5), Math.max(52, Math.round(Number(chat.log) || CHAT.log)));
  chat.closed = Boolean(chat.closed);
  studio.style.setProperty('--chat', `${chat.width}px`);
  studio.style.setProperty('--chat-log', `${chat.log}px`);
  studio.classList.toggle('chat-closed', chat.closed);
  $('chat-open').hidden = !chat.closed;
  $('chat-grip').setAttribute('aria-valuenow', String(stacked() ? chat.log : chat.width));
  if (remember) storage.set('atelier.chat', { width: chat.width, log: chat.log, closed: chat.closed });
}
function initChat() {
  const grip = $('chat-grip');
  let from = null;
  grip.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return;
    grip.setPointerCapture(e.pointerId);
    from = { x: e.clientX, y: e.clientY, width: chat.width, log: $('log').clientHeight };
    document.body.classList.add('resizing');
    e.preventDefault();
  });
  grip.addEventListener('pointermove', (e) => {
    if (!from) return;
    setChat(stacked() ? { log: from.log + (from.y - e.clientY) } : { width: from.width + (e.clientX - from.x) }, false);
  });
  const drop = () => { if (!from) return; from = null; document.body.classList.remove('resizing'); setChat({}); };
  grip.addEventListener('pointerup', drop);
  grip.addEventListener('pointercancel', drop);
  grip.addEventListener('dblclick', () => setChat({ width: CHAT.width, log: CHAT.log }));
  grip.addEventListener('keydown', (e) => {
    const step = stacked() ? { ArrowUp: 20, ArrowDown: -20 }[e.key] : { ArrowLeft: -20, ArrowRight: 20 }[e.key];
    if (!step) return;
    e.preventDefault();
    setChat(stacked() ? { log: chat.log + step } : { width: chat.width + step });
  });
  $('chat-close').addEventListener('click', () => { setChat({ closed: true }); $('chat-open').focus(); });
  $('chat-open').addEventListener('click', () => { setChat({ closed: false }); $('brief').focus(); });
  setChat({}, false);
}

// ---------- drawing the studio ----------
let drawn = { kind: '', id: null };
export function drawStudio() {
  if ($('view-studio').hidden) return;
  drawLog();
  const chips = busy ? [] : journey.suggestions.length ? journey.suggestions : current() ? NEXT : PROMPTS;
  $('suggestions').replaceChildren(...chips.map((t) => el('button', { class: 'chip', type: 'button', title: 'Send this to the designer', onclick: () => ask(t) }, t)));
  $('suggestions-label').hidden = !chips.length;
  $('suggestions-label').textContent = current() ? 'Tap to ask, or write your own:' : 'Tap an example, or write your own:';
  $('brief').placeholder = current() ? 'Say what to change…' : 'Describe your watch…';
  $('send').disabled = Boolean(busy);
  $('stop').hidden = !busy;
  $('restart').hidden = Boolean(busy);
  drawPhotos();

  const canvas = $('canvas'), top = canvas.scrollTop;
  const version = currentVersion();
  const kind = version ? 'piece' : busy ? 'thinking' : 'blank';
  let body;
  if (version) body = piece();
  else if (busy) body = el('div', { class: 'blank thinking', role: 'status' }, svg(blankMark), el('p', {}, 'At the drawing board…'));
  else body = blankPage();
  if (!version) { dropViewer(); closeFull('studio'); resetZoom(stageZoom); }
  canvas.replaceChildren(body);
  // The page stays where the client left it; only a different kind of page starts from the top.
  canvas.scrollTop = kind === drawn.kind ? top : 0;
  if (version && drawn.kind && drawn.id !== version.id && (drawn.kind === 'piece' || stacked())) revealWatch(canvas);
  drawn = { kind, id: version?.id ?? null };
  $('view-studio').style.setProperty('--scrollbar', `${canvas.offsetWidth - canvas.clientWidth}px`); // keeps the right edge in line with the menu
}
/** After a change, make sure the changed watch can be seen. */
function revealWatch(canvas) {
  const watch = canvas.querySelector('.viewer'), stage = canvas.querySelector('.stage');
  if (!watch) return;
  const c = canvas.getBoundingClientRect(), s = watch.getBoundingClientRect();
  const seen = Math.min(c.bottom, s.bottom) - Math.max(c.top, s.top);
  if (seen >= s.height * 0.8) return;
  // Wide screens return to the top; a phone lines the watch up under the pinned buttons.
  const pinned = canvas.querySelector('.head-actions').getBoundingClientRect().height;
  const top = stacked() ? canvas.scrollTop + stage.getBoundingClientRect().top - c.top - pinned : 0;
  canvas.scrollTo({ top, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

// ---------- the inspiration gallery ----------
const startFrom = (entry) => {
  const mine = current();
  resetJourney();
  keep(entry.name, inspirationDesign(entry, { ...DEFAULT_DESIGN, ...(mine && { wrist: mine.wrist }) }), null, entry.story);
};
// Photo-quality pictures of the starting designs, where they exist: img/watches/index.json maps an id to { file, alt }.
// Until one arrives, and wherever one is missing or fails to load, the drawing is shown.
let photoIndex = null;
const photosReady = fetch('img/watches/index.json').then((r) => (r.ok ? r.json() : {})).then((index) => { photoIndex = index && typeof index === 'object' ? index : {}; }).catch(() => { photoIndex = {}; });
function cardArt(id, design) {
  const art = el('span', { class: 'watch-card-art' }, thumb(design));
  photosReady.then(() => {
    const entry = Object.hasOwn(photoIndex, id) ? photoIndex[id] : null;
    const file = typeof entry === 'string' ? entry : entry?.file;
    if (typeof file !== 'string' || !/^[\w][\w.-]*\.(png|jpe?g|webp|avif)$/i.test(file)) return;
    const drawing = art.firstElementChild;
    const image = el('img', { alt: String(entry?.alt ?? ''), decoding: 'async' });
    image.addEventListener('load', () => { art.classList.add('watch-card-art--photo'); art.replaceChildren(image); });
    image.addEventListener('error', () => { art.classList.remove('watch-card-art--photo'); art.replaceChildren(drawing); });
    // Fetched only when the card comes near the screen; the drawing holds its place meanwhile.
    const fetchIt = () => { image.src = `img/watches/${file}`; };
    if (typeof IntersectionObserver !== 'function') return fetchIt();
    const near = new IntersectionObserver((seen) => { if (seen.some((x) => x.isIntersecting)) { near.disconnect(); fetchIt(); } }, { rootMargin: '377px' });
    near.observe(art);
  });
  return art;
}
/** One card for every list of starting watches: the same modest size on the home page and in the gallery. */
const watchCard = ({ id, kind, name, story, design, start }) => el('button', { type: 'button', class: 'watch-card', onclick: start },
  cardArt(id, design), el('span', { class: 'eyebrow' }, kind), el('strong', {}, name), el('span', { class: 'watch-card-story' }, story),
  el('span', { class: 'spec-line' }, specLine(design)), el('span', { class: 'watch-card-start' }, 'Start from this'));

const cards = new Map(); // drawn once, reused by every filter
function inspirationCard(entry, go) {
  if (!cards.has(entry.id)) {
    const card = { go: null, node: null };
    card.node = watchCard({ id: entry.id, kind: MOODS[entry.mood], name: entry.name, story: entry.story, design: inspirationDesign(entry), start: () => { startFrom(entry); card.go('studio'); } });
    cards.set(entry.id, card);
  }
  const card = cards.get(entry.id);
  card.go = go;
  return card.node;
}
const openStudio = (hash) => { if (location.hash === `#${hash}`) drawStudio(); else location.hash = hash; };

const inGallery = (key) => new Set(INSPIRATION.map((e) => e.patch[key]));
const FILTERS = [
  ['shape', 'Shape', 'Any shape', () => Object.entries(OPTIONS.caseShape).filter(([v]) => inGallery('caseShape').has(v))],
  ['dialFinish', 'Dial', 'Any dial', () => Object.entries(OPTIONS.dialFinish).filter(([v]) => inGallery('dialFinish').has(v))],
  ['strap', 'Strap', 'Any strap', () => Object.entries(OPTIONS.strap).filter(([v]) => inGallery('strap').has(v))],
];
let galleryFilter = {};

export function drawInspiration(ctx) {
  const grid = el('div', { class: 'watch-grid' });
  const count = el('p', { class: 'meta gallery-count', role: 'status' });
  const search = el('input', { type: 'search', class: 'gallery-search', placeholder: 'Search: gold, diver, green, evening…', 'aria-label': 'Search the gallery', value: galleryFilter.query ?? '', oninput: (e) => set({ query: e.target.value }) });
  const moods = el('div', { class: 'chips gallery-moods', role: 'group', 'aria-label': 'Kind of watch' });
  const selects = FILTERS.map(([key, label, any, options]) => {
    const node = el('select', { 'aria-label': label, onchange: (e) => set({ [key]: e.target.value }) }, el('option', { value: '' }, any), options().map(([v, t]) => el('option', { value: v }, t)));
    node.value = galleryFilter[key] ?? '';
    return node;
  });
  const clear = el('button', { type: 'button', class: 'quiet', onclick: () => { galleryFilter = {}; search.value = ''; selects.forEach((s) => { s.value = ''; }); draw(); } }, 'Clear filters');
  const metals = el('div', { class: 'gallery-metals' });
  const galleryMetals = Object.entries(CASE_MATERIALS).filter(([v]) => inGallery('caseMaterial').has(v));
  function set(patch) { galleryFilter = { ...galleryFilter, ...patch }; draw(); }
  function draw() {
    const found = filterInspiration(galleryFilter);
    moods.replaceChildren(...[['', 'All'], ...Object.entries(MOODS)].map(([v, t]) =>
      el('button', { type: 'button', class: 'chip', 'aria-pressed': String((galleryFilter.mood ?? '') === v), onclick: () => set({ mood: v }) }, t)));
    metals.replaceChildren(swatchRow('Metal', [swatch({ color: null, name: 'Any metal', on: !galleryFilter.material, onclick: () => set({ material: '' }) }),
      ...galleryMetals.map(([v, m]) => swatch({ color: m.color, name: m.name, on: galleryFilter.material === v, onclick: () => set({ material: galleryFilter.material === v ? '' : v }) }))]));
    clear.hidden = !Object.values(galleryFilter).some(Boolean);
    count.textContent = found.length === INSPIRATION.length ? `All ${INSPIRATION.length} watches` : `${found.length} of ${INSPIRATION.length} watches`;
    grid.replaceChildren(...(found.length ? found.map((e) => inspirationCard(e, ctx.go))
      : [el('div', { class: 'state state--empty' }, el('p', {}, 'No watch in the gallery matches all of that. Try fewer filters, or describe it in the studio and it will be drawn for you.'),
        el('a', { class: 'btn small', href: '#studio' }, 'Open the studio'))]));
  }
  ctx.root.replaceChildren(...pageHead('Inspiration', 'Watches to start from', 'Original designs from Trait, every one buildable as drawn. Choose one and it opens in the studio, where everything about it can change.'),
    el('div', { class: 'gallery-filters' }, moods, metals, el('div', { class: 'filters' }, search, selects, clear)), count, grid);
  draw();
}

/** Wire the static studio and home markup once. */
export function initStudio() {
  initChat();
  $('blank').addEventListener('click', () => { resetJourney(); openStudio('studio'); });
  // The sentence on the home page: its words open the studio and are drawn at once. Left empty, it is a blank page.
  $('hero-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const brief = $('hero-brief').value.trim();
    resetJourney();
    $('hero-brief').value = '';
    openStudio('studio');
    if (brief) ask(brief);
  });
  $('to-signatures').addEventListener('click', (e) => { e.preventDefault(); $('signatures').scrollIntoView({ behavior: 'smooth' }); });
  $('templates').replaceChildren(...Object.entries(PRESETS).map(([id, p]) => {
    const design = autofix({ ...DEFAULT_DESIGN, ...p.patch }).design;
    return watchCard({ id, kind: 'Signature', name: p.label, story: p.line, design, start: () => { resetJourney(); keep(p.label, design, null, p.line); openStudio('studio'); } });
  }));
  // Twelve on the home page, those with a photograph first; the whole gallery is a tap away.
  const teaser = () => {
    const pictured = (e) => Boolean(photoIndex && Object.hasOwn(photoIndex, e.id));
    const chosen = [...INSPIRATION.filter(pictured), ...INSPIRATION.filter((e) => !pictured(e))].slice(0, 12);
    $('inspiration-strip').replaceChildren(...chosen.map((entry) => watchCard({ id: entry.id, kind: MOODS[entry.mood], name: entry.name, story: entry.story, design: inspirationDesign(entry), start: () => { startFrom(entry); openStudio('studio'); } })));
  };
  photosReady.then(teaser);
  $('inspiration-all').textContent = `See all ${INSPIRATION.length} watches`;

  $('restart').addEventListener('click', () => { resetJourney(); drawStudio(); $('brief').focus(); });
  $('stop').addEventListener('click', () => busy?.abort());
  $('brief-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const photos = pending;
    const brief = $('brief').value.trim() || (photos.length ? 'Take inspiration from this photo.' : '');
    if (busy) return;
    if (!brief) { $('brief').focus(); return photoNote('Write a few words about your watch first, or add a photo.', 'error'); }
    if (photos.length && !confirmed) {
      photoNote('One more step: tick “Inspiration only: no logos or copies” above, then press Send.', 'error');
      $('photo-confirm').classList.add('photo-confirm--needed');
      return $('photo-ok').focus();
    }
    $('brief').value = '';
    pending = [];
    noted = ['', ''];
    ask(brief, photos);
  });
  $('brief').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('brief-form').requestSubmit(); } });

  $('photo-ok').addEventListener('change', (e) => { confirmed = e.target.checked; drawPhotos(confirmed ? 'Thank you. Press Send when you are ready.' : '', 'ok'); });
  $('attach').addEventListener('click', () => $('photo-input').click());
  $('photo-input').addEventListener('change', async (e) => { const files = [...e.target.files]; e.target.value = ''; await addPhotos(files); });

  const zone = $('view-studio');
  const hasFiles = (e) => [...(e.dataTransfer?.types ?? [])].includes('Files');
  const calm = () => zone.classList.remove('studio--dragging');
  zone.addEventListener('dragenter', (e) => { if (hasFiles(e)) { e.preventDefault(); zone.classList.add('studio--dragging'); } });
  zone.addEventListener('dragover', (e) => { if (hasFiles(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; zone.classList.add('studio--dragging'); } });
  zone.addEventListener('dragleave', (e) => { if (!e.relatedTarget || !zone.contains(e.relatedTarget)) calm(); });
  zone.addEventListener('drop', (e) => { if (hasFiles(e)) { e.preventDefault(); calm(); addPhotos(e.dataTransfer.files); } });
  // A file dropped beside the studio must not navigate the page away.
  for (const type of ['dragover', 'drop']) addEventListener(type, (e) => { if (hasFiles(e)) e.preventDefault(); if (type === 'drop') calm(); });
  addEventListener('dragend', calm);
  addEventListener('blur', calm);
  document.addEventListener('paste', (e) => {
    if (zone.hidden) return;
    const data = e.clipboardData;
    let files = [...(data?.files ?? [])];
    if (!files.length) files = [...(data?.items ?? [])].filter((i) => i.kind === 'file').map((i) => i.getAsFile()).filter(Boolean);
    // Ordinary text is left to be typed (a word processor also puts a picture of the text on the clipboard).
    if (!files.length || [...(data?.types ?? [])].includes('text/plain')) return;
    e.preventDefault();
    addPhotos(files);
  });
}
