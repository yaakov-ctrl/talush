// A watchmaker's own page: the builder (with a live preview), the page as clients read it, and the directory.
// Everything a watchmaker writes reaches the page as text; only Trait's own facts (verified, builds, reviews) are marked as Trait's.
import { PRESETS } from '../catalog.js';
import { normalize } from '../engine.js';
import { pieceCard } from './makergallery.js';
import { renderTop } from '../render.js';
import { TECHNIQUES, PAGE, CURRENCIES, contactIn } from '../market.js';
import { el, svg, loading, empty, failure, pageHead, statusLine, busyWhile, confirmButton, money, date } from './dom.js';
import { backend, session, selection } from './session.js';
import { countryName } from '../countries.js';
import { verifiedMark } from './makers.js';
import { preparePhoto, imageFiles, PHOTO_TYPES } from './photos.js';

export const STATED = 'Stated by the watchmaker';

/** Open a watchmaker's page from anywhere. */
export function openMaker(ctx, makerId, from) {
  selection.set({ makerPage: makerId, makerFrom: from ?? ctx.view ?? '' });
  ctx.go('maker');
}
/** A quiet link to a watchmaker's page, shown only where there is a page to read. */
export const makerPageLink = (ctx, makerId, label = 'Read their page', from) => el('button', { type: 'button', class: 'quiet mp-link', onclick: () => openMaker(ctx, makerId, from) }, label);

