// The watchmaker's side: the workshop dashboard, requests, one job (sheet, offer, the shared order, conversation), orders, money and profile.
import { CASE_MATERIALS, OPTIONS } from '../catalog.js';
import { normalize, validate } from '../engine.js';
import { renderTop } from '../render.js';
import { productionRoute } from '../designer.js';
import { RULES } from '../market.js';
import { el, svg, loading, empty, failure, pageHead, statusLine, busyWhile, confirmButton, money, date } from './dom.js';
import { backend, session, selection, signIn } from './session.js';
import { specList, specLine, checks, referenceFigure, sectionView, techSheet } from './spec.js';
import { orderLine } from './timeline.js';
import { thread } from './thread.js';
import { offerFacts } from './orders.js';
import { profileForm } from './auth.js';
import { countryName, countryList } from '../countries.js';
import { orderPanel, howPaymentWorks, demoNote, cash, DEMO_PAYMENT } from './order.js';

export function drawMakerWelcome(ctx) {
  ctx.root.replaceChildren(...pageHead('For watchmakers', 'Build watches clients have already designed', 'Every request is a checked, buildable specification. Send an offer. The client pays Trait, and Trait pays you as the client approves your work.').filter(Boolean),
    el('div', { class: 'actions' },
      el('button', { type: 'button', class: 'btn primary', onclick: () => signIn('makers', 'maker', 'join') }, 'Join as a watchmaker'),
      el('button', { type: 'button', class: 'btn line', onclick: () => signIn('makers', 'maker') }, 'Watchmaker sign in')),
    session.user ? el('p', { class: 'sub' }, 'You are signed in as a client. Sign out to use a watchmaker account.') : '',
    el('ol', { class: 'mk-steps' }, [
      ['Join, and be checked', 'Tell us about your workshop. A person at Trait approves each workshop by hand. Until then you see no designs.'],
      ['Read real requests', 'Each request is a full build sheet: every part, size and tolerance, already checked to fit and run.'],
      ['Send a sealed offer', 'Your price, lead time and terms. Only the client sees it. Other watchmakers never do.'],
      ['Build, and show your work', 'Drawing, movement, final photos: the client approves each step on the order page.'],
      ['Be paid as you go', `The client pays Trait. Each payment is released to you when its step is approved, and reaches your bank ${RULES.payoutHoldDays} days later.`],
    ].map(([title, about]) => el('li', {}, el('strong', {}, title), el('span', {}, about)))),
    el('dl', { class: 'mk-facts' }, [
      ['Trait’s fee', `${RULES.feePercent}% of each payment released to you. Joining and sending offers cost nothing.`],
      ['Your page', 'Your story, your bench and your past work, on a page of your own that clients read before they choose.'],
      ['If the client goes silent', `After you ship, the final payment is released ${RULES.autoConfirmDays} days later without their answer.`],
      ['If something goes wrong', 'Either side can ask Trait to step in. Trait reads the whole record and decides.'],
    ].map(([k, v]) => el('div', {}, el('dt', {}, k), el('dd', {}, v)))));
}

const METALS = {
  '': ['Any material', () => true],
  accessible: ['Steel or titanium', (k) => /^(steel|titanium)/.test(k)],
  precious: ['Precious metal', (k) => CASE_MATERIALS[k].precious],
  other: ['Bronze, ceramic, carbon', (k) => ['bronze', 'ceramic', 'forged-carbon'].includes(k)],
};
const ROUTES = ['Existing case, bespoke face', 'Made-to-order case', 'Specialist crafts'];
const filters = { text: '', metal: '', route: '', shape: '', unquoted: false };

const openJob = (ctx, id) => { selection.set({ job: id }); ctx.go('job'); };
const jobRow = (ctx, r, extra) => {
  const design = normalize(r.design);
  return el('article', { class: 'order-row' }, svg(renderTop(design, { crop: true, detail: 'thumb' }), 'order-row-art'),
    el('div', { class: 'order-row-body' }, el('h3', {}, r.title), el('p', { class: 'spec-line' }, specLine(design)),
      el('p', { class: 'route' }, productionRoute(design).name),
      el('p', { class: 'meta' }, `${r.client?.name ?? 'Client'} · ${date(r.createdAt)}${r.reference ? ' · reference photo' : ''}${r.offersFrom?.length ? ` · offers asked from ${countryList(r.offersFrom)}` : ''}`),
      r.askedForYou && el('p', {}, el('span', { class: 'badge badge--turn' }, 'This client asked for you by name')),
      extra, el('button', { type: 'button', class: 'btn small', onclick: () => openJob(ctx, r.id) }, 'Open the sheet')));
};
const offerNote = (r) => r.myQuote && el('p', {}, el('span', { class: 'badge badge--quoted' }, `Your offer: ${money(r.myQuote.price, r.myQuote.currency)}, ${r.myQuote.weeks} weeks`),
  r.myQuote.expired && r.status === 'open' && el('span', { class: 'badge' }, 'Expired: send it again'));
