// The client's commissions: the list, and one order with offers, conversation, milestones and the frozen specification.
import { CASE_MATERIALS, OPTIONS } from '../catalog.js';
import { normalize } from '../engine.js';
import { renderTop } from '../render.js';
import { el, svg, loading, empty, failure, pageHead, statusLine, busyWhile, confirmButton, money, date } from './dom.js';
import { backend, selection } from './session.js';
import { specList, specLine, referenceFigure, sectionView, techSheet } from './spec.js';
import { milestones, stageName } from './timeline.js';
import { thread } from './thread.js';
import { countryName, countryList } from '../countries.js';
import { makerLine, regionPicker } from './makers.js';

// ---------- offer terms ----------
// The offer record has one free-text field. The terms a client needs to compare are written on its first line
// in a fixed form, so both sides read the same words and the page can lay them out.
const TERMS = /^Terms: deposit (\d{1,3})% · (\d{1,2}) drawing revisions? · (\d{1,3})-month warranty · valid until (\d{4}-\d{2}-\d{2})(?:\n|$)/;

/** @returns {string} the text stored as the offer's notes (500 characters at most) */
export function writeTerms({ deposit, revisions, warranty, validUntil, notes = '' }) {
  const line = `Terms: deposit ${deposit}% · ${revisions} drawing revision${Number(revisions) === 1 ? '' : 's'} · ${warranty}-month warranty · valid until ${validUntil}`;
  return `${line}\n${notes.trim()}`.trim().slice(0, 500);
}
/** @returns {{deposit:number, revisions:number, warranty:number, validUntil:string, notes:string}|{notes:string}} */
export function readTerms(text = '') {
  const m = TERMS.exec(text);
  if (!m) return { notes: text };
  return { deposit: Number(m[1]), revisions: Number(m[2]), warranty: Number(m[3]), validUntil: m[4], notes: text.slice(m[0].length).trim() };
}
const expired = (day) => Boolean(day) && new Date(`${day}T23:59:59`).getTime() < Date.now();

/** An offer set out as facts: price, lead time, finishing, deposit, revisions, warranty, validity, reservations. */
export function offerFacts(q) {
  const t = readTerms(q.notes);
  const weeks = `${q.weeks} week${q.weeks === 1 ? '' : 's'}`;
  const rows = [
    ['Price', money(q.price, q.currency)],
    ['Lead time', weeks],
    ['Finishing', `${OPTIONS.quality[q.quality] ?? q.quality} grade`],
    ...(t.validUntil ? [
      ['Deposit', t.deposit ? `${t.deposit}% (${money(Math.round(q.price * t.deposit / 100), q.currency)}), agreed with the watchmaker` : 'None asked'],
      ['Drawing revisions', t.revisions ? `${t.revisions} included` : 'None included'],
      ['Warranty', t.warranty ? `${t.warranty} months` : 'Not stated'],
      ['Offer valid until', `${date(t.validUntil)}${expired(t.validUntil) ? ' (passed: ask the watchmaker to confirm it)' : ''}`],
    ] : []),
    ['Sent', date(q.createdAt)],
  ];
  return el('div', { class: 'offer-facts' },
    el('dl', { class: 'offer-terms' }, rows.map(([k, v]) => el('div', {}, el('dt', {}, k), el('dd', {}, v)))),
    t.notes && el('p', { class: 'offer-notes' }, el('span', { class: 'eyebrow' }, 'Reservations and confirmations'), t.notes));
}

/** Things a client should know before choosing, said once and plainly. Nothing here is legal advice. */
function beforeYouAccept(design) {
  const precious = CASE_MATERIALS[design.caseMaterial]?.precious;
  const exotic = ['alligator', 'lizard', 'ostrich'].includes(design.strap);
  return el('details', { class: 'order-notices' }, el('summary', {}, 'Before you accept an offer'),
    el('ul', {},
      el('li', {}, 'No payment is taken here. Agree the deposit, the balance and how they are paid in writing with your watchmaker before any work starts.'),
      el('li', {}, 'Accepting an offer chooses your watchmaker and closes the others. It cannot be undone on this page.'),
      el('li', {}, 'A watch made to your own specification is usually not returnable simply for a change of mind. Your rights if it is faulty are separate. Ask your watchmaker for their terms.'),
      precious && el('li', {}, 'A precious metal case may need hallmarking before it can be sold in some countries. Ask your watchmaker who arranges it.'),
      exotic && el('li', {}, 'An exotic leather strap may need permits (CITES) to cross a border. Ask your watchmaker before it ships.'),
      el('li', {}, 'This is general information, not legal advice.')));
}

