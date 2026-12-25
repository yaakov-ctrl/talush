// The design studio: a conversation that changes the watch on screen, with other ideas at the side.
import { PRESETS, DEFAULT_DESIGN, CASE_MATERIALS, OPTIONS } from '../catalog.js';
import { normalize, autofix, validate, settle } from '../engine.js';
import { derive } from '../engine.js';
import { renderBack, renderSides } from '../personalart.js';
import { personalisePanel, personaliseStart, wireMarkDrag, moveMark, personaliseOpen, upgradeOldNotes } from './personalise.js';
import { renderTop, PART_KEYS, partAnchor } from '../render.js';
import { renderStrapFlat } from '../buckleart.js';
import { estimate as estimateOf } from '../guide.js';
import { buildPrompt, readReply, sketch, alternatives, applyLocks, undoReply, upgradeLocks, localIdeas } from '../designer.js';
import { MOODS, INSPIRATION, inspirationDesign, filterInspiration } from '../inspiration.js';
import { $, el, svg, storage, statusLine, busyWhile, pageHead } from './dom.js';
import { makerGallery } from './makergallery.js'; // maker gallery hook
import { session, ready, backend, signIn, selection, designs } from './session.js';
import { preparePhoto, isPhoto, toBlob, PHOTO_TYPES } from './photos.js';
import { facts, checks } from './spec.js';
import { photoPanel, downloadMenu, heroPhoto } from './photoview.js'; // photo: the Photo tab and the Download menu
import { zoomView, zoomState, resetZoom, refreshFull, closeFull, zoomToBox } from './zoom.js';
import { ground, flatPhoto } from './tint.js';
import { mountHero } from './hero.js';
import { watches } from '../market.js';
import { properName, followName, versionNote } from './catalogue.js';
import { confirmDrawings, drawingTurn, useDrawing } from '../drawings.js'; // drawings: candidates first, placed only when chosen
import { drawingsPanel, myDrawings } from './drawings.js';
import { artworkTurn } from './artwork.js'; // dial artwork drawn by the picture service: options first, on the client's own dial
import { partPanel, whichPanel, choiceButtons, priceRange, partName, partNoun, partLabels, lockNames, isKept, lockIcon, OVERALL } from './parts.js';

const MAX_PHOTOS = 2;
const MAX_VERSIONS = 20;
const PROMPTS = ['A thin rose gold dress watch with a blue dial', 'A skeleton watch with blued hands', 'A bronze diver with a green dial'];
const NEXT = ['Make it slimmer', 'A warmer metal', 'More vintage'];
const blankMark = '<svg viewBox="-60 -60 120 120" aria-hidden="true" fill="none" stroke="currentColor" stroke-width=".5"><circle r="55"/><circle r="49" stroke-dasharray="1 4"/><circle r="34" opacity=".5"/><path d="M-60 0H60M0 -60V60" opacity=".35"/></svg>';
/** A small picture of a design, for every grid and list. */
const thumb = (design) => { const art = svg(renderTop(design, { crop: true, detail: 'thumb' })); art.setAttribute('aria-hidden', 'true'); return art; }; // a picture: never read aloud as its button's name
/** The same small drawing on the watch's own ground. */
const tile = (design) => ground(el('span', { class: 'tile', 'aria-hidden': 'true' }, thumb(design)), design);
/** A large picture of the dial, drawn in full: for an artwork that is chosen by eye. */
const artTile = (design) => { const art = svg(renderTop(design, { crop: true })); art.setAttribute('aria-hidden', 'true'); return ground(el('span', { class: 'tile tile--art', 'aria-hidden': 'true' }, art), design); };

/**
 * One journey: the conversation, every watch that was on screen, and what the designer must be told again with each message.
 * `state` is that last part (budget, wrist, decided components, whatever the designer returns): it is stored and sent back as it is.
 */
