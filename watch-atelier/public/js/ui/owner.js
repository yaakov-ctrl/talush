// Trait's own page: workshops waiting for approval, open disputes with the whole record, and steps that are late.
import { el, loading, empty, failure, pageHead, statusLine, busyWhile, confirmButton, date } from './dom.js';
import { backend, session, selection } from './session.js';
import { countryName } from '../countries.js';
import { orderPanel, cash, demoNote } from './order.js';
import { thread } from './thread.js';
import { openMaker } from './makerpage.js';
import { ownerGallerySection } from './makergallery.js';

export async function drawOwner(ctx) {
  const demo = session.api?.mode === 'demo';
  const head = pageHead('Trait', 'Owner', demo ? 'Demo: this is what Trait’s own account sees. Nobody is checked and no money moves.' : null).filter(Boolean);
  ctx.root.replaceChildren(...head, loading());
  const status = statusLine();
  async function load() {
    try {
      const api = await backend();
      const o = await api.owner.overview(), pr = await api.owner.pages();
      if (!ctx.alive()) return;
      const open = (id) => { selection.set({ caseId: id }); ctx.go('case'); };
      const row = (c) => el('li', { class: 'owner-row' }, el('div', {}, el('strong', {}, c.title), el('p', { class: 'meta' }, c.dispute?.status === 'open' ? `${c.dispute.by === 'maker' ? 'Watchmaker' : c.dispute.by === 'client' ? 'Client' : 'Payment provider'}: ${c.dispute.reason}` : `${c.next.text} Due ${date(c.next.due)}.`),
        el('p', { class: 'meta' }, `Held: ${cash(c.money.held, c.money.currency)}`)), el('button', { type: 'button', class: 'btn small', onclick: () => open(c.id) }, 'Open the record'));
      const list = (items, none, draw) => (items.length ? el('ul', { class: 'owner-list' }, items.map(draw)) : empty(none));
      // One watchmaker: who they are, the checklist Trait ticks, and the decision. A reason is asked for whenever the answer is no.
      const makerRow = (m, group) => {
        const boxes = (o.checklist ?? []).map((c) => {
          const box = el('input', { type: 'checkbox', value: c.key });
          box.checked = (m.checks ?? []).includes(c.key);
          return el('label', { class: 'owner-check' }, box, el('span', {}, `${c.fact}${c.required ? ' (needed)' : ''}`));
        });
        const ticked = () => Object.fromEntries(boxes.map((l) => { const box = l.querySelector('input'); return [box.value, box.checked]; }));
        const why = el('input', { maxlength: 300, placeholder: 'Reason (the watchmaker reads this)', 'aria-label': `Reason for ${m.workshop || m.name}` });
        const act = (approve) => busyWhile(null, status, async () => {
          if (!approve && !why.value.trim()) throw new Error('Write the reason first: the watchmaker will read it.');
          await api.owner.verify(m.id, approve, approve ? { checks: ticked() } : { reason: why.value });
          await load();
        });
        const yes = group === 'verified' ? 'Save the checks' : group === 'waiting' ? 'Approve' : 'Approve after all', no = group === 'verified' ? 'Suspend' : 'Do not approve';
        return el('li', { class: 'owner-row owner-row--maker', 'data-name': m.workshop || m.name },
          el('div', {}, el('strong', {}, m.workshop || m.name),
            el('p', { class: 'meta' }, `${[m.name, m.email, countryName(m.country) || 'Country not given'].filter(Boolean).join(' · ')}${m.createdAt ? ` · joined ${date(m.createdAt)}` : ''}`),
            m.about && el('p', {}, m.about),
            m.review && el('p', { class: 'meta' }, `${m.review.state === 'suspended' ? 'Suspended' : 'Not approved'} ${date(m.review.at)}: ${m.review.reason}`),
            m.activeOrders > 0 && el('p', { class: 'meta' }, `${m.activeOrders} order${m.activeOrders === 1 ? '' : 's'} in progress${group === 'suspended' ? ': watch these' : ''}.`),
            // Open while a decision is waiting; folded away for workshops already verified, so the list stays short.
            group === 'verified' ? el('details', { class: 'owner-checks-fold' }, el('summary', {}, `Checked by Trait: ${(m.checks ?? []).length} of ${(o.checklist ?? []).length}`), el('fieldset', { class: 'owner-checks' }, el('legend', {}, 'Checked by Trait'), boxes))
              : el('fieldset', { class: 'owner-checks' }, el('legend', {}, 'Checked by Trait'), boxes)),
          el('div', { class: 'ord-buttons' },
            m.hasPage && el('button', { type: 'button', class: 'btn small', onclick: () => openMaker(ctx, m.id, 'owner') }, 'Read the page'),
            confirmButton(yes, 'Confirm: I have checked them', () => act(true)),
            (group === 'waiting' || group === 'verified') && [why, confirmButton(no, `Confirm: ${no.toLowerCase()}`, () => act(false))]));
      };
      ctx.root.replaceChildren(...head, status,
        el('p', { class: 'owner-note', role: 'note' }, 'Notifications by e-mail are not switched on yet. The mail that would be sent is written to mail.log in the data folder.'),
        demoNote(o.payments),
        el('section', { class: 'order-group' }, el('h3', {}, `Disputes (${o.disputes.length})`), list(o.disputes, 'No open disputes.', row)),
        el('section', { class: 'order-group' }, el('h3', {}, `Late steps (${o.late.length})`), list(o.late, 'Nothing is late.', row)),
        el('section', { class: 'order-group', 'data-group': 'waiting' }, el('h3', {}, `Watchmakers waiting for approval (${o.waiting.length})`),
          el('p', { class: 'meta' }, 'Tick only what you have checked yourself. Each tick is shown to clients as a plain fact on the watchmaker’s page. Identity and workshop are needed before anybody is verified.'),
          list(o.waiting, demo ? 'Nobody is checked in the demo.' : 'Nobody is waiting.', (m) => makerRow(m, 'waiting'))),
        el('section', { class: 'order-group', 'data-group': 'verified' }, el('h3', {}, `Verified watchmakers (${(o.verified ?? []).length})`),
          list(o.verified ?? [], demo ? 'Nobody is checked in the demo.' : 'Nobody is verified yet.', (m) => makerRow(m, 'verified'))),
        (o.suspended ?? []).length > 0 && el('section', { class: 'order-group', 'data-group': 'suspended' }, el('h3', {}, `Suspended (${o.suspended.length})`),
          el('p', { class: 'meta' }, 'A suspended watchmaker gets no new requests and their page is hidden. They can still finish the orders they already have.'),
          list(o.suspended, '', (m) => makerRow(m, 'suspended'))),
        (o.rejected ?? []).length > 0 && el('section', { class: 'order-group', 'data-group': 'rejected' }, el('h3', {}, `Not approved (${o.rejected.length})`), list(o.rejected, '', (m) => makerRow(m, 'rejected'))),
        ownerGallerySection(ctx),
        el('section', { class: 'order-group', 'data-group': 'pages' }, el('h3', {}, `Watchmaker pages (${pr.pages.length})`),
          el('p', { class: 'meta' }, 'Watchmakers write their own pages. Take one down if it breaks the rules: contact details, payment elsewhere, false claims.'),
          list(pr.pages, 'No pages yet.', (p) => {
            const why = el('input', { maxlength: 300, placeholder: 'Why (the watchmaker reads this)', 'aria-label': 'Why' });
            return el('li', { class: 'owner-row', 'data-name': p.workshop || p.name },
              el('div', {}, el('strong', {}, p.workshop || p.name), el('p', { class: 'meta' }, `${p.blocked ? `Taken down: ${p.blocked.note}` : p.status === 'published' ? (p.verified ? 'Published' : 'Published, not shown: the watchmaker is not verified') : 'Draft'}${p.warnings ? ' · mentions contact details or payment elsewhere' : ''}`)),
              el('div', { class: 'ord-buttons' }, el('button', { type: 'button', class: 'btn small', onclick: () => openMaker(ctx, p.id, 'owner') }, 'Read'),
                p.blocked ? confirmButton('Allow again', 'Confirm: allow', () => busyWhile(null, status, async () => { await api.owner.blockPage(p.id, false); await load(); }))
                  : [why, confirmButton('Take down', 'Confirm: take it down', () => busyWhile(null, status, async () => { await api.owner.blockPage(p.id, true, why.value); await load(); }))]));
          })),
        el('section', { class: 'order-group', 'data-group': 'reviews' }, el('h3', {}, `Reviews (${pr.reviews.length})`),
          list(pr.reviews, 'No reviews yet.', (v) => el('li', { class: 'owner-row' },
            el('div', {}, el('strong', {}, `${v.rating} of 5 · ${v.maker} · ${v.title}`), el('p', {}, v.text), v.reply && el('p', { class: 'meta' }, `Answer: ${v.reply.text}`), v.hidden && el('p', { class: 'meta' }, 'Hidden from the page.')),
            confirmButton(v.hidden ? 'Show again' : 'Hide', v.hidden ? 'Confirm: show' : 'Confirm: hide', () => busyWhile(null, status, async () => { await api.owner.hideReview(v.id, !v.hidden); await load(); }))))),
        el('p', { class: 'meta' }, `${o.orders} order${o.orders === 1 ? '' : 's'} in all · platform fee ${o.feePercent}% · payments: ${o.payments}`));
    } catch (e) {
      if (ctx.alive()) ctx.root.replaceChildren(...head, failure(e, load));
    }
  }
  await load();
}