export async function drawCommissions(ctx) {
  const head = pageHead('Your commissions', 'Offers from verified watchmakers', 'Only you see these offers. No payment is taken here.').filter(Boolean);
  ctx.root.replaceChildren(...head, loading('Fetching your commissions…'));
  try {
    const list = await (await backend()).commissions.list();
    if (!ctx.alive()) return;
    const row = (r) => {
      const design = normalize(r.design), offers = r.quotes?.length ?? 0;
      return el('article', { class: 'order-row' }, svg(renderTop(design, { crop: true, detail: 'thumb' }), 'order-row-art'),
        el('div', { class: 'order-row-body' }, el('h3', {}, r.title), el('p', { class: 'spec-line' }, specLine(design)),
          el('p', {}, el('span', { class: `badge badge--${r.status}` }, r.status === 'open' ? (offers ? `${offers} ${offers === 1 ? 'offer' : 'offers'} to compare` : 'Awaiting offers') : stageName(r.status))),
          el('p', { class: 'meta' }, `Commissioned ${date(r.createdAt)}`),
          el('button', { type: 'button', class: 'btn small', onclick: () => { selection.set({ order: r.id, makerId: null }); ctx.go('order'); } }, r.status === 'open' && offers ? 'Compare offers' : 'View order')));
    };
    ctx.root.replaceChildren(...head, list.length ? el('div', { class: 'order-list' }, list.map(row))
      : empty('No commissions yet. Finalise a design to invite offers.', el('a', { class: 'btn primary', href: '#designs' }, 'Open my designs')));
  } catch (e) {
    if (ctx.alive()) ctx.root.replaceChildren(...head, failure(e, () => drawCommissions(ctx)));
  }
}