const fresh = () => ({ log: [], versions: [], at: -1, ideas: null, trail: [], suggestions: [], locks: [], locksAt: 2, reference: null, state: {}, component: null, shades: null, estimate: null, scope: null, walk: null });
const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
const isWatch = (v) => typeof v === 'string' && /^[\w-]{1,40}$/.test(v);
/** Journeys stored by earlier editions: proposals become ideas, every version gets an id. */
function upgrade(stored) {
  const { options, ...rest } = stored ?? {};
  const out = { ...fresh(), ...rest };
  if (!Array.isArray(out.versions)) out.versions = [];
  if (!Array.isArray(out.log)) out.log = [];
  if (!Array.isArray(out.trail)) out.trail = [];
  if (!Array.isArray(out.locks)) out.locks = [];
  if (stored?.locksAt !== 2) out.locks = upgradeLocks(out.locks); // locks saved before Markers and Crown were parts of their own
  out.locksAt = 2;
  if (!out.state || typeof out.state !== 'object' || Array.isArray(out.state)) out.state = {};
  out.walk = null; // a walk-through does not outlive the visit
  if (!Array.isArray(out.suggestions)) out.suggestions = [];
  for (const v of out.versions) v.id ??= newId();
  // Versions kept before a watch had an id: a run under one name was one watch.
  out.versions.forEach((v, i, all) => { if (!isWatch(v.watch)) v.watch = (all[i - 1]?.name === v.name && all[i - 1].watch) || newId(); });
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
  sel = null;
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
  journey.versions = [...journey.versions.slice(-(MAX_VERSIONS - 1)), { id: newId(), watch: from?.watch ?? newId(), ...(session.user && { owner: session.user.id }), ...version }]; // `watch`: a change to the watch on screen is a version of that watch; from a blank page it is a new one
  journey.at = from ? journey.versions.indexOf(from) : -1; // the list may have shifted
  goTo(journey.versions.length - 1);
  autoSave(currentVersion()); // every version joins the client's own catalogue
}
/** Put an idea on the screen as a version (the same drawing is never listed twice). */
function show(idea) {
  if (askToSignIn({ idea: (journey.ideas ?? []).indexOf(idea) })) return;
  const watch = currentVersion()?.watch;
  const at = journey.versions.findIndex((v) => v.watch === watch && same(v.design, idea.design));
  if (at >= 0) goTo(at);
  else {
    const { design, concept, why, adjusted, changes, applied, tier, fit } = idea;
    addVersion({ name: idea.watch ?? idea.name, design, ...(concept && { concept }), ...(why?.length && { why }), ...(adjusted?.length && { adjusted }), ...(changes?.length && { changes }), ...(applied && { applied }), ...(tier && { tier }), ...(fit && { fit }) });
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
export function keep(name, design, saved, concept, watch) {
  addVersion({ name, design, ...(concept && { concept }), ...(isWatch(watch) && { watch }), ...(saved && { saved: { ...saved, at: fingerprint({ name, design }) } }) });
  journey.ideas = null;
  say('house', `${name} is on the page. Tell me what to change, or click any part of the watch.`);
  save();
  drawStudio();
}

// ---------- the designer: server, Claude in the page, or the offline sketch ----------
let sample = null;
const sampleReady = window.claude?.use?.('sample').then((fn) => { sample = fn; }).catch(() => {});
const NO_PHOTO = 'Your photo is kept for your maker.';
const OFFLINE = 'Offline: a simple reader answers.';
const SIGNED_OUT = 'Sign in for the full designer. Until then a simple offline reader answers; it cannot see photos.';

async function compose(brief, photos, history, signal, local = null) {
  // drawings: words that answer the waiting candidates are settled here, whoever reads the rest; and no reader may place a new drawing unasked
  // dial artwork: a whole-dial engraving or "like this photo" is drawn by the picture service, as options on this dial
  const art = local ? null : await artworkTurn({ brief, photos, api: session.api, user: session.user, current: current(), state: journey.state ?? {}, reference: journey.reference ?? null });
  if (art) return art;
  const waiting = journey.state?.ask?.kind === 'drawing' && current() && !local ? drawingTurn(brief, journey.state.ask, current()) : null;
  if (waiting) return { ...waiting, state: { ...journey.state, ask: waiting.ask ?? null, ...(waiting.placed && { last: { kind: 'drawing' } }) } };
  const reply = await composeReply(brief, photos, history, signal, local);
  if (local || reply.local) return reply;
  const checked = confirmDrawings(reply, current(), brief);
  return checked === reply ? reply : { ...checked, state: { ...(reply.state ?? journey.state), ask: checked.ask ?? null, ...(checked.waiting && { waiting: checked.waiting }) } };
}
async function composeReply(brief, photos, history, signal, local = null) {
  await ready;
  const locks = journey.locks, base = current(), state = journey.state;
  if (session.api?.ai) {
    const res = await fetch('api/design', {
      method: 'POST', signal, headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ prompt: brief, current: base, history, locks, state, ...(photos.length && { images: photos.map((p) => p.full) }) }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(data.error || 'The designer could not complete this request.'), { shown: true });
    if (!Array.isArray(data.options)) throw new Error('unreadable reply');
    return data;
  }
  if (sampleReady) await Promise.race([sampleReady, new Promise((r) => setTimeout(r, 4000))]);
  const offline = (why, signin) => {
    const made = base && local ? local(base) : null; // Similar and Bolder ideas are worked out from the watch itself
    if (made) return { ...applyLocks(made, base, locks), local: true };
    const reply = applyLocks(sketch({ brief, current: base, imageCount: photos.length, locks, state }), base, locks);
    // said once per conversation, under the first answer, not under every bubble
    const told = why === OFFLINE && (history ?? []).some((h) => h && h.who !== 'me' && h.role !== 'user');
    return { ...reply, note: [!told && why, photos.length && NO_PHOTO].filter(Boolean).join(' '), signin };
  };
  if (!sample) {
    // The server has Claude, but only for people who are signed in.
    const signedOut = Boolean(session.api?.serverAi) && !session.user;
    return offline(signedOut ? SIGNED_OUT : OFFLINE, signedOut);
  }
  try {
    const sees = photos.length > 0 && Boolean((await sample.limits?.())?.images);
    const prompt = buildPrompt({ brief, current: base, history, locks, state, imageCount: sees ? photos.length : 0 });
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

// What the designer may add to a reply. Each is optional and read defensively; a reply without them is a reply as before.
const finite = (v) => (v === null || v === '' || typeof v === 'boolean' || !Number.isFinite(Number(v)) ? null : Number(v));
function rangeOf(r) {
  if (!r || typeof r !== 'object') return null;
  const low = finite(r.low) ?? finite(r.high), high = finite(r.high) ?? finite(r.low);
  return low === null ? null : { low, high, currency: typeof r.currency === 'string' && /^[A-Za-z]{3}$/.test(r.currency) ? r.currency.toUpperCase() : 'USD' };
}
const tierOf = (t) => (t && typeof t === 'object' ? { level: String(t.level ?? '').slice(0, 24), label: String(t.label ?? t.level ?? '').slice(0, 48), estimate: rangeOf(t.estimate) } : null);
const fitOf = (f) => (f && typeof f === 'object' ? Object.fromEntries(['diameter', 'lugToLug', 'thickness', 'wristMin', 'wristMax'].map((k) => [k, finite(f[k])])) : null);
const patchOf = (patch) => Object.fromEntries(Object.entries(patch && typeof patch === 'object' ? patch : {}).filter(([k, v]) => Object.hasOwn(DEFAULT_DESIGN, k) && ['string', 'number', 'boolean'].includes(typeof v)));
function componentOf(c) {
  if (!c || typeof c !== 'object' || !Array.isArray(c.choices)) return null;
  const choices = c.choices.filter((x) => x && typeof x === 'object' && Object.keys(patchOf(x.patch)).length).slice(0, 6)
    .map((x) => ({ label: String(x.label ?? '').slice(0, 80), patch: patchOf(x.patch), estimateDelta: rangeOf(x.estimateDelta), note: String(x.note ?? '').slice(0, 200) }));
  if (!choices.length) return null;
  const key = String(c.key ?? '');
  return { key, label: String(c.label || partName(key)).slice(0, 60), step: finite(c.step), of: finite(c.of), choices, recommended: ['number', 'string'].includes(typeof c.recommended) ? c.recommended : null };
}
/** Shade suggestions for a colour, as { field: [{ name, value }] } or a list of { field, label, value }. */
function shadesOf(input) {
  const rows = Array.isArray(input) ? input : input && typeof input === 'object' ? Object.entries(input).flatMap(([field, items]) => (Array.isArray(items) ? items.map((x) => ({ ...x, field })) : [])) : [];
  const out = {};
  for (const x of rows) {
    const value = String(x?.value ?? x?.hex ?? x?.color ?? '').toLowerCase(), field = String(x?.field ?? '');
    if (/^#[0-9a-f]{6}$/.test(value) && field) (out[field] ??= []).push({ value, color: value, name: String(x.label ?? x.name ?? value).slice(0, 40) });
  }
  return Object.keys(out).length ? out : null;
}
function takeExtras(reply) {
  journey.component = componentOf(reply.component);
  if (reply.state && typeof reply.state === 'object' && !Array.isArray(reply.state)) journey.state = { ...journey.state, ...reply.state };
  if (reply.ask?.kind === 'drawing') journey.state = { ...journey.state, ask: reply.ask }; else if (journey.state.ask?.kind === 'drawing' && !reply.state?.ask) journey.state = { ...journey.state, ask: null };
  if (reply.drawings?.items?.length) myDrawings().add(reply.drawings.items, reply.drawings.subject); // My drawings: every set that was made is kept
  if (reply.budget !== undefined && reply.budget !== null) journey.state = { ...journey.state, budget: reply.budget };
  if (reply.shades !== undefined) journey.shades = shadesOf(reply.shades);
  const total = rangeOf(reply.estimate) ?? rangeOf(reply.total);
  if (total) journey.estimate = total;
}

/**
 * A reply changes the watch at once: its first idea goes on screen (when the designer revised the client's own watch,
 * `inPlace`, that is their watch with the change made) and the others wait at the side.
 * An answer to a question carries no ideas, and the watch stays as it is.
 */
function present(reply, { fresh = false, part = false, side = false } = {}) {
  // `side`: asked for from the Ideas column (Similar, Bolder). The watch on screen stays; the ideas wait beside it.
  const revised = !side && reply.inPlace === true && currentVersion();
  const applied = revised && typeof reply.applied === 'string' ? reply.applied.trim() : '';
  const asking = (Boolean(reply.ask) || side) && Boolean(currentVersion()); // knock-on effects: a question with its answers drawn; the watch stays until one is chosen
  const ideas = (Array.isArray(reply.options) ? reply.options : []).filter((o) => o?.design).slice(0, reply.ask?.kind === 'drawing' ? 6 : asking ? 5 : 3).map((o, i) => ({
    name: properName(o.name, normalize(o.design)), story: String(o.story ?? ''), concept: String(o.concept || o.story || ''),
    why: list(o.why, 5), adjusted: list(o.adjusted, 6), changes: changesOf(o), design: normalize(o.design),
    ...(tierOf(o.tier) && { tier: tierOf(o.tier) }), ...(fitOf(o.fit) && { fit: fitOf(o.fit) }),
    ...(i === 0 && applied && { applied }),
    ...(typeof o.price === 'string' && { price: o.price.slice(0, 60) }), ...(typeof o.pick === 'string' && { pick: o.pick.slice(0, 400) }), // knock-on effects: what this way does to the price
    // an idea as such: what makes it special, the one consequence of making it, and whether it is the one nobody asked for
    ...(typeof o.special === 'string' && o.special.trim() && { special: o.special.trim().slice(0, 200) }), ...(typeof o.cost === 'string' && o.cost.trim() && { cost: o.cost.trim().slice(0, 240) }),
    ...(o.surprise === true && { surprise: true, ...(typeof o.reason === 'string' && o.reason.trim() && { reason: o.reason.trim().slice(0, 200) }) }),
    ...(Number.isInteger(reply.hero) && i === reply.hero && (!reply.inPlace || i > 0) && { hero: true }),
    ...(o.art === true && { art: true }), ...(Array.isArray(o.next) && { next: list(o.next, 4) }), // dial artwork: a large preview, and what can be said next
  })).filter((o, i, all) => all.findIndex((x) => same(x.design, o.design)) === i && !(side && same(o.design, current()))); // the same drawing twice is one idea
  // Their own watch keeps its name when only a detail changed.
  if (revised && ideas[0]) ideas[0].name = followName(revised.name, revised.design, ideas[0].design); // a name made from the watch follows the watch
  if ((part || reply.ask?.kind === 'drawing') && currentVersion()) for (const idea of ideas) idea.watch = currentVersion().name; // a drawing placed on the watch does not rename it
  journey.suggestions = list(reply.suggestions, reply.question ? 7 : reply.ask?.kind === 'drawing' ? 4 : 3); // the consultant's question: its answers, “You choose for me” and “Skip”
  takeExtras(reply);
  // Asked for new ideas, the client must see one: an idea that repeats the watch already on screen is passed over.
  const differs = ideas.findIndex((o) => !same(o.design, current()));
  const chosen = (fresh || !revised) && differs > 0 ? differs : 0;
  const proposed = ideas.length && (asking && !revised ? `Ways drawn in Ideas: ${ideas.map((o, i) => `${i + 1}. ${o.name}`).join(', ')}. The watch on screen is unchanged until one is chosen.`
    : `Ideas drawn: ${ideas.map((o, i) => `${i + 1}. ${o.name}`).join(', ')}. The watch on screen is now ${chosen + 1}${ideas.length > 1 ? '; the others wait at the side' : ''}.`);
  const detail = typeof reply.detail === 'string' && reply.detail.trim() !== String(reply.message ?? '').trim() ? reply.detail.trim().slice(0, 4000) : ''; // the long text, folded under the short one
  // the client's own mark or words changed: the view that shows it comes up, zoomed in, and the reply says so
  const marked = reply.show != null && ideas.length && chosen === 0;
  const unchanged = side && !reply.local && ideas.length && !/unchanged|stays exactly as it is/i.test(String(reply.message ?? '')) ? ' Your watch on screen is unchanged: tap an idea at the side to try it.' : ''; // said once
  say('house', marked ? (view3d() && !photoTab ? String(reply.message ?? '').replace(/Look at [^.]*\./, 'I turned the watch to show it to you.') : String(reply.message ?? '').replace(/(Look at [^.]*)\./, '$1: I zoomed in for you.')) : `${String(reply.message ?? '')}${unchanged}${typeof reply.question?.text === 'string' && reply.question.text ? `\n\n${reply.question.text.slice(0, 400)}` : ''}`, { proposed, applied, feasibility: verdictsOf(reply), note: reply.note, signin: reply.signin, detail });
  if (!ideas.length) { if (PART_KEYS.includes(reply.openPart) && currentVersion() && !journey.walk) sel = { key: reply.openPart }; return; } // buckle and clasp: "change the buckle" opens its panel
  journey.ideas = ideas;
  heroShot(typeof reply.heroPhoto?.ticket === 'string' ? reply.heroPhoto.ticket : '');
  if (asking && !revised) return; // the cards wait in Ideas; tapping one applies it in place
  show(ideas[chosen]);
  if (marked) showMark(reply.show === 'back' ? 'back' : Number(reply.show));
}

// ---------- ideas: the three rounds a client can ask for, and the photo the boldest one gets ----------
const heard = () => journey.log.filter((m) => m.who === 'me' && typeof m.text === 'string').map((m) => m.text).join(' ').slice(-1500);
/** `brief` is what the designer is asked on the real site; `local` makes the round from the watch itself, in the demo and offline. */
const ROUNDS = Object.fromEntries([['similar', 'Three subtle variations of this watch, keeping its character.'], ['bolder', 'A bolder, more daring take on this watch.'], ['surprise', 'Surprise me: three ideas for this watch that I did not ask for.']]
  .map(([mode, brief]) => [mode, { mode, brief, local: (base) => localIdeas(base, mode, { state: journey.state, words: heard() }) }]));
const ideaRoundOf = (mode) => ask(ROUNDS[mode].brief, [], { side: true, local: ROUNDS[mode].local, mode }); // the watch on screen stays; the ideas wait at the side
const making = new WeakSet(); // ideas whose photo is being made now (never stored: a reload must not wait for a photo that is not coming)
/**
 * The boldest idea of a round gets a real photo by itself, on the real site, for a signed-in client, with the ticket the server gave for it.
 * The card is a drawing at once; the photo joins it when it is ready, and when it cannot be made the card simply stays a drawing.
 */
function heroShot(ticket) {
  const idea = (journey.ideas ?? []).find((o) => o.hero);
  if (!idea || !ticket || !session.user || session.api?.mode !== 'server' || !session.api.canVisualise) return;
  making.add(idea);
  heroPhoto(session.api, idea.design, ticket).then((shot) => {
    making.delete(idea);
    if (shot?.url) idea.photo = { url: String(shot.url), show: true }; else idea.noPhoto = true;
    if (!(journey.ideas ?? []).includes(idea)) return; // another round has come since
    save();
    redrawIdeas();
  });
}
/** Only the Ideas column is drawn again: whatever the client is typing or looking at stays as it is. */
function redrawIdeas() {
  const old = document.querySelector('.workbench > .ideas');
  if (old && currentVersion()) old.replaceWith(ideasColumn());
}

/** "undo" typed into the chat does what the Undo button does. */
function typedUndo(brief) {
  if (!undoReply(brief, current())) return false;
  say('me', brief);
  if (/start (over|again)|reset/i.test(brief)) say('house', 'Press “Start over” under the message box. Your earlier versions are kept.');
  else if (undo()) say('house', `Done. ${currentVersion().name} is back on screen.`);
  else say('house', current() ? 'Nothing to undo yet.' : 'There is no watch yet. Tell me about the one you want.');
  save();
  drawStudio();
  return true;
}

// ---------- looking is open, changing needs an account (on the real site) ----------
const THEN = 'atelier.then'; // what the visitor was doing when the sign-in screen came up: done for them right after
/** On the real site a visitor may look at any watch; the moment they change one they sign in. The demo (plain files, no server) stays open. */
export const mustSignIn = () => !session.user && session.api?.mode === 'server';
/**
 * Signed out on the real site: remember what was wanted and show the create-account screen. Returns true when it did.
 * @param {{brief?:string, fresh?:boolean, part?:string, personalise?:string|true, idea?:number, ideas?:'similar'|'bolder', scoped?:string}} then
 */
function askToSignIn(then = {}) {
  if (!mustSignIn()) return false;
  save();
  const words = typeof then.brief === 'string' ? then.brief.slice(0, 600) : '';
  storage.set(THEN, { ...then, ...(words && { brief: words }), at: Date.now() });
  storage.set('atelier.after', { returnTo: 'studio', role: 'client', change: true, ...(words && { words }), ...(then.fresh && { fresh: true }) });
  location.hash = 'join';
  return true;
}
/** Right after sign-in: carry on with what the visitor had started, with their watch and their sentence as they left them. */
function resumeAfterSignIn() {
  const then = storage.get(THEN, null);
  if (!then || !designs(session.user)) return;
  storage.set(THEN, null);
  if (!(Date.now() - then.at < 30 * 60_000)) return; // an old intention is not acted on
  queueMicrotask(() => {
    if (then.fresh) { resetJourney(); drawStudio(); }
    if (typeof then.brief === 'string' && then.brief) {
      if (pending.length) { $('brief').value = then.brief; return $('brief-form').requestSubmit(); } // the photo is still attached
      $('brief').value = '';
      return ask(then.scoped && current() ? `About ${partNoun(then.scoped)}: ${then.brief}` : then.brief);
    }
    if (!current()) return;
    if (then.personalise) return openPersonalise(then.personalise === true ? null : then.personalise);
    if (then.part && PART_KEYS.includes(then.part)) return openPart(then.part);
    if (then.ideas) return ideaRoundOf(Object.hasOwn(ROUNDS, then.ideas) ? then.ideas : 'similar');
    const idea = Number.isInteger(then.idea) ? (journey.ideas ?? [])[then.idea] : null;
    if (idea) { show(idea); save(); drawStudio(); }
  });
}
/** Signing out forgets what a visitor meant to do. */
export const forgetIntent = () => storage.set(THEN, null);

async function ask(brief, photos = [], options = {}) {
  if (busy) return;
  if (askToSignIn({ brief, ...(options.side && { ideas: options.mode ?? 'similar', brief: undefined }) })) return;
  if (!photos.length && typedUndo(brief)) return;
  const mine = (busy = new AbortController());
  if (photos.length) journey.reference = photos[0].full;
  const history = conversation(); // before the latest words, which travel separately
  say('me', brief, { photos: photos.map((p) => p.thumb) });
  save();
  drawStudio();
  try {
    const before = currentVersion();
    const reply = await compose(brief, photos, history, mine.signal, options.local);
    if (busy !== mine) return; // the client started over while we were drawing
    present(reply, options);
    const made = currentVersion();
    if (made && made !== before && !made.said) made.said = brief; // the client's own words are kept with the version they made
  } catch (e) {
    if (busy !== mine) return;
    const stopped = e.code === 'cancelled' || e.name === 'AbortError';
    say('house', stopped ? 'Stopped. Your watch is as it was.' : `${e.shown ? String(e.message).replace(/([^.!?])$/, '$1.') : 'I could not complete that.'} Your watch is untouched; please try again.`);
    if (photos.length && !pending.length) { pending = photos; confirmed = true; }
  }
  busy = null;
  save();
  drawStudio();
}

// ---------- saving to an account ----------
const queue = new WeakMap(); // the save each version is waiting on
let saving = Promise.resolve(); // one save at a time, in the order the versions were made
const fingerprint = (d) => `${d.name}\n${JSON.stringify(normalize(d.design))}`;
const isSaved = (version) => version.saved?.by === session.user?.id && version.saved.at === fingerprint(version);

export function saveDesign(version) {
  const user = session.user?.id;
  const run = saving.catch(() => {}).then(() => store(version, user));
  saving = run;
  queue.set(version, run);
  return run;
}

async function store(version, user) {
  const api = await backend();
  if (!user || session.user?.id !== user || isSaved(version)) return; // signed out meanwhile, or nothing new
  const at = fingerprint(version);
  const note = noteOf(version);
  const body = () => ({ name: version.name, design: version.design, watchId: version.watch, ...(note && { note }), ...(journey.credit?.piece && { basedOn: journey.credit.piece }) }); // maker gallery: the credit is kept with the saved design
  let id = version.saved?.by === user ? version.saved.id : undefined;
  let n = version.saved?.by === user ? version.saved.n : undefined; // its number in the catalogue
  if (!id) {
    const list = await api.designs.list();
    const last = watches(list).find((w) => w.id === version.watch)?.versions[0];
    // Unchanged since the last saved version of this watch: there is nothing new to keep.
    let found = last && fingerprint(last) === at ? last : null;
    // A watch that begins as a drawing already in the catalogue (the same signature opened twice, say) carries on as that watch.
    if (!found && !last && !version.fresh) {
      found = list.find((item) => fingerprint(item) === at);
      if (found) rehome(version.watch, found.watchId);
    }
    id = found?.id;
    n = found?.version ?? n;
  }
  if (!id || version.saved) {
    let out;
    try { out = await api.designs.save({ ...(id && { id }), ...body() }); } catch (e) {
      if (!id) throw e;
      out = await api.designs.save(body()); // the saved copy was removed elsewhere
    }
    id = out?.id ?? id;
    n = out?.version ?? n;
    rehome(version.watch, out?.watchId); // the catalogue decides which watch a saved version belongs to
  }
  version.owner = user;
  delete version.fresh;
  version.saved = { id, by: user, at, ...(n && { n }) };
  save();
}

/** The short "what changed" line kept with a saved version. */
const noteOf = (v) => versionNote(v);
/** Move this browser's versions of one watch to the id the catalogue knows it by. */
function rehome(from, to) {
  if (!isWatch(to) || from === to) return;
  for (const v of journey.versions) if (v.watch === from) v.watch = to;
}

/** The saved versions of the watch on screen: its card in My designs. Every change joins it by itself. */
const cardOf = (version) => journey.versions.filter((v) => v.watch === version.watch && v.saved?.by === session.user?.id);
const inCollection = (version) => cardOf(version).length > 0;
/** A new card in My designs that begins with the watch on screen; later changes become versions inside it. */
async function startCollection(version, name = version.name) {
  const card = cardOf(version);
  const alone = card.length === 1 && card[0] === version; // already a card of its own, with nothing else in it: only its name can change
  version.name = name;
  if (!alone) {
    if (card.length) { version.watch = newId(); delete version.saved; }
    version.fresh = true;
  }
  save();
  await saveDesign(version);
  return !alone;
}

let keepError = ''; // why the last automatic save failed, shown under the watch's name until one succeeds
let justSaved = null; // [version id, what to say]: the Save button's answer, shown once under the name
export function autoSave(version) {
  if (!designs(session.user)) return;
  saveDesign(version).then(() => { keepError = ''; }, (e) => { keepError = e.message || 'the catalogue could not be reached'; console.error('Not saved yet:', e.message); }).then(drawKept); // My designs tries again too
}
/** One quiet line under the watch's name: where this watch is kept. Everything is kept by itself; the line says so. */
function keptLine(version) {
  const line = (...parts) => el('p', { class: 'kept-line', id: 'kept-line', role: 'status' }, parts);
  const role = session.user?.role;
  if (role && !designs(session.user)) return null;
  if (!role) return line(mustSignIn() ? 'Sign in to change or keep it.' : 'Only in this browser until you sign in.');
  const card = el('a', { href: '#watch', title: 'Open this watch in My designs, with every version of it', onclick: () => selection.set({ watch: version.watch }) }, 'My designs');
  if (justSaved?.[0] === version.id && isSaved(version)) return line(el('b', {}, justSaved[1]), ' in ', card, '.');
  if (isSaved(version)) return line('Kept in ', card, version.saved.n ? `, version ${version.saved.n}.` : '.');
  if (keepError) return line(el('span', { class: 'kept-line--no' }, `Not kept yet: ${keepError.replace(/\.$/, '')}. `), el('button', { type: 'button', class: 'quiet', onclick: () => autoSave(version) }, 'Try again'));
  return line('Keeping it in My designs…');
}
function drawKept() {
  const node = document.getElementById('kept-line'), version = currentVersion();
  if (node && version) node.replaceWith(keptLine(version) ?? '');
}

/** Versions this browser holds that never reached the account, say kept before signing in. Another person's are left alone. */
export async function syncDesigns() {
  const mine = journey.versions.filter((v) => !v.saved && (!v.owner || v.owner === session.user?.id));
  const kept = journey.versions.filter((v) => v.saved?.by === session.user?.id);
  if (session.user && kept.length) {
    // Saved versions take their watch from the catalogue, so that what is made from them next joins the right card.
    const known = new Map((await (await backend()).designs.list()).map((item) => [item.id, item.watchId]));
    for (const v of kept) rehome(v.watch, known.get(v.saved.id));
    save();
  }
  try {
    for (const version of mine) await saveDesign(version);
    keepError = '';
  } catch (e) {
    keepError = e.message || 'the catalogue could not be reached';
    throw e;
  } finally {
    drawKept(); // the line under the name stops saying "Keeping it…": it is kept now, or it says why not
  }
}

/**
 * "Save to My designs": starts a new card with the watch on screen, under a name the client gives it.
 * Signed out, it leads to one screen that creates an account or signs in, and comes back here.
 */
export function saveButton(version, returnTo) {
  if (session.user && !designs(session.user)) return null;
  const row = el('div', { class: 'save-row' });
  const words = session.user ? 'Save to My designs' : 'Sign in to save';
  let pop = null;
  const close = (focus = true) => { pop?.remove(); pop = null; button.setAttribute('aria-expanded', 'false'); document.removeEventListener('pointerdown', outside, true); if (focus) button.focus({ preventScroll: true }); };
  const outside = (e) => { if (pop && e.target instanceof Node && !row.contains(e.target)) close(false); };
  const open = () => {
    const status = statusLine();
    const name = el('input', { class: 'save-name', value: version.name, maxlength: 60, required: true, 'aria-label': 'Name for this watch', autocomplete: 'off', enterkeyhint: 'done' });
    const submit = el('button', { class: 'btn small primary' }, 'Save');
    pop = el('form', {
      class: 'save-pop', role: 'dialog', 'aria-label': 'Save as a new watch',
      onkeydown: (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } },
      onsubmit: (e) => {
        e.preventDefault();
        busyWhile(submit, status, async () => {
          const next = name.value.trim() || version.name;
          const fresh = await startCollection(version, next);
          justSaved = [version.id, fresh ? 'Saved as a new card' : 'Saved'];
          close(false);
          drawStudio();
        });
      },
    },
    el('p', { class: 'save-pop-title' }, 'Save as a new watch'),
    el('p', { class: 'meta' }, 'This starts a new card in My designs. What you change next is kept inside it. Give it a name you will recognise.'),
    name, el('div', { class: 'save-pop-actions' }, submit, el('button', { type: 'button', class: 'quiet', onclick: () => close() }, 'Cancel')), status);
    row.append(pop);
    button.setAttribute('aria-expanded', 'true');
    document.addEventListener('pointerdown', outside, true);
    name.focus(); name.select();
  };
  const button = el('button', {
    type: 'button', class: 'btn small save-design', 'aria-label': words, 'aria-haspopup': session.user ? 'dialog' : false, 'aria-expanded': session.user ? 'false' : false,
    title: session.user ? 'Start a new card in My designs with this watch, under a name you choose. Later changes are kept inside it.' : 'Create a free account, or sign in, to keep this watch. It stays exactly as it is.',
    onclick: () => {
      if (!session.user) return signIn(returnTo, 'client', 'join');
      if (pop) close(); else open();
    },
  }, el('span', { class: 'label-long' }, words), el('span', { class: 'label-short', 'aria-hidden': 'true' }, 'Save'));
  row.append(button);
  return row;
}

// ---------- the watch on the page ----------
const VERDICTS = {
  'not possible': ['no', 'Cannot be built'],
  'custom work': ['custom', 'Custom work'],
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

const stageZoom = zoomState(); // how far into the drawing the client is; kept while the watch changes, so a detail can be watched changing
let viewer = null; // the mounted 3D watch: { api, node, design }
let mounting = 0;
function dropViewer() {
  mounting += 1;
  try { viewer?.api.dispose(); } catch { /* already gone */ }
  viewer?.node.remove();
  viewer = null;
}
/** Leaving the studio frees the 3D view and closes the part panel. */
export function leaveStudio() { dropViewer(); closeFull('studio'); sel = null; journey.walk = null; drawPanel(); }

// ---------- one part: chosen on the watch or in the row under it, changed in its panel ----------
let sel = null; // the part whose panel is open: { key } or { which: [keys] } while a touch asks which of several
const panelOpen = new Set(); // rows and sections the client opened in the panel
let panelSays = null; // what the panel reports after a redraw: [text, refused]
let hinting = false, hintTimer = 0;
const view3d = () => storage.get('atelier.view3d', false) === true;

// ---------- the client's own words and marks (ui/personalise.js): begin ----------
let face = 'front'; // which flat drawing is on screen: 'front', 'back' or 'side'
let photoTab = false; // photo: whether the Photo tab is on screen (a photoreal picture of the design, made on request)
/** photo: open the studio on its Photo tab the next time it is drawn. */
export function showPhotoTab() { photoTab = true; }
let spot = null; // a mark (its number) or 'back', to zoom to and ring once on the next draw
function openPersonalise(job = null) {
  if (askToSignIn({ personalise: job ?? true })) return;
  if (job === 'drawings') { sel = { key: 'drawings' }; journey.walk = null; stopHint(); return drawStudio(); }
  personaliseStart(job, current());
  sel = { key: 'personalise' };
  journey.walk = null;
  stopHint();
  drawStudio();
  if (!job) $('part-panel').querySelector('#part-panel-title')?.focus({ preventScroll: true });
}
/** Bring a mark (its number) or the back engraving on screen: the view that shows it, zoomed in, with a ring around it. */
function showMark(target, { zoom = true } = {}) {
  const d = current();
  if (!d || target == null) return;
  const view = target === 'back' ? 'back' : derive(normalize(d)).personal.marks[target]?.view;
  if (!view) return;
  // looking at the model: it stays up, and the lens turns to the mark (the crown end, the back, the side) and moves in on it
  if (view3d() && !photoTab) { face = view; lookAt3d = { mark: target }; return; }
  if (face !== view || view3d()) resetZoom(stageZoom);
  face = view;
  storage.set('atelier.view3d', false);
  if (zoom) spot = target;
}
/** A mark dragged on the flat drawing (at: mm from the centre), or clicked (at: null, which opens it in Personalise). */
function dragMark(index, at) {
  const d = current();
  if (!d || busy) return;
  if (!at) { personaliseOpen(index); sel = { key: 'personalise' }; journey.walk = null; stopHint(); return drawStudio(); }
  const moved = moveMark(d, index, at.x, at.y);
  if (!moved) return drawStudio(); // it springs back
  if (sel?.key === 'personalise') personaliseOpen(index);
  if (!applyPart(moved.patch, moved.what, { merge: `own:move${index}`, thread: `own:mark${index}` })) drawStudio();
}
/** Once per version: a note written before marks could be drawn ("Engraved letter W on the case flank") becomes the mark itself. */
function upgradeVersionNotes() {
  const version = currentVersion();
  if (!version || version.notesRead || busy) return;
  version.notesRead = true;
  if (!version.design?.customWork) return;
  const patch = upgradeOldNotes(version.design);
  if (!Object.keys(patch).length) return;
  version.design = normalize({ ...version.design, ...patch });
  say('house', 'A mark that was only written in your notes is now drawn on the watch. Open Personalise to move or change it.');
  autoSave(version);
  save();
}
function spotlight(picture) {
  const target = spot;
  spot = null;
  requestAnimationFrame(() => {
    const node = picture.isConnected && picture.querySelector(target === 'back' ? '[data-back]' : `[data-mark="${target}"]`);
    const m = node && picture.getScreenCTM?.();
    if (!m) return;
    stopHint();
    for (const hint of document.querySelectorAll('.part-hint, .pulse, .pulse-ring')) hint.remove(); // the first-visit hint must not sit on the mark
    const r = node.getBoundingClientRect(), inv = m.inverse(), at = (px, py) => new DOMPoint(px, py).matrixTransform(inv);
    let a = at(r.left, r.top), b = at(r.right, r.bottom);
    const own = node.getAttribute('data-drag')?.split(' ').map(Number), nm = own?.length === 4 && node.getScreenCTM?.();
    if (nm) { // the mark itself, not the fine arms that hold it
      const corner = (sx, sy) => { const q = new DOMPoint(own[0] + (sx * own[2]) / 2, own[1] + (sy * own[3]) / 2).matrixTransform(nm); return at(q.x, q.y); };
      a = corner(-1, -1); b = corner(1, 1);
    }
    const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2, half = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y), 2.4) / 2 + 1;
    zoomToBox(stageZoom, [cx - half * 2.4, cy - half * 2.4, cx + half * 2.4, cy + half * 2.4], 0.9);
    const ring = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    ring.setAttribute('class', 'mark-ring'); ring.setAttribute('cx', cx); ring.setAttribute('cy', cy); ring.setAttribute('r', half);
    picture.append(ring);
    setTimeout(() => ring.remove(), 4200);
  });
}
// ---------- the client's own words and marks: end ----------

function openPart(key, { which = null } = {}) {
  if (askToSignIn(key ? { part: key } : { personalise: true })) return;
  sel = which ? { which } : { key };
  if (key) journey.scope = key;
  stopHint();
  if (stacked()) $('canvas').scrollTop = 0; // the sheet rises under the watch, so the watch is brought into view first
  drawStudio();
  $('part-panel').querySelector('#part-panel-title')?.focus({ preventScroll: true });
}
function closePart({ focus = true } = {}) {
  const key = sel?.key;
  const walked = Boolean(journey.walk);
  sel = null;
  journey.walk = null;
  journey.scope = null;
  if (walked) resetZoom(stageZoom);
  save();
  drawStudio();
  if (focus) ($('canvas').querySelector(key ? `.part-bar [data-part="${key}"]` : '.zoom') ?? $('canvas').querySelector('.part-bar button'))?.focus({ preventScroll: true });
}
const togglePart = (key) => (sel?.key === key && !journey.walk ? closePart() : journey.walk ? walkTo(PART_KEYS.indexOf(key)) : openPart(key));

/**
 * Apply one direct change to one part of the watch on screen: THE single place such a change goes through.
 * `patch` is the design keys to set (e.g. { strapColor: '#6b2430' }); `what` names it for the conversation ("Strap colour: oxblood").
 * The result is made buildable, becomes a new version (so Undo brings the earlier watch back) and is drawn at once.
 * @returns {boolean} whether the watch changed
 */
export function applyPart(patch, what, { merge = null, show = null, thread = null } = {}) {
  const version = currentVersion();
  if (!version || busy) return false;
  if (askToSignIn({})) return false;
  const fixed = settle({ ...version.design, ...patch }); // knock-on effects: a direct choice with several ways out takes the recommended one and says so
  const refused = Object.keys(patch).filter((k) => fixed.design[k] !== normalize({ ...version.design, ...patch })[k]);
  const moved = fixed.applied.map((a) => a.message);
  if (same(fixed.design, version.design)) {
    if (refused.length) { say('house', `${what} cannot be built on this watch as it stands. ${moved.join(' ')}`.trim()); panelSays = [`Not possible here. ${moved.join(' ')}`.trim(), true]; save(); drawStudio(); }
    return false;
  }
  const line = `${what}.${moved.length ? ` To keep it buildable: ${moved.join(' ')}` : ''}`, last = journey.log.at(-1);
  // `merge` names one small edit still under way (typing a word): the version just made is corrected, not a new one for each letter
  const again = Boolean(merge) && version.merge === merge && last?.merge === merge;
  if (again) { version.name = followName(version.name, version.design, fixed.design); version.design = fixed.design; version.applied = what; last.text = line; last.applied = what; autoSave(version); }
  else {
    addVersion({ name: followName(version.name, version.design, fixed.design), design: fixed.design, applied: what, ...(moved.length && { adjusted: moved }), ...(version.concept && { concept: version.concept }), ...(merge && { merge }) });
    // `thread` names one thing being worked on in a panel (one mark, the words on the back): its steps share one line of the conversation,
    // which always says the latest of them; every step is still its own version, so Undo goes back one step at a time
    if (thread && last?.thread === thread && last.who === 'house') { last.text = line; last.applied = what; if (merge) last.merge = merge; else delete last.merge; }
    else say('house', line, { applied: what, ...(merge && { merge }), ...(thread && { thread }) });
  }
  if (show != null) showMark(show, { zoom: !again });
  panelSays = [moved.length ? `Done. Also changed: ${moved.join(' ')}` : 'Done. Undo brings it back.', false];
  if (journey.walk && sel?.key) { journey.walk.changed = true; journey.walk.done[sel.key] = 'changed'; }
  save();
  drawStudio();
  return true;
}

function keepPart(key) {
  const names = lockNames(key), kept = isKept(key, journey.locks);
  journey.locks = kept ? journey.locks.filter((l) => !names.includes(l)) : [...new Set([...journey.locks, ...names])];
  panelSays = [kept ? `${partName(key)} can change again.` : `Kept. New ideas will leave ${partNoun(key)} as ${PLURAL.includes(key) ? 'they are' : 'it is'}.`, false];
  save();
  drawStudio();
}
const PLURAL = ['hands', 'markers'];
function moreIdeas(name) {
  if (askToSignIn({})) return;
  const d = current();
  say('me', `Show me other choices for the ${name.toLowerCase()}.`);
  present(applyLocks(alternatives(name, d), d, journey.locks), { part: true });
  save();
  drawStudio();
}
/** A choice the designer offered for one component. */
function choose(choice) {
  if (askToSignIn({})) return;
  const c = journey.component;
  if (!c) return;
  journey.component = null;
  journey.state = { ...journey.state, decided: { ...journey.state.decided, [c.key]: choice.label } };
  if (!applyPart(choice.patch, `${c.label}: ${choice.label}`)) { save(); drawStudio(); }
}

// the walk-through: every part in turn
function walkTo(step) {
  const at = Math.min(PART_KEYS.length - 1, Math.max(0, step));
  journey.walk = { done: {}, ...journey.walk, step: at, changed: false };
  save();
  openPart(PART_KEYS[at]);
  const d = current();
  if (d && !view3d()) zoomToBox(stageZoom, partAnchor(d, PART_KEYS[at]).box, 0.62);
  placePanel();
}
function walkNext(keepAsIs) {
  const walk = journey.walk;
  if (!walk) return;
  if (keepAsIs) walk.done[PART_KEYS[walk.step]] = 'kept';
  if (walk.step < PART_KEYS.length - 1) return walkTo(walk.step + 1);
  sel = null;
  journey.walk = null;
  resetZoom(stageZoom);
  save();
  drawStudio();
  location.hash = 'dossier'; // the last step is Finalise
}

function drawPanel() {
  const panel = $('part-panel'), d = current();
  if (!panel) return;
  $('view-studio').classList.toggle('part-open', Boolean(sel && d));
  if (!sel || !d || $('view-studio').hidden) {
    panel.hidden = true;
    panel.replaceChildren();
    $('part-leader').hidden = true;
    $('canvas')?.querySelector('.viewer')?.classList.remove('viewer--docked');
    $('canvas')?.querySelector('.workbench')?.classList.remove('workbench--panel');
    return;
  }
  const had = panel.contains(document.activeElement) ? document.activeElement.dataset.focus ?? 'title' : null;
  const scroll = panel.querySelector('.panel-body')?.scrollTop ?? 0;
  const sheetScroll = panel.scrollTop; // on a phone the whole sheet scrolls, footer included (styles.css, second pass)
  const useKept = (entry) => { const made = useDrawing(entry, current()); if (!made) return; addVersion({ name: currentVersion().name, design: made.design, ...(made.adjusted.length && { adjusted: made.adjusted }) }); say('house', `${made.message} Say “bigger”, “move it lower”, a colour, or another technique.`); journey.state = { ...journey.state, last: { kind: 'drawing' } }; save(); drawStudio(); };
  const inner = sel.key === 'drawings'
    ? drawingsPanel({ busy: Boolean(busy), onUse: useKept, onAsk: () => { closePart(); $('brief')?.focus(); }, onUpload: () => openPersonalise('dial'), onClose: () => closePart(), onRedraw: drawPanel })
    : sel.key === 'personalise'
    ? personalisePanel({ design: d, busy: Boolean(busy), onApply: (patch, what, how) => applyPart(patch, what, how), onShow: (target, how) => { showMark(target, { zoom: !how?.quiet }); drawStudio(); }, onClose: () => closePart(), onRedraw: drawPanel })
    : sel.which
    ? whichPanel({ design: d, keys: sel.which, onPick: (k) => openPart(k), onClose: () => closePart() })
    : partPanel({
      key: sel.key, design: d, locks: journey.locks, busy: Boolean(busy), open: panelOpen, shades: journey.shades, component: journey.component,
      walk: journey.walk && { ...journey.walk },
      onApply: (patch, what) => applyPart(patch, what),
      onPersonalise: (job) => openPersonalise(job),
      onSeeBuckle: journey.walk ? null : () => seeIn3d('buckle'),
      onKeep: () => keepPart(sel.key),
      onIdeas: moreIdeas,
      onTell: (text) => ask(`About ${partNoun(sel.key)}: ${text}`),
      onChoose: choose,
      onClose: () => closePart(),
      onOpen: (id, open = true) => { if (open) panelOpen.add(id); else panelOpen.delete(id); drawPanel(); },
      onWalk: { go: walkTo, keepAsIs: () => walkNext(true), next: () => walkNext(false) },
    });
  panel.hidden = false;
  panel.setAttribute('aria-labelledby', 'part-panel-title');
  panel.replaceChildren(inner);
  if (panelSays) { const note = panel.querySelector('.panel-note'); if (note) { note.textContent = panelSays[0]; note.classList.toggle('panel-note--no', panelSays[1]); } panelSays = null; }
  const body = panel.querySelector('.panel-body');
  if (body) body.scrollTop = scroll;
  panel.scrollTop = sheetScroll;
  if (had) (had === 'title' ? panel.querySelector('#part-panel-title') : panel.querySelector(`[data-focus="${CSS.escape(had)}"]`) ?? panel.querySelector('#part-panel-title'))?.focus({ preventScroll: true });
  placePanel();  pullToClose(panel);
}
/** On a phone a part's sheet is pulled down by its title to close it. */
function pullToClose(panel) {
  const head = panel.querySelector('.panel-head');
  if (!head) return;
  let from = null;
  const rest = () => { panel.style.transform = ''; };
  head.addEventListener('pointerdown', (e) => { if (!stacked() || e.pointerType === 'mouse' || (e.target instanceof Element && e.target.closest('button, a, input'))) return; from = e.clientY; panel.style.transition = 'none'; });
  head.addEventListener('pointermove', (e) => { if (from == null) return; panel.style.transform = `translateY(${Math.max(0, e.clientY - from)}px)`; });
  const drop = (e) => { if (from == null) return; const pulled = e.clientY - from; from = null; panel.style.transition = ''; rest(); if (e.type === 'pointerup' && pulled > 72) closePart({ focus: false }); };
  head.addEventListener('pointerup', drop);
  head.addEventListener('pointercancel', drop);
}

/** Put the panel beside the part it is about, never over it; where there is no room, the watch moves over and the panel docks at the side. */
function placePanel() {
  const panel = $('part-panel'), leader = $('part-leader');
  const box = $('canvas').querySelector('.viewer');
  if (!panel || panel.hidden || !sel || !box) { if (leader) leader.hidden = true; return; }
  leader.hidden = true;
  panel.style.maxHeight = '';
  if (stacked()) { // a sheet from the bottom: the watch stays in view above it
    box.classList.remove('viewer--docked');
    const r = box.getBoundingClientRect();
    panel.style.setProperty('--sheet-top', `${Math.round(Math.min(Math.max(r.bottom + 8, innerHeight * 0.38), innerHeight * 0.6))}px`);
    return;
  }
  const W = panel.offsetWidth, gap = 16, edge = 8;
  const canvas = $('canvas').getBoundingClientRect();
  const picture = box.querySelector('.zoom-pane svg');
  const key = sel.key ?? 'dial';
  // The panel stands where the Ideas column was, beside the watch and below its name and buttons: the watch, Save and Finalise stay in view,
  // and the ideas move under the watch. Where the page is too narrow for that, it stands over the right of the stage and the watch moves over.
  const bench = box.closest('.workbench');
  const column = Boolean(bench) && !isFull() && canvas.width - 40 - W - gap >= 320;
  bench?.classList.toggle('workbench--panel', column);
  bench?.style.setProperty('--panel', `${W}px`);
  box.classList.toggle('viewer--docked', !column && !isFull());
  box.style.setProperty('--dock', `${W + gap}px`);
  const v = box.getBoundingClientRect();
  const top0 = Math.max(edge, canvas.top + edge);
  if (!column) {
    const top = Math.max(top0, v.top + edge); // never above the stage: the name and the buttons over it stay clear
    panel.style.maxHeight = `${Math.max(280, innerHeight - top - edge)}px`;
    panel.style.left = `${Math.round(v.right - W - edge)}px`;
    panel.style.top = `${Math.round(Math.min(top, Math.max(top0, innerHeight - panel.offsetHeight - edge)))}px`;
    return;
  }
  const side = bench.getBoundingClientRect();
  const left = Math.round(side.right - W), top = Math.round(Math.max(top0, side.top));
  panel.style.maxHeight = `${Math.max(280, innerHeight - top - edge)}px`;
  panel.style.left = `${left}px`;
  panel.style.top = `${top}px`;
  if (!picture) return;
  const H = panel.offsetHeight;
  const rectOf = (part) => {
    const shapes = [...picture.querySelectorAll(`[data-parts] [data-part="${part}"]`)].map((s) => s.getBoundingClientRect()).filter((r) => r.width > 0);
    if (!shapes.length) return null;
    const r = { left: Math.min(...shapes.map((s) => s.left)), right: Math.max(...shapes.map((s) => s.right)), top: Math.min(...shapes.map((s) => s.top)), bottom: Math.max(...shapes.map((s) => s.bottom)) };
    return { left: Math.max(r.left, v.left), right: Math.min(r.right, v.right), top: Math.max(r.top, v.top), bottom: Math.min(r.bottom, v.bottom) };
  };
  const part = rectOf(key) ?? rectOf('dial') ?? v;
  // a line from the part to its panel
  const a = sel.key && PART_KEYS.includes(sel.key) && face === 'front' && partAnchor(current(), sel.key), m = picture.getScreenCTM?.();
  if (!a || !m) return;
  const ax = m.a * a.x + m.c * a.y + m.e, ay = m.b * a.x + m.d * a.y + m.f;
  if (ax < v.left || ax > v.right || ay < v.top || ay > v.bottom || (ax > left && ax < left + W)) return;
  // it starts at the edge of the part that faces the panel, so it never crosses the watch
  const right = left > ax, sx = right ? Math.max(ax, part.right) : Math.min(ax, part.left), sy = Math.min(Math.max(ay, part.top), part.bottom);
  const bx = right ? left : left + W, by = Math.min(Math.max(sy, top + 28), top + H - 28);
  leader.hidden = false;
  leader.style.left = `${sx}px`;
  leader.style.top = `${sy - 1}px`;
  leader.style.width = `${Math.hypot(bx - sx, by - sy)}px`;
  leader.style.transform = `rotate(${Math.atan2(by - sy, bx - sx)}rad)`;
}

function stopHint() {
  if (!hinting) return;
  hinting = false;
  clearTimeout(hintTimer);
  for (const node of document.querySelectorAll('.part-hint, .pulse, .pulse-ring')) node.remove();
}

/** Make the drawing answer the pointer: hover outlines a part and names it, a click or tap opens it. */
function wireParts(box, picture, d) {
  const layer = picture.querySelector('[data-parts]');
  if (!layer) return () => {};
  const tip = el('p', { class: 'part-tip', hidden: true });
  box.append(tip);
  let hot = '';
  const shapesOf = (region) => [...layer.children].filter((s) => s.dataset.region === region);
  const cool = () => { for (const s of layer.querySelectorAll('.part--hot')) s.classList.remove('part--hot'); hot = ''; tip.hidden = true; };
  const warm = (shape) => {
    const region = shape?.dataset.region ?? '';
    if (region === hot) return;
    cool();
    if (!region) return;
    hot = region;
    const shapes = shapesOf(region);
    for (const s of shapes) s.classList.add('part--hot');
    const held = isKept(shape.dataset.part, journey.locks);
    tip.replaceChildren(...(held ? [lockIcon()] : []), shape.dataset.label + (held ? ' (kept)' : ''));
    tip.hidden = false;
    const b = box.getBoundingClientRect(), rs = shapes.map((s) => s.getBoundingClientRect());
    const l = Math.min(...rs.map((r) => r.left)), r = Math.max(...rs.map((x) => x.right)), t = Math.max(b.top, Math.min(...rs.map((x) => x.top))), bt = Math.min(b.bottom, Math.max(...rs.map((x) => x.bottom)));
    const x = Math.min(Math.max((l + r) / 2 - b.left - tip.offsetWidth / 2, 8), b.width - tip.offsetWidth - 8);
    const above = t - b.top - tip.offsetHeight - 8;
    tip.style.transform = `translate(${Math.round(x)}px, ${Math.round(above >= 8 ? above : Math.min(bt - b.top + 8, b.height - tip.offsetHeight - 8))}px)`;
  };
  const partAt = (node) => (node instanceof Element && layer.contains(node) ? node.closest('[data-part]') : null);
  layer.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && !e.buttons) warm(partAt(e.target)); });
  layer.addEventListener('pointerleave', cool);
  picture.addEventListener('pointerdown', cool);
  if (sel?.key) for (const s of layer.children) if (s.dataset.part === sel.key && (s.dataset.region === sel.key || !layer.querySelector(`[data-region="${sel.key}"]`))) s.classList.add('part--on');

  // first visit: say it once, and show three places to try
  if (!hinting && !storage.get('atelier.hint.parts', false) && !sel) { hinting = true; storage.set('atelier.hint.parts', true); hintTimer = setTimeout(stopHint, stacked() ? 4000 : 9000); }
  if (hinting) {
    box.append(el('p', { class: 'part-hint' }, stacked() ? 'Tap any part to change it' : 'Click any part of the watch to change it'));
    const NS = 'http://www.w3.org/2000/svg';
    for (const key of ['dial', 'crown', 'strap']) {
      const a = partAnchor(d, key);
      for (const [cls, r] of [['pulse-ring', 1.1], ['pulse', 1.1]]) {
        const dot = document.createElementNS(NS, 'circle');
        dot.setAttribute('class', cls); dot.setAttribute('cx', a.x); dot.setAttribute('cy', key === 'strap' ? Math.min(a.y, 40) : a.y); dot.setAttribute('r', r);
        picture.append(dot);
      }
    }
  }

  return (target, at) => {
    const shape = partAt(target);
    if (at.soon) { if (at.touch) warm(shape); return; }
    cool();
    stopHint();
    if (busy) return;
    if (!shape) { if (sel && !journey.walk) closePart({ focus: false }); return; }
    const key = shape.dataset.part, FINE = ['dial', 'markers', 'hands'];
    if (journey.walk) return walkTo(PART_KEYS.indexOf(key));
    if (shape.dataset.subdial != null) { for (const o of [...panelOpen]) if (String(o).startsWith('sd:')) panelOpen.delete(o); panelOpen.add(`sd:${shape.dataset.subdial}`); return openPart('dial'); } // small dials: a click on one opens it in the Dial panel
    if (at.touch && FINE.includes(key)) return openPart(null, { which: FINE }); // small targets under a finger: ask which
    openPart(key);
  };
}

