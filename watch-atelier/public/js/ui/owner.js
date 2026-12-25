// Trait's own page: workshops waiting for approval, open disputes with the whole record, and steps that are late.
import { el, loading, empty, failure, pageHead, statusLine, busyWhile, confirmButton, date } from './dom.js';
import { backend, session, selection } from './session.js';
import { countryName } from '../countries.js';
import { orderPanel, cash, demoNote } from './order.js';
import { thread } from './thread.js';

export async function drawOwner(ctx) {
  const demo = session.api?.mode === 'demo';
  const head = pageHead('Trait', 'Owner', demo ? 'Demo: this is what Trait’s own account sees. Nobody is checked and no money moves.' : null).filter(Boolean);
  ctx.root.replaceChildren(...head, loading());
  const status = statusLine();
  async function load() {
    try {
      const api = await backend();
      const o = await api.owner.overview();
      if (!ctx.alive()) return;
      const open = (id) => { selection.set({ caseId: id }); ctx.go('case'); };
      const row = (c) => el('li', { class: 'owner-row' }, el('div', {}, el('strong', {}, c.title), el('p', { class: 'meta' }, c.dispute?.status === 'open' ? `${c.dispute.by === 'maker' ? 'Watchmaker' : c.dispute.by === 'client' ? 'Client' : 'Payment provider'}: ${c.dispute.reason}` : `${c.next.text} Due ${date(c.next.due)}.`),
        el('p', { class: 'meta' }, `Held: ${cash(c.money.held, c.money.currency)}`)), el('button', { type: 'button', class: 'btn small', onclick: () => open(c.id) }, 'Open the record'));
      const list = (items, none, draw) => (items.length ? el('ul', { class: 'owner-list' }, items.map(draw)) : empty(none));
      ctx.root.replaceChildren(...head, status,
        el('p', { class: 'owner-note', role: 'note' }, 'Notifications by e-mail are not switched on yet. The mail that would be sent is written to mail.log in the data folder.'),
        demoNote(o.payments),
        el('section', { class: 'order-group' }, el('h3', {}, `Disputes (${o.disputes.length})`), list(o.disputes, 'No open disputes.', row)),
        el('section', { class: 'order-group' }, el('h3', {}, `Late steps (${o.late.length})`), list(o.late, 'Nothing is late.', row)),
        el('section', { class: 'order-group' }, el('h3', {}, `Watchmakers waiting for approval (${o.waiting.length})`),
          el('p', { class: 'meta' }, 'Approve only after you have checked who they are, that the workshop exists in that country, and that they have made watches before.'),
          list(o.waiting, demo ? 'Nobody is checked in the demo.' : 'Nobody is waiting.', (m) => el('li', { class: 'owner-row' },
            el('div', {}, el('strong', {}, m.workshop || m.name), el('p', { class: 'meta' }, `${[m.name, m.email, countryName(m.country) || 'Country not given'].filter(Boolean).join(' · ')}${m.createdAt ? ` · joined ${date(m.createdAt)}` : ''}`), m.about && el('p', {}, m.about)),
            confirmButton('Approve', 'Confirm: I have checked them', () => busyWhile(null, status, async () => { await api.owner.verify(m.id, true); await load(); }))))),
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
        el('p', { class: 'meta' }, `${cash(m.held, m.currency)} is held and frozen. Only held money moves here. Money already released to the watchmaker is not taken back by this page.`),
        note,
        el('div', { class: 'ord-buttons' },
          choice('continue', 'The order goes on', 'Confirm: nothing moves'),
          choice('release', 'Release to the watchmaker', `Confirm: release ${cash(m.held, m.currency)}`),
          choice('refund', 'Refund the client', `Confirm: refund ${cash(m.held, m.currency)} and close`)),
        el('div', { class: 'ord-buttons' }, refund, choice('split', 'Split: refund this much, release the rest', 'Confirm the split and close')),
        status);
      const person = (label, p) => el('p', { class: 'meta' }, `${label}: ${[`${p?.workshop || p?.name || 'unknown'}${p?.workshop ? ` (${p.name})` : ''}`, p?.email, p?.country && countryName(p.country)].filter(Boolean).join(' · ')}`);
      const talk = thread(ctx, { id, role: 'owner', title: 'Their conversation', messages: r.messages, closed: 'You are reading the record. Write to them by e-mail.' });
      ctx.root.replaceChildren(back(), ...pageHead('Trait', r.title, null).filter(Boolean), person('Client', r.client), person('Watchmaker', r.maker),
        decision || '', orderPanel({ r, role: 'owner', reload: load }), talk.node);
    } catch (e) {
      if (ctx.alive()) ctx.root.replaceChildren(back(), failure(e, load));
    }
  }
  await load();
}