// ---------- pictures ----------
/** A stored photo, or (demo watchmakers) one of this site's own drawings, labelled as such. */
function picture(photo, alt, cls = '') {
  if (!photo) return null;
  if (photo.ph) {
    return el('span', { class: `mp-pic mp-pic--ph ${cls}`, role: 'img', 'aria-label': `${alt}: an example drawing, not a photograph` },
      svg(PLACEHOLDER_ART[photo.ph] ?? PLACEHOLDER_ART.bench, 'mp-ph'), el('span', { class: 'mp-pic-demo' }, 'Example: no photograph'));
  }
  if (photo.art) {
    return el('span', { class: `mp-pic mp-pic--art ${cls}`, role: 'img', 'aria-label': `${alt} (a Trait drawing, demo)` },
      svg(renderTop(normalize(PRESETS[photo.art]?.patch ?? {})), 'mp-art'), el('span', { class: 'mp-pic-demo' }, 'Demo: a Trait drawing'));
  }
  return el('span', { class: `mp-pic ${cls}` }, el('img', { src: photo.url, alt, loading: 'lazy' }));
}
// Neutral line drawings for example profiles that have no photograph. Fixed marks, never user text; never a watch or a face.
const LINE = 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"';
const PLACEHOLDER_ART = {
  bench: `<svg viewBox="0 0 300 200" ${LINE} aria-hidden="true"><path d="M30 128h240M46 128v52M254 128v52M46 150h208"/><path d="M70 128V96h50v32M78 96V84h34v12"/><path d="M214 128l-8-52 30-34"/><path d="M226 34l28 18-10 14-28-18z"/><circle cx="150" cy="112" r="14"/><path d="M150 98v-8M160 122l10 6"/><path d="M176 128v-10h22v10M128 180v-22h44v22"/></svg>`,
  tools: `<svg viewBox="0 0 300 200" ${LINE} aria-hidden="true"><path d="M40 160h220"/><path d="M70 160V70M64 70h12v-22h-12zM100 160V84M94 84h12v-22h-12zM130 160V98M124 98h12v-22h-12z"/><path d="M166 160l10-104 8 0 10 104M176 110h18"/><circle cx="234" cy="112" r="24"/><circle cx="234" cy="112" r="14"/><path d="M234 136v24"/></svg>`,
  room: `<svg viewBox="0 0 300 200" ${LINE} aria-hidden="true"><path d="M24 176h252"/><path d="M40 40h84v72H40zM82 40v72M40 76h84"/><path d="M160 60h100M160 96h100M172 60V44h18v16M200 60V38h14v22M228 60V48h22v12M170 96V80h30v16M214 96V74h16v22"/><path d="M150 12v26M136 38h28l8 18h-44z"/><path d="M150 176v-40h110v40M168 136v-14h40v14M208 128h36M236 136v-18"/></svg>`,
};
const initials = (name) => String(name ?? '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
/** The watchmaker's own photo. Without one, a monogram of their initials on a warm ground: never a watch, never a stand-in face. */
const portrait = (m, photo, cls = '') => (photo && !photo.art && !photo.ph ? picture(photo, `Portrait of ${m.name}`, `mp-portrait ${cls}`)
  : el('span', { class: `mp-portrait mp-portrait--none ${cls}`, role: 'img', 'aria-label': `${m.name}: no portrait yet` }, initials(m.name)));

/** A gallery opened large: one picture at a time, with its words, arrows and Escape. */
function lightbox(items, start) {
  let at = start;
  const stage = el('div', { class: 'mp-box-stage' }), words = el('div', { class: 'mp-box-words' }), count = el('p', { class: 'meta mp-box-count' });
  const dialog = el('dialog', { class: 'mp-box', 'aria-label': 'Photo' });
  const show = (i) => {
    at = (i + items.length) % items.length;
    const item = items[at];
    stage.replaceChildren(picture(item.photo, item.title || item.caption || 'Photo'));
    words.replaceChildren(...[item.title && el('h3', {}, item.title, item.year ? el('span', { class: 'mp-year' }, ` ${item.year}`) : ''), (item.text || item.caption) && el('p', {}, item.text || item.caption),
      item.techniques && el('p', { class: 'meta' }, item.techniques)].filter(Boolean));
    count.textContent = `${at + 1} of ${items.length}`;
  };
  const close = () => { dialog.close(); dialog.remove(); };
  dialog.append(el('div', { class: 'mp-box-bar' }, count, el('button', { type: 'button', class: 'btn small', onclick: close }, 'Close')), stage, words,
    items.length > 1 ? el('div', { class: 'mp-box-nav' }, el('button', { type: 'button', class: 'btn small', onclick: () => show(at - 1) }, '← Previous'), el('button', { type: 'button', class: 'btn small', onclick: () => show(at + 1) }, 'Next →')) : '');
  dialog.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft') show(at - 1); if (e.key === 'ArrowRight') show(at + 1); });
  dialog.addEventListener('click', (e) => { if (e.target === dialog) close(); });
  dialog.addEventListener('cancel', () => dialog.remove());
  document.body.append(dialog);
  show(start);
  dialog.showModal();
}
const stars = (rating) => el('span', { class: 'mp-stars', role: 'img', 'aria-label': `${rating} of 5` }, '★'.repeat(Math.round(rating)), el('span', { class: 'mp-stars-off' }, '★'.repeat(5 - Math.round(rating))));
const paragraphs = (words) => String(words ?? '').split(/\n{2,}/).map((p) => p.trim()).filter(Boolean).map((p) => el('p', {}, p));

// ---------- the page, as clients read it ----------
/** The order of a watchmaker's page: the person first, then the workshop, then experience. Past work is small and near the end. */
export const PAGE_ORDER = ['hero', 'trait', 'story', 'workshop', 'how', 'experience', 'work', 'reviews'];

/**
 * @param {object} m a watchmaker with `page`, as market.makerPage returns it (or the builder's own draft)
 * @returns {HTMLElement}
 */
export function pageView(m, ctx = null) {
  const p = m.page;
  // Their designs in the public gallery, small, beside the past pieces: each opens with its two actions.
  const inGallery = ctx && m.gallery?.length ? el('div', { class: 'mp-sub mp-own-designs' }, el('h4', {}, 'Designs in the gallery'), el('div', { class: 'mg-grid mg-grid--small' }, m.gallery.map((g) => pieceCard(ctx, g)))) : null;
  const gallery = (items, cls, card) => el('div', { class: `mp-gallery ${cls}` }, items.map((item, i) => el('figure', { class: 'mp-piece' },
    el('button', { type: 'button', class: 'mp-open', 'aria-label': `Show larger: ${item.title || item.caption || 'photo'}`, onclick: () => lightbox(items, i) }, picture(item.photo, item.title || item.caption || 'Photo')), card(item))));
  const fact = (label, value, trait) => value && el('div', { class: `mp-fact${trait ? ' mp-fact--trait' : ''}` }, el('dt', {}, label), el('dd', {}, value));
  const weeks = p.leadMin && p.leadMax && p.leadMin !== p.leadMax ? `${p.leadMin} to ${p.leadMax} weeks` : p.leadMin || p.leadMax ? `About ${p.leadMin || p.leadMax} weeks` : '';
  const price = p.priceMin !== null && p.priceMax !== null && p.priceMin !== p.priceMax ? `${money(p.priceMin, p.currency)} to ${money(p.priceMax, p.currency)}` : p.priceMin !== null || p.priceMax !== null ? `From ${money(p.priceMin ?? p.priceMax, p.currency)}` : '';
  const section = (key, title, stated, ...body) => el('section', { class: `mp-section mp-section--${key}`, 'data-section': key }, el('header', {}, el('h3', {}, title), stated && el('span', { class: 'mp-stated' }, STATED)), body);
  const sub = (title, ...body) => el('div', { class: 'mp-sub' }, el('h4', {}, title), body);
  const HONOUR = { award: 'Award', membership: 'Member', press: 'Press' };
  const where = [p.city, countryName(m.country)].filter(Boolean).join(', ');
  const first = String(m.name ?? '').split(/\s+/)[0] || 'the watchmaker';
  const checked = Array.isArray(m.checks) ? m.checks.filter((c) => c.ok) : [];
  const workshop = [p.cover && { photo: p.cover, caption: `The workshop of ${m.name}` }, ...p.bench].filter(Boolean);
  const parts = {
    // The person: a large portrait, the name, where, and how long at the bench.
    hero: el('header', { class: 'mp-hero', 'data-section': 'hero' },
      el('div', { class: 'mp-hero-face' }, portrait(m, p.portrait, 'mp-portrait--hero'),
        !p.portrait && el('p', { class: 'mp-noface' }, m.open ? 'Example profile: there is no photograph.' : 'No portrait yet.')),
      el('div', { class: 'mp-hero-words' },
        el('h2', {}, m.name),
        el('p', { class: 'mp-who' }, [m.workshop, where].filter(Boolean).join(' · ')),
        verifiedMark({ verified: m.verified, open: m.open }),
        p.headline && el('p', { class: 'mp-headline' }, p.headline),
        el('dl', { class: 'mp-keyfacts' },
          fact('At the bench', Number.isInteger(m.years) ? `${m.years} years` : ''), fact('Speaks', p.languages.join(', ')),
          fact('Now', m.availability?.state === 'busy' ? `Busy until ${date(m.availability.until)}` : 'Accepting work')))),
    // What Trait itself knows. Everything else on the page is the watchmaker's own word.
    trait: el('dl', { class: 'mp-facts', 'data-section': 'trait' },
      // The checklist Trait ticked, as plain facts with the day each was checked. What was not checked is not listed.
      checked.length > 0 && el('div', { class: 'mp-fact mp-fact--trait mp-fact--checked' }, el('dt', {}, 'Checked by Trait'),
        el('dd', {}, el('ul', { class: 'mp-checked' }, checked.map((c) => el('li', {}, c.fact, c.at && el('span', { class: 'mp-checked-when' }, ` · ${date(c.at)}`)))))),
      fact('Built through Trait', m.builds ? `${m.builds} watch${m.builds === 1 ? '' : 'es'} delivered` : 'None yet', true),
      fact('Reviews', m.rating ? `${m.rating} of 5 · ${m.reviews.length}` : 'None yet', true),
      el('p', { class: 'mp-facts-note' }, `These come from Trait’s own records. The rest of this page is written by ${first}.`)),
    story: p.story && section('story', 'My story', false, el('div', { class: 'mp-story' }, paragraphs(p.story))),
    // The workshop: the room first, then the bench, the tools, the watchmaker at work.
    workshop: workshop.length > 0 && section('workshop', 'My workshop', false,
      el('figure', { class: 'mp-shop' }, el('button', { type: 'button', class: 'mp-open mp-open--shop', 'aria-label': 'Show the workshop larger', onclick: () => lightbox(workshop, 0) }, picture(workshop[0].photo, workshop[0].caption || 'The workshop')),
        p.cover ? '' : workshop[0].caption && el('figcaption', { class: 'meta' }, workshop[0].caption)),
      workshop.length > 1 && el('div', { class: 'mp-gallery mp-gallery--bench' }, workshop.slice(1).map((b, i) => el('figure', { class: 'mp-piece' },
        el('button', { type: 'button', class: 'mp-open', 'aria-label': `Show larger: ${b.caption || 'photo'}`, onclick: () => lightbox(workshop, i + 1) }, picture(b.photo, b.caption || 'Workshop photo')),
        b.caption ? el('figcaption', { class: 'meta' }, b.caption) : '')))),
    how: p.how && section('how', 'How I work with clients', false, el('div', { class: 'mp-prose' }, paragraphs(p.how))),
    experience: (p.training.length > 0 || p.techniques.length > 0 || p.techniquesNote || p.inHouse || p.sourced || p.languages.length > 0 || weeks || price || p.honours.length > 0 || p.video) && section('experience', 'Experience', true,
      p.training.length > 0 && sub('Training and houses', el('ol', { class: 'mp-timeline' }, p.training.map((t) => el('li', {}, el('span', { class: 'mp-years' }, t.years), el('span', {}, t.text))))),
      (p.techniques.length > 0 || p.techniquesNote) && sub('Specialities', p.techniques.length > 0 && el('p', { class: 'chips mp-chips' }, p.techniques.map((t) => el('span', { class: 'badge' }, t))),
        p.techniquesNote && el('div', { class: 'mp-prose' }, paragraphs(p.techniquesNote))),
      (p.inHouse || p.sourced) && el('div', { class: 'mp-two' }, p.inHouse && el('div', {}, el('h4', {}, 'Made in my workshop'), paragraphs(p.inHouse)), p.sourced && el('div', {}, el('h4', {}, 'Sourced from others'), paragraphs(p.sourced))),
      (p.languages.length > 0 || weeks || price) && el('dl', { class: 'mp-terms' }, fact('Languages', p.languages.join(', ')), fact('Usual lead time', weeks), fact('Usual price', price)),
      p.honours.length > 0 && sub('Awards, memberships and press', el('ul', { class: 'mp-honours' }, p.honours.map((h) => el('li', {}, el('span', { class: 'badge' }, HONOUR[h.kind]), el('span', {}, h.text, h.year ? el('span', { class: 'mp-year' }, ` ${h.year}`) : ''))))),
      p.video && el('p', {}, el('a', { href: p.video, target: '_blank', rel: 'noopener noreferrer nofollow' }, 'Watch the video'), el('span', { class: 'meta' }, ' Opens another site.'))),
    // Past work is optional and small: a few pieces near the end, never the opening picture.
    work: (p.work.length > 0 || inGallery) && section('work', p.work.length > 0 ? 'A few past pieces' : 'My designs', p.work.length > 0, inGallery, p.work.length > 0 && gallery(p.work, 'mp-gallery--work', (w) => el('figcaption', {}, el('strong', {}, w.title || 'Untitled'), w.year ? el('span', { class: 'mp-year' }, ` ${w.year}`) : '', w.text && el('p', {}, w.text), w.techniques && el('p', { class: 'meta' }, w.techniques)))),
    reviews: section('reviews', 'Reviews', false, el('p', { class: 'meta' }, 'From Trait: only clients whose watch was made and delivered through Trait can leave a review.'),
      m.reviews?.length ? el('ul', { class: 'mp-reviews' }, m.reviews.map((r) => el('li', {}, el('p', { class: 'mp-review-head' }, stars(r.rating), el('span', { class: 'meta' }, ` ${r.by} · ${date(r.at)}`)), el('p', {}, r.text),
        r.reply && el('p', { class: 'mp-reply' }, el('span', { class: 'eyebrow' }, `Answer from ${m.name}`), r.reply.text)))) : el('p', { class: 'mp-none' }, 'No reviews yet.')),
  };
  return el('article', { class: 'mp' }, PAGE_ORDER.map((key) => parts[key]).filter(Boolean));
}

/** One watchmaker's page. Clients, Trait, and the watchmaker (their own). */
export async function drawMakerPage(ctx) {
  const id = selection.get().makerPage, user = session.user;
  const home = user?.role === 'maker' ? 'mypage' : user?.role === 'owner' ? 'owner' : 'watchmakers';
  const from = selection.get().makerFrom;
  const back = () => el('p', { class: 'back-links' }, from && from !== 'maker' && from !== home ? [el('a', { href: `#${from}` }, '← Back'), ' · '] : '', el('a', { href: `#${home}` }, home === 'watchmakers' ? (from && from !== home ? 'All watchmakers' : '← All watchmakers') : '← Back'));
  if (!user) return ctx.go('signin');
  if (!id) return ctx.go(home);
  ctx.root.replaceChildren(back(), loading('Opening the page…'));
  try {
    const m = await (await backend()).makers.get(id);
    if (!ctx.alive()) return;
    ctx.root.replaceChildren(...[back(),
      !m.live && el('p', { class: 'mp-banner', role: 'note' }, user.id === m.id ? 'Only you see this page for now.' : 'Clients do not see this page now.'),
      m.open && m.id.startsWith('demo-maker-') && el('p', { class: 'mp-banner', role: 'note' }, 'Demo: this watchmaker is invented, to show what a page looks like. An example has no photographs; a real watchmaker uploads their own portrait and workshop.'),
      pageView(m, ctx),
      user.role === 'client' && el('p', { class: 'mp-cta' }, el('span', {}, `Choose one of your designs and send it out. ${m.workshop || m.name} is asked by name and answers through Trait.`), el('span', { class: 'mp-cta-actions' }, el('button', { type: 'button', class: 'btn primary', onclick: () => { selection.set({ askMaker: { id: m.id, name: m.workshop || m.name } }); ctx.go('designs'); } }, `Ask ${m.workshop || m.name} for an offer`), el('a', { class: 'btn', href: '#studio' }, 'Design a watch first')))].filter(Boolean));
  } catch (e) {
    if (ctx.alive()) ctx.root.replaceChildren(back(), failure(e, () => drawMakerPage(ctx)));
  }
}

// ---------- the directory ----------
export async function drawDirectory(ctx) {
  let head = pageHead('', 'Watchmakers', 'Read their story before you ask for offers.').filter(Boolean);
  ctx.root.replaceChildren(...head, loading());
  try {
    const all = await (await backend()).makers.list();
    if (!ctx.alive()) return;
    const demo = all.some((m) => m.open);
    if (!demo) head = pageHead('', 'Watchmakers', 'Independent watchmakers, each approved by Trait by hand. Read their story before you ask for offers.').filter(Boolean);
    let country = '', technique = '';
    const grid = el('div', { class: 'mp-cards' });
    const options = (values, any, label) => el('select', { 'aria-label': label }, el('option', { value: '' }, any), values.map(([v, text]) => el('option', { value: v }, text)));
    const countries = [...new Set(all.map((m) => m.country).filter(Boolean))].map((c) => [c, countryName(c)]).sort((a, b) => a[1].localeCompare(b[1]));
    const techniques = [...new Set(all.flatMap((m) => m.techniques))].sort().map((t) => [t, t]);
    const byCountry = options(countries, 'Any country', 'Country'), byTechnique = options(techniques, 'Any technique', 'Technique');
    const draw = () => {
      const list = all.filter((m) => (!country || m.country === country) && (!technique || m.techniques.includes(technique)));
      // A card is the person: their portrait, name, place and one line in their own words. Never a picture of a watch.
      grid.replaceChildren(...(list.length ? list.map((m) => el('button', { type: 'button', class: 'mp-card', onclick: () => openMaker(ctx, m.id, 'watchmakers') },
        el('span', { class: 'mp-card-face' }, portrait(m, m.portrait, 'mp-portrait--card')),
        el('span', { class: 'mp-card-body' },
          el('strong', {}, m.name), el('span', { class: 'meta' }, [m.workshop, [m.city, countryName(m.country)].filter(Boolean).join(', ')].filter(Boolean).join(' · ')),
          (m.line || m.headline) && el('span', { class: 'mp-card-line' }, m.line || m.headline),
          el('span', { class: 'chips mp-chips' }, el('span', { class: `badge badge--${m.open ? 'demo' : 'verified'}` }, m.open ? 'Demo watchmaker' : '✓ Verified'), Number.isInteger(m.years) && el('span', { class: 'badge' }, `${m.years} years at the bench`)),
          el('span', { class: 'meta' }, [m.rating ? `${m.rating} of 5 (${m.reviews})` : 'No reviews yet', m.builds ? `${m.builds} delivered through Trait` : null].filter(Boolean).join(' · ')))))
        : [empty(all.length ? 'No watchmaker matches. Try another country or technique.' : 'No watchmaker has published a page yet.')]));
    };
    byCountry.onchange = () => { country = byCountry.value; draw(); };
    byTechnique.onchange = () => { technique = byTechnique.value; draw(); };
    draw();
    ctx.root.replaceChildren(...head, demo ? el('p', { class: 'mp-banner', role: 'note' }, 'Demo: these watchmakers are invented, to show what a page looks like. They have no photographs; real watchmakers upload their own.') : '',
      all.length ? el('div', { class: 'mp-filters' }, byCountry, byTechnique) : '', grid);
  } catch (e) {
    if (ctx.alive()) ctx.root.replaceChildren(...head, failure(e, () => drawDirectory(ctx)));
  }
}

// ---------- the builder ----------
const field = (label, node, hint) => el('label', { class: 'mp-field' }, el('span', { class: 'eyebrow' }, label), node, hint && el('span', { class: 'field-hint' }, hint));

export async function drawPageBuilder(ctx) {
  const head = pageHead('', 'My page', 'A page about you and your workshop: your portrait, your story, where you work. Clients read it before they choose.').filter(Boolean);
  ctx.root.replaceChildren(...head, loading());
  let api, meta, page;
  try {
    api = await backend();
    meta = await api.makers.mine();
    page = meta.page;
  } catch (e) {
    if (ctx.alive()) ctx.root.replaceChildren(...head, failure(e, () => drawPageBuilder(ctx)));
    return;
  }
  if (!ctx.alive()) return;
  const status = statusLine(), preview = el('div', { class: 'mp-preview-frame' }), meter = el('div', { class: 'mp-meter' }), photoStatus = statusLine();
  const me = () => ({ ...session.user, open: api.mode === 'demo', builds: 0, reviews: [], rating: null, page });
  const wire = () => ({ ...page, bench: page.bench.map(({ id, caption }) => ({ id, caption })), work: page.work.map(({ photo, ...w }) => w) });
  let later;
  const refresh = () => { clearTimeout(later); later = setTimeout(() => { if (ctx.alive()) { preview.replaceChildren(pageView(me())); drawMeter(); } }, 120); };

  // What is asked next, how complete the page is, and the one action.
  function drawMeter() {
    const local = [['headline', 'Headline'], ['story', 'My story'], ['how', 'How I work with clients'], ['techniquesNote', 'Techniques'], ['inHouse', 'Made in my workshop'], ['sourced', 'Sourced from others'], ['city', 'City']]
      .map(([key, label]) => [label, contactIn(page[key])]).filter(([, what]) => what);
    const state = meta.blocked ? 'Taken down by Trait' : meta.published ? (meta.verified ? 'Published: clients can read it' : 'Published: clients will see it once Trait has verified your workshop') : 'Draft: only you see it';
    meter.replaceChildren(...[
      el('p', { class: 'mp-state' }, el('span', { class: `badge badge--${meta.published ? 'verified' : 'draft'}` }, meta.published ? 'Published' : 'Draft'), ' ', state),
      meta.blocked && el('p', { class: 'form-status form-status--error' }, `Trait took this page down: ${meta.blocked.note} Write to Trait to have it looked at again.`),
      el('progress', { class: 'mp-bar', max: 100, value: meta.percent, 'aria-label': 'How complete your page is' }),
      el('p', { class: 'meta' }, `${meta.percent}% complete${meta.prompts.length ? '. Next:' : '.'}${page.portrait ? '' : ' Your page cannot be complete without your portrait.'}`),
      meta.prompts.length ? el('ul', { class: 'mp-prompts' }, meta.prompts.slice(0, 3).map((prompt) => el('li', {}, prompt))) : '',
      ...local.map(([label, what]) => el('p', { class: 'form-status form-status--error' }, `${label} has ${what}. Clients reach you through Trait, so a page with it cannot be published.`)),
      el('div', { class: 'mp-actions' },
        el('button', { type: 'button', class: `btn${meta.published ? ' primary' : ''}`, onclick: (e) => save(e.target) }, meta.published ? 'Save changes' : 'Save draft'),
        meta.published ? confirmButton('Unpublish', 'Confirm: hide my page', () => save(null, false), 'btn')
          : el('button', { type: 'button', class: 'btn primary', disabled: Boolean(meta.blocked), onclick: (e) => save(e.target, true) }, 'Publish'),
        el('button', { type: 'button', class: 'quiet', onclick: async () => { if (await save(null)) { selection.set({ makerPage: session.user.id, makerFrom: 'mypage' }); ctx.go('maker'); } } }, 'See it full size')),
      status].filter(Boolean));
  }
  async function save(control, publish) {
    let ok = false;
    await busyWhile(control, status, async () => {
      meta = await api.makers.save(wire(), publish);
      // Keep what is being typed; take the server's word for the photos and the lists it checked.
      Object.assign(page, meta.page);
      ok = true;
    });
    if (ok) { status.textContent = publish === true ? 'Published.' : publish === false ? 'Your page is a draft again.' : 'Saved.'; drawLists(); refresh(); }
    else drawMeter();
    return ok;
  }

  // ---------- photos ----------
  /** The size of a chosen picture, before it is prepared: a tiny picture looks poor at the top of a page. */
  const sizeOf = async (file) => { try { const bitmap = await createImageBitmap(file); const out = { w: bitmap.width, h: bitmap.height }; bitmap.close?.(); return out; } catch { return null; } };
  async function pick(input, max, add, min = 0) {
    photoStatus.classList.remove('form-status--error');
    const files = imageFiles(input.files).slice(0, max);
    input.value = '';
    if (!files.length) { photoStatus.textContent = `Please use ${PHOTO_TYPES} photos.`; photoStatus.classList.add('form-status--error'); return; }
    try {
      for (const file of files) {
        photoStatus.textContent = 'Adding the photo…';
        const size = min ? await sizeOf(file) : null;
        if (size && Math.min(size.w, size.h) < min) throw new Error(`That photo is too small (${size.w} × ${size.h} px). Please use one at least ${min} px on its shorter side.`);
        const photo = await preparePhoto(file);
        const stored = await api.upload(photo.full);
        add({ id: stored.id, url: photo.full });
      }
      photoStatus.textContent = '';
      await save(null); // a photo is kept with the page at once, so it is never lost
    } catch (e) {
      photoStatus.textContent = e.message || 'That photo could not be added.';
      photoStatus.classList.add('form-status--error');
      drawLists();
    }
  }
  const chooser = (label, max, add, disabled = false, min = 0) => {
    const input = el('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp,image/gif', hidden: true, multiple: max > 1, onchange: () => pick(input, max, add, min) });
    return el('span', { class: 'mp-chooser' }, el('button', { type: 'button', class: 'btn small', disabled, onclick: () => input.click() }, label), input);
  };
  // The two photos that open a page. Each is shown cropped exactly as the page crops it, with plain advice beside it.
  const MIN_SIDE = { portrait: 400, cover: 600 };
  const single = (key, label, tips) => {
    const box = el('div', { class: `mp-single mp-single--${key}` });
    const frame = key === 'portrait' ? 'mp-portrait mp-portrait--crop' : 'mp-crop-wide';
    const draw = () => box.replaceChildren(
      el('div', { class: 'mp-crop' }, page[key] ? picture(page[key], label, frame) : el('span', { class: `mp-empty-pic ${frame}` }, key === 'portrait' ? 'Your portrait goes here' : 'Your workshop goes here'),
        el('p', { class: 'field-hint' }, page[key] ? 'This is how your page crops it.' : `${key === 'portrait' ? 'Upright, 4 by 5' : 'Wide, 3 by 2'}. At least ${MIN_SIDE[key]} px on the shorter side.`)),
      el('div', { class: 'mp-single-words' }, el('ul', { class: 'mp-tips' }, tips.map((tip) => el('li', {}, tip))),
        el('div', { class: 'mp-row-actions' }, chooser(page[key] ? 'Change the photo' : `Upload ${label.toLowerCase()}`, 1, (photo) => { page[key] = photo; }, false, MIN_SIDE[key]),
          page[key] && el('button', { type: 'button', class: 'quiet', onclick: () => { page[key] = null; draw(); refresh(); } }, 'Remove'))));
    return { node: box, draw };
  };
  const portraitBox = single('portrait', 'Your portrait', ['You, alone, looking at the camera or at your work.', 'Daylight from a window, a plain background, head and shoulders.', 'No logos, no sunglasses, no picture of a watch: clients want to see who they are writing to.']);
  const coverBox = single('cover', 'Your workshop', ['The room where you work, taken from the door or from behind the bench.', 'Wide, in daylight, with the bench and tools in view. Tidy is good; real is better.', 'This is the first picture under your story.']);

  // ---------- lists that grow ----------
  const text = (obj, key, attrs = {}) => el('input', { value: obj[key] ?? '', oninput: (e) => { obj[key] = e.target.value; refresh(); }, ...attrs });
  const area = (obj, key, attrs = {}) => el('textarea', { class: 'plain-text', oninput: (e) => { obj[key] = e.target.value; refresh(); }, ...attrs }, obj[key] ?? '');
  const remove = (list, item, label) => el('button', { type: 'button', class: 'quiet mp-remove', 'aria-label': label, onclick: () => { list.splice(list.indexOf(item), 1); drawLists(); refresh(); } }, 'Remove');
  const training = el('div', { class: 'mp-rows' }), honours = el('div', { class: 'mp-rows' }), work = el('div', { class: 'mp-rows' }), bench = el('div', { class: 'mp-rows mp-rows--bench' }), chips = el('div', { class: 'chips mp-chips' });
  const own = el('input', { maxlength: 40, placeholder: 'Another technique', 'aria-label': 'Another technique' });
  function drawLists() {
    portraitBox.draw(); coverBox.draw();
    training.replaceChildren(...page.training.map((t) => el('div', { class: 'mp-row' }, text(t, 'years', { maxlength: 20, placeholder: '2009–2014', 'aria-label': 'Years', class: 'mp-short' }), text(t, 'text', { maxlength: 160, placeholder: 'School, house or atelier, and what you did there', 'aria-label': 'Where and what' }), remove(page.training, t, 'Remove this entry'))),
      el('button', { type: 'button', class: 'btn small', disabled: page.training.length >= PAGE.training, onclick: () => { page.training.push({ years: '', text: '' }); drawLists(); training.querySelector('.mp-row:last-of-type input')?.focus(); } }, 'Add an entry'));
    honours.replaceChildren(...page.honours.map((h) => {
      const kind = el('select', { 'aria-label': 'Kind', class: 'mp-short', onchange: () => { h.kind = kind.value; refresh(); } }, [['award', 'Award'], ['membership', 'Membership'], ['press', 'Press']].map(([v, label]) => el('option', { value: v }, label)));
      kind.value = h.kind;
      return el('div', { class: 'mp-row' }, kind, text(h, 'text', { maxlength: 160, placeholder: 'What, and from whom', 'aria-label': 'What' }), text(h, 'year', { type: 'number', min: 1900, max: 2100, placeholder: 'Year', 'aria-label': 'Year', class: 'mp-short' }), remove(page.honours, h, 'Remove this entry'));
    }), el('button', { type: 'button', class: 'btn small', disabled: page.honours.length >= PAGE.honours, onclick: () => { page.honours.push({ kind: 'award', text: '', year: '' }); drawLists(); } }, 'Add an entry'));
    work.replaceChildren(...page.work.map((w) => el('div', { class: 'mp-row mp-row--work' }, picture(w.photo, w.title || 'Past work', 'mp-thumb'),
      el('div', { class: 'mp-row-fields' }, el('div', { class: 'mp-row' }, text(w, 'title', { maxlength: 80, placeholder: 'Title', 'aria-label': 'Title' }), text(w, 'year', { type: 'number', min: 1900, max: 2100, placeholder: 'Year', 'aria-label': 'Year', class: 'mp-short' })),
        area(w, 'text', { rows: 2, maxlength: 400, placeholder: 'A few words about this piece', 'aria-label': 'About this piece' }), text(w, 'techniques', { maxlength: 120, placeholder: 'Techniques used', 'aria-label': 'Techniques used' }),
        remove(page.work, w, 'Remove this piece')))),
    chooser(`Add a piece (${page.work.length} of ${PAGE.work})`, 1, (photo) => page.work.push({ id: photo.id, photo, title: '', year: '', text: '', techniques: '' }), page.work.length >= PAGE.work));
    bench.replaceChildren(...page.bench.map((b) => el('div', { class: 'mp-row mp-row--work' }, picture(b.photo, b.caption || 'Bench photo', 'mp-thumb'),
      el('div', { class: 'mp-row-fields' }, text(b, 'caption', { maxlength: 80, placeholder: 'Caption', 'aria-label': 'Caption' }), remove(page.bench, b, 'Remove this photo')))),
    chooser(`Add photos (${page.bench.length} of ${PAGE.bench})`, PAGE.bench - page.bench.length, (photo) => page.bench.push({ id: photo.id, photo, caption: '' }), page.bench.length >= PAGE.bench));
    const all = [...new Set([...TECHNIQUES, ...page.techniques])];
    chips.replaceChildren(...all.map((t) => el('button', { type: 'button', class: 'chip lock', 'aria-pressed': String(page.techniques.includes(t)), onclick: () => {
      page.techniques = page.techniques.includes(t) ? page.techniques.filter((x) => x !== t) : page.techniques.length < PAGE.techniques ? [...page.techniques, t] : page.techniques;
      drawLists(); refresh();
    } }, t)));
  }
  const addOwn = () => { const t = own.value.trim().slice(0, 40); if (t && !page.techniques.includes(t) && page.techniques.length < PAGE.techniques) page.techniques.push(t); own.value = ''; drawLists(); refresh(); };
  own.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addOwn(); } });

  const languages = el('input', { maxlength: 240, placeholder: 'English, French', value: page.languages.join(', '), oninput: (e) => { page.languages = [...new Set(e.target.value.split(',').map((l) => l.trim().slice(0, 30)).filter(Boolean))].slice(0, PAGE.languages); refresh(); } });
  const number = (key, attrs) => el('input', { type: 'number', value: page[key] ?? '', oninput: (e) => { page[key] = e.target.value === '' ? null : Number(e.target.value); refresh(); }, ...attrs });
  const currency = el('select', { 'aria-label': 'Currency', onchange: () => { page.currency = currency.value; refresh(); } }, CURRENCIES.map((c) => el('option', { value: c }, c)));
  currency.value = page.currency;
  const part = (title, hint, ...body) => el('section', { class: 'mp-part', 'data-part': title }, el('h3', {}, title), hint && el('p', { class: 'meta' }, hint), body);
  const u = session.user;

  const form = el('form', { class: 'mp-form', onsubmit: (e) => e.preventDefault() },
    part('1. Your portrait', 'Your page opens with your face and your name. A page without a portrait cannot be published or marked complete.', portraitBox.node),
    part('2. Your workshop', 'Clients want to see where their watch will be made: the room, the bench, the tools, you at work.', coverBox.node,
      el('p', { class: 'eyebrow' }, 'More photos of the workshop'), el('p', { class: 'field-hint' }, 'Your bench, your tools and machines, your hands at work. A short caption helps.'), bench, photoStatus),
    part('The first lines', `Under your portrait: “${u.name}”, ${u.workshop ? `“${u.workshop}”` : 'your workshop'} and ${countryName(u.country) || 'your country'}. Change those in your workshop details.`,
      field('Headline, one line', text(page, 'headline', { maxlength: PAGE.headline, placeholder: 'Who you are as a watchmaker, in one line' })),
      field('City', text(page, 'city', { maxlength: PAGE.city, placeholder: 'Where your workshop is' }))),
    part('My story', 'How you came to watchmaking, what you care about, how many watches you make a year. Leave an empty line between paragraphs.',
      area(page, 'story', { rows: 10, maxlength: PAGE.story, 'aria-label': 'My story', placeholder: 'Write as you would speak to a client across the bench.' })),
    part('How I work with clients', 'What a client can expect from the first message to delivery.', area(page, 'how', { rows: 5, maxlength: PAGE.how, 'aria-label': 'How I work with clients' })),
    part('Training and experience', 'School, years, the houses and ateliers you worked at.', training),
    part('Techniques', `Choose up to ${PAGE.techniques}.`, chips, el('div', { class: 'mp-row' }, own, el('button', { type: 'button', class: 'btn small', onclick: addOwn }, 'Add')),
      field('More about your techniques, optional', area(page, 'techniquesNote', { rows: 3, maxlength: PAGE.note })),
      field('What I make in my own workshop', area(page, 'inHouse', { rows: 2, maxlength: PAGE.note, placeholder: 'Dials, hands, finishing, assembly…' })),
      field('What I source from others', area(page, 'sourced', { rows: 2, maxlength: PAGE.note, placeholder: 'Movements, cases, crystals, straps…' }), 'Clients respect a plain answer here.')),
    part('Facts', null,
      field('Languages, separated by commas', languages),
      el('div', { class: 'mp-row' }, field('Shortest lead time, weeks', number('leadMin', { min: 1, max: 156, step: 1 })), field('Longest, weeks', number('leadMax', { min: 1, max: 156, step: 1 }))),
      el('div', { class: 'mp-row' }, field('Usual price, from', number('priceMin', { min: 0, step: 'any' })), field('To', number('priceMax', { min: 0, step: 'any' })), field('Currency', currency)),
      field('Video link, optional', text(page, 'video', { type: 'url', maxlength: 200, placeholder: 'https://vimeo.com/…' }), 'A YouTube or Vimeo link. It is shown as a plain link, never played here.')),
    part('Awards, memberships and press', `Shown as “${STATED}”. Trait does not check these.`, honours),
    part('Past work, optional', 'A few pieces, if you wish. They sit near the end of your page, small: the page is about you and your workshop.', work),
    el('p', { class: 'meta' }, 'No e-mail, phone, web address or social names, please: clients reach you through Trait, where payments are held and protected.'));

  drawLists();
  preview.replaceChildren(pageView(me()));
  drawMeter();
  ctx.onLeave(() => clearTimeout(later));
  ctx.root.replaceChildren(el('p', { class: 'back-links' }, el('a', { href: '#makers' }, '← Workshop'), ' · ', el('a', { href: '#workshop' }, 'Workshop details')), ...head,
    el('div', { class: 'mp-builder' }, el('div', { class: 'mp-edit' }, meter, form),
      el('aside', { class: 'mp-preview' }, el('p', { class: 'eyebrow mp-preview-title' }, 'This is what clients see'), preview)));
}
