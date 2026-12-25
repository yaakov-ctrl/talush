// "My designs": the client's own catalogue. Every watch kept in the studio lands here by itself:
// one card per watch, and behind the card every version of it.
import { normalize, validate } from '../engine.js';
import { renderTop } from '../render.js';
import { productionRoute } from '../designer.js';
import { el, svg, loading, empty, failure, pageHead, statusLine, busyWhile, confirmButton, date } from './dom.js';
import { backend, session, selection } from './session.js';
import { specLine, lookLine, specDiff } from './spec.js';
import { searchWords } from './catalogue.js';
import * as studio from './studio.js';
import { ground } from './tint.js';
import { watches } from '../market.js';
import { downloadMenu } from './photoview.js'; // photo: download and share

const compare = { watch: null, ids: [] }; // the two versions being compared on a watch's page
const view = { text: '', sort: 'new' }; // kept while the page is open, so a redraw does not lose the search
const versionCount = (watch) => `${watch.versions.length} ${watch.versions.length === 1 ? 'version' : 'versions'}`;
/** What a search looks through: every name the watch has had, and what its latest version is made of. */
const words = (watch) => {
  const design = normalize(watch.versions[0].design);
  return `${[...new Set(watch.versions.map((v) => v.name))].join(' ')} ${searchWords(design)} ${specLine(design)} ${productionRoute(design).name}`.toLowerCase();
};