// ---------- 3D: click a part (begin) ----------
let lookAt3d = null; // a view the model should turn to as soon as it is on screen ('buckle')
/** Turn the model to a part that the front cannot show; switches to 3D first when the drawing is up. */
function seeIn3d(view) {
  if (view3d() && viewer) return viewer.api.setView(view);
  lookAt3d = view;
  storage.set('atelier.view3d', true);
  drawStudio();
}
/** The model answers the pointer as the drawing does: a resting mouse names the part, a click or tap opens it. */
function wire3d(node) {
  const tip = el('p', { class: 'part-tip part-tip--3d', hidden: true });
  node.append(tip);
  const cool = () => { tip.hidden = true; };
  return {
    view: 'photo', // photo: the model opens at the angle of the photographs, not from below
    hover(key, at) {
      const d = current();
      if (!key || !at || !d || !editMode()) return cool();
      const held = isKept(key, journey.locks);
      tip.replaceChildren(...(held ? [lockIcon()] : []), (partLabels(d)[key] ?? partName(key)) + (held ? ' (kept)' : ''));
      tip.hidden = false;
      const b = node.getBoundingClientRect();
      const x = Math.min(Math.max(at.clientX - b.left - tip.offsetWidth / 2, 8), b.width - tip.offsetWidth - 8);
      const above = at.clientY - b.top - tip.offsetHeight - 14;
      tip.style.transform = `translate(${Math.round(x)}px, ${Math.round(above >= 8 ? above : Math.min(at.clientY - b.top + 20, b.height - tip.offsetHeight - 8))}px)`;
    },
    pick(key, at) {
      cool();
      if (!editMode()) return;
      stopHint();
      if (busy) return;
      if (!key) { if (sel && !journey.walk) closePart({ focus: false }); return; }
      const FINE = ['dial', 'markers', 'hands'];
      if (journey.walk) return walkTo(PART_KEYS.indexOf(key));
      if (at?.subdial != null) { for (const o of [...panelOpen]) if (String(o).startsWith('sd:')) panelOpen.delete(o); panelOpen.add(`sd:${at.subdial}`); return openPart('dial'); } // small dials: a click on one in 3D opens it, as in the Front view
      if (at?.touch && FINE.includes(key)) return openPart(null, { which: FINE }); // small targets under a finger: ask which
      openPart(key);
    },
  };
}
// ---------- 3D: click a part (end) ----------

