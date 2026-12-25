// A watchmaker's own page: the builder (with a live preview), the page as clients read it, and the directory.
// Everything a watchmaker writes reaches the page as text; only Trait's own facts (verified, builds, reviews) are marked as Trait's.
import { PRESETS } from '../catalog.js';
import { normalize } from '../engine.js';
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
  if (photo.art) {
    return el('span', { class: `mp-pic mp-pic--art ${cls}`, role: 'img', 'aria-label': `${alt} (a Trait drawing, demo)` },
      svg(renderTop(normalize(PRESETS[photo.art]?.patch ?? {})), 'mp-art'), el('span', { class: 'mp-pic-demo' }, 'Demo: a Trait drawing'));
  }
  return el('span', { class: `mp-pic ${cls}` }, el('img', { src: photo.url, alt, loading: 'lazy' }));
}
const initials = (name) => String(name ?? '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
const portrait = (m, photo) => (photo ? picture(photo, `Portrait of ${m.name}`, 'mp-portrait') : el('span', { class: 'mp-portrait mp-portrait--none', 'aria-hidden': 'true' }, initials(m.name)));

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
/**
 * @param {object} m a watchmaker with `page`, as market.makerPage returns it (or the builder's own draft)
 * @returns {HTMLElement}
 */
export function pageView(m) {
  const p = m.page;
  const gallery = (items, cls, card) => el('div', { class: `mp-gallery ${cls}` }, items.map((item, i) => el('figure', { class: 'mp-piece' },
    el('button', { type: 'button', class: 'mp-open', 'aria-label': `Show larger: ${item.title || item.caption || 'photo'}`, onclick: () => lightbox(items, i) }, picture(item.photo, item.title || item.caption || 'Photo')), card(item))));
  const fact = (label, value, trait) => value && el('div', { class: `mp-fact${trait ? ' mp-fact--trait' : ''}` }, el('dt', {}, label), el('dd', {}, value));
  const weeks = p.leadMin && p.leadMax && p.leadMin !== p.leadMax ? `${p.leadMin} to ${p.leadMax} weeks` : p.leadMin || p.leadMax ? `About ${p.leadMin || p.leadMax} weeks` : '';
  const price = p.priceMin !== null && p.priceMax !== null && p.priceMin !== p.priceMax ? `${money(p.priceMin, p.currency)} to ${money(p.priceMax, p.currency)}` : p.priceMin !== null || p.priceMax !== null ? `From ${money(p.priceMin ?? p.priceMax, p.currency)}` : '';
  const section = (title, stated, ...body) => el('section', { class: 'mp-section' }, el('header', {}, el('h3', {}, title), stated && el('span', { class: 'mp-stated' }, STATED)), body);
  const HONOUR = { award: 'Award', membership: 'Member', press: 'Press' };
  const where = [p.city, countryName(m.country)].filter(Boolean).join(', ');
  return el('article', { class: 'mp' },
    el('header', { class: 'mp-head' },
      el('div', { class: `mp-cover${p.cover ? '' : ' mp-cover--none'}` }, p.cover ? picture(p.cover, `The workshop of ${m.workshop || m.name}`) : ''),
      el('div', { class: 'mp-id' }, portrait(m, p.portrait),
        el('div', { class: 'mp-names' }, el('h2', {}, m.workshop || m.name), el('p', { class: 'mp-who' }, [m.workshop && m.name, where].filter(Boolean).join(' · ')),
          verifiedMark({ verified: m.verified, open: m.open }))),
      p.headline && el('p', { class: 'mp-headline' }, p.headline)),
    el('dl', { class: 'mp-facts' },
      fact('Where', where), fact('Languages', p.languages.join(', ')), fact('Usual lead time', weeks), fact('Usual price', price),
      fact('At the bench', Number.isInteger(m.years) ? `${m.years} years` : ''), fact('Now', m.availability?.state === 'busy' ? `Busy until ${date(m.availability.until)}` : 'Accepting work'),
      fact('Built through Trait', m.builds ? `${m.builds} watch${m.builds === 1 ? '' : 'es'} delivered` : 'None yet', true),
      fact('Reviews', m.rating ? `${m.rating} of 5 · ${m.reviews.length}` : 'None yet', true),
      el('p', { class: 'mp-facts-note' }, `${STATED}, except “Built through Trait” and “Reviews”, which come from Trait’s own records.`)),
    p.story && section('My story', false, el('div', { class: 'mp-story' }, paragraphs(p.story))),
    p.how && section('How I work with clients', false, el('div', { class: 'mp-prose' }, paragraphs(p.how))),
    p.training.length > 0 && section('Training and experience', true, el('ol', { class: 'mp-timeline' }, p.training.map((t) => el('li', {}, el('span', { class: 'mp-years' }, t.years), el('span', {}, t.text))))),
    (p.techniques.length > 0 || p.techniquesNote || p.inHouse || p.sourced) && section('Techniques', true,
      p.techniques.length > 0 && el('p', { class: 'chips mp-chips' }, p.techniques.map((t) => el('span', { class: 'badge' }, t))),
      p.techniquesNote && el('div', { class: 'mp-prose' }, paragraphs(p.techniquesNote)),
      (p.inHouse || p.sourced) && el('div', { class: 'mp-two' }, p.inHouse && el('div', {}, el('h4', {}, 'Made in my workshop'), paragraphs(p.inHouse)), p.sourced && el('div', {}, el('h4', {}, 'Sourced from others'), paragraphs(p.sourced)))),
    p.work.length > 0 && section('Past work', true, gallery(p.work, 'mp-gallery--work', (w) => el('figcaption', {}, el('strong', {}, w.title || 'Untitled'), w.year ? el('span', { class: 'mp-year' }, ` ${w.year}`) : '', w.text && el('p', {}, w.text), w.techniques && el('p', { class: 'meta' }, w.techniques)))),
    p.bench.length > 0 && section('The bench', true, gallery(p.bench, 'mp-gallery--bench', (b) => (b.caption ? el('figcaption', { class: 'meta' }, b.caption) : ''))),
    p.honours.length > 0 && section('Awards, memberships and press', true, el('ul', { class: 'mp-honours' }, p.honours.map((h) => el('li', {}, el('span', { class: 'badge' }, HONOUR[h.kind]), el('span', {}, h.text, h.year ? el('span', { class: 'mp-year' }, ` ${h.year}`) : ''))))),
    p.video && section('Video', true, el('p', {}, el('a', { href: p.video, target: '_blank', rel: 'noopener noreferrer nofollow' }, 'Watch the video'), el('span', { class: 'meta' }, ' Opens another site.'))),
    section('Reviews', false, el('p', { class: 'meta' }, 'From Trait: only clients whose watch was made and delivered through Trait can leave a review.'),
      m.reviews?.length ? el('ul', { class: 'mp-reviews' }, m.reviews.map((r) => el('li', {}, el('p', { class: 'mp-review-head' }, stars(r.rating), el('span', { class: 'meta' }, ` ${r.by} · ${date(r.at)}`)), el('p', {}, r.text),
        r.reply && el('p', { class: 'mp-reply' }, el('span', { class: 'eyebrow' }, `Answer from ${m.workshop || m.name}`), r.reply.text)))) : el('p', { class: 'mp-none' }, 'No reviews yet.')));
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
      m.open && m.id.startsWith('demo-maker-') && el('p', { class: 'mp-banner', role: 'note' }, 'Demo: this watchmaker is invented, to show what a page looks like.'),
      pageView(m),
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
      grid.replaceChildren(...(list.length ? list.map((m) => el('button', { type: 'button', class: 'mp-card', onclick: () => openMaker(ctx, m.id, 'watchmakers') },
        el('span', { class: `mp-card-cover${m.cover ? '' : ' mp-cover--none'}` }, m.cover ? picture(m.cover, '') : ''),
        el('span', { class: 'mp-card-body' }, portrait(m, m.portrait),
          el('strong', {}, m.workshop || m.name), el('span', { class: 'meta' }, [m.workshop && m.name, [m.city, countryName(m.country)].filter(Boolean).join(', ')].filter(Boolean).join(' · ')),
          m.headline && el('span', { class: 'mp-card-line' }, m.headline),
          el('span', { class: 'chips mp-chips' }, m.techniques.slice(0, 3).map((t) => el('span', { class: 'badge' }, t)), el('span', { class: `badge badge--${m.open ? 'demo' : 'verified'}` }, m.open ? 'Demo watchmaker' : '✓ Verified')),
          el('span', { class: 'meta' }, [m.rating ? `${m.rating} of 5 (${m.reviews})` : 'No reviews yet', m.builds ? `${m.builds} delivered through Trait` : null].filter(Boolean).join(' · ')))))
        : [empty(all.length ? 'No watchmaker matches. Try another country or technique.' : 'No watchmaker has published a page yet.')]));
    };
    byCountry.onchange = () => { country = byCountry.value; draw(); };
    byTechnique.onchange = () => { technique = byTechnique.value; draw(); };
    draw();
    ctx.root.replaceChildren(...head, demo ? el('p', { class: 'mp-banner', role: 'note' }, 'Demo: these watchmakers are invented, to show what a page looks like. Their pictures are Trait’s own drawings.') : '',
      all.length ? el('div', { class: 'mp-filters' }, byCountry, byTechnique) : '', grid);
  } catch (e) {
    if (ctx.alive()) ctx.root.replaceChildren(...head, failure(e, () => drawDirectory(ctx)));
  }
}

