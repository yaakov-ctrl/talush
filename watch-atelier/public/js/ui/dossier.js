// Finalise a design and commission it. Signing in on the way never loses the design.
import { OPTIONS } from '../catalog.js';
import { normalize, validate, OTHER_HOUSES } from '../engine.js';
import { renderTop } from '../render.js';
import { productionRoute } from '../designer.js';
import { el, svg, empty, statusLine, busyWhile } from './dom.js';
import { session, backend, selection, signIn } from './session.js';
import { specList, checks, referenceFigure, sectionView, techSheet } from './spec.js';
import { journey, save, currentVersion, autoSave } from './studio.js';
import { preparePhoto } from './photos.js';
import { mountPhotoView } from './photoview.js';
import { zoomView, zoomState, closeFull } from './zoom.js';
import { regionPicker } from './makers.js';
import { PLACEHOLDER_NAMES } from '../market.js';

const STEPS = [
  ['Verified watchmakers send sealed offers', 'Each offer states price, lead time, payments and warranty. Only you see them.'],
  ['You choose one offer and pay the deposit', 'You pay Trait, not the watchmaker. Trait holds the money.'],
  ['You approve the technical drawing', 'Nothing is cut, and no money is released, before you approve it.'],
  ['Your watch is made', 'Photos at every step. You write to your watchmaker here.'],
  ['Testing and delivery', 'The final payment is held until the watch is in your hands.'],
];

/** Why the engraving box is empty, when we emptied it. Kept per design name so a redraw still says it. */
let cleared = null;

const dossierZoom = zoomState();