// ---------- the whole watch (begin): what it is made for and how finely it is finished, asked once on the facts strip ----------
function overallChoices(d) {
  return el('div', { class: 'overall', role: 'group', 'aria-label': 'The whole watch' }, el('b', {}, 'Overall'), OVERALL.map((row) => {
    const pick = el('select', { 'aria-label': row.label, 'data-overall': row.field, disabled: Boolean(busy), onchange: () => { const o = row.options().find((x) => x.value === pick.value); if (!applyPart({ [row.field]: pick.value }, `Changed ${row.what} to ${o.name.replace(/:.*$/, '').toLowerCase()}`)) drawStudio(); } },
      row.options().map((o) => el('option', { value: o.value, selected: d[row.field] === o.value }, o.name)));
    return el('label', {}, el('span', {}, row.label), pick);
  }));
}
// ---------- the whole watch (end) ----------
// ---------- Look or Edit, and the whole window (begin) ----------
// Look: the watch is only looked at (turn, slide, zoom); nothing lights up and a click chooses nothing.
// Edit: every part answers the pointer and opens when clicked. Each is remembered, separately for the whole-window view,
// which opens on Look until the person chooses otherwise.
const isFull = () => document.documentElement.classList.contains('has-full3d');
const editMode = () => Boolean(journey.walk) || (stacked() && !isFull()) || storage.get(isFull() ? 'atelier.mode.full' : 'atelier.mode', isFull() ? 'look' : 'edit') === 'edit';
function setMode(mode) {
  storage.set(isFull() ? 'atelier.mode.full' : 'atelier.mode', mode);
  stopHint();
  if (mode === 'look' && sel && !journey.walk) return closePart({ focus: false });
  drawStudio();
}
function setFull(on) {
  document.documentElement.classList.toggle('has-full3d', on);
  if (!editMode() && sel && !journey.walk) return closePart({ focus: false });
  drawStudio();
}
/** The two-state switch on the watch view. */
function modeSwitch() {
  const editing = editMode();
  const side = (label, mode, title) => el('button', { type: 'button', class: 'chip mode-tab', 'data-mode': mode, 'aria-pressed': String(editing === (mode === 'edit')), title, onclick: () => { if (editing !== (mode === 'edit')) setMode(mode); } }, label);
  return el('div', { class: 'mode-switch', role: 'group', 'aria-label': 'Look at the watch, or change it' },
    side('Just look', 'look', 'Just look: turn it, move it and zoom. Nothing lights up and a click changes nothing.'),
    side('Click to change', 'edit', 'Click any part of the watch to change it.'));
}
/** A freshly drawn view takes up the whole window again when the last one did, and its buttons say so. */
function keepFull(box, flatStage) {
  if (flatStage) { // the drawing opens over the whole window the same way the model does, so its parts can still be changed there
    const mine = el('button', { type: 'button', class: 'zoom-button zoom-button--full3d', title: 'Open the watch over the whole window', onclick: (e) => { e.stopPropagation(); setFull(!isFull()); } }, 'Full screen');
    const theirs = flatStage.querySelector('.zoom-button--full');
    if (theirs) theirs.replaceWith(mine); else flatStage.querySelector('.zoom-bar')?.append(mine);
  }
  // the model's own button switches the window by itself: afterwards the view is drawn again, so Look or Edit is right for it
  box.addEventListener('click', (e) => { if (e.target instanceof Element && e.target.closest('.zoom-button--full3d') && !flatStage) setTimeout(() => setFull(box.classList.contains('viewer--full')), 0); });
  const mark = () => { if (!isFull()) return; box.classList.add('viewer--full'); for (const b of box.querySelectorAll('.zoom-button--full3d')) { b.textContent = 'Close'; b.title = 'Close the full screen view (Esc)'; } };
  mark();
  return mark;
}
// Escape closes the open part first, then the whole-window view.
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || !isFull() || document.querySelector('dialog[open]')) return;
  e.preventDefault(); e.stopImmediatePropagation();
  if (sel) closePart(); else setFull(false);
}, true);
// ---------- Look or Edit, and the whole window (end) ----------