const newBadge = (r) => r.unread > 0 && el('span', { class: 'badge badge--new' }, `${r.unread} new message${r.unread === 1 ? '' : 's'}`);
const orderNote = (r) => el('p', {}, el('span', { class: `badge badge--${r.order?.next.actor === 'maker' ? 'turn' : r.status}` }, orderLine(r, 'maker')), newBadge(r));
/** Where each commission stands for this watchmaker. */
const sort = (list) => {
  const mine = (r) => r.myQuote && r.myQuote.id === r.acceptedQuoteId;
  return {
    requests: list.filter((r) => r.status === 'open' && !r.myQuote),
    sent: list.filter((r) => r.status === 'open' && r.myQuote && !r.myQuote.expired),
    expired: list.filter((r) => r.status === 'open' && r.myQuote?.expired),
    declined: list.filter((r) => r.status !== 'open' && r.myQuote && !mine(r)),
    active: list.filter((r) => mine(r) && r.order && !r.order.cancelled && r.order.step !== 'warranty'),
    completed: list.filter((r) => mine(r) && r.order && !r.order.cancelled && r.order.step === 'warranty'),
    cancelled: list.filter((r) => mine(r) && r.order?.cancelled),
  };
};

/** Trait said no, or stopped a workshop: the watchmaker reads the reason and what they can still do. */
const reviewCard = (review) => el('section', { class: 'dash-now', 'data-review': review.state }, el('h3', {}, review.state === 'suspended' ? 'Trait has suspended your workshop' : 'Trait did not approve your workshop'),
  el('p', {}, el('strong', {}, 'The reason: '), review.reason),
  el('p', { class: 'meta' }, review.state === 'suspended' ? 'You get no new requests and your page is hidden. Orders that are already yours stay open: finish them from My orders. Write to Trait to have this looked at again.'
    : 'You cannot see requests. You can change your workshop details and your page, then write to Trait to be looked at again.'),
  el('div', { class: 'ord-buttons' }, el('a', { class: 'btn primary', href: '#mypage' }, 'My page'), el('a', { class: 'btn', href: '#workshop' }, 'Workshop details')));
const waitingCard = () => (session.user?.review ? reviewCard(session.user.review) : waitingCardPlain());
const waitingCardPlain = () => el('section', { class: 'dash-now' }, el('h3', {}, 'Waiting to be verified'),
  el('p', { class: 'meta' }, 'Trait approves each workshop by hand. Until then you cannot see requests. Use the time to build your page: it is what clients read before they choose, and it helps Trait know you.'),
  el('div', { class: 'ord-buttons' }, el('a', { class: 'btn primary', href: '#mypage' }, 'Build my page'), el('a', { class: 'btn', href: '#workshop' }, 'Workshop details')));
async function withList(ctx, head, retry, show, waiting) {
  ctx.root.replaceChildren(...head, loading('Fetching commissions…'));
  try {
    const list = await (await backend()).commissions.list();
    if (ctx.alive()) await show(list);
  } catch (e) {
    if (!ctx.alive()) return;
    // A workshop Trait has not approved yet sees no designs. It is told so, and what it can do meanwhile.
    if (session.user && !session.user.verified && /waiting to be verified|did not approve your workshop|has suspended your workshop/.test(e.message)) ctx.root.replaceChildren(...head, (waiting ?? waitingCard)());
    else ctx.root.replaceChildren(...head, failure(e, retry));
  }
}