export function drawDossier(ctx) {
  const version = currentVersion();
  if (!version) {
    ctx.root.replaceChildren(empty('There is no design to finalise yet. Describe a watch in the studio first.', el('a', { class: 'btn primary', href: '#studio' }, 'Open the studio')));
    return;
  }
  const d = version.design = normalize(version.design);
  const redraw = () => { save(); drawDossier(ctx); };
  const set = (patch) => { version.design = normalize({ ...version.design, ...patch }); autoSave(version); redraw(); };
  const status = statusLine();
  const field = (label, node, wide, hint) => el('label', { class: wide ? 'wide' : '' }, el('span', { class: 'eyebrow' }, label), node, hint && el('span', { class: 'field-hint' }, hint));
  const pick = (key, map) => { const n = el('select', { onchange: (e) => set({ [key]: e.target.value }) }, Object.entries(map).map(([v, t]) => el('option', { value: v }, t))); n.value = d[key]; return n; };

  const share = el('input', { type: 'checkbox', checked: journey.shareReference !== false, onchange: (e) => { journey.shareReference = e.target.checked; save(); } });
  const photoStatus = statusLine();
  const file = el('input', {
    type: 'file', disabled: true, accept: 'image/jpeg,image/png,image/webp,image/gif', onchange: (e) => busyWhile(null, photoStatus, async () => {
      if (!e.target.files[0]) return;
      journey.reference = (await preparePhoto(e.target.files[0])).full;
      redraw();
    }),
  });
  const agree = el('input', { type: 'checkbox', onchange: (e) => { file.disabled = !e.target.checked; } });
  const reference = el('div', { class: 'dossier-reference wide' }, journey.reference
    ? [referenceFigure(journey.reference, 'Your reference photo'),
      el('label', { class: 'check' }, share, 'Show this photo to watchmakers who view the commission'),
      el('button', { type: 'button', class: 'quiet', onclick: () => { journey.reference = null; redraw(); } }, 'Remove photo')]
    : [el('p', { class: 'eyebrow' }, 'Reference photo, optional'),
      el('label', { class: 'check' }, agree, 'My photo is inspiration only: no logos or copies.'),
      el('label', { class: 'file-field' }, el('span', { class: 'field-hint' }, 'Tick the box above, then choose a photo.'), file)],
  photoStatus);

  // An engraving that names another watch house is never carried: say so instead of silently emptying the box.
  const engraving = el('input', {
    maxlength: 40, value: d.engraving, placeholder: 'Initials, a date, a few words', onchange: (e) => {
      const asked = e.target.value.trim();
      cleared = asked && OTHER_HOUSES.test(asked) ? { version, asked } : null;
      set({ engraving: e.target.value });
    },
  });
  const engravingNote = cleared?.version === version && !d.engraving
    ? el('p', { class: 'wide form-status form-status--error engraving-cleared', role: 'alert' },
      `Your engraving “${cleared.asked}” was left empty because it names another watch house. A bespoke watch cannot carry another brand’s name: it would pass the piece off as theirs. Write initials, a date or your own words instead.`)
    : '';
  if (cleared?.version !== version || d.engraving) cleared = null;

  let sure = '', wait = false;
  const nameInput = el('input', { type: 'text', maxlength: 60, required: true, value: PLACEHOLDER_NAMES.test(version.name ?? '') ? '' : version.name ?? '', placeholder: 'For example: Lagoon at Noon', 'aria-label': 'Name of this watch' });
  const asked = selection.get().askMaker;
  // maker gallery (begin): ordered from a watchmaker's gallery design, the request goes to that watchmaker alone unless the client says otherwise
  const others = el('input', { type: 'checkbox', 'aria-label': 'Also ask other watchmakers' });
  const creditNote = journey.credit?.maker && el('p', { class: 'wide meta design-credit', role: 'note' }, `Based on a design by ${journey.credit.maker}.`);
  const askedNote = asked?.id && (asked.only || session.user?.role === 'client') && el('p', { class: 'wide meta asked-maker', role: 'note' },
    asked.only ? [`Your request goes to ${asked.name} alone. `, el('label', { class: 'asked-others' }, others, ' Also ask other watchmakers')]
      : [`You are asking ${asked.name} for an offer. Other watchmakers in the countries you choose can answer too. `,
        el('button', { type: 'button', class: 'quiet', onclick: (e) => { selection.set({ askMaker: null }); e.target.parentNode.remove(); } }, 'Ask everyone instead')]);
  // maker gallery (end)
  const maker = session.user?.role === 'maker';
  const blocked = validate(d).some((i) => i.level === 'error');
  const submit = el('button', { class: 'btn primary wide', disabled: maker || blocked },
    session.user ? 'Invite watchmakers to quote' : 'Sign in and invite watchmakers');
  const form = el('form', {
    class: 'form commission-form', onsubmit: (e) => {
      e.preventDefault();
      if (!session.user) return signIn('dossier');
      busyWhile(submit, status, async () => {
        const api = await backend();
        const title = nameInput.value.trim();
        if (!title || PLACEHOLDER_NAMES.test(title)) { nameInput.focus(); throw new Error('Give this watch a name of its own first: watchmakers will know it by that name.'); }
        // The same watch sent twice is asked about once, not refused.
        if (sure !== title) {
          const twin = (await api.commissions.list()).find((c) => c.status === 'open' && c.title.toLowerCase() === title.toLowerCase());
          if (twin) { sure = title; throw new Error(`“${twin.title}” is already out for offers (see Commissions). Press the button again to send it a second time.`); }
        }
        let url = null;
        if (journey.reference && journey.shareReference !== false) url = (await api.upload(journey.reference)).url;
        let made;
        const ask = selection.get().askMaker;
        const body = { title, notes: journey.notes ?? '', design: version.design, reference: url, offersFrom: journey.offersFrom ?? [], ...(ask?.id && { invite: ask.id }), ...(wait && { wait: true }),
          ...(ask?.only && !others.checked && { only: true, wait: true }), ...((ask?.piece ?? journey.credit?.piece) && { piece: ask?.piece ?? journey.credit.piece }) }; // maker gallery: direct order, credit kept
        try { made = await api.commissions.create(body); } catch (err) {
          if (/No watchmaker in the countries/.test(err.message)) { wait = true; throw new Error('No watchmaker in the countries you chose can send offers yet. Choose Anywhere above, or press the button again to send it and wait.'); }
          throw err;
        }
        selection.set({ askMaker: null });
        journey.notes = '';
        save();
        if (made?.id) selection.set({ order: made.id, makerId: null });
        location.hash = made?.id ? 'order' : 'commissions';
      });
    },
  },
  el('h3', { class: 'wide form-title' }, 'Last details'),
  field('Name of this watch', nameInput, true, 'Watchmakers will know your watch by this name.'),
  field('Your wrist, cm', el('input', { type: 'number', min: 13, max: 23, step: 0.5, value: d.wrist, onchange: (e) => set({ wrist: e.target.value }) }), false, 'Measured around the wrist bone.'),
  field('Finishing grade', pick('quality', OPTIONS.quality), false, 'How much hand finishing you ask for.'),
  field('Caseback engraving, optional', engraving, true),
  engravingNote,
  field('Note to the watchmaker, optional', el('textarea', { class: 'plain-text', rows: 3, maxlength: 500, placeholder: 'Anything the drawing does not say. No personal details, please.', oninput: (e) => { journey.notes = e.target.value; save(); } }, journey.notes ?? ''), true),
  reference,
  regionPicker({ value: Array.isArray(journey.offersFrom) ? journey.offersFrom : [], onchange: (codes) => { journey.offersFrom = codes; wait = false; save(); } }),
  askedNote, creditNote,
  el('p', { class: 'wide meta region-note' }, 'Verified watchmakers send prices and timelines. You choose who, and from where.'),
  blocked && el('p', { class: 'wide form-status form-status--error' }, 'This design has a contradiction (marked above). Fix it first, then it can be sent to watchmakers.'),
  submit,
  el('p', { class: 'wide meta no-payment' }, 'Inviting offers costs nothing and commits you to nothing. The design is frozen as it stands when you send it.'),
  maker && el('p', { class: 'wide sub' }, 'You are signed in as a watchmaker. Commissions are placed from a client account.'),
  status);

  // The catalogue keeps this design by itself: there is no save button to press.
  if (session.user?.role === 'client') autoSave(version);
  const kept = session.user?.role === 'client' ? el('a', { class: 'save-done', href: '#designs' }, '✓ Kept in My designs')
    : !session.user ? el('p', { class: 'meta kept-note' }, 'Sign in and this design joins your own catalogue.') : '';

  const drawing = () => svg(renderTop(d), 'portrait');
  const art = el('div', { class: 'sheet-art' }, el('div', { class: 'sheet-stage' }, zoomView(drawing(), { state: dossierZoom, label: 'The front drawing of your watch', key: 'dossier', again: drawing })),
    null);
  ctx.onLeave(() => closeFull('dossier'));
  mountPhotoView(art, d, { returnTo: 'dossier', name: version.name, watch: version.watch });
  const route = productionRoute(d);
  const notes = validate(d).filter((i) => i.level === 'info');

  ctx.root.replaceChildren(
    el('p', { class: 'back-links' }, el('a', { href: '#studio' }, '← Back to the studio')),
    el('div', { class: 'head' }, el('div', {}, el('h1', { class: 'page-title' }, version.name),
      validate(d).some((i) => i.level === 'error')
        ? el('p', { class: 'sub dossier-sub' }, 'Fix what is listed under the specification, then invite offers.')
        : el('p', { class: 'sub dossier-sub checked' }, 'Checked: every part fits and works together. Ready for watchmakers’ offers.')), kept),
    el('div', { class: 'sheet' },
      art,
      el('div', { class: 'dossier-main' },
        el('h3', {}, 'Specification'), specList(d), checks(d, set),
        el('section', { class: 'route-card' }, el('h3', {}, 'How it will be made'), el('p', { class: 'route-name' }, route.name), el('p', { class: 'meta' }, route.note),
          notes.length > 0 && el('details', {}, el('summary', {}, `Manufacturing notes (${notes.length})`), notes.map((i) => el('p', {}, i.message)))),
        form,
        el('section', { class: 'what-next' }, el('h3', {}, 'What happens next'),
          el('ol', { class: 'steps' }, STEPS.map(([title, about]) => el('li', {}, el('strong', {}, title), el('span', {}, about))))))),
    sectionView(d),
    techSheet(d, { title: version.name, notes: journey.notes ?? '', intro: 'Every part, dimension, tolerance and test. Watchmakers receive exactly this.' }));
}