/** The 3D view's own zoom buttons, in the style of the drawing's. */
function zoomBar3d(api) {
  const level = el('output', { class: 'zoom-level', 'aria-live': 'polite' });
  const show = () => { level.textContent = `${Math.round(api.getZoom() * 100)}%`; };
  const act = (fn) => () => { fn(); show(); setTimeout(show, 250); setTimeout(show, 700); };
  const button = (text, name, title, fn) => el('button', { type: 'button', class: `zoom-button zoom-button--${name}`, title, 'aria-label': title, onclick: act(fn) }, text);
  const bar = el('div', { class: 'zoom-bar', role: 'group', 'aria-label': 'Zoom' },
    button('−', 'out', 'Zoom out', () => api.zoomBy(1 / 1.5)), level, button('+', 'in', 'Zoom in', () => api.zoomBy(1.5)), button('Reset', 'reset3d', 'Show the whole watch again', () => api.resetView()));
  // drag turns the watch by default; "Move" makes a drag slide it instead
  let moving = false;
  const move = el('button', { type: 'button', class: 'zoom-button zoom-button--move', title: 'Drag to slide the watch around. Press again to turn it.', 'aria-pressed': 'false', onclick: () => { moving = !moving; api.setDrag?.(moving ? 'move' : 'turn'); move.setAttribute('aria-pressed', String(moving)); move.textContent = moving ? 'Turn' : 'Move'; } }, 'Move');
  // the whole window for the model; Escape or the same button brings the page back
  const full = el('button', { type: 'button', class: 'zoom-button zoom-button--full3d', title: 'Open the 3D watch over the whole window', onclick: () => {
    const box = bar.closest('.viewer'); if (!box) return;
    const open = box.classList.toggle('viewer--full');
    document.documentElement.classList.toggle('has-full3d', open);
    full.textContent = open ? 'Close' : 'Full screen';
    if (open) { const esc = (e) => { if (e.key === 'Escape' && box.classList.contains('viewer--full')) full.click(); if (!box.isConnected || !box.classList.contains('viewer--full')) document.removeEventListener('keydown', esc); }; document.addEventListener('keydown', esc); }
  } }, 'Full screen');
  bar.append(move, full);
  bar.show = show;
  show();
  return bar;
}

/** The promise in one word: what is on screen can be built, or what has to be fixed first. `small`: only a mark, beside the watch's name on a phone. */
function buildStatus(d, small = false) {
  const errors = validate(d).filter((i) => i.level === 'error');
  const open = (what) => () => { folds.add('checks'); drawStudio(); const checked = $('canvas').querySelector('[data-fold=checks]'); if (what) checked?.querySelector('.issues-what')?.setAttribute('open', ''); checked?.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); };
  const cls = small ? 'head-build' : 'build';
  const count = `${errors.length} ${errors.length === 1 ? 'thing' : 'things'} to fix`;
  return errors.length
    ? el('button', { type: 'button', class: `${cls} ${cls}--no`, title: errors.map((i) => i.message).join(' '), 'aria-label': small ? count : false, onclick: open(false) }, small ? String(errors.length) : count)
    : el('button', { type: 'button', class: `${cls} ${cls}--yes`, title: 'Every part fits and works together. Click to see what was checked.', 'aria-label': small ? 'Buildable: see what was checked' : false, onclick: open(true) }, small ? '' : 'Buildable');
}