export function drawOpen(ctx) {
  const head = pageHead('Watchmaker portal', 'New requests', 'Designs waiting for offers. Only the client sees yours.').filter(Boolean);
  return withList(ctx, head, () => drawOpen(ctx), (list) => {
    const all = list.filter((r) => r.status === 'open');
    const results = el('div', { class: 'order-list' });
    const count = el('p', { class: 'meta filter-count', role: 'status' });
    const apply = () => {
      const q = filters.text.toLowerCase();
      const shown = all.filter((r) => {
        const d = normalize(r.design);
        return METALS[filters.metal][1](d.caseMaterial) && (!filters.route || productionRoute(d).name === filters.route)
          && (!filters.shape || d.caseShape === filters.shape) && !(filters.unquoted && r.myQuote)
          && (!q || `${r.title} ${r.notes} ${specLine(d)}`.toLowerCase().includes(q));
      });
      count.textContent = `${shown.length} of ${all.length} open`;
      results.replaceChildren(...(shown.length ? shown.map((r) => jobRow(ctx, r, offerNote(r)))
        : [empty(all.length ? 'No request matches these filters.' : 'No open requests yet. New ones appear here.')]));
    };
    const select = (key, label, options) => {
      const node = el('select', { 'aria-label': label, onchange: (e) => { filters[key] = e.target.value; apply(); } }, options.map(([v, t]) => el('option', { value: v }, t)));
      node.value = filters[key];
      return node;
    };
    const bar = el('form', { class: 'filters', onsubmit: (e) => e.preventDefault() },
      el('input', { type: 'search', class: 'filter-search', 'aria-label': 'Search commissions', placeholder: 'Search by name, material or movement', value: filters.text, oninput: (e) => { filters.text = e.target.value; apply(); } }),
      select('metal', 'Material', Object.entries(METALS).map(([k, v]) => [k, v[0]])),
      select('route', 'Production route', [['', 'Any route'], ...ROUTES.map((r) => [r, r])]),
      select('shape', 'Case shape', [['', 'Any shape'], ...Object.entries(OPTIONS.caseShape)]),
      el('label', { class: 'check' }, el('input', { type: 'checkbox', checked: filters.unquoted, onchange: (e) => { filters.unquoted = e.target.checked; apply(); } }), 'Not yet quoted'));
    // A watchmaker from before countries were asked for: clients who choose a country cannot find them yet.
    const where = !session.user?.country && el('p', { class: 'country-ask', role: 'note' }, 'Your country is not given. Clients who choose a country will not see you. ', el('a', { href: '#workshop' }, 'Add your country'));
    ctx.root.replaceChildren(...head, where || '', bar, count, results);
    apply();
  });
}

/** Held, released and paid out across every order, by currency. */
function moneyTotals(orders) {
  const by = new Map();
  for (const r of orders) {
    const m = r.order.money, t = by.get(m.currency) ?? { currency: m.currency, held: 0, released: 0, paidOut: 0, fees: 0, coming: 0 };
    for (const p of m.payments) {
      const net = p.amount - p.refunded;
      if (p.state === 'held') t.held += net;
      if (p.state === 'released') t.released += net - p.fee;
      if (p.state === 'paid_out') t.paidOut += net - p.fee;
      if (p.state === 'released' || p.state === 'paid_out') t.fees += p.fee;
      if (p.state === 'due' || p.state === 'not_due') t.coming += p.amount;
    }
    by.set(m.currency, t);
  }
  return [...by.values()];
}

/** The workshop's front page: what needs you now, then where everything stands. */
export function drawDashboard(ctx) {
  const u = session.user;
  const head = pageHead('Workshop', u.workshop || u.name, null).filter(Boolean);
  return withList(ctx, head, () => drawDashboard(ctx), (list) => {
    const s = sort(list);
    const turn = s.active.filter((r) => r.order.next.actor === 'maker');
    const unread = list.filter((r) => r.unread > 0);
    const totals = moneyTotals([...s.active, ...s.completed, ...s.cancelled]);
    const heldWords = totals.length ? totals.map((t) => cash(t.held, t.currency)).join(' + ') : 'Nothing yet';
    const tile = (href, label, count, note) => el('a', { class: 'dash-tile', href: `#${href}` }, el('span', { class: 'dash-count' }, String(count)), el('span', { class: 'dash-label' }, label), note && el('span', { class: 'meta' }, note));
    // Everything that wants the watchmaker's attention, most pressing first: a commission just won, steps to do, unread messages, new requests.
    const won = s.active.filter((r) => r.order.step === 'deposit');
    const parts = [
      won.length && el('section', { class: 'dash-now dash-won' }, el('h3', {}, won.length === 1 ? `You won this commission: ${won[0].title}` : `You won ${won.length} commissions`),
        el('p', { class: 'meta' }, 'The client accepted your offer. The deposit comes next: start once Trait holds it.'), el('div', { class: 'order-list' }, won.map((r) => jobRow(ctx, r, orderNote(r))))),
      turn.length && el('section', { class: 'dash-now' }, el('h3', {}, 'Your turn'), el('div', { class: 'order-list' }, turn.map((r) => jobRow(ctx, r, orderNote(r))))),
      unread.length && el('section', { class: 'dash-now' }, el('h3', {}, `${unread.reduce((sum, r) => sum + r.unread, 0)} unread message${unread.reduce((sum, r) => sum + r.unread, 0) === 1 ? '' : 's'}`), el('a', { class: 'btn primary', href: '#makers-messages' }, 'Read them')),
      s.requests.length && el('section', { class: 'dash-now' }, el('h3', {}, 'New requests'), el('p', { class: 'meta' }, `${s.requests.length} design${s.requests.length === 1 ? '' : 's'} waiting for your offer.`), el('a', { class: 'btn primary', href: '#requests' }, 'See the requests')),
      s.declined.length && el('p', { class: 'meta dash-lost' }, `${s.declined.length} of your offers went to another watchmaker. `, el('a', { href: '#orders' }, 'See them')),
    ].filter(Boolean);
    const now = parts.some((p) => p.tagName === 'SECTION') ? parts : [el('section', { class: 'dash-now' }, el('h3', {}, 'Nothing needs you right now'), el('p', { class: 'meta' }, 'New requests and messages appear here.')), ...parts];
    const where = !u.country && el('p', { class: 'country-ask', role: 'note' }, 'Your country is not given. Clients who choose a country will not see you. ', el('a', { href: '#workshop' }, 'Add your country'));
    ctx.root.replaceChildren(...head, where || '', ...now,
      el('div', { class: 'dash-tiles' },
        tile('requests', 'New requests', s.requests.length),
        tile('orders', 'My offers', s.sent.length, s.expired.length ? `${s.expired.length} expired` : null),
        tile('orders', 'Active builds', s.active.length, turn.length ? `${turn.length} waiting for you` : null),
        tile('orders', 'Completed', s.completed.length),
        tile('makers-messages', 'Messages', unread.reduce((sum, r) => sum + r.unread, 0), 'unread'),
        tile('money', 'Money', heldWords, 'held by Trait for you'),
        tile('mypage', 'My page', 'Story', 'what clients read about you')),
      el('section', { class: 'order-group', id: 'makers-messages' }, el('h3', {}, 'Messages'),
        unread.length ? el('div', { class: 'order-list' }, unread.map((r) => jobRow(ctx, r, el('p', {}, newBadge(r))))) : empty('No unread messages.')));
    for (const a of ctx.root.querySelectorAll('a[href="#makers-messages"]')) a.addEventListener('click', (e) => { e.preventDefault(); ctx.root.querySelector('#makers-messages').scrollIntoView({ behavior: 'smooth' }); });
  });
}