// ---------- the builder ----------
const field = (label, node, hint) => el('label', { class: 'mp-field' }, el('span', { class: 'eyebrow' }, label), node, hint && el('span', { class: 'field-hint' }, hint));

export async function drawPageBuilder(ctx) {
  const head = pageHead('', 'My page', 'Your story, your bench and your work, as clients will read them.').filter(Boolean);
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
      el('p', { class: 'meta' }, `${meta.percent}% complete${meta.prompts.length ? '. Next:' : '.'}`),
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
  async function pick(input, max, add) {
    photoStatus.classList.remove('form-status--error');
    const files = imageFiles(input.files).slice(0, max);
    input.value = '';
    if (!files.length) { photoStatus.textContent = `Please use ${PHOTO_TYPES} photos.`; photoStatus.classList.add('form-status--error'); return; }
    try {
      for (const file of files) {
        photoStatus.textContent = 'Adding the photo…';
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
  const chooser = (label, max, add, disabled = false) => {
    const input = el('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp,image/gif', hidden: true, multiple: max > 1, onchange: () => pick(input, max, add) });
    return el('span', { class: 'mp-chooser' }, el('button', { type: 'button', class: 'btn small', disabled, onclick: () => input.click() }, label), input);
  };
  const single = (key, label, hint) => {
    const box = el('div', { class: 'mp-single' });
    const draw = () => box.replaceChildren(page[key] ? picture(page[key], label, key === 'portrait' ? 'mp-portrait' : 'mp-thumb-wide') : el('span', { class: `mp-empty-pic${key === 'portrait' ? ' mp-portrait' : ' mp-thumb-wide'}` }, 'None yet'),
      el('div', {}, el('p', { class: 'eyebrow' }, label), el('p', { class: 'field-hint' }, hint),
        el('div', { class: 'mp-row-actions' }, chooser(page[key] ? 'Change' : 'Choose a photo', 1, (photo) => { page[key] = photo; }),
          page[key] && el('button', { type: 'button', class: 'quiet', onclick: () => { page[key] = null; draw(); refresh(); } }, 'Remove'))));
    return { node: box, draw };
  };
  const portraitBox = single('portrait', 'Portrait', 'You, at the bench if you can. Clients trust faces.');
  const coverBox = single('cover', 'Workshop photo', 'A wide photo of your workshop. It opens your page.');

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
    part('Photos of you and your workshop', null, portraitBox.node, coverBox.node, photoStatus),
    part('The first lines', `Your page opens with “${u.workshop || u.name}”, your name and ${countryName(u.country) || 'your country'}. Change those in your workshop details.`,
      field('Headline, one line', text(page, 'headline', { maxlength: PAGE.headline, placeholder: 'What you make, in one line' })),
      field('City', text(page, 'city', { maxlength: PAGE.city, placeholder: 'Where your workshop is' }))),
    part('My story', 'How you came to watchmaking, what you care about, how many watches you make a year. Leave an empty line between paragraphs.',
      area(page, 'story', { rows: 10, maxlength: PAGE.story, 'aria-label': 'My story', placeholder: 'Write as you would speak to a client across the bench.' })),
    part('How I work with clients', 'What a client can expect from the first message to delivery.', area(page, 'how', { rows: 5, maxlength: PAGE.how, 'aria-label': 'How I work with clients' })),
    part('Training and experience', 'School, years, the houses and ateliers you worked at.', training),
    part('Techniques', `Choose up to ${PAGE.techniques}.`, chips, el('div', { class: 'mp-row' }, own, el('button', { type: 'button', class: 'btn small', onclick: addOwn }, 'Add')),
      field('More about your techniques, optional', area(page, 'techniquesNote', { rows: 3, maxlength: PAGE.note })),
      field('What I make in my own workshop', area(page, 'inHouse', { rows: 2, maxlength: PAGE.note, placeholder: 'Dials, hands, finishing, assembly…' })),
      field('What I source from others', area(page, 'sourced', { rows: 2, maxlength: PAGE.note, placeholder: 'Movements, cases, crystals, straps…' }), 'Clients respect a plain answer here.')),
    part('Past work', 'A photo, a title and a few words for each piece.', work),
    part('The bench', 'Your tools, your machines, work in progress.', bench),
    part('Awards, memberships and press', `Shown as “${STATED}”. Trait does not check these.`, honours),
    part('Facts', null,
      field('Languages, separated by commas', languages),
      el('div', { class: 'mp-row' }, field('Shortest lead time, weeks', number('leadMin', { min: 1, max: 156, step: 1 })), field('Longest, weeks', number('leadMax', { min: 1, max: 156, step: 1 }))),
      el('div', { class: 'mp-row' }, field('Usual price, from', number('priceMin', { min: 0, step: 'any' })), field('To', number('priceMax', { min: 0, step: 'any' })), field('Currency', currency)),
      field('Video link, optional', text(page, 'video', { type: 'url', maxlength: 200, placeholder: 'https://vimeo.com/…' }), 'A YouTube or Vimeo link. It is shown as a plain link, never played here.')),
    el('p', { class: 'meta' }, 'No e-mail, phone, web address or social names, please: clients reach you through Trait, where payments are held and protected.'));

  drawLists();
  preview.replaceChildren(pageView(me()));
  drawMeter();
  ctx.onLeave(() => clearTimeout(later));
  ctx.root.replaceChildren(el('p', { class: 'back-links' }, el('a', { href: '#makers' }, '← Workshop'), ' · ', el('a', { href: '#workshop' }, 'Workshop details')), ...head,
    el('div', { class: 'mp-builder' }, el('div', { class: 'mp-edit' }, meter, form),
      el('aside', { class: 'mp-preview' }, el('p', { class: 'eyebrow mp-preview-title' }, 'This is what clients see'), preview)));
}