/** On a phone the name row has one main action; saving and downloading wait in one small "More" menu beside it. */
function headMore(signedOut, canSave) {
  const press = (selector) => () => { menu.open = false; $('canvas').querySelector(selector)?.click(); };
  const menu = el('details', { class: 'head-more' }, el('summary', { 'aria-label': 'More: save, download', title: 'Save or download' }, el('span', { 'aria-hidden': 'true' }, '⋯')),
    el('div', { class: 'card-menu-list head-more-list' },
      canSave && el('button', { type: 'button', class: 'card-menu-item', onclick: press('.head-actions .save-design') }, signedOut ? 'Sign in to save' : 'Save to My designs'),
      el('button', { type: 'button', class: 'card-menu-item', onclick: press('.head-actions .dl-open') }, 'Download or share')));
  menu.addEventListener('toggle', () => {
    if (!menu.open) return;
    const shut = (e) => { if (e.type === 'keydown' ? e.key === 'Escape' : !menu.contains(e.target)) { menu.open = false; document.removeEventListener('pointerdown', shut, true); document.removeEventListener('keydown', shut, true); if (e.type === 'keydown') menu.querySelector('summary').focus(); } };
    document.addEventListener('pointerdown', shut, true);
    document.addEventListener('keydown', shut, true);
  });
  return menu;
}
const phone = () => stacked();

/** The large watch, as the front drawing or a 3D model to turn. The choice is remembered. */
function watchView(d) {
  const wants3d = view3d();
  if (photoTab && (sel || journey.walk)) photoTab = false; // photo: changing a part goes back to the watch itself
  const wantsPhoto = photoTab; // photo
  const editing = editMode(); // Look or Edit
  let fullMark = () => {};
  const box = ground(el('div', { class: 'viewer' }), d);
  const hint = el('p', { class: 'view-hint', role: 'status' });
  const drawing = (parts = false) => svg(!wants3d && face === 'back' ? renderBack(d) : !wants3d && face === 'side' ? renderSides(d) : renderTop(d, parts ? { parts: true } : undefined), 'portrait');
  const flat = (label, f, title) => el('button', { type: 'button', class: 'chip view-tab', 'aria-pressed': String(!wantsPhoto && !wants3d && face === f), title, onclick: () => { if (wantsPhoto || wants3d || face !== f) { photoTab = false; face = f; resetZoom(stageZoom); storage.set('atelier.view3d', false); drawStudio(); } } }, label);
  const pick = (on) => { if (wantsPhoto || on !== wants3d) { photoTab = false; storage.set('atelier.view3d', on); drawStudio(); } };
  const tab = (label, on, title) => el('button', { type: 'button', class: 'chip view-tab', 'aria-pressed': String(!wantsPhoto && wants3d === on), title, onclick: () => pick(on) }, label);
  const with3d = (node, api) => {
    const bar = zoomBar3d(api);
    for (const type of ['wheel', 'pointerup', 'dblclick']) node.addEventListener(type, () => setTimeout(bar.show, 120), { passive: true });
    return [node, bar];
  };

  if (wantsPhoto) { // photo (begin): the Photo tab takes the place of the drawing and the model
    dropViewer();
    closeFull('studio');
    document.documentElement.classList.remove('has-full3d');
    box.classList.add('viewer--photo');
    box.append(photoPanel(d, { name: currentVersion()?.name, watch: currentVersion()?.watch, returnTo: 'studio' }));
  } else if (!wants3d) { // photo (end)
    dropViewer();
    let onPick = () => {};
    const content = drawing(face === 'front' && editing);
    const stage = zoomView(content, { state: stageZoom, label: face === 'back' ? 'Your watch, from the back' : face === 'side' ? 'Your watch, from its sides' : 'Your watch, from the front. Click a part to change it', key: 'studio', again: () => drawing(), onChange: placePanel, onPick: (t, at) => onPick(t, at) });
    box.append(stage);
    // the buckle is under the wrist: the Back and Side views carry it laid flat in a corner, so it is seen without 3D (buckleart.js)
    // it never lies over the watch: a small "Buckle" chip in the corner opens it, and it closes again on a second press
    if (face !== 'front') box.append(el('details', { class: 'strap-chip', 'data-flat-for': face }, el('summary', {}, 'Buckle'), el('figure', { class: 'strap-flat strap-flat--inset' }, svg(renderStrapFlat(d)))));
    if (face === 'front' && editing) onPick = wireParts(box, content.querySelector('svg'), d);
    if (editing && face !== 'side') wireMarkDrag(box, content.querySelector('svg'), dragMark); // the client's own marks are dragged where they are wanted
    fullMark = keepFull(box, stage);
    if (spot != null) spotlight(content.querySelector('svg'));
    refreshFull('studio', () => drawing());
  } else if (viewer) {
    closeFull('studio');
    if (!same(viewer.design, d)) { viewer.api.update(d); viewer.design = d; }
    box.append(...with3d(viewer.node, viewer.api));
    viewer.api.setPicking?.(editing);
    fullMark = keepFull(box, null);
    if (lookAt3d) { viewer.api.setView(lookAt3d); lookAt3d = null; }
  } else {
    closeFull('studio');
    box.append(drawing()); // the drawing stays until the model is ready, and if it never is
    fullMark = keepFull(box, null);
    hint.textContent = 'Building the 3D view…';
    const mine = ++mounting;
    const fallBack = () => { if (mine === mounting) hint.textContent = '3D is not available in this browser.'; };
    import('../render3d.js').then(({ mountWatch, support }) => {
      if (mine !== mounting || !box.isConnected) return;
      if (!support()) return fallBack();
      const node = el('div', { class: 'stage3d' });
      for (const child of [...box.children]) if (child.matches('.portrait')) child.remove();
      box.prepend(node);
      viewer = { api: mountWatch(node, d, wire3d(node)), node, design: d };
      if (lookAt3d) { viewer.api.setView(lookAt3d); lookAt3d = null; }
      box.append(with3d(node, viewer.api)[1]);
      viewer.api.setPicking?.(editMode()); fullMark();
      hint.textContent = '';
    }).catch((e) => { console.error('3D view:', e); fallBack(); });
  }
  const status = buildStatus(d);
  box.append(el('div', { class: 'view-switch', role: 'group', 'aria-label': 'How the watch is shown' }, flat('Front', 'front', 'The front drawing, to scale'), flat('Back', 'back', 'The back of the watch, with your engraving'), flat('Side', 'side', 'The sides of the case and the end of the crown'), tab('3D', true, 'A model you can turn'),
    el('button', { type: 'button', class: 'chip view-tab view-tab--photo', 'aria-pressed': String(wantsPhoto), title: 'A photoreal picture of this watch, like the ones on the home page', onclick: () => { if (!wantsPhoto) { photoTab = true; drawStudio(); } } }, 'Photo')), // photo
  ...(wantsPhoto ? [] : [modeSwitch()]), status);
  if (busy) box.append(el('p', { class: 'working', role: 'status' }, 'Drawing…'));
  const kept = (key) => isKept(key, journey.locks);
  return el('div', { class: 'stage' }, box, hint,
    el('div', { class: 'part-row' },
      el('div', { class: 'part-bar', role: 'toolbar', 'aria-label': 'Change a part of the watch' }, PART_KEYS.map((key) => el('button', {
        type: 'button', class: 'chip', 'data-part': key, 'aria-expanded': String(sel?.key === key), 'aria-haspopup': 'dialog',
        'aria-label': `${partName(key)}${kept(key) ? ', kept' : ''}`, title: partLabels(d)[key] ?? partName(key), onclick: () => { togglePart(key); if (key === 'buckle' && sel?.key === 'buckle' && view3d() && viewer) viewer.api.setView('buckle'); },
      }, kept(key) && lockIcon(), partName(key))),
      el('button', { type: 'button', class: 'chip chip--own', 'data-part': 'personalise', 'aria-expanded': String(sel?.key === 'personalise'), 'aria-haspopup': 'dialog', title: 'Engrave your words, add your initials, a symbol or your logo', onclick: () => (sel?.key === 'personalise' ? closePart() : openPersonalise()) }, 'Personalise'),
      el('button', { type: 'button', class: 'chip chip--own', 'data-part': 'drawings', 'aria-expanded': String(sel?.key === 'drawings'), 'aria-haspopup': 'dialog', title: 'Every drawing made for you: use one again, rename or delete', onclick: () => (sel?.key === 'drawings' ? closePart() : openPersonalise('drawings')) }, 'Drawings')),
      el('button', { type: 'button', class: 'quiet walk-start', 'aria-pressed': String(Boolean(journey.walk)), title: 'Go through every part, one at a time', onclick: () => (journey.walk ? closePart() : walkTo(0)) }, journey.walk ? 'Leave walk-through' : 'Walk me through it')));
}

const ideaFacts = (o) => [o.tier && [o.tier.label, priceRange(o.tier.estimate)].filter(Boolean).join(' · '),
  o.fit && [o.fit.diameter && `${o.fit.diameter} mm`, o.fit.thickness && `${o.fit.thickness} mm thick`, o.fit.wristMin && o.fit.wristMax && `fits ${o.fit.wristMin} to ${o.fit.wristMax} cm wrists`].filter(Boolean).join(', ')].filter(Boolean);

/** Ideas: the watch on screen and other takes on it. Similar, Bolder and Surprise me draw three new ones; "Try it" puts one on the client's own watch, Undo returns. */
function ideasColumn() {
  const version = currentVersion();
  const ideas = journey.ideas ?? [];
  const listed = ideas.some((o) => same(o.design, current())) ? ideas : [{ name: ideas.some((o) => o.name === version.name) ? 'Your watch now' : version.name /* never two cards with one name */, story: '', design: version.design, tier: version.tier, fit: version.fit }, ...ideas];
  const cards = listed.some((o) => o.art) ? [...listed.filter((o) => o.art), ...listed.filter((o) => !o.art)] : listed; // dial artwork: the drawings to choose from come first
  return el('aside', { class: 'ideas', 'aria-label': 'Ideas' },
    el('h3', {}, 'Ideas'),
    el('div', { class: 'ideas-actions' },
      el('button', { type: 'button', class: 'btn small', title: 'Three close variations of this watch, shown here. Your watch stays as it is.', onclick: () => ideaRoundOf('similar') }, 'Similar'),
      el('button', { type: 'button', class: 'btn small', title: 'Three more daring takes on this watch, shown here. Your watch stays as it is.', onclick: () => ideaRoundOf('bolder') }, 'Bolder'),
      el('button', { type: 'button', class: 'btn small ideas-surprise', title: 'Three ideas you did not ask for, each from something your watch or your words gave away. Your watch stays as it is.', onclick: () => ideaRoundOf('surprise') }, 'Surprise me')),
    el('div', { class: 'ideas-list' }, cards.map((o) => {
      const on = same(o.design, current()), facts = o.price ? [o.price] : o.special ? ideaFacts({ tier: o.tier }) : ideaFacts(o); // an idea speaks for itself: its size is the watch's own
      const tryIt = () => { if (on) return; show(o); if (o.pick) { say('house', o.pick); journey.state = { ...journey.state, ask: null, last: { kind: o.art ? 'artwork' : 'drawing' } }; journey.suggestions = o.next ?? ['Make it bigger', 'Move it lower', 'Engraved instead']; } save(); drawStudio(); };
      const photo = o.photo?.url && o.photo.show !== false;
      // what would change on the client's own watch, in plain words: the part and what it becomes
      const moves = on ? [] : (o.changes ?? []).filter((c) => c.label && c.to).slice(0, 7).map((c) => `${String(c.label).charAt(0).toUpperCase()}${String(c.label).slice(1)}: ${c.to}`);
      const flip = o.photo?.url && el('button', { type: 'button', class: 'idea-flip', 'aria-pressed': String(photo), onclick: () => { o.photo.show = !photo; save(); redrawIdeas(); } }, photo ? 'Show the drawing' : 'Show the photo');
      return el('div', { class: `idea${o.pick ? ' idea--drawing' : ''}${o.art ? ' idea--art' : ''}${on ? ' idea--on' : ''}${on && cards.length > 1 && cards.some((x) => x.special) ? ' idea--own' : ''}${o.special ? ' idea--concept' : ''}${o.surprise ? ' idea--surprise' : ''}` },
        el('button', { type: 'button', class: 'idea-main', 'aria-pressed': String(on), title: on ? `${o.name} is on screen` : `Try ${o.name} on your watch`, onclick: tryIt },
          photo ? el('span', { class: 'tile tile--photo' }, el('img', { src: o.photo.url, alt: `A photo of ${o.name}`, loading: 'lazy', decoding: 'async', onerror: () => { delete o.photo; save(); redrawIdeas(); } })) : o.art ? artTile(o.design) : tile(o.design),
          el('span', { class: 'idea-text' },
            o.surprise && el('span', { class: 'idea-tag' }, 'A surprise'),
            el('strong', {}, o.name), o.story && el('span', { class: 'idea-story' }, o.story),
            facts.map((t) => el('span', { class: 'idea-facts' }, t)), el('span', { class: 'idea-state' }, on ? 'On screen' : o.pick ? 'Use this one' : 'Try it'))),
        (o.special || o.reason || moves.length || o.cost || making.has(o) || flip) && el('div', { class: 'idea-more' },
          o.reason && el('p', { class: 'idea-reason' }, o.reason),
          o.special && el('p', { class: 'idea-special' }, o.special),
          (moves.length || o.cost) && el('details', { class: 'idea-changes' }, el('summary', {}, moves.length ? `What changes (${moves.length})` : 'What it asks of you'),
            moves.length > 0 && el('ul', {}, moves.map((t) => el('li', {}, t))),
            o.cost && el('p', { class: 'idea-cost' }, o.cost)),
          making.has(o) && el('p', { class: 'idea-making', role: 'status' }, 'Making a photo of this idea…'),
          flip));
    })));
}