export function drawOrders(ctx) {
  const head = pageHead('Watchmaker portal', 'Orders and offers', null).filter(Boolean);
  return withList(ctx, head, () => drawOrders(ctx), (list) => {
    const s = sort(list);
    const group = (title, items, none, extra) => (items.length || none) && el('section', { class: 'order-group' }, el('h3', {}, `${title} (${items.length})`),
      items.length ? el('div', { class: 'order-list' }, items.map((r) => jobRow(ctx, r, extra(r)))) : empty(none));
    ctx.root.replaceChildren(...head,
      group('Active builds', s.active, 'No active builds yet.', orderNote),
      group('Offers sent', s.sent, 'No offers waiting for a client’s decision.', (r) => [offerNote(r), el('p', {}, newBadge(r))]),
      group('Offers expired', s.expired, '', offerNote),
      group('Offers declined', s.declined, '', (r) => [offerNote(r), el('p', { class: 'meta' }, 'The client chose another watchmaker.')]),
      group('Completed', s.completed, 'Nothing delivered yet.', orderNote),
      group('Cancelled', s.cancelled, '', orderNote));
  });
}

/** What is held, what is released, what is paid out: every payment on every order. */
export function drawMoney(ctx) {
  const head = pageHead('Watchmaker portal', 'Money', 'The client pays Trait. Trait holds each payment and releases it to you when the client approves the work.').filter(Boolean);
  return withList(ctx, head, () => drawMoney(ctx), async (list) => {
    const api = await backend();
    const s = sort(list), orders = [...s.active, ...s.completed, ...s.cancelled].filter((r) => r.order.money.payments.length);
    const totals = moneyTotals(orders);
    const provider = list.find((r) => r.payments)?.payments ?? (api.mode === 'demo' ? 'demo' : null);
    const fee = list.find((r) => r.feePercent != null)?.feePercent ?? RULES.feePercent;
    const STATE = { not_due: 'Not due yet', due: 'Waiting for the client to pay', held: 'Held by Trait', released: 'Released to you', paid_out: 'Paid out', refunded: 'Refunded to the client', void: 'Not taken' };
    const status = statusLine();
    const payout = provider && provider !== 'demo' && el('section', { class: 'profile-card' }, el('h3', {}, 'Your payout account'),
      el('p', { class: 'meta' }, session.user.payoutReady ? 'Your payout account is ready.' : 'To be paid, set up a payout account with our payment provider. It checks who you are; Trait never sees your bank details.'),
      el('button', { type: 'button', class: 'btn small', onclick: (e) => busyWhile(e.target, status, async () => { const out = await api.payoutLink(); if (out.url) location.assign(out.url); else ctx.go('money'); }) }, session.user.payoutReady ? 'Open payout settings' : 'Set up payouts'), status);
    const figure = (label, amount, currency, note) => el('div', { class: 'ord-figure' }, el('dt', {}, label), el('dd', {}, cash(amount, currency)), note && el('span', { class: 'meta' }, note));
    ctx.root.replaceChildren(...head, demoNote(provider), payout || '',
      ...(totals.length ? totals.map((t) => el('dl', { class: 'ord-money money-totals' },
        figure('Held by Trait', t.held, t.currency, 'released when the client approves'), figure('Released to you', t.released, t.currency, `sent to your bank ${RULES.payoutHoldDays} days after release`),
        figure('Paid out', t.paidOut, t.currency), figure('Still to be paid by clients', t.coming, t.currency))) : [empty('No payments yet. They appear here when a client accepts your offer.')]),
      el('p', { class: 'meta' }, `Trait keeps ${fee}% of each payment released to you. Amounts released and paid out are shown after that fee.`),
      ...orders.map((r) => el('section', { class: 'order-group money-order' },
        el('h3', {}, el('button', { type: 'button', class: 'quiet', onclick: () => openJob(ctx, r.id) }, r.title), ' ', el('span', { class: 'meta' }, orderLine(r, 'maker'))),
        el('ul', { class: 'ord-payments' }, r.order.money.payments.map((p) => el('li', { class: `ord-payment ord-payment--${p.state}` },
          el('span', { class: 'ord-payment-name' }, p.name), el('span', { class: 'ord-payment-amount' }, cash(p.amount, r.order.money.currency)),
          el('span', { class: 'ord-payment-state' }, `${p.refunded && p.state !== 'refunded' ? `${cash(p.refunded, r.order.money.currency)} refunded to the client · ${cash(p.amount - p.refunded, r.order.money.currency)} ${(STATE[p.state] ?? p.state).toLowerCase()}` : STATE[p.state] ?? p.state}${p.frozen ? ' · frozen by a dispute' : ''}`),
          el('span', { class: 'meta ord-payment-rule' }, p.state === 'released' || p.state === 'paid_out' ? `${cash(p.amount - p.refunded, r.order.money.currency)} less the ${r.order.money.feePercent}% fee (${cash(p.fee, r.order.money.currency)}): you receive ${cash(p.amount - p.refunded - p.fee, r.order.money.currency)}.` : p.state === 'refunded' || p.state === 'void' ? '' : `Released ${p.releases}.`)))))));
  });
}

