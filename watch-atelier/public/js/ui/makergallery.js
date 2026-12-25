// Watchmakers' own designs in the gallery: the cards and the filter on the gallery page, one design in full with its two
// actions, the watchmaker's own list where they add and change them, and Trait's approval list.
// Every word a watchmaker typed reaches the page through el(), as text.
import { el, svg, loading, empty, failure, pageHead, statusLine, busyWhile, confirmButton, money } from './dom.js';
import { backend, session, selection, signIn } from './session.js';
import { renderTop } from '../render.js';
import { normalize } from '../engine.js';
import { countryName } from '../countries.js';
import { photoPicker } from './order.js';
import { openMaker } from './makerpage.js';
import { keep, resetJourney, journey, save, currentVersion } from './studio.js';

const by = (m) => m.workshop || m.name;
const place = (m) => [m.city, countryName(m.country)].filter(Boolean).join(', ');
const initials = (name) => String(name ?? '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
/** The watchmaker's face, small: their portrait, or their initials on a warm ground. */
const face = (m) => (m.portrait ? el('img', { class: 'mg-face', src: m.portrait.url, alt: '', loading: 'lazy' }) : el('span', { class: 'mg-face mg-face--none', 'aria-hidden': 'true' }, initials(m.name)));
/** The piece itself: the watchmaker's first photograph, or the design drawn. */
const picture = (p, cls = '') => (p.photos.length ? el('span', { class: `mg-pic ${cls}` }, el('img', { src: p.photos[0].url, alt: `${p.title}, a photograph by ${by(p.maker)}`, loading: 'lazy' }))
  : el('span', { class: `mg-pic mg-pic--drawn ${cls}`, role: 'img', 'aria-label': `${p.title}, drawn` }, svg(renderTop(normalize(p.design ?? {})), 'mg-art')));
const terms = (p) => `From ${money(p.price, p.currency)} · about ${p.weeks} week${p.weeks === 1 ? '' : 's'}`;
const byLine = (p) => el('span', { class: 'mg-by' }, face(p.maker), el('span', {}, `By ${by(p.maker)}`, place(p.maker) && el('span', { class: 'mg-place' }, `, ${place(p.maker)}`)));
const open = (ctx, id) => { selection.set({ piece: id }); ctx.go('piece'); };

/** One card. Also used on the watchmaker's profile page. */
export function pieceCard(ctx, p) {
  return el('button', { type: 'button', class: 'mg-card', 'data-piece': p.id, onclick: () => open(ctx, p.id) },
    picture(p), el('span', { class: 'mg-card-body' }, el('strong', { class: 'mg-title' }, p.title), byLine(p), el('span', { class: 'meta' }, terms(p)),
      (p.example || p.maker.demo) && el('span', { class: 'badge badge--demo' }, 'Example')));
}

/**
 * The gallery page's part: a filter between Trait's own designs and the watchmakers', and the watchmakers' cards.
 * `showSite(yes)` shows or hides the page's own filters and grid. Nothing is drawn while no watchmaker has a design shown.
 */
export function makerGallery(ctx, showSite) {
  const box = el('section', { class: 'mg', hidden: true, 'aria-label': 'Watchmakers’ own designs' });
  let filter = selection.get().galleryOf ?? 'all', pieces = [];
  const draw = () => {
    box.hidden = !pieces.length;
    if (!pieces.length) { showSite(true); return; }
    showSite(filter !== 'makers');
    const chip = (value, label) => el('button', { type: 'button', class: 'chip', 'aria-pressed': String(filter === value), onclick: () => { filter = value; selection.set({ galleryOf: value }); draw(); } }, label);
    box.replaceChildren(
      el('div', { class: 'chips mg-filter', role: 'group', 'aria-label': 'Whose designs' }, chip('all', 'All designs'), chip('site', 'Trait’s designs'), chip('makers', `Watchmakers’ own designs (${pieces.length})`)),
      filter !== 'site' && el('div', { class: 'mg-block' }, el('h3', { class: 'mg-head' }, 'By watchmakers'),
        el('p', { class: 'meta' }, 'Designs by the watchmakers themselves. Open one to make it yours, or to order it from the watchmaker who drew it.'),
        el('div', { class: 'mg-grid' }, pieces.map((p) => pieceCard(ctx, p)))),
      filter === 'all' && el('h3', { class: 'mg-head' }, 'By Trait'));
  };
  (async () => { try { pieces = await (await backend()).gallery.list(); } catch { pieces = []; } if (ctx.alive?.() !== false) draw(); })();
  return box;
}

const credit = (p) => ({ piece: p.id, makerId: p.maker.id, maker: by(p.maker), title: p.title });
/** Put the watchmaker's design on the visitor's own page in the studio. The credit travels with it. */
function startFromPiece(p, reference = null) {
  resetJourney();
  if (p.design) keep(p.title, p.design, null, p.text);
  journey.credit = credit(p);
  if (reference) journey.reference = reference;
  save();
}
const asDataUrl = async (url) => { const blob = await (await fetch(url, { credentials: 'same-origin' })).blob(); return new Promise((done, fail) => { const r = new FileReader(); r.onload = () => done(r.result); r.onerror = () => fail(new Error('The picture could not be read.')); r.readAsDataURL(blob); }); };

/** One watchmaker's design in full, with what a visitor can do with it. Nobody is asked to sign in to look. */
export async function drawPiece(ctx) {
  const id = selection.get().piece;
  const back = el('p', { class: 'back-links' }, el('a', { href: '#inspiration' }, '← Gallery'));
  if (!id) return ctx.go('inspiration');
  ctx.root.replaceChildren(back, loading());
  let p;
  try { p = await (await backend()).gallery.get(id); } catch (e) { if (ctx.alive()) ctx.root.replaceChildren(back, failure(e)); return undefined; }
  if (!ctx.alive()) return undefined;
  const status = statusLine(), who = by(p.maker), user = session.user;
  const example = (p.example || p.maker.demo) && el('p', { class: 'ord-demo', role: 'note' }, 'An example design by an example watchmaker. In this demo nobody is real and no money moves.');
  const makerOnly = user && user.role !== 'client' && el('p', { class: 'meta' }, 'Sign in as a client to make this design yours or to order it.');
  // Ordering: the design goes to the sheet with this watchmaker asked by name, and alone. Sign-in is asked for there, with the design kept.
  const order = () => { startFromPiece(p); selection.set({ askMaker: { id: p.maker.id, name: who, only: true, piece: p.id } }); ctx.go('dossier'); };
  const notes = el('textarea', { class: 'plain-text', rows: 3, maxlength: 500, 'aria-label': 'A note for the watchmaker', placeholder: 'Anything you would change: size, colour, strap, engraving…' });
  const orderPhoto = () => busyWhile(null, status, async () => {
    if (!session.user) { signIn('piece'); return; }
    const made = await (await backend()).commissions.create({ title: p.title, design: {}, notes: `As your gallery piece “${p.title}”. ${notes.value}`.trim(), invite: p.maker.id, only: true, piece: p.id, wait: true });
    selection.set({ order: made.id, makerId: null });
    ctx.go('order');
  });
  const actions = makerOnly || (p.design ? el('div', { class: 'mg-actions' },
    el('div', { class: 'mg-action' }, el('button', { type: 'button', class: 'btn primary', 'data-act': 'own', onclick: () => { startFromPiece(p); ctx.go('studio'); } }, 'Make it yours'),
      el('p', { class: 'meta' }, `Opens this design in the studio as your own copy. Change anything. It stays marked “Based on a design by ${who}”.`)),
    el('div', { class: 'mg-action' }, el('button', { type: 'button', class: 'btn', 'data-act': 'order', onclick: order }, `Order this from ${who}`),
      el('p', { class: 'meta' }, `Your request goes to ${who} alone. They answer with a firm price and date, and you pay in steps through Trait.`)))
    : el('div', { class: 'mg-actions' },
      el('div', { class: 'mg-action' }, notes, confirmButton(`Order this from ${who}`, session.user ? `Confirm: ask ${who} for an offer` : 'Sign in to send the request', orderPhoto, 'btn primary'),
        el('p', { class: 'meta' }, `Your request goes to ${who} alone, with this piece named. They answer with a firm price and date, and you pay in steps through Trait.`)),
      el('div', { class: 'mg-action' }, el('button', { type: 'button', class: 'btn', 'data-act': 'like', onclick: (e) => busyWhile(e.target, status, async () => { startFromPiece(p, await asDataUrl(p.photos[0].url).catch(() => null)); ctx.go('studio'); }) }, 'Start a design like this'),
        el('p', { class: 'meta' }, 'Opens the studio with this picture attached as your inspiration.'))));
  ctx.root.replaceChildren(back,
    el('article', { class: 'mg-piece' },
      el('div', { class: 'mg-piece-pics' }, picture(p, 'mg-pic--large'),
        (p.photos.length > 1 || (p.photos.length > 0 && Boolean(p.design))) && el('div', { class: 'mg-piece-more' }, p.photos.slice(1).map((ph) => el('span', { class: 'mg-pic' }, el('img', { src: ph.url, alt: `${p.title}, another view`, loading: 'lazy' }))),
          p.photos.length > 0 && p.design && el('span', { class: 'mg-pic mg-pic--drawn', role: 'img', 'aria-label': 'The design, drawn' }, svg(renderTop(normalize(p.design)), 'mg-art')))),
      el('div', { class: 'mg-piece-words' },
        el('p', { class: 'eyebrow' }, p.design ? 'A watchmaker’s design' : 'A watch this watchmaker made'), el('h2', {}, p.title),
        p.text && el('p', { class: 'mg-text' }, p.text),
        el('dl', { class: 'mg-terms' }, el('div', {}, el('dt', {}, 'Indicative price'), el('dd', {}, `From ${money(p.price, p.currency)}`)), el('div', {}, el('dt', {}, 'Lead time'), el('dd', {}, `About ${p.weeks} week${p.weeks === 1 ? '' : 's'}`))),
        el('p', { class: 'meta' }, 'The price and time are the watchmaker’s own guide. The firm offer comes when you ask.'),
        el('div', { class: 'mg-maker' }, face(p.maker), el('div', {}, el('strong', {}, `By ${p.maker.name}`), el('p', { class: 'meta' }, [p.maker.workshop, place(p.maker)].filter(Boolean).join(' · ')),
          p.maker.hasPage && (user?.role === 'client' || user?.role === 'owner' ? el('button', { type: 'button', class: 'quiet', onclick: () => openMaker(ctx, p.maker.id, 'piece') }, 'Read about this watchmaker')
            : !user && el('p', { class: 'meta' }, 'Sign in to read this watchmaker’s page.')))),
        example, actions, status)));
  return undefined;
}

// ---------- the watchmaker's own list ----------
export async function drawMyGallery(ctx) {
  const head = pageHead('Watchmaker portal', 'My gallery designs', 'Show your own designs in the public gallery, under your name. It costs nothing. A visitor can make one theirs, or order it straight from you.').filter(Boolean);
  const back = el('p', { class: 'back-links' }, el('a', { href: '#makers' }, '← Workshop'));
  ctx.root.replaceChildren(back, ...head, loading());
  const status = statusLine();
  let editing = null;
  async function load(message) {
    let mine;
    const api = await backend();
    try { mine = await api.gallery.mine(); } catch (e) { if (ctx.alive()) ctx.root.replaceChildren(back, ...head, failure(e, load)); return; }
    if (!ctx.alive()) return;
    const studio = currentVersion();
    const piece = editing ? mine.pieces.find((x) => x.id === editing) : null;
    const input = (attrs) => el('input', attrs);
    const title = input({ type: 'text', maxlength: 60, required: true, value: piece?.title ?? '', placeholder: 'For example: Harbour Night' });
    const words = el('textarea', { class: 'plain-text', rows: 3, maxlength: 400, placeholder: 'One or two lines: what it is, what is special about how you make it.' }, piece?.text ?? '');
    const price = input({ type: 'number', min: 1, step: 'any', required: true, value: piece?.price ?? '' }), weeks = input({ type: 'number', min: 1, max: 260, step: 1, required: true, value: piece?.weeks ?? '' });
    const currency = el('select', {}, ['USD', 'EUR', 'CHF', 'ILS'].map((c) => el('option', { value: c }, c)));
    currency.value = piece?.currency ?? 'EUR';
    const useStudio = input({ type: 'checkbox' });
    useStudio.checked = Boolean(studio) && !piece;
    const keepDesign = input({ type: 'checkbox' });
    keepDesign.checked = Boolean(piece?.design);
    const photos = photoPicker(4, 'Add photographs of the watch');
    const field = (label, node, hint) => el('label', { class: 'ord-field' }, el('span', { class: 'eyebrow' }, label), node, hint && el('span', { class: 'field-hint' }, hint));
    const form = el('form', { class: 'ord-form mg-form', onsubmit: (e) => { e.preventDefault(); busyWhile(e.submitter, status, async () => {
      if (photos.busy()) throw new Error('A photo is still being added. Please wait a moment.');
      const design = useStudio.checked && studio ? studio.design : keepDesign.checked && piece?.design ? piece.design : null;
      const added = photos.ids();
      await api.gallery.save({ ...(piece && { id: piece.id }), title: title.value, text: words.value, price: price.value, currency: currency.value, weeks: weeks.value, design, photos: added.length ? added : (piece?.photos ?? []).map((ph) => ph.id) });
      editing = null;
      await load(mine.needsApproval ? 'Saved. It appears in the gallery once Trait has approved it.' : 'Saved. It is in the gallery now.');
    }); } },
      el('h3', {}, piece ? `Change “${piece.title}”` : 'Add a design to the gallery'),
      field('Name of the design', title), field('A short description', words),
      el('div', { class: 'ord-fields' }, field('Your indicative price, from', price), field('Currency', currency), field('Lead time, weeks', weeks)),
      el('fieldset', { class: 'owner-checks' }, el('legend', {}, 'What to show: a studio design, your photographs, or both'),
        studio ? el('label', { class: 'owner-check' }, useStudio, el('span', {}, `Use the watch on my studio page now: “${studio.name}”. Visitors can open it and change it.`))
          : el('p', { class: 'meta' }, 'To show a design visitors can open and change, draw it in the ', el('a', { href: '#studio' }, 'studio'), ' first, then come back here.'),
        piece?.design && el('label', { class: 'owner-check' }, keepDesign, el('span', {}, 'Keep the studio design this piece already has.')),
        photos.node,
        piece?.photos.length ? el('p', { class: 'meta' }, `This piece has ${piece.photos.length} photograph${piece.photos.length === 1 ? '' : 's'}. Adding new ones replaces them.`) : el('p', { class: 'meta' }, 'Photographs of a watch you made yourself. JPEG, PNG or WebP, up to 4.')),
      el('p', { class: 'meta' }, 'No e-mail, phone, web address or social names: clients reach you through Trait.'),
      el('div', { class: 'ord-buttons' }, el('button', { class: 'btn primary' }, piece ? 'Save the changes' : 'Add to the gallery'),
        piece && el('button', { type: 'button', class: 'btn', onclick: () => { editing = null; load(); } }, 'Cancel')));
    const act = (id, action, words2) => busyWhile(null, status, async () => { await api.gallery.set(id, action); await load(words2); });
    const row = (g) => el('li', { class: 'owner-row mg-row', 'data-piece': g.id, 'data-state': g.state },
      picture(g, 'mg-pic--row'),
      el('div', {}, el('strong', {}, g.title), el('p', { class: 'meta' }, `${g.stateWords} · ${terms(g)} · ${g.design ? 'studio design' : 'photographs only'}`), g.note && el('p', {}, el('strong', {}, 'Trait’s reason: '), g.note)),
      el('div', { class: 'ord-buttons' }, el('button', { type: 'button', class: 'btn small', onclick: () => { editing = g.id; load(); } }, 'Change'),
        g.state === 'unpublished' || g.state === 'rejected' ? el('button', { type: 'button', class: 'btn small', onclick: () => act(g.id, 'publish', 'Sent to the gallery again.') }, 'Show it again')
          : el('button', { type: 'button', class: 'btn small', onclick: () => act(g.id, 'unpublish', 'Taken out of the gallery.') }, 'Take it out'),
        confirmButton('Remove', 'Confirm: remove it', () => act(g.id, 'remove', 'Removed.'))));
    if (message) { status.textContent = message; status.classList.remove('form-status--error'); }
    ctx.root.replaceChildren(back, ...head, status,
      !mine.verified && el('p', { class: 'ord-suspended', role: 'note' }, 'Only verified workshops can show designs in the gallery. Yours is not verified at the moment.'),
      el('p', { class: 'meta' }, `${mine.pieces.length} of ${mine.limit} designs. ${mine.needsApproval ? 'New and changed designs appear once Trait has approved them.' : 'New designs appear at once.'}`),
      mine.pieces.length ? el('ul', { class: 'owner-list' }, mine.pieces.map(row)) : empty('You have no designs in the gallery yet.'),
      mine.verified && (mine.left > 0 || piece) ? form : '');
  }
  await load();
}

/** Trait's list: approve a design, or turn it down with a reason. Drawn on the owner's page. */
export function ownerGallerySection(ctx) {
  const box = el('section', { class: 'order-group', 'data-group': 'gallery' }, el('h3', {}, 'Watchmakers’ gallery designs'));
  const status = statusLine();
  async function load() {
    const api = await backend();
    let all;
    try { all = await api.gallery.all(); } catch { return; }
    const waiting = all.pieces.filter((g) => g.state === 'pending').length;
    const row = (g) => {
      const why = el('input', { maxlength: 300, placeholder: 'Reason (the watchmaker reads this)', 'aria-label': `Reason for ${g.title}` });
      const decide = (approve) => busyWhile(null, status, async () => { if (!approve && !why.value.trim()) throw new Error('Write the reason first: the watchmaker will read it.'); await api.gallery.review(g.id, approve, why.value); await load(); });
      return el('li', { class: 'owner-row mg-row', 'data-piece': g.id, 'data-state': g.state }, picture(g, 'mg-pic--row'),
        el('div', {}, el('strong', {}, g.title), el('p', { class: 'meta' }, `${by(g.maker)} · ${g.stateWords} · ${terms(g)} · ${g.design ? 'studio design' : 'photographs only'}${g.makerVerified ? '' : ' · watchmaker not verified: not shown'}`), g.text && el('p', {}, g.text), g.note && el('p', { class: 'meta' }, `Reason given: ${g.note}`)),
        el('div', { class: 'ord-buttons' }, g.state !== 'approved' && confirmButton('Approve', 'Confirm: show it in the gallery', () => decide(true)),
          g.state !== 'rejected' && [why, confirmButton(g.state === 'approved' ? 'Take it down' : 'Do not approve', 'Confirm', () => decide(false))]));
    };
    box.replaceChildren(el('h3', {}, `Watchmakers’ gallery designs (${waiting} waiting)`),
      el('p', { class: 'meta' }, all.needsApproval ? 'A watchmaker’s design is shown to the public only after you approve it. Check that it is their own work and carries no contact details.' : 'This server shows new designs at once (GALLERY_AUTO_APPROVE). You can still take one down.'),
      all.pieces.length ? el('ul', { class: 'owner-list' }, all.pieces.map(row)) : empty('No designs yet.'), status);
  }
  load();
  return box;
}
