// "My designs": the drawings saved to a client's account.
import { normalize } from '../engine.js';
import { renderTop } from '../render.js';
import { el, svg, loading, empty, failure, pageHead, statusLine, busyWhile, confirmButton, date } from './dom.js';
import { backend, session } from './session.js';
import { specLine } from './spec.js';
import { keep, resetJourney } from './studio.js';

export async function drawDesigns(ctx) {
  const head = pageHead('Your atelier', 'My designs', 'Saved to your account. Open one to keep refining, or finalise it.');
  ctx.root.replaceChildren(...head.filter(Boolean), loading('Fetching your designs…'));
  try {
    const list = await (await backend()).designs.list();
    if (!ctx.alive()) return;
    const card = (item) => {
      const design = normalize(item.design), status = statusLine();
      const open = (to) => {
        resetJourney();
        keep(item.name, design, { id: item.id, by: session.user.id });
        location.hash = to;
      };
      const name = el('input', { class: 'design-name', value: item.name, maxlength: 60, 'aria-label': 'Design name' });
      const rename = el('button', { type: 'submit', class: 'quiet' }, 'Rename');
      return el('article', { class: 'design-card' }, svg(renderTop(design), 'design-card-art'),
        el('form', {
          class: 'design-rename', onsubmit: (e) => {
            e.preventDefault();
            busyWhile(rename, status, async () => {
              await (await backend()).designs.save({ id: item.id, name: name.value.trim() || item.name, design });
              item.name = name.value.trim() || item.name;
              status.textContent = 'Renamed.';
            });
          },
        }, name, rename),
        el('p', { class: 'spec-line' }, specLine(design)), el('p', { class: 'meta' }, date(item.updatedAt)),
        el('div', { class: 'design-actions' },
          el('button', { type: 'button', class: 'btn small', onclick: () => open('studio') }, 'Open in studio'),
          el('button', { type: 'button', class: 'btn small', onclick: () => open('dossier') }, 'Finalise'),
          confirmButton('Remove', 'Remove for good?', () => busyWhile(null, status, async () => { await (await backend()).designs.remove(item.id); drawDesigns(ctx); }), 'quiet')),
        status);
    };
    ctx.root.replaceChildren(...head.filter(Boolean), list.length
      ? el('div', { class: 'design-grid' }, list.map(card))
      : empty('No saved designs yet. Keep a direction in the studio, then save it.', el('a', { class: 'btn gold', href: '#studio' }, 'Open the studio')));
  } catch (e) {
    if (ctx.alive()) ctx.root.replaceChildren(...head.filter(Boolean), failure(e, () => drawDesigns(ctx)));
  }
}