const day = (offset) => { const d = new Date(Date.now() + offset * 864e5); return d.toISOString().slice(0, 10); };

function quoteForm(r, done) {
  const q = r.myQuote, status = statusLine();
  const t = q?.terms ?? {};
  const field = (label, node, wide, hint) => el('label', { class: wide ? 'wide' : '' }, el('span', { class: 'eyebrow' }, label), node, hint && el('span', { class: 'field-hint' }, hint));
  const options = (name, map, value) => { const n = el('select', { name }, Object.entries(map).map(([v, text]) => el('option', { value: v }, text))); n.value = value; return n; };
  const submit = el('button', { class: 'btn primary wide' }, q ? 'Replace my offer' : 'Send sealed offer');
  const number = (name, attrs) => el('input', { name, type: 'number', required: true, ...attrs });
  const deposit = number('deposit', { min: RULES.deposit.min, max: RULES.deposit.max, step: 1, value: t.deposit ?? RULES.deposit.usual });
  const progress = number('progress', { min: 0, max: 100 - RULES.finalMin - RULES.deposit.min, step: 1, value: t.progress ?? RULES.progress.usual });
  const price = number('price', { min: 1, max: 9999999, step: 'any', value: q?.price });
  const schedule = el('p', { class: 'wide meta quote-schedule', role: 'status' });
  const fee = r.feePercent ?? RULES.feePercent;
  const sum = () => {
    const d = Number(deposit.value), p = Number(progress.value), last = 100 - d - p, total = Number(price.value) || 0;
    schedule.textContent = last < RULES.finalMin ? `At least ${RULES.finalMin}% must stay for the final payment.`
      : `Final payment: ${last}%, held until delivery.${total ? ` You receive ${money(total * (100 - fee) / 100, form.currency.value)} of ${money(total, form.currency.value)} after Trait’s ${fee}% fee.` : ''}`;
    schedule.classList.toggle('form-status--error', last < RULES.finalMin);
  };
  const form = el('form', {
    class: 'form quote-form', oninput: () => sum(), onsubmit: (e) => {
      e.preventDefault();
      const data = Object.fromEntries(new FormData(e.target));
      busyWhile(submit, status, async () => {
        const terms = { deposit: data.deposit, progress: data.progress, revisions: data.revisions, warranty: data.warranty, validUntil: data.validUntil, included: data.included, shipping: data.shipping, insured: true, designFee: data.designFee || 0, cancelTerms: data.cancelTerms };
        await (await backend()).commissions.quote(r.id, { price: Number(data.price), currency: data.currency, weeks: Number(data.weeks), quality: data.quality, notes: data.notes, terms, confirmed: data.confirmed === 'on' });
        await done();
      });
    },
  },
  field('Price, all inclusive', price),
  field('Currency', options('currency', { USD: 'USD', EUR: 'EUR', CHF: 'CHF', ILS: 'ILS' }, q?.currency ?? 'USD')),
  field('Lead time, weeks', number('weeks', { min: 1, max: 156, step: 1, value: q?.weeks })),
  field('Finishing grade you offer', options('quality', OPTIONS.quality, q?.quality ?? r.design.quality ?? 'fine')),
  field(`Deposit on acceptance, % (${RULES.deposit.min} to ${RULES.deposit.max})`, deposit, false, 'Released to you when the client approves the drawing.'),
  field('Second payment, % (0 for none)', progress, false, 'Paid and released when the client approves the movement and case.'),
  schedule,
  field('Drawing revisions included', number('revisions', { min: 0, max: 20, step: 1, value: t.revisions ?? 2 })),
  field('Warranty, months', number('warranty', { min: 0, max: 120, step: 1, value: t.warranty ?? 24 })),
  field('Offer valid until', el('input', { name: 'validUntil', type: 'date', min: day(0), max: day(RULES.offerDays), required: true, value: t.validUntil && t.validUntil >= day(0) ? t.validUntil : day(30) })),
  field('Drawing fee if the client cancels, optional', el('input', { name: 'designFee', type: 'number', min: 0, step: 'any', value: t.designFee ? t.designFee / 100 : '' }), false, `Kept from the deposit if the client cancels after your drawing and before approving it. At most ${RULES.designFeeMax}% of the price.`),
  field('What is included', el('textarea', { name: 'included', class: 'plain-text', rows: 2, maxlength: 400, placeholder: 'Box, papers, strap, buckle, engraving…' }, t.included ?? ''), true),
  field('Shipping', el('input', { name: 'shipping', maxlength: 200, required: true, placeholder: 'Carrier and service. Always insured, with a signature.', value: t.shipping ?? '' }), true),
  field('If the client cancels after the drawing is approved', el('textarea', { name: 'cancelTerms', class: 'plain-text', rows: 2, maxlength: 400, placeholder: 'For example: parts already ordered and hours worked are not refunded.' }, t.cancelTerms ?? ''), true, 'Shown to the client before they accept. Trait decides by these terms.'),
  field('Reservations and confirmations', el('textarea', { name: 'notes', class: 'plain-text', rows: 3, maxlength: 400 }, q?.notes ?? ''), true, 'Say what you would change, what you must verify first, and how you handle the open points on the sheet.'),
  el('label', { class: 'check wide' }, el('input', { type: 'checkbox', name: 'confirmed', required: true }), 'I have read the watchmaker’s sheet and can make this watch, or have written my reservations above'),
  submit, status);
  sum();
  return form;
}

