// The client's commissions: the list, and one order with offers, conversation, milestones and the frozen specification.
import { CASE_MATERIALS, OPTIONS } from '../catalog.js';
import { normalize } from '../engine.js';
import { renderTop } from '../render.js';
import { el, svg, loading, empty, failure, pageHead, statusLine, busyWhile, confirmButton, money, date } from './dom.js';
import { backend, selection } from './session.js';
import { specList, specLine, referenceFigure, sectionView, techSheet } from './spec.js';
import { orderLine } from './timeline.js';
import { thread } from './thread.js';
import { countryName } from '../countries.js';
import { makerLine, regionPicker } from './makers.js';
import { orderPanel, howPaymentWorks, demoNote, photoRow, cash } from './order.js';
import { makerPageLink } from './makerpage.js';

// ---------- offers ----------
const weeksWords = (n) => `${n} week${n === 1 ? '' : 's'}`;
/** The same rows for every offer, so they can be read across. `q` is an offer with its `terms`. */
export function offerRows(q) {
  const t = q.terms, total = Math.round(q.price * 100);
  const part = (percent) => `${percent}% · ${cash(Math.round(total * percent / 100), q.currency)}`;
  return [
    ['Price', money(q.price, q.currency)],
    ['Lead time', weeksWords(q.weeks)],
    ['Finishing', `${OPTIONS.quality[q.quality] ?? q.quality} grade`],
    ['Deposit, on acceptance', part(t.deposit)],
    ['Second payment, movement ready', t.progress ? part(t.progress) : 'None'],
    ['Final payment, before shipping', part(t.final)],
    ['Drawing revisions', t.revisions ? `${t.revisions} included` : 'None included'],
    ['Warranty', t.warranty ? `${t.warranty} months` : 'Not stated'],
    ['Shipping', `${t.shipping || 'To be agreed'}${t.insured ? ' · insured' : ''}`],
    ['Valid until', t.validUntil ? `${date(t.validUntil)}${q.expired ? ' (passed)' : ''}` : 'Not stated'],
  ];
}

/** An offer set out as facts, with what is included and the watchmaker's reservations. */
export function offerFacts(q) {
  const t = q.terms;
  const words = (label, value) => value && el('p', { class: 'offer-notes' }, el('span', { class: 'eyebrow' }, label), value);
  return el('div', { class: 'offer-facts' },
    el('dl', { class: 'offer-terms' }, offerRows(q).map(([k, v]) => el('div', {}, el('dt', {}, k), el('dd', {}, v)))),
    words('Included', t.included), words('If the order is cancelled after the drawing is approved', t.cancelTerms),
    t.designFee ? words('Drawing fee', `${cash(t.designFee, q.currency)} is kept if you cancel after a drawing was sent and before you approve it.`) : '',
    words('Reservations and confirmations', q.notes));
}

/** Two or more offers, field by field. */
function sideBySide(quotes, open) {
  if (quotes.length < 2) return '';
  const rows = quotes.map((q) => [['Country', countryName(q.makerCountry) || 'Not given'], ['Checked by Trait', open ? 'Demo: nobody is checked' : q.makerVerified ? (q.makerChecks ?? []).filter((c) => c.ok).map((c) => c.label).join(', ') || 'Verified' : 'Not verified'], ...offerRows(q)]);
  return el('div', { class: 'offer-compare', role: 'region', 'aria-label': 'Offers side by side', tabindex: 0 },
    el('table', {}, el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, ''), quotes.map((q) => el('th', { scope: 'col' }, q.maker)))),
      el('tbody', {}, rows[0].map(([label], i) => el('tr', {}, el('th', { scope: 'row' }, label), rows.map((r) => el('td', {}, r[i][1])))))));
}

