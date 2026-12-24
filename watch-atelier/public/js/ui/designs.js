// "My designs": the client's own catalogue. Every watch kept in the studio lands here by itself.
import { normalize, validate } from '../engine.js';
import { renderTop } from '../render.js';
import { productionRoute } from '../designer.js';
import { el, svg, loading, empty, failure, pageHead, statusLine, busyWhile, confirmButton, date } from './dom.js';
import { backend, session } from './session.js';
import { specLine } from './spec.js';
import * as studio from './studio.js';

const view = { text: '', sort: 'new' }; // kept while the page is open, so a redraw does not lose the search

export async function drawDesigns(ctx) {
  const head = pageHead('Your catalogue', 'My designs', 'Every watch you design is kept here by itself. There is nothing to save. Open one to keep refining it, or finalise it to invite offers from watchmakers.').filter(Boolean);
  ctx.root.replaceChildren(...head, loading('Fetching your designs…'));
  try {
    let unsynced = null;
    await studio.syncDesigns().catch((e) => { unsynced = e; }); // the list still shows if one cannot be saved
    const api = await backend();
    const list = await api.designs.list();
    if (!ctx.alive()) return;

    const open = (item, design, to) => {
      // Show the copy this browser already holds, if there is one; otherwise bring it into the studio.
      const at = studio.journey.versions.findIndex((v) => v.saved?.id === item.id && v.saved?.by === session.user.id);
      studio.resetJourney();
      if (at >= 0) {
        const version = studio.journey.versions[at];
        if (version.name !== item.name) { version.name = item.name; delete version.saved.at; }
        studio.journey.at = at;
        studio.save();
      } else studio.keep(item.name, design, { id: item.id, by: session.user.id });
      location.hash = to;
    };

    const card = (item) => {
      const design = normalize(item.design), status = statusLine();
      const buildable = !validate(design).some((i) => i.level === 'error');
      const name = el('input', { class: 'design-name', value: item.name, maxlength: 60, 'aria-label': `Name of ${item.name}` });
      const rename = el('button', { type: 'submit', class: 'quiet design-rename-save', hidden: true }, 'Save name');
      name.addEventListener('input', () => { rename.hidden = (name.value.trim() || item.name) === item.name; });
      const work = (action) => busyWhile(null, status, action);
      return el('article', { class: 'design-card', 'data-id': item.id },
        el('button', { type: 'button', class: 'design-card-art', 'aria-label': `Open ${item.name} in the studio`, onclick: () => open(item, design, 'studio') },
          svg(renderTop(design, { crop: true, detail: 'thumb' }), 'design-thumb')),
        el('div', { class: 'design-card-body' },
          el('form', {
            class: 'design-rename', onsubmit: (e) => {
              e.preventDefault();
              const next = name.value.trim() || item.name;
              busyWhile(rename, status, async () => {
                await api.designs.save({ id: item.id, name: next, design });
                item.name = next;
                name.value = next;
                rename.hidden = true;
                for (const v of studio.journey.versions) if (v.saved?.id === item.id) { v.name = next; delete v.saved.at; }
                studio.save();
                status.textContent = 'Renamed.';
              });
            },
          }, name, rename),
          el('p', { class: 'spec-line' }, specLine(design)),
          el('p', { class: 'route' }, productionRoute(design).name),
          el('p', { class: 'meta' }, `Last changed ${date(item.updatedAt)}${buildable ? '' : ' · needs a correction before it can be commissioned'}`),
          el('div', { class: 'design-actions' },
            el('button', { type: 'button', class: 'btn small', onclick: () => open(item, design, 'studio') }, 'Open in studio'),
            el('button', { type: 'button', class: 'btn small primary', onclick: () => open(item, design, 'dossier') }, 'Finalise')),
          el('div', { class: 'design-more' },
            el('button', { type: 'button', class: 'quiet', onclick: () => work(async () => { await api.designs.save({ name: `${item.name} (copy)`.slice(0, 60), design }); drawDesigns(ctx); }) }, 'Duplicate'),
            confirmButton('Remove', 'Remove for good?', () => work(async () => { await api.designs.remove(item.id); drawDesigns(ctx); }), 'quiet')),
          status));
    };

    const grid = el('div', { class: 'design-grid' });
    const count = el('p', { class: 'meta filter-count', role: 'status' });
    const apply = () => {
      const q = view.text.trim().toLowerCase();
      const shown = list.filter((item) => !q || `${item.name} ${specLine(normalize(item.design))} ${productionRoute(normalize(item.design)).name}`.toLowerCase().includes(q))
        .sort((a, b) => (view.sort === 'name' ? a.name.localeCompare(b.name) : view.sort === 'old' ? a.updatedAt.localeCompare(b.updatedAt) : b.updatedAt.localeCompare(a.updatedAt)));
      count.textContent = q ? `${shown.length} of ${list.length} designs` : `${list.length} ${list.length === 1 ? 'design' : 'designs'}`;
      grid.replaceChildren(...(shown.length ? shown.map(card) : [empty('No design matches that search.', el('button', { type: 'button', class: 'btn small', onclick: () => { view.text = ''; search.value = ''; apply(); } }, 'Show all'))]));
    };
    const search = el('input', { type: 'search', class: 'filter-search', 'aria-label': 'Search my designs', placeholder: 'Search by name, material or movement', value: view.text, oninput: (e) => { view.text = e.target.value; apply(); } });
    const sort = el('select', { 'aria-label': 'Order', onchange: (e) => { view.sort = e.target.value; apply(); } }, [['new', 'Newest first'], ['old', 'Oldest first'], ['name', 'By name']].map(([v, t]) => el('option', { value: v }, t)));
    sort.value = view.sort;

    const warning = unsynced && el('p', { class: 'form-status form-status--error', role: 'alert' }, `Some versions are not in your catalogue yet: ${unsynced.message}`);
    ctx.root.replaceChildren(...head, ...(warning ? [warning] : []), ...(list.length
      ? [el('form', { class: 'filters catalogue-bar', onsubmit: (e) => e.preventDefault() }, search, sort, el('a', { class: 'btn small', href: '#studio' }, 'Design a new watch')), count, grid]
      : [empty('Your catalogue is empty. Describe a watch in the studio and it will appear here by itself.', el('a', { class: 'btn primary', href: '#studio' }, 'Open the studio'))]),
    el('p', { class: 'meta catalogue-foot' }, el('a', { href: '#signin' }, 'Your account and details')));
    if (list.length) apply();
  } catch (e) {
    if (ctx.alive()) ctx.root.replaceChildren(...head, failure(e, () => drawDesigns(ctx)));
  }
}