const folds = new Set(); // the sections under the watch that the client opened
const fold = (id, title, ...body) => el('details', { class: 'fold', 'data-fold': id, open: folds.has(id), ontoggle: (e) => { if (e.target.open) folds.add(id); else folds.delete(id); } },
  el('summary', {}, title), el('div', { class: 'fold-body' }, body));
const budgetText = (b) => (typeof b === 'number' ? priceRange({ low: b, high: b }) : b && typeof b === 'object' ? priceRange(b.amount != null ? { low: b.amount, high: b.amount, currency: b.currency } : b) : '');

function piece() {
  const glance = (node) => (phone() ? fold('facts', 'Details', node) : node); // a phone keeps the measurements folded away under the watch
  const version = currentVersion(), d = version.design;
  const revise = (name, next, line) => { addVersion({ name, design: next }); say('house', line); save(); drawStudio(); };
  const canUndo = Boolean(undoTarget());
  const changes = (version.changes ?? []).filter((c) => c.label);
  const asked = changes.filter((c) => c.asked), moved = changes.filter((c) => !c.asked);
  const changeList = (items) => el('ul', {}, items.map((c) => el('li', {}, el('strong', {}, c.label), `: ${c.from} → ${c.to}`, c.why && el('span', { class: 'about-reason' }, ` ${c.why}`))));
  const photo = el('div', { class: 'photo-slot' }); // the photo now has its own tab on the watch (Photo)
  // photo: one menu for every picture of the watch; the 3D picture is taken from the angle on screen
  const download = downloadMenu(d, { name: version.name, watch: version.watch, face: () => (view3d() || photoTab ? 'front' : face), getView: () => (view3d() && !photoTab && viewer ? viewer.api.getView?.() ?? null : null),
    getSize: () => { const r = viewer?.node.getBoundingClientRect(); return r?.width ? [r.width, r.height] : null; }, onMakePhoto: () => { photoTab = true; drawStudio(); } });
  // a watch changed by hand (a panel, Overall) has no price level of its own: its estimate is worked out for the watch on screen, never left from an earlier one
  const estimate = priceRange(version.tier?.estimate ?? (version.applied ? rangeOf(estimateOf(version.design)) : null) ?? journey.estimate), budget = budgetText(journey.state.budget);
  const hasAbout = version.applied || version.concept || version.why?.length > 0 || changes.length > 0 || version.adjusted?.length > 0;
  const issues = validate(d).filter((i) => i.level !== 'info');

  return el('div', { class: 'bench', inert: Boolean(busy), 'aria-busy': String(Boolean(busy)) },
    el('div', { class: 'head' },
      el('div', { class: 'head-title' }, el('div', { class: 'head-name' }, el('h2', { title: version.name }, version.name), buildStatus(d, true)), keptLine(version)),
      el('div', { class: 'head-actions' },
        download,
        el('button', { type: 'button', class: 'btn small', id: 'undo', disabled: !canUndo, title: canUndo ? 'Bring back the watch you had before' : 'Nothing to undo yet', onclick: () => { if (undo()) { save(); drawStudio(); } } }, 'Undo'),
        saveButton(version, 'studio'),
        headMore(!session.user, !session.user || designs(session.user)),
        el('a', { class: 'btn small primary', href: '#dossier', title: 'See the full specification and invite watchmakers to quote' }, 'Finalise'))),
    el('div', { class: 'workbench' }, watchView(d), ideasColumn()),
    el('div', { class: 'below' },
      glance(el('div', { class: 'glance', role: 'group', 'aria-label': 'This watch at a glance' }, overallChoices(d), facts(d),
        (estimate || budget) && el('p', { class: 'estimate' }, estimate && [el('span', {}, 'Estimate '), estimate, version.tier?.label && el('span', {}, ` · ${version.tier.label}`)], estimate && budget && el('span', {}, ' · '), budget && [el('span', {}, 'Budget '), budget]),
        null)),
      hasAbout && fold('about', 'What changed', el('div', { class: 'about' },
        version.applied && el('p', { class: 'about-applied' }, version.applied),
        version.concept && el('p', { class: 'about-concept' }, version.concept),
        version.why?.length > 0 && el('ul', { class: 'about-why' }, version.why.map((t) => el('li', {}, t))),
        moved.length > 0 && el('div', { class: 'about-moved' }, el('h4', {}, 'What had to move with it'), changeList(moved)),
        asked.length > 0 && el('div', { class: 'about-moved' }, el('h4', {}, 'What you asked for'), changeList(asked)),
        version.adjusted?.length > 0 && el('div', { class: 'about-moved' }, el('h4', {}, 'Adjusted so it can be built'), el('ul', {}, version.adjusted.map((t) => el('li', {}, t)))))),
      fold('checks', issues.length ? `Checks (${issues.length})` : 'Checks', checks(d, (next) => revise(version.name, next, 'Fixed.'))),
      journey.versions.length > 1 && fold('versions', `Earlier versions (${journey.versions.length})`,
        el('div', { class: 'versions' }, journey.versions.map((v, i) =>
          el('button', { type: 'button', 'aria-label': `Version ${i + 1}: ${v.name}${i === journey.at ? ', on screen now' : ''}`, 'aria-pressed': String(i === journey.at), onclick: () => { if (i !== journey.at) { goTo(i); save(); drawStudio(); } } },
            thumb(v.design), el('span', {}, i === journey.at ? 'On screen' : `Version ${i + 1}`))).reverse())),
      photo));
}

function blankPage() {
  return el('div', { class: 'blank' }, svg(blankMark),
    el('p', {}, 'Describe your watch'),
    el('p', { class: 'blank-how' }, 'Type it in the chat, or start from a finished one.'),
    el('div', { class: 'actions' },
      el('a', { class: 'btn small', href: '#inspiration' }, 'Open the gallery'),
      journey.versions.length > 0 && el('button', { type: 'button', class: 'btn small', onclick: () => { goTo(journey.versions.length - 1); save(); drawStudio(); } }, 'Back to my last watch')));
}

// ---------- the conversation ----------
function bubble(m, last) {
  const paragraphs = String(m.text ?? '').split(/\n{2,}/).filter((t) => t.trim());
  const offer = last && m.who === 'house' && journey.component;
  return el('div', { class: `say ${m.who}` },
    m.photos?.length && el('div', { class: 'say-photos' }, m.photos.map((src) => el('img', { src, alt: 'Attached reference photo', width: 72 }))),
    paragraphs.map((t) => el('p', {}, t)),
    m.detail && el('details', { class: 'say-more' }, el('summary', {}, 'Details'), String(m.detail).split(/\n{2,}/).filter((t) => t.trim()).map((t) => el('p', {}, t))),
    m.feasibility?.length && verdicts(m.feasibility),
    offer && choiceButtons(offer, { onChoose: choose, disabled: Boolean(busy) }),
    m.note && el('p', { class: 'say-note' }, m.note),
    m.signin && !session.user && el('button', { type: 'button', class: 'btn small', onclick: () => signIn('studio') }, 'Sign in'));
}
const WELCOME = { who: 'house', text: 'Tell me about the watch you want. I draw it at once, and every message changes it.' };

let drawnLog = -1;
function drawLog() {
  const log = $('log'), away = log.scrollHeight - log.scrollTop - log.clientHeight;
  const lines = journey.log.length ? journey.log : [WELCOME];
  log.replaceChildren(...lines.map((m, i) => bubble(m, i === lines.length - 1)),
    ...(busy ? [el('div', { class: 'say house say--pending', role: 'status' }, 'Thinking…')] : []));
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
  note.textContent = text;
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
  setChat(stacked() ? { sheet: true } : { closed: false }); // the preview lives in the chat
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
const CHAT = { width: 320, closed: false, sheet: false, sized: false, tall: 0 }; // `sheet`: on a phone, whether the conversation is open over the watch; `sized`: the client set the width; `tall`: the sheet's height, once dragged
const chatStored = storage.get('atelier.chat', {});
const chat = { ...CHAT, ...chatStored, sized: chatStored.sized ?? (Number(chatStored.width) > 0 && Number(chatStored.width) !== CHAT.width) };
const stacked = () => matchMedia('(max-width: 987px)').matches; // on phones and small tablets the chat sits under the watch
function setChat(patch, remember = true) {
  Object.assign(chat, patch);
  const studio = $('view-studio');
  chat.width = Math.min(560, Math.max(260, Math.round(Number(chat.width) || CHAT.width)));
  chat.closed = Boolean(chat.closed);
  chat.sheet = Boolean(chat.sheet);
  const phone = stacked(), closed = phone ? !chat.sheet : chat.closed;
  chat.sized = Boolean(chat.sized);
  chat.tall = Math.max(0, Math.round(Number(chat.tall) || 0)) && Math.min(Math.round(innerHeight * 0.6), Math.max(96, Math.round(Number(chat.tall))));
  // Until the client drags it, the chat is about a quarter of the window, so the watch keeps most of the screen at every width.
  studio.style.setProperty('--chat', chat.sized ? `${chat.width}px` : 'clamp(284px, 23vw, 320px)');
  if (chat.tall) studio.style.setProperty('--sheet-tall', `${chat.tall}px`); else studio.style.removeProperty('--sheet-tall');
  studio.classList.toggle('chat-closed', closed);
  $('chat-open').hidden = phone || !chat.closed;
  $('chat-close').textContent = phone ? (chat.sheet ? 'Close' : 'Chat') : 'Hide';
  $('chat-close').setAttribute('aria-expanded', String(!closed));
  $('chat-grip').setAttribute('aria-valuenow', String(chat.width));
  if (remember) storage.set('atelier.chat', { width: chat.width, closed: chat.closed, sheet: chat.sheet, sized: chat.sized, tall: chat.tall });
}
function initChat() {
  const grip = $('chat-grip');
  let from = null;
  grip.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return;
    grip.setPointerCapture(e.pointerId);
    from = { x: e.clientX, width: Math.round($('chat').getBoundingClientRect().width) || chat.width };
    document.body.classList.add('resizing');
    e.preventDefault();
  });
  grip.addEventListener('pointermove', (e) => {
    if (!from) return;
    setChat({ width: from.width + (e.clientX - from.x), sized: true }, false);
  });
  const drop = () => { if (!from) return; from = null; document.body.classList.remove('resizing'); setChat({}); };
  grip.addEventListener('pointerup', drop);
  grip.addEventListener('pointercancel', drop);
  grip.addEventListener('dblclick', () => setChat({ width: CHAT.width, sized: false }));
  grip.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: -20, ArrowRight: 20 }[e.key];
    if (!step) return;
    e.preventDefault();
    setChat({ width: (chat.sized ? chat.width : Math.round($('chat').getBoundingClientRect().width)) + step, sized: true });
  });
  // On a phone the open conversation is a sheet: its top edge is dragged to make it taller or shorter, and the height is remembered.
  const lift = $('chat-sheet-grip');
  let rise = null;
  const tallNow = () => Math.round($('log').getBoundingClientRect().height);
  lift.addEventListener('pointerdown', (e) => { if (e.button > 0) return; lift.setPointerCapture(e.pointerId); rise = { y: e.clientY, tall: tallNow() }; e.preventDefault(); });
  lift.addEventListener('pointermove', (e) => { if (rise) setChat({ tall: Math.max(96, rise.tall - (e.clientY - rise.y)) }, false); });
  const settle = () => { if (!rise) return; rise = null; setChat({}); };
  lift.addEventListener('pointerup', settle);
  lift.addEventListener('pointercancel', settle);
  lift.addEventListener('dblclick', () => setChat({ tall: 0 }));
  lift.addEventListener('keydown', (e) => {
    const step = { ArrowUp: 32, ArrowDown: -32 }[e.key];
    if (!step) return;
    e.preventDefault();
    setChat({ tall: Math.max(96, tallNow() + step) });
  });
  $('chat-close').addEventListener('click', () => {
    if (stacked()) { setChat({ sheet: !chat.sheet }); if (chat.sheet) { $('canvas').scrollTop = 0; drawLog(); } return; }
    setChat({ closed: true });
    $('chat-open').focus();
  });
  $('chat-peek').addEventListener('click', () => { setChat({ sheet: true }); $('canvas').scrollTop = 0; drawLog(); });
  addEventListener('resize', () => { setChat({}, false); placePanel(); });
  // A phone's keyboard covers the bottom of the page without telling it: the studio is fitted to what can really be seen,
  // so the message box stays above the keyboard and a strip of the watch stays above the message box.
  const seen = window.visualViewport;
  let tallest = 0, fitWide = 0; // the keyboard is up when much less can be seen than before, at the same width
  const fit = () => { const h = Math.round(seen.height); document.documentElement.style.setProperty('--seen', `${h}px`); if (innerWidth !== fitWide) { fitWide = innerWidth; tallest = 0; } tallest = Math.max(tallest, h); document.documentElement.classList.toggle('keys-open', h < tallest - 150 && stacked()); if (seen.offsetTop) scrollTo(0, 0); placePanel(); };
  if (seen) { seen.addEventListener('resize', fit); seen.addEventListener('scroll', fit); fit(); }
  // the page is laid out differently on a phone (the measurements fold away): crossing that width draws it again
  matchMedia('(max-width: 987px)').addEventListener('change', () => drawStudio());
  $('canvas').addEventListener('scroll', placePanel, { passive: true });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && sel && !$('view-studio').hidden && !document.querySelector('dialog[open]')) { e.preventDefault(); closePart(); } });
  $('chat-open').addEventListener('click', () => { setChat({ closed: false }); $('brief').focus(); });
  setChat({}, false);
}

