// Dial artwork drawn for the client by the picture service: a whole-dial engraving, a scene, "like this photo".
// The same four steps as every drawing (drawings.js): options are made, shown on the client's own watch, one is chosen,
// and only then is it on the watch; every option is kept in My drawings. This file is the plain part: reading the
// request, building the options from the pictures the server made, and changing an artwork already placed.
// The small figures of the library (figures.js) remain as "simple marks". No renderer and no network in here.
import { normalize, derive, autofix } from './engine.js';
import { readDetails, writeDetails, cleanDetail, deriveDetails, describeDetail, artStored, ART_TECHNIQUES, ART_CLEAR } from './details.js';
import { withCandidate, drawingAnswer, offer as stockOffer } from './drawings.js';
import { figureIn } from './figures.js';
import { hexOf, lumaOf } from './colours.js';

const cap = (t) => `${String(t).charAt(0).toUpperCase()}${String(t).slice(1)}`;
const r1 = (n) => Math.round(n * 10) / 10;
const NUMBER = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six'];

export const SIGN_IN = 'Sign in to have artwork drawn for your dial';
export const BUSY = 'The artwork service is busy, try again';
export const ARTWORK_CHIPS = ['Use the first one', 'Make three more', 'Simple marks instead'];

const ART_WORD = /\b(art ?works?|engravings?|hand[- ]engrav\w*|engraved (?:dial|scene|art\w*|picture|design)|scroll ?work|acanthus|filigree|arabesque|guilloch\w*|bas[- ]relief|relief|miniature|mural|illustrations?|etch(?:ing|ed)|tattoo|scenes?|portraits?|landscapes?)\b/;
const WHOLE = /\b(?:whole|entire|full|across the|fill(?:s|ing)? the|cover(?:s|ing)? the|all over the)\s+(?:whole |entire )?(?:dial|face)\b|\bfull[- ]dial\b|\bdial (?:is|as) (?:a|an|one) (?:\w+ )?(?:artwork|engraving|picture|scene)\b/;
const LIKE_PHOTO = /\b(?:like|as in|similar to|close to|same as|from|in the style of|inspired by|match(?:es|ing)?|copy)\b[^.]{0,30}\b(?:photo|picture|image|reference|attached|attachment|this one|that one)\b|\b(?:photo|picture|image|reference)\b[^.]{0,12}\battached\b/;
const RICHER = /\b(?:more (?:detail(?:ed|s)?|realistic|real|intricate|elaborate|like (?:the|a) real)|not (?:an? )?(?:icons?|clip ?art|simple|stock|pictograms?)|real (?:art\w*|drawing|engraving)|proper (?:art\w*|drawing|engraving)|draw it properly|hand[- ]drawn|bespoke (?:art\w*|drawing))\b/;
const DIALISH = /\b(dial|face|drawings?|engrav\w*|art\w*|lion|design on|picture on|emblem|motif)\b/;
const SMALL = /\b(small|little|tiny|discreet|subtle|icon|pictogram|simple mark|logo)\b|\b(?:at|under|below|above|near) (?:the )?(?:12|6|3|9|twelve|six|three|nine)\b/;
/**
 * Is this a request for a drawn artwork, beyond a small figure from the library?
 * `photo`: a reference photo is at hand (attached now, or earlier in this conversation). `waiting`: drawings are waiting to be chosen.
 */
