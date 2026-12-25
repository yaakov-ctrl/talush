// Dial artwork in the conversation: the request goes to the server's picture service (signed-in clients on the real
// site only), the drawings come back as options on the client's own watch, and an artwork already placed is changed
// in plain words. Signed out, in the demo and offline nothing is drawn: the client is told so and offered the simple marks.
import { wantsArtwork, readWish, artworkOffer, artworkAnswer, placeArtwork, artworkEdit, simpleMarks, SIGN_IN, BUSY } from '../artwork.js';

/**
 * One turn of the conversation, seen by the artwork flow first. Returns a reply, or null when the words are for someone else.
 * @param {{ brief:string, photos:{full:string}[], api:object|null, user:object|null, current:object|null, state:object, reference:string|null }} turn
 */
export async function artworkTurn({ brief, photos = [], api, user, current, state = {}, reference = null }) {
  if (!current) return null;
  const ask = state.ask?.kind === 'drawing' && state.ask.artwork ? state.ask : null;
  const keep = (reply, more = {}) => ({ ...reply, state: { ...state, ask: reply.ask ?? null, ...more } });
  const answer = ask ? artworkAnswer(brief, ask) : null;
  if (answer?.pick != null) return keep(placeArtwork(ask, answer.pick, current), { last: { kind: 'artwork' } });
  if (answer?.cancel) return keep({ message: 'No artwork was placed. Your watch is as it was; the drawings stay in My drawings.', options: [], suggestions: [] });
  if (answer?.upload) return keep({ message: 'Open “Drawings” under the watch and press “Upload my own picture”: I will lay it on the dial exactly as it is. The artworks above stay ready until you choose.', options: [], suggestions: ['Use the first one', 'Make three more'], ask });
  if (answer?.marks) return keep(simpleMarks(ask.words, current));
  const waitingStock = state.ask?.kind === 'drawing' && !state.ask.artwork;
  const again = Boolean(answer?.more);
  const hasPhoto = photos.length > 0 || Boolean(reference);
  if (!again) {
    // an artwork already on the dial: "smaller", "inside the markers", "laser etched", "remove the hour markers"
    const edit = artworkEdit(brief, current, { recent: state.last?.kind === 'artwork' });
    if (edit) return keep({ message: edit.message, options: [{ name: 'Your watch, revised', story: '', design: edit.design, adjusted: edit.adjusted, why: [edit.message] }], inPlace: true, applied: edit.message, suggestions: edit.removed ? [] : ['Make the artwork calmer', 'Turn it 10 degrees', 'Deeper'] }, { last: edit.removed ? null : { kind: 'artwork' } });
    if (!wantsArtwork(brief, { photo: hasPhoto, waiting: waitingStock })) return null;
  }
  const words = again ? ask.words : `${waitingStock && state.ask.words && !/\b(lion|wolf|eagle|dragon|horse|anchor|tree|flower|skull|moon|sun|star)\b/i.test(brief) ? `${state.ask.words}. ` : ''}${brief}`.slice(0, 400);
  const marks = (lead, extra = {}) => keep({ ...simpleMarks(words, current, lead), ...extra });
  // nothing is ever drawn signed out, in the demo or offline
  if (api?.mode !== 'server' || !user) return marks(`${SIGN_IN}.`, { signin: api?.mode === 'server' });
  if (!api.canArtwork) return marks('Artwork drawing is not switched on for this site yet.');
  const wish = again ? ask.artwork.wish : readWish(words, current);
  const page = again ? (ask.page ?? 0) + 1 : 0;
  // their photo lends its manner when they attached it now, pointed at it, or the round before used it
  const photo = photos[0]?.full ?? (reference && (again ? ask.artwork.reference : /\b(photo|picture|image|reference|attached|like this|like that)\b/i.test(brief)) ? reference : null);
  let made;
  try {
    made = await api.artwork({ words, design: ask?.rest ?? current, reference: photo, technique: wish.technique, coverage: wish.coverage, page });
  } catch (e) {
    if (e.status === 401) return marks(`${SIGN_IN}.`, { signin: true });
    if (e.code === 'art_budget') return marks(String(e.message), ask ? { ask } : {});
    if (e.code === 'art_off') return marks('Artwork drawing is not switched on for this site yet.');
    const said = e.code === 'art_declined' ? String(e.message) : `${BUSY}.`;
    return keep({ message: `${said} Your watch is untouched.`, options: [], suggestions: [again ? 'Make three more' : brief.slice(0, 60), 'Simple marks instead'], ...(ask && { ask }) });
  }
  const images = (Array.isArray(made?.options) ? made.options : []).map((o) => String(o?.url ?? ''));
  const reply = artworkOffer({ images, words, wish, current: ask?.rest ?? current, page, left: Number.isFinite(made?.left) ? made.left : null, cached: made?.cached === true, reference: Boolean(photo) });
  if (!reply.options.length) return keep({ message: `${BUSY}. Your watch is untouched.`, options: [], suggestions: ['Simple marks instead'], ...(ask && { ask }) });
  return keep(reply);
}