export async function drawJob(ctx) {
  const id = selection.get().job;
  if (!id) return ctx.go('makers');
  const back = () => el('p', { class: 'back-links' }, el('a', { href: '#makers' }, '← Workshop'), ' · ', el('a', { href: '#requests' }, 'Requests'), ' · ', el('a', { href: '#orders' }, 'Orders'));
  ctx.root.replaceChildren(back(), loading('Opening the specification…'));
  let talk = null;
  async function load(message = '') {
    try {
      const r = await (await backend()).commissions.get(id);
      if (ctx.alive()) show(r, typeof message === 'string' ? message : '');
    } catch (e) {
      if (ctx.alive()) ctx.root.replaceChildren(back(), failure(e, () => load()));
    }
  }
  function show(r, message) {
    talk?.stop();
    const client = r.client?.name ?? 'the client';
    const won = r.status !== 'open' && r.myQuote && r.myQuote.id === r.acceptedQuoteId;
    const lost = r.status !== 'open' && !won;
    // Before an offer a watchmaker may ask a few questions; once the work went to someone else the conversation is closed.
    talk = thread(ctx, {
      id: r.id, role: 'maker', title: `Conversation with ${client}`, unread: r.unread,
      closed: lost ? 'This commission went to another watchmaker, so this conversation is closed. Earlier messages stay readable.' : undefined,
    });
    const design = normalize(r.design), status = statusLine();
    status.textContent = message;
    const head = pageHead('', r.title, `${r.client?.name ?? 'Client'} · commissioned ${date(r.createdAt)}${r.notes ? `. Client’s note: ${r.notes}` : ''}`).filter(Boolean);
    if (r.direct || r.basedOn) head.push(el('p', { class: 'ord-suspended', role: 'note' }, r.basedOn && el('strong', {}, r.basedOn.makerId === session.user?.id ? `From your gallery design “${r.basedOn.title}”. ` : `Based on a gallery design by ${r.basedOn.maker}. `), r.direct ? 'The client asked you alone: no other watchmaker sees this request.' : ''));
    const spec = [sectionView(design), techSheet(design, { title: r.title, notes: r.notes, issued: r.createdAt, expanded: !won, intro: 'The full build document for this commission, frozen when the client sent it out. Read it before you quote; print it for the bench.' })];
    const sheetFacts = [specList(design), checks(design),
      el('p', { class: 'eyebrow' }, `Route to production: ${productionRoute(design).name}`), el('p', { class: 'sub' }, productionRoute(design).note),
      el('details', {}, el('summary', {}, 'Manufacturing notes'), validate(design).filter((i) => i.level === 'info').map((i) => el('p', {}, i.message)))];

    if (won && r.order) {
      // The same page the client has: what is next, the money, every step, and the conversation.
      ctx.root.replaceChildren(back(), ...head, status,
        el('div', { class: 'order-body order-body--made' },
          el('div', { class: 'order-main' }, orderPanel({ r, role: 'maker', reload: load }), talk.node),
          el('aside', { class: 'order-side' }, el('div', { class: 'sheet-art' }, svg(renderTop(design), 'portrait'), referenceFigure(r.reference)),
            el('section', { class: 'offer offer--accepted' }, el('details', {}, el('summary', {}, 'Your accepted offer'), offerFacts(r.myQuote))),
            el('details', { class: 'frozen-fold' }, el('summary', {}, 'Specification'), sheetFacts))),
        ...spec);
      return;
    }

    const quoteStatus = statusLine();
    const work = r.status === 'open' ? el('section', { class: 'job-quote' }, el('h3', {}, r.myQuote ? 'Your sealed offer' : 'Make a sealed offer'),
      r.myQuote ? [r.myQuote.declined && el('p', { class: 'ord-suspended', role: 'note' }, el('strong', {}, 'The client declined this offer. '), r.myQuote.declined.reason ? `Their words: ${r.myQuote.declined.reason} ` : '', 'You can send a new one below, or leave it.'),
        el('p', { class: 'meta' }, r.myQuote.expired ? 'This offer has passed its date. Send it again to confirm it.' : 'This is what the client sees. Sending the form again replaces it.'), offerFacts(r.myQuote),
        el('p', { class: 'ord-docs' }, confirmButton('Withdraw my offer', 'Confirm: withdraw it', () => busyWhile(null, quoteStatus, async () => { await (await backend()).commissions.withdraw(r.id); await load('Your offer has been withdrawn. The client can no longer accept it.'); }), 'btn small'), quoteStatus)]
        : el('p', { class: 'meta' }, 'Only the client sees your offer. Other watchmakers never do. A question first? Write to the client below.'),
      demoNote(r.payments),
      r.myQuote ? el('details', { class: 'ord-more job-revise', open: r.myQuote.expired }, el('summary', {}, r.myQuote.expired ? 'Send the offer again' : 'Change my offer'), quoteForm(r, () => load('Your offer has been sent to the client.')))
        : quoteForm(r, () => load('Your offer has been sent to the client.')),
      howPaymentWorks({ terms: r.myQuote?.terms ?? { deposit: RULES.deposit.usual, progress: RULES.progress.usual, final: 100 - RULES.deposit.usual - RULES.progress.usual }, currency: r.myQuote?.currency, total: r.myQuote ? Math.round(r.myQuote.price * 100) : 0, feePercent: r.feePercent, provider: r.payments, role: 'maker' }))
      : el('section', { class: 'job-stage job-stage--lost' }, el('h3', {}, 'Not selected'),
        el('p', {}, 'The client chose another watchmaker for this commission. Your offer and the conversation are closed, and the client’s reference photo is no longer shown.'));

    ctx.root.replaceChildren(back(), ...head, status,
      el('div', { class: 'sheet job-sheet' },
        el('div', { class: 'sheet-art' }, svg(renderTop(design), 'portrait'), referenceFigure(r.reference)),
        el('div', {}, sheetFacts, work, talk.node)),
      ...spec);
  }
  await load();
}