/** A watchmaker as a client may know them: years, specialities, availability, past work. */
function workshopProfile(q, ctx) {
  const facts = [q.makerYears != null && `${q.makerYears} years at the bench`, q.makerAvailability?.state === 'busy' ? `Busy until ${date(q.makerAvailability.until)}` : 'Accepting work'].filter(Boolean).join(' · ');
  const bare = !q.makerAbout && !q.makerSpecialities?.length && !q.makerWork?.length && !q.makerPage;
  return el('details', { class: 'offer-about' }, el('summary', {}, 'About this workshop'),
    el('p', { class: 'meta' }, facts),
    bare && el('p', { class: 'meta' }, 'This workshop has not written about itself yet. Ask them in a message.'),
    q.makerSpecialities?.length ? el('p', { class: 'chips offer-specialities' }, q.makerSpecialities.map((s) => el('span', { class: 'badge' }, s))) : '',
    q.makerAbout && el('p', {}, q.makerAbout),
    q.makerWork?.length ? el('div', { class: 'offer-work' }, q.makerWork.map((w) => el('figure', {}, photoRow([w]), w.caption && el('figcaption', { class: 'meta' }, w.caption)))) : '',
    q.makerPage && ctx ? makerPageLink(ctx, q.makerId, 'Read their story and see their work', 'order') : '');
}

/** Things a client should know before choosing, said once and plainly. Nothing here is legal advice. */
function beforeYouAccept(design) {
  const precious = CASE_MATERIALS[design.caseMaterial]?.precious;
  const exotic = ['alligator', 'lizard', 'ostrich'].includes(design.strap);
  return el('details', { class: 'order-notices' }, el('summary', {}, 'Before you accept an offer'),
    el('ul', {},
      el('li', {}, 'Accepting an offer chooses your watchmaker and closes the others. The deposit is then due.'),
      el('li', {}, 'A watch made to your own specification is usually not returnable simply for a change of mind. Your rights if it is faulty are separate.'),
      el('li', {}, 'If the watch crosses a border, import duty and tax may be charged on arrival. They are not part of the price unless the offer says so.'),
      precious && el('li', {}, 'A precious metal case may need hallmarking before it can be sold in some countries. Ask your watchmaker who arranges it.'),
      exotic && el('li', {}, 'An exotic leather strap may need permits (CITES) to cross a border. Ask your watchmaker before it ships.'),
      el('li', {}, 'This is general information, not legal advice.')));
}

