// "My designs": the client's own catalogue. Every watch kept in the studio lands here by itself:
// one card per watch, and behind the card every version of it.
import { normalize, validate } from '../engine.js';
import { renderTop } from '../render.js';
import { productionRoute } from '../designer.js';
import { el, svg, loading, empty, failure, pageHead, statusLine, busyWhile, confirmButton, date } from './dom.js';
import { backend, session, selection } from './session.js';
import { specLine } from './spec.js';
import * as studio from './studio.js';
import { ground } from './tint.js';
import { watches } from '../market.js';

const view = { text: '', sort: 'new' }; // kept while the page is open, so a redraw does not lose the search
const versionCount = (watch) => `${watch.versions.length} ${watch.versions.length === 1 ? 'version' : 'versions'}`;
/** What a search looks through: every name the watch has had, and what its latest version is made of. */
const words = (watch) => {
  const design = normalize(watch.versions[0].design);
  return `${[...new Set(watch.versions.map((v) => v.name))].join(' ')} ${specLine(design)} ${productionRoute(design).name}`.toLowerCase();
};

/** Put a saved version on the studio's page (or the dossier's). What is changed next is a new version of the same watch. */
function openVersion(item, to) {
  // Show the copy this browser already holds, if there is one; otherwise bring it into the studio.
  const at = studio.journey.versions.findIndex((v) => v.saved?.id === item.id && v.saved?.by === session.user.id);
  studio.resetJourney();
  if (at >= 0) {
    const version = studio.journey.versions[at];
    if (version.name !== item.name) { version.name = item.name; delete version.saved.at; }
    version.watch = item.watchId ?? version.watch;
    studio.journey.at = at;
    studio.save();
  } else studio.keep(item.name, normalize(item.design), { id: item.id, by: session.user.id }, undefined, item.watchId);
  location.hash = to;
}