/** One order as Trait reads it: exactly what both sides see, their conversation, and the decision. */
export async function drawCase(ctx) {
  const id = selection.get().caseId;
  if (!id) return ctx.go('owner');
  const back = () => el('p', { class: 'back-links' }, el('a', { href: '#owner' }, '← Owner'));
  ctx.root.replaceChildren(back(), loading());
  async function load() {
    try {
      const api = await backend();
      const r = await api.owner.order(id);
      if (!ctx.alive()) return;
      const o = r.order, m = o.money, status = statusLine();
      const note = el('textarea', { class: 'plain-text', rows: 3, maxlength: 600, required: true, 'aria-label': 'Your reason', placeholder: 'Your reason. Both sides will read it.' });
      const refund = el('input', { type: 'number', min: 0, step: 'any', 'aria-label': `Refund to the client, ${m.currency}`, placeholder: `Refund to the client, ${m.currency}` });
      const decide = (decision) => busyWhile(null, status, async () => {
        await api.owner.resolve(id, { decision, note: note.value, ...(decision === 'split' && { refund: Math.round(Number(refund.value) * 100) }) });
        await load();
      });
      const choice = (decision, label, confirm) => confirmButton(label, confirm, () => decide(decision));
      const decision = o.dispute?.status === 'open' && el('section', { class: 'ord-block owner-decide' }, el('h3', {}, 'Your decision'),
        el('p', { class: 'meta' }, m.held ? `${cash(m.held, m.currency)} is held and frozen: what the client paid and Trait holds, and anything released that had not reached the watchmaker’s bank. Money already paid out is not taken back here.`
          : 'No money is held on this order, so there is nothing to release or refund. Money already paid out is not taken back here.'),
        note,
        el('div', { class: 'ord-buttons' },
          choice('continue', 'The order goes on', 'Confirm: the order goes on'),
          ...(m.held ? [choice('release', 'Release to the watchmaker', `Confirm: release ${cash(m.held, m.currency)}`), choice('refund', 'Refund the client', `Confirm: refund ${cash(m.held, m.currency)} and close`)]
            : [choice('close', 'Close the order', 'Confirm: close the order')])),
        m.held ? el('div', { class: 'ord-buttons' }, refund, choice('split', 'Split: refund this much, release the rest', 'Confirm the split and close')) : '',
        status);
      const noteText = el('textarea', { class: 'plain-text', rows: 2, maxlength: 1000, required: true, 'aria-label': 'A note to both', placeholder: 'A note to both. It appears in their conversation, marked as Trait’s.' });
      const noteStatus = statusLine();
      const noteForm = el('form', { class: 'ord-form owner-note', onsubmit: (e) => { e.preventDefault(); busyWhile(e.submitter, noteStatus, async () => { await api.owner.note(id, noteText.value); await load(); }); } },
        noteText, el('button', { class: 'btn small' }, 'Send to both'), noteStatus);
      const person = (label, p) => el('p', { class: 'meta' }, `${label}: ${[`${p?.workshop || p?.name || 'unknown'}${p?.workshop ? ` (${p.name})` : ''}`, p?.email, p?.country && countryName(p.country)].filter(Boolean).join(' · ')}`);
      const talk = thread(ctx, { id, role: 'owner', title: 'Their conversation', messages: r.messages, closed: 'You are reading their conversation. Your note below is added to it.' });
      ctx.root.replaceChildren(back(), ...pageHead('Trait', r.title, null).filter(Boolean), person('Client', r.client), person('Watchmaker', r.maker),
        decision || '', orderPanel({ r, role: 'owner', reload: load }), talk.node, noteForm);
    } catch (e) {
      if (ctx.alive()) ctx.root.replaceChildren(back(), failure(e, load));
    }
  }
  await load();
}