export async function drawOrder(ctx) {
  const id = selection.get().order;
  if (!id) return ctx.go('commissions');
  const back = () => el('p', { class: 'back-links' }, el('a', { href: '#commissions' }, '← All commissions'));
  ctx.root.replaceChildren(back(), loading('Opening your order…'));
  let open = null; // the visible conversation
  let only = ''; // offers shown: every country, or one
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
    open = null;
    const design = normalize(r.design), status = statusLine();
    if (problem) { status.textContent = problem; status.classList.add('form-status--error'); }
    const quotes = [...(r.quotes ?? [])].sort((a, b) => a.currency.localeCompare(b.currency) || a.price - b.price);
    const chosen = quotes.find((q) => q.id === r.acceptedQuoteId);
    const awarded = r.status !== 'open';
    const talk = el('div', { class: 'order-thread' });
    const talkTo = (quote) => {
      open?.stop();
      selection.set({ makerId: quote.makerId });
      open = thread(ctx, { id: r.id, makerId: quote.makerId, role: 'client', title: `Conversation with ${quote.maker}`, who: makerLine(quote, r.openMakers) });
      talk.replaceChildren(open.node);
      for (const b of ctx.root.querySelectorAll('.offer-message')) b.setAttribute('aria-pressed', String(b.dataset.maker === quote.makerId));
    };
    // A refused step (a revised offer, a stale page) reloads the order and says why.
    const act = (action) => busyWhile(null, status, async () => {
      try { await action((await backend()).commissions); } catch (e) { await load(e.message); return; }
      await load();
    });

    // After the award only the chosen watchmaker can be written to: the other conversations are closed.
    const offer = (q) => {
      const accepted = r.acceptedQuoteId === q.id;
      return el('article', { class: `offer${accepted ? ' offer--accepted' : ''}${awarded && !accepted ? ' offer--closed' : ''}` },
        el('div', { class: 'offer-head' }, el('div', { class: 'offer-who' }, el('h4', {}, q.maker), makerLine(q, r.openMakers)),
          accepted ? el('span', { class: 'badge badge--verified offer-chosen' }, '✓ Your watchmaker') : awarded ? el('span', { class: 'badge' }, 'Not chosen') : ''),
        offerFacts(q),
        q.makerAbout && el('details', { class: 'offer-about' }, el('summary', {}, 'About this workshop'), el('p', {}, q.makerAbout)),
        (!awarded || accepted) && el('div', { class: 'offer-actions' },
          el('button', { type: 'button', class: 'chip lock offer-message', 'data-maker': q.makerId, 'aria-pressed': 'false', onclick: () => talkTo(q) }, accepted ? 'Open the conversation' : 'Message'),
          !awarded && confirmButton('Accept this offer', `Confirm ${q.maker} at ${money(q.price, q.currency)}`, () => act((c) => c.accept(r.id, q.id)))));
    };

    const drawing = r.status === 'drawing_sent' && el('section', { class: 'approval' },
      el('h3', {}, 'Approve the technical drawing'),
      el('p', {}, 'Your watchmaker has marked the drawing as sent. Check every dimension with them in your conversation, against the watchmaker’s sheet below. Production starts only after your approval.'),
      svg(renderTop(design), 'portrait'), sectionView(design),
      confirmButton('Approve the drawing', 'Confirm approval', () => act((c) => c.advance(r.id, 'drawing_approved')), 'btn primary'));

    const offersTitle = awarded ? 'Your accepted offer' : quotes.length ? `${quotes.length} ${quotes.length === 1 ? 'offer' : 'offers'} to compare` : 'Awaiting offers';
    const shown = awarded ? [...quotes.filter((q) => q === chosen), ...quotes.filter((q) => q !== chosen)] : quotes;

    // Offers from several countries can be looked at one country at a time.
    const place = (q) => q.makerCountry || '-'; // '-': no country on file
    const places = [...new Set(quotes.map(place))].sort((x, y) => countryName(x).localeCompare(countryName(y)));
    if (!places.includes(only)) only = '';
    const offerList = el('div', { class: 'offer-list' });
    const byCountry = !awarded && places.length > 1 && el('div', { class: 'chips offer-countries', role: 'group', 'aria-label': 'Show offers from' });
    const listOffers = () => {
      offerList.replaceChildren(...shown.filter((q) => !byCountry || !only || place(q) === only).map(offer));
      if (byCountry) byCountry.replaceChildren(...[['', 'All countries'], ...places.map((p) => [p, countryName(p) || 'Country not given'])].map(([value, label]) =>
        el('button', { type: 'button', class: 'chip lock', 'aria-pressed': String(only === value), onclick: () => { only = value; listOffers(); } }, label)));
      if (open) for (const b of offerList.querySelectorAll('.offer-message')) b.setAttribute('aria-pressed', String(b.dataset.maker === selection.get().makerId));
    };
    listOffers();
    // Where offers may come from. Changing it takes effect at once; offers already here stay.
    const from = !awarded ? regionPicker({ value: r.offersFrom ?? [], onchange: async (codes) => { r.offersFrom = (await (await backend()).commissions.setOffersFrom(r.id, codes)).offersFrom; } })
      : r.offersFrom?.length ? el('p', { class: 'meta' }, `You asked for offers from ${countryList(r.offersFrom)}.`) : '';

    ctx.root.replaceChildren(back(),
      ...pageHead('Your order', r.title, r.notes ? `Your note to the watchmaker: ${r.notes}` : null).filter(Boolean),
      milestones(r.status, 'client'),
      drawing || '', status,
      el('div', { class: 'order-body' },
        el('div', { class: 'sheet-art' }, svg(renderTop(design), 'portrait'), referenceFigure(r.reference, 'Your reference photo')),
        el('div', { class: 'order-main' },
          el('section', { class: 'offers' }, el('h3', {}, offersTitle),
            el('p', { class: 'meta no-payment' }, awarded ? 'No payment is taken here. Agree payment in writing with your watchmaker.' : 'No payment is taken here. Accepting an offer chooses your watchmaker.'),
            byCountry || '',
            shown.length ? offerList : empty('No offers yet. They will appear here as verified watchmakers reply.', el('button', { type: 'button', class: 'btn small', onclick: () => load() }, 'Check again')),
            from,
            !awarded && beforeYouAccept(design)),
          talk,
          el('section', { class: 'frozen' }, el('h3', {}, 'Frozen specification'),
            el('p', { class: 'frozen-note' }, `This is the design exactly as you commissioned it on ${date(r.createdAt)}. Every offer was priced against this copy, and later changes to your design in the studio do not alter it. A change now is a new agreement with your watchmaker, made in writing in your conversation.`),
            specList(design)))),
      sectionView(design),
      techSheet(design, { title: r.title, notes: r.notes, issued: r.createdAt, intro: 'The build document your watchmaker works from, made from the frozen specification. Print it or keep it as a PDF.' }));

    const want = awarded ? chosen : quotes.find((q) => q.makerId === selection.get().makerId);
    if (want) talkTo(want);
  }
  await load();
}