/** One name for every version of a watch, in the catalogue and in the copies this browser holds. */
async function renameWatch(api, watch, next) {
  await api.designs.renameWatch(watch.id, next);
  const ids = new Set(watch.versions.map((v) => v.id));
  for (const v of studio.journey.versions) if (v.watch === watch.id || ids.has(v.saved?.id)) { v.name = next; if (v.saved) delete v.saved.at; }
  studio.save();
}
/** A small "More" menu: closes when something outside it is pressed, or with Escape. */
function moreMenu(label, items) {
  const menu = el('details', { class: 'card-menu' }, el('summary', { 'aria-label': label, title: 'Rename, duplicate or remove' }, el('span', { 'aria-hidden': 'true' }, '⋯')), el('div', { class: 'card-menu-list' }, items));
  menu.addEventListener('toggle', () => {
    if (!menu.open) return;
    const shut = (e) => { if (e.type === 'keydown' ? e.key === 'Escape' : !menu.contains(e.target)) { menu.open = false; document.removeEventListener('pointerdown', shut, true); document.removeEventListener('keydown', shut, true); } };
    document.addEventListener('pointerdown', shut, true);
    document.addEventListener('keydown', shut, true);
  });
  return menu;
}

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
    const status = statusLine();
    const work = (action) => busyWhile(null, status, action);
    const card = (watch) => {
      const latest = watch.versions[0], design = normalize(latest.design);
      const title = el('h3', { class: 'watch-group-name', title: watch.name }, watch.name);
      const head = el('div', { class: 'design-card-head' }, title);
      /** Rename in place: the name becomes a field, Enter keeps it, Escape leaves it. */
      const rename = () => {
        const field = el('input', { class: 'card-rename-input', value: watch.name, maxlength: 60, required: true, 'aria-label': `New name for ${watch.name}`, onkeydown: (e) => { if (e.key === 'Escape') drawDesigns(ctx); } });
        const keepIt = el('button', { class: 'btn small primary' }, 'Save name');
        head.replaceChildren(el('form', { class: 'card-rename', onsubmit: (e) => { e.preventDefault(); const next = field.value.trim(); if (!next || next === watch.name) return drawDesigns(ctx); busyWhile(keepIt, status, async () => { await renameWatch(api, watch, next); drawDesigns(ctx); }); } },
          field, el('div', { class: 'card-rename-actions' }, keepIt, el('button', { type: 'button', class: 'quiet', onclick: () => drawDesigns(ctx) }, 'Cancel'))));
        field.focus(); field.select();
      };
      head.append(moreMenu(`More for ${watch.name}`, [
        el('button', { type: 'button', class: 'card-menu-item', onclick: rename }, 'Rename'),
        el('button', { type: 'button', class: 'card-menu-item', title: 'Start a new watch from the latest version', onclick: () => work(async () => { await api.designs.save({ name: `${watch.name} (copy)`.slice(0, 60), design, note: `Copied from ${watch.name}`.slice(0, 140) }); drawDesigns(ctx); }) }, 'Duplicate'),
        confirmButton('Remove', watch.versions.length > 1 ? `Remove all ${watch.versions.length} versions?` : 'Remove for good?', () => work(async () => { await api.designs.removeWatch(watch.id); drawDesigns(ctx); }), 'card-menu-item card-menu-item--no'),
      ]));
      return el('article', { class: 'design-card watch-group', 'data-id': watch.id },
        ground(el('button', { type: 'button', class: 'design-card-art', 'aria-label': `Open ${watch.name}`, onclick: () => openWatch(watch) },
          svg(renderTop(design, { crop: true, detail: 'thumb' }), 'design-thumb')), design),
        el('div', { class: 'design-card-body' },
          head,
          el('p', { class: 'look-line' }, lookLine(design)),
          el('p', { class: 'spec-line' }, specLine(design)),
          el('p', { class: 'meta' }, `${versionCount(watch)} · changed ${date(watch.updatedAt)}`),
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
    const search = el('input', { type: 'search', class: 'filter-search', 'aria-label': 'Search my designs', placeholder: 'Search by name, colour, strap, metal or movement', value: view.text, oninput: (e) => { view.text = e.target.value; apply(); } });
    const sort = el('select', { 'aria-label': 'Order', onchange: (e) => { view.sort = e.target.value; apply(); } }, [['new', 'Newest first'], ['old', 'Oldest first'], ['name', 'By name']].map(([v, t]) => el('option', { value: v }, t)));
    sort.value = view.sort;

    const warning = unsynced && el('p', { class: 'form-status form-status--error', role: 'alert' }, `Some versions are not in your catalogue yet: ${unsynced.message}`);
    ctx.root.replaceChildren(...head, ...(warning ? [warning] : []), ...(list.length
      ? [el('form', { class: 'filters catalogue-bar', onsubmit: (e) => e.preventDefault() }, search, sort, el('a', { class: 'btn small', href: '#studio' }, 'Design a new watch')), count, status, grid]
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

    const name = el('input', { class: 'design-name', id: 'watch-name', value: watch.name, maxlength: 60, 'aria-label': 'Name of this watch' });
    const rename = el('button', { type: 'submit', class: 'btn small primary design-rename-save', hidden: true }, 'Save name');
    const edit = el('button', { type: 'button', class: 'quiet design-rename-edit', title: 'Give this watch another name', onclick: () => { name.focus(); name.select(); } }, 'Rename');
    name.addEventListener('input', () => { const dirty = (name.value.trim() || watch.name) !== watch.name; rename.hidden = !dirty; edit.hidden = dirty; });
    const renameForm = el('form', {
      class: 'design-rename watch-rename', onsubmit: (e) => {
        e.preventDefault();
        const next = name.value.trim() || watch.name;
        busyWhile(rename, status, async () => { await renameWatch(api, watch, next); drawWatch(ctx); });
      },
    }, el('h1', { class: 'sr-only' }, watch.name), name, edit, rename);

    // Two versions side by side: the drawings, and every line of the specification that differs.
    const picked = compare.watch === watch.id ? compare.ids.filter((id) => watch.versions.some((v) => v.id === id)) : [];
    Object.assign(compare, { watch: watch.id, ids: picked });
    const numberOf = (item) => watch.versions.length - watch.versions.indexOf(item); // counted as they are listed, so the numbers always match "N versions"
    const pick = (item) => { compare.ids = picked.includes(item.id) ? picked.filter((id) => id !== item.id) : [...picked, item.id].slice(-2); drawWatch(ctx); };
    const compared = () => {
      const [a, b] = picked.map((id) => watch.versions.find((v) => v.id === id)).sort((x, y) => numberOf(x) - numberOf(y));
      const da = normalize(a.design), db = normalize(b.design), rows = specDiff(da, db);
      const side = (item, design) => el('figure', { class: 'compare-side' }, ground(el('div', { class: 'compare-art' }, svg(renderTop(design, { crop: true, detail: 'thumb' }), 'design-thumb')), design), el('figcaption', {}, `Version ${numberOf(item)}`));
      return el('section', { class: 'compare', 'aria-label': 'Two versions side by side' },
        el('div', { class: 'compare-head' }, el('h3', {}, `Version ${numberOf(a)} and version ${numberOf(b)}`), el('button', { type: 'button', class: 'quiet', onclick: () => { compare.ids = []; drawWatch(ctx); } }, 'Close')),
        el('div', { class: 'compare-body' }, side(a, da), side(b, db),
          rows.length ? el('table', { class: 'compare-rows' }, el('thead', {}, el('tr', {}, el('th', {}, 'What differs'), el('th', {}, `Version ${numberOf(a)}`), el('th', {}, `Version ${numberOf(b)}`))),
            el('tbody', {}, rows.map(([k, x, y]) => el('tr', {}, el('th', { scope: 'row' }, k), el('td', {}, x), el('td', {}, y)))))
            : el('p', { class: 'meta compare-same' }, 'These two versions have the same specification.')));
    };

    const card = (item, i) => {
      const design = normalize(item.design);
      const buildable = !validate(design).some((issue) => issue.level === 'error');
      const number = numberOf(item), on = picked.includes(item.id);
      return el('article', { class: `design-card version-card${on ? ' version-card--picked' : ''}`, 'data-id': item.id },
        ground(el('button', { type: 'button', class: 'design-card-art', 'aria-label': `Open version ${number} in the studio`, onclick: () => openVersion(item, 'studio') },
          svg(renderTop(design, { crop: true, detail: 'thumb' }), 'design-thumb')), design),
        el('div', { class: 'design-card-body' },
          el('h3', { class: 'version-title' }, `Version ${number}`, i === 0 && watch.versions.length > 1 && el('span', { class: 'version-tag' }, 'Latest')),
          item.name !== watch.name && el('p', { class: 'meta' }, `Named “${item.name}”`),
          el('p', { class: 'version-note' }, item.note || (number === 1 ? 'Where this watch began.' : 'Saved from the studio.')),
          el('p', { class: 'meta version-when' }, el('span', {}, `${date(item.updatedAt, true)}${buildable ? '' : ' · needs a correction before it can be commissioned'}`),
            watch.versions.length > 1 && el('button', { type: 'button', class: 'quiet version-compare', 'aria-pressed': String(on), title: 'Choose two versions to see them side by side', onclick: () => pick(item) }, on ? 'Comparing' : 'Compare')),
          el('div', { class: 'design-actions' },
            el('button', { type: 'button', class: `btn small${i === 0 ? ' primary' : ''}`, onclick: () => openVersion(item, 'studio') }, 'Open in studio')),
          el('div', { class: 'design-more' },
            el('button', { type: 'button', class: 'quiet', title: 'See the full specification and invite watchmakers to quote', onclick: () => openVersion(item, 'dossier') }, 'Finalise'),
            downloadMenu(design, { name: item.name, watch: watch.id, cls: 'quiet', label: 'Download', up: true, onMakePhoto: () => { studio.showPhotoTab(); openVersion(item, 'studio'); } }), // photo
            confirmButton('Remove', 'Remove for good?', () => work(async () => { await api.designs.remove(item.id); if (watch.versions.length > 1) drawWatch(ctx); else ctx.go('designs'); }), 'quiet'))));
    };

    ctx.root.replaceChildren(back,
      el('div', { class: 'watch-head' },
        renameForm,
        el('p', { class: 'look-line' }, lookLine(normalize(latest.design))),
        el('p', { class: 'meta' }, `${versionCount(watch)} · changed ${date(watch.updatedAt)}${watch.versions.length > 1 ? ' · choose “Compare” on two versions to see them side by side' : ''}`),
        el('div', { class: 'watch-tools' },
          el('button', { type: 'button', class: 'quiet', title: 'Start a new watch from the latest version', onclick: () => work(async () => { await api.designs.save({ name: `${watch.name} (copy)`.slice(0, 60), design: normalize(latest.design) }); ctx.go('designs'); }) }, 'Duplicate'),
          confirmButton('Remove watch', watch.versions.length > 1 ? `Remove all ${watch.versions.length} versions?` : 'Remove for good?', () => work(async () => { await api.designs.removeWatch(watch.id); ctx.go('designs'); }), 'quiet')),
        status),
      picked.length === 2 ? compared() : '',
      picked.length === 1 ? el('p', { class: 'meta compare-hint', role: 'status' }, 'Choose one more version to compare.') : '',
      el('div', { class: 'design-grid version-grid' }, watch.versions.map(card)));
  } catch (e) {
    if (ctx.alive()) ctx.root.replaceChildren(back, failure(e, () => drawWatch(ctx)));
  }
}