export async function drawDesigns(ctx) {
  const head = pageHead('', 'My designs', 'One card per watch. Open a card to see every version of it.').filter(Boolean);
  ctx.root.replaceChildren(...head, loading('Fetching your designs…'));
  try {
    let unsynced = null;
    await studio.syncDesigns().catch((e) => { unsynced = e; }); // the list still shows if one cannot be saved
    const api = await backend();
    const list = await api.designs.list();
    if (!ctx.alive()) return;

    const all = watches(list);
    const openWatch = (watch) => { selection.set({ watch: watch.id }); ctx.go('watch'); };
    const card = (watch) => {
      const latest = watch.versions[0], design = normalize(latest.design);
      return el('article', { class: 'design-card watch-group', 'data-id': watch.id },
        ground(el('button', { type: 'button', class: 'design-card-art', 'aria-label': `Open ${watch.name}`, onclick: () => openWatch(watch) },
          svg(renderTop(design, { crop: true, detail: 'thumb' }), 'design-thumb')), design),
        el('div', { class: 'design-card-body' },
          el('h3', { class: 'watch-group-name' }, watch.name),
          el('p', { class: 'spec-line' }, specLine(design)),
          el('p', { class: 'meta' }, `${versionCount(watch)} · last changed ${date(watch.updatedAt)}`),
          el('div', { class: 'design-actions' },
            el('button', { type: 'button', class: 'btn small', onclick: () => openWatch(watch) }, 'Open'))));
    };

    const grid = el('div', { class: 'design-grid' });
    const count = el('p', { class: 'meta filter-count', role: 'status' });
    const apply = () => {
      const q = view.text.trim().toLowerCase();
      const shown = all.filter((w) => !q || words(w).includes(q))
        .sort((a, b) => (view.sort === 'name' ? a.name.localeCompare(b.name) : view.sort === 'old' ? a.updatedAt.localeCompare(b.updatedAt) : b.updatedAt.localeCompare(a.updatedAt)));
      count.textContent = q ? `${shown.length} of ${all.length} watches` : `${all.length} ${all.length === 1 ? 'watch' : 'watches'}`;
      grid.replaceChildren(...(shown.length ? shown.map(card) : [empty('No watch matches that search.', el('button', { type: 'button', class: 'btn small', onclick: () => { view.text = ''; search.value = ''; apply(); } }, 'Show all'))]));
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

/** One watch: its versions, newest first. */
export async function drawWatch(ctx) {
  const back = el('a', { class: 'quiet watch-back', href: '#designs' }, '← My designs');
  ctx.root.replaceChildren(back, loading('Fetching your watch…'));
  try {
    const api = await backend();
    const watch = watches(await api.designs.list()).find((w) => w.id === selection.get().watch);
    if (!ctx.alive()) return;
    if (!watch) {
      ctx.root.replaceChildren(back, empty('This watch is no longer in your catalogue.', el('a', { class: 'btn primary', href: '#designs' }, 'My designs')));
      return;
    }
    const status = statusLine();
    const work = (action) => busyWhile(null, status, action);
    const latest = watch.versions[0];

    const name = el('input', { class: 'design-name', value: watch.name, maxlength: 60, 'aria-label': 'Name of this watch' });
    const rename = el('button', { type: 'submit', class: 'quiet design-rename-save', hidden: true }, 'Save name');
    name.addEventListener('input', () => { rename.hidden = (name.value.trim() || watch.name) === watch.name; });
    const renameForm = el('form', {
      class: 'design-rename watch-rename', onsubmit: (e) => {
        e.preventDefault();
        const next = name.value.trim() || watch.name;
        busyWhile(rename, status, async () => {
          await api.designs.renameWatch(watch.id, next);
          const ids = new Set(watch.versions.map((v) => v.id));
          for (const v of studio.journey.versions) if (v.watch === watch.id || ids.has(v.saved?.id)) { v.name = next; if (v.saved) delete v.saved.at; }
          studio.save();
          drawWatch(ctx);
        });
      },
    }, name, rename);

    const card = (item, i) => {
      const design = normalize(item.design);
      const buildable = !validate(design).some((issue) => issue.level === 'error');
      return el('article', { class: 'design-card version-card', 'data-id': item.id },
        ground(el('button', { type: 'button', class: 'design-card-art', 'aria-label': `Open version ${item.version ?? 1} in the studio`, onclick: () => openVersion(item, 'studio') },
          svg(renderTop(design, { crop: true, detail: 'thumb' }), 'design-thumb')), design),
        el('div', { class: 'design-card-body' },
          el('h3', { class: 'version-title' }, `Version ${item.version ?? 1}`, i === 0 && watch.versions.length > 1 && el('span', { class: 'version-tag' }, 'Latest')),
          item.name !== watch.name && el('p', { class: 'meta' }, item.name),
          item.note && el('p', { class: 'version-note' }, item.note),
          el('p', { class: 'meta' }, `${date(item.updatedAt, true)}${buildable ? '' : ' · needs a correction before it can be commissioned'}`),
          el('div', { class: 'design-actions' },
            el('button', { type: 'button', class: `btn small${i === 0 ? ' primary' : ''}`, onclick: () => openVersion(item, 'studio') }, 'Open in studio')),
          el('div', { class: 'design-more' },
            el('button', { type: 'button', class: 'quiet', onclick: () => openVersion(item, 'dossier') }, 'Finalise'),
            confirmButton('Remove', 'Remove for good?', () => work(async () => { await api.designs.remove(item.id); if (watch.versions.length > 1) drawWatch(ctx); else ctx.go('designs'); }), 'quiet'))));
    };

    ctx.root.replaceChildren(back,
      el('div', { class: 'watch-head' },
        renameForm,
        el('p', { class: 'meta' }, `${versionCount(watch)} · last changed ${date(watch.updatedAt)}`),
        el('div', { class: 'watch-tools' },
          el('button', { type: 'button', class: 'quiet', title: 'Start a new watch from the latest version', onclick: () => work(async () => { await api.designs.save({ name: `${watch.name} (copy)`.slice(0, 60), design: normalize(latest.design) }); ctx.go('designs'); }) }, 'Duplicate'),
          confirmButton('Remove watch', watch.versions.length > 1 ? `Remove all ${watch.versions.length} versions?` : 'Remove for good?', () => work(async () => { await api.designs.removeWatch(watch.id); ctx.go('designs'); }), 'quiet')),
        status),
      el('div', { class: 'design-grid version-grid' }, watch.versions.map(card)));
  } catch (e) {
    if (ctx.alive()) ctx.root.replaceChildren(back, failure(e, () => drawWatch(ctx)));
  }
}