/** Specialities, years, and whether you are taking work. */
function detailsForm(ctx) {
  const u = session.user, status = statusLine();
  const busy = u.availability?.state === 'busy';
  const until = el('input', { type: 'date', name: 'until', min: day(0), value: busy ? u.availability.until : '', 'aria-label': 'Busy until' });
  const state = el('select', { name: 'state', onchange: () => { until.hidden = state.value !== 'busy'; until.required = state.value === 'busy'; } }, el('option', { value: 'open' }, 'Accepting work'), el('option', { value: 'busy' }, 'Busy until…'));
  state.value = busy ? 'busy' : 'open';
  until.hidden = !busy;
  const submit = el('button', { class: 'btn small' }, 'Save');
  return el('section', { class: 'profile-card' }, el('h3', {}, 'What clients see about you'),
    el('form', { class: 'form profile-form', onsubmit: (e) => {
      e.preventDefault();
      const data = Object.fromEntries(new FormData(e.target));
      busyWhile(submit, status, async () => {
        const api = await backend();
        const out = await api.updateProfile({ specialities: data.specialities, years: data.years, availability: data.state === 'busy' ? { state: 'busy', until: data.until } : { state: 'open' } });
        session.user = out?.id ? out : (await api.me()) ?? session.user;
        ctx.go('workshop');
      });
    } },
    el('label', { class: 'wide' }, el('span', { class: 'eyebrow' }, 'Specialities, separated by commas'), el('input', { name: 'specialities', maxlength: 330, placeholder: 'Enamel dials, skeleton work, tourbillons', value: (u.specialities ?? []).join(', ') })),
    el('label', {}, el('span', { class: 'eyebrow' }, 'Years making watches'), el('input', { name: 'years', type: 'number', min: 0, max: 80, step: 1, value: u.years ?? '' })),
    el('label', {}, el('span', { class: 'eyebrow' }, 'Availability'), state, until),
    submit, status));
}

