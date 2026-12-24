// The client's commissions: the list, and one order with offers, conversation and progress.
import { OPTIONS } from '../catalog.js';
import { normalize } from '../engine.js';
import { renderTop } from '../render.js';
import { el, svg, loading, empty, failure, pageHead, statusLine, busyWhile, confirmButton, money, date } from './dom.js';
import { backend, selection } from './session.js';
import { specList, specLine, referenceFigure, sectionView } from './spec.js';
import { timeline, stageName } from './timeline.js';
import { thread } from './thread.js';

export async function drawCommissions(ctx) {
  const head = pageHead('Your commissions', 'Offers from makers', 'Offers are sealed: only you see them.').filter(Boolean);
  ctx.root.replaceChildren(...head, loading('Fetching your commissions…'));
  try {
    const list = await (await backend()).commissions.list();
    if (!ctx.alive()) return;
    const row = (r) => {
      const design = normalize(r.design), offers = r.quotes?.length ?? 0;
      return el('article', { class: 'order-row' }, svg(renderTop(design), 'order-row-art'),
        el('div', { class: 'order-row-body' }, el('h3', {}, r.title), el('p', { class: 'spec-line' }, specLine(design)),
          el('p', {}, el('span', { class: `badge badge--${r.status}` }, r.status === 'open' ? (offers ? `${offers} ${offers === 1 ? 'offer' : 'offers'}` : 'Awaiting offers') : stageName(r.status))),
          el('p', { class: 'meta' }, `Commissioned ${date(r.createdAt)}`),
          el('button', { type: 'button', class: 'btn small', onclick: () => { selection.set({ order: r.id, makerId: null }); ctx.go('order'); } }, 'View order')));
    };
    ctx.root.replaceChildren(...head, list.length ? el('div', { class: 'order-list' }, list.map(row))
      : empty('No commissions yet. Finalise a design to invite offers.', el('a', { class: 'btn gold', href: '#studio' }, 'Open the studio')));
  } catch (e) {
    if (ctx.alive()) ctx.root.replaceChildren(...head, failure(e, () => drawCommissions(ctx)));
  }
}

const NEXT = {
  awarded: 'Your maker is preparing the technical drawing.',
  drawing_approved: 'Drawing approved. Your maker will begin production.',
  in_production: 'Your watch is being made.',
  testing: 'Your watch is being tested.',
  delivered: 'Delivered. Wear it well.',
};

export async function drawOrder(ctx) {
  const id = selection.get().order;
  if (!id) return ctx.go('commissions');
  const back = () => el('p', { class: 'back-links' }, el('a', { href: '#commissions' }, '← All commissions'));
  ctx.root.replaceChildren(back(), loading('Opening your order…'));
  let open = null; // the visible conversation
  async function load(problem = '') {
    try {
      const r = await (await backend()).commissions.get(id);
      if (ctx.alive()) show(r, typeof problem === 'string' ? problem : '');
    } catch (e) {
      if (ctx.alive()) ctx.root.replaceChildren(back(), failure(e, () => load()));
    }
  }

  function show(r, problem) {
    open?.stop();
    const design = normalize(r.design), status = statusLine();
    if (problem) { status.textContent = problem; status.classList.add('form-status--error'); }
    const quotes = [...(r.quotes ?? [])].sort((a, b) => a.currency.localeCompare(b.currency) || a.price - b.price);
    const chosen = quotes.find((q) => q.id === r.acceptedQuoteId);
    const talk = el('div', { class: 'order-thread' });
    const talkTo = (quote) => {
      open?.stop();
      selection.set({ makerId: quote.makerId });
      open = thread(ctx, { id: r.id, makerId: quote.makerId, role: 'client', title: `Conversation with ${quote.maker}` });
      talk.replaceChildren(open.node);
      for (const b of ctx.root.querySelectorAll('.offer-message')) b.setAttribute('aria-pressed', String(b.dataset.maker === quote.makerId));
    };
    // A refused step (a revised offer, a stale page) reloads the order and says why.
    const act = (action) => busyWhile(null, status, async () => {
      try { await action((await backend()).commissions); } catch (e) { await load(e.message); return; }
      await load();
    });

    const offer = (q) => el('div', { class: `offer${r.acceptedQuoteId === q.id ? ' offer--accepted' : ''}` },
      el('div', {}, el('strong', {}, `${q.maker} · ${money(q.price, q.currency)}`), el('div', {}, `${q.weeks} weeks · ${OPTIONS.quality[q.quality] ?? q.quality} grade`), q.notes && el('small', {}, q.notes)),
      el('div', { class: 'offer-actions' },
        el('button', { type: 'button', class: 'chip lock offer-message', 'data-maker': q.makerId, 'aria-pressed': 'false', onclick: () => talkTo(q) }, 'Message'),
        r.status === 'open' ? confirmButton('Accept', `Confirm ${money(q.price, q.currency)}`, () => act((c) => c.accept(r.id, q.id)))
          : r.acceptedQuoteId === q.id && el('strong', { class: 'offer-chosen' }, '✓ Accepted')));

    const drawing = r.status === 'drawing_sent' && el('section', { class: 'approval' },
      el('h3', {}, 'Approve the technical drawing'),
      el('p', {}, 'Your maker has marked the drawing as sent. Check every dimension with them in your conversation. Production starts after your approval.'),
      svg(renderTop(design), 'portrait'), sectionView(design),
      confirmButton('Approve the drawing', 'Confirm approval', () => act((c) => c.advance(r.id, 'drawing_approved')), 'btn gold'));

    ctx.root.replaceChildren(back(),
      ...pageHead('Your order', r.title, r.notes || null).filter(Boolean),
      timeline(r.status),
      NEXT[r.status] ? el('p', { class: 'order-next', role: 'status' }, NEXT[r.status]) : '',
      drawing || '', status,
      el('div', { class: 'order-body' },
        el('div', { class: 'sheet-art' }, svg(renderTop(design), 'portrait'), referenceFigure(r.reference, 'Your reference photo')),
        el('div', { class: 'order-main' },
          el('section', { class: 'offers' }, el('h3', {}, quotes.length ? 'Offers' : 'Awaiting offers'),
            el('p', { class: 'meta no-payment' }, 'No payment is taken here. Accepting an offer chooses your watchmaker.'),
            quotes.length ? quotes.map(offer) : empty('No offers yet. They will appear here as makers reply.', el('button', { type: 'button', class: 'btn small', onclick: () => load() }, 'Check again'))),
          talk,
          el('section', {}, el('h3', {}, 'Specification'), specList(design)))));

    const want = quotes.find((q) => q.makerId === selection.get().makerId) ?? chosen;
    if (want) talkTo(want);
  }
  await load();
}