// ---------- drawing the studio ----------
let drawn = { kind: '', id: null };
export function drawStudio() {
  if ($('view-studio').hidden) return;
  resumeAfterSignIn();
  upgradeVersionNotes();
  const chips = busy ? [] : journey.suggestions.length ? journey.suggestions : current() ? NEXT : PROMPTS;
  $('suggestions').replaceChildren(...chips.map((t) => el('button', { class: 'chip', type: 'button', title: 'Send this to the designer', onclick: () => ask(t) }, ...(t.includes(' · ') ? [el('strong', {}, t.split(' · ')[0]), el('small', {}, t.split(' · ').slice(1).join(' · '))] : [t]))));
  $('suggestions').hidden = !chips.length;
  if (journey.scope && !PART_KEYS.includes(journey.scope)) journey.scope = null;
  const about = current() ? journey.scope : null;
  $('scope').hidden = !about;
  $('scope').replaceChildren(...(about ? [`About: ${partName(about)}`, el('button', { type: 'button', 'aria-label': `Stop writing about ${partNoun(about)}`, title: 'Write about the whole watch', onclick: () => { journey.scope = null; save(); drawStudio(); $('brief').focus(); } }, '×')] : []));
  $('brief').placeholder = about ? `About ${partNoun(about)}…` : current() ? 'Say what to change…' : 'Describe your watch…';
  const lastWords = journey.log.findLast((m) => m.who === 'house')?.text ?? WELCOME.text;
  $('chat-peek').replaceChildren(el('span', {}, busy ? 'Thinking…' : lastWords), el('b', {}, 'Chat'));
  $('send').disabled = Boolean(busy);
  $('stop').hidden = !busy;
  $('restart').hidden = Boolean(busy);
  drawPhotos();
  drawLog(); // after the message box has its final height, so a new reply is scrolled fully into view

  const canvas = $('canvas'), top = canvas.scrollTop;
  const version = currentVersion();
  const kind = version ? 'piece' : busy ? 'thinking' : 'blank';
  let body;
  if (version) body = piece();
  else if (busy) body = el('div', { class: 'blank thinking', role: 'status' }, svg(blankMark), el('p', {}, 'Drawing…'));
  else body = blankPage();
  if (!version) { dropViewer(); closeFull('studio'); resetZoom(stageZoom); sel = null; }
  if (version && drawn.kind && drawn.id !== version.id) body.classList.add('bench--new'); // a new watch settles in
  canvas.replaceChildren(body);
  // The page stays where the client left it; only a different kind of page starts from the top.
  canvas.scrollTop = kind === drawn.kind ? top : 0;
  if (version && drawn.kind && drawn.id !== version.id && (drawn.kind === 'piece' || stacked())) revealWatch(canvas);
  drawn = { kind, id: version?.id ?? null };
  drawPanel();
}
/** After a change, make sure the changed watch can be seen. */
function revealWatch(canvas) {
  const watch = canvas.querySelector('.viewer');
  if (!watch) return;
  const c = canvas.getBoundingClientRect(), s = watch.getBoundingClientRect();
  const seen = Math.min(c.bottom, s.bottom) - Math.max(c.top, s.top);
  if (seen >= s.height * 0.8) return;
  // Wide screens return to the top; a phone lines the watch up under the pinned buttons.
  const top = stacked() ? 0 : 0;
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
const SMALL = '(max-width: 610px) 50vw, (max-width: 1199px) 34vw, 420px', BIG = '(max-width: 610px) 100vw, 50vw'; // how wide a card's photograph is shown
function cardArt(id, design) {
  const known = flatPhoto(id);
  if (known) { // a photographed watch never paints as a drawing first: its own ground holds the place until the photograph is in
    const art = ground(el('span', { class: 'watch-card-art watch-card-art--photo watch-card-art--flat watch-card-art--wait' }), design);
    const image = el('img', { alt: '', decoding: 'async', loading: 'lazy', width: known.width, height: known.height });
    image.addEventListener('load', () => art.classList.remove('watch-card-art--wait'));
    image.addEventListener('error', () => { art.classList.remove('watch-card-art--photo', 'watch-card-art--flat', 'watch-card-art--wait'); art.replaceChildren(thumb(design)); });
    art.append(image);
    queueMicrotask(() => { image.sizes = art.closest('.watch-card--featured') ? BIG : SMALL; image.srcset = known.srcset; image.src = known.src; }); // once its card says how large it is shown
    photosReady.then(() => { const entry = Object.hasOwn(photoIndex, id) ? photoIndex[id] : null; if (entry?.alt) image.alt = String(entry.alt); });
    return art;
  }
  const art = ground(el('span', { class: 'watch-card-art' }, thumb(design)), design);
  photosReady.then(() => {
    const entry = Object.hasOwn(photoIndex, id) ? photoIndex[id] : null;
    const file = typeof entry === 'string' ? entry : entry?.file;
    if (typeof file !== 'string' || !/^[\w][\w.-]*\.(png|jpe?g|webp|avif)$/i.test(file)) return;
    const drawing = art.firstElementChild;
    const flat = flatPhoto(id); // the same photograph on a white backdrop, so it takes the card's ground
    const image = el('img', { alt: String(entry?.alt ?? ''), decoding: 'async', ...(flat && { width: flat.width, height: flat.height }) });
    image.addEventListener('load', () => { art.classList.add('watch-card-art--photo'); art.classList.toggle('watch-card-art--flat', Boolean(flat)); art.replaceChildren(image); });
    image.addEventListener('error', () => { art.classList.remove('watch-card-art--photo', 'watch-card-art--flat'); art.replaceChildren(drawing); });
    // Fetched only when the card comes near the screen; the drawing holds its place meanwhile.
    const fetchIt = () => { if (flat) { image.sizes = art.closest('.watch-card--featured') ? BIG : SMALL; image.srcset = flat.srcset; image.src = flat.src; } else image.src = `img/watches/${file}`; };
    if (typeof IntersectionObserver !== 'function') return fetchIt();
    const near = new IntersectionObserver((seen) => { if (seen.some((x) => x.isIntersecting)) { near.disconnect(); fetchIt(); } }, { rootMargin: '377px' });
    near.observe(art);
  });
  return art;
}
/** One card for every list of starting watches: the picture fills it, the name sits under it. A featured card is larger where there is room. */
const watchCard = ({ id, kind, name, story, design, start, featured = false }) => el('button', { type: 'button', class: `watch-card${featured ? ' watch-card--featured' : ''}`, onclick: start },
  cardArt(id, design), el('strong', {}, name), el('span', { class: 'watch-card-story' }, story));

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
  ['material', 'Metal', 'Any metal', () => Object.entries(CASE_MATERIALS).filter(([v]) => inGallery('caseMaterial').has(v)).map(([v, m]) => [v, m.name])],
];
let galleryFilter = {};

export function drawInspiration(ctx) {
  const grid = el('div', { class: 'watch-grid watch-grid--gallery' });
  const count = el('p', { class: 'meta gallery-count', role: 'status' });
  const search = el('input', { type: 'search', class: 'gallery-search', placeholder: 'Search', 'aria-label': 'Search the gallery', value: galleryFilter.query ?? '', oninput: (e) => set({ query: e.target.value }) });
  const moods = el('div', { class: 'chips gallery-moods', role: 'group', 'aria-label': 'Kind of watch' });
  const selects = FILTERS.map(([key, label, any, options]) => {
    const node = el('select', { 'aria-label': label, onchange: (e) => set({ [key]: e.target.value }) }, el('option', { value: '' }, any), options().map(([v, t]) => el('option', { value: v }, t)));
    node.value = galleryFilter[key] ?? '';
    return node;
  });
  const clear = el('button', { type: 'button', class: 'quiet', onclick: () => { galleryFilter = {}; search.value = ''; selects.forEach((s) => { s.value = ''; }); draw(); } }, 'Clear filters');
  function set(patch) { galleryFilter = { ...galleryFilter, ...patch }; draw(); }
  function draw() {
    const found = filterInspiration(galleryFilter);
    moods.replaceChildren(...[['', 'All'], ...Object.entries(MOODS)].map(([v, t]) =>
      el('button', { type: 'button', class: 'chip', 'aria-pressed': String((galleryFilter.mood ?? '') === v), onclick: () => set({ mood: v }) }, t)));
    clear.hidden = !Object.values(galleryFilter).some(Boolean);
    count.textContent = found.length === INSPIRATION.length ? `All ${INSPIRATION.length} watches` : `${found.length} of ${INSPIRATION.length} watches`;
    let pictured = 0; // every other photographed watch is shown large, for rhythm
    grid.replaceChildren(...(found.length ? found.map((e) => { const card = inspirationCard(e, ctx.go); const big = card.classList.toggle('watch-card--featured', Boolean(flatPhoto(e.id)) && pictured++ % 2 === 0); card.querySelector('img')?.setAttribute('sizes', big ? BIG : SMALL); return card; })
      : [el('div', { class: 'state state--empty' }, el('p', {}, 'Nothing matches. Try fewer filters.'),
        el('a', { class: 'btn small', href: '#studio' }, 'Describe it instead'))]));
  }
  const siteFilters = el('div', { class: 'gallery-filters' }, moods, el('div', { class: 'filters' }, search, selects, clear));
  // maker gallery (begin): watchmakers' own designs and the filter between theirs and Trait's. See ui/makergallery.js.
  const byMakers = makerGallery(ctx, (show) => { for (const node of [siteFilters, count, grid]) node.hidden = !show; });
  // maker gallery (end)
  ctx.root.replaceChildren(...pageHead('', 'Gallery', 'Pick one to start from. Everything about it can change.'), byMakers, siteFilters, count, grid);
  draw();
}

/** Wire the static studio and home markup once. */
export function initStudio() {
  initChat();
  // The sentence on the home page: its words open the studio and are drawn at once. Left empty, it is a blank page.
  $('hero-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const brief = $('hero-brief').value.trim() || ($('hero-brief').dataset.example ?? '').trim(); // left empty, the example on show is drawn
    if (askToSignIn({ brief, fresh: true })) return; // the sentence is kept, and drawn right after sign-in
    resetJourney();
    $('hero-brief').value = '';
    openStudio('studio');
    if (brief) ask(brief);
  });
  // Six to start from: those with a photograph first.
  const starts = [...Object.entries(PRESETS).map(([id, p]) => { const design = autofix({ ...DEFAULT_DESIGN, ...p.patch }).design; return { id, name: p.label, story: p.line, design, start: () => { resetJourney(); keep(p.label, design, null, p.line); openStudio('studio'); } }; }),
    ...INSPIRATION.map((entry) => ({ id: entry.id, name: entry.name, story: entry.story, design: inspirationDesign(entry), start: () => { startFrom(entry); openStudio('studio'); } }))];
  let rowIds = '';
  const row = () => {
    const pictured = (e) => Boolean(flatPhoto(e.id)) || Boolean(photoIndex && Object.hasOwn(photoIndex, e.id));
    const shown = [...starts.filter(pictured), ...starts.filter((e) => !pictured(e))].slice(0, 9);
    if (shown.map((e) => e.id).join() === rowIds) return; // nothing new to show: the cards on the page stay, with their photographs
    rowIds = shown.map((e) => e.id).join();
    $('templates').replaceChildren(...shown.map((e, i) => watchCard({ ...e, featured: i === 0 })));
  };
  row();
  photosReady.then(row);
  mountHero((id) => starts.find((e) => e.id === id));
  $('inspiration-all').textContent = `See all ${INSPIRATION.length}`;

  $('restart').addEventListener('click', () => { resetJourney(); drawStudio(); $('brief').focus(); });
  $('stop').addEventListener('click', () => busy?.abort());
  $('brief-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const photos = pending;
    const brief = $('brief').value.trim() || (photos.length ? 'Take inspiration from this photo.' : '');
    if (busy) return;
    if (!brief) { $('brief').focus(); return photoNote('Write a few words first, or add a photo.', 'error'); }
    if (photos.length && !confirmed) {
      photoNote('Tick the box above, then press Send.', 'error');
      $('photo-confirm').classList.add('photo-confirm--needed');
      return $('photo-ok').focus();
    }
    // a message written while a part is chosen is about that part
    const about = current() && journey.scope && PART_KEYS.includes(journey.scope) ? journey.scope : null;
    if (askToSignIn({ brief, ...(about && sel?.key === about && { scoped: about }) })) return; // the words stay in the box, the photo stays attached
    $('brief').value = '';
    pending = [];
    noted = ['', ''];
    if (about && sel?.key !== about) journey.scope = null;
    ask(about ? `About ${partNoun(about)}: ${brief}` : brief, photos);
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
