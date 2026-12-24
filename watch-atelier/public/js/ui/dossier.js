// Finalise a design and commission it. Signing in on the way never loses the design.
import { OPTIONS } from '../catalog.js';
import { normalize, validate } from '../engine.js';
import { renderTop } from '../render.js';
import { productionRoute } from '../designer.js';
import { el, svg, empty, statusLine, busyWhile } from './dom.js';
import { session, backend, selection, signIn } from './session.js';
import { specList, checks, referenceFigure, sectionView } from './spec.js';
import { journey, save, currentVersion, saveButton, autoSave } from './studio.js';
import { preparePhoto } from './photos.js';

export function drawDossier(ctx) {
  const version = currentVersion();
  if (!version) {
    ctx.root.replaceChildren(empty('There is no design to finalise yet.', el('a', { class: 'btn gold', href: '#studio' }, 'Open the studio')));
    return;
  }
  const d = version.design;
  const redraw = () => { save(); drawDossier(ctx); };
  const set = (patch) => { version.design = normalize({ ...version.design, ...patch }); autoSave(version); redraw(); };
  const status = statusLine();
  const field = (label, node, wide) => el('label', { class: wide ? 'wide' : '' }, el('span', { class: 'eyebrow' }, label), node);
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
      el('label', { class: 'check' }, share, 'Show this photo to makers who view the commission'),
      el('button', { type: 'button', class: 'quiet', onclick: () => { journey.reference = null; redraw(); } }, 'Remove photo')]
    : [el('label', { class: 'check' }, agree, 'My photo is inspiration only: no logos or copies.'), field('Reference photo, optional', file)],
  photoStatus);

  const maker = session.user?.role === 'maker';
  const submit = el('button', { class: 'btn gold wide', disabled: maker || validate(d).some((i) => i.level === 'error') },
    session.user ? 'Invite makers to quote' : 'Sign in and commission');
  const form = el('form', {
    class: 'form commission-form', onsubmit: (e) => {
      e.preventDefault();
      if (!session.user) return signIn('dossier');
      busyWhile(submit, status, async () => {
        const api = await backend();
        let url = null;
        if (journey.reference && journey.shareReference !== false) url = (await api.upload(journey.reference)).url;
        const made = await api.commissions.create({ title: version.name, notes: journey.notes ?? '', design: version.design, reference: url });
        journey.notes = '';
        save();
        if (made?.id) selection.set({ order: made.id, makerId: null });
        location.hash = made?.id ? 'order' : 'commissions';
      });
    },
  },
  field('Your wrist, cm', el('input', { type: 'number', min: 13, max: 23, step: 0.5, value: d.wrist, onchange: (e) => set({ wrist: e.target.value }) })),
  field('Finishing grade', pick('quality', OPTIONS.quality)),
  field('Caseback engraving', el('input', { maxlength: 40, value: d.engraving, onchange: (e) => set({ engraving: e.target.value }) }), true),
  field('Note to the maker (no personal details)', el('input', { maxlength: 500, value: journey.notes ?? '', oninput: (e) => { journey.notes = e.target.value; save(); } }), true),
  reference, submit,
  el('p', { class: 'wide meta no-payment' }, 'No payment is taken here. Commissioning invites offers only.'),
  maker && el('p', { class: 'wide sub' }, 'You are signed in as a watchmaker. Commissions are placed from a client account.'),
  status);

  ctx.root.replaceChildren(
    el('p', { class: 'back-links' }, el('a', { href: '#studio' }, '← Return to the studio')),
    el('div', { class: 'head' }, el('div', {}, el('p', { class: 'eyebrow' }, 'The dossier'), el('h2', {}, version.name)), saveButton(version, 'dossier') ?? ''),
    el('div', { class: 'sheet' },
      el('div', { class: 'sheet-art' }, svg(renderTop(d), 'portrait')),
      el('div', {}, specList(d), checks(d, set),
        el('p', { class: 'eyebrow' }, `Route to production: ${productionRoute(d).name}`), el('p', { class: 'sub' }, productionRoute(d).note),
        el('ol', { class: 'steps' }, ['Makers send sealed offers', 'You choose an offer', 'You approve the technical drawing', 'Your watch is made', 'Pressure test and delivery'].map((t) => el('li', {}, t))),
        el('details', {}, el('summary', {}, 'Manufacturing notes'), validate(d).filter((i) => i.level === 'info').map((i) => el('p', {}, i.message)),
          el('p', {}, 'Dimensions are compiled from catalogue and secondary sources; the maker verifies them against current drawings before production.')),
        form)),
    sectionView(d));
}