export async function drawCommissions(ctx) {
  const head = pageHead('Your commissions', 'Your commissions', 'Offers, and orders being made.').filter(Boolean);
  ctx.root.replaceChildren(...head, loading('Fetching your commissions…'));
  try {
    const list = await (await backend()).commissions.list();
    if (!ctx.alive()) return;
    const unread = (r) => [...(r.quotes ?? []), ...(r.questions ?? [])].reduce((sum, q) => sum + (q.unread ?? 0), 0);
    const row = (r) => {
      const design = normalize(r.design), offers = r.quotes?.length ?? 0;
      return el('article', { class: 'order-row' }, svg(renderTop(design, { crop: true, detail: 'thumb' }), 'order-row-art'),
        el('div', { class: 'order-row-body' }, el('h3', {}, r.title), el('p', { class: 'spec-line' }, specLine(design)),
          el('p', {}, el('span', { class: `badge badge--${r.order?.next.actor === 'client' ? 'turn' : r.status}` }, r.status === 'open' ? (offers ? `${offers} ${offers === 1 ? 'offer' : 'offers'} to compare` : 'Awaiting offers') : orderLine(r, 'client')),
            unread(r) > 0 && el('span', { class: 'badge badge--new' }, `${unread(r)} new message${unread(r) === 1 ? '' : 's'}`)),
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
      open = thread(ctx, { id: r.id, makerId: quote.makerId, role: 'client', title: `Conversation with ${quote.maker}`, unread: quote.unread,
        who: el('div', { class: 'thread-who' }, makerLine(quote, r.openMakers), quote.makerPage ? makerPageLink(ctx, quote.makerId, 'Their page', 'order') : '') });
      talk.replaceChildren(open.node);
      for (const b of ctx.root.querySelectorAll('.offer-message')) b.setAttribute('aria-pressed', String(b.dataset.maker === quote.makerId));
    };
    // A refused step (a revised offer, a stale page) reloads the order and says why.
    const act = (action) => busyWhile(null, status, async () => {
      try { await action((await backend()).commissions); } catch (e) { await load(e.message); return; }
      await load();
    });
    const messageButton = (q, label) => el('button', { type: 'button', class: 'chip lock offer-message', 'data-maker': q.makerId, 'aria-pressed': 'false', onclick: () => talkTo(q) }, label, q.unread > 0 && el('span', { class: 'badge badge--new' }, `${q.unread} new`));

    // After the award only the chosen watchmaker can be written to: the other conversations are closed.
    const offer = (q) => {
      const accepted = r.acceptedQuoteId === q.id;
      const declined = Boolean(q.declined) && !awarded;
      return el('article', { class: `offer${accepted ? ' offer--accepted' : ''}${awarded && !accepted ? ' offer--closed' : ''}${declined ? ' quote-declined' : ''}`, 'data-maker': q.makerId },
        el('div', { class: 'offer-head' }, el('div', { class: 'offer-who' }, el('h4', {}, q.maker), makerLine(q, r.openMakers)),
          accepted ? el('span', { class: 'badge badge--verified offer-chosen' }, '✓ Your watchmaker') : awarded ? el('span', { class: 'badge' }, 'Not chosen') : declined ? el('span', { class: 'badge' }, 'Declined by you') : q.expired ? el('span', { class: 'badge' }, 'Expired') : ''),
        offerFacts(q),
        workshopProfile(q, ctx),
        !awarded && howPaymentWorks({ terms: q.terms, currency: q.currency, total: Math.round(q.price * 100), provider: r.payments, role: 'client' }),
        !awarded && el('div', { class: 'offer-actions' }, messageButton(q, 'Message'),
          declined ? el('p', { class: 'meta' }, 'You declined this offer. The watchmaker was told and may send a new one.')
          : q.expired ? el('p', { class: 'meta' }, 'This offer has passed its date. Ask the watchmaker to confirm it.')
            : [confirmButton('Decline', `Confirm: decline ${q.maker}’s offer`, () => act((c) => c.decline(r.id, q.id)), 'btn small'), confirmButton('Accept this offer', `Confirm ${q.maker} at ${money(q.price, q.currency)}`, () => act((c) => c.accept(r.id, q.id)), 'btn small primary')]));
    };
    // A watchmaker who asked something before making an offer.
    const question = (q) => el('article', { class: 'offer offer--question' },
      el('div', { class: 'offer-head' }, el('div', { class: 'offer-who' }, el('h4', {}, q.maker), makerLine(q, r.openMakers)), el('span', { class: 'badge' }, 'Asked a question')),
      workshopProfile(q, ctx), el('div', { class: 'offer-actions' }, messageButton(q, 'Read and answer')));

    const offersTitle = quotes.length ? `${quotes.length} ${quotes.length === 1 ? 'offer' : 'offers'} to compare` : 'Awaiting offers';
    // Offers from several countries can be looked at one country at a time.
    const place = (q) => q.makerCountry || '-'; // '-': no country on file
    const places = [...new Set(quotes.map(place))].sort((x, y) => countryName(x).localeCompare(countryName(y)));
    if (!places.includes(only)) only = '';
    const offerList = el('div', { class: 'offer-list' });
    const byCountry = !awarded && places.length > 1 && el('div', { class: 'chips offer-countries', role: 'group', 'aria-label': 'Show offers from' });
    const listOffers = () => {
      offerList.replaceChildren(...quotes.filter((q) => !byCountry || !only || place(q) === only).map(offer), ...(r.questions ?? []).map(question));
      if (byCountry) byCountry.replaceChildren(...[['', 'All countries'], ...places.map((p) => [p, countryName(p) || 'Country not given'])].map(([value, label]) =>
        el('button', { type: 'button', class: 'chip lock', 'aria-pressed': String(only === value), onclick: () => { only = value; listOffers(); } }, label)));
      if (open) for (const b of offerList.querySelectorAll('.offer-message')) b.setAttribute('aria-pressed', String(b.dataset.maker === selection.get().makerId));
    };
    listOffers();
    // Where offers may come from. Changing it takes effect at once; offers already here stay.
    const from = !awarded ? regionPicker({ value: r.offersFrom ?? [], onchange: async (codes) => { r.offersFrom = (await (await backend()).commissions.setOffersFrom(r.id, codes)).offersFrom; } }) : '';
    const frozen = el('section', { class: 'frozen' }, el('h3', {}, 'Frozen specification'),
      el('p', { class: 'frozen-note' }, `This is the design exactly as you commissioned it on ${date(r.createdAt)}. Every offer was priced against this copy. After the drawing is approved, a change is a priced change order that you and your watchmaker both accept.`),
      specList(design));
    const sheet = [sectionView(design), techSheet(design, { title: r.title, notes: r.notes, issued: r.createdAt, intro: 'The build document your watchmaker works from, made from the frozen specification. Print it or keep it as a PDF.' })];
    const head = pageHead('Your order', r.title, r.notes ? `Your note to the watchmaker: ${r.notes}` : null).filter(Boolean);

    if (awarded && r.order) {
      // One page for the order: what is next, the money, every step, and the conversation. The watchmaker sees the same.
      ctx.root.replaceChildren(back(), ...head, status,
        el('div', { class: 'order-body order-body--made' },
          el('div', { class: 'order-main' }, orderPanel({ r, role: 'client', reload: load }), talk),
          el('aside', { class: 'order-side' }, el('div', { class: 'sheet-art' }, svg(renderTop(design), 'portrait'), referenceFigure(r.reference, 'Your reference photo')),
            chosen && el('section', { class: 'offer offer--accepted' }, el('div', { class: 'offer-head' }, el('div', { class: 'offer-who' }, el('h4', {}, chosen.maker), makerLine(chosen, r.openMakers)), el('span', { class: 'badge badge--verified offer-chosen' }, '✓ Your watchmaker')),
              el('details', {}, el('summary', {}, 'The offer you accepted'), offerFacts(chosen)), workshopProfile(chosen, ctx)),
            el('details', { class: 'frozen-fold' }, el('summary', {}, 'Frozen specification'), frozen))),
        ...sheet);
      if (chosen) talkTo(chosen);
      return;
    }

    ctx.root.replaceChildren(back(), ...head, status,
      el('div', { class: 'order-body' },
        el('div', { class: 'sheet-art' }, svg(renderTop(design), 'portrait'), referenceFigure(r.reference, 'Your reference photo')),
        el('div', { class: 'order-main' },
          el('section', { class: 'offers' }, el('h3', {}, offersTitle),
            el('p', { class: 'meta' }, `${r.basedOn ? `Based on a design by ${r.basedOn.maker}. ` : ''}${r.direct ? `Only ${r.invited} sees this request. ` : r.invited ? `You asked ${r.invited} by name. ` : ''}Accepting an offer chooses your watchmaker. You then pay Trait, which holds the money and releases it as you approve the work.`),
            demoNote(r.payments),
            sideBySide(quotes, r.openMakers),
            byCountry ? el('div', { class: 'offer-filter' }, el('span', { class: 'eyebrow' }, 'Show offers from'), byCountry) : '',
            quotes.length || r.questions?.length ? offerList : empty(r.openMakers ? 'No offers yet. In this demo, example watchmakers answer within a minute.' : r.invited ? `No offers yet. ${r.invited} was asked by name.` : 'No offers yet. They will appear here as verified watchmakers reply.', el('button', { type: 'button', class: 'btn small', onclick: () => load() }, 'Check again')),
            from,
            beforeYouAccept(design)),
          talk, frozen)),
      ...sheet);

    const want = [...quotes, ...(r.questions ?? [])].find((q) => q.makerId === selection.get().makerId);
    if (want) talkTo(want);
  }
  await load();
}