export function wantsArtwork(words, { photo = false, waiting = false } = {}) {
  const w = String(words ?? '').toLowerCase().replace(/[“”"]/g, '').trim();
  if (!w || w.split(/\s+/).length > 90) return false;
  if (/\b(remove|delete|take (?:off|away|out)|get rid of|no more|without)\b[^.]{0,20}\b(art\w*|engraving|drawing|picture)\b/.test(w)) return false;
  if (/\bsimple marks?\b/.test(w)) return false;
  const subject = Boolean(figureIn(w)?.exact);
  if (photo && LIKE_PHOTO.test(w) && (DIALISH.test(w) || subject || waiting)) return true;
  if (waiting && (RICHER.test(w) || (photo && /\b(photo|picture|reference)\b/.test(w)))) return true;
  if (RICHER.test(w) && (DIALISH.test(w) || subject)) return true;
  if (SMALL.test(w) && !WHOLE.test(w)) return false;
  // a case back, a rotor or a bezel engraving is not a dial artwork (yet): the library and the engraving lines answer those
  if (/\b(case ?back|on the back|rotor|bezel|bracelet|links?|buckle|clasp|crown)\b/.test(w) && !/\bdial\b/.test(w)) return false;
  if (ART_WORD.test(w) && (/\bdial\b|\bface\b/.test(w) || WHOLE.test(w)) && (subject || /\b(of|with|showing|a|an)\b/.test(w))) return true;
  if (WHOLE.test(w) && subject) return true;
  return false;
}

/** How and where the words ask for the artwork: { technique (as the service is asked), made (as the dial detail says it), coverage, ink, clear }. */
export function readWish(words, design) {
  const w = String(words ?? '').toLowerCase(), d = normalize(design);
  const technique = /\blaser\b/.test(w) ? 'laser' : /\b(bas[- ]relief|relief|emboss\w*|raised|sculpt\w*)\b/.test(w) ? 'relief' : /\benamel\w*|\bpainted\b|\bpainting\b|\bminiature\b/.test(w) ? 'enamel' : /\bguilloch/.test(w) && !/\b(lion|animal|head|portrait|scene)\b/.test(w) ? 'guilloche' : /\bprint(?:ed)?\b/.test(w) ? 'print' : 'engraving';
  const made = technique === 'guilloche' ? 'engraving' : technique;
  const coverage = /\bmedallion\b|\b(?:in|at) the (?:centre|center|middle)\b/.test(w) ? 'medallion' : /\b(?:between|inside|within) the (?:hour )?(?:markers|indices|indexes|numerals|numbers|hours)\b/.test(w) ? 'between'
    : /\bleft (?:half|side)\b/.test(w) ? 'left' : /\bright (?:half|side)\b/.test(w) ? 'right' : /\b(?:upper|top) half\b/.test(w) ? 'upper' : /\b(?:lower|bottom) half\b/.test(w) ? 'lower' : 'full';
  const light = lumaOf(hexOf(d.dialColor) || '#888888') > 0.42;
  const ink = made === 'relief' ? 'relief' : /\b(?:light|white|silver|bright|pale) (?:line|on dark)\b/.test(w) ? 'light' : /\b(?:dark|black) (?:line|on light)\b/.test(w) ? 'dark' : light ? 'dark' : 'light';
  const clear = ['centre', ...(/\bclear of the (?:hour )?markers\b|\bkeep the markers clear\b/.test(w) ? ['markers'] : []), ...(derive(d).subdials?.list?.length ? ['subdials'] : []), 'date'];
  return { technique, made, coverage, ink, clear };
}

/** A short name for what the words ask to be drawn: "Lion artwork". */
export function subjectOf(words) {
  const fig = figureIn(String(words ?? '').toLowerCase());
  return fig?.exact ? `${cap(fig.said.replace(/[’']s$/, ''))} artwork` : 'Dial artwork';
}

/** The dial detail for one picture the server made. Null when the address is not one of the server's own. */
export function artworkDetail(image, wish, { subject = 'Dial artwork' } = {}) {
  if (!artStored(image)) return null;
  return cleanDetail({ kind: 'art', host: 'dial', image, subject, fit: wish.coverage, technique: wish.made, ink: wish.ink, clear: wish.clear, opacity: 0.92, luma: 0.8 });
}

/** One sentence for a placed artwork: only what its data says. */
export function artSentence(design) {
  const d = normalize(design), q = deriveDetails(d, derive(d)).find((p) => p.kind === 'art');
  return q ? `${cap(describeDetail(q))}.` : 'The artwork could not be placed.';
}
/** What already stands on this dial where an artwork will lie, in words. */
export function standsOver(design) {
  const d = normalize(design), out = [];
  if (d.markers !== 'none') out.push(/arabic|roman|breguet|numeral/.test(String(d.markers)) ? 'numerals' : 'hour markers');
  if (derive(d).subdials?.list?.length) out.push('small dials');
  return out;
}
/**
 * The knock-on of a whole-dial artwork: the markers stand over it. The ways out, each a drawn watch:
 * the artwork inside the markers, or the dial without hour markers. Returns [{ name, story, design }].
 */
export function artworkWays(design) {
  const d = normalize(design), list = readDetails(d.details), at = list.findIndex((m) => m.kind === 'art');
  if (at < 0 || d.markers === 'none') return [];
  const out = [], m = list[at];
  if (m.fit === 'full') { const inside = list.map((q, i) => (i === at ? { ...q, fit: 'between' } : q)); out.push({ name: 'Artwork inside the markers', story: 'The markers keep a plain ring of their own', design: autofix(normalize({ ...d, details: writeDetails(inside) })).design }); }
  out.push({ name: 'Without hour markers', story: 'The artwork alone tells the hours', design: autofix(normalize({ ...d, markers: 'none' })).design });
  return out.filter((o) => JSON.stringify(o.design) !== JSON.stringify(d));
}
const NEXT = ['Artwork inside the markers', 'Remove the hour markers', 'Make the artwork calmer'];
const pickLine = (design) => { const over = standsOver(design).filter((t) => t !== 'small dials'); return `Placed. ${artSentence(design)}${over.length ? ` Your ${over.join(' and ')} stand over it: say “artwork inside the markers” or “remove the hour markers”, or keep them.` : ''} Also: “smaller”, “turn it 10 degrees”, “deeper”, “in relief”.`.slice(0, 398); };

/**
 * The reply that offers the drawings the server made: each on the client's own watch, nothing changed until one is chosen.
 * `images`: the server's addresses. `left`: how many pictures the client can still have made today.
 */
export function artworkOffer({ images, words, wish, current, page = 0, left = null, cached = false, reference = false }) {
  const rest = normalize(current), subject = subjectOf(words);
  const cands = images.map((image, i) => { const detail = artworkDetail(image, wish, { subject }); return detail && { name: `Option ${page * 3 + i + 1}`, note: 'Drawn for your dial', details: [detail], source: 'artwork' }; }).filter(Boolean);
  const options = cands.map((cand) => ({ cand, fixed: withCandidate(rest, cand) })).filter(({ fixed }) => readDetails(fixed.design.details).some((m) => m.kind === 'art'));
  const n = options.length;
  const leftNote = left == null ? '' : left > 0 ? `${left} ${left === 1 ? 'picture' : 'pictures'} left today.` : 'That was your last picture for today.';
  const head = `${NUMBER[n] ?? n} ${n === 1 ? 'artwork' : 'artworks'} drawn for your dial${reference ? ', in the manner of your photo (an original drawing: no name, logo or signature of another house is copied)' : ''}, each shown on your own watch under your hands and markers.`;
  return {
    message: `${head} Which one shall I use? Your watch is unchanged until you choose.`,
    short: [head, 'Which one shall I use? Nothing changes until you choose.'],
    note: [leftNote, cached && 'These were already drawn for you: they cost nothing again.'].filter(Boolean).join(' '),
    options: options.map(({ cand, fixed }) => ({ name: cand.name, story: cand.note, concept: artSentence(fixed.design), why: [artSentence(fixed.design)], design: fixed.design, adjusted: fixed.applied.map((a) => a.message), pick: pickLine(fixed.design), art: true, next: NEXT })),
    suggestions: ARTWORK_CHIPS,
    ask: { kind: 'drawing', subject, items: options.map(({ cand }) => cand), rest, page, mode: 'artwork', words: String(words).slice(0, 400), artwork: { wish, reference: Boolean(reference), left } },
    drawings: { subject: String(words).slice(0, 48), items: options.map(({ cand }) => ({ name: `${subject}, ${cand.name.toLowerCase()}`, details: cand.details })) },
  };
}

/** The simple marks of the library for these words, offered under `lead`; or the lead alone with what to say. */
export function simpleMarks(words, current, lead = '') {
  const fig = figureIn(String(words ?? '').toLowerCase());
  if (fig && current) {
    const out = stockOffer({ seed: { kind: 'figure', host: 'dial', figure: fig.id, subject: '', technique: 'engraved', treatment: 'line', colour: '' }, rest: normalize(current), current: normalize(current), words, lead: `${lead}${lead ? ' ' : ''}Simple marks from the library: ` });
    if (out.options.length) return out;
  }
  return { message: `${lead}${lead ? ' ' : ''}Simple marks from the library are always there: say “a lion”, “an anchor”, “a star” or “a crown” and I will show them on your watch.`, options: [], suggestions: ['A lion', 'An anchor', 'A star'] };
}

/**
 * The client's words while artworks wait to be chosen: { pick: i } | { more: true } | { marks: true } | { cancel: true } | null.
 */
export function artworkAnswer(words, ask) {
  if (ask?.kind !== 'drawing' || !ask.artwork) return null;
  const w = String(words ?? '').toLowerCase().trim();
  if (/\bsimple marks?\b|\bstock (?:marks?|icons?|figures?)\b|\bfrom the library\b/.test(w)) return { marks: true };
  if (/^make (?:\w+ )?more\b|^(?:three|3) more\b|\btry again\b|^again$|^redraw\b|^draw (?:\w+ )?(?:more|again|others)\b/.test(w)) return { more: true };
  const a = drawingAnswer(words, ask);
  if (!a) return null;
  if (a.pick != null) return { pick: a.pick };
  if (a.cancel) return { cancel: true };
  if (a.upload) return { upload: true };
  return { more: true }; // more options, another style, more like one of them: a new round is drawn
}

/** The reply once an option is chosen: the artwork is placed, and the ways round what it runs into wait at the side. */
export function placeArtwork(ask, index, current) {
  const cand = ask.items[index];
  const fixed = withCandidate(ask.rest ?? current, cand);
  if (!readDetails(fixed.design.details).some((m) => m.kind === 'art')) return { message: `“${cand.name}” cannot be laid on this dial as it is now: ${fixed.applied.map((a) => a.message).join(' ') || 'there is no room for it'} Choose another, or say “make three more”.`, options: [], suggestions: ARTWORK_CHIPS, ask };
  const line = artSentence(fixed.design), ways = artworkWays(fixed.design);
  return {
    message: pickLine(fixed.design), short: [`Placed. ${line}`, ways.length ? 'Two other ways with your markers wait at the side.' : 'Say “smaller”, “move it left”, “deeper” or another technique.'],
    options: [{ name: 'Your watch, revised', story: '', design: fixed.design, adjusted: fixed.applied.map((a) => a.message), why: [line] }, ...ways],
    inPlace: true, applied: line, suggestions: NEXT, placed: { name: cand.name, details: cand.details },
  };
}

// ---------- an artwork already on the dial is changed directly ----------
const ABOUT = /\b(art ?work|art|engraving|drawing|picture|design on the dial|etching|relief|medallion)\b/;
/**
 * "smaller", "turn the artwork 15 degrees", "move it left", "inside the markers", "laser etched", "deeper", "light line",
 * "keep it clear of the date", "remove the hour markers", "remove the artwork". `recent`: the last turn was about the artwork.
 * Returns { design, message, removed? } or null when the words are not about the placed artwork.
 */
export function artworkEdit(words, design, { recent = false } = {}) {
  const w = String(words ?? '').toLowerCase().trim().replace(/[“”"]/g, '');
  const d = normalize(design), list = readDetails(d.details), at = list.findIndex((m) => m.kind === 'art' && (artStored(m.image) || m.ink));
  if (at < 0 || !w || w.split(/\s+/).length > 14) return null;
  const subject = String(list[at].subject ?? '').toLowerCase().split(' ')[0];
  const about = ABOUT.test(w) || (subject && subject !== 'dial' && w.includes(subject)) || (recent && (/\b(it|that)\b/.test(w) || w.split(/\s+/).length <= 4));
  const markersOnly = /^(?:please )?(?:remove|no|without|drop|lose|take (?:off|away|out)) (?:the |my )?(?:hour )?(?:markers|indices|numerals|numbers)\b/.test(w);
  if (!about && !markersOnly) return null;
  if (/\b(case|strap|bracelet|hands?|bezel|crown|crystal)\b/.test(w) && !ABOUT.test(w)) return null;
  const done = (patch, did, extra = {}) => { const fixed = autofix(normalize({ ...d, ...extra, details: writeDetails(patch ? list.map((m, i) => (i === at ? { ...m, ...patch } : m)) : list) })); return { design: fixed.design, message: `Done: ${did}. ${artSentence(fixed.design)}`, adjusted: fixed.applied.map((q) => q.message) }; };
  if (markersOnly) return d.markers === 'none' ? null : done(null, 'the hour markers are removed and the artwork tells the hours alone', { markers: 'none' });
  if (/\b(remove|delete|take (?:off|away|out)|get rid of|no more|without)\b/.test(w) && !/\bmarkers|numerals|clear\b/.test(w)) { const fixed = autofix(normalize({ ...d, details: writeDetails(list.filter((_, i) => i !== at)) })); return { design: fixed.design, removed: true, message: 'Done: the artwork is removed from the dial. It stays in My drawings.', adjusted: fixed.applied.map((q) => q.message) }; }
  const m = list[at], patch = {}, did = [];
  const a = derive(d).dialD / 2, big = /\b(much|a lot|far|twice|way)\b/.test(w) ? 1.5 : /\b(a bit|a little|slightly|a touch)\b/.test(w) ? 1.08 : 1.2;
  if (/\b(bigger|larger|enlarge|grow)\b/.test(w)) { patch.scale = Math.round(Math.min(2, (m.scale ?? 1) * big) * 100) / 100; did.push('the artwork is larger'); }
  else if (/\b(smaller|shrink|reduce)\b/.test(w)) { patch.scale = Math.round(Math.max(0.4, (m.scale ?? 1) / big) * 100) / 100; did.push('the artwork is smaller'); }
  const deg = w.match(/(-?\d{1,3})\s*(?:degrees?|°)/), turning = /\b(turn|rotate|tilt|spin)\b/.test(w);
  if (turning || deg) { const by = (deg ? Number(deg[1]) : 15) * (/\b(anti|counter|left)\b/.test(w) ? -1 : 1); patch.angle = (((m.angle ?? 0) + by + 540) % 360) - 180; did.push(`the artwork is turned ${Math.abs(by)} degrees ${by < 0 ? 'anticlockwise' : 'clockwise'}`); }
  else if (/\b(move|shift|slide|nudge)\b/.test(w)) {
    const step = a * (/\b(a bit|a little|slightly)\b/.test(w) ? 0.06 : 0.12), dx = /\bleft\b/.test(w) ? -step : /\bright\b/.test(w) ? step : 0, dy = /\b(up|higher)\b/.test(w) ? -step : /\b(down|lower)\b/.test(w) ? step : 0;
    if (dx || dy) { patch.x = r1((m.x ?? 0) + dx); patch.y = r1((m.y ?? 0) + dy); did.push(`the artwork is moved ${[dy < 0 ? 'up' : dy > 0 ? 'down' : '', dx < 0 ? 'left' : dx > 0 ? 'right' : ''].filter(Boolean).join(' and ')}`); }
    else if (/\b(centre|center|middle|back)\b/.test(w)) { patch.x = 0; patch.y = 0; did.push('the artwork is back at the centre'); }
  }
  const fit = /\bmedallion\b/.test(w) ? 'medallion' : /\b(?:between|inside|within) the (?:hour )?(?:markers|indices|numerals|numbers|hours)\b/.test(w) ? 'between' : /\b(whole|entire|full)\b/.test(w) ? 'full' : /\bleft half\b/.test(w) ? 'left' : /\bright half\b/.test(w) ? 'right' : /\b(upper|top) half\b/.test(w) ? 'upper' : /\b(lower|bottom) half\b/.test(w) ? 'lower' : '';
  if (fit && fit !== m.fit) { patch.fit = fit; did.push({ full: 'the artwork covers the whole dial', between: 'the artwork lies inside the hour markers', medallion: 'the artwork is a medallion at the centre' }[fit] ?? `the artwork fills the ${fit} half`); }
  const tech = /\blaser\b/.test(w) ? 'laser' : /\b(relief|emboss\w*|raised)\b/.test(w) ? 'relief' : /\benamel|\bpainted\b/.test(w) ? 'enamel' : /\bprint(?:ed)?\b/.test(w) ? 'print' : /\bhand[- ]?engrav\w+|\bengraved (?:instead|by hand)\b|\bengrave it\b|\bguilloch/.test(w) ? 'engraving' : '';
  if (tech && tech !== m.technique) { patch.technique = tech; patch.depth = ART_TECHNIQUES[tech].depth; if (tech === 'relief') patch.ink = 'relief'; else if (m.ink === 'relief') patch.ink = lumaOf(hexOf(d.dialColor) || '#888888') > 0.42 ? 'dark' : 'light'; did.push(`it is made in ${ART_TECHNIQUES[tech].name.toLowerCase()}`); }
  const depthNow = patch.depth ?? m.depth ?? ART_TECHNIQUES[patch.technique ?? m.technique]?.depth;
  if (depthNow && /\b(deeper|deep)\b/.test(w)) { patch.depth = Math.min(0.5, Math.round(depthNow * 150) / 100); did.push(`it is cut deeper (${patch.depth} mm)`); }
  else if (depthNow && /\b(shallower|shallow|lighter cut|finer)\b/.test(w)) { patch.depth = Math.max(0.02, Math.round(depthNow * 66) / 100); did.push(`it is cut shallower (${patch.depth} mm)`); }
  const ink = /\b(light|white|bright|pale|silver) lines?\b|\blight on dark\b/.test(w) ? 'light' : /\b(dark|black) lines?\b|\bdark on light\b/.test(w) ? 'dark' : /\b(metal relief|in the metal|tone[- ]on[- ]tone)\b/.test(w) ? 'relief' : '';
  if (ink && ink !== (patch.ink ?? m.ink)) { patch.ink = ink; did.push(ink === 'relief' ? 'it is left in the dial’s own metal' : `its line is ${ink}`); }
  if (/\b(calmer|fainter|softer|subtler|paler|quieter)\b/.test(w)) { patch.opacity = Math.max(0.15, Math.round((m.opacity ?? 1) * 70) / 100); did.push(`it is calmer (${Math.round(patch.opacity * 100)}% strength)`); }
  else if (/\b(stronger|bolder|darker|clearer|more visible)\b/.test(w)) { patch.opacity = Math.min(1, Math.round(((m.opacity ?? 1) / 0.7) * 100) / 100); did.push(`it is stronger (${Math.round(patch.opacity * 100)}% strength)`); }
  const clearM = w.match(/\b(?:clear of|off|away from|free of)\b[^.]*$/);
  if (clearM) { const keys = Object.keys(ART_CLEAR).filter((k) => ({ centre: /\b(centre|center|hands?)\b/, markers: /\b(markers|indices|numerals|hours)\b/, subdials: /\b(small dials?|sub ?dials?|counters?)\b/, date: /\bdate\b/ }[k].test(clearM[0]))); if (keys.length) { patch.clear = [...new Set([...(m.clear ?? []), ...keys])]; did.push(`it keeps clear of ${keys.map((k) => ART_CLEAR[k]).join(' and ')}`); } }
  if (!did.length) return null;
  return done(patch, did.join(', and '));
}