export function drawWorkshop(ctx) {
  const u = session.user, demo = session.api?.mode === 'demo';
  ctx.root.replaceChildren(...pageHead('Workshop profile', u.workshop || u.name, 'Clients see this on every offer you send.').filter(Boolean),
    el('p', { class: 'workshop-id' }, el('span', { class: 'maker-country' }, countryName(u.country) || 'Country not given'),
      el('span', { class: `badge badge--${demo ? 'demo' : u.verified ? 'verified' : 'unverified'}` }, demo ? 'Demo watchmaker' : u.verified ? '✓ Verified' : u.review?.state === 'suspended' ? 'Suspended by Trait' : u.review?.state === 'rejected' ? 'Not approved' : 'Waiting to be verified'),
      el('span', { class: 'badge' }, u.availability?.state === 'busy' ? `Busy until ${date(u.availability.until)}` : 'Accepting work')),
    u.country ? '' : el('p', { class: 'country-ask', role: 'note' }, 'Please add your country below. Clients choose where their offers come from.'),
    el('p', { class: 'sub verify-note' }, demo ? 'Demo only. Nobody checks watchmakers here, and clients are told so.' : u.verified
      ? 'Verified means Trait approved your workshop by hand before you could see designs or send offers. It is not a guarantee of any single piece of work.'
      : u.review ? `${u.review.state === 'suspended' ? 'Trait has suspended your workshop' : 'Trait did not approve your workshop'}: ${u.review.reason}`
        : 'Trait approves each workshop by hand. Until yours is approved you cannot see requests or client photos. Fill in your details below to help.'),
    el('section', { class: 'profile-card' }, el('h3', {}, 'Your details'),
      u.email && el('p', { class: 'meta' }, `Signed in as ${u.email}. The address cannot be changed here.`),
      profileForm(u, () => ctx.go('workshop'))),
    detailsForm(ctx),
    el('section', { class: 'profile-card' }, el('h3', {}, 'My page'), el('p', { class: 'meta' }, 'Your story, your portrait, your bench and your past work, on a page of your own. Clients read it before they choose.'),
      el('a', { class: 'btn primary', href: '#mypage' }, 'Build my page')),
    el('section', { class: 'profile-card' }, el('h3', {}, 'My gallery designs'), el('p', { class: 'meta' }, 'Show your own designs in the public gallery under your name, free. A visitor can make one theirs, or order it straight from you.'),
      el('a', { class: 'btn', href: '#mygallery' }, 'Add a design to the gallery')),
    demo ? el('p', { class: 'ord-demo', role: 'note' }, DEMO_PAYMENT) : '',
    el('button', { type: 'button', class: 'btn small profile-signout', onclick: () => ctx.signOut() }, 'Sign out'));
}
